# PS5 版 mygo-music — 插件沙箱设计

> 状态：设计文档（research only）。只做研究与设计，不含实现代码；实现时按 §14 清单逐项落地。
> 日期：2026-12-04。依据：`stage3-plan.md` §3.1（技术侦察结论）、`research/mygo-ui-mapping.md` §2/§5（mygo 插件系统与 kugou-lite 清单）。
> 约束：全部改动在框架 C++ 层 + 沙箱 JS 层；应用层（React/JSX）不直接碰 QuickJS。插件验证目标：kugou-lite v1.6.0（`bitbyte404/mygo-music-kugou-lite`，仅纯文本阅读，未执行其代码）。

## 0. 决策总览

| 决策点 | 定下来的方案 | 一句话理由 |
|---|---|---|
| 第二上下文怎么建 | **每个插件一个独立 `JSRuntime` + 一个 `JSContext`**，不与 React 共 runtime（§2） | 内存上限、中断处理、GC 都是 runtime 级；共 runtime 则插件 OOM/超时都会拖垮 UI |
| host API 注入 | 沙箱自有 `host` 对象（§4 清单），**不把 `__ps5ReactNative` 暴露给插件** | `ps5_react_install_host_api(ctx)` 虽能装到任意 ctx，但那是全量原生 ABI；插件只需要窄口子 |
| 模块加载 | **运行时原生 ES 模块**：`JS_Eval(JS_EVAL_TYPE_MODULE)` + `JS_SetModuleLoaderFunc`（§6） | esbuild 打包在 PS5 上无构建环境；字节码无收益且有版本锁定风险；原生模块天然支持 `export { a as b }` |
| 二进制通道 | **原生 `ArrayBuffer`**：扩展 `network.request`，响应字节经 `JS_NewArrayBufferCopy` 进 JS（§7） | base64 要新写 C++ 编码器且多 33% 体积与编解码开销；QuickJS 原生就有 ArrayBuffer 通道 |
| BigInt / Uint8Array | 沙箱 runtime 建 context 时传 `ER_JS_INTRINSIC_TYPED_ARRAYS \| ER_JS_INTRINSIC_BIGINT`（§8） | 一行配置；`er_js_new_context` 已支持，React runtime 不动 |
| 超时 / 内存 / 卡死重启 | 独立 runtime 的 `JS_SetInterruptHandler`（30s/登录 5min）+ `JS_SetMemoryLimit` 256MiB；**超时或 OOM 即丢弃整个插件 runtime，下次调用时懒重建**（§9） | 与 mygo 的语义一致（`callTimeout`/`memoryLimit`/重启），且独立 runtime 使中断归属无歧义 |
| 调用协议 | 照搬 mygo 的 helper 模式：参数 JSON 编码进 JS，返回值 JSON 解码回 C++；错误按 `code` 映射（§10） | mygo 已验证的形态；过桥只认 string/number/boolean/plain object/array/null，与 §3.1 Q6 一致 |

---

## 1. 研究结论（四个研究对象）

### 1.1 hermes-codemode（`github.com/junbo-hh/hermes-codemode`，commit `461136d`）

读了 README 与 `codemode.py` 全文（340 行）。它的沙箱模型：

- **隔离单位是“子进程 + 全新 QuickJS context”**：每次运行起一个短命 Python 子进程（`python codemode.py --worker`），子进程内建一个全新的 QuickJS context；256MB 堆上限（`ctx.set_memory_limit(256MB)`，与 mygo 的 `memoryLimit = 256 << 20` 同值）；超时由父进程硬杀子进程（`proc.kill()`），死循环烧不掉父进程的 CPU。
- **工具桥**：宿主工具以 `tools.<name>(args)` 暴露；JS 侧是**同步**调用——子进程把 `{call, args}` 发给父进程，父进程经 Hermes 公共 `ctx.dispatch_tool` 执行后再把结果发回，JS 侧阻塞等待。桥本身不做鉴权，鉴权/凭证/审批全部留在宿主侧（“Hermes' approvals, credentials and error handling stay in charge”）。
- **默认不暴露的能力**：无 `require`、无文件系统、无网络、最小环境变量（只留 `PATH`/`HOME`/locale）；工具发现是按需的（BM25 `searchTools`/`describeTool`），schema 不预塞进上下文；`codemode` 自身、`delegate_task`、`memory` 等高危工具永不暴露；结果上限 100KB、工具调用预算默认 200 次。
- **JS 侧前置代码（`_PRELUDE`）**：在沙箱里先注入一段 JS，定义 `tools` 对象、`searchTools`/`describeTool`、`console`（收集日志而非直打宿主日志），最后用 `Proxy` 封住 `tools`（未知工具名即抛 `unknown tool: … (did you mean: …)`）。

**能搬到 PS5 的思路（逐项）：**

| hermes 做法 | PS5 适用性 |
|---|---|
| 全新 context + 256MB 堆上限 | ✅ 直接搬。对应 §2 的独立 runtime + `JS_SetMemoryLimit(256MiB)` |
| 超时硬杀 | ⚠️ 只能搬一半。PS5 上没有子进程，杀不掉“进程”，只能用 `JS_SetInterruptHandler` 抛错掐断 JS 执行（§9）；执行期间 UI 仍会被占住（单线程），只能做到掐断后恢复，不能做到执行期不卡 |
| 工具桥只暴露白名单函数，鉴权留在宿主 | ✅ 直接搬。`host`/`fetch` 只暴露清单内的函数；域名白名单、存储路径、设置读写全部在 C++ 侧校验，JS 侧不信任插件传进来的任何值 |
| 最小环境：无 require/文件/网络 | ✅ 直接搬。插件 ctx 里不装 `screen`、不装 `__ps5ReactNative`、不给文件 API；网络只走沙箱 `fetch` |
| JS 前置代码注入 `tools`/`console` | ✅ 直接搬。沙箱在插件代码之前先 eval 一段前置脚本，装 `host`、`fetch`、`console`、`TextEncoder` 等垫片（§3 步骤 4–5） |
| 按需发现（BM25 工具搜索） | ❌ 不需要。插件 API 是固定的 17 个 host 成员 + 46 个导出约定，没有“工具目录”可供搜索；直接全量注入清单内的 API 即可 |
| 结果上限 100KB | ⚠️ 变形搬。插件返回值是整页歌单/歌词，可能超过 100KB；改为按调用设上限：返回值 JSON 序列化后超过 8MiB 即按错误处理（与 `fs.readFile` 的 8MiB 上限同量级，见 §3.1 Q6） |
| 同步工具调用（子进程阻塞等父进程） | ❌ 不能照搬。PS5 是单线程渲染循环，同步阻塞等网络会卡帧；`fetch` 必须走 Promise + 帧循环 pump（§5），`host.*` 只保留同步、便宜、无阻塞的调用 |

**搬不了的（根本原因）：PS5 上没有子进程。** hermes 的全部硬隔离（OOM 不影响父进程、死循环硬杀、崩溃隔离）都依赖“子进程”这一层；PS5 是单进程单线程 title 进程，沙箱能做到的最强隔离是“独立 runtime + 中断掐断 + 事后重启”，见 §3.1 最大风险点 2。设计中任何写“插件卡死不影响 UI”的地方都必须写成“卡死后可恢复”，不得写成“执行期隔离”。

### 1.2 quickjs-emscripten-sync（npm `quickjs-emscripten-sync` 1.11.0，`@open-social-protocol` 旧版 1.5.4）

读了 npm.io 上的包说明与 `justjake/quickjs-emscripten` README 相关章节（npmjs.com 页面本次返回 403，未直接读到；以下以 npm.io 镜像文案与 quickjs-emscripten README 为准）。

- **核心能力**：`Arena` 类封装 QuickJS context，宿主与沙箱 VM 之间**同步对象状态**：primitives、数组、带 prototype 的对象、函数、类实例、Promise、`Date`、`Map`/`Set`（按值）、**`ArrayBuffer`、typed arrays、`DataView`（按值）**；可把宿主对象作为全局变量暴露进 VM；`isMarshalable` 细粒度控制哪些对象允许跨边界（默认不放行，返回 `undefined`）；也支持按引用不透明传递，或注册 host/VM 对象对视为同一对象。
- **关键机制**：跨边界时对象经 Proxy 包装，`set`/`delete`/`defineProperty` 双向同步；函数调用时参数与 `this` 按定义方转换、返回值再转换回来；`Arena` 统一管理 handle 生命周期，dispose 时释放。
- **已知局限**（第三方评测 `pkcarreno.com`）：宿主与沙箱的通信在函数调用期间本质是同步的；向沙箱注入一个异步宿主函数（如 `fetch`）并返回 Promise 时，QuickJS 不会自动停下来等宿主——需要 asyncify 之类机制桥接异步。

