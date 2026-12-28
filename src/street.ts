import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { hash } from './geom';
import * as tex from './textures';
import type { CityMap, V2 } from './types';

/** Уличные объекты по фотографиям проспекта: фонари, деревья, приствольные клумбы, скамейки, остановки. */

// Подробные деревья стоят в квартале вокруг дома 27; дальше — облегчённые
const CENTRE: V2 = [-245, 250], RADIUS = 175;
export const inQuarter = (p: V2) => Math.hypot(p[0] - CENTRE[0], p[1] - CENTRE[1]) < RADIUS;
export type TreeKind = 'linden' | 'sapling' | 'spruce';
export interface Plant { p: V2; kind: TreeKind; /** угол улицы: дерево стоит в клумбе, вытянутой вдоль неё */ bed?: number; /** множитель размера */ scale?: number }

type G = THREE.BufferGeometry;
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), UP = v3(0, 1, 0);
const plain = (g: G) => { const o = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(o.attributes)) if (!['position', 'normal', 'uv'].includes(k)) o.deleteAttribute(k); return o; };
const join = (list: G[]) => mergeGeometries(list.map(plain));
const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const tube = (pts: THREE.Vector3[], r: number, seg = 8, sides = 5) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), seg, r, sides);
const lathe = (pts: V2[], seg = 10) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
function canvas(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, repeat = false) {
  const el = document.createElement('canvas'); el.width = w; el.height = h; draw(el.getContext('2d')!);
  const t = new THREE.CanvasTexture(el); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

// ---------- Фонари ----------
/** Старый фонарь проспекта: чугунная тумба, стройная опора и четыре рожка с колоколами. */
function oldLamp() {
  const post: G[] = [box(0.86, 0.22, 0.86, 0, 0.11, 0), box(0.74, 0.16, 0.74, 0, 0.3, 0)], bulb: G[] = [];
  post.push(new THREE.CylinderGeometry(0.36, 0.47, 1.35, 4).rotateY(Math.PI / 4).translate(0, 1.05, 0), box(0.62, 0.12, 0.62, 0, 1.78, 0));
  for (let i = 0; i < 4; i++) post.push(box(0.34, 0.85, 0.05, 0, 1.02, 0.31).rotateX(-0.06).rotateY((i * Math.PI) / 2)); // филёнки тумбы
  post.push(lathe([[0.27, 1.84], [0.3, 1.95], [0.2, 2.08], [0.17, 2.3], [0.22, 2.42], [0.15, 2.55], [0.125, 4], [0.095, 9.7], [0.15, 9.78], [0.16, 9.95], [0.1, 10.05], [0.09, 10.5], [0.17, 10.62], [0.13, 10.78], [0.05, 10.95], [0.07, 11.05], [0.001, 11.2]], 10));
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4, put = (g: G) => g.rotateY(a);
    post.push(put(tube([v3(0.08, 10.1, 0), v3(0.32, 10.55, 0), v3(0.72, 10.78, 0), v3(1.08, 10.6, 0), v3(1.14, 10.28, 0)], 0.035)), put(tube([v3(0.1, 10.55, 0), v3(0.36, 10.32, 0), v3(0.55, 10.5, 0), v3(0.42, 10.62, 0)], 0.022, 5, 4)));
    post.push(put(lathe([[0.04, 10.3], [0.07, 10.24], [0.16, 10.17], [0.25, 10.02], [0.27, 9.95], [0.24, 9.95]], 10).translate(1.14, 0, 0)));
    bulb.push(put(new THREE.SphereGeometry(0.215, 9, 4, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).translate(1.14, 9.96, 0)));
  }
  return { post: join(post), bulb: join(bulb) };
}
/** Обычный уличный фонарь: опора плавно загнута к дороге, ниже — шар над тротуаром. Местная ось z смотрит на дорогу. */
function newLamp() {
  const post = [new THREE.CylinderGeometry(0.12, 0.15, 1.1, 10).translate(0, 0.55, 0), tube([v3(0, 1, 0), v3(0, 4, 0), v3(0, 7.2, 0), v3(0, 8.4, 0.35), v3(0, 9.1, 1.25), v3(0, 9.35, 2.1)], 0.075, 14, 7),
    new THREE.SphereGeometry(0.2, 12, 8).scale(0.85, 0.42, 2.1).translate(0, 9.38, 2.4), tube([v3(0, 3.7, 0), v3(0, 4.35, -0.12), v3(0, 4.55, -0.55), v3(0, 4.4, -0.85)], 0.035, 12), new THREE.CylinderGeometry(0.06, 0.15, 0.16, 10).translate(0, 4.33, -0.85)];
  return { post: join(post), bulb: join([new THREE.SphereGeometry(0.17, 10, 6).scale(0.8, 0.2, 2).translate(0, 9.3, 2.4), new THREE.SphereGeometry(0.17, 12, 9).translate(0, 4.12, -0.85)]) };
}
export const lampKinds = () => ({ old: oldLamp(), new: newLamp() });
export const lampPaint = () => new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, color: 0xc4c9ca, roughness: 0.5, metalness: 0.15 });

