/* Атомный рубеж — процедурные текстуры 16×16 (атлас 256×256), иконки предметов
   и материалы блоков со сглаженным освещением (небо + свет от блоков) и анимированной водой. */
(function () {
  'use strict';
  const AR = window.AR, THREE = window.THREE;
  const B = AR.B, I = AR.I, BLOCKS = AR.BLOCKS, ITEMS = AR.ITEMS;

  const TILES = ['grass_top', 'grass_side', 'dirt', 'stone', 'sand', 'water', 'log_top', 'log_side', 'leaves', 'coal_ore',
    'iron_ore', 'lead_ore', 'uran_ore', 'thor_ore', 'copper_ore', 'planks', 'cobble', 'glass', 'furnace_top', 'furnace_front',
    'centri_top', 'centri_side', 'centri_bottom', 'reactor_top', 'reactor_side', 'bigreactor_top', 'bigreactor_side', 'leadblk',
    'concrete', 'fallout', 'scorch', 'bedrock', 'snow', 'snow_side', 'deadgrass_top', 'deadgrass_side', 'sandstone',
    'sandstone_top', 'lava', 'lamp', 'cable', 'gen_top', 'gen_side', 'turbine_top', 'turbine_side', 'battery_top',
    'battery_side', 'efurnace_top', 'efurnace_side', 'crusher_top', 'crusher_side', 'assembler_top', 'assembler_side',
    'barrel_top', 'barrel_side', 'sludge', 'cactus_top', 'cactus_side', 'ice', 'deadlog_top', 'deadlog_side', 'tnt_top',
    'tnt_side', 'bigtnt_top', 'bigtnt_side', 'dirty_top', 'dirty_side', 'mini_top', 'mini_side', 'nuke_top', 'nuke_side',
    'thermo_top', 'thermo_side'];
  const T = {};
  TILES.forEach((n, i) => { T[n] = i; });
  BLOCKS.forEach((bd) => {
    if (!bd) return;
    const t = bd.tiles;
    bd.t = [T[t[0]], T[t[1] || t[0]], T[t[2] || t[0]]];
    if (bd.t.some((v) => v == null)) throw new Error('Нет текстуры для блока ' + bd.name);
  });
  AR.tileUV = function (ti) {
    const e = 0.0005, c = ti % 16, r = Math.floor(ti / 16);
    return [c / 16 + e, 1 - (r + 1) / 16 + e, (c + 1) / 16 - e, 1 - r / 16 - e];
  };

  /* ---------- шум для текстур ---------- */
  function rng(seed) {
    return function () {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function smoothNoise(R, cells) {
    const g = new Float32Array(cells * cells), out = new Float32Array(256);
    for (let i = 0; i < g.length; i++) g[i] = R();
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const fx = (x / 16) * cells, fy = (y / 16) * cells, x0 = Math.floor(fx), y0 = Math.floor(fy);
      let tx = fx - x0, ty = fy - y0;
      tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
      const x1 = (x0 + 1) % cells, y1 = (y0 + 1) % cells;
      const a = g[y0 * cells + x0], b = g[y0 * cells + x1], c = g[y1 * cells + x0], d = g[y1 * cells + x1];
      out[y * 16 + x] = (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
    }
    return out;
  }
  function fbm(R) {
    const a = smoothNoise(R, 4), b = smoothNoise(R, 8), c = smoothNoise(R, 16), o = new Float32Array(256);
    for (let i = 0; i < 256; i++) o[i] = a[i] * 0.5 + b[i] * 0.3 + c[i] * 0.2;
    return o;
  }
  const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const vary = (c, v, R) => mul(c, 1 + (R() - 0.5) * 2 * v);

  /* ---------- художник плиток ---------- */
  function natural(s, R, c, amp, v) {
    const n = fbm(R);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) s(x, y, vary(mul(c, 1 + (n[y * 16 + x] - 0.5) * amp), v, R));
  }
  function specks(s, R, c, n, v) { for (let i = 0; i < n; i++) s((R() * 16) | 0, (R() * 16) | 0, vary(c, v || 0.1, R)); }
  function blobs(s, R, c, hi, n) {
    for (let i = 0; i < n; i++) {
      const cx = 2 + R() * 12, cy = 2 + R() * 12, r = 1 + R() * 1.2;
      for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) {
        const d = x * x + y * y;
        if (d <= r * r * (0.7 + R() * 0.5)) s(Math.round(cx + x), Math.round(cy + y), vary(d < r * 0.6 && hi ? hi : c, 0.12, R));
      }
      s(Math.round(cx) + 1, Math.round(cy) + 1, mul(c, 0.55));
    }
  }
  function frame(s, light, dark) {
    for (let i = 0; i < 16; i++) { s(i, 0, light); s(0, i, light); s(i, 15, dark); s(15, i, dark); }
  }
  function panel(s, R, c) {
    const n = smoothNoise(R, 8);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) s(x, y, vary(mul(c, 0.94 + n[y * 16 + x] * 0.12), 0.03, R));
    frame(s, mul(c, 1.3), mul(c, 0.55));
    [[2, 2], [13, 2], [2, 13], [13, 13]].forEach((p) => { s(p[0], p[1], mul(c, 1.45)); s(p[0] + 1, p[1] + 1, mul(c, 0.6)); });
  }
  function circle(s, cx, cy, r0, r1, c) {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const d = Math.hypot(x - cx, y - cy); if (d >= r0 && d < r1) s(x, y, c); }
  }
  function rect(s, x0, y0, w, h, c, R, v) { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) s(x, y, R ? vary(c, v || 0.1, R) : c); }
  function hazard(s, y0, y1) { for (let y = y0; y <= y1; y++) for (let x = 0; x < 16; x++) s(x, y, ((x + y) >> 1) % 2 ? [236, 190, 30] : [28, 28, 28]); }
  function trefoil(s, cx, cy, r, fg, bg) {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy, d = Math.hypot(dx, dy);
      if (d > r) continue;
      let a = Math.atan2(dy, dx) * 180 / Math.PI + 90;
      a = ((a % 120) + 120) % 120;
      s(x, y, d < r * 0.22 || (d > r * 0.35 && a < 60) ? fg : bg);
    }
  }
  const STONE = [128, 128, 130], DIRT = [134, 96, 67], GRASS = [92, 158, 54];
  const P = {
    dirt(s, R) { natural(s, R, DIRT, 0.35, 0.07); specks(s, R, [94, 66, 44], 14); specks(s, R, [168, 128, 92], 6); },
    grass_top(s, R) { natural(s, R, GRASS, 0.4, 0.1); specks(s, R, [126, 194, 74], 20); specks(s, R, [66, 124, 38], 14); },
    grass_side(s, R) {
      P.dirt(s, R);
      for (let x = 0; x < 16; x++) { const g = 3 + ((R() * 2.4) | 0); for (let y = 0; y < g; y++) s(x, y, vary(y === g - 1 ? mul(GRASS, 0.8) : GRASS, 0.12, R)); }
    },
    stone(s, R) {
      const n = fbm(R);
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const v = n[y * 16 + x];
        s(x, y, vary(mul(STONE, Math.abs(v - 0.5) < 0.025 ? 0.72 : 0.86 + v * 0.28), 0.04, R));
      }
    },
    sand(s, R) {
      const n = smoothNoise(R, 4);
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) s(x, y, vary(mul([224, 210, 156], 0.93 + 0.1 * Math.sin((y + n[y * 16 + x] * 6) * 1.3)), 0.04, R));
      specks(s, R, [196, 180, 126], 10);
    },
    water(s, R) {
      const n = fbm(R);
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) s(x, y, vary(mix([38, 86, 196], [84, 140, 232], n[y * 16 + x]), 0.03, R), 0.72);
      for (let i = 0; i < 6; i++) { const y = (R() * 16) | 0, x0 = (R() * 12) | 0; for (let j = 0; j < 4; j++) s(x0 + j, y, [150, 195, 250], 0.8); }
    },
    log_top(s, R) {
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
        s(x, y, vary(d > 6.5 ? [96, 72, 44] : ((d | 0) % 2 ? [176, 140, 88] : [150, 116, 70]), 0.05, R));
      }
    },
    log_side(s, R) {
      const n = smoothNoise(R, 4);
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const k = (x + Math.floor(n[y * 16 + x] * 3)) % 4 === 0;
        s(x, y, vary(k ? [78, 58, 34] : [110, 82, 50], 0.08, R));
      }
    },
    leaves(s, R) {
      const n = fbm(R);
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const v = n[y * 16 + x]; s(x, y, vary(v < 0.38 ? [30, 76, 24] : mix([48, 112, 36], [88, 156, 60], v), 0.12, R)); }
    },
    coal_ore(s, R) { P.stone(s, R); blobs(s, R, [30, 30, 32], [60, 60, 64], 5); },
    iron_ore(s, R) { P.stone(s, R); blobs(s, R, [206, 160, 128], [236, 200, 170], 5); },
    lead_ore(s, R) { P.stone(s, R); blobs(s, R, [76, 84, 132], [160, 170, 210], 5); },
    uran_ore(s, R) { P.stone(s, R); blobs(s, R, [70, 230, 60], [200, 255, 170], 5); },
    thor_ore(s, R) { P.stone(s, R); blobs(s, R, [196, 108, 64], [236, 160, 110], 5); },
    copper_ore(s, R) { P.stone(s, R); blobs(s, R, [214, 120, 52], [90, 190, 150], 5); },
    planks(s, R) {
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const bd = y >> 2;
        let c = bd % 2 ? [164, 128, 78] : [182, 144, 90];
        if (y % 4 === 3 || x === (bd * 5 + 3) % 16) c = [116, 88, 52];
        else if ((x * 3 + y * 7 + bd) % 13 === 0) c = mul(c, 0.88);
        s(x, y, vary(c, 0.04, R));
      }
    },
    cobble(s, R) {
      const pts = [];
      for (let i = 0; i < 9; i++) pts.push([R() * 16, R() * 16, 96 + R() * 60]);
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        let d1 = 99, d2 = 99, sh = 0;
        for (const p of pts) for (let oy = -16; oy <= 16; oy += 16) for (let ox = -16; ox <= 16; ox += 16) {
          const d = Math.hypot(x - p[0] - ox, y - p[1] - oy);
          if (d < d1) { d2 = d1; d1 = d; sh = p[2]; } else if (d < d2) d2 = d;
        }
        s(x, y, d2 - d1 < 1.1 ? vary([70, 70, 72], 0.06, R) : vary([sh, sh, sh + 2], 0.05, R));
      }
    },
    glass(s, R) {
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        if (x === 0 || y === 0 || x === 15 || y === 15) s(x, y, [215, 236, 255], 0.95);
        else if ((x - y === 4 || x - y === 5) && x > 3 && x < 13) s(x, y, [255, 255, 255], 0.55);
        else s(x, y, [205, 230, 255], 0.1);
      }
      R();
    },
    furnace_top(s, R) { P.stone(s, R); frame(s, [150, 150, 150], [70, 70, 70]); },
    furnace_front(s, R) {
      P.cobble(s, R);
      rect(s, 4, 7, 8, 7, [26, 20, 16]);
      for (let y = 10; y < 14; y++) for (let x = 4; x < 12; x++) s(x, y, vary([255, 140 + (14 - y) * 15, 40], 0.15, R));
      rect(s, 3, 6, 10, 1, [60, 60, 60]);
    },
    centri_top(s, R) { panel(s, R, [168, 172, 182]); circle(s, 7.5, 7.5, 4.4, 6.2, [74, 80, 92]); circle(s, 7.5, 7.5, 0, 2, [70, 210, 100]); },
    centri_side(s, R) {
      panel(s, R, [176, 181, 190]);
      for (let y = 1; y < 15; y++) { s(4, y, [120, 124, 132]); s(11, y, [120, 124, 132]); }
      for (let y = 3; y < 13; y++) for (let x = 6; x < 10; x++) s(x, y, vary(y < 6 ? [150, 240, 170] : [70, 196, 110], 0.15, R));
    },
    centri_bottom(s, R) { panel(s, R, [118, 122, 130]); },
    reactor_top(s, R) {
      panel(s, R, [72, 80, 92]);
      for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) rect(s, 3 + i * 4, 3 + j * 4, 2, 2, i === 1 && j === 1 ? [90, 170, 255] : [26, 30, 38]);
    },
    reactor_side(s, R) {
      panel(s, R, [76, 84, 96]);
      hazard(s, 1, 2); hazard(s, 13, 14);
      rect(s, 5, 5, 6, 6, [40, 44, 52]);
      rect(s, 6, 6, 4, 4, [70, 150, 255], R, 0.25);
    },
    bigreactor_top(s, R) {
      P.concrete(s, R);
      for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) { rect(s, 2 + i * 5, 2 + j * 5, 3, 3, [30, 34, 42]); s(3 + i * 5, 3 + j * 5, [110, 190, 255]); }
    },
    bigreactor_side(s, R) {
      P.concrete(s, R);
      hazard(s, 0, 1);
      for (let j = 0; j < 2; j++) for (let i = 0; i < 3; i++) rect(s, 2 + i * 4, 5 + j * 5, 3, 3, [60, 140, 250], R, 0.2);
      trefoil(s, 13, 13, 2.6, [20, 20, 20], [236, 196, 34]);
    },
    leadblk(s, R) { natural(s, R, [88, 92, 112], 0.15, 0.03); frame(s, [126, 130, 152], [56, 58, 74]); },
    concrete(s, R) { natural(s, R, [160, 160, 154], 0.12, 0.03); specks(s, R, [120, 120, 116], 10); for (let x = 0; x < 16; x++) s(x, 15, [130, 130, 126]); },
    fallout(s, R) { natural(s, R, [92, 104, 84], 0.4, 0.1); specks(s, R, [150, 255, 110], 16, 0.2); },
    scorch(s, R) { natural(s, R, [58, 46, 36], 0.5, 0.1); specks(s, R, [20, 18, 16], 24); specks(s, R, [120, 60, 30], 4); },
    bedrock(s, R) { natural(s, R, [70, 70, 72], 0.9, 0.2); },
    snow(s, R) { natural(s, R, [236, 242, 250], 0.08, 0.02); specks(s, R, [200, 214, 236], 12); },
    snow_side(s, R) {
      P.dirt(s, R);
      for (let x = 0; x < 16; x++) { const g = 3 + ((R() * 3) | 0); for (let y = 0; y < g; y++) s(x, y, vary([236, 242, 250], 0.03, R)); }
    },
    deadgrass_top(s, R) { natural(s, R, [126, 112, 66], 0.4, 0.1); specks(s, R, [90, 76, 44], 18); },
    deadgrass_side(s, R) {
      P.dirt(s, R);
      for (let x = 0; x < 16; x++) { const g = 2 + ((R() * 3) | 0); for (let y = 0; y < g; y++) s(x, y, vary([126, 112, 66], 0.1, R)); }
    },
    sandstone(s, R) {
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) s(x, y, vary(y % 5 === 4 ? [188, 166, 112] : [214, 194, 138], 0.04, R));
    },
    sandstone_top(s, R) { natural(s, R, [218, 200, 146], 0.1, 0.03); frame(s, [228, 212, 160], [180, 160, 108]); },
    lava(s, R) {
      const n = fbm(R);
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const v = n[y * 16 + x];
        s(x, y, v > 0.6 ? [255, 230, 90] : v > 0.45 ? [250, 140, 30] : [190, 60, 20]);
      }
    },
    lamp(s, R) {
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const d = Math.hypot(x - 7.5, y - 7.5); s(x, y, vary(mix([255, 250, 220], [250, 200, 110], d / 10), 0.03, R)); }
      frame(s, [120, 110, 90], [80, 72, 60]);
      for (let i = 1; i < 15; i++) { s(i, 7, [200, 170, 110]); s(7, i, [200, 170, 110]); }
    },
    cable(s, R) {
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) s(x, y, vary([40, 40, 44], 0.08, R));
      for (let y = 0; y < 16; y++) for (let x = 6; x < 10; x++) s(x, y, vary(x === 6 ? [240, 170, 110] : [206, 112, 52], 0.06, R));
    },
    gen_top(s, R) { panel(s, R, [92, 104, 120]); circle(s, 7.5, 7.5, 0, 3.4, [30, 30, 34]); circle(s, 7.5, 7.5, 3.4, 4.4, [150, 156, 166]); },
    gen_side(s, R) {
      panel(s, R, [92, 104, 120]);
      for (let y = 4; y < 10; y += 2) rect(s, 3, y, 10, 1, [40, 44, 52]);
      rect(s, 6, 11, 4, 2, [255, 150, 50], R, 0.2);
    },
    turbine_top(s, R) { panel(s, R, [150, 156, 166]); circle(s, 7.5, 7.5, 2.5, 4.5, [80, 86, 96]); circle(s, 7.5, 7.5, 0, 1.5, [200, 206, 216]); },
    turbine_side(s, R) {
      panel(s, R, [150, 156, 166]);
      circle(s, 7.5, 7.5, 0, 5.6, [64, 70, 80]);
      for (let a = 0; a < 6; a++) for (let r = 1; r < 5.4; r += 0.5) {
        const an = a * Math.PI / 3 + r * 0.25;
        s(Math.round(7.5 + Math.cos(an) * r - 0.5), Math.round(7.5 + Math.sin(an) * r - 0.5), [190, 196, 206]);
      }
      circle(s, 7.5, 7.5, 0, 1.2, [230, 190, 60]);
    },
    battery_top(s, R) { panel(s, R, [56, 60, 70]); rect(s, 3, 6, 3, 3, [200, 50, 40]); rect(s, 10, 6, 3, 3, [30, 30, 30]); },
    battery_side(s, R) {
      panel(s, R, [56, 60, 70]);
      for (let i = 0; i < 4; i++) rect(s, 3 + i * 3, 4, 2, 8, i < 3 ? [90, 230, 90] : [40, 70, 40], R, 0.1);
      rect(s, 3, 13, 10, 1, [236, 190, 30]);
    },
    efurnace_top(s, R) { panel(s, R, [196, 200, 206]); for (let i = 3; i < 13; i += 3) rect(s, 3, i, 10, 1, [140, 144, 150]); },
    efurnace_side(s, R) {
      panel(s, R, [196, 200, 206]);
      rect(s, 4, 6, 8, 7, [40, 30, 26]);
      for (let y = 8; y < 13; y++) for (let x = 5; x < 11; x++) s(x, y, vary([255, 120 + (12 - y) * 20, 40], 0.15, R));
      rect(s, 4, 3, 3, 1, [90, 220, 90]);
    },
    crusher_top(s, R) {
      panel(s, R, [214, 170, 40]);
      rect(s, 3, 3, 10, 10, [30, 30, 30]);
      for (let x = 3; x < 13; x++) { s(x, 3 + (x % 2), [140, 140, 140]); s(x, 12 - (x % 2), [140, 140, 140]); }
    },
    crusher_side(s, R) {
      panel(s, R, [214, 170, 40]);
      hazard(s, 12, 13);
      rect(s, 4, 3, 8, 7, [60, 60, 60]);
      for (let x = 4; x < 12; x++) s(x, 5 + (x % 3), [170, 170, 170]);
    },
    assembler_top(s, R) { panel(s, R, [60, 140, 140]); rect(s, 4, 4, 8, 8, [36, 90, 90]); rect(s, 7, 2, 2, 12, [190, 200, 200]); },
    assembler_side(s, R) {
      panel(s, R, [60, 140, 140]);
      rect(s, 3, 3, 10, 6, [16, 26, 22]);
      for (let y = 4; y < 8; y += 2) for (let x = 4; x < 12; x++) if (R() < 0.7) s(x, y, [100, 255, 140]);
      rect(s, 4, 11, 3, 2, [230, 190, 60]); rect(s, 9, 11, 3, 2, [200, 60, 50]);
    },
    barrel_top(s, R) { natural(s, R, [222, 186, 40], 0.1, 0.03); circle(s, 7.5, 7.5, 5.5, 6.6, [120, 100, 20]); circle(s, 10.5, 10.5, 0, 1.3, [60, 60, 60]); },
    barrel_side(s, R) {
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) s(x, y, vary(mul([222, 186, 40], 0.8 + 0.25 * Math.sin((x / 15) * Math.PI)), 0.03, R));
      for (let x = 0; x < 16; x++) { s(x, 2, [120, 100, 20]); s(x, 13, [120, 100, 20]); }
      trefoil(s, 8, 8, 4, [24, 24, 24], [230, 196, 50]);
    },
    sludge(s, R) {
      const n = fbm(R);
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) s(x, y, mix([60, 180, 40], [170, 255, 90], n[y * 16 + x]));
      for (let i = 0; i < 4; i++) circle(s, 2 + R() * 12, 2 + R() * 12, 0.6, 1.4, [210, 255, 170]);
    },
    cactus_top(s, R) { natural(s, R, [70, 140, 60], 0.2, 0.05); circle(s, 7.5, 7.5, 5, 6, [50, 104, 44]); },
    cactus_side(s, R) {
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) s(x, y, vary(x % 4 === 1 ? [46, 100, 40] : [76, 148, 62], 0.06, R));
      for (let i = 0; i < 8; i++) s(((R() * 4) | 0) * 4 + 2, (R() * 16) | 0, [230, 230, 190]);
    },
    ice(s, R) {
      natural(s, R, [170, 206, 246], 0.15, 0.03);
      for (let i = 0; i < 3; i++) { let x = R() * 16, y = R() * 16; const dx = R() - 0.5, dy = R() - 0.5; for (let k = 0; k < 8; k++) { s(x | 0, y | 0, [230, 244, 255]); x += dx * 2; y += dy * 2; } }
    },
    deadlog_top(s, R) {
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)); s(x, y, vary(d > 6.5 ? [80, 74, 66] : (d | 0) % 2 ? [150, 140, 124] : [124, 116, 100], 0.05, R)); }
    },
    deadlog_side(s, R) { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) s(x, y, vary(x % 5 === 0 ? [70, 64, 56] : [106, 98, 86], 0.08, R)); },
    tnt_top(s, R) { natural(s, R, [190, 48, 36], 0.1, 0.03); rect(s, 6, 6, 4, 4, [60, 60, 60]); s(7, 7, [250, 220, 120]); },
    tnt_side(s, R) {
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        let c = x % 4 === 0 ? [150, 34, 26] : [192, 50, 38];
        if (y >= 6 && y <= 9) c = (y === 7 || y === 8) && x > 2 && x < 13 && x % 3 !== 2 ? [30, 30, 30] : [236, 234, 222];
        s(x, y, vary(c, 0.04, R));
      }
    },
    bigtnt_top(s, R) { panel(s, R, [140, 34, 28]); circle(s, 7.5, 7.5, 0, 3, [70, 70, 74]); s(7, 7, [255, 200, 80]); },
    bigtnt_side(s, R) {
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) s(x, y, vary(x % 4 === 0 ? [120, 26, 22] : [160, 38, 30], 0.04, R));
      rect(s, 0, 2, 16, 2, [150, 156, 166]); rect(s, 0, 12, 16, 2, [150, 156, 166]);
      rect(s, 5, 6, 6, 4, [236, 196, 34]); rect(s, 7, 7, 2, 2, [30, 30, 30]);
    },
    dirty_top(s, R) { panel(s, R, [140, 160, 50]); trefoil(s, 8, 8, 5, [30, 30, 30], [200, 220, 60]); },
    dirty_side(s, R) {
      panel(s, R, [120, 136, 46]);
      for (let i = 0; i < 6; i++) circle(s, 2 + R() * 12, 2 + R() * 12, 0, 1.3, [160, 255, 80]);
      hazard(s, 13, 14);
    },
    mini_top(s, R) { panel(s, R, [110, 118, 100]); circle(s, 7.5, 7.5, 0, 3.5, [236, 196, 34]); circle(s, 7.5, 7.5, 0, 1.2, [24, 24, 24]); },
    mini_side(s, R) {
      panel(s, R, [110, 118, 100]);
      rect(s, 1, 6, 14, 4, [236, 196, 34]);
      for (let x = 2; x < 14; x += 3) rect(s, x, 7, 1, 2, [24, 24, 24]);
    },
    nuke_top(s, R) { panel(s, R, [86, 96, 58]); trefoil(s, 8, 8, 5.5, [20, 20, 20], [240, 200, 30]); },
    nuke_side(s, R) {
      panel(s, R, [86, 96, 58]);
      rect(s, 1, 6, 14, 4, [236, 196, 34]);
      for (let x = 2; x < 15; x += 4) rect(s, x, 7, 1, 2, [20, 20, 20]);
    },
    thermo_top(s, R) { panel(s, R, [40, 48, 74]); trefoil(s, 8, 8, 5.5, [255, 120, 40], [30, 36, 56]); },
    thermo_side(s, R) {
      panel(s, R, [40, 48, 74]);
      rect(s, 1, 5, 14, 2, [255, 120, 40]); rect(s, 1, 9, 14, 2, [255, 120, 40]);
      for (let x = 3; x < 13; x += 2) s(x, 7, [240, 240, 240]);
    },
  };

  function makeAtlas() {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 256;
    const ctx = cv.getContext('2d');
    TILES.forEach((name, i) => {
      const img = ctx.createImageData(16, 16), R = rng(1000 + i * 7919);
      const set = (x, y, c, a) => {
        if (x < 0 || y < 0 || x > 15 || y > 15) return;
        const o = (y * 16 + x) * 4;
        for (let k = 0; k < 3; k++) img.data[o + k] = c[k] < 0 ? 0 : c[k] > 255 ? 255 : c[k] | 0;
        img.data[o + 3] = a == null ? 255 : Math.round(a * 255);
      };
      if (!P[name]) throw new Error('Нет рисунка плитки ' + name);
      P[name](set, R);
      ctx.putImageData(img, (i % 16) * 16, Math.floor(i / 16) * 16);
    });
    return cv;
  }

  /* ---------- иконки ---------- */
  function iconCanvas() { const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'); x.imageSmoothingEnabled = false; return [c, x]; }
  function blockIcon(atlas, bd) {
    const [c, x] = iconCanvas();
    const face = (ti, a, b, cc, d, e, f, shade) => {
      x.setTransform(a, b, cc, d, e, f);
      x.drawImage(atlas, (ti % 16) * 16, Math.floor(ti / 16) * 16, 16, 16, 0, 0, 16, 16);
      if (shade) { x.fillStyle = 'rgba(0,0,0,' + shade + ')'; x.fillRect(0, 0, 16, 16); }
    };
    if (bd.shape === 'cable') {
      x.setTransform(1, 0, 0, 1, 0, 0);
      x.translate(16, 16); x.rotate(-Math.PI / 4);
      x.drawImage(atlas, (bd.t[1] % 16) * 16 + 4, Math.floor(bd.t[1] / 16) * 16, 8, 16, -4, -14, 8, 28);
    } else {
      face(bd.t[1], 1, 0.5, 0, 1, 0, 8, 0.22);
      face(bd.t[1], 1, -0.5, 0, 1, 16, 16, 0.42);
      face(bd.t[0], 1, 0.5, -1, 0.5, 16, 0, 0);
    }
    x.setTransform(1, 0, 0, 1, 0, 0);
    return c;
  }
  function pix(x, col, rects) { x.fillStyle = col; rects.forEach((r) => x.fillRect(r[0] * 2, r[1] * 2, (r[2] || 1) * 2, (r[3] || 1) * 2)); }
  function ingot(x, c, hi, lo) { pix(x, lo, [[2, 6, 12, 6]]); pix(x, c, [[3, 7, 10, 4]]); pix(x, hi, [[4, 7, 8, 1], [3, 8, 1, 2]]); }
  function dust(x, c, hi, lo) { pix(x, lo, [[3, 10, 10, 3], [5, 8, 6, 2]]); pix(x, c, [[4, 10, 8, 2], [6, 8, 4, 2], [7, 7, 2, 1]]); pix(x, hi, [[6, 9, 1, 1], [9, 10, 1, 1], [5, 11, 1, 1]]); }
  function rodIcon(x, c, hi) {
    pix(x, '#3a3f48', [[6, 1, 4, 14]]); pix(x, '#9aa3ad', [[7, 1, 2, 14]]); pix(x, c, [[7, 3, 2, 10]]);
    pix(x, hi, [[7, 4, 1, 2], [7, 8, 1, 2]]); pix(x, '#20242a', [[6, 1, 4, 1], [6, 14, 4, 1]]);
  }
  function stick(x) { for (let i = 0; i < 10; i++) pix(x, i % 3 ? '#8a6436' : '#6d4c28', [[3 + i, 12 - i]]); }
  function pickIcon(x, head, hi) { stick(x); pix(x, head, [[4, 2, 8, 2], [3, 3, 2, 3], [11, 3, 2, 3], [2, 5, 1, 2], [13, 5, 1, 2]]); pix(x, hi, [[5, 2, 6, 1]]); }
  function suitIcon(x, c, dark, visor) {
    pix(x, c, [[4, 3, 8, 11], [2, 4, 2, 7], [12, 4, 2, 7], [5, 0, 6, 4]]);
    pix(x, dark, [[4, 9, 8, 1], [7, 10, 2, 4], [2, 10, 2, 1], [12, 10, 2, 1]]);
    pix(x, visor, [[6, 1, 4, 2]]);
  }
  function bottle(x, body, cap, mark) { pix(x, cap, [[5, 2, 6, 2]]); pix(x, body, [[4, 4, 8, 10]]); pix(x, '#ffffff', [[5, 7, 6, 4]]); pix(x, mark, [[7, 7, 2, 4], [5, 8, 6, 2]]); }
  const ICON = {
    [I.COAL](x) { pix(x, '#1c1c1c', [[4, 5, 8, 7], [3, 7, 10, 3], [6, 4, 4, 9]]); pix(x, '#4a4a4a', [[5, 6, 2, 1], [9, 8, 2, 1], [6, 10, 1, 1]]); },
    [I.IRON_ING](x) { ingot(x, '#c9ccd2', '#f2f4f7', '#6f737a'); },
    [I.LEAD_ING](x) { ingot(x, '#5c6385', '#8d95bb', '#323650'); },
    [I.COPPER_ING](x) { ingot(x, '#d27a3c', '#f6b07a', '#7a4018'); },
    [I.STEEL](x) { ingot(x, '#8d939c', '#d8dde4', '#4a4f56'); },
    [I.U_NAT](x) { ingot(x, '#3f6b33', '#6ea05c', '#22381c'); },
    [I.U_ENR](x) { ingot(x, '#52e04a', '#c8ffb8', '#1f6e1a'); },
    [I.PU](x) { ingot(x, '#6a5c78', '#b9a8d0', '#2d2536'); pix(x, '#ff8a4a', [[7, 9, 2, 1]]); },
    [I.TH](x) { ingot(x, '#b8a690', '#e6dccc', '#6a5c4a'); },
    [I.IRON_DUST](x) { dust(x, '#c9b8a8', '#f0e6dc', '#7a6a5a'); },
    [I.LEAD_DUST](x) { dust(x, '#5c6385', '#9aa2c8', '#323650'); },
    [I.COPPER_DUST](x) { dust(x, '#d27a3c', '#f6b07a', '#7a4018'); },
    [I.U_DUST](x) { dust(x, '#5ec64e', '#c8ffb8', '#2a6a20'); },
    [I.TH_DUST](x) { dust(x, '#c48a60', '#eac0a0', '#6a4a30'); },
    [I.WASTE](x) { pix(x, '#3c3c20', [[4, 3, 8, 12]]); pix(x, '#d8c030', [[5, 4, 6, 10]]); pix(x, '#222', [[7, 6, 2, 2], [5, 9, 2, 2], [9, 9, 2, 2]]); pix(x, '#7dff5a', [[5, 13, 2, 1]]); },
    [I.GEL](x) { pix(x, '#2e8a22', [[4, 6, 8, 7], [5, 5, 6, 9], [3, 8, 10, 3]]); pix(x, '#9dff6e', [[5, 6, 3, 2], [9, 9, 1, 1]]); },
    [I.CIRCUIT](x) { pix(x, '#1d5c2c', [[2, 3, 12, 10]]); pix(x, '#2a2a2a', [[5, 5, 6, 6]]); pix(x, '#e0b040', [[2, 4, 1, 1], [2, 7, 1, 1], [2, 10, 1, 1], [13, 4, 1, 1], [13, 7, 1, 1], [13, 10, 1, 1], [4, 12, 8, 1]]); },
    [I.COIL](x) { pix(x, '#6f737a', [[3, 3, 10, 2], [3, 11, 10, 2], [7, 5, 2, 6]]); for (let i = 0; i < 6; i++) pix(x, i % 2 ? '#a85a24' : '#e08a44', [[4, 5 + i, 8, 1]]); },
    [I.STICK](x) { stick(x); },
    [I.ROD_U](x) { rodIcon(x, '#4be043', '#c8ffb8'); },
    [I.ROD_TH](x) { rodIcon(x, '#c98a5a', '#f0caa8'); },
    [I.ROD_PU](x) { rodIcon(x, '#8a6fb0', '#e0c8ff'); },
    [I.ROD_MOX](x) { rodIcon(x, '#d8b830', '#fff0a0'); },
    [I.ROD_DEP](x) { rodIcon(x, '#4a4636', '#7a6f4a'); },
    [I.PICK_S](x) { pickIcon(x, '#7d7d7d', '#b0b0b0'); },
    [I.PICK_I](x) { pickIcon(x, '#c9ccd2', '#ffffff'); },
    [I.PICK_ST](x) { pickIcon(x, '#5d6570', '#a8b4c4'); },
    [I.CROWBAR](x) { for (let i = 0; i < 11; i++) pix(x, '#b02a20', [[3 + i, 13 - i]]); pix(x, '#b02a20', [[13, 2, 1, 3], [12, 1, 1, 1]]); },
    [I.CLEAVER](x) { stick(x); pix(x, '#aeb8c4', [[7, 1, 7, 7], [8, 8, 4, 1]]); pix(x, '#e8eef6', [[7, 1, 7, 1], [13, 2, 1, 5]]); },
    [I.GEIGER](x) {
      pix(x, '#2b2b2b', [[2, 5, 12, 10]]); pix(x, '#e2b52a', [[3, 6, 10, 8]]); pix(x, '#0f2a14', [[5, 7, 6, 3]]);
      pix(x, '#58ff6a', [[6, 8, 3, 1]]); pix(x, '#9aa3ad', [[3, 2, 10, 2]]); pix(x, '#444', [[4, 11, 2, 2], [10, 11, 2, 2]]);
    },
    [I.DOSIMETER](x) { pix(x, '#20242a', [[5, 1, 6, 14]]); pix(x, '#9aa3ad', [[6, 2, 4, 12]]); pix(x, '#0f2a14', [[6, 4, 4, 4]]); pix(x, '#ffcc33', [[7, 5, 2, 2]]); pix(x, '#d9262a', [[7, 10, 2, 2]]); },
    [I.ANTIRAD](x) { bottle(x, '#e36d1e', '#f2f2f2', '#d9262a'); },
    [I.RADX](x) { bottle(x, '#3a7ad8', '#f2f2f2', '#2bb24c'); },
    [I.MEDKIT](x) { pix(x, '#f2f2f2', [[2, 4, 12, 10]]); pix(x, '#999', [[6, 2, 4, 2]]); pix(x, '#d9262a', [[7, 6, 2, 6], [5, 8, 6, 2]]); },
    [I.SUIT_R](x) { suitIcon(x, '#7a6a4a', '#4a3e28', '#30363c'); pix(x, '#20242a', [[6, 3, 4, 2]]); },
    [I.SUIT_H](x) { suitIcon(x, '#e8c43a', '#9a7d1c', '#2b3b4a'); },
    [I.SUIT_L](x) { suitIcon(x, '#5c6385', '#323650', '#9fe0ff'); },
    [I.SUIT_EXO](x) { suitIcon(x, '#3c4450', '#1e2228', '#5affb0'); pix(x, '#e0b040', [[4, 5, 1, 4], [11, 5, 1, 4]]); },
    [I.BUCKET](x) { pix(x, '#6f737a', [[3, 5, 10, 9], [2, 4, 12, 1]]); pix(x, '#c9ccd2', [[4, 6, 8, 7]]); pix(x, '#2a2a2a', [[4, 6, 8, 1]]); },
    [I.BUCKET_W](x) { pix(x, '#6f737a', [[3, 5, 10, 9], [2, 4, 12, 1]]); pix(x, '#c9ccd2', [[4, 7, 8, 6]]); pix(x, '#3a74e0', [[4, 5, 8, 2]]); },
  };

  /* ---------- материалы блоков ---------- */
  const LU = (AR.LU = {
    uSky: { value: new THREE.Color(1, 1, 1) },
    uBlock: { value: new THREE.Color(1.0, 0.8, 0.55) },
    uTime: { value: 0 },
  });
  function blockMaterial(kind) {
    const trans = kind === 'trans', glow = kind === 'glow';
    const m = new THREE.MeshBasicMaterial({ vertexColors: true });
    if (trans) { m.transparent = true; m.depthWrite = false; m.side = THREE.DoubleSide; }
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uSky = LU.uSky; sh.uniforms.uBlock = LU.uBlock; sh.uniforms.uTime = LU.uTime;
      let vs = 'uniform float uTime;\nvarying vec3 vWPos;\n' + (trans ? 'attribute float wave;\nvarying float vWave;\n' : '') + sh.vertexShader;
      vs = vs.replace('#include <begin_vertex>', '#include <begin_vertex>\nvec4 wp0 = modelMatrix * vec4(transformed, 1.0);\n' +
        (trans ? 'transformed.y += wave * (sin(wp0.x * 1.3 + uTime * 1.7) + sin(wp0.z * 1.1 + uTime * 1.3)) * 0.035;\nvWave = wave;\n' : '') + 'vWPos = wp0.xyz;');
      sh.vertexShader = vs;
      let fs = 'uniform vec3 uSky;\nuniform vec3 uBlock;\nuniform float uTime;\nvarying vec3 vWPos;\n' + (trans ? 'varying float vWave;\n' : '') + sh.fragmentShader;
      let light = glow
        ? 'diffuseColor.rgb *= vColor.b * (0.92 + 0.08 * sin(uTime * 3.0 + vWPos.x + vWPos.z));'
        : 'vec3 lc = max(uSky * vColor.r, uBlock * vColor.g);\nlc = max(lc, vec3(0.012));\ndiffuseColor.rgb *= lc * vColor.b;';
      if (trans) light += '\nfloat wv = sin(vWPos.x * 1.7 + uTime * 1.6) * sin(vWPos.z * 1.3 - uTime * 1.2);\ndiffuseColor.rgb *= 1.0 + 0.14 * wv * vWave;\ndiffuseColor.a = clamp(diffuseColor.a + 0.06 * wv * vWave, 0.0, 1.0);';
      fs = fs.replace('#include <color_fragment>', light);
      sh.fragmentShader = fs;
    };
    m.customProgramCacheKey = () => 'ar-block-' + kind;
    return m;
  }

  AR.initGraphics = function () {
    const atlas = makeAtlas();
    const tex = new THREE.CanvasTexture(atlas);
    tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    const mats = { solid: blockMaterial('solid'), glow: blockMaterial('glow'), trans: blockMaterial('trans') };
    for (const k in mats) mats[k].map = tex;
    const icons = {}, iconCanvases = {};
    AR.ITEM_ORDER.forEach((id) => {
      let c;
      if (ITEMS[id].block) c = blockIcon(atlas, BLOCKS[id]);
      else { const r = iconCanvas(); if (ICON[id]) ICON[id](r[1]); c = r[0]; }
      iconCanvases[id] = c;
      try { icons[id] = c.toDataURL(); } catch (e) { icons[id] = ''; }
    });
    // средний цвет каждой плитки — для частиц обломков
    const tileColor = [];
    try {
      const d = atlas.getContext('2d').getImageData(0, 0, 256, 256).data;
      TILES.forEach((_, i) => {
        let r = 0, g = 0, b = 0;
        const ox = (i % 16) * 16, oy = Math.floor(i / 16) * 16;
        for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const o = ((oy + y) * 256 + ox + x) * 4; r += d[o]; g += d[o + 1]; b += d[o + 2]; }
        tileColor[i] = [r / 65280, g / 65280, b / 65280];
      });
    } catch (e) { TILES.forEach((_, i) => { tileColor[i] = [0.5, 0.5, 0.5]; }); }
    AR.gfx = { atlas, tex, mats, icons, iconCanvases, tileColor };
    return AR.gfx;
  };
})();
