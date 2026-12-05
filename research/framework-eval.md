# 框架评估：JVK3R/ps5-react v0.2.0 与 Ghost-Stream 补丁模式

> 日期：2026-12-04。只读评估，未改任何现有文件，未执行第三方代码（两个参考仓库仅 clone 后读源码，未构建、未运行）。
> 背景：当前应用 `apps/mygo`（PPSA99055）基于 half144/devhalf2 `ps5-react` 7ebb91f（ABI v10）构建，verify PASS。
> stage3-plan.md §3.1（沙箱）与 §4.1（音频）的缺口是评估的标尺。

## 0. 核实方法与版本说明

- 参考源码位置（只读）：`research/refs/jvk3r-ps5-react/`（JVK3R/ps5-react，HEAD `8ac2713`，即 main，ABI v24）、`research/refs/ghost-stream/`（theghostonline/Ghost-Stream，2026-11-11 发布的 1.0.0/1.0.1）。
- **关键区分：JVK3R 的检出是 main（未发布的 v24），不是 v0.2.0 tag。** 本报告凡称“0.2.0 有/无某功能”，依据是 `CHANGELOG.md` 的 `## 0.2.0 — 2026-10-25` 一节（ABI v22）；凡称“main 才有”，依据是 `CHANGELOG.md` 顶部的 `Unreleased` 各节（ABI v23/v24）。代码级核查（`video_player.cpp`、`host_api.hpp`、`VIDEO.md` 等）是在 main 树上做的，凡涉及 0.2.0 的均已用 CHANGELOG 的 0.2.0 一节交叉核对。
- 本地基线核实：`ps5-react`（origin `github.com/half144/ps5-react`）HEAD `7ebb91f`（2026-11-26），`native/shared/host_api.hpp:4` 标 ABI v10；全树 grep 无 `<Video>`、无 FFmpeg、`app.schema.json` 无 `video` 字段——stage3-plan §4.1“本地基线无 `<Video>`”属实。
- 上游状态纠正（2026-12-04 实测）：`github.com/half144/ps5-react` 现重定向到 **`devhalf2/ps5-react`**，HEAD 正是 `7ebb91f`，与本地检出完全一致。所以“half144 原仓库已死”只对 `half144` 这个账号名成立；代码在作者新账号 devhalf2 下继续存在，且本地基线就是其当前 HEAD。JVK3R README 称“原仓库及账号约 2026-10-13 消失”与此不矛盾（账号消失在前，devhalf2 是之后的新账号），但“只能跟 JVK3R、否则无上游可跟”的前提**不成立**——devhalf2 线仍在，只是自 0.1.0 后未再发版。

---

## 1. 评估一：JVK3R/ps5-react v0.2.0

### 1.1 0.2.0 相对 0.1.0 新增了什么（与我们相关的先列）

| 新增 | 0.2.0 内含 | 与我们两缺口的关系 |
|---|---|---|
| `<Video>`（ABI v10，FFmpeg 7.1.5 + `libSceVideodec2` 硬解） | 是（half144 10 月工作） | **直接补音频缺口，见 §1.4** |
| HDMI 音频直通 `<Video audioOutput>`（AC-3/E-AC-3/DTS，IEC 61937） | 是 | 与音乐无关（只针对视频音轨的压缩格式），见 §1.4 |
| 自更新 `SelfUpdate.arm`（ABI v20，updater.elf，ShadowMount+ 换镜像 + 回滚） | 是 | 分发有用；Jobee'sLair 0.2.1 起已在真机用 |
| `Payloads.send`（ABI v22，app.json `payloads` 可自建 C payload） | 是 | 新能力；沙箱/音频都不需要它，见 §1.5 |
| `FileSystem.copyAsync`（ABI v19，worker 线程 + 断点续传） | 是 | 下载/缓存管理可用，非必需 |
| `Downloads.setRateLimit`（ABI v21） | 是 | 下载限速，非必需 |
| `LocalServer` 会话保持（`start({session})`、`token()`） | 是 | 扫码登录伴侣页可用，非必需 |
| 多核渲染、逐片重绘、120Hz、`resolution: auto`、CJK/RTL 文本、焦点/列表改进 | 是 | 通用质量提升；`resolution: auto` 是可选项，不强制 |
| 原生解压 `Archives.extract`（ZIP/7z/TAR/RAR） | **不是新增** | 本地基线 CHANGELOG 已有，0.1.0 线同样具备；任务前提中“原生解压”一项不构成换基理由 |
| 键盘 `Keyboard`、SSE `LocalServer.push`、`Http.request binary: true`、`fs.removeAsync background` | **否，main 才有（ABI v23/v24，未发布）** | 不要按 0.2.0 规划这些；其中 `binary: true` 与沙箱 Q6 的 arrayBuffer 死胡同有关，但 0.2.0 里没有 |

