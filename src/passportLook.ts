import * as THREE from 'three';
import { lite, quad, type Edge } from './facade';
import { Mesher, hash } from './geom';
import { flood, rooted } from './nightlight';
import { pbr } from './textures';
import type { V2 } from './types';

/** Материалы домов с паспортом: штукатурка с подтёками, гранит, кровля, стёкла и мягкие тени. */
const set = () => ({ wall: new Mesher(), granite: new Mesher(), roof: new Mesher(), glass: new Mesher(), lit: new Mesher(), shade: new Mesher(), lawn: new Mesher(), sign: new Mesher(), neon: new Mesher() });
/** Подробные дома, они же издалека (см. lite в facade.ts) и набор, в который дом строится сейчас. */
export const near = set(), far = set(), parts = { ...near };
export function build(simple: boolean, make: () => void) { lite.on = simple; Object.assign(parts, simple ? far : near); make(); lite.on = false; Object.assign(parts, near); }
const WHITE = new THREE.Color('#ffffff');

function canvas(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, srgb = true) {
  const el = document.createElement('canvas'); el.width = w; el.height = h; draw(el.getContext('2d')!);
  const t = new THREE.CanvasTexture(el); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
const tiled = (t: THREE.Texture) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };

// ---------- Окна: 4×2 варианта того, что видно за стеклом ----------
const CW = 128, CH = 176;
function interior(c: CanvasRenderingContext2D, k: number, light: boolean) {
  const x = (k % 4) * CW, y = Math.floor(k / 4) * CH, r = (n: number) => hash(k * 17 + n);
  c.save(); c.beginPath(); c.rect(x, y, CW, CH); c.clip();
  const g = c.createLinearGradient(x, y, x, y + CH);
  if (light) { g.addColorStop(0, '#ffe0ae'); g.addColorStop(1, '#a86a32'); } else { g.addColorStop(0, '#6f8496'); g.addColorStop(0.45, '#3a4650'); g.addColorStop(1, '#1e2428'); }
  c.fillStyle = g; c.fillRect(x, y, CW, CH);
  if (!light && k % 3 === 1) { // отражение освещённого дома напротив
    c.filter = 'blur(3px)'; c.fillStyle = ['#a88c66', '#8f8271', '#b39a78'][k % 3]; c.fillRect(x - 10, y + 40 + r(1) * 50, CW * (0.55 + r(2) * 0.6), CH); c.fillStyle = '#5c5145'; for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) c.fillRect(x + 12 + i * 52 + r(3) * 14, y + 100 + j * 56, 22, 34); c.filter = 'none';
    const f = c.createLinearGradient(x, y, x, y + CH); f.addColorStop(0, '#0000'); f.addColorStop(1, '#0008'); c.fillStyle = f; c.fillRect(x, y, CW, CH);
  }
  const cloth = light ? '#ffe9c4' : '#c9c5ba';
  if (k % 4 === 0) { c.globalAlpha = 0.75; c.fillStyle = cloth; for (let i = 0; i < 14; i++) if (i < 4 || i > 9) { c.globalAlpha = 0.5 + 0.35 * r(i); c.fillRect(x + (i * CW) / 14, y, CW / 14 + 1, CH); } } // шторы
  if (k % 4 === 2) { c.globalAlpha = 0.8; for (let i = 0; i < 18; i++) { c.fillStyle = i % 2 ? cloth : light ? '#e0bd86' : '#98958c'; c.fillRect(x + (i * CW) / 18, y, CW / 18 + 0.5, CH); } } // вертикальные жалюзи
  if (k % 4 === 3) { c.globalAlpha = 0.85; c.fillStyle = cloth; c.fillRect(x, y, CW, CH * (0.2 + 0.4 * r(5))); } // рулонная штора
  c.globalAlpha = 1;
  if (k % 5 === 1) { c.fillStyle = light ? '#5a4a22' : '#28351f'; for (let i = 0; i < 7; i++) { c.beginPath(); c.ellipse(x + 40 + r(i + 20) * 46, y + CH - 14 - r(i + 9) * 26, 9, 5, r(i) * 3, 0, 7); c.fill(); } } // цветы на подоконнике
  c.restore();
}
const atlas = (light: boolean) => canvas(CW * 4, CH * 2, (c) => { for (let k = 0; k < 8; k++) interior(c, k, light); });

