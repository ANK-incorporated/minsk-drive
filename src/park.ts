import * as THREE from 'three';
import { Edge, quad } from './facade';
import { Mesher, inRing, type SegGrid } from './geom';
import { flood, rooted } from './nightlight';
import { bar, block, lathe } from './ornament';
import { groundAt } from './terrain';
import { pbr } from './textures';
import type { Building, CityMap, V2 } from './types';

// Главный вход в парк Горького: пропилеи с вазами и две ротонды. План — из OSM, высоты и декор — по фотографиям.
type P3 = [number, number, number];
const C = (s: string) => new THREE.Color(s), UNIT: V2[] = [[0, 0], [1, 0], [1, 1], [0, 1]];
/** Части зданий OSM, вместо которых построен вход. */
export const parkParts = (id: number) => (id >= 1144926091 && id <= 1144926144) || (id >= 1144853001 && id <= 1144853024) || (id >= 1144927228 && id <= 1144927252) || [1148182387, 1148182388, 1183491159].includes(id);
const CENTRE: V2 = [294, -80.4], U: V2 = [0.6153, 0.7883], N: V2 = [0.7883, -0.6153], HALF = 15.9, DEEP = 3.75;
/** s — вдоль входа от середины, o — к проспекту. */
const at = (s: number, o: number): V2 => [CENTRE[0] + U[0] * s + N[0] * o, CENTRE[1] + U[1] * s + N[1] * o];

