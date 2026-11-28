/* GPU Drift 3D — дрифт-игра с гаражом на Three.js (r160, лежит рядом: three.min.js).
   Физика плоская (x, y на арене), но всё рисуется в 3D: закат с отражениями в лаке, тени, фары, неон,
   следы шин, дым, подвеска (крен и клевки), 3D-модели кузовов, колёс и винтов летающей машины.
   Управление: W/S газ и тормоз, A/D руль, Пробел — ручник (дрифт), Shift — нитро, E — взлёт/посадка
   (нужен «Модуль полёта»), R — сброс, G — гараж. Машина сохраняется в localStorage. */
(() => {
  'use strict';
  const THREE = window.THREE;

  const $ = (id) => document.getElementById(id);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const angDiff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
  const STORE = 'gpu-drift-v1';
  const HALF = 2000;          // половина площадки дрифта (игровые пиксели)
  const FENCE_PX = 3000 * 14.7;   // забор по кругу радиусом 3 км вокруг центра (игровые пиксели)
  const GW = window.GPUWorld, GP = window.GPUPlane;
  const CAR_R = 24;           // радиус столкновений машины
  const S = 1 / 14.7;         // метров в одном игровом пикселе
  const FLY_H = 5;            // высота полёта, м
  const KMH = S * 3.6;        // игровые пикс/с -> км/ч

  /* ---------- Кузова (размеры в метрах) и настройки машины ---------- */

  // lower — профиль нижней части кузова сбоку (x вдоль машины, y вверх), cabin — остекление, roof — окрашенная крыша
  const BODIES = {
    sedan: { name: 'Седан', L: 4.7, W: 1.85, smooth: true, hy: 0.7,
      lower: [[-2.35, .30], [-2.4, .62], [-2.25, .90], [-1.5, .96], [.9, .94], [1.75, .86], [2.28, .70], [2.4, .50], [2.32, .30]],
      cabin: [[-1.55, .9], [-1.05, 1.42], [.4, 1.44], [1.15, .92]], roof: [-1.0, .35, 1.44] },
    sport: { name: 'Спорткар', L: 4.5, W: 1.95, smooth: true, hy: 0.55,
      lower: [[-2.25, .26], [-2.3, .55], [-2.1, .80], [-1.2, .9], [.2, .86], [1.4, .66], [2.15, .5], [2.28, .36], [2.2, .26]],
      cabin: [[-1.2, .84], [-.55, 1.2], [.25, 1.22], [.95, .78]], roof: [-.6, .15, 1.22] },
    pickup: { name: 'Пикап', L: 5.3, W: 2.0, smooth: false, hy: 0.88,
      lower: [[-2.65, .38], [-2.65, 1.12], [.1, 1.12], [.1, 1.16], [2.1, 1.02], [2.62, .74], [2.65, .5], [2.6, .38]],
      cabin: [[-.35, 1.1], [.05, 1.9], [1.15, 1.9], [1.7, 1.14]], roof: [0, 1.1, 1.9], bed: [-2.55, -.45, 1.13] },
    electro: { name: 'Электрокар', L: 4.9, W: 1.95, smooth: true, hy: 0.68, glassRoof: true,
      lower: [[-2.45, .3], [-2.48, .66], [-2.25, .94], [-1.2, .98], [1.2, .9], [2.15, .74], [2.46, .5], [2.4, .3]],
      cabin: [[-2.0, .94], [-1.15, 1.44], [.1, 1.48], [.95, 1.4], [1.5, .94]] },
    cyber: { name: 'Кибертрак', L: 5.6, W: 2.0, smooth: false, steel: true, hy: 0.95, glassRoof: true, bar: true,
      lower: [[-2.8, .4], [-2.8, 1.45], [.2, 1.8], [2.8, .85], [2.8, .4]],
      cabin: [[-1.9, 1.6], [0, 1.83], [1.25, 1.36], [1.0, 1.3], [-1.8, 1.5]] },
  };

  const DEFAULT = {
    name: 'Моя тачка', body: 'sport', color: '#e11d48', wheelColor: '#e5e7eb', wheelSize: 1, spoiler: 'wing',
    neon: true, neonColor: '#22d3ee', power: 6, grip: 5, slide: 6, fly: false,
    vehicle: 'car', plane: 'a320', livery: '#0a3d91', tail: '#0a3d91', airline: 'SKY AIR',
  };
  const PRESETS = {
    drift:  { name: 'Дрифт-кар', body: 'sport', color: '#f97316', wheelColor: '#e5e7eb', wheelSize: 1.1, spoiler: 'wing', neon: true, neonColor: '#a855f7', power: 8, grip: 4, slide: 9, fly: false },
    tesla:  { name: 'Летающая Тесла', body: 'electro', color: '#f1f5f9', wheelColor: '#94a3b8', wheelSize: 1, spoiler: 'none', neon: true, neonColor: '#38bdf8', power: 9, grip: 6, slide: 5, fly: true },
    pickup: { name: 'Пикап', body: 'pickup', color: '#16a34a', wheelColor: '#111827', wheelSize: 1.25, spoiler: 'none', neon: false, neonColor: '#22d3ee', power: 6, grip: 6, slide: 6, fly: false },
    cyber:  { name: 'Кибертрак', body: 'cyber', color: '#9ca3af', wheelColor: '#e5e7eb', wheelSize: 1.15, spoiler: 'none', neon: true, neonColor: '#f43f5e', power: 8, grip: 5, slide: 7, fly: true },
    a320:    { vehicle: 'plane', plane: 'a320', name: 'Airbus A320', livery: '#ffffff', tail: '#ffffff', airline: '' },
    b737:    { vehicle: 'plane', plane: 'b737', name: 'Boeing 737', livery: '#e8590c', tail: '#1c3d5a', airline: 'ORANGE JET' },
    cessna:  { vehicle: 'plane', plane: 'cessna', name: 'Cessna 172', livery: '#c92a2a', tail: '#c92a2a', airline: 'CESSNA' },
    fighter: { vehicle: 'plane', plane: 'fighter', name: 'Истребитель', livery: '#6b7280', tail: '#374151', airline: '' },
  };

  const hex = (v, d) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : d);
  const num = (v, a, b, d) => { v = Number(v); return Number.isFinite(v) ? clamp(v, a, b) : d; };

  /** Любые данные (localStorage, поля формы) приводим к безопасной настройке машины. */
  function sanitize(raw) {
    const o = raw && typeof raw === 'object' ? raw : {};
    const name = typeof o.name === 'string' ? o.name.replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, 24) : '';
    return {
      name: name || DEFAULT.name,
      body: has(BODIES, o.body) ? o.body : DEFAULT.body,
      color: hex(o.color, DEFAULT.color),
      wheelColor: hex(o.wheelColor, DEFAULT.wheelColor),
      wheelSize: Math.round(num(o.wheelSize, 0.8, 1.3, 1) * 20) / 20,
      spoiler: ['none', 'low', 'wing'].includes(o.spoiler) ? o.spoiler : DEFAULT.spoiler,
      neon: o.neon === true,
      neonColor: hex(o.neonColor, DEFAULT.neonColor),
      power: Math.round(num(o.power, 1, 10, 6)),
      grip: Math.round(num(o.grip, 1, 10, 5)),
      slide: Math.round(num(o.slide, 1, 10, 6)),
      fly: o.fly === true,
      vehicle: o.vehicle === 'plane' ? 'plane' : 'car',
      plane: ['a320', 'b737', 'cessna', 'fighter'].includes(o.plane) ? o.plane : DEFAULT.plane,
      livery: hex(o.livery, DEFAULT.livery),
      tail: hex(o.tail, DEFAULT.tail),
      airline: typeof o.airline === 'string' ? o.airline.replace(/[^A-Za-z0-9 \-А-Яа-я]/g, '').trim().slice(0, 14) : DEFAULT.airline,
    };
  }

  const storeGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  const storeSet = (k, v) => { try { localStorage.setItem(k, v); } catch { /* хранилище недоступно */ } };

  let cfg = DEFAULT;
  try { cfg = sanitize(JSON.parse(storeGet(STORE) || 'null') || DEFAULT); } catch { cfg = sanitize(DEFAULT); }
  let best = Math.max(0, Math.trunc(Number(storeGet(STORE + '-best')) || 0));

  /** Характеристики из ползунков: максимальная скорость и разгон (игровые пикс/с). */
  const statsOf = (c) => ({ top: 380 + c.power * 45, acc: 330 + c.power * 60 });

  /* ---------- Мир (логика) ---------- */

  const mkCone = (x, y) => ({ x, y, hx: x, hy: y, vx: 0, vy: 0, knocked: false, yaw: Math.random() * 6.28 });
  function buildWorld() {
    const cones = [];
    for (let i = 0; i < 12; i++) cones.push(mkCone(-600 + i * 110, -700 + (i % 2 ? 50 : -50))); // слалом
    for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; cones.push(mkCone(Math.cos(a) * 420, Math.sin(a) * 420)); } // круг
    const pillars = [
      { x: 700, y: -300, r: 70, h: 11 }, { x: -800, y: 450, r: 90, h: 14 }, { x: 0, y: -1100, r: 60, h: 9 },
      { x: 1300, y: 900, r: 80, h: 12 }, { x: -1400, y: -900, r: 70, h: 10 }, { x: 350, y: 1300, r: 65, h: 8 }, { x: -300, y: 1000, r: 55, h: 13 },
    ];
    const ring = (x, y) => ({ x, y, r: 62, taken: 0 });
    const rings = [ring(900, 0), ring(900, 700), ring(0, 900), ring(-900, 600), ring(-1000, -200), ring(-600, -1200), ring(600, -1100), ring(1300, -400)];
    return { cones, pillars, rings };
  }
  const world = buildWorld();

  const car = { x: 0, y: 0, a: -Math.PI / 2, vx: 0, vy: 0, w: 0, z: 0, flying: false, steer: 0, nitro: 1, brake: false, vF: 0, accelF: 0 };
  const drift = { t: 0, chain: 0, idle: 0 };
  let score = 0, shake = 0, msg = { text: '', cls: '', ttl: 0 }, clock = 0;
  const parts = [];       // дым и огонь (в игровых пикселях)
  let lastMarkL = null, lastMarkR = null;

  function resetCar() {
    Object.assign(car, { x: 0, y: 40, a: -Math.PI / 2, vx: 0, vy: 0, w: 0, z: 0, flying: false, steer: 0, nitro: 1, brake: false, vF: 0, accelF: 0 });
    Object.assign(drift, { t: 0, chain: 0, idle: 0 });
    for (const k of world.cones) Object.assign(k, { x: k.hx, y: k.hy, vx: 0, vy: 0, knocked: false });
    clearMarks(); parts.length = 0; lastMarkL = lastMarkR = null;
  }

  /* ---------- Ввод ---------- */

  const down = new Set();
  const K = { up: false, down: false, left: false, right: false, hb: false, boost: false };
  const CODE = {
    ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
    Space: 'hb', ShiftLeft: 'boost', ShiftRight: 'boost',
  };
  // клавиши самолёта (когда в гараже выбран «Самолёт»)
  const PK = { pitchUp: false, pitchDown: false, rollL: false, rollR: false, yawL: false, yawR: false, thrUp: false, thrDn: false, brake: false, spoil: false, reverse: false, trimUp: false, trimDn: false };
  const PCODE = {
    KeyS: 'pitchUp', ArrowDown: 'pitchUp', KeyW: 'pitchDown', ArrowUp: 'pitchDown', KeyA: 'rollL', ArrowLeft: 'rollL', KeyD: 'rollR', ArrowRight: 'rollR',
    KeyQ: 'yawL', KeyE: 'yawR', ShiftLeft: 'thrUp', ShiftRight: 'thrUp', KeyC: 'thrDn', Space: 'brake', KeyB: 'spoil', KeyH: 'reverse', KeyT: 'trimUp', KeyY: 'trimDn',
  };
  function recomputeKeys() {
    for (const k of Object.keys(K)) K[k] = false;
    for (const k of Object.keys(PK)) PK[k] = false;
    for (const c of down) { if (CODE[c]) K[CODE[c]] = true; if (PCODE[c]) PK[PCODE[c]] = true; }
  }


  let mode = 'garage';     // 'garage' — пауза, 'drive' — игра
  const typing = (e) => /^(INPUT|SELECT|TEXTAREA)$/.test((e.target && e.target.tagName) || '');

  document.addEventListener('keydown', (e) => {
    if (e.code === 'Escape') { toggleGarage(); return; }
    if (typing(e)) return;
    if (e.code === 'KeyG') { toggleGarage(); return; }
    if (mode !== 'drive') return;
    const plane = isPlane();
    if ((plane ? PCODE : CODE)[e.code]) { e.preventDefault(); down.add(e.code); recomputeKeys(); }
    if (e.repeat) return;
    if (plane) {
      if (e.code === 'KeyP') { GP.toggleAP(pst); return; }
      if (e.code === 'KeyM') { GP.toggleDirect(pst); return; }
      if (pst.ap) {   // с включённым автопилотом кнопки меняют цели
        const t = { KeyS: ['alt', 1], ArrowDown: ['alt', 1], KeyW: ['alt', -1], ArrowUp: ['alt', -1], KeyD: ['hdg', 1], ArrowRight: ['hdg', 1], KeyA: ['hdg', -1], ArrowLeft: ['hdg', -1], ShiftLeft: ['spd', 1], ShiftRight: ['spd', 1], KeyC: ['spd', -1] }[e.code];
        if (t) { GP.apAdjust(pst, t[0], t[1]); return; }
      }
      if (e.code === 'KeyF') GP.toggleFlaps(pst);
      else if (e.code === 'KeyX') GP.toggleGear(pst);
      else if (e.code === 'KeyN') { pst.lightsOn = !pst.lightsOn; GP.say(pst, pst.lightsOn ? 'Огни включены' : 'Огни выключены', 1.2); }
      else if (e.code === 'KeyV') { pview = pview === 'chase' ? 'cockpit' : 'chase'; applyView(); }
      else if (e.code === 'KeyR') { GP.reset(pst, GW); GP.resetCamera(); GP.say(pst, 'Возврат на полосу', 1.5); }
      return;
    }
    if (e.code === 'KeyE') toggleFly();
    if (e.code === 'KeyR') { resetCar(); say('Машина возвращена на старт', '', 1.2); }
  });
  document.addEventListener('keyup', (e) => { if (down.delete(e.code)) recomputeKeys(); });
  window.addEventListener('blur', () => { down.clear(); recomputeKeys(); });

  function toggleFly() {
    if (!cfg.fly) return say('Сначала включите «Модуль полёта» в гараже (G)', 'bad', 2);
    car.flying = !car.flying;
    say(car.flying ? 'Взлёт! Пролетайте сквозь кольца' : 'Посадка', 'good', 1.2);
  }

  /* ---------- Физика ---------- */

  function say(text, cls = '', ttl = 1.5) { msg = { text, cls, ttl }; }
  function crash(power) {
    if (power > 140) shake = Math.max(shake, Math.min(14, power / 45));
    if (power > 160 && drift.chain > 0) { drift.chain = 0; drift.t = 0; drift.idle = 0; say('Авария! Очки сгорели', 'bad', 1.6); }
  }
  function bank() {
    const got = Math.round(drift.chain);
    if (got > 0) {
      score += got;
      if (score > best) { best = score; storeSet(STORE + '-best', String(best)); }
      say(`+${got}`, 'good', 1.4);
    }
    drift.chain = 0; drift.t = 0; drift.idle = 0;
  }

  const sound = { drift: 0, speed: 0, boost: 0 };

  function step(dt) {
    const st = statsOf(cfg);
    const paved = !GW || GW.isPaved(car.x * S, car.y * S);
    const throttle = (K.up ? 1 : 0) - (K.down ? 1 : 0);
    const steerIn = (K.right ? 1 : 0) - (K.left ? 1 : 0);
    const air = car.z;
    car.z = clamp(car.z + (car.flying && cfg.fly ? 1 : -1) * dt * 1.4, 0, 1);
    if (!cfg.fly) car.flying = false;

    // руль: скорость поворота падает на высокой скорости; на ручнике машину сильнее «крутит»
    let speed = Math.hypot(car.vx, car.vy);
    const fx0 = Math.cos(car.a), fy0 = Math.sin(car.a);
    const vF0 = car.vx * fx0 + car.vy * fy0;
    const dir = vF0 >= -10 ? 1 : -1;
    let yaw = steerIn * (2.9 / (1 + speed / 600)) * clamp(speed / 160, 0, 1) * dir;
    if (K.hb && speed > 80) yaw = steerIn * 3.6 * clamp(speed / 180, 0, 1);
    car.w += (yaw - car.w) * (1 - Math.exp(-(air > 0.5 ? 8 : 12) * dt));
    car.a += car.w * dt;
    car.steer += (steerIn - car.steer) * (1 - Math.exp(-14 * dt));

    // скорость в осях машины: вперёд / вправо
    const fx = Math.cos(car.a), fy = Math.sin(car.a);
    let vF = car.vx * fx + car.vy * fy;
    let vR = -car.vx * fy + car.vy * fx;
    speed = Math.hypot(car.vx, car.vy);
    const slip = speed > 1 ? Math.abs(vR) / speed : 0;

    const boosting = K.boost && car.nitro > 0.02 && (throttle > 0 || air > 0.5);
    const top = st.top * (1 + 0.25 * air) * (boosting ? 1.35 : 1);
    const acc = st.acc * (1 + 0.3 * air) * (boosting ? 1.9 : 1);
    if (throttle > 0 || boosting) vF += acc * dt * (throttle > 0 ? throttle : 1);
    else if (throttle < 0) vF -= (vF > 20 ? 1700 : acc * 0.5) * dt;
    else vF *= Math.exp(-(0.35 - 0.2 * air) * dt);
    vF -= vF * (acc / top) * dt;                     // сопротивление: предел скорости = top
    if (K.hb) vF *= Math.exp(-0.25 * dt);
    if (!paved && air < 0.3) vF -= vF * 0.22 * dt;
    car.nitro = clamp(car.nitro + (boosting ? -0.45 : 0.12) * dt, 0, 1);
    car.brake = throttle < 0 && vF > 20 || (K.hb && speed > 60);

    // сцепление: на ручнике почти нет, при сильном повороте на скорости зависит от «склонности к заносу»
    let grip = 3 + cfg.grip * 1.7;
    if (K.hb) grip = 0.5 + (10 - cfg.slide) * 0.3;
    else if (throttle > 0 && speed > 170 && (slip > 0.18 || Math.abs(steerIn) > 0.6)) grip *= 0.32 + (10 - cfg.slide) * 0.045;
    if (!paved) grip *= 0.62;                       // на траве сцепление хуже
    grip = lerp(grip, 1.3, air);
    // боковая скорость гасится сцеплением; в заносе часть её переходит в продольную, и дрифт не «съедает» разгон
    const lost = vR * (1 - Math.exp(-grip * dt));
    vR -= lost;
    if (grip < 4 && air < 0.3) vF += Math.abs(lost) * 0.7 * (vF >= 0 ? 1 : -1);

    car.accelF = lerp(car.accelF, (vF - car.vF) / Math.max(dt, 1e-4), 1 - Math.exp(-8 * dt));
    car.vF = vF;
    car.vx = fx * vF - fy * vR;
    car.vy = fy * vF + fx * vR;
    car.x += car.vx * dt;
    car.y += car.vy * dt;
    speed = Math.hypot(car.vx, car.vy);

    // дрифт: очки идут, пока машину «ведёт боком»
    const drifting = air < 0.3 && speed > 150 && slip > 0.25;
    if (drifting) {
      drift.t += dt; drift.idle = 0;
      drift.chain += dt * speed * slip * 0.8 * (1 + Math.floor(drift.t / 2));
    } else if (drift.chain > 0) {
      drift.idle += dt;
      if (drift.idle > 0.7) bank();
    }

    // столкновения (в воздухе колонны и конусы не мешают)
    if (car.z < 0.5) {
      for (const p of world.pillars) {
        const dx = car.x - p.x, dy = car.y - p.y, d = Math.hypot(dx, dy) || 1, min = p.r + CAR_R;
        if (d < min) {
          const nx = dx / d, ny = dy / d, vn = car.vx * nx + car.vy * ny;
          car.x += nx * (min - d); car.y += ny * (min - d);
          if (vn < 0) { car.vx -= 1.4 * vn * nx; car.vy -= 1.4 * vn * ny; car.vx *= 0.9; car.vy *= 0.9; crash(-vn); }
        }
      }
      for (const k of world.cones) {
        const dx = k.x - car.x, dy = k.y - car.y, d = Math.hypot(dx, dy) || 1;
        if (d < CAR_R + 9) {
          if (!k.knocked) { k.knocked = true; score += 10; }
          k.vx = car.vx * 0.9 + (dx / d) * 220; k.vy = car.vy * 0.9 + (dy / d) * 220;
        }
      }
    }
    for (const k of world.cones) {
      if (Math.abs(k.vx) + Math.abs(k.vy) < 4) { k.vx = k.vy = 0; continue; }
      k.x += k.vx * dt; k.y += k.vy * dt; k.yaw += dt * 6;
      const f = Math.exp(-2.5 * dt); k.vx *= f; k.vy *= f;
    }
    // кольца в небе
    for (const r of world.rings) {
      if (r.taken > 0) { r.taken -= dt; continue; }
      if (car.z > 0.6 && Math.hypot(car.x - r.x, car.y - r.y) < r.r) {
        r.taken = 15; score += 500; if (score > best) { best = score; storeSet(STORE + '-best', String(best)); }
        say('Кольцо! +500', 'good', 1.3);
        for (let i = 0; i < 26; i++) { const a = Math.random() * 6.28, v = 80 + Math.random() * 200; parts.push({ x: r.x, y: r.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.9, size: 7 + Math.random() * 6, smoke: false, fly: true, violet: true }); }
      }
    }
    // забор по кругу радиусом 3 км
    const dc = Math.hypot(car.x, car.y), lim = FENCE_PX - CAR_R;
    if (dc > lim) { const nx = car.x / dc, ny = car.y / dc, vn = car.vx * nx + car.vy * ny; car.x = nx * lim; car.y = ny * lim; if (vn > 0) { car.vx -= 1.4 * vn * nx; car.vy -= 1.4 * vn * ny; crash(vn); } }

    // следы шин, дым, огонь нитро
    const rx = car.x - fx * 20, ry = car.y - fy * 20, sx = -fy * 11, sy = fx * 11;
    if ((drifting || (K.hb && speed > 80)) && car.z < 0.2) {
      const l = [rx - sx, ry - sy], r = [rx + sx, ry + sy];
      if (lastMarkL && paved) { addMark(lastMarkL[0] * S, lastMarkL[1] * S, l[0] * S, l[1] * S); addMark(lastMarkR[0] * S, lastMarkR[1] * S, r[0] * S, r[1] * S); }
      lastMarkL = l; lastMarkR = r;
      if (parts.length < 260) for (const q of [l, r]) parts.push({ x: q[0], y: q[1], vx: (Math.random() - 0.5) * 40 - car.vx * 0.1, vy: (Math.random() - 0.5) * 40 - car.vy * 0.1, life: 1, size: 8 + Math.random() * 8, smoke: true, dust: !paved });
    } else { lastMarkL = lastMarkR = null; }
    if (boosting && parts.length < 300) parts.push({ x: car.x - fx * 38, y: car.y - fy * 38, vx: -fx * 160 + (Math.random() - 0.5) * 60, vy: -fy * 160 + (Math.random() - 0.5) * 60, life: 0.5, size: 6 + Math.random() * 5, smoke: false });
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i]; p.life -= dt * (p.smoke ? 0.9 : 2.2); p.x += p.vx * dt; p.y += p.vy * dt; p.size += dt * (p.smoke ? 14 : -6);
      if (p.life <= 0) parts.splice(i, 1);
    }

    sound.drift = drifting || (K.hb && speed > 100 && air < 0.2) ? clamp(speed / 500, 0.2, 1) : 0;
    sound.speed = speed; sound.boost = boosting ? 1 : 0;
    shake *= Math.exp(-6 * dt);
    clock += dt;
    if (msg.ttl > 0) msg.ttl -= dt;
  }

  /* ====================================================================
     3D: сцена, материалы, машина
     ==================================================================== */

  const SUN = (() => { const v = { x: -0.5, y: 0.24, z: -0.8 }, l = Math.hypot(v.x, v.y, v.z); return { x: v.x / l, y: v.y / l, z: v.z / l }; })();
  let renderer = null, scene = null, camera = null, sun = null, hemi = null, headL = null, ready = false;
  let carObj = null;                       // собранная машина в основной сцене
  let marksMesh = null, markPos = null, markN = 0, markHead = 0;
  const MAXQ = 3500;
  const coneMeshes = [], ringMeshes = [], spritePool = [];
  const cam = { yaw: -Math.PI / 2, orbit: 0 };

  /* --- Текстуры, нарисованные кодом --- */

  function mkCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

  /** Небо (эквидистантная развёртка): фон и источник отражений для лака; T — настройки времени суток. */
  function skyTexture(T) {
    const W = 1024, H = 512, c = mkCanvas(W, H), g = c.getContext('2d');
    const sky = g.createLinearGradient(0, 0, 0, H / 2);
    T.sky.forEach((col, i) => sky.addColorStop([0, 0.42, 0.72, 1][i], col));
    g.fillStyle = sky; g.fillRect(0, 0, W, H / 2);
    const gr = g.createLinearGradient(0, H / 2, 0, H); gr.addColorStop(0, T.ground[0]); gr.addColorStop(1, T.ground[1]);
    g.fillStyle = gr; g.fillRect(0, H / 2, W, H / 2);
    if (T.stars) for (let i = 0; i < 800; i++) { g.fillStyle = `rgba(255,255,255,${0.25 + Math.random() * 0.75})`; g.fillRect(Math.random() * W, Math.random() * (H / 2 - 24), 1.3, 1.3); }
    const sx = (Math.atan2(SUN.z, SUN.x) / (Math.PI * 2) + 0.5) * W, sy = (0.5 - Math.asin(SUN.y) / Math.PI) * H;
    const rings = T.stars ? [[90, 0.25], [40, 0.5], [14, 0.9]] : [[170, 0.35], [80, 0.55], [30, 0.95]], rgb = T.stars ? '190,208,255' : '255,236,190';
    for (const [r, a] of rings) { const rg = g.createRadialGradient(sx, sy, 0, sx, sy, r); rg.addColorStop(0, `rgba(${rgb},${a})`); rg.addColorStop(1, `rgba(${rgb},0)`); g.fillStyle = rg; g.fillRect(sx - r, sy - r, r * 2, r * 2); }
    g.fillStyle = T.stars ? '#eef2ff' : '#fff6dc'; g.beginPath(); g.arc(sx, sy, T.stars ? 7 : 9, 0, 7); g.fill();
    // облака: мягкие вытянутые пятна
    for (let i = 0; i < 70; i++) {
      const x = Math.random() * W, y = 90 + Math.random() * 130, w = 40 + Math.random() * 130, h = 5 + Math.random() * 12;
      const cg = g.createRadialGradient(x, y, 0, x, y, w);
      const col = T.name === 'День' ? 'rgba(255,255,255,.55)' : T.stars ? 'rgba(60,72,110,.22)' : (y > 170 ? 'rgba(255,150,100,.34)' : 'rgba(120,130,190,.26)');
      cg.addColorStop(0, col); cg.addColorStop(1, 'rgba(255,255,255,0)');
      g.save(); g.translate(x, y); g.scale(1, h / w); g.translate(-x, -y); g.fillStyle = cg; g.beginPath(); g.arc(x, y, w, 0, 7); g.fill(); g.restore();
    }
    const t = new THREE.CanvasTexture(c);
    t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  /** Время суток: свет, небо, туман, экспозиция. */
  const TIMES = {
    dusk: { name: 'Закат', sun: [-0.5, 0.24, -0.8], color: 0xffb27a, power: 3.4, hemi: [0x7c93d6, 0x3b2a22, 0.7], fog: 0xb98163, exposure: 1.0, sky: ['#0a1633', '#2c3f78', '#c9694a', '#ffb36b'], ground: ['#4a362b', '#14100d'] },
    day: { name: 'День', sun: [-0.45, 0.78, -0.45], color: 0xfff3e0, power: 4.6, hemi: [0x9dbdea, 0xa8b6c6, 1.1], fog: 0xb9cfe6, exposure: 1.0, sky: ['#2f6fc4', '#6aa6e6', '#bcd8f2', '#e9f1f7'], ground: ['#6b5a45', '#2b241c'] },
    night: { name: 'Ночь', sun: [-0.4, 0.55, -0.7], color: 0x9db4ff, power: 0.55, hemi: [0x1c2a50, 0x07080c, 0.32], fog: 0x0a1020, exposure: 1.4, sky: ['#02040b', '#070d20', '#101a38', '#1b2a52'], ground: ['#0b0d12', '#030406'], stars: 1 },
  };
  let timeKey = ['dusk', 'day', 'night'].includes(storeGet(STORE + '-time')) ? storeGet(STORE + '-time') : 'dusk';
  function applyTime(key, silent) {
    const T = TIMES[key] || TIMES.dusk; timeKey = TIMES[key] ? key : 'dusk'; storeSet(STORE + '-time', timeKey);
    const l = Math.hypot(T.sun[0], T.sun[1], T.sun[2]); SUN.x = T.sun[0] / l; SUN.y = T.sun[1] / l; SUN.z = T.sun[2] / l;
    const oldBg = scene.background, oldEnv = scene.environment, sky = skyTexture(T);
    scene.background = sky; scene.environment = envFrom(renderer, sky);
    if (oldBg && oldBg.dispose) oldBg.dispose(); if (oldEnv && oldEnv.dispose) oldEnv.dispose();
    sun.color.setHex(T.color); sun.intensity = T.power;
    hemi.color.setHex(T.hemi[0]); hemi.groundColor.setHex(T.hemi[1]); hemi.intensity = T.hemi[2];
    scene.fog.color.setHex(T.fog); renderer.toneMappingExposure = T.exposure;
    if (pScene) { const po = pScene.environment; pScene.environment = envFrom(pr, sky); if (po && po.dispose) po.dispose(); }
    const b = $('btnTime'); if (b) b.textContent = timeKey === 'day' ? '☀️' : timeKey === 'night' ? '🌙' : '🌅';
    if (!silent) toast(T.name);
  }

  /** Асфальт: зерно, пятна, трещины. */
  function asphaltTexture() {
    const c = mkCanvas(512, 512), g = c.getContext('2d');
    g.fillStyle = '#3b3c40'; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 90; i++) { const x = Math.random() * 512, y = Math.random() * 512, r = 20 + Math.random() * 70, a = 0.03 + Math.random() * 0.05; g.fillStyle = Math.random() > 0.5 ? `rgba(0,0,0,${a})` : `rgba(255,255,255,${a * 0.7})`; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
    for (let i = 0; i < 9000; i++) { const v = 40 + Math.random() * 90 | 0; g.fillStyle = `rgba(${v},${v},${v + 4},${0.25 + Math.random() * 0.4})`; g.fillRect(Math.random() * 512, Math.random() * 512, 1 + Math.random() * 1.6, 1 + Math.random() * 1.6); }
    g.strokeStyle = 'rgba(10,10,12,.5)'; g.lineWidth = 1.2;
    for (let i = 0; i < 5; i++) { let x = Math.random() * 512, y = Math.random() * 512; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 9; k++) { x += (Math.random() - 0.5) * 60; y += (Math.random() - 0.3) * 40; g.lineTo(x, y); } g.stroke(); }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
  }

  /** Разметка арены: круг для дрифта, линия старта, шашки (1 пиксель = 13 см). */
  function markingTexture() {
    const N = 2048, c = mkCanvas(N, N), g = c.getContext('2d'), k = N / (HALF * 2);
    g.translate(N / 2, N / 2); g.scale(k, k);
    g.strokeStyle = 'rgba(250,215,70,.8)'; g.lineWidth = 10; g.setLineDash([60, 40]); g.beginPath(); g.arc(0, 0, 420, 0, 7); g.stroke();
    g.setLineDash([]); g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 12; g.beginPath(); g.moveTo(-110, 120); g.lineTo(110, 120); g.stroke();
    g.beginPath(); g.moveTo(-110, 200); g.lineTo(110, 200); g.stroke();
    for (const x of [-110, 110]) { g.beginPath(); g.moveTo(x, 120); g.lineTo(x, 200); g.stroke(); }
    g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 8; g.setLineDash([50, 70]);
    for (const r of [200, 700]) { g.beginPath(); g.arc(0, 0, r, 0, 7); g.stroke(); }
    g.setLineDash([]);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
  }

  function stripeTexture(a, b, n) {
    const c = mkCanvas(256, 64), g = c.getContext('2d');
    for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? b : a; g.fillRect((i * 256) / n, 0, 256 / n + 1, 64); }
    g.fillStyle = 'rgba(0,0,0,.18)'; for (let i = 0; i < 400; i++) g.fillRect(Math.random() * 256, Math.random() * 64, 2, 2);
    const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  function concreteTexture() {
    const c = mkCanvas(256, 256), g = c.getContext('2d');
    g.fillStyle = '#8a8d92'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2500; i++) { const v = 100 + Math.random() * 70 | 0; g.fillStyle = `rgba(${v},${v},${v + 3},.5)`; g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2); }
    g.fillStyle = 'rgba(40,35,30,.28)'; for (let y = 24; y < 256; y += 64) g.fillRect(0, y, 256, 3);
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  function glowTexture(inner = 'rgba(255,255,255,1)') {
    const c = mkCanvas(128, 128), g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, inner); r.addColorStop(0.35, inner.replace(/[\d.]+\)$/, '.35)')); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  let GLOW = null, PUFF = null;
  function puffTexture() {
    const c = mkCanvas(128, 128), g = c.getContext('2d');
    for (let i = 0; i < 9; i++) { const x = 64 + (Math.random() - 0.5) * 40, y = 64 + (Math.random() - 0.5) * 40, rr = 22 + Math.random() * 22; const r = g.createRadialGradient(x, y, 0, x, y, rr); r.addColorStop(0, 'rgba(255,255,255,.5)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }

  /* --- Машина --- */

  function shapeFrom(pts, smooth) {
    const v = pts.map(([x, y]) => new THREE.Vector2(x, y));
    return new THREE.Shape(smooth ? new THREE.SplineCurve(v).getPoints(70) : v);
  }
  /** Профиль → объём по ширине кузова (со скруглёнными рёбрами). */
  function extrude(pts, smooth, width, bevel) {
    const depth = Math.max(0.05, width - bevel * 2);
    const geo = new THREE.ExtrudeGeometry(shapeFrom(pts, smooth), {
      depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelOffset: -bevel * 0.8, bevelSegments: 4, curveSegments: 14,
    });
    geo.translate(0, 0, -depth / 2);
    return geo;
  }
  const mesh = (geo, mat, shadow = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = shadow; m.receiveShadow = true; return m; };

  function disposeObj(o) {
    o.traverse((c) => {
      if (c.geometry) c.geometry.dispose();
      if (c.material) (Array.isArray(c.material) ? c.material : [c.material]).forEach((m) => m.dispose());
    });
  }

  /** Собирает 3D-машину по настройкам гаража. opt.lights=false — без фар и неонового света (предпросмотр). */
  function buildCar(c, opt = {}) {
    const B = BODIES[c.body], L = B.L, W = B.W;
    const root = new THREE.Group(), tilt = new THREE.Group(); root.add(tilt);
    const paint = new THREE.MeshPhysicalMaterial({
      color: c.color, metalness: B.steel ? 0.85 : 0.55, roughness: B.steel ? 0.42 : 0.3,
      clearcoat: B.steel ? 0 : 1, clearcoatRoughness: 0.04, envMapIntensity: 1.3, flatShading: !!B.steel,
    });
    const glass = new THREE.MeshPhysicalMaterial({ color: 0x06090f, metalness: 0.9, roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.8 });
    const black = new THREE.MeshStandardMaterial({ color: 0x0c0c0e, roughness: 0.65, metalness: 0.25 });
    const carbon = new THREE.MeshStandardMaterial({ color: 0x15171c, roughness: 0.35, metalness: 0.6 });
    const arch = new THREE.MeshBasicMaterial({ color: 0x050506, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const headMat = new THREE.MeshStandardMaterial({ color: 0xfff6d8, emissive: 0xfff0c0, emissiveIntensity: 2.4, roughness: 0.2 });
    const tailMat = new THREE.MeshStandardMaterial({ color: 0x601010, emissive: 0xff1a1a, emissiveIntensity: 0.9, roughness: 0.3 });

    // кузов
    tilt.add(mesh(extrude(B.lower, B.smooth, W, 0.1), paint));
    const cabinW = W * (B.glassRoof ? 0.86 : 0.82);
    tilt.add(mesh(extrude(B.cabin, B.smooth && !B.steel, cabinW, 0.06), glass));
    if (B.roof && !B.glassRoof) {
      const [x0, x1, y] = B.roof;
      const roof = mesh(new THREE.BoxGeometry(x1 - x0, 0.05, cabinW * 0.88), paint); roof.position.set((x0 + x1) / 2, y + 0.015, 0); tilt.add(roof);
    }
    if (B.bed) { const [x0, x1, y] = B.bed; const bed = mesh(new THREE.BoxGeometry(x1 - x0, 0.03, W * 0.84), black); bed.position.set((x0 + x1) / 2, y + 0.01, 0); tilt.add(bed); }
    // нижний обвес, решётка, диффузор
    const skirt = mesh(new THREE.BoxGeometry(L * 0.7, 0.1, W + 0.02), black); skirt.position.set(0, 0.27, 0); tilt.add(skirt);
    const grille = mesh(new THREE.BoxGeometry(0.1, 0.2, W * 0.66), black); grille.position.set(L / 2 - 0.04, B.hy - 0.2, 0); tilt.add(grille);
    const diff = mesh(new THREE.BoxGeometry(0.12, 0.2, W * 0.7), black); diff.position.set(-L / 2 + 0.03, 0.4, 0); tilt.add(diff);
    // зеркала и линии дверей
    for (const sz of [-1, 1]) {
      const mir = mesh(new THREE.BoxGeometry(0.22, 0.12, 0.14), paint); mir.position.set(B.cabin[Math.floor(B.cabin.length / 2) - 1][0] + 0.5, B.hy + 0.34, sz * (W / 2 + 0.06)); tilt.add(mir);
      for (const lx of [-0.5, 0.45]) { const ln = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.5, 0.01), black); ln.position.set(lx, B.hy + 0.1, sz * (W / 2 + 0.003)); tilt.add(ln); }
    }
    // фары и стоп-сигналы
    const lights = { tail: tailMat, head: headMat };
    if (B.bar) {
      const hb = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, W * 0.9), headMat); hb.position.set(L / 2 - 0.02, B.hy + 0.05, 0); tilt.add(hb);
      const tb = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, W * 0.92), tailMat); tb.position.set(-L / 2 + 0.01, 1.28, 0); tilt.add(tb);
    } else {
      for (const sz of [-1, 1]) {
        const h = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.13, 0.42), headMat); h.position.set(L / 2 - 0.05, B.hy, sz * W * 0.32); tilt.add(h);
        const t = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 0.45), tailMat); t.position.set(-L / 2 + 0.04, B.hy + 0.02, sz * W * 0.3); tilt.add(t);
      }
    }
    // спойлер
    if (c.spoiler !== 'none') {
      const topY = B.lower.reduce((m, p) => Math.max(m, p[1]), 0);
      if (c.spoiler === 'low') { const lip = mesh(new THREE.BoxGeometry(0.28, 0.05, W * 0.86), carbon); lip.position.set(-L / 2 + 0.05, topY + 0.04, 0); tilt.add(lip); }
      else {
        const blade = mesh(new THREE.BoxGeometry(0.4, 0.04, W * 0.96), carbon); blade.position.set(-L / 2 - 0.12, topY + 0.4, 0); tilt.add(blade);
        const accent = mesh(new THREE.BoxGeometry(0.36, 0.045, W * 0.5), paint); accent.position.set(-L / 2 - 0.12, topY + 0.425, 0); tilt.add(accent);
        for (const sz of [-1, 1]) {
          const strut = mesh(new THREE.BoxGeometry(0.06, 0.4, 0.05), carbon); strut.position.set(-L / 2 - 0.05, topY + 0.2, sz * W * 0.3); tilt.add(strut);
          const plate = mesh(new THREE.BoxGeometry(0.46, 0.2, 0.03), carbon); plate.position.set(-L / 2 - 0.12, topY + 0.46, sz * W * 0.48); tilt.add(plate);
        }
      }
    }

    // колёса: шина, диск со спицами, тормозной диск; передние поворачиваются
    const R = 0.34 * c.wheelSize, TW = 0.27;
    const tireGeo = new THREE.CylinderGeometry(R, R, TW, 36), rimGeo = new THREE.CylinderGeometry(R * 0.68, R * 0.68, TW + 0.02, 28);
    const discGeo = new THREE.CylinderGeometry(R * 0.5, R * 0.5, TW - 0.06, 22), spokeGeo = new THREE.BoxGeometry(R * 1.25, 0.03, 0.04);
    const rubber = new THREE.MeshStandardMaterial({ color: 0x0a0a0b, roughness: 0.92, metalness: 0 });
    const rim = new THREE.MeshStandardMaterial({ color: c.wheelColor, metalness: 1, roughness: 0.22, envMapIntensity: 1.4 });
    const brake = new THREE.MeshStandardMaterial({ color: 0x777b80, metalness: 0.9, roughness: 0.4 });
    const wheels = [], fronts = [];
    for (const [wx, sz, front] of [[L * 0.31, 1, true], [L * 0.31, -1, true], [-L * 0.31, 1, false], [-L * 0.31, -1, false]]) {
      const pivot = new THREE.Group(), spin = new THREE.Group();
      pivot.position.set(wx, R, sz * (W / 2 - 0.02)); pivot.add(spin);
      const holder = new THREE.Group(); holder.rotation.x = Math.PI / 2; spin.add(holder);   // ось цилиндров вдоль ширины машины
      holder.add(mesh(tireGeo, rubber), mesh(rimGeo, rim), mesh(discGeo, brake, false));
      for (let i = 0; i < 5; i++) { const sp = mesh(spokeGeo, rim, false); sp.rotation.y = (i / 5) * Math.PI; sp.position.y = (TW + 0.02) / 2 + 0.002; holder.add(sp); }
      tilt.add(pivot); wheels.push({ pivot, spin, R }); if (front) fronts.push(pivot);
      const wellMesh = new THREE.Mesh(new THREE.CircleGeometry(R * 1.28, 28), arch);
      wellMesh.position.set(wx, R, sz * (W / 2 + 0.012)); if (sz < 0) wellMesh.rotation.y = Math.PI; tilt.add(wellMesh);
    }

    // винты летающей машины
    const rotors = new THREE.Group(); rotors.visible = false; tilt.add(rotors);
    const blades = [], discs = [];
    const bladeMat = new THREE.MeshStandardMaterial({ color: 0xdce8f2, metalness: 0.7, roughness: 0.3 });
    const discMat = new THREE.MeshBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const ringMat = new THREE.MeshStandardMaterial({ color: 0x1a2230, emissive: new THREE.Color(c.neonColor), emissiveIntensity: 1.6, metalness: 0.6, roughness: 0.3 });
    for (const [px, pz] of [[L * 0.33, -(W / 2 + 0.75)], [L * 0.33, W / 2 + 0.75], [-L * 0.33, -(W / 2 + 0.75)], [-L * 0.33, W / 2 + 0.75]]) {
      const pod = new THREE.Group(); pod.position.set(px, B.hy + 0.28, pz); rotors.add(pod);
      const arm = mesh(new THREE.BoxGeometry(0.1, 0.07, Math.abs(pz) - W / 2 + 0.1), carbon, false); arm.position.set(0, -0.02, -Math.sign(pz) * (Math.abs(pz) - W / 2 + 0.1) / 2 + 0); pod.add(arm);
      const hub = mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.14, 16), carbon, false); pod.add(hub);
      const ring = mesh(new THREE.TorusGeometry(0.5, 0.035, 10, 36), ringMat, false); ring.rotation.x = Math.PI / 2; pod.add(ring);
      const bl = new THREE.Group(); bl.position.y = 0.08;
      for (let i = 0; i < 2; i++) { const b = mesh(new THREE.BoxGeometry(0.95, 0.012, 0.075), bladeMat, false); b.rotation.y = i * Math.PI / 2; bl.add(b); }
      pod.add(bl); blades.push(bl);
      const d = new THREE.Mesh(new THREE.CircleGeometry(0.5, 28), discMat.clone()); d.rotation.x = -Math.PI / 2; d.position.y = 0.09; pod.add(d); discs.push(d);
    }

    // неон и фары
    let neon = null, glowPlane = null, spots = [];
    if (c.neon) {
      const col = new THREE.Color(c.neonColor);
      glowPlane = new THREE.Mesh(new THREE.PlaneGeometry(L * 1.5, W * 1.9), new THREE.MeshBasicMaterial({ map: GLOW, color: col, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
      glowPlane.rotation.x = -Math.PI / 2; glowPlane.position.y = 0.04; root.add(glowPlane);
      if (opt.lights !== false) { neon = new THREE.PointLight(col, 26, 9, 2); neon.position.set(0, 0.25, 0); root.add(neon); }
      const strip = new THREE.MeshBasicMaterial({ color: col });
      for (const sz of [-1, 1]) { const s = new THREE.Mesh(new THREE.BoxGeometry(L * 0.72, 0.03, 0.03), strip); s.position.set(0, 0.2, sz * (W / 2 - 0.03)); tilt.add(s); }
    }
    if (opt.lights !== false) {
      for (const sz of [-1, 1]) {
        const sp = new THREE.SpotLight(0xfff0d0, 260, 46, 0.46, 0.65, 1.6);
        sp.position.set(L / 2 - 0.1, B.hy + 0.05, sz * W * 0.3);
        sp.target.position.set(L / 2 + 14, 0, sz * W * 0.3);
        tilt.add(sp, sp.target); spots.push(sp);
      }
    }
    return { root, tilt, wheels, fronts, rotors, blades, discs, lights, neon, glowPlane, spots, R };
  }

  /** Обновляет позу машины: подвеска, колёса, винты, огни. */
  function poseCar(o, dt, t) {
    const z = car.z;
    o.root.position.set(car.x * S, z * FLY_H + Math.sin(t * 3) * 0.06 * z, car.y * S);
    o.root.rotation.y = -car.a;
    const speedN = clamp(Math.hypot(car.vx, car.vy) / 700, 0, 1.4);
    let pitch = clamp(car.accelF * 0.00004, -0.07, 0.07), roll = -clamp(car.w * speedN * 0.9, -1, 1) * 0.075;
    pitch = lerp(pitch, -speedN * 0.1 + Math.sin(t * 2.2) * 0.012, z);
    roll = lerp(roll, roll * 1.8 + Math.sin(t * 1.7) * 0.02, z);
    o.tilt.rotation.z = lerp(o.tilt.rotation.z, pitch, 1 - Math.exp(-9 * dt));
    o.tilt.rotation.x = lerp(o.tilt.rotation.x, roll, 1 - Math.exp(-9 * dt));
    const sc = Math.max(0.001, 1 - 0.92 * z);
    for (const w of o.wheels) { w.spin.rotation.z -= car.vF * S / w.R * dt; w.pivot.scale.setScalar(sc); w.pivot.visible = z < 0.95; }
    for (const p of o.fronts) p.rotation.y = -car.steer * 0.5;
    o.rotors.visible = z > 0.03;
    if (o.rotors.visible) { for (const b of o.blades) b.rotation.y += dt * (30 + 20 * z); for (const d of o.discs) d.material.opacity = 0.22 * z; }
    o.lights.tail.emissiveIntensity = car.brake ? 4.2 : 0.9;
    if (o.neon) o.neon.intensity = 26 + (car.z > 0.3 ? 14 : 0);
  }

  /* --- Сцена --- */

  function pickSize() { return { w: window.innerWidth, h: window.innerHeight }; }

  function makeRenderer(canvas, w, h, pr) {
    const r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(pr); r.setSize(w, h, false);
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.0;
    return r;
  }
  function envFrom(rdr, skyTex) {
    const pm = new THREE.PMREMGenerator(rdr);
    const env = pm.fromEquirectangular(skyTex).texture;
    pm.dispose();
    return env;
  }

  function addPole(x, z, h) {
    const g = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, h, 10), new THREE.MeshStandardMaterial({ color: 0x4a4f57, metalness: 0.8, roughness: 0.5 }));
    pole.position.y = h / 2; pole.castShadow = true; g.add(pole);
    const head = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.18, 0.5), new THREE.MeshStandardMaterial({ color: 0xfff1cf, emissive: 0xffe2a0, emissiveIntensity: 3 }));
    head.position.set(0, h, 0); g.add(head);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: 0xffd9a0, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.scale.set(9, 9, 1); glow.position.y = h - 0.2; g.add(glow);
    g.position.set(x, 0, z); scene.add(g);
  }

  function initScene() {
    const { w, h } = pickSize();
    renderer = makeRenderer($('stage'), w, h, Math.min(window.devicePixelRatio || 1, 1.5));
    scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0xb98163, 0.0021);
    camera = new THREE.PerspectiveCamera(62, w / h, 0.3, 6000);
    GLOW = glowTexture(); PUFF = puffTexture();

    // свет: закатное солнце с тенями и небесная заливка
    sun = new THREE.DirectionalLight(0xffb27a, 3.4);
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera; sc.left = -34; sc.right = 34; sc.top = 34; sc.bottom = -34; sc.near = 1; sc.far = 220;
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
    scene.add(sun, sun.target);
    hemi = new THREE.HemisphereLight(0x7c93d6, 0x3b2a22, 0.7); scene.add(hemi);

    // площадка дрифта (асфальт и разметка) и большой мир: рельеф, аэродром, город, лес, озёра, облака
    const ASPH = HALF * 2 * S;
    const at = asphaltTexture(); at.repeat.set(ASPH / 4.5, ASPH / 4.5);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(ASPH, ASPH), new THREE.MeshStandardMaterial({ map: at, bumpMap: at, bumpScale: 0.9, roughness: 0.93, metalness: 0.0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
    ground.rotation.x = -Math.PI / 2; ground.position.y = 0.02; ground.receiveShadow = true; scene.add(ground);
    const paintLines = new THREE.Mesh(new THREE.PlaneGeometry(ASPH, ASPH), new THREE.MeshStandardMaterial({ map: markingTexture(), transparent: true, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    paintLines.rotation.x = -Math.PI / 2; paintLines.position.y = 0.03; paintLines.receiveShadow = true; scene.add(paintLines);
    if (GW) { try { GW.build(scene); } catch (e) { console.error(e); } }
    const ct = concreteTexture(), edge = HALF * S;
    for (const [px, pz] of [[-edge, -edge], [edge, -edge], [-edge, edge], [edge, edge], [0, -edge], [0, edge], [-edge, 0], [edge, 0]]) addPole(px, pz, 12);
    // лайнеры, припаркованные у терминала
    if (GP) {
      const park = (id, x, z, liv, tail, air) => {
        const A = GP.build({ ...DEFAULT, plane: id, livery: liv, tail, airline: air }, { lights: false, small: true });
        A.root.position.set(x, GP.MODELS[id].groundOffset, z); A.root.rotation.y = Math.PI / 2; scene.add(A.root);
      };
      try { park('a320', -120, 705, '#c92a2a', '#c92a2a', 'RED WING'); park('a320', 60, 705, '#2b8a3e', '#2b8a3e', 'GREEN AIR'); park('b737', 240, 705, '#e8590c', '#1c3d5a', 'ORANGE JET'); } catch (e) { console.error(e); }
    }

    // бетонные башни (колонны с логикой столкновений)
    const towerTex = ct.clone(); towerTex.needsUpdate = true; towerTex.repeat.set(4, 3);
    for (const p of world.pillars) {
      const r = p.r * S, tower = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.04, p.h, 36), new THREE.MeshStandardMaterial({ map: towerTex, roughness: 0.88 }));
      body.position.y = p.h / 2; body.castShadow = body.receiveShadow = true; tower.add(body);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.01, r * 1.01, 1.1, 36), new THREE.MeshStandardMaterial({ map: (() => { const t = stripeTexture('#f2b01e', '#1a1a1a', 10); t.repeat.set(3, 1); return t; })(), roughness: 0.7 }));
      band.position.y = 1.0; tower.add(band);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.08, r * 1.08, 0.4, 36), new THREE.MeshStandardMaterial({ color: 0x4a4d53, metalness: 0.5, roughness: 0.6 }));
      cap.position.y = p.h + 0.2; cap.castShadow = true; tower.add(cap);
      const beacon = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: 0xff3030, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
      beacon.scale.set(3.5, 3.5, 1); beacon.position.y = p.h + 0.8; tower.add(beacon);
      tower.position.set(p.x * S, 0, p.y * S); scene.add(tower);
    }

    // конусы
    const coneMat = new THREE.MeshStandardMaterial({ color: 0xff6a13, roughness: 0.5 }), whiteMat = new THREE.MeshStandardMaterial({ color: 0xf5f5f5, roughness: 0.5 }), baseMat = new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.8 });
    for (const k of world.cones) {
      const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
      const body = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.7, 18), coneMat); body.position.y = 0.4; body.castShadow = true; inner.add(body);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.135, 0.12, 18), whiteMat); band.position.y = 0.46; inner.add(band);
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.05, 0.46), baseMat); base.position.y = 0.025; base.castShadow = true; inner.add(base);
      scene.add(g); coneMeshes.push({ g, inner, k });
    }
    // кольца в небе
    for (const r of world.rings) {
      const g = new THREE.Group();
      const tor = new THREE.Mesh(new THREE.TorusGeometry(r.r * S, 0.28, 16, 48), new THREE.MeshStandardMaterial({ color: 0x2a1048, emissive: 0xa855f7, emissiveIntensity: 2.4, roughness: 0.3, metalness: 0.4 }));
      g.add(tor);
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: 0xa855f7, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
      halo.scale.set(r.r * S * 3.2, r.r * S * 3.2, 1); g.add(halo);
      g.position.set(r.x * S, FLY_H, r.y * S); g.rotation.y = Math.atan2(-r.x, -r.y);
      scene.add(g); ringMeshes.push({ g, r, tor });
    }

    // кольца в небе для самолётов: трасса над аэродромом и городом
    const AR = [[-800, 120, 900], [300, 170, 900], [1500, 230, 780], [2600, 320, 200], [3400, 380, -900], [4300, 330, -1700], [3200, 270, -2600], [1500, 210, -2700], [-200, 240, -1500], [-1500, 200, -300], [-2600, 180, 700], [-2000, 130, 900]];
    AR.forEach(([x, y, z], i) => {
      const nx = AR[(i + 1) % AR.length], g = new THREE.Group();
      g.add(new THREE.Mesh(new THREE.TorusGeometry(42, 1.8, 14, 48), new THREE.MeshStandardMaterial({ color: 0x0b2a3a, emissive: 0x22d3ee, emissiveIntensity: 2.2, roughness: 0.3, metalness: 0.4 })));
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: 0x22d3ee, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false }));
      halo.scale.set(150, 150, 1); g.add(halo);
      g.position.set(x, y, z); g.rotation.y = Math.atan2(nx[0] - x, nx[2] - z); scene.add(g);
      airRings.push({ x, y, z, r: 42, taken: 0 }); airRingMeshes.push(g);
    });

    // следы шин: ленты на земле
    markPos = new Float32Array(MAXQ * 18);
    const mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.BufferAttribute(markPos, 3).setUsage(THREE.DynamicDrawUsage)); mg.setDrawRange(0, 0);
    marksMesh = new THREE.Mesh(mg, new THREE.MeshBasicMaterial({ color: 0x050506, transparent: true, opacity: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
    marksMesh.frustumCulled = false; scene.add(marksMesh);

    // дым и огонь: пул спрайтов
    for (let i = 0; i < 320; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: PUFF, transparent: true, opacity: 0, depthWrite: false, fog: true }));
      s.visible = false; scene.add(s); spritePool.push(s);
    }
    applyTime(timeKey, true);
    rebuildCar();
    window.addEventListener('resize', onResize);
    ready = true;
  }

  function rebuildCar() {
    if (!scene) return;
    if (carObj) { scene.remove(carObj.root); disposeObj(carObj.root); }
    carObj = buildCar(cfg);
    scene.add(carObj.root);
    carObj.root.traverse((o) => { if (o.isSpotLight) { o.castShadow = false; } });
  }

  function onResize() {
    if (!renderer) return;
    const { w, h } = pickSize();
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  }

  /* --- Следы шин --- */

  function addMark(x0, z0, x1, z1) {
    if (!markPos) return;
    const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz);
    if (len < 0.02 || len > 8) return;
    const nx = (-dz / len) * 0.13, nz = (dx / len) * 0.13, y = 0.016, i = (markHead % MAXQ) * 18;
    const v = [x0 - nx, y, z0 - nz, x0 + nx, y, z0 + nz, x1 + nx, y, z1 + nz, x0 - nx, y, z0 - nz, x1 + nx, y, z1 + nz, x1 - nx, y, z1 - nz];
    for (let k = 0; k < 18; k++) markPos[i + k] = v[k];
    markHead++; markN = Math.min(MAXQ, markN + 1);
    marksMesh.geometry.attributes.position.needsUpdate = true;
    marksMesh.geometry.setDrawRange(0, markN * 6);
  }
  function clearMarks() { markN = 0; markHead = 0; if (marksMesh) marksMesh.geometry.setDrawRange(0, 0); }

  /* --- Кадр --- */

  function updateCamera(dt) {
    if (window.__dbg && window.__dbg.freezeCam) return;
    const spd = Math.hypot(car.vx, car.vy);
    let target = car.a;
    if (mode === 'drive' && spd > 120) target = car.a + angDiff(car.a, Math.atan2(car.vy, car.vx)) * clamp(spd / 500, 0, 1) * 0.55;   // при заносе камера смотрит по движению
    if (mode === 'garage') { cam.orbit += dt * 0.35; target = car.a + Math.PI * 0.8 + cam.orbit; }
    cam.yaw += angDiff(cam.yaw, target) * (1 - Math.exp(-(mode === 'garage' ? 3 : 4.5) * dt));
    const dist = mode === 'garage' ? 8.5 : 8.8 + spd * S * 0.045 + car.z * 3.5;
    const hgt = mode === 'garage' ? 2.4 : 3.3 + car.z * 2.4;
    const cx = car.x * S, cz = car.y * S, cy = car.z * FLY_H;
    const sh = shake * 0.03;
    camera.position.set(cx - Math.cos(cam.yaw) * dist + (Math.random() - 0.5) * sh, cy + hgt + (Math.random() - 0.5) * sh, cz - Math.sin(cam.yaw) * dist + (Math.random() - 0.5) * sh);
    const ahead = mode === 'garage' ? 0 : 3.8;
    camera.lookAt(cx + Math.cos(cam.yaw) * ahead, cy + 1.0, cz + Math.sin(cam.yaw) * ahead);
    const fov = mode === 'garage' ? 48 : 60 + clamp(spd / 900, 0, 1) * 15 + (sound.boost ? 7 : 0);
    if (Math.abs(camera.fov - fov) > 0.05) { camera.fov = lerp(camera.fov, fov, 1 - Math.exp(-5 * dt)); camera.updateProjectionMatrix(); }
    // солнечные тени идут за машиной
    sun.position.set(cx + SUN.x * 90, SUN.y * 90, cz + SUN.z * 90); sun.target.position.set(cx, 0, cz); sun.target.updateMatrixWorld();
  }

  function updateParticles() {
    for (let i = 0; i < spritePool.length; i++) {
      const s = spritePool[i], p = parts[i];
      if (!p) { s.visible = false; continue; }
      const m = s.material;
      s.visible = true;
      const age = 1 - p.life;
      if (p.smoke) {
        m.blending = THREE.NormalBlending; if (p.dust) m.color.setRGB(0.55, 0.45, 0.33); else m.color.setRGB(0.86, 0.84, 0.8); m.opacity = Math.max(0, p.life) * (p.dust ? 0.5 : 0.42);
        s.position.set(p.x * S, p.h !== undefined ? p.h + (p.vh || 0) * age : 0.35 + age * 2.4, p.y * S); s.scale.setScalar(Math.max(0.3, p.size * S * 2.2));
      } else {
        m.blending = THREE.AdditiveBlending;
        if (p.violet) m.color.setRGB(0.66, 0.33, 0.97); else m.color.setRGB(1, p.life > 0.25 ? 0.7 : 0.25, p.life > 0.25 ? 0.2 : 0.7);
        m.opacity = Math.max(0, p.life) * 0.9;
        s.position.set(p.x * S, p.h !== undefined ? p.h + (p.vh || 0) * age : (p.fly ? FLY_H : 0.5 + car.z * FLY_H), p.y * S); s.scale.setScalar(Math.max(0.2, p.size * S * 2));
      }
    }
  }

  /* ====================================================================
     Самолёты: переключение транспорта, кадр, камера, приборы
     ==================================================================== */

  const isPlane = () => cfg.vehicle === 'plane' && !!GP && !!GW;
  let pst = null, pobj = null, pview = 'chase';
  const airRings = [], airRingMeshes = [];
  const CAR_HELP = $('hudHelp') ? $('hudHelp').textContent : '';
  const PLANE_HELP = 'W/S — штурвал · A/D — крен · Q/E — руль · Shift/C — тяга · T/Y — триммер · F — закрылки · X — шасси · B — возд. тормоза · H — реверс · Пробел — тормоза колёс · P — автопилот (W/S высота, A/D курс, Shift/C скорость) · M — Помощь/Прямое · N — огни · V — кабина · R — на полосу · геймпад: стик и триггеры';

  function applyView() {
    if (pobj && pobj.fuselage) pobj.fuselage.visible = pview !== 'cockpit';
    const cp = $('cockpit'); if (cp) cp.hidden = !(pview === 'cockpit' && isPlane());
  }

  /** Переключает транспорт по настройкам гаража: машина или самолёт. */
  function refreshVehicle() {
    if (!ready) return;
    const plane = isPlane();
    document.body.classList.toggle('plane-mode', plane);
    if (carObj) carObj.root.visible = !plane;
    if (pobj) { scene.remove(pobj.root); GP.disposeObj(pobj.root); pobj = null; }
    if (plane) {
      pobj = GP.build(cfg); scene.add(pobj.root);
      if (!pst || pst.id !== cfg.plane) { pst = GP.newState(cfg.plane); GP.reset(pst, GW); }
      GP.resetCamera(); applyView();
    }
    camera.near = plane ? 1.5 : 0.3; camera.far = plane ? 45000 : 6000; camera.updateProjectionMatrix();
    scene.fog.density = plane ? 0.00028 : 0.0021;
    const sc = sun.shadow.camera, R = plane ? GP.MODELS[cfg.plane].shadow : 34;
    sc.left = -R; sc.right = R; sc.top = R; sc.bottom = -R; sc.far = plane ? 520 : 220; sc.updateProjectionMatrix();
    if ($('hudHelp')) $('hudHelp').textContent = plane ? PLANE_HELP : CAR_HELP;
    applyView();
  }

  function explodePlane() {
    const x = pst.pos.x / S, y = pst.pos.z / S, h = Math.max(1, pst.pos.y - pst.M.groundOffset);
    for (let i = 0; i < 70; i++) { const a = Math.random() * 6.28, v = 60 + Math.random() * 420; parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, size: 40 + Math.random() * 90, smoke: false, h: h + 2, vh: (Math.random() - 0.3) * 14 }); }
    for (let i = 0; i < 60; i++) { const a = Math.random() * 6.28, v = 20 + Math.random() * 200; parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, size: 80 + Math.random() * 120, smoke: true, h: h + 2, vh: 3 + Math.random() * 9 }); }
  }

  function updateCameraPlane(dt) {
    if (window.__dbg && window.__dbg.freezeCam) return;
    if (mode === 'garage') {
      cam.orbit += dt * 0.3;
      const d = pst.M.previewDist * 0.95, a = cam.orbit;
      camera.position.set(pst.pos.x + Math.cos(a) * d, pst.pos.y + d * 0.2, pst.pos.z + Math.sin(a) * d);
      camera.lookAt(pst.pos.x, pst.pos.y, pst.pos.z);
      if (camera.fov !== 42) { camera.fov = 42; camera.updateProjectionMatrix(); }
    } else GP.updateCamera(camera, pst, dt, pview, pobj);
    sun.position.set(pst.pos.x + SUN.x * 250, SUN.y * 250 + 10, pst.pos.z + SUN.z * 250);
    sun.target.position.set(pst.pos.x, 0, pst.pos.z); sun.target.updateMatrixWorld();
  }

  /** Геймпад: стик — штурвал и крен, правый стик по горизонтали — руль, триггеры — тяга. */
  function readGamepad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [], gp = pads && Array.from(pads).find((p) => p && p.connected);
    if (!gp) { PK.aPitch = PK.aRoll = PK.aYaw = undefined; return; }
    const ax = (i) => { const v = gp.axes[i] || 0; return Math.abs(v) < 0.08 ? 0 : v; };
    PK.aRoll = ax(0); PK.aPitch = ax(1); PK.aYaw = ax(2);
    const trig = (gp.buttons[7] ? gp.buttons[7].value : 0) - (gp.buttons[6] ? gp.buttons[6].value : 0);
    PK.thrUp = PK.thrUp || trig > 0.3; PK.thrDn = PK.thrDn || trig < -0.3;
  }

  function planeFrame(dt) {
    readGamepad();
    if (mode === 'drive') { GP.step(pst, dt / 2, PK, GW); GP.step(pst, dt / 2, PK, GW); }
    GP.pose(pobj, pst, dt);
    if (pst.crashed > 3.0 && !pst.boomed) { pst.boomed = true; explodePlane(); }
    if (pst.crashed <= 0) pst.boomed = false;
    // дым и огонь живут в игровых пикселях; в режиме самолёта step() машины не вызывается — двигаем частицы здесь
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i]; p.life -= dt * (p.smoke ? 0.9 : 2.2); p.x += p.vx * dt; p.y += p.vy * dt; p.size += dt * (p.smoke ? 14 : -6);
      if (p.life <= 0) parts.splice(i, 1);
    }
    if (mode === 'drive' && pst.crashed <= 0) {
      for (const r of airRings) {
        if (r.taken > 0) { r.taken -= dt; continue; }
        if (Math.hypot(pst.pos.x - r.x, pst.pos.y - r.y, pst.pos.z - r.z) < r.r * 0.9) { r.taken = 25; pst.score += 1000; GP.say(pst, 'Кольцо! +1000', 1.6); }
      }
    }
    for (let i = 0; i < airRingMeshes.length; i++) airRingMeshes[i].visible = airRings[i].taken <= 0;
    updateCameraPlane(dt);
  }

  const hp = { ias: $('hpIas'), alt: $('hpAlt'), vs: $('hpVs'), hdg: $('hpHdg'), thr: $('hpThr'), flaps: $('hpFlaps'), gear: $('hpGear'), score: $('hpScore'), pfd: $('pfd'), fuel: $('hpFuel'), ap: $('hpAp') };
  function updatePlaneHud() {
    const st = pst;
    setText('pi', hp.ias, String(Math.round(st.ias * 3.6)));
    setText('pa', hp.alt, String(Math.max(0, Math.round(st.pos.y - st.M.groundOffset))));
    setText('pv', hp.vs, (st.vel.y >= 0 ? '+' : '') + st.vel.y.toFixed(1));
    setText('ph', hp.hdg, String(GP.compass(st)).padStart(3, '0') + '°');
    setText('pt', hp.thr, Math.round(st.thr * 100) + '%' + (st.burn > 0.1 ? ' AB' : ''));
    setText('pf', hp.flaps, GP.FLAP_NAMES[st.flapIdx]);
    setText('pg', hp.gear, st.M.fixedGear ? 'фикс.' : st.gear > 0.98 ? 'выпущено' : st.gear < 0.02 ? 'убрано' : 'в пути');
    setText('ps', hp.score, String(st.score));
    if (st.score > airBest) { airBest = st.score; storeSet(STORE + '-air', String(airBest)); }
    setText('pu', hp.fuel, Math.round(st.fuel).toLocaleString('ru-RU') + ' кг');
    setText('pap', hp.ap, st.ap ? `высота ${Math.round(st.apAlt - st.M.groundOffset)} м · курс ${String(((Math.round(st.apHdg / (Math.PI / 180) + 90) % 360) + 360) % 360).padStart(3, '0')}° · ${Math.round(st.apSpd * 3.6)} км/ч` : 'выкл (P)');
    GP.drawPFD(hp.pfd, st);
    setText('m', hud.mode, st.onGround ? 'Земля' : 'В воздухе');
    hud.mode.classList.toggle('air', !st.onGround);
    let text = '', cls = '';
    if (st.crashed > 0) { text = 'Катастрофа: ' + st.crashMsg; cls = 'bad'; }
    else if (st.alphaFloor && st.M.protect) { text = 'ALPHA FLOOR · тяга TOGA'; cls = 'bad'; }
    else if (st.msg) { text = st.msg; cls = /Идеальн|Кольцо|Посадка|Отрыв/.test(st.msg) ? 'good' : /СВАЛ|PULL|ВЫПУСТ|жёстк|Жёстк|хвоста|СКОРОСТЬ|ТОПЛИВО/.test(st.msg) ? 'bad' : ''; }
    if (last.c !== text + cls) { last.c = text + cls; hud.combo.hidden = !text; hud.combo.textContent = text; hud.combo.className = 'hud__combo ' + cls; }
  }

  function render3D(dt) {
    if (!ready) return;
    const plane = isPlane() && pobj && pst;
    if (plane) planeFrame(dt);
    else { poseCar(carObj, dt, clock); if (carObj.glowPlane) carObj.glowPlane.material.opacity = 0.9 * (1 - car.z * 0.35); }
    for (const c of coneMeshes) {
      const k = c.k; c.g.position.set(k.x * S, 0, k.y * S);
      if (k.knocked) { c.inner.rotation.set(0, k.yaw, 1.45); c.inner.position.y = 0.2; } else { c.inner.rotation.set(0, 0, 0); c.inner.position.y = 0; }
    }
    for (const r of ringMeshes) {
      r.g.visible = r.r.taken <= 0; if (!r.g.visible) continue;
      const pulse = 1 + Math.sin(clock * 3 + r.r.x) * 0.05; r.g.scale.setScalar(pulse);
      r.tor.material.emissiveIntensity = cfg.fly ? 2.6 : 0.8;
    }
    updateParticles();
    if (!plane) updateCamera(dt);
    renderer.render(scene, camera);
  }

  /* ---------- Предпросмотр в гараже ---------- */

  const pv = $('preview');
  let pr = null, pScene = null, pCam = null, pCar = null, pFloor = null, pDummy = null;
  function initPreview(skyTex) {
    pr = makeRenderer(pv, 320, 190, Math.min(window.devicePixelRatio || 1, 2));
    pr.shadowMap.enabled = false;
    pScene = new THREE.Scene();
    pScene.environment = envFrom(pr, skyTex);
    pScene.background = new THREE.Color(0x151a26);
    pCam = new THREE.PerspectiveCamera(34, 320 / 190, 0.1, 600);
    const key = new THREE.DirectionalLight(0xffd2a8, 2.6); key.position.set(-4, 6, 5); pScene.add(key);
    pScene.add(new THREE.HemisphereLight(0x9bb0ff, 0x2a2018, 0.8));
    pFloor = new THREE.Mesh(new THREE.CircleGeometry(7, 48), new THREE.MeshStandardMaterial({ color: 0x20252f, roughness: 0.35, metalness: 0.7 }));
    pFloor.rotation.x = -Math.PI / 2; pScene.add(pFloor);
    rebuildPreview();
  }
  function rebuildPreview() {
    if (!pScene) return;
    if (pCar) { pScene.remove(pCar.root); if (pCar.isPlane) GP.disposeObj(pCar.root); else disposeObj(pCar.root); pCar = null; }
    if (isPlane()) {
      pCar = GP.build(cfg, { lights: false, small: true }); pCar.isPlane = true;
      pDummy = GP.newState(cfg.plane); pDummy.thr = 0.25;
      pFloor.position.y = -GP.MODELS[cfg.plane].groundOffset; pFloor.scale.setScalar(cfg.plane === 'a320' || cfg.plane === 'b737' ? 7 : cfg.plane === 'fighter' ? 3 : 2);
      pScene.add(pCar.root);
      return;
    }
    pFloor.position.y = 0; pFloor.scale.setScalar(1);
    pCar = buildCar(cfg, { lights: false });
    pScene.add(pCar.root);
    pCar.root.position.y = cfg.fly ? 1.2 : 0;
    if (cfg.fly) { pCar.rotors.visible = true; pCar.discs.forEach((d) => { d.material.opacity = 0.2; }); for (const w of pCar.wheels) w.pivot.scale.setScalar(0.1); }
  }
  function drawPreview(t) {
    if (!pr || !pCar) return;
    if (pCar.isPlane) {
      GP.pose(pCar, pDummy, 0.016); pCar.root.position.set(0, 0, 0); pCar.root.quaternion.identity();
      const a = t * 0.4, M = pDummy.M, d = M.previewDist;
      pCam.position.set(Math.cos(a) * d, d * 0.22, Math.sin(a) * d); pCam.lookAt(0, -M.groundOffset * 0.3, 0);
      pr.render(pScene, pCam);
      return;
    }
    const a = t * 0.5, d = 9.5;
    pCam.position.set(Math.cos(a) * d, 3.2 + (cfg.fly ? 1.2 : 0), Math.sin(a) * d); pCam.lookAt(0, 0.7 + (cfg.fly ? 1.2 : 0), 0);
    if (pCar.rotors.visible) pCar.blades.forEach((b) => { b.rotation.y += 0.5; });
    pr.render(pScene, pCam);
  }

  /* ---------- Гараж ---------- */

  const F = ['name', 'body', 'color', 'wheelColor', 'wheelSize', 'spoiler', 'neonColor', 'power', 'grip', 'slide', 'vehicle', 'plane', 'livery', 'tail', 'airline'];
  const syncGroups = () => { const pl = cfg.vehicle === 'plane'; $('carFields').hidden = pl; $('planeFields').hidden = !pl; };
  function fillForm() {
    for (const k of F) $('f_' + k).value = cfg[k];
    $('f_neon').checked = cfg.neon; $('f_fly').checked = cfg.fly;
    for (const k of ['wheelSize', 'power', 'grip', 'slide']) $('o_' + k).textContent = cfg[k];
    $('hudName').textContent = cfg.name;
  }
  let rebuildTimer = 0;
  function cfgChanged() {
    storeSet(STORE, JSON.stringify(cfg));
    if (!cfg.fly) car.flying = false;
    changeListeners.forEach((f) => { try { f(cfg); } catch (e) { console.error(e); } });
    clearTimeout(rebuildTimer);
    syncGroups();
    rebuildTimer = setTimeout(() => { rebuildCar(); rebuildPreview(); refreshVehicle(); }, 60);
  }
  function applyCfg(next) { cfg = sanitize(next); fillForm(); cfgChanged(); }
  const readForm = () => {
    const o = {}; for (const k of F) o[k] = $('f_' + k).value;
    o.neon = $('f_neon').checked; o.fly = $('f_fly').checked;
    return o;
  };
  for (const id of [...F.map((k) => 'f_' + k), 'f_neon', 'f_fly']) {
    $(id).addEventListener('input', () => {
      cfg = sanitize(readForm());
      for (const k of ['wheelSize', 'power', 'grip', 'slide']) $('o_' + k).textContent = cfg[k];
      $('hudName').textContent = cfg.name;
      cfgChanged();
    });
  }
  document.querySelectorAll('[data-preset]').forEach((b) => b.addEventListener('click', () => { if (has(PRESETS, b.dataset.preset)) applyCfg(PRESETS[b.dataset.preset]); }));
  $('btnRandom').addEventListener('click', () => {
    const pick = (a) => a[Math.floor(Math.random() * a.length)];
    const rc = () => '#' + [0, 0, 0].map(() => Math.floor(Math.random() * 256).toString(16).padStart(2, '0')).join('');
    applyCfg({
      name: pick(['Молния', 'Дрифтер', 'Комета', 'Тень', 'Ракета', 'Буря']) + ' ' + Math.floor(Math.random() * 90 + 10),
      body: pick(Object.keys(BODIES)), color: rc(), wheelColor: rc(), wheelSize: 0.8 + Math.floor(Math.random() * 11) * 0.05,
      spoiler: pick(['none', 'low', 'wing']), neon: Math.random() > 0.3, neonColor: rc(),
      power: 3 + Math.floor(Math.random() * 8), grip: 2 + Math.floor(Math.random() * 8), slide: 2 + Math.floor(Math.random() * 9), fly: Math.random() > 0.5,
    });
  });

  function toggleGarage(open) {
    const want = typeof open === 'boolean' ? open : mode === 'drive';
    mode = want ? 'garage' : 'drive';
    $('garage').classList.toggle('closed', !want);
    document.body.classList.toggle('garage-open', want);
    if (want) { down.clear(); recomputeKeys(); } else if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    if (!want) { initAudio(); if (audio.ctx && audio.ctx.resume) audio.ctx.resume(); }
  }
  $('btnGo').addEventListener('click', () => toggleGarage(false));
  $('btnGarage').addEventListener('click', () => toggleGarage());

  /* ---------- Интерфейс ---------- */

  const hud = { speed: $('hudSpeed'), score: $('hudScore'), best: $('hudBest'), nitro: $('hudNitro'), combo: $('hudCombo'), mode: $('hudMode') };
  const last = {};
  const setText = (key, el, v) => { if (last[key] !== v) { last[key] = v; el.textContent = v; } };
  function updateHud() {
    if (isPlane() && pst) return updatePlaneHud();
    const speed = Math.hypot(car.vx, car.vy);
    setText('s', hud.speed, String(Math.round(speed * KMH)));
    setText('sc', hud.score, String(score + Math.round(drift.chain)));
    setText('b', hud.best, String(best));
    const pct = Math.round(car.nitro * 100) + '%';
    if (last.n !== pct) { last.n = pct; hud.nitro.style.width = pct; }
    const m = car.z > 0.5 ? 'Полёт' : 'Земля';
    if (last.m !== m) { last.m = m; hud.mode.textContent = m; hud.mode.classList.toggle('air', m === 'Полёт'); }
    let text = '', cls = '';
    if (drift.chain > 0) { text = `Дрифт ×${1 + Math.floor(drift.t / 2)}  +${Math.round(drift.chain)}`; }
    else if (msg.ttl > 0) { text = msg.text; cls = msg.cls; }
    if (last.c !== text + cls) { last.c = text + cls; hud.combo.hidden = !text; hud.combo.textContent = text; hud.combo.className = 'hud__combo ' + cls; }
  }
  let toastTimer = 0;
  function toast(t) { const el = $('toast'); el.textContent = t; el.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.hidden = true; }, 3500); }

  // Кнопки на экране (телефон)
  const touch = $('touch');
  if (window.matchMedia && matchMedia('(pointer: coarse)').matches) { touch.hidden = false; document.body.classList.add('touch-ui'); }
  touch.querySelectorAll('button').forEach((b) => {
    const k = b.dataset.k;
    const on = (e) => { e.preventDefault(); if (mode !== 'drive') return; b.classList.add('on'); if (k === 'fly') return toggleFly(); K[k] = true; };
    const off = () => { b.classList.remove('on'); if (k !== 'fly') K[k] = false; };
    b.addEventListener('pointerdown', on);
    ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => b.addEventListener(ev, off));
  });

  /* ---------- Звук ---------- */

  const audio = { ctx: null };
  let muted = storeGet(STORE + '-mute') === '1';
  function initAudio() {
    if (audio.ctx) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      const a = new AC();
      const osc = a.createOscillator(), lp = a.createBiquadFilter(), g = a.createGain();
      lp.type = 'lowpass'; lp.frequency.value = 900; g.gain.value = 0;
      osc.connect(lp); lp.connect(g); g.connect(a.destination); osc.start();
      const buf = a.createBuffer(1, a.sampleRate, a.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const n = a.createBufferSource(), bp = a.createBiquadFilter(), sg = a.createGain();
      n.buffer = buf; n.loop = true; bp.type = 'bandpass'; bp.frequency.value = 1700; bp.Q.value = 5; sg.gain.value = 0;
      n.connect(bp); bp.connect(sg); sg.connect(a.destination); n.start();
      Object.assign(audio, { ctx: a, osc, g, sg, lp });
    } catch { audio.ctx = null; }
  }
  function updateAudio() {
    if (!audio.ctx) return;
    const t = audio.ctx.currentTime, on = !muted && mode === 'drive';
    if (isPlane() && pst) {
      audio.osc.type = pst.M.jet ? 'sawtooth' : 'square';
      audio.osc.frequency.setTargetAtTime(pst.M.jet ? 70 + pst.thr * 150 : 55 + pst.thr * 70, t, 0.1);
      audio.g.gain.setTargetAtTime(on ? 0.02 + pst.thr * 0.05 : 0, t, 0.15);
      audio.sg.gain.setTargetAtTime(on ? Math.min(0.12, pst.vel.length() / 3000 + pst.thr * 0.05) : 0, t, 0.2);
      return;
    }
    audio.osc.type = cfg.fly || cfg.body === 'electro' ? 'sine' : 'sawtooth';
    audio.osc.frequency.setTargetAtTime(cfg.fly || cfg.body === 'electro' ? 120 + sound.speed * 0.45 : 45 + sound.speed * 0.2 + sound.boost * 25, t, 0.05);
    audio.g.gain.setTargetAtTime(on ? 0.035 + Math.min(0.03, sound.speed / 30000) : 0, t, 0.08);
    audio.sg.gain.setTargetAtTime(on ? sound.drift * 0.05 : 0, t, 0.06);
  }
  const muteBtn = $('btnMute');
  const paintMute = () => { muteBtn.textContent = muted ? '🔇' : '🔊'; muteBtn.setAttribute('aria-pressed', String(muted)); };
  muteBtn.addEventListener('click', () => { muted = !muted; storeSet(STORE + '-mute', muted ? '1' : '0'); paintMute(); initAudio(); });
  paintMute();

  /* ---------- Цикл ---------- */

  let prev = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - prev) / 1000); prev = now;
    try {
      if (mode === 'drive' && !isPlane()) { step(dt / 2); step(dt / 2); } else clock += dt;
      render3D(dt);
      if (mode === 'garage') drawPreview(clock);
    } catch (e) { console.error(e); }
    updateHud();
    updateAudio();
    requestAnimationFrame(frame);
  }

  fillForm();
  resetCar();
  let initError = '';
  if (!THREE) initError = 'Не удалось загрузить 3D-движок (three.min.js).';
  else {
    try { initScene(); initPreview(scene.background); }
    catch (e) { initError = 'Ваш браузер или видеокарта не поддерживают 3D (WebGL): ' + (e && e.message ? e.message : e); console.error(e); }
  }
  // Крючки для аккаунта (gameauth.js): гараж и рекорды синхронизируются с сервером
  let airBest = Math.max(0, Math.trunc(Number(storeGet(STORE + '-air')) || 0));
  const changeListeners = [];
  window.__dbg = { freezeCam: false, get camera() { return camera; }, get scene() { return scene; }, get renderer() { return renderer; } };   // отладка: свободная камера
  window.GPUGame = {
    cfg: () => cfg,
    apply: (c) => applyCfg(c),
    scores: () => ({ drift: best, air: airBest }),
    mergeBest: (d, a) => {
      if (Number(d) > best) { best = Math.trunc(Number(d)); storeSet(STORE + '-best', String(best)); }
      if (Number(a) > airBest) { airBest = Math.trunc(Number(a)); storeSet(STORE + '-air', String(airBest)); }
    },
    setBest: (d, a) => {
      best = Math.max(0, Math.trunc(Number(d)) || 0); airBest = Math.max(0, Math.trunc(Number(a)) || 0);
      storeSet(STORE + '-best', String(best)); storeSet(STORE + '-air', String(airBest));
    },
    onChange: (fn) => changeListeners.push(fn),
    mode: () => mode,
    setMode: (m) => { if (m === 'drive' || m === 'garage') { mode = m; if (m === 'garage') { down.clear(); recomputeKeys(); } } },
  };
  if ($('btnTime')) $('btnTime').addEventListener('click', () => { if (ready) applyTime({ dusk: 'day', day: 'night', night: 'dusk' }[timeKey]); });
  if (!initError) { fillForm(); syncGroups(); refreshVehicle(); }
  toggleGarage(true);
  window.__drift = { refreshVehicle, get pst() { return pst; }, PK, car, K, world, step, resetCar, get cfg() { return cfg; }, set mode(v) { mode = v; }, get score() { return score; } };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(frame);
  if (initError) toast(initError);
  else if (!cfg.fly) setTimeout(() => toast('Подсказка: в гараже можно включить «Модуль полёта»'), 1200);
})();
