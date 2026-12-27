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
fs.writeFileSync(new URL('../public/terrain.json', import.meta.url), JSON.stringify({ x0: bx0 - PAD, z0: bz0 - PAD, step: STEP, nx, nz, min: Math.round(min * 100) / 100, h: h.map((v) => Math.round((v - min) * 100) / 100) }));
console.log(`сетка ${nx}×${nz}, перепад ${(h.reduce((a, b) => Math.max(a, b)) - min).toFixed(1)} м`);
