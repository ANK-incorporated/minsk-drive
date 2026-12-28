// Схема кусков бордюра (красный — контур или модель, синий — лента) и контуров асфальта: node tools/survey/kerbs.mjs <файл.png> x0 z0 x1 z1 [метров на точку]
import { launch, open } from '../check/browser.mjs';
import fs from 'node:fs'; import { execFileSync } from 'node:child_process';
const [out, x0, z0, x1, z1, px = '0.05'] = process.argv.slice(2);
const browser = await launch(), page = await open(browser, '?drive&car=simple');
const data = await page.evaluate(([x0, z0, x1, z1]) => { const inb = (p) => p[0] > x0 - 5 && p[0] < x1 + 5 && p[1] > z0 - 5 && p[1] < z1 + 5;
  return { kerbs: game.city.kerbs.filter(([a, b]) => inb(a) || inb(b)), surf: game.map.surfaces.map((s) => ({ id: s.id, outer: s.outer })).filter((s) => s.outer.some(inb)) }; }, [x0, z0, x1, z1].map(Number));
await browser.close(); fs.writeFileSync(out + '.json', JSON.stringify(data));
execFileSync('python3', ['-I', '-c', `
import sys, json
from PIL import Image, ImageDraw
out, x0, z0, x1, z1, px = sys.argv[1], *map(float, sys.argv[2:7])
d = json.load(open(out + '.json')); W, H = int((x1 - x0) / px), int((z1 - z0) / px); im = Image.new('RGB', (W, H), (40, 40, 46)); D = ImageDraw.Draw(im)
P = lambda p: ((p[0] - x0) / px, (p[1] - z0) / px)
cols = [(90, 140, 90), (140, 140, 60), (60, 140, 140), (140, 90, 140), (150, 110, 70), (100, 100, 160)]
for i, s in enumerate(d['surf']):
    pts = [P(p) for p in s['outer']]; D.line(pts + [pts[0]], fill=cols[i % 6], width=1)
    D.text(pts[0], str(s['id']), fill=cols[i % 6])
x = (int(x0) // 5 + 1) * 5
while x < x1: D.line([P((x, z0)), P((x, z1))], fill=(70, 70, 70)); D.text((P((x, z0))[0] + 2, 2), str(x), fill=(200, 200, 0)); x += 5
z = (int(z0) // 5 + 1) * 5
while z < z1: D.line([P((x0, z)), P((x1, z))], fill=(70, 70, 70)); D.text((2, P((x0, z))[1] + 2), str(z), fill=(200, 200, 0)); z += 5
for a, b, src in d['kerbs']:
    D.line([P(a), P(b)], fill=(255, 70, 70) if src else (80, 160, 255), width=3); D.ellipse([P(a)[0] - 2, P(a)[1] - 2, P(a)[0] + 2, P(a)[1] + 2], outline=(255, 255, 255))
im.save(out)`, out, x0, z0, x1, z1, px]);
console.log(data.surf.map((s) => s.id).join(' '));
