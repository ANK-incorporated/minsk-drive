import * as THREE from 'three';
import { Edge, lite, quad } from './facade';
import type { Mesher } from './geom';
import { label, parts, shade } from './passportLook';
import type { V2 } from './types';

// Объёмный декор: бруски, точёные детали, статуи и здание-«храм» с колоннадами по торцам.
type P3 = [number, number, number];
const UNIT: V2[] = [[0, 0], [1, 0], [1, 1], [0, 1]];

/** Брусок с задней стенкой: колонны, парапеты. */
export function block(e: Edge, m: Mesher, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, c: THREE.Color) {
  e.box(m, s0, s1, y0, y1, o0, o1, c);
  quad(m, [e.pt(s0, y0, o0), e.pt(s1, y0, o0), e.pt(s1, y1, o0), e.pt(s0, y1, o0)], [-e.n[0], 0, -e.n[1]], c, [[s0 / 3, y0 / 3], [s1 / 3, y0 / 3], [s1 / 3, y1 / 3], [s0 / 3, y1 / 3]]);
}
/** Тонкий прямой прут между двумя точками. */
export function bar(m: Mesher, a: P3, b: P3, r: number, c: THREE.Color) {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), x = new THREE.Vector3(0, 1, 0).cross(d);
  if (x.lengthSq() < 1e-4) x.set(1, 0, 0); x.normalize(); const y = d.clone().cross(x);
  for (const [n, t] of [[x, y], [y, x], [x.clone().negate(), y], [y.clone().negate(), x]]) {
    const p = (q: P3, k: number): P3 => [q[0] + (n.x + t.x * k) * r, q[1] + (n.y + t.y * k) * r, q[2] + (n.z + t.z * k) * r];
    quad(m, [p(a, -1), p(b, -1), p(b, 1), p(a, 1)], [n.x, n.y, n.z], c, [[0, 0], [1, 0], [1, 1], [0, 1]]);
  }
}
/** Точёная деталь: профиль [радиус, высота] вокруг вертикальной оси. */
export function lathe(m: Mesher, [x, , z]: P3, y: number, prof: V2[], n: number, c: THREE.Color, k = 1) {
  if (lite.on) { // издалека: меньше граней, без мелких изломов профиля
    if (Math.max(...prof.map((p) => p[0])) * k < 0.2) return;
    n = Math.max(6, Math.ceil(n / 3)); let last = prof[0]; prof = prof.filter((p, i) => { if (i && i < prof.length - 1 && Math.hypot(p[0] - last[0], p[1] - last[1]) * k < 0.5) return false; last = p; return true; });
  }
  const q = (r: number, a: number): V2 => [x + Math.cos((a / n) * 6.28319) * r * k, z + Math.sin((a / n) * 6.28319) * r * k];
  for (let i = 1; i < prof.length; i++) for (let j = 0; j < n; j++) { const [r0, y0] = prof[i - 1], [r1, y1] = prof[i]; m.wall(q(r0, j), q(r0, j + 1), y + y0 * k, q(r1, j), q(r1, j + 1), y + y1 * k, c); }
}
/** Каменный шпиль-пинакль на балюстраде. */
export const pinnacle = (m: Mesher, p: P3, y: number, c: THREE.Color) => lathe(m, p, y, [[0.42, 0], [0.42, 0.5], [0.28, 0.56], [0.15, 0.85], [0.35, 1.3], [0.3, 1.6], [0.12, 1.95], [0.18, 2.1], [0.07, 2.35], [0.11, 2.55], [0.02, 3]], 8, c);
const BODY: V2[] = [[0.17, 0], [0.18, 0.08], [0.13, 0.42], [0.12, 0.55], [0.16, 0.74], [0.13, 0.82], [0.045, 0.84], [0.05, 0.87], [0.075, 0.92], [0.06, 0.98], [0.01, 1]];
/** Фигура в плаще; lean — рука, поднятая в сторону. */
export function figure(e: Edge, s: number, o: number, y: number, h: number, c: THREE.Color, lean = 0, m = parts.wall) {
  lathe(m, e.pt(s, 0, o), y, BODY, 9, c, h);
  if (lean) { const a = Math.sign(lean); quad(m, [e.pt(s + a * 0.1 * h, y + 0.72 * h, o + 0.02), e.pt(s + a * 0.12 * h, y + 0.8 * h, o + 0.02), e.pt(s + a * 0.3 * h, y + (0.8 + lean * a * 0.2) * h, o + 0.05), e.pt(s + a * 0.29 * h, y + (0.73 + lean * a * 0.2) * h, o + 0.05)], [e.n[0], 0, e.n[1]], c, UNIT); }
}
/** Коринфская колонна: база, ствол с сужением, капитель с двумя рядами листьев. */
export function column(e: Edge, s: number, o: number, y: number, H: number, r: number, c: THREE.Color) {
  const m = parts.wall, p = e.pt(s, 0, o), t = H - r * 2.1;
  block(e, m, s - r * 1.35, s + r * 1.35, y, y + 0.22, o - r * 1.35, o + r * 1.35, c);
  lathe(m, p, y, [[r * 1.3, 0.22], [r * 1.32, 0.42], [r * 1.08, 0.5], [r * 1.16, 0.66], [r, 0.74], [r * 0.99, H * 0.35], [r * 0.85, t - 0.12], [r * 0.95, t - 0.06], [r * 0.95, t], [r * 0.8, t + 0.02], [r * 0.86, t + r * 1.2], [r * 1.2, H - 0.22]], 18, c);
  for (const [n, y0, h, d] of [[8, 0.05, 0.75, 0], [8, 0.62, 0.8, 0.5]]) for (let k = 0; k < n; k++) {
    const a = ((k + d) / n) * 6.28319, x = [Math.cos(a), Math.sin(a)], w = r * 0.3, P = (R: number, q: number, v: number): P3 => [p[0] + x[0] * R - x[1] * q, y + t + v * r, p[2] + x[1] * R + x[0] * q];
    quad(m, [P(r * 0.92, -w, y0), P(r * 0.92, w, y0), P(r * 1.02, w, y0 + h * 0.75), P(r * 1.02, -w, y0 + h * 0.75)], [x[0], 0, x[1]], c, UNIT);
    quad(m, [P(r * 1.02, -w, y0 + h * 0.75), P(r * 1.02, w, y0 + h * 0.75), P(r * 1.32, w * 0.5, y0 + h), P(r * 1.32, -w * 0.5, y0 + h)], [x[0] * 0.6, -0.8, x[1] * 0.6], c, UNIT);
    quad(m, [P(r * 1.32, -w * 0.5, y0 + h), P(r * 1.32, w * 0.5, y0 + h), P(r * 0.95, w, y0 + h * 0.95), P(r * 0.95, -w, y0 + h * 0.95)], [0, 1, 0], c, UNIT);
  }
  block(e, m, s - r * 1.3, s + r * 1.3, y + H - 0.22, y + H, o - r * 1.3, o + r * 1.3, c);
}

