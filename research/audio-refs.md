# 音频参考研究：ProsperoRadio 与 BFplayer

> 研究员只读侦察，未写实现代码，未改任何现有文件，未构建/执行任何第三方代码。
> 结论先行：**stage3-plan.md §4.1 Q3 的“mp3/flac 无解”结论是错的。**
> MP3 有 PS5 原生硬件解码（`libSceAudiodec`，已真机验证）；FLAC 无原生路，
> 但单头 CPU 解码器 `dr_flac` 已在真机上验证可用；Vorbis 同理走 `stb_vorbis`，
> 且不限 48kHz。v1 应走原生解码优先路线，FFmpeg 只作备选。

## 0. 来源与版本（可复核）

| 项目 | 来源 | 状态 |
| --- | --- | --- |
| ProsperoRadio | GitHub 原仓库 `github.com/blackbearreloaded/ProsperoRadio` 已无法访问（clone 时要求认证，确认已删/私有）；改用 Forgejo 镜像 `https://git.richey.dev/gh-blackbearreloaded/ProsperoRadio`，clone 成功，HEAD `12a89d8ada1a1997461793996cdb86fa076d805b`，2026-12-04 取回；版本 `sce_sys/param.json contentVersion 01.000.010` | 只读 clone 在 `research/refs/ProsperoRadio/` |
| BFplayer | `github.com/ItsBlurf/BFplayer`，clone 成功；`VERSION` 为 `0.1.0-alpha.44` | 只读 clone 在 `research/refs/BFplayer/` |
| ps5-react 现状核对 | `~/workspace/work/ps5-mygo/ps5-react/`（`.deps/`、`tools/build_ps5.py`、`native/shared/`） | 只读核对，未改动 |

ProsperoRadio 与 BFplayer 均为 **GPL-3.0-or-later**（见 §3.7、§4.4）。
本报告只记录**事实性调用链与 ABI**（系统调用名、参数、结构体尺寸），
不复制其代码；ps5-react 接入时须按这些事实 clean-room 复写，不得直接抄文件。

---

## 1. ProsperoRadio：解码 → AudioOut 完整链路

### 1.0 总览

```text
网络流 (libcurl / 原生 HTTP, radio_http_curl.cpp)
  -> 传输层：M3U/PLS 间接解析 / HLS (MPEG-TS + ADTS AAC) / ICY 元数据剥离
  -> 编解码分发 play_stream() (radio_service.cpp:2910)
       AAC/MP3 -> libSceAudiodec 原生解码 (play_audiodec_reader)
       Opus    -> libSceOpusDec / libSceOpusCeltDec 原生解码 (play_opus_reader)
       Vorbis  -> stb_vorbis CPU 解码 (play_vorbis_reader)
       FLAC / Ogg-FLAC -> dr_flac CPU 解码 (play_flac_reader / play_ogg_flac_reader)
  -> 统一 PCM 汇：audio_sink_t
       声道归一化 + 线性插值重采样到 48kHz (sink_push_pcm)
       -> 2 秒有界 PCM 环形队列 (pcm_queue.hpp, 375 块 × 256 帧)
  -> 独立 AudioOut 消费线程 sink_audio_thread
       sceAudioOutOutput(handle, block) 每块 256 帧 S16 立体声 48kHz
```

关键设计点（与 stage3-plan §4.1 Q1/Q5 对照）：**解码与喂数全在 C++ 侧、
独立播放线程；PCM 绝不过 JS；生产者先预充 1 秒音频再开播**（`AUDIO_START_BLOCKS 188`），
欠载后预充 0.5 秒（`AUDIO_RESTART_BLOCKS 94`）。

### 1.1 MP3 / AAC：原生 `libSceAudiodec`（AJM 硬件/固件解码）

**文件**：`src/radio_service.cpp`（`play_audiodec_reader()`，:2663 起；extern 声明 :247-259；
结构体定义 :135-201；常量 :83-93）。

**系统库与加载**：

| 项 | 值 |
| --- | --- |
| sysmodule | `sceSysmoduleLoadModule(0x0088)` / `sceSysmoduleUnloadModule(0x0088)`（`libSceAudiodec` 公共 sysmodule ID） |
| codec type | MP3 = `2U`（`AUDIODEC_MP3`），AAC = `3U`（`AUDIODEC_AAC`） |
| 字长 | `AUDIODEC_WORD_S16 = 1`（16 位输出） |

