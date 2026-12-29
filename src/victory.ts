import * as THREE from 'three';
import { Mesher, hash, inRing, offsetRing } from './geom';
import { dark, lampTouched } from './nightlight';
import { joined, lampSpots, loadSquare, look, scatter, veined } from './squareKit';
import type { Plant } from './street';
import { groundAt } from './terrain';
import * as tex from './textures';
import type { Building, CityMap, V2 } from './types';

// Площадь Победы. План островка снят со спутникового снимка (12 см на точку), вид предметов — с панорам и фотографий.
// Местные оси: ноль — центр обелиска, x — поперёк проспекта, z — вперёд, к вечному огню (на юго-запад).
export { loadSquare };
const ANGLE = -0.877, SIN = Math.sin(ANGLE), COS = Math.cos(ANGLE), CENTRE: V2 = [432.5, -297.3];
/** Местные размеры сняты со снимка при 0,1217 м на точку, а верно 0,12361 (x = 340,47 + 0,12361·px, z = −352,29 + 0,12361·py для …-krupno.jpg). */
const K = 1.0157;
const world = (x: number, z: number): V2 => [CENTRE[0] + (COS * x + SIN * z) * K, CENTRE[1] + (COS * z - SIN * x) * K];
const local = ([x, z]: V2): V2 => [(COS * (x - CENTRE[0]) - SIN * (z - CENTRE[1])) / K, (SIN * (x - CENTRE[0]) + COS * (z - CENTRE[1])) / K];
/** Ось симметрии островка чуть правее обелиска. */
const AXIS = 0.4;
/** Край островка в местных осях. */
let shore: V2[] = [];

/** Запасной край островка — по осям кольцевой дороги, если контура проезжей части нет. */
function islandByRoads(map: CityMap): V2[] {
  const [vx, vz] = map.victory, rest = map.roads.filter((r) => r.round && r.pts.every((p) => Math.hypot(p[0] - vx, p[1] - vz) < 90)), ring: V2[] = [];
  if (!rest.length) return []; const w = rest[0].width; ring.push(...rest.shift()!.pts);
  while (rest.length) { const t = ring[ring.length - 1], i = rest.findIndex((r) => Math.hypot(r.pts[0][0] - t[0], r.pts[0][1] - t[1]) < 1); if (i < 0) break; ring.push(...rest.splice(i, 1)[0].pts.slice(1)); }
  const clean = ring.filter((p, i) => { const q = ring[(i + 1) % ring.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.5; });
  const area = (r: V2[]) => Math.abs(r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)), a = offsetRing(clean, w / 2 + 0.3), b = offsetRing(clean, -w / 2 - 0.3);
  return area(a) < area(b) ? a : b;
}
/** Край островка — внутренний край настоящего контура проезжей части. В OSM кольцо разрезано на две половины: их внутренние дуги сходятся в двух общих точках. */
export function victoryIsland(map: CityMap): V2[] { const r = findIsland(map); shore = r.map(local); return r; }
function findIsland(map: CityMap): V2[] {
  const far = (p: V2) => Math.hypot(p[0] - map.victory[0], p[1] - map.victory[1]), same = (a: V2, b: V2) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.05, long = (r: V2[]) => r.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - r[i - 1][0], p[1] - r[i - 1][1]) : 0), 0);
  const [a, b] = map.surfaces.map((s) => s.outer).filter((r) => r.some((p) => far(p) < 35)); if (!a || !b) return islandByRoads(map);
  const seam = a.filter((p) => b.some((q) => same(p, q))).sort((p, q) => far(p) - far(q)), from = seam[0], to = seam.find((p) => (p[0] - map.victory[0]) * (from[0] - map.victory[0]) + (p[1] - map.victory[1]) * (from[1] - map.victory[1]) < 0); if (!from || !to) return islandByRoads(map);
  /** Кратчайший путь по кромке половины от одного шва до другого. */
  const arc = (r: V2[], p: V2, q: V2) => { const i = r.findIndex((v) => same(v, p)), turn = [...r.slice(i), ...r.slice(0, i)], k = turn.findIndex((v) => same(v, q)), one = turn.slice(0, k + 1), two = [turn[0], ...turn.slice(k).reverse()]; return long(one) < long(two) ? one : two; };
  return [...arc(a, from, to).slice(0, -1), ...arc(b, to, from).slice(0, -1)];
}

