// Проверка правил и физики в настоящем браузере: npm run check
// Проходит все светофоры на красный и на зелёный, превышение скорости, встречную полосу, столкновение со стеной.
import { launch, open } from './browser.mjs';

const browser = await launch(), page = await open(browser, '?drive&car=simple');
const out = await page.evaluate(async () => {
  const { car, map, signals, rules, step, keys, renderer } = game; renderer.setAnimationLoop(null);
  const out = {}, H = 1/120, toast = () => document.querySelector('#toast').textContent;
  const run = (sec, f) => { for (let t = 0; t < sec; t += H) { f?.(); step(H); } };
  const fresh = () => { rules.reset(); rules.count = 0; rules.quiet = {}; document.querySelector('#toast').textContent = ''; };
  // Разгон до 60 и тормозной путь
  const r = map.roads.filter(r => r.cls === 5 && r.oneway && !r.round).filter(r => r.pts.every(q => q[0] > map.bounds[0]+5 && q[0] < map.bounds[2]-5 && q[1] > map.bounds[1]+5 && q[1] < map.bounds[3]-5)).map(r => { let L = 0; for (let i = 1; i < r.pts.length; i++) L = Math.max(L, Math.hypot(r.pts[i][0]-r.pts[i-1][0], r.pts[i][1]-r.pts[i-1][1])); return { r, L }; }).sort((a, b) => b.L - a.L)[0];
  let k = 1, bl = 0; r.r.pts.forEach((q, i) => { if (i) { const l = Math.hypot(q[0]-r.r.pts[i-1][0], q[1]-r.r.pts[i-1][1]); if (l > bl) { bl = l; k = i; } } });
  const a = r.r.pts[k-1], c = r.r.pts[k], d = [(c[0]-a[0])/bl, (c[1]-a[1])/bl]; out.street = [r.r.name, r.L | 0];
  car.place([a[0]+d[0]*5, a[1]+d[1]*5], d); fresh(); keys.add('KeyW'); let t = 0; while (car.v < 60/3.6 && t < 20) { step(H); t += H; } out.to60 = +t.toFixed(1); keys.clear();
  const s0 = [car.x, car.z]; keys.add('KeyS'); while (car.v > 0.2) step(H); keys.clear(); out.brake60 = +Math.hypot(car.x-s0[0], car.z-s0[1]).toFixed(1); out.normalCount = rules.count;
  // Поворот: направо должно увеличивать смещение вправо
  car.place([a[0]+d[0]*20, a[1]+d[1]*20], d); car.v = 8; keys.add('KeyD'); run(0.7); keys.clear(); out.rightTurn = +((car.z-a[1])*d[0]-(car.x-a[0])*d[1]).toFixed(2);
  car.place([a[0]+d[0]*bl*.3, a[1]+d[1]*bl*.3], d); fresh(); run(1.5, () => car.v = 24); out.speed = [rules.count, toast()];
  car.place([a[0]+d[0]*bl*.6, a[1]+d[1]*bl*.6], [-d[0], -d[1]]); fresh(); run(1.5, () => car.v = 8); out.wrong = [rules.count, toast()];
  // Каждый светофор: на красный — нарушение, на зелёный — нет
  const res = { redOk: 0, greenOk: 0, bad: [] };
  for (const s of map.signals) for (const want of ['red', 'green']) {
    let g = 0; signals.time = 0; while (!(signals.state(s) === want) && g++ < 2000) signals.time += 0.1; signals.time += 0.3;
    const o = s.oneway ? 0 : s.w / 4; car.place([s.p[0]-s.d[0]*10-s.d[1]*o, s.p[1]-s.d[1]*10+s.d[0]*o], s.d); fresh(); let red = 0;
    const st = []; run(1.2, () => { car.v = 8; if (toast().includes('красный')) red = 1; });
    if ((want === 'red') === !!red) res[want + 'Ok']++; else res.bad.push([want, s.p, toast()]);
  }
  out.signals = res; out.total = map.signals.length;
  // Линии на участке модели проспекта (у моста): осевая проходит через (221.64, −116.33), по ходу (0.756, −0.655), вправо (0.655, 0.756)
  const A = [221.64, -116.33], D = [0.756, -0.655], N = [0.655, 0.756], at = (o) => [A[0] + N[0] * o, A[1] + N[1] * o];
  const cross = (from, to) => { car.place(at(from), [N[0] * Math.sign(to - from) * 0.5 + D[0], N[1] * Math.sign(to - from) * 0.5 + D[1]].map((v, i, a) => v / Math.hypot(a[0], a[1]))); fresh(); let seen = ''; run(2.2, () => { car.v = 6; if (toast()) seen = toast(); }); return seen; };
  out.lineDouble = cross(1.7, -2.5); out.lineDash = cross(1.7, 5); out.lineBus = cross(7.5, 10.5);
  // Полоса для маршрутных ТС на том же участке: за мостом линия глухая (едем 40 м по полосе и по соседней общей; путь s — от юго-западного конца моста), а перед площадью — линия 1.11 (s 174…262), там заезд разрешён
  const along = (s, o, len) => { const P = game.SECTIONS.find((q) => q.id === 'prospekt-cirk-pobedy'), R = P.ref.slice(P.zero ?? 0); let i = 1, t = s; for (; i < R.length - 1; i++) { const l = Math.hypot(R[i][0] - R[i - 1][0], R[i][1] - R[i - 1][1]); if (t <= l) break; t -= l; } const a = R[i - 1], b = R[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]), e = [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; car.place([a[0] + e[0] * t - e[1] * o, a[1] + e[1] * t + e[0] * o], e); fresh(); let seen = ''; run(len / 10, () => { car.v = 10; if (toast()) seen = toast(); }); return seen; };
  out.busDrive = along(90, 10.3, 40); out.busNear = along(90, 7.5, 40); out.busTurn = along(190, 10.3, 60);
  // Стрелки на полосах: подъезд проспекта к Янки Купалы с запада, вторая полоса от осевой — «только прямо» (o = 4,95), первая — «налево» (o = 2,05).
  // Прямо через перекрёсток — без нарушения; налево со второй полосы — нарушение; налево с первой — нет. Поворот задаётся переносом машины на выезд к северу.
  {
    const P = game.SECTIONS.find((q) => q.id === 'prospekt-engelsa-kupaly'), a = P.ref[P.ref.length - 2], b = P.ref[P.ref.length - 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), e = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    const from = (o) => { car.place([b[0] - e[0] * 17 - e[1] * o, b[1] - e[1] * 17 + e[0] * o], e); fresh(); }, seen = new Set(), watch = () => { car.v = 9; if (toast()) seen.add(toast()); };
    const left = [e[1], -e[0]], found = () => [...seen].filter((t) => /разметка разрешает|крайней левой/.test(t)).join(' | ');
    const turnLeft = () => { run(2.6, watch); car.place([b[0] + e[0] * 10 + left[0] * 4, b[1] + e[1] * 10 + left[1] * 4], left); run(4, watch); };
    from(4.95); run(7, watch); out.straight = found(); seen.clear();
    from(4.95); turnLeft(); out.wrongLeft = found(); seen.clear();
    from(2.05); turnLeft(); out.rightLeft = found(); seen.clear();
  }
  // Знак 4.1.4 «Движение прямо или направо» на подъезде проспекта к Янки Купалы с востока: налево — нарушение по знаку, прямо — нет
  {
    const P = game.SECTIONS.find((q) => q.id === 'prospekt-kupaly-cirk'), b = P.ref[0], c = P.ref[1], L = Math.hypot(c[0] - b[0], c[1] - b[1]), e = [(b[0] - c[0]) / L, (b[1] - c[1]) / L], left = [e[1], -e[0]];
    const seen = new Set(), watch = () => { car.v = 9; if (toast()) seen.add(toast()); }, found = () => [...seen].filter((t) => /вопреки знаку|разметка разрешает/.test(t)).join(' | ');
    const from = () => { car.place([b[0] - e[0] * 17 + left[0] * 1.75, b[1] - e[1] * 17 + left[1] * 1.75], e); fresh(); };
    from(); run(7, watch); out.signStraight = found(); seen.clear();
    from(); run(2.6, watch); car.place([b[0] + e[0] * 10 + left[0] * 4, b[1] + e[1] * 10 + left[1] * 4], left); run(4, watch); out.signLeft = found(); seen.clear();
  }
  // Знак 3.18.1 на Фрунзе (курс 327°) у проезда дома 38: контур перекрёстка начинается за 35 м до столба — знак должен читаться; направо в проезд — нарушение
  {
    const t = (327 * Math.PI) / 180, g = (rules.signs ?? []).find((q) => q.name === 'Поворот направо запрещён' && Math.hypot(q.d[0] - Math.sin(t), q.d[1] + Math.cos(t)) < 0.05);
    if (!g) out.signRight = 'знак не найден'; else {
      const d = g.d, right = [-d[1], d[0]], seen = new Set(), watch = () => { car.v = 9; if (toast()) seen.add(toast()); };
      car.place([g.p[0] - d[0] * 45 - right[0] * 5, g.p[1] - d[1] * 45 - right[1] * 5], d); fresh(); run(4, watch);
      car.place([g.p[0] + right[0] * 6 + d[0] * 3, g.p[1] + right[1] * 6 + d[1] * 3], right); run(3, watch); out.signRight = [...seen].filter((q) => /вопреки знаку/.test(q)).join(' | ');
    }
  }
  // Закрытые въезды (знаки 3.1 и 3.2): через каждый поперечник едем курсом знака — нарушение; навстречу (выезд из-под знака) — нет
  {
    car.v = 1; step(H); const gates = rules.gates ?? [], res = { n: gates.length, in: 0, out: 0, bad: [] };
    for (const g of gates) for (const way of [1, -1]) {
      // знак с двух сторон одного столба закрывает проезд в обе стороны: «выезда» у такого поперечника нет
      if (way === -1 && gates.some((q) => q !== g && Math.hypot(q.post[0] - g.post[0], q.post[1] - g.post[1]) < 1 && q.d[0] * g.d[0] + q.d[1] * g.d[1] < -0.8)) { res.out++; continue; }
      const m = [(g.a[0] + g.b[0]) / 2, (g.a[1] + g.b[1]) / 2], e = [g.d[0] * way, g.d[1] * way]; car.place([m[0] - e[0] * 7, m[1] - e[1] * 7], e); fresh(); let seen = 0;
      run(2.2, () => { car.v = 6; if (/Въезд под знак/.test(toast())) seen = 1; });
      if (way === 1 ? seen : !seen) res[way === 1 ? 'in' : 'out']++; else res.bad.push([way, g.post]);
    }
    out.gates = res;
  }
  // Согласованность: в группе не горит зелёный обеим фазам сразу
  let conflict = 0; for (let t = 0; t < 60; t += 0.5) { signals.time = t; const m = {}; for (const s of map.signals) if (['green','blink','yellow'].includes(signals.state(s))) (m[s.g] ??= new Set()).add(s.phase); conflict += Object.values(m).filter(x => x.size > 1).length; } out.conflict = conflict;
  // Столкновение: в стену самого длинного здания
  let best; for (const w of map.buildings) if (w.min === 0 && w.h > 10) w.outer.forEach((p, i) => { const q = w.outer[(i+1)%w.outer.length], l = Math.hypot(q[0]-p[0], q[1]-p[1]); if (!best || l > best.l) best = { p, q, l }; });
  const dx = (best.q[0]-best.p[0])/best.l, dz = (best.q[1]-best.p[1])/best.l, m = [(best.p[0]+best.q[0])/2, (best.p[1]+best.q[1])/2];
  car.place([m[0]+dz*12, m[1]-dx*12], [-dz, dx]); fresh(); run(2, () => { if (rules.count === 0 || !toast().includes('Столк')) car.v = 12; }); out.crash = [toast(), 'расстояние до стены', +((car.x-m[0])*dz-(car.z-m[1])*dx).toFixed(2)];
  return out; });
