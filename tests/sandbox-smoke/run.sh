#!/bin/bash
# Runs the sandbox smoke tests with a fresh scratch dir.
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
"$ROOT/tests/sandbox-smoke/build.sh"
SCRATCH="$ROOT/tests/sandbox-smoke/scratch"
rm -rf "$SCRATCH"
mkdir -p "$SCRATCH"
"$ROOT/tests/sandbox-smoke/sandbox-smoke" "$ROOT/tests/sandbox-smoke/test-plugin" "$SCRATCH"
