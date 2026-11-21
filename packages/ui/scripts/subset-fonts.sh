#!/usr/bin/env sh
# Rebuilds packages/ui/fonts from the pinned google/fonts commit (docs/SOURCES.md).
# Dev-only tooling: needs curl and Python's fonttools with brotli
# (`pip install fonttools brotli`). Variable axes are kept; glyphs are
# subset to Latin and Latin Extended. Nothing here runs in the product.
set -eu

COMMIT=8b0a1d0f5983c89bc2b93f1b5fb55f9e252744b5
BASE="https://raw.githubusercontent.com/google/fonts/$COMMIT/ofl"
OUT="$(cd "$(dirname "$0")/../fonts" && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

# Google Fonts' "latin" and "latin-ext" ranges, merged.
UNICODES="U+0000-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1EFF,U+2000-206F,U+20A0-20C0,U+2113,U+2122,U+2191,U+2193,U+2212,U+2215,U+2C60-2C7F,U+A720-A7FF,U+FEFF,U+FFFD"

subset() {
  curl -sSfL -o "$WORK/$2.ttf" "$BASE/$1"
  pyftsubset "$WORK/$2.ttf" --unicodes="$UNICODES" --layout-features='*' \
    --flavor=woff2 --output-file="$OUT/$2.woff2"
}

subset "hankengrotesk/HankenGrotesk%5Bwght%5D.ttf" HankenGrotesk-Variable
subset "newsreader/Newsreader%5Bopsz,wght%5D.ttf" Newsreader-Variable
curl -sSfL -o "$OUT/OFL-HankenGrotesk.txt" "$BASE/hankengrotesk/OFL.txt"
curl -sSfL -o "$OUT/OFL-Newsreader.txt" "$BASE/newsreader/OFL.txt"
