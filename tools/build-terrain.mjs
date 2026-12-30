// Рельеф: открытые высоты AWS Terrain Tiles (terrarium, z14) → public/terrain.json, сетка в координатах игры.
// Исходные данные содержат крыши и деревья, поэтому сглаживаются гауссом (σ = 85 м: при меньшей крыши домов дают ложные склоны круче 15 %).
import fs from 'node:fs';
import zlib from 'node:zlib';

const { bounds: [bx0, bz0, bx1, bz1] } = JSON.parse(fs.readFileSync(new URL('../public/minsk.json', import.meta.url)));
const LAT0 = 53.906, LON0 = 27.5685, KX = 111320 * Math.cos((LAT0 * Math.PI) / 180), KZ = 111250, Z = 14, N = 2 ** Z, STEP = 12.5, PAD = 250, SIGMA = 85;
const px = (x, z) => { const la = ((LAT0 - z / KZ) * Math.PI) / 180, lo = LON0 + x / KX; return [((lo + 180) / 360) * N * 256, ((1 - Math.asinh(Math.tan(la)) / Math.PI) / 2) * N * 256]; };
const PX = (KX * 360) / N / 256;

function decode(buf) { // PNG, 8 бит RGB/RGBA без чересстрочности
  let p = 8, w, h, bpp; const idat = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p), type = buf.toString('latin1', p + 4, p + 8), d = buf.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); if (d[8] !== 8 || ![2, 6].includes(d[9]) || d[12]) throw new Error('неожиданный формат PNG'); bpp = d[9] === 2 ? 3 : 4; }
    if (type === 'IDAT') idat.push(d); p += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat)), row = w * bpp, out = new Uint8Array(row * h);
  for (let y = 0; y < h; y++) for (let i = 0; i < row; i++) {
    const f = raw[y * (row + 1)], v = raw[y * (row + 1) + 1 + i], a = i >= bpp ? out[y * row + i - bpp] : 0, b = y ? out[(y - 1) * row + i] : 0, c = y && i >= bpp ? out[(y - 1) * row + i - bpp] : 0;
    const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c);
    out[y * row + i] = v + [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][f];
  }
  return (x, y) => { const i = y * row + x * bpp; return out[i] * 256 + out[i + 1] + out[i + 2] / 256 - 32768; };
}
const tiles = new Map(), M = PAD + SIGMA * 3 + 20, [u0, v0] = px(bx0 - M, bz0 - M), [u1, v1] = px(bx1 + M, bz1 + M), jobs = [];
for (let tx = Math.floor(u0 / 256); tx <= Math.floor(u1 / 256); tx++) for (let ty = Math.floor(v0 / 256); ty <= Math.floor(v1 / 256); ty++) jobs.push((async () => {
  const r = await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${Z}/${tx}/${ty}.png`); if (!r.ok) throw new Error(`HTTP ${r.status}`);
  tiles.set(`${tx},${ty}`, decode(Buffer.from(await r.arrayBuffer())));
})());
await Promise.all(jobs);
const raw = (u, v) => tiles.get(`${u >> 8},${v >> 8}`)(u & 255, v & 255), R = Math.ceil((3 * SIGMA) / PX), kernel = [];
for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) kernel.push([i, j, Math.exp(-((i * i + j * j) * PX * PX) / (2 * SIGMA * SIGMA))]);
const nx = Math.ceil((bx1 - bx0 + 2 * PAD) / STEP) + 1, nz = Math.ceil((bz1 - bz0 + 2 * PAD) / STEP) + 1, h = [];
for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
  const [u, v] = px(bx0 - PAD + i * STEP, bz0 - PAD + j * STEP).map(Math.round); let s = 0, w = 0;
  for (const [a, b, k] of kernel) { s += raw(u + a, v + b) * k; w += k; } h.push(s / w);
}
const min = h.reduce((a, b) => Math.min(a, b));

// Опорные высоты. Сглаживание 85 м размазывает холмы на узкую долину Свислочи: улицы у воды оказывались на 5–8 м выше настоящего.
// Замер сессии разметки 30.12.2026 по панорамам (references/zamery/ulochka-mostik.md), отсчёт — стоп-линия улочки к Подгорному мостику.
// Она на 3,5 м выше воды, вода в игре на −2,6 (WATER в src/river.ts), поэтому её высота ZERO = 0,9. Точка: [x, z, выше стоп-линии на … м]; null — оставить как в сетке.
// Поправка в точках — разница с сеткой, между точками — взвешенное среднее; от точек плавно сходит на нет к FADE метров, чтобы не дать ложных уклонов; на холм (юго-запад) — дальше, к FADE_HILL: там поправка наибольшая.
const ZERO = 0.9, FULL = 25, FADE = 300, FADE_HILL = 520, FLOOR = -0.7; // FLOOR — земля у воды не ниже плитки набережной
const lane = (t, o) => [-8.3 + 0.564 * t + 0.826 * o, 316.8 - 0.826 * t + 0.564 * o];
const POINTS = [
  // улочка вдоль реки: ± 0,2 м у t 30, ± 0,4 у t 80
  ...[[0, 0, 0], [10, 0, -0.8], [20, 0, -1.5], [29, 0, -1.7], [45, 0, -1.6], [60, 1, -1.4], [80, 4, -1.2], [97, 5, -0.8]].map(([t, o, d]) => [...lane(t, o), d]),
  // Янки Купалы: перекрёсток, к проспекту (± 0,3–0,6), к югу (± 0,5–0,8, сложено из уклонов — самые слабые)
  [-23, 337, 0.6], [-61, 285, 2.0], [-98, 240, 3.2], [4, 396, 1.2], [48, 474, 1.9],
  // Карла Маркса вверх: ± 0,3 / 0,5 / 0,8 / 1,5 (гребень)
  [-44, 350, 1.7], [-64, 367, 3.1], [-97, 394, 7.6], [-139, 429, 14],
  // Проспект: перекрёсток с Купалы — продолжением Купалы вверх по 1,9 %; от него к Октябрьской +3,7 и +6,8 (± 0,5–0,8), к цирку −1,0 (± 0,7), почти весь спад в первых 100 м.
  // Кирова (+5,1 и +11,6 от угла с Купалы, ± 0,6–1) совпала с сеткой и без точек
  [-139, 190, 4.3], [-197, 239, 8.0], [-245, 280, 11.1], [-63, 127, 3.4], [-25, 97, 3.3],
  // Дальше к мосту и сам мост — высота сетки (null): «дальше ровно», а без этих точек их утягивало вниз поправкой улочки
  [40, 47, null], [95, -6, null], [160, -62, null],
];
{
  const at = (x, z) => { const u = (x - bx0 + PAD) / STEP, v = (z - bz0 + PAD) / STEP, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * nx + i; return (h[k] * (1 - a) + h[k + 1] * a) * (1 - b) + (h[k + nx] * (1 - a) + h[k + nx + 1] * a) * b; };
  const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const list = POINTS.map(([x, z, d]) => ({ x, z, c: d === null ? 0 : ZERO + d + min - at(x, z) }));
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = bx0 - PAD + i * STEP, z = bz0 - PAD + j * STEP; let s = 0, w = 0, near = 1e9;
    for (const p of list) { const d = Math.hypot(x - p.x, z - p.z), q = 1 / (d * d + 36) ** 1.5; if (p.c) near = Math.min(near, d); s += p.c * q; w += q; }
    const hill = smooth(-0.2, 0.7, ((z - 337) - (x + 23)) / Math.SQRT2 / (Math.hypot(x + 23, z - 337) + 1)); // 1 — к юго-западу от перекрёстка, на холм
    const k = 1 - smooth(FULL, FADE + (FADE_HILL - FADE) * hill, near); if (k <= 0) continue;
    h[j * nx + i] = Math.max(min + Math.min(FLOOR, h[j * nx + i] - min), h[j * nx + i] + (s / w) * k);
  }
}
fs.writeFileSync(new URL('../public/terrain.json', import.meta.url), JSON.stringify({ x0: bx0 - PAD, z0: bz0 - PAD, step: STEP, nx, nz, min: Math.round(min * 100) / 100, h: h.map((v) => Math.round((v - min) * 100) / 100) }));
console.log(`сетка ${nx}×${nz}, перепад ${(h.reduce((a, b) => Math.max(a, b)) - min).toFixed(1)} м`);
