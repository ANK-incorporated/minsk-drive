import type * as THREE from 'three';
import type { Mesher } from './geom';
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
  name: string; source: string;
  /** Осевая линия по ходу «правой» стороны; полосы перечислены от осевой к бордюру. */
  ref: V2[]; right: Lane[]; left: Lane[];
  /**
   * Зоны вдоль участка, путь s в метрах от начала ref: [от, до, вид] для линий между полосами справа и слева от осевой.
   * 'approach' — линия приближения (штрих 6 м через 2), 'solid' — сплошная перед стоп-линией, 'none' — линий нет; вне зон — обычная (2 через 6).
   * gaps — где нет вообще никаких линий, включая осевую (переход между стоп-линиями).
   */
  right_zones: Zone[]; left_zones: Zone[]; gaps: Zone[];
}
const drive = (w: number): Lane => ({ w, kind: 'drive' }), bus = (w: number): Lane => ({ w, kind: 'bus' });

export const SECTIONS: Section[] = [{
  name: 'проспект Независимости: мост через Свислочь и дальше до площади Победы',
  source: 'Esri World Imagery, съёмка 07.06.2025 (references/esri-most-ploshchad.jpg): осевая снята через 14 м, ширины полос — на двух отрезках по 60 м',
  // На мосту осевая и линии измерены отдельно (48 м): полосы те же, до бордюров 12,0 м слева и 12,4 м справа
  ref: [[144, -48.9], [159.79, -62.55], [196.06, -94], [200.5, -97.97], [211.06, -107.16], [221.64, -116.33], [232.24, -125.49], [242.84, -134.63], [253.41, -143.81], [264.04, -152.92], [274.7, -162], [285.31, -171.13], [295.89, -180.3], [306.51, -189.42], [317.15, -198.52], [327.83, -207.58], [342.5, -220.03]],
  right: [drive(3.4), drive(2.72), drive(2.71), bus(3.02)], left: [drive(3.26), drive(2.76), drive(2.72), bus(3.02)],
  // Снято сессией разметки с развёрнутого в прямую ленту снимка, точность около 0,5 м: стоп-линии на s = 162 (к площади) и s = 179 (от площади)
  // У перехода (по снимку и панорамам): осевая прервана только на самом переходе; линии полос и автобусной кончаются и начинаются в разных местах
  gaps: [[166.3, 172.5, 'none']],
  right_zones: [[93, 142, 'approach'], [142, 162, 'solid'], [162, 175.5, 'none', 'lanes'], [162, 173.3, 'none', 'bus'], [211, 999, 'approach']],
  left_zones: [[162, 179, 'none', 'lanes'], [166.9, 179, 'none', 'bus'], [179, 198, 'solid'], [198, 254, 'approach'], [254, 999, 'solid']], // у самой площади сплошные до (334.7, −220.7)
}];

// Прерывистая линия: обычная — штрих 2 м через 6; линия приближения перед переходом и перекрёстком — штрих 6 м через 2 (измерено там же)
const NORMAL = [2, 8], APPROACH = [6, 8];

interface Hit { section: Section; /** путь вдоль осевой, м */ s: number; /** смещение вправо от осевой, м */ o: number; d: V2; len: number }
function project(sec: Section, x: number, z: number): Hit | null {
  let best: Hit | null = null, dist = Infinity, s0 = 0;
  for (let i = 1; i < sec.ref.length; i++) {
    const a = sec.ref[i - 1], b = sec.ref[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]), d: V2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    const t = (x - a[0]) * d[0] + (z - a[1]) * d[1], c = Math.max(0, Math.min(l, t)), o = (x - a[0]) * -d[1] + (z - a[1]) * d[0], far = Math.hypot(t - c, o);
    if (far < dist && t > -0.01 && (t < l + 0.01 || i < sec.ref.length - 1)) { dist = far; best = { section: sec, s: s0 + c, o, d, len: 0 }; }
    s0 += l;
  }
  if (best) best.len = s0;
  return best && dist < 40 ? best : null;
}
const sum = (lanes: Lane[], n = lanes.length) => lanes.slice(0, n).reduce((t, l) => t + l.w, 0);

