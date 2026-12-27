import * as THREE from 'three';
import { Edge, quad } from './facade';
import { Mesher, offsetRing, sameShape } from './geom';
import { finish, pane, parts, shade } from './passportLook';
import { pbr } from './textures';
import type { V2 } from './types';

// Паспорт здания: описание фасадов, снятое с фотографий. Контур берётся из OSM, всё остальное — отсюда.
type Win = [w: number, h: number, sill: number, panes?: number];
interface Row { wall: string; win: Win; joints?: boolean; panel?: boolean; balcony?: number; /** окон в ячейке и расстояние между их осями */ n?: number; gap?: number; cells?: (null | 'open' | 'blank' | Win)[] }
interface Face {
  rows: Row[]; /** кондиционеры: [ячейка, этаж] */ ac?: V2[]; bays?: number; pitch?: number; /** ширина ячеек, 0 — остаток */ split?: number[]; parapet?: number; /** пояс над этажом с этим номером */ belt?: number; pipe?: number;
  pilasters?: { width: number; out: number; rows: number }; loggia?: { from: number; to: number; depth: number; columns: number; width: number };
}
interface Section { part: number; face: string; out?: number; mirror?: boolean }
export interface Passport {
  id: number; name: string; plinth: number; floor: number; cornice: number; colors: Record<string, string>; faces: Record<string, Face>; edges: Record<string, Section[]>;
  stairs?: { edge: number; landing: number; run: number; from: number; to: number };
  tower?: { edge: number; s: number; o: number; size: number; height: number; antenna: number; face: Face };
}
export const passports = new Map(Object.values(import.meta.glob<Passport>('./passports/*.json', { eager: true, import: 'default' })).map((p) => [p.id, p]));

type P3 = [number, number, number];
type Ground = (x: number, z: number) => number;
export const passportMeshers = Object.values(parts);
export const finishPassports = (scene: THREE.Scene) => finish(scene, pbr('plaster', 1, false));
/** Концы стен главного фасада: по ним выбирается уровень пола. */
export const passportFront = (outer: V2[], p: Passport) => Object.keys(p.edges).flatMap((i) => [outer[+i], outer[(+i + 1) % outer.length]]);
const METAL = new THREE.Color('#8d9194'), REVEAL = 0.2;

/** Брусок с задней стенкой: колонны, парапеты. */
function block(e: Edge, m: Mesher, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, c: THREE.Color) {
  e.box(m, s0, s1, y0, y1, o0, o1, c);
  quad(m, [e.pt(s0, y0, o0), e.pt(s1, y0, o0), e.pt(s1, y1, o0), e.pt(s0, y1, o0)], [-e.n[0], 0, -e.n[1]], c, [[s0 / 3, y0 / 3], [s1 / 3, y0 / 3], [s1 / 3, y1 / 3], [s0 / 3, y1 / 3]]);
}
/** Тонкий прямой прут между двумя точками. */
function bar(m: Mesher, a: P3, b: P3, r: number, c: THREE.Color) {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), x = new THREE.Vector3(0, 1, 0).cross(d);
  if (x.lengthSq() < 1e-4) x.set(1, 0, 0); x.normalize(); const y = d.clone().cross(x);
  for (const [n, t] of [[x, y], [y, x], [x.clone().negate(), y], [y.clone().negate(), x]]) {
    const p = (q: P3, k: number): P3 => [q[0] + (n.x + t.x * k) * r, q[1] + (n.y + t.y * k) * r, q[2] + (n.z + t.z * k) * r];
    quad(m, [p(a, -1), p(b, -1), p(b, 1), p(a, 1)], [n.x, n.y, n.z], c, [[0, 0], [1, 0], [1, 1], [0, 1]]);
  }
}
function balustrade(e: Edge, m: Mesher, s0: number, s1: number, y: number, o: number, c: THREE.Color) {
  if (s1 - s0 < 0.3) return;
  block(e, m, s0, s1, y, y + 0.12, o - 0.2, o, c); block(e, m, s0, s1, y + 0.78, y + 0.92, o - 0.2, o, c);
  const n = Math.max(1, Math.round((s1 - s0) / 0.26));
  for (let i = 0; i < n; i++) { const s = s0 + ((i + 0.5) * (s1 - s0)) / n; block(e, m, s - 0.05, s + 0.05, y + 0.12, y + 0.78, o - 0.15, o - 0.05, c); }
}

