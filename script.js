/* Данные RTX 5090 GAMING OC 32G — по описаниям магазинов (страница gigabyte.com недоступна, отдаёт 403).
   Характеристики остальных карт указаны по справочным данным производителей — перед запуском сверьте их.
   Цены ориентировочные. */
const PRODUCTS = [
  {
    id: 1, brand: 'NVIDIA', name: 'GIGABYTE GeForce RTX 5090 GAMING OC 32G', short: 'GeForce RTX 5090',
    price: 289990, badge: 'Хит',
    desc: 'Флагман с тройной системой охлаждения WINDFORCE и заводским разгоном. Для 4K-гейминга, трассировки лучей и работы с нейросетями.',
    specs: {
      'Графический процессор': 'NVIDIA GeForce RTX 5090',
      'Ядра CUDA': '21 760',
      'Видеопамять': '32 ГБ GDDR7',
      'Шина памяти': '512 бит',
      'Частота ядра (Boost)': '2550 МГц',
      'Интерфейс': 'PCI Express 5.0 x16',
      'Видеовыходы': '3 × DisplayPort 2.1, 1 × HDMI 2.1b',
      'Макс. разрешение': '7680 × 4320',
      'Рекомендуемый БП': '1000 Вт',
      'Размеры': '342 × 152 × 70 мм',
      'Гарантия': '4 года',
    },
    vram: 32, accent: '#76b900', image: 'rtx5090.jpg',
  },
  { id: 2, brand: 'NVIDIA', name: 'GeForce RTX 5080', short: 'GeForce RTX 5080', price: 129990, vram: 16, accent: '#76b900',
    desc: 'Мощная карта для 4K-гейминга с запасом на будущее и поддержкой DLSS 4.',
    specs: { 'Ядра CUDA': '10 752', 'Видеопамять': '16 ГБ GDDR7', 'Шина памяти': '256 бит', 'Интерфейс': 'PCIe 5.0 x16', 'Рекомендуемый БП': '850 Вт' } },
  { id: 3, brand: 'NVIDIA', name: 'GeForce RTX 5070 Ti', short: 'GeForce RTX 5070 Ti', price: 89990, vram: 16, accent: '#76b900',
    desc: 'Оптимальный выбор для игр в 1440p и 4K на высоких настройках.',
    specs: { 'Ядра CUDA': '8 960', 'Видеопамять': '16 ГБ GDDR7', 'Шина памяти': '256 бит', 'Интерфейс': 'PCIe 5.0 x16', 'Рекомендуемый БП': '750 Вт' } },
  { id: 4, brand: 'NVIDIA', name: 'GeForce RTX 5070', short: 'GeForce RTX 5070', price: 64990, vram: 12, accent: '#76b900', badge: 'Выгодно',
    desc: 'Золотая середина для игр в 1440p с трассировкой лучей.',
    specs: { 'Ядра CUDA': '6 144', 'Видеопамять': '12 ГБ GDDR7', 'Шина памяти': '192 бит', 'Интерфейс': 'PCIe 5.0 x16', 'Рекомендуемый БП': '650 Вт' } },
  { id: 5, brand: 'NVIDIA', name: 'GeForce RTX 5060 Ti 16 ГБ', short: 'GeForce RTX 5060 Ti', price: 49990, vram: 16, accent: '#76b900',
    desc: 'Много памяти по доступной цене: отлично для 1080p и 1440p.',
    specs: { 'Ядра CUDA': '4 608', 'Видеопамять': '16 ГБ GDDR7', 'Шина памяти': '128 бит', 'Интерфейс': 'PCIe 5.0 x8', 'Рекомендуемый БП': '600 Вт' } },
  { id: 6, brand: 'NVIDIA', name: 'GeForce RTX 5060', short: 'GeForce RTX 5060', price: 36990, vram: 8, accent: '#76b900',
    desc: 'Недорогая карта для комфортной игры в Full HD.',
    specs: { 'Ядра CUDA': '3 840', 'Видеопамять': '8 ГБ GDDR7', 'Шина памяти': '128 бит', 'Интерфейс': 'PCIe 5.0 x8', 'Рекомендуемый БП': '550 Вт' } },
  { id: 7, brand: 'AMD', name: 'Radeon RX 9070 XT', short: 'Radeon RX 9070 XT', price: 74990, vram: 16, accent: '#ed1c24', badge: 'Хит',
    desc: 'Топовая карта AMD на архитектуре RDNA 4 для 1440p и 4K.',
    specs: { 'Потоковые процессоры': '4 096', 'Видеопамять': '16 ГБ GDDR6', 'Шина памяти': '256 бит', 'Интерфейс': 'PCIe 5.0 x16', 'Рекомендуемый БП': '750 Вт' } },
  { id: 8, brand: 'AMD', name: 'Radeon RX 9070', short: 'Radeon RX 9070', price: 66990, vram: 16, accent: '#ed1c24',
    desc: 'Быстрая и энергоэффективная карта для игр в 1440p.',
    specs: { 'Потоковые процессоры': '3 584', 'Видеопамять': '16 ГБ GDDR6', 'Шина памяти': '256 бит', 'Интерфейс': 'PCIe 5.0 x16', 'Рекомендуемый БП': '650 Вт' } },
  { id: 9, brand: 'AMD', name: 'Radeon RX 9060 XT 16 ГБ', short: 'Radeon RX 9060 XT', price: 44990, vram: 16, accent: '#ed1c24',
    desc: 'Современная архитектура и 16 ГБ памяти для игр в 1080p и 1440p.',
    specs: { 'Потоковые процессоры': '2 048', 'Видеопамять': '16 ГБ GDDR6', 'Шина памяти': '128 бит', 'Интерфейс': 'PCIe 5.0 x16', 'Рекомендуемый БП': '500 Вт' } },
  { id: 10, brand: 'AMD', name: 'Radeon RX 7600', short: 'Radeon RX 7600', price: 26990, vram: 8, accent: '#ed1c24',
    desc: 'Бюджетный вариант для Full HD-гейминга.',
    specs: { 'Потоковые процессоры': '2 048', 'Видеопамять': '8 ГБ GDDR6', 'Шина памяти': '128 бит', 'Интерфейс': 'PCIe 4.0 x8', 'Рекомендуемый БП': '550 Вт' } },
  { id: 11, brand: 'Intel', name: 'Intel Arc B580', short: 'Intel Arc B580', price: 28990, vram: 12, accent: '#0071c5', badge: 'Выгодно',
    desc: 'Лучшее соотношение цены и памяти в классе: 12 ГБ для игр в 1440p.',
    specs: { 'Ядра Xe': '20', 'Видеопамять': '12 ГБ GDDR6', 'Шина памяти': '192 бит', 'Интерфейс': 'PCIe 4.0 x8', 'Рекомендуемый БП': '600 Вт' } },
  { id: 12, brand: 'Intel', name: 'Intel Arc B570', short: 'Intel Arc B570', price: 24990, vram: 10, accent: '#0071c5',
    desc: 'Доступная карта на архитектуре Battlemage для Full HD и 1440p.',
    specs: { 'Ядра Xe': '18', 'Видеопамять': '10 ГБ GDDR6', 'Шина памяти': '160 бит', 'Интерфейс': 'PCIe 4.0 x8', 'Рекомендуемый БП': '550 Вт' } },
];

