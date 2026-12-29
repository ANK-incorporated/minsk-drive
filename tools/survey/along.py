# Поперечные линии (стоп-линия, края перехода) вдоль прямой оси: яркость полосы o0…o1 от оси через 0,1 м пути.
#   python3 tools/survey/along.py <снимок> <x0> <z0> <метров на точку> <cx> <cz> <dx> <dz> <t0> <t1> <o0> <o1>
# (x0, z0) — левый верхний угол снимка в метрах карты; печатает места, где яркость заметно выше асфальта.
import sys, math
from PIL import Image
img, X0, Z0, PX, cx, cz, dx, dz, t0, t1, o0, o1 = sys.argv[1], *map(float, sys.argv[2:13])
im = Image.open(img).convert('L'); px = im.load(); W, H = im.size
l = math.hypot(dx, dz); dx, dz = dx / l, dz / l; nx, nz = -dz, dx
def s(x, z):
    u, v = (x - X0) / PX, (z - Z0) / PX; i, j = int(u), int(v)
    if i < 0 or j < 0 or i >= W - 1 or j >= H - 1: return 0
    a, b = u - i, v - j
    return (px[i, j] * (1 - a) + px[i + 1, j] * a) * (1 - b) + (px[i, j + 1] * (1 - a) + px[i + 1, j + 1] * a) * b
t = t0; row = []
while t <= t1:
    vals = []; o = o0
    while o <= o1: vals.append(s(cx + dx * t + nx * o, cz + dz * t + nz * o)); o += 0.2
    vals.sort(); row.append((t, sum(vals[len(vals)//4: 3*len(vals)//4]) / (len(vals)//2))); t += 0.1
base = sorted(v for _, v in row)[len(row)//3]
for t, v in row:
    if v - base > 12: print(f'{t:8.1f} {v - base:5.0f} ' + '#' * int((v - base) / 4))