### 1.2 Native API 变化（ABI v10 → v22）

- 演进方式是**累加式**：v11（`Display.setRefreshRate`）、v12（`pad.setTriggerEffect`）、v13（`AudioOutput.capabilities`）、v14（`device.utcOffset`）、v15（`video.setCompare`）、v18（`fs.diskUsageAsync`/`fs.mountsAsync`）、v19（`copyAsync`）、v20（`SelfUpdate.arm`）、v21（`setRateLimit`）、v22（`Payloads.send`）。旧调用签名未变，已核对的破坏性变化只有两处，且都有兼容处理：
  - `pad.setTriggerResistance` 被 `setTriggerEffect` 取代，但前者保留为 wrapper；
  - app.json 的 `"optionsButton"` 被删，但旧 key 只会被忽略、构建照常通过。
- `Sound.play(name, {volume, pan})`、`Sound.setVolume`、`Http.request`（文本/JSON）、`Downloads.enqueue`、`FileSystem` 等我们已用/将用的 API 在 0.2.0 中签名不变。`Http.request` 在 0.2.0 中仍是**文本-only**（`binary: true` 是 main 未发布功能），沙箱 §3.1 Q6 的 arrayBuffer 死胡同在 0.2.0 里原样存在。
- **ABI 版本号本身对我们的应用没有运行时风险**：JS bundle 与 native host 出自同一棵树、一起构建，不存在新旧混用的可能。ABI 号只影响我们将来自己加的 C++ API 的编号（在 JVK3R 上是 v23+，在 half144 线上是 v11）。

### 1.3 依赖来源

- `dependencies.lock.json` 对比：核心依赖的 pin **revision 与本地基线完全相同**——embedded-react `cf5dfe4`、ps5-homebrew-ui `4bd9425`、quickjs-ng `433941b`、SDK 0.42。变的是 URL：前两者从原作者仓库改为 `JVK3R` 名下的镜像；`docs/DEPENDENCIES.md:31-35` 明确称“unchanged mirrors”，且“几个原项目已消失，构建不再依赖任何单一账号/站点”。
- 信任分析：git revision 是内容寻址（同一 hash 即同一树内容），镜像若在同一 revision 下提供不同内容会被 hash 识破；真正的新增风险在 0.2.0 **新增**的依赖：FFmpeg 7.1.5（ffmpeg.org 直链 + 2 个补丁）、PacBrew 归档/压缩 ports、ProsperoStore、PS5-Lapy-JB-Daemon、ps5-agc-gears、unrar-source 等 JVK3R 镜像。处理方式与项目已有先例一致：按 lock 的 hash 校验，并按 2026-12-04 stevenjx 镜像的口径——新镜像来源需用户/总协调明确放行后才能用于构建。
- 其余 pin 不变：react 18.3.1、quickjs 0.15.0（与本地同一 revision）。

### 1.4 对两个缺口的影响——这是换与不换的决定性一节

#### 音频缺口：`<Video>` 基本补上，零 C++（但有四条限制）

