import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { detailAsphalt } from './asphalt';
import { ISLANDS, LANES, RING_FIXES, SURFACE_PATCHES, SURFACE_SKIP } from './markings';
import { HOUSE_PATCHES, HOUSE_SHIFTS } from './housePatches';
import { alignRoads, barrierAt, drawSections, droppedRoads, inJunction, inJunctionHole, inSection, JUNCTIONS, junctionSurfaceId, lowEdge, nearJunction, nodeFindings, openEdge, ownStops, ROAD_PATCHES, sectionCuts, sectionEndEdge, sectionLow, sectionOsm, sectionSurfaces, settsAreas, locate, SECTIONS, walkAreas, WALKWAYS, placeAt } from './roadModel';
import { EXTRA_SIGNALS, settleSites } from './realSignals';
import { walkStripes } from './walkStripes';
import { ZERO_KM, buildZeroKm, squareFloor, squareLawns, squareTiles } from './squareFloor';
import { buildKerbBeds, kerbLawns } from './kerbBeds';
import { registerLine, registerPath } from './lines';
import { buildFacade, lite, type FacadeMeshers } from './facade';
import { FAR_ONLY } from './tiles';
import { SHORT } from './device';
import { Mesher, SegGrid, hash, inRing, offsetRing, sameShape, smoothRing } from './geom';
import { buildPassport, covered, finishPassports, passportFront, passportMeshers, passportFar, passportNear, passportColonnades, passportOutline, passportPlants, passports } from './passport';
import { buildingLevels, groundAt, lifter } from './terrain';
import { buildPark, parkParts } from './park';
import { buildPlates } from './plates';
import { buildRiver, carveRiver, overWater, riverStencil } from './river';
import { buildScreen, gardenPlants } from './southGarden';
import { blockSquare, buildVictory, exitHoles, inExit, islandGround, loadSquare, slabDetail, squareLamps, squareVases, streetSaplings, surveyed, victoryIsland, victoryPlants } from './victory';
import { BRIDGE_LAMPS, onAvenueBridge } from './avenueBridge';
import { noFall } from './embankment';
import { buildPromenade, onPromenade, promenadeLawns, promenadePlants, promenadeWalls } from './promenade';
import { buildTram, tramGround, tramLamps, tramPlatforms, tramStop, tramStreet, tramWalls } from './tram';
import { avenueLamps, buildRealSigns, signsKnown } from './realSigns';
import { signalBlocks } from './signals';
import { hasSignArt, loadSignArt, releaseSignArt, signArt } from './signArt';
import { detailNear, scatter as placeModel } from './squareKit';
import { StreetKit, avenuePlants, bareTrees, cornerLamps, lampKinds, lampPaint, plantBeds, treeOf, type LampKind, type Plant } from './street';
import * as tex from './textures';
import { buildMetro, inMetro, loadMetro, metroHoles, placeMetro } from './metro';
import { byRiver, flood, lampPosts, lightPools, rooted, setNightlight } from './nightlight';
import { chooseTree, loadTrees, plantForest } from './trees';
import { approachRoad, ownLanes, surveyMarks } from './roadMarks';
import { busLane, leftLanes, movesAt, noStopping, settleSignals, signsAt } from './survey';
import { atKozlova } from './junctionMarks';
import { edgePaint, planned, RIBBONS, smooth, victoryMarks } from './victoryMarks';
import type { Area, Building, CityMap, Road, V2 } from './types';

const C = (c: string | number) => new THREE.Color(c as THREE.ColorRepresentation);
const WARM = ['#ecd3a4', '#f0dfbd', '#e6c698', '#eed9c4', '#f3e8d0', '#dfc7a2'].map(C);
const COOL = ['#c9d0d4', '#dcdedd', '#b9c4cc', '#d8d2c6'].map(C);
const ROOFS = ['#8f4a35', '#6e6f70', '#7c5143', '#5f6a66'].map(C);
const color = (s: string | undefined, fallback: THREE.Color) => {
  if (!s) return fallback;
  if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(s)) return C(s);
  const k = s.toLowerCase().replace(/[ _]/g, ''); if (!(k in THREE.Color.NAMES)) return fallback;
  // Названия вроде red в OSM означают «красноватый», а не чистый цвет: приглушаем
  const c = C(k), h = c.getHSL({ h: 0, s: 0, l: 0 }); return h.s > 0.5 && h.l < 0.8 ? c.setHSL(h.h, 0.38, 0.3) : c;
};

/** Точка лежит на проезжей части с настоящим контуром из OSM (площадь, мост), где ленты вокруг осей не покрывают асфальт целиком. */
export const onSurface = (map: CityMap, x: number, z: number) => map.surfaces.some((s) => inRing(x, z, s.outer) && !s.holes.some((h) => inRing(x, z, h)));
/** Режим «только дороги» (?roads в адресе): без зданий, деревьев, клумб, скамеек, метро, парка и монумента. Остаётся всё дорожное. */
/**
 * Уровень окружения: 1 — только дорожное (асфальт, бордюры, разметка, знаки, светофоры, фонари, остановки); 2 — ещё дома простыми коробками;
 * 3 — ещё деревья, уличная мебель, метро, парк и монумент, дома по-прежнему коробками; 4 — всё, с подробными фасадами.
 * Задаётся кнопкой «Окружение» (запоминается), адресом ?detail=1…4 или ?roads (то же, что 1). Меняется только с перезагрузкой страницы.
 */
export const DETAIL = (() => {
  const q = new URLSearchParams(location.search); if (q.has('roads')) return 1;
  let v = Number(q.get('detail')); if (!(v >= 1 && v <= 4)) { try { v = Number(localStorage.getItem('detail')); } catch { v = 0; } }
  // Без сохранённого выбора: на компьютере всё, на телефоне — дорога и дома-коробки, чтобы грузилось быстрее
  return v >= 1 && v <= 4 ? Math.round(v) : matchMedia('(pointer: coarse)').matches ? 2 : 4;
})();
/**
 * Плитка тротуаров вдоль дорог. Выключена, пока дорога не сверена со снимком: тротуар строится от линии края (бордюра) и возвращается
 * по квадратам после дорожной части, см. PLAN.md. Посмотреть прежнюю плитку: адрес с ?walks.
 */
export const SIDEWALKS = new URLSearchParams(location.search).has('walks');
/** Без окружения вокруг дороги (уровни 1 и 2): деревья, мебель, метро, парк и монумент не строятся. */
export const ROADS_ONLY = DETAIL <= 2;
/** Всё, что стоит у дороги или образует её край: проверяется, что ничего из этого не оказалось на проезжей части. */
export const roadside: { kind: string; x: number; z: number }[] = [];
/** Куски разметки, оказавшиеся вне асфальта (на тротуаре, под бордюром): depth — на сколько метров. */
export const markOff: { kind: string; x: number; z: number; depth: number }[] = [];
/** Проверки разметки при загрузке (для npm run check:road): включаются параметром адреса ?audit. */
const AUDIT = new URLSearchParams(location.search).has('audit');
const note = (kind: string, x: number, z: number) => roadside.push({ kind, x, z });
/** Отрезки отбойников: добавляются в стены для столкновений после постройки земли. */
const barrierWalls: [V2, V2][] = [];
/** Отрезки всех бордюров (линия со стороны дороги): проверка находит места, где один бордюр пересекает другой. */
const kerbSegs: [V2, V2, /** 0 — край ленты по общим правилам, 1 — край настоящего контура или модели */ number][] = [];
export interface City { /** куски бордюра: начало, конец, источник (для проверок и отладочных схем) */ kerbs: [V2, V2, number][]; /** контуры асфальта до сглаживания */ rawSurfaces: { id: number; outer: V2[]; holes: V2[][] }[]; /** островок монумента, как его видит город (для отладки) */ island: V2[]; /** точка на нарисованном асфальте: настоящий контур или лента дороги */ asphalt(x: number, z: number): boolean; /** проезжая часть с запасом: туда не ставятся стойки светофоров */ paved(x: number, z: number): boolean; /** находки проверки «ничего не стоит на проезжей части» */ audit(extra?: { kind: string; x: number; z: number }[]): { kind: string; x: number; z: number; depth: number }[]; roads: SegGrid<Road>; walls: SegGrid<Building>; /** асфальт вне лент дорог */ onSurface(x: number, z: number): boolean; /** 0 — день, 1 — ночь: окна, фонари */ setNight(k: number): void; /** движение в городе: огонь; t — секунды */ tick(t: number): void }
const nightHooks: ((k: number) => void)[] = [], tickHooks: (() => void)[] = [];