**生命周期调用链**（每路解码器一次）：

```text
sceSysmoduleLoadModule(0x0088)
  -> sceAudiodecInitLibrary(codec_type)
  -> sceAudiodecCreateDecoder(&ctrl, codec_type)       // 返回 handle
  -> 循环：sceAudiodecDecode(handle, &ctrl)             // 每帧一次，同步提交 AJM 批作业
  -> sceAudiodecDeleteDecoder(handle)
  -> sceAudiodecTermLibrary(codec_type)
  -> sceSysmoduleUnloadModule(0x0088)
```

**控制块结构**（`radio_service.cpp:135-201`，均有 `static_assert` 锁定 ABI 尺寸，
可直接照抄尺寸与字段顺序——这是公开 ABI 事实，不是 GPL 代码表达）：

- `sce_audiodec_au_info_t`（24 字节）：`{uint32 size; void *address; uint32 length}`——输入 AU 帧指针+长度。
- `sce_audiodec_pcm_item_t`（24 字节）：`{uint32 size; void *address; uint32 length}`——输出 PCM 缓冲区，调用后 `length` 为实际产出字节数。
- `sce_audiodec_ctrl_t`（32 字节）：`{void *param; void *stream_info; au_info; pcm_item}`。
- `sce_audiodec_param_mp3_t`（8 字节）：`{uint32 size; int32 word_size}`，调用时 `{sizeof, AUDIODEC_WORD_S16}`。
- `sce_audiodec_param_aac_t`：`{uint32 size; int32 word_size; uint32 config_number; uint32 sampling_frequency_index; uint32 max_channels; uint32 enable_he_aac}`，调用时 `{sizeof, S16, 1, 4, 2, 1}`（HE-AAC 默认开启）。
- `sce_audiodec_mp3_info_t`（20 字节）、`sce_audiodec_aac_info_t`（`sampling_frequency` / `channel_count` / `he_aac` / `result`）。

**帧同步（应用层自己做，解码器不做）**：

- MP3：`mp3_header_find()`（`include/mp3_header.hpp`）扫 MPEG-1/2/2.5 Layer III 帧头，
  取 `frame_bytes` / `sample_rate` / `channels`；注意 **MP3 的 stream-info 不报采样率与声道数**，
  必须从帧头推导（`docs/MP3_VALIDATION.md`）。
- AAC：`find_adts()` 扫 ADTS 同步字 `0xFF, (b & 0xF6)==0xF0`，帧长从 ADTS 头 3 字节算出；
  帧长须在 `[7, 4608]` 字节内，否则丢 1 字节继续扫；连续丢弃超 256KiB 即报错。
- 缓冲区：压缩流 `STREAM_BUFFER_SIZE = 64KiB`，PCM 输出 `PCM_BUFFER_SIZE = 2048×2×2 = 8KiB`。

**HE-AAC 特殊处理（直接影响音乐 v1）**：

- 默认 `enable_he_aac = 1`；若 `aac_should_disable_he()` 判定当前流不应开 HE
  （结合源声道数、`aac_info.sampling_frequency` / `channel_count` / `he_aac`），
  则删解码器、置 `enable_he_aac = 0` 重建，再对同一帧重解。
- **已知平台边界**（`docs/CODEC_INVESTIGATION.md` HE-AAC SBR/PS 探针，探针 title `PPSA99697`）：
  HE-AAC v2 经原生解码可确认 SBR 重建（48kHz、12kHz 以上有能量），但**所有合法公开配置
  都只返回单声道 PCM**——Parametric Stereo 无法以双声道取出。ProsperoRadio 的做法是
  保留原生 AAC 解码 + 时序正确的 AAC-core 回退 + 立体声归一化，**不为 PS 立体声
  另加软件 HE-AAC 解码器**。音乐 v1 若遇 HE-AAC v2，同样只能播单声道归一化成立体声，
  须在文档中写明，不可声称“原生立体声”。

**硬件验证证据**（固件 6.02 + ShadowMountPlus，游戏类包）：

