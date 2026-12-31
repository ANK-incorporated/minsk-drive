import * as THREE from 'three';
import { Edge, quad } from './facade';
import { Mesher, hash } from './geom';
import { sheet } from './sheet';
import { groundAt } from './terrain';
import type { CityMap, V2 } from './types';

// Таблички с адресами, как на минских домах. Виды и размеры — по фотографиям и ведомости 2013 года:
// new — нынешний городской образец (белым по цвету, эмблема района), arch — прежний 810×900 мм с дугой, wide — 900×590 мм с номером в дуге.
type Kind = 'new' | 'arch' | 'wide' | 'small';
interface Look { kind: Kind; color: string; end?: 'left' | 'right' }
const NAVY = '#27348b', RED = '#c4262e', BLUE = '#2b57a5', GREEN = '#1f9a45', SIZE: Record<Kind, V2> = { new: [0.75, 1.05], arch: [0.81, 0.92], wide: [0.92, 0.6], small: [0.66, 0.43] };
/** Подтверждено фотографиями; end — у какого конца фасада, если смотреть с улицы. */
const HOUSES: Record<string, Look> = {
  'праспект Незалежнасці 33': { kind: 'new', color: NAVY, end: 'right' }, 'праспект Незалежнасці 22': { kind: 'wide', color: RED, end: 'left' }, 'праспект Незалежнасці 34': { kind: 'wide', color: RED, end: 'right' },
  'вуліца Кісялёва 1': { kind: 'arch', color: BLUE, end: 'left' }, 'вуліца Румянцава 3': { kind: 'small', color: BLUE },
};
const STREETS: Record<string, Look> = { 'праспект Незалежнасці': { kind: 'new', color: NAVY }, 'вуліца Энгельса': { kind: 'new', color: GREEN }, 'вуліца Кісялёва': { kind: 'arch', color: BLUE }, 'Інтэрнацыянальная вуліца': { kind: 'arch', color: RED } };
/** Для остальных улиц цвет предположительный: один на улицу, из городской палитры. */
const PALETTE = [BLUE, '#1b7f5c', '#c4262e', '#2f86c5', '#d9722b', '#6a5fa8'];
const lookOf = (s: string, n: string): Look => HOUSES[`${s} ${n}`] ?? STREETS[s] ?? (() => { const h = [...s].reduce((a, c) => a + c.charCodeAt(0), 0); return { kind: hash(h) < 0.4 ? 'new' : 'arch', color: PALETTE[Math.floor(hash(h + 7) * PALETTE.length)] } as Look; })();
const split = (s: string): [string, string] => { const w = s.split(' '), i = w.findIndex((q) => /^(вуліца|праспект|плошча|завулак)$/.test(q)); return i < 0 ? ['', s] : [w[i], w.filter((_, k) => k !== i).join(' ')]; };