/** stage вызывается перед каждым этапом и даёт браузеру показать полосу загрузки. */
export async function buildCity(map: CityMap, scene: THREE.Scene, stage: (name: string) => Promise<void> = async () => {}): Promise<City> {
  { const gone = droppedRoads(); if (gone.size) map.roads = map.roads.filter((r) => !gone.has(r.id)); } // дороги, чьё место занял перекрёсток сети
  // Проезды вровень с плиткой (WALKWAYS): из дорог — в дорожки, без асфальта и бордюров
  { const flat = map.roads.filter((r) => WALKWAYS.has(r.id)); if (flat.length) { map.roads = map.roads.filter((r) => !WALKWAYS.has(r.id)); map.paths.push(...flat.map((r) => ({ w: r.width, area: false, pts: r.pts }))); } }
  for (const b of map.buildings) { const fix = HOUSE_PATCHES[b.id]; if (fix) b.outer = fix.map((q) => [q[0], q[1]] as V2); } // дома, чей контур заходил на проезжую часть
  for (const b of map.buildings) { const by = HOUSE_SHIFTS[b.id]; if (by) for (const ring of [b.outer, ...b.holes]) for (const q of ring) { q[0] += by[0]; q[1] += by[1]; } } // дома нужной формы, но не на своём месте
  if (!ROADS_ONLY) map.buildings = map.buildings.filter((b) => !ZERO_KM.has(b.id)); // вместо куба — своя пирамидка (src/squareFloor.ts)
  for (const r of map.roads) { const fix = ROAD_PATCHES[r.id]; if (fix) r.pts = fix.map((q) => [q[0], q[1]] as V2); } // оси проездов, поправленные по замеру
  map.surfaces = map.surfaces.filter((s) => !(s.id in SURFACE_SKIP) && !JUNCTIONS.some((j) => j.instead?.includes(s.id))); // только контуры, сверенные со снимком; место, переведённое в сеть дорог, берётся из неё
  // Ручные правки контура из OSM по снимку — до всего, что читает map.surfaces (в том числе островок монумента)
  for (const f of RING_FIXES) {
    const s = map.surfaces.find((q) => q.id === f.id); if (!s) continue;
    const r = s.outer, n = r.length, near = (p: V2) => r.reduce((b, q, i) => (Math.hypot(q[0] - p[0], q[1] - p[1]) < Math.hypot(r[b][0] - p[0], r[b][1] - p[1]) ? i : b), 0), ia = near(f.a), ib = near(f.b), fwd = (ib - ia + n) % n;
    const keep = (from: number, count: number) => Array.from({ length: Math.max(0, count) }, (_, k) => r[(from + k) % n]);
    s.outer = fwd <= n - fwd ? [...f.pts, ...keep(ib + 1, n - fwd - 1)] : [...f.pts.slice().reverse(), ...keep(ia + 1, fwd - 1)];
  }
  // Ручные добавки к контуру проезжей части — до всего, что спрашивает onSurface. Обход как у контуров из карты
  SURFACE_PATCHES.forEach((p, i) => { const area = p.reduce((t, a, k) => { const b = p[(k + 1) % p.length]; return t + a[0] * b[1] - b[0] * a[1]; }, 0); map.surfaces.push({ id: -1 - i, outer: area > 0 ? p.slice().reverse() : p, holes: [] }); });
  // Контуры из OSM обрезаются по концам участков сети; точки пересечения задают профиль узла — стык получается точным
  for (const cut of sectionCuts()) {
    const ahead = (v: V2) => (v[0] - cut.p[0]) * cut.d[0] + (v[1] - cut.p[1]) * cut.d[1], far = (v: V2) => Math.hypot(v[0] - cut.p[0], v[1] - cut.p[1]), seam: V2[] = [];
    // У конца участка убирается всё, что позади линии; у начала — только ближняя часть контура впереди неё (контуры из карты длинные и изогнутые)
    const drop = (v: V2) => (cut.keep === 'ahead' ? ahead(v) < 0 : ahead(v) > 0 && far(v) < 40);
    if (cut.tail) { // контур идёт сквозь участок: остаются часть до его начала и часть за его концом, каждая своим контуром
      const part = (ring: V2[], p: V2, d: V2, sign: number, seam: V2[]) => { const f = (v: V2) => ((v[0] - p[0]) * d[0] + (v[1] - p[1]) * d[1]) * sign, out: V2[] = [];
        ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length], fa = f(a), fb = f(b); if (fa >= 0) out.push(a); if (fa >= 0 !== fb >= 0) { const t = fa / (fa - fb), x: V2 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; out.push(x); if (Math.hypot(x[0] - p[0], x[1] - p[1]) < 25) seam.push(x); } }); return out; };
      const end: V2[] = [];
      for (const id of cut.ids) { const s = map.surfaces.find((q) => q.id === id); if (!s) continue; const head = part(s.outer, cut.p, cut.d, -1, seam), rest = part(s.outer, cut.tail.p, cut.tail.d, 1, end); if (head.length >= 3) s.outer = head; if (rest.length >= 3) map.surfaces.push({ id: cut.tailId ?? -500 - map.surfaces.length, outer: rest, holes: [] }); }
      cut.join(seam, end); continue;
    }
    for (const id of cut.ids) {
      const s = map.surfaces.find((q) => q.id === id); if (!s) continue; const out: V2[] = [];
      s.outer.forEach((a, i) => {
        const b = s.outer[(i + 1) % s.outer.length], fa = ahead(a), fb = ahead(b); if (!drop(a)) out.push(a);
        if (drop(a) !== drop(b) && fa * fb < 0) { const t = fa / (fa - fb), x: V2 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; out.push(x); if (far(x) < 25) seam.push(x); }
      });
      if (out.length >= 3) s.outer = out;
    }
    cut.join(seam);
  }
  // Перекрёстки сети встают на место остатка старого контура между узлами
  for (const j of JUNCTIONS) { const id = junctionSurfaceId(j), old = map.surfaces.find((q) => q.id === id), holes = [...j.holes.map((h) => h.slice()), ...(j.tram ? tramPlatforms() : [])]; if (old) { old.outer = j.outer.slice(); old.holes = holes; } else map.surfaces.push({ id, outer: j.outer.slice(), holes }); }
  // Асфальт участков единой модели дороги: край, полосы и разметка там из одного источника
  for (const g of sectionSurfaces()) map.surfaces.push({ id: g.id, outer: g.outer, holes: [] });
  // Все контуры — в одном направлении обхода: от него зависит, с какой стороны встанет бордюр (у ручных добавок он был обратным, и бордюра вдоль них не было)
  const turn = (r: V2[]) => r.reduce((t, a, k) => { const b = r[(k + 1) % r.length]; return t + a[0] * b[1] - b[0] * a[1]; }, 0);
  for (const s of map.surfaces) { if (turn(s.outer) < 0) s.outer.reverse(); s.holes = s.holes.map((h) => (turn(h) < 0 ? h.slice().reverse() : h)); }
  // вырезы перекрёстков сети (площадки трамвая) не сглаживаются: по тем же точкам площадку строит src/tram.ts, а сглаживание на стыке длинной прямой с носом давало выброс
  const rawSurfaces = map.surfaces.map((q) => ({ id: q.id, outer: q.outer.map((v) => [v[0], v[1]] as V2), holes: q.holes.map((h) => h.map((v) => [v[0], v[1]] as V2)) })); // контуры до сглаживания — для отладочных инструментов (tools/survey/surfaces.mjs)
  for (const s of map.surfaces) { s.outer = smoothRing(s.outer); if (s.id > -500) s.holes = s.holes.map(smoothRing); } // плавные дуги вместо ломаных: край асфальта и бордюр на поворотах не гранёные // плавные дуги вместо ломаных: край асфальта и бордюр на поворотах не гранёные
  for (const e of EXTRA_SIGNALS) if (!map.signals.includes(e)) map.signals.push(e); // подъезды со светофором, которых нет в карте (src/realSignals.ts)
  settleSignals(map.signals, map.roads); settleSites(map.signals);
  for (const r of map.roads) { const fix = LANES[r.id]; if (fix) Object.assign(r, fix); } // ручные поправки полос — до всего, что зависит от ширины
  alignRoads(map.roads); // оси дорог, заменённых участками сети, — на осевые участков
  const roads = new SegGrid<Road>(), walls = new SegGrid<Building>(10);
  for (const r of map.roads) for (let i = 1; i < r.pts.length; i++) roads.add(r.pts[i - 1], r.pts[i], r, r.width / 2 + 12);
  if (!ROADS_ONLY) placeMetro((x, z) => onSurface(map, x, z) || roads.near(x, z).some((s) => s.dist < s.o.width / 2 && !onSurface(map, s.q[0], s.q[1])));
  if (ROADS_ONLY) noFall(); carveRiver(map); await stage('Дороги и разметка'); buildGround(map, scene, roads);
  for (const [a, b] of barrierWalls) walls.add(a, b, { id: 0, kind: 'barrier', h: 0.7, min: 0, outer: [a, b], holes: [] }, 3);
  await stage('Здания'); if (DETAIL === 4) buildBuildings(map, scene, walls); else if (DETAIL >= 2) buildBoxes(map, scene, walls);
  await stage('Деревья, знаки, фонари'); await Promise.all(ROADS_ONLY ? [loadSquare(false)] : [loadSquare(true), loadTrees(), loadMetro()]); await loadSignArt(); const flow = buildRiver(map, scene, walls); buildProps(map, scene, roads, walls); // река раньше деревьев: им нужны её фонари
  const victory = ROADS_ONLY ? { tick: () => {}, night: () => {} } : buildVictory(scene, (x, z) => onSurface(map, x, z), note); nightHooks.push(victory.night, flow.night); if (!ROADS_ONLY) buildScreen(scene, note); if (!ROADS_ONLY) nightHooks.push(buildPark(map, scene, walls), buildMetro(scene, walls));
  if (!ROADS_ONLY) { blockSquare((a, b, o) => walls.add(a, b, o, 3)); promenadeWalls((a, b, o) => walls.add(a, b, o, 3)); tickHooks.push(buildPromenade(scene, note)); tramWalls((a, b, o) => walls.add(a, b, o, 3)); buildTram(scene, note); }
  // Глубина захода на проезжую часть, м: внутри настоящего контура — расстояние до его края, иначе — до края ленты дороги
  const depthOn = (x: number, z: number) => {
    let d = 0;
    for (const s of map.surfaces) if (inRing(x, z, s.outer) && !s.holes.some((h) => inRing(x, z, h))) {
      let m = Infinity; for (const ring of [s.outer, ...s.holes]) ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length], l2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 || 1, t = Math.max(0, Math.min(1, ((x - a[0]) * (b[0] - a[0]) + (z - a[1]) * (b[1] - a[1])) / l2)); m = Math.min(m, Math.hypot(x - a[0] - (b[0] - a[0]) * t, z - a[1] - (b[1] - a[1]) * t)); });
      d = Math.max(d, m);
    }
    for (const s of roads.near(x, z)) if (s.o.cls >= 1 && !onSurface(map, s.q[0], s.q[1])) d = Math.max(d, s.o.width / 2 - s.dist); // у концов ленты асфальт скруглён тем же радиусом
    return d;
  };
  /** Места, где бордюр пересекает другой бордюр (скрещивание на стыках участков). Соседние куски одной линии не считаются. */
  const kerbCrossings = () => {
    const g = new SegGrid<number>(8), out: { kind: string; x: number; z: number; depth: number }[] = []; kerbSegs.forEach(([a, b], i) => g.add(a, b, i, 4));
    kerbSegs.forEach(([p, q], i) => {
      const rx = q[0] - p[0], rz = q[1] - p[1];
      for (const s of g.near((p[0] + q[0]) / 2, (p[1] + q[1]) / 2)) {
        if (s.o <= i) continue; const [a, b] = kerbSegs[s.o];
        if ([a, b].some((e) => Math.hypot(e[0] - p[0], e[1] - p[1]) < 0.4 || Math.hypot(e[0] - q[0], e[1] - q[1]) < 0.4)) continue; // соседние куски
        // Почти параллельные куски (угол меньше 10°) — нахлёст двух контуров на стыке сети, а не бордюр поперёк бордюра
        const sx = b[0] - a[0], sz = b[1] - a[1], den = rx * sz - rz * sx; if (Math.abs(den) < 0.17 * Math.hypot(rx, rz) * Math.hypot(sx, sz) + 1e-9) continue;
        const t = ((a[0] - p[0]) * sz - (a[1] - p[1]) * sx) / den, u = ((a[0] - p[0]) * rz - (a[1] - p[1]) * rx) / den;
        if (t > 0.02 && t < 0.98 && u > 0.02 && u < 0.98) { const x = p[0] + rx * t, z = p[1] + rz * t; if (!out.some((o) => Math.hypot(o.x - x, o.z - z) < 3)) out.push({ kind: 'cross', x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10, depth: 0 }); }
      }
    });
    // Разрыв или ступенька: конец куска бордюра сверенного края, рядом с которым (0,3–3 м) идёт другой бордюр, но не встык
    kerbSegs.forEach(([p, q, src], i) => {
      if (!src) return;
      for (const e of [p, q]) {
        let best = Infinity; for (const s of g.near(e[0], e[1])) if (s.o !== i) best = Math.min(best, s.dist);
        if (best > 0.3 && best < 3 && !out.some((o) => Math.hypot(o.x - e[0], o.z - e[1]) < 3)) out.push({ kind: 'jog', x: Math.round(e[0] * 10) / 10, z: Math.round(e[1] * 10) / 10, depth: Math.round(best * 10) / 10 });
      }
    });
    return out.filter((o) => o.x > map.bounds[0] && o.x < map.bounds[2] && o.z > map.bounds[1] && o.z < map.bounds[3]); // контуры из карты уходят далеко за игровой квадрат
  };
  const audit: City['audit'] = (extra = []) => (AUDIT || console.warn('Проверка разметки не считалась: откройте игру с ?audit'), [...roadside, ...extra, ...walls.items.filter((w) => w.o.kind === 'tree' || w.o.kind === 'metro').map((w) => ({ kind: w.o.kind, x: (w.a[0] + w.b[0]) / 2, z: (w.a[1] + w.b[1]) / 2 }))]
    .map((o) => ({ ...o, x: Math.round(o.x * 10) / 10, z: Math.round(o.z * 10) / 10, depth: Math.round(depthOn(o.x, o.z) * 10) / 10 })).filter((o) => o.depth > (o.kind === 'kerb' ? 0.8 : 0.3)).concat(markOff, kerbCrossings(), nodeFindings()));
  const asphalt = (x: number, z: number) => onSurface(map, x, z) || roads.near(x, z).some((s) => s.o.cls >= 1 && s.dist < s.o.width / 2 && !onSurface(map, s.q[0], s.q[1]));
  const paved = signalGround(map, roads);
  return { asphalt, paved, audit, rawSurfaces, island: victoryIsland(map), kerbs: kerbSegs, roads, walls, onSurface: (x, z) => onSurface(map, x, z), setNight: (k) => { setNightlight(k); nightHooks.forEach((f) => f(k)); }, tick: (t) => { victory.tick(t); flow.tick(t); tickHooks.forEach((f) => f()); } };
}