/** Прямоугольный храм: контур OSM — линия колонн, стены стоят глубже. front — торец со скульптурами. */
export interface Temple { front: number; porch: number; inset: number; columns: number; height: number; entablature: number; slope: number; gables: number[]; gableWidth: number; title?: string }

/** Стены внутри колоннады. Рёбра 0 и 2 контура — длинные. */
export function templeWalls(outer: V2[], t: Temple): V2[] {
  const e = new Edge(outer[0], outer[1]), W = new Edge(outer[1], outer[2]).len, L = e.len, at = (s: number, o: number): V2 => { const q = e.pt(s, 0, -o); return [q[0], q[2]]; };
  return [at(t.porch, t.inset), at(L - t.porch, t.inset), at(L - t.porch, W - t.inset), at(t.porch, W - t.inset)];
}

/** Ступени торца: высота каждой и её отступ от стены, пока лестница не дойдёт до земли. */
function treads(e: Edge, H: number, ground: (x: number, z: number) => number) {
  const out: { y: number; o: number }[] = [];
  for (let k = 0, y = H - 0.155; k < 40; k++, y -= 0.155) { const o = 0.9 + k * 0.34, q = e.pt(e.len / 2, 0, o + 0.3); if (y < ground(q[0], q[2]) - 0.1) break; out.push({ y, o }); }
  return out;
}
/** Контур для столкновений: стилобат вместе со ступенями. */
export function templeOutline(outer: V2[], H: number, ground: (x: number, z: number) => number): V2[] {
  const e = new Edge(outer[0], outer[1]), W = new Edge(outer[1], outer[2]).len, [near, far] = [3, 1].map((i) => { const t = treads(new Edge(outer[i], outer[(i + 1) % 4]), H, ground); return Math.max(2.6, t.length ? t[t.length - 1].o + 0.34 : 0); });
  return ([[-near, 1], [e.len + far, 1], [e.len + far, -W - 1], [-near, -W - 1]] as V2[]).map(([s, o]) => { const q = e.pt(s, 0, o); return [q[0], q[2]]; });
}

