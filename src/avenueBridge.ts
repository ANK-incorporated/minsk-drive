import * as THREE from 'three';
import type { Mesher } from './geom';
import { weathered } from './passportLook';
import { lampSpots, scatter } from './squareKit';
import { groundAt } from './terrain';
import type { V2 } from './types';

// Мост проспекта через Свислочь: перила, тумбы, тротуары, места фонарей. Мерки — со снимка Esri (07.06.2025) и панорам 2026 года.
// Ось — двойная сплошная; s — метры вдоль неё к площади Победы, o — вправо (к парку Горького).
const ZERO: V2 = [159.86, -62.47], D: V2 = [0.75552, -0.65512], N: V2 = [0.65512, 0.75552];
const pt = (s: number, o: number): V2 => [ZERO[0] + D[0] * s + N[0] * o, ZERO[1] + D[1] * s + N[1] * o];
/** Где кончаются перила и отбойник, линии перил по обе стороны, грани отбойника к дороге (сам отбойник — часть дороги). */
const FROM = -19, TO = 49.5, RAIL = [-15.95, 16.9], CURB = [-11.7, 12.2], POSTS = [FROM, 6, TO], EDGE = [-16.3, 17.3];
/** Точки на краях полотна: по ним river.ts строит свод и щёки. */
export const AVENUE_EDGES: V2[] = [pt(8, EDGE[0]), pt(8, EDGE[1])];
export const onAvenueBridge = (x: number, z: number, pad = 0) => { const a = x - ZERO[0], b = z - ZERO[1], s = a * D[0] + b * D[1], o = a * N[0] + b * N[1]; return s > FROM - pad && s < TO + pad && o > EDGE[0] - pad && o < EDGE[1] + pad; };
/** Фонари стоят сразу за отбойником, друг напротив друга. */
export const BRIDGE_LAMPS = [-12, 14.6, 41].flatMap((s) => [-13.05, 13.45].map((o) => ({ p: pt(s, o), a: Math.atan2(D[1], -D[0]) })));
lampSpots.push(...BRIDGE_LAMPS.map((l) => l.p));

/** Асфальтовый тротуар без плитки. */
export function bridgeWalks(m: Mesher, c: THREE.Color) { [0, 1].forEach((k) => { const r = [pt(FROM, CURB[k]), pt(TO, CURB[k]), pt(TO, EDGE[k]), pt(FROM, EDGE[k])]; m.flat(k ? r : r.reverse(), [], 0, c); }); }

/** Перила и тумбы. solid держит машину с той стороны, куда смотрит нормаль [dz, −dx] отрезка. */
export function buildBridgeRails(scene: THREE.Scene, solid: (p: V2, q: V2) => void) {
  const rails: THREE.Matrix4[] = [], posts: THREE.Matrix4[] = [], white = new THREE.MeshStandardMaterial({ color: 0xe6e3da, roughness: 0.8 }), stone = new THREE.MeshStandardMaterial({ color: 0xa8a59b, roughness: 0.9 });
  const h = (s: number, o: number) => groundAt(...pt(s, o));
  RAIL.forEach((o, k) => {
    if (k) solid(pt(FROM, o), pt(TO, o)); else solid(pt(TO, o), pt(FROM, o));
    POSTS.slice(1).forEach((end, i) => { // секции по 2 м между тумбами
      const a = POSTS[i] + 0.55, b = end - 0.55, n = Math.round((b - a) / 2), w = (b - a) / n;
      for (let j = 0; j <= n; j++) {
        const s = a + j * w, p = pt(s, o), y = h(s, o); posts.push(new THREE.Matrix4().makeRotationY(Math.atan2(-D[1], D[0])).setPosition(p[0], y, p[1]));
        if (j < n) { const y1 = h(s + w, o); rails.push(new THREE.Matrix4().set((D[0] * w) / 2, 0, N[0], p[0], (y1 - y) / 2, 1, 0, y, (D[1] * w) / 2, 0, N[1], p[1], 0, 0, 0, 1)); }
      }
    });
  });
  scatter(scene, 'Rail', rails, { level: true, shadow: false }); scatter(scene, 'RailPost', posts, { level: true });
  // Белёные тумбы с каменной крышкой
  const body = new THREE.BoxGeometry(1, 1.55, 0.62).translate(0, 0.475, 0), lid = new THREE.CylinderGeometry(0.78, 0.86, 0.1, 4, 1).rotateY(Math.PI / 4).scale(1, 1, 0.68).translate(0, 1.3, 0);
  for (const [g, m] of [[body, weathered(white, 0.35)], [lid, stone]] as const) {
    const o = new THREE.InstancedMesh(g, m, POSTS.length * 2); RAIL.forEach((e, k) => POSTS.forEach((s, i) => { const p = pt(s, e); o.setMatrixAt(k * POSTS.length + i, new THREE.Matrix4().makeRotationY(Math.atan2(-D[1], D[0])).setPosition(p[0], h(s, e), p[1])); }));
    o.castShadow = o.receiveShadow = true; o.userData.level = true; o.computeBoundingSphere(); scene.add(o);
  }
}
