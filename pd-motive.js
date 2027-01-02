// Jedes Motiv einzeln: ein fertiges Bild in seine Motive zerlegen und das gemeinte Motiv finden.
// Nur Textauswertung und Pixelrechnung (ohne Browser testbar).
import { auftraege, ohneAermel } from './pd-wunsch.js?v=63';
import { flaechen, dicker, istAlles } from './pd-masse.js?v=63';
import { nomen, gemeinsam, nurBezug, ebenenWorte } from './pd-erhalt.js?v=63';

// Hauptwort eines Auftrags: "Ein Löwe mit Krone" → Löwe (wer "Löwe" sagt, meint das ganze Motiv; "Krone" nur ein Teil)
export function kopfWorte(text) {
  const teile = String(text || '').split(/\s+(mit|und|sowie|auf|in|im|vor|unter|über|neben)\s+|,\s*/i);
  let kopf = null;
  for (let i = 0; i < teile.length; i += 2) {
    const n = nomen(teile[i]);
    if (!n.length) continue;
    if (!kopf) kopf = n;
    else if (/^(und|sowie)$/i.test(teile[i - 1] || '') && /^(?:ein|eine|einen|zwei|drei|den|die|das|der)\s/i.test(teile[i])) return []; // zwei Motive
  }
  return kopf || [];
}

// Worte für die Motive einer Seite ('front' / 'back'). anzahl = so viele einzelne Motive liegen dort
export function seitenWorte(wunsch, seite, anzahl) {
  const a = auftraege(ohneAermel(wunsch)).filter((x) => (!x.orte.some((o) => o === 'front' || o === 'back') || x.orte.includes(seite)) && nomen(x.text).length);
  const text = a.map((x) => x.text).join('. ');
  return { text, worte: ebenenWorte(text), kopf: a.length === 1 && anzahl === 1 ? kopfWorte(a[0].text) : [], unsicher: anzahl > 1 };
}

// Haarlinien quer über das Teil (die KI trifft Kanten oft um 1–2 Pixel nicht) sind kein Motiv: durchsichtig machen. Ändert d.
// innen (Uint8, 1 = im Zuschnitt): Auch was überwiegend ausserhalb liegt (Rahmen, grauer Halsausschnitt), fällt weg – sonst
// käme es beim Verschieben zum Vorschein.
export function ohneHaare(d, w, h, innen = null) {
  const m = new Uint8Array(w * h);
  for (let p = 0; p < m.length; p++) if (d[p * 4 + 3] > (innen ? 24 : 8)) m[p] = 1;
  const { lab, boxen } = flaechen(m, w, h);
  const drin = new Int32Array(boxen.length);
  if (innen) for (let p = 0; p < m.length; p++) { if (!m[p]) { if (!innen[p]) d[p * 4 + 3] = 0; } else if (innen[p]) drin[lab[p]]++; }
  const haar = boxen.map((b) => !!b && Math.min(b.x1 - b.x0, b.y1 - b.y0) < 4 && (Math.max(b.x1 - b.x0, b.y1 - b.y0) > 60 || b.n < 12));
  if (innen) boxen.forEach((b, i) => { if (b && drin[i] < b.n * 0.5) haar[i] = true; });
  for (let p = 0; p < m.length; p++) if (lab[p] && haar[lab[p]]) d[p * 4 + 3] = 0;
  return d;
}

