// Какие дороги карты ещё не в сети: node tools/survey/coverage.mjs — по каждой дороге длина оси, лежащей вне асфальта сети (участков и перекрёстков), и сводка по видам дорог
import { launch, open } from '../check/browser.mjs';
const browser = await launch(), page = await open(browser, '?drive&car=simple&roads');
const out = await page.evaluate(async () => {
  const map = game.map, res = [];
  for (const r of map.roads) {
    let total = 0, off = 0; const gaps = [];
    r.pts.slice(1).forEach((b, i) => { const a = r.pts[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(l / 2)); for (let k = 0; k < n; k++) { const t = (k + 0.5) / n, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t; if (Math.abs(x) > 688.5 || Math.abs(z) > 611.8) continue; total += l / n; if (!game.city.onSurface(x, z)) { off += l / n; gaps.push([Math.round(x), Math.round(z)]); } } });
    res.push({ id: r.id, name: r.name || '', kind: r.kind || r.highway || '', w: r.width, total, off, at: gaps.length ? [gaps[0], gaps[gaps.length - 1]] : null });
  }
  return res;
});
await browser.close();
const by = {}; for (const r of out) { const k = r.name ? 'с названием' : 'без названия'; by[k] ??= [0, 0]; by[k][0] += r.total; by[k][1] += r.off; }
for (const k in by) console.log(`${k}: всего ${(by[k][0] / 1000).toFixed(2)} км, вне сети ${(by[k][1] / 1000).toFixed(2)} км`);
console.log('Дороги с названием, у которых вне сети больше 6 м:');
for (const r of out.filter((q) => q.name && q.off > 6).sort((a, b) => b.off - a.off)) console.log(`  ${r.name} (${r.id}, ш ${r.w}): ${r.off.toFixed(0)} м из ${r.total.toFixed(0)}, от ${r.at[0]} до ${r.at[1]}`);
const un = out.filter((q) => !q.name && q.off > 25).sort((a, b) => b.off - a.off);
console.log(`Без названия, вне сети больше 25 м: ${un.length} дорог; первые 25:`);
for (const r of un.slice(0, 25)) console.log(`  ${r.id} (${r.kind}, ш ${r.w}): ${r.off.toFixed(0)} м, от ${r.at[0]} до ${r.at[1]}`);