// ---------- Плоские слои: рисуются по порядку без записи глубины, поэтому не мерцают ----------
/** Куда нельзя ставить стойку светофора: проезжая часть с запасом 30 см у старых лент. Одна функция для светофоров и для знаков, которые их обходят. */
const signalGround = (map: CityMap, roads: SegGrid<Road>) => (x: number, z: number) => onSurface(map, x, z) || roads.near(x, z).some((s) => !onSurface(map, s.q[0], s.q[1]) && ((s.o.cls >= 1 && s.dist < s.o.width / 2) || s.dist < s.o.width / 2 + 0.3));
function buildGround(map: CityMap, scene: THREE.Scene, roads: SegGrid<Road>) {
  let order = -100;
  const layer = (m: Mesher, maps: tex.Pbr | null, rough = 0.95, tint = 1) => {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, ...maps, roughness: maps ? 1 : rough, depthWrite: false }); mat.color.setScalar(tint);
    if (order > -100) Object.assign(mat, { stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc }); // над рекой земли нет: см. river.ts
    // Основа чуть утоплена и пишет глубину: склон закрывает то, что за ним, а слои поверх неё не мерцают
    if (order === -100) Object.assign(mat, { depthWrite: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 8 });
    const mesh = new THREE.Mesh(m.geometry(), mat);
    if (order === -100) mesh.geometry.translate(0, -0.1, 0);
    mesh.renderOrder = order++; mesh.receiveShadow = true; mesh.userData.ground = true; scene.add(mesh); return mat;
  };
  const base = new Mesher(), S = 3000; base.flat([[-S, -S], [S, -S], [S, S], [-S, S]], [], 0, C('#b3aea4')); layer(base, tex.pbr('paving', 0.3), 1, 1.9); riverStencil(map, scene, scene.children.at(-1)!, ROADS_ONLY ? [] : [...metroHoles(), ...exitHoles()]);
  // Вокруг площади Победы тротуары — мелкая серая брусчатка, как на панорамах
  const plazaSide = new Mesher(); if (SIDEWALKS) plazaSide.flat(Array.from({ length: 48 }, (_, i): V2 => [420 + Math.cos(i * 0.1309) * 112, -288 + Math.sin(i * 0.1309) * 112]), [], 0, C('#a9a7a1')); if (plazaSide.tris) layer(plazaSide, null, 0.9).map = tex.pavers(-0.694);
  const green = new Mesher(), tint = { park: '#a9cf6e', grass: '#b3d877', wood: '#8cb060', pitch: '#74c47a', water: '' };
  for (const k of ['park', 'grass', 'wood', 'pitch'] as const) for (const a of map.areas) if (a.kind === k) green.flat(a.outer, a.holes, 0, C(tint[k])); if (!ROADS_ONLY) { promenadeLawns(green); kerbLawns(green); }
  layer(green, tex.pbr('grass', 0.17), 1, 1.5);
  const water = new Mesher(); for (const a of map.areas) if (a.kind === 'water' && !a.river) water.flat(a.outer, a.holes, 0, C('#2f4d5c')); layer(water, null, 0.05);
  const pave = new Mesher(), setts = new Mesher(), slab = C('#e9e5dd'), sett = C('#a9a7a1'), toStar = (v: V2) => Math.hypot(v[0] - map.victory[0], v[1] - map.victory[1]), side = (p: V2) => (toStar(p) < 125 ? ([setts, sett] as const) : ([pave, slab] as const));
  for (const p of map.paths) { const [m, c] = side(p.pts[0]); if (p.area) m.flat(p.pts.slice(0, -1), [], 0, c); else p.pts.forEach((a, i) => { const b = p.pts[i + 1]; if (!b) return; const [q, k] = side([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]); q.ribbon([a, b], p.w, 0, k); }); }
  if (SIDEWALKS) for (const r of map.roads) if (r.cls >= 2) r.pts.forEach((p, i) => { const q = r.pts[i + 1]; if (!q) return; const [m, c] = side([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]); m.ribbon([p, q], r.width + 7, 0, c); });
  // Плитка от бордюра настоящего контура наружу; то, что попадает внутрь, закроет асфальт. У площади тротуары шире
  if (SIDEWALKS) for (const s of map.surfaces) for (const r of [s.outer, ...s.holes]) r.forEach((p, i) => { const q = r[(i + 1) % r.length], near = Math.min(toStar(p), toStar(q)) < 100; if (!near) pave.ribbon([p, q], 7, 0, slab); });
  layer(pave, tex.pbr('paving', 0.4), 1, 1.5); if (setts.tris) layer(setts, null, 0.9).map = tex.pavers(-0.694);
  // Тротуары проспекта — мелкая брусчатка с красной полосой у бордюра
  const brick = new Mesher(), avenue = map.roads.filter((r) => SIDEWALKS && r.cls >= 4 && /Независимости|Незалежнасці/.test(r.name));
  for (const r of avenue) brick.ribbon(r.pts, r.width + 7, 0, C('#d8cbb8')); for (const r of avenue) brick.ribbon(r.pts, r.width + 3, 0, C('#b9776a')); for (const r of avenue) brick.ribbon(r.pts, r.width + 1.6, 0, C('#d8cbb8'));
  // Вокруг площади брусчатка идёт по настоящему бордюру, а не по ленте дороги
  const runs: V2[][] = []; for (const { outer: r } of map.surfaces) { if (!r.some((p) => toStar(p) < 35)) continue; const far = Math.max(0, r.findIndex((p) => toStar(p) > 130)); let run: V2[] = []; for (let i = 0; i <= r.length; i++) { const p = r[(far + i) % r.length]; if (toStar(p) < 130) run.push(p); else { if (run.length > 1) runs.push(run); run = []; } } if (run.length > 1) runs.push(run); }
  if (SIDEWALKS) for (const [w, c] of [[15, '#a9a7a1'], [3, '#a9685c'], [1.6, '#a9a7a1']] as const) for (const r of runs) brick.ribbon(r, w, 0, C(c));
  if (avenue.length) { const [dx, dz] = avenue.flatMap((r) => r.pts.slice(1).map((p, i) => [p[0] - r.pts[i][0], p[1] - r.pts[i][1]])).reduce((x, y) => (Math.hypot(...y) > Math.hypot(...x) ? y : x)); layer(brick, null, 0.9).map = tex.pavers(Math.atan2(dz, dx)); }
  // Тротуары участков сети: серая мелкая плитка от бордюра наружу по таблицам walk (src/roadModel.ts), картинка повёрнута по оси своей улицы (длинные швы вдоль бордюра). Лежит поверх газонов и дорожек карты, под асфальтом
  {
    const walk = new Mesher(), grey = C('#b2afa8');
    for (const a of walkAreas()) {
      const n0 = walk.tris * 6; walk.flat(a.ring, [], 0, grey);
      const uv = walk.uv, cs = Math.cos(a.angle), sn = Math.sin(a.angle);
      for (let i = n0; i < uv.length; i += 2) { const x = uv[i], z = uv[i + 1]; uv[i] = x * cs + z * sn; uv[i + 1] = z * cs - x * sn; }
    }
    // Красная и жёлтая полосы, площадки под фонарями — «Здания» (src/walkStripes.ts), в тот же слой
    if (!ROADS_ONLY) walkStripes(walk, (id, s, side, offset) => placeAt(id, s, side, offset).p);
    if (walk.tris) layer(walk, null, 0.9).map = tex.pavers(0);
    // Плитка Октябрьской площади — своя картинка и рисунок (src/squareFloor.ts)
    if (!ROADS_ONLY) { const floor = new Mesher(); squareFloor(floor); layer(floor, null, 0.9).map = squareTiles(); const lawn = new Mesher(); squareLawns(lawn); layer(lawn, tex.pbr('grass', 0.17), 1, 1.5); }
  }
  const island = victoryIsland(map);
  // Жёлтая рельефная плитка для незрячих вокруг фонарей площади
  if (SIDEWALKS && island.length) { const pads = new Mesher(); for (const l of squareLamps((x, z) => onSurface(map, x, z))) if (!inRing(l.p[0], l.p[1], island)) pads.quad(l.p[0], l.p[1], [Math.cos(l.a), -Math.sin(l.a)], 2.1, 2.1, 0, C('#cdb06a')); layer(pads, null, 0.9); }
  // Ленту рисуем только вне настоящего контура: внутри него она шире или уже действительной дороги и вылезает за бордюр
  const outside = (r: Road, f: (run: V2[]) => void) => { let run: V2[] = []; const flush = () => { if (run.length > 1) f(run); run = []; };
    // Длинные отрезки дробим по 4 м: иначе лента целиком остаётся под настоящим контуром и вылезает за его бордюр
    const pts: V2[] = []; r.pts.forEach((p, i) => { if (i) { const a = r.pts[i - 1], n = Math.max(1, Math.ceil(Math.hypot(p[0] - a[0], p[1] - a[1]) / 4)); for (let k = 1; k < n; k++) pts.push([a[0] + ((p[0] - a[0]) * k) / n, a[1] + ((p[1] - a[1]) * k) / n]); } pts.push(p); });
    const under = (q: V2) => onSurface(map, q[0], q[1]) || inJunctionHole(q[0], q[1]);
    pts.forEach((p, i) => { if (i && under(p) && under(pts[i - 1])) { flush(); return; } if (!run.length && i) run.push(pts[i - 1]); run.push(p); }); flush(); };
  const curb = new Mesher(); for (const r of map.roads) if (r.cls >= 1) outside(r, (run) => curb.ribbon(run, r.width + 0.6, 0, C('#8f8d88'))); layer(curb, null);
  const road = new Mesher(), asphalt = C('#4d4f53');
  for (const r of map.roads) outside(r, (run) => road.ribbon(run, r.width, 0, asphalt));
  const atNode = (x: number, z: number) => map.junctions.some((j) => Math.hypot(x - j.p[0], z - j.p[1]) < j.r + 2) || map.crossings.some((c) => Math.hypot(x - c.p[0], z - c.p[1]) < c.w / 2 + 1 && Math.abs((x - c.p[0]) * c.d[0] + (z - c.p[1]) * c.d[1]) < 3.4);
  /** В OSM широкий проспект — две встречные проезжие части. Ищет встречную слева: расстояние между осями и её ширину. */
  const twin = (r: Road, x: number, z: number, d: V2) => {
    if (!r.oneway || r.round || r.cls < 4 || !r.name) return null;
    let best: { D: number; w: number; first: boolean } | null = null;
    for (const s of roads.near(x + (d[1] * r.width) / 2, z - (d[0] * r.width) / 2)) {
      if (s.o === r || !s.o.oneway || s.o.name !== r.name || s.d[0] * d[0] + s.d[1] * d[1] > -0.7 || s.t < -6 || s.t > s.len + 6) continue; // запас на стыках отрезков, иначе рядом с осевой появляются лишние сплошные
      const D = (s.a[0] - x) * d[1] - (s.a[1] - z) * d[0] + ((s.a[0] - x) * d[0] + (s.a[1] - z) * d[1]) * 0; // смещение встречной оси влево
      const perp = Math.abs((x - s.a[0]) * s.d[1] - (z - s.a[1]) * s.d[0]);
      if (D > 0 && perp < (r.width + s.o.width) / 2 + 4 && (!best || perp < best.D)) best = { D: perp, w: s.o.width, first: r.id < s.o.id };
    }
    return best;
  };
  const each = (r: Road, step: number, f: (x: number, z: number, d: V2) => void) => {
    for (let i = 1; i < r.pts.length; i++) {
      const [a, b] = [r.pts[i - 1], r.pts[i]], len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (len < 0.1) continue;
      const d: V2 = [(b[0] - a[0]) / len, (b[1] - a[1]) / len]; for (let s = step / 2; s < len; s += step) f(a[0] + d[0] * s, a[1] + d[1] * s, d);
    }
  };
  // Осевая между встречными проезжими частями: асфальт без разрыва и двойная сплошная
  const SPLIT = 2.5, paired = (r: Road, x: number, z: number, d: V2) => { const t = twin(r, x, z, d); return !!t && t.D - (r.width + t.w) / 2 <= SPLIT; };
  const axisMarks: { x: number; z: number; d: V2 }[] = [];
  for (const r of map.roads) each(r, 1, (x, z, d) => {
    const t = twin(r, x, z, d); if (!t || !t.first) return;
    const mx = x + (d[1] * t.D) / 2, mz = z - (d[0] * t.D) / 2, gap = t.D - (r.width + t.w) / 2;
    if (gap > SPLIT) return; // проезжие части разошлись (подход к кольцу): между ними уже не осевая, а островок
    if (gap > -1) road.quad(mx, mz, d, 1.05, gap + 1.2, 0, asphalt);
    if (!atNode(mx, mz) && !inSection(mx, mz)) axisMarks.push({ x: mx, z: mz, d }); // участки единой модели размечает src/roadModel.ts
  });
  // Где в OSM есть настоящий контур проезжей части, асфальт лежит по нему: ленты вокруг осей не покрывают расширения и углы площадей
  for (const s of map.surfaces) road.flat(offsetRing(s.outer, 0.18), s.holes, 0, asphalt); // на 18 см шире контура: на стыках соседних участков не остаётся волосяных щелей, сбоку запас закрыт бордюром
  detailAsphalt(layer(road, tex.pbr('asphalt', 0.3, false)));
  // Брусчатка проезжей части (поле setts в src/roadModel.ts): поверх асфальта и в тех же краях; ряды поперёк улицы — координаты картинки повёрнуты по улице
  {
    const cobble = new Mesher(), grey = C('#93928f');
    for (const a of settsAreas(map.surfaces)) {
      const n0 = cobble.tris * 6; cobble.flat(offsetRing(a.outer, 0.18), a.holes, 0, grey);
      const uv = cobble.uv, cs = Math.cos(a.angle), sn = Math.sin(a.angle);
      for (let i = n0; i < uv.length; i += 2) { const x = uv[i], z = uv[i + 1]; uv[i] = x * cs + z * sn; uv[i + 1] = z * cs - x * sn; }
    }
    if (cobble.tris) layer(cobble, null, 0.92).map = tex.pavers(0);
  }
  tramGround(layer);
  // Направляющие островки (ручная разметка из src/markings.ts): розовая заливка поверх асфальта, кайма рисуется вместе с разметкой
  // По спутниковому снимку: внутри островка обычный асфальт, по краю — кайма из чередующихся красных и белых отрезков
  // Островок — поверх асфальта: лента дороги местами заходит за его настоящий край
  if (island.length) {
    const { plaza, grass, map: slabs } = islandGround(island); const stone = layer(plaza, null, 0.62); stone.map = slabs; slabDetail(stone); layer(grass, tex.pbr('grass', 0.3), 1, 1.5);
  }
  const islands = new Mesher(), red = C('#b23a34');
  const border = (p: V2[], f: (x: number, z: number, d: V2, len: number, k: number) => void) => p.forEach((a, i) => {
    const b = p[(i + 1) % p.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]), d: V2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], n = Math.max(2, Math.round(l / 1.1));
    for (let k = 0; k < n; k++) f(a[0] + (d[0] * l * (k + 0.5)) / n, a[1] + (d[1] * l * (k + 0.5)) / n, d, l / n, k);
  });
  for (const p of ISLANDS) registerPath('island', [...p, p[0]], 'survey');
  for (const p of ISLANDS) { islands.flat(p, [], 0, C('#5b5d61')); border(p, (x, z, d, len, k) => { if (k % 2) islands.quad(x, z, d, len, 0.5, 0, red); }); }
  layer(islands, null, 0.85);
  const inIsland = (x: number, z: number) => ISLANDS.some((p) => inRing(x, z, p));

  // Разметка
  const mark = new Mesher(), white = C('#fbfbf7');
  const onCrossing = (x: number, z: number) => map.crossings.some((c) => Math.hypot(x - c.p[0], z - c.p[1]) < c.w / 2 + 1 && Math.abs((x - c.p[0]) * c.d[0] + (z - c.p[1]) * c.d[1]) < 3.4);
  const covered = (x: number, z: number, own: Road) => roads.near(x, z).some((s) => s.o !== own && s.o.cls > 0 && s.t > 0.2 && s.t < s.len - 0.2 && s.dist < s.o.width / 2 + 0.2)
    || map.junctions.some((j) => Math.hypot(x - j.p[0], z - j.p[1]) < j.r + 2) || onCrossing(x, z) || inIsland(x, z);
  /** Полоса вдоль отрезка ломаной между смещениями o0 и o1: куски не длиннее 2 м без остатка, на изломах — срез по биссектрисе. */
  const strip = (pts: V2[], i: number, closed: boolean, o0: number, o1: number, f: (q: [V2, V2, V2, V2], x: number, z: number, m: V2) => void) => {
    const N = pts.length, at = (k: number) => pts[closed ? (k + N) % N : k], a = at(i - 1), b = at(i), len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (len < 0.1) return;
    const d: V2 = [(b[0] - a[0]) / len, (b[1] - a[1]) / len], n = Math.ceil(len / 2), mid = (o0 + o1) / 2;
    const bend = (p: V2 | undefined, q: V2 | undefined) => { if (!p || !q) return 0; const l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l < 0.01) return 0; const u = [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; return Math.max(-1, Math.min(1, (d[0] * u[1] - d[1] * u[0]) / Math.max(0.2, 1 + d[0] * u[0] + d[1] * u[1]))); };
    const t0 = -bend(at(i - 2), a), t1 = bend(b, at(i + 1)), pt = (s: number, o: number): V2 => { const k = s === 0 ? o * t0 : s === n ? -o * t1 : 0, v = (s * len) / n + k; return [a[0] + d[0] * v - d[1] * o, a[1] + d[1] * v + d[0] * o]; };
    for (let s = 0; s < n; s++) { const v = ((s + 0.5) * len) / n, m: V2 = [a[0] + d[0] * v, a[1] + d[1] * v]; f([pt(s, o0), pt(s + 1, o0), pt(s, o1), pt(s + 1, o1)], m[0] - d[1] * mid, m[1] + d[0] * mid, m); }
  };
  const line = ([a, b, c, f]: [V2, V2, V2, V2], paint = white) => { const v = (p: V2): [number, number, number] => [p[0], 0, p[1]], up: [number, number, number] = [0, 1, 0]; mark.tri(v(a), v(c), v(b), up, paint); mark.tri(v(b), v(c), v(f), up, paint); }; // o1 > o0, иначе грань смотрит вниз
  /** Кромка островка площади — одно замкнутое кольцо, поэтому со стороны островка дороги кольца свою кромку не рисуют. */
  const atIsland = (r: Road, x: number, z: number, m: V2) => island.length > 0 && r.round && r.pts.every((p) => Math.hypot(p[0] - map.victory[0], p[1] - map.victory[1]) < 90) && Math.hypot(x - map.victory[0], z - map.victory[1]) < Math.hypot(m[0] - map.victory[0], m[1] - map.victory[1]);
  const roundabouts = map.roads.filter((r) => r.round);
  const nearStop = (x: number, z: number, d: V2) => map.signals.some((s) => { if (s.d[0] * d[0] + s.d[1] * d[1] < 0.9) return false; const ax = (s.p[0] - x) * s.d[0] + (s.p[1] - z) * s.d[1], lat = Math.abs((s.p[0] - x) * s.d[1] - (s.p[1] - z) * s.d[0]); return ax > 3 && ax < 26 && lat < s.w / 2 + 1; });
  /** Последние 60 м перед светофором: здесь в автобусную полосу можно заехать для поворота направо, линия прерывистая. */
  const nearTurn = (x: number, z: number, d: V2) => map.signals.some((s) => { const ax = (s.p[0] - x) * s.d[0] + (s.p[1] - z) * s.d[1]; return s.d[0] * d[0] + s.d[1] * d[1] > 0.9 && ax > 0 && ax < 60 && Math.abs((s.p[0] - x) * s.d[1] - (s.p[1] - z) * s.d[0]) < s.w / 2 + 1 && movesAt(s).some((m) => m.includes('R')); });
  const ringRoads = island.length ? roundabouts.filter((r) => r.pts.every((p) => Math.hypot(p[0] - map.victory[0], p[1] - map.victory[1]) < 90)) : [];
  for (const r of map.roads) {
    if (r.cls < 2 || r.lanes < 2 || ringRoads.includes(r)) continue;
    const lane = (r.width - 0.6) / r.lanes, half = leftLanes(r);
    const L = r.pts.reduce((t, p, i) => (i ? t + Math.hypot(p[0] - r.pts[i - 1][0], p[1] - r.pts[i - 1][1]) : 0), 0), end = r.pts[r.pts.length - 1], entersRing = !r.round && roundabouts.some((o) => o.pts.some((p) => Math.hypot(p[0] - end[0], p[1] - end[1]) < 0.6));
    let s0 = 0;
    for (let i = 1; i < r.pts.length; i++) {
      const [a, b] = [r.pts[i - 1], r.pts[i]], len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (len < 0.1) continue;
      const d: V2 = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
      // Сплошная линия края проезжей части
      // Где остановка запрещена (src/survey.ts), она жёлтая
      const edge = noStopping(r) && !r.round ? C('#e8b400') : white;
      if (r.cls >= 3 || edge !== white) for (const e of [-1, 1]) strip(r.pts, i, false, e * (r.width / 2 - 0.25) - 0.075, e * (r.width / 2 - 0.25) + 0.075, (q, x, z, m) => {
        if (!(e < 0 && paired(r, m[0], m[1], d)) && !covered(x, z, r) && !atIsland(r, x, z, m) && !onSurface(map, x, z) && !onSurface(map, m[0], m[1]) && !planned(x, z, r) && !inSection(x, z, 5)) line(q, e > 0 || !r.oneway ? edge : white); // внутри настоящего контура край ленты — не край дороги
      });
      for (let s = 0.5; s < len; s += 1) for (let k = 1; k < r.lanes; k++) {
        const centre = !r.oneway && k === half, solid = centre && r.lanes >= 4;
        // Перед стоп-линией и перед въездом на кольцо линии полос сплошные: перестраиваться там уже нельзя
        const firm = (entersRing && L - (s0 + s) < 22) || nearStop(a[0] + d[0] * s, a[1] + d[1] * s, d);
        const bus = k === r.lanes - 1 && busLane(r) && !nearTurn(a[0] + d[0] * s, a[1] + d[1] * s, d); // полоса для автобусов отделена сплошной
        if (!solid && !firm && !bus && (s0 + s) % 8 > 3) continue;
        const off = (k - r.lanes / 2) * lane, x = a[0] + d[0] * s - d[1] * off, z = a[1] + d[1] * s + d[0] * off;
        if (planned(x, z, r)) continue; // здесь разметка снята со снимка: src/victoryMarks.ts
        // На кольце полосы идут непрерывно мимо всех примыканий; прерываются только на переходах и островках
        if (inSection(x, z)) continue; // этот участок размечен по единой модели дороги
        if (nearJunction(x, z, 2.5)) continue; // перекрёсток сети: линии старой ленты, оставшейся под ним, попадали в щель у бордюра
        if (r.round && !bus ? onCrossing(x, z) || inIsland(x, z) : covered(x, z, r)) continue; // автобусная полоса у примыканий прерывается
        if (solid) { for (const e of [-0.19, 0.19]) mark.quad(x - d[1] * e, z + d[0] * e, d, 1.02, 0.15, 0, white); registerLine('double', [x - d[0] * 0.51, z - d[1] * 0.51], [x + d[0] * 0.51, z + d[1] * 0.51], 'rules'); }
        else mark.quad(x, z, d, 1.02, 0.18, 0, white);
      }
      s0 += len;
    }
  }
  for (const c of map.crossings) {
    if (inSection(c.p[0], c.p[1], 3) || atKozlova(c.p[0], c.p[1])) continue; // на участках единой модели переход задаётся по снимку (src/victoryMarks.ts)
    // У перекрёстка сети асфальт уже настоящий, а переход ещё по общим правилам: его куски, выпавшие за бордюр, не рисуются
    const clip = onSurface(map, c.p[0], c.p[1]) && nearJunction(c.p[0], c.p[1], 8);
    const put = (s: number, o: number, along: number, across: number) => { const x = c.p[0] + c.d[0] * s - c.d[1] * o, z = c.p[1] + c.d[1] * s + c.d[0] * o; if (!clip || onSurface(map, x, z)) mark.quad(x, z, c.d, along, across, 0, white); };
    if (c.lit) for (let o = -c.w / 2 + 0.4; o < c.w / 2 - 0.2; o += 0.8) for (const s of [-2.6, 2.6]) put(s, o, 0.2, 0.4); // со светофором — две пунктирные линии, «зебры» нет
    else for (let o = -c.w / 2 + 0.5; o < c.w / 2 - 0.2; o += 1) put(0, o, 4, 0.5);
  }
  for (const s of map.signals) { // стоп-линия: вся односторонняя проезжая часть или правая половина
    const e = approachRoad(roads, s, 3), [o0, o1] = e ? ownLanes(e.o, e.d[0] * s.d[0] + e.d[1] * s.d[1] > 0) : s.oneway ? [0.3 - s.w / 2, s.w / 2 - 0.3] : [0.2, s.w / 2 - 0.3], w = o1 - o0, o = (o0 + o1) / 2;
    if (ownStops(s.p[0] - s.d[1] * o - s.d[0] * 3, s.p[1] + s.d[0] * o - s.d[1] * 3) || atKozlova(s.p[0] - s.d[0] * 3, s.p[1] - s.d[1] * 3)) continue; // на участке сети стоп-линия задана в модели дороги по снимку
    mark.quad(s.p[0] - s.d[1] * o - s.d[0] * 3, s.p[1] + s.d[0] * o - s.d[1] * 3, s.d, 0.4, w, 0, white);
  }
  for (const p of ISLANDS) border(p, (x, z, d, len, k) => { if (k % 2 === 0) mark.quad(x, z, d, len, 0.5, 0, white); }); // белые отрезки каймы островков
  for (const { x, z, d } of axisMarks) if (!planned(x, z)) { for (const e of [-0.2, 0.2]) mark.quad(x - d[1] * e, z + d[0] * e, d, 1.05, 0.16, 0, white); registerLine('double', [x - d[0] * 0.53, z - d[1] * 0.53], [x + d[0] * 0.53, z + d[1] * 0.53], 'rules'); }
  // Бордюрный камень высотой 15 см: его нет на перекрёстках, переходах и по оси проспекта
  const kerb = new Mesher(), stone = C('#a9a7a1');
  // Край одной дороги не должен рисоваться на асфальте другой: у острых примыканий лента соседней улицы шире, чем учитывает covered
  const onOther = (own: Road, x: number, z: number) => roads.near(x, z).some((e) => e.o !== own && e.o.cls >= 1 && e.dist < e.o.width / 2 - 0.4);
  const edging = ([a, b, c, f]: [V2, V2, V2, V2]) => { kerbSegs.push([a, b, 0]); note('kerb', (c[0] + f[0]) / 2, (c[1] + f[1]) / 2); kerb.wall(a, b, 0, a, b, 0.15, stone); kerb.wall(c, f, 0, c, f, 0.15, stone); kerb.wall(a, b, 0.15, c, f, 0.15, stone); };
  for (const r of map.roads) if (r.cls >= 2) for (let i = 1; i < r.pts.length; i++) for (const e of [-1, 1]) {
    const [p, q] = [r.pts[i - 1], r.pts[i]], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, d: V2 = [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
    strip(r.pts, i, false, e * (r.width / 2 + 0.02), e * (r.width / 2 + 0.3), (k, x, z, m) => { if (!(e < 0 && twin(r, m[0], m[1], d)) && !covered(x + (x - m[0]) * 0.02, z + (z - m[1]) * 0.02, r) && !atIsland(r, x, z, m) && !onSurface(map, x, z) && !onSurface(map, m[0], m[1]) && !onOther(r, x, z)) edging(k); }); // если ось дороги на настоящем асфальте, её край задаёт контур, а не лента
  }
  // Бордюр по настоящему контуру проезжей части. Пропускается там, где контур пересекает дорогу (стык с соседним участком);
  // понижен до 3 см у переходов и в точках, где в OSM отмечен пониженный или утопленный бордюр
  // Там, где у бордюра лежит красно-белая лента, краевой линии нет: она оказывалась под лентой и торчала из-под её конца
  const ribbonPts = island.length ? RIBBONS.flatMap((l) => smooth(l)) : [], atRibbon = (x: number, z: number) => ribbonPts.some((p, i) => { const q = ribbonPts[i + 1]; if (!q || Math.hypot(q[0] - p[0], q[1] - p[1]) > 8) return Math.hypot(p[0] - x, p[1] - z) < 1.3; const dx = q[0] - p[0], dz = q[1] - p[1], t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (z - p[1]) * dz) / (dx * dx + dz * dz))); return Math.hypot(p[0] + dx * t - x, p[1] + dz * t - z) < 1.3; });
  const lowKerb = (x: number, z: number) => lowEdge(x, z) || sectionLow(x, z) || onCrossing(x, z) || map.kerbPoints.some((k) => k.kerb !== 'raised' && Math.hypot(k.p[0] - x, k.p[1] - z) < 3);
  // У перекрёстка сети открытые края заданы явно (open) или лежат на асфальте соседнего участка: правило «торца» там не нужно и на скруглении угла съедало бордюр.
  // Половины площади Победы (instead) пока по-старому: их стыки проверены с этим правилом
  const ownOpen = new Set(JUNCTIONS.filter((j) => !j.instead).map(junctionSurfaceId));
  for (const s of map.surfaces) { const ownRoad = sectionOsm(s.id); for (const ring of [s.outer, ...s.holes]) {
    const side = ring === s.outer ? 0.28 : -0.28; // наружу от асфальта: у выреза это внутрь островка
    ring.forEach((_, i) => {
      const j = (i + 1) % ring.length, l = Math.hypot(ring[j][0] - ring[i][0], ring[j][1] - ring[i][1]); if (l < 0.05) return;
      // Внешний край бордюра — по нормали своего отрезка: общий срез на острых углах контура вытягивался в клин поперёк полосы
      const nx = ((ring[j][1] - ring[i][1]) / l) * side, nz = (-(ring[j][0] - ring[i][0]) / l) * side, out = ring.map((p) => [p[0] + nx, p[1] + nz] as V2);
      // Куски вдоль отрезка: обычный бордюр — по 2 м; отбойник — по рисунку, белый 1,95 м и чёрный 1,1 м
      // Отбойник задан в модели дороги отрезками пути, а не целым контуром: проверяем каждый кусок
      const mayBar = [0, 0.5, 1].some((t) => barrierAt(ring[i][0] + (ring[j][0] - ring[i][0]) * t, ring[i][1] + (ring[j][1] - ring[i][1]) * t)), cuts: [number, number, boolean][] = [];
      const sx = (ring[j][0] - ring[i][0]) / l, sz = (ring[j][1] - ring[i][1]) / l;
      // Есть ли у точки контура край. Нет — там, где через контур уходит дорога, которая дальше идёт вне его; где отрезок лежит поперёк дороги
      // (торец контура: конец моста, стык участков); где сразу за ним асфальт другого контура или островок, нарисованный на том же асфальте
      const edge = (t: number) => {
        const mx = ring[i][0] + (ring[j][0] - ring[i][0]) * t + nx, mz = ring[i][1] + (ring[j][1] - ring[i][1]) * t + nz, ex = mx + nx * 5, ez = mz + nz * 5; // ex — точка в полутора метрах снаружи
        if (openEdge(mx, mz)) return false; // открытый край перекрёстка сети: дорога продолжается
        if (sectionEndEdge(s.id, mx, mz)) return false; // торец асфальта участка сети: дорога продолжается
        // Своя дорога участка (та, что он заменяет) торцом не считается: уступ края поперёк улицы (конец кармана стоянки, выступ тротуара) — настоящий бордюр
        // Боковая дорога открывает устье только с той стороны, куда она уходит: её лента должна быть и в 5 м снаружи от края
        // (ось улицы в OSM бывает сдвинута, и начало боковой ленты задевало противоположный бордюр — так открылся край Фрунзе у парка напротив Румянцева)
        const far = roads.near(mx + (nx / 0.28) * 5, mz + (nz / 0.28) * 5);
        if (ring === s.outer && !ownOpen.has(s.id) && roads.near(mx, mz).some((e) => !ownRoad.includes(e.o.id) && e.o.cls >= 2 && e.dist < e.o.width / 2 + 1 && Math.abs(e.d[0] * sx + e.d[1] * sz) < 0.5 && far.some((f) => f.o === e.o && f.dist < f.o.width / 2 + 1))) return false; // у выреза (островка) торцов нет: его край поперёк дороги — тоже бордюр
        if (onSurface(map, mx - nx * 0.9, mz - nz * 0.9)) return false; // сам отрезок лежит на асфальте другого контура: это шов, а не край
        // «Сразу за краем асфальт» считается только по другим контурам: за узкой перемычкой (метр между двумя карманами стоянки) лежит тот же контур, и бордюр вдоль неё пропадал
        const otherAt = (x: number, z: number) => map.surfaces.some((q) => q !== s && inRing(x, z, q.outer) && !q.holes.some((h) => inRing(x, z, h)));
        return !(roads.near(ex, ez).some((e) => e.o.cls > 0 && e.dist < e.o.width / 2 - 0.5 && !onSurface(map, e.q[0], e.q[1])) || otherAt(ex, ez) || onSurface(map, mx + (ex - mx) * 0.15, mz + (ez - mz) * 0.15) || inIsland(ex, ez));
      };
      if (mayBar) for (let a = 0, w = true; a < l; w = !w) { const b = Math.min(l, a + (w ? 2.0 : 1.03)); if (edge((a + b) / 2 / l)) cuts.push([a / l, b / l, w]); a = b; }
      else { // край проверяется через каждые 25 см: там, где один контур примыкает к другому под углом, бордюр обрывается у самого угла, а не торчит на длину куска
        const m = Math.max(1, Math.round(l / 0.25)), ok = Array.from({ length: m }, (_, k) => edge((k + 0.5) / m));
        for (let a = 0; a < m; a++) { if (!ok[a]) continue; let b = a; while (b < m && ok[b]) b++; const parts = Math.max(1, Math.ceil(((b - a) / m) * l / 2)); for (let k = 0; k < parts; k++) cuts.push([(a + ((b - a) * k) / parts) / m, (a + ((b - a) * (k + 1)) / parts) / m, true]); a = b; }
      }
      for (const [t0, t1, light] of cuts) {
        const at = (r: V2[], t: number): V2 => [r[i][0] + (r[j][0] - r[i][0]) * t, r[i][1] + (r[j][1] - r[i][1]) * t], [p, q, c, f] = [at(ring, t0), at(ring, t1), at(out, t0), at(out, t1)];
        const mx = (c[0] + f[0]) / 2, mz = (c[1] + f[1]) / 2;
        // Краевая линия на настоящем контуре идёт вдоль бордюра, в 0,2 м от него: жёлтая там, где остановка запрещена. Площадь и участки модели размечены отдельно
        const own = roads.near(mx, mz).filter((e) => e.o.cls >= 3).sort((u, v) => u.dist - v.dist)[0];
        // Какая она — говорит обследование (edgePaint): жёлтая, белая или её нет; где обследования не было — общее правило вне площади и участков модели
        // вокруг вырезов перекрёстка сети (площадки и островки трамвая) краевой линии нет
        const surveyed = atRibbon(mx, mz) || (ring !== s.outer && s.id <= -500) ? null : edgePaint(mx, mz), paint = surveyed !== undefined ? surveyed : own && !planned(mx, mz) && !onCrossing(mx, mz) ? (noStopping(own.o) && !own.o.round ? 'yellow' : 'white') : null;
        if (paint) { const sh = (v: V2, o: number): V2 => [v[0] - (nx / 0.28) * o, v[1] - (nz / 0.28) * o]; mark.flat([sh(p, 0.2), sh(q, 0.2), sh(q, 0.35), sh(p, 0.35)], [], 0, paint === 'yellow' ? C('#e8b400') : white); }
        if (mayBar && barrierAt(mx, mz)) { // отбойник по панорамам моста: бетонные блоки, грань к дороге с уклоном, верх скруглён, низ в грязи, в белых блоках сток
          const u: V2 = [nx / 0.28, nz / 0.28], len = (t1 - t0) * l, g = Math.min(0.012, len / 8) / l; // между блоками шов
          const a0 = at(ring, t0 + g), a1 = at(ring, t1 - g), sh = (v: V2, o: number): V2 => [v[0] + u[0] * o, v[1] + u[1] * o];
          const paint = light ? C('#e3e1d8') : C('#1b1b1c'), dirty = light ? C('#a9a69c') : C('#151516'), H = 0.7; // высота по расчёту из трёх панорам: 0,65–0,74 м
          // профиль от дороги к тротуару: [смещение, высота]
          const prof: [number, number][] = [[0, 0], [0.012, 0.09], [0.06, H - 0.08], [0.085, H - 0.025], [0.13, H], [0.36, H], [0.405, H - 0.025], [0.43, H - 0.08], [0.45, 0]];
          for (let k = 1; k < prof.length; k++) kerb.wall(sh(a0, prof[k - 1][0]), sh(a1, prof[k - 1][0]), prof[k - 1][1], sh(a0, prof[k][0]), sh(a1, prof[k][0]), prof[k][1], k === 1 ? dirty : paint);
          if (light && len > 1.2) { // полукруглое отверстие для воды у основания, в трети длины блока
            const c0 = (t0 * 2 + t1) / 3, hole = C('#0c0c0d'), r = 0.09;
            for (let k = -3; k < 3; k++) { const x0 = (k / 3) * r, x1 = ((k + 1) / 3) * r, h0 = Math.sqrt(Math.max(0, r * r - ((x0 + x1) / 2) ** 2)), e0 = sh(at(ring, c0 + x0 / l), -0.004), e1 = sh(at(ring, c0 + x1 / l), -0.004); kerb.wall(e0, e1, 0, e0, e1, h0, hole); }
          }
          barrierWalls.push([q, p]); kerbSegs.push([p, q, 1]); note('kerb', mx, mz); continue; // стена для машины обращена нормалью к дороге
        }
        const h = lowKerb(mx, mz) ? 0.03 : 0.15; kerbSegs.push([p, q, 1]); note('kerb', mx, mz); kerb.wall(p, q, 0, p, q, h, stone); kerb.wall(c, f, 0, c, f, h, stone); kerb.wall(p, q, h, c, f, h, stone);
      }
    });
  } }
  if (island.length) {
    const sign = Math.sign(island.reduce((s, p, i) => { const q = island[(i + 1) % island.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)); // смещение strip: внутрь островка при положительном обходе
    for (let i = 0; i < island.length; i++) { strip(island, i, true, 0, -sign * 0.28, edging); } // белой линии вдоль этого бордюра на месте нет (снимок 2025 года и панорамы)
  }
  const kerbMesh = new THREE.Mesh(kerb.geometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide })); kerbMesh.receiveShadow = true; scene.add(kerbMesh);
  // Стрелки по полосам, буквы «А», зигзаги остановок (src/roadMarks.ts) и треугольники «Уступите дорогу»
  const shape = (p: V2, d: V2, pts: V2[]) => mark.flat(pts.map(([s, c]) => [p[0] + d[0] * s - d[1] * c, p[1] + d[1] * s + d[0] * c] as V2), [], 0, white);
  drawSections(mark, white);
  surveyMarks(map, roads, mark, (x, z, r) => !covered(x, z, r) && !planned(x, z, r));
  // Красно-белые ленты у края идут вдоль бордюра. Ось из обследования только говорит, у какого куска бордюра лежит лента,
  // сама лента прижата к его грани: так она не расходится с бордюром, когда его положение уточняется
  if (island.length) {
    const strips = new Mesher(), cream = C('#f3f0ea'), W = 1;
    for (const l of RIBBONS) {
      const raw = smooth(l).flatMap((a, i, p) => { const b = p[i + 1]; if (!b) return [a]; const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.5)); return Array.from({ length: n }, (_, k) => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n] as V2); })
