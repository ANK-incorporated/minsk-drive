import * as THREE from 'three';
import { arrow } from './roadMarks';
import { sheet } from './sheet';
import type { Move } from './survey';

// Случайность с постоянным началом: каждый рисунок у всех игроков и при каждом запуске одинаковый (окна домов раскрашивались каждый раз по-новому)
let seed = 1;
const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
function canvas(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, repeat = true, srgb = true) {
  seed = 1;
  const { el, c, mark } = sheet(w, h); draw(c);
  const t = mark(new THREE.CanvasTexture(el)); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
function grain(c: CanvasRenderingContext2D, w: number, h: number, amp: number) {
  // холст бывает уменьшен (sheet): точек вчетверо меньше, и зерно вдвое слабее — как после усреднения четырёх точек в одну
  amp *= c.canvas.width / w; w = c.canvas.width; h = c.canvas.height; const d = c.getImageData(0, 0, w, h);
  for (let i = 0; i < d.data.length; i += 4) { const n = (rnd() - 0.5) * amp; for (let k = 0; k < 3; k++) d.data[i + k] += n; }
  c.putImageData(d, 0, 0);
}
function glass(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  const g = c.createLinearGradient(x, y, x + w, y + h), k = rnd() * 25;
  g.addColorStop(0, `rgb(${70 + k},${92 + k},${112 + k})`); g.addColorStop(1, `rgb(${32 + k},${44 + k},${56 + k})`);
  c.fillStyle = g; c.fillRect(x, y, w, h);
}
/** 4 окна × 4 этажа, классический фасад с наличниками. */
export const classic = () => canvas(1024, 1024, (c) => {
  c.fillStyle = '#f4f1ea'; c.fillRect(0, 0, 1024, 1024); grain(c, 1024, 1024, 9);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    const x = i * 256, y = j * 256;
    c.fillStyle = '#0002'; c.fillRect(x, y + 250, 256, 6);
    c.fillStyle = '#fffdf8'; c.fillRect(x + 66, y + 42, 124, 178);
    c.fillStyle = '#0003'; c.fillRect(x + 58, y + 220, 140, 5);
    c.fillStyle = '#fffdf8'; c.fillRect(x + 56, y + 30, 144, 14); c.fillRect(x + 56, y + 208, 144, 12);
    glass(c, x + 80, y + 54, 96, 152);
    if (rnd() < 0.4) { c.fillStyle = '#e9e2d288'; c.fillRect(x + 80, y + 54, 30 + rnd() * 60, 152); }
    c.fillStyle = '#f2efe8'; c.fillRect(x + 124, y + 54, 7, 152); c.fillRect(x + 80, y + 96, 96, 6);
  }
});
/** Лента остекления современных зданий. */
export const modern = () => canvas(1024, 1024, (c) => {
  c.fillStyle = '#dfe3e6'; c.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 8; i++) for (let j = 0; j < 4; j++) glass(c, i * 128 + 5, j * 256 + 34, 118, 186);
  grain(c, 1024, 1024, 5);
});
/** Витрины первого этажа. */
export const shops = () => canvas(1024, 256, (c) => {
  c.fillStyle = '#cfc6b8'; c.fillRect(0, 0, 1024, 256);
  c.strokeStyle = '#0002'; c.lineWidth = 3; for (let y = 0; y < 256; y += 36) { c.beginPath(); c.moveTo(0, y); c.lineTo(1024, y); c.stroke(); }
  for (let i = 0; i < 4; i++) {
    const x = i * 256;
    c.fillStyle = '#efe9de'; c.fillRect(x + 48, 40, 160, 196); glass(c, x + 60, 52, 136, 184);
    c.fillStyle = '#5b4a3a'; c.fillRect(x + 124, 52, 7, 184); c.fillRect(x + 60, 96, 136, 6);
    if (i === 2) { c.fillStyle = '#4a3626'; c.fillRect(x + 60, 102, 136, 134); c.fillStyle = '#c9a35a'; c.fillRect(x + 138, 165, 5, 22); }
  }
  grain(c, 1024, 256, 8);
});
/** «Пешеходный переход» по панораме x+0261_z-0140 h069: у знака справа от дороги человек идёт влево, под ним три полосы «зебры». */
export const walker = (c: CanvasRenderingContext2D) => {
  const shape = (pts: number[][]) => { c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.fill(); };
  c.fillStyle = '#fff'; c.fillRect(3, 3, 122, 122); c.fillStyle = '#0d69e1'; c.fillRect(8, 8, 112, 112); c.fillStyle = '#fff'; shape([[64, 12], [116, 101], [12, 101]]);
  c.fillStyle = c.strokeStyle = '#111'; c.lineWidth = 7; c.lineCap = c.lineJoin = 'round';
  c.beginPath(); c.arc(60, 33, 5.5, 0, 7); c.fill();
  c.beginPath(); for (const l of [[66, 43, 65, 62, 51, 76, 46, 94], [66, 70, 82, 94]]) l.forEach((v, i) => { if (i % 2) i > 1 ? c.lineTo(l[i - 1], v) : c.moveTo(l[0], v); }); c.stroke();
  c.lineWidth = 5; c.beginPath(); c.moveTo(66, 43); c.lineTo(80, 51); c.lineTo(80, 63); c.moveTo(64, 44); c.lineTo(46, 62); c.stroke();
  for (const q of [[[22, 98], [34, 98], [36, 86], [30, 86]], [[58, 98], [69, 98], [67, 86], [60, 86]], [[93, 98], [105, 98], [97, 86], [91, 86]]]) shape(q);
};
export const crossingSign = () => canvas(128, 128, walker, false);
export const giveWaySign = () => canvas(128, 128, (c) => {
  c.clearRect(0, 0, 128, 128); c.fillStyle = '#fff'; c.strokeStyle = '#ff0000'; c.lineWidth = 17; c.lineJoin = 'round';
  c.beginPath(); c.moveTo(12, 16); c.lineTo(116, 16); c.lineTo(64, 108); c.closePath(); c.fill(); c.stroke();
}, false);

