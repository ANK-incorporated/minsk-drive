import * as THREE from 'three';
import { Mesher } from './geom';
import { lampTouched } from './nightlight';
import { weathered } from './passportLook';
import { placeAt } from './roadModel';
import { detailNear, lampSpots, piece, scatter } from './squareKit';
import { groundAt } from './terrain';
import type { V2 } from './types';

// Мост проспекта через Свислочь: перила, тумбы, тротуары, места фонарей. Мерки — со снимка Esri (07.06.2025) и панорам 2026 года.
// Ось — двойная сплошная; s — метры вдоль неё к площади Победы, o — вправо (к парку Горького).
const ZERO: V2 = [159.86, -62.47], D: V2 = [0.75552, -0.65512], N: V2 = [0.65512, 0.75552];
const pt = (s: number, o: number): V2 => [ZERO[0] + D[0] * s + N[0] * o, ZERO[1] + D[1] * s + N[1] * o];
/** Где кончаются перила, линии перил по обе стороны, грани отбойника к дороге (сам отбойник — часть дороги), середины тумб, края полотна. */
const FROM = -19, TO = 47.5, RAIL = [-16.35, 16.6], CURB = [-11.7, 12.2], POSTS = [FROM, 6.6, TO], EDGE = [-17, 17];
/**
 * Тротуар поднят над дорогой на высоту обычного бордюра. Расчёт по панораме h049: камера на высоте 2,43 м и в 7,4 м от осевой (по линиям полос),
 * подошва перил и фонаря — на 0,1–0,2 м выше дороги, верх отбойника — на 0,7 м.
 */
const WALK = 0.15;
/** Точки на краях полотна: по ним river.ts строит свод и щёки. */
export const AVENUE_EDGES: V2[] = [pt(8, EDGE[0]), pt(8, EDGE[1])];
export const onAvenueBridge = (x: number, z: number, pad = 0) => { const a = x - ZERO[0], b = z - ZERO[1], s = a * D[0] + b * D[1], o = a * N[0] + b * N[1]; return s > FROM - pad && s < TO + pad && o > EDGE[0] - pad && o < EDGE[1] + pad; };
/**
 * Фонари моста стоят за отбойником друг напротив друга, следующие две пары — уже за мостом: метр пути по участку проспекта и отступ от края дороги слева и справа.
 * Места — по началу теней на снимке: сами столбы на нём наклонены.
 */
export const BRIDGE_LAMPS: { p: V2; a: number; y?: number }[] = [[17.4, 1.3, 1.2, WALK], [38.2, 1.3, 1.2, WALK], [64.7, 1.3, 1.2, WALK], [96.4, 2.05, 1.7, 0], [128.2, 2.05, 1.55, 0]].flatMap(([s, left, right, y]) =>
  (['left', 'right'] as const).map((side) => { const { p, along } = placeAt('prospekt-cirk-pobedy', s, side, side === 'left' ? left : right); return { p, a: Math.atan2(along[1], -along[0]), y }; }));
lampSpots.push(...BRIDGE_LAMPS.map((l) => l.p));

