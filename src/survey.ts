import { axisPoint } from './streetMarks';
import type { Road, Signal, V2 } from './types';

/**
 * Что видно на месте и чего нет в OpenStreetMap: записано глазами по схеме Яндекса и панорамам (декабрь 2026).
 * Самих снимков и их координат здесь нет: места — это светофоры и улицы из OSM.
 */

/** Куда можно ехать с полосы: L налево, S прямо, R направо, U разворот; буквы складываются. */
export type Move = 'L' | 'S' | 'R' | 'U' | 'LS' | 'SR' | 'LR' | 'LSR';

/** Знаки на столбе светофора: главная дорога, уступите дорогу, стоп, только прямо или направо, поворот налево и направо запрещён. */
export type PostSign = 'main' | 'give' | 'stop' | 'ahead' | 'noLeft' | 'noRight';
/** Номера знаков у светофоров по ПДД РБ; stop здесь — «Движение без остановки запрещено». */
export const POST_SIGN_NO: Record<PostSign, string> = { main: '2.1', give: '2.4', stop: '2.5', ahead: '4.1.4', noLeft: '3.18.2', noRight: '3.18.1' };
interface Approach {
  /** место светофора в метрах карты */ at: V2;
  /** стрелки перед стоп-линией слева направо; пусто — стрелок на асфальте нет */ moves?: Move[];
  signs?: PostSign[];
  /** дополнительная секция «направо» */ right?: true;
  /** на сколько метров стоп-линия дальше от перекрёстка, чем точка светофора в OSM (обычно 3) */ stop?: number;
  /** за сколько метров до точки светофора стоят середины рядов стрелок, если измерено (обычно 17 и 37) */ rows?: number[];
  /** ширина проезжей части, если поправлена */ w?: number;
  /** место стоп-линии на участке сети: участок, метр пути, сторона дороги; тогда stop не нужен */ on?: [id: string, s: number, side: 'left' | 'right'];
}
const APPROACHES: Approach[] = [
  // Проспект Независимости; где rows пустой, стрелки стоят по замеру в src/streetMarks.ts (ARROWS)
  { at: [595, -483], moves: ['S', 'S', 'S', 'SR'] }, { at: [619, -539], moves: ['S', 'S', 'S', 'SR'], rows: [19.1, 40.7] }, // улица Козлова — проспект Машерова; знаки на мачтах — в realSigns.ts
  { at: [269.4, -151.1], stop: -0.2 }, { at: [274.6, -171.1], stop: -0.2 }, // переход между мостом и площадью Победы: стоп-линии по снимку
  { at: [-156, 219], moves: ['L', 'S', 'S', 'SR'], rows: [], signs: ['main'] }, { at: [-123, 174], moves: ['S', 'S', 'S', 'SR'], rows: [], signs: ['main', 'ahead'] }, // у цирка
  { at: [-484, 481], moves: ['S', 'S', 'S', 'SR'], rows: [] }, { at: [-509, 519], moves: ['S', 'S', 'S', 'SR'], rows: [], signs: ['main', 'ahead'], right: true }, // улица Энгельса
  { at: [-613, 589], moves: ['S', 'S', 'S', 'SR'], rows: [] }, { at: [-640, 583], moves: ['L', 'LS', 'SR'], signs: ['stop'], right: true, w: 10.8 }, // улица Ленина
  // Улицы, пересекающие проспект
  { at: [640, -500], moves: ['S', 'S', 'SR'], stop: 2.1, rows: [20.5, 36.5] }, { at: [577, -523], moves: ['S', 'S', 'SR'], stop: -1.7, rows: [20.8, 40.8] },
  { at: [-120, 213], moves: ['S', 'S', 'R'], rows: [], signs: ['give'], right: true }, { at: [-153, 170], moves: ['L', 'S', 'SR'], rows: [], signs: ['give'], right: true },
  { at: [-513, 474], moves: ['L', 'LSR'], signs: ['give'] }, { at: [-477, 519], moves: ['LS', 'R'], signs: ['give'] },
  // Улица Янки Купалы
  { at: [-290, -6], moves: ['U', 'S', 'S'], rows: [], stop: 13 }, { at: [-304, -23], stop: 6 }, { at: [-305, -4], moves: ['L', 'LR', 'R'], signs: ['stop'], stop: 9.5 },
  { at: [-493, -237], moves: ['L', 'S', 'SR'], signs: ['main'] }, { at: [-447, -209], moves: ['L', 'S', 'S', 'R'], signs: ['main'] }, { at: [-457, -249], moves: ['L', 'LS', 'R'], signs: ['give'], right: true },
  { at: [-676, -358], moves: ['L', 'LS', 'S', 'R'], stop: 8.5 },
  { at: [-16, 360], moves: ['LS', 'S'] }, { at: [-32, 322], moves: ['LS', 'SR'], rows: [] },
  // Румянцева, Захарова, Первомайская, Фрунзе, Энгельса, Интернациональная
  { at: [553, -167], moves: ['L', 'R'], on: ['rumyanceva', 15.8, 'left'], w: 9.6, rows: [] }, { at: [536, -169], signs: ['main', 'noLeft'], on: ['zaharova', 82, 'right'], w: 12.1 }, { at: [551, -150], signs: ['main', 'noRight'], on: ['zaharova', 118.3, 'left'], w: 12.7 },
  { at: [660, 398], moves: ['S', 'SR'], rows: [] }, { at: [635, 430], moves: ['LS', 'S'], rows: [] }, { at: [637, 395], moves: ['LR'], on: ['frp', 249.3, 'right'], w: 7.4, rows: [], right: true },
  { at: [-664, 286], stop: 13.5 }, { at: [-677, 283], moves: ['S', 'R'], stop: 10.5 },
];
const known = new Map<Signal, Approach>(), left = new Map<Road, number>();
/** Сколько полос двусторонней улицы лежит слева от осевой, если смотреть по направлению дороги в OSM. */
export const leftLanes = (r: Road) => left.get(r) ?? Math.floor(r.lanes / 2);
/** Смещение осевой вправо от середины проезжей части: при нечётном числе полос она не посередине. */
export const midLine = (r: Road) => (r.lanes < 2 ? 0 : ((leftLanes(r) - r.lanes / 2) * (r.width - 0.6)) / r.lanes);
/** Связывает записи со светофорами карты и отодвигает их к настоящим стоп-линиям. Вызывать один раз, до построения города. */
export function settleSignals(signals: Signal[], roads: Road[]) {
  for (const s of signals) {
    const a = APPROACHES.find((e) => Math.hypot(e.at[0] - s.p[0], e.at[1] - s.p[1]) < 3); if (!a) continue;
    known.set(s, a); if (a.w) s.w = a.w;
    if (a.on) { // стоп-линия всегда в 3 м перед точкой светофора, точка — на осевой
      const [id, at, side] = a.on, k = side === 'right' ? 1 : -1, p = axisPoint(id, at, 0), q = axisPoint(id, at + 3 * k, 0), l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      s.p = q; s.d = [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; continue;
    }
    const back = (a.stop ?? 3) - 3; s.p = [s.p[0] - s.d[0] * back, s.p[1] - s.d[1] * back];
    // Нечётное число полос: сколько из них свои, говорят стрелки. Дальше по той же улице — так же, пока число полос не изменится
    const n = a.moves?.length ?? 0; if (!n || s.oneway) continue;
    const x = s.p[0] - s.d[0] * 6, z = s.p[1] - s.d[1] * 6;
    for (const r of roads) if (!r.oneway && r.lanes % 2 && r.lanes > n && Math.abs(r.width - s.w) < 0.5) for (let i = 1; i < r.pts.length; i++) {
      const [p, q] = [r.pts[i - 1], r.pts[i]], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, d: V2 = [(q[0] - p[0]) / l, (q[1] - p[1]) / l], t = (x - p[0]) * d[0] + (z - p[1]) * d[1];
      if (t < 0 || t > l || Math.abs((x - p[0]) * d[1] - (z - p[1]) * d[0]) > 3) continue;
      spread(r, d[0] * s.d[0] + d[1] * s.d[1] > 0 ? r.lanes - n : n, roads);
    }
  }
}
const spread = (r: Road, n: number, roads: Road[]) => {
  if (left.has(r)) return; left.set(r, n);
  const same = (a: V2, b: V2) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.6, ends = (q: Road): [V2, V2] => [q.pts[0], q.pts[q.pts.length - 1]], [a, b] = ends(r);
  for (const q of roads) if (q !== r && !q.oneway && q.name === r.name && q.lanes === r.lanes) {
    const [c, d] = ends(q); if (same(b, c) || same(a, d)) spread(q, n, roads); else if (same(b, d) || same(a, c)) spread(q, r.lanes - n, roads);
  }
};
/** За сколько метров до точки светофора стоят середины рядов стрелок. */
export const rowsAt = (s: Signal): number[] => known.get(s)?.rows ?? [17, 37];
export const movesAt = (s: Signal): Move[] => known.get(s)?.moves ?? [];
export const signsAt = (s: Signal): PostSign[] => known.get(s)?.signs ?? [];
export const rightSection = (s: Signal) => !!known.get(s)?.right;

/** Правая полоса проспекта отдана автобусам (буква «А») по всей длине игрового квадрата. */
const BUS_STREET = /^проспект Независимости$/;
/** Дуги кольца площади Победы, где снаружи идёт автобусная полоса (номера дорог OSM, по снимку Esri). */
const BUS_RING = new Set([38028210, 65073380, 65073371, 65073390, 25228575]);
export const busLane = (r: Road) => r.oneway && r.lanes >= 4 && (r.round ? BUS_RING.has(r.id) : BUS_STREET.test(r.name));
/** Жёлтая линия вдоль бордюра: остановка запрещена. */
export const noStopping = (r: Road) => /^(проспект Независимости|Войсковый переулок|улица Ленина)$/.test(r.name) || (r.name === 'улица Энгельса' && r.pts.every((p) => p[1] > 480));
