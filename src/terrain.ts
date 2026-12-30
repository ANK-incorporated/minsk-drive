import * as THREE from 'three';
import { fall, fallStep } from './embankment';
import { lift, liftStep } from './roadLift';
import { freed, resized, type Mesher } from './geom';
import type { Building, CityMap, V2 } from './types';

/** Рельеф местности. Город строится на плоскости, а затем drape() поднимает всё на высоту земли; логика игры остаётся двумерной. */
interface Grid { x0: number; z0: number; step: number; nx: number; nz: number; h: number[] }
let grid: Grid | null = null;
/** Русло реки: k — насколько земля опущена к уровню набережной level. */
export interface Carve { x0: number; z0: number; nx: number; nz: number; k: Float32Array; level: number }
export const CARVE_STEP = 4;
let cut: Carve | null = null;
export const carve = (c: Carve) => { cut = c; };
function carved(x: number, z: number) {
  if (!cut) return 0; const u = (x - cut.x0) / CARVE_STEP, v = (z - cut.z0) / CARVE_STEP, i = Math.floor(u), j = Math.floor(v), n = cut.nx; if (i < 0 || j < 0 || i >= n - 1 || j >= cut.nz - 1) return 0;
  const a = u - i, b = v - j, q = j * n + i, k = cut.k; return (k[q] * (1 - a) + k[q + 1] * a) * (1 - b) + (k[q + n] * (1 - a) + k[q + n + 1] * a) * b;
}

/** Есть ли в r метрах русло реки: там земля обрывается к воде. */
export const riverNear = (x: number, z: number, r: number) => [-r, -r / 2, 0, r / 2, r].some((a) => [-r, -r / 2, 0, r / 2, r].some((b) => carved(x + a, z + b) > 0.01));

export async function loadTerrain() {
  const r = await fetch(`${import.meta.env.BASE_URL}terrain.json`); if (!r.ok) throw new Error(`terrain.json: HTTP ${r.status}`);
  grid = await r.json();
}
/** Высота земли в точке, м. За краем сетки продолжается крайнее значение. */
export function groundAt(x: number, z: number) {
  if (!grid) return 0;
  const { x0, z0, step, nx, nz, h } = grid, u = Math.max(0, Math.min(nx - 1.001, (x - x0) / step)), v = Math.max(0, Math.min(nz - 1.001, (z - z0) / step));
  const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * nx + i;
  const y = (h[k] * (1 - a) + h[k + 1] * a) * (1 - b) + (h[k + nx] * (1 - a) + h[k + nx + 1] * a) * b - fall(x, z) + lift(x, z), c = carved(x, z);
  return c ? y - c * Math.max(0, y - cut!.level) : y;
}
/** Уклон в точке: прирост высоты на метр вдоль x и z. */
export const slopeAt = (x: number, z: number, e = 3): V2 => [(groundAt(x + e, z) - groundAt(x - e, z)) / (2 * e), (groundAt(x, z + e) - groundAt(x, z - e)) / (2 * e)];

// ---------- Здания: полы горизонтальные, вниз по склону открывается цоколь ----------
/** Уровень пола первого этажа каждого здания. Части одного здания стоят на общем уровне. fronts — точки главного фасада, если он важнее. */
export function buildingLevels(map: CityMap, fronts: Map<number, V2[]>) {
  const list = map.buildings, up = list.map((_, i) => i), find = (i: number): number => (up[i] === i ? i : (up[i] = find(up[i])));
  const box = list.map((b) => { const xs = b.outer.map((p) => p[0]), zs = b.outer.map((p) => p[1]); return [Math.min(...xs) - 0.3, Math.min(...zs) - 0.3, Math.max(...xs) + 0.3, Math.max(...zs) + 0.3]; });
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++)
    if ((list[i].part || list[j].part) && box[i][0] < box[j][2] && box[j][0] < box[i][2] && box[i][1] < box[j][3] && box[j][1] < box[i][3]) up[find(j)] = find(i);
  const top = new Map<number, number>();
  list.forEach((b, i) => { const k = find(i); for (const p of fronts.get(b.id) ?? b.outer) top.set(k, Math.max(top.get(k) ?? -Infinity, groundAt(p[0], p[1]))); });
  return new Map(list.map((b, i): [Building, number] => [b, top.get(find(i))! - 0.1]));
}
/** Поднимает на уровень здания всё, что добавлено в накопители после предыдущего вызова. */
export function lifter(meshers: Mesher[]) {
  let from = meshers.map((m) => m.pos.length), level = 0;
  return (next: number) => {
    meshers.forEach((m, k) => { for (let i = from[k] + 1; i < m.pos.length; i += 3) m.pos[i] += level; });
    from = meshers.map((m) => m.pos.length); level = next;
  };
}

