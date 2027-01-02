// Motiv rund um den Hals ("Schlange rund um den Hals").
// Vorder- und Rückenteil sind zwei getrennte Schnittteile. Malt die KI dort direkt, entsteht vorne eine halbe Schlange und
// hinten eine andere. Deshalb malt sie hier EINEN geschlossenen Ring (Hals von oben gesehen), und das Programm legt ihn
// entlang der Halsnaht auf beide Teile: An den Schulternähten treffen sich genau dieselben Bildpunkte.
// Nur Textauswertung und Pixelrechnung (ohne Browser testbar).
import { auftraege } from './dt-wunsch.js?v=73';
import { nomen } from './dt-erhalt.js?v=73';

// ---------- Text ----------
const ORT = '(?:hals(?:ausschnitt|bündchen)?|nacken|kragen|ausschnitt)(?![\\wäöüß])';
const UM = new RegExp(`(?:^|\\s)(?:um|rundum|entlang)\\s+(?:(?:den|dem|des|vom|am|ganzen|gesamten|mein\\w*)\\s+)*${ORT}`, 'i');
const RUND = /rund\s*(?:her)?um|rings\s*(?:her)?um|umlaufend|einmal herum|ganz herum|geschlungen|gewickelt/i;
const AM = new RegExp(`(?:^|\\s)(?:am|beim|an\\s+den|an\\s+dem)\\s+${ORT}`, 'i');
const WEG = /weg(?:\s|$|[.,!])|entfern|lösch|(?:^|\s)ohne\s|(?:^|\s)kein|statt\s+(?:rund|um)/i;
// "Löwe mit einer Kette um den Hals": gemeint ist der Hals des Löwen, nicht der des Shirts
const SCHMUCK = /^(?:\S+\s+)?(?:hals)?(?:schal|kette|band|halsband|tuch|halstuch|krawatte|medaille|glocke|fliege)\w*/i;
const halsDing = (t) => t.replace(new RegExp(`${UM.source}|${AM.source}`, 'gi'), ' ').replace(/rund\w*|rings\w*|umlaufend\w*|herum|geschlungen\w*|gewickelt\w*|geschlossen\w*|liegt|liegen|geht|gehen|windet|schlängelt|läuft|hängt|kragen|hals/gi, ' ');

export function halsRing(text) {
  const t = String(text || '').trim();
  if (!(UM.test(t) || (RUND.test(t) && AM.test(t))) || WEG.test(t)) return false;
  if (!nomen(halsDing(t)).length) return false; // "Kragen rundherum rot"
  if (new RegExp(`${ORT}\\s+(?:vom|von|des|der|dem)\\s`, 'i').test(t)) return false; // "um den Hals vom Löwen"
  if (/(?:^|\s)(?:trägt|hat|haben|bekommt|gib|gibt?)(?:\s|$)/i.test(t)) return false;
  if (/(?:^|\s)(?:dem|beim)\s+(?!hals|kragen|nacken|shirt|polo|t-shirt|ausschnitt)[a-zäöüß]+/i.test(t)) return false;
  const mit = t.match(/^(.*?)\s+mit\s+(.*)$/i);
  if (mit && nomen(mit[1]).length && !UM.test(mit[1]) && (/^eine[rmn]?\s/i.test(mit[2]) || SCHMUCK.test(mit[2]))) return false;
  return true;
}

// Ganzen Wunsch trennen: { ringe: [Text …], rest: übriger Wunsch }
export function halsTeile(wunsch) {
  const ringe = [];
  const rest = [];
  for (const a of auftraege(wunsch)) {
    if (!halsRing(a.text)) { rest.push(a.text); continue; }
    // "vorne ein Löwe und eine Schlange rund um den Hals": nur das letzte Stück gehört um den Hals
    const und = a.text.match(/^(.+)\s+(?:und|sowie)\s+(.+)$/i);
    if (und && nomen(und[1]).length && !UM.test(und[1]) && halsRing(und[2])) { rest.push(und[1]); ringe.push(und[2]); continue; }
    // "Schwarzes Shirt mit einer Schlange rund um den Hals"
    const m = a.text.match(/^(.*?)\s+(?:mit|und)\s+(.+)$/i);
    if (m && !nomen(m[1]).length && halsRing(m[2])) { rest.push(m[1]); ringe.push(m[2]); } else ringe.push(a.text);
  }
  return { ringe, rest: ringe.length ? rest.join('. ') : String(wunsch || '') };
}

// ---------- Vorlage für die KI: Hals von oben, vorne = unten ----------
export const RING = { cx: 768, cy: 512, loch: 200, aussen: 480 };

