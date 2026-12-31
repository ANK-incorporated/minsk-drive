import * as THREE from 'three';
import { MapControls } from 'three/addons/controls/MapControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { weather } from './asphalt';
import { JUNCTIONS, NODES, SECTIONS, spawnLane } from './roadModel';
import { squareAt, squareBox } from './squares';
import { mirrors } from './mirrors';
import { cullTiles, tiles, warmAll } from './tiles';
import { HALF_TEXTURES, releasePictures, slimTextures } from './slim';
import { FAR_GROUND, PHONE, SHORT } from './device';
import { farGround } from './farGround';
import { pbrLoaded } from './textures';
import { settingsSheet } from './settings';
import { Skids } from './skid';
import { carSound } from './sound';
import { Car } from './car';
import { DETAIL, buildCity, type City } from './city';
import { Rules } from './rules';
import { Signals } from './signals';
import { drape, groundAt, loadTerrain } from './terrain';
import { settleSigns } from './realSigns';
import type { CityMap, V2 } from './types';

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
/** Устройство с пальцем вместо мыши (телефон, планшет): другой экран и кнопки управления. Проверить на компьютере: адрес с ?touch. */
const TOUCH = matchMedia('(pointer: coarse)').matches || new URLSearchParams(location.search).has('touch');
document.body.classList.toggle('touch', TOUCH);
/** Подсказка клавиши в названии кнопки: на телефоне клавиш нет. */
const hint = (key: string) => (TOUCH ? '' : ` (${key})`);
const renderer = new THREE.WebGLRenderer({ antialias: true, stencil: true });
renderer.shadowMap.enabled = true; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.6;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1, 0.3, 4500);
scene.fog = new THREE.Fog(0xc6d7e2, 250, 1500);
// Ночью картинка идёт через свечение огней: окна, фонари, светофоры, фары
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4, stencilBuffer: true }));
composer.addPass(new RenderPass(scene, camera)); composer.addPass(new UnrealBloomPass(new THREE.Vector2(4, 4), 0.5, 0.55, 1.05)); composer.addPass(new OutputPass());
// На высоком качестве машина отражает улицу: окружение снимается с её места раз в секунду
const cubeTarget = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType, stencilBuffer: true }), cubeCamera = new THREE.CubeCamera(1, 4500, cubeTarget), cubeAt = new THREE.Vector3(1e9, 0, 0);
let cubeWait = 0;
function reflect(dt: number) {
  // На телефоне отражения города в кузове нет и на «высокой»: это шесть проходов по городу за один кадр (10 млн треугольников — вкладку закрывало), а сама цель у iPhone выходила чёрной
  if (quality !== 'high' || overview || PHONE) { car.setEnv(null, 1); cubeAt.setScalar(1e9); return; }
  cubeWait -= dt; if (cubeWait > 0 || car.mesh.position.distanceTo(cubeAt) < 5) return;
  cubeWait = 1; cubeAt.copy(car.mesh.position); const shown = car.mesh.visible; car.mesh.visible = false;
  cubeCamera.position.copy(car.mesh.position); cubeCamera.position.y += 1.2; cubeCamera.update(renderer, scene);
  car.mesh.visible = shown; car.setEnv(cubeTarget.texture, TIMES[time].env);
}
function setWet(on: boolean) { weather.wet.value = on ? 1 : 0; $('#weather').textContent = `Погода: ${on ? 'после дождя' : 'сухо'}${hint('P')}`; }
const resize = () => { renderer.setSize(innerWidth, innerHeight); composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); };
addEventListener('resize', resize); resize();

// Небо с облаками; его же уменьшенная копия даёт отражения на кузове, стёклах и воде
const sky = new Sky(); sky.scale.setScalar(4000); sky.renderOrder = -200; scene.add(sky);
const envSky = new Sky(), envScene = new THREE.Scene(); envSky.scale.setScalar(1000); envScene.add(envSky);
const pmrem = new THREE.PMREMGenerator(renderer); let envMap: THREE.WebGLRenderTarget | null = null;
const hemi = new THREE.HemisphereLight(0xcfe3f5, 0x8a8470, 1); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffeccc, 3), SUN = new THREE.Vector3(-90, 130, 70);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.15;
// Квадрат, внутри которого предметы дают тень: на компьютере ±110 м вокруг машины, на телефоне ±65 м со сдвигом на 30 м вперёд по взгляду (SHORT)
const SHADOW = SHORT ? { r: 65, ahead: 30 } : { r: 110, ahead: 0 };
Object.assign(sun.shadow.camera, { left: -SHADOW.r, right: SHADOW.r, top: SHADOW.r, bottom: -SHADOW.r, near: 1, far: 420 }); scene.add(sun, sun.target);