interface Side { a: V2; b: V2; face: Face; mirror: boolean }

function buildSides(sides: Side[], p: Passport, base: number, floorH: number, seed: number) {
  const col = Object.fromEntries(Object.entries(p.colors).map(([k, v]) => [k, new THREE.Color(v)])), ring = sides.map((s) => s.a);
  const top = base + Math.max(...sides.map((s) => s.face.rows.length)) * floorH, end = top + p.cornice, w = parts.wall;
  const profile = (pts: V2[], c: THREE.Color) => {
    const o = pts.map(([d]) => (d ? offsetRing(ring, d) : ring));
    for (let k = 1; k < pts.length; k++) ring.forEach((_, i) => { const j = (i + 1) % ring.length; w.wall(o[k - 1][i], o[k - 1][j], pts[k - 1][1], o[k][i], o[k][j], pts[k][1], c); });
  };
  profile([[0, top], [0.12, top + 0.02], [0.12, top + 0.3], [0.75, top + 0.42], [0.75, end - 0.12], [0.85, end - 0.08], [0.85, end], [0, end + 0.05]], col.trim);

  sides.forEach(({ a, b, face, mirror }, si) => {
    const e = new Edge(a, b), len = e.len, concave = (q: V2, dir: number) => { const n = sides[(si + dir + sides.length) % sides.length], o = new Edge(n.a, n.b), z = o.pt(dir > 0 ? o.len : 0, 0, 0); return o.len > 1 && (z[0] - q[0]) * e.n[0] + (z[2] - q[1]) * e.n[1] > 0.5; };
    if (len > 1) { // мягкие тени: под карнизом, над цоколем, во внутренних углах
      shade(e, 0, len, top - 1.5, top + 0.1, 0.03, 0.62); shade(e, 0, len, top - 4, top, 0.035, 0.3, 'top', true); shade(e, 0, len, base, base + 1.1, 0.03, 0.4, 'bottom');
      if (!face.loggia) { if (concave(a, -1)) shade(e, 0, 2.4, base, top, 0.04, 0.5, 'start'); if (concave(b, 1)) shade(e, len - 2.4, len, base, top, 0.04, 0.5, 'end'); }
    }
    for (let s = 0.45; s < len - 0.2; s += 0.95) e.box(w, s, s + 0.38, top + 0.16, top + 0.4, 0.1, 0.62, col.trim); // модульоны карниза
    if (len < 1) { e.front(w, 0, len, base, base + floorH, 0, col[face.rows[0].wall]); e.front(w, 0, len, base + floorH, top, 0, col.light); return; }
    // Ячейки вдоль стены
    let widths: number[];
    if (face.split) { const rest = len - face.split.reduce((x, y) => x + y, 0); widths = face.split.map((x) => x || rest); }
    else { const n = face.bays ?? Math.max(1, Math.round(len / (face.pitch ?? 3.3))); widths = Array(n).fill(len / n); }
    const order = widths.map((_, i) => i); if (mirror) order.reverse();
    const cells: { s0: number; s1: number; i: number }[] = []; let at = 0; for (const i of order) { cells.push({ s0: at, s1: at + widths[i], i }); at += widths[i]; }

    face.rows.forEach((row, f) => {
      const y0 = base + f * floorH, y1 = y0 + floorH, c = col[row.wall], lg = face.loggia, back = lg && f >= lg.from && f <= lg.to ? -lg.depth : 0;
      const wall = (s0: number, s1: number, h0: number, h1: number) => {
        e.front(w, s0, s1, h0, h1, back, c); if (!row.joints) return;
        const H = floorH / 6, dark = c.clone().multiplyScalar(0.6), o = back + 0.015;
        for (let k = 0; k < 6; k++) {
          const y = y0 + k * H, lo = Math.max(h0, y), hi = Math.min(h1, y + H); if (hi - lo < 0.02) continue;
          if (y >= h0) e.front(w, s0, s1, y, y + 0.035, o, dark);
          for (let s = (k % 2) * 0.75; s < s1; s += 1.5) if (s > s0 + 0.05 && s < s1 - 0.05) e.front(w, s, s + 0.03, lo, hi, o, dark);
        }
      };
      for (const { s0, s1, i } of cells) {
        const cell = row.cells?.[i]; if (cell === 'open') { if (row.panel && face.rows[f - 1]?.cells?.[i] !== 'open') balustrade(e, w, mirror ? s0 + 0.8 : s0, mirror ? s1 : s1 - 0.8, y0, -0.2, col.trim); continue; }
        if (cell === 'blank') { wall(s0, s1, y0, y1); continue; }
        const [ww, wh, sill, panes = 2] = cell ?? row.win, n = row.n ?? 1, mid = (s0 + s1) / 2, w0 = y0 + sill, w1 = w0 + wh;
        if (s1 - s0 < ww * n + 0.3) { wall(s0, s1, y0, y1); continue; }
        wall(s0, s1, y0, w0); wall(s0, s1, w1, y1); let from = s0;
        for (let k = 0; k < n; k++) {
          const x0 = mid + (k - (n - 1) / 2) * (row.gap ?? 0) - ww / 2, x1 = x0 + ww, g = back - REVEAL; wall(from, x0, w0, w1); from = x1;
          e.side(w, x0, w0, w1, g, back, 1, c); e.side(w, x1, w0, w1, g, back, -1, c); e.cap(w, x0, x1, w0, g, back, 1, c); e.cap(w, x0, x1, w1, g, back, -1, c);
          pane(e, x0, x1, w0, w1, g + 0.02, seed + si * 71.3 + i * 13.7 + f * 5.9 + k * 2.1);
          shade(e, x0, x1, w1 - 0.45, w1, g + 0.08, 0.7); if (sill > 0.3) shade(e, x0 - 0.15, x1 + 0.15, w0 - 1.1, w0 - 0.1, back + 0.045, 0.5, 'top', true);
          const fr = (q0: number, q1: number, h0: number, h1: number) => e.box(w, q0, q1, h0, h1, g, g + 0.07, col.frame, false), t = 0.07;
          fr(x0, x0 + t, w0, w1); fr(x1 - t, x1, w0, w1); fr(x0, x1, w0, w0 + t); fr(x0, x1, w1 - t, w1);
          if (ww > 1) { for (let q = 1; q < panes; q++) { const s = x0 + (ww * q) / panes; fr(s - 0.045, s + 0.045, w0, w1); } fr(x0, x1, w0 + wh * 0.66, w0 + wh * 0.66 + 0.07); }
          if (sill > 0.3) e.box(w, x0 - 0.12, x1 + 0.12, w0 - 0.1, w0, back, back + 0.12, col.trim);
          if (row.panel) { const [q0, q1, h0, h1] = [x0 - 0.1, x1 + 0.1, w0 - 0.68, w0 - 0.2]; e.box(w, q0, q1, h0, h0 + 0.07, back, back + 0.06, col.trim); e.box(w, q0, q0 + 0.07, h0, h1, back, back + 0.05, col.trim); e.box(w, q1 - 0.07, q1, h0, h1, back, back + 0.05, col.trim); }
        }
        wall(from, s1, w0, w1);
        if (face.ac?.some(([u, v]) => u === i && v === f)) { block(e, w, s0 + 0.55, s0 + 1.35, y0 + 0.05, y0 + 0.62, 0.3, 0.6, new THREE.Color('#d8d8d4')); e.front(w, s0 + 0.62, s0 + 1.08, y0 + 0.11, y0 + 0.56, 0.61, new THREE.Color('#55595c')); }
        if (row.balcony) {
          shade(e, mid - row.balcony / 2, mid + row.balcony / 2, y0 - 1.8, y0 - 0.1, 0.05, 0.6);
          const b0 = mid - row.balcony / 2, b1 = mid + row.balcony / 2, y = y0 + 0.1;
          block(e, w, b0, b1, y - 0.22, y, 0, 1.05, col.trim); balustrade(e, w, b0 + 0.2, b1 - 0.2, y, 1, col.trim);
          for (const s of [b0, b1 - 0.25]) { block(e, w, s, s + 0.25, y, y + 0.98, 0.75, 1.02, col.trim); block(e, w, s, s + 0.06, y + 0.8, y + 0.92, 0, 0.75, col.trim); e.box(w, s + 0.05, s + 0.3, y - 0.95, y - 0.22, 0, 0.45, col.trim); e.box(w, s + 0.05, s + 0.3, y - 0.5, y - 0.22, 0.45, 0.85, col.trim); }
        }
      }
    });

    const lg = face.loggia;
    if (lg) { // двухэтажный портик на углу крыла
      const y0 = base + lg.from * floorH, y1 = base + (lg.to + 1) * floorH, D = lg.depth, step = (len - lg.width) / (lg.columns - 1);
      e.cap(w, 0, len, y0, -D, 0, 1, col.trim); e.cap(w, 0, len, y1, -D, 0, -1, col.light);
      if (mirror) e.side(w, 0, y0, y1, -D, 0, 1, col.light); else e.side(w, len, y0, y1, -D, 0, -1, col.light);
      shade(e, 0, len, y0, y1, -D + 0.06, 0.75); shade(e, 0, len, y0, y0 + 1.6, -D + 0.06, 0.5, 'bottom');
      for (let k = 0; k < lg.columns; k++) {
        const s = k * step; block(e, w, s, s + lg.width, y0, y1, -lg.width, 0, col.trim);
        block(e, w, s - 0.05, s + lg.width + 0.05, y1 - 0.3, y1, -lg.width - 0.05, 0.05, col.trim); block(e, w, s - 0.05, s + lg.width + 0.05, y0, y0 + 0.95, -lg.width - 0.05, 0.05, col.trim);
        if (k) balustrade(e, w, s - step + lg.width, s, y0, -0.2, col.trim);
      }
    }
    const pl = face.pilasters;
    if (pl) for (let i = 0; i <= cells.length; i++) { const s = i < cells.length ? cells[i].s0 : len, q0 = Math.max(0, s - pl.width / 2), q1 = Math.min(len, s + pl.width / 2), y1 = base + pl.rows * floorH; e.box(w, q0, q1, base, y1, 0, pl.out, col.dark); e.box(w, q0 - 0.06, q1 + 0.06, y1 - 0.25, y1, 0, pl.out + 0.07, col.trim); }
    if (face.rows.length > 1) e.box(w, -0.1, len + 0.1, base + floorH - 0.12, base + floorH + 0.12, 0, 0.1, col.trim);
    if (face.belt) { const y = base + face.belt * floorH; e.box(w, -0.3, len + 0.3, y, y + 0.3, 0, 0.3, col.trim); e.box(w, -0.5, len + 0.5, y + 0.3, y + 0.5, 0, 0.5, col.trim); if (!face.loggia) shade(e, 0, len, y - 1.1, y, 0.04, 0.55); shade(e, 0, len, y + 0.5, y + 1.3, 0.04, 0.3, 'bottom'); }
    if (face.parapet) { block(e, w, 0.1, len - 0.1, end, end + face.parapet, -0.6, -0.1, col.dark); block(e, w, 0, len, end + face.parapet, end + face.parapet + 0.1, -0.7, 0, col.trim); }
    if (face.pipe !== undefined) { const s = mirror ? len - face.pipe : face.pipe; e.box(w, s - 0.07, s + 0.07, 0, top + 0.2, 0.3, 0.44, METAL); }
  });

  // Невысокая вальмовая крыша: фальцевая кровля, швы идут по скату
  const roof = parts.roof, d = [5, 4, 3, 2, 1].find((k) => sameShape(ring, offsetRing(ring, -k)));
  if (d && base < 5) { const t = offsetRing(ring, -d), y = end + d * 0.33; ring.forEach((q, i) => { const j = (i + 1) % ring.length; roof.wall(q, ring[j], end + 0.05, t[i], t[j], y, col.roof, [0, Math.hypot(ring[j][0] - q[0], ring[j][1] - q[1]) / 0.6]); }); roof.flat(t, [], y, col.roof); }
  else roof.flat(ring, [], end + 0.05, col.roof);
  return end;
}

