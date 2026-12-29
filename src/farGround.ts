import * as THREE from 'three';
import { freed } from './geom';
import { keyOf, note, part } from './tiles';

// Земля уложена слоями: трава, плитка, брусчатка, асфальт, островки, разметка — у каждого свой материал, и в каждом видимом квадрате
// каждый слой — отдельный вызов отрисовки (около 190 за кадр, из них 165 — дальние квадраты, где рисунок плитки и травы уже не различить).
// Здесь все слои складываются в одну сетку в порядке укладки: цвет слоя (цвет вершины × оттенок материала × средний цвет его картинки)
// записан в вершины, картинок нет. Нарезка (src/tiles.ts) режет её на те же квадраты и показывает вместо слоёв дальше LOD метров.
// Порядок треугольников внутри одного вызова видеокарта соблюдает, глубину слои не пишут — верхний слой по-прежнему ложится поверх нижнего.
// Основа (пишет глубину и утоплена на 10 см) и вода прудов (зеркальная) остаются как были.

const tones = new WeakMap<object, [number, number, number] | null>();
/** Средний цвет картинки в линейном пространстве; null — картинка ещё не пришла. */
function tone(t: THREE.Texture | null): [number, number, number] | null {
  if (!t) return [1, 1, 1];
  const src = t.source; if (tones.has(src)) return tones.get(src)!;
  const img = src.data as (CanvasImageSource & { width: number; height: number; complete?: boolean; naturalWidth?: number }) | null; let out: [number, number, number] | null = null;
  if (img && img.width > 0 && (img.complete === undefined || (img.complete && img.naturalWidth! > 0))) {
    const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(img, 0, 0, 32, 32);
    const d = g.getImageData(0, 0, 32, 32).data, lin = (v: number) => (t.colorSpace === THREE.SRGBColorSpace ? (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4) : v), sum = [0, 0, 0];
    for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) sum[k] += lin(d[i + k] / 255);
    out = [sum[0] / 1024, sum[1] / 1024, sum[2] / 1024];
  }
  tones.set(src, out); return out;
}

/**
 * Собирает «дальнюю землю» и помечает слои как ближнюю версию (userData.lod). Вызывать после drape и до tiles().
 * Если картинка какого-то слоя ещё не загрузилась, ничего не делает: земля рисуется слоями, как раньше.
 */
