import * as THREE from 'three';
import { Edge, lite, quad } from './facade';
import { bar, block, column, lathe, pinnacle } from './ornament';
import { glyph, pane, parts, shade } from './passportLook';
import type { V2 } from './types';

// Детали ансамбля площади Победы: лепные медальоны, портик с фронтоном, угловая башенка, колоннада между домами.
type P3 = [number, number, number];
type Ground = (x: number, z: number) => number;
const C = (s: string) => new THREE.Color(s), BLUE = C('#33507c'), WHITE = C('#e9e6dc'), GREY = C('#8d9194'), UNIT: V2[] = [[0, 0], [1, 0], [1, 1], [0, 1]];
const flat = (e: Edge): P3 => [e.n[0], 0, e.n[1]];

/** Кольцо или круг на стене: от радиуса r0 до r1, k — вытянутость по высоте. */
function ring(e: Edge, s: number, y: number, r0: number, r1: number, o: number, c: THREE.Color, k = 1, a0 = 0, a1 = Math.PI * 2, n = 16) {
  const P = (r: number, a: number) => e.pt(s + Math.cos(a) * r, y + Math.sin(a) * r * k, o);
  for (let i = 0; i < n; i++) { const a = a0 + ((a1 - a0) * i) / n, b = a0 + ((a1 - a0) * (i + 1)) / n; quad(parts.wall, r0 ? [P(r0, a), P(r1, a), P(r1, b), P(r0, b)] : [P(r1, a), P(r1, b), e.pt(s, y, o), e.pt(s, y, o)], flat(e), c, UNIT); }
}

/** Лепнина на стене: медальон с птицей и гирляндой, арочный рельеф, картуш над входом. */
export function relief(e: Edge, kind: 'medal' | 'niche' | 'crest', s: number, y: number, o: number, trim: THREE.Color) {
  const m = parts.wall, dim = trim.clone().multiplyScalar(0.82);
  if (kind === 'medal') {
    ring(e, s, y, 0, 0.36, o + 0.05, BLUE); ring(e, s, y, 0.34, 0.5, o + 0.1, trim); ring(e, s, y, 0.5, 0.58, o + 0.05, dim);
    for (const k of [-1, 1]) quad(m, [e.pt(s, y - 0.09, o + 0.07), e.pt(s + k * 0.1, y - 0.02, o + 0.07), e.pt(s + k * 0.26, y + 0.16, o + 0.07), e.pt(s, y + 0.07, o + 0.07)], flat(e), WHITE, UNIT); // голубь
    for (let i = 0; i < 9; i++) { const a = Math.PI * (1.08 + (i / 8) * 0.84), r = 0.12 + 0.05 * Math.sin((i / 8) * Math.PI); block(e, m, s + Math.cos(a) * 0.95 - r, s + Math.cos(a) * 0.95 + r, y - 0.42 + Math.sin(a) * 0.62 - r, y - 0.42 + Math.sin(a) * 0.62 + r, o, o + 0.07 + (i % 2) * 0.03, i % 2 ? dim : trim); }
    for (const k of [-1, 1]) block(e, m, s + k * 0.95 - 0.06, s + k * 0.95 + 0.06, y - 0.9, y - 0.25, o, o + 0.05, trim);
  } else if (kind === 'niche') {
    const h = 0.75; e.front(m, s - 0.4, s + 0.4, y - h, y + 0.35, o + 0.02, dim); ring(e, s, y + 0.35, 0, 0.4, o + 0.02, dim, 1, 0, Math.PI, 8);
    for (const k of [-1, 1]) e.box(m, s + k * 0.44 - 0.05, s + k * 0.44 + 0.05, y - h, y + 0.35, o, o + 0.08, C('#6d675e')); ring(e, s, y + 0.35, 0.39, 0.5, o + 0.08, C('#6d675e'), 1, 0, Math.PI, 10); e.box(m, s - 0.5, s + 0.5, y - h - 0.1, y - h, o, o + 0.12, trim);
    for (const [q, v, r] of [[0, 0.42, 0.13], [0, 0.08, 0.2], [-0.17, 0.14, 0.12], [0.17, 0.14, 0.12], [0, -0.3, 0.17], [-0.12, -0.52, 0.1], [0.12, -0.52, 0.1]]) { ring(e, s + q, y + v, 0, r, o + 0.06, trim, 1.2, 0, Math.PI * 2, 8); }
  } else {
    ring(e, s, y, 0, 0.62, o + 0.08, dim, 1.15); ring(e, s, y, 0.5, 0.78, o + 0.16, trim, 1.15); for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.2832, q = s + Math.cos(a) * 0.86, v = y + Math.sin(a) * 1; block(e, m, q - 0.13, q + 0.13, v - 0.13, v + 0.13, o, o + 0.12, i % 2 ? trim : dim); } ring(e, s, y, 0, 0.22, o + 0.12, trim);
  }
}

