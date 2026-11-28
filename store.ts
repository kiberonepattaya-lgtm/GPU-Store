/* Магазин: регистрация, вход, личный кабинет, заказы. Данные хранятся в SQLite (data.db рядом с сайтом).
   Пароли — только в виде хэша argon2id (Bun.password). Сессия — случайный токен в HttpOnly-cookie,
   в базе лежит только его SHA-256. Цены считаются на сервере по каталогу, цифрам из браузера не доверяем.

   ВАЖНО про оплату: номера банковских карт этот сайт НЕ принимает и не хранит. Онлайн-оплата сейчас — демо
   (деньги не списываются). Для настоящей оплаты подключите платёжного провайдера (ЮKassa, CloudPayments,
   СБП и т. п.): сервер создаёт у него платёж на сумму заказа и отправляет покупателя на страницу оплаты
   провайдера — место для этого помечено «ПОДКЛЮЧЕНИЕ ПРОВАЙДЕРА» в createOrder(). */

import { Database } from "bun:sqlite";
import { createHash, randomBytes } from "node:crypto";
import { join } from "node:path";

type Product = { id: number; short: string; price: number };
type SecLog = (ip: string, reason: string, method: string, path: string) => void;

const DAY = 86_400_000;
const SESSION_TTL = 30 * DAY;
const MAX_SESSIONS_PER_USER = 10;
const MAX_ORDERS_PER_HOUR = 10;
const TRUST_PROXY = process.env.TRUST_PROXY === "1"; // доверять X-Forwarded-Proto только за своим прокси

// Самые частые пароли: даже длиной 8+ символов их подбирают первыми
const COMMON_PASSWORDS = new Set([
  "12345678", "123456789", "1234567890", "12341234", "11111111", "00000000", "password", "password1", "password123",
  "qwertyui", "qwerty123", "qwertyuiop", "qwerty12", "iloveyou", "admin123", "1q2w3e4r", "1qaz2wsx", "qazwsxedc",
  "abc12345", "abcd1234", "12345678a", "a1234567", "йцукенгш", "123qweasd", "zaq12wsx", "football", "monkey123",
]);

