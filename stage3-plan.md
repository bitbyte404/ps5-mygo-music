# PS5 版 mygo-music — 阶段 3 脚手架计划（草稿，待阶段 1 verify PASS 后执行）

> 状态：草稿。阶段 1（环境重建 + starter 构建 verify PASS）完成前不要开始写应用代码。
> 依据：research/mygo-ui-mapping.md（对照表 56 行、§4 移植注意点、§5 kugou-lite 清单）、ps5-react AGENTS.md（以它为准的工作流与边界）。

## 0. 前置条件
- 阶段 1 完成：starter 构建 verify PASS（见 PROGRESS.md）。
- 读过 ps5-react AGENTS.md 与 README.md、docs/NAVIGATION.md、docs/NATIVE-API.md、docs/TAILWIND.md。
- 读过 research/mygo-ui-mapping.md §1（界面）、§3（对照表）、§4（移植注意点）、§5（kugou-lite 清单）。

## 1. 应用位置与脚手架
- 应用目录：`~/workspace/work/ps5-mygo/apps/mygo`（项目自有，不放在 ps5-react 仓库内，避免与框架源码混在一起）。
- 用 `npm run create -- --name mygo --title-id PPSA99054` 脚手架（在 ps5-react 内执行），再把生成的应用移到 `apps/mygo`；或直接在 `apps/mygo` 按 starter 结构手建。构建用 `--app-dir` 外部目录（cli.py 已支持，见 env-setup.md）。
- titleId：PPSA99054（starter 是 PPSA99053，99052 是概念验证；若发现冲突再换 99xxx 段内未用号，并在 PROGRESS.md 记录）。
- app.json：**不要加 "category"**；要音视频解码加 `"video": true`（阶段 4 需要，先加上）；render/surface 按 starter（2560×1440 / 1920×1080）起步，电视缩放按 §4.2 复核。
- 仓库纪律：应用代码放项目自己的 git 仓库（~/workspace/work/ps5-mygo/ 如已初始化则用它）；可以本地 commit，不 push、不开 PR；提交前确认锁文件（package-lock.json、bun.lock、dependencies.lock.json）没有改动；不提交 .deps/、.build/、dist/、node_modules/、凭证、主机地址（ps5-react AGENTS.md 同款要求）。

## 2. UI 复刻范围（v1）
按对照表 §3 的 56 行，v1 只做以下，分两批：
- 第一批（骨架 + 主流程）：侧栏导航（行 1/4/5/6/7）、首页（行 20 + 最近播放/歌单网格）、搜索（行 3/52）、歌单/喜欢/专辑页头与曲目行（行 10/11/14）、播放条（行 21–28）、Now Playing 基础版（行 29/31/36/39/43，见下）。
- 第二批（插件与设置）：Plugins 页（行 46/47/48/49）、扫码登录对话框（行 50）、Toast（行 51）、歌曲菜单（行 53）、歌单编辑（行 54，上下移动代替拖动）。
- 明确砍掉（v1 不做，见 §4.3）：Fog shader（行 32）、烟雾彗星（行 25 的烟雾部分）、glare/倾斜（行 33 简化）、逐词舞台 Steps/Tilt（行 38 只做 Flow 简化版）、磁带播放器（行 35 暂缓）、字幕 ASR（行 42 仅显示插件文本）、黑胶旋转可做简化版（CSS 旋转，见行 35）。
- 手柄导航（§4.1，最大重构点）：先定键位表再逐屏实现——×确认、○返回、△菜单、□切换、L1/R1 翻页或切歌、R2/L2 快进快退；三个焦点域（侧栏↔内容区↔播放条）+ 域间切换；焦点必须始终可见（描边/底色/缩放至少其一）；用 FocusScope + focusable + onPress（ps5-react AGENTS.md 要求），不要手动维护 focus index。
- 电视适配（§4.2）：1080p 基准缩放，正文下限 14–16，安全区四周留 5% 或至少 48px@1080p，焦点态不只靠颜色。
- 动效：弹簧数值直接复用 §1.4 的时长/Bounce（340ms NP、280ms 胶囊、550ms 喜欢 pop 等），映射为 CSS transition/animation 近似值；逐项调参比对，不可声称与 mygo“一致”；保留减动效开关。
- 帧预算：进度/时间码节流更新（1s 或 100ms），歌词只在行切换时更新，NP 打开且静止时下层页面不构建（照 mygo 的做法）。

## 3. 插件沙箱（核心难点，见 §4.5 勘误后版本）
- **缺的是沙箱，不是 JS 引擎**：ps5-react 的 React 跑在 QuickJS-ng 0.15.0 里；加载器要在 QuickJS 之上搭沙箱。
- 先做技术侦察（写代码前）：读 ps5-react 的 runtime/js（Embedded React 如何建 QuickJS 上下文）、native/shared/host_api.hpp（`globalThis.__ps5ReactNative` 的 ABI）、docs/NATIVE-API.md，确认：能否创建第二个独立的 QuickJS 上下文（与 React 上下文隔离）；能否在运行时 eval/加载任意 JS 模块；fetch/网络能力走哪条原生 API；超时与内存上限有没有现成机制。把结论写进本文件 §3.1，不确定的写“未确认”，不要猜。
- 沙箱必须提供（按 §5.3 清单，kugou-lite 实际用到的）：
  - `host.setting(platform/autoVip)`、`host.storage.get/set/remove`、`host.crypto.md5`、`host.t`、`host.signInPrompt({qr, text})`、`console.log`。
  - 全局 `fetch`（域名白名单：仅 manifest 的 network 列表；kugou-lite 是 9 个 *.kugou.com 域名）。
  - `BigInt`、`TextEncoder`/`TextDecoder`、`atob`/`btoa`、`Uint8Array`、`setTimeout`、`Promise`、`URL`、`JSON`（QuickJS 原生提供或由加载器补齐；BigInt 先跑冒烟测试验证）。
  - 模块加载：解析插件的 ES 模块导出（`export function` 收集），只收集 mygo 46 个标准导出 + kugou-lite 的 2 个 MV 扩展（trackMVs/mvStream，可选，v1 可不实现）。
  - 30s 调用超时、256MB 内存上限、卡死重启（插件卡死不拖垮 UI；重启只重启插件上下文）。
  - 错误码映射：`signIn`/`unsupported`/`unavailable`/`not_found`（非官方码）按普通错误显示 message，不得崩溃。
- 插件安装：先实现本地安装（读插件目录 + manifest 校验 + 权限确认对话框，见 §2.2/行 49）；GitHub/深链安装放 v1 后。
- **安全红线（bitbyte404 kugou-lite 插件）**：用户已说“可以用这个插件验证”，视为批准用它做验证；但执行时只允许在沙箱/测试沙盒内加载，禁止在开发机上直接 node/裸跑它的 index.js，禁止在其目录内运行 git 或包管理器命令，禁止复制/移动其文件到 home、配置目录、仓库、PATH 或工具中。登录二维码经总协调转给用户扫码；登录态存 ~/workspace/work/ps5-mygo/credentials/（700/600，已 gitignore），凭证值绝不写进聊天和报告正文。

### 3.1 技术侦察结论（2026-12-04）

> **修订标注（2026-12-04 研究后）**：其中“mp3/flac 相关”与“二进制死胡同”等结论已被本次研究修正/解决，见 §3.2。§3.1 原文保留作历史记录。

> 只读侦察，未改框架文件。QuickJS 版本：`dependencies.lock.json:67-72`，quickjs 0.15.0，revision `433941b99fb3c5e7f98b7ebd78727972bcf467ee`（quickjs-ng，补丁 `patches/quickjs-sample-stack.patch`）。ABI：`globalThis.__ps5ReactNative` 为 ABI v10（`native/shared/host_api.hpp:4`）。先纠正 §3 原文一处错误：**JS 堆上限不是 256MB**——`kJsMemoryLimit = 64 * 1024 * 1024`（`native/shared/js_heap.hpp:19`），且 React 与插件上下文若共用一个 runtime 则共用这 64MiB。

