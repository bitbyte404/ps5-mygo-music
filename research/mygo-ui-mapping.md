# mygo-music UI / 插件系统 → ps5-react 复刻对照表

> 研究基线（已同步最新代码为准）
>
> - 上游：`https://github.com/egoist/mygo-music`（本地 clone remote 已核对一致）。
> - 本地版本：`v0.1.26-1-ga717245`（HEAD `a717245`，工作区干净；此前为 0.1.15 `a75c384`，落后 51 个提交，已 fast-forward）。
> - 框架：Go + 自带 MyGo UI 框架（`github.com/egoist/mygo`，无 WebView），`go.mod` 注明 mygo `v0.7.5-0.20261106165234-3d46dbb2ad93`；JS 插件运行时为 `github.com/MoeForge/moejs v0.1.0-alpha.11`。
> - 插件兼容验证目标（用户指定）：`https://github.com/bitbyte404/mygo-music-kugou-lite`，本地 clone `~/workspace/work/kugou/mygo-music-kugou-lite`，HEAD `37b5708`，版本 1.6.0，`minAppVersion` 0.1.20，`playback: "stream"`，主入口 `index.js`。**该插件内容未通过执行风险检查：本研究只以纯文本方式阅读其文件，未执行、构建、测试、导入或加载其代码，未在其目录内运行 git/包管理器命令，未复制/移动其文件。**
> - 对照参考：本地自研插件 `~/workspace/work/kugou/mygo-plugin-kugou-concept`（id `kugou-concept`，v0.4.0，`minAppVersion` 0.1.15，非 git 仓库）。
> - 凡写“未确认”处均为实际读到的代码中无此信息，不编造。`ps5-react` 一列为拟议实现方式：阶段 1（ps5-react 工具链搭建）仍在进行中（见 `~/workspace/work/ps5-mygo/PROGRESS.md`），ps5-react 的具体组件/手柄 API 尚未核实，待工具链落地后逐项复核。
> - 引用格式：文件路径均为 `~/workspace/work/kugou/mygo-music/` 下相对路径（另有说明除外）。

---

## 0. 本次同步带来的主要变化（0.1.15 → 0.1.26-1-ga717245，共 51 提交）

与本研究直接相关的变化已逐项复核，其余只列标题：

