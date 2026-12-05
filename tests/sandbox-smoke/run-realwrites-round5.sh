#!/bin/bash
# §14-12 real writes (round 5): the 5 write exports, user-approved 2026-12-05.
# Each write is followed immediately by a read-back verification.
# Log: logs/kugou-realwrites.log (appended; baseline already in it)
set -uo pipefail
ROOT=~/workspace/work/ps5-mygo
PLUGIN=~/workspace/work/kugou/mygo-music-kugou-lite
S="$ROOT/tests/sandbox-smoke/scratch-kugou"
P="$ROOT/tests/sandbox-smoke/probe-kugou"
LOG="$ROOT/logs/kugou-realwrites.log"
call() { echo "=== $1 $2 ===" | tee -a "$LOG"; "$P" "$PLUGIN" "$1" "$2" 60 "$S" >> "$LOG" 2>&1; }
TRACK="$(python3 -c "import json;print(json.load(open('$S/ids.json'))['track_id'])")"
ARTIST="$(python3 -c "import json;print(json.load(open('$S/ids.json'))['artist_id'])")"
PLAYLIST="$(python3 -c "import json;print(json.load(open('$S/ids.json'))['playlist_id'])")"
# 0. read-only context: target playlist name + comments baseline
call playlist "{\"id\":\"$PLAYLIST\"}"
call comments "{\"trackId\":\"$TRACK\",\"offset\":0}"
# 1. createPlaylist
call createPlaylist '{"name":"mygo-test-20261205"}'
call playlists '{}'
# 2. like TRACK (发如雪, baseline isLiked=false)
call like "{\"id\":\"$TRACK\",\"on\":true}"
call isLiked "{\"ids\":[\"$TRACK\"]}"
# 3. savePlaylist (public playlist, not in baseline lists)
call savePlaylist "{\"id\":\"$PLAYLIST\",\"on\":true}"
call playlists '{}'
# 4. followArtist 周杰伦 (baseline following=false)
call followArtist "{\"id\":\"$ARTIST\",\"on\":true}"
call artist "{\"id\":\"$ARTIST\"}"
# 5. postComment on TRACK
call postComment "{\"trackId\":\"$TRACK\",\"text\":\"mygo test\"}"
call comments "{\"trackId\":\"$TRACK\",\"offset\":0}"
echo "=== stage realwrites-round5 done ===" | tee -a "$LOG"