#### Q1. 能否创建第二个独立的 QuickJS 上下文？
**结论：技术上可行，但必须改框架 C++，应用层（JS/JSX）做不到；且隔离是不完全的。**
- 现有代码只建一个 runtime + 一个 context，且是单例：静态 `s_rt`/`s_ctx`（`.deps/embeddedReact/bridges/quickjs/er_runtime.c:50`），`er_runtime_init` 用 `JS_NewRuntime2` 建 runtime（`:541`）、`install_globals` 建唯一 context（`:558`、`:388-408`）；`er_runtime_reset` 只重建这一个 context（`:896-904`）。
- 建第二个上下文的积木是公开导出的：`er_js_new_context(JSRuntime*, extra_intrinsics)`（`.deps/embeddedReact/bridges/quickjs/er_runtime.h:180`），内部用 `JS_NewContextRaw` + lite intrinsics（`er_runtime.c:333-375`）。QuickJS 允许多 context 共享一个 runtime，所以可以在同一 runtime 内再建一个插件 context。
- 但隔离有限，三点硬约束：① 内存上限、GC、中断处理都是 **runtime 级**，不是 context 级——`JS_SetMemoryLimit`（`er_runtime.c:553`）管的是整个 runtime 的 64MiB，插件吃满会连 UI 一起 OOM；② 所有 JS 都跑在**渲染线程**上（`host_api.hpp` 头注释“Everything runs on the render thread”；帧循环 `native/ps5/native_host.cpp:491`），插件 JS 执行期间帧循环照样被占住，context 隔离 ≠ 线程隔离；③ `install_host_globals`（装 `__ps5ReactNative`）与 `er_bridge_install`（装 console/screen/timers/React 桥）只对 `s_ctx` 调用（`er_runtime.c:388-408`），第二个 context 默认没有 console、没有 setTimeout——需沙箱 C++ 代码手动安装（`ps5_react_install_host_api(ctx)` 本身接受任意 `JSContext*`，`host_api.hpp` 有声明；但 `er_bridge_install` 的定时器等状态是静态单例，`native_ui_bridge.c:129`，往第二 context 重装是否冲突——**未确认**）。
- 真正的进程/线程级隔离不存在；要独立线程 + 独立 `JSRuntime`（各自 `JS_NewRuntime2`、各自内存上限、各自中断处理）才能真隔离，那已超出当前框架结构，需另立方案。

#### Q2. 能否在运行时 eval/加载任意 JS 模块？
**结论：源码 eval 可行（PS5 构建保留了解析器），但只对 React 的单例 context 有现成入口；ES 模块（import/export）无加载器，无法直接加载。**
- 解析器在：`ER_BRIDGE_QUICKJS_LITE` 默认 OFF（`.deps/embeddedReact/bridges/quickjs/CMakeLists.txt:42`），PS5 的 `native/ps5/CMakeLists.txt:74-76` 未开启它（只关了 SMOKE/RUNTEST/SPLITTEST/GCTEST/COMPILE）；且 PS5 host 直接用 `er_runtime_load_source` 加载源码 bundle（`native/ps5/native_host.cpp:409`）。`er_runtime_load_source` 用 `JS_Eval(..., JS_EVAL_TYPE_GLOBAL)`（`er_runtime.c:877-879`）。JS 层 `eval()` 也恒可用（`install_globals` 恒加 `ER_JS_INTRINSIC_EVAL`，`er_runtime.c:394`）。
- 但 `er_runtime_load_source` / `er_runtime_load_bytecode`（`er_runtime.c:567`，`JS_ReadObject`）都只操作单例 `s_ctx`；**没有“在任意 context 里 eval”的公开 API**，沙箱需自己调 `JS_Eval`/`JS_ReadObject`（C++ 侧）。
- 模块：全仓库无 `JS_SetModuleLoaderFunc`、无 `JS_EVAL_TYPE_MODULE` 调用；`er_runtime` 只认全局脚本与字节码（ERCF 容器也只有 vendor/app 字节码节，`er_runtime.c:870-874`）。插件 `index.js` 的 `import`/`export` 无法直接加载。**可行路线二选一**：① 构建时用 esbuild 把插件打成单文件全局脚本（框架自身就是这么做的：`tools/build_ps5.py:130-131` 把 JS bundle 以源码嵌进 `proof_bundle`）；② 运行时用 `er_runtime_compile_bytecode`（`er_runtime.c:584-613`，一次性 runtime 编译源码）把插件源码编译成字节码，再 `JS_ReadObject` 进插件 context。两种都需 C++ 侧接线；`export function` 的收集需在打包产物上做（全局脚本跑完后从 globalThis 上取导出的对象，或编译时改写）。
- 未确认：PS5 实际构建产物是否确为 parser-on（证据链是 CMake 默认 + `load_source` 调用；未反查阶段 1 构建出的二进制）。

#### Q3. fetch/网络走哪条原生 API？
**结论：无全局 fetch；文本走 `Http.request`，二进制走 `Downloads.enqueue`（只落盘，不回 JS）；PS5 需 `networking: true` + `filesystemAccess: "console"`（apps/mygo 已加）；域名白名单原生层没有，须沙箱自己在 JS 层做。**
- 无全局 fetch、raw socket、WebSocket（`docs/NATIVE-API.md:400-404`，“Not yet available”）。
- `Http.request`（原生 `network.request(url, options)`，task ID + submit/cancel/poll，`host_api.hpp:49-53`；JS 包装 `runtime/js/native.js:314-335`）：有界**文本/JSON**——`maxBytes` 默认 1MiB、可设 1B–4MiB，请求体 ≤1MiB UTF-8，30 秒总超时；只暴露 8 个响应头（content-type/content-length/content-disposition/content-range/location/hx-redirect/etag/retry-after）；**二进制请求/响应体不暴露**；自定义头会禁用自动重定向（否则最多 5 次，HTTPS 不可降级 HTTP）；TLS 校验恒开启（`docs/NETWORKING.md:215-249`，`docs/NATIVE-API.md:144-166`）。
- `Downloads.enqueue`（原生 `network.download(url, path, options)`，`host_api.hpp:46-48`；JS 包装 `runtime/js/native.js:339-349`）：二进制下载**只写原生磁盘**——`destination` 父目录须已存在，写 `destination.part` + `destination.resume`，支持断点续传、分片 SHA-1、整文件 SHA-256（`docs/NETWORKING.md:43-59,86,114-118`）。字节不回 JS。
- 白名单：原生网络层无域名白名单（`native/shared/network.cpp` 只有连接数/并发控制，无 allowlist 检查）。沙箱的 `fetch` 包装器须在 JS 层解析 URL、比对 manifest 的 9 个 `*.kugou.com` 域名，通过后才调 `Http.request`/`Downloads.enqueue`。
- 直接影响（见 Q6）：kugou-lite 的 `fetch` 用法（自定义头 `x-router`/`kg-tid`/`kg-rc`、读 `arrayBuffer`）不能 1:1 映射——自定义头可行（但会禁用自动重定向），`arrayBuffer` 无原生通道。

#### Q4. 超时与内存上限有没有现成机制？插件卡死重启是否可行？
**结论：内存上限现成但全局共享；超时无现成机制，需新写中断处理（C++ 改动）；卡死重启只对沙箱自建的 context 可行，且只能做到“掐断后恢复”，做不到“执行期间 UI 不卡”。**
- 内存：现成。`JS_SetMemoryLimit` 64MiB（`native/shared/js_heap.hpp:19`；`native/ps5/native_host.cpp:389`；`er_runtime.c:553`），另有 `JS_SetMaxStackSize` 1MiB（`native_host.cpp:388`；`er_runtime.c:549`）；空闲帧 GC 由 `GcScheduler` 调度（`native/shared/js_heap.hpp`，`native_host.cpp:518`）。但上限是 runtime 级：插件与 React 共用 64MiB；要给插件单独的上限须另建 `JSRuntime`。
- 超时：无现成“调用超时”。`JS_SetInterruptHandler` 已被两处占用：`native_host.cpp:425-427` 的 `js_ticks` 计数器（恒返回 0，从不中断）和 `JsProfiler`（`native/shared/js_profiler.cpp:19-23`，仅 `dev/profile.txt` 开启时）。QuickJS 的中断处理是**每个 runtime 只有一个**，后设置的覆盖先设置的；且 handler 签名只有 `(JSRuntime*, void*)`，如何区分当前跑的是 React context 还是插件 context——**未确认**（需查 QuickJS-ng 是否有取当前 context 的办法）。实现超时需改 C++：把 handler 换成带截止时间的版本，超时返回非零抛错；且 React 代码也会被同一个 handler 计时，需小心误杀。
- 卡死检测现成一半：stall-watch 线程只打日志不处理（`native_host.cpp:144-168`：3 秒无 beat 即记 `stall: loop stuck … phase=… call=… js_ticks=+…`，含 JS 是否还在推进的判断依据）。`er_runtime_reset()` 可重建 React context（`er_runtime.c:896-904`），但它同时重置 React UI（`er_reset` 清场景），且只针对单例 `s_ctx`；“只重启插件 context”无现成 API，须沙箱自己 `JS_FreeContext` + `er_js_new_context` + 重装 host globals。
- 关键限制：插件死循环时帧循环本身被卡住，中断处理只有在 QuickJS 执行中 poll 到时才生效；“不拖垮 UI”只能做到掐断后恢复，不能做到执行期隔离。

