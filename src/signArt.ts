import { SIGN_ART, SIGN_ART_COLS, SIGN_ART_CELL } from './signArtIndex';

/**
 * Рисунки стандартных знаков — векторные файлы с Викисклада (общественное достояние и CC BY-SA, список и авторы — data/signs/list.json и README),
 * собранные в одну картинку public/signs/atlas.webp скриптом tools/bake-signs.mjs. Ключ — вид щитка из src/realSigns.ts.
 * Таблички с текстом, щиты полос и указатели улиц здесь не лежат: их рисует код.
 */
let atlas: HTMLImageElement | null = null;
/** Загружает картинку рисунков; вызывать до постройки знаков. Не загрузилась — знаки остаются рисованными кодом. */
export async function loadSignArt() {
  if (atlas) return;
  const im = new Image(); im.src = import.meta.env.BASE_URL + 'signs/atlas.webp';
  try { await im.decode(); atlas = im; } catch { console.warn('Рисунки знаков не загрузились: остаются нарисованные кодом'); }
}
export const hasSignArt = (key: string) => !!atlas && key in SIGN_ART;
/** Рисует знак в прямоугольник холста; mirror — зеркально. false — такого рисунка нет, рисовать самому. */
export function signArt(c: CanvasRenderingContext2D, key: string, x = 0, y = 0, w = 128, h = w, mirror = false) {
  const i = SIGN_ART[key]; if (!atlas || i === undefined) return false;
  c.save(); c.imageSmoothingQuality = 'high'; if (mirror) { c.translate(x * 2 + w, 0); c.scale(-1, 1); }
  c.drawImage(atlas, (i % SIGN_ART_COLS) * SIGN_ART_CELL, Math.floor(i / SIGN_ART_COLS) * SIGN_ART_CELL, SIGN_ART_CELL, SIGN_ART_CELL, x, y, w, h); c.restore();
  return true;
}
