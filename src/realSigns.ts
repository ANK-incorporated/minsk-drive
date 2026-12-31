import * as THREE from 'three';
import { Mesher } from './geom';
import { arrow, ringArrow } from './roadMarks';
import { atKozlova } from './junctionMarks';
import { KT, locate, placeAt } from './roadModel';
import { REAL_POLES } from './realSignals';
import type { Block } from './signals';
import { axisPoint } from './streetMarks';
import { aheadRightSign, mainRoadSign, stopSign, walker } from './textures';
import type { Move } from './survey';
import type { V2 } from './types';
import { buildRoadPosts } from './roadPosts';
import { PHONE } from './device';
import { releaseSignArt, signArt } from './signArt';

/**
 * Дорожные знаки проспекта от цирка до площади Победы и самой площади: что висит на месте, а не что следует из правил.
 * Прочитаны глазами по панорамам (декабрь 2026); столб найден пересечением взглядов с двух-пяти точек и поправлен
 * по основанию и тени фонаря на спутниковом снимке. Почти все знаки висят на фонарях.
 */
type Kind = 'niezalAhead' | 'yaKupalySides' | 'turnRight' | 'exceptMarksa38' | 'exceptGuests' | 'kiravaLeft' | 'intoLeft' | 'zone130' | 'lanesL_S_SR' | 'bahdanovichaAhead' | 'starazhouskayaRight' | 'carOnly' | 'turnLeft' | 'hours21' | 'zone250' | 'school' | 'hours7' | 'hours8' | 'hours6' | 'lanes2and2' | 'pashkevichLeft' | 'kuybyshevaAhead' | 'kamunSides' | 'niamihaLeft' | 'mainAheadLeft' | 'lanesS_R' | 'lanesL_LS' | 'lanesL_LS_R' | 'kuybyshevaLeft' | 'kuybyshevaRight' | 'parkSide' | 'parkSideLeft' | 'kiss' | 'kissHours' | 'kissLanes' | 'weekend' | 'exceptSpecial' | 'zone150' | 'lanesL_LR_R' | 'walkPath' | 'v50' | 'up10' | 'noUturn' | 'noScooter' | 'mainLeft' | 'mainRight' | 'mainAheadRight' | 'charge' | 'onePlace' | 'paid' | 'noCrossing' | 'kupalyLeft' | 'kupalyAhead' | 'kiravaRight' | 'kirava' | 'm200' | 'shared' | 'lanes2and3' | 'lanes1and2' | 'right7' | 'exceptDisabled' | 'electro' | 'oblgov' | 'zone200' | 'exceptRdkp' | 'sight' | 'lanesL_LS_SR' | 'lanes3down' | 'lanes2up' | 'lanesL_LSR' | 'lanesLS_R' | 'straight' | 'noPed' | 'lanesSSR' | 'lanesLSR' | 'lanesL_S' | 'lanesS_SR' | 'lanes3and2' | 'down' | 'noTruck15' | 'toLeft' | 'toRight' | 'deadEndRight' | 'parkStep' | 'v10' | 'lanesLS' | 'children' | 'bike' | 'zone400' | 'lanesLR' | 'walkRight' | 'walkLeft' | 'parkSK' | 'workHours' | 'lanesBoth' | 'lanesTwo' | 'narrowBoth' | 'closed' | 'deadEnd' | 'exceptDiplomats' | 'noRight' | 'keepLeft' | 'noPark' | 'up30' | 'tramStop' | 'keepRight' | 'keepRightYellow' | 'stripes' | 'uturn' | 'm150' | 'up20' | 'main' | 'ahead' | 'give' | 'giveYellow' | 'ring' | 'round' | 'cross' | 'stop' | 'arrows' | 'bus' | 'busLane' | 'photo' | 'moto' | 'hours' | 'left' | 'noEntry' | 'left70' | 'm30' | 'm80' | 'lanes' | 'bump' | 'noLeft' | 'v40' | 'under' | 'foot' | 'footRev' | 'footEnd' | 'footEndRev' | 'crossYellow' | 'crossLeft' | 'crossYellowLeft' | 'narrow' | 'noTruck' | 'across' | 'lanesKozlova' | 'halt' | 'oneWayEnd' | 'keepBoth' | 'lanesTurn' | 'tee' | 'parkPaid' | 'parkWay' | 'parkInfo' | 'park' | 'oneWay';
/**
 * Номер по ПДД РБ (приложение 2, Указ № 551, редакция с 01.09.2025; сверено помощником pdd) и, у табличек, что на них написано.
 * «Остановка запрещена» здесь — stop, 3.27; у светофоров (src/survey.ts) stop — это 2.5. Стрелки 7.2.4 под 3.27 — повтор внутри зоны:
 * запрет действует и до столба, и после него, до таблички 7.2.3 или до ближайшего обозначенного перекрёстка (со знаком приоритета).
 */
export const SIGNS: Record<Kind, { no: string; metres?: number; /** масса на знаке, т */ tonnes?: number; hours?: [number, number] }> = {
  // stripes — не знак, а щиток с вертикальной разметкой 2.1.1 из приложения 3
  tramStop: { no: '5.13.1' }, keepRight: { no: '4.2.1' }, keepLeft: { no: '4.2.2' }, noPark: { no: '3.28' }, up30: { no: '7.2.2', metres: 30 }, keepRightYellow: { no: '4.2.1' }, stripes: { no: '2.1.1' }, uturn: { no: '5.11.1' }, m150: { no: '7.1.1', metres: 150 }, up20: { no: '7.2.2', metres: 20 },
  main: { no: '2.1' }, ahead: { no: '4.1.4' }, give: { no: '2.4' }, giveYellow: { no: '2.4' }, ring: { no: '7.13' }, round: { no: '4.3' }, cross: { no: '5.16.2' }, crossYellow: { no: '5.16.2' },
  crossLeft: { no: '5.16.1' }, crossYellowLeft: { no: '5.16.1' }, // слева от дороги; в Беларуси наоборот, чем в России
  stop: { no: '3.27' }, arrows: { no: '7.2.4' }, bus: { no: '5.12.1' }, busLane: { no: '5.9.1' }, photo: { no: '1.37' }, moto: { no: '3.5' }, hours: { no: '7.5.4', hours: [22, 6] },
  left: { no: '1.31.5' }, noEntry: { no: '3.1' }, left70: { no: '7.1.4', metres: 70 }, m30: { no: '7.1.1', metres: 30 }, m80: { no: '7.1.1', metres: 80 }, lanes: { no: '5.8.1' },
  noTruck: { no: '3.4' }, across: { no: '7.3.3' }, lanesKozlova: { no: '5.8.1' }, lanesTurn: { no: '5.8.1' },
  halt: { no: '2.5' }, oneWayEnd: { no: '5.6' }, keepBoth: { no: '4.2.3' }, tee: { no: '1.31.3' }, 
  // parkPaid — 5.15 с монетами прямо на щите (опытный знак Минска, смысл таблички 7.8); parkWay — поперёк улицы, капотом к тротуару; parkInfo — щит с условиями оплаты, не знак
  parkPaid: { no: '5.15' }, parkWay: { no: '7.6.14' }, parkInfo: { no: '' }, park: { no: '5.15' }, oneWay: { no: '5.5' },
  // exceptDiplomats — табличка с надписью «кроме дипломатического автотранспорта» под 3.27: номера в ПДД нет, такие допускает п. 36 приложения 2 с разрешения ГАИ
  // Стоянка на Фрунзе: walkRight и walkLeft — поперёк дороги, целиком на тротуаре, капотом от дороги; workHours — по рабочим дням; parkSK — «для автотранспорта работников Следственного комитета», номера в ПДД нет
  // noTruck15 — на рисунке грузовика написано «1,5 т»; toLeft, toRight — табличка с одной стрелкой: запрет действует на той улице; down — конец зоны; deadEndRight — тупик на ответвлении направо; parkStep — вдоль дороги, целиком на тротуаре справа
  down: { no: '7.2.3' }, noTruck15: { no: '3.4', tonnes: 1.5 }, toLeft: { no: '7.3.2' }, toRight: { no: '7.3.1' }, deadEndRight: { no: '5.19.2' }, parkStep: { no: '7.6.3' }, v10: { no: '3.24.1' }, lanesLS: { no: '5.8.1' },
  // указатели полос у цирка: lanesL_S и lanesS_SR — два щитка одного подъезда рядом; lanes3and2 — две полосы к водителю попутные, три встречные
  lanesSSR: { no: '5.8.1' }, lanesLSR: { no: '5.8.1' }, lanesL_S: { no: '5.8.1' }, lanesS_SR: { no: '5.8.1' }, lanes3and2: { no: '5.8.8' },
  // улица Энгельса у проспекта: lanesL_LSR — с севера, lanesLS_R — с юга; lanes3down и lanes2up — два щита на одной опоре на улице Ленина: три встречные полосы и две попутные
  // Янки Купалы у Куйбышева и Немиги: щиты полос; kuybyshevaLeft, kuybyshevaRight — указатели «вул. Куйбышава»
  lanesS_R: { no: '5.8.1' }, lanesL_LS: { no: '5.8.1' }, lanesL_LS_R: { no: '5.8.1' }, niamihaLeft: { no: '5.21.1' }, kuybyshevaLeft: { no: '5.21.1' }, kuybyshevaRight: { no: '5.21.1' },
  lanesL_LSR: { no: '5.8.1' }, lanesLS_R: { no: '5.8.1' }, lanesL_LS_SR: { no: '5.8.1' }, lanesL_LR_R: { no: '5.8.1' }, walkPath: { no: '4.6.1' }, lanes3down: { no: '5.8.8' }, lanes2up: { no: '5.8.8' }, straight: { no: '4.1.1' }, noPed: { no: '3.10' },
  // exceptMarksa38 — «кроме транспорта сотрудников административного здания, ул. К. Маркса, 38» под 3.1; exceptGuests — «кроме гостей отеля» под 3.18.1 на Зыбицкой
  // у Дворца профсоюзов: exceptRdkp — синяя табличка «кроме а/транспорта РДКП» под 3.18.1; sight — указатель достопримечательности, на правила не влияет: номеров в ПДД для них не записано
  // стоянка на Энгельса: right7 — «7 м →», запрет только на семи метрах вправо от знака; oblgov — «Для автотранспорта Минского облисполкома», номера в ПДД нет
  // Интернациональная: parkSide, parkSideLeft — вдоль бордюра справа и слева; kiss — щит «высаджвай + праязджай» (зона высадки школьников), kissHours — часы её работы, kissLanes — щит, где она: номеров в ПДД у них нет.
  // weekend — «20:00 пятница — 8:00 понедельник», exceptSpecial — «кроме специального автотранспорта»: надписи вместо номерных табличек
  parkSide: { no: '7.6.1' }, parkSideLeft: { no: '7.6.10' }, kiss: { no: '' }, kissHours: { no: '' }, kissLanes: { no: '' }, weekend: { no: '' }, exceptSpecial: { no: '' }, zone150: { no: '7.2.1', metres: 150 },
  // mainLeft, mainRight, mainAheadRight — «Направление главной дороги»: главная снизу налево, снизу направо, сверху направо; charge — станция зарядки, onePlace — «1 месца»; paid — монеты; noCrossing — щит «Перехода НЕТ!», не знак ПДД
  // kupalyLeft, kupalyAhead, kiravaRight, kirava — указатели с названиями улиц; m200 — «200 м» (расстояние до места); lanes2and3 — две полосы навстречу, три попутные; lanes1and2 — одна навстречу, две попутные; shared — дорожка для пешеходов и велосипедистов без разделения
  v50: { no: '3.24.1' }, up10: { no: '1.14' }, noUturn: { no: '3.19' }, noScooter: { no: '3.35' }, mainLeft: { no: '7.13' }, mainRight: { no: '7.13' }, mainAheadRight: { no: '7.13' }, mainAheadLeft: { no: '7.13' }, charge: { no: '6.3.3' }, onePlace: { no: '' }, paid: { no: '7.8' }, noCrossing: { no: '' },
  kupalyLeft: { no: '5.21.1' }, kupalyAhead: { no: '5.21.1' }, kiravaRight: { no: '5.21.1' }, kirava: { no: '5.26.2' }, m200: { no: '7.1.1', metres: 200 }, shared: { no: '4.11.1' }, lanes2and3: { no: '5.8.8' }, lanes1and2: { no: '5.8.8' },
  // Куйбышева: school — жёлтый щит «ШКОЛА» с детьми, номера в ПДД нет; hours7, hours8, hours6 — «7.00–20.00», «8.00–20.00», «6.00–23.00»; pashkevichLeft, kuybyshevaAhead, kamunSides — указатели улиц; lanes2and2 — две полосы навстречу, две попутные
  school: { no: '' }, hours7: { no: '7.5.4', hours: [7, 20] }, hours8: { no: '7.5.4', hours: [8, 20] }, hours6: { no: '7.5.4', hours: [6, 23] }, hours21: { no: '7.5.4', hours: [7, 21] }, carOnly: { no: '7.4.3' }, zone130: { no: '7.2.1', metres: 130 }, lanesL_S_SR: { no: '5.8.1' }, bahdanovichaAhead: { no: '5.21.1' }, starazhouskayaRight: { no: '5.21.1' }, turnLeft: { no: '4.1.3' }, turnRight: { no: '4.1.2' }, zone250: { no: '7.2.1', metres: 250 }, lanes2and2: { no: '5.8.8' }, pashkevichLeft: { no: '5.21.1' }, kuybyshevaAhead: { no: '5.21.1' }, kamunSides: { no: '5.21.1' },
  intoLeft: { no: '5.7.2' }, right7: { no: '7.2.5', metres: 7 }, exceptDisabled: { no: '7.18' }, electro: { no: '7.4.10' }, oblgov: { no: '' },
  zone200: { no: '7.2.1', metres: 200 }, exceptRdkp: { no: '' }, exceptMarksa38: { no: '' }, exceptGuests: { no: '' }, kiravaLeft: { no: '5.21.1' }, niezalAhead: { no: '5.21.1' }, yaKupalySides: { no: '5.21.1' }, sight: { no: '' },
  children: { no: '1.21' }, bike: { no: '1.22' }, zone400: { no: '7.2.1', metres: 400 }, lanesLR: { no: '5.8.2' }, walkRight: { no: '7.6.9' }, walkLeft: { no: '7.6.18' }, parkSK: { no: '' }, workHours: { no: '7.5.6', hours: [7, 19] },
  lanesBoth: { no: '5.8.8' }, lanesTwo: { no: '5.8.1' }, narrowBoth: { no: '1.18.1' }, closed: { no: '3.2' }, deadEnd: { no: '5.19.1' }, exceptDiplomats: { no: '' },
  bump: { no: '1.16.1' }, narrow: { no: '1.18.2' }, noLeft: { no: '3.18.2' }, noRight: { no: '3.18.1' }, v40: { no: '3.24.1' }, under: { no: '5.17.2' },
  foot: { no: '4.11.1' }, footRev: { no: '4.11.1' }, footEnd: { no: '4.11.2' }, footEndRev: { no: '4.11.2' },
};
interface Plate { k: Kind; /** середина щитка над землёй, м */ y: number; /** вынос на кронштейне влево, к дороге, м */ out?: number; /** к каким своим полосам относится, счёт от осевой с нуля; нет — ко всей проезжей части */ lanes?: number[] }
interface Face { /** курс водителя, который читает знак: 0 — север, по часовой */ to: number; plates: Plate[]; /** null — знак поворота или направления относится не к перекрёстку (въезд во двор, стоянка, участок улицы за перекрёстком): правило манёвров его не читает */ turn?: null }
interface Post { p: V2; own?: true; /** знак на жёлтой пластиковой тумбе, а не на столбе */ tub?: true; /** висит на растяжке над дорогой, столба нет */ wire?: true; /** столб стоит на самой стоянке, между машинами: она входит в асфальт участка */ bay?: true; /** что закрывает знак 3.1 или 3.2, если не дорогу прямо за столбом: края поперечника и курс въезда; null — закрытого места на дорогах игры нет или знак действует не всегда */ gate?: [V2, V2, number] | null; faces: Face[]; /** откуда взято: точка съёмки панорамы и курс, как в имени файла, и год */ src?: string }

const IN = 49, OUT = 229; // проспект: к площади и от площади
const pl = (k: Kind, y: number, out = 0): Plate => ({ k, y, out });
/** Фонари справа за перекрёстком с Козлова: по теням на снимке и двум панорамам, точность 1–2 м. */
const KOZLOVA = [placeAt('prospekt-kozlova-sv', 4, 'right', 1.65).p, placeAt('prospekt-kozlova-sv', 38.6, 'right', 1.55).p, placeAt('prospekt-kozlova-sv', 67.5, 'right', 1.75).p];
/** Фонари проспекта от Октябрьской площади до Янки Купалы: слева от дома профсоюзов на восток, потом справа. Место — белые основания и тени на снимке Esri 07.06.2025 (до 0,5 м), справа в тени деревьев — по паре напротив; пары подтверждены панорамами. */
/** Улица Энгельса у Октябрьской площади, сторона домов: основания видны на снимке через 35 м, по панорамам сошлось до 1–2 м. */
const ENGELSA: V2[] = [[-556.8, 427.5], [-578.4, 400], [-600.4, 373.1], [-622.8, 346.2], [-644.9, 319.3]];
/** Фонарь на углу дома 4 по Энгельса, у Интернациональной. */
const INTER: V2 = [-668, 291];
/** Янки Купалы от Карла Маркса на юг: у домов и у парка. Места — по панорамам 2026 года (references/zamery/kupaly-marksa.md): у Кирова до 0,5 м, остальные до 2 м. */
const KUPALY_HOUSES: V2[] = [[-23.7, 363.8], [36.2, 470.6], [50.6, 491.1], [66.1, 520.5], [81.2, 544.5], [97.4, 568.6], [112.7, 592]], KUPALY_PARK: V2[] = [[54.3, 464.9], [67.1, 485.6]];
/** Перекрёсток Янки Купалы с Интернациональной: фонари у парка, у домов и на Интернациональной (панорамы 2026 года, до 0,7 м). */
const KI_PARK: V2[] = [[-281.9, -13.7], [-302.1, -41]], KI_HOUSES: V2[] = [[-292.9, 6.3], [-279, 25.3], [-318.8, -28.3]], KI_INTER: V2 = [-310.3, 6];
const PLAZA: V2[] = [[-344.3, 353.2], [-323.7, 335.4], [-297.2, 312.5], [-271.9, 290.6], [-248.1, 270], [-224.5, 249.6], [-197.3, 226.1], [-178.2, 209.6],
  [-326.9, 373.5], [-306.3, 355.6], [-279.7, 332.7], [-254.4, 310.8], [-230.6, 290.2], [-207, 269.8], [-179.9, 246.3], [-160.7, 229.8]];
