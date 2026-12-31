import * as THREE from 'three';

// Телефон: текстуры вдвое меньше по каждой стороне (вчетверо меньше памяти видеокарты).
// На экране телефона разницы почти нет, а при полном окружении текстуры занимали около 250 МБ — вместе с геометрией вкладку закрывала система.
// Проверить на компьютере: ?touch или ?tex=half; вернуть полные на телефоне: ?tex=full.
const asked = new URLSearchParams(location.search);
export const HALF_TEXTURES = asked.get('tex') === 'half' || (asked.get('tex') !== 'full' && (asked.has('touch') || matchMedia('(pointer: coarse)').matches));

type Src = THREE.Texture['source'];
/** Уже уменьшенные: вдвое — ровно один раз. */
const done = new WeakSet<Src>();
type Picture = HTMLImageElement | HTMLCanvasElement | ImageBitmap;
const picture = (v: unknown): v is Picture => v instanceof HTMLImageElement || v instanceof HTMLCanvasElement || (typeof ImageBitmap !== 'undefined' && v instanceof ImageBitmap);

/**
 * Уменьшает вдвое (один раз) картинки всех текстур сцены, у которых большая сторона длиннее limit. Вызывать можно сколько угодно раз:
 * уже уменьшенные и ещё не загруженные пропускаются (вторые подберёт следующий вызов).
 * Холсты под dynamic (машина: приборы и навигация перерисовываются на ходу) не трогаются.
 * Возвращает, сколько мегабайт памяти видеокарты освобождено.
 */
export function slimTextures(scene: THREE.Scene, dynamic: THREE.Object3D, limit = 512) {
  const users = new Map<Src, Set<THREE.Texture>>(), keep = new Set<Src>();
  const see = (v: unknown, live: boolean, whole = false) => {
    const t = v as THREE.Texture; if (!t || !t.isTexture || !t.source || !picture(t.source.data)) return;
    // userData.shrink — вырезная картинка, которую уменьшать можно (снимки дальних деревьев: на экране они меньше сотни точек).
    // userData.whole — лист дорожных знаков: уменьшенный вдвое, знак остаётся 64 точки в поперечнике, и цифры на табличках не читаются
    if (t.userData.whole || (whole && !t.userData.shrink && t.source.data instanceof HTMLImageElement) || (live && t.source.data instanceof HTMLCanvasElement)) { keep.add(t.source); return; }
    let set = users.get(t.source); if (!set) users.set(t.source, (set = new Set())); set.add(t);
  };
  scene.traverse((o) => {
    const mats = (o as THREE.Mesh).material; if (!mats) return;
    let live = false; for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p === dynamic) { live = true; break; }
    for (const m of [mats].flat() as (THREE.Material & { uniforms?: Record<string, { value: unknown }> })[]) {
      // вырезные текстуры из файлов (листва, деревья-картинки) остаются полными; нарисованные холсты с надписями уменьшаются — у уменьшенной листвы край выреза на экране телефона шёл квадратами
      const cut = m.alphaTest > 0, bag = m as unknown as Record<string, unknown>; for (const k in bag) see(bag[k], live, cut);
      if (m.uniforms) for (const k in m.uniforms) see(m.uniforms[k]?.value, live, cut);
    }
  });
  let saved = 0;
  for (const [source, list] of users) {
    if (keep.has(source) || done.has(source)) continue;
    const im = source.data as Picture, w = im.width, h = im.height;
    if (Math.max(w, h) <= limit || (im instanceof HTMLImageElement && !(im.complete && im.naturalWidth))) continue;
    const el = document.createElement('canvas'); el.width = Math.max(1, w >> 1); el.height = Math.max(1, h >> 1);
    el.getContext('2d')!.drawImage(im, 0, 0, el.width, el.height);
    // прежняя текстура в видеокарте другого размера: её нужно выбросить, а не перезаписать
    for (const t of list) t.dispose();
    source.data = el; source.needsUpdate = true; done.add(source); for (const t of list) t.needsUpdate = true;
    // Прежняя картинка больше не нужна, но её память браузер вернул бы только при уборке мусора (когда-нибудь):
    // у холста обнуляем размер, у загруженной картинки убираем адрес — память уходит сразу. На пике загрузки таких «уже ненужных» картинок набиралось больше 100 МБ
    if (typeof ImageBitmap !== 'undefined' && im instanceof ImageBitmap) im.close(); else if (im instanceof HTMLCanvasElement) im.width = im.height = 0; else if (im instanceof HTMLImageElement) im.removeAttribute('src');
    saved += (w * h - el.width * el.height) * 4 * 1.33;
  }
  return saved / 1048576;
}

/** Холсты, память которых уже отдана. */
const released = new WeakSet<Src>();
/**
 * Телефон: холст, с которого текстура уже отправлена в видеокарту, больше не нужен — обнуляем его размер, и память уходит сразу
 * (в телефонном виде таких холстов на 60 МБ; сама уборка мусора их не трогает, пока жива текстура). Отдаётся только холст,
 * все текстуры которого уже залиты; ночные огни и всё, что ещё ни разу не рисовалось, подберут следующие вызовы.
 * Холсты под dynamic (приборы машины перерисовываются) не трогаются. После этого перезалить текстуру нечем: при потере контекста
 * видеокарты страница перезагружается (так уже сделано в main.ts из-за геометрии). Возвращает, сколько мегабайт отдано.
 */
export function releasePictures(scene: THREE.Scene, renderer: THREE.WebGLRenderer, dynamic: THREE.Object3D, force = false) {
  const users = new Map<Src, THREE.Texture[]>(), keep = new Set<Src>();
  const see = (v: unknown, live: boolean) => {
    const t = v as THREE.Texture; if (!t || !t.isTexture || !t.source || !(t.source.data instanceof HTMLCanvasElement)) return;
    if (live) { keep.add(t.source); return; }
    const list = users.get(t.source); if (list) { if (!list.includes(t)) list.push(t); } else users.set(t.source, [t]);
  };
  scene.traverse((o) => {
    const mats = (o as THREE.Mesh).material; if (!mats) return;
    let live = false; for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p === dynamic) { live = true; break; }
    for (const m of [mats].flat() as (THREE.Material & { uniforms?: Record<string, { value: unknown }> })[]) {
      const bag = m as unknown as Record<string, unknown>; for (const k in bag) see(bag[k], live);
      if (m.uniforms) for (const k in m.uniforms) see(m.uniforms[k]?.value, live);
    }
  });
  const sent = (t: THREE.Texture) => { const p = renderer.properties.get(t) as { __webglTexture?: unknown; __version?: number }; return !!p.__webglTexture && p.__version === t.version; };
  let bytes = 0;
  for (const [source, list] of users) {
    const el = source.data as HTMLCanvasElement; if (keep.has(source) || released.has(source) || !el.width) continue;
    // force — перед последним этапом загрузки: готовые холсты заливаются сразу, не дожидаясь первого кадра, чтобы их память ушла до того, как видеокарта получит геометрию
    if (force) for (const t of list) if (t.version > 0 && !sent(t)) renderer.initTexture(t);
    if (!list.every(sent)) continue;
    bytes += el.width * el.height * 4; el.width = el.height = 0; released.add(source);
  }
  return bytes / 1048576;
}
