import { cullTiles } from './tiles';
import { AVENUE_EDGES, buildBridgeRails } from './avenueBridge';
import * as THREE from 'three';
import { Edge, quad } from './facade';
import { Mesher, inRing, offsetRing, type SegGrid } from './geom';
import { LAMPLIGHT, lampLit, lampPosts, lightPools } from './nightlight';
import { bar, block, lathe } from './ornament';
import { granite } from './passportLook';
import { CARVE_STEP, carve, groundAt } from './terrain';
import { glow } from './textures';
import type { Building, CityMap, V2 } from './types';

// Свислочь: русло ниже улиц, гранитная набережная с парапетом, арочные мосты.
// Земля остаётся цельной, а над рекой в ней вырезано «окно» через трафарет (stencil): сначала рисуется земля, затем
// контур реки помечает свои пиксели и стирает в них глубину, и только потом рисуются вода, стенки и своды.
type P3 = [number, number, number];
/** Уровень воды и набережной (в тех же метрах, что рельеф). */
const WATER = -2.6, QUAY = WATER + 1.2;
/** Полоса у кромки, где земля под рекой ещё не опущена, м. */
const SHORE = 2.2;
const C = (s: string) => new THREE.Color(s), smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const river = (map: CityMap) => map.areas.filter((a) => a.river).map((a) => a.outer);

/** Мостовое полотно: ось от реки до реки и половины ширины по обе стороны. */
export interface Deck { /** мост проспекта: перила и тумбы ставит avenueBridge.ts */ avenue: boolean; e: Edge; road: boolean; half: number; s0: number; s1: number; a: V2; d: V2; L: number }
let cache: Deck[] | null = null;
export function riverDecks(map: CityMap): Deck[] {
  if (cache) return cache; const rings = river(map), wet = (p: V2) => rings.some((r) => inRing(p[0], p[1], r)), out: Deck[] = [];
  const rest = map.bridges.map((b) => { const a = b.pts[0], z = b.pts[b.pts.length - 1], L = Math.hypot(z[0] - a[0], z[1] - a[1]); return { ...b, a, L, d: [(z[0] - a[0]) / L, (z[1] - a[1]) / L] as V2, c: [(a[0] + z[0]) / 2, (a[1] + z[1]) / 2] as V2 }; })
    .filter((b) => { for (let s = 0; s <= b.L; s += 1) if (wet([b.a[0] + b.d[0] * s, b.a[1] + b.d[1] * s])) return true; return false; }).sort((p, q) => +q.road - +p.road);
  while (rest.length) { // проезжие части и тротуары одного моста лежат рядом и параллельно
    const m = rest.shift()!, group = [m]; for (let i = rest.length - 1; i >= 0; i--) { const b = rest[i]; if (m.road && Math.abs(b.d[0] * m.d[0] + b.d[1] * m.d[1]) > 0.97 && Math.hypot(b.c[0] - m.c[0], b.c[1] - m.c[1]) < 32) group.push(...rest.splice(i, 1)); }
    const off = group.flatMap((b) => { const o = -(b.c[0] - m.c[0]) * m.d[1] + (b.c[1] - m.c[1]) * m.d[0], w = b.w / 2 + (b.road ? 0.6 : 0.4); return [o - w, o + w]; }), edges = m.road ? AVENUE_EDGES.filter((p) => Math.hypot(p[0] - m.c[0], p[1] - m.c[1]) < 40).map((p) => -(p[0] - m.c[0]) * m.d[1] + (p[1] - m.c[1]) * m.d[0]) : [], ends = edges.length === 2 ? edges : off, lo = Math.min(...ends), hi = Math.max(...ends), mid = (lo + hi) / 2, half = (hi - lo) / 2;
    const at = (s: number, o: number): V2 => [m.c[0] + m.d[0] * s - m.d[1] * o, m.c[1] + m.d[1] * s + m.d[0] * o]; let s0 = 99, s1 = -99;
    for (const o of [lo, mid, hi]) for (let s = 0, k = 0; k < 2; k++) for (s = 0; Math.abs(s) < 60; s += k ? 0.25 : -0.25) if (!wet(at(s, o)) && Math.abs(s) > 3) { s0 = Math.min(s0, s); s1 = Math.max(s1, s); break; }
    const a = at(s0, mid); out.push({ avenue: edges.length === 2, e: new Edge(a, at(s1, mid)), road: m.road, half, s0: 0, s1: s1 - s0, a, d: m.d, L: s1 - s0 });
  }
  return (cache = out);
}
/** Положение точки относительно полотна: вдоль и поперёк. */
const local = (k: Deck, x: number, z: number): V2 => [(x - k.a[0]) * k.d[0] + (z - k.a[1]) * k.d[1], -(x - k.a[0]) * k.d[1] + (z - k.a[1]) * k.d[0]];

