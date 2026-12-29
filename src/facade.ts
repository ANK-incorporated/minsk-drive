import * as THREE from 'three';
import { Mesher, hash, offsetRing } from './geom';
import type { V2 } from './types';

type P3 = [number, number, number];
export interface FacadeMeshers { wall: Mesher; rust: Mesher; glass: Mesher; lit: Mesher }
const T = 3; // размер плитки текстуры штукатурки, м
const DEPTH = 0.22; // глубина оконного проёма
/**
 * Дальняя версия дома строится тем же кодом, что и подробная, но с lite.on: стены, окна и цвета на тех же местах, а всё мельче SPECK м²
 * (рамы, откосы, балясины, зубцы) пропускается. Дальше 320 м такая деталь меньше точки экрана. Кто строит — city.ts, кто подменяет — tiles.ts.
 */
export const lite = { on: false };
const SPECK = 0.16;

export function quad(m: Mesher, p: P3[], n: P3, c: THREE.Color, uv: V2[]) {
  const [a, b, , d] = p, e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
  if (lite.on && Math.hypot(...e1) * Math.hypot(...e2) < SPECK) return;
  const g = (e1[1] * e2[2] - e1[2] * e2[1]) * n[0] + (e1[2] * e2[0] - e1[0] * e2[2]) * n[1] + (e1[0] * e2[1] - e1[1] * e2[0]) * n[2];
  const o = g < 0 ? [0, 3, 2, 1] : [0, 1, 2, 3]; // вершины должны идти против часовой стрелки, если смотреть снаружи
  m.tri(p[o[0]], p[o[1]], p[o[2]], n, c, [uv[o[0]], uv[o[1]], uv[o[2]]]); m.tri(p[o[0]], p[o[2]], p[o[3]], n, c, [uv[o[0]], uv[o[2]], uv[o[3]]]);
}

/** Одна стена: s — вдоль стены, y — вверх, o — наружу от стены. */
export class Edge {
  len: number; u: V2; n: V2;
  constructor(private p: V2, q: V2) { this.len = Math.hypot(q[0] - p[0], q[1] - p[1]); this.u = [(q[0] - p[0]) / this.len, (q[1] - p[1]) / this.len]; this.n = [this.u[1], -this.u[0]]; }
  pt(s: number, y: number, o: number): P3 { return [this.p[0] + this.u[0] * s + this.n[0] * o, y, this.p[1] + this.u[1] * s + this.n[1] * o]; }
  front(m: Mesher, s0: number, s1: number, y0: number, y1: number, o: number, c: THREE.Color, uv?: V2[]) {
    if (s1 - s0 < 1e-3 || y1 - y0 < 1e-3) return;
    quad(m, [this.pt(s0, y0, o), this.pt(s1, y0, o), this.pt(s1, y1, o), this.pt(s0, y1, o)], [this.n[0], 0, this.n[1]], c, uv ?? [[s0 / T, y0 / T], [s1 / T, y0 / T], [s1 / T, y1 / T], [s0 / T, y1 / T]]);
  }
  side(m: Mesher, s: number, y0: number, y1: number, o0: number, o1: number, dir: number, c: THREE.Color) {
    quad(m, [this.pt(s, y0, o0), this.pt(s, y0, o1), this.pt(s, y1, o1), this.pt(s, y1, o0)], [this.u[0] * dir, 0, this.u[1] * dir], c, [[o0 / T, y0 / T], [o1 / T, y0 / T], [o1 / T, y1 / T], [o0 / T, y1 / T]]);
  }
  cap(m: Mesher, s0: number, s1: number, y: number, o0: number, o1: number, dir: number, c: THREE.Color) {
    quad(m, [this.pt(s0, y, o0), this.pt(s1, y, o0), this.pt(s1, y, o1), this.pt(s0, y, o1)], [0, dir, 0], c, [[s0 / T, o0 / T], [s1 / T, o0 / T], [s1 / T, o1 / T], [s0 / T, o1 / T]]);
  }
  box(m: Mesher, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, c: THREE.Color, caps = true) {
    if (lite.on && (Math.min(s1 - s0, y1 - y0) < 0.13 || (s1 - s0) * (y1 - y0) < SPECK)) return;
    this.front(m, s0, s1, y0, y1, o1, c); this.side(m, s0, y0, y1, o0, o1, -1, c); this.side(m, s1, y0, y1, o0, o1, 1, c);
    if (caps) { this.cap(m, s0, s1, y1, o0, o1, 1, c); this.cap(m, s0, s1, y0, o0, o1, -1, c); }
  }
}

