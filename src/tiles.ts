import * as THREE from 'three';

// Город собран в сетки «по материалу»: одна сетка тянется на весь район, и видеокарта рисует её целиком,
// даже когда в кадре один перекрёсток. Здесь большие неподвижные сетки режутся на квадраты SIZE × SIZE метров:
// квадраты за спиной и за краем кадра (и за краем карты теней) отбрасываются сами.
// Исходная сетка остаётся на месте пустой, квадраты — её дети: кто прячет или показывает её целиком, продолжает работать.
const SIZE = 250, MIN = 3000;

export function tiles(scene: THREE.Scene, skip: THREE.Object3D[] = []) {
  const big: THREE.Mesh[] = [];
  const walk = (o: THREE.Object3D) => {
    if (skip.includes(o)) return;
    const m = o as THREE.Mesh;
    if (m.isMesh && !(m as unknown as THREE.InstancedMesh).isInstancedMesh && !(m as unknown as THREE.SkinnedMesh).isSkinnedMesh && !Array.isArray(m.material) && !m.geometry.morphAttributes.position && m.geometry.attributes.position) {
      const g = m.geometry, n = (g.index ? g.index.count : g.attributes.position.count) / 3;
      if (n >= MIN) { g.computeBoundingBox(); const b = g.boundingBox!; if (Math.max(b.max.x - b.min.x, b.max.z - b.min.z) > SIZE * 1.6) big.push(m); }
    }
    for (const c of o.children) walk(c);
  };
  walk(scene);
  let made = 0;
  for (const m of big) {
    const g = m.geometry, pos = g.attributes.position as THREE.BufferAttribute, idx = g.index, n = (idx ? idx.count : pos.count) / 3;
    const at = (t: number, k: number) => (idx ? idx.getX(t * 3 + k) : t * 3 + k);
    // треугольник — в квадрат, где лежит его середина
    const cells = new Map<number, number[]>();
    for (let t = 0; t < n; t++) {
      const a = at(t, 0), b = at(t, 1), c = at(t, 2);
      const x = (pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3, z = (pos.getZ(a) + pos.getZ(b) + pos.getZ(c)) / 3;
      const key = (Math.floor(x / SIZE) + 512) * 1024 + Math.floor(z / SIZE) + 512;
      let list = cells.get(key); if (!list) cells.set(key, (list = [])); list.push(t);
    }
    if (cells.size < 2) continue;
    // мелкие остатки — в один общий кусок, чтобы не плодить вызовы отрисовки
    const parts: number[][] = [], rest: number[] = [];
    for (const list of cells.values()) if (list.length < 150) rest.push(...list); else parts.push(list);
    if (rest.length) parts.push(rest);
    const names = Object.keys(g.attributes);
    for (const list of parts) {
      const out = new THREE.BufferGeometry(), remap = new Map<number, number>(), order: number[] = [], index = new Uint32Array(list.length * 3);
      for (let i = 0; i < list.length; i++) for (let k = 0; k < 3; k++) {
        const v = at(list[i], k); let w = remap.get(v);
        if (w === undefined) { w = order.length; remap.set(v, w); order.push(v); }
        index[i * 3 + k] = w;
      }
      for (const name of names) {
        const src = g.attributes[name] as THREE.BufferAttribute, size = src.itemSize, from = src.array;
        const to = new (from.constructor as { new (n: number): THREE.TypedArray })(order.length * size);
        for (let i = 0; i < order.length; i++) for (let k = 0; k < size; k++) to[i * size + k] = from[order[i] * size + k];
        out.setAttribute(name, new THREE.BufferAttribute(to, size, src.normalized));
      }
      if (idx) out.setIndex(order.length > 65535 ? new THREE.BufferAttribute(index, 1) : new THREE.BufferAttribute(Uint16Array.from(index), 1));
      out.computeBoundingSphere(); out.computeBoundingBox();
      const tile = new THREE.Mesh(out, m.material);
      tile.castShadow = m.castShadow; tile.receiveShadow = m.receiveShadow; tile.renderOrder = m.renderOrder; tile.layers.mask = m.layers.mask;
      tile.onBeforeRender = m.onBeforeRender; tile.onAfterRender = m.onAfterRender; tile.customDepthMaterial = m.customDepthMaterial; tile.customDistanceMaterial = m.customDistanceMaterial;
      tile.userData = m.userData; tile.matrixAutoUpdate = false;
      m.add(tile); made++;
    }
    g.dispose(); m.geometry = new THREE.BufferGeometry(); m.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, -1e6, 0), 0);
    m.castShadow = false;
  }
  return { split: big.length, made };
}
