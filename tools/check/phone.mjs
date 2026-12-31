// Грузится ли игра на телефоне: node tools/check/phone.mjs ["?drive&detail=4&touch"] [потолки памяти в МБ через запятую]
// Браузер запускается с потолком памяти на все свои процессы (tools/check/chrome-limited.sh): если игре нужно больше, система убивает вкладку,
// как это делает телефон. Печатает для каждого потолка: загрузилась или упала. Наименьший потолок, при котором грузится, — «сколько памяти нужно игре».
// Очередь браузеров занимается один раз, на первом запуске (замок держит этот же процесс).
// Числа относятся к этой машине (память видеокарты здесь считается частично): сравнивать до и после правки, а не с паспортом телефона.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const query = process.argv[2] ?? '?drive&detail=4&touch', limits = (process.argv[3] ?? '1400,1000,800,600').split(',').map(Number);
process.env.CHROME_REAL = process.env.CHROME ?? '/usr/bin/google-chrome'; process.env.CHROME = path.join(here, 'chrome-limited.sh');
const { launch, URL_BASE } = await import('./browser.mjs');
let failed = false;
for (const mb of limits) {
  process.env.GAME_MEM = mb + 'M'; let state = 'загрузилась', browser, t0 = Date.now();
  try {
    browser = await launch(); t0 = Date.now(); process.env.GAME_NO_QUEUE = '1'; // секундомер — после очереди: ожидание чужого браузера не загрузка
    const page = await browser.newPage({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.6, hasTouch: true, isMobile: true });
    let dead = false; page.on('crash', () => { dead = true; }); browser.on('disconnected', () => { dead = true; });
    await page.goto(URL_BASE + query, { timeout: 150000 });
    await Promise.race([page.waitForFunction('window.game', null, { timeout: 240000 }), new Promise((_, no) => { const t = setInterval(() => { if (dead) { clearInterval(t); no(new Error('упала')); } }, 500); })]);
    // после загрузки ещё десять секунд езды на месте: первые кадры отправляют всё в видеокарту
    for (let i = 0; i < 20 && !dead; i++) await new Promise((r) => setTimeout(r, 500));
    if (dead) throw new Error('упала'); const frames = await page.evaluate(() => game.renderer.info.render.frame); if (!(frames > 3)) state = 'загрузилась, но кадров нет';
  } catch (e) { state = /упала|crash|closed|Target/.test(String(e.message)) ? 'ВКЛАДКА УБИТА: памяти не хватило' : 'не загрузилась: ' + String(e.message).split('\n')[0].slice(0, 120); }
  if (state !== 'загрузилась' && mb === Math.max(...limits)) failed = true;
  console.log(`  потолок ${String(mb).padStart(5)} МБ: ${state} (${((Date.now() - t0) / 1000).toFixed(0)} с)`);
  await Promise.race([browser?.close().catch(() => {}), new Promise((r) => setTimeout(r, 5000))]);
}
// для npm run check:phone: неудача, если игра не загрузилась при самом большом из потолков
if (failed) console.log('\nИгра не помещается в память телефона: искать, что потяжелело (node tools/check/peak.mjs — память по этапам загрузки).');
process.exit(failed ? 1 : 0);