- MP3：探针 `PPSA99651` 写出 `rate=48000 channels=2 bytes=4608`（一帧最大 1152 采样 S16 立体声）；
  生产路径 `PPSA99695`（2026-08-27）播 Radio Browser 真实 MP3 台 48kHz 立体声后正常停，
  再切 Opus 无崩溃（`docs/MP3_VALIDATION.md`）。
- AAC：同一批验证；`docs/AUDIO_RELEASE_VALIDATION.md` 另有 12 次跨编解码切换矩阵与
  强制硬件断续恢复证据。

### 1.2 Opus：原生 `libSceOpusDec` / `libSceOpusCeltDec`

**文件**：`src/opus_decoder.cpp`（完整 140 行适配器）、`include/opus_decoder.hpp`（未单独展开，
接口为 `opus_decoder_open/decode/close`）。

**系统库与加载**（注意：用的是 `Internal` 版 sysmodule 加载，与 Audiodec 的公开 `0x0088` 不同）：

| 项 | 值 |
| --- | --- |
| Opus sysmodule | `sceSysmoduleLoadModuleInternal(0x80000069)` |
| CELT sysmodule | `sceSysmoduleLoadModuleInternal(0x80000044)` |
| 链接方式 | 预置 import stub：`vendor/ps5/sdk/stubs/libSceOpusDec_stub.a`、`libSceOpusCeltDec_stub.a`（附 `.names.txt` 符号清单），`Makefile:49` 列入 `APP_IMPORT_STUBS` |

**生命周期调用链**（`opus_decoder_open()`）：

```text
sceSysmoduleLoadModuleInternal(module)          // 0x80000069 或 0x80000044
  -> sceOpusDecGetSize(channels)                // 问 state 大小
  -> malloc(size + 63) 并 64 字节对齐            // OPUS_STATE_ALIGNMENT = 64
  -> sceOpusDecInitialize(&context)
  -> sceOpusDecCreateEx(&context, state, 48000, channels)   // 采样率固定 48000
解码：sceOpusDecDecode(state, packet, packet_bytes, pcm, pcm_capacity_bytes)
     // 返回值 = 产出字节数；<0 为错误
关闭（逆序）：sceOpusDecDestroy(state) -> sceOpusDecTerminate(&context)
              -> free(state) -> sceSysmoduleUnloadModuleInternal(module)
```

CELT 版函数名一一对应（`sceOpusCeltDec*`）。**回退逻辑**（`radio_service.cpp` 注释与
`ARCHITECTURE.md`）：Opus TOC 配置 16–31 先走通用解码器；某包被原生以 `-502`
拒绝时，**用 `libSceOpusCeltDec` 对同一包重试一次**（`OPUS_RETRYABLE_ERROR (-502)`），
回退时保持现有 PCM sink 不变、不重算 pre-skip。

**输入**：Ogg 解封装后的完整 Opus 包（`src/ogg_opus.cpp`、`src/ogg_stream.cpp`、
`include/ogg_page.hpp`：自研无分配 Ogg 解析器，校验整页 CRC、包上限 61,440 字节、
页序号/续包/链式序列）。**输出**：48kHz S16 PCM，直接进 `sink_push_pcm`。

### 1.3 Vorbis：CPU 解码 `stb_vorbis`（push-data 流式）

**文件**：`src/vorbis_decoder.cpp`、`include/vorbis_decoder.hpp`；
vendored 解码器 `vendor/stb/stb_vorbis.c`（单文件，public-domain 或 MIT）。

**调用链**（`vorbis_decoder_open/decode/close`）：

```text
打开：stb_vorbis_open_pushdata(data, size, &used, &error, nullptr)
       // 只在完整 Vorbis 头齐备后才成功；缺数据返回 VORBIS_need_more_data
       // -> stb_vorbis_get_info(handle) 取 sample_rate / channels / max_frame_size
解码：stb_vorbis_decode_frame_pushdata(handle, data, size, &channels, &output, &frames)
       // output 为平面 float**；逐帧交错转 S16：clamp 到 [-1,1) 后 *32768
       // （float_to_s16，vorbis_decoder.cpp:约 40 行处）
关闭：stb_vorbis_close(handle)
```

**边界**（`vorbis_decoder.hpp` / `CODEC_INVESTIGATION.md`，生产适配器强制执行）：

