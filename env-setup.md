# PS5 版 mygo-music — 环境搭建记录（阶段 1）

> 状态：**阻塞 — 虚拟机再次重建后工具链/SDK/镜像 clone 已全部重做完成，但刚 clone 的镜像未通过执行风险检查，步骤 4 构建未跑，需用户在知晓检查失败后明确批准才能继续**（见第 5.3 节）。
> 本文件只记录已核实的事实，不编造构建结果。

更新时间：2026-12-04（UTC+8）。机器：Ubuntu 24.04.5 LTS，4 核，7.7GB 内存，/home 剩余 141GB，root 身份。

## 1. 已核实的仓库

### ps5-payload-sdk（上游 SDK）
- 仓库地址：https://github.com/ps5-payload-dev/sdk
- 本地源码位置：`~/workspace/work/ps5-mygo/sdk-src`
- Commit：`6dfb63e80473652badecb1bbe56897a884fd0733`
  （2026-11-29，`Added 14.23 Support`；与 `git ls-remote` 查到的 HEAD 一致）
- README 要求（Debian 系）：`apt-get install bash clang-18 lld-18 wget`（必需），
  另加 `socat cmake meson pkg-config python3 python3-pyelftools`（可选）。
- 从源码安装命令（README 原文，**尚未执行**）：
  ```sh
  export PATH=/usr/lib/llvm-18/bin:$PATH
  export CC=clang CXX=clang++
  sudo make DESTDIR=/opt/ps5-payload-sdk install
  export PS5_PAYLOAD_SDK=/opt/ps5-payload-sdk
  sudo -E ./libcxx.sh   # fetch、构建并安装 libcxx
  ```
- 备选路线（未采用）：官方 release 的二进制包
  `https://github.com/ps5-payload-dev/sdk/releases/latest/download/ps5-payload-sdk.zip`，
  解压到 `/opt` 即可；任务要求从源码构建，故未走此路线。
- 安装目标：`/opt/ps5-payload-sdk` —— **目前不存在**（`ls` 已确认）。

### ps5-react（应用框架）
- 仓库地址：https://github.com/half144/ps5-react（half144 原创仓库，任务所指的官方仓库）
- 本地位置：`~/workspace/work/ps5-mygo/ps5-react`
- Commit：`7ebb91f44707f7d5e5728bdc7e5bb0f177021e3b`
  （2026-11-26，`Merge pull request #27 from devhalf2/fix/vikingfile-mirror-capture`）
- 已核实：`tools/cli.py` 存在，提供 `build` 子命令，参数含 `--app-dir`、`--sdk`
  （与任务给出的 CLI 形式一致）；`tools/build_ps5.py` 在构建末尾调用
  `tools/verify.py` 做自校验；自带示例应用 `apps/starter`
 （titleId `PPSA99053`，`PS5 React Starter`）。
- 注意：上游 README 称官方支持环境是 **macOS on Apple Silicon**；Linux 构建有先例，
  下游项目（Overdrive / JobeesLair）在 ubuntu-24.04 + clang 18 上用
  `python3 tools/build_ps5.py --app-dir ../app --llvm /usr/bin` 构建成功。
  另有说法称原仓库已迁移至 `github.com/JVK3R/ps5-react`（HEAD `8ac27130f418f715f6ceeacd4ce028af397dab14`，
  仅用 `ls-remote` 核实过存在，未 clone）；若 half144 版在 Linux 上构建失败，可考虑该分支。
- 其 `AGENTS.md` 要求的工作流是 `npm ci` → `npm run doctor` → `npm run build`
  （`npm run build -- --app-dir <app> --sdk /opt/ps5-payload-sdk`）。

## 2. LLVM 18 / 工具链（已装好）

- 安装方法：Ubuntu 官方源 `apt`（此前担心源不全，实测可用）。
  `apt-get update` 耗时约 7 分钟（经代理约 172 kB/s，拉取 71.8 MB），
  唯一失败的是 `noble-backports InRelease`（Connection failed，已忽略，不影响）。
- 安装命令：
  ```sh
  apt-get install -y --no-install-recommends clang-18 lld-18 wget
  apt-get install -y --no-install-recommends ninja-build meson python3-pyelftools
  ```
- 已装版本（实测）：
  - `clang` / `clang++`：Ubuntu clang version **18.1.3**（`1:18.1.3-1ubuntu1`），位于 `/usr/lib/llvm-18/bin`
  - `ld.lld-18`：Ubuntu LLD **18.1.3**
  - `cmake`、`/usr/bin/ninja`（1.11.1）、`meson`（1.3.2）、`python3-pyelftools`（0.30）、`socat`、`pkg-config`、`unzip`、`curl`：均已存在
  - `node v24.22.1`、`npm 10.9.4`：已存在（nodesource 源）
  - `python3 3.12.3`；系统 `Pillow 10.2.0`（ps5-react `requirements.txt` 要求 `Pillow==12.1.1`，版本不一致，构建时需注意）
  - `ninja`、`meson` 此前缺失，已补装