// ---------- Скамейки, урны, остановки ----------
export class StreetKit {
  private lists: Record<'wood' | 'iron' | 'steel' | 'glass' | 'roof' | 'poster' | 'stone', G[]> = { wood: [], iron: [], steel: [], glass: [], roof: [], poster: [], stone: [] };
  private put(k: keyof StreetKit['lists'], g: G, m: THREE.Matrix4) { this.lists[k].push(plain(g).applyMatrix4(m)); }
  /** Парковая скамья: рейки по изгибу сиденья и спинки, литые боковины. Лицом к −z. */
  bench(m: THREE.Matrix4) {
    const side: V2[] = [[-0.3, 0.43], [-0.2, 0.46], [-0.09, 0.45], [0.02, 0.435], [0.13, 0.44]], back: V2[] = [[0.22, 0.56], [0.255, 0.68], [0.29, 0.8], [0.325, 0.91]];
    for (const [z, y] of side) this.put('wood', box(1.9, 0.035, 0.09, 0, y, z), m);
    for (const [z, y] of back) this.put('wood', new THREE.BoxGeometry(1.9, 0.09, 0.032).rotateX(0.29).translate(0, y, z), m);
    for (const x of [-0.8, 0.8]) for (const pts of [[[-0.3, 0], [-0.26, 0.22], [-0.3, 0.41], [0, 0.41], [0.17, 0.45], [0.27, 0.75], [0.35, 0.96]], [[0.34, 0], [0.24, 0.2], [0.14, 0.42]], [[-0.28, 0.41], [-0.3, 0.6], [-0.18, 0.66], [0.22, 0.64]]] as V2[][]) this.put('iron', tube(pts.map(([z, y]) => v3(x, y, z)), 0.022, 7, 4), m);
  }
  /** Гранитная урна с металлической вставкой. */
  bin(m: THREE.Matrix4) { this.put('stone', lathe([[0.001, 0], [0.24, 0], [0.24, 0.06], [0.2, 0.12], [0.27, 0.62], [0.27, 0.7], [0.2, 0.7], [0.19, 0.5]], 9), m); this.put('iron', lathe([[0.205, 0.72], [0.19, 0.72], [0.18, 0.35], [0.001, 0.35]], 9), m); }
  /** Павильон: дугообразный навес из тонированного поликарбоната, стеклянная стенка, рекламный короб. Ось z — к дороге. */
  shelter(m: THREE.Matrix4) {
    const arc = (r: number) => Array.from({ length: 9 }, (_, i): V2 => { const a = (i / 8 - 0.5) * 1.5; return [Math.sin(a) * r, 2.42 + (Math.cos(a) - Math.cos(0.75)) * r]; }), outer = arc(1.32);
    for (let i = 1; i < outer.length; i++) { const [a, b] = [outer[i - 1], outer[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]); this.put('roof', new THREE.BoxGeometry(4.7, 0.025, l + 0.01).rotateX(-Math.atan2(b[1] - a[1], b[0] - a[0])).translate(0, (a[1] + b[1]) / 2 + 0.04, (a[0] + b[0]) / 2 + 0.05), m); }
    for (const x of [-2.2, -0.73, 0.73, 2.2]) {
      this.put('steel', tube(outer.map(([z, y]) => v3(x, y, z + 0.05)), 0.03, 16, 5), m);
      this.put('steel', box(0.07, 2.45, 0.07, x, 1.22, -0.72), m); if (Math.abs(x) > 2) this.put('steel', box(0.07, 2.45, 0.07, x, 1.22, 0.78), m);
    }
    for (const [y, z] of [[2.42, -0.72], [2.42, 0.78], [0.42, -0.72], [1.35, -0.72]]) this.put('steel', box(4.45, 0.05, 0.05, 0, y, z), m);
    for (const x of [-1.46, 0, 1.46]) this.put('glass', box(1.4, 1.95, 0.012, x, 1.4, -0.72), m);
    this.put('glass', box(0.012, 1.95, 1.4, 2.2, 1.4, 0.03), m);
    this.put('steel', box(0.16, 1.95, 1.3, -2.2, 1.35, 0.03), m); for (const s of [-1, 1]) this.put('poster', new THREE.PlaneGeometry(1.12, 1.72).rotateY((s * Math.PI) / 2).translate(-2.2 + s * 0.085, 1.37, 0.03), m);
    this.put('poster', new THREE.PlaneGeometry(0.62, 0.9).translate(1.46, 1.5, -0.7), m);
    for (const z of [-0.5, -0.38, -0.26]) this.put('wood', box(2.7, 0.04, 0.1, 0.2, 0.47, z), m);
    for (const x of [-0.9, 0.2, 1.3]) { this.put('steel', box(0.05, 0.46, 0.05, x, 0.23, -0.38), m); this.put('steel', box(0.05, 0.04, 0.36, x, 0.44, -0.38), m); }
  }
  flush(scene: THREE.Scene) {
    const poster = canvas(256, 384, (c) => {
      const g = c.createLinearGradient(0, 0, 0, 384); g.addColorStop(0, '#1d4f7c'); g.addColorStop(1, '#d9b36a'); c.fillStyle = g; c.fillRect(0, 0, 256, 384);
      c.fillStyle = '#12304d'; for (let i = 0; i < 14; i++) c.fillRect(i * 19, 250 - hash(i + 2) * 90, 17, 200); c.fillStyle = '#ffd98a'; for (let i = 0; i < 60; i++) if (hash(i) > 0.4) c.fillRect(4 + (i % 14) * 19, 262 + Math.floor(i / 14) * 24, 5, 8);
      c.fillStyle = '#fff'; c.font = '700 44px Georgia, serif'; c.textAlign = 'center'; c.fillText('МІНСК', 128, 74); c.font = '20px sans-serif'; c.fillText('горад для людзей', 128, 106);
    });
    const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o), mats: Record<keyof StreetKit['lists'], THREE.Material> = {
      wood: std({ map: canvas(128, 128, (c) => { c.fillStyle = '#9a6a42'; c.fillRect(0, 0, 128, 128); for (let i = 0; i < 90; i++) { c.fillStyle = `rgba(${hash(i) < 0.5 ? '50,28,12' : '190,140,95'},${0.1 + hash(i + 7) * 0.2})`; c.fillRect(0, hash(i * 3.3) * 128, 128, 1 + hash(i) * 2); } }), roughness: 0.65 }),
      iron: std({ color: 0x1f2426, roughness: 0.5, metalness: 0.6 }), steel: std({ color: 0x8b9295, roughness: 0.4, metalness: 0.65 }), stone: std({ color: 0x8c8580, roughness: 0.8 }),
      glass: std({ color: 0xbfd6dc, transparent: true, opacity: 0.22, roughness: 0.04, metalness: 0.3, envMapIntensity: 2, depthWrite: false }), roof: std({ color: 0x4a3a30, transparent: true, opacity: 0.72, roughness: 0.2, side: THREE.DoubleSide }),
      poster: std({ map: poster, roughness: 0.25, emissive: 0xffffff, emissiveMap: poster, emissiveIntensity: 0.25 }),
    };
    for (const k of Object.keys(this.lists) as (keyof StreetKit['lists'])[]) if (this.lists[k].length) { const o = new THREE.Mesh(mergeGeometries(this.lists[k]), mats[k]); o.castShadow = k !== 'glass'; o.receiveShadow = true; scene.add(o); }
  }
}