/** Интернациональная: фонари на южной стороне (панорамы 2026 года, до 0,5 м; пятый и шестой двухрожковые, в игре пока обычные). */
const INTER_SOUTH: V2[] = [[-341.85, 32.23], [-374.42, 55.56], [-396.78, 75], [-422.27, 95.65], [-443.37, 116.77], [-464.53, 136.74], [-495.93, 161.3], [-541.25, 193.33], [-606.98, 247.05]];
/** Янки Купалы от моста до Немиги, три системы замера kupaly-sever.md (как kna, knb, knc в src/streetMarks.ts): у первой s на северо-запад до Куйбышева, у второй дальше к Немиге, у третьей по Куйбышева; o вправо. */
const NA = (s: number, o: number): V2 => [-290 - 0.6157 * s + 0.788 * o, -8 - 0.788 * s - 0.6157 * o], NB = (s: number, o: number): V2 => [-470 - 0.866 * s + 0.5 * o, -225 - 0.5 * s - 0.866 * o], NC = (s: number, o: number): V2 => [-470 + 0.5736 * s + 0.8192 * o, -225 - 0.8192 * s + 0.5736 * o];
/** Фонари там же (снимок Esri 07.06.2025 по теням и панорамы 2026 года, до 0,7 м; слева у аллеи до 2 м): у парка и у домов до Куйбышева, потом у отеля и у парка до Немиги. */
const NA_RIGHT: V2[] = [NA(151.9, 10.7), NA(184.1, 9.3), NA(208, 8.7), NA(243.4, 7.9), [-453.4, -227.5]], NA_LEFT: V2[] = [NA(114.3, -9.5), NA(149.8, -10.6), NA(197.6, -20)];
const NB_LEFT: V2[] = [[25.6, -7.8], [54.5, -3.3], [84, -2], [114, -1.5], [142, -6], [166, -5.8], [188, -6.2], [214, -7.2], [237, -10]].map(([s, o]) => NB(s, o)), NB_RIGHT: V2[] = [[21.5, 19.2], [55, 20.4], [83, 22.6], [148.4, 22.7], [164.7, 22.6], [183.5, 21.8], [207.6, 20.9]].map(([s, o]) => NB(s, o));
/** Точка на Куйбышева: s от Янки Купалы, o вправо от осевой; навстречу — курс 218. */
const KY = (s: number, o: number) => axisPoint('kuybysheva', s, o);
/** Фонари Куйбышева через 35 м: места — общим расчётом по направлениям с 18 панорам 2026 года, до 0,7 м; за 340 м — до 1,5 м. */
/** Улица Архитектора Заборского (система zab из src/streetMarks.ts): s от «зебры» у Богдановича на северо-запад, o вправо. */
const ZR = (s: number, o: number): V2 => [-639.68 - 0.9043 * s + 0.4269 * o, -509.92 - 0.4269 * s - 0.9043 * o];
/** Улица Богдановича (система bog в src/streetMarks.ts): фонари у парка и у домов, общий расчёт с 18 кадров панорам, до 1 м. */
const BG = (t: number, o: number): V2 => [-683 + 0.4269 * t + 0.9043 * o, -376 - 0.9043 * t + 0.4269 * o];
/** Кирова: фонари у парка, по снимку и панорамам 2026 года, до 1 м. */
const KV_LEFT: V2[] = [21, 54.5, 88.5, 120, 158].map((s) => axisPoint('kirova', s, -4.2));
/** Зыбицкая (система zyb в src/streetMarks.ts): фонари, общий расчёт с десяти точек съёмки, до 1 м. */
const ZY = (t: number, o: number): V2 => [-663.26 + 0.9085 * t - 0.4179 * o, 2.99 + 0.4179 * t + 0.9085 * o];
const ZY_LEFT: V2[] = [[5, -5.2], [35, -5.2], [68.5, -6.3], [93, -7], [133.5, -6.3]].map(([t, o]) => ZY(t, o)), ZY_RIGHT: V2[] = [[167.8, 8.3], [187.7, 9.2], [216.9, 9.5]].map(([t, o]) => ZY(t, o));
const BG_PARK: V2[] = [[17.8, 7.7], [51.6, 7.6], [86, 7.9], [113, 8.2], [160, 8.5], [183, 8.5], [208, 8], [235, 8.5]].map(([t, o]) => BG(t, o)), BG_HOUSES: V2[] = [[16.1, -16.9], [161, -18.2], [180, -18.3], [207.5, -18], [234, -17.3]].map(([t, o]) => BG(t, o));
/** Улица Пашкевич (система pash в src/streetMarks.ts): фонари с белыми чугунными основаниями, слева и справа. */
const PA = (s: number, o: number): V2 => [-275.8 - 0.79299 * s + 0.60924 * o, -481.8 - 0.60924 * s - 0.79299 * o];
const PA_LEFT: V2[] = [[21.2, -6.3], [50.8, -6.6], [80, -6.9], [110.3, -7.2], [141.3, -7.9], [176.3, -12]].map(([s, o]) => PA(s, o)), PA_RIGHT: V2[] = [[21, 7.3], [51, 7], [84, 6.8], [141.8, 6], [177.6, 0.9]].map(([s, o]) => PA(s, o));
const KY_RIGHT: V2[] = [[35.5, 7.4], [74.3, 7.4], [110, 7.4], [142.5, 7.3], [173.8, 7.4], [207.6, 7.5], [239.6, 7.6], [271, 7.4], [303, 7.4], [345, 7.4], [386.2, 7.4], [417.3, 7.6]].map(([s, o]) => KY(s, o));
const KY_LEFT: V2[] = [[75.2, -7], [109.8, -6.7], [145.2, -6.7], [176.2, -6.8], [211.5, -6.8], [241.2, -7], [271.2, -6.7], [305, -6.7], [345.5, -6.9], [386.2, -6.7]].map(([s, o]) => KY(s, o));
/** Точка на Интернациональной в системе замера: s от Янки Купалы, o вправо; движение навстречу, курс 52. */
const IN_ = (s: number, o: number) => axisPoint('kii', s, o);
/** Проспект от площади Победы до Козлова и от Ленина до Энгельса: s — метры от начала участка сети, o — вправо от осевой. Основания фонарей — по снимку Esri 2025 года, до 0,7 м (справа тень домов: по верхушкам и теням). */
const PK = (s: number, o: number) => axisPoint('prospekt-pobedy-sv', s, o), LE = (s: number, o: number) => axisPoint('prospekt-lenina-engelsa', s, o);
const PK_LEFT = [[50.5, -13.4], [78.3, -13.2], [109.8, -12.65], [141, -12.8], [174.5, -13.3]].map(([s, o]) => PK(s, o)) /* у входов в переход — снаружи стенки, у дороги */, PK_RIGHT = [18.5, 48.8, 82.3, 118, 147, 170.5].map((s) => PK(s, 13.3));
const LE_LAMPS = [...[27.5, 63.8, 96.6].map((s) => LE(s, -13.2)), ...[28, 63.5, 96].map((s) => LE(s, 13.3))];
/** Проспект между цирком и Янки Купалы: u — от точки (−60, 128) к Янки Купалы, v — вправо, к парку. Основания фонарей — по снимку Esri 2025 года, до 0,5 м; шаг около 40 м. */
const CK = (u: number, v: number): V2 => [-60 - 0.7547 * u - 0.6561 * v, 128 + 0.6561 * u - 0.7547 * v];
const CIRK_PARK = [-122.5, -82.5, -42.7, -2.8, 37.3].map((u) => CK(u, 14.6)), CIRK_HOUSES = [[-117.4, -13.2], [-82, -12.6], [-42.4, -12.5], [-1.2, -12.4], [38, -12.5]].map(([u, v]) => CK(u, v));
/** Точка на Захарова: s от площади, o вправо от осевой. */
const ZA = (s: number, o: number) => axisPoint('zaharova', s, o);
/** Точка на Румянцева: s от Захарова, o вправо от оси участка, если смотреть от Захарова; движение навстречу, курс 230. */
const RU = (s: number, o: number) => axisPoint('rumyanceva', s, o);
/** Точка на Войсковом: s от Захарова на северо-восток, o вправо. */
const VO = (s: number, o: number) => axisPoint('voyskovy', s, o);
/** Точки на Коммунистической: вдоль сквера (s от Киселёва, движение навстречу, курс 50) и вдоль реки (s от поворота, движение навстречу, курс 140). */
const KS = (s: number, o: number) => axisPoint('kommunisticheskaya', s, o), KR = (s: number, o: number) => axisPoint('kommunisticheskaya-reka', s, o);
/** Коммунистическая от реки до Красной (KO), её перекрёсток (KJ) и Красная (KA): системы замеров из src/streetMarks.ts. */
const KO = (s: number, o: number) => axisPoint('kom', s, o), KJ = (s: number, o: number) => axisPoint('komkr', s, o), KA = (s: number, o: number) => axisPoint('kra', s, o);
/** Фрунзе за участком frunze-yuv до Первомайской, o от осевой. */
const FP = (s: number, o: number) => axisPoint('frp', s, o);
/** Коммунистическая за Красной на северо-запад. */
const KN = (s: number, o: number) => axisPoint('komsz', s, o);
/** Точка на Киселёва: s от площади, o вправо от осевой. */
const KI = (s: number, o: number) => axisPoint('kiseleva', s, o);
/** Системы замеров у ворот парка: проезд у дома 38 и Фрунзе. */
const PR = (s: number, o: number) => axisPoint('p38', s, o), FZ = (s: number, o: number) => axisPoint('fz', s, o);
/** Все столбы со знаками. Порядок щитков — сверху вниз: табличка относится к знаку над ней. */
export const POSTS: Post[] = [
  // Перекрёсток с Козлова и Машерова. Въезд с Машерова (курс 128): столб справа, столб на площадке трамвая, островок у перехода
  { p: KT(40.7, 17.9), faces: [{ to: 128, plates: [pl('give', 6.5), pl('noTruck', 5.65), pl('across', 5.05), pl('lanesKozlova', 4.45)] }], src: 'x+0559_z-0530 h128_plus1, 2026' },
  { p: KT(39.7, 3.3), faces: [{ to: 128, plates: [pl('give', 5.2)] }], src: 'x+0566_z-0558 h128_plus1, 2026' },
  { p: KT(49.4, 3.3), faces: [{ to: 128, plates: [pl('crossLeft', 3.1, -0.5)] }], src: 'x+0577_z-0515 h062_plus2, 2026' },
  // Угол у газона: стойка пешеходного светофора, знак с двух сторон
  { p: KT(50.2, -19.6), faces: [{ to: 308, plates: [pl('cross', 3.15, -0.55)] }, { to: 128, plates: [pl('crossLeft', 3.15, 0.55)] }], src: 'x+0591_z-0540 h100_plus1 и x+0663_z-0485 h308_plus2, 2026' },
  // Въезд с Козлова (курс 308): столб светофора справа, фонарь за ним, столб на островке, щит полос за 11 м до стоп-линии
  { p: KT(99.4, -18.5), faces: [{ to: 308, plates: [pl('cross', 3.7, -0.55)] }], src: 'x+0663_z-0485 h308_plus2, 2026' },
  { p: KT(93.1, -18.4), faces: [{ to: 308, plates: [pl('give', 6.4), pl('noTruck', 5.5), pl('across', 4.9)] }], src: 'x+0663_z-0485 h308_plus2, 2026' },
  { p: KT(89.8, -6), faces: [{ to: 308, plates: [pl('give', 3.95), pl('crossLeft', 3.05, -0.55)] }], src: 'x+0639_z-0505 h232_plus2, 2026' },
  { p: KT(99.6, -6.2), faces: [{ to: 128, plates: [pl('crossLeft', 3.1, -0.5)] }], src: 'x+0623_z-0484 h038_plus1, 2026' },
  { p: KT(113.9, -20.5), faces: [{ to: 308, plates: [pl('lanesKozlova', 6, 0.9)] }], src: 'x+0656_z-0488 h307, 2026' },
  // Выезд на Козлова: фонарь у перехода
  { p: KT(91, 13.6), faces: [{ to: 128, plates: [pl('stop', 3.8), pl('cross', 2.9, -0.55)] }], src: 'x+0566_z-0558 h128_plus1, 2026' },
  // Машерова и Козлова за перекрёстком: торцы трамвайных площадок и фонари; места фонарей — из src/tram.ts
  { p: KT(-15.6, 1.7), own: true, faces: [{ to: 143, plates: [pl('tramStop', 3.1), pl('keepRightYellow', 2.06), pl('stripes', 1)] }], src: 'x+0525_z-0577 h137_plus3, 2026' },
  { p: KT(-27.2, 15.5), faces: [{ to: 143, plates: [pl('stop', 4.2)] }], src: 'x+0525_z-0577 h145, 2026' },
  { p: KT(41, -17.5), faces: [{ to: 308, plates: [pl('bus', 3.1)] }], src: 'x+0639_z-0505 h303_plus3, 2026' },
  { p: KT(11.3, -17.5), faces: [{ to: 308, plates: [pl('uturn', 5.25), pl('m150', 4.67), pl('stop', 4.07), pl('up20', 3.34)] }], src: 'x+0591_z-0540 h314_plus3, 2026' },
  { p: KT(-16.2, -19.1), faces: [{ to: 314, plates: [pl('narrow', 3.55), pl('v40', 2.7)] }], src: 'x+0591_z-0540 h314_plus3, 2026' },
  { p: KT(165.2, -4.9), own: true, faces: [{ to: 308, plates: [pl('tramStop', 2.8), pl('keepRight', 1.87), pl('stripes', 0.96)] }], src: 'x+0712_z-0444 h299_plus3, 2026' },
  { p: KT(132, -19), faces: [{ to: 308, plates: [pl('stop', 3.5), pl('arrows', 2.75)] }], src: 'x+0688_z-0466 h318_plus2, 2026' },
  // Проспект у перекрёстка: знаки на мачтах светофоров, от площади и к площади
  { p: [604, -483.4], faces: [{ to: 40, plates: [pl('main', 5.65), pl('ahead', 4.8)] }], src: 'x+0580_z-0463 h047_plus2, 2026' },
  { p: [613.6, -542], faces: [{ to: 211, plates: [pl('main', 5.55), pl('ahead', 4.6)] }], src: 'x+0632_z-0559 h215_plus2, 2026' },
  // Проспект за перекрёстком с Козлова: полоса для маршрутных ТС и остановка «Козлова»
  { p: KOZLOVA[0], faces: [{ to: 31, plates: [pl('busLane', 3.1)] }], src: 'x+0622_z-0516 h038_plus2, 2026' },
  { p: KOZLOVA[1], faces: [{ to: 31, plates: [pl('stop', 5.35), pl('arrows', 4.6), pl('bus', 3.6)] }], src: 'x+0622_z-0516 h038_plus2, 2026' },
  // Захарова у Войскового переулка: два приподнятых перехода без светофоров. Точность мест 1–2 м
  { p: ZA(189, 7.6), faces: [{ to: 141, plates: [pl('bump', 4.2), pl('v40', 3.4)] }], src: 'x+0580_z-0108 h148_plus3, 2026' },
  { p: ZA(199, 11), own: true, faces: [{ to: 231, plates: [pl('noEntry', 2.4)] }], src: 'x+0580_z-0108 h148_plus3, 2026' }, // въезд во двор
  { p: ZA(231.7, 8.7), own: true, faces: [{ to: 141, plates: [pl('main', 2.85)] }], src: 'x+0621_z-0062 h141_plus1, 2026' },
  { p: ZA(248.7, 8.4), own: true, faces: [{ to: 141, plates: [pl('crossYellow', 2.8)] }, { to: 321, plates: [pl('crossYellowLeft', 2.8)] }], src: 'x+0621_z-0062 h152_plus3, x+0644_z-0034 h302_plus2, 2026' },
  { p: ZA(264.5, 8.4), own: true, faces: [{ to: 141, plates: [pl('crossYellow', 3.3)] }, { to: 321, plates: [pl('crossYellowLeft', 3.3)] }, { to: 231, plates: [pl('stop', 4.5)] }], src: 'x+0644_z-0034 h141, x+0664_z-0009 h316_plus3, 2026' },
  { p: ZA(275.5, 7.6), faces: [{ to: 141, plates: [pl('stop', 4.2)] }], src: 'x+0644_z-0034 h160_plus2, 2026' },
  { p: ZA(269.5, -8.5), own: true, faces: [{ to: 321, plates: [pl('main', 4), pl('crossYellow', 2.9)] }, { to: 141, plates: [pl('crossYellowLeft', 2.9)] }], src: 'x+0664_z-0009 h334_plus3, 2026' },
  { p: ZA(250, -8.5), own: true, faces: [{ to: 321, plates: [pl('crossYellow', 2.9)] }, { to: 141, plates: [pl('crossYellowLeft', 2.9)] }], src: 'x+0664_z-0009 h334_plus3, x+0621_z-0062 h134_plus3, 2026' },
  { p: ZA(242, -7.8), faces: [{ to: 321, plates: [pl('stop', 4.1), pl('arrows', 3.33)] }], src: 'x+0644_z-0034 h321_plus1, 2026' },
  // Войсковый переулок у Захарова: выезд с юго-запада, въезд в одностороннюю северо-восточную часть
  { p: VO(-9.3, 4.1), own: true, faces: [{ to: 50, plates: [pl('give', 3.6), pl('cross', 2.75)] }, { to: 230, plates: [pl('crossLeft', 2.75)] }], src: 'x+0621_z-0017 h065_plus3, 2026' },
  { p: VO(-6.3, -6.1), own: true, faces: [{ to: 230, plates: [pl('cross', 2.6)] }, { to: 50, plates: [pl('crossLeft', 2.6)] }], src: 'x+0621_z-0017 h040_plus3, x+0663_z-0052 h250_plus3, 2026' },
  { p: VO(-15.9, -5.3), faces: [{ to: 230, plates: [pl('stop', 4.3)] }], src: 'x+0663_z-0052 h250_plus3, x+0621_z-0017 h050, 2026' },
  { p: VO(10.5, 4), own: true, faces: [{ to: 50, plates: [pl('stop', 3.75), pl('oneWay', 3.03), pl('cross', 2.3)] }, { to: 230, plates: [pl('crossLeft', 2.3)] }], src: 'x+0621_z-0017 h065_plus3, x+0663_z-0052 h212_plus3, 2026' },
  { p: VO(-225.2, -5.75), own: true, faces: [{ to: 230, plates: [pl('give', 4.1), pl('cross', 3.05)] }, { to: 50, plates: [pl('crossLeft', 3.05)] }], src: 'x+0478_z+0099 h230, x+0458_z+0116 h050, 2026' },
  { p: VO(-226.8, 4.3), own: true, faces: [{ to: 50, plates: [pl('stop', 3.2)] }], src: 'x+0458_z+0116 h050, 2026' },
  { p: VO(13.7, -6.6), own: true, faces: [{ to: 50, plates: [pl('park', 3.05), pl('parkWay', 2.45), pl('crossLeft', 1.85)] }], src: 'x+0621_z-0017 h040_plus3, 2026' },
  // Румянцева: столб светофора у стоп-линии, щит полос, тумбы на носу островка и у начала стоянки, столб платной стоянки у дальнего конца; щит напротив примыкания, за Захарова
  { p: RU(11.2, -3.6), faces: [{ to: 230, plates: [pl('halt', 5.2), pl('oneWayEnd', 4.42), pl('cross', 3.4, -0.55)] }], src: 'x+0598_z-0207 h230_plus2, x+0576_z-0188 h230_plus1, 2026' },
  { p: RU(52.2, -4), own: true, faces: [{ to: 230, plates: [pl('lanesTurn', 2.75)] }], src: 'x+0598_z-0207 h230_plus2, 2026' },
  { p: RU(39.3, 1.45), own: true, tub: true, faces: [{ to: 230, plates: [pl('keepBoth', 1.62)] }], src: 'x+0598_z-0207 h230_plus2, 2026' },
  { p: RU(50.3, 3.5), own: true, tub: true, faces: [{ to: 230, plates: [pl('keepRight', 1.62)] }], src: 'x+0576_z-0188 h050, x+0598_z-0207 h215_t-8_plus2, 2026' },
  { p: RU(116.5, 7.9), own: true, faces: [{ to: 230, plates: [pl('parkPaid', 3.85), pl('parkWay', 3.2), pl('parkInfo', 1.75)] }], src: 'x+0644_z-0246 h230, h200_t-3_plus3, 2026' },
  { p: ZA(101.9, 7.2), own: true, faces: [{ to: 230, plates: [pl('tee', 2.2)] }], src: 'x+0559_z-0173 h230_plus1, x+0598_z-0207 h230_plus2, 2026' },
  // Ворота парка: въезд навстречу запрещён, переход с двух сторон; дальше Фрунзе — неровность и 40, стоянка, главная дорога у Румянцева и у Войскового. Столбы сняты с одной-двух точек, около метра
  { p: PR(193.3, -7.2), faces: [{ to: 50, plates: [pl('noEntry', 4.6)] }], src: 'x+0316_z-0100 h050, 2026' },
  { p: PR(210, -10), own: true, faces: [{ to: 50, plates: [pl('crossYellow', 3.3)] }, { to: 230, plates: [pl('crossYellowLeft', 3.3)] }], src: 'x+0316_z-0100 h050, x+0341_z-0123 h230, 2026' },
  { p: PR(205.2, 3.4), own: true, faces: [{ to: 230, plates: [pl('park', 4.5), pl('crossYellow', 3.55)] }, { to: 50, plates: [pl('crossYellowLeft', 3.55)] }, { to: 327, plates: [pl('noRight', 2.7)] }], src: 'x+0316_z-0100 h050, x+0341_z-0123 h230, x+0328_z-0078 h327, 2026' },
  { p: PR(155.4, -6.6), own: true, faces: [{ to: 230, plates: [pl('crossYellowLeft', 2.9)] }], src: 'x+0365_z-0144 h230, 2026' },
  { p: FZ(8.7, 3.9), faces: [{ to: 147, plates: [pl('bump', 3.25), pl('v40', 2.45)] }], src: 'x+0328_z-0078 h147, 2026' },
  { p: FZ(17.5, 4.4), own: true, faces: [{ to: 147, plates: [pl('park', 3.3)] }], src: 'x+0328_z-0078 h147, x+0341_z-0058 h327, 2026' },
  { p: FZ(72.8, 3.4), own: true, faces: [{ to: 147, plates: [pl('main', 3.25)] }], src: 'x+0357_z-0033 h147, x+0371_z-0015 h327, 2026' },
  { p: FZ(90.3, -5.8), own: true, faces: [{ to: 327, plates: [pl('main', 2.95)] }], src: 'x+0371_z-0015 h147, x+0392_z+0021 h327, 2026' },
  { p: FZ(131.3, -7.9), own: true, faces: [{ to: 327, plates: [pl('park', 3.4)] }], src: 'x+0392_z+0021 h147, x+0410_z+0048 h327, 2026' },
  { p: FZ(226.8, 5.9), own: true, faces: [{ to: 147, plates: [pl('main', 3)] }], src: 'x+0446_z+0099 h147, x+0469_z+0133 h327, 2026' },
  { p: FZ(248.5, -4.7), own: true, faces: [{ to: 327, plates: [pl('main', 3)] }], src: 'x+0469_z+0133 h327, 2026' },
  // Киселёва у второго перехода: переход на фонаре слева и на столбе справа (оба щитка в жёлтой рамке), тумба на мысике, запрет стоянки на 30 м перед площадью
  { p: KI(247, -8), faces: [{ to: 139, plates: [pl('crossYellow', 3.6, -0.6)] }, { to: 319, plates: [pl('crossYellowLeft', 3.6, 0.6)] }], src: 'x+0210_z-0564 h150_t2_plus3, x+0251_z-0516 h319_plus1, 2026' },
  { p: KI(241.4, 6.5), own: true, faces: [{ to: 319, plates: [pl('crossYellow', 2.7)] }, { to: 139, plates: [pl('crossYellowLeft', 2.7)] }], src: 'x+0231_z-0539 h139, x+0251_z-0516 h319_plus1, 2026' },
  { p: KI(250.2, -4.95), own: true, tub: true, faces: [{ to: 139, plates: [pl('keepLeft', 1.9)] }], src: 'x+0210_z-0564 h150_t2_plus3, x+0231_z-0539 h319, 2026' },
  { p: KI(232.8, -8.5), own: true, faces: [{ to: 139, plates: [pl('noPark', 4.1), pl('up30', 3.4)] }], src: 'x+0231_z-0539 h139, h176_t12_plus3, 2026' },
  // Коммунистическая. Вдоль реки: неровность и 40 на кронштейне, запрет остановки на фонаре у домов, щит стоянки у реки; у поворота — переход с двух сторон, одностороннее и стоянка; дальше запрет у домов и щит у второго кармана
  { p: KR(97.3, 3.7), own: true, faces: [{ to: 140, plates: [pl('bump', 5.6, -1.3), pl('v40', 5.6, -2.2)] }], src: 'x+0139_z-0330 h140, 2026' },
  { p: KR(36.3, 3.5), faces: [{ to: 140, plates: [pl('stop', 3.8), pl('arrows', 3.05)] }], src: 'x+0174_z-0284 h140, 2026' },
  { p: KR(32.6, -8.6), own: true, faces: [{ to: 140, plates: [pl('park', 3.7), pl('parkWay', 3), pl('parkInfo', 1.6)] }], src: 'x+0174_z-0284 h140, x+0195_z-0260 h320, 2026' },
  { p: KS(202.7, -4.6), own: true, faces: [{ to: 50, plates: [pl('cross', 3.15)] }], src: 'x+0224_z-0226 h050, h140, 2026' },
  { p: KS(199.2, 3.2), own: true, faces: [{ to: 50, plates: [pl('crossLeft', 3.1)] }, { to: 230, plates: [pl('cross', 3.1)] }], src: 'x+0224_z-0226 h050, x+0249_z-0247 h230, 2026' },
  { p: KS(199.2, -4.55), own: true, faces: [{ to: 50, plates: [pl('oneWay', 4.5), pl('park', 3.7), pl('parkWay', 3.05), pl('parkInfo', 1.75)] }], src: 'x+0224_z-0226 h050, 2026' },
  { p: KS(190.3, 3.6), own: true, faces: [{ to: 50, plates: [pl('stop', 3.15)] }], src: 'x+0224_z-0226 h050, x+0249_z-0247 h230, 2026' },
  { p: KS(100.8, -4.3), own: true, faces: [{ to: 50, plates: [pl('park', 3.7), pl('parkWay', 3.05), pl('parkInfo', 1.75)] }], src: 'x+0319_z-0307 h230, x+0296_z-0287 h050, 2026' },
  // Румянцева, западная часть: въезд с Фрунзе в тупик, запрет остановки у ограды, выезд на Фрунзе. Щитки 3.27, прислонённые к бордюру, — временные, не поставлены
  { p: [386.94, -22.2], own: true, gate: [[382.2, -30.9], [387.1, -25.1], 50], faces: [{ to: 50, plates: [pl('closed', 4.4), pl('stop', 3.5), pl('deadEnd', 2.6)] }], src: 'x+0371_z-0015 h050, h057_plus3, 2026' },
  { p: [429.42, -57], own: true, faces: [{ to: 50, plates: [pl('stop', 3.1), pl('exceptDiplomats', 2.5)] }], src: 'x+0413_z-0051 h050, h062_plus3, 2026' },
  { p: [378.75, -28.76], own: true, faces: [{ to: 230, plates: [pl('give', 2.6)] }], src: 'x+0389_z-0030 h245_plus2, x+0413_z-0051 h230, 2026' },
  // Коммунистическая от Красной к реке: одностороннее и стоянка у парка, запрет остановки и неровность на фонарях у домов, переход на выступе, стоянка с местами для зарядки
  { p: KJ(167, -2.1), own: true, faces: [{ to: 136, plates: [pl('oneWay', 4.4), pl('park', 3.5), pl('parkWay', 2.75), pl('parkInfo', 1.5)] }], src: 'x-0005_z-0479 h130_plus2, 2026' },
  { p: KO(198.3, 3), faces: [{ to: 136, plates: [pl('stop', 3.75)] }], src: 'x-0005_z-0479 h130_plus2, 2026' },
  { p: KO(164.7, 3), faces: [{ to: 136, plates: [pl('bump', 4.1), pl('v40', 3.4)] }], src: 'x+0017_z-0463 h145_plus3, 2026' },
  { p: KO(137, -7.1), own: true, faces: [{ to: 136, plates: [pl('stop', 3.6), pl('parkInfo', 1.6)] }], src: 'x+0017_z-0463 h145_plus3, 2026' }, // под запретом синяя табличка, надпись не прочитана
  { p: KO(126.1, -3.7), own: true, faces: [{ to: 136, plates: [pl('keepLeft', 1.9)] }], src: 'x+0039_z-0440 h140_plus2, 2026' },
  { p: KO(112.7, -3.6), own: true, faces: [{ to: 136, plates: [pl('crossYellow', 3.3)] }], src: 'x+0060_z-0419 h137, x+0080_z-0397 h317, 2026' },
  { p: KO(107.7, 2.9), own: true, faces: [{ to: 136, plates: [pl('crossYellowLeft', 3.3)] }], src: 'x+0060_z-0419 h137, x+0080_z-0397 h317, 2026' },
  { p: KO(66.5, -7.4), own: true, faces: [{ to: 136, plates: [pl('park', 3.4)] }], src: 'x+0080_z-0397 h150_plus3, 2026' }, // под ним таблички «зарядка» и «2 месца»
  { p: KO(63.8, -7.4), own: true, faces: [{ to: 136, plates: [pl('park', 3.7), pl('parkWay', 3.05), pl('parkInfo', 1.7)] }], src: 'x+0080_z-0397 h150_plus3, 2026' },
  { p: KO(26.1, 3.1), faces: [{ to: 136, plates: [pl('stop', 4.2)] }], src: 'x+0122_z-0352 h137_plus2, 2026' },
  // Шлагбаум на петле вокруг газона у дома 8: стоп и одностороннее движение. Сняты с одной точки, около метра
  { p: [131.4, -357.3], own: true, faces: [{ to: 75, plates: [pl('halt', 2.7), pl('oneWay', 1.9)] }], src: 'x+0126_z-0357 h090, 2026' },
  // Фрунзе до Первомайской: 147 — к Первомайской, 327 — к парку
  { p: FP(72.3, -4.9), own: true, faces: [{ to: 327, plates: [pl('stop', 3.8), pl('children', 2.95), pl('zone400', 2.36)] }], src: 'x+0550_z+0256 h341_plus2, 2026' },
  { p: FP(73.6, 6.2), own: true, faces: [{ to: 147, plates: [pl('main', 3)] }], src: 'x+0550_z+0256 h312_plus2, x+0532_z+0228 h147, 2026' },
  { p: FP(76.9, 5.9), own: true, faces: [{ to: 250, plates: [pl('noEntry', 2.75)] }], src: 'x+0550_z+0256 h327, 2026' }, // дорожка в парк напротив Броневого
  { p: FP(91.8, -4.9), own: true, faces: [{ to: 147, plates: [pl('stop', 3.6), pl('crossLeft', 2.65)] }, { to: 327, plates: [pl('main', 3.6)] }, { to: 230, plates: [pl('crossLeft', 2.65)] }], src: 'x+0625_z+0189 h222_plus3, x+0550_z+0256 h147, x+0567_z+0281 h327, 2026' },
  { p: [555.89, 244.1], own: true, faces: [{ to: 57, plates: [pl('stop', 3.9), pl('crossLeft', 3)] }, { to: 230, plates: [pl('give', 3.75), pl('cross', 2.8)] }], src: 'x+0550_z+0256 h057, x+0625_z+0189 h222_plus3, 2026' },
  // Броневой: на фонаре у ворот двора запрет остановки в сторону Фрунзе и его конец в сторону реки, за воротами «10»
  { p: [611.43, 209.69], own: true, faces: [{ to: 50, plates: [pl('stop', 3.9), pl('down', 3.2)] }, { to: 230, plates: [pl('stop', 4.65)] }], src: 'x+0625_z+0189 h222_plus3, x+0602_z+0208 h050, 2026' },
  { p: [602, 231.9], own: true, faces: [{ to: 205, plates: [pl('v10', 2.1)] }], src: 'x+0625_z+0189 h222_plus3, 2026' },
  // Первомайская и её перекрёсток с Фрунзе: 57 и 50 — к северо-востоку, 238 и 230 — к улице Пулихова. Столбы — пересечением взглядов, 0,3 м
  { p: [643.08, 429.48], faces: [{ to: 57, plates: [pl('lanesLS', 5.2), pl('cross', 3.1, -0.55)] }, { to: 238, plates: [pl('crossLeft', 3.1, 0.55)] }], src: 'x+0634_z+0433 h074_t10_plus1, x+0611_z+0451 h057_t3_plus2, 2026' },
  { p: [657.13, 395.19], faces: [{ to: 238, plates: [pl('ahead', 4.75), pl('cross', 3.15, -0.55)] }, { to: 57, plates: [pl('crossLeft', 2.95, 0.55)] }], src: 'x+0681_z+0386 h262_t3_plus2, x+0646_z+0408 h028_t3_plus1, 2026' },
  { p: [635.71, 407.5], faces: [{ to: 238, plates: [pl('cross', 3.2, -0.5)] }, { to: 57, plates: [pl('crossLeft', 3.2, 0.5)] }], src: 'x+0646_z+0408 h260_t3_plus1, x+0611_z+0451 h057_t3_plus2, 2026' },
  { p: [648.68, 398.88], faces: [{ to: 327, plates: [pl('cross', 3.05, -0.5)] }, { to: 147, plates: [pl('crossLeft', 3.05, 0.5)] }], src: 'x+0653_z+0420 h014_t5_plus1, x+0634_z+0384 h150_t3_plus2, 2026' },
  { p: [662.21, 416.95], faces: [{ to: 57, plates: [pl('cross', 3.1, -0.5)] }, { to: 238, plates: [pl('crossLeft', 3.1, 0.5)] }], src: 'x+0681_z+0386 h233_t8_plus1, x+0634_z+0433 h074_t10_plus1, 2026' },
  { p: [654.79, 421.56], faces: [{ to: 147, plates: [pl('tee', 2.65)] }], src: 'x+0634_z+0384 h150_t3_plus2, x+0681_z+0386 h233_t8_plus1, 2026' },
  { p: [620.54, 438.98], wire: true, faces: [{ to: 53, plates: [pl('noTruck15', 5), pl('toLeft', 4.45)] }], src: 'x+0611_z+0451 h057_t3_plus2, 2026' },
  { p: [676.79, 386.56], wire: true, faces: [{ to: 238, plates: [pl('noTruck15', 4.8), pl('toRight', 4.25)] }], src: 'x+0681_z+0386 h233_t8_plus1, 2026' },
  { p: [682.12, 403.76], own: true, faces: [{ to: 57, plates: [pl('park', 4.1), pl('walkRight', 3.5), pl('workHours', 3.1), pl('parkSK', 2.6)] }], src: 'x+0653_z+0420 h062_t3_plus3, 2026' },
  { p: [614.75, 423.5], own: true, faces: [{ to: 232, plates: [pl('park', 3.3), pl('parkStep', 2.7)] }], src: 'x+0646_z+0408 h240_t3_plus3, 2026' },
  { p: [550.14, 503.74], own: true, faces: [{ to: 50, plates: [pl('park', 3.2), pl('walkRight', 2.65)] }], src: 'x+0546_z+0505 h085_t5_plus1, 2026' },
  { p: [537.76, 509.75], wire: true, faces: [{ to: 50, plates: [pl('deadEndRight', 6.2)] }], src: 'x+0528_z+0521 h050_t10_plus1, x+0505_z+0539 h054_t3_plus3, 2026' },
  { p: [428.01, 604.7], own: true, faces: [{ to: 50, plates: [pl('stop', 2.9)] }], src: 'x+0410_z+0618 h056_plus3, 2026' },
  { p: [442.5, 598], own: true, faces: [{ to: 140, plates: [pl('closed', 2.4)] }], src: 'x+0442_z+0574 h180_plus1, x+0433_z+0599 h090_t-35, 2026' }, // проезд к арке; настоящее место (441.2, 599.6), у конца бетонной стенки: перенести, когда въезд карты и торец дома 20 встанут на место
  { p: [404.09, 594.08], own: true, faces: [{ to: 230, plates: [pl('stop', 4.3)] }], src: 'x+0417_z+0593 h231_t6_plus2, h247_t5_plus1, 2026' }, // под ним белые указатели улиц: Первомайская, Пулихова
  { p: [401.22, 601.14], wire: true, faces: [{ to: 230, plates: [pl('lanesLS', 6.6)] }], src: 'x+0417_z+0593 h231_t6_plus2, 2026' },
  { p: [426.7, 588.14], own: true, faces: [{ to: 230, plates: [pl('keepRight', 2.25), pl('stripes', 1.35)] }], src: 'x+0442_z+0574 h220_plus2, 2026' },
  { p: [409.19, 601.37], own: true, faces: [{ to: 230, plates: [pl('tramStop', 3.7)] }], src: 'x+0417_z+0593 h231_t6_plus2, 2026' },
  { p: FP(88.1, -9.3), own: true, faces: [{ to: 57, plates: [pl('stop', 3.55)] }], src: 'x+0550_z+0256 h057, 2026' }, // на фонаре
  { p: FP(108.8, 6.1), own: true, faces: [{ to: 147, plates: [pl('park', 4.4), pl('walkRight', 3.75), pl('workHours', 3.25), pl('parkSK', 2.6)] }], src: 'x+0550_z+0256 h163_plus2, 2026' },
  { p: FP(209.2, 8.5), own: true, faces: [{ to: 147, plates: [pl('bike', 4)] }], src: 'x+0599_z+0330 h163_plus3, 2026' }, // на фонаре за стоянкой
  { p: FP(235.2, 6.5), own: true, faces: [{ to: 327, plates: [pl('park', 4.75), pl('walkLeft', 4.05), pl('workHours', 3.5), pl('parkSK', 2.85)] }], src: 'x+0646_z+0408 h314_plus2, 2026' },
  { p: FP(242.5, -4.7), own: true, faces: [{ to: 327, plates: [pl('bump', 4.25), pl('v40', 3.4), pl('stop', 2.65)] }], src: 'x+0646_z+0408 h327, 2026' },
  { p: FP(254.4, 5.3), own: true, faces: [{ to: 147, plates: [pl('give', 5.8), pl('lanesLR', 4.9), pl('cross', 3.9, -0.6)] }, { to: 327, plates: [pl('crossLeft', 3.9, 0.6)] }], src: 'x+0634_z+0384 h168_plus2, x+0646_z+0408 h314_plus2, 2026' },
  // Коммунистическая за Красной, в обе стороны: 311 — к улице Куйбышева, 131 — к реке. Под «Въезд запрещён» у ворот синяя табличка, надпись не прочитана
  { p: KN(3.1, -0.7), own: true, faces: [{ to: 131, plates: [pl('main', 4.75), pl('straight', 3.75), pl('cross', 2.9)] }, { to: 311, plates: [pl('stop', 4.65), pl('crossLeft', 2.9)] }], src: 'x-0029_z-0499 h133, x-0005_z-0479 h312_plus2, 2026' },
  { p: KN(-4, 12.8), own: true, faces: [{ to: 311, plates: [pl('v40', 4), pl('cross', 3.1)] }, { to: 131, plates: [pl('crossLeft', 3.1)] }], src: 'x-0005_z-0479 h326_plus2, x-0029_z-0499 h133, 2026' },
  { p: KN(3.1, 11.7), faces: [{ to: 311, plates: [pl('bump', 4.8), pl('stop', 4)] }], src: 'x-0005_z-0479 h326_plus2, 2026' },
  { p: KN(13, 11), own: true, faces: [{ to: 311, plates: [pl('lanesBoth', 3.4)] }], src: 'x-0005_z-0479 h312_plus2, h326_plus2, 2026' },
  { p: KN(37.7, 10.4), faces: [{ to: 311, plates: [pl('stop', 5.1), pl('arrows', 4.35)] }], src: 'x-0029_z-0499 h331_plus2, 2026' },
  { p: KN(47.5, 10.3), own: true, faces: [{ to: 311, plates: [pl('crossYellow', 3.2)] }, { to: 131, plates: [pl('crossYellowLeft', 3.2)] }], src: 'x-0029_z-0499 h331_plus2, x-0075_z-0538 h131, 2026' },
  { p: KN(53, -1.4), own: true, faces: [{ to: 131, plates: [pl('crossYellow', 3.2)] }, { to: 311, plates: [pl('crossYellowLeft', 3.2)] }], src: 'x-0054_z-0520 h313, x-0075_z-0538 h131, 2026' },
  { p: KN(65, -3.7), own: true, faces: [{ to: 215, plates: [pl('noEntry', 3.3)] }], src: 'x-0075_z-0538 h157_plus2, 2026' },
  { p: KN(108, 9.5), faces: [{ to: 311, plates: [pl('stop', 4.4), pl('arrows', 3.65)] }], src: 'x-0075_z-0538 h325_plus3, 2026' },
  { p: KN(147.8, -3.3), own: true, faces: [{ to: 131, plates: [pl('bump', 5), pl('v40', 4.1)] }], src: 'x-0145_z-0599 h131, x-0120_z-0577 h311, 2026' },
  { p: KN(182.7, 9.1), faces: [{ to: 311, plates: [pl('give', 4.3), { ...pl('lanesTwo', 3.5), lanes: [0, 1] }] }], src: 'x-0145_z-0599 h337_plus2, 2026' }, // под ними два белых указателя улиц: Коммунистическая и Куйбышева
  { p: KN(182.8, -2.9), own: true, faces: [{ to: 131, plates: [pl('stop', 3.3)] }], src: 'x-0165_z-0617 h131, 2026' },
  // Красная: выезд на Коммунистическую, въезд закрыт; щитки на полосатых тумбах у концов выдвинутого тротуара; сужение
  { p: KA(18.8, -4.3), own: true, faces: [{ to: 221, plates: [pl('give', 3.9), pl('oneWayEnd', 3.1), pl('cross', 2.35)] }], src: 'x+0023_z-0512 h222_plus2, 2026' },
  { p: KA(12.9, 4.3), own: true, faces: [{ to: 41, plates: [pl('noEntry', 3.2), pl('cross', 2.35)] }, { to: 221, plates: [pl('crossLeft', 2.35)] }], src: 'x-0005_z-0479 h042, x+0023_z-0512 h222_plus2, 2026' },
  { p: KA(29, -4.2), own: true, faces: [{ to: 221, plates: [pl('keepLeft', 1.95), pl('stripes', 0.9)] }], src: 'x+0023_z-0512 h222_plus2, 2026' },
  { p: KA(23, 3.6), own: true, faces: [{ to: 221, plates: [pl('keepRight', 1.95), pl('stripes', 0.9)] }], src: 'x+0023_z-0512 h222_plus2, 2026' },
  { p: KA(97, -5.9), faces: [{ to: 221, plates: [pl('narrowBoth', 5.3)] }], src: 'x+0063_z-0557 h235_plus1, 2026' },
  // У западного конца моста: начало и конец пешеходно-велосипедной дорожки
  { p: [112.3, -40.6], own: true, faces: [{ to: OUT, plates: [pl('footRev', 2.6)] }, { to: IN, plates: [pl('footEndRev', 2.6)] }] }, // красную черту на обороте с места не разобрать
  { p: [129.2, -16.9], own: true, faces: [{ to: IN, plates: [pl('footEnd', 2.6)] }, { to: OUT, plates: [pl('foot', 2.6)] }] },
  // Регулируемый переход между мостом и площадью
  { p: [278.1, -146.9], faces: [{ to: IN, plates: [pl('cross', 3.7, -0.5)] }, { to: OUT, plates: [pl('crossLeft', 3.7, 0.5)] }] },
  { p: [268, -172.9], faces: [{ to: OUT, plates: [pl('cross', 3.4, -0.5)] }, { to: IN, plates: [pl('crossLeft', 3.4, 0.5)] }] },
  // Остановки «Площадь Победы»
  { p: [304.2, -169.7], faces: [{ to: IN, plates: [pl('bus', 4.4)] }] },
  { p: [317.1, -215.5], faces: [{ to: OUT, plates: [pl('bus', 4.4)] }] },
  { p: [406, -219.2], faces: [{ to: 85, plates: [pl('stop', 5.2), pl('arrows', 4.5), pl('bus', 3.7)] }] },
  // Въезд на площадь с проспекта от моста и съезд к мосту
  { p: [354.6, -212.4], faces: [{ to: 58, plates: [pl('give', 6.4, 1.85), pl('ring', 6.5, 0.95), pl('round', 3.5)] }] },
  { p: [336, -232.1], faces: [{ to: OUT, plates: [pl('moto', 5.2), pl('hours', 4.65), pl('stop', 4.1), pl('busLane', 3.4), pl('photo', 2.8)] }] },
  // Въезд с улицы Захарова: «Уступите дорогу» на жёлтом щите; встречная сторона закрыта «кирпичом», въезд левее
  { p: [477.3, -255.5], faces: [{ to: 325, plates: [pl('giveYellow', 6.4, 1.85), pl('ring', 6.4, 0.95), pl('round', 5.55), pl('lanes', 4.75), pl('noEntry', 3.4), pl('left70', 2.85)] }] },
  // Восточная дуга кольца: указатели поворота
  { p: [482.1, -283.9], faces: [{ to: 40, plates: [pl('bus', 5), pl('stop', 4.15), pl('arrows', 3.4), pl('left', 2.6)] }] },
  { p: [483.6, -301.4], faces: [{ to: 38, plates: [pl('left', 3)] }] },
  { p: [482, -311.8], own: true, faces: [{ to: 30, plates: [pl('left', 3)] }] },
  // Съезд на проспект в сторону Якуба Коласа и въезд с него
  { p: [486.6, -341.3], faces: [{ to: 30, plates: [pl('stop', 5.1), pl('busLane', 4.3)] }] },
  { p: [485.5, -339], own: true, faces: [{ to: 30, plates: [pl('footRev', 3.4)] }, { to: 164, plates: [pl('footEndRev', 3.4)] }] },
  { p: [445.3, -348.5], own: true, faces: [{ to: 285, plates: [pl('footEnd', 3)] }] }, // точность около 3 м
  // Северная дуга и юго-восточный спуск в переход
  { p: [423.8, -347.7], faces: [{ to: 255, plates: [pl('stop', 3.9), pl('arrows', 3.2)] }] },
  { p: [447.2, -247.6], faces: [{ to: 72, plates: [pl('under', 3.8, 0.5)] }] },
  { p: [479.4, -374.5], faces: [{ to: OUT, plates: [pl('give', 3.4), pl('m30', 2.75)] }] },
  { p: [468.6, -362.1], faces: [{ to: OUT, plates: [pl('give', 6.5, 1.85), pl('ring', 6.5, 0.95), pl('round', 4)] }] },
  // Улица Киселёва: съезд с площади, въезд на площадь, подземный переход
  { p: [388.8, -363.6], faces: [{ to: 318, plates: [pl('bump', 6.9, 2.9), pl('noLeft', 6.9, 1.9), pl('v40', 6.9, 0.95)] }] },
  { p: [383.6, -346.7], faces: [{ to: 141, plates: [pl('give', 6.3, 1.85), pl('ring', 6.3, 0.95), pl('round', 5.2)] }] },
  { p: [401.2, -349.2], faces: [{ to: 325, plates: [pl('under', 3.7, -0.5)] }, { to: 145, plates: [pl('under', 3.7, 0.5)] }] },
  { p: [388.6, -322.7], faces: [{ to: 235, plates: [pl('stop', 4.6)] }, { to: 325, plates: [pl('under', 3.7, 0.5)] }, { to: 145, plates: [pl('under', 3.7, -0.5)] }] },
  // Проезд у дома 35: выезд на Киселёву, въезд закрыт
  { p: [368.2, -343.1], own: true, faces: [{ to: IN, plates: [pl('give', 4.1), pl('cross', 3.3)] }, { to: OUT, plates: [pl('crossLeft', 2.5)] }] },
  { p: [369.8, -358.1], own: true, faces: [{ to: OUT, plates: [pl('noEntry', 2.95), pl('cross', 2.2)] }] },
  // Переход через Киселёву, знаки на жёлтых щитах; щиток к площади с места не виден, поставлен как парный
  { p: [369, -388.6], own: true, faces: [{ to: 320, plates: [pl('narrow', 5.6), pl('crossYellow', 4.6)] }] },
  { p: [357.2, -378.9], own: true, faces: [{ to: 320, plates: [pl('crossYellowLeft', 4.7, 0.5)] }, { to: 140, plates: [pl('crossYellow', 4.7, 0.5)] }] },
  // Западная дуга: запрет для мотоциклов за 80 м и указатели поворота
  { p: [371.7, -307.1], faces: [{ to: 200, plates: [pl('moto', 5.4), pl('m80', 4.85), pl('hours', 4.4)] }] },
  { p: [354.9, -290.2], faces: [{ to: 205, plates: [pl('left', 3.8)] }] },
  { p: [345, -265.8], own: true, faces: [{ to: 205, plates: [pl('left', 3)] }] },
  // Перекрёсток проспекта с Янки Купалы у цирка (панорамы 2026 года, пять точек съёмки): 142 и 322 — по Янки Купалы к Карла Маркса и к Интернациональной.
  // Столбы — пересечением взглядов с 2–8 направлений, сверены с основаниями и тенями на снимке Esri; место до 1 м, высоты до 0,4 м
  { p: [-128.8, 166.8], faces: [{ to: OUT, plates: [pl('main', 6), pl('ahead', 5.15), pl('cross', 3.65, -0.85)] }, { to: IN, plates: [pl('crossLeft', 3.65, 0.85)] }], src: 'x-0110_z+0163 h244_t9_plus3, x-0136_z+0186 h022_t8_plus2, 2026' },
  { p: [-144.3, 215.9], faces: [{ to: IN, plates: [pl('main', 5.3), pl('lanesL_S', 4.45, 0.5), pl('lanesS_SR', 4.45, -0.5), pl('cross', 3.6, -0.8)] }, { to: OUT, plates: [pl('crossLeft', 3.6, 0.8)] }], src: 'x-0166_z+0227 h064_t9_plus3, x-0136_z+0186 h205_t6_plus2, 2026' }, // на втором щитке у правой полосы ещё значок автобусной полосы
  { p: [-114.4, 201.9], faces: [{ to: 322, plates: [pl('give', 6.1, 2.2), pl('lanesSSR', 5.85), pl('cross', 3.45, -0.65)] }, { to: 142, plates: [pl('crossLeft', 3.45, 0.65)] }], src: 'x-0110_z+0225 h338_t8_plus3, x-0136_z+0186 h134_t6_plus2, 2026' },
  { p: [-111.3, 206.3], faces: [{ to: 322, plates: [pl('noTruck15', 4.1), pl('across', 3.5)] }], src: 'x-0110_z+0225 h338_t8_plus3, 2026' },
  { p: [-157.9, 178.2], faces: [{ to: 142, plates: [pl('give', 6.7, 1.6), pl('noTruck15', 6.1), pl('across', 5.6), pl('moto', 5.05), pl('across', 4.5), pl('hours', 4.15), pl('cross', 2.5, -0.8)] }, { to: 322, plates: [pl('crossLeft', 2.5, 0.8)] }], src: 'x-0171_z+0161 h147_t10_plus3, x-0136_z+0186 h298_t8_plus2, 2026' },
  { p: [-154.3, 175.6], wire: true, faces: [{ to: 142, plates: [pl('lanesLSR', 6.4)] }], src: 'x-0171_z+0161 h134_t12_plus3, 2026' }, // на время ремонта летом 2026 года на щитке «прямо, прямо и направо, направо» и такие же жёлтые стрелки на асфальте; здесь — по постоянной белой разметке
  { p: [-151.3, 173.5], wire: true, faces: [{ to: 142, plates: [pl('give', 6.3)] }], src: 'x-0171_z+0161 h134_t12_plus3, 2026' },
  { p: [-145.2, 169.2], wire: true, faces: [{ to: 322, plates: [pl('lanes3and2', 6.1)] }], src: 'x-0136_z+0186 h312_t14_plus3, 2026' },
  { p: [-141.1, 166.4], faces: [{ to: 322, plates: [pl('stop', 5.2)] }], src: 'x-0136_z+0186 h338_t6_plus2, 2026' },
  { p: [-137.7, 169.8], own: true, faces: [{ to: 322, plates: [pl('cross', 2.6)] }, { to: 142, plates: [pl('crossLeft', 2.6)] }], src: 'x-0136_z+0186 h338_t6_plus2, x-0171_z+0161 h142, 2026' },
  { p: [-111.2, 187.2], faces: [{ to: IN, plates: [pl('stop', 5.9), pl('bus', 4.95), pl('busLane', 4), pl('photo', 3.3)] }], src: 'x-0136_z+0186 h118_t8_plus2, x-0110_z+0225 h350, 2026' },
  { p: [-117.8, 196.3], own: true, faces: [{ to: IN, plates: [pl('cross', 2.9)] }, { to: OUT, plates: [pl('crossLeft', 2.9)] }], src: 'x-0123_z+0205 h060_t-15, x-0110_z+0163 h200, 2026' },
  { p: [-136.5, 212.4], own: true, faces: [{ to: 142, plates: [pl('cross', 2.9)] }, { to: 322, plates: [pl('crossLeft', 2.9)] }], src: 'x-0136_z+0186 h205_t6_plus2, x-0110_z+0225 h290, 2026' },
  { p: [-155.6, 190.4], own: true, faces: [{ to: OUT, plates: [pl('cross', 2.9)] }, { to: IN, plates: [pl('crossLeft', 2.9)] }], src: 'x-0136_z+0186 h253_t6_plus2, x-0166_z+0227 h040, 2026' },
  { p: [-161.4, 196], faces: [{ to: OUT, plates: [pl('stop', 5.3), pl('busLane', 4.5)] }], src: 'x-0136_z+0186 h246_t8_plus3, 2026' },
  // Проспект от перекрёстка к цирку, сторона парка: остановка, велодорожка, указатели. Со стороны домов до цирка и в сторону Октябрьской на 100 м знаков у дороги нет (панорамы 2026 года). Высоты — до 0,3 м
  { p: CIRK_PARK[3], faces: [{ to: OUT, plates: [pl('bus', 3.4)] }], src: 'x-0050_z+0113 h255_t3_plus3, 2026' },
  { p: CK(-10.5, 16.2), own: true, faces: [{ to: OUT, plates: [pl('footEnd', 2.45)] }, { to: IN, plates: [pl('foot', 2.45)] }], src: 'x-0050_z+0113 h255_t3_plus3, 2026; место — по концу белой линии дорожки на Esri' },
  { p: CIRK_PARK[4], faces: [{ to: OUT, plates: [pl('niezalAhead', 5.05), pl('yaKupalySides', 4.78)] }], src: 'x-0086_z+0143 h256_t10_plus3, 2026' },
  { p: [70.6, 32.4], faces: [{ to: IN, plates: [pl('photo', 3.2)] }], src: 'x+0035_z+0055 h063_t5_plus3, 2026' },
  // Проспект от площади до Козлова (40 — от площади, 220 — к площади) и за Энгельса к Ленина: полоса для автобусов, велодорожка, подземный переход к метро (панорамы 2026 года; высоты до 0,3 м)
  { p: PK_LEFT[4], faces: [{ to: 220, plates: [pl('stop', 3.5), pl('busLane', 2.75)] }], src: 'x+0609_z-0522 h223_t3_plus3, 2026' },
  { p: PK_LEFT[1], faces: [{ to: 40, plates: [pl('footEndRev', 3.45)] }, { to: 220, plates: [pl('footRev', 3.45)] }], src: 'x+0518_z-0408 h330_t5_plus1, x+0548_z-0445 h244_t4_plus2, 2026' },
  { p: PK_RIGHT[2], faces: [{ to: 40, plates: [pl('footEnd', 3.4)] }, { to: 220, plates: [pl('foot', 3.4)] }], src: 'x+0530_z-0403 h062_t5_plus2, x+0548_z-0445 h190_t4_plus2, 2026' },
  { p: PK(105, -17), own: true, faces: [{ to: 220, plates: [pl('under', 2.8)] }], src: 'x+0548_z-0445 h244_t4_plus2, 2026; место до 2 м' }, { p: PK(142, -16), own: true, faces: [{ to: 220, plates: [pl('under', 2.8)] }], src: 'x+0580_z-0483 h236_t2_plus3, 2026; место до 2 м' },
  { p: PK(111, 17.5), own: true, faces: [{ to: 40, plates: [pl('under', 2.9)] }], src: 'x+0530_z-0403 h048_t2_plus3, 2026; место до 2 м' }, { p: PK(145, 18), own: true, faces: [{ to: 40, plates: [pl('under', 2.9)] }], src: 'x+0559_z-0438 h062_t4_plus2, 2026; место до 2 м' },
  { p: LE_LAMPS[2], faces: [{ to: OUT, plates: [pl('stop', 4.25), pl('arrows', 3.6), pl('busLane', 2.95)] }], src: 'x-0513_z+0507 h238_t4_plus3, 2026' },
  // Перекрёсток проспекта с улицей Энгельса (панорамы 2026 года): 139 и 319 — по Энгельса от площади и к площади. Столбы — по направлениям с 2–9 точек съёмки, невязка до 0,1 м; место до 0,7 м, высоты до 0,3 м
  { p: [-488, 474.5], faces: [{ to: OUT, plates: [pl('main', 5.7), pl('ahead', 4.8)] }, { to: IN, plates: [pl('ahead', 5.7)] }], src: 'x-0475_z+0475 h252_t4_plus2, x-0507_z+0517 h010_t2_plus3, 2026' },
  { p: [-498.9, 477.5], faces: [{ to: 319, plates: [pl('stop', 5.5), pl('lanesBoth', 4.75), pl('cross', 3.25, -0.5)] }, { to: 139, plates: [pl('crossLeft', 3.25, 0.5)] }, { to: IN, plates: [pl('noPed', 4.1)] }], src: 'x-0507_z+0517 h010_t2_plus3, x-0466_z+0483 h278_t2_plus2, x-0523_z+0453 h141_t3_plus1, 2026' },
  { p: [-515.2, 479.7], faces: [{ to: 139, plates: [pl('give', 6.8), pl('moto', 6.05), pl('across', 5.5), pl('hours', 5.15), pl('lanesL_LSR', 4.6), pl('cross', 3.8, -0.6)] }, { to: 319, plates: [pl('crossLeft', 3.8, 0.6)] }], src: 'x-0523_z+0453 h160_t3_plus2, 2026' },
  { p: [-472.2, 509.7], faces: [{ to: 319, plates: [pl('give', 5.95), pl('lanesLS_R', 5.05), pl('cross', 3.8, -0.6)] }, { to: 139, plates: [pl('crossLeft', 3.8, 0.6)] }, { to: OUT, plates: [pl('foot', 2.3)] }, { to: IN, plates: [pl('footEnd', 2.3)] }], src: 'x-0465_z+0539 h345_t3_plus2, x-0507_z+0517 h072_t2_plus3, x-0466_z+0483 h189_plus3, 2026' },
  { p: [-498.7, 518.1], faces: [{ to: IN, plates: [pl('main', 5), pl('ahead', 4.1)] }], src: 'x-0507_z+0517 h100_t6_plus1, 2026' },
  { p: [-490.9, 514.8], own: true, faces: [{ to: 139, plates: [pl('footRev', 4.3), pl('cross', 3.3, -0.5)] }, { to: 319, plates: [pl('crossLeft', 3.3, 0.5)] }], src: 'x-0498_z+0509 h139_t4_plus3, x-0507_z+0517 h072_t2_plus3, 2026' },
  { p: [-482.4, 519.4], faces: [{ to: 139, plates: [pl('stop', 4.05)] }], src: 'x-0498_z+0509 h139_t4_plus3, 2026' },
  { p: [-458.3, 484.4], own: true, faces: [{ to: IN, turn: null, plates: [pl('stop', 5.05), pl('straight', 4.2), pl('busLane', 3.4)] }], src: 'x-0485_z+0498 h064_t3_plus2, 2026' },
  { p: [-465, 518.2], own: true, faces: [{ to: 319, plates: [pl('moto', 4.1), pl('across', 3.5), pl('hours', 3.1)] }], src: 'x-0465_z+0539 h345_t3_plus2, 2026' },
  // Улица Энгельса вдоль Октябрьской площади (панорамы 2026 года): камеры привязаны по осевой, линии полос и камню у стоянки; место до 1 м вдоль улицы, высоты до 0,3 м
  { p: [-532.2, 438.6], own: true, faces: [{ to: 50, plates: [pl('noEntry', 2.55)] }], src: 'x-0534_z+0440 h065, x-0523_z+0453 h005_t-5, 2026' }, // въезд на площадь
  { p: [-541.1, 429], own: true, bay: true, faces: [{ to: 320, plates: [pl('lanesBoth', 4.5), pl('park', 3.65), pl('walkRight', 3), pl('photo', 2.6)] }], src: 'x-0523_z+0453 h325_t3_plus2, h333_t4_plus3, x-0555_z+0413 h150_plus1, 2026' },
  { p: ENGELSA[0], faces: [{ to: 140, plates: [pl('photo', 3.95)] }], src: 'x-0555_z+0413 h150_plus1, x-0575_z+0390 h141_t2_plus2, 2026' }, // выше — указатели с названиями улиц
  { p: [-580.5, 378.5], own: true, bay: true, faces: [{ to: 320, plates: [pl('park', 3.5), pl('walkRight', 2.9), pl('oblgov', 2.4)] }, { to: 140, plates: [pl('park', 3.5), pl('walkLeft', 2.9)] }], src: 'x-0575_z+0390 h320_t-12, h336_t2_plus2, x-0604_z+0353 h125_t3_plus2, 2026' },
  { p: [-597.4, 359.1], own: true, bay: true, faces: [{ to: 320, plates: [pl('park', 3.8), pl('walkRight', 3.2), pl('photo', 2.75)] }, { to: 140, plates: [pl('park', 3.8), pl('walkLeft', 3.2), pl('oblgov', 2.75)] }], src: 'x-0604_z+0353 h140_t-12, h125_t3_plus2, x-0575_z+0390 h336_t2_plus2, 2026' },
  { p: [-629.6, 310.2], own: true, faces: [{ to: 50, plates: [pl('stop', 3.7), pl('right7', 3.1), pl('exceptDisabled', 2.7)] }], src: 'x-0634_z+0316 h044_t3_plus2, x-0643_z+0305 h140_t2_plus1, 2026' },
  { p: ENGELSA[4], faces: [{ to: 140, plates: [pl('stop', 4), pl('photo', 3.35)] }], src: 'x-0652_z+0293 h140_t2_plus2, 2026' },
  { p: [-642.7, 303.5], own: true, faces: [{ to: 140, plates: [pl('park', 4), pl('walkLeft', 3.35), pl('electro', 2.75)] }], src: 'x-0652_z+0293 h140_t2_plus2, x-0634_z+0316 h322_t2_plus2, 2026' },
  // Перекрёсток с улицей Ленина (панорамы 2026 года, пять точек; наземных переходов нет — под ним метро): место до 0,7 м, высоты до 0,5 м
  { p: [-617.3, 581.4], faces: [{ to: OUT, plates: [pl('main', 6), pl('ahead', 5.05)] }], src: 'x-0597_z+0579 h262_t3_plus2, 2026' },
  { p: [-643.3, 590.3], faces: [{ to: 139, plates: [pl('halt', 7.6, 2.4), pl('moto', 7.5, 1.2), pl('hours', 6.85, 1.2), pl('lanesL_LS_SR', 5.5)] }], src: 'x-0640_z+0571 h188_t8_plus2, 2026' },
  { p: [-644.9, 604.7], faces: [{ to: OUT, plates: [pl('stop', 5.1), pl('busLane', 4.3), pl('bus', 3.4)] }], src: 'x-0621_z+0598 h268_t5_plus2, 2026' },
  { p: [-599.7, 603.2], faces: [{ to: IN, plates: [pl('stop', 4), pl('busLane', 3.2)] }], src: 'x-0621_z+0598 h139_t2_plus1, 2026' },
  { p: [-664.7, 564.8], faces: [{ to: 319, plates: [pl('lanes3down', 9, 1.6), pl('lanes2up', 9.1, -3.3)] }], src: 'x-0621_z+0598 h303_t7_plus2, 2026' },
  { p: [-629.9, 572.5], own: true, faces: [{ to: 319, plates: [pl('stop', 3.2)] }], src: 'x-0621_z+0598 h319_t2_plus1, 2026' },
  // Проспект вдоль Октябрьской площади: фонари (PLAZA) стоят парами напротив друг друга
  { p: PLAZA[0], faces: [{ to: OUT, plates: [pl('noRight', 5.65), pl('zone200', 5.1), pl('exceptRdkp', 4.7), pl('bus', 4.05)] }], src: 'x-0334_z+0355 h229_t3_plus1, 2026' },
  { p: PLAZA[1], faces: [{ to: OUT, plates: [pl('stop', 3.6), pl('arrows', 2.9)] }], src: 'x-0310_z+0335 h229_t3_plus1, h238_t3_plus2, 2026' },
  { p: PLAZA[4], gate: null, faces: [{ to: OUT, plates: [pl('closed', 5.45, 0.8), pl('closed', 3.55), pl('toRight', 3)] }, { to: IN, plates: [pl('closed', 5.45, -0.8)] }], src: 'x-0240_z+0275 h262_t6_plus1, x-0262_z+0309 h049_t3_plus1, 2026' }, // въезд во двор дома 27
  { p: [-369.7, 375.4], own: true, faces: [{ to: OUT, plates: [pl('bus', 2.2)] }], src: 'x-0357_z+0375 h229_t3_plus1, 2026' },
  { p: PLAZA[8], faces: [{ to: IN, plates: [pl('bus', 3.4)] }], src: 'x-0358_z+0392 h062_t3_plus2, 2026' },
  { p: PLAZA[9], faces: [{ to: IN, plates: [pl('sight', 2.4)] }], src: 'x-0334_z+0372 h049_t3_plus1, x-0357_z+0375 h049_t3_plus2, 2026' },
  { p: PLAZA[12], faces: [{ to: IN, plates: [pl('lanesL_S', 3.9, 0.5), pl('lanesS_SR', 3.9, -0.5)] }], src: 'x-0262_z+0309 h056_t4_plus3, 2026' },
  // Янки Купалы — Карла Маркса (замер references/zamery/kupaly-marksa.md, таблица опор: места до 1 м, высоты до 0,4 м). Въезд на Карла Маркса закрыт знаком 3.2 со всех сторон
  // Янки Купалы у домов 15 и 17: столб за вторым карманом стоянки; «въезд запрещён» на стене справа от арки
  { p: [-51.6, 313.8], own: true, faces: [{ to: 142, plates: [pl('stop', 3)] }], src: 'x-0051_z+0298 h200_t-20, 2026' },
  { p: [-73.7, 293.8], own: true, faces: [{ to: 231, plates: [pl('closed', 4.3)] }], src: 'x-0051_z+0298 h262_t-8_plus2, 2026; место до 1 м' },
  { p: [-24.5, 311.9], faces: [{ to: 322, plates: [pl('lanes2and3', 6.4, 2), pl('v50', 5.4), pl('stop', 4.6), pl('shared', 3.9)] }], src: 'x-0023_z+0337 h020_t4_plus1, 2026' },
  { p: [-12.9, 315.3], faces: [{ to: 52, plates: [pl('crossLeft', 3.2, 0.55)] }, { to: 232, plates: [pl('give', 4.55)] }], src: 'x-0023_z+0337 h020_t4_plus1, 2026' },
  { p: [-9.1, 328.3], faces: [{ to: 52, plates: [pl('stop', 4.5), pl('cross', 3.5, -0.55)] }], src: 'x-0023_z+0337 h085_t4_plus1, 2026' },
  { p: [-9.7, 352.2], faces: [{ to: 322, plates: [pl('main', 5.9, 1.2), pl('closed', 5.3), pl('toLeft', 4.7), pl('cross', 3.9, -0.55)] }, { to: 142, plates: [pl('crossLeft', 3.9, 0.55)] }], src: 'x-0001_z+0401 h322_t4_plus1, x-0023_z+0337 h185_t4_plus1, 2026' },
  { p: [-23.7, 363.8], faces: [{ to: 142, plates: [pl('v50', 4.5)] }], src: 'x-0023_z+0337 h185_t4_plus1, 2026' },
  { p: [-30.7, 353.4], faces: [{ to: 142, plates: [pl('stop', 5), pl('cross', 4.1, -0.55)] }, { to: 322, plates: [pl('crossLeft', 4.1, 0.55)] }], src: 'x-0023_z+0337 h185_t4_plus1, 2026' },
  { p: [-36.8, 351.9], faces: [{ to: 232, plates: [pl('stop', 5.2), pl('crossLeft', 4.3, 0.55)] }, { to: 52, plates: [pl('halt', 5.2), pl('cross', 4.3, -0.55)] }], src: 'x-0023_z+0337 h215_t4_plus1, 2026' },
  { p: [-39.3, 337.3], faces: [{ to: 232, plates: [pl('closed', 5.9), pl('stop', 5.1), pl('cross', 4.15, -0.55)] }, { to: 52, plates: [pl('crossLeft', 4.1, 0.55)] }], src: 'x-0023_z+0337 h262_t5_plus1, 2026' },
  { p: [-39.3, 329.8], faces: [{ to: 142, plates: [pl('main', 6.8, 1.2), pl('closed', 6.3), pl('toRight', 5.7)] }], src: 'x-0041_z+0311 h142, 2026' },
  // Янки Купалы — Кирова (второй раздел того же замера, до 0,5 м). На фонаре у арки, у дома 9 и за углом; K — порядок замера
  { p: KUPALY_HOUSES[1], faces: [{ to: 150, plates: [pl('noTruck15', 4.9), pl('toRight', 4.2)] }], src: 'x+0032_z+0454 h142, 2026' },
  { p: KUPALY_HOUSES[2], faces: [{ to: 150, plates: [pl('main', 5.1), pl('ahead', 4.2), pl('kupalyAhead', 3.65), pl('kiravaRight', 3.3)] }], src: 'x+0048_z+0480 h160_t8_plus2, 2026' },
  { p: [53.7, 495.5], own: true, faces: [{ to: 232, plates: [pl('noCrossing', 2)] }], src: 'x+0056_z+0494 h232, 2026' },
  { p: [55.6, 500.6], own: true, faces: [{ to: 200, plates: [pl('up10', 4.45), pl('noTruck15', 3.7), pl('cross', 2.9)] }, { to: 56, plates: [pl('crossLeft', 2.9)] }], src: 'x+0056_z+0494 h172_t8_plus2, x+0046_z+0518 h060_t4_plus1, 2026' },
  { p: [49.8, 507.6], own: true, faces: [{ to: 236, plates: [pl('children', 4.4), pl('zone200', 3.8), pl('v40', 3.2), pl('stop', 2.4)] }], src: 'x+0056_z+0494 h232, 2026' },
  { p: KUPALY_HOUSES[3], faces: [{ to: 146, plates: [pl('v50', 4.9), pl('park', 4.1), pl('parkWay', 3.45), pl('paid', 3), pl('parkInfo', 2.2)] }], src: 'x+0056_z+0494 h172_t8_plus2, 2026' },
  { p: [51.4, 517.1], own: true, faces: [{ to: 56, plates: [pl('kupalyLeft', 4.05), pl('halt', 3.5), pl('cross', 3.05, -0.6)] }], src: 'x+0046_z+0518 h060_t4_plus1, 2026' },
  { p: [70.8, 492.7], own: true, faces: [{ to: 340, plates: [pl('stop', 3.4)] }, { to: 100, plates: [pl('noCrossing', 2.4)] }], src: 'x+0063_z+0508 h052_t4_plus1, x+0081_z+0534 h335_t5_plus2, 2026' },
  { p: KUPALY_PARK[1], faces: [{ to: 326, plates: [pl('v50', 4)] }], src: 'x+0081_z+0534 h335_t5_plus2, 2026' },
  { p: [81.1, 506.7], own: true, faces: [{ to: 326, plates: [pl('main', 3.2)] }, { to: 56, plates: [pl('kupalyAhead', 4.1), pl('kiravaLeft', 3.8), pl('parkInfo', 1.95)] }], src: 'x+0081_z+0534 h335_t5_plus2, x+0046_z+0518 h072_t2_plus3, 2026' },
  { p: [86.9, 559.2], own: true, faces: [{ to: 236, plates: [pl('charge', 3), pl('onePlace', 2.25)] }], src: 'x+0063_z+0508 h150_t5_plus3, x+0107_z+0573 h285_t5_plus2, 2026' },
  { p: [94.8, 570.9], own: true, faces: [{ to: 236, plates: [pl('charge', 3), pl('onePlace', 2.25)] }], src: 'x+0107_z+0573 h285_t5_plus2, 2026' },
  // Энгельса — Интернациональная (references/zamery/engelsa-internacionalnaya.md: места до 0,5 м, высоты до 0,4 м). Главная поворачивает с Энгельса на Интернациональную; на северо-восток движение одностороннее
  { p: [-656.1, 274.6], faces: [{ to: 52, plates: [pl('oneWay', 4.3), pl('cross', 3.25, -0.55)] }], src: 'x-0661_z+0282 h020_t6_plus1, 2026' },
  { p: [-655.3, 289.7], faces: [{ to: 322, plates: [pl('main', 5.9), pl('mainLeft', 4.9), pl('noScooter', 4.1), pl('cross', 3.2, -0.55)] }, { to: 142, plates: [pl('crossLeft', 3.2, 0.55)] }], src: 'x-0643_z+0305 h320_t5_plus2, x-0652_z+0293 h340_t8_plus2, 2026' },
  { p: INTER, faces: [{ to: 142, plates: [pl('lanes1and2', 4.5), pl('cross', 3.1, -0.55)] }], src: 'x-0675_z+0264 h142_t5_plus1, 2026' },
  { p: [-681.2, 290], faces: [{ to: 52, plates: [pl('main', 5.5), pl('mainRight', 4.6), pl('noUturn', 3.85), pl('cross', 3, -0.55)] }], src: 'x-0700_z+0297 h055_t5_plus2, 2026' },
  { p: [-682.3, 276.1], faces: [{ to: 232, plates: [pl('stop', 5.4), pl('lanesBoth', 4.55), pl('cross', 3.5, -0.55)] }, { to: 52, plates: [pl('crossLeft', 3.3, 0.55)] }], src: 'x-0657_z+0267 h232_t5_plus1, x-0688_z+0289 h052_t5_plus1, 2026' },
  { p: [-680.1, 268.1], faces: [{ to: 142, plates: [pl('halt', 4.9), pl('mainAheadRight', 4.1)] }, { to: 322, plates: [pl('crossLeft', 3.4, 0.55)] }], src: 'x-0661_z+0282 h320_t6_plus1, x-0643_z+0305 h320_t5_plus2, 2026' },
  { p: [-669.2, 266.4], faces: [{ to: 322, plates: [pl('cross', 3.5, -0.55)] }], src: 'x-0661_z+0282 h320_t6_plus1, 2026' },
  { p: [-659, 261.6], faces: [{ to: 52, plates: [pl('stop', 4.1), pl('crossLeft', 3.3, 0.55)] }], src: 'x-0661_z+0282 h020_t6_plus1, x-0688_z+0289 h015_t5_plus1, 2026' },
  // между «Въезд запрещён» и «P» ещё две таблички, белая и синяя: надписи не прочитаны
  { p: [-674.9, 261.4], own: true, faces: [{ to: 322, plates: [pl('noEntry', 4.7), pl('park', 3.2), pl('paid', 2.65)] }], src: 'x-0652_z+0293 h340_t8_plus2, x-0657_z+0267 h270_t5_plus1, 2026' },
  { p: [-651.2, 269.6], own: true, faces: [{ to: 52, plates: [pl('parkPaid', 3.5), pl('parkWay', 2.95), pl('parkInfo', 2.1)] }], src: 'x-0661_z+0282 h020_t6_plus1, 2026' },
  // Янки Купалы — Интернациональная (references/zamery/kupaly-internacionalnaya.md: места до 0,7 м, высоты до 0,4 м). Столбы E1, W1, P31, I1, E3 — те же, что у светофоров
  { p: [-276.4, -6.5], faces: [{ to: 322, plates: [pl('main', 4.6), pl('cross', 3.2, -0.55)] }, { to: 142, plates: [pl('walkPath', 4.3), pl('crossLeft', 3.2, 0.55)] }], src: 'x-0265_z+0039 h345_t6_plus3, x-0291_z-0017 h142_t5_plus1, 2026' },
  { p: [-313.8, -22.4], faces: [{ to: 142, plates: [pl('main', 6.6, 1.5), pl('straight', 5)] }], src: 'x-0305_z-0035 h180_t5_plus1, x-0324_z-0060 h142_t4_plus1, 2026' },
  { p: [-311.3, -11.1], faces: [{ to: 232, plates: [pl('noEntry', 5.1), pl('cross', 3.5, -0.55)] }, { to: 52, plates: [pl('crossLeft', 3.5, 0.55)] }], src: 'x-0291_z-0017 h232_t4_plus2, x-0336_z+0020 h052_t5_plus3, 2026' },
  { p: [-300.8, 1.6], own: true, faces: [{ to: 52, plates: [pl('cross', 3.4, -0.55)] }, { to: 232, plates: [pl('crossLeft', 3.4, 0.55)] }], src: 'x-0310_z+0001 h090_t5_plus1, x-0284_z+0014 h285_t5_plus1, 2026' },
  { p: [-308, 4.3], faces: [{ to: 52, plates: [pl('halt', 5.5), pl('oneWayEnd', 4.75), pl('cross', 3.2, -0.6)] }], src: 'x-0336_z+0020 h052_t5_plus3, 2026' },
  { p: KI_INTER, faces: [{ to: 52, plates: [pl('lanesL_LR_R', 3.65)] }], src: 'x-0336_z+0020 h052_t5_plus3, 2026' },
  { p: [-285.7, -19.5], faces: [{ to: 52, plates: [pl('tee', 1.95)] }], src: 'x-0310_z+0001 h052_t5_plus1, 2026' },
  { p: KI_PARK[1], faces: [{ to: 322, plates: [pl('stop', 4.9)] }], src: 'x-0291_z-0017 h322_t5_plus2, 2026' },
  // Интернациональная от Энгельса до Янки Купалы (references/zamery/internacionalnaya.md: места до 0,5 м, высоты до 0,5 м); порядок — по замеру от Янки Купалы
  { p: [-353.35, 40.9], own: true, faces: [{ to: 52, plates: [pl('park', 4.33), pl('parkSide', 3.65), pl('parkInfo', 2.4)] }], src: 'x-0336_z+0020 h232_t5_plus1, 2026' },
  { p: INTER_SOUTH[2], faces: [{ to: 52, plates: [pl('stop', 3.73)] }], src: 'x-0433_z+0098 h052_t5_plus1, 2026' },
  { p: INTER_SOUTH[3], faces: [{ to: 52, plates: [pl('noPark', 3.68), pl('kiss', 2.63), pl('kissHours', 1.45)] }], src: 'x-0433_z+0098 h090_t5_plus1, 2026' },
  { p: IN_(174.4, 11.7), own: true, faces: [{ to: 52, plates: [pl('park', 4.3), pl('parkSideLeft', 3.65), pl('paid', 3.2), pl('parkInfo', 1.95)] }], src: 'x-0433_z+0098 h005_t8_plus2, 2026' },
  { p: IN_(173.8, 9.1), own: true, faces: [{ to: 52, plates: [pl('crossYellowLeft', 3.9)] }, { to: 232, plates: [pl('crossYellow', 3.9)] }], src: 'x-0433_z+0098 h005_t8_plus2, 2026' },
  { p: IN_(181.7, 2.5), own: true, faces: [{ to: 52, plates: [pl('crossYellow', 3.9)] }, { to: 232, plates: [pl('crossYellowLeft', 3.9)] }], src: 'x-0433_z+0098 h205_t4_plus3, 2026' },
  { p: IN_(183.2, 3.1), tub: true, faces: [{ to: 52, plates: [pl('keepLeft', 1.6)] }], src: 'x-0459_z+0119 h052_t5_plus1, 2026' },
  { p: IN_(186.6, 8.9), tub: true, faces: [{ to: 52, plates: [pl('keepRight', 1.6)] }], src: 'x-0459_z+0119 h052_t5_plus1, 2026' },
  { p: IN_(199.5, 3.4), tub: true, faces: [{ to: 52, plates: [pl('keepLeft', 1.5)] }], src: 'x-0459_z+0119 h052_t5_plus1, 2026' },
  { p: IN_(183.2, -7), own: true, faces: [{ to: 322, plates: [pl('give', 2.4)] }], src: 'x-0459_z+0119 h090_t5_plus1, 2026' },
  { p: INTER_SOUTH[4], faces: [{ to: 52, plates: [pl('main', 3.73)] }, { to: 232, plates: [pl('noScooter', 2.86)] }], src: 'x-0433_z+0098 h205_t4_plus3, 2026' },
  { p: [-439.2, 122.08], own: true, gate: [[-438.6, 122.9], [-428.2, 114.8], 142], faces: [{ to: 142, plates: [pl('noEntry', 2.6)] }], src: 'x-0433_z+0098 h205_t4_plus3, 2026' },
  { p: [-440, 117.85], own: true, gate: null, faces: [{ to: 142, plates: [pl('closed', 2.6)] }], src: 'x-0433_z+0098 h205_t4_plus3, 2026' }, // место по одному взгляду, до 2 м
  { p: [-438.65, 126.51], own: true, faces: [{ to: 52, plates: [pl('oneWayEnd', 3)] }], src: 'x-0483_z+0139 h092_t6_plus3, x-0459_z+0119 h108_t4_plus3, 2026' },
  // проезд в сторону Музыкального переулка: под знаком перехода справа ещё синий круг со стрелкой, направление не прочитано
  // второй знак перехода, слева от проезда, — в точке IN_(201, 19), 2,6 м: проезд в игре пока лежит по карте и накрывает это место, поставить после замера проезда
  { p: INTER_SOUTH[5], faces: [{ to: 52, plates: [pl('bump', 7.1), pl('children', 6.1), pl('zone150', 5.45), pl('v40', 4.85), pl('kissLanes', 3.55)] }], src: 'x-0483_z+0139 h092_t6_plus3, 2026' }, // «Дети», 150 м и 40 — на общем жёлтом щите
  { p: IN_(281.9, 7.6), own: true, faces: [{ to: 52, plates: [pl('crossLeft', 3)] }, { to: 232, plates: [pl('cross', 3)] }], src: 'x-0507_z+0156 h232, x-0532_z+0175 h052, 2026' },
  { p: IN_(289, -4.2), own: true, faces: [{ to: 52, plates: [pl('cross', 2.8)] }, { to: 232, plates: [pl('crossLeft', 2.8)] }], src: 'x-0532_z+0175 h108_t4_plus3, 2026' },
  { p: [-517.49, 177.96], own: true, faces: [{ to: 142, plates: [pl('noEntry', 2.63)] }], src: 'x-0532_z+0175 h108_t4_plus3, 2026' }, // под ним табличка другой стороной, не прочитана
  { p: IN_(301.5, 8.3), tub: true, faces: [{ to: 52, plates: [pl('keepRight', 1.6)] }], src: 'x-0532_z+0175 h052, 2026' },
  // Карла Маркса — Красноармейская (references/zamery/marksa-krasnoarmeyskaya.md; панорамы 2026 года, места пересечением взглядов до 0,7 м, высоты до 0,4 м). Светофора нет, главная поворачивает на Красноармейскую
  { p: [-228.8, 495.8], own: true, faces: [{ to: 230, plates: [pl('give', 4), pl('mainAheadLeft', 3.15)] }], src: 'x-0208_z+0490 h230_t5_plus1, 2026' },
  { p: [-240.6, 529.3], own: true, faces: [{ to: 50, plates: [pl('main', 3.3), pl('mainRight', 2.5)] }], src: 'x-0230_z+0511 h230_t5_plus1 (изнанка), 2026' },
  { p: [-213.5, 521.7], own: true, faces: [{ to: 322, plates: [pl('main', 4.4)] }], src: 'x-0193_z+0560 h322_t5_plus1, 2026' },
  { p: [-251.2, 516.1], own: true, faces: [{ to: 230, plates: [pl('noEntry', 4.1), pl('exceptMarksa38', 3.5), pl('stop', 2.88)] }], src: 'x-0230_z+0511 h230_t5_plus1, x-0244_z+0522 h301_t6_plus3, 2026' },
  { p: [-224.1, 531.9], own: true, faces: [{ to: 230, plates: [pl('noEntry', 4.1), pl('exceptMarksa38', 3.5), pl('stop', 2.88)] }], src: 'x-0208_z+0490 h230_t5_plus1, h201_t1_plus3, 2026' }, // текст таблички прочитан на первом столбе, здесь она такая же по виду
  { p: [-218.1, 502.4], own: true, faces: [{ to: 50, plates: [pl('stop', 3.86)] }], src: 'x-0257_z+0532 h050_t5_plus1, 2026' },
  // Янки Купалы от моста до Немиги и начало Куйбышева (references/zamery/kupaly-sever.md; панорамы 2026 года: места до 0,7 м, высоты до 0,4 м, у Немиги до 1,5 м)
  { p: [-420.9, -166.8], own: true, faces: [{ to: 322, plates: [pl('keepRight', 1.86), pl('stripes', 0.93)] }], src: 'x-0402_z-0156 h322_t5_plus1, 2026' },
  { p: NA(242.3, -8), own: true, faces: [{ to: 322, plates: [pl('lanesL_S', 3)] }], src: 'x-0422_z-0179 h322_t5_plus2, 2026' }, { p: NA_RIGHT[3], faces: [{ to: 322, plates: [pl('lanesS_R', 3.7)] }], src: 'x-0422_z-0179 h322_t5_plus2, 2026' },
  { p: [-445.2, -217.3], faces: [{ to: 322, plates: [pl('cross', 4.12, -0.6)] }], src: 'x-0440_z-0200 h322_t5_plus1, 2026' },
  { p: NA_RIGHT[4], faces: [{ to: 322, plates: [pl('main', 5.05), pl('kupalyAhead', 4.36), pl('kuybyshevaRight', 4.02)] }], src: 'x-0440_z-0200 h322_t5_plus1, 2026' },
  { p: NA(269, -9.5), own: true, faces: [{ to: 322, plates: [pl('crossLeft', 3.32, 0.55)] }], src: 'x-0440_z-0200 h322_t5_plus1, 2026' }, { p: NA(270.3, -9.7), own: true, faces: [{ to: 142, plates: [pl('keepRight', 1.8)] }], src: 'x-0440_z-0200 h322_t5_plus1 (изнанка), 2026' },
  { p: [-483.3, -237.8], faces: [{ to: 300, plates: [pl('keepRight', 1.8)] }], src: 'x-0482_z-0221 h035_t-20, 2026' },
  { p: [-459.6, -240.1], own: true, faces: [{ to: 35, plates: [pl('keepRight', 1.86)] }], src: 'x-0498_z-0235 h125_t5_plus1, x-0453_z-0241 h215_t-20, 2026' },
  { p: [-453.9, -237.6], faces: [{ to: 35, plates: [pl('cross', 3.25, -0.55)] }, { to: 215, plates: [pl('crossLeft', 3.25, 0.55)] }], src: 'x-0453_z-0241 h215_t-20, 2026' },
  { p: NC(28.2, 0.2), faces: [{ to: 215, plates: [pl('give', 4)] }], src: 'x-0433_z-0267 h215_t5_plus1, 2026' }, { p: NC(30.4, 0.1), own: true, faces: [{ to: 215, plates: [pl('keepRight', 1.6)] }], src: 'x-0433_z-0267 h215_t5_plus1, 2026' },
  { p: NC(29.2, -11.8), faces: [{ to: 215, plates: [pl('give', 6), pl('cross', 4, -0.6)] }], src: 'x-0433_z-0267 h215_t5_plus1, x-0453_z-0241 h300_t5_plus1, 2026' },
  { p: NC(33, -12.8), own: true, faces: [{ to: 215, plates: [pl('lanesL_LS_R', 4.9), pl('kupalyAhead', 4.4)] }], src: 'x-0433_z-0267 h215_t5_plus1, x-0434_z-0287 h215_t5_plus1, 2026' }, // на указателе улицы стрелки в обе стороны
  { p: NC(33, 6.6), own: true, faces: [{ to: 35, plates: [pl('stop', 3.9)] }], src: 'x-0453_z-0241 h035_t-20, 2026' },
  // въезд к отелю
  { p: [-481.3, -215.8], faces: [{ to: 215, plates: [pl('keepRight', 1.71)] }], src: 'x-0482_z-0221 h215_t-20, 2026' }, { p: [-484.3, -213.3], faces: [{ to: 215, plates: [pl('crossLeft', 2.79, 0.5)] }, { to: 35, plates: [pl('keepRight', 1.72)] }], src: 'x-0482_z-0221 h215_t-20, 2026' },
  { p: [-488.1, -221.4], faces: [{ to: 215, plates: [pl('cross', 3, -0.5)] }], src: 'x-0482_z-0221 h215_t-20, 2026' },
  { p: NB(121.5, -5), own: true, faces: [{ to: 30, plates: [pl('give', 2.7)] }], src: 'x-0567_z-0283 h299_t5_plus1 (изнанка), 2026' }, // над ним ещё прямоугольный щиток, не прочитан; место до 1,5 м
  // от Куйбышева к Немиге
  { p: NB_RIGHT[0], faces: [{ to: 300, plates: [pl('stop', 4.16)] }], src: 'x-0453_z-0241 h300_t5_plus1, 2026' }, { p: NB_RIGHT[2], faces: [{ to: 300, plates: [pl('stop', 4.6), pl('arrows', 3.8)] }], src: 'x-0512_z-0264 h300_t5_plus1, 2026' },
  { p: NB(122.5, 10.65), own: true, faces: [{ to: 300, plates: [pl('keepRight', 1.6), pl('stripes', 0.68)] }], src: 'x-0558_z-0295 h300_t5_plus1, 2026' },
  { p: NB_RIGHT[3], faces: [{ to: 300, plates: [pl('bus', 5.17), pl('stop', 4.32), pl('arrows', 3.55)] }], src: 'x-0581_z-0307 h300_t5_plus1, x-0567_z-0283 h299_t5_plus1, 2026' },
  { p: NB(198.6, 21.6), own: true, faces: [{ to: 300, plates: [pl('bus', 2.3)] }], src: 'x-0628_z-0332 h320_t6_plus1, 2026' },
  { p: NB(213, 5.3), own: true, faces: [{ to: 300, plates: [pl('lanesL_LS', 2.9)] }], src: 'x-0625_z-0312 h300_t5_plus2, 2026' }, { p: NB_RIGHT[6], faces: [{ to: 300, plates: [pl('lanesS_R', 3.7), pl('niamihaLeft', 2.85)] }], src: 'x-0628_z-0332 h320_t6_plus1, 2026' },
  { p: NB(239.3, 4.3), faces: [{ to: 300, plates: [pl('give', 4.2)] }], src: 'x-0653_z-0328 h297_t5_plus1, x-0628_z-0332 h300_t5_plus2, 2026' }, { p: NB(237.5, 20.6), faces: [{ to: 300, plates: [pl('give', 4.5), pl('cross', 3, -0.6)] }], src: 'x-0625_z-0312 h300_t5_plus2, x-0628_z-0332 h300_t5_plus2, 2026' },
  // от Немиги к мосту
  { p: NB_LEFT[6], faces: [{ to: 120, plates: [pl('bus', 3.95)] }], src: 'x-0653_z-0328 h117_t5_plus1, 2026' }, { p: NB_LEFT[5], faces: [{ to: 120, plates: [pl('stop', 6.64), pl('arrows', 5.85), pl('lanesSSR', 5)] }], src: 'x-0625_z-0312 h117_t5_plus1, 2026' },
  { p: NB_LEFT[2], faces: [{ to: 120, plates: [pl('stop', 5.24), pl('arrows', 4.33)] }], src: 'x-0567_z-0283 h119_t5_plus1, 2026' }, { p: NB_LEFT[1], faces: [{ to: 120, plates: [pl('lanesLSR', 4.62), pl('kupalyAhead', 4.11), pl('kuybyshevaLeft', 3.79)] }], src: 'x-0544_z-0270 h126_t5_plus2, 2026' },
  // Куйбышева от Янки Купалы до края карты (references/zamery/kuybysheva.md; панорамы 2026 года: высоты до 0,4 м). От Янки Купалы, курс 38
  { p: KY_RIGHT[0], faces: [{ to: 38, plates: [pl('pashkevichLeft', 3.91)] }], src: 'x-0415_z-0291 h038_t5_plus1, 2026' }, { p: KY_RIGHT[1], faces: [{ to: 38, plates: [pl('lanes2and2', 7, 1.85), pl('stop', 4.85), pl('arrows', 4)] }], src: 'x-0415_z-0291 h038_t5_plus1, x-0377_z-0341 h218_t5_plus2, 2026' },
  { p: KY_RIGHT[4], faces: [{ to: 38, plates: [pl('school', 5.89), pl('v40', 4.74), pl('hours8', 4.14)] }], src: 'x-0338_z-0407 h074_t12_plus3, 2026' }, { p: KY_RIGHT[6], faces: [{ to: 38, plates: [pl('main', 6, 2.5)] }], src: 'x-0300_z-0456 h038_t5_plus1, x-0281_z-0482 h218_t5_plus1, 2026' },
  { p: KY_RIGHT[7], faces: [{ to: 38, plates: [pl('bus', 6.6, 0.75), pl('v40', 4.65), pl('hours7', 4.05), pl('cross', 3, -0.72)] }, { to: 218, plates: [pl('crossLeft', 3, 0.72)] }], src: 'x-0273_z-0476 h038_t5_plus1, x-0241_z-0518 h218_t5_plus1, 2026' },
  { p: KY_RIGHT[8], faces: [{ to: 38, plates: [pl('stop', 5.25), pl('arrows', 4.4)] }], src: 'x-0273_z-0476 h038_t5_plus1, 2026' }, { p: KY_RIGHT[10], faces: [{ to: 38, plates: [pl('kuybyshevaAhead', 4.68), pl('kamunSides', 4.38)] }], src: 'x-0202_z-0569 h038_t5_plus1, 2026' },
  { p: KY_RIGHT[11], faces: [{ to: 38, plates: [pl('ahead', 7, 1.4), pl('hours6', 6.3, 1.4), pl('main', 5.9), pl('noTruck', 4.95), pl('across', 4.33), pl('cross', 3.35, -0.75)] }], src: 'x-0184_z-0593 h038_t5_plus1, 2026' },
  // к Янки Купалы, курс 218; столб с остановкой стоит за оградой парка (место до 1,5 м)
  { p: KY_LEFT[9], faces: [{ to: 218, plates: [pl('bus', 6.6, 2.2), pl('school', 4.96), pl('v40', 3.82), pl('hours7', 3.22)] }], src: 'x-0190_z-0600 h226_t8_plus3, 2026' },
  { p: KY(277, -6.8), faces: [{ to: 218, plates: [pl('cross', 3.2, -0.65)] }, { to: 38, plates: [pl('crossLeft', 3.2, 0.65)] }], src: 'x-0273_z-0476 h038_t5_plus1, x-0241_z-0518 h218_t5_plus1, 2026' },
  { p: KY_LEFT[6], faces: [{ to: 218, plates: [pl('main', 5, 2.6), pl('noTruck', 4.85), pl('toRight', 4.25)] }], src: 'x-0241_z-0518 h218_t5_plus1, 2026' }, { p: KY_LEFT[5], faces: [{ to: 218, plates: [pl('stop', 5.2), pl('arrows', 4.4)] }], src: 'x-0281_z-0482 h218_t5_plus1, 2026' },
  { p: KY_LEFT[0], faces: [{ to: 218, plates: [pl('stop', 5.1), pl('arrows', 4.3)] }], src: 'x-0356_z-0383 h218_t5_plus1, 2026' }, { p: KY(34, -12), own: true, faces: [{ to: 218, plates: [pl('lanes2and3', 6.3, 3), pl('bus', 3.4)] }], src: 'x-0396_z-0316 h250_t6_plus1, 2026' },
  // въезд на улицу Пашкевич (она односторонняя), курс 308: столб перехода, четыре знака на растяжке, тумба на островке, стоянка
  { p: KY(252.6, -13.7), own: true, faces: [{ to: 308, plates: [pl('crossLeft', 3.07)] }, { to: 128, plates: [pl('cross', 3.07)] }], src: 'x-0281_z-0482 h308_t5_plus1, x-0321_z-0513 h128_t5_plus1, 2026' },
  { p: KY(257.5, -22), wire: true, faces: [{ to: 308, plates: [pl('stop', 5.8)] }], src: 'x-0286_z-0460 h318_t5_plus1, 2026' }, { p: KY(259.3, -22), wire: true, faces: [{ to: 308, plates: [pl('noTruck', 5.8)] }], src: 'x-0286_z-0460 h318_t5_plus1, 2026' },
  { p: KY(260.2, -22), wire: true, faces: [{ to: 308, plates: [pl('oneWay', 5.8)] }], src: 'x-0286_z-0460 h318_t5_plus1, 2026' }, { p: KY(261.3, -22), wire: true, faces: [{ to: 308, plates: [pl('park', 5.8), pl('parkWay', 5.2)] }], src: 'x-0286_z-0460 h318_t5_plus1, 2026' },
  { p: KY(261, -13), tub: true, faces: [{ to: 308, plates: [pl('keepLeft', 1.35)] }], src: 'x-0281_z-0482 h308_t5_plus1, 2026' }, { p: KY(265.6, -16.2), own: true, faces: [{ to: 308, plates: [pl('parkPaid', 3.6), pl('parkWay', 2.95), pl('parkInfo', 1.75)] }], src: 'x-0281_z-0482 h347_t5_plus2, 2026' },
  // Пашкевич от Куйбышева до второго перехода
  { p: PA_LEFT[3], faces: [{ to: 308, plates: [pl('stop', 4.8, -1.6), pl('arrows', 4.8, -0.75)] }], src: 'x-0346_z-0533 h308_t-20, x-0321_z-0513 h308_t5_plus1, 2026' },
  { p: PA_RIGHT[2], faces: [{ to: 308, plates: [pl('children', 4.75, 2.7), pl('zone250', 4.2, 2.7), pl('v40', 4.75, 1.7), pl('hours21', 4.15, 1.7)] }], src: 'x-0321_z-0513 h308_t5_plus1, 2026' },
  { p: PA(80.2, 7), own: true, gate: [[-334.6, -537.3], [-330.4, -533.9], 39], faces: [{ to: 308, plates: [pl('closed', 3.4)] }, { to: 128, plates: [pl('closed', 3.4)] }], src: 'x-0321_z-0513 h308_t5_plus1, x-0346_z-0533 h128_t5_plus1, 2026' },
  // Второй переход и перекрёсток с Чичерина. У столба с 2.4 под ним ещё круглый знак, виден только с изнанки — не поставлен
  { p: PA(133.3, 0.2), own: true, faces: [{ to: 308, plates: [pl('keepLeft', 1.9)] }], src: 'x-0370_z-0551 h308_t5_plus1, 2026' }, { p: PA(145.5, 0.2), own: true, faces: [{ to: 308, plates: [pl('oneWayEnd', 3.75), pl('cross', 2.95)] }], src: 'x-0388_z-0565 h308_t5_plus1, 2026' },
  { p: PA(151.6, -7.2), own: true, faces: [{ to: 308, plates: [pl('crossLeft', 2.95)] }], src: 'x-0388_z-0565 h308_t5_plus1, 2026' }, { p: PA_LEFT[4], faces: [{ to: 128, plates: [pl('noEntry', 5.3, 2.6)] }], src: 'x-0404_z-0576 h128_t5_plus1, 2026' },
  { p: PA(152, 5.7), own: true, faces: [{ to: 31, plates: [pl('cross', 2.7)] }, { to: 211, plates: [pl('crossLeft', 2.7)] }], src: 'x-0388_z-0565 h308_t5_plus1, x-0390_z-0597 h218_t5_plus1, 2026' },
  { p: PA(156.7, 13.5), own: true, faces: [{ to: 31, plates: [pl('stop', 4.6), pl('oneWay', 3.8)] }], src: 'x-0404_z-0576 h038_t5_plus1, 2026' },
  { p: PA(167.8, 9.6), own: true, faces: [{ to: 31, plates: [pl('park', 4.35), pl('carOnly', 3.75), pl('crossLeft', 3.15)] }, { to: 211, plates: [pl('cross', 3.15)] }], src: 'x-0404_z-0576 h038_t5_plus1, x-0390_z-0597 h218_t5_plus1, 2026' },
  { p: PA(166.5, -9.8), own: true, faces: [{ to: 128, plates: [pl('turnLeft', 3)] }, { to: 308, plates: [pl('stop', 2.8)] }], src: 'x-0424_z-0587 h128_t5_plus1, x-0388_z-0565 h308_t5_plus1, 2026' },
  { p: PA(154.2, -9.2), own: true, faces: [{ to: 38, plates: [pl('give', 3.4)] }], src: 'x-0390_z-0597 h218_t5_plus1, 2026' }, { p: PA(163.9, -19.8), own: true, faces: [{ to: 218, plates: [pl('closed', 2.4)] }], src: 'x-0404_z-0576 h218_t5_plus1, 2026' },
  { p: PA_RIGHT[4], faces: [{ to: 308, plates: [pl('parkPaid', 4), pl('carOnly', 3.3), pl('parkSide', 2.8), pl('parkInfo', 1.95)] }], src: 'x-0390_z-0597 h218_t5_plus1, x-0404_z-0576 h308_t5_plus1, 2026' },
  // Богдановича: столбы у Немиги, три растяжки над улицей (t ≈ 18, 112, 158) и устье Заборского (односторонняя к Богдановича)
  { p: BG_PARK[0], faces: [{ to: 25, plates: [pl('narrow', 5.35), pl('stop', 4.6)] }], src: 'x-0682_z-0378 h025_t5_plus1, 2026' }, { p: BG_PARK[1], faces: [{ to: 25, plates: [pl('bus', 5.7)] }], src: 'x-0670_z-0406 h025_t5_plus1, 2026' },
  { p: BG_HOUSES[0], faces: [{ to: 205, plates: [pl('main', 7.1), pl('noTruck', 5.65), pl('toRight', 5.1), pl('bahdanovichaAhead', 4.75), pl('kupalyLeft', 4.47), pl('starazhouskayaRight', 4.19), pl('sight', 3.5)] }], src: 'x-0670_z-0406 h249_t6_plus2, 2026' },
  { p: BG(18, -9.7), wire: true, faces: [{ to: 205, plates: [pl('lanesL_S_SR', 6.4)] }], src: 'x-0670_z-0406 h249_t6_plus2, 2026' }, { p: BG(8.6, -17), own: true, faces: [{ to: 205, plates: [pl('cross', 3.8, 0.6)] }], src: 'x-0670_z-0406 h249_t6_plus2, 2026' },
  // Архитектора Заборского: тумбы на концах выступов и «Движение запрещено» у въезда во двор
  { p: ZR(16.2, 3.8), own: true, faces: [{ to: 115, plates: [pl('keepRight', 2.25), pl('stripes', 1.02)] }], src: 'x-0661_z-0519 h115_t-20, 2026' }, { p: ZR(16.1, -4.75), own: true, faces: [{ to: 115, plates: [pl('keepLeft', 2.25), pl('stripes', 1.02)] }], src: 'x-0661_z-0519 h115_t-20, 2026' },
  { p: ZR(50.6, -8.5), own: true, faces: [{ to: 115, plates: [pl('keepLeft', 1.85)] }], src: 'x-0692_z-0529 h115_t-20, 2026' }, { p: ZR(41.65, -13.6), own: true, gate: [[-684.1, -513.7], [-678.9, -511.7], 201], faces: [{ to: 115, plates: [pl('closed', 3.2)] }], src: 'x-0692_z-0529 h115_t-5_plus1, 2026' },
  // перекрёсток с Немигой: стойки на концах островка, угол парка, тумба на носу газона Немиги
  { p: BG(-2.2, -5.7), own: true, faces: [{ to: 25, plates: [pl('keepRight', 1.85), pl('stripes', 0.95)] }, { to: 205, plates: [pl('crossLeft', 3.6, 0.5)] }], src: 'x-0688_z-0362 h340_t5_plus1, x-0682_z-0378 h250_plus1, 2026' },
  { p: BG(5.5, -5), faces: [{ to: 205, plates: [pl('keepRight', 1.9)] }, { to: 25, plates: [pl('crossLeft', 3.4, 0.5)] }], src: 'x-0682_z-0378 h295_t5_plus1, x-0688_z-0362 h340_t5_plus1, 2026' },
  { p: BG(-1.6, 9.6), own: true, faces: [{ to: 25, plates: [pl('cross', 3.5, -0.5)] }], src: 'x-0688_z-0362 h070_t5_plus1, x-0682_z-0378 h115_t-20, 2026' },
  { p: BG(-21.95, 9.15), own: true, faces: [{ to: 122, plates: [pl('keepRight', 1.9), pl('stripes', 1)] }], src: 'x-0688_z-0362 h160_t5_plus1, 2026' },
  { p: BG(83, -10.1), wire: true, faces: [{ to: 205, plates: [pl('v40', 7)] }], src: 'x-0646_z-0484 h205_t5_plus1, 2026' },
  { p: BG(112, 2.8), wire: true, faces: [{ to: 25, plates: [pl('main', 5.6)] }], src: 'x-0660_z-0455 h025_t5_plus1, 2026' }, { p: BG(112, 3.8), wire: true, faces: [{ to: 25, plates: [pl('straight', 5.6)] }], src: 'x-0660_z-0455 h025_t5_plus1, 2026' },
  { p: BG(110.5, -9.3), wire: true, faces: [{ to: 205, plates: [pl('lanesL_S_SR', 5.6)] }], src: 'x-0616_z-0518 h205_t5_plus1, 2026' }, { p: BG(110.5, -14.1), wire: true, faces: [{ to: 205, plates: [pl('stop', 5.9)] }], src: 'x-0616_z-0518 h205_t5_plus1, 2026' }, { p: BG(110.5, -14.9), wire: true, faces: [{ to: 205, plates: [pl('arrows', 5.9)] }], src: 'x-0616_z-0518 h205_t5_plus1, 2026' },
  { p: BG(159.1, 1.5), wire: true, faces: [{ to: 25, plates: [pl('children', 7), pl('zone130', 6.45)] }], src: 'x-0615_z-0508 h001_t22_plus2 (2023), x-0646_z-0484 h025_t5_plus1, 2026' }, { p: BG(156.8, 2.3), wire: true, faces: [{ to: 25, plates: [pl('stop', 5.5)] }], src: 'x-0646_z-0484 h025_t5_plus1, 2026' }, { p: BG(156.8, 3.2), wire: true, faces: [{ to: 25, plates: [pl('arrows', 5.5)] }], src: 'x-0646_z-0484 h025_t5_plus1, 2026' },
  { p: BG(158, -15.3), wire: true, faces: [{ to: 205, plates: [pl('main', 5.5)] }], src: 'x-0603_z-0544 h205_t5_plus1, 2026' }, { p: BG(158, -16.3), wire: true, faces: [{ to: 205, plates: [pl('straight', 5.5)] }], src: 'x-0603_z-0544 h205_t5_plus1, 2026' },
  { p: BG(134, -21.5), own: true, faces: [{ to: 250, plates: [pl('noEntry', 3.5), pl('cross', 2.7)] }, { to: 115, plates: [pl('give', 5.7, 1.75), pl('turnRight', 5.75, 0.95), pl('oneWayEnd', 4.7, 1.7), pl('cross', 3.4, 0.6)] }], src: 'x-0603_z-0544 h205_t5_plus1, x-0661_z-0519 h115_t-4_plus1, 2026' }, { p: BG(148.2, -16.6), own: true, faces: [{ to: 250, plates: [pl('cross', 2.6)] }], src: 'x-0603_z-0544 h205_t5_plus1, 2026' },
  // Зыбицкая: устье со шлагбаумами у Интернациональной; высоты — на глаз, до 0,4 м
  { p: ZY(226, 8.2), own: true, faces: [{ to: 115, plates: [pl('intoLeft', 3.7), pl('halt', 3), pl('cross', 2.3)] }, { to: 295, plates: [pl('crossLeft', 2.3)] }], src: 'x-0470_z+0095 h115_t5_plus1, 2026' }, { p: ZY(233.5, -4.5), own: true, faces: [{ to: 295, plates: [pl('cross', 2.95)] }], src: 'x-0470_z+0095 h115_t5_plus1, 2026' },
  { p: ZY(224.5, -3.2), own: true, faces: [{ to: 295, plates: [pl('noEntry', 4.57), pl('weekend', 4), pl('exceptSpecial', 3.6), pl('stop', 3.05)] }], src: 'x-0444_z+0107 h296_t4_plus3, h303_t6_plus3, 2026' }, { p: ZY(220.5, -2.9), own: true, faces: [{ to: 295, plates: [pl('park', 2.9), pl('paid', 2.35)] }], src: 'x-0444_z+0107 h296_t4_plus3, 2026' },
  { p: ZY(229.2, 2.6), own: true, faces: [{ to: 295, plates: [pl('keepRight', 1.8)] }], src: 'x-0444_z+0107 h295_t5_plus1, 2026' }, { p: ZY_RIGHT[2], faces: [{ to: 295, plates: [pl('park', 3.4), pl('parkSide', 2.9), pl('paid', 2.5)] }], src: 'x-0483_z+0087 h115_t5_plus1, 2026' },
  { p: ZY_LEFT[4], faces: [{ to: 115, plates: [pl('park', 3.4), pl('parkSide', 2.9), pl('paid', 2.5)] }], src: 'x-0567_z+0044 h115_t5_plus1, 2026' },
  { p: ZY(8.6, -5.6), own: true, gate: null, faces: [{ to: 295, plates: [pl('main', 2.8)] }, { to: 115, plates: [pl('noEntry', 2.8)] }], src: 'x-0642_z+0011 h295_t5_plus1, 2023' }, { p: ZY(20.6, -5), own: true, faces: [{ to: 295, turn: null, plates: [pl('noRight', 2.8)] }], src: 'x-0642_z+0011 h295_t5_plus1, 2023' },
  { p: ZY(56, -5.8), own: true, faces: [{ to: 295, turn: null, plates: [pl('noRight', 2.8), pl('exceptGuests', 2.3)] }], src: 'x-0583_z+0039 h295_t5_plus1, 2026; надпись — x-0601_z+0030 h315_plus3, 2023' }, { p: ZY(-25, -3), own: true, faces: [{ to: 295, plates: [pl('park', 3.4), pl('parkSide', 2.9), pl('paid', 2.5)] }], src: 'x-0681_z-0005 h295_t-20, 2026' },
  { p: KV_LEFT[2], faces: [{ to: 56, plates: [pl('stop', 3.4)] }], src: 'x-0017_z+0564 h054_t5_plus1, 2026; табличка под знаком закрыта листвой' },
  // Герцена: выезд к Зыбицкой закрыт для въезда; Музыкальный переулок у края карты
  { p: [-681.8, 257.6], own: true, faces: [{ to: 142, plates: [pl('keepRight', 1.55)] }], src: 'x-0684_z+0251 h140_t-8_plus2, 2026; под знаком табличка с телефоном стоянки' },
  { p: [-673.5, 5.2], own: true, faces: [{ to: 205, plates: [pl('noEntry', 2.8)] }], src: 'x-0681_z-0005 h115_t-20, x-0684_z+0020 h007_t5_plus1, 2026' }, { p: [-678.2, 4.9], own: true, faces: [{ to: 290, plates: [pl('keepRight', 1.75)] }], src: 'x-0681_z-0005 h115_t-20, 2026; лицо — x-0642_z+0011 h279_plus3, 2023' },
  { p: [-691.7, 165.3], own: true, faces: [{ to: 75, plates: [pl('stop', 3.4), pl('arrows', 2.8)] }], src: 'x-0700_z+0156 h075_t5_plus1, 2026' },
  { p: IN_(315.3, 4.2), tub: true, faces: [{ to: 52, plates: [pl('keepLeft', 1.6)] }], src: 'x-0532_z+0175 h232_t3_plus3, 2026' }, // видна изнанка, вид — по соседним
];
/** Фонари проспекта у перехода и остановок, найденные вместе со знаками (вне площади, где их места уже есть). */
const AVENUE_LAMPS: V2[] = [...PK_LEFT, ...PK_RIGHT, ...LE_LAMPS, ...CIRK_PARK, ...CIRK_HOUSES, ...KOZLOVA, ...PLAZA, ...ENGELSA, INTER, ...KUPALY_HOUSES, ...KUPALY_PARK, ...KI_PARK, ...KI_HOUSES, KI_INTER, ...INTER_SOUTH, ...NA_RIGHT, ...NA_LEFT, ...NB_LEFT, ...NB_RIGHT, ...KY_RIGHT, ...KY_LEFT, ...PA_LEFT, ...PA_RIGHT, ...BG_PARK, ...BG_HOUSES, ...ZY_LEFT, ...ZY_RIGHT, ...KV_LEFT, [52.7, 11.4], [84.2, -15.7], [106.8, -35], [70.6, 32.4], [101, 5.9], [124, -13.7], [129.7, -53.8], [146.7, -33.5], [259.5, -166.4], [286.3, -189.9], [317.1, -215.5], [336, -232.1], [278.1, -146.9], [304.2, -169.7], [334.9, -195.8], [354.6, -212.4], [375.5, -218.1], [406, -219.2], [468.6, -362.1], [479.4, -374.5], [486.6, -341.3]];