// Malbereich prüfen: Wie viel vom Kreis ist gefüllt, und wo liegt der Ring? a: Uint8 Deckkraft (RGBA-Feld)
export function ringMessen(d, w, h, felder = 72) {
  const voll = new Uint32Array(felder);
  const radien = new Uint32Array(RING.aussen + 40);
  let n = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (d[(y * w + x) * 4 + 3] < 110) continue;
    const r = Math.hypot(x - RING.cx, y - RING.cy);
    if (r < RING.loch - 20 || r >= RING.aussen + 30) continue;
    const t = (Math.atan2(y - RING.cy, x - RING.cx) + 2 * Math.PI) % (2 * Math.PI);
    voll[Math.min(felder - 1, Math.floor((t / (2 * Math.PI)) * felder))]++;
    radien[Math.round(r)]++;
    n++;
  }
  const grenze = (teil) => { let s = 0; for (let i = 0; i < radien.length; i++) { s += radien[i]; if (s >= n * teil) return i; } return radien.length - 1; };
  return { gefuellt: voll.reduce((s, v) => s + (v > 60 ? 1 : 0), 0) / felder, innen: n ? grenze(0.002) - 2 : 0, aussen: n ? grenze(0.998) + 2 : 0, n };
}

// ---------- Halsnaht ----------
const NAHT = 10; // Nahtzugabe im Schnitt (mm)
const minus = (a, b) => [a[0] - b[0], a[1] - b[1]];
const laenge = (v) => Math.hypot(v[0], v[1]) || 1;
const norm = (v) => { const l = laenge(v); return [v[0] / l, v[1] / l]; };

// Halsnaht eines Teils von links nach rechts: gleichmässige Punkte mit Richtung nach aussen (weg vom Hals)
export function halsNaht(piece, n = 160) {
  const { cut, lm } = piece;
  const roh = [];
  for (let i = lm.hpsL; ; i = (i + 1) % cut.length) { roh.push(cut[i]); if (i === lm.hpsR) break; }
  if (roh[0][0] > roh[roh.length - 1][0]) roh.reverse();
  const schulter = (k) => [cut[lm.shoulderL], cut[lm.shoulderR]].sort((a, b) => a[0] - b[0])[k];
  const ende = [roh[0], roh[roh.length - 1]];
  const arm = [0, 1].map((k) => norm(minus(schulter(k), ende[k]))); // entlang der Schulter nach aussen
  const unten = (v) => (v[1] < 0 ? [-v[0], -v[1]] : v);
  const quer = arm.map((v) => unten([-v[1], v[0]])); // von der Schulterkante ins Teil hinein
  // Halslinie um die Nahtzugabe ins Teil hinein, zwischen den beiden Schulternähten
  const gleich = (pts, m) => {
    const s = [0];
    for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + laenge(minus(pts[i], pts[i - 1])));
    const out = [];
    for (let j = 0, i = 0; j <= m; j++) {
      const z = (s[s.length - 1] * j) / m;
      while (i < pts.length - 2 && s[i + 1] < z) i++;
      const t = (z - s[i]) / (s[i + 1] - s[i] || 1);
      out.push([pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t]);
    }
    return { pts: out, l: s[s.length - 1] };
  };
  const richtung = (pts) => pts.map((_, i) => {
    const a = pts[Math.max(0, i - 7)];
    const b = pts[Math.min(pts.length - 1, i + 7)];
    const t = norm(minus(b, a));
    return [-t[1], t[0]]; // links → rechts, y nach unten: zeigt ins Teil
  });
  // Passzeichen (kleine Kerben in der Mitte) wegglätten, sonst macht der Ring dort einen Sprung
  let fein = gleich(roh, 300).pts;
  for (let r = 0; r < 4; r++) fein = gleich(fein.map((p, i) => { const k = Math.min(10, i, fein.length - 1 - i); let x = 0; let y = 0; for (let j = -k; j <= k; j++) { x += fein[i + j][0]; y += fein[i + j][1]; } return [x / (2 * k + 1), y / (2 * k + 1)]; }), 300).pts;
  const nn = richtung(fein);
  const innen = fein.map((p, i) => [p[0] + nn[i][0] * NAHT, p[1] + nn[i][1] * NAHT])
    .filter((p) => [0, 1].every((k) => { const v = minus(p, ende[k]); return v[0] * quer[k][0] + v[1] * quer[k][1] >= NAHT; }));
  const ecke = [0, 1].map((k) => [ende[k][0] + (arm[k][0] + quer[k][0]) * NAHT, ende[k][1] + (arm[k][1] + quer[k][1]) * NAHT]);
  const { pts, l } = gleich([ecke[0], ...innen, ecke[1]], n);
  const dir = richtung(pts).map((v, i) => {
    // an den Schultern genau entlang der Schulternaht, damit vorne und hinten zusammenpassen
    const k = i < n / 2 ? 0 : 1;
    const e = Math.min(1, Math.min(i, n - i) / (n * 0.2));
    const g = e * e * (3 - 2 * e);
    return norm([arm[k][0] * (1 - g) + v[0] * g, arm[k][1] * (1 - g) + v[1] * g]);
  });
  return { pts, dir, l, quer };
}

