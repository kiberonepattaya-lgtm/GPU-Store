/* Светлая / тёмная тема. Выбор запоминается; без выбора берётся тема системы.
   Подключён в <head>, чтобы тема применялась до отрисовки страницы (без «вспышки»). */
(() => {
  const KEY = 'gpu-store-theme';
  const root = document.documentElement;
  const mq = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : null;
  const read = () => { try { const v = localStorage.getItem(KEY); return v === 'dark' || v === 'light' ? v : null; } catch { return null; } };
  const write = (v) => { try { localStorage.setItem(KEY, v); } catch { /* хранилище недоступно */ } };
  let btn = null;

  function apply(theme) {
    root.dataset.theme = theme;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#0b0e14' : '#ffffff');
    if (btn) {
      const dark = theme === 'dark';
      btn.textContent = dark ? '☀️' : '🌙';
      btn.title = dark ? 'Включить светлую тему' : 'Включить тёмную тему';
      btn.setAttribute('aria-label', btn.title);
      btn.setAttribute('aria-pressed', String(dark));
    }
  }

  const q = new URLSearchParams(location.search).get('theme'); // ?theme=dark|light — для просмотра, не сохраняется
  apply(q === 'dark' || q === 'light' ? q : read() || (mq && mq.matches ? 'dark' : 'light'));

  if (mq && mq.addEventListener) {
    mq.addEventListener('change', (e) => { if (!read()) apply(e.matches ? 'dark' : 'light'); });
  }

  document.addEventListener('DOMContentLoaded', () => {
    const anchor = document.getElementById('accountBtn');
    if (!anchor) return;
    btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'themeBtn';
    btn.className = 'theme-btn';
    anchor.parentNode.insertBefore(btn, anchor);
    apply(root.dataset.theme || 'light');
    btn.addEventListener('click', () => {
      const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
      write(next);
      apply(next);
    });
  });
})();