/**
 * Улочки вдоль самой воды: номер дороги карты и место на ней, где кончается асфальт перекрёстка. Земля от такой улочки до парапета остаётся на её уровне
 * (в жизни там ровная плитка), к воде обрывается только стенка набережной. Свой уклон улочки лежит в рельефе: опорные высоты в tools/build-terrain.mjs.
 */
const LEVEL: Record<number, V2> = { 365400012: [-7.36, 314.13] };
/** Опускает берега к воде. Улицы, дома и мосты остаются на своей высоте; асфальт сети дорог (перекрёстки шире, чем ось с шириной) — весь, до бордюра; кроме участка сети, лежащего на самом спуске: он опускается вместе с улочкой. */
export function carveRiver(map: CityMap) {
  const rings = river(map); if (!rings.length) return; const decks = riverDecks(map), R = 44, S = CARVE_STEP;
  const all = rings.flat(), x0 = Math.min(...all.map((p) => p[0])) - R - S, z0 = Math.min(...all.map((p) => p[1])) - R - S, nx = Math.ceil((Math.max(...all.map((p) => p[0])) + R + S - x0) / S) + 1, nz = Math.ceil((Math.max(...all.map((p) => p[1])) + R + S - z0) / S) + 1;
  const field = (list: { a: V2; b: V2; w: number }[], reach: number) => { // расстояние до ближайшего отрезка
    const f = new Float32Array(nx * nz).fill(reach);
    for (const { a, b, w } of list) { const dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz || 1, q = reach + w;
      for (let j = Math.max(0, Math.floor((Math.min(a[1], b[1]) - q - z0) / S)); j <= Math.min(nz - 1, (Math.max(a[1], b[1]) + q - z0) / S); j++) for (let i = Math.max(0, Math.floor((Math.min(a[0], b[0]) - q - x0) / S)); i <= Math.min(nx - 1, (Math.max(a[0], b[0]) + q - x0) / S); i++) {
        const x = x0 + i * S, z = z0 + j * S, t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l)), d = Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) - w; if (d < f[j * nx + i]) f[j * nx + i] = d; } }
    return f;
  };
  const loop = (r: V2[]) => r.map((a, i) => ({ a, b: r[(i + 1) % r.length], w: 0 }));
  const bank = field(rings.flatMap(loop), R), road = field(map.roads.filter((r) => r.cls >= 1).flatMap((r) => r.pts.slice(1).map((b, i) => ({ a: r.pts[i], b, w: r.width / 2 }))), 22), house = field(map.buildings.flatMap((b) => loop(b.outer)), 14), k = new Float32Array(nx * nz);
  const lanes = map.roads.filter((r) => LEVEL[r.id]).map((r) => ({ from: LEVEL[r.id], half: r.width / 2, legs: r.pts.slice(1).map((b, i) => { const a = r.pts[i]; return { a, b, L: Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6 }; }) }));
  // Участок сети под такой улочкой узнаётся по оси: она идёт по нему дальше 12 м от перекрёстка. Перекрёстком он не считается: у того берег опускается сразу за бордюром
  const along = (ring: V2[]) => lanes.some(({ legs, from }) => legs.some(({ a, b, L }) => { for (let u = 0; u <= L; u += 3) { const p: V2 = [a[0] + (b[0] - a[0]) * u / L, a[1] + (b[1] - a[1]) * u / L]; if (Math.hypot(p[0] - from[0], p[1] - from[1]) > 12 && inRing(p[0], p[1], ring) && inRing(from[0], from[1], ring)) return true; } return false; }));
  const paved = map.surfaces.filter((q) => q.id < 0 && !along(q.outer)).map((q) => q.outer), edge = field(paved.flatMap(loop), 22);
  // 0 — земля на уровне улочки (до парапета, он в 4–15 м от края), 1 — берег опускается как везде; дальний берег реки в 30 м и больше, его это не задевает.
  // Не ровно 0, а 0,012 (сантиметр-два): по ненулевому понижению drape() узнаёт берег и режет землю мелко, иначе у парапета сквозь крупные куски видна вода
  const level = (x: number, z: number) => lanes.reduce((m, { legs, half }) => {
    let d = 99; for (const { a, b, L } of legs) { const t = Math.max(0, Math.min(1, ((x - a[0]) * (b[0] - a[0]) + (z - a[1]) * (b[1] - a[1])) / (L * L))); d = Math.min(d, Math.hypot(x - a[0] - (b[0] - a[0]) * t, z - a[1] - (b[1] - a[1]) * t)); }
    return Math.min(m, Math.max(0.012, smooth(half + 14, half + 24, d))); }, 1);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const n = j * nx + i, x = x0 + i * S, z = z0 + j * S; if (decks.some((d) => { if (!d.road) return false; const [s, o] = local(d, x, z); return s > -S && s < d.L + S && Math.abs(o) < d.half + S + 1; })) continue;
    if (rings.some((r) => inRing(x, z, r))) k[n] = level(x, z); else if (bank[n] < R) k[n] = (1 - smooth(9, R, bank[n])) * smooth(4, 20, road[n]) * smooth(2.5, 13, house[n]) * (paved.some((r) => inRing(x, z, r)) ? 0 : smooth(5, 20, edge[n])) * level(x, z);
  }
  carve({ x0, z0, nx, nz, k, level: QUAY });
}

