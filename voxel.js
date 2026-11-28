/* Атомный рубеж — воксельный движок: блоки, предметы, текстуры (рисуются кодом),
   генерация мира, чанки 16×64×16 с объединённой геометрией и отсечением скрытых граней.
   Нужен three.min.js (r160). Всё складывается в глобальный объект window.AR. */
(function () {
  'use strict';
  const AR = (window.AR = window.AR || {});
  const THREE = window.THREE;

  const CS = 16, CH = 64, SEA = 20, LAYER = CS * CS, CA = LAYER * CH;
  Object.assign(AR, { CS, CH, SEA, LAYER });

  /* ---------- хэш, шум, генератор случайных чисел ---------- */
  function hash3(x, y, z, s) {
    let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(z | 0, 0x9e3779b1) ^ Math.imul(s | 0, 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
    h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
    h ^= h >>> 15;
    return (h >>> 0) / 4294967296;
  }
  const smooth = (t) => t * t * (3 - 2 * t);
  function vnoise2(x, z, s) {
    const xi = Math.floor(x), zi = Math.floor(z), u = smooth(x - xi), v = smooth(z - zi);
    const a = hash3(xi, 0, zi, s), b = hash3(xi + 1, 0, zi, s), c = hash3(xi, 0, zi + 1, s), d = hash3(xi + 1, 0, zi + 1, s);
    return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
  }
  function fbm2(x, z, s, oct) {
    let sum = 0, amp = 1, f = 1, norm = 0;
    for (let i = 0; i < oct; i++) { sum += vnoise2(x * f, z * f, s + i * 31) * amp; norm += amp; amp *= 0.5; f *= 2; }
    return sum / norm;
  }
  function rng(seed) {
    return function () {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  AR.hash3 = hash3;

  /* ---------- блоки и предметы ---------- */
  const B = {
    AIR: 0, GRASS: 1, DIRT: 2, STONE: 3, SAND: 4, WATER: 5, LOG: 6, LEAVES: 7, COAL: 8, IRON: 9, LEAD: 10,
    URAN: 11, THOR: 12, PLANKS: 13, COBBLE: 14, GLASS: 15, FURNACE: 16, CENTRI: 17, REACTOR: 18, LEADBLK: 19,
    CONCRETE: 20, FALLOUT: 21, SCORCH: 22, NUKE: 23, BEDROCK: 24, TNT: 25,
  };
  const I = {
    COAL: 100, IRON_ING: 101, LEAD_ING: 102, U_NAT: 103, U_ENR: 104, PU: 105, TH: 106,
    ROD_U: 107, ROD_TH: 108, ROD_PU: 109, ROD_DEP: 110, STICK: 111, PICK_S: 112, PICK_I: 113,
    GEIGER: 114, ANTIRAD: 115, SUIT_H: 116, SUIT_L: 117, BUCKET: 118, BUCKET_W: 119,
  };
  AR.B = B; AR.I = I;

  const TILES = ['grass_top', 'grass_side', 'dirt', 'stone', 'sand', 'water', 'log_top', 'log_side', 'leaves',
    'coal_ore', 'iron_ore', 'lead_ore', 'uran_ore', 'thor_ore', 'planks', 'cobble', 'glass', 'furnace_top',
    'furnace_front', 'centri_top', 'centri_side', 'centri_bottom', 'reactor_top', 'reactor_side', 'leadblk',
    'concrete', 'fallout', 'scorch', 'nuke_top', 'nuke_side', 'bedrock', 'tnt_top', 'tnt_side'];
  const T = {};
  TILES.forEach((n, i) => { T[n] = i; });

  const BLOCKS = [];
  const OPAQ = new Uint8Array(256), SOLID = new Uint8Array(256);
  function def(id, o) {
    const bd = Object.assign({ id, name: '', tiles: ['stone'], hard: 1, pick: false, drop: id, solid: true, opaque: true, trans: false, glow: false, rad: 0, machine: null }, o);
    const t = bd.tiles;
    bd.t = [T[t[0]], T[t[1] || t[0]], T[t[2] || t[0]]];
    BLOCKS[id] = bd;
    OPAQ[id] = bd.opaque && bd.solid ? 1 : 0;
    SOLID[id] = bd.solid ? 1 : 0;
  }
  def(B.AIR, { name: 'Воздух', solid: false, opaque: false, hard: 0, drop: 0 });
  def(B.GRASS, { name: 'Трава', tiles: ['grass_top', 'grass_side', 'dirt'], hard: 0.6, drop: B.DIRT });
  def(B.DIRT, { name: 'Земля', tiles: ['dirt'], hard: 0.5 });
  def(B.STONE, { name: 'Камень', tiles: ['stone'], hard: 2.2, pick: true, drop: B.COBBLE });
  def(B.SAND, { name: 'Песок', tiles: ['sand'], hard: 0.5 });
  def(B.WATER, { name: 'Вода', tiles: ['water'], solid: false, opaque: false, trans: true, hard: -1, drop: 0 });
  def(B.LOG, { name: 'Бревно', tiles: ['log_top', 'log_side', 'log_top'], hard: 1.4 });
  def(B.LEAVES, { name: 'Листва', tiles: ['leaves'], hard: 0.25 });
  def(B.COAL, { name: 'Угольная руда', tiles: ['coal_ore'], hard: 2.4, pick: true, drop: I.COAL });
  def(B.IRON, { name: 'Железная руда', tiles: ['iron_ore'], hard: 2.8, pick: true });
  def(B.LEAD, { name: 'Свинцовая руда', tiles: ['lead_ore'], hard: 2.8, pick: true });
  def(B.URAN, { name: 'Урановая руда', tiles: ['uran_ore'], hard: 3, pick: true, glow: true, rad: 0.5 });
  def(B.THOR, { name: 'Ториевая руда', tiles: ['thor_ore'], hard: 3, pick: true, rad: 0.2 });
  def(B.PLANKS, { name: 'Доски', tiles: ['planks'], hard: 1 });
  def(B.COBBLE, { name: 'Булыжник', tiles: ['cobble'], hard: 2, pick: true });
  def(B.GLASS, { name: 'Стекло', tiles: ['glass'], hard: 0.4, opaque: false, trans: true });
  def(B.FURNACE, { name: 'Печь', tiles: ['furnace_top', 'furnace_front', 'furnace_top'], hard: 2, pick: true, machine: 'furnace' });
  def(B.CENTRI, { name: 'Центрифуга', tiles: ['centri_top', 'centri_side', 'centri_bottom'], hard: 2.5, pick: true, machine: 'centrifuge' });
  def(B.REACTOR, { name: 'Ядерный реактор', tiles: ['reactor_top', 'reactor_side', 'reactor_top'], hard: 4, pick: true, machine: 'reactor' });
  def(B.LEADBLK, { name: 'Свинцовый блок', tiles: ['leadblk'], hard: 3, pick: true });
  def(B.CONCRETE, { name: 'Бетон', tiles: ['concrete'], hard: 4, pick: true });
  def(B.FALLOUT, { name: 'Радиоактивный пепел', tiles: ['fallout'], hard: 0.4, drop: 0, glow: true, rad: 1.2 });
  def(B.SCORCH, { name: 'Выжженная земля', tiles: ['scorch'], hard: 0.6, rad: 0.08 });
  def(B.NUKE, { name: 'Атомный заряд', tiles: ['nuke_top', 'nuke_side', 'nuke_top'], hard: 1.5, rad: 0.3 });
  def(B.BEDROCK, { name: 'Коренная порода', tiles: ['bedrock'], hard: -1, drop: 0 });
  def(B.TNT, { name: 'Взрывчатка', tiles: ['tnt_top', 'tnt_side', 'tnt_top'], hard: 0.5 });
  AR.BLOCKS = BLOCKS; AR.OPAQ = OPAQ; AR.SOLID = SOLID;

  const ITEMS = {};
  function item(id, o) { ITEMS[id] = Object.assign({ id, name: '', max: 64, rad: 0, block: false }, o); }
  BLOCKS.forEach((bd) => {
    if (!bd || bd.id === B.AIR || bd.id === B.WATER) return;
    item(bd.id, { name: bd.name, block: true, rad: bd.rad * 0.3 });
  });
  item(I.COAL, { name: 'Уголь' });
  item(I.IRON_ING, { name: 'Железный слиток' });
  item(I.LEAD_ING, { name: 'Свинцовый слиток' });
  item(I.U_NAT, { name: 'Природный уран', rad: 0.12 });
  item(I.U_ENR, { name: 'Обогащённый уран', rad: 0.35 });
  item(I.PU, { name: 'Плутоний', rad: 0.9 });
  item(I.TH, { name: 'Торий', rad: 0.06 });
  item(I.ROD_U, { name: 'Урановый ТВЭЛ', max: 1, rad: 0.3, rod: { power: 1, life: 240 } });
  item(I.ROD_TH, { name: 'Ториевый ТВЭЛ', max: 1, rad: 0.1, rod: { power: 0.55, life: 480 } });
  item(I.ROD_PU, { name: 'Плутониевый ТВЭЛ', max: 1, rad: 0.8, rod: { power: 1.7, life: 200 } });
  item(I.ROD_DEP, { name: 'Отработанный ТВЭЛ', max: 1, rad: 2.5 });
  item(I.STICK, { name: 'Палка' });
  item(I.PICK_S, { name: 'Каменная кирка', max: 1, tool: 2.5 });
  item(I.PICK_I, { name: 'Железная кирка', max: 1, tool: 4.5 });
  item(I.GEIGER, { name: 'Счётчик Гейгера', max: 1 });
  item(I.ANTIRAD, { name: 'Антирадин', max: 16 });
  item(I.SUIT_H, { name: 'Костюм химзащиты', max: 1, suit: 0.5 });
  item(I.SUIT_L, { name: 'Свинцовый костюм', max: 1, suit: 0.85 });
  item(I.BUCKET, { name: 'Ведро', max: 1 });
  item(I.BUCKET_W, { name: 'Ведро воды', max: 1 });
  AR.ITEMS = ITEMS;
  AR.ITEM_ORDER = Object.keys(ITEMS).map(Number).filter((id) => id !== B.BEDROCK).sort((a, b) => a - b);

  /* ---------- текстуры ---------- */
  const clamp255 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v | 0);
  const vary = (c, v, R) => { const k = 1 + (R() - 0.5) * 2 * v; return [c[0] * k, c[1] * k, c[2] * k]; };
  function fillN(set, R, c, v, a) { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) set(x, y, vary(c, v, R), a); }
  function specks(set, R, c, n, v) { for (let i = 0; i < n; i++) set((R() * 16) | 0, (R() * 16) | 0, vary(c, v || 0.1, R)); }
  function blobs(set, R, c, n) {
    for (let i = 0; i < n; i++) {
      const cx = 2 + R() * 12, cy = 2 + R() * 12, r = 1 + R() * 1.3;
      for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) {
        if (x * x + y * y <= r * r * (0.7 + R() * 0.5)) set(Math.round(cx + x), Math.round(cy + y), vary(c, 0.15, R));
      }
    }
  }
  const PAINT = {
    dirt(s, R) { fillN(s, R, [134, 96, 67], 0.16); specks(s, R, [96, 68, 46], 14); specks(s, R, [160, 120, 86], 6); },
    grass_top(s, R) { fillN(s, R, [92, 158, 54], 0.18); specks(s, R, [122, 190, 72], 18); specks(s, R, [70, 128, 40], 12); },
    grass_side(s, R) {
      PAINT.dirt(s, R);
      for (let x = 0; x < 16; x++) { const g = 3 + ((R() * 2.2) | 0); for (let y = 0; y < g; y++) s(x, y, vary([92, 158, 54], 0.15, R)); }
    },
    stone(s, R) { fillN(s, R, [128, 128, 128], 0.1); specks(s, R, [100, 100, 100], 24); specks(s, R, [150, 150, 150], 10); },
    sand(s, R) { fillN(s, R, [222, 210, 156], 0.06); specks(s, R, [196, 182, 128], 16); },
    water(s, R) {
      fillN(s, R, [46, 98, 204], 0.07, 0.72);
      for (let i = 0; i < 7; i++) { const y = (R() * 16) | 0, x0 = (R() * 12) | 0; for (let j = 0; j < 4; j++) s(x0 + j, y, [110, 165, 245], 0.8); }
    },
    log_top(s, R) {
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
        const c = d > 6.5 ? [96, 72, 44] : ((d | 0) % 2 ? [170, 136, 86] : [146, 112, 68]);
        s(x, y, vary(c, 0.06, R));
      }
    },
    log_side(s, R) {
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) s(x, y, vary((x % 4 === 0 || (x * 7 + y) % 11 === 0) ? [80, 60, 36] : [108, 81, 50], 0.1, R));
    },
    leaves(s, R) { fillN(s, R, [54, 120, 40], 0.28); specks(s, R, [32, 78, 24], 34); specks(s, R, [80, 150, 60], 12); },
    coal_ore(s, R) { PAINT.stone(s, R); blobs(s, R, [34, 34, 34], 5); },
    iron_ore(s, R) { PAINT.stone(s, R); blobs(s, R, [214, 168, 136], 5); },
    lead_ore(s, R) { PAINT.stone(s, R); blobs(s, R, [84, 92, 140], 5); specks(s, R, [170, 178, 210], 5); },
    uran_ore(s, R) { PAINT.stone(s, R); blobs(s, R, [96, 255, 84], 5); specks(s, R, [200, 255, 170], 4); },
    thor_ore(s, R) { PAINT.stone(s, R); blobs(s, R, [204, 116, 70], 5); },
    planks(s, R) {
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const board = y >> 2;
        let c = board % 2 ? [164, 128, 78] : [180, 142, 88];
        if (y % 4 === 3 || x === (board * 5 + 3) % 16) c = [118, 90, 54];
        s(x, y, vary(c, 0.05, R));
      }
    },
    cobble(s, R) {
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const row = y >> 2, xx = x + row * 3;
        const mortar = xx % 5 === 0 || y % 4 === 0;
        const cell = ((xx / 5) | 0) * 7 + row * 13;
        const sh = 100 + ((cell * 37) % 50);
        s(x, y, mortar ? vary([82, 82, 82], 0.08, R) : vary([sh, sh, sh], 0.08, R));
      }
    },
    glass(s, R) {
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        if (x === 0 || y === 0 || x === 15 || y === 15) s(x, y, [215, 236, 255], 0.95);
        else if ((x - y === 4 || x - y === 5) && x > 3 && x < 13) s(x, y, [255, 255, 255], 0.55);
        else s(x, y, [205, 230, 255], 0.12);
      }
      R();
    },
    furnace_top(s, R) {
      fillN(s, R, [112, 112, 112], 0.08);
      for (let i = 0; i < 16; i++) { s(i, 0, [70, 70, 70]); s(i, 15, [70, 70, 70]); s(0, i, [70, 70, 70]); s(15, i, [70, 70, 70]); }
    },
    furnace_front(s, R) {
      PAINT.cobble(s, R);
      for (let y = 7; y < 14; y++) for (let x = 4; x < 12; x++) s(x, y, y > 10 ? vary([255, 140, 40], 0.2, R) : [28, 20, 16]);
    },
    centri_top(s, R) {
      fillN(s, R, [168, 172, 180], 0.05);
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const d = Math.hypot(x - 7.5, y - 7.5);
        if (d < 6.3 && d > 4.6) s(x, y, [78, 84, 96]);
        if (d < 2) s(x, y, [70, 210, 100]);
      }
    },
    centri_side(s, R) {
      fillN(s, R, [176, 181, 190], 0.05);
      for (let y = 0; y < 16; y++) { s(3, y, [120, 124, 132]); s(12, y, [120, 124, 132]); }
      for (let x = 0; x < 16; x++) { s(x, 0, [90, 94, 102]); s(x, 15, [90, 94, 102]); }
      for (let y = 3; y < 13; y++) for (let x = 6; x < 10; x++) s(x, y, vary([84, 206, 118], 0.2, R));
    },
    centri_bottom(s, R) { fillN(s, R, [118, 122, 130], 0.08); },
    reactor_top(s, R) {
      fillN(s, R, [72, 80, 92], 0.07);
      for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
        const cx = 2 + i * 5, cy = 2 + j * 5, c = i === 1 && j === 1 ? [90, 170, 255] : [28, 32, 40];
        for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) s(cx + x, cy + y, c);
      }
    },
    reactor_side(s, R) {
      fillN(s, R, [76, 84, 96], 0.06);
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        if (y < 3 || y > 12) s(x, y, ((x + y) >> 1) % 2 ? [236, 190, 30] : [30, 30, 30]);
        else if (x >= 5 && x <= 10 && y >= 5 && y <= 10) s(x, y, (x === 5 || x === 10 || y === 5 || y === 10) ? [40, 44, 52] : vary([70, 150, 255], 0.25, R));
      }
    },
    leadblk(s, R) {
      fillN(s, R, [88, 92, 112], 0.05);
      for (let i = 0; i < 16; i++) { s(i, 0, [124, 128, 150]); s(0, i, [124, 128, 150]); s(i, 15, [58, 60, 76]); s(15, i, [58, 60, 76]); }
    },
    concrete(s, R) { fillN(s, R, [160, 160, 154], 0.05); specks(s, R, [122, 122, 118], 10); },
    fallout(s, R) { fillN(s, R, [92, 102, 84], 0.25); specks(s, R, [150, 255, 110], 16, 0.2); },
    scorch(s, R) { fillN(s, R, [56, 45, 36], 0.3); specks(s, R, [20, 18, 16], 24); },
    nuke_top(s, R) {
      fillN(s, R, [86, 96, 58], 0.08);
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const d = Math.hypot(x - 7.5, y - 7.5);
        if (d > 5 && d < 6.2) s(x, y, [58, 64, 38]);
        if (d < 3.2) s(x, y, [240, 200, 30]);
        if (d < 1.2) s(x, y, [20, 20, 20]);
      }
    },
    nuke_side(s, R) {
      fillN(s, R, [86, 96, 58], 0.08);
      for (let y = 6; y < 10; y++) for (let x = 0; x < 16; x++) s(x, y, (y === 7 || y === 8) && x % 4 === 1 ? [20, 20, 20] : [236, 196, 34]);
      [[1, 1], [14, 1], [1, 14], [14, 14]].forEach((p) => s(p[0], p[1], [150, 156, 130]));
    },
    bedrock(s, R) { fillN(s, R, [68, 68, 68], 0.5); },
    tnt_top(s, R) { fillN(s, R, [190, 48, 36], 0.08); for (let y = 6; y < 10; y++) for (let x = 6; x < 10; x++) s(x, y, [60, 60, 60]); },
    tnt_side(s, R) {
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        let c = x % 4 === 0 ? [150, 34, 26] : [192, 50, 38];
        if (y >= 6 && y <= 9) c = (y === 7 || y === 8) && x > 2 && x < 13 && x % 3 !== 2 ? [30, 30, 30] : [236, 234, 222];
        s(x, y, vary(c, 0.05, R));
      }
    },
  };

  function makeAtlas() {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 128;
    const ctx = cv.getContext('2d');
    TILES.forEach((name, i) => {
      const img = ctx.createImageData(16, 16), R = rng(1000 + i * 7919);
      const set = (x, y, c, a) => {
        if (x < 0 || y < 0 || x > 15 || y > 15) return;
        const o = (y * 16 + x) * 4;
        img.data[o] = clamp255(c[0]); img.data[o + 1] = clamp255(c[1]); img.data[o + 2] = clamp255(c[2]);
        img.data[o + 3] = a == null ? 255 : clamp255(a * 255);
      };
      PAINT[name](set, R);
      ctx.putImageData(img, (i % 8) * 16, Math.floor(i / 8) * 16);
    });
    return cv;
  }

  /* ---------- иконки предметов (32×32, data URL) ---------- */
  function iconCanvas() { const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'); x.imageSmoothingEnabled = false; return [c, x]; }
  function blockIcon(atlas, bd) {
    const [c, x] = iconCanvas();
    const tile = (ti) => [(ti % 8) * 16, Math.floor(ti / 8) * 16];
    const face = (ti, a, b, cc, d, e, f, shade) => {
      const [sx, sy] = tile(ti);
      x.setTransform(a, b, cc, d, e, f);
      x.drawImage(atlas, sx, sy, 16, 16, 0, 0, 16, 16);
      if (shade) { x.fillStyle = 'rgba(0,0,0,' + shade + ')'; x.fillRect(0, 0, 16, 16); }
    };
    face(bd.t[1], 1, 0.5, 0, 1, 0, 8, 0.22);
    face(bd.t[1], 1, -0.5, 0, 1, 16, 16, 0.4);
    face(bd.t[0], 1, 0.5, -1, 0.5, 16, 0, 0);
    x.setTransform(1, 0, 0, 1, 0, 0);
    return c;
  }
  function pix(x, col, rects) { x.fillStyle = col; rects.forEach((r) => x.fillRect(r[0] * 2, r[1] * 2, (r[2] || 1) * 2, (r[3] || 1) * 2)); }
  function ingot(x, c, hi, lo) {
    pix(x, lo, [[2, 6, 12, 6]]);
    pix(x, c, [[3, 7, 10, 4]]);
    pix(x, hi, [[4, 7, 8, 1], [3, 8, 1, 2]]);
  }
  function rodIcon(x, c, hi) {
    pix(x, '#3a3f48', [[6, 1, 4, 14]]);
    pix(x, '#9aa3ad', [[7, 1, 2, 14]]);
    pix(x, c, [[7, 3, 2, 10]]);
    pix(x, hi, [[7, 4, 1, 2], [7, 8, 1, 2]]);
    pix(x, '#20242a', [[6, 1, 4, 1], [6, 14, 4, 1]]);
  }
  function stick(x) { for (let i = 0; i < 10; i++) pix(x, i % 3 ? '#8a6436' : '#6d4c28', [[3 + i, 12 - i]]); }
  function pickIcon(x, head, hi) {
    stick(x);
    pix(x, head, [[4, 2, 8, 2], [3, 3, 2, 3], [11, 3, 2, 3], [2, 5, 1, 2], [13, 5, 1, 2]]);
    pix(x, hi, [[5, 2, 6, 1]]);
  }
  function suitIcon(x, c, dark, visor) {
    pix(x, c, [[4, 3, 8, 11], [2, 4, 2, 7], [12, 4, 2, 7], [5, 0, 6, 4]]);
    pix(x, dark, [[4, 9, 8, 1], [7, 10, 2, 4], [2, 10, 2, 1], [12, 10, 2, 1]]);
    pix(x, visor, [[6, 1, 4, 2]]);
  }
  const ITEM_ICON = {
    [I.COAL](x) { pix(x, '#1c1c1c', [[4, 5, 8, 7], [3, 7, 10, 3], [6, 4, 4, 9]]); pix(x, '#4a4a4a', [[5, 6, 2, 1], [9, 8, 2, 1], [6, 10, 1, 1]]); },
    [I.IRON_ING](x) { ingot(x, '#c9ccd2', '#f2f4f7', '#6f737a'); },
    [I.LEAD_ING](x) { ingot(x, '#5c6385', '#8d95bb', '#323650'); },
    [I.U_NAT](x) { ingot(x, '#3f6b33', '#6ea05c', '#22381c'); },
    [I.U_ENR](x) { ingot(x, '#52e04a', '#c8ffb8', '#1f6e1a'); },
    [I.PU](x) { ingot(x, '#6a5c78', '#b9a8d0', '#2d2536'); pix(x, '#ff8a4a', [[7, 9, 2, 1]]); },
    [I.TH](x) { ingot(x, '#b8a690', '#e6dccc', '#6a5c4a'); },
    [I.ROD_U](x) { rodIcon(x, '#4be043', '#c8ffb8'); },
    [I.ROD_TH](x) { rodIcon(x, '#c98a5a', '#f0caa8'); },
    [I.ROD_PU](x) { rodIcon(x, '#8a6fb0', '#e0c8ff'); },
    [I.ROD_DEP](x) { rodIcon(x, '#4a4636', '#7a6f4a'); },
    [I.STICK](x) { stick(x); },
    [I.PICK_S](x) { pickIcon(x, '#7d7d7d', '#b0b0b0'); },
    [I.PICK_I](x) { pickIcon(x, '#c9ccd2', '#ffffff'); },
    [I.GEIGER](x) {
      pix(x, '#2b2b2b', [[2, 5, 12, 10]]);
      pix(x, '#e2b52a', [[3, 6, 10, 8]]);
      pix(x, '#0f2a14', [[5, 7, 6, 3]]);
      pix(x, '#58ff6a', [[6, 8, 3, 1]]);
      pix(x, '#9aa3ad', [[3, 2, 10, 2]]);
      pix(x, '#444', [[4, 11, 2, 2], [10, 11, 2, 2]]);
    },
    [I.ANTIRAD](x) {
      pix(x, '#f2f2f2', [[5, 2, 6, 2]]);
      pix(x, '#e36d1e', [[4, 4, 8, 10]]);
      pix(x, '#ffffff', [[5, 7, 6, 4]]);
      pix(x, '#d9262a', [[7, 7, 2, 4], [5, 8, 6, 2]]);
    },
    [I.SUIT_H](x) { suitIcon(x, '#e8c43a', '#9a7d1c', '#2b3b4a'); },
    [I.SUIT_L](x) { suitIcon(x, '#5c6385', '#323650', '#9fe0ff'); },
    [I.BUCKET](x) { pix(x, '#6f737a', [[3, 5, 10, 9], [2, 4, 12, 1]]); pix(x, '#c9ccd2', [[4, 6, 8, 7]]); pix(x, '#2a2a2a', [[4, 6, 8, 1]]); },
    [I.BUCKET_W](x) { pix(x, '#6f737a', [[3, 5, 10, 9], [2, 4, 12, 1]]); pix(x, '#c9ccd2', [[4, 7, 8, 6]]); pix(x, '#3a74e0', [[4, 5, 8, 2]]); },
  };

  /* ---------- графика: атлас, материалы, иконки ---------- */
  AR.initGraphics = function () {
    const atlas = makeAtlas();
    const tex = new THREE.CanvasTexture(atlas);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    const mats = {
      solid: new THREE.MeshBasicMaterial({ map: tex, vertexColors: true }),
      glow: new THREE.MeshBasicMaterial({ map: tex, vertexColors: true }),
      trans: new THREE.MeshBasicMaterial({ map: tex, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }),
    };
    const icons = {}, iconCanvases = {};
    AR.ITEM_ORDER.forEach((id) => {
      let c;
      if (ITEMS[id].block) c = blockIcon(atlas, BLOCKS[id]);
      else { const r = iconCanvas(); ITEM_ICON[id](r[1]); c = r[0]; }
      iconCanvases[id] = c;
      try { icons[id] = c.toDataURL(); } catch (e) { icons[id] = ''; }
    });
    AR.gfx = { atlas, tex, mats, icons, iconCanvases };
    return AR.gfx;
  };
  /** UV-координаты плитки атласа: [u0, vBottom, u1, vTop]. */
  AR.tileUV = function (ti) {
    const e = 0.0008;
    return [(ti % 8) / 8 + e, 1 - (Math.floor(ti / 8) + 1) / 8 + e, (ti % 8 + 1) / 8 - e, 1 - Math.floor(ti / 8) / 8 - e];
  };

  /* ---------- генерация рельефа ---------- */
  function heightAt(x, z, s) {
    const c = fbm2(x / 110, z / 110, s, 4);
    const hl = fbm2(x / 28, z / 28, s + 7, 3);
    const m = Math.max(0, fbm2(x / 170, z / 170, s + 13, 2) - 0.55) / 0.45;
    const h = 23 + (c - 0.5) * 34 + (hl - 0.5) * 7 + m * m * 24;
    return Math.max(3, Math.min(CH - 12, Math.floor(h)));
  }
  AR.heightAt = heightAt;
  // [блок, размер ячейки, minY, maxY, вероятность жилы, радиус]
  const ORES = [
    [B.COAL, 5, 5, 60, 0.45, 1.6],
    [B.IRON, 6, 3, 45, 0.38, 1.45],
    [B.LEAD, 7, 3, 34, 0.36, 1.45],
    [B.URAN, 8, 2, 22, 0.34, 1.35],
    [B.THOR, 8, 2, 28, 0.2, 1.25],
  ];
  function oreAt(x, y, z, seed) {
    for (let i = 0; i < ORES.length; i++) {
      const o = ORES[i];
      if (y < o[2] || y > o[3]) continue;
      const c = o[1], cx = Math.floor(x / c), cy = Math.floor(y / c), cz = Math.floor(z / c), s = seed + 1000 * (i + 1);
      if (hash3(cx, cy, cz, s) > o[4]) continue;
      const dx = x + 0.5 - (cx * c + 1 + hash3(cx, cy, cz, s + 1) * (c - 2));
      const dy = y + 0.5 - (cy * c + 1 + hash3(cx, cy, cz, s + 2) * (c - 2));
      const dz = z + 0.5 - (cz * c + 1 + hash3(cx, cy, cz, s + 3) * (c - 2));
      if (dx * dx + dy * dy + dz * dz < o[5] * o[5] && hash3(x, y, z, s + 4) < 0.85) return o[0];
    }
    return 0;
  }

  /* ---------- грани куба для мешинга ---------- */
  const PAD = 18, PL = PAD * PAD;
  const FACES = [
    { n: [1, 0, 0], side: 1, c: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]] },
    { n: [-1, 0, 0], side: 1, c: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
    { n: [0, 1, 0], side: 0, c: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]] },
    { n: [0, -1, 0], side: 2, c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
    { n: [0, 0, 1], side: 1, c: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
    { n: [0, 0, -1], side: 1, c: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]] },
  ];
  const FACE_SHADE = [0.8, 0.8, 1, 0.55, 0.68, 0.68], AO_LEVEL = [0.5, 0.68, 0.84, 1];
  const LIGHT = new Float32Array(24);
  FACES.forEach((F, f) => {
    F.d = F.n[0] + F.n[2] * PAD + F.n[1] * PL;
    const a = F.n[0] ? 0 : F.n[1] ? 1 : 2, t1 = (a + 1) % 3, t2 = (a + 2) % 3;
    F.ao = F.c.map((c) => {
      const s1 = [0, 0, 0], s2 = [0, 0, 0];
      s1[t1] = c[t1] ? 1 : -1; s2[t2] = c[t2] ? 1 : -1;
      return [
        [F.n[0] + s1[0], F.n[1] + s1[1], F.n[2] + s1[2]],
        [F.n[0] + s2[0], F.n[1] + s2[1], F.n[2] + s2[2]],
        [F.n[0] + s1[0] + s2[0], F.n[1] + s1[1] + s2[1], F.n[2] + s1[2] + s2[2]],
      ].map((o) => [o[0] + o[2] * PAD + o[1] * PL, o[1]]);
    });
    for (let k = 0; k < 4; k++) LIGHT[f * 4 + k] = Math.pow(FACE_SHADE[f] * AO_LEVEL[k], 2.2);
  });
  const P = new Uint8Array(PL * CH);

  const ckey = (cx, cz) => ((cx & 0xffff) << 16) | (cz & 0xffff);
  AR.ckey = ckey;

  /* ---------- мир ---------- */
  function World(scene, seed, mats) {
    this.scene = scene; this.seed = seed | 0; this.mats = mats;
    this.chunks = new Map(); this.diffs = new Map(); this.touched = new Set();
    this.rd = 4; this._last = null; this.frame = 0;
    this.order = [];
    for (let dz = -11; dz <= 11; dz++) for (let dx = -11; dx <= 11; dx++) this.order.push([dx, dz, Math.max(Math.abs(dx), Math.abs(dz)), dx * dx + dz * dz]);
    this.order.sort((a, b) => a[3] - b[3]);
  }
  AR.World = World;
  const W = World.prototype;

  W.getChunk = function (cx, cz) { return this.chunks.get(ckey(cx, cz)); };
  W.isLoaded = function (x, z) { return this.chunks.has(ckey(Math.floor(x) >> 4, Math.floor(z) >> 4)); };
  W.getBlock = function (x, y, z) {
    if (y < 0) return B.BEDROCK;
    if (y >= CH) return 0;
    const cx = x >> 4, cz = z >> 4;
    let ch = this._last;
    if (!ch || ch.cx !== cx || ch.cz !== cz) { ch = this.chunks.get(ckey(cx, cz)); if (!ch) return 0; this._last = ch; }
    return ch.data[(x & 15) + ((z & 15) << 4) + (y << 8)];
  };
  W.markDirty = function (cx, cz) { const ch = this.chunks.get(ckey(cx, cz)); if (ch) ch.dirty = true; };
  /** Быстрая запись без немедленной перестройки (для взрывов). */
  W.setBlockFast = function (x, y, z, id) {
    if (y < 0 || y >= CH) return;
    const cx = x >> 4, cz = z >> 4, k = ckey(cx, cz), li = (x & 15) + ((z & 15) << 4) + (y << 8);
    let dm = this.diffs.get(k);
    if (!dm) { dm = new Map(); this.diffs.set(k, dm); }
    dm.set(li, id);
    const ch = this.chunks.get(k);
    if (ch) ch.data[li] = id;
    this.touched.add(k);
  };
  /** После пачки setBlockFast: пометить затронутые чанки и соседей (для AO и граней). */
  W.flushTouched = function () {
    for (const k of this.touched) {
      const cx = k >> 16, cz = (k << 16) >> 16;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) this.markDirty(cx + dx, cz + dz);
    }
    this.touched.clear();
  };
  W.setBlock = function (x, y, z, id) {
    if (y < 0 || y >= CH) return false;
    this.setBlockFast(x, y, z, id);
    this.touched.clear();
    const cx = x >> 4, cz = z >> 4, lx = x & 15, lz = z & 15;
    const sx = lx === 0 ? -1 : lx === 15 ? 1 : 0, sz = lz === 0 ? -1 : lz === 15 ? 1 : 0;
    this.markDirty(cx, cz);
    if (sx) this.markDirty(cx + sx, cz);
    if (sz) this.markDirty(cx, cz + sz);
    if (sx && sz) this.markDirty(cx + sx, cz + sz);
    return true;
  };
  /** Немедленно перестроить грязные чанки рядом с точкой (после действий игрока). */
  W.remeshAround = function (x, z) {
    const cx = Math.floor(x) >> 4, cz = Math.floor(z) >> 4;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const ch = this.getChunk(cx + dx, cz + dz);
      if (ch && ch.dirty && ch.meshed !== false && this.neighborsReady(ch.cx, ch.cz)) this.buildMesh(ch);
    }
  };
  W.neighborsReady = function (cx, cz) {
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (!this.chunks.has(ckey(cx + dx, cz + dz))) return false;
    return true;
  };

  W.generate = function (cx, cz) {
    const d = new Uint8Array(CA), ox = cx * CS, oz = cz * CS, seed = this.seed, hm = new Int16Array(LAYER);
    for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
      const wx = ox + x, wz = oz + z, h = heightAt(wx, wz, seed), col = x + z * CS, beach = h <= SEA + 1;
      hm[col] = h;
      const top = Math.max(h, SEA);
      for (let y = 0; y <= top; y++) {
        let b;
        if (y === 0) b = B.BEDROCK;
        else if (y > h) b = B.WATER;
        else if (y === 1 && hash3(wx, 1, wz, seed) < 0.5) b = B.BEDROCK;
        else if (y < h - 3) b = oreAt(wx, y, wz, seed) || B.STONE;
        else if (y < h) b = beach ? B.SAND : B.DIRT;
        else b = beach ? B.SAND : B.GRASS;
        d[col + y * LAYER] = b;
      }
    }
    for (let z = -2; z < CS + 2; z++) for (let x = -2; x < CS + 2; x++) {
      const wx = ox + x, wz = oz + z;
      if (hash3(wx, 7, wz, seed + 99) > 0.012) continue;
      const inside = x >= 0 && x < CS && z >= 0 && z < CS;
      const h = inside ? hm[x + z * CS] : heightAt(wx, wz, seed);
      if (h <= SEA + 1 || h > CH - 10) continue;
      const th = 4 + Math.floor(hash3(wx, 8, wz, seed) * 3);
      for (let ly = h + th - 2; ly <= h + th + 1; ly++) {
        const r = ly >= h + th ? 1 : 2;
        for (let lz = -r; lz <= r; lz++) for (let lx = -r; lx <= r; lx++) {
          if (r === 2 && Math.abs(lx) === 2 && Math.abs(lz) === 2 && hash3(wx + lx, ly, wz + lz, seed + 5) < 0.6) continue;
          const tx = x + lx, tz = z + lz;
          if (tx < 0 || tx >= CS || tz < 0 || tz >= CS || ly >= CH) continue;
          const i = tx + tz * CS + ly * LAYER;
          if (!d[i]) d[i] = B.LEAVES;
        }
      }
      if (inside) for (let ty = h + 1; ty <= h + th && ty < CH; ty++) d[x + z * CS + ty * LAYER] = B.LOG;
    }
    const dm = this.diffs.get(ckey(cx, cz));
    if (dm) for (const [i, id] of dm) d[i] = id;
    const ch = { cx, cz, data: d, mesh: null, tmesh: null, dirty: true, src: null };
    this.chunks.set(ckey(cx, cz), ch);
    return ch;
  };

  W.disposeMesh = function (ch) {
    if (ch.mesh) { this.scene.remove(ch.mesh); ch.mesh.geometry.dispose(); ch.mesh = null; }
    if (ch.tmesh) { this.scene.remove(ch.tmesh); ch.tmesh.geometry.dispose(); ch.tmesh = null; }
  };

  function toGeo(groups) {
    let nv = 0, ni = 0;
    groups.forEach((g) => { nv += g.n; ni += g.i.length; });
    if (!ni) return null;
    const pos = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), col = new Float32Array(nv * 3), idx = new Uint32Array(ni);
    const geo = new THREE.BufferGeometry();
    let vo = 0, io = 0;
    groups.forEach((g, gi) => {
      pos.set(g.p, vo * 3); uv.set(g.u, vo * 2); col.set(g.c, vo * 3);
      for (let k = 0; k < g.i.length; k++) idx[io + k] = g.i[k] + vo;
      if (g.i.length) geo.addGroup(io, g.i.length, gi);
      vo += g.n; io += g.i.length;
    });
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeBoundingSphere();
    return geo;
  }

  W.buildMesh = function (ch) {
    const ox = ch.cx * CS, oz = ch.cz * CS, nbs = [];
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const n = this.chunks.get(ckey(ch.cx + dx, ch.cz + dz));
      nbs.push(n ? n.data : null);
    }
    for (let z = -1; z <= CS; z++) for (let x = -1; x <= CS; x++) {
      const dx = x < 0 ? -1 : x >= CS ? 1 : 0, dz = z < 0 ? -1 : z >= CS ? 1 : 0;
      const src = nbs[(dz + 1) * 3 + dx + 1], base = x + 1 + (z + 1) * PAD;
      if (!src) { for (let y = 0; y < CH; y++) P[base + y * PL] = 0; continue; }
      const li = (x & 15) + ((z & 15) << 4);
      for (let y = 0; y < CH; y++) P[base + y * PL] = src[li + y * LAYER];
    }
    const G = [0, 1, 2].map(() => ({ p: [], u: [], c: [], i: [], n: 0 }));
    const src = [], ao = [0, 0, 0, 0];
    const occ = (pi, y, o) => { const ny = y + o[1]; if (ny < 0) return 1; if (ny >= CH) return 0; return OPAQ[P[pi + o[0]]]; };
    for (let y = 0; y < CH; y++) for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
      const pi = x + 1 + (z + 1) * PAD + y * PL, b = P[pi];
      if (!b) continue;
      const bd = BLOCKS[b];
      if (!bd) continue;
      if (bd.rad) src.push(ox + x + 0.5, y + 0.5, oz + z + 0.5, bd.rad);
      const g = G[bd.trans ? 2 : bd.glow ? 1 : 0];
      const waterTop = b === B.WATER && (y + 1 >= CH || P[pi + PL] !== B.WATER);
      for (let f = 0; f < 6; f++) {
        const F = FACES[f], ny = y + F.n[1];
        const nb = ny < 0 ? B.BEDROCK : ny >= CH ? 0 : P[pi + F.d];
        if (OPAQ[nb]) continue;
        if (bd.trans && nb === b) continue;
        const uv = AR.tileUV(bd.t[F.side]), base = g.n;
        for (let v = 0; v < 4; v++) {
          const c = F.c[v];
          g.p.push(x + c[0], y + c[1] - (waterTop && c[1] === 1 ? 0.12 : 0), z + c[2]);
          let a = 3;
          if (!bd.trans) {
            const o = F.ao[v], s1 = occ(pi, y, o[0]), s2 = occ(pi, y, o[1]);
            a = s1 && s2 ? 0 : 3 - s1 - s2 - occ(pi, y, o[2]);
          }
          ao[v] = a;
          const l = LIGHT[f * 4 + a];
          g.c.push(l, l, l);
        }
        g.u.push(uv[0], uv[1], uv[2], uv[1], uv[2], uv[3], uv[0], uv[3]);
        if (ao[0] + ao[2] > ao[1] + ao[3]) g.i.push(base + 1, base + 2, base + 3, base + 1, base + 3, base);
        else g.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
        g.n += 4;
      }
    }
    this.disposeMesh(ch);
    const geo = toGeo([G[0], G[1]]);
    if (geo) {
      const m = new THREE.Mesh(geo, [this.mats.solid, this.mats.glow]);
      m.position.set(ox, 0, oz); m.matrixAutoUpdate = false; m.updateMatrix();
      this.scene.add(m); ch.mesh = m;
    }
    const tgeo = toGeo([G[2]]);
    if (tgeo) {
      const m = new THREE.Mesh(tgeo, this.mats.trans);
      m.position.set(ox, 0, oz); m.matrixAutoUpdate = false; m.updateMatrix(); m.renderOrder = 1;
      this.scene.add(m); ch.tmesh = m;
    }
    ch.src = src;
    ch.dirty = false;
  };

  /** Подгрузка/выгрузка чанков вокруг игрока с ограничением времени на кадр. */
  W.update = function (px, pz, budgetMs) {
    const pcx = Math.floor(px) >> 4, pcz = Math.floor(pz) >> 4, rd = this.rd, t0 = performance.now();
    if (++this.frame % 20 === 0) {
      for (const [k, ch] of this.chunks) {
        const r = Math.max(Math.abs(ch.cx - pcx), Math.abs(ch.cz - pcz));
        if (r > rd + 2) { this.disposeMesh(ch); this.chunks.delete(k); if (this._last === ch) this._last = null; }
        else if (r > rd && (ch.mesh || ch.tmesh)) { this.disposeMesh(ch); ch.dirty = true; }
      }
    }
    for (let i = 0; i < this.order.length; i++) {
      const o = this.order[i];
      if (o[2] > rd + 1) continue;
      if (performance.now() - t0 > budgetMs) break;
      const cx = pcx + o[0], cz = pcz + o[1];
      const ch = this.chunks.get(ckey(cx, cz));
      if (!ch) { this.generate(cx, cz); continue; }
      if (o[2] <= rd && ch.dirty && this.neighborsReady(cx, cz)) this.buildMesh(ch);
    }
  };
  /** Сколько чанков в радиусе прорисовки ещё не построено (для экрана загрузки). */
  W.pending = function (px, pz) {
    const pcx = Math.floor(px) >> 4, pcz = Math.floor(pz) >> 4;
    let n = 0;
    for (const o of this.order) {
      if (o[2] > Math.min(this.rd, 2)) continue;
      const ch = this.chunks.get(ckey(pcx + o[0], pcz + o[1]));
      if (!ch || ch.dirty) n++;
    }
    return n;
  };

  /** Луч по вокселям (DDA). Возвращает первый твёрдый блок (вода пропускается, если water=false). */
  W.raycast = function (ox, oy, oz, dx, dy, dz, maxD, water) {
    let x = Math.floor(ox), y = Math.floor(oy), z = Math.floor(oz);
    const sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
    const tdx = dx ? Math.abs(1 / dx) : Infinity, tdy = dy ? Math.abs(1 / dy) : Infinity, tdz = dz ? Math.abs(1 / dz) : Infinity;
    let tx = dx ? (sx > 0 ? x + 1 - ox : ox - x) * tdx : Infinity;
    let ty = dy ? (sy > 0 ? y + 1 - oy : oy - y) * tdy : Infinity;
    let tz = dz ? (sz > 0 ? z + 1 - oz : oz - z) * tdz : Infinity;
    let nx = 0, ny = 0, nz = 0, t = 0;
    for (let i = 0; i < 64 && t <= maxD; i++) {
      if (y >= 0 && y < CH) {
        const b = this.getBlock(x, y, z);
        if (b && (b !== B.WATER || water)) return { x, y, z, b, nx, ny, nz, t };
      }
      if (tx < ty && tx < tz) { x += sx; t = tx; tx += tdx; nx = -sx; ny = 0; nz = 0; }
      else if (ty < tz) { y += sy; t = ty; ty += tdy; nx = 0; ny = -sy; nz = 0; }
      else { z += sz; t = tz; tz += tdz; nx = 0; ny = 0; nz = -sz; }
    }
    return null;
  };

  /* ---------- сохранение: только изменения, сжатые сериями ---------- */
  W.encodeDiffs = function () {
    const out = {};
    for (const [k, m] of this.diffs) {
      if (!m.size) continue;
      const cx = k >> 16, cz = (k << 16) >> 16;
      const arr = Array.from(m.entries()).sort((a, b) => a[0] - b[0]), parts = [];
      for (let i = 0; i < arr.length;) {
        const s = arr[i][0], id = arr[i][1];
        let n = 1;
        while (i + n < arr.length && arr[i + n][0] === s + n && arr[i + n][1] === id) n++;
        parts.push(s.toString(36) + '.' + id.toString(36) + (n > 1 ? '.' + n.toString(36) : ''));
        i += n;
      }
      out[cx + ',' + cz] = parts.join(',');
    }
    return out;
  };
  W.decodeDiffs = function (obj) {
    if (!obj || typeof obj !== 'object') return;
    for (const key in obj) {
      const c = key.split(',').map(Number);
      if (c.length !== 2 || !Number.isInteger(c[0]) || !Number.isInteger(c[1])) continue;
      const m = new Map();
      String(obj[key]).split(',').forEach((p) => {
        const q = p.split('.'), s = parseInt(q[0], 36), id = parseInt(q[1], 36), n = q[2] ? parseInt(q[2], 36) : 1;
        if (!(s >= 0) || !(n >= 1) || !(id >= 0) || !BLOCKS[id]) return;
        for (let j = 0; j < n && s + j < CA; j++) m.set(s + j, id);
      });
      if (m.size) this.diffs.set(ckey(c[0], c[1]), m);
    }
  };

  /** Поиск суши для точки появления. */
  AR.findSpawn = function (seed) {
    for (let r = 0; r < 400; r += 4) {
      for (let a = 0; a < 16; a++) {
        const x = Math.round(Math.cos(a / 16 * Math.PI * 2) * r), z = Math.round(Math.sin(a / 16 * Math.PI * 2) * r);
        const h = heightAt(x, z, seed);
        if (h > SEA + 2 && hash3(x, 7, z, seed + 99) > 0.012) return { x: x + 0.5, y: h + 1, z: z + 0.5 };
        if (r === 0) break;
      }
    }
    return { x: 0.5, y: heightAt(0, 0, seed) + 2, z: 0.5 };
  };
})();
