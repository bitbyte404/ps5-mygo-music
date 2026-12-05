# Plugin sandbox patches (Ghost-Stream mode)

Framework tree: `ps5-react-jvk3r`, pinned at **commit `7a3d8d7`** (tag
**v0.2.0**). The framework tree itself stays upstream-pristine;
all sandbox changes live here as patch files. Patches 01–02 add no
`__ps5ReactNative` surface (ABI stays v22); patch 03 adds the
`__ps5ReactNative.plugin` bridge, so ABI is **v23** from patch 03 on.

## Patches

- `01-plugin-sandbox-framework.patch` — modifications to 7 tracked files:
  - `native/shared/network.{cpp,hpp}`: `Request::sandbox_owned` +
    `network::sandbox_snapshot(id, out)`; `Service::poll()` skips
    sandbox-owned jobs.
  - `tools/build_ps5.py`: `native/shared/plugin_sandbox.cpp` added to the
    PS5 source list.
  - `native/desktop/CMakeLists.txt`: `../shared/plugin_sandbox.cpp` added
    to the desktop preview executable.
  - `native/ps5/native_host.cpp`, `native/desktop/host.cpp`: include
    `plugin_sandbox.hpp`; call `plugin_sandbox::pump_all()` right after
    `er_runtime_pump()`.
  - `docs/NATIVE-API.md`: QuickJS bullet scoped to the React runtime
    (typed arrays/BigInt only inside sandbox contexts) + new
    "Plugin sandbox" section.
- `02-plugin-sandbox-new-files.patch` — the two new files:
  - `native/shared/plugin_sandbox.hpp` — public C++ API (`Config`,
    `create`/`destroy`, `exports`/`can`, `compile_check`,
    `call_start`/`call_poll`, `take_sign_in_prompt`, `apply_settings`,
    `fault_disabled`/`reset_faults`, `pump_all`, `eval_for_test`).
  - `native/shared/plugin_sandbox.cpp` — the implementation (~2700 lines):
    per-plugin JSRuntime+JSContext, host API, ES module loader, fetch +
    Response class, shims, timers, timeout/OOM discard + lazy rebuild,
    fault-disable. See `research/sandbox-design.md` §14 for the design.
- `03-plugin-bridge-abi23.patch` — the `__ps5ReactNative.plugin` bridge
  (§14 item 11) + the `Plugins` JS wrapper (ABI v23), 8 files:
  - `native/shared/plugin_api.cpp` (new) — `ps5_react_plugin_api(ctx)`:
    `compileCheck`/`create`/`destroy`/`exports`/`can`/`call`/`poll`/
    `signInPrompt`/`applySettings`/`faultDisabled`/`resetFaults`/
    `uninstall`. Bundled `/app0/plugins/<id>` (read-only) vs installed
    `/download0/plugins/<id>` (installed copy wins); data in
    `/download0/plugin-data/<id>`; JS never sees real paths. Id
    regex, bare-`.js` main, host/params/settings size caps; `uninstall`
    destroys the sandbox and removes the installed dir + data dir.
  - `native/shared/host_api.{hpp,cpp}`: install the `plugin` namespace
    in `ps5_react_install_host_api`; ABI v22→v23.
  - `runtime/js/native.js`, `runtime/js/index.js`: frozen `Plugins`
    export wrapping `host().plugin` (async call/poll, 30 s/5 min
    timeouts, 8 MiB cap, fault-disable).
  - `tools/build_ps5.py`, `native/desktop/CMakeLists.txt`: compile
    `plugin_api.cpp` on both hosts.
  - `docs/NATIVE-API.md`: "Plugins (ABI v23)" table + error-code mapping.
- `04-sandbox-host-fixes.patch` — two host-side bug fixes (no ABI change,
  still v23):
  - `native/shared/plugin_api.cpp`: `string_array()` reads the array's
    `length` property instead of calling `JS_ToIndex` on the array itself
    (QuickJS coerces an array to NaN, which saturates to 0, so
    `allowed_hosts` came out empty and every sandbox fetch was refused).
  - `native/shared/plugin_sandbox.cpp`: pure-JS `Date.parse` (ISO 8601
    only) on the sandbox `Date` shim, which previously had only `now()`.

## Apply

From the project root (`~/workspace/work/ps5-mygo`):

```sh
./patches/apply.sh            # applies all four patches to ps5-react-jvk3r
```

The script refuses to run unless the framework tree is at the pinned
commit (`7a3d8d7`) with a clean working tree (ignoring untracked `.deps/`).
It applies patch 01 then 02 then 03 then 04 with `git apply`, checking
each patch right before applying it (a later patch's context depends on
the earlier ones, so a single upfront `--check` of all four does not
work).

To apply by hand:

```sh
cd ps5-react-jvk3r
git apply ../patches/01-plugin-sandbox-framework.patch
git apply ../patches/02-plugin-sandbox-new-files.patch
git apply ../patches/03-plugin-bridge-abi23.patch
git apply ../patches/04-sandbox-host-fixes.patch
```

## Verify

1. Clean-apply check on a pristine checkout (no changes to the tree).
   Apply in order, checking each patch right before applying it (a
   later patch's context depends on the earlier ones):
   ```sh
   git worktree add /tmp/sandbox-verify 7a3d8d7
   cd /tmp/sandbox-verify
   P=~/workspace/work/ps5-mygo/patches
   git apply --check $P/01-plugin-sandbox-framework.patch && git apply $P/01-plugin-sandbox-framework.patch
   git apply --check $P/02-plugin-sandbox-new-files.patch && git apply $P/02-plugin-sandbox-new-files.patch
   git apply --check $P/03-plugin-bridge-abi23.patch && git apply $P/03-plugin-bridge-abi23.patch
   git apply --check $P/04-sandbox-host-fixes.patch && git apply $P/04-sandbox-host-fixes.patch
   git worktree remove --force /tmp/sandbox-verify
   ```
   (Use a path under `$HOME/workspace` instead of `/tmp` if `/tmp` is
   small; the worktree needs the full framework checkout.)
2. Desktop smoke harness (lives in the project repo, not in this patch
   set): `tests/sandbox-smoke/` — `./tests/sandbox-smoke/run.sh` must
   print 59 PASS / 0 FAIL and exit 0.
3. PS5 build (mygo app, PPSA99055):
   ```sh
   cd ps5-react-jvk3r
   export PATH=/usr/lib/llvm-18/bin:$PATH CC=clang CXX=clang++ PS5_LLVM=/usr/lib/llvm-18/bin
   ~/workspace/work/ps5-mygo/.venv/bin/python tools/build_ps5.py \
     --app-dir ~/workspace/work/ps5-mygo/apps/mygo \
     --payload-sdk /opt/ps5-payload-sdk --llvm /usr/lib/llvm-18/bin
   python3 tools/verify.py PPSA99055   # must PASS
   ```

## Notes

- No `std::filesystem` anywhere in the sandbox: its implementation pulls
  in locale code the payload SDK libc does not provide
  (`_l`/`newlocale`/`utimensat`/`catopen`), which broke the PS5 link.
  `absolute_plugin_dir` uses `getcwd` + the file's own lexical
  normalizer instead (framework `PATH_MAX`/`getcwd` idiom).
- The desktop smoke harness (`tests/sandbox-smoke/`, self-written test
  plugin + fixtures) is project-owned test code in this repo, not part
  of the framework patch set. The verification plugin
  (bitbyte404/mygo-music-kugou-lite) is never executed, built, or
  imported; only read as plain text.
