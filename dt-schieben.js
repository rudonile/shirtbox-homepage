// „Motive verschieben“: Vollbild, das Shirt liegt flach da. Motiv antippen, mit dem Finger ziehen, mit zwei Fingern oder dem
// Regler vergrössern. Alles ohne KI. Gibt die bewegten Ebenen zurück oder null bei „Abbrechen“.
import { aermelEbenen, fingerBild, fingerFlaeche, fingerGrenze } from './dt-ai-real.js?v=73';

const { W, H, mal, mitQuelle } = fingerBild;
const el = (tag, klasse, text, eltern) => { const x = document.createElement(tag); if (klasse) x.className = klasse; if (text) x.textContent = text; eltern?.append(x); return x; };
const umkehr = (m) => { const d = m[0] * m[3] - m[1] * m[2]; return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d]; };
const punkt = (m, [x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

// nurSchrift = nur Schriftzüge sind beweglich, mit vier einfachen Knöpfen. nummer = diese Ebene ist schon gewählt
export function schiebeFenster(design, { nurSchrift = false, nummer = -1 } = {}) {
  const fest = (e) => e.voll || e.ring || !e.seite || (nurSchrift && !e.schrift);
  const grund = design.ai.grund;
  const ebenen = [...design.ai.ebenen, ...aermelEbenen(design)].map((e) => (fest(e) ? { ...e } : mitQuelle(e))).map((e) => (e.quelle && !fest(e) ? { ...e, neu: [...e.m] } : e));
  const weg = new Set();
  const beweglich = (e) => !!e.neu && !weg.has(e);
  const start = new Map(ebenen.filter((e) => e.neu).map((e) => [e, [...e.m]]));
  const daten = new Map();
  const lies = (e) => { const c = e.quelle.bild; daten.set(e, c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data); };
  for (const e of start.keys()) lies(e);
  const box = el('div', 'schiebeFenster');
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.setAttribute('aria-label', nurSchrift ? 'Schrift verschieben' : 'Motive verschieben');
  const oben = el('div', 'oben', '', box);
  const seiten = [['front', 'Vorne'], ['back', 'Hinten'], ['sleeve_l', 'Linker Ärmel'], ['sleeve_r', 'Rechter Ärmel']].filter(([id]) => !/^sleeve/.test(id) || ebenen.some((e) => e.seite === id)).map(([id, name]) => { const b = el('button', '', name, oben); b.type = 'button'; b.dataset.seite = id; b.addEventListener('click', () => zeige(id)); return b; });
  const text = el('p', 'text', '', box);
  text.setAttribute('aria-live', 'polite');
  const flaeche = el('div', 'flaeche', '', box);
  const c = el('canvas', '', '', flaeche);
  const ctx = c.getContext('2d');
  const gr = el('label', 'groesse', 'Grösse', box);
  const regler = el('input', '', '', gr);
  Object.assign(regler, { type: 'range', min: 20, max: 300, value: 100 });
  // Werkzeuge: Zeichen mit kleinem Wort darunter
  const wz = el('div', 'werkzeuge', '', box);
  const werkzeug = (zeichen, name) => { const b = el('button', '', '', wz); b.type = 'button'; el('i', '', zeichen, b).setAttribute('aria-hidden', 'true'); el('small', '', name, b); return b; };
  // Schrift: Finger oder Maus macht alles, diese vier Knöpfe helfen beim Feinschliff
  const einfach = [['−', 'Kleiner'], ['+', 'Grösser'], ['↻', 'Drehen'], ['↔', 'Gerade, Mitte']].map(([z, n]) => werkzeug(z, n));
  const bLinks = werkzeug('⇤', 'Links');
  const bMitte = werkzeug('↔', 'Mitte');
  const bRechts = werkzeug('⇥', 'Rechts');
  const bWeg = werkzeug('✕', 'Löschen');
  const bZurueck = werkzeug('↺', 'Zurück');
  for (const b of einfach) b.hidden = !nurSchrift;
  for (const b of [bLinks, bMitte, bRechts, bWeg, bZurueck, gr]) b.hidden = nurSchrift;
  wz.classList.toggle('einfach', nurSchrift);
  const unten = el('div', 'unten', '', box);
  const bAb = el('button', '', 'Abbrechen', unten);
  const bOk = el('button', 'fertig', 'Fertig', unten);
  for (const b of [bAb, bOk]) b.type = 'button';

  let seite = ebenen[nummer]?.neu ? ebenen[nummer].seite : ebenen.some((e) => e.neu && e.seite === 'front') ? 'front' : 'back';
  let wahl = null;
  let F = null; // Fläche der Seite
  let sicht = [1, 0, 0, 1, 0, 0]; // Vorlagenbild → Bildschirm
  let regelStart = null;

  function zeige(id) {
    seite = id;
    F = fingerFlaeche(id, !!design.ai.rf);
    const da = ebenen.filter((e) => beweglich(e) && e.seite === id);
    waehle(da.includes(ebenen[nummer]) ? ebenen[nummer] : da.length === 1 ? da[0] : null);
    masse();
  }
  function waehle(e) {
    wahl = e;
    text.classList.remove('warnung');
    regler.value = 100;
    regelStart = null;
    for (const b of [...einfach, bLinks, bMitte, bRechts, bWeg, regler]) b.disabled = !e;
    const n = ebenen.filter((x) => beweglich(x) && x.seite === seite).length;
    text.textContent = e ? nurSchrift ? 'Schrift ziehen = verschieben. Punkt ↻ = drehen, Punkt ⤡ = Grösse. Oder mit zwei Fingern.' : 'Mit dem Finger ziehen. Zwei Finger machen es grösser oder kleiner.' : n ? (nurSchrift ? 'Tippen Sie die Schrift an, die Sie verschieben möchten.' : 'Tippen Sie das Motiv an, das Sie verschieben möchten.') : 'Auf dieser Seite gibt es nichts zu verschieben.';
    for (const b of seiten) b.setAttribute('aria-pressed', String(b.dataset.seite === seite));
    male();
  }
  function masse() {
    const r = flaeche.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const d = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.round(r.width * d);
    c.height = Math.round(r.height * d);
    const s = Math.min(c.width / (F.R.w * (F.aermel ? 1.06 : 1.34)), c.height / (F.R.h * 1.02));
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
    const [sl, sr, ul, ur] = F.aermel ? [] : ['shoulderL', 'shoulderR', 'underL', 'underR'].map((k) => F.umriss[F.lm[k]]);
    for (const [s, u] of F.aermel ? [] : [[sl, ul], [sr, ur]]) {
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
    if (F.aermel) ctx.drawImage(design.ai.sleeves, 0, 0, W, H);
    for (const e of ebenen) {
      if (weg.has(e)) continue;
      if (!e.neu) { if (!F.aermel) ctx.drawImage(e.bild, 0, 0, W, H); continue; }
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
      // Hilfslinie, solange die Schrift genau in der Mitte liegt
      if (finger.size && Math.abs(mitteVon(wahl)[0] - F.R.x - F.R.w / 2) < 0.5) { ctx.beginPath(); ctx.moveTo(F.R.x + F.R.w / 2, F.R.y); ctx.lineTo(F.R.x + F.R.w / 2, F.R.y + F.R.h); ctx.lineWidth = 1.5 / sicht[0]; ctx.strokeStyle = '#4ade80'; ctx.stroke(); }
      for (const g of griffe()) {
        ctx.beginPath();
        ctx.arc(...g.p, g.r, 0, 2 * Math.PI);
        ctx.fillStyle = '#ff7a1a';
        ctx.fill();
        ctx.lineWidth = 2 / sicht[0];
        ctx.strokeStyle = '#fff';
        ctx.stroke();
        ctx.fillStyle = '#fff';
        ctx.font = `800 ${g.r * 1.3}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(g.zeichen, g.p[0], g.p[1] + g.r * 0.08);
      }
    }
  }
  // Zwei runde Punkte am Rahmen der Schrift: links unten drehen, rechts unten Grösse
  function griffe() {
    if (!wahl?.schrift) return [];
    const q = wahl.quelle;
    const r = (17 * c.width) / (c.clientWidth || c.width) / sicht[0];
    const s = Math.hypot(wahl.neu[0], wahl.neu[1]);
    const l = (r * 1.15) / s;
    const halten = ([x, y]) => { const [x0, y0] = punkt(umkehr(sicht), [0, 0]); const [x1, y1] = punkt(umkehr(sicht), [c.width, c.height]); return [Math.max(x0 + r, Math.min(x1 - r, x)), Math.max(y0 + r, Math.min(y1 - r, y))]; };
    return [['drehen', '↻', q.x - l], ['groesse', '⤡', q.x + q.bild.width + l]].map(([art, zeichen, x]) => ({ art, zeichen, r, p: halten(punkt(wahl.neu, [x, q.y + q.bild.height + l])) }));
  }
  const winkel = (m) => Math.atan2(m[1], m[0]);
  const drehe = (m, w, [x, y]) => { const co = Math.cos(w); const si = Math.sin(w); return mal([co, si, -si, co, x - co * x + si * y, y - si * x - co * y], m); };
  // Fast gerade? Dann genau gerade (0, 90, 180, 270 Grad)
  const raste = (m, mi) => { const w = winkel(m); const z = Math.round(w / (Math.PI / 2)) * (Math.PI / 2); return Math.abs(w - z) < 0.08 ? drehe(m, z - w, mi) : m; };
  const mitteVon = (e) => punkt(e.neu, [e.quelle.x + e.quelle.bild.width / 2, e.quelle.y + e.quelle.bild.height / 2]);
  // Liegt Schrift unter der Knopfleiste oder dem Reissverschluss, sieht man sie dort nicht
  const unterLeiste = (e, m = e.neu) => {
    if (!F.leiste || !e.schrift) return 0;
    const q = e.quelle;
    const e4 = [[q.x, q.y], [q.x + q.bild.width, q.y], [q.x, q.y + q.bild.height], [q.x + q.bild.width, q.y + q.bild.height]].map((p) => punkt(m, p));
    const a = [Math.min(...e4.map((p) => p[0])), Math.min(...e4.map((p) => p[1]))];
    const b = [Math.max(...e4.map((p) => p[0])), Math.max(...e4.map((p) => p[1]))];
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
        if (X >= 0 && Y >= 0 && X < bild.width && Y < bild.height && d[(Y * bild.width + X) * 4 + 3] > (e.schrift ? 20 : 60)) return e;
      }
    }
    return null;
  }
  const finger = new Map();
  let griff = null; // Lage beim Anfassen
  const wo = (ev) => { const r = c.getBoundingClientRect(); return punkt(umkehr(sicht), [((ev.clientX - r.left) * c.width) / r.width, ((ev.clientY - r.top) * c.height) / r.height]); };
  let zug = ''; // '' = verschieben, 'drehen' oder 'groesse' an den runden Punkten
  const greife = () => { griff = wahl ? { m: [...wahl.neu], mi: mitteVon(wahl), p: [...finger.values()].map((p) => [...p]) } : null; };
  c.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    c.setPointerCapture?.(ev.pointerId);
    const p = wo(ev);
    if (!finger.size) { zug = griffe().find((g) => Math.hypot(g.p[0] - p[0], g.p[1] - p[1]) < g.r * 1.5)?.art || ''; if (zug) start.set(c, [...wahl.neu]); }
    if (!finger.size && !zug) { const e = unter(p); if (e !== wahl) waehle(e); if (e) start.set(c, [...e.neu]); }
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
      const wi = (u, v) => Math.atan2(v[1] - u[1], v[0] - u[0]);
      const w = wahl.schrift ? wi(p[0], p[1]) - wi(griff.p[0], griff.p[1]) : 0;
      wahl.neu = mal([1, 0, 0, 1, b[0] - a[0], b[1] - a[1]], skaliere(drehe(griff.m, w, a), f, a));
      if (wahl.schrift) wahl.neu = raste(wahl.neu, mitteVon(wahl));
    } else if (p.length === 1 && zug) {
      const ab = (q) => [q[0] - griff.mi[0], q[1] - griff.mi[1]];
      const [u, v] = [ab(griff.p[0]), ab(p[0])];
      if (zug === 'groesse') wahl.neu = skaliere(griff.m, Math.max(0.15, Math.min(6, Math.hypot(...v) / (Math.hypot(...u) || 1))), griff.mi);
      else wahl.neu = raste(drehe(griff.m, Math.atan2(v[1], v[0]) - Math.atan2(u[1], u[0]), griff.mi), griff.mi);
    } else if (p.length === 1) wahl.neu = mal([1, 0, 0, 1, p[0][0] - griff.p[0][0], p[0][1] - griff.p[0][1]], griff.m);
    // Beim Verschieben rastet die Schrift in der Mitte ein
    if (p.length === 1 && !zug && wahl.schrift) { const x = F.R.x + F.R.w / 2 - mitteVon(wahl)[0]; if (Math.abs(x) < (7 * c.width) / c.clientWidth / sicht[0]) wahl.neu = mal([1, 0, 0, 1, x, 0], wahl.neu); }
    male();
  });
  const los = (ev) => {
    if (!finger.delete(ev.pointerId)) return;
    if (finger.size) return greife();
    if (wahl && griff) { setze(wahl, start.get(c) || griff.m, wahl.neu); regler.value = 100; regelStart = null; }
    griff = null;
    zug = '';
    male();
  };
  c.addEventListener('pointerup', los);
  c.addEventListener('pointercancel', los);

  function setze(e, alt, neu) {
    const m = fingerGrenze(e, alt, neu);
    const gebremst = m.some((v, i) => Math.abs(v - neu[i]) > (i < 4 ? 0.005 : 2));
    e.neu = m;
    const px = F.pxProMm * 10;
    const s = start.get(e);
    const q0 = e.quelle;
    const a = punkt(s, [q0.x + q0.bild.width / 2, q0.y + q0.bild.height / 2]);
    const b = mitteVon(e);
    const cm = (v) => String(Math.round(Math.abs(v / px) * 10) / 10).replace('.', ',');
    const teile = [];
    if (Math.abs(b[0] - a[0]) > px * 0.1) teile.push(`${cm(b[0] - a[0])} cm nach ${b[0] > a[0] ? 'rechts' : 'links'}`);
    if (Math.abs(b[1] - a[1]) > px * 0.1) teile.push(`${cm(b[1] - a[1])} cm nach ${b[1] > a[1] ? 'unten' : 'oben'}`);
    const f = Math.hypot(m[0], m[1]) / Math.hypot(s[0], s[1]);
    const grad = Math.round((winkel(m) * 180) / Math.PI);
    if (grad) teile.push(`${Math.abs(grad)}° nach ${grad > 0 ? 'rechts' : 'links'} gedreht`);
    if (Math.abs(f - 1) > 0.02) teile.push(`${Math.round(Math.abs(f - 1) * 100)} % ${f > 1 ? 'grösser' : 'kleiner'}`);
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
  const dreheUm = () => { if (wahl) { const mi = mitteVon(wahl); setze(wahl, [...wahl.neu], raste(drehe(wahl.neu, Math.PI / 12, mi), mi)); } };
  const geradeMitte = () => { if (!wahl) return; const mi = mitteVon(wahl); const g = drehe(wahl.neu, -winkel(wahl.neu), mi); setze(wahl, [...wahl.neu], mal([1, 0, 0, 1, F.R.x + F.R.w / 2 - mi[0], 0], g)); };
  const groesser = (f) => () => { if (wahl) setze(wahl, [...wahl.neu], skaliere(wahl.neu, f, mitteVon(wahl))); };
  [groesser(1 / 1.1), groesser(1.1), dreheUm, geradeMitte].forEach((tun, i) => einfach[i].addEventListener('click', tun));
  bLinks.addEventListener('click', () => richte(-1));
  bMitte.addEventListener('click', () => richte(0));
  bRechts.addEventListener('click', () => richte(1));
  bWeg.addEventListener('click', () => { if (!wahl) return; weg.add(wahl); waehle(null); text.textContent = 'Gelöscht. Mit „Zurück“ kommt es zurück.'; });
  bZurueck.addEventListener('click', () => { for (const e of ebenen) if (e.neu && e.seite === seite) { e.neu = [...start.get(e)]; weg.delete(e); } waehle(null); });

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
      const anders = weg.size || ebenen.some((e) => e.neu && e.neu.some((v, i) => Math.abs(v - e.m[i]) > 1e-6));
      zu(anders ? ebenen.filter((e) => !weg.has(e)) : null);
    });
    addEventListener('keydown', taste);
    document.documentElement.style.overflow = 'hidden';
    document.body.append(box);
    ro.observe(flaeche);
    zeige(seite);
  });
}
