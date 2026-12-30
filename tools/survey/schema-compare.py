# Сверка бордюров участков сети со схемой: на сколько край проезжей части схемы дальше (+) или ближе (−) к оси, чем бордюр участка.
#   /data/tools/survey-venv/bin/python tools/survey/schema-compare.py <участки.json из sections-dump.mjs> <имя места лупы> x0 z0 x1 z1 [шаг, м = 5]
# Берёт references/plan/<имя>-schema.png (его кладёт plan.mjs уже со сдвигом), выделяет дорогу (schema-road.py) и по перпендикулярам к оси печатает разницу для каждой стороны.
import sys, json, subprocess, math, os
from shapely.geometry import Polygon, LineString, Point
secs, name, x0, z0, x1, z1 = sys.argv[1], sys.argv[2], *map(float, sys.argv[3:7]); step = float(sys.argv[7]) if len(sys.argv) > 7 else 5
here = os.path.dirname(os.path.abspath(__file__)); png = os.path.join(here, '../../references/plan', name + '-schema.png'); out = '/tmp/' + name + '-road.json'
from PIL import Image
px = (x1 - x0) / Image.open(png).width
subprocess.run([sys.executable, os.path.join(here, 'schema-road.py'), png, str(x0), str(z0), str(px), out], check=True, capture_output=True)
road = Polygon(json.load(open(out))['outer']).buffer(0); edge = road.exterior
for sec in json.load(open(secs)):
    ref = sec['ref']; L = [0.0]
    for a, b in zip(ref, ref[1:]): L.append(L[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
    s0 = -L[sec['zero']]; rows = []
    def kerb(s):
        t = sec['kerb']
        if s <= t[0][0]: return t[0][1], t[0][2]
        for i in range(1, len(t)):
            if s <= t[i][0]: k = (s - t[i - 1][0]) / (t[i][0] - t[i - 1][0]); return t[i - 1][1] + (t[i][1] - t[i - 1][1]) * k, t[i - 1][2] + (t[i][2] - t[i - 1][2]) * k
        return t[-1][1], t[-1][2]
    u = step / 2
    while u < L[-1]:
        k = max(i for i in range(len(L) - 1) if L[i] <= u); a, b = ref[k], ref[k + 1]; l = L[k + 1] - L[k]; d = ((b[0] - a[0]) / l, (b[1] - a[1]) / l); p = (a[0] + d[0] * (u - L[k]), a[1] + d[1] * (u - L[k])); n = (-d[1], d[0])
        if x0 + 6 < p[0] < x1 - 6 and z0 + 6 < p[1] < z1 - 6 and road.contains(Point(p)):
            kl, kr = kerb(s0 + u); res = []
            for side, kd in ((-1, kl), (1, kr)):
                ray = LineString([p, (p[0] + n[0] * side * 30, p[1] + n[1] * side * 30)]); hit = ray.intersection(edge)
                pts = [hit] if hit.geom_type == 'Point' else list(getattr(hit, 'geoms', []))
                dist = min((Point(p).distance(q) for q in pts if q.geom_type == 'Point'), default=None)
                res.append(None if dist is None else dist - kd)
            rows.append((s0 + u, res))
        u += step
    if rows: print(sec['id'] + ':  ' + '  '.join(f"{s:.0f}:{'—' if a is None else f'{a:+.1f}'}/{'—' if b is None else f'{b:+.1f}'}" for s, (a, b) in rows))
