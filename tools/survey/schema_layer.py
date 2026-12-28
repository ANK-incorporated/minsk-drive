# Третий слой лупы: схема Яндекса из references/yandex-schema, приведённая к метрам карты. Вызывается из plan.mjs:
#   python3 tools/survey/schema_layer.py <папка plan> <имя> <x0> <z0> <x1> <z1> <метров на точку> <контуры участков.json>
# Снимок схемы точен по масштабу и северу, неверен только сдвиг из index.json: он находится подгонкой границы асфальта схемы
# к краям участков сети (они измерены по спутнику) рядом с запрошенным местом.
# Сами улицы на схеме местами сдвинуты на 1–1,5 м (Захарова): со схемы брать форму, место — по линиям, сверенным со спутником.
import sys, os, json, math
import numpy as np
from PIL import Image, ImageDraw
out, name, x0, z0, x1, z1, px = sys.argv[1], sys.argv[2], *map(float, sys.argv[3:8]); outlines = json.load(open(sys.argv[8]))
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'references', 'yandex-schema')
sets = [os.path.join(D, 'z20'), D]  # крупные снимки, если есть, важнее
cx, cz = (x0 + x1) / 2, (z0 + z1) / 2; pick = None
for d in sets:
    if not os.path.exists(os.path.join(d, 'index.json')): continue
    idx = json.load(open(os.path.join(d, 'index.json')))
    inside = [(abs(v['x'] - cx) / (v['w'] * v['mpp']) + abs(v['z'] - cz) / (v['h'] * v.get('mppz', v['mpp'])), k, v) for k, v in idx.items() if abs(v['x'] - cx) < v['w'] * v['mpp'] / 2 - (x1 - x0) / 2 + 1 and abs(v['z'] - cz) < v['h'] * v.get('mppz', v['mpp']) / 2 - (z1 - z0) / 2 + 1]
    if inside: _, key, tile = min(inside); pick = d; break
if not pick: print('схема: нет снимка, который накрывает место целиком'); sys.exit(0)
im = Image.open(os.path.join(pick, key)).convert('RGB'); a = np.asarray(im).astype(int); H, W, _ = a.shape; m = tile['mpp']
mz = tile.get('mppz', m * 1.001753)  # по z точка чуть крупнее: проекция Яндекса на эллипсоиде, а метры карты — 65577 и 111250 на градус (замер сессии разметки)
R, G, B = a[..., 0], a[..., 1], a[..., 2]
road = (B - R > 12) & (B > 170) & (B < 232) & (R > 130) & (R < 215) & (abs(G - (R + B) // 2) < 14)
# Сдвиг ищется по краям участков сети рядом с самим местом (±15 м): объекты схемы сдвинуты относительно спутника каждый по-своему, до 1,5 м,
# поэтому общий сдвиг на весь снимок даёт ошибку около метра, а местный — совмещает схему с тем, что уже измерено здесь
saved = {}
forced = os.environ.get('SCHEMA_SHIFT')  # «dx,dz» — взять сдвиг, найденный в соседнем месте (например, для куска кольца, рядом с которым нет участков сети)
if forced: shift = np.array(list(map(float, forced.split(',')))); print(f'схема {name}: сдвиг задан: {shift[0]:+.2f}, {shift[1]:+.2f} м')
else:
    non = ~road; solid = non.copy()
    for dy in range(-2, 3):
        for dx in range(-2, 3): solid &= np.roll(np.roll(non, dy, 0), dx, 1)
    near = np.zeros_like(road)
    for dy in range(-3, 4):
        for dx in range(-3, 4): near |= np.roll(np.roll(solid, dy, 0), dx, 1)
    inner = road.copy()
    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)): inner &= np.roll(np.roll(road, dy, 0), dx, 1)
    ys, xs = np.nonzero(road & near & ~inner); tx, tz = tile['x'] - W / 2 * m, tile['z'] - H / 2 * mz
    P = np.stack([xs * m + tx, ys * mz + tz], 1); T = []
    for ring in outlines:
        for i in range(len(ring)):
            p, q = np.array(ring[i]), np.array(ring[(i + 1) % len(ring)]); n = max(1, int(np.linalg.norm(q - p) / 0.5))
            T += [p + (q - p) * k / n for k in range(n)]
    T = np.array([t for t in T if x0 - 15 < t[0] < x1 + 15 and z0 - 15 < t[1] < z1 + 15]); P = P[(P[:, 0] > x0 - 18) & (P[:, 0] < x1 + 18) & (P[:, 1] > z0 - 18) & (P[:, 1] < z1 + 18)]; t = np.zeros(2); count = 0
    if len(T) > 50:
        P = P[::max(1, len(P) // 4000)]
        for it in range(25):
            M = P + t; dist = np.empty(len(M)); j = np.empty(len(M), int)
            for s in range(0, len(M), 1000): Dm = np.linalg.norm(M[s:s + 1000, None, :] - T[None, :, :], axis=2); j[s:s + 1000] = Dm.argmin(1); dist[s:s + 1000] = Dm.min(1)
            sel = dist < max(1.0, 4.0 - it * 0.3); count = int(sel.sum())
            if count < 30: break
            t += np.median(T[j[sel]] - M[sel], axis=0)
        rms = float(np.sqrt((dist[sel] ** 2).mean())) if count >= 30 else None
    else: rms = None
    if rms is None or count < 60: print(f'схема {name}: рядом мало краёв участков сети (точек {count}) — местный сдвиг не найден, взят из index.json: возможна ошибка до 3 м'); t = np.zeros(2)
    else: print(f'схема {name}: местный сдвиг {t[0]:+.2f}, {t[1]:+.2f} м по {count} точкам, среднеквадратичное {rms:.2f} м')
    shift = t
tx, tz = tile['x'] - W / 2 * m + shift[0], tile['z'] - H / 2 * mz + shift[1]
w, h = round((x1 - x0) / px), round((z1 - z0) / px)
warp = im.transform((w, h), Image.AFFINE, (px / m, 0, (x0 - tx) / m, 0, px / mz, (z0 - tz) / mz), Image.BICUBIC)
def grid(pic):
    d = ImageDraw.Draw(pic); x = (int(x0) // 10 + 1) * 10
    while x < x1: u = (x - x0) / px; d.line([(u, 0), (u, h)], fill=(255, 170, 0)); d.text((u + 3, 3), str(x), fill=(190, 100, 0)); x += 10
    z = (int(z0) // 10 + 1) * 10
    while z < z1: v = (z - z0) / px; d.line([(0, v), (w, v)], fill=(255, 170, 0)); d.text((3, v + 3), str(z), fill=(190, 100, 0)); z += 10
    return pic
grid(warp.copy()).save(os.path.join(out, name + '-schema.png'))
g = os.path.join(out, name + '-game.png')
if os.path.exists(g): grid(Image.blend(Image.open(g).convert('RGB').resize((w, h)), warp, 0.5)).save(os.path.join(out, name + '-game-schema.jpg'), quality=90)
