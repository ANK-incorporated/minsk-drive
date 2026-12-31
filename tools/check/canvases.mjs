// Какие холсты живы при загрузке: node tools/check/canvases.mjs ["?drive&detail=4&touch"]
// Холст живёт целиком (4 байта на точку) от рисования до slimTextures и releasePictures (src/slim.ts). Печатает высшую точку суммы и самые большие холсты в этот миг, с местом в коде.
import { launch, URL_BASE } from './browser.mjs';
const browser = await launch(), page = await browser.newPage({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.6, hasTouch: true, isMobile: true });
await page.addInitScript(() => {
  const all = [], C = window.__canvases = { peak: 0, at: 0, list: [], stage: '' }, make = document.createElement;
  const size = (e) => e.width * e.height * 4;
  const count = () => { let sum = 0; for (const r of all) { const e = r.ref.deref(); if (e) sum += size(e); } if (sum > C.peak) { C.peak = sum; C.at = performance.now(); C.stage = document.querySelector('#load-text')?.textContent ?? ''; C.list = all.flatMap((r) => { const e = r.ref.deref(); return e && size(e) > 5e5 ? [[e.width, e.height, r.from]] : []; }); } };
  C.now = () => all.reduce((s, r) => { const e = r.ref.deref(); return s + (e ? size(e) : 0); }, 0);
  for (const k of ['width', 'height']) { const d = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, k); Object.defineProperty(HTMLCanvasElement.prototype, k, { ...d, set(v) { d.set.call(this, v); if (v > 300 || all.length % 20 === 0) count(); } }); }
  document.createElement = function (n, ...r) { const e = make.call(this, n, ...r); if (n === 'canvas') all.push({ ref: new WeakRef(e), from: (new Error().stack ?? '').split('\n').slice(2, 5).map((l) => l.trim().replace(/^at /, '').replace(/\(?https?:\/\/[^/]+\//, '(')).join(' ← ') }); return e; };
});
await page.goto(URL_BASE + (process.argv[2] ?? '?drive&detail=4&touch'), { timeout: 150000 }); await page.waitForFunction('window.game', null, { timeout: 240000 }); await page.waitForTimeout(6000);
const r = await page.evaluate(() => ({ ...window.__canvases, now: window.__canvases.now() })), mb = (n) => (n / 1048576).toFixed(1).padStart(6);
console.log(`высшая точка ${mb(r.peak)} МБ на ${(r.at / 1000).toFixed(0)}-й секунде (${r.stage}); после загрузки ${mb(r.now)} МБ`);
for (const [w, h, from] of r.list.sort((a, b) => b[0] * b[1] - a[0] * a[1])) console.log(mb(w * h * 4), `${w}×${h}`.padEnd(10), from);
await browser.close();