/** Матерчатый козырёк над витриной. */
export function awning(e: Edge, s0: number, s1: number, y: number, o: number, c: THREE.Color) {
  const m = parts.wall, y0 = y - 0.75, out = o + 0.85, n: P3 = [e.n[0] * 0.65, 0.75, e.n[1] * 0.65];
  quad(m, [e.pt(s0, y0, out), e.pt(s1, y0, out), e.pt(s1, y, o + 0.02), e.pt(s0, y, o + 0.02)], n, c, UNIT); e.front(m, s0, s1, y0 - 0.22, y0, out, c);
  for (const [s, d] of [[s0, -1], [s1, 1]]) quad(m, [e.pt(s, y0, o), e.pt(s, y0, out), e.pt(s, y, o + 0.02), e.pt(s, y, o)], [e.u[0] * d, 0, e.u[1] * d], c, UNIT);
  shade(e, s0, s1, y0 - 1.2, y0 + 0.1, o + 0.04, 0.5);
}

/** Круглые колонны портика, антаблемент и фронтон; стена за ними уже отодвинута на depth. */
export function portico(e: Edge, y0: number, y1: number, roofY: number, depth: number, n: number, light: THREE.Color, trim: THREE.Color, tin: THREE.Color, rail: (s0: number, s1: number, y: number, o: number) => void) {
  const m = parts.wall, L = e.len, r = 0.46, a = r * 1.4, H = y1 - y0 - 0.6, step = (L - 2 * a) / (n - 1), back = -depth;
  e.cap(m, 0, L, y0, back, 0, 1, trim); e.cap(m, 0, L, y1 - 0.02, back, 0, -1, light);
  block(e, m, 0, L, y1 - 0.6, y1, -0.95, 0, trim); for (const s of [0, L - 0.95]) block(e, m, s, s + 0.95, y1 - 0.6, y1, back, -0.95, trim);
  for (let k = 0; k < n; k++) { column(e, a + k * step, -a, y0, H, r, trim); if (k) rail(a + (k - 1) * step + a, a + k * step - a, y0, -0.35); }
  for (const s of [0.45, L - 0.45]) e.box(m, s - 0.4, s + 0.4, y0, y1 - 0.6, back, back + 0.18, trim);
  shade(e, 0, L, y1 - 2.4, y1 - 0.6, back + 0.08, 0.6);
  // Фронтон: тимпан, наклонные карнизы с модульонами, двускатная кровля за ним
  const h = L * 0.2, mid = L / 2, W = mid + 0.95, P = (s: number, v: number, o: number) => e.pt(mid + s, roofY + v, o), O = 0.85, B = -7;
  quad(m, [P(-W, 0, 0.15), P(W, 0, 0.15), P(0, h, 0.15), P(0, h, 0.15)], flat(e), light, UNIT);
  for (const k of [-1, 1]) {
    quad(m, [P(k * W, 0, O), P(k * W, 0.38, O), P(0, h + 0.38, O), P(0, h, O)], flat(e), trim, UNIT);
    quad(m, [P(k * W, 0, O), P(k * W, 0, 0.1), P(0, h, 0.1), P(0, h, O)], [-e.u[0] * k * 0.3, -0.95, -e.u[1] * k * 0.3], trim, UNIT);
    quad(parts.roof, [P(k * W, 0.39, O + 0.05), P(k * W, 0.39, B), P(0, h + 0.39, B), P(0, h + 0.39, O + 0.05)], [e.u[0] * k * 0.36, 0.93, e.u[1] * k * 0.36], tin, [[0, 0], [12, 0], [12, 1], [0, 1]]);
    quad(m, [P(k * W, 0, O), P(k * W, 0, B), P(k * W, 0.39, B), P(k * W, 0.39, O)], [e.u[0] * k, 0, e.u[1] * k], trim, UNIT); // торец под кровлей
    for (let q = 0.8; q < W - 0.5; q += 0.75) { const v = h * (1 - q / W); block(e, m, mid + k * q - 0.14, mid + k * q + 0.14, roofY + v - 0.26, roofY + v + 0.03, 0.15, 0.7, trim); }
  }
  ring(e, mid, roofY + h * 0.42, 0, 0.42, 0.18, C('#3d3a36')); ring(e, mid, roofY + h * 0.42, 0.4, 0.58, 0.22, trim); for (let i = 0; i < 5; i++) { const q = (i * 0.8 + 0.5) * Math.PI, t = ((i + 1) * 0.8 + 0.5) * Math.PI; bar(m, e.pt(mid + Math.cos(q) * 0.42, roofY + h * 0.42 + Math.sin(q) * 0.42, 0.22), e.pt(mid + Math.cos(t) * 0.42, roofY + h * 0.42 + Math.sin(t) * 0.42, 0.22), 0.025, trim); }
}

