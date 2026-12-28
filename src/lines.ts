import { SegGrid } from './geom';
import type { V2 } from './types';

/**
 * Реестр линий разметки, важных для правил: где какая линия лежит на дороге. Заполняется тем же кодом, который линии рисует,
 * поэтому расходиться с картинкой не может. Правила спрашивают его, какие линии машина пересекла (src/rules.ts).
 * Номера линий — по приложению 3 к ПДД Республики Беларусь.
 */
export type LineKind =
  | 'double' // 1.3 двойная сплошная: разделяет встречные потоки, пересекать запрещено
  | 'solid' // 1.1 сплошная между полосами: пересекать запрещено
  | 'bus' // 1.1 сплошная, отделяющая полосу для маршрутных транспортных средств
  | 'island' // 1.16.1–1.16.3 граница направляющего островка: заезжать запрещено без исключений
  | 'stop'; // 1.12 стоп-линия
interface Line { kind: LineKind; source: string }
const grid = new SegGrid<Line>(12);
export const lineCount: Record<string, number> = {};

/** Заносит отрезок линии. source — откуда линия: 'model' (src/roadModel.ts), 'survey' (снята со снимка), 'rules' (поставлена по общим правилам). */
export function registerLine(kind: LineKind, a: V2, b: V2, source: string) {
  if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.02) return;
  grid.add(a, b, { kind, source }, 3); lineCount[kind] = (lineCount[kind] ?? 0) + 1;
}
/** Ломаная целиком. */
export const registerPath = (kind: LineKind, pts: V2[], source: string) => { for (let i = 1; i < pts.length; i++) registerLine(kind, pts[i - 1], pts[i], source); };

/** Какие линии пересёк отрезок пути p → q (перемещение точки машины за шаг). Самая строгая — первой. */
export function crossed(p: V2, q: V2): LineKind[] {
  const out = new Set<LineKind>(), rx = q[0] - p[0], rz = q[1] - p[1];
  for (const s of grid.near((p[0] + q[0]) / 2, (p[1] + q[1]) / 2)) {
    const ax = s.a[0], az = s.a[1], sx = s.d[0] * s.len, sz = s.d[1] * s.len, den = rx * sz - rz * sx; if (Math.abs(den) < 1e-9) continue;
    const t = ((ax - p[0]) * sz - (az - p[1]) * sx) / den, u = ((ax - p[0]) * rz - (az - p[1]) * rx) / den;
    if (t >= 0 && t < 1 && u >= 0 && u <= 1) out.add(s.o.kind);
  }
  return (['double', 'island', 'bus', 'solid', 'stop'] as LineKind[]).filter((k) => out.has(k));
}
