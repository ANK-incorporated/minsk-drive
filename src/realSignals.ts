import { KT, stopLineOf, stopNear } from './roadModel';
import type { Signal, V2 } from './types';

/**
 * Светофоры, поставленные как в жизни, а не по общему правилу. Места и состав сняты с панорам и спутникового снимка
 * сессией разметки (references/yandex-pano, 2026 год), точность места около метра. Длительность сигналов по панорамам узнать нельзя.
 * Для сигналов из этого списка типовая мачта не строится.
 */
export interface RealHead { /** основание опоры, на которой висит секция */ base: V2; /** высота середины секции, м */ y: number; /** вынос на консоли в сторону дороги, м; 0 — на самой опоре */ reach: number; /** рядом дополнительная секция «направо» */ arrow?: true; /** слева внизу дополнительная секция «налево» */ left?: true; /** горизонтальная секция: красный слева */ flat?: true; /** секция закреплена перед консолью на её высоте, а не подвешена под ней */ front?: true }
export interface RealSite { name: string; /** стоп-линия, к которой относится (ближайший сигнал этого направления) */ near: V2; dir: V2; heads: RealHead[]; /** концы настоящей стоп-линии: по ней ставится точка сигнала для правил (settleSites) */ line?: [V2, V2] }

const P1: V2 = [268.0, -172.9], L1: V2 = [278.1, -146.9];
// Перекрёсток с Козлова и Машерова (references/zamery/kozlova-masherova.md, раздел 4): места столбов — снимок с беспилотника 2018 года и панорамы 2026 года,
// точность 0,5–1 м, высоты 0,3–0,5 м. Стоп-линии — те же, что нарисованы: на проспекте их концы даёт участок сети (stopLineOf), на Козлова и Машерова — src/junctionMarks.ts. Пешеходные секции не измерены.
// A1, A2 — мачты проспекта; M1 — опора контактной сети справа на Машерова (стоит в src/tram.ts), M2 — мачта на трамвайной площадке; K1 — мачта справа на Козлова, K2 — стойка на островке.
const A1: V2 = [604.0, -483.4], A2: V2 = [613.6, -542.0], M1 = KT(41.8, 18.3), M2 = KT(39.7, 3.3), K1 = KT(99.4, -18.5), K2 = KT(99.6, -6.2);
// Стойки без консоли: островок Козлова, островок Машерова, южная сторона перехода Козлова, нос газона у перехода Машерова (последняя ± 0,7 м)
const K3 = KT(89.8, -6), M3 = KT(49.4, 3.3), K4 = KT(92.1, 14.5), M4 = KT(50.2, -19.6);
// Светофор улицы Румянцева перед Захарова (панорамы 2026 года, замер сессии разметки): столб справа по ходу у стоп-линии, три секции, середина на 3,2 м;
// повторный — за Захарова напротив въезда, над красно-белым щитом (место ± 1–2 м, высота принята)
const R1: V2 = [554.7, -173.88], R2: V2 = [541.07, -155.04];
// Светофор улицы Фрунзе перед Первомайской (панорамы 2026 года, замер сессии разметки): столб справа за стоп-линией, секции на 2,9…4,3 м, есть секция «направо». Повторный напротив не измерен
const F1: V2 = [636.68, 401.1];
// Перекрёсток Первомайской с Фрунзе (references/zamery/pervomayskaya.md, панорамы 2026 года, замер сессии разметки): столбы найдены пересечением взглядов с 3–6 точек,
// невязка 2–30 см; высоты ± 0,3 м. T1, T2 — мачты с консолью 2,1 м; T3–T5 — пешеходные столбики; T6 — стойка с повторным сигналом напротив Фрунзе.
// Не сделано: трамвайный сигнал на растяжке (619.78, 438.22; 4,9 м). Цвет корпуса пешеходных секций по записке не известен — принят тёмный.
const T1: V2 = [643.08, 429.48], T2: V2 = [657.13, 395.19], T3: V2 = [635.71, 407.5], T4: V2 = [648.68, 398.88], T5: V2 = [662.21, 416.95], T6: V2 = [654.79, 421.56];
// Перекрёсток проспекта с Янки Купалы у цирка (references/zamery/cirk-kupaly.md, панорамы 2026 года, замер сессии разметки): места ± 1 м, высоты ± 0,4 м.
// CN, CS — фонари на северном и южном углах проспекта (стоят на измеренных местах с 30.12.2026, «Здания»); CE, CW — мачты с консолью у южного и северного подъездов Янки Купалы;
// PN, PE — пешеходные столбики; CL, CF — фонари, на которые смотрят пешеходные секции с другой стороны (сами секции на них не измерены).
const CN: V2 = [-128.8, 166.8], CS: V2 = [-144.3, 215.9], CE: V2 = [-114.4, 201.9], CW: V2 = [-157.9, 178.2], PN: V2 = [-128.6, 167.4], PE: V2 = [-117.8, 196.3], CL: V2 = [-161.4, 196], CF: V2 = [-141.1, 166.4];
// Перекрёсток проспекта с улицей Энгельса (references/zamery/engelsa.md, панорамы 2026 года, замер сессии разметки): место до 0,7 м, высота ± 0,3 м.
// Мачт с консолями нет: все секции на столбах у края. EA — у подъезда от цирка, EB — у подъезда от Ленина, EC и ED — на Энгельса с севера и с юга, EP — пешеходный столбик на северном углу.
// У обоих сигналов проспекта зелёный — стрелка «прямо» (в игре круглый). Стоп-линии Энгельса пока по общим правилам: улица ещё лентой
const EA: V2 = [-488, 474.5], EB: V2 = [-498.7, 518.1], EC: V2 = [-514.6, 479.3], ED: V2 = [-472.2, 509.7], EP: V2 = [-498.9, 477.5];
// Перекрёсток проспекта с улицей Ленина (тот же замер; фонари стоят на этих местах — src/street.ts, cornerLamps): секции на фонарях LA (подъезд проспекта от Энгельса) и LB (Ленина с севера), консолей нет; места до 0,7 м, высоты ± 0,5 м.
// На LB ещё повторная для подъезда Ленина с юга (4,6 м) — тот подъезд за краем карты, сигнала в игре нет. Наземных переходов нет: под перекрёстком метро
const LA: V2 = [-617.3, 581.4], LB: V2 = [-643.3, 590.3];
// Перекрёсток Энгельса с Интернациональной (references/zamery/engelsa-internacionalnaya.md, панорамы 2026 года, замер сессии разметки): места до 0,5 м, высоты до 0,4 м.
// Все светофоры трёхсекционные, на столбах у края. IN2 и IW2 — основные для Энгельса (курс 322) и Интернациональной (курс 52); IS2, IS1, IP2 — повторные за перекрёстком;
// IN1, IP1, IW1 — только пешеходные. Сигналы выезда из тупика (на IP1 и IN2) не сделаны: такого подъезда в карте нет. Куда смотрят пешеходные секции — по парам столбов через переходы, принято
const IN1: V2 = [-656.1, 274.6], IN2: V2 = [-655.3, 289.7], IW1: V2 = [-668, 291], IW2: V2 = [-681.2, 290], IS1: V2 = [-682.3, 276.1], IS2: V2 = [-680.1, 268.1], IP1: V2 = [-669.2, 266.4], IP2: V2 = [-659, 261.6];
// Перекрёсток Янки Купалы с Карла Маркса (references/zamery/kupaly-marksa.md, панорамы 2026 года, замер сессии разметки): места до 1 м, высоты до 0,4 м.
// KM9 и KM4 — мачты с консолью 2,3 м у подъездов с севера и с юга; у северного секция «налево» (к мостику) на обеих секциях и на повторной; KM7 — столб у Карла Маркса;
// KM8, KM2 — повторные для неё; KM6, KM3 — пешеходные. Сигнала выезда от мостика (на KM2) нет: такого подъезда в карте нет. Куда смотрят пешеходные секции — по парам столбов, принято
const KM2: V2 = [-12.9, 315.3], KM3: V2 = [-9.1, 328.3], KM4: V2 = [-9.7, 352.2], KM6: V2 = [-30.7, 353.4], KM7: V2 = [-36.8, 351.9], KM8: V2 = [-39.3, 337.3], KM9: V2 = [-39.3, 329.8];
// Перекрёсток Янки Купалы с Интернациональной (references/zamery/kupaly-internacionalnaya.md, панорамы 2026 года, замер сессии разметки): места ± 0,5 м, высоты ± 0,4 м.
// QE и QW — мачты с консолью у подъездов с юга и с севера; с юга у секций дополнительная «налево» (разворот), она же на повторной; QI — стойка на Интернациональной, QR — её повторная напротив;
// QP — пешеходный (через Интернациональную; остальные пешеходные секции не измерены)
// места — второй расчёт сессии разметки (± 0,7 м): в первом точки съёмки съехали вдоль улицы на 2–3 м; по новым QE легла на пятно мачты на спутнике
const QE: V2 = [-276.4, -6.5], QW: V2 = [-313.8, -22.4], QI: V2 = [-308.0, 4.3], QR: V2 = [-285.7, -19.5], QP: V2 = [-311.3, -11.1];
// Перекрёсток Янки Купалы с Куйбышева (references/zamery/kupaly-sever.md и записка сессии разметки 30.12.2026, панорамы 2026 года): места ± 0,7 м, высоты ± 0,3 м.
// YA — мачта с консолью у подъезда с моста, YG — стойка слева на газоне, YD — повторная на «капле» (высота не измерена, принята 3,0);
// YK — мачта у стоп-линии Куйбышева (секции с «направо»), YI — стойка на островке Куйбышева, YH — на носу островка у отеля (повторная для Куйбышева);
// YC, YP, YQ — пешеходные (куда смотрят — принято: через Куйбышева и через въезд к отелю). Подъезд с Немиги и выезд от отеля пока без настоящих секций: опоры не измерены или подъезда нет в карте
// YG и YD — по второму чтению сессии разметки (снимок Esri, до 0,4 м; YG поставлена на край газона, сам столб на снимке не виден)
const YA: V2 = [-445.2, -217.3], YG: V2 = [-457.9, -207.8], YD: V2 = [-483.3, -237.8], YK: V2 = [-462.9, -255.7], YI: V2 = [-453.9, -247.5], YH: V2 = [-481.3, -215.8], YC: V2 = [-453.9, -237.6], YP: V2 = [-488.1, -221.4], YQ: V2 = [-484.3, -213.3];
// Янки Купалы у Немиги, подъезд к западному краю карты (записка сессии разметки 30.12.2026): места до 1,5 м, высоты ± 0,5 м. NM — мачта справа с консолью 2,6 м, NG — стойка на газоне
const NM: V2 = [-665.38, -361.59], NG: V2 = [-675.08, -348.37];
// Улица Куйбышева, переход у Пашкевич (записка сессии разметки, панорамы 2026 года; места до 0,7 м, высоты до 0,4 м; координаты участка kuybysheva: s, o).
// UA — фонарь справа (271; 7,4): горизонтальная секция на консоли 2,45 м и вертикальная на опоре; UB — фонарь слева (271,2; −6,7) с повторной; UC — своя стойка (277; −6,8) с консолью 2,3 м для едущих к Янки Купалы.
// У края карты (стоп-линия 412,7, опора (417,3; 7,6)) сигнала в карте нет — светофор не построен. Пешеходные секции на опорах не измерены
const UA: V2 = [-261.33, -488.31], UB: V2 = [-272.38, -497.07], UC: V2 = [-268.92, -501.73];
// Подъезды со светофором, которых нет среди сигналов карты (в OSM у них нет точки светофора на своей дороге). Группа — перекрёсток (сигналы одной группы работают в одном цикле,
// phase — какая половина цикла зелёная); точку и ширину уточняет settleSites по стоп-линии участка. Фазы придуманы, как и у остальных.
// BN — Богдановича у Немиги: стойка справа по ходу с консолью 4 м (панорамы 2026 года, сессия разметки; система Богдановича t; o). Повторная на островке перед Немигой
// (BI: 3,3 м, с секцией «налево») стоит на северной стойке островка на переходе (вырез в многоугольнике kupaly-nemiga);
// UE — Куйбышева у Коммунистической, на краю карты: фонарь справа (417,3; 7,6) с горизонтальной секцией на консоли
const BN: V2 = [-694.70, -391.03], BI: V2 = [-685.17, -383.11], UE: V2 = [-171.93, -604.12];
export const EXTRA_SIGNALS: Signal[] = [
  { p: [-688.23, -389.53], d: [-0.4269, 0.9043], w: 8.5, oneway: true, cls: 5, g: 9, phase: 1 },
  { p: [-178.23, -603.16], d: [0.61, -0.7924], w: 6, oneway: true, cls: 4, g: 31, phase: 0 },
];
export const REAL_SITES: RealSite[] = [
  { name: 'проспект, переход у моста — от площади', near: [274.6, -171.1], dir: [-0.753, 0.658], line: stopLineOf('prospekt-cirk-pobedy', 179, 'left'), heads: [{ base: P1, y: 5.7, reach: 2.2 }, { base: P1, y: 3.6, reach: 0 }, { base: L1, y: 5.7, reach: 0 }] },
  { name: 'проспект, переход у моста — к площади', near: [269.39, -151.14], dir: [0.761, -0.649], line: stopLineOf('prospekt-cirk-pobedy', 162, 'right'), heads: [{ base: L1, y: 5.7, reach: 0 }, { base: P1, y: 5.7, reach: 2.2 }] },
  { name: 'проспект у Козлова и Машерова — от площади', near: [595.3, -483], dir: [0.639, -0.769], line: stopLineOf('prospekt-pobedy-sv', 178, 'right'), heads: [{ base: A1, y: 3.4, reach: 0 }, { base: A1, y: 5.7, reach: 5.6 }] },
  { name: 'проспект у Козлова и Машерова — к площади', near: [619.5, -538.6], dir: [-0.51, 0.86], line: stopLineOf('prospekt-kozlova-sv', 0.6, 'left'), heads: [{ base: A2, y: 3.4, reach: 0 }, { base: A2, y: 5.7, reach: 3.7 }] },
  { name: 'проспект Машерова — к проспекту Независимости', near: [580.6, -519.9], dir: [0.789, 0.614], line: [KT(38.1, 5), KT(38.1, 16.4)], heads: [{ base: M1, y: 3.3, reach: 0 }, { base: M1, y: 6.8, reach: 2.1, front: true }, { base: M2, y: 2.7, reach: 0 }, { base: M2, y: 7.8, reach: 4, flat: true }, { base: K3, y: 2.75, reach: 0 }] }, // K3 — дальний дублёр за перекрёстком
  { name: 'улица Козлова — к проспекту Независимости', near: [639.4, -500.3], dir: [-0.789, -0.614], line: [KT(102.6, -7.3), KT(102.6, -17.1)], heads: [{ base: K1, y: 3.0, reach: 0 }, { base: K1, y: 7, reach: 4, flat: true }, { base: K2, y: 3.5, reach: 0 }, { base: M3, y: 2.75, reach: 0 }] }, // M3 — дальний дублёр за перекрёстком
  { name: 'улица Румянцева — к улице Захарова', near: [558.25, -172.17], dir: [-0.7634, 0.6459], line: [stopLineOf('rumyanceva', 15.8, 'left')[1], stopLineOf('rumyanceva', 15.8, 'right')[1]], heads: [{ base: R1, y: 3.2, reach: 0 }, { base: R2, y: 3.0, reach: 0 }] },
  { name: 'улица Фрунзе — к Первомайской', near: [636.94, 394.9], dir: [0.54, 0.841], line: [[638.3, 394.0], [635.48, 395.8]], heads: [{ base: F1, y: 3.6, reach: 0, arrow: true }, { base: T6, y: 4.0, reach: 0, arrow: true }] },
  { name: 'Первомайская у Фрунзе — на северо-восток', near: [634.76, 430.48], dir: [0.839, -0.545], line: [[635.25, 425.46], [638.92, 430.59]], heads: [{ base: T1, y: 6.3, reach: 2.1, left: true }, { base: T1, y: 4.2, reach: 0, left: true }, { base: T2, y: 6.4, reach: 2.1, left: true }] },
  { name: 'Первомайская у Фрунзе — на юго-запад', near: [659.55, 398.4], dir: [-0.848, 0.53], line: [[660.36, 394.58], [663.51, 399.45]], heads: [{ base: T2, y: 6.4, reach: 2.1 }, { base: T2, y: 3.6, reach: 0 }, { base: T1, y: 6.3, reach: 2.1 }] },
  // У цирка: верхние секции мачт видны и с обратной стороны — дальние повторные для встречного подъезда Янки Купалы; на обороте фонаря CN — повторная для подъезда с запада
  { name: 'проспект у Янки Купалы — от цирка', near: [-122.57, 174.48], dir: [-0.751, 0.661], line: stopLineOf('prospekt-kupaly-cirk', 5.5, 'left'), heads: [{ base: CN, y: 3.55, reach: 0, arrow: true }] },
  { name: 'проспект у Янки Купалы — к цирку', near: [-156.09, 218.98], dir: [0.769, -0.64], line: stopLineOf('prospekt-engelsa-kupaly', 423.1, 'right'), heads: [{ base: CS, y: 3.35, reach: 0, arrow: true, left: true }, { base: CN, y: 3.55, reach: 0, arrow: true }] },
  { name: 'Янки Купалы у проспекта — с юга', near: [-120.48, 213.31], dir: [-0.645, -0.764], line: stopLineOf('kupaly-yug', 4.4, 'left'), heads: [{ base: CE, y: 6.7, reach: 2.9 }, { base: CE, y: 3.5, reach: 0, arrow: true }, { base: CW, y: 6.35, reach: 2.5 }] },
  { name: 'Янки Купалы у проспекта — с севера', near: [-153.49, 170.3], dir: [0.623, 0.782], line: stopLineOf('kupaly-sever-c', 105.1, 'right'), heads: [{ base: CW, y: 6.35, reach: 2.5, arrow: true }, { base: CW, y: 3.15, reach: 0, arrow: true }, { base: CE, y: 6.7, reach: 2.9 }] },
  { name: 'проспект у Энгельса — к Ленина', near: [-484.08, 480.84], dir: [-0.763, 0.646], line: stopLineOf('prospekt-engelsa-kupaly', 1, 'left'), heads: [{ base: EA, y: 3.3, reach: 0, arrow: true }, { base: EB, y: 3.0, reach: 0 }] },
  { name: 'проспект у Энгельса — к цирку', near: [-508.56, 519.14], dir: [0.776, -0.63], line: stopLineOf('prospekt-lenina-engelsa', 126, 'right'), heads: [{ base: EB, y: 2.8, reach: 0, arrow: true }, { base: EA, y: 3.2, reach: 0 }] },
  { name: 'улица Энгельса — с севера', near: [-513.24, 474.49], dir: [0.626, 0.78], heads: [{ base: EC, y: 3.5, reach: 0 }] },
  { name: 'улица Энгельса — с юга', near: [-476.87, 518.54], dir: [-0.614, -0.789], heads: [{ base: ED, y: 3.4, reach: 0 }] },
  { name: 'проспект у Ленина — на юго-запад', near: [-613.39, 589.07], dir: [-0.769, 0.639], line: stopLineOf('prospekt-lenina-engelsa', 1, 'left'), heads: [{ base: LA, y: 3.9, reach: 0 }] },
  { name: 'улица Ленина — с севера', near: [-639.54, 583.22], dir: [0.631, 0.775], heads: [{ base: LB, y: 3.2, reach: 0 }] },
  { name: 'улица Энгельса — к Интернациональной', near: [-664, 286.36], dir: [-0.615, -0.789], line: stopLineOf('engelsa-sever', 230.5, 'right'), heads: [{ base: IN2, y: 3.0, reach: 0 }, { base: IS2, y: 2.7, reach: 0 }] },
  { name: 'Интернациональная — к улице Энгельса', near: [-677.33, 282.8], dir: [0.831, -0.557], line: [[-687.94, 285.99], [-684.44, 290.49]], heads: [{ base: IW2, y: 2.7, reach: 0 }, { base: IS1, y: 3.0, reach: 0 }, { base: IP2, y: 3.2, reach: 0 }] },
  { name: 'Янки Купалы у Карла Маркса — с севера', near: [-32.17, 321.85], dir: [0.439, 0.898], line: stopLineOf('kupaly-yug', 143.5, 'right'), heads: [{ base: KM9, y: 6.8, reach: 2.3, left: true }, { base: KM9, y: 3.8, reach: 0, left: true }, { base: KM4, y: 3.6, reach: 0, left: true }] },
  { name: 'Янки Купалы у Карла Маркса — с юга', near: [-15.71, 359.74], dir: [-0.478, -0.878], line: stopLineOf('kupaly-yug2', 0.5, 'left'), heads: [{ base: KM4, y: 6.0, reach: 2.3 }, { base: KM4, y: 3.5, reach: 0 }] },
  { name: 'улица Карла Маркса — к Янки Купалы', near: [-44.01, 350.27], dir: [0.772, -0.635], line: [[-40.62, 347.17], [-38.53, 349.85]], heads: [{ base: KM7, y: 3.8, reach: 0 }, { base: KM8, y: 3.4, reach: 0 }, { base: KM2, y: 2.9, reach: 0 }] },
  { name: 'Янки Купалы у Интернациональной — с юга', near: [-289.53, -6.05], dir: [-0.612, -0.791], line: stopLineOf('kupaly-sever-a', 1, 'left'), heads: [{ base: QE, y: 5.9, reach: 2.5, left: true }, { base: QE, y: 3.2, reach: 0, left: true }, { base: QW, y: 6.4, reach: 2.7, left: true }] },
  { name: 'Янки Купалы у Интернациональной — с севера', near: [-303.79, -22.76], dir: [0.67, 0.742], line: [[-308.81, -29.47], [-314.09, -25.35]], heads: [{ base: QW, y: 6.4, reach: 2.7 }, { base: QW, y: 3.2, reach: 0 }, { base: QE, y: 5.9, reach: 2.5 }] },
  { name: 'Интернациональная — к Янки Купалы', near: [-305.48, -4.11], dir: [0.793, -0.609], line: [[-314.09, -2.12], [-309.41, 3.87]], heads: [{ base: QI, y: 2.9, reach: 0 }, { base: QR, y: 3.1, reach: 0 }] },
  { name: 'Янки Купалы у Куйбышева — с моста', near: [-447.33, -209.46], dir: [-0.651, -0.759], line: [[-452.67, -205.15], [-442.45, -211.23]], heads: [{ base: YA, y: 6.95, reach: 2.9 }, { base: YA, y: 3.7, reach: 0, left: true }, { base: YG, y: 3.4, reach: 0 }, { base: YD, y: 3.0, reach: 0 }] },
  { name: 'улица Куйбышева — к Янки Купалы', near: [-456.91, -249], dir: [-0.625, 0.78], line: [[-460.41, -256.13], [-453.85, -250.68]], heads: [{ base: YK, y: 7.3, reach: 0, arrow: true }, { base: YK, y: 3.7, reach: 0, arrow: true }, { base: YI, y: 2.8, reach: 0 }, { base: YH, y: 2.75, reach: 0 }] },
  { name: 'Янки Купалы у Немиги — к Немиге', near: [-675.79, -358.08], dir: [-0.924, -0.383], line: [[-672.42, -347.99], [-667.11, -359.59]], heads: [{ base: NM, y: 6.1, reach: 2.6 }, { base: NM, y: 3.1, reach: 0, arrow: true }, { base: NG, y: 3.3, reach: 0 }] },
  { name: 'улица Куйбышева у Пашкевич — от Янки Купалы', near: [-269.13, -488.68], dir: [0.598, -0.801], line: stopLineOf('kuybysheva', 266, 'right'), heads: [{ base: UA, y: 6.5, reach: 2.45, flat: true }, { base: UA, y: 2.7, reach: 0 }, { base: UB, y: 2.5, reach: 0 }] },
  { name: 'улица Куйбышева у Пашкевич — к Янки Купалы', near: [-260.56, -499.77], dir: [-0.608, 0.794], line: stopLineOf('kuybysheva', 280.3, 'left'), heads: [{ base: UC, y: 6.0, reach: 2.3 }, { base: UC, y: 3.1, reach: 0 }] },
  { name: 'Богдановича у Немиги — к Немиге', near: [-688.23, -389.53], dir: [-0.4269, 0.9043], line: stopLineOf('bogdanovicha-a', 0.3, 'left'), heads: [{ base: BN, y: 5.6, reach: 4 }, { base: BN, y: 3.4, reach: 0, left: true }, { base: BI, y: 3.3, reach: 0, left: true }] },
  { name: 'улица Куйбышева у Коммунистической — от Янки Купалы', near: [-178.23, -603.16], dir: [0.61, -0.7924], line: stopLineOf('kuybysheva', 412.7, 'right'), heads: [{ base: UE, y: 7.0, reach: 2.6, flat: true }, { base: UE, y: 3.0, reach: 0 }] },
];
/** Собственные столбы светофоров с консолью к дороге. Остальные секции висят на фонарях, которые строит другой модуль. */
export const REAL_POLES: { base: V2; /** высота столба; консоль на 0,15 м ниже верха */ height: number; /** длина консоли, 0 — без неё */ reach: number; /** номер места в REAL_SITES; без него — ближайшее */ site?: number; /** чужая опора (фонарь, контактная сеть): рисуется только консоль */ lamp?: true }[] = [
  { base: P1, height: 6.6, reach: 2.2 },
  { base: A1, height: 6.6, reach: 6.2, site: 2 }, { base: A2, height: 6.6, reach: 4, site: 3 },
  { base: M1, height: 6.95, reach: 2.1, site: 4, lamp: true }, { base: M2, height: 7.95, reach: 5.9, site: 4 },
  { base: K1, height: 7.15, reach: 5.5, site: 5 }, { base: K2, height: 4.3, reach: 0, site: 5 },
  { base: R1, height: 4.1, reach: 0, site: 6 }, { base: R2, height: 3.9, reach: 0, site: 6 }, { base: F1, height: 4.6, reach: 0, site: 7 },
  { base: K3, height: 4.3, reach: 0, site: 5 }, { base: M3, height: 3.6, reach: 0, site: 4 }, { base: K4, height: 3.6, reach: 0, site: 5 }, { base: M4, height: 3.6, reach: 0, site: 4 },
  // CN и CS — фонари (их ставит src/street.ts, cornerLamps): своя стойка не рисуется
  { base: CN, height: 4.5, reach: 0, site: 10, lamp: true }, { base: CS, height: 4.3, reach: 0, site: 11, lamp: true },
  { base: IN2, height: 6.3, reach: 0, site: 20 }, { base: IW2, height: 5.9, reach: 0, site: 21 }, { base: IS1, height: 5.8, reach: 0, site: 21 }, { base: IS2, height: 5.3, reach: 0, site: 20 }, { base: IP2, height: 4.5, reach: 0, site: 21 },
  { base: IN1, height: 4.7, reach: 0, site: 20 }, { base: IP1, height: 4.0, reach: 0, site: 21 }, { base: IW1, height: 3.6, reach: 0, site: 20, lamp: true },
  { base: KM9, height: 7.4, reach: 2.3, site: 22 }, { base: KM4, height: 6.6, reach: 2.3, site: 23 }, { base: KM7, height: 5.6, reach: 0, site: 24 }, { base: KM8, height: 6.3, reach: 0, site: 24 }, { base: KM2, height: 5.0, reach: 0, site: 24 }, { base: KM6, height: 5.4, reach: 0, site: 23 }, { base: KM3, height: 4.9, reach: 0, site: 22 },
  { base: QE, height: 6.5, reach: 2.5, site: 25 }, { base: QW, height: 7.0, reach: 2.7, site: 26 }, { base: QI, height: 5.9, reach: 0, site: 27 }, { base: QR, height: 3.7, reach: 0, site: 27 }, { base: QP, height: 5.5, reach: 0, site: 27 },
  { base: YA, height: 7.6, reach: 2.9, site: 28 }, { base: YG, height: 4.2, reach: 0, site: 28 }, { base: YD, height: 3.8, reach: 0, site: 28 }, { base: YK, height: 7.9, reach: 0, site: 29 }, { base: YI, height: 3.6, reach: 0, site: 29 }, { base: YH, height: 3.6, reach: 0, site: 29 },
  { base: YC, height: 3.6, reach: 0, site: 29 }, { base: YP, height: 3.8, reach: 0, site: 29 }, { base: YQ, height: 3.6, reach: 0, site: 29 },
  { base: UA, height: 6.65, reach: 2.45, site: 31, lamp: true }, { base: UC, height: 6.9, reach: 2.3, site: 32 },
  { base: BN, height: 6.3, reach: 4.2, site: 33 }, { base: BI, height: 4.1, reach: 0, site: 33 }, { base: UE, height: 7.15, reach: 2.6, site: 34, lamp: true },
  { base: NM, height: 6.8, reach: 2.6, site: 30 }, { base: NG, height: 4.1, reach: 0, site: 30 },
  { base: LA, height: 4.8, reach: 0, site: 18, lamp: true }, { base: LB, height: 4.1, reach: 0, site: 19, lamp: true }, { base: CE, height: 7.6, reach: 2.9, site: 12 }, { base: CW, height: 7.25, reach: 2.5, site: 13 }, { base: PN, height: 3.6, reach: 0, site: 10 }, { base: PE, height: 3.1, reach: 0, site: 10 },
  { base: EA, height: 4.2, reach: 0, site: 14 }, { base: EB, height: 3.8, reach: 0, site: 15 }, { base: EC, height: 4.4, reach: 0, site: 16 }, { base: ED, height: 4.3, reach: 0, site: 17 }, { base: EP, height: 3.6, reach: 0, site: 16 },
  { base: T1, height: 7, reach: 2.1, site: 8 }, { base: T2, height: 7, reach: 2.1, site: 9 }, { base: T3, height: 3.4, reach: 0, site: 8 }, { base: T4, height: 3.4, reach: 0, site: 7 }, { base: T5, height: 3.4, reach: 0, site: 9 }, { base: T6, height: 4.8, reach: 0, site: 7 },
];
/** Пешеходные секции: на какой опоре, высота, в какую сторону смотрят (на противоположную сторону перехода) и с каким сигналом для машин связаны. У моста корпус жёлтый, на Козлова и Машерова — тёмно-серый и крупнее (0,77 × 0,38 м; панорамы 2026 года, замер сессии разметки, раздел 6 её записки). */
const O = (p: V2, e: number): V2 => [p[0] - 0.61434 * 10 * e, p[1] + 0.78904 * 10 * e];
export const REAL_WALK: { base: V2; y: number; toward: V2; site: number; dark?: true }[] = [
  { base: P1, y: 2.6, toward: L1, site: 0 }, { base: L1, y: 2.6, toward: P1, site: 0 },
  // переход через Козлова: зелёный, пока машинам с Козлова красный
  { base: K1, y: 2.95, toward: O(K1, 1), site: 5, dark: true }, { base: K2, y: 2.75, toward: O(K2, 1), site: 5, dark: true }, { base: K3, y: 2.7, toward: O(K3, -1), site: 5, dark: true }, { base: K4, y: 2.7, toward: O(K4, -1), site: 5, dark: true },
  // переход через Машерова
  { base: M1, y: 2.9, toward: O(M1, -1), site: 4, dark: true }, { base: M2, y: 2.8, toward: O(M2, -1), site: 4, dark: true }, { base: M3, y: 2.75, toward: O(M3, 1), site: 4, dark: true }, { base: M4, y: 2.8, toward: O(M4, 1), site: 4, dark: true },
  // Первомайская у Фрунзе: юго-западный переход T1 ↔ T3, северо-восточный T2 ↔ T5, через Фрунзе T3 ↔ T4
  { base: T1, y: 2.8, toward: T3, site: 8, dark: true }, { base: T3, y: 2.8, toward: T1, site: 8, dark: true }, { base: T2, y: 2.8, toward: T5, site: 9, dark: true }, { base: T5, y: 2.8, toward: T2, site: 9, dark: true },
  { base: T3, y: 2.8, toward: T4, site: 7, dark: true }, { base: T4, y: 2.8, toward: T3, site: 7, dark: true },  // У цирка: через проспект с востока — столбики PN и PE друг на друга; на фонаре CS — через проспект с запада; на мачте CW — через Янки Купалы с севера.
  // Измерены только эти четыре секции, куда смотрят две последние — принято; цвет корпуса принят тёмным
  // Энгельса — Интернациональная: через Энгельса IN2 ↔ IW1, через Интернациональную к юго-западу IW2 ↔ IS1, к северо-востоку IN1 ↔ IP2, через тупик IS2 ↔ IP1
  { base: IN2, y: 2.4, toward: IW1, site: 20, dark: true }, { base: IW1, y: 2.6, toward: IN2, site: 20, dark: true }, { base: IW2, y: 2.2, toward: IS1, site: 21, dark: true }, { base: IS1, y: 2.4, toward: IW2, site: 21, dark: true },
  { base: IN1, y: 2.6, toward: IP2, site: 20, dark: true }, { base: IP2, y: 2.5, toward: IN1, site: 20, dark: true }, { base: IS2, y: 2.2, toward: IP1, site: 21, dark: true }, { base: IP1, y: 2.6, toward: IS2, site: 21, dark: true },
  // Янки Купалы — Карла Маркса: через Янки Купалы (южный переход) KM4 ↔ KM6, через Карла Маркса KM6, KM7 ↔ KM8, через улочку к мостику KM2 ↔ KM3
  { base: KM4, y: 2.6, toward: KM6, site: 23, dark: true }, { base: KM6, y: 2.6, toward: KM4, site: 23, dark: true }, { base: KM7, y: 2.6, toward: KM8, site: 24, dark: true }, { base: KM8, y: 2.6, toward: KM7, site: 24, dark: true },
  { base: KM2, y: 2.3, toward: KM3, site: 22, dark: true }, { base: KM3, y: 2.9, toward: KM2, site: 22, dark: true },
  // Янки Купалы — Интернациональная: через Интернациональную QP → QI (вторая секция пары не измерена)
  { base: QP, y: 2.6, toward: QI, site: 27, dark: true },
  // Янки Купалы — Куйбышева: через Куйбышева YC ↔ YK, через въезд к отелю YP ↔ YQ
  { base: YC, y: 2.77, toward: YK, site: 29, dark: true }, { base: YK, y: 3.3, toward: YC, site: 29, dark: true }, { base: YP, y: 2.96, toward: YQ, site: 29, dark: true }, { base: YQ, y: 2.9, toward: YP, site: 29, dark: true },
  // У Энгельса: через улицу с севера — EP и EC друг на друга; на ED — через улицу с юга (куда смотрит — принято: к южному углу)
  { base: EP, y: 3.0, toward: EC, site: 16, dark: true }, { base: EC, y: 2.6, toward: EP, site: 16, dark: true }, { base: ED, y: 2.5, toward: [-486.5, 513.5], site: 17, dark: true },
  { base: PN, y: 3.1, toward: PE, site: 10, dark: true }, { base: PE, y: 2.55, toward: PN, site: 10, dark: true }, { base: CS, y: 2.6, toward: CL, site: 11, dark: true }, { base: CW, y: 2.35, toward: CF, site: 13, dark: true },
];