/** Угол дома: стена edge кончается углом. y — [пол, потолок] открытой лоджии с колоннами; без него — только башенка. */
export function corner(e: Edge, D: number, y: V2 | null, roofY: number, light: THREE.Color, trim: THREE.Color, tin: THREE.Color, rail: (e: Edge, s0: number, s1: number, y: number, o: number) => void, seed: number) {
  const m = parts.wall, L = e.len, at = (s: number, o: number): V2 => { const q = e.pt(s, 0, o); return [q[0], q[2]]; };
  if (y) {
    const [y0, y1] = y, r = 0.36, a = 0.5, H = y1 - y0 - 0.5, other = new Edge(at(L, 0), at(L, -D)), A = new Edge(at(L - D, 0), at(L - D, -D)), B = new Edge(at(L - D, -D), at(L, -D));
    e.cap(m, L - D, L, y0, -D, 0, 1, trim); e.cap(m, L - D, L, y1 - 0.02, -D, 0, -1, light);
    [A, B].forEach((w, i) => {
      w.front(m, 0, D, y0, y1, 0, light); const mid = D / 2, f = (y1 - y0) / 2;
      for (let k = 0; k < 2; k++) { const h0 = y0 + k * f + (k ? 0.8 : 0.1), h1 = y0 + k * f + 2.6; w.box(m, mid - 0.85, mid + 0.85, h0 - 0.1, h1 + 0.12, 0, 0.06, trim); pane(w, mid - 0.65, mid + 0.65, h0, h1, 0.08, seed + i * 7 + k * 3); w.box(m, mid - 0.04, mid + 0.04, h0, h1, 0.06, 0.12, C('#4a4a48')); }
      shade(w, 0, D, y1 - 2.2, y1, 0.13, 0.65);
    });
    for (const w of [e, other]) { const o0 = w === e ? L - D : 0; block(w, m, o0, o0 + D, y1 - 0.5, y1, -0.8, 0, trim); rail(w, o0 + (w === e ? 0.2 : 0.8), o0 + D - (w === e ? 0.8 : 0.2), y0, -0.2); }
    column(e, L - a, -a, y0, H, r, trim); for (const s of [L - D / 2 - 0.2, L - D + 0.5]) column(e, s, -a, y0, H, r, trim); for (const s of [D / 2 + 0.2, D - 0.5]) column(other, s, -a, y0, H, r, trim);
  }
  // Башенка с круглыми окнами и шатром с изломом
  const h = D / 2 - 0.35, cs = L - D / 2, co = -D / 2, sq = (k: number): V2[] => [at(cs - k, co + k), at(cs + k, co + k), at(cs + k, co - k), at(cs - k, co - k)], T = 3;
  const prof: [number, number, 'l' | 't' | 'r'][] = [[h, -0.6, 'l'], [h, T, 'l'], [h + 0.4, T + 0.15, 't'], [h + 0.4, T + 0.4, 't'], [h + 0.3, T + 0.45, 'r'], [h * 0.68, T + 1.3, 'r'], [h * 0.5, T + 2.4, 'r'], [h * 0.42, T + 3.7, 'r'], [0.05, T + 4.3, 'r']];
  for (let i = 1; i < prof.length; i++) { const a = sq(prof[i - 1][0]), b = sq(prof[i][0]), k = prof[i][2]; for (let j = 0; j < 4; j++) (k === 'r' ? parts.roof : m).wall(a[j], a[(j + 1) % 4], roofY + prof[i - 1][1], b[j], b[(j + 1) % 4], roofY + prof[i][1], k === 'r' ? tin : k === 't' ? trim : light, [0, 5]); }
  const s = sq(h); s.forEach((p, j) => { const w = new Edge(p, s[(j + 1) % 4]), mid = w.len / 2; for (const q of [-0.75, 0.75]) { ring(w, mid + q, roofY + 1.55, 0, 0.3, 0.03, C('#2b3d5c'), 1.4); ring(w, mid + q, roofY + 1.55, 0.28, 0.44, 0.08, trim, 1.35); } });
  for (const [x, z] of sq(h + 0.1)) pinnacle(m, [x, 0, z], roofY + T + 0.4, trim);
  const [x, z] = at(cs, co), top = roofY + T + 4.2; bar(m, [x, top, z], [x, top + 2.6, z], 0.045, GREY); quad(m, [[x, top + 1.2, z], [x + 0.8, top + 1.2, z], [x + 0.8, top + 1.75, z], [x, top + 1.75, z]], [0, 0, 1], C('#9c2f2a'), UNIT); quad(m, [[x, top + 1.2, z], [x + 0.8, top + 1.2, z], [x + 0.8, top + 1.75, z], [x, top + 1.75, z]], [0, 0, -1], C('#9c2f2a'), UNIT);
}

