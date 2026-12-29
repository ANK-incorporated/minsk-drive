// Замер нагрузки: node tools/check/perf.mjs ["?drive&detail=4" "?drive&detail=2&q=low" …]
// Печатает для каждого набора параметров: время загрузки, вызовы отрисовки, треугольники, число объектов, память.
// Кадры в секунду в этой виртуальной машине ненадёжны — сравнивать между собой, не с настоящим компьютером.
import { launch, open } from './browser.mjs';

const sets = process.argv.slice(2); if (!sets.length) sets.push('?drive&detail=1', '?drive&detail=2', '?drive&detail=3', '?drive&detail=4');
const browser = await launch();
for (const query of sets) {
  const t0 = Date.now(), page = await open(browser, query), load = (Date.now() - t0) / 1000;
  if (!/car=simple/.test(query)) await page.waitForFunction(() => game.car.cabin !== null, null, { timeout: 120000 }).catch(() => {});
  await page.waitForTimeout(4000);
  const r = await page.evaluate(async () => {
    const { renderer, scene } = game, info = renderer.info;
    // кадры: 3 секунды подряд
    // кадры и нагрузка: 3 секунды подряд; счётчик движка сбрасываем сами — иначе вложенный проход (отражение в реке) стирает его посреди кадра
    info.autoReset = false; info.reset(); const f0 = info.render.frame;
    const frames = await new Promise((done) => { let n = 0; const t = performance.now(); const tick = () => { n++; if (performance.now() - t > 3000) done(n / ((performance.now() - t) / 1000)); else requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
    const passes = Math.max(1, info.render.frame - f0), shown = Math.max(1, Math.round(frames * 3)), calls = Math.round(info.render.calls / shown), tris = Math.round(info.render.triangles / shown); info.autoReset = true;
    let meshes = 0, visible = 0, casters = 0, lights = 0, shadowLights = 0, verts = 0, bytes = 0, instanced = 0; const geos = new Set(), mats = new Set(), tex = new Set(), seenTex = new Set(), top = [], seen = new Set(); let held = 0;
    scene.traverse((o) => {
      if (o.isLight) { lights++; if (o.castShadow) shadowLights++; }
      if (!o.isMesh && !o.isLine && !o.isPoints) return;
      meshes++; if (o.visible) visible++; if (o.castShadow) casters++; if (o.isInstancedMesh) instanced++;
      for (const m of [o.material].flat()) { mats.add(m); for (const k in m) if (m[k] && m[k].isTexture && !seenTex.has(m[k].source)) { seenTex.add(m[k].source); tex.add(m[k]); } }
      if (!geos.has(o.geometry)) { geos.add(o.geometry); let b = 0; const size = (a) => (a.array ? a.array.byteLength : a.bytes ?? 0); for (const k in o.geometry.attributes) { const a = o.geometry.attributes[k]; if (!seen.has(a)) { seen.add(a); const n = size(a); b += n; if (a.array) held += n; } } if (o.geometry.index && !seen.has(o.geometry.index)) { seen.add(o.geometry.index); const n = size(o.geometry.index); b += n; if (o.geometry.index.array) held += n; } bytes += b; verts += o.geometry.attributes.position?.count ?? 0; top.push([b, o.name || o.parent?.name || o.type, o.geometry.attributes.position?.count ?? 0]); }
    });
    let texBytes = 0; for (const t of tex) { const i = t.image; if (i && i.width) texBytes += i.width * i.height * 4 * (t.generateMipmaps ? 1.33 : 1); }
    top.sort((a, b) => b[0] - a[0]);
    return { calls, tris, passes: passes / shown, geometries: info.memory.geometries, textures: info.memory.textures, programs: info.programs?.length, meshes, visible, casters, lights, shadowLights, instanced, materials: mats.size, verts, geoMb: bytes / 1048576, heldMb: held / 1048576, texMb: texBytes / 1048576, heapMb: performance.memory ? performance.memory.usedJSHeapSize / 1048576 : 0, fps: frames, ratio: renderer.getPixelRatio(), top: top.slice(0, 8).map((t) => `${(t[0] / 1048576).toFixed(1)} МБ ${t[1]} (${t[2]} вершин)`) };
  });
  console.log(`\n${query}\n  загрузка ${load.toFixed(1)} с, кадров ${r.fps.toFixed(1)}/с, точек на пиксель ${r.ratio}`);
  console.log(`  за кадр со всеми проходами (тень, отражение, зеркала): вызовов отрисовки ${r.calls}, треугольников ${r.tris}, проходов ${r.passes.toFixed(1)}; шейдеров ${r.programs}`);
  console.log(`  объектов ${r.meshes} (видимых ${r.visible}, с тенью ${r.casters}, повторяемых ${r.instanced}), материалов ${r.materials}, источников света ${r.lights} (с тенью ${r.shadowLights})`);
  console.log(`  геометрия ${r.geometries} шт., ${r.verts} вершин, ${r.geoMb.toFixed(1)} МБ (из них копия в памяти страницы ${r.heldMb.toFixed(1)} МБ); текстуры ${r.textures} шт., ~${r.texMb.toFixed(1)} МБ; память страницы ${r.heapMb.toFixed(0)} МБ`);
  console.log('  самое тяжёлое: ' + r.top.join('; '));
  if (page.problems.length) console.log('  ошибки: ' + page.problems.join(' | '));
  await page.close();
}
await browser.close();
