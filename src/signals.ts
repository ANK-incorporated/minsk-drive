import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { REAL_POLES, REAL_SITES, REAL_WALK, realSite, type RealSite } from './realSignals';
import { rightSection } from './survey';
import type { Signal, V2 } from './types';

export type Light = 'red' | 'redYellow' | 'green' | 'blink' | 'yellow';
const GREEN = 16, BLINK = 3, YELLOW = 3, CLEAR = 2, HALF = GREEN + BLINK + YELLOW + CLEAR, CYCLE = HALF * 2;
const BASE = [0xff2a1c, 0xffb300, 0x19e06a].map((c) => new THREE.Color(c)), ON = BASE.map((c) => c.clone().multiplyScalar(2.4)), OFF = BASE.map((c) => c.clone().multiplyScalar(0.06));
const ROWS = [0.42, 0, -0.42];

export class Signals {
  time = 0;
  /** Места стоек светофоров — для проверки «ничего не стоит на проезжей части». */
  poles: V2[] = [];
  private walk: THREE.InstancedMesh | null = null; private walkOf: Signal[] = [];
  private lens: THREE.InstancedMesh; private heads: Signal[] = []; private arrows: THREE.InstancedMesh | null = null; private turning: Signal[] = []; private turnLeft: boolean[] = [];
  /** onAsphalt сообщает, лежит ли точка на проезжей части: туда столбы не ставятся. */
  constructor(public list: Signal[], scene: THREE.Scene, onAsphalt: (x: number, z: number) => boolean = () => false) {
    const dark: THREE.BufferGeometry[] = [], steel: THREE.BufferGeometry[] = [], white: THREE.BufferGeometry[] = [], lensAt: THREE.Matrix4[] = [], arrowAt: THREE.Matrix4[] = [];
    const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
    // Светофор спереди: корпус, экран и козырьки над каждой линзой. Сзади: три отдельные секции с крышками и петлями
    const head = mergeGeometries([box(0.44, 1.32, 0.26, 0, 0, 0.02), box(0.82, 1.72, 0.03, 0, 0, -0.1), ...ROWS.flatMap((y) => [
      box(0.42, 0.04, 0.3, 0, y + 0.19, 0.28), box(0.38, 0.38, 0.1, 0, y, -0.165), box(0.3, 0.3, 0.04, 0, y, -0.23), box(0.03, 0.12, 0.05, 0.2, y, -0.17)])]);
    // Белая кайма экрана со стороны водителя
    const border = mergeGeometries([box(0.82, 0.05, 0.012, 0, 0.835, -0.08), box(0.82, 0.05, 0.012, 0, -0.835, -0.08), box(0.05, 1.72, 0.012, 0.385, 0, -0.08), box(0.05, 1.72, 0.012, -0.385, 0, -0.08)]);
    // Горизонтальная секция: те же части, линзы в ряд, красный слева от водителя
    const headFlat = mergeGeometries([box(1.32, 0.44, 0.26, 0, 0, 0.02), box(1.72, 0.82, 0.03, 0, 0, -0.1), ...ROWS.flatMap((x) => [
      box(0.42, 0.04, 0.3, x, 0.19, 0.28), box(0.38, 0.38, 0.1, x, 0, -0.165), box(0.3, 0.3, 0.04, x, 0, -0.23), box(0.12, 0.03, 0.05, x, 0.2, -0.17)])]);
    const borderFlat = mergeGeometries([box(1.72, 0.05, 0.012, 0, 0.385, -0.08), box(1.72, 0.05, 0.012, 0, -0.385, -0.08), box(0.05, 0.82, 0.012, 0.835, 0, -0.08), box(0.05, 0.82, 0.012, -0.835, 0, -0.08)]);
    const up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
    const sited = new Map<RealSite, Signal>();
    for (const s of list) {
      const site = realSite(s);
      if (site) { // светофор как в жизни: секции на своих опорах, типовая мачта не строится
        sited.set(site, s); const q = new THREE.Quaternion().setFromAxisAngle(up, Math.atan2(-s.d[0], -s.d[1])), rx = -s.d[1], rz = s.d[0];
        for (const h of site.heads) {
          const m = new THREE.Matrix4().compose(new THREE.Vector3(h.base[0], 0, h.base[1]), q, one), toRoad = Math.sign((s.p[0] - h.base[0]) * rx + (s.p[1] - h.base[1]) * rz) || 1;
          const front = h.flat || h.front, x = toRoad * h.reach, z = front ? 0.24 : h.reach ? 0.12 : 0.32;
          dark.push((h.flat ? headFlat : head).clone().translate(x, h.y, z).applyMatrix4(m)); white.push((h.flat ? borderFlat : border).clone().translate(x, h.y, z).applyMatrix4(m));
          for (const dy of ROWS) lensAt.push(new THREE.Matrix4().makeTranslation(h.flat ? x - dy : x, h.flat ? h.y : h.y + dy, z + 0.16).premultiply(m)); this.heads.push(s);
          if (h.arrow) { // дополнительная секция «направо» рядом с зелёным
            dark.push(box(0.42, 0.44, 0.26, x + 0.62, h.y - 0.42, z + 0.02).applyMatrix4(m), box(0.4, 0.04, 0.3, x + 0.62, h.y - 0.23, z + 0.28).applyMatrix4(m));
            arrowAt.push(new THREE.Matrix4().makeTranslation(x + 0.62, h.y - 0.42, z + 0.16).premultiply(m)); this.turning.push(s); this.turnLeft.push(false);
          }
          if (h.left) { // дополнительная секция «налево» слева от зелёного
            dark.push(box(0.42, 0.44, 0.26, x - 0.62, h.y - 0.42, z + 0.02).applyMatrix4(m), box(0.4, 0.04, 0.3, x - 0.62, h.y - 0.23, z + 0.28).applyMatrix4(m));
            arrowAt.push(new THREE.Matrix4().makeRotationZ(Math.PI).setPosition(x - 0.62, h.y - 0.42, z + 0.16).premultiply(m)); this.turning.push(s); this.turnLeft.push(true);
          }
          // секция перед консолью: два хомута
          if (front) steel.push(...[-0.3, 0.3].map((e) => box(0.07, 0.2, 0.22, x + e, h.y, 0.08).applyMatrix4(m)));
          else if (h.reach) steel.push(box(0.06, 0.22, 0.06, x, h.y + 0.76, 0).applyMatrix4(m), box(0.05, 0.05, 0.14, x, h.y + 0.6, 0.05).applyMatrix4(m)); // подвес к консоли
          else for (const y of [h.y - 0.45, h.y + 0.45]) steel.push(box(0.07, 0.05, 0.28, 0, y, 0.15).applyMatrix4(m), box(0.2, 0.09, 0.06, 0, y, 0).applyMatrix4(m)); // кронштейны с хомутами на опоре
        }
        continue;
      }
      const right: V2 = [-s.d[1], s.d[0]], h = s.w / 2 + 0.9, q = new THREE.Quaternion().setFromAxisAngle(up, Math.atan2(-s.d[0], -s.d[1]));
      // На широких односторонних проезжих частях светофор дублируется слева
      const at = (k: number): V2 => [s.p[0] + right[0] * k + s.d[0], s.p[1] + right[1] * k + s.d[1]], free = (k: number) => !onAsphalt(...at(k));
      // Столб отодвигается от дороги, пока не окажется за её краем (съезды, соседние проезжие части)
      const clear = (side: number) => { for (let e = 0; e <= 10; e++) if (free(side * (h + e))) return side * (h + e); return null; };
      const sides: number[] = [], kr = clear(1); if (kr !== null) sides.push(kr);
      if ((s.oneway && s.w > 9) || kr === null) { // дублёр слева — только если там не встречная проезжая часть того же проспекта
        const kl = clear(-1); if (kl !== null && free(kl - 2.5) && free(kl - 5)) sides.push(kl);
      }
      for (const k of sides) {
        const m = new THREE.Matrix4().compose(new THREE.Vector3(at(k)[0], 0, at(k)[1]), q, one); this.poles.push(at(k));
        // На широких дорогах — мачта с консолью и второй секцией над полосами
        const mast = s.w > 9 && k > 0, H = mast ? 6.6 : 4.1, reach = mast ? Math.min(s.w * (s.oneway ? 0.45 : 0.3), 7) + (k - h) : 0;
        steel.push(new THREE.CylinderGeometry(0.08, 0.11, H, 8).translate(0, H / 2, 0).applyMatrix4(m));
        const spots: [number, number, number][] = [[0, 3.3, 0.4]]; // x, высота, вынос вперёд от стойки
        for (const y of [2.85, 3.75]) steel.push(box(0.07, 0.05, 0.34, 0, y, 0.17).applyMatrix4(m), box(0.2, 0.09, 0.06, 0, y, 0).applyMatrix4(m)); // кронштейны с хомутами
        if (mast) { steel.push(new THREE.BoxGeometry(reach + 0.3, 0.12, 0.12).translate(-reach / 2, 6.45, 0).applyMatrix4(m)); spots.push([-reach, 5.7, 0.12]); steel.push(box(0.06, 0.2, 0.06, -reach, 6.38, 0).applyMatrix4(m), box(0.05, 0.05, 0.14, -reach, 6.3, 0.05).applyMatrix4(m)); }
        for (const [x, y, z] of spots) {
          dark.push(head.clone().translate(x, y, z).applyMatrix4(m)); white.push(border.clone().translate(x, y, z).applyMatrix4(m));
          for (const dy of ROWS) lensAt.push(new THREE.Matrix4().makeTranslation(x, y + dy, z + 0.16).premultiply(m));
          this.heads.push(s);
          if (rightSection(s)) { // дополнительная секция «направо» рядом с зелёным
            dark.push(box(0.42, 0.44, 0.26, x + 0.62, y - 0.42, z + 0.02).applyMatrix4(m), box(0.4, 0.04, 0.3, x + 0.62, y - 0.23, z + 0.28).applyMatrix4(m));
            arrowAt.push(new THREE.Matrix4().makeTranslation(x + 0.62, y - 0.42, z + 0.16).premultiply(m)); this.turning.push(s); this.turnLeft.push(false);
          }
        }
      }
    }
    // Собственные столбы с консолью: консоль направлена к ближайшей стоп-линии
    for (const p of REAL_POLES) {
      const s = p.site !== undefined ? sited.get(REAL_SITES[p.site]) : [...sited.values()].sort((a, b) => Math.hypot(a.p[0] - p.base[0], a.p[1] - p.base[1]) - Math.hypot(b.p[0] - p.base[0], b.p[1] - p.base[1]))[0]; if (!s) continue;
      const rx = -s.d[1], rz = s.d[0], side = Math.sign((s.p[0] - p.base[0]) * rx + (s.p[1] - p.base[1]) * rz) || 1;
      const m = new THREE.Matrix4().compose(new THREE.Vector3(p.base[0], 0, p.base[1]), new THREE.Quaternion().setFromAxisAngle(up, Math.atan2(-s.d[0], -s.d[1])), one);
      if (p.reach) steel.push(box(p.reach + 0.35, 0.12, 0.12, (side * p.reach) / 2, p.height - 0.15, 0).applyMatrix4(m));
      if (p.lamp) continue;
      steel.push(new THREE.CylinderGeometry(0.08, 0.12, p.height, 10).translate(0, p.height / 2, 0).applyMatrix4(m), new THREE.CylinderGeometry(0.2, 0.24, 0.25, 10).translate(0, 0.125, 0).applyMatrix4(m));
      this.poles.push(p.base);
    }
    // Пешеходные секции в жёлтом корпусе: красный человечек сверху, зелёный снизу
    const yellow: THREE.BufferGeometry[] = [], walkAt: THREE.Matrix4[] = [];
    for (const w of REAL_WALK) {
      const s = [...sited].find(([site]) => site === REAL_SITES[w.site])?.[1]; if (!s) continue;
      const m = new THREE.Matrix4().compose(new THREE.Vector3(w.base[0], 0, w.base[1]), new THREE.Quaternion().setFromAxisAngle(up, Math.atan2(w.toward[0] - w.base[0], w.toward[1] - w.base[1])), one);
      const k = w.dark ? 1.2 : 1;
      (w.dark ? dark : yellow).push(box(0.3 * k, 0.64 * k, 0.2, 0, w.y, 0.24).applyMatrix4(m), box(0.3 * k, 0.04, 0.22, 0, w.y + 0.33 * k, 0.4).applyMatrix4(m), box(0.3 * k, 0.04, 0.22, 0, w.y + 0.01, 0.4).applyMatrix4(m)); steel.push(box(0.06, 0.05, 0.2, 0, w.y, 0.1).applyMatrix4(m));
      for (const dy of [0.16, -0.16]) walkAt.push(new THREE.Matrix4().makeTranslation(0, w.y + dy * k, 0.345).premultiply(m)); this.walkOf.push(s);
    }
    const add = (g: THREE.BufferGeometry[], mat: THREE.Material) => { const mesh = new THREE.Mesh(mergeGeometries(g), mat); mesh.castShadow = true; scene.add(mesh); };
    add(dark, new THREE.MeshStandardMaterial({ color: 0x15181b, roughness: 0.55 })); add(steel, new THREE.MeshStandardMaterial({ color: 0x8d9498, roughness: 0.45, metalness: 0.5 })); add(white, new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.6 }));
    if (yellow.length) add(yellow, new THREE.MeshStandardMaterial({ color: 0xe2a800, roughness: 0.6 }));
    if (walkAt.length) { this.walk = new THREE.InstancedMesh(new THREE.CircleGeometry(0.11, 16), new THREE.MeshBasicMaterial({ toneMapped: false }), walkAt.length); walkAt.forEach((m, i) => this.walk!.setMatrixAt(i, m)); scene.add(this.walk); }
    this.lens = new THREE.InstancedMesh(new THREE.CircleGeometry(0.16, 20), new THREE.MeshBasicMaterial({ toneMapped: false }), lensAt.length);
    lensAt.forEach((m, i) => this.lens.setMatrixAt(i, m)); scene.add(this.lens);
    if (arrowAt.length) {
      const shape = new THREE.Shape([[-0.14, -0.03], [0.02, -0.03], [0.02, -0.11], [0.15, 0], [0.02, 0.11], [0.02, 0.03], [-0.14, 0.03]].map(([x, y]) => new THREE.Vector2(x, y)));
      this.arrows = new THREE.InstancedMesh(new THREE.ShapeGeometry(shape), new THREE.MeshBasicMaterial({ toneMapped: false }), arrowAt.length);
      arrowAt.forEach((m, i) => this.arrows!.setMatrixAt(i, m)); scene.add(this.arrows);
    }
    for (const o of [this.lens, this.walk, this.arrows]) if (o) o.userData.live = true; // цвета меняются на ходу: в нарезку по квадратам (src/tiles.ts) не идут
    this.update(0);
  }
  state(s: Signal): Light {
    const t = (this.time + s.g * 7.3 + (s.phase ? HALF : 0)) % CYCLE;
    return t < GREEN ? 'green' : t < GREEN + BLINK ? 'blink' : t < GREEN + BLINK + YELLOW ? 'yellow' : t > CYCLE - 2 ? 'redYellow' : 'red';
  }
  /** Сколько секунд осталось гореть зелёному (до мигания); вне зелёного — бесконечность. */
  greenLeft(s: Signal) { const t = (this.time + s.g * 7.3 + (s.phase ? HALF : 0)) % CYCLE; return t < GREEN ? GREEN - t : Infinity; }
  update(dt: number) {
    this.time += dt;
    // Пешеходам зелёный, пока машинам красный; последние секунды перед сменой не разделены — фазы условные
    this.walkOf.forEach((s, i) => { const go = this.state(s) === 'red'; this.walk!.setColorAt(i * 2, go ? OFF[0] : ON[0]); this.walk!.setColorAt(i * 2 + 1, go ? ON[2] : OFF[2]); });
    if (this.walk?.instanceColor) this.walk.instanceColor.needsUpdate = true;
    this.heads.forEach((s, i) => {
      const l = this.state(s), on = [l === 'red' || l === 'redYellow', l === 'yellow' || l === 'redYellow', l === 'green' || (l === 'blink' && this.time % 1 < 0.5)];
      on.forEach((v, j) => this.lens.setColorAt(i * 3 + j, v ? ON[j] : OFF[j]));
    });
    // Секция «налево» горит не весь зелёный: по панорамам видно только, что прямо бывает зелёный при погашенной стрелке. Здесь она включается на последние 7 с зелёного — время придумано
    this.turning.forEach((s, i) => { const l = this.state(s), late = !this.turnLeft[i] || this.greenLeft(s) < 7; this.arrows!.setColorAt(i, (l === 'green' && late) || (l === 'blink' && this.time % 1 < 0.5) ? ON[2] : OFF[2]); });
    if (this.arrows?.instanceColor) this.arrows.instanceColor.needsUpdate = true;
    if (this.lens.instanceColor) this.lens.instanceColor.needsUpdate = true;
  }
}
