// Кто выделяет память при загрузке: node tools/check/alloc.mjs ["?drive&detail=4&touch"]
// Выборочный учёт всех выделений в куче JS (вместе с уже выброшенным мусором) по функциям: мусор — это и время загрузки, и пик памяти.
import { launch, URL_BASE } from './browser.mjs';
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.6, hasTouch: true, isMobile: true });
const cdp = await page.context().newCDPSession(page);
await page.goto(URL_BASE + 'tex/grass_rough.jpg');
await cdp.send('HeapProfiler.enable');
await cdp.send('HeapProfiler.startSampling', { samplingInterval: 32768, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
await page.goto(URL_BASE + (process.argv[2] ?? '?drive&detail=4&touch'), { timeout: 150000 });
await page.waitForFunction('window.game', null, { timeout: 240000 }); await page.waitForTimeout(3000);
const { profile } = await cdp.send('HeapProfiler.stopSampling');
const by = new Map(); let total = 0;
const walk = (n, path) => { const f = n.callFrame, name = `${f.functionName || '(безымянная)'} ${f.url.split('/').pop().split('?')[0]}:${f.lineNumber + 1}`; if (n.selfSize) { total += n.selfSize; const e = by.get(name) ?? { self: 0, via: new Map() }; e.self += n.selfSize; const p = path.slice(-3).join(' < '); e.via.set(p, (e.via.get(p) ?? 0) + n.selfSize); by.set(name, e); } for (const c of n.children) walk(c, [...path, name]); };
walk(profile.head, []);
console.log('всего выделено в куче JS за загрузку:', (total / 1048576).toFixed(0), 'МБ');
for (const [k, e] of [...by].sort((a, b) => b[1].self - a[1].self).slice(0, 28)) { const via = [...e.via].sort((a, b) => b[1] - a[1])[0]; console.log((e.self / 1048576).toFixed(0).padStart(6), 'МБ', k.padEnd(44), '←', via[0].slice(0, 110)); }
await browser.close();
