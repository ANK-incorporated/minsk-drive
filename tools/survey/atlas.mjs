// Сверка квадрата со спутниковым снимком: node tools/survey/atlas.mjs Г2 [В2 …]   (нужен сервер игры на порту 5199)
// Для каждого квадрата кладёт в references/atlas/<имя>.jpg три кадра в одном масштабе: снимок Esri, игра строго сверху (уровень «только дорога»)
// и их наложение пополам — на нём несовпадения видны как двоение. Снимки Esri в git не кладутся: это образец для глаз.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { launch, open } from '../check/browser.mjs';

const names = process.argv.slice(2); if (!names.length) { console.error('Укажите квадраты, например: Г2 В2'); process.exit(2); }
const dir = new URL('../../references/atlas/', import.meta.url).pathname; fs.mkdirSync(dir, { recursive: true });
const PX = 0.25; // метров на точку
const browser = await launch(), page = await open(browser, '?detail=1&car=simple', { width: 1280, height: 720 });
await page.addStyleTag({ content: 'body > :not(canvas){display:none!important}' });
for (const name of names) {
  const box = await page.evaluate((n) => game.squareBox(n), name); if (!box) { console.error('Нет квадрата', name); continue; }
  const [x0, z0, x1, z1] = box, W = Math.round((x1 - x0) / PX), H = Math.round((z1 - z0) / PX);
  // Границы в градусах; пропорции кадра равны пропорциям границ, поэтому сервис их не расширяет
  const lon = (x) => 27.5685 + x / 65577, lat = (z) => 53.906 - z / 111250;
  const url = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export?bbox=${lon(x0)},${lat(z1)},${lon(x1)},${lat(z0)}&bboxSR=4326&imageSR=3857&size=${W},${H}&format=jpg&f=image`;
  const res = await fetch(url, { headers: { 'User-Agent': 'reference-viewer/0.1' } }); if (!res.ok) { console.error(name, 'снимок не получен', res.status); continue; }
  fs.writeFileSync(`${dir}${name}-esri.jpg`, Buffer.from(await res.arrayBuffer()));
  await page.setViewportSize({ width: W, height: H }); await page.evaluate((b) => game.setPlan(b), box); await page.waitForTimeout(2500);
  await page.screenshot({ path: `${dir}${name}-game.png` }); await page.evaluate(() => game.setPlan(null));
  execFileSync('python3', ['-I', '-c', `
import sys
from PIL import Image, ImageDraw, ImageFont
try: F = ImageFont.truetype('DejaVuSans.ttf', 16)
except OSError: F = ImageFont.load_default()
d, n, x0, z0, x1, z1 = sys.argv[1], sys.argv[2], *map(float, sys.argv[3:7])
a = Image.open(d + n + '-esri.jpg').convert('RGB'); b = Image.open(d + n + '-game.png').convert('RGB').resize(a.size)
out = Image.new('RGB', (a.width * 3 + 20, a.height + 30), (255, 255, 255))
for i, im in enumerate((a, b, Image.blend(a, b, 0.5))):
    im = im.copy(); D = ImageDraw.Draw(im)
    x = (int(x0) // 50 + 1) * 50
    while x < x1: px = (x - x0) / (x1 - x0) * im.width; D.line([(px, 0), (px, im.height)], fill=(255, 255, 0), width=1); D.text((px + 3, 3), str(x), fill=(255, 255, 0)); x += 50
    z = (int(z0) // 50 + 1) * 50
    while z < z1: pz = (z - z0) / (z1 - z0) * im.height; D.line([(0, pz), (im.width, pz)], fill=(255, 255, 0), width=1); D.text((3, pz + 3), str(z), fill=(255, 255, 0)); z += 50
    out.paste(im, (i * (a.width + 10), 30))
D = ImageDraw.Draw(out)
for i, t in enumerate(('снимок Esri', 'игра, вид сверху', 'наложение')): D.text((i * (a.width + 10) + 6, 5), n + ': ' + t, fill=(0, 0, 0), font=F)
out.save(d + n + '.jpg', quality=88)`, dir, name, ...box.map(String)]);
  console.log(name, '→', `${dir}${name}.jpg`, `${W}×${H}`);
}
await browser.close();