- 压缩输入窗口 256KiB（`VORBIS_STREAM_BUFFER_SIZE`），每次网络读上限 16KiB；
- 接受 1–2 声道、**8–192kHz（不限 48kHz）**；每帧输出上限 8,192 帧/声道；
- 链式逻辑流（chained stream）或重连后**重建解码器**（`play_vorbis_reader` 的 `VORBIS_CHAIN_END` 分支，
  `ogg_stream_next_chain()` 后重新 `vorbis_decoder_open`）；
- 截断头/畸形页/无进展输入有确定性 host 检查（`tools/vorbis_decoder_check.cpp`），
  十一分钟 PS5 真机持续播放已验证。

**纠正 stage3-plan §4.1 Q3**：ogg 的 48kHz 限制是 ps5-react 自带 `MusicTrack::open` 的
（`music.cpp:74`），**不是 stb_vorbis 的**；流式 push-data 模式下任意 8–192kHz 都能解，
重采样由汇（sink）负责。且 `MusicTrack` 要求整文件在内存，ProsperoRadio 的
`play_vorbis_reader`（`radio_service.cpp:2233`）证明了**边下边解**是可行的：
`vorbis_read_more()`  incremental 读 → `vorbis_decoder_decode()` → `sink_push_pcm()`。

### 1.4 FLAC：CPU 解码 `dr_flac`（原生路已证伪）

**文件**：`src/flac_decoder.cpp`、`include/flac_decoder.hpp`；
vendored 解码器 `vendor/dr_flac/dr_flac.h`（单头文件，public-domain 或 MIT-0）。

**原生路为什么不行**（`docs/CODEC_INVESTIGATION.md` “FLAC module probe”）：
固件内 `libSceAudiodecCpu.sprx` 引用了 `libSceAudiodecCpuFlac.prx`（内部 sysmodule ID `0x80000053`），
但该插件二进制在被检固件库集中**不存在**；探针 `PPSA99653` 调
`sceSysmoduleLoadModuleInternal(0x80000053)` 返回 `-2141581312`（`0x805a1000`），
且 AvPlayer 解码器工厂里没有任何 FLAC 分支。**原生 FLAC 路线在当前固件基线已关闭，
不要再试。**

**调用链**（`flac_decoder_open/read_pcm/close`）：

```text
打开：drflac_open(read_cb, seek_cb, tell_cb=NULL, user_data, &allocation_callbacks)
       // read/seek 回调桥接到当前可取消的 HTTP 流；严格打开模式，CRC 校验开启；
       // 标准文件 I/O 禁用；分配与打开扫描各上限 1MiB
       // （FLAC_DECODER_ALLOCATION_LIMIT / OPEN_READ_LIMIT = 1MiB）
读 PCM：drflac_read_pcm_frames_s16(handle, frames, pcm)
       // 每次最多 4,096 帧 S16；源块超 8,192 帧拒绝；接受 1–2 声道、8–192kHz
       // seek 只向前，用同一有界回调排空实现
关闭：drflac_close(handle)
```

Ogg 封装的 FLAC：同一 `dr_flac`，只是读回调换成 `ogg_stream_read`
（`play_ogg_flac_reader`，`radio_service.cpp:2376`，先 `prefixed_http_open()` 嗅探
`OGG_FORMAT_FLAC` 再分发）。PS5 验证：原生 FLAC 与 Ogg-FLAC 播放/停止/切 AAC、
十分钟持续 Ogg-FLAC 会话均通过（`docs/FLAC_VALIDATION.md`）。

**成本提示**：FLAC 是 CPU 解码 + 无损码流，网络与 PCM 吞吐显著高于原生压缩格式；
内存与流形态上限是支持边界的一部分，不可去掉。

### 1.5 PCM → AudioOut：统一汇 `audio_sink_t`

**文件**：`src/radio_service.cpp:203-230`（结构）、`:1674-1920`（`sink_audio_thread` /
`sink_open` / `sink_queue_block` / `sink_output_frame` / `sink_push_pcm` / `sink_close`）；
队列 `include/pcm_queue.hpp`（`pcm_queue_init/push/pop/ready`，无锁索引环）。

**常量**（`:86-93`）：

