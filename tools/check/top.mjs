// Чистый вид строго сверху, без сетки и кнопок — показать владельцу: node tools/check/top.mjs "?detail=4&car=simple" <папка> имя:x0,z0,x1,z1[:метров на точку] …
import fs from 'node:fs';
import { launch, open } from './browser.mjs';
const [query, dir, ...jobs] = process.argv.slice(2); fs.mkdirSync(dir, { recursive: true });
const browser = await launch(), page = await open(browser, query, { width: 1280, height: 720 });
await page.addStyleTag({ content: 'body > :not(canvas){display:none!important}' });
for (const job of jobs) {
  const [name, coords, scale = '0.15'] = job.split(':'), box = coords.split(',').map(Number), [x0, z0, x1, z1] = box, PX = Number(scale);
  await page.setViewportSize({ width: Math.round((x1 - x0) / PX), height: Math.round((z1 - z0) / PX) }); await page.evaluate((b) => game.setPlan(b), box); await page.waitForTimeout(2500);
  await page.screenshot({ path: `${dir}/${name}.jpg`, quality: 88 }); await page.evaluate(() => game.setPlan(null)); console.log(`${dir}/${name}.jpg`);
}
await browser.close();
