#!/bin/bash
# Builds probe-kugou against the same sandbox objects as build.sh.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
"$ROOT/tests/sandbox-smoke/build.sh"
FW="$ROOT/ps5-react-jvk3r"
OBJDIR="$ROOT/tests/sandbox-smoke/.build"
CXX="${CXX:-clang++}"
CXXFLAGS="-std=c++20 -O1 -g -Wall -Wextra -D_GNU_SOURCE"
INCLUDES="-I$FW/native/shared -I$FW/.deps/quickjsSource -I$FW/.deps/embeddedReact/bridges/quickjs -I$FW/.deps/network-ports/v0.40.2/include"
"$CXX" $CXXFLAGS $INCLUDES -c "$ROOT/tests/sandbox-smoke/probe-kugou.cpp" -o "$OBJDIR/probe-kugou.cpp.o"
"$CXX" "$OBJDIR/probe-kugou.cpp.o" \
  "$OBJDIR/plugin_sandbox.cpp.o" "$OBJDIR/js_heap.cpp.o" "$OBJDIR/network.cpp.o" \
  "$OBJDIR/network_platform.cpp.o" "$OBJDIR/er_js_alloc.c.o" "$OBJDIR/quickjs.c.o" \
  "$OBJDIR/libregexp.c.o" "$OBJDIR/libunicode.c.o" "$OBJDIR/dtoa.c.o" \
  /usr/lib/x86_64-linux-gnu/libcurl.so.4 -lssl -lcrypto -lpthread -ldl -lm \
  -o "$ROOT/tests/sandbox-smoke/probe-kugou"
echo "built $ROOT/tests/sandbox-smoke/probe-kugou"