// ---------- Деревья ----------
class Shape3 {
  p: number[] = []; n: number[] = []; u: number[] = []; c: number[] = [];
  /** Сужающийся сук от a к b. */
  limb(a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, sides: number) {
    const d = b.clone().sub(a).normalize(), x = v3(1, 0, 0).cross(d); if (x.lengthSq() < 0.01) x.set(0, 0, 1).cross(d); x.normalize(); const y = d.clone().cross(x), len = a.distanceTo(b);
    for (let i = 0; i < sides; i++) {
      const at = (k: number, end: boolean) => { const t = (k / sides) * Math.PI * 2, n = x.clone().multiplyScalar(Math.cos(t)).addScaledVector(y, Math.sin(t)); return { q: (end ? b : a).clone().addScaledVector(n, end ? r1 : r0), n, u: [(k / sides) * 2, end ? len : 0] }; };
      const [A, B, C, D] = [at(i, false), at(i + 1, false), at(i + 1, true), at(i, true)];
      for (const w of [A, B, C, A, C, D]) { this.p.push(w.q.x, w.q.y, w.q.z); this.n.push(w.n.x, w.n.y, w.n.z); this.u.push(...w.u); this.c.push(1, 1, 1); }
    }
  }
  /** Карточка с листвой: углы P, нормаль от центра кроны, затенение shade(точка). */
  card(P: THREE.Vector3[], centre: THREE.Vector3, shade: (q: THREE.Vector3) => number) {
    const uv = [[0, 0], [1, 0], [1, 1], [0, 1]];
    for (const i of [0, 1, 2, 0, 2, 3]) { const q = P[i], n = q.clone().sub(centre).normalize(), s = shade(q); this.p.push(q.x, q.y, q.z); this.n.push(n.x, n.y, n.z); this.u.push(...uv[i]); this.c.push(s, s, s); }
  }
  geometry() { const g = new THREE.BufferGeometry(); for (const [k, a, s] of [['position', this.p, 3], ['normal', this.n, 3], ['uv', this.u, 2], ['color', this.c, 3]] as const) g.setAttribute(k, new THREE.Float32BufferAttribute(a, s)); return g; }
}
/** Лиственное дерево: ствол, три порядка ветвей, листва на концах. */
function broadleaf(seed: number, trunk: number, r: number, first: number, forks: number[], cards: number, size: number) {
  const wood = new Shape3(), leaf = new Shape3(), tips: THREE.Vector3[] = []; let id = seed * 100; const rnd = () => hash((id += 1.37));
  const grow = (a: THREE.Vector3, dir: THREE.Vector3, len: number, r0: number, depth: number) => {
    const bend = dir.clone().add(v3(rnd() - 0.5, rnd() * 0.35, rnd() - 0.5).multiplyScalar(0.35)).normalize(), mid = a.clone().addScaledVector(dir, len * 0.5), end = mid.clone().addScaledVector(bend, len * 0.5), sides = depth ? 5 : 9;
    wood.limb(a, mid, r0, r0 * 0.8, sides); wood.limb(mid, end, r0 * 0.8, r0 * 0.55, sides); if (depth >= 2) tips.push(mid); if (depth >= forks.length) { tips.push(end); return; }
    const n = forks[depth], turn = rnd() * 6.28;
    for (let i = 0; i < n; i++) {
      const t = turn + (i / n) * 6.28 + rnd() * 0.6, tilt = (depth ? 0.75 : 0.5) + rnd() * 0.45, x = v3(1, 0.01, 0).cross(bend).normalize(), y = bend.clone().cross(x), d = bend.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(x, Math.sin(tilt) * Math.cos(t)).addScaledVector(y, Math.sin(tilt) * Math.sin(t)).normalize();
      grow(depth ? end : a.clone().lerp(end, 0.72 + 0.28 * (i / n)), d, (depth ? len * 0.68 : first) * (0.8 + rnd() * 0.4), r0 * 0.5, depth + 1);
    }
    if (!depth) grow(end, bend, first * 0.95, r0 * 0.55, 1); // верхушка продолжает ствол
  };
  grow(v3(0, -0.3, 0), v3(0, 1, 0), trunk + 0.3, r, 0);
  const box3 = new THREE.Box3().setFromPoints(tips), c = box3.getCenter(v3(0, 0, 0)), half = box3.getSize(v3(0, 0, 0)).multiplyScalar(0.5).addScalar(size * 0.6);
  const shade = (q: THREE.Vector3) => { const d = Math.min(1, Math.hypot((q.x - c.x) / half.x, (q.y - c.y) / half.y, (q.z - c.z) / half.z)); return (0.36 + 0.64 * d * d) * (0.78 + 0.22 * Math.min(1, Math.max(0, (q.y - c.y) / half.y + 0.6))); };
  for (const t of tips) for (let k = 0; k < cards; k++) {
    const o = t.clone().add(v3(rnd() - 0.5, rnd() - 0.45, rnd() - 0.5).multiplyScalar(size * 1.5)), n = v3(rnd() - 0.5, rnd() * 0.9, rnd() - 0.5).normalize(), x = UP.clone().cross(n).normalize(), y = n.clone().cross(x), s = size * (0.7 + rnd() * 0.6), w = rnd() * 6.28;
    const ax = x.clone().multiplyScalar(Math.cos(w)).addScaledVector(y, Math.sin(w)), ay = y.multiplyScalar(Math.cos(w)).addScaledVector(x, -Math.sin(w));
    leaf.card([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => o.clone().addScaledVector(ax, i * s * 0.6).addScaledVector(ay, j * s * 0.6)), c, shade);
  }
  return { wood: wood.geometry(), leaf: leaf.geometry() };
}
/** Ель: мутовки поникающих лап, кверху короче. */
function spruce(seed: number, H: number) {
  const wood = new Shape3(), leaf = new Shape3(), rnd = (n: number) => hash(seed * 31 + n), T = 19; wood.limb(v3(0, -0.4, 0), v3(0, H * 0.96, 0), 0.2, 0.02, 8);
  for (let i = 0; i < T; i++) {
    const t = i / (T - 1), y = 0.9 + (H - 1.1) * Math.pow(t, 0.92), R = 2.75 * Math.pow(1 - t, 0.85) + 0.2, n = Math.round(9 - t * 4);
    for (let k = 0; k < n; k++) {
      const a = ((k + rnd(i * 9) + rnd(i * 17 + k) * 0.5) / n) * 6.283, r = R * (0.8 + rnd(i * 13 + k * 3) * 0.35), d = v3(Math.cos(a), 0, Math.sin(a)), s = v3(-d.z, 0, d.x), droop = r * (0.42 - t * 0.5), w = r * 0.36 + 0.12, o = v3(0, y, 0), e = o.clone().addScaledVector(d, r).add(v3(0, -droop, 0)), roll = (rnd(i + k * 7) - 0.5) * 0.7;
      const side = s.clone().multiplyScalar(w).add(v3(0, w * roll, 0)), shade = (q: THREE.Vector3) => 0.35 + 0.65 * Math.min(1, Math.hypot(q.x, q.z) / (R + 0.01));
      leaf.card([o.clone().sub(side), o.clone().add(side), e.clone().add(side), e.clone().sub(side)], v3(0, y - R * 0.7, 0), shade);
      const low = v3(0, -w * 0.75, 0); leaf.card([o.clone().add(low), o.clone().sub(low.clone().multiplyScalar(0.3)), e.clone().sub(low.clone().multiplyScalar(0.3)), e.clone().add(low)], v3(0, y - R * 0.7, 0), shade); // ребром — чтобы лапа не исчезала сбоку
    }
  }
  return { wood: wood.geometry(), leaf: leaf.geometry() };
}
const foliage = () => canvas(512, 512, (c) => {
  c.strokeStyle = '#5a4a38'; c.lineWidth = 4; for (let i = 0; i < 7; i++) { const a = (i / 7) * 6.28; c.beginPath(); c.moveTo(256, 256); c.quadraticCurveTo(256 + Math.cos(a) * 110, 256 + Math.sin(a) * 110, 256 + Math.cos(a + 0.3) * 205, 256 + Math.sin(a + 0.3) * 205); c.stroke(); }
  for (let i = 0; i < 190; i++) {
    const a = hash(i) * 6.283, r = Math.sqrt(hash(i + 400)) * 218, s = 15 + hash(i + 90) * 13, l = 52 + 44 * (i / 190) * (0.7 + 0.3 * hash(i + 5));
    c.save(); c.translate(256 + Math.cos(a) * r, 256 + Math.sin(a) * r); c.rotate(hash(i + 33) * 6.283); c.fillStyle = `hsl(${72 + hash(i + 8) * 26},${38 + hash(i + 2) * 24}%,${l}%)`;
    c.beginPath(); c.moveTo(0, -s); c.bezierCurveTo(s, -s * 0.5, s * 0.75, s * 0.7, 0, s); c.bezierCurveTo(-s * 0.75, s * 0.7, -s, -s * 0.5, 0, -s); c.fill(); c.strokeStyle = '#0002'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(0, -s); c.lineTo(0, s); c.stroke(); c.restore();
  }
});
const needles = () => canvas(256, 512, (c) => { // ось лапы — снизу вверх
  const twig = (x: number, y: number, a: number, len: number, w: number) => {
    c.strokeStyle = '#6a5a48'; c.lineWidth = w; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.sin(a) * len, y - Math.cos(a) * len); c.stroke();
    for (let t = 0; t < len; t += 4.2) for (const s of [-1, 1]) { const px = x + Math.sin(a) * t, py = y - Math.cos(a) * t, b = a + s * (0.75 + hash(t + x) * 0.4), n = 13 + hash(t * 3 + y) * 9; c.strokeStyle = `hsl(${88 + hash(t + y) * 36},${16 + hash(t) * 16}%,${46 + hash(t * 7 + x) * 46}%)`; c.lineWidth = 1.7; c.beginPath(); c.moveTo(px, py); c.lineTo(px + Math.sin(b) * n, py - Math.cos(b) * n); c.stroke(); }
  };
  for (let i = 0; i < 22; i++) { const k = hash(i * 2.3), y = 505 - i * 22 + k * 12, l = Math.min(118, 46 + i * 10, (23 - i) * 11 + 14) * (0.65 + k * 0.45); twig(128, y, (i % 2 ? 1 : -1) * (0.7 + hash(i) * 0.5), l, 2.5); }
  twig(128, 511, 0, 495, 6);
});
const bark = () => canvas(128, 256, (c) => { c.fillStyle = '#7a6e62'; c.fillRect(0, 0, 128, 256); for (let i = 0; i < 260; i++) { c.fillStyle = hash(i) < 0.6 ? '#2a221c66' : '#b5a89855'; c.fillRect(hash(i * 1.7) * 128, hash(i * 2.9) * 256, 2 + hash(i) * 3, 14 + hash(i * 5) * 40); } }, true);