/** Одно большое стекло: свой вариант комнаты и чуть свой наклон, чтобы отражения в соседних окнах различались. */
export function pane(e: Edge, s0: number, s1: number, y0: number, y1: number, o: number, id: number) {
  const k = Math.floor(hash(id * 1.31) * 8), u0 = (k % 4) / 4 + 0.004, u1 = u0 + 0.242, v1 = 1 - Math.floor(k / 4) / 2 - 0.004, v0 = v1 - 0.492;
  const a = (hash(id + 0.7) - 0.5) * 0.07, b = (hash(id + 3.3) - 0.5) * 0.06, n = new THREE.Vector3(e.n[0] + e.u[0] * a, b, e.n[1] + e.u[1] * a).normalize();
  const flip = hash(id + 9) < 0.5, uv: V2[] = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
  quad(hash(id + 5) < 0.38 ? parts.lit : parts.glass, [e.pt(s0, y0, o), e.pt(s1, y0, o), e.pt(s1, y1, o), e.pt(s0, y1, o)], [n.x, n.y, n.z], WHITE, flip ? [uv[1], uv[0], uv[3], uv[2]] : uv);
}

// ---------- Мягкие тени и подтёки: полупрозрачные накладки ----------
/** Тень гаснет от стороны from к противоположной; k — плотность у края. */
export function shade(e: Edge, s0: number, s1: number, y0: number, y1: number, o: number, k: number, from: 'top' | 'bottom' | 'start' | 'end' = 'top', streaks = false) {
  if (s1 - s0 < 0.02 || y1 - y0 < 0.02 || (lite.on && s1 - s0 < 2.6)) return;
  const [a, b] = streaks ? [0.52, 0.52 + Math.min(0.46, (s1 - s0) / 16)] : [0.1, 0.4], q = (u: number, v: number): V2 => [a + (b - a) * u, 0.01 + v * k * 0.98];
  const uv: Record<string, V2[]> = { top: [q(0, 0), q(1, 0), q(1, 1), q(0, 1)], bottom: [q(0, 1), q(1, 1), q(1, 0), q(0, 0)], start: [q(0, 1), q(0, 0), q(1, 0), q(1, 1)], end: [q(0, 0), q(0, 1), q(1, 1), q(1, 0)] };
  quad(parts.shade, [e.pt(s0, y0, o), e.pt(s1, y0, o), e.pt(s1, y1, o), e.pt(s0, y1, o)], [e.n[0], 0, e.n[1]], WHITE, uv[from]);
}
const shadeMap = () => canvas(512, 128, (c) => {
  const d = c.createImageData(512, 128);
  for (let x = 0; x < 512; x++) { const s = x < 256 ? 1 : 0.25 + 0.75 * Math.pow(hash(Math.floor(x / 5)) * 0.6 + hash(Math.floor(x / 13) + 50) * 0.4, 1.5); for (let y = 0; y < 128; y++) { const v = 1 - y / 127, i = (y * 512 + x) * 4; d.data[i] = 26; d.data[i + 1] = 22; d.data[i + 2] = 20; d.data[i + 3] = 255 * Math.pow(v, 1.6) * s; } }
  c.putImageData(d, 0, 0);
});