const DOORS = ['#5a3a24', '#3f2a1c', '#2f3f33', '#6b4a2e'].map((c) => new THREE.Color(c)), BOARDS = ['#1f4a3a', '#1d2f52', '#6e1f26', '#2b2b2e', '#8a5a1c', '#3c5c7a'].map((c) => new THREE.Color(c));
const TRIM = new THREE.Color('#f4eee0'), PLINTH = new THREE.Color('#7b7771'), IRON = new THREE.Color('#2b2e31'), WHITE = new THREE.Color('#ffffff');

/** Окно в ячейке стены: проём с откосами, стекло, подоконник и наличники. deco: 0 — витрина, 1 — наличники, 2 — ещё и сандрик. */
function windowCell(e: Edge, fm: FacadeMeshers, m: Mesher, s0: number, s1: number, y0: number, y1: number, ww: number, wh: number, sill: number, c: THREE.Color, deco: number, lit: boolean, door?: THREE.Color) {
  const a = (s0 + s1 - ww) / 2, b = a + ww, w0 = y0 + sill, w1 = w0 + wh;
  e.front(m, s0, a, y0, y1, 0, c); e.front(m, b, s1, y0, y1, 0, c); e.front(m, a, b, y0, w0, 0, c); e.front(m, a, b, w1, y1, 0, c);
  const shade = c.clone().multiplyScalar(0.68); // откосы темнее стены: имитация мягкой тени в углублении
  e.side(m, a, w0, w1, -DEPTH, 0, 1, shade); e.side(m, b, w0, w1, -DEPTH, 0, -1, shade); e.cap(m, a, b, w0, -DEPTH, 0, 1, shade); e.cap(m, a, b, w1, -DEPTH, 0, -1, shade);
  if (door) { // входная дверь: две створки с филёнками и козырёк
    e.front(fm.wall, a, b, w0, w1, -DEPTH, door); const mid = (a + b) / 2, dark = door.clone().multiplyScalar(0.6);
    e.box(fm.wall, mid - 0.02, mid + 0.02, w0, w1, -DEPTH, -DEPTH + 0.03, dark, false);
    for (const [x0, x1] of [[a + 0.12, mid - 0.12], [mid + 0.12, b - 0.12]]) { e.box(fm.wall, x0, x1, w0 + 0.25, w0 + 1.05, -DEPTH, -DEPTH + 0.025, dark, false); e.front(fm.glass, x0, x1, w0 + 1.3, w1 - 0.2, -DEPTH + 0.02, WHITE, [[0, 0], [1, 0], [1, 1], [0, 1]]); }
    e.box(fm.wall, a - 0.35, b + 0.35, w1 + 0.12, w1 + 0.24, 0, 0.9, TRIM);
  } else e.front(lit ? fm.lit : fm.glass, a, b, w0, w1, -DEPTH, WHITE, [[0, 0], [1, 0], [1, 1], [0, 1]]);
  if (sill > 0.3) e.box(fm.wall, a - 0.1, b + 0.1, w0 - 0.1, w0, 0, 0.13, TRIM);
  if (deco >= 1) { e.box(fm.wall, a - 0.15, a, w0, w1 + 0.15, 0, 0.05, TRIM, false); e.box(fm.wall, b, b + 0.15, w0, w1 + 0.15, 0, 0.05, TRIM, false); e.box(fm.wall, a, b, w1, w1 + 0.15, 0, 0.05, TRIM, false); }
  if (deco >= 2) e.box(fm.wall, a - 0.24, b + 0.24, w1 + 0.2, w1 + 0.36, 0, 0.18, TRIM);
}

