import * as THREE from 'three';
import { freed } from './geom';
import { SHORT } from './device';
import { weather } from './asphalt';

// Город собран в сетки «по материалу»: одна сетка тянется на весь район, и видеокарта рисовала её целиком,
// даже когда в кадре один перекрёсток. Здесь большие неподвижные сетки и наборы одинаковых предметов режутся
// на квадраты SIZE × SIZE метров: квадраты за спиной, за краем кадра и за краем карты теней отбрасываются сами.
// Исходная сетка остаётся на месте пустой, квадраты — её дети: кто прячет или показывает её целиком, продолжает работать.
// Заодно одинаковые вершины соседних треугольников склеиваются в одну (памяти в 2–4 раза меньше),
// а копия геометрии в памяти страницы освобождается, как только данные ушли в видеокарту.
/** Сторона квадрата, м. */
export const SIZE = 250;
const MIN = 3000;
/** Все квадраты: середина и радиус — для отсечения по дальности. */
const cells: { o: THREE.Object3D; c: THREE.Vector3; r: number; lod?: 'near' | 'far'; x: number; z: number; ground?: boolean }[] = [];
/**
 * Две версии одного и того же (дома вблизи и вдали): сетка с userData.lod = 'near' рисуется, пока середина её квадрата ближе LOD метров от глаза,
 * сетка с userData.lod = 'far' — когда дальше. Решает середина квадрата сетки, а не самой сетки: обе версии переключаются в один и тот же миг.
 */
export const LOD = 320;
/**
 * Телефон: подробная версия домов не строится вовсе, вместо неё везде дальняя (те же стены, окна и цвета без мелкого рельефа).
 * Подробные фасады — это миллион треугольников и около 130 МБ при загрузке; на экране телефона разница почти не видна, а вкладку из-за памяти закрывало.
 * Проверить на компьютере: ?touch или ?houses=far; вернуть подробные на телефоне: ?houses=full.
 */
const asked = new URLSearchParams(location.search);
export const FAR_ONLY = asked.get('houses') === 'far' || (asked.get('houses') !== 'full' && (asked.has('touch') || matchMedia('(pointer: coarse)').matches));
/**
 * Тень от упрощённой версии дома (31.12.2026): рядом с машиной дом рисуется подробным, а тень отбрасывает его дальняя версия —
 * силуэт тот же, а треугольников в девять раз меньше (на площади Победы подробные фасады давали 375 тыс. из 0,97 млн прохода теней).
 * Дальняя версия ближнего квадрата лежит на слое SHADOW_LAYER: основная камера, зеркала и отражения его не видят,
 * а камера света видит (в src/main.ts ей включён этот слой). `?shadow=full` — как было: тень от подробной версии.
 */
export const SHADOW_LAYER = 1, LITE_SHADOW = asked.get('shadow') !== 'full' && !FAR_ONLY;

/**
 * Компактные вершины: направление поверхности (нормаль) хранится не тремя числами по 4 байта, а четырьмя байтами на вершину
 * (три числа от −127 до 127 и пустой байт: шаг в 4 байта — то, что видеокарты телефонов читают напрямую), цвет — четырьмя числами по 2 байта.
 * Свету и цвету хватает такой точности. Всё, что копит Mesher (src/geom.ts), упаковано с самого начала; здесь доупаковывается остальное
 * (сетки из готовых фигур движка). ?pack=0 выключает только эту доупаковку.
 */
