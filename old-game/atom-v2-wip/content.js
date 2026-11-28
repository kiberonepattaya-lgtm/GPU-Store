/* Атомный рубеж — данные игры.
   1) Реестр материалов (реальные элементы, минералы и сплавы): из одной записи получаются руда,
      дроблёная руда, порошок, слиток, пластина, проволока, стержень и рецепты их переработки.
   2) Реестр устройств: тип поведения, слоты, энергия, рецепты, рисунок передней панели.
   3) Особые предметы, рецепты, задания-обучение. */
(function () {
  'use strict';
  const AR = (window.AR = window.AR || {});
  const CS = 16, CH = 64, SEA = 20, LAYER = CS * CS;
  Object.assign(AR, { CS, CH, SEA, LAYER });

  /* ---------- блоки природы (id < 64) ---------- */
  const B = {
    AIR: 0, GRASS: 1, DIRT: 2, STONE: 3, SAND: 4, WATER: 5, LOG: 6, LEAVES: 7, PLANKS: 13, COBBLE: 14, GLASS: 15,
    LEADBLK: 19, CONCRETE: 20, FALLOUT: 21, SCORCH: 22, NUKE: 23, BEDROCK: 24, TNT: 25, SNOW: 27, DEADGRASS: 28,
    SANDSTONE: 29, LAVA: 30, LAMP: 31, SLUDGE: 41, BIGTNT: 42, MININUKE: 43, THERMO: 44, DIRTYBOMB: 45, CACTUS: 46,
    ICE: 47, DEADLOG: 48, WATER_F: 49, OIL: 57, BRICKS: 61,
  };
  const I = {};
  AR.B = B; AR.I = I;

  const BLOCKS = [];
  const OPAQ = new Uint8Array(256), SOLID = new Uint8Array(256), LIQUID = new Uint8Array(256), EMIT = new Uint8Array(256);
  const ATT = new Uint8Array(256), ENERGY = new Uint8Array(256), FLUIDN = new Uint8Array(256);
  function def(id, o) {
    if (BLOCKS[id]) throw new Error('Повтор id блока ' + id);
    const bd = Object.assign({
      id, name: '', desc: '', tiles: ['stone'], hard: 1, pick: false, drop: id, solid: true, opaque: true, trans: false,
      liquid: false, light: 0, glow: false, rad: 0, machine: null, shape: 'cube', rot: false, hurt: 0, att: 0,
      energy: false, fluid: false, cat: 'ores',
    }, o);
    BLOCKS[id] = bd;
    OPAQ[id] = bd.opaque && bd.solid ? 1 : 0;
    SOLID[id] = bd.solid ? 1 : 0;
    LIQUID[id] = bd.liquid ? 1 : 0;
    EMIT[id] = bd.light; ATT[id] = bd.att;
    ENERGY[id] = bd.energy ? 1 : 0; FLUIDN[id] = bd.fluid ? 1 : 0;
  }
  const liquid = { solid: false, opaque: false, liquid: true, hard: -1, drop: 0, shape: 'liquid' };
  def(B.AIR, { name: 'Воздух', solid: false, opaque: false, hard: 0, drop: 0, shape: 'none' });
  def(B.GRASS, { name: 'Трава', desc: 'Верхний слой почвы.', tiles: ['grass_top', 'grass_side', 'dirt'], hard: 0.6, drop: B.DIRT, rot: true });
  def(B.DIRT, { name: 'Земля', desc: 'Мягкая почва.', tiles: ['dirt'], hard: 0.5, rot: true });
  def(B.STONE, { name: 'Камень', desc: 'Основная порода. Нужна кирка.', tiles: ['stone'], hard: 2.2, pick: true, drop: 14, rot: true });
  def(B.SAND, { name: 'Песок', desc: 'В печи превращается в стекло.', tiles: ['sand'], hard: 0.5, rot: true });
  def(B.WATER, Object.assign({ name: 'Вода', desc: 'Охлаждает реакторы и турбины. Течёт.', tiles: ['water'], trans: true, att: 2 }, liquid));
  for (let l = 1; l <= 7; l++) def(B.WATER_F + l, Object.assign({ name: 'Вода', tiles: ['water'], trans: true, att: 2 }, liquid));
  def(B.OIL, Object.assign({ name: 'Нефть', desc: 'Залежи в глубине. Пустая канистра — набрать, нефтяная вышка — качать.', tiles: ['oil'], att: 3 }, liquid));
  def(B.LOG, { name: 'Бревно', desc: 'Доски; в печи даёт уголь.', tiles: ['log_top', 'log_side', 'log_top'], hard: 1.4, wood: true });
  def(B.LEAVES, { name: 'Листва', desc: 'Сырьё для лекарств и простых костюмов.', tiles: ['leaves'], hard: 0.25, opaque: false, att: 1, wood: true });
  def(B.PLANKS, { name: 'Доски', desc: 'Строительный блок, топливо.', tiles: ['planks'], hard: 1, wood: true });
  def(B.COBBLE, { name: 'Булыжник', desc: 'Печь, кирки, бетон.', tiles: ['cobble'], hard: 2, pick: true });
  def(B.BRICKS, { name: 'Кирпичи', desc: 'Огнеупорная кладка для доменной печи.', tiles: ['bricks'], hard: 2.5, pick: true });
  def(B.GLASS, { name: 'Стекло', desc: 'Прозрачный блок.', tiles: ['glass'], hard: 0.4, opaque: false, trans: true });
  def(B.LEADBLK, { name: 'Свинцовый блок', desc: 'Лучшая защита от излучения.', tiles: ['leadblk'], hard: 3, pick: true });
  def(B.CONCRETE, { name: 'Бетон', desc: 'Экранирует радиацию и держит обычные взрывы.', tiles: ['concrete'], hard: 4, pick: true });
  def(B.FALLOUT, { name: 'Радиоактивный пепел', desc: 'Осадки после ядерного взрыва. Опасно!', tiles: ['fallout'], hard: 0.4, drop: 0, glow: true, light: 3, rad: 1.2 });
  def(B.SCORCH, { name: 'Выжженная земля', desc: 'Почва после взрыва.', tiles: ['scorch'], hard: 0.6, rad: 0.08, rot: true });
  def(B.BEDROCK, { name: 'Коренная порода', tiles: ['bedrock'], hard: -1, drop: 0, rot: true });
  def(B.SNOW, { name: 'Снег', desc: 'Покрывает горы.', tiles: ['snow', 'snow_side', 'dirt'], hard: 0.4, rot: true });
  def(B.DEADGRASS, { name: 'Мёртвая трава', desc: 'Почва пустоши.', tiles: ['deadgrass_top', 'deadgrass_side', 'dirt'], hard: 0.6, drop: B.DIRT, rot: true });
  def(B.SANDSTONE, { name: 'Песчаник', desc: 'Слой под песком пустыни.', tiles: ['sandstone_top', 'sandstone', 'sandstone_top'], hard: 1.6, pick: true });
  def(B.LAVA, Object.assign({ name: 'Лава', desc: 'Глубоко в пещерах. Обжигает.', tiles: ['lava'], glow: true, light: 15, hurt: 4 }, liquid));
  def(B.LAMP, { name: 'Лампа', desc: 'Яркий источник света.', tiles: ['lamp'], hard: 0.5, glow: true, light: 15, cat: 'machine' });
  def(B.CACTUS, { name: 'Кактус', desc: 'Колючий.', tiles: ['cactus_top', 'cactus_side', 'cactus_top'], hard: 0.4, hurt: 1 });
  def(B.ICE, { name: 'Лёд', desc: 'Замёрзшая вода.', tiles: ['ice'], hard: 0.5, drop: 0 });
  def(B.DEADLOG, { name: 'Мёртвое дерево', desc: 'Сухой ствол из пустоши.', tiles: ['deadlog_top', 'deadlog_side', 'deadlog_top'], hard: 1.2, wood: true });
  def(B.SLUDGE, { name: 'Радиоактивная жижа', desc: 'Утечка отходов. Сильно излучает и обжигает.', tiles: ['sludge'], solid: false, opaque: false, hard: 0.5, drop: 0, glow: true, light: 7, rad: 2.2, hurt: 1, shape: 'liquid' });
  const bomb = (id, name, desc, tile, b, o) => def(id, Object.assign({ name, desc, tiles: [tile + '_top', tile + '_side', tile + '_top'], hard: 1, bomb: b, cat: 'weapon' }, o));
  bomb(B.TNT, 'Взрывчатка', 'ПКМ — поджечь. Взрыв 3,5 блока.', 'tnt', { R: 3.5, fuse: 3, kind: 'tnt' }, { hard: 0.5 });
  bomb(B.BIGTNT, 'Мощный заряд', 'ПКМ — поджечь. Взрыв 7 блоков.', 'bigtnt', { R: 7, fuse: 4, kind: 'tnt' });
  bomb(B.DIRTYBOMB, 'Грязная бомба', 'Слабый взрыв, но огромное радиоактивное заражение (цезий-137).', 'dirty', { R: 4, fuse: 5, kind: 'dirty' }, { rad: 0.8 });
  bomb(B.MININUKE, 'Малый ядерный заряд', 'Урановая пушечная схема: взрыв 13 блоков, гриб, осадки.', 'mini', { R: 13, fuse: 8, kind: 'nuke' }, { rad: 0.25 });
  bomb(B.NUKE, 'Атомная бомба', 'Имплозионная схема: взрыв 22 блока. Таймер 12 с — бегите!', 'nuke', { R: 22, fuse: 12, kind: 'nuke' }, { rad: 0.3 });
  bomb(B.THERMO, 'Термоядерная бомба', 'Двухступенчатая: взрыв 30 блоков. Таймер 15 с.', 'thermo', { R: 30, fuse: 15, kind: 'nuke' }, { rad: 0.3 });

  const ITEMS = {};
  function item(id, o) { ITEMS[id] = Object.assign({ id, name: '', desc: '', max: 64, rad: 0, block: false, cat: 'mat' }, o); return id; }

  /* ---------- реестр материалов ---------- */
  const FM = ['ore', 'crushed', 'dust', 'ingot', 'plate', 'wire', 'rod'], FA = ['dust', 'ingot', 'plate', 'wire', 'rod'], FN = ['ore', 'raw', 'dust'];
  const MATS = [
    { key: 'coal', name: 'Уголь', gen: 'угля', color: [44, 44, 48], forms: FN, rawName: 'Уголь', dustName: 'Угольная пыль', ore: { id: 8, name: 'Угольная руда', c: [30, 30, 32], y: [5, 62], p: 0.45, r: 1.6 } },
    { key: 'iron', name: 'Железо', gen: 'железа', color: [201, 204, 210], forms: FM, by: ['nickel', 0.1], ore: { id: 9, name: 'Железная руда', c: [206, 160, 128], y: [3, 45], p: 0.38 } },
    { key: 'copper', name: 'Медь', gen: 'меди', color: [210, 122, 60], forms: FM, by: ['gold', 0.06], ore: { id: 26, name: 'Медная руда', c: [214, 120, 52], c2: [90, 190, 150], y: [8, 52], p: 0.4 } },
    { key: 'tin', name: 'Олово', gen: 'олова', color: [200, 208, 216], forms: FM, ore: { name: 'Оловянная руда (касситерит)', short: 'Оловянная руда', c: [88, 64, 52], c2: [150, 130, 110], y: [10, 50], p: 0.32 } },
    { key: 'lead', name: 'Свинец', gen: 'свинца', color: [92, 99, 133], forms: FM, by: ['bismuth', 0.15], ore: { id: 10, name: 'Свинцовая руда (галенит)', short: 'Свинцовая руда', c: [76, 84, 132], c2: [170, 178, 210], y: [3, 34], p: 0.36 } },
    { key: 'zinc', name: 'Цинк', gen: 'цинка', color: [168, 180, 184], forms: FM, by: ['silver', 0.06], ore: { name: 'Цинковая руда (сфалерит)', short: 'Цинковая руда', c: [150, 108, 60], c2: [60, 40, 30], y: [5, 40], p: 0.28 } },
    { key: 'nickel', name: 'Никель', gen: 'никеля', color: [200, 196, 154], forms: FM, by: ['cobalt', 0.12], ore: { name: 'Никелевая руда', c: [176, 186, 110], y: [4, 34], p: 0.24 } },
    { key: 'aluminium', name: 'Алюминий', gen: 'алюминия', color: [216, 221, 228], forms: FM, electro: true, ore: { name: 'Боксит', crushed: 'Дроблёный боксит', c: [190, 92, 58], c2: [220, 140, 90], y: [18, 62], p: 0.3, r: 1.8, bio: 'desert' } },
    { key: 'titanium', name: 'Титан', gen: 'титана', color: [154, 160, 184], forms: FM, ore: { name: 'Титановая руда (ильменит)', short: 'Титановая руда', c: [58, 58, 72], c2: [130, 130, 160], y: [3, 30], p: 0.2 } },
    { key: 'tungsten', name: 'Вольфрам', gen: 'вольфрама', color: [96, 98, 108], forms: FM, ore: { name: 'Вольфрамовая руда (вольфрамит)', short: 'Вольфрамовая руда', c: [34, 34, 40], c2: [200, 200, 210], y: [2, 20], p: 0.16 } },
    { key: 'cobalt', name: 'Кобальт', gen: 'кобальта', color: [60, 90, 216], forms: FM, ore: { name: 'Кобальтовая руда', c: [70, 92, 220], y: [2, 28], p: 0.16 } },
    { key: 'lithium', name: 'Литий', gen: 'лития', color: [214, 214, 200], forms: ['ore', 'crushed', 'dust', 'ingot'], electro: true, ore: { name: 'Литиевая руда (сподумен)', short: 'Литиевая руда', c: [222, 186, 212], y: [10, 50], p: 0.2, bio: 'desert' } },
    { key: 'beryllium', name: 'Бериллий', gen: 'бериллия', color: [168, 200, 160], forms: ['ore', 'crushed', 'dust', 'ingot', 'plate'], ore: { name: 'Берилл', crushed: 'Дроблёный берилл', c: [110, 200, 160], y: [5, 30], p: 0.14 } },
    { key: 'gold', name: 'Золото', gen: 'золота', color: [240, 200, 48], forms: FM, ore: { name: 'Золотая руда', c: [250, 212, 60], y: [2, 28], p: 0.14 } },
    { key: 'silver', name: 'Серебро', gen: 'серебра', color: [218, 222, 230], forms: FM, ore: { name: 'Серебряная руда', c: [232, 234, 242], c2: [120, 120, 130], y: [3, 32], p: 0.16 } },
    { key: 'uranium', name: 'Уран', gen: 'урана', color: [70, 120, 56], forms: ['ore', 'crushed', 'dust', 'ingot'], ingotName: 'Природный уран', rad: 0.12, by: ['thorium', 0.08], ore: { id: 11, name: 'Урановая руда (настуран)', short: 'Урановая руда', c: [70, 230, 60], c2: [200, 255, 170], y: [2, 22], p: 0.34, glow: true, light: 6, rad: 0.5 } },
    { key: 'thorium', name: 'Торий', gen: 'тория', color: [184, 166, 144], forms: ['ore', 'crushed', 'dust', 'ingot'], ingotName: 'Торий-232', rad: 0.05, ore: { id: 12, name: 'Ториевая руда (монацит)', short: 'Ториевая руда', c: [196, 108, 64], y: [2, 28], p: 0.2, rad: 0.2 } },
    { key: 'rare', name: 'Редкоземельные металлы', gen: 'редкоземельных металлов', color: [176, 150, 200], forms: ['ore', 'crushed', 'dust'], ore: { name: 'Редкоземельная руда', c: [196, 120, 200], c2: [240, 200, 120], y: [2, 26], p: 0.14 } },
    { key: 'boron', name: 'Бор', gen: 'бора', color: [130, 110, 90], forms: ['ore', 'crushed', 'dust'], ore: { name: 'Бура', crushed: 'Дроблёная бура', c: [238, 238, 228], y: [20, 62], p: 0.26, bio: 'desert' } },
    { key: 'bismuth', name: 'Висмут', gen: 'висмута', color: [206, 180, 206], forms: ['dust', 'ingot', 'rod'] },
    { key: 'sulfur', name: 'Сера', gen: 'серы', color: [232, 220, 60], forms: FN, rawName: 'Сера', ore: { name: 'Серная руда', c: [236, 224, 60], y: [2, 34], p: 0.26, bio: 'waste' } },
    { key: 'saltpeter', name: 'Селитра', gen: 'селитры', color: [238, 238, 238], forms: FN, rawName: 'Селитра', ore: { name: 'Селитровая руда', c: [248, 248, 248], c2: [190, 190, 190], y: [18, 62], p: 0.26, bio: 'desert' } },
    { key: 'fluorite', name: 'Флюорит', gen: 'флюорита', color: [150, 92, 222], forms: FN, rawName: 'Флюорит', ore: { name: 'Флюоритовая руда', c: [160, 96, 230], c2: [90, 220, 200], y: [5, 40], p: 0.2 } },
    { key: 'graphite', name: 'Графит', gen: 'графита', color: [64, 64, 70], forms: FN, rawName: 'Графит', ore: { name: 'Графитовая руда', c: [52, 54, 62], c2: [150, 150, 165], y: [5, 40], p: 0.22 } },
    { key: 'steel', name: 'Сталь', gen: 'стали', color: [141, 147, 156], forms: FA },
    { key: 'bronze', name: 'Бронза', gen: 'бронзы', color: [196, 140, 70], forms: FA },
    { key: 'brass', name: 'Латунь', gen: 'латуни', color: [226, 192, 92], forms: FA },
    { key: 'stainless', name: 'Нержавеющая сталь', gen: 'нержавеющей стали', color: [196, 204, 212], forms: FA },
    { key: 'superalloy', name: 'Жаропрочный сплав', gen: 'жаропрочного сплава', color: [158, 122, 112], forms: FA },
  ];
  const FORM_NAME = { dust: 'Порошок', ingot: 'Слиток', plate: 'Пластина', wire: 'Проволока', rod: 'Стержень' };
  const FORM_DESC = {
    ore: 'Руда: печь → слиток, дробилка → вдвое больше.', crushed: 'Дроблёная руда: дробилка или промывка → порошок и попутные металлы; или сразу в печь.',
    dust: 'Порошок: плавится в слиток, смешивается в сплавы.', ingot: 'Слиток: пресс → пластина, волочильный станок → проволока, прокатный стан → стержни.',
    plate: 'Пластина: корпуса, броня, детали машин.', wire: 'Проволока: катушки, кабели, электроника.', rod: 'Стержень: оси, оболочки ТВЭЛов, инструменты.',
  };
  const MAT = {}, ORES = [];
  let nextItem = 1000, nextOre = 64;
  const RECIPES = [];
  const MR = {};
  const hand = (out, n, need) => RECIPES.push({ out: [out, n], in: need });
  const mr = (type, inp, out, time, o) => { (MR[type] = MR[type] || []).push(Object.assign({ in: inp, out, time }, o)); };
  MATS.forEach((m) => {
    const ids = (MAT[m.key] = { mat: m });
    m.forms.forEach((f) => {
      if (f === 'ore') {
        const o = m.ore, id = o.id != null ? o.id : nextOre++;
        def(id, {
          name: o.short || o.name, desc: o.name + '. ' + (m.forms.indexOf('raw') >= 0 ? 'Даёт «' + m.rawName + '».' : FORM_DESC.ore),
          tiles: ['ore_' + m.key], hard: 2.4 + (o.y[1] < 30 ? 0.6 : 0), pick: true, glow: !!o.glow, light: o.light || 0, rad: o.rad || 0, cat: 'ores', mat: m.key,
        });
        ids.ore = id;
        ORES.push({ id, key: m.key, c: o.c, c2: o.c2, y: o.y, p: o.p, r: o.r || 1.45, bio: o.bio || null });
        return;
      }
      let name;
      if (f === 'crushed') name = m.ore.crushed || 'Дроблёная ' + (m.ore.short || m.ore.name).toLowerCase();
      else if (f === 'raw') name = m.rawName;
      else if (f === 'dust' && m.dustName) name = m.dustName;
      else if (f === 'ingot' && m.ingotName) name = m.ingotName;
      else name = FORM_NAME[f] + ' ' + m.gen;
      const r = { crushed: 1, dust: 0.8, ingot: 1, plate: 0.5, wire: 0.3, rod: 0.5, raw: 1 }[f] || 0;
      ids[f] = item(nextItem++, { name, desc: f === 'raw' ? m.name + ' — минерал.' : FORM_DESC[f], rad: (m.rad || 0) * r, cat: 'mat', mat: m.key, form: f });
    });
  });
  MATS.forEach((m) => { if (m.forms.indexOf('raw') >= 0) BLOCKS[MAT[m.key].ore].drop = MAT[m.key].raw; });
  BLOCKS[MAT.coal.ore].hard = 2.2;
  MATS.forEach((m) => {
    const x = MAT[m.key];
    if (x.ore && x.crushed) mr('crush', [[x.ore, 1]], [[x.crushed, 2]], 3);
    if (x.crushed && x.dust) {
      const out = [[x.dust, 1]];
      if (m.by && MAT[m.by[0]].dust) out.push([MAT[m.by[0]].dust, 1, m.by[1]]);
      mr('crush', [[x.crushed, 1]], out, 2.5);
      mr('wash', [[x.crushed, 1]], [[x.dust, 1]].concat(m.by && MAT[m.by[0]].dust ? [[MAT[m.by[0]].dust, 1, 0.4]] : []), 3);
    }
    if (x.raw && x.dust) mr('crush', [[x.raw, 1]], [[x.dust, 1]], 2);
    if (x.ingot && x.dust) mr('crush', [[x.ingot, 1]], [[x.dust, 1]], 3);
    if (x.ingot) {
      ['ore', 'crushed', 'dust'].forEach((f) => {
        if (!x[f]) return;
        if (m.electro) mr('electro', [[x[f], 1]], [[x.ingot, 1]], 4);
        else mr('smelt', [[x[f], 1]], [[x.ingot, 1]], f === 'dust' ? 2.5 : 3);
      });
      if (x.plate) { mr('press', [[x.ingot, 1]], [[x.plate, 1]], 2); hand(x.plate, 1, [[x.ingot, 2]]); }
      if (x.wire) { mr('wire', [[x.ingot, 1]], [[x.wire, 4]], 2); hand(x.wire, 2, [[x.ingot, 1]]); }
      if (x.rod) { mr('roll', [[x.ingot, 1]], [[x.rod, 3]], 2); hand(x.rod, 2, [[x.ingot, 1]]); }
    }
  });
  Object.assign(I, {
    COAL: MAT.coal.raw, COAL_DUST: MAT.coal.dust, SULFUR: MAT.sulfur.raw, SALTPETER: MAT.saltpeter.raw, FLUORITE: MAT.fluorite.raw, GRAPHITE: MAT.graphite.raw,
    IRON_ING: MAT.iron.ingot, LEAD_ING: MAT.lead.ingot, COPPER_ING: MAT.copper.ingot, STEEL: MAT.steel.ingot, TIN_ING: MAT.tin.ingot,
    U_NAT: MAT.uranium.ingot, U_DUST: MAT.uranium.dust, TH: MAT.thorium.ingot,
  });
  const P = (k) => MAT[k].plate, Wr = (k) => MAT[k].wire, Rd = (k) => MAT[k].rod, In = (k) => MAT[k].ingot, Du = (k) => MAT[k].dust;

  /* ---------- особые предметы (id 300+) ---------- */
  let nid = 300;
  const it = (key, o) => { I[key] = item(nid++, o); };
  it('STICK', { name: 'Палка', desc: 'Рукоять для инструментов.' });
  it('PICK_S', { name: 'Каменная кирка', desc: 'Добыча камня и руды ×2,5. Урон 3.', max: 1, tool: 2.5, dmg: 3, cat: 'tool' });
  it('PICK_I', { name: 'Железная кирка', desc: 'Добыча ×4,5. Урон 4.', max: 1, tool: 4.5, dmg: 4, cat: 'tool' });
  it('PICK_ST', { name: 'Стальная кирка', desc: 'Добыча ×7. Урон 5.', max: 1, tool: 7, dmg: 5, cat: 'tool' });
  it('PICK_TI', { name: 'Титановая кирка', desc: 'Добыча ×10. Урон 6.', max: 1, tool: 10, dmg: 6, cat: 'tool' });
  it('DRILL', { name: 'Электробур', desc: 'Добыча ×16, тратит заряд. Зарядка: ПКМ пустой рукой по аккумулятору.', max: 1, tool: 16, dmg: 5, charge: 0.004, cat: 'tool' });
  it('CHAINSAW', { name: 'Цепная пила', desc: 'Мгновенно валит деревья, урон 11. Тратит заряд.', max: 1, toolWood: 20, dmg: 11, charge: 0.003, cat: 'tool' });
  it('JETPACK', { name: 'Реактивный ранец', desc: 'Наденьте в слот «Спина». Пробел в воздухе — полёт. Тратит заряд.', max: 1, back: true, charge: 0.03, cat: 'tool' });
  it('RADIO', { name: 'Радиоприёмник', desc: 'ПКМ — включить музыку. В радиации ловит помехи.', max: 1, cat: 'tool' });
  it('SCANNER', { name: 'Радиометр-сканер', desc: 'ПКМ — найти ближайшие руды и источники излучения.', max: 1, cat: 'tool' });
  it('CROWBAR', { name: 'Лом', desc: 'Оружие ближнего боя. Урон 6.', max: 1, dmg: 6, cat: 'weapon' });
  it('CLEAVER', { name: 'Стальной тесак', desc: 'Урон 9.', max: 1, dmg: 9, cat: 'weapon' });
  it('AXE_W', { name: 'Вольфрамовый топор', desc: 'Тяжёлое оружие. Урон 13.', max: 1, dmg: 13, cat: 'weapon' });
  it('GRENADE', { name: 'Граната', desc: 'ПКМ — бросить. Взрыв через 2,5 с.', max: 16, cat: 'weapon' });
  it('MISSILE', { name: 'Ракета', desc: 'Для пусковой установки. Взрыв 6 блоков.', max: 1, missile: { R: 6, kind: 'tnt' }, cat: 'weapon' });
  it('MISSILE_N', { name: 'Ракета с ядерной БЧ', desc: 'Для пусковой установки. Ядерный взрыв 16 блоков.', max: 1, rad: 0.3, missile: { R: 16, kind: 'nuke' }, cat: 'weapon' });
  it('GEIGER', { name: 'Счётчик Гейгера', desc: 'Щёлкает в радиации и показывает мощность дозы (рад/с).', max: 1, cat: 'tool' });
  it('DOSIMETER', { name: 'Дозиметр', desc: 'Показывает накопленную дозу облучения.', max: 1, cat: 'tool' });
  it('ANTIRAD', { name: 'Антирадин', desc: 'ПКМ — снижает накопленную дозу на 150 рад.', max: 16, cat: 'tool' });
  it('RADX', { name: 'Радиопротектор', desc: 'ПКМ — 90 с половинной чувствительности к радиации.', max: 16, cat: 'tool' });
  it('MEDKIT', { name: 'Аптечка', desc: 'ПКМ — восстанавливает 10 здоровья.', max: 16, cat: 'tool' });
  it('SUIT_R', { name: 'Респиратор и плащ', desc: 'Защита от радиации 25 %, от урона 10 %.', max: 1, suit: { rad: 0.25, armor: 0.1, slow: 0 }, cat: 'tool' });
  it('SUIT_H', { name: 'Костюм химзащиты', desc: 'Защита от радиации 50 %, от урона 15 %.', max: 1, suit: { rad: 0.5, armor: 0.15, slow: 0 }, cat: 'tool' });
  it('SUIT_L', { name: 'Свинцовый костюм', desc: 'Защита от радиации 80 %, от урона 30 %, но тяжёлый.', max: 1, suit: { rad: 0.8, armor: 0.3, slow: 0.12 }, cat: 'tool' });
  it('SUIT_EXO', { name: 'Экзокостюм', desc: 'Защита от радиации 95 %, от урона 60 %.', max: 1, suit: { rad: 0.95, armor: 0.6, slow: 0 }, cat: 'tool' });
  it('BUCKET', { name: 'Ведро', desc: 'ПКМ по воде — набрать.', max: 1, cat: 'tool' });
  it('BUCKET_W', { name: 'Ведро воды', desc: 'ПКМ — вылить. Вода растекается.', max: 1, cat: 'tool' });
  it('CANISTER', { name: 'Пустая канистра', desc: 'Для жидкостей и газов. ПКМ по нефти — набрать.', max: 16 });
  it('CAN_H2SO4', { name: 'Серная кислота (канистра)', desc: 'H₂SO₄. Для плавиковой кислоты и аккумуляторов.', max: 16, fluid: true });
  it('CAN_HF', { name: 'Плавиковая кислота (канистра)', desc: 'HF. Нужна для гексафторида урана.', max: 16, fluid: true });
  it('CAN_UF6', { name: 'Гексафторид урана (канистра)', desc: 'UF₆ — газ для центрифуг.', max: 16, rad: 0.15, fluid: true, cat: 'nuclear' });
  it('CAN_D2O', { name: 'Тяжёлая вода (канистра)', desc: 'D₂O — лучший замедлитель нейтронов. Делается электролизом.', max: 16, fluid: true, cat: 'nuclear' });
  it('CAN_OIL', { name: 'Нефть (канистра)', desc: 'Сырьё нефтеперерабатывающей установки.', max: 16, fluid: true });
  it('CAN_DIESEL', { name: 'Дизельное топливо (канистра)', desc: 'Топливо дизель-генератора: 45 кВт, 60 с.', max: 16, fluid: true });
  it('PLASTIC', { name: 'Пластик', desc: 'Из нефти. Изоляция и платы.' });
  it('CIRCUIT', { name: 'Микросхема', desc: 'Электроника машин.' });
  it('PROCESSOR', { name: 'Процессор', desc: 'Сложная электроника: золото и редкоземельные металлы.' });
  it('COIL', { name: 'Медная катушка', desc: 'Основа генераторов и моторов.' });
  it('MOTOR', { name: 'Электромотор', desc: 'Привод дробилок, прессов и центрифуг.' });
  it('MAGNET', { name: 'Неодимовый магнит', desc: 'Из редкоземельных металлов.' });
  it('CASING', { name: 'Корпус машины', desc: 'Стальной корпус для сложных машин.' });
  it('ROTOR', { name: 'Ротор центрифуги', desc: 'Лёгкий и прочный ротор.' });
  it('BLADES', { name: 'Лопатки турбины', desc: 'Из нержавеющей стали.' });
  it('LI_CELL', { name: 'Литиевая ячейка', desc: 'Батарея для инструментов и накопителей.' });
  it('GUNPOWDER', { name: 'Порох', desc: 'Селитра + сера + уголь.' });
  it('LENS', { name: 'Взрывная линза', desc: 'Фокусирует взрыв для имплозии.', cat: 'weapon' });
  it('INITIATOR', { name: 'Нейтронный инициатор', desc: 'Полоний-210 + бериллий: запускает цепную реакцию.', cat: 'weapon', rad: 0.6 });
  it('U238', { name: 'Уран-238', desc: 'Обеднённый уран: мишени для наработки плутония, оболочка бомб.', rad: 0.08, cat: 'nuclear' });
  it('U_ENR', { name: 'Обогащённый уран', desc: 'Реакторное топливо (около 4 % U-235).', rad: 0.3, cat: 'nuclear' });
  it('U235', { name: 'Уран-235', desc: 'Оружейный уран.', rad: 0.5, cat: 'nuclear' });
  it('PU239', { name: 'Плутоний-239', desc: 'Нарабатывается в реакторе из U-238.', rad: 0.9, cat: 'nuclear' });
  it('PU238', { name: 'Плутоний-238', desc: 'Горячий изотоп для РИТЭГов.', rad: 1.2, cat: 'nuclear' });
  it('U233', { name: 'Уран-233', desc: 'Нарабатывается из тория-232.', rad: 0.6, cat: 'nuclear' });
  it('CO60', { name: 'Кобальт-60', desc: 'Мощный гамма-источник. Очень опасен!', rad: 3, cat: 'nuclear' });
  it('SR90', { name: 'Стронций-90', desc: 'Продукт деления. Для РИТЭГов.', rad: 1.2, cat: 'nuclear' });
  it('CS137', { name: 'Цезий-137', desc: 'Продукт деления. Для грязной бомбы.', rad: 1.5, cat: 'nuclear' });
  it('PO210', { name: 'Полоний-210', desc: 'Альфа-источник для нейтронного инициатора.', rad: 2, cat: 'nuclear' });
  it('FISSION', { name: 'Продукты деления', desc: 'Радиохимический завод разделит их на Sr-90 и Cs-137.', rad: 2, cat: 'nuclear' });
  it('WASTE', { name: 'Ядерные отходы', desc: 'Очень опасно носить! Упакуйте в бочку.', rad: 1.5, cat: 'nuclear' });
  it('GRAPH_MOD', { name: 'Графитовый замедлитель', desc: 'В слот замедлителя реактора: реакция ×1,4.', max: 1, mod: 1.4, cat: 'nuclear' });
  it('D2O_MOD', { name: 'Замедлитель на тяжёлой воде', desc: 'В слот замедлителя: реакция ×1,7.', max: 1, mod: 1.7, cat: 'nuclear' });
  it('BORON_ROD', { name: 'Борные управляющие стержни', desc: 'Без них реактор почти не регулируется!', max: 1, cat: 'nuclear' });
  it('LID', { name: 'Дейтерид лития', desc: 'Термоядерное горючее.', cat: 'nuclear' });
  it('RTG_SR', { name: 'Таблетка стронция-90', desc: 'Топливо РИТЭГа: 4 кВт, долго.', max: 1, rad: 0.6, rtg: { power: 4, life: 3600 }, cat: 'nuclear' });
  it('RTG_PU', { name: 'Таблетка плутония-238', desc: 'Топливо РИТЭГа: 8 кВт, очень долго.', max: 1, rad: 0.5, rtg: { power: 8, life: 7200 }, cat: 'nuclear' });
  it('GEL', { name: 'Мутагенная слизь', desc: 'Падает с мутантов.', rad: 0.05 });
  const rod = (power, life) => ({ power, life });
  it('ROD_U', { name: 'Урановый ТВЭЛ', desc: 'Стандартное топливо. Мощность 1, ресурс 240 с.', max: 1, rad: 0.3, rod: rod(1, 240), cat: 'nuclear' });
  it('ROD_MOX', { name: 'МОКС-ТВЭЛ', desc: 'Уран + плутоний. Мощность 1,3, ресурс 300 с.', max: 1, rad: 0.5, rod: rod(1.3, 300), cat: 'nuclear' });
  it('ROD_PU', { name: 'Плутониевый ТВЭЛ', desc: 'Очень горячий: 1,7. Ресурс 200 с.', max: 1, rad: 0.8, rod: rod(1.7, 200), cat: 'nuclear' });
  it('ROD_U233', { name: 'ТВЭЛ уран-233', desc: 'Ториевый цикл: мощность 1,2, ресурс 360 с.', max: 1, rad: 0.5, rod: rod(1.2, 360), cat: 'nuclear' });
  it('ROD_DEP', { name: 'Отработанный ТВЭЛ', desc: 'Сильно излучает! Радиохимический завод → плутоний и продукты деления.', max: 1, rad: 2.5, cat: 'nuclear' });
  it('TGT_U238', { name: 'Мишень уран-238', desc: 'Вставьте в работающий реактор — наработается плутоний.', max: 1, rad: 0.1, target: { to: 'IRR_U238', need: 60 }, cat: 'nuclear' });
  it('TGT_TH', { name: 'Мишень торий-232', desc: 'Вставьте в реактор — наработается уран-233.', max: 1, rad: 0.05, target: { to: 'IRR_TH', need: 60 }, cat: 'nuclear' });
  it('TGT_CO', { name: 'Кобальтовая мишень', desc: 'В реакторе превращается в кобальт-60.', max: 1, target: { to: 'CO60', need: 40 }, cat: 'nuclear' });
  it('TGT_BI', { name: 'Висмутовая мишень', desc: 'В реакторе превращается в полоний-210.', max: 1, target: { to: 'PO210', need: 40 }, cat: 'nuclear' });
  it('IRR_U238', { name: 'Облучённая мишень U-238', desc: 'Радиохимический завод → плутоний-239.', max: 1, rad: 1.5, cat: 'nuclear' });
  it('IRR_TH', { name: 'Облучённая мишень Th-232', desc: 'Радиохимический завод → уран-233.', max: 1, rad: 1.2, cat: 'nuclear' });
  Object.values(ITEMS).forEach((x) => { if (x.target) x.target.to = I[x.target.to]; });

  /* ---------- реестр устройств (id 100+) ---------- */
  // kind: proc — обработка по рецептам; burner — генератор на топливе; ambient — солнце/ветер; rtg; boiler; turbine;
  // store — накопитель; conn — кабель; meter — трансформатор; reactor; console; passive; barrel; decon;
  // conveyor; inserter; pipe; tank; chest; turret; launcher; derrick
  // f — рисунок передней панели, c — цвет корпуса
  const DEV = [
    { key: 'furnace', id: 16, name: 'Печь', kind: 'proc', c: [120, 120, 120], f: 'fire', fuel: true, r: 'smelt', inp: 1, out: 1, desc: 'Плавит руду на угле или дереве.' },
    { key: 'efurnace', id: 36, name: 'Электропечь', kind: 'proc', c: [196, 200, 206], f: 'fire', power: 10, r: 'smelt', speed: 2, inp: 1, out: 1, desc: 'Плавит вдвое быстрее печи. 10 кВт.' },
    { key: 'blast', id: 60, name: 'Доменная печь', kind: 'proc', c: [150, 72, 56], f: 'fire', fuel: true, r: 'alloy', inp: 3, out: 1, desc: 'Сплавы на угле: сталь, бронза, латунь, нержавейка, жаропрочный сплав.' },
    { key: 'crusher', id: 37, name: 'Дробилка', kind: 'proc', c: [214, 170, 40], f: 'jaws', power: 8, r: 'crush', inp: 1, out: 2, desc: 'Руда → 2 дроблёной руды; дроблёная → порошок + попутные металлы. 8 кВт.' },
    { key: 'washer', name: 'Рудопромывочная машина', kind: 'proc', c: [80, 130, 190], f: 'water', power: 6, r: 'wash', water: true, inp: 1, out: 2, desc: 'Дроблёная руда → порошок, попутные металлы чаще (40 %). Рядом нужна вода. 6 кВт.' },
    { key: 'press', id: 59, name: 'Пресс', kind: 'proc', c: [110, 116, 128], f: 'press', power: 6, r: 'press', inp: 1, out: 1, desc: 'Слиток → пластина без потерь. 6 кВт.' },
    { key: 'wiredraw', name: 'Волочильный станок', kind: 'proc', c: [150, 120, 70], f: 'spool', power: 6, r: 'wire', inp: 1, out: 1, desc: 'Слиток → 4 проволоки. 6 кВт.' },
    { key: 'rollmill', name: 'Прокатный стан', kind: 'proc', c: [100, 104, 116], f: 'rollers', power: 8, r: 'roll', inp: 1, out: 1, desc: 'Слиток → 3 стержня. 8 кВт.' },
    { key: 'mixer', name: 'Смеситель', kind: 'proc', c: [180, 150, 90], f: 'mixer', power: 5, r: 'mix', inp: 3, out: 1, desc: 'Смеси порошков, бетон, порох — выгоднее, чем вручную. 5 кВт.' },
    { key: 'electro', name: 'Электролизёр', kind: 'proc', c: [70, 140, 170], f: 'bubbles', power: 25, r: 'electro', inp: 2, out: 2, desc: 'Алюминий и литий из руды, тяжёлая вода. 25 кВт.' },
    { key: 'chem', id: 58, name: 'Химическая установка', kind: 'proc', c: [90, 150, 90], f: 'flask', power: 12, r: 'chem', inp: 3, out: 2, desc: 'Кислоты, UF₆, дейтерид лития. Для части рецептов нужна вода рядом. 12 кВт.' },
    { key: 'refinery', name: 'Нефтеперерабатывающая установка', kind: 'proc', c: [70, 70, 80], f: 'columns', power: 15, r: 'refinery', fluidIn: true, inp: 1, out: 2, desc: 'Нефть → пластик и дизель. Берёт нефть и из труб. 15 кВт.' },
    { key: 'derrick', name: 'Нефтяная вышка', kind: 'derrick', c: [60, 60, 66], f: 'derrick', power: 10, inp: 1, out: 1, desc: 'Ставится над залежью нефти (до 30 блоков вглубь). Наполняет канистры или трубы. 10 кВт.' },
    { key: 'assembler', id: 38, name: 'Сборщик', kind: 'proc', c: [60, 140, 140], f: 'screen', power: 20, r: 'assembler', inp: 6, out: 1, desc: 'Собирает сложные изделия: процессоры, бомбы, ракеты, инструменты. 20 кВт.' },
    { key: 'centri', id: 17, name: 'Газовая центрифуга', kind: 'proc', c: [176, 181, 190], f: 'centri', power: 15, r: 'centrifuge', inp: 1, out: 2, cat: 'nuclear', desc: 'Медленно разделяет UF₆ на обогащённый уран и уран-238. 15 кВт.' },
    { key: 'cascade', name: 'Каскад газовых центрифуг', kind: 'proc', c: [150, 160, 176], f: 'tubes', power: 40, r: 'cascade', inp: 1, out: 2, cat: 'nuclear', desc: 'Быстрое обогащение UF₆ с лучшим выходом. 40 кВт.' },
    { key: 'enrich', name: 'Линия обогащения', kind: 'proc', c: [120, 90, 150], f: 'laser', power: 60, r: 'enrich', inp: 1, out: 2, cat: 'nuclear', desc: 'Обогащённый уран → оружейный уран-235. 60 кВт.' },
    { key: 'fab', name: 'Фабрикатор ТВЭЛов', kind: 'proc', c: [90, 120, 150], f: 'rods', power: 20, r: 'fab', inp: 3, out: 1, cat: 'nuclear', desc: 'ТВЭЛы, мишени, таблетки РИТЭГов, замедлители. 20 кВт.' },
    { key: 'reproc', name: 'Радиохимический завод', kind: 'proc', c: [96, 104, 90], f: 'hazwin', power: 30, r: 'reproc', inp: 1, out: 3, cat: 'nuclear', desc: 'Переработка отработанного топлива и облучённых мишеней. 30 кВт.' },
    { key: 'gen', id: 33, name: 'Угольный генератор', kind: 'burner', c: [92, 104, 120], f: 'grille', gen: 20, fuels: 'solid', desc: 'Уголь, дерево → 20 кВт.' },
    { key: 'diesel', name: 'Дизель-генератор', kind: 'burner', c: [170, 60, 40], f: 'engine', gen: 45, fuels: 'diesel', desc: 'Дизель → 45 кВт.' },
    { key: 'solar', name: 'Солнечная панель', kind: 'ambient', c: [60, 70, 110], f: 'grille', top: 'solar', mode: 'sun', gen: 4, desc: 'До 4 кВт днём под открытым небом.' },
    { key: 'wind', name: 'Ветрогенератор', kind: 'ambient', c: [210, 214, 220], f: 'fan', mode: 'wind', gen: 10, desc: 'До 10 кВт; чем выше, тем сильнее ветер.' },
    { key: 'rtg', name: 'РИТЭГ', kind: 'rtg', c: [90, 96, 80], f: 'fins', desc: 'Радиоизотопный генератор: таблетка Sr-90 или Pu-238 даёт энергию годами… ну, минутами.' },
    { key: 'boiler', name: 'Паровой котёл', kind: 'boiler', c: [150, 90, 60], f: 'gauge', fuels: 'solid', desc: 'Сжигает топливо и отдаёт пар соседней турбине (40 кВт). Рядом нужна вода.' },
    { key: 'turbine', id: 34, name: 'Паровая турбина', kind: 'turbine', c: [150, 156, 166], f: 'fan', hard: 3, desc: 'Вплотную к реактору, котлу или теплообменнику; рядом вода. Тепло → до 120 кВт.' },
    { key: 'battery', id: 35, name: 'Аккумулятор', kind: 'store', c: [56, 60, 70], f: 'cells', cap: 50000, desc: 'Хранит 50 000 кДж. ПКМ пустой рукой — зарядить инструменты.' },
    { key: 'capacitor', name: 'Конденсатор', kind: 'store', c: [60, 80, 150], f: 'cells', cap: 8000, desc: 'Быстрый накопитель на 8 000 кДж.' },
    { key: 'libattery', name: 'Литиевый накопитель', kind: 'store', c: [40, 44, 52], f: 'cells', cap: 250000, desc: 'Хранит 250 000 кДж.' },
    { key: 'cable', id: 32, name: 'Медный кабель', kind: 'conn', c: [206, 112, 52], shape: 'cable', desc: 'Соединяет генераторы, накопители и машины в сеть.' },
    { key: 'alcable', name: 'Алюминиевый кабель', kind: 'conn', c: [200, 206, 214], shape: 'cable', desc: 'Лёгкий кабель.' },
    { key: 'sccable', name: 'Сверхпроводящий кабель', kind: 'conn', c: [120, 220, 255], shape: 'cable', glow: true, desc: 'Кабель без потерь.' },
    { key: 'transformer', name: 'Трансформатор', kind: 'meter', c: [90, 110, 90], f: 'meter', desc: 'Узел сети. ПКМ — показания: выработка, потребление, запас.' },
    { key: 'reactor', id: 18, name: 'Исследовательский реактор', kind: 'reactor', c: [76, 84, 96], f: 'reactor', rods: 4, heatCap: 1, maxT: 1200, R: 7, mult: 0.35, hard: 4, cat: 'nuclear', desc: '4 ячейки, слоты замедлителя и борных стержней. Отдаёт тепло турбинам.' },
    { key: 'pwr', id: 39, name: 'Водо-водяной реактор', kind: 'reactor', c: [170, 170, 164], f: 'pwr', rods: 9, heatCap: 2.5, maxT: 1500, R: 12, mult: 0.3, hard: 5, cat: 'nuclear', desc: '9 ячеек, огромная мощность. Нужны вода, турбины, градирни.' },
    { key: 'breeder', name: 'Реактор-размножитель', kind: 'reactor', c: [120, 60, 60], f: 'breeder', rods: 6, heatCap: 1.5, maxT: 1300, R: 9, mult: 0.4, breed: 2.5, hard: 5, cat: 'nuclear', desc: 'Быстрые нейтроны: мишени нарабатываются в 2,5 раза быстрее.' },
    { key: 'console', name: 'Пульт управления реактором', kind: 'console', c: [60, 66, 76], f: 'console', cat: 'nuclear', desc: 'Управляет реактором в радиусе 10 блоков. Автоматически глушит его при перегреве.' },
    { key: 'tower', name: 'Градирня', kind: 'passive', c: [190, 190, 184], f: 'vents', cat: 'nuclear', desc: 'Вплотную к реактору или котлу: сильное охлаждение.' },
    { key: 'exchanger', name: 'Теплообменник', kind: 'passive', c: [184, 110, 70], f: 'pipes', cat: 'nuclear', desc: 'Передаёт тепло реактора турбинам, стоящим рядом с ним.' },
    { key: 'barrel', id: 40, name: 'Бочка с отходами', kind: 'barrel', c: [222, 186, 40], f: 'barrel', hard: 2, rad: 0.35, cat: 'nuclear', desc: 'Свинцовая бочка с отходами. Протекает от воды рядом и от взрывов!' },
    { key: 'decon', name: 'Станция дезактивации', kind: 'decon', c: [230, 230, 236], f: 'decon', power: 20, cat: 'nuclear', desc: 'Снижает дозу стоящего рядом и убирает пепел и жижу вокруг. 20 кВт.' },
    { key: 'conveyor', name: 'Конвейер', kind: 'conveyor', c: [60, 60, 64], f: 'belt', top: 'belt', orient: true, hard: 1, cat: 'machine', desc: 'Везёт лежащие предметы по стрелке.' },
    { key: 'inserter', name: 'Манипулятор', kind: 'inserter', c: [200, 160, 40], f: 'claw', top: 'arrow', orient: true, desc: 'Берёт предметы сзади (ящик, машина) и кладёт вперёд (ящик, машина, конвейер).' },
    { key: 'pipe', name: 'Труба', kind: 'pipe', c: [150, 156, 166], shape: 'pipe', desc: 'Соединяет цистерны, нефтяные вышки и установки.' },
    { key: 'tank', name: 'Цистерна', kind: 'tank', c: [150, 156, 166], f: 'tank', cap: 32, desc: 'Хранит 32 канистры жидкости. Соединяется трубами.' },
    { key: 'chest_s', name: 'Малый ящик', kind: 'chest', c: [150, 110, 64], f: 'chest', size: 9, hard: 1, wood: true, desc: '9 ячеек.' },
    { key: 'chest', name: 'Сундук', kind: 'chest', c: [130, 92, 52], f: 'chest', size: 18, hard: 1.2, wood: true, desc: '18 ячеек.' },
    { key: 'chest_l', name: 'Большой металлический сундук', kind: 'chest', c: [120, 126, 136], f: 'chest', size: 36, desc: '36 ячеек.' },
    { key: 'turret', name: 'Турель', kind: 'turret', c: [80, 90, 70], f: 'turret', power: 15, cat: 'weapon', desc: 'Стреляет по мутантам в радиусе 20 блоков. 15 кВт.' },
    { key: 'launcher', name: 'Пусковая установка', kind: 'launcher', c: [90, 96, 80], f: 'hatch', top: 'hatch', cat: 'weapon', desc: 'Запускает ракету по координатам. ПКМ — пульт.' },
  ];
  AR.DEV = {};
  let nextDev = 100;
  DEV.forEach((d) => {
    const id = d.id != null ? d.id : nextDev++;
    d.id = id;
    const energy = ['proc', 'burner', 'ambient', 'rtg', 'turbine', 'store', 'conn', 'meter', 'decon', 'turret', 'derrick'].indexOf(d.kind) >= 0 && (d.kind !== 'proc' || !!d.power);
    const fluid = ['pipe', 'tank', 'derrick'].indexOf(d.kind) >= 0 || !!d.fluidIn;
    const conn = d.shape === 'cable' || d.shape === 'pipe';
    def(id, {
      name: d.name, desc: d.desc, tiles: conn ? ['dv_' + d.key + '_s'] : ['dv_' + d.key + '_t', 'dv_' + d.key + '_s', 'dv_' + d.key + '_t', 'dv_' + d.key + '_f'],
      hard: d.hard || 2.5, pick: !d.wood, machine: conn || d.kind === 'passive' ? null : d.key, energy, fluid,
      solid: !conn, opaque: !conn, shape: d.shape || 'cube', glow: !!d.glow, rad: d.rad || 0, cat: d.cat || 'machine', dev: d,
      orient: !!d.orient, wood: !!d.wood,
    });
    B[d.key.toUpperCase()] = id;
    AR.DEV[d.key] = d;
  });
  B.BIGREACTOR = B.PWR; B.CHEMPLANT = B.CHEM; B.ALLOYF = B.BLAST;

  BLOCKS.forEach((bd) => {
    if (!bd || bd.id === B.AIR || bd.liquid || bd.id === B.SLUDGE || ITEMS[bd.id]) return;
    item(bd.id, { name: bd.name, desc: bd.desc, block: true, rad: bd.rad * 0.3, cat: bd.cat });
  });
  ITEMS[B.BARREL].rad = 0.5;
  Object.values(MAT).forEach((x) => { if (x.ore) ITEMS[x.ore].rad = (BLOCKS[x.ore].rad || 0) * 0.3 + (x.mat.rad || 0); });
  AR.ITEMS = ITEMS; AR.BLOCKS = BLOCKS; AR.MAT = MAT; AR.MATS = MATS; AR.ORES = ORES;
  AR.OPAQ = OPAQ; AR.SOLID = SOLID; AR.LIQUID = LIQUID; AR.EMIT = EMIT; AR.ATT = ATT; AR.ENERGY = ENERGY; AR.FLUIDN = FLUIDN;
  AR.waterLevel = (b) => (b === B.WATER ? 0 : b > B.WATER_F && b <= B.WATER_F + 7 ? b - B.WATER_F : -1);
  const matIdx = {};
  MATS.forEach((m, i) => { matIdx[m.key] = i; });
  AR.ITEM_ORDER = Object.keys(ITEMS).map(Number).filter((id) => id !== B.BEDROCK).sort((a, b) => {
    const ca = ITEMS[a], cb = ITEMS[b];
    if (ca.mat && cb.mat && ca.mat !== cb.mat) return matIdx[ca.mat] - matIdx[cb.mat];
    return a - b;
  });
  AR.CATS = [['ores', 'Руды и блоки'], ['mat', 'Материалы'], ['machine', 'Машины'], ['nuclear', 'Ядерное'], ['weapon', 'Оружие'], ['tool', 'Инструменты и броня']];

  /* ---------- рецепты ручной сборки ---------- */
  const D = B;
  hand(D.PLANKS, 4, [[D.LOG, 1]]); hand(D.PLANKS, 2, [[D.DEADLOG, 1]]); hand(I.STICK, 4, [[D.PLANKS, 2]]);
  hand(I.PICK_S, 1, [[D.COBBLE, 3], [I.STICK, 2]]); hand(D.FURNACE, 1, [[D.COBBLE, 8]]);
  hand(I.PICK_I, 1, [[I.IRON_ING, 3], [I.STICK, 2]]); hand(I.PICK_ST, 1, [[I.STEEL, 3], [I.STICK, 2]]);
  hand(I.PICK_TI, 1, [[In('titanium'), 3], [Rd('steel'), 2]]);
  hand(I.CROWBAR, 1, [[Rd('iron'), 3]]); hand(I.CLEAVER, 1, [[P('steel'), 2], [I.STICK, 1]]); hand(I.AXE_W, 1, [[In('tungsten'), 3], [Rd('steel'), 2]]);
  hand(I.BUCKET, 1, [[P('iron'), 3]]); hand(I.CANISTER, 2, [[P('tin'), 2]]);
  hand(D.CONCRETE, 4, [[D.COBBLE, 3], [D.SAND, 2]]); hand(D.LEADBLK, 1, [[P('lead'), 4]]); hand(D.BRICKS, 4, [[D.COBBLE, 2], [D.SAND, 2], [I.COAL, 1]]);
  hand(D.LAMP, 2, [[D.GLASS, 1], [Wr('copper'), 1], [I.COAL, 1]]);
  hand(I.COIL, 1, [[Wr('copper'), 4], [Rd('iron'), 1]]);
  hand(I.MOTOR, 1, [[I.COIL, 2], [Rd('iron'), 1], [P('iron'), 2]]);
  hand(I.MAGNET, 2, [[Du('rare'), 1], [I.IRON_ING, 1]]);
  hand(I.CASING, 1, [[P('steel'), 4], [Rd('bronze'), 2]]);
  hand(I.ROTOR, 1, [[P('aluminium'), 4], [I.MOTOR, 1]]);
  hand(I.BLADES, 1, [[P('stainless'), 4]]);
  hand(I.CIRCUIT, 2, [[I.PLASTIC, 1], [Wr('copper'), 2], [Wr('silver'), 1]]);
  hand(I.GEIGER, 1, [[P('iron'), 2], [D.GLASS, 1], [Wr('copper'), 2]]);
  hand(I.DOSIMETER, 1, [[P('lead'), 1], [D.GLASS, 1], [Wr('copper'), 1]]);
  hand(I.RADIO, 1, [[Wr('copper'), 4], [I.PLASTIC, 2], [I.CIRCUIT, 1]]);
  hand(I.ANTIRAD, 2, [[D.LEAVES, 3], [I.COAL, 1], [D.GLASS, 1]]);
  hand(I.MEDKIT, 1, [[D.LEAVES, 4], [D.GLASS, 1]]);
  hand(I.SUIT_R, 1, [[D.LEAVES, 6], [I.COAL, 2]]);
  hand(I.SUIT_H, 1, [[D.LEAVES, 8], [P('iron'), 2], [D.GLASS, 2]]);
  hand(I.SUIT_L, 1, [[P('lead'), 8], [D.GLASS, 2]]);
  hand(I.GUNPOWDER, 3, [[I.SALTPETER, 2], [I.SULFUR, 1], [I.COAL, 1]]);
  hand(D.TNT, 2, [[I.GUNPOWDER, 3], [D.SAND, 2]]); hand(D.BIGTNT, 1, [[D.TNT, 4], [P('iron'), 2]]);
  hand(I.GRENADE, 4, [[I.GUNPOWDER, 2], [P('iron'), 2]]);
  hand(I.GRAPH_MOD, 1, [[I.GRAPHITE, 8]]);
  hand(I.BORON_ROD, 1, [[Du('boron'), 4], [Rd('steel'), 2]]);
  hand(Du('steel'), 2, [[Du('iron'), 2], [I.COAL_DUST, 1]]);
  hand(Du('bronze'), 4, [[Du('copper'), 3], [Du('tin'), 1]]);
  hand(Du('brass'), 4, [[Du('copper'), 3], [Du('zinc'), 1]]);
  hand(Du('stainless'), 4, [[Du('steel'), 3], [Du('nickel'), 1]]);
  hand(Du('superalloy'), 2, [[Du('nickel'), 2], [Du('cobalt'), 1], [Du('tungsten'), 1]]);
  // устройства
  hand(D.EFURNACE, 1, [[D.FURNACE, 1], [I.COIL, 2], [P('iron'), 4]]);
  hand(D.BLAST, 1, [[D.FURNACE, 1], [D.BRICKS, 8], [P('iron'), 4]]);
  hand(D.CRUSHER, 1, [[P('iron'), 6], [I.MOTOR, 1], [Rd('iron'), 2]]);
  hand(D.WASHER, 1, [[P('iron'), 4], [I.MOTOR, 1], [I.BUCKET, 1], [D.GLASS, 2]]);
  hand(D.PRESS, 1, [[P('iron'), 4], [I.MOTOR, 1], [I.IRON_ING, 4]]);
  hand(D.WIREDRAW, 1, [[P('iron'), 4], [I.MOTOR, 1], [Rd('iron'), 2]]);
  hand(D.ROLLMILL, 1, [[P('steel'), 4], [I.MOTOR, 2]]);
  hand(D.MIXER, 1, [[P('iron'), 4], [I.MOTOR, 1], [I.BUCKET, 1]]);
  hand(D.ELECTRO, 1, [[I.CASING, 1], [Wr('copper'), 8], [I.GRAPHITE, 4], [D.GLASS, 2]]);
  hand(D.CHEM, 1, [[I.CASING, 1], [D.GLASS, 4], [P('bronze'), 2], [I.MOTOR, 1]]);
  hand(D.REFINERY, 1, [[I.CASING, 1], [P('stainless'), 6], [I.MOTOR, 1], [I.CIRCUIT, 1]]);
  hand(D.DERRICK, 1, [[Rd('steel'), 8], [I.MOTOR, 2], [P('steel'), 4], [I.CIRCUIT, 1]]);
  hand(D.ASSEMBLER, 1, [[I.CASING, 1], [I.MOTOR, 2], [I.CIRCUIT, 2]]);
  hand(D.CENTRI, 1, [[I.CASING, 1], [I.ROTOR, 1], [I.CIRCUIT, 1], [I.MAGNET, 2]]);
  hand(D.FAB, 1, [[I.CASING, 1], [I.MOTOR, 1], [I.CIRCUIT, 2], [P('stainless'), 4]]);
  hand(D.GEN, 1, [[P('iron'), 6], [I.COIL, 1], [D.FURNACE, 1]]);
  hand(D.DIESEL, 1, [[P('steel'), 6], [I.MOTOR, 1], [I.COIL, 2], [I.CANISTER, 2]]);
  hand(D.SOLAR, 1, [[D.GLASS, 3], [Wr('silver'), 2], [P('aluminium'), 2], [I.CIRCUIT, 1]]);
  hand(D.WIND, 1, [[Rd('steel'), 6], [P('aluminium'), 4], [I.COIL, 2], [I.MAGNET, 2]]);
  hand(D.RTG, 1, [[P('lead'), 6], [Wr('copper'), 4], [P('steel'), 2], [I.CIRCUIT, 1]]);
  hand(D.BOILER, 1, [[D.FURNACE, 1], [P('copper'), 6], [I.BUCKET, 1]]);
  hand(D.TURBINE, 1, [[I.CASING, 1], [I.BLADES, 2], [I.COIL, 4]]);
  hand(D.BATTERY, 1, [[P('lead'), 4], [Wr('copper'), 2], [I.CAN_H2SO4, 1]]);
  hand(D.CAPACITOR, 1, [[P('aluminium'), 4], [Wr('copper'), 4], [I.PLASTIC, 2]]);
  hand(D.CABLE, 8, [[Wr('copper'), 3]]);
  hand(D.ALCABLE, 8, [[Wr('aluminium'), 3]]);
  hand(D.TRANSFORMER, 1, [[Wr('copper'), 8], [P('iron'), 4], [I.COIL, 2]]);
  hand(D.CONSOLE, 1, [[I.CASING, 1], [I.PROCESSOR, 1], [D.GLASS, 2], [I.CIRCUIT, 2]]);
  hand(D.TOWER, 1, [[D.CONCRETE, 16], [Rd('steel'), 4]]);
  hand(D.EXCHANGER, 1, [[P('copper'), 8], [P('stainless'), 4]]);
  hand(D.BARREL, 1, [[I.WASTE, 4], [P('lead'), 4], [P('steel'), 2]]);
  hand(D.DECON, 1, [[I.CASING, 1], [I.BUCKET, 2], [I.CIRCUIT, 1], [I.PLASTIC, 4]]);
  hand(D.CONVEYOR, 8, [[P('iron'), 3], [I.MOTOR, 1]]);
  hand(D.INSERTER, 1, [[Rd('iron'), 2], [I.MOTOR, 1], [P('iron'), 1]]);
  hand(D.PIPE, 8, [[P('iron'), 3]]);
  hand(D.TANK, 1, [[P('iron'), 8], [D.GLASS, 1]]);
  hand(D.CHEST_S, 1, [[D.PLANKS, 6]]);
  hand(D.CHEST, 1, [[D.PLANKS, 8], [I.IRON_ING, 1]]);
  hand(D.CHEST_L, 1, [[P('iron'), 8], [D.CHEST, 1]]);
  AR.RECIPES = RECIPES;

  /* ---------- рецепты машин ---------- */
  [[D.SAND, D.GLASS], [D.COBBLE, D.STONE], [D.LOG, I.COAL], [D.DEADLOG, I.COAL], [D.SNOW, D.ICE]].forEach((p) => mr('smelt', [[p[0], 1]], [[p[1], 1]], 3));
  mr('crush', [[D.COBBLE, 1]], [[D.SAND, 1]], 2); mr('crush', [[D.SANDSTONE, 1]], [[D.SAND, 2]], 2); mr('crush', [[D.STONE, 1]], [[D.COBBLE, 1]], 1.5);
  mr('alloy', [[I.IRON_ING, 2], [I.COAL, 1]], [[I.STEEL, 2]], 5);
  mr('alloy', [[I.COPPER_ING, 3], [I.TIN_ING, 1]], [[In('bronze'), 4]], 5);
  mr('alloy', [[I.COPPER_ING, 3], [In('zinc'), 1]], [[In('brass'), 4]], 5);
  mr('alloy', [[I.STEEL, 3], [In('nickel'), 1]], [[In('stainless'), 4]], 6);
  mr('alloy', [[In('nickel'), 2], [In('cobalt'), 1], [In('tungsten'), 1]], [[In('superalloy'), 2]], 8);
  mr('mix', [[Du('copper'), 3], [Du('tin'), 1]], [[Du('bronze'), 5]], 3);
  mr('mix', [[Du('copper'), 3], [Du('zinc'), 1]], [[Du('brass'), 5]], 3);
  mr('mix', [[Du('iron'), 2], [I.COAL_DUST, 1]], [[Du('steel'), 3]], 3);
  mr('mix', [[D.COBBLE, 3], [D.SAND, 2]], [[D.CONCRETE, 6]], 2);
  mr('mix', [[I.SALTPETER, 2], [I.SULFUR, 1], [I.COAL, 1]], [[I.GUNPOWDER, 4]], 2);
  mr('electro', [[I.CANISTER, 1]], [[I.CAN_D2O, 1]], 16, { water: true });
  mr('chem', [[I.CANISTER, 1], [I.SULFUR, 2]], [[I.CAN_H2SO4, 1]], 5, { water: true });
  mr('chem', [[I.CAN_H2SO4, 1], [I.FLUORITE, 2]], [[I.CAN_HF, 1]], 6);
  mr('chem', [[I.CAN_HF, 1], [I.U_DUST, 2]], [[I.CAN_UF6, 1]], 6);
  mr('chem', [[In('lithium'), 1], [I.CAN_D2O, 1]], [[I.LID, 2], [I.CANISTER, 1]], 8);
  mr('refinery', [[I.CAN_OIL, 1]], [[I.PLASTIC, 2], [I.CAN_DIESEL, 1]], 6);
  mr('centrifuge', [[I.CAN_UF6, 2]], [[I.U_ENR, 1], [I.U238, 1]], 12);
  mr('cascade', [[I.CAN_UF6, 3]], [[I.U_ENR, 2], [I.U238, 1]], 4);
  mr('enrich', [[I.U_ENR, 4]], [[I.U235, 1], [I.U238, 3]], 10);
  mr('reproc', [[I.ROD_DEP, 1]], [[I.PU239, 1], [I.WASTE, 2], [I.PU238, 1, 0.3]], 10);
  mr('reproc', [[I.IRR_U238, 1]], [[I.PU239, 2], [I.FISSION, 1], [I.PU238, 1, 0.15]], 10);
  mr('reproc', [[I.IRR_TH, 1]], [[I.U233, 2], [I.FISSION, 1]], 10);
  mr('reproc', [[I.FISSION, 2]], [[I.SR90, 1], [I.CS137, 1]], 8);
  const fab = (out, n, need, time) => mr('fab', need, [[out, n]], time);
  fab(I.ROD_U, 1, [[I.U_ENR, 3], [Rd('stainless'), 1]], 6);
  fab(I.ROD_MOX, 1, [[I.PU239, 1], [I.U238, 2], [Rd('stainless'), 1]], 6);
  fab(I.ROD_PU, 1, [[I.PU239, 3], [Rd('stainless'), 1]], 6);
  fab(I.ROD_U233, 1, [[I.U233, 3], [Rd('stainless'), 1]], 6);
  fab(I.TGT_U238, 1, [[I.U238, 3], [Rd('steel'), 1]], 4);
  fab(I.TGT_TH, 1, [[I.TH, 3], [Rd('steel'), 1]], 4);
  fab(I.TGT_CO, 1, [[In('cobalt'), 2], [Rd('steel'), 1]], 4);
  fab(I.TGT_BI, 1, [[Rd('bismuth'), 2], [Rd('steel'), 1]], 4);
  fab(I.RTG_SR, 1, [[I.SR90, 2], [P('lead'), 1]], 6);
  fab(I.RTG_PU, 1, [[I.PU238, 1], [P('superalloy'), 1]], 6);
  fab(I.D2O_MOD, 1, [[I.CAN_D2O, 4], [P('stainless'), 2]], 8);
  const asm = (out, n, need, time) => mr('assembler', need, [[out, n]], time);
  asm(I.PROCESSOR, 1, [[I.CIRCUIT, 2], [Wr('gold'), 2], [Du('rare'), 1]], 8);
  asm(I.LI_CELL, 1, [[In('lithium'), 1], [P('nickel'), 1], [Wr('copper'), 1]], 5);
  asm(I.LENS, 1, [[D.TNT, 2], [P('bronze'), 2]], 5);
  asm(I.INITIATOR, 1, [[I.PO210, 1], [P('beryllium'), 1]], 8);
  asm(D.SCCABLE, 8, [[Du('rare'), 1], [Wr('copper'), 3], [Wr('silver'), 1]], 6);
  asm(D.LIBATTERY, 1, [[I.LI_CELL, 4], [I.CASING, 1], [I.CIRCUIT, 2]], 10);
  asm(D.CASCADE, 1, [[D.CENTRI, 4], [I.PROCESSOR, 1], [P('stainless'), 4]], 15);
  asm(D.ENRICH, 1, [[D.CASCADE, 1], [I.PROCESSOR, 2], [P('superalloy'), 4]], 20);
  asm(D.REPROC, 1, [[I.CASING, 2], [P('lead'), 8], [D.GLASS, 4], [I.CIRCUIT, 2]], 15);
  asm(D.REACTOR, 1, [[I.CASING, 2], [P('lead'), 8], [D.CONCRETE, 4], [I.CIRCUIT, 2]], 12);
  asm(D.PWR, 1, [[I.CASING, 4], [P('titanium'), 8], [P('lead'), 16], [D.CONCRETE, 16], [I.PROCESSOR, 2]], 20);
  asm(D.BREEDER, 1, [[I.CASING, 4], [P('superalloy'), 8], [P('lead'), 12], [I.PROCESSOR, 2], [I.U238, 8]], 20);
  asm(D.TURRET, 1, [[P('steel'), 6], [I.MOTOR, 2], [I.CIRCUIT, 2], [Rd('tungsten'), 2]], 10);
  asm(D.LAUNCHER, 1, [[D.CONCRETE, 8], [P('steel'), 8], [I.PROCESSOR, 1], [I.MOTOR, 2]], 15);
  asm(I.MISSILE, 1, [[P('aluminium'), 4], [I.GUNPOWDER, 8], [I.CIRCUIT, 1], [D.BIGTNT, 1]], 8);
  asm(I.MISSILE_N, 1, [[I.MISSILE, 1], [D.MININUKE, 1], [I.PROCESSOR, 1]], 12);
  asm(I.DRILL, 1, [[Rd('tungsten'), 2], [I.MOTOR, 1], [I.LI_CELL, 1], [P('steel'), 2]], 8);
  asm(I.CHAINSAW, 1, [[P('steel'), 3], [I.MOTOR, 1], [I.LI_CELL, 1]], 8);
  asm(I.JETPACK, 1, [[P('aluminium'), 6], [I.LI_CELL, 2], [I.MOTOR, 2], [I.PROCESSOR, 1]], 12);
  asm(I.SCANNER, 1, [[I.CIRCUIT, 2], [D.GLASS, 1], [P('lead'), 2], [I.PROCESSOR, 1]], 8);
  asm(I.SUIT_EXO, 1, [[P('titanium'), 8], [P('superalloy'), 4], [I.LI_CELL, 2], [I.PROCESSOR, 1]], 15);
  asm(I.RADX, 2, [[I.GEL, 1], [I.ANTIRAD, 1], [D.GLASS, 1]], 5);
  asm(D.DIRTYBOMB, 1, [[I.WASTE, 4], [I.CS137, 2], [D.TNT, 4]], 8);
  asm(D.MININUKE, 1, [[I.U235, 2], [I.INITIATOR, 1], [I.LENS, 2], [I.CASING, 1]], 10);
  asm(D.NUKE, 1, [[I.PU239, 4], [I.INITIATOR, 1], [I.LENS, 4], [I.CASING, 1], [I.U238, 2]], 15);
  asm(D.NUKE, 1, [[I.U235, 6], [I.INITIATOR, 1], [I.LENS, 4], [I.CASING, 1]], 15);
  asm(D.THERMO, 1, [[D.NUKE, 1], [I.LID, 4], [I.U238, 4], [I.CASING, 1]], 20);
  AR.MR = MR;
  AR.FUEL = { [I.COAL]: 24, [D.LOG]: 6, [D.DEADLOG]: 5, [D.PLANKS]: 3, [I.STICK]: 1, [I.COAL_DUST]: 20 };
  AR.DIESEL = { [I.CAN_DIESEL]: 60 };
  AR.RNAME = { smelt: 'Печь / электропечь', crush: 'Дробилка', wash: 'Рудопромывочная машина', press: 'Пресс', wire: 'Волочильный станок', roll: 'Прокатный стан',
    alloy: 'Доменная печь', mix: 'Смеситель', electro: 'Электролизёр', chem: 'Химическая установка', refinery: 'Нефтеперерабатывающая установка',
    centrifuge: 'Газовая центрифуга', cascade: 'Каскад центрифуг', enrich: 'Линия обогащения', fab: 'Фабрикатор ТВЭЛов', reproc: 'Радиохимический завод', assembler: 'Сборщик' };

  /* ---------- задания ---------- */
  const has = (id, n) => (G) => G.count(id) >= (n || 1);
  const placed = (b) => (G) => G.stats.placed[b] > 0;
  AR.QUESTS = [
    { t: 'Первые шаги', h: 'Удерживайте ЛКМ на дереве — добудьте бревно. Выпавший предмет подберётся сам.', ok: has(D.LOG) },
    { t: 'Доски и палки', h: 'E — инвентарь. Во вкладке «Создание» сделайте доски, потом палки.', ok: has(I.STICK) },
    { t: 'Каменная кирка', h: 'Добудьте 3 булыжника и сделайте каменную кирку.', ok: has(I.PICK_S) },
    { t: 'Печь', h: '8 булыжников → печь. Поставьте её (ПКМ) и откройте (ПКМ).', ok: placed(D.FURNACE) },
    { t: 'Железо и медь', h: 'Руды — цветные крапинки в камне. Переплавьте железо и медь в печи на угле.', ok: (G) => G.count(I.IRON_ING) >= 4 && G.count(I.COPPER_ING) >= 2 },
    { t: 'Электричество', h: 'Пластины, проволока, катушка → угольный генератор. Заправьте его углём.', ok: placed(D.GEN) },
    { t: 'Кабели и дробилка', h: 'Медная проволока → кабель. Подключите дробилку: руда даёт вдвое больше металла.', ok: (G) => placed(D.CABLE)(G) && placed(D.CRUSHER)(G) },
    { t: 'Сплавы', h: 'Кирпичи → доменная печь: сталь (железо + уголь) и бронза (медь + олово).', ok: (G) => G.count(I.STEEL) > 0 && G.count(In('bronze')) > 0 },
    { t: 'Защита', h: 'Счётчик Гейгера, дозиметр и костюм химзащиты — дальше будет радиация.', ok: (G) => G.count(I.GEIGER) > 0 && G.count(I.DOSIMETER) > 0 && (G.count(I.SUIT_H) > 0 || G.armorRad() >= 0.5) },
    { t: 'Нефть и химия', h: 'Нефть — чёрные залежи в глубине. Канистры из олова. Нефтепереработка → пластик; химустановка у воды → серная кислота.', ok: (G) => G.count(I.CAN_H2SO4) > 0 || G.count(I.PLASTIC) > 0 },
    { t: 'Уран', h: 'Урановая руда светится зелёным глубоко под землёй и в пустошах. Добудьте 4 штуки.', ok: (G) => (G.stats.mined[MAT.uranium.ore] || 0) >= 4 },
    { t: 'Гексафторид', h: 'Флюорит + серная кислота → плавиковая кислота; + урановый порошок → UF₆.', ok: has(I.CAN_UF6) },
    { t: 'Обогащение', h: 'Центрифуга: 2 канистры UF₆ → обогащённый уран и уран-238.', ok: has(I.U_ENR, 3) },
    { t: 'Первый ТВЭЛ', h: 'Фабрикатор: обогащённый уран + стержень нержавеющей стали → урановый ТВЭЛ.', ok: has(I.ROD_U) },
    { t: 'Реактор', h: 'Соберите реактор, поставьте рядом воду, вставьте ТВЭЛ и борные стержни.', ok: placed(D.REACTOR) },
    { t: 'Турбина', h: 'Турбина вплотную к реактору, вода рядом, кабель к аккумулятору. Накопите 5000 кДж.', ok: (G) => G.stats.energy >= 5000 },
    { t: 'Наработка плутония', h: 'Мишень U-238 в реакторе → облучённая мишень → радиохимический завод → плутоний-239.', ok: has(I.PU239) },
    { t: 'Отходы', h: 'Отработанный ТВЭЛ → радиохимический завод. Отходы — в бочку, подальше от воды.', ok: placed(D.BARREL) },
    { t: 'Большая энергетика', h: 'Водо-водяной реактор на 9 ячеек с турбинами и градирнями.', ok: placed(D.PWR) },
    { t: 'Оружие возмездия', h: 'Полоний + бериллий → инициатор, линзы, корпус, плутоний → атомная бомба. Подожгите и бегите!', ok: (G) => G.stats.nukes > 0 },
  ];
})();
