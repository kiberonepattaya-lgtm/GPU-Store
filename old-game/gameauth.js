/* GPU Drift: аккаунты игроков БЕЗ сервера. Всё хранится в localStorage этого браузера:
   имя, пароль (в виде PBKDF2-хэша), сохранённый гараж и рекорды. Таблица лидеров — по всем аккаунтам на этом компьютере.
   Данные не уходят в сеть и не переносятся на другие устройства; если очистить данные сайта, аккаунты пропадут.
   Это игровые профили, а не защита: любой, кто сидит за этим браузером, может открыть и изменить хранилище. */
(() => {
  'use strict';
  const G = window.GPUGame;
  if (!G) return;

  const KEY = 'gpu-drift-accounts';
  const $ = (id) => document.getElementById(id);
  const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const subtle = window.crypto && window.crypto.subtle ? window.crypto.subtle : null;   // есть только на https и localhost
  const enc = new TextEncoder();

  /* ---------- Хранилище ---------- */

  const blank = () => ({ v: 1, current: null, guest: { drift: 0, air: 0 }, users: {} });
  const intOf = (v) => Math.max(0, Math.min(2000000, Math.trunc(Number(v)) || 0));

  function load() {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (!raw || typeof raw !== 'object') return blank();
      const db = blank();
      db.guest = { drift: intOf(raw.guest && raw.guest.drift), air: intOf(raw.guest && raw.guest.air) };
      for (const [k, u] of Object.entries(raw.users && typeof raw.users === 'object' ? raw.users : {})) {
        if (k === '__proto__' || k === 'constructor' || !u || typeof u.name !== 'string') continue;
        db.users[k] = {
          name: u.name.slice(0, 16), salt: typeof u.salt === 'string' ? u.salt : '', hash: typeof u.hash === 'string' ? u.hash : '',
          garage: u.garage && typeof u.garage === 'object' ? u.garage : null,
          best: { drift: intOf(u.best && u.best.drift), air: intOf(u.best && u.best.air) },
        };
      }
      db.current = typeof raw.current === 'string' && hasOwn(db.users, raw.current) ? raw.current : null;
      return db;
    } catch { return blank(); }
  }
  let db = load();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* хранилище недоступно */ } };
  const me = () => (db.current ? db.users[db.current] : null);

  /* ---------- Пароли ---------- */

  const toHex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
  async function hashPassword(pass, saltHex) {
    if (!subtle) return '';
    const key = await subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveBits']);
    const salt = Uint8Array.from(saltHex.match(/../g) || [], (h) => parseInt(h, 16));
    return toHex(await subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 120000, hash: 'SHA-256' }, key, 256));
  }
  const newSalt = () => toHex(crypto.getRandomValues(new Uint8Array(16)));
  const keyOf = (name) => name.trim().toLowerCase();

  /* ---------- Связь с игрой ---------- */

  /** Пока никто не вошёл, рекорды гостя лежат в db.guest; при входе в игру подставляются рекорды аккаунта. */
  function enter(key) {
    const s = G.scores();
    if (!db.current) db.guest = { drift: s.drift, air: s.air }; else { const u = me(); u.best.drift = Math.max(u.best.drift, s.drift); u.best.air = Math.max(u.best.air, s.air); }
    db.current = key; const u = me();
    G.setBest(u.best.drift, u.best.air);
    if (u.garage) G.apply(u.garage);
    save(); paint();
  }
  function leave() {
    const u = me(); const s = G.scores();
    if (u) { u.best.drift = Math.max(u.best.drift, s.drift); u.best.air = Math.max(u.best.air, s.air); u.garage = G.cfg(); }
    db.current = null; G.setBest(db.guest.drift, db.guest.air); save(); paint();
  }
  // автосохранение гаража и рекордов
  let garageTimer = 0;
  G.onChange((cfg) => { if (!db.current) return; clearTimeout(garageTimer); garageTimer = setTimeout(() => { const u = me(); if (u) { u.garage = cfg; save(); } }, 800); });
  setInterval(() => {
    const u = me(); if (!u) return;
    const s = G.scores();
    if (s.drift > u.best.drift || s.air > u.best.air) { u.best.drift = Math.max(u.best.drift, s.drift); u.best.air = Math.max(u.best.air, s.air); save(); if (box && !box.hidden) renderBoard(); }
  }, 3000);
  window.addEventListener('beforeunload', () => { const u = me(); if (u) { const s = G.scores(); u.best.drift = Math.max(u.best.drift, s.drift); u.best.air = Math.max(u.best.air, s.air); u.garage = G.cfg(); save(); } });

  /* ---------- Интерфейс ---------- */

  function h(tag, props = {}, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'class') el.className = v; else if (k === 'text') el.textContent = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) el.setAttribute(k, v === true ? '' : v);
    }
    kids.flat().forEach((c) => (c || c === 0) && el.append(c));
    return el;
  }

  const btn = $('btnAccount'), label = $('accountLabel');
  const box = h('div', { class: 'auth', hidden: true, role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Аккаунт' });
  const card = h('div', { class: 'auth__card' });
  box.append(card); document.body.append(box);
  let tab = 'login', boardMode = 'drift', wasMode = 'garage';

  function paint() { label.textContent = me() ? me().name : 'Войти'; }

  function open() {
    wasMode = G.mode(); G.setMode('garage');
    render(); box.hidden = false;
    const f = card.querySelector('input'); if (f) f.focus();
  }
  function close() { if (box.hidden) return; box.hidden = true; if (wasMode === 'drive') G.setMode('drive'); btn.focus(); }
  btn.addEventListener('click', open);
  box.addEventListener('mousedown', (e) => { if (e.target === box) close(); });
  // Esc закрывает окно аккаунта и не доходит до игры (там он открывает гараж)
  document.addEventListener('keydown', (e) => { if (e.code === 'Escape' && !box.hidden) { e.stopImmediatePropagation(); close(); } }, true);

  function renderBoard() {
    const old = card.querySelector('.auth__board'); if (!old) return;
    const rows = Object.values(db.users).map((u) => ({ name: u.name, score: boardMode === 'air' ? u.best.air : u.best.drift })).filter((r) => r.score > 0).sort((a, b) => b.score - a.score).slice(0, 10);
    old.replaceChildren(
      h('div', { class: 'auth__tabs' },
        h('button', { type: 'button', class: boardMode === 'drift' ? 'on' : '', text: 'Дрифт', onclick: () => { boardMode = 'drift'; renderBoard(); } }),
        h('button', { type: 'button', class: boardMode === 'air' ? 'on' : '', text: 'Небо', onclick: () => { boardMode = 'air'; renderBoard(); } })),
      rows.length
        ? h('ol', {}, rows.map((r, i) => h('li', { class: me() && r.name === me().name ? 'me' : '' }, h('span', { text: `${i + 1}. ${r.name}` }), h('b', { text: r.score.toLocaleString('ru-RU') }))))
        : h('p', { class: 'auth__note', text: 'Пока нет результатов. Прокатитесь, дрифтуйте или облетите кольца: рекорд сохранится в аккаунте.' }));
  }

  function render() {
    const u = me();
    const board = h('div', { class: 'auth__board' });
    const close_ = h('button', { type: 'button', class: 'auth__x', 'aria-label': 'Закрыть', text: '✕', onclick: close });
    if (u) {
      const s = G.scores();
      card.replaceChildren(close_,
        h('h3', { text: u.name }),
        h('p', { class: 'auth__note', text: `Рекорд дрифта: ${Math.max(u.best.drift, s.drift).toLocaleString('ru-RU')} · в небе: ${Math.max(u.best.air, s.air).toLocaleString('ru-RU')}. Гараж и рекорды сохраняются сами, в этом браузере.` }),
        h('button', { type: 'button', class: 'auth__btn auth__btn--ghost', text: 'Выйти из аккаунта', onclick: () => { leave(); render(); } }),
        h('button', { type: 'button', class: 'auth__btn auth__btn--danger', text: 'Удалить аккаунт', onclick: () => { if (confirm('Удалить аккаунт «' + u.name + '» вместе с гаражом и рекордами? Это нельзя отменить.')) { delete db.users[db.current]; leave(); render(); } } }),
        h('h4', { text: 'Таблица рекордов (на этом компьютере)' }), board);
      renderBoard(); return;
    }
    const isReg = tab === 'register', err = h('p', { class: 'auth__err', role: 'alert', hidden: true });
    const name = h('input', { type: 'text', maxlength: 16, minlength: 2, required: true, autocomplete: 'username', placeholder: 'Ваш ник' });
    const pass = h('input', { type: 'password', maxlength: 100, minlength: subtle ? 4 : 0, required: !!subtle, autocomplete: isReg ? 'new-password' : 'current-password', placeholder: subtle ? 'Пароль (от 4 символов)' : 'Пароль не нужен на этом адресе' });
    if (!subtle) pass.disabled = true;
    const go = h('button', { class: 'auth__btn', type: 'submit', text: isReg ? 'Создать аккаунт' : 'Войти' });
    const form = h('form', { class: 'auth__form' }, h('label', {}, h('span', { text: 'Ник' }), name), h('label', {}, h('span', { text: 'Пароль' }), pass), err, go);
    const fail = (t) => { err.textContent = t; err.hidden = false; go.disabled = false; };
    form.addEventListener('submit', async (e) => {
      e.preventDefault(); err.hidden = true; go.disabled = true;
      const nick = name.value.trim().replace(/\s+/g, ' ');
      if (nick.length < 2) return fail('Ник — минимум 2 символа.');
      const key = keyOf(nick);
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') return fail('Такой ник нельзя.');
      if (isReg) {
        if (hasOwn(db.users, key)) return fail('Этот ник уже занят на этом компьютере.');
        const salt = newSalt(), hash = await hashPassword(pass.value, salt);
        const cur = G.cfg();
        db.users[key] = { name: nick, salt, hash, garage: cur, best: { drift: 0, air: 0 } };
        if (!db.current) db.guest = { drift: G.scores().drift, air: G.scores().air };
        db.users[key].best = { drift: 0, air: 0 };
        enter(key);
      } else {
        if (!hasOwn(db.users, key)) return fail('Аккаунт не найден. Создайте его на вкладке «Регистрация».');
        const u = db.users[key];
        if (u.hash && (await hashPassword(pass.value, u.salt)) !== u.hash) return fail('Неверный пароль.');
        enter(key);
      }
      render();
    });
    card.replaceChildren(close_,
      h('h3', { text: isReg ? 'Создайте аккаунт' : 'Вход в аккаунт' }),
      h('p', { class: 'auth__note', text: 'Аккаунт хранится только в этом браузере: без сервера и без интернета. Он сохраняет вашу машину или самолёт и рекорды.' }),
      h('div', { class: 'auth__tabs' },
        h('button', { type: 'button', class: isReg ? '' : 'on', text: 'Вход', onclick: () => { tab = 'login'; render(); } }),
        h('button', { type: 'button', class: isReg ? 'on' : '', text: 'Регистрация', onclick: () => { tab = 'register'; render(); } })),
      form, h('h4', { text: 'Таблица рекордов (на этом компьютере)' }), board);
    renderBoard();
  }

  // продолжаем прежнюю сессию, если аккаунт был открыт
  if (db.current) { const u = me(); G.setBest(u.best.drift, u.best.air); if (u.garage) G.apply(u.garage); }
  paint();
})();
