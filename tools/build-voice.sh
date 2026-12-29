#!/usr/bin/env bash
# Rebuild only when changing the browser voice. Requires Git, CMake 3.31,
# Ninja, a native C compiler and an active Emscripten 4.0.23 environment.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
dest="$root/src/voice/vendor"
licenses="$root/public/licenses"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cd "$work"
git clone --quiet --depth 1 --branch 1.52.0 https://github.com/espeak-ng/espeak-ng.git
test "$(git -C espeak-ng rev-parse HEAD)" = 4870adfa25b1a32b4361592f1be8a40337c58d6c
options=(-G Ninja -DCMAKE_BUILD_TYPE=MinSizeRel -DBUILD_SHARED_LIBS=OFF -DUSE_MBROLA=OFF -DUSE_LIBSONIC=OFF -DUSE_LIBPCAUDIO=OFF -DUSE_KLATT=OFF -DUSE_SPEECHPLAYER=OFF -DUSE_ASYNC=OFF -DSONIC_LIB=OFFLINE -DSONIC_INC=OFFLINE)
cmake -S espeak-ng -B native "${options[@]}"
cmake --build native --parallel 4 --target espeak-ng-data/en_dict espeak-ng-data/fi_dict
# Include wchar before the upstream wctype shim defines its aliases.
emcmake cmake -S espeak-ng -B wasm "${options[@]}" \
  -DCMAKE_C_FLAGS="-flto -include wchar.h -ffile-prefix-map=$PWD=." \
  -DCMAKE_INSTALL_PREFIX=/synth
cmake --build wasm --parallel 4 --target espeak-ng
data=native/espeak-ng-data
mkdir -p lean/lang/gmw lean/lang/urj "$dest" "$licenses"
for file in en_dict fi_dict phondata phonindex phontab intonations; do cp "$data/$file" lean/; done
cp "$data/lang/gmw/en" "$data/lang/gmw/en-US" lean/lang/gmw/
cp "$data/lang/urj/fi" lean/lang/urj/
for license in COPYING COPYING.APACHE COPYING.BSD2 COPYING.UCD; do
  cp "espeak-ng/$license" "$licenses/espeak-ng-$license.txt"
done
emcc -Oz -flto -Iespeak-ng/src/include "$root/tools/robot.c" \
  wasm/src/libespeak-ng/libespeak-ng.a wasm/src/ucd-tools/libucd.a \
  -o "$dest/robot.mjs" --no-entry -sMODULARIZE=1 -sEXPORT_ES6=1 \
  -sENVIRONMENT=worker -sEXPORT_NAME=createRobot \
  -sEXPORTED_RUNTIME_METHODS=HEAPU8,HEAP16 -sALLOW_MEMORY_GROWTH=1 \
  -sDYNAMIC_EXECUTION=0 -sFILESYSTEM=1 --embed-file lean@/synth/espeak-ng-data

chmod 644 "$dest/robot.wasm" "$dest/robot.mjs"