export function createStore(root: string, products: Product[], secLog: SecLog = () => {}) {
  const db = new Database(join(root, "data.db"), { create: true });
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, phone TEXT,
      pass TEXT NOT NULL, created INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY, user_id INTEGER NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, items TEXT NOT NULL, total INTEGER NOT NULL,
      name TEXT NOT NULL, phone TEXT NOT NULL, address TEXT NOT NULL, payment TEXT NOT NULL,
      status TEXT NOT NULL, created INTEGER NOT NULL);
  `);
  // Ключ идемпотентности заказа (повторная отправка той же формы не создаёт второй заказ)
  try { db.exec("ALTER TABLE orders ADD COLUMN idem TEXT"); } catch { /* колонка уже есть */ }
  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS orders_idem ON orders(user_id, idem) WHERE idem IS NOT NULL;
    CREATE INDEX IF NOT EXISTS orders_user ON orders(user_id, created);
    CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS sessions_exp ON sessions(expires);
  `);

  const sha = (s: string) => createHash("sha256").update(s).digest("hex");
  const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
    Response.json(data, { status, headers: { "Cache-Control": "no-store", ...headers } });
  const fail = (error: string, status = 400) => json({ error }, status);
  const isUnique = (e: any) => /UNIQUE|constraint/i.test(String(e?.message || e));

  /** Тело запроса как объект: «null», массив или мусор превращаются в пустой объект. */
  async function readBody(req: Request): Promise<any> {
    const b = await req.json().catch(() => null);
    return b && typeof b === "object" && !Array.isArray(b) ? b : {};
  }

  /* ---- ограничение попыток (вход, регистрация) ---- */
  const attempts = new Map<string, number[]>();
  const recent = (key: string, windowMs: number) => {
    const now = Date.now();
    return (attempts.get(key) || []).filter((t) => now - t < windowMs);
  };
  /** Не даём таблице расти бесконечно: убираем устаревшие ключи, при переполнении — самые старые. */
  function prune() {
    if (attempts.size <= 5000) return;
    const now = Date.now();
    for (const [k, v] of attempts) if (!v.length || now - v[v.length - 1] > 3_600_000) attempts.delete(k);
    if (attempts.size > 5000) {
      let drop = attempts.size - 2500;
      for (const k of attempts.keys()) { if (drop-- <= 0) break; attempts.delete(k); }
    }
  }
  /** Считает попытку и сообщает, превышен ли лимит (для регистрации). */
  function tooMany(key: string, limit: number, windowMs: number): boolean {
    const r = recent(key, windowMs);
    if (r.length >= limit) { attempts.set(key, r); return true; }
    r.push(Date.now());
    attempts.set(key, r);
    prune();
    return false;
  }
  const isBlocked = (key: string, limit: number, windowMs: number) => recent(key, windowMs).length >= limit;
  function addFail(key: string, windowMs: number) {
    const r = recent(key, windowMs);
    r.push(Date.now());
    attempts.set(key, r);
    prune();
  }

  /* ---- сессии ---- */
  const cookieOf = (req: Request, name: string) =>
    (req.headers.get("cookie") || "").split(/;\s*/).map((c) => c.split("=")).find(([k]) => k === name)?.[1];

  const isHttps = (req: Request) =>
    new URL(req.url).protocol === "https:" || (TRUST_PROXY && req.headers.get("x-forwarded-proto") === "https");

  function currentUser(req: Request) {
    const token = cookieOf(req, "sid");
    if (!token) return null;
    return db.query(
      `SELECT u.id, u.email, u.name, u.phone FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token = ? AND s.expires > ?`).get(sha(token), Date.now()) as
      { id: number; email: string; name: string; phone: string | null } | null;
  }

  function startSession(req: Request, userId: number): string {
    const token = randomBytes(32).toString("hex");
    db.query("INSERT INTO sessions (token, user_id, expires) VALUES (?, ?, ?)").run(sha(token), userId, Date.now() + SESSION_TTL);
    db.query("DELETE FROM sessions WHERE expires < ?").run(Date.now());
    // Не больше N одновременных сессий на пользователя: самые старые отзываются
    db.query(`DELETE FROM sessions WHERE user_id = ? AND token NOT IN
      (SELECT token FROM sessions WHERE user_id = ? ORDER BY expires DESC LIMIT ?)`).run(userId, userId, MAX_SESSIONS_PER_USER);
    const secure = isHttps(req) ? "; Secure" : "";
    return `sid=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_TTL / 1000}${secure}`;
  }

  const clearCookie = (req: Request) => `sid=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${isHttps(req) ? "; Secure" : ""}`;

  const publicUser = (u: { email: string; name: string; phone: string | null }) => ({ email: u.email, name: u.name, phone: u.phone });

  /** Запросы, меняющие данные: только со своего сайта (Origin обязателен) и строго как JSON (защита от CSRF). */
  function sameOriginJson(req: Request): boolean {
    const origin = req.headers.get("origin");
    if (!origin) return false;
    try { if (new URL(origin).host !== new URL(req.url).host) return false; } catch { return false; }
    return /^application\/json\s*(;|$)/i.test(req.headers.get("content-type") || "");
  }

  /* ---- проверка полей ---- */
  const clean = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max) : "");
  const validEmail = (e: string) => /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(e);
  const validPhone = (p: string) => p.replace(/\D/g, "").length >= 10 && p.replace(/\D/g, "").length <= 15;

  /** Пустая строка — пароль подходит, иначе текст ошибки. */
  function passwordProblem(p: string, email: string): string {
    if (p.length < 8 || p.length > 200) return "Пароль — от 8 до 200 символов.";
    const low = p.toLowerCase();
    if (COMMON_PASSWORDS.has(low) || new Set(low).size < 4) return "Слишком простой пароль, придумайте другой.";
    const local = email.split("@")[0];
    if (local.length >= 4 && low.includes(local)) return "Пароль не должен содержать вашу почту.";
    return "";
  }

  // Заглушка для проверки пароля несуществующего пользователя (одинаковое время ответа)
  const dummyHash = Bun.password.hashSync("not-a-real-password", { algorithm: "argon2id" });

  /* ---- обработчики ---- */

  async function register(req: Request, ip: string) {
    if (tooMany(`reg:${ip}`, 5, 60 * 60_000)) { secLog(ip, "лимит регистраций", "POST", "/api/register"); return fail("Слишком много попыток. Попробуйте позже.", 429); }
    const b = await readBody(req);
    const email = clean(b.email, 254).toLowerCase();
    const name = clean(b.name, 60);
    const phone = clean(b.phone, 25);
    const password = typeof b.password === "string" ? b.password : "";
    if (name.length < 2) return fail("Укажите имя (минимум 2 символа).");
    if (!validEmail(email)) return fail("Укажите корректную почту.");
    if (phone && !validPhone(phone)) return fail("Проверьте номер телефона.");
    const weak = passwordProblem(password, email);
    if (weak) return fail(weak);

    // Хэш считаем всегда, до проверки почты: время ответа не выдаёт, зарегистрирован ли адрес
    const hash = await Bun.password.hash(password, { algorithm: "argon2id" });
    const taken = () => fail("Эта почта уже зарегистрирована. Попробуйте войти.", 409);
    if (db.query("SELECT 1 FROM users WHERE email = ?").get(email)) return taken();
    let id: number;
    try {
      const r = db.query("INSERT INTO users (email, name, phone, pass, created) VALUES (?, ?, ?, ?, ?)")
        .run(email, name, phone || null, hash, Date.now());
      id = Number(r.lastInsertRowid);
    } catch (e) {
      if (isUnique(e)) return taken(); // параллельная регистрация той же почты
      throw e;
    }
    return json({ user: { email, name, phone: phone || null } }, 201, { "Set-Cookie": startSession(req, id) });
  }

  async function login(req: Request, ip: string) {
    const b = await readBody(req);
    const email = clean(b.email, 254).toLowerCase();
    const password = typeof b.password === "string" ? b.password.slice(0, 200) : "";
    // Считаем только НЕУДАЧНЫЕ попытки. Чтобы чужими промахами нельзя было заблокировать владельца аккаунта,
    // основной лимит — на пару «адрес + почта»; общий по почте выше, а по адресу — отдельный.
    const W = 10 * 60_000;
    const kIp = `lf:ip:${ip}`, kPair = `lf:${ip}:${email}`, kEmail = `lf:em:${email}`;
    if (isBlocked(kIp, 20, W) || isBlocked(kPair, 8, W) || isBlocked(kEmail, 40, W)) {
      secLog(ip, "блокировка входа (много неудачных попыток)", "POST", "/api/login");
      return fail("Слишком много попыток входа. Подождите несколько минут.", 429);
    }
    const row = db.query("SELECT id, email, name, phone, pass FROM users WHERE email = ?").get(email) as any;
    const ok = await Bun.password.verify(password, row ? row.pass : dummyHash).catch(() => false);
    if (!row || !ok) {
      addFail(kIp, W); addFail(kPair, W); addFail(kEmail, W);
      return fail("Неверная почта или пароль.", 401);
    }
    attempts.delete(kPair);
    return json({ user: publicUser(row) }, 200, { "Set-Cookie": startSession(req, row.id) });
  }

  function logout(req: Request) {
    const token = cookieOf(req, "sid");
    if (token) db.query("DELETE FROM sessions WHERE token = ?").run(sha(token));
    return json({ ok: true }, 200, { "Set-Cookie": clearCookie(req) });
  }

  /** Выход на всех устройствах: отзываем все сессии пользователя. */
  function logoutAll(req: Request) {
    const u = currentUser(req);
    if (u) db.query("DELETE FROM sessions WHERE user_id = ?").run(u.id);
    return json({ ok: true }, 200, { "Set-Cookie": clearCookie(req) });
  }

  async function createOrder(req: Request, user: NonNullable<ReturnType<typeof currentUser>>, ip: string) {
    const b = await readBody(req);
    const name = clean(b.name, 60);
    const phone = clean(b.phone, 25);
    const address = clean(b.address, 300);
    const payment = b.payment === "online_demo" ? "online_demo" : b.payment === "cod" ? "cod" : "";
    const idem = typeof b.key === "string" && /^[A-Za-z0-9-]{16,64}$/.test(b.key) ? b.key : null;
    if (name.length < 2) return fail("Укажите имя получателя.");
    if (!validPhone(phone)) return fail("Укажите телефон для связи.");
    if (address.length < 8) return fail("Укажите адрес доставки.");
    if (!payment) return fail("Выберите способ оплаты.");

    // Повторная отправка той же формы (двойной клик, повтор запроса) — возвращаем уже созданный заказ
    const existing = idem
      ? db.query("SELECT id, total, status, payment FROM orders WHERE user_id = ? AND idem = ?").get(user.id, idem) as any
      : null;
    if (existing) return json({ order: existing }, 200);

    if ((db.query("SELECT COUNT(*) AS c FROM orders WHERE user_id = ? AND created > ?").get(user.id, Date.now() - 3_600_000) as any).c >= MAX_ORDERS_PER_HOUR) {
      secLog(ip, "лимит заказов в час", "POST", "/api/orders");
      return fail("Слишком много заказов за час. Попробуйте позже или позвоните менеджеру.", 429);
    }

    // Состав и цена — по каталогу на сервере
    const lines: { id: number; name: string; price: number; qty: number }[] = [];
    for (const it of Array.isArray(b.items) ? b.items.slice(0, 30) : []) {
      const p = products.find((x) => x.id === Number(it?.id));
      if (!p) return fail("В корзине есть товар, которого нет в каталоге.");
      const qty = Number(it?.qty);
      if (!(Number.isInteger(qty) && qty >= 1 && qty <= 10)) return fail("Количество одной позиции — от 1 до 10 штук. Измените корзину.");
      const line = lines.find((l) => l.id === p.id);
      if (line) line.qty = Math.min(10, line.qty + qty);
      else lines.push({ id: p.id, name: p.short, price: p.price, qty });
    }
    if (!lines.length) return fail("Корзина пуста.");
    const total = lines.reduce((s, l) => s + l.price * l.qty, 0);

    // ПОДКЛЮЧЕНИЕ ПРОВАЙДЕРА: для настоящей онлайн-оплаты здесь создайте платёж у провайдера на сумму `total`
    // и верните ссылку на его страницу оплаты. Статус «оплачен» ставьте только после подтверждения от провайдера.
    // Пока статус paid_demo — это НЕ оплата: при обработке заказов его нельзя считать оплаченным.
    const status = payment === "online_demo" ? "paid_demo" : "new";

    try {
      const { lastInsertRowid } = db.query(
        `INSERT INTO orders (user_id, items, total, name, phone, address, payment, status, created, idem)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(user.id, JSON.stringify(lines), total, name, phone, address, payment, status, Date.now(), idem);
      return json({ order: { id: Number(lastInsertRowid), total, status, payment } }, 201);
    } catch (e) {
      if (idem && isUnique(e)) {
        const again = db.query("SELECT id, total, status, payment FROM orders WHERE user_id = ? AND idem = ?").get(user.id, idem) as any;
        if (again) return json({ order: again }, 200);
      }
      throw e;
    }
  }

  function listOrders(user: NonNullable<ReturnType<typeof currentUser>>) {
    const rows = db.query("SELECT id, items, total, address, payment, status, created FROM orders WHERE user_id = ? ORDER BY id DESC LIMIT 50").all(user.id) as any[];
    return json({ orders: rows.map((r) => ({ ...r, items: JSON.parse(r.items) })) });
  }

  /** Возвращает Response для /api/register|login|logout|logout-all|me|orders, иначе null. */
  return async function handle(req: Request, url: URL, ip: string): Promise<Response | null> {
    const path = url.pathname;
    if (!["/api/register", "/api/login", "/api/logout", "/api/logout-all", "/api/me", "/api/orders"].includes(path)) return null;

    if (path === "/api/me" && req.method === "GET") {
      const u = currentUser(req);
      return json({ user: u ? publicUser(u) : null });
    }
    if (path === "/api/orders" && req.method === "GET") {
      const u = currentUser(req);
      return u ? listOrders(u) : fail("Нужно войти.", 401);
    }
    if (req.method !== "POST") return fail("method", 405);
    if (!sameOriginJson(req)) return fail("Запрос отклонён.", 403);

    if (path === "/api/register") return register(req, ip);
    if (path === "/api/login") return login(req, ip);
    if (path === "/api/logout") return logout(req);
    if (path === "/api/logout-all") return logoutAll(req);
    if (path === "/api/orders") {
      const u = currentUser(req);
      return u ? createOrder(req, u, ip) : fail("Войдите, чтобы оформить заказ.", 401);
    }
    return null;
  };
}