| 常量 | 值 | 含义 |
| --- | --- | --- |
| `AUDIO_OUT_GRAIN` | 256 帧 | 每次 `sceAudioOutOutput` 的块大小 |
| `AUDIO_OUT_RATE` | 48000 | 输出采样率 |
| `AUDIO_OUT_STEREO_S16` | 1 | S16 立体声格式码 |
| `AUDIO_OUT_VOLUME_0DB` | `0x8000` | 全音量 |
| `AUDIO_QUEUE_BLOCKS` | 375 | 375×256/48000 = **2.0 秒** PCM 队列 |
| `AUDIO_START_BLOCKS` / `AUDIO_RESTART_BLOCKS` | 188 / 94 | 开播预充 1 秒 / 欠载后预充 0.5 秒 |
| `AUDIO_WAIT_MS` | 20 | 条件变量等待超时 |

**调用链**：

```text
sink_open(&sink, input_rate, channels)     // 校验 8k-192kHz、1-2 声道
  -> malloc(375 × 256 × 2 × int16) 队列块 + SDL mutex/cond
  -> sceAudioOutInit()
  -> sceAudioOutOpen(0xff, 0, 0, 256, 48000, 1)   // user 0xff, main 口, grain 256
  -> sceAudioOutSetVolume(handle, 3, volumes[8])   // 8 通道全 0x8000
  -> SDL_CreateThread(sink_audio_thread, sink)     // 独立消费线程
sink_push_pcm(&sink, s16_samples, count)    // 生产者侧：声道归一化（单声道复制为双声道）
                                            // + 线性插值重采样 input_rate -> 48kHz
                                            // 满 256 帧即 sink_queue_block() 入队
sink_audio_thread:                          // 消费者侧
  等队列 ≥ 目标块数 -> pcm_queue_pop -> memcpy 到 256 帧 block
  -> radio_audio_process(block, 256)         // 音效 FX（均衡/限幅类处理，src/radio_audio_fx.cpp）
  -> radio_levels_feed(block, 256)           // 电平 tap（峰值/RMS 类，供 UI 均衡器动画）
  -> sceAudioOutOutput(handle, block)        // 阻塞喂数；<0 则 cancel 并上报
sink_close(&sink): 尾部补零成整块 -> input_finished -> SDL_WaitThread
  -> sceAudioOutOutput(handle, nullptr)      // 排空信号
  -> sceAudioOutClose(handle)
```

**与 ps5-react 的对应关系**：`sceAudioOutOpen(0xff, 0, 0, 256, 48000, 1)` 与
ps5-react 现有链路（`.deps/platform/src/platform/ps5/audio_out.cpp:38-52`：
`sceAudioOutInit` 后 `sceAudioOutOpen(kSystemUser=0xff, kPortMain=0, 0, grain 256,
48kHz, S16 stereo)`，独立音频线程 `sceAudioOutOutput` 阻塞喂数）**是同一份输出契约**。
区别只在喂数方：ps5-react 是 mixer（`mixer.cpp` 的 `render_chunk`），
ProsperoRadio 是自建 sink 线程 + 环形队列。两者可互换，见 §5 推荐。

**电平/频谱**：`radio_levels_feed` 只有电平 tap；全仓库 grep `fft/FFTW` 无结果——
**ProsperoRadio 也没有 FFT**。stage3-plan §4.1 Q6“频谱做不了”的结论不受影响；
均衡器 bars 仍须另想办法（或继续砍掉）。

### 1.6 调度与分发

`play_stream()`（`radio_service.cpp:2910`）按 `station->codec` 字符串分发，
未知/默认走 Audiodec（`mp3` 布尔决定 codec 2 还是 3）；HLS 另走
`hls_reader_t`（MPEG-TS → ADTS → 同一条 Audiodec AAC 路）。
`playback_thread()` 失败后按 `playback_retry` 策略重试：最多连续 3 次，
退避 250/500/1000ms；一次尝试须产出真实 AudioOut 数据并稳定 30 秒才算成功、
失败计数清零（`include/playback_retry.hpp`）。

### 1.7 它基于的 PS5 Native App Boilerplate 提供了什么

ProsperoRadio 明确记载（`docs/TEMPLATE_PORT.md`、 `docs/ARCHITECTURE.md` 末节、
`docs/NATIVE_TOOLING.md`）：基于 `ps5-native-app-boilerplate`
（`github.com/blackbearreloaded/ps5-native-app-boilerplate`）**上游修订
`a15ab71d1a5ba6d37c6af28f65bb51520a588005` 的干净 clone**。

