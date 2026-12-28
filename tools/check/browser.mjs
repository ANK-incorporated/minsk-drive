// Общий запуск браузера для проверок. Игра должна быть открыта на локальном сервере: npm run dev -- --port 5199
import { chromium } from 'playwright-core';
import fs from 'node:fs';

export const URL_BASE = process.env.GAME_URL ?? 'http://localhost:5199/';
const CHROME = process.env.CHROME ?? '/usr/bin/google-chrome';

// Очередь: тяжёлый браузер в один момент запускает только один скрипт (сессий три, каждая строит весь город — вместе они захлёбывали машину).
// Замок — файл с номером процесса; брошенный замок (процесса нет или старше 10 минут) снимается. GAME_NO_QUEUE=1 — без очереди.
const LOCK = '/tmp/first-game-browser.lock';
async function turn() {
  if (process.env.GAME_NO_QUEUE) return;
  for (let waited = 0; ; waited += 2) {
    try { fs.writeFileSync(LOCK, String(process.pid), { flag: 'wx' }); break; } catch {
      try {
        const pid = Number(fs.readFileSync(LOCK, 'utf8')), age = Date.now() - fs.statSync(LOCK).mtimeMs; let alive = true;
        try { process.kill(pid, 0); } catch { alive = false; }
        if (!alive || age > 600000) { fs.unlinkSync(LOCK); continue; }
      } catch { /* замок только что сняли — пробуем снова */ }
      if (waited === 10) console.warn('Жду очереди: браузер занят другой проверкой или съёмкой…');
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
  process.on('exit', () => { try { if (fs.readFileSync(LOCK, 'utf8') === String(process.pid)) fs.unlinkSync(LOCK); } catch { /* уже снят */ } });
}

export async function launch() {
  await turn();
  const start = (angle) => chromium.launch({ executablePath: CHROME, timeout: 25000, args: ['--enable-gpu', '--ignore-gpu-blocklist', `--use-angle=${angle}`, '--enable-unsafe-swiftshader'] });
  // Видеокарта этой машины иногда перестаёт отвечать (28.12.2026: браузер с --use-angle=gl-egl не запускался совсем, все проверки висли).
  // Тогда рисуем программно: медленнее, но проверки идут. GAME_GL=swiftshader — сразу программный режим.
  if (process.env.GAME_GL !== 'swiftshader') {
    let browser;
    try { // проба: пустая страница и контекст WebGL должны появиться за 15 секунд
      browser = await start('gl-egl'); const page = await browser.newPage();
      const ok = await Promise.race([page.goto('about:blank', { timeout: 15000 }).then(() => page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'))), new Promise((r) => setTimeout(() => r(false), 15000))]);
      if (ok) { await page.close(); return browser; }
    } catch { /* ниже — программный режим */ }
    console.warn('Видеокарта не отвечает: браузер запущен в программном режиме (медленнее)');
    if (browser) browser.close().catch(() => {});
  }
  return start('swiftshader');
}
/** Открывает игру и ждёт, пока она загрузится. Ошибки страницы и шейдеров собираются в page.problems. */
export async function open(browser, query = '?drive', size = { width: 1280, height: 720 }) {
  const page = await browser.newPage({ viewport: size }); page.problems = [];
  page.on('console', (m) => { const t = m.text(); if (/Shader Error|program not valid/.test(t) || (m.type() === 'error' && !/404/.test(t))) page.problems.push(t.slice(0, 300)); });
  page.on('pageerror', (e) => page.problems.push('Ошибка страницы: ' + e.message));
  // Когда рядом снимают другие сессии, страница грузится дольше обычных 30 секунд ожидания: проверка падала, не начавшись
  await page.goto(URL_BASE + query, { timeout: 150000 }); await page.waitForFunction('window.game', null, { timeout: 150000 });
  return page;
}