export type Pbr = { map?: THREE.Texture; normalMap: THREE.Texture; roughnessMap: THREE.Texture };
const loader = new THREE.TextureLoader();
/** Один файл — одна текстура в видеокарте: повторные запросы получают копию с общей картинкой (у копии свой repeat). */
const shared = new Map<string, { first: THREE.Texture; copies: THREE.Texture[]; ready: boolean }>();
/**
 * Фототекстура из public/tex (Poly Haven, CC0): цвет, рельеф и шероховатость. repeat — повторов на единицу UV.
 * До 29.12.2026 каждый вызов грузил файл заново: «трава» лежала в видеокарте семь раз, всего около 170 МБ лишних.
 * Настройки, от которых зависит сама текстура в видеокарте (фильтр, wrap, anisotropy, colorSpace), у копий не менять.
 */
const waits: Promise<void>[] = [];
/** Ждёт, пока придут все фототекстуры (не дольше ms): «дальней земле» (src/farGround.ts) нужен их средний цвет. */
export const pbrLoaded = (ms = 6000) => Promise.race([Promise.all(waits), new Promise((done) => setTimeout(done, ms))]);
export function pbr(name: string, repeat: number, diffuse = true): Pbr {
  const load = (kind: string, srgb = false) => {
    const url = `${import.meta.env.BASE_URL}tex/${name}_${kind}.jpg`; let e = shared.get(url), t: THREE.Texture;
    if (!e) {
      const made = { first: null as unknown as THREE.Texture, copies: [] as THREE.Texture[], ready: false };
      // копия создана до загрузки картинки: когда та придёт, её нужно отметить обновлённой, иначе останется чёрной
      waits.push(new Promise<void>((done) => { made.first = loader.load(url, () => { made.ready = true; for (const c of made.copies) c.needsUpdate = true; done(); }, undefined, () => done()); }));
      t = made.first; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; shared.set(url, made);
    } else { t = e.first.clone(); e.copies.push(t); if (e.ready) t.needsUpdate = true; }
    t.repeat.setScalar(repeat); return t;
  };
  return { ...(diffuse ? { map: load('diff', true) } : {}), normalMap: load('nor'), roughnessMap: load('rough') };
}
/** Окно с переплётом: цвет, шероховатость (рама матовая, стекло зеркальное) и свечение ночью. */
export function windowMaps() {
  const art = (mode: 'color' | 'rough' | 'light') => (c: CanvasRenderingContext2D) => {
    c.fillStyle = mode === 'color' ? '#f1ece2' : mode === 'rough' ? 'rgb(0,185,0)' : '#000'; c.fillRect(0, 0, 128, 192);
    for (const [x, y, w, h] of [[9, 9, 51, 42], [68, 9, 51, 42], [9, 59, 51, 124], [68, 59, 51, 124]]) {
      if (mode === 'color') { const g = c.createLinearGradient(x, y, x + w, y + h); g.addColorStop(0, '#34485a'); g.addColorStop(1, '#141d26'); c.fillStyle = g; }
      else c.fillStyle = mode === 'rough' ? 'rgb(0,12,0)' : '#ffd9a3';
      c.fillRect(x, y, w, h);
      if (mode === 'light') { c.fillStyle = '#0005'; c.fillRect(x, y + h * 0.55, w, h * 0.45); }
    }
  };
  return { map: canvas(128, 192, art('color'), false), roughnessMap: canvas(128, 192, art('rough'), false, false), emissiveMap: canvas(128, 192, art('light'), false) };
}
/** Руст первого этажа: горизонтальные швы через полметра (плитка 3 м). */
export const rust = () => canvas(256, 256, (c) => {
  c.fillStyle = '#f3f1ec'; c.fillRect(0, 0, 256, 256); grain(c, 256, 256, 10);
  for (let i = 0; i < 6; i++) { const y = (i * 256) / 6; c.fillStyle = '#0006'; c.fillRect(0, y, 256, 4); c.fillStyle = '#fff8'; c.fillRect(0, y + 4, 256, 2); }
});
/** Пучок листьев для кроны: светлые пятна на прозрачном фоне, цвет задаёт само дерево. */
export const leaves = () => canvas(256, 256, (c) => {
  for (let i = 0; i < 70; i++) {
    const a = rnd() * 6.28, r = Math.sqrt(rnd()) * 104, x = 128 + Math.cos(a) * r, y = 128 + Math.sin(a) * r;
    c.fillStyle = `hsl(${85 + rnd() * 30},${15 + rnd() * 25}%,${55 + rnd() * 40}%)`;
    c.beginPath(); c.ellipse(x, y, 9 + rnd() * 9, 5 + rnd() * 5, rnd() * 3.14, 0, 6.28); c.fill();
  }
}, false);
export const glow = () => canvas(128, 128, (c) => {
  const g = c.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, '#ffdca8'); g.addColorStop(0.35, '#ffcf9066'); g.addColorStop(1, '#ffcf9000'); c.fillStyle = g; c.fillRect(0, 0, 128, 128);
}, false);
const round = (c: CanvasRenderingContext2D, fill: string, ring?: string) => {
  c.clearRect(0, 0, 128, 128); c.fillStyle = fill; c.beginPath(); c.arc(64, 64, 60, 0, 7); c.fill();
  if (ring) { c.strokeStyle = ring; c.lineWidth = 15; c.beginPath(); c.arc(64, 64, 51, 0, 7); c.stroke(); }
};
export const speedSign = (limit: number) => canvas(128, 128, (c) => {
  round(c, '#fff', '#ff0000'); c.fillStyle = '#111'; c.font = 'bold 58px Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(limit), 64, 68);
}, false);
export const noEntrySign = () => canvas(128, 128, (c) => { round(c, '#ff0000'); c.fillStyle = '#fff'; c.fillRect(22, 52, 84, 24); c.strokeStyle = '#fff'; c.lineWidth = 3; c.beginPath(); c.arc(64, 64, 58, 0, 7); c.stroke(); }, false);
export const oneWaySign = () => canvas(128, 128, (c) => {
  c.fillStyle = '#fff'; c.fillRect(0, 0, 128, 128); c.fillStyle = '#0d69e1'; c.fillRect(4, 4, 120, 120);
  c.fillStyle = '#fff'; c.beginPath(); c.moveTo(64, 14); c.lineTo(102, 60); c.lineTo(78, 60); c.lineTo(78, 114); c.lineTo(50, 114); c.lineTo(50, 60); c.lineTo(26, 60); c.fill();
}, false);
export const busStopSign = () => canvas(128, 128, (c) => {
  c.fillStyle = '#fff'; c.fillRect(0, 0, 128, 128); c.fillStyle = '#0d69e1'; c.fillRect(4, 4, 120, 120); c.fillStyle = '#fff'; c.fillRect(20, 26, 88, 76);
  c.fillStyle = '#111'; c.fillRect(30, 44, 68, 36); c.fillStyle = '#fff'; for (let i = 0; i < 4; i++) c.fillRect(35 + i * 15, 49, 11, 12);
  c.fillStyle = '#111'; for (const x of [44, 84]) { c.beginPath(); c.arc(x, 82, 7, 0, 7); c.fill(); }
}, false);
export const lanesSign = (moves: Move[]) => canvas(128, 128, (c) => {
  c.fillStyle = '#fff'; c.fillRect(0, 0, 128, 128); c.fillStyle = '#0d69e1'; c.fillRect(4, 4, 120, 120); c.fillStyle = '#fff';
  const n = moves.length, w = 112 / n, across = Math.min(20, w / 2.3); // пикселей на метр поперёк: стрелка шириной до 2 м
  moves.forEach((m, i) => {
    const x = 8 + w * (i + 0.5);
    for (const pts of arrow(m)) { c.beginPath(); pts.forEach(([s, o], k) => (k ? c.lineTo : c.moveTo).call(c, x + o * across, 64 - s * 18)); c.fill(); }
    if (i) c.fillRect(8 + w * i - 1, 14, 2, 100);
  });
}, false);
export const stopSign = () => canvas(128, 128, (c) => {
  const oct = (r: number, fill: string) => { c.fillStyle = fill; c.beginPath(); for (let i = 0; i < 8; i++) { const a = ((i + 0.5) * Math.PI) / 4; c.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); } c.fill(); };
  c.clearRect(0, 0, 128, 128); oct(66, '#fff'); oct(61, '#ff0000'); c.fillStyle = '#fff'; c.font = 'bold 40px Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('STOP', 64, 67);
}, false);
export const noTurnSign = (left: boolean) => canvas(128, 128, (c) => {
  round(c, '#fff', '#ff0000'); c.save(); if (left) { c.translate(128, 0); c.scale(-1, 1); }
  c.strokeStyle = c.fillStyle = '#111'; c.lineWidth = 10; c.beginPath(); c.moveTo(50, 98); c.lineTo(50, 60); c.lineTo(78, 60); c.stroke(); c.beginPath(); c.moveTo(98, 60); c.lineTo(76, 45); c.lineTo(76, 75); c.fill(); c.restore();
  c.strokeStyle = '#ff0000'; c.lineWidth = 12; c.beginPath(); const k = left ? 1 : -1; c.moveTo(64 - k * 36, 28); c.lineTo(64 + k * 36, 100); c.stroke();
}, false);
/** «Движение прямо или направо». */
export const aheadRightSign = () => canvas(128, 128, (c) => {
  round(c, '#0d69e1'); c.fillStyle = '#fff'; c.fillRect(48, 44, 10, 62); c.fillRect(48, 66, 32, 10);
  c.beginPath(); c.moveTo(53, 18); c.lineTo(70, 46); c.lineTo(36, 46); c.fill(); c.beginPath(); c.moveTo(106, 71); c.lineTo(78, 54); c.lineTo(78, 88); c.fill();
}, false);
/** Обратная сторона знака: оцинкованный лист той же формы с рёбрами жёсткости и хомутами крепления. */
export const signBack = (front: THREE.Texture) => canvas(128, 128, (c) => {
  c.drawImage(front.image as HTMLCanvasElement, 0, 0, 128, 128);
  c.globalCompositeOperation = 'source-in'; const g = c.createLinearGradient(0, 0, 128, 128); g.addColorStop(0, '#aeb4b7'); g.addColorStop(1, '#868c90'); c.fillStyle = g; c.fillRect(0, 0, 128, 128);
  c.globalCompositeOperation = 'source-atop';
  for (const y of [40, 84]) { c.fillStyle = '#6f757a'; c.fillRect(0, y, 128, 7); c.fillStyle = '#c3c8cb'; c.fillRect(0, y - 2, 128, 2); c.fillStyle = '#4b5055'; c.fillRect(52, y - 4, 24, 15); c.fillStyle = '#2c2f33'; for (const x of [56, 70]) { c.beginPath(); c.arc(x, y + 3.5, 2.2, 0, 7); c.fill(); } }
  grain(c, 128, 128, 10);
}, false);
export const mainRoadSign = () => canvas(128, 128, (c) => {
  c.clearRect(0, 0, 128, 128); c.translate(64, 64); c.rotate(Math.PI / 4);
  c.fillStyle = '#fff'; c.fillRect(-43, -43, 86, 86); c.fillStyle = '#111'; c.fillRect(-40, -40, 80, 80); c.fillStyle = '#fff'; c.fillRect(-38, -38, 76, 76); c.fillStyle = '#f5c400'; c.fillRect(-25, -25, 50, 50);
}, false);
export const roundaboutSign = () => canvas(128, 128, (c) => {
  round(c, '#0d69e1'); c.strokeStyle = c.fillStyle = '#fff'; c.lineWidth = 11; c.beginPath(); c.lineWidth = 3; c.arc(64, 64, 58, 0, 7); c.stroke(); c.lineWidth = 11;
  for (let k = 0; k < 3; k++) {
    const a = (k * Math.PI * 2) / 3, b = a - 1.35; c.beginPath(); c.arc(64, 64, 30, a, b, true); c.stroke();
    const x = 64 + Math.cos(b) * 30, y = 64 + Math.sin(b) * 30, t = b - Math.PI / 2;
    c.beginPath(); c.moveTo(x + Math.cos(t) * 17, y + Math.sin(t) * 17); c.lineTo(x + Math.cos(b) * 14, y + Math.sin(b) * 14); c.lineTo(x - Math.cos(b) * 14, y - Math.sin(b) * 14); c.fill();
  }
}, false);
/** Тротуарная брусчатка 20×10 см вперевязку: плитка 1,6 м, повёрнутая вдоль улицы. UV — метры. */
let paverSheet: THREE.Texture | null = null;
export const pavers = (angle: number) => {
  // Картинка одна на все слои плитки (площадь, тротуары, брусчатка проезжей части): копии делят её и в памяти, и в видеокарте; у копии своё только вращение
  paverSheet ??= canvas(512, 512, (c) => {
    c.fillStyle = '#8b857c'; c.fillRect(0, 0, 512, 512);
    for (let j = 0; j < 16; j++) for (let i = 0; i < 8; i++) {
      const h = Math.sin(j * 91.7 + i * 47.3) * 43758.5, k = h - Math.floor(h), v = 205 + k * 46, x = i * 64 + (j % 2) * 32;
      for (const q of [x, x - 512]) { c.fillStyle = `rgb(${v},${v - 3},${v - 8})`; c.fillRect(q + 1.5, j * 32 + 1.5, 61, 29); c.fillStyle = '#fff3'; c.fillRect(q + 1.5, j * 32 + 1.5, 61, 2); c.fillStyle = '#0002'; c.fillRect(q + 1.5, j * 32 + 28, 61, 2.5); }
    }
    grain(c, 512, 512, 16);
  });
  const t = paverSheet.clone(); t.needsUpdate = true; t.repeat.setScalar(1 / 1.6); t.rotation = angle; return t;
};