- `<Video>`（`docs/VIDEO.md`，`runtime/js/video.js`，`native/shared/video_player.cpp`）播放文件或 http(s) 流；音频解码走 FFmpeg，支持的音频编码含 **MP3、Vorbis、FLAC**、AAC、Opus、ALAC、TrueHD、DTS、PCM；音频进 mixer 做时钟，支持 `paused/muted/volume/repeat/startTime`、ref 的 `seek()/selectAudioTrack()/getStatus()`、`onLoad/onProgress/onEnd/onError/onBuffer/onSeek`。这覆盖 stage3-plan §1.6 播放器行为的大部分：队列/Prev/Next 由现有 `player.js` 管，只把“出声”换成调 `<Video>`；seek、进度轮询、会话恢复（`startTime` + `seek`）、音量²×增益（JS 算好当 `volume` 传入）都有现成接口。
- **纯音频文件能播——代码级已确认**：`video_player.cpp:351` 设 `has_video_ = video_index >= 0`；无视频流时不开视频线程（`:358`），状态机按音频时钟走（`:1021-1030`，`started = audio_clock`）；`onLoad` 在“第一帧画面或声音就绪”时触发。`VIDEO.md` 也写“Audio plays through the app's sound mixer and is the clock”。
- **真机验证状态**：`docs/HARDWARE.md`“Video playback — 2026-10-11”，FW 13.60 + kstuff + etaHEN + ShadowMountPlus：4K H.264 60fps、HEVC Main 10 零掉帧、MP3 音频做时钟连续播 360 秒、Jellyfin 客户端实测。`<Video>` 不是只在桌面跑通过的功能。
- **限制 1——单音频槽**：`video_api.cpp:37-38`“the newest player with audio owns the mixer's video slot”，`assign_audio()` 只让最新一个带音频的 player 发声。两个 `<Video>` 做双 deck 交叉淡化**行不通**；淡入淡出只能在单个 Video 上做 JS 音量斜坡（切歌 = 淡出→换 source→淡入），做不到重叠交叉淡化。§1.6 的 180/260ms 淡入淡出可实现，mygo 式的重叠 crossfade 不可。
- **限制 2——占位黑块**：`<Video>` 是 `<Image layer>`，无画面时画 16×16 不透明黑 tile 占位（`video_api.cpp:30,44`）。音乐用时应把元素挂成极小尺寸（如 1×1），不要全屏挂；极小挂载下音频是否照常播，桌面预览可验证，真机待验证。
- **限制 3——ogg 容器未列入文档**：`VIDEO.md` 的容器表列 MP4/MOV、Matroska/WebM、MPEG-TS/PS、AVI、FLV、HLS，**没有 Ogg**；音频编码表有 Vorbis。FFmpeg 本身能解 `.ogg`，但文档未列属未确认项——须用真实 `.ogg` 文件在桌面预览/video-lab 验证后再认。mp3（MP3 编码，容器不限）与 flac 无此疑问。
- **限制 4——代价**：`"video": true` 才链接 FFmpeg，构建产物 +约 11MB，首次构建要编译 FFmpeg 静态库（构建时间显著变长）；video 应用的 flexible memory 要到 1GiB、堆 384MiB（`VIDEO.md`，反而比当前堆宽裕）；后台播放仍无解（应用切出即停，与任何应用内音频方案相同）。
- **HDMI 直通与音乐无关**：`audioOutput: 'auto'/'passthrough'` 只对视频音轨里的 AC-3/E-AC-3/DTS 生效；mp3/flac/ogg 一律解码成 PCM 立体声进 mixer。不要把“直通”算成音频缺口的收益；它对音乐播放器是零收益。
- **结论（音频）**：0.2.0 把音频从“框架 C++ 项目”（§4.1 首选：接 `music.cpp` + `music_api.cpp` + 三件套 + 双 host + PS5 验证；备选 Clip 方案亦然）降级为“应用层集成 + 验证”：`app.json` 加 `"video": true`，`player.js` 接 `<Video>`，再验证上述限制 2、3。省掉的 C++ 工作量是整个 §4.1 首选方案。

#### 沙箱缺口：0.2.0 没有任何帮助

逐项核对 §3.1 的硬约束，在 JVK3R main 树上全部原样：
- QuickJS 仍是 0.15.0 同一 revision；`ErRuntimeConfig.extra_intrinsics` 在 `native/ps5/native_host.cpp:438-446` 仍未设置——**BigInt/TypedArrays 出厂仍不可用**，Q5 的一行修复仍要自己做。
- JS 堆上限仍是 `kJsMemoryLimit = 64MiB`（`native/shared/js_heap.hpp:23`）；仍是单 runtime 单 context 单例（`er_runtime.c` 结构未变）；全仓库无 `JS_SetModuleLoaderFunc`、无 `JS_EVAL_TYPE_MODULE`——**第二 context、ES 模块加载器、调用超时、独立中断处理，0.2.0 一个都没给**。
- `Http.request` 在 0.2.0 仍是文本-only；二进制进 JS 的死胡同（Q6）仍在。`binary: true` 只在未发布的 main 里。
- 所以沙箱的 C++ 工作量在哪个基线上都一样；换基不省沙箱的一行代码。

