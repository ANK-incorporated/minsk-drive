import * as THREE from 'three';
import type { Mesher, SegGrid } from './geom';
import { inSection, laneAt } from './roadModel';
import { busLane, midLine, movesAt, rowsAt, type Move } from './survey';
import { lettered } from './victoryMarks';
import type { CityMap, Road, Signal, V2 } from './types';

/** Стрелка полосы многоугольниками: [вперёд, вправо] в метрах, длина около 5 м. Годится и для асфальта, и для знака. */
export function arrow(move: Move): V2[][] {
  const out: V2[][] = [], straight = move.includes('S'), sides = [...move].filter((c) => c === 'L' || c === 'R');
  if (move === 'U') return [
    [[-2.4, 0.3], [-2.4, 0.46], [1.9, 0.46], [1.9, 0.3]], [[1.74, -0.46], [1.74, 0.46], [1.9, 0.46], [1.9, -0.46]],
    [[-0.2, -0.46], [-0.2, -0.3], [1.9, -0.3], [1.9, -0.46]], [[-0.2, -0.72], [-0.2, -0.04], [-1.9, -0.38]]];
  const top = straight ? 0.9 : 0.75; out.push([[-2.4, -0.08], [-2.4, 0.08], [top, 0.08], [top, -0.08]]);
  if (straight) out.push([[0.9, -0.34], [0.9, 0.34], [2.6, 0]]);
  for (const c of sides) { // отвод вбок с наклоном вперёд и своим остриём
    const k = c === 'L' ? -1 : 1, at = straight ? -1 : 0.6;
    out.push([[at - 0.12, 0], [at + 0.32, 0], [at + 0.95, k * 0.5], [at + 0.5, k * 0.5]], [[at - 0.05, k * 0.44], [at + 1.35, k * 0.44], [at + 1.1, k * 1.0]]);
  }
  return out;
}
/** Стрелка перед кругом: петля обходит островок справа, острия — направо, прямо, налево. Образец — въезды на площадь Победы. */
export function ringArrow(move: Move): V2[][] {
  const out: V2[][] = [[[-2.4, -0.1], [-2.4, 0.1], [-0.72, 0.1], [-0.72, -0.1]]], S = move.includes('S'), L = move.includes('L'), R = move.includes('R');
  // Дуга от стебля вправо и вперёд: до правого острия, до верха петли или дальше к левому
  const end = L ? 1.25 : S ? 1 : 0.5, n = 12, at = (t: number, k: number): V2 => [-Math.cos(t * Math.PI) * (0.8 + k), Math.sin(t * Math.PI) * (0.56 + k)];
  for (let i = 0; i < n; i++) { const a = (i / n) * end, b = ((i + 1) / n) * end; out.push([at(a, -0.09), at(b, -0.09), at(b, 0.09), at(a, 0.09)]); }
  if (S) out.push([[0.72, -0.1], [0.72, 0.1], [1.0, 0.1], [1.0, -0.1]], [[1.0, -0.4], [1.0, 0.4], [2.6, 0]]);
  if (R) out.push([[-0.62, 0.52], [0.62, 0.52], [0.1, 1.35]]);
  if (L) out.push([[-0.05, -0.3], [1.15, -0.3], [0.3, -1.25]]);
  return out;
}
/** Буква «А» автобусной полосы. */
export const LETTER: V2[][] = [[[-1.6, -0.62], [-1.6, -0.4], [1.6, 0.1], [1.6, -0.12]], [[-1.6, 0.4], [-1.6, 0.62], [1.6, 0.12], [1.6, -0.1]], [[-0.65, -0.42], [-0.65, 0.42], [-0.3, 0.38], [-0.3, -0.38]]];

/** Свои полосы на подъезде к светофору: от какого до какого смещения вправо от оси дороги. На нечётном числе полос середина не по оси. */
export function ownLanes(r: Road, forward: boolean): [number, number] {
  const edge = r.width / 2 - 0.3; if (r.oneway) return [-edge, edge];
  const mid = midLine(r); return [(forward ? mid : -mid) + 0.2, edge];
}
/** Улица, на которой стоит светофор, в точке на back метров раньше него. */
export const approachRoad = (roads: SegGrid<Road>, s: Signal, back: number) => {
  const x = s.p[0] - s.d[0] * back, z = s.p[1] - s.d[1] * back;
  return roads.near(x, z).filter((e) => e.o.cls >= 2 && e.o.oneway === s.oneway && Math.abs(e.o.width - s.w) < 2 && e.t >= 0 && e.t <= e.len && e.dist < 4 && Math.abs(e.d[0] * s.d[0] + e.d[1] * s.d[1]) > 0.85 && (!s.oneway || e.d[0] * s.d[0] + e.d[1] * s.d[1] > 0)).sort((a, b) => a.dist - b.dist)[0];
};

/** Середина полосы k (от осевой, −1 — крайняя у бордюра) по единой модели дороги рядом с точкой p; d — направление движения. null — модели здесь нет. */
function modelLane(p: V2, d: V2, k: number): V2 | null {
  const at = laneAt(p[0], p[1]); if (!at) return null;
  const lanes = at.section[at.side === 'right' ? 'right' : 'left'], i = k < 0 ? lanes.length + k : k; if (!lanes[i]) return null;
  const o = lanes.slice(0, i).reduce((t, l) => t + l.w, 0) + lanes[i].w / 2 - Math.abs(at.o);
  return [p[0] - d[1] * o, p[1] + d[0] * o];
}