/** Листва двусторонняя, но нормали заданы вручную: переворачивать их на изнанке нельзя. */
function leafMaterial(map: THREE.Texture, alphaTest: number) {
  const m = new THREE.MeshStandardMaterial({ map, alphaTest, side: THREE.DoubleSide, roughness: 0.85, vertexColors: true });
  m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0')); };
  return m;
}

/** Саженцы в клумбах вдоль проспекта, как на фото: между фонарями, в полутора метрах от бордюра. */
export function avenuePlants(map: CityMap, lamps: V2[], free: (x: number, z: number) => boolean): Plant[] {
  const out: Plant[] = [];
  for (const r of map.roads) {
    if (r.cls < 4 || r.round || !/Независимости|Незалежнасці/.test(r.name)) continue;
    for (let i = 1; i < r.pts.length; i++) {
      const [a, b] = [r.pts[i - 1], r.pts[i]], len = Math.hypot(b[0] - a[0], b[1] - a[1]), d: V2 = [(b[0] - a[0]) / len, (b[1] - a[1]) / len], o = r.width / 2 + 1.75;
      for (let s = 2; s < len; s += 2) {
        const p: V2 = [a[0] + d[0] * s - d[1] * o, a[1] + d[1] * s + d[0] * o], away = (l: V2, k: number) => Math.hypot(l[0] - p[0], l[1] - p[1]) > k;
        if (!inQuarter(p) || !free(p[0], p[1]) || !lamps.every((l) => away(l, 4)) || !out.every((q) => away(q.p, 8.4)) || !map.stops.every((q) => away(q.p, 11))) continue;
        if (map.crossings.some((c) => Math.abs((p[0] - c.p[0]) * c.d[0] + (p[1] - c.p[1]) * c.d[1]) < 6 && !away(c.p, 24)) || map.signals.some((q) => !away(q.p, 13))) continue;
        out.push({ p, kind: 'sapling', bed: Math.atan2(-d[1], d[0]) });
      }
    }
  }
  return out;
}

