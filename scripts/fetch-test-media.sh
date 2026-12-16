#!/usr/bin/env bash
# Downloads two short Creative Commons sample videos for the studio tests and derives a music
# file and a 9:16 clip from them. Usage: scripts/fetch-test-media.sh [dir]
set -euo pipefail
DIR="${1:-testmedia}"
mkdir -p "$DIR/gen"
BASE="https://raw.githubusercontent.com/mediaelement/mediaelement-files/master"
[ -f "$DIR/big_buck_bunny.mp4" ] || curl -fsSL "$BASE/big_buck_bunny.mp4" -o "$DIR/big_buck_bunny.mp4"
[ -f "$DIR/echo-hereweare.mp4" ] || curl -fsSL "$BASE/echo-hereweare.mp4" -o "$DIR/echo-hereweare.mp4"
FF="$(node -e "console.log(require('ffmpeg-static'))")"
"$FF" -y -loglevel error -i "$DIR/big_buck_bunny.mp4" -vn -c:a libmp3lame -q:a 4 "$DIR/gen/bunny-music.mp3"
"$FF" -y -loglevel error -ss 10 -t 12 -i "$DIR/big_buck_bunny.mp4" -vf "crop=ih*9/16:ih,scale=360:640" -c:v libx264 -preset veryfast -c:a aac "$DIR/gen/bunny-portrait.mp4"
echo "Test media ready in $DIR"