const FONT = '"Roboto Condensed", "Arial Narrow", "Liberation Sans Narrow", Arial, "Liberation Sans", sans-serif', PX = 210;
function draw(c: CanvasRenderingContext2D, w: number, h: number, look: Look, street: string, number: string) {
  const [type, name] = split(street), n = number.replace(/\s*к(\d)/, '/$1'), text = (t: string, x: number, y: number, size: number, max: number, fill: string, weight = 700, align: CanvasTextAlign = 'center') => { c.font = `${weight} ${size}px ${FONT}`; c.textAlign = align; c.fillStyle = fill; c.fillText(t, x, y, max); };
  c.textBaseline = 'alphabetic'; c.lineJoin = 'round';
  if (look.kind === 'new') {
    c.fillStyle = look.color; c.fillRect(0, 0, w, h);
    // Условная эмблема района: круг с аркадой
    const x = w * 0.18, y = h * 0.125, r = w * 0.125; c.strokeStyle = c.fillStyle = '#fff'; c.lineWidth = w * 0.012; c.beginPath(); c.arc(x, y, r, 0, 7); c.stroke(); for (const k of [-1, 0, 1]) { c.beginPath(); c.arc(x + k * r * 0.48, y + r * 0.1, r * 0.2, Math.PI, 0); c.lineTo(x + (k * 0.48 + 0.2) * r, y + r * 0.5); c.moveTo(x + (k * 0.48 - 0.2) * r, y + r * 0.1); c.lineTo(x + (k * 0.48 - 0.2) * r, y + r * 0.5); c.stroke(); } c.fillRect(x - r * 0.8, y + r * 0.5, r * 1.6, r * 0.12); c.fillRect(x - r * 0.6, y - r * 0.4, r * 1.2, r * 0.14);
    text(type.toUpperCase(), w * 0.94, h * 0.145, h * 0.085, w * 0.55, '#fff', 700, 'right'); c.fillRect(w * 0.39, h * 0.165, w * 0.55, h * 0.007);
    text(name.toUpperCase(), w / 2, h * 0.305, h * 0.115, w * 0.88, '#fff'); c.fillRect(w * 0.06, h * 0.33, w * 0.88, h * 0.009);
    text(n, w / 2, h * 0.9, h * 0.68, w * 0.86, '#fff'); return;
  }
  const flip = look.kind === 'small', back = flip ? '#fff' : look.color, ink = flip ? look.color : '#fff', y0 = look.kind === 'arch' ? h * 0.13 : h * 0.44, r = look.kind === 'arch' ? w * 0.3 : h * 0.42;
  const shape = (d: number) => { c.beginPath(); c.moveTo(d, y0 + d); c.lineTo(w * 0.2, y0 + d); if (look.kind === 'arch') c.quadraticCurveTo(w * 0.24, d, w / 2, d); else { c.lineTo(w / 2 - r + d, y0 + d); c.arc(w / 2, Math.min(y0, r) + d * 0.2, r - d, Math.PI, 0); c.lineTo(w / 2 + r - d, y0 + d); } if (look.kind === 'arch') c.quadraticCurveTo(w * 0.76, d, w * 0.8, y0 + d); c.lineTo(w - d, y0 + d); c.lineTo(w - d, h - d); c.lineTo(d, h - d); c.closePath(); };
  shape(0); c.fillStyle = '#fff'; c.fill(); shape(w * 0.014); c.fillStyle = back; c.fill();
  if (look.kind === 'arch') {
    text(type, w / 2, h * 0.135, h * 0.095, w * 0.36, '#fff'); text(name.toUpperCase(), w / 2, h * 0.31, h * 0.15, w * 0.88, '#fff');
    c.fillStyle = '#fff'; c.fillRect(w * 0.055, h * 0.36, w * 0.89, h * 0.59); text(n, w / 2, h * 0.89, h * 0.64, w * 0.8, look.color);
  } else {
    text(n, w / 2, h * 0.44, h * 0.42, r * 1.5, ink); if (!flip) { c.fillStyle = '#fff'; c.fillRect(w * 0.035, h * 0.52, w * 0.93, h * 0.43); }
    text(type, w * 0.93, h * 0.63, h * 0.12, w * 0.4, look.color, 600, 'right'); text(name, w / 2, h * 0.88, h * 0.3, w * 0.86, look.color);
  }
}

