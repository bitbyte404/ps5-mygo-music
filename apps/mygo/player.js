// Player state machine for mygo-music on PS5.
//
// Model follows research/mygo-ui-mapping.md §1.6. Audio output (stage 4)
// runs through a single 1x1 <Video> owned by audio.js: while a real audio
// source is attached, progress comes from the player's onProgress events
// (reportAudioProgress) and the 1-second timer below stands down; when no
// source is attached (silent track, download pending, error) the timer
// drives progress and end-of-track exactly as before, so the UI never
// stalls waiting for audio.
//
// Queue model: `queue` holds tracks in original order, `order` holds the
// playback order as indices into `queue`, and `at` is the position inside
// `order`. Shuffle reorders `order` with the current track first; turning it
// off restores the original order and re-locates the current track.
// `Prev()` goes straight to the previous track and never restarts the
// current one, matching mygo. `Next()` wraps from the last track to the
// first. At end of track: repeat One seeks to 0, repeat All advances,
// repeat Off stops at the end of the queue.
//
// This module is the single place player state lives. The plugin batch
// feeds real tracks in through `playQueue`/`playTrack` and the settings
// batch through `setVolume`; nothing else in the app keeps its own copy of
// playback state. Session restore hydrates this same state shape and the
// audio layer resumes from it with startTime + seek.
import {createContext, useContext, useEffect, useRef, useState} from 'react';

export const REPEAT_MODES = ['off', 'all', 'one'];
export const VOLUME_STEPS = [0, 0.25, 0.5, 0.75, 1];
export const SEEK_STEP_MS = 10000;

export const PlayerContext = createContext(null);

