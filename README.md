# ps5-mygo-music

PS5 port of [mygo-music](https://github.com/egoist/mygo-music): a React-based music player for jailbroken PS5, built on [ps5-react](https://github.com/JVK3R/ps5-react) (v0.2.0) with a QuickJS plugin sandbox and streaming audio via `<Video>`.

Status: the app builds and verifies (`verify PASS`, PPSA99055). UI is complete; the plugin sandbox and audio wiring are implemented and verified on desktop. Real-device verification is still pending (needs a PS5 IP + jailbreak confirmation). See [PROGRESS.md](PROGRESS.md) for the full state.

## Layout

- `apps/mygo/` — the mygo app (titleId PPSA99055): home, search, playlists, Now Playing, plugin pages, QR sign-in dialog, settings
- `apps/audio-lab/` — audio spike/verification app (PPSA99065)
- `patches/` — framework patches against JVK3R ps5-react v0.2.0 (pin `7a3d8d7`), apply with `patches/apply.sh`
  - `01` plugin sandbox framework changes, `02` new sandbox files, `03` plugin bridge ABI v23, `04` sandbox host fixes
- `research/` — UI mapping, sandbox design, framework evaluation, audio references
- `tests/sandbox-smoke/` — desktop sandbox harness + probes (59/59 smoke tests)
- `audio-probe/` — native audio probe
- `PROGRESS.md` — build log, decisions, and what is still missing
- `stage3-plan.md` — the stage 3/4 plan (sandbox + audio)

## What works

- Full mygo UI: sidebar, home, search, playlists, player bar, Now Playing, plugins page, settings, gamepad navigation
- Plugin sandbox: one independent QuickJS runtime + context per plugin, narrow host API allowlist, native ES module loading, binary channel via native `ArrayBuffer`, BigInt/Uint8Array only inside the sandbox, timeout/OOM discard-and-rebuild
- Audio: single 1×1 `<Video>` (FFmpeg 7.1.5), MP3/AAC/Opus/Vorbis/FLAC, crossfade, 256MiB disk cache, PCM never passes through JS
- Kugou Concept plugin verified in the sandbox: 33 exports probed, 19 anonymous + 11 login-required passed, stream returns real audio URLs in all four qualities (mp3 128k/320k, FLAC), login via QR code

## Build (Linux)

```sh
export PATH=/usr/lib/llvm-18/bin:$PATH CC=clang CXX=clang++ PS5_LLVM=/usr/lib/llvm-18/bin
.venv/bin/python tools/build_ps5.py --app-dir apps/mygo --payload-sdk /opt/ps5-payload-sdk --llvm /usr/lib/llvm-18/bin
```

Requires clang/llvm-18, the ps5-payload-sdk, and the JVK3R ps5-react v0.2.0 tree with `patches/apply.sh` applied. See [env-setup.md](env-setup.md) for the full environment setup.

## Notes

- `credentials/` (login state) is git-ignored and never committed.
- Binary assets (Inter font, UI sounds, test audio) are not in this snapshot; add them from a local checkout. The app needs `assets/Inter-Regular.ttf` and `assets/sounds/*.wav` to build.
- The Kugou Concept plugin itself lives at [bitbyte404/mygo-music-kugou-lite](https://github.com/bitbyte404/mygo-music-kugou-lite) and is loaded as a plugin, not vendored here.