const CART_KEY = 'gpu-store-cart';
const FREE_SHIPPING = 50000;
const MAX_QTY = 10; // сервер принимает от 1 до 10 штук одной позиции

const $ = (id) => document.getElementById(id);
const formatPrice = (n) => n.toLocaleString('ru-RU') + ' ₽';
const findProduct = (id) => PRODUCTS.find((p) => p.id === Number(id));
/** Экранирование для вставки в innerHTML: любые данные в шаблонах проходят через него. */
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let cart = loadCart();
let currentBrand = 'all';
let modalProductId = null;
let lastFocus = null;

function loadCart() {
  try {
    // Из хранилища берём только известные товары и целые количества 1..MAX_QTY (данные там может подменить кто угодно)
    const raw = JSON.parse(localStorage.getItem(CART_KEY)) || {};
    const clean = {};
    for (const [id, qty] of Object.entries(raw)) {
      const n = Math.trunc(Number(qty));
      if (findProduct(id) && n >= 1) clean[Number(id)] = Math.min(MAX_QTY, n);
    }
    return clean;
  } catch {
    return {};
  }
}

function saveCart() {
  localStorage.setItem(CART_KEY, JSON.stringify(cart));
}

/* ---------- Иллюстрация видеокарты (SVG) ---------- */

function gpuSvg(accent, size = 'card') {
  const id = 'g' + Math.random().toString(36).slice(2, 8);
  return `
  <svg class="gpu gpu--${esc(size)}" viewBox="0 0 320 150" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Видеокарта">
    <defs>
      <linearGradient id="${id}b" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#3a4256"/><stop offset="1" stop-color="#1b2030"/>
      </linearGradient>
      <radialGradient id="${id}f" cx="0.5" cy="0.5" r="0.5">
        <stop offset="0" stop-color="#11141d"/><stop offset="1" stop-color="#232a3a"/>
      </radialGradient>
    </defs>
    <rect x="8" y="22" width="290" height="104" rx="12" fill="url(#${id}b)" stroke="#4a5370"/>
    <rect x="298" y="34" width="10" height="80" rx="2" fill="#aab2c5"/>
    <rect x="20" y="126" width="240" height="8" rx="2" fill="#d9b44a"/>
    ${[70, 160, 250].map((cx) => `
      <g class="gpu__fan" style="transform-origin:${cx}px 74px">
        <circle cx="${cx}" cy="74" r="38" fill="url(#${id}f)" stroke="#4a5370"/>
        ${[0, 60, 120, 180, 240, 300].map((a) =>
          `<path d="M${cx} 74 L${cx - 7} 40 Q${cx} 34 ${cx + 7} 40 Z" fill="#2c3448" transform="rotate(${a} ${cx} 74)"/>`).join('')}
        <circle cx="${cx}" cy="74" r="7" fill="${esc(accent)}"/>
      </g>`).join('')}
    <rect x="20" y="30" width="268" height="3" rx="1.5" fill="${esc(accent)}" opacity=".9"/>
  </svg>`;
}