;
      const snapped = raw.map((p): [V2, number] => {
          let best: V2 = p, m = 2.5;
          for (const [a, b, src] of kerbSegs) {
            if (!src) continue; const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz); if (len < 0.01) continue;
            const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (len * len))), fx = a[0] + dx * t, fz = a[1] + dz * t, dist = Math.hypot(fx - p[0], fz - p[1]); if (dist >= m) continue;
            const nx = -dz / len, nz = dx / len, side = onSurface(map, fx + nx * 0.5, fz + nz * 0.5) ? 1 : -1; m = dist; best = [fx + (nx * side * W) / 2, fz + (nz * side * W) / 2];
          }
          return [best, m];
        });
      // Лента у бордюра (вся ближе 1,2 м) прижимается к нему; лента посреди асфальта — ограждение кармана — остаётся по обследованию
      const c = snapped.map((v) => v[1]).sort((u, v) => u - v)[snapped.length >> 1] < 1.2 ? snapped.map((v) => v[0]) : raw;
      const at = [0]; for (let i = 1; i < c.length; i++) at.push(at[i - 1] + Math.hypot(c[i][0] - c[i - 1][0], c[i][1] - c[i - 1][1]));
      const total = at[c.length - 1], n = Math.max(1, Math.round(total / 1.1)) * 2, point = (d: number): V2 => { let i = 1; while (i < c.length - 1 && at[i] < d) i++; const t = (d - at[i - 1]) / Math.max(1e-6, at[i] - at[i - 1]); return [c[i - 1][0] + (c[i][0] - c[i - 1][0]) * t, c[i - 1][1] + (c[i][1] - c[i - 1][1]) * t]; };
      for (let k = 0; k < n; k++) { const p = point((total * k) / n), q = point((total * (k + 1)) / n), len = Math.hypot(q[0] - p[0], q[1] - p[1]); if (len > 0.01) strips.quad((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, [(q[0] - p[0]) / len, (q[1] - p[1]) / len], len, W, 0, k % 2 ? cream : red); }
    }
    layer(strips, null, 0.85);
  }
  if (island.length) victoryMarks(mark, (x, z) => (onSurface(map, x, z) || roads.near(x, z).some((s) => s.o.cls > 0 && s.dist < s.o.width / 2)) && !inIsland(x, z), false); // краевые линии рисуются от бордюра, см. цикл бордюра контура
  // Линия «Уступите дорогу» из треугольников на каждом въезде на кольцо
  const rings = map.roads.filter((r) => r.round);
  for (const r of map.roads) {
    if (r.round || r.cls < 2 || r.pts.length < 2) continue;
    for (const [e, q] of (r.oneway ? [[r.pts[r.pts.length - 1], r.pts[r.pts.length - 2]]] : [[r.pts[r.pts.length - 1], r.pts[r.pts.length - 2]], [r.pts[0], r.pts[1]]]) as [V2, V2][]) {
      const ring = rings.find((o) => o.pts.some((p) => Math.hypot(p[0] - e[0], p[1] - e[1]) < 0.6)); if (!ring || planned(e[0], e[1])) continue;
      const l = Math.hypot(e[0] - q[0], e[1] - q[1]) || 1, d: V2 = [(e[0] - q[0]) / l, (e[1] - q[1]) / l], back = ring.width / 2 + 0.8, w = r.oneway ? r.width - 0.6 : r.width / 2 - 0.3, c = r.oneway ? 0 : r.width / 4;
      for (let o = -w / 2 + 0.3; o < w / 2; o += 0.75) shape([e[0] - d[0] * back - d[1] * (c + o), e[1] - d[1] * back + d[0] * (c + o)], d, [[-0.35, -0.25], [-0.35, 0.25], [0.35, 0]]);
      // Большой контурный треугольник «Уступите дорогу» в каждой полосе, вершиной к подъезжающему водителю
      const n = !r.name ? 0 : r.oneway ? r.lanes : Math.max(1, Math.floor(r.lanes / 2)); // у съезда с улицы Захарова (без названия) на снимке их нет
      for (let k = 0; k < n; k++) {
        const side = c - w / 2 + (w / n) * (k + 0.5); let far = back + 2.5;
        while (far < back + 12 && [[0, -0.9], [0, 0.9], [3.4, 0]].some(([s, t]) => inIsland(e[0] - d[0] * (far + s) - d[1] * (side + t), e[1] - d[1] * (far + s) + d[0] * (side + t)))) far += 0.5; // не на островке
        if (far >= back + 12) continue; // вся полоса под островком: ждёт точного края проезжей части
        const P = (s: number, t: number): V2 => [e[0] - d[0] * (far + s) - d[1] * (side + t), e[1] - d[1] * (far + s) + d[0] * (side + t)];
        mark.flat([P(0, -0.65), P(0, 0.65), P(3.4, 0)], [[P(0.3, -0.36), P(0.3, 0.36), P(2.4, 0)]], 0, white);
      }
    }
  }
  for (const g of map.giveWay) { if (inSection(g.p[0], g.p[1], 1) || atKozlova(g.p[0], g.p[1])) continue; const w = g.oneway ? g.w - 0.6 : g.w / 2 - 0.3, c = g.oneway ? 0 : g.w / 4; for (let o = -w / 2 + 0.3; o < w / 2; o += 0.75) shape([g.p[0] - g.d[1] * (c + o), g.p[1] + g.d[0] * (c + o)], g.d, [[-0.35, -0.25], [-0.35, 0.25], [0.35, 0]]); }
  // Проверка: вся разметка должна лежать на асфальте. Куски вне его (на тротуаре, под бордюром) попадают в отчёт npm run check:road.
  // Считается только по просьбе (?audit в адресе, его ставит сама проверка): у игрока она отнимала около восьми секунд загрузки и гоняла через память 4 ГБ мусора.
  if (AUDIT) {
  const ringGap = (x: number, z: number) => { let m = Infinity; for (const s of map.surfaces) for (const ring of [s.outer, ...s.holes]) ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length], l2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 || 1, t = Math.max(0, Math.min(1, ((x - a[0]) * (b[0] - a[0]) + (z - a[1]) * (b[1] - a[1])) / l2)); m = Math.min(m, Math.hypot(x - a[0] - (b[0] - a[0]) * t, z - a[1] - (b[1] - a[1]) * t)); }); return m; };
  for (let i = 0; i < mark.pos.length; i += 9) {
    const x = (mark.pos[i] + mark.pos[i + 3] + mark.pos[i + 6]) / 3, z = (mark.pos[i + 2] + mark.pos[i + 5] + mark.pos[i + 8]) / 3; if (onSurface(map, x, z) || x < map.bounds[0] || x > map.bounds[2] || z < map.bounds[1] || z > map.bounds[3]) continue; // за границей игрового квадрата не проверяем
    const out = Math.min(ringGap(x, z), ...roads.near(x, z).filter((s) => !onSurface(map, s.q[0], s.q[1])).map((s) => s.dist - s.o.width / 2));
    if (out > 0.25 && !markOff.some((o) => Math.hypot(o.x - x, o.z - z) < 2)) markOff.push({ kind: 'mark', x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10, depth: Math.round(Math.min(out, 9) * 10) / 10 });
  }
  // Жёлтая линия идёт вдоль бордюра (1.4, 1.10) или это зигзаг остановки рядом с ним: жёлтое дальше 4 м от любого бордюра — ошибка
  const kg = new SegGrid<null>(10); for (const [a, b] of kerbSegs) kg.add(a, b, null, 5);
  for (let i = 0; i < mark.pos.length; i += 9) {
    if (!(mark.col[i + 2] < 0.1 && mark.col[i] > 0.4)) continue;
    const x = (mark.pos[i] + mark.pos[i + 3] + mark.pos[i + 6]) / 3, z = (mark.pos[i + 2] + mark.pos[i + 5] + mark.pos[i + 8]) / 3; if (x < map.bounds[0] || x > map.bounds[2] || z < map.bounds[1] || z > map.bounds[3]) continue;
    // Широкая жёлтая полоса (шире 0,3 м) — это полоса бело-жёлтой «зебры» или неровности, а не линия вдоль бордюра: её место посреди дороги законно
    const ex = [[0, 3], [3, 6], [6, 0]].map(([a, b]) => Math.hypot(mark.pos[i + a] - mark.pos[i + b], mark.pos[i + a + 2] - mark.pos[i + b + 2])), area = Math.abs((mark.pos[i + 3] - mark.pos[i]) * (mark.pos[i + 8] - mark.pos[i + 2]) - (mark.pos[i + 6] - mark.pos[i]) * (mark.pos[i + 5] - mark.pos[i + 2])) / 2;
    if ((2 * area) / Math.max(...ex) > 0.3) continue;
    if (!kg.near(x, z).some((s) => s.dist < 4) && !onCrossing(x, z) && !inSection(x, z) && !inJunction(x, z) && !markOff.some((o) => o.kind === 'yellow' && Math.hypot(o.x - x, o.z - z) < 3)) markOff.push({ kind: 'yellow', x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10, depth: 0 });
  }
  }
  layer(mark, null, 0.55);
}

