// Замер поведения машины на ровном месте: разгон, тормозной путь, поворот, ручник, бордюр — на сухой и мокрой дороге. node tools/check/car.mjs
import { launch, open } from './browser.mjs';
const browser = await launch(), page = await open(browser, '?drive&car=simple&detail=1');
const out = await page.evaluate(async () => {
  const { car, renderer } = game; renderer.setAnimationLoop(null);
  const H = 1 / 120, out = {}, ground = car.ground; car.ground = null; // чистая физика на ровном месте, без стен и бордюров
  const go = (sec, input, each) => { for (let t = 0; t < sec; t += H) { car.update(H, { gas: 0, steer: 0, hand: false, ...input }); each?.(t); } };
  const fresh = (v = 0) => { car.place([0, 0], [0, 1]); car.v = v; };
  for (const wet of [0, 1]) {
    const tag = wet ? 'мокро' : 'сухо';
    fresh(); let t60 = 0, t100 = 0, sit = 0; go(40, { gas: 1, wet }, (t) => { if (!t60 && car.v >= 60/3.6) t60 = t; if (!t100 && car.v >= 100/3.6) t100 = t; sit = Math.min(sit, car.body.pitch); });
    out[`${tag}: разгон до 60 / до 100, с; наибольшая, км/ч; присел, °`] = [+t60.toFixed(1), +t100.toFixed(1), Math.round(car.v * 3.6), +(sit * 57.3).toFixed(1)];
    fresh(60/3.6); let dive = 0, stop = 0; go(8, { gas: -1, wet }, (t) => { dive = Math.max(dive, car.body.pitch); if (!stop && car.v < 0.05) stop = Math.hypot(car.x, car.z); });
    const held = car.v; go(0.3, { wet }); go(2, { gas: -1, wet });
    out[`${tag}: тормозной путь с 60, м; клюнул, °; держим тормоз после остановки, м/с; нажали заново, м/с`] = [+stop.toFixed(1), +(dive * 57.3).toFixed(1), +held.toFixed(2), +car.v.toFixed(2)];
    fresh(60/3.6); let coast = 0; go(3, { wet }); out[`${tag}: накат 3 с с 60, осталось км/ч`] = Math.round(car.v * 3.6);
    for (const [name, smooth] of [['клавиша', false], ['ползунок до упора', true]]) {
      fresh(60/3.6); let lat = 0, roll = 0, slide = 0; go(2, { steer: 1, smooth, gas: 1, wet }, () => { lat = Math.max(lat, Math.abs(car.v * car.yaw)); roll = Math.min(roll, car.body.roll); slide = Math.max(slide, car.slide); });
      out[`${tag}: поворот на 60, ${name} — боковое м/с², крен °, скольжение 0…1, скорость после 2 с`] = [+lat.toFixed(1), +(roll * 57.3).toFixed(1), +slide.toFixed(2), Math.round(car.v * 3.6)];
    }
    fresh(50/3.6); let slip = 0; go(1.5, { steer: 1, hand: true, wet }, () => { slip = Math.max(slip, Math.abs(car.slip)); }); const v1 = car.v; go(1, { wet });
    out[`${tag}: ручник в повороте на 50 — занос °, скорость после 1,5 с км/ч, занос через 1 с после отпускания °`] = [Math.round(slip * 57.3), Math.round(v1 * 3.6), +(car.slip * 57.3).toFixed(1)];
  }
  // бордюр: правые колёса на 12 см выше
  car.ground = (x) => (x < -0.3 ? 0.12 : 0); fresh(8); let heave = 0, roll = 0; go(2, { gas: 1 }, () => { heave = Math.max(heave, car.body.heave); roll = Math.max(roll, Math.abs(car.body.roll)); });
  out['правые колёса на бордюре: кузов поднялся см, крен °, колёс вне дороги'] = [+(heave * 100).toFixed(1), +(roll * 57.3).toFixed(1), car.off];
  car.ground = ground; return out;
});
console.log(JSON.stringify(out).replace(/,"/g, '\n"').replace(/[{}]/g, '')); await browser.close(); process.exit(0);
