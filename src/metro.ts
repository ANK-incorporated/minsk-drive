import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { inRing, type SegGrid } from './geom';
import { TREE_LAMP } from './nightlight';
import { granite } from './passportLook';
import { groundAt } from './terrain';
import type { Building, V2 } from './types';

// Входы в метро: открытые лестницы в подземные переходы. Модель — tools/blender/make-metro.py; под каждый вход она гнётся и растягивается.
// Площадь Победы: c — середина лестницы от открытого конца к глухому, w — ширина снаружи, снято со спутникового снимка; два входа идут дугой.
// Остальные — из OSM: railway=subway_entrance (верх лестницы) и highway=steps (куда она спускается). Числа — метры карты.
// Два выхода на островок у монумента другого вида: src/victory.ts. Входы 1-1, 1-2, 2-1, 2-2 «Октябрьской» находятся внутри домов.
// У входов «Октябрьской» и двух северо-западных за площадью c и w сняты со снимка Esri 2025 года (31.12.2026, места сверены по съёмкам 2023–2024 годов; ± 0,5 м).
// Входы 3-2 и 4-2 за площадью на всех съёмках в тени домов: место прежнее, из OSM.
// red — парапет из красно-коричневого полированного гранита, bare — столба с «М» на парапете нет (панорама x-0357_z+0375 h049, 2026 год).
const SITES: { n: string; c: V2[]; w?: number; red?: true; bare?: true }[] = [
  { n: 'Площадь Победы: Киселёва, запад', c: [[374.9, -327.9], [385.1, -336.6]], w: 7 }, { n: 'Площадь Победы: Киселёва, восток', c: [[420.4, -348.9], [416.6, -348], [413, -347.2], [409.2, -347.7], [405.7, -348.7]], w: 4.5 },
  { n: 'Площадь Победы: Захарова, юг', c: [[452.7, -235.4], [462.5, -243.6]], w: 6.4 }, { n: 'Площадь Победы: Захарова, восток', c: [[488.7, -244.9], [480.5, -254.6]], w: 4.5 },
  { n: 'Площадь Победы: Захарова, север', c: [[480.3, -275.3], [478.3, -272.4], [476.9, -269.5], [476.4, -265.7], [476.3, -262.4]], w: 4.4 }, { n: 'Площадь Победы: Киселёва, сквер', c: [[391.6, -364.5], [399, -354.2]], w: 4.5 },
  { n: 'Площадь Победы 3-1', c: [[536, -445.4], [542.4, -453.1]], w: 4.3 }, { n: 'Площадь Победы 4-1', c: [[556.5, -470.6], [549.4, -462]], w: 4.3 },
  { n: 'Площадь Победы 3-2', c: [[561.2, -426.3], [565.6, -431.8]] }, { n: 'Площадь Победы 4-2', c: [[579.4, -448.7], [573.1, -441]] },
  { n: 'Октябрьская 2-3', c: [[-515.9, 455.2], [-507.6, 465.3]], w: 6.1 }, { n: 'Октябрьская 3-1', c: [[-333, 390.9], [-327.2, 397.4]], w: 6.1 },
  { n: 'Октябрьская 4-1', c: [[-382.3, 342.4], [-374, 352.2]], w: 5.9 }, { n: 'Октябрьская 4-2', c: [[-340.7, 335.5], [-351.9, 344.4]], w: 6.2, red: true, bare: true },
];
/** Размеры модели: половина ширины снаружи парапета и сам парапет, где он начинается и кончается по длине, высота с камнем. */
const B = 2.25, WALL = 0.5, HEAD = -0.95, TAIL = 9.24, TOP = 0.85;
/** road — с какой стороны проезжая часть; h — половина ширины снаружи, L — длина парапета. */
export interface Metro { n: string; c: V2[]; h: number; L: number; road: 1 | -1; red?: true; bare?: true }
/** Точка на s метров от открытого конца и o метров вбок. За концами линия продолжается прямо. */
function along(m: Metro, s: number, o: number): { p: V2; u: V2 } {
  let i = 1, d = 0; for (; ; i++) { const l = Math.hypot(m.c[i][0] - m.c[i - 1][0], m.c[i][1] - m.c[i - 1][1]); if (s <= d + l || i === m.c.length - 1) { const a = m.c[i - 1], b = m.c[i], u: V2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], t = s - d; return { p: [a[0] + u[0] * t - u[1] * o, a[1] + u[1] * t + u[0] * o], u }; } d += l; }
}
const at = (m: Metro, s: number, o: number) => along(m, s, o).p;
/** Контур вдоль лестницы от s0 до s1, полуширина o. */
const ring = (m: Metro, s0: number, s1: number, o: number) => { const n = m.c.length > 2 ? 12 : 1, side = (k: number) => Array.from({ length: n + 1 }, (_, i) => at(m, s0 + ((s1 - s0) * i) / n, k * o)); return [...side(-1), ...side(1).reverse()]; };
let places: Metro[] = [];
/** Ставит входы. Если модель задевает асфальт, она отодвигается вбок. */
export function placeMetro(asphalt: (x: number, z: number) => boolean) {
  places = SITES.map(({ n, c, w, red, bare }) => {
    const v = (p: V2) => new THREE.Vector3(p[0], 0, p[1]), curve = new THREE.CatmullRomCurve3(c.map(v)), smooth: V2[] = c.length > 2 ? curve.getSpacedPoints(24).map((p) => [p.x, p.z]) : c, m: Metro = { n, c: smooth, h: (w ?? 2 * B) / 2, L: 0, road: 1, red, bare };
    if (!w) { const l = Math.hypot(c[1][0] - c[0][0], c[1][1] - c[0][1]), u: V2 = [(c[1][0] - c[0][0]) / l, (c[1][1] - c[0][1]) / l]; m.c = [HEAD, TAIL].map((t): V2 => [c[0][0] + u[0] * t, c[0][1] + u[1] * t]); }
    m.L = m.c.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - m.c[i - 1][0], p[1] - m.c[i - 1][1]) : 0), 0);
    const wet = (o: number) => { let k = 0; for (let s = 0; s <= m.L; s += 0.5) for (const e of [m.h * 0.3, m.h * 0.7, m.h + 0.2, m.h + 0.7]) for (const q of [-1, 1]) { const p = at(m, s, o + q * e); if (asphalt(p[0], p[1])) k++; } return k; };
    const shift = [0, ...Array.from({ length: 24 }, (_, i) => (Math.floor(i / 2) + 1) * 0.4 * (i % 2 ? 1 : -1))].map((o) => ({ o, k: wet(o) })).sort((a, b) => a.k - b.k || Math.abs(a.o) - Math.abs(b.o))[0], { u } = along(m, m.L / 2, 0);
    m.c = m.c.map((p) => [p[0] - u[1] * shift.o, p[1] + u[0] * shift.o]); if (shift.k) console.warn(`Вход в метро задевает асфальт: ${n}, точек ${shift.k}`);
    const gap = (side: number) => { for (let e = m.h; e < 30; e += 0.5) { const p = at(m, 2, side * e); if (asphalt(p[0], p[1])) return e; } return 30; }; m.road = gap(1) <= gap(-1) ? 1 : -1; return m;
  });
  return places;
}
/** Проёмы в земле. */
export const metroHoles = () => places.map((m) => ring(m, 0.9, m.L - 0.2, m.h - 0.2));
/** Занято ли место входом: деревья, фонари и скамейки туда не ставятся. */
export const inMetro = (x: number, z: number, pad: number) => places.some((m) => inRing(x, z, ring(m, -1.5 - pad, m.L + pad, m.h + pad)));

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
  const lit = (m: THREE.MeshStandardMaterial) => { // высота в самой модели лежит в атрибуте deep: сетка уже поднята на рельеф
    m.onBeforeCompile = (s) => {
      s.uniforms.uDark = TREE_LAMP.dark; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float deep; varying float vDeep;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvDeep = smoothstep(-1.0, -4.2, deep);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vDeep; uniform float uDark;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb / max(vColor.r, 0.1) * vec3(1.0, 0.8, 0.55) * vDeep * (0.22 + 0.5 * uDark);');
    }; m.customProgramCacheKey = () => 'metro'; return m;
  };
  const glow = std({ color: 0xffe2b4, emissive: 0xffc98a, emissiveIntensity: 0.9 }), sign = std({ map: face, emissiveMap: face, emissive: 0xffffff, emissiveIntensity: 0.12, roughness: 0.35 });
  const look: Record<string, THREE.Material> = {
    granite: lit(std({ map: tile, color: 0x757b77, roughness: 0.42 })), cap: lit(std({ color: 0x9a9f9b, roughness: 0.3 })), step: lit(std({ map: tile, color: 0xa9aaa3, roughness: 0.7 })), ceiling: lit(std({ color: 0xb9b7ae, roughness: 0.9 })),
    yellow: std({ color: 0xe0a21c, roughness: 0.8 }), steel: std({ color: 0xc4c8cb, roughness: 0.28, metalness: 0.85 }), glow, sign,
  };
  // Столб с коробом стоит на парапете со стороны дороги
  const poles = places.filter((m) => !m.bare).map((m) => { const { p, u } = along(m, 1.6, m.road * (m.h - 0.2)); return new THREE.Matrix4().makeRotationY(Math.atan2(-u[0], -u[1])).setPosition(p[0], groundAt(p[0], p[1]) + TOP - 0.03, p[1]); });
  model.updateMatrixWorld(true); const bent = new Map<string, THREE.BufferGeometry[]>();
  model.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return; const name = (o.material as THREE.Material).name;
    if (name === 'sign' || o.parent?.name.startsWith('Sign') || o.name.startsWith('Sign')) { const mesh = new THREE.InstancedMesh(o.geometry, look[name], poles.length); poles.forEach((k, i) => mesh.setMatrixAt(i, k)); mesh.castShadow = mesh.receiveShadow = true; mesh.userData.level = true; mesh.computeBoundingSphere(); scene.add(mesh); return; }
    // Сетка каждого входа своя: вдоль растянута по длине, поперёк раздвинута до своей ширины, парапет прежней толщины
    for (const m of places) {
      const g = o.geometry.clone(), p = g.attributes.position, n = g.attributes.normal, deep = new Float32Array(p.count), k = m.L / (TAIL - HEAD), q = B - WALL;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), t = -p.getZ(i), s = t > TAIL ? m.L + t - TAIL : (t - HEAD) * k, w = Math.abs(x), e = Math.sign(x) * (w <= q ? (w * (m.h - WALL)) / q : m.h - B + w), { p: c, u } = along(m, s, e), nx = n.getX(i), nz = n.getZ(i);
        const h = at(m, Math.min(s, m.L), e); deep[i] = y; p.setXYZ(i, c[0], y + groundAt(h[0], h[1]) - 0.03, c[1]); n.setXYZ(i, -u[1] * nx - u[0] * nz, n.getY(i), u[0] * nx - u[1] * nz);
      }
      if (m.red && (name === 'granite' || name === 'cap')) { const col = g.attributes.color, to = new THREE.Color(name === 'cap' ? 0x8a5344 : 0x6e4034), k = (look[name] as THREE.MeshStandardMaterial).color; for (let i = 0; i < col.count; i++) col.setXYZ(i, (col.getX(i) * to.r) / k.r, (col.getY(i) * to.g) / k.g, (col.getZ(i) * to.b) / k.b); }
      g.setAttribute('deep', new THREE.BufferAttribute(deep, 1)); bent.set(name, [...(bent.get(name) ?? []), g]);
    }
  });
  for (const [name, list] of bent) { const o = new THREE.Mesh(mergeGeometries(list), look[name]); o.castShadow = name !== 'glow'; o.receiveShadow = true; o.userData.level = true; scene.add(o); }
  for (const m of places) { // парапет и верх лестницы держат машину снаружи: нормаль [dz, −dx] смотрит наружу
    const r = ring(m, 0, m.L, m.h), area = r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0); r.forEach((p, i) => { const q = r[(i + 1) % r.length]; walls.add(area > 0 ? p : q, area > 0 ? q : p, { id: 0, kind: 'metro', h: 1, min: 0, outer: r, holes: [] }, 3); });
  }
  return (k: number) => { sign.emissiveIntensity = 0.12 + k * 0.95; glow.emissiveIntensity = 0.9 + k * 0.6; };
}