const sited = new Map<Signal, RealSite>();
export const realSite = (s: Signal) => sited.get(s) ?? REAL_SITES.find((r) => Math.hypot(r.near[0] - s.p[0], r.near[1] - s.p[1]) < 15 && r.dir[0] * s.d[0] + r.dir[1] * s.d[1] > 0.8);
/**
 * Ставит сигналы на настоящие стоп-линии: точка сигнала — в 3 м за серединой линии по ходу, ширина — длина линии.
 * Правило «проезд на красный» считает стоп-линию от этой точки, поэтому она должна совпадать с нарисованной. Вызывать один раз, до построения города.
 */
export function settleSites(signals: Signal[]) {
  for (const s of signals) {
    const site = realSite(s); if (!site) continue;
    sited.set(s, site); if (!site.line) continue;
    const [a, b] = site.line, w = Math.hypot(b[0] - a[0], b[1] - a[1]), k = (a[1] - b[1]) * site.dir[0] + (b[0] - a[0]) * site.dir[1] < 0 ? -1 : 1, d: V2 = [((a[1] - b[1]) / w) * k, ((b[0] - a[0]) / w) * k];
    s.p = [(a[0] + b[0]) / 2 + d[0] * 3, (a[1] + b[1]) / 2 + d[1] * 3]; s.d = d; s.w = w; s.oneway = true;
  }
  // Остальные сигналы на участках сети: стоп-линия правила — та, что нарисована участком. Сигнал из карты стоит где придётся
  // (у Янки Купалы — на 10 м раньше линии); если его линия уже совпадает с нарисованной до метра, он не трогается
  for (const s of signals) {
    if (sited.has(s)) continue;
    const stop = stopNear(s.p, s.d); if (!stop) continue;
    const [a, b] = stop.line, m: V2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], d = stop.dir;
    if (Math.abs((s.p[0] - s.d[0] * 3 - m[0]) * d[0] + (s.p[1] - s.d[1] * 3 - m[1]) * d[1]) < 1) continue;
    s.p = [m[0] + d[0] * 3, m[1] + d[1] * 3]; s.d = d; s.w = Math.hypot(b[0] - a[0], b[1] - a[1]); s.oneway = true;
  }
}
