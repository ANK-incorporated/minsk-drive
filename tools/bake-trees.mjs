// Снимки деревьев для дали: node tools/bake-trees.mjs → public/models/trees/far.webp
// Снимаются с самих моделей (portraits() в src/trees.ts). Запускать, когда меняются деревья; нужен локальный сервер на 5199.
import fs from 'node:fs';
import { launch, URL_BASE } from './check/browser.mjs';
const b = await launch(), p = await b.newPage(); p.on('console', (m) => m.type() === 'error' && console.log(m.text().slice(0, 300)));
// Страница без игры: иначе вместе со снимками строился бы весь город
await p.goto(URL_BASE + 'models/trees/linden.json');
const url = await p.evaluate(async (base) => (await import(/* @vite-ignore */ base + 'src/trees.ts')).portraits(), URL_BASE);
fs.writeFileSync('public/models/trees/far.webp', Buffer.from(url.split(',')[1], 'base64')); console.log('far.webp', Math.round(fs.statSync('public/models/trees/far.webp').size / 1024), 'КБ'); await b.close(); process.exit(0);
