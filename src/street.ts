import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { hash } from './geom';
import { underLamp } from './nightlight';
import { placeAt } from './roadModel';
import { painted } from './squareKit';
import * as tex from './textures';
import { CROWN, type Species, type Tree } from './trees';
import type { V2 } from './types';

/** Уличные объекты по фотографиям проспекта: фонари, деревья, приствольные клумбы, скамейки, остановки. */

export type TreeKind = Species;
export interface Plant { p: V2; kind: TreeKind; /** угол улицы: дерево стоит в клумбе, вытянутой вдоль неё */ bed?: number; /** молодое деревце без листвы: рисует bareTrees, а не лес */ bare?: boolean; /** множитель размера */ scale?: number; /** до стены, м: крона сужается, чтобы не войти в неё */ room?: number; /** сизая ель; иначе решает случай */ blue?: boolean; /** во сколько раз крона шире обычной */ stout?: number }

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
interface LampPair { post: G; bulb: G }
/** Сам фонарь — модель для дали; near — у ближайших к глазу, mid — у следующих за ними. */
export interface LampKind extends LampPair { near: LampPair; mid?: LampPair }
/** Старый фонарь проспекта: белая литая тумба с орнаментом, стальная опора, четыре рога с шарами. Модель из Blender. */
const oldLamp = (): LampKind => ({ post: painted('LampMini'), bulb: painted('LampMiniBulb'), near: { post: painted('Lamp'), bulb: painted('LampBulb') }, mid: { post: painted('LampFar'), bulb: painted('LampFarBulb') } });
/** Обычный уличный фонарь: опора плавно загнута к дороге, ниже — шар над тротуаром. Местная ось z смотрит на дорогу. */
function newLamp(): LampKind {
  const post = [new THREE.CylinderGeometry(0.12, 0.15, 1.1, 10).translate(0, 0.55, 0), tube([v3(0, 1, 0), v3(0, 4, 0), v3(0, 7.2, 0), v3(0, 8.4, 0.35), v3(0, 9.1, 1.25), v3(0, 9.35, 2.1)], 0.075, 14, 7),
    new THREE.SphereGeometry(0.2, 12, 8).scale(0.85, 0.42, 2.1).translate(0, 9.38, 2.4), tube([v3(0, 3.7, 0), v3(0, 4.35, -0.12), v3(0, 4.55, -0.55), v3(0, 4.4, -0.85)], 0.035, 12), new THREE.CylinderGeometry(0.06, 0.15, 0.16, 10).translate(0, 4.33, -0.85)];
  const near = { post: join(post), bulb: join([new THREE.SphereGeometry(0.17, 10, 6).scale(0.8, 0.2, 2).translate(0, 9.3, 2.4), new THREE.SphereGeometry(0.17, 12, 9).translate(0, 4.12, -0.85)]) };
  // Вдали: гранёный столб с тремя изломами, короб светильника, прямой кронштейн; плафоны — восьмигранники
  const bent = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([v3(0, 7.6, 0), v3(0, 8.7, 0.6), v3(0, 9.35, 2.1)]), 3, 0.075, 3);
  return { near, post: join([new THREE.CylinderGeometry(0.075, 0.12, 7.6, 4, 1, true).translate(0, 3.8, 0), bent, box(0.3, 0.15, 0.8, 0, 9.38, 2.4), new THREE.CylinderGeometry(0.04, 0.04, 0.95, 3, 1, true).rotateX(1.2).translate(0, 4.3, -0.42)]),
    bulb: join([new THREE.OctahedronGeometry(0.19).scale(0.8, 0.25, 2).translate(0, 9.28, 2.4), new THREE.OctahedronGeometry(0.2).translate(0, 4.12, -0.85)]) };
}
export const lampKinds = (): Record<'old' | 'new', LampKind> => ({ old: oldLamp(), new: newLamp() });
export const lampPaint = (old: boolean) => underLamp(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, vertexColors: old, color: old ? 0xffffff : 0xc4c9ca, roughness: 0.5, metalness: 0.15 }));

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

/** Фонари перекрёстков проспекта с Янки Купалы и с Ленина: места по панорамам 2026 года (references/zamery/cirk-kupaly.md, engelsa.md; ± 1 м), в карте они стоят в стороне, до 5 м.
 * old — старый фонарь с рожками; у белого — одиночный кронштейн к боковой улице. */
export function cornerLamps(): { p: V2; a: number; old: boolean }[] {
  const old = (...list: V2[]) => list.map((p) => ({ p, a: Math.atan2(-0.6531, -0.7573), old: true }));
  // (x, z) — куда смотрит кронштейн
  const white = (x: number, z: number, ...list: V2[]) => list.map((p) => ({ p, a: Math.atan2(x, z) - Math.PI / 2, old: false }));
  return [
    ...old([-128.8, 166.8], [-111.2, 187.2], [-161.4, 196], [-144.3, 215.9]), ...white(-0.784, 0.621, [-141.1, 166.4], [-111.3, 206.3]),
    ...old([-617.3, 581.4], [-644.9, 604.7], [-599.7, 603.2]), ...white(0.755, -0.656, [-643.3, 590.3], [-664.7, 564.8]),
  ];
}

