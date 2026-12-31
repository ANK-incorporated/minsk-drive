import { crossed } from './lines';
import type { City } from './city';
import type { Car } from './car';
import type { Signals } from './signals';
import { midLine } from './survey';
import { busLineClosed, laneAt } from './roadModel';
import type { CityMap, Road, Signal } from './types';

export interface RoadInfo { road: Road | null; onRoad: boolean }

/** Следит за машиной и сообщает о нарушениях ПДД. */
export class Rules {
  count = 0; info: RoadInfo = { road: null, onRoad: false };
  private hold: Record<string, number> = {}; private quiet: Record<string, number> = {};
  private prev = new Map<Signal, number>();
  constructor(private map: CityMap, private city: City, private signals: Signals, private report: (text: string) => void) {}

  private fire(key: string, text: string, pause = 8) {
    if (this.quiet[key] > 0) return;
    this.quiet[key] = pause; this.count++; this.report(text);
  }
  /** Нарушение засчитывается, только если длится дольше need секунд. */
  private lasting(key: string, bad: boolean, need: number, dt: number, text: string) {
    this.hold[key] = bad ? (this.hold[key] ?? 0) + dt : 0;
    if (this.hold[key] > need) { this.hold[key] = 0; this.fire(key, text); }
  }
  /** После ручного переноса машины старые положения относительно стоп-линий недействительны. */
  reset() { this.prev.clear(); this.hold = {}; this.last = null; this.busRun = 0; this.busTold = false; }
  private last: [number, number] | null = null;
  private busRun = 0; private busTold = false;

  update(car: Car, dt: number) {
    for (const k in this.quiet) this.quiet[k] -= dt;
    const kmh = Math.abs(car.v) * 3.6, sgn = car.v < 0 ? -1 : 1, d = car.dir, mx = d[0] * sgn, mz = d[1] * sgn;
    const on = this.city.roads.near(car.x, car.z).filter((s) => s.dist < s.o.width / 2 + 0.3);
    // Текущая улица — та, вдоль которой едем
    const best = on.slice().sort((a, b) => (b.o.cls > 0 ? 1 : 0) - (a.o.cls > 0 ? 1 : 0) || Math.abs(b.d[0] * mx + b.d[1] * mz) - Math.abs(a.d[0] * mx + a.d[1] * mz))[0];
    this.info = { road: best?.o ?? null, onRoad: !!best };
    if (best) this.lasting('speed', kmh > best.o.limit + 5, 1, dt, `Превышение скорости: ${Math.round(kmh)} при ограничении ${best.o.limit} км/ч`);
    this.lasting('off', !best && !this.city.onSurface(car.x, car.z) && kmh > 8, 0.6, dt, 'Выезд за пределы проезжей части');

    // Пересечение линий разметки: путь середины машины за шаг сверяется с реестром линий (src/lines.ts)
    if (this.last && Math.hypot(car.x - this.last[0], car.z - this.last[1]) < 3) for (const kind of crossed(this.last, [car.x, car.z])) {
      if (kind === 'double') this.fire('double', 'Пересечение двойной сплошной линии', 4);
      else if (kind === 'centre') this.fire('centre', 'Пересечение сплошной осевой линии: выезд на встречную полосу', 4);
      else if (kind === 'island') this.fire('island', 'Заезд на направляющий островок', 4);
      else if (kind === 'bus') this.fire('bus', 'Пересечение сплошной линии у полосы для маршрутных транспортных средств', 4);
      else if (kind === 'solid') this.fire('solid', 'Пересечение сплошной линии разметки', 4);
    }
    this.last = [car.x, car.z];

    // Движение по полосе для маршрутных транспортных средств (ПДД, п. 124): запрещено всем, кроме них и электромобилей. Заехать можно только там,
    // где линия не глухая (прерывистая, линия 1.11, разрыв), — для поворота; поэтому метры считаются только вдоль глухой сплошной. Минимального
    // расстояния в ПДД нет: 12 м — техническая задержка, чтобы не срабатывать от касания линии. Сообщение одно на заезд, пока машина не покинет полосу.
    // Только на участках сети: там линия и полоса измерены, а на лентах по общим правилам они придуманы.
    const lane = laneAt(car.x, car.z);
    if (lane?.kind === 'bus') {
      const ahead = (lane.d[0] * mx + lane.d[1] * mz) * (lane.side === 'right' ? 1 : -1) > 0.5;
      if (ahead && kmh > 5 && busLineClosed(lane.section, lane.side as 'left' | 'right', lane.s)) this.busRun += Math.abs(car.v) * dt;
      if (this.busRun > 12 && !this.busTold) { this.busTold = true; this.count++; this.report('Движение по полосе для маршрутных транспортных средств'); }
    } else { this.busRun = 0; this.busTold = false; }

    const inJunction = this.map.junctions.some((j) => Math.hypot(car.x - j.p[0], car.z - j.p[1]) < j.r + 8);
    const lanes = on.filter((s) => s.o.cls > 0);
    const wrong = (s: (typeof on)[0]) => {
      const c = s.d[0] * mx + s.d[1] * mz;
      if (s.o.oneway) return c < -0.6;
      return s.o.lanes >= 4 && Math.abs(c) > 0.7 && (s.side - midLine(s.o)) * Math.sign(c) < -0.9;
    };
    this.lasting('wrong', car.v > 1.5 && !inJunction && lanes.length > 0 && lanes.every(wrong), 0.8, dt, 'Движение по встречной полосе');

    // Проезд стоп-линии передним бампером
    const fx = car.x + d[0] * 2.2, fz = car.z + d[1] * 2.2;
    for (const s of this.signals.list) {
      const rx = fx - s.p[0], rz = fz - s.p[1];
      if (Math.abs(rx) > 40 || Math.abs(rz) > 40) { this.prev.delete(s); continue; }
      const along = rx * s.d[0] + rz * s.d[1] + 3, side = rz * s.d[0] - rx * s.d[1], was = this.prev.get(s);
      this.prev.set(s, along);
      if (was === undefined || was > 0 || along <= 0 || car.v < 0.5 || d[0] * s.d[0] + d[1] * s.d[1] < 0.6) continue;
      if (side < (s.oneway ? -s.w / 2 : -0.3) || side > s.w / 2 + 0.5) continue;
      const l = this.signals.state(s);
      if (l === 'red' || l === 'redYellow') this.fire('red', 'Проезд на красный сигнал светофора', 3);
    }
  }
  crash(speed: number, what = 'со зданием') { if (speed > 2) this.fire('crash', `Столкновение ${what}`, 3); }
}