const PACK = asked.get('pack') !== '0';
function packed(from: Float32Array, count: number, at: (v: number) => number = (v) => v) {
  const to = new Int8Array(count * 4);
  for (let v = 0; v < count; v++) { const o = at(v) * 3; for (let k = 0; k < 3; k++) to[v * 4 + k] = Math.round(Math.max(-1, Math.min(1, from[o + k])) * 127); }
  const made = new THREE.BufferAttribute(to, 4, true); (made as unknown as { own: boolean }).own = true; return made;
}
/** Цвет вершины — четыре числа по 2 байта (красный, зелёный, синий, полная непрозрачность) вместо трёх по 4. Только если все значения лежат от 0 до 1. */
const inUnit = (a: Float32Array) => { for (let i = 0; i < a.length; i++) if (!(a[i] >= 0 && a[i] <= 1)) return false; return true; };
function packedColor(from: Float32Array, count: number, at: (v: number) => number = (v) => v) {
  const to = new Uint16Array(count * 4);
  for (let v = 0; v < count; v++) { const o = at(v) * 3; for (let k = 0; k < 3; k++) to[v * 4 + k] = Math.round(from[o + k] * 65535); to[v * 4 + 3] = 65535; }
  const made = new THREE.BufferAttribute(to, 4, true); (made as unknown as { own: boolean }).own = true; return made;
}
/** Упаковывает нормали сетки, которая не режется на квадраты. sole — её массивом больше никто не пользуется, старый можно освободить сразу. */
const done = new WeakSet<THREE.BufferGeometry>();
function pack(g: THREE.BufferGeometry, sole: (a: THREE.TypedArray) => boolean) {
  if (!PACK || done.has(g)) return; done.add(g);
  const n = g.attributes.normal as THREE.BufferAttribute | undefined;
  if (n && n.array instanceof Float32Array && n.itemSize === 3 && n.usage === THREE.StaticDrawUsage && !(n as unknown as { isInterleavedBufferAttribute?: boolean }).isInterleavedBufferAttribute) { const old = n.array; g.setAttribute('normal', packed(old, n.count)); if (sole(old)) freed(old); }
  const c = g.attributes.color as THREE.BufferAttribute | undefined;
  if (c && c.array instanceof Float32Array && c.itemSize === 3 && c.usage === THREE.StaticDrawUsage && inUnit(c.array)) { const was = c.array; g.setAttribute('color', packedColor(was, c.count)); if (sole(was)) freed(was); }
}

function drop(this: THREE.BufferAttribute) { const a = this as unknown as { array: THREE.TypedArray | null; bytes?: number; own?: boolean }; a.bytes = a.array!.byteLength; if (a.own) freed(a.array); a.array = null; } // bytes — для замера нагрузки (tools/check/perf.mjs)
/** Копия в памяти страницы больше не нужна, когда данные ушли в видеокарту. Границы посчитаны заранее. */
export function release(g: THREE.BufferGeometry) {
  if (!g.boundingSphere) g.computeBoundingSphere(); if (!g.boundingBox) g.computeBoundingBox();
  for (const k in g.attributes) { const a = g.attributes[k] as THREE.BufferAttribute; if (!(a as unknown as { isInterleavedBufferAttribute?: boolean }).isInterleavedBufferAttribute && a.usage === THREE.StaticDrawUsage) a.onUpload(drop); }
  if (g.index) g.index.onUpload(drop);
}
export const keyOf = (x: number, z: number, size = SIZE) => (Math.floor(x / size) + 512) * 1024 + Math.floor(z / size) + 512;
const inherit = (tile: THREE.Mesh, m: THREE.Mesh) => {
  tile.castShadow = m.castShadow; tile.receiveShadow = m.receiveShadow; tile.renderOrder = m.renderOrder; tile.layers.mask = m.layers.mask;
  tile.onBeforeRender = m.onBeforeRender; tile.onAfterRender = m.onAfterRender; tile.customDepthMaterial = m.customDepthMaterial; tile.customDistanceMaterial = m.customDistanceMaterial;
  tile.userData = { ...m.userData, tile: true }; tile.matrixAutoUpdate = false;
};
export const note = (o: THREE.Object3D, s: THREE.Sphere, lod?: 'near' | 'far', key = 0) => cells.push({ o, c: s.center.clone(), r: s.radius, lod, x: (Math.floor(key / 1024) - 512 + 0.5) * SIZE, z: ((key % 1024) - 512 + 0.5) * SIZE, ground: !!o.userData.ground });

