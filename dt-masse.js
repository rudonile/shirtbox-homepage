// Verschieben und Vergrössern nach Mass ("Schrift 15 cm runter", "Löwe 20 cm breit", "Logo doppelt so gross").
// Eine Bild-KI kann keine Zentimeter abmessen. Deshalb rechnet hier das Programm: Die KI zeigt nur noch, WO das Motiv ist,
// verschoben wird es auf den Pixel genau – alles andere bleibt unverändert.
import { auftraege } from './dt-wunsch.js?v=68';

const ZAHLWORT = { ein: 1, einen: 1, eins: 1, zwei: 2, drei: 3, vier: 4, 'fünf': 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, elf: 11, 'zwölf': 12, 'fünfzehn': 15, zwanzig: 20, 'fünfundzwanzig': 25, 'dreissig': 30 };
const ENDE = '(?![\\wäöüß])';
const VOR = '(?<![\\wäöüß])';
const re = (s, f = 'i') => new RegExp(`${VOR}(?:${s})${ENDE}`, f);
const MASS = `(\\d+(?:[.,]\\d+)?|${Object.keys(ZAHLWORT).join('|')})\\s*(cm|zentimetern?|centimetern?|mm|millimetern?)`;
const RICHTUNG = {
  unten: '(?:weiter\\s+|ganz\\s+)?(?:nach\\s+)?(?:runter|hinunter|herunter|nach\\s+unten|abwärts|tiefer|weiter\\s+unten|ganz\\s+unten)',
  oben: '(?:weiter\\s+|ganz\\s+)?(?:nach\\s+)?(?:rauf|hinauf|herauf|nach\\s+oben|aufwärts|höher|weiter\\s+oben|ganz\\s+oben)',
  links: '(?:weiter\\s+|ganz\\s+|mehr\\s+)?(?:nach\\s+links|weiter\\s+links|mehr\\s+links|ganz\\s+links)',
  rechts: '(?:weiter\\s+|ganz\\s+|mehr\\s+)?(?:nach\\s+rechts|weiter\\s+rechts|mehr\\s+rechts|ganz\\s+rechts)',
};
const GROESSER = 'gr(?:ö|oe)(?:ss|ß)er|vergr(?:ö|oe)(?:ss|ß)ern?|breiter';
const KLEINER = 'kleiner|verkleinern?|schmaler';
const mm = (z, e) => (ZAHLWORT[z.toLowerCase()] ?? Number(z.replace(',', '.'))) * (/^m/i.test(e) ? 1 : 10);

// "in die Bauchmitte", "auf die Brust" = Zielhöhe auf dem Vorderteil (Anteil der Höhe von oben, Mitte des Motivs).
// "der Löwe auf dem Bauch" beschreibt nur, welcher Löwe gemeint ist, und ist kein Ziel – ausser mit "soll … sein".
const ZONEN = { bauch: 0.62, brust: 0.36 };
const TEIL = '(bauch|brust)(?:\\s*-?\\s*(?:mitte|bereich|höhe))?';
const ZU = `(?:(?:genau|ganz|direkt|mitten|mittig)\\s+)*(?:(?:in|auf|an)\\s+(?:die|den)\\s+(?:mitte\\s+(?:(?:vom|von|des|der|am|auf|dem)\\s+)+)?|(?:zum|zur)\\s+)${TEIL}(?:e?s)?`;
const IST = `(?:(?:genau|ganz|direkt|mitten|mittig)\\s+)*(?:(?:in|auf|an)\\s+(?:der|dem)\\s+(?:mitte\\s+(?:(?:vom|von|des|der|am|auf|dem)\\s+)+)?|(?:im|am)\\s+)${TEIL}(?:e?s)?`;
const SOLL = /(?<![\wäöü])(?:soll(?:te|en)?|muss|gehört|platzier\w*)(?![\wäöü])/i;
const zielTreffer = (s) => s.match(re(ZU)) || ((SOLL.test(s) && !re(`${GROESSER}|${KLEINER}|breit|hoch`).test(s)) || /sondern/i.test(s) ? s.match(re(IST)) : null);
export const zielZone = (text) => { const m = zielTreffer(String(text || '')); return m ? { name: m[1].toLowerCase(), hoehe: ZONEN[m[1].toLowerCase()] } : null; };
// "nicht im Kragen, sondern in die Bauchmitte": die alte Lage ist kein Auftrag für den Kragen
const ohneAlteLage = (t) => (zielZone(t) ? t.replace(/(?:^|\s)(?:(?:nicht(?:\s+mehr)?|statt|anstatt)\s+(?:oben\s+)?(?:im|am|beim|unter dem)|vom|aus dem|weg vom)\s+(?:hals\w*|kragen\w*)\s*,?\s*(?:sondern\s+)?(?:weg\s+)?/gi, (m) => (/sondern/i.test(m) ? ' soll ' : ' ')).trim() : t);