/** Те же фонари с поворотом каркаса к дороге. */
export const avenueLamps = () => AVENUE_LAMPS.map((p) => {
  if (PK_RIGHT.includes(p) || PK_LEFT.includes(p)) { const k = PK_RIGHT.includes(p) ? 1 : -1; return { p, a: Math.atan2(-0.7694 * k, -0.6388 * k) }; }
  if (KOZLOVA.includes(p)) return { p, a: Math.atan2(0.8604, 0.5096) }; // там проспект идёт под другим углом
  if (ENGELSA.includes(p) || p === INTER) return { p, a: Math.atan2(0.766, -0.643) - Math.PI / 2 }; // поперёк Энгельса, к дороге
  if (KI_PARK.includes(p)) return { p, a: Math.atan2(-0.788, 0.616) - Math.PI / 2 }; if (KI_HOUSES.includes(p)) return { p, a: Math.atan2(0.788, -0.616) - Math.PI / 2 }; if (p === KI_INTER || INTER_SOUTH.includes(p)) return { p, a: Math.atan2(-0.616, -0.788) - Math.PI / 2 };
  if (NA_RIGHT.includes(p)) return { p, a: Math.atan2(-0.788, 0.6157) - Math.PI / 2 }; if (NA_LEFT.includes(p)) return { p, a: Math.atan2(0.788, -0.6157) - Math.PI / 2 }; if (NB_RIGHT.includes(p)) return { p, a: Math.atan2(-0.5, 0.866) - Math.PI / 2 }; if (NB_LEFT.includes(p)) return { p, a: Math.atan2(0.5, -0.866) - Math.PI / 2 };
  if (KV_LEFT.includes(p)) return { p, a: Math.atan2(-0.559, -0.829) - Math.PI / 2 };
  if (ZY_LEFT.includes(p)) return { p, a: Math.atan2(-0.418, 0.908) - Math.PI / 2 }; if (ZY_RIGHT.includes(p)) return { p, a: Math.atan2(0.418, -0.908) - Math.PI / 2 };
  if (BG_PARK.includes(p)) return { p, a: Math.atan2(-0.904, -0.427) - Math.PI / 2 }; if (BG_HOUSES.includes(p)) return { p, a: Math.atan2(0.904, 0.427) - Math.PI / 2 };
  if (PA_RIGHT.includes(p)) return { p, a: Math.atan2(-0.609, 0.793) - Math.PI / 2 }; if (PA_LEFT.includes(p)) return { p, a: Math.atan2(0.609, -0.793) - Math.PI / 2 };
  if (KY_RIGHT.includes(p)) return { p, a: Math.atan2(-0.793, -0.609) - Math.PI / 2 }; if (KY_LEFT.includes(p)) return { p, a: Math.atan2(0.793, 0.609) - Math.PI / 2 };
  if (KUPALY_HOUSES.includes(p)) return { p, a: Math.atan2(0.85, -0.52) - Math.PI / 2 }; if (KUPALY_PARK.includes(p)) return { p, a: Math.atan2(-0.85, 0.52) - Math.PI / 2 };
  const k = (p[0] - 144) * 0.6531 + (p[1] + 48.9) * 0.7573 > 0 ? 1 : -1; return { p, a: Math.atan2(-0.6531 * k, -0.7573 * k) }; });

