import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Mesher, hash } from './geom';
import { lampTouched } from './nightlight';
import { groundAt } from './terrain';
import * as tex from './textures';
import type { Building, V2 } from './types';

// Трамвай: улицы Козлова и Машерова у проспекта и Первомайская. Два пути, бетонное полотно вровень с асфальтом, остановка
// «Проспект Независимости», ограда между путями, опоры-фонари и провода. Замеры и их точность — references/zamery/tramvay.md:
// ось полотна со снимка Esri, вид — по панорамам 2026 года. Линии путей из OSM не годятся: у проспекта они сдвинуты на 3,5 м.
// t — метры вдоль прямой улицы, o — вправо от неё; q — вправо от оси полотна.
const GAUGE = 1.524, HEAD = 0.07;
/** Величина, которая меняется вдоль улицы: пары «t — значение», между ними по прямой, за концами постоянна. */
type Tab = [number, number][];
const val = (tab: Tab, t: number) => { const i = tab.findIndex((e) => e[0] > t); if (i < 0) return tab[tab.length - 1][1]; if (!i) return tab[0][1]; const [a, b] = [tab[i - 1], tab[i]]; return a[1] + ((b[1] - a[1]) * (t - a[0])) / (b[0] - a[0]); };
interface Line {
  zero: V2; d: V2; /** между осями путей */ gap: Tab; /** край плит слева и справа от оси */ bed: [Tab, Tab]; axis: V2[];
  /** где плиты; на самом перекрёстке рельсы лежат в асфальте */ slabs: [number, number][];
  /** ограда между путями */ fence: [number, number][];
  /** опоры: t и o; right — по правую сторону */ right: V2[]; left: V2[];
}
const LINES: Line[] = [
  { zero: [554.99, -553.98], d: [0.78904, 0.61434], gap: [[-50, 3.65], [10, 3.6], [46, 3.45], [56, 3.2]], bed: [[[46, 3.7], [56, 3.2]], [[46, 3.7], [56, 3.2], [82, 3.2], [105, 3.45], [160, 3.85]]],
    axis: [[491.09, -679.54], [516.07, -624.31], [522.62, -609.95], [529.22, -595.6], [533.03, -587.33], [536.98, -579.38], [539.45, -574.71], [542.16, -570.14], [545.3, -565.98], [550.13, -560.75], [556.16, -555.35], [562.34, -550.26], [571.68, -542.86], [586.74, -531.09], [599.98, -520.47], [608.49, -513.59], [634.38, -493.11], [654.08, -477.65], [673.75, -462.27], [689.31, -449.65], [704.97, -437.33], [783.75, -375.78]],
    slabs: [[-200, 55.5], [82, 400]], fence: [[-73, 39]],
    // Сверено со снимком с беспилотника 2018 года и Esri, 1–2 м; только (−85, −24) и (−85, −52) слабее: первая не опознана, вторая по шагу.
    // Угловые (91; 13,6) и (93,1; −18,4) — по началу тени на Esri 2023–2025 и панорамам 2026 года, около 0,5 м
    right: [[-85, -24], [-57, -7.5], [-27.2, 15.5], [9.5, 17.7], [41.8, 18.3], [91, 13.6], [110.5, 12.8], [138.5, 12.8], [174.5, 12.8], [209, 12.8]], left: [[-85, -52], [-46.2, -35], [-16.2, -19.1], [11.3, -17.5], [41, -17.5], [93.1, -18.4], [113, -18.5], [132, -19], [171, -18.5], [207, -17]] },
  { zero: [377.1, 632], d: [0.7787, -0.6274], gap: [[0, 3.1]], bed: [[[0, 2.85]], [[0, 2.85]]],
    axis: [[354.7, 652.2], [409.46, 606.76], [461.85, 563.39], [489.66, 540.57], [517.38, 517.57], [545.15, 494.63], [572.87, 471.65], [600.52, 448.62], [609.85, 441.09], [619.17, 433.66], [628.67, 426.45], [658.2, 406.8], [734, 358.4]],
    slabs: [[-60, 500]], fence: [[101, 208], [216, 330], [367, 446]],
    // Справа 197, 239 и 274 — по светильникам на снимке; остальные по шагу: их закрывают кроны
    right: [[197, 9.5], [239, 9.5], [274, 9.5], [309, 9.5]], left: [[204, -14.5], [239, -14.5], [274, -15], [309, -15]] },
];
/** Ось полотна через метр. По краям кривой отсчёт t ведётся проекцией на прямую улицу. */
class Track {
  p: V2[] = []; n: V2[] = []; t: number[] = [];
  constructor(readonly l: Line) {
    const c = new THREE.CatmullRomCurve3(l.axis.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal'), n = Math.round(c.getLength());
    for (const v of c.getSpacedPoints(n)) { this.p.push([v.x, v.z]); this.t.push((v.x - l.zero[0]) * l.d[0] + (v.z - l.zero[1]) * l.d[1]); }
    this.p.forEach((_, i) => { const a = this.p[Math.max(0, i - 1)], b = this.p[Math.min(n, i + 1)], h = Math.hypot(b[0] - a[0], b[1] - a[1]); this.n.push([-(b[1] - a[1]) / h, (b[0] - a[0]) / h]); });
  }
  /** Номер точки оси (дробный) у отсчёта t. */
  index(t: number) { let i = 1; while (i < this.t.length - 1 && this.t[i] < t) i++; return Math.max(0, Math.min(this.t.length - 1, i - 1 + (t - this.t[i - 1]) / (this.t[i] - this.t[i - 1]))); }
  /** Точка в q метрах правее оси. */
  at(i: number, q: number): V2 { const a = Math.min(this.p.length - 2, Math.floor(i)), f = i - a, m = (k: 'p' | 'n', j: 0 | 1) => this[k][a][j] * (1 - f) + this[k][a + 1][j] * f; return [m('p', 0) + m('n', 0) * q, m('p', 1) + m('n', 1) * q]; }
  /** Точка по прямой улице. */
  pt([t, o]: V2): V2 { const { zero, d } = this.l; return [zero[0] + d[0] * t - d[1] * o, zero[1] + d[1] * t + d[0] * o]; }
}
let lines: Track[] | null = null;
const tracks = () => (lines ??= LINES.map((l) => new Track(l)));
/** Точка у оси трамвая на Машерова и Козлова: s — путь по кривой оси от (516.07, −624.31) к перекрёстку, q — вправо от оси (для разметки, src/junctionMarks.ts). */
export const alongTram = (s: number, q: number): V2 => { const k = tracks()[0]; return k.at(k.index(-73.92) + s, q); };
type P3 = [number, number, number];
const quad = (m: Mesher, a: P3, b: P3, c: P3, d: P3, n: P3, k: THREE.Color, uv?: [V2, V2, V2, V2]) => { m.tri(a, b, c, n, k, uv && [uv[0], uv[1], uv[2]]); m.tri(a, c, d, n, k, uv && [uv[0], uv[2], uv[3]]); };
const C = (s: string) => new THREE.Color(s);

// ---------- Полотно и рельсы: слои земли поверх асфальта, под разметкой ----------
/** Бетонные плиты на половину полотна (один путь): 6 м вдоль, поперёк — вся половина; у рельсов плиты темнее. */
function slabMap(width: number, gap: number) {
  const W = 1024, H = 512, el = document.createElement('canvas'); el.width = W; el.height = H; const c = el.getContext('2d', { willReadFrequently: true })!, px = H / width;
  c.fillStyle = '#b3a58b'; c.fillRect(0, 0, W, H);
  const axis = gap / 2, r0 = axis - (GAUGE + HEAD) / 2, r1 = axis + (GAUGE + HEAD) / 2, cuts = [0, r0, r1, width];
  for (let k = 0; k < 3; k++) for (let i = 0; i < 4; i++) { const v = (hash(i * 3.7 + k * 9.1) - 0.5) * 26; c.fillStyle = `rgba(${v > 0 ? '255,240,210' : '70,55,35'},${Math.abs(v) / 100})`; c.fillRect((i * W) / 4, cuts[k] * px, W / 4, (cuts[k + 1] - cuts[k]) * px); }
  for (let i = 0; i < 260; i++) { const x = hash(i * 1.3) * W, y = hash(i * 2.9) * H, r = 6 + hash(i * 4.1) * 46; const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, `rgba(${hash(i) < 0.6 ? '92,74,48' : '214,200,172'},0.10)`); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; for (const s of [0, W, -W]) { c.save(); c.translate(s, 0); c.fillRect(x - r, y - r, 2 * r, 2 * r); c.restore(); } }
  for (const r of [r0, r1]) { const g = c.createLinearGradient(0, (r - 0.42) * px, 0, (r + 0.42) * px); g.addColorStop(0, 'rgba(66,48,30,0)'); g.addColorStop(0.5, 'rgba(58,42,27,0.62)'); g.addColorStop(1, 'rgba(66,48,30,0)'); c.fillStyle = g; c.fillRect(0, (r - 0.42) * px, W, 0.84 * px); }
  const d = c.getImageData(0, 0, W, H); for (let i = 0; i < d.data.length; i += 4) { const n = (hash(i * 0.73) - 0.5) * 22; for (let k = 0; k < 3; k++) d.data[i + k] += n; } c.putImageData(d, 0, 0);
  c.fillStyle = 'rgba(48,38,26,0.75)'; for (let i = 0; i < 4; i++) c.fillRect((i * W) / 4, 0, 3, H); for (const y of [0.02, width - 0.04]) c.fillRect(0, y * px, W, 3);
  const t = new THREE.CanvasTexture(el); t.flipY = false; t.wrapS = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; return t;
}
export function tramGround(layer: (m: Mesher, maps: tex.Pbr | null, rough?: number, tint?: number) => THREE.MeshStandardMaterial) {
  const white = C('#ffffff'), rail = new Mesher(), groove = new Mesher(), steel = C('#a9adb0'), dirt = C('#1d1a17');
  const apron = new Mesher(), pale = C('#a3967f'), WIDE = 4;
  for (const k of tracks()) {
    const { bed, gap, slabs } = k.l, slab = new Mesher(), g0 = gap[gap.length - 1][1];
    // Полоса между двумя краями, которые меняются вдоль пути; v0 и v1 — поперёк картинки
    const strip = (m: Mesher, q0: (t: number) => number, q1: (t: number) => number, c: THREE.Color, a: number, b: number, v?: (q: number, t: number) => number) => {
      for (let i = Math.max(0, Math.floor(a)); i < Math.min(k.p.length - 1, b); i++) {
        const j = i + 1, [s, e] = [k.t[i], k.t[j]], [p, q, r, u] = ([[i, q0(s)], [j, q0(e)], [j, q1(e)], [i, q1(s)]] as V2[]).map((o): P3 => { const [x, z] = k.at(o[0], o[1]); return [x, 0, z]; });
        quad(m, p, u, r, q, [0, 1, 0], c, v && [[i / 6, v(q0(s), s)], [i / 6, v(q1(s), s)], [j / 6, v(q1(e), e)], [j / 6, v(q0(e), e)]]);
      }
    };
    // Пятна у рельсов на картинке держатся рельсов и там, где зазор между путями другой
    const v = (q: number, t: number) => (Math.abs(q) - val(gap, t) / 2 + g0 / 2) / WIDE;
    for (const [a, b] of slabs) { strip(slab, () => 0, (t) => val(bed[1], t), white, k.index(a), k.index(b), v); strip(slab, (t) => -val(bed[0], t), () => 0, white, k.index(a), k.index(b), v); }
    if (k === tracks()[0]) { strip(apron, (t) => val(bed[1], t), () => 6.6, pale, k.index(39), k.index(55.5)); strip(apron, () => -5.9, (t) => -val(bed[0], t), pale, k.index(82), k.index(101)); }
    layer(slab, null, 0.92).map = slabMap(WIDE, g0);
    for (const e of [-1, 1]) for (const s of [-1, 1]) { const q = (d: number) => (t: number) => (e * val(gap, t)) / 2 + (s * (GAUGE + HEAD)) / 2 + d; strip(groove, q(-0.075), q(0.075), dirt, 0, 1e9); strip(rail, q(-HEAD / 2), q(HEAD / 2), steel, 0, 1e9); }
  }
  layer(apron, null, 0.92);
  layer(groove, null, 0.9); layer(rail, null, 0.28).metalness = 0.75;
}

