# Насколько бордюры игры расходятся с краем асфальта на крупной схеме Яндекса (references/yandex-schema/z20).
#   node tools/survey/kerb-dump.mjs x0 z0 x1 z1 [...] > файл.txt ; python3 tools/survey/schema-kerbs.py файл.txt <сдвиг x> <сдвиг z>
# Сдвиг схемы — тот, что печатает третий слой лупы рядом с участками сети (у площади Победы около −0,45; −1,1 м).
# Для каждого куска бордюра контура или модели ищется край асфальта схемы по нормали (±3 м). Плюс — асфальт схемы шире, чем в игре.
import sys, json, re, os, math
import numpy as np
from PIL import Image
txt = open(sys.argv[1]).read(); sx, sz = float(sys.argv[2]), float(sys.argv[3])
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'references', 'yandex-schema', 'z20'); idx = json.load(open(os.path.join(D, 'index.json'))); cache = {}
def tile(x, z):
    best = None
    for k, v in idx.items():
        u, w = (x - v['x'] - sx) / v['mpp'] + v['w'] / 2, (z - v['z'] - sz) / v['mppz'] + v['h'] / 2
        if 60 < u < v['w'] - 60 and 60 < w < v['h'] - 110:
            m = min(u, v['w'] - u, w, v['h'] - w)
            if best is None or m > best[0]: best = (m, k)
    if not best: return None
    k = best[1]
    if k not in cache:
        a = np.asarray(Image.open(os.path.join(D, k)).convert('RGB')).astype(int); R, G, B = a[..., 0], a[..., 1], a[..., 2]
        cache[k] = (B - R > 12) & (B > 170) & (B < 232) & (R > 130) & (R < 215) & (abs(G - (R + B) // 2) < 14)
    return k
def road(k, x, z):
    v = idx[k]; i, j = int(round((x - v['x'] - sx) / v['mpp'] + v['w'] / 2)), int(round((z - v['z'] - sz) / v['mppz'] + v['h'] / 2))
    return 0 <= i < v['w'] and 0 <= j < v['h'] and cache[k][j, i]
for part in txt.split('== ')[1:]:
    head = part.split('\n')[0]; segs = json.loads(re.search(r'kerbs (\[.*\])', part).group(1)); out = []
    for a, b, c, d, src in segs:
        if not src: continue
        mx, mz = (a + c) / 2, (b + d) / 2; l = math.hypot(c - a, d - b)
        if l < 0.3: continue
        nx, nz = (d - b) / l, -(c - a) / l; k = tile(mx, mz)
        if not k: continue
        # какая сторона нормали — асфальт игры: та, где схема (примерно) тоже дорога в 1,5 м
        if road(k, mx - nx * 1.5, mz - nz * 1.5) and not road(k, mx + nx * 1.5, mz + nz * 1.5): pass
        elif road(k, mx + nx * 1.5, mz + nz * 1.5) and not road(k, mx - nx * 1.5, mz - nz * 1.5): nx, nz = -nx, -nz
        else: continue
        o = -3.0; edge = None; run = 0
        while o < 3.0:  # от дороги наружу: первое место, где асфальт кончается хотя бы на 0,5 м
            if not road(k, mx + nx * o, mz + nz * o):
                if run == 0: first = o
                run += 1
                if run * 0.03 >= 0.5: edge = first; break
            else: run = 0
            o += 0.03
        if edge is not None: out.append((mx, mz, edge))
    if not out: print(head, 'нет точек'); continue
    e = np.array([o[2] for o in out]); print(f'{head}: кусков {len(e)}, медиана {np.median(e):+.2f} м, от {np.percentile(e, 10):+.2f} до {np.percentile(e, 90):+.2f} (10–90 %)')
    for lo in range(0, len(out), max(1, len(out) // 8)): print('    (%.1f, %.1f) %+.2f' % out[lo])