/* ---------- Каталог ---------- */

function getFilteredProducts() {
  const query = $('search').value.trim().toLowerCase();
  const minVram = Number($('vram').value);
  const sort = $('sort').value;

  const list = PRODUCTS.filter((p) =>
    (currentBrand === 'all' || p.brand === currentBrand) &&
    p.vram >= minVram &&
    (p.name + ' ' + p.brand).toLowerCase().includes(query)
  );

  if (sort === 'price-asc') list.sort((a, b) => a.price - b.price);
  if (sort === 'price-desc') list.sort((a, b) => b.price - a.price);
  if (sort === 'vram-desc') list.sort((a, b) => b.vram - a.vram);

  return list;
}

function renderProducts() {
  const list = getFilteredProducts();
  $('empty').hidden = list.length > 0;
  $('resultCount').textContent = `Найдено: ${list.length}`;
  $('products').innerHTML = list.map((p) => {
    const inCart = cart[p.id] || 0;
    return `
    <article class="card">
      ${p.badge ? `<span class="card__badge">${esc(p.badge)}</span>` : ''}
      <button class="card__img" type="button" data-details="${esc(p.id)}" aria-label="Подробнее: ${esc(p.name)}">
        ${productArt(p)}
      </button>
      <div class="card__body">
        <span class="card__brand brand--${esc(p.brand.toLowerCase())}">${esc(p.brand)}</span>
        <h3 class="card__name">${esc(p.short)}</h3>
        <p class="card__specs">${esc(p.vram)} ГБ · от ${formatPrice(Math.round(p.price / 12))}/мес</p>
        <div class="card__bottom">
          <span class="card__price">${formatPrice(p.price)}</span>
          <button class="btn" type="button" data-add="${esc(p.id)}">${inCart ? `В корзине (${esc(inCart)})` : 'В корзину'}</button>
        </div>
      </div>
    </article>`;
  }).join('');
}

/* ---------- Окно товара ---------- */

function openModal(id) {
  const p = findProduct(id);
  if (!p) return;
  modalProductId = p.id;
  $('modalArt').innerHTML = productArt(p, 'modal');
  $('modalBrand').textContent = p.brand;
  $('modalTitle').textContent = p.name;
  $('modalDesc').textContent = p.desc;
  $('modalPrice').textContent = formatPrice(p.price);
  $('modalCredit').textContent = `Рассрочка 0% — от ${formatPrice(Math.round(p.price / 12))} в месяц на 12 месяцев`;
  $('modalSpecs').innerHTML = Object.entries(p.specs)
    .map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('');
  lastFocus = document.activeElement;
  $('modal').hidden = false;
  document.body.classList.add('no-scroll');
  $('modalClose').focus();
}

function closeModal() {
  if ($('modal').hidden) return;
  $('modal').hidden = true;
  document.body.classList.remove('no-scroll');
  if (lastFocus && lastFocus.isConnected) lastFocus.focus();
  lastFocus = null;
}

/* ---------- Корзина ---------- */

function addToCart(id) {
  if ((cart[id] || 0) >= MAX_QTY) return showToast(`Не больше ${MAX_QTY} шт. одной позиции`);
  cart[id] = (cart[id] || 0) + 1;
  saveCart();
  renderCart();
  renderProducts();
  showToast('Товар добавлен в корзину');
}

function changeQty(id, delta) {
  cart[id] = Math.min(MAX_QTY, (cart[id] || 0) + delta);
  if (cart[id] <= 0) delete cart[id];
  saveCart();
  renderCart();
  renderProducts();
}