Boilerplate 负责的部分（应用层不用自己写）：

- 应用启动、运行时 shim（clean-room `runtime/libc.prx`，由 `tools/rebuild-libc.sh` /
  `tooling/native/libc_builder.cpp` 确定性生成）；
- ELF → PS5 可执行转换与校验：`tooling/native/` 下的 `elf_object.*`（ELF 与 SDK stub 读取）、
  `sce_module_writer.*`（PS5 转换器：FreeBSD OS ABI 9、ABI v2、可执行类型 `0xFE10`、
  PS5 NID、SysV hash、dynamic tags）、`self_container.*`（FSELF 读/写/验签）、
  `native_app_builder.cpp`（总装）；
- 输出组装、包创建、FTP 部署、格式化/ lint、host 测试脚手架、CI、Release 打包；
- C++ 运行时桥：`tooling/native/app_cpp_runtime.cpp` 拥有全局 `new`/`delete` 桥
  （**应用不得再定义一份**，`TEMPLATE_PORT.md` 明文禁止），`app_crt.cpp` 负责
  进程启动与构造器处理；应用 C++20、异常与 RTTI 默认关闭（ProsperoRadio 因 RmlUi
  另加 `-frtti`）。

**ProsperoRadio 层自己提供的**：RmlUi/SDL2 UI、Radio Browser 服务、SQLite 目录、
手柄/IME、编解码器、展示资源。**与 ps5-react 的关系**：两者是平行方案——
ps5-react 自带等价的启动/转换/运行时层（`tools/build_ps5.py`、`.deps/sdk/ps5-payload-sdk`、
`native/app_crt.cpp`、`native/app_cpp_runtime.cpp`），**不需要、也不应把整个
boilerplate 搬进 ps5-react**；可借鉴的只有两点：① import-stub facade 模式（见下）；
② 音频链路的调用序列与常量。

**Import-stub facade 模式（v1 接入原生解码的关键借鉴）**：
`libSceAudiodec` 与 `libSceCommonDialog` 在公开 Payload SDK 里**没有链接用归档**。
ProsperoRadio 的做法（`docs/TEMPLATE_PORT.md`）：

- `tooling/native/prospero_radio_import_stub_audiodec.cpp`（另有
  `prospero_radio_import_stub_opus.cpp`、`_opus_celt.cpp`、`_common_dialog.cpp`）：
  **只声明实际 import 的 C ABI 符号的最小 build-only facade**，不含解码器实现、
  不含固件代码、不含拷贝的 Sony 库；
- Opus 的历史 PS5 格式 manifest 归档含 PS5 元数据、lld 无法直接用，
  `tools/build.sh:242-302` 以原始 manifest 为真源生成临时 C++ ABI facade，
  链接器用 facade 记录模块边，原生转换器再按原始 manifest 校验每个导入符号；
- `Makefile` 用 `APP_IMPORT_STUBS` 声明这些 stub（Opus 两项在 `Makefile:49`）。

### 1.8 逐项“可抄/可改编”结论（ProsperoRadio）

