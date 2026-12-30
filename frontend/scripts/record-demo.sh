#!/usr/bin/env bash
# Record the demonstration video the landing page plays (issue #77).
#
#   ./scripts/record-demo.sh          record the app with the mock data
#   ./scripts/record-demo.sh FILE     encode FILE instead, e.g. the final cut
#                                     with the Moodle import added
#
# Writes public/demo/milani-demo.webm and public/demo/milani-demo.jpg (the
# poster). Needs ffmpeg on the PATH. The mock data make every take identical,
# so the file changes only when the screens or the script change.
set -euo pipefail
cd "$(dirname "$0")/.."

OUT=public/demo
VIDEO="$OUT/milani-demo.webm"
POSTER="$OUT/milani-demo.jpg"
# The poster is the review screen: what the product is about, at a glance.
POSTER_AT=26

command -v ffmpeg >/dev/null || { echo "ffmpeg not found: install it first" >&2; exit 1; }

if [[ $# -ge 1 ]]; then
  SOURCE=$1
else
  npx playwright test -c playwright.demo.config.ts
  SOURCE=$(find test-results/demo -name video.webm -print -quit)
fi
[[ -f "$SOURCE" ]] || { echo "no video at '$SOURCE'" >&2; exit 1; }

mkdir -p "$OUT"
# VP9 at constant quality, no audio track: screen content compresses well, and
# the landing page must not autoplay sound anyway.
ffmpeg -loglevel error -y -i "$SOURCE" -an -c:v libvpx-vp9 -crf 38 -b:v 0 \
  -row-mt 1 -vf "scale=1280:720" "$VIDEO"
ffmpeg -loglevel error -y -ss "$POSTER_AT" -i "$VIDEO" -frames:v 1 -q:v 4 "$POSTER"

echo "Wrote $VIDEO ($(du -h "$VIDEO" | cut -f1)) and $POSTER"
