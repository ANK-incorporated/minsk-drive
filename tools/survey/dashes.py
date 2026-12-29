# Штрихи линии разметки вдоль ломаной оси: где линия со смещением o от оси яркая (сплошная, штрихи, разрывы).
#   python3 tools/survey/dashes.py <снимок> <x0> <z0> <метров на точку> <o> x1 z1 x2 z2 [x3 z3 …]
# (x0, z0) — левый верхний угол снимка в метрах карты; o — плюс вправо по ходу. Печатает отрезки пути s. Машины и тени дают ложные разрывы и штрихи.
import sys, math
from PIL import Image
img, X0, Z0, PX, off = sys.argv[1], *map(float, sys.argv[2:6]); c = list(map(float, sys.argv[6:])); P = list(zip(c[::2], c[1::2]))
im = Image.open(img).convert('L'); px = im.load(); W, H = im.size
def smp(x, z):
    u, v = (x - X0) / PX, (z - Z0) / PX; i, j = int(u), int(v)
    if i < 0 or j < 0 or i >= W - 1 or j >= H - 1: return 0
    a, b = u - i, v - j
    return (px[i, j] * (1 - a) + px[i + 1, j] * a) * (1 - b) + (px[i, j + 1] * (1 - a) + px[i + 1, j + 1] * a) * b
L = [0.0]
for a, b in zip(P, P[1:]): L.append(L[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
def at(s, o):
    k = max(0, min(len(P) - 2, next((i for i in range(len(P) - 1) if s < L[i + 1]), len(P) - 2)))
    a, b = P[k], P[k + 1]; l = L[k + 1] - L[k]; d = ((b[0] - a[0]) / l, (b[1] - a[1]) / l); t = s - L[k]
    return a[0] + d[0] * t - d[1] * o, a[1] + d[1] * t + d[0] * o
row = []; s = 0.0
while s <= L[-1]:
    line = max(smp(*at(s, off + e)) for e in (-0.3, -0.15, 0, 0.15, 0.3)); bg = sorted(smp(*at(s, off + e)) for e in (-1.4, -1.1, 1.1, 1.4))[1]
    row.append((s, line - bg)); s += 0.2
out = []; on = None
for s, v in row:
    if v > 14 and on is None: on = s
    if v <= 14 and on is not None: out.append((on, s)); on = None
if on is not None: out.append((on, row[-1][0]))
# склеить разрывы короче 0,5 м
m = []
for a, b in out:
    if m and a - m[-1][1] < 0.5: m[-1] = (m[-1][0], b)
    else: m.append((a, b))
print(f'o {off:+.2f}: ' + ' '.join(f'{a:.1f}–{b:.1f}' for a, b in m if b - a > 0.5))