export function buildTemple(outer: V2[], t: Temple, H: number, colors: Record<string, string>, ground: (x: number, z: number) => number) {
  const E = outer.map((a, i) => new Edge(a, outer[(i + 1) % 4])), w = parts.wall, col = (k: string) => new THREE.Color(colors[k]), trim = col('trim'), light = col('light'), stone = col('plinth'), tread = stone.clone().lerp(new THREE.Color('#ffffff'), 0.35), roof = col('roof'), statue = new THREE.Color('#eeebe2'), dark = new THREE.Color('#4b4334');
  const yA = H + t.height, yC = yA + t.entablature, OUT = 1, at = (e: Edge, s: number, o: number) => { const q = e.pt(s, 0, o); return ground(q[0], q[2]); };
  E.forEach((e, i) => {
    const L = e.len, end = i % 2 === 1, low = Math.min(at(e, 0, 1), at(e, L, 1)) - 0.6, uv = (d: number): V2[] => [[0, 0], [L / 0.6, 0], [L / 0.6 - d, 1], [d, 1]];
    // Стилобат и ступени по торцам
    e.box(parts.granite, -0.9, L + 0.9, low, H - 0.12, -1, 0.9, stone); block(e, parts.granite, -1, L + 1, H - 0.12, H, -t.porch - 0.5, 1, stone);
    if (end) {
      for (const { y, o } of treads(e, H, ground)) { e.box(parts.granite, 3, L - 3, low - 1, y, o, o + 0.34, stone); e.front(parts.granite, 3, L - 3, y - 0.05, y, o + 0.35, tread); e.cap(parts.granite, 3, L - 3, y + 0.004, o, o + 0.35, 1, tread); }
      for (const [a, b] of [[-0.9, 3], [L - 3, L + 0.9]]) block(e, parts.granite, a, b, low, H, 0.8, 2.6, stone);
      for (let k = 0; k < t.columns; k++) column(e, 1 + ((L - 2) * k) / (t.columns - 1), -1, H, t.height, 0.78, trim);
      e.cap(w, 0, L, yA + 0.5, -t.porch - 0.6, -1.5, -1, light); // потолок портика
      shade(e, 0, L, H, H + 0.8, -t.porch + 0.06, 0.35, 'bottom');
    } else for (const s of [5.1, L - 5.1]) if (t.porch > 5) column(e, s - (s < L / 2 ? 0 : 0), -1, H, t.height, 0.78, trim);
    // Антаблемент: архитрав, фриз, зубцы, карниз
    block(e, w, -0.15, L + 0.15, yA, yA + t.entablature * 0.4, -1.7, 0.05, trim); block(e, w, -0.2, L + 0.2, yA + t.entablature * 0.4, yC - 0.5, -1.7, 0.15, light); e.box(w, -0.3, L + 0.3, yA + t.entablature * 0.38, yA + t.entablature * 0.45, 0, 0.3, trim);
    for (let s = 0; s < L; s += 0.72) e.box(w, s, s + 0.36, yC - 0.72, yC - 0.42, 0.1, 0.65, trim);
    block(e, w, -OUT, L + OUT, yC - 0.42, yC, -1.7, OUT, trim); shade(e, 0, L, yC - 1.3, yC - 0.45, 0.18, 0.5);
    // Скат крыши над длинной стороной
    const half = E[1].len / 2;
    if (!end) quad(parts.roof, [e.pt(-OUT, yC, OUT), e.pt(L + OUT, yC, OUT), e.pt(L + OUT, yC + (half + OUT) * t.slope, -half), e.pt(-OUT, yC + (half + OUT) * t.slope, -half)], [e.n[0] * t.slope, 1, e.n[1] * t.slope], roof, uv(0));
    else pediment(e, i === t.front);
    if (!end) for (const s of t.gables) { // боковые щипцы
      const h = t.gableWidth / 2, rise = h * 0.46, D = rise / t.slope, y = yC, P = (a: number, v: number, o: number) => e.pt(s + a, y + v, o), n: P3 = [e.n[0], 0, e.n[1]];
      quad(w, [P(-h, 0, 0.2), P(h, 0, 0.2), P(0, rise, 0.2), P(0, rise, 0.2)], n, light, UNIT);
      for (const k of [-1, 1]) {
        quad(parts.roof, [P(k * (h + 0.3), 0, 0.95), P(k * (h + 0.3), 0, 0.9), P(0, rise + 0.14, OUT - D - 0.4), P(0, rise + 0.14, 0.95)], [e.u[0] * k * 0.46, 1, e.u[1] * k * 0.46], roof, UNIT);
        quad(w, [P(k * (h + 0.3), -0.02, 0.93), P(k * (h - 0.6), -0.02, 0.93), P(0, rise - 0.36, 0.93), P(0, rise + 0.12, 0.93)], n, trim, UNIT); quad(w, [P(k * (h - 0.6), 0, 0.93), P(k * (h - 0.6), 0, 0.2), P(0, rise - 0.36, 0.2), P(0, rise - 0.36, 0.93)], [0, -1, 0], trim, UNIT);
      }
      e.front(w, s - 0.45, s + 0.45, y + rise * 0.3, y + rise * 0.3 + 0.9, 0.22, dark);
    }
  });

  function pediment(e: Edge, sculpted: boolean) {
    const L = e.len, mid = L / 2, half = mid + OUT, rise = half * t.slope, a = L * 0.2, b = rise * 0.66, n: P3 = [e.n[0], 0, e.n[1]], FACE = -0.5, BACK = -2.4;
    const rake = (x: number) => (half - Math.abs(x)) * t.slope, arch = (x: number) => (Math.abs(x) < a ? b * Math.sqrt(1 - (x / a) ** 2) : 0), P = (x: number, v: number, o: number) => e.pt(mid + x, yC + v, o), N = 40;
    for (let k = 0; k < N; k++) {
      const x0 = -mid + (L * k) / N, x1 = -mid + (L * (k + 1)) / N;
      quad(w, [P(x0, arch(x0), FACE), P(x1, arch(x1), FACE), P(x1, rake(x1), FACE), P(x0, rake(x0), FACE)], n, light, [[x0 / 3, 0], [x1 / 3, 0], [x1 / 3, 1], [x0 / 3, 1]]);
    }
    for (let k = 0; k < 28; k++) { // архивольт из клиньев и свод ниши
      const T = (j: number, f: number): V2 => { const q = Math.PI * (1 - j / 28); return [Math.cos(q) * a * f, Math.sin(q) * b * f]; }, [p, q, r, s] = [T(k, 1), T(k + 1, 1), T(k + 1, 1.16), T(k, 1.16)], c = k % 2 ? trim : light.clone().multiplyScalar(0.9);
      quad(w, [P(...p, FACE + 0.12), P(...q, FACE + 0.12), P(...r, FACE + 0.12), P(...s, FACE + 0.12)], n, c, UNIT);
      quad(w, [P(...p, FACE + 0.12), P(...q, FACE + 0.12), P(...q, BACK), P(...p, BACK)], [0, -1, 0], light, UNIT); quad(w, [P(p[0], 0, BACK), P(q[0], 0, BACK), P(...q, BACK), P(...p, BACK)], n, dark, UNIT);
    }
    for (const k of [-1, 1]) { // наклонный карниз
      const F = (x: number, d: number, o: number) => P(k * x, (half - x) * t.slope - d, o);
      quad(w, [F(half, 0, OUT), F(0, 0, OUT), F(0, 0.5, OUT), F(half - 1.4, 0.5, OUT)], n, trim, UNIT); quad(w, [F(half - 1.4, 0.5, OUT), F(0, 0.5, OUT), F(0, 0.5, FACE), F(half - 1.4, 0.5, FACE)], [0, -1, 0], trim, UNIT);
      for (let x = 0.4; x < half - 3; x += 0.72) { const y = yC + (half - x) * t.slope - 0.85, s = mid + k * x; e.box(w, s - 0.18, s + 0.18, y, y + 0.34, FACE, FACE + 0.55, trim); }
    }
    const top = yC + rise; block(e, w, mid - 0.9, mid + 0.9, top - 0.5, top + 0.9, -1.4, 0.4, trim);
    if (!sculpted) return;
    figure(e, mid, -0.5, top + 0.9, 3.3, statue, 0.9);
    for (const k of [-1, 1]) { const s = mid + k * (mid - 1.3); block(e, w, s - 1.5, s + 1.5, yC - 0.1, yC + 1.1, -2, 0.5, trim); figure(e, s - k * 0.7, -0.6, yC + 1.1, 2.3, statue, -k * 0.6); figure(e, s + k * 0.5, -0.8, yC + 1.1, 3.3, statue, k * 0.5); }
    for (const [x, h] of [[-6.2, 1.5], [-4.8, 2], [-3.5, 2.7], [-2.4, 3.1], [-1.3, 3.4], [1.3, 3.4], [2.4, 3.1], [3.6, 2.7], [5, 1.9], [6.3, 1.4]]) figure(e, mid + (x * a) / 8.1, -1.1, yC, (h * b) / 4.3, statue, x > 4 ? 0.4 : x < -4 ? -0.4 : 0);
    lathe(w, e.pt(mid, 0, -1.1), yC, [[0.75, 0], [0.75, 0.9], [0.35, 1], [0.75, 1.7], [0.8, 2.5], [0.45, 3.3], [0.02, 3.5]], 12, statue, b / 4.3);
    if (t.title) label(e, mid - L * 0.29, mid + L * 0.29, yA + t.entablature * 0.42, yC - 0.62, 0.17, t.title);
  }
}
