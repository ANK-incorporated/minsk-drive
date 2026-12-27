import * as THREE from 'three';

/** Погода: 0 — сухо, 1 — после дождя. Общая для всех материалов дороги. */
export const weather = { wet: { value: 0 } };

/** Делает асфальт неоднородным: разводы, заплатки, люки, а после дождя — мокрый блеск и лужи с отражением неба. */
export function detailAsphalt(mat: THREE.MeshStandardMaterial) {
  mat.onBeforeCompile = (s) => {
    s.uniforms.uWet = weather.wet;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRoadPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoadPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vRoadPos; uniform float uWet; float gWet = 0.0;
float rHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float rNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(rHash(i), rHash(i + vec2(1, 0)), f.x), mix(rHash(i + vec2(0, 1)), rHash(i + vec2(1, 1)), f.x), f.y); }
float rFbm(vec2 p) { return rNoise(p) * 0.5 + rNoise(p * 2.1 + 7.0) * 0.3 + rNoise(p * 4.7 + 19.0) * 0.2; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  vec2 w = vRoadPos.xz;
  diffuseColor.rgb *= 0.8 + 0.34 * rFbm(w / 18.0) + 0.14 * (rFbm(w / 2.3) - 0.5); // разводы и износ
  vec2 cell = floor(w / 17.0), q = fract(w / 17.0) - vec2(0.3 + 0.4 * rHash(cell), 0.3 + 0.4 * rHash(cell + 3.1));
  vec2 size = vec2(0.08 + 0.14 * rHash(cell + 5.0), 0.05 + 0.1 * rHash(cell + 9.0));
  float repair = step(abs(q.x), size.x) * step(abs(q.y), size.y) * step(0.55, rHash(cell + 11.0)); // заплатки
  diffuseColor.rgb *= 1.0 - 0.3 * repair;
  vec2 c2 = floor(w / 31.0), m = (fract(w / 31.0) - vec2(0.25 + 0.5 * rHash(c2 + 1.7), 0.25 + 0.5 * rHash(c2 + 4.3))) * 31.0;
  float r = length(m), hatch = step(r, 0.36) * step(0.5, rHash(c2 + 8.0)); // люки
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.1), vec3(0.2), step(0.29, r)), hatch);
  float puddle = smoothstep(0.52, 0.66, rFbm(w / 9.0 + 40.0));
  gWet = uWet * (0.35 + 0.65 * puddle) * (1.0 - hatch);
  diffuseColor.rgb *= 1.0 - 0.5 * gWet;
}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor * (0.82 + 0.3 * rFbm(vRoadPos.xz / 6.0)), 0.03 + 0.22 * (1.0 - gWet), min(1.0, gWet * 1.6));`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
normal = normalize(mix(normal, nonPerturbedNormal, smoothstep(0.6, 1.0, gWet))); // поверхность лужи ровная`);
  };
}
