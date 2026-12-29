import * as THREE from 'three';
import type { Mesher } from './geom';
import { registerPath } from './lines';
import { arrow } from './roadMarks';
import { JUNCTIONS, KT, locate } from './roadModel';
import { axisPoint } from './streetMarks';
import type { Move } from './survey';
import { alongTram } from './tram';
import type { V2 } from './types';

/**
 * Разметка перекрёстка проспекта Независимости с улицами Козлова и Машерова.
 * Места линий — снимок Esri 07.06.2025 (точность около 0,3 м); ритм штрихов и зигзаги — снимок с беспилотника 2018 года;
 * вид — панорамы 2026 года. Координаты: t вдоль трамвая от Машерова к Козлова, o вправо (KT в src/roadModel.ts).
 */
const inRing = (x: number, z: number, r: V2[]) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > z !== r[j][1] > z && x < ((r[j][0] - r[i][0]) * (z - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
const toKT = (x: number, z: number): V2 => { const a = x - 554.99, b = z + 553.98; return [a * 0.78904 + b * 0.61434, b * 0.78904 - a * 0.61434]; };
/** Перекрёстки, где вся разметка задана по замеру. */
const KNOWN = JUNCTIONS.filter((j) => ['kozlova-masherova', 'voyskovy-frunze', 'kommunisticheskaya-povorot', 'proezd-38-frunze', 'rumyanceva-zapad', 'kommunisticheskaya-krasnaya', 'prospekt-kupaly'].includes(j.id)).map((j) => j.outer);
const WHOLE = new Set(['kommunisticheskaya-reka', 'kommunisticheskaya-krasnaya', 'kommunisticheskaya-sz', 'krasnaya', 'frunze-sz', 'frunze-yuv', 'proezd-doma-38', 'bronevoy']);
/** Первомайская: начало прямой, её направление и длина (системы pea, pec, peb в src/streetMarks.ts). */
const PERVO = [[380, 631.5, 0.7708, -0.6371, 290], [602.5, 447.6, 0.798, -0.6027, 49], [640.3, 419.05, 0.8441, -0.5362, 75]];
/** Место перекрёстка и подъездов к нему: здесь разметка по общим правилам не рисуется. margin — запас вбок, м (для знаков). */
export function atKozlova(x: number, z: number, margin = 0) {
  // Войсковый переулок от Фрунзе до края карты тоже обследован целиком (src/streetMarks.ts): s вдоль переулка, c вправо
  const s = (x - 643.1) * 0.771 - (z + 35.1) * 0.637, c = (x - 643.1) * 0.637 + (z + 35.1) * 0.771; if (((s > -236 && s < -5) || (s > 5 && s < 60)) && c > -7.5 - margin && c < 5 + margin) return true;
  // Коммунистическая от Красной до края карты на северо-западе: u вдоль улицы, w вправо
  const u = (x + 19.82) * -0.749 - (z + 487.81) * 0.6626, w = (x + 19.82) * 0.6626 - (z + 487.81) * 0.749; if (u > -4 && u < 215 && w > -3 - margin && w < 11 + margin) return true;
  // Фрунзе от участка frunze-yuv до Первомайской и устье Броневого переулка: f вдоль улицы, e вправо к парку
  const f = (x - 502.48) * 0.5398 + (z - 184.94) * 0.8418, e = (z - 184.94) * 0.5398 - (x - 502.48) * 0.8418; if (f > -2 && f < 259 && e > -6 - margin && e < 4 + margin || f > 78 && f < 90 && e > -16 && e < 0) return true;
  // Броневой переулок от перехода у Фрунзе до края карты: b вдоль переулка, h вправо
  const b = (x - 547.76) * 0.76837 - (z - 258.56) * 0.64, h = (x - 547.76) * 0.64 + (z - 258.56) * 0.76837; if (b > 5 && b < 200 && h > -6 - margin && h < 4.5 + margin) return true;
  // Первомайская до края карты вместе с перекрёстком Фрунзе: три прямые вдоль путей, поперёк от бордюра до бордюра
  for (const [ax, az, cx, cz, l] of PERVO) { const p = (x - ax) * cx + (z - az) * cz, q = (z - az) * cx - (x - ax) * cz; if (p > -1 && p < l && q > -13 - margin && q < 9.6 + margin) return true; }
  // Участки, где разметка и знаки заданы по замеру целиком; запас вбок — поперёк обеих улиц
  const own = (a: number, b: number) => WHOLE.has(locate(a, b)?.id ?? '');
  if (x > -20 && x < 215 && z < -230 && z > -620 || x > 300 && x < 520 && z > -200 && z < 200) { if (own(x, z) || (margin > 0 && [[0.77, -0.63], [-0.77, 0.63], [0.83, -0.55], [-0.83, 0.55], [0.65, 0.76], [-0.65, -0.76]].some(([a, b]) => own(x + a * margin, z + b * margin)))) return true; }
  const [t, o] = toKT(x, z);
  return (t > 1 && t < 146 && o > -18 - margin && o < 17.3 + margin) || KNOWN.some((ring) => inRing(x, z, ring)
    || (margin > 0 && [0, 1, 2, 3, 4, 5, 6, 7].some((k) => inRing(x + Math.cos((k * Math.PI) / 4) * margin, z + Math.sin((k * Math.PI) / 4) * margin, ring))));
}

/** Точка на проспекте: s от стоп-линии со стороны площади (на прямой между стоп-линиями), o вправо. */
const AV = (s: number, o: number): V2 => [591.85 + 0.5835 * s + 0.8121 * o, -488.8 - 0.8121 * s + 0.5835 * o];
/** Концы полос на участках проспекта: s от узла. */
const IN = (s: number, o: number) => axisPoint('prospekt-pobedy-sv', 179 + s, o), OUT = (s: number, o: number) => axisPoint('prospekt-kozlova-sv', s, o);

/** Направляющие 1.7 (0,5 через 0,5). Через проспект — вдоль улиц; вдоль проспекта — с разрывом на трамвайном полотне. */
const GUIDES: V2[][] = [
  [KT(49, -7.8), KT(59, -8.25), KT(70, -9.15), KT(83, -10.1), KT(91, -10.6)], [KT(49, -11.3), KT(64, -13.05), KT(80, -14), KT(91, -14.2)],
  [KT(49, 8.9), KT(59, 8.7), KT(62, 8.5), KT(75, 7.9), KT(84, 7.2), KT(91, 6.7)], [KT(49, 12.95), KT(60, 12.3), KT(70, 11.4), KT(78, 10.85), KT(91, 9.7)],
  // Проспект: к площади (линия автобусной полосы, две линии полос), осевая, от площади
  [AV(5.5, -8.6), AV(15, -8.5), AV(26, -8.6)], [IN(1.5, -5.97), AV(15, -5.7), AV(26, -5.95)], [IN(1.5, -3.22), AV(12, -2.85), AV(26, -2.9)],
  [AV(4.5, 0.4), AV(10, 0.65), AV(26, 0.8)], [IN(0.5, 3.27), AV(12, 3.75), AV(26, 4)], [IN(0.5, 6.02), AV(17, 6.7), AV(26, 6.8)], [IN(0.5, 8.73), AV(12, 9.2), AV(26, 9.55)],
  [AV(32.8, -8.6), AV(42, -8.6), AV(50, -8.75), OUT(0, -8.83)], [AV(32.8, -5.85), AV(42, -5.85), AV(50, -5.95), OUT(0, -6.05)], [AV(32.8, -2.9), AV(42, -3.05), AV(50, -3.15), OUT(0, -3.3)],
  [AV(32.8, 0.85), AV(42, 0.9), AV(48, 0.75), OUT(-4.5, 0)], [AV(32.8, 4.1), AV(42, 4.1), AV(50, 3.9), OUT(-3, 3.3)], [AV(32.8, 7), AV(42, 6.9), AV(50, 6.65), OUT(-3, 6.05)], [AV(32.8, 9.8), AV(45, 9.9), OUT(-5.2, 8.78)],
];
/** Сплошные: точки и вид для правил. */
const SOLID: [V2[], 'solid' | 'bus'][] = [
  [[KT(18, 8.7), KT(37.9, 8.8)], 'solid'], [[KT(18, 12.45), KT(37.9, 12.75)], 'solid'],
  [[KT(102.8, -14.05), KT(122.8, -14)], 'solid'], [[KT(102.8, -10.6), KT(122.8, -10.6)], 'solid'],
  [[IN(0, -8.73), AV(5, -8.65)], 'bus'], [[OUT(-5, 8.78), OUT(0, 8.78)], 'bus'],
];
/** Короткие продолжения двойной осевой за стоп-линии. */
const DOUBLE: V2[][] = [[IN(0, 0), AV(4, 0.35)], [OUT(-4, 0), OUT(0, 0)]];
/** Прерывистые между полосами: [начало, конец по t, o в начале, o в конце, первый штрих, длина, шаг]. */
const LANES: [number, number, number, number, number, number, number][] = [
  [1, 42, -8.35, -7.75, 6.5, 2.2, 8.05], [1, 42, -12.1, -11.2, 1.2, 2.2, 7.8], // Машерова, от перекрёстка
  [1, 17, 8.55, 8.7, 1.7, 6.3, 8.1], [1, 17, 12.3, 12.45, 1.7, 6.3, 8.1], // Машерова, к перекрёстку
  [124, 139, -14, -13.95, 124.3, 6, 8], [124, 139, -10.6, -10.5, 124.3, 6, 8], // Козлова, к перекрёстку; дальше — KOZLOVA
  [100, 146, 6.35, 6.35, 101.4, 2.2, 7.75], [100, 146, 9.35, 9.3, 101.4, 2.2, 7.75], // Козлова, от перекрёстка
];
/** Стоп-линии: t, от и до по o. Последние две — для трамвая, поперёк левого пути Козлова. */
const STOPS: [number, number, number][] = [[38.1, 5, 16.4], [102.6, -17.1, -7.3], [102.9, -3.5, -0.9], [122.1, -3.5, -0.9]];
/** Ряды поперёк улицы: t на оси трамвая, наклон, куски по o, размер метки вдоль и поперёк улицы. Прерывистые — переход, квадраты — велопереезд. */
const M: V2[] = [[-15.1, 2], [5.6, 16.4]], K: V2[] = [[-17.1, -7], [-3.4, 12.7]];
const ROWS: { t: number; lean: number; at: V2[]; size: V2 }[] = [
  { t: 43.35, lean: -0.025, at: M, size: [0.2, 0.42] }, { t: 46.2, lean: -0.025, at: M, size: [0.15, 0.42] }, { t: 46.65, lean: -0.025, at: M, size: [0.42, 0.42] }, { t: 48.65, lean: -0.025, at: M, size: [0.42, 0.42] },
  { t: 91.6, lean: 0, at: K, size: [0.42, 0.42] }, { t: 94.45, lean: 0, at: K, size: [0.42, 0.42] }, { t: 94.95, lean: 0, at: K, size: [0.15, 0.42] }, { t: 99, lean: 0, at: K, size: [0.2, 0.42] },
];
/** Зелёное покрытие велопереезда на Козлова: t и куски по o; на трамвайных плитах его нет. */
const GREEN: [number, number, V2[]] = [91.95, 94.1, [[-17.1, -7], [3.2, 12.7]]];
/** Стрелки: t середины ряда, курс (1 — к Козлова), полосы слева направо [движение, o]. */
const ARROWS: [number, 1 | -1, [Move, number][]][] = [
  [0.6, 1, [['S', 6.8], ['S', 10.45], ['SR', 14.05]]], [20.3, 1, [['S', 6.75], ['S', 10.6], ['SR', 14.3]]],
  [120.1, -1, [['S', -8.75], ['S', -12.3], ['SR', -15.5]]], [136.1, -1, [['S', -8.7], ['S', -12.2], ['SR', -15.4]]],
];
/** Жёлтые линии вдоль трамвайного полотна. */
const YELLOW: V2[][] = [[KT(1, -5.2), KT(43.2, -4.45)], [KT(99.2, 2.9), KT(140, 3.05), KT(155, 3.2), KT(185, 3.25)],
  // За концом площадки Козлова: от её носа к полотну
  [KT(166.5, -6.3), KT(170.2, -5.75), KT(176.3, -4.85), KT(180.4, -4.3), KT(185, -3.55)],
];
/**
 * Улицы за перекрёстком до края карты: снимок Esri 07.06.2025, вид — панорамы 2026 года.
 * Козлова: отдельные штрихи [t и o начала, t и o конца].
 */
const KOZLOVA: [number, number, number, number][] = [
  [140.1, -13.95, 146.2, -13.85], [148, -13.75, 154, -13.75], [156.1, -13.7, 162.3, -13.7], [164.4, -13.7, 170.6, -13], [175.1, -12.2, 177.2, -11.7], [183, -11, 185, -10.6], // к перекрёстку; последний закрыт машиной, взят по шагу
  [140.2, -10.45, 146.2, -10.4], [147.9, -10.35, 154, -10.3], [156.1, -10.25, 162.2, -10.2], [164.2, -10.1, 170.2, -9.4], [174.4, -8.8, 176.5, -8.45], [182.75, -7.5, 184.7, -7.1],
  ...[148.9, 156.85, 164.8, 172.75, 180.7].map((t): [number, number, number, number] => [t, 6.25, t + 2.1, 6.25]), // от перекрёстка
  ...[148.4, 156.55, 164.7, 172.85, 181].map((t): [number, number, number, number] => [t, 9.25, t + 2.1, 9.25]),
];
/** Косые белые штрихи между жёлтой линией клина и полотном. */
const KLIN: [number, number, number, number][] = [[176.4, -4.7, 177.2, -3.6], [178.5, -4.4, 179.3, -3.45], [180.5, -4.1, 181.3, -3.2]];
/** Машерова: s — путь по кривой оси трамвая, q — вправо от неё (alongTram). Жёлтые линии и штрихи полос [s и q начала, s и q конца]. */
const BEND_YELLOW: V2[][] = [
  [[4, -3.47], [46, -3.45], [52, -3.35], [62, -3.4], [81.5, -3.45]],
  [[4, 4], [20, 3.95], [26, 3.95], [31, 4.15], [40, 4.5], [50, 4.85], [55, 5.05], [58, 5.4], [61, 5.95], [63.2, 6.3], [64.7, 6.35]], // кончается у носа площадки
];
const BEND: [number, number, number, number][] = [
  ...[4.6, 12.7, 20.6, 28.7, 36.6, 43.7, 51.9, 60.8, 69.6, 78.8].map((s): [number, number, number, number] => { const q = s < 25 ? -7.15 : -6.95; return [s, q, s + 2.2, q]; }), // от перекрёстка
  ...[7.6, 16.2, 24, 31.3, 39.8, 48, 55.8, 65, 74].map((s): [number, number, number, number] => { const q = s < 45 ? -10.75 : s < 70 ? -10.6 : -10.5; return [s, q, s + 2.2, q]; }),
  // к перекрёстку: до s = 22 короткие штрихи, дальше линия приближения
  [4, 7.6, 5.6, 7.6], [11.4, 7.6, 13.6, 7.6], [19.9, 7.6, 22.1, 7.6], [22.9, 7.55, 29.1, 7.75], [30.9, 7.8, 37.3, 7.95], [38.7, 7.95, 44.9, 8.35], [46.2, 8.45, 52.5, 8.7], [54.2, 8.75, 59.9, 9.5], [61.1, 9.8, 66.1, 10.7], [67.8, 10.65, 73.3, 10.3], [74.9, 10.3, 80.6, 10.3],
  [8, 11.35, 10.2, 11.35], [15.9, 11.35, 18.1, 11.35], [24.4, 11.35, 30.7, 11.5], [32.6, 11.6, 38.9, 11.8], [39.9, 11.85, 45.8, 12.1], [48, 12.25, 53.7, 12.6], [55.7, 12.8, 61, 13.6], [62.2, 13.9, 67.1, 14.35], [69, 14.3, 74, 14.15], [75.6, 14.1, 81.4, 14.05],
];
/** Зигзаги остановок: от и до по t, o у бордюра и у полосы; по краям замкнуты поперечной линией. */
const ZIGZAGS: [number, number, number, number][] = [[6.3, 38.2, -15.05, -13.2], [111.5, 139.5, 12.5, 10.6]];

/**
 * Переходы и велопереезды других перекрёстков сети (внесено сессией «Дороги и игра» по просьбе владельца 30.12.2026).
 * Система каждого: точка p и направление d вдоль улицы, o вправо. rows — ряды меток поперёк улицы [путь t, размер вдоль улицы]: 0,2 — граница перехода, 0,42 — квадраты велопереезда;
 * lean — на сколько ряд уходит вдоль улицы на метр вправо; o — от бордюра до бордюра; green — зелёное покрытие велопереезда [от, до по t].
 * Перекрёсток проспекта с Янки Купалы: снимок Esri 07.06.2025, места рядов — tools/survey/along.py (до 0,3 м), по панорамам не проверено. Направляющих пунктиров внутри перекрёстка пока нет.
 */
const CROSSINGS: { p: V2; d: V2; o: V2; lean?: number; rows: [number, number][]; green?: V2 }[] = [
  { p: [-183.59, 231.42], d: [0.756, -0.655], o: [-11.8, 11.9], lean: -0.033, rows: [[40.6, 0.2], [44.45, 0.42], [47, 0.42]], green: [44.75, 46.7] }, // через проспект с запада
  { p: [55.68, 26.4], d: [0.756, -0.655], o: [-12.4, 11.3], lean: -0.058, rows: [[-233.5, 0.2], [-237.25, 0.42], [-240.3, 0.42]], green: [-240, -237.55] }, // через проспект с востока
  { p: [-164.69, 149.37], d: [0.6175, 0.7866], o: [-6.6, 10.2], rows: [[27.6, 0.2], [33, 0.2]] }, // через Янки Купалы с севера
  { p: [-120, 213], d: [0.6326, 0.7744], o: [-7.9, 9.1], rows: [[-9.5, 0.2], [-4.45, 0.2]] }, // через Янки Купалы с юга
];

export function junctionMarks(mark: Mesher, dry: (x: number, z: number) => boolean) {
  const white = new THREE.Color('#fbfbf7'), yellow = new THREE.Color('#e8b400'), green = new THREE.Color('#3d8f86');
  for (const { p, d, o, lean = 0, rows, green: g } of CROSSINGS) {
    const at = (t: number, c: number): V2 => [p[0] + d[0] * (t + lean * c) - d[1] * c, p[1] + d[1] * (t + lean * c) + d[0] * c];
    const piece = (t0: number, t1: number, c0: number, c1: number, col: THREE.Color) => { if (dry(...at((t0 + t1) / 2, (c0 + c1) / 2))) mark.flat([at(t0, c0), at(t1, c0), at(t1, c1), at(t0, c1)], [], 0, col); };
    if (g) { const n = Math.ceil((o[1] - o[0]) / 0.8); for (let i = 0; i < n; i++) piece(g[0], g[1], o[0] + ((o[1] - o[0]) * i) / n, o[0] + ((o[1] - o[0]) * (i + 1)) / n, green); }
    for (const [t, size] of rows) for (let c = o[0]; c + 0.42 <= o[1]; c += 0.83) piece(t - size / 2, t + size / 2, c, c + 0.42, white);
  }
  const box = (t0: number, t1: number, o0: number, o1: number, c: THREE.Color) => { if (dry(...KT((t0 + t1) / 2, (o0 + o1) / 2))) mark.flat([KT(t0, o0), KT(t1, o0), KT(t1, o1), KT(t0, o1)], [], 0, c); };
  /** Штрихи вдоль ломаной: каждый штрих прямой. */
  const dashes = (pts: V2[], stroke: number, period: number, w: number) => {
    let next = 0, way = 0;
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1], pts[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), d: V2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
      for (; next + stroke / 2 < way + l; next += period) { const s = next + stroke / 2 - way, x = a[0] + d[0] * s, z = a[1] + d[1] * s; if (dry(x, z)) mark.quad(x, z, d, stroke, w, 0, white); }
      way += l;
    }
  };
  const [g0, g1, parts] = GREEN;
  for (const [a, b] of parts) { const n = Math.ceil((b - a) / 0.8); for (let i = 0; i < n; i++) box(g0, g1, a + ((b - a) * i) / n, a + ((b - a) * (i + 1)) / n, green); }
  for (const g of GUIDES) dashes(g, 0.5, 1, 0.15);
  for (const [l, kind] of SOLID) { mark.ribbon(l, 0.15, 0, white, false); registerPath(kind, l, 'survey'); }
  for (const [a, b] of DOUBLE) {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), n: V2 = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
    for (const e of [-0.19, 0.19]) mark.ribbon([a, b].map((p) => [p[0] + n[0] * e, p[1] + n[1] * e] as V2), 0.15, 0, white, false);
    registerPath('double', [a, b], 'survey');
  }
  for (const [from, to, oa, ob, first, stroke, period] of LANES) for (let t = first; t + stroke <= to; t += period) {
    const at = (v: number) => KT(v, oa + ((ob - oa) * (v - from)) / (to - from));
    if (dry(...at(t + stroke / 2))) mark.ribbon([at(t), at(t + stroke)], 0.15, 0, white, false);
  }
  for (const [t, o0, o1] of STOPS) box(t - 0.2, t + 0.2, o0, o1, white);
  for (const { t, lean, at, size } of ROWS) for (const [a, b] of at) for (let o = a; o + size[1] <= b; o += 0.83) { const m = t + lean * (o + size[1] / 2); box(m - size[0] / 2, m + size[0] / 2, o, o + size[1], white); }
  for (const [t, way, lanes] of ARROWS) for (const [m, o] of lanes) for (const part of arrow(m)) mark.flat(part.map(([s, c]) => KT(t + s * way, o + c * way)), [], 0, white);
  for (const l of YELLOW) mark.ribbon(l, 0.12, 0, yellow, false);
  for (const [a, b, c, d] of KOZLOVA) mark.ribbon([KT(a, b), KT(c, d)], 0.15, 0, white, false);
  for (const [a, b, c, d] of KLIN) mark.ribbon([KT(a, b), KT(c, d)], 0.2, 0, white, false);
  // На закруглении линия режется через 2 м: так она повторяет кривую оси
  const bend = (pts: V2[]) => pts.flatMap(([s, q], i) => { if (!i) return [alongTram(s, q)]; const [u, v] = pts[i - 1], n = Math.max(1, Math.round((s - u) / 2)); return Array.from({ length: n }, (_, k) => alongTram(u + ((s - u) * (k + 1)) / n, v + ((q - v) * (k + 1)) / n)); });
  for (const l of BEND_YELLOW) mark.ribbon(bend(l), 0.12, 0, yellow, false);
  for (const [a, b, c, d] of BEND) mark.ribbon(bend([[a, b], [c, d]]), 0.15, 0, white, false);
  for (const [t0, t1, kerb, lane] of ZIGZAGS) {
    const n = 2 * Math.round((t1 - t0) / 3.99), pts: V2[] = [KT(t0, kerb)];
    for (let i = 0; i <= n; i++) pts.push(KT(t0 + ((t1 - t0) * i) / n, i % 2 ? kerb : lane));
    pts.push(KT(t1, kerb));
    for (let i = 1; i < pts.length; i++) { const [a, b] = [pts[i - 1], pts[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2; if (dry(x, z)) mark.quad(x, z, [(b[0] - a[0]) / l, (b[1] - a[1]) / l], l + 0.08, 0.13, 0, yellow); }
  }
}
