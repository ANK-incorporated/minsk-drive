import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export interface CarModel {
  root: THREE.Group; wheels: { pivot: THREE.Group; roll: THREE.Object3D; front: boolean }[]; radius: number;
  head: THREE.MeshStandardMaterial | null; brake: THREE.MeshStandardMaterial | null;
  /** Глаза водителя (место по центру салона) и рулевая колонка: вращается вокруг своей оси y. */
  eye: THREE.Vector3; steering: { node: THREE.Object3D; base: THREE.Quaternion } | null;
}

const m0 = (mesh: THREE.Mesh) => [mesh.material].flat()[0] as THREE.MeshStandardMaterial;
/** Номерной знак в белорусском формате, номер вымышленный. */
function plate() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128; const g = c.getContext('2d')!;
  g.fillStyle = '#f4f4f1'; g.fillRect(0, 0, 512, 128); g.strokeStyle = '#111'; g.lineWidth = 6; g.strokeRect(5, 5, 502, 118);
  g.fillStyle = '#c8313e'; g.fillRect(18, 34, 44, 30); g.fillStyle = '#2f8f46'; g.fillRect(18, 64, 44, 15); g.fillStyle = '#111'; g.font = 'bold 20px Arial, sans-serif'; g.fillText('BY', 24, 104);
  g.font = 'bold 86px Arial, sans-serif'; g.textBaseline = 'middle'; g.fillText('2026 MD-7', 78, 68);
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

/** Какую машину показать: X1 по умолчанию, ?car=concept — концепт-кар из образцов Khronos. */
export const carKind = () => (new URLSearchParams(location.search).get('car') === 'concept' ? 'concept' : 'x1');

/**
 * Модели машин, нос смотрит в +z:
 *  x1 — «BMW X1 2013», автор Merc_TV (Sketchfab), CC BY 4.0; колёса отделены скриптом tools/blender/prepare-x1.py;
 *  concept — «Car Concept», Eric Chadwick, Darmstadt Graphics Group GmbH, CC BY 4.0.
 */
