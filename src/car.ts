import * as THREE from 'three';
import { groundAt, slopeAt } from './terrain';
import { loadCarModel } from './carModel';
import type { V2 } from './types';

/**
 * gas — газ (+1) или тормоз и задний ход (−1); steer — от −1 до 1; smooth — руль задан плавно (ползунок на телефоне): машина идёт за пальцем быстрее,
 * чем за клавишей, которая сразу даёт упор; wet — дорога после дождя (0…1): сцепление ниже.
 */
export interface Input { gas: number; steer: number; hand: boolean; smooth?: boolean; wet?: number }
const BASE = 2.65, TURN = new THREE.Quaternion();
// ---- Машина: BMW X1 (E84) с двигателем 2,0 л и восьмиступенчатым автоматом. Размеры, масса, мощность и момент — по странице Википедии
// «BMW X1 (E84)» (база 2,76 м, 1430–1765 кг, 135 кВт, 270 Н·м при 1250–4500 об/мин, до 100 км/ч за 7,7 с, полный привод 40/60).
// Передаточные числа — коробки ZF 8HP; главная пара, высота центра тяжести, момент инерции и круг разворота (11,8 м) — оценки, не сверены.
const MASS = 1600, WB = 2.76, CGF = 1.38, CGR = WB - CGF, CGH = 0.58, IZ = 2900, G = 9.81, RW = 0.33;
const RATIOS = [4.714, 3.143, 2.106, 1.667, 1.285, 1, 0.839, 0.667], FINAL = 3.4, REVERSE = 3.3, LOSS = 0.81;
/** Сцепление шин (доля веса на колесе): вдоль и поперёк, на сухом асфальте и после дождя. Скользящая шина держит хуже катящейся. */
const MU_DRY = [1.1, 0.92], MU_WET = [0.74, 0.6], SLIDING = 0.8;
/** Наибольший угол поворота колёс: круг разворота около 11,8 м. */
const LOCK = 0.49;
/** Момент двигателя, Н·м: ровная «полка» турбомотора и спад к отсечке. */
const torque = (rpm: number) => (rpm < 1250 ? 170 + (100 * (rpm - 700)) / 550 : rpm < 4600 ? 270 : Math.max(110, 270 - (rpm - 4600) * 0.036));
/** Боковая сила шины от угла увода (доля наибольшей): растёт, достигает пика около 8° и немного падает — шина заскользила. */
const tyre = (slipAngle: number) => Math.sin(1.35 * Math.atan(16 * slipAngle));
const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
/** Педаль идёт к цели не мгновенно: up и down — доли хода в секунду при нажатии и отпускании. */
const ramp = (now: number, goal: number, up: number, down: number, dt: number) => now + clamp(goal - now, -down * dt, up * dt);