| 维度 | 换到 JVK3R v0.2.0 | 留在 half144/devhalf2 7ebb91f |
|---|---|---|
| 音频缺口 | `<Video>` 现成，零 C++，mp3/flac/ogg 全覆盖，真机验证过 | 无 Video；须自写 music deck C++（§4.1 首选）或移植 Ghost-Stream Music patch（仅 ogg，见 §2.3），mp3/flac 仍需新解码器 |
| 沙箱缺口 | 无变化，C++ 工作量相同 | 无变化，C++ 工作量相同 |
| HDMI 直通 | 有，但与音乐无关 | 无，与音乐无关 |
| 自更新/ Payloads | 有（SelfUpdate 已真机验证；Payloads.send 新能力） | 无 |
| 迁移成本 | 应用零改动；重 bootstrap（FFmpeg 编译）+ 全套 re-verify 一次 | 零 |
| 上游活跃度 | 持续开发（main 已 v24）、CI、每周依赖复核 | devhalf2 线存在但 0.1.0 后未发版，活跃度不明 |
| 引入的面 | +11MB（video 开启时）、FFmpeg 构建时间、更多用不上的功能面 | 最小面 |
| 风险 | 单人 fork（8 stars）；部分功能未硬件验证；pin tag 可控 | 基线与 verify PASS 已验证；但上游若停滞，Video 这类能力永远拿不到 |

---

## 2. 评估二：Ghost-Stream（theghostonline）——不 fork 框架、只在应用侧打补丁

### 2.1 核实到的事实

- 仓库：`theghostonline.dev/mtp/Ghost-Stream`（Forgejo 镜像站 `mtp`），已发 1.0.0 / 1.0.1（2026-11-11），PS5 应用 PPSA99460 + 桌面 viewer；要求越狱 PS5 + Payload Manager，真机 13.60 测试过。
- 扩展框架的方式（`scripts/get-ps5-react.sh`，10 行）：
  1. `git clone https://github.com/half144/ps5-react.git ps5-react`（现重定向到 devhalf2）；
  2. `git checkout -q 9346502`——**pin 一个短 hash 的框架 commit**；
  3. `git apply ../ps5-react.patch`——应用随应用仓库一起维护的补丁（2382 行，27 个文件）。
- 应用在独立仓库，框架只是构建时拉取的子目录，不 vendoring 进应用仓库；构建命令与我们相同：`python3 tools/cli.py build --app-dir ../app/ps5-stream`。
- 原生伴生程序是**另一条线**：`payload/engine` 是独立的 C 程序（PS5 SDK + x264），编成 `ps5stream-engine.elf`，由用户经 Payload Manager 上传；应用在运行时经 Payload Manager 的 HTTP API（`127.0.0.1:8084/loadpayload:…`）启动它，再经 loopback HTTP（`127.0.0.1:9962`）与它通话（`app/ps5-stream/engine.js`，`Http` + `FileSystem` 轮询）。桌面预览用 `app/tools/stub_engine.py` 在同一端口冒充引擎。注意：**它没用框架的 `Payloads.send`**（那是 0.2.0 才有的；它 pin 的是 half144 旧 commit），引擎启动走的是 Payload Manager 这一外部服务。
- 补丁内容（`ps5-react.patch`，27 文件）：新增原生文件 `native/shared/stage_fx.cpp/hpp`（GPU 舞台层）；改 `host_api.cpp`（注册新 API）、`sound_api.cpp`、`native_host.cpp`、`gl_presenter.*`、`image_*`、`focus/*`、`runtime/js/native.js`、`tools/build_ps5.py`、`tools/common.py`、`app.schema.json`、`dependencies.lock.json`（加一个 embeddedReact 补丁 + 两个字体）；并给 `sound.play` 加 `pitch` 参数。

### 2.2 结论：可行，且已有生产先例；但它不是“免维护的捷径”

