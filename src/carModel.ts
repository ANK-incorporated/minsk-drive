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

/** Модель «Car Concept» (Eric Chadwick, Darmstadt Graphics Group GmbH, CC BY 4.0) из набора образцов Khronos. Нос смотрит в +z. */
export async function loadCarModel(): Promise<CarModel> {
  const gltf = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/car-concept/CarConcept.glb`);
  const root = new THREE.Group(); root.add(gltf.scene); root.updateMatrixWorld(true);
  const mats = new Map<string, THREE.MeshStandardMaterial>();
  gltf.scene.traverse((o) => {
    const mesh = o as THREE.Mesh; if (!mesh.isMesh) return;
    mesh.castShadow = true; mesh.receiveShadow = true;
    for (const m of [mesh.material].flat() as THREE.MeshStandardMaterial[]) {
      mats.set(m.name, m);
      // Настоящее преломление в стекле рисует всю сцену второй раз — заменяем на простое тонированное стекло
      if (m.name === 'Glass') Object.assign(m, { transmission: 0, transparent: true, opacity: 0.22, roughness: 0.04, metalness: 0, depthWrite: false }), m.color.set(0x1c2a33);
    }
    if (m0(mesh).name === 'License') m0(mesh).map = plate(); // на исходном номере логотипы-товарные знаки, рисуем свой
  });
  const wheels: CarModel['wheels'] = []; let radius = 0.38;
  for (const name of ['WheelFrontL', 'WheelFrontR', 'WheelRearL', 'WheelRearR']) {
    const wheel = gltf.scene.getObjectByName(name); if (!wheel) continue;
    // В файле колёса повёрнуты; ставим их ровно и подвешиваем на ось поворота (pivot) и ось вращения (roll)
    wheel.quaternion.identity(); wheel.updateMatrixWorld(true);
    const at = wheel.getWorldPosition(new THREE.Vector3()), pivot = new THREE.Group(), roll = new THREE.Group();
    pivot.position.copy(at); pivot.add(roll); root.add(pivot); root.updateMatrixWorld(true); roll.attach(wheel);
    radius = at.y; wheels.push({ pivot, roll, front: name.includes('Front') });
  }
  // Руль: ось колонки наклонена назад-вверх; исходный поворот руля в файле убираем
  const column = gltf.scene.getObjectByName('InteriorSteeringCylinder'); let steering: CarModel['steering'] = null;
  if (column) { const y = new THREE.Vector3(0, 1, 0).applyQuaternion(column.quaternion).setX(0).normalize(), x = new THREE.Vector3(1, 0, 0); steering = { node: column, base: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y))) }; }
  // Мягкая тень под днищем «прижимает» машину к дороге
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!, grad = g.createRadialGradient(64, 64, 20, 64, 64, 64);
  grad.addColorStop(0, '#000c'); grad.addColorStop(1, '#0000'); g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 5.6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, opacity: 0.75 }));
  shadow.position.y = 0.03; root.add(shadow);
  return { root, wheels, radius, eye: new THREE.Vector3(0, 1.0, 0.28), steering, head: mats.get('Headlight') ?? null, brake: mats.get('Brakelight') ?? null };
}