/** Решётчатая телебашня: четыре сходящиеся стойки, пояса и раскосы. */
function buildMast(b: Building, m: Mesher, walls: SegGrid<Building>) {
  const n = b.outer.length, cx = b.outer.reduce((s, p) => s + p[0] / n, 0), cz = b.outer.reduce((s, p) => s + p[1] / n, 0);
  const R = Math.min(14, Math.max(...b.outer.map((p) => Math.hypot(p[0] - cx, p[1] - cz)))), N = 22, col = C('#e4e4e0');
  const at = (k: number, c: number): [V2, number] => { const t = k / N, r = R * (1 - t) ** 1.6 + 0.5, a = (c * Math.PI) / 2 + Math.PI / 4; return [[cx + Math.cos(a) * r, cz + Math.sin(a) * r], b.h * t]; };
  const bar = ([p, y0]: [V2, number], [q, y1]: [V2, number], w: number) => { // две скрещённые пластины, видимые с обеих сторон
    for (const [ox, oz] of [[w, 0], [0, w]]) {
      const l = (v: V2, s: number): V2 => [v[0] + ox * s, v[1] + oz * s];
      if (Math.abs(y1 - y0) < 0.1) { m.wall(p, q, y0, p, q, y0 + w * 2, col); m.wall(q, p, y0, q, p, y0 + w * 2, col); return; }
      m.wall(l(p, -1), l(p, 1), y0, l(q, -1), l(q, 1), y1, col); m.wall(l(p, 1), l(p, -1), y0, l(q, 1), l(q, -1), y1, col);
    }
  };
  for (let k = 0; k < N; k++) for (let c = 0; c < 4; c++) { bar(at(k, c), at(k + 1, c), 0.3); bar(at(k + 1, c), at(k + 1, c + 1), 0.14); bar(at(k, c), at(k + 1, c + 1), 0.13); bar(at(k, c + 1), at(k + 1, c), 0.13); }
  b.outer.forEach((p, i) => walls.add(p, b.outer[(i + 1) % n], b, 3));
}

