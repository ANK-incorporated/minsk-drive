// Звук машины без единого файла: всё считает сам браузер (Web Audio) в отдельном потоке, на кадры не влияет.
// Двигатель — две «пилы» на частоте вспышек в цилиндрах (обороты считаются из скорости и передачи), шум шин и ветра — шум через фильтры,
// визг шин — узкая полоса шума, когда машина скользит. Браузер разрешает звук только после первого нажатия: до него всё молчит.
export interface Heard { v: number; throttle: number; slide: number; bump: number }
const TOPS = [13, 23, 34, 52]; // скорость, на которой кончается передача, м/с

export function carSound() {
  let ctx: AudioContext | null = null, on = true, rpm = 800, bumps = 0;
  try { on = localStorage.getItem('sound') !== 'off'; } catch { /* хранилище недоступно */ }
  let master!: GainNode, saw1!: OscillatorNode, saw2!: OscillatorNode, tone!: BiquadFilterNode, engine!: GainNode, road!: GainNode, wind!: GainNode, squeal!: GainNode, squealBand!: BiquadFilterNode;
  const start = () => {
    if (ctx) { void ctx.resume(); return; }
    const A = (window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext); if (!A) return;
    ctx = new A(); const c = ctx, gain = (v: number, to: AudioNode) => { const g = c.createGain(); g.gain.value = v; g.connect(to); return g; };
    master = gain(on ? 0.5 : 0, c.destination);
    // шум: две секунды случайных чисел по кругу
    const buf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const noise = c.createBufferSource(); noise.buffer = buf; noise.loop = true; noise.start();
    const band = (type: BiquadFilterType, f: number, q: number, to: AudioNode) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(to); return b; };
    engine = gain(0, master); tone = band('lowpass', 500, 1.2, engine);
    saw1 = c.createOscillator(); saw1.type = 'sawtooth'; saw2 = c.createOscillator(); saw2.type = 'sawtooth'; saw1.connect(gain(0.6, tone)); saw2.connect(gain(0.5, tone)); saw1.start(); saw2.start();
    road = gain(0, master); noise.connect(band('bandpass', 420, 0.7, road)); wind = gain(0, master); noise.connect(band('highpass', 1600, 0.5, wind));
    squeal = gain(0, master); squealBand = band('bandpass', 1900, 9, squeal); noise.connect(squealBand);
  };
  for (const e of ['pointerdown', 'keydown', 'touchend'] as const) addEventListener(e, start, { passive: true });
  const to = (p: AudioParam, v: number, t = 0.08) => p.setTargetAtTime(v, ctx!.currentTime, t);
  return {
    get on() { return on; },
    setOn(v: boolean) { on = v; try { localStorage.setItem('sound', v ? 'on' : 'off'); } catch { /* не запомнится */ } if (ctx) to(master.gain, v ? 0.5 : 0); },
    /** active — машина на экране и ею управляют (не обзор города, вкладка видна). */
    tick(h: Heard, dt: number, active: boolean) {
      if (!ctx || ctx.state !== 'running') return;
      const speed = Math.abs(h.v), g = Math.max(0, TOPS.findIndex((t) => speed < t * 0.92)), top = TOPS[g === -1 ? TOPS.length - 1 : g], low = g > 0 ? TOPS[g - 1] * 0.75 : 0;
      // обороты: от холостых до 5500 внутри передачи; на газу — выше, чем накатом
      const want = h.v < -0.3 ? 900 + speed * 420 : 850 + Math.max(0, (speed - low) / (top - low)) * (2300 + 2300 * h.throttle) + 500 * h.throttle;
      rpm += (want - rpm) * Math.min(1, dt * 5); const fire = (rpm / 60) * 2, k = active ? 1 : 0;
      to(saw1.frequency, fire); to(saw2.frequency, fire * 0.503); to(tone.frequency, 260 + rpm * 0.16 + h.throttle * 900);
      to(engine.gain, k * (0.045 + 0.075 * h.throttle + rpm * 0.000006)); to(road.gain, k * Math.min(0.22, speed * 0.006)); to(wind.gain, k * Math.min(0.12, speed * speed * 0.00009));
      to(squeal.gain, k * Math.min(0.2, h.slide * 0.22) * (speed > 2 ? 1 : 0), 0.05); to(squealBand.frequency, 1500 + speed * 22);
      // удар о бордюр: короткий глухой толчок
      if (h.bump !== bumps) { bumps = h.bump; if (active) { const o = ctx.createOscillator(), e = ctx.createGain(), t = ctx.currentTime; o.frequency.setValueAtTime(95, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.14); e.gain.setValueAtTime(0.5, t); e.gain.exponentialRampToValueAtTime(0.001, t + 0.2); o.connect(e); e.connect(master); o.start(t); o.stop(t + 0.22); } }
    },
  };
}