| 项 | 结论 | 出处 |
| --- | --- | --- |
| MP3 原生解码 | 可用。`sceSysmoduleLoadModule(0x0088)` → `sceAudiodecInitLibrary(2)` → `CreateDecoder` → 每帧 `Decode`；帧同步与采样率/声道推导应用层做 | `radio_service.cpp:2675-2900`，`MP3_VALIDATION.md` |
| AAC 原生解码 | 可用，同上 codec 3；HE-AAC 默认开，失败回退 AAC-core；HE-AAC v2 PS 只能出单声道 | `radio_service.cpp:2685,2821-2860`，`CODEC_INVESTIGATION.md` |
| Opus 原生解码 | 可用。`LoadModuleInternal(0x80000069)` + `sceOpusDec*`；CELT 回退 `0x80000044` + `sceOpusCeltDec*`，-502 触发 | `opus_decoder.cpp` 全文 |
| Ogg 解封装 | 需自写（无库）：自研无分配解析器，CRC/包上限/链式流 | `ogg_stream.cpp`、`ogg_page.cpp`、`ogg_opus.cpp` |
| Vorbis CPU 解码 | 可用。`stb_vorbis_open_pushdata` + `decode_frame_pushdata`，平面 float→交错 S16；8–192kHz，流式 | `vorbis_decoder.cpp` |
| FLAC CPU 解码 | 可用。`drflac_open`（回调式）+ `drflac_read_pcm_frames_s16`；原生路已证伪，勿试 | `flac_decoder.cpp`，`CODEC_INVESTIGATION.md` |
| PCM → AudioOut | `sceAudioOutOpen(0xff,0,0,256,48000,1)` + 独立消费线程 + 2 秒环形队列 + 开播预充 1 秒；与 ps5-react 现有 AudioOut 契约相同 | `radio_service.cpp:1765-1790` |
| 重采样 | 线性插值（`sink_push_pcm`）；收音机够用，音乐 v1 可接受、建议后续评估更高质量重采样 | `radio_service.cpp:1845-1880` |
| 频谱 | 无 FFT，只有电平 tap | 全仓库 grep 无 `fft` |
| Boilerplate 可借鉴 | import-stub facade 模式、调用序列与常量；不要搬整个 boilerplate | `TEMPLATE_PORT.md`、`tooling/native/` |

---

## 2. BFplayer：FFmpeg 7.0.1 + SDL2 路线

### 2.1 FFmpeg 是怎么构建/集成的

**没有从源码构建 FFmpeg**。BFplayer 直接链接 **PacBrew v0.37 预置的 PS5 静态归档**
（`docs/ARCHITECTURE.md` 依赖表；`docs/FFMPEG_SYMBOL_AUDIT.md`）：
FFmpeg 7.0.1，`libavformat.a` / `libavcodec.a` / `libavutil.a` / `libswresample.a` /
`libswscale.a` / `libavfilter.a`，configure 含 `--enable-static --disable-shared
--enable-openssl --enable-version3`，**不含 `--enable-gpl` 与 `--enable-nonfree`**。

**构建入口**：`build.ps1`（Windows PowerShell + WSL，工具链 `tools/bin/ps5-c++.cmd` /
`ps5-clang.cmd`）。流程：

1. 校验 PacBrew sysroot（`$env:PS5_PACBREW_HOME`，默认 `<toolchains>\pacbrew-v0.37\homebrew`）
   含必需文件（`include/SDL2/SDL.h`、`include/kitchensink2/kitchensink.h`、
   `lib/libavformat.a`、`lib/libSDL2.a` 等，`build.ps1:46-62`）；
2. 编译应用源码 + **vendored SDL_kitchensink 2.0.0-a2 全部源码**
   （`vendor/SDL_kitchensink/src/**`，含 `kitplayer.c`、`kitformat.c`、
   `internal/kitdecoder*.c`、`internal/kitdemuxer*.c`、`internal/audio/kitaudio.c`、
   `internal/video/*`、`internal/subtitle/*`，`build.ps1:170-195`）；
3. 链接（`build.ps1:232-277`，`--start-group` 内静态库）：
   `SDL2_image SDL2_ttf SDL2 avfilter avformat avcodec swscale swresample avutil
   ass fontconfig harfbuzz fribidi freetype png16 bz2 z lzma ssl crypto iconv
   samplerate expat tinyxml2 sqlite3 c++ c++abi unwind`，组外动态 stub：
   `SceSystemService SceUserService ScePad SceAudioOut SceVideoOut SceKeyboard SceImeDialog`；
4. 另有一枚哈希锁定的 SDL 视频后端覆盖对象
   （`vendor/SDL_ps5_backend/lib/SDL_ps5video.c.o`，基于 ps5-payload-dev SDL
   `0baf4ac49`，`ps5-4k-output.patch`，`build.ps1:40-44` 校验哈希后才链接）；
5. `llvm-strip` 出 `bfplayer.elf`，再由独立 launcher 做 BigApp 注入
   （`docs/STANDALONE_LAUNCHER.md`，`PSMC00001` tile + `127.0.0.1:9040` 一路由 HTTP）。

