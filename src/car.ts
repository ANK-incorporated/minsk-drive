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
/** Сколько ускорения держат шины, м/с²: сухой асфальт и мокрый. От этого зависят тормозной путь, предел в повороте и разгон без пробуксовки. */
const GRIP_DRY = 8.6, GRIP_WET = 5.6;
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
  private gear = 1; private armed = true; private probe = 0; private off = 0;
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
    this.throttle = this.braking = this.slip = this.along = this.yaw = this.slide = this.skidFront = this.skidRear = 0; this.gear = 1; this.armed = true;
    Object.assign(this.body, { pitch: 0, pitchV: 0, roll: 0, rollV: 0, heave: 0, heaveV: 0 }); this.lift.fill(0); this.liftGoal.fill(0); this.off = 0;
  }
  update(dt: number, i: Input) {
    const grip = GRIP_DRY + (GRIP_WET - GRIP_DRY) * (i.wet ?? 0), v0 = this.v, speed = Math.abs(v0);
    // ---- Педали. Одна кнопка — тормоз и задний ход: затормозив до остановки, машина стоит; назад едет только после нового нажатия
    let gasGoal = 0, brakeGoal = 0, drive = 0;
    if (i.gas > 0) { if (v0 < -0.3) brakeGoal = 1; else { gasGoal = 1; drive = 1; } }
    else if (i.gas < 0) { if (v0 > 0.3 || !this.armed) brakeGoal = 1; else { gasGoal = 1; drive = -1; } }
    if (i.gas < 0 && v0 > 0.3) this.armed = false; else if (i.gas >= 0 && speed < 0.3) this.armed = true;
    this.throttle = ramp(this.throttle, gasGoal, 1.8, 5, dt); this.braking = ramp(this.braking, brakeGoal, 3.5, 8, dt); if (drive) this.gear = drive;
    // ---- Вдоль: тяга ограничена мощностью (62 Вт на кг — разгон до 100 км/ч примерно за 9 с) и сцеплением, тормоза — сцеплением
    const push = clamp(this.gear > 0 ? this.throttle * Math.min(4.6, 62 / Math.max(speed, 1)) : v0 > -7 ? -this.throttle * 2.8 : 0, -grip * 0.6, grip * 0.6);
    const brake = this.braking * Math.min(9.2, grip * 1.07) + (i.hand ? (speed > 0.1 ? grip * 0.5 : 8) : 0);
    // ---- Поперёк: шины держат ограниченное ускорение, и то, что ушло на тормоз или разгон, в повороте уже не поможет
    const cap = Math.sqrt(Math.max((0.4 * grip) ** 2, grip * grip - Math.min(grip, Math.abs(push) + brake) ** 2));
    // Предел угла руля падает с ростом скорости. Клавиша даёт упор сразу — её предел ниже сцепления на сухой дороге; ползунком можно попросить больше, чем держат шины
    const most = Math.min(0.58, Math.atan(((i.smooth ? 1.1 : 0.82) * GRIP_DRY * BASE) / Math.max(1, v0 * v0)));
    this.steer += (i.steer * most - this.steer) * Math.min(1, dt * (i.smooth ? 14 : 6));
    const want = (v0 / BASE) * Math.tan(this.steer), limit = cap / Math.max(speed, 0.5), turn = clamp(want, -limit, limit);
    // руль просит круче, чем держат шины: машину сносит наружу, скорость гаснет
    const over = speed > 2 ? Math.max(0, Math.abs(want) / limit - 1) : 0, scrub = Math.min(3, 2 * over);
    // ручник на ходу срывает задние колёса: кузов доворачивается быстрее, чем меняется направление движения
    // (чем больше занос, тем медленнее он растёт: дальше 30° кузов не уходит)
    const drift = i.hand && v0 > 5, room = Math.max(0, 1 - Math.abs(this.slip) / 0.52), courseRate = drift ? turn * 0.6 : turn, headRate = drift ? courseRate + (clamp(want * 1.5, -1.6, 1.6) - courseRate) * room : turn;
    this.slip -= (headRate - courseRate) * dt; if (!drift) this.slip -= this.slip * Math.min(1, (dt * 3 * grip) / GRIP_DRY);
    const skid = 5 * Math.abs(Math.sin(this.slip));
    // ---- Скорость: тяга, потом всё, что тормозит (педаль, качение, воздух, торможение двигателем, колёса вне дороги, скольжение)
    const resist = 0.12 + 0.0006 * v0 * v0 + (this.throttle < 0.05 ? 0.55 : 0) + this.off * 0.35;
    this.v += push * dt; this.v -= Math.sign(this.v) * Math.min(Math.abs(this.v), (brake + resist + scrub + skid) * dt);
    this.heading -= headRate * dt;
    const course = this.heading - this.slip; this.x += Math.sin(course) * this.v * dt; this.z += Math.cos(course) * this.v * dt;
    if (dt > 0) this.along += ((this.v - v0) / dt - this.along) * Math.min(1, dt * 8);
    // резкое торможение (педаль в пол) оставляет след всеми колёсами, ручник и занос — задними, снос в повороте — передними
    const hard = this.braking > 0.95 && speed > 3 ? 0.85 : 0, locked = i.hand && speed > 3 ? 0.8 : 0;
    this.skidFront = Math.max(hard, over > 0.1 ? Math.min(1, over * 2.5) : 0); this.skidRear = Math.max(hard, locked, Math.abs(this.slip) > 0.06 ? Math.min(1, Math.abs(this.slip) * 4) : 0);
    this.yaw += (courseRate - this.yaw) * Math.min(1, dt * 8); this.slide = clamp(Math.max(over, Math.abs(this.slip) * 2.5, hard * 0.7, locked * 0.6), 0, 1);
    this.wheelsOnGround(dt);
    // ---- Кузов на подвеске: клюёт носом при торможении, приседает при разгоне, кренится наружу в повороте, взбирается на бордюр
    const b = this.body, L = this.lift, W = this.wheels, K = 70, C = 10; let front = 0, rear = 0, left = 0, right = 0, all = 0;
    W.forEach((w, k) => { const h = L[k] ?? 0; all += h / W.length; if (w.pivot.position.z > 0) front += h / 2; else rear += h / 2; if (w.pivot.position.x > 0) left += h / 2; else right += h / 2; });
    const goals = { pitch: clamp(-this.along * 0.0045, -0.05, 0.05) - (front - rear) / BASE, roll: clamp(-this.v * courseRate * 0.0055, -0.06, 0.06) + (left - right) / 1.6, heave: all };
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
