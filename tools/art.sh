#!/usr/bin/env bash
# Sprite da art/raw (fogli Codex, art/raw/all.sh) a public/art. Rifallo dopo aver rigenerato un foglio.
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf art/cut && mkdir -p art/cut public/art
cut(){ uv run -q tools/cutout.py "art/raw/$1.png" art/cut "$1" --scale "$2" --merge "$3" --key magenta >/dev/null; }
cut mecha 0.42 12; cut kaiju 0.36 30; cut boss 0.5 40
[ -f art/raw/sling.png ] && cut sling 0.4 60
c(){ cp "art/cut/$1.png" "public/art/$2.png"; }
c mecha-0 recluta; c mecha-1 sciame; c mecha-2 saetta; c mecha-3 ordigno; c mecha-4 cargo; c mecha-5 falce; c mecha-6 titano
c kaiju-0 k0; c kaiju-1 k1; c kaiju-2 k2; c kaiju-3 k0h; c kaiju-4 k1h; c kaiju-5 k0x; c kaiju-6 k1x; c kaiju-7 k2x
c boss-0 boss1; c boss-1 boss2
[ -f art/cut/sling-0.png ] && c sling-0 sling
# fondali: jpg leggeri
for b in back1 back2; do
  [ -f "art/raw/$b.png" ] && uv run -q --with pillow python -c "from PIL import Image; im=Image.open('art/raw/$b.png').convert('RGB'); im.thumbnail((1800,1800)); im.save('public/art/$b.jpg', quality=82)"
done
uv run -q --with pillow python -c "from PIL import Image; im=Image.open('art/raw/style.png').convert('RGB'); im.thumbnail((1400,1400)); im.save('public/art/key.jpg', quality=80)"
ls -la public/art