**FFmpeg 实际能力**（以 PacBrew 归档符号审计为准，非桌面版推断，
`FFMPEG_SYMBOL_AUDIT.md`）：`libavformat.a` 353 个 demuxer、42 种 URL 协议；
`libavcodec.a` 500 个解码器定义；音频解码器含 AAC、AC-3、E-AC-3、ALAC、MP2/MP3、
FLAC、Opus、Vorbis、DTS/DCA、TrueHD（`FORMAT_SUPPORT.md`）。**全部 CPU 解码**，
当前开放 PS5 栈无 Sony 硬件视频解码集成。

### 2.2 音频解码与播放链路

```text
Kit_Source（avformat_open_input / avformat_find_stream_info，custom AVIO 或 file/http 协议）
  -> Kit_Demuxer 线程：av_read_frame -> 有界包队列
       （视频 64/128 包、音频 64/128 包；压缩输入上限 视频 96MiB / 音频 16MiB / 字幕 8MiB）
  -> Kit_Decoder 音频线程（vendor/SDL_kitchensink/src/internal/audio/kitaudio.c）
       avcodec_send_packet / avcodec_receive_frame
       -> swr_convert_frame(swr, out_frame, in_frame)      // libswresample
            目标格式由 Kit 音频输出格式请求决定；BFplayer 请求 48kHz 立体声 S16
       -> av_audio_fifo_write -> 攒够阈值后 av_audio_fifo_read 成帧
       -> Kit_WritePacketBuffer（解码后 PCM 包队列，上限 64 帧）
  -> Kit_GetPlayerAudioData (kitplayer.c:429)
       -> Kit_GetAudioDecoderData(decoder, backend_buffer_size, buf, len)
  -> 应用主循环（src/main.cpp:4224 附近）：SDL_QueueAudio(app.audio, buf, len)
  -> SDL 音频设备（src/main.cpp:1498-1529 open_audio）
       SDL_OpenAudioDevice(nullptr, 0, &wanted /* freq/format/channels 取自
       Kit_GetPlayerInfo().audio_format，samples = 1024 */, &obtained, 0)
       -> PS5 SDL 后端 AudioOut（48kHz 立体声 S16）
```

**时钟**：音频是主时钟。BFplayer 从“下一个送达 SDL 音频设备的采样位置
减 `SDL_GetQueuedAudioSize()`”推导当前音频时间戳，视频跟随该可听时钟；
视频-only 媒体才用视频时钟（`ARCHITECTURE.md`）。seek 与换音轨时清掉
已排队的 SDL 音频并在新位置附近刷新解封装包。

### 2.3 FFmpeg 路线相对原生解码路线的代价评估

| 维度 | FFmpeg 路线（BFplayer 模式） | 原生解码路线（ProsperoRadio 模式） |
| --- | --- | --- |
| 体积 | 大。即使链接器只拉取被引用符号，仍须携带 `libavformat + libavcodec + libavutil + libswresample (+libswscale/+libavfilter 若走全套）` 与 SDL_kitchensink 全套源码；归档本身含 500 解码器/353 解封装器/42 协议。本次未在 BFplayer 文档中找到实测 ELF 体积数字，**不编造具体 MB 数**；定性结论是“数量级大于原生路线”（原生路线新增代码仅数百行适配器 + 两个单文件解码器） | 小。新增：Audiodec/Opus 适配器（各约 150–300 行）+ `stb_vorbis.c` + `dr_flac.h`（单文件）+ Ogg 解封装（约 500 行级）+ sink/队列 |
| 构建复杂度 | 高。强依赖 **PacBrew v0.37 sysroot**（外部预编译包，需与 ps5-react 现有 `.deps/` pin 流程对接，见 `dependencies.lock.json` 的评审要求）；构建脚本是 Windows PowerShell（`build.ps1`），与 ps5-react 现有 Python 构建（`tools/build_ps5.py`）不兼容，须重写接线；SDL 视频后端覆盖对象哈希锁定，换 SDL 版本即失效 | 低。全部源码进仓库编译，无外部 sysroot；唯一新增构建工作是 Audiodec/Opus 的 import-stub facade（ProsperoRadio 已有现成模式可照抄结构）与把 `music.cpp`/`stb_vorbis.c` 加进 `build_ps5.py` 的 sources |
| 许可证 | FFmpeg 本配置为 **LGPL-3.0-or-later**（无 GPL 组
...[truncated 15922 chars]