- **可行性的证据**：Ghost-Stream 1.0.0/1.0.1 已发布、88 次下载、真机跑通过；补丁模式完整覆盖了“新原生 API + 新构建源文件 + 新 app.json 字段 + 新 JS 导出”全链路，且遵守了框架 AGENTS.md 的三件套规矩（`host_api.hpp` + `runtime/js/native.js` + `docs/NATIVE-API.md`，它还同步改了 schema 与构建脚本）。不 fork 框架、不动上游仓库，就能把框架改成自己需要的样子。
- **对我们两个缺口的直接参考价值（这是本次评估最大的附带收获）**：
  1. **Music deck 已有可参考的实现**：补丁在 `sound_api.cpp` 里加了 `Music`——`StreamRing`（`1u<<16` 帧）+ 独立解码线程 + `stb_vorbis_get_samples_float_interleaved` + `set_stream_gain` 做音量/淡入淡出/ducking，JS 侧 `Music.play(path, {volume, fadeMs, loop}) / stop / setVolume / duck`（`runtime/js/native.js`）。这正是 stage3-plan §4.1 Q6 首选方案（“流式 OGG，复用 mixer StreamRing + stb_vorbis”）的**已实现版本**——区别是它没走 `MusicTrack`（直接手写了 pump 循环），且只支持**单文件循环**（无队列、无 seek、无 position、无播完事件）。构建侧只需在 `build_ps5.py` 的 sources 里加 `hui/src/third_party/stb/vorbis.c`（`vorbis.c` 用 `-w` 编译），不改 `.deps/platform` 源码。
  2. **`jsIntrinsics` 是 Q5 的现成机制**：补丁给 app.json 加 `"jsIntrinsics": ["date", "proxy"]`，经 `tools/common.py` 的 `JS_INTRINSICS` 映射生成 `app_config.hpp` 的 `PS5_REACT_JS_INTRINSICS`，再由 `native_host.cpp` 的 `config.extra_intrinsics = PS5_REACT_JS_INTRINSICS` 传入 QuickJS。§3.1 Q5 要的 BigInt/TypedArrays 就是往这个映射里再加两项（`ER_JS_INTRINSIC_BIGINT` / `ER_JS_INTRINSIC_TYPED_ARRAYS`）的事，机制一模一样——只不过 Ghost-Stream 只暴露了 date/proxy，bigint/typed-arrays 要自己加。
  3. 其余可复用的补丁件：`FileSystem.sha256`（文件校验）、`Crypto.verifyEd25519`（签名验签）、`Stage`（GPU 层，与我们无关）。

### 2.3 边界（补丁模式做不到 / 不划算的事）

1. **补丁要跟着基线走**：它 pin 死一个框架 commit（9346502），对我们的 7ebb91f 或 JVK3R 0.2.0 都**不能直接 `git apply`**——`sound_api.cpp`、`host_api.cpp` 等文件在不同 commit 间已变，移植是手工活，不是零成本。每次换基线都要 rebase 一遍补丁；补丁越大（Ghost-Stream 已 2382 行），rebase 越贵。
2. **不买隔离**：补丁跑在同一进程、同一渲染线程、同一 64MiB JS 堆里。§3.1 的硬约束（单线程、runtime 级内存上限、中断处理唯一）在补丁模式下与 fork 模式下完全相同——补丁改变不了框架的隔离模型，只能在模型内加功能。
3. **Music 补丁不是完整播放器**：它只有“播一个循环 ogg + 音量/淡入淡出/ducking”，没有队列、seek、position、播完回调、mp3/flac。拿它当 §4.1 首选仍需补 seek/position/结束事件；且它只认 **48kHz OGG**（`stb_vorbis` + 整文件读入内存的路子与 `MusicTrack` 同源限制）。mp3/flac 仍要另外引解码器。
4. **原生伴生进程（payload ELF）是另一量级**：Ghost-Stream 的引擎是独立 C 程序 + 独立构建（SDK + x264）+ 独立生命周期（Payload Manager 启动）+ HTTP IPC。这对“想绕开框架限制、起独立进程干活”（如真隔离的沙箱、后台音频 daemon）是概念验证，但对我们当前两缺口是**过度设计**：音频有 `<Video>`/Music 两条应用内路线；沙箱要的是 JS 上下文隔离，不是再起一个 ELF。且它引入新依赖（用户须装 Payload Manager、须上传 ELF），不要为省事而采纳。
5. **合规**：补丁是 GPL-3.0-or-later（Ghost-Stream 仓库同 license）。若直接采用其 Music/`jsIntrinsics` 代码，须保留其版权头与 license；我们项目本身已是 GPL-3.0-or-later，license 上无冲突，但要按规矩留 attribution。
6. **与“换基”不互斥**：补丁模式与 fork 选择是正交的——可以在 JVK3R 0.2.0 上打补丁，也可以在 half144 线上打补丁。Ghost-Stream 本身 pin 的就是 half144 线。选哪条基线，决定的是补丁要以哪棵树为底。