**对 §3.1 Q6 死胡同的回答：**

- **二进制按值传递是 QuickJS 生态的既定模式，不是野路子。** `ArrayBuffer`/typed array 按值进出 JS 是 quickjs-emscripten-sync 的一等能力；C API 侧对应 `JS_NewArrayBufferCopy(ctx, buf, len)`（复制进堆）与 `JS_GetArrayBuffer(ctx, &size, obj)`（取回指针），均在本次核实的 `quickjs.h`（`quickjsSource/quickjs.h:1051-1056`）中存在。因此 §7 选原生 `ArrayBuffer` 有双重依据：C API 原生支持 + JS 生态惯例。
- **不要学它的“对象同步/Proxy 双向同步”部分。** 那是为浏览器插件 UI（宿主对象与 VM 对象长期互相写）设计的；我们的桥是“一次调用、JSON 进出、调用结束即断开”（mygo 模式），双向同步 Proxy 会把宿主对象图暴露给插件、扩大攻击面，且在单线程 C++ 侧没有等价的便宜实现。只借鉴两点：① 二进制按值传递；② `isMarshalable` 思想——宿主对象默认不跨边界，只放行白名单内的值（对应 §4 的窄 `host` 与 §10 的 JSON 编解码）。
- **异步桥接的教训**：不要把原生异步调用伪装成“同步返回 Promise 但底层阻塞等结果”。`fetch` 必须做成真 Promise：C++ 侧发起 `network.request` 任务后立即返回，帧循环里 poll 任务、完成后 `JS_ExecutePendingJob` 驱动插件的 `.then`（§5）。这与 quickjs-emscripten-sync 的同步模型正好相反，是 PS5 单线程约束下的唯一正确形态。

### 1.3 QuickJS 嵌入文档（quickjs-ng 官方 C API 文档 + 本地 `quickjs.h` 核实）

官方文档：`quickjs-ng.github.io/quickjs/developer-guide/intro/`（“The QuickJS C API”）。本地核实的头文件：`ps5-react/.deps/quickjsSource/quickjs.h`（quickjs-ng 0.15.0，revision `433941b`）。

核实到的关键 API（行号为本地 `quickjs.h`）：

| API | 行号 | 设计中的用途 |
|---|---|---|
| `JS_NewRuntime2(mf, opaque)` / `JS_FreeRuntime` | 504 | 每插件一个独立 runtime（§2）；`mf` 用框架现成的 `js_heap_functions()` |
| `JS_NewContextRaw(rt)` / `JS_NewContext(rt)` | 528 | 建插件 ctx；用 Raw + 手动加 intrinsics（与 `er_js_new_context` 同款做法，见下） |
| `JS_SetMemoryLimit(rt, limit)` | 494 | 256MiB（§9） |
| `JS_SetMaxStackSize(rt, size)` | —（`er_runtime.c:549` 有调用） | 1MiB，与 React runtime 同值 |
| `JS_SetInterruptHandler(rt, cb, opaque)` | 1141；`typedef int JSInterruptHandler(JSRuntime *rt, void *opaque)`（1140） | 超时掐断（§9）。**每 runtime 只有一个 handler**，独立 runtime 即天然隔离 |
| `JS_SampleStack(rt, visit, opaque, max_frames)` | 1143–1148 | 备用：中断处理里采样调用栈（函数名/行号），用于日志与“当前跑的是谁”的取证；不作主判断依据 |
| `JS_SetContextOpaque(ctx, p)` / `JS_GetContextOpaque(ctx)` | 519–520 | 给插件 ctx 打标签（插件 id、指向沙箱状态的指针）；模块加载器与 host C 函数用它取回沙箱状态 |
| `JS_GetRuntime(ctx)` | 521 | 从 ctx 反查 runtime；配合 `JS_SetRuntimeOpaque` 做每 runtime 状态挂载 |
| `JS_SetModuleLoaderFunc(rt, normalize, loader, opaque)` / `JS_SetModuleLoaderFunc2` | 1179 / 1184 | 模块加载（§6）。loader 签名 `JSModuleDef *(*)(JSContext *ctx, const char *module_name, void *opaque)`——**loader 能拿到 `JSContext*`**，可按 ctx 区分插件 |
| `JS_Eval(ctx, input, len, filename, flags)`，`JS_EVAL_TYPE_MODULE`（`1 << 0`） | 1013；429 | 以模块方式 eval 插件主入口；`JS_EVAL_FLAG_COMPILE_ONLY` 用于安装时只编译不执行 |
| `JS_AddIntrinsicTypedArrays(ctx)` / `JS_AddIntrinsicBigInt(ctx)` | 537 / 539 | §8 的开关 |
| `JS_NewArrayBufferCopy(ctx, buf, len)` / `JS_GetArrayBuffer(ctx, &size, obj)` / `JS_NewArrayBuffer` | 1051–1056 | §7 的二进制通道 |
| `JS_ExecutePendingJob(rt, &pctx)` | 1211 | 帧循环里驱动插件 ctx 的 Promise 作业（§3 步骤 6、§5） |
| `JS_Eval` 返回模块 namespace；`JS_GetModuleNamespace(ctx, m)` | — | 导出收集（§6） |
| 官方文档原话 | — | “Several runtimes can exist at the same time but they cannot exchange objects.”（多 runtime 间不能交换对象——桥必须走 JSON/字符串，与 §10 一致）；“Inside a given runtime, no multi-threading is supported.”（同 runtime 内不支持多线程——插件 JS 只能跑在渲染线程上）；“no security check is done before [bytecode] execution… bytecode should not be loaded from untrusted sources.”（字节码加载前无安全检查——不得加载插件自带的预编译字节码，见 §6） |

框架侧已有的现成积木（`stage3-plan.md` §3.1 Q1/Q5 已核实，本次复核行号无变化）：

- `er_js_new_context(JSRuntime*, extra_intrinsics)`（`er_runtime.h:180`；实现 `er_runtime.c:333-375`）：`JS_NewContextRaw` + lite intrinsics（BaseObjects/RegExp/JSON/MapSet/Promise）+ 按标志位加 `DATE`/`PROXY`/`TYPED_ARRAYS`/`WEAK_REF`/`BIGINT`/`EVAL`。**沙箱直接复用它建插件 ctx**，不用自己重写 intrinsic 清单。
- 标志位（`er_runtime.h:63-67`）：`ER_JS_INTRINSIC_TYPED_ARRAYS = 1u << 2`，`ER_JS_INTRINSIC_BIGINT = 1u << 4`。
- `ps5_react_install_host_api(JSContext* ctx)`（`host_api.hpp:113`）：接受任意 ctx，但**沙箱不调用它**（理由见 §2）。
- `install_console`（`er_runtime.c:135`，static）：只对 React ctx 调用过；沙箱需自己写一个同款 console 安装器（逻辑相同：`console.log/info/warn/error` → 带 `plugin <id>:` 前缀的日志），或把 `install_console` 抽成可复用函数——由实现者定，行为以“前缀 + 不抛错”为准。

### 1.4 mygo 桌面版插件系统（本地 `~/workspace/work/kugou/mygo-music`，HEAD `a717245`）

只读了 `internal/plugin/plugin.go`、`host.go`、`source.go` 与 `internal/music/fetch.go`（moejs 本体是外部依赖，未展开）。对照 `research/mygo-ui-mapping.md` §2 逐项核对，关键机制如下：

**加载与启动（`plugin.go`）：**

- `Load(dir, dataDir)`：读 `plugin.json` → 校验 id 正则（非 `local`）→ 校验 `main` 在插件目录内（`filepath.IsLocal`）→ 读主入口源码并**编译**（`moejs.Compile` / `.ts` 走 `CompileTS`）→ 记录导出函数名集合（`mod.Exports()`）→ 读 `locales`、`settings.json`、`storage.json`、`granted.json`。**此时不执行插件代码**（顶层代码在首次启动运行时才跑）。
- `start()`（懒启动，首次调用时）：建 `moejs.Runtime`（`MemoryLimit: 256<<20`）+ 事件循环 `eventloop.New` + `webapi.Install`（按 network 权限配 fetch 白名单）→ `installHost` → 注入 helper → `rt.Load(mod)`（顶层 `await` 挂起时等事件循环）→ `loop.Start()`。此后复用同一运行时。
- `Can(what)`：只查编译时记录的导出集合，**不启动插件**，供界面决定显示/隐藏。
- 每个插件一个独立 JS 运行时（`plugin.go` 包注释：“each in a runtime of its own”）。PS5 设计 §2 与之一致。

