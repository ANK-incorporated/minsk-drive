import * as THREE from 'three';
import { Mesher, hash } from './geom';
import { placeAt } from './roadModel';
import type { V2 } from './types';

// Плитка Октябрьской площади: пёстрое серо-бежевое поле, две красные ленты поперёк площади и сетка квадратов с розетками.
// Рисунок снят со снимка Esri 07.06.2025: решётка подобрана по центрам 30 розеток (невязка в среднем 0,5 м, наибольшая 1,2), края лент ± 0,7 м.
// Устройство линий (красная 0,6 м с зелёной каймой по 0,3 м) и размер плиток — по панорамам 2026 года.

/** Край площади у дворца, домов и улицы Энгельса; у проспекта — по бордюру. У Энгельса заведён под асфальт: его слой лежит выше. */
const EDGE: V2[] = [[-352, 344.5], [-359, 340], [-366, 331.5], [-383, 309.5], [-394, 294], [-404, 284], [-430, 283], [-447.7, 291.7], [-458, 294.6], [-466, 320], [-505, 350], [-527, 362], [-554.4, 354.2], [-573.9, 330.6], [-598.9, 305.6], [-619.7, 283.3], [-628, 290.3], [-598.9, 322.2], [-571.1, 352.8], [-561.5, 366.5], [-567, 382.5], [-533.7, 425], [-541, 430], [-530, 451], [-516, 470], [-501, 480]];
const KERB_TO = 182.2; // путь участка prospekt-engelsa-kupaly, где плитка площади сменяется плиткой тротуара
/** Ленты: левый и правый край от проспекта вглубь; пятна — середины более яркой кладки. */
const BANDS: { a: V2[]; b: V2[]; spots: V2[] }[] = [
  { a: [[-377.2, 393.3], [-383, 386.5], [-397, 370], [-410, 354.5], [-430, 331], [-447.7, 315.7], [-458, 294.6]], b: [[-369.5, 385], [-375, 378.5], [-395, 355], [-407.5, 339], [-425, 320], [-440, 301.5], [-447.7, 291.7]], spots: [[-383, 375], [-399, 360], [-414.6, 343], [-428.3, 327], [-444, 304]] },
  { a: [[-473.4, 474], [-479.5, 466.5], [-520, 416.8], [-540, 392.6], [-552.6, 376.8], [-571.1, 352.8], [-598.9, 322.2], [-628, 290.3]], b: [[-465.5, 468], [-471.6, 460], [-506.3, 414.7], [-537, 375.5], [-554.4, 354.2], [-573.9, 330.6], [-598.9, 305.6], [-619.7, 283.3]], spots: [[-480, 458], [-494.7, 442], [-510.5, 421], [-524, 402], [-541, 384], [-555, 365], [-569.5, 345.8], [-586, 325], [-601, 307]] },
];
/** Решётка: середина первого квадрата, шаг вдоль ряда и между рядами; ряды — номера первого и последнего квадрата. */
const START: V2 = [-445.23, 334.31], ALONG: V2 = [15.187, 1.6], DOWN: V2 = [-1.6, 15.187];
const ROWS: [from: number, to: number][] = [[0, 0], [-1, 1], [-2, 2], [-3, 3], [-4, 2], [-3, 0], [-2, -1], [-1, -1]];

const C = (s: string) => new THREE.Color(s), FIELD = C('#ffffff'), RED = C('#f2b8a9'), DEEP = C('#ef9f8c'), GREEN = C('#d3e6c6');

/** Часть многоугольника по одну сторону линии x = at или z = at: k — ось, side — 1 оставить большее, −1 меньшее. */
function cut(ring: V2[], k: 0 | 1, at: number, side: 1 | -1): V2[] {
  const out: V2[] = [], put = (p: V2) => { const l = out[out.length - 1]; if (!l || Math.hypot(l[0] - p[0], l[1] - p[1]) > 1e-4) out.push(p); };
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length], a = (p[k] - at) * side, b = (q[k] - at) * side;
    if (a >= 0) put(p); if (a * b < 0) { const t = a / (a - b); put([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
  });
  if (out.length > 1 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) < 1e-4) out.pop();
  return out;
}