/** Проспект на участках сети (от цирка и за площадью Победы): буквы «А» и зигзаги там сняты со снимка (src/victoryMarks.ts), по правилам не ставятся. */
const surveyed = (x: number, z: number) => x > -690 && inSection(x, z, 6);
/** Янки Купалы у Немиги — перекрёсток сети, а не участок: зигзаги обеих остановок там тоже настоящие (src/victoryMarks.ts). */
const atNemiga = (x: number, z: number) => x > -690 && x < -530 && z > -380 && z < -260;

/** Стрелки, буквы «А» и жёлтые зигзаги остановок. free — точка свободна от перекрёстков и переходов. */
export function surveyMarks(map: CityMap, roads: SegGrid<Road>, mark: Mesher, free: (x: number, z: number, r: Road) => boolean) {
  const white = new THREE.Color('#fbfbf7'), yellow = new THREE.Color('#e8b400');
  const draw = (p: V2, d: V2, parts: V2[][], color = white) => { for (const pts of parts) mark.flat(pts.map(([s, c]) => [p[0] + d[0] * s - d[1] * c, p[1] + d[1] * s + d[0] * c] as V2), [], 0, color); };
  // Два ряда стрелок перед стоп-линией; место берётся по самой улице, чтобы на изгибе они не съезжали с полос
  for (const s of map.signals) {
    const moves = movesAt(s), n = moves.length; if (!n) continue;
    for (const back of rowsAt(s)) {
      const near = approachRoad(roads, s, back);
      if (!near) continue;
      const k = near.d[0] * s.d[0] + near.d[1] * s.d[1] < 0 ? -1 : 1, d: V2 = [near.d[0] * k, near.d[1] * k];
      if (!free(near.q[0], near.q[1], near.o)) continue;
      const [o0, o1] = ownLanes(near.o, k > 0);
      moves.forEach((m, i) => {
        const o = o0 + ((i + 0.5) * (o1 - o0)) / n;
        draw(modelLane(near.q, d, i) ?? [near.q[0] - d[1] * o, near.q[1] + d[0] * o], d, arrow(m));
      });
    }
  }
  // Автобусная полоса: сплошную линию слева от неё ведёт city.ts, здесь — буквы через каждые 60 м
  const rings = map.roads.filter((r) => r.round);
  for (const r of map.roads) if (busLane(r)) {
    const end = r.pts[r.pts.length - 1], total = r.pts.reduce((t, p, i) => (i ? t + Math.hypot(p[0] - r.pts[i - 1][0], p[1] - r.pts[i - 1][1]) : 0), 0);
    // Последние 45 м перед кольцом заняты треугольниками «Уступите дорогу»: букв там нет, они продолжаются уже на кольце
    const stop = !r.round && rings.some((o) => o.pts.some((p) => Math.hypot(p[0] - end[0], p[1] - end[1]) < 0.6)) ? total - 45 : total;
    const lane = (r.width - 0.6) / r.lanes, o = (r.lanes / 2 - 0.5) * lane; let next = r.round ? 12 : 20;
    for (let i = 1, L = 0; i < r.pts.length; i++) {
      const [a, b] = [r.pts[i - 1], r.pts[i]], len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (len < 0.1) continue;
      const d: V2 = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
      for (; next < L + len; next += r.round ? 22 : 60) {
        if (next > stop) break;
        const axis: V2 = [a[0] + d[0] * (next - L), a[1] + d[1] * (next - L)], p: V2 = modelLane(axis, d, -1) ?? [axis[0] - d[1] * o, axis[1] + d[0] * o];
        if (!surveyed(p[0], p[1]) && !lettered(p[0], p[1]) && free(p[0], p[1], r) && (r.round || !map.stops.some((s) => Math.hypot(s.p[0] - p[0], s.p[1] - p[1]) < 22)) && !map.signals.some((s) => Math.hypot(s.p[0] - p[0], s.p[1] - p[1]) < 45 && s.d[0] * d[0] + s.d[1] * d[1] > 0.8)) draw(p, d, LETTER);
      }
      L += len;
    }
  }
  // Зигзаг у остановок: 30 м вдоль бордюра
  for (const st of map.stops) {
    const e = roads.near(st.p[0], st.p[1]).filter((q) => q.o.cls >= 2 && q.t > 0 && q.t < q.len).sort((a, b) => a.dist - b.dist)[0]; if (!e || e.dist > e.o.width / 2 + 12 || surveyed(e.q[0], e.q[1]) || atNemiga(e.q[0], e.q[1])) continue;
    const k = e.side > 0 ? 1 : -1, w = e.o.width / 2;
    const zigzag: (() => void)[] = [];
    for (let i = 0; i < 12; i++) {
      const t = (i - 6) * 2.5, at = (f: number, o: number): V2 => [e.q[0] + e.d[0] * f - e.d[1] * o * k, e.q[1] + e.d[1] * f + e.d[0] * o * k];
      const a = at(t, w - (i % 2 ? 2.1 : 0.35)), b = at(t + 2.5, w - (i % 2 ? 0.35 : 2.1)), l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (e.t + t < 0 || e.t + t + 2.5 > e.len || !free(a[0], a[1], e.o) || !free(b[0], b[1], e.o)) continue;
      zigzag.push(() => mark.quad((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, [(b[0] - a[0]) / l, (b[1] - a[1]) / l], l + 0.08, 0.12, 0, yellow));
    }
    if (zigzag.length > 5) for (const f of zigzag) f(); // короткий обрывок хуже, чем ничего
  }
}