**调用（`plugin.go` 的 `call`/`callWithin`/`ask`）：**

- 每次调用走 `callWithin`：默认超时 30s（`callTimeout`），`signIn` 5 分钟（`signInTimeout`）；导出不存在 → 直接返回 `ErrUnsupported`，**不启动插件**。
- 参数 JSON 编码后传给 JS；返回值 JSON 解码；抛错时 `asError` 按 `code` 映射：`signIn` / `setup` / `unavailable` / `unsupported`，未知 code 按普通错误显示 message。
- `helperBody`（JS 注入的包装函数）：`Promise.resolve(fn(arg)).then(ok, fail)`，把同步/异步导出统一成回调；`fail` 从抛出的对象上读 `e.code` 与 `e.message`。PS5 侧照搬此模式（§10），用 C++ 实现等价的 ok/bad 回调。
- `dropIfStuck`：调用超时后探测运行时是否还接受任务（1 秒，`stuckAfter`）；卡死则丢弃并在下次调用时重启；内存超限同样重启。PS5 侧简化为“超时/OOM 即丢弃”（§9），不做 1 秒探测——单线程下探测本身也会被卡住，收益为负。

**host API（`host.go` 的 `installHost`）：**

- `console.{log,info,warn,error}`：全部打到 App 日志，前缀 `plugin <id>:`。
- `host.{platform, arch, dir, dataDir}`：平台/架构/插件目录/数据目录（字符串常量）。
- `host.storage.{get,set,remove}`：`get` 读内存中的 map（未命中返回 `undefined`）；`set` 先 JSON 序列化再写内存 + 落盘 `storage.json`（`writeJSON`：写 `.part` 再改名，防崩溃损坏；目录 0700、文件 0600）。
- `host.setting(key)`：读内存中的 `settings` map（字符串）；`SetSetting` 写盘后若插件在运行且导出了 `setSetting` 则实时通知。
- `host.t(text)` / `host.language()`：按 `locales/<语言>.json` 翻译 / 当前语言（`en` / `zh-CN`）。
- `host.crypto.{md5, aesEcbEncrypt}`：MD5 hex、AES-ECB + PKCS#7 hex（注释明言“不是用来保管机密的”）。
- `host.signInPrompt({qr, text})`：把提示对象交给 App 回调展示。
- `host.{openURL, waitForRedirect, webSignIn, spawn, removeDataDir}`：带权限校验的扩展能力（openURL 只放 http(s)；`waitForRedirect`/`webSignIn` 要求 network 权限；`spawn` 要求 process 权限 + 用户另行授权 `granted.json`）。
- **注意**：`host.storage` 顶层调用曾导致挂起（提交 `70de23e` 修过）。PS5 实现时 `host.storage.*` 必须是纯同步、无锁等待的 C 函数，不得在其中调任何会回进 JS 循环的操作。

**fetch 白名单（`plugin.go` 的 `webOptions` + moejs `webapi`）：**

- 无 network 权限时 `fetch` 哪里都到不了；有 process 权限且已授权时，额外放行本机 `127.0.0.1` / `localhost`（供插件与所启动程序通信）。
- `webapi.Options{Client: &http.Client{Timeout: 10 * time.Minute}}`，`Allow = webapi.AllowHosts(hosts...)`；`" * "` 为任意。域名匹配在 moejs webapi 内部做（mygo 代码里只有传列表，没有自写匹配逻辑）。
- `requestHeaders`（`headers.go`）：App 代插件取图/取音频时附加请求头；`hosts` 须在 network 权限覆盖内（`"*"` 不行）；`stream` 返回的 `headers` 优先；重定向到其他 host 时不跟随携带（`music/fetch.go` 的 `HeadersStay`：跨 host 重定向时剥离自定义头）。
- PS5 侧没有 moejs webapi，白名单匹配必须自己写（§5），且要同时覆盖 `fetch` 与 `requestHeaders` 两个入口。

**错误码（`source.go` + `plugin.go` 的 `asError`）：** `signIn` / `setup` / `unavailable` / `unsupported`；新树另有 `music.Fail(kind, reason)`。kugou-lite 还抛**非官方码 `not_found`**（`deletePlaylist`/`renamePlaylist` 找不到歌单时）——加载器对未知 `code` 按普通错误显示 message，不得崩溃（§10）。

**安装（`install.go`，本次未逐行读，以 §2.2 对照表为准）：** 归档 ≤1GB、解包后 ≤2GB、文件 ≤50000 个；拒绝符号链接与目录外路径；校验只编译不运行；用户确认权限清单后才落盘；同名已装且来源不同时拒绝；卸载后数据保留。PS5 v1 只做本地安装（读插件目录 + manifest 校验 + 权限确认对话框），GitHub/深链安装放 v1 后（`stage3-plan.md` §3）。

---

## 2. 第二上下文：独立 runtime（决策）

### 2.1 决定

**每个启用的插件一个独立 `JSRuntime`，runtime 内一个 `JSContext`。React 继续用它自己的 runtime。插件之间互不共享 runtime。**

| 方案 | 内存上限 | 超时归属 | GC/中断 | 对象共享 | 结论 |
|---|---|---|---|---|---|
| A. 与 React 共 runtime，再建一个 ctx（§3.1 Q1 的“技术上可行”路线） | 共用 64MiB，插件吃满则 UI 一起 OOM | handler 是 runtime 级唯一，React 与插件共用一个，中断归属需另想办法 | GC 共用；插件大对象直接挤占 UI 堆 | 同 runtime 内可共享对象（但桥不需要） | ❌ 否决。隔离是名义上的，三个硬约束（§3.1 Q1）一个都没解决 |
| B. **独立 runtime + 独立 ctx（本设计）** | 各自设限：React 64MiB 不变，插件 256MiB | 每 runtime 一个 handler，超时归属天然清晰 | 各自 GC；插件 GC 不扫 React 堆 | 不能交换对象——桥走 JSON（本来就走 JSON） | ✅ 采用 |
| C. 独立线程 + 独立 runtime | 同 B，且执行期也不卡 UI | 同 B | 同 B | 同 B | ❌ v1 否决。框架是单渲染线程结构（`host_api.hpp` 头注释），另起 JS 线程需重排帧循环、定时器 pump 与 host_api 的线程假设，超出沙箱范围；列为远期演进（§13） |

### 2.2 实施要点

1. 沙箱 C++ 模块（新文件，如 `native/shared/plugin_sandbox.cpp/.hpp`，具体文件名由实现者定）持有每插件一份状态：`{ id, JSRuntime* rt, JSContext* ctx, 截止时间, 定时器队列, fetch 任务表, settings/storage 句柄 }`。
2. 建 runtime：`JS_NewRuntime2(js_heap_functions(), nullptr)`（复用 React 的 malloc 函数族，保持堆统计口径一致）→ `JS_SetMemoryLimit(rt, 256 * 1024 * 1024)` → `JS_SetMaxStackSize(rt, 1024 * 1024)` → `JS_SetInterruptHandler(rt, sandbox_interrupt, state)` → `JS_SetRuntimeOpaque(rt, state)`。
3. 建 ctx：`er_js_new_context(rt, ER_JS_INTRINSIC_TYPED_ARRAYS | ER_JS_INTRINSIC_BIGINT)`（§8）。**不要**加 `ER_JS_INTRINSIC_EVAL`：插件不需要 JS 层 `eval()`/`Function`（kugou-lite 不用；`eval` 是最常见的沙箱逃逸口，能关就关）。`DATE`/`PROXY`/`WEAK_REF` 不加（kugou-lite 不用 Proxy/WeakRef，见核实；`Date` 只有 `Date.now()` 的需求时由沙箱补一个 `Date.now` 垫片，见 §3 步骤 5）。
4. `JS_SetContextOpaque(ctx, state)` 打标签；`JS_UpdateStackTop(rt)` 在创建线程（渲染线程）上调用一次（照 `install_globals` 的做法，`er_runtime.c:399`）。
5. **不要**对插件 ctx 调用 `er_bridge_install`（§3.1 未确认项 1 的答案，见 §12）与 `install_screen`；`__ps5ReactNative` **不要**装进插件 ctx（`ps5_react_install_host_api` 不调用）。插件能碰到的原生能力只通过沙箱自己的 `host`/`fetch` 两个窄口子（§4、§5）。
6. 销毁：`JS_FreeContext(ctx)` → `JS_FreeRuntime(rt)`；重建即重复步骤 2–5（§9 的重启路径）。销毁前取消全部未完成 fetch 任务与定时器（否则回调进已释放的 ctx）。
7. 内存上限说明：256MiB 是**每插件**上限（与 mygo 的 `memoryLimit` 同值、同语义），不是全部插件共享。v1 只跑一个插件（kugou-lite），多插件并发时的总预算待实测后定（§13）。

