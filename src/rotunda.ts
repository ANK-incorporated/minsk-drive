import * as THREE from 'three';
import { Edge, lite, quad } from './facade';
import type { Mesher } from './geom';
import { bar, block, column, figure, lathe } from './ornament';
import { glyph, parts } from './passportLook';
import type { V2 } from './types';

// Круглое здание с куполом и колоннадой по дуге — цирк. Углы в градусах: atan2(z, x) от центра.
type P3 = [number, number, number];
type Ground = (x: number, z: number) => number;
export interface Rotunda { centre: V2; /** стена барабана */ r: number; /** выступающая часть: радиус и углы */ front: number; from: number; to: number; /** открытая колоннада */ open: V2; columns: V2; count: number; height: number; entablature: number; dome: { r: number; rise: number }; title: string }
const RAD = Math.PI / 180, UNIT: V2[] = [[0, 0], [1, 0], [1, 1], [0, 1]];
const at = (t: Rotunda, a: number, r: number): V2 => [t.centre[0] + Math.cos(a * RAD) * r, t.centre[1] + Math.sin(a * RAD) * r];
/** Касательная в точке дуги: наружу — от центра, s растёт вместе с углом. */
const tangent = (t: Rotunda, a: number, r: number) => { const p = at(t, a, r); return new Edge(p, [p[0] - Math.sin(a * RAD), p[1] + Math.cos(a * RAD)]); };
const steps = (a: number, b: number, d: number) => { if (lite.on && d < 4) d *= 2.5; const n = Math.max(1, Math.round((b - a) / d)); return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n); };

/** Контур стен и фасад для каждой из них. */
export function rotundaWalls(t: Rotunda): { pts: V2[]; faces: string[] } {
  const pts: V2[] = [], faces: string[] = [], arc = (a: number, b: number, r: number, d: number, face: string, next: string) => steps(a, b, d).forEach((x, i, l) => { pts.push(at(t, x, r)); faces.push(i < l.length - 1 ? face : next); });
  arc(t.from, t.open[0], t.front, 11, 'pylon', 'return'); arc(t.open[0], t.open[1], t.r + 0.2, 7.3, 'porch', 'return'); arc(t.open[1], t.to, t.front, 11, 'pylon', 'return'); arc(t.to, t.from + 360, t.r, 9, 'side', 'return');
  return { pts, faces };
}
/** Контур для столкновений: стены вместе со ступенями. */
export const rotundaOutline = (t: Rotunda): V2[] => [...steps(t.from, t.to, 9).map((a) => at(t, a, t.front + 2.8)), ...steps(t.to, t.from + 360, 12).map((a) => at(t, a, t.r + 0.3))];

