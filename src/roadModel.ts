import type * as THREE from 'three';
import type { Mesher } from './geom';
import { registerLine } from './lines';
import type { V2 } from './types';

/**
 * Единая модель дороги: опорная линия (осевая) и полосы от неё в обе стороны, каждая со своей шириной и назначением.
 * Из неё рисуется разметка между полосами; по ней же правила узнают, в какой полосе машина.
 * Участки, которые сюда перенесены, в правилах-генераторах src/city.ts больше не размечаются.
 * Ширины измерены по спутниковому снимку скриптом tools/survey/lane-widths.py (разброс 2–9 см).
 */
/** Вид линии на отрезке пути: 'normal' — штрих 2 м через 6; 'approach' — 6 через 2; 'solid'; 'none' — линии нет; [штрих, период] — измеренный штрих, отсчёт от начала зоны. */
type Zone = [from: number, to: number, kind: 'normal' | 'approach' | 'solid' | 'none' | [stroke: number, period: number], /** только для линий между общими полосами или только для линии автобусной */ only?: 'lanes' | 'bus'];
export interface Lane { /** ширина, м */ w: number; kind: 'drive' | 'bus' }
export interface Section {
  /** Короткое имя участка для привязки предметов: placeAt(id, …). */
  id: string;
  name: string; source: string;
  /** Осевая линия по ходу «правой» стороны; полосы перечислены от осевой к бордюру. */
  ref: V2[]; right: Lane[]; left: Lane[];
  /**
   * Зоны вдоль участка, путь s в метрах от начала ref: [от, до, вид] для линий между полосами справа и слева от осевой.
   * 'approach' — линия приближения (штрих 6 м через 2), 'solid' — сплошная перед стоп-линией, 'none' — линий нет; вне зон — обычная (2 через 6).
   * gaps — где нет вообще никаких линий, включая осевую (переход между стоп-линиями).
   */
  right_zones: Zone[]; left_zones: Zone[]; gaps: Zone[];
  /** Осевая: двойная сплошная 1.3 (по умолчанию) или одинарная сплошная 1.1. */
  centre?: 'double' | 'single' | 'none' | 'dash'; // 'dash' — прерывистая посередине одностороннего проезда, её зоны задаются в gaps
  /** Одностороннее движение: 'forward' — по ходу ref, 'back' — навстречу ему (все полосы обеих сторон едут в одну сторону). */
  oneway?: 'forward' | 'back';
  /** Дорога из OSM, которую участок заменяет: её ось при сборке города переносится на ref, ширина берётся у участка — старая лента под участком больше не видна. */
  osm?: number;
  /** Линия между полосами там, где зона не задана: 'normal' (по умолчанию) или 'none' — тогда рисуется только то, что перечислено в зонах. */
  defaultLine?: 'normal' | 'none';
  /** Осевая 1.11 на отрезке s: с указанной стороны половина прерывистая (штрих, шаг, начало первого штриха) — с этой стороны её пересекать можно. */
  centreSoft?: [from: number, to: number, side: 'left' | 'right', stroke: number, period: number, start: number][];
  /** Стоп-линии: путь s и сторона. */
  stops?: [s: number, side: 'left' | 'right'][];
  /** Номер точки ref, от которой отсчитывается путь s (s = 0); до неё s отрицательный. */
  zero: number;
  /** Линия края проезжей части (грань бордюра к дороге): [s, слева от осевой, справа], м; между строками — по прямой. */
  kerb: [s: number, left: number, right: number][];
  /** На каком отрезке s асфальт строится прямо из модели (от края до края по таблице kerb). */
  surface?: [from: number, to: number];
  /** Где вместо бордюра стоит отбойник: отрезки s для левой и правой стороны. */
  barrier?: { left: [number, number]; right: [number, number] };
  /** Узлы на концах участка: точки стыка, от которых продолжаются соседние участки. */
  from: string; to: string;
  /** Контур из OSM, который обрезается по концу участка: дальше него асфальт идёт уже по контуру, а не из модели. */
  trim?: number;
  /** Контур из OSM, который идёт сквозь участок и дальше: из него вырезается вся длина участка; остаются часть до начала и часть за концом. Профили обоих узлов берутся из точек обреза. */
  through?: number | string;
  /** Профиль у начала / конца участка остаётся измеренным и не берётся с обрезанного контура: за узлом — перекрёсток сети (JUNCTIONS), который сам подходит к этим краям. */
  fixedStart?: boolean; fixedEnd?: boolean; // строка — имя участка, после которого остался кусок того же контура за его концом
  /** Контуры и ручные добавки, которые обрезаются по началу участка (у узла): за узлом асфальт строит уже участок. Профиль узла берётся из точек обреза. */
  trimStart?: number[];
  /** Сдвиг обычной прерывистой (2 через 6) вдоль дороги для каждой стороны, м: где на снимке начинается штрих. */
  dashPhase?: { right: number; left: number };
  /** Линия 1.11: рядом со сплошной автобусной полосы идёт прерывистая (3 через 1, в 0,3 м). 'in' — со стороны общих полос, 'out' — со стороны автобусной. */
  sideDash?: { right?: [from: number, to: number, side: 'in' | 'out']; left?: [from: number, to: number, side: 'in' | 'out'] };
}
/**
 * Узел — точка стыка участков: место на осевой, направление и профиль (до грани бордюра слева и справа, м).
 * Следующий участок начинается ровно от узла предыдущего, поэтому дорога на стыке не может сдвинуться.
 * Проверка дороги (npm run check:road) сверяет концы участков с узлами: расхождение больше 5 см — находка «узел».
 */