// Ring auf beide Teile legen. bild: RGBA der KI-Zeichnung (w×h), teile: [{ piece, pl }] vorne/hinten.
// breite = Faktor, abstand = mm ab Halsnaht. → { daten (RGBA W×H), breiteMm }
export function ringAufTeile(bild, w, h, mass, teile, W, H, { breite = 1, abstand = 12 } = {}) {
  const naht = teile.map((t) => halsNaht(t.piece));
  const mitte = (mass.innen + mass.aussen) / 2;
  const dicke = mass.aussen - mass.innen;
  let mm = 65;
  for (let i = 0; i < 4; i++) {
    const t = abstand + mm / 2;
    const um = naht.reduce((s, nn) => { for (let j = 1; j < nn.pts.length; j++) s += laenge(minus([nn.pts[j][0] + nn.dir[j][0] * t, nn.pts[j][1] + nn.dir[j][1] * t], [nn.pts[j - 1][0] + nn.dir[j - 1][0] * t, nn.pts[j - 1][1] + nn.dir[j - 1][1] * t])); return s; }, 0);
    mm = Math.max(35, Math.min(120, (dicke * um * breite) / (2 * Math.PI * mitte)));
  }
  const anteil = naht[0].l / (naht[0].l + naht[1].l); // Winkel nach Länge der Halsnaht: nichts wird gestaucht
  const acc = new Float32Array(W * H * 4);
  const SS = 3; // feiner rechnen, dann mitteln: glatte Kanten
  const treffer = new Uint8Array(W * SS * H * SS);
  teile.forEach(({ pl }, k) => {
    const nn = naht[k];
    const N = nn.pts.length - 1;
    const spanne = 2 * Math.PI * (k ? 1 - anteil : anteil);
    const winkel = (u) => (k ? -Math.PI / 2 - (u - 0.5) * spanne : Math.PI / 2 - (u - 0.5) * spanne);
    const NT = 28;
    const ueber = 24; // mm über die Schulternaht hinaus (Nahtzugabe und Überstand)
    const zeilen = [];
    for (let i = -6; i <= N + 6; i++) {
      const j = Math.max(0, Math.min(N, i));
      const weiter = i < 0 ? -i : i > N ? i - N : 0;
      const q = nn.quer[i < 0 ? 0 : 1];
      const p = weiter ? [nn.pts[j][0] - q[0] * (weiter / 6) * ueber, nn.pts[j][1] - q[1] * (weiter / 6) * ueber] : nn.pts[j];
      const um = (nn.l / N) * 1.35; // mm pro Schritt auf Bandmitte (ungefähr), nur für die Zugabe wichtig
      const u = i < 0 ? -((weiter / 6) * ueber) / (um * N) : i > N ? 1 + ((weiter / 6) * ueber) / (um * N) : i / N;
      const z = [];
      for (let m = 0; m <= NT; m++) {
        const t = abstand + (mm * m) / NT;
        const r = mass.innen + (dicke * m) / NT;
        const a = winkel(u);
        const [X, Y] = pl.place(p[0] + nn.dir[j][0] * t, p[1] + nn.dir[j][1] * t);
        z.push([X * SS, Y * SS, RING.cx + Math.cos(a) * r, RING.cy + Math.sin(a) * r]);
      }
      zeilen.push(z);
    }
    for (let i = 1; i < zeilen.length; i++) for (let m = 1; m <= NT; m++) {
      dreieck(zeilen[i - 1][m - 1], zeilen[i][m - 1], zeilen[i - 1][m]);
      dreieck(zeilen[i][m - 1], zeilen[i][m], zeilen[i - 1][m]);
    }
  });
  function dreieck(a, b, c) {
    const det = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
    if (Math.abs(det) < 1e-6) return;
    const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0])));
    const x1 = Math.min(W * SS - 1, Math.ceil(Math.max(a[0], b[0], c[0])));
    const y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1])));
    const y1 = Math.min(H * SS - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5 - a[0];
      const py = y + 0.5 - a[1];
      const u = (px * (c[1] - a[1]) - (c[0] - a[0]) * py) / det;
      const v = ((b[0] - a[0]) * py - px * (b[1] - a[1])) / det;
      if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
      const s = y * W * SS + x;
      if (treffer[s]) continue;
      treffer[s] = 1;
      const sx = Math.max(0, Math.min(w - 2, a[2] + (b[2] - a[2]) * u + (c[2] - a[2]) * v));
      const sy = Math.max(0, Math.min(h - 2, a[3] + (b[3] - a[3]) * u + (c[3] - a[3]) * v));
      const ix = sx | 0;
      const iy = sy | 0;
      const fx = sx - ix;
      const fy = sy - iy;
      const o = (((y / SS) | 0) * W + ((x / SS) | 0)) * 4;
      for (const [q, g] of [[0, (1 - fx) * (1 - fy)], [4, fx * (1 - fy)], [4 * w, (1 - fx) * fy], [4 * w + 4, fx * fy]]) {
        const i = (iy * w + ix) * 4 + q;
        const al = (bild[i + 3] / 255) * g;
        acc[o] += bild[i] * al; acc[o + 1] += bild[i + 1] * al; acc[o + 2] += bild[i + 2] * al; acc[o + 3] += al;
      }
    }
  }
  const daten = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < daten.length; i += 4) {
    const al = acc[i + 3];
    if (al < 0.01) continue;
    for (let k = 0; k < 3; k++) daten[i + k] = acc[i + k] / al;
    daten[i + 3] = Math.min(255, (al / (SS * SS)) * 255);
  }
  return { daten, breiteMm: mm };
}