/** Сквозная колоннада между домами. ring — контур крыши из OSM, front — ребро к улице. */
export interface Colonnade { ring: V2[]; front: number }
export function buildColonnade({ ring: r, front }: Colonnade, ground: Ground, light: THREE.Color, trim: THREE.Color, rail: (e: Edge, s0: number, s1: number, y: number, o: number) => void) {
  const e = new Edge(r[front], r[(front + 1) % 4]), L = e.len, D = new Edge(r[(front + 1) % 4], r[(front + 2) % 4]).len, m = parts.wall, G = parts.granite, stone = C('#6b6355');
  const hs = r.map((p) => ground(...p)), lo = Math.min(...hs) - 0.6, base = Math.max(...hs) + 1.25, H = 4.95, y1 = base + H, mid = L / 2, gate = 1.5, wide = gate + 0.75;
  for (const [a, b] of [[0, mid - wide], [mid + wide, L]]) {
    for (const [o0, o1] of [[-0.95, 0], [-D, -D + 0.95]]) block(e, G, a, b, lo, base, o0, o1, stone); block(e, G, a, b, lo, base - 0.05, -D + 0.95, -0.95, stone); e.cap(m, a, b, base, -D, 0, 1, trim);
    const n = 4, st = (b - a - 1.3) / (n - 1), prof: V2[] = [[0.5, 0], [0.5, 0.16], [0.42, 0.2], [0.4, 0.3], [0.39, 1.4], [0.33, H - 0.42], [0.4, H - 0.38], [0.4, H - 0.3], [0.34, H - 0.28], [0.46, H - 0.12], [0.46, H]];
    for (const o of [-0.55, -D + 0.55]) for (let k = 0; k < n; k++) { const s = a + 0.65 + k * st; lathe(m, e.pt(s, 0, o), base, prof, 18, trim); if (k) rail(e, s - st + 0.45, s - 0.45, base, o + 0.1); }
  }
  // Ворота: два пилона и арка
  for (const o of [[-0.95, 0.05], [-D - 0.05, -D + 0.95]] as V2[]) {
    for (const k of [-1, 1]) block(e, m, Math.min(mid + k * gate, mid + k * wide), Math.max(mid + k * gate, mid + k * wide), lo, y1, ...o, light);
    const cy = y1 - gate - 0.1, N = 10; for (let i = 0; i < N; i++) { const a = (i / N) * Math.PI, b = ((i + 1) / N) * Math.PI, X = (t: number) => mid - Math.cos(t) * gate, Y = (t: number) => cy + Math.sin(t) * gate; for (const [q, d] of [[o[1], 1], [o[0], -1]]) quad(m, [e.pt(X(a), Y(a), q), e.pt(X(b), Y(b), q), e.pt(X(b), y1, q), e.pt(X(a), y1, q)], [e.n[0] * d, 0, e.n[1] * d], light, UNIT); const t = (a + b) / 2; quad(m, [e.pt(X(a), Y(a), o[0]), e.pt(X(b), Y(b), o[0]), e.pt(X(b), Y(b), o[1]), e.pt(X(a), Y(a), o[1])], [e.u[0] * Math.cos(t), -Math.sin(t), e.u[1] * Math.cos(t)], trim, UNIT); }
  }
  const slab = (y: number, h: number, k: number) => block(e, m, -k, L + k, y, y + h, -D - k, k, trim);
  // Высоты сняты с панорамы 2026 года (x+0366_z-0287, h137): колонны с цоколем 6,2 м, антаблемент 2,2 м вместе с жестяным скатом, украшение над аркой 3,7 м
  slab(y1, 0.55, 0.02); slab(y1 + 0.55, 0.72, -0.05); slab(y1 + 1.27, 0.2, 0.28); slab(y1 + 1.47, 0.2, 0.5);
  for (const [o, d] of [[0.5, 1], [-D - 0.5, -1]]) quad(m, [e.pt(-0.5, y1 + 1.67, o), e.pt(L + 0.5, y1 + 1.67, o), e.pt(L + 0.5, y1 + 2.15, -D / 2), e.pt(-0.5, y1 + 2.15, -D / 2)], [e.n[0] * 0.2 * d, 0.98, e.n[1] * 0.2 * d], GREY, UNIT);
  e.cap(m, 0, L, y1 - 0.01, -D, 0, -1, light);
  for (let s = 0.7; s < L - 0.4; s += 1.15) for (const d of [-0.16, 0, 0.16]) e.box(m, s + d - 0.05, s + d + 0.05, y1 + 0.6, y1 + 1.23, -0.05, 0.02, trim); // триглифы
  // Над аркой — плита с волютами по бокам и высокая ваза: силуэт набран узкими брусками
  const y = y1 + 1.67; block(e, m, mid - 2.35, mid + 2.35, y, y + 0.55, -1.1, 0.05, trim);
  const top = (x: number) => 0.55 + (x < 0.8 ? 1.35 : 1.35 * Math.exp(-(((x - 0.8) / 0.62) ** 2))); for (let i = -24; i < 24; i++) { const q = (i + 0.5) * 0.09; block(e, m, mid + i * 0.09, mid + (i + 1) * 0.09, y + 0.5, y + top(Math.abs(q)), -0.8, -0.2, trim); }
  for (const k of [-1, 1]) for (const [q, v, R] of [[1.62, 0.98, 0.44], [0.98, 1.66, 0.3]]) {
    for (let i = 0; i < 14; i++) { const a = (i / 14) * 6.2832, b = ((i + 1) / 14) * 6.2832, P = (t: number, o: number) => e.pt(mid + k * q + Math.cos(t) * R, y + v + Math.sin(t) * R, o), t = (a + b) / 2; quad(m, [P(a, -0.95), P(b, -0.95), P(b, -0.05), P(a, -0.05)], [e.u[0] * Math.cos(t), Math.sin(t), e.u[1] * Math.cos(t)], trim, UNIT); }
    ring(e, mid + k * q, y + v, 0, R, -0.05, trim); ring(e, mid + k * q, y + v, R * 0.42, R * 0.62, -0.03, trim.clone().multiplyScalar(0.72)); ring(e, mid + k * q, y + v, 0, R * 0.22, -0.02, trim.clone().multiplyScalar(0.8));
  }
  block(e, m, mid - 0.5, mid + 0.5, y + 1.9, y + 2.1, -0.95, -0.05, trim); lathe(m, e.pt(mid, 0, -0.5), y + 2.1, [[0.34, 0], [0.34, 0.08], [0.13, 0.18], [0.13, 0.34], [0.24, 0.46], [0.46, 0.66], [0.5, 0.8], [0.42, 1.2], [0.46, 1.42], [0.62, 1.58], [0.6, 1.64], [0.05, 1.5]], 18, trim);
  shade(e, 0, L, y1 - 0.6, y1 + 0.02, 0.03, 0.25);
}