export interface RoadNode { id: string; p: V2; dir: V2; left: number; right: number; note: string }
export const NODES: RoadNode[] = [
  { id: 'prospekt-cirk', p: [55.68, 26.4], dir: [0.756, -0.655], left: 12.0, right: 12.1, note: 'граница сделанного: западнее дорога пока по общим правилам (квадрат В3)' },
  { id: 'zaharova-pobedy', p: [481.89, -238.03], dir: [0.641, 0.768], left: 0, right: 0, note: 'улица Захарова у площади Победы: за узлом — площадь' },
  { id: 'zaharova-184', p: [597.67, -95.01], dir: [0.63, 0.777], left: 6.7, right: 6.05, note: 'граница сделанного на Захарова: дальше не измерено' },
  { id: 'kiseleva-pobedy', p: [387.76, -353.52], dir: [-0.631, -0.776], left: 0, right: 0, note: 'улица Киселёва у площади Победы' },
  { id: 'kiseleva-220', p: [247.43, -522.78], dir: [-0.659, -0.752], left: 5.7, right: 6.0, note: 'граница сделанного на Киселёва' },
  { id: 'pobedy-prospekt-sv', p: [478.02, -351.69], dir: [0.6388, -0.7694], left: 0, right: 0, note: 'выезд с площади Победы на проспект к северо-востоку: профиль берётся с обрезанного контура площади' },
  { id: 'prospekt-sv-perehod', p: [592.36, -489.41], dir: [0.6388, -0.7694], left: 0, right: 0, note: 'граница сделанного: стоп-линия перед переходом, дальше дорога пока по общим правилам' },
  { id: 'kiseleva-kommunisticheskaya', p: [379.86, -358.45], dir: [-0.759, 0.651], left: 0, right: 0, note: 'примыкание Коммунистической к Киселёва: точка на проезжей части Киселёва (её s = 8,4, 3 м левее осевой)' },
  { id: 'kommunisticheskaya-60', p: [334.32, -319.39], dir: [-0.759, 0.651], left: 5.5, right: 2.65, note: 'граница сделанного на Коммунистической' },
  { id: 'zaharova-proezd-38', p: [478.4, -240.83], dir: [-0.765, 0.644], left: 11.4, right: 8.1, note: 'примыкание проезда у дома 38 к Захарова: точка на проезжей части у устья' },
  { id: 'proezd-38-66', p: [427.91, -198.33], dir: [-0.765, 0.644], left: 2.65, right: 2.65, note: 'граница сделанного на проезде у дома 38' },
  { id: 'prospekt-kozlova', p: [625.7, -535.91], dir: [0.5096, -0.8604], left: 0, right: 0, note: 'проспект сразу за перекрёстком с Козлова и Машерова; сам перекрёсток между узлами prospekt-sv-perehod и этим пока по общим правилам' },
  { id: 'prospekt-sv-kray', p: [669.53, -609.9], dir: [0.5096, -0.8604], left: 0, right: 0, note: 'северо-восточный край карты' },
  { id: 'prospekt-pobedy', p: [342.5, -220.03], dir: [0.762, -0.647], left: 12.01, right: 12.13, note: 'въезд на площадь Победы с юго-запада: дальше контур площади и разметка по плану (src/victoryMarks.ts)' },
];
const drive = (w: number): Lane => ({ w, kind: 'drive' }), bus = (w: number): Lane => ({ w, kind: 'bus' });

/**
 * Строки таблицы kerb для примыкания к главной улице под прямым углом. s0 — где по пути участка лежит линия бордюра главной улицы;
 * с каждой стороны бордюр уходит от полуширины half в сторону на add и возвращается к прямой на s = to (четверть эллипса, касается обеих прямых).
 * До s0 край держится разведённым: асфальт устья заходит на главную улицу без щели, а её бордюр на ширине устья пропадает сам.
 */
function mouth(s0: number, half: number, left: { to: number; add: number }, right: { to: number; add: number }, end: number): [number, number, number][] {
  const off = (c: { to: number; add: number }, s: number) => (s <= s0 ? half + c.add : s >= c.to ? half : half + c.add * (1 - Math.sqrt(1 - ((c.to - s) / (c.to - s0)) ** 2)));
  const at = new Set([0, s0, end]);
  for (const c of [left, right]) for (const k of [0.01, 0.03, 0.07, 0.13, 0.2, 0.3, 0.42, 0.56, 0.7, 0.85, 1]) at.add(Math.round((s0 + (c.to - s0) * k) * 100) / 100);
  return [...at].sort((a, b) => a - b).map((s) => [s, off(left, s), off(right, s)]);
}

