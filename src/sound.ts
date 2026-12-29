// Звук машины. Двигатель, визг шин и шум качения — записи (public/sound, авторы и лицензии — в README), ветер — шум через фильтр.
// Всё считает сам браузер (Web Audio) в отдельном потоке, на кадры не влияет. Браузер разрешает звук только после первого нажатия: до него всё молчит.
// Двигатель: несколько петель, записанных на постоянных оборотах; каждая играет по кругу, её высота подстраивается под текущие обороты (скорость
// воспроизведения = обороты / обороты записи), а громкости соседних петель плавно перетекают одна в другую. Под газом звук громче и ярче.
export interface Heard { v: number; rpm: number; throttle: number; slide: number; bump: number }
/**
 * Петли двигателя: файл, обороты, на которых он записан, и что это — под нагрузкой (load) или без неё. Записи — четырёхцилиндровый бензиновый мотор
 * на стенде (Mercedes 190E 2.3-16, автор Chippy569, CC0): своего набора для X1 с открытой лицензией не нашлось.
 */
const ENGINE: { file: string; rpm: number; load: boolean }[] = [
  { file: 'engine_off_1030.wav', rpm: 1030, load: false }, { file: 'engine_off_2430.wav', rpm: 2430, load: false }, { file: 'engine_off_6290.wav', rpm: 6290, load: false },
  { file: 'engine_on_2560.wav', rpm: 2560, load: true }, { file: 'engine_on_6200.wav', rpm: 6200, load: true },
];
/** Визг шин и шум качения в салоне (audible-edge и rockittt, CC0). */
const SQUEAL = 'tyre_squeal.wav', ROAD = 'road.wav';
const FOLDER = `${import.meta.env.BASE_URL}sound/`;

