import * as THREE from 'three';
import type { V2 } from './types';

export const inRing = (x: number, z: number, r: V2[]) => {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++)
    if (r[i][1] > z !== r[j][1] > z && x < ((r[j][0] - r[i][0]) * (z - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c;
  return c;
};
export const hash = (n: number) => { const s = Math.sin(n * 12.9898) * 43758.5453; return s - Math.floor(s); };

/**
 * Скругляет замкнутый контур: там, где он плавно поворачивает, отрезки заменяются дугой сплайна (не длиннее 0,8 м и не круче 4° на кусок).
 * Исходные вершины остаются на месте, прямые участки не дробятся, углы круче 34° считаются настоящими углами и не скругляются.
 */
export function smoothRing(r: V2[]): V2[] {
  const n = r.length; if (n < 4) return r;
  const turn = (i: number) => { const a = r[(i - 1 + n) % n], b = r[i], c = r[(i + 1) % n], l1 = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, l2 = Math.hypot(c[0] - b[0], c[1] - b[1]) || 1; return Math.acos(Math.max(-1, Math.min(1, ((b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1])) / (l1 * l2)))); };
  const ang = r.map((_, i) => turn(i)), corner = ang.map((a) => a > 0.6), out: V2[] = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, p1 = r[i], p2 = r[j], len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    // Сосед дальше длины самого отрезка подтягивается на эту длину: иначе после длинной прямой короткий отрезок дуги
    // получает огромную касательную и кривая выбрасывается вперёд на метры (так было на углу Козлова: шип 6 м)
    const near = (a: V2, b: V2): V2 => { const d = Math.hypot(a[0] - b[0], a[1] - b[1]); return d > len && d > 0 ? [b[0] + ((a[0] - b[0]) * len) / d, b[1] + ((a[1] - b[1]) * len) / d] : a; };
    const p0 = corner[i] ? p1 : near(r[(i - 1 + n) % n], p1), p3 = corner[j] ? p2 : near(r[(j + 1) % n], p2);
    const bend = Math.max(corner[i] ? 0 : ang[i], corner[j] ? 0 : ang[j]), pieces = Math.max(1, Math.min(Math.ceil(len / 0.8), Math.ceil(bend / 0.07)));
    out.push(p1);
    for (let k = 1; k < pieces; k++) { const t = k / pieces, f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t); out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]); }
  }
  return out;
}

/** Сдвигает кольцо по внешней нормали (отрицательное d — внутрь тела). */
export function offsetRing(r: V2[], d: number): V2[] {
  const n = r.length;
  return r.map((p, i) => {
    const a = r[(i + n - 1) % n], b = r[(i + 1) % n];
    const l1 = Math.hypot(p[0] - a[0], p[1] - a[1]), l2 = Math.hypot(b[0] - p[0], b[1] - p[1]);
    const n1 = [(p[1] - a[1]) / l1, -(p[0] - a[0]) / l1], n2 = [(b[1] - p[1]) / l2, -(b[0] - p[0]) / l2];
    const k = Math.max(0.3, 1 + n1[0] * n2[0] + n1[1] * n2[1]);
    return [p[0] + ((n1[0] + n2[0]) / k) * d, p[1] + ((n1[1] + n2[1]) / k) * d];
  });
}
/** После сдвига ни одно ребро не должно «вывернуться». */
export const sameShape = (a: V2[], b: V2[]) => a.every((p, i) => {
  const q = a[(i + 1) % a.length], s = b[i], t = b[(i + 1) % b.length];
  return (q[0] - p[0]) * (t[0] - s[0]) + (q[1] - p[1]) * (t[1] - s[1]) > 0;
});

type Movable = ArrayBuffer & { transfer?: (bytes?: number) => ArrayBuffer };
/**
 * Тот же массив чисел новой длины без второй копии в памяти (старый после этого пуст). Браузеры до 2024 года так не умеют — там обычная копия.
 * Память массивов браузер иначе возвращает, только когда сам решит убрать мусор, а телефон закрывает вкладку раньше.
 */