// Deckkraft-Feld (RGBA) → einzelne Motive je Seite: [{ seite, pixel: Uint8Array-Maske, n }]
// Was nah beisammen liegt (Buchstaben, Spritzer), gehört zusammen.
export function einzelneMotive(d, w, h, rects, namen = ['front', 'back']) {
  const out = [];
  rects.forEach((R, s) => {
    const m = new Uint8Array(w * h);
    let da = 0;
    for (let y = Math.max(0, R.y); y < Math.min(h, R.y + R.h); y++) for (let x = Math.max(0, R.x); x < Math.min(w, R.x + R.w); x++) { const p = y * w + x; if (d[p * 4 + 3] > 40) { m[p] = 1; da++; } }
    if (da < 60) return;
    const { lab, boxen } = flaechen(dicker(m, w, h, 9), w, h);
    const g = boxen.map((b, i) => (b ? { id: i, x0: b.x0, x1: b.x1, y0: b.y0, y1: b.y1, n: 0 } : null));
    for (let p = 0; p < m.length; p++) if (m[p]) g[lab[p]].n++;
    for (const b of g) if (b) { b.x0 += 9; b.x1 -= 9; b.y0 += 9; b.y1 -= 9; if (Math.min(b.x1 - b.x0, b.y1 - b.y0) < 3) b.n = 0; } // Haarlinien am Rand sind kein Motiv
    let liste = g.filter((b) => b && b.n > 0).sort((a, b) => b.n - a.n);
    if (!liste.length) return;
    // Wörter und Zahlen einer Zeile ("MAX 10") gehören zusammen
    const zeile = new Map();
    const chef = (i) => { while (zeile.has(i)) i = zeile.get(i); return i; };
    for (const a of liste) for (const b of liste) {
      if (a === b || a.x0 > b.x0 || chef(a.id) === chef(b.id)) continue;
      const ha = a.y1 - a.y0;
      const hb = b.y1 - b.y0;
      const hoch = Math.max(ha, hb);
      const deckt = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
      if (hoch < 150 && Math.min(ha, hb) > hoch * 0.6 && deckt > hoch * 0.6 && b.x0 - a.x1 < hoch * 0.8 && (b.x1 - b.x0 > hoch * 1.3 || a.x1 - a.x0 > hoch * 1.3)) zeile.set(chef(b.id), chef(a.id));
    }
    for (let p = 0; p < m.length; p++) if (lab[p] && zeile.has(lab[p])) lab[p] = chef(lab[p]);
    for (const b of liste) if (zeile.has(b.id)) { const c = g[chef(b.id)]; c.n += b.n; b.n = 0; c.x0 = Math.min(c.x0, b.x0); c.x1 = Math.max(c.x1, b.x1); c.y0 = Math.min(c.y0, b.y0); c.y1 = Math.max(c.y1, b.y1); }
    liste = liste.filter((b) => b.n > 0).sort((a, b) => b.n - a.n);
    const ziel = new Map(liste.map((b) => [b.id, b.id]));
    const gross = liste.filter((b) => b.n >= Math.min(liste[0].n, Math.max(350, liste[0].n * 0.008)));
    if (gross.length > 10) { for (const b of liste) ziel.set(b.id, liste[0].id); liste = [liste[0]]; } // Streumuster: bleibt zusammen
    else {
      for (const b of liste) if (!gross.includes(b)) {
        const weit = (q) => Math.hypot(Math.max(0, q.x0 - b.x1, b.x0 - q.x1), Math.max(0, q.y0 - b.y1, b.y0 - q.y1));
        ziel.set(b.id, gross.reduce((best, q) => (weit(q) < weit(best) ? q : best)).id);
      }
      liste = gross;
    }
    for (const b of liste) {
      const maske = new Uint8Array(w * h);
      let n = 0;
      for (let y = Math.max(0, R.y); y < Math.min(h, R.y + R.h); y++) for (let x = Math.max(0, R.x); x < Math.min(w, R.x + R.w); x++) {
        const p = y * w + x;
        if (d[p * 4 + 3] && lab[p] && ziel.get(lab[p]) === b.id) { maske[p] = 1; n++; }
      }
      out.push({ seite: namen[s], maske, n });
    }
  });
  return out;
}

// Welche Ebenen sind gemeint? → { nr: [Nummern], ganz } ganz=false: nur ein Teil davon ("die Krone"),
// { unsicher: [Nummern] } wenn mehrere Motive infrage kommen und nur das Bild entscheiden kann, sonst null
export function gemeint(text, ebenen, { zuletzt = -1, seiten = [], alles = false } = {}) {
  const ok = ebenen.map((e, i) => i).filter((i) => !ebenen[i].voll && (!seiten.length || !ebenen[i].seite || seiten.includes(ebenen[i].seite)));
  const bewegbar = ok.filter((i) => !ebenen[i].ring);
  const wort = nomen(text);
  if (!alles && (!text || nurBezug(text)) && ebenen[zuletzt]) {
    const g = ebenen[zuletzt].gruppe;
    const nr = ok.filter((i) => i === zuletzt || (g && ebenen[i].gruppe === g));
    if (nr.length) return { nr, ganz: true };
  }
  if (alles || !text || nurBezug(text) || istAlles(text)) return ok.length ? { nr: bewegbar.length ? bewegbar : ok, ganz: true } : null;
  const kopf = ok.filter((i) => gemeinsam(wort, ebenen[i].kopf || []).length);
  if (kopf.length) return { nr: kopf, ganz: true };
  const sicher = ok.filter((i) => !ebenen[i].unsicher && gemeinsam(wort, ebenen[i].worte).length);
  const unsicher = ok.filter((i) => ebenen[i].unsicher && gemeinsam(wort, ebenen[i].worte).length);
  if (sicher.length === 1 && !unsicher.length) return { nr: sicher, ganz: false };
  if (sicher.length + unsicher.length) return { unsicher: [...sicher, ...unsicher] };
  return null;
}
