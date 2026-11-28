/* Магазин без сервера: аккаунты и заказы хранятся в localStorage этого браузера.
   Включается сам, когда сервер недоступен (сайт открыт как файл или через Live Server) — см. api() в shop.js.
   Те же правила, что у сервера: пароль от 8 символов, цены заказа считаются по каталогу, количество 1–10, ключ защиты от дубля.
   Пароль хранится только в виде хэша PBKDF2 (на адресе без https и не localhost хэширования нет — тогда пароль не проверяется).
   Данные не уходят в сеть и не переносятся между устройствами. Если очистить данные сайта, аккаунты и заказы пропадут. */
(() => {
  'use strict';
  const KEY = 'gpu-store-local-v1';
  const subtle = window.crypto && window.crypto.subtle ? window.crypto.subtle : null;
  const enc = new TextEncoder();
  const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const COMMON = new Set(['12345678', '123456789', '1234567890', '11111111', '00000000', 'password', 'password1', 'qwertyui', 'qwerty123', 'iloveyou', 'admin123', '1q2w3e4r', 'abc12345', 'abcd1234', 'йцукенгш']);

  const blank = () => ({ v: 1, current: null, seq: 0, users: {}, stock: null, demo: null });
  function load() {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (!raw || typeof raw !== 'object' || typeof raw.users !== 'object') return blank();
      const db = blank();
      db.seq = Math.max(0, Math.trunc(Number(raw.seq)) || 0);
      for (const [email, u] of Object.entries(raw.users)) {
        if (email === '__proto__' || !u || typeof u.name !== 'string') continue;
        db.users[email] = { name: u.name.slice(0, 60), phone: typeof u.phone === 'string' ? u.phone.slice(0, 25) : null, salt: String(u.salt || ''), hash: String(u.hash || ''), orders: Array.isArray(u.orders) ? u.orders.slice(0, 200) : [], role: u.role === 'admin' ? 'admin' : 'user' };
      }
      if (raw.stock && typeof raw.stock === 'object') { db.stock = {}; for (const [k, v] of Object.entries(raw.stock)) { const n = Math.trunc(Number(v)); if (/^\d{1,4}$/.test(k) && n >= 0 && n <= 9999) db.stock[k] = n; } }
      if (Array.isArray(raw.demo)) db.demo = raw.demo.filter((x) => x && typeof x.d === 'string' && Number.isFinite(x.o) && Number.isFinite(x.r) && x.u && typeof x.u === 'object').slice(-120);
      db.current = typeof raw.current === 'string' && hasOwn(db.users, raw.current) ? raw.current : null;
      return db;
    } catch { return blank(); }
  }
  let db = load();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* хранилище недоступно */ } };

  const toHex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
  async function hashPassword(pass, saltHex) {
    if (!subtle) return '';
    const key = await subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveBits']);
    const salt = Uint8Array.from(saltHex.match(/../g) || [], (h) => parseInt(h, 16));
    return toHex(await subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 120000, hash: 'SHA-256' }, key, 256));
  }
  const clean = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max) : '');
  const validEmail = (e) => /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(e);
  const validPhone = (p) => { const n = p.replace(/\D/g, '').length; return n >= 10 && n <= 15; };
  const pub = (u, email) => ({ email, name: u.name, phone: u.phone, role: u.role === 'admin' ? 'admin' : 'user' });
  const res = (status, data) => ({ ok: status >= 200 && status < 300, status, data });
  const fail = (error, status = 400) => res(status, { error });

  const failures = []; // времена неудачных входов: простое ограничение перебора
  const tooMany = () => { const now = Date.now(); while (failures.length && now - failures[0] > 600000) failures.shift(); return failures.length >= 8; };

  function passwordProblem(p, email) {
    if (p.length < 8 || p.length > 200) return 'Пароль — от 8 до 200 символов.';
    const low = p.toLowerCase();
    if (COMMON.has(low) || new Set(low).size < 4) return 'Слишком простой пароль, придумайте другой.';
    const local = email.split('@')[0];
    if (local.length >= 4 && low.includes(local)) return 'Пароль не должен содержать вашу почту.';
    return '';
  }

  /* ---------- Администратор: остатки и статистика продаж (тестовые данные) ---------- */

  const ADMIN_EMAIL = 'admin@gpustore.local', ADMIN_PASS = 'Admin2026!';
  const catalog = () => (typeof PRODUCTS !== 'undefined' && Array.isArray(PRODUCTS) ? PRODUCTS : []);
  const dayKey = (t) => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const seeded = (seed) => { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; };

  /** 90 дней пробных продаж: в выходные продаётся больше, к текущему дню спрос растёт, самые ходовые — 5070, 9070 XT и Arc B580. */
  function genDemo() {
    const rnd = seeded(20260101), list = catalog(), out = [];
    const w = list.map((p) => ({ p, w: (1 / Math.sqrt(p.price / 20000)) * (p.id === 4 || p.id === 7 || p.id === 11 ? 2.2 : p.id === 1 ? 0.35 : 1) })), tw = w.reduce((s, x) => s + x.w, 0);
    const pick = () => { let r = rnd() * tw; for (const x of w) { r -= x.w; if (r <= 0) return x.p; } return w[0].p; };
    for (let i = 89; i >= 0; i--) {
      const t = Date.now() - i * 86400000, dow = new Date(t).getDay(), trend = 1 + ((90 - i) / 90) * 0.35;
      const n = Math.round((4 + rnd() * 6 + (dow === 0 || dow === 6 ? 3 : 0)) * trend), units = {};
      let revenue = 0;
      for (let k = 0; k < n; k++) for (let m = 0, c = rnd() < 0.25 ? 2 : 1; m < c; m++) { const p = pick(), q = rnd() < 0.12 ? 2 : 1; units[p.id] = (units[p.id] || 0) + q; revenue += p.price * q; }
      out.push({ d: dayKey(t), o: n, r: revenue, u: units });
    }
    return out;
  }
  function genStock() {
    const rnd = seeded(777), st = {};
    for (const p of catalog()) st[p.id] = p.id === 1 ? 3 : Math.floor(rnd() * 38) + (rnd() < 0.2 ? 0 : 4);
    st[6] = 0; st[10] = 2;                                                                       // для проверки: «нет в наличии» и «мало»
    return st;
  }

  function stats() {
    const list = catalog(), days = new Map(), real = [];
    for (const d of db.demo) days.set(d.d, { d: d.d, o: d.o, r: d.r, u: { ...d.u } });
    for (const [email, u] of Object.entries(db.users)) for (const o of u.orders) {
      real.push({ id: o.id, email, name: u.name, total: o.total, status: o.status, payment: o.payment, created: o.created });
      const k = dayKey(o.created), x = days.get(k) || { d: k, o: 0, r: 0, u: {} };
      x.o++; x.r += o.total; for (const it of o.items) x.u[it.id] = (x.u[it.id] || 0) + it.qty; days.set(k, x);
    }
    const all = [...days.values()].sort((a, b) => a.d.localeCompare(b.d)), last30 = all.slice(-30), prev30 = all.slice(-60, -30);
    const sum = (arr, f) => arr.reduce((s, x) => s + f(x), 0), sold = (arr, id) => sum(arr, (x) => x.u[id] || 0);
    const rev30 = sum(last30, (x) => x.r), rev60 = sum(prev30, (x) => x.r), ord30 = sum(last30, (x) => x.o);
    const products = list.map((p) => ({ id: p.id, name: p.short, brand: p.brand, price: p.price, stock: db.stock[p.id] || 0, sold30: sold(last30, p.id), revenue30: sold(last30, p.id) * p.price, sold90: sold(all, p.id) }));
    const brands = {}; for (const p of products) brands[p.brand] = (brands[p.brand] || 0) + p.revenue30;
    return {
      kpi: { revenue30: rev30, orders30: ord30, units30: sum(products, (p) => p.sold30), avg: ord30 ? Math.round(rev30 / ord30) : 0, growth: rev60 ? Math.round((rev30 / rev60 - 1) * 100) : 0,
        revenue90: sum(all, (x) => x.r), orders90: sum(all, (x) => x.o), lowStock: products.filter((p) => p.stock <= 5).length, stockValue: sum(products, (p) => p.stock * p.price) },
      daily: last30.map(({ d, r, o }) => ({ d, r, o })), products,
      brands: Object.entries(brands).map(([brand, revenue]) => ({ brand, revenue })).sort((a, b) => b.revenue - a.revenue),
      recent: real.sort((a, b) => b.created - a.created).slice(0, 15),
    };
  }

  async function admin(path, get, b) {
    const u = db.current ? db.users[db.current] : null;
    if (!u || u.role !== 'admin') return fail('Доступ только для администратора.', 403);
    if (path === '/api/admin/stats' && get) return res(200, stats());
    if (path === '/api/admin/stock' && !get) {
      const id = Math.trunc(Number(b.id)), n = Math.trunc(Number(b.stock));
      if (!catalog().some((p) => p.id === id) || !(n >= 0 && n <= 9999)) return fail('Остаток — целое число от 0 до 9999.');
      db.stock[id] = n; save(); return res(200, { ok: true, stock: n });
    }
    if (path === '/api/admin/reset' && !get) { db.demo = genDemo(); db.stock = genStock(); save(); return res(200, { ok: true }); }
    if (path === '/api/admin/password' && !get) {
      const pass = typeof b.password === 'string' ? b.password : '';
      const weak = passwordProblem(pass, ADMIN_EMAIL); if (weak) return fail(weak);
      u.salt = toHex(crypto.getRandomValues(new Uint8Array(16))); u.hash = await hashPassword(pass, u.salt); save(); return res(200, { ok: true });
    }
    return fail('Неизвестный запрос.', 404);
  }

  // Первый запуск: создаём администратора (нужен PBKDF2, поэтому только там, где есть crypto.subtle), остатки и пробные продажи
  const ready = (async () => {
    if (subtle && !hasOwn(db.users, ADMIN_EMAIL)) {
      const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
      db.users[ADMIN_EMAIL] = { name: 'Админ', phone: null, salt, hash: await hashPassword(ADMIN_PASS, salt), orders: [], role: 'admin' };
    }
    if (!db.stock) db.stock = genStock();
    if (!db.demo) db.demo = genDemo();
    save();
  })();

  async function register(b) {
    const email = clean(b.email, 254).toLowerCase(), name = clean(b.name, 60), phone = clean(b.phone, 25), password = typeof b.password === 'string' ? b.password : '';
    if (name.length < 2) return fail('Укажите имя (минимум 2 символа).');
    if (!validEmail(email) || email === '__proto__') return fail('Укажите корректную почту.');
    if (phone && !validPhone(phone)) return fail('Проверьте номер телефона.');
    const weak = passwordProblem(password, email); if (weak) return fail(weak);
    if (hasOwn(db.users, email)) return fail('Эта почта уже зарегистрирована. Попробуйте войти.', 409);
    const saltBytes = crypto.getRandomValues(new Uint8Array(16)), salt = toHex(saltBytes);
    db.users[email] = { name, phone: phone || null, salt, hash: await hashPassword(password, salt), orders: [] };
    db.current = email; save();
    return res(201, { user: pub(db.users[email], email) });
  }

  async function login(b) {
    const raw = clean(b.email, 254).toLowerCase(), email = raw === 'admin' ? ADMIN_EMAIL : raw, password = typeof b.password === 'string' ? b.password.slice(0, 200) : '';
    if (tooMany()) return fail('Слишком много попыток входа. Подождите несколько минут.', 429);
    const u = hasOwn(db.users, email) ? db.users[email] : null;
    const ok = u && (u.hash ? (await hashPassword(password, u.salt)) === u.hash : u.role !== 'admin');
    if (!ok) { failures.push(Date.now()); return fail('Неверная почта или пароль.', 401); }
    db.current = email; save();
    return res(200, { user: pub(u, email) });
  }

  function createOrder(b) {
    const u = db.users[db.current];
    const name = clean(b.name, 60), phone = clean(b.phone, 25), address = clean(b.address, 300);
    const payment = b.payment === 'online_demo' ? 'online_demo' : b.payment === 'cod' ? 'cod' : '';
    const idem = typeof b.key === 'string' && /^[A-Za-z0-9-]{16,64}$/.test(b.key) ? b.key : null;
    if (name.length < 2) return fail('Укажите имя получателя.');
    if (!validPhone(phone)) return fail('Укажите телефон для связи.');
    if (address.length < 8) return fail('Укажите адрес доставки.');
    if (!payment) return fail('Выберите способ оплаты.');
    const old = idem ? u.orders.find((o) => o.key === idem) : null;
    if (old) return res(200, { order: { id: old.id, total: old.total, status: old.status, payment: old.payment } });
    if (u.orders.filter((o) => Date.now() - o.created < 3600000).length >= 10) return fail('Слишком много заказов за час. Попробуйте позже.', 429);
    const lines = [];
    for (const it of Array.isArray(b.items) ? b.items.slice(0, 30) : []) {
      const p = typeof findProduct === 'function' ? findProduct(it && it.id) : null;
      if (!p) return fail('В корзине есть товар, которого нет в каталоге.');
      const qty = Number(it.qty);
      if (!(Number.isInteger(qty) && qty >= 1 && qty <= 10)) return fail('Количество одной позиции — от 1 до 10 штук. Измените корзину.');
      const line = lines.find((l) => l.id === p.id);
      if (line) line.qty = Math.min(10, line.qty + qty); else lines.push({ id: p.id, name: p.short, price: p.price, qty });
    }
    if (!lines.length) return fail('Корзина пуста.');
    const total = lines.reduce((s, l) => s + l.price * l.qty, 0);
    const status = payment === 'online_demo' ? 'paid_demo' : 'new';
    const order = { id: ++db.seq, key: idem, items: lines, total, name, phone, address, payment, status, created: Date.now() };
    u.orders.unshift(order);
    for (const l of lines) db.stock[l.id] = Math.max(0, (db.stock[l.id] || 0) - l.qty);
    save();
    return res(201, { order: { id: order.id, total, status, payment } });
  }

  /** Тот же контракт, что у сервера: (путь, тело) -> { ok, status, data }. Нет тела — это GET. */
  async function call(path, body) {
    const get = body === undefined, b = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
    await ready;
    if (path.startsWith('/api/admin/')) return admin(path, get, b);
    if (path === '/api/me') return res(200, { user: db.current ? pub(db.users[db.current], db.current) : null });
    if (path === '/api/register' && !get) return register(b);
    if (path === '/api/login' && !get) return login(b);
    if ((path === '/api/logout' || path === '/api/logout-all') && !get) { db.current = null; save(); return res(200, { ok: true }); }
    if (path === '/api/orders') {
      if (!db.current) return fail(get ? 'Нужно войти.' : 'Войдите, чтобы оформить заказ.', 401);
      if (get) return res(200, { orders: db.users[db.current].orders.slice(0, 50).map(({ key, name, phone, ...o }) => o) });
      return createOrder(b);
    }
    return fail('Недоступно без сервера.', 404);
  }

  window.LocalShop = { call };
})();
