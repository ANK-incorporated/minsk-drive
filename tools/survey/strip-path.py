# Развёртка вдоль ломаной оси (закругление): ось горизонтальна, путь s вправо, правая сторона по ходу внизу.
#   python3 tools/survey/strip-path.py <снимок> <запад> <юг> <восток> <север> <полуширина> <файл.png> <метров на точку> x1 z1 x2 z2 [x3 z3 …]
# s отсчитывается от первой точки. Ось сглаживается (сплайн через точки), нормаль берётся к сглаженной оси:
# на закруглении расстояния поперёк оси верны, вдоль — верны на самой оси. Сверху шкала s через 10 м, сбоку смещение через 4 м.
import sys, math
from PIL import Image, ImageDraw
img, lon0, lat0, lon1, lat1, half = sys.argv[1], *map(float, sys.argv[2:7]); out = sys.argv[7]; px = float(sys.argv[8]); c = list(map(float, sys.argv[9:])); P = list(zip(c[::2], c[1::2]))
im = Image.open(img).convert('RGB'); W, H = im.size
D = max((lon1 - lon0) * 65577 / W, (lat1 - lat0) * 111250 / H)
X0, Z0 = ((lon0 + lon1) / 2 - 27.5685) * 65577 - W / 2 * D, -((lat0 + lat1) / 2 - 53.906) * 111250 - H / 2 * D
def spline(i, u):  # Catmull-Rom между P[i] и P[i+1]
    a, b, c2, d = P[max(i - 1, 0)], P[i], P[i + 1], P[min(i + 2, len(P) - 1)]
    f = lambda k: 0.5 * (2 * b[k] + (c2[k] - a[k]) * u + (2 * a[k] - 5 * b[k] + 4 * c2[k] - d[k]) * u * u + (3 * b[k] - a[k] - 3 * c2[k] + d[k]) * u ** 3)
    return f(0), f(1)
fine = [spline(i, k / 20) for i in range(len(P) - 1) for k in range(20)] + [P[-1]]
S = [0.0]
for a, b in zip(fine, fine[1:]): S.append(S[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
def at(s):
    lo, hi = 0, len(S) - 2
    while lo < hi:
        m = (lo + hi + 1) // 2
        if S[m] <= s: lo = m
        else: hi = m - 1
    a, b = fine[lo], fine[lo + 1]; l = S[lo + 1] - S[lo] or 1; u = (s - S[lo]) / l; dx, dz = (b[0] - a[0]) / l, (b[1] - a[1]) / l
    return a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, dx, dz
w, h = int(S[-1] / px), int(2 * half / px); res = Image.new('RGB', (w, h)); src = im.load(); dst = res.load()
for i in range(w):
    x, z, dx, dz = at(i * px)
    for j in range(h):
        o = -half + j * px; u, v = (x - dz * o - X0) / D, (z + dx * o - Z0) / D
        if 0 <= u < W - 1 and 0 <= v < H - 1: dst[i, j] = src[int(u + 0.5), int(v + 0.5)]
G = ImageDraw.Draw(res)
for s in range(0, int(S[-1]), 10): G.line([(s / px, 0), (s / px, 12)], fill=(255, 255, 0)); G.text((s / px + 2, 0), str(s), fill=(255, 255, 0))
o = math.ceil(-half / 4) * 4
while o < half: y = (o + half) / px; G.line([(0, y), (8, y)], fill=(255, 255, 0)); G.text((10, y - 5), str(int(o)), fill=(255, 255, 0)); o += 4
res.save(out); print(out, res.size, 'длина оси', round(S[-1], 1))
if len(sys.argv) and False: pass