const TIMES = {
  day: { label: 'день', el: 46, az: -18, sun: 0xfff0dc, power: 7, hemi: 1.1, sky: 0xcfe3f5, env: 0.3, exposure: 0.3, fog: 0xdbe7f6, rayleigh: 2.2, night: 0 },
  sunset: { label: 'закат', el: 6, az: -105, sun: 0xffa35c, power: 2.6, hemi: 0.45, sky: 0xd9c9d6, env: 1.2, exposure: 0.75, fog: 0xd9b7a0, rayleigh: 3, night: 0.45 },
  night: { label: 'ночь', el: -16, az: -105, sun: 0x9db4ff, power: 0.45, hemi: 0.7, sky: 0x3d4f86, env: 1, exposure: 1, fog: 0x0a1020, rayleigh: 1, night: 1 },
};
type Time = keyof typeof TIMES;
let time: Time = 'day';
const MOON = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(40), THREE.MathUtils.degToRad(60));
function setTime(name: Time) {
  time = name; const t = TIMES[name], dir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - t.el), THREE.MathUtils.degToRad(t.az));
  for (const s of [sky, envSky]) { const u = s.material.uniforms; u.sunPosition.value.copy(dir); u.rayleigh.value = t.rayleigh; u.mieCoefficient.value = 0.004; u.mieDirectionalG.value = 0.8; }
  envSky.material.uniforms.showSunDisc.value = 0;
  envMap?.dispose(); envMap = pmrem.fromScene(envScene, 0, 1, 3000); scene.environment = envMap.texture; scene.environmentIntensity = t.env;
  SUN.copy(t.el > 0 ? dir : MOON).multiplyScalar(172); sun.color.set(t.sun); sun.intensity = t.power;
  hemi.intensity = t.hemi; hemi.color.set(t.sky); hemi.groundColor.set(name === 'night' ? 0x12161c : 0x8a8470);
  (scene.fog as THREE.Fog).color.set(t.fog); renderer.toneMappingExposure = t.exposure;
  city?.setNight(t.night); car.headlights(t.night); cubeAt.setScalar(1e9);
  $('#time').textContent = `Время: ${t.label}${hint('T')}`;
}
// На телефоне точек на дюйм втрое больше: при ratio 1 картинка мутная, поэтому низкое качество там — 1,5 без теней
const QUALITY = { low: { label: 'низкая', ratio: TOUCH ? 1.5 : 1, shadow: 0 }, medium: { label: 'средняя', ratio: 1.5, shadow: SHORT ? 1024 : 2048 }, high: { label: 'высокая', ratio: 2, shadow: SHORT ? 2048 : 4096 } };
type Quality = keyof typeof QUALITY;
let quality: Quality = 'medium';
function setQuality(name: Quality) {
  quality = name; const q = QUALITY[name];
  renderer.setPixelRatio(Math.min(devicePixelRatio, q.ratio)); resize();
  sun.castShadow = q.shadow > 0;
  if (q.shadow) { sun.shadow.mapSize.set(q.shadow, q.shadow); sun.shadow.map?.dispose(); sun.shadow.map = null; }
  $('#quality').textContent = `Графика: ${q.label}${hint('G')}`;
  try { localStorage.setItem('quality', name); } catch { /* хранилище недоступно — настройка не запомнится */ }
}
const next = <T extends string>(all: Record<T, unknown>, now: T) => { const k = Object.keys(all) as T[]; return k[(k.indexOf(now) + 1) % k.length]; };

