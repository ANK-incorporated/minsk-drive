import * as THREE from 'three';
import type { Mesher } from './geom';
import type { V2 } from './types';

// Цветные полосы на плитке тротуаров проспекта: красная, жёлтая рельефная для незрячих, жёлтые площадки под фонарями.
// Отступы — метры от грани бордюра наружу, s — путь участка сети. Замер по панорамам 2026 года, развёрнутым в вид сверху
// (references/zamery/prospekt-trotuar.md): поперёк ± 0,2 м, концы полос вдоль улицы ± 2 м, если не сказано иначе.
// Кладутся в тот же слой, что и серая плитка (вызов в src/city.ts перед layer), поэтому лишней отрисовки не дают.
// Новый квартал — новая запись в WALKS, только после того, как он посмотрен на панораме.
type Side = 'left' | 'right';
type At = (id: string, s: number, side: Side, offset: number) => V2;
type Tone = 'red' | 'worn' | 'yellow' | 'white';
/** Полоса: цвет, путь от и до, отступ от и до. */
type Stripe = [tone: Tone, from: number, to: number, near: number, far: number];
interface Walk { id: string; side: Side; stripes: Stripe[]; /** жёлтые площадки: s фонарей и отступы площадки */ lamps: number[]; pad: [near: number, far: number];
  /** красные квадратные рамки на пешеходной половине: путь от и до, середина любой из них */ squares?: [from: number, to: number, centre: number][];
  /** велосипед между двумя стрелками на велодорожке: путь */ bikes?: number[] }

const TONE: Record<Tone, THREE.Color> = { red: new THREE.Color('#bb8076'), worn: new THREE.Color('#b8958d'), yellow: new THREE.Color('#d9ae62'), white: new THREE.Color('#ffffff') };
const PAD = 1.45; // половина площадки вдоль улицы
const SQUARE = 4.15; // шаг красных квадратов вдоль улицы
const WALKS: Walk[] = [
  {
    // У Октябрьской площади полос нет: красная начинается у крайнего фонаря, жёлтая — за входом в переход
    id: 'prospekt-engelsa-kupaly', side: 'left', pad: [0.35, 3.25], lamps: [185.3, 212.6, 247.7, 281.1, 312.6, 343.8, 379.7, 405],
    stripes: [['red', 183.5, 427.14, 3.6, 4.5], ['yellow', 205, 427.14, 6.1, 6.6], ['red', 210, 299, 9.9, 10.2]],
  },
  {
    // Полоса у самого бордюра — остановка; её концы взяты по зигзагу разметки, ± 3 м
    id: 'prospekt-engelsa-kupaly', side: 'right', pad: [0.45, 3.35], lamps: [185.4, 212.6, 247.7, 281.1, 312.6, 343.8, 379.7, 405],
    stripes: [['red', 0, 427.14, 3.65, 4.55], ['yellow', 0, 427.14, 6.3, 6.8], ['yellow', 150.5, 181, 0.6, 1.35], ['red', 210, 299, 9.3, 9.6]],
  },
  {
    id: 'prospekt-lenina-engelsa', side: 'left', pad: [0.35, 3.1], lamps: [27.5, 63.8, 96.6], stripes: [['red', 0, 127, 3.25, 4.05]],
  },
  {
    id: 'prospekt-lenina-engelsa', side: 'right', pad: [0.35, 3.1], lamps: [28, 63.5, 96], stripes: [['red', 0, 127, 3.25, 4.05]],
  },
  {
    // От угла парка до цветника плитка у самого бордюра с двумя тонкими красными линиями; дальше за цветником велодорожка, белая линия и квадраты
    id: 'prospekt-kupaly-cirk', side: 'left', pad: [0, 0], lamps: [], squares: [[90.6, 234, 98.3]], bikes: [208, 168.7, 128.8],
    stripes: [['red', 26, 93, 0.6, 0.7], ['red', 26, 93, 2.9, 3], ['white', 90.6, 234.07, 4.75, 4.85]],
  },
  {
    // Красная полоса у бордюра — остановка (концы по зигзагу разметки). Белая линия прервана у проезда к дому за цирком (s 198…220)
    id: 'prospekt-kupaly-cirk', side: 'right', pad: [0, 0], lamps: [], squares: [[66, 197, 99.9], [222, 234, 99.9]], bikes: [195 - 39.5, 116, 76.5],
    stripes: [['red', 7.9, 44.9, 0.5, 1.9], ['red', 62, 120.5, 0.6, 0.7], ['red', 62, 120.5, 2.9, 3], ['white', 66, 198, 4.8, 4.9], ['white', 220.5, 234.07, 4.8, 4.9]],
  },
  {
    // Западнее моста — то же, что у цирка; восточнее — схема остального проспекта, начинается у s 81
    id: 'prospekt-cirk-pobedy', side: 'left', pad: [0.35, 3.25], lamps: [96.4, 128.2, 164.1, 199.9, 239.8], squares: [[-116.1, -32, -98.6]], bikes: [-102.9, -63.4],
    stripes: [['white', -116.1, -32, 4.75, 4.85], ['red', 70, 81, 0.6, 0.7], ['red', 70, 81, 2.85, 2.95], ['red', 81, 160, 3.45, 4.3], ['yellow', 81, 160, 5.8, 6.3], ['red', 81, 160, 9.8, 10.6],
      ['red', 172, 262.08, 3.45, 4.3], ['yellow', 172, 262.08, 5.8, 6.3], ['yellow', 197.7, 238.6, 0.4, 1.15]],
  },
  {
    id: 'prospekt-cirk-pobedy', side: 'right', pad: [0.35, 3.25], lamps: [96.4, 128.2, 165.6, 200.2, 240.6], squares: [[-116.1, -34, -101.1]], bikes: [-93, -53.5],
    stripes: [['white', -116.1, -34, 4.8, 4.9], ['red', 81, 160, 3.45, 4.3], ['yellow', 81, 160, 5.8, 6.3], ['red', 172, 262.08, 3.45, 4.3], ['yellow', 172, 262.08, 5.8, 6.3], ['yellow', 202.8, 240.9, 0.4, 1.15]],
  },
  {
    // Красная прервана у спусков в переход: они стоят прямо на ней
    id: 'prospekt-pobedy-sv', side: 'left', pad: [0.35, 3.25], lamps: [2, 18.4, 50.5, 78.3, 109.8, 141, 174.5], stripes: [['red', 0, 106, 3.45, 4.3], ['red', 144.5, 179, 3.2, 4.05], ['yellow', 0, 179, 9, 9.6]],
  },
  {
    id: 'prospekt-pobedy-sv', side: 'right', pad: [0.35, 3.25], lamps: [18.5, 48.8, 82.3, 118, 147, 170.5], stripes: [['red', 0, 107, 3.4, 4.3], ['red', 142.5, 179, 3.4, 4.3]],
  },
  {
    // Справа у бордюра только площадки под фонарями: жёлтой полосы вдоль остановки на панораме нет
    id: 'prospekt-kozlova-sv', side: 'left', pad: [0, 0], lamps: [], stripes: [['white', 0, 58, 8.35, 8.45]],
  },
  { id: 'prospekt-kozlova-sv', side: 'right', pad: [0.35, 3.1], lamps: [4, 38.6, 67.5], stripes: [] },
];