---

## 3. 插件 ctx 的装配顺序

在渲染线程上，按以下顺序执行（任一步失败即销毁 runtime、按“加载失败”处理，不留半初始化状态）：

1. 建 runtime + ctx（§2.2 步骤 2–4）。
2. 装 `console`：沙箱自有安装器，`log/info/warn/error` 全部接到异步日志，前缀 `plugin <id>:`；参数用 `JS_ToCString` 转字符串拼接；永不抛错（转换失败时记 `[unprintable]`）。
3. 装 `host`（§4 清单）：全部用 `JS_NewCFunction` 注册的 C 函数；`host` 对象本身 `freeze`（`JS_PreventExtensions` + 属性不可写不可配置），插件改不了它。
4. 装 `fetch`（§5）：JS 包装函数 + C++ 侧的任务表；同时装 `Response` 构造所需的最小形态（`ok/status/headers/text/json/arrayBuffer`）。
5. 装标准库垫片（纯 JS 前置脚本，在插件代码之前 eval）：`TextEncoder`/`TextDecoder`（基于 `Uint8Array`）、`atob`/`btoa`（纯 JS，Latin-1 语义）、`setTimeout`/`setInterval`/`clearTimeout`/`clearInterval`（§9 定时器队列）、`Date.now`（`install_date_now` 同款思路：只有 `now()`，无 Date 对象）、`encodeURIComponent` 等为 QuickJS 内置，无需垫片。
   - `URL`：kugou-lite **实际未使用**（全文 grep `new URL(` / `URL` 零命中；`mygo-ui-mapping.md` §5.3 表格中的 `URL` 为误列，以本次 grep 为准）。v1 **不实现** `URL`；若后续插件需要，再补最小解析器（`href/protocol/host/pathname/search/searchParams.get`）。
   - `Proxy` / `WeakRef`：kugou-lite 未使用，不开启（§8）。
6. 注册帧循环回调：每帧对插件 runtime 做两件事——① 到期的定时器回调入队执行；② `JS_ExecutePendingJob(rt, &pctx)` 循环抽干 pending jobs（有上限，如每帧最多 100 个 job，防单帧饿死）。React 的 job pump 不动（它只抽自己的 runtime）。
7. 装模块加载器：`JS_SetModuleLoaderFunc(rt, nullptr, sandbox_module_loader, state)`（§6）。
8. 只编译不执行：安装时对主入口做 `JS_Eval(..., JS_EVAL_TYPE_MODULE | JS_EVAL_FLAG_COMPILE_ONLY)` 语法校验 + 导出名收集（§6）；通过才允许启用。

---

## 4. host API 注入清单（按 kugou-lite 实际用量）

kugou-lite 实际用到的 host 成员（`mygo-ui-mapping.md` §5.3 + 本次 grep 复核）：`host.setting`、`host.storage.*`、`host.crypto.md5`、`host.t`、`host.signInPrompt`、`console.log`，加全局 `fetch`、`BigInt`、`TextEncoder`/`TextDecoder`、`atob`/`btoa`、`Uint8Array`、`setTimeout`、`Promise`、`JSON`。以下按“必须 / 可选 / 明确不给”三档定：

### 4.1 必须实现（kugou-lite 跑通所必需）

| 成员 | 形态 | 实现要点 |
|---|---|---|
| `host.setting(key)` | 同步 → string | 读插件 `settings.json`（字符串 map）。未知 key 返回 `""`（与 mygo 行为一致：未设置的 select 读到空串即默认值）。设置变更时：kugou-lite 未导出 `setSetting`，故 v1 策略为**设置变更后重启插件 runtime**（下次调用时新生效；`platform` 切换本来就要求重新登录，重启无额外损失）。若后续插件导出了 `setSetting`，再按 mygo 做法实时通知 |
| `host.storage.get(key)` / `.set(key, value)` / `.remove(key)` | 同步 | 值以 JSON 存取（`JS_JSONStringify` / `JS_ParseJSON`）；C++ 侧内存 map + 落盘 `plugin-data/<id>/storage.json`（目录 0700、文件 0600、写 `.part` 再改名，照 mygo `writeJSON`）。**纯同步、无锁等待**（`70de23e` 的教训）。`set` 的 value 须为 JSON 可序列化值，否则抛 `TypeError`；二进制先由插件在 JS 侧 base64/hex 编码成字符串再存（§3.1 Q6） |
| `host.crypto.md5(text)` | 同步 → hex string | C++ 实现 MD5（新写约 100 行公开算法，或复用框架已有 MD5 若存在——本次未在树内找到可复用的 MD5，先按“新写”排期）。入参只接受 string；签名用的全是文本（`MD5(盐+排序串+请求体+盐)`） |
| `host.t(text)` | 同步 → string | 读插件 `locales/<语言>.json`（kugou-lite 自带 `locales/zh-CN.json`），命中返回译文，未命中返回原文。语言取 App 当前语言（`en` / `zh-CN`） |
| `host.language()` | 同步 → `"zh-CN"` / `"en"` | kugou-lite 未调用，但实现成本为零，随 `host.t` 一起给 |
| `host.signInPrompt({qr, text})` | 同步 → undefined | C 函数把 `{qr, text}` 写进沙箱共享状态；React 侧轮询该状态并渲染扫码对话框（QR 是 URL 字符串，UI 用 `<Image source={{uri}}>` 加载，见 §3.1 Q6）。插件每 2s 轮询登录状态并更新文案（`Scanned. Confirm on your phone`），以最后一次调用为准 |
| `console.log/info/warn/error` | 同步 | §3 步骤 2 |
| `host.platform` / `host.arch` | 冻结字符串常量 | `"ps5"` / 架构按构建目标填。kugou-lite 未使用；给常量是为后续插件零成本兼容 mygo 契约 |

### 4.2 明确不给（v1）

| 成员 | 原因 |
|---|---|
| `host.spawn` | kugou-lite 无 process 权限、未使用。PS5 上无 shell/子进程概念，给不了；manifest 含 `permissions.process` 的插件在安装校验时即拒绝（或忽略该字段并在权限对话框中明示“PS5 不支持”——由实现者选其一，行为须在安装对话框写清） |
| `host.webSignIn` / `host.waitForRedirect` | kugou-lite 未使用；PS5 无内嵌浏览器窗口、无本机监听回跳的宿主实现，v1 不做。调用即抛 `unsupported` |
| `host.openURL` | kugou-lite 未使用；PS5 无系统浏览器可开，调用即抛 `unsupported` |
| `host.removeDataDir` | kugou-lite 未使用；v1 不给（减少文件删除面）。插件数据清理走 Plugins 页的卸载流程 |
| `host.dir` / `host.dataDir` | kugou-lite 未使用；不暴露真实路径字符串（路径信息本身即敏感面）。插件不需要知道路径——读写只走 `host.storage` |
| `host.crypto.aesEcbEncrypt` | kugou-lite 未使用（AES 全在 JS 侧手写）；v1 不实现，后续插件需要时再加 |

### 4.3 注入方式（对照 hermes 与 mygo 的取舍）

- 照 mygo：`host` 是**宿主构造的普通对象**，其函数是原生 C 函数（`JS_NewCFunction`），不是 JS 代码字符串拼出来的。这样插件无法通过改写 JS 垫片来绕过校验。
- 照 hermes：注入前先冻结（`tools` 被 Proxy 封住的等价做法）；`host` 对象 `JS_PreventExtensions`，且每个属性 `configurable: false, writable: false`。
- 所有 host C 函数的共同规矩：① 只接受白名单内的参数类型，其余抛 `TypeError`；② 永不阻塞渲染线程（storage/md5/t 均为内存/文件小操作；文件写盘走异步日志线程或帧末批量写，不得在调用内等磁盘）；③ 入参字符串长度设上限（如 `md5` 入参 ≤1MiB，`storage.set` 单值 ≤1MiB），超限抛 `RangeError`。

