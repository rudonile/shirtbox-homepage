// „Motive verschieben“: Vollbild, das Shirt liegt flach da. Motiv antippen, mit dem Finger ziehen, mit zwei Fingern oder dem
// Regler vergrössern. Alles ohne KI. Gibt die bewegten Ebenen zurück oder null bei „Abbrechen“.
import { fingerBild, fingerFlaeche, fingerGrenze, schriftFarbe } from './dt-ai-real.js?v=64';

const { W, H, mal, mitQuelle } = fingerBild;
const el = (tag, klasse, text, eltern) => { const x = document.createElement(tag); if (klasse) x.className = klasse; if (text) x.textContent = text; eltern?.append(x); return x; };
const umkehr = (m) => { const d = m[0] * m[3] - m[1] * m[2]; return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d]; };
const FARBEN = [['Weiss', '#ffffff'], ['Schwarz', '#101010'], ['Rot', '#d81e1e'], ['Orange', '#ff7a1a'], ['Gelb', '#ffd400'], ['Gold', '#c9a227'], ['Grün', '#1f9d3a'], ['Hellblau', '#3ab4f2'], ['Blau', '#1546c0'], ['Violett', '#7a2fc4'], ['Pink', '#f0409a'], ['Silber', '#b9bec6']];
const punkt = (m, [x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

// nurSchrift = nur Schriftzüge sind beweglich
export function schiebeFenster(design, { nurSchrift = false } = {}) {
  const fest = (e) => e.voll || e.ring || !e.seite || (nurSchrift && !e.schrift);
  const grund = design.ai.grund;
  const ebenen = design.ai.ebenen.map((e) => (fest(e) ? { ...e } : mitQuelle(e))).map((e) => (e.quelle && !fest(e) ? { ...e, neu: [...e.m] } : e));
  const weg = new Set();
  const original = new Map(ebenen.filter((e) => e.neu).map((e) => [e, e.quelle])); // immer vom Original aus färben
  const beweglich = (e) => !!e.neu && !weg.has(e);
  const start = new Map(ebenen.filter((e) => e.neu).map((e) => [e, [...e.m]]));
  const daten = new Map();
  const lies = (e) => { const c = e.quelle.bild; daten.set(e, c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data); };
  for (const e of start.keys()) lies(e);
  function faerbe(hex) {
    if (!wahl?.schrift) return;
    const rgb = [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16));
    wahl.quelle = schriftFarbe(original.get(wahl), rgb, grund);
    wahl.gefaerbt = hex;
    lies(wahl);
    zeigeFarbe();
    male();
  }
  function zeigeFarbe() {
    const an = !!wahl?.schrift;
    farbKnoepfe.forEach((b, i) => { b.disabled = !an; b.setAttribute('aria-pressed', String(an && wahl.gefaerbt === FARBEN[i][1])); });
    eigen.disabled = !an;
    eigene.classList.toggle('aus', !an);
  }

  const box = el('div', 'schiebeFenster');
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.setAttribute('aria-label', nurSchrift ? 'Schrift bearbeiten' : 'Motive verschieben');
  const oben = el('div', 'oben', '', box);
  const seiten = [['front', 'Vorne'], ['back', 'Hinten']].map(([id, name]) => { const b = el('button', '', name, oben); b.type = 'button'; b.dataset.seite = id; b.addEventListener('click', () => zeige(id)); return b; });
  const text = el('p', 'text', '', box);
  text.setAttribute('aria-live', 'polite');
  const flaeche = el('div', 'flaeche', '', box);
  const c = el('canvas', '', '', flaeche);
  const ctx = c.getContext('2d');
  const gr = el('label', 'groesse', 'Grösse', box);
  const regler = el('input', '', '', gr);
  Object.assign(regler, { type: 'range', min: 20, max: 300, value: 100 });
  // Farbe der Schrift
  const fz = el('div', 'farben', '', box);
  fz.hidden = !ebenen.some((e) => e.schrift && e.neu);
  el('span', '', 'Farbe', fz);
  const fl = el('div', 'liste', '', fz);
  const farbKnoepfe = FARBEN.map(([name, hex]) => { const b = el('button', '', '', fl); b.type = 'button'; b.style.background = hex; b.title = name; b.setAttribute('aria-label', name); b.addEventListener('click', () => faerbe(hex)); return b; });
  const eigene = el('label', 'eigene', '+', fl);
  eigene.title = 'Eigene Farbe';
  const eigen = el('input', '', '', eigene);
  Object.assign(eigen, { type: 'color', value: '#ff7a1a' });
  eigen.setAttribute('aria-label', 'Eigene Farbe');
  eigen.addEventListener('input', () => faerbe(eigen.value));
  const mitte = el('div', 'unten', '', box);
  const bMitte = el('button', '', 'In die Mitte', mitte);
  const bWeg = el('button', '', 'Löschen', mitte);
  const bZurueck = el('button', '', 'Zurücksetzen', mitte);
  const unten = el('div', 'unten', '', box);
  const bAb = el('button', '', 'Abbrechen', unten);
  const bOk = el('button', 'fertig', 'Fertig', unten);
  for (const b of [bMitte, bWeg, bZurueck, bAb, bOk]) b.type = 'button';

  let seite = ebenen.some((e) => e.neu && e.seite === 'front') ? 'front' : 'back';
  let wahl = null;
  let F = null; // Fläche der Seite
  let sicht = [1, 0, 0, 1, 0, 0]; // Vorlagenbild → Bildschirm
  let regelStart = null;

  function zeige(id) {
    seite = id;
    F = fingerFlaeche(id);
    const da = ebenen.filter((e) => beweglich(e) && e.seite === id);
    waehle(da.length === 1 ? da[0] : null);
    masse();
  }
  function waehle(e) {
    wahl = e;
    regler.value = 100;
    regelStart = null;
    for (const b of [bMitte, bWeg, regler]) b.disabled = !e;
    zeigeFarbe();
    const n = ebenen.filter((x) => beweglich(x) && x.seite === seite).length;
    text.textContent = e ? 'Mit dem Finger ziehen. Zwei Finger machen es grösser oder kleiner.' : n ? (nurSchrift ? 'Tippen Sie die Schrift an, die Sie bearbeiten möchten.' : 'Tippen Sie das Motiv an, das Sie verschieben möchten.') : 'Auf dieser Seite gibt es nichts zu verschieben.';
    for (const b of seiten) b.setAttribute('aria-pressed', String(b.dataset.seite === seite));
    male();
  }
  function masse() {
    const r = flaeche.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const d = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.round(r.width * d);
    c.height = Math.round(r.height * d);
    const s = Math.min(c.width / (F.R.w * 1.34), c.height / (F.R.h * 1.02));
    sicht = [s, 0, 0, s, c.width / 2 - (F.R.x + F.R.w / 2) * s, c.height / 2 - (F.R.y + F.R.h / 2) * s];
    male();
  }
  const pfad = (pts) => { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); };
  let geplant = 0;
  const male = () => { if (!geplant) geplant = requestAnimationFrame(() => { geplant = 0; zeichne(); }); };
  function zeichne() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.setTransform(...sicht);
    ctx.lineWidth = 1.5 / sicht[0];
    ctx.strokeStyle = '#ffffff70';
    ctx.fillStyle = design.background || `rgb(${grund.join(',')})`;
    // Ärmel nur angedeutet, damit man das Shirt erkennt
    const [sl, sr, ul, ur] = ['shoulderL', 'shoulderR', 'underL', 'underR'].map((k) => F.umriss[F.lm[k]]);
    for (const [s, u] of [[sl, ul], [sr, ur]]) {
      const r = s[0] < F.R.x + F.R.w / 2 ? -1 : 1;
      const b = F.R.w * 0.19;
      const aussen = [s, [u[0] + r * b, s[1] + (u[1] - s[1]) * 1.1], [u[0] + r * b * 0.35, u[1] + (u[1] - s[1]) * 0.42], u];
      pfad([...aussen, [s[0] - r * b * 0.6, u[1]], [s[0] - r * b * 0.6, s[1]]]);
      ctx.fill();
      ctx.beginPath();
      aussen.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
    }
    ctx.save();
    pfad(F.umriss);
    ctx.clip();
    ctx.fillStyle = `rgb(${grund.join(',')})`;
    ctx.fillRect(F.R.x, F.R.y, F.R.w, F.R.h);
    ctx.imageSmoothingQuality = 'high';
    for (const e of ebenen) {
      if (weg.has(e)) continue;
      if (!e.neu) { ctx.drawImage(e.bild, 0, 0, W, H); continue; }
      if (e.seite !== seite) continue;
      ctx.save();
      ctx.transform(...e.neu);
      ctx.drawImage(e.quelle.bild, e.quelle.x, e.quelle.y);
      ctx.restore();
    }
    ctx.restore();
    pfad(F.umriss);
    ctx.stroke();
    if (wahl) {
      const q = wahl.quelle;
      const l = 9 / sicht[0] / Math.hypot(wahl.neu[0], wahl.neu[1]); // Luft, damit der Rahmen kleine Schrift nicht verdeckt
      const ecken = [[q.x - l, q.y - l], [q.x + q.bild.width + l, q.y - l], [q.x + q.bild.width + l, q.y + q.bild.height + l], [q.x - l, q.y + q.bild.height + l]].map((p) => punkt(wahl.neu, p));
      pfad(ecken);
      ctx.lineWidth = 5 / sicht[0];
      ctx.strokeStyle = '#000000a0';
      ctx.stroke();
      ctx.lineWidth = 2.5 / sicht[0];
      ctx.setLineDash([10 / sicht[0], 7 / sicht[0]]);
      ctx.strokeStyle = '#ffd24a';
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }
  const mitteVon = (e) => punkt(e.neu, [e.quelle.x + e.quelle.bild.width / 2, e.quelle.y + e.quelle.bild.height / 2]);
  const skaliere = (m, f, [x, y]) => mal([f, 0, 0, f, x - x * f, y - y * f], m);

  // Oberstes Motiv unter dem Finger (mit etwas Spielraum für dünne Linien)
  function unter(p) {
    for (const spiel of [0, 14, 30]) for (let i = ebenen.length - 1; i >= 0; i--) {
      const e = ebenen[i];
      if (!beweglich(e) || e.seite !== seite) continue;
      const d = daten.get(e);
      const { bild, x, y } = e.quelle;
      const inv = umkehr(e.neu);
      for (let a = 0; a < (spiel ? 12 : 1); a++) {
        const q = punkt(inv, [p[0] + (spiel * Math.cos((a * Math.PI) / 6)) / sicht[0], p[1] + (spiel * Math.sin((a * Math.PI) / 6)) / sicht[0]]);
        const X = Math.round(q[0] - x);
        const Y = Math.round(q[1] - y);
        if (X >= 0 && Y >= 0 && X < bild.width && Y < bild.height && d[(Y * bild.width + X) * 4 + 3] > 60) return e;
      }
    }
    return null;
  }
  const finger = new Map();
  let griff = null; // Lage beim Anfassen
  const wo = (ev) => { const r = c.getBoundingClientRect(); return punkt(umkehr(sicht), [((ev.clientX - r.left) * c.width) / r.width, ((ev.clientY - r.top) * c.height) / r.height]); };
  const greife = () => { griff = wahl ? { m: [...wahl.neu], p: [...finger.values()].map((p) => [...p]) } : null; };
  c.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    c.setPointerCapture?.(ev.pointerId);
    const p = wo(ev);
    if (!finger.size) { const e = unter(p); if (e !== wahl) waehle(e); if (e) start.set(c, [...e.neu]); }
    finger.set(ev.pointerId, p);
    greife();
  });
  c.addEventListener('pointermove', (ev) => {
    if (!finger.has(ev.pointerId)) return;
    finger.set(ev.pointerId, wo(ev));
    if (!wahl || !griff) return;
    const p = [...finger.values()];
    if (p.length >= 2 && griff.p.length >= 2) {
      const ab = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) || 1;
      const f = Math.max(0.2, Math.min(5, ab(p[0], p[1]) / ab(griff.p[0], griff.p[1])));
      const a = [(griff.p[0][0] + griff.p[1][0]) / 2, (griff.p[0][1] + griff.p[1][1]) / 2];
      const b = [(p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2];
      wahl.neu = mal([1, 0, 0, 1, b[0] - a[0], b[1] - a[1]], skaliere(griff.m, f, a));
    } else if (p.length === 1) wahl.neu = mal([1, 0, 0, 1, p[0][0] - griff.p[0][0], p[0][1] - griff.p[0][1]], griff.m);
    male();
  });
  const los = (ev) => {
    if (!finger.delete(ev.pointerId)) return;
    if (finger.size) return greife();
    if (wahl && griff) { setze(wahl, start.get(c) || griff.m, wahl.neu); regler.value = 100; regelStart = null; }
    griff = null;
  };
  c.addEventListener('pointerup', los);
  c.addEventListener('pointercancel', los);

  function setze(e, alt, neu) {
    const m = fingerGrenze(e, alt, neu);
    const gebremst = m.some((v, i) => Math.abs(v - neu[i]) > (i < 4 ? 0.005 : 2));
    e.neu = m;
    const px = F.pxProMm * 10;
    const s = start.get(e);
    const mi = [e.quelle.x + e.quelle.bild.width / 2, e.quelle.y + e.quelle.bild.height / 2];
    const a = punkt(s, mi);
    const b = punkt(m, mi);
    const cm = (v) => String(Math.round(Math.abs(v / px) * 10) / 10).replace('.', ',');
    const teile = [];
    if (Math.abs(b[0] - a[0]) > px * 0.1) teile.push(`${cm(b[0] - a[0])} cm nach ${b[0] > a[0] ? 'rechts' : 'links'}`);
    if (Math.abs(b[1] - a[1]) > px * 0.1) teile.push(`${cm(b[1] - a[1])} cm nach ${b[1] > a[1] ? 'unten' : 'oben'}`);
    const f = m[0] / s[0];
    if (Math.abs(f - 1) > 0.02) teile.push(`${Math.round(Math.abs(f - 1) * 100)} % ${f > 1 ? 'grösser' : 'kleiner'}`);
    text.textContent = `${teile.join(', ') || 'Ausgangslage'}${gebremst ? '. Mehr geht nicht, sonst wird es am Rand abgeschnitten.' : ''}`;
    male();
  }
  regler.addEventListener('input', () => {
    if (!wahl) return;
    regelStart ||= [...wahl.neu];
    const o = wahl.neu;
    wahl.neu = regelStart;
    const p = mitteVon(wahl);
    wahl.neu = o;
    wahl.neu = skaliere(regelStart, regler.value / 100, p);
    male();
  });
  regler.addEventListener('change', () => { if (wahl && regelStart) { setze(wahl, regelStart, wahl.neu); regelStart = null; regler.value = 100; } });
  bMitte.addEventListener('click', () => { if (!wahl) return; const p = mitteVon(wahl); const alt = [...wahl.neu]; setze(wahl, alt, mal([1, 0, 0, 1, F.R.x + F.R.w / 2 - p[0], 0], alt)); });
  bWeg.addEventListener('click', () => { if (!wahl) return; weg.add(wahl); waehle(null); text.textContent = 'Gelöscht. Mit „Zurücksetzen“ kommt es zurück.'; });
  bZurueck.addEventListener('click', () => { for (const e of ebenen) if (e.neu && e.seite === seite) { e.neu = [...start.get(e)]; if (e.gefaerbt) { e.quelle = original.get(e); delete e.gefaerbt; lies(e); } weg.delete(e); } waehle(null); });

  return new Promise((ja) => {
    const ro = new ResizeObserver(() => masse());
    const scroll = document.documentElement.style.overflow;
    const taste = (ev) => { if (ev.key === 'Escape') zu(null); };
    function zu(r) {
      ro.disconnect();
      removeEventListener('keydown', taste);
      document.documentElement.style.overflow = scroll;
      box.remove();
      ja(r);
    }
    bAb.addEventListener('click', () => zu(null));
    bOk.addEventListener('click', () => {
      const anders = weg.size || ebenen.some((e) => e.gefaerbt) || ebenen.some((e) => e.neu && e.neu.some((v, i) => Math.abs(v - e.m[i]) > 1e-6));
      zu(anders ? ebenen.filter((e) => !weg.has(e)) : null);
    });
    addEventListener('keydown', taste);
    document.documentElement.style.overflow = 'hidden';
    document.body.append(box);
    ro.observe(flaeche);
    zeige(seite);
  });
}