/** Сетка из треугольников list: одинаковые вершины склеены, индекс короткий, если хватает. */
export function part(g: THREE.BufferGeometry, list: number[] | Uint32Array, at: (t: number, k: number) => number) {
  const names = Object.keys(g.attributes), src = names.map((n) => g.attributes[n] as THREE.BufferAttribute), n = list.length * 3;
  // Склеивать можно, если данные каждой вершины в каждом атрибуте занимают целое число «слов» по 4 байта: обычные числа (4 байта каждое),
  // упакованные нормали (4 байта на вершину), упакованные цвета (8 байт на вершину)
  const worded = (a: THREE.BufferAttribute) => { const arr = a.array, bytes = a.itemSize * arr.BYTES_PER_ELEMENT; return !(a as unknown as { isInterleavedBufferAttribute?: boolean }).isInterleavedBufferAttribute && bytes % 4 === 0 && arr.byteOffset % 4 === 0 && arr.byteLength % 4 === 0; };
  const plain = src.every(worded);
  const index = new Uint32Array(n), order = new Uint32Array(n); let count = 0;
  if (plain) {
    // Склейка по содержимому: вершина — её слова во всех атрибутах подряд; таблица с открытой адресацией
    const words = src.map((a) => new Uint32Array(a.array.buffer, a.array.byteOffset, a.array.byteLength >> 2)), sizes = src.map((a) => (a.itemSize * a.array.BYTES_PER_ELEMENT) >> 2);
    let cap = 16; while (cap < n * 2) cap *= 2; const table = new Int32Array(cap).fill(-1), mask = cap - 1;
    for (let i = 0; i < list.length; i++) for (let k = 0; k < 3; k++) {
      const v = at(list[i], k); let h = 0x811c9dc5;
      for (let a = 0; a < words.length; a++) { const w = words[a], s = sizes[a], o = v * s; for (let j = 0; j < s; j++) h = Math.imul(h ^ w[o + j], 0x01000193); }
      let slot = (h ^ (h >>> 15)) & mask, found = -1;
      for (;;) {
        const e = table[slot]; if (e < 0) break;
        const u = order[e]; let same = true;
        for (let a = 0; a < words.length && same; a++) { const w = words[a], s = sizes[a], o1 = v * s, o2 = u * s; for (let j = 0; j < s; j++) if (w[o1 + j] !== w[o2 + j]) { same = false; break; } }
        if (same) { found = e; break; }
        slot = (slot + 1) & mask;
      }
      if (found < 0) { found = count; order[count++] = v; table[slot] = found; }
      index[i * 3 + k] = found;
    }
  } else {
    const remap = new Map<number, number>();
    for (let i = 0; i < list.length; i++) for (let k = 0; k < 3; k++) { const v = at(list[i], k); let w = remap.get(v); if (w === undefined) { w = count; remap.set(v, w); order[count++] = v; } index[i * 3 + k] = w; }
  }
  const out = new THREE.BufferGeometry();
  src.forEach((a, i) => {
    const size = a.itemSize, from = a.array;
    if (PACK && names[i] === 'normal' && size === 3 && from instanceof Float32Array) { out.setAttribute('normal', packed(from, count, (v) => order[v])); return; }
    if (PACK && names[i] === 'color' && size === 3 && from instanceof Float32Array && inUnit(from)) { out.setAttribute('color', packedColor(from, count, (v) => order[v])); return; }
    const to = new (from.constructor as { new (n: number): THREE.TypedArray })(count * size);
    for (let v = 0; v < count; v++) { const o = order[v] * size; for (let k = 0; k < size; k++) to[v * size + k] = from[o + k]; }
    const made = new THREE.BufferAttribute(to, size, a.normalized); (made as unknown as { own: boolean }).own = true; out.setAttribute(names[i], made);
  });
  if (plain || g.index) { const short = count <= 65535, made = new THREE.BufferAttribute(short ? Uint16Array.from(index) : index, 1); (made as unknown as { own: boolean }).own = true; out.setIndex(made); if (short) freed(index); }
  // иначе — без склейки и без индекса: исходная сетка шла тройками, порядок уже верный
  else freed(index);
  freed(order);
  out.computeBoundingSphere(); out.computeBoundingBox(); release(out);
  return out;
}

