/* GPU Drift: большой мир — остров 24×24 км. В центре ровное поле (площадка дрифта, аэродром, дороги), вокруг холмы и горы
   со снегом, озёра, океан, лес, ночной город и облака. Рельеф считается функцией heightAt(x, z) (метры), её же
   использует физика самолёта. Подключается после three.min.js; сцену наполняет GPUWorld.build(scene). */
(() => {
  'use strict';
  const THREE = window.THREE;
  if (!THREE) return;

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const hash = (ix, iz) => { let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iz | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const vnoise = (x, z) => {
    const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
    return lerp(lerp(hash(ix, iz), hash(ix + 1, iz), u), lerp(hash(ix, iz + 1), hash(ix + 1, iz + 1), u), v);
  };
  const fbm = (x, z, o = 5) => { let s = 0, a = 0.5, f = 1; for (let i = 0; i < o; i++) { s += a * vnoise(x * f, z * f); f *= 2; a *= 0.5; } return s; };
  let seed = 12345;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };   // свой генератор: мир всегда одинаковый

  /* ---------- Геометрия мира ---------- */

  const RW = { x0: -1500, x1: 1500, z: 900, w: 45 };            // взлётная полоса вдоль оси X
  const CITY = { x: 4300, z: -1700, half: 600 };
  const FLAT_R = 3200, FENCE_R = 3000;
  const LAKES = [{ x: -5600, z: 3800, r: 1400 }, { x: 2500, z: 6200, r: 1000 }, { x: 6200, z: 3000, r: 800 }];
  const buildings = [];                                          // коробки зданий для столкновений самолёта

  function heightAt(x, z) {
    const d = Math.hypot(x, z);
    let rise = smooth(FLAT_R, FLAT_R + 2600, d) * smooth(CITY.half + 200, CITY.half + 1000, Math.hypot(x - CITY.x, z - CITY.z));
    let h = 0;
    if (rise > 0) {
      const n = fbm(x * 0.00045 + 11.3, z * 0.00045 + 4.7, 5), ridge = 1 - Math.abs(fbm(x * 0.0009 + 30, z * 0.0009 + 9, 4) * 2 - 1);
      h = (n * 480 + ridge * ridge * 420) * rise * rise;
    }
    for (const L of LAKES) {
      const dd = Math.hypot(x - L.x, z - L.z);
      if (dd < L.r) { const t = 1 - dd / L.r; h = lerp(h, -30 * Math.sqrt(t) - 1.5, smooth(0, 0.3, t)); }
    }
    return h - smooth(8500, 11800, Math.max(Math.abs(x), Math.abs(z))) * 170;
  }
  /** Высота поверхности с учётом зданий (для самолёта). */
  function groundTop(x, z) {
    let h = heightAt(x, z);
    if (Math.abs(x - CITY.x) < CITY.half + 80 && Math.abs(z - CITY.z) < CITY.half + 80) {
      for (const b of buildings) if (x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1 && b.top > h) h = b.top;
    }
    return h;
  }
  /** Асфальт (площадка, полоса, рулёжка, перрон, дороги)? Нужен физике машины: на траве сцепление хуже. */
  function isPaved(x, z) {
    if (Math.abs(x) < 145 && Math.abs(z) < 145) return true;
    if (Math.abs(z - RW.z) < RW.w / 2 + 3 && x > RW.x0 - 40 && x < RW.x1 + 40) return true;
    if (Math.abs(z - (RW.z - 100)) < 13 && Math.abs(x) < 1480) return true;
    if (Math.abs(x) < 330 && z > RW.z - 300 && z < RW.z - 95) return true;
    if (Math.abs(x) < 9 && z > 130 && z < RW.z - 290) return true;
    if (Math.abs(z) < 9 && x > 130 && x < 2900) return true;
    return false;
  }

  /* ---------- Текстуры ---------- */

  const cvs = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const tex = (c, rep) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; } return t; };
  function noiseCanvas(size, base, spread, dots) {
    const c = cvs(size, size), g = c.getContext('2d');
    g.fillStyle = base; g.fillRect(0, 0, size, size);
    for (let i = 0; i < size * 1.2; i++) { const x = rnd() * size, y = rnd() * size, r = 3 + rnd() * 14, a = 0.02 + rnd() * 0.035; g.fillStyle = rnd() > 0.5 ? `rgba(0,0,0,${a})` : `rgba(255,255,255,${a})`; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
    for (let i = 0; i < dots; i++) { const v = spread[0] + rnd() * spread[1] | 0; g.fillStyle = `rgba(${v},${v},${v},${0.2 + rnd() * 0.35})`; g.fillRect(rnd() * size, rnd() * size, 1 + rnd() * 1.5, 1 + rnd() * 1.5); }
    return c;
  }
  const glow = (() => { let t = null; return () => t || (t = (() => { const c = cvs(64, 64), g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.3, 'rgba(255,255,255,.45)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return tex(c); })()); })();

  /** Разметка полосы: оси в метрах от центра полосы, текст масштабируется вместе с картинкой. */
  function runwayMarkings() {
    const W = 4096, H = 128, c = cvs(W, H), g = c.getContext('2d');
    const L = RW.x1 - RW.x0;
    g.setTransform(W / L, 0, 0, H / RW.w, W / 2, H / 2);
    g.fillStyle = 'rgba(245,245,240,.92)';
    g.fillRect(-L / 2 + 8, -RW.w / 2 + 0.7, L - 16, 0.5); g.fillRect(-L / 2 + 8, RW.w / 2 - 1.2, L - 16, 0.5);              // кромки
    for (let x = -L / 2 + 360; x < L / 2 - 360; x += 50) g.fillRect(x, -0.45, 30, 0.9);                                    // осевая
    for (const s of [-1, 1]) {
      const e = s * (L / 2 - 6);
      for (let i = -7; i <= 7; i++) if (i !== 0) g.fillRect(s < 0 ? -L / 2 + 6 : L / 2 - 36, i * 2.7 - 0.9, 30, 1.8);       // пороговые полосы
      for (const d of [300, 450, 600, 750, 900]) { const px = s * (L / 2 - 6 - d), w = d === 450 ? 45 : 22.5; for (const zz of [-1, 1]) g.fillRect(px - w / 2, zz * (d === 450 ? 9 : 6.5) - 1.6, w, 3.2); }   // зона приземления
      g.save(); g.translate(s * (L / 2 - 75), 0); g.rotate(s < 0 ? Math.PI / 2 : -Math.PI / 2);
      g.font = 'bold 17px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s < 0 ? '09' : '27', 0, 0); g.restore();
    }
    return tex(c);
  }
  function windowTextures() {
    const mk = (lit) => {
      const c = cvs(256, 256), g = c.getContext('2d'); g.fillStyle = lit ? '#000' : '#5d6068'; g.fillRect(0, 0, 256, 256);
      if (!lit) { g.fillStyle = 'rgba(0,0,0,.12)'; for (let i = 0; i < 700; i++) g.fillRect(rnd() * 256, rnd() * 256, 2, 2); }
      for (let r = 0; r < 4; r++) for (let q = 0; q < 4; q++) {
        const on = rnd() > 0.55;
        g.fillStyle = lit ? (on ? `rgb(255,${190 + rnd() * 40 | 0},${110 + rnd() * 50 | 0})` : '#000') : (on ? '#2b3446' : '#1b2230');
        g.fillRect(q * 64 + 10, r * 64 + 12, 44, 38);
      }
      return tex(c, true);
    };
    return [mk(false), mk(true)];
  }

  /* ---------- Построение ---------- */

  function build(scene) {
    // --- рельеф ---
    const SIZE = 24000, SEG = 300;
    const tg = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG); tg.rotateX(-Math.PI / 2);
    const pos = tg.attributes.position, cnt = pos.count;
    for (let i = 0; i < cnt; i++) pos.setY(i, heightAt(pos.getX(i), pos.getZ(i)));
    tg.computeVertexNormals();
    const nor = tg.attributes.normal, col = new Float32Array(cnt * 3), c = new THREE.Color();
    for (let i = 0; i < cnt; i++) {
      const x = pos.getX(i), z = pos.getZ(i), h = pos.getY(i), slope = 1 - nor.getY(i), nz = vnoise(x * 0.002, z * 0.002), d = Math.hypot(x, z);
      let r, g, b;
      if (h < -1) { r = 0.16; g = 0.24; b = 0.28; }
      else if (h < 3) { const t = smooth(-1, 3, h); r = lerp(0.22, 0.74, t); g = lerp(0.3, 0.68, t); b = lerp(0.3, 0.5, t); }
      else {
        r = lerp(0.16, 0.33, nz); g = lerp(0.27, 0.43, nz); b = lerp(0.1, 0.18, nz);
        if (d < FLAT_R + 100) { r = lerp(0.26, 0.36, nz); g = lerp(0.38, 0.47, nz); b = lerp(0.14, 0.2, nz); }
        const alp = smooth(180, 380, h); r = lerp(r, 0.4, alp); g = lerp(g, 0.37, alp); b = lerp(b, 0.26, alp);
        const rock = smooth(0.2, 0.4, slope); r = lerp(r, 0.43, rock); g = lerp(g, 0.4, rock); b = lerp(b, 0.37, rock);
        const snow = smooth(470 + nz * 90, 560 + nz * 90, h) * (1 - rock * 0.5); r = lerp(r, 0.93, snow); g = lerp(g, 0.95, snow); b = lerp(b, 0.98, snow);
      }
      c.setRGB(r, g, b, THREE.SRGBColorSpace); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    tg.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const detail = tex(noiseCanvas(512, '#c8c8c8', [120, 120], 7000), true); detail.repeat.set(SIZE / 40, SIZE / 40);
    const terrain = new THREE.Mesh(tg, new THREE.MeshStandardMaterial({ map: detail, vertexColors: true, roughness: 1, metalness: 0 }));
    terrain.position.y = -0.03; terrain.receiveShadow = true; scene.add(terrain);

    // океан и озёра
    const water = new THREE.Mesh(new THREE.PlaneGeometry(90000, 90000), new THREE.MeshStandardMaterial({ color: 0x1b4a66, roughness: 0.12, metalness: 0.6, envMapIntensity: 1.6, transparent: true, opacity: 0.93 }));
    water.rotation.x = -Math.PI / 2; water.position.y = -1.0; scene.add(water);

    // --- аэродром ---
    const asphalt = tex(noiseCanvas(512, '#3a3b3f', [40, 90], 9000), true);
    const strip = (x, z, w, d, rep, mat) => {
      const t = asphalt.clone(); t.needsUpdate = true; t.repeat.set(w / rep, d / rep);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat || new THREE.MeshStandardMaterial({ map: t, roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
      m.rotation.x = -Math.PI / 2; m.position.set(x, 0.03, z); m.receiveShadow = true; scene.add(m); return m;
    };
    strip(0, RW.z, RW.x1 - RW.x0 + 80, RW.w + 8, 6);
    const rm = new THREE.Mesh(new THREE.PlaneGeometry(RW.x1 - RW.x0, RW.w), new THREE.MeshStandardMaterial({ map: runwayMarkings(), transparent: true, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    rm.rotation.x = -Math.PI / 2; rm.position.set(0, 0.045, RW.z); rm.receiveShadow = true; scene.add(rm);
    strip(0, RW.z - 100, 2960, 24, 6);                                       // рулёжка
    for (const x of [-1200, -600, 0, 600, 1200]) strip(x, RW.z - 50, 24, 100, 6);      // съезды
    const apronTex = tex(noiseCanvas(512, '#8c8e92', [110, 70], 5000), true);
    const apron = strip(0, RW.z - 200, 660, 210, 14, new THREE.MeshStandardMaterial({ map: (() => { const t = apronTex.clone(); t.needsUpdate = true; t.repeat.set(660 / 14, 210 / 14); return t; })(), roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
    strip(0, 145 + (RW.z - 290 - 130) / 2 + 0, 16, RW.z - 290 - 130, 8);   // дорога от площадки к перрону
    strip(1515, 0, 2770, 16, 8);                                             // дорога на восток

    // огни полосы, рулёжки, подхода
    const pts = (arr, color, size) => {
      const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(arr), 3));
      const p = new THREE.Points(g, new THREE.PointsMaterial({ map: glow(), color, size, sizeAttenuation: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      p.frustumCulled = false; scene.add(p);
    };
    const edge = [], thrG = [], thrR = [], taxi = [], appr = [];
    for (let x = RW.x0; x <= RW.x1; x += 60) for (const s of [-1, 1]) edge.push(x, 0.5, RW.z + s * (RW.w / 2 + 1.5));
    for (let i = -8; i <= 8; i++) { thrG.push(RW.x0 - 2, 0.4, RW.z + i * 2.6); thrR.push(RW.x1 + 2, 0.4, RW.z + i * 2.6); }
    for (let x = -1450; x <= 1450; x += 40) for (const s of [-1, 1]) taxi.push(x, 0.4, RW.z - 100 + s * 13);
    for (const s of [-1, 1]) for (let d = 30; d <= 480; d += 30) { appr.push(s * (RW.x1 + d), 0.8, RW.z); if (d % 150 === 0) for (let k = -3; k <= 3; k++) appr.push(s * (RW.x1 + d), 0.8, RW.z + k * 3.5); }
    pts(edge, 0xfff1d0, 9); pts(thrG, 0x30ff70, 10); pts(thrR, 0xff3a30, 10); pts(taxi, 0x3a7aff, 7); pts(appr, 0xffffff, 12);

    // здания аэропорта
    const glassTex = (() => { const c = cvs(512, 64), g = c.getContext('2d'); g.fillStyle = '#10202c'; g.fillRect(0, 0, 512, 64); for (let i = 0; i < 40; i++) { g.fillStyle = rnd() > 0.3 ? 'rgba(255,205,130,.85)' : 'rgba(120,170,200,.5)'; g.fillRect(i * 12.8 + 1, 8, 10, 44); } const t = tex(c, true); t.repeat.set(1, 1); return t; })();
    const termMat = new THREE.MeshStandardMaterial({ map: glassTex, emissiveMap: glassTex, emissive: 0xffffff, emissiveIntensity: 0.7, roughness: 0.25, metalness: 0.4 });
    const wall = new THREE.MeshStandardMaterial({ color: 0xcfd2d6, roughness: 0.7 });
    const term = new THREE.Mesh(new THREE.BoxGeometry(240, 16, 34), [wall, wall, wall, wall, termMat, wall]); term.position.set(0, 8, RW.z - 345); term.castShadow = term.receiveShadow = true; scene.add(term);
    const roofT = new THREE.Mesh(new THREE.BoxGeometry(250, 1.6, 42), new THREE.MeshStandardMaterial({ color: 0x40454d, roughness: 0.5, metalness: 0.5 })); roofT.position.set(0, 16.6, RW.z - 345); roofT.castShadow = true; scene.add(roofT);
    for (let i = -3; i <= 3; i++) { const jb = new THREE.Mesh(new THREE.BoxGeometry(3, 3.2, 46), wall); jb.position.set(i * 36, 5, RW.z - 316 + 0); jb.castShadow = true; scene.add(jb); }
    const tower = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 4.4, 40, 18), wall); shaft.position.y = 20; shaft.castShadow = true; tower.add(shaft);
    const cab = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 5.6, 7, 18), new THREE.MeshStandardMaterial({ color: 0x0f1b25, emissive: 0xffc070, emissiveIntensity: 0.9, roughness: 0.2, metalness: 0.6 })); cab.position.y = 43.5; tower.add(cab);
    const capT = new THREE.Mesh(new THREE.CylinderGeometry(7.8, 7.8, 1.2, 18), new THREE.MeshStandardMaterial({ color: 0x40454d })); capT.position.y = 47.6; tower.add(capT);
    const bc = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow(), color: 0xff3030, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); bc.scale.set(14, 14, 1); bc.position.y = 52; tower.add(bc);
    tower.position.set(330, 0, RW.z - 300); scene.add(tower);
    for (const hx of [-700, -560]) { const h = new THREE.Mesh(new THREE.CylinderGeometry(20, 20, 60, 20, 1, false, 0, Math.PI), new THREE.MeshStandardMaterial({ color: 0x8d949c, roughness: 0.5, metalness: 0.6, side: THREE.DoubleSide })); h.rotation.z = Math.PI / 2; h.rotation.y = Math.PI / 2; h.position.set(hx, 0, RW.z - 230); h.castShadow = true; scene.add(h); }

    // --- ночной город (вне забора, виден с воздуха и от забора) ---
    const [facade, litMap] = windowTextures();
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x3a3c42, roughness: 0.8 });
    const bins = [24, 40, 62, 90, 125, 165];
    const binMesh = bins.map((H) => {
      const geo = new THREE.BoxGeometry(50, H, 50), uv = geo.attributes.uv, nrm = geo.attributes.normal;
      for (let i = 0; i < uv.count; i++) if (Math.abs(nrm.getY(i)) < 0.5) uv.setXY(i, uv.getX(i) * (50 / 14), uv.getY(i) * (H / 14));
      const side = new THREE.MeshStandardMaterial({ map: facade, emissiveMap: litMap, emissive: 0xffffff, emissiveIntensity: 1.5, roughness: 0.5, metalness: 0.3 });
      const m = new THREE.InstancedMesh(geo, [side, side, roofMat, roofMat, side, side], 70); m.count = 0; m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false;
      scene.add(m); return m;
    });
    const cityStreet = new THREE.Mesh(new THREE.PlaneGeometry(CITY.half * 2 + 120, CITY.half * 2 + 120), new THREE.MeshStandardMaterial({ map: (() => { const t = asphalt.clone(); t.needsUpdate = true; t.repeat.set(200, 200); return t; })(), roughness: 0.9, color: 0x9a9a9a }));
    cityStreet.rotation.x = -Math.PI / 2; cityStreet.position.set(CITY.x, 0.03, CITY.z); cityStreet.receiveShadow = true; scene.add(cityStreet);
    const lamps = [], mtx = new THREE.Matrix4(), quat = new THREE.Quaternion(), sc = new THREE.Vector3(), ps = new THREE.Vector3();
    for (let bi = -3; bi <= 3; bi++) for (let bj = -3; bj <= 3; bj++) {
      const cx = CITY.x + bi * 170, cz = CITY.z + bj * 170;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const dist = Math.hypot(bi, bj), hMax = 30 + 140 * Math.exp(-dist / 1.6), H = Math.max(18, hMax * (0.35 + rnd() * 0.65));
        let bin = 0; while (bin < bins.length - 1 && bins[bin] < H) bin++;
        const m = binMesh[bin], w = 0.85 + rnd() * 0.3, x = cx + sx * 31, z = cz + sz * 31;
        if (m.count >= 70) continue;
        ps.set(x, bins[bin] / 2, z); sc.set(w, 1, w); mtx.compose(ps, quat, sc); m.setMatrixAt(m.count++, mtx);
        buildings.push({ x0: x - 25 * w, x1: x + 25 * w, z0: z - 25 * w, z1: z + 25 * w, top: bins[bin] });
      }
    }
    for (let s = -CITY.half; s <= CITY.half; s += 40) for (const k of [-3, -2, -1, 0, 1, 2, 3]) { lamps.push(CITY.x + s, 8, CITY.z + k * 170 + 0); lamps.push(CITY.x + k * 170, 8, CITY.z + s); }
    pts(lamps, 0xffd49a, 16);
    binMesh.forEach((m) => { m.instanceMatrix.needsUpdate = true; });

    // --- лес ---
    const MAXT = 6000, treesPos = [];
    let tries = 0;
    while (treesPos.length < MAXT && tries++ < 40000) {
      const x = (rnd() - 0.5) * 19000, z = (rnd() - 0.5) * 19000, h = heightAt(x, z), d = Math.hypot(x, z);
      if (h < 4 || h > 430) continue;
      if (d < 750) continue;
      if (Math.abs(z - RW.z) < 380 && Math.abs(x) < 1800) continue;
      if (Math.abs(x) < 40 && z > 0 && z < RW.z) continue;
      if (Math.abs(z) < 40 && x > 0 && x < 3000) continue;
      if (d < FENCE_R + 60 && d > FENCE_R - 60) continue;
      if (Math.abs(x - CITY.x) < CITY.half + 150 && Math.abs(z - CITY.z) < CITY.half + 150) continue;
      if (fbm(x * 0.0013 + 7, z * 0.0013 + 2, 3) < 0.5) continue;
      const sl = Math.abs(heightAt(x + 20, z) - h) + Math.abs(heightAt(x, z + 20) - h); if (sl > 22) continue;
      treesPos.push([x, h, z]);
    }
    const crown = new THREE.InstancedMesh(new THREE.ConeGeometry(2.6, 8, 7), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 }), treesPos.length);
    const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.28, 0.4, 3, 6), new THREE.MeshStandardMaterial({ color: 0x4a3322, roughness: 1 }), treesPos.length);
    const cc = new THREE.Color();
    treesPos.forEach(([x, h, z], i) => {
      const s = 0.8 + rnd() * 0.9;
      sc.set(s, s * (0.9 + rnd() * 0.4), s); quat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 6.28);
      ps.set(x, h + 3 * s + 3.4 * s, z); mtx.compose(ps, quat, sc); crown.setMatrixAt(i, mtx);
      ps.set(x, h + 1.5 * s, z); trunk.setMatrixAt(i, mtx.compose(ps, quat, sc));
      cc.setRGB(0.08 + rnd() * 0.1, 0.22 + rnd() * 0.16, 0.07 + rnd() * 0.07, THREE.SRGBColorSpace); crown.setColorAt(i, cc);
    });
    crown.frustumCulled = false; trunk.frustumCulled = false; scene.add(crown, trunk);

    // --- забор по границе поля для машин ---
    const rail = new THREE.Mesh(new THREE.TorusGeometry(FENCE_R, 0.12, 6, 900), new THREE.MeshStandardMaterial({ color: 0xd9dde2, metalness: 0.7, roughness: 0.35 }));
    rail.rotation.x = Math.PI / 2; rail.position.y = 1.15; scene.add(rail);
    const rail2 = rail.clone(); rail2.position.y = 0.6; scene.add(rail2);
    const posts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.1, 0.1, 1.5, 6), new THREE.MeshStandardMaterial({ color: 0x8a8f96, metalness: 0.6, roughness: 0.5 }), 360);
    for (let i = 0; i < 360; i++) { const a = (i / 360) * Math.PI * 2; ps.set(Math.cos(a) * FENCE_R, 0.75, Math.sin(a) * FENCE_R); mtx.compose(ps, quat.identity(), sc.set(1, 1, 1)); posts.setMatrixAt(i, mtx); }
    posts.frustumCulled = false; scene.add(posts);

    // --- облака ---
    const cloudTex = (() => {
      const c = cvs(256, 256), g = c.getContext('2d');
      for (let i = 0; i < 26; i++) { const x = 128 + (rnd() - 0.5) * 130, y = 128 + (rnd() - 0.5) * 60, r = 28 + rnd() * 44, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 256, 256); }
      return tex(c);
    })();
    for (let i = 0; i < 90; i++) {
      const a = rnd() * 6.28, d = 800 + rnd() * 9500, s = 500 + rnd() * 1100;
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudTex, color: rnd() > 0.5 ? 0xffd9c2 : 0xe9d6dd, transparent: true, opacity: 0.45 + rnd() * 0.3, depthWrite: false, fog: false }));
      sp.scale.set(s * 1.8, s * 0.7, 1); sp.position.set(Math.cos(a) * d, 900 + rnd() * 900, Math.sin(a) * d); scene.add(sp);
    }
  }

  window.GPUWorld = { build, heightAt, groundTop, isPaved, RW, CITY, FENCE_R, FLAT_R, spawn: { x: RW.x0 + 120, z: RW.z, heading: 0 } };
})();
