import * as THREE from 'three';
import { hash, type SegGrid } from './geom';
import { TREE_LAMP, lampsFor } from './nightlight';
import { groundAt } from './terrain';
import type { Building, V2 } from './types';
import { SHORT } from './device';

// Деревья: породы сделаны в Blender (tools/blender/make-trees.py), в файлах — оси ветвей и места веточек.
// Здесь из них собираются три степени подробности, а четвёртая, для дали, — снимок самого дерева на одном прямоугольнике, повёрнутом к глазу.
// Каждые несколько метров пути деревья раскладываются по ним заново.
export type Species = 'linden' | 'maple' | 'birch' | 'chestnut' | 'willow' | 'poplar' | 'spruce' | 'sapling';
export interface Tree { p: V2; kind: Species; scale: number; /** голубая ель */ blue?: boolean; /** во сколько раз крона уже обычной */ slim?: number }
interface Variant { h: number; mid: number; wide: number; wood: number[][]; cards: number[][] }
type G = THREE.BufferGeometry;
const NAMES: Species[] = ['linden', 'maple', 'birch', 'chestnut', 'willow', 'poplar', 'spruce', 'sapling'];
/** Радиус кроны и высота взрослого дерева при scale = 1. */
export const CROWN: Record<Species, number> = { linden: 4.3, maple: 4.9, birch: 3, chestnut: 5, willow: 5, poplar: 1.8, spruce: 3.5, sapling: 1.35 };
/** Сколько веточек остаётся, насколько они заполняют крону взамен убранных, какие ветви видны и порог прозрачности. */
const LEVELS = [{ cards: 1, fill: 1, wood: 0, sides: [10, 6, 4, 3], cut: 0.4 }, { cards: 0.26, fill: 0.84, wood: 0.03, sides: [6, 5, 4, 3], cut: 0.34 }, { cards: 0.075, fill: 0.74, wood: 0.075, sides: [5, 4, 3, 3], cut: 0.28 }];
// До какого расстояния какая версия дерева; дальше последнего — снимок. На телефоне (SHORT) простые версии включаются раньше, а тень дают только две ближние
const RANGE = SHORT ? [30, 70, 130] : [38, 100, 240], CAST = SHORT ? 2 : 3;
let data: Record<Species, Variant[]> | undefined, tex: { leaves: THREE.Texture; bark: THREE.Texture; birch: THREE.Texture; far: THREE.Texture };