// Ein Textstück → { dx, dy (mm), rand, mitte, faktor, breite, hoehe, plus } oder null
function lies(t) {
  const op = {};
  let s = ` ${t} `;
  const ziel = zielTreffer(s);
  if (ziel) { op.ziel = ZONEN[ziel[1].toLowerCase()]; op.mitte = true; s = s.replace(ziel[0], ' '); }
  const nimm = (muster) => { const m = s.match(re(muster)); if (m) s = s.replace(m[0], ' '); return m; };
  const wieViel = () => (nimm('(?:noch\\s+)?(?:ein\\s+(?:kleines\\s+|klein\\s+)?(?:bisschen|wenig|stückchen)|etwas)|leicht|minim(?:al)?') ? 30 : nimm('viel|deutlich|weit|ein\\s+gutes\\s+stück|stark') ? 100 : 0);
  // Grösse
  let m;
  if ((m = nimm(`(\\d+)\\s*(?:%|prozent)\\s*(${GROESSER}|${KLEINER})`))) op.faktor = re(GROESSER).test(m[2]) ? 1 + m[1] / 100 : Math.max(0.1, 1 - m[1] / 100);
  else if (nimm('doppelt\\s+so\\s+gro(?:ss|ß)')) op.faktor = 2;
  else if (nimm('halb\\s+so\\s+gro(?:ss|ß)|halbieren')) op.faktor = 0.5;
  else if ((m = nimm(`${MASS}\\s+(?:${GROESSER}|(${KLEINER}))`))) op.plus = mm(m[1], m[2]) * (m[3] ? -1 : 1);
  else if ((m = nimm(`${MASS}\\s+(?:breit|(hoch)|gro(?:ss|ß))`)) && !(m[3] && /schieb|r(ü|ue)ck|versetz/i.test(t))) op[m[3] ? 'hoehe' : 'breite'] = mm(m[1], m[2]);
  else if (m) { op.dy = -mm(m[1], m[2]); }
  else if (re(GROESSER).test(s)) { const w = wieViel(); nimm(GROESSER); op.faktor = w === 30 ? 1.2 : w ? 1.7 : 1.4; }
  else if (re(KLEINER).test(s)) { const w = wieViel(); nimm(KLEINER); op.faktor = w === 30 ? 0.85 : w ? 0.55 : 0.72; }
  // Lage
  for (const [r, wort] of Object.entries(RICHTUNG)) {
    const v = r === 'unten' || r === 'links' ? 1 : -1;
    const ach = r === 'unten' || r === 'oben' ? 'dy' : 'dx';
    const vz = r === 'links' ? -1 : r === 'rechts' ? 1 : v;
    if ((m = nimm(`(?:um\\s+)?${MASS}\\s+(?:(?:mehr|weiter)\\s+)?(?:${wort}${r === 'links' || r === 'rechts' ? `|${r}` : ''})`)) || (m = nimm(`(?:${wort})\\s+(?:um\\s+)?${MASS}`))) op[ach] = vz * mm(m[1], m[2]);
    else if (re(wort).test(s)) {
      const w = wieViel();
      const g = nimm(wort)[0];
      if (/ganz/i.test(g)) (op.rand ||= []).push(r);
      else op[ach] = vz * (w || 50);
    }
  }
  if (nimm('(?:genau\\s+)?in\\s+die\\s+mitte|mittiger|mittig|zentrier(?:t|en|e)|in\\s+der\\s+mitte')) op.mitte = true;
  if (!Object.keys(op).length) return null;
  op.was = s
    .replace(re('mach|mache|machen|bitte|setz|setze|setzen|schieb|schiebe|schieben|verschieb|verschiebe|verschieben|versetz|versetze|versetzen|rück|rücke|rücken|tu|tue|soll|sollte|sollen|muss|müssen|kann|kannst|du|mir|ich|will|möchte|um|nach|noch|nochmals|weiter|sein|werden|platziere|platzieren|jetzt|auch|mehr|es|doch|mal|einfach|genau|ganz|zum|bis|mit|vorne?|hinten|auf|an|am|bei|vom|von|der|die|das|den|dem|vorderseite|rückseite|vorderteil|rückenteil|rücken|brust|shirts?', 'gi'), ' ')
    .replace(/[.,;:!?]/g, ' ').replace(/\s+/g, ' ').trim();
  if (op.ziel && MEHR.test(op.was)) return null; // noch mehr verlangt (Farbe, Neues): das macht die KI in einem Zug
  return op;
}