#### Q5. BigInt 与 Uint8Array 是否可用？
**结论：QuickJS-ng 0.15.0 本身支持，但 ps5-react 的实际构建默认不启用——出厂状态下两者都不可用；修复成本低（一行 C++ 配置），但本次未跑冒烟测试，实机仍待验证。**
- 机制：`er_js_new_context` 只在 `extra_intrinsics` 标志位时才加 `JS_AddIntrinsicTypedArrays`（`er_runtime.c:359`）与 `JS_AddIntrinsicBigInt`（`er_runtime.c:367`）；标志位定义在 `er_runtime.h:65,67`。两 host 的 `ErRuntimeConfig` 均未设置 `extra_intrinsics`（`native/ps5/native_host.cpp:385-392` 与 `native/desktop/host.cpp:213-219` 均只设 screen/memory/stack/`install_host_globals`，未设该字段 → 0 → 仅 lite 集）。
- 区分清楚：`docs/NATIVE-API.md:40` “运行时无 typed arrays”指的是 **JS 层**（QuickJS context 里没有 TypedArray/ArrayBuffer/DataView 内置对象），不是过桥层；但过桥层同样不支持二进制（见 Q6，`host_api.cpp` 无任何 ArrayBuffer 转换）。
- 其余 §5.3 清单项的 JS 侧状态：`Promise`/`JSON`/`Map`/`Set`/`RegExp` 可用（lite 集自带，`er_runtime.c:333-375`）；`setTimeout`/`setInterval` 可用（`er_bridge_install` 提供，`native_ui_bridge.c:2939-3002`，上限 64 个并发定时器 `ER_BRIDGE_MAX_TIMERS`，`native_ui_bridge.c:52-53`）；`Date` 只有 `Date.now()`（无 Date 对象）；`Proxy`、`WeakRef` 不可用。`TextEncoder`/`TextDecoder`/`atob`/`btoa`/`URL` 在桥与原生层**完全不存在**（全仓库 grep 无结果），须沙箱用纯 JS 补齐（`TextEncoder` 可基于 `Uint8Array` 实现；`atob`/`btoa` 纯 JS 可写；`URL` 需手写解析或复用插件自带的解析）。
- **未确认 + 验证方法**：本次未构建/未跑冒烟测试（无现成 `qjs` 二进制；`er-bridge-quickjs-runtest` 需另行编译，见 `.deps/embeddedReact/bridges/quickjs/runtest_main.c`）。验证方法：① 桌面端用 runtest harness（或 `npm run test:runtime`）跑含 `typeof BigInt`、`new Uint8Array(8)`、`10n ** 2n` 的脚本；② 在 `ErRuntimeConfig.extra_intrinsics` 加上 `ER_JS_INTRINSIC_BIGINT | ER_JS_INTRINSIC_TYPED_ARRAYS` 后跑 `npm test`，再走 PS5 构建验证。注意该改动会改 React context 的 JS 表面，须同步更新 `docs/NATIVE-API.md` 并按框架 AGENTS.md 要求验证。

#### Q6. 值过桥限制对 host API 设计有什么具体影响？
**结论：过桥只认 string/number/boolean/plain object/array/null（`docs/NATIVE-API.md:40-41`）；`host_api.cpp` 的转换也只用 `JS_ToCString`/`JS_NewObject` 等，无 ArrayBuffer 通道；`fs.readFile` 只返回 UTF-8 文本且限 8MiB（`host_api.hpp:110`，`kMaxReadBytes = 8 * 1024 * 1024`）。对 §5.3 的 host API 逐项影响：**
- `host.storage.get/set/remove`：只能存字符串——`guid`/`mid`/`auth{token,userid}`/`account` 等本来就是字符串，可行；二进制（AES 密钥字节、KRC 原始字节）须先 base64/hex 编码再存，读出后在 JS 侧解回 `Uint8Array`（依赖 Q5 的 TypedArrays 开关）。
- `host.crypto.md5(text)`：入参/出参都是字符串，无影响；签名用的全是文本，可行。RSA/AES 全部在 JS 侧用插件自带的手写实现，不经过原生 crypto。
- `host.signInPrompt({qr, text})`：纯对象/字符串，可行；但二维码图片本身不能过桥传——只能传 URL 字符串，UI 侧用 `<Image source={{uri}}>` 加载（`image.load` 走原生，ABI v3）。
- `host.t` / `host.setting`：字符串进出，无影响。
- `fetch`：`Http.request` 的 body 与响应 body 都是 string；插件要的 `arrayBuffer`（设备注册响应解密）**没有原生通道**：`Downloads.enqueue` 能把二进制落盘，但 `FileSystem.readFile` 读不了二进制——这是死胡同。须在沙箱设计阶段定方案：改 `network_api.cpp` 让 `Http.request` 可选返回 base64（C++ 改动），或插件改走文本接口避开 `arrayBuffer`（设备注册接口返回加密二进制，大概率绕不开——**未确认**，见最大风险点）。
- 数字精度：JS number 是 double；64 位 id 框架用十进制字符串保留（`host_api.hpp` 的 device/inode 注释）；插件的 BigInt `mid` 计算若走 number 会丢精度，必须用 BigInt（回到 Q5）。
- 调用形态：所有原生调用同步且在渲染线程上（`host_api.hpp` 头注释），`host.*` 设计必须同步返回、便宜、不得阻塞；异步能力（扫码每 2s 轮询、最长 4 分钟）只能靠 `setTimeout` + `Promise` 在 JS 侧搭，不能靠原生回调。

#### 未确认项汇总
1. `er_bridge_install`（console/screen/timers）往第二 context 重装是否与静态单例状态冲突（Q1）。
2. 中断处理里如何区分当前执行的是 React context 还是插件 context（Q4）。
3. PS5 实际构建产物是否确为 parser-on（Q2，证据链是 CMake 默认 + `load_source` 调用，未反查二进制）。
4. BigInt / Uint8Array 在实际构建里的可用性（Q5，未跑冒烟测试；验证方法见 Q5）。
5. 设备注册的 `arrayBuffer` 需求能否绕开、或必须改 `network_api.cpp` 加 base64 响应（Q6）。

#### 沙箱实现的最大风险点
1. **二进制进不了 JS**：`Http.request` 只给文本，`Downloads.enqueue` 只写文件，`FileSystem.readFile` 只读文本——插件设备注册（AES+RSA，依赖 `arrayBuffer`）与 KRC/AES 解密所依赖的二进制通道在现有原生 API 里不存在；不改 C++ 就无解，须在沙箱设计阶段就定方案（改 `network_api.cpp` 增加 base64 响应，或原生侧加 crypto），不能留到联调时再发现。
2. **单线程 + 共享 runtime**：插件 JS 与 React 同线程、同 64MiB 堆；中断处理是 runtime 级唯一且已被占用，超时/隔离都要改 C++，且即便掐断成功，插件执行期间 UI 仍会卡顿——“卡死不拖垮 UI”只能做到事后恢复，不能做到执行期隔离；若要求真隔离，需独立线程 + 独立 `JSRuntime`，超出当前框架结构。

### 3.2 沙箱修订设计（2026-12-04 研究后）

> 依据：`research/sandbox-design.md`（2026-12-04，四路研究之一）。§3.1 的侦察结论仍是事实基础，但以下 6 项决策已把“技术上可行但隔离不完全”的开放问题定为具体方案；§3.1 Q6 的“二进制死胡同”已由决策 4 解决。实现清单见 sandbox-design.md §14（12 项，按顺序落地）。

#### 决策 1：每插件独立 JSRuntime + 一个 JSContext，不与 React 共 runtime
- 理由：内存上限、GC、中断处理都是 runtime 级，不是 context 级；共 runtime 则插件 OOM/超时都会拖垮 UI（§3.1 Q1 的方案 A 已否决）。
- 做法：新文件 `native/shared/plugin_sandbox.{cpp,hpp}` 持有每插件一份状态；建 runtime 用 `JS_NewRuntime2(js_heap_functions(), nullptr)` → `JS_SetMemoryLimit(rt, 256MiB)` → `JS_SetMaxStackSize(rt, 1MiB)` → `JS_SetInterruptHandler` → `JS_SetRuntimeOpaque`；建 ctx 复用 `er_js_new_context(rt, …)`（决策 5 的标志位）。不要对插件 ctx 调用 `er_bridge_install`/`install_screen`，不要装 `__ps5ReactNative`（`ps5_react_install_host_api` 不调用）。
- 否决：独立线程 + 独立 runtime（真执行期隔离）超出当前框架结构，v1 不做，列为远期演进。单线程天花板仍在：插件 JS 执行期间 UI 仍会卡顿，只能做到掐断后恢复（见下“限制”）。

