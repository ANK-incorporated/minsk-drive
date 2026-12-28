import * as THREE from 'three';
import type { Mesher } from './geom';
import { registerPath } from './lines';
import { arrow } from './roadMarks';
import { SECTIONS } from './roadModel';
import type { Move } from './survey';
import type { V2 } from './types';

/**
 * Разметка улиц у площади Победы, которой нет в модели дороги: переходы, искусственные неровности, островки, синяя разметка парковки.
 * Всё записано по участкам сети (src/roadModel.ts): s — метр пути от площади, o — метров вправо от осевой. Уточнится осевая — сдвинется и разметка.
 * Источники: снимок Esri 07.06.2025 (места, точность около 0,3 м) и панорамы 2026 года (вид и цвет).
 * Улица Румянцева переразмечена после съёмки со спутника: места сняты с шести панорам 2026 года, развёрнутых в вид сверху и уравненных по бордюрам
 * (точность вдоль улицы 0,3 м у перекрёстка, до 0,7 м у дальнего конца; поперёк 0,15 м). Начало стоянки и нос островка совпали со схемой Яндекса до 0,2 м.
 */

/**
 * Улицы, которых ещё нет в сети участками: прямая через две точки, s = 0 в первой.
 * Войсковый переулок: начало в центре перекрёстка с Захарова, s на северо-восток (на юго-запад — отрицательное), o вправо.
 * p38 — первая прямая проезда у дома 38, продолженная до ворот парка; fz — Фрунзе от ворот парка на юго-восток (система замеров).
 * Улица Фрунзе у Войскового: начало на её осевой напротив переулка, s на северо-запад, o вправо (к переулку).
 * frz — «зебра» там же: s вдоль полос (они стоят под углом 42°, а не вдоль улицы), сверено со снимком 2025 года и панорамой 2026 года.
 */
const FRAMES: Record<string, V2[]> = { voyskovy: [[643.1, -35.1], [720.2, -98.8]], p38: [[478.4, -240.83], [427.91, -198.33]], fz: [[326, -82], [456.5, 113.4]], frunze: [[458.61, 116.48], [448.57, 101.43]], frz: [[452.38, 113.62], [455.38, 116.26]] };
/** Точка участка: s — путь вдоль осевой (отрицательный — за узлом, продолжение первой прямой), o — вправо от осевой. Только для участков, где s = 0 в начале. */
export function axisPoint(id: string, s: number, o: number): V2 {
  const ref = SECTIONS.find((k) => k.id === id)?.ref ?? FRAMES[id]; if (!ref) throw new Error(`Нет участка ${id}`);
  let left = s;
  for (let i = 1; ; i++) {
    const a = ref[i - 1], b = ref[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]), d: V2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    if (left <= l || i === ref.length - 1) return [a[0] + d[0] * left - d[1] * o, a[1] + d[1] * left + d[0] * o];
    left -= l;
  }
}

/** Нерегулируемые переходы, бело-жёлтая «зебра»; на Киселёва по обе стороны от осевой, которая идёт сквозь неё: участок, от и до по s, от и до по o. */
const ZEBRAS: [string, number, number, number, number, number?][] = [['kiseleva', 33, 37, -5.6, -0.4], ['kiseleva', 33, 37, 0.45, 5.75],
  ['zaharova', 245.7, 249.9, -5.8, 5.95], ['zaharova', 263.8, 268, -5.8, 5.95], ['kiseleva', 241.8, 246, -5.75, 5.75],
  ['proezd-doma-38', 148.3, 152.4, -2.85, 2.7], ['p38', 207.6, 212, -5.5, 1.5], ['frunze-sz', 76.9, 81, -3.55, 3.6, -0.28]]; // приподнятые переходы у Войскового переулка: осевая на них прервана
/** Обычные белые «зебры» во всю ширину проезда: участок, от и до по s, середины крайних полос по o, число полос (по панорамам и снимку); последнее — скос: на сколько s растёт с каждым метром o. */
const WHITE_ZEBRAS: [string, number, number, number, number, number, number?][] = [['kommunisticheskaya', 12.3, 16.2, -2.42, 2.42, 6], ['proezd-doma-38', 20.4, 25.2, -2, 2, 5],
  ['voyskovy', -11.4, -7.3, -3.5, 2.47, 7], ['voyskovy', 12.6, 16.5, -5.05, 1.05, 7],
  ['voyskovy-yuz', 207.27, 211.5, -3.25, 3.55, 8, -0.1], ['frz', 0, 3.45, -7.05, 0, 8, 0.197], ['frz', 0.79, 2.75, -7.95, -7.95, 1], ['kommunisticheskaya', 199.7, 203.6, -2.8, 2.2, 6]];