/** Полоса модели в точке: сторона, номер от осевой, назначение, середина полосы. null — точка вне перенесённых участков. */
export function laneAt(x: number, z: number) {
  for (const sec of SECTIONS) {
    const h = project(sec, x, z); if (!h || h.s <= 0 || h.s >= h.len) continue;
    const side = h.o >= 0 ? 'right' : 'left', lanes = sec[side], off = Math.abs(h.o); let from = 0;
    for (let k = 0; k < lanes.length; k++) {
      if (off < from + lanes[k].w) { const mid = (from + lanes[k].w / 2) * (h.o >= 0 ? 1 : -1) - h.o; return { section: sec, side, index: k, kind: lanes[k].kind, centre: [x - h.d[1] * mid, z + h.d[0] * mid] as V2, s: h.s, o: h.o }; }
      from += lanes[k].w;
    }
  }
  return null;
}
/** Точка лежит на участке, размеченном по модели: правила-генераторы здесь свои линии не рисуют. */
export const inSection = (x: number, z: number, pad = 0.4) => SECTIONS.some((sec) => { const h = project(sec, x, z); return !!h && h.s > 0 && h.s < h.len && h.o < sum(sec.right) + pad && h.o > -sum(sec.left) - pad; });
/** Сдвигает точку (стрелку, букву «А») на середину той полосы модели, в которую она попала; вне модели возвращает как есть. */
export const snapLane = (x: number, z: number): V2 => laneAt(x, z)?.centre ?? [x, z];

/** Куда поставить машину: середина крайней правой полосы общего пользования с той стороны осевой, где точка. Вне модели — null. */
export function spawnLane(x: number, z: number): V2 | null {
  for (const sec of SECTIONS) {
    // Точка может стоять и за краем крайней полосы (на бордюре, на тротуаре): сторону определяем по знаку смещения, с запасом 6 м
    const h = project(sec, x, z); if (!h || h.s <= 0 || h.s >= h.len || h.o > sum(sec.right) + 6 || h.o < -sum(sec.left) - 6) continue;
    const sign = h.o >= 0 ? 1 : -1, lanes = sign > 0 ? sec.right : sec.left, k = lanes.map((l) => l.kind).lastIndexOf('drive'); if (k < 0) continue;
    const mid = (sum(lanes, k) + lanes[k].w / 2) * sign - h.o;
    return [x - h.d[1] * mid, z + h.d[0] * mid];
  }
  return null;
}

/** Рисует разметку участков модели: двойную осевую, прерывистые между полосами, сплошную у автобусной. skip — здесь линий нет (переход). */
export function drawSections(mark: Mesher, white: THREE.Color) {
  for (const sec of SECTIONS) {
    const lines: { o: number; kind: 'solid' | 'dash'; dir: 1 | -1 }[] = [{ o: -0.19, kind: 'solid', dir: 1 }, { o: 0.19, kind: 'solid', dir: 1 }];
    for (const [lanes, dir] of [[sec.right, 1], [sec.left, -1]] as const) for (let k = 1; k < lanes.length; k++) lines.push({ o: sum(lanes, k) * dir, kind: lanes[k].kind === 'bus' || lanes[k - 1].kind === 'bus' ? 'solid' : 'dash', dir });
    const STEP = 0.5; let s0 = 0;
    for (let i = 1; i < sec.ref.length; i++) {
      const a = sec.ref[i - 1], b = sec.ref[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]), d: V2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
      for (let t = STEP / 2; t < l; t += STEP) {
        const s = s0 + t;
        for (const line of lines) {
          // Вид линии на этом метре задан зонами участка: без линий (переход между стоп-линиями), сплошная, линия приближения, обычная
          const target = line.kind === 'solid' ? 'bus' : 'lanes';
          const zone = (line.o > 0.3 ? sec.right_zones : line.o < -0.3 ? sec.left_zones : sec.gaps).find(([from, to, , only]) => s >= from && s < to && (!only || only === target))?.[2] ?? (Math.abs(line.o) < 0.3 ? undefined : 'normal');
          if (zone === 'none') continue;
          if (line.kind === 'dash' && zone !== 'solid') { const [stroke, period] = zone === 'approach' ? APPROACH : NORMAL; if (((s % period) + period) % period >= stroke) continue; }
          const x = a[0] + d[0] * t - d[1] * line.o, z = a[1] + d[1] * t + d[0] * line.o;
          mark.quad(x, z, d, STEP + 0.02, 0.15, 0, white);
        }
      }
      s0 += l;
    }
  }
}