---

## 5. fetch 与域名白名单

### 5.1 语义（对齐 mygo）

- 无 network 权限时 `fetch` 哪里都到不了；有则只到 manifest `permissions.network` 列出的 host。支持 `*.example.com`（匹配该域名的子域名）与 `"*"`（任意，安装对话框须醒目提示）。
- kugou-lite 的 9 个域名（`plugin.json` 实测值）：`gateway.kugou.com`、`openapi.kugou.com`、`login-user.kugou.com`、`lyrics.kugou.com`、`krcs.kugou.com`、`kugouvip.kugou.com`、`userservice.kugou.com`、`mcloudservice.kugou.com`、`listenservice.kugou.com`。注意：`krcs.kugou.com` 在代码通读中未见实际调用，仍保留在白名单内（manifest 说了算）；实际 `fetch` 的 host 以代码为准，另有 `x-router` 请求头做服务内路由，不产生新 host。
- 匹配规则（C++ 与 JS 两层都做，JS 层先拦、C++ 层再拦——防御纵深）：
  - 解析 URL，取 hostname（小写）；scheme 只放 `https`（kugou-lite 全部是 https；`http` 一律拒绝）；
  - 精确匹配，或 `*.example.com` 匹配 `example.com` 的子域名（不含 `example.com` 本身）；
  - 端口：只放默认 443；显式非 443 端口拒绝（kugou-lite 不用）；
  - 匹配失败时 `fetch` 返回 rejected Promise（`TypeError: fetch to <host> is not allowed by this plugin's network permission`），不发起任何网络活动。
- 自定义请求头：允许（kugou-lite 用 `x-router`/`kg-tid`/`kg-rc` 等）。但注意 §3.1 Q3 的原生行为：**自定义头会禁用 `Http.request` 的自动重定向**（否则最多 5 次）。kugou-lite 的加密接口（设备注册等）不依赖重定向，v1 接受该限制；`fetch` 收到 3xx 时按标准语义把 `Response`（`status` 301/302 等）交给插件，由插件决定（不得在沙箱内擅自跟随跨 host 重定向）。
- 跨 host 重定向剥离自定义头（mygo `HeadersStay` 的规则）：原生 `Http.request` 自身处理重定向时，若目标 host 不在白名单内，请求即失败；若在白名单内但与原 host 不同，沙箱不得把原请求的自定义头带过去——此规则须在 C++ 侧实现（或在发现原生层不剥离时，于沙箱 fetch 内关掉自动重定向、改由 JS 侧手动跟随并重建请求头；以实现时核实原生行为为准，见 §13）。
- 超时：单次 `fetch` 30s（与 `Http.request` 的 30 秒总超时一致）；扫码轮询靠插件自己的 2s `setTimeout` 循环，不靠 fetch 长挂起。

### 5.2 Response 形态（最小实现）

| 成员 | 实现 |
|---|---|
| `ok` / `status` / `statusText` | 由原生响应头映射；`ok = 200–299` |
| `headers.get(name)` | 只暴露原生给出的 8 个响应头（content-type/content-length/content-disposition/content-range/location/hx-redirect/etag/retry-after，见 §3.1 Q3）；其余返回 `null` |
| `text()` / `json()` | 从 §7 的原始字节解码（UTF-8；`json()` 即 `JSON.parse(await text())`） |
| `arrayBuffer()` | §7 的原生 ArrayBuffer |

### 5.3 与 `requestHeaders` 的关系

- kugou-lite 的 manifest **无** `requestHeaders`，v1 不实现该机制（App 代插件取图/取音频时附加请求头）。
- 但 `stream` 返回的 `headers`（插件自带）必须透传给下载器：`Downloads.enqueue({url, destination, headers})` 已支持 `headers` 选项（§3.1 §4.5 Q5 步骤 2），JS 侧播放器直接透传即可，不经过沙箱 fetch。
- 后续插件若声明 `requestHeaders`，按 mygo `headers.go` 的规则补（`hosts` 须在 network 权限内、`"*"` 不行、占位 `{setting:key}`/`{storage:key}` 实时填充、重定向不跟随携带），v1 留接口、不实现。

---

## 6. 模块加载路线（决策：运行时原生 ES 模块）

### 6.1 决定

**运行时原生 ES 模块加载，拒绝另外两条路线：**

| 路线 | 做法 | 结论 |
|---|---|---|
| A. 构建时 esbuild 打包成单文件全局脚本 | 在开发机上把插件打成全局脚本，PS5 上 `JS_Eval` 全局脚本，跑完从 `globalThis` 取导出 | ❌ 否决。PS5 本地安装（读文件夹/zip）没有构建环境可跑 esbuild；全局脚本改写破坏 `export { a as b }`（demo-plugin 在用）、顶层 `await` 语义与模块作用域隔离；每装一个插件都要一次外部构建，安装流程断在设备外 |
| B. 运行时编译字节码 | `er_runtime_compile_bytecode` 编译源码 → `JS_ReadObject` 载入插件 ctx | ❌ v1 否决。收益几乎为零（kugou-lite 2537 行，解析成本可忽略；启动时编译一次即可）；代价是字节码格式与 QuickJS 版本锁定、QuickJS 官方明言加载字节码前无安全检查、不得加载插件自带的预编译字节码（自编译的虽可信，但多一层缓存与失效管理）；仅当 §12 未确认项 3（PS5 构建 parser-off）成立时才启用作 fallback |
| C. **运行时原生 ES 模块（本设计）** | `JS_SetModuleLoaderFunc` + `JS_Eval(JS_EVAL_TYPE_MODULE)`（§6.2） | ✅ 采用。零外部构建；`export function` 与 `export { a as b }` 都由引擎原生处理；导出收集直接读模块 namespace；多文件插件（相对 `import`）天然支持 |

### 6.2 加载器规则

1. 主入口：`JS_Eval(ctx, source, len, "index.js", JS_EVAL_TYPE_MODULE)`。返回值即模块 namespace 对象（异常时按加载失败处理）。
2. `JS_SetModuleLoaderFunc(rt, nullptr, loader, state)`，loader 规则：
   - 只接受**相对路径**（`./`、`../` 开头）；裸 specifier（如 `lodash`）一律拒绝（无 node_modules 解析）；
   - 解析后必须落在插件目录内（`..` 逃出目录即拒绝，与 mygo `Load` 的 `filepath.IsLocal` 同款校验）；
   - 只读 `.js` 文件；`.ts` 在安装校验时即拒绝（PS5 上无 TS 编译器；mygo 的 `CompileTS` 无等价物），错误文案写清“PS5 沙箱不支持 TypeScript 入口，请提供编译后的 index.js”；
   - 读到的源码以 `JS_Eval(JS_EVAL_TYPE_MODULE)` 编译为模块返回；循环 import 由引擎按标准处理。
3. **导出收集**（对应 mygo `mod.Exports()`）：
   - 从模块 namespace 对象枚举自有属性名（`JS_GetOwnPropertyNames`），与 46 个标准导出 + kugou-lite 的 2 个 MV 扩展（`trackMVs`/`mvStream`，可选）取交集，记为 `exports` 集合；
   - 只收集**函数**值（非函数导出忽略并记日志）；
   - `Can(name)` 只查该集合，不启动插件（mygo 同款，供 UI 决定显示/隐藏；如无 `savedAlbums` 则不显示 Saved Albums 入口）。
4. **安装时只编译、不执行**（对应 mygo `Load`）：`JS_Eval(..., JS_EVAL_TYPE_MODULE | JS_EVAL_FLAG_COMPILE_ONLY)` 做语法校验与导出名收集；编译失败即安装失败，不写盘。顶层代码在首次调用导出时才执行（对应 mygo `start()` 的懒启动）。
5. 顶层 `await`：QuickJS 模块支持顶层 await；首次加载时若模块 pending，帧循环用 `JS_ExecutePendingJob` 驱动至 settle（mygo `start()` 的同款处理：`ErrModulePending` 时等事件循环）。
6. 安全边界：**永远不要 `JS_ReadObject` 插件目录里的任何 `.qbc`/字节码文件**；插件自带的字节码文件在安装校验时即拒绝（或忽略并记日志，由实现者定，默认拒绝更安全）。

