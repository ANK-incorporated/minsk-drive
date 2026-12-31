import * as THREE from 'three';
import { Mesher, hash } from './geom';
import { placeAt } from './roadModel';
import type { V2 } from './types';

// Газон с цветником у бордюра проспекта: от парка у Янки Купалы до моста и за Козлова.
// Отступы — метры от грани бордюра наружу, по панорамам 2026 года (references/zamery/prospekt-trotuar.md): трава 0,35…1,4, цветы 1,6…2,5, край газона 2,7 слева и 3,0 справа.
type Side = 'left' | 'right';
type P3 = [number, number, number];
const BEDS: { id: string; side: Side; from: number; to: number; near: number; far: number; /** начало любого оранжевого отрезка; нет — цветов нет */ orange?: number }[] = [
  { id: 'prospekt-kupaly-cirk', side: 'left', from: 93, to: 234.07, near: 0.3, far: 2.8, orange: 151 },
  { id: 'prospekt-kupaly-cirk', side: 'right', from: 120.5, to: 198, near: 0.3, far: 3.05, orange: 120 },
  { id: 'prospekt-kupaly-cirk', side: 'right', from: 221, to: 234.07, near: 0.3, far: 3.05, orange: 120 },
  { id: 'prospekt-cirk-pobedy', side: 'left', from: -116.1, to: -30, near: 0.3, far: 2.8, orange: 151 - 350.17 },
  { id: 'prospekt-cirk-pobedy', side: 'right', from: -116.1, to: -32, near: 0.3, far: 3.05, orange: 120 - 350.17 },
  // Газон за плиткой, до балюстрады
  { id: 'prospekt-kupaly-cirk', side: 'left', from: 93, to: 234.07, near: 9.5, far: 12.4 },
  { id: 'prospekt-kupaly-cirk', side: 'right', from: 64, to: 198, near: 9.2, far: 12 },
  { id: 'prospekt-kupaly-cirk', side: 'right', from: 221, to: 234.07, near: 9.2, far: 12 },
  { id: 'prospekt-cirk-pobedy', side: 'left', from: -116.1, to: -30, near: 9.5, far: 12.4 },
  { id: 'prospekt-cirk-pobedy', side: 'right', from: -116.1, to: -32, near: 9.2, far: 12 },
  { id: 'prospekt-kozlova-sv', side: 'left', from: 0, to: 58, near: 1.45, far: 6.6 },
];
/** Жёлтые и оранжевые отрезки чередуются примерно через столько метров; поперечные ряды кустиков — через ROW. */
const RUN = 19, ROW = 0.42;

/** Трава полос — в общий слой газонов; плитка тротуара ложится поверх по своему краю. */
export function kerbLawns(green: Mesher) {
  const grass = new THREE.Color('#a9cf6e');
  for (const b of BEDS) {
    const n = Math.ceil((b.to - b.from) / 6), at = (s: number, o: number) => placeAt(b.id, s, b.side, o).p;
    for (let i = 0; i < n; i++) { const s = b.from + ((b.to - b.from) * i) / n, e = b.from + ((b.to - b.from) * (i + 1)) / n; green.flat([at(s, b.near), at(e, b.near), at(e, b.far), at(s, b.far)], [], 0, grass); }
  }
}

/** Листва с цветами вид сверху, 2 × 2 м: верхняя половина — жёлтые, нижняя — оранжевые. */
function blossom() {
  const n = 512, el = document.createElement('canvas'); el.width = el.height = n; const g = el.getContext('2d')!; let k = 1; const r = () => hash(k++ * 1.37);
  g.fillStyle = '#26330f'; g.fillRect(0, 0, n, n);
  for (let i = 0; i < 5200; i++) { const v = r(); g.fillStyle = `rgb(${48 + v * 58},${74 + v * 62},${22 + v * 26})`; g.save(); g.translate(r() * n, r() * n); g.rotate(r() * 6.28); g.fillRect(-5, -1.4, 10, 2.8); g.restore(); }
  for (const [top, tones] of [[0, ['#f2c21c', '#ffd93a', '#e0a80f']], [n / 2, ['#ee6a10', '#ff8420', '#d94f0a']]] as const) for (let i = 0; i < 430; i++) {
    const x = r() * n, y = top + 6 + r() * (n / 2 - 12), a = 3.2 + r() * 3.2; g.fillStyle = tones[Math.floor(r() * 3)];
    for (const dx of [0, -n, n]) { g.beginPath(); for (let p = 0; p < 6; p++) g.ellipse(x + dx + Math.cos(p * 1.047) * a * 0.55, y + Math.sin(p * 1.047) * a * 0.55, a * 0.62, a * 0.42, p * 1.047, 0, 6.29); g.fill(); }
    g.fillStyle = 'rgba(90,50,0,0.55)'; g.fillRect(x - 1, y - 1, 2, 2);
  }
  const t = new THREE.CanvasTexture(el); t.wrapS = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

/** Цветник — невысокий неровный вал с рисунком листвы и цветов: 8 треугольников на кустик в ряду, отдельных кустиков-моделей нет. */
export function buildKerbBeds(scene: THREE.Scene) {
  const m = new Mesher(), tone = new THREE.Color('#ffffff'), OFF = [1.55, 1.78, 2.05, 2.32, 2.55], V = [0.02, 0.13, 0.25, 0.37, 0.48];
  for (const b of BEDS) {
    if (b.orange === undefined) continue;
    const rows = Math.round((b.to - b.from - 0.8) / ROW), line = (i: number) => {
      const s = b.from + 0.4 + i * ROW, end = i === 0 || i === rows;
      return OFF.map((o, j): P3 => { const h = hash(s * 7.3 + j * 3.1), edge = j === 0 || j === 4, [x, z] = placeAt(b.id, s + (hash(s + j * 5.7) - 0.5) * 0.16, b.side, o + (h - 0.5) * 0.12).p as V2; return [x, edge || end ? 0 : 0.1 + h * 0.17, z]; });
    };
    let prev = line(0);
    for (let i = 1; i <= rows; i++) {
      const next = line(i), s = b.from + 0.4 + (i - 0.5) * ROW, orange = (((s - b.orange) % (2 * RUN)) + 2 * RUN) % (2 * RUN) < RUN, u0 = ((i - 1) * ROW) / 2, u1 = (i * ROW) / 2, v0 = orange ? 0 : 0.5;
      for (let j = 0; j < 4; j++) {
        const q: [P3, V2][] = [[prev[j], [u0, v0 + V[j]]], [next[j], [u1, v0 + V[j]]], [next[j + 1], [u1, v0 + V[j + 1]]], [prev[j + 1], [u0, v0 + V[j + 1]]]];
        for (const [A, B, C] of [[q[0], q[1], q[2]], [q[0], q[2], q[3]]]) {
          const [a, c, d] = [A[0], B[0], C[0]], e = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], f = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
          let N: P3 = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]; const up = N[1] >= 0, l = Math.hypot(...N) * (up ? 1 : -1) || 1; N = [N[0] / l, N[1] / l, N[2] / l];
          if (up) m.tri(a, c, d, N, tone, [A[1], B[1], C[1]]); else m.tri(a, d, c, N, tone, [A[1], C[1], B[1]]);
        }
      }
      prev = next;
    }
  }
  const o = new THREE.Mesh(m.geometry(), new THREE.MeshStandardMaterial({ map: blossom(), vertexColors: true, roughness: 0.9 })); o.name = 'kerb-beds'; o.receiveShadow = true; scene.add(o);
}
