// Светофоры и их столбы в прямоугольнике, числами: node tools/survey/signal-dump.mjs x0 z0 x1 z1
import { launch, open } from '../check/browser.mjs';
const [x0, z0, x1, z1] = process.argv.slice(2).map(Number);
const browser = await launch(), page = await open(browser, '?drive&car=simple&roads');
const out = await page.evaluate(([x0, z0, x1, z1]) => { const inb = (p) => p[0] > x0 && p[0] < x1 && p[1] > z0 && p[1] < z1, r = (v) => Math.round(v * 100) / 100;
  return { signals: game.signals.list.filter((s) => inb(s.p)).map((s) => ({ p: s.p.map(r), d: s.d.map(r), w: r(s.w), oneway: s.oneway, g: s.g, phase: s.phase })), poles: game.signals.poles.filter(inb).map((p) => p.map(r)) }; }, [x0, z0, x1, z1]);
await browser.close();
for (const s of out.signals) console.log(JSON.stringify(s)); console.log('poles', JSON.stringify(out.poles));
