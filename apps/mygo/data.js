// Placeholder catalog for the mygo-music PS5 UI (batch 1).
// No plugin or network data is used here: every track, playlist and album
// below is hard-coded so the UI can be built and navigated before the
// plugin sandbox (batch 2) exists. The shapes mirror the mygo plugin API
// (research/mygo-ui-mapping.md §2.3): Track{id, name, artists, album,
// durationMs, quality}, Playlist{id, name, description, owner, tracks}.

// A track id is an opaque string. Plugin track ids look like
// HASH_MIX_ALBUM; these placeholders use the same underscore shape so
// later code never has to parse or rewrite an id.
export const PLACEHOLDER_TRACKS = [
  {id: 'MIDNIGHT_001', name: 'Midnight Drive', artists: ['Neon Coast'], album: 'Afterglow', durationMs: 214000, quality: 'high'},
  {id: 'NEON_002', name: 'Neon Skyline', artists: ['Neon Coast'], album: 'Afterglow', durationMs: 187000, quality: 'lossless'},
  {id: 'AURORA_003', name: 'Aurora', artists: ['Sora Tanaka'], album: 'Polar Light', durationMs: 243000, quality: 'lossless'},
  {id: 'ECHO_004', name: 'Echoes of You', artists: ['Mira'], album: 'Hollow Rooms', durationMs: 201000, quality: 'high'},
  {id: 'SOLAR_005', name: 'Solar Winds', artists: ['Kepler Union'], album: 'Perihelion', durationMs: 176000, quality: 'standard'},
  {id: 'VELVET_006', name: 'Velvet Static', artists: ['Mira', 'Kepler Union'], album: 'Hollow Rooms', durationMs: 229000, quality: 'high'},
  {id: 'TIDE_007', name: 'Low Tide', artists: ['Sora Tanaka'], album: 'Polar Light', durationMs: 198000, quality: 'standard'},
  {id: 'ORBIT_008', name: 'Orbit Decay', artists: ['Kepler Union'], album: 'Perihelion', durationMs: 265000, quality: 'lossless'},
  {id: 'PAPER_009', name: 'Paper Lanterns', artists: ['Mira'], album: 'Hollow Rooms', durationMs: 172000, quality: 'high'},
  {id: 'GLASS_010', name: 'Glass Garden', artists: ['Neon Coast'], album: 'Afterglow', durationMs: 221000, quality: 'standard'},
  {id: 'EMBER_011', name: 'Ember Line', artists: ['Sora Tanaka', 'Mira'], album: 'Polar Light', durationMs: 207000, quality: 'high'},
  {id: 'DRIFT_012', name: 'Slow Drift', artists: ['Kepler Union'], album: 'Perihelion', durationMs: 254000, quality: 'standard'},
];

export const PLACEHOLDER_PLAYLISTS = [
  {id: 'pl-late-night', name: 'Late Night Drive', description: 'Synth lines for empty highways.', owner: 'mygo-music', tracks: ['MIDNIGHT_001', 'NEON_002', 'GLASS_010', 'VELVET_006']},
  {id: 'pl-northern', name: 'Northern Lights', description: 'Cold, bright, and slow.', owner: 'mygo-music', tracks: ['AURORA_003', 'TIDE_007', 'EMBER_011']},
  {id: 'pl-focus', name: 'Deep Focus', description: 'Long arcs, no vocals to chase.', owner: 'mygo-music', tracks: ['ORBIT_008', 'DRIFT_012', 'SOLAR_005']},
  {id: 'pl-rooms', name: 'Hollow Rooms', description: 'Mira, start to finish.', owner: 'Mira', tracks: ['ECHO_004', 'VELVET_006', 'PAPER_009']},
  {id: 'pl-perihelion', name: 'Perihelion', description: 'Kepler Union in full orbit.', owner: 'Kepler Union', tracks: ['SOLAR_005', 'ORBIT_008', 'DRIFT_012', 'VELVET_006']},
  {id: 'pl-afterglow', name: 'Afterglow', description: 'Neon Coast after dark.', owner: 'Neon Coast', tracks: ['MIDNIGHT_001', 'NEON_002', 'GLASS_010']},
];

export const PLACEHOLDER_ALBUMS = [
  {id: 'al-afterglow', name: 'Afterglow', artists: ['Neon Coast'], released: '2025', tracks: ['MIDNIGHT_001', 'NEON_002', 'GLASS_010']},
  {id: 'al-polar', name: 'Polar Light', artists: ['Sora Tanaka'], released: '2026', tracks: ['AURORA_003', 'TIDE_007', 'EMBER_011']},
  {id: 'al-hollow', name: 'Hollow Rooms', artists: ['Mira'], released: '2024', tracks: ['ECHO_004', 'VELVET_006', 'PAPER_009']},
  {id: 'al-perihelion', name: 'Perihelion', artists: ['Kepler Union'], released: '2026', tracks: ['SOLAR_005', 'ORBIT_008', 'DRIFT_012']},
];