await browser.close();

const fails = [];
const want = (ok, text) => { console.log((ok ? '  ок   ' : '  СБОЙ ') + text); if (!ok) fails.push(text); };
want(out.signals.redOk === out.total, `проезд на красный даёт нарушение: ${out.signals.redOk} из ${out.total} светофоров`);
want(out.signals.greenOk === out.total, `проезд на зелёный не даёт нарушения: ${out.signals.greenOk} из ${out.total}`);
want(out.conflict === 0, 'пересекающимся направлениям не горит зелёный одновременно');
want(out.normalCount === 0, 'спокойная езда с разгоном и торможением не даёт нарушений');
want(/Превышение/.test(out.speed[1]), 'превышение скорости замечено: ' + out.speed[1]);
want(/встречной/.test(out.wrong[1]), 'движение по встречной полосе замечено');
want(/Столкновение/.test(out.crash[0]), 'столкновение со зданием замечено');
want(/двойной сплошной/.test(out.lineDouble), 'пересечение двойной сплошной замечено: ' + out.lineDouble);
want(out.lineDash === '', 'смена полосы через прерывистую линию — не нарушение' + (out.lineDash ? ': ' + out.lineDash : ''));
want(/Пересечение.*маршрутных/.test(out.lineBus), 'пересечение сплошной у полосы маршрутных ТС замечено: ' + out.lineBus);
want(/Движение по полосе/.test(out.busDrive), 'движение по полосе маршрутных ТС замечено: ' + out.busDrive);
want(out.busNear === '', 'езда по соседней общей полосе — не нарушение' + (out.busNear ? ': ' + out.busNear : ''));
want(out.busTurn === '', 'заезд на полосу через прерывистую для поворота — не нарушение' + (out.busTurn ? ': ' + out.busTurn : ''));
want(out.straight === '', 'прямо с полосы «только прямо» — не нарушение' + (out.straight ? ': ' + out.straight : ''));
want(/Поворот налево с полосы/.test(out.wrongLeft), 'поворот налево с полосы «только прямо» замечен: ' + out.wrongLeft);
want(out.rightLeft === '', 'поворот налево с полосы «налево» — не нарушение' + (out.rightLeft ? ': ' + out.rightLeft : ''));
want(out.gates.n > 10 && out.gates.in === out.gates.n, `въезд под знаки 3.1 и 3.2 замечен: ${out.gates.in} из ${out.gates.n}` + (out.gates.bad.length ? ' ' + JSON.stringify(out.gates.bad) : ''));
want(out.gates.out === out.gates.n, `выезд из-под этих знаков — не нарушение: ${out.gates.out} из ${out.gates.n}`);
want(out.signStraight === '', 'прямо при знаке «Движение прямо или направо» — не нарушение' + (out.signStraight ? ': ' + out.signStraight : ''));
want(/вопреки знаку/.test(out.signLeft), 'поворот налево вопреки знаку замечен: ' + out.signLeft);
want(/Поворот направо вопреки знаку/.test(out.signRight), 'поворот направо под знак 3.18.1 в большом контуре замечен: ' + out.signRight);
want(out.rightTurn > 0.3, 'руль вправо уводит машину вправо');
want(out.to60 > 2 && out.to60 < 12, `разгон до 60 км/ч за ${out.to60} с`);
want(out.brake60 > 5 && out.brake60 < 40, `тормозной путь с 60 км/ч: ${out.brake60} м`);
want(page.problems.length === 0, 'нет ошибок страницы и шейдеров' + (page.problems.length ? ': ' + page.problems.join(' | ') : ''));
console.log(fails.length ? `\nНе прошло: ${fails.length}` : '\nВсе проверки прошли');
process.exit(fails.length ? 1 : 0);