// ---------- Земля ----------
/** Допуск, м: на сколько плоский треугольник земли может отойти от рельефа. Колёса и предметы стоят по groundAt, так что это и есть видимый зазор. */
const FLAT = 0.02, LONGEST = 64;
/**
 * Делит длинные рёбра пополам, чтобы плоские слои легли на рельеф. Соседние треугольники делятся одинаково, щелей нет.
 * Ребро длиннее limit делится, только если рельеф вдоль него отходит от прямой больше чем на FLAT (или ребро длиннее LONGEST):
 * на ровном месте слой остаётся крупным. Раньше делилось всё подряд до 14 м, и из 250 тыс. треугольников земли получалось 780 тыс.
 * Проба ребра зависит только от него самого (концы упорядочены). Делится всегда самое длинное ребро треугольника; если оно само ровное,
 * сосед его не делит, и стык расходится не больше чем на FLAT — слои земли глубину не пишут, щель в 2 см не видна.
 */
function tessellate(g: THREE.BufferGeometry, limit: (x: number, z: number) => number, h: (x: number, z: number) => number) {
  const bent = (ax: number, az: number, bx: number, bz: number, len: number) => {
    if (ax > bx || (ax === bx && az > bz)) { const tx = ax, tz = az; ax = bx; az = bz; bx = tx; bz = tz; }
    const ha = h(ax, az), hb = h(bx, bz), n = Math.max(1, Math.ceil(len / 10)) * 2; // чётное: середина ребра всегда среди проб
    for (let i = 1; i < n; i++) { const t = i / n; if (Math.abs(h(ax + (bx - ax) * t, az + (bz - az) * t) - (ha + (hb - ha) * t)) > FLAT) return true; }
    return false;
  };
  const names = Object.keys(g.attributes), sizes = names.map((n) => g.attributes[n].itemSize), w = sizes.reduce((a, b) => a + b, 0), count = g.attributes.position.count;
  // Готовые вершины копятся сразу в массиве по 4 байта: обычный список чисел на всю землю занимал в памяти страницы до 170 МБ разом
  let out: Float32Array = new Float32Array(Math.max(4096, count * w * 2)), used = 0;
  const read = (i: number) => { const v: number[] = []; names.forEach((n, k) => { for (let c = 0; c < sizes[k]; c++) v.push(g.attributes[n].getComponent(i, c)); }); return v; };
  const o = names.indexOf('position'), at = sizes.slice(0, o).reduce((a, b) => a + b, 0), stack: number[][] = [];
  for (let i = 0; i < count; i += 3) {
    stack.push(read(i), read(i + 1), read(i + 2));
    while (stack.length) {
      const c = stack.pop()!, b = stack.pop()!, a = stack.pop()!, len = (p: number[], q: number[]) => Math.hypot(p[at] - q[at], p[at + 2] - q[at + 2]);
      const l = [len(a, b), len(b, c), len(c, a)], ends = [[a, b, c], [b, c, a], [c, a, b]], long = l[0] >= l[1] && l[0] >= l[2] ? 0 : l[1] >= l[2] ? 1 : 2;
      // Делить надо, если хоть одно ребро длиннее своего предела и при этом неровное (или слишком длинное). Делится всегда самое длинное ребро:
      // так треугольники не вырождаются в иглы и дробление заведомо кончается
      let need = false;
      for (let e = 0; e < 3 && !need; e++) { const [p, q] = ends[e]; need = l[e] > limit((p[at] + q[at]) / 2, (p[at + 2] + q[at + 2]) / 2) && (l[e] > LONGEST || bent(p[at], p[at + 2], q[at], q[at + 2], l[e])); }
      if (!need && l[long] > limit((ends[long][0][at] + ends[long][1][at]) / 2, (ends[long][0][at + 2] + ends[long][1][at + 2]) / 2)) { // рёбра ровные: проверяем середину треугольника и точки на полпути к вершинам
        const ha = h(a[at], a[at + 2]), hb = h(b[at], b[at + 2]), hc = h(c[at], c[at + 2]);
        for (const [u, v, t] of [[1 / 3, 1 / 3, 1 / 3], [2 / 3, 1 / 6, 1 / 6], [1 / 6, 2 / 3, 1 / 6], [1 / 6, 1 / 6, 2 / 3]]) if (Math.abs(h(a[at] * u + b[at] * v + c[at] * t, a[at + 2] * u + b[at + 2] * v + c[at + 2] * t) - (ha * u + hb * v + hc * t)) > FLAT) { need = true; break; }
      }
      if (need && l[long] > 0.5) { const [p, q, r] = ends[long], m = p.map((v, i) => (v + q[i]) / 2); stack.push(p, m, r, m, q, r); }
      else { if (used + w * 3 > out.length) out = resized(out, out.length * 2); for (let i = 0; i < w; i++) { out[used + i] = a[i]; out[used + w + i] = b[i]; out[used + 2 * w + i] = c[i]; } used += w * 3; }
    }
  }
  const n = used / w, res = new THREE.BufferGeometry(); let s = 0;
  // каждый атрибут выходит в том же виде, в каком пришёл (нормали и цвета — упакованные, см. Mesher): setComponent сам переводит числа в байты
  names.forEach((name, k) => {
    const src = g.attributes[name] as THREE.BufferAttribute, size = sizes[k], made = new THREE.BufferAttribute(new (src.array.constructor as { new (n: number): THREE.TypedArray })(n * size), size, src.normalized);
    for (let i = 0; i < n; i++) for (let c = 0; c < size; c++) made.setComponent(i, c, out[i * w + s + c]);
    res.setAttribute(name, made); s += size;
  });
  freed(out);
  return res;
}
/**
 * Кладёт готовую сцену на рельеф. userData.level — объект уже на своей высоте; userData.ground — слой земли, его надо измельчить;
 * userData.tilt — плоские экземпляры, которые наклоняются вместе с землёй.
 */
