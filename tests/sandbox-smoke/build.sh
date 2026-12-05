#!/bin/bash
# Builds the plugin sandbox smoke-test harness (desktop, host clang).
# Same QuickJS sources the PS5 build uses; the real network service with the
# desktop platform layer; no React, no SDL, no PS5.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
FW="$ROOT/ps5-react-jvk3r"
OBJDIR="$ROOT/tests/sandbox-smoke/.build"
mkdir -p "$OBJDIR"
CC="${CC:-clang}"
CXX="${CXX:-clang++}"
CXXFLAGS="-std=c++20 -O1 -g -Wall -Wextra -D_GNU_SOURCE"
CFLAGS="-O1 -g -Wall -Wextra -D_GNU_SOURCE"
INCLUDES="-I$FW/native/shared -I$FW/.deps/quickjsSource -I$FW/.deps/embeddedReact/bridges/quickjs -I$FW/.deps/network-ports/v0.40.2/include"
CXX_SOURCES=(
  "$ROOT/tests/sandbox-smoke/main.cpp"
  "$FW/native/shared/plugin_sandbox.cpp"
  "$FW/native/shared/js_heap.cpp"
  "$FW/native/shared/network.cpp"
  "$FW/native/desktop/network_platform.cpp"
)
C_SOURCES=(
  "$FW/.deps/embeddedReact/bridges/quickjs/er_js_alloc.c"
  "$FW/.deps/quickjsSource/quickjs.c"
  "$FW/.deps/quickjsSource/libregexp.c"
  "$FW/.deps/quickjsSource/libunicode.c"
  "$FW/.deps/quickjsSource/dtoa.c"
)
OBJS=()
for src in "${CXX_SOURCES[@]}"; do
  obj="$OBJDIR/$(basename "$src").o"
  "$CXX" $CXXFLAGS $INCLUDES -c "$src" -o "$obj"
  OBJS+=("$obj")
done
for src in "${C_SOURCES[@]}"; do
  obj="$OBJDIR/$(basename "$src").o"
  "$CC" $CFLAGS $INCLUDES -c "$src" -o "$obj"
  OBJS+=("$obj")
done
"$CXX" "${OBJS[@]}" /usr/lib/x86_64-linux-gnu/libcurl.so.4 -lssl -lcrypto -lpthread -ldl -lm \
  -o "$ROOT/tests/sandbox-smoke/sandbox-smoke"
echo "built $ROOT/tests/sandbox-smoke/sandbox-smoke"
