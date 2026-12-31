// Знаки и светофоры, в которые влез другой предмет: node tools/check/clash.mjs ["?параметры"] [x0 z0 x1 z1]
// Берёт из готовой сцены все щитки знаков и линзы светофоров и ищет треугольники других предметов, которые
//   «сквозь»  — проходят через плоскость щитка или линзы внутри её контура (столб, другой щиток, корпус, стена);
//   «заслон»  — висят прямо перед лицом ближе 30 см (щиток в столбе, знак перед линзой);
//   «внахлёст» — два щитка в одной плоскости перекрываются (мерцают друг сквозь друга).
// Сцена нужна без нарезки на квадраты (?notiles): после нарезки массивы геометрии освобождены.
import fs from 'node:fs';
import { launch, open } from './browser.mjs';

const args = process.argv.slice(2), query = args.find((a) => a.startsWith('?')) ?? '?drive&car=simple&detail=3&notiles';
const box = args.filter((a) => !a.startsWith('?')).map(Number);
const browser = await launch(), page = await open(browser, query);
await page.waitForTimeout(4000);
const out = await page.evaluate((box) => {
  const scene = game.scene; scene.updateMatrixWorld(true);
  const inBox = (x, z) => box.length < 4 || (x > box[0] && x < box[2] && z > box[1] && z < box[3]);
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const label = (m) => { const mat = Array.isArray(m.material) ? m.material[0] : m.material; return (m.name || mat?.name || '') + '#' + (mat?.color ? mat.color.getHexString() : '') + (mat?.map ? '+карт' : '') + (m.isInstancedMesh ? '×' + m.count : ''); };
  const meshes = []; scene.traverse((o) => { if (o.isMesh && o.geometry?.attributes?.position?.count) meshes.push(o); });
  const isSign = (m) => { const mat = m.material; return !m.isInstancedMesh && mat && !Array.isArray(mat) && mat.map && mat.emissiveMap === mat.map && mat.alphaTest === 0.5; };
  const vert = (m, pos, i, mat) => { const e = (mat ?? m.matrixWorld).elements, x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i); return [e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]]; };
  // ---------- лица: щитки знаков и линзы светофоров ----------
  const faces = [];
  meshes.filter(isSign).forEach((m, mi) => {
    const pos = m.geometry.attributes.position, ix = m.geometry.index, n = ix ? ix.count : pos.count, at = (k) => vert(m, pos, ix ? ix.getX(k) : k);
    for (let k = 0; k + 5 < n; k += 6) {
      const v = [0, 1, 2, 3, 4, 5].map((j) => at(k + j)), c = [0, 1, 2].map((j) => (Math.min(...v.map((p) => p[j])) + Math.max(...v.map((p) => p[j]))) / 2);
      const nor = unit(cross(sub(v[1], v[0]), sub(v[2], v[0]))), up = [0, 1, 0], right = unit(cross(up, nor));
      const hw = Math.max(...v.map((p) => Math.abs(dot(sub(p, c), right)))), edge = Math.max(...v.flatMap((p) => v.filter((q) => Math.hypot(q[0] - p[0], q[2] - p[2]) < 0.01).map((q) => Math.abs(q[1] - p[1])))), hh = edge / 2;
      if (inBox(c[0], c[2])) faces.push({ what: 'знак', c, nor, right, up, hw, hh, own: m, quad: k, sheet: mi });
    }
  });
  const m4 = new (Object.getPrototypeOf(scene.matrixWorld).constructor)();
  for (const [what, inst, r] of [['линза', game.signals.lens, 0.11], ['пешеходная линза', game.signals.walk, 0.075], ['стрелка', game.signals.arrows, 0.09]]) if (inst) for (let i = 0; i < inst.count; i++) {
    inst.getMatrixAt(i, m4); m4.premultiply(inst.matrixWorld); const e = m4.elements, c = [e[12], e[13], e[14]], nor = unit([e[8], e[9], e[10]]), right = unit(cross([0, 1, 0], nor)), up = unit(cross(nor, right));
    if (inBox(c[0], c[2])) faces.push({ what, c, nor, right, up, hw: r, hh: r, own: inst, quad: -1 });
  }
  // ---------- треугольники рядом с лицами ----------
  const CELL = 2, key = (x, z) => Math.floor(x / CELL) * 100003 + Math.floor(z / CELL), low = new Map();
  for (const f of faces) for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) { const k = key(f.c[0] + dx * CELL, f.c[2] + dz * CELL); low.set(k, Math.min(low.get(k) ?? 1e9, f.c[1] - f.hh - 0.4)); }
  const tris = [], cells = new Map(), names = [], skipped = [];
  const push = (a, b, c, id, quad) => {
    const x0 = Math.min(a[0], b[0], c[0]), x1 = Math.max(a[0], b[0], c[0]), z0 = Math.min(a[2], b[2], c[2]), z1 = Math.max(a[2], b[2], c[2]), top = Math.max(a[1], b[1], c[1]);
    const i0 = Math.floor(x0 / CELL), i1 = Math.floor(x1 / CELL), j0 = Math.floor(z0 / CELL), j1 = Math.floor(z1 / CELL); if ((i1 - i0 + 1) * (j1 - j0 + 1) > 2500) return;
    let n = -1;
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k = i * 100003 + j, y = low.get(k); if (y === undefined || top < y) continue; if (n < 0) { n = tris.length; tris.push({ a, b, c, id, quad }); } let list = cells.get(k); if (!list) cells.set(k, (list = [])); list.push(n); }
  };
  const live = new Set([game.signals.lens, game.signals.walk, game.signals.arrows]);
  meshes.forEach((m) => {
    if (live.has(m) || m.userData.lod === 'far' || m === game.car?.mesh) return; let p = m; while (p) { if (p === game.car?.mesh || p.visible === false) return; p = p.parent; }
    const g = m.geometry, pos = g.attributes.position, ix = g.index, n = ix ? ix.count : pos.count, id = names.length; names.push(label(m));
    if (m.isInstancedMesh) {
      if (n > 60000) { skipped.push(label(m)); return; }
      if (!g.boundingSphere) g.computeBoundingSphere(); const reach = g.boundingSphere.radius + Math.hypot(...g.boundingSphere.center.toArray());
      for (let i = 0; i < m.count; i++) {
        m.getMatrixAt(i, m4); m4.premultiply(m.matrixWorld); const e = m4.elements, s = Math.max(Math.hypot(e[0], e[1], e[2]), Math.hypot(e[4], e[5], e[6]), Math.hypot(e[8], e[9], e[10])) * reach;
        let near = false; for (let x = e[12] - s; x <= e[12] + s + CELL && !near; x += CELL) for (let z = e[14] - s; z <= e[14] + s + CELL; z += CELL) if (low.has(key(x, z))) { near = true; break; }
        if (!near) continue; const mat = m4.clone();
        for (let k = 0; k + 2 < n; k += 3) push(vert(m, pos, ix ? ix.getX(k) : k, mat), vert(m, pos, ix ? ix.getX(k + 1) : k + 1, mat), vert(m, pos, ix ? ix.getX(k + 2) : k + 2, mat), id, -1);
      }
      return;
    }
    for (let k = 0; k + 2 < n; k += 3) push(vert(m, pos, ix ? ix.getX(k) : k), vert(m, pos, ix ? ix.getX(k + 1) : k + 1), vert(m, pos, ix ? ix.getX(k + 2) : k + 2), id, k - (k % 6));
  });
  const idOf = new Map(meshes.map((m) => [m, names.indexOf(label(m))]));
  // ---------- проверки ----------
  const finds = [];
  for (const f of faces) {
    const to = (p) => { const d = sub(p, f.c); return [dot(d, f.right), dot(d, f.up), dot(d, f.nor)]; };
    const seen = new Set(), hit = new Map();
    const add = (kind, id, size) => { const k = kind + '|' + id, h = hit.get(k); if (!h) hit.set(k, { kind, id, size }); else h.size = Math.max(h.size, size); };
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (const n of cells.get(key(f.c[0] + dx * CELL, f.c[2] + dz * CELL)) ?? []) {
      if (seen.has(n)) continue; seen.add(n); const t = tris[n];
      if (names[t.id] === label(f.own) && f.quad >= 0 && t.quad === f.quad && meshes.indexOf(f.own) >= 0 && idOf.get(f.own) === t.id) continue; // сам щиток
      const P = [to(t.a), to(t.b), to(t.c)], W = P.map((p) => p[2]);
      if (Math.min(...W) > 0.32 || Math.max(...W) < -0.05) continue;
      if (Math.min(...P.map((p) => p[0])) > f.hw || Math.max(...P.map((p) => p[0])) < -f.hw || Math.min(...P.map((p) => p[1])) > f.hh || Math.max(...P.map((p) => p[1])) < -f.hh) continue;
      // «сквозь»: отрезок пересечения треугольника с плоскостью лица, обрезанный контуром, ужатым на 2 см
      if (Math.min(...W) < -0.004 && Math.max(...W) > 0.004) {
        const pts = []; for (let i = 0; i < 3; i++) { const p = P[i], q = P[(i + 1) % 3]; if ((p[2] > 0) !== (q[2] > 0)) { const k = p[2] / (p[2] - q[2]); pts.push([p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]); } }
        if (pts.length === 2) {
          let t0 = 0, t1 = 1; const [p, q] = pts, d = [q[0] - p[0], q[1] - p[1]];
          for (const [j, h] of [[0, f.hw - 0.02], [1, f.hh - 0.02]]) { if (Math.abs(d[j]) < 1e-9) { if (Math.abs(p[j]) > h) t1 = -1; continue; } let u = (-h - p[j]) / d[j], w = (h - p[j]) / d[j]; if (u > w) [u, w] = [w, u]; t0 = Math.max(t0, u); t1 = Math.min(t1, w); }
          const len = (t1 - t0) * Math.hypot(d[0], d[1]); if (len > 0.03) add('сквозь', t.id, len);
        }
      }
      // «заслон»: девять лучей от лица вперёд, от 3 до 30 см
      const e1 = sub(P[1], P[0]), e2 = sub(P[2], P[0]), nz = e1[0] * e2[1] - e1[1] * e2[0]; if (Math.abs(nz) < 1e-9) continue;
      for (const su of [-0.6, 0, 0.6]) for (const sv of [-0.6, 0, 0.6]) {
        const x = su * f.hw - P[0][0], y = sv * f.hh - P[0][1], u = (x * e2[1] - y * e2[0]) / nz, v = (e1[0] * y - e1[1] * x) / nz; if (u < 0 || v < 0 || u + v > 1) continue;
        const w = P[0][2] + u * e1[2] + v * e2[2]; if (w > 0.03 && w < 0.3) add('заслон', t.id, 0.3 - w);
      }
    }
    for (const h of hit.values()) finds.push({ what: f.what, x: f.c[0], y: f.c[1], z: f.c[2], w: f.hw * 2, h: f.hh * 2, to: Math.round((Math.atan2(f.nor[0], -f.nor[2]) * 180) / Math.PI), kind: h.kind, other: names[h.id], size: h.size });
  }
  // «внахлёст»: щитки в одной плоскости
  const signs = faces.filter((f) => f.what === 'знак');
  for (let i = 0; i < signs.length; i++) for (let j = i + 1; j < signs.length; j++) {
    const a = signs[i], b = signs[j]; if (a.sheet !== b.sheet || Math.abs(a.c[0] - b.c[0]) > 3 || Math.abs(a.c[2] - b.c[2]) > 3 || dot(a.nor, b.nor) < 0.985) continue;
    const d = sub(b.c, a.c); if (Math.abs(dot(d, a.nor)) > 0.03) continue;
    const ou = a.hw + b.hw - Math.abs(dot(d, a.right)), ov = a.hh + b.hh - Math.abs(d[1]); if (ou > 0.03 && ov > 0.03) finds.push({ what: 'знак', x: a.c[0], y: a.c[1], z: a.c[2], w: a.hw * 2, h: a.hh * 2, to: 0, kind: 'внахлёст', other: `щиток ${(b.hw * 2).toFixed(2)}×${(b.hh * 2).toFixed(2)} на высоте ${b.c[1].toFixed(2)}`, size: Math.min(ou, ov) });
  }
  return { faces: faces.length, signs: signs.length, tris: tris.length, finds, skipped: [...new Set(skipped)], ground: finds.map((f) => game.groundAt(f.x, f.z)) };
}, box);
await browser.close();
const r = (v, n = 2) => v.toFixed(n);
out.finds.forEach((f, i) => (f.y -= out.ground[i]));
out.finds.sort((a, b) => a.kind.localeCompare(b.kind) || b.size - a.size);
console.log(`Лиц: ${out.faces} (щитков ${out.signs}, линз ${out.faces - out.signs}); треугольников рядом: ${out.tris}; находок: ${out.finds.length}`);
if (out.skipped.length) console.log('Не просмотрены (тяжёлые наборы):', out.skipped.join(', '));
const by = {}; for (const f of out.finds) by[`${f.what} / ${f.kind} / ${f.other}`] = (by[`${f.what} / ${f.kind} / ${f.other}`] ?? 0) + 1;
for (const [k, n] of Object.entries(by).sort((a, b) => b[1] - a[1])) console.log(String(n).padStart(4), k);
const lines = out.finds.map((f) => `${f.kind}\t${f.what}\t(${r(f.x, 1)}; ${r(f.z, 1)})\tвысота ${r(f.y)}\t${r(f.w)}×${r(f.h)}\tкурс ${f.to}\t${f.other}\t${r(f.size * 100, 0)} см`);
fs.mkdirSync('references/clash', { recursive: true }); fs.writeFileSync('references/clash/list.tsv', lines.join('\n') + '\n');
console.log(lines.slice(0, Number(process.env.SHOW ?? 40)).join('\n')); console.log('Весь список: references/clash/list.tsv');