#### 决策 2：host API 注入清单——沙箱自有 `host` 对象，明确不给的项也定死
- 注入方式：`host` 是宿主构造的普通对象，其函数是原生 C 函数（`JS_NewCFunction`），不是 JS 代码字符串拼出来的；注入后冻结（`JS_PreventExtensions`，属性不可写不可配置），插件改不了它。
- 必须实现（kugou-lite 跑通所必需）：`host.setting(key)`（同步读 `settings.json` 字符串 map，未知 key 返回 `""`）、`host.storage.get/set/remove`（同步，JSON 存取，落盘 `plugin-data/<id>/storage.json`，目录 0700、文件 0600、写 `.part` 再改名；纯同步、无锁等待）、`host.crypto.md5(text)`（同步 → hex string，入参只接受 string）、`host.t(text)`（读插件 `locales/<语言>.json`，未命中返回原文）、`host.language()`（`"zh-CN"`/`"en"`）、`host.signInPrompt({qr, text})`（C 函数写进沙箱共享状态，React 侧轮询渲染扫码对话框；QR 只传 URL 字符串）、`console.log/info/warn/error`（前缀 `plugin <id>:`，永不抛错）、`host.platform`/`host.arch`（冻结字符串常量，`"ps5"`）。
- 明确不给（v1）：`host.spawn`（无 shell/子进程概念；manifest 含 `permissions.process` 的插件在安装校验时即拒绝或明示“PS5 不支持”）、`host.webSignIn`/`host.waitForRedirect`（无内嵌浏览器窗口）、`host.openURL`（无系统浏览器可开）、`host.removeDataDir`（减少文件删除面，清理走卸载流程）、`host.dir`/`host.dataDir`（不暴露真实路径字符串）、`host.crypto.aesEcbEncrypt`（kugou-lite 未使用，AES 全在 JS 侧手写）。
- 共同规矩：所有 host C 函数只接受白名单内的参数类型（其余抛 `TypeError`）、永不阻塞渲染线程、入参字符串设长度上限（如 `md5` 入参 ≤1MiB，`storage.set` 单值 ≤1MiB，超限抛 `RangeError`）。

#### 决策 3：运行时原生 ES 模块加载
- 做法：`JS_SetModuleLoaderFunc(rt, nullptr, sandbox_module_loader, state)` + 主入口 `JS_Eval(ctx, source, len, "index.js", JS_EVAL_TYPE_MODULE)`；loader 只接受相对路径（`./`、`../` 开头，裸 specifier 一律拒绝），解析后必须落在插件目录内（`..` 逃出即拒绝），只读 `.js` 文件（`.ts` 在安装校验时即拒绝，文案写清“PS5 沙箱不支持 TypeScript 入口”）；导出收集从模块 namespace 枚举自有属性名，与 46 个标准导出 + kugou-lite 的 2 个 MV 扩展（`trackMVs`/`mvStream`，可选）取交集，只收集函数值；`Can(name)` 只查该集合、不启动插件。
- 否决另外两条路线：① 构建时 esbuild 打包成单文件全局脚本——PS5 本地安装没有构建环境可跑 esbuild，且破坏 `export { a as b }`、顶层 `await` 语义与模块作用域隔离；② 运行时编译字节码——收益几乎为零（kugou-lite 2537 行，解析成本可忽略），且字节码格式与 QuickJS 版本锁定、QuickJS 官方明言加载字节码前无安全检查、不得加载插件自带的预编译字节码；仅当 §3.1 未确认项 3（PS5 构建 parser-off）成立时才启用作 fallback。
- 安装时只编译、不执行：`JS_Eval(..., JS_EVAL_TYPE_MODULE | JS_EVAL_FLAG_COMPILE_ONLY)` 做语法校验与导出名收集；顶层代码在首次调用导出时才执行（懒启动）。

#### 决策 4：二进制通道走原生 ArrayBuffer
- 做法：扩展 `network.request`，加 `responseType: "arraybuffer"`（或等价选项）；沙箱 `fetch` 在 C++ 侧始终以“取原始字节”模式发起请求，字节缓存在 C++ 任务对象里（上限沿用 `Http.request` 的 `maxBytes`，默认 1MiB、可设至 4MiB），响应字节经 `JS_NewArrayBufferCopy(ctx, buf, len)` 生成 ArrayBuffer 交给插件；JS 侧按需解码：`text()` 用 `TextDecoder`、`json()` 即 `JSON.parse(await text())`、`arrayBuffer()` 直接返回缓存的 ArrayBuffer。
- 效果：kugou-lite 的 4 处 `arrayBuffer` 调用（`index.js:382/1616/1695/2113`，全是加密响应解密）**一行不用改**；§3.1 Q6 的“死胡同”至此解决。音频文件永远不进 JS（`Downloads.enqueue` 只落盘、`fs.readFile` 只读文本保持原样）。
- Fallback（仅当方案 A 落地受阻时）：改 `network_api.cpp` 加 base64 响应（C++ 侧新写 base64 编码器约 60 行，JS 侧 `atob` → `Uint8Array`），代价是体积 +33% 与往返编解码；**触发条件由实现者在动手前判断并记录，不得静默切换**。

#### 决策 5：BigInt / Uint8Array 只在沙箱 ctx 开
- 配置（一行）：沙箱建插件 ctx 时 `er_js_new_context(plugin_rt, ER_JS_INTRINSIC_TYPED_ARRAYS | ER_JS_INTRINSIC_BIGINT)`；**React runtime 的 `ErRuntimeConfig.extra_intrinsics` 不动**（仍为 0）。不开 `ER_JS_INTRINSIC_EVAL`（插件不需要 JS 层 `eval()`/`Function`，是最常见的沙箱逃逸口）、`DATE`（只有 `Date.now()` 需求时由垫片提供）、`PROXY`、`WEAK_REF`（kugou-lite 未使用）。
- 冒烟测试（sandbox-design.md §8.2，须在沙箱 ctx 跑，不是 React ctx）：`typeof BigInt`、`10n ** 2n === 100n`、`new Uint8Array([1,2,3]).length === 3`、`new ArrayBuffer(16).byteLength === 16`、垫片 `TextDecoder`/`atob`、以及 kugou-lite 真实算式量级的 `BigInt("0x" + md5hex)`；桌面端 runtest harness 先行，再走 PS5 构建验证。`docs/NATIVE-API.md` 同步注明 TypedArrays/BigInt **仅在插件沙箱 ctx 内可用**。
- 垫片（纯 JS 前置脚本，在插件代码之前 eval）：`TextEncoder`/`TextDecoder`（基于 `Uint8Array`）、`atob`/`btoa`（纯 JS，Latin-1 语义）、`setTimeout`/`setInterval`/`clearTimeout`/`clearInterval`（沙箱自有队列，见决策 6）、`Date.now`。`URL` v1 不实现（kugou-lite 全文 grep `new URL(` 零命中）。

#### 决策 6：超时 / OOM 丢弃 runtime，懒重建
- 超时：`JS_SetInterruptHandler(plugin_rt, handler, state)`，每 runtime 一个 handler，超时归属天然清晰（React 的 handler 完全不受影响）；默认 **30s**，`signIn` **5 分钟**（与 mygo `callTimeout`/`signInTimeout` 同值；kugou-lite 扫码轮询最长 4 分钟，留有余量）。handler 里只做时间比较，不分配内存、不调 JS。
- 内存：`JS_SetMemoryLimit(plugin_rt, 256MiB)`（**每插件**上限，与 mygo `memoryLimit` 同值；v1 只跑 kugou-lite 一个插件，多插件并发总预算待实测后定）+ `JS_SetMaxStackSize` 1MiB。
- 重启策略（定下来）：**超时或 OOM → 立即丢弃整个插件 runtime，下次调用时懒重建**。不做 mygo 式的“1 秒探测后决定”（单线程下探测本身也会被卡住，且被中断过的模块状态不可信，重建比探测便宜）。重建 = §2.2 步骤 2–8 重跑一遍（含顶层代码重执行）；登录态不受影响（token/userid 在 `storage.json` 里持久化）。连续失败保护：5 分钟内重建超过 3 次，插件标记为“故障停用”，UI 显示错误并不再自动重试（需用户在 Plugins 页手动重启用）。重启范围只限插件 runtime，React ctx 与 UI 不动。
- 另设单次调用次数上限（防插件无限循环调 host 刷爆日志/存储）：每插件每调用最多 1000 次 host 调用（含 fetch 发起），超限按超时同款处理。定时器由沙箱自有 C++ 队列实现（不用 `er_bridge_install` 的定时器，其状态是静态单例），上限 64 个并发，帧循环每帧检查到期项并 `JS_ExecutePendingJob` 抽干 pending jobs（每帧最多 100 个，防单帧饿死）。

