import * as THREE from 'three';
import { Edge, lite, quad } from './facade';
import { FAR_ONLY } from './tiles';
import { Mesher, offsetRing, sameShape } from './geom';
import { bar, block, buildTemple, pinnacle, templeOutline, templeWalls, type Temple } from './ornament';
import { buildRotunda, rotundaOutline, rotundaWalls, type Rotunda } from './rotunda';
import { awning, buildColonnade, buildPorch, corner, portico, relief, type Colonnade, type Porch } from './ensemble';
import { build, far, finish, glyph, near, pane, parts, shade } from './passportLook';
import type { Plant, TreeKind } from './street';
import { pbr } from './textures';
import type { V2 } from './types';

// Паспорт здания: описание фасадов, снятое с фотографий. Контур берётся из OSM, всё остальное — отсюда.
type Win = [w: number, h: number, sill: number, panes?: number];
interface Row { wall: string; win: Win; joints?: boolean | number; panel?: boolean; balcony?: number; /** окон в ячейке и расстояние между их осями */ n?: number; gap?: number;
  /** арочный верх окна */ arch?: boolean; /** полочка над окном */ hood?: boolean; /** фронтон, балкон — в ячейках [шаг, остаток] */ pediment?: V2; balconyAt?: V2; iron?: boolean; cells?: (null | 'open' | 'blank' | Win)[];
  /** ячейки с балконом, с аркой; лепнина по бокам окна; козырьки над витринами */ balconies?: number[]; arches?: number[]; relief?: { kind: 'medal' | 'niche' | 'crest'; at: number[] }; awning?: { color: string; at: number[] } }
interface Face {
  rows: Row[]; /** высоты рядов снизу вверх, если у этой стены этажей больше, чем у соседних; в сумме — как у них */ tiers?: number[]; /** кондиционеры: [ячейка, этаж] */ ac?: V2[]; bays?: number; pitch?: number; /** ширина ячеек, 0 — остаток */ split?: number[]; parapet?: number; /** пояс над этажом с этим номером */ belt?: number | number[]; pipe?: number; pipes?: number;
  pilasters?: { width: number; out: number; rows: number; from?: number; color?: string; step?: number }; loggia?: { from: number; to: number; depth: number; columns: number; width: number; /** портик с круглыми колоннами и фронтоном */ round?: boolean };
}
interface Tower { edge: number; s: number; o: number; size: number | V2; height: number; antenna: number; face: Face }
interface Section { part: number; face: string; out?: number; mirror?: boolean }
export interface Passport {
  id: number; name: string; plinth: number; floor: number; cornice: number; colors: Record<string, string>; faces: Record<string, Face>; edges: Record<string, Section[]>;
  /** подъём крыши на метр ширины; карниз без зубцов */ roofRise?: number; /** прибавка к высоте первого этажа */ first?: number; plainEaves?: boolean;
  chimneys?: [edge: number, s: number, o: number][];
  turrets?: { edge: number; s: number; o: number; r: number; height: number; /** квадратная, с шатром вместо луковицы */ spire?: boolean }[];
  /** слуховые окна на скате; фронтоны-щипцы над карнизом */ dormers?: [edge: number, s: number][]; gables?: { edge: number; s: number; width: number; height: number; out: number }[];
  /** столбы ограды с вазонами */ pillars?: [edge: number, s: number, o: number][];
  /** откос с гранитной подпорной стенкой: wall — у тротуара, crest — верх склона, back — где он сходит на нет */
  berms?: { edge: number; s: V2; wall: number; crest: number; back: number; h: V2 }[];
  plants?: { kind: TreeKind; edge: number; at: V2[] }[];
  /** здание-храм с колоннадами; части OSM, которые этот паспорт заменяет */ temple?: Temple; rotunda?: Rotunda; covers?: number[];
  /** балюстрада по краю крыши и каменные шпили на ней */ rail?: number[]; pinnacles?: [edge: number, s: number][];
  /** буквы на крыше вдоль нескольких стен подряд */ letters?: { text: string; edges: number[]; size: number }[];
  /** угол с башенкой в конце стены: size — сторона, from — этаж, с которого угол открыт колоннами */ corners?: { edge: number; size: number; from?: number; /** открытое крыльцо с арками под углом */ porch?: Porch }[]; colonnades?: Colonnade[]; /** ступени к двери */ steps?: { edge: number; s: number; width: number; /** вылет */ reach: number }[];
  stairs?: { edge: number; landing: number; run: number; from: number; to: number };
  tower?: Tower | Tower[];
}
const entries = Object.values(import.meta.glob<Passport>('./passports/*.json', { eager: true, import: 'default' }));
export const passports = new Map(entries.map((p) => [p.id, p]));
/** Части зданий OSM, уже учтённые в чужом паспорте. */
export const covered = new Set(entries.flatMap((p) => p.covers ?? []));