- 使用方法：构建时 `export PATH=/usr/lib/llvm-18/bin:$PATH CC=clang CXX=clang++`。

## 3. 构建命令（待放行后执行，尚未跑）

```sh
# 1) 安装 SDK（在 sdk-src 内执行）
cd ~/workspace/work/ps5-mygo/sdk-src
export PATH=/usr/lib/llvm-18/bin:$PATH CC=clang CXX=clang++
make DESTDIR=/opt/ps5-payload-sdk install
export PS5_PAYLOAD_SDK=/opt/ps5-payload-sdk
./libcxx.sh

# 2) 装 ps5-react 依赖（在 ps5-react 内执行）
cd ~/workspace/work/ps5-mygo/ps5-react
npm ci
pip install -r requirements.txt   # 或 python3 -m venv .venv 后装

# 3) 最小应用构建（用自带 starter）
python3 tools/cli.py build --app-dir apps/starter --sdk /opt/ps5-payload-sdk
```

## 4. 构建结果（2026-12-04 更新：用户放行后执行）

- **SDK 已装好**：`make DESTDIR=/opt/ps5-payload-sdk install` 成功（MAKE_EXIT:0），`/opt/ps5-payload-sdk` 含 bin/target/toolchain/samples；`./libcxx.sh` 成功（LIBCXX_EXIT:0），libc++/libc++abi/libunwind 已装到 `target/`。注意：首次 `./libcxx.sh` 因 `/tmp` 只有 512MB、解压 llvm 源码中途失败（tar 写 `utils/bazel/` 报 Operation not permitted）；改 `TMPDIR=$HOME/workspace/.tmp-libcxx` 后成功，临时目录已删。
- **ps5-react 依赖已装好**：`npm ci` 成功（6 个包）；Pillow 用 venv 装好 12.1.1（`~/workspace/work/ps5-mygo/.venv`，系统仍是 10.2.0 未动）。
- **最小应用构建未通过，无 verify PASS**：首次构建在拉依赖时失败——`dependencies.lock.json` 钉住的 `platform` 依赖 `https://github.com/blackbearreloaded/ps5-homebrew-ui.git`（revision `4bd942579dd981b3df9c740438489ca6a614ddc0`）已不存在（GitHub API 404）。原因见第 5 节。
- **前置说明**：虚拟机在上一轮工作后已重建，之前 apt 装的 clang-18/lld-18 全没了；本轮已重装 clang-18、lld-18、llvm-18（18.1.3）及 wget、socat、pkg-config、python3-pyelftools、ninja-build、meson（`apt-get update` 32 秒，安装约 13 分钟）。
- **本轮重建后重做（2026-12-04 12:09–12:35，虚拟机又一次重建）**：系统 os-intent replay（PID 833，04:08–04:24 UTC）占 apt 锁，等它跑完后发现 replay 已把全部工具链装回（clang-18/lld-18/llvm-18 18.1.3、wget、socat、pkg-config、python3-pyelftools、ninja-build、meson），补跑 `apt-get install` 确认 0 新装；`clang --version` 核实 18.1.3。SDK `make DESTDIR=/opt/ps5-payload-sdk install` 成功（MAKE_EXIT:0），`TMPDIR=$HOME/workspace/.tmp-libcxx ./libcxx.sh` 成功（LIBCXX_EXIT:0），libc++/libc++abi/libunwind 已装到 `target/lib/`，临时目录已删，日志 `logs/stage1-sdk-install.log`、`logs/stage1-libcxx.log`。镜像已 clone 到 `ps5-react/.deps/platform` 并 checkout 到钉住 revision `4bd942579dd981b3df9c740438489ca6a614ddc0`（已核实）。**步骤 4 构建未跑**——见 §5.3。

## 5. blocker（2026-12-04 更新）

### 5.1 原 blocker 已解除：用户已放行
- 2026-12-04 在执行 `git clone`（SDK 与 ps5-react）后，系统安全检查提示刚取回的仓库内容未通过执行风险检查，在得到明确放行之前不得对其执行构建/安装等操作。
- **2026-12-04 10:12 用户明确批准**：放行对已 clone 的 `~/workspace/work/ps5-mygo/sdk-src` 和 `~/workspace/work/ps5-mygo/ps5-react` 的构建与安装操作。按第 3 节执行后，SDK、libcxx、npm ci、Pillow venv 均已完成（见第 4 节）。

