// Снимок игры: node tools/check/shot.mjs <файл.png> "<параметры адреса>" [секунд ждать]
// Свободная камера: 4-й аргумент "x,y,z,tx,ty,tz" (откуда и куда смотреть), работает без drive
// Пример: node tools/check/shot.mjs /tmp/a.png "?drive&x=300&z=-200&h=2.2&time=night&view=1"
// Параметры: drive, x, z, h (курс), view (0 сзади, 1 из салона, 2 сверху), time (day|sunset|night), wet, q (low|medium|high), car=simple, place
import { launch, open } from './browser.mjs';

const [file, query = '?drive', wait = '3', cam] = process.argv.slice(2);
if (!file) { console.error('Укажите файл для снимка'); process.exit(2); }
const browser = await launch(), page = await open(browser, query);
// Подробная машина догружается после старта: ждём её, если она не отключена
if (!/car=simple/.test(query)) await page.waitForFunction(() => game.car.cabin !== null, null, { timeout: 120000 }).catch(() => console.warn('Подробная модель машины не загрузилась'));
// Свободная камера (только в режиме обзора, без drive): "x,y,z,tx,ty,tz" — откуда и куда смотреть; y — высота над землёй в этих точках
// Если другая сессия в это время сохранила файл, сервер перезагружает страницу и в кадр попадает экран загрузки:
// ставим метку и, если она пропала за время ожидания, ждём игру и повторяем
for (let attempt = 0; attempt < 4; attempt++) {
  await page.waitForFunction('window.game', null, { timeout: 150000 });
  await page.evaluate(() => { window.__shot = 1; });
  if (cam) await page.evaluate((v) => { const [x, y, z, tx, ty, tz] = v.split(",").map(Number);
    game.orbit.minDistance = 0.5; game.orbit.target.set(tx, ty + game.groundAt(tx, tz), tz); game.camera.position.set(x, y + game.groundAt(x, z), z); game.orbit.update(); }, cam);
  await page.waitForTimeout(Number(wait) * 1000);
  if (await page.evaluate(() => window.__shot === 1 && !!window.game).catch(() => false)) break;
  console.warn('Страница перезагрузилась во время съёмки — повтор');
}
await page.screenshot({ path: file });
if (page.problems.length) console.warn('Ошибки: ' + page.problems.join(' | '));
await browser.close();
