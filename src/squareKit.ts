import { SIZE } from './tiles';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { hash } from './geom';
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
/** Зернистый гранит без швов: 0,6 м на картинку. Цвет задаёт материал. */
const grain = () => tiled(512, 512, (c) => {
  c.fillStyle = '#cfcdc8'; c.fillRect(0, 0, 512, 512); const spot = (n: number, r: number, tone: (h: number) => string) => { for (let i = 0; i < n; i++) { const x = hash(i * 1.7 + r * 91) * 512, y = hash(i * 2.3 + r * 57) * 512, q = r * (0.5 + hash(i * 3.1 + r) * 0.9); c.fillStyle = tone(hash(i * 4.9 + r * 7)); for (const dx of [0, -512, 512]) for (const dy of [0, -512, 512]) if (x + dx > -9 && x + dx < 521 && y + dy > -9 && y + dy < 521) { c.beginPath(); c.ellipse(x + dx, y + dy, q, q * 0.7, x, 0, 7); c.fill(); } } };
  spot(3000, 4, (h) => `rgba(${215 + h * 35},${208 + h * 34},${196 + h * 32},0.55)`); spot(8000, 1.9, (h) => (h < 0.62 ? `rgba(${70 + h * 60},${72 + h * 60},${76 + h * 60},0.5)` : `rgba(240,236,228,0.6)`)); spot(9000, 1.1, (h) => (h < 0.5 ? 'rgba(40,42,46,0.6)' : 'rgba(246,244,240,0.6)'));
});
/** Тёмный полированный камень, 3 м на картинку, стыки через 1,5 м; прожилки еле заметны — так на панорамах 2026 года. */
export const veined = () => tiled(1024, 1024, (c) => {
  c.fillStyle = '#54585e'; c.fillRect(0, 0, 1024, 1024); const d = c.getImageData(0, 0, 1024, 1024); for (let i = 0; i < d.data.length; i += 4) { const n = (hash(i * 0.37) - 0.5) * 34; for (let k = 0; k < 3; k++) d.data[i + k] += n; } c.putImageData(d, 0, 0); c.lineCap = 'round';
  for (let i = 0; i < 60; i++) { let x = hash(i * 7.7) * 1024, y = hash(i * 3.9) * 1024, a = -0.9 + (hash(i * 5.3) - 0.5) * 0.7; const thick = 0.8 + hash(i * 9.1) ** 4 * 9; for (let k = 0; k < 14; k++) { const u = x + Math.cos(a) * 15, v = y + Math.sin(a) * 15; a += (hash(i * 31 + k) - 0.5) * 0.7; c.strokeStyle = `rgba(214,216,220,${0.04 + hash(i * 17 + k * 3) * 0.12})`; c.lineWidth = thick * (0.4 + hash(i * 13 + k)); for (const dx of [0, -1024, 1024]) for (const dy of [0, -1024, 1024]) { c.beginPath(); c.moveTo(x + dx, y + dy); c.lineTo(u + dx, v + dy); c.stroke(); } x = u; y = v; } }
  c.fillStyle = 'rgba(20,22,25,0.8)'; for (const x of [0, 512]) c.fillRect(x, 0, 2.5, 1024);
});
function tiled(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) { const el = document.createElement('canvas'); el.width = w; el.height = h; draw(el.getContext('2d', { willReadFrequently: true })!); const t = new THREE.CanvasTexture(el); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
let mats: Record<string, THREE.MeshStandardMaterial> | null = null;
/** Материалы площади — общие для всех предметов. */
export function look() {
  if (mats) return mats;
  const slabs = granite(), std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ vertexColors: true, ...o }), light = { color: 0xffd9ae, reach: 34, step: 0, local: true };
  const bronze = std({ color: 0x514c43, side: THREE.DoubleSide, roughness: 0.52, metalness: 0.35, emissive: 0xb87a3c, emissiveIntensity: 0 });
  bronze.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vColor.rgb * (0.25 + 0.75 * max(0.0, -normal.y + 0.2));'); }; bronze.customProgramCacheKey = () => 'square-bronze'; // свет снизу лепит фигуры
  mats = {
    granite: flood(weathered(std({ map: slabs, color: 0x7b8179, roughness: 0.55 }), 0.3), { name: 'obelisk', power: 2.2, ...light }), step: flood(weathered(std({ map: slabs, color: 0xb9b6ac, roughness: 0.8 }), 0.2), { name: 'obelisk-steps', power: 0.5, ...light, reach: 8 }),
    black: std({ color: 0x2b2f33, roughness: 0.22, metalness: 0.1 }), red: std({ map: slabs, color: 0x8a4a3c, roughness: 0.35 }), stone: std({ map: slabs, color: 0xa3a5a2, roughness: 0.6 }), bronze,
    gold: std({ color: 0xd9a93a, side: THREE.DoubleSide, roughness: 0.28, metalness: 0.75, emissive: 0x6b4a10, emissiveIntensity: 0.25 }), silver: std({ color: 0xd4d5d2, side: THREE.DoubleSide, roughness: 0.28, metalness: 0.8 }), ruby: std({ color: 0xb5162a, side: THREE.DoubleSide, roughness: 0.22, emissive: 0x9c0a18, emissiveIntensity: 0.3 }),
    cast: std({ color: TONE.cast, side: THREE.DoubleSide, roughness: 0.6 }), pole: std({ color: TONE.pole, roughness: 0.5, metalness: 0.2 }), rim: std({ color: TONE.rim, roughness: 0.6 }), metal: std({ color: 0x3d4447, roughness: 0.45, metalness: 0.4 }), iron: std({ color: 0x1d1f20, side: THREE.DoubleSide, roughness: 0.55, metalness: 0.4 }),
    grain: std({ map: grain(), color: 0xa9a79f, roughness: 0.55 }), patina: std({ color: 0x5b6d67, side: THREE.DoubleSide, roughness: 0.45, metalness: 0.45 }),
    leaf: std({ color: 0x55803a, side: THREE.DoubleSide, roughness: 0.85 }), flower: std({ color: 0xffffff, side: THREE.DoubleSide, roughness: 0.7 }), star: std({ color: 0xffffff, side: THREE.DoubleSide, roughness: 0.5, emissive: 0xe0141c, emissiveIntensity: 0 }), bulb: std({ color: 0xffe2b4, emissive: 0xffc98a, emissiveIntensity: 0.9 }),
  };
  for (const k of ['black', 'red', 'stone', 'grain', 'patina', 'cast', 'pole', 'rim', 'metal', 'iron', 'leaf', 'flower']) lampTouched(mats[k]); return mats;
}
/** Сколько света от площади и проспекта предмет получает ночью помимо ближних фонарей. */
const LIT: Record<string, number> = { City: 0.4, Clump: 0.1, Juniper: 0.1, Juniper2: 0.1, Pier: 0.12, Urn: 0.12, Bowl: 0.12, Exit: 0.12 };
/** Расставляет предмет экземплярами. level — матрицы уже на своей высоте, иначе предмет поднимет рельеф. */
export function scatter(scene: THREE.Scene, name: string, at: THREE.Matrix4[], { level = false, shadow = true, petals }: { level?: boolean; shadow?: boolean; petals?: number } = {}) {
  if (!at.length) return;
  if (at.length === 1) { // набор из одного экземпляра видеокарта рисует с испорченной матрицей: огромные плоскости во весь экран
    const g = new THREE.Group(); at[0].decompose(g.position, g.quaternion, g.scale); g.userData.level = level; for (const { mat, geo } of piece(name)) { const o = new THREE.Mesh(geo, look()[mat]); o.castShadow = shadow && mat !== 'bulb'; o.receiveShadow = true; g.add(o); } scene.add(g); return;
  }
  for (const { mat, geo } of piece(name)) {
    const own = new THREE.BufferGeometry(); own.index = geo.index; Object.assign(own.attributes, geo.attributes); own.setAttribute('lampGlow', new THREE.InstancedBufferAttribute(new Float32Array(at.map((m) => glow(m.elements[12], m.elements[14]) + (LIT[name] ?? 0))), 1));
    const o = new THREE.InstancedMesh(own, look()[name === 'RingStar' && mat === 'flower' ? 'star' : mat], at.length), c = new THREE.Color(petals ?? 0xc81a18); at.forEach((m, i) => { o.setMatrixAt(i, m); if (mat === 'flower') o.setColorAt(i, c); });
    o.castShadow = shadow && mat !== 'bulb'; o.receiveShadow = true; o.userData.level = level; o.computeBoundingSphere(); scene.add(o);
  }
}
/** Разные предметы одного материала — одной сеткой; матрицы уже на своей высоте. */
export function joined(scene: THREE.Scene, mat: string, items: [string, THREE.Matrix4][], light = 0.4) {
  const g = mergeGeometries(items.flatMap(([name, m]) => piece(name).filter((p) => p.mat === mat).map((p) => p.geo.clone().applyMatrix4(m)))); g.setAttribute('lampGlow', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(light), 1));
  const o = new THREE.Mesh(g, look()[mat]); o.castShadow = o.receiveShadow = true; o.userData.level = true; scene.add(o); return o;
}
/**
 * Подробная модель вместо лёгкой у n ближайших к глазу экземпляров. Возвращает обновление на каждый кадр.
 * Лёгкие экземпляры при первом обновлении раскладываются по квадратам (src/tiles.ts): те, что не в кадре и не в тени, не рисуются.
 */
