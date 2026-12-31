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
type Tone = 'red' | 'yellow';
/** Полоса: цвет, путь от и до, отступ от и до. */
type Stripe = [tone: Tone, from: number, to: number, near: number, far: number];
interface Walk { id: string; side: Side; stripes: Stripe[]; /** жёлтые площадки: s фонарей и отступы площадки */ lamps: number[]; pad: [near: number, far: number] }

const TONE: Record<Tone, THREE.Color> = { red: new THREE.Color('#bb8076'), yellow: new THREE.Color('#d9ae62') };
const PAD = 1.45; // половина площадки вдоль улицы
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
  }
}
