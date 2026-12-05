#!/bin/bash
# Runs the kugou-lite export probe sequence, appending to
# ~/workspace/work/ps5-mygo/logs/kugou-exports-probe.log
# and extracting chained ids into scratch-kugou/ids.json.
# Usage: run-probe.sh [stage]   (stages: search, browse, chain, loginreq)
set -uo pipefail
ROOT=~/workspace/work/ps5-mygo
PLUGIN=~/workspace/work/kugou/mygo-music-kugou-lite
S="$ROOT/tests/sandbox-smoke/scratch-kugou"
P="$ROOT/tests/sandbox-smoke/probe-kugou"
LOG="$ROOT/logs/kugou-exports-probe.log"
STAGE="${1:-all}"

call() { # call <method> <params-json>
  echo "=== $1 $2 ===" | tee -a "$LOG"
  "$P" "$PLUGIN" "$1" "$2" 60 "$S" >> "$LOG" 2>&1
}

extract() { # extract <python expr writing ids.json>
  python3 - "$S" <<'PYEOF'
import json, sys, os
S = sys.argv[1]
ids_path = os.path.join(S, "ids.json")
ids = json.load(open(ids_path)) if os.path.exists(ids_path) else {}
d = json.load(open(os.path.join(S, "last-result.json")))
r = d.get("result")
PYEOF
}

# --- generic extractor: reads last-result.json, merges given jq-ish picks ---
pick() { # pick <key> <python code using r, ids>
  python3 - "$S" "$1" "$2" <<'PYEOF'
import json, sys, os
S, key, code = sys.argv[1], sys.argv[2], sys.argv[3]
ids_path = os.path.join(S, "ids.json")
ids = json.load(open(ids_path)) if os.path.exists(ids_path) else {}
d = json.load(open(os.path.join(S, "last-result.json")))
r = d.get("result")
ns = {"r": r, "ids": ids}
try:
    v = eval(code, ns)
except Exception as e:
    print(f"pick {key}: ERROR {e}"); sys.exit(0)
if v is None:
    print(f"pick {key}: MISSING (result={json.dumps(r, ensure_ascii=False)[:300] if r is not None else None})")
else:
    ids[key] = v
    json.dump(ids, open(ids_path, "w"), ensure_ascii=False, indent=1)
    print(f"pick {key} = {v}")
PYEOF
}

if [ "$STAGE" = search ] || [ "$STAGE" = all ]; then
  call search '{"query":"周杰伦","kind":"albums"}'
  pick album_id "r['albums'][0]['id'] if isinstance(r,dict) and r.get('albums') else None"
  call search '{"query":"周杰伦","kind":"artists"}'
  pick artist_id "r['artists'][0]['id'] if isinstance(r,dict) and r.get('artists') else None"
  call search '{"query":"周杰伦","kind":"playlists"}'
  pick playlist_id "r['playlists'][0]['id'] if isinstance(r,dict) and r.get('playlists') else None"
  call search '{"query":"周杰伦","kind":"shows"}'
  pick show_id "r['shows'][0]['id'] if isinstance(r,dict) and r.get('shows') else None"
  call search '{"query":"周杰伦","kind":"tracks"}'
  pick track_id "r['tracks'][0]['id'] if isinstance(r,dict) and r.get('tracks') else None"
  pick track2_id "r['tracks'][1]['id'] if isinstance(r,dict) and len(r.get('tracks',[]))>1 else None"
  pick mixsongid "int(r['tracks'][0]['id'].split('_')[1]) if isinstance(r,dict) and r.get('tracks') else None"
  call suggest '{"query":"周"}'
  call home '{}'
fi

if [ "$STAGE" = browse ] || [ "$STAGE" = all ]; then
  for page in charts daily discover audiobooks cloud me vip; do
    call browse "{\"page\":\"$page\"}"
  done
  call playlists '{}'
  call isLiked "{\"ids\":[\"$(python3 -c "import json;print(json.load(open('$S/ids.json'))['track_id'])" 2>/dev/null || echo MISSING)\"]}"
fi

