# Развёртка дороги: снимок вдоль прямой оси, ось горизонтальна, движение «вперёд» — вправо, правая сторона дороги внизу.
#   python3 tools/survey/strip.py <снимок> <запад> <юг> <восток> <север> <cx> <cz> <dx> <dz> <t0> <t1> <полуширина> <файл.png> [метров на точку]
# (cx, cz) — точка оси, (dx, dz) — её направление, t0…t1 — отрезок вдоль оси в метрах. Сверху шкала t через 10 м, сбоку — смещение от оси.
import sys, math
from PIL import Image, ImageDraw
img, lon0, lat0, lon1, lat1, cx, cz, dx, dz, t0, t1, half = sys.argv[1], *map(float, sys.argv[2:13]); out = sys.argv[13]; px = float(sys.argv[14]) if len(sys.argv) > 14 else 0.1
im = Image.open(img).convert('RGB'); W, H = im.size
DX = DZ = max((lon1 - lon0) * 65577 / W, (lat1 - lat0) * 111250 / H)
X0, Z0 = ((lon0 + lon1) / 2 - 27.5685) * 65577 - W / 2 * DX, -((lat0 + lat1) / 2 - 53.906) * 111250 - H / 2 * DZ
l = math.hypot(dx, dz); dx, dz = dx / l, dz / l; nx, nz = -dz, dx
w, h = int((t1 - t0) / px), int(2 * half / px); res = Image.new('RGB', (w, h)); src = im.load(); dst = res.load()
for i in range(w):
    t = t0 + i * px
    for j in range(h):
        o = -half + j * px; x, z = cx + dx * t + nx * o, cz + dz * t + nz * o; u, v = (x - X0) / DX, (z - Z0) / DZ
        if 0 <= u < W - 1 and 0 <= v < H - 1: dst[i, j] = src[int(u + 0.5), int(v + 0.5)]
res = res.resize((w, h * 2), Image.BICUBIC); D = ImageDraw.Draw(res)
t = math.ceil(t0 / 10) * 10
while t < t1: x = (t - t0) / px; D.line([(x, 0), (x, 12)], fill=(255, 255, 0)); D.text((x + 2, 0), str(int(t)), fill=(255, 255, 0)); t += 10
o = math.ceil(-half / 4) * 4
while o < half: y = (o + half) / px * 2; D.line([(0, y), (8, y)], fill=(255, 255, 0)); D.text((10, y - 5), str(int(o)), fill=(255, 255, 0)); o += 4
res.save(out)
