import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BOW, DROP, STAIR, along, pt, so } from './embankment';
import { Mesher, hash } from './geom';
import { detailNear, look, piece, scatter } from './squareKit';
import type { Plant } from './street';
import { groundAt } from './terrain';
import * as tex from './textures';
import type { Building, V2 } from './types';

// Край парка вдоль проспекта от моста до пешеходного перехода: белая балюстрада с вазами, газон перед ней, деревья, круглые лестницы вниз.
// Места — со снимка Esri (07.06.2025), шаг тумб и вид — по панорамам 2026 года (h049, h065, h246) и фото с Викисклада. s и o — см. embankment.ts; k = −1 — к дому 31А, k = 1 — к парку Горького.
const LINE = 24.5, PIERS = [54.2, 67.1, 80, 92.9, 105.8, 118.7, 131.6], END = 139.7, BAY = 3.95, HALF = 0.6;
/** Тумбы лестницы: две крайние и две у площадки. */
const GATE = [END, 143, 151.5, 154.8], EDGE = 23.9, STEPS = 8, FIRST = 8, FAN = 6.4;
const SIDES = [-1, 1] as const;
/** Деревья на газоне перед балюстрадой: основания стволов — между кроной и тенью на снимке. */
const TREES: Record<string, V2[]> = { '-1': [[59.4, 22.6], [118.5, 22.4], [133.6, 22.5]], '1': [[68.5, 22.6], [87, 22.6], [100.8, 22.8], [106, 22.5], [117, 22.7], [132.6, 22.5]] };
export const promenadePlants = (): Plant[] => SIDES.flatMap((k) => TREES[k].map(([s, o], i): Plant => ({ p: pt(s, k * o), kind: 'linden', scale: s > 130 && k > 0 ? 0.62 : 0.95 + hash(s * 3.3 + i) * 0.2 })));
/** Здесь деревья парка не сеются: балюстрада, газон перед ней и лестница. */
export const onPromenade = (x: number, z: number) => { const [s, q] = so(x, z), o = Math.abs(q); return s > 46 && s < 158 && o > 17 && (o < 26.5 || Math.hypot(s - STAIR.s, o - STAIR.o) < STAIR.outer + 3); };
/** Газоны, которых нет в OSM. */
export function promenadeLawns(m: Mesher) {
  const c = new THREE.Color('#a9cf72'), add = (k: number, r: V2[]) => m.flat(r.map(([s, o]) => pt(s, k * o)), [], 0, c);
  for (const k of SIDES) add(k, [[55.6, 21.5], [138.2, 21.5], [138.9, 22.1], [138.9, 26.5], [54.2, 26.5], [54.2, 23.9]]);
  add(1, [[118.5, 26.5], [138.9, 26.5], [140, 28.3], [141.7, 30.4], [133, 33.4], [124, 37], [118.5, 38]]); add(-1, [[136.5, 26.5], [138.9, 26.5], [140, 28.3], [141.7, 30.4], [136.5, 32.4]]);
}
/** Точка дуги у моста и направление по ней; t — доля угла. */
const bow = (k: number, a: number): V2 => pt(BOW.s - BOW.a * Math.cos(a), k * (BOW.o + BOW.b * Math.sin(a)));
/** Ломаная из точек через равные отрезки пути. */
function path(f: (a: number) => V2, a0: number, a1: number) {
  const P = Array.from({ length: 121 }, (_, i) => f(a0 + ((a1 - a0) * i) / 120)), L = [0]; for (let i = 1; i < P.length; i++) L.push(L[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  return { len: L[120], at: (l: number) => { let i = 1; while (i < 120 && L[i] < l) i++; const [p, q] = [P[i - 1], P[i]], h = L[i] - L[i - 1], t = (l - L[i - 1]) / h; return { p: [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t] as V2, d: [(q[0] - p[0]) / h, (q[1] - p[1]) / h] as V2 }; } };
}
/** Стена для машины: замкнутый контур. */
export function promenadeWalls(add: (a: V2, b: V2, o: Building) => void) {
  const ring = (r: V2[]) => { const area = r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0), o: Building = { id: 0, kind: 'balustrade', h: 1.1, min: 0, outer: r, holes: [] }; r.forEach((p, i) => { const q = r[(i + 1) % r.length]; if (area > 0) add(p, q, o); else add(q, p, o); }); };
  for (const k of SIDES) {
    ring([[PIERS[0], LINE - 0.3], [END, LINE - 0.3], [END, LINE + 0.3], [PIERS[0], LINE + 0.3]].map(([s, o]) => pt(s, k * o))); ring([[END - 0.6, EDGE], [GATE[3] + 0.6, EDGE], [GATE[3] + 0.6, EDGE + 9], [END - 0.6, EDGE + 9]].map(([s, o]) => pt(s, k * o)));
    const a = Array.from({ length: 9 }, (_, i) => (i * Math.PI) / 16), out = a.map((t) => pt(BOW.s - (BOW.a + 0.6) * Math.cos(t), k * (BOW.o + (BOW.b + 0.6) * Math.sin(t)))); ring([...a.map((t) => bow(k, t)), ...out.reverse()]);
  }
}
/** Собирает край парка; возвращает обновление подробных секций у глаза. */
export function buildPromenade(scene: THREE.Scene, note: (kind: string, x: number, z: number) => void) {
  const yaw = Math.atan2(-along[1], along[0]), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), crest = (s: number, k: number) => groundAt(...pt(s, k * (EDGE - 0.4))), at = (s: number, o: number, y = 0) => { const p = pt(s, o); return new THREE.Matrix4().compose(new THREE.Vector3(p[0], crest(s, Math.sign(o)) + y, p[1]), new THREE.Quaternion().setFromAxisAngle(up, yaw), one); };
  const piers: V2[] = [], tall: V2[] = [], bowls: V2[] = [], bays: THREE.Matrix4[] = [], curved: THREE.BufferGeometry[] = [], white = look().cast;
  const straight = (s0: number, s1: number, o: number) => { // секции между тумбами: модель тянется под длину и наклоняется вместе с землёй
    const n = Math.max(1, Math.round((s1 - s0) / BAY)), w = (s1 - s0) / n;
    for (let i = 0; i < n; i++) { const p = pt(s0 + i * w, o), q = pt(s0 + (i + 1) * w, o), y = groundAt(...p), e = [(q[0] - p[0]) / BAY, (groundAt(...q) - y) / BAY, (q[1] - p[1]) / BAY], l = Math.hypot(e[0], e[2]); bays.push(new THREE.Matrix4().set(e[0], 0, -e[2] / l, p[0], e[1], 1, 0, y, e[2], 0, e[0] / l, p[1], 0, 0, 0, 1)); }
  };
  const bent = (f: (a: number) => V2, a0: number, a1: number, y: (p: V2) => number) => { // секции по дуге: вершины модели переносятся на кривую
    const c = path(f, a0, a1), n = Math.max(1, Math.round(c.len / BAY));
    for (let i = 0; i < n; i++) for (const { geo } of piece('Bay')) {
      const g = geo.clone(), P = g.attributes.position, M = g.attributes.normal; for (let v = 0; v < P.count; v++) { const { p, d } = c.at(((i + P.getX(v) / BAY) * c.len) / n), z = P.getZ(v), a = M.getX(v), b = M.getZ(v); P.setXYZ(v, p[0] - d[1] * z, P.getY(v) + y(p), p[1] + d[0] * z); M.setXYZ(v, d[0] * a - d[1] * b, M.getY(v), d[1] * a + d[0] * b); }
      curved.push(g);
    }
  };
  const stone = new Mesher(), floor = new Mesher(), block = new Mesher(), grey = new THREE.Color('#b4aa9b'), riser = new THREE.Color('#8f8577'), rim = new THREE.Color('#bdb9b0'), tile = new THREE.Color('#d8d2c8'), paint = new THREE.Color('#f1efe8');
  for (const k of SIDES) {
    PIERS.forEach((s, i) => { piers.push([s, k * LINE]); (i % 2 ? tall : bowls).push([s, k * LINE]); straight(s + HALF, (PIERS[i + 1] ?? END) - HALF, k * LINE); });
    for (const s of GATE) { piers.push([s, k * LINE]); tall.push([s, k * LINE]); }
    bent((a) => bow(k, a), 0.1, Math.PI / 2 - 0.08, (p) => groundAt(...p));
    // Поребрик газона
    for (let s = 55.6; s < 138; s += 2.95) { const e = [[s, 21.38], [s + 2.93, 21.38], [s + 2.93, 21.52], [s, 21.52]].map(([a, o]) => pt(a, k * o)), y = e.map((p) => groundAt(...p)), v = e.map((p, i): [number, number, number] => [p[0], y[i] + 0.09, p[1]]), t = k > 0 ? [0, 3, 2, 0, 2, 1] : [0, 1, 2, 0, 2, 3]; for (const j of [0, 3]) stone.tri(v[t[j]], v[t[j + 1]], v[t[j + 2]], [0, 1, 0], rim); for (const [a, b] of [[e[0], e[1]], [e[1], e[0]]]) stone.wall(a, b, Math.min(y[0], y[1]) - 0.1, a, b, y[0] + 0.09, rim); }
    // Лестница: угол fi — от направления к мосту, через сторону парка; верх площадки — на высоте земли у её края
    const P = (r: number, fi: number): V2 => { const a = (fi * Math.PI) / 180; return [STAIR.s - r * Math.cos(a), k * (STAIR.o + r * Math.sin(a))]; }, top = (s: number) => crest(s, k) + 0.02;
    const quad = (m: Mesher, q: [V2, number][], c: THREE.Color, size = 1) => { const v = q.map(([[s, o], y]): [number, number, number] => { const p = pt(s, o); return [p[0], y, p[1]]; }), a = new THREE.Vector3(...v[1]).sub(new THREE.Vector3(...v[0])), b = new THREE.Vector3(...v[3]).sub(new THREE.Vector3(...v[0])), n = a.clone().cross(b).normalize(), lu = a.length() / size, lv = b.length() / size; const N: [number, number, number] = [n.x, n.y, n.z]; m.tri(v[0], v[1], v[2], N, c, [[0, 0], [lu, 0], [lu, lv]]); m.tri(v[0], v[2], v[3], N, c, [[0, 0], [lu, lv], [0, lv]]); };
    /** Лежачая грань смотрит вверх, стоячая — в сторону look. */
    const face = (m: Mesher, q: [V2, number][], c: THREE.Color, see?: V2) => { const w = q.map(([[s, o]]) => pt(s, o)), [a, b, d] = [w[0], w[1], w[3]]; let flip: boolean; if (see) { const e = pt(...see), n: V2 = q[0][1] === q[1][1] ? [-(b[1] - a[1]) * (q[3][1] - q[0][1]), (b[0] - a[0]) * (q[3][1] - q[0][1])] : [0, 0]; flip = n[0] * (e[0] - a[0]) + n[1] * (e[1] - a[1]) < 0; } else flip = (b[1] - a[1]) * (d[0] - a[0]) - (b[0] - a[0]) * (d[1] - a[1]) < 0; quad(m, flip ? [q[1], q[0], q[3], q[2]] : q, c); };
    // Пол площадки — одним куском, узкими полосами поперёк проспекта: земля выгнута, и на длинных плитах между ними открывались щели
    const EDGE0 = 4.2, arc = Array.from({ length: 25 }, (_, i) => EDGE0 + (i * (180 - 2 * EDGE0)) / 24), far = (s: number) => { const d = Math.abs(s - STAIR.s); return STAIR.o + Math.max(d * Math.tan((EDGE0 * Math.PI) / 180), Math.sqrt(Math.max(0, STAIR.inner ** 2 - d * d))); };
    const cols = [...[-0.8, 0, 0.8, 1.6, 2.4].flatMap((d) => [END + d, GATE[3] - d]), ...arc.map((fi) => P(STAIR.inner, fi)[0])].sort((a, b) => a - b);
    for (let i = 1; i < cols.length; i++) { const [a, b] = [cols[i - 1], cols[i]], v = ([[a, 21.9], [b, 21.9], [b, far(b)], [a, far(a)]] as V2[]).map(([s, o]): [number, number, number] => { const p = pt(s, k * o); return [p[0], top(s), p[1]]; }); for (const [l, m, n] of k > 0 ? [[0, 2, 1], [0, 3, 2]] : [[0, 1, 2], [0, 2, 3]]) floor.tri(v[l], v[m], v[n], [0, 1, 0], tile); }
    const H = DROP + 0.5, rise = DROP / STEPS, centre: V2 = [STAIR.s, k * STAIR.o];
    for (let i = 2; i < arc.length - 1; i++) { const [a, b] = [P(STAIR.inner, arc[i - 1]), P(STAIR.inner, arc[i])]; face(block, [[a, top(a[0]) - H], [b, top(b[0]) - H], [b, top(b[0])], [a, top(a[0])]], paint, [2 * a[0] - centre[0], 2 * a[1] - centre[1]]); }
    for (const e of [1, -1]) { // правый и левый марш — зеркально
      const F = (r: number, fi: number) => P(r, e > 0 ? fi : 180 - fi), Y = top(e > 0 ? GATE[0] + 1.6 : GATE[3] - 1.6), cut = (i: number) => (i < 0 ? EDGE0 : FIRST + i * FAN);
      for (let i = -1; i < STEPS; i++) { // i — номер проступи; под последней — нижняя площадка
        const y = Y - rise * (i + 1), n = 3, a0 = cut(i), a1 = cut(i + 1), h = (p: V2): [V2, number] => [p, i < 0 ? top(p[0]) : y], over = (p: V2): [V2, number] => [p, i ? y + rise : top(p[0])];
        if (i < STEPS - 1) for (let j = 0; j < n; j++) { const u = a0 + ((a1 - a0) * j) / n, v = a0 + ((a1 - a0) * (j + 1)) / n; face(stone, [h(F(STAIR.inner, u)), h(F(STAIR.outer, u)), h(F(STAIR.outer, v)), h(F(STAIR.inner, v))], grey); }
        if (i >= 0) face(stone, [[F(STAIR.inner, a0), y], [F(STAIR.outer, a0), y], over(F(STAIR.outer, a0)), over(F(STAIR.inner, a0))], riser, F(6, a0 + 20));
      }
      for (let b = 0; b < 3; b++) { // три белых блока внешней стенки, каждый ниже предыдущего
        const a0 = 9 + b * 17.5, a1 = a0 + 17.5, y = Y + 0.42 - b * 0.42, r0 = STAIR.outer - 0.02, r1 = r0 + 0.72, n = 5;
        for (let j = 0; j < n; j++) { const u = a0 + ((a1 - a0) * j) / n, v = a0 + ((a1 - a0) * (j + 1)) / n; face(block, [[F(r0, u), y], [F(r1, u), y], [F(r1, v), y], [F(r0, v), y]], paint); face(block, [[F(r0, u), y - 1.7], [F(r0, v), y - 1.7], [F(r0, v), y], [F(r0, u), y]], paint, centre); face(block, [[F(r1, u), y - 1.7], [F(r1, v), y - 1.7], [F(r1, v), y], [F(r1, u), y]], paint, F(12, u)); }
        face(block, [[F(r0, a1), y - 1.7], [F(r1, a1), y - 1.7], [F(r1, a1), y], [F(r0, a1), y]], paint, F(7.7, a1 + 20)); if (!b) face(block, [[F(r0, a0), y - 1.7], [F(r1, a0), y - 1.7], [F(r1, a0), y], [F(r0, a0), y]], paint, F(7.7, a0 - 20));
      }
    }
    bent((a) => { const [s, o] = P(STAIR.inner - 0.24, a); return pt(s, o); }, 17, 163, (p) => top(so(...p)[0]));
  }
  scatter(scene, 'Pier', piers.map(([s, o]) => at(s, o)), { level: true }); scatter(scene, 'Urn', tall.map(([s, o]) => at(s, o, 1.66)), { level: true }); scatter(scene, 'Bowl', bowls.map(([s, o]) => at(s, o, 1.66)), { level: true });
  for (const [s, o] of piers) note('monument', ...pt(s, o));
  // Дальние секции — с гранёными балясинами, у ближайших к глазу — точёные
  const set = (geo: THREE.BufferGeometry) => { const g = new THREE.BufferGeometry(); g.index = geo.index; Object.assign(g.attributes, geo.attributes); return g; }, glow = 0.12;
  const farGeo = set(piece('BayFar')[0].geo), nearGeo = set(piece('Bay')[0].geo); for (const g of [farGeo, nearGeo]) g.setAttribute('lampGlow', new THREE.InstancedBufferAttribute(new Float32Array(bays.length).fill(glow), 1));
  const rows = new THREE.InstancedMesh(farGeo, white, bays.length); bays.forEach((m, i) => rows.setMatrixAt(i, m)); rows.castShadow = rows.receiveShadow = true; rows.userData.level = true; rows.computeBoundingSphere(); scene.add(rows);
  const solid = (g: THREE.BufferGeometry, m: THREE.Material, level: boolean) => { g.setAttribute('lampGlow', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(glow), 1)); const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; o.userData.level = level; scene.add(o); return o; };
  solid(mergeGeometries(curved), white, true).geometry.computeBoundingSphere(); solid(block.geometry(), white, true); solid(stone.geometry(), white, true);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, ...tex.pbr('paving', 0.4), roughness: 1 }), f = new THREE.Mesh(floor.geometry(), mat); mat.color.setScalar(1.5); f.receiveShadow = true; f.userData.level = true; scene.add(f);
  return detailNear(rows, nearGeo, 10);
}