// ---------- Опоры ----------
/** Опоры стоят по замеру, а асфальт под ними местами ещё не сверен: такую опору отодвигаем наружу до края. Когда дорога встанет на место, сдвиг сам станет нулевым. */
function settle(k: Track, onRoad: (x: number, z: number) => boolean) {
  for (const [list, e] of [[k.l.right, 1], [k.l.left, -1]] as const) list.forEach((q, n) => {
    const p = k.pt(q), i = Math.round(k.index(q[0])), [nx, nz] = k.n[i], [dx, dz] = k.l.d; let s = 0; while (s < 5 && onRoad(p[0] + nx * e * s, p[1] + nz * e * s)) s += 0.25;
    if (s > 0 && s < 5) { const a = p[0] + nx * e * s - k.l.zero[0], b = p[1] + nz * e * s - k.l.zero[1]; list[n] = [a * dx + b * dz, b * dx - a * dz]; }
  });
}
/** Фонари, на которых держатся провода: точка и поворот, как у остальных фонарей города. */
export const tramLamps = (onRoad: (x: number, z: number) => boolean) => tracks().flatMap((k) => { settle(k, onRoad); const [x, z] = k.l.d; return [...k.l.right.map((q) => ({ p: k.pt(q), a: Math.atan2(z, -x) - Math.PI / 2 })), ...k.l.left.map((q) => ({ p: k.pt(q), a: Math.atan2(-z, x) - Math.PI / 2 }))]; });
/** Здесь опоры расставлены по месту, фонари по общему правилу не нужны. */
export const tramStreet = (x: number, z: number) => tracks().some((k) => { if ([...k.l.right, ...k.l.left].some((q) => { const p = k.pt(q); return Math.hypot(p[0] - x, p[1] - z) < 6; })) return true; const a = x - k.l.zero[0], b = z - k.l.zero[1], [dx, dz] = k.l.d, t = a * dx + b * dz, r = [...k.l.right, ...k.l.left].map((q) => q[0]); if (t < Math.min(...r) - 15 || t > Math.max(...r) + 15 ) return false; const i = Math.round(k.index(t)); return Math.abs((x - k.p[i][0]) * k.n[i][0] + (z - k.p[i][1]) * k.n[i][1]) < (k === lines![0] && t > 47 && t < 97 ? 8 : 24); });

