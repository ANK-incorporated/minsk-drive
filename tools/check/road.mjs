// Проверка дороги: npm run check:road  (нужен сервер на порту 5199)
// Находит всё, что стоит на проезжей части: бордюры, столбы, знаки, светофоры, остановки, скамейки, деревья, входы в метро.
// Глубина — на сколько метров предмет зашёл за край дороги. С ключом --strict завершается ошибкой, если находки есть.
import { launch, open } from './browser.mjs';

const browser = await launch(), page = await open(browser, '?drive&car=simple&audit');
const found = await page.evaluate(() => game.audit());
await browser.close();

const by = {}; for (const f of found) (by[f.kind] ??= []).push(f);
const names = { node: 'конец участка не совпал с узлом (глубина — расхождение, м)', yellow: 'жёлтая линия далеко от бордюра', jog: 'разрыв или ступенька бордюра (глубина — величина ступеньки, м)', cross: 'бордюр пересекает другой бордюр', mark: 'разметка вне асфальта (глубина — на сколько метров за краем)', kerb: 'бордюр', lamp: 'фонарь', sign: 'знак', signal: 'светофор', stop: 'остановка', bench: 'скамейка', tree: 'дерево', metro: 'вход в метро' };
for (const [kind, list] of Object.entries(by)) {
  list.sort((a, b) => b.depth - a.depth);
  console.log(['mark', 'cross', 'jog', 'yellow', 'node'].includes(kind) ? `${names[kind]}: ${list.length} мест` : `${names[kind] ?? kind}: ${list.length} на проезжей части`);
  for (const f of list.slice(0, process.env.ALL ? 999 : 12)) console.log(`    x ${f.x}  z ${f.z}  глубина ${f.depth} м`);
  if (list.length > 12 && !process.env.ALL) console.log(`    … и ещё ${list.length - 12}`);
}
console.log(found.length ? `\nВсего находок: ${found.length}` : 'На проезжей части ничего не стоит, вся разметка на асфальте');
if (page.problems.length) console.log('Ошибки страницы: ' + page.problems.join(' | '));
process.exit(process.argv.includes('--strict') && found.length ? 1 : 0);