export function tiles(scene: THREE.Scene, skip: THREE.Object3D[] = []) {
  const t0 = performance.now(), big: THREE.Mesh[] = [], sets: THREE.InstancedMesh[] = [], small: THREE.Mesh[] = [];
  // Сколько раз каждая память массива встречается в сцене: исходник большой сетки освобождается сразу, только если им владеет она одна
  const users = new Map<ArrayBufferLike, number>();
  scene.traverse((o) => { const g = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined; if (!g || !g.attributes) return; for (const a of [...Object.values(g.attributes), g.index]) { const arr = (a as THREE.BufferAttribute | null)?.array; if (arr) users.set(arr.buffer, (users.get(arr.buffer) ?? 0) + 1); } });
  // Телефон (SHORT): мелкие повторяемые предметы (вазоны, столбики, цветы — меньше 3 м в поперечнике) тень не дают.
  // Каждый из них — до 4 тыс. треугольников, а набор попадает в проход теней целиком, как только его край задел квадрат тени
  if (SHORT) scene.traverse((o) => { const i = o as THREE.InstancedMesh; if (!i.isInstancedMesh || !i.castShadow || skip.includes(o)) return; if (!i.geometry.boundingSphere) i.geometry.computeBoundingSphere(); if (i.geometry.boundingSphere!.radius < 1.6) i.castShadow = false; });
  const walk = (o: THREE.Object3D) => {
    if (skip.includes(o) || o.userData.live) return;
    const m = o as THREE.Mesh, inst = o as THREE.InstancedMesh;
    if (inst.isInstancedMesh) { if (inst.frustumCulled && inst.count >= 12) sets.push(inst); }
    else if (m.isMesh && !(m as unknown as THREE.SkinnedMesh).isSkinnedMesh && !Array.isArray(m.material) && !m.geometry.morphAttributes.position && m.geometry.attributes.position) {
      const g = m.geometry, n = (g.index ? g.index.count : g.attributes.position.count) / 3;
      g.computeBoundingBox(); const b = g.boundingBox!;
      if (m.userData.lod || (n >= MIN && Math.max(b.max.x - b.min.x, b.max.z - b.min.z) > SIZE * 1.6)) big.push(m); else small.push(m);
    }
    for (const c of o.children) walk(c);
  };
  walk(scene);
  let made = 0, before = 0, after = 0;
  for (const m of big) {
    const g = m.geometry, pos = g.attributes.position as THREE.BufferAttribute, idx = g.index, n = (idx ? idx.count : pos.count) / 3;
    const ia = idx ? idx.array : null, at = (t: number, k: number) => (ia ? ia[t * 3 + k] : t * 3 + k);
    // треугольник — в квадрат, где лежит его середина
    // userData.coarse — квадраты вдвое крупнее: для редкой сетки (основа земли — 2 тыс. треугольников на квадрат) вызов отрисовки дороже лишних треугольников
    const lists = new Map<number, number[]>(), p = pos.array as Float32Array, step = pos.itemSize, size = m.userData.coarse && !m.userData.lod ? SIZE * 2 : SIZE;
    for (let t = 0; t < n; t++) {
      const a = at(t, 0) * step, b = at(t, 1) * step, c = at(t, 2) * step;
      const key = keyOf((p[a] + p[b] + p[c]) / 3, (p[a + 2] + p[b + 2] + p[c + 2]) / 3, size);
      let list = lists.get(key); if (!list) lists.set(key, (list = [])); list.push(t);
    }
    // мелкие остатки — в один общий кусок, чтобы не плодить вызовы отрисовки
    const parts: [number[], number][] = [], rest: number[] = [], lod = m.userData.lod as 'near' | 'far' | undefined;
    for (const [key, list] of lists) if (!lod && list.length < 150 && lists.size > 1) rest.push(...list); else parts.push([list, key]);
    if (rest.length) parts.push([rest, 0]);
    before += pos.count;
    for (const [list, key] of parts) {
      const out = part(g, list, at), tile = new THREE.Mesh(out, m.material); inherit(tile, m);
      m.add(tile); note(tile, out.boundingSphere!, lod, key); made++; after += out.attributes.position.count;
    }
    for (const a of [...Object.values(g.attributes), idx]) { const arr = (a as THREE.BufferAttribute | null)?.array; if (arr && users.get(arr.buffer) === 1) freed(arr); }
    g.dispose(); m.geometry = new THREE.BufferGeometry(); m.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, -1e6, 0), 0);
    m.castShadow = false;
  }
  // Наборы одинаковых предметов (столбы, ограждения, вазоны): экземпляры — по квадратам. Наборы, которые меняются на ходу, помечены userData.live и сюда не попадают
  let split = 0;
  for (const s of sets) {
    const lists = new Map<number, number[]>(), e = s.instanceMatrix.array as Float32Array;
    for (let i = 0; i < s.count; i++) { const key = keyOf(e[i * 16 + 12], e[i * 16 + 14]); let list = lists.get(key); if (!list) lists.set(key, (list = [])); list.push(i); }
    if (lists.size < 2) continue;
    const g = s.geometry, own = Object.keys(g.attributes).filter((k) => (g.attributes[k] as THREE.InstancedBufferAttribute).isInstancedBufferAttribute);
    if (!g.boundingBox) g.computeBoundingBox(); if (!g.boundingSphere) g.computeBoundingSphere();
    for (const only of lists.values()) {
      // набор из одного экземпляра видеокарта этой машины рисует с испорченной матрицей (полосы через весь экран): одиночка кладётся дважды на одно место
      const list = only.length === 1 ? [only[0], only[0]] : only; let geo = g;
      if (own.length) { // у набора свои числа на каждый экземпляр (свет от фонарей): общие данные остаются общими, свои — режутся
        geo = new THREE.BufferGeometry(); geo.index = g.index; Object.assign(geo.attributes, g.attributes); geo.boundingBox = g.boundingBox; geo.boundingSphere = g.boundingSphere;
        for (const k of own) { const a = g.attributes[k] as THREE.InstancedBufferAttribute, size = a.itemSize, to = new (a.array.constructor as { new (n: number): THREE.TypedArray })(list.length * size); list.forEach((i, j) => { for (let q = 0; q < size; q++) to[j * size + q] = a.array[i * size + q]; }); geo.setAttribute(k, new THREE.InstancedBufferAttribute(to, size, a.normalized, a.meshPerAttribute)); }
      }
      const tile = new THREE.InstancedMesh(geo, s.material, list.length); inherit(tile, s);
      list.forEach((i, j) => { (tile.instanceMatrix.array as Float32Array).set(e.subarray(i * 16, i * 16 + 16), j * 16); });
      if (s.instanceColor) { const c = s.instanceColor.array as Float32Array; tile.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 3), 3); list.forEach((i, j) => { (tile.instanceColor!.array as Float32Array).set(c.subarray(i * 3, i * 3 + 3), j * 3); }); }
      tile.computeBoundingSphere(); s.add(tile); note(tile, tile.boundingSphere!); made++;
    }
    s.count = 0; s.castShadow = false; split++;
  }
  for (const m of small) { pack(m.geometry, (arr) => users.get(arr.buffer) === 1); release(m.geometry); }
  calm(scene);
  return { split: big.length, sets: split, made, vertices: `${before} → ${after}`, ms: Math.round(performance.now() - t0) };
}

