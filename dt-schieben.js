// „Motive verschieben“: Vollbild, das Shirt liegt flach da. Motiv antippen, mit dem Finger ziehen, mit zwei Fingern oder dem
// Regler vergrössern. Alles ohne KI. Gibt die bewegten Ebenen zurück oder null bei „Abbrechen“.
import { schutzFilter } from './dt-schutz.js?v=69';
import { ARTEN, ladeArt, setzeText, rgb } from './dt-schriftart.js?v=69';
import { fingerBild, fingerFlaeche, fingerGrenze, schriftFarbe } from './dt-ai-real.js?v=69';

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
  const original = new Map(ebenen.filter((e) => e.neu).map((e) => [e, { quelle: e.quelle, schrift: e.schrift, orig: e.orig }])); // für „Zurück“
  const beweglich = (e) => !!e.neu && !weg.has(e);
  const start = new Map(ebenen.filter((e) => e.neu).map((e) => [e, [...e.m]]));
  const daten = new Map();
  const lies = (e) => { const c = e.quelle.bild; daten.set(e, c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data); };
  for (const e of start.keys()) lies(e);
  // ---------- Aussehen der Schrift ----------
  const hex = (c) => `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  const masse0 = new Map(); // Ebene → Höhe und Breite der Buchstaben vor dem Umstellen: Jede Schriftart wird etwa gleich gross
  const unruhig = ebenen.some((e) => e.voll);
  let auftrag = 0;
  async function gestalte(neu) {
    const e = wahl;
    if (!e?.schrift) return;
    const alt = e.schrift.stil || { art: '', fett: false, kursiv: false, rand: unruhig, farbe: '' };
    const stil = { ...alt, ...neu };
    const erster = e.schrift.erster ?? e.schrift.text; // so heisst der Text im Original der KI
    const wort = neu.art === '' ? erster : neu.text ?? e.schrift.text;
    delete stil.text;
    if (!('art' in neu) && !('farbe' in neu) && !stil.art) { stil.art = ARTEN[0].id; stil.fett = neu.fett ?? true; } // fett/kursiv/Rand brauchen eine Schriftart
    const orig = e.orig || { bild: e.quelle.bild, rand: e.schrift.rand || 0 };
    const nr = ++auftrag;
    let b;
    try {
      if (stil.art) b = await setzeText(wort, { ...stil, farbe: stil.farbe || hex(schriftFarbe(orig.bild).innen) }, grund);
      else if (stil.farbe) { const f = schriftFarbe(orig.bild, rgb(stil.farbe), grund); b = { bild: f.bild, rand: orig.rand + f.rand }; } else b = orig;
    } catch (err) { console.error(err); text.textContent = 'Diese Schriftart konnte nicht geladen werden. Bitte nochmals antippen.'; return; }
    if (nr !== auftrag || weg.has(e)) return; // inzwischen schon etwas anderes gewählt
    const q = e.quelle;
    const s = e.neu[0];
    const r0 = e.schrift.rand || 0;
    if (!masse0.has(e)) masse0.set(e, { w: (q.bild.width - 2 * r0) * s, h: (q.bild.height - 2 * r0) * s });
    const soll = masse0.get(e);
    const mi = mitteVon(e);
    const bw = b.bild.width - 2 * b.rand;
    const bh = b.bild.height - 2 * b.rand;
    let f = Math.min(Math.sqrt((soll.h / bh) * (soll.w / bw)), (soll.w * 1.12) / bw) || soll.h / bh;
    if ('text' in neu) f = soll.h / bh; // anderer Text: gleich hohe Buchstaben, darf länger oder kürzer werden
    e.orig = orig;
    e.schrift = { ...e.schrift, erster, text: wort, stil, rand: b.rand };
    e.quelle = { bild: b.bild, x: 0, y: 0 };
    e.gefaerbt = true;
    if ('text' in neu) masse0.set(e, { w: bw * f, h: bh * f });
    lies(e);
    const m = [f, 0, 0, f, mi[0] - (b.bild.width * f) / 2, mi[1] - (b.bild.height * f) / 2];
    // Breiter als vorher? So weit verkleinern, bis alles auf dem Shirt liegt
    const klein = mal([0.5, 0, 0, 0.5, mi[0] * 0.5, mi[1] * 0.5], m);
    e.neu = fingerGrenze(e, klein, m);
    zeigeFarbe();
    warne();
    male();
  }
  function zeigeFarbe() {
    const an = !!wahl?.schrift;
    const stil = wahl?.schrift?.stil || {};
    const mitText = an && !!wahl.schrift.text; // ohne bekannten Text keine andere Schriftart
    farbKnoepfe.forEach((b, i) => { b.disabled = !an; b.setAttribute('aria-pressed', String(an && stil.farbe === FARBEN[i][1])); });
    feld.disabled = !an;
    if (document.activeElement !== feld) feld.value = wahl?.schrift?.text || '';
    eigen.disabled = !an;
    eigene.classList.toggle('aus', !an);
    artKnoepfe.forEach((b) => { b.disabled = !mitText; b.setAttribute('aria-pressed', String(mitText && (stil.art || '') === b.dataset.art)); });
    for (const [b, k] of [[bFett, 'fett'], [bKursiv, 'kursiv'], [bRand, 'rand']]) { b.disabled = !mitText; b.setAttribute('aria-pressed', String(mitText && !!stil.art && !!stil[k])); }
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
  const gibtSchrift = ebenen.some((e) => e.schrift && e.neu);
  // Text
  const tz = el('label', 'textzeile', 'Text', box);
  tz.hidden = !gibtSchrift;
  const feld = el('input', '', '', tz);
  Object.assign(feld, { type: 'text', maxLength: 40, autocomplete: 'off', placeholder: 'Text eintippen', enterKeyHint: 'done' });
  feld.addEventListener('keydown', (ev) => { ev.stopPropagation(); if (ev.key === 'Enter') feld.blur(); });
  feld.addEventListener('change', async () => {
    const neu = feld.value.replace(/\s+/g, ' ').trim();
    if (!wahl?.schrift || !neu || neu === wahl.schrift.text) { feld.value = wahl?.schrift?.text || ''; return; }
    if (schutzFilter(neu).entfernt.length) { feld.value = wahl.schrift.text; text.textContent = 'Diesen geschützten Namen dürfen wir leider nicht drucken.'; return; }
    await gestalte({ text: neu });
  });
  // Schriftart
  const az = el('div', 'arten', '', box);
  az.hidden = !gibtSchrift;
  const artKnoepfe = [{ id: '', name: 'Original' }, ...ARTEN].map((a) => {
    const b = el('button', '', a.name, az);
    b.type = 'button';
    b.dataset.art = a.id;
    if (a.id && gibtSchrift) ladeArt(a.id, false).then((n) => { b.style.fontFamily = `"${n}"`; }, () => {});
    b.addEventListener('click', () => { b.scrollIntoView({ inline: 'center', block: 'nearest' }); gestalte({ art: a.id }); });
    return b;
  });
  // Farbe der Schrift
  const fz = el('div', 'farben', '', box);
  fz.hidden = !gibtSchrift;
  el('span', '', 'Farbe', fz);
  const fl = el('div', 'liste', '', fz);
  const farbKnoepfe = FARBEN.map(([name, hex]) => { const b = el('button', '', '', fl); b.type = 'button'; b.style.background = hex; b.title = name; b.setAttribute('aria-label', name); b.addEventListener('click', () => gestalte({ farbe: hex })); return b; });
  const eigene = el('label', 'eigene', '+', fl);
  eigene.title = 'Eigene Farbe';
  const eigen = el('input', '', '', eigene);
  Object.assign(eigen, { type: 'color', value: '#ff7a1a' });
  eigen.setAttribute('aria-label', 'Eigene Farbe');
  eigen.addEventListener('input', () => gestalte({ farbe: eigen.value }));
  // Werkzeuge: Zeichen mit kleinem Wort darunter
  const wz = el('div', 'werkzeuge', '', box);
  const werkzeug = (zeichen, name, klasse, nurText) => { const b = el('button', klasse, '', wz); b.type = 'button'; el('i', '', zeichen, b).setAttribute('aria-hidden', 'true'); el('small', '', name, b); b.hidden = nurText && !gibtSchrift; return b; };
  const bFett = werkzeug('F', 'Fett', 'fett', true);
  const bKursiv = werkzeug('K', 'Kursiv', 'kursiv', true);
  const bRand = werkzeug('A', 'Rand', 'rand', true);
  const bLinks = werkzeug('⇤', 'Links');
  const bMitte = werkzeug('↔', 'Mitte');
  const bRechts = werkzeug('⇥', 'Rechts');
  const bWeg = werkzeug('✕', 'Löschen');
  const bZurueck = werkzeug('↺', 'Zurück');
  for (const [b, k] of [[bFett, 'fett'], [bKursiv, 'kursiv'], [bRand, 'rand']]) b.addEventListener('click', () => gestalte({ [k]: b.getAttribute('aria-pressed') !== 'true' }));
  const unten = el('div', 'unten', '', box);
  const bAb = el('button', '', 'Abbrechen', unten);
  const bOk = el('button', 'fertig', 'Fertig', unten);
  for (const b of [bAb, bOk]) b.type = 'button';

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
    text.classList.remove('warnung');
    regler.value = 100;
    regelStart = null;
    for (const b of [bLinks, bMitte, bRechts, bWeg, regler]) b.disabled = !e;
    zeigeFarbe();
    const n = ebenen.filter((x) => beweglich(x) && x.seite === seite).length;
    text.textContent = e?.schrift && !e.schrift.text ? 'Für eine andere Schriftart tippen Sie den Text bitte einmal ins Feld „Text“.' : e ? 'Mit dem Finger ziehen. Zwei Finger machen es grösser oder kleiner.' : n ? (nurSchrift ? 'Tippen Sie die Schrift an, die Sie bearbeiten möchten.' : 'Tippen Sie das Motiv an, das Sie verschieben möchten.') : 'Auf dieser Seite gibt es nichts zu verschieben.';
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
    if (F.leiste) {
      const { x0, y0, x1, y1, zip } = F.leiste;
      ctx.fillStyle = design.trim || design.background || `rgb(${grund.join(',')})`;
      ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
      ctx.strokeStyle = '#ffffff90';
      ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
      if (zip) { ctx.beginPath(); ctx.moveTo((x0 + x1) / 2, y0); ctx.lineTo((x0 + x1) / 2, y1); ctx.stroke(); } else for (const t of [0.19, 0.47, 0.76]) { ctx.beginPath(); ctx.arc((x0 + x1) / 2, y0 + (y1 - y0) * t, (x1 - x0) * 0.17, 0, 2 * Math.PI); ctx.fillStyle = '#f4f4f4'; ctx.fill(); }
    }
    ctx.restore();
    ctx.strokeStyle = '#ffffff70';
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
  // Liegt Schrift unter der Knopfleiste oder dem Reissverschluss, sieht man sie dort nicht
  const unterLeiste = (e, m = e.neu) => {
    if (!F.leiste || !e.schrift) return 0;
    const q = e.quelle;
    const a = punkt(m, [q.x, q.y]);
    const b = punkt(m, [q.x + q.bild.width, q.y + q.bild.height]);
    return a[0] < F.leiste.x1 && b[0] > F.leiste.x0 && a[1] < F.leiste.y1 && b[1] > F.leiste.y0 ? F.leiste.y1 - a[1] : 0;
  };
  const warne = () => { const w = !!wahl && unterLeiste(wahl) > 0; text.classList.toggle('warnung', w); if (w) text.textContent = F.leiste.zip ? 'Achtung: Ein Teil liegt unter dem Reissverschluss. Bitte daneben oder darunter schieben.' : 'Achtung: Ein Teil liegt unter der Knopfleiste. Bitte daneben oder darunter schieben.'; };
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
    if (Math.abs(m[0] - alt[0]) > 1e-6) masse0.delete(e); // von Hand vergrössert: gilt ab jetzt als neue Grösse
    const gebremst = m.some((v, i) => Math.abs(v - neu[i]) > (i < 4 ? 0.005 : 2));
    e.neu = m;
    const px = F.pxProMm * 10;
    const s = start.get(e);
    const q0 = original.get(e).quelle; // nach anderem Text oder anderer Schriftart ist das Bild anders gross: Ausgangslage am Original messen
    const a = punkt(s, [q0.x + q0.bild.width / 2, q0.y + q0.bild.height / 2]);
    const b = mitteVon(e);
    const cm = (v) => String(Math.round(Math.abs(v / px) * 10) / 10).replace('.', ',');
    const teile = [];
    if (Math.abs(b[0] - a[0]) > px * 0.1) teile.push(`${cm(b[0] - a[0])} cm nach ${b[0] > a[0] ? 'rechts' : 'links'}`);
    if (Math.abs(b[1] - a[1]) > px * 0.1) teile.push(`${cm(b[1] - a[1])} cm nach ${b[1] > a[1] ? 'unten' : 'oben'}`);
    const f = m[0] / s[0];
    if (Math.abs(f - 1) > 0.02 && !e.gefaerbt) teile.push(`${Math.round(Math.abs(f - 1) * 100)} % ${f > 1 ? 'grösser' : 'kleiner'}`);
    text.textContent = `${teile.join(', ') || 'Ausgangslage'}${gebremst ? '. Mehr geht nicht, sonst wird es am Rand abgeschnitten.' : ''}`;
    warne();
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
  // Ausrichten auf dem Shirt: ganz links, Mitte, ganz rechts (so weit, wie nichts abgeschnitten wird)
  const richte = (ort) => {
    if (!wahl) return;
    const alt = [...wahl.neu];
    const zur = (x, von) => mal([1, 0, 0, 1, x - mitteVon(wahl)[0], 0], von);
    const mx = F.R.x + F.R.w / 2;
    wahl.neu = fingerGrenze(wahl, alt, zur(mx, alt));
    if (ort) { const von = [...wahl.neu]; wahl.neu = fingerGrenze(wahl, von, zur(ort < 0 ? F.R.x : F.R.x + F.R.w, von)); }
    text.textContent = ort ? (ort < 0 ? 'Ganz links' : 'Ganz rechts') : 'Zentriert';
    const tiefer = ort ? 0 : unterLeiste(wahl); // in der Mitte: unter die Knopfleiste rücken
    if (tiefer) { const von = [...wahl.neu]; wahl.neu = fingerGrenze(wahl, von, mal([1, 0, 0, 1, 0, tiefer + F.pxProMm * 15], von)); }
    warne();
    male();
  };
  bLinks.addEventListener('click', () => richte(-1));
  bMitte.addEventListener('click', () => richte(0));
  bRechts.addEventListener('click', () => richte(1));
  bWeg.addEventListener('click', () => { if (!wahl) return; weg.add(wahl); waehle(null); text.textContent = 'Gelöscht. Mit „Zurück“ kommt es zurück.'; });
  bZurueck.addEventListener('click', () => { for (const e of ebenen) if (e.neu && e.seite === seite) { e.neu = [...start.get(e)]; if (e.gefaerbt) { Object.assign(e, original.get(e)); delete e.gefaerbt; masse0.delete(e); lies(e); } weg.delete(e); } waehle(null); });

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