type P3 = [number, number, number];
type Ground = (x: number, z: number) => number;
export const passportMeshers = [near, far].flatMap((p) => Object.values(p));
export { near as passportNear, far as passportFar };
export const finishPassports = (scene: THREE.Scene) => finish(scene, pbr('plaster', 1, false));
/** Концы стен главного фасада: по ним выбирается уровень пола. */
export const passportFront = (outer: V2[], p: Passport) => Object.keys(p.edges).flatMap((i) => [outer[+i], outer[(+i + 1) % outer.length]]);
/** Контур, в который упирается машина, если он шире стен. */
export const passportOutline = (outer: V2[], p: Passport, ground: Ground) => (p.temple ? templeOutline(outer, p.plinth, ground) : p.rotunda ? rotundaOutline(p.rotunda) : []);
/** Колоннады рядом с домом: отдельные замкнутые контуры. */
export const passportColonnades = (p: Passport) => (p.colonnades ?? []).map((c) => c.ring);
/** Деревья у дома, отмеченные в паспорте. */
export const passportPlants = (outer: V2[], p: Passport): Plant[] => (p.plants ?? []).flatMap(({ kind, edge, at }) => { const e = new Edge(outer[edge], outer[(edge + 1) % outer.length]); return at.map(([s, o]): Plant => { const q = e.pt(s, 0, o); return { p: [q[0], q[2]], kind, room: o }; }); });
const METAL = new THREE.Color('#8d9194'), REVEAL = 0.2;

function balustrade(e: Edge, m: Mesher, s0: number, s1: number, y: number, o: number, c: THREE.Color, step = 0.26) {
  if (s1 - s0 < 0.3) return;
  if (lite.on) { block(e, m, s0, s1, y, y + 0.92, o - 0.2, o, c); return; }
  block(e, m, s0, s1, y, y + 0.12, o - 0.2, o, c); block(e, m, s0, s1, y + 0.78, y + 0.92, o - 0.2, o, c);
  const n = Math.max(1, Math.round((s1 - s0) / step));
  for (let i = 0; i < n; i++) { const s = s0 + ((i + 0.5) * (s1 - s0)) / n; block(e, m, s - 0.05, s + 0.05, y + 0.12, y + 0.78, o - 0.15, o - 0.05, c); }
}

interface Side { a: V2; b: V2; face: Face; mirror: boolean }