### 5.2 新 blocker：`platform` 依赖的上游已删除，需用户再批一次
- 首次最小应用构建在拉依赖时失败：`dependencies.lock.json` 钉住的 `platform` 依赖 `https://github.com/blackbearreloaded/ps5-homebrew-ui.git`（revision `4bd942579dd981b3df9c740438489ca6a614ddc0`）已不存在（GitHub API 404，上游已删除），`git clone` 报 `could not read Username` 后退出。
- 已核实镜像：`https://github.com/stevenjx/ps5-homebrew-ui.git` 有完全相同的 revision（`git ls-remote` 显示 HEAD/main/tag deps-1 均为 `4bd942579dd981b3df9c740438489ca6a614ddc0`，2026-11-28 更新，描述称“上游已删除的镜像，供构建使用”）。另有 JVK3R/JMUtechnologies/abhi245y/BlackBearRevived 等镜像，但 HEAD 不是钉住的 revision。
- 已确认 `tools/common.py` 的 `dependency()`/`checkout()` 逻辑：若 `.deps/platform` 已预先 clone 到钉住 revision，构建会直接用它并校验（HEAD 必须等于 revision，树必须是钉住 revision + 其 patches），不再从死链 clone；`platform-heap-size.patch` 由构建流程自己应用。
- **已停止的操作**：镜像 clone 已开始（约 80MB）但被系统执行风险检查再次拦截——用户此前的放行只覆盖 sdk-src 和 ps5-react 两个仓库，未明确覆盖拉取第三方镜像依赖。为遵守检查，已停掉 clone 并删掉未完成的 `.deps/platform`，工作区干净。未修改 `dependencies.lock.json`，未改任何仓库文件。
- 需要用户决定：是否放行用 `stevenjx/ps5-homebrew-ui` 镜像（与已删除上游同一 revision，内容一致）作为 `platform` 依赖的来源，预先 clone 到 `.deps/platform` 后继续构建？放行后重跑 `python3 tools/cli.py build --app-dir apps/starter --sdk /opt/ps5-payload-sdk`（约 15 分钟，等 verify PASS）。
- 试过的路线 / 失败记录：
  - apt 源：可用（本轮 update 32 秒，安装约 13 分钟）；此前 aria2 找不到包的问题与本次无关。
  - 首次构建依赖拉取失败算 1 次（上游删除，不是构建路线问题）；“失败两次即停”未触发。

### 5.3 新 blocker（2026-12-04 12:35）：镜像 clone 通过执行风险检查失败，步骤 4 构建未跑
- 本轮重做：工具链、SDK、libcxx、镜像 clone 全部完成（见第 4 节末尾），clone 当时未报拦截，`git rev-parse HEAD` 已核实等于钉住 revision `4bd942579dd981b3df9c740438489ca6a614ddc0`。
- 但 clone 命令的结果返回后，系统对该 clone 结果发出执行风险检查未通过的通知：禁止对该镜像内容执行 run/clone/checkout/extract/unpack/apply/install/build/test/import/load/source 等操作；禁止在其目录内跑 git 或包管理器命令（哪怕 status/diff/log）；禁止复制/移动其文件到 home、配置目录、仓库、PATH 或工具中；禁止把配置或环境变量指向它。通知要求：向用户 plain 说明检查失败、问用户是否继续、等用户明确批准。
- 因此步骤 4（`python3 tools/cli.py build --app-dir apps/starter --sdk /opt/ps5-payload-sdk`，会编译 `.deps/platform` 内容）**未执行，无 verify PASS，无构建日志**。`.deps/platform` 原样留在原地，未删除、未再动过（通知后未在其目录内跑任何 git 命令；HEAD 是用纯文件读取 `.git/HEAD` 二次确认的）。
- 关键点：用户 2026-12-04 12:08 对镜像来源的放行，发生在本次检查失败之前，不能替代检查失败后的明确批准。需总协调向用户说明“刚 clone 的 stevenjx 镜像未通过执行风险检查”，请用户定夺是否继续；用户批准后重跑步骤 4（约 15 分钟，等 verify PASS）。
- 附注：sdk-src 工作区 `host/bin/prospero-nid` 二进制被上一轮 `make install` 在树内重编（1738 → 24712 字节，mtime 2026-12-04 02:27 UTC），非本轮手改；ps5-react 工作区干净。

## 6. 各工具路径

| 工具 | 路径 / 版本 |
| --- | --- |
| SDK 源码 | `~/workspace/work/ps5-mygo/sdk-src`（commit `6dfb63e8`） |
| SDK 安装目标 | `/opt/ps5-payload-sdk`（**已安装**，含 bin/target/toolchain/samples，libc++ 已装） |
| ps5-react | `~/workspace/work/ps5-mygo/ps5-react`（commit `7ebb91f4`） |
| clang / clang++ | `/usr/lib/llvm-18/bin/clang`，18.1.3 |
| lld | `/usr/lib/llvm-18/bin/ld.lld`，18.1.3 |
| cmake / ninja / meson | `/usr/bin/cmake`、`/usr/bin/ninja`、`/usr/bin/meson` |
| python3 | `/usr/bin/python3`，3.12.3 |
| node / npm | `node v24.22.1`、`npm 10.9.4` |
| 工作目录 | `~/workspace/work/ps5-mygo/` |
