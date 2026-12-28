import * as THREE from 'three';
import { Edge, quad } from './facade';
import { Mesher, hash, offsetRing } from './geom';
import { flood } from './nightlight';
import { block, figure, lathe } from './ornament';
import { granite, weathered } from './passportLook';
import type { Plant } from './street';
import type { CityMap, V2 } from './types';

// Площадь Победы. Местные оси: x — поперёк проспекта, z — от обелиска вперёд, к вечному огню (на юго-запад).
type P3 = [number, number, number];
const ANGLE = -0.877, SIN = Math.sin(ANGLE), COS = Math.cos(ANGLE);
const world = (map: CityMap, x: number, z: number): V2 => [map.victory[0] + COS * x + SIN * z, map.victory[1] - SIN * x + COS * z];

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
export function victoryIsland(map: CityMap): V2[] {
  const far = (p: V2) => Math.hypot(p[0] - map.victory[0], p[1] - map.victory[1]), same = (a: V2, b: V2) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.05, long = (r: V2[]) => r.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - r[i - 1][0], p[1] - r[i - 1][1]) : 0), 0);
  const [a, b] = map.surfaces.map((s) => s.outer).filter((r) => r.some((p) => far(p) < 35)); if (!a || !b) return islandByRoads(map);
  const seam = a.filter((p) => b.some((q) => same(p, q))).sort((p, q) => far(p) - far(q)), from = seam[0], to = seam.find((p) => (p[0] - map.victory[0]) * (from[0] - map.victory[0]) + (p[1] - map.victory[1]) * (from[1] - map.victory[1]) < 0); if (!from || !to) return islandByRoads(map);
  /** Кратчайший путь по кромке половины от одного шва до другого. */
  const arc = (r: V2[], p: V2, q: V2) => { const i = r.findIndex((v) => same(v, p)), turn = [...r.slice(i), ...r.slice(0, i)], k = turn.findIndex((v) => same(v, q)), one = turn.slice(0, k + 1), two = [turn[0], ...turn.slice(k).reverse()]; return long(one) < long(two) ? one : two; };
  return [...arc(a, from, to).slice(0, -1), ...arc(b, to, from).slice(0, -1)];
}
/** Газоны и цветники островка. */
export function victoryBeds(map: CityMap): { pts: V2[]; color: string }[] {
  const bed = (k: number, l: V2[], color: string) => ({ pts: l.map(([x, z]) => world(map, x * k, z)), color }), out = [];
  for (const k of [-1, 1]) out.push(bed(k, [[16.5, 14], [21.4, 14], [21.4, 50], [20.4, 56], [16.5, 58]], '#a9cf6e'), bed(k, [[15.6, 14], [16.5, 14], [16.5, 58], [15.6, 58]], '#d8332c'), bed(k, [[14.9, 14], [15.6, 14], [15.6, 58], [14.9, 58]], '#f0cf35'));
  return out;
}
export const victoryPlants = (map: CityMap): Plant[] => ([[-19, 20], [-21.5, 24], [-19, 28], [-21, 32.5], [-19, 37], [20, 22], [21, 40]] as V2[]).map(([x, z], i) => ({ p: world(map, x, z), kind: 'spruce', scale: 0.36 + hash(i + 3) * 0.12 }));
/** Во что упирается машина: ступени обелиска и гранитные стенки. */
export const victoryWalls = (map: CityMap): V2[][] => [[-9.2, 9.2, -9.2, 9.2], [-19.5, -10.6, -2, 0.4], [10.6, 19.5, -2, 0.4], [-13.5, -9.5, 24.5, 32], [9.5, 13.5, 24.5, 32]].map(([a, b, c, d]) => [[a, c], [b, c], [b, d], [a, d]].map(([x, z]) => world(map, x, z)));