/** Дома простыми коробками (уровни окружения 2 и 3): стены и плоская крыша по контуру, без окон и деталей. Дают ориентиры и закрывают обзор на перекрёстках, как в жизни. */
function buildBoxes(map: CityMap, scene: THREE.Scene, walls: SegGrid<Building>) {
  const m = new Mesher(), levels = buildingLevels(map, new Map()), lift = lifter([m]), roof = C('#8a8782'), grey = C('#c9c4b8');
  for (const b of map.buildings) {
    if (!ROADS_ONLY && parkParts(b.id)) continue; // вход в парк на уровне 3 строит свой модуль
    const level = levels.get(b)!, rings = [b.outer, ...b.holes], body = color(b.color, WARM[Math.floor(hash(b.id % 99991) * WARM.length)]).clone().lerp(grey, 0.35); lift(level);
    const low = b.min < 0.5 ? Math.min(...b.outer.map((p) => groundAt(p[0], p[1]))) - level - 0.6 : b.min; // у дома на склоне стены идут до земли
    for (const r of rings) r.forEach((p, i) => { const q = r[(i + 1) % r.length]; m.wall(p, q, low, p, q, b.h, body); });
    m.flat(b.outer, b.holes, b.h, roof); if (b.min > 0.5) m.flat(b.outer, b.holes, b.min, body, false);
    if (b.min < 2.5 && b.kind !== 'roof' && b.h - b.min > 0.6) for (const r of rings) r.forEach((p, i) => walls.add(p, r[(i + 1) % r.length], b, 3));
  }
  lift(0);
  const mesh = new THREE.Mesh(m.geometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 })); mesh.castShadow = mesh.receiveShadow = true; mesh.userData.level = true; scene.add(mesh);
}

// ---------- Здания ----------
function buildBuildings(map: CityMap, scene: THREE.Scene, walls: SegGrid<Building>) {
  const classic = new Mesher(), modern = new Mesher(), shop = new Mesher(), plain = new Mesher();
  const facades = (): FacadeMeshers => ({ wall: new Mesher(), rust: new Mesher(), glass: new Mesher(), lit: new Mesher() });
  const fm = facades(), fmFar = facades(); // подробные фасады и они же издалека: подмена по расстоянию в tiles.ts (userData.lod)
  // Подробные фасады — вдоль проспекта Независимости от Свислочи до площади Победы
  const axis = map.roads.filter((r) => /Независимости|Незалежнасці|Победы|Перамогі/.test(r.name));
  const nearAxis = ([x, z]: V2) => x > 150 && axis.some((r) => r.pts.some((a, i) => {
    if (!i) return false; const b = r.pts[i - 1], l2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 || 1, t = Math.max(0, Math.min(1, ((x - a[0]) * (b[0] - a[0]) + (z - a[1]) * (b[1] - a[1])) / l2));
    return Math.hypot(x - a[0] - (b[0] - a[0]) * t, z - a[1] - (b[1] - a[1]) * t) < 80;
  }));
  const fronts = new Map(map.buildings.flatMap((b) => { const p = passports.get(b.id); return p ? [[b.id, passportFront(b.outer, p)] as [number, V2[]]] : []; }));
  const levels = buildingLevels(map, fronts), lift = lifter([classic, modern, shop, plain, ...Object.values(fm), ...Object.values(fmFar), ...passportMeshers]), stone = C('#8d877e');
  for (const b of map.buildings) {
    if (covered.has(b.id) || parkParts(b.id)) continue; const level = levels.get(b)!; lift(level);
    if (b.min < 0.5 && b.kind !== 'roof' && !passports.has(b.id)) for (const r of [b.outer, ...b.holes]) r.forEach((p, i) => { // цоколь вниз по склону
      const q = r[(i + 1) % r.length], low = Math.min(groundAt(p[0], p[1]), groundAt(q[0], q[1])) - level - 0.6; plain.wall(p, q, low, p, q, 0, stone);
    });
    if (b.kind === 'tower' && b.h > 60) { buildMast(b, plain, walls); continue; }
    const rings = [b.outer, ...b.holes], seed = hash(b.id % 99991);
    const perim = b.outer.reduce((s, p, i) => { const q = b.outer[(i + 1) % b.outer.length]; return s + Math.hypot(q[0] - p[0], q[1] - p[1]); }, 0);
    const isRoof = b.kind === 'roof' && !b.part, pitched = b.roof && !['flat', 'skillion', 'dome'].includes(b.roof);
    const glassy = !b.color && !pitched && (['office', 'commercial', 'retail', 'hotel', 'construction'].includes(b.kind) || (b.h > 32 && !b.part));
    const body = color(b.color, glassy ? COOL[Math.floor(seed * COOL.length)] : WARM[Math.floor(seed * WARM.length)]);
    const roofCol = color(b.roofColor, b.roof === 'dome' ? C('#a9b0b3') : pitched ? ROOFS[Math.floor(seed * ROOFS.length)] : C('#7d7c79'));
    const total = b.h - b.min;
    if (b.min < 2.5 && !isRoof && total > 0.6) for (const r of rings) r.forEach((p, i) => walls.add(p, r[(i + 1) % r.length], b, 3));

    const passport = passports.get(b.id); if (passport) {
      const ground = (x: number, z: number) => groundAt(x, z) - level; buildPassport(b.outer, passport, seed * 1000, ground);
      for (const ring of passportColonnades(passport)) ring.forEach((p, i) => walls.add(p, ring[(i + 1) % ring.length], b, 3));
      passportOutline(b.outer, passport, ground).forEach((p, i, r) => walls.add(p, r[(i + 1) % r.length], b, 3)); continue;
    }

    // Форма крыши
    let roofH = 0, inset = 0;
    if (b.roof === 'dome' || b.roof === 'pyramidal' || b.roof === 'onion') roofH = Math.min(total * 0.6, b.roof === 'dome' ? perim / 8 : perim / 7);
    else if (pitched) for (const d of b.holes.length ? [4, 3, 2, 1] : [8, 6.5, 5, 4, 3, 2, 1]) if (rings.every((r) => sameShape(r, offsetRing(r, -d)))) { inset = d; roofH = Math.min(d * 0.55, total * 0.45); break; }
    const y0 = isRoof ? Math.max(b.min, b.h - roofH - 0.6) : b.min, y1 = b.h - roofH;
    const windows = !isRoof && y1 - y0 > 2.6 && perim > 22, target = !windows ? plain : glassy ? modern : classic;
    const ground = windows && !glassy && b.min === 0 && y1 > 8 ? 4.2 : 0, floors = Math.max(1, Math.round((y1 - y0 - ground) / 3.4));
    const fine = windows && !glassy && !b.part && b.min === 0 && y1 > 9 && b.outer.some(nearAxis);
    if (fine) { if (!FAR_ONLY) buildFacade(fm, rings, y1, body, seed); lite.on = true; buildFacade(fmFar, rings, y1, body, seed); lite.on = false; } else {
    for (const r of rings) r.forEach((p, i) => {
      const q = r[(i + 1) % r.length], len = Math.hypot(q[0] - p[0], q[1] - p[1]), bays = len < 1.8 ? 0.05 : Math.max(1, Math.round(len / 3.3));
      if (ground) shop.wall(p, q, 0, p, q, ground, body, [0, bays / 4], [0, 1]);
      target.wall(p, q, y0 + ground, p, q, y1, body, [0, bays / 4], [0, floors / 4]);
    });
    // Карнизы
    if (windows && !glassy && !b.part) for (const [y, h, d] of ground ? [[y1 - 0.6, 0.6, 0.45], [ground - 0.15, 0.3, 0.18]] : [[y1 - 0.45, 0.45, 0.35]]) for (const r of rings) {
      const o = offsetRing(r, d), c = C('#f1ebdf');
      o.forEach((p, i) => { const j = (i + 1) % o.length; plain.wall(p, o[j], y, p, o[j], y + h, c); plain.wall(p, o[j], y + h, r[i], r[j], y + h + 0.02, c); plain.wall(r[i], r[j], y - 0.02, p, o[j], y, c); });
    }
    }
    if (inset) {
      const top = rings.map((r) => offsetRing(r, -inset));
      rings.forEach((r, k) => r.forEach((p, i) => plain.wall(p, r[(i + 1) % r.length], y1, top[k][i], top[k][(i + 1) % r.length], b.h, roofCol)));
      plain.flat(top[0], top.slice(1), b.h, roofCol);
    } else if (roofH) {
      const c = b.outer.reduce((s, p) => [s[0] + p[0] / b.outer.length, s[1] + p[1] / b.outer.length] as V2, [0, 0] as V2), n = b.roof === 'dome' ? 7 : 1;
      const lvl = (k: number): [V2[], number] => { const a = (k / n) * (Math.PI / 2), s = n === 1 ? 1 - k * 0.999 : Math.max(0.001, Math.cos(a)); return [b.outer.map((p) => [c[0] + (p[0] - c[0]) * s, c[1] + (p[1] - c[1]) * s]), y1 + roofH * (n === 1 ? k : Math.sin(a))]; };
      for (let k = 0; k < n; k++) { const [r0, h0] = lvl(k), [r1, h1] = lvl(k + 1); r0.forEach((p, i) => plain.wall(p, r0[(i + 1) % r0.length], h0, r1[i], r1[(i + 1) % r1.length], h1, roofCol)); }
    } else {
      plain.flat(b.outer, b.holes, y1, roofCol);
      if (windows && !b.part) for (const r of rings) { const o = offsetRing(r, -0.3); r.forEach((p, i) => { const j = (i + 1) % r.length; plain.wall(p, r[j], y1, p, r[j], y1 + 0.7, body); plain.wall(o[j], o[i], y1, o[j], o[i], y1 + 0.7, body); plain.wall(p, r[j], y1 + 0.7, o[i], o[j], y1 + 0.71, body); }); }
    }
    if (y0 > 0.5) plain.flat(b.outer, b.holes, y0, body, false);
  }
  lift(0); const pp = passportNear;
  buildPlates(map, scene, [modern, plain, fm.wall, fm.rust, pp.wall, pp.granite, pp.roof], [fm.glass, fm.lit, pp.glass, pp.lit, pp.sign], [classic], [shop]);
  nightHooks.push(finishPassports(scene));
  const add = (m: Mesher, map: THREE.Texture | null, roughness = 0.88) => {
    const mesh = new THREE.Mesh(m.geometry(), new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness }));
    mesh.castShadow = mesh.receiveShadow = true; mesh.userData.level = true; scene.add(mesh);
  };
  add(classic, tex.classic()); add(modern, tex.modern(), 0.4); add(shop, tex.shops()); add(plain, null);
  const solid = (k: keyof FacadeMeshers, mat: THREE.MeshStandardMaterial) => ([['near', fm], ['far', fmFar]] as const).map(([lod, from]) => { const mesh = new THREE.Mesh(from[k].geometry(), mat); mesh.castShadow = mesh.receiveShadow = true; Object.assign(mesh.userData, { level: true, lod }); scene.add(mesh); return mesh; });
  for (const m of solid('wall', flood(new THREE.MeshStandardMaterial({ vertexColors: true, color: new THREE.Color(1.3, 1.36, 1.48), ...tex.pbr('plaster', 1) }), { name: 'facade', power: 0.35, reach: 10 }))) rooted(m.geometry);
  solid('rust', new THREE.MeshStandardMaterial({ vertexColors: true, map: tex.rust(), roughness: 0.9 }));
  const win = tex.windowMaps();
  solid('glass', new THREE.MeshStandardMaterial({ map: win.map, roughnessMap: win.roughnessMap, envMapIntensity: 1.6 }));
  const lit = new THREE.MeshStandardMaterial({ map: win.map, roughnessMap: win.roughnessMap, envMapIntensity: 1.6, emissive: 0xffc67a, emissiveMap: win.emissiveMap, emissiveIntensity: 0 }); solid('lit', lit);
  nightHooks.push((k) => { lit.emissiveIntensity = k * 1.6; });
  if (import.meta.env.DEV) console.info('Подробные фасады, треугольников:', [fm, fmFar, passportNear, passportFar].map((q) => Object.values(q).reduce((s, m) => s + m.tris, 0)), '(проспект: вблизи, вдали; по фотографиям: вблизи, вдали)');
}

// ---------- Деревья, фонари, знаки ----------
/**
 * Проспект Независимости — маршрут, который доводится до «только снятое с натуры» (решение владельца 31.12.2026).
 * На нём выключены скамейки с урнами «каждые 36 метров»: их место придумано правилом. Саженцы проспекта — таблица AVENUE_BEDS
 * в src/street.ts, каждый снят с натуры. Настоящие скамейки возвращать так же, поштучно по снимку или панораме.
 */
