/* Атомный рубеж — основной файл: сцена, игрок, управление, интерфейс, сохранение. */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const AR = window.AR, THREE = window.THREE;

  function fatal(msg) {
    const box = $('loadInfo');
    if (box) { box.textContent = msg; box.classList.add('error'); }
    const play = $('btnPlay');
    if (play) play.disabled = true;
  }
  if (!THREE || !AR || !AR.World || !AR.explode) { fatal('Не загрузились файлы игры (three.min.js, voxel.js, nuclear.js). Положите их рядом с game.html.'); return; }

  const B = AR.B, I = AR.I, ITEMS = AR.ITEMS, BLOCKS = AR.BLOCKS, SOLID = AR.SOLID, CH = AR.CH;
  const Sound = AR.Sound, FX = AR.FX, M = AR.Machines, Rad = AR.Radiation;
  const SAVE_KEY = 'atomny-rubezh-save-v1', SET_KEY = 'atomny-rubezh-settings', DAY_LEN = 1200;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const fl = Math.floor;

  /* ---------- настройки ---------- */
  const settings = { rd: 4, sens: 1, sound: true, creative: false };
  try {
    const s = JSON.parse(localStorage.getItem(SET_KEY) || '{}');
    if (s && typeof s === 'object') {
      if (Number.isFinite(+s.rd)) settings.rd = clamp(Math.round(+s.rd), 2, 8);
      if (Number.isFinite(+s.sens)) settings.sens = clamp(+s.sens, 0.3, 3);
      settings.sound = s.sound !== false;
      settings.creative = s.creative === true;
    }
  } catch (e) { /* настройки по умолчанию */ }
  function saveSettings() { try { localStorage.setItem(SET_KEY, JSON.stringify(settings)); } catch (e) { /* не критично */ } }
  Sound.setOn(settings.sound);

  /* ---------- рендер ---------- */
  const canvas = $('stage');
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); }
  catch (e) { fatal('Браузер не поддерживает WebGL — игра не может запуститься.'); return; }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
  renderer.setSize(window.innerWidth, window.innerHeight);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x8ec5ff);
  scene.fog = new THREE.Fog(0x8ec5ff, 30, 60);
  const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.08, 600);
  camera.rotation.order = 'YXZ';
  scene.add(camera);
  window.addEventListener('resize', () => {
    renderer.setSize(window.innerWidth, window.innerHeight);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  });

  const gfx = AR.initGraphics();
  FX.init(scene);

  // Небо: солнце, луна, звёзды
  const skyMat = (c) => new THREE.MeshBasicMaterial({ color: c, fog: false, depthWrite: false });
  const sun = new THREE.Mesh(new THREE.PlaneGeometry(36, 36), skyMat(0xfff1a8));
  const moon = new THREE.Mesh(new THREE.PlaneGeometry(22, 22), skyMat(0xdfe6f2));
  sun.renderOrder = moon.renderOrder = -2;
  scene.add(sun, moon);
  const starGeo = new THREE.BufferGeometry(), starPos = new Float32Array(700 * 3);
  for (let i = 0; i < 700; i++) {
    const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, r = Math.sqrt(1 - u * u);
    starPos[i * 3] = Math.cos(a) * r * 420; starPos[i * 3 + 1] = Math.abs(u) * 420; starPos[i * 3 + 2] = Math.sin(a) * r * 420;
  }
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, fog: false, transparent: true, depthWrite: false });
  const stars = new THREE.Points(starGeo, starMat);
  stars.renderOrder = -3; stars.frustumCulled = false;
  scene.add(stars);

  // Рамка выбранного блока, «трещины», мигание взведённых зарядов
  const selBox = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.004, 1.004, 1.004)), new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.55 }));
  const crackMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, depthWrite: false });
  const crackBox = new THREE.Mesh(new THREE.BoxGeometry(1.01, 1.01, 1.01), crackMat);
  selBox.visible = crackBox.visible = false;
  scene.add(selBox, crackBox);
  const fuseGeo = new THREE.BoxGeometry(1.03, 1.03, 1.03);

  // Радиоактивная пыль вокруг игрока в заражённой зоне
  const DUST = 160, dustGeo = new THREE.BufferGeometry(), dustPos = new Float32Array(DUST * 3);
  for (let i = 0; i < DUST * 3; i++) dustPos[i] = (Math.random() - 0.5) * 16;
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustMat = new THREE.PointsMaterial({ color: 0x7dff6a, size: 0.12, transparent: true, opacity: 0, depthWrite: false, map: FX.sprite });
  const dust = new THREE.Points(dustGeo, dustMat);
  dust.frustumCulled = false;
  scene.add(dust);

  // Предмет в руке
  const hand = new THREE.Group();
  hand.position.set(0.55, -0.5, -0.9);
  camera.add(hand);
  let handMesh = null, handId = -1;
  function setHand(id) {
    if (id === handId) return;
    handId = id;
    if (handMesh) {
      hand.remove(handMesh); handMesh.geometry.dispose();
      if (handMesh.material.map && handMesh.material.map !== gfx.tex) handMesh.material.map.dispose();
      handMesh.material.dispose(); handMesh = null;
    }
    if (id == null) return;
    if (ITEMS[id].block) {
      const geo = new THREE.BoxGeometry(0.38, 0.38, 0.38), uv = geo.attributes.uv, bd = BLOCKS[id], sides = [1, 1, 0, 2, 1, 1];
      for (let f = 0; f < 6; f++) {
        const t = AR.tileUV(bd.t[sides[f]]);
        for (let v = 0; v < 4; v++) { const i = f * 4 + v; uv.setXY(i, t[0] + (t[2] - t[0]) * uv.getX(i), t[1] + (t[3] - t[1]) * uv.getY(i)); }
      }
      handMesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: gfx.tex, transparent: bd.trans, depthTest: false, fog: false }));
      handMesh.rotation.set(0.35, 0.75, 0);
    } else {
      const tex = new THREE.CanvasTexture(gfx.iconCanvases[id]);
      tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.colorSpace = THREE.SRGBColorSpace;
      handMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.55), new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.5, depthTest: false, side: THREE.DoubleSide, fog: false }));
      handMesh.rotation.set(0, -0.5, 0.25);
    }
    handMesh.renderOrder = 1000;
    hand.add(handMesh);
  }

  /* ---------- мир и сохранение ---------- */
  function loadSave() {
    try {
      const s = localStorage.getItem(SAVE_KEY);
      if (!s) return null;
      const o = JSON.parse(s);
      return o && o.v === 1 && Number.isInteger(o.seed) ? o : null;
    } catch (e) { return null; }
  }
  const save = loadSave();
  const seed = save ? save.seed : (Math.random() * 2147483647) | 0;
  const world = new AR.World(scene, seed, gfx.mats);
  world.rd = settings.rd;
  const okPos = (p) => p && [p.x, p.y, p.z].every(Number.isFinite);
  const spawn = save && okPos(save.spawn) ? { x: save.spawn.x, y: save.spawn.y, z: save.spawn.z } : AR.findSpawn(seed);

  const player = {
    pos: new THREE.Vector3(spawn.x, spawn.y, spawn.z), vel: new THREE.Vector3(),
    yaw: 0, pitch: 0, hp: 20, dose: 0, onGround: false, inWater: false, underwater: false, fly: false,
    fallTop: spawn.y, lastHurt: -99,
  };
  let inv = new Array(36).fill(null), armor = null, sel = 0, cursor = null;
  let clock = 0, dayT = 0.3, days = 0;
  if (save) {
    world.decodeDiffs(save.diffs);
    const sp = save.player || {};
    if (okPos(sp)) player.pos.set(sp.x, clamp(sp.y, 1, CH + 20), sp.z);
    player.yaw = Number.isFinite(+sp.yaw) ? +sp.yaw : 0;
    player.pitch = clamp(+sp.pitch || 0, -1.55, 1.55);
    player.hp = clamp(Number.isFinite(+sp.hp) ? +sp.hp : 20, 1, 20);
    player.dose = clamp(+sp.dose || 0, 0, 990);
    player.fly = !!sp.fly && settings.creative;
    player.fallTop = player.pos.y;
    if (Array.isArray(save.inv)) inv = Array.from({ length: 36 }, (_, i) => AR.cleanStack(save.inv[i]));
    armor = AR.cleanStack(save.armor);
    if (armor && !ITEMS[armor.id].suit) armor = null;
    sel = clamp(Math.floor(+save.sel) || 0, 0, 8);
    dayT = Number.isFinite(+save.time) ? clamp(+save.time, 0, 0.9999) : 0.3;
    days = Math.max(0, Math.floor(+save.days) || 0);
    clock = Math.max(0, +save.clock || 0);
    M.decode(save.machines, world);
    Rad.zones = Array.isArray(save.zones) ? save.zones.filter((z) => z && [z.x, z.y, z.z, z.r, z.s].every(Number.isFinite)).slice(0, 40) : [];
  } else {
    inv[0] = { id: I.GEIGER, n: 1 };
    inv[1] = { id: I.ANTIRAD, n: 2 };
  }

  let started = false, resetting = false;
  function persist(manual) {
    if (resetting || !started) return;
    try {
      const p = player.pos;
      localStorage.setItem(SAVE_KEY, JSON.stringify({
        v: 1, seed, spawn, time: dayT, days, clock: Math.round(clock), sel,
        player: { x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2), yaw: +player.yaw.toFixed(3), pitch: +player.pitch.toFixed(3), hp: player.hp, dose: Math.round(player.dose), fly: player.fly },
        inv, armor, diffs: world.encodeDiffs(), machines: M.encode(),
        zones: Rad.zones.map((z) => ({ x: z.x, y: z.y, z: z.z, r: z.r, s: +z.s.toFixed(2) })),
      }));
      if (manual) toast('Мир сохранён');
    } catch (e) {
      if (manual) toast('Не удалось сохранить: хранилище браузера переполнено или отключено');
    }
  }
  window.addEventListener('beforeunload', () => persist(false));
  document.addEventListener('visibilitychange', () => { if (document.hidden) persist(false); });

  /* ---------- инвентарь ---------- */
  let hotbarDirty = true, invDirty = true, hasGeiger = false;
  function invChanged() {
    hotbarDirty = true; invDirty = true;
    hasGeiger = inv.some((s) => s && s.id === I.GEIGER);
  }
  invChanged();
  function addItem(id, n, d) {
    const max = ITEMS[id].max;
    if (d == null && max > 1) {
      for (let i = 0; i < 36 && n > 0; i++) {
        const s = inv[i];
        if (s && s.id === id && s.d == null && s.n < max) { const k = Math.min(n, max - s.n); s.n += k; n -= k; }
      }
    }
    for (let i = 0; i < 36 && n > 0; i++) {
      if (inv[i]) continue;
      const k = Math.min(n, max);
      inv[i] = { id, n: k };
      if (d != null) inv[i].d = d;
      n -= k;
    }
    invChanged();
    return n;
  }
  function give(id, n, d) {
    const left = addItem(id, n, d);
    if (left > 0) toast('Инвентарь полон: «' + ITEMS[id].name + '» потеряно (' + left + ')');
  }
  function countItem(id) { let c = 0; for (const s of inv) if (s && s.id === id) c += s.n; return c; }
  function removeItem(id, n) {
    for (let i = 35; i >= 0 && n > 0; i--) {
      const s = inv[i];
      if (!s || s.id !== id) continue;
      const k = Math.min(n, s.n);
      s.n -= k; n -= k;
      if (s.n <= 0) inv[i] = null;
    }
    invChanged();
  }
  function consumeHeld() {
    if (settings.creative) return;
    const s = inv[sel];
    if (!s) return;
    if (--s.n <= 0) inv[sel] = null;
    invChanged();
  }
  function inventoryRad() {
    let r = 0;
    for (const s of inv) if (s) r += ITEMS[s.id].rad * s.n;
    if (cursor) r += ITEMS[cursor.id].rad * cursor.n;
    return r;
  }

  /* ---------- игровые события для nuclear.js ---------- */
  let flashV = 0, shakeV = 0, hurtV = 0, machineDirty = false;
  const fuses = [];
  const game = {
    world, player,
    onMachineChange() { machineDirty = true; },
    meltdown(m) {
      M.remove(m.x, m.y, m.z);
      world.setBlock(m.x, m.y, m.z, 0);
      if (openM === m) closeUI();
      toast('☢ РАСПЛАВЛЕНИЕ АКТИВНОЙ ЗОНЫ РЕАКТОРА!');
      AR.explode(game, m.x + 0.5, m.y + 0.5, m.z + 0.5, 7, 'meltdown');
    },
    ignite(x, y, z, delay, kind, chained) { ignite(x, y, z, delay, kind, chained); },
    flash(k) { flashV = Math.max(flashV, k); },
    shake(k) { shakeV = Math.max(shakeV, k); },
    addDose(d) { if (!settings.creative) player.dose += d * (1 - suitK()); },
    hurt(a, cause) { hurt(a, cause); },
    knock(vx, vy, vz) { player.vel.x += vx; player.vel.y += vy; player.vel.z += vz; },
  };
  const suitK = () => (armor ? ITEMS[armor.id].suit : 0);

  function ignite(x, y, z, delay, kind, chained) {
    if (fuses.some((f) => f.x === x && f.y === y && f.z === z)) return;
    const mesh = new THREE.Mesh(fuseGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.4, depthWrite: false }));
    mesh.position.set(x + 0.5, y + 0.5, z + 0.5);
    scene.add(mesh);
    fuses.push({ x, y, z, t: delay, kind, chained: !!chained, mesh, last: Math.ceil(delay) });
    if (kind === B.NUKE && !chained) { toast('☢ Атомный заряд взведён! ' + Math.ceil(delay) + ' секунд — бегите как можно дальше!'); Sound.beep(1000); }
    else if (!chained) Sound.burst(0.5, 'highpass', 3000, 0.15);
  }
  function dropFuse(i) { const f = fuses[i]; scene.remove(f.mesh); f.mesh.material.dispose(); fuses.splice(i, 1); }
  function updateFuses(dt) {
    for (let i = fuses.length - 1; i >= 0; i--) {
      const f = fuses[i];
      f.t -= dt;
      const fast = f.kind !== B.NUKE || f.t < 3;
      f.mesh.material.opacity = Math.sin(clock * (fast ? 22 : 7)) > 0 ? 0.55 : 0.04;
      if (f.kind === B.NUKE) { const s = Math.ceil(f.t); if (s < f.last) { f.last = s; Sound.beep(f.t < 3 ? 1600 : 1000); } }
      const b = world.getBlock(f.x, f.y, f.z);
      if (!f.chained && b !== f.kind) { dropFuse(i); toast('Заряд обезврежен'); continue; }
      if (f.t <= 0) {
        dropFuse(i);
        if (b === f.kind) world.setBlock(f.x, f.y, f.z, 0);
        const nuke = f.kind === B.NUKE;
        AR.explode(game, f.x + 0.5, f.y + 0.5, f.z + 0.5, nuke ? 22 : 3.6, nuke ? 'nuke' : 'tnt');
      }
    }
  }

  /* ---------- здоровье ---------- */
  function hurt(a, cause) {
    if (settings.creative || mode === 'dead' || a <= 0) return;
    player.hp -= a;
    player.lastHurt = clock;
    hurtV = Math.min(0.7, hurtV + 0.25 + a * 0.03);
    Sound.hurt();
    if (player.hp <= 0) die(cause);
  }
  function die(cause) {
    if (mode === 'dead') return;
    player.hp = 0;
    $('deathCause').textContent = 'Причина: ' + cause + '.';
    setMode('dead');
  }
  function respawn() {
    player.pos.set(spawn.x, spawn.y, spawn.z);
    player.vel.set(0, 0, 0);
    player.hp = 20; player.dose = 0; player.fallTop = spawn.y;
    player.snapTop = true; // встать на поверхность: на месте появления мог остаться кратер
    lock();
  }

  /* ---------- режимы и захват мыши ---------- */
  let mode = 'start', openM = null;
  const screens = { start: $('startScreen'), pause: $('pauseScreen'), dead: $('deathScreen'), inv: $('invScreen') };
  const keys = new Set();
  let mouseL = false, mouseR = false, rTimer = 0;
  function show(name) { for (const k in screens) screens[k].hidden = k !== name; $('hud').classList.toggle('hud--menu', !!name); }
  function setMode(m) {
    mode = m;
    show(m === 'play' || m === 'resuming' ? null : m);
    if (m !== 'play') { keys.clear(); mouseL = mouseR = false; }
    if (m !== 'inv') {
      openM = null;
      if (cursor) { give(cursor.id, cursor.n, cursor.d); cursor = null; }
      $('tip').hidden = true; $('cursorItem').hidden = true;
    }
    if (m === 'pause') { persist(false); syncSettingsUI(); }
    if (m !== 'play' && m !== 'resuming' && document.pointerLockElement) document.exitPointerLock();
  }
  function lock() {
    Sound.init();
    started = true;
    if (mode !== 'play') { mode = 'resuming'; show(null); }
    try {
      const r = canvas.requestPointerLock();
      if (r && typeof r.catch === 'function') r.catch(lockFailed);
    } catch (e) { lockFailed(); }
  }
  function lockFailed() { if (mode === 'resuming') { setMode('pause'); toast('Щёлкните «Продолжить», чтобы вернуться в игру'); } }
  document.addEventListener('pointerlockchange', () => {
    if (document.pointerLockElement === canvas) { mode = 'play'; show(null); }
    else if (mode === 'play' || mode === 'resuming') setMode('pause');
  });
  document.addEventListener('pointerlockerror', lockFailed);

  /* ---------- клавиатура и мышь ---------- */
  document.addEventListener('keydown', (e) => {
    if (mode === 'play') {
      keys.add(e.code);
      if (/^Digit[1-9]$/.test(e.code)) { sel = +e.code.slice(5) - 1; hotbarDirty = true; showItemName(); }
      else if (e.code === 'KeyE') { e.preventDefault(); openInventory(); }
      else if (e.code === 'KeyF' && settings.creative) { player.fly = !player.fly; toast(player.fly ? 'Полёт включён (Пробел — вверх, C — вниз)' : 'Полёт выключен'); }
      else if (e.code === 'KeyM') { settings.sound = !settings.sound; Sound.setOn(settings.sound); saveSettings(); toast(settings.sound ? 'Звук включён' : 'Звук выключен'); }
      if (e.code === 'Space' || e.code === 'Tab') e.preventDefault();
    } else if (mode === 'inv' && (e.code === 'KeyE' || e.code === 'Escape')) {
      e.preventDefault();
      closeUI();
    }
  });
  document.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => { keys.clear(); mouseL = mouseR = false; });
  document.addEventListener('mousemove', (e) => {
    if (mode === 'play' && document.pointerLockElement === canvas) {
      const k = 0.0022 * settings.sens;
      player.yaw -= e.movementX * k;
      player.pitch = clamp(player.pitch - e.movementY * k, -1.55, 1.55);
    } else if (mode === 'inv') moveCursor(e);
  });
  canvas.addEventListener('mousedown', (e) => {
    if (mode !== 'play') return;
    if (e.button === 0) mouseL = true;
    else if (e.button === 2) { mouseR = true; rTimer = 0.3; useRMB(false); }
  });
  document.addEventListener('mouseup', (e) => { if (e.button === 0) mouseL = false; if (e.button === 2) mouseR = false; });
  document.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('wheel', (e) => {
    if (mode !== 'play') return;
    e.preventDefault();
    sel = (sel + (e.deltaY > 0 ? 1 : 8)) % 9;
    hotbarDirty = true; showItemName();
  }, { passive: false });

  /* ---------- взаимодействие с блоками ---------- */
  let target = null, mine = null, swing = 0;
  function eyePos() { return [player.pos.x, player.pos.y + 1.62, player.pos.z]; }
  function lookDir() {
    const cp = Math.cos(player.pitch);
    return [-Math.sin(player.yaw) * cp, Math.sin(player.pitch), -Math.cos(player.yaw) * cp];
  }
  function updateTarget() {
    const e = eyePos(), d = lookDir();
    target = world.raycast(e[0], e[1], e[2], d[0], d[1], d[2], 5.5, false);
  }
  function breakBlock(t) {
    const bd = BLOCKS[t.b];
    if (bd.machine) {
      const m = M.remove(t.x, t.y, t.z);
      if (m) { if (openM === m) closeUI(); m.slots.forEach((s) => { if (s) give(s.id, s.n, s.d); }); }
    }
    world.setBlock(t.x, t.y, t.z, 0);
    world.remeshAround(t.x, t.z);
    if (!settings.creative && bd.drop) give(bd.drop, 1);
    Sound.dig();
  }
  function updateMining(dt) {
    if (!mouseL || !target) { mine = null; return; }
    const bd = BLOCKS[target.b];
    if (!mine || mine.x !== target.x || mine.y !== target.y || mine.z !== target.z) mine = { x: target.x, y: target.y, z: target.z, t: 0, p: 0, snd: 0 };
    if (bd.hard < 0) { mine.p = 0; return; }
    let time = 0.15;
    if (!settings.creative) {
      const held = inv[sel], tool = held && ITEMS[held.id].tool;
      time = bd.hard / (bd.pick && tool ? tool : 1);
    }
    mine.t += dt; mine.snd -= dt;
    if (mine.snd <= 0) { mine.snd = 0.22; Sound.dig(); }
    mine.p = Math.min(1, mine.t / Math.max(0.05, time));
    swing = 0.6 + 0.4 * Math.sin(clock * 18);
    if (mine.t >= time) { breakBlock(target); mine = null; updateTarget(); }
  }
  function intersectsPlayer(x, y, z) {
    const p = player.pos;
    return x < p.x + 0.3 && x + 1 > p.x - 0.3 && z < p.z + 0.3 && z + 1 > p.z - 0.3 && y < p.y + 1.8 && y + 1 > p.y;
  }
  function placeAt(t, id) {
    const x = t.x + t.nx, y = t.y + t.ny, z = t.z + t.nz;
    if (y < 1 || y >= CH) return false;
    const cur = world.getBlock(x, y, z);
    if (cur && cur !== B.WATER) return false;
    if (SOLID[id] && intersectsPlayer(x, y, z)) return false;
    world.setBlock(x, y, z, id);
    const bd = BLOCKS[id];
    if (bd.machine) M.create(bd.machine, x, y, z);
    world.remeshAround(x, z);
    Sound.place();
    swing = 1;
    return true;
  }
  function useRMB(repeat) {
    const held = inv[sel], t = target, sneak = keys.has('ShiftLeft') || keys.has('ShiftRight');
    if (t && !sneak && !repeat) {
      const bd = BLOCKS[t.b];
      if (bd.machine) { openMachine(t.x, t.y, t.z, bd.machine); return; }
      if (t.b === B.TNT || t.b === B.NUKE) { ignite(t.x, t.y, t.z, t.b === B.NUKE ? 12 : 3, t.b, false); return; }
    }
    if (!held) return;
    const it = ITEMS[held.id];
    if (it.block) { if (t && placeAt(t, held.id)) consumeHeld(); return; }
    if (repeat) return;
    if (held.id === I.ANTIRAD) {
      if (player.dose < 1) { toast('Доза облучения и так нулевая'); return; }
      player.dose = Math.max(0, player.dose - 150);
      consumeHeld(); Sound.place();
      toast('Антирадин принят: доза снижена на 150 рад');
    } else if (it.suit) {
      const old = armor;
      armor = { id: held.id, n: 1 };
      inv[sel] = old; invChanged();
      toast('Надет: ' + it.name + ' (защита ' + Math.round(it.suit * 100) + '%)');
    } else if (held.id === I.GEIGER) {
      toast('Фон: ' + rate.toFixed(2) + ' рад/с · накоплено: ' + Math.round(player.dose) + ' рад');
    } else if (held.id === I.BUCKET) {
      const e = eyePos(), d = lookDir(), w = world.raycast(e[0], e[1], e[2], d[0], d[1], d[2], 5.5, true);
      if (w && w.b === B.WATER) {
        world.setBlock(w.x, w.y, w.z, 0); world.remeshAround(w.x, w.z);
        inv[sel] = { id: I.BUCKET_W, n: 1 }; invChanged(); Sound.place();
      }
    } else if (held.id === I.BUCKET_W) {
      if (t && placeAt(t, B.WATER) && !settings.creative) { inv[sel] = { id: I.BUCKET, n: 1 }; invChanged(); }
    }
  }

  /* ---------- физика игрока ---------- */
  const HW = 0.3, PH = 1.8;
  function collideAt(x, y, z) {
    const x0 = fl(x - HW), x1 = fl(x + HW), y0 = fl(y), y1 = fl(y + PH), z0 = fl(z - HW), z1 = fl(z + HW);
    for (let yy = y0; yy <= y1; yy++) for (let zz = z0; zz <= z1; zz++) for (let xx = x0; xx <= x1; xx++) {
      if (SOLID[world.getBlock(xx, yy, zz)]) return true;
    }
    return false;
  }
  function moveAxis(ax, amt) {
    if (!amt) return false;
    const p = player.pos, old = p[ax];
    p[ax] += amt;
    if (!collideAt(p.x, p.y, p.z)) return false;
    if (ax === 'y') p.y = amt < 0 ? fl(p.y) + 1 : fl(p.y + PH) - PH - 0.001;
    else if (amt > 0) p[ax] = fl(p[ax] + HW) - HW - 0.001;
    else p[ax] = fl(p[ax] - HW) + 1 + HW + 0.001;
    if (collideAt(p.x, p.y, p.z)) p[ax] = old;
    return true;
  }
  function physics(dt) {
    const p = player.pos, v = player.vel;
    if (!world.getChunk(fl(p.x) >> 4, fl(p.z) >> 4)) { v.set(0, 0, 0); return; }
    if (player.snapTop) {
      player.snapTop = false;
      let y = CH - 1;
      while (y > 0 && !SOLID[world.getBlock(fl(p.x), y, fl(p.z))]) y--;
      p.y = y + 1; player.fallTop = p.y;
      if (Rad.sample(world, p.x, p.y + 1, p.z) > 2) toast('☢ Место возрождения заражено — уходите отсюда!');
    }
    for (let i = 0; i < 4 && collideAt(p.x, p.y, p.z); i++) p.y = fl(p.y) + 1; // вытолкнуть, если застряли в блоке
    const fx = fl(p.x), fz = fl(p.z);
    player.inWater = world.getBlock(fx, fl(p.y + 0.3), fz) === B.WATER || world.getBlock(fx, fl(p.y + 1.2), fz) === B.WATER;
    player.underwater = world.getBlock(fx, fl(p.y + 1.62), fz) === B.WATER;
    let fw = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0), st = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
    const len = Math.hypot(fw, st);
    if (len > 1) { fw /= len; st /= len; }
    const sprint = keys.has('ShiftLeft') || keys.has('ShiftRight');
    let speed = player.fly ? (sprint ? 20 : 10) : sprint ? 5.8 : 4.3;
    if (player.inWater && !player.fly) speed *= 0.55;
    const sy = Math.sin(player.yaw), cy = Math.cos(player.yaw);
    const tx = (-sy * fw + cy * st) * speed, tz = (-cy * fw - sy * st) * speed;
    const acc = player.fly ? 10 : player.onGround ? 14 : player.inWater ? 6 : 2.5;
    const kk = Math.min(1, acc * dt);
    v.x += (tx - v.x) * kk; v.z += (tz - v.z) * kk;
    if (player.fly) {
      const ty = ((keys.has('Space') ? 1 : 0) - (keys.has('KeyC') ? 1 : 0)) * 9;
      v.y += (ty - v.y) * Math.min(1, 10 * dt);
    } else if (player.inWater) {
      v.y -= 9 * dt; v.y *= Math.exp(-2.5 * dt);
      if (keys.has('Space')) v.y += 24 * dt;
      v.y = clamp(v.y, -4, 4.5);
    } else {
      v.y = Math.max(-42, v.y - 28 * dt);
      if (keys.has('Space') && player.onGround) v.y = 8.6;
    }
    const steps = Math.max(1, Math.ceil((Math.max(Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)) * dt) / 0.35));
    const sdt = dt / steps;
    let wall = false;
    player.onGround = false;
    for (let s = 0; s < steps; s++) {
      if (moveAxis('x', v.x * sdt)) { v.x = 0; wall = true; }
      if (moveAxis('z', v.z * sdt)) { v.z = 0; wall = true; }
      if (moveAxis('y', v.y * sdt)) { if (v.y < 0) player.onGround = true; v.y = 0; }
    }
    if (player.inWater && wall && keys.has('Space')) v.y = 5;
    if (player.onGround || player.inWater || player.fly) {
      const fall = player.fallTop - p.y;
      if (player.onGround && !player.inWater && fall > 3.5) hurt(Math.floor(fall - 3), 'падение с высоты');
      player.fallTop = p.y;
    } else player.fallTop = Math.max(player.fallTop, p.y);
    if (p.y < -20) { hurt(999, 'падение в бездну'); }
    if (len > 0 && player.onGround) walkPhase += dt * (sprint ? 13 : 10);
  }
  let walkPhase = 0;

  /* ---------- радиация и здоровье ---------- */
  let envRate = 0, invRate = 0, rate = 0, radTimer = 0, alarmTimer = 0, doseStage = 0;
  function updateRadiation(dt) {
    radTimer -= dt;
    if (radTimer <= 0) {
      radTimer = 0.2;
      envRate = Rad.sample(world, player.pos.x, player.pos.y + 1, player.pos.z);
      invRate = inventoryRad();
    }
    const suit = suitK();
    rate = envRate * (1 - suit) + invRate * (1 - suit * 0.5);
    if (!settings.creative) player.dose += rate * dt;
    if (rate < 0.05) player.dose = Math.max(0, player.dose - 0.4 * dt);
    Rad.update(dt);
    if (hasGeiger) Sound.geiger(rate, dt);
    const stage = player.dose >= 750 ? 3 : player.dose >= 500 ? 2 : player.dose >= 250 ? 1 : 0;
    if (stage > doseStage) toast(['', 'Лёгкая лучевая болезнь: уходите из зоны и примите антирадин', 'Лучевая болезнь: теряете здоровье!', 'Тяжёлая лучевая болезнь! Срочно антирадин!'][stage]);
    doseStage = stage;
    if (player.dose >= 1000) { die('смертельная доза радиации'); return; }
    const drain = stage === 3 ? 0.6 : stage === 2 ? 0.2 : 0;
    if (drain && !settings.creative) {
      player.hp -= drain * dt;
      if (player.hp <= 0) { die('лучевая болезнь'); return; }
    }
    if (clock - player.lastHurt > 6 && stage === 0 && player.hp < 20) player.hp = Math.min(20, player.hp + 0.3 * dt);
    alarmTimer -= dt;
    if (alarmTimer <= 0) {
      alarmTimer = 1;
      for (const m of M.map.values()) {
        if (m.type !== 'reactor' || m.temp < 800) continue;
        if (Math.hypot(m.x - player.pos.x, m.y - player.pos.y, m.z - player.pos.z) > 40) continue;
        Sound.alarm();
        if (!m.warned) { m.warned = true; toast('⚠ Реактор перегревается (' + Math.round(m.temp) + '°C)! Опустите стержни или нажмите АЗ'); }
        break;
      }
    }
  }

  /* ---------- интерфейс: слоты ---------- */
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function slotHTML(ref, s, cls) {
    let h = '<div class="slot' + (cls ? ' ' + cls : '') + '"' + (ref ? ' data-slot="' + ref + '"' : '') + '>';
    if (s) {
      h += '<img src="' + gfx.icons[s.id] + '" alt="" draggable="false">';
      if (s.n > 1) h += '<b>' + s.n + '</b>';
      if (s.d != null) h += '<i class="dur"><u style="width:' + Math.round(s.d * 100) + '%"></u></i>';
    }
    return h + '</div>';
  }
  function renderHotbar() {
    let h = '';
    for (let i = 0; i < 9; i++) h += slotHTML(null, inv[i], i === sel ? 'sel' : '');
    $('hotbar').innerHTML = h;
    setHand(inv[sel] ? inv[sel].id : null);
    hotbarDirty = false;
  }
  let nameTimer = 0;
  function showItemName() {
    const s = inv[sel];
    $('itemName').textContent = s ? ITEMS[s.id].name : '';
    nameTimer = 1.6;
  }
  function refGet(r) {
    const [t, n] = r.split(':');
    if (t === 'i') return inv[+n];
    if (t === 'a') return armor;
    if (t === 'm') return openM ? openM.slots[+n] : null;
    return null;
  }
  function refSet(r, v) {
    const [t, n] = r.split(':');
    if (t === 'i') inv[+n] = v;
    else if (t === 'a') armor = v;
    else if (t === 'm' && openM) { openM.slots[+n] = v; machineDirty = true; }
  }
  function refAccepts(r, id) {
    const [t, n] = r.split(':');
    if (t === 'i') return true;
    if (t === 'a') return !!ITEMS[id].suit;
    if (t === 'm') return !!openM && M.accepts(openM, +n, id);
    return false;
  }
  function stackable(a, b) { return a.id === b.id && a.d == null && b.d == null; }
  function slotClick(r, button, shift) {
    if (r.startsWith('c:')) {
      const id = +r.slice(2);
      if (cursor) cursor = null;
      else if (shift) give(id, ITEMS[id].max);
      else cursor = { id, n: ITEMS[id].max };
      return;
    }
    if (shift) { quickMove(r); return; }
    const s = refGet(r);
    if (button === 0) {
      if (!cursor) { if (s) { cursor = s; refSet(r, null); } }
      else if (!s) { if (refAccepts(r, cursor.id)) { const max = r.startsWith('a') ? 1 : ITEMS[cursor.id].max; if (cursor.n > max) { refSet(r, { id: cursor.id, n: max }); cursor.n -= max; } else { refSet(r, cursor); cursor = null; } } }
      else if (stackable(s, cursor) && refAccepts(r, cursor.id)) {
        const k = Math.min(cursor.n, ITEMS[s.id].max - s.n);
        s.n += k; cursor.n -= k;
        if (cursor.n <= 0) cursor = null;
      } else if (refAccepts(r, cursor.id)) { refSet(r, cursor); cursor = s; }
    } else if (button === 2) {
      if (!cursor) {
        if (s) {
          const half = Math.ceil(s.n / 2);
          cursor = { id: s.id, n: half };
          if (s.d != null) cursor.d = s.d;
          s.n -= half;
          if (s.n <= 0) refSet(r, null);
        }
      } else if (!s) {
        if (refAccepts(r, cursor.id)) { const one = { id: cursor.id, n: 1 }; if (cursor.d != null) one.d = cursor.d; refSet(r, one); cursor.n--; }
      } else if (stackable(s, cursor) && refAccepts(r, cursor.id) && s.n < ITEMS[s.id].max) { s.n++; cursor.n--; }
      if (cursor && cursor.n <= 0) cursor = null;
    }
    machineDirty = true;
    invChanged();
  }
  function moveInto(s, from, to) {
    const max = ITEMS[s.id].max;
    for (let i = from; i < to && s.n > 0; i++) { const o = inv[i]; if (o && stackable(o, s) && o.n < max) { const k = Math.min(s.n, max - o.n); o.n += k; s.n -= k; } }
    for (let i = from; i < to && s.n > 0; i++) if (!inv[i]) { inv[i] = { id: s.id, n: s.n }; if (s.d != null) inv[i].d = s.d; s.n = 0; }
  }
  function quickMove(r) {
    const s = refGet(r);
    if (!s) return;
    const [t, n] = r.split(':');
    if (t === 'm' || t === 'a') {
      moveInto(s, 0, 36);
      if (s.n <= 0) refSet(r, null);
    } else if (openM) {
      for (let i = 0; i < openM.slots.length && s.n > 0; i++) {
        if (!M.accepts(openM, i, s.id)) continue;
        const o = openM.slots[i];
        if (!o) { openM.slots[i] = { id: s.id, n: s.n }; if (s.d != null) openM.slots[i].d = s.d; s.n = 0; }
        else if (stackable(o, s)) { const k = Math.min(s.n, ITEMS[s.id].max - o.n); o.n += k; s.n -= k; }
      }
      if (s.n <= 0) refSet(r, null);
      machineDirty = true;
    } else if (ITEMS[s.id].suit && !armor) {
      armor = s; refSet(r, null);
    } else {
      const i = +n;
      refSet(r, null);
      const tmp = { id: s.id, n: s.n, d: s.d };
      if (i < 9) moveInto(tmp, 9, 36); else moveInto(tmp, 0, 9);
      if (tmp.n > 0) { const back = { id: s.id, n: tmp.n }; if (s.d != null) back.d = s.d; refSet(r, back); }
    }
    invChanged();
  }

  /* ---------- окно инвентаря / крафта / машины ---------- */
  function recipeOK(r) { return settings.creative || r.need.every((q) => countItem(q[0]) >= q[1]); }
  function craft(idx) {
    const r = AR.RECIPES[idx];
    if (!r || !recipeOK(r)) return;
    if (!settings.creative) r.need.forEach((q) => removeItem(q[0], q[1]));
    give(r.out[0], r.out[1]);
    Sound.place();
  }
  function craftHTML() {
    let h = '<h3>Создание предметов</h3><div class="craft">';
    AR.RECIPES.forEach((r, i) => {
      const ok = recipeOK(r), out = ITEMS[r.out[0]];
      h += '<div class="recipe' + (ok ? ' ok' : '') + '"><span class="r-out"><img src="' + gfx.icons[out.id] + '" alt=""><em>' + esc(out.name) + (r.out[1] > 1 ? ' ×' + r.out[1] : '') + '</em></span><span class="r-need">';
      r.need.forEach((q) => {
        const have = countItem(q[0]) >= q[1];
        h += '<span class="need' + (have ? '' : ' miss') + '" title="' + esc(ITEMS[q[0]].name) + '"><img src="' + gfx.icons[q[0]] + '" alt="">' + q[1] + '</span>';
      });
      h += '</span><button type="button" data-craft="' + i + '"' + (ok ? '' : ' disabled') + '>Создать</button></div>';
    });
    h += '</div><p class="muted small">Печь: руда → слитки, песок → стекло, бревно → уголь. Центрифуга: урановая руда → 2 природного урана; 2 природного → 1 обогащённый; отработанный ТВЭЛ → плутоний.</p>';
    if (settings.creative) {
      h += '<h3>Все предметы (творческий режим)</h3><div class="grid grid--cat">';
      AR.ITEM_ORDER.forEach((id) => { h += slotHTML('c:' + id, { id, n: 1 }); });
      h += '</div><p class="muted small">Щелчок — взять стопку, Shift+щелчок — сразу в инвентарь. Щелчок с предметом в руке — выбросить его.</p>';
    }
    return h;
  }
  const MNAME = { furnace: 'Печь', centrifuge: 'Центрифуга', reactor: 'Ядерный реактор' };
  function machineHTML(m) {
    const sl = (i) => '<span id="ms' + i + '">' + slotHTML('m:' + i, m.slots[i]) + '</span>';
    let h = '<h3>' + MNAME[m.type] + '</h3>';
    if (m.type === 'reactor') {
      h += '<div class="rods"><small>Топливные стержни (ТВЭЛы)</small><div>' + sl(0) + sl(1) + sl(2) + sl(3) + '</div></div>' +
        '<div class="gauge"><i><u id="rTempBar"></u></i><span>0°</span><span>1200°C — расплав</span></div>' +
        '<dl class="rstats"><div><dt>Температура</dt><dd id="rTemp"></dd></div><div><dt>Активность</dt><dd id="rAct"></dd></div>' +
        '<div><dt>Мощность</dt><dd id="rPow"></dd></div><div><dt>Запас энергии</dt><dd id="rEn"></dd></div>' +
        '<div><dt>Охлаждение (вода рядом)</dt><dd id="rWater"></dd></div></dl>' +
        '<label class="ctrl"><span>Управляющие стержни введены: <b id="rCtrlVal"></b></span><input type="range" id="rCtrl" min="0" max="100" step="1"></label>' +
        '<button type="button" class="danger" id="rScram">АЗ — аварийная защита (ввести все стержни)</button>' +
        '<p class="muted small" id="rHint">Чем меньше введены управляющие стержни, тем сильнее реакция. Ставьте воду вокруг реактора (до 2 блоков) — она охлаждает. При 1200°C — расплав и взрыв. Энергия реактора питает центрифуги в радиусе 12 блоков.</p>';
    } else {
      h += '<div class="mach"><div class="mach__col"><small>Сырьё</small>' + sl(0) + '<small>Топливо</small>' + sl(1) + '</div>' +
        '<div class="mach__mid"><span id="mFire" class="fire">🔥</span><i class="prog"><u id="mProg"></u></i></div>' +
        '<div class="mach__col"><small>Результат</small>' + sl(2) + '</div></div><p class="muted" id="mInfo"></p>' +
        '<p class="muted small">' + (m.type === 'furnace'
          ? 'Плавит руду в слитки, песок — в стекло, булыжник — в камень, бревно — в уголь. Топливо: уголь, бревно, доски, палки.'
          : 'Урановая руда → 2 природного урана. 2 природного урана → 1 обогащённый. Отработанный ТВЭЛ → плутоний. Работает на угле или на энергии реактора поблизости.') + '</p>';
    }
    return h;
  }
  let lastSig = '', uiTimer = 0;
  function renderInvUI() {
    if (mode !== 'inv') return;
    const L = $('leftPane');
    if (openM) {
      if (!L.dataset.machine) {
        L.innerHTML = machineHTML(openM);
        L.dataset.machine = '1';
        lastSig = JSON.stringify(openM.slots);
        const rc = $('rCtrl');
        if (rc) {
          rc.value = Math.round(openM.control * 100);
          rc.addEventListener('input', () => { if (openM) openM.control = clamp(+rc.value / 100, 0, 1); });
          $('rScram').addEventListener('click', () => { if (openM) { openM.control = 1; rc.value = 100; toast('АЗ: все стержни введены'); } });
        }
      }
    }
    if (invDirty || machineDirty || !L.innerHTML) {
      let h = '';
      for (let i = 9; i < 36; i++) h += slotHTML('i:' + i, inv[i]);
      $('invMain').innerHTML = h;
      h = '';
      for (let i = 0; i < 9; i++) h += slotHTML('i:' + i, inv[i], i === sel ? 'sel' : '');
      $('invHot').innerHTML = h;
      $('armorSlot').innerHTML = slotHTML('a:0', armor);
      if (!openM) { L.innerHTML = craftHTML(); delete L.dataset.machine; }
      invDirty = false;
    }
    renderCursor();
  }
  function updateMachineUI() {
    const m = openM;
    if (!m) return;
    if (!M.map.has(M.key(m.x, m.y, m.z)) || player.pos.distanceTo(new THREE.Vector3(m.x + 0.5, m.y, m.z + 0.5)) > 8) { closeUI(); return; }
    const sig = JSON.stringify(m.slots);
    if (sig !== lastSig || machineDirty) {
      lastSig = sig; machineDirty = false;
      m.slots.forEach((s, i) => { const el = $('ms' + i); if (el) el.innerHTML = slotHTML('m:' + i, s); });
    }
    if (m.type === 'reactor') {
      const t = m.temp, bar = $('rTempBar');
      if (!bar) return;
      bar.style.width = clamp(t / 12, 0, 100) + '%';
      bar.className = t > 900 ? 'hot' : t > 500 ? 'warm' : '';
      $('rTemp').textContent = Math.round(t) + ' °C';
      $('rTemp').className = t > 900 ? 'bad' : t > 500 ? 'warn' : '';
      $('rAct').textContent = m.activity.toFixed(2);
      $('rPow').textContent = Math.round(m.power) + ' кВт';
      $('rEn').textContent = Math.round(m.energy) + ' / 5000';
      $('rWater').textContent = m.water.toFixed(1) + ' блоков';
      $('rCtrlVal').textContent = Math.round(m.control * 100) + '%';
    } else {
      const r = M.recipe(m), prog = $('mProg');
      if (!prog) return;
      prog.style.width = (r ? clamp(m.prog / r.time, 0, 1) * 100 : 0) + '%';
      $('mFire').classList.toggle('on', m.burn > 0 || m.active);
      let info;
      if (m.active) info = 'Работает' + (m.src ? ' (питание: ' + m.src + ')' : '');
      else if (!m.slots[0]) info = 'Положите сырьё в левый верхний слот.';
      else if (!r) info = 'Этот предмет здесь не обрабатывается.';
      else if (m.slots[0].n < r.n) info = 'Нужно минимум ' + r.n + ' шт. сырья.';
      else if (m.slots[2] && (m.slots[2].id !== r.out || m.slots[2].n + r.k > ITEMS[m.slots[2].id].max)) info = 'Заберите результат — слот занят.';
      else info = m.type === 'centrifuge' ? 'Нужно топливо или работающий реактор рядом (до 12 блоков).' : 'Нужно топливо (уголь, дерево).';
      $('mInfo').textContent = info;
    }
  }
  function renderCursor() {
    const el = $('cursorItem');
    if (!cursor) { el.hidden = true; return; }
    el.hidden = false;
    el.innerHTML = '<img src="' + gfx.icons[cursor.id] + '" alt="">' + (cursor.n > 1 ? '<b>' + cursor.n + '</b>' : '');
  }
  function moveCursor(e) {
    const el = $('cursorItem');
    el.style.left = e.clientX + 'px'; el.style.top = e.clientY + 'px';
    const tip = $('tip'), sl = e.target.closest && e.target.closest('[data-slot]');
    let s = null;
    if (sl) { const r = sl.dataset.slot; s = r.startsWith('c:') ? { id: +r.slice(2), n: 1 } : refGet(r); }
    if (s && !cursor) {
      let t = ITEMS[s.id].name;
      if (s.d != null) t += ' — ресурс ' + Math.round(s.d * 100) + '%';
      if (ITEMS[s.id].rad) t += ' ☢';
      tip.textContent = t; tip.hidden = false;
      tip.style.left = e.clientX + 14 + 'px'; tip.style.top = e.clientY + 14 + 'px';
    } else tip.hidden = true;
  }
  $('invScreen').addEventListener('mousedown', (e) => {
    const sl = e.target.closest('[data-slot]');
    if (!sl) return;
    e.preventDefault();
    slotClick(sl.dataset.slot, e.button, e.shiftKey);
    renderInvUI();
    updateMachineUI();
    $('tip').hidden = true;
  });
  $('invScreen').addEventListener('click', (e) => {
    const b = e.target.closest('[data-craft]');
    if (b) { craft(+b.dataset.craft); renderInvUI(); return; }
    if (e.target.id === 'btnCloseInv') closeUI();
  });
  function openInventory() {
    openM = null;
    $('leftPane').innerHTML = ''; delete $('leftPane').dataset.machine;
    $('invTitle').textContent = 'Инвентарь';
    setMode('inv');
    invDirty = true; renderInvUI();
  }
  function openMachine(x, y, z, type) {
    openM = M.get(x, y, z) || M.create(type, x, y, z);
    $('leftPane').innerHTML = ''; delete $('leftPane').dataset.machine;
    $('invTitle').textContent = 'Инвентарь';
    setMode('inv');
    invDirty = true; machineDirty = true; renderInvUI(); updateMachineUI();
  }
  function closeUI() {
    if (cursor) { give(cursor.id, cursor.n, cursor.d); cursor = null; }
    openM = null;
    $('tip').hidden = true; $('cursorItem').hidden = true;
    if (mode === 'inv') lock();
  }

  /* ---------- меню ---------- */
  function syncSettingsUI() {
    $('setRd').value = settings.rd; $('setRdVal').textContent = settings.rd;
    $('setSens').value = settings.sens; $('setSensVal').textContent = settings.sens.toFixed(1);
    $('setSound').checked = settings.sound;
    $('setCreative').checked = settings.creative;
  }
  $('setRd').addEventListener('input', (e) => { settings.rd = clamp(+e.target.value, 2, 8); world.rd = settings.rd; $('setRdVal').textContent = settings.rd; saveSettings(); });
  $('setSens').addEventListener('input', (e) => { settings.sens = clamp(+e.target.value, 0.3, 3); $('setSensVal').textContent = settings.sens.toFixed(1); saveSettings(); });
  $('setSound').addEventListener('change', (e) => { settings.sound = e.target.checked; Sound.setOn(settings.sound); saveSettings(); });
  $('setCreative').addEventListener('change', (e) => {
    settings.creative = e.target.checked;
    if (!settings.creative) player.fly = false;
    saveSettings(); invDirty = true;
    toast(settings.creative ? 'Творческий режим: бессмертие, быстрая добыча, F — полёт, все предметы в инвентаре (E)' : 'Обычный режим');
  });
  $('btnResume').addEventListener('click', lock);
  $('btnSave').addEventListener('click', () => persist(true));
  $('btnPlay').addEventListener('click', lock);
  $('btnRespawn').addEventListener('click', respawn);
  function armNewWorld(btn) {
    if (btn.dataset.armed) {
      resetting = true;
      try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* ничего */ }
      location.reload();
      return;
    }
    btn.dataset.armed = '1';
    const old = btn.textContent;
    btn.textContent = 'Точно? Нажмите ещё раз — мир будет удалён';
    setTimeout(() => { delete btn.dataset.armed; btn.textContent = old; }, 3500);
  }
  $('btnNew').addEventListener('click', (e) => armNewWorld(e.currentTarget));
  $('btnNewWorld').addEventListener('click', (e) => armNewWorld(e.currentTarget));
  if (save) { $('btnPlay').textContent = 'Продолжить'; $('loadInfo').textContent = 'Найден сохранённый мир.'; }
  else $('btnNew').hidden = true;
  if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches && !window.matchMedia('(pointer: fine)').matches) {
    $('touchNote').hidden = false;
  }

  let toastTimer = 0;
  function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); toastTimer = 4; }

  /* ---------- небо и время суток ---------- */
  const sunDir = new THREE.Vector3();
  let light = 1;
  function updateSky(dt) {
    dayT += dt / DAY_LEN;
    if (dayT >= 1) { dayT -= 1; days++; }
    const a = dayT * Math.PI * 2, elev = -Math.cos(a);
    const dl = clamp(elev * 2.2 + 0.4, 0.15, 1);
    light = dl;
    let r = lerp(0.04, 0.56, dl), g = lerp(0.06, 0.78, dl), b = lerp(0.13, 1, dl);
    const sunset = clamp(1 - Math.abs(elev) / 0.3, 0, 1) * 0.6;
    r = lerp(r, 1, sunset * 0.7); g = lerp(g, 0.55, sunset * 0.6); b = lerp(b, 0.42, sunset * 0.6);
    const k = clamp(rate / 12, 0, 0.55);
    r = lerp(r, 0.2 * dl + 0.05, k); g = lerp(g, 0.7 * dl + 0.15, k); b = lerp(b, 0.22 * dl + 0.05, k);
    let far = world.rd * 16 - 6, near = far * 0.55 * (1 - k);
    if (player.underwater) { r = 0.08 * dl + 0.02; g = 0.22 * dl + 0.04; b = 0.5 * dl + 0.08; near = 0.5; far = 16; }
    scene.background.setRGB(r, g, b, THREE.SRGBColorSpace);
    scene.fog.color.copy(scene.background);
    scene.fog.near = near; scene.fog.far = far;
    const lin = Math.pow(dl, 2.2);
    gfx.mats.solid.color.setScalar(lin);
    gfx.mats.trans.color.setScalar(lin);
    gfx.mats.glow.color.setScalar(Math.pow(0.85 + 0.15 * Math.sin(clock * 3), 2.2));
    if (handMesh) handMesh.material.color.setScalar(Math.max(lin, 0.25));
    sunDir.set(-Math.sin(a), -Math.cos(a), 0.25).normalize();
    sun.position.copy(camera.position).addScaledVector(sunDir, 400); sun.lookAt(camera.position);
    moon.position.copy(camera.position).addScaledVector(sunDir, -400); moon.lookAt(camera.position);
    stars.position.copy(camera.position);
    starMat.opacity = clamp(1 - dl * 1.5, 0, 1);
  }

  /* ---------- HUD ---------- */
  let hudTimer = 0;
  function updateHUD(dt) {
    if (hotbarDirty) renderHotbar();
    if (toastTimer > 0 && (toastTimer -= dt) <= 0) $('toast').classList.remove('show');
    if (nameTimer > 0 && (nameTimer -= dt) <= 0) $('itemName').textContent = '';
    $('flashFx').style.opacity = flashV.toFixed(3);
    $('hurtFx').style.opacity = hurtV.toFixed(3);
    $('waterFx').style.opacity = player.underwater ? '1' : '0';
    const vig = clamp(rate / 8, 0, 0.75) + (player.dose > 250 ? 0.12 + 0.08 * Math.sin(clock * 4) : 0);
    $('vignette').style.opacity = clamp(vig, 0, 0.85).toFixed(3);
    const mb = $('mineBar');
    if (mine && mine.p > 0) { mb.hidden = false; $('mineFill').style.width = mine.p * 100 + '%'; } else mb.hidden = true;
    if ((hudTimer -= dt) > 0) return;
    hudTimer = 0.1;
    const p = player.pos;
    const hh = fl(dayT * 24), mm = fl((dayT * 24 - hh) * 60);
    $('hudInfo').textContent = 'X ' + fl(p.x) + ' · Y ' + fl(p.y) + ' · Z ' + fl(p.z) + ' · день ' + (days + 1) + ', ' + String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0') + (settings.creative ? ' · творческий' : '') + (player.fly ? ' · полёт' : '');
    $('hpFill').style.width = clamp(player.hp / 20, 0, 1) * 100 + '%';
    $('hpText').textContent = Math.ceil(Math.max(0, player.hp));
    $('doseFill').style.width = clamp(player.dose / 10, 0, 100) + '%';
    $('doseText').textContent = Math.round(player.dose) + ' рад';
    $('doseFill').className = player.dose > 750 ? 'bad' : player.dose > 250 ? 'warn' : '';
    $('rateText').textContent = hasGeiger ? rate.toFixed(2) : '—';
    $('geigerBox').classList.toggle('danger', hasGeiger && rate > 2);
    $('geigerBox').title = hasGeiger ? 'Мощность дозы' : 'Нужен счётчик Гейгера в инвентаре';
    $('suitText').textContent = armor ? ITEMS[armor.id].name + ' −' + Math.round(suitK() * 100) + '%' : '';
    let ti = '';
    if (target) {
      const bd = BLOCKS[target.b];
      ti = bd.name;
      if (bd.machine) {
        const m = M.get(target.x, target.y, target.z);
        if (m && m.type === 'reactor') ti += ' — ' + Math.round(m.temp) + '°C';
        ti += ' · ПКМ — открыть';
      } else if (target.b === B.TNT || target.b === B.NUKE) ti += ' · ПКМ — поджечь';
      if (bd.rad) ti += ' ☢';
    }
    $('targetInfo').textContent = ti;
    let near = null;
    for (const f of fuses) if (f.kind === B.NUKE && (!near || f.t < near.t)) near = f;
    const cd = $('countdown');
    if (near) { cd.hidden = false; cd.textContent = '☢ ' + Math.max(0, near.t).toFixed(1); } else cd.hidden = true;
  }

  /* ---------- главный цикл ---------- */
  let last = performance.now(), autosave = 60;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    world.update(player.pos.x, player.pos.z, mode === 'start' ? 22 : 6);
    if (mode === 'start') {
      const n = world.pending(player.pos.x, player.pos.z);
      if (!save) $('loadInfo').textContent = n ? 'Генерация мира… осталось участков: ' + n : 'Мир готов.';
    }
    const active = mode === 'play' || mode === 'inv' || mode === 'resuming';
    if (active) {
      clock += dt;
      if (mode === 'play') updateTarget(); else target = null;
      physics(dt);
      updateMining(dt);
      if (mouseR && mode === 'play') { rTimer -= dt; if (rTimer <= 0) { rTimer = 0.22; useRMB(true); } }
      M.update(dt, game);
      updateFuses(dt);
      updateRadiation(dt);
      updateSky(dt);
      if (mode === 'inv' && (uiTimer -= dt) <= 0) { uiTimer = 0.1; renderInvUI(); updateMachineUI(); }
      if ((autosave -= dt) <= 0) { autosave = 60; persist(false); }
    } else updateSky(0);
    // камера
    const p = player.pos;
    camera.position.set(p.x, p.y + 1.62, p.z);
    if (shakeV > 0.01) {
      camera.position.x += (Math.random() - 0.5) * shakeV * 0.3;
      camera.position.y += (Math.random() - 0.5) * shakeV * 0.3;
      shakeV = Math.max(0, shakeV - dt * 0.8);
    }
    camera.rotation.set(player.pitch, player.yaw, 0);
    hand.position.set(0.55 + Math.cos(walkPhase) * 0.02, -0.5 + Math.abs(Math.sin(walkPhase)) * 0.025 - swing * 0.08, -0.9);
    hand.rotation.x = -swing * 0.7;
    if (!mine) swing = Math.max(0, swing - dt * 4);
    // выделение блока
    if (target && mode === 'play') {
      selBox.visible = true; selBox.position.set(target.x + 0.5, target.y + 0.5, target.z + 0.5);
      crackBox.visible = !!(mine && mine.p > 0);
      if (crackBox.visible) { crackBox.position.copy(selBox.position); crackMat.opacity = mine.p * 0.55; }
    } else selBox.visible = crackBox.visible = false;
    // радиоактивная пыль
    dustMat.opacity = clamp((rate - 0.5) / 6, 0, 0.9);
    dust.visible = dustMat.opacity > 0.01;
    if (dust.visible) {
      for (let i = 0; i < DUST; i++) {
        dustPos[i * 3 + 1] += dt * (0.3 + (i % 5) * 0.1);
        if (dustPos[i * 3 + 1] > 8) dustPos[i * 3 + 1] = -8;
      }
      dustGeo.attributes.position.needsUpdate = true;
      dust.position.set(p.x, p.y + 1, p.z);
    }
    flashV = Math.max(0, flashV - dt * 0.45);
    hurtV = Math.max(0, hurtV - dt * 1.2);
    FX.update(dt);
    updateHUD(dt);
    renderer.render(scene, camera);
  }
  show('start');
  requestAnimationFrame(frame);
})();
