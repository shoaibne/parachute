#!/bin/bash
# Builds the Mac helper for Apple silicon and Intel, in parallel.
set -e; cd "$(dirname "$0")/.."; mkdir -p build/out
for a in arm64 x86_64; do swiftc -O -target $a-apple-macos13.0 native-mac/main.swift native-mac/voice.swift -o build/out/helper-$a & done; wait
lipo -create build/out/helper-arm64 build/out/helper-x86_64 -output build/out/parachute-helper; rm build/out/helper-arm64 build/out/helper-x86_64
codesign -f -s - build/out/parachute-helper 2>/dev/null; lipo -archs build/out/parachute-helper