| 提交 | 内容 | 对复刻的影响 |
|---|---|---|
| `18eae3f` Move plugins to a Plugins page in the main window | 插件管理从设置窗口移出，改为**主窗口内的 Plugins 页面**（见 §1.8、§2.5） | 插件页是主窗口路由 `pagePlugins`，不再是设置窗口子页；设置窗口本身仍保留（`internal/app/ui_settings.go` 的 `openSettings` 仍在） |
| `a717245` Fix the plugins page's copy breaking the website build | 修 Plugins 页文案导致网站构建失败 | 文案以新树为准 |
| `93b7cea` Add vinyl and cassette players to Now Playing | Now Playing 增加黑胶/磁带两种复古播放器（`internal/app/ui_retro.go`，新增） | 新增 §1.5 小节 |
| `a6b745e` Slide Now Playing up from the bottom by default; growing out of the cover is an experiment | Now Playing **默认从底部滑入**；从播放条封面生长出来改为实验选项 `GrowFromCover` | NP 入场动效以新默认（slide-up，`npSpring` 340ms）为准，旧 440ms 生长动画仅在实验开启时用 |
| `cd794eb` Add a setting to open Now Playing with a fade, not out of the cover | 同上相关的减动效/淡入设置 | 见 §1.5 |
| `c0bd3b4` Add password, boolean and select controls for plugin settings (#152) | 插件设置新增 `password` / `boolean` / `select` 三种原生控件（`internal/app/ui_source_settings.go`，新增） | 见 §2.1、§2.5 |
| `2af77f5` Let plugin.json give the headers of a plugin's pictures and audio (#30) | 新增 `requestHeaders`（`internal/plugin/headers.go`，新增） | 见 §2.1、§2.4 |
| `44f3cc0` Keep a plugin's id and main inside its folders (#104) | `Load` 时校验 id 正则、`main` 须为插件目录内本地文件 | 见 §2.2 |
| `70de23e` Fix a plugin hanging on storage at its top level… (#44)(#47) | 修插件顶层访问 storage 时挂起 | 生命周期注意点，见 §2.6 |
| `e7bef2b` / `e67efd1` / `7b4703c` | 中文/日文字体相关修复 | 字体一节，见 §1.1 末尾 |
| `b021067` Decode MP4, AAC, FLAC and ALAC with MyGo's decoders (#68)；`98b90c0` Seek AAC in MP4…；`8a366b7` Play MP4s cut into fragments, and FLAC in MP4 (#56)；`6079afb` Play ALAC, AAC and WAV files (#20) | 播放格式扩展 | `Stream.Type` 现为 `mp3, flac, ogg, wav, m4a, aac`（`internal/music/music.go`），见 §1.6 |
| `5244baa` Title Liked and Saved Albums as the source's sidebar names them (#120) | Liked/Saved Albums 页标题跟随插件导航命名 | 细节 |
| `40fa623` Keep Now Playing's cover clear of the tabs while a radio plays (#109) | 电台播放时 NP 封面避让标签页 | 细节 |
| `5a5906e` Turn the volume a fixed step per mouse-wheel event (#114) | 滚轮调音量改为固定步长 | **步长数值未确认**（新树 `ui_player.go` 未逐行复核） |
| `afba390` Ask again for a plugin's page opened a while after it loaded (#32)(#35)；`175380d` / `12401fc` / `dcef802` | 列表/歌单过期重取（`listsFresh = 30s`）、`Playlist.Fixed`、`Section.PageTitle/Subtitle` | 见 §1.2、§2.3 |
| `ebc23e0` / `e7bef2b` 相关：`{size}` 图片占位 | `imageUrl` 可含 `{size}` 占位，App 按显示尺寸填入 | 见 §1.1、§2.3 |
| 新增 `internal/plugin/community.go` / `community_test.go`、`headers.go` / `headers_test.go` | 社区插件列表（GitHub topic 搜索）、`requestHeaders` 实现 | 见 §2.5、§2.4 |
| `32499f0` Start Now Playing's lyrics at the top in a tall window (#64) | 高窗口时歌词从顶部开始 | 细节 |

测试规矩（`AGENTS.md`，新树未变）：只给“能坏的行为”写测试（点击/按键/拖拽/手势及导致的状态、歌词解析/队列/淡入淡出/缓存等纯逻辑、刚修的回归、帧预算）；不测标签文案、默认设置、MyGo 框架本身；不用墙钟；用 `ui.NewTester` + `newTestApp`，以无障碍标签找元素；跑 `go test ./internal/...`，新 UI 测试加 `-count=5`。

---

## 1. mygo 界面清单

### 1.1 全局：窗口、配色、字体、布局常量

出处：`internal/app/app.go`（窗口）、`internal/app/ui_kit.go`（`paletteFor`、`useAccent`）、`internal/app/ui_main.go`（`sidebarWidth`、`playerBarHeight`、`topBarHeight`、`pagePad`）。

- **窗口**：默认 1180×780，最小 880×580；标题栏隐藏（`TitleBarHidden`），macOS 红绿灯位于 (20, 20)，侧栏区毛玻璃（`VibrancySidebar`）；背景 `light-dark(#ffffff, #141416)`。关闭窗口默认隐藏（音乐继续播），无托盘的 Linux 桌面关闭即退出（`app.go: Run`）。
- **主布局**：左侧边栏固定宽 **232**；右侧主内容区；底部播放条高 **84**（`playerBarHeight`）；页面内边距 **40**（`pagePad`）；顶部条带高 **40**（`topBarHeight`，非 macOS 时含 6px 垫片为 46）；页面内容与顶部/底部条带之间留 **12**（`pageGap`），内容在其下滚动（`ui_main.go: insets`）。
- **配色**（`paletteFor`，`internal/app/ui_kit.go`）：

  | 角色 | 浅色 | 深色 |
  |---|---|---|
  | 内容背景 `bg` | `#ffffff` | `#141416` |
  | 侧栏 `sidebar` | `#f4f4f6` | `#1c1c1f` |
  | 正文 `text` | `#1d1d1f` | `#f5f5f7` |
  | 次要 `muted` | `rgba(60,60,67,0.62)` | `rgba(235,235,245,0.56)` |
  | 更淡 `faint` | `rgba(60,60,67,0.32)` | `rgba(235,235,245,0.30)` |
  | 发丝线 `hairline` | `rgba(0,0,0,0.07)` | `rgba(255,255,255,0.07)` |
  | 悬停 `hover` | `rgba(0,0,0,0.04)` | `rgba(255,255,255,0.06)` |
  | 按下 `press` | `rgba(0,0,0,0.08)` | `rgba(255,255,255,0.10)` |
  | 强调 `accent` | `Oklch(0.6, 0.21, 24)`（偏红） | `Oklch(0.66, 0.2, 22)` |
  | 强调上文字 `onAccent` | `#ffffff` | `#ffffff` |
  | 卡片阴影 `cardShade` | `rgba(0,0,0,0.16)` | `rgba(0,0,0,0.45)` |

  强调色来自主题（`useAccent`）：浅色 hover/press 向黑混 10%/20%，深色 hover 向白混 15%、press 向黑混 15%。选中文本底色为强调色 30% 透明。
- **Now Playing 配色**：背景固定 `#0b0b0d`，文字白色；强调色取封面主色 `tint` 与白色混合 45%（`accent = tint.Mix(white, 0.45)`，`ui_nowplaying.go`）。背景渐变由封面主色推导（`backdrop.go: backdropColors`：有彩色时饱和度拉到 0.45–0.66，顶部 V=0.35、底部 V=0.24；灰封面保持灰）。
- **字体**：代码中**未指定字体族**，全部用系统字体（`FontSize` / `FontWeight` / `LetterSpacing` / `LineHeight` 直接写在各组件上）。常用字号见各屏小节。已知字体相关提交：英文 Windows 下统一用一种中文字体（`7b4703c`）、日文歌词用日文字体渲染（`e67efd1`）；具体字体名在 MyGo 框架内，**未确认**。数字多处用 `FontFeatures("tnum")`（等宽数字，如时长、序号、音量百分比）。
- **字号/字重速查**（pt，DIP）：页面大标题 30 / 700 / 字距 -0.6；副标题 12 / 600 / 字距 0.4；章节标题 19 / 700 / 字距 -0.3；导航项 13.5 / 500；曲目名 14 / 500、艺人名 12.5、时长 12.5 tnum；播放条歌名 13.5 / 600、艺人 12、时间码 10.5 tnum；NP 歌名 22 / 700 / 字距 -0.3、艺人 15；歌词行 30 / 800 / 行高 1.25 / 字距 -0.4、翻译 17 / 600；舞台字号 `min(64, max(36, w*0.045))`；按钮 pill 文字 14 / 600；卡片名 13 / 500、副行 12。
- **圆角**：导航项 8；卡片封面 10；歌单头封面 14；曲目行 10；播放条迷你封面 8；pill 按钮 999（全圆）；音量弹窗 12；插件卡片 14；NP 标签页 pill 999。
- **图片尺寸约定**（`README.md`）：`imageUrl` 可含 `{size}` 占位，App 按显示尺寸填入（行内 40、Now Playing 600，无要求时 600）；无占位时建议插件给约 800px 图（App 会整图下载解码）。`minAppVersion` 低于 0.1.20 的宿主会把 `{size}` 当原样取，**给 `{size}` 的插件须声明 `minAppVersion ≥ 0.1.20`**。kugou-lite 另有自有策略：酷狗 CDN 图统一改写为 400px（`index.js: img()`，注释称奇数尺寸 CDN 回源慢 0.5–20s，400px 处处有缓存）。

### 1.2 主界面结构与路由

出处：`internal/app/app.go`（`pageKind`、`route`、`show`/`open`/`back`/`goForward`）、`internal/app/ui_main.go`（`view`、`sidebar`、`content`、`sidebarItems`）。

- **路由（`pageKind`，`app.go`）**：`pageHome` 首页、`pagePlaylist` 歌单、`pageSearch` 搜索、`pageStations` 电台、`pageArtist` 艺术家、`pageAlbum` 专辑、`pageShow` 播客节目、`pageShows` 播客列表、`pageLiked` 喜欢的歌曲、`pageSavedAlbums` 已收藏专辑、`pageBrowse` 插件自定义页、`pageSection` 区块歌曲页、`pagePlugins` 插件页（**新树新增**，不属于任何音源）。
- **历史栈**：`history` / `forward` 两个栈；`open()` 入栈并清 `forward`；`back()` 先关 Now Playing 再回退；支持鼠标侧键、⌘+[ / ⌘+]、滑动手势（`shortcuts`）。
- **键盘快捷键**（`ui_main.go: shortcuts`）：空格全局播放/暂停（搜索框聚焦时除外）；⌘F 聚焦搜索；Now Playing 内 Esc 关闭、⌘+数字切标签页；鼠标侧键/⌘+[ / ⌘+] 前进后退。
- **侧边栏**（自上而下）：音源切换器（多音源时才出现）→ 搜索框（有 `search` 能力时）→ 可滚动导航区（插件 `navigation` 决定条目，无 `navigation` 时按插件能力自动生成 home/liked/savedAlbums/stations/shows；另有“搜索结果”常驻项、`My Playlists` / `Saved Playlists` 两个可折叠分组）→ **Plugins 固定入口**（新树，`iconPlug`，不属于任何音源）→ 底部账号行。侧边栏空白处可拖动窗口。
- **导航项**：高 34、圆角 8、图标 17、文字 13.5/500；选中态背景 `press`、图标与文字取强调色；悬停背景 `hover`；背景色切换动画 120ms（见 §1.4）。
- **音源切换器**：下拉选择（`SelectBase`），当前音源名 12.5/600，弹出菜单 180px 宽、圆角 12、阴影 `0 8 24 -4 rgba(0,0,0,0.2)`，当前项有勾。
- **顶部条带**（`pageTop`）：毛玻璃滚动边缘（`glass.ScrollEdge{Hard:true}`），内容滚到其下时淡入（180ms），鼠标悬停也唤起；有历史时左侧显示前进/后退按钮（无历史时后退按钮 35% 透明禁用）。条带区域可拖动窗口。
- **页面切换**：切页时列表与滚动位置重置（`scrolled != route` 时 `trackList`/`pageScroll` 清零）；Now Playing 打开且静止时，下层页面**不构建**（省帧，滚动位置保留在 `pageScroll`/`navScroll`/`trackList` 中）。
- **数据新鲜度**（新树）：首页缓存 1 小时（`homeFresh`）；歌单/喜欢列表 30 秒（`listsFresh`）：窗口回到前台或重开页面时过期重取，旧内容先显示（`ui_main.go: freshen` / `freshenPlaylist` / `freshenLiked`）。
- **空状态 / 错误态**：加载失败居中显示错误文案 + Retry；需登录时给“登录”按钮、需配置时给“打开插件页”按钮（新树文案由“Open Settings”改为“Open Plugins”，`ui_main.go: remedy`）。

### 1.3 各屏详情

#### 首页（`ui_pages.go: homePage` / `ui_browse.go: browseRows`）

- 有插件自定义 Home（`home()` 返回 `Browse` 且有 sections）时直接渲染其 sections，顶部为问候语：按时段（<5 点夜里 / <12 早上 / <18 下午 / 其余晚上）+ 登录用户名 + 当天日期（副标题 12/600/字距 0.4）。
- 无自定义 Home 时：最近播放（最多 8 首，曲目行）+ 歌单网格（`columns(c, 168)` 自适应列数，横向间距 20、纵向 28）。
- 插件 `Browse` 的**首个 tracks 区块**在首页以“每日卡片”呈现（大卡片，点开为全部歌曲页，页头用 `section.pageTitle`，无则用 `title`，其后接 `subtitle` + 歌曲数；`README.md`、`ui_daily.go`）。每日卡片有黑胶旋转、扫光等动效（`ui_daily.go`：淡入 600ms、悬停上浮 `Snappy`、扫光 1100ms EaseInOut、切出弹簧 700ms/Bounce 0.25）。
- 空态：本地源未加文件夹时 72px 圆角图标 + “Add a Music Folder” pill 按钮；未登录时“Sign in to …”；其余“Nothing here yet”。

#### 搜索（`ui_search.go`、`ui_suggest.go`）

- 搜索框在侧栏；输入联想（`suggest`）下拉；提交后进搜索页，历史保留最近 20 条（`searchHistoryLimit`）。
- 搜索页头：`"关键词"` 大标题 + 副标题（歌曲数，如 `Search · 12 songs`）；种类分段器：Songs / Artists / Albums / Playlists / Podcasts（按插件能力过滤，不足两种不显示），胶囊滑块动画见 §1.4。
- 结果形态：歌曲为曲目行列表；艺术家为圆形头像卡片网格（列宽 ≥132）；专辑/歌单为封面卡片网格（专辑列宽未在 `ui_search.go` 单独注明，歌单 ≥156）；播客为节目行。分页：滚动接近底部自动加载下一页（`pageFoot`：foot 进入 2 倍视口内触发，加载中显示 “Loading…”）。
- 搜索空结果显示 “Nothing found”。

#### 歌单 / 喜欢 / 专辑 / 艺术家 / 播客页

- **页头通用模式**（`ui_pages.go: playlistHeader`、`ui_album.go`、`ui_artist.go`）：212×212 封面（圆角 14、阴影 `0 18 40 -10 cardShade`）+ 右侧信息列：类型小字（`Playlist` / `Album` / `Artist`，12/600/强调色）+ 标题 30/800/字距 -0.6（最多 2 行、行高 1.2）+ 元信息行 13（作者 · 歌曲数）+ 描述 12.5（最多 2 行、行高 1.45）+ Play / Shuffle 两个 pill 按钮（见下）+ 可收藏时 Save/Saved 按钮 + 更多菜单（⋯）。
- **Play 按钮行为**：Play 先关随机再从首个可播曲播放；Shuffle 先开随机再播放（`playButtons`）。喜欢页头封面为 135° 渐变（Oklch(0.72,0.17,10) → Oklch(0.58,0.22,350)）+ 84px 实心爱心。
- **曲目行**（`trackRow`，高 54、圆角 10、左右内边距 12、间距 14）：序号列 26 宽（默认 13 tnum 淡色；悬停变播放三角；正在播放变均衡器 bars）；封面 38（圆角 6，专辑页不显示封面列，宽屏 >820 才显示专辑列）；歌名 14/500（正在播放为强调色）+ 艺人名 12.5；专辑名 12.5；爱心（已喜欢常显、否则悬停显）；时长 12.5 tnum 44 宽右对齐。行背景：正在播放 `accent.Alpha(0.09)`、悬停 `hover`，切换 100ms；不可播行整体 42% 透明、点击无效。点击行从该曲开始播放整个列表（`PlayTrack`）；右键/长按出歌曲菜单。
- **卡片**（`coverCard`）：方形封面 + 下方名字 13/500（最多 2 行、行高 1.35）+ 副行 12；悬停时卡片上浮 3px（`Pose{Y:-3}`，`Snappy`）、阴影加深（`0 12 28 -6`），封面右下角出现 38px 圆形播放按钮（强调色底、白色三角，悬停放大 1.05，出现时从 0.8 缩放 + 下移 6px，`Snappy`）。
- **艺术家卡片**：圆形封面（Radius 999）+ 居中名字；点击进艺术家页。
- **播客**：节目（Show）页列出分集（episodes，Track 形态，带 `showId`/`description`/`published`）；分集无爱心时不显示（无 `likeEpisode` 导出时）；有字幕功能时显示 Captions 窗格（见 §1.5）。

#### 插件自定义页（`ui_browse.go`）

- `Browse{title, subtitle, imageUrl, description, sections}`；有 `imageUrl` 时圆形头像式页头（艺人页同款）；`description` 每行一段。
- Section 可含 tracks/albums/artists/playlists/shows/stations/links（按字段顺序渲染）+ `morePage`（“See All”）+ `empty`（空文案）。电台 ≤4 个显示为一张卡片上的切换器，多于 4 个为网格。
- Section 歌曲页（`pageSection`）：标题 30/800 + 歌曲数 13 + 曲目行。

#### 电台（`ui_radio.go`）

- 电台卡片：封面叠层效果（后层旋转 6°、偏移 14px，弹簧 500ms/Bounce 0.2）；播放中封面呼吸（弹簧 600ms/Bounce 0.25）；点播后进入 Radio 模式，队列由 `stationNext` 在接近队尾时续接（见 §1.6）。

#### 歌单编辑（`ui_playlistedit.go`）

- 重命名、删除（确认对话框）、拖动调整顺序（行进出缩放 0.94/0.96，`Snappy`）；`mine && fixed`（如“我喜欢”）的歌单不提供改名/删除/增删/移序（`README.md`）。

### 1.4 动效细节（弹簧 / 过渡 / 手势，参数以代码为准）

出处：各 `ui_*.go` 顶部的 `var … = ui.Animation{…}` 定义。**`ui.Snappy` 是 MyGo 框架的常量，其具体数值不在本仓库内，未确认**（只知它被用作绝大多数小交互的默认动画）。

| 动效 | 参数 | 出处 |
|---|---|---|
| 通用小交互（按钮背景、悬停、卡片上浮、播放按钮出现、图标按钮按下缩放） | `ui.Snappy`（数值未确认） | `ui_kit.go`、`ui_pages.go`、`ui_main.go` 等多处 |
| 颜色过渡（导航、按钮、标签、chip） | 120ms 线性时长 | `ui_main.go: navItem`、`ui_kit.go: roundButton/pillButton`、`ui_nowplaying.go: paneTab` |
| 曲目行背景 | 100ms | `ui_pages.go: trackRow` |
| 顶部/底部滚动边缘淡入 | 180ms | `ui_main.go: edgeShown` |
| 封面淡入 | 320ms（`artFade`） | `ui_kit.go: artIn` |
| 播放/暂停图标 morph（播放⇄暂停交叉缩放淡入） | 弹簧 340ms / Bounce 0.3 | `ui_kit.go: playPause` |
| 分段选择器胶囊滑动 | 弹簧 280ms / Bounce 0.08 | `ui_kit.go: segmented` |
| 喜欢按钮 pop | 弹簧 550ms / Bounce 0.55 | `ui_like.go` |
| Now Playing 开合（默认滑入，见 §1.5） | 弹簧 **340ms**（`npSpring`，新树由 440ms 改为 340ms） | `ui_nowplaying.go` |
| Now Playing 减动效淡入 | 200ms（`npFade`，`NonMotion: true`） | `ui_nowplaying.go` |
| NP 内元素依次升起（`npRise`，第 n 个） | 从 `0.3+0.07n` 起、0.4 跨度平滑步进，上移 24px | `ui_nowplaying.go` |
| NP 封面呼吸缩放 | 弹簧 600ms / Bounce 0.25 | `ui_nowplaying.go: npBreathe` |
| 歌词行缩放 | 弹簧 600ms / Bounce 0.1；行淡入 380ms | `ui_nowplaying.go: timedLines` |
| 歌词自动滚动 glide（临界阻尼弹簧 ω=10） | 约 800ms 内收敛到 0.5px | `ui_nowplaying.go: lyricGlide`（`lyricOmega = 10`） |
| 封面甩动回弹 / 滑入滑出 | 弹簧 480ms / Bounce 0.18（swing）、520ms / Bounce 0.12（slide） | `ui_cover.go` |
| 封面倾斜跟随指针 | 弹簧 500ms / Bounce 0.2；倾斜 ±7°、透视 900、光泽 300ms | `ui_cover.go` |
| 触控板滑动判定静止 | 140ms（`swipeRest`） | `ui_cover.go` |
| 封面墙滑动 | 弹簧 800ms（`wallGlide`）、摇摆半周期未在代码常量中具名（`wallSwayHalf`，数值未确认） | `ui_wall.go` |
| 进度条加粗/旋钮出现、烟雾淡入 | `Snappy`（粗细/旋钮）、烟雾 600ms | `ui_player.go: scrubber` |
| 音量滑条加粗 | `Snappy`（4→5px） | `ui_player.go: volumeSlider` |
| 评论数滚动（`rollCount`） | 弹簧 420ms / Bounce 0.15，每字延迟 30ms | `ui_comments.go` |
| 安静段落淡出（热评） | 600ms；热评卡片弹簧 700ms / Bounce 0.1 | `ui_quiet.go` |
| 每日卡片淡入/扫光/切出 | 600ms / 1100ms EaseInOut / 弹簧 700ms Bounce 0.25 | `ui_daily.go` |
| 电台卡片后层旋转/封面呼吸 | 弹簧 500ms Bounce 0.2 / 600ms Bounce 0.25 | `ui_radio.go` |
| 黑胶唱臂落下 | 弹簧 900ms / Bounce 0.08 | `ui_retro.go` |
| 插件卡片“刚安装”标记描边 | 240ms | `ui_plugins.go: pluginFrame` |
| 弹窗/菜单进出缩放 | `Snappy`，进入 0.94、退出 0.96 | `ui_account.go`、`ui_playlistedit.go`、`plugin_install.go` |

**手势**（`ui_cover.go`、`ui_nowplaying.go`、`ui_player.go`）：
- NP 封面：指针悬停倾斜（±7°，光泽跟随指针，shader 见下）；水平拖拽，超过封面宽 40% 松手即甩出切歌（左甩→下一曲，右甩→上一曲），不足则弹簧回弹；触控板双指横滑同理（`swipeRest` 140ms 静止后判定，阈值 30% 宽度）；新封面从切歌方向滑入（0.5 宽度偏移 + 0.92 缩放）。
- Now Playing 层：纵向拖拽下拉，橡皮筋（`ui.Rubberband`）；松手时下拉超过窗口高 20%，或下拉 >24px 且下甩速度 >700px/s，即关闭；否则弹簧回弹（`npSpring`）。
- 进度条：点击/拖动 seek，松手时才 seek（拖到末尾前 1 秒处不触发结束）；悬停加粗 4→6px、旋钮 12px 出现；播放时有“彗星烟雾”效果（可选 `Smoke` 设置，36 缕、寿命 1.4s，随低音加粗；进度刷新约 30fps，见 `ui_player.go: scrubber`/`drawSmoke`）。
- 音量：扬声器滚轮调音量（新树改为固定步长，**步长未确认**）；点击扬声器弹出竖向滑条（高 124、旋钮 20、轨道 4）。

**着色器特效**（`ui_cover.go: glareSource`、`backdrop.go: fogSource`）：封面光泽为 GLSL 风格 shader（误差函数近似高斯模糊，圆角自处理）；Now Playing 背景雾为 5 层 octave FBM 噪声 shader，30fps，暂停时缓停；雾为实验设置（`Fog`），默认关闭。静态背景为低分辨率离屏 canvas（窗口 1/8 宽）一次性绘制、切歌时 700ms 交叉淡入（`backdropFade`）。

**减动效**：系统 `ReduceMotion` 时 NP 改为 200ms 淡入、封面不倾斜不甩动、黑胶/磁带不转动、歌词 glide 直接跳变（`ui_nowplaying.go`、`ui_cover.go`、`ui_retro.go`）。

### 1.5 正在播放（Now Playing）

出处：`internal/app/ui_nowplaying.go`、`ui_player.go`、`ui_cover.go`、`ui_wall.go`、`ui_stage.go`、`ui_stage_styles.go`、`backdrop.go`、`ui_retro.go`。

- **打开方式**：点播放条左侧信息区 / 歌词按钮 / 队列按钮；关闭：顶部下箭头、Esc、下拉手势。打开时窗口按钮切为深色主题。
- **入场（新树默认）**：**从窗口底部向上滑入**，弹簧 340ms（`npSpring`）；关闭时滑回底部。旧行为“从播放条封面生长出来”（`GrowFromCover` 实验设置开启时才用：裁剪插值 + 封面 morph 缩放平移 + 元素依次升起 `npRise`）。减动效时 200ms 原地淡入。**PS5 复刻应以默认滑入为准**，生长动画列为可选。
- **布局**（`nowPlayingBody`）：顶栏（高 40，可拖动窗口；关闭 chevron 与标签页平时隐藏、指针进入窗口时 200ms 淡入）；左侧列宽 `min(36% 宽, 440)`、封面边 `min(side, h-436)`、最小列宽 280；左右两区水平居中（`npSideX`：宽窗时内容限 1280 居中，两侧至少 72）；右侧为窗格区，顶部与封面顶对齐。
- **左侧列**（自上而下）：封面（或复古播放器，见下）→ 歌名 22/700 + 艺人 15 + 喜欢/更多按钮 → 进度条（16 高）→ 时间行（当前 11 tnum / 音质徽章 Lossless / 剩余 `-m:ss` 或 Buffering…）→ 播放控制（28 号，见 §1.6）→ 音量横滑条（180 宽）。
- **复古播放器**（`PlayerStyle` 设置，`ui_retro.go`）：Cover（默认）/ Vinyl 黑胶 / Cassette 磁带。黑胶 33⅓ 转/分钟（200°/s 播放秒数），唱臂随进度从外圈移向内圈、暂停时抬起回位（弹簧 900ms）；磁带两卷轴 150°/s 转动、带量按进度左右转移，标签上手写体歌名/艺人。转动均按播放位置推导（seek 后位置一致），30fps 重绘；减动效时静止。暂停时普通封面缩小到 0.88（呼吸效果），复古播放器则以停转表示。
- **窗格（标签页）**：歌曲：Lyrics（歌词）/ Stage（舞台）/ Up Next（队列）/ Wall（封面墙）+ 有评论能力时 Comments；播客：About / Captions（有字幕时）/ Up Next。⌘+数字切换；上次选的歌词窗格（Lyrics/Stage）会被记住（`LyricsStage` 设置）。
  - **Lyrics**：行 30/800/行高 1.25，当前行不透明度 1、其余 0.28、悬停 0.55；当前行放大到 1（其余 0.94，弹簧 600ms/Bounce 0.1）；翻译 17/600/70% 白；点击行 seek 到该行；自动滚动使当前行位于窗格约 1/3 高度（glide ω=10）；逐字歌词（KRC `lines[].words`）按词亮起（25fps，即每 40ms 一帧）；无歌词时显示 “No lyrics. Enjoy the music.”（24/700/40% 白）。
  - **Stage**：三种风格（`stageStyles`）：Flow（默认，Folia 经典）、Steps（`partita`，云阶）、Tilt（`tilt`，倾诉）。词按确定性伪随机散布（`lineRandom`，种子为行时间戳，±18px 偏移、±5° 旋转、1.1–1.3 倍缩放），唱到时弹簧入场（刚度 200、阻尼 20，约半秒收敛，`springStep`），唱后发光渐弱、漂移；前行 0.4s 内淡出；长间隙显示三点呼吸（`interlude`）；底部显示翻译与下一行。字号 `min(64, max(36, w*0.045))`；单词提前 80ms 入场（Tilt 为 250ms）。Sparks 选项：词唱到时溅射火花（0.6s，行尾词 16 根、其余 9 根）。
  - **Up Next**：整条队列按播放顺序，行高 58、封面 42（圆角 7）；当前曲背景白 12% 透明；打开时滚动到当前曲（首次置顶、之后保持可见）；点击切歌（`Jump`）；不可播 40% 透明。
  - **Wall**：队列封面墙（`ui_wall.go`），可拖动，滑动弹簧 800ms。
  - **Comments**：评论列表 + 输入框（占位 “Write a comment…”），总数滚动变化（弹簧 420ms）。
  - **About / Captions**（播客）：节目介绍；字幕为设备端语音识别逐字稿（sherpa-onnx + Qwen3-ASR，需下载模型）。
- **背景**：封面主色渐变 + 模糊封面 10% 透明叠加 + 底部 18% 黑渐变；切歌 700ms 交叉淡入。实验 Fog：FBM 雾随低音翻涌、尘埃闪烁，30fps GPU 绘制（CPU 回退时静止）。
- **舞台底部条**（Stage 专用）：迷你封面 44（morph 回播放条）+ 歌名/艺人 + 控制 + 当前/总时长。

### 1.6 播放器行为

出处：`internal/player/player.go`、`fade.go`、`stream.go`、`cache.go`、`ahead.go`、`remote.go`、`internal/app/ui_player.go`、`internal/app/ui_nowplaying.go`。

- **队列模型**：`queue`（原始顺序）+ `order`（播放顺序索引）；`at` 为当前在 `order` 中的位置。`PlayQueue(tracks, start)` 替换队列并播放（不可播则按方向跳过）；`PlayTrack(tracks, i)` 点哪首播哪首（不可播则停在该首并显示原因，不自动跳过）；`Jump(i)` 同理；`Next()` 到队尾后回到队首（循环），`Prev()` 到队首后回到队尾（**注意：`Prev()` 不论已播多久都直接切上一曲，不先回本曲开头**，与部分播放器不同）；`ended()` 时：单曲循环则 seek 0；电台队尾则等 feed；`RepeatOff` 且队尾则停；否则 `Next()`。
- **随机/循环**：`ToggleShuffle` 重排 `order`（当前曲置首；取消时恢复原始顺序并定位当前曲）；`CycleRepeat` 三态循环 Off → All → One；`Play` 按钮在随机开启时会先关随机再播（歌单页 `playButtons`），`Shuffle` 按钮反之。
- **电台**：`PlayRadio(name, tracks, feed)`；队尾前 2 首时 `refill()` 向 `stationNext` 要更多（去重追加）；队尾且 feed 未到时等待（`awaiting`，显示等待）；`EndRadio` 截断队尾并停止续接，当前曲继续播。
- **进度/Seek**：进度条拖动松手才 seek；seek 时先暂停、30ms 后跳变再播放（`seekGap`，淡入淡出由音频层做 5ms 淡变，避免咔哒声）；seek 到未下载处会等待；加载中发起的 seek 记为 `pending`，加载完执行。进度条下方显示已下载比例（略亮一段）。
- **淡入淡出**：暂停淡出 180ms、恢复淡入 260ms（`fade.go`，余弦缓动，8ms 步进）；切歌时旧输出先暂停、100ms 后关闭。
- **音量/响度**：最终增益 = 音量² × 归一化增益；归一化（`Normalize`，默认开）用 `stream.gain/peak` 计算，+4dB 预放大、防削波上限 `1/peak`。默认音量 0.8（`settings.go: defaultSettings`）。
- **流格式**：`Stream{url, type, headers, size, gain, peak}`；`type` 为 `mp3, flac, ogg, wav, m4a, aac`（`m4a` 含 ALAC/FLAC/AAC-LC，可为分片；`aac` 为 ADTS 的 AAC-LC）。音质档：`standard` / `high` / `lossless`（默认 `high`）；无损流播放时显示 “Lossless” 徽章（金色 `#f5d58a` 文字 + 55% 透明边框）。
- **缓存/预载**：歌曲缓存默认 2048MB（`CacheMB`，0 为关闭）；下一首提前加载（`ahead.go`）；已下载部分可边下边播；断点/失败处理见 `stream.go` / `download.go`。
- **歌词加载**：切歌后异步向音源请求 `lyrics`（有能力时），LRC 解析或逐词 `lines`（有 `lines` 时优先用）。
- **会话恢复**：退出保存队列/顺序/位置/随机/循环/电台名（`Session`）；启动后以暂停态恢复到原位置（`Restore`）。
- **系统集成**：媒体键、系统 Now Playing 信息（标题/艺人/专辑/封面/进度/命令集）；macOS 刘海屏播放器（`ui_notch.go`，仅 macOS）、托盘、关闭窗口后继续播放。
- **远程播放**（`playback: "remote"` 的插件）：App 只发控制命令（`remotePlay/Pause/Resume/Seek/Volume`），轮询 `remoteState`；与本地播放互斥（切到另一音源的曲目时先发 `remotePause`）。
- **频谱**：`Levels()` 返回频带能量，供均衡器 bars、烟雾粗细、雾浓度使用；行内 bars 上升快（系数 18）、下降慢（系数 6），`drawBars` 对低频做平方压缩（`v*v*1.15`）。

### 1.7 搜索联想、账号、设置窗口

- **联想**（`ui_suggest.go`）：输入时调用 `suggest`，下拉显示候选；选中即搜。
- **账号**（`ui_account.go`）：账号行下拉菜单（我的主页、设置、退出登录等）；登录对话框支持扫码（`host.signInPrompt({qr, text})`，App 用 `rsc.io/qr` 生成二维码，`qr.Encode(prompt.QR, qr.M)`，见 `mygo-plugin-v1-test.md` §5）；登录中窗口显示 QR + 文案；错误码 `signIn` 触发登录提示、`setup` 触发去插件设置。
- **设置窗口**（`ui_settings.go`，独立窗口 780×640，最小 640×420）：语言、外观（浅色/深色/跟随系统）、音质、音量、归一化、缓存大小、烟雾、雾、舞台风格、复古播放器、歌词舞台、是否从封面生长、刘海屏、搜索历史等。**插件设置不在此窗口**（新树已移至 Plugins 页，见 §1.8）。
- **默认设置**（`settings.go: defaultSettings`）：语言跟随系统、音质 `high`、外观跟随系统、音量 0.8、归一化开、缓存 2048MB、刘海活动开。

### 1.8 Plugins 页面（新树，`18eae3f`）

出处：`internal/app/ui_plugins.go`（599 行，新增）、`internal/app/app.go`（`pagePlugins`）、`internal/app/ui_main.go`（侧栏入口 + `load`）、`internal/plugin/community.go`。

- **路由**：`pagePlugins`，侧栏底部固定入口（`Plugins`，`iconPlug`）；页内双签 **Installed / Community**（分段选择器，胶囊滑动 280ms/Bounce 0.08）；Community 标签用路由 `id = "community"` 表示，返回时回到之前页面而非另一标签（`choosePluginsTab`）。
- **Installed 签**：按音源顺序列出每张插件卡片，内置源（Local Files）在首位。卡片结构：40px 方形 tile（插件 `icon` 图，无则 GitHub 头像，无则首字母 monogram——按 id 的 FNV 哈希取色相的 Oklch 渐变）+ 名字 14.5/600 + 版本号 12 + 来源链接（GitHub 仓库）+ “Signed in as …” + 设置未填提示（`setupNotice`，强调色圆点）+ 更新按钮/更新错误 + 登录/退出按钮 + ⋯菜单 + 开关。启用时卡片下方展开：权限行（网络可达域名 / 程序启动授权提示框，强调色 8% 底）+ 设置控件网格（1–2 列，见 §2.5）。关闭的插件整卡 50% 透明；刚安装的卡片被强调色描边环绕 240ms 动画并滚动到视图中央。
- **Community 签**：顶部提示 “Plugins made by others bring music from more places. Install only those you trust.” + 搜索框（240×30，圆角 8，聚焦时强调色光晕；回车才搜索，清空即回全部）；卡片网格（列宽 ≥260）：作者头像 36 + 名字 14/600（GitHub 链接）+ 作者 + 描述（最多 2 行）+ 星数 + Install / Downloading… / Installed。数据源为 GitHub 搜索 `topic:mygo-music-plugin archived:false`，按星排序，30 条/页，上限 1000 条，列表缓存 1 小时（`communityFresh`）；无 token 时 GitHub 搜索限流严格（见 §2.5）。
- **安装入口（+ 菜单）**：从 GitHub（填 `owner/repo` 或 URL）、从本机文件夹或 zip、显示插件文件夹（手动拖入）；安装对话框（`plugin_install.go` / `ui_main.go: installDialog`）显示插件名、版本、来源、权限清单（网络域名 / 程序警告），用户确认后安装；更新时权限扩大需重新确认。
- **本地源卡片**：显示已发现歌曲数或 “Looking for music…”、文件夹列表（每行 36 高、可移除）、Rescan / Add Folder… 按钮。

---

## 2. 插件系统

### 2.1 插件格式（目录结构、manifest 字段）

出处：`internal/plugin/plugin.go`（`Manifest`、`Load`）、`README.md`（Plugins 章节）、`examples/demo-plugin/`。

**目录结构**（安装后的形态；`pluginsDir()` = 用户数据目录下 `plugins/`）：

```text
<userData>/plugins/<id>/        # 文件夹名即插件 id（安装时 target = plugins/<manifest.id>）
  plugin.json                   # 必需，manifest
  index.js | index.ts           # 主入口，默认 index.js（main 字段指定；.ts 用 moejs.CompileTS 编译）
  icon.png | .jpg | .webp       # 可选，插件图标（方形，≥120px）
  locales/zh-CN.json            # 可选，翻译（英文原文 → 译文）
  <其他文件>                     # 插件自带资源 / helper 二进制等
<userData>/plugin-data/<id>/    # 插件数据（与程序文件夹分离）
  settings.json                 # 插件设置（明文 JSON，0600）
  storage.json                  # host.storage（明文 JSON，0600）
  granted.json                  # 是否已授权启动程序
  .origin.json                  # 安装来源（仅 GitHub 安装时有，位于插件文件夹内）
```

**`plugin.json` 字段**（`Manifest` = `music.Info` + 扩展字段；`internal/plugin/plugin.go`）：

| 字段 | 必需 | 说明 |
|---|---|---|
| `id` | 是 | 须匹配 `^[A-Za-z0-9][A-Za-z0-9_.-]*$`，且不能是内置源 id `local`；用作数据文件夹名，`..` 之类会被拒绝（`Load` 校验，#104 相关） |
| `name` | 是（空则取 id） | 显示名，可被 `locales` 翻译 |
| `version` | 否 | 语义版本，用于更新比较（`IsNewer`：纯数字段按数值比，`v1.2.3-beta` 之类带后缀的视为无序、不同即新） |
| `main` | 否，默认 `index.js` | **须为插件目录内的本地文件**（`filepath.IsLocal` 校验，#104 相关）；`.ts` 走 TS 编译 |
| `playback` | 否，默认 `"stream"` | `"stream"`（插件给音频 URL，App 播放）或 `"remote"`（插件自己/外部程序播放，App 只发控制命令） |
| `minAppVersion` | 否 | 要求的最老 App 版本（如 `"0.1.8"`）；老版本拒绝安装并提示先更新；0.1.8 之前版本不读此字段 |
| `icon` | 否 | 插件文件夹内的图片（PNG/JPEG/WebP，方形 ≥120px），显示在 Plugins 页卡片上；无则 GitHub 安装的用仓库 owner 头像，本机安装的用首字母 monogram |
| `permissions.network` | 否 | `fetch` 可达的 host 列表，如 `["api.example.com", "*.example.com"]`，`" * "` 为任意；无则 `fetch` 哪里都到不了 |
| `permissions.process` | 否 | `host.spawn` 可启动的程序列表（插件内相对路径、绝对路径或 PATH 上的名字，`*` 单目录通配；`true` = 任意）；须用户在 Plugins 页另行授权（`granted.json`） |
| `requestHeaders` | 否（0.1.20+） | App 代插件取图/取音频时附加的请求头（见 §2.4） |
| `settings[]` | 否 | 每项 `{key, label, help?, link?, type?, options?}`；`type` 为 `text`（默认）、`password`、`boolean`、`select`（见 §2.5）；值一律为字符串（boolean 存 `"true"/"false"`，select 存 option 的 `value`） |
| `navigation[]` | 否 | 侧栏条目（见 §2.3）；无则按插件能力自动生成 |

**`music.Info`**（`internal/music/music.go`）：`{id, name, version?, playback, settings?, navigation?}`。`NavItem{title, page?, builtin?, icon?}`：`builtin` 为 `home` / `liked` / `savedAlbums` / `stations` / `shows`（插件无对应能力的不显示，可改 `title`/`icon`）；`icon` 取值：`home, note, album, artist, playlist, radio, podcast, chart, calendar, heart, search, star`。

**翻译**：`locales/<语言>.json`（如 `locales/zh-CN.json`），映射英文原文 → 译文；App 翻译插件名、设置 `label`/`help`、select 选项 `label`、导航标题；插件自己的文案用 `host.t(text)` 翻译，`host.language()` 取当前语言（`en` / `zh-CN`）。

### 2.2 安装流程

出处：`internal/plugin/install.go`、`internal/app/plugin_install.go`、`internal/app/ui_plugins.go`、`README.md`。

1. **来源**（四种）：① GitHub（填 `owner/repo` 或仓库 URL，`ParseRepo` 解析，接受 `git@github.com:` / `https://github.com/owner/repo/...` 等形式）；② 本机文件夹；③ 本机 zip；④ 手动把文件夹拖进插件目录；⑤ 深链 `mygo-music://install-plugin?repo=owner/repo`（开发版为 `mygo-music-dev://`）。
2. **GitHub 取包**（`Latest`）：先取最新 release：优先取按平台命名的 zip（如 `plugin-darwin-arm64.zip`），其次无平台后缀的通用 zip，否则用源码 zipball；无 release 时取默认分支最新 commit（zipball）。私有仓库可用 `GITHUB_TOKEN` / `GH_TOKEN` 环境变量或 `gh auth token`（60 → 5000 次/小时）。
3. **下载与解包**（`Fetch` / `Open`）：归档 ≤1GB、解包后 ≤2GB、文件 ≤50000 个；拒绝符号链接、拒绝解包到目录外的路径、隐藏文件（`.git` 等）不复制；解包到插件目录下的 `.installing-*` 临时目录（点号开头，`Discover` 会跳过）。
4. **校验**（`checked`，不运行代码）：找到 `plugin.json`（顶层或唯一子文件夹内）；`Load` 编译主入口（只编译，不执行）；校验 id 正则、非 `local`、`main` 在目录内、`requestHeaders` 合法（见 §2.4）。
5. **用户确认**：安装对话框展示插件名、版本、来源、权限（网络域名清单；`"*"` 显示 “Can reach any website”；程序启动显示警告文案）；权限扩大更新时重新确认。
6. **落盘**（`Pending.Install`）：原子改名进 `plugins/<id>`；同名已装且来源 repo 不同时拒绝（“a plugin called X is already installed”）；GitHub 来源的写入 `.origin.json`；替换旧版时先移走旧版、失败可回滚；插件数据（`plugin-data/<id>`）保留，**卸载后数据仍保留**，重装可找回。
7. **更新检查**：每天一次（`PluginsChecked` / `PluginUpdates`，`settings.go`）；新 tag/commit 即视为新版本，Plugins 页显示更新按钮。
8. **卸载**：Plugins 页 ⋯ 菜单 → 先停插件（`Close`，所启动程序一并结束）→ 移入系统回收站（无回收站时直接删除文件夹）；数据保留。
9. **发现**（`Discover`）：启动时扫描 `plugins/` 下每个子目录（点号开头跳过），逐个 `Load`，加载失败的记日志并跳过、不影响其他插件；禁用的插件仍被发现但不在 `libs`（启用列表）中。

### 2.3 插件能调用的 API（按“音乐源 / 播放控制 / 存储 / 网络”分类）

#### A. 音乐源导出（插件 → App）：共 46 个标准导出

出处：`README.md` 导出表、`internal/music/music.go`（`Source` 接口）、`internal/plugin/source.go`（逐项转发实现）。每个导出接受**一个对象参数**、返回**值或 Promise**；未导出的能力 App 直接不展示。时间一律毫秒。

| # | 导出 | 参数 | 返回 | 分类 |
|---|---|---|---|---|
| 1 | `signIn` | — | `Account{id, name, imageUrl?, page?}` | 账号 |
| 2 | `signOut` | — | — | 账号 |
| 3 | `account` | — | `Account` 或 `null`（未登录） | 账号 |
| 4 | `setSetting` | `{key, value}` | — | 设置 |
| 5 | `home` | — | `Browse` | 目录 |
| 6 | `browse` | `{page}` | `Browse` | 目录 |
| 7 | `search` | `{query, kind, offset}`（kind: `tracks`/`albums`/`artists`/`playlists`/`shows`） | `{tracks\|albums\|artists\|playlists\|shows, more}` | 搜索 |
| 8 | `suggest` | `{query}` | `[string]` | 搜索 |
| 9 | `recent` | — | `[Track]` | 目录 |
| 10 | `played` | `{id}` | —（上报播放，用于对方 Recent/历史同步） | 目录 |
| 11 | `liked` | `{offset}` | `{tracks, more}` | 收藏 |
| 12 | `isLiked` | `{ids}` | `{id: bool}` | 收藏 |
| 13 | `like` | `{id, on}` | — | 收藏 |
| 14 | `likeEpisode` | `{id, on}` | —（无则分集不显示爱心） | 收藏 |
| 15 | `album` | `{id}` | `{album, tracks}` | 目录 |
| 16 | `artist` | `{id}` | `{artist, tracks, albums}` | 目录 |
| 17 | `saveAlbum` | `{id, on}` | — | 收藏 |
| 18 | `followArtist` | `{id, on}` | — | 收藏 |
| 19 | `savePlaylist` | `{id, on}` | — | 歌单 |
| 20 | `subscribeShow` | `{id, on}` | — | 播客 |
| 21 | `savedAlbums` | `{offset}` | `{albums, more}` | 收藏 |
| 22 | `playlists` | — | `[Playlist]` | 歌单 |
| 23 | `playlist` | `{id}` | `Playlist`（含 `tracks`） | 歌单 |
| 24 | `createPlaylist` | `{name}` | `Playlist` | 歌单 |
| 25 | `renamePlaylist` | `{id, name}` | — | 歌单 |
| 26 | `deletePlaylist` | `{id}` | — | 歌单 |
| 27 | `addToPlaylist` | `{id, trackIds}` | — | 歌单 |
| 28 | `removeFromPlaylist` | `{id, trackIds}` | — | 歌单 |
| 29 | `movePlaylistTrack` | `{id, from, to}` | — | 歌单 |
| 30 | `shows` | — | `[Show]` | 播客 |
| 31 | `show` | `{id, offset}` | `{show, episodes, more}` | 播客 |
| 32 | `stations` | — | `[Station]` | 电台 |
| 33 | `stationNext` | `{id}` | `[Track]` | 电台 |
| 34 | `comments` | `{trackId, offset}` | `{comments, total, more}` | 评论 |
| 35 | `likeComment` | `{trackId, commentId, on}` | — | 评论 |
| 36 | `postComment` | `{trackId, text}` | `Comment` | 评论 |
| 37 | `lyrics` | `{id}` | `{lrc, translation}` 或 `{lines}`（逐词 `words`） | 歌词 |
| 38 | `stream` | `{id, quality}`（quality: `standard`/`high`/`lossless`） | `{url, type, headers?, size?, gain?, peak?}`；`type` 为 `mp3`/`flac`/`ogg`/`wav`/`m4a`/`aac` | 播放 |
| 39 | `remotePlay` | `{ids, start, position}` | — | 远程播放 |
| 40 | `remotePause` | — | — | 远程播放 |
| 41 | `remoteResume` | — | — | 远程播放 |
| 42 | `remoteSeek` | `{position}` | — | 远程播放 |
| 43 | `remoteVolume` | `{percent}` | — | 远程播放 |
| 44 | `remoteState` | — | `{playing, trackId, position, duration, volume, device}` 或 `null` | 远程播放 |
| 45 | `remoteDevices` | — | `[{id, name, active}]` | 远程播放 |
| 46 | `remoteUse` | `{deviceId}` | — | 远程播放 |

**数据形状**（`internal/music/music.go`，按 JSON 名）：
- `Track{id, source?, name, artists[], album{...}, duration(ms), url?, unavailable?, showId?, description?, published?}`；`source` 由宿主在转发时补上（`source.go: stamp`），插件自己的返回里不用写。
- `Album{id, name, imageUrl?, artists?, released?, saved?}`；`Artist{id, name, imageUrl?, following?}`；`Playlist{id, name, imageUrl?, description?, owner?, trackCount?, mine?, saved?, fixed?, tracks?}`（`fixed` = 来源自有的、App 不提供改名/删除/增删/移序，如“我喜欢”）。
- `Browse{title?, subtitle?, imageUrl?, description?, sections[]}`；`Section{title?, tracks?, albums?, artists?, playlists?, shows?, stations?, links?, morePage?, empty?, pageTitle?, subtitle?}`；`Link{title, subtitle?, imageUrl?, page}`。
- `Show{id, name, imageUrl?, description?, publisher?, publisherPage?, episodeCount?, subscribed?}`；`Station{id, name, description?, imageUrl?}`；`Comment{id, author, avatarUrl?, text, time?, likes?, liked?}`；`Stream{url, type, quality?, bitRate?, size?, peak?, gain?, headers?}`；`Lyrics{lrc?, translation?, lines?[{start, end?, text?, translation?, words?[{start, end, text}]}]}`；`Account{id, name, imageUrl?, page?}`（`page` 为插件自己的 `browse` 页，账号菜单“我的主页”打开它）。
- **错误码**：抛带 `code` 的 Error：`signIn`（提示登录）、`setup`（去插件设置页）、`unavailable`（播不了）、`unsupported`（插件不做这事）；新树另有 `music.Fail(kind, reason)`（`failure` 类型，`Reason(err)` 取回原因文案，插件在 `stream` 等处可用它带上具体原因）。其他错误直接显示 message。

**示例插件**（`examples/demo-plugin/index.js`）：导出全部 46 个中的绝大多数（以假数据演示；`like` 复用为 `likeEpisode`；`getAlbum`/`getArtist`/`getShow` 别名导出）。它是“插件能做什么”的完整清单，以它为准。

#### B. 宿主 `host` API（App → 插件）：共 17 个成员

出处：`internal/plugin/host.go`（`installHost`）、`README.md`（“What a plugin can reach”）。

| 成员 | 说明 |
|---|---|
| `host.platform` / `host.arch` | 如 `darwin` / `arm64`（Go 的 `runtime.GOOS` / `GOARCH`） |
| `host.dir` / `host.dataDir` | 插件文件夹、插件数据文件夹 |
| `host.storage.get(key)` / `.set(key, value)` / `.remove(key)` | 持久化 JSON 值，存 `storage.json`；顶层调用曾导致挂起已修复（`70de23e`） |
| `host.setting(key)` | 插件设置值（字符串） |
| `host.t(text)` / `host.language()` | 按 `locales` 翻译 / 当前语言（`en` 或 `zh-CN`），跟随语言切换 |
| `host.removeDataDir(name)` | 删除 `dataDir` 下的子文件夹（不含自身） |
| `host.crypto.md5(text)` | MD5 hex |
| `host.crypto.aesEcbEncrypt(key, text)` | AES-ECB + PKCS#7，hex（供特定服务签名用；“不是用来保管机密的”） |
| `host.openURL(url)` | 在用户浏览器打开 http(s) 页面 |
| `host.signInPrompt({qr, text})` | 登录进行中时 App 显示的内容：二维码字符串 + 提示文案 |
| `host.waitForRedirect({port, path, timeout, page})` | 监听 `127.0.0.1` 等浏览器登录回跳，返回 query；需 network 权限 |
| `host.webSignIn({url, cookiesOf, until, userAgent})` | 在 App 内独立窗口打开服务方登录页，指定 cookie 齐全后关闭并返回 `{cookie}`（Cookie 头）；`url`/`cookiesOf` 须为 https 且在 network 权限内 |
| `host.spawn(command, args)` | 启动程序（见 §2.4 权限）；返回 `{pid, write(text), closeStdin(), readLine(), wait(), kill(), errorOutput()}` |
| `console.log/info/warn/error` | 输出到 App 日志（前缀 `plugin <id>:`） |
| 全局 | JS 标准库、定时器、`fetch` 及相关、`URL`（moejs + webapi 提供；`fetch` 受 network 权限限制，见 §2.4） |

#### C. 存储 / 网络 / 进程（权限模型）

出处：`internal/plugin/plugin.go`（`Permissions`、`webOptions`）、`host.go`、`headers.go`、`README.md`。

- **网络**：无 `network` 权限时 `fetch` 哪里都到不了；列表支持 `*.example.com` 与 `"*"`；有 `process` 权限且已授权时，`fetch` 还可访问本机（`127.0.0.1` / `localhost`，用于与所启动程序通信）。HTTP 客户端超时 10 分钟。
- **`requestHeaders`**（`headers.go`，0.1.20+ 新增）：App 代插件取图片（`image`）/音频（`audio`）时附加的请求头，解决“封面/流地址在登录会话后、插件自己的 `fetch` 带不上凭证”的问题。格式 `[{hosts[], kinds?["image"|"audio"], headers{}}]`；`hosts` 须在 network 权限覆盖内（`"*"` 不行），或为 `{setting:key}`（取设置值当 host，如 `https://nas.local:5666`）；`headers` 值可含 `{setting:key}` / `{storage:key}` 占位（请求发出时实时填充，空值则该头省略；值含换行则丢弃）；`stream` 返回的 `headers` 优先；重定向到其他 host 时不跟随携带。
- **进程**：`process` 列表用 `filepath.Match` 语义（`*` 不跨目录；路径只匹配路径、名字只匹配名字）；`" * "` 或 `true` = 任意程序（用户会被警告）；须用户在 Plugins 页授权后才可 `spawn`（`granted.json`）；程序随插件结束而结束；stdout 按行读取（`readLine`）、stderr 只保留末尾 8KB（`errorOutput`）。
- **沙箱限制**：每个插件一个独立 JS 运行时（moejs）；内存上限 256MB（`memoryLimit`），超限重启插件；单次调用超时 30 秒（`callTimeout`），登录 5 分钟（`signInTimeout`）；运行时 1 秒内不接受新任务视为卡死（`stuckAfter`），会被丢弃并在下次调用时重启（`dropIfStuck`）。
- **图片请求头**：App 取图时还会按 `music.ImageHeaders`（`app.go: headers`，由启用插件的 `HeadersFor` 汇总）附加对应插件的 `requestHeaders`。

### 2.4 插件生命周期

出处：`internal/plugin/plugin.go`（`Load` / `running` / `start` / `call` / `drop` / `Close` / `Grant`）、`app.go`（`makeSources` / `enabledChanged` / `setPluginEnabled` / `closeSources`）。

1. **发现**：App 启动时 `Discover(pluginsDir, plugin-data)` → 每个插件 `Load`：读 `plugin.json` → 校验 id/`main`/`requestHeaders`/`minAppVersion`（版本太新则报 `NeedsNewerApp`）→ 读主入口源码并**编译**（`moejs.Compile` / `CompileTS`）→ 记录导出函数名集合（`mod.Exports()`）→ 读 `locales`、读 `settings.json` / `storage.json` / `granted.json`。**此时不执行插件代码**（顶层代码在首次启动运行时才跑）。
2. **懒启动**：首次调用任一导出时 `running()` → `start()`：建 `moejs.Runtime`（256MB 上限）+ 事件循环 + `webapi`（按 network 权限配 fetch 白名单）→ 安装 `host` / `console` → 注入 `helper`（统一处理同步/异步导出与错误码）→ 加载模块（顶层 `await` 挂起时等事件循环）→ 启动循环。此后复用同一运行时。
3. **调用**：每次调用走 `callWithin`（默认 30s 超时）：导出不存在 → 直接返回 `ErrUnsupported`（不启动插件）；参数 JSON 编码后传给 JS；返回值 JSON 解码；抛错时 `asError` 按 `code` 映射为 `ErrSignIn` / `ErrSetup` / `ErrUnavailable` / `ErrUnsupported`，否则为普通错误（显示 message）。`Can(what)` 只查导出集合，不启动插件，供界面决定显示/隐藏。
4. **卡死/超限处理**：调用超时后探测运行时是否还接受任务（1 秒），卡死则丢弃并重启；内存超限同样重启。`setSetting` 触发时若插件正在运行且导出了 `setSetting`，会实时通知。
5. **开关**：Plugins 页开关 → `setPluginEnabled`：关时插件 `Close()`（运行时终止、所启程序被杀）、其页面消失；若正在显示则切回首个启用源；其队列中的歌曲标记为来源已消失。最后一个启用的源不能关（至少保留一个，默认内置源）。
6. **设置变更**：`SetSetting` 写 `settings.json`（先写 `.part` 再改名防崩溃损坏），运行中则调 `setSetting`；**切换设置类型时**：`platform` 这类 select 变更由插件自己在下次调用时感知（kugou-lite 的 `platformChanged()` 会清缓存，见 §5）。
7. **退出**：App 退出时 `closeSources()` 逐个 `Close()`。
8. **登录态**：登录由插件自己实现（扫码见 §5）；`signIn` 超时 5 分钟；登录过程中的 QR/文案经 `host.signInPrompt` 由 App 展示；`account()` 返回 `null` 即未登录。

### 2.5 Plugins 页与设置控件（新树）

- 见 §1.8。设置控件类型（`ui_source_settings.go`，`typedSourceSetting`）：`password`（掩码，须点“Save changes”才保存，Enter/失焦不保存；存储仍为明文 JSON）、`boolean`（开关，存 `"true"/"false"`，未设置显示关且不写默认值；已有非 true/false 旧值时回退文本框）、`select`（显示 label、存 value；未列出的旧值原样显示、不强制改；空 label/重复 label/重复 value 时回退文本框）。无 `type` 或未知 `type` 时为原有文本框（Enter 或失焦保存）。保存中的控件禁用；保存失败可重试或恢复旧值；同一音源的保存按发起顺序排队。
- **社区发现**（`community.go`）：`Community(query, page)` 调 GitHub 搜索 API `GET /search/repositories?q=<query> topic:mygo-music-plugin archived:false&sort=stars&per_page=30&page=N`；`Listing{repo, name（去 `mygo-music-` 前缀）, owner, avatar, description, url, stars}`；`CommunityPerPage = 30`，GitHub 搜索上限取前 1000 条。无 token 时 GitHub 搜索限流严格（`install.go: githubToken` 取 `GITHUB_TOKEN` / `GH_TOKEN` / `gh auth token`）。

### 2.6 kugou-concept 对照参考（本地自研插件 v0.4.0）

出处：`~/workspace/work/kugou/mygo-plugin-kugou-concept/plugin.json`、`README.md`、`index.js`（通读）；测试记录 `~/workspace/work/kugou/mygo-plugin-v1-test.md`、`mygo-plugin-login-test.md`（`mygo-plugin-v2-test.md`、`mygo-plugin-explore.md` 列于任务中，本次未及逐行复核——以 v1/login-test 两份为准，其余结论以 `index.js` 现状为准）。

- `plugin.json`：id `kugou-concept`，`playback: "stream"`，`minAppVersion: "0.1.15"`，无 `icon`、无 `requestHeaders`；`permissions.network` 仅 3 个域名：`gateway.kugou.com`、`lyrics.kugou.com`、`login-user.kugou.com`；`navigation`：home / Charts（`charts`）/ liked / savedAlbums。
- 导出 27 个（以 `index.js` 通读统计）：`signIn` / `signOut` / `account` / `home` / `browse` / `search` / `suggest` / `liked` / `isLiked`（抛 `unsupported`，无单曲收藏状态接口）/ `like`（抛 `unsupported`，未实测写操作）/ `savedAlbums` / `saveAlbum`（抛 `unsupported`）/ `followArtist`（抛 `unsupported`，需 RSA，插件环境无 RSA）/ `playlists` / `playlist` / `createPlaylist` / `renamePlaylist` / `deletePlaylist` / `addToPlaylist` / `removeFromPlaylist` / `savePlaylist`（以上写操作均抛 `unsupported`，未实测）/ `recent`（抛 `unsupported`，需 RSA）/ `played`（空操作）/ `album` / `artist` / `lyrics` / `stream`。
- 未导出：`setSetting`、`stations`/`stationNext`、`shows`/`show`、`comments`/`likeComment`/`postComment`、`movePlaylistTrack`、`likeEpisode`、`subscribeShow`、全部 `remote*`。
- 实测结论（2026-11-07，Node 直调探针，非 mygo 真机）：匿名 31/33（v1），仅 `stream`/`stream-free` 因服务端 20028 二次验证失败；登录后（扫码，账号 `wuliner`，凭证未写入本文）22/25（login-test），`stream` 128/320/flac 均 HEAD 200，关键是 **token+userid 必须放进签名 query 参数**（只发 Cookie 仍 20028）；`playlists`/`playlist`/`liked`/`savedAlbums` 只读开通；`isLiked` 无可用接口；写操作未实测。
- 逆向结论（`~/workspace/work/kugou/kugou-api-reverse.md`，APK 5.1.81）：appid 3116，签名 ParamGenerator.W 即 `MD5(盐 + 排序串 + 请求体 + 盐)`（盐在两头）；搜索走 complexsearch 旧路（youth 路径签名通过但返回空列表）；歌词 `lyrics.kugou.com` fmt=lrc（base64 解码，不做 KRC 解压）。

---

## 3. 对照表：mygo 界面元素 → ps5-react 实现方式

> 约定：`ps5-react` 列为**拟议**实现方式（常规 React 模式 + 手柄导航改造，见 §4）。行数：**56 行**。

| # | mygo 元素 | 作用 | ps5-react 实现方式 |
|---|---|---|---|
| 1 | 侧边栏（232 宽，毛玻璃） | 主导航容器 | 固定宽 232（按 1080p/4K 缩放）Flex 列；焦点在侧栏内上下移动；无毛玻璃时用半透明纯色 |
| 2 | 音源切换器（下拉） | 切换当前音乐源 | 焦点式下拉/横向切换器；左右键切换音源，确认键展开列表 |
| 3 | 搜索框 + 联想下拉 | 输入关键词、显示联想 | 屏上键盘或文本输入组件 + 联想列表；△键聚焦搜索 |
| 4 | 导航项（Home/Liked/Saved Albums/Radio/Podcasts/插件自定义页） | 切页 | 焦点列表项；选中态用强调色底/字；手柄上下移动、×确认 |
| 5 | My Playlists / Saved Playlists 折叠分组 | 展示用户歌单 | 可折叠分组；□键展开/折叠 |
| 6 | Plugins 固定入口（主窗口页） | 进插件管理 | 侧栏底部固定项；与导航项同款焦点态 |
| 7 | 账号行（底部） | 登录状态、账号菜单 | 底部焦点项；打开账号菜单（我的主页/登录/退出） |
| 8 | 前进/后退按钮 + 历史栈 | 页面导航历史 | 历史栈 state；○键=后退；□/L1 组合为前进（手柄无鼠标侧键） |
| 9 | 顶部毛玻璃滚动边缘 | 内容滚到顶栏下时遮罩 | 顶部渐变遮罩层；滚动偏移>阈值时淡入（CSS transition 180ms） |
| 10 | 页面大标题（30/700/-0.6） | 页头 | Text 组件；按电视距离放大字号（见 §4） |
| 11 | 章节标题（19/700/-0.3） | 区块标题 | Text 组件 |
| 12 | 歌单/专辑卡片（封面+名+副行，悬停上浮 3px + 右下角播放钮） | 浏览与快捷播放 | 卡片组件；**焦点态**代替悬停态（上浮+阴影+播放钮出现，`Snappy` 等价的短过渡） |
| 13 | 艺术家圆形卡片 | 浏览艺术家 | 圆形 Image + 居中名字；焦点时描边/放大 |
| 14 | 曲目行（54 高：序号/封面/歌名/艺人/专辑/爱心/时长） | 歌曲列表与点播 | 行组件；焦点行高亮；×播放该行；△/□出歌曲菜单；播放中行显示均衡器动画 |
| 15 | 正在播放行的均衡器 bars | 指示播放中 | 4 条小柱动画（随频谱或播放状态循环，见 §4 降级） |
| 16 | 骨架屏 shimmer | 加载占位 | 灰色占位块 + 透明度脉冲 |
| 17 | 空状态（图标+文案+操作按钮） | 无内容/未登录/未加文件夹 | 空态组件；按钮可聚焦 |
| 18 | 分页 foot（无限滚动） | 滚动加载下一页 | 滚动到底部阈值触发 `loadMore`；加载中显示文案 |
| 19 | 分段选择器（搜索种类 / Plugins 双签） | 胶囊切换 | 胶囊切换组件；左右键移动胶囊（280ms 弹簧等价过渡） |
| 20 | 每日推荐卡片 | 首页特色卡片 | 大卡片；焦点时扫光/上浮简化版 |
| 21 | 播放条（84 高，底部悬浮） | 常驻播放控制 | 底部固定条；三区布局（信息/控制/音量），焦点可进入 |
| 22 | 迷你封面 48 + 悬停遮罩 | 当前歌曲封面，点击开 NP | Image 48；焦点时显示上箭头遮罩 |
| 23 | 播放/暂停 morph 图标（340ms 弹簧） | 播放暂停切换 | 两图标交叉缩放淡入（CSS transition/动画 340ms） |
| 24 | 上一曲/下一曲/随机/循环按钮组 | 传输控制 | 按钮组；随机/循环开启态用强调色；L1/R1 可映射上一曲/下一曲 |
| 25 | 进度条 scrubber（4→6px、旋钮 12、烟雾彗星） | 进度显示与 seek | 自定义进度条组件；左右键 ±5s、L2/R2 ±10s（或长按快进）；**烟雾效果默认关闭**（性能，见 §4） |
| 26 | 时间码（10.5 tnum） | 当前/总时长 | 等宽数字 Text；每秒更新（非每帧） |
| 27 | 音量按钮 + 弹出竖滑条 | 音量调节 | 音量按钮打开横向滑条弹窗；上下键调音量；静音切换 |
| 28 | 歌词/队列快捷钮（播放条右） | 快捷打开 NP 对应窗格 | 按钮；打开 NP 并切到 Lyrics/Queue 窗格 |
| 29 | Now Playing 层（默认底部滑入 340ms 弹簧） | 全屏正在播放 | 全屏覆盖层；入场 translateY 滑入 340ms；○键/下拉手势关闭 |
| 30 | NP 下拉关闭（>20% 高或 >24px 且 >700px/s） | 手势关闭 | 手柄 ○键关闭；触屏/指针拖拽不实现 |
| 31 | NP 背景（封面主色渐变 + 模糊封面 10% + 底部加深） | 氛围背景 | 封面主色算渐变（JS 取色或插件返回 tint）；模糊封面用 CSS blur 低分辨率图；切歌 700ms 交叉淡入 |
| 32 | Fog 雾效 shader（实验，30fps） | 动态氛围背景 | **v1 不实现**，用静态渐变代替（见 §4） |
| 33 | NP 大封面（呼吸 0.88、倾斜 ±7°、glare shader） | 视觉焦点 | Image；暂停时缩放到 0.88；倾斜/光泽**简化或省略**（无指针） |
| 34 | 封面拖拽/甩动切歌（40% 宽阈值） | 手势切歌 | 左右键切歌（L1/R1 或方向键）；拖拽不实现 |
| 35 | 黑胶/磁带复古播放器（33⅓ 转、唱臂/卷轴） | 可选播放器外观 | 简化版：CSS 旋转黑胶（30fps 按播放位置推导角度）或留待 v2；磁带暂缓 |
| 36 | 歌词窗格（30/800，当前行 1.0、其余 0.28，点击 seek） | 滚动歌词 | 歌词列表；当前行高亮放大；自动滚动到 1/3 高度（平滑滚动约 800ms）；×键 seek 到焦点行 |
| 37 | 逐字歌词（KRC words，25fps 亮起） | 逐字跟唱 | 词级 span，按播放位置着色；每 40ms 更新一次 |
| 38 | 舞台 Stage（Flow/Steps/Tilt，弹簧刚度 200/阻尼 20） | 歌词视觉秀 | **v1 只做 Flow 简化版**（词淡入+缩放），Steps/Tilt 留待 v2（见 §4） |
| 39 | 队列窗格（Up Next，58 高行） | 查看/切换队列 | 列表；当前曲高亮；×切歌；打开时滚动到当前曲 |
| 40 | 封面墙 Wall（可拖动，800ms 弹簧） | 队列封面浏览 | 横向封面网格；左右键滚动；拖拽不实现 |
| 41 | 评论窗格（列表+输入框） | 看/发评论 | 列表 + 文本输入（屏上键盘）；发表后追加 |
| 42 | About / Captions 窗格（播客） | 节目介绍/字幕 | 详情文本页；字幕（设备端 ASR）**v1 不做**，仅显示插件给的文本 |
| 43 | NP 标签页（Lyrics/Stage/Up Next/Wall/Comments） | 窗格切换 | 顶部标签行；L1/R1 或左右键切换 |
| 44 | Lossless 音质徽章 | 标识无损流 | 金色徽章 Text（`#f5d58a`） |
| 45 | 电台 chip（可退出电台） | 标识电台模式 | chip 组件；×退出电台 |
| 46 | Plugins 页（Installed/Community 双签） | 插件管理 | 列表页；双签切换；卡片列表 |
| 47 | 插件卡片（tile/开关/权限/设置控件） | 插件启停与配置 | 卡片组件；开关、权限行、设置控件按 §2.5 实现 |
| 48 | 设置控件（text/password/boolean/select） | 插件设置输入 | 文本输入 / 密码输入 / 开关 / 下拉；保存语义同 §2.5 |
| 49 | 安装确认对话框（权限清单） | 安装前确认 | 确认弹窗；列出网络域名与程序警告；×确认/○取消 |
| 50 | 扫码登录对话框（QR + 文案） | 插件登录 | 二维码图片展示（电视端）+ 提示文案；登录态持久化见 §5 |
| 51 | Toast | 一次性提示 | Toast 组件（短暂显示后消失） |
| 52 | 搜索联想下拉 | 输入联想 | 下拉列表；上下键选择、×确认搜索 |
| 53 | 歌曲菜单（右键/⋯，加歌单/喜欢/分享等） | 歌曲操作 | 上下文菜单；△或 □键打开 |
| 54 | 歌单编辑（拖动排序/改名/删除） | 管理自有歌单 | 上下移动按钮代替拖动（△+方向键或专用移序模式） |
| 55 | 播客节目页（分集列表） | 播客浏览与播放 | 详情页 + 分集列表（复用曲目行） |
| 56 | 电台页（≤4 切换卡 / >4 网格） | 电台浏览 | ≤4 用切换器、>4 用卡片网格 |

---

## 4. 移植注意点（PS5 上不能直接照搬的）

### 4.1 输入：手柄导航（最大重构点之一）

- **无鼠标、无触屏**：mygo 的核心交互是悬停（`Hovered()`）+ 点击 + 拖拽。以下在 PS5 上**全部失效**，必须改：
  - 悬停才出现的操作：卡片右下角播放钮、曲目行爱心/播放三角、NP 关闭 chevron 与标签页（指针进入才淡入）、顶部滚动边缘（指针悬停唤起）→ 一律改为**焦点态**出现/高亮，焦点必须始终可见（描边/底色/缩放三者至少其一）。
  - 拖拽：NP 下拉关闭、封面甩动切歌、进度条拖动、歌单拖动排序、封面墙拖动、音量滑条拖动 → 改为按键操作（§3 对照表各行已写映射）。
  - 右键菜单 → △/□键打开上下文菜单；鼠标侧键前进/后退 → ○键后退 + 专用前进键。
- **焦点模型需新建**：mygo 没有焦点导航概念（除少量 `FocusRing` 与文本框聚焦）。PS5 版需从零设计焦点移动规则：侧栏↔内容区↔播放条三个焦点域、域间切换键、网格内方向移动、焦点记忆（返回后回到原位置）。建议先定键位表（×确认/○返回/△菜单/□切换/ L1/R1 翻页或切歌 / R2/L2 快进快退），再逐屏实现。
- **文本输入**：搜索框、评论框、歌单改名、插件设置文本框均需屏上键盘；密码框须掩码；联想下拉须支持手柄选择。

### 4.2 显示：电视 1080p/4K、安全区、字体渲染

- **分辨率与缩放**：mygo 以 DIP（与设备无关像素）布局，窗口 1180×780。PS5 输出 1080p/4K 全屏：需定 DIP→像素缩放（建议按 1080p 为基准，字号/间距整体放大，4K 同比缩放）；侧栏 232、播放条 84 等常量不能照搬像素值，要按比例换算。
- **观看距离**：电视观看距离远，mygo 的小字（10.5 时间码、11–12 副文案、12.5 艺人名）在电视上不可读。建议正文下限 14–16（1080p 下），歌词行 30 需再放大或允许用户调；行高与对比度（`muted` 56–62% 透明度）在电视上偏淡，需提高。
- **安全区（overscan）**：电视可能裁切边缘 3–5%。播放条、侧栏、NP 顶栏/底栏、Toast、弹窗**不得贴边**，四周留安全边距（建议 5% 或至少 48px@1080p）；全屏 NP 背景可铺满，但文字与控件须在安全区内。
- **字体渲染**：mygo 用系统字体（未指定字体族）；PS5 系统字体对中文/日文的覆盖与字重（700/800 大标题、歌词 800）须实测；`letterSpacing` 负值（-0.6/-0.8）与 `tnum` 等宽数字特性在 PS5 字体栈上**未确认**，需逐项验证；KRC 逐字歌词含 CJK 时的断词/字距要单独测。歌词翻译（17/600）与原文的混排需保留。
- **色彩**：深色 `#141416` 背与 NP `#0b0b0d` 在电视上易糊成一片；强调色 Oklch 红在电视色域下需实测；焦点态不能只靠颜色区分（要加形状/描边）。

### 4.3 动效与性能：大量效果需降级或砍掉

- **着色器无等价物**：封面 glare shader、Fog FBM 雾 shader、烟雾彗星（36 缕/30fps）、均衡器 bars（每帧重绘）都是 MyGo 原生 `Painter` + shader 能力。ps5-react（Web 技术栈）中：glare/Fog/烟雾**建议 v1 砍掉**，用静态渐变 + CSS 动画代替；均衡器用 CSS/JS 动画近似（播放时循环即可，不必接真实频谱——除非音频管线能提供频谱数据，**未确认**）。
- **弹簧参数可复用数值**：§1.4 的时长/Bounce 值（340ms NP、280ms 胶囊、550ms 喜欢 pop 等）是与时间无关的缓动参数，可直接映射为 CSS transition/animation 或 JS 弹簧的近似目标值；但 MyGo 弹簧（`SpringOptions{Duration, Bounce}`）与 CSS `cubic-bezier`/Web Animations 的曲线**不等价**，需逐项调参比对，不可声称“一致”。
- **逐词舞台是性能重灾区**：Stage 每词弹簧入场 + 发光 + 火花 + 每帧重建（`stageNextFrame` 按词状态决定重绘频率），在 PS5 上全量复刻风险高。**v1 只做 Flow 简化版**（词淡入+缩放、无火花），Steps/Tilt 留待 v2 且须先做帧率实测。
- **帧预算**：mygo 刻意控制重绘（进度条按像素推进才重绘、歌词按行切换才重绘、背景离屏缓存）。PS5 版同样要避免每帧全树重渲染：进度/时间码用节流更新（1s 或 100ms），歌词只在行切换时更新，背景切歌时交叉淡入。
- **减动效**：mygo 有系统 `ReduceMotion` 分支（淡入代替滑入/生长、封面不倾斜、黑胶停转、歌词直接跳变）。PS5 版应保留等价开关（设置项），默认开启动画但提供关闭入口。

### 4.4 播放器与平台能力

- **音频输出**：mygo 用 `mygo/audio`（`internal/player/player.go`）直接解码播放；PS5 版按 `PROGRESS.md` 阶段 4 约定：前台播放用 `<Video>` 或 `sceAudioOut`，后台按 skill 结论（不碰 AUDIOTAG、不试伪装 ucred；如需后台先做最小可行方案并明确标注限制）。**后台播放能力是未确认项**，不要在 v1 承诺“切出应用继续播”。
- **格式**：`stream` 返回的 `mp3/flac/ogg/wav/m4a/aac` 在 PS5 解码器上的支持度**未确认**（kugou-lite 实际返回 mp3/flac 为主，见 §5；`ogg` 在 PS5 上尤其要验证）。音质降级链（`lossless → high → standard`）要保留。
- **缓存**：mygo 默认 2GB 磁盘缓存 + 下一首预载；PS5 存储路径与配额**未确认**，先按应用私有目录实现并设上限，超限时清理旧缓存。
- **媒体键/系统集成**：mygo 的媒体键、系统 Now Playing、托盘、刘海屏播放器在 PS5 上**没有对应物**，全部砍掉；PS5 手柄媒体键（如有）映射到播放/暂停/上下曲即可。
- **网络**：插件 `fetch` 的域名白名单须在 PS5 沙箱内实现；PS5 网络权限与证书、代理行为**未确认**。酷狗接口为 https 直连，无代理需求（kugou-lite 注释称无须另跑服务）。

### 4.5 插件加载器：缺的是沙箱，不是 JS 引擎（2026-12-04 勘误）

> **勘误（2026-12-04，用户指出并核实 ps5-react README 原文）：** 本节原称“PS5 上没有 JS 引擎、须另选引擎，BigInt 是选型否决项”，不准确。ps5-react 的 React 跑在 QuickJS-ng 0.15.0 里（README 原话 "React runs inside QuickJS through Embedded React"，`dependencies.lock.json` 钉住 revision `433941b99fb3c5e7f98b7ebd78727972bcf467ee`），PS5 上有 JS 引擎。缺的是隔离的插件执行环境。下面两条按勘误后重写，原表述作废。

- **没有现成的插件沙箱**：mygo 用 moejs（Go 绑定的 JS 引擎）跑插件；PS5 上没有 Go/moejs，但 ps5-react 自带 QuickJS-ng 0.15.0 跑应用自身的 React UI。加载器要在 QuickJS 之上搭一个沙箱：独立 JS 上下文（与 React 上下文隔离，插件卡死不拖垮 UI）、ES 模块加载（`export function` 收集）、`fetch` 白名单、`host` 对象、JSON 参数双向编解码、错误码映射、30s 调用超时、256MB 内存上限、卡死重启。
- **BigInt：QuickJS 原生支持，需在构建后验证，不再当否决项**：kugou-lite 在纯 JS 里手写 AES/RSA（`modpow` 用 `BigInt`，`rsaPkcs1`/`rsaRaw`），并用 `TextEncoder`/`TextDecoder`、`atob`/`btoa`、`Uint8Array`。QuickJS 本身支持 BigInt（ES2020），“引擎不支持 BigInt 则设备注册与加密全失效”这一否决判断不成立；但以实际构建的 QuickJS-ng 0.15.0 为准验证（构建后跑一段 BigInt 冒烟测试），先按“QuickJS 可用、需验证 BigInt”推进。本地旧插件 kugou-concept 当年因“插件环境无 RSA/BigInt”而放弃 `recent`/`followArtist`，kugou-lite 证明纯 JS + BigInt 是走得通的，前提是宿主提供 BigInt——QuickJS 提供，待验证。
- **登录流程**：扫码登录的 QR 要在电视上展示（见 §5）；登录态持久化路径见 §5（凭证目录已定，**绝不写入报告正文**）。
- **插件 UI 能力**：插件只能通过 `Browse`/`navigation`/`settings` 表达界面，不能自绘 UI；PS5 版照此实现即可，不必给插件 DOM 能力。
- **MV 扩展**：`trackMVs`/`mvStream` 为 kugou-lite README 声明的**可选**宿主扩展（mygo 官方导出表与 demo-plugin 均无），PS5 v1 可不实现；若实现，`mvStream` 返回 `{url, type: "mp4"}`，走视频播放路径。

---

## 5. 插件兼容清单：验证目标 kugou-lite v1.6.0（以它为准）

> 出处：`~/workspace/work/kugou/mygo-music-kugou-lite/plugin.json`、`README.md`、`index.js`（全文 2538 行，已通读；仅静态文本分析，未执行其代码）。

### 5.1 manifest（与 mygo 要求的对照）

- `id: "kugou-lite"`、`name: "Kugou Concept"`、`version: "1.6.0"`、`minAppVersion: "0.1.20"`、`main: "index.js"`、`playback: "stream"`；无 `icon` 字段（Plugins 页将显示 GitHub owner 头像或 monogram）；无 `requestHeaders`。
- `permissions.network`（9 个域名）：`gateway.kugou.com`、`openapi.kugou.com`、`login-user.kugou.com`、`lyrics.kugou.com`、`krcs.kugou.com`、`kugouvip.kugou.com`、`userservice.kugou.com`、`mcloudservice.kugou.com`、`listenservice.kugou.com`。无 `process` 权限（不用 `host.spawn`）。
  - 实际 `fetch` 的 base（通读 `index.js` 统计）：`gateway.kugou.com`（默认）、`login-user.kugou.com`（扫码）、`lyrics.kugou.com`（歌词）、`userservice.kugou.com`（设备注册）、`mcloudservice.kugou.com`（云盘）、`openapi.kugou.com`（部分接口用 `base` 直指 openapi）、`listenservice.kugou.com`（听歌排行）。`kugouvip.kugou.com`（VIP 查询/领取）亦有调用。**`krcs.kugou.com` 在通读的代码中未见实际调用**，列为未确认（可能为备用 KRC 域名或历史遗留）。其余域名多通过 `x-router` 请求头路由（如 `complexsearch.kugou.com`、`cloudlist.service.kugou.com` 等），不产生新的 `fetch` host。
- `settings`（2 项，均为 `select` 类型——须实现 §2.5 的 select 控件）：
  - `platform`（Protocol）：`""` = 酷狗概念版（默认，每日免费 VIP）/ `"standard"` = 酷狗音乐（用酷狗音乐 App 的 VIP）；两种协议 appid/版本/盐/RSA 密钥不同，**切换后需重新登录**（各协议的 token/device/caches 分开存，仅 `guid`/`mid` 共享）。
  - `autoVip`（Daily free VIP）：`""` = 开（默认）/ `"0"` = 关；登录后每天领一次概念版免费 VIP 并尝试升级。
- `navigation`（9 项）：home（builtin）/ Daily picks（`daily`，calendar）/ Discover（`discover`，note）/ Charts（`charts`，chart）/ Audiobooks（`audiobooks`，podcast）/ Private FM（builtin `stations`）/ liked（builtin）/ Recently played（`recent`，star）/ Music cloud（`cloud`，playlist）。

### 5.2 kugou-lite 实际导出的 API（通读 `index.js` 统计：33 个）

| 类别 | 导出（33 个） |
|---|---|
| 账号（3） | `signIn`、`signOut`、`account`（返回 `{id, name, imageUrl, page: "me"}`） |
| 目录/浏览（4） | `home`、`browse`（`daily`/`new`/`fm`/`recent`/`cloud`/`charts`/`rank:*`/`me`/`discover`/`square`/`plTag:*`/`newAlbums`/`theme:*`/`scene:*`/`singers:*`/`ai`/`similar:*`/`hot`/`q:*`/`listen`/`bought`/`audiobooks`/`books:*`/`following`/`vip`/`artistAlbums:*` 等子页）、`recent`、`played`（上报播放历史，与 App 同步） |
| 搜索（2） | `search`（tracks/albums/artists/playlists；`shows` 由内部 `searchShows` 实现，走长音频搜索）、`suggest` |
| 收藏/歌单（12） | `liked`（整单一次读全后按 100 条分页）、`isLiked`（基于本地 `likedIndex` 哈希集合比对）、`like`、`playlists`、`playlist`（自有 `u<listid>` / 公开 `global_collection_id` 双形态）、`createPlaylist`、`renamePlaylist`、`deletePlaylist`、`addToPlaylist`、`removeFromPlaylist`、`movePlaylistTrack`（整单重排 sort 后提交）、`savePlaylist` |
| 专辑/歌手（3） | `album`、`artist`（`name:` 前缀 id 时先搜索解析）、`followArtist` |
| 播客/有声书（1） | `show`（有声书按专辑形态，`showId` 挂在分集 Track 上；无 `shows` 导出——侧栏 Audiobooks 走 `browse` 页） |
| 电台（2） | `stations`（Private FM / Niche FM 两档）、`stationNext` |
| 评论（2） | `comments`、`postComment`（无 `likeComment` 导出） |
| 歌词（1） | `lyrics`（优先 KRC 逐字 `lines`，无 KRC 时退回 LRC；KRC 用内置 tiny-inflate 解压） |
| 播放（1） | `stream`（见 §5.3） |
| MV 扩展（2，非官方表） | `trackMVs({ids})`（歌曲 id → MV id 映射，仅已发布正式 H.264 MV）、`mvStream({id})`（返回 `{url, type: "mp4"}`，地址可能过期、播放时再取） |

**未导出的标准导出（15 个）**：`setSetting`、`likeEpisode`、`saveAlbum`、`savedAlbums`、`shows`、`subscribeShow`、`likeComment`、全部 8 个 `remote*`。加载器须按“未导出即无此能力”处理（如：无 `savedAlbums` 则 Saved Albums 入口不显示；无 `likeEpisode` 则分集不显示爱心；无 `remote*` 则 `playback: "stream"` 不受影响）。

### 5.3 kugou-lite 用到的宿主 `host` / 全局 API（加载器必须兼容的清单）

| API | 用途（在 `index.js` 中的实际用法） |
|---|---|
| `host.setting("platform")` / `host.setting("autoVip")` | 读两个 select 设置；`platform` 决定协议（lite/standard） |
| `host.storage.get/set/remove` | 存 `guid`/`mid`/`dfid`/`auth{token,userid}`/`account`/`myLists`/`likedIndex`/`rights`/`vipDay`/`vipNote`/`listCovers`/`fileids` 等；key 按协议加 `std:` 前缀隔离（`guid`/`mid` 共享） |
| `host.crypto.md5(text)` | 全部签名（androidSign/webSign、key 计算、设备 mid = `md5(guid)` 转十进制 BigInt） |
| `host.t(text)` | 全部用户可见文案的翻译入口（`const t = (s) => host.t(s)`） |
| `host.signInPrompt({qr, text})` | 扫码登录：首次给二维码 URL，扫码待确认时更新文案（`Scanned. Confirm on your phone`） |
| `console.log` | 设备注册失败等日志 |
| 全局 `fetch` | 全部网络请求（GET/POST、自定义头 `x-router`/`kg-tid`/`kg-rc` 等、读 `arrayBuffer` 解密设备注册响应） |
| `BigInt` | RSA 模幂（`modpow`）、`mid` 计算；**加载器 JS 引擎必须支持** |
| `TextEncoder` / `TextDecoder` | AES 加解密、KRC 解码、base64 编解码辅助 |
| `atob` / `btoa` | base64（KRC 内容、AES body） |
| `Uint8Array` / `setTimeout` / `Promise` | 手写 AES-128/256-CBC、RSA-PKCS1-v1_5、重试与轮询（扫码每 2s 轮询，最长 4 分钟；mygo 侧 `signIn` 超时为 5 分钟） |
| `URL` / `encodeURIComponent` / `JSON` | 标准库 |
| **未使用** | `host.spawn`、`host.webSignIn`、`host.waitForRedirect`、`host.openURL`、`host.removeDataDir`、`host.crypto.aesEcbEncrypt`、`host.dir`/`host.dataDir`、`host.platform`/`host.arch`、`host.language()`（语言通过 `host.t` 间接使用；`language()` 本身未见调用） |

### 5.4 kugou-lite 播放与数据要点（加载器/播放器须满足）

- **设备注册**：首次使用向酷狗注册设备（AES-128-CBC 加密 body + RSA 加密密钥，`userservice.kugou.com/risk/v3/r_register_dev`），取 `dfid`；失败重试 3 次（间隔 600ms）；`20028` 时删除 `dfid` 重新注册并重发一次。
- **签名**：android 签 `MD5(盐 + 排序 key=value 串 + 请求体 + 盐)`；web 签同理（盐不同）；概念版 appid 3116 / clientVer 11440，标准版 appid 1005 / clientVer 20489。
- **音质降级链**：`standard → [128]`；`high → [320, 128]`；`lossless → [high(Hi-Res 24bit FLAC), flac, 320, 128]`；`stream` 返回 `type` 仅限 `mp3`/`flac`/`ogg`（其他扩展名直接跳过）；`quality` 字段由插件按扩展名/码率回填（flac → `lossless`，≥300kbps → `high`，否则 `standard`）。
- **不可播标记**：插件用版权接口（`get_res_privilege/lite`，200 首/批、6 并发、缓存 30 分钟）判定每首歌，`Track.unavailable = true`；PS5 版须渲染灰色不可播行（点击无效、42% 透明，同 §1.3）。
- **歌词**：KRC（`[start,duration]` 行 + `<offset,duration>词`，含翻译 language 块）→ `lines[{start, end, text, translation?, words?[{start, end, text}]}]`；无 KRC 时 LRC。PS5 歌词窗格须同时支持两种形态。
- **云盘歌**：track id 后缀 `_c`，走 `cloudStream`（`musicclound` 桶），返回 mp3/flac；加载器/播放器须把 `_c` 当作同一 id 体系的一部分（不要当成非法 id 截断）。
- **Track id 形态**：`HASH_MIX_ALBUM`（hash 大写 + mixsongid + album id，下划线连接）；歌手 id 可能为 `name:<名字>`（需搜索解析）。加载器透传 id 字符串即可，不要解析或改写。
- **错误码**：插件抛 `signIn`（登录过期/未登录）、`unsupported`（不支持的页/操作）、`unavailable`（无歌词/播不了/无 MV）、以及**非官方码 `not_found`**（`deletePlaylist`/`renamePlaylist` 找不到歌单时）；加载器对未知 `code` 应按普通错误显示其 message，不得崩溃。
- **VIP**：概念版每日免费 VIP 领取（`kugouvip.kugou.com` + `youth/v1/recharge/receive_vip_listen_song`），登录后每天一次；`home()` 会先调 `claimVip` 并把结果放在副标题。

### 5.5 登录流程记录（用户已批准，供后续阶段用）

- 插件需要登录时，登录二维码发给总协调转给用户扫码；用户用酷狗音乐或酷狗概念版 App 扫码，手机上确认后插件轮询到 `status=4` 即登录成功。
- 登录成功后登录态持久化保存在 `~/workspace/work/ps5-mygo/credentials/`（700 目录、600 文件），已在项目 `.gitignore` 中排除。**凭证值绝不写进聊天和报告正文**（本文件亦不含任何凭证值）。
- kugou-lite 的登录为扫码链：`login-user.kugou.com/v2/qrcode` 取 key → `host.signInPrompt({qr, text})` 展示二维码 URL → 每 2s 轮询 `/v2/get_userinfo_qrcode`（status 0 过期 / 1 等扫码 / 2 待确认 / 4 成功）→ 成功后保存 token/userid 并尝试领取当日免费 VIP。切换 `platform` 设置后需重新登录（两协议登录态隔离）。

---

## 附录 A：未确认清单（研究中明确无结论的项，勿当作事实使用）

1. `ui.Snappy` 的具体数值（MyGo 框架常量，不在本仓库内）。
2. `wallSwayHalf` 的数值（`ui_wall.go` 引用，未逐行复核新树该文件）。
3. 滚轮调音量的固定步长数值（`5a5906e` 改动，新树 `ui_player.go` 未逐行复核）。
4. 具体字体族与 PS5 字体栈的中文/日文回退、字重渲染、`tnum` 支持情况。
5. ps5-react 的具体组件、手柄导航 API、`<Video>` 音频能力、后台播放能力、存储路径与配额、JS 引擎选型。
6. `stream` 各 `type`（尤其 `ogg`/`m4a`/`aac`）在 PS5 解码器上的支持度；频谱数据是否可从 PS5 音频管线取得。
7. `krcs.kugou.com` 在 kugou-lite 中的实际用途（manifest 有、通读代码未见调用）。
8. `mygo-plugin-v2-test.md`、`mygo-plugin-explore.md` 的逐行复核（本次以 v1/login-test 与 `index.js` 现状为准）。
9. 旧树已读但新树有改动的少量文件（`ui_player.go`、`ui_pages.go`、`ui_wall.go`、`ui_stage.go`、`internal/player/stream.go` 等）的逐行差异——本报告以新树实际读到的文件与 README/CHANGELOG 交叉核对，细节参数以引用的代码行为准。

## 附录 B：主要出处文件索引

- 界面：`internal/app/app.go`、`ui_main.go`、`ui_pages.go`、`ui_kit.go`、`ui_player.go`、`ui_nowplaying.go`、`ui_cover.go`、`ui_wall.go`、`ui_stage.go`、`ui_stage_styles.go`、`ui_search.go`、`ui_suggest.go`、`ui_browse.go`、`ui_album.go`、`ui_artist.go`、`ui_radio.go`、`ui_daily.go`、`ui_like.go`、`ui_comments.go`、`ui_quiet.go`、`ui_plugins.go`、`ui_settings.go`、`ui_source_settings.go`、`ui_retro.go`、`ui_account.go`、`ui_playlistedit.go`、`backdrop.go`、`settings.go`、`icons.go`。
- 播放器：`internal/player/player.go`、`fade.go`、`stream.go`、`cache.go`、`ahead.go`、`remote.go`、`download.go`。
- 插件：`internal/plugin/plugin.go`、`host.go`、`install.go`、`source.go`、`community.go`、`headers.go`；`internal/music/music.go`、`fetch.go`；`README.md`（Plugins 章节）；`examples/demo-plugin/`（`plugin.json`、`index.js`）。
- 验证目标插件：`~/workspace/work/kugou/mygo-music-kugou-lite/plugin.json`、`README.md`、`index.js`；对照参考：`~/workspace/work/kugou/mygo-plugin-kugou-concept/`；测试记录：`~/workspace/work/kugou/mygo-plugin-v1-test.md`、`mygo-plugin-login-test.md`；逆向结论：`~/workspace/work/kugou/kugou-api-reverse.md`。
