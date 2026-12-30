import * as THREE from 'three';
import { Mesher } from './geom';
import { axisPoint } from './streetMarks';
import type { V2 } from './types';

/**
 * Накладные красные бруски на асфальте и гибкие столбики на них — отделяют штриховки улицы Румянцева от полос.
 * Места — с панорам 2026 года (x+0546…0598), развёрнутых в вид сверху; точность 0,3–0,5 м. Держатся на болтах, для машины не стена.
 */
const ID = 'rumyanceva';
/** На осевой Фрунзе перед «зеброй» у Войскового (панорама x+0446_z+0099): бруски и столбики в системе fz. */
const FRUNZE_BARS: [number, number, number, number][] = [[219.7, 0, 221.6, 0], [223.2, 0, 225.2, 0], [226.9, 0, 228.6, 0]], FRUNZE_POSTS: V2[] = [[224.3, 0], [227.8, 0]];
/** Бруски: s и o начала, s и o конца. */
const BARS: [number, number, number, number][] = [
  [16.7, 2.1, 18.6, 2.1], [21, 2.12, 22.9, 2.15], [29.2, 2.08, 31.5, 2.08], [33.6, 2, 35.5, 2],
  [37.2, 6.4, 39.1, 5.88], [39.5, 5.78, 41.3, 5.3], [41.8, 5.2, 43.1, 4.85], [44.9, 4.35, 46.8, 3.85], [47, 3.8, 48.9, 3.28], [49.3, 3.15, 51.2, 2.65],
  [51.2, 3.7, 50.8, 5.7]];
/** Столбики высотой 0,75 м: s, o. Последние три — у въезда к воротам за мощёным выступом. */
const POSTS: V2[] = [[30.2, 2.08], [34.6, 2], [38.2, 6.13], [40.5, 5.52], [42.6, 5], [45.9, 4.1], [48.2, 3.47], [50.6, 2.82], [51, 4.7], [121.8, 2.5], [122.9, 3.9], [123.8, 5.7]];

/** Столбики на островке у угла Янки Купалы и Кирова (участок kupaly-yug3; снимок 2025 года и панорама x+0046_z+0518 2026 года, до 0,4 м). */
const KIROVA_POSTS: V2[] = [[5.1, 7.5], [6.7, 6.95], [8.3, 6.75], [10, 6.75], [11.8, 6.75], [13.6, 6.75], [15.4, 6.75], [16.6, 7.1]];
/** Интернациональная (система kii, панорамы 2026 года, до 0,5 м): столбики на двух островках справа и вдоль зоны высадки школьников, между ними тёмные бруски; у зоны шаг взят ровным, видна примерно половина. */
const INTER_POSTS: V2[] = [[98.2, 3.2], [97.6, 9.55], [99.4, 9.75], [100.9, 10.75], [102, 11.4], [115.6, 10.8], [116.7, 9.6], [118.4, 8.95], [120.4, 8.95], [122.4, 8.95], [124.2, 8.95], [141.4, 3.95], ...[145, 148.6, 152.2, 155.8, 159.4, 163].map((s): V2 => [s, 3.85])];
const INTER_BARS: [number, number, number, number][] = [142.2, 145.8, 149.4, 153, 156.6, 160.2].map((s) => [s, 3.88, s + 2, 3.86]);
/** Там же: каменные полушария на тротуаре за жёлтой линией, шаг 2,8 м; расстояние до бордюра около 0,6 м. */
const DOMES: V2[] = [[323, 380], [385, 449]].flatMap(([a, b]) => Array.from({ length: Math.floor((b - a) / 2.8) + 1 }, (_, i): V2 => { const s = a + i * 2.8; return [s, s < 330 ? 10.35 : s < 400 ? 10.35 + (s - 330) * 0.0217 : 11.87 + (s - 400) * 0.031]; }));

export function buildRoadPosts(scene: THREE.Scene) {
  const m = new Mesher(), brick = new THREE.Color('#a8524c'), dark = new THREE.Color('#3c3c3e'), stone = new THREE.Color('#b9b2a6'), red = new THREE.Color('#cf2b2b'), white = new THREE.Color('#f1f1ee');
  const prism = (ring: V2[], y0: number, y1: number, color: THREE.Color) => { ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length]; m.wall(b, a, y0, b, a, y1, color); }); m.flat(ring, [], y1, color); };
  for (const [id, [s0, o0, s1, o1]] of [...BARS.map((b) => [ID, b] as const), ...FRUNZE_BARS.map((b) => ['fz', b] as const), ...INTER_BARS.map((b) => ['kii', b] as const)]) {
    const a = axisPoint(id, s0, o0), b = axisPoint(id, s1, o1), l = Math.hypot(b[0] - a[0], b[1] - a[1]), d: V2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    const at = (t: number, w: number): V2 => [a[0] + d[0] * t - d[1] * w, a[1] + d[1] * t + d[0] * w];
    prism([at(0.12, -0.16), at(l - 0.12, -0.16), at(l, 0), at(l - 0.12, 0.16), at(0.12, 0.16), at(0, 0)], 0, 0.11, id === 'kii' ? dark : brick);
  }
  for (const [id, [s, o]] of [...POSTS.map((p) => [ID, p] as const), ...FRUNZE_POSTS.map((p) => ['fz', p] as const), ...KIROVA_POSTS.map((p) => ['kupaly-yug3', p] as const), ...INTER_POSTS.map((p) => ['kii', p] as const)]) {
    const p = axisPoint(id, s, o), ring = (r: number) => Array.from({ length: 8 }, (_, i): V2 => [p[0] + Math.cos((i * Math.PI) / 4) * r, p[1] + Math.sin((i * Math.PI) / 4) * r]);
    prism(ring(0.1), 0, 0.16, red);
    for (const [y0, y1, color] of [[0.16, 0.42, red], [0.42, 0.5, white], [0.5, 0.58, red], [0.58, 0.66, white], [0.66, 0.78, red]] as const) prism(ring(0.045), y0, y1, color);
  }
  for (const [s, o] of DOMES) {
    const p = axisPoint('kii', s, o), at = (i: number, r: number): V2 => [p[0] + Math.cos((i * Math.PI) / 4) * r, p[1] + Math.sin((i * Math.PI) / 4) * r];
    for (const [r0, y0, r1, y1] of [[0.32, 0, 0.3, 0.24], [0.3, 0.24, 0.18, 0.38]]) for (let i = 0; i < 8; i++) m.wall(at(i + 1, r0), at(i, r0), y0, at(i + 1, r1), at(i, r1), y1, stone);
    m.flat(Array.from({ length: 8 }, (_, i) => at(i, 0.18)), [], 0.38, stone);
  }
  const mesh = new THREE.Mesh(m.geometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide })); mesh.castShadow = true; scene.add(mesh);
}
