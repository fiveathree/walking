"""Crop old 1:1000 survey sheets to model coordinates and draw the current model on top.

Usage: python -X utf8 tools/oldmap.py <folder with HP1C-*.zip> <model.dae> <x0> <x1> <z0> <z1> <out.png> [pixels per metre]
Needs numpy and Pillow. Writes <out.png> (map + model outlines + piece ids) and <out>-clean.png (map only).
The sheets themselves stay out of the repo.
"""
import io, re, sys, zipfile, pathlib, numpy as np
from PIL import Image, ImageDraw
Image.MAX_IMAGE_PIXELS = None
OE, ON = 837551.25, 822452.5   # HK1980 grid of the model origin, fitted to towers that have not changed since 1995
FRAME = {'11NW10B': (836750, 822200), '11NW10D': (836750, 821600), '11NW15A': (836000, 821000)}  # SW corner; sheets are 750 x 600 m

folder, dae = pathlib.Path(sys.argv[1]), sys.argv[2]
x0, x1, z0, z1 = map(float, sys.argv[3:7]); out = pathlib.Path(sys.argv[7]); s = float(sys.argv[8]) if len(sys.argv) > 8 else 4

page = Image.new('L', (int((x1 - x0) * s), int((z1 - z0) * s)), 255); used = []
for zp in sorted(folder.glob('HP1C-*.zip')):
    e0, n0 = FRAME[zp.stem.split('-')[1]]
    a, b = max(x0 + OE, e0), min(x1 + OE, e0 + 750); t, u = min(ON - z0, n0 + 600), max(ON - z1, n0)
    if b <= a or t <= u: continue
    with zipfile.ZipFile(zp) as z:
        w = [float(v) for v in z.read(zp.stem + '.tfw').split()]
        im = Image.open(io.BytesIO(z.read(zp.stem + '.tif'))).convert('L')
    px, py = lambda e: int((e - w[4]) / w[0]), lambda n: int((n - w[5]) / w[3])
    part = im.crop((px(a), py(t), px(b), py(u))).resize((int((b - a) * s), int((t - u) * s)), Image.LANCZOS)
    page.paste(part, (int((a - OE - x0) * s), int((ON - t - z0) * s))); used.append(zp.stem)
if not used: sys.exit('No sheet covers this area. Check the coordinates, or download the sheet for it (see PLAN-1990s.md).')
page.save(out.with_name(out.stem + '-clean.png'))

img = page.convert('RGB'); d = ImageDraw.Draw(img); D = open(dae, encoding='utf-8').read()
at = lambda p: ((p[0] - x0) * s, (-p[1] - z0) * s)
for m in re.finditer(r'<geometry id="(g\d+)" name="((?:osm|overture|bridge)-[^"]+)"', D):
    G = D[m.end():D.index('</geometry>', m.end())]
    i = G.index('>', G.index('<float_array')); P = np.array(G[i + 1:G.index('<', i)].split(), float).reshape(-1, 3)
    if P[:, 0].max() < x0 or P[:, 0].min() > x1 or -P[:, 1].min() < z0 or -P[:, 1].max() > z1: continue
    I = np.concatenate([np.array(t[t.index('<p>') + 3:t.index('</p>')].split(), int) for t in G.split('<triangles')[1:]]).reshape(-1, 3)
    n = np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]]); up = n[:, 2] > .9 * np.linalg.norm(n, axis=1)
    edges = {}
    for t in I[up]:
        for a, b in ((0, 1), (1, 2), (2, 0)):
            k = tuple(sorted((tuple(P[t[a]].round(2)), tuple(P[t[b]].round(2))))); edges[k] = edges.get(k, 0) + 1
    col = (210, 20, 20) if m[2].startswith('bridge') else (0, 90, 230)
    for (a, b), c in edges.items():
        if c == 1: d.line([at(a), at(b)], fill=col, width=2)
    d.text(at((P[:, 0].min() / 2 + P[:, 0].max() / 2, P[:, 1].min() / 2 + P[:, 1].max() / 2)), m[1], fill=(200, 0, 160))
img.save(out); print('sheets:', ', '.join(used), '->', out)