/** Собирает монумент; возвращает переключатель подсветки и движение огня. */
export function buildVictory(map: CityMap, scene: THREE.Scene) {
  const g = new THREE.Group(); g.position.set(map.victory[0], 0, map.victory[1]); g.rotation.y = ANGLE;
  const st = new Mesher(), br = new Mesher(), gold = new Mesher(), red = new Mesher(), C = (c: string) => new THREE.Color(c);
  const grey = C('#8d8b84'), mid = C('#75736d'), dark = C('#4a4642'), rose = C('#7d4a40'), bronze = C('#4c463c'), leaf = C('#5a5a42');
  const tier = (m: Mesher, a: number, b: number, y0: number, y1: number, c: THREE.Color) => { // квадратный ярус, грани могут быть наклонными
    const q = (h: number, i: number): V2 => [[h, h], [-h, h], [-h, -h], [h, -h]][i % 4] as V2;
    for (let i = 0; i < 4; i++) m.wall(q(a, i), q(a, i + 1), y0, q(b, i), q(b, i + 1), y1, c, [0, (2 * a) / 3], [y0 / 3, y1 / 3]);
  };
  const lid = (m: Mesher, h: number, y: number, c: THREE.Color) => quad(m, [[-h, y, -h], [h, y, -h], [h, y, h], [-h, y, h]], [0, 1, 0], c, [[0, 0], [h * 0.67, 0], [h * 0.67, h * 0.67], [0, h * 0.67]]);
  const face = (i: number, h: number) => { const a = (i * Math.PI) / 2, n: V2 = [Math.sin(a), Math.cos(a)], u: V2 = [-n[1], n[0]]; return new Edge([n[0] * h - u[0] * h, n[1] * h - u[1] * h], [n[0] * h + u[0] * h, n[1] * h + u[1] * h]); }; // i = 0 — к вечному огню

  // Ступени и ступенчатое основание
  for (let k = 0; k < 7; k++) { const h = 9 - k * 0.36; tier(st, h, h, k ? k * 0.17 : -2.5, (k + 1) * 0.17, k % 2 ? grey : mid); lid(st, h, (k + 1) * 0.17, grey); }
  tier(st, 6.6, 4.5, 1.19, 3.2, grey); lid(st, 4.5, 3.2, grey); tier(st, 3.95, 3.8, 3.2, 3.5, mid); tier(st, 3.8, 3.35, 3.5, 4.6, grey); tier(st, 3.35, 3.3, 4.6, 5.1, mid); lid(st, 3.3, 5.1, grey);
  tier(st, 2.9, 2.9, 5.1, 8.7, mid); tier(st, 3.3, 3.45, 8.7, 8.95, grey); tier(st, 3.45, 3.45, 8.95, 9.2, grey); quad(st, [[-3.3, 8.7, -3.3], [3.3, 8.7, -3.3], [3.3, 8.7, 3.3], [-3.3, 8.7, 3.3]], [0, -1, 0], mid, [[0, 0], [1, 0], [1, 1], [0, 1]]); lid(st, 3.45, 9.2, grey);
  tier(st, 2.75, 2.7, 9.2, 9.8, mid); lid(st, 2.7, 9.8, grey); tier(st, 2.4, 2.35, 9.8, 10.4, grey); lid(st, 2.35, 10.4, grey); tier(st, 2.1, 1.88, 10.4, 10.8, mid);
  // Ствол с узорными поясами и вершина
  const Y0 = 10.8, Y1 = 33.2, r = (y: number) => 1.84 - ((y - Y0) / (Y1 - Y0)) * 0.36; tier(st, r(Y0), r(Y1), Y0, Y1, grey);
  for (const [y, h] of [[15.4, 0.5], [18.7, 0.4], [21.9, 0.4], [24.6, 0.4], [27.2, 0.4], [30.1, 1.5]]) {
    tier(st, r(y) + 0.035, r(y + h) + 0.035, y, y + h, mid);
    for (let i = 0; i < 4; i++) { const e = face(i, r(y + h / 2)), n = Math.max(6, Math.round(e.len / 0.42)), rows = Math.round(h / 0.42) || 1; for (let j = 0; j < n; j++) for (let k = 0; k < rows; k++) { const s = ((j + 0.5) * e.len) / n, v = y + ((k + 0.5) * h) / rows, w = 0.15; quad(st, [e.pt(s, v - w, 0.06), e.pt(s + w, v, 0.06), e.pt(s, v + w, 0.06), e.pt(s - w, v, 0.06)], [e.n[0], 0, e.n[1]], (j + k) % 2 ? dark : grey, [[0, 0], [0.1, 0], [0.1, 0.1], [0, 0.1]]); } }
  }
  quad(st, [[-1.58, Y1, -1.58], [1.58, Y1, -1.58], [1.58, Y1, 1.58], [-1.58, Y1, 1.58]], [0, -1, 0], mid, [[0, 0], [1, 0], [1, 1], [0, 1]]); tier(st, 1.58, 1.58, Y1, Y1 + 0.18, mid); lid(st, 1.58, Y1 + 0.18, mid); tier(st, 1.46, 0.42, Y1 + 0.18, 36, grey); lid(st, 0.42, 36, grey);

  for (let i = 0; i < 4; i++) {
    const e = face(i, 2.9), L = e.len, n: P3 = [e.n[0], 0, e.n[1]];
    // Горельеф: два ряда фигур, знамёна и оружие, рама
    e.front(br, 0.15, L - 0.15, 5.25, 8.55, 0.03, C('#38342e'));
    for (const [a, b, c, d] of [[0, L, 5.1, 5.3], [0, L, 8.5, 8.7], [0, 0.2, 5.1, 8.7], [L - 0.2, L, 5.1, 8.7]]) block(e, br, a, b, c, d, 0, 0.3, bronze);
    block(e, br, -0.3, 0, 5.1, 8.7, 0, 0.3, bronze);
    for (let k = 0; k < 8; k++) figure(e, 0.65 + (k * (L - 1.3)) / 7, 0.08, 5.3 + hash(i * 9 + k) * 0.25, 2.75 + hash(i * 5 + k) * 0.25, bronze, (hash(k + i * 3) - 0.5) * 1.4, br);
    for (let k = 0; k < 6; k++) figure(e, 0.95 + (k * (L - 1.9)) / 5 + (hash(i + k * 4) - 0.5) * 0.3, 0.27, 5.3, 1.9 + hash(i * 7 + k) * 0.45, C('#5b5347'), (hash(k * 3 + i) - 0.5) * 1.6, br);
    for (let k = 0; k < 7; k++) { const s = 0.7 + hash(i * 11 + k) * (L - 1.4), t = (hash(i * 13 + k) - 0.5) * 1.6, y = 6.4 + hash(k + i) * 0.7; quad(br, [e.pt(s, y, 0.42), e.pt(s + 0.09, y, 0.42), e.pt(s + t + 0.09, y + 1.35, 0.42), e.pt(s + t, y + 1.35, 0.42)], n, C('#6a6050'), [[0, 0], [1, 0], [1, 1], [0, 1]]); }
    // Герб в венке из колосьев внизу ствола
    const f = face(i, r(12.9)), M = f.len / 2, D = (a: number, q: number, o: number): P3 => f.pt(M + Math.cos(a) * q * 0.92, 12.9 + Math.sin(a) * q * 1.12, o), fn: P3 = [f.n[0], 0, f.n[1]], uv: V2[] = [[0, 0], [1, 0], [1, 1], [0, 1]];
    for (let k = 0; k < 24; k++) { const a = (k / 24) * 6.2832, b = ((k + 1) / 24) * 6.2832; quad(br, [D(a, 0, 0.1), D(b, 0, 0.1), D(b, 0.95, 0.1), D(a, 0.95, 0.1)], fn, bronze, uv); quad(br, [D(a, 0.9, 0.12), D((a + b) / 2, 1.35, 0.26), D(b, 0.95, 0.24), D((a + b) / 2, 0.8, 0.2)], fn, k % 2 ? leaf : bronze, uv); }
    for (let k = 0; k < 5; k++) { const a = Math.PI / 2 + (k * 6.2832) / 5; quad(br, [D(a, 0.55, 0.2), D(a + 0.63, 0.22, 0.17), D(0, 0, 0.24), D(a - 0.63, 0.22, 0.17)], fn, C('#77694c'), uv); }
  }
  // Меч и венок на склоне основания, к вечному огню
  const slope = (x: number, t: number): P3 => [x, 1.19 + t * 2.01 + 0.07, 6.6 - t * 2.1 + 0.07], sw = (a: number, b: number, t0: number, t1: number, c: THREE.Color) => quad(br, [slope(a, t0), slope(b, t0), slope(b, t1), slope(a, t1)], [0, 0.72, 0.69], c, [[0, 0], [1, 0], [1, 1], [0, 1]]);
  sw(-2.1, 1.5, 0.62, 0.7, C('#6a6455')); sw(1.5, 1.65, 0.5, 0.82, bronze); sw(1.65, 2.2, 0.63, 0.69, bronze);
  for (let k = 0; k < 22; k++) { const a = (k / 22) * 6.2832; sw(Math.cos(a) * 0.55 - 0.09, Math.cos(a) * 0.55 + 0.09, 0.32 + Math.sin(a) * 0.17, 0.4 + Math.sin(a) * 0.17, k % 2 ? leaf : C('#7a7350')); }

  // Орден «Победа» на вершине: золотые лучи, серебряная звезда с красными гранями, медальон
  lathe(gold, [0, 0, 0], 36, [[0.34, 0], [0.12, 0.2], [0.12, 0.55], [0.3, 0.62], [0.12, 0.75]], 10, C('#d9a93a'));
  const YS = 38.05, S = (a: number, q: number, o: number): P3 => [Math.sin(a) * q, YS + Math.cos(a) * q, o], uv: V2[] = [[0, 0], [1, 0], [1, 1], [0, 1]];
  for (const d of [1, -1]) {
    const nn: P3 = [0, 0, d];
    for (let k = 0; k < 30; k++) { const a = (k / 30) * 6.2832, long = 0.95 + 0.38 * Math.abs(Math.cos(a * 2.5 + Math.PI / 2)); quad(gold, [S(a - 0.1, 0.3, 0.06 * d), S(a - 0.05, long, 0.03 * d), S(a + 0.05, long, 0.03 * d), S(a + 0.1, 0.3, 0.06 * d)], nn, C(k % 2 ? '#e2b445' : '#c9952c'), uv); }
    for (let k = 0; k < 5; k++) { const a = (k * 6.2832) / 5; for (const s of [-1, 1]) { quad(gold, [S(a, 1.36, 0.1 * d), S(a + s * 0.628, 0.56, 0.1 * d), S(0, 0, 0.26 * d), S(a, 0.7, 0.24 * d)], [s * 0.3 * Math.cos(a), 0, d], C('#e9e4d4'), uv); quad(red, [S(a, 1.12, 0.17 * d), S(a + s * 0.5, 0.52, 0.17 * d), S(0, 0, 0.29 * d), S(a, 0.65, 0.27 * d)], nn, C('#b5162a'), uv); } }
    for (let k = 0; k < 18; k++) { const a = (k / 18) * 6.2832, b = ((k + 1) / 18) * 6.2832; quad(gold, [S(a, 0, 0.33 * d), S(b, 0, 0.33 * d), S(b, 0.36, 0.33 * d), S(a, 0.36, 0.33 * d)], nn, C('#5f8f95'), uv); quad(gold, [S(a, 0.36, 0.35 * d), S(b, 0.36, 0.35 * d), S(b, 0.46, 0.3 * d), S(a, 0.46, 0.3 * d)], nn, C('#e2b445'), uv); }
  }

  // Вечный огонь: плита из красного гранита, бронзовая звезда-чаша
  const F = new Edge([4, 17], [-4, 17]), low = -1.2; // спереди — к площади
  block(F, st, 0, 8, low, 0.16, -7, 0.5, rose); block(F, st, 0.7, 7.3, 0.16, 0.34, -6.3, -0.2, dark);
  const cx = 0, cz = 13.7, R = (a: number, q: number, y: number): P3 => [cx + Math.sin(a) * q, y, cz + Math.cos(a) * q];
  for (let k = 0; k < 5; k++) { const a = (k * 6.2832) / 5; for (const s of [-1, 1]) quad(gold, [R(a, 1.9, 0.38), R(a + s * 0.628, 0.8, 0.38), R(0, 0, 0.62), R(a, 0.9, 0.6)], [s * Math.cos(a) * 0.4, 1, -s * Math.sin(a) * 0.4], C('#a8843c'), uv); }
  lathe(br, [cx, 0, cz], 0.38, [[0.5, 0], [0.46, 0.3], [0.3, 0.32], [0.28, 0.2]], 14, bronze);
  // Стенки лестницы и плиты с бронзовыми венками
  for (const k of [-1, 1]) {
    const e = new Edge([k * 15 + 4.4, 0.4], [k * 15 - 4.4, 0.4]); block(e, st, 0, 8.8, low, 1.35, -2.4, 0, dark); block(e, st, -0.1, 8.9, 1.35, 1.5, -2.5, 0.1, mid);
    for (let j = 0; j < 26; j++) lathe(br, e.pt(0.5 + (j % 13) * 0.65, 0, j < 13 ? -0.7 : -1.7), 1.45, [[0.36, 0], [0.42, 0.18], [0.25, 0.42], [0.02, 0.5]], 6, C(j % 3 ? '#4f7a35' : '#c23a34'));
    const w = new Edge([k * 11.5 + 2, 32], [k * 11.5 - 2, 32]), P = (s: number, y: number, o: number) => w.pt(s, y, o); // наклонная плита, верх дальше от площади
    for (const [s, d] of [[0, -1], [4, 1]]) for (const [a, ya, b, yb] of [[0, 0.3, -5.5, 1.7], [-5.5, 1.7, -7.5, 1.7]]) quad(st, [P(s, low, a), P(s, low, b), P(s, yb, b), P(s, ya, a)], [w.u[0] * d, 0, w.u[1] * d], dark, [[-a / 3, low / 3], [-b / 3, low / 3], [-b / 3, yb / 3], [-a / 3, ya / 3]]);
    quad(st, [P(0, 0.3, 0), P(4, 0.3, 0), P(4, 1.7, -5.5), P(0, 1.7, -5.5)], [0, 0.97, 0.25], dark, [[0, 0], [1.3, 0], [1.3, 1.9], [0, 1.9]]); quad(st, [P(0, 1.7, -5.5), P(4, 1.7, -5.5), P(4, 1.7, -7.5), P(0, 1.7, -7.5)], [0, 1, 0], dark, [[0, 0], [1.3, 0], [1.3, 0.6], [0, 0.6]]);
    w.front(st, 0, 4, low, 0.3, 0, dark); quad(st, [P(0, low, -7.5), P(4, low, -7.5), P(4, 1.7, -7.5), P(0, 1.7, -7.5)], [0, 0, -1], dark, uv);
    for (let j = 0; j < 40; j++) { const a = (j / 20) * 6.2832, q = j < 20 ? 0.95 : 1.2, s = 2 + Math.cos(a) * q, o = -2.9 + Math.sin(a) * q * 1.25; lathe(br, P(s, 0, o), 0.3 + (-o / 5.5) * 1.4, [[0.2, -0.05], [0.24, 0.1], [0.02, 0.24]], 5, j % 2 ? leaf : bronze, 1); }
  }

  const add = (m: Mesher, mat: THREE.Material) => { const o = new THREE.Mesh(m.geometry(), mat); o.castShadow = o.receiveShadow = true; g.add(o); return o; }, std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ vertexColors: true, ...o });
  const slabs = granite(), stone = flood(weathered(std({ map: slabs, roughness: 0.5 }), 0.2), { name: 'victory-stone', power: 2.2, color: 0xffd9ae, reach: 34, step: 0, local: true }), relief = std({ side: THREE.DoubleSide, roughness: 0.5, metalness: 0.45, emissive: 0xb87a3c, emissiveIntensity: 0 });
  add(st, stone); add(br, relief);
  relief.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vColor.rgb * (2.0 + 6.0 * max(0.0, -normal.y + 0.2));'); }; relief.customProgramCacheKey = () => 'victory-relief'; // свет снизу лепит фигуры
  const shine = std({ roughness: 0.28, metalness: 0.75, emissive: 0x6b4a10, emissiveIntensity: 0.25 }), ruby = std({ roughness: 0.25, emissive: 0x9c0a18, emissiveIntensity: 0.35, side: THREE.DoubleSide }); shine.side = THREE.DoubleSide; add(gold, shine); add(red, ruby);
  // Пламя: несколько языков с прозрачностью к краям
  const el = document.createElement('canvas'); el.width = 64; el.height = 128; const c = el.getContext('2d')!;
  for (const [col, k] of [['#ff5a0a', 1], ['#ffa726', 0.72], ['#fff2b0', 0.4]] as const) { c.filter = 'blur(3px)'; c.fillStyle = col; c.beginPath(); c.moveTo(32, 128 - 118 * k); c.bezierCurveTo(32 + 14 * k, 128 - 70 * k, 32 + 30 * k, 128 - 40 * k, 32 + 12 * k, 126); c.lineTo(32 - 12 * k, 126); c.bezierCurveTo(32 - 30 * k, 128 - 40 * k, 32 - 8 * k, 128 - 60 * k, 32, 128 - 118 * k); c.fill(); }
  const fire = new THREE.CanvasTexture(el); fire.colorSpace = THREE.SRGBColorSpace; const fm = new THREE.MeshBasicMaterial({ map: fire, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const tongues: THREE.Mesh[] = []; for (let k = 0; k < 3; k++) { const o = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 1.6 + k * 0.12).translate(0, 0.75, 0), fm); o.position.set(cx, 0.55, cz); o.rotation.y = (k * Math.PI) / 3; g.add(o); tongues.push(o); }
  scene.add(g);
  // Ночью монумент освещён снизу: камень и бронза слегка светятся тёплым
  const tick = (t: number) => tongues.forEach((o, k) => { const a = Math.sin(t * 9 + k * 2.1) * 0.5 + Math.sin(t * 17.3 + k) * 0.3; o.scale.set(1 - a * 0.12, 1 + a * 0.2, 1); o.rotation.z = Math.sin(t * 5.3 + k * 1.7) * 0.09; o.rotation.y = (k * Math.PI) / 3 + t * 0.4; });
  return { tick, night: (k: number) => { relief.emissiveIntensity = k * 0.9; ruby.emissiveIntensity = 0.35 + k * 1.5; shine.emissiveIntensity = 0.25 + k; } };
}