export function drape(scene: THREE.Scene, [bx0, bz0, bx1, bz1]: CityMap['bounds']) {
  if (!grid) return;
  const limit = (x: number, z: number) => Math.min(fallStep(x, z), liftStep(x, z), carved(x, z) || [-8, 8].some((d) => carved(x + d, z) || carved(x, z + d)) ? 4.5 : 14 + 0.3 * Math.max(0, bx0 - 200 - x, x - bx1 - 200, bz0 - 200 - z, z - bz1 - 200)), m = new THREE.Matrix4(), t = new THREE.Matrix4();
  const lift = (o: THREE.InstancedMesh) => {
    for (let i = 0; i < o.count; i++) {
      o.getMatrixAt(i, m); const x = m.elements[12], z = m.elements[14], y = groundAt(x, z);
      if (o.userData.tilt) { const [a, b] = slopeAt(x, z, 8); t.set(1, 0, 0, 0, a, 1, b, y - a * x - b * z, 0, 0, 1, 0, 0, 0, 0, 1); m.premultiply(t); } else m.elements[13] += y;
      o.setMatrixAt(i, m);
    }
    o.instanceMatrix.needsUpdate = true; o.computeBoundingSphere();
  };
  for (const o of scene.children) {
    if (o.userData.level || o instanceof THREE.Light) continue;
    if (o instanceof THREE.LOD) { // деревья: экземпляры лежат в мировых координатах внутри уровней
      o.traverse((c) => { if (c instanceof THREE.InstancedMesh) lift(c); }); o.position.y = groundAt(o.position.x, o.position.z); for (const l of o.levels) l.object.position.y = -o.position.y;
    } else if (o instanceof THREE.InstancedMesh) lift(o);
    else if (o instanceof THREE.Mesh) {
      if (o.material instanceof THREE.ShaderMaterial) continue; // небо
      if (o.userData.ground) { const old = o.geometry, sink = o.userData.sink as ((x: number, z: number) => number) | undefined; const fine = o.userData.fine as number | undefined; o.geometry = tessellate(old, fine ? (x, z) => { const l = limit(x, z); return l <= 4.5 ? Math.min(l, fine) : l; } : limit, sink ? (x, z) => groundAt(x, z) - sink(x, z) : groundAt); old.dispose(); }
      const p = o.geometry.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + groundAt(p.getX(i), p.getZ(i)) - (o.userData.sink?.(p.getX(i), p.getZ(i)) ?? 0));
      p.needsUpdate = true; o.geometry.boundingBox = null; o.geometry.computeBoundingSphere();
    } else if (o instanceof THREE.Group) o.position.y += groundAt(o.position.x, o.position.z);
  }
}