export const SECTIONS: Section[] = [{
  id: 'prospekt-cirk-pobedy',
  name: 'проспект Независимости: от цирка через мост до площади Победы',
  source: 'Esri World Imagery, съёмка 07.06.2025 (references/esri-most-ploshchad.jpg): осевая снята через 14 м, ширины полос — на двух отрезках по 60 м',
  // Западнее моста осевая измерена в трёх окнах по 30–40 м (references/esri-prospekt-u-cirka.jpg), на мосту — отдельно (48 м): полосы те же
  ref: [[55.68, 26.4], [70.8, 13.3], [101.15, -12.77], [128.22, -35.78], [144, -48.9], [159.79, -62.55], [196.06, -94], [200.5, -97.97], [211.06, -107.16], [221.64, -116.33], [232.24, -125.49], [242.84, -134.63], [253.41, -143.81], [264.04, -152.92], [274.7, -162], [285.31, -171.13], [295.89, -180.3], [306.51, -189.42], [317.15, -198.52], [327.83, -207.58], [342.5, -220.03]],
  right: [drive(3.4), drive(2.72), drive(2.71), bus(3.02)], left: [drive(3.26), drive(2.76), drive(2.72), bus(3.02)],
  // Снято сессией разметки с развёрнутого в прямую ленту снимка, точность около 0,5 м: стоп-линии на s = 162 (к площади) и s = 179 (от площади)
  // У перехода (по снимку и панорамам): осевая прервана только на самом переходе; линии полос и автобусной кончаются и начинаются в разных местах
  zero: 4, // s = 0 — юго-западный конец моста, точка (144, −48.9)
  // Край: западнее моста бордюры в 12,0 и 12,1 м от осевой; на мосту — грань отбойника, 11,7 и 12,2 м (замеры по снимку и панорамам)
  // …от моста до площади — замер края по снимку через 3 м (tools/survey/kerb-edge.py), бордюр на 0,3 м дальше края асфальта.
  // Последняя строка (профиль узла у площади) добавляется при сборке: там край берётся с контура площади, чтобы стык был точным
  kerb: [[-200, 12.0, 12.1], [-14, 12.0, 12.1], [-6, 11.72, 12.2], [63, 11.69, 12.23], [101, 11.64, 12.34], [141, 11.67, 12.46], [165, 11.84, 12.53], [189, 11.78, 12.6], [213, 12.07, 12.66], [225, 12.38, 12.7], [237, 11.9, 12.73], [249, 11.89, 12.6], [256, 12.0, 12.29]],
  surface: [-200, 999], from: 'prospekt-cirk', to: 'prospekt-pobedy', trim: 5382403,
  barrier: { left: [-8.5, 69], right: [-12, 67.5] },
  dashPhase: { right: 4.7, left: 0 }, // по снимку западнее моста: середины штрихов справа на s ≈ −82,3, −74,3, −66,3
  sideDash: { right: [174, 262.1, 'in'], left: [216, 262.1, 'out'] }, // по панорамам x+0296_z-0170 и x+0299_z-0189 // по снимку и панораме h049: отбойник заходит за концы моста
  gaps: [[166.3, 172.5, 'none']],
  right_zones: [[93, 142, 'approach'], [142, 162, 'solid'], [162, 175.5, 'none', 'lanes'], [162, 173.3, 'none', 'bus'], [214, 261.3, [6, 7.8], 'lanes'], [261.3, 999, 'solid', 'lanes']], // у площади по снимку: штрихи 245,2–251,2 и 253–259, сплошная с 261,3
  left_zones: [[162, 179, 'none', 'lanes'], [166.9, 179, 'none', 'bus'], [179, 198, 'solid'], [198, 256, 'approach'], [256, 999, 'solid']], // у самой площади сплошные до (334.7, −220.7)
  // Стоп-линии регулируемого перехода: по развёртке снимка Esri (выпуск 49059) — s = 161,7 и 178,7, от осевой до края; совпало с замером сессии разметки
  stops: [[162, 'right'], [179, 'left']],
}, {
  id: 'zaharova',
  name: 'улица Захарова от площади Победы',
  source: 'Esri World Imagery 07.06.2025, развёртка вдоль осевой, замер сессии разметки 28.12.2026: осевая по нарисованной сплошной (до 0,1 м), линии полос — разброс 0,03 м; правый край при s 0–100 закрыт тенью и принят как дальше',
  ref: [[481.89, -238.03], [537.61, -171.23], [578.13, -119.09], [597.67, -95.01]], zero: 0,
  right: [drive(3.0), drive(3.05)], left: [drive(3.1), drive(2.95)], defaultLine: 'none', // осевая двойная: на снимке 0,2 м на точку две линии сливались, по панорамам 2026 года их две
  kerb: [[0, 6.05, 6.05], [9, 6.05, 6.05], [55, 6.05, 6.05], [70, 6.55, 6.05], [80, 6.55, 6.05], [100, 6.7, 6.05], [184.1, 6.7, 6.05]],
  surface: [0, 999], from: 'zaharova-pobedy', to: 'zaharova-184', trimStart: [-2, 5382402],
  gaps: [[97.9, 113.5, 'none']], // перекрёсток с боковой улицей и регулируемый переход
  right_zones: [[14.1, 61, [6.6, 7.8]], [62, 82, 'solid'], [115, 173, [2.2, 8]], [178, 999, [6.6, 7.8]]],
  left_zones: [[0, 2.8, 'solid'], [4.2, 50.6, [6.7, 7.95]], [56.4, 96, [2.2, 7.5]], [118.6, 138.8, 'solid'], [139.9, 999, [6.6, 7.8]]],
  stops: [[82, 'right'], [118.3, 'left']],
}, {
  id: 'kiseleva',
  name: 'улица Киселёва от площади Победы',
  source: 'тот же снимок и тот же замер; левый край при s 80–140 не измерен (тени) и проведён по прямой между соседними замерами',
  ref: [[387.76, -353.52], [370.83, -374.33], [328.51, -425.03], [305.86, -453.03], [294.65, -467.12], [279.45, -485.69], [267.85, -499.45], [247.43, -522.78]], zero: 0,
  right: [drive(2.94), drive(2.91)], left: [drive(3.0), drive(2.7)], defaultLine: 'none',
  // Осевая двойная (панорамы 2026 года); на s 0–18,9 — линия 1.11: слева штрихи 3,7 м через 1,2 (один из них 13,9–17,6), это выезд с Коммунистической налево
  centreSoft: [[0, 18.9, 'left', 3.7, 4.9, 4.1]],
  kerb: [[0, 5.7, 5.85], [9, 5.7, 5.85], [60, 5.7, 5.85], [70, 6.7, 5.85], [80, 6.7, 5.85], [140, 5.7, 6.0], [220.4, 5.7, 6.0]],
  surface: [0, 999], from: 'kiseleva-pobedy', to: 'kiseleva-220', trimStart: [-3, 5382403, 5382402],
  gaps: [[51.2, 64, 'none']], // выезд справа; сквозь «зебру» на s 33–37 осевая идёт без разрыва
  right_zones: [[0, 2.1, [2.2, 8]], [3.9, 10.1, [6.3, 8]], [11.9, 33, 'solid'], [40, 101, [0.8, 4]]], // после s = 101 одна полоса и стоянка у края
  left_zones: [[2, 24, [6.6, 7.8]], [25.5, 33, 'solid'], [37, 57.5, 'solid'], [59, 66, [2.2, 8]]],
  stops: [], // стоп-линий нет: перед неровностью два ряда белых квадратов, их рисует src/streetMarks.ts; пустой список не даёт общим правилам поставить свою стоп-линию
}, {
  id: 'kommunisticheskaya',
  name: 'Коммунистическая улица у примыкания к улице Киселёва',
  source: 'замер сессии разметки 28.12.2026: снимок Esri и две панорамы сошлись до 0,3 м. Ось из OSM здесь на 2,3 м юго-восточнее, ширина в OSM 7,4 м вместо 5,3',
  // Одностороннее, к Киселёва (навстречу ref). s = 0 — на проезжей части Киселёва, её левый бордюр (5,7 м от осевой) пересекает путь на s = 2,7.
  // Разрыв бордюра Киселёва: её s от −0,5 до 17 — отсюда уход углов в стороны на 6,25 и 5,95 м; прямые края начинаются на s = 10,3 (юго-восток) и 9,5 (северо-запад)
  // Ось сдвинута на 0,4 м к северо-западу от первого замера: по снимку при s ≈ 20 края лежали на −2,2 и +2,7 м (сессия разметки, 28.12.2026)
  ref: [[379.86, -358.45], [334.32, -319.39]], zero: 0,
  right: [drive(2.65)], left: [drive(2.65)], centre: 'none', defaultLine: 'none', oneway: 'back', osm: 478327831,
  // С s = 27 слева (юго-восток) карман стоянки: уступ прямой, глубина 2,85 м (панорамы x+0340_z-0326 h052 и x+0363_z-0344 h232, сессия разметки).
  // На месте это плитка вровень с асфальтом, бордюр за ней; в игре пока тот же асфальт
  kerb: [...mouth(2.7, 2.65, { to: 10.3, add: 6.25 }, { to: 9.5, add: 5.95 }, 26.9), [27, 5.5, 2.65], [60, 5.5, 2.65]],
  surface: [2.2, 60], from: 'kiseleva-kommunisticheskaya', to: 'kommunisticheskaya-60',
  gaps: [], right_zones: [], left_zones: [],
}, {
  id: 'proezd-doma-38',
  name: 'проезд у дома 38 (дублёр проспекта) у примыкания к улице Захарова',
  source: 'замер сессии разметки 28.12.2026 (снимок и панорамы, 0,3–0,5 м; углы хуже) и схема Яндекса, приведённая к карте: края проезда по схеме на −2,8…−1,9 и +2,4…+2,7 м от этой оси. Ось из OSM здесь на 3 м юго-восточнее, ширина 7,4 м вместо 5,3',
  // Одностороннее, от Захарова (по ходу ref). Правый бордюр Захарова пересекает путь на s = 5,2; асфальт участка начинается на s = 4,7.
  // Справа (северо-запад) бордюр огибает нос тротуара и уходит к выезду с кольца; слева угол к Захарова пологий — точки сессии разметки.
  // Схема показывает левый угол острее (радиус 1–1,5 м): перепроверить по крупным снимкам схемы
  ref: [[478.4, -240.83], [427.91, -198.33]], zero: 0,
  right: [drive(2.65)], left: [drive(2.65)], centre: 'dash', defaultLine: 'none', oneway: 'forward', osm: 80436505,
  kerb: [[0, 11.4, 8.1], [4.7, 11.4, 8.1], [5.2, 11.4, 8.1], [5.6, 9.0, 7.0], [5.9, 7.6, 6.5], [6.4, 6.5, 6.1], [6.8, 5.9, 5.8], [8.03, 4.26, 5.1], [8.3, 4.15, 5.0], [9.9, 3.55, 4.1], [10.81, 3.22, 3.6], [11.8, 2.98, 3.23], [12.33, 2.86, 3.1], [13.4, 2.74, 2.87], [13.77, 2.69, 2.84], [15.7, 2.66, 2.75], [17.5, 2.65, 2.65], [66, 2.65, 2.65]],
  surface: [4.7, 66], from: 'zaharova-proezd-38', to: 'proezd-38-66',
  gaps: [[0, 33, 'none'], [33, 999, [2.1, 8.1]]], // посередине прерывистая 2,1 м через 6, первый штрих на s ≈ 33
  right_zones: [], left_zones: [],
}, {
  id: 'prospekt-pobedy-sv',
  name: 'проспект Независимости: от площади Победы на северо-восток до стоп-линии у перехода',
  source: 'Esri World Imagery 07.06.2025 (references/esri-prospekt-pobedy-sv.jpg, 20 см на точку): осевая — середина двойной сплошной в семи окнах по 20–30 м (прямая, разброс 0,03 м); линии полос — tools/survey/lane-widths.py; виды линий и места их смены — по развёртке tools/survey/strip.py (до 0,3 м)',
  // Справа (по ходу от площади) линии сходятся к осевой на 0,15 м за 180 м: взято среднее, ошибка до 0,08 м. Слева — без изменений по всей длине.
  ref: [[478.02, -351.69], [592.36, -489.41]], zero: 0, // конец — в метре за стоп-линией, перед закруглениями перекрёстка
  right: [drive(3.27), drive(2.75), drive(2.71), bus(3.07)], left: [drive(3.22), drive(2.75), drive(2.76), bus(2.92)],
  // Край асфальта по снимку (tools/survey/kerb-edge.py): слева 11,34 ± 0,04 м по всей длине; справа виден только на s 96–120 (11,5 м), остальное в тени домов.
  // Бордюр на 0,3 м дальше края, как на участке до площади. Первая и последняя строки заменяются при сборке профилем обрезанного контура (стык с площадью и с дорогой дальше)
  kerb: [[0, 11.65, 11.85], [6, 11.65, 11.85], [60, 11.65, 11.85], [130, 11.65, 11.75], [173, 11.65, 11.75], [179, 11.65, 11.75]],
  surface: [0, 179], from: 'pobedy-prospekt-sv', to: 'prospekt-sv-perehod', through: 5382402, fixedEnd: true,
  dashPhase: { right: 5.3, left: 0 }, // справа штрихи 5,3–7,3, дальше через 8 м (13 штрихов подряд по снимку)
  gaps: [],
  // От площади: обычные штрихи до s = 110, линия приближения 110–158, сплошная до стоп-линии на s = 178. Линия автобусной полосы сплошная всю длину.
  right_zones: [[0, 1, 'none', 'lanes'], [0, 7.8, 'none', 'bus'], [110, 158, [6, 8], 'lanes'], [158, 178, 'solid', 'lanes'], [178, 999, 'none']],
  // К площади: обычные штрихи с шагом 7,85 м (18 штрихов), перед площадью линия приближения s 2–40; линия автобусной полосы на s 2–34 прерывистая (6 через 2)
  left_zones: [[0, 2, 'none'], [2, 42, [6, 8], 'lanes'], [42, 46.9, 'none', 'lanes'], [46.9, 999, [2, 7.85], 'lanes'], [2, 34, [6, 8], 'bus']],
  stops: [[178, 'right']],
}, {
  id: 'prospekt-kozlova-sv',
  name: 'проспект Независимости за перекрёстком с Козлова и Машерова, до края карты',
  source: 'замер сессии разметки 28.12.2026 (references/zamery/kozlova-masherova.md): положение линий — Esri 07.06.2025, прямые на 228 м, разброс 0,05–0,08 м; виды линий — схема z=20, проверка по шести панорамам',
  // За перекрёстком проспект повёрнут на 9° влево. Двойная здесь шире обычной (0,66 м между серединами линий) — в игре пока стандартная 0,38 м.
  // Бордюр не измерен: взят как жёлтая линия + 0,28 м (слева 11,9, справа 11,75) — перепроверить tools/survey/kerb-edge.py
  ref: [[625.7, -535.91], [669.53, -609.9]], zero: 0,
  right: [drive(3.3), drive(2.75), drive(2.73), bus(3.25)], left: [drive(3.3), drive(2.75), drive(2.78), bus(3.35)],
  kerb: [[0, 12.18, 12.03], [6, 12.18, 12.03], [80, 12.18, 12.03], [86, 12.18, 12.03]],
  surface: [0, 86], from: 'prospekt-kozlova', to: 'prospekt-sv-kray', through: 'prospekt-pobedy-sv', fixedStart: true,
  // У автобусных полос рядом со сплошной идёт прерывистая со стороны общих полос: там на автобусную полосу заезжать можно
  sideDash: { right: [0, 59, 'in'], left: [21, 78, 'in'] },
  gaps: [],
  right_zones: [[0, 4, 'none', 'lanes'], [4, 999, [2.2, 8], 'lanes']], // один из штрихов на s 76–78
  left_zones: [[0, 0.6, 'none'], [0.6, 20.5, 'solid', 'lanes'], [20.5, 22, 'none', 'lanes'], [22, 69, [6.4, 8.1], 'lanes'], [69, 75.2, 'none', 'lanes'], [75.2, 999, [2.2, 8.1], 'lanes']],
  stops: [[0.6, 'left']],
}];