const keys = new Set<string>();
addEventListener('keydown', (e) => { if (/^(Arrow|Space)/.test(e.code)) e.preventDefault(); if (!e.repeat) { if (e.code === 'KeyF') setOverview(!overview); if (e.code === 'KeyT') setTime(next(TIMES, time)); if (e.code === 'KeyO') nextDetail(); if (e.code === 'KeyP') setWet(!weather.wet.value); if (e.code === 'KeyG') setQuality(next(QUALITY, quality)); if (e.code === 'KeyM') setSound(!sound.on); if (e.code === 'KeyH') setAssist(!car.assist); if (e.code === 'KeyC') view = (view + 1) % 3; if (e.code === 'KeyR' && !overview) respawn(); } keys.add(e.code); });
addEventListener('keyup', (e) => keys.delete(e.code)); addEventListener('blur', () => keys.clear());
// Руль-ползунок на телефоне: отклонение пальца от середины дорожки — угол руля от −1 до 1. Вблизи середины ход «длиннее»
// (степень 1,5): малые поправки курса получаются точными, а до упора всё равно можно довести. Отпустили — руль возвращается сам.
let wheelSteer = 0;
{
  const pad = $('#wheel'), knob = pad.querySelector('b')!; let finger = -1;
  const set = (v: number) => { wheelSteer = Math.sign(v) * Math.abs(v) ** 1.5; knob.style.transform = `translateX(${v * (pad.clientWidth - knob.offsetWidth - 8) / 2}px)`; pad.setAttribute('aria-valuenow', String(Math.round(wheelSteer * 100))); };
  const at = (e: PointerEvent) => { const r = pad.getBoundingClientRect(), half = (r.width - knob.offsetWidth - 8) / 2; set(Math.max(-1, Math.min(1, (e.clientX - r.left - r.width / 2) / half))); };
  pad.addEventListener('pointerdown', (e) => { e.preventDefault(); if (finger >= 0) return; finger = e.pointerId; pad.setPointerCapture(finger); pad.classList.add('on'); at(e); });
  pad.addEventListener('pointermove', (e) => { if (e.pointerId === finger) at(e); });
  const up = (e: PointerEvent) => { if (e.pointerId !== finger) return; finger = -1; pad.classList.remove('on'); set(0); };
  pad.addEventListener('pointerup', up); pad.addEventListener('pointercancel', up); pad.addEventListener('contextmenu', (e) => e.preventDefault());
  addEventListener('blur', () => { finger = -1; pad.classList.remove('on'); set(0); });
}
// Кнопки на экране работают как клавиши: удержание — руль и педали, касание — камера и возврат на дорогу
for (const b of document.querySelectorAll<HTMLButtonElement>('#pad button')) {
  const key = b.dataset.key, tap = b.dataset.tap;
  const press = (on: boolean) => { b.classList.toggle('on', on); if (key) dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code: key })); };
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); if (tap) dispatchEvent(new KeyboardEvent('keydown', { code: tap })); press(true); });
  for (const end of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) b.addEventListener(end, () => press(false));
  b.addEventListener('contextmenu', (e) => e.preventDefault());
}
const down = (...k: string[]) => (k.some((x) => keys.has(x)) ? 1 : 0);

let overview = true, view = 0, map: CityMap, city: City, rules: Rules, signals: Signals, mini: HTMLCanvasElement;
Car.prepare = (o) => renderer.compileAsync(o, camera, scene);
const car = new Car(); scene.add(car.mesh);
// Следы шин и звук машины; nowSec — время кадра в секундах
const skids = new Skids(scene), sound = carSound(); let nowSec = 0;
// Помощники водителя (ABS, стабилизация, антипробуксовка): выключаются «для азарта», выбор запоминается
function setAssist(on: boolean) { car.assist = on; $('#assist').textContent = `Помощники: ${on ? 'вкл' : 'выкл'}${hint('H')}`; try { localStorage.setItem('assist', on ? 'on' : 'off'); } catch { /* не запомнится */ } }
function setSound(on: boolean) { sound.setOn(on); $('#sound').textContent = `Звук: ${on ? 'вкл' : 'выкл'}${hint('M')}`; }
const SC = 0.32; // пикселей миникарты на метр

let toastTimer = 0;
function toast(text: string) { $('#toast').textContent = text; $('#toast').classList.add('on'); $('#count').textContent = String(rules.count); clearTimeout(toastTimer); toastTimer = window.setTimeout(() => $('#toast').classList.remove('on'), 3200); }