// ---------- План островка ----------
/** Обрезает многоугольник полуплоскостями a·x + b·z ≤ c. */
function clip(r: V2[], planes: [number, number, number][]) {
  for (const [a, b, c] of planes) { const out: V2[] = []; r.forEach((p, i) => { const q = r[(i + 1) % r.length], d = a * p[0] + b * p[1] - c, e = a * q[0] + b * q[1] - c; if (d <= 0) out.push(p); if (d <= 0 !== e <= 0) { const t = d / (d - e); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); } }); r = out; if (!r.length) break; }
  return r;
}
/** Газоны: полуплоскости по обе стороны оси, k = ±1. Счёт x — от оси симметрии наружу. */
const LAWNS: [number, number, number][][] = [
  [[0, 1, -20.4], [-1, 0, -2.4]], [[-1, 1, -27.6], [0, 1, -3.4], [-1, 0, -2.4]], [[-1, 0, -19.4], [0, 1, -3.4]], // дуга за обелиском, разрезанная проходами
  [[0, -1, -2.7], [0, 1, 20.3], [-1, -0.4, -20.4], [-1, 0, -16.1]], // цветник с косыми рядами
  [[0, -1, -20.3], [0, 1, 38.3], [-1, 0, -15.7], [1, 0, 18.4]], // полоса между камнями и гранитной стенкой
  [[0, -1, -42.8], [0, 1, 67.5], [-1, 0, -14.6]], // газон вокруг выхода метро
];
/** Края островка внутрь на d. */
const inset = (d: number) => { const a = offsetRing(shore, d), b = offsetRing(shore, -d), far = (r: V2[]) => r.reduce((s, p) => s + Math.hypot(p[0], p[1] - 23), 0); return far(a) < far(b) ? a : b; };
const lawns = (gap: number) => { const r = inset(gap); return [-1, 1].flatMap((k) => LAWNS.map((l) => clip(r, l.map(([a, b, c]) => [a * k, b, c + a * k * AXIS] as [number, number, number])))).filter((q) => q.length > 2); };
// Ряды камней и приподнятая клумба с елями стоят на 0,22 м юго-восточнее оси обелиска; всё снято со снимка. x — наружу от MID.
const MID = 0.62, ROW = (k: number) => Array.from({ length: 6 }, (_, i) => 23.3 - k * 0.15 + i * 2.3), WALL = { high: 0.34, wide: 0.32 };
/** Клумба с елями, края стенки снаружи: четыре угла, счёт от ближнего к обелиску внутреннего. От стенки до кромки дороги не меньше метра: бордюр и щебень. */
const terrace = (k: number, d = 0): V2[] => {
  const r = inset(1), edge = (z: number) => r.reduce((b, p, i) => { const q = r[(i + 1) % r.length]; return p[1] > z !== q[1] > z && Math.sign(p[0]) === k ? Math.abs(p[0] + ((q[0] - p[0]) * (z - p[1])) / (q[1] - p[1]) - MID) : b; }, 99), out = k < 0 ? 22.9 : 23.5, z0 = 20.3 - k * 0.2, z1 = z0 + 17.5;
  return [[18.05 + d, z0 + d], [Math.min(out, edge(z0)) - d, z0 + d], [Math.min(out, edge(z1)) - d, z1 - d], [18.05 + d, z1 - d]].map(([x, z]): V2 => [MID + k * x, z]);
};
const turf = new THREE.Color('#86c25c');
/** Слои земли: гранитные плиты со всем рисунком одной картинкой, поверх — трава. */
export function islandGround(island: V2[]) {
  const plaza = new Mesher(), grass = new Mesher(), white = new THREE.Color('#ffffff');
  plaza.flat(island, [], 0, white); for (const l of lawns(0.8)) grass.flat(l.map((p) => world(...p)), [], 0, turf); return { plaza, grass, map: paving() };
}
/** Швы между плитами 1,2 × 0,6 м и зерно гранита: вблизи картинки на весь островок не хватает. */
export function slabDetail(m: THREE.MeshStandardMaterial) {
  m.onBeforeCompile = (s) => { s.uniforms.uDark = dark; s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.72, 0.42) * uDark * 0.17;').replace('#include <common>', '#include <common>\nuniform float uDark; float gr(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }').replace('#include <map_fragment>', `#include <map_fragment>
    { vec2 q = vec2(vMapUv.x * 56.0, vMapUv.y * 106.0); float row = floor(q.y / 0.6), w = max(fwidth(q.x), fwidth(q.y)), pink = step(79.5, q.y) * step(abs(q.x - 27.4), 13.0);
      vec2 e = vec2(mod(q.x + mod(row, 2.0) * 0.6, 1.2), q.y - row * 0.6); vec2 d = min(e, vec2(1.2, 0.6) - e);
      float grit = 1.0 - smoothstep(0.1, 0.16, diffuseColor.r), joint = (1.0 - smoothstep(0.006, 0.006 + max(w, 0.006), min(d.x, d.y))) * (1.0 - grit), near = clamp(1.0 - w * 9.0, 0.0, 1.0);
      diffuseColor.rgb *= 1.0 - joint * near * (1.0 - pink) * 0.38; float g = gr(floor(q * 90.0)) - 0.5, g2 = gr(floor(q * 31.0) + 7.0) - 0.5; diffuseColor.rgb *= 1.0 + mix(g * 0.26 + g2 * 0.12, g * 0.5 + g2 * 1.3, grit) * clamp(1.0 - w * 60.0, 0.0, 1.0); }`); };
  m.customProgramCacheKey = () => 'square-slabs';
}
/** Плиты островка. Картинка накрывает прямоугольник местных осей X0…X1 на Z0…Z1. */
function paving() {
  const X0 = -27, X1 = 29, Z0 = -29, Z1 = 77, W = 1024, H = 2048, el = document.createElement('canvas'); el.width = W; el.height = H; const c = el.getContext('2d')!, sx = W / (X1 - X0), sz = H / (Z1 - Z0);
  c.setTransform(sx, 0, 0, sz, -X0 * sx, -Z0 * sz); c.fillStyle = '#a3a5a0'; c.fillRect(X0, Z0, X1 - X0, Z1 - Z0);
  const slab = (x: number, z: number, w: number, h: number, [r, g, b]: number[], n: number) => { const v = (hash(n) - 0.5) * 17; c.fillStyle = `rgb(${r + v},${g + v},${b + v})`; c.fillRect(x + 0.012, z + 0.012, w - 0.024, h - 0.024); };
  for (let j = 0, z = Z0; z < Z1; z += 0.6, j++) for (let x = X0 - (j % 2) * 0.6, i = 0; x < X1; x += 1.2, i++) slab(x, z, 1.2, 0.6, [163, 165, 160], i * 7.3 + j * 131);
  // Восьмиугольная площадка под ступенями светлее и теплее
  const oct = (R: number) => { c.beginPath(); for (let k = 0; k < 8; k++) { const a = ((k + 0.5) * Math.PI) / 4, q = R / Math.cos(Math.PI / 8); c.lineTo(Math.cos(a) * q, Math.sin(a) * q); } c.closePath(); };
  c.save(); oct(19.6); c.clip(); for (let j = 0, z = -20; z < 20; z += 0.6, j++) for (let x = -20.4 - (j % 2) * 0.6, i = 0; x < 20; x += 1.2, i++) slab(x, z, 1.2, 0.6, [176, 173, 160], i * 5.1 + j * 97); c.restore();
  c.lineWidth = 0.3; c.strokeStyle = '#8f9089'; oct(19.6); c.stroke(); oct(17.6); c.stroke();
  // Юго-западный край: прямоугольники розового гранита в серой сетке и узкая розовая полоса вдоль площади
  for (let i = -5; i < 6; i++) for (let j = 0; j < 7; j++) { const x = AXIS + i * 2.6 + 0.15, z = 50.5 + j * 3.6; if (Math.abs(x + 1 - AXIS) > 12 || (Math.abs(i + 0.4) > 3.4 && j < 1)) continue; for (let a = 0; a < 2; a++) for (let b = 0; b < 5; b++) slab(x + a * 1.05, z + b * 0.6, 1.05, 0.6, [168, 124, 110], i * 31 + j * 17 + a * 3 + b); }
  for (const x of [-12.2, 12.2]) for (let z = 41; z < 74; z += 1.2) slab(AXIS + x, z, 0.5, 1.2, [170, 122, 106], z * 3.3 + x);
  // Щебень между бордюром и клумбами
  c.save(); c.beginPath(); for (const p of shore) c.lineTo(...p); c.closePath(); c.clip(); c.beginPath(); for (const k of [-1, 1]) for (const [z, l] of [[2.7, 35.6], [42.8, 24.7]]) c.rect(k < 0 ? X0 : AXIS + 14.6, z, AXIS - 14.6 - X0, l); c.clip(); c.fillStyle = c.strokeStyle = '#4b4a47'; c.lineWidth = 1.7; c.beginPath(); for (const p of shore) c.lineTo(...p); c.closePath(); c.stroke();
  for (const k of [-1, 1]) { const q = terrace(k); c.fillRect(Math.min(q[1][0], q[1][0] + k * 5), q[0][1], 5, q[2][1] - q[0][1]); } c.restore();
  // Каменная кромка газонов и следы времени
  c.lineWidth = 0.44; c.strokeStyle = '#8d8e88'; for (const l of lawns(0.3)) { c.beginPath(); for (const p of l) c.lineTo(...p); c.closePath(); c.stroke(); }
  for (let i = 0; i < 260; i++) { const x = X0 + hash(i) * (X1 - X0), z = Z0 + hash(i + 500) * (Z1 - Z0), r = 0.8 + hash(i + 900) * 3.4, g = c.createRadialGradient(x, z, 0, x, z, r); g.addColorStop(0, hash(i + 70) < 0.6 ? 'rgba(60,62,58,0.09)' : 'rgba(235,235,225,0.1)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(x - r, z - r, r * 2, r * 2); }
  const t = new THREE.CanvasTexture(el); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.flipY = false;
  // Развёртка земли — метры карты: переводим их в местные оси, а те — в доли картинки
  const kx = 1 / (X1 - X0) / K, kz = 1 / (Z1 - Z0) / K; t.matrixAutoUpdate = false;
  t.matrix.set(COS * kx, -SIN * kx, (-COS * CENTRE[0] + SIN * CENTRE[1] - X0 * K) * kx, SIN * kz, COS * kz, (-SIN * CENTRE[0] - COS * CENTRE[1] - Z0 * K) * kz, 0, 0, 1); return t;
}

// ---------- Что где стоит ----------
/** Основания фонарей по снимку; star — на опоре звезда в кольце, talk — динамики, wire — праздничный каркас. Метры карты. */
const LAMPS: { p: V2; star?: true; talk?: true; wire?: true }[] = [
  { p: [371.7, -307.1], wire: true }, { p: [388.6, -322.7], wire: true }, { p: [354.9, -290.2], wire: true }, { p: [347.1, -262.2], wire: true }, { p: [447.2, -247.6], wire: true }, { p: [428.5, -233.1], wire: true }, { p: [481.5, -314.2], star: true }, { p: [483.6, -301.4], wire: true }, { p: [482.1, -283.9], wire: true },
  { p: [477.3, -255.5] }, { p: [401.2, -349.2], wire: true }, { p: [423.8, -347.7], wire: true }, { p: [449.5, -346.9], star: true }, { p: [383.6, -346.7] }, { p: [433.8, -321.4] }, { p: [456.1, -296.2] }, { p: [408.7, -245.5], star: true, talk: true }, { p: [378.4, -282.8], star: true, talk: true },
];
lampSpots.push(...LAMPS.map((l) => l.p));
/** Вазоны с цветами вдоль бордюров, по снимку. */
const VASES: V2[] = [[374.5, -309.8], [377.4, -312.3], [380.1, -314.5], [383, -317.2], [385.7, -319.9], [432, -235.9], [434.9, -238.2], [437.7, -240.5], [440.6, -242.9], [443, -245.2], [483.6, -297.9], [483.6, -295], [483.3, -291.4], [482.7, -288.2], [430.1, -348.9], [434.3, -349.1], [438, -349.1], [442, -348.7], [445.6, -349.2]];
/** Отодвигает предмет от асфальта на gap метров: контур дороги местами расходится со снимком до метра. */
function clear(p: V2, wet: (x: number, z: number) => boolean, gap: number): V2 {
  let [x, z] = p; for (let k = 0; k < 24; k++) { let dx = 0, dz = 0; for (let i = 0; i < 16; i++) { const a = (i * Math.PI) / 8; for (const r of [gap, gap / 2]) if (wet(x + Math.cos(a) * r, z + Math.sin(a) * r)) { dx -= Math.cos(a); dz -= Math.sin(a); } } const l = Math.hypot(dx, dz); if (!l) break; x += (dx / l) * 0.2; z += (dz / l) * 0.2; }
  return [x, z];
}
export interface SquareLamp { p: V2; /** куда смотрит каркас: направление к дороге */ a: number; star?: true; talk?: true; wire?: true }
export function squareLamps(wet: (x: number, z: number) => boolean): SquareLamp[] {
  return LAMPS.map((l) => { const p = clear(l.p, wet, 1.1), [x, z] = local(p), inner = inRing(p[0], p[1], shore.map((q) => world(...q))), q: V2 = inner ? world(AXIS, z) : world(Math.max(-20, Math.min(20, x)), Math.max(0, Math.min(50, z))); return { ...l, p, a: Math.atan2(-(q[1] - p[1]), q[0] - p[0]) }; });
}
/** Снято ли это место со снимка: здесь фонари не расставляются по правилу. */
export const surveyed = (x: number, z: number) => x > 338 && x < 492 && z > -350 && z < -222;
export const squareVases = (wet: (x: number, z: number) => boolean) => VASES.map((p) => clear(p, wet, 1));

/** Ели в ряд за гранитной стенкой: по пять с каждой стороны. */
export const victoryPlants = (): Plant[] => [-1, 1].flatMap((k) => ROW(k).map((z, i): Plant => { const p = world(MID + k * (20 - k * 0.2), z), h = hash(p[0] * 1.9 + p[1] * 5.3); return { p, kind: 'spruce', blue: true, stout: 1.2, scale: ((k < 0 ? 0.33 : 0.3) + hash(i * 3.7 + k) * 0.03) / (0.78 + h * 0.36) }; }));
/** Саженцы в клумбах вдоль дома 37 на улице Киселёва. */
export const streetSaplings = (wet: (x: number, z: number) => boolean): Plant[] => ([[383.3, -373.1], [377.8, -390.4], [397.5, -369], [409.5, -355.3]] as V2[]).map((p) => ({ p: clear(p, wet, 1.6), kind: 'sapling', bed: Math.atan2(0.768, -0.64) }));
/** Выход метро на островке: 5,9 на 3,7 м в каждую сторону от середины, срезанные углы — к дороге. */
const EXIT = { x: 17.2, z: 50, a: 5.9, b: 3.7, c: 1.5 };
const exitRing = (k: number, pad = 0, cut = 0): V2[] => { const { x, z, a, b, c } = EXIT, A = a + pad, B = b + pad; return ([[-A, -b + cut], [-A, B - c], [-A + c, B], [A - c, B], [A, B - c], [A, -b + cut]] as V2[]).map(([u, v]) => world(AXIS + k * (x + v), z + u)); };
/** Проёмы в земле под выходами. */
export const exitHoles = () => [-1, 1].map((k) => exitRing(k, -0.2));
export const inExit = (x: number, z: number, pad: number) => [-1, 1].some((k) => inRing(x, z, exitRing(k, pad, -pad)));
const box = (x0: number, x1: number, z0: number, z1: number): V2[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => world(x, z));
/** Во что упирается машина. */
export function victoryWalls(): V2[][] {
  const out: V2[][] = [Array.from({ length: 16 }, (_, k) => { const i = k >> 1, a = (i * Math.PI) / 4, R = i % 2 ? 17.2 : 15, w = i % 2 ? 2.3 : 6, s = k % 2 ? 1 : -1; return world(Math.cos(a) * R - Math.sin(a) * w * s, Math.sin(a) * R + Math.cos(a) * w * s); }), box(-3.3, 3.3, 20, 26.6)];
  out.push(cafe(-0.1).outline);
  for (const k of [-1, 1]) { const x = MID + k * 14.97, z = ROW(k); out.push(terrace(k).map((p) => world(...p)), exitRing(k), box(x - 0.75, x + 0.75, z[0] - 1.1, z[5] + 1.1)); }
  return out;
}
/** Добавляет препятствия: нормаль [dz, −dx] каждого ребра должна смотреть наружу. */
export function blockSquare(add: (a: V2, b: V2, o: Building) => void) {
  for (const r of victoryWalls()) { const area = r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0), o: Building = { id: 0, kind: 'monument', h: 38, min: 0, outer: r, holes: [] }; r.forEach((p, i) => { const q = r[(i + 1) % r.length]; if (area > 0) add(p, q, o); else add(q, p, o); }); }
}

// ---------- Кафе ----------
/** Терраса кафе «Берёзка» вдоль вогнутого фасада дома 40: точки у стены и внешний край, шаг около 2,6 м. */
function cafe(pad = 0) {
  const wall: V2[] = [[499.5, -303.4], [499.5, -297.5], [498.5, -290.2], [497.2, -283.6], [495.4, -278.1]], st: { p: V2; q: V2 }[] = [];
  wall.forEach((a, i) => { const b = wall[i + 1]; if (!b) return; const l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.round(l / 2.6), at = (t: number): V2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; for (let k = 0; k < n + (i === wall.length - 2 ? 1 : 0); k++) st.push({ p: at(k / n), q: at(k / n) }); });
  st.forEach((s, i) => { const a = st[Math.max(0, i - 1)].p, b = st[Math.min(st.length - 1, i + 1)].p, l = Math.hypot(b[0] - a[0], b[1] - a[1]), n: V2 = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; s.q = [s.p[0] + n[0] * (9.2 + pad), s.p[1] + n[1] * (9.2 + pad)]; });
  return { st, outline: [...st.map((s) => s.p), ...st.map((s) => s.q).reverse()] };
}
/** Зал за стеклом: тёмные стены, полки, тёплые лампы, столы и люди в глубине. */
function interior() {
  const W = 1024, H = 256, el = document.createElement('canvas'); el.width = W; el.height = H; const c = el.getContext('2d')!, g = c.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#6e4c2c'); g.addColorStop(0.35, '#4a3320'); g.addColorStop(0.75, '#241a13'); g.addColorStop(1, '#120e0b'); c.fillStyle = g; c.fillRect(0, 0, W, H);
  for (let i = 0; i < 9; i++) { const x = i * 114 + hash(i) * 30; c.fillStyle = i % 3 ? '#33251a' : '#7d5a35'; c.fillRect(x, 60, 58 + hash(i + 9) * 24, 92); c.fillStyle = 'rgba(255,205,140,0.25)'; for (let k = 0; k < 4; k++) c.fillRect(x + 6 + k * 13, 74 + (k % 2) * 34, 8, 20); }
  for (let i = 0; i < 16; i++) { const x = (i + 0.5) * 64, y = 40 + hash(i * 3) * 22, r = c.createRadialGradient(x, y, 1, x, y, 44); r.addColorStop(0, 'rgba(255,226,170,1)'); r.addColorStop(0.16, 'rgba(255,196,120,0.75)'); r.addColorStop(1, 'rgba(255,170,90,0)'); c.fillStyle = r; c.fillRect(x - 46, y - 46, 92, 92); }
  for (let i = 0; i < 14; i++) { const x = i * 73 + hash(i + 40) * 30; c.fillStyle = '#17110d'; c.fillRect(x, 188, 46, 7); c.fillRect(x + 20, 194, 6, 60); if (hash(i + 77) < 0.6) { c.beginPath(); c.arc(x - 6, 150, 9, 0, 7); c.fill(); c.fillRect(x - 18, 160, 24, 60); } }
  const t = new THREE.CanvasTexture(el); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; return t;
}
const UMBRELLAS: V2[] = [[456.8, -362.6], [461.2, -368.3]];
/** Стеклянная терраса с маркизой и ящиками цветов, летние зонты у дома 37. Возвращает ночной свет. */
function buildCafe(scene: THREE.Scene, wet: (x: number, z: number) => boolean) {
  const { st } = cafe(), frame = new Mesher(), cloth = new Mesher(), glass = new Mesher(), warm = new Mesher(), C = (c: string) => new THREE.Color(c), dark = C('#25272a'), wood = C('#6b625a'), white = C('#e6e4dd'), flowers: THREE.Matrix4[] = [];
  const both = (m: Mesher, a: V2, b: V2, y0: number, y1: number, c: THREE.Color) => { m.wall(a, b, y0, a, b, y1, c); m.wall(b, a, y0, b, a, y1, c); };
  const post = (m: Mesher, [x, z]: V2, w: number, y0: number, y1: number, c: THREE.Color) => { const r: V2[] = [[x - w, z - w], [x + w, z - w], [x + w, z + w], [x - w, z + w]]; r.forEach((a, i) => both(m, a, r[(i + 1) % 4], y0, y1, c)); m.flat(r, [], y1, c); };
  const mix = (a: V2, b: V2, t: number): V2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  st.forEach(({ p, q }, i) => {
    post(frame, q, 0.05, 0, 2.95, dark); const s = st[i + 1]; if (!s) return; const e = mix(p, q, 1.09), f = mix(s.p, s.q, 1.09);
    for (const [a, b] of [[p, s.p], [s.p, p]] as const) cloth.wall(a, b, 3.5, a === p ? e : f, b === p ? e : f, 3, white, [0, 1], [0, 1]);
    both(cloth, e, f, 2.72, 3, C('#d9d6cd')); both(frame, q, s.q, 2.78, 2.9, dark); both(frame, q, s.q, 0, 0.12, dark); both(glass, q, s.q, 0.12, 2.78, C('#ffffff')); const h = mix(q, s.q, 0.5); post(frame, h, 0.025, 0, 2.8, dark);
    warm.wall(mix(p, q, 0.5), mix(s.p, s.q, 0.5), 0.1, mix(p, q, 0.5), mix(s.p, s.q, 0.5), 3.2, C('#ffffff'), [i / 4, (i + 1) / 4], [0, 1]); frame.flat([p, s.p, s.q, q], [], 0.06, C('#4a4038'));
    for (const t of [0.27, 0.73]) { const c = mix(mix(q, s.q, t), mix(p, s.p, t), -0.14), d: V2 = [(s.q[0] - q[0]) / 2.6, (s.q[1] - q[1]) / 2.6], n: V2 = [-d[1], d[0]], k = (u: number, v: number): V2 => [c[0] + d[0] * u + n[0] * v, c[1] + d[1] * u + n[1] * v], r = [k(-0.55, -0.2), k(0.55, -0.2), k(0.55, 0.2), k(-0.55, 0.2)]; r.forEach((a, j) => both(frame, a, r[(j + 1) % 4], 0, 0.62, wood)); for (const u of [-0.36, 0, 0.36]) { const o = k(u, 0); flowers.push(new THREE.Matrix4().makeRotationY(o[0] * 5).scale(new THREE.Vector3(0.7, 0.8, 0.7)).setPosition(o[0], 0.56, o[1])); } }
    // Столики внутри
    const t = mix(mix(p, s.p, 0.5), mix(q, s.q, 0.5), 0.75); post(frame, t, 0.04, 0, 0.72, dark); post(frame, t, 0.38, 0.72, 0.76, C('#8d7458'));
  });
  st.forEach((s, i) => { if (i === 0) both(glass, s.p, s.q, 0.1, 2.9, C('#ffffff')); if (i === st.length - 1) both(frame, s.p, s.q, 0, 3, C('#1d1f21')); }); // дальний от площади торец глухой
  // Буквы над террасой
  const el = document.createElement('canvas'); el.width = 512; el.height = 64; const x = el.getContext('2d')!; x.font = '600 50px Georgia, serif'; x.textBaseline = 'middle'; x.fillStyle = '#efe9da'; [...'БЕРЁЗКА'].forEach((c, i) => { x.textAlign = 'center'; x.fillText(c, 40 + i * 72, 36); });
  const map = new THREE.CanvasTexture(el); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; const [a, b] = [st[2].p, st[4].p], sign = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 0.575), new THREE.MeshStandardMaterial({ map, transparent: true, alphaTest: 0.35, roughness: 0.4, metalness: 0.3, emissive: 0xfff0d0, emissiveMap: map, emissiveIntensity: 0 }));
  const nx = -(b[1] - a[1]), nz = b[0] - a[0], nl = Math.hypot(nx, nz); sign.rotation.y = Math.atan2(nx, nz); const sg = new THREE.Group(); sg.add(sign); sg.position.set((a[0] + b[0]) / 2 + (nx / nl) * 0.35, 0, (a[1] + b[1]) / 2 + (nz / nl) * 0.35); sign.position.y = 4.8; scene.add(sg);
  for (const u of UMBRELLAS) { // зонт на стойке, помост, цветочные ящики
    const c = clear(u, wet, 3.4), a = 0.72, k = (x: number, z: number): V2 => [c[0] + Math.cos(a) * x - Math.sin(a) * z, c[1] + Math.sin(a) * x + Math.cos(a) * z], sq = (r: number) => [k(-r, -r), k(r, -r), k(r, r), k(-r, r)], big = sq(2.35), top = sq(0.12), deck = sq(2.2);
    big.forEach((e, i) => { const j = (i + 1) % 4; cloth.wall(e, big[j], 2.45, top[i], top[j], 3.35, white); cloth.wall(big[j], e, 2.45, top[j], top[i], 3.35, white); both(cloth, e, big[j], 2.25, 2.45, C('#dedbd2')); both(frame, deck[i], deck[j], 0, 0.14, wood); });
    post(frame, c, 0.04, 0, 3.3, dark); frame.flat(deck, [], 0.14, C('#7b6a58')); for (const [x, z] of [[-1.1, -1], [1.1, -1], [-1.1, 1], [1.1, 1]]) { post(frame, k(x, z), 0.04, 0.14, 0.86, dark); post(frame, k(x, z), 0.36, 0.86, 0.9, C('#8d7458')); for (const s of [-1, 1]) post(frame, k(x, z + s * 0.62), 0.2, 0.55, 0.6, dark); }
    for (const x of [-1.5, -0.5, 0.5, 1.5]) { const o = k(x, 2.1); post(frame, o, 0.24, 0.14, 0.6, wood); flowers.push(new THREE.Matrix4().makeRotationY(x).scale(new THREE.Vector3(0.7, 0.8, 0.7)).setPosition(o[0], 0.54, o[1])); }
  }
  const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, ...o }), room = interior(), lit = std({ map: room, emissive: 0xffffff, emissiveMap: room, emissiveIntensity: 0, side: THREE.DoubleSide });
  for (const [m, mat] of [[frame, std({})], [cloth, std({ side: THREE.DoubleSide })], [warm, lit], [glass, std({ transparent: true, opacity: 0.62, color: 0x39434a, roughness: 0.06, metalness: 0.75, envMapIntensity: 1.1, depthWrite: false })]] as const) { const o = new THREE.Mesh(m.geometry(), mat); o.castShadow = m !== glass; o.receiveShadow = true; scene.add(o); }
  scatter(scene, 'Clump', flowers, { shadow: false }); return (k: number) => { lit.emissiveIntensity = k * 1.6; sign.material.emissiveIntensity = k * 0.9; };
}

// ---------- Сборка ----------
const UP = new THREE.Vector3(0, 1, 0), ONE = new THREE.Vector3(1, 1, 1);
/** Матрица предмета: местное место, поворот от оси z и размер. */
const put = (x: number, z: number, turn = 0, y = 0, k = 1) => { const [a, b] = world(x, z); return new THREE.Matrix4().compose(new THREE.Vector3(a, y, b), new THREE.Quaternion().setFromAxisAngle(UP, ANGLE + turn), k === 1 ? ONE : ONE.clone().multiplyScalar(k)); };
/** Предмет, наклонённый вместе с землёй: X — вдоль проспекта, Z — к дороге. */
function tilted(x: number, z: number, side: number) {
  const o = world(x, z), u = world(x, z + side), v = world(x + side, z), ex: V2 = [u[0] - o[0], u[1] - o[1]], ez: V2 = [v[0] - o[0], v[1] - o[1]], y = (a: number, b: number) => groundAt(o[0] + ex[0] * a + ez[0] * b, o[1] + ex[1] * a + ez[1] * b);
  const w = -ex[1] * ez[0] + ex[0] * ez[1] > 0 ? 1 : -1; // X × Y = Z: иначе модель вывернется
  return new THREE.Matrix4().set(ex[0] * w, 0, ez[0], o[0], ((y(5, 0) - y(-5, 0)) / 10) * w, 1, (y(0, 3) - y(0, -3)) / 6, (y(5, 0) + y(-5, 0) + y(0, 3) + y(0, -3)) / 4, ex[1] * w, 0, ez[1], o[1], 0, 0, 0, 1);
}
/** Собирает площадь; возвращает переключатель подсветки и движение огня. */
export function buildVictory(scene: THREE.Scene, wet: (x: number, z: number) => boolean, note: (kind: string, x: number, z: number) => void) {
  const evening = buildCafe(scene, wet);
  const base = groundAt(...CENTRE) + 0.98; // верх ступеней: спереди видно семь, сзади, выше по склону, — пять
  scatter(scene, 'Monument', [put(0, 0, 0, base)], { level: true });
  scatter(scene, 'Wreath', [0, 1, 2, 3].map((i) => { const a = Math.PI / 4 + (i * Math.PI) / 2; return put(Math.sin(a) * 14.95, Math.cos(a) * 14.95, a, base); }), { level: true });
  scatter(scene, 'Flame', [put(0.2, 23.3)]); scatter(scene, 'Exit', [-1, 1].map((k) => tilted(AXIS + k * EXIT.x, EXIT.z, k)), { level: true });
  joined(scene, 'patina', [['BannerM', tilted(AXIS - EXIT.x, EXIT.z, -1)], ['Banner', tilted(AXIS + EXIT.x, EXIT.z, 1)]], 0.35);
  joined(scene, 'stone', [['ExitRamp', tilted(AXIS + EXIT.x, EXIT.z, 1)]], 0.25); // дорожки для колясок — только у выхода к Захарова
  // Камни двенадцати городов-героев лицом к площади: порядок названий — от обелиска, за каждым чёрный светильник
  const at = (k: number, x: number, z: number, y = 0) => put(MID + k * x, z, (-k * Math.PI) / 2, y), rows = [-1, 1].flatMap((k) => ROW(k).map((z) => [k, z])), stones = rows.map(([k, z]) => at(k, 15.2, z));
  scatter(scene, 'City', stones); scatter(scene, 'Bollard', rows.map(([k, z]) => at(k, 16.05, z)));
  joined(scene, 'patina', rows.map(([k, z], i) => [`Name${i}`, at(k, 15.2, z, groundAt(...world(MID + k * 15.2, z)))]));
  // Можжевельник прямо в газоне: у проходов и вдоль края за выходом метро, два разных куста вперемешку
  const pots = [-1, 1].flatMap((k) => [[k * 20.6, -5.2, 1], [k * 18.7, -12, 0.6], [k * 4.2, -21.95, 0], [k * 6.6, -21.75, 0], [k * 15.4, 58.2, 1.5], [k * 15.4, 60.8, 1.6], [k * 15.4, 63.4, 1.5]] as [number, number, number][]).map(([x, z, a], i) => put(AXIS + x, z, a + hash(i * 7.1) * 6.28, 0, 0.8 + hash(i) * 0.45)); for (const n of [0, 1]) scatter(scene, n ? 'Juniper2' : 'Juniper', pots.filter((_, i) => (i >> 1) % 2 === n));
  // Цветы: косые ряды, лента вдоль бордюра у выходов и на задней дуге
  const red: THREE.Matrix4[][] = [[], [], [], []], yellow: THREE.Matrix4[] = [], r = inset(1.5), clump = (l: THREE.Matrix4[], x: number, z: number) => { const h = hash(x * 3.1 + z * 7.7); l.push(put(x + (h - 0.5) * 0.16, z + (hash(h * 91) - 0.5) * 0.16, h * 6.28, 0, 0.85 + h * 0.4)); };
  for (const k of [-1, 1]) {
    const bed = clip(inset(1.3), LAWNS[3].map(([a, b, c]) => [a * k, b, c + a * k * AXIS - 0.5] as [number, number, number]));
    for (let row = 0; row < 4; row++) for (let w = 0; w < 3; w++) for (let t = -14; t < 14; t += 0.38) { const o = (row - 1.5) * 3.5 + (w - 1) * 0.36, x = AXIS + k * (20 + (t * 0.64 + o * 0.77)), z = 11.5 - t * 0.77 + o * 0.64; if (inRing(x, z, bed)) clump(red[k < 0 ? 0 : 1], x, z); }
  }
  r.forEach((p, i) => { const q = r[(i + 1) % r.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]), n: V2 = [-(q[1] - p[1]) / l, (q[0] - p[0]) / l], s = n[0] * (AXIS - p[0]) + n[1] * (23 - p[1]) > 0 ? 1 : -1;
    for (let t = 0.2; t < l; t += 0.38) for (let w = 0; w < 3; w++) { const x = p[0] + ((q[0] - p[0]) * t) / l + n[0] * s * w * 0.36, z = p[1] + ((q[1] - p[1]) * t) / l + n[1] * s * w * 0.36, side = Math.abs(x - AXIS); if (z > 43.4 && side > 15.4) { if (!inExit(...world(x, z), 0.3)) clump(red[x < 0 ? 2 : 3], x, z); } else if (z < -4.2 && side > 3 && w < 2) clump(yellow, x, z); } });
  for (const l of red) scatter(scene, 'Clump', l, { shadow: false }); scatter(scene, 'Clump', yellow, { shadow: false, petals: 0xe6b422 });
  for (const m of [...stones, ...pots]) note('monument', m.elements[12], m.elements[14]);
  // Плиты под камнями и стенка клумбы: брус от p до q, ширина откладывается вправо по ходу; развёртка в метрах / size
  // Низ — у самой земли: плиты площади не пишут глубину, и всё, что ниже них на 10 см, было бы видно
  const bar = (m: Mesher, p: V2, q: V2, wide: number, y0: number, y1: number, color: THREE.Color, size: number) => {
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]), n: V2 = [(-(q[1] - p[1]) / l) * wide, ((q[0] - p[0]) / l) * wide], r = [p, q, [q[0] + n[0], q[1] + n[1]], [p[0] + n[0], p[1] + n[1]]].map((v) => world(v[0], v[1])), c = r.reduce((s, v) => [s[0] + v[0] / 4, s[1] + v[1] / 4], [0, 0]), u0 = hash(p[0] + p[1] * 3.3) * 2, high = (y1 - y0) / size;
    r.forEach((a, i) => { let b = r[(i + 1) % 4], e = a; const out = (b[1] - a[1]) * (a[0] - c[0]) - (b[0] - a[0]) * (a[1] - c[1]); if (out < 0) [e, b] = [b, e]; const w = Math.hypot(b[0] - e[0], b[1] - e[1]) / size; m.wall(e, b, y0, e, b, y1, color, [u0, u0 + w], [i * 0.23, i * 0.23 + high]); });
    const P = r.map((v): [number, number, number] => [v[0], y1, v[1]]), U: V2[] = [[u0, 0.5], [u0 + l / size, 0.5], [u0 + l / size, 0.5 + wide / size], [u0, 0.5 + wide / size]], turn = (r[1][0] - r[0][0]) * (r[2][1] - r[0][1]) - (r[1][1] - r[0][1]) * (r[2][0] - r[0][0]) < 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
    for (const t of [0, 3]) { const [i, j, k] = turn.slice(t, t + 3); m.tri(P[i], P[j], P[k], [0, 1, 0], color, [U[i], U[j], U[k]]); }
  };
  const lit = (m: Mesher, mat: THREE.Material) => { const g = m.geometry(); g.setAttribute('lampGlow', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(0.35), 1)); const o = new THREE.Mesh(g, mat); o.castShadow = o.receiveShadow = true; scene.add(o); };
  const slab = new Mesher(), wall = new Mesher(), dim = new THREE.Color(0.47, 0.5, 0.55), white = new THREE.Color('#ffffff');
  for (const k of [-1, 1]) {
    const z = ROW(k), cuts = [z[0] - 1.1, ...z.flatMap((v) => [v - 0.52, v + 0.52]), z[5] + 1.1]; for (let i = 0; i + 1 < cuts.length; i++) bar(slab, [MID + k * 14.97 + 0.75, cuts[i] + 0.003], [MID + k * 14.97 + 0.75, cuts[i + 1] - 0.003], 1.5, -0.01, 0.09 - (i % 2) * 0.0015, dim, 0.6);
    const [a, b, c, d] = terrace(k), w = WALL.wide, y = WALL.high, side = k * w; // сначала длинные стороны, потом торцы между ними
    bar(wall, k > 0 ? [a[0] + w, a[1]] : a, k > 0 ? [d[0] + w, d[1]] : d, w, -0.03, y, white, 3); bar(wall, k > 0 ? b : [b[0] + w, b[1]], k > 0 ? c : [c[0] + w, c[1]], w, -0.03, y, white, 3);
    for (const [p, q, t] of [[a, b, 0], [d, c, -w]] as [V2, V2, number][]) { const u: V2 = [p[0] + side, p[1] + t], v: V2 = [q[0] - side, q[1] + t]; bar(wall, k > 0 ? u : v, k > 0 ? v : u, w, -0.03, y, white, 3); }
  }
  // Трава клумбы вровень с верхом стенки — отдельной сеткой: слои земли не пишут глубину, сквозь них просвечивала бы стенка
  const top = new Mesher(); for (const k of [-1, 1]) top.flat(terrace(k, WALL.wide - 0.02).map((p) => world(...p)), [], WALL.high - 0.02, turf);
  const lawn = new THREE.Mesh(top.geometry(), new THREE.MeshStandardMaterial({ vertexColors: true, ...tex.pbr('grass', 0.3), roughness: 1 })); lawn.material.color.setScalar(1.5); lawn.receiveShadow = true; scene.add(lawn);
  lit(slab, look().grain); const vein = new THREE.MeshStandardMaterial({ vertexColors: true, map: veined(), roughness: 0.32 }); lampTouched(vein); lit(wall, vein);

  // Пламя: несколько языков с прозрачностью к краям
  const el = document.createElement('canvas'); el.width = 64; el.height = 128; const c = el.getContext('2d')!;
  for (const [col, k] of [['#ff5a0a', 1], ['#ffa726', 0.72], ['#fff2b0', 0.4]] as const) { c.filter = 'blur(3px)'; c.fillStyle = col; c.beginPath(); c.moveTo(32, 128 - 118 * k); c.bezierCurveTo(32 + 14 * k, 128 - 70 * k, 32 + 30 * k, 128 - 40 * k, 32 + 12 * k, 126); c.lineTo(32 - 12 * k, 126); c.bezierCurveTo(32 - 30 * k, 128 - 40 * k, 32 - 8 * k, 128 - 60 * k, 32, 128 - 118 * k); c.fill(); }
  const fire = new THREE.CanvasTexture(el); fire.colorSpace = THREE.SRGBColorSpace; const fm = new THREE.MeshBasicMaterial({ map: fire, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const g = new THREE.Group(), [fx, fz] = world(0.2, 23.3); g.position.set(fx, 0, fz); g.rotation.y = ANGLE; scene.add(g);
  const tongues: THREE.Mesh[] = []; for (let k = 0; k < 3; k++) { const o = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.74 + k * 0.08).translate(0, 0.34, 0), fm); o.position.set(0, 0.2, 0); o.rotation.y = (k * Math.PI) / 3; g.add(o); tongues.push(o); }
  const tick = (t: number) => tongues.forEach((o, k) => { const a = Math.sin(t * 9 + k * 2.1) * 0.5 + Math.sin(t * 17.3 + k) * 0.3; o.scale.set(1 - a * 0.12, 1 + a * 0.2, 1); o.rotation.z = Math.sin(t * 5.3 + k * 1.7) * 0.09; o.rotation.y = (k * Math.PI) / 3 + t * 0.4; });
  // Ночью монумент освещён снизу: камень и бронза слегка светятся тёплым
  const m = look(); return { tick, night: (k: number) => { evening(k); m.bronze.emissiveIntensity = k * 0.55; m.ruby.emissiveIntensity = 0.3 + k * 1.5; m.star.emissiveIntensity = k * 0.9; m.gold.emissiveIntensity = 0.25 + k; m.bulb.emissiveIntensity = 0.7 + k * 0.6; } };
}
