#!/bin/bash
# §14-12 login retest (round 4): safe subset only.
# - read-only: recent, liked
# - fake-id dry-runs (server rejects, no side effect): rename/delete/addTo/removeFrom/move (u123),
#   like/savePlaylist/followArtist/postComment (fake ids)
# - SKIPPED (real write, needs user per-item approval): createPlaylist
# - stream x3 on real track id (read-only, returns audioUrl)
# Log: logs/kugou-loginreq-probe2.log
set -uo pipefail
ROOT=~/workspace/work/ps5-mygo
PLUGIN=~/workspace/work/kugou/mygo-music-kugou-lite
S="$ROOT/tests/sandbox-smoke/scratch-kugou"
P="$ROOT/tests/sandbox-smoke/probe-kugou"
LOG="$ROOT/logs/kugou-loginreq-probe2.log"
: > "$LOG"
call() { echo "=== $1 $2 ===" | tee -a "$LOG"; "$P" "$PLUGIN" "$1" "$2" 60 "$S" >> "$LOG" 2>&1; }
TRACK="$(python3 -c "import json;print(json.load(open('$S/ids.json'))['track_id'])")"
TRACK2="$(python3 -c "import json;print(json.load(open('$S/ids.json'))['track2_id'])")"
call recent '{}'
call liked '{"offset":0}'
call renamePlaylist '{"id":"u123","name":"x"}'
call deletePlaylist '{"id":"u123"}'
call addToPlaylist '{"id":"u123","trackIds":[]}'
call removeFromPlaylist '{"id":"u123","trackIds":[]}'
call movePlaylistTrack '{"id":"u123","from":0,"to":1}'
call like '{"id":"FAKE_00000000_000000","on":true}'
call savePlaylist '{"id":"u123","on":true}'
call followArtist '{"id":"u123","on":true}'
call postComment '{"trackId":"FAKE_00000000_000000","text":"test"}'
call stream "{\"id\":\"$TRACK\",\"quality\":\"standard\"}"
call stream "{\"id\":\"$TRACK\",\"quality\":\"high\"}"
call stream "{\"id\":\"$TRACK\",\"quality\":\"lossless\"}"
call stream "{\"id\":\"$TRACK2\",\"quality\":\"high\"}"
echo "=== stage loginreq-round4 done ===" | tee -a "$LOG"
