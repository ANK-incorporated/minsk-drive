// Пик памяти при загрузке: node tools/check/peak.mjs ["?drive&detail=4&touch" …]
// Каждые полсекунды снимает память страницы (куча JS и буферы массивов) и память процессов браузера (страница и видеокарта, по /proc).
// Телефон закрывает вкладку по пику, а не по тому, что осталось после загрузки, — поэтому мерить нужно именно его.
import fs from 'node:fs';
import { execSync } from 'node:child_process';
import { launch, URL_BASE } from './browser.mjs';

const sets = process.argv.slice(2); if (!sets.length) sets.push('?drive&detail=4&touch');
const rss = (kind) => { // сумма памяти процессов браузера этого вида, МБ
  let sum = 0;
  for (const line of execSync(`ps -eo pid,rss,args | grep -- "--type=${kind}" | grep -v grep || true`).toString().split('\n')) { const m = line.trim().match(/^(\d+)\s+(\d+)\s/); if (m && line.includes('playwright')) sum += Number(m[2]) / 1024; }
  return sum;
};
const browser = await launch();
for (const query of sets) {
  const page = await browser.newPage({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.6, hasTouch: true, isMobile: true });
  const cdp = await page.context().newCDPSession(page); await cdp.send('Performance.enable');
  const base = { page: rss('renderer'), gpu: rss('gpu-process') };
  let peak = { heap: 0, buffers: 0, page: 0, gpu: 0, at: 0 }, done = false; const t0 = Date.now(), trace = [];
  // память процессов снимается по таймеру сама по себе: страница во время постройки города занята и на вопросы не отвечает
  const all = () => { let sum = 0; for (const line of execSync('ps -eo rss,args | grep playwright_chromiumdev | grep -v grep || true').toString().split('\n')) { const m = line.trim().match(/^(\d+)\s/); if (m) sum += Number(m[1]) / 1024; } return sum; };
  const timer = setInterval(() => { const p = rss('renderer') - base.page, g = rss('gpu-process') - base.gpu, t = (Date.now() - t0) / 1000, whole = all(); trace.push([t, 0, 0, p, g, whole]); if (p > peak.page) peak = { ...peak, page: p, at: t }; peak.gpu = Math.max(peak.gpu, g); peak.all = Math.max(peak.all ?? 0, whole); }, 500);
  const poll = (async () => { while (!done) {
    try { const h = await cdp.send('Runtime.getHeapUsage'); peak.heap = Math.max(peak.heap, h.usedSize / 1048576); peak.buffers = Math.max(peak.buffers, (h.backingStorageSize ?? 0) / 1048576); } catch { /* страница занята — следующий раз */ }
    await new Promise((r) => setTimeout(r, 500)); } clearInterval(timer); })();
  // этапы загрузки — по надписи на полосе загрузки
  let seenStage = ''; await page.exposeFunction('__stage', (name) => { if (name && name !== seenStage) { seenStage = name; trace.push([(Date.now() - t0) / 1000, name]); } });
  await page.addInitScript(() => { new MutationObserver(() => window.__stage(document.querySelector('#load-text')?.textContent ?? '')).observe(document, { subtree: true, childList: true, characterData: true }); });
  const problems = []; page.on('pageerror', (e) => problems.push(e.message)); page.on('crash', () => problems.push('ВКЛАДКА УПАЛА'));
  await page.goto(URL_BASE + query, { timeout: 150000 }).catch((e) => problems.push(e.message));
  await page.waitForFunction('window.game', null, { timeout: 240000 }).catch((e) => problems.push(e.message));
  const load = (Date.now() - t0) / 1000; await page.waitForTimeout(8000); done = true; await poll;
  // что остаётся, если заставить страницу выбросить мусор: это настоящая постоянная память
  await cdp.send('HeapProfiler.collectGarbage'); await page.waitForTimeout(1500); await cdp.send('HeapProfiler.collectGarbage'); await page.waitForTimeout(1500);
  const kept = await cdp.send('Runtime.getHeapUsage'), keptPage = rss('renderer') - base.page;
  const last = trace.filter((r) => r.length > 2).pop() ?? [0, 0, 0, 0, 0, 0], now = await cdp.send('Runtime.getHeapUsage').catch(() => ({ usedSize: 0 }));
  console.log(`\n${query}\n  загрузка ${load.toFixed(1)} с`);
  console.log(`  пик: все процессы браузера ${peak.all.toFixed(0)} МБ; страница ${peak.page.toFixed(0)} МБ (на ${peak.at.toFixed(0)}-й секунде), куча JS ${peak.heap.toFixed(0)} МБ, буферы массивов ${peak.buffers.toFixed(0)} МБ, процесс видеокарты ${peak.gpu.toFixed(0)} МБ`);
  console.log(`  после загрузки: все процессы ${last[5].toFixed(0)} МБ, страница ${last[3].toFixed(0)} МБ (куча JS ${(now.usedSize / 1048576).toFixed(0)} МБ, буферы массивов ${((now.backingStorageSize ?? 0) / 1048576).toFixed(0)} МБ), видеокарта ${last[4].toFixed(0)} МБ`);
  console.log(`  после уборки мусора: страница ${keptPage.toFixed(0)} МБ, куча ${(kept.usedSize / 1048576).toFixed(0)} МБ, буферы ${((kept.backingStorageSize ?? 0) / 1048576).toFixed(0)} МБ`);
  if (process.env.TRACE) for (const r of trace) console.log(r.length === 2 ? `   ${r[0].toFixed(1).padStart(6)} ${r[1]}` : `   ${r[0].toFixed(1).padStart(6)} страница ${r[3].toFixed(0).padStart(5)} видеокарта ${r[4].toFixed(0).padStart(5)} всё ${r[5].toFixed(0).padStart(5)}`);
  if (problems.length) console.log('  ошибки: ' + problems.join(' | '));
  await page.close();
}
await browser.close();
