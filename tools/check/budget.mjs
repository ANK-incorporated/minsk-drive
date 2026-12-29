// Проверка бюджета нагрузки: npm run check:perf (нужен сервер игры на порту 5199).
// Машина ставится по очереди в точки из tools/check/budget.json; в каждой считаются треугольники и вызовы отрисовки за кадр
// со всеми проходами (тень, отражение в реке). Превышение бюджета — ошибка: значит, в игру попало что-то слишком тяжёлое.
// Бюджет — «храповик»: после каждого облегчения его опускают до нового замера с запасом 10 %, поднимать можно только осознанно.
// UPDATE=1 — записать в budget.json нынешние замеры с запасом 10 % (после проверенного облегчения).
import fs from 'node:fs';
import { launch, open } from './browser.mjs';

const file = new URL('./budget.json', import.meta.url).pathname, budget = JSON.parse(fs.readFileSync(file, 'utf8'));
const browser = await launch(), page = await open(browser, budget.query);
await page.waitForFunction(() => game.car.cabin !== null, null, { timeout: 120000 }).catch(() => {});
await page.waitForTimeout(4000);
let bad = 0; const fmt = (n) => (n / 1e6).toFixed(2);
console.log(`Бюджет нагрузки (${budget.query}), за кадр со всеми проходами:\n`);
for (const spot of budget.spots) {
  await page.evaluate(([x, z, h]) => { game.car.x = x; game.car.z = z; game.car.heading = h; game.respawn(); }, spot.at);
  await page.waitForTimeout(3500); // деревья и подробные модели пересобираются под новое место
  const r = await page.evaluate(async () => {
    const info = game.renderer.info; info.autoReset = false; info.reset();
    const shown = await new Promise((done) => { let n = 0; const t = performance.now(); const tick = () => { n++; if (performance.now() - t > 2500) done(n); else requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
    const out = { tris: Math.round(info.render.triangles / shown), calls: Math.round(info.render.calls / shown) }; info.autoReset = true; return out;
  });
  const over = r.tris > spot.tris || r.calls > spot.calls; if (over) bad++;
  console.log(`  ${over ? 'ПРЕВЫШЕН' : 'ок      '} ${spot.name.padEnd(34)} треугольников ${fmt(r.tris)} млн (бюджет ${fmt(spot.tris)}), вызовов ${r.calls} (бюджет ${spot.calls})`);
  spot.now = r;
}
const mem = await page.evaluate(() => {
  const seen = new Set(), tex = new Set(); let geo = 0, held = 0;
  const size = (a) => { if (seen.has(a)) return; seen.add(a); const n = a.array ? a.array.byteLength : a.bytes ?? 0; geo += n; if (a.array) held += n; };
  const seenTex = new Set(); // текстуры с общей картинкой лежат в видеокарте один раз
  game.scene.traverse((o) => { if (!o.geometry) return; for (const k in o.geometry.attributes) size(o.geometry.attributes[k]); if (o.geometry.index) size(o.geometry.index); for (const m of [o.material].flat()) for (const k in m) if (m[k] && m[k].isTexture && m[k].image && !seenTex.has(m[k].source)) { seenTex.add(m[k].source); tex.add(m[k]); } });
  let t = 0; for (const x of tex) if (x.image.width) t += x.image.width * x.image.height * 4 * (x.generateMipmaps ? 1.33 : 1);
  return { geo: geo / 1048576, held: held / 1048576, tex: t / 1048576 };
});
for (const [k, name] of [['geo', 'геометрия в видеокарте'], ['held', 'копия геометрии в памяти страницы'], ['tex', 'текстуры']]) {
  const over = mem[k] > budget.memory[k]; if (over) bad++;
  console.log(`  ${over ? 'ПРЕВЫШЕН' : 'ок      '} ${name.padEnd(34)} ${mem[k].toFixed(0)} МБ (бюджет ${budget.memory[k]})`);
}
if (page.problems.length) { bad++; console.log('  ошибки страницы: ' + page.problems.join(' | ')); }
await browser.close();
if (process.env.UPDATE) {
  for (const spot of budget.spots) { spot.tris = Math.ceil((spot.now.tris * 1.1) / 1e4) * 1e4; spot.calls = Math.ceil((spot.now.calls * 1.15) / 10) * 10; delete spot.now; }
  for (const k of ['geo', 'held', 'tex']) budget.memory[k] = Math.ceil((mem[k] * 1.1) / 5) * 5;
  budget.measured = new Date().toISOString().slice(0, 10);
  fs.writeFileSync(file, JSON.stringify(budget, null, 2) + '\n'); console.log('\nБюджет записан по нынешним замерам с запасом 10 %.');
} else { console.log(bad ? `\nБюджет превышен в ${bad} местах.` : '\nБюджет соблюдён.'); process.exit(bad ? 1 : 0); }
