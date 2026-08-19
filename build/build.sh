#!/usr/bin/env bash
# build.sh — compile the FitSync Frida hooks against a PATCHED frida-java-bridge.
#
# WHY THIS EXISTS
# On Android 16 (and Android 13+ that took the Nov-2025 Google Play ART update),
# the `frida` CLI's bundled Java bridge crashes the target app the instant a hook
# calls the original method:
#     JNI ERROR: jobject is an invalid JNI transition frame reference
#         in call to CallNonvirtualVoidMethod
# Root cause: that ART update removed the `copied_methods_offset_` field, so the
# bridge's method-offset detection fails (frida-java-bridge#376 / frida#3700).
# The fix ("Support ART w/o copied_methods_offset_", commit 8487d3d5) is already
# in frida-java-bridge `main` but NOT in the version the frida CLI ships, so we
# compile the hooks against a local copy of the fixed bridge instead.
#
# Pinned bridge: frida-java-bridge @ b38a5b64 (main, 2026), vendored under vendor/.
# Verified on: Pixel 7, Android 16 (CP1A.260405.005, ART APEX 371000140), Magisk 30.7.
#
# Usage:  ./build.sh            # compiles ../NN-*.js  ->  dist/c-NN-*.js
# Then:   PID=$(adb shell pidof com.fitsync.app | tr -d '\r')
#         frida -U -p "$PID" -l dist/c-01-biometric-bypass.js
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
SRC="$(dirname "$HERE")"                       # frida/fitsync (the plain hook scripts)
BRIDGE="$HERE/vendor/frida-java-bridge"
FC="$(command -v frida-compile || echo /home/Karolis/Desktop/android-security-lab/tools/frida/frida-env/bin/frida-compile)"

[ -f "$BRIDGE/package.json" ] || { echo "patched bridge missing at $BRIDGE"; exit 1; }
mkdir -p "$HERE/dist" "$HERE/.work/node_modules"
ln -sfn "$BRIDGE" "$HERE/.work/node_modules/frida-java-bridge"

for f in "$SRC"/0*-*.js "$SRC"/fitsync-all.js; do
  [ -f "$f" ] || continue
  name="$(basename "$f")"
  # prepend the bridge import so the compiled agent binds the PATCHED Java, not
  # the CLI's stale global. The hook body uses Java.* unchanged.
  { echo "import Java from 'frida-java-bridge';"; cat "$f"; } > "$HERE/.work/agent-$name"
  ( cd "$HERE/.work" && "$FC" "agent-$name" -o "$HERE/dist/c-$name" )
  echo "  built dist/c-$name"
done
echo "Done. Load with: frida -U -p \"\$(adb shell pidof com.fitsync.app | tr -d '\\r')\" -l dist/c-01-biometric-bypass.js"
