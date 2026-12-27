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
  private material = new THREE.MeshBasicMaterial({ map: this.target.texture });
  private tick = 0; private from = new THREE.Vector3(); private to = new THREE.Vector3();

  /** Стекло w×h в точке at (система машины), повёрнутое к глазам водителя. crop — доля кадра по горизонтали, 0 — левый борт. */
  private glass(root: THREE.Object3D, w: number, h: number, at: THREE.Vector3, eye: THREE.Vector3, crop: [number, number], bias = 0.7) {
    const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv, px = (crop[1] - crop[0]) * 768, v = Math.min(1, (px * h) / w / 256), v0 = 0.5 - v / 2;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, 1 - (crop[0] + uv.getX(i) * (crop[1] - crop[0])), v0 + uv.getY(i) * v);
    const m = new THREE.Mesh(g, this.material); m.position.copy(at);
    // Зеркало смотрит между «прямо назад» и «на водителя», как его обычно и настраивают
    m.lookAt(at.x + (eye.x - at.x) * bias, at.y + (eye.y - at.y) * bias, at.z - 1); root.add(m);
  }
  /** Ставит три зеркала на модель X1. Вызывается, пока модель ещё стоит в начале координат. */
  attach(root: THREE.Object3D, eye: THREE.Vector3) {
    this.glass(root, 0.236, 0.05, new THREE.Vector3(-0.004, 1.381, 0.229), eye, [0.33, 0.67]);
    this.glass(root, 0.125, 0.1, new THREE.Vector3(0.99, 1.115, 0.296), eye, [0, 0.34], 0.25);
    this.glass(root, 0.125, 0.1, new THREE.Vector3(-0.99, 1.115, 0.296), eye, [0.66, 1], 0.12);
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