export function buildPark(map: CityMap, scene: THREE.Scene, walls: SegGrid<Building>) {
  if (!map.buildings.some((b) => b.id === 1144926140)) return () => {};
  const m = new Mesher(), iron = new Mesher(), tin = new Mesher(), stone = C('#a89a86'), light = C('#beb2a0'), shade = C('#877b6b'), white = C('#dcd8ce'), black = C('#24272a'), silver = C('#9aa3a8');
  const Y = groundAt(...CENTRE) + 0.1, solid = (r: V2[]) => r.forEach((p, i) => { const q = r[(i + 1) % r.length], e = new Edge(p, q), t = e.pt(e.len / 2, 0, 0.05), out = !inRing(t[0], t[2], r); walls.add(out ? p : q, out ? q : p, { id: 0, kind: 'park', h: 12, min: 0, outer: r, holes: [] }, 3); });
  const box = (e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, c: THREE.Color) => { block(e, m, s0, s1, Y + y0, Y + y1, o0, o1, c); };
  const vase = (e: Edge, s: number, o: number, y: number, k = 1) => lathe(m, e.pt(s, 0, o), Y + y, [[0.3, 0], [0.3, 0.1], [0.13, 0.18], [0.15, 0.3], [0.36, 0.55], [0.44, 0.85], [0.3, 1.08], [0.28, 1.18], [0.46, 1.34], [0.44, 1.4], [0.05, 1.3]], 12, light, k);
  const swag = (e: Edge, s: number, y: number, w: number, o: number) => { // гирлянда с кистями по краям
    for (let k = 0; k < 9; k++) { const t = k / 8 - 0.5, r = 0.1 + 0.05 * Math.cos(t * 3); block(e, m, s + t * w - r, s + t * w + r, Y + y - 0.5 * (1 - 4 * t * t) - r, Y + y - 0.5 * (1 - 4 * t * t) + r, o, o + 0.1 + (k % 2) * 0.03, k % 2 ? shade : light); }
    for (const k of [-0.5, 0.5]) block(e, m, s + k * w - 0.07, s + k * w + 0.07, Y + y - 0.75, Y + y + 0.05, o, o + 0.1, light); const q = 0.17; block(e, m, s - q, s + q, Y + y - q, Y + y + q, o, o + 0.12, light);
  };
  // Низ антаблемента, верх карниза, верх балюстрады
  const H = 8.1, TOP = 11, RAIL = 12.35, front = new Edge(at(-HALF, DEEP), at(HALF, DEEP)), back = new Edge(at(HALF, -DEEP), at(-HALF, -DEEP)), L = HALF * 2, PY = 5.7;

  for (const k of [0, 1]) { // пилоны
    const s0 = k ? L - PY : 0, s1 = s0 + PY, r = [at(s0 - HALF, -DEEP), at(s1 - HALF, -DEEP), at(s1 - HALF, DEEP), at(s0 - HALF, DEEP)];
    box(front, s0 - 0.12, s1 + 0.12, -1.5, 1.25, -2 * DEEP - 0.12, 0.12, stone); box(front, s0 - 0.18, s1 + 0.18, 1.25, 1.5, -2 * DEEP - 0.18, 0.18, light); box(front, s0, s1, 1.5, H + 0.5, -2 * DEEP, 0, stone); solid(r);
    const sides = r.map((p, i) => { const e = new Edge(p, r[(i + 1) % 4]), t = e.pt(e.len / 2, 0, 0.05); return inRing(t[0], t[2], r) ? new Edge(r[(i + 1) % 4], p) : e; });
    for (const e of sides) {
      for (let y = 2.15; y < 4.6; y += 0.62) e.front(m, 0, e.len, Y + y, Y + y + 0.03, 0.012, shade); // швы кладки
      for (const [y, h, d] of [[4.55, 0.12, 0.08], [6.25, 0.1, 0.06], [6.75, 0.1, 0.06], [7.95, 0.14, 0.1]]) e.box(m, -d, e.len + d, Y + y, Y + y + h, 0, d, light);
      const n = Math.round(e.len / 2.4), w = e.len / n; for (let i = 0; i < n; i++) swag(e, (i + 0.5) * w, 5.75, w * 0.8, 0.01);
      for (let i = 0, q = Math.round(e.len / 0.75), z = e.len / q; i < q; i++) { for (let j = 0; j < 5; j++) { const a = Math.PI * (1 + j / 4), x = (i + 0.5) * z + Math.cos(a) * z * 0.36, v = 7.55 + Math.sin(a) * 0.38; block(e, m, x - 0.06, x + 0.06, Y + v - 0.06, Y + v + 0.06, 0, 0.09, light); } block(e, m, (i + 0.5) * z - 0.11, (i + 0.5) * z + 0.11, Y + 6.42, Y + 6.64, 0, 0.07, light); }
      for (const s of [e.len / 2 - 0.5, e.len / 2 + 0.5]) e.front(m, s - 0.22, s + 0.22, Y + 0.75, Y + 1.1, 0.13, C('#3a3733'));
    }
  }

  // Колонны ионического ордера: два ряда по шесть, у пилонов — пилястры
  const spots = [-7.9, -4.75, -1.6, 1.6, 4.75, 7.9], R = 0.56;
  for (const o of [1.84, -1.84]) {
    for (const s of spots) {
      const p = at(s, o), e = new Edge(at(s - 1, o), at(s + 1, o)); block(e, m, 1 - R * 1.4, 1 + R * 1.4, Y - 1, Y + 0.16, -R * 1.4, R * 1.4, light);
      lathe(m, [p[0], 0, p[1]], Y, [[R * 1.32, 0.16], [R * 1.34, 0.32], [R * 1.1, 0.4], [R * 1.16, 0.52], [R, 0.6], [R * 0.99, 2.8], [R * 0.84, H - 0.62], [R * 0.95, H - 0.56], [R * 0.84, H - 0.48], [R * 1.05, H - 0.22]], 20, stone);
      block(e, m, 1 - R * 1.25, 1 + R * 1.25, Y + H - 0.16, Y + H, -R * 1.1, R * 1.1, light); block(e, m, 1 - R, 1 + R, Y + H - 0.42, Y + H - 0.16, -R * 0.95, R * 0.95, light);
      for (const k of [-1, 1]) for (let j = 0; j < 12; j++) { // волюты — валики поперёк фасада
        const a = (j / 12) * 6.2832, b = ((j + 1) / 12) * 6.2832, c = 1 + k * R * 1.12, y = Y + H - 0.42, r = 0.27, P = (t: number, d: number): P3 => e.pt(c + Math.cos(t) * r, y + Math.sin(t) * r, d), t = (a + b) / 2;
        quad(m, [P(a, -R), P(b, -R), P(b, R), P(a, R)], [e.u[0] * Math.cos(t), Math.sin(t), e.u[1] * Math.cos(t)], light, UNIT); for (const d of [-1, 1]) quad(m, [P(a, R * d), P(b, R * d), e.pt(c, y, R * d), e.pt(c, y, R * d)], [e.n[0] * d, 0, e.n[1] * d], j % 3 ? light : shade, UNIT);
      }
      solid([at(s - 0.6, o - 0.6), at(s + 0.6, o - 0.6), at(s + 0.6, o + 0.6), at(s - 0.6, o + 0.6)]);
    }
    for (const s of [PY, L - PY - 0.7]) box(front, s, s + 0.7, 0, H, o - DEEP - 0.55, o - DEEP + 0.55, stone);
  }
  // Антаблемент, карниз с выносом, парапет с балюстрадой и вазы
  box(front, PY, L - PY, H, H + 0.5, -DEEP - 2.7, -DEEP + 2.7, light); front.cap(m, PY, L - PY, Y + H, -DEEP - 2.7, -DEEP + 2.7, -1, shade);
  const ring = (y0: number, y1: number, k: number, c: THREE.Color) => { box(front, -k, PY + k, y0, y1, -2 * DEEP - k, k, c); box(front, L - PY - k, L + k, y0, y1, -2 * DEEP - k, k, c); box(front, PY, L - PY, y0, y1, -DEEP - 2.7 - k, -DEEP + 2.7 + k, c); };
  ring(H + 0.5, H + 0.62, 0.1, light); ring(H + 0.62, H + 1.9, 0, stone); ring(H + 1.9, H + 2.1, 0.12, light); ring(H + 2.1, H + 2.3, 0.35, light); ring(H + 2.3, H + 2.5, 0.8, light); ring(H + 2.5, H + 2.75, 0.95, light); ring(H + 2.75, TOP, 0.2, silver);
  for (const e of [front, back]) {
    const o = -1.05, seat = (s: number, d: number, k = 1) => { block(e, m, s - 0.42, s + 0.42, Y + TOP, Y + RAIL + 0.1, d - 0.42, d + 0.42, light); block(e, m, s - 0.5, s + 0.5, Y + RAIL + 0.1, Y + RAIL + 0.25, d - 0.5, d + 0.5, light); vase(e, s, d, RAIL + 0.25, k); };
    for (const s of spots) seat(s + HALF, o - 0.1); for (const s of [0.55, PY - 0.55, L - PY + 0.55, L - 0.55]) seat(s, -0.45);
    for (const [a, b] of [[0.55, PY - 0.55], [L - PY + 0.55, L - 0.55]]) block(e, m, a, b, Y + TOP, Y + RAIL, -0.75, -0.2, light); // глухой парапет над пилонами
    const stops = [PY - 0.55, ...spots.map((s) => s + HALF), L - PY + 0.55]; for (let i = 1; i < stops.length; i++) {
      const a = stops[i - 1] + 0.42, b = stops[i] - 0.42, n = Math.round((b - a) / 0.34); block(e, m, a, b, Y + TOP, Y + TOP + 0.3, o - 0.4, o, light); block(e, m, a, b, Y + RAIL - 0.22, Y + RAIL, o - 0.42, o + 0.02, light);
      for (let j = 0; j < n; j++) lathe(m, e.pt(a + ((j + 0.5) * (b - a)) / n, 0, o - 0.2), Y + TOP + 0.3, [[0.1, 0], [0.06, 0.1], [0.13, 0.36], [0.06, 0.66], [0.1, 0.83]], 6, light);
    }
  }
  for (const k of [0, 1]) for (const [a, b] of [[at(k ? HALF - 0.45 : -HALF + 0.45, -DEEP + 0.8), at(k ? HALF - 0.45 : -HALF + 0.45, DEEP - 0.8)]]) { const e = new Edge(a, b); block(e, m, 0, e.len, Y + TOP, Y + RAIL, -0.25, 0.25, light); }

  // Кованые створки между задними колоннами: средние три пролёта открыты
  const grille = (a: V2, b: V2, h: number, y: (p: V2) => number, step = 0.16) => { const e = new Edge(a, b), g = (s: number, v: number): P3 => { const p = e.pt(s, 0, 0); return [p[0], y([p[0], p[2]]) + v, p[2]]; }; for (const v of [0.18, h - 0.45, h - 0.2]) bar(iron, g(0, v), g(e.len, v), 0.022, black); for (let s = step / 2; s < e.len; s += step) bar(iron, g(s, 0.08), g(s, h), 0.012, black); };
  for (const [a, b] of [[-10.2, -8.5], [-7.3, -5.35], [5.35, 7.3], [8.5, 10.2]]) { grille(at(a, -1.84), at(b, -1.84), 2.5, () => Y); solid([at(a, -1.94), at(b, -1.94), at(b, -1.74), at(a, -1.74)]); }

  // Ротонды: шесть колонн, глухая полукруглая стенка со стороны парка, жестяной купол
  for (const [cs, co] of [[-26.2, 4], [27, 6.8]] as V2[]) {
    const c = at(cs, co), y = groundAt(...c), p: P3 = [c[0], 0, c[1]], r = 2.75, h = 5.4, base = Math.atan2(N[1], N[0]);
    lathe(m, p, y, [[r + 0.65, -0.8], [r + 0.65, 0.12], [0.02, 0.13]], 32, shade);
    for (let k = 0; k < 6; k++) { const a = base + (k * Math.PI) / 3 + Math.PI / 6, q: P3 = [c[0] + Math.cos(a) * r, 0, c[1] + Math.sin(a) * r]; lathe(m, q, y, [[0.42, 0.1], [0.42, 0.22], [0.34, 0.3], [0.34, 2], [0.29, h - 0.62], [0.35, h - 0.58], [0.3, h - 0.52], [0.36, h - 0.25], [0.33, h - 0.22], [0.47, h - 0.02], [0.47, h + 0.05]], 14, stone); }
    const A = (t: number, d: number, v: number): P3 => [c[0] + Math.cos(t) * d, y + v, c[1] + Math.sin(t) * d]; for (let k = 0; k < 14; k++) { const a = base + Math.PI - 0.62 + (k * 1.24) / 14, b = a + 1.24 / 14, mid = (a + b) / 2; for (const [d, s] of [[r - 0.18, -1], [r + 0.18, 1]]) quad(m, [A(a, d, 0), A(b, d, 0), A(b, d, h), A(a, d, h)], [Math.cos(mid) * s, 0, Math.sin(mid) * s], Math.abs(k - 6.5) < 2 && s < 0 ? shade : stone, [[k / 5, 0], [(k + 1) / 5, 0], [(k + 1) / 5, 1.8], [k / 5, 1.8]]); }
    lathe(m, p, y, [[r - 0.4, h + 0.02], [r + 0.4, h + 0.02], [r + 0.4, h + 0.75], [r + 0.55, h + 0.8], [r + 0.55, h + 0.98], [r + 1.1, h + 1.08], [r + 1.15, h + 1.3], [r + 0.9, h + 1.42]], 36, light);
    for (let k = 0; k < 36; k++) { const a = (k / 36) * 6.2832; const e = new Edge([c[0] + Math.cos(a) * (r + 0.55) - Math.sin(a), c[1] + Math.sin(a) * (r + 0.55) + Math.cos(a)], [c[0] + Math.cos(a) * (r + 0.55) + Math.sin(a), c[1] + Math.sin(a) * (r + 0.55) - Math.cos(a)]), d = e.n[0] * Math.cos(a) + e.n[1] * Math.sin(a) > 0 ? 1 : -1; block(e, m, 0.88, 1.12, y + h + 0.84, y + h + 1.04, d > 0 ? 0 : -0.42, d > 0 ? 0.42 : 0, stone); }
    lathe(m, p, y, [[r - 0.4, h + 0.02], [r - 0.6, h + 0.5], [0.02, h + 0.9]].reverse() as V2[], 28, shade); // потолок
    lathe(tin, p, y, [[r + 0.95, h + 1.4], [r - 0.1, h + 1.55], [r - 0.35, h + 2.1], [r * 0.62, h + 2.6], [r * 0.3, h + 2.88], [0.12, h + 2.95], [0.1, h + 3.2], [0.5, h + 3.32], [0.45, h + 3.4], [0.02, h + 3.4]], 24, silver);
    solid(Array.from({ length: 12 }, (_, k): V2 => [c[0] + Math.cos((k / 12) * 6.2832) * (r + 0.6), c[1] + Math.sin((k / 12) * 6.2832) * (r + 0.6)]));
  }
  // Ограда: белёные столбы с шарами и решётка
  const G = (p: V2) => groundAt(...p);
  for (const [a, b] of [[at(-HALF - 0.2, 0), at(-23.6, 1.5)], [at(HALF + 0.2, 0), at(24.4, 4.5)]] as [V2, V2][]) {
    const e = new Edge(a, b), n = Math.max(1, Math.round(e.len / 3.4)), w = e.len / n; for (let k = 0; k <= n; k++) { const p = e.pt(k * w, 0, 0), y = G([p[0], p[2]]); if (k) { block(e, m, k * w - 0.28, k * w + 0.28, y - 0.6, y + 2.25, -0.28, 0.28, white); block(e, m, k * w - 0.36, k * w + 0.36, y + 2.25, y + 2.42, -0.36, 0.36, white); lathe(m, p, y + 2.42, [[0.1, 0], [0.22, 0.12], [0.25, 0.25], [0.18, 0.42], [0.02, 0.5]], 10, white); const q = e.pt((k - 1) * w, 0, 0); block(e, m, (k - 1) * w, k * w, y - 0.6, y + 0.35, -0.15, 0.15, white); grille([q[0], q[2]], [p[0], p[2]], 2, (v) => G(v) + 0.2); } }
    const t: V2 = [e.n[0] * 0.2, e.n[1] * 0.2]; solid([[a[0] - t[0], a[1] - t[1]], [b[0] - t[0], b[1] - t[1]], [b[0] + t[0], b[1] + t[1]], [a[0] + t[0], a[1] + t[1]]]);
  }

  const add = (g: Mesher, mat: THREE.Material) => { const o = new THREE.Mesh(g.geometry(), mat); o.castShadow = o.receiveShadow = true; o.userData.level = true; scene.add(o); return o; };
  rooted(add(m, flood(new THREE.MeshStandardMaterial({ vertexColors: true, ...pbr('plaster', 1, false), side: THREE.DoubleSide }), { name: 'park', power: 1.3, step: 3.4, reach: 11 })).geometry); add(iron, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.4 })); add(tin, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.5, side: THREE.DoubleSide }));

  // Вывеска: три цветные буквицы, остальное синим
  const el = document.createElement('canvas'); el.width = 3072; el.height = 288; const c = el.getContext('2d')!; c.textBaseline = 'alphabetic'; let x = 14;
  for (const [text, colour, big, gap] of [['Ц', '#e8c52a', 1, 4], ['ентральный', '#2f73b8', 0, 46], ['Д', '#b3204a', 1, 6], ['етский', '#2f73b8', 0, 40], ['П', '#2b4fa8', 1, 6], ['арк', '#2f73b8', 0, 0]] as const) { c.font = big ? 'italic 700 262px "Times New Roman", serif' : '700 142px "Trebuchet MS", "DejaVu Sans", sans-serif'; c.fillStyle = colour; c.fillText(text, x, big ? 222 : 178); x += c.measureText(text).width + gap; }
  const map2 = new THREE.CanvasTexture(el); map2.colorSpace = THREE.SRGBColorSpace; map2.anisotropy = 8; map2.repeat.x = Math.min(1, (x + 14) / 3072);
  const W = 19.6, h = (W * 288) / (x + 14), sign = new THREE.MeshStandardMaterial({ map: map2, emissiveMap: map2, emissive: 0xffffff, emissiveIntensity: 0, alphaTest: 0.5, roughness: 0.5, side: THREE.DoubleSide }), plate = new THREE.Mesh(new THREE.PlaneGeometry(W, h), sign), p = at(0, 2.7 + 0.24);
  plate.position.set(p[0], Y + H + 0.75, p[1]); plate.rotation.y = Math.atan2(N[0], N[1]); plate.castShadow = true; plate.userData.level = true; scene.add(plate);
  return (k: number) => { sign.emissiveIntensity = k * 1.2; };
}