/** Липа из Blender (tools/blender/make-linden.py). Пока включается ключом ?trees=new. */
let linden: { wood: THREE.Mesh; leaf: THREE.Mesh } | undefined;
export async function loadTrees() {
  if (new URLSearchParams(location.search).get('trees') !== 'new') return;
  const g = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/trees/linden.glb`), wood = g.scene.getObjectByName('Wood') as THREE.Mesh, leaf = g.scene.getObjectByName('Leaves') as THREE.Mesh;
  const map = (leaf.material as THREE.MeshStandardMaterial).map!; map.anisotropy = 8; leaf.material = leafMaterial(map, 0.4); linden = { wood, leaf };
}

export function plantTrees(scene: THREE.Scene, plants: Plant[]) {
  const green = foliage(), needle = needles(), barkMat = new THREE.MeshStandardMaterial({ map: bark(), roughness: 1 }), broad = leafMaterial(green, 0.42), conifer = leafMaterial(needle, 0.22);
  const models: Record<TreeKind, { wood: G; leaf: G }[]> = {
    linden: [1, 2, 3].map((s) => broadleaf(s, 4.2, 0.24, 3.3, [5, 4, 3], 6, 1.1)),
    sapling: [4, 5, 6].map((s) => broadleaf(s, 2, 0.055, 1.15, [5, 3], 4, 0.55)),
    spruce: [7, 8].map((s) => spruce(s, 12)),
  };
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color(), groups = new Map<string, Plant[]>();
  plants.forEach((t) => { const k = `${t.kind}:${Math.floor(hash(t.p[0] * 3.7 + t.p[1]) * models[t.kind].length)}`; groups.set(k, [...(groups.get(k) ?? []), t]); });
  for (const [key, list] of groups) {
    const [kind, i] = key.split(':') as [TreeKind, string], g = models[kind][+i], fine = kind === 'linden' ? linden : undefined, wood = new THREE.InstancedMesh(fine?.wood.geometry ?? g.wood, fine?.wood.material ?? barkMat, list.length), leaf = new THREE.InstancedMesh(fine?.leaf.geometry ?? g.leaf, fine?.leaf.material ?? (kind === 'spruce' ? conifer : broad), list.length);
    list.forEach(({ p, scale = 1 }, n) => {
      const h = hash(p[0] * 1.9 + p[1] * 5.3), s = scale * (kind === 'sapling' ? 0.85 + h * 0.4 : 0.8 + h * 0.45); m.compose(v3(p[0], 0, p[1]), q.setFromAxisAngle(UP, h * 40), v3(s, s * (0.92 + hash(h * 99) * 0.2), s)); wood.setMatrixAt(n, m); leaf.setMatrixAt(n, m);
      leaf.setColorAt(n, fine ? c.setRGB(0.9 + h * 0.25, 0.92 + hash(h * 7) * 0.16, 0.9) : kind === 'spruce' ? c.setHSL(0.31 + h * 0.05, 0.24, 0.2 + h * 0.05) : c.setHSL(0.21 + h * 0.05, 0.42, 0.24 + hash(h * 7) * 0.08));
    });
    wood.castShadow = leaf.castShadow = wood.receiveShadow = leaf.receiveShadow = true; scene.add(wood, leaf);
  }
  // Приствольные клумбы: вытянутый восьмиугольник из светлого камня с травой
  const beds = plants.filter((t) => t.bed !== undefined); if (!beds.length) return;
  const ring = (a: number, b: number, k: number) => [[a - k, -b], [a, -b + k], [a, b - k], [a - k, b], [-a + k, b], [-a, b - k], [-a, -b + k], [-a + k, -b]].map(([x, y]) => new THREE.Vector2(x, y));
  const rim = new THREE.Shape(ring(1.45, 0.8, 0.45)); rim.holes.push(new THREE.Path(ring(1.27, 0.62, 0.38).reverse()));
  const stone = new THREE.ExtrudeGeometry(rim, { depth: 0.17, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 1 }).rotateX(-Math.PI / 2), turf = new THREE.ShapeGeometry(new THREE.Shape(ring(1.28, 0.63, 0.38))).rotateX(-Math.PI / 2).translate(0, 0.13, 0);
  const uv = turf.attributes.position, tuv: number[] = []; for (let i = 0; i < uv.count; i++) tuv.push(uv.getX(i), uv.getZ(i)); turf.setAttribute('uv', new THREE.Float32BufferAttribute(tuv, 2));
  const grass = new THREE.MeshStandardMaterial({ ...tex.pbr('grass', 0.4), color: 0xa9cf6e });
  for (const [g, mat] of [[stone, new THREE.MeshStandardMaterial({ color: 0xb9b2a6, roughness: 0.85 })], [turf, grass]] as const) {
    const o = new THREE.InstancedMesh(g, mat, beds.length); beds.forEach((t, n) => o.setMatrixAt(n, m.compose(v3(t.p[0], 0, t.p[1]), q.setFromAxisAngle(UP, t.bed!), v3(1, 1, 1)))); o.userData.tilt = true; o.castShadow = o.receiveShadow = true; scene.add(o);
  }
}
