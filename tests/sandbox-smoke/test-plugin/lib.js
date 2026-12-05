// Helper module for the smoke-test plugin: exercises relative imports,
// export aliases, and re-exports.
export function helper(x) {
  return "helper:" + x;
}

function internalStream() {
  return { url: "https://example.com/song.mp3", type: "mp3" };
}

// Export alias: `export { a as b }` must survive the namespace enumeration.
export { internalStream as stream };
