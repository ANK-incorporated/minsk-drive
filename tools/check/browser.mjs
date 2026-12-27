// Общий запуск браузера для проверок. Игра должна быть открыта на локальном сервере: npm run dev -- --port 5199
import { chromium } from 'playwright-core';

export const URL_BASE = process.env.GAME_URL ?? 'http://localhost:5199/';
const CHROME = process.env.CHROME ?? '/usr/bin/google-chrome';

export async function launch() {
  return chromium.launch({ executablePath: CHROME, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=gl-egl', '--enable-unsafe-swiftshader'] });
}
/** Открывает игру и ждёт, пока она загрузится. Ошибки страницы и шейдеров собираются в page.problems. */
export async function open(browser, query = '?drive', size = { width: 1280, height: 720 }) {
  const page = await browser.newPage({ viewport: size }); page.problems = [];
  page.on('console', (m) => { const t = m.text(); if (/Shader Error|program not valid/.test(t) || (m.type() === 'error' && !/404/.test(t))) page.problems.push(t.slice(0, 300)); });
  page.on('pageerror', (e) => page.problems.push('Ошибка страницы: ' + e.message));
  await page.goto(URL_BASE + query); await page.waitForFunction('window.game', null, { timeout: 120000 });
  return page;
}
