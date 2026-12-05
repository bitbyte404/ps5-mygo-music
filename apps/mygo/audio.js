// Audio output for mygo-music on PS5 (stage 4): one 1x1 <Video>.
//
// The queue, Prev/Next, shuffle, repeat and volume still live in
// player.js; this component only turns that state into sound. A single
// <Video> owns the mixer's video slot (video_api.cpp: the newest player
// with audio owns it), so there is no second deck and no overlapping
// crossfade: a track change is fade out (180 ms) -> swap source -> fade
// in (260 ms), all as a JS volume ramp on the one player. Volume is
// volume^2 x track gain, computed here and passed in as `volume`.
//
// The element mounts at 1x1 (the spike-verified size): audio routing does
// not go through element size, and the 16x16 black placeholder tile stays
// invisible. PCM never crosses into JS: <Video> decodes with FFmpeg and
// feeds the mixer on the C++ side; JS only sends control commands and
// polls progress (onProgress, 500 ms).
//
// Sources: placeholder tracks map to the bundled test tones in
// media/ (6 s each) so the whole chain is testable before real plugin
// audio lands; plugin tracks carry audioUrl and go through the
// Downloads.enqueue cache in audio-cache.js. A track with no audio at
// all plays silent: the timer in player.js drives its progress.
//
// Session restore: when the player resumes at positionMs > 0 the Video
// opens with startTime set to it, and onLoad seeks as a backstop.
import {useEffect, useRef, useState} from 'react';
import {Video, Downloads, FileSystem} from '@ps5-react/core';
import {usePlayer} from './player.js';
import {ensureCachedAudio} from './audio-cache.js';

const FADE_OUT_MS = 180;
const FADE_IN_MS = 260;
const RAMP_STEP_MS = 20;

// Placeholder track id -> bundled test tone (the <Video> spike files in
// media-audio-test/, copied to apps/mygo/media/). The tones are 6 s each;
// player.js uses the file's real duration from onLoad, not the
// placeholder metadata, once audio is attached.
const TEST_AUDIO = {
  MIDNIGHT_001: '/app0/media/test-440hz-6s.mp3',
  NEON_002: '/app0/media/test-880hz-6s.ogg',
  AURORA_003: '/app0/media/test-660hz-6s.flac',
  ECHO_004: '/app0/media/test-523hz-6s.opus',
  SOLAR_005: '/app0/media/test-330hz-6s.m4a',
  VELVET_006: '/app0/media/test-440hz-6s.mp3',
  TIDE_007: '/app0/media/test-880hz-6s.ogg',
  ORBIT_008: '/app0/media/test-660hz-6s.flac',
  PAPER_009: '/app0/media/test-523hz-6s.opus',
  GLASS_010: '/app0/media/test-330hz-6s.m4a',
  EMBER_011: '/app0/media/test-440hz-6s.mp3',
  DRIFT_012: '/app0/media/test-880hz-6s.ogg',
};

function log(message) {
  console.log(`MYGO-AUDIO ${message}`);
}

// Plugin streams may carry a replay-gain value; placeholders play at unity.
function gainFor(track) {
  const gain = typeof track?.gain === 'number' && Number.isFinite(track.gain) ? track.gain : 1;
  return Math.min(Math.max(gain, 0), 2);
}