export function detailNear(far: THREE.InstancedMesh, fine: THREE.BufferGeometry, n = 8) {
  if (far.count <= n) { far.geometry = fine; return () => {}; }
  const near = new THREE.InstancedMesh(fine, far.material, n), eye = new THREE.Vector3(NaN), last = new THREE.Vector3(1e9, 0, 0), m = new THREE.Matrix4();
  let all: { m: THREE.Matrix4; d: number; cell: number }[] = [], cells: { mesh: THREE.InstancedMesh; items: number[]; held: string }[] = [];
  for (let i = 0; i < n; i++) { far.getMatrixAt(i, m); near.setMatrixAt(i, m); } near.castShadow = far.castShadow; near.receiveShadow = far.receiveShadow; near.frustumCulled = false; far.parent!.add(near);
  far.userData.live = near.userData.live = true; // наборы меняются на ходу: общая нарезка их не трогает, квадраты ведёт эта функция
  near.onBeforeRender = (_r, _s, cam) => { if (cam instanceof THREE.PerspectiveCamera && cam.near <= 0.5 && cam.matrixAutoUpdate) eye.setFromMatrixPosition(cam.matrixWorld); }; // зеркала и отражения не в счёт
  return () => {
    if (Number.isNaN(eye.x) || eye.distanceToSquared(last) < 16) return; last.copy(eye);
    if (!all.length) { // высота рельефа уже прибавлена
      const byKey = new Map<number, number>();
      all = Array.from({ length: far.count }, (_, i) => { const k = new THREE.Matrix4(); far.getMatrixAt(i, k); const key = Math.floor(k.elements[12] / SIZE) * 4096 + Math.floor(k.elements[14] / SIZE); if (!byKey.has(key)) { byKey.set(key, cells.length); cells.push({ mesh: null!, items: [], held: '?' }); } const cell = byKey.get(key)!; cells[cell].items.push(i); return { m: k, d: 0, cell }; });
      for (const c of cells) {
        const o = new THREE.InstancedMesh(far.geometry, far.material, Math.max(2, c.items.length)); c.items.forEach((i, j) => o.setMatrixAt(j, all[i].m)); if (c.items.length === 1) o.setMatrixAt(1, all[c.items[0]].m); o.computeBoundingSphere();
        o.castShadow = far.castShadow; o.receiveShadow = far.receiveShadow; o.renderOrder = far.renderOrder; o.onBeforeRender = far.onBeforeRender; o.userData = { ...far.userData }; o.matrixAutoUpdate = false; far.add(o); c.mesh = o;
      }
      far.count = 0; far.castShadow = false;
    }
    for (const l of all) l.d = Math.hypot(l.m.elements[12] - eye.x, l.m.elements[14] - eye.z);
    const order = all.map((_, i) => i).sort((a, b) => all[a].d - all[b].d).slice(0, n), close = new Set(order);
    order.forEach((i, j) => near.setMatrixAt(j, all[i].m)); near.instanceMatrix.needsUpdate = true;
    // Квадрат переписывается, только когда изменился набор его экземпляров, отданных подробной модели. Одиночка кладётся дважды на одно место: набор из одного экземпляра видеокарта рисует с испорченной матрицей (см. scatter)
    for (const c of cells) { const out = c.items.filter((i) => close.has(i)), held = out.join(); if (held === c.held) continue; c.held = held; let j = 0, one = -1; for (const i of c.items) if (!close.has(i)) { c.mesh.setMatrixAt(j++, all[i].m); one = i; } if (j === 1) c.mesh.setMatrixAt(j++, all[one].m); c.mesh.count = j; c.mesh.instanceMatrix.needsUpdate = true; }
  };
}