export function resized<T extends Float32Array | Int8Array | Uint16Array>(a: T, length: number): T {
  const b = a.buffer as Movable, Kind = a.constructor as { new (n: number | ArrayBuffer): T };
  if (b.transfer && a.byteOffset === 0 && a.byteLength === b.byteLength) return new Kind(b.transfer(length * a.BYTES_PER_ELEMENT));
  const to = new Kind(length); to.set(a.subarray(0, Math.min(a.length, length))); return to;
}
/** Сразу отдаёт память массива, который больше не нужен (он после этого пуст). Только для массива, который владеет своей памятью целиком. */
export function freed(a: ArrayBufferView | null | undefined) {
  if (!a) return; const b = a.buffer as Movable;
  if (b.transfer && !(typeof SharedArrayBuffer !== 'undefined' && (b as unknown) instanceof SharedArrayBuffer) && a.byteOffset === 0 && a.byteLength === b.byteLength && b.byteLength > 0) b.transfer(0);
}

type P3 = [number, number, number];
/** Накопитель треугольников с цветом и UV. */
export class Mesher {
  // Числа лежат сразу в компактных массивах и растут вдвое. Раньше это были обычные списки (8–12 байт на число, копия при выдаче геометрии):
  // при полном окружении на них уходило около 400 МБ во время загрузки — телефон на этом закрывал вкладку.
  // Вершина занимает 32 байта вместо 44: место — три числа по 4 байта, привязка картинки — два по 4, а вот направление поверхности (нормаль)
  // и цвет записаны короче. Нормаль — четыре байта (три числа от −127 до 127 и пустой байт), цвет — четыре числа по 2 байта
  // (красный, зелёный, синий от 0 до 65535 и «непрозрачность», всегда полная). Шаг в 4 байта видеокарты телефонов читают напрямую,
  // а свету и цвету такой точности хватает с запасом (цвета в игре не выходят за 0…1 — проверено по всему городу).
  private P: Float32Array = new Float32Array(288); private N: Int8Array = new Int8Array(384); private U: Float32Array = new Float32Array(192); private K: Uint16Array = new Uint16Array(384);
  private n = 0; private cap = 96; private done = -1;
  private seen: { n: number; nor?: Float32Array; col?: Float32Array } | null = null;
  private cache() { if (!this.seen || this.seen.n !== this.n) this.seen = { n: this.n }; return this.seen; }
  /** Места вершин (по 9 чисел на треугольник) и привязка картинки (по 6): окно в сам массив, читать и править на месте можно; добавлять — только через tri. */
  get pos() { return this.P.subarray(0, this.n * 3); }
  get uv() { return this.U.subarray(0, this.n * 2); }
  /** Нормали и цвета обычными числами, по 9 на треугольник. Это копия для чтения: правка в ней на сетку не действует. */
  get nor() { const c = this.cache(); if (!c.nor) { const n = this.n, N = this.N, a = (c.nor = new Float32Array(n * 3)); for (let v = 0; v < n; v++) for (let k = 0; k < 3; k++) a[v * 3 + k] = N[v * 4 + k] / 127; } return c.nor; }
  get col() { const c = this.cache(); if (!c.col) { const n = this.n, K = this.K, a = (c.col = new Float32Array(n * 3)); for (let v = 0; v < n; v++) for (let k = 0; k < 3; k++) a[v * 3 + k] = K[v * 4 + k] / 65535; } return c.col; }
  private grow() {
    const cap = this.cap * 2;
    this.P = resized(this.P, cap * 3); this.N = resized(this.N, cap * 4); this.U = resized(this.U, cap * 2); this.K = resized(this.K, cap * 4); this.cap = cap; this.seen = null;
  }
  tri(a: P3, b: P3, c: P3, n: P3, color: THREE.Color, uv: [V2, V2, V2] = [[a[0], a[2]], [b[0], b[2]], [c[0], c[2]]]) {
    if (this.n + 3 > this.cap) this.grow();
    const { P, N, U, K } = this, i = this.n * 3, j = this.n * 2, q = this.n * 4, unit = (v: number) => Math.round((v < -1 ? -1 : v > 1 ? 1 : v) * 127), tone = (v: number) => Math.round((v < 0 ? 0 : v > 1 ? 1 : v) * 65535);
    const nx = unit(n[0]), ny = unit(n[1]), nz = unit(n[2]), r = tone(color.r), g = tone(color.g), bl = tone(color.b);
    P[i] = a[0]; P[i + 1] = a[1]; P[i + 2] = a[2]; P[i + 3] = b[0]; P[i + 4] = b[1]; P[i + 5] = b[2]; P[i + 6] = c[0]; P[i + 7] = c[1]; P[i + 8] = c[2];
    for (let k = 0; k < 12; k += 4) { N[q + k] = nx; N[q + k + 1] = ny; N[q + k + 2] = nz; K[q + k] = r; K[q + k + 1] = g; K[q + k + 2] = bl; K[q + k + 3] = 65535; }
    U[j] = uv[0][0]; U[j + 1] = uv[0][1]; U[j + 2] = uv[1][0]; U[j + 3] = uv[1][1]; U[j + 4] = uv[2][0]; U[j + 5] = uv[2][1];
    this.n += 3;
  }
  /** Вертикальная или наклонная грань между ребром a→b внизу и c→d вверху. */
  wall(a: V2, b: V2, y0: number, c: V2, d: V2, y1: number, color: THREE.Color, u: V2 = [0, 1], v: V2 = [0, 1]) {
    const A: P3 = [a[0], y0, a[1]], B: P3 = [b[0], y0, b[1]], C: P3 = [c[0], y1, c[1]], D: P3 = [d[0], y1, d[1]];
    const e1 = [C[0] - A[0], C[1] - A[1], C[2] - A[2]], e2 = [B[0] - A[0], 0, B[2] - A[2]];
    const n: P3 = [e1[1] * e2[2], e1[2] * e2[0] - e1[0] * e2[2], -e1[1] * e2[0]];
    const l = Math.hypot(...n) || 1; n[0] /= l; n[1] /= l; n[2] /= l;
    this.tri(A, C, B, n, color, [[u[0], v[0]], [u[0], v[1]], [u[1], v[0]]]);
    this.tri(B, C, D, n, color, [[u[1], v[0]], [u[0], v[1]], [u[1], v[1]]]);
  }
  flat(outer: V2[], holes: V2[][], y: number, color: THREE.Color, up = true) {
    const vec = (r: V2[]) => r.map((p) => new THREE.Vector2(p[0], p[1]));
    const all = [outer, ...holes].flat();
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(vec(outer), holes.map(vec))) {
      const a = all[i]; let b = all[j], c = all[k];
      const ny = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]);
      if (ny > 0 !== up) [b, c] = [c, b];
      this.tri([a[0], y, a[1]], [b[0], y, b[1]], [c[0], y, c[1]], [0, up ? 1 : -1, 0], color);
    }
  }
  quad(cx: number, cz: number, d: V2, along: number, across: number, y: number, color: THREE.Color) {
    const s: V2 = [-d[1], d[0]], f = (a: number, b: number): V2 => [cx + d[0] * a + s[0] * b, cz + d[1] * a + s[1] * b];
    this.flat([f(-along / 2, -across / 2), f(along / 2, -across / 2), f(along / 2, across / 2), f(-along / 2, across / 2)], [], y, color);
  }
  /** Лента вдоль ломаной с круглыми торцами. */
  ribbon(pts: V2[], w: number, y: number, color: THREE.Color, caps = true) {
    const h = w / 2, L: V2[] = [], R: V2[] = [];
    pts.forEach((p, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      const u = (s: V2, t: V2) => { const l = Math.hypot(t[0] - s[0], t[1] - s[1]) || 1; return [-(t[1] - s[1]) / l, (t[0] - s[0]) / l]; };
      const n1 = i ? u(a, p) : u(p, b), n2 = i < pts.length - 1 ? u(p, b) : n1;
      const k = Math.max(0.5, 1 + n1[0] * n2[0] + n1[1] * n2[1]), m = [(n1[0] + n2[0]) / k, (n1[1] + n2[1]) / k];
      L.push([p[0] - m[0] * h, p[1] - m[1] * h]); R.push([p[0] + m[0] * h, p[1] + m[1] * h]);
    });
    const up: P3 = [0, 1, 0], v = (p: V2): P3 => [p[0], y, p[1]];
    for (let i = 1; i < pts.length; i++) {
      this.tri(v(L[i - 1]), v(R[i - 1]), v(L[i]), up, color); this.tri(v(L[i]), v(R[i - 1]), v(R[i]), up, color);
    }
    if (caps) for (const p of [pts[0], pts[pts.length - 1]]) for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2, b = ((i + 1) / 14) * Math.PI * 2;
      this.tri(v(p), v([p[0] + Math.sin(a) * h, p[1] + Math.cos(a) * h]), v([p[0] + Math.sin(b) * h, p[1] + Math.cos(b) * h]), up, color);
    }
  }
  /** Сколько треугольников накоплено (и после того, как массивы отданы). */
  get tris() { return this.done >= 0 ? this.done : this.n / 3; }
  /**
   * Готовая геометрия. Массивы после этого отдаются ей, накопитель пустеет: до 29.12.2026 он держал свои числа в памяти страницы навсегда.
   * Если из одного накопителя нужны две геометрии, первую брать с keep = true. Добавлять треугольники после вызова нельзя.
   */
  geometry(keep = false) {
    if (this.done >= 0 && import.meta.env.DEV) console.error('Накопитель уже отдал геометрию и пуст: первую брать через geometry(true)');
    const g = new THREE.BufferGeometry(), n = this.n, cut = <T extends Float32Array | Int8Array | Uint16Array>(a: T, k: number, packed = false) => new THREE.BufferAttribute(keep ? (a.slice(0, n * k) as T) : resized(a, n * k), k, packed);
    // normal и color — «нормированные»: видеокарта сама переводит байты в числа от −1 до 1 и от 0 до 1, а getX и setXYZ у атрибута работают с обычными числами
    g.setAttribute('position', cut(this.P, 3)); g.setAttribute('normal', cut(this.N, 4, true)); g.setAttribute('uv', cut(this.U, 2)); g.setAttribute('color', cut(this.K, 4, true));
    if (!keep) { this.done = n / 3; this.n = 0; this.cap = 0; this.seen = null; this.P = this.U = new Float32Array(0); this.N = new Int8Array(0); this.K = new Uint16Array(0); }
    return g;
  }
}

