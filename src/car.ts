import * as THREE from 'three';
import { groundAt, slopeAt } from './terrain';
import { loadCarModel } from './carModel';
import type { V2 } from './types';

/** steer — от −1 до 1; smooth — руль задан плавно (ползунок на телефоне): машина идёт за пальцем быстрее, чем за клавишей, которая сразу даёт упор. */
export interface Input { gas: number; steer: number; hand: boolean; smooth?: boolean }
const BASE = 2.65, TURN = new THREE.Quaternion();

export class Car {
  x = 0; z = 0; heading = 0; v = 0; steer = 0; mesh = new THREE.Group();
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
  place(p: V2, d: V2) { [this.x, this.z] = p; this.heading = Math.atan2(d[0], d[1]); this.v = 0; this.steer = 0; }
  update(dt: number, i: Input) {
    const braking = i.gas !== 0 && Math.sign(i.gas) !== Math.sign(this.v) && Math.abs(this.v) > 0.3;
    let a = braking ? i.gas * 9 : i.gas > 0 ? 5.2 * Math.max(0, 1 - this.v / 45) : i.gas < 0 && this.v > -7 ? -3.2 : 0;
    const drag = (i.gas === 0 ? 0.9 : 0.15) + (i.hand ? 8 : 0) + 0.0006 * this.v * this.v;
    this.v += a * dt; this.v -= Math.sign(this.v) * Math.min(Math.abs(this.v), drag * dt);
    // Предел угла руля падает с ростом скорости: боковое ускорение не выше ~7 м/с²
    const max = Math.min(0.58, Math.atan((7 * BASE) / Math.max(1, this.v * this.v)));
    this.steer += (i.steer * max - this.steer) * Math.min(1, dt * (i.smooth ? 14 : 6));
    this.heading -= (this.v / BASE) * Math.tan(this.steer) * dt;
    const d = this.dir; this.x += d[0] * this.v * dt; this.z += d[1] * this.v * dt;
    this.brake.emissiveIntensity = braking || i.hand ? 2.5 : 0.15;
    this.sync(dt);
  }
  sync(dt: number) {
    const [gx, gz] = slopeAt(this.x, this.z), [dx, dz] = this.dir; // кузов наклоняется вместе с дорогой
    this.mesh.position.set(this.x, groundAt(this.x, this.z), this.z); this.mesh.rotation.set(-Math.atan(gx * dx + gz * dz), this.heading, Math.atan(gx * dz - gz * dx), 'YXZ');
    for (const w of this.wheels) { w.roll.rotation.x += (this.v / this.wheelRadius) * dt; if (w.front) w.pivot.rotation.y = -this.steer; }
    this.gauges?.(Math.abs(this.v) * 3.6, this.night);
    if (this.steering) this.steering.node.quaternion.copy(this.steering.base).multiply(TURN.setFromAxisAngle(this.steering.axis, -this.steer * 7)); // ось смотрит на водителя: руль вправо — по часовой стрелке
  }
}
