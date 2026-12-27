import * as THREE from 'three';

/**
 * Зеркала заднего вида. Настоящее зеркало пришлось бы рисовать отдельно для каждого стекла,
 * поэтому сцена позади машины снимается одной камерой, а три зеркала показывают разные части этого кадра,
 * отражённые слева направо. Обновляется через кадр и только в виде из салона.
 */
class Mirrors {
  // stencil нужен, чтобы река не закрывалась землёй, как и в основном кадре
  private target = new THREE.WebGLRenderTarget(768, 256, { type: THREE.HalfFloatType, stencilBuffer: true });
  private camera = new THREE.PerspectiveCamera(24, 3, 0.8, 1500);
  private material = new THREE.MeshBasicMaterial({ map: this.target.texture, color: 0xd8dde0 }); // зеркало чуть темнее самой сцены
  private tick = 0; private from = new THREE.Vector3(); private to = new THREE.Vector3();

  /**
   * Выводит вид назад на стёкла зеркал самой модели (части MirrorIn, MirrorL, MirrorR из tools/blender/prepare-x1.py):
   * у них развёртка 0…1 слева направо и снизу вверх. crop — какая доля кадра по горизонтали видна в зеркале, 0 — левый борт.
   */
  attach(root: THREE.Object3D) {
    const crops: Record<string, [number, number]> = { MirrorIn: [0.33, 0.67], MirrorL: [0, 0.36], MirrorR: [0.64, 1] };
    for (const [name, crop] of Object.entries(crops)) {
      const mesh = root.getObjectByName(name) as THREE.Mesh | undefined; if (!mesh?.isMesh) continue;
      mesh.geometry.computeBoundingBox(); const size = mesh.geometry.boundingBox!.getSize(new THREE.Vector3()), w = Math.max(size.x, size.z), uv = mesh.geometry.attributes.uv;
      // Высота вырезаемой полосы — по пропорциям стекла, чтобы картинка не растягивалась
      const v = Math.min(1, ((crop[1] - crop[0]) * 768 * size.y) / w / 256), v0 = 0.5 - v / 2;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, 1 - (crop[0] + uv.getX(i) * (crop[1] - crop[0])), v0 + (1 - uv.getY(i)) * v); // в glTF ось v направлена вниз
      uv.needsUpdate = true; mesh.material = this.material; mesh.castShadow = false;
    }
  }
  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, car: THREE.Object3D) {
    if (this.tick++ % 2) return;
    car.updateMatrixWorld(); this.camera.position.copy(car.localToWorld(this.from.set(0, 1.2, -0.4))); this.camera.up.set(0, 1, 0); this.camera.lookAt(car.localToWorld(this.to.set(0, 1.05, -40)));
    const shown = car.visible, shadows = renderer.shadowMap.autoUpdate, was = renderer.getRenderTarget();
    car.visible = false; renderer.shadowMap.autoUpdate = false; // тени остаются с основного кадра
    renderer.setRenderTarget(this.target); renderer.clear(); renderer.render(scene, this.camera); renderer.setRenderTarget(was);
    car.visible = shown; renderer.shadowMap.autoUpdate = shadows;
  }
}
export const mirrors = new Mirrors();