// Прерывистая линия: обычная — штрих 2 м через 6; линия приближения перед переходом и перекрёстком — штрих 6 м через 2 (измерено там же)
const NORMAL = [2, 8], APPROACH = [6, 8];

interface Hit { section: Section; /** путь вдоль осевой от точки zero, м */ s: number; /** смещение вправо от осевой, м */ o: number; d: V2; /** границы участка по s */ from: number; to: number }
const seg = (a: V2, b: V2) => Math.hypot(b[0] - a[0], b[1] - a[1]);
/** Путь s первой точки ref (отрицательный, если zero не первая). */
const startOf = (sec: Section) => -sec.ref.slice(1, sec.zero + 1).reduce((t, p, i) => t + seg(sec.ref[i], p), 0);
function project(sec: Section, x: number, z: number): Hit | null {
  let best: Hit | null = null, dist = Infinity, s0 = startOf(sec); const from = s0;
  for (let i = 1; i < sec.ref.length; i++) {
    const a = sec.ref[i - 1], b = sec.ref[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]), d: V2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    const t = (x - a[0]) * d[0] + (z - a[1]) * d[1], c = Math.max(0, Math.min(l, t)), o = (x - a[0]) * -d[1] + (z - a[1]) * d[0], far = Math.hypot(t - c, o);
    if (far < dist && t > -0.01 && (t < l + 0.01 || i < sec.ref.length - 1)) { dist = far; best = { section: sec, s: s0 + c, o, d, from, to: 0 }; }
    s0 += l;
  }
  if (best) best.to = s0;
  return best && dist < 40 ? best : null;
}
const sum = (lanes: Lane[], n = lanes.length) => lanes.slice(0, n).reduce((t, l) => t + l.w, 0);

