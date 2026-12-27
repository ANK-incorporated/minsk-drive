import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export interface CarModel {
  root: THREE.Group; wheels: { pivot: THREE.Group; roll: THREE.Object3D; front: boolean }[]; radius: number;
  head: THREE.MeshStandardMaterial | null; brake: THREE.MeshStandardMaterial | null;
  /** Глаза водителя (место по центру салона) и рулевая колонка: вращается вокруг своей оси y. */
  eye: THREE.Vector3; steering: { node: THREE.Object3D; base: THREE.Quaternion; axis: THREE.Vector3 } | null;
  /** Обновляет приборы в салоне: скорость в км/ч и яркость подсветки (0 — день, 1 — ночь). */
  gauges: ((kmh: number, night: number) => void) | null;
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

/** Приборная панель X1 за рулём и экран навигации на торпедо. Рисуются на холсте и светятся сами. */
function dashboard(root: THREE.Group) {
  const c = document.createElement('canvas'); c.width = 768; c.height = 256; const g = c.getContext('2d')!, tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }), panel = new THREE.Mesh(new THREE.PlaneGeometry(0.27, 0.09), mat);
  // Щиток стоит под козырьком за рулём и смотрит на водителя (нос машины в +z)
  panel.position.set(0.36, 1.1, 0.368); panel.lookAt(0.36, 1.25, -0.33); root.add(panel);
  const dial = (x: number, max: number, step: number, value: number, unit: string, red = Infinity) => {
    const R = 108, y = 128, a0 = Math.PI * 0.75, span = Math.PI * 1.5, ang = (v: number) => a0 + (Math.min(v, max) / max) * span;
    g.strokeStyle = '#d8dce0'; g.lineWidth = 3; g.beginPath(); g.arc(x, y, R, a0, a0 + span); g.stroke();
    g.fillStyle = '#eef1f4'; g.font = 'bold 20px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let v = 0; v <= max; v += step) {
      const a = ang(v), major = (v / step) % 2 === 0; g.strokeStyle = v >= red ? '#ff3b30' : '#eef1f4'; g.lineWidth = major ? 4 : 2;
      g.beginPath(); g.moveTo(x + Math.cos(a) * R, y + Math.sin(a) * R); g.lineTo(x + Math.cos(a) * (R - (major ? 16 : 9)), y + Math.sin(a) * (R - (major ? 16 : 9))); g.stroke();
      if (major) g.fillText(String(unit === 'x1000' ? v / 1000 : v), x + Math.cos(a) * (R - 34), y + Math.sin(a) * (R - 34));
    }
    g.fillStyle = '#9aa3ab'; g.font = '16px Arial, sans-serif'; g.fillText(unit, x, y + 52);
    const a = ang(value); g.strokeStyle = '#ff5a1f'; g.lineWidth = 5; g.lineCap = 'round'; g.beginPath(); g.moveTo(x - Math.cos(a) * 14, y - Math.sin(a) * 14); g.lineTo(x + Math.cos(a) * (R - 12), y + Math.sin(a) * (R - 12)); g.stroke();
    g.fillStyle = '#1b1d20'; g.beginPath(); g.arc(x, y, 13, 0, 7); g.fill();
  };
  // Экран навигации показывает ту же карту, что и уголок экрана
  const mini = document.querySelector<HTMLCanvasElement>('#map canvas'), nav = mini ? new THREE.CanvasTexture(mini) : null;
  if (nav) {
    nav.colorSpace = THREE.SRGBColorSpace;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.235, 0.14, 0.02), new THREE.MeshStandardMaterial({ color: 0x0d0e10, roughness: 0.35 })), screen = new THREE.Mesh(new THREE.PlaneGeometry(0.21, 0.118), new THREE.MeshBasicMaterial({ map: nav, toneMapped: false }));
    nav.repeat.set(1, 0.56); nav.offset.set(0, 0.22); screen.position.z = 0.0105; frame.add(screen); frame.position.set(0, 1.16, 0.56); frame.lookAt(0.2, 1.3, -0.4); root.add(frame);
  }
  let shown = -1;
  return (kmh: number, night: number) => {
    if (nav) nav.needsUpdate = true;
    mat.color.setScalar(0.75 + 0.9 * night); // ночью подсветка приборов ярче относительно тёмного салона
    const v = Math.round(kmh * 2) / 2; if (v === shown) return; shown = v;
    // Обороты условные: растут в пределах «передачи» и падают при переключении
    const gear = Math.min(5, Math.floor(v / 28)), rpm = v < 1 ? 800 : 1300 + ((v - gear * 28) / 28) * 2600 + gear * 150;
    g.fillStyle = '#07080a'; g.fillRect(0, 0, 768, 256);
    dial(160, 240, 20, v, 'км/ч'); dial(608, 7000, 500, rpm, 'x1000', 5500);
    g.fillStyle = '#ff7a2f'; g.font = 'bold 54px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(Math.round(v)), 384, 112);
    g.fillStyle = '#9aa3ab'; g.font = '18px Arial, sans-serif'; g.fillText('км/ч', 384, 152); g.fillText(v < 1 ? 'N' : `D${gear + 1}`, 384, 196);
    tex.needsUpdate = true;
  };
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
    Material_2: (m) => { m.color.set(0xb7a888); m.roughness = 0.62; }, Material_3: (m) => { m.color.set(0x141517); m.roughness = 0.55; }, Material_7: (m) => { m.color.set(0x232527); m.roughness = 0.7; }, // кожа, панель, пластик салона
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
  const wheelX1 = x1 ? gltf.scene.getObjectByName('Steering') : null; if (wheelX1) steering = { node: wheelX1, base: wheelX1.quaternion.clone(), axis: new THREE.Vector3(0, 0, -1) }; // после экспорта из Blender ось колонки — местная −z
  if (column) { const y = new THREE.Vector3(0, 1, 0).applyQuaternion(column.quaternion).setX(0).normalize(), x = new THREE.Vector3(1, 0, 0); steering = { node: column, base: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y))), axis: new THREE.Vector3(0, 1, 0) }; }
  // Мягкая тень под днищем «прижимает» машину к дороге
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!, grad = g.createRadialGradient(64, 64, 20, 64, 64, 64);
  grad.addColorStop(0, '#000c'); grad.addColorStop(1, '#0000'); g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 5.6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, opacity: 0.75 }));
  shadow.position.y = 0.03; root.add(shadow);
  const gauges = x1 ? dashboard(root) : null;
  // Глаза водителя: у X1 руль слева, у концепта место по центру
  return { root, wheels, radius, gauges, eye: x1 ? new THREE.Vector3(0.37, 1.24, -0.33) : new THREE.Vector3(0, 1.0, 0.28), steering, head: mats.get(x1 ? 'Material_6' : 'Headlight') ?? null, brake: mats.get(x1 ? 'Material_9' : 'Brakelight') ?? null };
}
