// Sandbox Test Plugin — written for the PS5 mygo-music plugin wiring
// tests only. It is not a music service: search answers from a fixed
// list, stream points at a test tone, and signIn runs a fake QR flow
// (prompt, then "scanned", then success) so the app's sign-in dialog can
// be exercised end to end without any real account.
//
// Only the mygo standard exports are visible to callers (search, stream,
// signIn). Runs inside the plugin sandbox: host.storage, host.crypto.md5,
// host.signInPrompt, setTimeout and the fetch whitelist are the only
// native capabilities it touches.
const TRACKS = [
  {id: "test-001", name: "Test Tone 440", artists: [{name: "Sandbox"}], album: {name: "Test Tones"}, duration: 6000, quality: "standard"},
  {id: "test-002", name: "Test Tone 880", artists: [{name: "Sandbox"}], album: {name: "Test Tones"}, duration: 6000, quality: "high"},
  {id: "test-003", name: "Test Tone 660", artists: [{name: "Sandbox"}], album: {name: "Test Tones"}, duration: 6000, quality: "lossless"},
];

// The desktop preview run serves the app's bundled test tones on
// http://127.0.0.1:8901/ ; on a real console nothing listens there, so
// stream fails there and the track plays silent instead of crashing.
const STREAM_BASE = "http://127.0.0.1:8901";

export function search(arg) {
  const query = String((arg && arg.query) || "").trim().toLowerCase();
  host.storage.set("lastQuery", query);
  if (query === "missing") {
    // Exercises the not_found path: a non-standard code the app must show
    // as a plain error, never crash on.
    throw {code: "not_found", message: "no test track matches that query"};
  }
  const tracks = TRACKS.filter(track => !query || track.name.toLowerCase().includes(query));
  return {tracks: tracks, more: false, lastQuery: host.storage.get("lastQuery")};
}

export function stream(arg) {
  const id = arg && arg.id;
  const found = TRACKS.find(track => track.id === id);
  if (!found) throw {code: "not_found", message: "unknown test track " + String(id)};
  return {url: STREAM_BASE + "/test-440hz-6s.mp3", type: "mp3", gain: 1};
}

export function signIn() {
  const qr = "https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=mygo-test-signin";
  host.signInPrompt({qr: qr, text: "Scan with any QR reader"});
  return new Promise(resolve => {
    setTimeout(() => {
      host.signInPrompt({qr: qr, text: "Scanned. Confirm on your phone"});
    }, 3000);
    setTimeout(() => {
      host.storage.set("account", {name: "test-user", id: "tester"});
      resolve({account: {name: "test-user", id: "tester"}});
    }, 6000);
  });
}
