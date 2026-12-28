import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { inRing, type SegGrid } from './geom';
import { TREE_LAMP } from './nightlight';
import { granite } from './passportLook';
import { groundAt } from './terrain';
import type { Building, V2 } from './types';

// Входы в метро: открытые лестницы в подземные переходы. Модель — tools/blender/make-metro.py, образец для глаз — вход 2-3 «Октябрьской».
// Места — из OSM: railway=subway_entrance (верх лестницы) и highway=steps (куда она спускается). Числа — метры карты.
// Входы 1-1, 1-2, 2-1, 2-2 «Октябрьской» находятся внутри домов, поэтому лестниц на улице у них нет.
const SITES: { n: string; p: V2; q: V2 }[] = [
  { n: 'Площадь Победы: Киселёва, запад', p: [377.6, -328.9], q: [386.2, -335.8] }, { n: 'Площадь Победы: Киселёва, сквер', p: [390.3, -360.6], q: [397.3, -352.7] },
  { n: 'Площадь Победы: Киселёва, восток', p: [417.8, -346.6], q: [405.2, -346.5] }, { n: 'Площадь Победы: Захарова, юг', p: [452.4, -234.2], q: [460.6, -241.6] },
  { n: 'Площадь Победы: Захарова, восток', p: [485.7, -243.2], q: [478.2, -251.9] }, { n: 'Площадь Победы: Захарова, север', p: [478.2, -272], q: [474.1, -260.5] },
  { n: 'Площадь Победы: монумент, юг', p: [405.4, -250.7], q: [393.4, -264.6] }, { n: 'Площадь Победы: монумент, запад', p: [381.1, -278.9], q: [393.4, -264.6] },
  { n: 'Площадь Победы 3-1', p: [535.2, -443.6], q: [540.9, -450.6] }, { n: 'Площадь Победы 4-1', p: [554.7, -467.5], q: [547.5, -458.7] },
  { n: 'Площадь Победы 3-2', p: [561.2, -426.3], q: [565.6, -431.8] }, { n: 'Площадь Победы 4-2', p: [579.4, -448.7], q: [573.1, -441] },
  { n: 'Октябрьская 2-3', p: [-513.6, 462.2], q: [-506.9, 470.9] }, { n: 'Октябрьская 3-1', p: [-330, 391.2], q: [-322.6, 399.7] },
  { n: 'Октябрьская 4-1', p: [-378.5, 345.6], q: [-371.6, 354.5] }, { n: 'Октябрьская 4-2', p: [-336.6, 335.9], q: [-351.3, 348.6] },
];
/** Размеры модели: половина ширины внутри и снаружи парапета, длина проёма, высота парапета с камнем. */
const A = 1.85, B = 2.25, OPEN = 8.8, TOP = 0.85;
/** p — середина верхней ступени, u — куда спускается; road — с какой стороны проезжая часть. */
export interface Metro { n: string; p: V2; u: V2; road: 1 | -1 }
const at = (m: Metro, s: number, o: number): V2 => [m.p[0] + m.u[0] * s - m.u[1] * o, m.p[1] + m.u[1] * s + m.u[0] * o];
const box = (m: Metro, s0: number, s1: number, o: number) => [at(m, s0, -o), at(m, s1, -o), at(m, s1, o), at(m, s0, o)];
let places: Metro[] = [];
/** Ставит входы. Если модель шире тротуара в игре, она отодвигается вбок от асфальта. */
export function placeMetro(asphalt: (x: number, z: number) => boolean) {
  places = SITES.map(({ n, p, q }) => {
    const L = Math.hypot(q[0] - p[0], q[1] - p[1]), u: V2 = [(q[0] - p[0]) / L, (q[1] - p[1]) / L], m: Metro = { n, p, u, road: 1 };
    const wet = (o: number, side: number) => { let k = 0; for (let s = -1; s <= OPEN + 0.5; s += 0.5) for (const w of [B * 0.3, B * 0.7, B + 0.2, B + 0.7]) { const c = at(m, s, o + side * w); if (asphalt(c[0], c[1])) k++; } return k; };
    const shift = [0, ...Array.from({ length: 24 }, (_, i) => (Math.floor(i / 2) + 1) * 0.4 * (i % 2 ? 1 : -1))].map((o) => ({ o, k: wet(o, 1) + wet(o, -1) })).sort((a, b) => a.k - b.k || Math.abs(a.o) - Math.abs(b.o))[0];
    m.p = at(m, 0, shift.o); if (shift.k) console.warn(`Вход в метро задевает асфальт: ${n}, точек ${shift.k}`);
    const gap = (side: number) => { for (let w = B; w < 30; w += 0.5) { const c = at(m, 1, side * w); if (asphalt(c[0], c[1])) return w; } return 30; }; m.road = gap(1) <= gap(-1) ? 1 : -1; return m;
  });
  return places;
}
/** Проёмы в земле. */
export const metroHoles = () => places.map((m) => box(m, 0, OPEN + 0.2, A + 0.2));
/** Занято ли место входом: деревья, фонари и скамейки туда не ставятся. */
export const inMetro = (x: number, z: number, pad: number) => places.some((m) => inRing(x, z, box(m, -2.5 - pad, OPEN + 0.5 + pad, B + pad)));