/** Слои-трафареты: окно реки, полотна мостов внутри него и стирание глубины. base — земля: под рекой она уходит вглубь, чтобы нигде не выступать над окном. */
export function riverStencil(map: CityMap, scene: THREE.Scene, base: THREE.Object3D, pits: V2[][] = []) {
  const rings = river(map).map((r) => ({ r, x0: Math.min(...r.map((p) => p[0])), x1: Math.max(...r.map((p) => p[0])), z0: Math.min(...r.map((p) => p[1])), z1: Math.max(...r.map((p) => p[1])) })), spans = riverDecks(map);
  // Земля проваливается не у самой кромки, а в SHORE метрах от неё, и режется там кусками не длиннее этого: иначе край провала попадал на берег, и у парапета сквозь землю была видна вода.
  // В самой полосе она лишь немного ниже окна, чтобы не проступать сквозь воду. У мостов кромки нет (там сходятся контуры реки, а земля круто идёт к полотну) — провал сразу.
  const near = (d: Deck, x: number, z: number, w: number) => { const [s, o] = local(d, x, z); return Math.abs(o) < d.half + w && s > -w && s < d.L + w; };
  const inshore = (x: number, z: number, r: V2[]) => !spans.some((d) => near(d, x, z, d.road ? 8 : 3)) && r.some((a, i) => { const b = r[(i + 1) % r.length], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); return (x - a[0] - dx * t) ** 2 + (z - a[1] - dz * t) ** 2 < SHORE * SHORE; });
  base.userData.fine = SHORE;
  base.userData.sink = (x: number, z: number) => { const q = rings.find((q) => x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1 && inRing(x, z, q.r)); return !q || spans.some((d) => Math.abs(local(d, x, z)[1]) < d.half + 0.5 && local(d, x, z)[0] > -1 && local(d, x, z)[0] < d.L + 1) ? 0 : inshore(x, z, q.r) ? 0.4 : 7; };
  const holes = new Mesher(), decks = new Mesher(), white = C('#ffffff');
  for (const r of [...river(map), ...pits]) holes.flat(r, [], 0, white); // pits — лестницы в подземные переходы
  for (const { e, half, L } of riverDecks(map)) decks.flat(([[-3, -half], [L + 3, -half], [L + 3, half], [-3, half]] as V2[]).map(([s, o]) => { const p = e.pt(s, 0, o); return [p[0], p[2]]; }), [], 0, white);
  const add = (m: Mesher, order: number, o: THREE.MeshBasicMaterialParameters) => { const mat = new THREE.MeshBasicMaterial({ depthWrite: false, stencilWrite: true, ...o }), mesh = new THREE.Mesh(m.geometry(true), mat); mesh.renderOrder = order; mesh.userData.ground = true; scene.add(mesh); return mat; };
  add(holes, -99.9, { colorWrite: false, stencilRef: 1, stencilZPass: THREE.ReplaceStencilOp });
  decks.pos.forEach((_, i) => { if (i % 3 === 1) decks.pos[i] = -0.08; });
  add(decks, -99.8, { colorWrite: false, depthWrite: true, stencilRef: 0, stencilZPass: THREE.ReplaceStencilOp });
  const wipe = add(holes, -99.7, { color: 0x6f7d78, depthWrite: true, depthFunc: THREE.AlwaysDepth, stencilRef: 1, stencilFunc: THREE.EqualStencilFunc });
  wipe.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <fog_vertex>', '#include <fog_vertex>\ngl_Position.z = gl_Position.w * 0.999999;'); };
}