/** Добавляет полосы и площадки в накопитель слоя плитки. at — точка у участка: путь, сторона, отступ от бордюра. */
export function walkStripes(m: Mesher, at: At) {
  const band = (w: Walk, tone: Tone, from: number, to: number, near: number, far: number) => {
    const n = Math.max(1, Math.ceil((to - from) / 4));
    for (let i = 0; i < n; i++) {
      const a = from + ((to - from) * i) / n, b = from + ((to - from) * (i + 1)) / n, p = [at(w.id, a, w.side, near), at(w.id, b, w.side, near), at(w.id, b, w.side, far), at(w.id, a, w.side, far)];
      const first = m.tris * 6; m.flat(p, [], 0, TONE[tone]);
      // Рисунок плитки поворачивается вдоль улицы, как у серой основы
      const [c, d] = [at(w.id, a, w.side, near), at(w.id, b, w.side, near)], l = Math.hypot(d[0] - c[0], d[1] - c[1]), cs = (d[0] - c[0]) / l, sn = (d[1] - c[1]) / l, uv = m.uv;
      for (let k = first; k < uv.length; k += 2) { const x = uv[k], z = uv[k + 1]; uv[k] = x * cs + z * sn; uv[k + 1] = z * cs - x * sn; }
    }
  };
  for (const w of WALKS) {
    for (const [tone, from, to, near, far] of w.stripes) band(w, tone, from, to, near, far);
    for (const s of w.lamps) band(w, 'yellow', s - PAD, s + PAD, ...w.pad);
    for (const [from, to, centre] of w.squares ?? []) for (let c = centre - Math.floor((centre - 1 - from) / SQUARE) * SQUARE; c + 1 < to; c += SQUARE) {
      band(w, 'worn', c - 1, c + 1, 5.05, 5.35); band(w, 'worn', c - 1, c + 1, 6.7, 7); band(w, 'worn', c - 1, c - 0.7, 5.35, 6.7); band(w, 'worn', c + 0.7, c + 1, 5.35, 6.7);
    }
    for (const s of w.bikes ?? []) bike(m, (along, across) => at(w.id, s + along, w.side, 3.85 + across));
  }
}

/** Белый велосипед поперёк дорожки и стрелки в обе стороны: along — вдоль улицы, across — поперёк. */
function bike(m: Mesher, at: (along: number, across: number) => V2) {
  const c = TONE.white, line = (...pts: V2[]) => m.ribbon(pts.map(([a, b]) => at(a, b)), 0.07, 0, c, false);
  for (const x of [-0.34, 0.34]) line(...Array.from({ length: 11 }, (_, i): V2 => [-0.12 + Math.sin(i * 0.6283) * 0.24, x + Math.cos(i * 0.6283) * 0.24]));
  line([-0.12, -0.34], [0.26, -0.16], [0.26, 0.2], [-0.12, 0.34]); line([-0.12, -0.34], [-0.1, 0], [0.26, 0.2]); line([-0.1, 0], [0.34, -0.2]); line([0.26, 0.2], [0.4, 0.24], [0.4, 0.36]);
  for (const k of [-1, 1]) { line([k * 0.8, 0], [k * 1.75, 0]); m.flat([at(k * 1.7, -0.16), at(k * 1.7, 0.16), at(k * 2.2, 0)], [], 0, c); }
}
