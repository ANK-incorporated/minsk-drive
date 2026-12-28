import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { flood, lampTouched } from './nightlight';
import { granite, weathered } from './passportLook';

// Модели площади Победы из Blender (tools/blender/make-square.py): обелиск, блоки с венками, камни городов-героев, огонь,
// фонарь, вазон, цветы, выход метро. В файле у каждой грани имя материала, сами материалы заводятся здесь.
type Piece = { mat: string; geo: THREE.BufferGeometry }[];
const pieces = new Map<string, Piece>();
/** all — нужен и обелиск; фонарь проспекта есть и в режиме «только дороги». */
export async function loadSquare(all: boolean) {
  const loader = new GLTFLoader();
  for (const g of await Promise.all((all ? ['square', 'obelisk'] : ['square']).map((n) => loader.loadAsync(`${import.meta.env.BASE_URL}models/${n}.glb`)))) for (const o of g.scene.children) {
    const list: Piece = []; o.traverse((m) => { if (m instanceof THREE.Mesh) list.push({ mat: (m.material as THREE.Material).name, geo: m.geometry }); }); pieces.set(o.name, list);
  }
}
export const piece = (name: string) => { const p = pieces.get(name); if (!p) throw new Error(`Нет модели «${name}»`); return p; };

const TONE: Record<string, number> = { cast: 0xe9e6dc, pole: 0x8d9391, dome: 0xb8ab86, rim: 0x2b2722 };
/** Предмет одной сеткой: цвет материалов записан в вершины. */
export function painted(name: string) {
  return mergeGeometries(piece(name).map(({ mat, geo }) => {
    const g = geo.clone(), c = new THREE.Color(TONE[mat] ?? 0xffffff), from = g.attributes.color, a = new Float32Array(from.count * 3); for (let i = 0; i < from.count; i++) a.set([from.getX(i) * c.r, from.getY(i) * c.g, from.getZ(i) * c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
  }));
}

/** Основания фонарей площади: ночью предметы рядом с ними освещены. */
export const lampSpots: [number, number][] = [];
const glow = (x: number, z: number) => lampSpots.reduce((s, [a, b]) => { const d = Math.hypot(a - x, b - z); return d > 14 ? s : s + (0.62 * (1 - d / 14)) / (1 + (d * d) / 60); }, 0);
let mats: Record<string, THREE.MeshStandardMaterial> | null = null;
/** Материалы площади — общие для всех предметов. */
export function look() {
  if (mats) return mats;
  const slabs = granite(), std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ vertexColors: true, ...o }), light = { color: 0xffd9ae, reach: 34, step: 0, local: true };
  const bronze = std({ color: 0x514c43, side: THREE.DoubleSide, roughness: 0.52, metalness: 0.35, emissive: 0xb87a3c, emissiveIntensity: 0 });
  bronze.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vColor.rgb * (0.25 + 0.75 * max(0.0, -normal.y + 0.2));'); }; bronze.customProgramCacheKey = () => 'square-bronze'; // свет снизу лепит фигуры
  mats = {
    granite: flood(weathered(std({ map: slabs, color: 0x7b8179, roughness: 0.55 }), 0.3), { name: 'obelisk', power: 2.2, ...light }), step: flood(weathered(std({ map: slabs, color: 0xb9b6ac, roughness: 0.8 }), 0.2), { name: 'obelisk-steps', power: 0.5, ...light, reach: 8 }),
    black: std({ color: 0x2b2f33, roughness: 0.22, metalness: 0.1 }), red: std({ map: slabs, color: 0xa1503f, roughness: 0.35 }), stone: std({ map: slabs, color: 0xa3a5a2, roughness: 0.6 }), bronze,
    gold: std({ color: 0xd9a93a, side: THREE.DoubleSide, roughness: 0.28, metalness: 0.75, emissive: 0x6b4a10, emissiveIntensity: 0.25 }), silver: std({ color: 0xd4d5d2, side: THREE.DoubleSide, roughness: 0.28, metalness: 0.8 }), ruby: std({ color: 0xb5162a, side: THREE.DoubleSide, roughness: 0.22, emissive: 0x9c0a18, emissiveIntensity: 0.3 }),
    cast: std({ color: TONE.cast, side: THREE.DoubleSide, roughness: 0.6 }), pole: std({ color: TONE.pole, roughness: 0.5, metalness: 0.2 }), rim: std({ color: TONE.rim, roughness: 0.6 }), metal: std({ color: 0x3d4447, roughness: 0.45, metalness: 0.4 }), iron: std({ color: 0x1d1f20, side: THREE.DoubleSide, roughness: 0.55, metalness: 0.4 }),
    leaf: std({ color: 0x55803a, side: THREE.DoubleSide, roughness: 0.85 }), flower: std({ color: 0xffffff, side: THREE.DoubleSide, roughness: 0.7 }), star: std({ color: 0xffffff, side: THREE.DoubleSide, roughness: 0.5, emissive: 0xe0141c, emissiveIntensity: 0 }), bulb: std({ color: 0xffe2b4, emissive: 0xffc98a, emissiveIntensity: 0.9 }),
  };
  for (const k of ['black', 'red', 'stone', 'cast', 'pole', 'rim', 'metal', 'iron', 'leaf', 'flower']) lampTouched(mats[k]); return mats;
}
/** Расставляет предмет экземплярами. level — матрицы уже на своей высоте, иначе предмет поднимет рельеф. */
export function scatter(scene: THREE.Scene, name: string, at: THREE.Matrix4[], { level = false, shadow = true, petals }: { level?: boolean; shadow?: boolean; petals?: number } = {}) {
  if (!at.length) return;
  if (at.length === 1) { // набор из одного экземпляра видеокарта рисует с испорченной матрицей: огромные плоскости во весь экран
    const g = new THREE.Group(); at[0].decompose(g.position, g.quaternion, g.scale); g.userData.level = level; for (const { mat, geo } of piece(name)) { const o = new THREE.Mesh(geo, look()[mat]); o.castShadow = shadow && mat !== 'bulb'; o.receiveShadow = true; g.add(o); } scene.add(g); return;
  }
  for (const { mat, geo } of piece(name)) {
    const own = new THREE.BufferGeometry(); own.index = geo.index; Object.assign(own.attributes, geo.attributes); own.setAttribute('lampGlow', new THREE.InstancedBufferAttribute(new Float32Array(at.map((m) => glow(m.elements[12], m.elements[14]) + (name === 'City' ? 0.4 : 0))), 1));
    const o = new THREE.InstancedMesh(own, look()[name === 'RingStar' && mat === 'flower' ? 'star' : mat], at.length), c = new THREE.Color(petals ?? 0xc81a18); at.forEach((m, i) => { o.setMatrixAt(i, m); if (mat === 'flower') o.setColorAt(i, c); });
    o.castShadow = shadow && mat !== 'bulb'; o.receiveShadow = true; o.userData.level = level; o.computeBoundingSphere(); scene.add(o);
  }
}
/** Подробная модель вместо лёгкой у n ближайших к глазу экземпляров. Возвращает обновление на каждый кадр. */
export function detailNear(far: THREE.InstancedMesh, fine: THREE.BufferGeometry, n = 8) {
  if (far.count <= n) { far.geometry = fine; return () => {}; }
  const near = new THREE.InstancedMesh(fine, far.material, n), eye = new THREE.Vector3(NaN), last = new THREE.Vector3(1e9, 0, 0), m = new THREE.Matrix4(); let all: { m: THREE.Matrix4; d: number }[] = [];
  for (let i = 0; i < n; i++) { far.getMatrixAt(i, m); near.setMatrixAt(i, m); } near.castShadow = far.castShadow; near.receiveShadow = far.receiveShadow; near.frustumCulled = false; far.parent!.add(near);
  near.onBeforeRender = (_r, _s, cam) => { if (cam instanceof THREE.PerspectiveCamera && cam.near <= 0.5 && cam.matrixAutoUpdate) eye.setFromMatrixPosition(cam.matrixWorld); }; // зеркала и отражения не в счёт
  return () => {
    if (Number.isNaN(eye.x) || eye.distanceToSquared(last) < 16) return; last.copy(eye);
    if (!all.length) all = Array.from({ length: far.count }, (_, i) => { const k = new THREE.Matrix4(); far.getMatrixAt(i, k); return { m: k, d: 0 }; }); // высота рельефа уже прибавлена
    for (const l of all) l.d = Math.hypot(l.m.elements[12] - eye.x, l.m.elements[14] - eye.z); all.sort((a, b) => a.d - b.d);
    all.forEach((l, i) => (i < n ? near.setMatrixAt(i, l.m) : far.setMatrixAt(i - n, l.m))); far.count = all.length - n; near.instanceMatrix.needsUpdate = far.instanceMatrix.needsUpdate = true;
  };
}
