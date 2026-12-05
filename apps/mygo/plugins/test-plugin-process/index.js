// Process Test Plugin — install must be refused before this file ever
// runs, because the manifest asks for a process permission the PS5
// sandbox does not support. The export exists only so the file is a
// well-formed plugin if it is ever inspected.
export function search() {
  return {tracks: [], more: false};
}
