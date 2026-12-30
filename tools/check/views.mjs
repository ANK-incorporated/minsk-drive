// Несколько снимков свободной камерой за одну загрузку игры:
//   node tools/check/views.mjs "?параметры" <папка/начало-имени> "x,y,z,tx,ty,tz" ["x,y,z,tx,ty,tz" …]
// y и ty — высота над землёй в этих точках. Файлы: <начало>-1.png, <начало>-2.png, …
import { launch, open } from './browser.mjs';
const [query, stem, ...cams] = process.argv.slice(2);
if (!cams.length) { console.error('Нужны параметры, начало имени и хотя бы одна камера'); process.exit(2); }
const browser = await launch(), page = await open(browser, query);
await page.waitForTimeout(5000);
for (const [i, cam] of cams.entries()) {
  for (let attempt = 0; attempt < 4; attempt++) {
    await page.waitForFunction('window.game', null, { timeout: 150000 }); await page.evaluate(() => { window.__shot = 1; });
    await page.evaluate((v) => { const [x, y, z, tx, ty, tz] = v.split(',').map(Number);
      game.orbit.minDistance = 0.5; game.orbit.target.set(tx, ty + game.groundAt(tx, tz), tz); game.camera.position.set(x, y + game.groundAt(x, z), z); game.orbit.update(); }, cam);
    await page.waitForTimeout(2500);
    if (await page.evaluate(() => window.__shot === 1 && !!window.game).catch(() => false)) break;
    console.warn('Страница перезагрузилась во время съёмки — повтор');
  }
  await page.screenshot({ path: `${stem}-${i + 1}.png` });
}
if (page.problems.length) console.warn('Ошибки: ' + page.problems.join(' | '));
await browser.close();