interface Spot { a: number; e: Edge; dir: 1 | -1; far: number; low: number; wall: number[][] }
/** solid и glass — готовые стены и стёкла домов: по ним ищется ровное место без окон и лепнины; painted и shops — этажи с нарисованными окнами. */
export function buildPlates(map: CityMap, scene: THREE.Scene, solid: Mesher[], glass: Mesher[], painted: Mesher[], shops: Mesher[]) {
  const addresses: CityMap['addresses'] = [...map.addresses, { id: 25431834, s: 'вуліца Кісялёва', ru: 'улица Киселёва', n: '1' }]; // дом 35 по проспекту: на боковой стене — свой адрес, в OSM его нет
  const outlines = new Map(map.buildings.map((b) => [b.id, b])), spots: Spot[] = [], grid = new Map<number, Spot[]>(), CELL = 4, REACH = 3.6, cell = (x: number, z: number) => (x + 5000) * 10000 + z + 5000;
  addresses.forEach((a, i) => {
    const ring = a.outer ?? outlines.get(a.id)?.outer, lines = map.roads.filter((r) => r.name === a.ru); if (!ring) return;
    const area = ring.reduce((s, p, k) => { const q = ring[(k + 1) % ring.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0);
    for (const strict of [true, false]) { const had = spots.length; ring.forEach((p, k) => { // дворовому дому, у которого ни одна стена не смотрит на свою улицу, подходит любая
      let q = ring[(k + 1) % ring.length]; if (area < 0) [p, q] = [q, p]; // наружу смотрит Edge.n
      const e = new Edge(p, q); if (e.len < 2.2) return; const c = e.pt(e.len / 2, 0, 0); let far = 1e9, dot = 0;
      for (const r of lines) for (let j = 1; j < r.pts.length; j++) {
        const [u, v] = [r.pts[j - 1], r.pts[j]], dx = v[0] - u[0], dz = v[1] - u[1], t = Math.max(0, Math.min(1, ((c[0] - u[0]) * dx + (c[2] - u[1]) * dz) / (dx * dx + dz * dz || 1))), x = u[0] + dx * t - c[0], z = u[1] + dz * t - c[2], d = Math.hypot(x, z); if (d < far) { far = d; dot = (x * e.n[0] + z * e.n[1]) / (d || 1); }
      }
      if (strict && lines.length && (dot < 0.6 || far > 90)) return; if (!lines.length) far = 50 - Math.min(40, e.len);
      for (const dir of [1, -1] as const) {
        const f = e.pt(dir > 0 ? 1 : e.len - 1, 0, 0.5), s: Spot = { a: i, e, dir, far, low: groundAt(f[0], f[2]), wall: [] }; spots.push(s); const keys = new Set<number>();
        for (let t = 0; t <= Math.min(REACH, e.len); t += 1) for (const o of [-1, 0, 1.4]) { const w = e.pt(dir > 0 ? t : e.len - t, 0, o); for (const x of [-1.5, 1.5]) for (const z of [-1.5, 1.5]) keys.add(cell(Math.floor((w[0] + x) / CELL), Math.floor((w[2] + z) / CELL))); }
        for (const key of keys) { const l = grid.get(key); if (l) l.push(s); else grid.set(key, [s]); }
      }
    }); if (spots.length > had) break; }
  });
  /** Как картинка с окнами лежит на стене: пролёт = a + b·s, этаж = c + d·y. */
  const mapping = (m: Mesher, i: number, e: Edge) => {
    const j = (i / 3) * 2, b = e.pt(0, 0, 0), S = [0, 3, 6].map((k) => (m.pos[i + k] - b[0]) * e.u[0] + (m.pos[i + k + 2] - b[2]) * e.u[1]), Y = [1, 4, 7].map((k) => m.pos[i + k]), U = [0, 2, 4].map((k) => m.uv[j + k] * 4), V = [1, 3, 5].map((k) => m.uv[j + k] * 4);
    const line = (X: number[], W: number[]) => { const p = X.indexOf(Math.min(...X)), q = X.indexOf(Math.max(...X)), k = (W[q] - W[p]) / (X[q] - X[p] || 1); return [W[p] - k * X[p], k]; };
    return [...line(S, U), ...line(Y, V)];
  };
  // Один проход по треугольникам: каждому месту — прямоугольники (вдоль стены, высота, вынос) того, что рядом
  const scan = (m: Mesher, kind: number) => {
    const P = m.pos, seen = new Set<Spot>();
    for (let i = 0; i < P.length; i += 9) {
      const x0 = Math.min(P[i], P[i + 3], P[i + 6]), x1 = Math.max(P[i], P[i + 3], P[i + 6]), z0 = Math.min(P[i + 2], P[i + 5], P[i + 8]), z1 = Math.max(P[i + 2], P[i + 5], P[i + 8]); seen.clear();
      const y0 = Math.min(P[i + 1], P[i + 4], P[i + 7]), y1 = Math.max(P[i + 1], P[i + 4], P[i + 7]);
      for (let x = Math.floor(x0 / CELL), X = Math.floor(x1 / CELL); x <= X; x++) for (let z = Math.floor(z0 / CELL), Z = Math.floor(z1 / CELL); z <= Z; z++) { const l = grid.get(cell(x, z)); if (l) for (const s of l) if (y1 > s.low + 1 && y0 < s.low + 8.5) seen.add(s); }
      for (const s of seen) {
        const { u, n } = s.e, b = s.e.pt(0, 0, 0); let s0 = 1e9, s1 = -1e9, o0 = 1e9, o1 = -1e9;
        for (let k = i; k < i + 9; k += 3) { const dx = P[k] - b[0], dz = P[k + 2] - b[2], a = dx * u[0] + dz * u[1], o = dx * n[0] + dz * n[1]; if (a < s0) s0 = a; if (a > s1) s1 = a; if (o < o0) o0 = o; if (o > o1) o1 = o; }
        if (o1 < -1 || o0 > 1.4 || (s.dir > 0 ? s0 > REACH + 0.2 : s1 < s.e.len - REACH - 0.2)) continue;
        s.wall.push([s0, s1, y0, y1, Math.max(o0, -1), o1, kind, m.nor[i] * n[0] + m.nor[i + 2] * n[1], ...(kind > 1 ? mapping(m, i, s.e) : [])]);
      }
    }
  };
  solid.forEach((m) => scan(m, 0)); glass.forEach((m) => scan(m, 1)); painted.forEach((m) => scan(m, 2)); shops.forEach((m) => scan(m, 3));
  /** Задевает ли отрезок x0…x1 окно, занимающее долю lo…hi каждого пролёта. */
  const hits = (a: number, b: number, x0: number, x1: number, lo: number, hi: number) => { let p = a + b * x0, q = a + b * x1; if (p > q) [p, q] = [q, p]; for (let k = Math.floor(p); k <= q; k++) if (p < k + hi && q > k + lo) return true; return false; };
  interface Place { cost: number; s: number; y: number; o: number; spot: Spot }
  const best = new Map<number, Place[]>();
  spots.sort((p, q) => p.far - q.far);
  for (const p of spots) {
    const done = best.get(p.a)?.[0]; if (done && p.far * 0.12 > done.cost && p.e !== done.spot.e) continue; // дальняя стена уже не выиграет
    const a = addresses[p.a], look = lookOf(a.s, a.n), [w, h] = SIZE[look.kind], { e } = p; let top: Place | undefined; if (e.len < w + 0.3) continue;
    for (let t = 0.05; t + w <= Math.min(REACH, e.len - 0.05); t += 0.15) for (let up = 2.2; up <= 5.8; up += 0.2) {
      const side = look.end ? (look.end === 'right') === (p.dir > 0) ? 0 : 6 : p.dir > 0 ? 0 : 0.3, base = p.far * 0.12 + side + Math.abs(t - 0.4) * 0.7 + Math.abs(up - 4.3) * 1.1 + Math.max(0, 6 - e.len) * 0.5; if (top && base >= top.cost) continue; // s = 0 — правый край, если смотреть с улицы
      const s0 = p.dir > 0 ? t : e.len - t - w, m = 0.1, foot = e.pt(s0 + w / 2, 0, 0.5), y = groundAt(foot[0], foot[2]) + up; let hi = -9, lo = 9, bad = 0, face = false, onPaint = 0;
      for (const q of p.wall) {
        if (q[1] <= s0 - m || q[0] >= s0 + w + m || q[3] <= y - m || q[2] >= y + h + m) continue;
        if (q[6] > 1 && (q[6] === 3 || hits(q[10], q[11], y, y + h, 0.14, 0.89)) && hits(q[8], q[9], s0, s0 + w, 0.25, 0.75)) onPaint = 8;
        if (q[6] === 1 || (q[7] < -0.5 && q[4] > -0.25)) { bad++; break; } // окно или примыкающий дом
        hi = Math.max(hi, q[5]); if (q[7] > 0.7) { lo = Math.min(lo, q[4]); if (q[0] <= s0 + w / 2 && q[1] >= s0 + w / 2 && q[2] <= y + h / 2 && q[3] >= y + h / 2) face = true; }
      }
      if (bad || !face || hi > 1.3) continue;
      const cost = base + (hi - lo) * 12 + onPaint;
      if (!top || cost < top.cost) top = { cost, s: s0, y, o: hi + 0.03, spot: p };
    }
    if (top) best.set(p.a, [...(best.get(p.a) ?? []), top]);
  }

  // Полотна с табличками и сами щитки
  const SHEET = 2048, sheets: { c: CanvasRenderingContext2D; mark: (t: THREE.Texture) => THREE.Texture; m: Mesher; x: number; y: number }[] = [], body = new Mesher(), white = new THREE.Color('#fff'), edge = new THREE.Color('#8d9094'), H = Math.ceil(1.05 * PX) + 4;
  const placed: { дом: string; p: number[]; n: V2 }[] = [];
  for (const [i, list] of best) {
    const a = addresses[i], look = lookOf(a.s, a.n), [w, h] = SIZE[look.kind], pw = Math.round(w * PX), ph = Math.round(h * PX); list.sort((p, q) => p.cost - q.cost);
    let t = sheets.at(-1); if (t && t.x + pw + 4 > SHEET) { t.x = 0; t.y += H; } if (!t || t.y + H > SHEET) { const { c, mark } = sheet(SHEET, SHEET); sheets.push(t = { c, mark, m: new Mesher(), x: 0, y: 0 }); }
    t.c.save(); t.c.translate(t.x + 2, t.y + 2); draw(t.c, pw, ph, look, a.s, a.n); t.c.restore();
    const u0 = (t.x + 2) / SHEET, u1 = (t.x + 2 + pw) / SHEET, v1 = 1 - (t.y + 2) / SHEET, v0 = 1 - (t.y + 2 + ph) / SHEET; t.x += pw + 4;
    // Длинному дому — вторая табличка у другого угла того же фасада
    const first = list[0], twin = first.spot.e.len > 60 ? list.find((q) => q.spot.e === first.spot.e && q !== first) : undefined;
    for (const { spot: { e }, s, y, o } of twin ? [first, twin] : [first]) {
      quad(t.m, [e.pt(s, y, o), e.pt(s + w, y, o), e.pt(s + w, y + h, o), e.pt(s, y + h, o)], [e.n[0], 0, e.n[1]], white, [[u1, v0], [u0, v0], [u0, v1], [u1, v1]]);
      if (look.kind === 'new') e.box(body, s, s + w, y, y + h, o - 0.04, o - 0.002, edge);
      placed.push({ дом: `${a.s} ${a.n}`, p: e.pt(s + w / 2, y + h / 2, o), n: e.n });
    }
  }
  for (const t of sheets) {
    const map2 = t.mark(new THREE.CanvasTexture(t.c.canvas)); map2.colorSpace = THREE.SRGBColorSpace; map2.anisotropy = 8;
    const o = new THREE.Mesh(t.m.geometry(), new THREE.MeshStandardMaterial({ map: map2, alphaTest: 0.5, roughness: 0.45 })); o.receiveShadow = true; o.userData.level = true; o.userData.plates = placed; scene.add(o);
  }
  const o = new THREE.Mesh(body.geometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 })); o.receiveShadow = true; o.userData.level = true; scene.add(o);
}