/** Терраса и два марша во дворе-курдонёре: спускаются от портиков к середине. */
function buildStairs(e: Edge, p: Passport, ground: Ground) {
  const { landing, run, from, to } = p.stairs!, H = p.plinth, c = new THREE.Color(p.colors.plinth), tread = new THREE.Color('#aaa196'), m = parts.granite, w = parts.wall, LOW = -4;
  const at = (s: number, o: number) => { const q = e.pt(s, 0, o); return ground(q[0], q[2]); }, feet: number[] = [];
  for (const right of [false, true]) {
    const S = (s: number) => (right ? e.len - s : s), box = (s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, k: THREE.Color) => block(e, k === tread ? w : m, Math.min(S(s0), S(s1)), Math.max(S(s0), S(s1)), y0, y1, o0, o1, k);
    const foot = Math.min(H - 0.5, at(S(landing + run), (from + to) / 2)), N = Math.max(3, Math.round((H - foot) / 0.16)); feet.push(foot);
    box(0, landing, LOW, H - 0.08, 0.1, to, c); box(0, landing, H - 0.08, H, 0.1, to + 0.05, tread);
    for (let i = 0; i < N; i++) box(landing + (i * run) / N, landing + ((i + 1) * run) / N, LOW, foot + ((H - foot) * (N - 1 - i)) / N + 0.02, from, to - 0.25, tread);
    const end = landing + run;
    for (const o of [to, from]) { // наклонная стенка марша и перила
      for (const [k, dir] of [[o, 1], [o - 0.25, -1]]) quad(m, [e.pt(S(landing), LOW, k), e.pt(S(end), LOW, k), e.pt(S(end), foot + 0.45, k), e.pt(S(landing), H + 0.2, k)], [e.n[0] * dir, 0, e.n[1] * dir], c, [[0, LOW / 3], [run / 3, LOW / 3], [run / 3, (foot + 0.45) / 3], [0, (H + 0.2) / 3]]);
      quad(m, [e.pt(S(landing), H + 0.2, o - 0.25), e.pt(S(end), foot + 0.45, o - 0.25), e.pt(S(end), foot + 0.45, o), e.pt(S(landing), H + 0.2, o)], [0, 1, 0], c, [[0, 0], [2, 0], [2, 0.1], [0, 0.1]]);
      const y = (s: number) => (s < landing ? H + 0.2 : H + 0.2 - ((s - landing) / run) * (H - foot - 0.25)), q = o - 0.12, first = o === to ? 0.1 : landing;
      for (const h of [0.45, 0.85]) { if (first < landing) bar(w, e.pt(S(first), H + 0.2 + h, q), e.pt(S(landing), H + 0.2 + h, q), 0.03, METAL); bar(w, e.pt(S(landing), H + 0.2 + h, q), e.pt(S(end), foot + 0.45 + h, q), 0.03, METAL); }
      for (let s = first; s <= end + 0.01; s += (end - first) / 7) bar(w, e.pt(S(s), y(s) - 0.2, q), e.pt(S(s), y(s) + 0.85, q), 0.03, METAL);
    }
    box(end, end + 0.6, LOW, foot + 1.45, to - 0.55, to + 0.05, c); box(end - 0.06, end + 0.66, foot + 1.45, foot + 1.57, to - 0.61, to + 0.11, tread);
  }
  const a = landing + run + 0.6, b = e.len - a;
  const y = (s: number) => feet[0] + ((feet[1] - feet[0]) * (s - a)) / (b - a), o = to - 0.25; // feet[0] — марш у начала стены
  for (const h of [0.15, 1.05]) bar(w, e.pt(a, y(a) + h, o), e.pt(b, y(b) + h, o), 0.03, METAL);
  for (let s = a; s <= b; s += 0.45) bar(w, e.pt(s, y(s) - 0.3, o), e.pt(s, y(s) + 1.05, o), 0.02, METAL);
}