/** Ставит машину в правую полосу ближайшей улицы по направлению движения. */
function respawn() {
  let best: { p: V2; d: V2; l: number } | null = null;
  for (const r of map.roads) if (r.cls >= 2) for (let i = 1; i < r.pts.length; i++) {
    const [a, b] = [r.pts[i - 1], r.pts[i]], len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (len < 1) continue;
    let d: V2 = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    const t = Math.max(0, Math.min(len, (car.x - a[0]) * d[0] + (car.z - a[1]) * d[1])), q: V2 = [a[0] + d[0] * t, a[1] + d[1] * t], l = Math.hypot(car.x - q[0], car.z - q[1]);
    if (best && l >= best.l) continue;
    if (!r.oneway && d[0] * car.dir[0] + d[1] * car.dir[1] < 0) d = [-d[0], -d[1]];
    const o = r.lanes > 1 ? r.width / 2 - 2 : 0; best = { p: [q[0] - d[1] * o, q[1] + d[0] * o], d, l };
  }
  // На участках единой модели машина встаёт точно в середину полосы
  if (best) {
    const lane = spawnLane(best.p[0], best.p[1]), n: V2 = [-best.d[1], best.d[0]];
    if (lane) best.p = lane;
    // Вне модели полоса считается от оси из карты и может попасть на бордюр: сдвигаем к оси, пока по 1,4 м с обеих сторон машины не будет асфальт
    else for (let k = 0; k < 16 && !(city.asphalt(best.p[0] + n[0] * 1.4, best.p[1] + n[1] * 1.4) && city.asphalt(best.p[0] - n[0] * 1.4, best.p[1] - n[1] * 1.4)); k++) best.p = [best.p[0] - n[0] * 0.5, best.p[1] - n[1] * 0.5];
    car.place(best.p, best.d); rules.reset(); snapCamera(); }
}
function collide() {
  if (city.roads.near(car.x, car.z).some((s) => s.o.passage && s.dist < 4)) return; // арки во дворы
  const d = car.dir;
  for (const o of [1.4, 0, -1.4]) {
    const x = car.x + d[0] * o, z = car.z + d[1] * o, R = 0.95;
    for (const w of city.walls.near(x, z)) {
      if (w.o.kind === 'tree') { // ствол круглый: отталкивает от своей оси, поперечник — длина отрезка
        const tx = x - w.a[0] - (w.d[0] * w.len) / 2, tz = z - w.a[1] - (w.d[1] * w.len) / 2, l = Math.hypot(tx, tz) || 1e-3, k = R + w.len / 2 - l; if (k <= 0) continue;
        car.x += (tx / l) * k; car.z += (tz / l) * k; const hit = (Math.abs(d[0] * tx + d[1] * tz) / l) * Math.abs(car.v); car.jolt(); rules.crash(hit, 'с деревом'); car.v *= hit > 1 ? -0.15 : 0.97; continue;
      }
      if (w.dist >= R) continue;
      const nx = w.d[1], nz = -w.d[0], out = (x - w.q[0]) * nx + (z - w.q[1]) * nz; if (out < -1) continue;
      const k = R - w.dist, l = w.dist || 1, ux = w.dist ? (x - w.q[0]) / l : nx, uz = w.dist ? (z - w.q[1]) / l : nz, s = out < 0 ? -1 : 1;
      car.x += ux * s * k; car.z += uz * s * k;
      const hit = Math.abs(d[0] * nx + d[1] * nz) * Math.abs(car.v); car.jolt(); rules.crash(hit, w.o.kind === 'metro' ? 'с парапетом перехода' : w.o.kind === 'barrier' ? 'с отбойником' : undefined); car.v *= hit > 1 ? -0.15 : 0.97;
    }
  }
  const [x0, z0, x1, z1] = map.bounds; const cx = Math.max(x0, Math.min(x1, car.x)), cz = Math.max(z0, Math.min(z1, car.z));
  if (cx !== car.x || cz !== car.z) { car.x = cx; car.z = cz; car.v *= 0.8; car.jolt(); }
}
function buildMini() {
  const [x0, z0, x1, z1] = map.bounds, c = document.createElement('canvas'); c.width = (x1 - x0) * SC; c.height = (z1 - z0) * SC;
  const g = c.getContext('2d')!; g.fillStyle = '#26303a'; g.fillRect(0, 0, c.width, c.height); g.scale(SC, SC); g.translate(-x0, -z0); g.lineCap = g.lineJoin = 'round';
  const poly = (r: V2[], f: string) => { g.fillStyle = f; g.beginPath(); r.forEach((p) => g.lineTo(...p)); g.fill(); };
  for (const a of map.areas) poly(a.outer, a.kind === 'water' ? '#3f7391' : '#36523a'); for (const b of map.buildings) poly(b.outer, '#48535e');
  for (const r of map.roads.slice().sort((a, b) => a.cls - b.cls)) { g.strokeStyle = r.cls >= 4 ? '#f0c65a' : r.cls ? '#dfe4e8' : '#77828c'; g.lineWidth = Math.max(4, r.width); g.beginPath(); r.pts.forEach((p) => g.lineTo(...p)); g.stroke(); }
  return c;
}
function drawMini() {
  const g = $<HTMLCanvasElement>('#map canvas').getContext('2d')!, [x0, z0] = map.bounds;
  g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#26303a'; g.fillRect(0, 0, 220, 220);
  g.translate(110, 110); g.drawImage(mini, -(car.x - x0) * SC, -(car.z - z0) * SC);
  g.rotate(Math.PI - car.heading); g.fillStyle = '#ff3b30'; g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, -9); g.lineTo(6, 7); g.lineTo(-6, 7); g.closePath(); g.fill(); g.stroke();
}
let camYaw = 0, camPull = 0, camLook = 0; const eye = new THREE.Vector3();
function snapCamera() { camYaw = car.heading; camPull = camLook = 0; }
function moveCamera(dt: number) {
  const diff = Math.atan2(Math.sin(car.heading - camYaw), Math.cos(car.heading - camYaw)); camYaw += diff * Math.min(1, dt * 4);
  // Камера сзади чуть отстаёт при разгоне, подтягивается при торможении и заглядывает в поворот
  camPull += (Math.max(-0.6, Math.min(0.6, car.along * 0.07)) - camPull) * Math.min(1, dt * 3); camLook += (Math.max(-1.2, Math.min(1.2, car.yaw * 2.2)) - camLook) * Math.min(1, dt * 3);
  car.mesh.visible = view !== 1 || car.cabin !== null;
  const near = view === 1 && car.cabin ? 0.08 : 0.3; if (camera.near !== near) { camera.near = near; camera.updateProjectionMatrix(); }
  if (view === 1 && car.cabin) { // вид с места водителя: видны руль, панель и капот
    car.mesh.updateMatrixWorld(); camera.position.copy(car.mesh.localToWorld(eye.copy(car.cabin))); camera.up.set(0, 1, 0); camera.lookAt(car.mesh.localToWorld(eye.set(0, car.cabin.y - 0.12, 20)));
  } else if (view === 1) { const [dx, dz] = car.dir; eye.set(car.x + dx * 0.6, groundAt(car.x, car.z) + 1.25, car.z + dz * 0.6); camera.position.copy(eye); camera.lookAt(car.x + dx * 20, groundAt(car.x + dx * 20, car.z + dz * 20) + 1.2, car.z + dz * 20); }
  else { const [D0, H, A] = view === 0 ? [7.5, 3, 8] : [38, 42, 12], sx = Math.sin(camYaw), cz = Math.cos(camYaw), D = D0 + (view === 0 ? camPull : 0); const g = (k: number) => groundAt(car.x + sx * k, car.z + cz * k); camera.position.set(car.x - sx * D, Math.max(g(0) + (view === 0 ? (g(-D) - g(0)) * 0.7 : 0) + H, g(-D) + 1.2), car.z - cz * D); camera.lookAt(car.x + sx * A - cz * camLook, g(A) + 1.2, car.z + cz * A + sx * camLook); }
  const fx = car.x + Math.sin(camYaw) * SHADOW.ahead, fz = car.z + Math.cos(camYaw) * SHADOW.ahead;
  sky.position.copy(camera.position); sun.target.position.set(fx, groundAt(fx, fz), fz); sun.position.copy(sun.target.position).add(SUN);
}
// ---------- Обзор города: свободная камера ----------
const orbit = new MapControls(camera, renderer.domElement);
Object.assign(orbit, { enableDamping: true, dampingFactor: 0.08, maxPolarAngle: 1.52, minDistance: 15, maxDistance: 1400 });
const PLACES: Record<string, [lat: number, lon: number, dist: number, azimuth?: number]> = { 'Весь район': [53.906, 27.5685, 950], 'Площадь Победы': [53.90868, 27.57509, 150], 'Оперный театр': [53.91053, 27.56176, 190], 'Цирк': [53.90391, 27.56811, 160], 'Октябрьская площадь': [53.9027, 27.5615, 200], 'Независимости, 27': [53.9039, 27.565, 62, 52] };
let goal: { t: THREE.Vector3; p: THREE.Vector3 } | null = null;
orbit.addEventListener('start', () => { goal = null; });
function fly(name: string, instant = false) {
  const [lat, lon, dist, az] = PLACES[name], t = new THREE.Vector3((lon - 27.5685) * 111320 * Math.cos((53.906 * Math.PI) / 180), 0, -(lat - 53.906) * 111250);
  goal = { t, p: new THREE.Vector3(t.x - dist * 0.35, dist * 0.5, t.z + dist * 0.75) };
  if (az !== undefined) { const k = (az * Math.PI) / 180; t.y = 8; goal.p.set(t.x + Math.cos(k) * dist, dist * 0.3, t.z + Math.sin(k) * dist); } // дом с паспортом — вид на главный фасад
  const base = groundAt(t.x, t.z); t.y += base; goal.p.y += base;
  if (instant) { orbit.target.copy(goal.t); camera.position.copy(goal.p); goal = null; }
}
function setOverview(on: boolean) {
  overview = on; orbit.enabled = on; keys.clear(); document.body.classList.toggle('overview', on); car.mesh.visible = true;
  $('#mode').textContent = (on ? 'Сесть за руль' : 'Обзор города') + hint('F'); (document.activeElement as HTMLElement | null)?.blur();
  const fog = scene.fog as THREE.Fog; fog.near = on ? 900 : 250; fog.far = on ? 3000 : 1500;
  const r = on ? 420 : SHADOW.r; Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, far: on ? 1400 : 420 }); sun.shadow.camera.updateProjectionMatrix();
  if (on) { const y = groundAt(car.x, car.z); orbit.target.set(car.x, y, car.z); camera.position.set(car.x - 60, y + 90, car.z + 130); } else snapCamera();
}
function moveOverview(dt: number) {
  const f = new THREE.Vector3().subVectors(orbit.target, camera.position).setY(0).normalize(), k = Math.max(25, camera.position.y - orbit.target.y) * 1.2 * dt;
  const a = (down('KeyW', 'ArrowUp') - down('KeyS', 'ArrowDown')) * k, b = (down('KeyD', 'ArrowRight') - down('KeyA', 'ArrowLeft')) * k, m = new THREE.Vector3(f.x * a - f.z * b, 0, f.z * a + f.x * b);
  if (a || b) goal = null;
  orbit.target.add(m); camera.position.add(m);
  if (goal) { const s = 1 - Math.exp(-dt * 3); orbit.target.lerp(goal.t, s); camera.position.lerp(goal.p, s); if (camera.position.distanceTo(goal.p) < 0.5) goal = null; }
  orbit.update(); camera.position.y = Math.max(groundAt(camera.position.x, camera.position.z) + 1.6, camera.position.y);
  sky.position.copy(camera.position); sun.target.position.copy(orbit.target); sun.position.copy(orbit.target).addScaledVector(SUN, 3.5);
}
for (const name of Object.keys(PLACES)) { const b = document.createElement('button'); b.textContent = name; b.onclick = () => { fly(name); b.blur(); }; $('#places').append(b); }
$('#mode').onclick = () => setOverview(!overview);
$('#weather').onclick = () => { setWet(!weather.wet.value); $('#weather').blur(); };
$('#time').onclick = () => { setTime(next(TIMES, time)); $('#time').blur(); };
// Окружение: что построено вокруг дороги. Здания и деревья при выключенных уровнях не строятся вовсе, поэтому смена — с перезагрузкой
const DETAILS = ['', 'только дорога', 'дома-коробки', 'без фасадов', 'полное'];
const nextDetail = () => goDetail((DETAIL % 4) + 1);
function goDetail(level: number) {
  const q = new URLSearchParams(location.search); q.delete('roads'); q.delete('detail');
  try { localStorage.setItem('detail', String(level)); } catch { q.set('detail', String(level)); }
  // После перезагрузки остаёмся там же: за рулём — на том же месте дороги
  if (!overview) { q.set('drive', ''); q.set('x', car.x.toFixed(1)); q.set('z', car.z.toFixed(1)); q.set('h', car.heading.toFixed(2)); q.set('view', String(view)); }
  location.search = q.toString().replace(/=(&|$)/g, '$1');
}
$('#detail').textContent = `Окружение: ${DETAILS[DETAIL]}${hint('O')}`; $('#detail').onclick = nextDetail;
$('#quality').onclick = () => { setQuality(next(QUALITY, quality)); $('#quality').blur(); };
setSound(sound.on); $('#sound').onclick = () => { setSound(!sound.on); $('#sound').blur(); };
{ let saved = 'on'; try { saved = localStorage.getItem('assist') ?? 'on'; } catch { /* хранилище недоступно */ } setAssist(saved !== 'off'); }
$('#assist').onclick = () => { setAssist(!car.assist); $('#assist').blur(); };
// Телефон: те же настройки — под шестерёнкой, строки кнопок вверху там нет (src/settings.ts)
const timeNames = Object.keys(TIMES) as Time[], qualityNames = Object.keys(QUALITY) as Quality[];
settingsSheet({
  mode: () => (overview ? 'Сесть за руль' : 'Обзор города'), toggleMode: () => setOverview(!overview), onOpen: () => keys.clear(), credits: $('#osm').innerHTML,
  choices: [
    { label: 'Время', options: timeNames.map((k) => TIMES[k].label), now: () => timeNames.indexOf(time), pick: (i) => setTime(timeNames[i]) },
    { label: 'Погода', options: ['сухо', 'после дождя'], now: () => weather.wet.value, pick: (i) => setWet(i === 1) },
    { label: 'Графика', options: qualityNames.map((k) => QUALITY[k].label), now: () => qualityNames.indexOf(quality), pick: (i) => setQuality(qualityNames[i]) },
    { label: 'Помощники водителя: ABS и стабилизация', options: ['включены', 'выключены'], now: () => (car.assist ? 0 : 1), pick: (i) => setAssist(i === 0) },
    { label: 'Звук', options: ['включён', 'выключен'], now: () => (sound.on ? 0 : 1), pick: (i) => setSound(i === 0) },
    { label: 'Окружение (меняется с перезагрузкой)', options: DETAILS.slice(1), now: () => DETAIL - 1, pick: (i) => { if (i + 1 !== DETAIL) goDetail(i + 1); } },
  ],
});

