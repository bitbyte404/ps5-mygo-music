#!/bin/sh
# Apply the plugin sandbox patches to the ps5-react-jvk3r framework tree.
# Usage: ./patches/apply.sh   (run from ~/workspace/work/ps5-mygo)
set -e
cd "$(dirname "$0")/.."
FW=ps5-react-jvk3r
PIN=7a3d8d7
HEAD=$(git -C "$FW" rev-parse HEAD)
if [ "$HEAD" != "$PIN" ]; then
  echo "refusing: framework tree is at $HEAD, expected pin $PIN" >&2
  exit 1
fi
if [ -n "$(git -C "$FW" status --porcelain -- . ':!.deps' 2>/dev/null | grep -v '^?? .deps/')" ]; then
  echo "refusing: framework tree has uncommitted changes (excluding untracked .deps/)" >&2
  git -C "$FW" status --porcelain | head -20 >&2
  exit 1
fi
git -C "$FW" apply --check patches/01-plugin-sandbox-framework.patch
git -C "$FW" apply --check patches/02-plugin-sandbox-new-files.patch
git -C "$FW" apply patches/01-plugin-sandbox-framework.patch
git -C "$FW" apply patches/02-plugin-sandbox-new-files.patch
git -C "$FW" apply --check patches/03-plugin-bridge-abi23.patch
git -C "$FW" apply patches/03-plugin-bridge-abi23.patch
git -C "$FW" apply --check patches/04-sandbox-host-fixes.patch
git -C "$FW" apply patches/04-sandbox-host-fixes.patch
echo "applied to $FW at $PIN:"
git -C "$FW" status --porcelain | grep -v '^?? .deps/'