#### §3.1 未确认项处置（sandbox-design.md §12）
- 已回答：项 1（`er_bridge_install` 往第二 context 重装**冲突**，不重装；console 与定时器由沙箱自己实现）、项 2（中断归属**不需要区分**，独立 runtime 即天然隔离）、项 5（`arrayBuffer` 需求绕不开、也不需要绕，见决策 4）。
- 仍未确认：项 3（PS5 构建 parser-on 是模块加载的先决条件，须在实现模块加载器前确认；若为 parser-off，fallback 为 §6.1 路线 B 运行时编译字节码）、项 4（BigInt/Uint8Array 实际构建可用性，验证方法见决策 5）。

#### 限制（sandbox-design.md §13）
- 单线程天花板：插件 JS 执行期间 UI 仍会卡顿；“卡死不拖垮 UI”只能做到掐断后恢复，不能做到执行期隔离。
- 自定义头 + 重定向：`Http.request` 在自定义头存在时禁用自动重定向；kugou-lite 的加密接口不依赖重定向，但全量回归时须实测各接口；若某接口依赖重定向，沙箱 fetch 需手动跟随（JS 侧重建请求并剥离跨 host 头）。
- 其余：多插件总内存未定（v1 只跑 kugou-lite）；`.ts` 插件 v1 拒绝；`requestHeaders` v1 不实现（kugou-lite 不用）。

## 4. 音频（阶段 4，先定接口，后实现）
- 前台播放：`<Video>` 或 sceAudioOut（二选一，先以 `<Video>` 验证能否播 stream 返回的 mp3/flac；ogg 在 PS5 上尤其要验证）。
- 播放器行为照 §1.6：队列模型、Prev 直接切上一曲不回开头、淡入淡出 180/260ms、音量²×增益、会话恢复。
- 缓存：应用私有目录，设上限，超限清理旧缓存（mygo 默认 2GB，PS5 配额未确认，先保守设小）。
- 后台播放：按 skill 结论（不碰 AUDIOTAG、不试伪装 ucred）；v1 不承诺“切出应用继续播”，如做先给最小可行方案并明确标注限制。
- 音质降级链保留：lossless → high → standard；`stream` 返回 type 仅限 mp3/flac/ogg。

### 4.1 音频侦察结论（2026-12-04）

> **修订标注（2026-12-04 研究后）**：Q3“mp3/flac 无解”结论已被 audio-refs.md 纠正，见 §4.2。§4.1 原文保留作历史记录。

> 只读侦察，未改框架文件，未做 PS5 构建。先纠正 §4 原文两处错误：① **ps5-react 里没有 `<Video>` 组件**（全仓库 grep `Video` 无结果；`app.schema.json` 无 `video` 字段且 `additionalProperties: false`，见 `app.schema.json:130`，加了通不过校验）；② “sceAudioOut（二选一）”的说法也不成立——sceAudioOut 不是 JS 能直接选的路线，它已经在 mixer 之下跑着，缺的是把 PCM 喂进 mixer 的口子。另纠正 research/mygo-ui-mapping.md §4.4 的一句：“ogg 在 PS5 上尤其要验证”——实际是 **ogg 反而是唯一有现成解码器源码的格式**，mp3/flac 更难（全仓库无解码器，见 Q3）。

#### Q1. ps5-homebrew-ui 的 mixer 到底能播多长的音频？
**结论：mixer 本身是为长音频设计的（流式双 deck + 交叉淡化），但 ps5-react 只接了它的短音效通道，流式通道完全没接线。**
- Clip 通道（短音效，现状）：`play_clip` 只把命令 post 进 256 项无锁队列，不限制时长（`.deps/platform/src/audio/mixer.cpp` 的 `play_clip`；`Voice.position` 为 double，播到 `index + 1 >= frames` 即停，`mixer.cpp:render_chunk`）。时长上限不在 mixer，而在外围两处：① 构建时烘焙的 WAV 限 **10 秒**（`tools/bundle.mjs:81`，`samples.length > 10 * rate * channels` 即抛错）；② Clip 须整段 float PCM 常驻内存（`native/shared/sound_api.cpp:74-93` 把 baked samples 全解成 `vector<float>` 立体声，8 字节/帧 @48kHz ≈ 384KB/s，一首 3 分钟 ≈ 66MB）。另无循环、无 seek、无中途停止（`stop_all` 存在但未暴露给 JS）。
- Stream 通道（长音频，mixer 原生能力）：`kStreams = 2`（`.deps/platform/src/audio/mixer.hpp:67`，注释写明 "music decks, for crossfades"）；`StreamRing` 为无锁环形缓冲（`stream_ring.hpp`，默认 65536 帧 ≈ 1.37s @48kHz）；`render_chunk` 每 grain 从 ring 读数，读不到填静音并计 `underruns_`（`mixer.cpp:251-267`）；`set_stream_gain(slot, gain, seconds)` 支持秒级线性斜坡（`mixer.cpp:162-168`，`stream_step_ = distance / (seconds * kSampleRate)`）；`swap_stream` 可换 deck（`mixer.cpp:99-104`）。配套的 `MusicPlayer` 每帧 `pump` 解码约 0.7s 提前量喂 ring（`.deps/platform/src/audio/music.cpp`，`kAhead = 32768` 帧）。
- **但 ps5-react 没接这条线**：全仓库（`native/`、`runtime/`、`tools/`）grep `attach_stream` / `swap_stream` / `MusicPlayer` / `StreamRing` 无结果；`tools/build_ps5.py:144-145` 的 sources 只编译 `src/audio/mixer.cpp`，不编译 `music.cpp`/`cues.cpp`/`wav.cpp`（桌面端 `native/desktop/CMakeLists.txt:44` 同样只含 `mixer.cpp`）。所以“mixer 能播整首歌”是代码级能力，不是 ps5-react 现成可用的能力——要接线（见 Q6）。
- 未确认：整首歌当 Clip 播时 title 原生堆的实际上限（未查 heap 预算，见 `patches/platform-heap-size.patch`，本次未展开）。

#### Q2. 有没有从 JS 层触发长音频播放的现成接口？
**结论：没有。host_api 的全部音频函数只有两个，且都只能播构建时烘焙的短 WAV。**
- `sound.play(name, volume, pan)` 与 `sound.setVolume(volume)`（`native/shared/host_api.hpp:81-83`；JS 包装 `runtime/js/native.js:176-183` 的 `Sound` 对象；注册于 `native/shared/host_api.cpp:504`）。`play` 按名字查烘焙表，找不到即抛错（`native/shared/sound_api.cpp:38-50`）；一音一 voice，播完之前重播返回 `false`（`:57-63`）；无 stop/pause/seek/position 接口。
- 不能播本地文件、不能播一段 PCM：`sound.play` 的入参只有名字字符串，没有路径或数据参数；过桥层无二进制通道（见 §3.1 Q6）。
- 附带条件：音频输出只在应用 import 了 WAV 时才打开——`ps5_react_start_sound()` 在 `ps5_react_sound_count == 0` 时直接返回 false、不启动音频线程（`native/shared/sound_api.cpp:74-76`）；启动日志在 `native/ps5/native_host.cpp:383`（`sound=%d`）。apps/mygo 有 sounds.js（6 个音效），所以当前构建会开音频设备；但后续新增的 music API 不能依赖“恰好 import 了 WAV”，初始化时须自己保证 `start_audio` 被调用。

#### Q3. 音频解码（mp3/flac/ogg → PCM）在哪里做？
**结论：框架不提供任何运行时解码 API；依赖树里只有 OGG Vorbis 解码器源码，且未编译进 ps5-react；mp3/flac 无解码器。**
- `docs/NATIVE-API.md:400-404`（"Not yet available"）的 “Music, streamed or long audio, and decoding compressed formats at run time” 指：**运行时解码不在框架能力内**。唯一的解码发生在构建时：`tools/bundle.mjs` 的 `decodeWav` 把 WAV 解成 PCM 烘焙进应用。
- OGG：解码器源码存在——`stb_vorbis`（`.deps/platform/src/third_party/stb/vorbis.h`、`vorbis.c`、`stb_vorbis.inc`），`MusicTrack::open` 用 `stb_vorbis_open_memory` 解整文件（`.deps/platform/src/audio/music.cpp:64-74`）。但它**未编译进 ps5-react**（见 Q1，`build_ps5.py` sources 无 `music.cpp`）。且限制不少：只接受 **48kHz**（`:74`，否则返回 `"sample rate … (need 48000)"`）、1–2 声道；`open` 要求**整文件已在内存**（`std::string data` 参数），`MusicPlayer::next_song` 读文件上限 32MiB（`:178`，`save::read_file(…, 32u << 20)`）；无 seek 方法（只有 `stb_vorbis_seek` 可调，须另封装）；默认循环播放（`set_looping(false)` 才播一次）。
- mp3/flac：全仓库 grep `FFmpeg` / `miniaudio` / `dr_mp3` / `dr_flac` 无结果。**没有任何 mp3/flac 解码器**，须新引（单头库 dr_mp3/dr_flac 或 miniaudio 之类）或在设备外转码。
- 未确认：kugou-lite 实际返回的 ogg 是否 48kHz（非 48kHz 会被 `MusicTrack::open` 直接拒绝）；stb_vorbis 在 PS5 构建下的实际可用性（只在源码层核实，未编译验证）。

