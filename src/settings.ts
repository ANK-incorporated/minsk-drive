// Настройки под шестерёнкой (телефон): вместо строки кнопок вверху экрана — лист снизу с теми же настройками.
// Сам лист и шестерёнка лежат в index.html (#gear, #shade, #sheet), здесь — его содержимое и поведение.
export interface Choice { label: string; options: string[]; now: () => number; pick: (i: number) => void }
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

/** mode — подпись и действие главной кнопки («Обзор города» / «Сесть за руль»); choices — группы с выбором одного из нескольких; credits — подпись об авторах (HTML со страницы). */
export function settingsSheet(o: { mode: () => string; toggleMode: () => void; choices: Choice[]; credits: string; onOpen: () => void }) {
  const sheet = document.querySelector<HTMLElement>('#sheet')!, body = document.body;
  const open = (on: boolean) => { body.classList.toggle('settings', on); if (on) { refresh(); o.onOpen(); } };
  const close = el('button', { className: 'x', ariaLabel: 'Закрыть', onclick: () => open(false) }, '✕');
  const go = el('button', { className: 'go', onclick: () => { open(false); o.toggleMode(); } });
  const rows = o.choices.map((c) => {
    const buttons = c.options.map((name, i) => el('button', { onclick: () => { c.pick(i); refresh(); } }, name));
    // по два в ряд, если вариантов чётное число (длинные названия), иначе по три
    const row = el('div', { className: c.options.length % 2 ? 'row' : 'row two' }, ...buttons);
    sheet.append(el('div', { className: 'cap' }, c.label), row);
    return { c, buttons };
  });
  const refresh = () => { go.textContent = o.mode(); for (const { c, buttons } of rows) buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(c.now() === i))); };
  sheet.prepend(el('div', { className: 'head' }, el('h2', {}, 'Настройки'), close), go);
  sheet.append(el('div', { className: 'credits', innerHTML: o.credits }));
  document.querySelector<HTMLElement>('#gear')!.onclick = () => open(true);
  document.querySelector<HTMLElement>('#shade')!.onclick = () => open(false);
  addEventListener('keydown', (e) => { if (e.code === 'Escape') open(false); });
  return { refresh };
}