export async function loadCarModel(): Promise<CarModel> {
  const x1 = carKind() === 'x1';
  const gltf = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/${x1 ? 'bmw-x1/x1.glb' : 'car-concept/CarConcept.glb'}`);
  const root = new THREE.Group(); root.add(gltf.scene); root.updateMatrixWorld(true);
  const mats = new Map<string, THREE.MeshStandardMaterial>();
  // В исходнике X1 материалы — просто цвета без блеска. Задаём их заново по назначению
  const paint = new THREE.MeshPhysicalMaterial({ name: 'Paint', color: 0x0a2f7a, metalness: 0.75, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.06 });
  const look: Record<string, (m: THREE.MeshStandardMaterial) => void> = {
    Material_8: (m) => { Object.assign(m, { transparent: true, opacity: 0.28, roughness: 0.04, metalness: 0, depthWrite: false }); m.color.set(0x1a262e); }, // стёкла
    Material_1: (m) => { m.color.set(0xc9cdd1); m.metalness = 0.95; m.roughness = 0.22; }, Material_15: (m) => { m.color.set(0xc9cdd1); m.metalness = 0.95; m.roughness = 0.22; }, // диски, хром
    Material_4: (m) => { m.color.set(0x0c0d0e); m.roughness = 0.85; }, Material_18: (m) => { m.color.set(0x0c0d0e); m.roughness = 0.9; }, // пластик, резина
    Material_9: (m) => { m.color.set(0x7a0a0a); m.emissive.set(0xff1a10); m.emissiveIntensity = 0.15; m.transparent = false; m.opacity = 1; m.roughness = 0.25; }, // задние фонари
    Material_13: (m) => { m.color.set(0x5a0808); m.roughness = 0.3; },
    Material_6: (m) => { m.color.set(0xffffff); m.emissive.set(0xfff4d8); m.emissiveIntensity = 0.7; }, Material_5: (m) => { m.color.set(0xdfe3e6); m.metalness = 0.9; m.roughness = 0.15; }, // фары
    Material_2: (m) => { m.roughness = 0.9; }, Material_3: (m) => { m.roughness = 0.75; },
    // Эмблемы марки убраны: сайт публичный. Чтобы вернуть, удалите три строки ниже
    Material_14: (m) => { m.map = null; m.color.set(0x8f9498); m.metalness = 0.9; m.roughness = 0.3; },
    Material_16: (m) => { m.color.set(0x8f9498); m.metalness = 0.9; m.roughness = 0.3; }, Material_17: (m) => { m.color.set(0x8f9498); m.metalness = 0.9; m.roughness = 0.3; },
    Material_10: (m) => { m.map = plate(); m.color.set(0xffffff); },
  };
  gltf.scene.traverse((o) => {
    const mesh = o as THREE.Mesh; if (!mesh.isMesh) return;
    mesh.castShadow = true; mesh.receiveShadow = true;
    if (x1 && m0(mesh).name === 'Material_0') mesh.material = paint; // кузов: синий металлик под лаком
    if (x1 && /^Wheel/.test(mesh.parent?.name ?? mesh.name) && m0(mesh).name === 'Material_7') mesh.material = (mats.get('tyre') ?? mats.set('tyre', new THREE.MeshStandardMaterial({ name: 'tyre', color: 0x0c0d0e, roughness: 0.9 })).get('tyre'))!;
    for (const m of [mesh.material].flat() as THREE.MeshStandardMaterial[]) {
      if (!mats.has(m.name)) { mats.set(m.name, m); if (x1) look[m.name]?.(m); }
      // Настоящее преломление в стекле рисует всю сцену второй раз — заменяем на простое тонированное стекло
      if (m.name === 'Glass') Object.assign(m, { transmission: 0, transparent: true, opacity: 0.22, roughness: 0.04, metalness: 0, depthWrite: false }), m.color.set(0x1c2a33);
    }
    if (m0(mesh).name === 'License') m0(mesh).map = plate(); // на исходном номере логотипы-товарные знаки, рисуем свой
  });
  const wheels: CarModel['wheels'] = []; let radius = 0.38;
  for (const name of x1 ? ['WheelFL', 'WheelFR', 'WheelRL', 'WheelRR'] : ['WheelFrontL', 'WheelFrontR', 'WheelRearL', 'WheelRearR']) {
    const wheel = gltf.scene.getObjectByName(name); if (!wheel) continue;
    // В файле колёса повёрнуты; ставим их ровно и подвешиваем на ось поворота (pivot) и ось вращения (roll)
    wheel.quaternion.identity(); wheel.updateMatrixWorld(true);
    const at = wheel.getWorldPosition(new THREE.Vector3()), pivot = new THREE.Group(), roll = new THREE.Group();
    pivot.position.copy(at); pivot.add(roll); root.add(pivot); root.updateMatrixWorld(true); roll.attach(wheel);
    radius = at.y; wheels.push({ pivot, roll, front: /Front|WheelF/.test(name) });
  }
  // Руль: ось колонки наклонена назад-вверх; исходный поворот руля в файле убираем
  const column = gltf.scene.getObjectByName('InteriorSteeringCylinder'); let steering: CarModel['steering'] = null;
  if (column) { const y = new THREE.Vector3(0, 1, 0).applyQuaternion(column.quaternion).setX(0).normalize(), x = new THREE.Vector3(1, 0, 0); steering = { node: column, base: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y))) }; }
  // Мягкая тень под днищем «прижимает» машину к дороге
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!, grad = g.createRadialGradient(64, 64, 20, 64, 64, 64);
  grad.addColorStop(0, '#000c'); grad.addColorStop(1, '#0000'); g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 5.6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, opacity: 0.75 }));
  shadow.position.y = 0.03; root.add(shadow);
  // Глаза водителя: у X1 руль слева, у концепта место по центру
  return { root, wheels, radius, eye: x1 ? new THREE.Vector3(0.37, 1.24, -0.33) : new THREE.Vector3(0, 1.0, 0.28), steering, head: mats.get(x1 ? 'Material_6' : 'Headlight') ?? null, brake: mats.get(x1 ? 'Material_9' : 'Brakelight') ?? null };
}