/** Место обследовано: знак вида k, поставленный по правилам, здесь не нужен. */
export function signsKnown(k: string, x: number, z: number) {
  const s = (x - 144) * 0.7573 - (z + 48.9) * 0.6531, o = (x - 144) * 0.6531 + (z + 48.9) * 0.7573; // вдоль проспекта от моста и вправо
  if (s > -116 && s < 275 && Math.abs(o) < 22) return true;
  const at = locate(x, z); if (at?.id === 'prospekt-kozlova-sv' && at.offset < 9) return true;
  { const a = -0.6157 * (x + 290) - 0.788 * (z + 8), b = 0.788 * (x + 290) - 0.6157 * (z + 8), c = -0.866 * (x + 470) - 0.5 * (z + 225), d = 0.5 * (x + 470) - 0.866 * (z + 225), e = 0.5736 * (x + 470) - 0.8192 * (z + 225), f = 0.8192 * (x + 470) + 0.5736 * (z + 225); if ((a > 110 && a < 262 && b > -22 && b < 14) || (c > -5 && c < 255 && d > -14 && d < 40) || (e > -24 && e < 66 && Math.abs(f) < 32)) return true; }
  if ((at?.id === 'zaharova' || at?.id === 'kiseleva') && at.s > 180 && at.offset < 12) return true;
  if (['rumyanceva', 'kommunisticheskaya', 'kommunisticheskaya-krasnaya', 'kommunisticheskaya-sz', 'krasnaya'].includes(at?.id ?? '') && at && at.offset < 8) return true;
  if ((at?.id === 'prospekt-kupaly-cirk' || at?.id === 'prospekt-pobedy-sv' || at?.id === 'prospekt-engelsa-kupaly' || at?.id === 'engelsa-sever' || at?.id === 'kupaly-yug2' || at?.id === 'kupaly-yug3' || at?.id === 'internacionalnaya') && at.offset < 9) return true;
  if ((at?.id === 'kuybysheva' || at?.id === 'pashkevich') && at.offset < 9 || at?.id.startsWith('bogdanovicha') && at.offset < 16 || at?.id === 'zybickaya' && at.offset < 12 || at?.id === 'kirova' && at.offset < 8) return true; { const [a, b] = KY(257, -18); if (Math.hypot(x - a, z - b) < 17) return true; }
  if ((at?.id === 'marksa-vostok' || at?.id === 'marksa-zapad' || at?.id === 'krasnoarmeyskaya') && at.offset < 9) return true;
  if (atKozlova(x, z, 7) || Math.hypot(x + 226, z - 512) < 30 || Math.hypot(x + 137, z - 192) < 45 || Math.hypot(x + 492, z - 497) < 42 || Math.hypot(x + 620, z - 598) < 40 || Math.hypot(x + 669, z - 283) < 30 || Math.hypot(x + 299, z + 5) < 34) return true;
  return (x > 325 && x < 505 && z > -385 && z < -205) || (k === 'cross' && Math.hypot(x - 363.4, z + 380.8) < 16);
}

