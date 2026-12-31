import type * as THREE from 'three';
import { HALF_TEXTURES } from './slim';

/**
 * Холст для рисунка размером w × h. На телефоне большой рисунок (сторона длиннее 512) сразу рисуется вдвое меньше: раньше он рисовался целиком,
 * а slimTextures уменьшал его потом, и до этого холсты домов занимали в памяти страницы 73 МБ (замер — tools/check/canvases.mjs).
 * Рисовать в прежних координатах 0…w, 0…h: масштаб уже стоит. Кто читает точки (getImageData) или сам ставит setTransform, берёт размеры из canvas; read — холст, точки которого читают.
 */
export function sheet(w: number, h: number, read = false) {
  const k = HALF_TEXTURES && Math.max(w, h) > 512 ? 0.5 : 1, el = document.createElement('canvas'); el.width = Math.round(w * k); el.height = Math.round(h * k);
  const c = el.getContext('2d', read ? { willReadFrequently: true } : undefined)!; c.scale(k, k);
  /** Пометить текстуру: рисунок уже уменьшен, второй раз slimTextures его не тронет. */
  const mark = <T extends THREE.Texture>(t: T) => { if (k < 1) t.userData.whole = true; return t; };
  return { el, c, k, mark };
}