---

## 7. 二进制通道（决策：原生 ArrayBuffer）

### 7.1 决定

**原生 `ArrayBuffer`，不选 base64。**

| 方案 | 做法 | 结论 |
|---|---|---|
| A. **原生 ArrayBuffer（本设计）** | 扩展 `network.request`，加 `responseType: "arraybuffer"`（或等价选项）；C++ 侧拿到响应字节后用 `JS_NewArrayBufferCopy` 生成 ArrayBuffer 交给插件 | ✅ 采用。kugou-lite 的 4 处 `arrayBuffer` 调用（`index.js:382/1616/1695/2113`，全是加密响应解密：设备注册与三处加密接口）**一行不用改**；QuickJS C API 原生支持（`quickjs.h:1051-1056`）；quickjs-emscripten-sync 证明 ArrayBuffer 按值传递是既定模式 |
| B. 改 `network_api.cpp` 加 base64 响应 | `Http.request` 可选返回 base64 字符串，JS 侧 `atob` → `Uint8Array` | ❌ 否决作主方案。树内无任何 base64 实现（本次 grep `network*.cpp`/`host_api.cpp` 零命中），C++ 侧要新写编码器；体积 +33%、往返两次编解码；且 `atob` 只能处理 Latin-1，二进制直通仍需小心。仅作 fallback（§7.3） |

### 7.2 实现设计（方案 A）

1. **fetch 一律按二进制取**：沙箱 `fetch` 在 C++ 侧始终以“取原始字节”模式发起请求（`network.request` 的新选项），字节缓存在 C++ 任务对象里（上限沿用 `Http.request` 的 `maxBytes`，默认 1MiB、可设至 4MiB；kugou-lite 的加密响应只有 KB 级）。
   - 这样设计的原因：`arrayBuffer()` 是在响应返回后才被调用的，事前不知道插件要文本还是二进制；二次请求（先文本、要二进制时再发一次）会破坏 POST/非幂等语义且翻倍流量。一次取字节、JS 侧按需解码是唯一正确形态。
2. **JS 侧解码**：
   - `text()`：`new TextDecoder().decode(bytes)`（UTF-8；解码失败时按替换字符处理，与 `fetch` 规范一致）；
   - `json()`：`JSON.parse(await text())`；
   - `arrayBuffer()`：直接返回缓存的 ArrayBuffer（同一 ArrayBuffer 实例可多次返回；插件侧 `new Uint8Array(await res.arrayBuffer())` 即得到可解密的字节）。
3. **C++ 侧**：`network.request` 的新选项只对沙箱 fetch 开放（React 侧 `Http.request` 的文本路径不动，向后兼容）；响应字节经 `JS_NewArrayBufferCopy(ctx, buf, len)` 生成 JS 值；字节所有权在 C++ 侧释放前复制进 QuickJS 堆，计入插件 runtime 的 256MiB 上限（大响应自然受内存上限约束）。
4. **不走的路**：`Downloads.enqueue`（只落盘）与 `fs.readFile`（只读文本）保持原样；音频文件永远不进 JS（§3.1 §4.5 Q5 步骤 4），二进制通道只服务于插件的加密 API 响应。
5. **KRC 歌词**：同样受益——KRC 内容经 `arrayBuffer` + tiny-inflate（纯 JS，已在插件内）解压，全程 JS 侧完成，不需要原生解压。

### 7.3 Fallback（仅当方案 A 落地受阻时）

若扩展 `network.request` 的改动面超出预期（如原生网络层不接受新选项），退到 base64：`Http.request` 返回体外加一个可选的 `bodyBase64` 字符串字段（C++ 侧新写 base64 编码器，约 60 行），JS 侧 `atob` → `Uint8Array`。代价：响应体积 +33%、一次 C++ 编码 + 一次 JS 解码；且须在沙箱 fetch 内对 `arrayBuffer()` 做“首次调用时才从 base64 解码并缓存”的懒转换，避免文本响应也付编解码成本。**Fallback 的触发条件由实现者在动手前判断并记录，不得静默切换。**

---

## 8. BigInt / Uint8Array 开关

### 8.1 配置（一行）

沙箱建插件 ctx 时（§2.2 步骤 3）：

```c
JSContext* plugin_ctx = er_js_new_context(plugin_rt,
    ER_JS_INTRINSIC_TYPED_ARRAYS | ER_JS_INTRINSIC_BIGINT);
```

- 标志位定义：`er_runtime.h:65`（`TYPED_ARRAYS = 1u << 2`）、`:67`（`BIGINT = 1u << 4`）。
- **React runtime 的 `ErRuntimeConfig.extra_intrinsics` 不动**（仍为 0）。沙箱代码引用了 `JS_AddIntrinsicTypedArrays`/`JS_AddIntrinsicBigInt`，链接器会把这两个 intrinsic 拉进二进制；React ctx 不受影响（intrinsic 是按 ctx 安装的）。
- 不开 `ER_JS_INTRINSIC_DATE`（插件只需要 `Date.now()`，由垫片提供）、`PROXY`、`WEAK_REF`、`EVAL`（§2.2 步骤 3）。

### 8.2 冒烟测试（§3.1 未确认项 4 的验证方法）

在沙箱 ctx（不是 React ctx）里跑以下脚本，全部通过才算开关生效：

```js
typeof BigInt === "function"
10n ** 2n === 100n
new Uint8Array([1, 2, 3]).length === 3
new Uint8Array(8) instanceof Uint8Array
typeof ArrayBuffer === "function" && new ArrayBuffer(16).byteLength === 16
new TextDecoder().decode(new Uint8Array([104, 105])) === "hi"   // 垫片
atob("aGk=") === "hi"                                            // 垫片
// kugou-lite 真实算式：mid = BigInt("0x" + md5hex) 的量级
BigInt("0x" + "d41d8cd98f00b204e9800998ecf8427e").toString().length > 30
```

- 桌面端先行：用 `er-bridge-quickjs-runtest`（`runtest_main.c`）或 `npm run test:runtime` 跑；再走 PS5 构建验证（`stage3-plan.md` §3.1 Q5 原定的两步）。
- 同步更新 `docs/NATIVE-API.md`：写明 TypedArrays/BigInt **仅在插件沙箱 ctx 内可用**，React ctx 仍无（避免文档与实现脱节；框架 AGENTS.md 要求文档同步）。

---

## 9. 超时 / 内存上限 / 卡死重启

### 9.1 内存上限

- `JS_SetMemoryLimit(plugin_rt, 256 * 1024 * 1024)`（与 mygo `memoryLimit` 同值）。
- `JS_SetMaxStackSize(plugin_rt, 1024 * 1024)`（与 React 同值）。
- 超限时 QuickJS 抛 OOM 异常 → 本次调用失败 → 按 §9.3 丢弃 runtime。GC 由 QuickJS 自行触发；帧循环空闲时可显式 `JS_RunGC` 一次（可选优化，不作要求）。

### 9.2 超时（调用超时）

- 默认 **30s**，`signIn` **5 分钟**（与 mygo `callTimeout`/`signInTimeout` 同值；kugou-lite 扫码轮询最长 4 分钟，5 分钟上限留有余量）。
- 实现：`JS_SetInterruptHandler(plugin_rt, handler, state)`；调用开始前在 state 里写 `deadline = now + timeout`；handler 每次被引擎回调时检查 `now > deadline`，超时返回 1（引擎抛中断异常），否则返回 0。
  - handler 里**只做时间比较**，不分配内存、不调 JS（`JS_SampleStack` 可用于超时日志，但只在超时已判定后调用一次，避免热路径开销）。
  - 每 runtime 一个 handler——独立 runtime 使 React 的 handler（`native_host.cpp:425` 的 `js_ticks` 计数器）完全不受影响，**不需要**区分“当前跑的是哪个 ctx”（§3.1 未确认项 2 的答案，见 §12）。
- 边界：中断只在 JS 执行中被 poll 到；插件卡在**同步原生 host 调用**里时中断不生效。因此 host C 函数必须全部是非阻塞的（§4.3）；`fetch` 的等待发生在帧循环的任务 poll 里，不在 JS 执行里，超时由任务层（30s 请求超时）与调用层（30s 调用超时）双重覆盖。
- 另设**单次调用次数上限**（防插件无限循环调 host 刷爆日志/存储）：每插件每调用最多 1000 次 host 调用（含 fetch 发起），超限即按超时同款处理（中断 + 丢弃）。数值可在实测后调。

