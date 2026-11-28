/* GPU Drift: самолёты. Модели (Airbus A320 — главная, Boeing 737, Cessna 172, истребитель) собираются кодом из геометрии:
   фюзеляж с нарисованной ливреей (окна салона, кабины, двери, надпись), крыло с профилем, стреловидностью и V-образностью,
   закрылки, предкрылки, интерцепторы, элероны, рули, двигатели с вращающимся вентилятором, убирающееся шасси, огни.
   Модель полёта упрощённая, но с реальными числами (масса, площадь крыла, тяга, сваливание, закрылки, шасси, торможение).
   У Airbus включена «защита» как в fly-by-wire: ручка задаёт угол атаки, самолёт держит траекторию и не сваливается.
   Управление: W/S штурвал, A/D крен, Q/E руль, Shift/C тяга, F закрылки, X шасси, B воздушные тормоза, Пробел тормоза колёс,
   N огни, V вид из кабины, R возврат на полосу. */
(() => {
  'use strict';
  const THREE = window.THREE;
  if (!THREE) return;

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const D2R = Math.PI / 180;
  const G = 9.81;
  const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

  /* ---------- Данные моделей ---------- */

  const MODELS = {
    a320: { name: 'Airbus A320', kind: 'airliner', L: 37.57, R: 1.975, mass: 62000, S: 122.6, Tmax: 190000, vThr: 420, jet: true,
      CL0: 0.2, CLa: 5.0, CLmax: 1.5, dCL0f: 0.9, dCLmaxf: 0.9, CD0: 0.025, k: 0.045, dCDgear: 0.02, dCDflaps: 0.03, dCDspoil: 0.05,
      vRot: 72, vRef: 90, rollRate: 0.6, yawRate: 0.25, steerRate: 0.5, groundOffset: 3.35, bellyOffset: 2.0, maxPitchGround: 12 * D2R,
      protect: true, crashVs: 6.5, hardVs: 3.4, camDist: 50, camH: 13, cockpit: [17.1, 0.75, 0], previewDist: 64, shadow: 60, braking: 0.32, rolling: 0.025 },
    b737: { name: 'Boeing 737-800', kind: 'airliner', L: 39.5, R: 1.88, mass: 66000, S: 125.0, Tmax: 200000, vThr: 420, jet: true,
      CL0: 0.2, CLa: 5.0, CLmax: 1.5, dCL0f: 0.9, dCLmaxf: 0.9, CD0: 0.026, k: 0.045, dCDgear: 0.02, dCDflaps: 0.03, dCDspoil: 0.05,
      vRot: 74, vRef: 90, rollRate: 0.6, yawRate: 0.25, steerRate: 0.5, groundOffset: 3.2, bellyOffset: 1.95, maxPitchGround: 12 * D2R,
      protect: false, crashVs: 6.5, hardVs: 3.4, camDist: 52, camH: 13, cockpit: [18.0, 0.7, 0], previewDist: 66, shadow: 60, braking: 0.32, rolling: 0.025 },
    cessna: { name: 'Cessna 172', kind: 'cessna', L: 8.3, R: 0.62, mass: 1100, S: 16.2, Tmax: 4500, vThr: 100, jet: false,
      CL0: 0.35, CLa: 5.0, CLmax: 1.65, dCL0f: 0.4, dCLmaxf: 0.5, CD0: 0.032, k: 0.075, dCDgear: 0.0, dCDflaps: 0.04, dCDspoil: 0.0,
      vRot: 27, vRef: 40, rollRate: 1.2, yawRate: 0.5, steerRate: 0.7, groundOffset: 1.25, bellyOffset: 0.8, maxPitchGround: 14 * D2R,
      protect: false, crashVs: 4.0, hardVs: 2.0, camDist: 15, camH: 4.2, cockpit: [0.9, 0.55, 0.0], previewDist: 17, shadow: 26, braking: 0.4, rolling: 0.03, fixedGear: true },
    fighter: { name: 'Истребитель', kind: 'fighter', L: 15.0, R: 0.85, mass: 11000, S: 28, Tmax: 100000, vThr: 900, jet: true, burner: true,
      CL0: 0.05, CLa: 4.0, CLmax: 1.4, dCL0f: 0.3, dCLmaxf: 0.4, CD0: 0.018, k: 0.13, dCDgear: 0.02, dCDflaps: 0.02, dCDspoil: 0.06,
      vRot: 85, vRef: 140, rollRate: 3.4, yawRate: 0.5, steerRate: 0.6, groundOffset: 2.0, bellyOffset: 1.0, maxPitchGround: 14 * D2R,
      protect: false, crashVs: 5.0, hardVs: 3.0, camDist: 28, camH: 7, cockpit: [3.2, 0.95, 0], previewDist: 30, shadow: 30, braking: 0.4, rolling: 0.03 },
  };
  const MODEL_IDS = Object.keys(MODELS);
  // топливо (кг), расход при полной тяге (кг/с), предельные скорости (м/с): шасси и закрылки по положениям
  Object.assign(MODELS.a320, { fuel0: 9000, burn: 3.4, vLE: 143, vFE: [999, 118, 110, 100, 92] });
  Object.assign(MODELS.b737, { fuel0: 9000, burn: 3.5, vLE: 143, vFE: [999, 118, 110, 100, 92] });
  Object.assign(MODELS.cessna, { fuel0: 150, burn: 0.012 });
  Object.assign(MODELS.fighter, { fuel0: 3200, burn: 2.6, vLE: 220 });

  /* ---------- Текстуры ---------- */

  const cvs = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const mkTex = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  let GLOW = null;
  const glowTex = () => GLOW || (GLOW = (() => {
    const c = cvs(64, 64), g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.3, 'rgba(255,255,255,.45)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, 64, 64); return mkTex(c);
  })());

  /** Ливрея фюзеляжа: u — по окружности (0 = бок +Z, 0.5 = бок −Z, 0.75 = верх, 0.25 = низ), v — вдоль (низ картинки = хвост). */
  function fuselageTexture(M, cfg, opt = {}) {
    const W = opt.small ? 1024 : 2048, H = W, c = cvs(W, H), g = c.getContext('2d');
    const L = M.L, R = M.R, circ = 2 * Math.PI * R, sx = W / circ, sy = H / L;     // пикселей на метр
    const accent = cfg.livery, text = (cfg.airline == null ? 'SKY AIR' : cfg.airline).toUpperCase(), plain = !text || /^#f{6}$/i.test(accent);   // plain — чисто белый самолёт без ливреи
    const yPx = (x) => (0.5 - x / L) * H;                                           // x — метры от центра, нос +
    const uPx = (side, deg) => (side > 0 ? 1 - deg / 360 : 0.5 + deg / 360) * W;     // угол над горизонталью борта
    const wrapRect = (x0, y0, x1, y1) => { for (const o of [-W, 0, W]) g.fillRect(x0 + o, y0, x1 - x0, y1 - y0); };
    // база: белый верх, светло-серое брюхо
    const base = g.createLinearGradient(0, 0, W, 0);
    for (const [p, col] of [[0, '#eef0f2'], [0.12, '#f4f5f7'], [0.25, '#d9dde1'], [0.38, '#f0f2f4'], [0.5, '#eef0f2'], [0.75, '#fbfbfc'], [1, '#eef0f2']]) base.addColorStop(p, col);
    g.fillStyle = base; g.fillRect(0, 0, W, H);
    // грязные потёки и стыки панелей
    g.fillStyle = 'rgba(70,70,76,.05)'; for (let i = 0; i < 120; i++) g.fillRect(Math.random() * W, Math.random() * H, 1 + Math.random() * 3, 20 + Math.random() * 90);
    g.strokeStyle = 'rgba(60,60,66,.16)'; g.lineWidth = 1.2;
    for (let x = -L / 2 + 1.2; x < L / 2; x += 1.9) { g.beginPath(); g.moveTo(0, yPx(x)); g.lineTo(W, yPx(x)); g.stroke(); }
    for (let k = 0; k < 8; k++) { g.beginPath(); g.moveTo(k * W / 8, 0); g.lineTo(k * W / 8, H); g.stroke(); }
    // обтекатель радара
    g.fillStyle = '#f1f3f5'; g.fillRect(0, 0, W, yPx(L / 2 - 1.5));
    g.strokeStyle = 'rgba(60,64,72,.32)'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, yPx(L / 2 - 1.5)); g.lineTo(W, yPx(L / 2 - 1.5)); g.stroke();
    // полоса («cheatline»): с лёгким подъёмом к хвосту
    for (const side of plain ? [] : [1, -1]) {
      g.fillStyle = accent; g.beginPath();
      const pts = []; for (let i = 0; i <= 40; i++) { const x = L / 2 - 2.5 - (L - 5) * i / 40, th = -4 + 7 * Math.pow(i / 40, 1.4); pts.push([x, th]); }
      for (const [x, th] of pts) g.lineTo(uPx(side, th - 2.2) + 0, yPx(x)); for (const [x, th] of pts.reverse()) g.lineTo(uPx(side, th + 2.2), yPx(x));
      g.closePath(); if (side > 0) { for (const o of [-W, 0, W]) { g.save(); g.translate(o, 0); g.fill(); g.restore(); } } else g.fill();
    }
    // окна салона
    const winTop = 17, winBot = 8;
    g.fillStyle = '#1a222e';
    for (const side of [1, -1]) for (let x = L / 2 - 6.4; x > -L / 2 + 6.2; x -= 0.76) {
      if (Math.abs(x - (L * 0.07)) < 0.55 || Math.abs(x + L * 0.17) < 0.55 || Math.abs(x - 1.9) < 0.7 || Math.abs(x + 2.6) < 0.7) continue;    // двери и аварийные выходы
      for (const o of [-W, 0, W]) { const a = uPx(side, winBot) + o, b = uPx(side, winTop) + o; g.beginPath(); g.ellipse((a + b) / 2, yPx(x), Math.abs(b - a) / 2, 0.17 * sy, 0, 0, 7); g.fill(); }
    }
    // двери
    g.strokeStyle = 'rgba(30,34,42,.55)'; g.lineWidth = 2.5;
    for (const side of [1, -1]) for (const x of [L / 2 - 5.2, -L / 2 + 6.4]) for (const o of [-W, 0, W]) { const a = uPx(side, -30) + o, b = uPx(side, 28) + o; g.strokeRect(Math.min(a, b), yPx(x + 0.45), Math.abs(b - a), 0.9 * sy); }
    // кабина: лобовые стёкла (две створки на борт) и боковые форточки
    const rectSide = (side, d0, d1, xTail, xNose) => { for (const o of [-W, 0, W]) { const a = uPx(side, d0) + o, b = uPx(side, d1) + o; g.fillRect(Math.min(a, b), yPx(xNose), Math.abs(b - a), yPx(xTail) - yPx(xNose)); } };
    g.fillStyle = '#10161f';
    for (const side of [1, -1]) {
      rectSide(side, 18, 54, L / 2 - 3.0, L / 2 - 2.2); rectSide(side, 18, 54, L / 2 - 2.1, L / 2 - 1.45);   // лобовые стёкла
      rectSide(side, 6, 21, L / 2 - 4.3, L / 2 - 3.2);                                                          // боковые окна
    }
    g.fillStyle = '#4b5057'; for (const side of [1, -1]) rectSide(side, 54, 62, L / 2 - 3.0, L / 2 - 1.45);
    // надпись авиакомпании
    const label = (side, x, deg, rot) => {
      g.save(); g.translate(uPx(side, deg), yPx(x)); g.rotate(rot); g.scale(sy / 100, sx / 100);
      g.font = 'bold 125px Arial, Helvetica, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = accent; g.fillText(text, 0, 0); g.restore();
    };
    if (text) { label(1, 1.0, 4, -Math.PI / 2); label(-1, 1.0, 4, Math.PI / 2); }
    // регистрация и модель
    const small = (side, x, deg, rot, s) => { if (plain) return; g.save(); g.translate(uPx(side, deg), yPx(x)); g.rotate(rot); g.scale(sy / 100, sx / 100); g.font = 'bold 36px Arial'; g.textAlign = 'center'; g.fillStyle = '#44484f'; g.fillText(s, 0, 0); g.restore(); };
    small(1, -L / 2 + 5.3, 14, -Math.PI / 2, 'SA-' + M.name.replace(/[^0-9A-Z]/gi, '').slice(-4)); small(-1, -L / 2 + 5.3, 14, Math.PI / 2, 'SA-' + M.name.replace(/[^0-9A-Z]/gi, '').slice(-4));
    small(1, L / 2 - 6.0, 30, -Math.PI / 2, M.name.toUpperCase()); small(-1, L / 2 - 6.0, 30, Math.PI / 2, M.name.toUpperCase());
    return mkTex(c);
  }

  function fanTexture() {
    const c = cvs(256, 256), g = c.getContext('2d');
    g.fillStyle = '#0d0f12'; g.fillRect(0, 0, 256, 256); g.translate(128, 128);
    for (let i = 0; i < 24; i++) { g.rotate(Math.PI * 2 / 24); const gr = g.createLinearGradient(0, 0, 0, -120); gr.addColorStop(0, '#6f757d'); gr.addColorStop(1, '#c9ced4'); g.fillStyle = gr; g.beginPath(); g.moveTo(-3, -22); g.lineTo(16, -122); g.lineTo(2, -124); g.lineTo(-9, -22); g.fill(); }
    g.fillStyle = '#9aa0a8'; g.beginPath(); g.arc(0, 0, 24, 0, 7); g.fill(); g.fillStyle = '#2c3036'; g.beginPath(); g.arc(0, 0, 9, 0, 7); g.fill();
    return mkTex(c);
  }
  function logoTexture(color) {
    const c = cvs(256, 256), g = c.getContext('2d'); g.translate(128, 128);
    g.fillStyle = '#ffffff'; g.beginPath(); g.arc(0, 0, 100, 0, 7); g.fill();
    g.fillStyle = color; g.beginPath(); g.moveTo(-70, 40); g.lineTo(0, -80); g.lineTo(70, 40); g.lineTo(0, 10); g.closePath(); g.fill();
    return mkTex(c);
  }

  /* ---------- Геометрия: крыло, тело вращения, мелочи ---------- */

  /** Крыло (правая половина, z > 0): стреловидность, V-образность, сужение, профиль NACA-типа. o.x0, o.y0 — корень передней кромки. */
  function wingFn(o) {
    const chordAt = (s) => (o.kink ? (s < o.kink.s ? lerp(o.c0, o.kink.c, s / o.kink.s) : lerp(o.kink.c, o.c1, (s - o.kink.s) / (1 - o.kink.s))) : lerp(o.c0, o.c1, s));
    const dih = (o.dih || 0) * D2R, sw = Math.tan((o.sweep || 0) * D2R);
    const e = V3(0, Math.sin(dih), Math.cos(dih)), n = V3(0, Math.cos(dih), -Math.sin(dih));
    /** Точка на хорде: s — доля размаха, t — доля хорды от передней кромки, h — смещение по толщине (м). */
    const pt = (s, t, h = 0) => {
      const ch = chordAt(s), x = (o.x0 || 0) - sw * s * o.b - t * ch;
      return V3(x, (o.y0 || 0), 0).addScaledVector(e, s * o.b).addScaledVector(n, h);
    };
    return { pt, chordAt, e, n };
  }
  function wingGeometry(o) {
    const f = wingFn(o), N = o.segs || 14, M = 12, P = 2 * M + 1, tt = [];
    for (let k = 0; k <= M; k++) tt.push(0.5 * (1 - Math.cos(Math.PI * k / M)));
    const camber = (t) => (t < 0.4 ? 0.025 * (2 * 0.4 * t - t * t) / 0.16 : 0.025 * ((1 - 0.4) * (1 - 0.4) + 2 * 0.4 * (t - 0.4) - (t * t - 0.16)) / 0.36);
    const thick = (t, tc) => 5 * tc * (0.2969 * Math.sqrt(t) - 0.126 * t - 0.3516 * t * t + 0.2843 * t * t * t - 0.1015 * t * t * t * t);
    const pos = [], idx = [];
    for (let i = 0; i <= N; i++) {
      const s = i / N, ch = f.chordAt(s), tc = lerp(o.tc0 || 0.12, o.tc1 || 0.09, s);
      const row = [];
      for (let k = M; k >= 0; k--) row.push([tt[k], 1]);
      for (let k = 1; k <= M; k++) row.push([tt[k], -1]);
      for (const [t, sd] of row) { const p = f.pt(s, t, (camber(t) * (o.camber === 0 ? 0 : 1) + sd * thick(t, tc)) * ch); pos.push(p.x, p.y, p.z); }
    }
    for (let i = 0; i < N; i++) for (let j = 0; j < P; j++) {
      const a = i * P + j, b = i * P + (j + 1) % P, c = (i + 1) * P + j, d = (i + 1) * P + (j + 1) % P;
      idx.push(a, c, b, b, c, d);
    }
    const cen = pos.length / 3, last = N * P; let cx = 0, cy = 0, cz = 0;
    for (let j = 0; j < P; j++) { cx += pos[(last + j) * 3]; cy += pos[(last + j) * 3 + 1]; cz += pos[(last + j) * 3 + 2]; }
    pos.push(cx / P, cy / P, cz / P);
    for (let j = 0; j < P; j++) idx.push(last + j, last + (j + 1) % P, cen);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    return g;
  }

  /** Тело вращения вдоль оси X (нос +X) по функции радиуса r(x). */
  function bodyOfRevolution(x0, x1, rAt, seg = 40, steps = 120) {
    const pts = []; for (let k = 0; k <= steps; k++) { const x = lerp(x0, x1, k / steps); pts.push(new THREE.Vector2(Math.max(0.001, rAt(x)), x)); }
    const g = new THREE.LatheGeometry(pts, seg); g.rotateZ(-Math.PI / 2); return g;
  }

  const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.3, ...o });
  const mesh = (geo, mat, shadow = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = shadow; m.receiveShadow = true; return m; };
  function disposeObj(o) {
    o.traverse((c) => { if (c.geometry) c.geometry.dispose(); if (c.material) (Array.isArray(c.material) ? c.material : [c.material]).forEach((m) => { if (m.map && m.map.userData.own) m.map.dispose(); m.dispose(); }); });
  }

  /** Профиль сбоку (x вдоль, y вверх) → объём заданной ширины со скруглёнными рёбрами. */
  function extrudeProfile(pts, width, bevel) {
    const shape = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))), depth = Math.max(0.05, width - bevel * 2);
    const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelOffset: -bevel * 0.8, bevelSegments: 3 });
    g.translate(0, 0, -depth / 2); return g;
  }

  /** Подвижная поверхность (элерон, закрылок, руль): шарнир на задней кромке части крыла. */
  function surface(parent, f, o, s0, s1, tHinge, tEnd, mat, drop = 0.03) {
    const sm = (s0 + s1) / 2, ch = (f.chordAt(s0) + f.chordAt(s1)) / 2, len = (s1 - s0) * o.b;
    const hinge = new THREE.Group(); hinge.position.copy(f.pt(sm, tHinge));
    const geo = new THREE.BoxGeometry(Math.abs(tEnd - tHinge) * ch, 0.045, len / Math.cos((o.dih || 0) * D2R) * 0.98);
    geo.translate(-(tEnd - tHinge) * ch / 2, -drop, 0);
    const m = mesh(geo, mat); hinge.add(m);
    // деталь повторяет V-образность крыла; отклонение (rotation.z) идёт вокруг линии шарнира
    hinge.rotation.x = (o.dih || 0) * D2R;
    parent.add(hinge); return hinge;
  }

  /* ---------- Самолёты ---------- */

  function wheelUnit(R, W, rubber, rimMat) {
    const spin = new THREE.Group(), holder = new THREE.Group(); holder.rotation.x = Math.PI / 2; spin.add(holder);
    holder.add(mesh(new THREE.CylinderGeometry(R, R, W, 28), rubber), mesh(new THREE.CylinderGeometry(R * 0.58, R * 0.58, W + 0.02, 18), rimMat));
    for (let i = 0; i < 5; i++) { const b = mesh(new THREE.BoxGeometry(R * 0.9, 0.02, 0.05), rimMat, false); b.rotation.y = i * Math.PI * 2 / 5; b.position.y = W / 2 + 0.005; holder.add(b); }
    return spin;
  }
  const navSprite = (color, size) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); s.scale.set(size, size, 1); return s; };

  function buildAirliner(M, cfg, opt) {
    const id = cfg.plane, L = M.L, R = M.R, a320 = id === 'a320';
    const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
    const A = { root, body, wheels: [], flapsP: [], slatsP: [], spoilersP: [], ail: [], elev: [], rudder: null, fans: [], gears: {}, navL: null, strobes: [], beacons: [], spots: [], flames: null };
    const fuseTex = fuselageTexture(M, cfg, { small: !!opt.small }); fuseTex.userData.own = true;
    const fuseMat = new THREE.MeshPhysicalMaterial({ map: fuseTex, metalness: 0.2, roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.2, envMapIntensity: 1.2, side: THREE.DoubleSide });
    const white = std(0xeef0f2, { metalness: 0.25, roughness: 0.36, side: THREE.DoubleSide }), dark = std(0x23272d, { metalness: 0.6, roughness: 0.45 });
    const accentM = std(new THREE.Color(cfg.livery), { metalness: 0.3, roughness: 0.4, side: THREE.DoubleSide }), tailM = std(new THREE.Color(cfg.tail), { metalness: 0.3, roughness: 0.4, side: THREE.DoubleSide });
    const rubber = std(0x0b0b0c, { roughness: 0.95, metalness: 0 }), rim = std(0xb9bec6, { metalness: 1, roughness: 0.3 });

    // фюзеляж
    const rAt = (x) => {
      const s = L / 2 - x, noseL = 5.4, tailS = L * 0.655;
      if (s < noseL) { const t = s / noseL; return R * Math.sqrt(1 - (1 - t) * (1 - t)); }
      if (s < tailS) return R;
      const u = (s - tailS) / (L - tailS); return R * (1 - 0.9 * Math.pow(u, 1.6));
    };
    A.fuselage = mesh(bodyOfRevolution(-L / 2, L / 2, rAt, 48, 150), fuseMat); body.add(A.fuselage);
    // дополнительная подсказка формы: обтекатель вертикального стабилизатора и киль
    const belly = mesh(new THREE.SphereGeometry(1, 28, 16), white); belly.scale.set(6.4, 0.8, R * 0.98); belly.position.set(-0.6, -R * 0.84, 0); body.add(belly);   // крупный обтекатель корневой части крыла
    for (const [ax, ay, ah] of [[2.4, R + 0.05, 0.6], [-7.5, R * 0.55, 0.5]]) { const an = mesh(new THREE.BoxGeometry(0.5, ah, 0.04), white, false); an.position.set(ax, ay + ah / 2 - 0.1, 0); an.rotation.z = -0.35; body.add(an); }   // антенны сверху
    for (const ax of [6.5, -4.5]) { const an = mesh(new THREE.BoxGeometry(0.38, 0.4, 0.04), white, false); an.position.set(ax, -R - 0.12, 0); an.rotation.z = 0.3; body.add(an); }   // антенны снизу
    const apu = mesh(new THREE.CylinderGeometry(0.28, 0.22, 0.8, 12), dark); apu.rotation.z = Math.PI / 2; apu.position.set(-L / 2 + 0.2, 0.25, 0); body.add(apu);
    const probe = mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.5, 6), dark, false); probe.rotation.z = Math.PI / 2; probe.position.set(L / 2 + 0.2, 0.1, 0); body.add(probe);

    // крыло
    const rootY = -R * 0.46;
    const w = { b: M.id === 'b737' ? 17.9 : 17.9, c0: a320 ? 6.1 : 6.3, c1: 1.5, sweep: a320 ? 25 : 25, dih: a320 ? 5.1 : 6, tc0: 0.125, tc1: 0.095, kink: { s: 0.36, c: 3.9 }, x0: 2.2, y0: rootY, segs: 16 };
    const wf = wingFn(w);
    const wingGeo = wingGeometry(w);
    const mkSide = (sgn) => {
      const side = new THREE.Group(); side.scale.z = sgn; body.add(side);
      const wingM = mesh(wingGeo, std(0xdfe3e7, { metalness: 0.3, roughness: 0.42, side: THREE.DoubleSide })); side.add(wingM);
      // шарнирные поверхности
      const plate = std(0xcfd4d9, { metalness: 0.3, roughness: 0.45 }), spl = std(0xb7bcc2, { metalness: 0.4, roughness: 0.5 });
      const ail = surface(side, wf, w, 0.72, 0.94, 0.78, 1.0, plate); A.ail.push({ h: ail, sgn });
      for (const [s0, s1] of [[0.13, 0.36], [0.4, 0.68]]) { const fl = surface(side, wf, w, s0, s1, 0.74, 1.02, plate); fl.userData.base = fl.position.clone(); A.flapsP.push(fl); }
      for (const [s0, s1] of [[0.14, 0.52], [0.54, 0.93]]) { const sl = surface(side, wf, w, s0, s1, 0.02, -0.1, plate, 0.0); sl.userData.base = sl.position.clone(); A.slatsP.push(sl); }
      for (let i = 0; i < 5; i++) { const s0 = 0.16 + i * 0.1, sp = surface(side, wf, w, s0, s0 + 0.09, 0.62, 0.78, spl, -0.02); sp.userData.base = sp.position.clone(); A.spoilersP.push(sp); }
      for (const fs of [0.2, 0.36, 0.52, 0.68]) {   // «каноэ» — обтекатели направляющих закрылков
        const fp = wf.pt(fs, 0.84, -0.07), fr = mesh(new THREE.SphereGeometry(1, 14, 10), white, false);
        fr.scale.set(fs > 0.5 ? 0.75 : 1.05, 0.11, 0.13); fr.position.set(fp.x, fp.y, fp.z); side.add(fr);
      }
      // законцовка: шарклет (A320) / «скимитар» (737)
      const tipS = 1, tp = wf.pt(tipS, 0.0);
      const wl = a320 ? { b: 2.6, c0: 1.7, c1: 0.45, sweep: 44, dih: 80, tc0: 0.09, tc1: 0.07, x0: tp.x, y0: tp.y, segs: 6, camber: 0 }
        : { b: 1.9, c0: 1.5, c1: 0.55, sweep: 50, dih: 72, tc0: 0.09, tc1: 0.07, x0: tp.x, y0: tp.y, segs: 6, camber: 0 };
      const wlm = mesh(wingGeometry(wl), accentM); wlm.position.z = tp.z; side.add(wlm);
      const wTip = wingFn(wl).pt(1, 0.5);
      // огни на конце: красный (левый), зелёный (правый), белый
      const nav = navSprite(sgn > 0 ? 0x20ff50 : 0xff2020, 2.2); nav.position.set(wTip.x, wTip.y + 0.1, tp.z + wTip.z); side.add(nav);
      if (opt.lights !== false) { const st = navSprite(0xffffff, 2.0); st.position.set(wTip.x - 0.5, wTip.y + 0.1, tp.z + wTip.z); side.add(st); A.strobes.push(st); }
      // двигатель
      const es = 0.32, ep = wf.pt(es, 0, 0), ez = es * w.b;
      const eg = new THREE.Group(); eg.position.set(ep.x + 2.0, ep.y - 1.75 - (a320 ? 0 : -0.15), ez * Math.cos(w.dih * D2R)); side.add(eg);
      const nr = a320 ? 1.08 : 0.97;
      const nac = bodyOfRevolution(-2.3, 2.1, (x) => {
        const s = (2.1 - x) / 4.4;                                  // 0 — передняя кромка, 1 — сопло
        const lipR = s < 0.05 ? nr * (0.94 + 0.09 * s / 0.05) : nr * 1.03;
        return s < 0.45 ? lipR : lipR - nr * 0.3 * Math.pow((s - 0.45) / 0.55, 1.5);
      }, 36, 60);
      const nm = mesh(nac, white); if (!a320) nm.scale.y = 0.92; eg.add(nm);
      const lip = mesh(new THREE.TorusGeometry(nr * 0.95, 0.1, 10, 36), std(0xe9edf2, { metalness: 1, roughness: 0.12, envMapIntensity: 1.6 })); lip.rotation.y = Math.PI / 2; lip.position.x = 2.1; eg.add(lip);
      const liner = mesh(new THREE.CylinderGeometry(nr * 0.9, nr * 0.86, 1.7, 36, 1, true), std(0x15181d, { metalness: 0.5, roughness: 0.6, side: THREE.DoubleSide }), false); liner.rotation.z = Math.PI / 2; liner.position.x = 1.25; eg.add(liner);   // тёмная внутренность воздухозаборника
      const fanT = fanTexture(); fanT.userData.own = true;
      const fan = new THREE.Mesh(new THREE.CircleGeometry(nr * 0.88, 28), new THREE.MeshBasicMaterial({ map: fanT })); fan.rotation.y = Math.PI / 2; fan.position.x = 1.55; eg.add(fan); A.fans.push(fan);
      const core = mesh(new THREE.ConeGeometry(0.62, 1.8, 20), dark); core.rotation.z = Math.PI / 2; core.position.x = -2.9; eg.add(core);
      const noz = mesh(new THREE.TorusGeometry(0.72, 0.05, 8, 24), dark, false); noz.rotation.y = Math.PI / 2; noz.position.x = -2.15; eg.add(noz);
      const pyl = mesh(new THREE.BoxGeometry(3.2, 1.05, 0.25), white); pyl.position.set(0.1, 1.05, 0); eg.add(pyl);
      return { side, wingM };
    };
    mkSide(1); mkSide(-1);

    // хвостовое оперение
    const hs = { b: 6.2, c0: 3.7, c1: 1.3, sweep: 29, dih: 6, tc0: 0.1, tc1: 0.08, x0: -L / 2 + 5.4, y0: R * 0.25, segs: 8 }, hf = wingFn(hs), hg = wingGeometry(hs);
    for (const sgn of [1, -1]) {
      const sd = new THREE.Group(); sd.scale.z = sgn; body.add(sd); sd.add(mesh(hg, white));
      const el = surface(sd, hf, hs, 0.08, 0.96, 0.68, 1.02, std(0xdfe3e7)); A.elev.push(el);
    }
    const fin = { b: 6.4, c0: 6.8, c1: 2.5, sweep: 36, dih: 90, tc0: 0.11, tc1: 0.09, x0: -L / 2 + 10.6, y0: R * 0.78, segs: 10, camber: 0 }, ff = wingFn(fin);
    body.add(mesh(wingGeometry(fin), tailM));
    // руль направления
    const rud = new THREE.Group(); rud.position.copy(ff.pt(0.55, 0.72));
    const rudder = mesh(new THREE.BoxGeometry(1.25, 4.4, 0.05), tailM); rudder.position.set(-0.6, 0.0, 0.0); rud.add(rudder); body.add(rud); A.rudder = rud;
    const logoM = new THREE.MeshBasicMaterial({ map: logoTexture(cfg.livery), transparent: true });
    for (const z of cfg.airline ? [0.29, -0.29] : []) { const lg = new THREE.Mesh(new THREE.CircleGeometry(1.0, 24), logoM); lg.position.set(-L / 2 + 7.4, R * 0.78 + 2.6, z); if (z < 0) lg.rotation.y = Math.PI; body.add(lg); }

    // шасси
    const gearGroup = (x, y, z, len, twin, R_, W_, key) => {
      const g = new THREE.Group(); g.position.set(x, y, z);
      g.add(mesh(new THREE.CylinderGeometry(0.11, 0.14, len, 10), std(0xc6cbd2, { metalness: 0.9, roughness: 0.3 }), true).translateY(-len / 2));
      const axle = new THREE.Group(); axle.position.y = -len; g.add(axle);
      for (const dz of twin ? [-0.37, 0.37] : [-0.2, 0.2]) { const wu = wheelUnit(R_, W_, rubber, rim); wu.position.z = dz; axle.add(wu); A.wheels.push({ spin: wu, R: R_ }); }
      const link = mesh(new THREE.BoxGeometry(0.1, len * 0.45, 0.08), dark, false); link.position.set(0.12, -len * 0.62, 0); g.add(link);
      body.add(g); A.gears[key] = g; return g;
    };
    const go = M.groundOffset;
    gearGroup(L / 2 - 5.2, -R * 0.7, 0, go - R * 0.7 - 0.43, false, 0.4, 0.22, 'nose');
    const mainLen = go - R * 0.6 - 0.58;
    for (const sgn of [1, -1]) gearGroup(-0.9, -R * 0.62, sgn * 2.15, mainLen, true, 0.58, 0.3, sgn > 0 ? 'mainR' : 'mainL');
    // створки шасси
    for (const sgn of [1, -1]) { const d = mesh(new THREE.BoxGeometry(2.6, 0.04, 0.8), white); d.position.set(-0.9, -R * 0.78, sgn * 1.65); body.add(d); }

    // огни
    if (opt.lights !== false) {
      const bk = navSprite(0xff2020, 2.4); bk.position.set(2, R + 0.15, 0); body.add(bk); A.beacons.push(bk);
      const bk2 = navSprite(0xff2020, 2.4); bk2.position.set(2, -R - 0.1, 0); body.add(bk2); A.beacons.push(bk2);
      const tl = navSprite(0xffffff, 3.2); tl.position.set(-L / 2 + 0.3, 0.4, 0); body.add(tl); A.strobes.push(tl);
      for (const sgn of [-1, 1]) {
        const sp = new THREE.SpotLight(0xfff3dc, 520, 520, 0.2, 0.9, 1.5); sp.position.set(2.0, -1.2, sgn * 4.6); sp.target.position.set(160, -10, sgn * 2.4); body.add(sp, sp.target); A.spots.push(sp);
      }
    }
    A.cockpitPos = V3(...M.cockpit);
    return A;
  }

  function buildCessna(M, cfg, opt) {
    const L = M.L, R = M.R, root = new THREE.Group(), body = new THREE.Group(); root.add(body);
    const A = { root, body, wheels: [], flapsP: [], slatsP: [], spoilersP: [], ail: [], elev: [], rudder: null, fans: [], gears: {}, strobes: [], beacons: [], spots: [], prop: null };
    const paint = new THREE.MeshPhysicalMaterial({ color: 0xf0f0ee, metalness: 0.3, roughness: 0.35, clearcoat: 0.7, side: THREE.DoubleSide });
    const accentM = std(new THREE.Color(cfg.livery), { metalness: 0.3, roughness: 0.4, side: THREE.DoubleSide }), tailM = std(new THREE.Color(cfg.tail), { metalness: 0.3, roughness: 0.4, side: THREE.DoubleSide });
    const glass = new THREE.MeshPhysicalMaterial({ color: 0x0a1118, metalness: 0.9, roughness: 0.05, clearcoat: 1, envMapIntensity: 1.8 });
    const rubber = std(0x0b0b0c, { roughness: 0.95, metalness: 0 }), rim = std(0xb9bec6, { metalness: 1, roughness: 0.3 }), dark = std(0x23272d, { metalness: 0.6 });
    const rAt = (x) => { const s = L / 2 - x; if (s < 1.3) return R * (0.45 + 0.55 * Math.sqrt(1 - (1 - s / 1.3) ** 2)); if (s < 3.4) return R; const u = (s - 3.4) / (L - 3.4); return R * (1 - 0.88 * Math.pow(u, 1.2)); };
    A.fuselage = mesh(bodyOfRevolution(-L / 2, L / 2, rAt, 28, 70), paint); body.add(A.fuselage);
    // остекление кабины
    body.add(mesh(extrudeProfile([[1.6, 0.36], [0.85, 0.98], [-1.5, 0.98], [-2.3, 0.4]], 1.06, 0.05), glass));
    const roofC = mesh(new THREE.BoxGeometry(2.4, 0.05, 0.9), paint); roofC.position.set(-0.3, 1.0, 0); body.add(roofC);
    // крыло (высокоплан) и подкосы
    const w = { b: 5.5, c0: 1.65, c1: 1.15, sweep: 0, dih: 1.5, tc0: 0.14, tc1: 0.12, x0: 1.3, y0: 0.98, segs: 8 }, wf = wingFn(w), wg = wingGeometry(w);
    for (const sgn of [1, -1]) {
      const sd = new THREE.Group(); sd.scale.z = sgn; body.add(sd); sd.add(mesh(wg, paint));
      A.ail.push({ h: surface(sd, wf, w, 0.58, 0.97, 0.72, 1.0, paint), sgn });
      const fl = surface(sd, wf, w, 0.14, 0.55, 0.72, 1.0, paint); fl.userData.base = fl.position.clone(); A.flapsP.push(fl);
      const strut = mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.6, 6), paint, false); strut.position.set(0.8, 0.2, 1.4); strut.rotation.x = 0.62; sd.add(strut);
    }
    // оперение
    const hs = { b: 1.85, c0: 1.15, c1: 0.75, sweep: 8, dih: 0, tc0: 0.1, tc1: 0.08, x0: -L / 2 + 1.75, y0: 0.25, segs: 5 }, hf = wingFn(hs), hg = wingGeometry(hs);
    for (const sgn of [1, -1]) { const sd = new THREE.Group(); sd.scale.z = sgn; body.add(sd); sd.add(mesh(hg, paint)); A.elev.push(surface(sd, hf, hs, 0.05, 0.98, 0.6, 1.0, paint)); }
    const fin = { b: 1.45, c0: 1.5, c1: 0.85, sweep: 36, dih: 90, tc0: 0.1, tc1: 0.08, x0: -L / 2 + 2.25, y0: 0.3, segs: 5, camber: 0 }, ff = wingFn(fin);
    body.add(mesh(wingGeometry(fin), tailM));
    const rud = new THREE.Group(); rud.position.copy(ff.pt(0.5, 0.68)); const rudM = mesh(new THREE.BoxGeometry(0.7, 1.2, 0.04), tailM); rudM.position.set(-0.32, 0, 0); rud.add(rudM); body.add(rud); A.rudder = rud;
    // винт и обтекатель
    const spin = mesh(new THREE.ConeGeometry(0.17, 0.4, 14), std(0xcfd3d8, { metalness: 0.8, roughness: 0.25 })); spin.rotation.z = -Math.PI / 2; spin.position.set(L / 2 + 0.2, 0, 0); body.add(spin);
    const prop = new THREE.Group(); prop.position.set(L / 2 + 0.05, 0, 0); body.add(prop); A.prop = prop;
    for (let i = 0; i < 2; i++) { const b = mesh(new THREE.BoxGeometry(0.03, 0.2, 0.95), dark, false); b.position.z = (i ? -1 : 1) * 0.5; prop.add(b); }
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.98, 28), new THREE.MeshBasicMaterial({ color: 0xcfd6dc, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })); disc.rotation.y = Math.PI / 2; prop.add(disc); A.propDisc = disc;
    // неубираемое шасси
    const leg = (x, z, key, wr) => {
      const g = new THREE.Group(); g.position.set(x, -0.2, z); const len = M.groundOffset - 0.2 - wr;
      g.add(mesh(new THREE.CylinderGeometry(0.05, 0.06, len, 8), std(0x9aa0a8, { metalness: 0.8, roughness: 0.4 })).translateY(-len / 2));
      const ax = new THREE.Group(); ax.position.y = -len; g.add(ax);
      const wu = wheelUnit(wr, 0.18, rubber, rim); ax.add(wu); A.wheels.push({ spin: wu, R: wr });
      const spat = mesh(new THREE.ConeGeometry(wr * 1.1, 0.9, 12), paint, false); spat.rotation.z = Math.PI / 2; spat.position.set(-0.1, -len, z > 0 ? 0.12 : -0.12); g.add(spat);
      body.add(g); A.gears[key] = g;
    };
    leg(0.45, 0, 'nose', 0.2); leg(-0.35, 1.05, 'mainR', 0.2); leg(-0.35, -1.05, 'mainL', 0.2); A.gears.nose.position.x = 1.65; A.gears.nose.position.z = 0;
    if (opt.lights !== false) { const tl = navSprite(0xffffff, 1.5); tl.position.set(-L / 2, 0.8, 0); body.add(tl); A.strobes.push(tl); const sp = new THREE.SpotLight(0xfff3dc, 300, 200, 0.28, 0.5, 1.2); sp.position.set(1.5, -0.1, 0); sp.target.position.set(60, -8, 0); body.add(sp, sp.target); A.spots.push(sp); }
    A.cockpitPos = V3(...M.cockpit); return A;
  }

  function buildFighter(M, cfg, opt) {
    const L = M.L, R = M.R, root = new THREE.Group(), body = new THREE.Group(); root.add(body);
    const A = { root, body, wheels: [], flapsP: [], slatsP: [], spoilersP: [], ail: [], elev: [], rudder: null, fans: [], gears: {}, strobes: [], beacons: [], spots: [], flames: [] };
    const paint = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(cfg.livery), metalness: 0.55, roughness: 0.38, clearcoat: 0.8, side: THREE.DoubleSide, envMapIntensity: 1.2 });
    const tailM = std(new THREE.Color(cfg.tail), { metalness: 0.5, roughness: 0.4, side: THREE.DoubleSide });
    const dark = std(0x1b1d22, { metalness: 0.7, roughness: 0.4 }), rubber = std(0x0b0b0c, { roughness: 0.95, metalness: 0 }), rim = std(0xb9bec6, { metalness: 1, roughness: 0.3 });
    const glass = new THREE.MeshPhysicalMaterial({ color: 0x2b3a4a, metalness: 0.9, roughness: 0.05, clearcoat: 1, envMapIntensity: 2, transparent: true, opacity: 0.92 });
    const rAt = (x) => { const s = L / 2 - x; if (s < 3.6) return R * 0.95 * Math.pow(Math.sin(s / 3.6 * Math.PI / 2), 0.9); if (s < L * 0.7) return R * (0.95 + 0.1 * Math.sin((s - 3.6) / 4 * 3)); const u = (s - L * 0.7) / (L * 0.3); return R * (1.0 - 0.28 * u); };
    A.fuselage = mesh(bodyOfRevolution(-L / 2, L / 2, rAt, 30, 90), paint); body.add(A.fuselage);
    const can = mesh(new THREE.SphereGeometry(1, 20, 14), glass); can.scale.set(1.9, 0.62, 0.62); can.position.set(L * 0.2, R * 0.62, 0); body.add(can);
    const intake = mesh(new THREE.BoxGeometry(2.5, 0.8, 1.1), paint); intake.position.set(L * 0.12, -R * 0.75, 0); body.add(intake);
    const mouth = mesh(new THREE.BoxGeometry(0.1, 0.65, 0.95), dark, false); mouth.position.set(L * 0.12 + 1.26, -R * 0.75, 0); body.add(mouth);
    const w = { b: 4.4, c0: 6.2, c1: 1.0, sweep: 40, dih: -1, tc0: 0.05, tc1: 0.04, x0: 1.8, y0: -0.1, segs: 8, camber: 0 }, wf = wingFn(w), wg = wingGeometry(w);
    for (const sgn of [1, -1]) {
      const sd = new THREE.Group(); sd.scale.z = sgn; body.add(sd); sd.add(mesh(wg, paint));
      A.ail.push({ h: surface(sd, wf, w, 0.3, 0.95, 0.78, 1.0, paint), sgn });
      const fl = surface(sd, wf, w, 0.1, 0.3, 0.78, 1.0, paint); fl.userData.base = fl.position.clone(); A.flapsP.push(fl);
      const msl = mesh(new THREE.CylinderGeometry(0.09, 0.09, 2.6, 10), std(0xe8e8e8, { metalness: 0.4 })); msl.rotation.z = Math.PI / 2; const tp = wf.pt(1, 0.5); msl.position.set(tp.x, tp.y, tp.z + 0.1); sd.add(msl);
      const nav = navSprite(sgn > 0 ? 0x20ff50 : 0xff2020, 1.6); nav.position.set(tp.x, tp.y, tp.z + 0.2); sd.add(nav);
    }
    const hs = { b: 2.7, c0: 2.6, c1: 0.9, sweep: 42, dih: -3, tc0: 0.05, tc1: 0.04, x0: -L / 2 + 3.3, y0: 0.0, segs: 6, camber: 0 }, hf = wingFn(hs), hg = wingGeometry(hs);
    for (const sgn of [1, -1]) { const sd = new THREE.Group(); sd.scale.z = sgn; body.add(sd); sd.add(mesh(hg, paint)); A.elev.push(surface(sd, hf, hs, 0.02, 0.98, 0.7, 1.0, paint)); }
    const fin = { b: 2.9, c0: 4.0, c1: 1.5, sweep: 42, dih: 90, tc0: 0.05, tc1: 0.04, x0: -L / 2 + 5.4, y0: R * 0.6, segs: 6, camber: 0 }, ff = wingFn(fin);
    body.add(mesh(wingGeometry(fin), tailM));
    const rud = new THREE.Group(); rud.position.copy(ff.pt(0.5, 0.7)); const rudM = mesh(new THREE.BoxGeometry(1.2, 2.2, 0.05), tailM); rudM.position.set(-0.55, 0, 0); rud.add(rudM); body.add(rud); A.rudder = rud;
    const noz = mesh(new THREE.CylinderGeometry(R * 0.62, R * 0.5, 1.2, 20, 1, true), dark); noz.rotation.z = Math.PI / 2; noz.position.set(-L / 2 - 0.2, 0, 0); body.add(noz);
    for (let i = 0; i < 2; i++) {
      const fl = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: i ? 0xffc050 : 0x4f8bff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
      fl.scale.set(i ? 6.5 : 3.2, i ? 2.6 : 1.8, 1); fl.position.set(-L / 2 - (i ? 2.6 : 1.4), 0, 0); body.add(fl); A.flames.push(fl);
    }
    const leg = (x, z, key, len, wr) => { const g = new THREE.Group(); g.position.set(x, -0.35, z); g.add(mesh(new THREE.CylinderGeometry(0.05, 0.07, len, 8), std(0xb9bec6, { metalness: 0.9 })).translateY(-len / 2)); const ax = new THREE.Group(); ax.position.y = -len; g.add(ax); const wu = wheelUnit(wr, 0.2, rubber, rim); ax.add(wu); A.wheels.push({ spin: wu, R: wr }); body.add(g); A.gears[key] = g; };
    const len = M.groundOffset - 0.35 - 0.3; leg(L / 2 - 3.2, 0, 'nose', len, 0.28); leg(-1.2, 1.3, 'mainR', len, 0.34); leg(-1.2, -1.3, 'mainL', len, 0.34);
    if (opt.lights !== false) { const tl = navSprite(0xffffff, 1.4); tl.position.set(-L / 2 + 1, 2.6, 0); body.add(tl); A.strobes.push(tl); const sp = new THREE.SpotLight(0xfff3dc, 500, 300, 0.25, 0.5, 1.2); sp.position.set(L / 2 - 3, -0.4, 0); sp.target.position.set(100, -10, 0); body.add(sp, sp.target); A.spots.push(sp); }
    A.cockpitPos = V3(...M.cockpit); return A;
  }

  /** cfg: { plane, livery, tail, airline } */
  function build(cfg, opt = {}) {
    const id = has(MODELS, cfg.plane) ? cfg.plane : 'a320', M = MODELS[id];
    const c = { ...cfg, plane: id };
    const A = M.kind === 'airliner' ? buildAirliner({ ...M, id }, c, opt) : M.kind === 'cessna' ? buildCessna(M, c, opt) : buildFighter(M, c, opt);
    A.model = M; A.id = id; A.lightsOn = true; A.t = 0;
    return A;
  }
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

  /* ---------- Состояние и физика полёта ---------- */

  const FLAP_STEPS = [0, 0.3, 0.55, 0.8, 1.0], FLAP_NAMES = ['0', '1', '2', '3', 'FULL'];
  const tmpF = V3(), tmpU = V3(), tmpR = V3(), tmpV = V3(), tmpA = V3(), tmpB = V3(), tmpC = V3(), tmpD = V3();
  const qTmp = new THREE.Quaternion(), eul = new THREE.Euler(), qY = new THREE.Quaternion(), qZ = new THREE.Quaternion();
  const Y_AXIS = V3(0, 1, 0), Z_AXIS = V3(0, 0, 1);

  function newState(id) {
    const M = MODELS[id];
    const st = { id, M, pos: V3(), q: new THREE.Quaternion(), vel: V3(), w: V3(), thr: 0, thrCmd: 0, flapIdx: 0, flaps: 0, gear: 1, gearTgt: 1, spoil: 0, spoilTgt: 0, el: 0, ail: 0, rud: 0, brake: 0,
      onGround: true, heading: 0, pitchG: 0, crashed: 0, crashMsg: '', msg: '', msgT: 0, stall: false, alphaFloor: false, lightsOn: true, wheelSpin: 0, score: 0, t: 0, fuel: M.fuel0, ap: false, apAlt: 0, apHdg: 0, apSpd: 0, direct: false, trimAlpha: 0.05, ias: 0, overspeed: '', lowFuelSaid: false, noFuelSaid: false, bank: 0, pitch: 0, alpha: 0, ias: 0, vs: 0, agl: 0, g: 1, burn: 0, impact: 0 };
    return st;
  }
  function reset(st, world) {
    const s = world.spawn;
    Object.assign(st, { thr: 0, thrCmd: 0, flapIdx: 0, flaps: 0, gear: 1, gearTgt: 1, spoil: 0, spoilTgt: 0, el: 0, ail: 0, rud: 0, brake: 0, onGround: true, heading: s.heading, pitchG: 0, crashed: 0, crashMsg: '', stall: false, alphaFloor: false, impact: 0, fuel: st.M.fuel0, ap: false, lowFuelSaid: false, noFuelSaid: false, overspeed: '' });
    st.pos.set(s.x, world.groundTop(s.x, s.z) + st.M.groundOffset, s.z); st.vel.set(0, 0, 0); st.w.set(0, 0, 0);
    setGroundQuat(st);
  }
  function setGroundQuat(st) { qY.setFromAxisAngle(Y_AXIS, -st.heading); qZ.setFromAxisAngle(Z_AXIS, st.pitchG); st.q.copy(qY).multiply(qZ); }
  function say(st, text, t = 2.2) { st.msg = text; st.msgT = t; }

  /** Ветер: постоянный (слабее у земли, сильнее на высоте) плюс порывы и турбулентность. Возвращает м/с в мировых осях. */
  const BASE_WIND = V3(-4.5, 0, 3.0);          // дует навстречу взлёту на восток, с боковой составляющей
  const windOut = V3();
  function windAt(st) {
    const y = Math.max(0, st.pos.y), k = 0.6 + Math.min(1.8, y / 2500), t = st.t, tur = clamp(1.3 - y / 1800, 0.25, 1.3);
    return windOut.set(
      BASE_WIND.x * k + tur * (Math.sin(t * 0.9) * 1.1 + Math.sin(t * 2.3 + 1.7) * 0.6),
      tur * (Math.sin(t * 1.3 + 0.4) * 0.8 + Math.sin(t * 3.1) * 0.3) * (y > 5 ? 1 : 0.2),
      BASE_WIND.z * k + tur * (Math.sin(t * 0.7 + 2.1) * 1.0 + Math.sin(t * 2.7) * 0.5));
  }
  const angDiff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

  /** Один шаг физики. K — клавиши и оси геймпада, world — GPUWorld. */
  function step(st, dt, K, world) {
    const M = st.M;
    st.msgT -= dt; if (st.msgT <= 0) st.msg = '';
    if (st.crashed > 0) { st.crashed -= dt; if (st.crashed <= 0) reset(st, world); return; }
    st.t += dt;
    const sm = (cur, tgt, k) => cur + (tgt - cur) * (1 - Math.exp(-k * dt));
    const an = (v) => (typeof v === 'number' && Math.abs(v) > 0.04 ? clamp(v, -1, 1) : null);   // аналоговая ось геймпада
    const mass = M.mass - (M.fuel0 - st.fuel);

    // оси самолёта, воздушная скорость (с учётом ветра) и положение
    const f = tmpF.set(1, 0, 0).applyQuaternion(st.q), u = tmpU.set(0, 1, 0).applyQuaternion(st.q), r = tmpR.set(0, 0, 1).applyQuaternion(st.q);
    const wind = windAt(st), va = tmpD.copy(st.vel).sub(wind);
    const V = va.length(), vh = V > 0.01 ? tmpV.copy(va).divideScalar(V) : tmpV.copy(f);
    const rho = 1.225 * Math.exp(-Math.max(0, st.pos.y) / 8500), qbar = 0.5 * rho * V * V;
    st.ias = V * Math.sqrt(rho / 1.225);
    const bank = Math.atan2(-r.y, u.y); st.bank = bank; st.pitch = Math.asin(clamp(f.y, -1, 1));

    // --- входы пилота: клавиши или геймпад ---
    let kPitch = (K.pitchUp ? 1 : 0) - (K.pitchDown ? 1 : 0), kRoll = (K.rollR ? 1 : 0) - (K.rollL ? 1 : 0), kYaw = (K.yawR ? 1 : 0) - (K.yawL ? 1 : 0);
    let thrDelta = ((K.thrUp ? 0.35 : 0) - (K.thrDn ? 0.35 : 0)) * dt;
    const aP = an(K.aPitch), aR = an(K.aRoll), aY = an(K.aYaw);
    if (aP !== null) kPitch = aP; if (aR !== null) kRoll = aR; if (aY !== null) kYaw = aY;
    if (typeof K.aThr === 'number') st.thrCmd = clamp(K.aThr, 0, 1);

    // --- автопилот: держит высоту, курс и скорость; кнопки только меняют цели ---
    if (st.ap && (st.onGround || st.stall)) { st.ap = false; say(st, 'Автопилот выключен', 1.6); }
    if (st.ap) {
      kPitch = clamp((clamp((st.apAlt - st.pos.y) * 0.08, -7, 8) - st.vel.y) * 0.12, -1, 1);
      kRoll = clamp((clamp(angDiff(st.heading, st.apHdg) * 1.6, -0.45, 0.45) - bank) * 2.5, -1, 1);
      thrDelta = clamp((st.apSpd - V) * 0.02, -0.25, 0.25) * dt;
      kYaw = 0;
    }

    // --- органы управления: сглаживание, «сервоприводы» ---
    st.el = sm(st.el, kPitch, 5); st.ail = sm(st.ail, kRoll, 5); st.rud = sm(st.rud, kYaw, 4);
    st.thrCmd = clamp(st.thrCmd + thrDelta, 0, 1);
    if (st.fuel <= 0) st.thrCmd = 0;
    st.thr = sm(st.thr, st.thrCmd, M.jet ? 0.8 : 2.0);
    st.flaps = sm(st.flaps, FLAP_STEPS[st.flapIdx], 0.6);
    st.gear = clamp(st.gear + Math.sign(st.gearTgt - st.gear) * dt / 6, Math.min(st.gear, st.gearTgt), Math.max(st.gear, st.gearTgt));
    // воздушные тормоза; на пробеге у лайнера интерцепторы выпускаются сами
    const autoSpoil = st.onGround && M.kind === 'airliner' && st.vel.length() > 35 && st.thr < 0.25 && st.gear > 0.9;
    st.spoil = sm(st.spoil, K.spoil || st.spoilTgt || autoSpoil ? 1 : 0, 3);
    st.brake = K.brake ? 1 : 0;
    st.trimAlpha = clamp(st.trimAlpha + ((K.trimUp ? 1 : 0) - (K.trimDn ? 1 : 0)) * 0.025 * dt, -0.12, 0.3);

    // --- расход топлива и предупреждения ---
    const flow = M.burn * (0.12 + 0.88 * st.thr) * (1 + st.burn * 2.2);
    st.fuel = Math.max(0, st.fuel - flow * dt);
    if (st.fuel <= 0 && st.thrCmd > 0) st.thrCmd = 0;
    if (st.fuel < M.fuel0 * 0.12 && st.fuel > 0 && !st.lowFuelSaid) { st.lowFuelSaid = true; say(st, 'МАЛО ТОПЛИВА', 3); }
    if (st.fuel <= 0 && !st.noFuelSaid) { st.noFuelSaid = true; say(st, 'ТОПЛИВО ЗАКОНЧИЛОСЬ: двигатели остановлены', 4); }

    const fp = st.flaps, CLmax = M.CLmax + M.dCLmaxf * fp, CL0 = M.CL0 + M.dCL0f * fp, aStall = (CLmax - CL0) / M.CLa;
    const vf = va.dot(f), vu = va.dot(u), vr = va.dot(r);
    const alpha = V > 3 ? Math.atan2(-vu, vf) : 0, beta = V > 3 ? Math.asin(clamp(vr / V, -1, 1)) : 0;
    st.alpha = alpha;
    let CL = CL0 + M.CLa * alpha, stalled = false;
    if (alpha > aStall) { CL = CLmax * Math.max(0.35, 1 - (alpha - aStall) * 5); stalled = true; }
    else if (CL < -0.8 * CLmax) CL = -0.8 * CLmax;
    st.stall = stalled && V > 12 && !st.onGround;
    // ограничения скорости: шасси и закрылки
    st.overspeed = '';
    if (M.vLE && st.gear > 0.05 && !M.fixedGear && st.ias > M.vLE) st.overspeed = 'СКОРОСТЬ ВЕЛИКА ДЛЯ ШАССИ';
    else if (M.vFE && FLAP_STEPS[st.flapIdx] > 0 && st.ias > M.vFE[st.flapIdx]) st.overspeed = 'СКОРОСТЬ ВЕЛИКА ДЛЯ ЗАКРЫЛКОВ';
    const CD = M.CD0 + M.k * CL * CL + st.gear * M.dCDgear + fp * M.dCDflaps + st.spoil * M.dCDspoil + Math.abs(beta) * 0.8 + (stalled ? 0.25 : 0) + (st.overspeed ? 0.04 : 0);

    // силы
    const lp = tmpA.copy(u).addScaledVector(vh, -u.dot(vh)); if (lp.lengthSq() < 1e-6) lp.copy(u); lp.normalize();
    const F = tmpB.set(0, -mass * G, 0);
    F.addScaledVector(lp, qbar * M.S * CL).addScaledVector(vh, -qbar * M.S * CD).addScaledVector(r, -qbar * M.S * 1.3 * beta);
    const dens = Math.pow(rho / 1.225, 0.75);
    let thrFrac = st.thr; st.burn = 0;
    if (M.burner && st.thr > 0.85) { st.burn = (st.thr - 0.85) / 0.15; thrFrac = st.thr + st.burn * 0.35; }
    let T = M.Tmax * thrFrac * dens * Math.max(M.jet ? 0.3 : 0.2, 1 - V / M.vThr);
    if (K.reverse && st.onGround && M.kind === 'airliner' && st.vel.length() > 12) T = -M.Tmax * 0.45 * st.thr * dens;   // реверс тяги на пробеге
    F.addScaledVector(f, T);
    const lift = qbar * M.S * CL;
    st.g = lift / (mass * G);
    st.vel.addScaledVector(F, dt / mass);

    if (st.onGround) {
      // колёса: трение, торможение, рулёжка носовой стойкой
      const fh = tmpC.set(Math.cos(st.heading), 0, Math.sin(st.heading)), rh = tmpV.set(-fh.z, 0, fh.x);
      let vFwd = st.vel.dot(fh), vSide = st.vel.dot(rh);
      vSide *= Math.exp(-10 * dt);
      const normal = clamp(1 - lift / (mass * G), 0, 1), mu = (st.gear > 0.9 ? M.rolling + st.brake * M.braking + st.spoil * 0.12 : 0.6) * normal;
      const dv = mu * G * dt; vFwd = Math.abs(vFwd) <= dv ? 0 : vFwd - Math.sign(vFwd) * dv;
      st.vel.set(0, Math.max(0, st.vel.y), 0).addScaledVector(fh, vFwd).addScaledVector(rh, vSide);
      const steer = -st.rud * M.steerRate * clamp(Math.abs(vFwd) / 8, 0, 1) / (1 + Math.abs(vFwd) / 30);
      st.heading -= steer * dt;
      // подъём носа только на скорости, близкой к скорости отрыва; боковой ветер сносит нос (флюгерность)
      const rotAuth = clamp((vFwd - M.vRot * 0.85) / (M.vRot * 0.15), 0, 1);
      let pr = st.el * 0.18 * rotAuth - (st.el <= 0 ? 0.35 * Math.min(1, st.pitchG / 0.03) : 0);
      if (st.el > 0 && rotAuth > 0) pr = st.el * 0.2 * rotAuth;
      st.pitchG = clamp(st.pitchG + pr * dt, 0, M.maxPitchGround);
      if (st.pitchG >= M.maxPitchGround - 1e-3 && st.el > 0.2 && st.msgT < 1) say(st, M.kind === 'fighter' ? '' : 'Угол касания хвоста!', 1.5);
      setGroundQuat(st);
      st.w.set(0, 0, 0);
      st.pos.y = world.groundTop(st.pos.x, st.pos.z) + lerp(M.bellyOffset, M.groundOffset, st.gear);
      if (st.vel.y > 0.05 && lift > mass * G * 0.98) { st.onGround = false; say(st, 'Отрыв!', 1.4); }
      st.pos.addScaledVector(st.vel, dt);
      if (!st.onGround) st.pos.y += 0.02;
      st.pos.y = Math.max(st.pos.y, world.groundTop(st.pos.x, st.pos.z) + lerp(M.bellyOffset, M.groundOffset, st.gear) - 0.001);
      if (st.gear < 0.9 && vFwd > 18) crash(st, 'Шасси убрано на земле');
      groundHazards(st, world);
      return;
    }

    // --- в воздухе ---
    const gamma = Math.asin(clamp(st.vel.y / Math.max(st.vel.length(), 1), -1, 1));
    const CLreq = V > 15 ? mass * G * Math.cos(gamma) / (Math.max(qbar, 1) * M.S) : 99;
    const alphaHold = clamp((CLreq - CL0) / M.CLa, -0.12, aStall * (M.protect && !st.direct ? 0.92 : 1.0));
    // «Помощь» (fly-by-wire): ручка меняет траекторию, без ручки самолёт держит её.
    // «Прямое»: ручка задаёт угол атаки относительно триммера, траекторию надо удерживать самому.
    let alphaCmd = (st.direct ? st.trimAlpha : alphaHold) + kPitch * 0.2;
    if (M.protect && !st.direct) alphaCmd = clamp(alphaCmd, -0.14, aStall * 0.92); else alphaCmd = clamp(alphaCmd, -0.2, aStall * 1.18);
    const auth = clamp(V / M.vRef, 0, 1.4);
    const pitchRateMax = M.kind === 'fighter' ? 1.0 : M.kind === 'cessna' ? 0.35 : 0.14;     // рад/с: у лайнера ~8°/с, как у настоящего
    let wz = clamp(2.5 * (alphaCmd - alpha), -pitchRateMax, pitchRateMax) * clamp(auth * 1.6, 0.05, 1);
    if (stalled && !(M.protect && !st.direct)) wz -= (alpha - aStall) * 3;                   // сваливание: нос падает
    st.alphaFloor = M.protect && !st.direct && alpha > aStall * 0.86;
    if (st.alphaFloor) st.thrCmd = Math.max(st.thrCmd, st.fuel > 0 ? 1 : 0);
    // крен: в режиме «Помощь» без ручки держится текущий крен, в «Прямом» самолёт сам не выравнивается
    let wx = st.ail * M.rollRate * clamp(auth * 1.2, 0.1, 1);
    if (!st.direct) {
      if (Math.abs(st.ail) < 0.05) { if (Math.abs(bank) > 0.58) wx = -Math.sign(bank) * 0.3; else if (Math.abs(bank) < 0.1) wx = -bank * 1.5; }
      else if (Math.abs(bank) > 1.15 && Math.sign(st.ail) === Math.sign(bank)) wx = 0;
    }
    if (stalled && !(M.protect && !st.direct)) wx += Math.sin(st.pos.x * 0.37) * 0.6;
    // рыскание: в «Помощи» вираж координируется сам; в «Прямом» нужен руль и есть обратная рыскливость
    let wy = -(beta * (st.direct ? 1.3 : 2.2) * clamp(auth, 0.1, 1)) - st.rud * M.yawRate * clamp(auth, 0.1, 1);
    if (st.direct) wy += wx * 0.12; else wy -= Math.tan(clamp(bank, -1.2, 1.2)) * G / Math.max(V, 35) * 0.8;
    st.w.x = sm(st.w.x, wx, 6); st.w.y = sm(st.w.y, wy, 4); st.w.z = sm(st.w.z, wz, 6);
    const ang = st.w.length() * dt;
    if (ang > 1e-6) { qTmp.setFromAxisAngle(tmpC.copy(st.w).normalize(), ang); st.q.multiply(qTmp).normalize(); }
    st.pos.addScaledVector(st.vel, dt);
    const fNow = tmpV.set(1, 0, 0).applyQuaternion(st.q); st.heading = Math.atan2(fNow.z, fNow.x); st.pitchG = Math.asin(clamp(fNow.y, -1, 1));

    // касание земли, зданий и воды
    const off = lerp(M.bellyOffset, M.groundOffset, st.gear), top = world.groundTop(st.pos.x, st.pos.z);
    st.agl = st.pos.y - M.groundOffset - top; st.vs = st.vel.y;
    if (st.pos.y - off <= top && st.vel.y <= 0) {
      const impact = -st.vel.y, water = world.heightAt(st.pos.x, st.pos.z) < -0.4, built = top > world.heightAt(st.pos.x, st.pos.z) + 0.5;
      st.impact = impact;
      if (water) return crash(st, 'Приводнение: самолёт не амфибия');
      if (built) return crash(st, 'Столкновение со зданием');
      const slope = Math.abs(world.heightAt(st.pos.x + 40, st.pos.z) - world.heightAt(st.pos.x - 40, st.pos.z)) + Math.abs(world.heightAt(st.pos.x, st.pos.z + 40) - world.heightAt(st.pos.x, st.pos.z - 40));
      if (slope > 14) return crash(st, 'Столкновение с горой: склон слишком крутой для посадки');
      if (st.gear < 0.9) return crash(st, 'Посадка без выпущенного шасси');
      if (impact > M.crashVs) return crash(st, 'Слишком жёсткое касание (' + impact.toFixed(1) + ' м/с)');
      if (Math.abs(bank) > 0.3) return crash(st, 'Касание крылом: крен ' + Math.round(Math.abs(bank) / D2R) + '°');
      if (Math.abs(st.pitchG) > 0.5) return crash(st, 'Касание под большим углом');
      if (st.pitchG < -0.1) return crash(st, 'Касание носовой стойкой');
      st.onGround = true; st.pos.y = top + off; st.vel.y = 0;
      const sc = impact < 1.2 ? 120 : impact < 2.2 ? 80 : impact < M.hardVs ? 40 : 10; st.score += sc;
      say(st, impact < 1.2 ? 'Идеальная посадка! +' + sc : impact < M.hardVs ? 'Посадка. Скорость снижения ' + impact.toFixed(1) + ' м/с, +' + sc : 'Жёсткая посадка!', 3);
    } else if (st.pos.y - 1.0 < top && st.vel.y < 0) crash(st, 'Столкновение с землёй');
    else if (top > st.pos.y - 3 && top > world.heightAt(st.pos.x, st.pos.z) + 1) crash(st, 'Столкновение со зданием');
    if (st.pos.y - off < top - 3) crash(st, 'Столкновение с землёй');
    // предупреждения
    if (st.stall && st.msgT < 0.3) say(st, 'СВАЛИВАНИЕ! Опустите нос', 0.6);
    else if (st.agl < 120 && st.vs < -10 && st.gear < 0.9 && st.msgT < 0.3) say(st, 'ВЫПУСТИТЕ ШАССИ', 0.8);
    else if (st.agl < 200 && st.vs < -9 && st.msgT < 0.3) say(st, 'PULL UP! Тяните на себя', 0.6);
    else if (st.overspeed && st.msgT < 0.3) say(st, st.overspeed, 0.8);
  }

  function toggleAP(st) {
    if (st.onGround) return say(st, 'Автопилот включается в воздухе', 1.6);
    st.ap = !st.ap;
    if (st.ap) { st.apAlt = Math.round(st.pos.y / 10) * 10; st.apHdg = st.heading; st.apSpd = Math.round(st.ias / 2) * 2; say(st, 'Автопилот включён: W/S — высота, A/D — курс, Shift/C — скорость', 2.6); }
    else say(st, 'Автопилот выключен', 1.4);
  }
  /** what: 'alt' (±100 м), 'hdg' (±5°), 'spd' (±10 км/ч) */
  function apAdjust(st, what, dir) {
    if (!st.ap) return;
    if (what === 'alt') st.apAlt = clamp(st.apAlt + dir * 100, 50, 9000);
    else if (what === 'hdg') st.apHdg += dir * 5 * D2R;
    else st.apSpd = clamp(st.apSpd + dir * 10 / 3.6, st.M.vRot, st.M.vThr);
  }
  function toggleDirect(st) {
    st.direct = !st.direct; st.trimAlpha = clamp(st.alpha, -0.1, 0.3);
    say(st, st.direct ? 'ПРЯМОЕ управление: нужен триммер (T/Y), самолёт сам не держит траекторию и может сорваться' : 'ПОМОЩЬ включена: самолёт держит траекторию', 3.2);
  }

  function groundHazards(st, world) {
    const h = world.heightAt(st.pos.x, st.pos.z);
    if (h < -0.4) crash(st, 'Съезд в воду');
  }
  function crash(st, text) { st.crashed = 3.2; st.crashMsg = text; st.vel.set(0, 0, 0); say(st, '', 0); }

  function toggleFlaps(st) { st.flapIdx = (st.flapIdx + 1) % FLAP_STEPS.length; say(st, 'Закрылки: ' + FLAP_NAMES[st.flapIdx], 1.6); }
  function toggleGear(st) {
    if (st.M.fixedGear) return say(st, 'Шасси неубираемое', 1.5);
    if (st.onGround && st.gearTgt === 1) return say(st, 'Шасси нельзя убрать на земле', 1.8);
    st.gearTgt = st.gearTgt ? 0 : 1; say(st, st.gearTgt ? 'Шасси выпускается' : 'Шасси убирается', 1.5);
  }

  /* ---------- Поза модели ---------- */

  const flashT = (t, period, on) => (t % period) < on;
  function pose(A, st, dt) {
    const M = st.M;
    A.t += dt;
    A.root.visible = st.crashed <= 0;
    A.root.position.copy(st.pos); A.root.quaternion.copy(st.q);
    // агрегаты
    if (A.gears.nose) {
      const gp = M.fixedGear ? 1 : st.gear;
      if (A.id === 'a320' || A.id === 'b737' || M.kind === 'fighter') {
        A.gears.nose.rotation.z = (1 - gp) * -1.5; A.gears.nose.visible = gp > 0.04;
        for (const k of ['mainL', 'mainR']) { const g = A.gears[k]; g.rotation.x = (1 - gp) * (k === 'mainR' ? 1.4 : -1.4); g.visible = gp > 0.04; }   // стойки убираются к оси
      }
    }
    const gv = st.onGround ? Math.sqrt(st.vel.x * st.vel.x + st.vel.z * st.vel.z) : st.vel.length() * 0.3 * (st.gear > 0.9 ? 1 : 0);
    st.wheelSpin -= gv * dt;
    for (const w of A.wheels) w.spin.rotation.z = st.wheelSpin / w.R;
    // поверхности управления
    const fp = st.flaps;
    for (const a of A.ail) a.h.rotation.z = -a.sgn * st.ail * 0.5 + (A.id === 'a320' || A.id === 'b737' ? st.spoil * 0 : 0);
    for (const e of A.elev) e.rotation.z = -clamp(st.el, -1, 1) * 0.42;
    if (A.rudder) A.rudder.rotation.y = st.rud * 0.45;
    for (const f of A.flapsP) { f.rotation.z = fp * 0.6; f.position.set(f.userData.base.x - fp * 0.55, f.userData.base.y - fp * 0.12, f.userData.base.z); }
    for (const s of A.slatsP) { s.rotation.z = fp > 0.05 ? 0.35 : 0; s.position.set(s.userData.base.x + (fp > 0.05 ? 0.35 : 0), s.userData.base.y - (fp > 0.05 ? 0.1 : 0), s.userData.base.z); }
    for (const sp of A.spoilersP) sp.rotation.z = -st.spoil * (st.onGround ? 1 : 0.6) * 0.95;
    // двигатели: вентиляторы крутятся пропорционально тяге
    for (const fan of A.fans) fan.rotation.x += dt * (6 + st.thr * 90);
    if (A.prop) { A.prop.rotation.x += dt * (20 + st.thr * 210); A.propDisc.material.opacity = clamp(st.thr * 0.22 + 0.04, 0, 0.3); }
    if (A.flames) { A.flames[0].material.opacity = clamp(st.thr * 0.9 - 0.2, 0, 0.9); A.flames[1].material.opacity = st.burn * 0.95; }
    // огни
    const t = A.t;
    for (const s of A.strobes) s.visible = A.lightsOn && (flashT(t, 1.2, 0.07) || flashT(t - 0.2, 1.2, 0.07));
    for (const b of A.beacons) b.visible = A.lightsOn && flashT(t, 1.4, 0.15);
    for (const sp of A.spots) sp.visible = A.lightsOn && st.crashed <= 0 && st.lightsOn;
    return gv;
  }

  /* ---------- Камера ---------- */

  const camTarget = V3(), camPos = V3(), camQ = new THREE.Quaternion(), qOff = new THREE.Quaternion().setFromAxisAngle(Y_AXIS, -Math.PI / 2);
  let camYaw = 0, camInit = false;
  function updateCamera(cam, st, dt, view, A) {
    const M = st.M;
    if (view === 'cockpit') {
      camPos.copy(A.cockpitPos).applyQuaternion(st.q).add(st.pos);
      camQ.copy(st.q).multiply(qOff);
      cam.position.copy(camPos); cam.quaternion.copy(camQ);
      const fov = 72; if (Math.abs(cam.fov - fov) > 0.1) { cam.fov = fov; cam.updateProjectionMatrix(); }
      return;
    }
    // вид сзади: курс следует за траекторией, крен камеры не повторяет крен самолёта
    const spd = st.vel.length(), tgtYaw = spd > 10 ? Math.atan2(st.vel.z, st.vel.x) : st.heading;
    const blend = Math.atan2(Math.sin(tgtYaw - st.heading), Math.cos(tgtYaw - st.heading)) * clamp(spd / 80, 0, 1) * 0.6;
    let want = st.heading + blend;
    if (!camInit) { camYaw = want; camInit = true; }
    const dY = Math.atan2(Math.sin(want - camYaw), Math.cos(want - camYaw)); camYaw += dY * (1 - Math.exp(-3 * dt));
    const dist = M.camDist * (1 + clamp(spd / 300, 0, 0.35)), pitch = clamp(st.pitchG, -0.5, 0.6) * 0.5;
    camTarget.copy(st.pos);
    camPos.set(st.pos.x - Math.cos(camYaw) * dist, st.pos.y + M.camH + dist * 0.12 - Math.sin(pitch) * dist * 0.4, st.pos.z - Math.sin(camYaw) * dist);
    cam.position.lerp(camPos, 1 - Math.exp(-(camInit ? 9 : 100) * dt));
    cam.up.set(0, 1, 0); cam.lookAt(st.pos.x + Math.cos(camYaw) * M.L * 0.2, st.pos.y + M.camH * 0.1, st.pos.z + Math.sin(camYaw) * M.L * 0.2);
    const fov = 58 + clamp(spd / 260, 0, 1) * 14; if (Math.abs(cam.fov - fov) > 0.1) { cam.fov = lerp(cam.fov, fov, 0.1); cam.updateProjectionMatrix(); }
  }
  const resetCamera = () => { camInit = false; };

  /* ---------- Приборы ---------- */

  /** Пилотажный дисплей: горизонт, ленты скорости (узлы) и высоты (м), курс, режим и цели автопилота. */
  function drawPFD(canvas, st) {
    const g = canvas.getContext('2d'), W = canvas.width, H = canvas.height, tw = 54, hh = 24, h = H - hh;
    const cx = W / 2, cy = h / 2;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H); g.fillStyle = '#0a0e15'; g.fillRect(0, 0, W, H);
    // искусственный горизонт
    g.save(); g.beginPath(); g.rect(tw, 0, W - tw * 2, h); g.clip(); g.translate(cx, cy); g.rotate(-st.bank);
    const pp = 3.4, off = (st.pitch / D2R) * pp, R = W * 1.5;
    g.fillStyle = '#2f79c4'; g.fillRect(-R, -R + off, 2 * R, R); g.fillStyle = '#7a5230'; g.fillRect(-R, off, 2 * R, R);
    g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(-R, off); g.lineTo(R, off); g.stroke();
    g.font = '9px sans-serif'; g.fillStyle = '#fff'; g.textAlign = 'center';
    for (let d = -30; d <= 30; d += 5) { if (!d) continue; const y = off - d * pp, w = d % 10 ? 10 : 22; g.beginPath(); g.moveTo(-w, y); g.lineTo(w, y); g.stroke(); if (!(d % 10)) g.fillText(String(Math.abs(d)), w + 10, y + 3); }
    g.restore();
    // шкала крена
    g.save(); g.translate(cx, cy); g.strokeStyle = '#fff'; g.lineWidth = 1.5;
    for (const a of [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60]) { const t = a * D2R, r0 = h / 2 - 4, r1 = r0 - (a % 30 === 0 ? 9 : 5); g.beginPath(); g.moveTo(Math.sin(t) * r0, -Math.cos(t) * r0); g.lineTo(Math.sin(t) * r1, -Math.cos(t) * r1); g.stroke(); }
    g.rotate(-st.bank); g.fillStyle = '#ffd34d'; g.beginPath(); g.moveTo(0, -(h / 2 - 5)); g.lineTo(-5, -(h / 2 - 14)); g.lineTo(5, -(h / 2 - 14)); g.closePath(); g.fill(); g.restore();
    // символ самолёта
    g.strokeStyle = '#ffd34d'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(cx - 30, cy); g.lineTo(cx - 10, cy); g.lineTo(cx - 10, cy + 6); g.moveTo(cx + 30, cy); g.lineTo(cx + 10, cy); g.lineTo(cx + 10, cy + 6); g.stroke();
    g.beginPath(); g.arc(cx, cy, 2, 0, 7); g.stroke();
    // ленты скорости и высоты
    const tape = (x0, val, tick, span, bug) => {
      const left = x0 < W / 2, sc = (h / 2) / span;
      g.save(); g.beginPath(); g.rect(x0, 0, tw, h); g.clip(); g.fillStyle = 'rgba(10,14,22,.86)'; g.fillRect(x0, 0, tw, h);
      g.font = '10px sans-serif'; g.fillStyle = '#e8edf5'; g.strokeStyle = '#e8edf5'; g.lineWidth = 1; g.textAlign = left ? 'right' : 'left';
      for (let v = Math.floor((val - span) / tick) * tick; v <= val + span; v += tick) {
        if (v < 0) continue;
        const y = cy - (v - val) * sc, major = Math.round(v / tick) % 2 === 0;
        g.beginPath(); g.moveTo(left ? x0 + tw : x0, y); g.lineTo(left ? x0 + tw - (major ? 9 : 5) : x0 + (major ? 9 : 5), y); g.stroke();
        if (major) g.fillText(String(Math.round(v)), left ? x0 + tw - 12 : x0 + 12, y + 3);
      }
      if (bug !== undefined) { const y = clamp(cy - (bug - val) * sc, 5, h - 5); g.fillStyle = '#22d3ee'; g.fillRect(left ? x0 + tw - 7 : x0, y - 3, 7, 6); }
      g.restore();
      g.fillStyle = '#000'; g.fillRect(x0, cy - 9, tw, 18); g.strokeStyle = '#ffd34d'; g.lineWidth = 1; g.strokeRect(x0 + 0.5, cy - 9, tw - 1, 18);
      g.fillStyle = '#fff'; g.font = 'bold 12px sans-serif'; g.textAlign = 'center'; g.fillText(String(Math.round(val)), x0 + tw / 2, cy + 4);
    };
    tape(0, st.ias * 1.944, 10, 50, st.ap ? st.apSpd * 1.944 : undefined);
    tape(W - tw, Math.max(0, st.pos.y - st.M.groundOffset), 20, 100, st.ap ? st.apAlt - st.M.groundOffset : undefined);
    // нижняя строка: курс, вертикальная скорость, режим
    g.fillStyle = '#0a0e15'; g.fillRect(0, h, W, hh); g.font = 'bold 12px sans-serif'; g.textBaseline = 'middle';
    g.textAlign = 'left'; g.fillStyle = '#fff'; g.fillText('HDG ' + String(compass(st)).padStart(3, '0') + (st.ap ? ' → ' + String(((Math.round(st.apHdg / D2R + 90) % 360) + 360) % 360).padStart(3, '0') : ''), 6, h + hh / 2);
    g.textAlign = 'center'; g.fillStyle = st.vel.y < -6 ? '#ff6b6b' : '#e8edf5'; g.fillText('VS ' + (st.vel.y >= 0 ? '+' : '') + st.vel.y.toFixed(1), cx + 8, h + hh / 2);
    g.textAlign = 'right'; g.fillStyle = st.direct ? '#ffb02e' : '#4ade80'; g.fillText(st.direct ? 'DIRECT' : 'ASSIST', W - 6, h + hh / 2);
    if (st.ap) { g.textAlign = 'left'; g.fillStyle = '#22d3ee'; g.font = 'bold 13px sans-serif'; g.fillText('AP', tw + 6, 12); }
    g.textBaseline = 'alphabetic';
  }
  const compass = (st) => ((Math.round(st.heading / D2R + 90) % 360) + 360) % 360;

  window.GPUPlane = { MODELS, MODEL_IDS, FLAP_NAMES, build, disposeObj, newState, reset, step, pose, updateCamera, resetCamera, toggleFlaps, toggleGear, toggleAP, apAdjust, toggleDirect, drawPFD, compass, say };
})();
