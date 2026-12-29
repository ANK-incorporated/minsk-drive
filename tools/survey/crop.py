# Кусок снимка с сеткой в метрах карты: python3 tools/survey/crop.py <снимок.jpg> x0 z0 x1 z1 <файл.png> [увеличение] [шаг сетки, м]
# Рядом со снимком должен лежать <снимок>.bbox.json с полями x0, z0, x1, z1 (границы в метрах карты; точка снимка квадратная).
import sys, json
from PIL import Image, ImageDraw
img, x0, z0, x1, z1, out = sys.argv[1], *map(float, sys.argv[2:6]), sys.argv[6]; k = float(sys.argv[7]) if len(sys.argv) > 7 else 2; step = float(sys.argv[8]) if len(sys.argv) > 8 else 10
b = json.load(open(img.rsplit('.', 1)[0] + '.bbox.json')); im = Image.open(img).convert('RGB'); px = (b['x1'] - b['x0']) / im.width
c = im.crop((round((x0 - b['x0']) / px), round((z0 - b['z0']) / px), round((x1 - b['x0']) / px), round((z1 - b['z0']) / px)))
c = c.resize((round(c.width * k), round(c.height * k)), Image.LANCZOS); D = ImageDraw.Draw(c); s = k / px
x = (int(x0 // step) + 1) * step
while x < x1: D.line([((x - x0) * s, 0), ((x - x0) * s, c.height)], fill=(255, 255, 0), width=1); D.text(((x - x0) * s + 3, 3), f'{x:g}', fill=(255, 255, 0)); x += step
z = (int(z0 // step) + 1) * step
while z < z1: D.line([(0, (z - z0) * s), (c.width, (z - z0) * s)], fill=(255, 255, 0), width=1); D.text((3, (z - z0) * s + 3), f'{z:g}', fill=(255, 255, 0)); z += step
c.save(out); print(c.size)