### 9.3 卡死检测与重启

- **检测**：以 §9.2 的中断掐断为主。帧循环 stall-watch 线程（`native_host.cpp:144-168`，3 秒无 beat 即记日志）保留作观测，不作处理依据（它只能证明“卡住了”，不能安全地杀掉 JS）。
- **重启策略（定下来）：超时或 OOM → 立即丢弃整个插件 runtime，下次调用时懒重建。**
  - 不做 mygo 式的“1 秒探测后决定”（`dropIfStuck`）：单线程下探测调用本身也会被卡住，且被中断过的模块状态（半写 storage、半初始化缓存）不可信，重建比探测便宜、比探测可推理。
  - 重建 = §2.2 步骤 2–8 重跑一遍（含顶层代码重执行）。登录态不受影响（token/userid 在 `storage.json` 里，持久化）；内存缓存（`likedIndex`/`fileids` 等）重建，由插件自己在下次调用时重填。
  - 连续失败保护：5 分钟内重建超过 3 次，插件标记为“故障停用”，UI 显示错误并不再自动重试（需用户在 Plugins 页手动重启用）。防止坏插件无限重建刷屏。
- **重启范围**：只重启插件 runtime；React ctx 与 UI 不动（`er_runtime_reset` 不调用——那是重置 React UI 的）。

### 9.4 定时器

- `setTimeout`/`setInterval` 由沙箱自己的 C++ 队列实现（**不用** `er_bridge_install` 的定时器——其状态是静态单例，见 §12 项 1）。
- 队列结构：`{id, deadline_ms, interval_ms?, callback(JSValue，已 root), args}`；帧循环每帧检查到期项，在插件 ctx 内 `JS_Call` 回调；`clearTimeout/clearInterval` 按 id 取消。
- 上限 64 个并发定时器（与 React 桥的 `ER_BRIDGE_MAX_TIMERS` 同值）；超限时 `setTimeout` 抛 `RangeError`。
- 回调执行同样受 §9.2 的调用超时约束（以“本次回调 30s”计）；回调抛错时记日志、不向上传播（避免定时器回调炸掉帧循环）。

---

## 10. 调用协议（C++ ↔ 插件 JS）

照搬 mygo `plugin.go` 的 `call`/`ask`/`helperBody` 模式，改为 C++ 实现：

1. **入口**：C++ 侧 `sandbox_call(plugin, method, params_json)`：
   - 查 `exports` 集合：未导出 → 直接返回 `unsupported`，**不启动插件**（mygo `callWithin` 的第一行检查）；
   - 插件未启动 → 懒启动（§3 步骤 1–8 + 加载主入口模块）；
   - 参数：C++ 侧把参数序列化为 JSON 字符串 → `JS_ParseJSON(ctx, json)` 得 JS 值；无参数时传 `undefined`。
2. **helper 包装**（JS 注入，与 mygo `helperBody` 等价）：
   ```js
   // fn: 导出的函数；arg: 参数；ok: 成功回调；bad: (code, message) 失败回调
   try {
     Promise.resolve(fn(arg)).then(
       (r) => ok(r === undefined ? null : r),
       (e) => bad(e !== null && typeof e === "object" ? String(e.code || "") : "",
                  e !== null && typeof e === "object" ? String(e.message || "") : String(e)));
   } catch (e) {
     bad(/* 同上 */);
   }
   ```
   - `ok`/`bad` 是 C 函数：`ok` 把返回值 `JS_JSONStringify` 后交给 C++（再由 C++ 的 JSON 解析成目标结构）；`bad` 按 `code` 映射错误（下表）。
   - 这样同步导出与异步导出（`async function` / 返回 Promise）走同一条路；顶层 `await` 的模块加载已在启动时 settle。
3. **错误码映射**（与 mygo `asError` 一致 + kugou-lite 的扩展）：

   | 插件抛出的 `code` | C++ 侧错误 | UI 行为 |
   |---|---|---|
   | `signIn` | 需登录 | 弹出登录（扫码对话框） |
   | `setup` | 需配置 | 打开插件设置页 |
   | `unavailable` | 不可播/无内容 | 按普通失败显示 message |
   | `unsupported` | 不支持该操作 | 按能力缺失处理（入口不显示） |
   | `not_found`（kugou-lite 非官方码） | 普通错误 | **显示 message，不得崩溃** |
   | 其他未知 code / 无 code | 普通错误 | 显示 message（空 message 时显示通用文案“the plugin failed”） |
4. **返回值上限**：`ok` 的 JSON 序列化结果超过 8MiB 即按调用失败处理（防插件一次返回巨型对象挤爆内存；8MiB 与 `fs.readFile` 上限同量级，见 §1.1）。
5. **参数/返回值类型**：只认 JSON 值（string/number/boolean/null/array/plain object）。插件返回 `undefined` 视为 `null`；返回函数/`Symbol`/`BigInt` 时 `JS_JSONStringify` 失败 → 按调用失败处理（并记日志）。

---

## 11. 生命周期（对齐 mygo `plugin.go`）

| 阶段 | mygo 做法 | PS5 沙箱做法 |
|---|---|---|
| 发现 `Discover` | 启动时扫 `plugins/`，逐个 `Load`，失败的记日志跳过 | 同款：扫应用插件目录，逐个做安装校验（§6 步骤 4），失败的记日志、不影响其他插件 |
| 加载 `Load` | 读 manifest → 校验 → 编译 → 记导出集合；不执行代码 | 同款（§6 步骤 4）。另校验：`minAppVersion`（kugou-lite 要求 0.1.20；PS5 应用版本号由实现者定义比较规则）、`main` 在目录内、network 列表格式合法 |
| 启动 `start` | 首次调用时建 runtime + 事件循环 + host + 加载模块 | 同款懒启动（§3）。顶层代码此时跑 |
| 调用 `call` | `callWithin` 30s；`signIn` 5min | §10 |
| 设置变更 `SetSetting` | 写盘；运行中且导出了 `setSetting` 则实时通知 | §4.1：写盘 + 重启插件 runtime（kugou-lite 未导出 `setSetting`）；导出了 `setSetting` 的插件改为实时通知（与 mygo 一致） |
| 开关 | 关时 `Close()`（runtime 终止）；最后一个启用的源不能关 | 同款：关时销毁插件 runtime；至少保留一个启用源（内置源） |
| 卸载 | 停插件 → 移入回收站；数据保留 | 同款：销毁 runtime → 移文件夹；`plugin-data/<id>` 保留，重装可找回 |
| 退出 | `closeSources()` 逐个 `Close()` | 同款：应用退出时逐个销毁插件 runtime |

---

## 12. §3.1 未确认项逐项处置

| # | 未确认项（§3.1 原文） | 本设计处置 |
|---|---|---|
| 1 | `er_bridge_install`（console/screen/timers）往第二 context 重装是否与静态单例状态冲突 | ✅ **已回答：冲突，不重装。** 本次核实 `native_ui_bridge.c:129` 的 `static ERBridgeTimer s_timers[ER_BRIDGE_MAX_TIMERS]` 与 `:140` 的 `static JSValue s_timer_handlers`——定时器池与回调数组都是静态单例，绑定在 React ctx 的 JS 值上；往插件 ctx 重装会让两套 ctx 共用同一套静态槽位与同一份 handler 数组，回调归属错乱。处置：插件 ctx 不装 `er_bridge_install`/`install_screen`；console 与定时器由沙箱自己实现（§3 步骤 2、§9.4） |
| 2 | 中断处理里如何区分当前执行的是 React context 还是插件 context | ✅ **已回答：不需要区分。** 独立 runtime → 每 runtime 一个 `JS_SetInterruptHandler`（`quickjs.h:1141`），React 的 handler 与插件的 handler 互不覆盖、互不干扰。备用知识：若将来改回共 runtime，可用 `JS_SampleStack`（`quickjs.h:1143-1148`）采样栈帧函数名作归属判断，或在 C++ 调用点用线程局部变量标记“当前进入的 ctx”——两者都只是 fallback，不作主方案 |
| 3 | PS5 实际构建产物是否确为 parser-on | ⚠️ **仍未确认，且是本设计的先决条件。** 模块加载（§6）与源码 eval 都依赖解析器；若 PS5 构建实为 parser-off（`QJS_DISABLE_PARSER`），`JS_Eval` 模块加载会失败。处置：阶段 1 构建验证时加一项检查（确认 `er_runtime_load_source` 在 PS5 构建产物中可用）；若确认为 parser-off，**fallback 为 §6.1 路线 B（运行时编译字节码）**——此时字节码由沙箱在**设备上**从插件源码编译（不是加载插件自带的字节码），安全前提不变。Fallback 的触发条件须在实现前书面确认 |
| 4 | BigInt / Uint8Array 在实际构建里的可用性 | ⚠️ **仍未确认，但验证方法已定。** 配置是一行（§8.1），冒烟测试脚本已给出（§8.2）；先在桌面端 runtest harness 跑，再走 PS5 构建验证。测试目标明确为**沙箱 ctx**（不是 React ctx） |
| 5 | 设备注册的 `arrayBuffer` 需求能否绕开、或必须改 `network_api.cpp` 加 base64 响应 | ✅ **已回答：绕不开，也不需要绕。** kugou-lite 的 `arrayBuffer` 只在 4 处出现（`index.js:382/1616/1695/2113`），全是加密响应解密（设备注册 + 三处加密接口），文本接口替代不了。处置：不绕，改走原生 ArrayBuffer（§7 方案 A），插件代码零改动；base64 仅作 fallback |

