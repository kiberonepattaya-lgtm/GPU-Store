/* ИИ-консультант GPU Store.
   Основной режим: сайт запущен через server.ts (bun server.ts). Каждый вопрос уходит на /api/chat,
   где отвечает СВОЯ локальная модель (Ollama на этом же компьютере, без облака и ключей).
   Ответ приходит потоком — текст появляется по мере генерации. Простые команды («добавь 5070 в
   корзину») сервер выполняет сам.

   Запасной режим: если сервера, Ollama или модели нет (например, сайт открыт как файл), консультант
   отвечает локально по встроенным правилам: подбор по бюджету, сравнение, доставка, гарантия и т.д.

   Свой адрес сервера: window.CHAT_CONFIG = { endpoint: '...' } до загрузки chat.js.
   Запрос: POST { messages: [{role, text}], cart: {id: qty} }
   Ответ:  поток NDJSON: {d:"кусок текста"} … {done:true, items:[id], actions:[{type:'add_to_cart', id, qty} | {type:'open_cart'}]} */

(() => {
  const CONFIG = Object.assign({ endpoint: location.protocol.startsWith('http') ? '/api/chat' : '' }, window.CHAT_CONFIG);
  const STORE_KEY = 'gpu-store-chat';
  const PHONE = '+7 (000) 000-00-00';
  const HOURS = 'ежедневно с 9:00 до 21:00';
  const UNLIMITED = 10_000_000;

  /* ---------- Вспомогательное ---------- */

  const norm = (s) => s.toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
  const money = (n) => formatPrice(n);
  const byId = (id) => PRODUCTS.find((p) => p.id === id);
  const shortName = (p) => p.short.replace(/^(GeForce|Radeon) /, '');

  const modelOf = (p) => (p.name.toLowerCase().match(/\b(b\d{3}|\d{4})\b/) || [])[1];
  const suffixOf = (p) => {
    const n = p.name.toLowerCase();
    return /\bti\b/.test(n) ? 'ti' : /\bxt\b/.test(n) ? 'xt' : '';
  };

  /* ---------- Разбор запроса ---------- */

  /** Модели, упомянутые в тексте: «5070 ti», «rx 9070 xt», «b580» … */
  function findProducts(t) {
    const re = /(?<!\d)(b\d{3}|\d{4})(?!\d)(?:\s*(ti|ти|xt|хт|xт|хt)(?![a-zа-я]))?/g;
    const found = [];
    let m;
    while ((m = re.exec(t))) {
      const suffix = m[2] ? (/^(ti|ти)$/.test(m[2]) ? 'ti' : 'xt') : '';
      const candidates = PRODUCTS.filter((p) => modelOf(p) === m[1]);
      const product = candidates.find((p) => suffixOf(p) === suffix) || candidates[0];
      if (product && !found.includes(product)) found.push(product);
    }
    return found;
  }

  function parseBudget(t) {
    if (/без огранич|не огранич|любой бюджет|бюджет не важен|деньги не проблема|не важно сколько/.test(t)) return UNLIMITED;
    const re = /(\d{1,3}(?: \d{3})+|\d+(?:[.,]\d+)?)\s*(к(?![а-я])|k(?![a-z])|тыс\w*|т\.?\s?р\.?|руб\w*|₽|р(?![а-я]))?/g;
    let m;
    while ((m = re.exec(t))) {
      let n = parseFloat(m[1].replace(/ /g, '').replace(',', '.'));
      const suffix = m[2] || '';
      if (/^(к|k|тыс|т)/.test(suffix)) n *= 1000;
      const after = t.slice(m.index + m[0].length);
      if (/^\s*(гб|gb|гиг|гц|hz|вт|w\b|мес|fps|фпс)/.test(after)) continue;
      if (n >= 10000 && n <= 1_000_000) return Math.round(n);
    }
    return null;
  }

  const PURPOSES = [
    { id: 'ai', minVram: 16, label: 'нейросетей и ИИ',
      re: /(?<![а-я])ии(?![а-я])|нейросет|нейронк|(?<![a-z])ai(?![a-z])|llm|stable diffusion|ollama|comfyui|машинн\w+ обучен|обучен\w+ (модел|нейро)/ },
    { id: 'work', minVram: 12, label: 'работы и рендеринга',
      re: /рендер|монтаж|blender|3d|davinci|premiere|премьер|after effects|для работы|рабоч\w+ (станц|задач)/ },
    { id: '4k', minVram: 16, label: 'игр в 4K', re: /(?<![a-zа-я0-9])(4k|4к)|uhd|ultra ?hd/ },
    { id: '1440', minVram: 12, cap: 90000, label: 'игр в 1440p', re: /1440|(?<![a-z0-9])2k|(?<![0-9])2к|qhd/ },
    { id: '1080', minVram: 8, cap: 45000, label: 'игр в Full HD', re: /1080|full ?hd|фулл ?hd|fhd|фул ?эйчди/ },
    { id: 'games', minVram: 8, label: 'игр', re: /игр|гейм|game|играть|cs ?2|dota|дота|fortnite|cyberpunk|киберпанк|warzone|gta/ },
  ];

  function parseBrand(t) {
    if (/nvidia|нвидиа|geforce|джифорс|(?<![a-z])rtx|гтх/.test(t)) return 'NVIDIA';
    if (/(?<![a-z])amd|radeon|радеон|(?<![а-я])амд(?![а-я])|(?<![a-z])rx ?\d/.test(t)) return 'AMD';
    if (/(?<![a-z])intel|(?<![a-z])arc(?![a-z])|интел/.test(t)) return 'Intel';
    return null;
  }

  function parseCriteria(t) {
    const purpose = PURPOSES.find((p) => p.re.test(t));
    return {
      budget: parseBudget(t),
      purpose: purpose ? purpose.id : null,
      brand: parseBrand(t),
    };
  }
  const hasCriteria = (c) => c.budget || c.purpose || c.brand;

  /* ---------- Подбор ---------- */

  function pick({ budget, purpose, brand }) {
    const def = PURPOSES.find((p) => p.id === purpose);
    const open = !budget || budget >= UNLIMITED;
    const limit = open ? (def && def.cap) || Infinity : budget;

    let pool = PRODUCTS.filter((p) => (!brand || p.brand === brand) && p.price <= limit);
    if (!pool.length) return { product: null, relaxed: false };

    let relaxed = false;
    if (def) {
      const enough = pool.filter((p) => p.vram >= def.minVram);
      if (enough.length) pool = enough; else relaxed = true;
    }

    const memoryFirst = purpose === 'ai' || purpose === 'work';
    pool.sort((a, b) => (memoryFirst && b.vram !== a.vram ? b.vram - a.vram : b.price - a.price));
    const product = pool[0];

    // Бюджетная альтернатива: заметно дешевле, но не хуже по требованиям
    const alt = [...pool].sort((a, b) => b.price - a.price)
      .find((p) => p !== product && p.price <= product.price * 0.8 &&
        (!memoryFirst || p.vram >= Math.min(product.vram, def.minVram)));
    return { product, alt: alt || null, relaxed };
  }

  const purposeLabel = (id) => (PURPOSES.find((p) => p.id === id) || {}).label || 'ваших задач';

  /* ---------- Ответы ---------- */

  const A = (text, extra = {}) => ({ text, ...extra });
  const items = (...list) => list.filter(Boolean).map((p) => p.id);

  const ASK_CHIPS = [
    'Игры в Full HD до 30 000 ₽',
    'Игры в 1440p до 70 000 ₽',
    '4K-гейминг без ограничений',
    'Нейросети и ИИ до 150 000 ₽',
  ];
  const TOPIC_CHIPS = ['Подобрать видеокарту', 'Доставка', 'Рассрочка', 'Гарантия'];

  const state = { history: [], ctx: { budget: null, purpose: null, brand: null, asking: false, last: null, lastTop: null } };

  // «Мозг» консультанта (brain.js): база знаний, расчёты, честные ответы вне темы
  const brain = typeof window.createBrain === 'function'
    ? window.createBrain({ PRODUCTS, money, shortName, findProducts, parseBudget, PHONE, HOURS })
    : null;

  function recommend(opts = {}) {
    const ctx = state.ctx;
    ctx.asking = false;

    if (!ctx.budget && !ctx.purpose && !ctx.brand && !opts.force) {
      ctx.asking = true;
      return A('С удовольствием помогу выбрать! Для каких задач нужна видеокарта (игры, 4K, нейросети, работа) и какой у вас бюджет? Можно написать своими словами, например: «для игр в 1440p до 70 000».', { chips: ASK_CHIPS });
    }

    // Нет бюджета — предложим три уровня
    if (!ctx.budget) {
      if (!opts.force) {
        ctx.asking = true;
        return A(`Понял: ${ctx.purpose ? purposeLabel(ctx.purpose) : 'видеокарта'}${ctx.brand ? ', ' + ctx.brand : ''}. Какой у вас бюджет?`, {
          chips: ['До 30 000 ₽', 'До 50 000 ₽', 'До 90 000 ₽', 'До 150 000 ₽', 'Без ограничений'],
        });
      }
      const tiers = [30000, 70000, 140000]
        .map((budget) => pick({ ...ctx, budget }).product)
        .filter((p, i, arr) => p && arr.indexOf(p) === i);
      ctx.last = 'recommend';
      ctx.lastTop = tiers[0] ? tiers[0].id : null;
      return A(`Тогда вот три уровня для ${purposeLabel(ctx.purpose)}: ${tiers.map((p) => `${p.short} (${money(p.price)})`).join(', ')}. Скажите бюджет — выберу точнее.`, { items: items(...tiers) });
    }

    const { product, alt, relaxed } = pick(ctx);
    const budgetText = ctx.budget < UNLIMITED ? ` с бюджетом до ${money(ctx.budget)}` : '';

    if (!product) {
      const cheapest = PRODUCTS.filter((p) => !ctx.brand || p.brand === ctx.brand).sort((a, b) => a.price - b.price)[0];
      return A(`В этом бюджете подходящих карт${ctx.brand ? ' ' + ctx.brand : ''} в каталоге нет. Самая доступная — ${cheapest.short} за ${money(cheapest.price)}.`, { items: items(cheapest), chips: ['До 30 000 ₽', 'До 50 000 ₽', 'Без ограничений'] });
    }

    ctx.last = 'recommend';
    ctx.lastTop = product.id;
    let text = `Для ${purposeLabel(ctx.purpose)}${budgetText} я бы взял ${product.short} — ${money(product.price)}, ${product.vram} ГБ памяти. ${product.desc}`;
    if (relaxed) text = `Карт с таким объёмом памяти в этом бюджете нет, поэтому лучшее из доступного. ` + text;
    if (ctx.purpose === '4k' && product.price < 80000) text += `\n\nДля 4K это скорее нижняя граница по возможностям — если есть возможность, стоит рассмотреть карты дороже.`;
    if (alt) text += `\n\nЕсли хочется сэкономить — ${alt.short} за ${money(alt.price)}.`;
    return A(text, {
      items: items(product, alt),
      chips: ['Подешевле', 'Мощнее', alt && `Сравнить ${shortName(product)} и ${shortName(alt)}`, 'Рассрочка'].filter(Boolean),
    });
  }

  function refine(direction) {
    const ctx = state.ctx;
    const current = byId(ctx.lastTop);
    if (!current) return recommend();
    const pool = PRODUCTS.filter((p) => (!ctx.brand || p.brand === ctx.brand) &&
      (direction === 'less' ? p.price < current.price : p.price > current.price));
    if (!pool.length) {
      return A(direction === 'less'
        ? `${current.short} — самая доступная карта${ctx.brand ? ' ' + ctx.brand : ''} в каталоге.`
        : `${current.short} — самая мощная карта${ctx.brand ? ' ' + ctx.brand : ''} в каталоге.`, { items: items(current) });
    }
    pool.sort((a, b) => (direction === 'less' ? b.price - a.price : a.price - b.price));
    const next = pool[0];
    ctx.lastTop = next.id;
    return A(direction === 'less'
      ? `Ступенью ниже: ${next.short} — ${money(next.price)}, ${next.vram} ГБ. Экономия ${money(current.price - next.price)}.`
      : `Ступенью выше: ${next.short} — ${money(next.price)}, ${next.vram} ГБ. Доплата ${money(next.price - current.price)}.`,
      { items: items(next), chips: ['Подешевле', 'Мощнее', `Сравнить ${shortName(current)} и ${shortName(next)}`] });
  }

  function compare(list) {
    const [a, b, c] = list.slice(0, 3);
    const line = (p) => `• ${p.short}: ${money(p.price)}, ${p.specs['Видеопамять']}, шина ${p.specs['Шина памяти']}, БП от ${p.specs['Рекомендуемый БП']}`;
    const group = [a, b, c].filter(Boolean);
    let text = 'Сравнение:\n' + group.map(line).join('\n');
    const cheaper = [...group].sort((x, y) => x.price - y.price);
    const mem = [...group].sort((x, y) => y.vram - x.vram);
    text += `\n\nДешевле всех — ${cheaper[0].short}`;
    text += cheaper[1] ? ` (на ${money(cheaper[1].price - cheaper[0].price)} дешевле, чем ${cheaper[1].short}).` : '.';
    text += mem[0].vram > mem[mem.length - 1].vram ? ` Больше всего памяти у ${mem[0].short} — ${mem[0].vram} ГБ.` : ' Объём памяти одинаковый.';
    state.ctx.last = 'recommend';
    state.ctx.lastTop = mem[0].id;
    return A(text, { items: items(...group), chips: ['Подобрать видеокарту', 'Рассрочка'] });
  }

  function aboutProduct(p, t) {
    state.ctx.last = 'recommend';
    state.ctx.lastTop = p.id;
    const monthly = money(Math.round(p.price / 12));
    const priceText = `${p.short} — ${money(p.price)}. В рассрочку 0% на 12 месяцев — от ${monthly} в месяц.`;
    let text;
    if (/блок питан|(?<![а-я])бп(?![а-я])|ватт|(?<![а-я])вт(?![а-я])|питани/.test(t)) {
      text = `Для ${p.short} рекомендуется блок питания не менее ${p.specs['Рекомендуемый БП']}.`;
    } else if (/наличи|в продаже|на складе/.test(t)) {
      text = p.id === 1
        ? `Да, ${p.short} (GIGABYTE RTX 5090 GAMING OC 32G) в наличии.`
        : `Актуальное наличие ${p.short} подтвердит менеджер: ${PHONE} (${HOURS}).`;
    } else if (/цена|стоит|стоимост|почем|рассрочк|в месяц/.test(t)) {
      text = priceText;
    } else if (/памят|vram|(?<![а-я])гб(?![а-я])|гигабайт/.test(t)) {
      text = `У ${p.short} ${p.specs['Видеопамять']}, шина ${p.specs['Шина памяти']}.`;
    } else if (/сколько/.test(t)) {
      text = priceText; // голое «сколько» — скорее про цену
    } else {
      text = `${p.short}: ${p.desc}\n\n• Память: ${p.specs['Видеопамять']}\n• Шина: ${p.specs['Шина памяти']}\n• Рекомендуемый БП: ${p.specs['Рекомендуемый БП']}\n• Цена: ${money(p.price)} (или от ${monthly}/мес)`;
    }
    return A(text, { items: items(p), chips: ['Подешевле', 'Мощнее', 'Доставка'] });
  }

  function catalogOverview() {
    const brands = ['NVIDIA', 'AMD', 'Intel'].map((b) => {
      const list = PRODUCTS.filter((p) => p.brand === b);
      const prices = list.map((p) => p.price);
      return `• ${b}: ${list.length} моделей, от ${money(Math.min(...prices))} до ${money(Math.max(...prices))}`;
    });
    return A(`В каталоге ${PRODUCTS.length} видеокарт:\n${brands.join('\n')}\n\nМогу подобрать подходящую под ваш бюджет и задачи.`, { chips: ['Подобрать видеокарту', 'Самая мощная', 'Самая дешёвая'] });
  }

  function cartSummary() {
    const rows = Object.entries(cart).map(([id, qty]) => ({ p: byId(Number(id)), qty })).filter((r) => r.p);
    if (!rows.length) return A('В корзине пока пусто. Подобрать что-нибудь?', { chips: ['Подобрать видеокарту'] });
    const total = rows.reduce((s, r) => s + r.p.price * r.qty, 0);
    const note = total >= FREE_SHIPPING ? 'Доставка бесплатно 🚚' : `До бесплатной доставки: ${money(FREE_SHIPPING - total)}`;
    return A(`В корзине:\n${rows.map((r) => `• ${r.p.short} × ${r.qty} — ${money(r.p.price * r.qty)}`).join('\n')}\n\nИтого: ${money(total)}. ${note}`, { chips: [{ label: 'Открыть корзину', cart: true }] });
  }

  const TOPICS = [
    { re: /доставк|привез|курьер|самовывоз|срок(и|ах)? (достав|заказ)|как быстро|когда придет/,
      text: () => '🚚 Отправляем заказ в день оформления. По городу — на следующий день, по стране — от 2 до 5 дней. При заказе от 50 000 ₽ доставка бесплатная; в корзине всегда видно, сколько осталось до бесплатной доставки.' },
    { re: /гаранти|сервис|ремонт|сломает|поломк/,
      text: () => '🛡️ На каждую видеокарту действует официальная гарантия производителя — до 4 лет (на GIGABYTE RTX 5090 GAMING OC — 4 года). Перед отправкой каждая карта проходит стресс-тест и осмотр.' },
    { re: /возврат|вернуть|обмен|не подошл|не понравил/,
      text: () => '↩️ Вернуть видеокарту можно в течение 14 дней, если сохранены упаковка и товарный вид.' },
    { re: /рассрочк|кредит|в долг|частями|по месяцам|ежемесячн/,
      text: () => `💳 Рассрочка 0% на срок до 12 месяцев — без переплат и скрытых комиссий. Ежемесячный платёж указан на карточке товара: например, ${byId(4).short} — от ${money(Math.round(byId(4).price / 12))}/мес.` },
    { re: /оплат|наличн|безналич|картой|рассчит|платеж/,
      text: () => `Способы оплаты лучше уточнить у менеджера: ${PHONE} (${HOURS}). Для крупных покупок доступна рассрочка 0% до 12 месяцев.` },
    { re: /контакт|телефон|номер|адрес|позвон|график|режим работ|часы работ|во сколько|до скольки|почта|e-?mail|написать вам/,
      text: () => `📞 ${PHONE}\n✉️ info@gpustore.example\n🕘 Работаем ${HOURS}.` },
    { re: /наличи|есть в продаж|в запасе|на складе/,
      text: () => 'Флагман GIGABYTE RTX 5090 GAMING OC — в наличии. По остальным моделям актуальное наличие подтвердит менеджер: ' + PHONE + '.' },
    { re: /оператор|менеджер|живой человек|живого человека|сотрудник/,
      text: () => `Конечно! Менеджер ответит по телефону ${PHONE} (${HOURS}) или по почте info@gpustore.example.` },
  ];

  function fallback() {
    return A(`Пока не уверен, что понял вопрос 🤔 Я могу подобрать видеокарту под бюджет и задачи, сравнить модели («5070 или 9070 XT»), подсказать про доставку, гарантию, рассрочку и блок питания. Если нужен человек — ${PHONE}.`, { chips: TOPIC_CHIPS });
  }

  /** Главная функция: текст пользователя → ответ. */
  function localReply(raw) {
    const t = norm(raw);
    const ctx = state.ctx;
    const wasAsking = ctx.asking;
    ctx.asking = false;

    const crit = parseCriteria(t);
    const models = findProducts(t);
    const merge = () => Object.keys(crit).forEach((k) => crit[k] && (ctx[k] = crit[k]));

    // 1. Добавить в корзину (отрицания и вопросы вроде «можно ли заказать…» — не команда; та же проверка, что на сервере)
    const negated = /(^|\s)(не|нельзя|без)\s+(надо\s+|нужно\s+|стоит\s+)?(добав|клад|положи|беру|куп|покуп|заказ)|как (заказать|купить|добавить)|можно ли/.test(t);
    if (models.length === 1 && !negated && /добав|положи|в корзин|беру|покупаю|куплю|заказать|оформи/.test(t)) {
      const before = cart[models[0].id] || 0;
      addToCart(models[0].id);
      ctx.last = 'recommend';
      ctx.lastTop = models[0].id;
      if ((cart[models[0].id] || 0) <= before) {
        return A(`${models[0].short} уже в корзине в максимальном количестве (${MAX_QTY} шт.) — больше добавить нельзя.`, { chips: [{ label: 'Открыть корзину', cart: true }, 'Доставка', 'Рассрочка'] });
      }
      return A(`Готово, ${models[0].short} в корзине 🛒 Итого можно оформить заказ или продолжить выбор.`, { chips: [{ label: 'Открыть корзину', cart: true }, 'Доставка', 'Рассрочка'] });
    }

    // 1.5. Расчёты и точные запросы: «потянет ли», «влезет ли модель 13B», «хватит ли БП», калькулятор, время
    const calc = brain && brain.structured(t, models);
    if (calc) return calc;

    // 2. Сравнение и конкретные модели
    if (models.length >= 2) return compare(models);
    if (models.length === 1) return aboutProduct(models[0], t);

    if (/(rtx|gtx|rx|arc) ?[a-z]?\d{3,4}/.test(t)) {
      return A('Такой модели в каталоге нет 😕 Могу предложить похожую.', { chips: ['Что есть в каталоге', 'Подобрать видеокарту'] }) ;
    }

    // 3. Ответ на уточняющий вопрос консультанта
    if (wasAsking && hasCriteria(crit)) {
      merge();
      return recommend();
    }
    if (wasAsking && /не знаю|любой|без разниц|не важно|все равно|посоветуй сам/.test(t)) {
      return recommend({ force: true });
    }

    // 4. Уточнение предыдущей рекомендации
    const wantsPick = /подбер|посоветуй|порекоменд|рекоменд|помоги выбрать|помоги с выбором|что (лучше )?(купить|взять)|какую .*(взять|выбрать|купить)|выбрать|подскажи .*(карт|видеокарт)|не знаю что (взять|выбрать)/.test(t);
    // 4.0. База знаний: «что такое…», «как…», «сколько нужно…» (не трогаем подбор, частые темы и короткие уточнения)
    const asks = /\?|(?<![а-я])(что|как|какой|какая|какие|какое|почему|зачем|сколько|чем|можно|нужно|нужен|нужна|стоит ли|разниц\w*|отличи\w*|расскажи|объясни|значит|такое|ли)(?![а-я])/.test(t);
    const shortFollowUp = ctx.last === 'recommend' && hasCriteria(crit) && t.split(' ').length <= 4;
    if (brain && !wantsPick && !crit.budget && !shortFollowUp && !TOPICS.some((x) => x.re.test(t)) && (asks || !crit.purpose)) {
      const k = brain.knowledge(t);
      if (k) return k;
    }

    if (ctx.last === 'recommend' && !wantsPick) {
      if (/подешевле|дешевле|дешевый|подешевей|бюджетнее|сэконом|слишком дорого/.test(t)) return refine('less');
      if (/подороже|помощнее|мощнее|покруче|получше|быстрее|помощней/.test(t)) return refine('more');
      if (hasCriteria(crit) && !TOPICS.some((x) => x.re.test(t))) {
        merge();
        return recommend();
      }
    }

    // 5. Частые вопросы
    const topic = TOPICS.find((x) => x.re.test(t));
    if (topic) return A(topic.text(), { chips: ['Подобрать видеокарту', ...TOPIC_CHIPS.slice(1).filter((c) => !topic.re.test(norm(c)))].slice(0, 4) });

    // 6. Подбор
    const buyish = /видеокарт|карт[уыае]|купить|взять|хочу|нужн[аоы]?|ищу|надо/.test(t);
    const shortAnswer = hasCriteria(crit) && t.split(' ').length <= 4;
    const strongCriteria = crit.purpose || crit.budget; // задача или бюджет — уже запрос на подбор
    if (wantsPick || shortAnswer || strongCriteria || (hasCriteria(crit) && buyish)) {
      // Новый запрос на подбор — старые пожелания не тянем
      Object.assign(ctx, { budget: null, purpose: null, brand: null });
      merge();
      return recommend();
    }

    // 7. Рейтинги и каталог
    if (/сам(ую|ая|ый) (дешев|недорог|бюджетн)|минимальн\w+ цен/.test(t)) {
      const p = [...PRODUCTS].sort((a, b) => a.price - b.price)[0];
      return aboutProduct(p, 'цена');
    }
    if (/сам(ую|ая|ый) (дорог|мощн|топов|крут|быстр)|флагман|(?<![а-я])топ(?![а-я])/.test(t)) {
      const p = [...PRODUCTS].sort((a, b) => b.price - a.price)[0];
      return aboutProduct(p, '');
    }
    if (/каталог|ассортимент|что есть|какие (есть )?(видеокарт|карт)|весь список|модели/.test(t)) return catalogOverview();

    // 8. Корзина
    if (/корзин|мой заказ|что я выбрал/.test(t)) return cartSummary();

    // 9. Общение
    if (/^(при+вет|прив(?![а-я])|здрав|здаров|здорово|здоров(?![а-я])|дарова|даров(?![а-я])|добрый|доброе|добрый|хай|хэй|хей|хелло|хеллоу|hello|hey|hi(?![a-z])|ку(?![а-я])|йо(?![а-я])|салам|салют|алло|ку-ку|здасьте|здрасьт|доброго)/.test(t)) {
      return A('Здравствуйте! Я ИИ-консультант GPU Store. Помогу выбрать видеокарту, сравню модели и отвечу на вопросы о доставке и гарантии.', { chips: TOPIC_CHIPS });
    }
    if (/что (ты )?умеешь|чем (ты )?(можешь|поможешь)|твои возможности|помощь|help|что можешь/.test(t)) {
      return A('Я могу подобрать видеокарту под бюджет и задачи, сравнить модели («5070 или 9070 XT»), подсказать блок питания, рассказать про доставку, гарантию, рассрочку и положить товар в корзину.', { chips: TOPIC_CHIPS });
    }
    if (/спасибо|благодар|thanks|(?<![а-я])(круто|отлично|супер)(?![а-я])/.test(t)) {
      return A('Всегда пожалуйста! Если появятся ещё вопросы — я на связи 😊', { chips: ['Подобрать видеокарту', 'Корзина'] });
    }
    if (/(?<![а-я])пока(?![а-я])|до свидания|всего доброго|до встречи|bye/.test(t)) return A('До свидания! Приходите ещё 👋');
    if (/как дела|кто ты|ты бот|ты человек|ты робот|ты ии|как тебя зовут/.test(t)) {
      return A('Я ИИ-консультант магазина GPU Store: подбираю видеокарты и отвечаю на вопросы о покупке. Если нужен живой менеджер — ' + PHONE + '.', { chips: TOPIC_CHIPS });
    }

    return brain ? brain.unknown(t) : fallback();
  }

  const REASONS = {
    ollama_down: 'Ollama не запущена',
    model_missing: 'модель ИИ не скачана',
    busy: 'ИИ занят',
  };

  /** Ответ: сначала свой ИИ на сервере (потоком, по мере генерации), при сбое — локальные правила. */
  async function getReply(raw, onDelta) {
    if (CONFIG.endpoint) {
      // Пока ИИ заведомо недоступен — не шлём заведомо провальные запросы, отвечаем локально и тихо
      if (Date.now() < aiDownUntil) return localReply(raw);
      let why = 'ИИ не отвечает';
      let quiet = false; // 503: статус уже виден в шапке, примечание не нужно
      const myEpoch = epoch;
      const ctrl = new AbortController();
      currentCtrl = ctrl;
      const timer = setTimeout(() => ctrl.abort(), 180000);
      try {
        const res = await fetch(CONFIG.endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            messages: state.history.slice(-10).map((m) => ({ role: m.role, text: m.text })),
            cart,
          }),
          signal: ctrl.signal,
        });

        if (res.ok && res.body && (res.headers.get('content-type') || '').includes('ndjson')) {
          const reader = res.body.getReader();
          const dec = new TextDecoder();
          let buf = '', text = '', final = null, failed = false;
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            buf += dec.decode(value, { stream: true });
            let nl;
            while ((nl = buf.indexOf('\n')) >= 0) {
              const ln = buf.slice(0, nl).trim();
              buf = buf.slice(nl + 1);
              if (!ln) continue;
              let msg;
              try { msg = JSON.parse(ln); } catch { continue; }
              if (!msg || typeof msg !== 'object') continue;
              if (msg.d) { text += msg.d; if (onDelta) onDelta(text); }
              if (msg.error) failed = true;
              if (msg.done) final = msg;
            }
          }
          clearTimeout(timer);
          if (text.trim()) {
            setMode(true);
            const items = (final && Array.isArray(final.items) ? final.items : []).filter((id) => byId(id));
            const actions = final && Array.isArray(final.actions) ? final.actions : [];
            return A(text.trim() + (failed ? ' …' : ''), { items, actions, ai: true });
          }
          why = 'ИИ не ответил';
        } else {
          const data = await res.json().catch(() => ({}));
          if (res.status === 503) { aiDownUntil = Date.now() + 30000; quiet = true; }
          why = res.status === 404 ? 'нет сервера ИИ' : REASONS[data.reason] || REASONS[data.error] || why;
        }
      } catch {
        why = 'ИИ не отвечает';
      }
      clearTimeout(timer);
      if (myEpoch !== epoch) return A(''); // «Начать заново» отменил запрос: локальный ответ не нужен
      setMode(false, why);
      const local = localReply(raw);
      if (!noticeShown && !quiet) {
        noticeShown = true;
        local.text += '\n\n(Отвечает встроенный консультант без внешнего ИИ: хорошо знает каталог и видеокарты, но на посторонние темы не отвечает.)';
      }
      return local;
    }
    setMode(false, 'сайт открыт как файл');
    return localReply(raw);
  }

  let noticeShown = false;
  let aiDownUntil = 0;     // до этого момента ИИ считается недоступным (мс)
  let currentCtrl = null;  // запрос к /api/chat, который сейчас идёт

  /** Показывает в шапке чата, отвечает ли настоящая модель. */
  function setMode(ai, reason = '') {
    const el = $c('chatStatus');
    if (!el) return;
    el.querySelector('span').textContent = ai ? 'свой ИИ на связи · понимает свободную речь' : `${reason || 'базовый режим'} · ответы по правилам`;
    el.querySelector('i').style.background = ai ? '' : '#e8a33d';
  }

  /* ---------- Интерфейс ---------- */

  const $c = (id) => document.getElementById(id);
  let busy = false;
  let epoch = 0; // растёт при «Начать заново», чтобы отбросить запоздавший ответ

  function save() {
    try {
      sessionStorage.setItem(STORE_KEY, JSON.stringify({ history: state.history.slice(-40), ctx: state.ctx }));
    } catch { /* хранилище недоступно */ }
  }

  function restore() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(STORE_KEY));
      if (saved && Array.isArray(saved.history)) {
        state.history = saved.history;
        Object.assign(state.ctx, saved.ctx);
      }
    } catch { /* пустая история */ }
  }

  function messageEl(m, withChips) {
    const row = document.createElement('div');
    row.className = `msg msg--${m.role}`;

    const bubble = document.createElement('div');
    bubble.className = 'msg__bubble';
    bubble.textContent = m.text;
    row.appendChild(bubble);

    (m.items || []).map(byId).filter(Boolean).forEach((p) => {
      const card = document.createElement('div');
      card.className = 'mini';
      const name = document.createElement('div');
      name.className = 'mini__name';
      name.textContent = p.short;
      const meta = document.createElement('div');
      meta.className = 'mini__meta';
      meta.textContent = `${p.vram} ГБ · ${money(p.price)}`;
      const info = document.createElement('div');
      info.append(name, meta);

      const more = document.createElement('button');
      more.type = 'button';
      more.className = 'mini__link';
      more.dataset.details = p.id;
      more.textContent = 'Подробнее';
      const add = document.createElement('button');
      add.type = 'button';
      add.className = 'btn';
      add.dataset.add = p.id;
      add.textContent = 'В корзину';

      const actions = document.createElement('div');
      actions.className = 'mini__actions';
      actions.append(more, add);
      card.append(info, actions);
      row.appendChild(card);
    });

    if (withChips && m.chips && m.chips.length) {
      const chips = document.createElement('div');
      chips.className = 'msg__chips';
      m.chips.forEach((c) => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'chip';
        const label = typeof c === 'string' ? c : c.label;
        chip.textContent = label;
        if (typeof c === 'string') chip.dataset.send = c; else chip.dataset.cart = '1';
        chips.appendChild(chip);
      });
      row.appendChild(chips);
    }
    return row;
  }

  const scrollDown = () => { const log = $c('chatLog'); log.scrollTop = log.scrollHeight; };

  function append(m) {
    state.history.push(m);
    const log = $c('chatLog');
    log.querySelectorAll('.msg__chips').forEach((el) => el.remove());
    log.appendChild(messageEl(m, true));
    scrollDown();
    save();
  }

  function renderAll() {
    const log = $c('chatLog');
    log.innerHTML = '';
    state.history.forEach((m, i) => log.appendChild(messageEl(m, i === state.history.length - 1)));
    scrollDown();
  }

  function showTyping(on) {
    const log = $c('chatLog');
    const old = log.querySelector('.msg--typing');
    if (old) old.remove();
    if (!on) return;
    const row = document.createElement('div');
    row.className = 'msg msg--bot msg--typing';
    row.innerHTML = '<div class="msg__bubble" aria-label="Консультант печатает"><i></i><i></i><i></i></div>';
    log.appendChild(row);
    scrollDown();
  }

  async function send(raw) {
    const text = raw.trim().slice(0, 300);
    if (!text || busy) return;
    busy = true;
    const myEpoch = epoch;
    try {
      $c('chatLog').setAttribute('aria-busy', 'true'); // читалка экрана не зачитывает ответ по кусочкам, пока он идёт потоком
      append({ role: 'user', text });
      showTyping(true);
      const started = Date.now();

      // «Живой» пузырь: текст ответа появляется по мере того, как его генерирует модель
      let live = null;
      const onDelta = (t) => {
        if (myEpoch !== epoch) return;
        showTyping(false);
        if (!live) {
          live = document.createElement('div');
          live.className = 'msg msg--bot';
          live.dataset.live = '1';
          live.innerHTML = '<div class="msg__bubble"></div>';
          $c('chatLog').appendChild(live);
        }
        live.firstChild.textContent = t;
        scrollDown();
      };

      let answer;
      try {
        answer = await getReply(text, onDelta);
      } catch {
        answer = fallback();
      }
      // Для локальных ответов — небольшая пауза «печатает»; ответ модели уже шёл потоком
      const minDelay = answer.ai ? 0 : 400 + Math.min(answer.text.length * 5, 600);
      await new Promise((r) => setTimeout(r, Math.max(0, minDelay - (Date.now() - started))));
      if (myEpoch !== epoch) return;
      if (live) live.remove();
      showTyping(false);
      const { actions = [], ai, ...message } = answer;
      const notes = runActions(actions); // что реально добавилось в корзину — дописываем к ответу
      if (notes.length) message.text += '\n\n' + notes.join('\n');
      append({ role: 'bot', ...message });
    } finally {
      // busy сбрасываем только если «Начать заново» не успело это сделать (и не началась новая отправка)
      if (myEpoch === epoch) {
        busy = false;
        $c('chatLog').removeAttribute('aria-busy');
      }
    }
  }

  /** Действия, которые выбрала модель: корзина. Идентификаторы проверяются по каталогу. */
  function runActions(actions) {
    const notes = [];
    actions.slice(0, 5).forEach((a) => {
      if (a && a.type === 'add_to_cart' && byId(a.id)) {
        const qty = Math.min(5, Math.max(1, Math.trunc(Number(a.qty)) || 1));
        const before = cart[a.id] || 0;
        for (let i = 0; i < qty && (cart[a.id] || 0) < MAX_QTY; i++) addToCart(a.id);
        const added = (cart[a.id] || 0) - before;
        if (added < qty) {
          const name = byId(a.id).short;
          notes.push(added ? `Добавлено только ${added} шт. ${name}: в корзине максимум ${MAX_QTY} шт. одной позиции.` : `${name} уже в корзине в максимальном количестве (${MAX_QTY} шт.), больше добавить нельзя.`);
        }
      } else if (a && a.type === 'open_cart') {
        openCart(true);
      }
    });
    return notes;
  }

  function greet() {
    append({
      role: 'bot',
      text: 'Здравствуйте! Я ИИ-консультант GPU Store 🤖 Подберу видеокарту под ваш бюджет и задачи, сравню модели и отвечу на вопросы о доставке, гарантии и рассрочке. С чего начнём?',
      chips: TOPIC_CHIPS,
    });
  }

  function setOpen(open) {
    $c('chat').hidden = !open;
    $c('chatFab').hidden = open;
    $c('chatFab').setAttribute('aria-expanded', String(open));
    document.body.classList.toggle('chat-open', open);
    if (open) {
      if (!state.history.length) greet();
      scrollDown();
      $c('chatInput').focus();
    }
  }

  function reset() {
    state.history = [];
    state.ctx = { budget: null, purpose: null, brand: null, asking: false, last: null, lastTop: null };
    busy = false;
    epoch++;
    if (currentCtrl) { currentCtrl.abort(); currentCtrl = null; }
    $c('chatLog').removeAttribute('aria-busy');
    $c('chatLog').innerHTML = '';
    greet();
  }

  document.addEventListener('DOMContentLoaded', () => {
    restore();
    renderAll();

    if (CONFIG.endpoint) {
      fetch(CONFIG.endpoint.replace(/\/chat$/, '/health'))
        .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
        .then((h) => {
          setMode(h.ai, REASONS[h.reason] || 'ИИ недоступен');
          if (!h.ai) aiDownUntil = Date.now() + 30000;
        })
        .catch(() => setMode(false, 'нет сервера ИИ'));
    } else {
      setMode(false, 'сайт открыт как файл');
    }

    $c('chatFab').addEventListener('click', () => setOpen(true));
    $c('chatClose').addEventListener('click', () => { setOpen(false); $c('chatFab').focus(); });
    $c('chatReset').addEventListener('click', reset);

    $c('chatForm').addEventListener('submit', (e) => {
      e.preventDefault();
      if (busy) return; // пока идёт ответ, текст в поле не трогаем
      const input = $c('chatInput');
      const value = input.value;
      input.value = '';
      send(value);
    });

    $c('chatLog').addEventListener('click', (e) => {
      const chip = e.target.closest('.chip');
      if (!chip) return;
      if (chip.dataset.cart) return openCart(true);
      send(chip.dataset.send);
    });

    // Любая кнопка на сайте с data-chat-open открывает чат (значение — готовый вопрос)
    document.addEventListener('click', (e) => {
      const opener = e.target.closest('[data-chat-open]');
      if (!opener) return;
      setOpen(true);
      if (opener.dataset.chatOpen) send(opener.dataset.chatOpen);
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !$c('chat').hidden && $c('modal').hidden) {
        setOpen(false);
        $c('chatFab').focus();
      }
    });
  });
})();