const MEHR = /rot|blau|gr(ü|ue)n|gelb|gold|orange|lila|violett|pink|rosa|schwarz|wei(ss|ß)|grau|silber|braun|beige|farbe|statt|anstatt|l(ö|oe)sch|entfern|weglass|weg\b|(ä|ae)nder|ersetz|hinzu|dazu|zus(ä|ae)tzlich|neue?r?s?\b|schreib|zeichn/i;

// Änderung zerlegen: ops = nach Mass umsetzen, rest = Auftrag für die KI
export function massAuftraege(change) {
  const ops = [];
  const rest = [];
  for (const a of auftraege(ohneAlteLage(String(change || '')))) {
    if (a.orte.includes('sleeve') || a.orte.includes('trim') || /streif|hintergrund|muster|(ä|ae)rmel|saum|bund\b/i.test(a.text) && !/(ganz|cm|zentimeter)/i.test(a.text)) { rest.push(a.text); continue; }
    const seiten = a.orte.filter((o) => o === 'front' || o === 'back');
    const teile = a.text.split(/\s*,\s+|\s+(?:und|sowie|aber|dann)\s+/i).filter(Boolean);
    let subjekt = '';
    let offen = [];
    const hier = [];
    const kiHier = [];
    for (const t of teile) {
      const op = lies(t);
      if (op) {
        op.was = [...offen, op.was].filter(Boolean).join(' und ') || subjekt;
        subjekt = op.was;
        offen = [];
        const vor = hier[hier.length - 1];
        // "15 cm runter und 5 cm nach links" = eine einzige Bewegung
        if (vor && vor.was === op.was) Object.assign(vor, op); else hier.push({ ...op, seiten });
      } else if (!hier.length && !MEHR.test(t) && t.split(/\s+/).length <= 4) offen.push(t.replace(/^(mach|setz|schieb|verschieb)e?\s+/i, '').replace(/^(den|die|das|der)\s+/i, ''));
      else kiHier.push(subjekt && !/^\S+\s+\S+\s+\S+/.test(t) ? `${subjekt}: ${t}` : t);
    }
    // Farbe usw. im selben Stück ("Schrift 10 cm runter in rot"): dann gehört die Farbe zur KI
    if (!hier.length) { rest.push(a.text); continue; }
    // "Schrift hinten 15 cm runter und 5 cm nach links": die zweite Angabe gehört zur selben Schrift
    if (ops.length && !hier[0].was && !hier[0].seiten.length) { const { was, seiten: _, ...mehr } = hier.shift(); Object.assign(ops[ops.length - 1], mehr); }
    ops.push(...hier);
    rest.push(...offen, ...kiHier);
  }
  return { ops, rest: rest.join('. ') };
}

export const istAlles = (was) => !was || /^(alles|alle\s+motive|ganze[sn]?\s+(design|motiv|bild)|design|motive?|bild|aufdruck|druck)$/i.test(was);
export const istSchrift = (was) => /schrift|text|name|nummer|zahl|wort|spruch|slogan|buchstab/i.test(was || '');

// ---------- Bildteile (reine Pixelrechnung, ohne Browser testbar) ----------
// Zusammenhängende Flächen. mask: Uint8Array, gibt Label-Feld und Kästen zurück
export function flaechen(mask, w, h) {
  const lab = new Int32Array(w * h);
  const boxen = [null];
  const st = [];
  for (let s = 0; s < w * h; s++) {
    if (!mask[s] || lab[s]) continue;
    const id = boxen.length;
    const b = { x0: w, y0: h, x1: 0, y1: 0, n: 0 };
    lab[s] = id;
    st.push(s);
    while (st.length) {
      const p = st.pop();
      const x = p % w;
      const y = (p / w) | 0;
      b.n++;
      if (x < b.x0) b.x0 = x;
      if (x > b.x1) b.x1 = x;
      if (y < b.y0) b.y0 = y;
      if (y > b.y1) b.y1 = y;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const q = ny * w + nx;
          if (mask[q] && !lab[q]) { lab[q] = id; st.push(q); }
        }
    }
    boxen.push(b);
  }
  return { lab, boxen };
}

export function dicker(mask, w, h, r) {
  let m = mask;
  for (let n = 0; n < r; n++) {
    const o = new Uint8Array(m);
    for (let y = 1; y < h - 1; y++)
      for (let x = 1; x < w - 1; x++) {
        const p = y * w + x;
        if (!m[p] && (m[p - 1] || m[p + 1] || m[p - w] || m[p + w])) o[p] = 1;
      }
    m = o;
  }
  return m;
}
