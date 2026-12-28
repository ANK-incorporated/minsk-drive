import type { V2 } from './types';

// Откос между проспектом и парком от моста до круглых лестниц: парк ниже проспекта на восемь ступеней. Мелкая сетка рельефа его не знает.
// Файл отдельный и без зависимостей: им пользуется terrain.ts, а на высоту земли опирается всё остальное.
// Ось — двойная сплошная проспекта; s — метры вдоль неё от моста к площади Победы, o — вправо, к парку Горького. Мерки — со снимка Esri (07.06.2025).
const ZERO: V2 = [159.86, -62.47], D: V2 = [0.75552, -0.65512], N: V2 = [0.65512, 0.75552];
export const along: V2 = D;
/** Точка карты по пути s и отступу o. */
export const pt = (s: number, o: number): V2 => [ZERO[0] + D[0] * s + N[0] * o, ZERO[1] + D[1] * s + N[1] * o];
export const so = (x: number, z: number): V2 => { const a = x - ZERO[0], b = z - ZERO[1]; return [a * D[0] + b * D[1], a * N[0] + b * N[1]]; };
/** Перепад высот, м; середина круглой лестницы, радиусы: край площадки, внешняя стенка. */
export const DROP = 1.15, STAIR = { s: 147.25, o: 23.6, inner: 4.62, outer: 7.4 };
/** Дуга балюстрады у моста: четверть эллипса, t = 0 — у перил моста, 1 — у первой тумбы прямого участка. */
export const BOW = { s: 54.3, o: 16.8, a: 6.5, b: 7.9 };
const clamp = (v: number) => Math.max(0, Math.min(1, v));
let on = true;
/** В режиме «только дороги» лестниц нет, поэтому и откос не нужен. */
export const noFall = () => { on = false; };
/** На сколько земля в точке ниже, чем в сетке рельефа. */
export function fall(x: number, z: number) {
  const [s, q] = so(x, z), o = Math.abs(q); if (!on || s < 47.5 || s > 215 || o < 17.5 || o > 72) return 0;
  const far = 1 - clamp((o - 38) / 34), r = Math.hypot(s - STAIR.s, o - STAIR.o);
  if (r < STAIR.outer + 0.3) return o > 23.9 ? DROP * clamp((o - 23.9) / 0.4) : 0;
  if (s > STAIR.s) return DROP * clamp((o - 22.5) / 6.5) * (1 - clamp((s - 155) / 60)) * far;
  const d = s < BOW.s ? (Math.hypot((BOW.s - s) / (BOW.a + 0.3), Math.max(0, o - BOW.o) / (BOW.b + 0.3)) - 1) * 7 : o - 24.8;
  return DROP * clamp(d / 3) * clamp((s - 48) / 6) * far;
}
/** Самое длинное ребро земли, при котором откос не срезает угол; дальше от него — сколько угодно. */
export function fallStep(x: number, z: number) {
  const [s, q] = so(x, z), o = Math.abs(q), ds = Math.max(0, 47 - s, s - 158), dq = Math.max(0, 22 - o, o - 30); return 0.9 + 0.5 * Math.hypot(ds, dq);
}
