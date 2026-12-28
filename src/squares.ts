import type { V2 } from './types';

/**
 * Квадраты, по которым идёт работа над картой (см. PLAN.md): 4 × 4, столбцы А–Г с запада на восток, строки 1–4 с севера на юг.
 * Этап: 0 — черновик по общим правилам; 1 — дорожная часть сверена со снимком; 2 — тротуары от линии края; 3 — полная прорисовка окружения.
 */
export const COLS = ['А', 'Б', 'В', 'Г'], ROWS = [1, 2, 3, 4];
export const STAGE: Record<string, 0 | 1 | 2 | 3> = {};

/** Имя квадрата в точке и его границы [x0, z0, x1, z1]. */
export function squareAt(bounds: [number, number, number, number], x: number, z: number) {
  const [x0, z0, x1, z1] = bounds, w = (x1 - x0) / COLS.length, h = (z1 - z0) / ROWS.length;
  const c = Math.max(0, Math.min(COLS.length - 1, Math.floor((x - x0) / w))), r = Math.max(0, Math.min(ROWS.length - 1, Math.floor((z - z0) / h)));
  return { name: `${COLS[c]}${ROWS[r]}`, box: [x0 + c * w, z0 + r * h, x0 + (c + 1) * w, z0 + (r + 1) * h] as [number, number, number, number] };
}
export const squareBox = (bounds: [number, number, number, number], name: string) => {
  const c = COLS.indexOf(name[0]), r = ROWS.indexOf(Number(name.slice(1))); if (c < 0 || r < 0) return null;
  const [x0, z0, x1, z1] = bounds, w = (x1 - x0) / COLS.length, h = (z1 - z0) / ROWS.length;
  return [x0 + c * w, z0 + r * h, x0 + (c + 1) * w, z0 + (r + 1) * h] as [number, number, number, number];
};
export type { V2 };
