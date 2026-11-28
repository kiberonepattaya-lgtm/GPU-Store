/* Атомный рубеж — ядерная часть: рецепты, машины (печь, центрифуга, реактор),
   радиация, взрывы с воронкой и осадками, визуальные эффекты и звук (WebAudio, без файлов). */
(function () {
  'use strict';
  const AR = window.AR, THREE = window.THREE;
  const B = AR.B, I = AR.I, ITEMS = AR.ITEMS, BLOCKS = AR.BLOCKS, CH = AR.CH;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  /* ---------- рецепты ---------- */
  AR.RECIPES = [
    { out: [B.PLANKS, 4], need: [[B.LOG, 1]] },
    { out: [I.STICK, 4], need: [[B.PLANKS, 2]] },
    { out: [I.PICK_S, 1], need: [[B.COBBLE, 3], [I.STICK, 2]] },
    { out: [B.FURNACE, 1], need: [[B.COBBLE, 8]] },
    { out: [I.PICK_I, 1], need: [[I.IRON_ING, 3], [I.STICK, 2]] },
    { out: [I.BUCKET, 1], need: [[I.IRON_ING, 3]] },
    { out: [B.CONCRETE, 4], need: [[B.COBBLE, 3], [B.SAND, 2]] },
    { out: [B.LEADBLK, 1], need: [[I.LEAD_ING, 4]] },
    { out: [I.GEIGER, 1], need: [[I.IRON_ING, 2], [B.GLASS, 1], [I.LEAD_ING, 1]] },
    { out: [I.ANTIRAD, 2], need: [[B.LEAVES, 3], [I.COAL, 1], [B.GLASS, 1]] },
    { out: [I.SUIT_H, 1], need: [[B.LEAVES, 8], [I.IRON_ING, 2], [B.GLASS, 2]] },
    { out: [I.SUIT_L, 1], need: [[I.LEAD_ING, 8], [B.GLASS, 2]] },
    { out: [B.CENTRI, 1], need: [[I.IRON_ING, 6], [B.GLASS, 2], [I.LEAD_ING, 1]] },
    { out: [B.REACTOR, 1], need: [[I.IRON_ING, 6], [I.LEAD_ING, 6], [B.CONCRETE, 4]] },
    { out: [I.ROD_U, 1], need: [[I.U_ENR, 2], [I.IRON_ING, 1]] },
    { out: [I.ROD_TH, 1], need: [[I.TH, 3], [I.IRON_ING, 1]] },
    { out: [I.ROD_PU, 1], need: [[I.PU, 1], [I.IRON_ING, 1]] },
    { out: [B.TNT, 2], need: [[I.COAL, 2], [B.SAND, 2]] },
    { out: [B.NUKE, 1], need: [[I.PU, 2], [B.TNT, 4], [I.IRON_ING, 4]] },
    { out: [B.NUKE, 1], need: [[I.U_ENR, 6], [B.TNT, 4], [I.IRON_ING, 4]] },
  ];
  // Печь: что во что плавится (по 1 штуке, 3 секунды)
  AR.SMELT = {
    [B.IRON]: I.IRON_ING, [B.LEAD]: I.LEAD_ING, [B.URAN]: I.U_NAT, [B.THOR]: I.TH,
    [B.SAND]: B.GLASS, [B.COBBLE]: B.STONE, [B.LOG]: I.COAL,
  };
  // Центрифуга: сколько взять, что получить, сколько, за сколько секунд
  AR.SPIN = {
    [B.URAN]: { n: 1, out: I.U_NAT, k: 2, time: 5 },
    [I.U_NAT]: { n: 2, out: I.U_ENR, k: 1, time: 6 },
    [I.ROD_DEP]: { n: 1, out: I.PU, k: 1, time: 10 },
  };
  // Топливо: секунды горения
  AR.FUEL = { [I.COAL]: 24, [B.LOG]: 6, [B.PLANKS]: 3, [I.STICK]: 1 };

  /* ---------- машины ---------- */
  const M = (AR.Machines = {
    map: new Map(),
    key: (x, y, z) => x + ',' + y + ',' + z,
    get(x, y, z) { return this.map.get(this.key(x, y, z)); },
    create(type, x, y, z) {
      const m = {
        type, x, y, z, slots: type === 'reactor' ? [null, null, null, null] : [null, null, null],
        burn: 0, burnMax: 0, prog: 0, active: false, src: '',
        temp: 20, control: 1, activity: 0, power: 0, energy: 0, water: 0, wt: 0, melted: false,
      };
      this.map.set(this.key(x, y, z), m);
      return m;
    },
    remove(x, y, z) { const k = this.key(x, y, z), m = this.map.get(k); this.map.delete(k); return m; },
    accepts(m, i, id) {
      if (m.type === 'reactor') return !!ITEMS[id].rod || id === I.ROD_DEP;
      if (i === 0) return true;
      if (i === 1) return !!AR.FUEL[id];
      return false;
    },
    recipe(m) {
      const inp = m.slots[0];
      if (!inp) return null;
      if (m.type === 'furnace') { const o = AR.SMELT[inp.id]; return o != null ? { n: 1, out: o, k: 1, time: 3 } : null; }
      return AR.SPIN[inp.id] || null;
    },
    findPower(m, amount) {
      for (const r of this.map.values()) {
        if (r.type !== 'reactor' || r.energy < amount) continue;
        if (Math.max(Math.abs(r.x - m.x), Math.abs(r.y - m.y), Math.abs(r.z - m.z)) > 12) continue;
        r.energy -= amount;
        return true;
      }
      return false;
    },
    countWater(world, m) {
      let w = 0;
      for (let dy = -2; dy <= 2; dy++) for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
        if (world.getBlock(m.x + dx, m.y + dy, m.z + dz) !== B.WATER) continue;
        w += Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz)) <= 1 ? 1 : 0.4;
      }
      return w;
    },
    process(m, dt, game) {
      const r = this.recipe(m), out = m.slots[2], inp = m.slots[0];
      const ready = !!r && inp.n >= r.n && (!out || (out.id === r.out && out.n + r.k <= ITEMS[out.id].max));
      if (m.burn > 0) m.burn = Math.max(0, m.burn - dt);
      let powered = m.burn > 0;
      if (ready && !powered) {
        const f = m.slots[1];
        if (f && AR.FUEL[f.id]) {
          m.burn = m.burnMax = AR.FUEL[f.id]; m.src = 'уголь/дерево';
          if (--f.n <= 0) m.slots[1] = null;
          powered = true; game.onMachineChange(m);
        } else if (m.type === 'centrifuge' && this.findPower(m, 15 * dt)) { powered = true; m.src = 'реактор'; }
      }
      m.active = ready && powered;
      if (m.active) {
        m.prog += dt;
        if (m.prog >= r.time) {
          m.prog = 0;
          inp.n -= r.n;
          if (inp.n <= 0) m.slots[0] = null;
          if (out) out.n += r.k; else m.slots[2] = { id: r.out, n: r.k };
          game.onMachineChange(m);
        }
      } else m.prog = Math.max(0, m.prog - dt * 2);
    },
    reactor(m, dt, game) {
      let n = 0, pw = 0;
      for (const s of m.slots) if (s && ITEMS[s.id].rod) { n++; pw += ITEMS[s.id].rod.power; }
      const mult = n ? 1 + 0.35 * (n - 1) : 0;
      const act = pw * mult * (1 - m.control);
      m.activity = act;
      m.wt -= dt;
      if (m.wt <= 0) { m.wt = 1; m.water = this.countWater(game.world, m); }
      const heat = act * 22, cool = (m.temp - 20) * (0.004 + 0.012 * m.water);
      m.temp = Math.max(20, m.temp + (heat - cool) * dt);
      m.power = act * 120 * clamp((m.temp - 100) / 200, 0, 1);
      m.energy = Math.min(5000, m.energy + m.power * dt * 0.1);
      if (act > 0) {
        for (let i = 0; i < m.slots.length; i++) {
          const s = m.slots[i], rod = s && ITEMS[s.id].rod;
          if (!rod) continue;
          s.d = (s.d == null ? 1 : s.d) - (dt * (1 - m.control) * mult) / rod.life;
          if (s.d <= 0) { m.slots[i] = { id: I.ROD_DEP, n: 1 }; game.onMachineChange(m); }
        }
      }
      if (m.temp >= 1200 && !m.melted) { m.melted = true; game.meltdown(m); }
    },
    update(dt, game) {
      for (const m of Array.from(this.map.values())) {
        if (!game.world.isLoaded(m.x, m.z)) continue; // машины в невыгруженных участках стоят на паузе
        if (m.type === 'reactor') this.reactor(m, dt, game);
        else this.process(m, dt, game);
      }
    },
    radStrength(m) {
      let s = 0;
      for (const it of m.slots) if (it) s += ITEMS[it.id].rad * it.n * 0.5;
      if (m.type === 'reactor') s += m.activity * 1.2 + (m.temp > 600 ? (m.temp - 600) / 300 : 0);
      return s;
    },
    encode() {
      return Array.from(this.map.values()).map((m) => ({
        t: m.type, x: m.x, y: m.y, z: m.z, s: m.slots, b: +m.burn.toFixed(2), bm: m.burnMax, p: +m.prog.toFixed(2),
        T: +m.temp.toFixed(1), c: m.control, e: +m.energy.toFixed(1),
      }));
    },
    decode(arr, world) {
      this.map.clear();
      if (!Array.isArray(arr)) return;
      for (const o of arr) {
        if (!o || !['furnace', 'centrifuge', 'reactor'].includes(o.t) || ![o.x, o.y, o.z].every(Number.isInteger)) continue;
        const m = this.create(o.t, o.x, o.y, o.z);
        if (Array.isArray(o.s)) m.slots = m.slots.map((_, i) => AR.cleanStack(o.s[i]));
        m.burn = +o.b || 0; m.burnMax = +o.bm || 0; m.prog = +o.p || 0;
        m.temp = clamp(+o.T || 20, 20, 1199); m.control = clamp(o.c == null ? 1 : +o.c, 0, 1); m.energy = clamp(+o.e || 0, 0, 5000);
        void world;
      }
    },
  });
  AR.cleanStack = function (s) {
    if (!s || !ITEMS[s.id]) return null;
    const n = Math.floor(+s.n);
    if (!(n >= 1)) return null;
    const out = { id: s.id, n: Math.min(n, ITEMS[s.id].max) };
    if (s.d != null && isFinite(+s.d)) out.d = clamp(+s.d, 0.001, 1);
    return out;
  };

  /* ---------- радиация ---------- */
  const SHIELD = new Float32Array(256).fill(1);
  BLOCKS.forEach((bd) => { if (bd && bd.solid && bd.opaque) SHIELD[bd.id] = 0.7; });
  SHIELD[B.STONE] = 0.55; SHIELD[B.COBBLE] = 0.6; SHIELD[B.BEDROCK] = 0.3; SHIELD[B.WATER] = 0.6;
  SHIELD[B.LEADBLK] = 0.12; SHIELD[B.CONCRETE] = 0.3; SHIELD[B.REACTOR] = 0.5; SHIELD[B.LOG] = 0.85;
  SHIELD[B.PLANKS] = 0.85; SHIELD[B.LEAVES] = 1; SHIELD[B.GLASS] = 0.9;

  const Rad = (AR.Radiation = {
    zones: [], // заражённые зоны после взрывов: {x,y,z,r,s}
    attenuation(world, x0, y0, z0, x1, y1, z1) {
      const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, d = Math.hypot(dx, dy, dz);
      if (d < 1.2) return 1;
      const steps = Math.ceil(d / 0.6), sx = Math.floor(x1), sy = Math.floor(y1), sz = Math.floor(z1);
      let f = 1, lx = NaN, ly = NaN, lz = NaN;
      for (let i = 1; i < steps; i++) {
        const t = i / steps, x = Math.floor(x0 + dx * t), y = Math.floor(y0 + dy * t), z = Math.floor(z0 + dz * t);
        if (x === lx && y === ly && z === lz) continue;
        lx = x; ly = y; lz = z;
        if (x === sx && y === sy && z === sz) continue;
        f *= SHIELD[world.getBlock(x, y, z)];
        if (f < 0.01) break;
      }
      return f;
    },
    /** Мощность дозы в точке (рад/с) от блоков, машин и заражённых зон, с учётом экранирования. */
    sample(world, px, py, pz) {
      const R2 = 14 * 14, list = [];
      const pcx = Math.floor(px) >> 4, pcz = Math.floor(pz) >> 4;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const ch = world.getChunk(pcx + dx, pcz + dz);
        if (!ch || !ch.src) continue;
        const s = ch.src;
        for (let i = 0; i < s.length; i += 4) {
          const ax = s[i] - px, ay = s[i + 1] - py, az = s[i + 2] - pz, d2 = ax * ax + ay * ay + az * az;
          if (d2 > R2) continue;
          const v = (s[i + 3] * 4) / (4 + d2 * 1.5);
          if (v > 0.002) list.push([v, s[i], s[i + 1], s[i + 2]]);
        }
      }
      for (const m of M.map.values()) {
        const st = M.radStrength(m);
        if (st <= 0) continue;
        const ax = m.x + 0.5 - px, ay = m.y + 0.5 - py, az = m.z + 0.5 - pz, d2 = ax * ax + ay * ay + az * az;
        if (d2 > R2 * 2) continue;
        list.push([(st * 4) / (4 + d2 * 1.5), m.x + 0.5, m.y + 0.5, m.z + 0.5]);
      }
      list.sort((a, b) => b[0] - a[0]);
      let top = 0, raw = 0, rest = 0;
      for (let i = 0; i < list.length; i++) {
        const e = list[i];
        if (i < 10) { raw += e[0]; top += e[0] * this.attenuation(world, px, py, pz, e[1], e[2], e[3]); }
        else rest += e[0];
      }
      let env = top + (raw > 0 ? rest * (top / raw) : rest);
      for (const z of this.zones) {
        const d = Math.hypot(z.x - px, (z.y - py) * 0.5, z.z - pz);
        if (d < z.r) env += z.s * (1 - d / z.r);
      }
      return env;
    },
    update(dt) {
      for (const z of this.zones) z.s *= Math.exp(-dt / 1800);
      this.zones = this.zones.filter((z) => z.s > 0.05);
    },
  });

  /* ---------- звук ---------- */
  const Sound = (AR.Sound = {
    ctx: null, out: null, noise: null, on: true, gAcc: 0,
    init() {
      if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); return; }
      try {
        const C = window.AudioContext || window.webkitAudioContext;
        if (!C) return;
        const ctx = new C();
        this.out = ctx.createGain();
        this.out.gain.value = this.on ? 0.6 : 0;
        this.out.connect(ctx.destination);
        const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        this.noise = buf; this.ctx = ctx;
      } catch (e) { this.ctx = null; }
    },
    ok() { return !!this.ctx && this.on && this.ctx.state === 'running'; },
    setOn(v) { this.on = !!v; if (this.out) this.out.gain.value = v ? 0.6 : 0; },
    burst(dur, type, freq, vol, when, freqEnd) {
      if (!this.ok()) return;
      const c = this.ctx, t = when || c.currentTime;
      const s = c.createBufferSource(); s.buffer = this.noise;
      const f = c.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t);
      if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
      const g = c.createGain();
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
      s.connect(f); f.connect(g); g.connect(this.out);
      s.start(t, Math.random() * 1.5, dur + 0.05);
    },
    tone(freq, dur, type, vol, when, freqEnd) {
      if (!this.ok()) return;
      const c = this.ctx, t = when || c.currentTime;
      const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
      if (freqEnd) o.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
      const g = c.createGain();
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
      o.connect(g); g.connect(this.out);
      o.start(t); o.stop(t + dur + 0.05);
    },
    click(when) { this.burst(0.012, 'highpass', 2600, 0.5, when); },
    /** Счётчик Гейгера: случайные щелчки с частотой, зависящей от мощности дозы. */
    geiger(rate, dt) {
      if (!this.ok()) return;
      const cps = Math.min(90, 0.4 + rate * 9);
      this.gAcc += cps * dt;
      const now = this.ctx.currentTime;
      while (this.gAcc > 0) {
        if (Math.random() < Math.min(1, this.gAcc)) this.click(now + Math.random() * dt);
        this.gAcc -= 1;
      }
    },
    dig() { this.burst(0.07, 'bandpass', 700 + Math.random() * 400, 0.35); },
    place() { this.burst(0.06, 'lowpass', 900, 0.45); },
    hurt() { this.tone(220, 0.18, 'square', 0.12, 0, 110); },
    beep(f) { this.tone(f || 1200, 0.12, 'sine', 0.25); },
    alarm() { this.tone(880, 0.22, 'square', 0.08); this.tone(660, 0.22, 'square', 0.08, this.ctx ? this.ctx.currentTime + 0.25 : 0); },
    boom(size) {
      if (!this.ok()) return;
      const dur = 0.8 + size * 3.5;
      this.burst(dur, 'lowpass', 900 * (1 - size * 0.5), 1.0, 0, 60);
      this.tone(70, dur * 0.8, 'sine', 0.8 * size + 0.3, 0, 25);
      if (size > 0.6) this.burst(dur * 1.6, 'lowpass', 200, 0.6, this.ctx.currentTime + 0.4, 40);
    },
  });

  /* ---------- визуальные эффекты ---------- */
  const FX = (AR.FX = {
    scene: null, list: [], sprite: null, sphere: null, ring: null,
    init(scene) {
      this.scene = scene;
      const c = document.createElement('canvas'); c.width = c.height = 32;
      const x = c.getContext('2d'), g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
      g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.5, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g; x.fillRect(0, 0, 32, 32);
      this.sprite = new THREE.CanvasTexture(c);
      this.sphere = new THREE.SphereGeometry(1, 20, 14);
      this.ring = new THREE.RingGeometry(0.9, 1, 64);
      this.ring.rotateX(-Math.PI / 2);
    },
    update(dt) { this.list = this.list.filter((e) => e(dt)); },
    fireball(x, y, z, R, life) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xfff2c0, transparent: true, fog: false, depthWrite: false });
      const m = new THREE.Mesh(this.sphere, mat);
      m.position.set(x, y, z); this.scene.add(m);
      let t = 0;
      this.list.push((dt) => {
        t += dt;
        const k = t / life;
        m.scale.setScalar(R * Math.min(1, Math.sqrt(t / (life * 0.25))) + 0.01);
        mat.color.setRGB(1, clamp(0.95 - 0.7 * k, 0, 1), clamp(0.75 - 0.9 * k, 0, 1));
        mat.opacity = clamp(1 - k * k, 0, 1);
        if (k >= 1) { this.scene.remove(m); mat.dispose(); return false; }
        return true;
      });
    },
    shock(x, y, z, maxR, speed) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, fog: false, depthWrite: false, side: THREE.DoubleSide });
      const m = new THREE.Mesh(this.ring, mat);
      m.position.set(x, y, z); this.scene.add(m);
      let r = 1;
      this.list.push((dt) => {
        r += speed * dt;
        m.scale.setScalar(r);
        mat.opacity = 0.8 * (1 - r / maxR);
        if (r >= maxR) { this.scene.remove(m); mat.dispose(); return false; }
        return true;
      });
    },
    smoke(x, y, z, n, spread, life) {
      const geo = new THREE.BufferGeometry(), pos = new Float32Array(n * 3), col = new Float32Array(n * 3), vel = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
        const a = Math.random() * Math.PI * 2, e = Math.random() * 1.2 - 0.2, s = spread * (0.4 + Math.random());
        vel[i * 3] = Math.cos(a) * Math.cos(e) * s; vel[i * 3 + 1] = Math.sin(e) * s + 1; vel[i * 3 + 2] = Math.sin(a) * Math.cos(e) * s;
        const g = 0.3 + Math.random() * 0.3; col[i * 3] = g; col[i * 3 + 1] = g; col[i * 3 + 2] = g;
      }
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const mat = new THREE.PointsMaterial({ size: 2.2, map: this.sprite, vertexColors: true, transparent: true, depthWrite: false });
      const p = new THREE.Points(geo, mat); p.frustumCulled = false; this.scene.add(p);
      let t = 0;
      this.list.push((dt) => {
        t += dt;
        const drag = Math.exp(-dt * 2);
        for (let i = 0; i < n * 3; i++) { pos[i] += vel[i] * dt; vel[i] *= drag; }
        geo.attributes.position.needsUpdate = true;
        mat.opacity = clamp(1 - t / life, 0, 1);
        if (t >= life) { this.scene.remove(p); geo.dispose(); mat.dispose(); return false; }
        return true;
      });
    },
    /** Ядерный гриб: ножка, тороидальная «шапка» с вращением и кольцо пыли у земли. */
    mushroom(x, y, z, R) {
      const N = 1500, geo = new THREE.BufferGeometry(), pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
      const kind = new Uint8Array(N), a = new Float32Array(N), b = new Float32Array(N), c = new Float32Array(N);
      for (let i = 0; i < N; i++) {
        const r = Math.random();
        kind[i] = r < 0.3 ? 0 : r < 0.85 ? 1 : 2;
        a[i] = Math.random() * Math.PI * 2; b[i] = Math.random(); c[i] = Math.random() * Math.PI * 2;
      }
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const mat = new THREE.PointsMaterial({ size: R * 0.5, map: this.sprite, vertexColors: true, transparent: true, depthWrite: false, fog: false });
      const p = new THREE.Points(geo, mat); p.frustumCulled = false; this.scene.add(p);
      const life = 70, H = R * 3.2;
      let t = 0;
      this.list.push((dt) => {
        t += dt;
        const rise = Math.min(1, t / 14), capY = y + R * 0.6 + H * (1 - (1 - rise) * (1 - rise));
        const capR = R * (0.5 + 0.8 * rise), tube = R * (0.35 + 0.35 * rise);
        for (let i = 0; i < N; i++) {
          let px, py, pz;
          if (kind[i] === 0) {
            const h = b[i], rr = R * 0.22 * (0.7 + 0.3 * Math.sin(c[i] + t)) * (1 + (1 - h) * 0.7), an = a[i] + t * 0.3;
            px = x + Math.cos(an) * rr; pz = z + Math.sin(an) * rr; py = y + (capY - y) * h;
          } else if (kind[i] === 1) {
            const th = a[i] + t * 0.05, ph = c[i] + t * 0.5, k = 0.45 + b[i] * 0.55, ring = capR + tube * Math.cos(ph) * k;
            px = x + Math.cos(th) * ring; pz = z + Math.sin(th) * ring; py = capY + tube * Math.sin(ph) * 0.75 * k;
          } else {
            const rr = (R * 0.8 + Math.min(t * 9, R * 2.4)) * (0.75 + 0.5 * b[i]);
            px = x + Math.cos(a[i]) * rr; pz = z + Math.sin(a[i]) * rr; py = y + b[i] * R * 0.25;
          }
          pos[i * 3] = px; pos[i * 3 + 1] = py; pos[i * 3 + 2] = pz;
          const hot = clamp(1 - t / (kind[i] === 2 ? 3 : 9) - b[i] * 0.3, 0, 1), sm = 0.32 + 0.22 * b[i];
          col[i * 3] = sm + (1 - sm) * hot; col[i * 3 + 1] = sm + (0.5 - sm) * hot; col[i * 3 + 2] = sm * (1 - hot) + 0.1 * hot;
        }
        geo.attributes.position.needsUpdate = true;
        geo.attributes.color.needsUpdate = true;
        mat.opacity = t > life - 20 ? clamp((life - t) / 20, 0, 1) : 1;
        if (t >= life) { this.scene.remove(p); geo.dispose(); mat.dispose(); return false; }
        return true;
      });
    },
  });

  /* ---------- взрывы ---------- */
  function fallout(game, xi, yi, zi, R) {
    const W = game.world, RF = Math.round(R * 1.9);
    for (let dz = -RF; dz <= RF; dz++) for (let dx = -RF; dx <= RF; dx++) {
      const d = Math.hypot(dx, dz);
      if (d > RF) continue;
      const wx = xi + dx, wz = zi + dz;
      if (!W.isLoaded(wx, wz)) continue;
      let top = -1;
      for (let y = CH - 1; y > 0; y--) {
        const b = W.getBlock(wx, y, wz);
        if (!b) continue;
        if ((b === B.LOG || b === B.LEAVES) && d < RF * 0.85) { W.setBlockFast(wx, y, wz, 0); continue; }
        top = y; break;
      }
      if (top < 1 || top >= CH - 1) continue;
      const tb = W.getBlock(wx, top, wz);
      if (tb === B.WATER) continue;
      if (d < R * 1.5 && (tb === B.GRASS || tb === B.DIRT || tb === B.SAND)) W.setBlockFast(wx, top, wz, B.SCORCH);
      if (AR.hash3(wx, top, wz, 991) < 0.05 + 0.5 * (1 - d / RF)) W.setBlockFast(wx, top + 1, wz, B.FALLOUT);
    }
  }

  /** Взрыв: kind = 'tnt' | 'nuke' | 'meltdown'. Блоки снимаются пачкой, чанки перестраиваются постепенно. */
  AR.explode = function (game, x, y, z, R, kind) {
    const W = game.world, nuclear = kind !== 'tnt';
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), Rm = Math.ceil(R + 1), R2 = (R + 1) * (R + 1);
    const chain = [];
    for (let dy = -Rm; dy <= Rm; dy++) {
      const yy = yi + dy;
      if (yy <= 0 || yy >= CH) continue;
      for (let dz = -Rm; dz <= Rm; dz++) for (let dx = -Rm; dx <= Rm; dx++) {
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > R2) continue;
        const xx = xi + dx, zz = zi + dz, rr = R + (AR.hash3(xx, yy, zz, 77) - 0.5) * 1.6;
        if (d2 > rr * rr) continue;
        if (!W.isLoaded(xx, zz)) continue;
        const b = W.getBlock(xx, yy, zz);
        if (!b || b === B.BEDROCK) continue;
        if (!nuclear && (b === B.CONCRETE || b === B.LEADBLK || b === B.REACTOR || b === B.WATER)) continue;
        if ((b === B.TNT || b === B.NUKE) && !(dx === 0 && dy === 0 && dz === 0)) chain.push([xx, yy, zz, b]);
        if (BLOCKS[b].machine) M.remove(xx, yy, zz);
        W.setBlockFast(xx, yy, zz, 0);
      }
    }
    if (nuclear) fallout(game, xi, yi, zi, R);
    W.flushTouched();
    chain.forEach((c) => game.ignite(c[0], c[1], c[2], 0.3 + Math.random() * 0.9, c[3], true));

    const p = game.player.pos, d = Math.hypot(p.x - x, p.y + 0.9 - y, p.z - z);
    if (nuclear) {
      FX.fireball(x, y, z, R * 0.9, 9);
      FX.shock(x, y + 1, z, R * 5, 45);
      FX.mushroom(x, y, z, R);
      Rad.zones.push({ x, y, z, r: R * 2.6, s: kind === 'nuke' ? 9 : 5 });
      Sound.boom(Math.min(1, R / 22));
      game.flash(clamp(1.6 - d / (R * 8), 0.25, 1));
      game.shake(clamp(2.5 - d / (R * 3), 0.3, 2.5));
      game.addDose(700 * clamp(1 - d / (R * 5), 0, 1));
    } else {
      FX.fireball(x, y, z, R, 0.7);
      FX.smoke(x, y, z, 40, R * 2.5, 3);
      Sound.boom(0.15 + R / 30);
      if (d < R * 6) game.flash(0.18);
      game.shake(clamp(1 - d / (R * 6), 0, 1));
    }
    const lethal = R * (nuclear ? 1.5 : 1.1), reach = R * (nuclear ? 3.5 : 2.6);
    if (d < lethal) game.hurt(999, nuclear ? 'ядерный взрыв' : 'взрыв');
    else if (d < reach) {
      const k = 1 - (d - lethal) / (reach - lethal);
      game.hurt(Math.ceil(k * (nuclear ? 16 : 10)), nuclear ? 'ударная волна' : 'взрыв');
      const s = k * (nuclear ? 22 : 12) / Math.max(d, 0.1);
      game.knock((p.x - x) * s, 4 + k * 6, (p.z - z) * s);
    }
  };
})();
