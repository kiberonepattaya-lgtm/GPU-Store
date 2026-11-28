/* Анимации и звуки интерфейса GPU Store.
   Звуки создаются прямо в браузере (Web Audio API): никаких аудиофайлов и скачиваний.
   Включаются/выключаются кнопкой 🔊/🔇 в шапке; выбор запоминается. Звук играет только после действий
   пользователя (так требуют браузеры). При системной настройке «уменьшить анимацию» эффекты отключаются. */
(() => {
  const KEY = 'gpu-store-sound';
  const reduce = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  let on = true;
  try { on = localStorage.getItem(KEY) !== 'off'; } catch { /* хранилище недоступно */ }

  /* ---------- Звуки ---------- */

  let ctx = null;
  function audio() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try { ctx = new AC(); } catch { return null; }
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }

  function tone(freq, dur = 0.08, o = {}) {
    if (!on) return;
    const c = audio();
    if (!c) return;
    const { type = 'sine', vol = 0.06, slide = 0, delay = 0 } = o;
    const t0 = c.currentTime + delay;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq * slide), t0 + dur);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  }

  const S = {
    click: () => tone(520, 0.06, { type: 'triangle', vol: 0.05, slide: 0.8 }),
    add: () => { tone(660, 0.09, { vol: 0.07 }); tone(990, 0.15, { vol: 0.07, delay: 0.08 }); },
    remove: () => tone(300, 0.13, { type: 'triangle', vol: 0.06, slide: 0.6 }),
    open: () => tone(400, 0.15, { vol: 0.05, slide: 1.7 }),
    close: () => tone(540, 0.13, { vol: 0.05, slide: 0.6 }),
    theme: () => { tone(440, 0.07, { vol: 0.05 }); tone(660, 0.1, { vol: 0.05, delay: 0.06 }); },
    pop: () => tone(780, 0.08, { vol: 0.05, slide: 1.3 }),
    send: () => tone(600, 0.06, { type: 'triangle', vol: 0.05, slide: 1.4 }),
  };

  /* ---------- Эффекты ---------- */

  const RIPPLE = '.btn, .chip, .tab, .theme-btn, .sound-btn, .nav__ai, .chat-fab';

  function ripple(el, e) {
    if (reduce || !el.matches(RIPPLE)) return;
    const r = el.getBoundingClientRect();
    const size = Math.max(r.width, r.height) * 2;
    const dot = document.createElement('span');
    dot.className = 'fx-ripple';
    dot.style.width = dot.style.height = size + 'px';
    dot.style.left = (e.clientX - r.left - size / 2) + 'px';
    dot.style.top = (e.clientY - r.top - size / 2) + 'px';
    el.appendChild(dot);
    setTimeout(() => dot.remove(), 650);
  }

  function flyToCart(e) {
    const cart = document.getElementById('cartOpen');
    if (reduce || !cart || !e.clientX) return;
    const r = cart.getBoundingClientRect();
    const dot = document.createElement('i');
    dot.className = 'fx-dot';
    dot.style.left = (e.clientX - 7) + 'px';
    dot.style.top = (e.clientY - 7) + 'px';
    document.body.appendChild(dot);
    const dx = r.left + r.width / 2 - e.clientX;
    const dy = r.top + r.height / 2 - e.clientY;
    const anim = dot.animate([
      { transform: 'translate(0, 0) scale(1)', opacity: 1 },
      { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 70}px) scale(1.25)`, opacity: 1, offset: 0.5 },
      { transform: `translate(${dx}px, ${dy}px) scale(.3)`, opacity: 0.5 },
    ], { duration: 650, easing: 'cubic-bezier(.4, 0, .2, 1)' });
    anim.onfinish = () => {
      dot.remove();
      cart.classList.remove('fx-shake');
      void cart.offsetWidth; // перезапуск анимации
      cart.classList.add('fx-shake');
    };
  }

  /* ---------- Реакция на действия ---------- */

  document.addEventListener('click', (e) => {
    const el = e.target.closest && e.target.closest('button, a.btn, .chip, [data-add]');
    if (!el) return;
    ripple(el, e);
    if (el.matches('[data-add], .mini .btn[data-add]')) {
      // на максимуме товар не добавляется (script.js показывает только toast) — звук и полёт не нужны
      if (!(cart[Number(el.dataset.add)] >= MAX_QTY)) { S.add(); flyToCart(e); }
    } else if (el.matches('[data-remove], [data-dec]')) S.remove();
    else if (el.id === 'themeBtn') S.theme();
    else if (el.matches('#cartOpen, #chatFab, [data-details], .card__img, #accountBtn')) S.open();
    else if (el.matches('#modalClose, #chatClose, .cart__head button')) S.close();
    else S.click();
  });

  document.addEventListener('submit', (e) => { if (e.target && e.target.id === 'chatForm') S.send(); });

  document.addEventListener('DOMContentLoaded', () => {
    // Кнопка звука рядом с переключателем темы
    const anchor = document.getElementById('themeBtn') || document.getElementById('accountBtn');
    if (anchor) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.id = 'soundBtn';
      btn.className = 'sound-btn';
      const paint = () => {
        btn.textContent = on ? '🔊' : '🔇';
        btn.title = on ? 'Выключить звуки' : 'Включить звуки';
        btn.setAttribute('aria-label', btn.title);
        btn.setAttribute('aria-pressed', String(on));
      };
      paint();
      btn.addEventListener('click', () => {
        on = !on;
        try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* не критично */ }
        paint();
      });
      anchor.parentNode.insertBefore(btn, anchor);
    }

    // Ответ консультанта — тихий «поп»
    const log = document.getElementById('chatLog');
    if (log && window.MutationObserver) {
      let streamed = false; // «живой» пузырь уже прозвучал — финальный пузырь на его месте молчит
      new MutationObserver((list) => {
        for (const m of list) {
          for (const r of m.removedNodes) if (r.nodeType === 1 && r.dataset.live) streamed = true;
          for (const n of m.addedNodes) {
            if (n.nodeType === 1 && n.classList.contains('msg--bot') && !n.classList.contains('msg--typing') && !n.dataset.fx) {
              n.dataset.fx = '1';
              if (streamed) streamed = false; else S.pop();
              return;
            }
          }
        }
      }).observe(log, { childList: true });
    }

    // Плавное появление карточек при первой загрузке
    if (!reduce) {
      document.querySelectorAll('#products .card').forEach((card, i) => {
        card.style.animationDelay = Math.min(i, 12) * 45 + 'ms';
        card.classList.add('fx-enter');
        setTimeout(() => card.classList.remove('fx-enter'), 1100 + Math.min(i, 12) * 45);
      });
    }
  });
})();
