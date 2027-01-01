// Bestehendes Design erhalten (läuft im Browser, kostet nichts).
// Die Bild-KI malt bei jeder Änderung das GANZE Bild neu. Damit frühere Motive trotzdem bleiben, wie sie sind:
//   1. Neues Motiv  → eigene Ebene. Die vorhandenen Motive gehen nicht durch die KI, sie werden nur darüber/darunter gelegt.
//   2. Andere Änderung → nur die wirklich geänderte Stelle wird übernommen, der Rest kommt aus dem bisherigen Design.
// Diese Datei enthält nur Textauswertung und Pixelrechnung (ohne Browser testbar, siehe tests/designer-aenderungen).
import { auftraege, rundum, druckTexte } from './dt-wunsch.js?v=45';
import { flaechen, dicker, istSchrift } from './dt-masse.js?v=45';
import { farbAenderung } from './dt-farbe.js?v=45';

// ---------- Text: wovon ist die Rede? ----------
const FARBE = /^(?:hell|dunkel|neon|knall)?(?:rot|blau|gr(?:ü|ue)n|gelb|gold|orange|lila|violett|pink|rosa|schwarz|wei(?:ss|ß)|grau|silber|t(?:ü|ue)rkis|braun|beige|marine|navy|mint|creme|neon|bunt|bordeaux|weinrot|petrol|anthrazit|oliv|khaki)(?:e[nrsm]?|ne[nrsm]?|farben\w*)?$/;
const KEIN_NOMEN = new Set(('ich du er sie es wir ihr ihn ihm ihnen mich mir dich dir uns euch man wer was wo wie wieder zurück als ob dass und oder aber sondern auch nur noch nochmals jetzt dann danach bitte gerne gern doch mal einfach sehr etwas bisschen wenig viel viele mehr weniger alle alles jede jeder jedes jeden jedem beide beiden kein keine keinen keiner ohne mit ' +
  'der die das den dem des dessen deren ein eine einen einem einer eines dieser diese dieses diesen diesem mein meine meinen im in ins am an ans auf aus bei beim bis durch für gegen hinter neben über um unter vom von vor zu zum zur zwischen nach seit statt anstatt ' +
  'mach mache machen macht setz setze setzen füg füge fügen hinzu hinzufügen hinzugefügt ein einfügen dazu ergänze ergänzen zusätzlich male malen zeichne zeichnen schreib schreibe schreiben druck drucke platziere platzieren stell stelle stellen leg lege legen gib geben pack packe tu tue nimm ändere ändern änderung erstelle erstellen gestalte färbe färben wechsle wechseln ersetze ersetzen entferne entfernen lösche löschen weg weglassen lass lassen verschiebe verschieben schiebe rücke vergrössere verkleinere ' +
  'soll sollen sollte will möchte hätte haben hat sein ist sind wird werden wurde kommt kommen steht stehen sieht aussehen muss kann darf bleibt bleiben ' +
  'gross grosse grossen grosser grosses grösser grössere grösseren klein kleine kleinen kleiner kleines dick dicke dicken dicker dünn dünne dünnen dünner breit breite breiter schmal hoch höher tief tiefer lang kurz heller dunkler hell dunkel schön schöne schönen schöner cool coole coolen riesig riesige riesigen riesiger mächtig mächtigen neu neue neuen neuer neues ganz ganze ganzen gesamt gesamte gleich gleiche gleichen stark deutlich leicht echt echte echten realistisch realistische realistischen fotorealistisch ' +
  'vorne vorn hinten vorderseite rückseite vorderteil rückenteil rücken brust bauch oben unten links rechts linke linken linker rechte rechten rechter mitte mittig zentriert seite rand ecke dort da darunter darüber daneben dahinter davor darauf drauf hintergrund vordergrund rundherum überall ' +
  'shirt shirts t-shirt tshirt polo poloshirt polo-shirt zip zip-shirt ärmel kragen knopfleiste design motiv motive bild aufdruck farbe farben grundfarbe stil cm mm zentimeter prozent doppelt halb mal eins zwei drei vier fünf sechs sieben acht neun zehn').split(/\s+/));
