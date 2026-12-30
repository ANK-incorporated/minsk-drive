// Дороги карты игры (после переноса осей и правок) в рамке: node tools/survey/roads-in.mjs x0,z0,x1,z1 — номер, название, ширина и точки оси
import { launch, open } from '../check/browser.mjs';
const [x0, z0, x1, z1] = process.argv[2].split(',').map(Number);
const browser = await launch(), page = await open(browser, '?drive&car=simple&roads');
const out = await page.evaluate(([x0, z0, x1, z1]) => game.map.roads.filter((r) => r.pts.some((p) => p[0] > x0 && p[0] < x1 && p[1] > z0 && p[1] < z1)).map((r) => `${r.id} «${r.name || ''}» ш ${r.width} cls ${r.cls} ${r.oneway ? 'одност.' : ''}: ` + r.pts.map((p) => `(${p[0].toFixed(1)}; ${p[1].toFixed(1)})`).join(' ')), [x0, z0, x1, z1]);
await browser.close(); console.log(out.join('\n'));