let model: THREE.Group;
export async function loadMetro() { model = (await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/metro.glb`)).scene; }

/** Короб на столбе: красная «М» и слово «переход» на светлом стекле. */
function signMap() {
  const el = document.createElement('canvas'); el.width = 256; el.height = 366; const c = el.getContext('2d')!; c.fillStyle = '#f3f0e6'; c.fillRect(0, 0, 256, 366); c.fillStyle = '#c3202a';
  c.beginPath(); ([[20, 5], [215, 5], [320, 135], [445, 5], [640, 5], [632, 210], [435, 210], [432, 155], [315, 275], [212, 150], [204, 208], [5, 208]] as V2[]).forEach(([x, y]) => c.lineTo(20 + x * 0.332, 62 + y * 0.44)); c.fill();
  c.fillRect(0, 238, 256, 7); c.font = 'bold 50px Arial, "Liberation Sans", sans-serif'; c.textAlign = 'center'; c.fillText('переход', 128, 312, 228);
  const t = new THREE.CanvasTexture(el); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.flipY = false; return t;
}
/** Лестницы, парапеты и знаки. Возвращает ночной свет. */
export function buildMetro(scene: THREE.Scene, walls: SegGrid<Building>) {
  const tile = granite(), face = signMap(), std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ vertexColors: true, ...o });
  // В глубине горят лампы перехода: чем ниже, тем светлее камень, ночью заметнее
  const lit = (m: THREE.MeshStandardMaterial) => {
    m.onBeforeCompile = (s) => {
      s.uniforms.uDark = TREE_LAMP.dark; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vDeep;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvDeep = smoothstep(-1.0, -4.2, position.y);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vDeep; uniform float uDark;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb / max(vColor.r, 0.1) * vec3(1.0, 0.8, 0.55) * vDeep * (0.22 + 0.5 * uDark);');
    }; m.customProgramCacheKey = () => 'metro'; return m;
  };
  const glow = std({ color: 0xffe2b4, emissive: 0xffc98a, emissiveIntensity: 0.9 }), sign = std({ map: face, emissiveMap: face, emissive: 0xffffff, emissiveIntensity: 0.12, roughness: 0.35 });
  const look: Record<string, THREE.Material> = {
    granite: lit(std({ map: tile, color: 0x949a8f, roughness: 0.5 })), cap: lit(std({ color: 0x747a72, roughness: 0.4 })), step: lit(std({ map: tile, color: 0xa9aaa3, roughness: 0.7 })), ceiling: lit(std({ color: 0xb9b7ae, roughness: 0.9 })),
    yellow: std({ color: 0xe0a21c, roughness: 0.8 }), steel: std({ color: 0xc4c8cb, roughness: 0.28, metalness: 0.85 }), glow, sign,
  };
  const y = (c: V2) => groundAt(c[0], c[1]), mats = places.map((m) => { // модель наклоняется вместе с тротуаром
    const g = y(m.p), along = (y(at(m, OPEN, 0)) - g) / OPEN, across = (y(at(m, 2, 3)) - y(at(m, 2, -3))) / 6;
    return new THREE.Matrix4().set(-m.u[1], 0, -m.u[0], m.p[0], across, 1, -along, g - 0.03, m.u[0], 0, -m.u[1], m.p[1], 0, 0, 0, 1);
  });
  const poles = places.map((m, i) => { const v = new THREE.Vector3(m.road * (B - 0.2), TOP, 0.6).applyMatrix4(mats[i]); return new THREE.Matrix4().makeRotationY(Math.atan2(-m.u[0], -m.u[1])).setPosition(v); });
  model.updateMatrixWorld(true);
  model.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return; const name = (o.material as THREE.Material).name, top = name === 'sign' || !!o.parent?.name.startsWith('Sign') || o.name.startsWith('Sign'), list = top ? poles : mats;
    const mesh = new THREE.InstancedMesh(o.geometry, look[name], list.length); list.forEach((k, i) => mesh.setMatrixAt(i, k)); mesh.castShadow = name !== 'glow'; mesh.receiveShadow = true; mesh.userData.level = true; mesh.computeBoundingSphere(); scene.add(mesh);
  });
  for (const m of places) { // парапет и верх лестницы держат машину снаружи: нормаль [dz, −dx] смотрит наружу
    const r = box(m, -0.4, OPEN + 0.45, B); r.forEach((p, i) => { const q = r[(i + 1) % 4], n: V2 = [q[1] - p[1], p[0] - q[0]], c = at(m, OPEN / 2, 0), out = (p[0] - c[0]) * n[0] + (p[1] - c[1]) * n[1] > 0; walls.add(out ? p : q, out ? q : p, { id: 0, kind: 'metro', h: 1, min: 0, outer: r, holes: [] }, 3); });
  }
  return (k: number) => { sign.emissiveIntensity = 0.12 + k * 0.95; glow.emissiveIntensity = 0.9 + k * 0.6; };
}
