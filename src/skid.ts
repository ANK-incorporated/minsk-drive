import * as THREE from 'three';
import { groundAt } from './terrain';

// Следы шин на асфальте: остаются при резком торможении (педаль в пол), заносе на ручнике и сносе в повороте,
// через 26 секунд исчезают. Одна сетка на все следы — кольцо из N кусочков, новый кусочек затирает самый старый.
const N = 1200, LIFE = 26, FADE = 9, HALF = 0.1, STEP = 0.3;
interface Spot { x: number; z: number; l: [number, number, number]; r: [number, number, number] | null }

export class Skids {
  private pos = new Float32Array(N * 12); private born = new Float32Array(N * 4).fill(-1e6); private power = new Float32Array(N * 4);
  private geo = new THREE.BufferGeometry(); private next = 0; private last: (Spot | null)[] = [null, null, null, null]; private now = { value: 0 };
  constructor(scene: THREE.Scene) {
    const index = new Uint16Array(N * 6); for (let q = 0; q < N; q++) index.set([q * 4, q * 4 + 2, q * 4 + 1, q * 4 + 2, q * 4 + 3, q * 4 + 1], q * 6);
    for (const [name, array, size] of [['position', this.pos, 3], ['skidBorn', this.born, 1], ['skidPower', this.power, 1]] as const) this.geo.setAttribute(name, new THREE.BufferAttribute(array, size).setUsage(THREE.DynamicDrawUsage));
    this.geo.setIndex(new THREE.BufferAttribute(index, 1));
    const mat = new THREE.MeshBasicMaterial({ color: 0x0c0c0d, transparent: true, opacity: 0.62, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    mat.onBeforeCompile = (s) => {
      s.uniforms.uSkidNow = this.now;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float skidBorn; attribute float skidPower; uniform float uSkidNow; varying float vSkid;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>\nvSkid = skidPower * (1.0 - smoothstep(${(LIFE - FADE).toFixed(1)}, ${LIFE.toFixed(1)}, uSkidNow - skidBorn));`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vSkid;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vSkid;');
    };
    const mesh = new THREE.Mesh(this.geo, mat); mesh.frustumCulled = false; mesh.userData = { level: true, live: true }; mesh.name = 'следы шин'; scene.add(mesh);
  }
  /** Колесо k в точке (x, z) оставляет след силы on (0…1); ноль — след прерван. time — секунды. */
  wheel(k: number, x: number, z: number, on: number, time: number) {
    this.now.value = time; const p = this.last[k];
    if (on <= 0.05) { this.last[k] = null; return; }
    if (!p) { this.last[k] = { x, z, l: [x, 0, z], r: null }; return; }
    const dx = x - p.x, dz = z - p.z, len = Math.hypot(dx, dz); if (len < STEP) return;
    if (len > 3) { this.last[k] = { x, z, l: [x, 0, z], r: null }; return; } // машину переставили
    const nx = (-dz / len) * HALF, nz = (dx / len) * HALF, at = (px: number, pz: number): [number, number, number] => [px, groundAt(px, pz) + 0.03, pz];
    const a = p.r ? p.l : at(p.x + nx, p.z + nz), b = p.r ?? at(p.x - nx, p.z - nz), c = at(x + nx, z + nz), d = at(x - nx, z - nz), q = this.next++ % N;
    this.pos.set([...a, ...b, ...c, ...d], q * 12); this.born.fill(time, q * 4, q * 4 + 4); this.power.fill(Math.min(1, on), q * 4, q * 4 + 4);
    for (const name of ['position', 'skidBorn', 'skidPower']) { const attr = this.geo.attributes[name] as THREE.BufferAttribute; attr.clearUpdateRanges(); attr.needsUpdate = true; }
    this.last[k] = { x, z, l: c, r: d };
  }
  tick(time: number) { this.now.value = time; }
}