### 2.4 对我们的工作方式建议

- 沙箱与任何后续框架级 C++ 改动，**采用 Ghost-Stream 模式**：框架树保持上游原样（vendor 在工作区、不 fork、不向框架仓库推改动），我们的改动以 `ps5-react.patch`（或按功能拆分的 patch 集）形式维护在项目仓库里，配一个 `get-ps5-react.sh` 式脚本（pin commit + apply + 校验）。这样既满足“不改框架底子”的纪律，又让改动可 review、可 rebase、可随基线一起升级。
- 不要把 Ghost-Stream 的 `ps5-react.patch` 整体搬过来：它含 Stage、Ed25519 等我们不需要的东西，且基线不同；只按需移植 `Music` 与 `jsIntrinsics` 两个部件——而且是在 `<Video>` 路线被证伪时才需要移植 Music。

---

## 3. 明确建议

### 建议：换到 JVK3R/ps5-react v0.2.0（pin v0.2.0 tag，不跟 main）；沙箱走 Ghost-Stream 式应用侧补丁

理由（按权重排序）：

1. **音频缺口是决定性的**。两缺口中只有一个会被基线选择改变，就是音频：0.2.0 的 `<Video>` 把它从“框架 C++ 项目”降为“应用层集成 + 验证”，mp3/flac/ogg 全覆盖且真机验证过；留在 half144 线上则必须自写 music deck（§4.1 首选全部工作量）或移植 Ghost-Stream Music 补丁（仅 ogg、无 seek、仍要移植），mp3/flac 还要另引解码器。省掉的工作量远大于迁移成本。
2. **迁移成本很低且一次性**。应用代码零改动、app.json 零改动、构建命令不变、本地无框架手改需要移植；成本就是重 bootstrap（主要是 FFmpeg 编译时间）+ 在新基线上重跑一次 stage 1 verify。
3. **上游活跃度站在 JVK3R 一边**。devhalf2 线虽存在，但 0.1.0 之后未发版；JVK3R 有 CI、每周依赖复核、真实产品（Jobee'sLair）持续 dogfooding。且我们的工作方式（vendor 框架树 + patch）使“fork 消失”本身不可怕——最坏情况是停止获得更新，不是丢失代码。
4. **沙箱不受换基影响**，所以换基没有“为沙箱多付代价”的问题；沙箱仍按原计划做 C++，只是底子换成 0.2.0（新 API 从 ABI v23 起编），改动以 patch 形式维护（§2.4）。

### 附带条件（缺一不可）

- **Pin v0.2.0 tag（ABI v22），不跟 main**。main 已是未发布的 v24，含 `Http binary`、键盘等未发布功能，跟 main 等于在浮动的基线上开发。
- **先重跑 stage 1 verify，再开 stage 3/4**。新基线上 `npm test` + `npm run build` + PS5 verify PASS 全部重做；half144 基线的 verify PASS 不能继承。
- **先做 `<Video>` 音频尖峰验证，再定音频方案**：桌面预览 + 真机（如有条件）验证四件事——纯音频文件出声、`.ogg` 容器被接受、极小挂载不遮挡 UI、单音频槽下界面音效（`Sound`）与音乐共存无异常。任一失败则回退到 Ghost-Stream Music 补丁移植（仅 ogg）或 §4.1 首选自写 deck。
- **新镜像来源须走已有口径**：JVK3R 镜像与 FFmpeg 等新依赖在用于构建前，按 2026-12-04 stevenjx 镜像的先例，由总协调/用户明确放行（hash 校验已做，见 §1.3）。
- **不采纳 Ghost-Stream 的 payload 伴生进程路线**：两缺口都不需要独立 ELF 进程，不要为它引入 Payload Manager 依赖。

### 回退方案（若换基后出现问题）

- 我们的应用代码不依赖 0.2.0 独有 API（除 `<Video>` 外），回退到 half144 线只需换回框架树 + 重验证；应用侧零改动。`<Video>` 若被证伪，音频回退到 Ghost-Stream Music 补丁移植（ogg-only）或 §4.1 首选自写 deck，两者在哪条基线上都能做。

