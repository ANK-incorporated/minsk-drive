# Черновик ширины тротуара участка сети и лист для сверки его со снимком.
#   node tools/survey/sections-dump.mjs <участки.json>            (один раз: участки числами)
#   node tools/survey/esri.mjs <имя> x0 z0 x1 z1 0.2              (снимок с запасом 60 м вокруг участка)
#   /data/tools/survey-venv/bin/python tools/survey/walk-draft.py <участки.json> <id участка> references/<имя>.jpg <папка для листов> [walk.json]
# Черновик: от грани бордюра луч наружу через 2 м пути до первой стены дома, газона или воды карты (не дальше 35 м).
# Листы: развёртка снимка вдоль оси (путь s вправо, справа по ходу — внизу), окна по 110 м; голубая линия — бордюр, жёлтая — край плитки
# из черновика (у стены дома), зелёная — у газона карты, красная — упёрлась в потолок. Если пятым аргументом дан walk.json
# ({"left": [[s, от, до], …], "right": […]}), вместо черновика рисуется он (белым) — так проверяется записанная таблица.
import sys, json, math, os
from PIL import Image, ImageDraw
from shapely.geometry import Polygon, LineString
from shapely.strtree import STRtree

secs, sid, shot, outdir = sys.argv[1:5]; given = json.load(open(sys.argv[5])) if len(sys.argv) > 5 else None
sec = next(s for s in json.load(open(secs)) if s['id'] == sid); ref = sec['ref']; zero = sec.get('zero') or 0
seg = lambda a, b: math.hypot(b[0] - a[0], b[1] - a[1])
start = -sum(seg(ref[i], ref[i + 1]) for i in range(zero)); total = sum(seg(ref[i], ref[i + 1]) for i in range(len(ref) - 1)); end = start + total
def point(s):
    s0 = start
    for i in range(1, len(ref)):
        a, b = ref[i - 1], ref[i]; l = seg(a, b)
        if s <= s0 + l or i == len(ref) - 1:
            d = ((b[0] - a[0]) / l, (b[1] - a[1]) / l); t = s - s0; return (a[0] + d[0] * t, a[1] + d[1] * t), (-d[1], d[0])
        s0 += l
def kerb(s):
    k = sec['kerb']
    if s <= k[0][0]: return k[0][1], k[0][2]
    for a, b in zip(k, k[1:]):
        if s <= b[0]: t = (s - a[0]) / ((b[0] - a[0]) or 1); return a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t
    return k[-1][1], k[-1][2]

m = json.load(open(os.path.join(os.path.dirname(__file__), '../../public/minsk.json')))
shapes, kinds = [], []
for b in m['buildings']:
    if len(b['outer']) >= 3 and (b.get('min') or 0) < 3: shapes.append(Polygon(b['outer']).buffer(0)); kinds.append('wall')
for a in m['areas']:
    if a['kind'] in ('grass', 'park', 'wood', 'pitch', 'water') and len(a['outer']) >= 3: shapes.append(Polygon(a['outer']).buffer(0)); kinds.append('green')
tree = STRtree(shapes); CAP = 35.0

def ray(s, side):
    p, n = point(s); l, r = kerb(s); k = r if side == 'right' else -l; sg = 1 if side == 'right' else -1
    a = (p[0] + n[0] * k, p[1] + n[1] * k); b = (a[0] + n[0] * sg * CAP, a[1] + n[1] * sg * CAP); line = LineString([a, b]); best, what = CAP, 'cap'
    for i in tree.query(line):
        g = shapes[int(i)].intersection(line)
        if g.is_empty: continue
        d = min(math.hypot(x - a[0], y - a[1]) for x, y in (g.coords if g.geom_type == 'LineString' else [c for q in getattr(g, 'geoms', []) for c in getattr(q, 'coords', [])]) or [b])
        if d < best: best, what = d, kinds[int(i)]
    return best, what

