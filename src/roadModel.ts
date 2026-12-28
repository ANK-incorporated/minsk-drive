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
type Zone = [from: number, to: number, kind: 'approach' | 'solid' | 'none', /** только для линий между общими полосами или только для линии автобусной */ only?: 'lanes' | 'bus'];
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
  { id: 'prospekt-pobedy', p: [342.5, -220.03], dir: [0.762, -0.647], left: 12.01, right: 12.13, note: 'въезд на площадь Победы с юго-запада: дальше контур площади и разметка по плану (src/victoryMarks.ts)' },
];
const drive = (w: number): Lane => ({ w, kind: 'drive' }), bus = (w: number): Lane => ({ w, kind: 'bus' });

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
  right_zones: [[93, 142, 'approach'], [142, 162, 'solid'], [162, 175.5, 'none', 'lanes'], [162, 173.3, 'none', 'bus'], [211, 999, 'approach']],
  left_zones: [[162, 179, 'none', 'lanes'], [166.9, 179, 'none', 'bus'], [179, 198, 'solid'], [198, 254, 'approach'], [254, 999, 'solid']], // у самой площади сплошные до (334.7, −220.7)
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
  return SECTIONS.filter((sec) => sec.trim !== undefined).map((sec) => {
    const n = sec.ref.length, a = sec.ref[n - 2], p = sec.ref[n - 1], l = seg(a, p), d: V2 = [(p[0] - a[0]) / l, (p[1] - a[1]) / l], end = startOf(sec) + sec.ref.slice(1).reduce((t, q, i) => t + seg(sec.ref[i], q), 0);
    return { id: sec.trim!, p, d, join(points: V2[]) {
      const o = points.map((q) => (q[0] - p[0]) * -d[1] + (q[1] - p[1]) * d[0]); if (o.length < 2) return;
      const left = -Math.min(...o), right = Math.max(...o); sec.kerb = sec.kerb.filter((r) => r[0] < end - 0.5); sec.kerb.push([end, left, right]);
      const node = NODES.find((k) => k.id === sec.to); if (node && !node.left) { node.left = left; node.right = right; }
    } };
  });
}
/** Расхождения концов участков с их узлами: положение и профиль должны совпадать до 5 см. */
export function nodeFindings() {
  const out: { kind: string; x: number; z: number; depth: number }[] = [];
  for (const sec of SECTIONS) for (const [id, s, p] of [[sec.from, startOf(sec), sec.ref[0]], [sec.to, startOf(sec) + sec.ref.slice(1).reduce((t, q, i) => t + seg(sec.ref[i], q), 0), sec.ref[sec.ref.length - 1]]] as [string, number, V2][]) {
    const node = NODES.find((k) => k.id === id), [l, r] = kerbAt(sec, s);
    const gap = node ? Math.max(Math.hypot(node.p[0] - p[0], node.p[1] - p[1]), Math.abs(node.left - l), Math.abs(node.right - r)) : 99;
    if (gap > 0.05) out.push({ kind: 'node', x: p[0], z: p[1], depth: Math.round(gap * 100) / 100 });
  }
  return out;
}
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
    const lines: { o: number; kind: 'solid' | 'dash'; dir: 1 | -1 }[] = [{ o: -0.19, kind: 'solid', dir: 1 }, { o: 0.19, kind: 'solid', dir: 1 }];
    for (const [lanes, dir] of [[sec.right, 1], [sec.left, -1]] as const) for (let k = 1; k < lanes.length; k++) lines.push({ o: sum(lanes, k) * dir, kind: lanes[k].kind === 'bus' || lanes[k - 1].kind === 'bus' ? 'solid' : 'dash', dir });
    const STEP = 0.5; let s0 = startOf(sec);
    for (let i = 1; i < sec.ref.length; i++) {
      const a = sec.ref[i - 1], b = sec.ref[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]), d: V2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
      for (let t = STEP / 2; t < l; t += STEP) {
        const s = s0 + t;
        for (const line of lines) {
          // Вид линии на этом метре задан зонами участка: без линий (переход между стоп-линиями), сплошная, линия приближения, обычная
          const target = line.kind === 'solid' ? 'bus' : 'lanes';
          const zone = (line.o > 0.3 ? sec.right_zones : line.o < -0.3 ? sec.left_zones : sec.gaps).find(([from, to, , only]) => s >= from && s < to && (!only || only === target))?.[2] ?? (Math.abs(line.o) < 0.3 ? undefined : 'normal');
          if (zone === 'none') continue;
          if (line.kind === 'dash' && zone !== 'solid') { const [stroke, period] = zone === 'approach' ? APPROACH : NORMAL, shift = zone === 'approach' ? 0 : (line.o > 0 ? sec.dashPhase?.right : sec.dashPhase?.left) ?? 0; if ((((s - shift) % period) + period) % period >= stroke) continue; }
          const x = a[0] + d[0] * t - d[1] * line.o, z = a[1] + d[1] * t + d[0] * line.o;
          mark.quad(x, z, d, STEP + 0.02, 0.15, 0, white);
          // В реестр для правил: осевая — двойная сплошная (заносится один раз, по середине), сплошная у автобусной полосы, сплошные перед стоп-линией
          const half: V2 = [d[0] * (STEP / 2 + 0.01), d[1] * (STEP / 2 + 0.01)];
          if (Math.abs(line.o) < 0.3) { if (line.o > 0) registerLine('double', [x + d[1] * line.o - half[0], z - d[0] * line.o - half[1]], [x + d[1] * line.o + half[0], z - d[0] * line.o + half[1]], 'model'); }
          else if (line.kind === 'solid') registerLine('bus', [x - half[0], z - half[1]], [x + half[0], z + half[1]], 'model');
          else if (zone === 'solid') registerLine('solid', [x - half[0], z - half[1]], [x + half[0], z + half[1]], 'model');
          // Линия 1.11: прерывистая рядом со сплошной автобусной полосы; в реестр идёт без разрывов — со своей стороны сплошную пересекать можно
          const sd = line.kind === 'solid' && Math.abs(line.o) > 0.3 ? (line.o > 0 ? sec.sideDash?.right : sec.sideDash?.left) : undefined;
          if (sd && s >= sd[0] && s < sd[1]) {
            const o2 = (Math.abs(line.o) + (sd[2] === 'in' ? -0.3 : 0.3)) * Math.sign(line.o), x2 = a[0] + d[0] * t - d[1] * o2, z2 = a[1] + d[1] * t + d[0] * o2;
            if ((((s - sd[0]) % 4) + 4) % 4 < 3) mark.quad(x2, z2, d, STEP + 0.02, 0.15, 0, white);
            registerLine('soft', [x2 - half[0], z2 - half[1]], [x2 + half[0], z2 + half[1]], 'model');
          }
        }
      }
      s0 += l;
    }
  }
}
