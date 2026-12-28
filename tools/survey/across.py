# Поперечные профили вдоль ломаной оси: где осевая, где край асфальта (по яркости и оттенку) — окнами вдоль пути.
#   python3 tools/survey/across.py <снимок> <запад> <юг> <восток> <север> <s0> <s1> <шаг> <полуширина> x1 z1 x2 z2 [x3 z3 …]
# s отсчитывается от первой точки ломаной (минус — назад по первой прямой, за концом — вперёд по последней).
# Для каждого окна печатает: сдвиг самой яркой линии у оси, затем с каждой стороны профиль «смещение от этой линии: красный/синий»
# через 0,3 м от 4 м наружу. Асфальт — ровный серый (красный ≈ синий); бордюр — узкий светлый пик; газон и грунт — красный заметно больше синего.
import sys, os, math, statistics as st
from PIL import Image
img, lon0, lat0, lon1, lat1, s0, s1, step, half = sys.argv[1], *map(float, sys.argv[2:10]); c = list(map(float, sys.argv[10:])); P = list(zip(c[::2], c[1::2]))
im = Image.open(img).convert('RGB'); W, H = im.size; px = im.load()
D = max((lon1 - lon0) * 65577 / W, (lat1 - lat0) * 111250 / H)
X0, Z0 = ((lon0 + lon1) / 2 - 27.5685) * 65577 - W / 2 * D, -((lat0 + lat1) / 2 - 53.906) * 111250 - H / 2 * D
L = [0.0]
for a, b in zip(P, P[1:]): L.append(L[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
def at(s):
    i = max(0, min(len(P) - 2, max([k for k in range(len(P) - 1) if L[k] <= s] or [0]))); a, b = P[i], P[i + 1]; l = L[i + 1] - L[i]; dx, dz = (b[0] - a[0]) / l, (b[1] - a[1]) / l; u = s - L[i]
    return a[0] + dx * u, a[1] + dz * u, dx, dz
def sample(x, z):
    u, v = (x - X0) / D, (z - Z0) / D
    return px[int(u + 0.5), int(v + 0.5)] if 0 <= u < W - 1 and 0 <= v < H - 1 else None
s = s0
while s < s1:
    prof = {}
    for k in range(int(-half / 0.1), int(half / 0.1) + 1):
        o = k * 0.1; vals = []
        for j in range(int(step / 0.5)):
            x, z, dx, dz = at(s + j * 0.5); q = sample(x - dz * o, z + dx * o)
            if q: vals.append(q)
        if vals: prof[k] = (st.median(v[0] for v in vals), st.median(v[2] for v in vals))
    near = [k for k in prof if abs(k) <= 45]; c0 = max(near, key=lambda k: prof[k][0]) if near else 0
    side = lambda e: ' '.join(f"{abs(d) / 10:.1f}:{prof[c0 + e * d][0]:.0f}/{prof[c0 + e * d][1]:.0f}" for d in range(int(os.environ.get("FROM", 39)), int(half * 10), 3) if c0 + e * d in prof)
    print(f"s {s:.0f}…{s + step:.0f}  яркая линия у оси {c0 / 10:+.1f}\n   слева  {side(-1)}\n   справа {side(1)}"); s += step