// ---------- Надписи на фасадах: строки одного полотна ----------
const labels: string[] = [], ROWS = 8;
export function label(e: Edge, s0: number, s1: number, y0: number, y1: number, o: number, text: string) {
  let k = labels.indexOf(text); if (k < 0) k = labels.push(text) - 1; if (k >= ROWS) throw new Error('Слишком много надписей');
  quad(parts.sign, [e.pt(s0, y0, o), e.pt(s1, y0, o), e.pt(s1, y1, o), e.pt(s0, y1, o)], [e.n[0], 0, e.n[1]], WHITE, [[1, 1 - (k + 1) / ROWS], [0, 1 - (k + 1) / ROWS], [0, 1 - k / ROWS], [1, 1 - k / ROWS]]); // снаружи начало стены справа
}
const labelMap = () => canvas(2048, 1024, (c) => {
  c.font = '600 100px "PT Serif", Georgia, serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  labels.forEach((t, k) => [...t].forEach((ch, i) => { const x = ((i + 0.5) / t.length) * 2048, y = (k + 0.54) * 128; c.fillStyle = '#5d5138'; c.fillText(ch, x + 4, y + 4); c.fillStyle = '#efe6cd'; c.fillText(ch, x, y); }));
});

// ---------- Объёмные буквы на крыше: по букве на клетку, ночью светятся ----------
const glyphs: string[] = [], GRID = 8;
export function glyph(e: Edge, s: number, y: number, o: number, size: number, ch: string, style: 'red' | 'dark' = 'red', /** узкие буквы */ slim = 1) {
  const id = style + ch; let k = glyphs.indexOf(id); if (k < 0) k = glyphs.push(id) - 1; if (k >= GRID * GRID) throw new Error('Слишком много разных букв');
  const u = (k % GRID) / GRID, v = 1 - Math.floor(k / GRID) / GRID, d = 1 / GRID, w = (size / 2) * slim;
  quad(parts.neon, [e.pt(s - w, y, o), e.pt(s + w, y, o), e.pt(s + w, y + size, o), e.pt(s - w, y + size, o)], [e.n[0], 0, e.n[1]], WHITE, [[u + d, v - d], [u, v - d], [u, v], [u + d, v]]);
}
const glyphMap = () => canvas(1024, 1024, (c) => { c.textAlign = 'center'; c.textBaseline = 'middle'; glyphs.forEach((id, k) => { const red = id.startsWith('red'), g = id.slice(red ? 3 : 4); c.font = red ? '900 118px "Arial Black", Arial, sans-serif' : '600 112px "PT Serif", Georgia, serif'; c.fillStyle = c.strokeStyle = red ? '#d3202a' : '#3d3c39'; c.lineWidth = red ? 5 : 2; const x = (k % GRID) * 128 + 64, y = Math.floor(k / GRID) * 128 + 68; c.fillText(g, x, y, 112); c.strokeText(g, x, y, 112); }); });