/** Объёмный фасад в духе застройки проспекта: рустованный первый этаж, пояс, наличники, пилястры, балконы, карниз с зубцами. */
export function buildFacade(fm: FacadeMeshers, rings: V2[][], top: number, body: THREE.Color, seed: number) {
  if (lite.on) return farFacade(fm, rings, top, body, seed);
  const base = body.clone().multiplyScalar(0.84), G = 4.4, FRIEZE = 1;
  const floors = Math.max(1, Math.round((top - G - FRIEZE) / 3.3)), fh = (top - G - FRIEZE) / floors, style = Math.floor(seed * 3) % 3;
  const profile = (pts: V2[], c: THREE.Color) => {
    for (const r of rings) {
      const o = pts.map(([d]) => (d === 0 ? r : offsetRing(r, d)));
      for (let k = 1; k < pts.length; k++) r.forEach((_, i) => { const j = (i + 1) % r.length; fm.wall.wall(o[k - 1][i], o[k - 1][j], pts[k - 1][1], o[k][i], o[k][j], pts[k][1], c); });
    }
  };
  profile([[0.08, 0], [0.08, 0.5], [0, 0.56]], PLINTH);
  profile([[0, G - 0.22], [0.2, G - 0.14], [0.2, G + 0.08], [0.06, G + 0.16], [0, G + 0.2]], TRIM);
  profile([[0, top - 0.95], [0.1, top - 0.9], [0.1, top - 0.5], [0.6, top - 0.42], [0.6, top - 0.04], [0, top]], TRIM);

  rings.forEach((r, ri) => r.forEach((p, i) => {
    const e = new Edge(p, r[(i + 1) % r.length]), len = e.len, bays = len < 2.2 ? 0 : Math.max(1, Math.round(len / 3.3));
    if (!bays) { e.front(fm.rust, 0, len, 0, G, 0, base); e.front(fm.wall, 0, len, G, top, 0, body); return; }
    const cw = len / bays, yTop = G + floors * fh;
    for (let b = 0; b < bays; b++) {
      const s0 = b * cw, s1 = s0 + cw, id = seed * 1000 + ri * 7919 + i * 131 + b * 17;
      if (cw > 2.6 && b % 6 === 2) windowCell(e, fm, fm.rust, s0, s1, 0, G, 1.7, 3, 0.12, base, 0, false, DOORS[Math.floor(hash(id + 5) * DOORS.length)]);
      else {
        const ww = Math.min(2.3, cw * 0.62); windowCell(e, fm, fm.rust, s0, s1, 0, G, ww, 2.85, 0.75, base, 0, hash(id) < 0.7);
        // Вывеска над витриной — примерно у каждой третьей
        if (hash(id + 9) < 0.35) { const a = (s0 + s1 - ww) / 2; e.box(fm.wall, a, a + ww, 3.68, 4.08, 0, 0.09, BOARDS[Math.floor(hash(id + 11) * BOARDS.length)]); e.box(fm.wall, a + 0.25, a + ww - 0.25, 3.82, 3.94, 0.09, 0.1, TRIM, false); }
      }
      const balcony = cw > 2.7 && bays >= 3 && b % 3 === 1 && hash(seed * 77 + ri * 13 + i * 3 + b) < 0.55;
      for (let f = 0; f < floors; f++) {
        const y0 = G + f * fh, door = balcony && f >= 1 && f < floors - (floors > 3 ? 1 : 0), ww = Math.min(1.25, cw * 0.42);
        windowCell(e, fm, fm.wall, s0, s1, y0, y0 + fh, ww, door ? fh * 0.82 - 0.1 : fh * 0.58, door ? 0.1 : fh * 0.24, body, style === 1 || f === 0 ? 2 : 1, hash(id + f * 3.7) < 0.36);
        if (door) {
          const a = s0 + 0.25, c = s1 - 0.25, y = y0 + 0.06;
          e.box(fm.wall, a, c, y - 0.14, y, 0, 0.95, TRIM); e.box(fm.wall, a, c, y + 0.95, y + 1, 0.88, 0.94, IRON);
          e.box(fm.wall, a, a + 0.04, y, y + 1, 0, 0.94, IRON, false); e.box(fm.wall, c - 0.04, c, y, y + 1, 0, 0.94, IRON, false);
          for (let s = a + 0.2; s < c - 0.1; s += 0.2) e.box(fm.wall, s, s + 0.03, y, y + 0.95, 0.89, 0.92, IRON, false);
        }
      }
      e.front(fm.wall, s0, s1, yTop, top, 0, body);
      for (let s = s0 + 0.15; s < s1 - 0.2; s += 0.55) e.box(fm.wall, s, s + 0.26, top - 0.68, top - 0.5, 0.1, 0.36, TRIM);
    }
    if (style === 0 && floors >= 3 && len > 5) for (let b = 0; b <= bays; b += 2) {
      const s = Math.max(0.4, Math.min(len - 0.4, b * cw)), y0 = G + 0.2;
      e.box(fm.wall, s - 0.27, s + 0.27, y0, yTop, 0, 0.12, TRIM, false);
      e.box(fm.wall, s - 0.35, s + 0.35, y0, y0 + 0.35, 0, 0.2, TRIM); e.box(fm.wall, s - 0.35, s + 0.35, yTop - 0.45, yTop, 0, 0.2, TRIM);
    }
  }));
}

