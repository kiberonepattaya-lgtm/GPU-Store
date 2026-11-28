/* Атомный рубеж — визуальные эффекты: небо с градиентом, солнце, луна, звёзды, облака,
   частицы (огненный шар, ударная волна, обломки, огонь, дым, ядерный гриб). */
(function () {
  'use strict';
  const AR = window.AR, THREE = window.THREE;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

  function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function rng(seed) {
    return function () {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---------- небо ---------- */
  const Sky = (AR.Sky = {
    init(scene) {
      this.scene = scene;
      this.uni = {
        top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() },
        sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color() },
      };
      const mat = new THREE.ShaderMaterial({
        uniforms: this.uni, side: THREE.BackSide, depthWrite: false, fog: false,
        vertexShader: 'varying vec3 vDir;\nvoid main() {\n  vDir = normalize(position);\n  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);\n}',
        fragmentShader: 'uniform vec3 top;\nuniform vec3 horizon;\nuniform vec3 sunDir;\nuniform vec3 sunCol;\nvarying vec3 vDir;\n' +
          'void main() {\n  vec3 d = normalize(vDir);\n  float h = max(d.y, 0.0);\n  vec3 c = mix(horizon, top, pow(h, 0.55));\n' +
          '  if (d.y < 0.0) c = horizon * (1.0 + d.y * 0.6);\n  float s = max(dot(d, normalize(sunDir)), 0.0);\n' +
          '  c += sunCol * (pow(s, 90.0) * 0.8 + pow(s, 7.0) * 0.22);\n  gl_FragColor = vec4(c, 1.0);\n  #include <colorspace_fragment>\n}',
      });
      this.dome = new THREE.Mesh(new THREE.SphereGeometry(450, 24, 14), mat);
      this.dome.renderOrder = -10; this.dome.frustumCulled = false;
      scene.add(this.dome);
      // солнце и луна
      const sunC = canvas(32, 32), sx = sunC.getContext('2d');
      sx.fillStyle = '#fff6c8'; sx.fillRect(4, 4, 24, 24); sx.fillStyle = '#ffffff'; sx.fillRect(8, 8, 16, 16);
      const moonC = canvas(32, 32), mx = moonC.getContext('2d'), R = rng(7);
      mx.fillStyle = '#dfe6f2'; mx.fillRect(6, 6, 20, 20);
      mx.fillStyle = '#b7c0d0';
      for (let i = 0; i < 6; i++) mx.fillRect(8 + ((R() * 14) | 0), 8 + ((R() * 14) | 0), 3, 3);
      const tex = (c) => { const t = new THREE.CanvasTexture(c); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace; return t; };
      const bodyMat = (c) => new THREE.MeshBasicMaterial({ map: tex(c), transparent: true, fog: false, depthWrite: false });
      this.sun = new THREE.Mesh(new THREE.PlaneGeometry(46, 46), bodyMat(sunC));
      this.moon = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), bodyMat(moonC));
      this.sun.renderOrder = this.moon.renderOrder = -8;
      scene.add(this.sun, this.moon);
      // звёзды
      const n = 900, pos = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, r = Math.sqrt(1 - u * u);
        pos[i * 3] = Math.cos(a) * r * 420; pos[i * 3 + 1] = Math.abs(u) * 420 - 20; pos[i * 3 + 2] = Math.sin(a) * r * 420;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      this.starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 1.7, sizeAttenuation: false, fog: false, transparent: true, depthWrite: false });
      this.stars = new THREE.Points(g, this.starMat);
      this.stars.renderOrder = -9; this.stars.frustumCulled = false;
      scene.add(this.stars);
      // облака: квадратные, как и весь мир
      const cc = canvas(64, 64), cx = cc.getContext('2d'), img = cx.createImageData(64, 64), cr = rng(99);
      const grid = (cells) => { const a = []; for (let i = 0; i < cells * cells; i++) a.push(cr()); return a; };
      const g1 = grid(8), g2 = grid(16);
      const samp = (gr, cells, x, y) => {
        const fx = (x / 64) * cells, fy = (y / 64) * cells, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
        const x1 = (x0 + 1) % cells, y1 = (y0 + 1) % cells;
        return lerp(lerp(gr[y0 * cells + x0], gr[y0 * cells + x1], tx), lerp(gr[y1 * cells + x0], gr[y1 * cells + x1], tx), ty);
      };
      for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
        const v = samp(g1, 8, x, y) * 0.65 + samp(g2, 16, x, y) * 0.35, o = (y * 64 + x) * 4;
        img.data[o] = img.data[o + 1] = img.data[o + 2] = 255;
        img.data[o + 3] = v > 0.58 ? 215 : 0;
      }
      cx.putImageData(img, 0, 0);
      const ct = tex(cc);
      ct.wrapS = ct.wrapT = THREE.RepeatWrapping;
      ct.repeat.set(4, 4);
      this.cloudTex = ct;
      this.clouds = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600), new THREE.MeshBasicMaterial({ map: ct, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, opacity: 0.85 }));
      this.clouds.rotation.x = -Math.PI / 2;
      this.clouds.renderOrder = -5;
      scene.add(this.clouds);
      this.sunDir = new THREE.Vector3();
      this.light = 1;
    },
    /** Обновить небо. Возвращает силу дневного света 0..1. */
    update(o) {
      const a = o.dayT * Math.PI * 2, elev = -Math.cos(a);
      const dl = clamp(elev * 2.2 + 0.4, 0.12, 1);
      this.light = dl;
      const sunset = clamp(1 - Math.abs(elev) / 0.32, 0, 1);
      let top = mix3([0.01, 0.015, 0.045], [0.25, 0.48, 0.92], clamp((dl - 0.12) / 0.88, 0, 1));
      let hor = mix3([0.03, 0.04, 0.09], [0.68, 0.82, 1.0], clamp((dl - 0.12) / 0.88, 0, 1));
      hor = mix3(hor, [1.0, 0.52, 0.28], sunset * 0.75);
      top = mix3(top, [0.32, 0.32, 0.6], sunset * 0.35);
      const k = clamp(o.rate / 10, 0, 0.6);
      if (k > 0) { hor = mix3(hor, [0.25 * dl + 0.05, 0.75 * dl + 0.15, 0.2 * dl + 0.05], k); top = mix3(top, [0.1, 0.4 * dl + 0.1, 0.1], k * 0.7); }
      if (o.flash > 0) { hor = mix3(hor, [1, 0.95, 0.8], o.flash); top = mix3(top, [1, 0.9, 0.7], o.flash * 0.8); }
      this.uni.top.value.setRGB(top[0], top[1], top[2], THREE.SRGBColorSpace);
      this.uni.horizon.value.setRGB(hor[0], hor[1], hor[2], THREE.SRGBColorSpace);
      const sc = mix3([1, 0.95, 0.8], [1, 0.55, 0.25], sunset);
      this.uni.sunCol.value.setRGB(sc[0] * clamp(elev * 3 + 0.6, 0, 1), sc[1] * clamp(elev * 3 + 0.6, 0, 1), sc[2] * clamp(elev * 3 + 0.6, 0, 1), THREE.SRGBColorSpace);
      this.sunDir.set(-Math.sin(a), -Math.cos(a), 0.25).normalize();
      this.uni.sunDir.value.copy(this.sunDir);
      const cam = o.camera.position;
      this.dome.position.copy(cam);
      this.sun.position.copy(cam).addScaledVector(this.sunDir, 400); this.sun.lookAt(cam);
      this.moon.position.copy(cam).addScaledVector(this.sunDir, -400); this.moon.lookAt(cam);
      this.stars.position.copy(cam);
      this.stars.rotation.y = o.dayT * Math.PI * 2;
      this.starMat.opacity = clamp(1 - dl * 1.5, 0, 1);
      // облака
      this.clouds.visible = o.clouds;
      if (o.clouds) {
        this.clouds.position.set(cam.x, 100, cam.z);
        const period = 1600 / 4;
        this.cloudTex.offset.set((cam.x + o.time * 1.5) / period, -cam.z / period);
        const cl = clamp(dl * 1.1, 0.12, 1);
        this.clouds.material.color.setRGB(lerp(cl, hor[0], 0.25), lerp(cl, hor[1], 0.25), lerp(cl, hor[2], 0.25), THREE.SRGBColorSpace);
      }
      // цвет «небесного» освещения блоков
      let sl = mix3([0.11, 0.13, 0.22], [1, 1, 1], clamp((dl - 0.12) / 0.88, 0, 1));
      sl = mix3(sl, [1, 0.78, 0.6], sunset * 0.45);
      if (k > 0) sl = mix3(sl, [0.6, 1, 0.55], k * 0.5);
      if (o.flash > 0) sl = mix3(sl, [1.6, 1.5, 1.3], o.flash);
      AR.LU.uSky.value.setRGB(sl[0], sl[1], sl[2], THREE.SRGBColorSpace);
      AR.LU.uTime.value = o.time;
      // туман = цвет горизонта
      let fogC = hor, near = o.far * 0.5 * (1 - k * 0.7), far = o.far;
      if (o.underwater) { fogC = [0.06 * dl + 0.02, 0.2 * dl + 0.04, 0.45 * dl + 0.08]; near = 0.5; far = 18; }
      o.scene.fog.color.setRGB(fogC[0], fogC[1], fogC[2], THREE.SRGBColorSpace);
      o.scene.fog.near = near; o.scene.fog.far = far;
      o.scene.background.copy(o.scene.fog.color);
      return dl;
    },
  });

  /* ---------- частицы и взрывы ---------- */
  const FX = (AR.FX = {
    scene: null, list: [], sprite: null, sphere: null, ring: null, quality: 1,
    init(scene) {
      this.scene = scene;
      const c = canvas(32, 32), x = c.getContext('2d'), g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
      g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.5, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g; x.fillRect(0, 0, 32, 32);
      this.sprite = new THREE.CanvasTexture(c);
      this.sphere = new THREE.SphereGeometry(1, 20, 14);
      this.ring = new THREE.RingGeometry(0.9, 1, 64);
      this.ring.rotateX(-Math.PI / 2);
    },
    update(dt) { this.list = this.list.filter((e) => e(dt)); },
    clear() { this.list.forEach((e) => e(1e9)); this.list = []; },
    n(base) { return Math.max(8, Math.round(base * this.quality)); },
    points(n, opts) {
      const geo = new THREE.BufferGeometry(), pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const mat = new THREE.PointsMaterial(Object.assign({ size: 1, vertexColors: true, transparent: true, depthWrite: false }, opts));
      const p = new THREE.Points(geo, mat);
      p.frustumCulled = false;
      this.scene.add(p);
      const kill = () => { this.scene.remove(p); geo.dispose(); mat.dispose(); };
      return { geo, pos, col, mat, p, kill };
    },
    fireball(x, y, z, R, life) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xfff2c0, transparent: true, fog: false, depthWrite: false });
      const m = new THREE.Mesh(this.sphere, mat);
      m.position.set(x, y, z); this.scene.add(m);
      let t = 0;
      this.list.push((dt) => {
        t += dt;
        const k = t / life;
        m.scale.setScalar(R * Math.min(1, Math.sqrt(t / (life * 0.25))) + 0.01);
        m.position.y = y + R * 0.3 * Math.max(0, k - 0.2);
        mat.color.setRGB(1, clamp(0.95 - 0.7 * k, 0, 1), clamp(0.75 - 0.9 * k, 0, 1));
        mat.opacity = clamp(1 - k * k, 0, 1);
        if (k >= 1) { this.scene.remove(m); mat.dispose(); return false; }
        return true;
      });
    },
    shock(x, y, z, maxR, speed) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, fog: false, depthWrite: false, side: THREE.DoubleSide });
      const m = new THREE.Mesh(this.ring, mat);
      const m2 = new THREE.Mesh(this.sphere, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.25, fog: false, depthWrite: false, side: THREE.BackSide }));
      m.position.set(x, y, z); m2.position.set(x, y, z);
      this.scene.add(m, m2);
      let r = 1;
      this.list.push((dt) => {
        r += speed * dt;
        m.scale.setScalar(r); m2.scale.setScalar(r * 0.8);
        mat.opacity = 0.8 * (1 - r / maxR);
        m2.material.opacity = 0.25 * (1 - r / maxR);
        if (r >= maxR) { this.scene.remove(m, m2); mat.dispose(); m2.material.dispose(); return false; }
        return true;
      });
    },
    smoke(x, y, z, n, spread, life, grey) {
      n = this.n(n);
      const P = this.points(n, { size: 2.4, map: this.sprite }), vel = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        P.pos[i * 3] = x; P.pos[i * 3 + 1] = y; P.pos[i * 3 + 2] = z;
        const a = Math.random() * Math.PI * 2, e = Math.random() * 1.2 - 0.2, s = spread * (0.4 + Math.random());
        vel[i * 3] = Math.cos(a) * Math.cos(e) * s; vel[i * 3 + 1] = Math.sin(e) * s + 1; vel[i * 3 + 2] = Math.sin(a) * Math.cos(e) * s;
        const g = (grey || 0.3) + Math.random() * 0.3; P.col[i * 3] = g; P.col[i * 3 + 1] = g; P.col[i * 3 + 2] = g;
      }
      let t = 0;
      this.list.push((dt) => {
        t += dt;
        const drag = Math.exp(-dt * 2);
        for (let i = 0; i < n * 3; i++) { P.pos[i] += vel[i] * dt; vel[i] *= drag; }
        P.geo.attributes.position.needsUpdate = true;
        P.mat.opacity = clamp(1 - t / life, 0, 1);
        P.mat.size = 2.4 + t * 1.5;
        if (t >= life) { P.kill(); return false; }
        return true;
      });
    },
    /** Обломки: квадратные частицы цвета разрушенных блоков, с гравитацией. items: [x,y,z,r,g,b] */
    debris(cx, cy, cz, items, power) {
      const n = items.length;
      if (!n) return;
      const P = this.points(n, { size: 0.35 }), vel = new Float32Array(n * 3);
      items.forEach((it, i) => {
        P.pos[i * 3] = it[0]; P.pos[i * 3 + 1] = it[1]; P.pos[i * 3 + 2] = it[2];
        P.col[i * 3] = it[3]; P.col[i * 3 + 1] = it[4]; P.col[i * 3 + 2] = it[5];
        const dx = it[0] - cx, dy = it[1] - cy, dz = it[2] - cz, d = Math.hypot(dx, dy, dz) || 1, s = power * (0.5 + Math.random());
        vel[i * 3] = (dx / d) * s; vel[i * 3 + 1] = (dy / d) * s * 0.6 + power * 0.7 * Math.random(); vel[i * 3 + 2] = (dz / d) * s;
      });
      P.geo.attributes.color.needsUpdate = true;
      let t = 0;
      const life = 4;
      this.list.push((dt) => {
        t += dt;
        for (let i = 0; i < n; i++) {
          vel[i * 3 + 1] -= 22 * dt;
          P.pos[i * 3] += vel[i * 3] * dt; P.pos[i * 3 + 1] += vel[i * 3 + 1] * dt; P.pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        }
        P.geo.attributes.position.needsUpdate = true;
        P.mat.opacity = clamp((life - t) / 1.5, 0, 1);
        if (t >= life) { P.kill(); return false; }
        return true;
      });
    },
    /** Пожар: языки пламени и дым по площади радиуса R. */
    fire(x, y, z, R, life, groundY) {
      const n = this.n(260), P = this.points(n, { size: 1.6, map: this.sprite, blending: THREE.AdditiveBlending, fog: false });
      const base = new Float32Array(n * 3), age = new Float32Array(n), span = new Float32Array(n);
      const reset = (i) => {
        const a = Math.random() * Math.PI * 2, r = R * Math.sqrt(Math.random());
        base[i * 3] = x + Math.cos(a) * r; base[i * 3 + 2] = z + Math.sin(a) * r;
        base[i * 3 + 1] = groundY ? groundY(base[i * 3], base[i * 3 + 2]) : y;
        age[i] = 0; span[i] = 0.6 + Math.random() * 1.2;
      };
      for (let i = 0; i < n; i++) { reset(i); age[i] = Math.random() * span[i]; }
      let t = 0;
      this.list.push((dt) => {
        t += dt;
        const ending = t > life - 3;
        for (let i = 0; i < n; i++) {
          age[i] += dt;
          if (age[i] > span[i]) { if (ending) { age[i] = span[i]; } else reset(i); }
          const k = age[i] / span[i];
          P.pos[i * 3] = base[i * 3] + Math.sin(age[i] * 7 + i) * 0.2;
          P.pos[i * 3 + 1] = base[i * 3 + 1] + k * 2.5;
          P.pos[i * 3 + 2] = base[i * 3 + 2] + Math.cos(age[i] * 6 + i) * 0.2;
          const h = 1 - k;
          P.col[i * 3] = h; P.col[i * 3 + 1] = h * h * 0.55; P.col[i * 3 + 2] = h * h * h * 0.15;
        }
        P.geo.attributes.position.needsUpdate = true;
        P.geo.attributes.color.needsUpdate = true;
        P.mat.opacity = ending ? clamp((life - t) / 3, 0, 1) : 1;
        if (t >= life) { P.kill(); return false; }
        return true;
      });
    },
    /** Брызги (удар по мутанту и т. п.). */
    splash(x, y, z, color, n) {
      n = this.n(n || 14);
      const P = this.points(n, { size: 0.18 }), vel = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        P.pos[i * 3] = x; P.pos[i * 3 + 1] = y; P.pos[i * 3 + 2] = z;
        vel[i * 3] = (Math.random() - 0.5) * 5; vel[i * 3 + 1] = Math.random() * 5; vel[i * 3 + 2] = (Math.random() - 0.5) * 5;
        P.col[i * 3] = color[0]; P.col[i * 3 + 1] = color[1]; P.col[i * 3 + 2] = color[2];
      }
      P.geo.attributes.color.needsUpdate = true;
      let t = 0;
      this.list.push((dt) => {
        t += dt;
        for (let i = 0; i < n; i++) { vel[i * 3 + 1] -= 20 * dt; P.pos[i * 3] += vel[i * 3] * dt; P.pos[i * 3 + 1] += vel[i * 3 + 1] * dt; P.pos[i * 3 + 2] += vel[i * 3 + 2] * dt; }
        P.geo.attributes.position.needsUpdate = true;
        P.mat.opacity = clamp(1 - t / 0.7, 0, 1);
        if (t >= 0.7) { P.kill(); return false; }
        return true;
      });
    },
    /** Ядерный гриб: ножка, тороидальная шапка с вращением, кольцо пыли у земли. */
    mushroom(x, y, z, R) {
      const N = this.n(1600), P = this.points(N, { size: R * 0.5, map: this.sprite, fog: false });
      const kind = new Uint8Array(N), a = new Float32Array(N), b = new Float32Array(N), c = new Float32Array(N);
      for (let i = 0; i < N; i++) {
        const r = Math.random();
        kind[i] = r < 0.3 ? 0 : r < 0.85 ? 1 : 2;
        a[i] = Math.random() * Math.PI * 2; b[i] = Math.random(); c[i] = Math.random() * Math.PI * 2;
      }
      const life = 80, H = R * 3.2;
      let t = 0;
      this.list.push((dt) => {
        t += dt;
        const rise = Math.min(1, t / 14), capY = y + R * 0.6 + H * (1 - (1 - rise) * (1 - rise));
        const capR = R * (0.5 + 0.8 * rise), tube = R * (0.35 + 0.35 * rise);
        const pos = P.pos, col = P.col;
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
          const hot = clamp(1 - t / (kind[i] === 2 ? 3 : 10) - b[i] * 0.3, 0, 1), sm = 0.32 + 0.22 * b[i];
          col[i * 3] = sm + (1 - sm) * hot; col[i * 3 + 1] = sm + (0.5 - sm) * hot; col[i * 3 + 2] = sm * (1 - hot) + 0.1 * hot;
        }
        P.geo.attributes.position.needsUpdate = true;
        P.geo.attributes.color.needsUpdate = true;
        P.mat.opacity = t > life - 20 ? clamp((life - t) / 20, 0, 1) : 1;
        if (t >= life) { P.kill(); return false; }
        return true;
      });
    },
  });
})();
