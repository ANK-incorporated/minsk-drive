import * as THREE from 'three';
import { groundAt, riverNear, slopeAt } from './terrain';
import type { V2 } from './types';

// Ночная подсветка без настоящих источников света: их были бы сотни, и каждый замедлял бы весь город.
// Материал сам считает, как его осветил бы ряд прожекторов у подножия стены или ближайший фонарь.
/** Насколько темно, 0…1: общая переменная всех ночных шейдеров. */
export const dark = { value: 0 };
export const setNightlight = (k: number) => { dark.value = k; };
export const LAMPLIGHT = 0xffc98a;
/** Фонари города: точка на земле и высота плафона. Заполняют река и улицы, читают деревья. */
export const lampPosts: { p: V2; h: number }[] = [];

/** Запоминает в каждой вершине высоту земли под ней: здание стоит на склоне, а прожекторы — на земле. */
export function rooted(g: THREE.BufferGeometry) {
  const p = g.attributes.position, a = new Float32Array(p.count); for (let i = 0; i < p.count; i++) a[i] = groundAt(p.getX(i), p.getZ(i));
  g.setAttribute('ground', new THREE.BufferAttribute(a, 1)); return g;
}
export interface Flood { /** имя для кэша шейдеров: своё у каждого материала */ name: string; power: number; color?: number; /** на какой высоте свет слабеет в e раз, м */ reach?: number; /** шаг прожекторов, м; 0 — ровный свет */ step?: number; /** земля — ноль самой модели, а не атрибут ground */ local?: boolean }
/** Прожекторы у подножия: у земли видны отдельные пучки, выше они сливаются; карнизы и рельеф освещены снизу. */
export function flood<T extends THREE.MeshStandardMaterial>(m: T, { name, power, color = 0xffc07a, reach = 14, step = 5, local }: Flood) {
  const base = m.onBeforeCompile, tint = new THREE.Color(color).multiplyScalar(power);
  m.onBeforeCompile = (s, r) => {
    base.call(m, s, r); s.uniforms.uDark = dark; s.uniforms.uTint = { value: tint }; s.uniforms.uBeam = { value: new THREE.Vector2(reach, step) };
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${local ? '' : 'attribute float ground;'} varying vec4 vFlood; varying vec3 vFloodN;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvFlood = vec4((modelMatrix * vec4(position, 1.0)).xyz, position.y${local ? '' : ' - ground'}); vFloodN = mat3(modelMatrix) * normal;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vFlood; varying vec3 vFloodN; uniform float uDark; uniform vec3 uTint; uniform vec2 uBeam;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
if (uDark > 0.0) {
  vec3 fg = vFloodN * faceDirection, fn = inverseTransformDirection(normal, viewMatrix); float side = length(fg.xz), fh = max(vFlood.w, 0.0), beam = 1.0;
  vec3 toLamp = normalize(vec3(fg.x, 0.0, fg.z) / max(side, 0.05) * min(1.0, side * 2.0) * 0.7 + vec3(0.0, -0.75, 0.0));
  if (uBeam.y > 0.0 && side > 0.3) { float ds = (fract(dot(vFlood.xz, vec2(-fg.z, fg.x) / side) / uBeam.y) - 0.5) * uBeam.y, w = 0.55 + 0.42 * fh; beam = mix(0.22 + exp(-ds * ds / (w * w)) * 1.3, 1.0, smoothstep(1.0, 6.0, fh)); }
  totalEmissiveRadiance += diffuseColor.rgb * uTint * uDark * max(0.0, dot(fn, toLamp)) * beam * exp(-fh / uBeam.x);
}`);
  };
  m.customProgramCacheKey = () => `flood-${name}`; return m;
}

/** Свет фонарей, посчитанный один раз по вершинам: для кладки набережной и сводов моста. */
export function lampLit(g: THREE.BufferGeometry, m: THREE.MeshStandardMaterial, lamps: { at: [number, number, number]; power: number }[], name: string) {
  const p = g.attributes.position, n = g.attributes.normal, a = new Float32Array(p.count), S = 14, cells = new Map<string, typeof lamps>(), key = (x: number, z: number) => `${Math.floor(x / S)},${Math.floor(z / S)}`;
  for (const l of lamps) for (const i of [-S, 0, S]) for (const j of [-S, 0, S]) { const k = key(l.at[0] + i, l.at[2] + j); if (!cells.has(k)) cells.set(k, []); cells.get(k)!.push(l); }
  for (let i = 0; i < p.count; i++) for (const l of cells.get(key(p.getX(i), p.getZ(i))) ?? []) {
    const x = l.at[0] - p.getX(i), y = l.at[1] - p.getY(i), z = l.at[2] - p.getZ(i), d = Math.hypot(x, y, z) || 1; if (d > S) continue;
    a[i] += (l.power * (0.25 + 0.75 * Math.max(0, (x * n.getX(i) + y * n.getY(i) + z * n.getZ(i)) / d)) * (1 - d / S)) / (1 + (d * d) / 9);
  }
  g.setAttribute('lampGlow', new THREE.BufferAttribute(a, 1));
  m.onBeforeCompile = (s) => {
    s.uniforms.uDark = dark; s.uniforms.uTint = { value: new THREE.Color(LAMPLIGHT) };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float lampGlow; varying float vGlow;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = lampGlow;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vGlow; uniform float uDark; uniform vec3 uTint;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uTint * uDark * vGlow;');
  };
  m.customProgramCacheKey = () => `lamps-${name}`;
}

/** Мелкие предметы под фонарями: доля света приходит с каждым экземпляром (атрибут lampGlow), сами предметы ночью не чёрные. */
export function lampTouched(m: THREE.MeshStandardMaterial) {
  m.onBeforeCompile = (s) => {
    s.uniforms.uDark = dark; s.uniforms.uTint = { value: new THREE.Color(LAMPLIGHT) };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float lampGlow; varying float vGlow;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = lampGlow;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vGlow; uniform float uDark; uniform vec3 uTint;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uTint * uDark * vGlow * (0.55 + 0.45 * (normalize(vNormal) * mat3(viewMatrix)).y);');
  };
  m.customProgramCacheKey = () => 'lamp-touched';
}

/** Опора фонаря освещена собственными плафонами: ярче всего грани цоколя, обращённые вверх. */
export function underLamp(m: THREE.MeshStandardMaterial) {
  m.onBeforeCompile = (s) => {
    s.uniforms.uDark = dark; s.uniforms.uTint = { value: new THREE.Color(LAMPLIGHT) };
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uDark; uniform vec3 uTint;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uTint * uDark * (0.2 + 0.4 * max(0.0, (normalize(vNormal) * mat3(viewMatrix)).y));');
  };
  m.customProgramCacheKey = () => 'under-lamp'; return m;
}

/** Пятна света, уложенные точно по земле: у реки ровная плоскость висела бы над водой. */
export function lightPools(list: { p: V2; a: number }[], size: number, ahead: number, m: THREE.Material, wet: (x: number, z: number) => boolean) {
  const pos: number[] = [], uv: number[] = [], N = Math.ceil(size / 1.5);
  for (const { p, a } of list) {
    const c = Math.cos(a), s = Math.sin(a), at = (i: number, j: number) => { const u = (i / N - 0.5) * size, v = (j / N - 0.5) * size + ahead, x = p[0] + u * c + v * s, z = p[1] - u * s + v * c; 
      // На крутом склоне и у воды свет плавно гаснет: точка картинки сдвигается к её прозрачному краю
      const [sx, sz] = slopeAt(x, z, 1.5), keep = wet(x, z) ? 0 : Math.max(0, Math.min(1, 1.9 - Math.hypot(sx, sz) * 6)), du = i / N - 0.5, dv = 0.5 - j / N, r = Math.hypot(du, dv) || 1e-3, k = Math.max(r, r + (0.5 - r) * (1 - keep)) / r;
      return [x, groundAt(x, z) + 0.2, z, 0.5 + du * k, 0.5 + dv * k];
    };
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const q = [at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)]; if (Math.max(...q.map((e) => e[1])) - Math.min(...q.map((e) => e[1])) > 0.7 || q.some((e) => wet(e[0], e[2]))) continue; // вода и обрыв к ней
      for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(q[k][0], q[k][1], q[k][2]); uv.push(q[k][3], q[k][4]); }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const o = new THREE.Mesh(g, m); o.userData.level = true; return o;
}
export const byRiver = (p: V2) => riverNear(p[0], p[1], 18);

/** Свет ближайшего фонаря на дереве. В атрибуте lamp — вектор от основания ствола к плафону, нули — фонаря рядом нет. */
export const TREE_LAMP = {
  vertex: `if (uDark > 0.0 && dot(lamp, lamp) > 0.01) { vec3 toL = lamp - mat3(instanceMatrix) * transformed; float d2 = dot(toL, toL); vLamp = uDark * (0.3 + 0.7 * max(0.0, dot(normalize(mat3(instanceMatrix) * objectNormal), toL / sqrt(d2 + 0.01)))) / (1.0 + d2 / 45.0); } else vLamp = 0.0;`,
  fragment: 'totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.72, 0.4) * vLamp * 2.3;',
  dark,
};
/** Ближайший фонарь к каждому дереву. */
export function lampsFor(points: V2[]) {
  const S = 13, cells = new Map<string, typeof lampPosts>(), key = (x: number, z: number) => `${Math.floor(x / S)},${Math.floor(z / S)}`, out = new Float32Array(points.length * 3);
  for (const l of lampPosts) for (const i of [-S, 0, S]) for (const j of [-S, 0, S]) { const k = key(l.p[0] + i, l.p[1] + j); if (!cells.has(k)) cells.set(k, []); cells.get(k)!.push(l); }
  points.forEach((p, i) => {
    let best = S; for (const l of cells.get(key(p[0], p[1])) ?? []) { const d = Math.hypot(l.p[0] - p[0], l.p[1] - p[1]); if (d < best) { best = d; out.set([l.p[0] - p[0], groundAt(l.p[0], l.p[1]) + l.h - groundAt(p[0], p[1]), l.p[1] - p[1]], i * 3); } }
  });
  return out;
}