/** Полоса модели в точке: сторона, номер от осевой, назначение, середина полосы. null — точка вне перенесённых участков. */
export function laneAt(x: number, z: number) {
  for (const sec of SECTIONS) {
    const h = project(sec, x, z); if (!h || h.s <= h.from || h.s >= h.to) continue;
    const side = h.o >= 0 ? 'right' : 'left', lanes = sec[side], off = Math.abs(h.o); let from = 0;
    for (let k = 0; k < lanes.length; k++) {
      if (off < from + lanes[k].w) { const mid = (from + lanes[k].w / 2) * (h.o >= 0 ? 1 : -1) - h.o; return { section: sec, side, index: k, kind: lanes[k].kind, centre: [x - h.d[1] * mid, z + h.d[0] * mid] as V2, s: h.s, o: h.o }; }
      from += lanes[k].w;
    }
  }
  return null;
}
/** Точка лежит на участке, размеченном по модели: правила-генераторы здесь свои линии не рисуют. */
export const inSection = (x: number, z: number, pad = 0.4) => SECTIONS.some((sec) => { const h = project(sec, x, z); return !!h && h.s > h.from && h.s < h.to && h.o < sum(sec.right) + pad && h.o > -sum(sec.left) - pad; });
/** Сдвигает точку (стрелку, букву «А») на середину той полосы модели, в которую она попала; вне модели возвращает как есть. */
export const snapLane = (x: number, z: number): V2 => laneAt(x, z)?.centre ?? [x, z];

/** Куда поставить машину: середина крайней правой полосы общего пользования с той стороны осевой, где точка. Вне модели — null. */
export function spawnLane(x: number, z: number): V2 | null {
  for (const sec of SECTIONS) {
    // Точка может стоять и за краем крайней полосы (на бордюре, на тротуаре): сторону определяем по знаку смещения, с запасом 6 м
    const h = project(sec, x, z); if (!h || h.s <= h.from || h.s >= h.to || h.o > sum(sec.right) + 6 || h.o < -sum(sec.left) - 6) continue;
    const sign = h.o >= 0 ? 1 : -1, lanes = sign > 0 ? sec.right : sec.left, k = lanes.map((l) => l.kind).lastIndexOf('drive'); if (k < 0) continue;
    const mid = (sum(lanes, k) + lanes[k].w / 2) * sign - h.o;
    return [x - h.d[1] * mid, z + h.d[0] * mid];
  }
  return null;
}

/** Край проезжей части на пути s: [слева, справа] от осевой. */
function kerbAt(sec: Section, s: number): [number, number] {
  const t = sec.kerb; if (s <= t[0][0]) return [t[0][1], t[0][2]];
  for (let i = 1; i < t.length; i++) if (s <= t[i][0]) { const k = (s - t[i - 1][0]) / (t[i][0] - t[i - 1][0]); return [t[i - 1][1] + (t[i][1] - t[i - 1][1]) * k, t[i - 1][2] + (t[i][2] - t[i - 1][2]) * k]; }
  return [t[t.length - 1][1], t[t.length - 1][2]];
}
/** Точка осевой на пути s и нормаль вправо. */
function pointAt(sec: Section, s: number): { p: V2; n: V2 } {
  let s0 = startOf(sec);
  for (let i = 1; i < sec.ref.length; i++) {
    const a = sec.ref[i - 1], b = sec.ref[i], l = seg(a, b);
    if (s <= s0 + l || i === sec.ref.length - 1) { const d: V2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], t = s - s0; return { p: [a[0] + d[0] * t, a[1] + d[1] * t], n: [-d[1], d[0]] }; }
    s0 += l;
  }
  throw new Error('пустой участок');
}
/**
 * Асфальт участков, построенный прямо из модели: многоугольник от левого края до правого по таблице kerb.
 * Так край дороги, полосы и разметка берутся из одного источника и не могут разойтись.
 */