export const RECENT_TRACK_IDS = [
  'NEON_002', 'AURORA_003', 'MIDNIGHT_001', 'ECHO_004',
  'ORBIT_008', 'VELVET_006', 'PAPER_009', 'SOLAR_005',
];

// Preset queries for the search page. There is no on-screen keyboard in
// this build, so search runs over these chips plus the placeholder catalog.
export const SEARCH_PRESETS = ['midnight', 'neon', 'aurora', 'echo', 'solar', 'mira', 'tone', '周杰伦'];

export const SEARCH_KINDS = ['Songs', 'Albums', 'Playlists'];

// Placeholder lyric lines for the Now Playing panes. They only demonstrate
// layout and timing; real lyrics come from a plugin (see player.js).
// Each line carries the start time the real LRC/KRC data would carry.
export const PLACEHOLDER_LYRICS = [
  {startMs: 0, text: 'City lights are fading slow'},
  {startMs: 8000, text: 'We drive where the night winds blow'},
  {startMs: 16000, text: 'Every signal turns to gold'},
  {startMs: 24000, text: 'Every story left untold'},
  {startMs: 32000, text: 'Hold the line, don\'t let it go'},
  {startMs: 40000, text: 'Midnight hums a softer song'},
];

export function trackById(id) {
  return PLACEHOLDER_TRACKS.find(track => track.id === id) ?? null;
}

export function tracksByIds(ids) {
  return ids.map(trackById).filter(Boolean);
}

export function playlistById(id) {
  return PLACEHOLDER_PLAYLISTS.find(list => list.id === id) ?? null;
}

export function albumById(id) {
  return PLACEHOLDER_ALBUMS.find(album => album.id === id) ?? null;
}

export function searchPlaceholder(query, kind) {
  const needle = query.trim().toLowerCase();
  if (!needle) return {tracks: [], albums: [], playlists: []};
  const matches = text => text.toLowerCase().includes(needle);
  const tracks = PLACEHOLDER_TRACKS.filter(track =>
    matches(track.name) || track.artists.some(matches) || matches(track.album));
  const albums = PLACEHOLDER_ALBUMS.filter(album =>
    matches(album.name) || album.artists.some(matches));
  const playlists = PLACEHOLDER_PLAYLISTS.filter(list =>
    matches(list.name) || matches(list.description));
  if (kind === 'Albums') return {tracks: [], albums, playlists: []};
  if (kind === 'Playlists') return {tracks: [], albums: [], playlists};
  return {tracks, albums: [], playlists: []};
}

export function formatTime(ms) {
  if (!Number.isFinite(ms) || ms < 0) ms = 0;
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export function formatDurationList(tracks) {
  const totalMs = tracks.reduce((sum, track) => sum + track.durationMs, 0);
  const minutes = Math.round(totalMs / 60000);
  return `${tracks.length} songs · ${minutes} min`;
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];

// Local date parts from a UTC instant plus the system UTC offset in minutes
// (DeviceInfo.utcOffset). Pure integer arithmetic (Howard Hinnant's
// civil_from_days): the QuickJS runtime has no Date objects, only
// Date.now(), so `new Date()` throws at render time.
export function localDateParts(nowMs, offsetMinutes = 0) {
  const localMs = nowMs + offsetMinutes * 60000;
  const days = Math.floor(localMs / 86400000);
  const hour = Math.floor((localMs - days * 86400000) / 3600000);
  const z = days + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524)
    - Math.floor(doe / 146096)) / 365);
  const y = yoe + era * 400;
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const day = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const month = mp < 10 ? mp + 3 : mp - 9;
  const year = month <= 2 ? y + 1 : y;
  const weekday = (((days + 4) % 7) + 7) % 7; // 1970-01-01 was a Thursday
  return {year, month, day, hour, weekday};
}

export function greetingFor(nowMs, offsetMinutes = 0) {
  const {hour} = localDateParts(nowMs, offsetMinutes);
  if (hour < 5) return 'Up late';
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

export function todayLabel(nowMs, offsetMinutes = 0) {
  const {weekday, month, day} = localDateParts(nowMs, offsetMinutes);
  return `${WEEKDAYS[weekday]}, ${MONTHS[month - 1]} ${day}`;
}
