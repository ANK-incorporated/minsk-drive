# Увеличенные полосы развёртки с сеткой: bands.py <развёртка.png> <полуширина> <м/точку> <s0> <s1> <выход.png> o0 o1 [o0 o1 …]
# Для развёрток strip-path.py. У strip.py высота растянута вдвое и путь начинается с t0: задать VPX=<м/точку по высоте> и S0=<t0>, тогда s0, s1 — в тех же t.
import sys, os
from PIL import Image, ImageDraw
src, half, P, s0, s1, out = sys.argv[1], float(sys.argv[2]), float(sys.argv[3]), float(sys.argv[4]), float(sys.argv[5]), sys.argv[6]; b = list(map(float, sys.argv[7:])); bands = list(zip(b[::2], b[1::2]))
im = Image.open(src).convert('RGB'); VP = float(os.environ.get('VPX', P)); T0 = float(os.environ.get('S0', 0)); KX, KY = 2, max(1, round(3 * VP / P)); parts = []
for o0, o1 in bands:
    c = im.crop((int((s0 - T0) / P), int((o0 + half) / VP), int((s1 - T0) / P), int((o1 + half) / VP))); c = c.resize((c.size[0] * KX, c.size[1] * KY), Image.LANCZOS); D = ImageDraw.Draw(c, 'RGBA')
    o = int(o0) + 1
    while o < o1:
        y = (o - o0) / VP * KY; D.line([(0, y), (c.size[0], y)], fill=(255, 255, 0, 110 if o % 2 == 0 else 50)); 
        for x in range(0, c.size[0], 400): D.text((x + 3, y - 11), str(o), fill=(255, 255, 0, 255))
        o += 1
    s = int(s0 / 5) * 5 + 5
    while s < s1: x = (s - s0) / P * KX; D.line([(x, 0), (x, c.size[1])], fill=(0, 255, 255, 70)); D.text((x + 3, 2), str(s), fill=(0, 255, 255, 255)); s += 5
    parts.append(c)
res = Image.new('RGB', (parts[0].size[0], sum(p.size[1] for p in parts) + 6 * (len(parts) - 1)), (255, 0, 255)); y = 0
for p in parts: res.paste(p, (0, y)); y += p.size[1] + 6
res.save(out); print(out, res.size)