/** Старый асфальт: пятна и сетка трещин, 6 × 6 м. */
function cracked() {
  const n = 768, k = n / 6, cv = document.createElement('canvas'); cv.width = cv.height = n; const g = cv.getContext('2d')!; let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  g.fillStyle = '#746c63'; g.fillRect(0, 0, n, n);
  for (let i = 0; i < 9000; i++) { const v = 75 + rnd() * 65; g.fillStyle = `rgba(${v + 6},${v},${v - 7},0.35)`; g.fillRect(rnd() * n, rnd() * n, 1 + rnd() * 2, 1 + rnd() * 2); }
  for (let i = 0; i < 26; i++) { const x = rnd() * n, y = rnd() * n, r = (0.3 + rnd()) * k; for (const [dx, dy] of [[0, 0], [n, 0], [-n, 0], [0, n], [0, -n]]) { const q = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r); q.addColorStop(0, i % 2 ? 'rgba(60,54,48,0.16)' : 'rgba(190,182,170,0.12)'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(0, 0, n, n); } }
  for (let i = 0; i < 9; i++) { // трещина — ломаная, повторённая через край, чтобы стык плиток не был виден
    const pts: V2[] = [[rnd() * n, rnd() * n]]; let a = rnd() * 6.28; for (let j = 0; j < 34; j++) { a += (rnd() - 0.5) * 1.1; const [x, y] = pts[pts.length - 1]; pts.push([x + Math.cos(a) * 11, y + Math.sin(a) * 11]); }
    g.lineWidth = 1 + rnd() * 1.3; g.strokeStyle = 'rgba(38,34,31,0.75)';
    for (const dx of [-n, 0, n]) for (const dy of [-n, 0, n]) { g.beginPath(); pts.forEach(([x, y], j) => (j ? g.lineTo(x + dx, y + dy) : g.moveTo(x + dx, y + dy))); g.stroke(); }
  }
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
/** Асфальтовый тротуар моста: приподнятая плита от отбойника до края полотна, у концов сходит к земле. */
function walks(scene: THREE.Scene) {
  const top = new Mesher(), white = new THREE.Color('#ffffff'), lip = new THREE.Color('#b9b4aa'), n = Math.ceil((TO - FROM) / 1.5), ends = 1.6;
  const y = (s: number, o: number) => groundAt(...pt(s, o)) + WALK * Math.min(1, (s - FROM) / ends, (TO - s) / ends) + 0.004;
  [0, 1].forEach((k) => {
    const cut = [CURB[k] + (k ? 0.4 : -0.4), (CURB[k] + EDGE[k]) / 2, EDGE[k]], st = [FROM, ...Array.from({ length: n - 1 }, (_, i) => FROM + ends + ((TO - FROM - 2 * ends) * i) / (n - 2)), TO];
    for (let i = 1; i < st.length; i++) {
      const [s, e] = [st[i - 1], st[i]], quad = (p: number, q: number, dp: number, dq: number, c: THREE.Color) => { // p, q — отступы от осевой, dp, dq — высота относительно верха плиты
        const v = ([[s, p, dp], [e, p, dp], [e, q, dq], [s, q, dq]] as const).map(([a, o, d]) => { const [x, z] = pt(a, o); return { at: [x, y(a, o) + d, z] as [number, number, number], uv: [a / 6, o / 6] as V2 }; });
        const up: [number, number, number] = p === q ? [N[0] * (k ? -1 : 1), 0, N[1] * (k ? -1 : 1)] : [0, 1, 0];
        for (const [a, b, c1] of k ? [[0, 2, 1], [0, 3, 2]] : [[0, 1, 2], [0, 2, 3]]) top.tri(v[a].at, v[b].at, v[c1].at, up, c, [v[a].uv, v[b].uv, v[c1].uv]);
      };
      quad(cut[0], cut[1], 0, 0, white); quad(cut[1], cut[2], 0, 0, white); quad(cut[0], cut[0], -0.3, 0, lip);
    }
  });
  const m = new THREE.Mesh(top.geometry(), new THREE.MeshStandardMaterial({ map: cracked(), vertexColors: true, roughness: 0.95 })); m.receiveShadow = true; m.userData.level = true; scene.add(m);
}

/** Перила и тумбы. solid держит машину с той стороны, куда смотрит нормаль [dz, −dx] отрезка. */
export function buildBridgeRails(scene: THREE.Scene, solid: (p: V2, q: V2) => void): () => void {
  const rails: THREE.Matrix4[] = [], posts: THREE.Matrix4[] = [], white = new THREE.MeshStandardMaterial({ color: 0xe6e3da, roughness: 0.8 }), stone = new THREE.MeshStandardMaterial({ color: 0xa8a59b, roughness: 0.9 });
  const h = (s: number, o: number) => groundAt(...pt(s, o)) + WALK; walks(scene);
  RAIL.forEach((o, k) => {
    if (k) solid(pt(FROM, o), pt(TO, o)); else solid(pt(TO, o), pt(FROM, o));
    POSTS.slice(1).forEach((end, i) => { // секции около 2,35 м между тумбами, модель секции — 2 × 1 м
      const a = POSTS[i] + 0.75, b = end - 0.75, n = Math.round((b - a) / 2.35), w = (b - a) / n;
      for (let j = 0; j <= n; j++) {
        const s = a + j * w, p = pt(s, o), y = h(s, o); posts.push(new THREE.Matrix4().makeRotationY(Math.atan2(-D[1], D[0])).scale(new THREE.Vector3(1, 1.12, 1)).setPosition(p[0], y, p[1]));
        if (j < n) { const y1 = h(s + w, o); rails.push(new THREE.Matrix4().set((D[0] * w) / 2, 0, N[0], p[0], (y1 - y) / 2, 1.1, 0, y, (D[1] * w) / 2, 0, N[1], p[1], 0, 0, 0, 1)); }
      }
    });
  });
  // Кованый рисунок виден только вблизи: дальше секция из плоских полосок
  const swap = detailNear(scatter(scene, 'RailFar', rails, { level: true, shadow: false })[0], piece('Rail')[0].geo, 14); scatter(scene, 'RailPost', posts, { level: true });
  // Белёные тумбы с каменной крышкой
  const body = new THREE.BoxGeometry(1.36, 1.72, 0.66).translate(0, 0.56, 0), lid = new THREE.CylinderGeometry(0.98, 1.12, 0.1, 4, 1).rotateY(Math.PI / 4).scale(1, 1, 0.54).translate(0, 1.47, 0);
  weathered(white, 0.35); const worn = white.onBeforeCompile; lampTouched(white); const lit = white.onBeforeCompile; white.onBeforeCompile = (s, r) => { worn.call(white, s, r); lit.call(white, s, r); }; white.customProgramCacheKey = () => 'bridge-block'; lampTouched(stone);
  for (const [g, m] of [[body, white], [lid, stone]] as const) {
    g.setAttribute('lampGlow', new THREE.InstancedBufferAttribute(new Float32Array(POSTS.length * 2).fill(0.22), 1));
    const o = new THREE.InstancedMesh(g, m, POSTS.length * 2); RAIL.forEach((e, k) => POSTS.forEach((s, i) => { const p = pt(s, e); o.setMatrixAt(k * POSTS.length + i, new THREE.Matrix4().makeRotationY(Math.atan2(-D[1], D[0])).setPosition(p[0], h(s, e), p[1])); }));
    o.castShadow = o.receiveShadow = true; o.userData.level = true; o.computeBoundingSphere(); scene.add(o);
  }
  return swap;
}
