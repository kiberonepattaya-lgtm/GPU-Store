/* Атомный рубеж — воксельный движок: генерация (биомы, пещеры, руды, деревья), чанки,
   освещение заливкой (небо + светящиеся блоки), сглаженный свет и AO в вершинах,
   жидкости и текущая вода. Используются данные из content.js и текстуры из textures.js. */
(function () {
  'use strict';
  const AR = window.AR, THREE = window.THREE;
  const { CS, CH, SEA, LAYER, B, BLOCKS, OPAQ, SOLID, LIQUID, EMIT, ATT, ENERGY } = AR;
  const CA = LAYER * CH;

  /* ---------- шум ---------- */
  function hash3(x, y, z, s) {
    let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(z | 0, 0x9e3779b1) ^ Math.imul(s | 0, 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
    h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
    h ^= h >>> 15;
    return (h >>> 0) / 4294967296;
  }
  const sm = (t) => t * t * (3 - 2 * t);
  function vnoise2(x, z, s) {
    const xi = Math.floor(x), zi = Math.floor(z), u = sm(x - xi), v = sm(z - zi);
    const a = hash3(xi, 0, zi, s), b = hash3(xi + 1, 0, zi, s), c = hash3(xi, 0, zi + 1, s), d = hash3(xi + 1, 0, zi + 1, s);
    return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
  }
  function fbm2(x, z, s, oct) {
    let sum = 0, amp = 1, f = 1, norm = 0;
    for (let i = 0; i < oct; i++) { sum += vnoise2(x * f, z * f, s + i * 31) * amp; norm += amp; amp *= 0.5; f *= 2; }
    return sum / norm;
  }
  function vnoise3(x, y, z, s) {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), u = sm(x - xi), v = sm(y - yi), w = sm(z - zi);
    const l = (a, b, t) => a + (b - a) * t;
    return l(
      l(l(hash3(xi, yi, zi, s), hash3(xi + 1, yi, zi, s), u), l(hash3(xi, yi + 1, zi, s), hash3(xi + 1, yi + 1, zi, s), u), v),
      l(l(hash3(xi, yi, zi + 1, s), hash3(xi + 1, yi, zi + 1, s), u), l(hash3(xi, yi + 1, zi + 1, s), hash3(xi + 1, yi + 1, zi + 1, s), u), v), w);
  }
  AR.hash3 = hash3;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  /* ---------- биомы и рельеф ---------- */
  const BIO = { PLAINS: 0, FOREST: 1, DESERT: 2, SNOW: 3, WASTE: 4 };
  AR.BIO = BIO;
  AR.BIO_NAMES = ['Равнины', 'Лес', 'Пустыня', 'Снежные горы', 'Радиоактивная пустошь'];
  /** [высота поверхности, биом] для колонки. */
  function columnAt(x, z, s) {
    const t = (fbm2(x / 320, z / 320, s + 21, 3) - 0.5) * 2.6 + 0.5;
    const hu = (fbm2(x / 280, z / 280, s + 33, 3) - 0.5) * 2.6 + 0.5;
    const w = (fbm2(x / 420, z / 420, s + 55, 3) - 0.5) * 2.6 + 0.5;
    const c = fbm2(x / 110, z / 110, s, 4), hl = fbm2(x / 28, z / 28, s + 7, 3);
    const mt = clamp((0.42 - t) / 0.25, 0, 1);
    const ridge = 1 - Math.abs(2 * fbm2(x / 60, z / 60, s + 13, 3) - 1);
    const dune = clamp((t - 0.62) / 0.2, 0, 1);
    let h = 22 + (c - 0.5) * 30 + (hl - 0.5) * 7 * (1 - dune * 0.6) + mt * mt * ridge * 30;
    h = Math.max(3, Math.min(CH - 6, Math.floor(h)));
    let bio = BIO.PLAINS;
    if (w > 0.78) bio = BIO.WASTE;
    else if (t > 0.7 && hu < 0.52) bio = BIO.DESERT;
    else if (t < 0.3) bio = BIO.SNOW;
    else if (hu > 0.57) bio = BIO.FOREST;
    return [h, bio];
  }
  AR.columnAt = columnAt;
  AR.heightAt = (x, z, s) => columnAt(x, z, s)[0];

  // руды: [блок, ячейка, minY, maxY, вероятность жилы, радиус]
  const ORES = [
    [B.COAL, 5, 5, 62, 0.45, 1.6], [B.COPPER, 6, 8, 52, 0.4, 1.45], [B.IRON, 6, 3, 45, 0.38, 1.45],
    [B.LEAD, 7, 3, 34, 0.36, 1.45], [B.THOR, 8, 2, 28, 0.2, 1.25], [B.URAN, 8, 2, 22, 0.34, 1.35],
  ];
  function oreAt(x, y, z, seed, waste) {
    for (let i = 0; i < ORES.length; i++) {
      const o = ORES[i];
      const maxY = waste && o[0] === B.URAN ? 60 : o[3];
      if (y < o[2] || y > maxY) continue;
      const c = o[1], cx = Math.floor(x / c), cy = Math.floor(y / c), cz = Math.floor(z / c), s = seed + 1000 * (i + 1);
      if (hash3(cx, cy, cz, s) > o[4] * (waste && o[0] === B.URAN ? 1.5 : 1)) continue;
      const dx = x + 0.5 - (cx * c + 1 + hash3(cx, cy, cz, s + 1) * (c - 2));
      const dy = y + 0.5 - (cy * c + 1 + hash3(cx, cy, cz, s + 2) * (c - 2));
      const dz = z + 0.5 - (cz * c + 1 + hash3(cx, cy, cz, s + 3) * (c - 2));
      if (dx * dx + dy * dy + dz * dz < o[5] * o[5] && hash3(x, y, z, s + 4) < 0.85) return o[0];
    }
    return 0;
  }

  /* ---------- грани ---------- */
  const M = 10, RW = CS + 2 * M, RR = RW * RW, RSIZE = RR * CH;
  const FACES = [
    { n: [1, 0, 0], side: 1, c: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]] },
    { n: [-1, 0, 0], side: 1, c: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
    { n: [0, 1, 0], side: 0, c: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]] },
    { n: [0, -1, 0], side: 2, c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
    { n: [0, 0, 1], side: 1, c: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
    { n: [0, 0, -1], side: 1, c: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]] },
  ];
  const FACE_SHADE = [0.82, 0.82, 1, 0.55, 0.7, 0.7], AO_LEVEL = [0.45, 0.65, 0.83, 1];
  const SHADE = new Float32Array(24);
  const off = (o) => [o[0] + o[2] * RW + o[1] * RR, o[1]];
  FACES.forEach((F, f) => {
    F.d = off(F.n);
    const a = F.n[0] ? 0 : F.n[1] ? 1 : 2, t1 = (a + 1) % 3, t2 = (a + 2) % 3;
    F.ao = F.c.map((c) => {
      const s1 = [0, 0, 0], s2 = [0, 0, 0];
      s1[t1] = c[t1] ? 1 : -1; s2[t2] = c[t2] ? 1 : -1;
      return [
        off([F.n[0] + s1[0], F.n[1] + s1[1], F.n[2] + s1[2]]),
        off([F.n[0] + s2[0], F.n[1] + s2[1], F.n[2] + s2[2]]),
        off([F.n[0] + s1[0] + s2[0], F.n[1] + s1[1] + s2[1], F.n[2] + s1[2] + s2[2]]),
      ];
    });
    for (let k = 0; k < 4; k++) SHADE[f * 4 + k] = Math.pow(FACE_SHADE[f] * AO_LEVEL[k], 2.2);
  });
  const LB = new Float32Array(16);
  for (let l = 0; l < 16; l++) LB[l] = Math.pow(Math.pow(0.82, 15 - l), 2);
  AR.LB = LB;

  const RB = new Uint8Array(RSIZE), SK = new Uint8Array(RSIZE), BL = new Uint8Array(RSIZE);
  const QN = 1 << 19, Q = new Int32Array(QN);

  const ckey = (cx, cz) => ((cx & 0xffff) << 16) | (cz & 0xffff);
  AR.ckey = ckey;
  const sameLiquid = (a, b) => (a === b) || (AR.waterLevel(a) >= 0 && AR.waterLevel(b) >= 0);

  /* ---------- мир ---------- */
  function World(scene, seed, mats) {
    this.scene = scene; this.seed = seed | 0; this.mats = mats;
    this.chunks = new Map(); this.diffs = new Map(); this.touched = new Set();
    this.flowQ = new Set();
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
  /** Уровни света в точке: [небо 0..15, блоки 0..15]. */
  W.getLight = function (x, y, z) {
    x = Math.floor(x); y = Math.floor(y); z = Math.floor(z);
    if (y >= CH) return [15, 0];
    if (y < 0) return [0, 0];
    const ch = this.chunks.get(ckey(x >> 4, z >> 4));
    if (!ch || !ch.light) return [15, 0];
    const v = ch.light[(x & 15) + ((z & 15) << 4) + (y << 8)];
    return [v >> 4, v & 15];
  };
  W.markDirty = function (cx, cz, urgent) {
    const ch = this.chunks.get(ckey(cx, cz));
    if (ch) { ch.dirty = true; if (urgent) ch.urgent = true; }
  };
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
  W.flushTouched = function () {
    for (const k of this.touched) {
      const cx = k >> 16, cz = (k << 16) >> 16;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) this.markDirty(cx + dx, cz + dz, false);
    }
    this.touched.clear();
  };
  /** Поставить блок. lazy — не перестраивать срочно (для текущей воды). */
  W.setBlock = function (x, y, z, id, lazy) {
    if (y < 0 || y >= CH) return false;
    this.setBlockFast(x, y, z, id);
    this.touched.clear();
    const cx = x >> 4, cz = z >> 4, lx = x & 15, lz = z & 15;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const nearX = dx === 0 || (dx < 0 ? lx < M : lx > 15 - M), nearZ = dz === 0 || (dz < 0 ? lz < M : lz > 15 - M);
      if (!nearX || !nearZ) continue;
      const face = (dx === 0 || (dx < 0 ? lx === 0 : lx === 15)) && (dz === 0 || (dz < 0 ? lz === 0 : lz === 15));
      this.markDirty(cx + dx, cz + dz, !lazy && face);
    }
    this.scheduleFlow(x, y, z);
    return true;
  };
  W.remeshAround = function (x, z) {
    const cx = Math.floor(x) >> 4, cz = Math.floor(z) >> 4;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const ch = this.getChunk(cx + dx, cz + dz);
      if (ch && ch.urgent && ch.dirty && this.neighborsReady(ch.cx, ch.cz)) this.buildMesh(ch);
    }
  };
  W.neighborsReady = function (cx, cz) {
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (!this.chunks.has(ckey(cx + dx, cz + dz))) return false;
    return true;
  };

  /* ---------- генерация ---------- */
  W.generate = function (cx, cz) {
    const d = new Uint8Array(CA), ox = cx * CS, oz = cz * CS, seed = this.seed;
    const CW = CS + 6, col = new Array(CW * CW);
    for (let z = 0; z < CW; z++) for (let x = 0; x < CW; x++) col[z * CW + x] = columnAt(ox + x - 3, oz + z - 3, seed);
    const colAt = (x, z) => col[(z + 3) * CW + x + 3];
    // пещеры: два поля шума на сетке 4×4×4 с интерполяцией
    const GX = 5, GY = CH / 4 + 1, fa = new Float32Array(GX * GY * GX), fb = new Float32Array(GX * GY * GX);
    for (let gz = 0; gz < GX; gz++) for (let gy = 0; gy < GY; gy++) for (let gx = 0; gx < GX; gx++) {
      const wx = ox + gx * 4, wy = gy * 4, wz = oz + gz * 4, i = gx + gz * GX + gy * GX * GX;
      fa[i] = vnoise3(wx / 22, wy / 13, wz / 22, seed + 71);
      fb[i] = vnoise3(wx / 22, wy / 13, wz / 22, seed + 97);
    }
    const tri = (f, x, y, z) => {
      const gx = x >> 2, gy = y >> 2, gz = z >> 2, tx = (x & 3) / 4, ty = (y & 3) / 4, tz = (z & 3) / 4;
      const i = gx + gz * GX + gy * GX * GX, sx = 1, sz = GX, sy = GX * GX;
      const l = (a, b, t) => a + (b - a) * t;
      return l(l(l(f[i], f[i + sx], tx), l(f[i + sy], f[i + sx + sy], tx), ty), l(l(f[i + sz], f[i + sx + sz], tx), l(f[i + sy + sz], f[i + sx + sy + sz], tx), ty), tz);
    };
    for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
      const [h, bio] = colAt(x, z), wx = ox + x, wz = oz + z, c = x + z * CS;
      const beach = h <= SEA + 1, waste = bio === BIO.WASTE;
      const top = Math.max(h, SEA);
      const caveTop = h > SEA + 2 ? h : h - 5;
      for (let y = 0; y <= top; y++) {
        let b;
        if (y === 0) b = B.BEDROCK;
        else if (y > h) b = bio === BIO.SNOW && y === SEA ? B.ICE : B.WATER;
        else if (y === 1 && hash3(wx, 1, wz, seed) < 0.5) b = B.BEDROCK;
        else if (y < h - 3) b = oreAt(wx, y, wz, seed, waste) || B.STONE;
        else if (y < h) {
          if (bio === BIO.DESERT) b = y < h - 2 ? B.SANDSTONE : B.SAND;
          else if (bio === BIO.SNOW && h > 36) b = B.STONE;
          else b = beach ? B.SAND : B.DIRT;
        } else {
          if (beach || h < SEA) b = B.SAND;
          else if (bio === BIO.DESERT) b = B.SAND;
          else if (bio === BIO.SNOW) b = B.SNOW;
          else if (waste) b = fbm2(wx / 9, wz / 9, seed + 3, 2) > 0.62 ? B.SCORCH : B.DEADGRASS;
          else b = B.GRASS;
        }
        if (y > 1 && y <= caveTop && b !== B.WATER && b !== B.ICE) {
          const a = tri(fa, x, y, z), bb = tri(fb, x, y, z);
          if ((Math.abs(a - 0.5) < 0.04 && Math.abs(bb - 0.5) < 0.04) || (a > 0.8 && y < 34)) b = y <= 5 ? B.LAVA : 0;
        }
        d[c + y * LAYER] = b;
      }
      if (waste && h > SEA + 1 && d[c + h * LAYER] && hash3(wx, 3, wz, seed + 17) < 0.004) d[c + h * LAYER] = B.SLUDGE;
    }
    // деревья и кактусы
    const put = (x, y, z, b, force) => {
      if (x < 0 || x >= CS || z < 0 || z >= CS || y < 0 || y >= CH) return;
      const i = x + z * CS + y * LAYER;
      if (force || !d[i]) d[i] = b;
    };
    for (let z = -3; z < CS + 3; z++) for (let x = -3; x < CS + 3; x++) {
      const wx = ox + x, wz = oz + z, [h, bio] = colAt(x, z);
      if (h <= SEA + 1 || h > CH - 12) continue;
      const p = [0.006, 0.045, 0.006, 0.012, 0.006][bio];
      if (hash3(wx, 7, wz, seed + 99) > p) continue;
      const inside = x >= 0 && x < CS && z >= 0 && z < CS;
      if (inside) { const g = d[x + z * CS + h * LAYER]; if (!g || g === B.SLUDGE) continue; }
      const r = hash3(wx, 8, wz, seed);
      if (bio === BIO.DESERT) {
        const th = 1 + Math.floor(r * 3);
        for (let ty = h + 1; ty <= h + th; ty++) put(x, ty, z, B.CACTUS, true);
      } else if (bio === BIO.WASTE) {
        const th = 3 + Math.floor(r * 3);
        for (let ty = h + 1; ty <= h + th; ty++) put(x, ty, z, B.DEADLOG, true);
        const dx = r < 0.5 ? 1 : -1;
        put(x + dx, h + th - 1, z, B.DEADLOG); put(x + dx * 2, h + th, z, B.DEADLOG);
      } else if (bio === BIO.SNOW) {
        const th = 6 + Math.floor(r * 3), topY = h + th;
        for (let ly = h + 3; ly <= topY + 1; ly++) {
          const rr = ly >= topY ? (ly === topY + 1 ? 0 : 1) : ((topY - ly) % 2 === 0 ? 1 : 2);
          for (let lz = -rr; lz <= rr; lz++) for (let lx = -rr; lx <= rr; lx++) {
            if (rr === 2 && Math.abs(lx) === 2 && Math.abs(lz) === 2) continue;
            put(x + lx, ly, z + lz, B.LEAVES);
          }
        }
        for (let ty = h + 1; ty <= topY; ty++) put(x, ty, z, B.LOG, true);
      } else {
        const th = 4 + Math.floor(r * 3) + (bio === BIO.FOREST && r > 0.7 ? 2 : 0);
        for (let ly = h + th - 2; ly <= h + th + 1; ly++) {
          const rr = ly >= h + th ? 1 : 2;
          for (let lz = -rr; lz <= rr; lz++) for (let lx = -rr; lx <= rr; lx++) {
            if (rr === 2 && Math.abs(lx) === 2 && Math.abs(lz) === 2 && hash3(wx + lx, ly, wz + lz, seed + 5) < 0.6) continue;
            put(x + lx, ly, z + lz, B.LEAVES);
          }
        }
        for (let ty = h + 1; ty <= h + th; ty++) put(x, ty, z, B.LOG, true);
      }
    }
    const dm = this.diffs.get(ckey(cx, cz));
    if (dm) for (const [i, id] of dm) d[i] = id;
    const ch = { cx, cz, data: d, mesh: null, tmesh: null, dirty: true, urgent: false, src: null, light: null };
    this.chunks.set(ckey(cx, cz), ch);
    return ch;
  };

  W.disposeMesh = function (ch) {
    if (ch.mesh) { this.scene.remove(ch.mesh); ch.mesh.geometry.dispose(); ch.mesh = null; }
    if (ch.tmesh) { this.scene.remove(ch.tmesh); ch.tmesh.geometry.dispose(); ch.tmesh = null; }
  };

  function toGeo(groups, withWave) {
    let nv = 0, ni = 0;
    groups.forEach((g) => { nv += g.n; ni += g.i.length; });
    if (!ni) return null;
    const pos = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), col = new Float32Array(nv * 3), idx = new Uint32Array(ni);
    const wave = withWave ? new Float32Array(nv) : null;
    const geo = new THREE.BufferGeometry();
    let vo = 0, io = 0;
    groups.forEach((g, gi) => {
      pos.set(g.p, vo * 3); uv.set(g.u, vo * 2); col.set(g.c, vo * 3);
      if (wave) wave.set(g.w, vo);
      for (let k = 0; k < g.i.length; k++) idx[io + k] = g.i[k] + vo;
      if (g.i.length) geo.addGroup(io, g.i.length, gi);
      vo += g.n; io += g.i.length;
    });
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    if (wave) geo.setAttribute('wave', new THREE.BufferAttribute(wave, 1));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeBoundingSphere();
    return geo;
  }

  /* ---------- освещение региона вокруг чанка ---------- */
  W.computeLight = function (ch) {
    const ox = ch.cx * CS - M, oz = ch.cz * CS - M;
    const nbs = [];
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const n = this.chunks.get(ckey(ch.cx + dx, ch.cz + dz));
      nbs.push(n ? n.data : null);
    }
    let qh = 0, qt = 0;
    BL.fill(0);
    for (let rz = 0; rz < RW; rz++) for (let rx = 0; rx < RW; rx++) {
      const lx = rx - M, lz = rz - M;
      const src = nbs[((lz >> 4) + 1) * 3 + (lx >> 4) + 1], base = rx + rz * RW, li = (lx & 15) + ((lz & 15) << 4);
      let L = 15;
      for (let y = CH - 1; y >= 0; y--) {
        const i = base + y * RR, b = src ? src[li + y * LAYER] : 0;
        RB[i] = b;
        if (OPAQ[b]) L = 0; else if (ATT[b]) L = L > ATT[b] ? L - ATT[b] : 0;
        SK[i] = L;
        if (EMIT[b]) { BL[i] = EMIT[b]; Q[qt++ & (QN - 1)] = i; }
      }
    }
    const spread = (A) => {
      while (qh !== qt) {
        const i = Q[qh++ & (QN - 1)], L = A[i];
        if (L <= 1) continue;
        const y = (i / RR) | 0, r = i - y * RR, z = (r / RW) | 0, x = r - z * RW;
        for (let k = 0; k < 6; k++) {
          let j;
          if (k === 0) { if (x === RW - 1) continue; j = i + 1; }
          else if (k === 1) { if (x === 0) continue; j = i - 1; }
          else if (k === 2) { if (z === RW - 1) continue; j = i + RW; }
          else if (k === 3) { if (z === 0) continue; j = i - RW; }
          else if (k === 4) { if (y === CH - 1) continue; j = i + RR; }
          else { if (y === 0) continue; j = i - RR; }
          const nb = RB[j];
          if (OPAQ[nb]) continue;
          const nl = L - 1 - ATT[nb];
          if (nl > A[j]) { A[j] = nl; Q[qt++ & (QN - 1)] = j; }
        }
      }
    };
    spread(BL);
    qh = qt = 0;
    // засеиваем небесный свет: освещённые клетки рядом с более тёмными
    for (let y = 0; y < CH; y++) for (let z = 1; z < RW - 1; z++) {
      const row = z * RW + y * RR;
      for (let x = 1; x < RW - 1; x++) {
        const i = row + x, L = SK[i];
        if (L < 2 || OPAQ[RB[i]]) continue;
        const l1 = L - 1;
        if (SK[i + 1] < l1 || SK[i - 1] < l1 || SK[i + RW] < l1 || SK[i - RW] < l1 || (y > 0 && SK[i - RR] < l1)) Q[qt++ & (QN - 1)] = i;
      }
    }
    spread(SK);
  };

  /* ---------- построение меша ---------- */
  W.buildMesh = function (ch) {
    this.computeLight(ch);
    const ox = ch.cx * CS, oz = ch.cz * CS;
    const G = [0, 1, 2].map(() => ({ p: [], u: [], c: [], i: [], w: [], n: 0 }));
    const src = [], light = ch.light || new Uint8Array(CA);
    const ao = [0, 0, 0, 0];
    const lv = new Float32Array(8);
    const self = this;
    // свет и AO вершины: c0 — сосед по нормали, s1/s2 — боковые, c3 — угол
    function vertexLight(pi, y, F, v) {
      const o = F.ao[v], dy0 = F.d[1];
      const cell = (d, dy) => {
        const ny = y + dy;
        if (ny < 0) { lv[0] = 0; lv[1] = 0; return 1; }
        if (ny >= CH) { lv[0] = 15; lv[1] = 0; return 0; }
        const j = pi + d;
        lv[0] = SK[j]; lv[1] = BL[j];
        return OPAQ[RB[j]];
      };
      cell(F.d[0], dy0);
      let sky = LB[lv[0]], blk = LB[lv[1]], n = 1;
      const s1 = cell(o[0][0], o[0][1]);
      if (!s1) { sky += LB[lv[0]]; blk += LB[lv[1]]; n++; }
      const s2 = cell(o[1][0], o[1][1]);
      if (!s2) { sky += LB[lv[0]]; blk += LB[lv[1]]; n++; }
      let c3 = 1;
      if (!(s1 && s2)) { c3 = cell(o[2][0], o[2][1]); if (!c3) { sky += LB[lv[0]]; blk += LB[lv[1]]; n++; } }
      lv[2] = sky / n; lv[3] = blk / n;
      return s1 && s2 ? 0 : 3 - s1 - s2 - c3;
    }
    function quad(g, F, f, x, y, z, uvs, rotK, hTop, pi, ownLight, waveTop, noAO) {
      const base = g.n;
      for (let v = 0; v < 4; v++) {
        const c = F.c[v];
        g.p.push(x + c[0], y + (c[1] ? hTop : 0), z + c[2]);
        let a = 3, sky, blk;
        if (ownLight) { sky = LB[SK[pi]]; blk = LB[BL[pi]]; }
        else { a = vertexLight(pi, y, F, v); sky = lv[2]; blk = lv[3]; if (noAO) a = 3; }
        ao[v] = a;
        g.c.push(sky, blk, SHADE[f * 4 + a]);
        const k = (v + rotK) & 3;
        g.u.push(uvs[k === 0 || k === 3 ? 0 : 2], uvs[k < 2 ? 1 : 3]);
        if (g === G[2]) g.w.push(waveTop && c[1] ? 1 : 0);
      }
      if (ao[0] + ao[2] > ao[1] + ao[3]) g.i.push(base + 1, base + 2, base + 3, base + 1, base + 3, base);
      else g.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
      g.n += 4;
    }
    // коробка произвольного размера (кабели)
    function box(g, x, y, z, x0, y0, z0, x1, y1, z1, ti, pi) {
      const uv = AR.tileUV(ti), sky = LB[SK[pi]], blk = LB[BL[pi]];
      const P = [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0],
        [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1],
        [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]];
      for (let f = 0; f < 6; f++) {
        const base = g.n;
        for (let v = 0; v < 4; v++) {
          const p = P[f * 4 + v];
          g.p.push(x + p[0], y + p[1], z + p[2]);
          g.c.push(sky, blk, SHADE[f * 4 + 3]);
          g.u.push(v === 0 || v === 3 ? uv[0] : uv[2], v < 2 ? uv[1] : uv[3]);
        }
        g.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
        g.n += 4;
      }
    }
    const H = 0.375, H1 = 0.625;
    for (let y = 0; y < CH; y++) for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
      const pi = x + M + (z + M) * RW + y * RR, b = RB[pi];
      light[x + (z << 4) + (y << 8)] = (SK[pi] << 4) | BL[pi];
      if (!b) continue;
      const bd = BLOCKS[b];
      if (!bd) continue;
      if (bd.rad) src.push(ox + x + 0.5, y + 0.5, oz + z + 0.5, bd.rad);
      if (bd.shape === 'cable') {
        const g = G[0], ti = bd.t[1];
        box(g, x, y, z, H, H, H, H1, H1, H1, ti, pi);
        if (ENERGY[RB[pi + 1]]) box(g, x, y, z, H1, H, H, 1, H1, H1, ti, pi);
        if (ENERGY[RB[pi - 1]]) box(g, x, y, z, 0, H, H, H, H1, H1, ti, pi);
        if (ENERGY[RB[pi + RW]]) box(g, x, y, z, H, H, H1, H1, H1, 1, ti, pi);
        if (ENERGY[RB[pi - RW]]) box(g, x, y, z, H, H, 0, H1, H1, H, ti, pi);
        if (y < CH - 1 && ENERGY[RB[pi + RR]]) box(g, x, y, z, H, H1, H, H1, 1, H1, ti, pi);
        if (y > 0 && ENERGY[RB[pi - RR]]) box(g, x, y, z, H, 0, H, H1, H, H1, ti, pi);
        continue;
      }
      const g = G[bd.trans ? 2 : bd.glow ? 1 : 0];
      if (bd.shape === 'liquid') {
        const above = y + 1 < CH ? RB[pi + RR] : 0;
        const wl = AR.waterLevel(b);
        let h = b === B.SLUDGE ? 0.3 : wl > 0 ? Math.max(0.12, (8 - wl) / 9) : 0.875;
        if (sameLiquid(b, above)) h = 1;
        const isWater = wl >= 0, uv = AR.tileUV(bd.t[0]);
        for (let f = 0; f < 6; f++) {
          const F = FACES[f], ny = y + F.n[1];
          const nb = ny < 0 ? B.BEDROCK : ny >= CH ? 0 : RB[pi + F.d[0]];
          if (OPAQ[nb] && f !== 2) continue;
          if (sameLiquid(b, nb)) continue;
          if (f === 2 && OPAQ[nb] && h === 1) continue;
          quad(g, F, f, x, y, z, uv, 0, h, pi, false, isWater && h < 1, true);
        }
        continue;
      }
      const rotK = bd.rot ? Math.floor(hash3(ox + x, y, oz + z, 5) * 4) : 0;
      for (let f = 0; f < 6; f++) {
        const F = FACES[f], ny = y + F.n[1];
        const nb = ny < 0 ? B.BEDROCK : ny >= CH ? 0 : RB[pi + F.d[0]];
        if (OPAQ[nb]) continue;
        if (!bd.opaque && nb === b) continue;
        quad(g, F, f, x, y, z, AR.tileUV(bd.t[F.side]), F.side === 1 ? 0 : rotK, 1, pi, false, false, bd.trans);
      }
    }
    void self;
    this.disposeMesh(ch);
    const geo = toGeo([G[0], G[1]], false);
    if (geo) {
      const m = new THREE.Mesh(geo, [this.mats.solid, this.mats.glow]);
      m.position.set(ox, 0, oz); m.matrixAutoUpdate = false; m.updateMatrix();
      this.scene.add(m); ch.mesh = m;
    }
    const tgeo = toGeo([G[2]], true);
    if (tgeo) {
      const m = new THREE.Mesh(tgeo, this.mats.trans);
      m.position.set(ox, 0, oz); m.matrixAutoUpdate = false; m.updateMatrix(); m.renderOrder = 1;
      this.scene.add(m); ch.tmesh = m;
    }
    ch.light = light;
    ch.src = src;
    ch.dirty = false; ch.urgent = false;
  };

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

  /* ---------- текущая вода ---------- */
  const PK = (x, y, z) => ((x + 1048576) * 2097152 + (z + 1048576)) * 64 + y;
  function unpack(k) { const y = k % 64, r = (k - y) / 64, z = (r % 2097152) - 1048576, x = Math.floor(r / 2097152) - 1048576; return [x, y, z]; }
  W.scheduleFlow = function (x, y, z) {
    const nb = [[0, 0, 0], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    for (const d of nb) {
      const yy = y + d[1];
      if (yy < 0 || yy >= CH) continue;
      if (AR.waterLevel(this.getBlock(x + d[0], yy, z + d[2])) >= 0) this.flowQ.add(PK(x + d[0], yy, z + d[2]));
    }
  };
  const canFlowInto = (b) => b === 0 || b === B.LAVA || (AR.waterLevel(b) > 0);
  W.tickFlow = function (limit) {
    if (!this.flowQ.size) return 0;
    const batch = [];
    for (const k of this.flowQ) { batch.push(k); if (batch.length >= limit) break; }
    batch.forEach((k) => this.flowQ.delete(k));
    let changed = 0;
    for (const k of batch) {
      const [x, y, z] = unpack(k);
      if (!this.isLoaded(x, z)) continue;
      const b = this.getBlock(x, y, z), L = AR.waterLevel(b);
      if (L < 0) continue;
      let lvl = L;
      if (L > 0) {
        // текущая вода держится, только если рядом есть вода выше уровнем
        const up = AR.waterLevel(this.getBlock(x, y + 1, z));
        let best = up >= 0 ? 0 : 99;
        for (const d of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nl = AR.waterLevel(this.getBlock(x + d[0], y, z + d[1]));
          if (nl >= 0 && nl < best) best = nl;
        }
        const want = best === 99 ? 8 : up >= 0 ? 1 : best + 1;
        if (want > 7) { this.setBlock(x, y, z, 0, true); changed++; continue; }
        if (want !== L) { this.setBlock(x, y, z, B.WATER_F + want, true); lvl = want; changed++; }
      }
      if (y > 0) {
        const below = this.getBlock(x, y - 1, z);
        if (below === B.LAVA) { this.setBlock(x, y - 1, z, B.COBBLE, true); changed++; continue; }
        if (canFlowInto(below)) {
          if (AR.waterLevel(below) !== 1) { this.setBlock(x, y - 1, z, B.WATER_F + 1, true); changed++; }
          continue;
        }
        if (AR.waterLevel(below) >= 0) continue;
      }
      if (lvl >= 7) continue;
      for (const d of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nb = this.getBlock(x + d[0], y, z + d[1]);
        if (nb === B.LAVA) { this.setBlock(x + d[0], y, z + d[1], B.COBBLE, true); changed++; continue; }
        if (!canFlowInto(nb)) continue;
        const nl = AR.waterLevel(nb);
        if (nb === 0 || nl > lvl + 1) { this.setBlock(x + d[0], y, z + d[1], B.WATER_F + lvl + 1, true); changed++; }
      }
    }
    return changed;
  };

  /* ---------- луч ---------- */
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
        if (b && (!LIQUID[b] || (water && AR.waterLevel(b) === 0))) return { x, y, z, b, nx, ny, nz, t };
      }
      if (tx < ty && tx < tz) { x += sx; t = tx; tx += tdx; nx = -sx; ny = 0; nz = 0; }
      else if (ty < tz) { y += sy; t = ty; ty += tdy; nx = 0; ny = -sy; nz = 0; }
      else { z += sz; t = tz; tz += tdz; nx = 0; ny = 0; nz = -sz; }
    }
    return null;
  };

  /* ---------- сохранение изменений ---------- */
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

  AR.findSpawn = function (seed) {
    for (let r = 0; r < 600; r += 4) {
      for (let a = 0; a < 16; a++) {
        const x = Math.round(Math.cos(a / 16 * Math.PI * 2) * r), z = Math.round(Math.sin(a / 16 * Math.PI * 2) * r);
        const [h, bio] = columnAt(x, z, seed);
        if (h > SEA + 2 && h < 40 && (bio === BIO.PLAINS || bio === BIO.FOREST) && hash3(x, 7, z, seed + 99) > 0.05) return { x: x + 0.5, y: h + 1, z: z + 0.5 };
        if (r === 0) break;
      }
    }
    return { x: 0.5, y: columnAt(0, 0, seed)[0] + 2, z: 0.5 };
  };
  void SOLID;
})();