// ---------- Деревья ----------
/**
 * Саженцы в шестиугольных газончиках вдоль проспекта: метры пути участка prospekt-engelsa-kupaly, каждое место снято с натуры.
 * Слева (сторона дома 27) — пятна газона на Esri 34007 и 56102, привязаны к восьми измеренным фонарям; два снимка сошлись до 0,3 м.
 * Справа часть закрыта тенью больших деревьев: панорамы 2026 года, развёрнутые в вид сверху (x-0334_z+0372, x-0296_z+0338, x-0262_z+0309,
 * x-0237_z+0288, x-0213_z+0268, x-0166_z+0227), точность около метра. Западнее 190 и восточнее 404 их нет, у ворот и въездов — промежутки.
 */
const AVENUE_BEDS = {
  left: [191.3, 197.8, 203.8, 209.9, 216.7, 224.1, 230.9, 237.4, 244.1, 251.4, 258.5, 265.4, 272, 279, 287.4, 295.3, 310.7, 318.9, 326.4, 334, 340.8, 348.8, 355.4, 373.9, 382.7, 389, 396.7, 403.2],
  right: [190.3, 196.9, 203.5, 209.1, 217.3, 223.9, 230.3, 236.1, 241.8, 251.4, 256.5, 262.7, 269.8, 277.8, 285, 292.7, 301, 311, 317.9, 325.1, 332.6, 340.5, 349.2, 357.5, 374.1, 383.5, 389.9, 396.7, 403.5],
};
export const avenuePlants = (): Plant[] => (['left', 'right'] as const).flatMap((side) => AVENUE_BEDS[side].map((s): Plant => {
  const { p, along } = placeAt('prospekt-engelsa-kupaly', s, side, side === 'left' ? 1.5 : 2.1);
  return { p, kind: 'sapling', bed: Math.atan2(-along[1], along[0]), bare: true };
}));
/**
 * Те же саженцы: на панорамах 2026 года это тонкие деревца без листвы, хотя вокруг всё зелёное, и знаки за ними видны. Размер по кадру x-0237_z+0288 h049:
 * около 5 м, ствол чистый до 2 м, крона 3 м. Одна модель на всех (около 250 треугольников), отличаются поворотом и ростом.
 */
export function bareTrees(scene: THREE.Scene, plants: Plant[]) {
  if (!plants.length) return;
  const twig = (a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, sides: number) => {
    const d = b.clone().sub(a), len = d.length();
    return new THREE.CylinderGeometry(r1, r0, len, sides, 1, true).translate(0, len / 2, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize())).translate(a.x, a.y, a.z);
  };
  const top = v3(0.06, 3.6, -0.04), parts: G[] = [twig(v3(0, 0, 0), top, 0.05, 0.026, 6), twig(top, v3(0.02, 5, 0.03), 0.026, 0.005, 4)];
  for (let i = 0; i < 13; i++) {
    const y = 2 + i * 0.19 + hash(i * 3.7) * 0.12, a = i * 2.4 + hash(i * 1.3), len = 1.75 - i * 0.085, k = Math.min(1, y / 3.6);
    const from = v3(0.06 * k, y, -0.04 * k), dir = v3(Math.cos(a) * 0.68, 0.73 + hash(i) * 0.2, Math.sin(a) * 0.68).normalize(), at = (t: number) => from.clone().addScaledVector(dir, len * t);
    parts.push(twig(from, at(1), 0.016, 0.004, 3));
    for (let j = 0; j < 3; j++) { const b = a + (j % 2 ? 0.75 : -0.75) + (hash(i * 5 + j) - 0.5) * 0.5, l = len * (0.5 - j * 0.09), p = at(0.35 + j * 0.2); parts.push(twig(p, p.clone().add(v3(Math.cos(b) * l * 0.7, l * 0.75, Math.sin(b) * l * 0.7)), 0.009, 0.003, 3)); }
  }
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), o = new THREE.InstancedMesh(join(parts), new THREE.MeshStandardMaterial({ color: 0x5d5148, roughness: 0.95 }), plants.length);
  plants.forEach((t, n) => { const h = hash(t.p[0] * 1.9 + t.p[1] * 5.3), k = 0.88 + h * 0.24; o.setMatrixAt(n, m.compose(v3(t.p[0], 0.1, t.p[1]), q.setFromAxisAngle(UP, h * 6.28), v3(k, k, k))); });
  o.castShadow = o.receiveShadow = true; scene.add(o);
}

/** Дерево из паспорта дома, с площади или из клумбы. */
export function treeOf({ p, kind, scale = 1, room = 99, blue, stout = 1 }: Plant): Tree { const h = hash(p[0] * 1.9 + p[1] * 5.3), size = scale * (kind === 'sapling' ? 0.85 + h * 0.35 : 0.78 + h * 0.36); return { p, kind, scale: size, blue: kind === 'spruce' && (blue ?? h > 0.45), slim: Math.min(stout, (room + 0.2) / (CROWN[kind] * size)) }; }

export function plantBeds(scene: THREE.Scene, plants: Plant[]) {
  const m = new THREE.Matrix4(), q = new THREE.Quaternion();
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
