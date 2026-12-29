// Замер поведения машины на ровном месте: разгон, тормозной путь, поворот, ручник, разворот — на сухой и мокрой дороге, с помощниками и без.
// node tools/check/car.mjs
import { launch, open } from './browser.mjs';
const browser = await launch(), page = await open(browser, '?drive&car=simple&detail=1');
const out = await page.evaluate(async () => {
  const { car, renderer } = game; renderer.setAnimationLoop(null);
  const H = 1 / 120, out = {}, ground = car.ground, was = car.assist; car.ground = null; // чистая физика, без стен и бордюров
  const go = (sec, input, each) => { for (let t = 0; t < sec; t += H) { car.update(H, { gas: 0, steer: 0, hand: false, ...input }); each?.(t); } };
  const fresh = (v = 0) => { car.place([0, 0], [0, 1]); car.v = v; }, deg = (r) => Math.round(r * 57.3), turned = () => deg(Math.atan2(Math.sin(car.heading), Math.cos(car.heading)));
  for (const [tag, wet, assist] of [['сухо, с помощниками', 0, true], ['сухо, без помощников', 0, false], ['мокро, с помощниками', 1, true], ['мокро, без помощников', 1, false]]) {
    car.assist = assist; const o = (out[tag] = {});
    fresh(); let t60 = 0, t100 = 0, gears = ''; go(45, { gas: 1, wet }, (t) => { if (!t60 && car.v >= 60 / 3.6) t60 = t; if (!t100 && car.v >= 100 / 3.6) { t100 = t; gears = `${car.gear}-я, ${Math.round(car.rpm)} об/мин`; } });
    o['разгон до 60 / до 100, с'] = [+t60.toFixed(1), +t100.toFixed(1)]; o['на 100 км/ч'] = gears; o['наибольшая, км/ч'] = Math.round(car.v * 3.6);
    for (const kmh of [60, 100]) { fresh(kmh / 3.6); let stop = 0; go(9, { gas: -1, wet }, () => { if (!stop && car.v < 0.05) stop = Math.hypot(car.x, car.z); }); o[`тормозной путь с ${kmh}, м`] = +stop.toFixed(1); }
    fresh(60 / 3.6); go(2, { gas: -1, steer: 1, wet }); o['тормоз и руль вправо на 60: повернула на °, ушла вбок на м'] = [-turned(), +(-car.x).toFixed(1)];
    for (const [name, smooth] of [['клавиша', false], ['ползунок до упора', true]]) {
      fresh(70 / 3.6); let lat = 0, slip = 0; go(3, { steer: 1, smooth, gas: 1, wet }, (t) => { if (t > 1) lat = Math.max(lat, Math.abs(car.v * car.yaw)); slip = Math.max(slip, Math.abs(car.slip)); });
      o[`поворот на 70, ${name}: боковое м/с², занос °, скорость после 3 с`] = [+lat.toFixed(1), deg(slip), Math.round(car.v * 3.6)];
    }
    fresh(50 / 3.6); let slip = 0; go(1.5, { steer: 1, hand: true, wet }, () => { slip = Math.max(slip, Math.abs(car.slip)); }); const a1 = -turned(), v1 = car.v; go(1.5, { wet });
    o['ручник и руль вправо на 50: занос °, развернуло на ° за 1,5 с, скорость км/ч, ещё через 1,5 с °'] = [deg(slip), a1, Math.round(v1 * 3.6), -turned()];
    fresh(90 / 3.6); slip = 0; go(1.2, { steer: 1, smooth: true, wet }); go(2.5, { steer: -1, smooth: true, wet }, () => { slip = Math.max(slip, Math.abs(car.slip)); }); o['переставка на 90 (вправо-влево без газа): занос °, скорость'] = [deg(slip), Math.round(car.v * 3.6)];
  }
  car.assist = true; fresh(); let minX = 0, maxX = 0; for (let t = 0; t < 40; t += H) { car.v = 2; car.update(H, { gas: 0, steer: 1, hand: false }); minX = Math.min(minX, car.x); maxX = Math.max(maxX, car.x); } out['круг разворота (по центру машины), м'] = +(maxX - minX).toFixed(1);
  fresh(); for (let t = 0; t < 6 - 1e-9; t += H) { car.v = 60 / 3.6; car.update(H, { gas: 1, steer: 0, hand: false }); } out['за 6 с на 60 км/ч пройдено, м'] = +Math.hypot(car.x, car.z).toFixed(1);
  fresh(60 / 3.6); go(3, {}); out['накат 3 с с 60, осталось км/ч'] = Math.round(car.v * 3.6);
  fresh(); go(3, { gas: -1 }); out['задний ход за 3 с, км/ч'] = Math.round(car.v * 3.6);
  car.assist = was; car.ground = ground; return out;
});
for (const [k, v] of Object.entries(out)) console.log(typeof v === 'object' && !Array.isArray(v) ? `\n${k}\n` + Object.entries(v).map(([a, b]) => `  ${a}: ${JSON.stringify(b)}`).join('\n') : `${k}: ${JSON.stringify(v)}`);
await browser.close(); process.exit(0);
