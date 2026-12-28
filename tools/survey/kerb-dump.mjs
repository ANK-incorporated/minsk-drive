// Вершины контуров асфальта и куски бордюра в прямоугольниках, числами: node tools/survey/kerb-dump.mjs x0 z0 x1 z1 [x0 z0 x1 z1 …]
import { launch, open } from '../check/browser.mjs';
const boxes = []; const a = process.argv.slice(2).map(Number); for (let i = 0; i < a.length; i += 4) boxes.push(a.slice(i, i + 4));
const browser = await launch(), page = await open(browser, '?drive&car=simple');
const out = await page.evaluate((boxes) => boxes.map(([x0, z0, x1, z1]) => { const inb = (p) => p[0] > x0 && p[0] < x1 && p[1] > z0 && p[1] < z1, r = (v) => Math.round(v * 100) / 100;
  return { box: [x0, z0, x1, z1], surf: game.map.surfaces.map((s) => ({ id: s.id, pts: s.outer.map((p, i) => [i, r(p[0]), r(p[1])]).filter((p) => inb([p[1], p[2]])) })).filter((s) => s.pts.length),
    kerbs: game.city.kerbs.filter(([a, b]) => inb(a) || inb(b)).map(([a, b, s]) => [r(a[0]), r(a[1]), r(b[0]), r(b[1]), s]) }; }), boxes);
await browser.close();
for (const o of out) { console.log('== ' + o.box.join(' ')); for (const s of o.surf) console.log(s.id, JSON.stringify(s.pts)); console.log('kerbs', JSON.stringify(o.kerbs)); }