/** ground — высота земли относительно пола здания: цоколь и лестницы доходят до неё. */
export function buildPassport(outer: V2[], p: Passport, seed: number, ground: Ground) {
  // Контур OSM с выступами из паспорта
  const pts: { p: V2; face: Face; mirror: boolean }[] = [], side = p.faces.side;
  outer.forEach((a, i) => {
    const e = new Edge(a, outer[(i + 1) % outer.length]), list = p.edges[i] ?? [{ part: 1, face: 'side' }]; let s = 0;
    for (const { part, face, out = 0, mirror = false } of list) {
      const s1 = s + part * e.len, at = (x: number, o: number): V2 => { const q = e.pt(x, 0, o); return [q[0], q[2]]; };
      if (out && s > 0) pts.push({ p: at(s, 0), face: side, mirror: false }); // уступ в начале выступа
      pts.push({ p: at(s, out), face: p.faces[face], mirror });
      if (out) pts.push({ p: at(s1, out), face: side, mirror: false }); // уступ в конце
      s = s1;
    }
  });
  // Выступ у самого угла удлиняет соседнюю стену: исходная вершина угла становится лишней
  const clean = pts.filter((q, i) => { const n = pts[(i + 1) % pts.length], b = pts[(i + pts.length - 1) % pts.length], u = Math.hypot(n.p[0] - q.p[0], n.p[1] - q.p[1]), v = Math.hypot(q.p[0] - b.p[0], q.p[1] - b.p[1]); if (u < 1e-3) return false; const cr = Math.abs((q.p[0] - b.p[0]) * (n.p[1] - q.p[1]) - (q.p[1] - b.p[1]) * (n.p[0] - q.p[0])) / (u * v || 1); return cr > 0.02 || v < 1e-3; });
  const sides = clean.map((q, i): Side => ({ a: q.p, b: clean[(i + 1) % clean.length].p, face: q.face, mirror: q.mirror })), ring = clean.map((q) => q.p);
  const plinth = new THREE.Color(p.colors.plinth), o = offsetRing(ring, 0.12);
  ring.forEach((_, i) => {
    const j = (i + 1) % ring.length, len = Math.hypot(ring[j][0] - ring[i][0], ring[j][1] - ring[i][1]), low = Math.min(ground(...o[i]), ground(...o[j])) - 0.6;
    parts.granite.wall(o[i], o[j], low, o[i], o[j], p.plinth - 0.1, plinth, [0, len / 3], [low / 3, p.plinth / 3]); parts.granite.wall(o[i], o[j], p.plinth - 0.1, ring[i], ring[j], p.plinth, plinth);
    if (len > 1) { const e = new Edge(o[i], o[j]), y = Math.max(ground(...o[i]), ground(...o[j])); shade(e, 0, e.len, y - 0.3, y + 0.9, 0.03, 0.5, 'bottom'); }
  });
  const top = buildSides(sides, p, p.plinth, p.floor, seed), edge = (i: number) => new Edge(outer[i], outer[(i + 1) % outer.length]);
  if (p.stairs) buildStairs(edge(p.stairs.edge), p, ground);
  if (p.tower) {
    const t = p.tower, e = edge(t.edge), h = t.size / 2, at = (s: number, q: number): V2 => { const v = e.pt(t.s + s, 0, t.o + q); return [v[0], v[2]]; };
    const r = [at(-h, h), at(h, h), at(h, -h), at(-h, -h)], y = buildSides(r.map((a, i) => ({ a, b: r[(i + 1) % 4], face: t.face, mirror: false })), p, top, t.height, seed + 1);
    const m = e.pt(t.s, y, t.o); bar(parts.wall, m, [m[0], y + t.antenna, m[2]], 0.06, METAL);
  }
}
