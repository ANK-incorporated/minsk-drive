import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Signal, V2 } from './types';

export type Light = 'red' | 'redYellow' | 'green' | 'blink' | 'yellow';
const GREEN = 16, BLINK = 3, YELLOW = 3, CLEAR = 2, HALF = GREEN + BLINK + YELLOW + CLEAR, CYCLE = HALF * 2;
const BASE = [0xff2a1c, 0xffb300, 0x19e06a].map((c) => new THREE.Color(c)), ON = BASE.map((c) => c.clone().multiplyScalar(2.4)), OFF = BASE.map((c) => c.clone().multiplyScalar(0.06));
const ROWS = [0.42, 0, -0.42];

export class Signals {
  time = 0;
  private lens: THREE.InstancedMesh; private heads: Signal[] = [];
  /** onAsphalt сообщает, лежит ли точка на проезжей части: туда столбы не ставятся. */
  constructor(public list: Signal[], scene: THREE.Scene, onAsphalt: (x: number, z: number) => boolean = () => false) {
    const dark: THREE.BufferGeometry[] = [], steel: THREE.BufferGeometry[] = [], lensAt: THREE.Matrix4[] = [];
    // Секция: корпус, экран и козырьки над каждой линзой
    const head = mergeGeometries([new THREE.BoxGeometry(0.44, 1.32, 0.3), new THREE.BoxGeometry(0.82, 1.72, 0.03).translate(0, 0, -0.14), ...ROWS.map((y) => new THREE.BoxGeometry(0.42, 0.04, 0.3).translate(0, y + 0.19, 0.28))]);
    const up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
    for (const s of list) {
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
        const m = new THREE.Matrix4().compose(new THREE.Vector3(at(k)[0], 0, at(k)[1]), q, one);
        // На широких дорогах — мачта с консолью и второй секцией над полосами
        const mast = s.w > 9 && k > 0, H = mast ? 6.6 : 4.1, reach = mast ? Math.min(s.w * (s.oneway ? 0.45 : 0.3), 7) + (k - h) : 0;
        steel.push(new THREE.CylinderGeometry(0.08, 0.11, H, 8).translate(0, H / 2, 0).applyMatrix4(m));
        const spots: V2[] = [[0, 3.3]];
        if (mast) { steel.push(new THREE.BoxGeometry(reach + 0.3, 0.12, 0.12).translate(-reach / 2, 6.45, 0).applyMatrix4(m)); spots.push([-reach, 5.7]); }
        for (const [x, y] of spots) {
          dark.push(head.clone().translate(x, y, 0.12).applyMatrix4(m));
          for (const dy of ROWS) lensAt.push(new THREE.Matrix4().makeTranslation(x, y + dy, 0.28).premultiply(m));
          this.heads.push(s);
        }
      }
    }
    const add = (g: THREE.BufferGeometry[], mat: THREE.Material) => { const mesh = new THREE.Mesh(mergeGeometries(g), mat); mesh.castShadow = true; scene.add(mesh); };
    add(dark, new THREE.MeshStandardMaterial({ color: 0x15181b, roughness: 0.55 })); add(steel, new THREE.MeshStandardMaterial({ color: 0x8d9498, roughness: 0.45, metalness: 0.5 }));
    this.lens = new THREE.InstancedMesh(new THREE.CircleGeometry(0.16, 20), new THREE.MeshBasicMaterial({ toneMapped: false }), lensAt.length);
    lensAt.forEach((m, i) => this.lens.setMatrixAt(i, m)); scene.add(this.lens); this.update(0);
  }
  state(s: Signal): Light {
    const t = (this.time + s.g * 7.3 + (s.phase ? HALF : 0)) % CYCLE;
    return t < GREEN ? 'green' : t < GREEN + BLINK ? 'blink' : t < GREEN + BLINK + YELLOW ? 'yellow' : t > CYCLE - 2 ? 'redYellow' : 'red';
  }
  update(dt: number) {
    this.time += dt;
    this.heads.forEach((s, i) => {
      const l = this.state(s), on = [l === 'red' || l === 'redYellow', l === 'yellow' || l === 'redYellow', l === 'green' || (l === 'blink' && this.time % 1 < 0.5)];
      on.forEach((v, j) => this.lens.setColorAt(i * 3 + j, v ? ON[j] : OFF[j]));
    });
    if (this.lens.instanceColor) this.lens.instanceColor.needsUpdate = true;
  }
}