function renderCart() {
  const items = Object.entries(cart)
    .map(([id, qty]) => ({ product: findProduct(id), qty }))
    .filter((i) => i.product);

  const total = items.reduce((sum, i) => sum + i.product.price * i.qty, 0);
  const count = items.reduce((sum, i) => sum + i.qty, 0);

  if (String(count) !== $('cartCount').textContent) {
    $('cartCount').classList.remove('bump');
    void $('cartCount').offsetWidth; // перезапуск анимации
    $('cartCount').classList.add('bump');
  }
  $('cartCount').textContent = count;
  $('cartTotal').textContent = formatPrice(total);
  $('cartNote').textContent = !count ? ''
    : total >= FREE_SHIPPING ? '🚚 Доставка бесплатно'
    : `До бесплатной доставки: ${formatPrice(FREE_SHIPPING - total)}`;

  $('cartItems').innerHTML = items.length
    ? items.map(({ product: p, qty }) => `
        <div class="cart-item">
          <span class="cart-item__name">${esc(p.short)}</span>
          <span class="cart-item__price">${formatPrice(p.price * qty)}</span>
          <div class="cart-item__qty">
            <button type="button" data-dec="${esc(p.id)}" aria-label="Меньше">−</button>
            <span>${esc(qty)}</span>
            <button type="button" data-inc="${esc(p.id)}" aria-label="Больше">+</button>
          </div>
          <button class="cart-item__remove" type="button" data-remove="${esc(p.id)}">Удалить</button>
        </div>`).join('')
    : '<p class="cart__empty">Корзина пуста</p>';
}

function openCart(open) {
  $('cart').classList.toggle('open', open);
  $('cart').setAttribute('aria-hidden', String(!open));
  $('overlay').hidden = !open;
}

let toastTimer;
function showToast(text) {
  const toast = $('toast');
  toast.textContent = text;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (toast.hidden = true), 1800);
}

/* ---------- Запуск ---------- */

document.addEventListener('DOMContentLoaded', () => {
  const flagship = findProduct(1);
  $('heroPrice').textContent = formatPrice(flagship.price);
  $('heroArt').innerHTML = productArt(flagship, 'hero');

  renderProducts();
  renderCart();

  ['search', 'vram', 'sort'].forEach((id) => $(id).addEventListener('input', renderProducts));

  $('brandTabs').addEventListener('click', (e) => {
    const tab = e.target.closest('[data-brand]');
    if (!tab) return;
    currentBrand = tab.dataset.brand;
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t === tab));
    renderProducts();
  });

  $('resetFilters').addEventListener('click', () => {
    $('search').value = '';
    $('vram').value = '0';
    $('sort').value = 'default';
    currentBrand = 'all';
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.brand === 'all'));
    renderProducts();
  });

  // Кнопки «В корзину» и «Подробнее» (каталог и главный экран)
  document.addEventListener('click', (e) => {
    const add = e.target.closest('[data-add]');
    if (add) return addToCart(Number(add.dataset.add));
    const details = e.target.closest('[data-details]');
    if (details) openModal(details.dataset.details);
  });

  $('cartItems').addEventListener('click', (e) => {
    const { inc, dec, remove } = e.target.dataset;
    if (inc) changeQty(inc, 1);
    if (dec) changeQty(dec, -1);
    if (remove) {
      delete cart[remove];
      saveCart();
      renderCart();
      renderProducts();
    }
  });

  $('modalAdd').addEventListener('click', () => {
    addToCart(modalProductId);
    closeModal();
  });
  $('modalClose').addEventListener('click', closeModal);
  $('modal').addEventListener('click', (e) => e.target === $('modal') && closeModal());

  $('cartOpen').addEventListener('click', () => openCart(true));
  $('cartClose').addEventListener('click', () => openCart(false));
  $('overlay').addEventListener('click', () => openCart(false));

  // Мобильное меню
  const setMenu = (open) => {
    $('nav').classList.toggle('open', open);
    $('burger').setAttribute('aria-expanded', String(open));
  };
  $('burger').addEventListener('click', () => setMenu(!$('nav').classList.contains('open')));
  $('nav').addEventListener('click', (e) => e.target.closest('a, button') && setMenu(false));

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    setMenu(false);
    openCart(false);
    closeModal();
  });

  // Фокус не уходит из окна товара по Tab
  $('modal').addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    const items = [...$('modal').querySelectorAll('button')];
    const first = items[0], last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });

  $('cartClear').addEventListener('click', () => {
    cart = {};
    saveCart();
    renderCart();
    renderProducts();
  });

  $('checkout').addEventListener('click', () => {
    if (!Object.keys(cart).length) return showToast('Корзина пуста');
    openCart(false);
    window.shopCheckout(); // вход и оформление заказа — в shop.js
  });
});

/* Фото товара, если есть; иначе — схематичная иллюстрация */
function productArt(p, size = 'card') {
  if (p.image) return `<img class="photo photo--${esc(size)}" src="${esc(p.image)}" alt="${esc(p.name)}" loading="${size === 'hero' ? 'eager' : 'lazy'}" decoding="async">`;
  return gpuSvg(p.accent, size);
}