export function usePlayer() {
  const player = useContext(PlayerContext);
  if (!player) throw new Error('usePlayer must be used inside the player provider');
  return player;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

// Fisher-Yates shuffle of the playback order, keeping the current track
// first so shuffle never interrupts what is playing.
export function shuffledOrder(order, at) {
  const current = order[at];
  const rest = order.filter((_, index) => index !== at);
  for (let i = rest.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  return [current, ...rest];
}

export function currentTrackOf(state) {
  if (!state.queue.length || !state.order.length) return null;
  return state.queue[state.order[state.at]] ?? null;
}

// The duration the transport actually runs against: the audio file's real
// duration once <Video> reports it (onLoad), else the track's metadata
// duration. Placeholder tracks claim 3-4 minutes while the bundled test
// tones are 6 seconds, so seeks and end-of-track must use this, not the
// metadata value, once audio is attached.
export function effectiveDurationMs(state) {
  const track = currentTrackOf(state);
  if (!track) return 0;
  return state.audioDurationMs ?? track.durationMs;
}

// The end-of-track transition, shared by the timer path and the audio
// path (onEnd). Repeat One restarts the track, repeat All wraps to the
// first track, repeat Off stops at the end of the queue. A change of track
// clears the old file's real duration (the new file reports its own on
// onLoad); repeat One and the stop keep it, the same file is still current.
export function endOfTrack(state) {
  const track = currentTrackOf(state);
  if (!track) return state;
  if (state.repeat === 'one') return {...state, positionMs: 0, seekSeq: state.seekSeq + 1};
  const last = state.at >= state.order.length - 1;
  if (last) {
    if (state.repeat === 'all') {
      return {...state, at: 0, positionMs: 0, audioDurationMs: null, audioError: null};
    }
    return {...state, playing: false, positionMs: effectiveDurationMs(state)};
  }
  return {...state, at: state.at + 1, positionMs: 0, audioDurationMs: null, audioError: null};
}

export function advanceOneSecond(state) {
  // With audio attached the <Video> clock owns progress (onProgress); the
  // timer must not double-advance it, and must not end a track the audio
  // layer is still playing.
  if (!state.playing || state.audioAttached) return state;
  const track = currentTrackOf(state);
  if (!track) return state;
  const positionMs = state.positionMs + 1000;
  if (positionMs < effectiveDurationMs(state)) return {...state, positionMs};
  return endOfTrack(state);
}

function initialState(tracks) {
  return {
    queue: tracks,
    order: tracks.map((_, index) => index),
    at: 0,
    playing: false,
    positionMs: 0,
    volume: 0.8,
    shuffle: false,
    repeat: 'off',
    likedIds: [],
    // Audio layer (audio.js) state, null/false until a <Video> source is
    // mounted for the current track. audioDurationMs is the playing file's
    // real duration from onLoad; audioAttached means the 1-second timer
    // stands down and onProgress owns positionMs. seekSeq counts user
    // seeks (seekTo/seekBy) and repeat-one restarts: the audio layer seeks
    // the <Video> whenever it changes, so small seeks can never be
    // mistaken for progress reports.
    audioDurationMs: null,
    audioAttached: false,
    audioError: null,
    seekSeq: 0,
  };
}

export function usePlayerController(initialTracks) {
  const [state, setState] = useState(() => initialState(initialTracks));
  const stateRef = useRef(state);
  stateRef.current = state;

  // Progress ticks once a second, never every frame (frame budget, see
  // stage3-plan.md §2). Lyrics and timecodes re-render on this tick only.
  // Stands down while audio is attached: the <Video> clock reports
  // progress instead (reportAudioProgress).
  useEffect(() => {
    if (!state.playing || state.audioAttached) return undefined;
    const id = setInterval(() => setState(previous => advanceOneSecond(previous)), 1000);
    return () => clearInterval(id);
  }, [state.playing, state.audioAttached]);

  const current = currentTrackOf(state);
  const durationMs = effectiveDurationMs(state);
  const progress = durationMs ? clamp(state.positionMs / durationMs, 0, 1) : 0;

  const controller = {
    ...state,
    current,
    progress,
    isLiked: id => state.likedIds.includes(id),

    toggle() {
      if (!currentTrackOf(stateRef.current)) return;
      setState(previous => ({...previous, playing: !previous.playing, audioError: null}));
    },
    play() {
      setState(previous => ({...previous, playing: true, audioError: null}));
    },
    pause() {
      setState(previous => ({...previous, playing: false}));
    },

    // Replace the queue and start at `start` (an index into `tracks`).
    playQueue(tracks, start = 0) {
      if (!tracks.length) return;
      const order = tracks.map((_, index) => index);
      setState(previous => {
        const next = {queue: tracks, order, at: clamp(start, 0, tracks.length - 1),
          playing: true, positionMs: 0, shuffle: previous.shuffle, repeat: previous.repeat,
          volume: previous.volume, likedIds: previous.likedIds,
          audioDurationMs: null, audioAttached: previous.audioAttached, audioError: null,
          seekSeq: previous.seekSeq};
        if (previous.shuffle) next.order = shuffledOrder(next.order, next.at);
        if (previous.shuffle) next.at = 0;
        return next;
      });
    },
    playTrack(list, index) {
      controller.playQueue(list, index);
    },
    jumpTo(orderPosition) {
      setState(previous => {
        if (!previous.order.length) return previous;
        return {...previous, at: clamp(orderPosition, 0, previous.order.length - 1),
          positionMs: 0, playing: true, audioDurationMs: null, audioError: null};
      });
    },
    next() {
      setState(previous => {
        if (previous.order.length <= 1) return previous;
        return {...previous, at: (previous.at + 1) % previous.order.length,
          positionMs: 0, playing: true, audioDurationMs: null, audioError: null};
      });
    },
    prev() {
      // mygo Prev(): straight to the previous track, never restart.
      setState(previous => {
        if (previous.order.length <= 1) return previous;
        const at = (previous.at - 1 + previous.order.length) % previous.order.length;
        return {...previous, at, positionMs: 0, playing: true,
          audioDurationMs: null, audioError: null};
      });
    },

    // Insert `track` to play right after the current one. If it is already
    // queued, jump to it instead of duplicating it.
    playNext(track) {
      setState(previous => {
        const existing = previous.queue.findIndex(item => item.id === track.id);
        if (existing >= 0) {
          const orderPosition = previous.order.indexOf(existing);
          if (orderPosition >= 0) return {...previous, at: orderPosition, positionMs: 0, playing: true};
        }
        const queue = [...previous.queue, track];
        const queueIndex = queue.length - 1;
        const order = [...previous.order];
        order.splice(previous.at + 1, 0, queueIndex);
        return {...previous, queue, order};
      });
    },

    // Patch a queued track in place (plugin stream resolution: the audio
    // URL arrives after the track is already queued). Patching the
    // current track changes its audioUrl, which audio.js watches.
    updateTrack(id, patch) {
      setState(previous => {
        if (!previous.queue.some(track => track.id === id)) return previous;
        return {...previous,
          queue: previous.queue.map(track => (track.id === id ? {...track, ...patch} : track))};
      });
    },
    toggleShuffle() {
      setState(previous => {
        if (!previous.order.length) return previous;
        if (!previous.shuffle) {
          return {...previous, shuffle: true, order: shuffledOrder(previous.order, previous.at), at: 0};
        }
        const currentQueueIndex = previous.order[previous.at];
        return {...previous, shuffle: false,
          order: previous.queue.map((_, index) => index), at: currentQueueIndex};
      });
    },
    cycleRepeat() {
      setState(previous => {
        const next = REPEAT_MODES[(REPEAT_MODES.indexOf(previous.repeat) + 1) % REPEAT_MODES.length];
        return {...previous, repeat: next};
      });
    },
    seekBy(deltaMs) {
      setState(previous => {
        const track = currentTrackOf(previous);
        if (!track) return previous;
        return {...previous, positionMs: clamp(previous.positionMs + deltaMs, 0, effectiveDurationMs(previous)),
          seekSeq: previous.seekSeq + 1};
      });
    },
    seekTo(positionMs) {
      setState(previous => {
        const track = currentTrackOf(previous);
        if (!track) return previous;
        return {...previous, positionMs: clamp(positionMs, 0, effectiveDurationMs(previous)),
          seekSeq: previous.seekSeq + 1};
      });
    },
    // --- Audio layer callbacks (audio.js only) ---------------------------
    // The <Video> layer reports into these; nothing else calls them.
    setAudioAttached(attached) {
      setState(previous => (previous.audioAttached === attached
        ? previous : {...previous, audioAttached: attached}));
    },
    // The playing file's real duration from onLoad. Drives the progress
    // bar and seek clamping until the track changes.
    reportAudioLoaded(durationMs) {
      setState(previous => {
        const ms = Number.isFinite(durationMs) && durationMs > 0 ? Math.round(durationMs) : null;
        if (previous.audioDurationMs === ms) return previous;
        return {...previous, audioDurationMs: ms};
      });
    },
    // <Video> clock position (onProgress). No-op while audio is detached:
    // the timer owns progress then.
    reportAudioProgress(positionMs) {
      setState(previous => {
        if (!previous.audioAttached) return previous;
        const next = clamp(Math.round(positionMs), 0, effectiveDurationMs(previous));
        if (next === previous.positionMs) return previous;
        return {...previous, positionMs: next};
      });
    },
    // <Video> onEnd: same transition as the timer's end of track.
    reportAudioEnded() {
      setState(previous => endOfTrack(previous));
    },
    // <Video> onError: stop the transport, keep the queue so the user can
    // skip to the next track.
    reportAudioError(error) {
      setState(previous => ({...previous, playing: false,
        audioError: String(error ?? 'playback error')}));
    },
    setVolume(volume) {
      setState(previous => ({...previous, volume: clamp(volume, 0, 1)}));
    },
    cycleVolume() {
      // No slider widget exists on a gamepad; X steps through fixed levels.
      setState(previous => {
        const next = VOLUME_STEPS.find(step => step > previous.volume + 0.001) ?? VOLUME_STEPS[0];
        return {...previous, volume: next};
      });
    },
    toggleLike(id) {
      setState(previous => ({
        ...previous,
        likedIds: previous.likedIds.includes(id)
          ? previous.likedIds.filter(liked => liked !== id)
          : [...previous.likedIds, id],
      }));
    },
  };
  return controller;
}