/** Велопереезд: два ряда белых квадратов поперёк проезда — участок, s рядов, от и до по o. */
const BIKE: [string, number[], number, number][] = [['kommunisticheskaya', [9.1, 11.7], -2.6, 2.6]];
/** Искусственные неровности перед переходом: ряд жёлтых прямоугольников на своей половине дороги. */
const HUMPS: [string, number, number, number, number][] = [['kiseleva', 27.3, 29.6, 0.4, 5.6], ['kiseleva', 40, 42, -5.5, -0.4], ['zaharova', 240.7, 242.7, 0.45, 5.8], ['zaharova', 269.9, 271.9, -5.75, -0.4], ['kommunisticheskaya-reka', 56.5, 58.7, -1.9, 1.9], ['kiseleva', 236.4, 238.1, 0.3, 5.6], ['kiseleva', 260.2, 261.1, -4.1, -0.9],
  ['proezd-doma-38', 144.7, 146.8, -2.7, 2.6], ['frunze-sz', 63, 64.6, 0.35, 3.5], ['frunze-sz', 85, 86.5, -3.4, -0.35]];
/** Перед неровностью — два ряда белых квадратов вразбежку поперёк своей половины (панорамы 2026 года): участок, s, от и до по o. */
const SQUARES: [string, number, number, number][] = [['kiseleva', 24.3, 0.4, 5.6], ['kiseleva', 45, -5.5, -0.4], ['zaharova', 238.4, 0.45, 5.8], ['zaharova', 274.1, -5.75, -0.4], ['kommunisticheskaya-reka', 60.45, -2.4, 1.8], ['kiseleva', 234.3, 0.3, 5.6], ['kiseleva', 264.5, -5.75, -0.6],
  ['proezd-doma-38', 142.2, -2.8, 2.6], ['frunze-sz', 59, 0.4, 3.6], ['frunze-sz', 89, -3.4, -0.35]];
/** Регулируемый переход: две пунктирные линии поперёк дороги. */
const LIT: [string, number[], number, number][] = [['zaharova', [109, 113.2], -6.5, 5.9], ['rumyanceva', [8.8, 12.5], -2.4, 6.7]];
/**
 * Островки-штриховки: точки [s, o] по порядку; open — сколько первых отрезков обведены линией (остальное идёт вдоль бордюра).
 * lean — на сколько полоса уходит вдоль улицы на метр поперёк, step — шаг полос, from — место первой, count — сколько их; mid — полосы «ёлочкой», остриё на этом o.
 */