export function farGround(scene: THREE.Scene) {
  const layers: { m: THREE.Mesh; k: [number, number, number]; n: number; rough: number }[] = []; let total = 0;
  for (const o of scene.children) {
    const m = o as THREE.Mesh, mat = m.material as THREE.MeshStandardMaterial;
    if (!m.isMesh || !m.userData.ground || m.userData.lod || Array.isArray(mat) || !mat.isMeshStandardMaterial || mat.depthWrite || mat.transparent || !mat.vertexColors) continue;
    if (!mat.roughnessMap && mat.roughness < 0.3) continue; // вода прудов блестит — остаётся своим слоем
    const g = m.geometry, n = (g.index ? g.index.count : g.attributes.position?.count ?? 0) / 3; if (!n || !g.attributes.color || !g.attributes.normal) continue;
    m.updateMatrix(); if (!m.matrix.equals(new THREE.Matrix4())) continue;
    const t = tone(mat.map), r = tone(mat.roughnessMap); if (!t || !r) return null;
    // far — поправки материала, у которого цвет и блеск меняет ещё и свой шейдер (асфальт: src/asphalt.ts)
    const far = (mat.userData.far ?? { tone: 1, rough: 1 }) as { tone: number; rough: number };
    layers.push({ m, k: [t[0] * mat.color.r * far.tone, t[1] * mat.color.g * far.tone, t[2] * mat.color.b * far.tone], n, rough: Math.min(1, mat.roughness * (mat.roughnessMap ? r[1] : 1) * far.rough) }); total += n;
  }
  if (layers.length < 2) return null;
  // Всё, что в общую сетку не вошло (основа, трафарет реки), режется вдвое крупнее: это редкие сетки, вызовов от них больше, чем пользы от отсечения
  for (const o of scene.children) if (o.userData.ground && !layers.some((l) => l.m === o)) o.userData.coarse = true;
  layers.sort((a, b) => a.m.renderOrder - b.m.renderOrder);
  const like = layers[0].m.material as THREE.MeshStandardMaterial;
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, depthWrite: false, stencilWrite: like.stencilWrite, stencilRef: like.stencilRef, stencilFunc: like.stencilFunc });
  // Шероховатость у каждого слоя своя (асфальт под скользящим взглядом светлее плитки): она записана в вершины
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float rough; varying float vRough;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRough = rough;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vRough;').replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = vRough;');
  };
  // Родитель квадратов. live — общая нарезка его не трогает: квадраты собираются здесь же, по одному,
  // без общей копии всех слоёв (она занимала 40 МБ на пике загрузки, и телефону их не хватало)
  const root = new THREE.Mesh(new THREE.BufferGeometry(), mat); root.name = 'дальняя земля'; root.userData = { ground: true, level: true, live: true }; root.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, -1e6, 0), 0); scene.add(root);
  // Треугольники каждого слоя — по квадратам, где лежит их середина (так же, как режет tiles())
  const lists = new Map<number, number[][]>();
  layers.forEach(({ m, n }, li) => {
    const g = m.geometry, p = g.attributes.position, idx = g.index;
    for (let t = 0; t < n; t++) {
      const a = idx ? idx.getX(t * 3) : t * 3, b = idx ? idx.getX(t * 3 + 1) : t * 3 + 1, c = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
      const key = keyOf((p.getX(a) + p.getX(b) + p.getX(c)) / 3, (p.getZ(a) + p.getZ(b) + p.getZ(c)) / 3);
      let per = lists.get(key); if (!per) lists.set(key, (per = layers.map(() => []))); per[li].push(t);
    }
    m.userData.lod = 'near';
  });
  let made = 0;
  for (const [key, per] of lists) {
    const count = per.reduce((s, l) => s + l.length, 0), P = new Float32Array(count * 9), N = new Float32Array(count * 9), K = new Float32Array(count * 9), R = new Float32Array(count * 3); let w = 0;
    per.forEach((list, li) => {
      const { m, k, rough } = layers[li], g = m.geometry, p = g.attributes.position, nor = g.attributes.normal, col = g.attributes.color, idx = g.index;
      for (const t of list) for (let c = 0; c < 3; c++) {
        const v = idx ? idx.getX(t * 3 + c) : t * 3 + c;
        P[w] = p.getX(v); P[w + 1] = p.getY(v); P[w + 2] = p.getZ(v); N[w] = nor.getX(v); N[w + 1] = nor.getY(v); N[w + 2] = nor.getZ(v);
        K[w] = col.getX(v) * k[0]; K[w + 1] = col.getY(v) * k[1]; K[w + 2] = col.getZ(v) * k[2]; R[w / 3] = rough; w += 3;
      }
    });
    const raw = new THREE.BufferGeometry(); raw.setAttribute('position', new THREE.BufferAttribute(P, 3)); raw.setAttribute('normal', new THREE.BufferAttribute(N, 3)); raw.setAttribute('color', new THREE.BufferAttribute(K, 3)); raw.setAttribute('rough', new THREE.BufferAttribute(R, 1));
    const all = new Uint32Array(count); for (let i = 0; i < count; i++) all[i] = i;
    const out = part(raw, all, (t, c) => t * 3 + c), tile = new THREE.Mesh(out, mat); for (const a of [P, N, K, R, all]) freed(a);
    tile.renderOrder = layers[0].m.renderOrder; tile.receiveShadow = true; tile.matrixAutoUpdate = false; tile.userData = { ground: true, level: true, tile: true, lod: 'far' };
    root.add(tile); note(tile, out.boundingSphere!, 'far', key); made++;
  }
  return { layers: layers.length, triangles: total, squares: made };
}