---

## 4. 未确认项汇总

1. `.ogg` 容器是否被 `<Video>` 接受（`VIDEO.md` 容器表未列 Ogg；FFmpeg 应可解，需实测）。
2. 极小尺寸挂载的 `<Video>` 在真机上是否照常出声（占位黑 tile 的行为只在代码层确认）。
3. `Sound` 界面音效与 `<Video>` 音乐同时发声时，mixer 侧是否互相干扰（文档称 app sounds 仍走 mixer 立体声输出；passthrough 下的混音状态明确写着“not established”，但音乐走 PCM，不走 passthrough）。
4. JVK3R 0.2.0 tag 树的 `video_player.cpp` / `host_api.hpp` 与 main 树是否存在差异（本次代码核查在 main 树上做，0.2.0 的认定依据 CHANGELOG；换基时应以 tag 树为准再核对一次 `has_video_` 与音频编解码表）。
5. devhalf2 线的后续维护意图（0.1.0 后是否还会发版；若它恢复活跃，长期跟哪条线值得再评估一次）。
6. Ghost-Stream `ps5-react.patch` 向 7ebb91f 或 JVK3R 0.2.0 的移植工作量（未试 apply，仅从基线差异判断“不能直接应用”）。

---

## 附录：核实依据（文件:行）

- 本地基线：`ps5-react/native/shared/host_api.hpp:4`（ABI v10）；`ps5-react/CHANGELOG.md` 全树 grep `Video` 无结果；`ps5-react/app.schema.json` 无 `video` 字段；`ps5-react/dependencies.lock.json` 无 ffmpeg；`git log` HEAD `7ebb91f`（2026-11-26）。
- JVK3R：`research/refs/jvk3r-ps5-react/CHANGELOG.md`（`## 0.2.0 — 2026-10-25`，ABI v22；顶部 Unreleased，ABI v24）；`native/shared/host_api.hpp:4`（ABI v24，main）；`native/shared/video_player.cpp:351,358,952,1021-1030`（`has_video_` 纯音频路径）；`native/shared/video_api.cpp:30,37-38,44`（黑 tile 占位、单音频槽）；`docs/VIDEO.md`（编码/容器表、audioOutput、`"video": true` +11MB、1GiB/384MiB 内存）；`docs/HARDWARE.md:270-326`（Video 真机验证 2026-10-11，FW 13.60）；`docs/NATIVE-API.md:580-594`（Payloads.send）；`native/shared/js_heap.hpp:23`（64MiB）；`native/ps5/native_host.cpp:438-446`（无 `extra_intrinsics`）；`dependencies.lock.json:3,49,68-71,182-190`（JVK3R 镜像、quickjs 同 revision、FFmpeg 7.1.5）；`tools/common.py:246-251`（`layouts()` 保留显式 render/surface）；`runtime/js/index.js:17`（`export {Video}`）；`docs/DEPENDENCIES.md:31-35`（镜像说明）。
- 上游状态：`github.com/half144/ps5-react` 2026-12-04 实测重定向至 `devhalf2/ps5-react`，HEAD `7ebb91f`；`github.com/JVK3R/ps5-react` 实测：创建 2026-10-22，23 commits、8 stars、1 fork、1 release、4 tags，HEAD `8ac2713`。
- Ghost-Stream：`research/refs/ghost-stream/scripts/get-ps5-react.sh`（pin `9346502` + apply patch）；`research/refs/ghost-stream/ps5-react.patch`（2382 行、27 文件；`sound_api.cpp` Music、`common.py` `JS_INTRINSICS`、`native_host.cpp` `extra_intrinsics`、`build_ps5.py` 加 `vorbis.c` + `stage_fx.cpp`）；`research/refs/ghost-stream/app/ps5-stream/engine.js`（Payload Manager HTTP 启动 + loopback HTTP 控制，未用 `Payloads.send`）；`research/refs/ghost-stream/app/ps5-stream/app.json`（`"jsIntrinsics": ["date"]`、`"stage": true`）。
- 我们应用现状：`apps/mygo/app.json`（无 `video` 字段，render 2560×1440 / surface 1920×1080）；`apps/mygo/player.js`（占位计时器，无原生音频调用）；`apps/mygo/sounds.js`（仅 `Sound.play` / `useNavigationEvents`）。