---

## 13. 风险与待确认点

1. **先决条件（§12 项 3）**：PS5 构建 parser-on 须在实现模块加载器前确认；否则 fallback 字节码路线。
2. **单线程天花板**：插件 JS 执行期间 UI 仍会卡顿；“卡死不拖垮 UI”只能做到掐断后恢复（§1.1）。若将来要求真隔离，需独立线程 + 独立 runtime，超出本设计范围。
3. **自定义头 + 重定向**：`Http.request` 在自定义头存在时禁用自动重定向（§5.1）。kugou-lite 的加密接口不依赖重定向，但全量回归时须实测各接口；若某接口依赖重定向，沙箱 fetch 需手动跟随（JS 侧重建请求并剥离跨 host 头）。
4. **多插件总内存**：256MiB 是每插件上限；同时启用多个插件时总预算未定（v1 只跑 kugou-lite 一个插件；多插件并发前须实测 title 堆余量，见 `patches/platform-heap-size.patch`）。
5. **登录态与重启**：重启丢弃 runtime 后，插件内存缓存重建；若某插件把登录态只放内存不放 storage，重启会掉登录——kugou-lite 把 token/userid 放 `host.storage`，不受影响；后续插件须在兼容测试里覆盖“重启后仍登录”。
6. **`.ts` 插件**：v1 拒绝（§6.2）。mygo 的 demo 插件与 kugou-lite 均为 `.js`，v1 覆盖目标不受影响。
7. **`requestHeaders`**：v1 不实现（§5.3）。kugou-lite 不用；后续插件需要时按 mygo `headers.go` 补。
8. **npm 页面来源说明**：`quickjs-emscripten-sync` 的 npmjs.com 页面本次返回 403 未直接读到；本设计引用的该包能力（ArrayBuffer 按值传递、host 对象作全局变量、`isMarshalable`）以 npm.io 镜像文案与 `quickjs-emscripten` README 为准，且 C API 侧已用本地 `quickjs.h` 独立核实，不依赖该单一来源。

---

## 14. 实现清单（给实现者，按顺序）

> 全部是框架 C++ + 沙箱 JS 层工作；应用层 React 代码不直接碰 QuickJS。改动须按 ps5-react AGENTS.md 三件套同步（`host_api.hpp` + `runtime/js/native.js` + `docs/NATIVE-API.md`，只涉及沙箱新增的宿主入口时）。

1. **前置验证**：阶段 1 构建确认 parser-on（§12 项 3）；桌面端跑 §8.2 冒烟脚本（先验证开关本身）。
2. **沙箱骨架**（`native/shared/plugin_sandbox.{cpp,hpp}` 新建）：每插件状态结构、独立 runtime 创建/销毁、§3 的 8 步装配顺序。
3. **intrinsics 开关**：沙箱建 ctx 时传 `TYPED_ARRAYS | BIGINT`（§8.1）；`docs/NATIVE-API.md` 同步注明“仅沙箱 ctx 可用”。
4. **console + host**（§4.1 清单）：`host.setting/storage/crypto.md5/t/language/signInPrompt/platform/arch` + `console`；`host` 对象冻结；参数校验与长度上限。
5. **存储落盘**：`plugin-data/<id>/storage.json` 与 `settings.json`（0700/0600、`.part` + 改名），`locales/<语言>.json` 加载。
6. **fetch**（§5 + §7）：JS 包装 + C++ 任务表 + 白名单两层校验 + `Response{text,json,arrayBuffer}`；`network.request` 加二进制取数选项（`JS_NewArrayBufferCopy` 交接）。
7. **定时器**（§9.4）：沙箱自有队列 + 帧循环 pump（`JS_ExecutePendingJob` + 到期回调），上限 64。
8. **模块加载器**（§6）：`JS_SetModuleLoaderFunc`（相对路径 + 目录内校验 + 仅 `.js`）+ 主入口 `JS_EVAL_TYPE_MODULE` + 导出收集 + 安装时 COMPILE_ONLY 校验。
9. **调用协议**（§10）：helper 包装 + JSON 编解码 + 错误码映射（含 `not_found` 按普通错误）+ 8MiB 返回值上限。
10. **超时/重启**（§9）：`JS_SetInterruptHandler`（30s/5min）+ 256MiB + 丢弃重建 + 5 分钟 3 次故障停用。
11. **生命周期与 UI 接线**（§11）：发现/加载/懒启动/开关/卸载/退出；`signInPrompt` 状态 → React 扫码对话框；Plugins 页权限确认对话框（网络域名清单；process 权限明示 PS5 不支持）。
12. **验证**：kugou-lite 33 个导出逐项调用（先 `Can()` 检查，再实际调用）；扫码登录全流程；设备注册（`arrayBuffer` 路径）专项验证；超时注入测试（死循环插件 30s 被掐断、UI 可恢复）；OOM 注入测试（256MiB 上限触发重启）。

## 附录：关键锚点

- `stage3-plan.md` §3.1（Q1–Q6、未确认项 5 项、最大风险点 2 项）；`research/mygo-ui-mapping.md` §2（插件系统）、§5（kugou-lite 清单：46 标准导出、17 host API、9 域名白名单）。
- mygo（本地 `~/workspace/work/kugou/mygo-music`，`a717245`）：`internal/plugin/plugin.go`（`callTimeout` 30s、`signInTimeout` 5min、`stuckAfter` 1s、`memoryLimit` 256MiB、`Load`/`start`/`callWithin`/`dropIfStuck`/`helperBody`）、`internal/plugin/host.go`（`installHost`）、`internal/plugin/source.go`（46 导出转发）、`internal/music/fetch.go`（`HeadersStay`）。
- ps5-react（本地 `~/workspace/work/ps5-mygo/ps5-react`）：`.deps/embeddedReact/bridges/quickjs/er_runtime.h:63-67,180`、`er_runtime.c:333-375,394,549,553`、`native_ui_bridge.c:52-53,129,140`、`native/shared/js_heap.hpp:19`、`native/ps5/native_host.cpp:389,425`、`native/shared/host_api.hpp:113`、`.deps/quickjsSource/quickjs.h:494,504,519-521,528,537,539,1013,1051-1056,1140-1141,1143-1148,1179-1184,1211`。
- hermes-codemode：`github.com/junbo-hh/hermes-codemode`（README + `codemode.py`，commit `461136d`）。
- quickjs-emscripten-sync：npm `quickjs-emscripten-sync` 1.11.0（npm.io 镜像文案；npmjs.com 本次 403）；`justjake/quickjs-emscripten` README。
- QuickJS-ng 官方文档：`quickjs-ng.github.io/quickjs/developer-guide/intro/`（“The QuickJS C API”）。
- kugou-lite（仅纯文本阅读，未执行代码）：`~/workspace/work/kugou/mygo-music-kugou-lite/plugin.json`（9 域名、2 select 设置）、`README.md`、`index.js`（2537 行；`fetch` 5 处调用点、`arrayBuffer` 4 处：`382/1616/1695/2113`、`setTimeout` 2 处：`85/512`、无 `new URL(`/`Proxy`/`WeakRef`、自带 `locales/zh-CN.json`）。