const HATCHES: { id: string; pts: V2[]; open: number; lean?: number; step?: number; from?: number; mid?: number; count?: number }[] = [
  { id: 'kiseleva', pts: [[58.8, -5.5], [69.5, -3.8], [69.5, -6.4], [66, -6.1]], open: 2 },
  { id: 'kiseleva', pts: [[102, 5.7], [107.8, 3.1], [107.8, 5.7]], open: 2 },
  { id: 'kiseleva', pts: [[166.4, 5.8], [167.2, 3.6], [169.4, 3.2], [171.8, 3.4], [174, 4.8], [174.9, 5.8]], open: 5 },
  { id: 'kiseleva', pts: [[179.4, 5.8], [180.6, 4.4], [182.4, 3.7], [185.3, 3.5], [184.7, 5.8]], open: 4 },
  { id: 'kiseleva', pts: [[183.6, -5.5], [184.2, -3.9], [185.6, -3.3], [187, -3.9], [187.6, -5.5]], open: 4 },
  { id: 'proezd-doma-38', pts: [[20.2, 2.65], [20.2, 0.15], [18.1, 0.15], [16.3, 0.25], [14.6, 0.85], [13.2, 1.85], [12.3, 2.65]], open: 6 },
  // Киселёва у второго перехода: перед ним и за ним справа, за въездом во двор слева (снимок 2025 года и панорамы 2026 года)
  { id: 'kiseleva', pts: [[227.7, 5.75], [228.1, 4.45], [229.2, 3.7], [230.4, 3.5], [234.1, 3.5], [234.1, 5.75]], open: 4, lean: -0.45, step: 1.6, from: 227.4 },
  { id: 'kiseleva', pts: [[246, 3.5], [252.4, 3.5], [253.9, 3.85], [255.2, 4.55], [256.6, 5.7], [246, 5.7]], open: 4, lean: -0.6, step: 1.45, from: 246.3 },
  { id: 'kiseleva', pts: [[259.9, -5.8], [260.2, -5.2], [261.5, -3.95], [262.9, -3.45], [264.9, -3.35], [267.1, -3.45], [268.2, -3.8], [269.1, -4.55], [269.7, -5.55], [269.8, -5.8]], open: 9, lean: -0.58, step: 1.5, from: 262.3 },
  // У ворот парка: штриховка перед «зеброй» проезда у дома 38 и за ней, угол у дома 34, длинная полоса между Фрунзе и стоянкой у ворот
  { id: 'p38', pts: [[202.3, 1.65], [202.5, 0.4], [203.2, -0.6], [204, -1.05], [207.4, -1.1], [207.4, 1.55]], open: 4, lean: -0.55, step: 1.75, from: 202.6 },
  { id: 'p38', pts: [[212.1, -1.2], [216.5, -1.2], [218.3, -0.8], [219.6, 0.3], [220, 1], [212.1, 1.5]], open: 4, lean: -0.6, step: 1.65, from: 213.6 },
  { id: 'p38', pts: [[212.1, -12.9], [213, -10.6], [213.5, -8.8], [213.5, -7.3], [212.4, -5.7], [210.1, -5.7], [209.9, -6.7], [210.9, -8.4], [211.6, -10.8]], open: 4, lean: 1, step: 2.2, from: 205.6, count: 3 },
  { id: 'fz', pts: [[-17, 2.05], [-2.9, 2.05], [-2.2, 2.35], [-2.2, 3.05], [-2.9, 3.35], [-17, 3.35]], open: 5, lean: -0.9, step: 1.95, from: -16.4 },
  // Румянцева: островок между полосами «налево» и «направо» прерван заплатой асфальта (s 23…28), вторая штриховка отводит от начала стоянки
  { id: 'rumyanceva', pts: [[16, 1.2], [23, 1.2], [23, 2.95], [16, 2.95]], open: 1, lean: -1.25, step: 1.9, from: 14.25, mid: 2.08 },
  { id: 'rumyanceva', pts: [[28.05, 1.2], [40.5, 1.2], [36.8, 2.95], [28.05, 2.95]], open: 3, lean: -1.25, step: 1.9, from: 27.55, mid: 2.08 },
  { id: 'rumyanceva', pts: [[34.6, 6.75], [51, 2.35], [52.68, 2.35], [51.2, 6.75]], open: 3, lean: 0.85, step: 1.8, from: 26.7 },
  // Войсковый, северо-восточное плечо: островки перед «зеброй» и за ней, от второго начинается стоянка (Esri 2025 и панорама x+0663_z-0052 2026 года; первый островок за год перерисовали)
  { id: 'voyskovy', pts: [[6.7, -8.4], [6.7, -2.65], [8, -1.95], [9.5, -1.42], [11, -1.2], [12.45, -1.25], [12.45, -5.6], [10.8, -5.8], [9, -6.4], [7.6, -7.5]], open: 5, lean: 0.9, step: 2.6, from: 3.55, count: 2 },
  { id: 'voyskovy', pts: [[16.6, -1.45], [26, -1.65], [23.9, -5.55], [16.6, -5.55]], open: 1, lean: 0.6, step: 3.3, from: 17.1, count: 3 },
];
/** Отдельные белые сплошные: край островка у заплаты и линия вокруг мощёного выступа в конце стоянки. */
const LINES: [string, V2[]][] = [['rumyanceva', [[16, 2.95], [23, 2.95]]], ['rumyanceva', [[118.25, 2.3], [120.5, 2.3], [121.55, 5.7]]], ['rumyanceva', [[132.4, 2.3], [142.6, 2.3]]],
  // Киселёва у второго перехода: край полосы вдоль мысиков слева и вдоль штриховки справа
  ['kiseleva', [[199.3, -3.5], [210.7, -3.5]]], ['kiseleva', [[230.5, -3.4], [241.8, -3.45]]], ['kiseleva', [[246, -3.5], [249.4, -3.5], [250.8, -4], [252.6, -5.3]]], ['kiseleva', [[234.1, 3.5], [241.8, 3.5]]],
  ['fz', [[-17, 3.35], [-2.9, 3.35]]], ['p38', [[197.6, 5], [201.2, 2.2]]], ['p38', [[198.7, 5.9], [201.2, 3.8]]]];