#### Q4. sceAudioOut 能否从应用层碰到？
**结论：sceAudioOut 已在应用进程内跑着，但 JS 层没有任何直通口子；要喂 PCM 必须改框架 C++。**
- 现有链路（全在应用进程内）：JS `Sound.play` → `native/shared/sound_api.cpp` 的文件级静态 `Mixer mixer`（`:25`）→ `host::start_audio(mixer)`（`:91`）→ `native/ps5/host_platform.cpp:424-429` 的 `hui::ps5::AudioOut audio_out` → `.deps/platform/src/platform/ps5/audio_out.cpp:38-52`：`sceAudioOutInit()` 后 `sceAudioOutOpen(kSystemUser=0xff, kPortMain=0, 0, grain 256 帧, 48kHz, S16 stereo)`，独立音频线程以 `sceAudioOutOutput` 阻塞喂数（`:60-75`，`kGrainFrames = 256`，`audio_out.hpp:22`）。桌面端同款 mixer 走 SDL（`native/desktop/host_platform.cpp:209-232`，48kHz/S16/双声道/256 帧回调）。
- 直通口子不存在：`host_api.hpp` 无任何暴露 mixer 或 sceAudioOut 的函数；`Mixer` 实例是 `sound_api.cpp` 的静态变量，外部拿不到；`host::start_audio` 只接受一个 `Mixer&`，且只在 `sound_api.cpp` 内被调用。新增喂 PCM 的口子须按框架 AGENTS.md 的规矩三件套一起改（`host_api.hpp` + `runtime/js/native.js` + `docs/NATIVE-API.md`，双 host 实现），且是**框架改动**，不是应用层 JS 能做的。
- 后台播放路线（daemon 解码 + 注入 SceShellUI 的 shellpcm 模块）：**无法核实**。本次在可读文件里找不到出处——`~/workspace/work/ps5-mygo/`、`~/workspace/custom-skills/`、`/opt/muse/skills/` 全文 grep `shellpcm` 无结果；`AUDIOTAG` 只出现在项目自己的三处文档（`research/mygo-ui-mapping.md:506`、`PROGRESS.md:78`、本文件 §4），均为转述“按 skill 结论”，未找到该 skill 原文。从架构上可判断的关系：ps5-react 应用是以前台 title 进程运行的普通应用；shellpcm 路线若存在，是**独立于应用进程**的后台 daemon + 系统 UI 模块注入，与 ps5-react 应用进程无关——应用 JS 层调不到它，ps5-react 应用也不能“用”它来播自己的歌，除非另起一套进程间配合（daemon 负责播、应用只发控制命令，类似 mygo `playback: "remote"` 的模式）。v1 不走这条线；“切出应用继续播”仍不承诺。

#### Q5. 插件 stream 返回的音频要经过哪几步才能出声？
**链路（stream URL → 喇叭），逐项标状态：**
1. **取 stream**：插件 `stream({id, quality})` 返回 `{url, type, headers?, size?, gain?, peak?}`（mygo-ui-mapping.md §2.3 #38）。JS 侧经沙箱调用，通（§3.1 已定）。
2. **下载**：`Downloads.enqueue({url, destination, headers})` 原生落盘。**通**——二进制下载只写原生磁盘（`host_api.hpp:46-48`；`runtime/js/native.js:339-349`），支持断点续传、分片 SHA-1、整文件 SHA-256；`headers` 选项可带插件的 `requestHeaders` / `stream.headers`。前置条件 `networking: true` + `filesystemAccess: "console"`，apps/mygo 已加。
3. **解码**：**断点**。mp3/flac 无解码器；ogg 有 stb_vorbis 源码但未编译进构建；且 `MusicTrack` 要求整文件在内存 + 48kHz，边下边播须另改增量解码。
4. **PCM 过 JS**：**死胡同，与 §3.1 同类问题**。`FileSystem.readFile` 只返回 UTF-8 文本且限 8MiB（`host_api.hpp:18,110`，`kMaxReadBytes = 8 * 1024 * 1024`）；`Http.request` 只给文本；`Downloads.enqueue` 只落盘。PCM 绝不能过 JS——**解码与喂数必须全留在 C++ 侧，JS 只发控制命令、轮询进度**。
5. **PCM → mixer**：**断点**。`StreamRing` + 2 个 stream slot 已在 mixer 里（Q1），但 ps5-react 未接线，无 host_api。
6. **mixer → sceAudioOut → 喇叭**：**通**。AudioOut 线程已在跑（Q4），48kHz S16 立体声，256 帧 grain，带软限幅（`mixer.hpp` 的 `kKnee = 0.7` / `kCeiling = 0.891`，-1 dBFS）。
- 一句话：下载 ✓ → 解码 ✗ → PCM 入 mixer ✗ → sceAudioOut ✓。两个断点都在 C++ 侧，都要改框架才能通。

#### Q6. v1 最小可行音频方案
**首选：流式 OGG（复用 mixer StreamRing + stb_vorbis，新增 `music.*` host API，ABI v11）。**
- 改什么（全是框架 C++ + 构建接线，不改 `.deps/platform` 源码）：① `tools/build_ps5.py:144-145` 的 sources 加 `hui/src/audio/music.cpp`（桌面端 `native/desktop/CMakeLists.txt:44` 同步加）；② `native/shared/` 新增 `music_api.cpp`（或扩 `sound_api.cpp`）：持有 `MusicTrack` + `StreamRing`，`attach_stream(0, ring)` 接到 `sound_api.cpp` 的静态 Mixer 上，每帧（或独立解码线程）`pump` 解码喂 ring；暴露 `music.open(path)` / `music.play()` / `music.pause()` / `music.seek(seconds)` / `music.setVolume(gain)` / `music.position()` / `music.state()`；③ `host_api.hpp` + `runtime/js/native.js` + `docs/NATIVE-API.md` 三件套同步（AGENTS.md 要求）；④ JS 侧：`Downloads.enqueue` 下载到应用私有目录 → 调 `music.*` 控制；队列、Prev/Next、淡入淡出、音量² 仍由现有 `player.js` 的 `usePlayerController` 管，只把“出声”换成调 `music.*`。
- 验证方法：① 桌面端先行——同款 mixer 走 SDL，可直接听 + 看 `stream_underruns()` 计数（`mixer.hpp` 有 `underruns()` 统计），先跑通一首 48kHz ogg；② PS5 构建 `verify PASS` 后真机播同一首，检查无断音、淡入淡出时序、切歌交叉淡化；③ 下一首预载（`ahead.go` 思路）与缓存上限另测。
- 限制：**仅 OGG Vorbis 48kHz（单/立体声）**；mp3/flac 仍不可播（须在 UI 上标“暂不支持此格式”或等解码器接入）；整文件须先下载完再解（`MusicTrack::open` 整文件进内存；边下边播需另改增量解码）；`seek` 须另封 `stb_vorbis_seek`（`MusicTrack` 现无 seek 方法）；频谱 `Levels()` 无 FFT 支持，做不了（均衡器 bars、烟雾粗细联动 v1 砍掉）。
- §1.6 行为支撑对照（首选可满足）：淡出 180ms / 淡入 260ms → `set_stream_gain(slot, gain, seconds)` 原生支持秒级斜坡（`mixer.cpp:162-168`；注意它是线性斜坡，mygo 是余弦缓动，听感接近即可）；音量²×增益 → JS 算 `volume²` 后当 stream gain 传入（另有 music bus gain 与 master gain 两级可用）；Prev 直接切上一曲 → JS 层队列 + 切歌时用 slot 1 预载、双 slot 交叉淡化（`kStreams = 2` 的设计目的）；会话恢复 → JS 存 queue/order/position，C++ 侧 `seek` 到 position 恢复（依赖 seek API 落地）；进度/seek → `music.position()` 轮询 + `seek()`。

**备选：整曲 Clip 播放（解码整曲当长音效播）。**
- 改什么：C++ 解码整曲为 float PCM 后以 `Clip` 形式调 `mixer.play_clip`（复用现有 `sound.play` 通道逻辑，但需新 host_api 播任意 PCM 文件，不能走 10 秒烘焙限制）。不用接 StreamRing、不用 pump，改动比首选小。
- 限制（比首选大得多）：整曲 PCM 常驻内存（~66MB/3 分钟 float 立体声，title 堆预算未确认）；无 seek、无实时进度（只能从头播到尾，进度只能按时间估算）；无交叉淡化（只能用 master/bus gain 做整轨淡入淡出，切歌是硬切 + 淡入淡出）；播完自动停，队尾/循环全靠 JS 计时。验证：同首选，另加内存峰值检查。
- 适用场景：首选的 StreamRing 接线遇阻时的降级；或 v1 只要“能出声就行”、不要求 seek/交叉淡化时。

