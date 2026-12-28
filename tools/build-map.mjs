// Превращает выгрузку OSM (data/minsk.osm.json) в компактную карту игры (public/minsk.json).
// Координаты: метры, x — восток, z — юг.
import fs from 'node:fs';

const BBOX = [53.9005, 27.558, 53.9115, 27.579];
const LAT0 = (BBOX[0] + BBOX[2]) / 2, LON0 = (BBOX[1] + BBOX[3]) / 2;
const KX = 111320 * Math.cos((LAT0 * Math.PI) / 180), KZ = 111250;
const r2 = (v) => Math.round(v * 100) / 100;
const P = (g) => [r2((g.lon - LON0) * KX), r2(-(g.lat - LAT0) * KZ)];

const els = JSON.parse(fs.readFileSync(new URL('../data/minsk.osm.json', import.meta.url))).elements;
const ways = els.filter((e) => e.type === 'way' && e.geometry);
const nodes = els.filter((e) => e.type === 'node');
const rels = els.filter((e) => e.type === 'relation');
const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : undefined; };
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// ---------- Многоугольники ----------
const signedArea = (r) => { let s = 0; for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
const inside = (p, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > p[1]) !== (r[j][1] > p[1]) && p[0] < ((r[j][0] - r[i][0]) * (p[1] - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
const centroid = (r) => { const s = [0, 0]; for (const p of r) { s[0] += p[0]; s[1] += p[1]; } return [s[0] / r.length, s[1] / r.length]; };
function cleanRing(pts, hole = false) {
  let r = pts.slice();
  if (r.length > 1 && dist(r[0], r.at(-1)) < 0.02) r.pop();
  r = r.filter((p, i) => dist(p, r[(i + 1) % r.length]) > 0.03);
  for (let i = 0; i < r.length && r.length > 3; ) {
    const a = r[(i + r.length - 1) % r.length], b = r[i], c = r[(i + 1) % r.length];
    const cr = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(cr) / (dist(a, c) || 1) < 0.03) r.splice(i, 1); else i++;
  }
  if (r.length < 3) return null;
  if (signedArea(r) > 0 === hole) r.reverse();
  return r;
}
function stitch(members) {
  const segs = members.filter((m) => m.geometry).map((m) => m.geometry.map(P));
  const rings = [];
  while (segs.length) {
    let cur = segs.pop(), grew = true;
    while (grew && dist(cur[0], cur.at(-1)) > 0.05) {
      grew = false;
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        if (dist(cur.at(-1), s[0]) < 0.05) cur = cur.concat(s.slice(1));
        else if (dist(cur.at(-1), s.at(-1)) < 0.05) cur = cur.concat(s.slice(0, -1).reverse());
        else continue;
        segs.splice(i, 1); grew = true; break;
      }
    }
    rings.push(cur);
  }
  return rings;
}
function polygons(e) {
  if (e.type === 'way') { const o = cleanRing(e.geometry.map(P)); return o ? [{ outer: o, holes: [] }] : []; }
  const outs = stitch(e.members.filter((m) => m.role !== 'inner')).map((r) => cleanRing(r)).filter(Boolean);
  const ins = stitch(e.members.filter((m) => m.role === 'inner')).map((r) => cleanRing(r, true)).filter(Boolean);
  return outs.map((outer) => ({ outer, holes: ins.filter((h) => inside(h[0], outer)) }));
}

// ---------- Дороги ----------
const CLASS = { trunk: 5, primary: 5, primary_link: 4, secondary: 4, secondary_link: 3, tertiary: 3, tertiary_link: 2, unclassified: 2, residential: 2, living_street: 1, service: 0 };
const carWays = ways.filter((w) => w.tags?.highway in CLASS && w.tags.area !== 'yes' && !(num(w.tags.layer) < 0));
const limitOf = (t) => num(t.maxspeed) ?? (t.maxspeed === 'BY:living_street' || t.highway === 'living_street' || t.highway === 'service' ? 20 : 60);
const roads = carWays.map((w) => {
  const t = w.tags, cls = CLASS[t.highway];
  const oneway = t.oneway === 'yes' || t.junction === 'roundabout' ? 1 : t.oneway === '-1' ? -1 : 0;
  let pts = w.geometry.map(P), ids = w.nodes.slice();
  if (oneway < 0) { pts.reverse(); ids.reverse(); }
  const lanes = num(t.lanes) ?? (cls === 0 ? 1 : oneway ? (t.highway.endsWith('_link') ? 1 : 2) : 2);
  return {
    id: w.id, name: t['name:ru'] ?? t.name ?? '', cls, lanes, oneway: oneway !== 0, limit: limitOf(t),
    width: cls === 0 ? (oneway ? 3.5 : 4.5) : r2(lanes * 3.4 + (lanes === 1 ? 1 : 0.6)),
    round: t.junction === 'roundabout', bridge: 'bridge' in t, passage: t.tunnel === 'building_passage', pts, ids,
  };
});
const arms = new Map(); // узел → выходящие из него ветви
for (const r of roads) if (r.cls > 0) r.ids.forEach((id, i) => {
  const a = arms.get(id) ?? []; arms.set(id, a);
  if (i > 0) a.push({ r, i, step: -1 });
  if (i < r.ids.length - 1) a.push({ r, i, step: 1 });
});
const pos = new Map(); for (const r of roads) r.ids.forEach((id, i) => pos.set(id, r.pts[i]));
const junctions = [...arms].filter(([, a]) => a.length >= 3).map(([id, a]) => ({ p: pos.get(id), r: Math.max(...a.map((x) => x.r.width)) / 2 }));

// ---------- Светофоры, переходы ----------
const unit = (a, b) => { const l = dist(a, b) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
const signals = [];
function addSignal(p, d, r) {
  if (signals.some((s) => dist(s.p, p) < 9 && s.d[0] * d[0] + s.d[1] * d[1] > 0.7)) return;
  signals.push({ p: p.map(r2), d: d.map((v) => Math.round(v * 1000) / 1000), w: r.width, oneway: r.oneway, cls: r.cls });
}
function signalAt(n) {
  const a = arms.get(n.id); if (!a) return;
  const p = pos.get(n.id);
  if (a.length >= 3) { // узел стоит в центре перекрёстка: отодвигаем стоп-линии по подходам
    const back = Math.max(...a.map((x) => x.r.width)) / 2 + 5;
    for (const { r, i, step } of a) {
      if (r.oneway && step === 1) continue;
      const q = r.pts[i + step], d = unit(q, p), k = Math.min(back, dist(q, p) * 0.9);
      addSignal([p[0] - d[0] * k, p[1] - d[1] * k], d, r);
    }
    return;
  }
  const { r } = a[0], i = r.ids.indexOf(n.id);
  const fwd = unit(r.pts[Math.max(0, i - 1)], r.pts[i === 0 ? 1 : i]);
  const tag = n.tags['traffic_signals:direction'] ?? n.tags.direction;
  const back = fwd.map((v) => -v);
  if (r.oneway || tag === 'forward') return addSignal(p, fwd, r);
  if (tag === 'backward') return addSignal(p, back, r);
  if (n.tags.highway === 'crossing') { addSignal(p, fwd, r); addSignal(p, back, r); return; }
  const j = junctions.map((q) => ({ q, l: dist(q.p, p) })).sort((x, y) => x.l - y.l)[0];
  if (!j || j.l > 60) { addSignal(p, fwd, r); addSignal(p, back, r); return; }
  const to = unit(p, j.q.p);
  addSignal(p, to[0] * fwd[0] + to[1] * fwd[1] > 0 ? fwd : back, r);
}
nodes.filter((n) => n.tags?.highway === 'traffic_signals').forEach(signalAt);
const direct = signals.slice();
const crossings = [];
for (const n of nodes) {
  if (n.tags?.highway !== 'crossing') continue;
  const a = arms.get(n.id); if (!a) continue;
  const { r } = a[0], i = r.ids.indexOf(n.id), p = pos.get(n.id);
  const lit = n.tags.crossing === 'traffic_signals' || n.tags['crossing:signals'] === 'yes';
  const near = direct.some((s) => dist(s.p, p) < 45);
  if (lit && !near) signalAt(n);
  crossings.push({ p, d: unit(r.pts[Math.max(0, i - 1)], r.pts[i === 0 ? 1 : i]), w: r.width, lit: lit || direct.some((s) => dist(s.p, p) < 14) });
}
// Светофоры в пределах 70 м — один перекрёсток с общими фазами
const parent = signals.map((_, i) => i); const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
signals.forEach((a, i) => signals.forEach((b, j) => { if (j > i && dist(a.p, b.p) < 70) parent[find(j)] = find(i); }));
signals.forEach((s, i) => { s.g = find(i); });
for (const g of new Set(signals.map((s) => s.g))) {
  const list = signals.filter((s) => s.g === g), main = list.slice().sort((a, b) => b.cls - a.cls || b.w - a.w)[0];
  for (const s of list) s.phase = Math.abs(s.d[0] * main.d[0] + s.d[1] * main.d[1]) > 0.707 ? 0 : 1;
}
const giveWay = nodes.filter((n) => n.tags?.highway === 'give_way' && arms.has(n.id)).map((n) => {
  const { r } = arms.get(n.id)[0], i = r.ids.indexOf(n.id);
  let d = unit(r.pts[Math.max(0, i - 1)], r.pts[i === 0 ? 1 : i]);
  if (n.tags.direction === 'backward') d = d.map((v) => -v);
  return { p: pos.get(n.id), d, w: r.width, oneway: r.oneway };
});

// ---------- Здания ----------
const VICTORY = P({ lat: 53.90868, lon: 27.57509 });
const buildings = [];
const parts = els.filter((e) => e.tags?.['building:part'] && e.tags['building:part'] !== 'no').flatMap((e) => polygons(e).map((g) => ({ e, g })));
const TYPE_LEVELS = { garage: 1, garages: 1, kiosk: 1, service: 1, roof: 1, shed: 1, apartments: 5, office: 6, hotel: 6, public: 4, university: 4, commercial: 4, retail: 2, house: 2 };
function pushBuilding(e, g, kind) {
  const t = e.tags, lv = num(t['building:levels']), area = Math.abs(signedArea(g.outer));
  const min = num(t.min_height) ?? (num(t['building:min_level']) ?? 0) * 3.3;
  const h = num(t.height) > 0.05 ? num(t.height) : (lv ?? TYPE_LEVELS[kind] ?? (area < 60 ? 1 : 3)) * 3.5 + (num(t['roof:levels']) ?? 0) * 2.5 + 0.8;
  if (h - min < 0.05 || dist(centroid(g.outer), VICTORY) < 14) return;
  buildings.push({ id: e.id, name: t['name:ru'] ?? t.name, kind, h: r2(h), min: r2(min), roof: t['roof:shape'], color: t['building:colour'], roofColor: t['roof:colour'], part: 'building:part' in t || undefined, ...g });
}
for (const e of els) {
  if (!e.tags?.building || e.type === 'node') continue;
  for (const g of polygons(e)) {
    const own = parts.filter((p) => inside(centroid(p.g.outer), g.outer));
    own.forEach((p) => (p.kind ??= e.tags.building));
    const covered = own.filter((p) => !(num(p.e.tags.min_height) > 3)).reduce((s, p) => s + Math.abs(signedArea(p.g.outer)), 0);
    if (covered < Math.abs(signedArea(g.outer)) * 0.5) pushBuilding(e, g, e.tags.building);
  }
}
parts.forEach((p) => pushBuilding(p.e, p.g, p.kind ?? 'yes'));

// ---------- Адреса: улица по-белорусски (как на табличках), её название в игре и номер ----------
const ruName = new Map(ways.filter((w) => w.tags?.highway && w.tags.name).map((w) => [w.tags.name, w.tags['name:ru'] ?? w.tags.name]));
const drawn = new Map(buildings.map((b) => [b.id, b]));
const addresses = els.filter((e) => e.type !== 'node' && e.tags?.building && e.tags['addr:street'] && e.tags['addr:housenumber']).flatMap((e) => {
  const a = { id: e.id, s: e.tags['addr:street'], ru: ruName.get(e.tags['addr:street']), n: e.tags['addr:housenumber'] }, b = drawn.get(e.id);
  return b ? [a] : polygons(e).slice(0, 1).map((g) => ({ ...a, outer: g.outer })); // здание, нарисованное частями, остаётся только контуром
});

// ---------- Вода, зелень, дорожки, деревья ----------
const areas = [];
for (const e of els) {
  const t = e.tags; if (!t || e.type === 'node') continue;
  if (e.type === 'way' && e.nodes[0] !== e.nodes.at(-1)) continue;
  const kind = t.natural === 'water' ? 'water' : t.natural === 'wood' || t.landuse === 'forest' ? 'wood' : t.leisure === 'park' || t.leisure === 'garden' ? 'park' : t.landuse === 'grass' ? 'grass' : t.leisure === 'pitch' ? 'pitch' : null;
  if (kind) polygons(e).forEach((g) => areas.push({ kind, ...(t.water === 'river' && { river: true }), ...g }));
}
const paths = ways.filter((w) => ['footway', 'path', 'pedestrian', 'steps', 'cycleway'].includes(w.tags?.highway) && !(num(w.tags.layer) < 0) && !w.tags.tunnel && w.tags.footway !== 'crossing')
  .map((w) => ({ w: w.tags.highway === 'pedestrian' ? 6 : 2.4, area: w.tags.area === 'yes' && w.nodes[0] === w.nodes.at(-1), pts: w.geometry.map(P) }));
// Мосты: проезжие части и тротуары, по ним строится полотно над рекой
const bridges = ways.filter((w) => w.tags?.bridge && w.tags.highway && w.tags.bridge !== 'no').map((w) => { const r = roads.find((q) => q.id === w.id); return { w: r ? r.width : num(w.tags.width) || 2.4, road: !!r && r.cls >= 2, pts: w.geometry.map(P) }; });
const trees = nodes.filter((n) => n.tags?.natural === 'tree').map(P);
for (const w of ways.filter((w) => w.tags?.natural === 'tree_row')) {
  const g = w.geometry.map(P);
  for (let i = 1; i < g.length; i++) { const n = Math.max(1, Math.round(dist(g[i - 1], g[i]) / 7)); for (let k = 0; k < n; k++) trees.push([0, 1].map((c) => r2(g[i - 1][c] + ((g[i][c] - g[i - 1][c]) * k) / n))); }
}
const stops = nodes.filter((n) => n.tags?.highway === 'bus_stop').map((n) => ({ p: P(n), name: n.tags['name:ru'] ?? n.tags.name ?? '' }));
const lamps = nodes.filter((n) => n.tags?.highway === 'street_lamp').map(P);
const [x0, z1] = P({ lat: BBOX[0], lon: BBOX[1] }), [x1, z0] = P({ lat: BBOX[2], lon: BBOX[3] });
roads.forEach((r) => delete r.ids);
// ---------- Настоящий контур проезжей части и бордюры (data/roadbase.osm.json: area:highway, barrier=kerb, kerb=*) ----------
const base = JSON.parse(fs.readFileSync(new URL('../data/roadbase.osm.json', import.meta.url))).elements;
const DRIVE = new Set(['trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'service']);
const surfaces = [];
for (const e of base.filter((e) => DRIVE.has(e.tags?.['area:highway']))) {
  // В отношениях OSM кольцо внутри другого кольца — это вырез (островок), даже если помечено как внешнее
  const rings = polygons(e).flatMap((g) => [g.outer, ...g.holes]).sort((a, b) => Math.abs(signedArea(b)) - Math.abs(signedArea(a)));
  const list = [];
  for (const r of rings) { const host = list.find((s) => inside(r[0], s.outer)); if (host) host.holes.push(r); else list.push({ id: e.id, outer: r, holes: [] }); }
  surfaces.push(...list);
}
const kerbLines = base.filter((e) => e.type === 'way' && e.tags?.barrier === 'kerb').map((e) => ({ pts: e.geometry.map(P), kerb: e.tags.kerb }));
const kerbPoints = base.filter((e) => e.type === 'node' && e.tags?.kerb).map((e) => ({ p: P(e), kerb: e.tags.kerb }));
const out = { bounds: [x0, z0, x1, z1], victory: VICTORY, surfaces, kerbLines, kerbPoints, roads, junctions, signals, crossings, giveWay, buildings, areas, bridges, paths, trees, lamps, stops, addresses };
fs.writeFileSync(new URL('../public/minsk.json', import.meta.url), JSON.stringify(out));
console.log(Object.fromEntries(Object.entries(out).filter(([, v]) => Array.isArray(v)).map(([k, v]) => [k, v.length])), 'групп светофоров:', new Set(signals.map((s) => s.g)).size);