export function sectionSurfaces(): { id: number; outer: V2[] }[] {
  return SECTIONS.flatMap((sec, k) => {
    if (!sec.surface) return [];
    const end = startOf(sec) + sec.ref.slice(1).reduce((t, q, i) => t + seg(sec.ref[i], q), 0); // асфальт не длиннее самого участка
    const from = Math.max(sec.surface[0], startOf(sec)), to = Math.min(sec.surface[1], end), stops = new Set([from, to]); let s = startOf(sec);
    sec.ref.forEach((p, i) => { if (i) s += seg(sec.ref[i - 1], p); if (s > from + 0.5 && s < to - 0.5) stops.add(s); });
    for (const [t] of sec.kerb) if (t > from + 0.5 && t < to - 0.5) stops.add(t);
    const L: V2[] = [], R: V2[] = [];
    for (const t of [...stops].sort((a, b) => a - b)) { const { p, n } = pointAt(sec, t), [l, r] = kerbAt(sec, t); L.push([p[0] - n[0] * l, p[1] - n[1] * l]); R.push([p[0] + n[0] * r, p[1] + n[1] * r]); }
    return [{ id: -100 - k, outer: [...R, ...L.reverse()] }];
  });
}
/** Концы участков, по которым обрезаются контуры из OSM. join получает точки, где линия конца пересекла контур: по ним задаётся профиль узла. */
export function sectionCuts() {
  const cuts: { ids: number[]; p: V2; d: V2; keep: 'ahead' | 'behind'; local: boolean; /** линия конца участка: за ней контур остаётся отдельным куском */ tail?: { p: V2; d: V2 }; /** номер контура, которым становится кусок за концом участка */ tailId?: number; join(points: V2[], tailPoints?: V2[]): void }[] = [];
  for (const sec of SECTIONS) {
    const n = sec.ref.length, total = sec.ref.slice(1).reduce((t, q, i) => t + seg(sec.ref[i], q), 0), start = startOf(sec), end = start + total;
    const profile = (p: V2, d: V2, points: V2[]) => points.map((q) => (q[0] - p[0]) * -d[1] + (q[1] - p[1]) * d[0]);
    if (sec.trim !== undefined) {
      const a = sec.ref[n - 2], p = sec.ref[n - 1], l = seg(a, p), d: V2 = [(p[0] - a[0]) / l, (p[1] - a[1]) / l];
      cuts.push({ ids: [sec.trim], p, d, keep: 'ahead', local: false, join(points) {
        const o = profile(p, d, points); if (o.length < 2) return;
        sec.kerb = sec.kerb.filter((r) => r[0] < end - 0.5); sec.kerb.push([end, -Math.min(...o), Math.max(...o)]);
      } });
    }
    if (sec.through !== undefined) {
      const p0 = sec.ref[0], b = sec.ref[1], l0 = seg(p0, b), d0: V2 = [(b[0] - p0[0]) / l0, (b[1] - p0[1]) / l0], a = sec.ref[n - 2], p1 = sec.ref[n - 1], l1 = seg(a, p1), d1: V2 = [(p1[0] - a[0]) / l1, (p1[1] - a[1]) / l1];
      const from = typeof sec.through === 'string' ? -500 - SECTIONS.findIndex((k) => k.id === sec.through) : sec.through;
      cuts.push({ ids: [from], tailId: -500 - SECTIONS.indexOf(sec), p: p0, d: d0, keep: 'behind', local: false, tail: { p: p1, d: d1 }, join(points, tailPoints = []) {
        const o = profile(p0, d0, points), e = profile(p1, d1, tailPoints);
        if (o.length >= 2 && !sec.fixedStart) { sec.kerb = sec.kerb.filter((r) => r[0] > start + 0.5); sec.kerb.unshift([start, -Math.min(...o), Math.max(...o)]); }
        if (e.length >= 2 && !sec.fixedEnd) { sec.kerb = sec.kerb.filter((r) => r[0] < end - 0.5); sec.kerb.push([end, -Math.min(...e), Math.max(...e)]); }
      } });
    }
    if (sec.trimStart) {
      const p = sec.ref[0], b = sec.ref[1], l = seg(p, b), d: V2 = [(b[0] - p[0]) / l, (b[1] - p[1]) / l];
      cuts.push({ ids: sec.trimStart, p, d, keep: 'behind', local: true, join(points) {
        // Край устья берётся с обрезанного контура там, где он есть; где нет — остаётся измеренный
        const o = profile(p, d, points), [l0, r0] = kerbAt(sec, start), left = Math.max(l0, ...o.filter((v) => v < -1).map((v) => -v)), right = Math.max(r0, ...o.filter((v) => v > 1));
        sec.kerb = sec.kerb.filter((r) => r[0] > start + 0.5); sec.kerb.unshift([start, left, right]);
      } });
    }
  }
  return cuts;
}
/** Расхождения концов участков с их узлами: положение и профиль должны совпадать до 5 см. */
export function nodeFindings() {
  const out: { kind: string; x: number; z: number; depth: number }[] = [];
  for (const sec of SECTIONS) for (const [id, at] of [[sec.from, startOf(sec)], [sec.to, 1e9]] as [string, number][]) { const node = NODES.find((k) => k.id === id); if (node && !node.left) [node.left, node.right] = kerbAt(sec, at); } // профиль узла, заданный обрезкой контура
  for (const sec of SECTIONS) for (const [id, s, p] of [[sec.from, startOf(sec), sec.ref[0]], [sec.to, startOf(sec) + sec.ref.slice(1).reduce((t, q, i) => t + seg(sec.ref[i], q), 0), sec.ref[sec.ref.length - 1]]] as [string, number, V2][]) {
    const node = NODES.find((k) => k.id === id), [l, r] = kerbAt(sec, s);
    const gap = node ? Math.max(Math.hypot(node.p[0] - p[0], node.p[1] - p[1]), Math.abs(node.left - l), Math.abs(node.right - r)) : 99;
    if (gap > 0.05) out.push({ kind: 'node', x: p[0], z: p[1], depth: Math.round(gap * 100) / 100 });
  }
  return out;
}
/**
 * Переносит оси дорог из OSM, которые участки заменяют (поле osm), на осевые участков и ставит им ширину участка.
 * Вершины на проезжей части главной улицы (первые 3 м участка) остаются на месте: по ним дороги состыкованы в карте.
 */
export function alignRoads(roads: { id: number; pts: V2[]; width: number }[]) {
  for (const sec of SECTIONS) {
    const r = sec.osm === undefined ? undefined : roads.find((q) => q.id === sec.osm); if (!r) continue;
    const start = startOf(sec), end = start + sec.ref.slice(1).reduce((t, q, i) => t + seg(sec.ref[i], q), 0), out: V2[] = [];
    const where = r.pts.map((p) => { const h = project(sec, p[0], p[1]); return h && Math.abs(h.o) < 8 && h.s > start + 3 && h.s < end - 0.05 ? h.s : null; });
    r.pts.forEach((p, i) => {
      const s = where[i], prev = i ? where[i - 1] : null;
      if (s === null && prev !== null) out.push(pointAt(sec, end).p); // дорога уходит за конец участка: до него идёт по осевой участка
      if (s !== null && prev === null && i) out.push(pointAt(sec, start + 3).p);
      out.push(s === null ? p : pointAt(sec, s).p);
    });
    r.pts = out; r.width = sum(sec.right) + sum(sec.left);
  }
}
/**
 * Перекрёстки сети: асфальт между узлами участков одним многоугольником, с вырезами под приподнятые площадки и островки.
 * `replaces` — участок, после которого остался кусок старого контура между узлами: перекрёсток встаёт на его место.
 * `open` — отрезки края, где бордюра нет (дорога продолжается дальше по общим правилам).
 */