export async function loadTrees() {
  const at = (f: string) => `${import.meta.env.BASE_URL}models/trees/${f}`, img = new THREE.TextureLoader();
  const map = async (f: string, tile: boolean) => { const t = await img.loadAsync(at(f)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (tile) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
  const [leaves, bark, birch, far, ...files] = await Promise.all([map('leaves.webp', false), map('bark.webp', true), map('birch.webp', true), map('far.webp', false), ...NAMES.map(async (n) => { const r = await fetch(at(`${n}.json`)); if (!r.ok) throw new Error(`Не загрузилось дерево ${n}`); return ((await r.json()) as { variants: Variant[] }).variants; })]);
  far.userData.shrink = true; // на телефоне снимки дальних деревьев уменьшаются вдвое (src/slim.ts), листва — нет
  tex = { leaves, bark, birch, far }; data = Object.fromEntries(NAMES.map((n, i) => [n, files[i]])) as Record<Species, Variant[]>;
}

const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
class Build {
  p: number[] = []; n: number[] = []; u: number[] = []; c: number[] = []; i: number[] = [];
  add(p: THREE.Vector3, n: THREE.Vector3, u: number, v: number, c: number) { this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.u.push(u, v); this.c.push(c, c, c); return this.p.length / 3 - 1; }
  geometry() { const g = new THREE.BufferGeometry(); for (const [k, a, s] of [['position', this.p, 3], ['normal', this.n, 3], ['uv', this.u, 2], ['color', this.c, 3]] as const) g.setAttribute(k, new THREE.Float32BufferAttribute(a, s)); g.setIndex(this.i); return g; }
}
function wood(v: Variant, level: number, birch: boolean) {
  const m = new Build(), { wood: least, sides } = LEVELS[level];
  v.wood.forEach((w, first) => {
    const n = w.length / 4, r0 = w[Math.min(7, w.length - 1)] / 1e4; if (first && r0 < least) return;
    const step = level < 2 ? 1 : 3, pick: number[] = []; for (let k = 0; k < n - 1; k += step) pick.push(k); pick.push(n - 1);
    const at = (k: number) => v3(w[k * 4] / 1e3, w[k * 4 + 1] / 1e3, w[k * 4 + 2] / 1e3), S = sides[r0 > 0.1 ? 0 : r0 > 0.045 ? 1 : r0 > 0.02 ? 2 : 3], tile = Math.max(1, Math.round((r0 * 6.28) / 0.7)), ref = v3(1, 0, 0); let run = first * 0.37, prev = -1, last = at(0);
    pick.forEach((k, j) => {
      const p = at(k), d = at(pick[Math.min(pick.length - 1, j + 1)]).sub(at(pick[Math.max(0, j - 1)])).normalize(); ref.addScaledVector(d, -ref.dot(d)); if (ref.lengthSq() < 0.01) ref.set(0, 0, 1).cross(d); ref.normalize(); const o = d.clone().cross(ref), r = w[k * 4 + 3] / 1e4, base = m.p.length / 3; run += p.distanceTo(last); last = p;
      for (let s = 0; s <= S; s++) {
        const t = (s / S) * Math.PI * 2, q = r * (first || r < 0.12 ? 1 : 1 + 0.55 * Math.exp(-Math.max(0, p.y + 0.05) / 0.28) * (1 + 0.35 * Math.sin(t * 5 + 1))), e = ref.clone().multiplyScalar(Math.cos(t)).addScaledVector(o, Math.sin(t)); // у земли — корневые наплывы
        m.add(p.clone().addScaledVector(e, q), e, (s / S) * tile, run / 0.9, birch && r < 0.035 ? 0.35 : 1); // тонкие ветки берёзы тёмные
      }
      if (prev >= 0) for (let s = 0; s < S; s++) m.i.push(prev + s, prev + s + 1, base + s + 1, prev + s, base + s + 1, base + s);
      prev = base;
    });
  });
  return m.geometry();
}
function foliage(v: Variant, level: number, kind: Species) {
  const L = LEVELS[level], n = level ? Math.max(kind === 'spruce' ? 40 : 14, Math.round(v.cards.length * L.cards)) : v.cards.length, k = Math.max(1, Math.sqrt(v.cards.length / n) * L.fill), m = new Build(), rows = level ? 1 : 2, up = v3(0, 1, 0);
  for (const c of v.cards.slice(0, n)) {
    const y = v3(c[3], c[4], c[5]).normalize(), nr = v3(c[6], c[7], c[8]).normalize(), x = y.clone().cross(nr), small = c[9] / 100, size = small * k, o = v3(c[0], c[1], c[2]).divideScalar(100).addScaledVector(y, small - size), cell = c[10] % 100, flip = c[10] >= 100 ? -1 : 1, base = m.p.length / 3, cols = level < 2 ? [-0.5, 0, 0.5] : [-0.5, 0.5];
    for (let j = 0; j <= rows; j++) for (const a of cols) {
      const b = j / rows, p = o.clone().addScaledVector(x, a * size).addScaledVector(y, b * size).addScaledVector(nr, (Math.abs(a) * -0.24 - b * b * 0.18) * small), ball = v3(p.x, (p.y - v.mid) * 0.8, p.z).normalize().multiplyScalar(0.75).addScaledVector(nr, 0.45).addScaledVector(up, 0.15).normalize(), ao = (c[11] + (c[12] - c[11]) * (level ? 0.35 + 0.65 * b : b)) / 100;
      m.add(p, ball, ((cell % 4) + 0.004 + (0.5 + a * flip) * 0.992) / 4, (Math.floor(cell / 4) + 0.004 + b * 0.992) / 4, ao);
    }
    const w = cols.length; for (let j = 0; j < rows; j++) for (let a = 0; a < w - 1; a++) { const q = base + j * w + a; m.i.push(q, q + 1, q + w + 1, q, q + w + 1, q + w); }
  }
  return m.geometry();
}
/** Ветер и свет фонаря. Крона клонится целиком, тем сильнее, чем выше; порывы бегут по городу волной, листья ещё и дрожат. */
const wind = { value: 0 };
function alive(m: THREE.MeshStandardMaterial, leaves: boolean) {
  m.onBeforeCompile = (s) => {
    s.uniforms.uWind = wind; s.uniforms.uDark = TREE_LAMP.dark;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 lamp; varying float vLamp; uniform float uWind; uniform float uDark;').replace('#include <begin_vertex>', `#include <begin_vertex>
{ vec2 root = instanceMatrix[3].xz; float along = dot(root, vec2(0.86, 0.51)), own = fract(sin(dot(root, vec2(12.98, 78.23))) * 437.5) * 6.28;
  float gust = 0.55 + 0.45 * sin(uWind * 0.33 - along * 0.021), sway = gust * (0.6 + 0.4 * sin(uWind * (1.1 + own * 0.04) + own) + 0.2 * sin(uWind * 2.3 + own * 3.0)), high = max(position.y, 0.0), bend = sway * min(high * high * 0.0011, high * 0.012);
  vec3 blow = vec3(0.86, 0.0, 0.51); transformed += vec3(dot(instanceMatrix[0].xyz, blow), 0.0, dot(instanceMatrix[2].xyz, blow)) * bend;
  ${leaves ? 'vec3 t = position * 2.1 + own + uWind * vec3(3.1, 3.9, 2.7); transformed += vec3(sin(t.x + position.y), sin(t.y + position.z), sin(t.z + position.x)) * 0.022 * gust;' : ''}
}
${TREE_LAMP.vertex}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vLamp;').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${TREE_LAMP.fragment}`);
    if (leaves) s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
  };
  m.customProgramCacheKey = () => (leaves ? 'tree-leaves' : 'tree-wood'); return m;
}
/** Листва двусторонняя, но нормали заданы вручную: переворачивать их на изнанке нельзя. */
function leafMaterial(cut: number) {
  const m = new THREE.MeshStandardMaterial({ map: tex.leaves, alphaTest: cut, side: THREE.DoubleSide, roughness: 0.85, vertexColors: true });
  return alive(m, true);
}

// ---------- Даль: снимки деревьев ----------
/** Рамка снимка: полуширина кроны и высота. По ней снимок делается и по ней же ставится прямоугольник. */
const frame = (v: Variant) => ({ R: Math.max(...v.cards.map((c) => Math.hypot(c[0], c[2]) / 100 + (c[9] / 100) * 0.7)), H: Math.max(...v.cards.map((c) => (c[1] + c[9]) / 100)) });
const CELL = 256, EDGE = 6 / CELL;
/**
 * Снимки всех пород для public/models/trees/far.webp: верхний ряд — сбоку, нижний — сверху. Игра её не вызывает: снимает tools/bake-trees.mjs.
 * Запускать заново, когда меняются сами деревья.
 */
export async function portraits() {
  await loadTrees(); const W = CELL * NAMES.length, H = CELL * 2, gl = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true, premultipliedAlpha: false }), scene = new THREE.Scene(); gl.setSize(W, H); gl.autoClear = false; gl.setClearColor(0x3c4a22, 0); gl.clear();
  NAMES.forEach((kind, i) => {
    const v = data![kind][0], { R, H: h } = frame(v), pad = 1 + 2 * EDGE, white = kind === 'birch', flat = (map: THREE.Texture, cut: number, tint: number) => { const m = new THREE.MeshBasicMaterial({ map, alphaTest: cut, side: THREE.DoubleSide, vertexColors: true, toneMapped: false }); m.color.setScalar(tint); return m; };
    const tree = new THREE.Group(); tree.add(new THREE.Mesh(wood(v, 0, white), flat(white ? tex.birch : tex.bark, 0, white ? 1 : 0.8)), new THREE.Mesh(foliage(v, 0, kind), flat(tex.leaves, 0.4, 1))); scene.add(tree);
    const side = new THREE.OrthographicCamera(-R * pad, R * pad, h * (1 + EDGE), -h * EDGE, 1, 200); side.position.set(0, 0, 100);
    const top = new THREE.OrthographicCamera(-R * pad, R * pad, R * pad, -R * pad, 1, 200); top.position.set(0, 100, 0); top.up.set(0, 0, -1); top.lookAt(0, 0, 0);
    for (const [cam, y] of [[side, CELL], [top, 0]] as const) { gl.setViewport(i * CELL, y, CELL, CELL); gl.setScissor(i * CELL, y, CELL, CELL); gl.setScissorTest(true); gl.render(scene, cam); }
    scene.remove(tree);
  });
  return gl.domElement.toDataURL('image/webp', 0.9);
}
/** Прямоугольник дальнего дерева: в position.xy — место на снимке сбоку (x от −1 до 1, y от 0 до 1), остальное считает шейдер. */
function farCard(v: Variant, kind: Species) {
  const { R, H } = frame(v), g = new THREE.BufferGeometry(), n = NAMES.length, i = NAMES.indexOf(kind), at = [[-1, 0], [1, 0], [1, 1], [-1, 1]];
  g.setAttribute('position', new THREE.Float32BufferAttribute(at.flatMap(([x, y]) => [x, y, 0]), 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(at.flatMap(() => [0, 1, 0]), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(at.flatMap(() => [i / n, 0.5]), 2)); g.setAttribute('size', new THREE.Float32BufferAttribute(at.flatMap(() => [R, H, v.mid]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, H / 2, 0), H); return g;
}
/** Поворот прямоугольника к тому, кто смотрит (глаз или солнце, когда рисуется тень). С большой высоты вместо вида сбоку — вид сверху, лежащий в кроне. */
const FACE = {
  head: '#include <common>\nattribute vec3 size;',
  body: `
vec3 bbX, bbY, bbZ, bbAt; vec2 bbUv;
{ mat3 look = mat3(modelViewMatrix); vec3 root = instanceMatrix[3].xyz, D = abs(projectionMatrix[2][3]) < 0.5 ? transpose(look)[2] : normalize(-(transpose(look) * modelViewMatrix[3].xyz) - root - vec3(0.0, size.z, 0.0));
  float wide = length(instanceMatrix[0].xyz); D = normalize(vec3(dot(instanceMatrix[0].xyz, D) / wide, D.y, dot(instanceMatrix[2].xyz, D) / wide)); // в осях самого дерева
  float twin = fract(sin(dot(root.xz, vec2(12.98, 78.23))) * 437.5) < 0.5 ? -1.0 : 1.0; bool above = D.y > 0.72;
  bbX = normalize(vec3(D.z, 0.0, -D.x) + vec3(1e-5, 0.0, 0.0)); bbZ = D; bbY = above ? cross(vec3(0.0, 1.0, 0.0), bbX) : normalize(vec3(0.0, 1.0, 0.0) - D * D.y * 0.8);
  vec2 q = position.xy; bbAt = above ? vec3(0.0, size.z, 0.0) + bbX * q.x * size.x + bbY * (q.y * 2.0 - 1.0) * size.x : bbX * q.x * size.x + bbY * q.y * size.y;
  vec2 cell = vec2(q.x * twin * 0.5 + 0.5, q.y); bbUv = vec2(uv.x + (${EDGE.toFixed(5)} + cell.x * ${(1 - 2 * EDGE).toFixed(5)}) / ${NAMES.length}.0, (above ? 0.0 : 0.5) + (${EDGE.toFixed(5)} + cell.y * ${(1 - 2 * EDGE).toFixed(5)}) * 0.5); }`,
};
function farMaterials() {
  const cut = 0.48, m = new THREE.MeshStandardMaterial({ map: tex.far, color: new THREE.Color(1.28, 1.24, 1.2), alphaTest: cut, side: THREE.DoubleSide, roughness: 0.85 }), dark = new THREE.MeshDepthMaterial({ map: tex.far, alphaTest: cut, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.uniforms.uDark = TREE_LAMP.dark; // нормали расходятся из середины кроны: снимок освещён как объёмная крона
    s.vertexShader = s.vertexShader.replace('#include <common>', `${FACE.head}\nattribute vec3 lamp; varying float vLamp; uniform float uDark;`).replace('#include <beginnormal_vertex>', `${FACE.body}\nvec3 objectNormal = normalize(bbX * position.x * 0.6 + bbY * (position.y * 1.2 - 0.4) + bbZ * 0.6 + vec3(0.0, 0.35, 0.0));`).replace('#include <begin_vertex>', `vec3 transformed = bbAt; vMapUv = bbUv;\n${TREE_LAMP.vertex}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vLamp;').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${TREE_LAMP.fragment}`).replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
  };
  dark.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', FACE.head).replace('#include <begin_vertex>', `${FACE.body}\nvec3 transformed = bbAt; vMapUv = bbUv;`); };
  m.customProgramCacheKey = () => 'tree-far'; dark.customProgramCacheKey = () => 'tree-far-shadow'; return { m, dark };
}

/** Ставит деревья; возвращает функцию, которую надо звать каждый кадр. */
export function plantForest(scene: THREE.Scene, trees: Tree[], walls: SegGrid<Building>) {
  if (!data) throw new Error('Деревья ещё не загружены');
  const lib = data, bark = alive(new THREE.MeshStandardMaterial({ map: tex.bark, roughness: 1, vertexColors: true }), false), birch = alive(new THREE.MeshStandardMaterial({ map: tex.birch, roughness: 0.9, vertexColors: true }), false), leaf = LEVELS.map((l) => leafMaterial(l.cut)), far = farMaterials();
  const M = new Float32Array(trees.length * 16), C = new Float32Array(trees.length * 3), W = new Float32Array(trees.length * 3), slot = new Uint8Array(trees.length), near = lampsFor(trees.map((t) => t.p)), m = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color(), up = v3(0, 1, 0);
  interface Lot { /** ствол и листва; у дальних — один снимок */ parts: THREE.InstancedMesh[]; n: number }
  const lots: Lot[] = [], index = new Map<string, number>(), lotOf: number[][] = [], total = new Map<string, number>();
  const variant = (t: Tree, level: number) => (level > 1 ? 0 : Math.floor(hash(t.p[0] * 3.7 + t.p[1]) * lib[t.kind].length)), key = (t: Tree, level: number) => `${t.kind}:${variant(t, level)}:${level}`;
  for (const t of trees) for (let l = 0; l < 4; l++) total.set(key(t, l), (total.get(key(t, l)) ?? 0) + 1);
  // Ствол для машины — круглое препятствие: длина отрезка равна его поперечнику
  for (const t of trees) { const r = Math.max(0.05, (lib[t.kind][0].wood[0][3] / 1e4) * t.scale), p = t.p; walls.add([p[0] - r, p[1]], [p[0] + r, p[1]], { id: 0, kind: 'tree', h: 6, min: 0, outer: [p], holes: [] }, 2); }
  trees.forEach((t, i) => {
    const h = hash(t.p[0] * 1.9 + t.p[1] * 5.3), s = t.scale, w = s * (t.slim ?? 1); m.compose(v3(t.p[0], groundAt(t.p[0], t.p[1]), t.p[1]), q.setFromAxisAngle(up, h * 40), v3(w, s * (0.94 + hash(h * 99) * 0.14), w)).toArray(M, i * 16);
    const lum = 1 + hash(h * 7) * 0.26, warm = 0.93 + hash(h * 13) * 0.16; if (t.blue) c.setRGB(1.5 * lum, 1.35 * lum, 2.2 * lum); else c.setRGB(lum * warm, lum, lum * 0.95); c.toArray(C, i * 3);
    const y = 0.8 + hash(h * 31) * 0.3; W.set(t.kind === 'birch' ? [1, 1, 1] : t.kind === 'spruce' ? [0.75 * y, 0.6 * y, 0.52 * y] : t.kind === 'chestnut' || t.kind === 'maple' ? [0.8 * y, 0.77 * y, 0.74 * y] : [y, y, y], i * 3);
    lotOf.push([0, 1, 2, 3].map((l) => {
      const k = key(t, l); let n = index.get(k);
      if (n === undefined) {
        const v = lib[t.kind][variant(t, l)], cap = l === 3 ? total.get(k)! : Math.min(total.get(k)!, [260, 900, 2600][l]), mk = (g: G, mat: THREE.Material) => { const o = new THREE.InstancedMesh(g, mat, cap); o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); o.setColorAt(0, c); o.instanceColor!.setUsage(THREE.DynamicDrawUsage); g.setAttribute('lamp', new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3).setUsage(THREE.DynamicDrawUsage)); o.count = 0; o.frustumCulled = false; o.castShadow = l < CAST; o.receiveShadow = l < 3; o.userData.level = true; scene.add(o); return o; };
        n = lots.push({ parts: l === 3 ? [mk(farCard(v, t.kind), far.m)] : [mk(wood(v, l, t.kind === 'birch'), t.kind === 'birch' ? birch : bark), mk(foliage(v, l, t.kind), leaf[l])], n: 0 }) - 1; if (l === 3) lots[n].parts[0].customDepthMaterial = far.dark; index.set(k, n);
      }
      return n;
    }));
  });
  // Камеру узнаём от самой отрисовки: зеркала и отражения (near > 0,5) не в счёт, а отражение в воде ниже земли
  const eye = v3(1e9, 0, 0), from = v3(1e9, 0, 0), now = v3(); let sun: THREE.Light | undefined, was = 0;
  // Куда смотрит камера и когда последний раз рисовались зеркала: деревья вне кадра в наборы не кладутся (их три тысячи, и раньше все рисовались в каждом кадре и в тени).
  // Остаются те, что в конусе взгляда с запасом, и все ближе KEEP метров — они дают тень в кадр и видны в зеркалах; с высоты (обзор города) отсечения нет
  const look = v3(0, 0, -1), seen = v3(0, 0, -1); let mirrorAt = -1e9, wide = false;
  const probe = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, -500, 0, 0, -500, 0, 0, -500, 0], 3)), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })); probe.frustumCulled = false; probe.userData.level = true; scene.add(probe);
  probe.onBeforeRender = (_r, _s, cam) => { if (!(cam instanceof THREE.PerspectiveCamera)) return; if (cam.near <= 0.5 && cam.matrixAutoUpdate) { eye.setFromMatrixPosition(cam.matrixWorld); const e = cam.matrixWorld.elements; look.set(-e[8], -e[9], -e[10]); } else if (!(cam.parent instanceof THREE.CubeCamera)) mirrorAt = performance.now(); };
  return () => {
    wind.value = (performance.now() / 1000) % 3600;
    sun ??= scene.children.find((o): o is THREE.DirectionalLight => o instanceof THREE.DirectionalLight); const k = sun?.castShadow ? 1 : 0.6; // низкое качество — без теней
    const mirrors = performance.now() - mirrorAt < 500;
    if (eye.x > 1e8 || (now.copy(eye).distanceTo(from) < 4 && was === k && look.dot(seen) > 0.985 && mirrors === wide)) return; from.copy(eye); was = k; seen.copy(look); wide = mirrors; for (const l of lots) l.n = 0;
    const high = eye.y - groundAt(eye.x, eye.z) > 40, KEEP = wide ? 320 : SHORT ? 100 : 170;
    for (let i = 0; i < trees.length; i++) {
      const dx = M[i * 16 + 12] - eye.x, dy = M[i * 16 + 13] + 5 - eye.y, dz = M[i * 16 + 14] - eye.z, far = Math.sqrt(dx * dx + dy * dy + dz * dz), d = far / k; let l = d < RANGE[0] ? 0 : d < RANGE[1] ? 1 : d < RANGE[2] ? 2 : 3;
      // вне конуса взгляда (половина угла 66° при поле зрения до 54° по диагонали, запас 15 м на крону) и дальше KEEP — не рисуется; поворот на 10° пересобирает наборы
      if (!high && far > KEEP && dx * look.x + dy * look.y + dz * look.z < 0.407 * far - 15) { slot[i] = 3; continue; }
      let lot = lots[lotOf[i][l]]; while (lot.n >= lot.parts[0].instanceMatrix.count) lot = lots[lotOf[i][++l]]; slot[i] = l; const n = lot.n++;
      const last = lot.parts.length - 1; // последняя часть — листва или снимок целиком: у неё цвет кроны, у ствола — свой
      lot.parts.forEach((o, k) => { (o.instanceMatrix.array as Float32Array).set(M.subarray(i * 16, i * 16 + 16), n * 16); (o.instanceColor!.array as Float32Array).set((k === last ? C : W).subarray(i * 3, i * 3 + 3), n * 3); (o.geometry.attributes.lamp.array as Float32Array).set(near.subarray(i * 3, i * 3 + 3), n * 3); });
    }
    for (const lot of lots) for (const o of lot.parts) {
      o.visible = lot.n > 0; if (!lot.n) continue; const twice = lot.n === 1 && o.instanceMatrix.count > 1; o.count = twice ? 2 : lot.n;
      for (const [b, size] of [[o.instanceMatrix, 16], [o.instanceColor!, 3], [o.geometry.attributes.lamp as THREE.InstancedBufferAttribute, 3]] as const) {
        // набор из одного дерева видеокарта рисует с испорченной матрицей (полосы через экран): одиночка кладётся дважды на одно место
        if (twice) (b.array as Float32Array).copyWithin(size, 0, size); b.clearUpdateRanges(); b.addUpdateRange(0, o.count * size); b.needsUpdate = true;
      }
    }
  };
}

