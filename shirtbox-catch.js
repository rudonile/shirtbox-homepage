// SHIRTBOX CATCH – kleines Arcade-Spiel für die Wartezeit während die KI das Shirt gestaltet.
// Eigenständige Komponente: verändert den Designer nicht. Sie beobachtet nur die Statuszeile (#status)
// des Designers: wird sie "busy", läuft eine Generierung; verschwindet "busy", ist sie fertig (oder "error").
// Ablauf: Frage "Spiel spielen? Ja/Nein" -> Spiel -> Shirt fertig -> Frage "Spiel beenden?" -> fertiges Shirt
// gross zeigen -> zurück in den Designer, der das fertige Design bereits anzeigt.
// Highscores: Mail-Worker (Cloudflare, bestehende D1-Datenbank). Ohne Server: nur persönlicher Rekord im Browser.
(() => {
  'use strict';
  if (window.ShirtboxCatch) return;

  // ---------- Spielplan (identisch im Mail-Worker, Abschnitt HIGHSCORE) ----------
  const RULES = { round: 60, normal: 10, gold: 50 };
  function plan(seed, duration) {
    let a = seed >>> 0;
    const rnd = () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const out = [];
    let t = 0.8;
    while (t < duration) {
      const gold = rnd() < 0.12;
      const x = rnd();
      out.push({ t, x, gold });
      t += Math.max(0.28, 0.9 - t * 0.01) * (0.65 + rnd() * 0.7);
    }
    return out;
  }

  // ---------- Einstellungen ----------
  const onShirtbox = /(^|\.)shirtbox\.ch$/.test(location.hostname);
  const API = window.SHIRTBOX_HIGHSCORE_API || (onShirtbox ? 'https://shirtbox-email.r-n.workers.dev/highscore' : null);
  const ASK_DELAY = 1200; // so lange muss eine Generierung laufen, bevor wir fragen (Demo/Kragen gehen sofort)
  const LS = { player: 'sbc-player', name: 'sbc-name', best: 'sbc-best', mute: 'sbc-mute' };
  const store = {
    get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch {} },
  };
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (crypto.getRandomValues(new Uint8Array(1))[0] & 15);
    return (c === 'x' ? r : (r & 3) | 8).toString(16);
  }));
  let player = store.get(LS.player);
  if (!/^[a-f0-9-]{36}$/.test(player || '')) { player = uuid(); store.set(LS.player, player); }

  const $ = (sel, el = document) => el.querySelector(sel);
  const h = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtDate = (ms) => { try { return new Date(ms).toLocaleDateString('de-CH', { day: '2-digit', month: '2-digit', year: 'numeric' }); } catch { return ''; } };
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Zwei Spiele: 'catch' (Shirts auffangen) und 'rally' (Shirt mit dem Schläger hin und her spielen)
  let mode = 'catch';
  const GAMES = {
    catch: { title: 'CATCH', third: 'Zeit', help: 'Fang die fallenden ShirtBOX-Shirts! <span class="sbc-gold">Goldene</span> = Bonus. Steuerung: Maus, Finger oder ← →', aria: 'Spielfeld: Shirts mit dem Korb auffangen' },
    rally: { title: 'RALLY', third: 'Leben', help: 'Spiel das Shirt mit deinem Schläger zurück! Rückschlag = 10 Punkte, Computer verpasst = 50 Punkte. Steuerung: Maus, Finger oder ← →', aria: 'Spielfeld: Shirt mit dem Schläger zurückspielen' },
  };
  // speedMax muss zum Server passen (HS_RALLY.speedMax). Schneller Start, das Tempo zieht rasch an.
  const RALLY = { lives: 3, return: 10, win: 50, speed0: 0.82, speedMax: 1.9, speedUp: 1.08 };

  // ---------- Server ----------
  async function api(path, body) {
    if (!API) throw Error('offline');
    const r = await fetch(`${API}/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ player, game: mode, ...body }),
      signal: AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined,
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) { const e = Error(data.error || `HTTP ${r.status}`); e.status = r.status; throw e; }
    return data;
  }
  const board = { top: [], me: null, online: !!API, loaded: false };
  async function loadBoard() {
    try {
      const d = await api('top', {});
      // Älterer Server ohne RALLY: RALLY nur mit persönlichem Rekord im Browser (nichts in die CATCH-Liste schreiben)
      if (mode === 'rally' && d.game !== 'rally') throw Error('rally-offline');
      board.top = d.top || []; board.me = d.me || null; board.online = true; board.loaded = true;
      if (board.me?.best > best()) setBest(board.me.best);
      if (board.me?.name && !store.get(LS.name)) store.set(LS.name, board.me.name);
    } catch { board.online = false; board.loaded = true; }
    renderBoard();
  }
  const bestKey = () => (mode === 'rally' ? `${LS.best}-rally` : LS.best);
  const best = () => Number(store.get(bestKey())) || 0;
  const setBest = (v) => store.set(bestKey(), String(v));

  // ---------- Ton (kurze, leise Töne – erzeugt, keine Dateien) ----------
  let actx = null, muted = store.get(LS.mute) === '1';
  function beep(freq, dur = 0.08, type = 'sine', vol = 0.05, slide = 0) {
    if (muted) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume();
      const o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime;
      o.type = type; o.frequency.setValueAtTime(freq, t);
      if (slide) o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(actx.destination); o.start(t); o.stop(t + dur + 0.02);
    } catch {}
  }
  const sfx = {
    catch: () => beep(660, 0.07, 'triangle', 0.045, 1.5),
    gold: () => { beep(880, 0.09, 'triangle', 0.05, 1.5); setTimeout(() => beep(1320, 0.12, 'triangle', 0.045, 1.3), 70); },
    count: () => beep(440, 0.1, 'square', 0.03),
    hit: () => beep(520, 0.05, 'square', 0.035, 1.3),
    cpu: () => beep(330, 0.05, 'square', 0.03, 1.2),
    wall: () => beep(220, 0.03, 'sine', 0.025),
    lose: () => beep(300, 0.25, 'sawtooth', 0.03, 0.5),
    go: () => beep(880, 0.18, 'square', 0.035, 1.2),
    end: () => { beep(520, 0.12, 'triangle', 0.04, 0.7); setTimeout(() => beep(390, 0.2, 'triangle', 0.04, 0.6), 110); },
    record: () => [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => beep(f, 0.14, 'triangle', 0.05), i * 110)),
    done: () => [392, 523, 659, 784].forEach((f, i) => setTimeout(() => beep(f, 0.16, 'sine', 0.05), i * 90)),
  };

  // ---------- Grafik: Shirt-Logo und Fangkorb einmal vorzeichnen ----------
  const SHIRT = new Path2D('M23 14l6-2.5c1 3 5 3 6 0l6 2.5 10.5 8.5-5.5 7-3.5-2.5V49c0 1.7-1.3 3-3 3h-15c-1.7 0-3-1.3-3-3V27L18 29.5l-5.5-7z');
  const STRIPES = [new Path2D('M8 47L56 23v7L8 54z'), new Path2D('M8 40.5L56 16.5v2.6L8 43.1z')];
  function sprite(px, gold) {
    const c = document.createElement('canvas'); c.width = c.height = px;
    const x = c.getContext('2d'), k = px / 64;
    x.scale(k, k);
    const g = x.createLinearGradient(0, 0, 64, 64);
    if (gold) { g.addColorStop(0, '#fff3b0'); g.addColorStop(0.5, '#ffd23f'); g.addColorStop(1, '#e09a00'); }
    else { g.addColorStop(0, '#ff3d2e'); g.addColorStop(0.55, '#ff6a2b'); g.addColorStop(1, '#ffb43a'); }
    x.beginPath(); x.roundRect ? x.roundRect(2, 2, 60, 60, 17) : x.rect(2, 2, 60, 60); x.fillStyle = g; x.fill();
    x.fillStyle = gold ? '#fffbe6' : '#fff'; x.fill(SHIRT);
    x.save(); x.clip(SHIRT); x.fillStyle = gold ? '#b37400' : '#0b0f17'; STRIPES.forEach((p) => x.fill(p)); x.restore();
    return c;
  }

  // ---------- Bausteine der Oberfläche ----------
  let root = null, ui = {};
  function buildUI() {
    if (root) return;
    root = h('div', 'sbc', `
      <div class="sbc-shell">
        <header class="sbc-head">
          <div class="sbc-brand"><img src="shirtbox-icon.svg" alt="" width="40" height="40"><span>shirt<b>box</b><small>.ch</small></span><em class="sbc-mode">CATCH</em></div>
          <div class="sbc-tools">
            <button type="button" class="sbc-icon sbc-boardbtn" aria-label="Rangliste anzeigen" title="Rangliste">🏆</button>
            <button type="button" class="sbc-icon sbc-mute" aria-label="Ton aus" title="Ton an/aus">🔊</button>
            <button type="button" class="sbc-icon sbc-close" aria-label="Spiel schliessen" title="Spiel schliessen">✕</button>
          </div>
        </header>
        <div class="sbc-progress" role="status" aria-live="polite">
          <div class="sbc-bar"><i></i></div>
          <div class="sbc-ptext"><b>Dein Design wird erstellt ...</b><span class="sbc-step"></span></div>
          <button type="button" class="sbc-toshirt" hidden>✔ Zum fertigen Shirt</button>
        </div>
        <div class="sbc-main">
          <div class="sbc-game">
            <div class="sbc-hud">
              <div><small>Punkte</small><b class="sbc-score">0</b></div>
              <div><small>Rekord</small><b class="sbc-best">0</b></div>
              <div><small class="sbc-tlabel">Zeit</small><b class="sbc-time">60</b></div>
              <div><small>Platz</small><b class="sbc-rank">–</b></div>
            </div>
            <div class="sbc-stage">
              <canvas class="sbc-canvas" aria-label="Spielfeld: Shirts mit dem Korb auffangen"></canvas>
              <div class="sbc-layer sbc-msg" hidden></div>
            </div>
            <p class="sbc-help">Fang die fallenden ShirtBOX-Shirts! <span class="sbc-gold">Goldene</span> = Bonus. Steuerung: Maus, Finger oder ← →</p>
          </div>
          <aside class="sbc-board" aria-label="SHIRTBOX GLOBAL HIGHSCORE">
            <h3>SHIRTBOX<br><span>GLOBAL HIGHSCORE</span><em class="sbc-boardmode">CATCH</em></h3>
            <ol class="sbc-list"></ol>
            <div class="sbc-me"></div>
            <form class="sbc-name">
              <label for="sbc-name-in">Dein Spielername</label>
              <div><input id="sbc-name-in" maxlength="16" autocomplete="nickname" placeholder="z. B. ShirtFan"><button type="submit">Speichern</button></div>
              <small class="sbc-name-msg"></small>
            </form>
          </aside>
        </div>
      </div>
      <div class="sbc-reveal" hidden><div class="sbc-reveal-in"><div class="sbc-reveal-glow"></div><img alt="Ihr fertiges Shirt"><h2>Dein Shirt ist fertig!</h2></div></div>`);
    document.body.appendChild(root);
    ui = {
      canvas: $('.sbc-canvas', root), stage: $('.sbc-stage', root), msg: $('.sbc-msg', root),
      score: $('.sbc-score', root), best: $('.sbc-best', root), time: $('.sbc-time', root), rank: $('.sbc-rank', root),
      step: $('.sbc-step', root), ptext: $('.sbc-ptext b', root), bar: $('.sbc-bar', root), toShirt: $('.sbc-toshirt', root),
      list: $('.sbc-list', root), me: $('.sbc-me', root), nameForm: $('.sbc-name', root), nameIn: $('#sbc-name-in', root), nameMsg: $('.sbc-name-msg', root),
      modeEl: $('.sbc-mode', root), tlabel: $('.sbc-tlabel', root), help: $('.sbc-help', root), boardMode: $('.sbc-boardmode', root),
      mute: $('.sbc-mute', root), reveal: $('.sbc-reveal', root), boardBtn: $('.sbc-boardbtn', root), board: $('.sbc-board', root),
    };
    ui.mute.textContent = muted ? '🔇' : '🔊';
    ui.mute.addEventListener('click', () => { muted = !muted; store.set(LS.mute, muted ? '1' : '0'); ui.mute.textContent = muted ? '🔇' : '🔊'; ui.mute.setAttribute('aria-label', muted ? 'Ton an' : 'Ton aus'); });
    $('.sbc-close', root).addEventListener('click', () => closeGame());
    ui.boardBtn.addEventListener('click', () => root.classList.toggle('sbc-showboard'));
    ui.toShirt.addEventListener('click', () => finishToShirt());
    ui.nameIn.value = store.get(LS.name) || '';
    ui.nameForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = ui.nameIn.value.trim();
      const local = checkName(name);
      if (local) { ui.nameMsg.textContent = local; ui.nameMsg.className = 'sbc-name-msg err'; return; }
      ui.nameMsg.textContent = 'Wird gespeichert …'; ui.nameMsg.className = 'sbc-name-msg';
      try {
        if (board.online) await api('name', { name });
        store.set(LS.name, name);
        ui.nameMsg.textContent = '✓ Gespeichert'; ui.nameMsg.className = 'sbc-name-msg ok';
        loadBoard();
      } catch (err) { ui.nameMsg.textContent = err.message === 'offline' ? 'Rangliste nur auf shirtbox.ch' : err.message; ui.nameMsg.className = 'sbc-name-msg err'; }
    });
    setupInput();
    new ResizeObserver(() => resize()).observe(ui.stage);
    document.addEventListener('keydown', onKey);
  }

  // Ein Name wird zusätzlich auf dem Server geprüft (beleidigende/fremde Namen).
  function checkName(name) {
    if (name.length < 2 || name.length > 16) return 'Bitte 2 bis 16 Zeichen.';
    if (!/^[\p{L}\p{N} ._-]+$/u.test(name)) return 'Nur Buchstaben, Zahlen, Leerzeichen, Punkt, - und _.';
    return '';
  }

  // Frage-Fenster (Ja / Nein). Gibt true/false zurück.
  function ask({ title, text, yes = 'Ja', no = 'Nein', inside = false }) {
    return new Promise((resolve) => {
      const box = h('div', `sbc-ask${inside ? ' sbc-ask-in' : ''}`, `
        <div class="sbc-ask-card" role="alertdialog" aria-modal="true" aria-labelledby="sbc-ask-t" aria-describedby="sbc-ask-d">
          <img src="shirtbox-icon.svg" alt="" width="56" height="56">
          <h2 id="sbc-ask-t">${esc(title)}</h2>
          <p id="sbc-ask-d">${text}</p>
          <div class="sbc-ask-btns"><button type="button" class="sbc-yes">${esc(yes)}</button><button type="button" class="sbc-no">${esc(no)}</button></div>
        </div>`);
      (inside && root ? root : document.body).appendChild(box);
      const done = (v) => { box.classList.add('out'); setTimeout(() => box.remove(), 250); document.removeEventListener('keydown', esc_); resolve(v); };
      const esc_ = (e) => { if (e.key === 'Escape') done(false); };
      document.addEventListener('keydown', esc_);
      $('.sbc-yes', box).addEventListener('click', () => done(true));
      $('.sbc-no', box).addEventListener('click', () => done(false));
      box.ask = done;
      openAsk = box;
      setTimeout(() => $('.sbc-yes', box).focus(), 30);
    });
  }
  // Bewegte Vorschau je Spiel (SVG), damit man sieht, wie das Spiel geht – nicht nur den Namen liest.
  const PSHIRT = 'M-9 -7 L-4 -9 Q0 -6 4 -9 L9 -7 L12 -2 L8 0 L7 -2 L7 9 L-7 9 L-7 -2 L-8 0 L-12 -2 Z';
  const PREVIEW = {
    catch: `<svg class="sbc-prev" viewBox="0 0 160 96" aria-hidden="true">
      <rect width="160" height="96" rx="10" fill="#0b0f24"/>
      <g fill="#ff6a2b"><path d="${PSHIRT}"><animateMotion dur="2.4s" repeatCount="indefinite" path="M40 -12 L40 112"/></path></g>
      <g fill="#ffd23f"><path d="${PSHIRT}"><animateMotion dur="2.4s" begin="-1.2s" repeatCount="indefinite" path="M112 -12 L112 112"/></path></g>
      <g fill="#ff6a2b"><path d="${PSHIRT}"><animateMotion dur="2.4s" begin="-0.6s" repeatCount="indefinite" path="M78 -12 L78 112"/></path></g>
      <g><path d="M-18 0 L18 0 L13 12 L-13 12 Z" fill="#4da3ff" stroke="#cfe5ff" stroke-width="1.5"/>
        <animateMotion dur="2.4s" repeatCount="indefinite" keyPoints="0;0.47;1;0.47;0" keyTimes="0;0.25;0.5;0.75;1" calcMode="linear" path="M40 78 L112 78"/></g>
    </svg>`,
    rally: `<svg class="sbc-prev" viewBox="0 0 160 96" aria-hidden="true">
      <rect width="160" height="96" rx="10" fill="#0b0f24"/>
      <line x1="6" y1="48" x2="154" y2="48" stroke="#cfe5ff" stroke-opacity=".25" stroke-dasharray="6 6"/>
      <rect x="-16" y="-3" width="32" height="6" rx="3" fill="#ff2d55"><animateMotion dur="1.6s" repeatCount="indefinite" keyPoints="0.15;0.85;0.15" keyTimes="0;0.5;1" calcMode="linear" path="M0 10 L160 10"/></rect>
      <rect x="-16" y="-3" width="32" height="6" rx="3" fill="#4da3ff"><animateMotion dur="1.6s" repeatCount="indefinite" keyPoints="0.5;0.15;0.5;0.85;0.5" keyTimes="0;0.25;0.5;0.75;1" calcMode="linear" path="M0 86 L160 86"/></rect>
      <g fill="#ff6a2b"><path d="${PSHIRT}" transform="scale(.8)"/><animateMotion dur="1.6s" repeatCount="indefinite" path="M80 80 L24 20 L80 80 L136 20 L80 80" keyPoints="0;0.25;0.5;0.75;1" keyTimes="0;0.25;0.5;0.75;1" calcMode="linear"/></g>
    </svg>`,
  };
  // Auswahl: welches Spiel? Gibt 'catch', 'rally' oder null (Nein) zurück.
  function choose() {
    return new Promise((resolve) => {
      const box = h('div', 'sbc-ask', `
        <div class="sbc-ask-card sbc-choose" role="alertdialog" aria-modal="true" aria-labelledby="sbc-ask-t" aria-describedby="sbc-ask-d">
          <img src="shirtbox-icon.svg" alt="" width="56" height="56">
          <h2 id="sbc-ask-t">Dein Design wird erstellt ...</h2>
          <p id="sbc-ask-d">Möchtest du in der Wartezeit ein kleines Spiel spielen?</p>
          <div class="sbc-games">
            <button type="button" class="sbc-game-btn" data-game="catch">${PREVIEW.catch}<b>CATCH</b><small>Fallende Shirts mit dem Korb auffangen. Goldene geben 50 Punkte.</small></button>
            <button type="button" class="sbc-game-btn" data-game="rally">${PREVIEW.rally}<b>RALLY</b><small>Spiel das Shirt mit deinem Schläger gegen den Computer zurück.</small></button>
          </div>
          <div class="sbc-ask-btns"><button type="button" class="sbc-no">Nein, danke</button></div>
        </div>`);
      document.body.appendChild(box);
      const done = (v) => { box.classList.add('out'); setTimeout(() => box.remove(), 250); document.removeEventListener('keydown', esc_); resolve(v || null); };
      const esc_ = (e) => { if (e.key === 'Escape') done(null); };
      document.addEventListener('keydown', esc_);
      box.querySelectorAll('.sbc-game-btn').forEach((b) => b.addEventListener('click', () => done(b.dataset.game)));
      $('.sbc-no', box).addEventListener('click', () => done(null));
      box.ask = done;
      openAsk = box;
      setTimeout(() => $('.sbc-game-btn', box).focus(), 30);
    });
  }
  let openAsk = null;
  const closeAsk = (v = false) => { if (openAsk && openAsk.isConnected) openAsk.ask(v); openAsk = null; };

  // ---------- Spiel ----------
  const G = {
    running: false, paused: false, t: 0, last: 0, raf: 0, seed: 0, session: null, items: [], spawned: 0, schedule: [],
    score: 0, normal: 0, gold: 0, basket: 0.5, target: 0.5, keys: 0, w: 0, hgt: 0, dpr: 1, sprites: null, fx: [], started: 0, saved: false,
  };
  function resize() {
    if (!ui.canvas) return;
    const r = ui.stage.getBoundingClientRect();
    G.dpr = Math.min(2, window.devicePixelRatio || 1);
    G.w = Math.max(200, r.width); G.hgt = Math.max(220, r.height);
    ui.canvas.width = Math.round(G.w * G.dpr); ui.canvas.height = Math.round(G.hgt * G.dpr);
    const s = Math.round(Math.min(64, Math.max(34, G.w / 9)) * G.dpr);
    if (!G.sprites || G.sprites.px !== s) G.sprites = { px: s, n: sprite(s, false), g: sprite(s, true) };
    if (!G.running) draw();
  }
  // Korb: auf dem Handy grösser und mit Touch ein Stück über dem Finger, damit der Finger ihn nicht verdeckt.
  let touchUsed = matchMedia('(pointer: coarse)').matches;
  function basketGeo() {
    const small = G.w < 600;
    // bewusst knapp: das Spiel soll eine kleine Herausforderung sein
    const bw = small ? Math.min(120, Math.max(84, G.w * 0.25)) : Math.min(104, Math.max(60, G.w * 0.13));
    const bh = small ? 36 : 24;
    const by = G.hgt - (touchUsed ? Math.max(110, Math.min(170, G.hgt * 0.24)) : 44) - (touchUsed ? 0 : bh - 24);
    return { bw, bh, by, bx: bw / 2 + 4 + G.basket * (G.w - bw - 8) };
  }
  function setupInput() {
    // Korb-Mitte genau unter dem Finger bzw. der Maus
    const toX = (e) => { const r = ui.canvas.getBoundingClientRect(), { bw } = basketGeo(); return Math.min(1, Math.max(0, (e.clientX - r.left - bw / 2 - 4) / Math.max(1, r.width - bw - 8))); };
    ui.canvas.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch' || e.pointerType === 'pen') touchUsed = true; G.target = G.basket = toX(e); ui.canvas.setPointerCapture?.(e.pointerId); });
    ui.canvas.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' || e.buttons || e.pressure) G.target = G.basket = toX(e); });
  }
  function onKey(e) {
    if (!root || !root.classList.contains('open') || !G.running) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      const bit = e.key === 'ArrowLeft' ? 1 : 2;
      if (e.type === 'keydown') G.keys |= bit;
    }
  }
  document.addEventListener('keyup', (e) => { if (e.key === 'ArrowLeft') G.keys &= ~1; if (e.key === 'ArrowRight') G.keys &= ~2; });

  function hud() {
    ui.score.textContent = G.score;
    ui.best.textContent = Math.max(best(), 0);
    ui.time.textContent = mode === 'rally' ? ('♥'.repeat(Math.max(0, G.lives)) || '0') : Math.max(0, Math.ceil(RULES.round - G.t));
    ui.rank.textContent = liveRank();
    ui.time.classList.toggle('sbc-hearts', mode === 'rally');
  }
  // Platz, den die aktuelle Punktzahl in der Rangliste hätte (bzw. eigener Platz).
  function liveRank() {
    if (!board.online || !board.loaded) return '–';
    const mine = board.me?.best || 0;
    if (mine >= G.score) return board.me?.rank ? `#${board.me.rank}` : '–';
    // Aktuelle Runde ist besser als der eigene Rekord: Platz in den Top 10 ausrechnen (Gleichstand: der frühere bleibt vorne)
    const better = board.top.filter((r) => !r.you && r.score >= G.score).length;
    return better < 10 ? `#${better + 1}` : '>10';
  }

  function message(html, cls = '') {
    ui.msg.className = `sbc-layer sbc-msg ${cls}`;
    ui.msg.innerHTML = html;
    ui.msg.hidden = !html;
  }

  async function newRound() {
    cancelAnimationFrame(G.raf);
    Object.assign(G, { running: false, paused: false, t: 0, items: [], spawned: 0, score: 0, normal: 0, gold: 0, fx: [], saved: false, session: null, lives: RALLY.lives, ball: null, cpu: G.w / 2, serve: 0.9, speed: RALLY.speed0, aim: 0 });
    G.seed = (crypto.getRandomValues(new Uint32Array(1))[0]) >>> 0;
    // Runde beim Server anmelden (liefert die Zufallszahl der Runde). Ohne Server: lokal spielen.
    const name = store.get(LS.name) || '';
    const reg = board.online ? api('start', { name }).then((d) => { if (mode === 'rally' && d.game !== 'rally') { G.session = null; return; } G.session = d.session; G.seed = d.seed >>> 0; }).catch(() => { G.session = null; }) : Promise.resolve();
    hud();
    // Countdown 3-2-1
    for (const n of ['3', '2', '1']) {
      if (!isOpen()) return;
      message(`<div class="sbc-count">${n}</div>`); sfx.count();
      await wait(650);
    }
    await reg;
    if (!isOpen()) return;
    message(`<div class="sbc-count go">LOS!</div>`); sfx.go();
    setTimeout(() => { if (G.running) message(''); }, 500);
    G.schedule = plan(G.seed, RULES.round);
    G.running = true; G.last = performance.now(); G.started = Date.now();
    G.raf = requestAnimationFrame(loop);
  }
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  function loop(now) {
    if (!G.running) return;
    G.raf = requestAnimationFrame(loop);
    let dt = Math.min(0.05, (now - G.last) / 1000);
    G.last = now;
    if (G.paused) { draw(); return; }
    G.t += dt;
    // Korb/Schläger: Tastatur
    if (G.keys) { const dir = (G.keys & 2 ? 1 : 0) - (G.keys & 1 ? 1 : 0); G.target = G.basket = Math.min(1, Math.max(0, G.basket + dir * dt * 1.25)); }
    if (mode === 'rally') {
      stepRally(dt);
      for (let i = G.fx.length - 1; i >= 0; i--) { G.fx[i].t += dt; if (G.fx[i].t > 0.8) G.fx.splice(i, 1); }
      draw();
      if (G.lives <= 0) endRound();
      return;
    }
    // Neue Shirts
    while (G.spawned < G.schedule.length && G.schedule[G.spawned].t <= G.t) {
      const s = G.schedule[G.spawned++];
      G.items.push({ x: s.x, y: -0.12, v: 0.3 + s.t * 0.0085, gold: s.gold, rot: (s.x - 0.5) * 0.6, spin: (s.x - 0.5) * 1.6 });
    }
    // Bewegen und fangen
    const size = G.sprites.px / G.dpr, { bw, bh, by, bx } = basketGeo();
    for (let i = G.items.length - 1; i >= 0; i--) {
      const it = G.items[i];
      it.y += it.v * dt; it.rot += it.spin * dt;
      const px = size / 2 + it.x * (G.w - size), py = it.y * G.hgt;
      if (py + size * 0.35 >= by && py - size * 0.35 <= by + bh - 6 && Math.abs(px - bx) <= bw / 2 + size * 0.25) {
        G.items.splice(i, 1);
        if (it.gold) { G.gold++; G.score += RULES.gold; sfx.gold(); } else { G.normal++; G.score += RULES.normal; sfx.catch(); }
        G.fx.push({ x: px, y: by - 10, t: 0, txt: `+${it.gold ? RULES.gold : RULES.normal}`, gold: it.gold });
        hud();
      } else if (py - size > G.hgt) G.items.splice(i, 1); // verpasst: keine Punkte
    }
    for (let i = G.fx.length - 1; i >= 0; i--) { G.fx[i].t += dt; if (G.fx[i].t > 0.8) G.fx.splice(i, 1); }
    if (Math.ceil(RULES.round - G.t) !== Number(ui.time.textContent)) hud();
    draw();
    if (G.t >= RULES.round) endRound();
  }

  function draw() {
    const c = ui.canvas; if (!c) return;
    const x = c.getContext('2d');
    x.setTransform(G.dpr, 0, 0, G.dpr, 0, 0);
    x.clearRect(0, 0, G.w, G.hgt);
    // Neon-Boden
    const { bw, bh, by, bx } = basketGeo();
    // Handy: Zone unter dem Korb zeigt, wo der Finger hingehört
    if (touchUsed && G.hgt - by - bh > 40) {
      const z = x.createLinearGradient(0, by + bh, 0, G.hgt);
      z.addColorStop(0, 'rgba(77,163,255,0)'); z.addColorStop(1, 'rgba(77,163,255,.10)');
      x.fillStyle = z; x.fillRect(0, by + bh + 4, G.w, G.hgt - by - bh);
      x.fillStyle = 'rgba(207,229,255,.45)'; x.font = '600 13px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText('☝ Hier mit dem Finger ziehen', G.w / 2, G.hgt - Math.min(40, (G.hgt - by - bh) / 2));
    }
    const grd = x.createLinearGradient(0, by + bh + 2, G.w, by + bh + 2);
    grd.addColorStop(0, 'rgba(255,45,85,.0)'); grd.addColorStop(0.5, 'rgba(255,45,85,.55)'); grd.addColorStop(1, 'rgba(45,140,255,.0)');
    x.fillStyle = grd; x.fillRect(0, by + bh + 1, G.w, 2);
    if (!G.sprites) return;
    const size = G.sprites.px / G.dpr;
    if (mode === 'rally') { drawRally(x, size, bw, by); drawFx(x); return; }
    for (const it of G.items) {
      const px = size / 2 + it.x * (G.w - size), py = it.y * G.hgt;
      x.save(); x.translate(px, py); x.rotate(it.rot);
      if (it.gold) { x.shadowColor = 'rgba(255,210,63,.9)'; x.shadowBlur = 18; }
      x.drawImage(it.gold ? G.sprites.g : G.sprites.n, -size / 2, -size / 2, size, size);
      x.restore();
    }
    // Fangkorb (ShirtBOX-Box)
    x.save();
    x.translate(bx, by);
    x.shadowColor = 'rgba(45,140,255,.95)'; x.shadowBlur = 20;
    x.lineWidth = 3; x.strokeStyle = '#4da3ff';
    x.fillStyle = 'rgba(14,22,40,.92)';
    x.beginPath(); x.moveTo(-bw / 2, 0); x.lineTo(bw / 2, 0); x.lineTo(bw / 2 - 10, bh); x.lineTo(-bw / 2 + 10, bh); x.closePath(); x.fill(); x.stroke();
    x.shadowColor = 'rgba(255,45,85,.95)'; x.strokeStyle = '#ff2d55'; x.lineWidth = 2.5;
    x.beginPath(); x.moveTo(-bw / 2 - 4, 0); x.lineTo(bw / 2 + 4, 0); x.stroke();
    x.shadowBlur = 0; x.fillStyle = '#fff'; x.font = `800 ${Math.round(Math.min(bh > 30 ? 19 : 15, bw / 7))}px system-ui, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText('shirtbox', 0, bh / 2 + 1);
    x.restore();
    drawFx(x);
  }
  function drawFx(x) {
    // Punkte-Effekte
    for (const f of G.fx) {
      x.globalAlpha = Math.max(0, 1 - f.t / 0.8);
      x.fillStyle = f.gold ? '#ffd23f' : '#ffffff';
      x.font = `900 ${f.gold ? 22 : 18}px system-ui, sans-serif`; x.textAlign = 'center';
      x.fillText(f.txt, f.x, f.y - f.t * 50);
    }
    x.globalAlpha = 1;
  }

  // ---------- RALLY: Schläger unten (du), Schläger oben (Computer), dazwischen fliegt ein Shirt ----------
  // Tempo in "Feldhöhen pro Sekunde" (Abstand zwischen den Schlägern), damit es auf jedem Bildschirm gleich schnell ist.
  // Der Server kennt RALLY.speedMax und prüft damit, ob die Anzahl Rückschläge in der Spielzeit überhaupt möglich war.
  function rallyGeo(size) {
    const { bw, by } = basketGeo();
    // dein Schläger klein, der Computer etwas breiter
    const pw = bw * 0.85, cw = Math.min(G.w * 0.3, bw * 1.05), ph = 12, cy = 26, r = size * 0.4;
    return { pw, cw, ph, py: by, cy, r, field: Math.max(80, by - cy - ph) };
  }
  function serve(g) {
    const dir = Math.random() < 0.5 ? -1 : 1;
    const v = G.speed * g.field;
    G.ball = { x: G.w / 2, y: g.cy + g.ph + g.field * 0.45, vx: dir * v * (0.25 + Math.random() * 0.35), vy: v, rot: 0 };
  }
  function stepRally(dt) {
    const size = G.sprites.px / G.dpr, g = rallyGeo(size);
    const px = basketGeo().bx;
    // Computer-Schläger: folgt dem Shirt, aber nur mit begrenztem Tempo und kleinem Zielfehler
    const b = G.ball;
    // Der Computer kommt rasch auf Touren (wird mit jedem Rückschlag schneller), bleibt aber schlagbar:
    // Er reagiert erst ab der Mitte des Wegs und zielt nicht immer genau.
    const cpuMax = G.w * Math.min(1.15, 0.7 + G.normal * 0.045);
    const react = b && b.vy < 0 && b.y < g.cy + g.ph + g.field * 0.85;
    const target = react ? b.x + G.aim : b && b.vy < 0 ? G.cpu : G.w / 2;
    const d = target - G.cpu;
    G.cpu += Math.sign(d) * Math.min(Math.abs(d), cpuMax * dt);
    G.cpu = Math.min(G.w - g.cw / 2 - 4, Math.max(g.cw / 2 + 4, G.cpu));
    if (!b) { G.serve -= dt; if (G.serve <= 0) serve(g); return; }
    b.x += b.vx * dt; b.y += b.vy * dt; b.rot += (b.vx / G.w) * dt * 6;
    if (b.x < g.r) { b.x = g.r; b.vx = Math.abs(b.vx); sfx.wall(); }
    if (b.x > G.w - g.r) { b.x = G.w - g.r; b.vx = -Math.abs(b.vx); sfx.wall(); }
    const hitPaddle = (cx, w = g.pw) => {
      const off = Math.max(-1, Math.min(1, (b.x - cx) / (w / 2)));
      return off;
    };
    // Dein Schläger
    if (b.vy > 0 && b.y + g.r >= g.py && b.y + g.r <= g.py + g.ph + b.vy * dt + 2 && Math.abs(b.x - px) <= g.pw / 2 + g.r * 0.6) {
      const off = hitPaddle(px);
      G.speed = Math.min(RALLY.speedMax, G.speed * RALLY.speedUp);
      const v = G.speed * g.field;
      b.vy = -v; b.vx = off * v * 1.1 + b.vx * 0.15; b.y = g.py - g.r;
      G.normal++; G.score += RALLY.return; sfx.hit(); hud();
      G.fx.push({ x: b.x, y: g.py - 16, t: 0, txt: `+${RALLY.return}`, gold: false });
      // Zielfehler: meistens klein, manchmal so gross, dass der Computer daneben liegt
      G.aim = (Math.random() - 0.5) * g.cw * (Math.random() < 0.25 ? 2.6 : 0.8);
    }
    // Computer-Schläger
    if (b.vy < 0 && b.y - g.r <= g.cy + g.ph && b.y - g.r >= g.cy + b.vy * dt - 2 && Math.abs(b.x - G.cpu) <= g.cw / 2 + g.r * 0.6) {
      const off = hitPaddle(G.cpu, g.cw);
      const v = G.speed * g.field;
      b.vy = v; b.vx = off * v * 1.1 + b.vx * 0.15; b.y = g.cy + g.ph + g.r;
      sfx.cpu();
    }
    // Punkt für dich: Computer hat verpasst
    if (b.y + g.r < 0) {
      G.gold++; G.score += RALLY.win; sfx.gold(); hud();
      G.fx.push({ x: G.w / 2, y: g.cy + 60, t: 0, txt: `+${RALLY.win} Punkt!`, gold: true });
      G.ball = null; G.serve = 0.9; G.speed = Math.max(RALLY.speed0, G.speed * 0.9);
    }
    // Du hast verpasst: ein Leben weniger
    if (b.y - g.r > G.hgt) {
      G.lives--; sfx.lose(); hud();
      G.fx.push({ x: G.w / 2, y: g.py - 30, t: 0, txt: G.lives > 0 ? 'Verpasst!' : 'Vorbei!', gold: false });
      G.ball = null; G.serve = 1.1; G.speed = Math.max(RALLY.speed0, G.speed * 0.85);
    }
  }
  function paddle(x, cx, y, w, hh, color, glow) {
    x.save();
    x.shadowColor = glow; x.shadowBlur = 20; x.fillStyle = color;
    x.beginPath(); x.roundRect ? x.roundRect(cx - w / 2, y, w, hh, hh / 2) : x.rect(cx - w / 2, y, w, hh); x.fill();
    x.restore();
  }
  function drawRally(x, size, bw, by) {
    const g = rallyGeo(size);
    // Mittellinie
    x.save(); x.setLineDash([10, 10]); x.strokeStyle = 'rgba(207,229,255,.18)'; x.lineWidth = 2;
    x.beginPath(); x.moveTo(0, g.cy + g.ph + g.field / 2); x.lineTo(G.w, g.cy + g.ph + g.field / 2); x.stroke(); x.restore();
    paddle(x, G.cpu, g.cy, g.cw, g.ph, '#ff2d55', 'rgba(255,45,85,.95)');
    paddle(x, basketGeo().bx, g.py, g.pw, g.ph, '#4da3ff', 'rgba(77,163,255,.95)');
    x.fillStyle = 'rgba(207,229,255,.5)'; x.font = '700 11px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText('COMPUTER', G.cpu, g.cy + g.ph + 11);
    x.fillText('DU', basketGeo().bx, g.py - 10);
    const b = G.ball;
    if (b) {
      x.save(); x.translate(b.x, b.y); x.rotate(b.rot);
      x.shadowColor = 'rgba(255,106,43,.8)'; x.shadowBlur = 16;
      x.drawImage(G.sprites.n, -g.r * 1.2, -g.r * 1.2, g.r * 2.4, g.r * 2.4);
      x.restore();
    }
  }
  function setMode(m) {
    if (m !== 'catch' && m !== 'rally') m = 'catch';
    if (m === mode && board.loaded) return;
    mode = m;
    board.top = []; board.me = null; board.loaded = false;
    if (ui.modeEl) {
      ui.modeEl.textContent = GAMES[m].title; ui.boardMode.textContent = GAMES[m].title;
      ui.tlabel.textContent = GAMES[m].third; ui.help.innerHTML = GAMES[m].help;
      ui.canvas.setAttribute('aria-label', GAMES[m].aria);
    }
    loadBoard();
  }

  // Runde (oder angefangene Runde) beenden und speichern.
  async function endRound(partial = false) {
    if (!G.running) return null;
    G.running = false; cancelAnimationFrame(G.raf);
    const duration = mode === 'rally' ? G.t : Math.min(RULES.round, G.t);
    G.items = []; G.fx = []; G.ball = null; draw();
    if (!partial) sfx.end();
    const prevBest = best();
    const result = { score: G.score, newRecord: G.score > prevBest && G.score > 0, rank: null, top3: false };
    if (result.newRecord) setBest(G.score);
    if (G.session && !G.saved && G.score > 0) {
      G.saved = true;
      try {
        const d = await api('finish', { session: G.session, duration, normal: G.normal, gold: G.gold, score: G.score });
        if (d.best > best()) setBest(d.best);
        result.newRecord = !!d.newRecord || result.newRecord;
        result.rank = d.rank || null; result.top3 = !!d.rank && d.rank <= 3 && d.newRecord;
        board.top = d.top || board.top; board.me = d.me || board.me;
        renderBoard();
      } catch (e) { result.error = e.message; }
    }
    hud();
    if (!partial) showRoundResult(result);
    return result;
  }

  function showRoundResult(r) {
    sfxFor(r);
    const needName = !store.get(LS.name);
    message(`
      <div class="sbc-card ${r.top3 ? 'top3' : r.newRecord ? 'record' : ''}">
        ${r.top3 ? `<div class="sbc-badge">🏆 TOP ${r.rank}!</div>` : ''}
        ${r.newRecord ? '<div class="sbc-new">Neuer persönlicher Rekord!</div>' : `<div class="sbc-over">${mode === 'rally' ? 'Spiel vorbei!' : 'Zeit vorbei!'}</div>`}
        <div class="sbc-final">${r.score}<small>Punkte</small></div>
        <p>${r.rank ? `Globaler Platz: <b>#${r.rank}</b>` : board.online ? `Persönlicher Rekord: <b>${best()}</b>` : 'Die globale Rangliste gibt es auf shirtbox.ch.'}</p>
        ${r.error ? `<p class="sbc-err">Ergebnis nicht gespeichert: ${esc(r.error)}</p>` : ''}
        ${needName && board.online ? '<p class="sbc-hint">Tipp: Spielernamen rechts in der Rangliste eintragen.</p>' : ''}
        <button type="button" class="sbc-again">▶ Nochmal spielen</button>
        <button type="button" class="sbc-back sbc-switch">↔ Zu ${mode === 'rally' ? 'CATCH' : 'RALLY'} wechseln</button>
      </div>`, 'center');
    if (r.newRecord && !reduceMotion) confetti(r.top3 ? 90 : 40);
    $('.sbc-again', ui.msg)?.addEventListener('click', () => { message(''); newRound(); });
    $('.sbc-switch', ui.msg)?.addEventListener('click', () => { message(''); setMode(mode === 'rally' ? 'catch' : 'rally'); newRound(); });
  }
  const sfxFor = (r) => { if (r.newRecord) setTimeout(sfx.record, 250); };

  function confetti(n) {
    const box = h('div', 'sbc-confetti');
    for (let i = 0; i < n; i++) {
      const p = h('i');
      p.style.left = `${Math.random() * 100}%`;
      p.style.background = ['#ff2d55', '#4da3ff', '#ffd23f', '#ffffff'][i % 4];
      p.style.animationDelay = `${Math.random() * 0.6}s`;
      p.style.setProperty('--dx', `${(Math.random() - 0.5) * 160}px`);
      box.appendChild(p);
    }
    ui.stage.appendChild(box);
    setTimeout(() => box.remove(), 3200);
  }

  function renderBoard() {
    if (!ui.list) return;
    if (!board.online) {
      ui.list.innerHTML = `<li class="sbc-empty">${API ? 'Rangliste gerade nicht erreichbar – Ihr Rekord wird im Browser gemerkt.' : 'Die globale Rangliste gibt es auf shirtbox.ch. Ihr Rekord wird hier im Browser gemerkt.'}</li>`;
      ui.me.innerHTML = `Dein Rekord: <b>${best()}</b>`;
      ui.nameForm.hidden = !API;
      hud();
      return;
    }
    ui.nameForm.hidden = false;
    ui.list.innerHTML = board.top.length
      ? board.top.map((r, i) => `<li class="${i < 3 ? ['gold', 'silver', 'bronze'][i] : ''}${r.you ? ' you' : ''}"><span class="r">${i < 3 ? ['🥇', '🥈', '🥉'][i] : i + 1}</span><span class="n">${esc(r.name)}${r.you ? ' <em>(du)</em>' : ''}</span><span class="s">${r.score}</span><span class="d">${fmtDate(r.at)}</span></li>`).join('')
      : '<li class="sbc-empty">Noch keine Einträge – sei die Nummer 1!</li>';
    const me = board.me;
    ui.me.innerHTML = me && me.best
      ? `Dein Rekord: <b>${me.best}</b> · Platz <b>#${me.rank}</b>${board.top.length >= 10 && me.rank > 10 ? ` · bis Platz 10 fehlen <b>${Math.max(0, board.top[9].score - me.best + 1)}</b>` : ''}`
      : `Dein Rekord: <b>${best()}</b>`;
    hud();
  }

  // ---------- Öffnen / Schliessen ----------
  const isOpen = () => !!root && root.classList.contains('open');
  let boardTimer = 0;
  function openGame(m = mode) {
    buildUI();
    board.loaded = false;
    setMode(m);
    gen.finished = false;
    ui.toShirt.hidden = true;
    ui.bar.classList.remove('done');
    ui.ptext.textContent = 'Dein Design wird erstellt ...';
    const st = document.getElementById('status');
    ui.step.textContent = st?.classList.contains('busy') ? st.textContent.replace(/\s*\(ca\.[^)]*\)/, '') : '';
    root.hidden = false;
    document.documentElement.classList.add('sbc-lock');
    requestAnimationFrame(() => root.classList.add('open'));
    resize();
    message(`<div class="sbc-intro"><img src="shirtbox-icon.svg" alt=""><h2>Dein Design wird erstellt ...</h2><p>SHIRTBOX CATCH startet gleich!</p></div>`, 'center');
    clearInterval(boardTimer);
    boardTimer = setInterval(() => { if (isOpen() && !G.running) loadBoard(); else if (isOpen()) loadBoard(); }, 20000);
    setTimeout(() => { if (isOpen() && !G.running) newRound(); }, reduceMotion ? 300 : 1600);
    hideResume();
  }
  function closeGame({ toEditor = false } = {}) {
    if (!root) return;
    closeAsk();
    if (G.running) endRound(true);
    G.running = false; cancelAnimationFrame(G.raf);
    clearInterval(boardTimer);
    root.classList.remove('open', 'sbc-showboard');
    document.documentElement.classList.remove('sbc-lock');
    setTimeout(() => { if (!isOpen()) root.hidden = true; }, 450);
    // Spiel vorzeitig zugemacht, KI arbeitet noch: kleiner Knopf zum Weiterspielen
    if (gen.busy && !toEditor) showResume();
    if (toEditor) document.getElementById('result')?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
  }
  let resumeBtn = null;
  function showResume() {
    if (!resumeBtn) {
      resumeBtn = h('button', 'sbc-resume', '🎮 Weiterspielen');
      resumeBtn.type = 'button';
      resumeBtn.addEventListener('click', () => { hideResume(); openGame(); });
      document.body.appendChild(resumeBtn);
    }
    resumeBtn.hidden = false;
  }
  const hideResume = () => { if (resumeBtn) resumeBtn.hidden = true; };

  // Fertiges Shirt gross zeigen, dann zurück in den Designer.
  async function finishToShirt() {
    closeAsk();
    if (G.running) await endRound(true);
    G.running = false; cancelAnimationFrame(G.raf);
    message('');
    root.classList.add('sbc-ending');
    const img = $('img', ui.reveal);
    if (gen.image) {
      img.src = gen.image;
      ui.reveal.hidden = false;
      requestAnimationFrame(() => ui.reveal.classList.add('show'));
      sfx.done();
      if (!reduceMotion) confetti(50);
      await wait(reduceMotion ? 1200 : 2600);
    }
    closeGame({ toEditor: true });
    setTimeout(() => { ui.reveal.classList.remove('show'); ui.reveal.hidden = true; root.classList.remove('sbc-ending'); img.removeAttribute('src'); }, 500);
  }

  // ---------- Generierung beobachten ----------
  const gen = { busy: false, finished: false, image: null, viewerAtStart: null, token: 0 };
  const polo = () => window.__polo && window.__polo.state;

  function onGenStart() {
    gen.busy = true; gen.finished = false; gen.image = null;
    gen.viewerAtStart = polo()?.viewer || null;
    const token = ++gen.token;
    setTimeout(async () => {
      if (token !== gen.token || !gen.busy || isOpen()) return;
      const pick = await choose();
      if (token !== gen.token) return;
      if (pick && gen.busy) openGame(pick);
    }, ASK_DELAY);
  }

  async function onGenDone(failed, msg) {
    gen.busy = false;
    hideResume();
    // Frage "Spielen?" noch offen, Generierung schon fertig -> Frage zumachen
    if (!isOpen()) { closeAsk(false); return; }
    if (failed) { showError(msg); return; }
    ui.ptext.textContent = 'Fertiges Shirt wird geladen ...';
    const token = gen.token;
    const url = await finishedImage();
    if (token !== gen.token || !isOpen()) return;
    gen.image = url;
    gen.finished = true;
    ui.bar.classList.add('done');
    ui.ptext.textContent = '✔ Dein T-Shirt ist fertiggestellt!';
    ui.step.textContent = '';
    ui.toShirt.hidden = false;
    // Nachfragen: Spiel beenden?
    G.paused = true;
    const end = await ask({
      title: 'Dein T-Shirt ist fertiggestellt!',
      text: 'Wollen Sie das Spiel beenden? Ihr fertiges T-Shirt wird dann angezeigt.',
      yes: 'Ja, Spiel beenden', no: 'Nein, weiterspielen', inside: true,
    });
    G.paused = false; G.last = performance.now();
    if (!isOpen()) return;
    if (end) finishToShirt();
  }

  // Wartet, bis der Designer das fertige Shirt anzeigt, und macht davon dasselbe Bild wie für die Bestellung.
  // Erst wenn das Bild vollständig geladen ist, wird es benutzt – nie ein leeres Bild oder Platzhalter.
  async function finishedImage() {
    const t0 = Date.now();
    while (Date.now() - t0 < 25000) {
      const s = polo();
      if (s?.design && s.viewer && s.viewer !== gen.viewerAtStart && !s.busy) break;
      await wait(200);
    }
    const s = polo();
    if (!s?.viewer?.snapshot || s.viewer === gen.viewerAtStart) return null;
    try {
      await wait(400); // erstes Bild des neuen 3D-Shirts abwarten
      const blob = await s.viewer.snapshot(900);
      if (!blob || !blob.size) return null;
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.src = url;
      await img.decode();
      if (!img.naturalWidth) return null;
      return url;
    } catch { return null; }
  }

  function showError(msg) {
    if (G.running) endRound(true);
    G.running = false; cancelAnimationFrame(G.raf);
    G.items = []; G.fx = []; draw();
    ui.step.textContent = '';
    ui.bar.classList.add('fail');
    ui.ptext.textContent = 'Das Design konnte nicht erstellt werden.';
    message(`
      <div class="sbc-card">
        <div class="sbc-over">Leider hat es nicht geklappt</div>
        <p>${esc(msg || 'Die KI konnte Ihr Design gerade nicht erstellen.')}</p>
        <p>Ihr Text bleibt erhalten. Sie können es gleich nochmals versuchen.</p>
        <button type="button" class="sbc-retry">↻ Nochmals erstellen</button>
        <button type="button" class="sbc-back">Zurück zum Designer</button>
      </div>`, 'center');
    $('.sbc-retry', ui.msg).addEventListener('click', () => {
      ui.bar.classList.remove('fail');
      closeGame({ toEditor: true });
      const btn = document.getElementById('generate');
      if (btn && !btn.disabled) btn.click();
    });
    $('.sbc-back', ui.msg).addEventListener('click', () => { ui.bar.classList.remove('fail'); closeGame({ toEditor: true }); });
  }

  function watch() {
    const st = document.getElementById('status');
    if (!st) return;
    let was = st.classList.contains('busy');
    new MutationObserver(() => {
      const busy = st.classList.contains('busy');
      if (busy && root && isOpen()) ui.step.textContent = st.textContent.replace(/\s*\(ca\.[^)]*\)/, '');
      if (busy === was) return;
      was = busy;
      if (busy) onGenStart();
      else onGenDone(st.classList.contains('error'), st.textContent.replace(/^Das hat leider nicht geklappt:\s*/, '').replace(/\s*Bitte nochmals versuchen\.?$/, ''));
    }).observe(st, { attributes: true, attributeFilter: ['class'], childList: true, characterData: true, subtree: true });
  }

  document.addEventListener('visibilitychange', () => { if (document.hidden && G.running) G.paused = true; else if (!document.hidden && G.running && !openAsk) { G.paused = false; G.last = performance.now(); } });

  window.ShirtboxCatch = { open: openGame, close: closeGame, plan, RULES };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch); else watch();
})();