/** Осевая сплошная перед переходом: пересекать нельзя. */
const SOLIDS: [string, V2[]][] = [['voyskovy', [[-30.7, -0.45], [-11.4, -0.45]]], ['voyskovy-yuz', [[187.3, 0], [207, 0]]], ['frunze', [[8.2, 0], [17, 0]]], ['kiseleva', [[345.3, 2.9], [358, 2.9]]],
  ['fz', [[-11, -1.75], [2.2, -1.75]]], ['fz', [[4.4, -1.75], [14.7, -1.75]]], ['frunze-sz', [[48.8, 0], [65, 0]]], ['frunze-sz', [[81.4, 0], [100.4, 0]]], ['frunze-yuv', [[-9.9, 0], [10, 0]]],
  // проезд у дома 38 перед воротами парка: сплошная половина линии 1.11 и её продолжение до носа штриховки
  ['proezd-doma-38', [[188, -0.12], [200, -0.12]]], ['p38', [[200, -1.27], [204, -1.1]]]];
/** Прерывистая половина линии 1.11: участок, s от и до, o, штрих, шаг. С её стороны сплошную рядом пересекать можно. */
const SOFTS: [string, number, number, number, number, number][] = [['proezd-doma-38', 188, 200, 0.14, 4, 5]];
/** Жёлтая сплошная у бордюра. */
const YELLOW_EDGES: [string, V2[]][] = [['voyskovy', [[16.7, 1.55], [30, 1.5], [49, 1.45]]],
  // Киселёва перед мысиком слева: длинная рамка с «ёлочкой» и кругами, рядом вторая линия; рисунок внутри кругов стёрт, на панораме не разобрать
  ['kiseleva', [[207.6, -5.35], [228.8, -5.35], [228.8, -4.2], [207.6, -4.2], [207.6, -5.35]]], ['kiseleva', [[210.7, -3.5], [230.5, -3.45]]],
  ...[214.2, 220.1, 226].map((s): [string, V2[]] => ['kiseleva', Array.from({ length: 17 }, (_, i): V2 => [s + 0.55 * Math.cos((i * Math.PI) / 8), -4.78 + 0.5 * Math.sin((i * Math.PI) / 8)])]),
  ...[209.4, 211.6, 215.3, 217.5, 221.2, 223.4].map((s): [string, V2[]] => ['kiseleva', [[s + 2, -5.25], [s, -4.78], [s + 2, -4.3]]])];
/** Прерывистые: участок, s от и до, o, длина штриха, шаг. Вторая — граница стоянки под углом. */
const DASHES: [string, number, number, number, number, number][] = [['voyskovy', 28.4, 58.5, -1.55, 1, 4],
  // осевая к Фрунзе: длинный штрих у перекрёстков, короткий в середине квартала
  // Киселёва за вторым переходом: граница двух полос к перекрёстку на севере, сначала короткий штрих, потом длинный
  ['kiseleva', 264.6, 291, 2.9, 2, 8.03], ['kiseleva', 296.4, 344, 2.9, 6.2, 8.13],
  // Фрунзе: осевая, штрих 6,2 м через 1,7
  ['frunze-sz', 10.6, 48.6, 0, 6.3, 7.9], ['frunze-sz', 102.7, 204.6, 0, 6.2, 7.95], ['frunze-yuv', 11.8, 63.7, 0, 6.3, 8.03],
  ['voyskovy-yuz', 10.4, 57, 0, 6, 8.05], ['voyskovy-yuz', 63, 137, 0, 2, 7.955], ['voyskovy-yuz', 140, 186, 0, 6, 7.92]];
/** Стрелки: участок, s середины, 1 — по ходу участка, −1 — навстречу; у каждой стрелки её вид и o. */
const ARROWS: [string, number, 1 | -1, [Move, number][]][] = [['rumyanceva', 33.4, -1, [['R', -0.25], ['L', 4.15]]], ['kiseleva', 325, 1, [['LS', 1.4], ['R', 3.95]]], ['kiseleva', 348.2, 1, [['LS', 1.6], ['R', 4.1]]]];
/** Места стоянки поперёк улицы, синие: участок, s первой границы, шаг, число мест, o от и до, на сколько граница уходит вдоль улицы к бордюру. Конец границы у дороги — буквой «Т»; true в конце — крайние границы тоже нарисованы целиком. */
const STALLS: [string, number, number, number, number, number, number, boolean?][] = [['rumyanceva', 52.68, 2.62, 25, 2.38, 6.7, -1.5],
  // за вторым выступом до края карты; оба ряда пересчитаны по семи точкам съёмки подряд (первый счёт, 23 места по 2,70 м, был ошибкой)
  ['rumyanceva', 142.7, 2.88, 14, 2.3, 6.7, -2.4],
  // Коммунистическая вдоль реки: шаг 2,90 м по снимку 2023 года (ошибка 0,02), наклон по панорамам и машинам на снимке
  ['kommunisticheskaya-reka', 4.66, 2.9, 34, -2, -6.25, -2.9, true],
  // проезд у дома 38: три кармана вдоль сквера
  ['proezd-doma-38', 70.2, 2.9, 10, 2.85, 6.8, 2.8, true], ['proezd-doma-38', 112.8, 2.9, 10, 2.85, 6.8, 2.8, true], ['proezd-doma-38', 154.2, 2.85, 14, 2.85, 6.8, 2.8, true]];
