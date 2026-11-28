/* Взрыв сайта и палитра «Корсар-67 / Царь-бомба».
   При первом заходе во вкладке сайт «взрывается»: белая вспышка, ударная волна, огненный шар, искры, пыль и гриб,
   блоки страницы разлетаются и собираются обратно. Кнопка 💥 в шапке повторяет взрыв (со звуком),
   кнопка 🎨 включает и выключает цвета пыли от взрыва. Палитра задана в boom.css. */
(() => {
  'use strict';
  const root = document.documentElement;
  const KEY = 'gpu-store-boom';          // '0' — цвета взрыва выключены (по умолчанию включены)
  const SEEN = 'gpu-store-boom-seen';    // взрыв уже был в этой вкладке
  const THEME_KEY = 'gpu-store-theme';
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const get = (s, k) => { try { return s.getItem(k); } catch { return null; } };
  const set = (s, k, v) => { try { s.setItem(k, v); } catch { /* хранилище недоступно */ } };
  const reduced = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

  /* ---------- Палитра ---------- */

  let on = get(localStorage, KEY) !== '0';
  let guard = null;

  function savedTheme() {
    const v = get(localStorage, THEME_KEY);
    if (v === 'dark' || v === 'light') return v;
    return window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  function setPalette(value) {
    on = value;
    set(localStorage, KEY, on ? '1' : '0');
    const meta = document.querySelector('meta[name="theme-color"]');
    if (on) {
      root.setAttribute('data-boom', '1');
      root.dataset.theme = 'dark';          // палитра строится поверх тёмной темы
      if (meta) meta.setAttribute('content', '#17120e');
      // если кто-то переключит светлую тему — возвращаем тёмную, пока палитра включена
      if (!guard && window.MutationObserver) {
        guard = new MutationObserver(() => { if (on && root.dataset.theme !== 'dark') root.dataset.theme = 'dark'; });
        guard.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
      }
    } else {
      root.removeAttribute('data-boom');
      root.dataset.theme = savedTheme();
      if (meta) meta.setAttribute('content', root.dataset.theme === 'dark' ? '#0b0e14' : '#ffffff');
    }
    const btn = document.getElementById('boomPalette');
    if (btn) { btn.setAttribute('aria-pressed', String(on)); btn.title = on ? 'Вернуть обычные цвета' : 'Включить цвета взрыва'; btn.setAttribute('aria-label', btn.title); }
  }
  setPalette(on);   // сразу, до отрисовки страницы

  /* ---------- Звук взрыва ---------- */

  function boomSound() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      const a = new AC(), t = a.currentTime;
      const master = a.createGain(); master.gain.value = 0.55; master.connect(a.destination);
      const len = Math.floor(a.sampleRate * 2.6), buf = a.createBuffer(1, len, a.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.2);
      const n = a.createBufferSource(), lp = a.createBiquadFilter(), g = a.createGain();
      n.buffer = buf; lp.type = 'lowpass';
      lp.frequency.setValueAtTime(3500, t); lp.frequency.exponentialRampToValueAtTime(70, t + 2.2);
      g.gain.setValueAtTime(0.9, t); g.gain.exponentialRampToValueAtTime(0.001, t + 2.6);
      n.connect(lp); lp.connect(g); g.connect(master); n.start(t);
      const o = a.createOscillator(), og = a.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(95, t); o.frequency.exponentialRampToValueAtTime(26, t + 1.3);
      og.gain.setValueAtTime(1, t); og.gain.exponentialRampToValueAtTime(0.001, t + 1.8);
      o.connect(og); og.connect(master); o.start(t); o.stop(t + 1.9);
      setTimeout(() => { try { a.close(); } catch { /* уже закрыт */ } }, 3400);
    } catch { /* звук не критичен */ }
  }

  /* ---------- Блоки страницы разлетаются ---------- */

  const TARGETS = '.header, .hero__text, .hero__art, .trust__inner > div, .card, .feature, .steps li, .faq details, .section h2, .section__head, .toolbar, .footer__inner > *';
  let blown = [];
  function scatter(cx, cy) {
    const H = window.innerHeight;
    for (const el of document.querySelectorAll(TARGETS)) {
      const r = el.getBoundingClientRect();
      if (r.bottom < -H * 0.5 || r.top > H * 1.5) continue;     // далеко за экраном — не трогаем
      const ex = r.left + r.width / 2 - cx, ey = r.top + r.height / 2 - cy, d = Math.hypot(ex, ey) || 1;
      const m = 150 + 520 * Math.exp(-d / 700);
      el.style.setProperty('--bx', (ex / d * m + rnd(-40, 40)).toFixed(0) + 'px');
      el.style.setProperty('--by', (ey / d * m + rnd(-40, 40)).toFixed(0) + 'px');
      el.style.setProperty('--br', rnd(-32, 32).toFixed(1) + 'deg');
      el.style.setProperty('--bd', Math.min(0.35, d / 4000).toFixed(2) + 's');
      el.classList.remove('boom-blown'); void el.offsetWidth; el.classList.add('boom-blown');
      blown.push(el);
    }
  }
  function settle() {
    for (const el of blown) { el.classList.remove('boom-blown'); for (const p of ['--bx', '--by', '--br', '--bd']) el.style.removeProperty(p); }
    blown = [];
    document.querySelectorAll('.boom-shake').forEach((e) => e.classList.remove('boom-shake'));
  }

  /* ---------- Анимация взрыва на canvas ---------- */

  let busy = false;
  function explode(withSound) {
    if (busy || !document.body) return;
    busy = true;
    const soft = reduced();                        // при «уменьшении движения» — только вспышка и облако, без тряски и разлёта
    const W = window.innerWidth, H = window.innerHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
    const cv = document.createElement('canvas');
    cv.className = 'boom-canvas'; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.setAttribute('aria-hidden', 'true');
    const flash = document.createElement('div'); flash.className = 'boom-flash'; flash.setAttribute('aria-hidden', 'true');
    document.body.append(cv, flash);
    const c = cv.getContext('2d');
    const cx = W / 2, cy = H * 0.58, base = Math.min(W, H);

    if (!soft) {
      document.querySelectorAll('main, .footer').forEach((e) => { e.classList.remove('boom-shake'); void e.offsetWidth; e.classList.add('boom-shake'); });
      scatter(cx, cy);
    }
    if (withSound) boomSound();

    const sparks = Array.from({ length: 150 }, () => {
      const a = rnd(0, Math.PI * 2), v = rnd(250, 1500) * (Math.random() < 0.3 ? 1.4 : 1);
      return { x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120, life: rnd(0.6, 1.8), w: rnd(1.2, 3.2) };
    });
    const puffs = Array.from({ length: 80 }, () => {
      const a = rnd(0, Math.PI * 2), d = rnd(0, base * 0.18);
      return { x: cx + Math.cos(a) * d, y: cy + Math.sin(a) * d * 0.6, vx: Math.cos(a) * rnd(40, 260), vy: Math.sin(a) * rnd(20, 120) - rnd(40, 160),
        r: rnd(30, 80), grow: rnd(60, 160), born: rnd(0, 0.5), life: rnd(2, 3.2), tone: rnd(0, 1) };
    });
    const stem = Array.from({ length: 26 }, (_, i) => ({ k: i / 25, ox: rnd(-1, 1), r: rnd(28, 46) }));
    const cap = Array.from({ length: 34 }, () => ({ a: rnd(0, Math.PI * 2), d: Math.sqrt(Math.random()), r: rnd(34, 70) }));
    const T = 3.6;
    const t0 = performance.now();
    let prev = t0;

    // клуб дыма: радиальный градиент от цвета к прозрачности
    const puff = (x, y, r, rgb, a) => {
      if (a <= 0.003 || r <= 1) return;
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${a})`);
      g.addColorStop(1, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0)`);
      c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
    };
    const mix = (a, b, t) => [lerp(a[0], b[0], t) | 0, lerp(a[1], b[1], t) | 0, lerp(a[2], b[2], t) | 0];
    const ASH = [138, 118, 96], DUST = [176, 150, 118], SOOT = [70, 56, 44], FIRE = [255, 130, 40];

    function finish() {
      cv.remove(); flash.remove();
      setTimeout(() => { settle(); busy = false; }, 400);
    }
    function frame(now) {
      try {
        const t = (now - t0) / 1000, dt = Math.min(0.05, (now - prev) / 1000); prev = now;
        c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);

        // дым и пыль
        for (const p of puffs) {
          const a = t - p.born; if (a < 0 || a > p.life) continue;
          p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= Math.exp(-1.2 * dt); p.vy = p.vy * Math.exp(-1.2 * dt) - 30 * dt;
          const heat = clamp(1 - a / 0.9, 0, 1);
          const col = mix(mix(SOOT, DUST, p.tone), FIRE, heat * 0.7);
          puff(p.x, p.y, p.r + p.grow * a, col, Math.min(1, a / 0.15) * (1 - a / p.life) * 0.6);
        }

        // гриб: ножка и шапка из клубов; сначала раскалённый, потом остывает до пыли
        const m = clamp((t - 0.25) / 2.6, 0, 1), e = 1 - Math.pow(1 - m, 2);
        if (t > 0.25) {
          const fadeIn = clamp((t - 0.25) / 0.4, 0, 1), fadeOut = 1 - clamp((t - 2.2) / 1.4, 0, 1);
          const heat = clamp(1 - (t - 0.25) / 1.7, 0, 1);
          const y0 = cy + base * 0.2, capY = lerp(cy + base * 0.15, H * 0.3, e);
          for (const s of stem) {
            const y = lerp(y0, capY, s.k), w = base * 0.05 * (1.25 - s.k * 0.55);
            puff(cx + s.ox * w, y, s.r * (0.8 + e * 0.5), mix(mix(SOOT, ASH, 0.5), FIRE, heat * 0.75), 0.5 * fadeIn * fadeOut);
          }
          for (const q of cap) {
            const x = cx + Math.cos(q.a) * q.d * base * 0.27 * (0.6 + e * 0.6), y = capY + Math.sin(q.a) * q.d * base * 0.12;
            puff(x, y, q.r * (0.7 + e * 0.8), mix(mix(DUST, ASH, q.d), FIRE, heat * 0.8), 0.55 * fadeIn * fadeOut);
          }
        }

        // огненный шар
        if (t < 1.5) {
          const R = base * 0.42 * (1 - Math.exp(-t * 4.5)), al = 1 - clamp((t - 0.5) / 1.0, 0, 1);
          if (al > 0 && R > 1) {
            const g = c.createRadialGradient(cx, cy, 0, cx, cy, R);
            g.addColorStop(0, `rgba(255,250,225,${al})`); g.addColorStop(0.35, `rgba(255,205,80,${al * 0.95})`);
            g.addColorStop(0.7, `rgba(255,100,20,${al * 0.8})`); g.addColorStop(1, 'rgba(160,30,0,0)');
            c.fillStyle = g; c.beginPath(); c.arc(cx, cy, R, 0, 7); c.fill();
          }
        }

        // ударные волны
        for (const [speed, delay] of [[1700, 0], [1100, 0.12]]) {
          const r = (t - delay) * speed; if (r <= 0) continue;
          const al = Math.max(0, 1 - r / (base * 1.6)); if (al <= 0) continue;
          c.strokeStyle = `rgba(255,232,196,${al * 0.8})`; c.lineWidth = 12 * al + 2;
          c.beginPath(); c.arc(cx, cy, r, 0, 7); c.stroke();
        }

        // искры
        c.lineCap = 'round';
        for (const s of sparks) {
          const age = t; if (age > s.life) continue;
          s.vx *= Math.exp(-0.9 * dt); s.vy = s.vy * Math.exp(-0.9 * dt) + 500 * dt; s.x += s.vx * dt; s.y += s.vy * dt;
          const k = 1 - age / s.life;
          c.strokeStyle = `rgba(255,${(215 - age * 90) | 0},${(90 - age * 40) | 0},${k})`; c.lineWidth = s.w * k + 0.5;
          c.beginPath(); c.moveTo(s.x - s.vx * 0.03, s.y - s.vy * 0.03); c.lineTo(s.x, s.y); c.stroke();
        }
      } catch { return finish(); }
      if ((now - t0) / 1000 < T) requestAnimationFrame(frame); else finish();
    }
    requestAnimationFrame(frame);
  }

  /* ---------- Кнопки в шапке и автозапуск ---------- */

  document.addEventListener('DOMContentLoaded', () => {
    const anchor = document.getElementById('accountBtn');
    if (anchor && anchor.parentNode) {
      const mk = (id, text, title, onclick) => {
        const b = document.createElement('button');
        b.type = 'button'; b.id = id; b.className = 'theme-btn boom-btn'; b.textContent = text; b.title = title; b.setAttribute('aria-label', title);
        b.addEventListener('click', onclick); anchor.parentNode.insertBefore(b, anchor); return b;
      };
      mk('boomPalette', '🎨', '', () => setPalette(!on));
      mk('boomBtn', '💥', 'Взорвать сайт', () => explode(true));
      setPalette(on);   // обновить подписи кнопки
    }
  });
  // Авто-взрыв один раз за вкладку (не при уменьшенном движении и не при выключенной палитре)
  window.addEventListener('load', () => {
    if (!on || reduced() || get(sessionStorage, SEEN)) return;
    set(sessionStorage, SEEN, '1');
    setTimeout(() => explode(false), 350);
  });
  window.GPUBoom = { explode, setPalette };
})();