/** Открытое крыльцо на углу дома: две арки в лепных венцах, угловой столб между ними, вход в глубине и ступени на обе стороны. Размеры — по панораме x+0417_z-0325, h303. */
export interface Porch { /** пролёт арки и её высота от пола */ arch: V2; /** ширина венца */ band: number; /** глубина до двери */ depth: number; /** вывеска над аркой */ sign?: string }
export function buildPorch(e: Edge, D: number, { arch: [span, tall], band, depth, sign }: Porch, y0: number, y1: number, ground: Ground, light: THREE.Color, trim: THREE.Color, stone: THREE.Color, frame: THREE.Color) {
  const m = parts.wall, G = parts.granite, L = e.len, at = (s: number, o: number): V2 => { const q = e.pt(s, 0, o); return [q[0], q[2]]; };
  const other = new Edge(at(L, 0), at(L, -D)), r = span / 2, T = 0.8, spring = y0 + tall - r, dim = trim.clone().multiplyScalar(0.86), N = lite.on ? 6 : 14, DARK = C('#20262c');
  for (const [w, a] of [[e, L - D], [other, 0]] as [Edge, number][]) {
    const c = a + D / 2, X = (t: number, k = r) => c - Math.cos(t) * k, Y = (t: number, k = r) => spring + Math.sin(t) * k, n = flat(w);
    for (const [o, k] of [[0, 1], [-T, -1]]) { // стена с проёмом: снаружи и изнутри
      const f: P3 = [n[0] * k, 0, n[2] * k]; for (const [s0, s1] of [[a, c - r], [c + r, a + D]]) quad(m, [w.pt(s0, y0, o), w.pt(s1, y0, o), w.pt(s1, y1, o), w.pt(s0, y1, o)], f, light, [[s0 / 3, y0 / 3], [s1 / 3, y0 / 3], [s1 / 3, y1 / 3], [s0 / 3, y1 / 3]]);
      for (let i = 0; i < N; i++) { const t0 = (i / N) * Math.PI, t1 = ((i + 1) / N) * Math.PI; quad(m, [w.pt(X(t0), Y(t0), o), w.pt(X(t1), Y(t1), o), w.pt(X(t1), y1, o), w.pt(X(t0), y1, o)], f, light, UNIT); }
    }
    w.side(m, c - r, y0, spring, -T, 0, 1, light); w.side(m, c + r, y0, spring, -T, 0, -1, light);
    for (let i = 0; i < N; i++) { // свод арки и венец вокруг неё
      const t0 = (i / N) * Math.PI, t1 = ((i + 1) / N) * Math.PI, t = (t0 + t1) / 2, up = (k: number): P3 => [-w.u[0] * Math.cos(t) * k, Math.sin(t) * k, -w.u[1] * Math.cos(t) * k];
      quad(m, [w.pt(X(t0), Y(t0), -T), w.pt(X(t1), Y(t1), -T), w.pt(X(t1), Y(t1), 0.14), w.pt(X(t0), Y(t0), 0.14)], up(-1), light, UNIT);
      quad(m, [w.pt(X(t0), Y(t0), 0.14), w.pt(X(t1), Y(t1), 0.14), w.pt(X(t1, r + band), Y(t1, r + band), 0.14), w.pt(X(t0, r + band), Y(t0, r + band), 0.14)], n, trim, UNIT);
      quad(m, [w.pt(X(t0, r + band), Y(t0, r + band), 0), w.pt(X(t1, r + band), Y(t1, r + band), 0), w.pt(X(t1, r + band), Y(t1, r + band), 0.14), w.pt(X(t0, r + band), Y(t0, r + band), 0.14)], up(1), trim, UNIT);
    }
    for (const [s0, s1] of [[c - r - band, c - r], [c + r, c + r + band]]) { w.box(m, s0, s1, y0, spring, 0, 0.14, trim); w.box(m, s0 - 0.06, s1 + 0.06, y0, y0 + 0.4, 0, 0.2, trim); }
    // Розетки по венцу и столбам, валики по краям
    const mid = r + band / 2, step = 0.56, legs = Math.floor((spring - y0 - 0.5) / step), turns = Math.round((Math.PI * mid) / step), R = band * 0.3;
    const rosette = (s: number, y: number) => { ring(w, s, y, R * 0.45, R, 0.2, trim, 1, 0, 6.2832, 8); ring(w, s, y, 0, R * 0.45, 0.23, dim, 1, 0, 6.2832, 6); };
    if (!lite.on) {
      for (const k of [-1, 1]) for (let i = 0; i < legs; i++) rosette(c + k * mid, spring - 0.3 - i * step); for (let i = 0; i < turns; i++) { const t = ((i + 0.5) / turns) * Math.PI; rosette(X(t, mid), Y(t, mid)); }
      for (const k of [r + 0.05, r + band - 0.05]) { ring(w, c, spring, k - 0.045, k + 0.045, 0.19, dim, 1, 0, Math.PI, 20); for (const d of [-1, 1]) w.front(m, c + d * k - 0.045, c + d * k + 0.045, y0 + 0.4, spring, 0.19, dim); }
    }
    shade(w, c - r - band, c + r + band, spring + r + band - 0.05, spring + r + band + 0.5, 0.03, 0.25, 'bottom');
    if (sign) { // снаружи начало стены справа, поэтому буквы идут с конца
      const size = 0.62, gap = Math.min(0.24, (D - 0.4) / sign.length), y = Math.max(y1, spring + r + band) + 0.12, from = c + (gap * (sign.length - 1)) / 2;
      [...sign].forEach((ch, i) => { if (ch !== ' ' && !lite.on) glyph(w, from - i * gap, y, 0.12, size, ch, 'dark', 0.5); });
    }
  }
  // Внутри: пол, потолок, две стены с дверью и окном
  const I = D - 0.02, A = new Edge(at(L - D, -depth), at(L, -depth)), B = new Edge(at(L - depth, 0), at(L - depth, -D));
  e.cap(G, L - D, L, y0, -I, 0, 1, stone); e.cap(m, L - D, L, y1 - 0.05, -I, 0, -1, light);
  for (const [w, door] of [[A, D - (T + depth) / 2], [B, (T + depth) / 2]] as [Edge, number][]) {
    w.front(m, 0, D, y0, y1, 0, light); const h = 2.7, q = 0.85;
    w.box(m, door - q - 0.12, door + q + 0.12, y0, y0 + h, 0, 0.06, frame); pane(w, door - q, door - 0.03, y0 + 0.12, y0 + h, 0.08, 31); pane(w, door + 0.03, door + q, y0 + 0.12, y0 + h, 0.08, 47);
    ring(w, door, y0 + h, 0, q + 0.12, 0.07, frame, 1, 0, Math.PI, 12); ring(w, door, y0 + h + 0.06, 0, q, 0.09, DARK, 1, 0, Math.PI, 12);
    shade(w, 0, D, y0, y1, 0.13, 0.55); shade(w, 0, D, y1 - 2, y1, 0.14, 0.6);
  }
  // Ступени огибают угол; нижняя доходит до земли
  const s0 = L - D / 2 - r - band - 0.2, end = D / 2 + r + band + 0.2, low = Math.min(...[[s0, 1.6], [L, 1.6], [L + 1.6, 0], [L + 1.6, -end]].map(([s, o]) => ground(...at(s, o)))), n = Math.max(2, Math.round((y0 - low) / 0.155)), run = 0.33;
  for (let k = 0; k < n; k++) {
    const y = y0 - (k * (y0 - low)) / n, o = 0.45 + (k + 1) * run, x = k * 0.16; block(e, G, s0 - x, L + o, low - 0.6, y, 0, o, stone); block(other, G, 0, end + x, low - 0.6, y, 0, o, stone);
    if (!lite.on) for (const [w, a, b] of [[e, s0 - x, L + o], [other, -o, end + x]] as [Edge, number, number][]) w.front(G, a, b, y - 0.045, y, o + 0.008, stone.clone().lerp(WHITE, 0.3));
  }
  const reach = 0.45 + n * run;
  for (const [w, s] of [[e, s0 - 0.1], [other, end + 0.1]] as [Edge, number][]) { // перила и вазоны по концам
    for (const h of [0.55, 0.92]) bar(m, w.pt(s, y0 + h, 0.3), w.pt(s, low + h, reach), 0.022, GREY); for (const o of [0.35, reach / 2 + 0.2, reach]) { const y = y0 - ((y0 - low) * (o - 0.3)) / (reach - 0.3); bar(m, w.pt(s, y - 0.1, o), w.pt(s, y + 0.92, o), 0.022, GREY); }
    const p = w.pt(s + (w === e ? -0.75 : 0.75), 0, 0.75); lathe(m, p, ground(p[0], p[2]), [[0.3, 0], [0.42, 0.78], [0.44, 0.84], [0.36, 0.84], [0.3, 0.7], [0.02, 0.7]], 12, C('#d9d8d2'));
  }
}