/** Тот же фасад издалека: стены полосами, окно — один прямоугольник на том же месте (наличник — белый край той же картинки), ночью горят те же окна. */
function farFacade(fm: FacadeMeshers, rings: V2[][], top: number, body: THREE.Color, seed: number) {
  const base = body.clone().multiplyScalar(0.84), G = 4.4, FRIEZE = 1, floors = Math.max(1, Math.round((top - G - FRIEZE) / 3.3)), fh = (top - G - FRIEZE) / floors, yTop = G + floors * fh, style = Math.floor(seed * 3) % 3, rail = body.clone().lerp(IRON, 0.4);
  const profile = (pts: V2[]) => { for (const r of rings) { const o = pts.map(([d]) => (d === 0 ? r : offsetRing(r, d))); for (let k = 1; k < pts.length; k++) r.forEach((_, i) => { const j = (i + 1) % r.length; fm.wall.wall(o[k - 1][i], o[k - 1][j], pts[k - 1][1], o[k][i], o[k][j], pts[k][1], TRIM); }); } };
  profile([[0, G - 0.2], [0.2, G - 0.1], [0, G + 0.18]]); profile([[0, top - 0.95], [0.1, top - 0.5], [0.6, top - 0.42], [0.6, top - 0.04], [0, top]]);
  rings.forEach((r, ri) => r.forEach((p, i) => {
    const e = new Edge(p, r[(i + 1) % r.length]), len = e.len, bays = len < 2.2 ? 0 : Math.max(1, Math.round(len / 3.3));
    if (!bays) { e.front(fm.rust, 0, len, 0, G, 0, base); e.front(fm.wall, 0, len, G, top, 0, body); return; }
    const cw = len / bays;
    /** Ряд окон: полосы под и над ними, простенки между ними. at — середина окна в ячейке. */
    const row = (m: Mesher, y0: number, y1: number, w0: number, w1: number, ww: number, trim: number, c: THREE.Color, lit: (b: number) => boolean) => {
      const W = ww + 2 * trim, a0 = w0 - trim * 0.7, a1 = w1 + trim, u = trim / ww, v = trim / (w1 - w0); let from = 0;
      e.front(m, 0, len, y0, a0, 0, c); e.front(m, 0, len, a1, y1, 0, c);
      for (let b = 0; b < bays; b++) {
        const s = (b + 0.5) * cw; e.front(m, from, s - W / 2, a0, a1, 0, c); from = s + W / 2;
        e.front(lit(b) ? fm.lit : fm.glass, s - W / 2, from, a0, a1, 0, WHITE, [[-u, -v * 0.7], [1 + u, -v * 0.7], [1 + u, 1 + v], [-u, 1 + v]]);
      }
      e.front(m, from, len, a0, a1, 0, c);
    };
    const id = (b: number) => seed * 1000 + ri * 7919 + i * 131 + b * 17;
    row(fm.rust, 0, G, 0.75, 3.6, Math.min(2.3, cw * 0.62), 0, base, (b) => !(cw > 2.6 && b % 6 === 2) && hash(id(b)) < 0.7);
    for (let f = 0; f < floors; f++) { const y = G + f * fh; row(fm.wall, y, y + fh, y + fh * 0.24, y + fh * 0.82, Math.min(1.25, cw * 0.42), 0.15, body, (b) => hash(id(b) + f * 3.7) < 0.36); }
    for (let b = 1; b < bays && cw > 2.7 && bays >= 3; b += 3) if (hash(seed * 77 + ri * 13 + i * 3 + b) < 0.55) for (let f = 1; f < floors - (floors > 3 ? 1 : 0); f++) { // балкон: решётка сплошным тоном
      const s0 = b * cw + 0.25, s1 = (b + 1) * cw - 0.25, y = G + f * fh; e.front(fm.wall, s0, s1, y - 0.08, y + 1.06, 0.94, rail); e.side(fm.wall, s0, y - 0.08, y + 1.06, 0, 0.94, -1, rail); e.side(fm.wall, s1, y - 0.08, y + 1.06, 0, 0.94, 1, rail);
    }
    e.front(fm.wall, 0, len, yTop, top, 0, body);
    if (style === 0 && floors >= 3 && len > 5) for (let b = 0; b <= bays; b += 2) { const s = Math.max(0.4, Math.min(len - 0.4, b * cw)); e.front(fm.wall, s - 0.27, s + 0.27, G + 0.2, yTop, 0.12, TRIM); }
  }));
}