function buildSides(sides: Side[], p: Passport, base: number, floorH: number, seed: number, first = 0) {
  const col = Object.fromEntries(Object.entries(p.colors).map(([k, v]) => [k, new THREE.Color(v)])), ring = sides.map((s) => s.a);
  const top = base + Math.max(...sides.map((s) => (s.face.tiers ? 0 : s.face.rows.length))) * floorH + first, end = top + p.cornice, w = parts.wall;
  const level = (face: Face) => (f: number) => base + (face.tiers ? face.tiers.slice(0, f).reduce((s, h) => s + h, 0) : f * floorH + (f > 0 ? first : 0)); // низ этажа f
  const profile = (pts: V2[], c: THREE.Color) => {
    const o = pts.map(([d]) => (d ? offsetRing(ring, d) : ring));
    for (let k = 1; k < pts.length; k++) ring.forEach((_, i) => { const j = (i + 1) % ring.length; w.wall(o[k - 1][i], o[k - 1][j], pts[k - 1][1], o[k][i], o[k][j], pts[k][1], c); });
  };
  profile([[0, top], [0.12, top + 0.02], [0.12, top + 0.3], [0.75, top + 0.42], [0.75, end - 0.12], [0.85, end - 0.08], [0.85, end], [0, end + 0.05]], col.trim);

  sides.forEach(({ a, b, face, mirror }, si) => {
    const Y = level(face), e = new Edge(a, b), len = e.len, concave = (q: V2, dir: number) => { const n = sides[(si + dir + sides.length) % sides.length], o = new Edge(n.a, n.b), z = o.pt(dir > 0 ? o.len : 0, 0, 0); return o.len > 1 && (z[0] - q[0]) * e.n[0] + (z[2] - q[1]) * e.n[1] > 0.5; };
    if (len > 1 && !face.loggia?.round && !face.rows.at(-1)!.cells?.every((x) => x === 'open')) { // мягкие тени: под карнизом, над цоколем, во внутренних углах
      shade(e, 0, len, top - 1.5, top + 0.1, 0.03, 0.62); shade(e, 0, len, top - 4, top, 0.035, 0.3, 'top', true); shade(e, 0, len, base, base + 1.1, 0.03, 0.4, 'bottom');
      if (!face.loggia) { if (concave(a, -1)) shade(e, 0, 2.4, base, top, 0.04, 0.5, 'start'); if (concave(b, 1)) shade(e, len - 2.4, len, base, top, 0.04, 0.5, 'end'); }
    }
    if (!p.plainEaves) for (let s = 0.45; s < len - 0.2 && !lite.on; s += 0.95) e.box(w, s, s + 0.38, top + 0.16, top + 0.4, 0.1, 0.62, col.trim); // модульоны карниза
    if (len < 1) { e.front(w, 0, len, base, Y(1), 0, col[face.rows[0].wall]); e.front(w, 0, len, Y(1), top, 0, col.light); return; }
    // Ячейки вдоль стены
    let widths: number[];
    if (face.split) { const rest = len - face.split.reduce((x, y) => x + y, 0); widths = face.split.map((x) => x || rest); }
    else { const n = face.bays ?? Math.max(1, Math.round(len / (face.pitch ?? 3.3))); widths = Array(n).fill(len / n); }
    const order = widths.map((_, i) => i); if (mirror) order.reverse();
    const cells: { s0: number; s1: number; i: number }[] = []; let at = 0; for (const i of order) { cells.push({ s0: at, s1: at + widths[i], i }); at += widths[i]; }

    face.rows.forEach((row, f) => {
      const y0 = Y(f), y1 = Y(f + 1), c = col[row.wall], lg = face.loggia, back = lg && f >= lg.from && f <= lg.to ? -lg.depth : 0;
      const runs = new Map<string, V2 & { h?: V2 }>(), flush = ([q0, q1]: V2, [h0, h1]: V2) => e.front(w, q0, q1, h0, h1, back, c);
      const wall = (s0: number, s1: number, h0: number, h1: number) => {
        if (lite.on) { // издалека соседние куски одной высоты — одна полоса на всю стену
          const key = `${h0.toFixed(2)} ${h1.toFixed(2)}`, last = runs.get(key); if (last && Math.abs(last[1] - s0) < 0.01) { last[1] = s1; return; }
          if (last) flush(last, last.h!); runs.set(key, Object.assign([s0, s1] as V2, { h: [h0, h1] as V2 })); return;
        }
        e.front(w, s0, s1, h0, h1, back, c); if (!row.joints) return;
        const H = floorH / 6, dark = c.clone().multiplyScalar(row.joints === true ? 0.6 : row.joints), o = back + 0.015;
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
          const x0 = mid + (k - (n - 1) / 2) * (row.gap ?? 0) - ww / 2, x1 = x0 + ww, g = back - (lite.on ? 0.02 : REVEAL); wall(from, x0, w0, w1); from = x1;
          e.side(w, x0, w0, w1, g, back, 1, c); e.side(w, x1, w0, w1, g, back, -1, c); e.cap(w, x0, x1, w0, g, back, 1, c); e.cap(w, x0, x1, w1, g, back, -1, c);
          pane(e, x0, x1, w0, w1, g + 0.02, seed + si * 71.3 + i * 13.7 + f * 5.9 + k * 2.1);
          shade(e, x0, x1, w1 - 0.45, w1, g + 0.08, 0.7); if (sill > 0.3) shade(e, x0 - 0.15, x1 + 0.15, w0 - 1.1, w0 - 0.1, back + 0.045, 0.5, 'top', true);
          const fr = (q0: number, q1: number, h0: number, h1: number) => e.box(w, q0, q1, h0, h1, g, g + 0.07, col.frame, false), t = 0.07;
          fr(x0, x0 + t, w0, w1); fr(x1 - t, x1, w0, w1); fr(x0, x1, w0, w0 + t); fr(x0, x1, w1 - t, w1);
          if (ww > 1) { for (let q = 1; q < panes; q++) { const s = x0 + (ww * q) / panes; fr(s - 0.045, s + 0.045, w0, w1); } fr(x0, x1, w0 + wh * 0.66, w0 + wh * 0.66 + 0.07); }
          if (sill > 0.3) e.box(w, x0 - 0.12, x1 + 0.12, w0 - 0.1, w0, back, back + 0.12, col.trim);
          if (row.arch || row.arches?.includes(i)) { // углы над аркой и обрамление
            const r = ww / 2, N = lite.on ? 4 : 8, cy = w1 - r, P = (t: number, k: number, o: number) => e.pt(x0 + r - Math.cos(t) * k, cy + Math.sin(t) * k, back + o), nn: P3 = [e.n[0], 0, e.n[1]], u4: V2[] = [[0, 0], [0.1, 0], [0.1, 0.1], [0, 0.1]];
            for (let q = 0; q < N; q++) {
              const t0 = (q / N) * Math.PI, t1 = ((q + 1) / N) * Math.PI, X = (t: number) => x0 + r - Math.cos(t) * r;
              quad(w, [P(t0, r, 0.005), P(t1, r, 0.005), e.pt(X(t1), w1 + 0.01, back + 0.005), e.pt(X(t0), w1 + 0.01, back + 0.005)], nn, c, u4);
              quad(w, [P(t0, r, 0.09), P(t1, r, 0.09), P(t1, r + 0.2, 0.09), P(t0, r + 0.2, 0.09)], nn, col.trim, u4);
              const mid = (t0 + t1) / 2, up: P3 = [-e.u[0] * Math.cos(mid), Math.sin(mid), -e.u[1] * Math.cos(mid)]; quad(w, [P(t0, r + 0.2, 0), P(t1, r + 0.2, 0), P(t1, r + 0.2, 0.09), P(t0, r + 0.2, 0.09)], up, col.trim, u4);
            }
            for (const [q0, q1] of [[x0 - 0.2, x0], [x1, x1 + 0.2]]) e.box(w, q0, q1, w0 - 0.05, cy, back, back + 0.09, col.trim);
          }
          if (row.hood) { e.box(w, x0 - 0.16, x0, w0, w1 + 0.14, back, back + 0.06, col.trim, false); e.box(w, x1, x1 + 0.16, w0, w1 + 0.14, back, back + 0.06, col.trim, false); e.box(w, x0 - 0.16, x1 + 0.16, w1, w1 + 0.42, back, back + 0.06, col.trim); e.box(w, x0 - 0.36, x1 + 0.36, w1 + 0.42, w1 + 0.56, back, back + 0.24, col.trim); shade(e, x0 - 0.3, x1 + 0.3, w1 + 0.02, w1 + 0.42, back + 0.07, 0.5); }
          if (row.panel) { const [q0, q1, h0, h1] = [x0 - 0.1, x1 + 0.1, w0 - 0.68, w0 - 0.2]; e.box(w, q0, q1, h0, h0 + 0.07, back, back + 0.06, col.trim); e.box(w, q0, q0 + 0.07, h0, h1, back, back + 0.05, col.trim); e.box(w, q1 - 0.07, q1, h0, h1, back, back + 0.05, col.trim); }
        }
        wall(from, s1, w0, w1);
        if (face.ac?.some(([u, v]) => u === i && v === f)) { block(e, w, s0 + 0.55, s0 + 1.35, y0 + 0.05, y0 + 0.62, 0.3, 0.6, new THREE.Color('#d8d8d4')); e.front(w, s0 + 0.62, s0 + 1.08, y0 + 0.11, y0 + 0.56, 0.61, new THREE.Color('#55595c')); }
        if (row.relief?.at.includes(i)) { if (row.relief.kind === 'crest') relief(e, 'crest', mid, y0 + 0.15, back, col.trim); else for (const k of [-1, 1]) relief(e, row.relief.kind, mid + k * (ww / 2 + 0.78), (w0 + w1) / 2 + (row.relief.kind === 'medal' ? 0.25 : 0), back, col.trim); }
        if (row.awning?.at.includes(i)) awning(e, mid - ww / 2 - 0.15, mid + ww / 2 + 0.15, w1 + 0.25, back, new THREE.Color(row.awning.color));
        const hit = (v?: V2) => !!v && i % v[0] === v[1];
        if (hit(row.pediment)) { // портал с фронтоном: полуколонны по бокам окна, антаблемент и треугольник
          const a0 = mid - ww / 2 - 0.62, a1 = mid + ww / 2 + 0.62, t = w1 + 0.12;
          for (const s of [a0, a1 - 0.42]) { block(e, w, s, s + 0.42, y0 + 0.1, t, 0, 0.22, col.trim); e.box(w, s - 0.05, s + 0.47, t - 0.2, t, 0, 0.28, col.trim); }
          e.box(w, a0 - 0.12, a1 + 0.12, t, t + 0.3, 0, 0.32, col.trim); const n3: P3 = [e.n[0], 0, e.n[1]], A = e.pt(a0 - 0.22, t + 0.3, 0.42), B = e.pt(a1 + 0.22, t + 0.3, 0.42), T = e.pt(mid, t + 1.05, 0.42), T0 = e.pt(mid, t + 1.05, 0), A0 = e.pt(a0 - 0.22, t + 0.3, 0), B0 = e.pt(a1 + 0.22, t + 0.3, 0), z: V2[] = [[0, 0], [1, 0], [1, 0.3], [0, 0.3]];
          quad(w, [A, B, T, T], n3, col.trim, z); for (const [p0, p1, d0, d1, k] of [[A, T, T0, A0, -1], [T, B, B0, T0, 1]] as [P3, P3, P3, P3, number][]) quad(w, [p0, p1, d0, d1], [e.u[0] * k * 0.35, 0.94, e.u[1] * k * 0.35], col.trim, z);
          quad(w, [A, B, B0, A0], [0, -1, 0], col.trim, z); shade(e, mid - ww * 0.4, mid + ww * 0.4, t + 0.42, t + 0.8, 0.43, 0.35, 'bottom'); shade(e, a0 - 0.2, a1 + 0.2, t - 0.7, t, 0.24, 0.45); balustrade(e, w, a0 + 0.42, a1 - 0.42, y0 + 0.02, 0.3, col.trim);
        }
        const has = row.balcony && (row.balconies ? row.balconies.includes(i) : hit(row.balconyAt ?? [1, 0]));
        if (row.iron && row.balcony && has) { // плита с кованой решёткой
          const b0 = mid - row.balcony / 2, b1 = mid + row.balcony / 2, y = y0 + 0.1, ir = col.iron ?? new THREE.Color('#3b3f42'); block(e, w, b0, b1, y - 0.16, y, 0, 0.95, col.trim); shade(e, b0, b1, y - 1.7, y - 0.16, 0.05, 0.55);
          for (const h of [0.12, 0.98]) for (const [p0, p1] of [[[b0, 0], [b0, 0.9]], [[b0, 0.9], [b1, 0.9]], [[b1, 0.9], [b1, 0]]]) bar(w, e.pt(p0[0], y + h, p0[1]), e.pt(p1[0], y + h, p1[1]), 0.022, ir);
          for (let s = b0; s <= b1 + 0.01; s += 0.14) bar(w, e.pt(s, y + 0.1, 0.9), e.pt(s, y + 0.98, 0.9), 0.009, ir); for (const s of [b0, b1]) for (let o = 0.15; o < 0.9; o += 0.15) bar(w, e.pt(s, y + 0.1, o), e.pt(s, y + 0.98, o), 0.009, ir);
        } else if (row.balcony && !row.iron && (!row.balconies || has)) {
          shade(e, mid - row.balcony / 2, mid + row.balcony / 2, y0 - 1.8, y0 - 0.1, 0.05, 0.6);
          const b0 = mid - row.balcony / 2, b1 = mid + row.balcony / 2, y = y0 + 0.1;
          block(e, w, b0, b1, y - 0.22, y, 0, 1.05, col.trim); balustrade(e, w, b0 + 0.2, b1 - 0.2, y, 1, col.trim);
          for (const s of [b0, b1 - 0.25]) { block(e, w, s, s + 0.25, y, y + 0.98, 0.75, 1.02, col.trim); block(e, w, s, s + 0.06, y + 0.8, y + 0.92, 0, 0.75, col.trim); e.box(w, s + 0.05, s + 0.3, y - 0.95, y - 0.22, 0, 0.45, col.trim); e.box(w, s + 0.05, s + 0.3, y - 0.5, y - 0.22, 0.45, 0.85, col.trim); }
        }
      }
      for (const r of runs.values()) flush(r, r.h!);
    });

    const lg = face.loggia;
    if (lg?.round) portico(e, Y(lg.from), Y(lg.to + 1), end, lg.depth, lg.columns, col.light, col.trim, col.roof, (s0, s1, y, o) => balustrade(e, w, s0, s1, y, o, col.trim));
    else if (lg) { // двухэтажный портик на углу крыла
      const y0 = Y(lg.from), y1 = Y(lg.to + 1), D = lg.depth, step = (len - lg.width) / (lg.columns - 1);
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
    if (pl) for (let i = 0; i <= cells.length; i += pl.step ?? 1) { const from = Y(pl.from ?? 0), s = i < cells.length ? cells[i].s0 : len, q0 = Math.max(0, s - pl.width / 2), q1 = Math.min(len, s + pl.width / 2), y1 = Y(pl.rows); e.box(w, q0, q1, from, y1, 0, pl.out, col[pl.color ?? 'dark']); if (pl.from) e.box(w, q0 - 0.06, q1 + 0.06, from, from + 0.4, 0, pl.out + 0.07, col.trim); e.box(w, q0 - 0.06, q1 + 0.06, y1 - 0.25, y1, 0, pl.out + 0.07, col.trim); }
    if (face.rows.length > 1) e.box(w, -0.1, len + 0.1, Y(1) - 0.12, Y(1) + 0.12, 0, 0.1, col.trim);
    for (const bl of face.belt === undefined ? [] : [face.belt].flat()) { const y = Y(bl); e.box(w, -0.3, len + 0.3, y, y + 0.3, 0, 0.3, col.trim); e.box(w, -0.5, len + 0.5, y + 0.3, y + 0.5, 0, 0.5, col.trim); if (!face.loggia) shade(e, 0, len, y - 1.1, y, 0.04, 0.55); shade(e, 0, len, y + 0.5, y + 1.3, 0.04, 0.3, 'bottom'); }
    if (face.parapet) { block(e, w, 0.1, len - 0.1, end, end + face.parapet, -0.6, -0.1, col.dark); block(e, w, 0, len, end + face.parapet, end + face.parapet + 0.1, -0.7, 0, col.trim); }
    if (face.pipes) for (let k = 0; k <= cells.length; k += face.pipes) { const s = Math.min(len - 0.25, Math.max(0.25, k < cells.length ? cells[k].s0 : len)); e.box(w, s - 0.06, s + 0.06, 0, top + 0.2, 0.32, 0.45, col.pipe ?? METAL); }
    if (face.pipe !== undefined) { const s = mirror ? len - face.pipe : face.pipe; e.box(w, s - 0.055, s + 0.055, 0, top + 0.2, 0.3, 0.42, col.pipe ?? METAL); }
  });

  // Невысокая вальмовая крыша: фальцевая кровля, швы идут по скату
  if (p.temple || p.rotunda) return end;
  const roof = parts.roof, d = [5, 4, 3, 2, 1].find((k) => sameShape(ring, offsetRing(ring, -k)));
  if (d && base < 5) { const t = offsetRing(ring, -d), y = end + d * (p.roofRise ?? 0.33); ring.forEach((q, i) => { const j = (i + 1) % ring.length; roof.wall(q, ring[j], end + 0.05, t[i], t[j], y, col.roof, [0, Math.hypot(ring[j][0] - q[0], ring[j][1] - q[1]) / 0.6]); }); roof.flat(t, [], y, col.roof); }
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

/** Подробный дом и он же издалека; ground — высота земли относительно пола здания: цоколь и лестницы доходят до неё. */
export const buildPassport = (outer: V2[], p: Passport, seed: number, ground: Ground) => { for (const simple of FAR_ONLY ? [true] : [false, true]) build(simple, () => construct(outer, p, seed, ground)); };
function construct(outer: V2[], p: Passport, seed: number, ground: Ground) {
  // Контур OSM с выступами из паспорта
  const pts: { p: V2; face: Face; mirror: boolean; keep?: boolean }[] = [], side = p.faces.side;
  if (p.temple) buildTemple(outer, p.temple, p.plinth, p.colors, ground);
  if (p.rotunda) buildRotunda(p.rotunda, p.plinth, p.colors, ground);
  const round = p.rotunda && rotundaWalls(p.rotunda), line = round ? round.pts : p.temple ? templeWalls(outer, p.temple) : outer;
  line.forEach((a, i) => {
    const e = new Edge(a, line[(i + 1) % line.length]), list: Section[] = round ? [{ part: 1, face: round.faces[i] }] : p.edges[i] ?? [{ part: 1, face: 'side' }]; let s = 0;
    for (const { part, face, out = 0, mirror = false } of list) {
      const s1 = s + part * e.len, at = (x: number, o: number): V2 => { const q = e.pt(x, 0, o); return [q[0], q[2]]; };
      if (out && s > 0) pts.push({ p: at(s, 0), face: side, mirror: false }); // уступ в начале выступа
      pts.push({ p: at(s, out), face: p.faces[face], mirror, keep: s > 0 && !out });
      if (out) pts.push({ p: at(s1, out), face: side, mirror: false }); // уступ в конце
      s = s1;
    }
  });
  // Выступ у самого угла удлиняет соседнюю стену: исходная вершина угла становится лишней
  const clean = pts.filter((q, i) => { const n = pts[(i + 1) % pts.length], b = pts[(i + pts.length - 1) % pts.length], u = Math.hypot(n.p[0] - q.p[0], n.p[1] - q.p[1]), v = Math.hypot(q.p[0] - b.p[0], q.p[1] - b.p[1]); if (u < 1e-3) return false; if (q.keep) return true; const cr = Math.abs((q.p[0] - b.p[0]) * (n.p[1] - q.p[1]) - (q.p[1] - b.p[1]) * (n.p[0] - q.p[0])) / (u * v || 1); return cr > 0.02 || v < 1e-3; });
  const sides = clean.map((q, i): Side => ({ a: q.p, b: clean[(i + 1) % clean.length].p, face: q.face, mirror: q.mirror })), ring = clean.map((q) => q.p);
  const plinth = new THREE.Color(p.colors.plinth), o = offsetRing(ring, 0.12);
  ring.forEach((_, i) => {
    const j = (i + 1) % ring.length, len = Math.hypot(ring[j][0] - ring[i][0], ring[j][1] - ring[i][1]), low = Math.min(ground(...o[i]), ground(...o[j])) - 0.6;
    parts.granite.wall(o[i], o[j], low, o[i], o[j], p.plinth - 0.1, plinth, [0, len / 3], [low / 3, p.plinth / 3]); parts.granite.wall(o[i], o[j], p.plinth - 0.1, ring[i], ring[j], p.plinth, plinth);
    if (len > 1) { const e = new Edge(o[i], o[j]), y = Math.max(ground(...o[i]), ground(...o[j])); shade(e, 0, e.len, y - 0.3, y + 0.9, 0.03, 0.5, 'bottom'); }
  });
  const top = buildSides(sides, p, p.plinth, p.floor, seed, p.first), edge = (i: number) => new Edge(outer[i], outer[(i + 1) % outer.length]);
  const K = (k: string) => new THREE.Color(p.colors[k]), rail = (e: Edge, s0: number, s1: number, y: number, o: number) => balustrade(e, parts.wall, s0, s1, y, o, K('trim'));
  for (const c of p.corners ?? []) { const f = (k: number) => p.plinth + k * p.floor + (k > 0 ? p.first ?? 0 : 0); corner(edge(c.edge), c.size, c.from === undefined ? null : [f(c.from), top - p.cornice], top, K('light'), K('trim'), new THREE.Color('#8a3b2c'), rail, seed + c.edge); if (c.porch) buildPorch(edge(c.edge), c.size, c.porch, p.plinth, f(1), ground, K('light'), K('trim'), new THREE.Color('#6f6d69'), K('frame')); }
  for (const c of p.colonnades ?? []) buildColonnade(c, ground, K('light'), K('trim'), rail);
  for (const { edge: i, s, width, reach } of p.steps ?? []) { // расширяющиеся книзу ступени
    const e = edge(i), q = e.pt(s, 0, 1.5), low = ground(q[0], q[2]), n = Math.max(1, Math.round((p.plinth - low) / 0.16)), c = K('plinth').multiplyScalar(0.9);
    for (let k = 0; k < n; k++) block(e, parts.granite, s - width / 2 - k * 0.12, s + width / 2 + k * 0.12, low - 0.6, p.plinth - (k * (p.plinth - low)) / n, 0, 0.4 + ((reach - 0.4) * (k + 1)) / n, c);
  }
  if (p.stairs) buildStairs(edge(p.stairs.edge), p, ground);
  for (const [i, s, o] of p.chimneys ?? []) { const e = edge(i), c = new THREE.Color(p.colors.chimney ?? '#b7a894'); block(e, parts.wall, s - 0.9, s + 0.9, top - 0.5, top + 3, o - 0.45, o + 0.45, c); block(e, parts.wall, s - 1, s + 1, top + 3, top + 3.2, o - 0.55, o + 0.55, plinth); }
  for (const t of p.turrets ?? []) { // круглая башенка с луковичной главкой
    const e = edge(t.edge), N = t.spire ? 4 : 14, prof: [r: number, y: number, k: string][] = t.spire ? [[t.r, 0, 'light'], [t.r, t.height - 0.3, 'light'], [t.r + 0.15, t.height - 0.25, 'trim'], [t.r + 0.15, t.height, 'trim'], [t.r * 0.5, t.height + t.r * 1.2, 'roof'], [0.04, t.height + t.r * 3.4, 'roof']] : [[t.r, 0, 'light'], [t.r, t.height - 0.5, 'light'], [t.r + 0.25, t.height - 0.4, 'trim'], [t.r + 0.25, t.height, 'trim'], [t.r * 0.95, t.height + 0.1, 'roof'], [t.r * 1.12, t.height + t.r * 0.55, 'roof'], [t.r * 0.98, t.height + t.r * 1.05, 'roof'], [t.r * 0.55, t.height + t.r * 1.55, 'roof'], [t.r * 0.16, t.height + t.r * 2, 'roof'], [0.05, t.height + t.r * 2.9, 'roof']];
    for (let k = 1; k < prof.length; k++) for (let j = 0; j < N; j++) { const q = (r: number, a: number): V2 => { const v = e.pt(t.s + Math.cos(((a + (t.spire ? 0.5 : 0)) / N) * 6.2832) * r, 0, t.o + Math.sin(((a + (t.spire ? 0.5 : 0)) / N) * 6.2832) * r); return [v[0], v[2]]; }, [r0, y0] = prof[k - 1], [r1, y1, c] = prof[k]; (c === 'roof' ? parts.roof : parts.wall).wall(q(r0, j + 1), q(r0, j), y0, q(r1, j + 1), q(r1, j), y1, new THREE.Color(p.colors[c])); }
  }
  for (const [i, s] of p.dormers ?? []) {
    const e = edge(i), c = new THREE.Color('#6b4334'), y0 = top + 0.1, y1 = top + 1.55, n: P3 = [e.n[0], 0, e.n[1]], z: V2[] = [[0, 0], [1, 0], [1, 1], [0, 1]], rc = new THREE.Color(p.colors.roof);
    block(e, parts.wall, s - 0.5, s + 0.5, y0, y1, -3, -0.9, c); e.front(parts.wall, s - 0.3, s + 0.3, y0 + 0.6, y1 - 0.12, -0.88, new THREE.Color('#1d2730'));
    quad(parts.wall, [e.pt(s - 0.5, y1, -0.9), e.pt(s + 0.5, y1, -0.9), e.pt(s, y1 + 0.45, -0.9), e.pt(s, y1 + 0.45, -0.9)], n, c, z);
    for (const k of [-1, 1]) quad(parts.roof, [e.pt(s + k * 0.65, y1 - 0.08, -0.75), e.pt(s + k * 0.65, y1 - 0.08, -3), e.pt(s, y1 + 0.5, -3.4), e.pt(s, y1 + 0.5, -0.75)], [e.u[0] * k * 0.6, 0.8, e.u[1] * k * 0.6], rc, z);
  }
  for (const g of p.gables ?? []) {
    const e = edge(g.edge), h = g.width / 2, y = top - 0.3, c = new THREE.Color(p.colors.light), tr = new THREE.Color(p.colors.trim), n: P3 = [e.n[0], 0, e.n[1]], z: V2[] = [[0, 0], [1, 0], [1, 1], [0, 1]], P = (s: number, v: number, o: number) => e.pt(g.s + s, y + v, o), O = g.out + 0.1, mid = g.height * 0.45;
    block(e, parts.wall, g.s - h, g.s + h, y - 0.5, y + mid, -1.6, O, c);
    quad(parts.wall, [P(-h, mid, O), P(h, mid, O), P(0, g.height, O), P(0, g.height, O)], n, c, z);
    for (const k of [-1, 1]) { quad(parts.roof, [P(k * (h + 0.2), mid - 0.1, O + 0.15), P(k * (h + 0.2), mid - 0.1, -1.6), P(0, g.height + 0.1, -4), P(0, g.height + 0.1, O + 0.15)], [e.u[0] * k * 0.6, 0.8, e.u[1] * k * 0.6], new THREE.Color(p.colors.roof), z); quad(parts.wall, [P(k * (h + 0.2), mid - 0.35, O + 0.12), P(k * (h + 0.2), mid - 0.08, O + 0.12), P(0, g.height + 0.12, O + 0.12), P(0, g.height - 0.22, O + 0.12)], n, tr, z); }
  }
  for (const i of p.rail ?? []) {
    const e = edge(i), c = new THREE.Color(p.colors.trim), n = Math.max(1, Math.round(e.len / 4.2)), step = e.len / n;
    for (let k = 0; k <= n; k++) block(e, parts.wall, Math.max(0, k * step - 0.32), Math.min(e.len, k * step + 0.32), top, top + 1.15, -0.45, 0.2, c);
    for (let k = 0; k < n; k++) balustrade(e, parts.wall, k * step + 0.32, (k + 1) * step - 0.32, top, 0, c, 0.42);
  }
  for (const { text, edges, size } of p.letters ?? []) { // снаружи начало стены справа, поэтому идём с конца
    const E = edges.map(edge), all = E.reduce((s, e) => s + e.len, 0);
    [...text].forEach((ch, k) => { if (ch === ' ') return; let s = all * (1 - (k + 1) / (text.length + 1)), i = 0; while (s > E[i].len && i < E.length - 1) s -= E[i++].len; const c = new THREE.Color('#6b6660'); glyph(E[i], s, top + 1.5, -0.7, size, ch); for (const d of [-0.5, 0.5]) block(E[i], parts.wall, s + d - 0.04, s + d + 0.04, top, top + 1.5 + size * 0.6, -0.86, -0.78, c); });
  }
  for (const [i, s] of p.pinnacles ?? []) { const e = edge(i); pinnacle(parts.wall, e.pt(s < 0 ? e.len + s : s, 0, -0.12), top + 1.15, new THREE.Color(p.colors.trim)); }
  for (const [i, s, o] of p.pillars ?? []) {
    const e = edge(i), q = e.pt(s, 0, o), y = ground(q[0], q[2]), m = parts.granite, c = new THREE.Color('#5b5048'), w = new THREE.Color('#a9a195');
    block(e, m, s - 0.5, s + 0.5, y - 0.6, y + 0.5, o - 0.5, o + 0.5, c); block(e, m, s - 0.42, s + 0.42, y + 0.5, y + 2.7, o - 0.42, o + 0.42, c); block(e, m, s - 0.56, s + 0.56, y + 2.7, y + 2.95, o - 0.56, o + 0.56, c);
    const vase = [[0.2, 0], [0.1, 0.14], [0.27, 0.4], [0.32, 0.68], [0.22, 0.86], [0.12, 0.96], [0.02, 1.15]]; for (let k = 1; k < vase.length; k++) for (let j = 0; j < 10; j++) { const v = (r: number, a: number): V2 => { const z = e.pt(s + Math.cos(a * 0.62832) * r, 0, o + Math.sin(a * 0.62832) * r); return [z[0], z[2]]; }; parts.wall.wall(v(vase[k - 1][0], j + 1), v(vase[k - 1][0], j), y + 2.95 + vase[k - 1][1], v(vase[k][0], j + 1), v(vase[k][0], j), y + 2.95 + vase[k][1], w); }
  }
  for (const b of p.berms ?? []) {
    const e = edge(b.edge), g = (s: number, o: number) => { const q = e.pt(s, 0, o); return ground(q[0], q[2]); }, n = Math.ceil((b.s[1] - b.s[0]) / 3), c = new THREE.Color('#8f7a72'), cap = new THREE.Color('#a39289'), green = new THREE.Color('#a9cf6e');
    const top = (s: number, o: number) => g(s, o) + (o >= b.crest ? b.h[0] + ((b.wall - o) / (b.wall - b.crest)) * (b.h[1] - b.h[0]) : Math.max(0, (o - b.back) / (b.crest - b.back)) * b.h[1]), os = [b.wall, (b.wall + b.crest) / 2, b.crest, (b.crest + b.back) / 2, b.back];
    for (let k = 0; k < n; k++) {
      const s0 = b.s[0] + ((b.s[1] - b.s[0]) * k) / n, s1 = b.s[0] + ((b.s[1] - b.s[0]) * (k + 1)) / n, y = Math.max(top(s0, b.wall), top(s1, b.wall)) + 0.08, low = Math.min(g(s0, b.wall), g(s1, b.wall)) - 0.4;
      block(e, parts.granite, s0, s1, low, y, b.wall - 0.35, b.wall, c); block(e, parts.granite, s0, s1, y, y + 0.12, b.wall - 0.42, b.wall + 0.07, cap);
      for (let j = 1; j < os.length; j++) { const P = [[s0, os[j - 1]], [s1, os[j - 1]], [s1, os[j]], [s0, os[j]]]; quad(parts.lawn, P.map(([s, o]) => e.pt(s, top(s, o), o)), [0, 1, 0], green, P.map(([s, o]): V2 => [s, o])); }
    }
    for (const [s, d] of [[b.s[0], -1], [b.s[1], 1]]) for (let j = 1; j < os.length; j++) quad(parts.granite, [e.pt(s, g(s, os[j - 1]) - 0.4, os[j - 1]), e.pt(s, g(s, os[j]) - 0.4, os[j]), e.pt(s, top(s, os[j]) + 0.06, os[j]), e.pt(s, top(s, os[j - 1]) + 0.06, os[j - 1])], [e.u[0] * d, 0, e.u[1] * d], c, [[0, 0], [1, 0], [1, 0.4], [0, 0.4]]);
  }
  for (const t of p.tower ? [p.tower].flat() : []) {
    const e = edge(t.edge), [h, hd] = [t.size].flat().map((x) => x / 2), d = hd ?? h, at = (s: number, q: number): V2 => { const v = e.pt(t.s + s, 0, t.o + q); return [v[0], v[2]]; };
    const r = [at(-h, d), at(h, d), at(h, -d), at(-h, -d)], y = buildSides(r.map((a, i) => ({ a, b: r[(i + 1) % 4], face: t.face, mirror: false })), p, top, t.height, seed + 1);
    const m = e.pt(t.s, y, t.o); if (t.antenna) bar(parts.wall, m, [m[0], y + t.antenna, m[2]], 0.06, METAL);
  }
}
