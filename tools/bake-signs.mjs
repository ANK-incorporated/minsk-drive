// Собирает рисунки стандартных знаков в одну картинку: node tools/bake-signs.mjs
// data/signs/list.json — какой вид щитка (src/realSigns.ts) из какого файла Викисклада; сами файлы — data/signs/svg/.
// Пишет public/signs/atlas.webp (клетки 256 × 256, рисунок растянут на всю клетку: щиток в игре имеет свои пропорции),
// public/signs/atlas-128.webp — то же с клеткой 128 для телефона (там клетка листа знаков 128, а полная картинка
// в расжатом виде занимала 12,6 МБ на пике загрузки, и полное окружение переставало помещаться в память)
// и src/signArtIndex.ts (вид → номер клетки). Запускать после правки списка.
import fs from 'node:fs';
import { chromium } from 'playwright-core';

const CELL = 256, SMALL = 128, COLS = 8, dir = 'data/signs/';
const list = JSON.parse(fs.readFileSync(dir + 'list.json', 'utf8')), kinds = Object.keys(list.signs);
const items = kinds.map((k) => { const f = dir + 'svg/' + list.signs[k].file.replaceAll(' ', '_'); if (!fs.existsSync(f)) throw new Error('Нет файла ' + f); return { k, mirror: !!list.signs[k].mirror, url: 'data:image/svg+xml;base64,' + fs.readFileSync(f).toString('base64') }; });
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome' }), page = await browser.newPage();
const out = await page.evaluate(async ([items, CELL, COLS, SMALL]) => {
  const el = document.createElement('canvas'); el.width = COLS * CELL; el.height = Math.ceil(items.length / COLS) * CELL; const c = el.getContext('2d'), sizes = [];
  for (const [i, it] of items.entries()) {
    const im = new Image(); im.src = it.url; await im.decode(); sizes.push([im.naturalWidth, im.naturalHeight]);
    const x = (i % COLS) * CELL, y = Math.floor(i / COLS) * CELL; c.save(); if (it.mirror) { c.translate(x * 2 + CELL, 0); c.scale(-1, 1); }
    c.drawImage(im, x + 1, y + 1, CELL - 2, CELL - 2); c.restore();
  }
  const half = document.createElement('canvas'); half.width = el.width * SMALL / CELL; half.height = el.height * SMALL / CELL; const h = half.getContext('2d'); h.imageSmoothingQuality = 'high'; h.drawImage(el, 0, 0, half.width, half.height);
  return { url: el.toDataURL('image/webp', 0.92), small: half.toDataURL('image/webp', 0.92), sizes };
}, [items, CELL, COLS, SMALL]);
await browser.close();
fs.mkdirSync('public/signs', { recursive: true }); fs.writeFileSync('public/signs/atlas.webp', Buffer.from(out.url.split(',')[1], 'base64')); fs.writeFileSync('public/signs/atlas-128.webp', Buffer.from(out.small.split(',')[1], 'base64'));
fs.writeFileSync('src/signArtIndex.ts', `// Создано tools/bake-signs.mjs из data/signs/list.json — руками не править\nexport const SIGN_ART_CELL = ${CELL}, SIGN_ART_SMALL = ${SMALL}, SIGN_ART_COLS = ${COLS};\nexport const SIGN_ART: Record<string, number> = { ${kinds.map((k, i) => `${k}: ${i}`).join(', ')} };\n`);
console.log(`Знаков: ${kinds.length}; public/signs/atlas.webp ${(fs.statSync('public/signs/atlas.webp').size / 1024).toFixed(0)} КБ, atlas-128.webp ${(fs.statSync('public/signs/atlas-128.webp').size / 1024).toFixed(0)} КБ`);
kinds.forEach((k, i) => console.log(k.padEnd(14), out.sizes[i].join('×'), (out.sizes[i][0] / out.sizes[i][1]).toFixed(2)));