/** Квадраты целиком за туманом не рисуются вовсе (и в тени, и в зеркалах); из двух версий (userData.lod) рисуется одна — по расстоянию. */
let warm = false; // первые кадры: обе версии уходят в видеокарту, копия в памяти страницы освобождается, и подмена потом идёт без рывка
export function cullTiles(eye: THREE.Vector3, far: number, focus: THREE.Vector3 = eye) {
  // Дома на телефоне (FAR_ONLY) — всегда дальняя версия. Земля: вблизи слои, вдали одна сетка (src/farGround.ts);
  // после дождя — слоями везде: мокрый блеск асфальта рисует только его собственный материал
  const wet = weather.wet.value > 0;
  for (const t of cells) {
    let show = Math.hypot(t.c.x - eye.x, t.c.z - eye.z) - t.r < far;
    if (show && t.lod && !warm && (t.ground || !FAR_ONLY)) {
      const close = (t.ground && wet) || Math.hypot(t.x - focus.x, t.z - focus.z) < LOD;
      if (LITE_SHADOW && !t.ground) { // дом: вблизи подробная версия в кадре и дальняя — только в тени
        // у части дальних версий тень выключена (вдали она не нужна): на слое «только тень» она включается, иначе ближний дом остался бы без тени
        const m = t.o as THREE.Mesh;
        if (t.lod === 'near') { show = close; m.castShadow = false; } else {
          m.userData.cast ??= m.castShadow; m.layers.set(close ? SHADOW_LAYER : 0); m.castShadow = close || m.userData.cast;
          // В карту теней идут задние грани упрощённой версии. Её передняя стена плоская, а у подробной версии стёкла утоплены:
          // плоская копия затеняла их, и рисунок светлых и тёмных окон менялся (1–2 % точек кадра на типовых домах).
          // Задняя сторона дома даёт ту же тень на землю, а освещённый фасад копия больше не затеняет.
          if (!m.userData.back) { m.userData.back = true; for (const k of Array.isArray(m.material) ? m.material : [m.material]) k.shadowSide = THREE.BackSide; }
        }
      } else show = close === (t.lod === 'near');
    }
    t.o.visible = show;
  }
}
/**
 * Первые кадры рисуют всё подряд, без отсечения по кадру: данные уходят в видеокарту и шейдеры собираются сразу,
 * а не рывками, когда предмет впервые попадает в кадр или в тень при езде.
 */