draft = {}
for side in ('left', 'right'):
    rows = []; s = math.ceil(start)
    while s <= end: rows.append((s, *ray(s, side))); s += 2
    draft[side] = rows
    # короткая сводка: отрезки с почти постоянной шириной
    out, a = [], 0
    for i in range(1, len(rows) + 1):
        if i == len(rows) or abs(rows[i][1] - rows[a][1]) > 1.0 or rows[i][2] != rows[a][2]:
            w = sorted(r[1] for r in rows[a:i]); out.append(f"{rows[a][0]}…{rows[i - 1][0]}: {w[len(w) // 2]:.1f} ({rows[a][2]})"); a = i
    print(side, '|', '; '.join(out))

# Развёртка снимка
bb = json.load(open(shot.replace('.jpg', '.bbox.json'))); im = Image.open(shot).convert('RGB'); W, H = im.size
DX = max((bb['east'] - bb['west']) * 65577 / W, (bb['north'] - bb['south']) * 111250 / H)
X0 = ((bb['west'] + bb['east']) / 2 - 27.5685) * 65577 - W / 2 * DX; Z0 = -((bb['south'] + bb['north']) / 2 - 53.906) * 111250 - H / 2 * DX
PX, HALF, WIN = 0.2, 50, 110; src = im.load(); os.makedirs(outdir, exist_ok=True)
def interp(rows, s):
    if not rows or s < rows[0][0] or s > rows[-1][0]: return None
    for a, b in zip(rows, rows[1:]):
        if s <= b[0]: t = (s - a[0]) / ((b[0] - a[0]) or 1); return a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t
    return rows[-1][1], rows[-1][2]
s0 = start
while s0 < end:
    s1 = min(end, s0 + WIN); w, h = int((s1 - s0) / PX), int(2 * HALF / PX); res = Image.new('RGB', (w, h)); dst = res.load()
    for i in range(w):
        p, n = point(s0 + i * PX)
        for j in range(h):
            o = -HALF + j * PX; u, v = (p[0] + n[0] * o - X0) / DX, (p[1] + n[1] * o - Z0) / DX
            if 0 <= u < W - 1 and 0 <= v < H - 1: dst[i, j] = src[int(u + 0.5), int(v + 0.5)]
    K = 2; res = res.resize((w * K, h * K), Image.BICUBIC); D = ImageDraw.Draw(res); Y = lambda o: (o + HALF) / PX * K; X = lambda s: (s - s0) / PX * K
    t = math.ceil(s0 / 10) * 10
    while t < s1: D.line([(X(t), 0), (X(t), h * K)], fill=(90, 90, 0)); D.text((X(t) + 2, 2), str(int(t)), fill=(255, 255, 0)); t += 10
    for o in range(-45, 50, 5): D.line([(0, Y(o)), (w * K, Y(o))], fill=(70, 70, 0)); D.text((2, Y(o) - 11), str(o), fill=(255, 255, 0))
    s = s0
    while s < s1 - 0.5:
        l, r = kerb(s); l2, r2 = kerb(s + 2)
        D.line([(X(s), Y(-l)), (X(s + 2), Y(-l2))], fill=(0, 255, 255), width=1); D.line([(X(s), Y(r)), (X(s + 2), Y(r2))], fill=(0, 255, 255), width=1)
        for side, sg, ka, kb in (('left', -1, l, l2), ('right', 1, r, r2)):
            if given:
                a, b = interp(given.get(side) or [], s), interp(given.get(side) or [], s + 2)
                if a and b:
                    for q in (0, 1):
                        if a[1] > a[0] or b[1] > b[0]: D.line([(X(s), Y(sg * (ka + a[q]))), (X(s + 2), Y(sg * (kb + b[q])))], fill=(255, 255, 255), width=2)
            else:
                a = next((x for x in draft[side] if x[0] >= s), None)
                if a: D.line([(X(s), Y(sg * (ka + a[1]))), (X(s + 2), Y(sg * (kb + a[1])))], fill={'wall': (255, 230, 0), 'green': (0, 255, 0), 'cap': (255, 0, 0)}[a[2]], width=2)
        s += 2
    name = os.path.join(outdir, f"{sid}-walk-s{int(round(s0)):04d}.jpg"); res.save(name, quality=88); print(name); s0 = s1