export function buildRotunda(t: Rotunda, H: number, colors: Record<string, string>, ground: Ground) {
  const w = parts.wall, C = (k: string) => new THREE.Color(k), trim = C(colors.trim), light = C(colors.light), stone = C(colors.plinth), dark = C('#55575a'), metal = C('#c9ced2'), bronze = C('#6b4a2c');
  const band = (m: Mesher, a: number, b: number, prof: V2[], c: THREE.Color, d = 2.4) => { const l = steps(a, b, d); for (let j = 1; j < l.length; j++) for (let i = 1; i < prof.length; i++) { const [r0, y0] = prof[i - 1], [r1, y1] = prof[i], u = (l[j] - l[j - 1]) * RAD * r0; m.wall(at(t, l[j - 1], r0), at(t, l[j], r0), y0, at(t, l[j - 1], r1), at(t, l[j], r1), y1, c, [(j * u) / 3, ((j + 1) * u) / 3], [y0 / 3, (y0 + Math.hypot(y1 - y0, r1 - r0)) / 3]); } };
  const flat = (m: Mesher, a: number, b: number, r0: number, r1: number, y: number, up: number, c: THREE.Color) => { const l = steps(a, b, 3); for (let j = 1; j < l.length; j++) { const P = (x: number, r: number): P3 => { const q = at(t, x, r); return [q[0], y, q[1]]; }, u = r1 * RAD; quad(m, [P(l[j - 1], r0), P(l[j], r0), P(l[j], r1), P(l[j - 1], r1)], [0, up, 0], c, [[(l[j - 1] * u) / 3, r0 / 3], [(l[j] * u) / 3, r0 / 3], [(l[j] * u) / 3, r1 / 3], [(l[j - 1] * u) / 3, r1 / 3]]); } };
  const yA = H + t.height, yC = yA + t.entablature, back = t.from + 360;

  // Стилобат и ступени вокруг портика
  const lowest = Math.min(...steps(t.from, t.to, 15).map((a) => ground(...at(t, a, t.front + 3)))) - 0.6;
  band(parts.granite, t.from, t.to, [[t.front + 1.1, lowest], [t.front + 1.1, H]], stone); flat(parts.granite, t.open[0], t.open[1], t.r, t.front + 1.1, H, 1, stone); flat(parts.granite, t.from, t.to, t.front - 0.5, t.front + 1.1, H - 0.002, 1, stone);
  const tread = stone.clone().lerp(C('#ffffff'), 0.3);
  for (let k = 0, y = H - 0.15; k < 12 && y > lowest + 0.45; k++, y -= 0.15) { const r = t.front + 1.1 + k * 0.36; band(parts.granite, t.open[0] - 4, t.open[1] + 4, [[r + 0.36, lowest], [r + 0.36, y - 0.04]], stone); band(parts.granite, t.open[0] - 4, t.open[1] + 4, [[r + 0.37, y - 0.04], [r + 0.37, y]], tread); flat(parts.granite, t.open[0] - 4, t.open[1] + 4, r, r + 0.37, y, 1, tread); }
  // Колонны, флажки на поясах
  for (let k = 0; k < t.count; k++) {
    const a = t.columns[0] + ((t.columns[1] - t.columns[0]) * k) / (t.count - 1), e = tangent(t, a, t.front - 0.9); column(e, 0, 0, H, t.height, 0.82, trim);
    lathe(w, e.pt(0, 0, 0), H + 3.5, [[0.84, 0], [0.95, 0.05], [0.95, 0.22], [0.84, 0.26]], 16, C('#4d4a40'));
    for (let j = 0; j < 4; j++) { const s = (j - 1.5) * 0.42, d = s * 0.55, y = H + 3.7; bar(w, e.pt(s * 0.8, y, 0.85), e.pt(s * 0.8 + d, y + 1, 1.05), 0.012, metal); const f = C(j % 2 ? '#2f8f45' : '#c4262e'); for (const o of [0.01, -0.01]) quad(w, [e.pt(s * 0.8 + d * 0.5, y + 0.5, 0.96 + o), e.pt(s * 0.8 + d, y + 1, 1.05 + o), e.pt(s * 0.8 + d + (s > 0 ? 0.3 : -0.3), y + 0.86, 1.02 + o), e.pt(s * 0.8 + d * 0.5 + (s > 0 ? 0.3 : -0.3), y + 0.38, 0.93 + o)], [e.n[0] * Math.sign(o), 0, e.n[1] * Math.sign(o)], f, UNIT); }
  }
  // Антаблемент: выступающая и задняя части
  const E = t.entablature, prof = (r: number): V2[] => [[r - 1.4, yA], [r + 0.1, yA], [r + 0.1, yA + E * 0.3], [r + 0.25, yA + E * 0.31], [r + 0.25, yA + E * 0.36], [r + 0.12, yA + E * 0.37], [r + 0.12, yA + E * 0.74], [r + 0.3, yA + E * 0.78], [r + 1, yA + E * 0.86], [r + 1, yC - 0.12], [r + 1.12, yC]];
  band(w, t.from, t.to, prof(t.front), trim); band(w, t.to, back, prof(t.r), trim); flat(w, t.open[0], t.open[1], t.r, t.front, yA + 0.02, -1, light);
  for (const [a, b, r] of [[t.from, t.to, t.front], [t.to, back, t.r]]) for (let x = a + 0.6; x < b; x += 1.15) tangent(t, x, r).box(w, -0.16, 0.16, yA + E * 0.77, yA + E * 0.86, 0.1, 0.65, trim);
  for (const [a, d] of [[t.from, -1], [t.to, 1]]) { const P = (r: number, y: number): P3 => { const q = at(t, a, r); return [q[0], y, q[1]]; }, e = tangent(t, a, t.front); quad(w, [P(t.r - 1, yA), P(t.front + 0.12, yA), P(t.front + 0.12, yC), P(t.r - 1, yC)], [e.u[0] * d, 0, e.u[1] * d], trim, UNIT); }
  // Надпись по дуге: первая буква слева, то есть под наибольшим углом
  [...t.title].forEach((ch, k) => { if (ch !== ' ') glyph(tangent(t, t.open[1] - 5 - ((t.open[1] - t.open[0] - 9) * k) / (t.title.length - 1), t.front), 0, yA + E * 0.3, 0.27, 1.75, ch, 'dark'); });

  // Кровля, купол из чешуи, корона
  const tin = C(colors.roof), D = t.dome, y0 = yC + 0.9;
  band(parts.roof, t.from, t.to, [[t.front + 1.1, yC], [D.r, y0]], tin, 3); band(parts.roof, t.to, back, [[t.r + 1.1, yC], [D.r, y0]], tin, 3);
  const N = lite.on ? 24 : 72, M = lite.on ? 6 : 16, ring = (k: number): V2 => { const q = (k / M) * 1.42; return [D.r * Math.cos(q), y0 + 0.5 + (D.rise * Math.sin(q)) / Math.sin(1.42)]; };
  band(w, 0, 360, [[D.r, y0 - 0.2], [D.r, y0 + 0.5]], trim, 5);
  for (let k = 0; k < M; k++) for (let j = 0; j < N; j++) { const [r0, h0] = ring(k), [r1, h1] = ring(k + 1), a = (j + (k % 2) * 0.5) * (360 / N), b = a + 360 / N; parts.roof.wall(at(t, a, r0 + 0.1), at(t, b, r0 + 0.1), h0, at(t, a, r1), at(t, b, r1), h1, tin.clone().multiplyScalar(0.86 + ((j * 7 + k * 5) % 6) * 0.05), [0.1, 0.9], [0, 1]); }
  const [rt, ht] = ring(M), c: P3 = [t.centre[0], 0, t.centre[1]]; lathe(w, c, ht - 0.3, [[rt + 0.9, 0], [rt + 0.9, 0.9], [rt + 1.1, 1], [rt + 0.7, 1.15], [0.05, 1.25]], 24, C('#8b9196'));
  for (let k = 0; k < 16; k++) { // кони-гребни короны
    const e = tangent(t, k * 22.5, rt + 0.8), P = (o: number, y: number) => e.pt(0, ht + 0.7 + y, o), path = [P(0, 0), P(0.35, 0.7), P(0.25, 1.4), P(0.6, 1.95), P(1.05, 1.75), P(1.15, 1.45)];
    for (let i = 1; i < path.length; i++) bar(w, path[i - 1], path[i], 0.1 - i * 0.008, metal);
  }
  for (let a = t.from + 12; a < t.to; a += 24) { const e = tangent(t, a, (t.front + D.r) / 2 + 1), p = e.pt(0, 0, 0); lathe(parts.roof, p, yC + 0.2, [[1.5, 0], [1.5, 0.5], [1.25, 1.1], [0.7, 1.6], [0.05, 1.8]], 14, tin); block(e, w, -0.12, 0.12, yC + 1.9, yC + 2.7, -0.1, 0.1, dark); }
  for (const [a, b, r] of [[t.from, t.to, t.front + 0.7], [t.to, back, t.r + 0.7]]) { const l = steps(a, b, 3); for (let j = 0; j < l.length; j++) { const p = at(t, l[j], r); bar(w, [p[0], yC, p[1]], [p[0], yC + 0.75, p[1]], 0.02, metal); if (j) { const q = at(t, l[j - 1], r); for (const h of [0.4, 0.75]) bar(w, [q[0], yC + h, q[1]], [p[0], yC + h, p[1]], 0.018, metal); } } }

  // Скульптуры: наездница на колонне слева от входа и клоун у правого крыла
  { const e = tangent(t, t.open[1] - 9, t.front + 8.5), p = e.pt(0, 0, 0), g = ground(p[0], p[2]); lathe(parts.granite, p, g - 0.4, [[1.3, 0], [1.3, 0.7], [1, 0.75], [1, 0.95]], 4, stone); lathe(w, p, g + 0.5, [[0.62, 0], [0.5, 0.2], [0.44, 4.2], [0.62, 4.5], [0.75, 4.9]], 16, trim); block(e, w, -1.3, 1.3, g + 5.4, g + 5.7, -0.75, 0.75, trim);
    const y = g + 5.7, Q = (s: number, h: number, o: number) => e.pt(s, y + h, o); bar(w, Q(-0.75, 1.35, 0), Q(0.75, 1.5, 0), 0.32, bronze); bar(w, Q(0.65, 1.55, 0), Q(1.15, 2.25, 0), 0.19, bronze); bar(w, Q(1.1, 2.3, 0), Q(1.55, 2.05, 0), 0.13, bronze); bar(w, Q(-0.8, 1.5, 0), Q(-1.3, 1, 0), 0.07, bronze);
    for (const [s, q, o] of [[-0.6, -0.9, 0.2], [-0.5, -0.3, -0.2], [0.6, 1.1, 0.2], [0.65, 0.6, -0.2]]) { bar(w, Q(s, 1.3, o), Q((s + q) / 2 + 0.1, 0.65, o), 0.1, bronze); bar(w, Q((s + q) / 2 + 0.1, 0.65, o), Q(q, 0, o), 0.06, bronze); } figure(e, 0, 0, y + 1.6, 1.5, bronze, 0.9); }
  { const e = tangent(t, t.open[0] - 7, t.front + 2.2), p = e.pt(0, 0, 0), g = Math.max(ground(p[0], p[2]), H - 0.9); block(e, parts.granite, -1.8, 1.8, lowest, g + 0.5, -1.2, 1, stone); figure(e, 0.2, 0, g + 0.9, 1.9, bronze, -0.8); for (let k = 0; k < 14; k++) { const q = (v: number) => e.pt(-0.6 + Math.cos(v) * 0.7, g + 1.25 + Math.sin(v) * 0.7, 0.15); bar(w, q((k / 14) * 6.2832), q(((k + 1) / 14) * 6.2832), 0.07, bronze); } }
}