#### 未确认项汇总
1. kugou-lite 实际返回的 ogg 是否 48kHz（Q3；非 48kHz 会被 `MusicTrack::open` 拒绝）。
2. stb_vorbis 在 PS5 构建下的实际可用性（只在源码层核实，未编译验证；`music.cpp` 未进过构建）。
3. 整首歌当 Clip 播时 title 原生堆的实际上限（Q1）。
4. 后台播放路线（daemon + shellpcm 注入）的具体做法（Q4；可读文件里找不到出处，只有项目文档的三处转述）。
5. `MusicTrack` 的增量/边下边播解码是否可行（Q5；现 `open` 要求整文件在内存）。
6. 频谱 `Levels()` 在 mixer 上有无低成本实现（Q6；mixer 无 FFT，v1 砍掉）。

#### 最大风险点
1. **两个断点都在 C++ 侧，JS 层无路可绕**：解码（mp3/flac 无解码器；ogg 有源码但未编译）与 PCM 入 mixer（StreamRing 未接线、无 host_api）都必须改框架 C++ 才能通；且按框架 AGENTS.md，改动须 host_api.hpp + native.js + NATIVE-API.md 三件套同步、双 host 实现、再走 PS5 构建验证——工作量不在应用层，在框架层，v1 排期要按框架改动算，不能按“写个播放器组件”算。
2. **格式覆盖先天不足**：kugou-lite 实际返回以 mp3/flac 为主（mygo-ui-mapping.md §5），而首选方案只支持 ogg；v1 若只做 ogg，大部分歌仍播不了声。须在阶段 4 启动前定：是接受“v1 仅 ogg”（UI 标不可播）还是把 mp3/flac 解码器接入也排进 v1（新引 dr_mp3/dr_flac 或 miniaudio，需另做依赖评审，见 `dependencies.lock.json` 的 pin 流程）。

### 4.2 音频修订方案（2026-12-04 研究后）

> 依据：`research/framework-eval.md` §1.4 与 `research/audio-refs.md`。§4.1 Q3“mp3/flac 无解”结论已被 audio-refs.md 纠正；§4.1 Q6 首选方案的“仅 OGG”限制不再适用。§4.1 的旧首选（流式 OGG 自写 deck）不再是首选，仅在两备选均不可行时再评估。

**v1 格式清单（`<Video>` 路线下）：MP3 / AAC / Opus / Vorbis / FLAC 全覆盖。明确写清：“v1 仅 OGG”的旧限制已作废。**

#### 首选：`<Video>` 路线（JVK3R/ps5-react v0.2.0）
- 前提：换基线到 JVK3R v0.2.0（见下“框架基线决定”一节）。`<Video>` 含 FFmpeg 7.1.5 + `libSceVideodec2` 硬解，音频编码含 MP3、Vorbis、FLAC、AAC、Opus、ALAC、TrueHD、DTS、PCM；音频进 mixer 做时钟，支持 `paused/muted/volume/repeat/startTime`、ref 的 `seek()`/`selectAudioTrack()`/`getStatus()`、`onLoad/onProgress/onEnd/onError/onBuffer/onSeek`。
- 改动（应用层集成，零 C++）：`app.json` 加 `"video": true`；`player.js` 接 `<Video>`——队列/Prev/Next 仍由现有 `player.js` 管，只把“出声”换成调 `<Video>`；seek、进度轮询、会话恢复（`startTime` + `seek`）、音量²×增益（JS 算好当 `volume` 传入）都有现成接口。纯音频文件能播已在代码级确认（`video_player.cpp:351` 设 `has_video_ = video_index >= 0`，无视频流时不开视频线程，状态机按音频时钟走）。
- 真机验证状态：`docs/HARDWARE.md`“Video playback — 2026-10-11”，FW 13.60 + kstuff + etaHEN + ShadowMountPlus：4K H.264 60fps、HEVC Main 10 零掉帧、MP3 音频做时钟连续播 360 秒、Jellyfin 客户端实测。`<Video>` 不是只在桌面跑通过的功能。
- 代价：`"video": true` 才链接 FFmpeg，构建产物 +约 11MB；首次构建要编译 FFmpeg 静态库（构建时间显著变长）；video 应用的 flexible memory 要到 1GiB、堆 384MiB（反而比当前堆宽裕）；后台播放仍无解（应用切出即停，与任何应用内音频方案相同）。
- 必须逐项验证的四项限制：
  1. **单音频槽**：`video_api.cpp:37-38`“the newest player with audio owns the mixer's video slot”，`assign_audio()` 只让最新一个带音频的 player 发声。两个 `<Video>` 做双 deck 交叉淡化**行不通**；淡入淡出只能在单个 Video 上做 JS 音量斜坡（切歌 = 淡出→换 source→淡入），做不到重叠交叉淡化。§1.6 的 180/260ms 淡入淡出可实现，mygo 式的重叠 crossfade 不可。
  2. **极小挂载黑 tile**：`<Video>` 是 `<Image layer>`，无画面时画 16×16 不透明黑 tile 占位（`video_api.cpp:30,44`）。音乐用时应把元素挂成极小尺寸（如 1×1），不要全屏挂；极小挂载下音频是否照常播，桌面预览可验证，真机待验证。
  3. **.ogg 容器**：`VIDEO.md` 的容器表列 MP4/MOV、Matroska/WebM、MPEG-TS/PS、AVI、FLV、HLS，**没有 Ogg**；音频编码表有 Vorbis。FFmpeg 本身能解 `.ogg`，但文档未列属未确认项——须用真实 `.ogg` 文件在桌面预览/video-lab 验证后再认。mp3（MP3 编码，容器不限）与 flac 无此疑问。
  4. **Sound 共存**：界面音效（`Sound`）与 `<Video>` 音乐同时发声时，mixer 侧是否互相干扰（文档称 app sounds 仍走 mixer 立体声输出；passthrough 下的混音状态明确写着“not established”，但音乐走 PCM，不走 passthrough）。HDMI 直通与音乐无关：`audioOutput: 'auto'/'passthrough'` 只对视频音轨里的 AC-3/E-AC-3/DTS 生效，mp3/flac/ogg 一律解码成 PCM 立体声进 mixer，不要把“直通”算成音频缺口的收益。
- 任一限制验证失败，则回退到备选路线。

#### 备选一：ProsperoRadio 原生解码路线
- MP3/AAC 走 `libSceAudiodec` 原生（AJM 硬件/固件解码，已真机验证）：`sceSysmoduleLoadModule(0x0088)` → `sceAudiodecInitLibrary(codec)` → `sceAudiodecCreateDecoder` → 每帧 `sceAudiodecDecode`；codec MP3 = `2U`、AAC = `3U`；帧同步与采样率/声道推导由应用层做（MP3 扫帧头、AAC 扫 ADTS 同步字）。HE-AAC 默认开，失败回退 AAC-core；**HE-AAC v2 经原生解码只能出单声道 PCM**（Parametric Stereo 无法以双声道取出），v1 若遇 HE-AAC v2 只能播单声道归一化成立体声，须在文档中写明。
- Opus 走 `libSceOpusDec`/`libSceOpusCeltDec` 原生：`sceSysmoduleLoadModuleInternal(0x80000069)` / `0x80000044`；某包被原生以 `-502` 拒绝时用 CELT 对同一包重试一次。
- Vorbis 用 `stb_vorbis` 流式（push-data）：`stb_vorbis_open_pushdata` + `decode_frame_pushdata`，平面 float→交错 S16；接受 8–192kHz（**不限 48kHz**——§4.1 Q3 的 48kHz 限制是 ps5-react 自带 `MusicTrack::open` 的，不是 stb_vorbis 的）；边下边解可行。
- FLAC 用 `dr_flac`（单头文件，public-domain 或 MIT-0）：`drflac_open`（回调式）+ `drflac_read_pcm_frames_s16`；**原生 FLAC 路线已证伪，不要再试**（固件内 `libSceAudiodecCpuFlac.prx` 在被检固件库集中不存在，探针返回 `0x805a1000`）。Ogg 封装的 FLAC 用同一 `dr_flac`，读回调换成 Ogg 流。
- PCM → AudioOut：统一汇 `audio_sink_t`（`sceAudioOutOpen(0xff, 0, 0, 256, 48000, 1)` + 独立消费线程 + 2 秒环形队列 + 开播预充 1 秒），与 ps5-react 现有 AudioOut 契约相同；解码与喂数全在 C++ 侧，PCM 绝不过 JS；生产者先预充 1 秒音频再开播。
- 许可证与合规：ProsperoRadio 与 BFplayer 均为 **GPL-3.0-or-later**；audio-refs.md 只记录事实性调用链与 ABI（系统调用名、参数、结构体尺寸），不复制其代码——ps5-react 接入时须按这些事实 **clean-room 复写，不得直接抄代码**。接入需 **import-stub facade**：`libSceAudiodec` 与 Opus 在公开 Payload SDK 里没有链接用归档，做法是只声明实际 import 的 C ABI 符号的最小 build-only facade（不含解码器实现、不含固件代码、不含拷贝的 Sony 库），链接器用 facade 记录模块边。
- 频谱：ProsperoRadio 也没有 FFT，只有电平 tap；§4.1 Q6“频谱做不了”的结论不受影响，均衡器 bars 仍须另想办法（或继续砍掉）。
- 代价对照：原生路线新增代码仅数百行适配器 + 两个单文件解码器 + Ogg 解封装（约 500 行级），无外部 sysroot；FFmpeg 全套路线（BFplayer 模式）则体积与构建复杂度都高一个数量级，且须对接 PacBrew v0.37 sysroot——那是 `<Video>` 路线之外的另一条路，不在备选一之内。