const culled = new Map<THREE.Object3D, boolean>();
export function warmAll(scene: THREE.Scene, on: boolean) {
  warm = on;
  // пустые сетки-родители квадратов не трогаем: без отсечения движок стал бы собирать для них шейдер «без нормалей», а его добавки ночного света не собираются
  if (on) scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && o.frustumCulled && m.geometry.attributes.position && !(m as unknown as THREE.InstancedMesh & { count: number }).isInstancedMesh || ((m as unknown as THREE.InstancedMesh).isInstancedMesh && o.frustumCulled && (m as unknown as THREE.InstancedMesh).count > 0)) { culled.set(o, true); o.frustumCulled = false; } });
  else { for (const o of culled.keys()) o.frustumCulled = true; culled.clear(); }
}

/**
 * Один материал на сетке и на наборе экземпляров (или на предметах с тенью и без) заставляет движок заново подбирать ему программу
 * при каждой смене вида предмета — до полутора сотен раз за кадр (4 мс). Порядок отрисовки сдвигается на тысячные доли,
 * чтобы предметы одного вида шли подряд: смен остаётся по одной на вид. Прозрачные не трогаем — у них порядок значит.
 */
function calm(scene: THREE.Scene) {
  const kinds = new Map<THREE.Material, Map<string, THREE.Mesh[]>>();
  scene.traverse((o) => {
    const m = o as THREE.Mesh; if (!m.isMesh || Array.isArray(m.material) || m.material.transparent || !m.geometry.attributes.position) return;
    const inst = o as THREE.InstancedMesh, g = m.geometry, kind = `${inst.isInstancedMesh ? (inst.instanceColor ? 2 : 1) : 0}${m.receiveShadow ? 1 : 0}${g.attributes.color?.itemSize === 4 ? 1 : 0}${g.attributes.tangent ? 1 : 0}`;
    let k = kinds.get(m.material); if (!k) kinds.set(m.material, (k = new Map())); let list = k.get(kind); if (!list) k.set(kind, (list = [])); list.push(m);
  });
  for (const k of kinds.values()) if (k.size > 1) [...k.keys()].sort().forEach((kind, i) => { for (const m of k.get(kind)!) m.renderOrder += i * 0.001; });
}