if [ "$STAGE" = chain ] || [ "$STAGE" = all ]; then
  IDS="$S/ids.json"
  get() { python3 -c "import json;print(json.load(open('$IDS')).get('$1',''))"; }
  TRACK="$(get track_id)"; ALBUM="$(get album_id)"; ARTIST="$(get artist_id)"
  SHOW="$(get show_id)"; PLAYLIST="$(get playlist_id)"; MIX="$(get mixsongid)"
  [ -n "$ALBUM" ] && call album "{\"id\":\"$ALBUM\"}" || echo "SKIP album: 前置缺失" | tee -a "$LOG"
  [ -n "$ARTIST" ] && call artist "{\"id\":\"$ARTIST\"}" || echo "SKIP artist: 前置缺失" | tee -a "$LOG"
  [ -n "$SHOW" ] && call show "{\"id\":\"$SHOW\"}" || echo "SKIP show: 前置缺失" | tee -a "$LOG"
  [ -n "$TRACK" ] && call lyrics "{\"id\":\"$TRACK\"}" || echo "SKIP lyrics: 前置缺失" | tee -a "$LOG"
  if [ -n "$TRACK" ]; then
    call stream "{\"id\":\"$TRACK\",\"quality\":\"standard\"}"
    call stream "{\"id\":\"$TRACK\",\"quality\":\"high\"}"
    call stream "{\"id\":\"$TRACK\",\"quality\":\"lossless\"}"
  else echo "SKIP stream x3: 前置缺失" | tee -a "$LOG"; fi
  if [ -n "$MIX" ]; then
    call trackMVs "{\"ids\":[$MIX]}"
    pick mv_hash "r[0]['mvHash'] if isinstance(r,list) and r and r[0].get('mvHash') else (r[0].get('hash') if isinstance(r,list) and r else None)"
  else echo "SKIP trackMVs: 前置缺失" | tee -a "$LOG"; fi
  MV="$(get mv_hash)"
  [ -n "$MV" ] && call mvStream "{\"id\":\"$MV\"}" || echo "SKIP mvStream: 前置缺失 (mv_hash=$(get mv_hash))" | tee -a "$LOG"
  [ -n "$TRACK" ] && call comments "{\"trackId\":\"$TRACK\"}" || echo "SKIP comments: 前置缺失" | tee -a "$LOG"
  call stationNext '{"id":"normal"}'
  [ -n "$TRACK" ] && call played "{\"id\":\"$TRACK\"}" || echo "SKIP played: 前置缺失" | tee -a "$LOG"
  [ -n "$PLAYLIST" ] && call playlist "{\"id\":\"$PLAYLIST\"}" || echo "SKIP playlist: 前置缺失" | tee -a "$LOG"
fi

if [ "$STAGE" = loginreq ] || [ "$STAGE" = all ]; then
  call recent '{}'
  call liked '{"offset":0}'
  IDS="$S/ids.json"
  TRACK="$(python3 -c "import json;print(json.load(open('$IDS')).get('track_id',''))")"
  [ -n "$TRACK" ] && call like "{\"id\":\"$TRACK\",\"on\":true}" || echo "SKIP like: 前置缺失" | tee -a "$LOG"
  call createPlaylist '{"name":"PS5测试歌单"}'
  call renamePlaylist '{"id":"u123","name":"x"}'
  call deletePlaylist '{"id":"u123"}'
  call addToPlaylist '{"id":"u123","trackIds":[]}'
  call removeFromPlaylist '{"id":"u123","trackIds":[]}'
  call movePlaylistTrack '{"id":"u123","from":0,"to":1}'
  call savePlaylist '{"id":"123","on":true}'
  call followArtist '{"id":"123","on":true}'
  [ -n "$TRACK" ] && call postComment "{\"trackId\":\"$TRACK\",\"text\":\"test\"}" || echo "SKIP postComment: 前置缺失" | tee -a "$LOG"
fi

echo "=== stage $STAGE done ===" | tee -a "$LOG"
cat "$S/ids.json" 2>/dev/null
echo "--- storage.json ---"
cat "$S/data/storage.json" 2>/dev/null; echo
