import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export interface CarModel {
  root: THREE.Group; wheels: { pivot: THREE.Group; roll: THREE.Object3D; front: boolean }[]; radius: number;
  head: THREE.MeshStandardMaterial | null; brake: THREE.MeshStandardMaterial | null;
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
      if (m.name === 'Glass') Object.assign(m, { transmission: 0, transparent: true, opacity: 0.38, roughness: 0.04, metalness: 0, depthWrite: false }), m.color.set(0x1c2a33);
    }
    if (mesh.name.replace(/[ _]/g, '') === 'LicensePlate') mesh.visible = false; // на номере логотипы-товарные знаки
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
  return { root, wheels, radius, head: mats.get('Headlight') ?? null, brake: mats.get('Brakelight') ?? null };
}
