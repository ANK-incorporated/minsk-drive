import { crossed } from './lines';
import type { City } from './city';
import type { Car } from './car';
import type { Signals } from './signals';
import { midLine } from './survey';
import { busLineClosed, junctionAt, laneAt } from './roadModel';
import { laneArrows } from './streetMarks';
import { signGates, turnSigns, type Gate, type TurnSign } from './signGates';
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
  reset() { this.prev.clear(); this.hold = {}; this.last = null; this.busRun = 0; this.busTold = false; this.turn = null; }
  private last: [number, number] | null = null;
  private busRun = 0; private busTold = false;
  private arrows: ReturnType<typeof laneArrows> | null = null;
  /** Въезды, закрытые знаками 3.1 и 3.2 (строятся при первом шаге: город к этому времени готов). */
  gates: Gate[] | null = null;
  private turn: { id: string; run: number; d: [number, number]; arrow: ReturnType<typeof laneArrows>[0] | null; signs: TurnSign[] } | null = null;
  private signs: TurnSign[] | null = null;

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
    // Въезд под знак «Въезд запрещён» или «Движение запрещено»: путь машины пересёк поперечник за знаком тем курсом, которым знак читается
    if (this.last && Math.hypot(car.x - this.last[0], car.z - this.last[1]) < 3) for (const g of (this.gates ??= signGates(this.city))) {
      if (Math.abs(car.x - g.a[0]) > 40 || Math.abs(car.z - g.a[1]) > 40 || g.d[0] * mx + g.d[1] * mz < 0.5) continue;
      const ex = g.b[0] - g.a[0], ez = g.b[1] - g.a[1], px = car.x - this.last[0], pz = car.z - this.last[1], den = px * ez - pz * ex; if (Math.abs(den) < 1e-9) continue;
      const u = ((g.a[0] - this.last[0]) * ez - (g.a[1] - this.last[1]) * ex) / den, w = ((g.a[0] - this.last[0]) * pz - (g.a[1] - this.last[1]) * px) / den;
      if (u >= 0 && u <= 1 && w >= 0 && w <= 1) this.fire('gate', g.text, 6);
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

    // Движение через перекрёсток не по стрелке своей полосы (разметка 1.18, обязательна сама по себе — п. 7.1.4 ПДД). В момент въезда на перекрёсток сети
    // берётся ближайший пройденный ряд стрелок (до 70 м назад) и стрелка той полосы, в которой машина въехала; на выезде (или через 70 м пути внутри
    // большого контура) курс сравнивается с курсом полосы. Разворот со стрелки «налево» — только с крайней левой полосы. Площадь Победы не проверяется:
    // по кругу курс на выезде любой. Стрелки — только измеренные (ARROWS в src/streetMarks.ts); знаки 5.8.x и секции светофоров пока не учитываются.
    const cross = junctionAt(car.x, car.z);
    if (cross && !this.turn && car.v > 0.5) {
      let best: ReturnType<typeof laneArrows>[0] | null = null, far = 70;
      if (!cross.id.startsWith('ploshchad-pobedy')) for (const a of (this.arrows ??= laneArrows())) {
        const rx = car.x - a.p[0], rz = car.z - a.p[1], along = rx * a.d[0] + rz * a.d[1], side = Math.abs(rz * a.d[0] - rx * a.d[1]);
        if (along > 0 && along < far - 0.5 && side < 1.6 && a.d[0] * mx + a.d[1] * mz > 0.8) { best = a; far = along; }
      }
      // Знаки запрета поворота и обязательного направления этого подъезда: столб с тем же курсом до 26 м вбок от пути машины, не дальше 50 м позади точки въезда,
      // а впереди — пока прямой путь машины за 12 м до столба ещё лежит в этом же перекрёстке (большие контуры начинаются за 35–60 м до столба, а сам столб бывает в нескольких метрах за дальним краем контура; знак следующего перекрёстка так не попадёт)
      const signs = cross.id.startsWith('ploshchad-pobedy') ? [] : (this.signs ??= turnSigns()).filter((g) => { const rx = g.p[0] - car.x, rz = g.p[1] - car.z, along = rx * mx + rz * mz; return g.d[0] * mx + g.d[1] * mz > 0.9 && along > -50 && along < 80 && Math.abs(rz * mx - rx * mz) < 26 && (along <= 12 || junctionAt(car.x + mx * (along - 12), car.z + mz * (along - 12)) === cross); });
      this.turn = { id: cross.id, run: 0, d: [mx, mz], arrow: best, signs };
    }
    if (this.turn) {
      this.turn.run += Math.abs(car.v) * dt;
      const a = this.turn.arrow, list = this.turn.signs, from = a ? a.d : this.turn.d;
      if ((a || list.length) && (!cross || this.turn.run > 70)) {
        this.turn.arrow = null; this.turn.signs = [];
        const deg = (Math.atan2(from[0] * mz - from[1] * mx, from[0] * mx + from[1] * mz) * 180) / Math.PI, abs = Math.abs(deg);
        const did = abs < 30 ? 'S' : abs > 150 ? 'U' : abs > 45 && abs < 135 ? (deg > 0 ? 'R' : 'L') : '';
        // Знак старше стрелки на асфальте (прил. 3, п. 8): сначала он
        const bad = this.turn.run > 8 && did ? list.find((g) => !g.allow.includes(did)) : undefined;
        if (bad) { this.fire('arrow', `${{ S: 'Движение прямо', R: 'Поворот направо', L: 'Поворот налево', U: 'Разворот' }[did as 'S']} вопреки знаку «${bad.name}»`, 3); }
        else if (a) {
        const ok = did === 'U' ? a.move === 'U' || (a.move.includes('L') && a.leftmost) : a.move.includes(did);
        if (this.turn.run > 8 && did && !ok) {
          const only: Record<string, string> = { S: 'движение только прямо', R: 'только поворот направо', L: 'только поворот налево', SR: 'только прямо и направо', LS: 'только прямо и налево', LR: 'только повороты налево и направо', U: 'только разворот' };
          const what = { S: 'Движение прямо', R: 'Поворот направо', L: 'Поворот налево', U: 'Разворот' }[did as 'S'];
          this.fire('arrow', did === 'U' && a.move.includes('L') ? 'Разворот не с крайней левой полосы' : `${what} с полосы, где разметка разрешает ${only[a.move] ?? 'другое направление'}`, 3);
        }
        }
      }
      if (!cross) this.turn = null;
    }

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