/** Платная парковка вдоль бордюра: синие штрихи по 1 м через 3 м. */
const PARKING: [string, number, number, number][] = [['kiseleva', 109, 165, 3.5], ['kiseleva', 187, 229, 3.5], ['kiseleva', 268.3, 352, -3.5], ['kiseleva', 71, 182, -3.45],
  // на бетонном лотке у края асфальта (панорамы 2026 года); карманы у сквера один за другим
  ['kommunisticheskaya', 28, 60, -3.4], ['kommunisticheskaya', 69.9, 99.5, -3.4], ['kommunisticheskaya', 110.3, 140.8, -3.4], ['kommunisticheskaya', 151, 198.5, -3.4]];

/** Стрелки «перестройтесь»: полоса кончается, участок, s и o хвоста, s и o острия. */
const MERGE: [string, number, number, number, number][] = [['proezd-doma-38', 157.8, 2.3, 162.3, 0.35], ['proezd-doma-38', 181.6, 2.3, 186.1, 0.4]];
/** Уступите дорогу 1.13: ряд треугольников поперёк пути, участок, s, от и до по o; острия навстречу едущему по ходу участка. */
const GIVE: [string, number, number, number][] = [['p38', 215, -10.9, -6.6]];

export function streetMarks(mark: Mesher, dry: (x: number, z: number) => boolean) {
  const white = new THREE.Color('#fbfbf7'), yellow = new THREE.Color('#e8b400'), blue = new THREE.Color('#2f8fe0');
  /** Прямоугольник, стороны которого идут вдоль и поперёк дороги. */
  const box = (id: string, s0: number, s1: number, o0: number, o1: number, color: THREE.Color) => { if (dry(...axisPoint(id, (s0 + s1) / 2, (o0 + o1) / 2))) mark.flat([axisPoint(id, s0, o0), axisPoint(id, s1, o0), axisPoint(id, s1, o1), axisPoint(id, s0, o1)], [], 0, color); };
  for (const [id, s0, s1, o0, o1, skew = 0] of ZEBRAS) for (let o = o0, k = 0; o + 0.44 <= o1; o += 0.6, k++) box(id, s0 + skew * o, s1 + skew * o, o, o + 0.44, k % 2 ? white : yellow);
  for (const [id, s0, s1, o0, o1, n, skew = 0] of WHITE_ZEBRAS) for (let k = 0; k < n; k++) { const o = o0 + ((o1 - o0) * k) / Math.max(1, n - 1); box(id, s0 + skew * o, s1 + skew * o, o - 0.225, o + 0.225, white); }
  for (const [id, rows, o0, o1] of BIKE) for (const s of rows) for (let o = o0; o + 0.4 <= o1 + 0.01; o += 0.8) box(id, s - 0.2, s + 0.2, o, o + 0.4, white);
  for (const [id, s0, s1, o0, o1] of HUMPS) for (let o = o0; o + 0.44 <= o1; o += 0.6) box(id, s0, s1, o, o + 0.44, yellow);
  for (const [id, s, o0, o1] of SQUARES) for (let o = o0, k = 0; o + 0.4 <= o1; o += 0.4, k++) box(id, k % 2 ? s : s - 0.4, k % 2 ? s + 0.4 : s, o, o + 0.4, white);
  for (const [id, rows, o0, o1] of LIT) for (const s of rows) for (let o = o0; o + 0.4 <= o1; o += 0.8) box(id, s - 0.1, s + 0.1, o, o + 0.4, white);
  for (const [id, s0, s1, o] of PARKING) for (let s = s0; s + 1 <= s1; s += 4) box(id, s, s + 1, o - 0.14, o + 0.14, blue);
  for (const [id, s0, o0, s1, o1] of MERGE) {
    const l = Math.hypot(s1 - s0, o1 - o0), a = (s1 - s0) / l, b = (o1 - o0) / l, at = (t: number, w: number) => axisPoint(id, s0 + a * t - b * w, o0 + b * t + a * w);
    mark.flat([at(0, -0.2), at(l - 2, -0.2), at(l - 2, 0.2), at(0, 0.2)], [], 0, white); mark.flat([at(l - 2.3, -0.6), at(l, 0), at(l - 2.3, 0.6)], [], 0, white);
  }
  for (const [id, s, o0, o1] of GIVE) for (let o = o0; o + 0.4 <= o1; o += 0.7) mark.flat([axisPoint(id, s - 0.3, o + 0.2), axisPoint(id, s + 0.3, o), axisPoint(id, s + 0.3, o + 0.4)], [], 0, white);
  for (const [id, pts] of LINES) mark.ribbon(pts.map(([s, o]) => axisPoint(id, s, o)), 0.13, 0, white, false);
  for (const [id, pts] of SOLIDS) { const at = pts.map(([s, o]) => axisPoint(id, s, o)); mark.ribbon(at, 0.15, 0, white, false); registerPath('solid', at, 'survey'); }
  for (const [id, s0, s1, o, len, step] of SOFTS) {
    for (let s = s0; s < s1; s += step) mark.ribbon([axisPoint(id, s, o), axisPoint(id, Math.min(s + len, s1), o)], 0.13, 0, white, false);
    registerPath('soft', [axisPoint(id, s0, o), axisPoint(id, s1, o)], 'survey');
  }
  for (const [id, pts] of YELLOW_EDGES) mark.ribbon(pts.map(([s, o]) => axisPoint(id, s, o)), 0.13, 0, yellow, false);
  for (const [id, s0, s1, o, len, step] of DASHES) for (let s = s0; s + len <= s1; s += step) mark.ribbon([axisPoint(id, s, o), axisPoint(id, s + len, o)], 0.14, 0, white, false);
  for (const [id, s, way, lanes] of ARROWS) for (const [m, o] of lanes) for (const part of arrow(m)) mark.flat(part.map(([a, c]) => axisPoint(id, s + a * way, o + c * way)), [], 0, white);
  for (const [id, s0, step, n, o0, o1, lean, full] of STALLS) for (let k = 0; k <= n; k++) {
    // крайние границы — у штриховки и у выступа тротуара: от них только половина перекладины
    const s = s0 + k * step, half = 0.32; box(id, k || full ? s - half : s, k < n || full ? s + half : s, o0 - 0.08, o0 + 0.08, blue);
    if (full || (k && k < n)) mark.ribbon([axisPoint(id, s, o0), axisPoint(id, s + lean, o1)], 0.12, 0, blue, false);
  }
  for (const { id, pts, open, lean = -0.8, step = 1.45, from, mid, count = Infinity } of HATCHES) {
    const inside = (s: number, o: number) => pts.reduce((c, a, i) => { const b = pts[(i + 1) % pts.length]; return a[1] > o !== b[1] > o && s < ((b[0] - a[0]) * (o - a[1])) / (b[1] - a[1]) + a[0] ? !c : c; }, false);
    mark.ribbon(pts.slice(0, open + 1).map(([s, o]) => axisPoint(id, s, o)), 0.15, 0, white, false);
    registerPath('island', [...pts, pts[0]].map(([s, o]) => axisPoint(id, s, o)), 'survey');
    const S = pts.map((p) => p[0]), O = pts.map((p) => p[1]), low = Math.min(...O), high = Math.max(...O), along = (o: number) => (mid === undefined ? o - low : Math.abs(o - mid)) * lean;
    const parts = mid === undefined ? [[low, high]] : [[low, mid], [mid, high]];
    for (let at = from ?? Math.min(...S) - 1, k = 0; at < Math.max(...S) + 4 && k < count; at += step, k++) for (const [u, v] of parts) { // косые полосы: каждая обрезается по границе островка
      const run: number[] = []; for (let o = u; o <= v + 0.001; o += 0.05) if (inside(at + along(o), o)) run.push(o);
      if (run.length > 6) { const [a, b] = [run[0], run[run.length - 1]]; mark.ribbon([a, b].map((o) => axisPoint(id, at + along(o), o)), 0.4, 0, white, false); }
    }
  }
}
