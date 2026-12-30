// Участки сети числами (оси, таблицы краёв) в JSON — для сверки со схемой и снимками: node tools/survey/sections-dump.mjs <файл.json>
import fs from 'node:fs';
import { launch, open } from '../check/browser.mjs';
const browser = await launch(), page = await open(browser, '?drive&car=simple&roads');
const data = await page.evaluate(() => game.SECTIONS.map((s) => ({ id: s.id, ref: s.ref, zero: s.zero, kerb: s.kerb, surface: s.surface })));
await browser.close(); fs.writeFileSync(process.argv[2], JSON.stringify(data)); console.log(data.length, 'участков');