// ---------- Остановка ----------
/** Выше обычного бордюра (0,15): пока площадка не вырезана из асфальта, под ней проходит бордюр, и на равной высоте он проступал пятнами. */
const TOP = 0.17;
/** Площадка: t от и до; round — радиус скруглённого носа в начале и в конце (0 — прямой край); край у рельсов и край у машин; высота; где жёлтая полоса;
 * mid — середина навесов, их начала и длина. Понижение на переходе (t 91–99) видно на панораме 2026 года (x+0639_z-0505, h218). */
interface Stop { t0: number; t1: number; round: V2; rail: Tab; road: Tab; top: Tab; yellow?: V2; fence?: V2; mid: number; shelters: number[]; len: number }
const STOPS: Stop[] = [
  { t0: -17, t1: 40.3, round: [2.2, 0], rail: [[-20, -1.4], [-15, -0.1], [-8, 1], [0, 1.4], [8, 1.6], [40, 1.65]], road: [[-20, 2.6], [-17, 3.1], [-10, 3.95], [0, 4.6], [40, 4.75]], top: [[39, TOP], [40.3, 0.02]], yellow: [-7.5, 39], fence: [-8, 39], mid: 3.15, shelters: [1.6, 13.6], len: 9.8 },
  { t0: 48.6, t1: 53, round: [0.3, 1.6], rail: [[0, 2.3]], road: [[0, 5.4]], top: [[0, TOP]], mid: 0, shelters: [], len: 0 },
  // Козлова: край у машин — 4,15 м от наружного рельса по снимку с беспилотника (t 90…165), конец стоп-линии по Esri 2025 года там же
  { t0: 86.8, t1: 166.3, round: [2.4, 2.4], rail: [[87, -3.9], [110, -3.8], [130, -3.7]], road: [[87, -7.35], [105, -7.25], [130, -7.15], [150, -7.1], [166, -6.95]], top: [[90, TOP], [91.2, 0.02], [99.4, 0.02], [100.6, TOP]], yellow: [100.4, 141.3], fence: [101, 164], mid: -5.42, shelters: [118.8, 130.6, 142.1], len: 9.8 },
];
const sideOf = (s: Stop) => Math.sign(val(s.road, s.t0) - val(s.rail, s.t0));
/** Отсчёты t вдоль площадки и её край у рельсов (p) и у машин (q) в каждом: по ним строится настил и вырезается асфальт. */
function edges(s: Stop, extra: number[] = []) {
  const [r0, r1] = s.round, bow = (u: number, r: number) => (r > 0 && u < r ? Math.sqrt(Math.max(0, 1 - (1 - u / r) ** 2)) : 1), marks = new Set<number>([s.t0, s.t1, ...extra]);
  for (let i = 1; i < 8; i++) { const u = 1 - Math.cos((i / 8) * (Math.PI / 2)); marks.add(s.t0 + r0 * u); marks.add(s.t1 - r1 * u); }
  for (let t = Math.ceil(s.t0); t < s.t1; t++) marks.add(t);
  return [...marks].filter((t) => t >= s.t0 && t <= s.t1).sort((a, b) => a - b).map((t) => { const f = bow(t - s.t0, r0) * bow(s.t1 - t, r1), a = val(s.rail, t), b = val(s.road, t), m = (a + b) / 2; return { t, p: m + (a - m) * f, q: m + (b - m) * f }; });
}
/** Контуры площадок в метрах карты: по ним сеть дорог вырезает асфальт под площадкой (вставка сессии «Дороги и игра»). */
export function tramPlatforms(): V2[][] {
  const { zero, d } = LINES[0], pt = (t: number, o: number): V2 => [zero[0] + d[0] * t - d[1] * o, zero[1] + d[1] * t + d[0] * o];
  return STOPS.map((s) => {
    const cuts = edges(s), ring = [...cuts.map((c) => pt(c.t, c.p)), ...cuts.slice().reverse().map((c) => pt(c.t, c.q))];
    return ring.filter((q, i) => { const o = ring[(i + ring.length - 1) % ring.length]; return Math.hypot(q[0] - o[0], q[1] - o[1]) > 0.02; });
  });
}
/** Место занято настоящей площадкой: остановка по общему правилу здесь не ставится. */
export const tramStop = (x: number, z: number) => { const { zero, d } = LINES[0], a = x - zero[0], b = z - zero[1], t = a * d[0] + b * d[1], o = b * d[0] - a * d[1]; return STOPS.some((s) => t > s.t0 - 5 && t < s.t1 + 5 && o > Math.min(val(s.rail, t), val(s.road, t)) - 1.5 && o < Math.max(val(s.rail, t), val(s.road, t)) + 3.5); };
type G = THREE.BufferGeometry;
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** Детали одного материала; цвет — в вершинах. */
class Kit {
  list: G[] = [];
  add(g: G, color: string, m?: THREE.Matrix4) { const o = g.index ? g.toNonIndexed() : g, c = C(color), n = o.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); o.setAttribute('color', new THREE.BufferAttribute(a, 3)); if (m) o.applyMatrix4(m); this.list.push(o); }
  mesh(scene: THREE.Scene, mat: THREE.Material, shadow = true) { if (!this.list.length) return; const o = new THREE.Mesh(glow(mergeGeometries(this.list)), mat); o.castShadow = shadow; o.receiveShadow = true; scene.add(o); }
}
/** Свет соседних фонарей ночью: без него навесы и площадка были чёрными. */
const glow = (g: THREE.BufferGeometry, k = 0.32) => g.setAttribute('lampGlow', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(k), 1));
const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const tube = (pts: THREE.Vector3[], r: number, seg = 8, sides = 6) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), seg, r, sides);
/** Прутья ограды: белые полосы на прозрачном, цвет даёт вершина; метр на картинку. */
const bars = () => { const el = document.createElement('canvas'); el.width = 256; el.height = 8; const c = el.getContext('2d')!; c.fillStyle = 'rgba(255,255,255,0.02)'; c.fillRect(0, 0, 256, 8); c.fillStyle = '#fff'; for (let i = 0; i < 8; i++) c.fillRect(i * 32 + 13, 0, 5, 8); const t = new THREE.CanvasTexture(el); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; };
/** Щиты в навесах: свои условные виды города, четыре рядом (на месте — фотографии, их не копируем). */
const posters = () => {
  const el = document.createElement('canvas'); el.width = 1024; el.height = 192; const c = el.getContext('2d')!;
  // небо, дальняя застройка в дымке, ближняя темнее, деревья; у каждого щита своё время суток
  [['#16386f', '#7f9cc0', '#8b8a86', '#4d4a47'], ['#0a1230', '#2b3f73', '#3a3442', '#1d1a24'], ['#48566a', '#a3a8ad', '#7c7f83', '#34373b'], ['#27336a', '#b9764f', '#6b4a4a', '#35242a']].forEach(([a, b, far, near], i) => {
    const x = i * 256, g = c.createLinearGradient(0, 0, 0, 150); g.addColorStop(0, a); g.addColorStop(1, b); c.fillStyle = g; c.fillRect(x, 0, 256, 192);
    c.save(); c.beginPath(); c.rect(x, 0, 256, 192); c.clip();
    for (let k = 0; k < 14; k++) { c.fillStyle = `rgba(255,250,240,${0.03 + hash(k + i * 9) * 0.05})`; c.beginPath(); c.ellipse(x + hash(k * 3 + i) * 256, 20 + hash(k * 5 + i) * 60, 40 + hash(k) * 40, 6 + hash(k * 7) * 8, 0, 0, 7); c.fill(); }
    for (const [col, base, tall] of [[far, 138, 30], [near, 158, 46]] as const) for (let k = 0; k < 9; k++) { const w = 20 + hash(i * 7 + k + tall) * 30, h = tall * (0.5 + hash(i * 11 + k * 3 + tall)), u = x - 8 + k * 30; c.fillStyle = col; c.fillRect(u, base - h, w, h + 40); if (hash(i * 5 + k + tall) > 0.72) { c.fillRect(u + w / 2 - 5, base - h - 20, 10, 20); c.beginPath(); c.arc(u + w / 2, base - h - 20, 6, Math.PI, 0); c.fill(); c.fillRect(u + w / 2 - 0.7, base - h - 38, 1.4, 14); } c.fillStyle = i % 2 ? 'rgba(255,205,120,0.55)' : 'rgba(20,24,30,0.35)'; for (let y = base - h + 5; y < base + 10; y += 7) for (let q = u + 3; q < u + w - 3; q += 5) if (hash(q * 1.3 + y * 2.7) > 0.35) c.fillRect(q, y, 2, 3); }
    c.fillStyle = '#141d14'; for (let k = 0; k < 26; k++) { c.beginPath(); c.arc(x + k * 10.4, 172 + hash(k) * 6, 9 + hash(k + i) * 9, 0, 7); c.fill(); } c.fillRect(x, 176, 256, 16); c.restore();
  });
  const t = new THREE.CanvasTexture(el); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
};
export function tramWalls(add: (a: V2, b: V2, o: Building) => void) {
  const [k] = tracks();
  for (const l of tracks()) for (const [a, b] of l.l.fence) { const i0 = l.index(a), i1 = l.index(b), n = Math.ceil((i1 - i0) / 6); for (let i = 0; i < n; i++) { const p = l.at(i0 + ((i1 - i0) * i) / n, 0), q = l.at(i0 + ((i1 - i0) * (i + 1)) / n, 0); add(p, q, { id: 0, kind: 'fence', h: 1, min: 0, outer: [p, q], holes: [] }); } }
  for (const s of STOPS) for (const t of s.shelters) { const e = sideOf(s), r = [[t, s.mid + e * 1.2], [t + s.len, s.mid + e * 1.2], [t + s.len, s.mid + e * 0.6], [t, s.mid + e * 0.6]].map((q) => k.pt(q as V2)); r.forEach((p, i) => add(p, r[(i + 1) % 4], { id: 0, kind: 'stop', h: 2.6, min: 0, outer: r, holes: [] })); }
}
/** Всё, что стоит на земле у путей. Собирается на нуле, на рельеф поднимается вместе со сценой; провода — сразу на своей высоте. */
export function buildTram(scene: THREE.Scene, note: (kind: string, x: number, z: number) => void) {
  const metal = new Kit(), net = new Kit(), roof = new Kit(), wood = new Kit(), ads = new Kit(), [main] = tracks(), GREY = '#b9bfc0', BRONZE = '#6d614b';
  /** Местные оси: x вдоль, z — вправо по ходу x. */
  const frame = (p: V2, d: V2) => new THREE.Matrix4().set(d[0], 0, -d[1], p[0], 0, 1, 0, 0, d[1], 0, d[0], p[1], 0, 0, 0, 1);
  const rail = (a: V2, b: V2, y0: number, y1: number, color: string) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), g = new THREE.PlaneGeometry(l, y1 - y0).translate(l / 2, (y0 + y1) / 2, 0), u = g.attributes.uv; for (let i = 0; i < 4; i++) u.setX(i, u.getX(i) * Math.max(1, Math.round(l))); net.add(g, color, frame(a, [(b[0] - a[0]) / l, (b[1] - a[1]) / l])); };
  // Ограда между путями: секции 2,5 м, у каждой свои стойки, поэтому на стыке их две
  for (const k of tracks()) for (const [t0, t1] of k.l.fence) {
    const i0 = k.index(t0), i1 = k.index(t1), n = Math.round((i1 - i0) / 2.5);
    for (let i = 0; i < n; i++) {
      const a = k.at(i0 + ((i1 - i0) * i) / n, 0), b = k.at(i0 + ((i1 - i0) * (i + 1)) / n, 0), l = Math.hypot(b[0] - a[0], b[1] - a[1]), m = frame(a, [(b[0] - a[0]) / l, (b[1] - a[1]) / l]);
      for (const x of [0.07, l - 0.07]) metal.add(box(0.05, 1.05, 0.05, x, 0.525, 0), BRONZE, m); for (const y of [0.16, 0.95]) metal.add(box(l - 0.14, 0.035, 0.035, l / 2, y, 0), BRONZE, m); metal.add(box(0.24, 0.1, 0.05, 0, 0.32, 0), BRONZE, m);
      const c = (x: number): V2 => [a[0] + ((b[0] - a[0]) * x) / l, a[1] + ((b[1] - a[1]) * x) / l]; rail(c(0.07), c(l - 0.07), 0.16, 0.95, BRONZE);
    }
  }
  // Площадки
  const deck = new Mesher(), edge = new Mesher(), asphalt = C('#6d6c69'), yellow = C('#d8a526'), stone = C('#8f8d88');
  for (const s of STOPS) {
    const e = sideOf(s), [dx, dz] = main.l.d, P = (t: number, o: number, y: number): P3 => { const p = main.pt([t, o]); return [p[0], y, p[1]]; };
    // Нормаль берётся из самой грани и разворачивается наружу
    const face = (m: Mesher, a: P3, b: P3, c: P3, d: P3, out: P3, k: THREE.Color) => {
      const u = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], w = [d[0] - b[0], d[1] - b[1], d[2] - b[2]], n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(n[0], n[1], n[2]); if (l < 1e-6) return;
      const f = Math.sign(n[0] * out[0] + n[1] * out[1] + n[2] * out[2]) || 1, v: P3 = [(n[0] * f) / l, (n[1] * f) / l, (n[2] * f) / l]; if (f > 0) quad(m, a, b, c, d, v, k); else quad(m, a, d, c, b, v, k);
    };
    // Срез площадки: край у рельсов, край жёлтой полосы, край у машин, высота
    const list = edges(s, [...s.top.map((v) => v[0]), ...(s.yellow ?? [])]).map(({ t, p, q }) => ({ t, p, w: Math.abs(q - p) > 0.3 ? p + e * 0.3 : (p + q) / 2, q, y: val(s.top, t) }));
    const up: P3 = [0, 1, 0], toRail: P3 = [dz * e, 0, -dx * e], toRoad: P3 = [-dz * e, 0, dx * e];
    for (let i = 1; i < list.length; i++) {
      const [a, b] = [list[i - 1], list[i]], mid = (a.t + b.t) / 2, tint = s.yellow && mid > s.yellow[0] && mid < s.yellow[1] ? yellow : stone;
      face(edge, P(a.t, a.p, a.y), P(b.t, b.p, b.y), P(b.t, b.w, b.y), P(a.t, a.w, a.y), up, tint); face(deck, P(a.t, a.w, a.y), P(b.t, b.w, b.y), P(b.t, b.q, b.y), P(a.t, a.q, a.y), up, asphalt);
      face(edge, P(a.t, a.p, 0), P(b.t, b.p, 0), P(b.t, b.p, b.y), P(a.t, a.p, a.y), toRail, tint); face(edge, P(a.t, a.q, 0), P(b.t, b.q, 0), P(b.t, b.q, b.y), P(a.t, a.q, a.y), toRoad, stone);
    }
    for (const [c, k] of [[list[0], -1], [list[list.length - 1], 1]] as const) face(edge, P(c.t, c.p, 0), P(c.t, c.q, 0), P(c.t, c.q, c.y), P(c.t, c.p, c.y), [dx * k, 0, dz * k], stone);
    if (!s.fence) continue;
    // Ограда со стороны машин — между навесами и по концам; стойки отогнуты к дороге
    const gaps: [number, number][] = []; let from = s.fence[0]; for (const t of s.shelters) { if (t - from > 0.8) gaps.push([from, t - 0.15]); from = t + s.len + 0.15; } gaps.push([from, s.fence[1]]);
    for (const [a, b] of gaps) { const n = Math.max(1, Math.round((b - a) / 2)); for (let i = 0; i <= n; i++) { const m = frame(main.pt([a + ((b - a) * i) / n, val(s.road, a + ((b - a) * i) / n) - e * 0.35]), [dx * e, dz * e]); metal.add(tube([v3(0, TOP, 0), v3(0, 0.95, 0), v3(0, 1.16, 0.05), v3(0, 1.25, 0.2)], 0.028, 7, 5), GREY, m); if (i < n) { const w = ((b - a) / n) * e; for (const [y, z] of [[0.32, 0], [1.02, 0], [1.25, 0.2]]) metal.add(box(Math.abs(w), 0.045, 0.045, w / 2, y, z), GREY, m); } } for (let i = 0; i < n; i++) { const [u, w] = [i, i + 1].map((j) => { const t = a + ((b - a) * j) / n; return main.pt([t, val(s.road, t) - e * 0.35]); }); rail(u, w, 0.32, 1.02, GREY); } }
    for (const t of s.shelters) {
      // z — к рельсам; ноль — середина площадки
      const L = s.len, m = frame(main.pt([e > 0 ? t + L : t, s.mid]), [-dx * e, -dz * e]).multiply(new THREE.Matrix4().makeTranslation(0, TOP, 0)), arc = [v3(0, 0, -1.12), v3(0, 1, -0.86), v3(0, 2, -0.56), v3(0, 2.38, -0.3), v3(0, 2.52, 0.1), v3(0, 2.5, 0.62)], top = arc.slice(2);
      const move = (g: G, x: number) => g.translate(x, 0, 0);
      for (const x of [0.06, L / 2, L - 0.06]) { metal.add(move(tube(arc, 0.055, 16, 7), x), GREY, m); metal.add(box(0.16, 0.5, 0.3, x, 0.22, -1.06), GREY, m); }
      for (let i = 1; i < 10; i++) if (i !== 5) metal.add(move(tube(top, 0.026, 9, 5), (L * i) / 10), GREY, m);
      for (const q of [arc[2], arc[3], arc[5]]) metal.add(box(L, 0.055, 0.055, L / 2, q.y, q.z), GREY, m); metal.add(box(L, 0.05, 0.05, L / 2, 0.98, -0.865), GREY, m);
      for (let i = 2; i < 5; i++) { const a = arc[i], b = arc[i + 1], h = Math.hypot(b.y - a.y, b.z - a.z); roof.add(new THREE.PlaneGeometry(L, h).rotateX(Math.atan2(b.z - a.z, b.y - a.y)).translate(L / 2, (a.y + b.y) / 2, (a.z + b.z) / 2), '#565d60', m); }
      for (let i = 0; i < 4; i++) { const w = L / 4 - 0.36, x = (L * (i + 0.5)) / 4, tilt = Math.atan2(0.3, 1), g = new THREE.PlaneGeometry(w, 1.08).rotateX(tilt).translate(x, 1.53, -0.7), u = g.attributes.uv; for (let j = 0; j < 4; j++) u.setX(j, (u.getX(j) + i) / 4); ads.add(g, '#ffffff', m); for (const k of [-1, 1]) metal.add(new THREE.BoxGeometry(0.05, 1.14, 0.05).rotateX(tilt).translate(x + k * (w / 2 + 0.03), 1.53, -0.7), GREY, m); }
      for (let i = 0; i < 2; i++) { // две скамьи: оранжевая спинка с двумя арками, тёмное сиденье
        const w = L / 2 - 0.5, x0 = (L * i) / 2 + 0.25, sh = new THREE.Shape(); sh.moveTo(0, 0.42); sh.lineTo(0, 0.78); sh.quadraticCurveTo(0, 0.95, 0.22, 0.95); sh.lineTo(w - 0.22, 0.95); sh.quadraticCurveTo(w, 0.95, w, 0.78); sh.lineTo(w, 0.42); sh.closePath();
        for (const k of [0, 1]) { const a = 0.1 + (k * w) / 2, b = a + w / 2 - 0.2, h = new THREE.Path(); h.moveTo(a, 0.5); h.lineTo(b, 0.5); h.quadraticCurveTo(b - 0.05, 0.8, b - 0.45, 0.8); h.lineTo(a + 0.45, 0.8); h.quadraticCurveTo(a + 0.05, 0.8, a, 0.5); sh.holes.push(h); }
        wood.add(new THREE.ExtrudeGeometry(sh, { depth: 0.07, bevelEnabled: false, curveSegments: 5 }).translate(x0, 0, -0.62), '#94431c', m);
        for (let k = 0; k < 4; k++) wood.add(box(w - 0.04, 0.04, 0.09, x0 + w / 2, 0.45, -0.49 + k * 0.105), '#6a3a22', m); for (const k of [0.22, 0.78]) { metal.add(box(0.09, 0.43, 0.09, x0 + w * k, 0.215, -0.34), GREY, m); metal.add(box(0.07, 0.05, 0.46, x0 + w * k, 0.41, -0.34), GREY, m); }
      }
      for (const x of [0, L]) { const v = v3(x, 0, 0).applyMatrix4(m); note('stop', v.x, v.z); }
    }
  }
  const std = (o: THREE.MeshStandardMaterialParameters) => { const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, ...o }); lampTouched(m); return m; }, flat = (m: Mesher, mat: THREE.Material) => { const o = new THREE.Mesh(glow(m.geometry(), 0.12), mat); o.receiveShadow = true; scene.add(o); };
  flat(deck, std({ ...tex.pbr('asphalt', 0.3, false), roughness: 1 })); flat(edge, std({ roughness: 0.85 }));
  metal.mesh(scene, std({ roughness: 0.5, metalness: 0.3 })); wood.mesh(scene, std({ roughness: 0.6 })); ads.mesh(scene, std({ map: posters(), roughness: 0.35 }));
  net.mesh(scene, std({ map: bars(), transparent: true, depthWrite: false, roughness: 0.6 }), false); roof.mesh(scene, std({ transparent: true, opacity: 0.8, roughness: 0.25, metalness: 0.1 }));

  // Провода: над каждым путём — контактный, поперёк улицы — растяжки между опорами. Высота условная: 5,8 м над рельсом
  const w: number[] = [], seg = (a: P3, b: P3) => w.push(...a, ...b), H = 5.8;
  for (const k of tracks()) {
    const last = k.p.length - 1; for (const e of [-1, 1]) for (let i = 0; i < last; i += 4) { const [a, b] = [i, Math.min(last, i + 4)].map((j): P3 => { const p = k.at(j, (e * val(k.l.gap, k.t[j])) / 2); return [p[0], groundAt(p[0], p[1]) + H, p[1]]; }); seg(a, b); }
    k.l.right.forEach((r, n) => {
      const a = k.pt(r), b = k.pt(k.l.left[n]), i = k.index((r[0] + k.l.left[n][0]) / 2), over = (q: number, y: number): P3 => { const p = k.at(i, q); return [p[0], groundAt(p[0], p[1]) + y, p[1]]; }, g = val(k.l.gap, r[0]) / 2, chain: P3[] = [[a[0], groundAt(...a) + 7.2, a[1]], over(g, H + 0.45), over(-g, H + 0.45), [b[0], groundAt(...b) + 7.2, b[1]]];
      for (let j = 1; j < 4; j++) seg(chain[j - 1], chain[j]); for (const e of [-g, g]) seg(over(e, H + 0.45), over(e, H));
    });
  }
  const wires = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(w, 3)), new THREE.LineBasicMaterial({ color: 0x23262a, transparent: true, opacity: 0.75 })); wires.userData.level = true; scene.add(wires);
}
