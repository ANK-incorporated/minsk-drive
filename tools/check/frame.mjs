// Из чего состоит кадр: node tools/check/frame.mjs ["?drive&detail=4&touch&q=medium&x=420&z=-330&h=1"]
// Перехватывает каждый вызов отрисовки за 60 кадров и складывает треугольники и вызовы по предметам (отдельно — проход теней).
// Отвечает на вопрос «что именно в кадре самое тяжёлое», когда счётчик ?fps показывает много.
import { launch, open } from './browser.mjs';
const sets = process.argv.slice(2); if (!sets.length) sets.push('?drive&detail=4&touch&q=medium&x=420&z=-330&h=1');
const browser = await launch();
for (const query of sets) {
  const page = await open(browser, query); await page.waitForFunction(() => game.car.cabin !== null, null, { timeout: 120000 }).catch(() => {}); await page.waitForTimeout(5000);
  const r = await page.evaluate(async () => {
    const R = game.renderer, real = R.renderBufferDirect.bind(R), by = new Map(); let frames = 0;
    const file = (t) => { const src = t?.source?.data?.src; return src ? src.split('/').pop().replace(/\.(jpg|webp|png)$/, '') : t ? `холст${t.source.data?.width ?? ''}` : ''; };
    const label = (o, m) => {
      let n = ''; for (let p = o; p && !n; p = p.parent) n = p.name; const top = o.userData.tile ? o.parent : o, flags = Object.keys(top.userData).filter((k) => !['tile', 'lod', 'level'].includes(k)).join(',');
      return `${n || '—'} · ${m.name || m.type.replace('Mesh', '').replace('Material', '')}${m.color ? ' #' + m.color.getHexString() : ''}${m.vertexColors ? ' цвет-в-точках' : ''} ${file(m.map)}${m.normalMap ? '+' + file(m.normalMap) : ''}${m.transparent ? ' прозр.' : ''}${m.depthWrite === false ? ' слой' : ''} пор.${Math.round(top.renderOrder * 100) / 100}${flags ? ' [' + flags + ']' : ''}${o.isInstancedMesh ? ' ×набор' : ''}${o.userData.lod ? ' ' + o.userData.lod : ''}`;
    };
    R.renderBufferDirect = (camera, scene, geometry, material, object, group) => {
      const shadow = material.isMeshDepthMaterial || material.isMeshDistanceMaterial, base = shadow ? object.material : material, one = Array.isArray(base) ? base[0] : base;
      const count = group ? group.count : geometry.index ? geometry.index.count : geometry.attributes.position?.count ?? 0, tris = (count / 3) * (object.isInstancedMesh ? object.count : 1);
      const key = (shadow ? 'ТЕНЬ  ' : 'кадр  ') + label(object, one), e = by.get(key) ?? [0, 0]; e[0] += tris; e[1]++; by.set(key, e);
      return real(camera, scene, geometry, material, object, group);
    };
    await new Promise((done) => { const tick = () => { if (++frames >= 60) done(); else requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
    R.renderBufferDirect = real;
    const rows = [...by].map(([k, [t, c]]) => [k, t / frames, c / frames]); let tris = 0, calls = 0, st = 0, sc = 0; for (const [k, t, c] of rows) { tris += t; calls += c; if (k.startsWith('ТЕНЬ')) { st += t; sc += c; } }
    return { tris, calls, st, sc, byTris: [...rows].sort((a, b) => b[1] - a[1]).slice(0, 34), byCalls: [...rows].sort((a, b) => b[2] - a[2]).slice(0, 22) };
  });
  console.log(`\n${query}\n  за кадр: ${(r.tris / 1e6).toFixed(2)} млн треугольников, ${Math.round(r.calls)} вызовов; из них проход теней ${(r.st / 1e6).toFixed(2)} млн, ${Math.round(r.sc)} вызовов`);
  console.log('  самое тяжёлое по треугольникам:'); for (const [k, t, c] of r.byTris) console.log(`   ${(t / 1000).toFixed(0).padStart(6)} тыс. ${c.toFixed(0).padStart(4)} выз.  ${k}`);
  console.log('  больше всего вызовов:'); for (const [k, t, c] of r.byCalls) console.log(`   ${c.toFixed(0).padStart(4)} выз. ${(t / 1000).toFixed(0).padStart(6)} тыс.  ${k}`);
  await page.close();
}
await browser.close();
