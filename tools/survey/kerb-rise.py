# Край асфальта у бордюра вдоль участка сети: для окон по пути печатает, на каком расстоянии от опорной линии яркость поднимается над асфальтом
# (светлый бордюрный камень или плитка) — слева и справа. Камень, освещённый сбоку, начинается у самой грани; с теневой стороны грань примерно на 0,2 м ближе к оси.
#   python3 tools/survey/kerb-rise.py <снимок.jpg> <участки.json> <id участка> [окно, м = 20] [от, м от оси = 9.5]
import sys, json, math
from PIL import Image
img, secs, sid = sys.argv[1:4]; win = float(sys.argv[4]) if len(sys.argv) > 4 else 20; o0 = float(sys.argv[5]) if len(sys.argv) > 5 else 9.5
b = json.load(open(img.rsplit('.', 1)[0] + '.bbox.json')); im = Image.open(img).convert('L'); px = im.load(); P = (b['x1'] - b['x0']) / im.width
sec = next(s for s in json.load(open(secs)) if s['id'] == sid); ref = sec['ref']; L = [0.0]
for a, c in zip(ref, ref[1:]): L.append(L[-1] + math.hypot(c[0] - a[0], c[1] - a[1]))
s0 = -L[sec['zero']]; med = lambda v: sorted(v)[len(v) // 2]
def at(u, o):
    k = max(i for i in range(len(L) - 1) if L[i] <= u); a, c = ref[k], ref[k + 1]; l = L[k + 1] - L[k]; d = ((c[0] - a[0]) / l, (c[1] - a[1]) / l)
    return a[0] + d[0] * (u - L[k]) - d[1] * o, a[1] + d[1] * (u - L[k]) + d[0] * o
u = 0.0
while u + win <= L[-1] + 0.01:
    res = []
    for side in (-1, 1):
        prof = []; o = o0
        while o <= o0 + 5:
            v = []
            for k in range(int(win / 0.4)):
                x, z = at(u + k * 0.4, o * side); i, j = int((x - b['x0']) / P), int((z - b['z0']) / P)
                if 0 <= i < im.width and 0 <= j < im.height: v.append(px[i, j])
            prof.append((o, med(v) if v else None)); o += 0.1
        if any(q is None for _, q in prof): res.append('  —  '); continue
        base = med([q for o, q in prof if o < o0 + 1.2]); hit = next((o for (o, q), (_, q2) in zip(prof, prof[2:]) if q > base + 10 and q2 > base + 10), None)
        res.append(f'{hit:5.1f}' if hit else '  ?  ')
    print(f's {s0 + u:6.1f}…{s0 + u + win:6.1f}  слева {res[0]}  справа {res[1]}'); u += win
