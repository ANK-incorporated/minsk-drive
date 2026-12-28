import * as THREE from 'three';
import { hash } from './geom';
import type { Plant } from './street';
import { CROWN } from './trees';
import type { V2 } from './types';

// Сквер на южной стороне площади Победы, деревья во дворах за колоннадой и уличный экран.
// Деревья сняты со снимка Esri 2023 года (выпуск 56102): место ствола и радиус кроны, 1–2 м; породы — по цвету кроны и панорамам 2026 года.
// Снимок сдвинут относительно газонов OSM на 5 м к западу и 2,2 м к северу, поправка учтена.
const TREES: [Plant['kind'], number, number, number][] = [['spruce', 394.1, -203.8, 3.3], ['spruce', 409.8, -210.9, 3.6], ['maple', 412.3, -205.9, 4.6], ['linden', 381.9, -203.8, 4.6], ['maple', 388.5, -192.2, 4.8], ['linden', 398.1, -195.2, 3], ['sapling', 415.8, -199.8, 2.2], ['linden', 439.1, -224.1, 4.2], ['spruce', 437.6, -219.0, 2.2], ['spruce', 357.6, -202.3, 3.4], ['chestnut', 370.8, -195.2, 5], ['maple', 377.4, -187.7, 4], ['linden', 354.6, -181.1, 5.5], ['spruce', 366.2, -182.1, 3.8], ['chestnut', 363.7, -167.9, 6.6], ['linden', 348.0, -198.3, 4.5], ['linden', 440.5, -181.5, 6.4], ['linden', 446.5, -175, 6.2], ['linden', 450.7, -174.0, 5.2], ['chestnut', 471.0, -181.1, 5.6], ['linden', 485.6, -179.1, 5.6], ['maple', 459.3, -169.4, 5.4], ['linden', 469.9, -169.4, 5.6], ['chestnut', 464.4, -161.4, 5.4], ['linden', 477.5, -160.8, 5.6], ['chestnut', 486.6, -168.4, 5.6], ['linden', 496.3, -167.9, 5.6], ['maple', 490.2, -158.3, 5.6], ['linden', 499.8, -158.8, 5], ['chestnut', 469.4, -153.3, 5.4], ['linden', 480.1, -151.2, 5.6], ['maple', 489.2, -150.2, 5.4], ['linden', 482.1, -145.2, 4.6], ['maple', 459.3, -157.8, 4.6], ['linden', 477.5, -185.1, 4.6], ['linden', 436.6, -148.2, 5.6], ['maple', 446.2, -148.7, 5.2], ['linden', 453.3, -150.2, 4.8], ['chestnut', 427.0, -141.6, 5.2], ['linden', 432.5, -136.6, 5.4], ['maple', 423.9, -133.0, 5], ['linden', 441.6, -140.1, 5], ['linden', 413.8, -122.4, 5.6], ['maple', 402.2, -113.8, 5.4], ['chestnut', 410.8, -112.3, 5.8], ['linden', 388.5, -102.2, 5.4], ['linden', 384.0, -117.3, 4.6], ['maple', 378.4, -128.5, 3.4], ['linden', 371.8, -131.0, 2.8], ['chestnut', 507.9, -112.3, 6.2], ['linden', 499.8, -105.2, 5], ['maple', 491.2, -101.2, 4.6]];
/** free — место не на асфальте и не в доме. Ближе 6 м к стене крона уже обычной, но высота прежняя. */
export const gardenPlants = (free: (x: number, z: number) => boolean, wall: (x: number, z: number) => number): Plant[] => TREES.filter(([, x, z]) => free(x, z)).map(([kind, x, z, r]) => {
  const h = hash(x * 1.9 + z * 5.3); return { p: [x, z], kind, scale: r / CROWN[kind] / (kind === 'sapling' ? 0.85 + h * 0.35 : 0.78 + h * 0.36), blue: false, room: wall(x, z) };
});

/** Экран на стойке в сквере. Место — пересечение взглядов с двух панорам (x+0366_z-0287 h137 и x+0395_z-0349 h146), размеры — по ним же. */
const SCREEN = { p: [400.5, -199.4] as V2, w: 9.2, h: 5, y: 5.7, to: [-0.64, -0.77] as V2 };
/** На экране — своя картинка, а не чужая реклама: закат над городом и слово «Мінск». */
function poster() {
  const el = document.createElement('canvas'); el.width = 1024; el.height = 560; const c = el.getContext('2d')!, g = c.createLinearGradient(0, 0, 0, 560);
  g.addColorStop(0, '#3a1d6e'); g.addColorStop(0.55, '#c2408c'); g.addColorStop(1, '#f7a35c'); c.fillStyle = g; c.fillRect(0, 0, 1024, 560); c.fillStyle = 'rgba(255,226,170,0.9)'; c.beginPath(); c.arc(760, 330, 74, 0, 7); c.fill();
  for (const [col, base, k] of [['#7a2a6c', 430, 1], ['#3b1648', 500, 2]] as const) for (let i = 0; i < 26; i++) { const w = 30 + hash(i * k * 3.1) * 40, h = 40 + hash(i * 7.3 + k) * 120; c.fillStyle = col; c.fillRect(i * 41 - 10, base - h, w, 600); }
  c.fillStyle = '#ffffff'; c.font = '700 150px sans-serif'; c.fillText('Мінск', 70, 220);
  const t = new THREE.CanvasTexture(el); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
export function buildScreen(scene: THREE.Scene, note: (kind: string, x: number, z: number) => void) {
  const { p, w, h, y, to } = SCREEN, g = new THREE.Group(), steel = new THREE.MeshStandardMaterial({ color: 0x74797c, roughness: 0.5, metalness: 0.4 }), pic = poster();
  const add = (geo: THREE.BufferGeometry, m: THREE.Material) => { const o = new THREE.Mesh(geo, m); o.castShadow = o.receiveShadow = true; g.add(o); };
  add(new THREE.CylinderGeometry(0.42, 0.48, y + 0.5, 20).translate(0, (y + 0.5) / 2, -0.35), steel); add(new THREE.CylinderGeometry(0.85, 0.85, 0.14, 20).translate(0, 0.07, -0.35), steel);
  add(new THREE.BoxGeometry(w + 0.3, h + 0.3, 0.6).translate(0, y + h / 2, -0.35), new THREE.MeshStandardMaterial({ color: 0x24282b, roughness: 0.6 }));
  add(new THREE.PlaneGeometry(w, h).translate(0, y + h / 2, -0.03), new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xffffff, emissiveMap: pic, emissiveIntensity: 0.8, roughness: 0.4 }));
  g.position.set(p[0], 0, p[1]); g.rotation.y = Math.atan2(to[0], to[1]); scene.add(g); note('monument', p[0], p[1]);
}
