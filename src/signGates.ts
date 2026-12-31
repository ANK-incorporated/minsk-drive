import { POSTS } from './realSigns';
import { locate, placeAt } from './roadModel';
import type { City } from './city';
import type { V2 } from './types';

/** Закрытый въезд: поперечник проезжей части за знаком 3.1 или 3.2 и курс, которым его нельзя пересекать. */
export interface Gate { a: V2; b: V2; d: V2; text: string; post: V2; via: string }

// Щитки, при которых знак действует не «прямо за столбом» или не всегда: стрелка-табличка на боковую улицу, расстояние, дни недели, исключения.
// Такие знаки правило пока не читает: им нужен поперечник, заданный вручную.
const SKIP = /^(toRight|toLeft|left70|weekend|except)/;

/**
 * Въезды, закрытые знаками «Въезд запрещён» (3.1) и «Движение запрещено» (3.2) из обследования (POSTS, src/realSigns.ts).
 * Знак стоит у начала закрытой дороги и читается водителем с курса to; закрыт поперечник дороги того же направления сразу за столбом:
 * от бордюра до бордюра участка сети, а где участка нет — по ширине ленты карты.
 */
export function signGates(city: City): Gate[] {
  const out: Gate[] = [];
  for (const post of POSTS) {
    // Поперечник, заданный сессией разметки прямо у столба (поле gate в POSTS): края и курс въезда; null — знак ничего на проезжей части не закрывает
    // (стоянка за столбиками, ворота). Он уже стоит за столбом и берётся как есть; расчёт ниже — только для столбов без этого поля.
    const given = (post as unknown as { gate?: [V2, V2, number] | null }).gate;
    if (given !== undefined) {
      const kind = post.faces.flatMap((f) => f.plates).find((p) => p.k === 'noEntry' || p.k === 'closed');
      if (given && kind) { const t = (given[2] * Math.PI) / 180; out.push({ a: given[0], b: given[1], d: [Math.sin(t), -Math.cos(t)], text: kind.k === 'noEntry' ? 'Въезд под знак «Въезд запрещён»' : 'Въезд под знак «Движение запрещено»', post: post.p, via: 'задан в POSTS' }); }
      continue;
    }
    // До появления поля gate в записях: два знака, которые расчёт принимал за закрытую улицу (сверка сессии разметки 31.12.2026) — 3.2 на Пашкевич
    // закрывает двор под аркой, 3.1 на Зыбицкой — стоянку отеля; сами улицы открыты
    if ([[-335.13, -536.21], [-653.1, 1.5]].some(([x, z]) => Math.hypot(post.p[0] - x, post.p[1] - z) < 1.5)) continue;
    for (const face of post.faces) {
    const k = face.plates.find((p) => p.k === 'noEntry' || p.k === 'closed'); if (!k || face.plates.some((p) => SKIP.test(p.k))) continue;
    const t = (face.to * Math.PI) / 180, d: V2 = [Math.sin(t), -Math.cos(t)], [x, z] = post.p, text = k.k === 'noEntry' ? 'Въезд под знак «Въезд запрещён»' : 'Въезд под знак «Движение запрещено»';
    const move = (p: V2): V2 => [p[0] + d[0] * 3, p[1] + d[1] * 3]; // на 3 м за столб: поперечник лежит уже на закрытой дороге, а не в устье
    // Страховка от чужой дороги: столб стоит не дальше 4,5 м от края закрываемой дороги, и она не шире 12,5 м (знак у ворот во дворе не закрывает проспект)
    const fits = (l: V2, r: V2) => { const w = Math.hypot(r[0] - l[0], r[1] - l[1]), mid = Math.abs((x - (l[0] + r[0]) / 2) * (r[0] - l[0]) + (z - (l[1] + r[1]) / 2) * (r[1] - l[1])) / (w || 1); return w <= 12.5 && mid - w / 2 <= 4.5; };
    const at = locate(x, z);
    if (at && Math.abs(at.offset) < 8) {
      const l = placeAt(at.id, at.s, 'left'), r = placeAt(at.id, at.s, 'right');
      if (Math.abs(l.along[0] * d[0] + l.along[1] * d[1]) > 0.8) { if (fits(l.p, r.p)) out.push({ a: move(l.p), b: move(r.p), d, text, post: post.p, via: at.id }); continue; }
    }
    const s = city.roads.near(x, z).filter((e) => e.dist < e.o.width / 2 + 10 && Math.abs(e.d[0] * d[0] + e.d[1] * d[1]) > 0.8).sort((p, q) => p.dist - q.dist)[0]; if (!s) continue;
    const hw = s.o.width / 2 + 0.5, n: V2 = [-s.d[1], s.d[0]], l: V2 = [s.q[0] - n[0] * hw, s.q[1] - n[1] * hw], r: V2 = [s.q[0] + n[0] * hw, s.q[1] + n[1] * hw];
    if (fits(l, r)) out.push({ a: move(l), b: move(r), d, text, post: post.p, via: `дорога ${s.o.id}` });
    }
  }
  return out;
}

/** Знак у перекрёстка, который разрешает не все направления: место столба, курс водителя, разрешённые манёвры (S — прямо, L, R, U — разворот). */
export interface TurnSign { p: V2; d: V2; allow: string; name: string }
const TURN: Record<string, [allow: string, name: string]> = {
  noLeft: ['SRU', 'Поворот налево запрещён'], noRight: ['SLU', 'Поворот направо запрещён'], noUturn: ['SLR', 'Разворот запрещён'],
  straight: ['S', 'Движение прямо'], turnRight: ['R', 'Движение направо'], turnLeft: ['LU', 'Движение налево'], ahead: ['SR', 'Движение прямо или направо'],
};
// Таблички, с которыми знак действует не всегда или не для всех: зона, время, дни, исключения — такие стороны правило не читает
const PART = /^(zone|hours|weekend|except|to(Right|Left)|left\d)/;
/**
 * Знаки 3.18.1, 3.18.2, 3.19 и 4.1.1–4.1.4 из обследования (POSTS): какие манёвры они оставляют на ближайшем перекрёстке.
 * Знак над отдельной полосой (у щитка заданы lanes) и знак с табличкой зоны, времени или исключений не берётся.
 */
export function turnSigns(): TurnSign[] {
  const out: TurnSign[] = [];
  for (const post of POSTS) for (const face of post.faces) {
    // turn: null у стороны столба (POSTS) — знак к перекрёстку не относится: начало квартала за перекрёстком, поворот на стоянку (сверка сессии разметки)
    if (face.plates.some((p) => PART.test(p.k)) || (face as unknown as { turn?: null }).turn === null) continue;
    const t = (face.to * Math.PI) / 180, d: V2 = [Math.sin(t), -Math.cos(t)];
    for (const p of face.plates) { const k = TURN[p.k]; if (k && !p.lanes) out.push({ p: post.p, d, allow: k[0], name: k[1] }); }
  }
  return out;
}