export function carSound() {
  let ctx: AudioContext | null = null, on = true, bumps = 0, rpm = 800;
  try { on = localStorage.getItem('sound') !== 'off'; } catch { /* хранилище недоступно */ }
  let master!: GainNode, engine!: GainNode, road!: GainNode, wind!: GainNode, squeal!: GainNode, squealRate: AudioParam | null = null, roadRate: AudioParam | null = null, load = 0;
  const sets: { rate: AudioParam; gain: AudioParam; rpm: number }[][] = [[], []];
  const start = () => {
    // iPhone с выключенным боковым переключателем звука глушит и звук страницы; вид «воспроизведение» говорит телефону, что это звук игры, а не уведомление
    try { const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession; if (session && session.type !== 'playback') session.type = 'playback'; } catch { /* старый браузер */ }
    if (ctx) { if (ctx.state !== 'running') void ctx.resume(); return; }
    const A = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext; if (!A) return;
    ctx = new A(); const c = ctx, gain = (v: number, to: AudioNode) => { const g = c.createGain(); g.gain.value = v; g.connect(to); return g; };
    const band = (type: BiquadFilterType, f: number, q: number, to: AudioNode) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(to); return b; };
    const read = async (file: string) => { const r = await fetch(FOLDER + file); if (!r.ok) throw new Error(`${file}: HTTP ${r.status}`); return await c.decodeAudioData(await r.arrayBuffer()); };
    const loop = (buffer: AudioBuffer, to: AudioNode) => { const s = c.createBufferSource(); s.buffer = buffer; s.loop = true; s.connect(to); s.start(); return s; };
    // ограничитель на выходе: когда двигатель, шины и дорога звучат разом, звук не хрипит
    const limit = c.createDynamicsCompressor(); limit.threshold.value = -10; limit.ratio.value = 8; limit.connect(c.destination);
    master = gain(on ? 0.7 : 0, limit); engine = gain(1, master); road = gain(0, master); squeal = gain(0, master);
    // ветер — шум через фильтр: две секунды случайных чисел по кругу
    const hiss = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    loop(hiss, band('highpass', 1800, 0.5, (wind = gain(0, master))));
    const fail = (err: unknown) => console.warn('Звук не загрузился', err);
    ENGINE.forEach((e) => { void read(e.file).then((b) => { const g = gain(0, engine), list = sets[e.load ? 1 : 0]; list.push({ rate: loop(b, g).playbackRate, gain: g.gain, rpm: e.rpm }); list.sort((x, y) => x.rpm - y.rpm); }).catch(fail); });
    void read(SQUEAL).then((b) => { squealRate = loop(b, squeal).playbackRate; }).catch(fail); void read(ROAD).then((b) => { roadRate = loop(b, road).playbackRate; }).catch(fail);
  };
  // браузеры считают «нажатием пользователя» разные события (iPhone — отпускание пальца), поэтому слушаем все
  for (const e of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'] as const) addEventListener(e, start, { passive: true, capture: true });
  document.addEventListener('visibilitychange', () => { if (ctx && !document.hidden && ctx.state !== 'running') void ctx.resume(); });
  const to = (p: AudioParam, v: number, t = 0.06) => p.setTargetAtTime(v, ctx!.currentTime, t);
  return {
    get on() { return on; },
    /** Что со звуком сейчас: для подсказки в настройках. */
    get state() { return !ctx ? 'ждёт первого нажатия' : ctx.state === 'running' ? 'играет' : 'остановлен браузером'; },
    setOn(v: boolean) { on = v; try { localStorage.setItem('sound', v ? 'on' : 'off'); } catch { /* не запомнится */ } if (ctx) to(master.gain, v ? 0.7 : 0); },
    /** active — машиной управляют (не обзор города, вкладка видна). */
    tick(h: Heard, dt: number, active: boolean) {
      if (!ctx || ctx.state !== 'running') return;
      const speed = Math.abs(h.v), k = active ? 1 : 0; rpm += (h.rpm - rpm) * Math.min(1, dt * 12);
      // двигатель: в каждом наборе («без нагрузки» и «под нагрузкой») вес петли тем больше, чем ближе её обороты к нынешним;
      // между наборами звук перетекает по педали газа. На самых низких оборотах записи под нагрузкой нет — там звучит холостой ход
      load += (h.throttle - load) * Math.min(1, dt * 7); const hard = Math.pow(load, 0.8) * Math.min(1, Math.max(0, (rpm - 1100) / 900));
      sets.forEach((layers, kind) => layers.forEach((l, n) => {
        const below = layers[n - 1], above = layers[n + 1]; let w = 1;
        if (rpm < l.rpm) w = below ? Math.max(0, (rpm - below.rpm) / (l.rpm - below.rpm)) : 1; else if (rpm > l.rpm) w = above ? Math.max(0, (above.rpm - rpm) / (above.rpm - l.rpm)) : 1;
        to(l.rate, Math.max(0.4, Math.min(2.6, rpm / l.rpm))); to(l.gain, k * Math.sin((w * Math.PI) / 2) * (kind ? 0.95 * hard : 0.5 * Math.sqrt(1 - hard)));
      }));
      to(road.gain, k * Math.min(0.55, speed * 0.016)); if (roadRate) to(roadRate, 0.75 + Math.min(0.6, speed * 0.012)); to(wind.gain, k * Math.min(0.07, speed * speed * 0.00005));
      to(squeal.gain, k * (speed > 2 ? Math.min(0.5, h.slide * 0.55) : 0), 0.05); if (squealRate) to(squealRate, 0.85 + Math.min(0.35, speed * 0.01));
      // удар о бордюр: короткий глухой толчок
      if (h.bump !== bumps) { bumps = h.bump; if (active) { const o = ctx.createOscillator(), e = ctx.createGain(), t = ctx.currentTime; o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.14); e.gain.setValueAtTime(0.6, t); e.gain.exponentialRampToValueAtTime(0.001, t + 0.2); o.connect(e); e.connect(master); o.start(t); o.stop(t + 0.22); } }
    },
  };
}