/** Сетка для быстрого поиска отрезков рядом с точкой. */
export class SegGrid<T> {
  private cells = new Map<number, Set<number>>(); items: { a: V2; b: V2; o: T }[] = [];
  constructor(private size = 20) {}
  private key(i: number, j: number) { return (i + 5000) * 10000 + j + 5000; }
  add(a: V2, b: V2, o: T, pad = 0) {
    const id = this.items.push({ a, b, o }) - 1, s = this.size;
    for (let i = Math.floor((Math.min(a[0], b[0]) - pad) / s); i <= Math.floor((Math.max(a[0], b[0]) + pad) / s); i++)
      for (let j = Math.floor((Math.min(a[1], b[1]) - pad) / s); j <= Math.floor((Math.max(a[1], b[1]) + pad) / s); j++) {
        const k = this.key(i, j); let c = this.cells.get(k); if (!c) this.cells.set(k, (c = new Set())); c.add(id);
      }
  }
  /** Проекции точки на отрезки её ячейки: t — без ограничения, dist — до отрезка, side > 0 — справа по ходу. */
  near(x: number, z: number) {
    const out: { o: T; a: V2; d: V2; t: number; len: number; dist: number; side: number; q: V2 }[] = [];
    for (const id of this.cells.get(this.key(Math.floor(x / this.size), Math.floor(z / this.size))) ?? []) {
      const { a, b, o } = this.items[id], len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (len < 1e-6) continue;
      const d: V2 = [(b[0] - a[0]) / len, (b[1] - a[1]) / len], rx = x - a[0], rz = z - a[1], t = rx * d[0] + rz * d[1];
      const c = Math.max(0, Math.min(len, t)), q: V2 = [a[0] + d[0] * c, a[1] + d[1] * c];
      out.push({ o, a, d, t, len, dist: Math.hypot(x - q[0], z - q[1]), side: rz * d[0] - rx * d[1], q });
    }
    return out;
  }
}