const glatt = (w) => w.replace(/ä|ae/g, 'a').replace(/ö|oe/g, 'o').replace(/ü|ue/g, 'u').replace(/ß/g, 'ss');
const stamm = (w) => { const g = glatt(w); const s = g.replace(/(?:en|er|es|em|e|n|s)$/, ''); return s.length >= 3 ? s : g; };
const SCHRIFT = '§schrift'; // gemeinsames Stichwort für "Text", "Name", "Nummer" …

// Die Dinge, um die es geht, als Wortstämme: "den grossen roten Drachen" → ['drach']
export function nomen(text) {
  const ohne = String(text || '').replace(/["„“”«»][^"„“”«»\n]{1,120}["„“”«»]/g, ' Schriftzug ');
  const out = [];
  for (const w of ohne.toLowerCase().split(/[^a-zäöüß-]+/)) {
    if (!w || KEIN_NOMEN.has(w)) continue;
    for (const t of w.split('-')) {
      if (t.length < 3 || KEIN_NOMEN.has(t) || FARBE.test(t)) continue;
      const s = istSchrift(t) ? SCHRIFT : stamm(t);
      if (!out.includes(s)) out.push(s);
    }
  }
  return out;
}
const gleichesWort = (a, b) => a === b || (Math.min(a.length, b.length) >= 4 && (a.startsWith(b) || b.startsWith(a)));
export const gemeinsam = (a, b) => a.filter((x) => b.some((y) => gleichesWort(x, y)));

// Nur ein Fürwort oder gar nichts genannt ("mach ihn grösser", "etwas kleiner") → gemeint ist das zuletzt Geänderte
export const nurBezug = (text) => nomen(text).length === 0 && !/hintergrund|shirt|polo|alles|überall|motiv|design|bild|vorne|hinten|ärmel|kragen/i.test(text);

// ---------- Anweisung in Schritte zerlegen ----------
const TUN = '(?:mache?|ändere?|setze?|füge?|färbe?|entferne?|lösche?|verschiebe?|schiebe?|schreibe?|male?|zeichne?|ersetze?|ergänze?|vergrössere?|verkleinere?|lasse?|platziere?|gib)';
export function schritte(text) {
  const zitate = [];
  const t = String(text || '').replace(/["„“”«»][^"„“”«»\n]{1,120}["„“”«»]/g, (m) => `\u0001${zitate.push(m) - 1}\u0002`);
  const zurueck = (s) => s.replace(/\u0001(\d+)\u0002/g, (_, i) => zitate[i]);
  const stuecke = t.split(new RegExp(`\\n+|(?<=[^\\d\\s][.!?;])\\s+|\\s*(?:,\\s*(?:und\\s+|dann\\s+)?|\\s(?:und|dann)\\s+(?:dann\\s+)?)(?=(?:bitte\\s+)?${TUN}\\s)`, 'i')).map((s) => s.trim()).filter(Boolean);
  const out = [];
  for (const s of stuecke) {
    const eigen = new RegExp(`^(?:und\\s+|bitte\\s+)*${TUN}\\s`, 'i').test(s) || hinzu(zurueck(s), []);
    // "Füge einen Drachen hinzu. Er soll Feuer speien." – der zweite Satz gehört zum ersten
    if (out.length && !eigen) out[out.length - 1] += ` ${s}`;
    else out.push(s);
  }
  return out.map(zurueck);
}

// ---------- Kommt etwas Neues dazu? ----------
const EINS = '(?:ein|eine|einen|zwei|drei|vier|fünf|sechs|mehrere|viele|einige|lauter)';
const NEU = new RegExp(`\\bhinzu|\\bfüge?\\s.*(?:\\sein|dazu)\\b|ergänze?|zusätzlich|(?:^|\\s)dazu(?:\\s|$|[.,!])|(?:^|\\s)noch\\s+${EINS}(?:\\s|$)`, 'i');
const SETZEN = new RegExp(`^(?:bitte\\s+|jetzt\\s+|dann\\s+|und\\s+)*(?:setze?|mache?|male?|zeichne?|platziere?|drucke?|packe?|stelle?|lege?|ich\\s+(?:möchte|will|hätte))\\s(?:.*\\s)?${EINS}\\s`, 'i');
const KOMMT = new RegExp(`(?:^|\\s)(?:kommt|kommen|soll|sollen|steht|ist)\\s(?:.*\\s)?${EINS}\\s`, 'i');
const ORT_ZUERST = new RegExp(`^(?:im hintergrund|dahinter|unten|oben|vorne?|hinten|darunter|darüber|daneben|auf (?:der|die|dem) (?:vorder|rück)\\S*)\\s(?:.*\\s)?${EINS}\\s`, 'i');
const SCHREIBEN = /^(?:bitte\s+)?schreibe?\s/i;
const UMBAU = /\bstatt\b|anstatt|anstelle|ersetz|austausch|tausche|(?:^|\s)durch\s|lösch|entfern|weglass|(?:^|\s)weg(?:\s|$|[.,!])|(?:^|\s)ohne\s|(?:^|\s)kein|grösser|kleiner|dicker|dünner|heller|dunkler|verschieb|(?:^|\s)änder|wechsel|umfärb|verwandel/i;
const HINTEN = /im hintergrund|in den hintergrund|(?:^|\s)dahinter(?:\s|$|[.,!])|hinter\s+(?:den|dem|die|der|das|allen?|jeder|jedem)\s+\S+|als hintergrund/i;
const NEBEN = /(?:neben|unter|unterhalb|oberhalb|zwischen|links (?:von|neben)|rechts (?:von|neben)|über (?:dem|der|den))\s+(?:(?:von|dem|der|den|die|das|des)\s+)*\S+/gi;
const GANZ = /überall|rundherum|komplett|ganze[nsr]?\s|allover|kreuz und quer/i;

// Steht ein vorhandenes Motiv mit bestimmtem Artikel da ("dem Löwen", "beim Drachen")?
function bestimmt(text, vorhanden) {
  let def = false;
  for (const w of text.toLowerCase().split(/[^a-zäöüß-]+/)) {
    if (/^(?:dem|den|der|die|das|des|jede[rmns]?|alle[nr]?|beim|vom|zum|zur|am)$/.test(w)) { def = true; continue; }
    if (/^(?:eine?[nmrs]?|mit|noch|zwei|drei|und)$/.test(w)) { def = false; continue; }
    const n = nomen(w).filter((x) => x !== SCHRIFT);
    if (!n.length) continue;
    if (def && gemeinsam(n, vorhanden).length) return true;
    def = false;
  }
  return false;
}

// → null oder { hinten, grund, text }. vorhanden = Wortstämme der Motive, die schon auf dem Shirt sind.
//   hinten = liegt hinter den vorhandenen Motiven; grund = der ganze Hintergrund wird neu (Sternenhimmel …)
export function hinzu(text, vorhanden = []) {
  const t = ` ${String(text || '').trim()} `.replace(/\s+/g, ' ');
  const s = t.trim();
  const orte = new Set(auftraege(s).flatMap((a) => a.orte));
  if (orte.has('sleeve') || orte.has('trim') || rundum(s)) return null;
  if (UMBAU.test(s)) return null;
  const hinten = HINTEN.test(s);
  // "Hintergrund als Sternenhimmel", "Mach den Hintergrund mit Flammen" – aber nicht "Hintergrund blau" (macht das Programm)
  const grund = /hintergrund/i.test(s) && !/im hintergrund/i.test(s) && !farbAenderung(s) && nomen(s).length > 0;
  const neu = NEU.test(s) || SETZEN.test(s) || KOMMT.test(s) || ORT_ZUERST.test(s) || SCHREIBEN.test(s) || grund || (hinten && nomen(s).length > 0);
  if (!neu) return null;
  // Ein schon vorhandenes Motiv ist gemeint ("gib dem Löwen einen Hut dazu")? Dann ist es eine Änderung, keine neue Ebene.
  // "neben dem Löwen" und "hinter den Figuren" sind nur Ortsangaben, "einen Drachen mit Kontur" meint eine neue Kontur.
  if (bestimmt(s.replace(HINTEN, ' ').replace(NEBEN, ' '), vorhanden)) return null;
  return { hinten: hinten || grund, grund, ganz: GANZ.test(s), text: s };
}

// ---------- Ebenen ----------
// Stichwörter einer Ebene (für "mach den Drachen blau")
export function ebenenWorte(text) {
  const n = nomen(text);
  if (druckTexte(text).length && !n.includes(SCHRIFT)) n.push(SCHRIFT);
  return n;
}
// Welche Ebene ist gemeint? Nur wenn es genau eine ist, sonst -1. Ohne Namen ("ihn", "etwas grösser"): die zuletzt geänderte.
export function welcheEbene(text, ebenen, zuletzt = -1) {
  if (!ebenen?.length) return -1;
  if (nurBezug(text)) return zuletzt >= 0 && zuletzt < ebenen.length ? zuletzt : -1;
  const w = nomen(text);
  const t = ebenen.map((e, i) => (gemeinsam(w, e.worte).length ? i : -1)).filter((i) => i >= 0);
  return t.length === 1 ? t[0] : -1;
}
// Ist mit dem Namen die ganze Ebene gemeint (ihr Hauptmotiv) oder nur ein Teil davon ("die Flügel")?
export const ganzeEbene = (text, e) => !e.original && (nurBezug(text) || (gemeinsam(nomen(text), e.worte.slice(0, 1)).length > 0 && !/\s(?:und|sowie)\s+(?:ein|eine|einen|zwei|drei|den|die|das)\s/i.test(e.text)));
// Nur löschen, sonst nichts? ("Drachen weg", "entferne den Drachen wieder")
export const nurWeg = (text, e) => /lösch|entfern|weglass|(?:^|\s)weg(?:\s|$|[.,!])|(?:^|\s)ohne\s/i.test(text) && !/statt|ersetz|dafür|stattdessen|füge|\bund\b/i.test(text) && ganzeEbene(text, e) && gemeinsam(nomen(text), e.worte).length === nomen(text).length;

const abst = (d, i, f) => Math.abs(d[i] - f[0]) + Math.abs(d[i + 1] - f[1]) + Math.abs(d[i + 2] - f[2]);

// Alles, was nicht Shirtfarbe ist, als durchsichtige Ebene. Auf dieselbe Farbe zurückgelegt ergibt es wieder das gleiche Bild.
// inForm: Uint8Array (1 = Druckfläche)
export function freistellen(d, farbe, inForm) {
  const out = new Uint8ClampedArray(d.length);
  for (let p = 0, i = 0; i < d.length; i += 4, p++) {
    if (!inForm[p]) continue;
    const a0 = Math.min(1, (abst(d, i, farbe) - 24) / 90);
    if (a0 <= 0) continue;
    // so deckend, dass die Farbe ohne Abschneiden zurückgerechnet werden kann
    let a = a0;
    for (let k = 0; k < 3; k++) { const c = d[i + k] - farbe[k]; a = Math.max(a, c > 0 ? c / (255 - farbe[k]) : c < 0 ? -c / farbe[k] : 0); }
    a = Math.min(1, Math.ceil(a * 255) / 255);
    for (let k = 0; k < 3; k++) out[i + k] = Math.round(farbe[k] + (d[i + k] - farbe[k]) / a);
    out[i + 3] = Math.round(a * 255);
  }
  return out;
}

// Innere Flächen eines Motivs sind Teil davon (schwarze Haare einer Figur auf schwarzem Shirt): deckend machen, sonst
// scheint ein neuer Hintergrund durch die Figur. Bei Buchstaben bleiben die Löcher offen (mitSchrift).
export function innenDeckend(s, d, w, h, mitSchrift = false) {
  const N = w * h;
  const m = new Uint8Array(N);
  for (let p = 0; p < N; p++) if (s[p * 4 + 3] > 90) m[p] = 1;
  const offen = new Uint8Array(N);
  if (mitSchrift) {
    const { lab, boxen } = flaechen(m, w, h);
    const sum = boxen.map(() => [0, 0, 0, 0]);
    for (let p = 0; p < N; p++) if (lab[p]) { const g = sum[lab[p]]; for (let k = 0; k < 3; k++) { g[k] += d[p * 4 + k]; g[3] += d[p * 4 + k] ** 2; } }
    boxen.forEach((b, i) => {
      if (!b || b.y1 - b.y0 > 170 || b.x1 - b.x0 > 170) return;
      const g = sum[i];
      const v = g[3] / b.n - (g[0] / b.n) ** 2 - (g[1] / b.n) ** 2 - (g[2] / b.n) ** 2;
      if (v < 3500) for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) offen[y * w + x] = 1;
    });
  }
  const R = 4; // kleine Lücken im Umriss überbrücken
  const zu = dicker(m, w, h, R);
  const aussen = new Uint8Array(N);
  const st = [];
  const push = (p) => { if (!aussen[p] && !zu[p]) { aussen[p] = 1; st.push(p); } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (st.length) { const p = st.pop(); const x = p % w; if (x) push(p - 1); if (x < w - 1) push(p + 1); if (p >= w) push(p - w); if (p < N - w) push(p + w); }
  const nah = dicker(aussen, w, h, R + 1);
  for (let p = 0; p < N; p++) {
    if (nah[p] || offen[p] || s[p * 4 + 3] === 255) continue;
    for (let k = 0; k < 3; k++) s[p * 4 + k] = d[p * 4 + k];
    s[p * 4 + 3] = 255;
  }
  return s;
}

// Aus einem KI-Bild nur das NEUE Motiv nehmen: nichts, was auf oder direkt an einem alten Motiv liegt.
// alt: Uint8Array der alten Motive. Gibt die Ebene zurück oder null, wenn nichts Neues zu finden ist.
export function nurNeues(d, farbe, alt, inForm, w, h) {
  const s = freistellen(d, farbe, inForm);
  const N = w * h;
  const sperre = dicker(alt, w, h, 6);
  const nah = dicker(sperre, w, h, 8);
  const m = new Uint8Array(N);
  for (let p = 0; p < N; p++) if (s[p * 4 + 3] > 80 && !sperre[p]) m[p] = 1;
  const { lab, boxen } = flaechen(m, w, h);
  // dicke Stellen (mindestens 5 px); die KI malt alte Motive leicht verschoben – das gibt nur schmale Säume daneben
  const kern = boxen.map(() => 0);
  const amAlten = boxen.map(() => 0);
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
    const p = y * w + x;
    if (!lab[p]) continue;
    if (nah[p]) amAlten[lab[p]]++;
    if (m[p - 2] && m[p + 2] && m[p - 2 * w] && m[p + 2 * w] && m[p - 2 * w - 2] && m[p + 2 * w + 2]) kern[lab[p]]++;
  }
  const gut = boxen.map((b, i) => !!b && b.n >= 30 && (amAlten[i] === 0 || (kern[i] >= 60 && amAlten[i] < b.n * 0.8)));
  const behalten = new Uint8Array(N);
  let n = 0;
  for (let p = 0; p < N; p++) if (lab[p] && gut[lab[p]]) { behalten[p] = 1; n++; }
  if (n < 250) return null;
  const breit = dicker(behalten, w, h, 2);
  for (let p = 0; p < N; p++) if (!breit[p] || sperre[p]) s[p * 4 + 3] = 0;
  return s;
}

// ---------- Nur die geänderte Stelle übernehmen ----------
// Die KI malt das Bild leicht verschoben, gestreckt oder gewellt nach. Hier wird in einem Raster gemessen, wo jedes Stück
// wirklich liegt, und das neue Bild b auf das bisherige a zurückgezogen (nur im Rechteck R). Verändert b.
export function zurueckziehen(a, b, w, R, max = 10) {
  const S = 64; // Rasterweite
  const nx = Math.max(2, Math.round(R.w / S) + 1);
  const ny = Math.max(2, Math.round(R.h / S) + 1);
  const gx = (R.w - 1) / (nx - 1);
  const gy = (R.h - 1) / (ny - 1);
  const messe = (cx, cy, half, m, x0 = 0, y0 = 0) => {
    const px = [];
    const py = [];
    for (let y = Math.max(R.y + 3, cy - half); y < Math.min(R.y + R.h - 4, cy + half); y += 3) for (let x = Math.max(R.x + 3, cx - half); x < Math.min(R.x + R.w - 4, cx + half); x += 3) {
      const i = (y * w + x) * 4;
      const d = (j) => Math.abs(a[i] - a[j]) + Math.abs(a[i + 1] - a[j + 1]) + Math.abs(a[i + 2] - a[j + 2]);
      if (d(i + 12) > 45 || d(i + 12 * w) > 45) { px.push(x); py.push(y); }
    }
    if (px.length < 25) return null;
    const e = (dx, dy) => {
      let s = 0;
      for (let k = 0; k < px.length; k++) {
        const x = Math.max(R.x, Math.min(R.x + R.w - 1, px[k] + dx));
        const y = Math.max(R.y, Math.min(R.y + R.h - 1, py[k] + dy));
        const i = (py[k] * w + px[k]) * 4;
        const j = (y * w + x) * 4;
        s += Math.min(160, Math.abs(a[i] - b[j]) + Math.abs(a[i + 1] - b[j + 1]) + Math.abs(a[i + 2] - b[j + 2]));
      }
      return s / px.length + (Math.abs(dx - x0) + Math.abs(dy - y0)) * 0.4; // im Zweifel (waagrechte Streifen) nicht verschieben
    };
    let best = [Infinity, 0, 0];
    for (let dy = y0 - m; dy <= y0 + m; dy++) for (let dx = x0 - m; dx <= x0 + m; dx++) { const v = e(dx, dy); if (v < best[0]) best = [v, dx, dy]; }
    return best;
  };
  const ganz = messe(Math.round(R.x + R.w / 2), Math.round(R.y + R.h / 2), Math.max(R.w, R.h), max) || [0, 0, 0];
  const feld = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const r = messe(Math.round(R.x + i * gx), Math.round(R.y + j * gy), 60, 6, ganz[1], ganz[2]);
    feld.push(r && r[0] < 70 ? [r[1], r[2]] : null); // schlechte Übereinstimmung = hier wurde wirklich geändert
  }
  const med = (v) => v.sort((p, q) => p - q)[v.length >> 1];
  const ruhig = feld.map((_, k) => { // Ausreisser: Mittelwert der Nachbarn
    const i = k % nx;
    const j = (k / nx) | 0;
    const n = [];
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const q = i + di >= 0 && i + di < nx && j + dj >= 0 && j + dj < ny ? feld[(j + dj) * nx + i + di] : null; if (q) n.push(q); }
    if (!n.length) return [ganz[1], ganz[2]];
    const m = [med(n.map((q) => q[0])), med(n.map((q) => q[1]))];
    const f = feld[k];
    return f && Math.abs(f[0] - m[0]) <= 2 && Math.abs(f[1] - m[1]) <= 2 ? f : m;
  });
  if (ruhig.every((q) => !q[0] && !q[1])) return b;
  const q = new Uint8ClampedArray(b);
  for (let y = 0; y < R.h; y++) {
    const j = Math.min(ny - 2, (y / gy) | 0);
    const fy = y / gy - j;
    for (let x = 0; x < R.w; x++) {
      const i = Math.min(nx - 2, (x / gx) | 0);
      const fx = x / gx - i;
      const k = j * nx + i;
      const mix = (c) => (ruhig[k][c] * (1 - fx) + ruhig[k + 1][c] * fx) * (1 - fy) + (ruhig[k + nx][c] * (1 - fx) + ruhig[k + nx + 1][c] * fx) * fy;
      const sx = Math.max(0, Math.min(R.w - 1, x + mix(0)));
      const sy = Math.max(0, Math.min(R.h - 1, y + mix(1)));
      const x0 = sx | 0;
      const y0 = sy | 0;
      const u = sx - x0;
      const v = sy - y0;
      const p = ((R.y + y0) * w + R.x + x0) * 4;
      const r = x0 < R.w - 1 ? 4 : 0;
      const t = y0 < R.h - 1 ? 4 * w : 0;
      const z = ((R.y + y) * w + R.x + x) * 4;
      for (let c = 0; c < 3; c++) b[z + c] = (q[p + c] * (1 - u) + q[p + r + c] * u) * (1 - v) + (q[p + t + c] * (1 - u) + q[p + t + r + c] * u) * v;
    }
  }
  return b;
}

// Maske (0…1) der wirklich geänderten Stellen. Kleine Ungenauigkeiten der KI (Kanten 1–2 px daneben) zählen nicht.
// fein = auch dünne Änderungen ernst nehmen ("Kontur dicker").
export function aenderungsMaske(alt, neu, inForm, w, h, fein = false) {
  const N = w * h;
  const r = fein ? [0] : [0, -1, 1, -3, 3];
  const grenze = fein ? 120 : 90;
  const anders = (a, b, x, y) => {
    const i = (y * w + x) * 4;
    for (const dy of r) for (const dx of r) {
      const j = i + (dy * w + dx) * 4;
      if (Math.abs(a[i] - b[j]) + Math.abs(a[i + 1] - b[j + 1]) + Math.abs(a[i + 2] - b[j + 2]) < grenze) return false;
    }
    return true;
  };
  let m = new Uint8Array(N);
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) { const p = y * w + x; if (inForm[p] && (anders(neu, alt, x, y) || anders(alt, neu, x, y))) m[p] = 1; }
  const { lab, boxen } = flaechen(m, w, h);
  // Echte Änderungen haben eine dicke Stelle (5 px), ungenau nachgemalte Linien nur schmale Säume
  const kern = new Int32Array(boxen.length);
  if (!fein) for (let y = 4; y < h - 4; y++) for (let x = 4; x < w - 4; x++) { const p = y * w + x; if (lab[p] && m[p - 2] && m[p + 2] && m[p - 2 * w] && m[p + 2 * w]) kern[lab[p]]++; }
  m = new Uint8Array(N);
  for (let p = 0; p < N; p++) if (lab[p] && boxen[lab[p]].n >= (fein ? 12 : 40) && (fein || kern[lab[p]] >= 8)) m[p] = 1;
  m = dicker(m, w, h, fein ? 3 : 6);
  let n = 0;
  let all = 0;
  for (let p = 0; p < N; p++) if (inForm[p]) { all++; if (m[p]) n++; }
  // weicher Rand nach aussen, damit keine Kante sichtbar ist
  const weich = new Float32Array(N);
  let ring = m;
  for (let p = 0; p < N; p++) if (m[p]) weich[p] = 1;
  for (const a of [0.66, 0.33]) { const g = dicker(ring, w, h, 1); for (let p = 0; p < N; p++) if (g[p] && !ring[p]) weich[p] = a; ring = g; }
  return { maske: weich, anteil: all ? n / all : 0 };
}

export function mischen(alt, neu, maske) {
  const out = new Uint8ClampedArray(alt);
  for (let p = 0; p < maske.length; p++) if (maske[p]) for (let k = 0; k < 3; k++) out[p * 4 + k] = Math.round(alt[p * 4 + k] * (1 - maske[p]) + neu[p * 4 + k] * maske[p]);
  return out;
}

// Änderungen, die das ganze Design betreffen dürfen: hier wird nichts festgehalten
export const betrifftAlles = (text) => /(?:^|\s)(?:alles|überall|komplett\w*|gesamte?\w*|stil\w*|ganz neu|neues design)(?:\s|$|[.,!])|(?:ganze[sn]?|gesamte[sn]?)\s+(?:design|bild|shirt|polo|motiv)|-stil|look(?:\s|$)/i.test(text) ||
  (/hintergrund|muster|grundfarbe|streif|verlauf/i.test(text) && !/im hintergrund/i.test(text)) || (/shirt|polo/i.test(text) && /farbe|rot|blau|grün|gelb|orange|lila|pink|rosa|schwarz|weiss|weiß|grau|braun|bunt/i.test(text));