/** Камера «план»: прямоугольник карты [x0, z0, x1, z1] строго сверху, север вверху. null — обычная камера. */
let plan: THREE.OrthographicCamera | null = null;
function setPlan(box: [number, number, number, number] | null) {
  if (!box) { plan = null; return; }
  const [x0, z0, x1, z1] = box, w = x1 - x0, h = z1 - z0;
  plan = new THREE.OrthographicCamera(-w / 2, w / 2, h / 2, -h / 2, 1, 2000); plan.position.set((x0 + x1) / 2, 900, (z0 + z1) / 2); plan.up.set(0, 0, -1); plan.lookAt((x0 + x1) / 2, 0, (z0 + z1) / 2);
}
function hud() {
  const { road } = rules.info; $('#kmh').textContent = String(Math.round(Math.abs(car.v) * 3.6));
  $('#limit').textContent = String(road?.limit ?? '—');
  const name = !road ? 'Вне дороги' : road.name || (road.cls ? 'Съезд' : 'Дворовый проезд'), sq = squareAt(map.bounds, car.x, car.z).name;
  // на телефоне строка под названием улицы узкая: подпись короче
  const note = TOUCH ? (road ? (road.round ? 'кольцо' : road.oneway ? 'в одну сторону' : 'в обе стороны') : 'нажмите «На дорогу»') + ` · ${sq}` : (road ? (road.round ? 'Круговое движение' : road.oneway ? 'Движение в одну сторону' : 'Двустороннее движение') : 'Нажмите R, чтобы вернуться') + ` · квадрат ${sq}`;
  const el = $('#street'); if (el.dataset.k !== name + note) { el.dataset.k = name + note; el.textContent = name; const s = document.createElement('small'); s.textContent = note; el.append(s); }
}
function step(dt: number) {
  car.update(dt, { gas: down('KeyW', 'ArrowUp') - down('KeyS', 'ArrowDown'), steer: Math.max(-1, Math.min(1, down('KeyD', 'ArrowRight') - down('KeyA', 'ArrowLeft') + wheelSteer)), smooth: wheelSteer !== 0, hand: keys.has('Space'), wet: weather.wet.value });
  collide(); car.sync(0); rules.update(car, dt); signals.update(dt);
  car.eachWheel((k, x, z, skid) => skids.wheel(k, x, z, skid, nowSec));
}