export function squareFloor(m: Mesher) {
  const kerb: V2[] = []; for (let s = 0; s < KERB_TO; s += 6) kerb.push(placeAt('prospekt-engelsa-kupaly', s, 'left', -0.2).p); kerb.push(placeAt('prospekt-engelsa-kupaly', KERB_TO, 'left', -0.2).p);
  // Поле — кусками по 12 м: длинные треугольники на склоне расходились между собой на сантиметры, и в щель было видно основу
  const field = [...kerb, ...EDGE], span = (k: 0 | 1) => [Math.min(...field.map((p) => p[k])), Math.max(...field.map((p) => p[k]))], [x0, x1] = span(0), [z0, z1] = span(1);
  for (let x = Math.floor(x0 / 12) * 12; x < x1; x += 12) {
    const strip = cut(cut(field, 0, x, 1), 0, x + 12, -1);
    for (let z = Math.floor(z0 / 12) * 12; z < z1; z += 12) { const piece = cut(cut(strip, 1, z, 1), 1, z + 12, -1); if (piece.length > 2) m.flat(piece, [], 0, FIELD); }
  }
  // Светлая полоса между западной лентой и цоколем дворца
  m.flat([[-619.7, 283.3], [-598.9, 305.6], [-573.9, 330.6], [-554.4, 354.2], [-537, 375.5], [-527, 375.3], [-600.8, 278.7]], [], 0, FIELD);
  for (const { a, b, spots } of BANDS) {
    m.flat([...a, ...b.slice().reverse()], [], 0, RED);
    for (const [x, z] of spots) m.flat(Array.from({ length: 14 }, (_, i): V2 => { const r = 2.6 + hash(x + i * 3.7) * 1.1; return [x + Math.sin(i * 0.4488) * r, z + Math.cos(i * 0.4488) * r]; }), [], 0, DEEP);
    // Узкая светлая полоса в метре от каждого края
    for (const [line, to] of [[a, b], [b, a]]) m.ribbon(line.map((p, i): V2 => { const q = to[Math.min(to.length - 1, i)], l = Math.hypot(q[0] - p[0], q[1] - p[1]); return [p[0] + (q[0] - p[0]) / l, p[1] + (q[1] - p[1]) / l]; }), 0.3, 0, FIELD, false);
  }
  const at = (i: number, j: number): V2 => [START[0] + ALONG[0] * i + DOWN[0] * j, START[1] + ALONG[1] * i + DOWN[1] * j];
  // Стороны квадратов, каждая один раз: сперва вся зелёная кайма, потом красные линии и розетки поверх
  const sides = new Map<string, [V2, V2]>(), cells: V2[] = [];
  ROWS.forEach(([from, to], j) => { for (let i = from; i <= to; i++) { cells.push(at(i, j)); const c = [[i - 0.5, j - 0.5], [i + 0.5, j - 0.5], [i + 0.5, j + 0.5], [i - 0.5, j + 0.5]]; for (const [p, q] of [[0, 1], [3, 2], [0, 3], [1, 2]]) sides.set([...c[p], ...c[q]].join(), [at(c[p][0], c[p][1]), at(c[q][0], c[q][1])]); } });
  for (const [w, tone] of [[1.2, GREEN], [0.6, RED]] as const) for (const [p, q] of sides.values()) {
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]), d: V2 = [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; m.quad((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, d, l + w, w, 0, tone);
  }
  // Розетка — двенадцать лучей с каймой и сердцевина. Простая намеренно: их тридцать, а у телефона при загрузке нет запаса памяти
  const star = ([x, z]: V2, out: number, inn: number, tone: THREE.Color) => m.flat(Array.from({ length: 24 }, (_, i): V2 => { const r = i % 2 ? inn : out, t = i * 0.2618 + 0.105; return [x + Math.sin(t) * r, z + Math.cos(t) * r]; }), [], 0, tone);
  const core = ([x, z]: V2) => m.flat(Array.from({ length: 6 }, (_, i): V2 => [x + Math.sin(i * 1.0472) * 1.05, z + Math.cos(i * 1.0472) * 1.05]), [], 0, DEEP);
  for (const c of cells) { star(c, 3.3, 2, GREEN); star(c, 2.9, 1.35, RED); core(c); }
}

/** Пёстрая мелкая плитка 20 × 10 см, 5,12 м на картинку: серая с бежевыми скоплениями. */
export function squareTiles() {
  const n = 512, el = document.createElement('canvas'); el.width = el.height = n; const g = el.getContext('2d')!;
  g.fillStyle = '#77736b'; g.fillRect(0, 0, n, n);
  // Плавное пятно с периодом картинки: где бежевых плиток больше
  const cell = (i: number, j: number, k: number) => hash(((i + k) % k) * 7.13 + ((j + k) % k) * 31.7 + k), smooth = (x: number, y: number, k: number) => {
    const u = (x / n) * k, v = (y / n) * k, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, s = (t: number) => t * t * (3 - 2 * t), p = s(a), q = s(b);
    return (cell(i, j, k) * (1 - p) + cell(i + 1, j, k) * p) * (1 - q) + (cell(i, j + 1, k) * (1 - p) + cell(i + 1, j + 1, k) * p) * q; };
  for (let j = 0; j < 51; j++) for (let i = 0; i < 26; i++) {
    const x = i * 20 + (j % 2) * 10, y = j * 10.04, h = hash(i * 3.7 + j * 91.3), beige = smooth(x % n, y, 9) * 0.75 + h * 0.45 > 0.66, v = hash(i * 17.9 + j * 5.3) * 22, c = beige ? [176 + v, 166 + v, 146 + v] : [138 + v, 137 + v, 133 + v];
    for (const q of [x, x - 520]) { g.fillStyle = `rgb(${c.join()})`; g.fillRect(q + 0.5, y + 0.5, 19, 9); }
  }
  const t = new THREE.CanvasTexture(el); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.repeat.setScalar(1 / 5.12); t.rotation = -0.698; return t;
}