export function AudioOutput() {
  const player = usePlayer();
  const video = useRef(null);
  const [sourceUri, setSourceUri] = useState(null);
  const [startSec, setStartSec] = useState(0);
  const [videoPaused, setVideoPaused] = useState(true);
  const [fadeGain, setFadeGain] = useState(0);
  const [mountKey, setMountKey] = useState(0);
  const fadeGainRef = useRef(0);
  const generationRef = useRef(0);
  const mountedTrackRef = useRef(null);
  const mountedAudioUrlRef = useRef(null);
  const lastLoggedSecondRef = useRef(-1);
  const playerRef = useRef(player);

  const trackId = player.current?.id ?? null;
  const playing = player.playing;
  // The current track's audio URL: plugin tracks resolve it after they
  // are queued (see the transport effect), so it is a dep of its own.
  const audioUrl = player.current?.audioUrl ?? null;

  // Keep the ref fresh for async steps and event handlers. Declared first
  // so it runs before the transport effect below.
  useEffect(() => {
    playerRef.current = player;
  });

  const setFade = value => {
    fadeGainRef.current = value;
    setFadeGain(value);
  };

  // Ramp the fade gain towards target over durationMs. Resolves false when
  // a newer transport generation superseded this ramp.
  const rampTo = (target, durationMs, generation) => new Promise(resolve => {
    const from = fadeGainRef.current;
    if (from === target || durationMs <= 0) {
      setFade(target);
      resolve(true);
      return;
    }
    const started = Date.now();
    const timer = setInterval(() => {
      if (generation !== generationRef.current) {
        clearInterval(timer);
        resolve(false);
        return;
      }
      const t = Math.min(1, (Date.now() - started) / durationMs);
      setFade(from + (target - from) * t);
      if (t >= 1) {
        clearInterval(timer);
        resolve(true);
      }
    }, RAMP_STEP_MS);
  });

  // Transport: track changes and play/pause, in one effect so a fade never
  // overlaps a source swap (single audio slot: no crossfade).
  useEffect(() => {
    const generation = ++generationRef.current;
    const stale = () => generation !== generationRef.current;
    let cancelled = false;
    const run = async () => {
      // Snapshot the resume position before the fade: a seek landing
      // during the fade-out must not leak into the next track's startTime.
      const resumeMs = playerRef.current.positionMs;
      const track = playerRef.current.current;
      const trackChanged = track?.id !== mountedTrackRef.current;
      // A plugin track's audio URL resolves after it is queued (the app
      // patches the queue entry); a changed URL is a source swap too.
      const audioChanged = (track?.audioUrl ?? null) !== mountedAudioUrlRef.current;
      // Fade out whenever something is mounted and we are about to stop
      // it (pause, or swap to another track).
      if (mountedTrackRef.current && (trackChanged || audioChanged || !playerRef.current.playing)) {
        await rampTo(0, FADE_OUT_MS, generation);
        if (cancelled || stale()) return;
      }
      if (!playerRef.current.playing) {
        setVideoPaused(true);
        return;
      }
      if (trackChanged || audioChanged) {
        let uri = null;
        if (track) {
          uri = TEST_AUDIO[track.id] ?? null;
          if (!uri && track.audioUrl) {
            try {
              uri = await ensureCachedAudio(track, {Downloads, FileSystem});
            } catch (error) {
              log(`download failed ${track.id}: ${error.message}`);
            }
            if (cancelled || stale()) return;
          }
        }
        mountedTrackRef.current = track?.id ?? null;
        mountedAudioUrlRef.current = track?.audioUrl ?? null;
        // mountKey forces a remount even when the new track maps to the
        // same file as the old one (several placeholders share a tone).
        setMountKey(key => key + 1);
        setStartSec(resumeMs / 1000);
        setSourceUri(uri);
        playerRef.current.setAudioAttached(Boolean(uri));
        if (!uri) {
          setVideoPaused(true);
          log(`no audio for ${track?.id ?? 'none'} (silent track)`);
          return;
        }
        log(`source ${track.id} -> ${uri} start=${(resumeMs / 1000).toFixed(2)}s`);
      }
      setVideoPaused(false);
      await rampTo(1, FADE_IN_MS, generation);
    };
    run();
    return () => {
      cancelled = true;
    };
    // The effect keys on the transport only; position/volume flow through
    // props and refs, never re-trigger the sequence. audioUrl is a dep
    // because a plugin track's URL resolves after it is queued.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackId, playing, audioUrl]);

  // Seek: player.seekSeq bumps on every user seek (seekTo/seekBy) and on
  // a repeat-one restart, and only then. Progress reports from onProgress
  // never bump it, so a small seek can no longer be mistaken for progress
  // and swallowed. No Video mounted (silent track) means nothing to seek:
  // the position is picked up by startTime when audio mounts.
  useEffect(() => {
    if (!sourceUri || !video.current) return;
    const targetMs = player.positionMs;
    log(`seek to ${(targetMs / 1000).toFixed(2)}s`);
    video.current.seek(targetMs / 1000);
  }, [player.seekSeq, trackId, sourceUri]);

  // volume^2 x track gain x fade ramp, passed in as the Video volume.
  const volume = Math.pow(player.volume, 2) * gainFor(player.current) * fadeGain;

  if (!sourceUri) return null;
  return (
    <Video key={mountKey} ref={video} source={sourceUri}
      style={{position: 'absolute', left: 0, top: 0, width: 1, height: 1}}
      paused={videoPaused} volume={volume} startTime={startSec}
      progressUpdateInterval={500}
      onLoad={({duration, currentTime}) => {
        log(`onLoad duration=${duration.toFixed(2)} pos=${currentTime.toFixed(2)}`);
        playerRef.current.reportAudioLoaded(duration * 1000);
        const wantMs = playerRef.current.positionMs;
        if (wantMs > 1000 && Math.abs(currentTime * 1000 - wantMs) > 1000) {
          log(`resume seek to ${(wantMs / 1000).toFixed(2)}s`);
          video.current?.seek(wantMs / 1000);
        }
      }}
      onProgress={({currentTime}) => {
        const ms = Math.round(currentTime * 1000);
        playerRef.current.reportAudioProgress(ms);
        const second = Math.floor(currentTime);
        if (second !== lastLoggedSecondRef.current) {
          lastLoggedSecondRef.current = second;
          log(`progress ${currentTime.toFixed(2)}s`);
        }
      }}
      onEnd={() => {
        log('onEnd');
        // Repeat One restarts the same file: reportAudioEnded resets the
        // position and bumps seekSeq, and the seek effect seeks to 0.
        playerRef.current.reportAudioEnded();
      }}
      onError={({error}) => {
        log(`onError ${error}`);
        playerRef.current.reportAudioError(error);
      }}
      onStatus={status => log(`status ${status.state} pos=${status.position.toFixed(2)}`)} />
  );
}