async function start() {
  // Полоса загрузки: перед каждым этапом отдаём кадр браузеру, иначе она не сдвинется
  const STAGES = ['Карта города', 'Рельеф', 'Дороги и разметка', 'Здания', 'Деревья, знаки, фонари', 'Светофоры и рельеф улиц', 'Материалы и свет'];
  const stage = async (name: string) => {
    // телефон: большие картинки, нарисованные на прошлом этапе, уменьшаются сразу, а не в конце загрузки — иначе все они копятся в памяти в полном размере
    if (HALF_TEXTURES) slimTextures(scene, car.mesh);
    $('#load-text').textContent = `${name}…`; $('#load-bar').style.width = `${Math.round(((STAGES.indexOf(name) + 0.5) / STAGES.length) * 100)}%`;
    await new Promise<void>((done) => { requestAnimationFrame(() => setTimeout(done, 0)); setTimeout(done, 120); }); // таймер — на случай вкладки в фоне
  };
  await stage('Карта города');
  const res = await fetch(`${import.meta.env.BASE_URL}minsk.json`); if (!res.ok) throw new Error(`HTTP ${res.status}`);
  map = await res.json(); await stage('Рельеф'); await loadTerrain(); city = await buildCity(map, scene, stage);
  // Под колесом асфальт (любая дорога карты или проезжая часть сети) — ноль, иначе бордюр или тротуар: 12 см выше
  car.ground = (x, z) => (city.asphalt(x, z) || city.roads.near(x, z).some((r) => r.dist < r.o.width / 2 + 0.2) ? 0 : 0.12);
  await stage('Светофоры и рельеф улиц'); signals = new Signals(map.signals, scene, city.paved); car.mesh.userData.level = true; settleSigns(groundAt); drape(scene, map.bounds); const TILES = !new URLSearchParams(location.search).has('notiles'); if (TILES && FAR_GROUND) { await pbrLoaded(); const far = farGround(scene); if (import.meta.env.DEV) console.info('Дальняя земля:', far); } if (TILES) { const made = tiles(scene, [car.mesh]); if (import.meta.env.DEV) console.info('Город по квадратам:', made); } if (HALF_TEXTURES) slimTextures(scene, car.mesh); rules = new Rules(map, city, signals, toast); mini = buildMini();
  // Старт за рулём: проспект Независимости, перед площадью Победы; ?x=&z= — другая точка
  const q = new URLSearchParams(location.search); car.x = Number(q.get('x') ?? map.victory[0] - 190); car.z = Number(q.get('z') ?? map.victory[1] + 150); car.heading = Number(q.get('h') ?? 2.2); view = Number(q.get('view') ?? 0); respawn();
  let saved: string | null = null; try { saved = localStorage.getItem('quality'); } catch { /* без сохранённой настройки */ }
  const pick = <T extends string>(all: Record<T, unknown>, v: string | null, def: T) => (v && v in all ? (v as T) : def);
  setQuality(pick(QUALITY, q.get('q') ?? saved, TOUCH ? 'low' : 'medium')); setTime(pick(TIMES, q.get('time'), 'day')); setWet(q.has('wet'));
  setOverview(!q.has('drive')); if (overview) fly(q.get('place') ?? 'Весь район', true);
  // Материалы готовятся заранее, чтобы первый кадр не подвисал; если это затянется, не ждём дольше 20 секунд
  await stage('Материалы и свет');
  // Телефон: текстуры с холстов уходят в видеокарту раньше геометрии, и холсты сразу отдаются (около 55 МБ) — на последнем этапе память страницы и видеокарты не складываются
  if (HALF_TEXTURES) releasePictures(scene, renderer, car.mesh, true);
  await Promise.race([renderer.compileAsync(scene, camera).catch(() => {}), new Promise((done) => setTimeout(done, 20000))]);
  $('#load-bar').style.width = '100%'; $('#load').classList.add('done'); setTimeout(() => $('#load').remove(), 500);
  // Счётчик кадров (?fps): кадров в секунду, треугольников и вызовов отрисовки в кадре — чтобы сравнивать «до» и «после» на своём устройстве
  // Время сборки сайта (минское) — чтобы на телефоне было видно, новая версия открыта или старая из памяти браузера
  const BUILD = (import.meta.env.VITE_BUILD as string | undefined) ?? '';
  const meter = q.has('fps') ? document.body.appendChild(Object.assign(document.createElement('div'), { style: `position:fixed;left:50%;${TOUCH ? 'top:calc(114px + env(safe-area-inset-top))' : 'bottom:72px'};transform:translateX(-50%);width:max-content;max-width:96vw;z-index:20;padding:3px 10px;border-radius:8px;background:rgba(0,0,0,.6);color:#fff;font:600 13px system-ui,sans-serif;pointer-events:none` })) : null;
  let frames = 0, since = performance.now(), drawn = 0; if (meter) renderer.info.autoReset = false;
  // Видеокарта иногда «теряет» страницу (телефон в фоне): копий геометрии в памяти страницы больше нет, поэтому при возврате страница перезагружается
  renderer.domElement.addEventListener('webglcontextlost', (e) => e.preventDefault()); renderer.domElement.addEventListener('webglcontextrestored', () => location.reload());
  let last = performance.now(), acc = 0; const H = 1 / 120;
  renderer.setAnimationLoop((now) => {
    const dt = Math.min(0.1, (now - last) / 1000); last = now; acc += dt; nowSec = now / 1000; skids.tick(nowSec); sound.tick({ v: car.v, rpm: car.rpm, throttle: car.throttle, slide: car.slide, bump: car.bumps }, dt, !overview && !document.hidden);
    drawn++; if (drawn === 1) warmAll(scene, true); else if (drawn === 4) warmAll(scene, false);
    // картинки, которые догрузились позже (листва, модель машины), уменьшаются следующими вызовами
    if (HALF_TEXTURES && drawn < 3000 && drawn % 120 === 5) slimTextures(scene, car.mesh);
    // Холсты уже залитых текстур отдаются сразу после первых кадров и потом изредка (ночные огни, поздние картинки). Перезалить их после потери контекста нечем — страница тогда перезагружается (см. ниже)
    if (HALF_TEXTURES && drawn < 6000 && (drawn === 9 || drawn % 120 === 30)) releasePictures(scene, renderer, car.mesh);
    if (TILES) { cullTiles(camera.position, plan ? Infinity : (scene.fog as THREE.Fog).far, overview ? orbit.target : camera.position); }
    if (meter) { frames++; if (now - since >= 1000) { meter.textContent = `${Math.round((frames * 1000) / (now - since))} кадров/с · ${(renderer.info.render.triangles / 1e6).toFixed(2)} млн треугольников · ${renderer.info.render.calls} вызовов${TILES ? '' : ' · без нарезки'}${BUILD ? ` · сборка ${BUILD}` : ''}`; frames = 0; since = now; } renderer.info.reset(); }
    if (overview) { acc = 0; signals.update(dt); moveOverview(dt); }
    else { while (acc >= H) { step(H); acc -= H; } moveCamera(dt); hud(); drawMini(); }
    // зеркала нужны только в виде из салона; обновляются через кадр: это второй полный проход по городу
    if (!overview && view === 1 && car.cabin && (drawn & 1)) mirrors.render(renderer, scene, car.mesh);
    reflect(dt); city.tick(now / 1000);
    if (plan) { // вид строго сверху без перспективы — для сверки со снимком (tools/survey/atlas.mjs)
      const fog = scene.fog; scene.fog = null; sky.visible = false; car.mesh.visible = false; renderer.render(scene, plan); scene.fog = fog; sky.visible = true; return;
    }
    if (time === 'night' && quality !== 'low') composer.render(); else renderer.render(scene, camera);
  });
  if (import.meta.env.DEV) Object.assign(window, { game: { SECTIONS, NODES, JUNCTIONS, setPlan, city, squareBox: (name: string) => squareBox(map.bounds, name), audit: () => city.audit(signals.poles.map((p) => ({ kind: 'signal', x: p[0], z: p[1] }))), camera, orbit, scene, groundAt, car, map, signals, rules, step, keys, renderer, respawn } });
}
start().catch((e) => { console.error(e); $('#load').textContent = 'Не удалось загрузить карту. Обновите страницу.'; });