/** Газоны между площадью и стоянкой улицы Энгельса (Esri 07.06.2025, ± 0,4 м). Лежат поверх плитки: основа тротуаров участка закрывает газоны карты. */
const LAWNS: V2[][] = [
  [[-636, 302.6], [-633.5, 301.2], [-605.6, 335.7], [-607.4, 337.5]], [[-606.3, 338.3], [-604.9, 336.8], [-595.7, 346.7], [-597.1, 348.5]], [[-596.8, 349.6], [-594.9, 348.2], [-586.5, 358.5], [-588, 359.6]],
  [[-587.2, 361.4], [-585, 359.9], [-571.4, 375.8], [-573.6, 377.6]], [[-567.4, 383.7], [-565.3, 382.6], [-533.7, 424.2], [-536.8, 426.3]],
  [[-630.2, 299.6], [-625, 294.5], [-605.2, 317.7], [-610.4, 321.3]], [[-609.6, 324.3], [-604.1, 319.5], [-596, 328], [-601.2, 332.7]], [[-600.5, 333.8], [-595.3, 329.8], [-586.1, 339], [-591.6, 343.8]],
  [[-590.2, 346.3], [-585, 341.9], [-575.5, 352.9], [-581.3, 356]], [[-581.7, 357.4], [-576.2, 353.3], [-568.8, 360.3], [-574.7, 365.1]], [[-573.6, 367.3], [-567, 361.8], [-561.5, 368], [-568.1, 373.2]],
];
/** Стеклянные световые фонари в четырёх из этих газонов; высота не видна, принята 0,3 м. */
const SKYLIGHTS: V2[][] = [
  [[-605.2, 323.9], [-602.3, 321.7], [-598.6, 325.4], [-602.3, 328.7]], [[-596, 336.4], [-592, 333.1], [-588.7, 337.1], [-593.5, 340.1]],
  [[-586.9, 347.4], [-582.8, 344.1], [-579.5, 348.2], [-583.5, 351.1]], [[-577.7, 359.2], [-573.6, 355.9], [-569.6, 359.9], [-574, 362.9]],
];
export const squareLawns = (m: Mesher) => LAWNS.forEach((r) => m.flat(r, [], 0, C('#a9cf6e')));

/** «Начало дорог Беларуси» в карте — куб 4,3 м в пяти метрах от места; номера обеих его частей. */
export const ZERO_KM = new Set([1149985543, 1149737480]);
const ZERO: V2 = [-433.8, 416.1]; // середина по снимку, ± 0,3 м
/** Низкая каменная пирамидка (и в той же сетке — световые фонари у Энгельса): тёмная плита, светлый камень, тёмная пологая крышка. Высота и доли — по панораме на глаз (рядом стоят люди), ± 0,15 м. Возвращает её углы. */
export function buildZeroKm(scene: THREE.Scene): V2[] {
  const m = new Mesher(), a = 0.703, dark = C('#3b3a38'), warm = C('#b39a78'), sq = (r: number): V2[] => [[-r, -r], [r, -r], [r, r], [-r, r]].map(([x, z]) => [ZERO[0] + Math.cos(a) * x + Math.sin(a) * z, ZERO[1] - Math.sin(a) * x + Math.cos(a) * z]);
  const step = (r0: number, y0: number, r1: number, y1: number, tone: THREE.Color) => { const p = sq(r0), q = sq(r1); p.forEach((_, i) => { const j = (i + 1) % 4; m.wall(p[j], p[i], y0, q[j], q[i], y1, tone); }); };
  step(1.8, 0, 1.8, 0.14, dark); m.flat(sq(1.8), [], 0.14, dark); step(1.25, 0.14, 1.05, 0.62, warm); m.flat(sq(1.5), [], 0.62, dark, false); step(1.5, 0.62, 1.5, 0.68, dark); step(1.5, 0.68, 0.1, 0.95, dark); m.flat(sq(0.1), [], 0.95, dark);
  for (const r of SKYLIGHTS) { r.forEach((p, i) => m.wall(r[(i + 1) % 4], p, 0, r[(i + 1) % 4], p, 0.3, C('#8d8f8c'))); m.flat(r, [], 0.3, C('#a9b6b5')); }
  const o = new THREE.Mesh(m.geometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4 })); o.castShadow = o.receiveShadow = true; scene.add(o); return sq(1.8);
}