#### 备选二：移植 Ghost-Stream Music 补丁
- 来源：theghostonline/Ghost-Stream 1.0.0/1.0.1（2026-11-11），`ps5-react.patch`（2382 行，27 个文件）在 `sound_api.cpp` 加 `Music`——`StreamRing`（`1u<<16` 帧）+ 独立解码线程 + `stb_vorbis_get_samples_float_interleaved` + `set_stream_gain` 做音量/淡入淡出/ducking；JS 侧 `Music.play(path, {volume, fadeMs, loop}) / stop / setVolume / duck`。构建侧只需在 `build_ps5.py` 的 sources 里加 `hui/src/third_party/stb/vorbis.c`（用 `-w` 编译），不改 `.deps/platform` 源码。
- 限制：**仅 ogg、无 seek**——只有“播一个循环 ogg + 音量/淡入淡出/ducking”，没有队列、seek、position、播完回调、mp3/flac；只认 **48kHz OGG**（整文件读入内存的路子与 `MusicTrack` 同源限制）。补丁不能直接 `git apply`（它 pin 的框架 commit 与我们的基线不同，移植是手工活）；补丁是 GPL-3.0-or-later，沿用须保留版权头与 license、留 attribution。
- 定位：`<Video>` 路线被证伪时的回退；与换基正交（可在 JVK3R 0.2.0 上打补丁，也可在 half144 线上打）。不采纳 Ghost-Stream 的 payload 伴生进程路线（独立 C 程序 + Payload Manager 启动 + HTTP IPC，两缺口都不需要独立 ELF 进程，不要为它引入新依赖）。

## 框架基线决定（2026-12-04）

> 依据：`research/framework-eval.md` §3。只改文档，不改代码；换基执行时另行排期。

- **决定：换到 JVK3R/ps5-react v0.2.0，pin v0.2.0 tag（ABI v22），不跟 main。** main 已是未发布的 v24，含 `Http binary`、键盘等未发布功能，跟 main 等于在浮动的基线上开发。
- **理由**（按权重排序）：
  1. 音频缺口是决定性的：0.2.0 的 `<Video>` 把音频从“框架 C++ 项目”（§4.1 首选：接 `music.cpp` + `music_api.cpp` + 三件套 + 双 host + PS5 验证）降级为“应用层集成 + 验证”，mp3/flac/ogg 全覆盖且真机验证过；留在 half144 线上则必须自写 music deck（§4.1 首选全部工作量）或移植 Ghost-Stream Music 补丁（仅 ogg、无 seek、仍要移植），mp3/flac 还要另引解码器。省掉的工作量远大于迁移成本。
  2. 迁移成本很低且一次性：应用代码零改动、app.json 零改动（除加 `"video": true`）、构建命令不变；成本就是重 bootstrap（主要是 FFmpeg 编译时间）+ 在新基线上重跑一次 stage 1 verify。
  3. 上游活跃度站在 JVK3R 一边：devhalf2 线虽存在（2026-12-04 实测 `half144/ps5-react` 重定向至 `devhalf2/ps5-react`，HEAD 正是 `7ebb91f`，与本地基线一致——“只能跟 JVK3R、否则无上游可跟”的前提不成立），但 0.1.0 之后未发版；JVK3R 有 CI、每周依赖复核、真实产品（Jobee'sLair）持续 dogfooding。且我们的工作方式（vendor 框架树 + patch）使“fork 消失”本身不可怕——最坏情况是停止获得更新，不是丢失代码。
  4. 沙箱不受换基影响，所以换基没有“为沙箱多付代价”的问题：0.2.0 对沙箱缺口没有任何帮助（QuickJS 仍是 0.15.0 同一 revision，`extra_intrinsics` 仍未设置，64MiB 堆、单 runtime 单 context、无模块加载器、调用超时/独立中断处理一个都没给，`Http.request` 仍是文本-only），沙箱仍按 §3.2 做 C++，只是底子换成 0.2.0（新 API 从 ABI v23 起编），改动以 patch 形式维护。
- **附带条件**（缺一不可）：
  - Pin v0.2.0 tag（ABI v22），不跟 main。
  - 先重跑 stage 1 verify，再开 stage 3/4：新基线上 `npm test` + `npm run build` + PS5 verify PASS 全部重做；half144 基线的 verify PASS 不能继承。
  - 先做 `<Video>` 音频尖峰验证，再定音频方案：桌面预览 + 真机（如有条件）验证四件事——纯音频文件出声、`.ogg` 容器被接受、极小挂载不遮挡 UI、单音频槽下界面音效（`Sound`）与音乐共存无异常。任一失败则回退到备选路线。
  - 新镜像来源须走已有口径（见下）。
- **回退方案**（若换基后出现问题）：我们的应用代码不依赖 0.2.0 独有 API（除 `<Video>` 外），回退到 half144/devhalf2 7ebb91f 只需换回框架树 + 重验证，应用侧零改动。`<Video>` 若被证伪，音频回退到 Ghost-Stream Music 补丁移植（ogg-only）或备选一 ProsperoRadio 原生解码路线，两者在哪条基线上都能做。
- **新依赖来源与 blanket 批准**：JVK3R 镜像与 FFmpeg 等新依赖来源按用户 blanket 批准（2026-12-04 12:31，再有卡点直接放行）处理；使用时须 hash 校验（`dependencies.lock.json` 的 hash；核心依赖的 pin revision 与本地基线完全相同——embedded-react `cf5dfe4`、ps5-homebrew-ui `4bd9425`、quickjs-ng `433941b`、SDK 0.42，变的是 URL，git revision 是内容寻址，同一 hash 即同一树内容），并在 PROGRESS.md 记入放行点。真正的新增风险在 0.2.0 新增的依赖（FFmpeg 7.1.5、PacBrew 归档/压缩 ports 等 JVK3R 镜像），须按 lock 的 hash 校验后才能用于构建。
- **附注**：换基后 §1 的 app.json `"video": true` 成为合法字段（JVK3R 0.2.0 的 `app.schema.json` 支持；half144 基线无该字段且 `additionalProperties: false`，加了通不过校验——PROGRESS.md 阶段 3 节的“未加”记录即指 half144 基线）。沙箱与任何后续框架级 C++ 改动采用 Ghost-Stream 模式：框架树保持上游原样（vendor 在工作区、不 fork），改动以 `ps5-react.patch`（或按功能拆分的 patch 集）形式维护在项目仓库里，配 pin commit + apply + 校验脚本；不要把 Ghost-Stream 的 patch 整体搬过来（它含 Stage、Ed25519 等不需要的东西，且基线不同）。

## 5. 验证与交付
- 每批 UI 完成后跑 `npm test`（渲染/JS 运行时/输入变化时必跑）；PS5 打包变化跑 `npm run build`。
- 阶段 5：完整构建通过、verify PASS。不部署（PS5 IP 与越狱状态未知）。
- 交付回报：构建结果、应用目录位置、UI 完成度（对照表 56 行逐项状态）、插件兼容情况（kugou-lite 33 个导出逐项状态、BigInt 冒烟测试结果）、待用户验收清单、部署所需输入（PS5 IP、越狱状态确认）。

## 6. 工作方式
- 每完成一批更新 PROGRESS.md；同一路线失败两次就停下来回报，不要死磕。
- 文档、注释、用户可见文案、commit 信息用英文（ps5-react AGENTS.md 要求）；给总协调的回报用中文。