/** Неровный тон: крупные пятна и вертикальные потёки, чтобы стена не выглядела пластиковой. */
export function weathered(m: THREE.MeshStandardMaterial, amount: number) {
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; varying vec3 vWn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(position, 1.0)).xyz; vWn = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vW; varying vec3 vWn;
float wh(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float wn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(wh(i), wh(i+vec2(1,0)), f.x), mix(wh(i+vec2(0,1)), wh(i+vec2(1,1)), f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{ float s = abs(vWn.y) > 0.5 ? vW.x : dot(vW.xz, vec2(-vWn.z, vWn.x)); float h = abs(vWn.y) > 0.5 ? vW.z : vW.y;
  float big = wn(vec2(s, h) * 0.22) * 0.6 + wn(vec2(s, h) * 0.9) * 0.4, run = wn(vec2(s * 2.6, h * 0.16)) * wn(vec2(s * 0.5, h * 0.3 + 7.0)), fine = wn(vec2(s, h) * 9.0);
  diffuseColor.rgb *= 1.0 + ${amount.toFixed(2)} * ((big - 0.5) * 0.9 - run * 0.7 + (fine - 0.5) * 0.35); }`);
  };
  return m;
}
export const granite = () => tiled(canvas(512, 512, (c) => { // плитка 3 м: ряды по 0,6 м
  c.fillStyle = '#e8e4e0'; c.fillRect(0, 0, 512, 512);
  for (let r = 0; r < 5; r++) for (let i = 0; i < 3; i++) { const v = 218 + hash(r * 7 + i) * 18; c.fillStyle = `rgb(${v},${v - 3},${v - 6})`; const x = i * 171 + (r % 2) * 85; for (const q of [x, x - 512]) c.fillRect(q, r * 102.4, 169, 100.5); }
  const d = c.getImageData(0, 0, 512, 512); for (let i = 0; i < d.data.length; i += 4) { const n = (hash(i * 0.37) - 0.5) * 46; for (let k = 0; k < 3; k++) d.data[i + k] += n; } c.putImageData(d, 0, 0);
  c.fillStyle = '#0007'; for (let r = 0; r < 5; r++) { c.fillRect(0, r * 102.4 - 1, 512, 2); for (let i = 0; i < 3; i++) c.fillRect((i * 171 + (r % 2) * 85 - 1) % 512, r * 102.4, 2, 102.4); }
}));
const seams = () => tiled(canvas(64, 64, (c) => { c.fillStyle = '#eee'; c.fillRect(0, 0, 64, 64); c.fillStyle = '#777'; c.fillRect(0, 0, 4, 64); c.fillStyle = '#fff'; c.fillRect(4, 0, 3, 64); }));

/** Собирает сетки и возвращает переключатель дня и ночи. */
export function finish(scene: THREE.Scene, plaster: { normalMap: THREE.Texture; roughnessMap: THREE.Texture }) {
  type Kind = keyof typeof parts;
  const add = (k: Kind, mat: THREE.Material, cast = true) => ([['near', near], ['far', far]] as const).flatMap(([lod, from]) => { if (!from[k].pos.length) return []; const o = new THREE.Mesh(from[k].geometry(), mat); o.castShadow = cast; o.receiveShadow = true; Object.assign(o.userData, { level: true, lod }); scene.add(o); return [o]; });
  // Ночью фасады подсвечены прожекторами снизу
  const lamp = (k: Kind, mat: THREE.MeshStandardMaterial, name: string, power: number) => { for (const o of add(k, flood(mat, { name, power }))) rooted(o.geometry); };
  lamp('wall', weathered(new THREE.MeshStandardMaterial({ vertexColors: true, ...plaster, normalScale: new THREE.Vector2(0.6, 0.6) }), 0.2), 'passport-wall', 1);
  lamp('granite', weathered(new THREE.MeshStandardMaterial({ vertexColors: true, map: granite(), roughness: 0.62 }), 0.22), 'passport-granite', 1);
  add('roof', weathered(new THREE.MeshStandardMaterial({ vertexColors: true, map: seams(), roughness: 0.55, metalness: 0.25, side: THREE.DoubleSide }), 0.3));
  add('lawn', new THREE.MeshStandardMaterial({ vertexColors: true, ...pbr('grass', 0.17) }));
  const day = atlas(false), glass = { map: day, roughness: 0.06, metalness: 0.35, envMapIntensity: 2.6 };
  add('glass', new THREE.MeshStandardMaterial(glass));
  const lit = new THREE.MeshStandardMaterial({ ...glass, emissive: 0xffd09a, emissiveMap: atlas(true), emissiveIntensity: 0 }); add('lit', lit);
  add('sign', new THREE.MeshStandardMaterial({ map: labelMap(), alphaTest: 0.4, roughness: 0.9 }), false);
  const letters = glyphMap(), neon = new THREE.MeshStandardMaterial({ map: letters, emissiveMap: letters, emissive: 0xffffff, emissiveIntensity: 0.25, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.6 }); add('neon', neon);
  for (const sh of add('shade', new THREE.MeshBasicMaterial({ map: shadeMap(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), false)) sh.renderOrder = 1;
  return (k: number) => { lit.emissiveIntensity = k * 1.4; neon.emissiveIntensity = 0.25 + k * 2.2; };
}