export interface Junction { id: string; name: string; source: string; replaces: string; outer: V2[]; holes: V2[][]; open: [V2, V2][]; /** вырезы под трамвайные площадки добавляет город из src/tram.ts */ tram?: true; /** отрезки края с пониженным бордюром */ low?: [V2, V2][] }
// Система координат перекрёстка с Козлова и Машерова — вдоль трамвайной оси: t от (554.99, −553.98) к Козлова, o вправо по ходу
export const KT = (t: number, o: number): V2 => [554.99 + 0.78904 * t - 0.61434 * o, -553.98 + 0.61434 * t + 0.78904 * o];
export const JUNCTIONS: Junction[] = [{
  id: 'kozlova-masherova',
  name: 'перекрёсток проспекта Независимости с улицами Козлова и Машерова (с трамваем)',
  source: 'края улиц — Esri 07.06.2025 (tools/survey/kerb-edge.py, край + 0,3 м): Машерова −15,4 и +16,7 (юг — по концу стоп-линии, сам край в тени), Козлова −17,4 и +13,0; закругления четырёх углов — снимок с беспилотника 01.09.2018 (OpenAerialMap, 8 см на точку, Darafei Praliaskouski, CC BY 4.0), привязанный к Esri по пяти краям, с поправкой +0,3 по t и +0,6 по o до измеренных краёв; площадки и островок трамвая — обследование сессии «Здания» (src/tram.ts). Точность углов около 0,4 м. Улицы за перекрёстком до края карты (28.12.2026): Козлова — развёртка снимка с беспилотника (северный край прямой до t = 167, дальше сужается; южный прямой); Машерова — расстояния от оси трамвая (ось из src/tram.ts) по развёртке вдоль кривой оси (tools/survey/strip-path.py): север — край газона по беспилотнику 2018 года, юг — беспилотник, а на s 26–53 край плитки стоянки по Esri 2025 года (в 2018 году там был сплошной асфальт стоянки). Точность на Машерова около 0,3 м; переход края у въезда во двор (s 53–62) в тени на всех выпусках Esri — проведён прямой',
  replaces: 'prospekt-pobedy-sv',
  outer: [
    // Машерова от края карты, северный край (газон): 14,9 м от оси трамвая; у остановки автобуса (t > 6) край ближе к оси на 1,1 м
    [531.29, -626.85], [533.77, -621.39], [536.26, -615.96], [538.75, -610.53], [541.26, -605.08], [543.79, -599.58], [546.2, -594.33], [548.7, -589.23], [551.3, -584.12], [554.49, -578.51], [558.12, -573.95], [562.63, -569.47], [567.53, -565.24],
    KT(6.7, -15.4), KT(44, -15.4), KT(46.3, -15.45), KT(48.8, -15.9), KT(50.3, -17.4), KT(50.9, -19.4), KT(52.3, -22.9), KT(54.0, -26.4), KT(54.9, -28.0), // Машерова у перекрёстка и северо-западный угол
    [615.47, -542.55], [636.3, -530.21], // поперёк начала участка prospekt-kozlova-sv (с заходом на него 0,5 м)
    KT(79.3, -27.5), KT(79.4, -25.0), KT(79.8, -22.2), KT(81.0, -20.0), KT(84.3, -18.2), KT(88.3, -17.6), KT(91.8, -17.4), // северо-восточный угол
    KT(164.2, -17.4), KT(167.2, -17.4), KT(170.2, -16.92), KT(185, -14.57), KT(185, 13.0), // Козлова: северный край до конца площадки, дальше сужение; срез за краем карты; южный край прямой
    KT(92.3, 13.0), KT(90.8, 13.3), KT(87.3, 14.6), KT(84.3, 17.1), KT(82.3, 20.6), KT(81.3, 24.1), KT(81.0, 26.8), // юго-восточный угол
    [601.08, -481.52], [583.08, -496.47], // поперёк конца участка prospekt-pobedy-sv
    KT(57.4, 26.5), KT(55.9, 23.6), KT(53.6, 20.2), KT(49.8, 17.6), KT(45.3, 16.9), KT(40, 16.7), KT(6.5, 16.72), // юго-западный угол и южный край Машерова
    // Машерова к краю карты, южный край: 18,3 м от оси трамвая; за въездом во двор (s 53–62) — край плитки стоянки, дальше газон
    [542.18, -543.24], [535.09, -549.95], [528.4, -557.88], [526.59, -561.82], [525.29, -565.41], [524.33, -568.69], [522.88, -571.7], [518.59, -581.24], [514.71, -590.65], [513.17, -594.35], [511.35, -599.03], [509.26, -603.59], [506.75, -609.07], [504.26, -614.54],
  ],
  // Вырезы под площадки и островок трамвая берутся из src/tram.ts (tramPlatforms) при постройке города: источник один
  holes: [], tram: true,
  // Где бордюр понижен до 3 см: переход через площадку Козлова (t 91,2…99,4), обе её стороны; конец площадки Машерова опущен для пешеходов
  low: [[KT(91.2, -7.33), KT(99.4, -7.28)], [KT(91.2, -3.7), KT(99.4, -3.7)], [KT(40.3, 1.65), KT(40.3, 4.75)]],
  open: [[[531.29, -626.85], [504.26, -614.54]], [KT(185, -14.57), KT(185, 13.0)]],
}];
/** Точка на открытом крае перекрёстка: бордюр там не ставится. */
export function openEdge(x: number, z: number) {
  for (const j of JUNCTIONS) for (const [a, b] of j.open) { const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz))); if (Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z) < 0.6) return true; }
  return false;
}
/** Точка внутри перекрёстка сети (по его внешнему контуру). */
export function inJunction(x: number, z: number) {
  for (const j of JUNCTIONS) { let inside = false; const r = j.outer; for (let i = 0, k = r.length - 1; i < r.length; k = i++) if (r[i][1] > z !== r[k][1] > z && x < ((r[k][0] - r[i][0]) * (z - r[i][1])) / (r[k][1] - r[i][1]) + r[i][0]) inside = !inside; if (inside) return true; }
  return false;
}
/** Точка у пониженного бордюра перекрёстка (переход через площадку). */
export function lowEdge(x: number, z: number) {
  for (const j of JUNCTIONS) for (const [a, b] of j.low ?? []) { const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz))); if (Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z) < 0.7) return true; }
  return false;
}
/** Номер контура, который занимает перекрёсток: кусок старого контура за концом участка `replaces`. */
export const junctionSurfaceId = (j: Junction) => -500 - SECTIONS.findIndex((k) => k.id === j.replaces);
/** Концы стоп-линии участка — те же, по которым она рисуется: от осевой до края своей стороны. */
export function stopLineOf(id: string, s: number, side: 'left' | 'right'): [V2, V2] {
  const sec = SECTIONS.find((k) => k.id === id); if (!sec) throw new Error(`Нет участка ${id}`);
  const { p, n } = pointAt(sec, s), [l, r] = kerbAt(sec, s), k = side === 'right' ? 1 : -1, far = (side === 'right' ? r : l) - 0.25;
  return [[p[0] + n[0] * 0.15 * k, p[1] + n[1] * 0.15 * k], [p[0] + n[0] * far * k, p[1] + n[1] * far * k]];
}
/** Точка лежит на участке, у которого стоп-линии заданы в модели: по общим правилам их там рисовать не нужно. */
export function ownStops(x: number, z: number) { const at = locate(x, z); return !!at && at.offset < 0.5 && !!SECTIONS.find((k) => k.id === at.id)?.stops; }
/**
 * Место у дороги по привязке к участку: s — метр пути вдоль осевой, side — сторона, offset — метров от грани бордюра
 * наружу (отрицательный — на проезжую часть). Так ставятся знаки, столбы, фонари и тротуар: при уточнении осевой или края
 * они сдвигаются вместе с дорогой. Возвращает точку, направление дороги и направление «от дороги».
 */
export function placeAt(id: string, s: number, side: 'left' | 'right', offset = 0): { p: V2; along: V2; out: V2 } {
  const sec = SECTIONS.find((k) => k.id === id); if (!sec) throw new Error(`Нет участка ${id}`);
  const { p, n } = pointAt(sec, s), [l, r] = kerbAt(sec, s), k = side === 'right' ? r + offset : -(l + offset), out: V2 = side === 'right' ? n : [-n[0], -n[1]];
  return { p: [p[0] + n[0] * k, p[1] + n[1] * k], along: [n[1], -n[0]], out };
}
/** Обратная привязка: какому участку, метру пути, стороне и отступу от бордюра соответствует точка. null — точка не у участка сети. */
export function locate(x: number, z: number): { id: string; s: number; side: 'left' | 'right'; offset: number } | null {
  for (const sec of SECTIONS) {
    const h = project(sec, x, z); if (!h || h.s < h.from || h.s > h.to || Math.abs(h.o) > 40) continue;
    const [l, r] = kerbAt(sec, h.s);
    return { id: sec.id, s: h.s, side: h.o >= 0 ? 'right' : 'left', offset: h.o >= 0 ? h.o - r : -h.o - l };
  }
  return null;
}
/** В этой точке края дороги стоит отбойник, а не бордюр. */
export function barrierAt(x: number, z: number) {
  for (const sec of SECTIONS) {
    if (!sec.barrier) continue; const h = project(sec, x, z); if (!h) continue;
    const [l, r] = kerbAt(sec, h.s), range = h.o < 0 ? sec.barrier.left : sec.barrier.right;
    if (h.s >= range[0] && h.s <= range[1] && Math.abs(Math.abs(h.o) - (h.o < 0 ? l : r)) < 1.5) return true;
  }
  return false;
}

