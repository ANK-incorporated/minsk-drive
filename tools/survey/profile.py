# Поперечный профиль цвета вдоль прямой оси: медианы R/G/B через 0,25 м по смещению — читать, где кончается асфальт (серый, R≈B) и начинается плитка, бордюр или газон.
#   python3 tools/survey/profile.py <снимок.jpg> cx cz dx dz t0 t1 o0 o1     (рядом со снимком — .bbox.json; o — плюс вправо по ходу)
import sys, json, math
from PIL import Image
img, cx, cz, dx, dz, t0, t1, o0, o1 = sys.argv[1], *map(float, sys.argv[2:10])
b = json.load(open(img.rsplit('.', 1)[0] + '.bbox.json')); im = Image.open(img).convert('RGB'); px = im.load(); P = (b['x1'] - b['x0']) / im.width
l = math.hypot(dx, dz); dx, dz = dx / l, dz / l; nx, nz = -dz, dx; med = lambda a: sorted(a)[len(a) // 2]
o = o0; out = []
while o <= o1 + 1e-6:
    v = []; t = t0
    while t <= t1:
        i, j = int((cx + dx * t + nx * o - b['x0']) / P), int((cz + dz * t + nz * o - b['z0']) / P)
        if 0 <= i < im.width and 0 <= j < im.height: v.append(px[i, j])
        t += 0.4
    if v: out.append(f'{o:+.2f}:{med([q[0] for q in v])}/{med([q[2] for q in v])}')
    o += 0.25
print(' '.join(out))