const AVENUE_BY_RULE = false, AVENUE = /Независимости|Незалежнасці/;
// Павильоны остановок проспекта: участок сети, метр пути, сторона, от бордюра до середины павильона, м. Снимки Esri трёх лет и панорамы 2026 года
// (сверка 31.12.2026 и «Здания»). У Октябрьской площади слева павильона нет — только знак.
const SHELTERS: [id: string, s: number, side: 'left' | 'right', off: number][] = [
  ['prospekt-engelsa-kupaly', 177.5, 'right', 3.3],
  ['prospekt-kupaly-cirk', 48, 'right', 3.6], ['prospekt-kupaly-cirk', 50, 'left', 3.9],
  ['prospekt-cirk-pobedy', 235.5, 'right', 1.95], // по снимку 12,7–15,5 м от осевой; уверенность низкая
  ['prospekt-cirk-pobedy', 206.5, 'left', 5.2], // «Плошча Перамогі»: есть на панораме 2026 года, место — тёмный прямоугольник на трёх снимках
  ['prospekt-kozlova-sv', 57.5, 'right', 3.25], // «Козлова»: есть на панораме 2026 года; место по снимку 2018 года, вдоль ± 5 м, отступ не измерен
];
function buildProps(map: CityMap, scene: THREE.Scene, roads: SegGrid<Road>, walls: SegGrid<Building>) {
  const island = victoryIsland(map);
  const onRoad = (x: number, z: number, pad: number) => roads.near(x, z).some((s) => s.dist < s.o.width / 2 + pad) || onSurface(map, x, z) || (!ROADS_ONLY && (inMetro(x, z, pad) || inExit(x, z, pad)));
  const boxes = map.buildings.map((b) => { const xs = b.outer.map((p) => p[0]), zs = b.outer.map((p) => p[1]); return { b, x0: Math.min(...xs) - 2, x1: Math.max(...xs) + 2, z0: Math.min(...zs) - 2, z1: Math.max(...zs) + 2 }; });
  const water = map.areas.filter((a) => a.kind === 'water');
  /** Предмет, попавший на настоящий асфальт, отодвигается вдоль n за бордюр: контур местами шире ленты дороги. */
  const offKerb = (x: number, z: number, n: V2, gap: number): V2 => { let k = 0; while (k < 18 && onSurface(map, x + n[0] * k, z + n[1] * k)) k += 0.5; if (k) k += gap; return [x + n[0] * k, z + n[1] * k]; };
  const blocked = (x: number, z: number) => onRoad(x, z, 1.5) || inRing(x, z, island) || onPromenade(x, z) || water.some((a) => inRing(x, z, a.outer)) || boxes.some((q) => x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1);
  const spots: V2[] = map.trees.filter((t) => !onRoad(t[0], t[1], 0.3) && !inRing(t[0], t[1], island));
  const plants: Plant[] = map.buildings.flatMap((b) => { const p = passports.get(b.id); return p ? passportPlants(b.outer, p) : []; });
  // Деревья в парках: в OSM отмечен только контур зелени, поэтому расставляем их случайно, но всегда одинаково
  const scatter = (a: Area, step: number) => {
    const xs = a.outer.map((p) => p[0]), zs = a.outer.map((p) => p[1]);
    for (let x = Math.max(Math.min(...xs), map.bounds[0] - 150); x < Math.min(Math.max(...xs), map.bounds[2] + 150); x += step) for (let z = Math.max(Math.min(...zs), map.bounds[1] - 150); z < Math.min(Math.max(...zs), map.bounds[3] + 150); z += step) {
      const px = x + hash(x * 3.1 + z) * step, pz = z + hash(z * 5.7 + x) * step;
      if (inRing(px, pz, a.outer) && !a.holes.some((h) => inRing(px, pz, h)) && !blocked(px, pz)) spots.push([px, pz]);
    }
  };
  const mapped = spots.length;
  if (ROADS_ONLY) spots.length = 0; else for (const a of map.areas) if (a.kind === 'wood') scatter(a, 8); else if (a.kind === 'park') scatter(a, 14);
  // Дерево, расставленное по правилу, не стоит на плитке тротуара, снятой по снимку: контур парка в карте бывает шире настоящего газона (угол у Янки Купалы, берег у моста).
  // Деревья, отмеченные в самой карте, остаются: это настоящие деревья в лунках
  { const rings = walkAreas().map((w) => w.ring); for (let i = spots.length - 1; i >= mapped; i--) if ([[0, 0], [1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]].some(([dx, dz]) => rings.some((r) => inRing(spots[i][0] + dx, spots[i][1] + dz, r)))) spots.splice(i, 1); } // и не ближе 1,5 м к её краю
  // Порода и размер дерева — по месту: вода, улица, стены рядом
  const near = (rings: V2[][], pad: number) => { const g = new SegGrid<null>(); for (const k of rings) k.forEach((p, i) => g.add(p, k[(i + 1) % k.length], null, pad)); return (x: number, z: number) => g.near(x, z).reduce((d, s) => Math.min(d, s.dist), 99); };
  const wallAt = near(map.buildings.filter((b) => b.min < 9).map((b) => b.outer), 7), shoreAt = near(water.map((a) => a.outer), 14);
  const trees = spots.map((p) => {
    const road = roads.near(p[0], p[1]).filter((s) => s.o.cls >= 2 && s.dist < s.o.width / 2 + 9).sort((a, b) => a.dist - b.dist)[0];
    return chooseTree(p, { water: shoreAt(p[0], p[1]), street: road?.o.name, room: wallAt(p[0], p[1]), signal: map.signals.reduce((d, s) => Math.min(d, Math.hypot(s.p[0] - p[0], s.p[1] - p[1])), 99) });
  });
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);

  // Фонари вдоль главных улиц
  // У площади Победы они стоят по спутниковому снимку, дальше — по правилу
  const square = island.length ? squareLamps((x, z) => onSurface(map, x, z)).filter((l) => ROADS_ONLY || !inMetro(l.p[0], l.p[1], 0.3)) : [];
  const fixedLamps = island.length ? [...avenueLamps(), ...cornerLamps()] : [];
  const lamps: { p: V2; a: number; y?: number; old?: boolean }[] = [...square.map(({ p, a }) => ({ p, a })), ...BRIDGE_LAMPS, ...fixedLamps, ...tramLamps((x, z) => onSurface(map, x, z) || roads.near(x, z).some((s) => s.dist < s.o.width / 2 + 0.4 && !onSurface(map, s.q[0], s.q[1]))), ...map.lamps.filter((p) => !tramStreet(p[0], p[1]) && !onRoad(p[0], p[1], 0) && !fixedLamps.some((l) => Math.hypot(l.p[0] - p[0], l.p[1] - p[1]) < 6)).map((p) => { const s = roads.near(p[0], p[1]).filter((e) => e.o.cls >= 2).sort((a, b) => a.dist - b.dist)[0]; return { p, a: s ? Math.atan2(s.q[0] - p[0], s.q[1] - p[1]) - Math.PI / 2 : 0 }; })];
  for (const r of map.roads) {
    if (r.cls < 4 || (!AVENUE_BY_RULE && AVENUE.test(r.name ?? ''))) continue; let next = 12; // на проспекте фонари только измеренные (списки в src/realSigns.ts, мост, площадь)
    for (let i = 1, s = 0; i < r.pts.length; i++) {
      const [a, b] = [r.pts[i - 1], r.pts[i]], len = Math.hypot(b[0] - a[0], b[1] - a[1]), d = [(b[0] - a[0]) / len, (b[1] - a[1]) / len], o = r.width / 2 + 1.1;
      for (; next < s + len; next += 26) { const t = next - s, p = offKerb(a[0] + d[0] * t - d[1] * o, a[1] + d[1] * t + d[0] * o, [-d[1], d[0]], 0.8); if (!(island.length && surveyed(p[0], p[1])) && !onAvenueBridge(p[0], p[1], 6) && !tramStreet(p[0], p[1]) && !onRoad(p[0], p[1], 0.5) && !lamps.some((l) => Math.hypot(l.p[0] - p[0], l.p[1] - p[1]) < 18)) lamps.push({ p, a: Math.atan2(d[1], -d[0]) - Math.PI / 2 }); } // кронштейн — к дороге
      s += len;
    }
  }
  // На проспекте — старые фонари с четырьмя рожками, на остальных улицах — обычные
  const one = new THREE.Vector3(1, 1, 1), kindsOf = lampKinds(), old = (p: V2) => square.some((l) => l.p === p) || /Независимости|Незалежнасці/.test(roads.near(p[0], p[1]).filter((e) => e.o.cls >= 2).sort((a, b) => a.dist - b.dist)[0]?.o.name ?? '');
  const lampSets = [{ g: kindsOf.old, list: lamps.filter((l) => l.old ?? old(l.p)) }, { g: kindsOf.new, list: lamps.filter((l) => !(l.old ?? old(l.p))) }].filter((e) => e.list.length);
  const placeLamps = (g: THREE.BufferGeometry, mat: THREE.Material, list: typeof lamps) => { const o = new THREE.InstancedMesh(g, mat, list.length); list.forEach((l, i) => o.setMatrixAt(i, m.compose(new THREE.Vector3(l.p[0], l.y ?? 0, l.p[1]), q.setFromAxisAngle(up, l.a + Math.PI / 2), one))); scene.add(o); return o; };
  // Простая модель — вдали; у старых фонарей между ней и подробной есть средняя
  const swapLamps = (o: THREE.InstancedMesh, g: LampKind, k: 'post' | 'bulb') => detailNear(o, g.near[k], g.mid ? (SHORT ? 4 : 8) : SHORT ? 10 : 26, g.mid && { geo: g.mid[k], n: SHORT ? 12 : 26 });
  for (const e of lampSets) { const o = placeLamps(e.g.post, lampPaint(e.g === kindsOf.old), e.list); o.castShadow = true; tickHooks.push(swapLamps(o, e.g, 'post')); }
  // Украшения на опорах площади и вазоны с цветами вдоль бордюров
  if (!ROADS_ONLY && island.length) {
    const deck = (k: 'star' | 'talk' | 'wire') => square.filter((l) => l[k]).map((l) => m.compose(new THREE.Vector3(l.p[0], 0, l.p[1]), q.setFromAxisAngle(up, l.a), one).clone()), vases = squareVases((x, z) => onSurface(map, x, z)).filter((p) => !inMetro(p[0], p[1], 0.8) && !square.some((l) => Math.hypot(l.p[0] - p[0], l.p[1] - p[1]) < 1.8));
    placeModel(scene, 'RingStar', deck('star')); placeModel(scene, 'Speakers', deck('talk')); placeModel(scene, 'Garland', deck('wire')); placeModel(scene, 'Vase', vases.map((p) => m.makeRotationY(hash(p[0] * 7) * 6.28).setPosition(p[0], 0, p[1]).clone())); for (const p of vases) note('vase', p[0], p[1]);
  }
  if (!ROADS_ONLY) { buildKerbBeds(scene); const zero = buildZeroKm(scene); zero.forEach((p, i) => walls.add(p, zero[(i + 1) % 4], { id: 0, kind: 'monument', h: 1, min: 0, outer: zero, holes: [] }, 2)); }
  for (const l of lamps) note('lamp', l.p[0], l.p[1]);
  if (!ROADS_ONLY) plants.push(...(island.length ? [...victoryPlants(), ...streetSaplings((x, z) => onSurface(map, x, z)), ...gardenPlants((x, z) => !onRoad(x, z, 0.9) && !map.buildings.some((b) => inRing(x, z, b.outer)), wallAt)] : []), ...promenadePlants(), ...avenuePlants()); if (!ROADS_ONLY) plantBeds(scene, plants); lampPosts.push(...lamps.map((l) => ({ p: l.p, h: 7 }))); if (!ROADS_ONLY) tickHooks.push(plantForest(scene, [...trees, ...plants.filter((t) => !t.bare).map(treeOf)], walls));
  if (!ROADS_ONLY) { const bare = plants.filter((t) => t.bare); bareTrees(scene, bare); for (const { p } of bare) { walls.add([p[0] - 0.06, p[1]], [p[0] + 0.06, p[1]], { id: 0, kind: 'tree', h: 5, min: 0, outer: [p], holes: [] }, 2); } } // саженцы проспекта
  // Плафоны и пятна света под фонарями: включаются в сумерках. Пятно умножает цвет земли, а не прибавляется к нему: видно, где трава, а где асфальт; проёмы лестниц (трафарет 1) не закрывает
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xe4e4dc }), glowMat = new THREE.MeshBasicMaterial({ map: tex.glow(), transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, premultipliedAlpha: true, opacity: 0, stencilWrite: true, stencilFunc: THREE.NotEqualStencilFunc, stencilRef: 1 });
  for (const e of lampSets) { tickHooks.push(swapLamps(placeLamps(e.g.bulb, bulbMat, e.list), e.g, 'bulb')); }
  const flat = lamps.filter((l) => !byRiver(l.p)), shore = lightPools(lamps.filter((l) => byRiver(l.p)).map((l) => ({ p: l.p, a: l.a + Math.PI / 2 })), 30, 2.2, glowMat, overWater(map)); shore.visible = false; scene.add(shore);
  const pools = new THREE.InstancedMesh(new THREE.PlaneGeometry(30, 30).rotateX(-Math.PI / 2).translate(0, 0.04, 2.2), glowMat, flat.length);
  flat.forEach((l, i) => pools.setMatrixAt(i, m.compose(new THREE.Vector3(l.p[0], 0, l.p[1]), q.setFromAxisAngle(up, l.a + Math.PI / 2), one)));
  pools.visible = false; pools.userData.tilt = true; scene.add(pools); let night = 0;
  // При «низкой» графике кадр идёт сразу на экран, запаса яркости для умножения там нет: свет прибавляется, как раньше, только слабее
  for (const o of [pools, shore]) o.onBeforeRender = (r) => { const direct = !r.getRenderTarget(); glowMat.blendSrc = direct ? THREE.OneFactor : THREE.DstColorFactor; glowMat.opacity = direct ? night * 0.3 : night; glowMat.color.setScalar(direct ? 1 : night * 20); };
  nightHooks.push((k) => { bulbMat.color.set(0xe4e4dc).lerp(C(0xffe2b0), Math.min(1, k * 2)).multiplyScalar(k < 0.1 ? 2.4 : 1 + k * 2); bulbMat.toneMapped = k < 0.1; bulbMat.needsUpdate = true; night = k; shore.visible = pools.visible = k > 0.02; });

  // Скамейки и урны вдоль тротуаров проспекта
  const kit = new StreetKit();
  for (const r of map.roads) {
    if (r.cls < 4 || !r.name || r.round || (!AVENUE_BY_RULE && AVENUE.test(r.name))) continue; let s0 = 0;
    for (let i = 1; i < r.pts.length; i++) {
      const [a, b] = [r.pts[i - 1], r.pts[i]], len = Math.hypot(b[0] - a[0], b[1] - a[1]), d: V2 = [(b[0] - a[0]) / len, (b[1] - a[1]) / len], off = r.width / 2 + 4.6;
      for (let s = 36 - (s0 % 36); s < len; s += 36) {
        const [x, z] = offKerb(a[0] + d[0] * s - d[1] * off, a[1] + d[1] * s + d[0] * off, [-d[1], d[0]], 4.2);
        if (onRoad(x, z, 2) || water.some((w) => inRing(x, z, w.outer)) || boxes.some((k) => x > k.x0 && x < k.x1 && z > k.z0 && z < k.z1)) continue;
        if (island.length && surveyed(x, z)) continue; // на площади Победы скамеек у проезжей части нет (панорамы 2026 года)
        m.compose(new THREE.Vector3(x, 0, z), q.setFromAxisAngle(up, Math.atan2(d[1], -d[0]) + Math.PI), new THREE.Vector3(1, 1, 1));
        // Скамейка (1,9 × 0,7 м) и урна рядом с ней целиком не ближе 0,6 м к асфальту
        if ([-1.6, -0.5, 0.5, 1.4, 2.4].some((u) => [-1, 0, 1].some((w) => { const e = new THREE.Vector3(u, 0, w).applyMatrix4(m); return onSurface(map, e.x, e.z); }))) continue;
        if (ROADS_ONLY) continue; note('bench', x, z);
        kit.bench(m); kit.bin(m.clone().multiply(new THREE.Matrix4().makeTranslation(1.5, 0, 0.05)));
      }
      s0 += len;
    }
  }
  // ---------- Дорожные знаки: щитки одного вида собраны в одну сетку ----------
  const kinds = new Map<string, { t: THREE.Texture; m: Mesher; back: Mesher }>(), white = C('#ffffff');
  const poles: { x: number; z: number; n: number; d: V2; top: number }[] = [], placed: { k: string; x: number; z: number }[] = [];
  // Знаки по правилам берут те же готовые рисунки, что и знаки по панорамам (src/signArt.ts): иначе рядом стоят знаки двух стилей.
  // «Остановка автобуса» остаётся своей: готовый рисунок вытянут по высоте, а щиток здесь квадратный.
  const ART: Record<string, string> = { cross: 'cross', give: 'give', main: 'main', stop: 'halt', ahead: 'ahead', noLeft: 'noLeft', noRight: 'noRight', lim40: 'v40', lim50: 'v50', oneway: 'oneWay', noentry: 'noEntry', round: 'round' };
  const drawn = (k: string) => {
    if (!ART[k] || !hasSignArt(ART[k])) return null;
    const el = document.createElement('canvas'); el.width = el.height = 128; signArt(el.getContext('2d')!, ART[k]);
    const t = new THREE.CanvasTexture(el); t.colorSpace = THREE.SRGBColorSpace; return t;
  };
  // Улица, построенная по замерам (участок или перекрёсток сети): там правила не придумывают места знакам, которых нет в данных, —
  // «Главная дорога» через 14 м от начала куска дороги и щит полос за 45 м до светофора. На проспекте у цирка такие знаки
  // стояли там, где в жизни их нет (панорама владельца, 31.12.2026). Настоящие знаки приходят из съёмки (src/realSigns.ts).
  // Знаки от объектов карты (переход, остановка, «уступите дорогу», ограничение скорости) и знаки у светофоров из обследования остаются.
  const measured = (p: V2) => !!locate(p[0], p[1]) || inJunction(p[0], p[1]);
  /** Знак справа от дороги, лицом к водителю, едущему в направлении d. apart — не ближе к такому же знаку. */
  const sign = (k: string, make: () => THREE.Texture, p: V2, d: V2, w: number, apart = 0) => {
    const [x, z] = offKerb(p[0] - d[1] * (w / 2 + 1.1), p[1] + d[0] * (w / 2 + 1.1), [-d[1], d[0]], 0.8);
    if ((island.length && signsKnown(k, x, z)) || onRoad(x, z, 0.6) || placed.some((s) => s.k === k && Math.hypot(s.x - x, s.z - z) < apart)) return;
    placed.push({ k, x, z });
    // Знаки одного направления, которым правила назначили места в нескольких метрах друг за другом, вешаются на один столбик стопкой:
    // отдельные столбики цепочкой с места водителя сливались в ряд и заслоняли друг друга (снимок владельца 31.12.2026, проспект у цирка).
    let pole = poles.find((q) => q.n < 4 && q.d[0] * d[0] + q.d[1] * d[1] > 0.9 && Math.abs((x - q.x) * d[0] + (z - q.z) * d[1]) < 8 && Math.abs((x - q.x) * -d[1] + (z - q.z) * d[0]) < 1.5);
    if (!pole) { poles.push((pole = { x, z, n: 0, d, top: 0 })); note('sign', x, z); }
    let e = kinds.get(k); if (!e) kinds.set(k, (e = { t: drawn(k) ?? make(), m: new Mesher(), back: new Mesher() }));
    // щиток 90 см (как у знаков по панорамам, SIGN_SCALE); низ нижнего — 2,1 м над землёй, следующие выше с зазором 6 см
    const h = 0.45, y = 2.1 + h + pole.n++ * (h * 2 + 0.06), at = (side: number, fwd: number): V2 => [pole.x - d[1] * side + d[0] * fwd, pole.z + d[0] * side + d[1] * fwd]; pole.top = y + h + 0.1;
    e.m.wall(at(h, -0.06), at(-h, -0.06), y - h, at(h, -0.06), at(-h, -0.06), y + h, white, [1, 0], [0, 1]);
    e.back.wall(at(-h, -0.04), at(h, -0.04), y - h, at(-h, -0.04), at(h, -0.04), y + h, white, [0, 1], [0, 1]);
  };
  for (const x of map.crossings) { sign('cross', tex.crossingSign, x.p, x.d, x.w); sign('cross', tex.crossingSign, x.p, [-x.d[0], -x.d[1]], x.w); }
  for (const x of map.giveWay) sign('give', tex.giveWaySign, x.p, x.d, x.w);
  const POST = { main: tex.mainRoadSign, give: tex.giveWaySign, stop: tex.stopSign, ahead: tex.aheadRightSign, noLeft: () => tex.noTurnSign(true), noRight: () => tex.noTurnSign(false) };
  for (const s of map.signals) for (const k of signsAt(s)) sign(k, POST[k], [s.p[0] - s.d[0] * 1.5, s.p[1] - s.d[1] * 1.5], s.d, s.w + 2.2, 12); // на столбе у светофора
  for (const s of map.signals) if (s.w > 7) { // «Направления движения по полосам» перед большими перекрёстками
    const moves = movesAt(s), at: V2 = [s.p[0] - s.d[0] * 45, s.p[1] - s.d[1] * 45]; if (moves.length > 1 && !measured(at)) sign('lanes' + moves.join('-'), () => tex.lanesSign(moves), at, s.d, s.w, 30);
  }
  // Остановки: павильон со скамейкой стоит лицом к дороге, рядом знак
  for (const st of map.stops) { if (!ROADS_ONLY && tramStop(st.p[0], st.p[1])) continue;
    const s = roads.near(st.p[0], st.p[1]).filter((e) => e.o.cls >= 2 && e.t > 0 && e.t < e.len).sort((a, b) => a.dist - b.dist)[0]; if (!s || s.dist > s.o.width / 2 + 12) continue;
    const k = s.side > 0 ? 1 : -1, d: V2 = s.o.oneway ? s.d : [s.d[0] * k, s.d[1] * k], out: V2 = [-s.d[1] * k, s.d[0] * k], off = s.o.width / 2 + 3;
    const [x, z] = offKerb(s.q[0] + out[0] * off, s.q[1] + out[1] * off, out, 2.6); if (onRoad(x, z, 1) || boxes.some((q) => x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1)) continue;
    m.compose(new THREE.Vector3(x, 0, z), q.setFromAxisAngle(up, Math.atan2(-out[0], -out[1])), new THREE.Vector3(1, 1, 1)); // местная ось z смотрит на дорогу
    // На проспекте павильоны стоят только по замеру (SHELTERS ниже): точка остановки в карте бывает в 13–19 м от настоящего павильона, а где-то его нет вовсе
    if (AVENUE_BY_RULE || !AVENUE.test(s.o.name ?? '')) { note('stop', x, z); kit.shelter(m); kit.bin(m.clone().multiply(new THREE.Matrix4().makeTranslation(2.9, 0, 0.3))); }
    sign('bus', tex.busStopSign, [s.q[0] + s.d[0] * 4, s.q[1] + s.d[1] * 4], s.side > 0 ? s.d : d, s.o.width);
  }
  for (const [id, at, side, off] of SHELTERS) {
    const { p, out } = placeAt(id, at, side, off); m.compose(new THREE.Vector3(p[0], 0, p[1]), q.setFromAxisAngle(up, Math.atan2(-out[0], -out[1])), new THREE.Vector3(1, 1, 1));
    if (ROADS_ONLY) continue; note('stop', p[0], p[1]); kit.shelter(m); kit.bin(m.clone().multiply(new THREE.Matrix4().makeTranslation(2.9, 0, 0.3)));
  }
  kit.flush(scene);
  const unit = (a: V2, b: V2): V2 => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
  const same = (a: V2, b: V2) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.6, move = (p: V2, d: V2, k: number): V2 => [p[0] + d[0] * k, p[1] + d[1] * k];
  const oneways = map.roads.filter((r) => r.oneway && r.name && r.cls >= 2 && !r.round), circles = map.roads.filter((r) => r.round);
  // Широкая улица в карте — две односторонние проезжие части, и по карте каждая выглядит «односторонней улицей»: знаки 5.5 и 3.1
  // вставали на двустороннем проспекте. Если точка лежит на участке сети с полосами в обе стороны, улица двусторонняя.
  const twoWay = (p: V2) => { const at = locate(p[0], p[1]), sec = at && SECTIONS.find((q) => q.id === at.id); return !!sec && !sec.oneway && sec.left.length > 0 && sec.right.length > 0; };
  for (const r of map.roads) {
    if (r.cls < 2 || r.round || r.pts.length < 2) continue;
    const s = r.pts[0], e = r.pts[r.pts.length - 1], d0 = unit(s, r.pts[1]), d1 = unit(r.pts[r.pts.length - 2], e), back: V2 = [-d1[0], -d1[1]];
    if ([30, 40, 50].includes(r.limit)) { sign('lim' + r.limit, () => tex.speedSign(r.limit), move(s, d0, 6), d0, r.width, 120); if (!r.oneway) sign('lim' + r.limit, () => tex.speedSign(r.limit), move(e, back, 6), back, r.width, 120); }
    if (r.oneway && r.name && !twoWay(s) && !twoWay(e)) { // начало и конец улицы, а не каждого её отрезка
      if (!oneways.some((o) => o !== r && o.name === r.name && same(o.pts[o.pts.length - 1], s))) sign('oneway', tex.oneWaySign, move(s, d0, 8), d0, r.width, 60);
      if (!oneways.some((o) => o !== r && o.name === r.name && same(o.pts[0], e))) sign('noentry', tex.noEntrySign, move(e, back, 3), back, r.width, 25);
    }
    if (r.cls === 5 && r.name && !measured(move(s, d0, 14))) sign('main', tex.mainRoadSign, move(s, d0, 14), d0, r.width, 220);
    for (const [p, d] of (r.oneway ? [[e, d1]] : [[e, d1], [s, [-d0[0], -d0[1]]]]) as [V2, V2][]) if (circles.some((o) => o.pts.some((q) => same(q, p)))) {
      const a = move(p, d, -12); sign('round', tex.roundaboutSign, a, d, r.width, 12); sign('give', tex.giveWaySign, a, d, r.width, 12);
    }
  }
  // Все знаки по правилам — на одном листе картинок: одна отрисовка лицевых сторон и одна обратных на весь город.
  // Раньше у каждого вида знака была своя картинка и своя сетка — 48 вызовов отрисовки за кадр.
  if (kinds.size) {
    const list = [...kinds.values()], COLS = 8, PAD = 8, CELL = 128 + PAD * 2, W = COLS * CELL, H = Math.ceil(list.length / COLS) * CELL;
    const sheet = (pick: (e: (typeof list)[number]) => THREE.Texture, whole: boolean) => {
      const el = document.createElement('canvas'); el.width = W; el.height = H; const c = el.getContext('2d')!;
      list.forEach((e, i) => {
        const im = pick(e).image as HTMLCanvasElement, x = (i % COLS) * CELL + PAD, y = Math.floor(i / COLS) * CELL + PAD;
        // поля вокруг клетки заполнены её же краем: издали (уменьшенные копии картинки) соседний знак не затекает на этот
        const w = im.width, h = im.height; c.drawImage(im, 0, 0, w, 1, x, y - PAD, 128, PAD); c.drawImage(im, 0, h - 1, w, 1, x, y + 128, 128, PAD); c.drawImage(im, 0, 0, 1, h, x - PAD, y, PAD, 128); c.drawImage(im, w - 1, 0, 1, h, x + 128, y, PAD, 128);
        c.drawImage(im, x, y, 128, 128);
      });
      const t = new THREE.CanvasTexture(el); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.userData.whole = whole; return t;
    };
    const backs = new Map(list.map((e) => [e, tex.signBack(e.t)])), front = sheet((e) => e.t, true), rear = sheet((e) => backs.get(e)!, false);
    // координаты картинки у каждого знака — из его клетки листа (у холста верх — это v = 1)
    list.forEach((e, i) => { const x = (i % COLS) * CELL + PAD, y = Math.floor(i / COLS) * CELL + PAD; for (const uv of [e.m.uv, e.back.uv]) for (let k = 0; k < uv.length; k += 2) { uv[k] = (x + uv[k] * 128) / W; uv[k + 1] = 1 - (y + (1 - uv[k + 1]) * 128) / H; } });
    const join = (pick: (e: (typeof list)[number]) => Mesher) => mergeGeometries(list.filter((e) => pick(e).tris > 0).map((e) => pick(e).geometry()));
    scene.add(new THREE.Mesh(join((e) => e.m), new THREE.MeshStandardMaterial({ map: front, alphaTest: 0.5, roughness: 0.5, emissive: 0xffffff, emissiveMap: front, emissiveIntensity: 0.15 })));
    scene.add(new THREE.Mesh(join((e) => e.back), new THREE.MeshStandardMaterial({ map: rear, alphaTest: 0.5, metalness: 0.55, roughness: 0.5 })));
    for (const e of list) { e.t.dispose(); backs.get(e)!.dispose(); }
    if (import.meta.env.DEV) console.info('Знаки по правилам:', JSON.stringify([...kinds.keys()].map((k) => { const q = placed.filter((v) => v.k === k); return [k, q.length, Math.round(q[0].x), Math.round(q[0].z)]; })));
  }
  // проспект от моста и площадь: знаки по панорамам; им нужно знать, где встанут светофоры (те строятся после города)
  if (island.length) buildRealSigns(scene, lamps.map((l) => l.p), note, signalBlocks(map.signals, signalGround(map, roads)));
  releaseSignArt(); // рисунки знаков больше никому не нужны
  const post = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.05, 1, 6).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: 0x8d9498, metalness: 0.5, roughness: 0.5 }), poles.length);
  poles.forEach((p, i) => post.setMatrixAt(i, m.makeScale(1, p.top, 1).setPosition(p.x, 0, p.z))); post.castShadow = true; scene.add(post);
  if (import.meta.env.DEV) console.info('Знаков:', placed.length);
}