/** Ширина и высота щитка, м. */
const SIZE: Partial<Record<Kind, V2>> = { exceptMarksa38: [0.7, 0.4], exceptGuests: [0.7, 0.35], kiravaLeft: [1.5, 0.25], niezalAhead: [1.5, 0.27], yaKupalySides: [1.5, 0.27], intoLeft: [0.9, 0.36], school: [1.35, 1.45], hours7: [0.7, 0.35], hours8: [0.7, 0.35], hours6: [0.7, 0.35], hours21: [0.7, 0.35], carOnly: [0.7, 0.35], zone130: [0.7, 0.35], lanesL_S_SR: [1.45, 0.75], bahdanovichaAhead: [1.5, 0.25], starazhouskayaRight: [1.5, 0.25], zone250: [0.7, 0.35], lanes2and2: [1.2, 0.7], pashkevichLeft: [1.4, 0.32], kuybyshevaAhead: [1.9, 0.27], kamunSides: [1.9, 0.27], lanesS_R: [0.95, 0.7], lanesL_LS: [0.95, 0.7], lanesL_LS_R: [1.45, 0.75], kuybyshevaLeft: [1.7, 0.25], niamihaLeft: [1.4, 0.45], kuybyshevaRight: [1.7, 0.25], parkSide: [0.7, 0.6], parkSideLeft: [0.7, 0.6], kiss: [0.95, 1.2], kissHours: [0.95, 0.95], kissLanes: [1, 1.45], weekend: [0.7, 0.4], exceptSpecial: [0.7, 0.4], zone150: [0.7, 0.35], onePlace: [0.7, 0.35], paid: [0.7, 0.35], m200: [0.7, 0.35], noCrossing: [0.7, 0.5], kupalyLeft: [1.5, 0.25], kupalyAhead: [1.5, 0.25], kiravaRight: [1.5, 0.25], kirava: [1.5, 0.25], charge: [0.7, 1], lanes2and3: [1.9, 0.9], lanes1and2: [1.1, 0.7], right7: [0.7, 0.35], exceptDisabled: [0.7, 0.35], electro: [0.7, 0.35], oblgov: [0.7, 0.35], lanesL_LS_SR: [1.45, 0.75], lanesL_LR_R: [1.5, 0.75], lanes3down: [1.5, 0.8], lanes2up: [1.2, 0.8], lanesL_LSR: [1, 0.7], lanesLS_R: [1, 0.7], lanesSSR: [1.45, 0.75], lanesLSR: [1.45, 0.75], lanesL_S: [0.95, 0.7], lanesS_SR: [0.95, 0.7], lanes3and2: [2.7, 0.8], down: [0.35, 0.7], toLeft: [0.7, 0.35], toRight: [0.7, 0.35], parkStep: [0.7, 0.35], v10: [0.45, 0.45], lanesLS: [1, 0.7], tramStop: [0.7, 1.05], keepRightYellow: [0.85, 0.85], stripes: [0.35, 1.05], uturn: [0.7, 0.7], m150: [0.7, 0.35], up20: [0.35, 0.7], up30: [0.35, 0.7], exceptDiplomats: [0.7, 0.4], exceptRdkp: [0.7, 0.35], sight: [0.7, 1], zone200: [0.7, 0.35], deadEnd: [0.7, 0.7], main: [1, 1], give: [0.9, 0.9], giveYellow: [1.05, 1.05], arrows: [0.35, 0.7], hours: [0.7, 0.35], photo: [0.7, 0.35], left70: [0.7, 0.35], m30: [0.7, 0.35], m80: [0.7, 0.35], bus: [0.7, 1], busLane: [0.7, 0.75], lanes: [1.4, 0.75], children: [0.9, 0.9], bike: [0.9, 0.9], zone400: [0.7, 0.45], walkRight: [0.7, 0.35], walkLeft: [0.7, 0.35], parkSK: [0.7, 0.5], workHours: [0.7, 0.35], lanesBoth: [1.57, 0.75], lanesTwo: [0.95, 0.75], bump: [0.9, 0.9], narrowBoth: [0.9, 0.9], narrow: [0.9, 0.9], across: [0.7, 0.35], lanesKozlova: [1.5, 0.75], crossYellow: [1, 1], crossYellowLeft: [1, 1], halt: [0.8, 0.8], keepBoth: [0.6, 0.6], lanesTurn: [0.97, 0.72], tee: [1.6, 0.4], parkWay: [0.7, 0.45], parkInfo: [0.95, 1.2] };
/** Красный и синий — те же, что в готовых рисунках с Викисклада: рисованные щитки рядом с ними не должны отличаться. */
const RED = '#ff0000', BLUE = '#0d69e1', INK = '#111';
const poly = (c: CanvasRenderingContext2D, pts: number[][]) => { c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.fill(); };
const disc = (c: CanvasRenderingContext2D, fill: string, ring?: string) => { c.fillStyle = fill; c.beginPath(); c.arc(64, 64, 60, 0, 7); c.fill(); if (ring) { c.strokeStyle = ring; c.lineWidth = 13; c.beginPath(); c.arc(64, 64, 53, 0, 7); c.stroke(); } };
const board = (c: CanvasRenderingContext2D, fill: string, edge: string) => { c.fillStyle = edge; c.fillRect(3, 3, 122, 122); c.fillStyle = fill; c.fillRect(8, 8, 112, 112); };
/** Щиток «Направление движения по полосам»: стрелки слева направо, между полосами прерывистая. */
const laneBoard = (c: CanvasRenderingContext2D, moves: Move[]) => {
  board(c, BLUE, '#fff'); c.fillStyle = '#fff'; const w = 112 / moves.length;
  moves.forEach((m, i) => { for (const pts of arrow(m)) poly(c, pts.map(([a, o]) => [8 + w * (i + 0.5) + (o * w) / 2.9, 66 - a * 17])); if (i) for (let y = 16; y < 112; y += 22) c.fillRect(8 + w * i - 1.5, y, 3, 13); });
};
/** Надпись на щитке, который вдвое шире высоты: рисуется растянутой по высоте, на щитке встаёт в меру. */
const words = (c: CanvasRenderingContext2D, t: string, px: number, x = 64) => { c.save(); c.translate(x, 68); c.scale(1, 2); c.fillStyle = INK; c.font = `bold ${px}px Arial, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(t, 0, 0); c.restore(); };
/** Табличка 7.6.9 (k = 1) или зеркальная 7.6.18 (k = -1): машина сбоку целиком на ступеньке тротуара, капотом от дороги. */
const onWalk = (c: CanvasRenderingContext2D, k: 1 | -1) => {
  board(c, '#fff', INK); const X = (x: number) => 64 + k * x; c.fillStyle = INK;
  poly(c, [[X(-22), 96], [X(56), 96], [X(56), 120], [X(-22), 120]]); poly(c, [[X(-56), 112], [X(-22), 112], [X(-22), 120], [X(-56), 120]]);
  poly(c, [[X(-20), 58], [X(-10), 30], [X(16), 30], [X(28), 56], [X(44), 64], [X(44), 82], [X(-20), 82]]);
  for (const x of [-8, 32]) { c.beginPath(); c.ellipse(X(x), 82, 7, 14, 0, 0, 7); c.fill(); }
  c.fillStyle = '#fff'; poly(c, [[X(-13), 56], [X(-6), 36], [X(2), 36], [X(2), 56]]); poly(c, [[X(5), 56], [X(5), 36], [X(13), 36], [X(21), 56]]);
};
const triangle = (c: CanvasRenderingContext2D, k: number, down: boolean) => { const y = (v: number) => (down ? v : 128 - v); c.lineJoin = 'round'; c.fillStyle = '#fff'; c.strokeStyle = RED; c.lineWidth = 14 * k; const u = (v: number) => 64 + (v - 64) * k; c.beginPath(); c.moveTo(u(12), y(u(18))); c.lineTo(u(116), y(u(18))); c.lineTo(u(64), y(u(108))); c.closePath(); c.fill(); c.stroke(); };
const busBody = (c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) => { c.fillStyle = INK; c.fillRect(x, y, w, h); c.fillStyle = '#fff'; for (let i = 0; i < 4; i++) c.fillRect(x + w * (0.07 + i * 0.23), y + h * 0.15, w * 0.17, h * 0.35); c.fillStyle = INK; for (const u of [0.22, 0.78]) { c.beginPath(); c.arc(x + w * u, y + h, h * 0.2, 0, 7); c.fill(); } };
/** Табличка «↑ n м»: до какого места действует знак. */
const upTo = (c: CanvasRenderingContext2D, n: string) => { board(c, '#fff', INK); c.fillStyle = INK; c.fillRect(54, 26, 20, 26); poly(c, [[64, 12], [94, 32], [34, 32]]); c.save(); c.translate(64, 0); c.scale(2, 1); c.font = 'bold 34px Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(n, 0, 74); c.font = 'bold 26px Arial, sans-serif'; c.fillText('м', 0, 104); c.restore(); };
const flip = (c: CanvasRenderingContext2D) => { c.translate(128, 0); c.scale(-1, 1); };
/** Пешеходная и велосипедная дорожка с разделением. */
const path = (c: CanvasRenderingContext2D) => { disc(c, '#fff'); c.fillStyle = BLUE; c.beginPath(); c.arc(64, 64, 57, 0, 7); c.fill(); c.fillStyle = c.strokeStyle = '#fff'; c.fillRect(61, 14, 6, 100); c.lineWidth = 6; c.beginPath(); c.arc(38, 40, 6, 0, 7); c.fill(); c.beginPath(); c.moveTo(38, 48); c.lineTo(38, 66); c.lineTo(30, 86); c.moveTo(38, 66); c.lineTo(47, 86); c.stroke(); c.lineWidth = 4; for (const y of [48, 80]) { c.beginPath(); c.arc(88, y, 9, 0, 7); c.stroke(); } c.beginPath(); c.moveTo(88, 48); c.lineTo(88, 80); c.stroke(); };
/** Та же дорожка с другой стороны: велосипед слева, пешеход справа. */
const mirrored = (c: CanvasRenderingContext2D) => { c.save(); c.translate(128, 0); c.scale(-1, 1); path(c); c.restore(); };
const slash = (c: CanvasRenderingContext2D) => { c.strokeStyle = RED; c.lineWidth = 12; c.beginPath(); c.moveTo(24, 104); c.lineTo(104, 24); c.stroke(); };
/** «Объезд препятствия справа»: k — доля круга от щитка. */
const keep = (c: CanvasRenderingContext2D, k: number) => { c.save(); c.translate(64, 64); c.scale(k, k); c.fillStyle = '#fff'; c.beginPath(); c.arc(0, 0, 61, 0, 7); c.fill(); c.fillStyle = BLUE; c.beginPath(); c.arc(0, 0, 57, 0, 7); c.fill(); c.rotate(Math.PI / 4); c.fillStyle = '#fff'; c.fillRect(-42, -7, 56, 14); poly(c, [[12, -22], [44, 0], [12, 22]]); c.restore(); };
/** Указатель улицы: щит вшестеро шире высоты, буквы рисуются узкими и на щите встают в меру; way — где стрелка: слева, справа, с обеих сторон вверх. */
const street = (c: CanvasRenderingContext2D, name: string, way: 'left' | 'right' | 'up' | 'sides' | '') => {
  c.fillStyle = INK; c.fillRect(0, 0, 128, 128); c.fillStyle = '#fff'; c.fillRect(1, 7, 126, 114); c.fillStyle = INK;
  for (const w of way === 'sides' ? ['left', 'right'] : [way]) if (w === 'left' || w === 'right') { c.save(); if (w === 'right') { c.translate(128, 0); c.scale(-1, 1); } c.fillRect(8, 56, 11, 16); poly(c, [[4, 64], [11, 30], [11, 98]]); c.restore(); }
  if (way === 'up') for (const x of [10, 118]) { c.fillRect(x - 1.5, 50, 3, 50); poly(c, [[x, 22], [x + 6, 62], [x - 6, 62]]); }
  c.save(); c.translate(64, 68); c.scale(1, 6); c.font = 'bold 13px Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(name, 0, 0, way === 'sides' ? 84 : 92); c.restore();
};
/** «Направление главной дороги»: главная — толстая ломаная через середину, остальные примыкания тонкие. */
const bend = (c: CanvasRenderingContext2D, wide: V2[], thin: V2[]) => { board(c, '#fff', INK); c.strokeStyle = INK; for (const [ends, w] of [[thin, 5], [wide, 14]] as const) { c.lineWidth = w; c.beginPath(); for (const [x, y] of ends) { c.moveTo(64, 64); c.lineTo(x, y); } c.stroke(); } c.fillStyle = INK; c.beginPath(); c.arc(64, 64, 7, 0, 7); c.fill(); };
const N: V2 = [64, 10], E: V2 = [118, 64], S: V2 = [64, 118], W: V2 = [10, 64];
/** «Направление движения по полосам» со встречными: стрелки слева направо, true — к водителю; после встречных сплошная. */
const bothWays = (c: CanvasRenderingContext2D, down: number, up: number) => {
  board(c, BLUE, '#fff'); c.fillStyle = '#fff'; const n = down + up, w = 112 / n;
  for (let i = 0; i < n; i++) { const x = 8 + w * (i + 0.5), y = (v: number) => (i >= down ? v : 128 - v), k = Math.min(1, w / 30); poly(c, [[x, y(20)], [x + 10 * k, y(50)], [x - 10 * k, y(50)]]); poly(c, [[x - 3.5 * k, y(48)], [x + 3.5 * k, y(48)], [x + 3.5 * k, y(108)], [x - 3.5 * k, y(108)]]); if (i === down) c.fillRect(8 + w * i - 2, 8, 3, 112); else if (i) for (let q = 16; q < 112; q += 22) c.fillRect(8 + w * i - 1, q, 2, 13); }
};
/** Табличка «вдоль бордюра»: машина сзади на дороге, рядом ступенька тротуара; k = 1 — тротуар справа, −1 — слева. */
const byKerb = (c: CanvasRenderingContext2D, k: 1 | -1) => {
  board(c, '#fff', INK); const X = (x: number) => 64 + k * x; c.fillStyle = INK; poly(c, [[X(-56), 112], [X(22), 112], [X(22), 98], [X(56), 98], [X(56), 120], [X(-56), 120]]);
  poly(c, [[X(-42), 60], [X(-36), 24], [X(2), 24], [X(8), 60]]); poly(c, [[X(-46), 58], [X(12), 58], [X(12), 92], [X(-46), 92]]); for (const x of [-42, 0]) poly(c, [[X(x), 90], [X(x + 8), 90], [X(x + 8), 110], [X(x), 110]]);
  c.fillStyle = '#fff'; poly(c, [[X(-36), 56], [X(-32), 30], [X(-2), 30], [X(2), 56]]);
};
/** Сине-оранжевая картинка «высаджвай + праязджай»: машина и ребёнок. */
const kissArt = (c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) => {
  c.save(); c.translate(x, y); c.scale(w / 100, h / 100); c.fillStyle = '#1c4f9c'; c.fillRect(0, 0, 100, 100); c.fillStyle = '#e8622a'; poly(c, [[56, 0], [100, 0], [100, 100], [34, 100]]);
  c.fillStyle = '#fff'; poly(c, [[10, 62], [16, 42], [38, 42], [44, 62]]); c.fillRect(7, 60, 40, 18); c.fillRect(10, 76, 7, 8); c.fillRect(36, 76, 7, 8); c.fillStyle = '#1c4f9c'; poly(c, [[16, 60], [20, 47], [34, 47], [38, 60]]);
  c.fillStyle = c.strokeStyle = '#fff'; c.lineWidth = 6; c.lineCap = 'round'; c.beginPath(); c.arc(74, 36, 7, 0, 7); c.fill(); c.beginPath(); c.moveTo(74, 48); c.lineTo(74, 66); c.lineTo(68, 84); c.moveTo(74, 66); c.lineTo(80, 84); c.moveTo(60, 60); c.lineTo(74, 50); c.lineTo(86, 42); c.stroke(); c.restore();
};
/** Строки на щите: сжаты по высоте под его пропорции (k — во сколько раз щит выше ширины). */
const lines = (c: CanvasRenderingContext2D, rows: string[], y: number, step: number, px: number, k: number, color: string) => { c.save(); c.scale(1, 1 / k); c.fillStyle = color; c.font = `bold ${px}px Arial, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; rows.forEach((r, i) => c.fillText(r, 64, (y + i * step) * k, 108)); c.restore(); };
const DRAW: Record<Kind, (c: CanvasRenderingContext2D) => void> = {
  parkSide: (c) => byKerb(c, 1), parkSideLeft: (c) => byKerb(c, -1),
  kiss: (c) => { board(c, '#fff', '#1c4f9c'); kissArt(c, 10, 10, 108, 84); lines(c, ['высаджвай +', 'праязджай'], 102, 12, 14, 1.25, '#1c4f9c'); },
  kissHours: (c) => { board(c, '#f3dc3a', INK); lines(c, ['Зона парковки', 'для посадки-', 'высадки детей', '7:30–8:30', '17:00–19:00'], 24, 20, 15, 1, INK); },
  kissLanes: (c) => {
    board(c, '#fff', INK); c.save(); c.translate(12, 12); c.scale(0.34, 0.25); disc(c, BLUE, RED); c.strokeStyle = RED; c.lineWidth = 12; for (const a of [28, 100]) { c.beginPath(); c.moveTo(a, 28); c.lineTo(128 - a, 100); c.stroke(); } c.restore(); kissArt(c, 68, 12, 46, 36);
    c.strokeStyle = c.fillStyle = INK; c.lineWidth = 4; c.beginPath(); c.moveTo(34, 116); c.lineTo(34, 64); c.moveTo(34, 104); c.lineTo(66, 84); c.lineTo(92, 84); c.lineTo(92, 64); c.stroke(); for (const x of [34, 92]) poly(c, [[x, 52], [x + 8, 66], [x - 8, 66]]);
  },
  weekend: (c) => { board(c, '#fff', INK); lines(c, ['20:00 пятница –', '8:00 понедельник'], 42, 44, 22, 0.57, INK); },
  exceptSpecial: (c) => { board(c, BLUE, '#fff'); lines(c, ['Апрача', 'спецыяльнага', 'аўтатранспарту'], 30, 34, 18, 0.57, '#fff'); },
  zone150: (c) => { board(c, '#fff', INK); words(c, '150 м', 21); for (const x of [18, 110]) { c.fillStyle = INK; c.fillRect(x - 3, 44, 6, 62); poly(c, [[x, 16], [x + 10, 48], [x - 10, 48]]); } },
  zone250: (c) => { board(c, '#fff', INK); words(c, '250 м', 21); for (const x of [18, 110]) { c.fillStyle = INK; c.fillRect(x - 3, 44, 6, 62); poly(c, [[x, 16], [x + 10, 48], [x - 10, 48]]); } },
  zone130: (c) => { board(c, '#fff', INK); words(c, '130 м', 21); for (const x of [18, 110]) { c.fillStyle = INK; c.fillRect(x - 3, 44, 6, 62); poly(c, [[x, 16], [x + 10, 48], [x - 10, 48]]); } },
  v50: (c) => { disc(c, '#fff', RED); c.fillStyle = INK; c.font = 'bold 56px Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('50', 64, 68); },
  up10: (c) => { triangle(c, 1, false); c.fillStyle = INK; poly(c, [[34, 100], [94, 100], [94, 74]]); c.save(); c.translate(60, 74); c.rotate(-0.42); c.font = 'bold 19px Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('10%', 0, 0); c.restore(); },
  noUturn: (c) => { disc(c, '#fff', RED); c.strokeStyle = c.fillStyle = INK; c.lineWidth = 11; c.beginPath(); c.moveTo(80, 98); c.lineTo(80, 54); c.arc(64, 54, 16, 0, Math.PI, true); c.lineTo(48, 72); c.stroke(); poly(c, [[34, 70], [62, 70], [48, 96]]); c.strokeStyle = RED; c.lineWidth = 11; c.beginPath(); c.moveTo(27, 27); c.lineTo(101, 101); c.stroke(); },
  noScooter: (c) => {
    disc(c, '#fff', RED); c.strokeStyle = c.fillStyle = INK; c.lineWidth = 5; c.lineCap = 'round'; c.beginPath(); c.arc(56, 32, 6, 0, 7); c.fill();
    c.beginPath(); c.moveTo(55, 42); c.lineTo(52, 66); c.lineTo(56, 88); c.moveTo(56, 48); c.lineTo(76, 54); c.moveTo(42, 90); c.lineTo(76, 90); c.lineTo(82, 48); c.lineTo(74, 48); c.stroke(); for (const x of [40, 82]) { c.beginPath(); c.arc(x, 95, 5, 0, 7); c.stroke(); }
    c.strokeStyle = RED; c.lineWidth = 9; c.beginPath(); c.moveTo(27, 27); c.lineTo(101, 101); c.stroke();
  },
  mainLeft: (c) => bend(c, [S, W], [N, E]), mainRight: (c) => bend(c, [S, E], [N, W]), mainAheadRight: (c) => bend(c, [N, E], [S, W]), mainAheadLeft: (c) => bend(c, [N, W], [S, E]),
  charge: (c) => {
    board(c, BLUE, '#fff'); c.fillStyle = '#fff'; c.fillRect(20, 16, 88, 72); c.fillStyle = c.strokeStyle = '#1d7a45'; c.fillRect(64, 28, 30, 50); c.fillStyle = '#fff'; c.fillRect(70, 33, 18, 14); c.fillStyle = '#1d7a45';
    c.lineWidth = 4; c.beginPath(); c.moveTo(64, 70); c.bezierCurveTo(44, 84, 56, 50, 38, 52); c.stroke(); c.fillRect(31, 36, 14, 12); c.fillRect(33, 28, 3, 8); c.fillRect(40, 28, 3, 8);
  },
  onePlace: (c) => { board(c, '#fff', INK); words(c, '1 месца', 24); }, m200: (c) => { board(c, '#fff', INK); words(c, '200 м', 34); },
  paid: (c) => { board(c, '#fff', INK); c.save(); c.scale(1, 2); c.strokeStyle = c.fillStyle = INK; c.lineWidth = 1.8; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = 'bold 15px Arial, sans-serif'; for (const [i, t] of ['10', '15', '20'].entries()) { const x = 34 + i * 30; c.beginPath(); c.arc(x, 32, 13 + i * 1.5, 0, 7); c.stroke(); c.fillText(t, x, 33); } c.restore(); },
  noCrossing: (c) => { board(c, '#fff', INK); c.fillStyle = INK; c.textAlign = 'center'; c.textBaseline = 'middle'; c.save(); c.scale(1, 1.4); c.font = 'bold 24px Arial, sans-serif'; c.fillText('Перехода', 64, 30, 104); c.font = 'bold 27px Arial, sans-serif'; c.fillText('НЕТ!', 64, 62); c.restore(); },
  kupalyLeft: (c) => street(c, 'вул. КУПАЛЫ', 'left'), kupalyAhead: (c) => street(c, 'вул. КУПАЛЫ', 'up'), kiravaRight: (c) => street(c, 'вул. КІРАВА', 'right'), kirava: (c) => street(c, 'вул. КІРАВА', ''), kiravaLeft: (c) => street(c, 'вул. КІРАВА', 'left'),
  shared: (c) => { disc(c, '#fff'); c.fillStyle = BLUE; c.beginPath(); c.arc(64, 64, 57, 0, 7); c.fill(); c.fillStyle = c.strokeStyle = '#fff'; c.lineWidth = 6; c.beginPath(); c.arc(64, 21, 6, 0, 7); c.fill(); c.beginPath(); c.moveTo(64, 30); c.lineTo(63, 48); c.lineTo(52, 70); c.moveTo(63, 48); c.lineTo(76, 70); c.moveTo(50, 46); c.lineTo(63, 34); c.lineTo(78, 46); c.stroke(); c.lineWidth = 4; for (const x of [48, 80]) { c.beginPath(); c.arc(x, 96, 11, 0, 7); c.stroke(); } c.beginPath(); c.moveTo(48, 96); c.lineTo(57, 82); c.lineTo(74, 82); c.lineTo(63, 96); c.lineTo(48, 96); c.moveTo(80, 96); c.lineTo(72, 76); c.stroke(); },
  lanes2and3: (c) => bothWays(c, 2, 3), lanes1and2: (c) => bothWays(c, 1, 2), lanes2and2: (c) => bothWays(c, 2, 2),
  niezalAhead: (c) => street(c, 'пр-т НЕЗАЛЕЖНАСЦІ', 'up'), yaKupalySides: (c) => street(c, 'вул. Я.КУПАЛЫ', 'sides'),
  pashkevichLeft: (c) => street(c, 'вул. ПАШКЕВІЧ', 'left'), kuybyshevaAhead: (c) => street(c, 'вул. КУЙБЫШАВА', 'up'), kamunSides: (c) => street(c, 'вул. КАМУНІСТЫЧНАЯ', 'sides'),
  hours7: (c) => { board(c, '#fff', INK); words(c, '7⁰⁰–20⁰⁰', 24); }, hours8: (c) => { board(c, '#fff', INK); words(c, '8⁰⁰–20⁰⁰', 24); }, hours6: (c) => { board(c, '#fff', INK); words(c, '6⁰⁰–23⁰⁰', 24); }, carOnly: (c) => { board(c, '#fff', INK); c.fillStyle = INK; c.fillRect(22, 58, 84, 30); poly(c, [[36, 60], [52, 28], [88, 28], [98, 60]]); c.fillStyle = '#fff'; poly(c, [[46, 56], [56, 36], [66, 36], [66, 56]]); poly(c, [[72, 56], [72, 36], [84, 36], [90, 56]]); c.fillStyle = INK; for (const x of [40, 88]) { c.beginPath(); c.ellipse(x, 90, 9, 16, 0, 0, 7); c.fill(); } },
  turnLeft: (c) => { disc(c, '#fff'); c.fillStyle = BLUE; c.beginPath(); c.arc(64, 64, 57, 0, 7); c.fill(); c.fillStyle = '#fff'; c.fillRect(72, 46, 14, 54); c.fillRect(48, 46, 38, 14); poly(c, [[20, 53], [52, 32], [52, 74]]); },
  hours21: (c) => { board(c, '#fff', INK); words(c, '7⁰⁰–21⁰⁰', 24); },
  // щит веером: красная кайма, жёлтое поле, надпись дугой, девочка и мальчик
  school: (c) => {
    const fan = (k: number) => { c.beginPath(); c.moveTo(64 - 34 * k, 64 + 60 * k); c.lineTo(64 - 60 * k, 64 - 32 * k); c.quadraticCurveTo(64, 64 - 88 * k, 64 + 60 * k, 64 - 32 * k); c.lineTo(64 + 34 * k, 64 + 60 * k); c.closePath(); c.fill(); };
    c.fillStyle = RED; fan(1); c.fillStyle = '#e6ee1e'; fan(0.87); c.fillStyle = INK; c.font = 'bold 21px Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    [...'ШКОЛА'].forEach((t, i) => { const a = (i - 2) * 0.24; c.save(); c.translate(64 + Math.sin(a) * 76, 110 - Math.cos(a) * 76); c.rotate(a); c.fillText(t, 0, 0); c.restore(); });
    const face = (x: number, y: number, hair: string) => { c.fillStyle = hair; c.beginPath(); c.arc(x, y - 2, 12, 0, 7); c.fill(); c.fillStyle = '#f3d9c4'; c.beginPath(); c.arc(x, y + 2, 9.5, 0, 7); c.fill(); };
    c.fillStyle = '#8c2f1c'; poly(c, [[36, 84], [64, 84], [62, 114], [42, 114]]); c.fillStyle = '#fff'; poly(c, [[42, 90], [58, 90], [60, 114], [44, 114]]); face(50, 70, '#e08a2a'); c.fillStyle = '#e08a2a'; for (const x of [36, 64]) { c.beginPath(); c.arc(x, 76, 5, 0, 7); c.fill(); }
    c.fillStyle = '#2a55b0'; poly(c, [[66, 104], [92, 104], [88, 114], [66, 114]]); face(79, 92, INK);
  },
  main: (c) => c.drawImage(mainRoadSign().image as HTMLCanvasElement, 0, 0), ahead: (c) => c.drawImage(aheadRightSign().image as HTMLCanvasElement, 0, 0),
  tramStop: (c) => { board(c, BLUE, '#fff'); c.fillStyle = '#fff'; c.fillRect(18, 16, 92, 72); c.fillStyle = INK; c.fillRect(28, 46, 72, 22); c.fillRect(34, 72, 60, 5); c.fillRect(62, 34, 4, 12); c.fillRect(48, 30, 32, 4); c.fillStyle = '#fff'; for (let i = 0; i < 5; i++) c.fillRect(32 + i * 13.5, 50, 10, 9); },
  keepLeft: (c) => { flip(c); keep(c, 1); }, keepRight: (c) => keep(c, 1), keepRightYellow: (c) => { disc(c, '#c9f01c'); if (!signArt(c, 'keepRight', 10, 10, 108)) keep(c, 0.84); },
  stripes: (c) => { c.fillStyle = '#fff'; c.fillRect(0, 0, 128, 128); c.fillStyle = INK; for (let y = -30; y < 128; y += 40) poly(c, [[0, y], [128, y + 32], [128, y + 52], [0, y + 20]]); },
  uturn: (c) => { board(c, BLUE, '#fff'); c.strokeStyle = c.fillStyle = '#fff'; c.lineWidth = 14; c.beginPath(); c.moveTo(86, 104); c.lineTo(86, 52); c.arc(64, 52, 22, 0, Math.PI, true); c.lineTo(42, 74); c.stroke(); poly(c, [[24, 70], [60, 70], [42, 102]]); },
  m150: (c) => { board(c, '#fff', INK); words(c, '150 м', 34); },
  up20: (c) => upTo(c, '20'), up30: (c) => upTo(c, '30'),
  give: (c) => triangle(c, 1, true),
  giveYellow: (c) => { board(c, '#f2c230', '#f2c230'); if (!signArt(c, 'give', 14, 14, 100)) triangle(c, 0.78, true); },
  // Табличка «Направление главной дороги»: главная — само кольцо, четыре примыкания тонкие
  ring: (c) => { board(c, '#fff', INK); c.fillStyle = '#fff'; c.fillRect(6, 6, 116, 116); c.strokeStyle = INK; c.lineWidth = 5; for (const [a, b, d, e] of [[64, 8, 64, 34], [64, 94, 64, 120], [8, 64, 34, 64], [94, 64, 120, 64]]) { c.beginPath(); c.moveTo(a, b); c.lineTo(d, e); c.stroke(); } c.lineWidth = 13; c.beginPath(); c.arc(64, 64, 27, 0, 7); c.stroke(); },
  round: (c) => { disc(c, '#fff'); c.fillStyle = BLUE; c.beginPath(); c.arc(64, 64, 57, 0, 7); c.fill(); c.strokeStyle = c.fillStyle = '#fff'; c.lineWidth = 11; for (let k = 0; k < 3; k++) { const a = (k * Math.PI * 2) / 3, b = a - 1.35, x = 64 + Math.cos(b) * 32, y = 64 + Math.sin(b) * 32, t = b - Math.PI / 2; c.beginPath(); c.arc(64, 64, 32, a, b, true); c.stroke(); poly(c, [[x + Math.cos(t) * 18, y + Math.sin(t) * 18], [x + Math.cos(b) * 15, y + Math.sin(b) * 15], [x - Math.cos(b) * 15, y - Math.sin(b) * 15]]); } },
  cross: walker,
  crossYellow: (c) => { board(c, '#d6ec1f', '#d6ec1f'); c.translate(16, 16); c.scale(0.75, 0.75); if (!signArt(c, 'cross')) walker(c); },
  crossLeft: (c) => { flip(c); walker(c); },
  crossYellowLeft: (c) => { flip(c); DRAW.crossYellow(c); },
  narrow: (c) => { triangle(c, 1, false); c.strokeStyle = INK; c.lineWidth = 7; c.beginPath(); c.moveTo(50, 100); c.lineTo(50, 52); c.moveTo(82, 100); c.lineTo(82, 86); c.lineTo(70, 70); c.lineTo(70, 52); c.stroke(); },
  noPark: (c) => { disc(c, BLUE, RED); c.strokeStyle = RED; c.lineWidth = 12; c.beginPath(); c.moveTo(28, 28); c.lineTo(100, 100); c.stroke(); },
  stop: (c) => { disc(c, BLUE, RED); c.strokeStyle = RED; c.lineWidth = 12; c.beginPath(); c.moveTo(28, 28); c.lineTo(100, 100); c.moveTo(100, 28); c.lineTo(28, 100); c.stroke(); },
  arrows: (c) => { board(c, '#fff', INK); c.fillStyle = INK; c.fillRect(54, 40, 20, 48); poly(c, [[64, 14], [98, 44], [30, 44]]); poly(c, [[64, 114], [98, 84], [30, 84]]); },
  bus: (c) => { board(c, BLUE, '#fff'); c.fillStyle = '#fff'; c.fillRect(18, 18, 92, 66); busBody(c, 28, 36, 72, 26); },
  busLane: (c) => { board(c, BLUE, '#fff'); c.fillStyle = '#fff'; c.fillRect(58, 34, 12, 26); poly(c, [[64, 12], [84, 38], [44, 38]]); c.fillRect(42, 66, 44, 44); c.fillStyle = BLUE; c.fillRect(48, 72, 32, 18); c.fillStyle = '#fff'; c.fillRect(46, 110, 8, 6); c.fillRect(74, 110, 8, 6); },
  photo: (c) => { board(c, '#f2b61c', INK); c.fillStyle = INK; c.fillRect(30, 34, 68, 66); c.fillRect(48, 20, 32, 20); c.fillStyle = '#f2b61c'; c.beginPath(); c.ellipse(64, 68, 14, 25, 0, 0, 7); c.fill(); c.fillStyle = INK; c.beginPath(); c.ellipse(64, 68, 7, 13, 0, 0, 7); c.fill(); },
  moto: (c) => { disc(c, '#fff', RED); c.strokeStyle = c.fillStyle = INK; c.lineWidth = 5; for (const x of [42, 88]) { c.beginPath(); c.arc(x, 76, 11, 0, 7); c.stroke(); } poly(c, [[34, 58], [62, 56], [82, 50], [80, 66], [66, 78], [52, 78]]); c.beginPath(); c.moveTo(88, 76); c.lineTo(77, 44); c.lineTo(68, 44); c.stroke(); },
  hours: (c) => { board(c, '#fff', INK); words(c, '22⁰⁰–6⁰⁰', 24); },
  m30: (c) => { board(c, '#fff', INK); words(c, '30 м', 38); }, m80: (c) => { board(c, '#fff', INK); words(c, '80 м', 38); },
  left70: (c) => { board(c, '#fff', INK); words(c, '70 м', 28, 82); c.fillStyle = INK; c.fillRect(28, 60, 18, 12); poly(c, [[14, 66], [31, 38], [31, 94]]); },
  // «Направление поворота» на светоотражающем жёлто-зелёном поле
  left: (c) => { board(c, RED, '#c9f01c'); c.fillStyle = '#c9f01c'; c.fillRect(3, 3, 122, 14); c.fillRect(3, 111, 122, 14); c.fillRect(3, 3, 14, 122); c.fillRect(111, 3, 14, 122); c.fillStyle = '#fff'; poly(c, [[68, 17], [100, 17], [56, 64], [100, 111], [68, 111], [24, 64]]); },
  children: (c) => { triangle(c, 1, false); c.strokeStyle = c.fillStyle = INK; c.lineCap = 'round'; for (const [x, y, k] of [[53, 72, 0.85], [76, 66, 1]]) { const u = (a: number, b: number): [number, number] => [x + a * k, y + b * k]; c.beginPath(); c.arc(...u(-3, -11), 4 * k, 0, 7); c.fill(); c.lineWidth = 5 * k; c.beginPath(); c.moveTo(...u(-1, -5)); c.lineTo(...u(3, 9)); c.lineTo(...u(-6, 17)); c.lineTo(...u(-7, 26)); c.moveTo(...u(3, 9)); c.lineTo(...u(13, 14)); c.lineTo(...u(18, 23)); c.stroke(); c.lineWidth = 3.5 * k; c.beginPath(); c.moveTo(...u(-12, 5)); c.lineTo(...u(-1, -2)); c.lineTo(...u(11, 0)); c.stroke(); } c.lineCap = 'butt'; },
  down: (c) => { board(c, '#fff', INK); c.fillStyle = INK; c.fillRect(54, 16, 20, 62); poly(c, [[64, 114], [98, 74], [30, 74]]); },
  noTruck15: (c) => { DRAW.noTruck(c); c.fillStyle = INK; c.fillRect(28, 38, 44, 30); c.fillStyle = '#fff'; c.font = 'bold 20px Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('1,5т', 50, 55, 38); },
  toLeft: (c) => { board(c, '#fff', INK); c.fillStyle = INK; c.fillRect(42, 56, 74, 16); poly(c, [[12, 64], [46, 32], [46, 96]]); }, toRight: (c) => { flip(c); DRAW.toLeft(c); },
  deadEndRight: (c) => { board(c, BLUE, '#fff'); c.fillStyle = '#fff'; c.fillRect(34, 8, 14, 112); c.fillRect(48, 58, 24, 13); c.fillRect(70, 38, 24, 52); c.fillStyle = RED; c.fillRect(75, 43, 14, 42); },
  parkStep: (c) => { board(c, '#fff', INK); c.fillStyle = INK; c.fillRect(58, 98, 62, 22); c.fillRect(8, 112, 50, 8); poly(c, [[70, 58], [75, 28], [103, 28], [108, 58]]); c.fillRect(66, 56, 46, 30); c.fillRect(68, 84, 9, 14); c.fillRect(101, 84, 9, 14); c.fillStyle = '#fff'; poly(c, [[75, 56], [79, 35], [99, 35], [103, 56]]); },
  v10: (c) => { disc(c, '#fff', RED); c.fillStyle = INK; c.font = 'bold 56px Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('10', 64, 68); },
  lanesSSR: (c) => laneBoard(c, ['S', 'S', 'R']), lanesLSR: (c) => laneBoard(c, ['L', 'S', 'SR']), lanesL_S: (c) => laneBoard(c, ['L', 'S']), lanesS_SR: (c) => laneBoard(c, ['S', 'SR']),
  lanesL_S_SR: (c) => laneBoard(c, ['L', 'S', 'SR']), bahdanovichaAhead: (c) => street(c, 'вул. БАГДАНОВІЧА', 'up'), starazhouskayaRight: (c) => street(c, 'вул. СТАРАЖОЎСКАЯ', 'right'),
  lanesL_LSR: (c) => laneBoard(c, ['L', 'LSR']), lanesLS_R: (c) => laneBoard(c, ['LS', 'R']),
  lanesS_R: (c) => laneBoard(c, ['S', 'R']), lanesL_LS: (c) => laneBoard(c, ['L', 'LS']), lanesL_LS_R: (c) => laneBoard(c, ['L', 'LS', 'R']), niamihaLeft: (c) => street(c, 'вул. НЯМІГА', 'left'), kuybyshevaLeft: (c) => street(c, 'вул. КУЙБЫШАВА', 'left'), kuybyshevaRight: (c) => street(c, 'вул. КУЙБЫШАВА', 'right'),
  lanesL_LR_R: (c) => laneBoard(c, ['L', 'LR', 'R']),
  walkPath: (c) => { disc(c, '#fff'); c.fillStyle = BLUE; c.beginPath(); c.arc(64, 64, 57, 0, 7); c.fill(); c.fillStyle = c.strokeStyle = '#fff'; c.beginPath(); c.arc(66, 28, 8, 0, 7); c.fill(); c.lineWidth = 8; c.lineCap = 'round'; c.beginPath(); c.moveTo(64, 40); c.lineTo(62, 70); c.lineTo(48, 104); c.moveTo(62, 70); c.lineTo(80, 102); c.moveTo(64, 46); c.lineTo(46, 64); c.moveTo(66, 46); c.lineTo(82, 62); c.stroke(); },
  lanesL_LS_SR: (c) => laneBoard(c, ['L', 'LS', 'SR']), lanes3down: (c) => { c.translate(0, 128); c.scale(1, -1); laneBoard(c, ['S', 'S', 'S']); }, lanes2up: (c) => laneBoard(c, ['S', 'S']),
  straight: (c) => { disc(c, '#fff'); c.fillStyle = BLUE; c.beginPath(); c.arc(64, 64, 57, 0, 7); c.fill(); c.fillStyle = '#fff'; c.fillRect(57, 46, 14, 58); poly(c, [[64, 18], [84, 50], [44, 50]]); },
  noPed: (c) => {
    disc(c, '#fff', RED); c.fillStyle = c.strokeStyle = INK; c.lineWidth = 8; c.beginPath(); c.arc(64, 34, 7, 0, 7); c.fill();
    c.beginPath(); c.moveTo(64, 44); c.lineTo(64, 70); c.lineTo(50, 98); c.moveTo(64, 70); c.lineTo(78, 98); c.moveTo(50, 62); c.lineTo(64, 48); c.lineTo(78, 62); c.stroke();
    c.strokeStyle = RED; c.lineWidth = 9; c.beginPath(); c.moveTo(28, 28); c.lineTo(100, 100); c.stroke();
  },
  lanes3and2: (c) => {
    board(c, BLUE, '#fff'); c.fillStyle = '#fff';
    [15, 36, 57, 84, 109].forEach((x, i) => { const y = (v: number) => (i > 2 ? v : 128 - v); poly(c, [[x, y(20)], [x + 7, y(48)], [x - 7, y(48)]]); poly(c, [[x - 2.5, y(46)], [x + 2.5, y(46)], [x + 2.5, y(108)], [x - 2.5, y(108)]]); });
    c.fillRect(69, 8, 3, 112); for (const x of [25, 46, 96]) for (let y = 16; y < 112; y += 22) c.fillRect(x, y, 2, 13);
  },
  lanesLS: (c) => { board(c, BLUE, '#fff'); c.fillStyle = c.strokeStyle = '#fff'; (['LS', 'S'] as const).forEach((m, i) => { for (const pts of arrow(m)) poly(c, pts.map(([s, o]) => [40 + i * 50 + o * 22, 66 - s * 18])); }); c.lineWidth = 3; c.setLineDash([12, 8]); c.beginPath(); c.moveTo(66, 14); c.lineTo(66, 114); c.stroke(); c.setLineDash([]); },
  bike: (c) => { triangle(c, 1, false); c.strokeStyle = INK; c.lineWidth = 4; for (const x of [46, 82]) { c.beginPath(); c.arc(x, 88, 12, 0, 7); c.stroke(); } c.beginPath(); c.moveTo(46, 88); c.lineTo(56, 70); c.lineTo(75, 70); c.lineTo(63, 88); c.lineTo(46, 88); c.moveTo(63, 88); c.lineTo(54, 64); c.moveTo(49, 64); c.lineTo(59, 64); c.moveTo(82, 88); c.lineTo(73, 62); c.lineTo(80, 62); c.stroke(); },
  zone400: (c) => { board(c, '#fff', INK); words(c, '400 м', 21); for (const x of [18, 110]) { c.fillStyle = INK; c.fillRect(x - 3, 44, 6, 62); poly(c, [[x, 16], [x + 10, 48], [x - 10, 48]]); } },
  right7: (c) => { board(c, '#fff', INK); words(c, '7 м', 25, 38); c.fillStyle = INK; c.fillRect(66, 60, 26, 14); poly(c, [[114, 67], [88, 40], [88, 94]]); },
  exceptDisabled: (c) => {
    board(c, '#fff', INK); c.save(); c.scale(1, 2); c.fillStyle = c.strokeStyle = INK; c.lineWidth = 5; c.lineCap = 'round';
    c.beginPath(); c.arc(60, 13, 4.5, 0, 7); c.fill(); c.beginPath(); c.moveTo(60, 21); c.lineTo(61, 36); c.lineTo(73, 37); c.lineTo(78, 49); c.stroke();
    c.lineWidth = 3.5; c.beginPath(); c.arc(62, 42, 12, 0.5, 4.3); c.stroke(); c.strokeStyle = RED; c.lineWidth = 4; c.beginPath(); c.moveTo(24, 57); c.lineTo(104, 7); c.stroke(); c.restore();
  },
  electro: (c) => {
    board(c, '#fff', INK); c.save(); c.scale(1, 2); c.fillStyle = c.strokeStyle = INK;
    poly(c, [[20, 32], [32, 28], [40, 16], [66, 16], [76, 30], [78, 44], [20, 44]]); for (const x of [34, 64]) { c.beginPath(); c.arc(x, 45, 6.5, 0, 7); c.fill(); }
    c.fillStyle = '#fff'; poly(c, [[37, 28], [43, 19], [52, 19], [52, 28]]); poly(c, [[55, 28], [55, 19], [64, 19], [69, 28]]);
    c.lineWidth = 2.5; c.beginPath(); c.moveTo(78, 38); c.bezierCurveTo(90, 46, 86, 26, 97, 32); c.stroke(); c.fillStyle = INK; c.fillRect(96, 27, 9, 10); c.fillRect(105, 28, 7, 2.5); c.fillRect(105, 33.5, 7, 2.5); c.restore();
  },
  oblgov: (c) => { board(c, BLUE, '#fff'); c.save(); c.scale(1, 2); c.fillStyle = '#fff'; c.font = 'bold 12.5px Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; for (const [i, w] of ['Для', 'автотранспорта', 'Минского', 'облисполкома'].entries()) c.fillText(w, 64, 12.5 + i * 13.2, 106); c.restore(); },
  zone200: (c) => { board(c, '#fff', INK); words(c, '200 м', 21); for (const x of [18, 110]) { c.fillStyle = INK; c.fillRect(x - 3, 44, 6, 62); poly(c, [[x, 16], [x + 10, 48], [x - 10, 48]]); } },
  exceptMarksa38: (c) => { board(c, BLUE, '#fff'); c.save(); c.scale(1, 2); c.fillStyle = '#fff'; c.font = 'bold 10.5px Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; for (const [i, w] of ['Акрамя транспарту', 'супрацоўнікаў', 'адміністрацыйнага будынку', 'вул. К.Маркса 38'].entries()) c.fillText(w, 64, 13 + i * 13, 106); c.restore(); },
  turnRight: (c) => { flip(c); DRAW.turnLeft(c); },
  exceptGuests: (c) => { board(c, BLUE, '#fff'); c.save(); c.scale(1, 2); c.fillStyle = '#fff'; c.font = 'bold 15px Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; for (const [i, w] of ['Кроме', 'гостей отеля'].entries()) c.fillText(w, 64, 23 + i * 18, 106); c.restore(); },
  exceptRdkp: (c) => { board(c, BLUE, '#fff'); c.save(); c.scale(1, 2); c.fillStyle = '#fff'; c.font = 'bold 15px Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; for (const [i, w] of ['Кроме', 'а/транспорта', 'РДКП'].entries()) c.fillText(w, 64, 16 + i * 16, 108); c.restore(); },
  sight: (c) => {
    board(c, BLUE, '#fff'); c.fillStyle = '#fff'; c.fillRect(24, 16, 80, 66); c.strokeStyle = INK; c.lineWidth = 5; c.strokeRect(50, 36, 28, 26);
    for (const [x, y] of [[43, 31], [85, 31], [43, 67], [85, 67]]) { c.beginPath(); c.ellipse(x, y, 7, 6, 0, 0, 7); c.stroke(); }
    c.fillStyle = '#fff'; c.fillRect(28, 92, 72, 6); c.fillRect(36, 104, 56, 6);
  },
  lanesLR: (c) => { board(c, BLUE, '#fff'); c.strokeStyle = c.fillStyle = '#fff'; c.lineWidth = 13; c.beginPath(); c.moveTo(64, 116); c.lineTo(64, 78); for (const k of [-1, 1]) { c.moveTo(64, 82); c.quadraticCurveTo(64, 50, 64 + k * 26, 50); } c.stroke(); for (const k of [-1, 1]) poly(c, [[64 + k * 24, 28], [64 + k * 54, 50], [64 + k * 24, 72]]); },
  walkRight: (c) => onWalk(c, 1), walkLeft: (c) => onWalk(c, -1),
  parkSK: (c) => { board(c, BLUE, '#fff'); c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = 'bold 13px Arial, sans-serif'; ['ДЛЯ', 'А/ТРАНСПОРТА', 'РАБОТНИКОВ', 'СЛЕДСТВЕННОГО', 'КОМИТЕТА', 'РЕСПУБЛИКИ', 'БЕЛАРУСЬ'].forEach((t, i) => c.fillText(t, 64, 19 + i * 15, 104)); },
  workHours: (c) => { board(c, '#fff', INK); c.strokeStyle = INK; c.lineWidth = 5; for (const k of [-1, 1]) { c.beginPath(); c.moveTo(64 - k * 11, 58); c.lineTo(64 + k * 8, 20); c.stroke(); c.beginPath(); c.moveTo(64 + k * 2, 14); c.lineTo(64 + k * 14, 28); c.stroke(); } c.save(); c.translate(64, 90); c.scale(1, 1.6); c.fillStyle = INK; c.font = 'bold 24px Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('7.00–19.00', 0, 0, 104); c.restore(); },
  lanesBoth: (c) => { board(c, BLUE, '#fff'); c.fillStyle = c.strokeStyle = '#fff'; for (const [x, k] of [[24, -1], [62, -1], [104, 1]]) { const y = (v: number) => (k > 0 ? v : 128 - v); poly(c, [[x, y(22)], [x + 11, y(50)], [x - 11, y(50)]]); poly(c, [[x - 4, y(48)], [x + 4, y(48)], [x + 4, y(106)], [x - 4, y(106)]]); } c.lineWidth = 3; c.beginPath(); c.moveTo(83, 14); c.lineTo(83, 114); c.stroke(); c.setLineDash([14, 9]); c.beginPath(); c.moveTo(43, 14); c.lineTo(43, 114); c.stroke(); c.setLineDash([]); },
  lanesTwo: (c) => { board(c, BLUE, '#fff'); c.fillStyle = c.strokeStyle = '#fff'; (['L', 'SR'] as const).forEach((m, i) => { for (const pts of arrow(m)) poly(c, pts.map(([s, o]) => [36 + i * 56 + o * 24, 66 - s * 18])); }); c.lineWidth = 3; c.setLineDash([12, 8]); c.beginPath(); c.moveTo(64, 14); c.lineTo(64, 114); c.stroke(); c.setLineDash([]); },
  narrowBoth: (c) => { triangle(c, 1, false); c.strokeStyle = INK; c.lineWidth = 7; c.beginPath(); for (const k of [-1, 1]) { c.moveTo(64 + k * 19, 102); c.lineTo(64 + k * 19, 86); c.lineTo(64 + k * 8, 70); c.lineTo(64 + k * 8, 52); } c.stroke(); },
  closed: (c) => disc(c, '#fff', RED),
  deadEnd: (c) => { board(c, BLUE, '#fff'); c.fillStyle = '#fff'; c.fillRect(54, 40, 20, 72); c.fillRect(26, 18, 76, 26); c.fillStyle = RED; c.fillRect(30, 22, 68, 18); },
  // щиток вдвое шире высоты, белым по синему, как на месте
  exceptDiplomats: (c) => { board(c, BLUE, '#fff'); c.save(); c.scale(1, 2); c.fillStyle = '#fff'; c.font = 'bold 11px Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; for (const [i, w] of ['АКРАМЯ', 'ДЫПЛАМАТЫЧНАГА', 'А/ТРАНСПАРТУ'].entries()) c.fillText(w, 64, 17 + i * 15, 106); c.restore(); },
  noEntry: (c) => { disc(c, '#fff'); c.fillStyle = RED; c.beginPath(); c.arc(64, 64, 57, 0, 7); c.fill(); c.fillStyle = '#fff'; c.fillRect(22, 53, 84, 22); },
  lanes: (c) => { board(c, BLUE, '#fff'); c.fillStyle = '#fff'; [ringArrow('L'), ringArrow('LSR'), arrow('R')].forEach((a, i) => { for (const pts of a) poly(c, pts.map(([s, o]) => [26 + i * 38 + o * 10, 66 - s * 17])); }); },
  noTruck: (c) => { disc(c, '#fff', RED); c.fillStyle = INK; c.fillRect(28, 46, 42, 28); poly(c, [[74, 54], [88, 54], [99, 66], [99, 74], [74, 74]]); for (const x of [40, 60, 88]) { c.beginPath(); c.arc(x, 77, 7, 0, 7); c.fill(); } },
  // Рисунок растянут по высоте вдвое: щиток вдвое шире высоты
  across: (c) => { board(c, '#fff', INK); c.fillStyle = INK; c.fillRect(38, 56, 52, 16); poly(c, [[14, 64], [42, 34], [42, 94]]); poly(c, [[114, 64], [86, 34], [86, 94]]); },
  lanesKozlova: (c) => { board(c, BLUE, '#fff'); c.fillStyle = '#fff'; (['S', 'S', 'SR'] as const).forEach((m, i) => { for (const pts of arrow(m)) poly(c, pts.map(([s, o]) => [26 + i * 38 + o * 21, 66 - s * 17])); }); },
  bump: (c) => { triangle(c, 1, false); c.fillStyle = INK; c.beginPath(); c.arc(64, 92, 17, Math.PI, 0); c.fill(); c.fillRect(36, 88, 56, 6); },
  noRight: (c) => { flip(c); DRAW.noLeft(c); }, noLeft: (c) => { disc(c, '#fff', RED); c.strokeStyle = c.fillStyle = INK; c.lineWidth = 10; c.beginPath(); c.moveTo(78, 98); c.lineTo(78, 56); c.lineTo(50, 56); c.stroke(); poly(c, [[28, 56], [52, 40], [52, 72]]); c.strokeStyle = RED; c.lineWidth = 11; c.beginPath(); c.moveTo(27, 27); c.lineTo(101, 101); c.stroke(); },
  v40: (c) => { disc(c, '#fff', RED); c.fillStyle = INK; c.font = 'bold 56px Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('40', 64, 68); },
  under: (c) => { board(c, BLUE, '#fff'); c.strokeStyle = c.fillStyle = '#fff'; c.lineWidth = 7; c.beginPath(); for (const [i, p] of [[112, 52], [92, 52], [92, 70], [72, 70], [72, 88], [52, 88], [52, 106], [18, 106]].entries()) i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]); c.stroke(); c.beginPath(); c.arc(62, 24, 7, 0, 7); c.fill(); c.beginPath(); c.moveTo(62, 34); c.lineTo(64, 54); c.lineTo(50, 66); c.lineTo(48, 82); c.moveTo(64, 54); c.lineTo(74, 66); c.moveTo(44, 50); c.lineTo(62, 38); c.lineTo(78, 48); c.stroke(); },
  foot: path,
  footRev: mirrored,
  footEnd: (c) => { mirrored(c); slash(c); },
  footEndRev: (c) => { path(c); slash(c); },
  halt: (c) => c.drawImage(stopSign().image as HTMLCanvasElement, 0, 0),
  oneWayEnd: (c) => { board(c, BLUE, '#fff'); c.fillStyle = '#fff'; c.fillRect(53, 50, 22, 62); poly(c, [[64, 14], [96, 54], [32, 54]]); c.strokeStyle = RED; c.lineWidth = 11; c.beginPath(); c.moveTo(12, 116); c.lineTo(116, 12); c.stroke(); },
  keepBoth: (c) => { disc(c, '#fff'); c.fillStyle = BLUE; c.beginPath(); c.arc(64, 64, 57, 0, 7); c.fill(); c.strokeStyle = c.fillStyle = '#fff'; c.lineWidth = 11; for (const k of [-1, 1]) { c.beginPath(); c.moveTo(64 + k * 6, 40); c.lineTo(64 + k * 24, 72); c.stroke(); poly(c, [[64 + k * 10, 80], [64 + k * 40, 64], [64 + k * 36, 98]]); } },
  lanesTurn: (c) => { board(c, BLUE, '#fff'); c.strokeStyle = c.fillStyle = '#fff'; for (const k of [-1, 1]) { c.lineWidth = 9; c.beginPath(); c.moveTo(64 + k * 13, 118); c.lineTo(64 + k * 13, 84); c.quadraticCurveTo(64 + k * 13, 64, 64 + k * 27, 64); c.lineTo(64 + k * 36, 64); c.stroke(); poly(c, [[64 + k * 34, 46], [64 + k * 55, 64], [64 + k * 34, 82]]); } c.lineWidth = 3; c.setLineDash([12, 6]); c.beginPath(); c.moveTo(64, 118); c.lineTo(64, 58); c.stroke(); c.setLineDash([]); },
  // щит вчетверо шире высоты: круг посередине рисуется сплюснутым и на щите встаёт в меру
  tee: (c) => { c.fillStyle = '#fff'; c.fillRect(0, 0, 128, 128); c.fillStyle = RED; c.fillRect(3, 6, 122, 116); c.fillStyle = '#fff'; for (const k of [-1, 1]) for (const x of [22, 46]) poly(c, [[64 + k * x, 6], [64 + k * (x + 9), 6], [64 + k * (x + 19), 64], [64 + k * (x + 9), 122], [64 + k * x, 122], [64 + k * (x + 10), 64]]); c.fillStyle = RED; c.beginPath(); c.ellipse(64, 64, 15, 58, 0, 0, 7); c.fill(); },
  parkPaid: (c) => { board(c, BLUE, '#fff'); c.fillStyle = '#fff'; c.font = 'bold 92px Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('P', 44, 56); c.strokeStyle = '#fff'; c.lineWidth = 2; c.font = 'bold 13px Arial, sans-serif'; for (const [i, t] of ['10', '15', '20'].entries()) { c.fillStyle = BLUE; c.beginPath(); c.arc(58 + i * 23, 100, 12, 0, 7); c.fill(); c.stroke(); c.fillStyle = '#fff'; c.fillText(t, 58 + i * 23, 101); } },
  parkWay: (c) => { board(c, '#fff', INK); c.fillStyle = INK; c.fillRect(6, 96, 44, 24); c.fillRect(44, 110, 78, 10); c.fillRect(48, 66, 58, 28); poly(c, [[62, 66], [76, 36], [102, 36], [106, 66]]); c.fillStyle = '#fff'; poly(c, [[69, 64], [79, 43], [86, 43], [86, 64]]); poly(c, [[90, 64], [90, 43], [98, 43], [101, 64]]); c.fillStyle = INK; for (const x of [60, 94]) { c.beginPath(); c.ellipse(x, 98, 8, 13, 0, 0, 7); c.fill(); } },
  parkInfo: (c) => { c.fillStyle = BLUE; c.fillRect(2, 2, 124, 124); c.fillStyle = '#fff'; c.fillRect(10, 5, 112, 112); c.fillStyle = BLUE; c.fillRect(13, 8, 25, 20); c.fillStyle = '#fff'; c.font = 'bold 18px Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('P', 25, 19); c.fillStyle = INK; c.font = 'bold 27px Arial, sans-serif'; c.fillText('720', 80, 19); c.fillStyle = '#ecd02e'; c.fillRect(10, 33, 112, 15); c.fillStyle = '#b9bdc0'; for (let y = 54; y < 112; y += 5) { c.fillRect(15, y, 48, 1.5); c.fillRect(68, y, 48, 1.5); } },
  park: (c) => { board(c, BLUE, '#fff'); c.fillStyle = '#fff'; c.font = 'bold 104px Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('P', 66, 69); },
  intoLeft: (c) => { board(c, BLUE, '#fff'); c.fillStyle = '#fff'; c.fillRect(54, 48, 60, 32); poly(c, [[12, 64], [56, 24], [56, 104]]); },
  oneWay: (c) => { board(c, BLUE, '#fff'); c.fillStyle = '#fff'; c.fillRect(52, 54, 24, 64); poly(c, [[64, 16], [98, 60], [30, 60]]); },
};
const KINDS = Object.keys(DRAW) as Kind[], COLS = 8, ROWS = Math.ceil(KINDS.length / COLS);
/**
 * Клетка листа: рисунок CELL точек и поля PAD вокруг — они заполнены краем рисунка, чтобы издали (уменьшенные копии картинки)
 * соседний знак не затекал на этот. На телефоне клетка прежняя, 128: память.
 */
const CELL = PHONE ? 128 : 192, PAD = 4, STEP = CELL + PAD * 2;
/** Место рисунка вида k на листе: u слева и справа, v снизу и сверху. */
const cellUV = (k: Kind) => { const i = KINDS.indexOf(k), x = (i % COLS) * STEP + PAD, y = Math.floor(i / COLS) * STEP + PAD; return [x / (COLS * STEP), (x + CELL) / (COLS * STEP), 1 - (y + CELL) / (ROWS * STEP), 1 - y / (ROWS * STEP)]; };
/**
 * Все щитки на одном листе: весь город — одна отрисовка лицевых сторон и одна обратных.
 * Стандартный знак берётся готовым рисунком (src/signArt.ts), остальное рисует DRAW в клетке 128 × 128, растянутой до CELL.
 */
function sheet() {
  const el = document.createElement('canvas'); el.width = COLS * STEP; el.height = ROWS * STEP; const c = el.getContext('2d')!;
  const one = document.createElement('canvas'); one.width = one.height = CELL; const d = one.getContext('2d')!;
  KINDS.forEach((k, i) => {
    d.save(); d.clearRect(0, 0, CELL, CELL); if (!signArt(d, k, 0, 0, CELL)) { d.scale(CELL / 128, CELL / 128); d.beginPath(); d.rect(0, 0, 128, 128); d.clip(); DRAW[k](d); } d.restore();
    const x = (i % COLS) * STEP + PAD, y = Math.floor(i / COLS) * STEP + PAD;
    c.drawImage(one, 0, 0, CELL, 1, x, y - PAD, CELL, PAD); c.drawImage(one, 0, CELL - 1, CELL, 1, x, y + CELL, CELL, PAD); c.drawImage(one, 0, 0, 1, CELL, x - PAD, y, PAD, CELL); c.drawImage(one, CELL - 1, 0, 1, CELL, x + CELL, y, PAD, CELL);
    c.drawImage(one, x, y);
  });
  // Обратная сторона — серый силуэт с двумя рёбрами жёсткости; ей хватает четверти разрешения
  const rear = document.createElement('canvas'); rear.width = el.width / 4; rear.height = el.height / 4; const r = rear.getContext('2d')!;
  r.drawImage(el, 0, 0, rear.width, rear.height); r.globalCompositeOperation = 'source-in'; r.fillStyle = '#9aa0a3'; r.fillRect(0, 0, rear.width, rear.height);
  r.globalCompositeOperation = 'source-atop'; r.fillStyle = '#70767a'; for (let row = 0; row < ROWS; row++) for (const y of [38, 84]) r.fillRect(0, (row * STEP + PAD + (y * CELL) / 128) / 4, rear.width, (7 * CELL) / 128 / 4);
  // whole — на телефоне лицевой лист не уменьшается вдвое (src/slim.ts): иначе цифры на табличках не читаются
  releaseSignArt(); // последний, кто берёт готовые рисунки: знаки по правилам построены раньше (src/city.ts)
  return [el, rear].map((e, i) => { const t = new THREE.CanvasTexture(e); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.userData.whole = !i; return t; });
}
/**
 * Во сколько раз щитки в игре крупнее настоящих (решение владельца 31.12.2026: круг 90 см вместо 70 —
 * следующий стандартный размер; сначала пробовали 105 см, на телефоне соседние знаки заслоняли друг друга).
 * Камера игры берёт широкий угол, и знак настоящего размера на экране мельче, чем его видит водитель.
 * SIZE и высоты в POSTS остаются настоящими: низ щитка стоит на измеренной высоте, вынос считается от кромки у столба.
 */
export const SIGN_SCALE = 0.9 / 0.7;
const pending: { mesh: THREE.Mesh; runs: [number, number, number, number][] }[] = [];
/** Поднимает знаки на рельеф: каждый столб со всеми щитками — на высоту земли у своего основания. Вызывать один раз перед drape. */
export function settleSigns(groundAt: (x: number, z: number) => number) {
  for (const { mesh, runs } of pending) { const p = mesh.geometry.attributes.position; for (const [a, b, x, z] of runs) { const y = groundAt(x, z); for (let i = a; i < b; i++) p.setY(i, p.getY(i) + y); } p.needsUpdate = true; mesh.geometry.computeBoundingSphere(); mesh.geometry.computeBoundingBox(); }
  pending.length = 0;
}
/** Расстояние между двумя отрезками на плане. */
function apart(a: V2, b: V2, c: V2, d: V2) {
  const cr = (o: V2, p: V2, q: V2) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
  if (cr(a, b, c) * cr(a, b, d) < 0 && cr(c, d, a) * cr(c, d, b) < 0) return 0;
  const to = (p: V2, u: V2, v: V2) => { const x = v[0] - u[0], z = v[1] - u[1], t = Math.max(0, Math.min(1, ((p[0] - u[0]) * x + (p[1] - u[1]) * z) / (x * x + z * z || 1))); return Math.hypot(p[0] - u[0] - x * t, p[1] - u[1] - z * t); };
  return Math.min(to(a, c, d), to(b, c, d), to(c, a, b), to(d, a, b));
}
/** Задевает ли отрезок прямоугольник секции светофора (с запасом 5 см и местом перед линзами, откуда на неё смотрят). */
function touches(l: V2, r: V2, k: Block) {
  const loc = (p: V2): V2 => [(p[0] - k.c[0]) * k.ax[0] + (p[1] - k.c[1]) * k.ax[1], (p[0] - k.c[0]) * k.ax[1] - (p[1] - k.c[1]) * k.ax[0]], p = loc(l), q = loc(r);
  // местные оси секции: x — поперёк, второе число — навстречу её водителю; перед линзами держим свободными 45 см
  let t0 = 0, t1 = 1;
  for (const [u, v, lo, hi] of [[p[0], q[0], -k.hw - 0.05, k.hw + 0.05], [p[1], q[1], -k.hd - 0.05, k.hd + 0.45]]) {
    if (Math.abs(v - u) < 1e-9) { if (u < lo || u > hi) return false; continue; }
    let e = (lo - u) / (v - u), f = (hi - u) / (v - u); if (e > f) [e, f] = [f, e]; t0 = Math.max(t0, e); t1 = Math.min(t1, f);
  }
  return t0 <= t1;
}
/**
 * Ставит знаки. lamps — фонари игры: знак вешается на ближайшую опору (фонарь, мачта или стойка светофора), если она не дальше 2,5 м,
 * иначе получает свой столб. signals — стойки типовых светофоров и место, занятое секциями (signalBlocks из src/signals.ts).
 * Раскладка на опоре: щитки одной стороны не перекрываются (верхний поднимается, порядок «знак — его таблички» сохраняется),
 * стороны разных направлений разводятся по высоте, знак не пересекает секцию светофора и не прячется за ней
 * (сдвиг вбок от дороги на кронштейне; знаки на растяжке — только вверх).
 */
export function buildRealSigns(scene: THREE.Scene, lamps: V2[], note: (kind: 'sign', x: number, z: number) => void, signals: { poles: V2[]; blocks: Block[] } = { poles: [], blocks: [] }) {
  const front = new Mesher(), back = new Mesher(), steel = new Mesher(), white = new THREE.Color('#ffffff'), grey = new THREE.Color('#8d9498'), tubs = new Mesher(), yellow = new THREE.Color('#f0a800');
  // мачты светофоров строятся после города и в список фонарей не входят
  const supports = [...lamps, ...REAL_POLES.map((q) => q.base), ...signals.poles], S = SIGN_SCALE, GAP = 0.04;
  interface Put { k: Kind; w: number; h: number; y: number; out: number }
  const hung: { l: V2; r: V2; y0: number; y1: number }[] = [], moved = { side: 0, up: 0 };
  const tube = (X: number, Z: number, r: number, y0: number, y1: number) => { for (let i = 0; i < 8; i++) { const e = (j: number): V2 => [X + Math.cos((j * Math.PI) / 4) * r, Z + Math.sin((j * Math.PI) / 4) * r]; steel.wall(e(i + 1), e(i), y0, e(i + 1), e(i), y1, grey); } };
  const all = [front, back, steel, tubs], runs = all.map((): [number, number, number, number][] => []);
  for (const post of POSTS) {
    const from = all.map((m) => m.tris * 3);
    const near = post.own || post.wire ? undefined : supports.filter((l) => Math.hypot(l[0] - post.p[0], l[1] - post.p[1]) < 2.5).sort((a, b) => Math.hypot(a[0] - post.p[0], a[1] - post.p[1]) - Math.hypot(b[0] - post.p[0], b[1] - post.p[1]))[0], [X, Z] = near ?? post.p;
    if (!post.tub && !post.wire && !post.bay) note('sign', X, Z); // тумба стоит на островке-штриховке посреди дороги, это её настоящее место
    if (post.tub) for (const [r, y0, y1] of [[0.2, 0, 0.12], [0.12, 0.12, 0.95]]) for (let i = 0; i < 10; i++) { const e = (j: number): V2 => [X + Math.cos((j * Math.PI) / 5) * r, Z + Math.sin((j * Math.PI) / 5) * r]; tubs.wall(e(i + 1), e(i), y0, e(i + 1), e(i), y1, yellow); tubs.flat([[X, Z], e(i), e(i + 1)], [], y1, yellow); }
    const gap = near ? 0.2 : 0.12, blocks = signals.blocks.filter((k) => Math.hypot(k.c[0] - X, k.c[1] - Z) < 5); // щиток перед столбом, со стороны водителя
    const faces = post.faces.map((f) => {
      const a = (f.to * Math.PI) / 180, d: V2 = [Math.sin(a), -Math.cos(a)], at = (side: number, fwd: number): V2 => [X - d[1] * side + d[0] * fwd, Z + d[0] * side + d[1] * fwd];
      // настоящий размер и место → увеличенный щиток: низ на той же высоте, кромка у столба там же
      const put: Put[] = f.plates.map(({ k, y, out = 0 }) => { const [w, h] = SIZE[k] ?? [0.7, 0.7]; return { k, w: w * S, h: h * S, y: y + ((S - 1) * h) / 2, out: out + (Math.sign(out) * (S - 1) * w) / 2 }; });
      const over = (p: Put, q: Put) => Math.abs(p.out - q.out) < (p.w + q.w) / 2 - 0.02;
      // снизу вверх: щиток не ниже верха тех, что под ним в списке
      const stack = () => { for (let i = put.length - 2; i >= 0; i--) for (let j = i + 1; j < put.length; j++) if (over(put[i], put[j])) put[i].y = Math.max(put[i].y, put[j].y + put[j].h / 2 + put[i].h / 2 + GAP); };
      stack();
      const ends = (p: Put, fwd = 0): [V2, V2] => [at(-p.out - p.w / 2, -gap - fwd), at(-p.out + p.w / 2, -gap - fwd)];
      // секция светофора на пути щитка: по высоте совпадает, а в плане щиток её задевает или стоит прямо за ней
      const blocked = (p: Put) => blocks.filter((k) => p.y - p.h / 2 < k.y1 + GAP && p.y + p.h / 2 > k.y0 - GAP && [0, 0.15, 0.3, 0.45].some((t) => touches(...ends(p, t), k)));
      if (put.some((p) => blocked(p).length)) {
        const road = blocks[0].road, away = Math.sign((X - road[0]) * -d[1] + (Z - road[1]) * d[0]) || 1, was = put.map((p) => p.out); let ok = false;
        if (!post.wire && !post.tub) for (let e = 0.1; e <= 3 && !ok; e += 0.1) { put.forEach((p, i) => (p.out = was[i] - away * e)); ok = !put.some((p) => blocked(p).length); }
        if (ok) moved.side++; else { // вбок нельзя или не помогло: вся сторона поднимается над секциями
          put.forEach((p, i) => (p.out = was[i]));
          for (let n = 0; n < 8; n++) { const hit = put.flatMap((p) => blocked(p).map((k) => k.y1 + GAP - (p.y - p.h / 2))); if (!hit.length) break; const up = Math.max(...hit); put.forEach((p) => (p.y += up)); }
          moved.up++;
        }
      }
      // уже повешенные щитки (другие стороны этой опоры, соседний столб на том же фонаре): вся сторона поднимается над ними
      for (let n = 0; n < 12; n++) {
        const hit = put.flatMap((p) => { const [l, r] = ends(p); return hung.filter((q) => p.y - p.h / 2 < q.y1 + GAP && p.y + p.h / 2 > q.y0 - GAP && apart(l, r, q.l, q.r) < 0.05).map((q) => q.y1 + GAP - (p.y - p.h / 2)); });
        if (!hit.length) break; const up = Math.max(...hit); put.forEach((p) => (p.y += up)); if (!n) moved.up++;
      }
      for (const p of put) { const [l, r] = ends(p); hung.push({ l, r, y0: p.y - p.h / 2, y1: p.y + p.h / 2 }); }
      return { put, at, a };
    });
    const high = Math.max(...faces.flatMap((f) => f.put.map((p) => p.y + p.h / 2)));
    if (post.wire) { // растяжка поперёк дороги над щитками
      const f = faces[0], q = f.put[0], y = q.y + q.h / 2 + 0.06, p1: V2 = [X - Math.cos(f.a) * 7, Z - Math.sin(f.a) * 7], p2: V2 = [X + Math.cos(f.a) * 7, Z + Math.sin(f.a) * 7];
      steel.wall(p1, p2, y - 0.012, p1, p2, y + 0.012, grey); steel.wall(p2, p1, y - 0.012, p2, p1, y + 0.012, grey);
    } else if (!near) tube(X, Z, high > 4.6 ? 0.09 : 0.045, 0, high + 0.08);
    const mast = near && REAL_POLES.find((q) => q.base === near && !q.lamp), stand = near && signals.poles.includes(near);
    // столб светофора ниже верхнего щитка: дальше вверх идёт труба потоньше
    if (mast && high > mast.height) tube(X, Z, 0.045, mast.height - 0.1, high);
    if (stand && high > 4) tube(X, Z, 0.045, 4, high);
    for (const f of faces) for (const { k, w, h, y, out } of f.put) {
      const [u0, u1, v0, v1] = cellUV(k), l = f.at(-out - w / 2, -gap), r = f.at(-out + w / 2, -gap), l2 = f.at(-out - w / 2, -gap + 0.02), r2 = f.at(-out + w / 2, -gap + 0.02);
      front.wall(r, l, y - h / 2, r, l, y + h / 2, white, [u1, u0], [v0, v1]); back.wall(l2, r2, y - h / 2, l2, r2, y + h / 2, white, [u0, u1], [v0, v1]);
      if (out) for (const dy of [-1, 1]) { // две трубы кронштейна за щитком
        const e = y + dy * Math.min(0.3, h / 2 - 0.06), [p, q] = out > 0 ? [f.at(-out, -gap + 0.05), f.at(0, -gap + 0.05)] : [f.at(0, -gap + 0.05), f.at(-out, -gap + 0.05)];
        steel.wall(q, p, e - 0.02, q, p, e + 0.02, grey); steel.wall(p, q, e - 0.02, p, q, e + 0.02, grey);
      }
    }
    all.forEach((m, i) => { if (m.tris * 3 > from[i]) runs[i].push([from[i], m.tris * 3, X, Z]); });
  }
  if (import.meta.env.DEV) console.info('Знаки по панорамам: сторон сдвинуто вбок от светофора', moved.side, ', поднято', moved.up);
  buildRoadPosts(scene);
  const [t, rear] = sheet(), o = { alphaTest: 0.5, roughness: 0.5 };
  const mats = [new THREE.MeshStandardMaterial({ ...o, map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.15 }), new THREE.MeshStandardMaterial({ ...o, map: rear, metalness: 0.4 }), new THREE.MeshStandardMaterial({ color: 0x8d9498, metalness: 0.5, roughness: 0.5 }), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, side: THREE.DoubleSide })];
  // Щитки поднимаются на рельеф целиком, по высоте земли у своей опоры (settleSigns): общий подъём «каждой вершины по земле под ней»
  // на уклоне перекашивал широкие щиты. Поэтому сетки помечены level, и рельеф их не трогает.
  all.forEach((m, i) => { const mesh = new THREE.Mesh(m.geometry(), mats[i]); mesh.userData.level = true; scene.add(mesh); pending.push({ mesh, runs: runs[i] }); });
}
