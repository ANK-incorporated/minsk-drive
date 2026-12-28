import type { Signal, V2 } from './types';

/**
 * Светофоры, поставленные как в жизни, а не по общему правилу. Места и состав сняты с панорам и спутникового снимка
 * сессией разметки (references/yandex-pano, 2026 год), точность места около метра. Длительность сигналов по панорамам узнать нельзя.
 * Для сигналов из этого списка типовая мачта не строится.
 */
export interface RealHead { /** основание опоры, на которой висит секция */ base: V2; /** высота середины секции, м */ y: number; /** вынос на консоли в сторону дороги, м; 0 — на самой опоре */ reach: number }
export interface RealSite { name: string; /** стоп-линия, к которой относится (ближайший сигнал этого направления) */ near: V2; dir: V2; heads: RealHead[] }

const P1: V2 = [268.0, -172.9], L1: V2 = [278.1, -146.9];
export const REAL_SITES: RealSite[] = [
  { name: 'проспект, переход у моста — от площади', near: [274.6, -171.1], dir: [-0.753, 0.658], heads: [{ base: P1, y: 5.7, reach: 2.2 }, { base: P1, y: 3.6, reach: 0 }, { base: L1, y: 5.7, reach: 0 }] },
  { name: 'проспект, переход у моста — к площади', near: [269.39, -151.14], dir: [0.761, -0.649], heads: [{ base: L1, y: 5.7, reach: 0 }, { base: P1, y: 5.7, reach: 2.2 }] },
];
/** Собственные столбы светофоров с консолью к дороге. Остальные секции висят на фонарях, которые строит другой модуль. */
export const REAL_POLES: { base: V2; height: number; reach: number }[] = [{ base: P1, height: 6.6, reach: 2.2 }];
/** Пешеходные секции в жёлтом корпусе: на какой опоре, высота, в какую сторону смотрят (на противоположную сторону перехода) и с каким сигналом для машин связаны. */
export const REAL_WALK: { base: V2; y: number; toward: V2; site: number }[] = [{ base: P1, y: 2.6, toward: L1, site: 0 }, { base: L1, y: 2.6, toward: P1, site: 0 }];

export const realSite = (s: Signal) => REAL_SITES.find((r) => Math.hypot(r.near[0] - s.p[0], r.near[1] - s.p[1]) < 15 && r.dir[0] * s.d[0] + r.dir[1] * s.d[1] > 0.8);