const pickBy = (list: [Species, number][], r: number) => { let s = r * list.reduce((a, [, w]) => a + w, 0); for (const [k, w] of list) if ((s -= w) <= 0) return k; return list[0][0]; };
/** Порода по месту: у воды — ивы, вдоль улицы — один вид на улицу, в парке и роще — куртинами. room — расстояние до ближайшей стены. */
export function chooseTree(p: V2, where: { water: number; street?: string; room: number; signal: number }): Tree {
  const [x, z] = p, r = hash(x * 7.3 + z * 1.7), patch = hash(Math.floor(x / 34) * 5.1 + Math.floor(z / 34) * 9.7), size = 0.72 + 0.4 * hash(x * 2.1 + z * 4.9);
  let kind: Species;
  if (where.water < 13) kind = pickBy([['willow', 44], ['birch', 18], ['poplar', 8], ['linden', 18], ['maple', 12]], r);
  else if (where.street !== undefined) kind = r < 0.85 ? pickBy([['linden', 48], ['chestnut', 26], ['maple', 26]], hash([...where.street].reduce((a, q) => a + q.charCodeAt(0), 0))) : pickBy([['maple', 1], ['linden', 1], ['birch', 1]], hash(r * 91));
  else { const mix: [Species, number][] = [['linden', 27], ['maple', 25], ['birch', 19], ['chestnut', 11], ['spruce', 11], ['poplar', 7]]; kind = pickBy(mix, r < 0.62 ? patch : hash(r * 57)); }
  if (where.room < 3.2) kind = where.room < 2 ? 'sapling' : pickBy([['birch', 3], ['poplar', 1]], r); // у стены широкой кроне не место
  let scale = Math.min(size, Math.max(0.45, (where.room + 0.4) / CROWN[kind])); if (where.signal < 14) scale = Math.min(scale, 0.5); // не закрывать светофор
  return { p, kind, scale, blue: kind === 'spruce' && hash(r * 33) < 0.35 };
}
