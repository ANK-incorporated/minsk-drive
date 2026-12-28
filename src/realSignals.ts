import { KT, stopLineOf } from './roadModel';
import type { Signal, V2 } from './types';

/**
 * Светофоры, поставленные как в жизни, а не по общему правилу. Места и состав сняты с панорам и спутникового снимка
 * сессией разметки (references/yandex-pano, 2026 год), точность места около метра. Длительность сигналов по панорамам узнать нельзя.
 * Для сигналов из этого списка типовая мачта не строится.
 */
export interface RealHead { /** основание опоры, на которой висит секция */ base: V2; /** высота середины секции, м */ y: number; /** вынос на консоли в сторону дороги, м; 0 — на самой опоре */ reach: number; /** горизонтальная секция: красный слева */ flat?: true; /** секция закреплена перед консолью на её высоте, а не подвешена под ней */ front?: true }
export interface RealSite { name: string; /** стоп-линия, к которой относится (ближайший сигнал этого направления) */ near: V2; dir: V2; heads: RealHead[]; /** концы настоящей стоп-линии: по ней ставится точка сигнала для правил (settleSites) */ line?: [V2, V2] }

const P1: V2 = [268.0, -172.9], L1: V2 = [278.1, -146.9];
// Перекрёсток с Козлова и Машерова (references/zamery/kozlova-masherova.md, раздел 4): места столбов — снимок с беспилотника 2018 года и панорамы 2026 года,
// точность 0,5–1 м, высоты 0,3–0,5 м. Стоп-линии — те же, что нарисованы: на проспекте их концы даёт участок сети (stopLineOf), на Козлова и Машерова — src/junctionMarks.ts. Пешеходные секции не измерены.
// A1, A2 — мачты проспекта; M1 — опора контактной сети справа на Машерова (стоит в src/tram.ts), M2 — мачта на трамвайной площадке; K1 — мачта справа на Козлова, K2 — стойка на островке.
const A1: V2 = [604.0, -483.4], A2: V2 = [613.6, -542.0], M1 = KT(41.8, 18.3), M2 = KT(39.7, 3.3), K1 = KT(99.4, -18.5), K2 = KT(99.6, -6.2);
export const REAL_SITES: RealSite[] = [
  { name: 'проспект, переход у моста — от площади', near: [274.6, -171.1], dir: [-0.753, 0.658], line: stopLineOf('prospekt-cirk-pobedy', 179, 'left'), heads: [{ base: P1, y: 5.7, reach: 2.2 }, { base: P1, y: 3.6, reach: 0 }, { base: L1, y: 5.7, reach: 0 }] },
  { name: 'проспект, переход у моста — к площади', near: [269.39, -151.14], dir: [0.761, -0.649], line: stopLineOf('prospekt-cirk-pobedy', 162, 'right'), heads: [{ base: L1, y: 5.7, reach: 0 }, { base: P1, y: 5.7, reach: 2.2 }] },
  { name: 'проспект у Козлова и Машерова — от площади', near: [595.3, -483], dir: [0.639, -0.769], line: stopLineOf('prospekt-pobedy-sv', 178, 'right'), heads: [{ base: A1, y: 3.4, reach: 0 }, { base: A1, y: 5.7, reach: 5.6 }] },
  { name: 'проспект у Козлова и Машерова — к площади', near: [619.5, -538.6], dir: [-0.51, 0.86], line: stopLineOf('prospekt-kozlova-sv', 0.6, 'left'), heads: [{ base: A2, y: 3.4, reach: 0 }, { base: A2, y: 5.7, reach: 3.7 }] },
  { name: 'проспект Машерова — к проспекту Независимости', near: [580.6, -519.9], dir: [0.789, 0.614], line: [KT(38.1, 5), KT(38.1, 16.4)], heads: [{ base: M1, y: 3.3, reach: 0 }, { base: M1, y: 6.8, reach: 2.1, front: true }, { base: M2, y: 3.4, reach: 0 }, { base: M2, y: 7.8, reach: 4, flat: true }] },
  { name: 'улица Козлова — к проспекту Независимости', near: [639.4, -500.3], dir: [-0.789, -0.614], line: [KT(102.6, -7), KT(102.6, -17.1)], heads: [{ base: K1, y: 3.6, reach: 0 }, { base: K1, y: 7, reach: 4, flat: true }, { base: K2, y: 3.5, reach: 0 }] },
];
/** Собственные столбы светофоров с консолью к дороге. Остальные секции висят на фонарях, которые строит другой модуль. */
export const REAL_POLES: { base: V2; /** высота столба; консоль на 0,15 м ниже верха */ height: number; /** длина консоли, 0 — без неё */ reach: number; /** номер места в REAL_SITES; без него — ближайшее */ site?: number; /** чужая опора (фонарь, контактная сеть): рисуется только консоль */ lamp?: true }[] = [
  { base: P1, height: 6.6, reach: 2.2 },
  { base: A1, height: 6.6, reach: 6.2, site: 2 }, { base: A2, height: 6.6, reach: 4, site: 3 },
  { base: M1, height: 6.95, reach: 2.1, site: 4, lamp: true }, { base: M2, height: 7.95, reach: 5.9, site: 4 },
  { base: K1, height: 7.15, reach: 5.5, site: 5 }, { base: K2, height: 4.3, reach: 0, site: 5 },
];
/** Пешеходные секции в жёлтом корпусе: на какой опоре, высота, в какую сторону смотрят (на противоположную сторону перехода) и с каким сигналом для машин связаны. */
export const REAL_WALK: { base: V2; y: number; toward: V2; site: number }[] = [{ base: P1, y: 2.6, toward: L1, site: 0 }, { base: L1, y: 2.6, toward: P1, site: 0 }];

const sited = new Map<Signal, RealSite>();
export const realSite = (s: Signal) => sited.get(s) ?? REAL_SITES.find((r) => Math.hypot(r.near[0] - s.p[0], r.near[1] - s.p[1]) < 15 && r.dir[0] * s.d[0] + r.dir[1] * s.d[1] > 0.8);
/**
 * Ставит сигналы на настоящие стоп-линии: точка сигнала — в 3 м за серединой линии по ходу, ширина — длина линии.
 * Правило «проезд на красный» считает стоп-линию от этой точки, поэтому она должна совпадать с нарисованной. Вызывать один раз, до построения города.
 */
export function settleSites(signals: Signal[]) {
  for (const s of signals) {
    const site = realSite(s); if (!site) continue;
    sited.set(s, site); if (!site.line) continue;
    const [a, b] = site.line, w = Math.hypot(b[0] - a[0], b[1] - a[1]), k = (a[1] - b[1]) * site.dir[0] + (b[0] - a[0]) * site.dir[1] < 0 ? -1 : 1, d: V2 = [((a[1] - b[1]) / w) * k, ((b[0] - a[0]) / w) * k];
    s.p = [(a[0] + b[0]) / 2 + d[0] * 3, (a[1] + b[1]) / 2 + d[1] * 3]; s.d = d; s.w = w; s.oneway = true;
  }
}