export class Car {
  x = 0; z = 0; heading = 0; v = 0; steer = 0; mesh = new THREE.Group();
  /** Педали: 0 — отпущена, 1 — в пол. Нарастают, пока кнопку держат. */
  throttle = 0; braking = 0;
  /** Занос: угол между тем, куда смотрит кузов, и тем, куда машина едет. */
  slip = 0;
  /** Для камеры и звука: продольное ускорение (сглаженное), скорость поворота вправо (рад/с) и скольжение шин (0…1). */
  along = 0; yaw = 0; slide = 0;
  /** След шин: сила следа передних и задних колёс (0…1) и счётчик ударов о бордюр — для следов на асфальте и звука. */
  skidFront = 0; skidRear = 0; bumps = 0;
  /** Задаётся игрой: на сколько покрытие под колесом выше дороги (бордюр, тротуар, газон). */
  ground: ((x: number, z: number) => number) | null = null;
  /** Помощники водителя: ABS (колёса не блокируются), стабилизация (гасит занос) и антипробуксовка. Выключены — машина честнее и злее. */
  assist = true;
  /** Обороты двигателя и номер передачи (0 — задняя) — для звука и приборов. */
  rpm = 750; gear = 1;
  /** Боковая скорость (влево) и скорость поворота (против часовой стрелки): машина может ехать не туда, куда смотрит. */
  private side = 0; private spin = 0; private shift = 0; private way = 1; private boost = 0;
  private armed = true; private probe = 0; private off = 0;
  private body = { pitch: 0, pitchV: 0, roll: 0, rollV: 0, heave: 0, heaveV: 0 };
  private lift = [0, 0, 0, 0]; private liftGoal = [0, 0, 0, 0];
  /** Задаётся игрой: подготовить объект к показу заранее. */
  static prepare: ((o: THREE.Object3D) => Promise<unknown>) | null = null;
  /** Точка глаз водителя в системе машины; null, пока подробная модель не загружена. */
  cabin: THREE.Vector3 | null = null;
  private steering: { node: THREE.Object3D; base: THREE.Quaternion; axis: THREE.Vector3 } | null = null;
  private gauges: ((kmh: number, night: number) => void) | null = null; private night = 0;
  private wheelRadius = 0.33;
  private wheels: { pivot: THREE.Group; roll: THREE.Object3D; front: boolean }[] = [];
  private lamp = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4d8, emissiveIntensity: 0.7 });
  private beam = new THREE.SpotLight(0xfff0d0, 0, 90, 0.55, 0.6, 1.4);
  private brake = new THREE.MeshStandardMaterial({ color: 0x7a0d0d, emissive: 0xff1a10, emissiveIntensity: 0.1 });
  constructor() {
    const paint = new THREE.MeshPhysicalMaterial({ color: 0x8e1016, metalness: 0.55, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.1 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x18222b, roughness: 0.08, metalness: 0.6 }), dark = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.8 });
    const side = (pts: V2[], w: number, m: THREE.Material, bevel = 0.06) => {
      const s = new THREE.Shape(pts.map((p) => new THREE.Vector2(p[0], p[1])));
      const g = new THREE.ExtrudeGeometry(s, { depth: w - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3 });
      g.translate(0, 0, -(w - bevel * 2) / 2); g.rotateY(-Math.PI / 2); // профиль лежит вдоль +z
      const o = new THREE.Mesh(g, m); o.castShadow = true; this.mesh.add(o);
    };
    side([[-2.2, 0.44], [2.16, 0.42], [2.25, 0.58], [2.21, 0.74], [1.9, 0.85], [0.95, 0.98], [-1.5, 1.0], [-2.08, 0.96], [-2.25, 0.82], [-2.28, 0.58]], 1.8, paint, 0.13);
    side([[1.02, 0.96], [0.3, 1.43], [-0.95, 1.45], [-1.72, 1.0]], 1.52, glass, 0.08);
    side([[0.34, 1.42], [-0.98, 1.44], [-0.98, 1.5], [0.3, 1.49]], 1.46, paint, 0.05);
    const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); this.mesh.add(o); };
    const lamp = this.lamp, plate = new THREE.MeshStandardMaterial({ color: 0xf4f4f4 });
    const chrome = new THREE.MeshStandardMaterial({ color: 0xd8dcdf, metalness: 1, roughness: 0.15 });
    for (const s of [-1, 1]) {
      box(0.46, 0.14, 0.1, s * 0.6, 0.7, 2.22, lamp); box(0.5, 0.16, 0.1, s * 0.6, 0.82, -2.27, this.brake); // фары и задние фонари
      box(0.22, 0.13, 0.14, s * 1.0, 1.04, 0.78, paint); box(0.03, 0.44, 0.1, s * 0.775, 1.2, -0.32, paint); // зеркала и средние стойки
      for (const z of [0.82, -0.32, -1.38]) box(0.012, 0.5, 0.02, s * 0.905, 0.72, z, dark); // швы дверей
      for (const z of [0.5, -0.62]) box(0.03, 0.035, 0.16, s * 0.91, 0.9, z, chrome); // ручки
      box(0.012, 0.03, 2.6, s * 0.905, 0.99, -0.35, chrome); // молдинг под окнами
    }
    box(1.0, 0.17, 0.06, 0, 0.66, 2.25, dark); box(1.0, 0.02, 0.07, 0, 0.75, 2.25, chrome); // решётка радиатора
    box(0.52, 0.12, 0.03, 0, 0.6, -2.3, plate); box(0.52, 0.12, 0.03, 0, 0.47, 2.29, plate);
    box(1.84, 0.2, 4.5, 0, 0.36, 0, dark); // бамперы и пороги
    const arch = new THREE.CylinderGeometry(0.43, 0.43, 1.835, 24).rotateZ(Math.PI / 2); // колёсные арки
    for (const z of [BASE / 2, -BASE / 2]) { const a = new THREE.Mesh(arch, dark); a.position.set(0, 0.36, z); this.mesh.add(a); }
    const tyre = new THREE.CylinderGeometry(0.33, 0.33, 0.24, 28).rotateZ(Math.PI / 2), rim = new THREE.CylinderGeometry(0.22, 0.22, 0.25, 20).rotateZ(Math.PI / 2), spoke = new THREE.BoxGeometry(0.262, 0.4, 0.045), hub = new THREE.CylinderGeometry(0.06, 0.06, 0.275, 10).rotateZ(Math.PI / 2);
    const metal = new THREE.MeshStandardMaterial({ color: 0xb9bec3, metalness: 0.8, roughness: 0.35 });
    this.beam.position.set(0, 0.9, 1.9); this.beam.target.position.set(0, 0, 30); this.mesh.add(this.beam, this.beam.target);
    for (const front of [true, false]) for (const s of [-1, 1]) {
      const pivot = new THREE.Group(), roll = new THREE.Group(); roll.add(new THREE.Mesh(tyre, dark), new THREE.Mesh(rim, dark), new THREE.Mesh(hub, metal)); for (let k = 0; k < 5; k++) { const sp = new THREE.Mesh(spoke, metal); sp.rotation.x = (k * Math.PI) / 5; roll.add(sp); }
      pivot.add(roll); pivot.position.set(s * 0.84, 0.33, front ? BASE / 2 : -BASE / 2); this.mesh.add(pivot); this.wheels.push({ pivot, roll, front });
    }
    // Простая машина выше видна, пока грузится подробная модель, и остаётся, если та не загрузилась
    const simple = this.mesh.children.filter((c) => c !== this.beam && c !== this.beam.target);
    if (new URLSearchParams(location.search).get('car') === 'simple') return; // запасной вариант для слабых компьютеров
    loadCarModel().then(async (model) => {
      await Car.prepare?.(model.root); // материалы готовятся в фоне, игра в это время не замирает
      this.mesh.remove(...simple); this.mesh.add(model.root); this.wheels = model.wheels; this.wheelRadius = model.radius;
      if (model.head) { model.head.emissiveIntensity = this.lamp.emissiveIntensity; this.lamp = model.head; }
      if (model.brake) this.brake = model.brake;
      this.beam.position.set(0, 0.75, 2.2); this.cabin = model.eye; this.steering = model.steering; this.gauges = model.gauges;
    }).catch((e) => console.warn('Модель машины не загрузилась, остаётся простая', e));
  }
  /** Фары: k от 0 (день) до 1 (ночь). */
  headlights(k: number) { this.night = k; this.beam.intensity = k > 0.2 ? 420 * k : 0; this.lamp.emissiveIntensity = k > 0.2 ? 5 : 0.7; }
  /** Карта отражений окружения для кузова и стёкол; null — только небо. */
  setEnv(map: THREE.Texture | null, intensity: number) {
    this.mesh.traverse((o) => { const m = (o as THREE.Mesh).material; if (m instanceof THREE.MeshStandardMaterial) { if (m.envMap !== map) { m.envMap = map; m.needsUpdate = true; } m.envMapIntensity = intensity; } });
  }
  get dir(): V2 { return [Math.sin(this.heading), Math.cos(this.heading)]; }
  place(p: V2, d: V2) {
    [this.x, this.z] = p; this.heading = Math.atan2(d[0], d[1]); this.v = 0; this.steer = 0;
    this.throttle = this.braking = this.slip = this.along = this.yaw = this.slide = this.skidFront = this.skidRear = this.side = this.spin = this.shift = this.boost = 0; this.gear = 1; this.way = 1; this.rpm = 750; this.armed = true;
    Object.assign(this.body, { pitch: 0, pitchV: 0, roll: 0, rollV: 0, heave: 0, heaveV: 0 }); this.lift.fill(0); this.liftGoal.fill(0); this.off = 0;
  }
  /** Удар о препятствие: боковое скольжение и вращение гаснут. */
  jolt() { this.side *= 0.4; this.spin *= 0.4; }
  update(dt: number, i: Input) {
    const wet = i.wet ?? 0, mux = MU_DRY[0] + (MU_WET[0] - MU_DRY[0]) * wet, muy = MU_DRY[1] + (MU_WET[1] - MU_DRY[1]) * wet;
    const u = this.v, speed = Math.abs(u), dirSign = u < 0 ? -1 : 1, help = this.assist;
    // ---- Педали. Одна кнопка — тормоз и задний ход: затормозив до остановки, машина стоит; назад едет только после нового нажатия
    let gasGoal = 0, brakeGoal = 0, drive = 0;
    if (i.gas > 0) { if (u < -0.3) brakeGoal = 1; else { gasGoal = 1; drive = 1; } }
    else if (i.gas < 0) { if (u > 0.3 || !this.armed) brakeGoal = 1; else { gasGoal = 1; drive = -1; } }
    if (i.gas < 0 && u > 0.3) this.armed = false; else if (i.gas >= 0 && speed < 0.3) this.armed = true;
    this.throttle = ramp(this.throttle, gasGoal, 1.8, 5, dt); this.braking = ramp(this.braking, brakeGoal, 5, 9, dt); if (drive) this.way = drive;
    // ---- Руль: предел угла падает с ростом скорости. Клавиша даёт упор сразу, поэтому её предел ниже; без помощников можно попросить больше, чем держат шины
    const ask = i.smooth ? (help ? 1.15 : 1.5) : help ? 0.8 : 0.95, most = Math.min(LOCK, Math.atan((ask * MU_DRY[1] * G * WB) / Math.max(1, u * u)));
    this.steer += (i.steer * most - this.steer) * Math.min(1, dt * (i.smooth ? 14 : 6));
    const turnLeft = -this.steer, cs = Math.cos(turnLeft), sn = Math.sin(turnLeft);
    // ---- Двигатель и коробка: обороты от скорости колёс и передачи; автомат переключается выше под газом, ниже — накатом
    const wheelRpm = (speed / RW) * FINAL * 9.549;
    if (this.way > 0) {
      if (this.gear < 1) this.gear = 1;
      const now = wheelRpm * RATIOS[this.gear - 1], up = 2100 + 4100 * this.throttle, down = 1150 + 1900 * this.throttle;
      if (this.shift <= 0 && now > up && this.gear < 8) { this.gear++; this.shift = 0.22; } else if (this.shift <= 0 && this.gear > 1 && wheelRpm * RATIOS[this.gear - 2] < down + 900) { this.gear--; this.shift = 0.12; }
    } else this.gear = 0;
    this.shift = Math.max(0, this.shift - dt);
    const ratio = (this.gear ? RATIOS[this.gear - 1] : REVERSE) * FINAL, coupled = wheelRpm * (this.gear ? RATIOS[this.gear - 1] : REVERSE);
    // на малой скорости гидротрансформатор даёт двигателю раскрутиться
    const rev = Math.max(coupled, 750 + 1500 * this.throttle * smooth(14, 0, speed)); this.rpm += (Math.min(6600, rev) - this.rpm) * Math.min(1, dt * 9);
    // турбина раскручивается не сразу: первые полсекунды под газом мотор тянет вполсилы
    this.boost = ramp(this.boost, this.throttle > 0.3 ? 1 : 0, 1.6, 1.2, dt);
    let pull = (this.throttle * torque(rev) * (0.5 + 0.5 * this.boost) * ratio * LOSS) / RW * (this.shift > 0.08 ? 0.35 : 1) * (rev > 6500 ? 0 : 1) * this.way;
    if (this.way < 0) pull *= u < -7 ? 0 : 0.45;
    // ---- Вес на осях: при торможении уходит вперёд, при разгоне назад
    const shiftLoad = (MASS * this.along * CGH) / WB, loadF = Math.max(0.15 * MASS * G, (MASS * G * CGR) / WB - shiftLoad), loadR = Math.max(0.15 * MASS * G, (MASS * G * CGF) / WB + shiftLoad);
    // ---- Скорость каждой оси относительно дороги: углы увода шин
    const flow = Math.max(speed, 3), sideF = this.side + CGF * this.spin, sideR = this.side - CGR * this.spin;
    const slipF = turnLeft - Math.atan2(sideF, flow), slipR = -Math.atan2(sideR, flow);
    // ---- Стабилизация: сравнивает поворот машины с тем, что просит руль, и гасит разницу тормозами отдельных колёс и сбросом газа
    let rescue = 0, calm = 1;
    if (help && u > 4) {
      const wish = clamp((u * Math.tan(turnLeft)) / WB, (-muy * G) / flow, (muy * G) / flow), err = this.spin - wish, drift = Math.atan2(this.side, flow);
      if (Math.abs(err) > 0.1 || Math.abs(drift) > 0.06) { rescue = IZ * (-4.5 * err + 5 * drift); calm = 0.35; }
    }
    // ---- Силы вдоль: тяга 40 % вперёд и 60 % назад, тормоза 68 % на передних
    const stop = this.braking * MASS * 12, hand = i.hand && speed > 0.3;
    const axle = (load: number, drivePart: number, brakePart: number, sideSpeed: number, slipAngle: number, locked: boolean, steering: boolean) => {
      const most = mux * load, wantBrake = stop * brakePart, wantPull = pull * calm * drivePart;
      // колесо заблокировано (ручник или тормоз без ABS): скользит туда, куда едет, и руля не слушается
      if (locked || (!help && wantBrake > most)) { const k = (SLIDING * most) / Math.hypot(flow, sideSpeed); return { fx: -dirSign * k * Math.max(speed, 0.01), fy: -k * sideSpeed, state: 2, c: 1, s: 0 }; }
      // ABS держит колёса на грани, а в повороте отпускает тормоз, чтобы шина ещё и рулила
      const brake = Math.min(wantBrake, most * (steering && Math.abs(this.steer) > 0.03 ? 0.86 : 0.98));
      // пробуксовка: с помощниками тяга срезается, без них колесо срывается и теряет боковое сцепление
      if (!help && Math.abs(wantPull) > most) return { fx: Math.sign(wantPull) * SLIDING * most - dirSign * brake, fy: 0.35 * muy * load * tyre(slipAngle), state: 1, c: steering ? cs : 1, s: steering ? sn : 0 };
      const fx = clamp(wantPull, -0.95 * most, 0.95 * most) - dirSign * brake, left = Math.sqrt(Math.max(0, 1 - (fx / most) ** 2));
      // c и s — поворот сил из системы колеса в систему кузова (у заблокированного колеса сила уже направлена против движения)
      return { fx, fy: left * muy * load * tyre(slipAngle), state: 0, c: steering ? cs : 1, s: steering ? sn : 0 };
    };
    const front = axle(loadF, 0.4, 0.68, sideF, slipF, false, true), rear = axle(loadR, 0.6, 0.32, sideR, slipR, hand, false);
    // ---- Движение кузова: вперёд, вбок и вокруг своей оси
    const frontY = front.fy * front.c + front.fx * front.s, forceX = front.fx * front.c - front.fy * front.s + rear.fx, forceY = frontY + rear.fy, moment = CGF * frontY - CGR * rear.fy + rescue;
    // всё, что тормозит и без педали: качение, воздух, двигатель на сброшенном газу, колёса вне дороги, работа стабилизации, стояночный тормоз на месте
    const engineBrake = this.throttle < 0.05 ? (24 * (this.rpm / 3000 + 0.4) * ratio) / RW / MASS : 0;
    const resist = 0.13 + 0.0004 * u * u + engineBrake + this.off * 0.35 + (rescue ? 1.2 : 0) + (i.hand && speed <= 0.3 ? 8 : 0);
    let next = u + (forceX / MASS + this.side * this.spin) * dt; next -= Math.sign(next) * Math.min(Math.abs(next), resist * dt);
    if ((stop > 0 || hand) && u !== 0 && Math.sign(next) !== Math.sign(u)) next = 0; // тормоз останавливает, а не толкает назад
    // на малой скорости шины катятся без скольжения: машина едет точно по колёсам
    const real = u > 0 ? smooth(1.5, 5, speed) : 0, easy = front.state === 2 ? 0 : Math.min(1, dt * 12) * (1 - real), turnRate = (next * Math.tan(turnLeft)) / WB;
    this.side += (forceY / MASS - u * this.spin) * dt * real; this.spin += (moment / IZ) * dt * real;
    this.side += (turnRate * CGR - this.side) * easy; this.spin += (turnRate - this.spin) * easy;
    if (Math.abs(next) < 0.25 && this.throttle < 0.02) { next = Math.abs(next) < 0.05 ? 0 : next; this.side = this.spin = 0; }
    this.v = next; this.heading += this.spin * dt;
    const s = Math.sin(this.heading), c = Math.cos(this.heading);
    this.x += (s * this.v + c * this.side) * dt; this.z += (c * this.v - s * this.side) * dt;
    // ---- Что видно и слышно снаружи: занос, скольжение шин, следы
    if (dt > 0) this.along += ((this.v - u) / dt - this.along) * Math.min(1, dt * 8);
    this.slip = Math.atan2(this.side, Math.max(speed, 3)); this.yaw += (-this.spin - this.yaw) * Math.min(1, dt * 8);
    const loose = (a: { state: number }, angle: number) => (speed < 2 ? 0 : a.state ? 0.9 : clamp((Math.abs(angle) - 0.11) / 0.1, 0, 1) * real);
    this.skidFront = loose(front, slipF); this.skidRear = loose(rear, slipR); this.slide = Math.max(this.skidFront, this.skidRear);
    this.wheelsOnGround(dt);
    // ---- Кузов на подвеске: клюёт носом при торможении, приседает при разгоне, кренится наружу в повороте, взбирается на бордюр
    const b = this.body, L = this.lift, W = this.wheels, K = 70, C = 10; let fr = 0, re = 0, le = 0, ri = 0, all = 0;
    W.forEach((w, k) => { const h = L[k] ?? 0; all += h / W.length; if (w.pivot.position.z > 0) fr += h / 2; else re += h / 2; if (w.pivot.position.x > 0) le += h / 2; else ri += h / 2; });
    const goals = { pitch: clamp(-this.along * 0.0045, -0.05, 0.05) - (fr - re) / BASE, roll: clamp((forceY / MASS) * 0.0055 * real, -0.06, 0.06) + (le - ri) / 1.6, heave: all };
    for (const k of ['pitch', 'roll', 'heave'] as const) { const vk = `${k}V` as const; b[vk] += (K * (goals[k] - b[k]) - C * b[vk]) * dt; b[k] += b[vk] * dt; }
    this.brake.emissiveIntensity = this.braking > 0.05 || i.hand ? 2.5 : 0.15;
    this.sync(dt);
  }
  /** Где на земле стоит каждое колесо и какой силы след оно сейчас оставляет. */
  eachWheel(f: (k: number, x: number, z: number, skid: number) => void) {
    const s = Math.sin(this.heading), c = Math.cos(this.heading);
    this.wheels.forEach((w, k) => { const p = w.pivot.position; f(k, this.x + s * p.z + c * p.x, this.z + c * p.z - s * p.x, this.liftGoal[k] > 0.05 ? 0 : w.front ? this.skidFront : this.skidRear); }); // на газоне и тротуаре следа нет
  }
  /** Что под каждым колесом: на бордюре или тротуаре колесо выше, машина теряет скорость. Смотрим не каждый шаг — покрытие меняется редко. */
  private wheelsOnGround(dt: number) {
    if (this.ground && ++this.probe % 4 === 0 && Math.abs(this.v) > 0.05) {
      const s = Math.sin(this.heading), c = Math.cos(this.heading); let off = 0;
      this.wheels.forEach((w, k) => {
        const p = w.pivot.position, h = this.ground!(this.x + s * p.z + c * p.x, this.z + c * p.z - s * p.x);
        if (h > this.liftGoal[k] + 0.05 && Math.abs(this.v) > 1) { this.v *= 0.97; this.bumps++; } // удар о бордюр
        this.liftGoal[k] = h; if (h > 0.05) off++;
      });
      this.off = off;
    }
    for (let k = 0; k < 4; k++) this.lift[k] += (this.liftGoal[k] - this.lift[k]) * Math.min(1, dt * 25);
  }
  sync(dt: number) {
    const [gx, gz] = slopeAt(this.x, this.z), [dx, dz] = this.dir, b = this.body; // кузов наклоняется вместе с дорогой и качается на подвеске
    this.mesh.position.set(this.x, groundAt(this.x, this.z) + b.heave, this.z); this.mesh.rotation.set(-Math.atan(gx * dx + gz * dz) + b.pitch, this.heading, Math.atan(gx * dz - gz * dx) + b.roll, 'YXZ');
    this.wheels.forEach((w, k) => {
      w.roll.rotation.x += (this.v / this.wheelRadius) * dt; if (w.front) w.pivot.rotation.y = -this.steer;
      // колёса остаются на земле: их место в кузове сдвигается навстречу его наклону и подъёму
      const p = w.pivot.position, y0 = ((w.pivot.userData.y0 as number | undefined) ??= p.y); p.y = y0 + clamp((this.lift[k] ?? 0) - b.heave + p.z * b.pitch - p.x * b.roll, -0.14, 0.14);
    });
    this.gauges?.(Math.abs(this.v) * 3.6, this.night);
    if (this.steering) this.steering.node.quaternion.copy(this.steering.base).multiply(TURN.setFromAxisAngle(this.steering.axis, -this.steer * 7)); // ось смотрит на водителя: руль вправо — по часовой стрелке
  }
}
