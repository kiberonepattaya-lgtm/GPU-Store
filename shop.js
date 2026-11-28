/* Аккаунт и заказы: вход, регистрация, личный кабинет, оформление заказа.
   Работает с server.ts (/api/register, /api/login, /api/me, /api/orders).
   Номера банковских карт сайт не принимает. «Онлайн-оплата» сейчас демонстрационная. */

(() => {
  const STATUS = {
    new: 'Принят, менеджер свяжется для подтверждения',
    paid_demo: 'Демо-оплата (деньги не списывались), менеджер свяжется для подтверждения',
  };
  const PAYMENT = { cod: 'Оплата при получении', online_demo: 'Картой онлайн (демо)' };

  let user = null;
  let apiOk = true;
  let afterAuth = null; // что сделать после входа (например, продолжить оформление)

  /* ---------- Мелочи ---------- */

  /** Создаёт элемент; текст всегда через textContent (данные пользователей не попадают в HTML). */
  function h(tag, props = {}, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) el.setAttribute(k, v === true ? '' : v);
    }
    kids.flat().forEach((c) => (c || c === 0) && el.append(c));
    return el;
  }

  const NO_SERVER = 'Сервер магазина не запущен — страница открыта без него.';

  // Сервер нужен не всегда: если сайт открыт как файл (или сервер так и не ответил), аккаунты и заказы работают в браузере (localshop.js)
  let localMode = location.protocol === 'file:', serverSeen = false;
  const localApi = (path, body) => {
    if (!window.LocalShop) { apiOk = false; return Promise.resolve({ ok: false, status: 0, data: { error: NO_SERVER } }); }
    apiOk = true; return window.LocalShop.call(path, body);
  };

  async function api(path, body) {
    if (localMode) return localApi(path, body);
    try {
      const res = await fetch(path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        credentials: 'same-origin',
      });
      // Наш сервер всегда отвечает JSON. Всё остальное (404/405 от Live Server и т. п.) — значит, сервера магазина нет.
      if (!(res.headers.get('content-type') || '').includes('json')) {
        if (!serverSeen) { localMode = true; return localApi(path, body); }
        apiOk = false;
        return { ok: false, status: res.status, data: { error: NO_SERVER } };
      }
      const data = await res.json().catch(() => ({}));
      apiOk = true; serverSeen = true;
      return { ok: res.ok, status: res.status, data };
    } catch {
      if (!serverSeen) { localMode = true; return localApi(path, body); }
      apiOk = false;
      return { ok: false, status: 0, data: { error: NO_SERVER } };
    }
  }

  /** Понятный текст ошибки вместо общего «что-то пошло не так». */
  const errorText = (res, fallback) =>
    res.data.error || (res.status >= 500 ? 'Сервер временно не справляется. Попробуйте через минуту.' : fallback);

  /* ---------- Сервер не запущен ---------- */

  const serverModal = makeModal('Сервер не запущен');

  function renderNoServer() {
    serverModal.body.replaceChildren(
      h('h3', { text: 'Сервер магазина не запущен' }),
      h('p', { class: 'form__note', text: 'Регистрация, вход и заказы хранятся на сервере, а эта страница открыта без него (как файл или через Live Server).' }),
      h('ol', { class: 'howto' },
        h('li', { text: 'Откройте папку сайта и дважды щёлкните файл start.bat.' }),
        h('li', { text: 'Дождитесь, пока в чёрном окне появится строка «GPU Store: http://localhost:3000».' }),
        h('li', {}, 'Откройте в браузере адрес ', h('b', { text: 'http://localhost:3000' }), ' (оставьте чёрное окно открытым).')),
      h('p', { class: 'form__note', text: 'Сейчас вы на адресе: ' + location.origin }),
      h('button', { class: 'btn btn--full', type: 'button', text: 'Открыть версию с сервером', onclick: () => { location.href = 'http://localhost:3000/'; } }),
      h('button', {
        class: 'btn btn--ghost btn--full', type: 'button', text: 'Я запустил — проверить снова',
        onclick: async () => { const r = await api('/api/me'); if (r.ok) { setUser(r.data.user); serverModal.hide(); showToast('Сервер найден'); } else showToast('Сервер всё ещё не отвечает'); },
      }));
    serverModal.show();
  }

  const money = (n) => formatPrice(n);

  /* ---------- Модальные окна ---------- */

  function makeModal(title) {
    const body = h('div', { class: 'modal__info form' });
    const close = h('button', { class: 'modal__close', type: 'button', 'aria-label': 'Закрыть', text: '✕' });
    const box = h('div', { class: 'modal__box modal__box--form', role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, close, body);
    const root = h('div', { class: 'modal', hidden: true }, box);
    document.body.append(root);
    const hide = () => { root.hidden = true; if (![...document.querySelectorAll('.modal')].some((m) => !m.hidden)) document.body.classList.remove('no-scroll'); };
    close.addEventListener('click', hide);
    root.addEventListener('mousedown', (e) => e.target === root && hide());
    document.addEventListener('keydown', (e) => e.key === 'Escape' && !root.hidden && hide());
    return {
      body,
      show() { root.hidden = false; document.body.classList.add('no-scroll'); const f = body.querySelector('input, textarea, button'); if (f) f.focus(); },
      hide,
    };
  }

  const field = (label, input) => h('label', { class: 'field' }, h('span', { text: label }), input);
  const input = (props) => h('input', { required: true, ...props });
  const errorBox = () => h('p', { class: 'form__error', role: 'alert', hidden: true });
  const showError = (box, text) => { box.textContent = text; box.hidden = !text; };

  /* ---------- Вход и регистрация ---------- */

  const authModal = makeModal('Вход');

  async function renderAuth(mode = 'login', note = '') {
    if (!apiOk) { const r = await api('/api/me'); if (!r.ok) return renderNoServer(); }
    const isReg = mode === 'register';
    const err = errorBox();
    const submit = h('button', { class: 'btn btn--full', type: 'submit', text: isReg ? 'Зарегистрироваться' : 'Войти' });

    const name = input({ type: 'text', name: 'name', autocomplete: 'name', minlength: 2, maxlength: 60 });
    const phone = input({ type: 'tel', name: 'phone', autocomplete: 'tel', required: false, placeholder: '+7 …' });
    const email = input({ type: 'text', inputmode: 'email', name: 'email', autocomplete: 'username', maxlength: 254, placeholder: 'Почта' });
    const password = input({ type: 'password', name: 'password', autocomplete: isReg ? 'new-password' : 'current-password', minlength: isReg ? 8 : 1, maxlength: 200 });
    const eye = h('button', {
      class: 'eye', type: 'button', 'aria-label': 'Показать пароль', text: '👁',
      onclick: () => { const show = password.type === 'password'; password.type = show ? 'text' : 'password'; eye.setAttribute('aria-label', show ? 'Скрыть пароль' : 'Показать пароль'); },
    });
    const strength = h('small', { class: 'strength' });
    if (isReg) {
      password.addEventListener('input', () => {
        const v = password.value;
        const score = (v.length >= 8) + (v.length >= 12) + (/[a-zа-я]/i.test(v) && /\d/.test(v)) + /[^\p{L}\d]/u.test(v);
        strength.textContent = !v ? '' : v.length < 8 ? 'Слишком короткий пароль' : ['', 'Простой пароль', 'Нормальный пароль', 'Хороший пароль', 'Надёжный пароль'][Math.max(1, score)];
        strength.dataset.level = v.length < 8 ? '0' : String(Math.max(1, score));
      });
    }

    const form = h('form', { class: 'form__fields', novalidate: false },
      isReg && field('Имя', name),
      field('Почта', email),
      isReg && field('Телефон (необязательно)', phone),
      field(isReg ? 'Пароль (не короче 8 символов)' : 'Пароль', h('span', { class: 'pw' }, password, eye)),
      isReg && strength,
      err, submit);

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      showError(err, '');
      submit.disabled = true;
      submit.textContent = 'Подождите…';
      const payload = isReg
        ? { name: name.value, email: email.value, phone: phone.value, password: password.value }
        : { email: email.value, password: password.value };
      const res = await api(isReg ? '/api/register' : '/api/login', payload);
      submit.disabled = false;
      submit.textContent = isReg ? 'Зарегистрироваться' : 'Войти';
      if (!apiOk) { authModal.hide(); return renderNoServer(); }
      if (!res.ok) return showError(err, errorText(res, 'Не удалось выполнить запрос. Проверьте данные и попробуйте ещё раз.'));
      setUser(res.data.user);
      authModal.hide();
      showToast(isReg ? 'Аккаунт создан. Добро пожаловать!' : 'Вы вошли в аккаунт');
      const next = afterAuth; afterAuth = null;
      if (next) next();
    });

    const tabs = h('div', { class: 'tabs form__tabs' },
      h('button', { type: 'button', class: 'tab' + (isReg ? '' : ' active'), text: 'Вход', onclick: () => renderAuth('login', note) }),
      h('button', { type: 'button', class: 'tab' + (isReg ? ' active' : ''), text: 'Регистрация', onclick: () => renderAuth('register', note) }));

    authModal.body.replaceChildren(
      h('h3', { text: isReg ? 'Создайте аккаунт' : 'Вход в аккаунт' }),
      note && h('p', { class: 'form__note', text: note }),
      localMode && h('p', { class: 'form__note', text: 'Сервер не нужен: аккаунт и заказы хранятся в этом браузере.' }),
      tabs, form);
    authModal.show();
  }

  /* ---------- Кабинет ---------- */

  const accountModal = makeModal('Личный кабинет');

  async function renderAccount(banner = '') {
    if (user && user.role === 'admin') return renderAdmin(banner);
    accountModal.body.parentElement.classList.remove('modal__box--wide');
    accountModal.body.replaceChildren(h('h3', { text: 'Личный кабинет' }), h('p', { class: 'form__note', text: 'Загрузка…' }));
    accountModal.show();
    const res = await api('/api/orders');
    if (res.status === 401) { setUser(null); accountModal.hide(); return renderAuth('login'); }

    const orders = (res.data.orders || []).map((o) => h('div', { class: 'order' },
      h('div', { class: 'order__head' },
        h('b', { text: `Заказ №${o.id}` }),
        h('span', { text: new Date(o.created).toLocaleString('ru-RU', { dateStyle: 'medium', timeStyle: 'short' }) })),
      h('ul', {}, o.items.map((i) => h('li', { text: `${i.name} × ${i.qty} — ${money(i.price * i.qty)}` }))),
      h('div', { class: 'order__foot' },
        h('b', { text: `Итого: ${money(o.total)}` }),
        h('span', { text: `${PAYMENT[o.payment] || o.payment}` })),
      h('p', { class: 'order__status', text: STATUS[o.status] || o.status }),
      h('p', { class: 'order__addr', text: `Доставка: ${o.address}` })));

    accountModal.body.replaceChildren(
      h('h3', { text: user.name }),
      h('p', { class: 'form__note', text: [user.email, user.phone].filter(Boolean).join(' · ') }),
      banner && h('p', { class: 'form__ok', text: banner }),
      h('h4', { text: 'Мои заказы' }),
      orders.length ? h('div', { class: 'orders' }, orders) : h('p', { class: 'form__note', text: 'Заказов пока нет.' }),
      h('button', {
        class: 'btn btn--ghost btn--full', type: 'button', text: 'Выйти из аккаунта',
        onclick: async () => { await api('/api/logout', {}); setUser(null); accountModal.hide(); showToast('Вы вышли из аккаунта'); },
      }),
      h('button', {
        class: 'btn btn--ghost btn--full', type: 'button', text: 'Выйти на всех устройствах',
        onclick: async () => { await api('/api/logout-all', {}); setUser(null); accountModal.hide(); showToast('Все сессии завершены'); },
      }));
  }

  /* ---------- Кабинет администратора (режим без сервера, см. localshop.js) ---------- */

  const AD_TABS = [['stats', 'Статистика'], ['stock', 'Остатки'], ['orders', 'Заказы'], ['settings', 'Настройки']];
  let adminTab = 'stats';
  const tbl = (head, rows) => h('div', { class: 'adm__scroll' }, h('table', { class: 'adm__table' },
    h('thead', {}, h('tr', {}, head.map((t) => h('th', { text: t })))),
    h('tbody', {}, rows.map((r) => h('tr', {}, r.map((c) => h('td', {}, c)))))));
  const kpi = (title, value, hint, good) => h('div', { class: 'adm__kpi' }, h('small', { text: title }), h('b', { text: value }), hint ? h('span', { class: good === false ? 'bad' : 'good', text: hint }) : null);

  async function renderAdmin(banner = '') {
    accountModal.body.parentElement.classList.add('modal__box--wide');
    accountModal.body.replaceChildren(h('h3', { text: 'Кабинет администратора' }), h('p', { class: 'form__note', text: 'Загрузка…' }));
    accountModal.show();
    const res = await api('/api/admin/stats');
    if (res.status === 401 || res.status === 403) { setUser(null); accountModal.hide(); return renderAuth('login'); }
    if (!res.ok) { accountModal.body.replaceChildren(h('h3', { text: 'Кабинет администратора' }), h('p', { class: 'form__error', text: res.data.error || 'Не удалось загрузить данные.' })); return; }
    const s = res.data, k = s.kpi;
    const tabs = h('div', { class: 'tabs form__tabs adm__tabs' }, AD_TABS.map(([key, title]) =>
      h('button', { type: 'button', class: 'tab' + (adminTab === key ? ' active' : ''), text: title, onclick: () => { adminTab = key; renderAdmin(); } })));
    let content;

    if (adminTab === 'stats') {
      const max = Math.max(1, ...s.daily.map((d) => d.r)), maxB = Math.max(1, ...s.brands.map((b) => b.revenue));
      const top = [...s.products].sort((a, b) => b.revenue30 - a.revenue30).slice(0, 6);
      content = h('div', {},
        h('div', { class: 'adm__kpis' },
          kpi('Выручка за 30 дней', money(k.revenue30), `${k.growth >= 0 ? '+' : ''}${k.growth}% к предыдущим 30 дням`, k.growth >= 0),
          kpi('Заказов за 30 дней', String(k.orders30)), kpi('Средний чек', money(k.avg)), kpi('Продано, шт.', String(k.units30)),
          kpi('Стоимость остатков', money(k.stockValue)), kpi('Заканчивается', `${k.lowStock} поз.`, k.lowStock ? 'пополните склад' : 'всё в порядке', k.lowStock === 0)),
        h('h4', { text: 'Выручка по дням (последние 30 дней)' }),
        h('div', { class: 'adm__chart', role: 'img', 'aria-label': 'График выручки по дням' }, s.daily.map((d) => h('i', { style: `height:${Math.max(3, Math.round((d.r / max) * 100))}%`, title: `${d.d}: ${money(d.r)}, заказов ${d.o}` }))),
        h('div', { class: 'adm__axis' }, h('span', { text: s.daily[0] ? s.daily[0].d : '' }), h('span', { text: s.daily.length ? s.daily[s.daily.length - 1].d : '' })),
        h('h4', { text: 'Топ товаров за 30 дней' }),
        tbl(['Товар', 'Продано', 'Выручка', 'Остаток'], top.map((p) => [p.name, `${p.sold30} шт.`, money(p.revenue30), String(p.stock)])),
        h('h4', { text: 'Выручка по брендам' }),
        h('div', { class: 'adm__bars' }, s.brands.map((b) => h('div', {}, h('span', { text: b.brand }), h('i', { style: `width:${Math.round((b.revenue / maxB) * 100)}%` }), h('b', { text: money(b.revenue) })))),
        h('p', { class: 'form__note', text: `За 90 дней: выручка ${money(k.revenue90)}, заказов ${k.orders90}. Данные тестовые, к ним добавляются реальные заказы, оформленные в этом браузере.` }));
    } else if (adminTab === 'stock') {
      const rows = s.products.map((p) => {
        const inp = h('input', { type: 'number', min: 0, max: 9999, value: String(p.stock), class: 'adm__num', 'aria-label': 'Остаток: ' + p.name });
        const state = h('span', { class: 'adm__state ' + (p.stock === 0 ? 'out' : p.stock <= 5 ? 'low' : 'ok'), text: p.stock === 0 ? 'нет в наличии' : p.stock <= 5 ? 'мало' : 'в наличии' });
        const save = h('button', { type: 'button', class: 'btn btn--ghost adm__save', text: 'Сохранить', onclick: async () => {
          const r = await api('/api/admin/stock', { id: p.id, stock: inp.value });
          if (!r.ok) return showToast(r.data.error || 'Не сохранено');
          p.stock = r.data.stock; inp.value = String(p.stock); state.className = 'adm__state ' + (p.stock === 0 ? 'out' : p.stock <= 5 ? 'low' : 'ok');
          state.textContent = p.stock === 0 ? 'нет в наличии' : p.stock <= 5 ? 'мало' : 'в наличии'; showToast('Остаток сохранён');
        } });
        return [p.name, p.brand, money(p.price), h('span', { class: 'adm__edit' }, inp, save), `${p.sold30} шт.`, state];
      });
      content = h('div', {}, h('p', { class: 'form__note', text: 'Остаток уменьшается сам при каждом оформленном заказе. Здесь его можно изменить вручную.' }), tbl(['Товар', 'Бренд', 'Цена', 'Остаток', 'Продано за 30 дн.', 'Статус'], rows));
    } else if (adminTab === 'orders') {
      content = s.recent.length
        ? h('div', {}, h('p', { class: 'form__note', text: 'Заказы, оформленные покупателями в этом браузере (последние 15).' }),
          tbl(['№', 'Дата', 'Покупатель', 'Сумма', 'Оплата', 'Статус'], s.recent.map((o) => [`№${o.id}`, new Date(o.created).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' }), `${o.name} (${o.email})`, money(o.total), PAYMENT[o.payment] || o.payment, STATUS[o.status] || o.status])))
        : h('p', { class: 'form__note', text: 'Реальных заказов пока нет. Войдите как обычный покупатель, оформите заказ — он появится здесь, а остаток товара уменьшится.' });
    } else {
      const pass = h('input', { type: 'password', autocomplete: 'new-password', minlength: 8, maxlength: 200, placeholder: 'Новый пароль (от 8 символов)' });
      const msg = h('p', { class: 'form__note', hidden: true });
      content = h('div', { class: 'adm__settings' },
        h('h4', { text: 'Сменить пароль администратора' }), pass,
        h('button', { type: 'button', class: 'btn btn--full', text: 'Сменить пароль', onclick: async () => {
          const r = await api('/api/admin/password', { password: pass.value }); msg.hidden = false; msg.textContent = r.ok ? 'Пароль изменён.' : (r.data.error || 'Не удалось.'); if (r.ok) pass.value = '';
        } }), msg,
        h('h4', { text: 'Тестовые данные' }),
        h('p', { class: 'form__note', text: 'Продажи за 90 дней и остатки созданы автоматически, чтобы было что смотреть.' }),
        h('button', { type: 'button', class: 'btn btn--ghost btn--full', text: 'Создать тестовые данные заново', onclick: async () => { await api('/api/admin/reset', {}); showToast('Тестовые данные обновлены'); renderAdmin(); } }));
    }

    accountModal.body.replaceChildren(
      h('div', { class: 'adm__head' }, h('h3', { text: 'Кабинет администратора' }), h('span', { class: 'adm__badge', text: 'admin' })),
      h('p', { class: 'form__note', text: [user.name, user.email].filter(Boolean).join(' · ') }),
      banner && h('p', { class: 'form__ok', text: banner }),
      tabs, content,
      h('button', { class: 'btn btn--ghost btn--full', type: 'button', text: 'Выйти из аккаунта', onclick: async () => { await api('/api/logout', {}); setUser(null); accountModal.hide(); showToast('Вы вышли из аккаунта'); } }));
  }

  /* ---------- Оформление заказа ---------- */

  const checkoutModal = makeModal('Оформление заказа');

  function renderCheckout() {
    const lines = Object.entries(cart)
      .map(([id, qty]) => ({ p: findProduct(id), qty }))
      .filter((l) => l.p);
    if (!lines.length) return showToast('Корзина пуста');
    const total = lines.reduce((s, l) => s + l.p.price * l.qty, 0);

    // Ключ заказа: повторная отправка этой же формы не создаст второй заказ
    const orderKey = (crypto.randomUUID && crypto.randomUUID()) ||
      Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
    const err = errorBox();
    const submit = h('button', { class: 'btn btn--full', type: 'submit', text: `Подтвердить заказ на ${money(total)}` });
    const name = input({ type: 'text', name: 'name', autocomplete: 'name', value: user.name, maxlength: 60 });
    const phone = input({ type: 'tel', name: 'phone', autocomplete: 'tel', value: user.phone || '', placeholder: '+7 …' });
    const address = input({ type: 'text', name: 'address', autocomplete: 'street-address', placeholder: 'Город, улица, дом, квартира', minlength: 8, maxlength: 300 });

    const pay = (value, title, hint, checked) => h('label', { class: 'pay' },
      h('input', { type: 'radio', name: 'payment', value, checked }),
      h('span', {}, h('b', { text: title }), h('small', { text: hint })));

    const form = h('form', { class: 'form__fields' },
      h('ul', { class: 'summary' }, lines.map((l) => h('li', {}, h('span', { text: `${l.p.short} × ${l.qty}` }), h('b', { text: money(l.p.price * l.qty) })))),
      h('p', { class: 'form__note', text: total >= FREE_SHIPPING ? '🚚 Доставка бесплатно' : `До бесплатной доставки: ${money(FREE_SHIPPING - total)}` }),
      field('Получатель', name), field('Телефон для связи', phone), field('Адрес доставки', address),
      h('div', { class: 'pays' },
        pay('cod', 'Оплата при получении', 'Оплатите заказ, когда его привезут', true),
        pay('online_demo', 'Картой онлайн (демо)', 'Демонстрационный режим: деньги не списываются, данные карты не нужны', false)),
      err, submit);

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      showError(err, '');
      submit.disabled = true;
      const res = await api('/api/orders', {
        items: lines.map((l) => ({ id: l.p.id, qty: l.qty })),
        name: name.value, phone: phone.value, address: address.value,
        payment: form.elements.payment.value,
        key: orderKey,
      });
      submit.disabled = false;
      if (res.status === 401) { setUser(null); checkoutModal.hide(); afterAuth = renderCheckout; return renderAuth('login', 'Сессия истекла. Войдите снова.'); }
      if (!apiOk) { checkoutModal.hide(); return renderNoServer(); }
      if (!res.ok) return showError(err, errorText(res, 'Не удалось оформить заказ. Проверьте данные и попробуйте ещё раз.'));
      document.getElementById('cartClear').click(); // очищаем корзину штатной кнопкой
      checkoutModal.hide();
      renderAccount(`Заказ №${res.data.order.id} оформлен на сумму ${money(res.data.order.total)}. Менеджер свяжется с вами для подтверждения.`);
    });

    checkoutModal.body.replaceChildren(h('h3', { text: 'Оформление заказа' }), form);
    checkoutModal.show();
  }

  /** Вызывается кнопкой «Оформить заказ» в корзине. */
  window.shopCheckout = () => {
    if (!apiOk) return renderNoServer();
    if (!user) { afterAuth = renderCheckout; return renderAuth('login', 'Войдите или зарегистрируйтесь, чтобы оформить заказ.'); }
    renderCheckout();
  };

  /* ---------- Шапка ---------- */

  function setUser(u) {
    user = u;
    const label = document.getElementById('accountLabel');
    if (label) label.textContent = u ? u.name.split(' ')[0].slice(0, 12) : 'Войти';
  }

  document.addEventListener('DOMContentLoaded', async () => {
    document.getElementById('accountBtn').addEventListener('click', () => {
      if (!apiOk) return renderNoServer();
      user ? renderAccount() : renderAuth('login');
    });
    const res = await api('/api/me');
    if (res.ok) setUser(res.data.user);
  });
})();
