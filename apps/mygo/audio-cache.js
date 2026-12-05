// Audio file cache for mygo-music on PS5 (stage 4, <Video> route).
//
// Plugin tracks arrive as stream URLs; the audio bytes never cross into
// JS. They are downloaded with Downloads.enqueue into the app-private
// download directory and played from disk by <Video> (FFmpeg decodes and
// feeds the mixer on the C++ side; JS only sends control commands and
// polls progress). Files stay opaque to JS: FileSystem only lists
// names/sizes/mtimes, which is all eviction needs.
//
// Cache cap is deliberately conservative while the PS5 storage quota is
// unconfirmed (mygo's 2 GiB default is only a reference): 256 MiB, oldest
// files evicted first. The currently playing file is never evicted.
//
// This module has no imports: its native calls go through the
// {Downloads, FileSystem} argument, so the logic is testable in node with
// mocks (see tests/audio-cache.test.mjs). It must stay import-free.

// App-private download directory (FileSystem.dataDir, /download0).
export const AUDIO_CACHE_DIR = '/download0/audio-cache';

// Conservative cap; mygo's default is 2 GiB, PS5 quota unconfirmed.
export const AUDIO_CACHE_LIMIT_BYTES = 256 * 1024 * 1024;

const AUDIO_EXTENSIONS = ['mp3', 'm4a', 'aac', 'opus', 'ogg', 'flac'];

export function safeCacheName(trackId, extension) {
  const safe = String(trackId ?? '').replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 80) || 'track';
  return `${safe}.${extension}`;
}

// Extension for the cached file, from the track's audio type first, then
// the stream URL's path. Falls back to mp3 (FFmpeg sniffs content too, so
// a wrong guess only costs a misleading suffix).
export function extensionForAudio(track) {
  const fromType = typeof track?.audioType === 'string' ? track.audioType.trim().toLowerCase() : '';
  if (AUDIO_EXTENSIONS.includes(fromType)) return fromType;
  const fromUrl = typeof track?.audioUrl === 'string' ? track.audioUrl.split('?')[0].toLowerCase() : '';
  for (const extension of AUDIO_EXTENSIONS) {
    if (fromUrl.includes(`.${extension}`)) return extension;
  }
  return 'mp3';
}

export function cachePathFor(track) {
  return `${AUDIO_CACHE_DIR}/${safeCacheName(track.id, extensionForAudio(track))}`;
}

// Pure eviction choice: `entries` are {name, size, modified} (FileStat
// shape). Returns the names to delete, oldest first, so the kept set fits
// under limitBytes. The file named keepName is never evicted.
export function selectEvictions(entries, limitBytes, keepName = null) {
  let total = 0;
  for (const entry of entries) total += entry.size || 0;
  const sorted = [...entries]
    .filter(entry => entry.name !== keepName)
    .sort((a, b) => a.modified - b.modified);
  const evict = [];
  for (const entry of sorted) {
    if (total <= limitBytes) break;
    evict.push(entry.name);
    total -= entry.size || 0;
  }
  return evict;
}

// Delete the oldest cached files until the cache fits the cap. Best
// effort: a missing directory or a failed remove is not fatal.
export async function pruneAudioCache(FileSystem, keepName = null) {
  let entries;
  try {
    entries = FileSystem.readDir(AUDIO_CACHE_DIR);
  } catch {
    return;
  }
  const files = entries.filter(entry => entry.isFile);
  for (const name of selectEvictions(files, AUDIO_CACHE_LIMIT_BYTES, keepName)) {
    try {
      FileSystem.remove(`${AUDIO_CACHE_DIR}/${name}`);
    } catch {
      // Best effort; a stuck file is retried on the next prune.
    }
  }
}

// Download a plugin track's audio URL into the cache and return the local
// app path for <Video>. Returns null when the track has no remote audio.
// A cached file is reused without re-downloading; Downloads.enqueue
// resumes a partial file itself.
export async function ensureCachedAudio(track, {Downloads, FileSystem}) {
  const url = typeof track?.audioUrl === 'string' ? track.audioUrl : '';
  if (!url) return null;
  const name = safeCacheName(track.id, extensionForAudio(track));
  const destination = `${AUDIO_CACHE_DIR}/${name}`;
  if (FileSystem.exists(destination)) return destination;
  FileSystem.mkdir(AUDIO_CACHE_DIR, {recursive: true});
  const headers = track.requestHeaders ?? track.headers ?? undefined;
  const task = Downloads.enqueue({url, destination, ...(headers ? {headers} : {})});
  await task.done;
  await pruneAudioCache(FileSystem, name);
  return destination;
}