/** Рисует разметку участков модели: двойную осевую, прерывистые между полосами, сплошную у автобусной. skip — здесь линий нет (переход). */
export function drawSections(mark: Mesher, white: THREE.Color) {
  for (const sec of SECTIONS) {
    const single = sec.centre === 'single', lines: { o: number; kind: 'solid' | 'dash'; dir: 1 | -1 }[] = sec.centre === 'none' ? [] : sec.centre === 'dash' ? [{ o: 0, kind: 'dash', dir: 1 }] : single ? [{ o: 0, kind: 'solid', dir: 1 }] : [{ o: -0.19, kind: 'solid', dir: 1 }, { o: 0.19, kind: 'solid', dir: 1 }];
    for (const [lanes, dir] of [[sec.right, 1], [sec.left, -1]] as const) for (let k = 1; k < lanes.length; k++) lines.push({ o: sum(lanes, k) * dir, kind: lanes[k].kind === 'bus' || lanes[k - 1].kind === 'bus' ? 'solid' : 'dash', dir });
    const STEP = 0.5; let s0 = startOf(sec);
    for (let i = 1; i < sec.ref.length; i++) {
      const a = sec.ref[i - 1], b = sec.ref[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]), d: V2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
      // Куски равной длины без остатка: иначе последний неполный кусок перед концом отрезка пропадал (просвет на стыке с площадью)
      const count = Math.max(1, Math.round(l / STEP)), step = l / count;
      for (let t = step / 2; t < l; t += step) {
        const s = s0 + t;
        for (const line of lines) {
          // Вид линии на этом метре задан зонами участка: без линий (переход между стоп-линиями), сплошная, линия приближения, обычная
          const target = line.kind === 'solid' ? 'bus' : 'lanes';
          const hit = (line.o > 0.3 ? sec.right_zones : line.o < -0.3 ? sec.left_zones : sec.gaps).find(([from, to, , only]) => s >= from && s < to && (!only || only === target)), zone = hit?.[2] ?? (Math.abs(line.o) < 0.3 ? undefined : sec.defaultLine ?? 'normal');
          if (zone === 'none') continue;
          // Зона-шаблон [штрих, шаг] делает прерывистой и линию автобусной полосы (перед площадью её можно пересекать)
          if ((line.kind === 'dash' && zone !== 'solid') || Array.isArray(zone)) { const [stroke, period] = Array.isArray(zone) ? zone : zone === 'approach' ? APPROACH : NORMAL, shift = Array.isArray(zone) ? hit![0] : zone === 'approach' ? 0 : (line.o > 0 ? sec.dashPhase?.right : sec.dashPhase?.left) ?? 0; if ((((s - shift) % period) + period) % period >= stroke) continue; }
          const x = a[0] + d[0] * t - d[1] * line.o, z = a[1] + d[1] * t + d[0] * line.o;
          // Осевая 1.11: прерывистая половина рисуется штрихами, а в реестр идёт сплошной полосой вида «мягкая» — по ней правила узнают сторону, с которой пересекать можно
          const mix = !single && Math.abs(line.o) < 0.3 ? sec.centreSoft?.find(([from, to]) => s >= from && s < to) : undefined;
          if (mix && (mix[2] === 'left') === line.o < 0) {
            if ((((s - mix[5]) % mix[4]) + mix[4]) % mix[4] < mix[3]) mark.quad(x, z, d, step + 0.02, 0.15, 0, white);
            registerLine('soft', [x - d[0] * (step / 2 + 0.01), z - d[1] * (step / 2 + 0.01)], [x + d[0] * (step / 2 + 0.01), z + d[1] * (step / 2 + 0.01)], 'model'); continue;
          }
          mark.quad(x, z, d, step + 0.02, 0.15, 0, white);
          // В реестр для правил: осевая — двойная сплошная (заносится один раз, по середине), сплошная у автобусной полосы, сплошные перед стоп-линией
          const half: V2 = [d[0] * (step / 2 + 0.01), d[1] * (step / 2 + 0.01)];
          if ((single && line.o === 0) || mix) registerLine('centre', [x - half[0], z - half[1]], [x + half[0], z + half[1]], 'model');
          else if (Math.abs(line.o) < 0.3) { if (line.o > 0) registerLine('double', [x + d[1] * line.o - half[0], z - d[0] * line.o - half[1]], [x + d[1] * line.o + half[0], z - d[0] * line.o + half[1]], 'model'); }
          else if (line.kind === 'solid') { if (!Array.isArray(zone)) registerLine('bus', [x - half[0], z - half[1]], [x + half[0], z + half[1]], 'model'); }
          else if (zone === 'solid') registerLine('solid', [x - half[0], z - half[1]], [x + half[0], z + half[1]], 'model');
          // Линия 1.11: прерывистая рядом со сплошной автобусной полосы; в реестр идёт без разрывов — со своей стороны сплошную пересекать можно
          const sd = line.kind === 'solid' && Math.abs(line.o) > 0.3 ? (line.o > 0 ? sec.sideDash?.right : sec.sideDash?.left) : undefined;
          if (sd && s >= sd[0] && s < sd[1]) {
            const o2 = (Math.abs(line.o) + (sd[2] === 'in' ? -0.3 : 0.3)) * Math.sign(line.o), x2 = a[0] + d[0] * t - d[1] * o2, z2 = a[1] + d[1] * t + d[0] * o2;
            if ((((s - sd[0]) % 4) + 4) % 4 < 3) mark.quad(x2, z2, d, step + 0.02, 0.15, 0, white);
            registerLine('soft', [x2 - half[0], z2 - half[1]], [x2 + half[0], z2 + half[1]], 'model');
          }
        }
      }
      s0 += l;
    }
    // Стоп-линии: от осевой до края своей стороны
    for (const [s, side] of sec.stops ?? []) {
      const [a, b] = stopLineOf(sec.id, s, side), { n } = pointAt(sec, s);
      mark.quad((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, [n[1], -n[0]], 0.4, Math.hypot(b[0] - a[0], b[1] - a[1]), 0, white);
      registerLine('stop', a, b, 'model');
    }
  }
}
