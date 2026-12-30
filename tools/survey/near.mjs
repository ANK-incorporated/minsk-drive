// Что в сети дорог рядом с точками: node tools/survey/near.mjs "x,z" "x,z" … — ближайший участок (и метр пути), ближайший перекрёсток сети, ближайшая старая дорога карты
import { launch, open } from '../check/browser.mjs';
const pts = process.argv.slice(2).map((a) => a.split(',').map(Number));
const browser = await launch(), page = await open(browser, '?drive&car=simple&roads');
const out = await page.evaluate(async (pts) => {
  const map = game.map;
  const dseg = (p, a, b) => { const vx = b[0] - a[0], vz = b[1] - a[1], l = vx * vx + vz * vz || 1, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vz) / l)); return [Math.hypot(p[0] - a[0] - vx * t, p[1] - a[1] - vz * t), t * Math.sqrt(l)]; };
  return pts.map((p) => {
    let sec = null, jun = null, road = null;
    for (const s of game.SECTIONS) { let acc = s.zero ?? 0; s.ref.slice(1).forEach((b, i) => { const [d, t] = dseg(p, s.ref[i], b); if (!sec || d < sec.d) sec = { id: s.id, d, s: acc + t }; acc += Math.hypot(b[0] - s.ref[i][0], b[1] - s.ref[i][1]); }); }
    for (const j of game.JUNCTIONS ?? []) j.outer.forEach((a, i) => { const [d] = dseg(p, a, j.outer[(i + 1) % j.outer.length]); if (!jun || d < jun.d) jun = { id: j.id, d }; });
    for (const r of map.roads) r.pts.slice(1).forEach((b, i) => { const [d] = dseg(p, r.pts[i], b); if (!road || d < road.d) road = { id: r.id, d, kind: r.kind, name: r.name, w: r.width }; });
    return { p, sec, jun, road };
  });
}, pts);
await browser.close();
for (const o of out) console.log(`${o.p.join(', ')}: участок ${o.sec.id} s ${o.sec.s.toFixed(1)} (${o.sec.d.toFixed(1)} м)` + (o.jun ? ` · перекрёсток ${o.jun.id} (${o.jun.d.toFixed(1)} м)` : '') + (o.road ? ` · дорога карты ${o.road.id} ${o.road.kind ?? ''} «${o.road.name ?? ''}» ш ${o.road.w} (${o.road.d.toFixed(1)} м)` : ''));
