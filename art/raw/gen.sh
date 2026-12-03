#!/usr/bin/env bash
# Arte dipinta con Codex image_gen (profilo personale). Uso: ./gen.sh <nome> "<prompt>" [ref.png] [sfondo]
# Il primo foglio (style) non ha riferimento; gli altri usano style.png per restare nello stesso stile.
set -uo pipefail
cd "$(dirname "$0")"
NAME="$1"; P="$2"; REF="${3:-style.png}"
BG="${4:-Pure flat solid magenta background (#FF00FF) everywhere around the sprites, no gradient, no ground, no shadows or glow spilling on the background. Sprites well separated from each other with wide magenta gaps.}"
STYLE="Art style: polished hand-painted 2D game art of a premium mobile physics game, cinematic and epic, bold dark navy outlines, chunky readable silhouettes, rich saturated colours, painted cel shading with cyan and hot-magenta neon rim lights as if lit by a stormy neon night. Original designs, not from any existing franchise."
args=(-s workspace-write --skip-git-repo-check "Use your image generation tool to create ONE image and save it as $NAME.png in the current directory. $P $STYLE $BG No text, no letters, no numbers, no logos, no labels. Do not write code, only generate and save the image.")
[ "$REF" != "none" ] && args+=(-i "$REF")
codex exec "${args[@]}" < /dev/null > "log-$NAME.txt" 2>&1
[ -f "$NAME.png" ] && echo "ok $NAME" || echo "FAIL $NAME"
