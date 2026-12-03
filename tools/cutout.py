# /// script
# dependencies = ["pillow", "numpy", "scipy"]
# ///
"""Ritaglia gli sprite da un foglio Codex su fondo a tinta unita (verde o magenta).
Uso: uv run tools/cutout.py <foglio.png> <cartella_uscita> <prefisso> [--max 256] [--key auto|green|magenta]
Scontorna il fondo, toglie l'alone di colore, separa gli sprite (unendo i pezzi vicini), li ordina
per righe e da sinistra a destra, salva <prefisso>-<n>.png ritagliati e ridotti a --max px di lato."""
import sys, json, argparse
import numpy as np
from PIL import Image
from scipy import ndimage

ap = argparse.ArgumentParser()
ap.add_argument("src"); ap.add_argument("out"); ap.add_argument("prefix")
ap.add_argument("--max", type=int, default=256)
ap.add_argument("--scale", type=float, default=0, help="scala uniforme per tutto il foglio (vince su --max)")
ap.add_argument("--key", default="auto")
ap.add_argument("--merge", type=int, default=18, help="distanza in px per unire pezzi vicini")
ap.add_argument("--min", type=int, default=1500, help="area minima di uno sprite")
a = ap.parse_args()

im = np.asarray(Image.open(a.src).convert("RGB")).astype(np.float32)
H, W, _ = im.shape
border = np.concatenate([im[0], im[-1], im[:, 0], im[:, -1]])
key = np.median(border, axis=0) if a.key == "auto" else np.array([0, 255, 0] if a.key == "green" else [255, 0, 255], np.float32)
r, g, b = im[..., 0], im[..., 1], im[..., 2]
if key[1] > key[0]:  # verde: quanto il verde domina sugli altri canali
    dom = g - np.maximum(r, b)
else:  # magenta: quanto rosso e blu dominano sul verde
    dom = np.minimum(r, b) - g
alpha = np.clip(1.0 - (dom - 40) / (150 - 40), 0, 1)
# toglie l'alone: riporta il canale dominante al massimo degli altri
out = im.copy()
if key[1] > key[0]:
    out[..., 1] = np.minimum(g, np.maximum(r, b) + 12)
else:
    # magenta: abbassa rosso e blu dove superano il verde (alone sui bordi)
    spill = np.clip(np.minimum(r, b) - g - 20, 0, None) * 0.6
    out[..., 0] = r - spill
    out[..., 2] = b - spill
mask = alpha > 0.5
lab, n = ndimage.label(ndimage.binary_dilation(mask, iterations=a.merge))
objs = ndimage.find_objects(lab)
boxes = []
for i, sl in enumerate(objs):
    area = int((mask[sl] & (lab[sl] == i + 1)).sum())
    if area < a.min:
        continue
    boxes.append((sl, i + 1))
# ordina per riga (centro y raggruppato) poi per x
cy = lambda s: (s[0].start + s[0].stop) / 2
boxes.sort(key=lambda t: cy(t[0]))
rows, cur = [], []
for t in boxes:
    if cur and cy(t[0]) - cy(cur[-1][0]) > H * 0.18:
        rows.append(cur); cur = []
    cur.append(t)
if cur: rows.append(cur)
ordered = [t for row in rows for t in sorted(row, key=lambda t: t[0][1].start)]
rgba = np.dstack([np.clip(out, 0, 255), alpha * 255]).astype(np.uint8)
meta = []
for k, (sl, lid) in enumerate(ordered):
    keep = (lab == lid)
    crop = rgba[sl].copy()
    crop[..., 3] = np.where(keep[sl], crop[..., 3], 0)
    ys, xs = np.nonzero(crop[..., 3] > 8)
    crop = crop[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    img = Image.fromarray(crop, "RGBA")
    s = a.scale if a.scale else min(1.0, a.max / max(img.size))
    if s != 1:
        img = img.resize((max(1, round(img.width * s)), max(1, round(img.height * s))), Image.LANCZOS)
    name = f"{a.prefix}-{k}.png"
    img.save(f"{a.out}/{name}", optimize=True)
    meta.append({"name": name, "w": img.width, "h": img.height, "src": [int(sl[1].start), int(sl[0].start)]})
print(json.dumps(meta))
