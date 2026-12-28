// Лупа: кусок игры строго сверху рядом со спутниковым снимком того же места, с сеткой в метрах карты.
// node tools/survey/plan.mjs <имя>:<x0>,<z0>,<x1>,<z1>[:<метров на точку>] …   (нужен сервер игры на порту 5199)
// Кладёт в references/plan/ на каждое место: <имя>-game.png (игра), <имя>-esri.jpg (снимок), <имя>.jpg (наложение пополам),
// а если место накрыто снимком схемы Яндекса — ещё <имя>-schema.png (схема в метрах карты) и <имя>-game-schema.jpg (схема поверх игры).
// Сетка через 10 м подписана координатами карты: по ней читается, где именно расхождение. Снимки Esri в git не кладутся.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { launch, open } from '../check/browser.mjs';

const jobs = process.argv.slice(2).filter((a) => !a.startsWith('?')), query = process.argv.slice(2).find((a) => a.startsWith('?')) ?? '?detail=1&car=simple';
if (!jobs.length) { console.error('Укажите место, например: вход:440,-400,540,-320:0.1'); process.exit(2); }
const dir = new URL('../../references/plan/', import.meta.url).pathname; fs.mkdirSync(dir, { recursive: true });
const browser = await launch(), page = await open(browser, query, { width: 1280, height: 720 });
await page.addStyleTag({ content: 'body > :not(canvas){display:none!important}' });
for (const job of jobs) {
  const [name, coords, scale = '0.1'] = job.split(':'), box = coords.split(',').map(Number), PX = Number(scale);
  const [x0, z0, x1, z1] = box, W = Math.round((x1 - x0) / PX), H = Math.round((z1 - z0) / PX);
  const k = Math.max(1, 0.2 / PX), EW = Math.round(W / k), EH = Math.round(H / k); // снимок мельче 20 см на точку сервис не отдаёт: берём такой и растягиваем
  const lon = (x) => 27.5685 + x / 65577, lat = (z) => 53.906 - z / 111250;
  // Пропорции кадра равны пропорциям границ в метрах: сервис границы не расширяет
  const url = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export?bbox=${lon(x0)},${lat(z1)},${lon(x1)},${lat(z0)}&bboxSR=4326&imageSR=3857&size=${EW},${EH}&format=jpg&f=image`;
  const res = await fetch(url, { headers: { 'User-Agent': 'reference-viewer/0.1' } });
  if (res.ok) fs.writeFileSync(`${dir}${name}-esri.jpg`, Buffer.from(await res.arrayBuffer())); else console.error(name, 'снимок не получен', res.status);
  await page.setViewportSize({ width: W, height: H }); await page.evaluate((b) => game.setPlan(b), box); await page.waitForTimeout(2500);
  await page.screenshot({ path: `${dir}${name}-game.png` }); await page.evaluate(() => game.setPlan(null));
  execFileSync('python3', ['-I', '-c', `
import sys, os
from PIL import Image, ImageDraw
d, n, x0, z0, x1, z1 = sys.argv[1], sys.argv[2], *map(float, sys.argv[3:7])
def grid(im):
    D = ImageDraw.Draw(im); x = (int(x0) // 10 + 1) * 10
    while x < x1: px = (x - x0) / (x1 - x0) * im.width; D.line([(px, 0), (px, im.height)], fill=(255, 255, 0), width=1); D.text((px + 3, 3), str(x), fill=(255, 255, 0)); x += 10
    z = (int(z0) // 10 + 1) * 10
    while z < z1: pz = (z - z0) / (z1 - z0) * im.height; D.line([(0, pz), (im.width, pz)], fill=(255, 255, 0), width=1); D.text((3, pz + 3), str(z), fill=(255, 255, 0)); z += 10
    return im
b = Image.open(d + n + '-game.png').convert('RGB')
if os.path.exists(d + n + '-esri.jpg'):
    a = Image.open(d + n + '-esri.jpg').convert('RGB').resize(b.size); grid(Image.blend(a, b, 0.5)).save(d + n + '.jpg', quality=90); grid(a).save(d + n + '-esri.jpg', quality=90)
grid(b).save(d + n + '-game.png')`, dir, name, ...box.map(String)]);
  // Третий слой — схема Яндекса из references/yandex-schema (если снимок этого места есть): <имя>-schema.png и наложение на игру <имя>-game-schema.jpg
  const outlines = await page.evaluate(() => game.map.surfaces.filter((q) => q.id <= -100 && q.id > -500).map((q) => q.outer)), tmp = `${dir}.outlines.json`; fs.writeFileSync(tmp, JSON.stringify(outlines));
  try { process.stdout.write(execFileSync('python3', [new URL('./schema_layer.py', import.meta.url).pathname, dir, name, ...box.map(String), String(PX), tmp]).toString()); } catch (e) { console.error('схема не наложена:', String(e.message).split('\n')[0]); }
  console.log(`${dir}${name}.jpg`);
}
await browser.close();