const ripples = () => { // карта нормалей: сумма волн, бесшовная
  const N = 256, el = document.createElement('canvas'); el.width = el.height = N; const c = el.getContext('2d')!, d = c.createImageData(N, N), waves = Array.from({ length: 26 }, (_, i) => { const f = 2 + (i % 13) * 1.3, a = i * 2.4; return [Math.round(Math.cos(a) * f), Math.round(Math.sin(a) * f), i * 1.7, 1 / (1.5 + f)]; });
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let gx = 0, gz = 0; for (const [u, v, p, k] of waves) { const s = Math.cos(((u * x + v * y) / N) * 6.28319 + p) * k; gx += s * u; gz += s * v; } const i = (y * N + x) * 4; d.data[i] = 128 + gx * 16; d.data[i + 1] = 128 + gz * 16; d.data[i + 2] = 255; d.data[i + 3] = 255; }
  c.putImageData(d, 0, 0); const t = new THREE.CanvasTexture(el); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
};

/** Открытая вода: в русле и не на мосту. */
export function overWater(map: CityMap) {
  const rings = river(map), decks = riverDecks(map);
  return (x: number, z: number) => rings.some((r) => inRing(x, z, r)) && !decks.some((k) => { const [s, o] = local(k, x, z); return s > -3 && s < k.L + 3 && Math.abs(o) < k.half; });
}
/** Вода, набережная, мосты. Возвращает движение воды и ночной свет. */
export function buildRiver(map: CityMap, scene: THREE.Scene, walls: SegGrid<Building>) {
  const rings = river(map); if (!rings.length) return { tick: () => {}, night: () => {} }; const decks = riverDecks(map);
  const water = new Mesher(), stone = new Mesher(), iron = new Mesher(), grey = C('#a9a08f'), cap = C('#bdb4a2'), wetStone = C('#5f5d4e'), black = C('#23262a');
  for (const r of rings) water.flat(r, [], WATER, C('#ffffff'));
  /** Стена держит машину с той стороны, куда смотрит нормаль [dz, −dx] отрезка p→q: у парапета — с суши, у решётки — с моста. */
  const solid = (p: V2, q: V2) => walls.add(p, q, { id: 0, kind: 'quay', h: 1, min: 0, outer: [p, q], holes: [] }, 3), under = (x: number, z: number) => decks.some((k) => { const [s, o] = local(k, x, z); return s > -4 && s < k.L + 4 && Math.abs(o) < k.half; });

  // Фонари стоят на парапете каждые 12 м; hidden — светильники под сводами, их самих не видно
  const posts: { p: V2; y: number; a: number }[] = [], hidden: P3[] = [];

  // Набережная: стенка из воды, цокольный выступ у воды, парапет с покрытием
  const key = (p: V2) => `${p[0]},${p[1]}`;
  rings.forEach((ring, n) => {
    const other = new Set(rings.filter((_, i) => i !== n).flat().map(key)), pts: V2[] = [], open: boolean[] = [];
    ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]), m = Math.max(1, Math.ceil(L / 3)), shared = other.has(key(p)) && other.has(key(q)); for (let j = 0; j < m; j++) { pts.push([p[0] + ((q[0] - p[0]) * j) / m, p[1] + ((q[1] - p[1]) * j) / m]); open.push(shared); } });
    const inside = (() => { const a = offsetRing(pts, 0.5); return inRing(a[0][0], a[0][1], ring) ? 1 : -1; })(), off = (d: number) => offsetRing(pts, d * inside); // d > 0 — к воде
    const face = off(0), ledge = off(0.35), back = off(-0.45), over = off(0.07), overBack = off(-0.52), y = pts.map((p, i) => groundAt(back[i][0], back[i][1]) * 0.5 + groundAt(p[0], p[1]) * 0.5);
    let run = 6;
    pts.forEach((p, i) => {
      if (open[i]) return; const j = (i + 1) % pts.length, m: V2 = [(p[0] + pts[j][0]) / 2, (p[1] + pts[j][1]) / 2], hid = under(...m), len = Math.hypot(pts[j][0] - p[0], pts[j][1] - p[1]);
      const strip = (a: V2[], ya: number | number[], b: V2[], yb: number | number[], c: THREE.Color, out: P3) => { const Y = (v: number | number[], k: number) => (typeof v === 'number' ? v : v[k]), h = (v: number) => v / 3; quad(stone, [[a[i][0], Y(ya, i), a[i][1]], [a[j][0], Y(ya, j), a[j][1]], [b[j][0], Y(yb, j), b[j][1]], [b[i][0], Y(yb, i), b[i][1]]], out, c, [[(i % 40), h(Y(ya, i))], [(i % 40) + len / 3, h(Y(ya, j))], [(i % 40) + len / 3, h(Y(yb, j)) + 0.1], [(i % 40), h(Y(yb, i)) + 0.1]]); };
      const w: V2 = [ledge[i][0] - face[i][0], ledge[i][1] - face[i][1]], l = Math.hypot(...w) || 1, N: P3 = [w[0] / l, 0, w[1] / l], B: P3 = [-N[0], 0, -N[2]], U: P3 = [0, 1, 0], top = y.map((v) => v + 0.85), cy = y.map((v) => v + 1);
      strip(ledge, WATER - 0.8, ledge, WATER + 0.28, wetStone, N); strip(ledge, WATER + 0.28, face, WATER + 0.34, cap, U); if (hid) { strip(face, WATER, face, y.map((v) => v - 0.5), grey, N); return; }
      strip(face, WATER + 0.3, face, top, grey, N); strip(back, y.map((v) => v - 0.8), back, top, grey, B); strip(over, top, over, cy, cap, N); strip(overBack, top, overBack, cy, cap, B); strip(over, cy, overBack, cy, cap, U); strip(face, top, over, top, cap, [0, -1, 0]);
      run += len; if (run >= 12 && !decks.some((k) => { const [s, o] = local(k, ...p); return s > -12 && s < k.L + 12 && Math.abs(o) < k.half + 2; })) { run = 0; posts.push({ p: [(over[i][0] + overBack[i][0]) / 2, (over[i][1] + overBack[i][1]) / 2], y: cy[i], a: Math.atan2(-N[0], -N[2]) }); }
      if (inside > 0) solid(back[j], back[i]); else solid(back[i], back[j]);
    });
  });

  const swaps: (() => void)[] = []; // подмена решётки моста на простую вдали
  for (const k of decks) {
    const { e, half, L, road } = k, H = (s: number, o: number) => { const p = e.pt(s, 0, o); return groundAt(p[0], p[2]); };
    const wet = (s: number, o: number) => { const p = e.pt(s, 0, o); return rings.some((r) => inRing(p[0], p[2], r)); }, N = road ? 28 : 8;
    // Концы пролёта у каждого края свои: река подходит к мосту наискосок
    const ends = [-half, half].map((o) => { let a = L / 2, b = L / 2; while (a > -4 && wet(a, o * 0.98)) a -= 0.2; while (b < L + 4 && wet(b, o * 0.98)) b += 0.2; return [a, b]; });
    const soffit = (i: number, side: number): P3 => { const [a, b] = ends[side], t = i / N, s = a + (b - a) * t, o = side ? half : -half, deck = H(s, o); return e.pt(s, road ? WATER + 0.35 + (Math.min(H(a, o), H(b, o), deck) - 0.75 - WATER - 0.35) * Math.pow(1 - (2 * t - 1) ** 2, 0.75) : deck - 0.4, o); };
    for (const side of [0, 1]) for (const t of road ? [0.1, 0.5, 0.9] : [0.15, 0.85]) { const p = soffit(Math.round(N * t), side); hidden.push([p[0], Math.max(WATER + 0.9, p[1] - 2.6), p[2]]); }
    for (let i = 0; i < N; i++) {
      const [p, q, r, s] = [soffit(i, 0), soffit(i + 1, 0), soffit(i + 1, 1), soffit(i, 1)], t = (i + 0.5) / N - 0.5; quad(stone, [p, q, r, s], [e.u[0] * -t, -1, e.u[1] * -t], C('#77736a'), [[0, i / 2], [0, i / 2 + 0.5], [half * 0.67, i / 2 + 0.5], [half * 0.67, i / 2]]);
      for (const side of [0, 1]) { // щёки свода: клинчатый камень над аркой и облицовка до полотна
        const [a, b] = side ? [s, r] : [p, q], n: P3 = side ? [e.n[0], 0, e.n[1]] : [-e.n[0], 0, -e.n[1]], out = (v: P3, y: number, d: number): P3 => [v[0] + n[0] * d, y, v[2] + n[2] * d], ga = groundAt(a[0], a[2]) + 0.02, gb = groundAt(b[0], b[2]) + 0.02, u: V2 = [(i * L) / N / 3, ((i + 1) * L) / N / 3];
        quad(stone, [a, b, out(b, gb, 0), out(a, ga, 0)], n, i % 2 ? grey : C('#a39b8b'), [[u[0], a[1] / 3], [u[1], b[1] / 3], [u[1], gb / 3], [u[0], ga / 3]]);
        if (road) { const T = 0.55, ta = Math.min(ga - 0.35, a[1] + T), tb = Math.min(gb - 0.35, b[1] + T); quad(stone, [out(a, a[1], 0.1), out(b, b[1], 0.1), out(b, tb, 0.1), out(a, ta, 0.1)], n, i % 2 ? cap : C('#b0a795'), [[u[0], 0], [u[1], 0], [u[1], 0.18], [u[0], 0.18]]); quad(stone, [a, b, out(b, b[1], 0.1), out(a, a[1], 0.1)], [0, -1, 0], cap, [[0, 0], [1, 0], [1, 0.1], [0, 0.1]]); quad(stone, [out(a, ta, 0), out(b, tb, 0), out(b, tb, 0.1), out(a, ta, 0.1)], [0, 1, 0], cap, [[0, 0], [1, 0], [1, 0.1], [0, 0.1]]); }
      }
    }
    if (k.avenue) swaps.push(buildBridgeRails(scene, solid));
    // Карниз, решётка и тумбы
    for (const side of [-1, 1]) {
      const [a, b] = ends[side < 0 ? 0 : 1], s0 = a - (road ? 9 : 1), s1 = b + (road ? 9 : 1), o = side * half, P = (s: number, y: number, d = 0): P3 => e.pt(s, H(s, o * 0.97) + y, o + side * d), step = road ? 2.3 : 2, n = Math.max(2, Math.round((s1 - s0) / step)), w = (s1 - s0) / n;
      const end = P(s1, 0), start = P(s0, 0); if (!k.avenue) { const p: V2 = [start[0], start[2]], q: V2 = [end[0], end[2]]; if (side > 0) solid(q, p); else solid(p, q); }
      for (let i = 0; i < n; i++) {
        const p = s0 + i * w, q = p + w, y = Math.min(H(p, o * 0.97), H(q, o * 0.97)), v = Math.max(H(p, o * 0.97), H(q, o * 0.97)), lo = side > 0 ? o - 0.3 : o - 0.22, hi = lo + 0.52; block(e, stone, p, q, y - 0.35, v + (k.avenue ? 0.17 : 0.16), lo, hi, cap); e.cap(stone, p, q, y - 0.35, lo, hi, -1, cap); if (k.avenue) continue;
        const B = (s: number, h: number): P3 => { const g = P(s, h); g[1] = Math.max(g[1], v + h * 0.99 - 0.02); return g; };
        bar(iron, B(p, 1.12), B(q, 1.12), 0.035, black); bar(iron, B(p, 0.28), B(q, 0.28), 0.025, black); bar(iron, B(p, 0.1), B(p, 1.25), 0.045, black);
        if (road) { bar(iron, B(p, 0.98), B(q, 0.98), 0.018, black); for (const m of [p + w * 0.27, p + w * 0.73]) { for (let j = 0; j < 14; j++) { const A = (j / 14) * 6.2832, D = ((j + 1) / 14) * 6.2832; bar(iron, B(m + Math.cos(A) * 0.33, 0.63 + Math.sin(A) * 0.33), B(m + Math.cos(D) * 0.33, 0.63 + Math.sin(D) * 0.33), 0.022, black); if (j % 2) bar(iron, B(m, 0.63), B(m + Math.cos(A) * 0.33, 0.63 + Math.sin(A) * 0.33), 0.012, black); } } bar(iron, B(p + w / 2, 0.28), B(p + w / 2, 0.98), 0.02, black); lathe(iron, B(p, 0), B(p, 1.25)[1], [[0.05, 0], [0.075, 0.06], [0.05, 0.12], [0.01, 0.15]], 8, black); }
        else for (let j = 1; j < 14; j++) bar(iron, B(p + (w * j) / 14, 0.28), B(p + (w * j) / 14, 1.12), 0.012, black);
      }
      if (road) {
        for (const s of k.avenue ? [] : [s0, (a + b) / 2, s1]) { const y = H(s, o * 0.97); block(e, stone, s - 0.45, s + 0.45, y - 0.5, y + 1.35, o - 0.32, o + 0.32, grey); block(e, stone, s - 0.52, s + 0.52, y + 1.35, y + 1.5, o - 0.39, o + 0.39, cap); }
        for (const s of [a + (b - a) * 0.09, b - (b - a) * 0.09]) { // круглые ниши на щеках
          const y = H(s, o * 0.97) - 1.35, n: P3 = [e.n[0] * side, 0, e.n[1] * side]; for (let j = 0; j < 18; j++) { const A = (j / 18) * 6.2832, D = ((j + 1) / 18) * 6.2832, R = (t: number, r: number, d: number): P3 => e.pt(s + Math.cos(t) * r, y + Math.sin(t) * r, o + side * d); quad(stone, [R(A, 0.36, 0.03), R(D, 0.36, 0.03), R(D, 0, 0.03), R(A, 0, 0.03)], n, C('#3f3d38'), [[0, 0], [0.1, 0], [0.1, 0.1], [0, 0.1]]); quad(stone, [R(A, 0.36, 0.09), R(D, 0.36, 0.09), R(D, 0.5, 0.09), R(A, 0.5, 0.09)], n, cap, [[0, 0], [0.1, 0], [0.1, 0.1], [0, 0.1]]); }
        }
      }
    }
  }

  const add = (m: Mesher, mat: THREE.Material, cast: boolean) => { const o = new THREE.Mesh(m.geometry(), mat); o.castShadow = cast; o.receiveShadow = true; o.userData.level = true; scene.add(o); return o; };
  const masonry = new THREE.MeshStandardMaterial({ map: granite(), vertexColors: true, roughness: 0.85 }), H = 2.9;
  lampLit(add(stone, masonry, true).geometry, masonry, [...posts.map((l) => ({ at: [l.p[0], l.y + H, l.p[1]] as P3, power: 1.6 })), ...hidden.map((at) => ({ at, power: 1.1 }))], 'quay');
  const lathed = (r: V2[], n: number) => new THREE.LatheGeometry(r.map(([x, y]) => new THREE.Vector2(x, y)), n), m4 = new THREE.Matrix4(), bulb = new THREE.MeshBasicMaterial({ color: 0xe4e4dc });
  const rank = (g: THREE.BufferGeometry, mat: THREE.Material, cast: boolean) => { const o = new THREE.InstancedMesh(g, mat, posts.length); posts.forEach((l, i) => o.setMatrixAt(i, m4.makeTranslation(l.p[0], l.y, l.p[1]))); o.castShadow = cast; o.userData.level = true; scene.add(o); };
  rank(lathed([[0.17, -0.02], [0.17, 0.12], [0.1, 0.2], [0.07, 0.5], [0.09, 0.55], [0.045, 0.62], [0.035, 2.5], [0.1, 2.56], [0.12, 2.68], [0, 2.7]], 10), new THREE.MeshStandardMaterial({ color: 0x23262a, roughness: 0.55, metalness: 0.4 }), true);
  rank(new THREE.SphereGeometry(0.21, 14, 10).translate(0, H, 0), bulb, false);
  for (const l of posts) lampPosts.push({ p: l.p, h: l.y + H - groundAt(...l.p) });
  const pool = new THREE.MeshBasicMaterial({ map: glow(), color: LAMPLIGHT, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }), pools = lightPools(posts.map((l) => ({ p: l.p, a: l.a })), 12, 1.5, pool, overWater(map)); pools.visible = false; scene.add(pools);
  add(iron, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.4 }), true);
  const time = { value: 0 }, wave = ripples(), surface = new THREE.MeshStandardMaterial({ color: 0x3a4630, roughness: 0.08, normalMap: wave, envMapIntensity: 1.25 });
  // Отражение берегов: сцена, снятая камерой, перевёрнутой относительно воды. Дорого, поэтому только у реки и не на низком качестве (там нет теней)
  const mirror = { map: { value: null as THREE.Texture | null }, on: { value: 0 }, matrix: { value: new THREE.Matrix4() } }, target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, stencilBuffer: true }), eye = new THREE.PerspectiveCamera(), size = new THREE.Vector2(), shores = rings.flat(); let turn = 0, shown = false, light: THREE.DirectionalLight | undefined;
  mirror.map.value = target.texture;
  const reflect = (mesh: THREE.Mesh, renderer: THREE.WebGLRenderer, camera: THREE.Camera) => {
    if (!(camera instanceof THREE.PerspectiveCamera) || camera === eye || camera.near > 0.5) { mirror.on.value = 0; return; } // зеркала машины и отражения на кузове обходятся небом
    light ??= scene.children.find((o): o is THREE.DirectionalLight => o instanceof THREE.DirectionalLight); const { x, y, z } = camera.position, high = (light?.shadow.mapSize.x ?? 0) > 2048;
    if (!light?.castShadow || y - WATER > 90 || !shores.some((p) => Math.hypot(p[0] - x, p[1] - z) < 230)) { mirror.on.value = 0; shown = false; return; }
    const fresh = !shown; shown = true; mirror.on.value = 1; if (turn++ % 2 && !high && !fresh) return;
    renderer.getDrawingBufferSize(size).multiplyScalar(high ? 0.6 : 0.4).floor(); if (target.width !== size.x || target.height !== size.y) target.setSize(size.x, size.y);
    // Положение и оси камеры отражаются по высоте; третий столбец меняет знак, чтобы система осталась правой
    const e = camera.matrixWorld.elements; eye.matrixAutoUpdate = false; eye.matrixWorldAutoUpdate = false; eye.matrixWorld.set(e[0], -e[4], e[8], e[12], -e[1], e[5], -e[9], 2 * WATER - e[13], e[2], -e[6], e[10], e[14], 0, 0, 0, 1); eye.matrixWorldInverse.copy(eye.matrixWorld).invert();
    eye.position.set(x, 2 * WATER - y, z); eye.near = camera.near; eye.far = camera.far; eye.fov = camera.fov; eye.projectionMatrix.copy(camera.projectionMatrix); eye.layers.mask = camera.layers.mask;
    mirror.matrix.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse);
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -WATER).applyMatrix4(eye.matrixWorldInverse), k = new THREE.Vector4(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant), pe = eye.projectionMatrix.elements; // всё ниже воды отсекается наклонной ближней плоскостью
    const q = new THREE.Vector4((Math.sign(k.x) + pe[8]) / pe[0], (Math.sign(k.y) + pe[9]) / pe[5], -1, (1 + pe[10]) / pe[14]); k.multiplyScalar(2 / k.dot(q)); pe[2] = k.x; pe[6] = k.y; pe[10] = k.z + 1; pe[14] = k.w; eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert();
    const was = renderer.getRenderTarget(), shadows = renderer.shadowMap.autoUpdate; mesh.visible = false; renderer.shadowMap.autoUpdate = false; renderer.setRenderTarget(target); renderer.state.buffers.depth.setMask(true); renderer.clear(); cullTiles(camera.position, 400); renderer.render(scene, eye); cullTiles(camera.position, (scene.fog as THREE.Fog | null)?.far ?? Infinity);
    renderer.setRenderTarget(was); renderer.shadowMap.autoUpdate = shadows; mesh.visible = true;
  };
  surface.onBeforeCompile = (s) => { // две бегущие навстречу ряби; вдали волны сглаживаются
    s.uniforms.uTime = time; s.uniforms.uMirror = mirror.map; s.uniforms.uMirrorOn = mirror.on; s.uniforms.uMirrorMatrix = mirror.matrix;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vFlow; varying vec4 vMirror; uniform mat4 uMirrorMatrix;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFlow = position; vMirror = uMirrorMatrix * vec4(position, 1.0);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vFlow; varying vec4 vMirror; uniform float uTime; uniform float uMirrorOn; uniform sampler2D uMirror;')
      .replace('#include <opaque_fragment>', `if (uMirrorOn > 0.5) {
        float facing = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), rim = 0.04 + 0.86 * pow(1.0 - facing, 4.0);
        vec3 shore = texture2D(uMirror, clamp(vMirror.xy / vMirror.w + flow * 0.16, 0.002, 0.998)).rgb;
        outgoingLight = (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse) * (1.0 - rim) + reflectedLight.directSpecular + shore * rim;
      }
      #include <opaque_fragment>`)
      .replace('#include <normal_fragment_maps>', `vec2 w1 = texture2D(normalMap, vFlow.xz / 3.6 + vec2(uTime * 0.018, uTime * 0.011)).xy, w2 = texture2D(normalMap, vFlow.zx / 8.5 - vec2(uTime * 0.007, uTime * 0.012)).xy;
      vec2 flow = (w1 + w2 - 1.0) * 0.11 / (1.0 + length(vViewPosition) * 0.012); normal = normalize((viewMatrix * vec4(flow.x, 1.0, flow.y, 0.0)).xyz);`);
  };
  add(water, surface, false); const sheet = scene.children.at(-1) as THREE.Mesh; sheet.onBeforeRender = (renderer, _scene, camera) => reflect(sheet, renderer as THREE.WebGLRenderer, camera);
  return {
    tick: (t: number) => { time.value = t % 3600; for (const f of swaps) f(); },
    night: (k: number) => { bulb.color.set(0xe4e4dc).lerp(C('#ffe2b0'), Math.min(1, k * 2)).multiplyScalar(k < 0.1 ? 1 : 1 + k * 2); pool.opacity = k * 0.5; pools.visible = k > 0.02; },
  };
}
