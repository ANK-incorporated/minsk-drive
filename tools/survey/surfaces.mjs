// Контуры асфальта игры до сглаживания, в JSON: node tools/survey/surfaces.mjs <файл.json> [x0 z0 x1 z1]
// Нужны, чтобы свести несколько источников одного места (контур OSM, правки, добавки) в один многоугольник сети.
import fs from 'node:fs';
import { launch, open } from '../check/browser.mjs';
const [out, ...b] = process.argv.slice(2), box = b.map(Number);
const browser = await launch(), page = await open(browser, '?drive&car=simple&roads');
const data = await page.evaluate((box) => game.city.rawSurfaces.filter((s) => !box.length || s.outer.some((p) => p[0] > box[0] && p[0] < box[2] && p[1] > box[1] && p[1] < box[3])), box);
await browser.close(); fs.writeFileSync(out, JSON.stringify(data)); console.log(data.map((s) => `${s.id}: ${s.outer.length} точек, вырезов ${s.holes.length}`).join('\n'));
