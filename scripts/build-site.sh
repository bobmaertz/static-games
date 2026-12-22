#!/usr/bin/env bash
# Collect only what the public site serves into dist/: the root page, each
# <game>/index.html with its cover.png, and the headers file. A new game folder needs no change here.
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf dist && mkdir dist
cp index.html dist/
cp _headers dist/
for page in */index.html; do
  [[ "$page" == dist/* || "$page" == node_modules/* ]] && continue
  mkdir -p "dist/$(dirname "$page")"
  cp "$page" "dist/$page"
  if [[ -f "$(dirname "$page")/cover.png" ]]; then cp "$(dirname "$page")/cover.png" "dist/$(dirname "$page")/"; fi
done
find dist -type f | sort
