// Готовит звук для игры: любой звуковой файл → короткая петля без щелчка, моно, 16 бит, WAV (его одинаково читают все браузеры, и он зацикливается без паузы).
// node tools/sound/loop.mjs <вход> <выход.wav> [начало, с = 0] [длина, с = вся] [частота = 32000] [стык, с = 0.25; 0 — не зацикливать]
// Декодирует сам браузер (ffmpeg в этой машине нет). Конец куска плавно смешивается с его началом, громкость выравнивается по пику.
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
const [input, output, start = '0', length = '0', rate = '32000', seam = '0.25'] = process.argv.slice(2);
if (!input || !output) { console.error('node tools/sound/loop.mjs <вход> <выход.wav> [начало] [длина] [частота] [стык]'); process.exit(1); }
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome' }), page = await browser.newPage();
const out = await page.evaluate(async ({ b64, start, length, rate, seam }) => {
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)), probe = new OfflineAudioContext(1, 1, rate), src = await probe.decodeAudioData(bytes.buffer);
  // пересчёт в нужную частоту и моно
  const ctx = new OfflineAudioContext(1, Math.ceil(src.duration * rate), rate), node = ctx.createBufferSource(); node.buffer = src; node.connect(ctx.destination); node.start();
  const all = (await ctx.startRendering()).getChannelData(0), a = Math.round(start * rate), n = Math.round((length || src.duration - start - seam) * rate), f = Math.round(seam * rate);
  const cut = new Float32Array(n); cut.set(all.subarray(a, a + n));
  // стык: начало петли плавно выходит из того, что в записи шло сразу за её концом
  for (let i = 0; i < f && a + n + i < all.length; i++) { const k = i / f, into = Math.sin((k * Math.PI) / 2), from = Math.cos((k * Math.PI) / 2); cut[i] = cut[i] * into + all[a + n + i] * from; }
  let peak = 0, sum = 0; for (const v of cut) { peak = Math.max(peak, Math.abs(v)); sum += v * v; }
  const gain = 0.89 / (peak || 1), pcm = new Int16Array(n); for (let i = 0; i < n; i++) pcm[i] = Math.round(cut[i] * gain * 32767);
  return { pcm: Array.from(pcm), source: { seconds: +src.duration.toFixed(2), rate: src.sampleRate, channels: src.numberOfChannels }, rms: +(Math.sqrt(sum / n) * gain).toFixed(3) };
}, { b64: readFileSync(input).toString('base64'), start: +start, length: +length, rate: +rate, seam: +seam });
await browser.close();
const pcm = Int16Array.from(out.pcm), head = Buffer.alloc(44); head.write('RIFF', 0); head.writeUInt32LE(36 + pcm.byteLength, 4); head.write('WAVEfmt ', 8); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22);
head.writeUInt32LE(+rate, 24); head.writeUInt32LE(+rate * 2, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(pcm.byteLength, 40);
writeFileSync(output, Buffer.concat([head, Buffer.from(pcm.buffer)]));
console.log(`${output}: ${(pcm.length / +rate).toFixed(2)} с, ${Math.round((44 + pcm.byteLength) / 1024)} КБ; исходник ${JSON.stringify(out.source)}; средняя громкость ${out.rms}`);
