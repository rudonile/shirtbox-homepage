// Kundenwunsch genau lesen (läuft im Browser, kostet nichts).
// Zerlegt den Text in einzelne Aufträge mit Ort (vorne / hinten / Ärmel / Kragen), damit die KI nichts übersieht und nichts
// auf das falsche Teil kommt. Der Originaltext geht trotzdem immer wörtlich mit – die Liste ist eine zusätzliche Kontrolle.

const ORTE = [
  ['sleeve', /(ä|ae)rmel|sleeve/i],
  ['trim', /kragen|knopfleiste|rei(ss|ß)verschluss|b(ü|ue)ndchen/i],
  ['back', /\bhinten\b|r(ü|ue)cken|r(ü|ue)ckseite|hinterseite|\bnacken/i],
  ['front', /\bvorne?\b|vorder|\bbrust|\bbauch/i],
];
// "nach unten rücken" ist ein Verb, nicht der Rücken
const ohneVerb = (t) => t.replace(/(unten|oben|links|rechts|runter|tiefer|h(?:ö|oe)her|mitte|cm)(\s+zu)?\s+r(?:ü|ue)cken/gi, '$1');
export const orteVon = (t) => ORTE.filter(([, re]) => re.test(ohneVerb(t))).map(([o]) => o);

// Rundherum am Bund/Saum? ("Silhouetten am Bund", "Berge unten rundherum") – "vom Hals bis zum Bund" ist eine Grösse, kein Band
const RUND = /rund\s*(?:her)?um|rings\s*(?:her)?um|umlaufend|einmal herum|ganz herum|ganz(?:er|en)? bund/i;
const BUND = /(?:^|[^\wäöüß])(?:bund|saum|unterkante|saumkante)(?![\wäöüß])/i;
export function rundum(wunsch) {
  let r = null;
  for (const a of auftraege(wunsch)) {
    const t = a.text;
    if (a.orte.includes('sleeve') || a.orte.includes('trim')) continue;
    const bund = BUND.test(t) && !/bis\s+(?:ganz\s+)?(?:zum|an|runter|unten)/i.test(t);
    const einzeln = /logo|schrift|text|name|nummer|spruch|(?:^|\s)(?:ein|eine|einen)\s/i.test(t);
    const unten = bund || /unten/i.test(t);
    if (RUND.test(t) || (bund && !einzeln)) r = { text: t, unten, weg: /weg|entfern|l(?:ö|oe)sch|ohne|kein/i.test(t) };
  }
  return r && !r.weg ? r : null;
}
const NUR_ORT = /^(?:(?:und|auch|sowie|auf|an|am|beim|bei|im|in|der|den|dem|die|das|beiden?|linken?|linker|rechten?|rechter|links|rechts|vorne?|hinten|vorderseite|vorderteil|r(?:ü|ue)ckseite|r(?:ü|ue)cken|r(?:ü|ue)ckenteil|(?:ä|ae)rmeln?|brust)\s*)+$/i;
const ORT_VORNE_IM_SATZ = /^(?:(?:auf|an|am|beim|bei|im|in|der|den|dem|die|das|beiden?|linken?|linker|rechten?|rechter)\s+)*(?:vorn|hinten|vorder|r(?:ü|ue)ck|(?:ä|ae)rmel|brust|bauch|kragen|knopfleiste|rei(?:ss|ß)verschluss|b(?:ü|ue)ndchen)/i;
const GANZES_SHIRT = /shirt|polo|hintergrund|grundfarbe|(ü|ue)berall|alles|komplett/i;
const BEZUG = /^(darunter|dar(ü|ue)ber|daneben|dort|dazu|davor|dahinter|darauf|drauf|drunter|dr(ü|ue)ber)/i;

// 'l' / 'r', wenn genau eine Seite genannt ist
const seite = (t) => { const l = /\blink/i.test(t); const r = /\brecht/i.test(t); return l && !r ? 'l' : r && !l ? 'r' : ''; };

// → [{ text, orte: ['front'|'back'|'sleeve'|'trim', …] }]
export function auftraege(wunsch) {
  const zitate = [];
  const text = String(wunsch || '').replace(/["„“”«»][^"„“”«»\n]{1,120}["„“”«»]/g, (m) => `\u0001${zitate.push(m) - 1}\u0002`);
  const zurueck = (s) => s.replace(/\u0001(\d+)\u0002/g, (_, i) => zitate[i]);
  const out = [];
  // Nach "Nummer 10." beginnt ein neuer Satz, bei "1. FC" oder "1. August" nicht
  const neuerSatz = /(?<=\d\.)\s+(?=(?:Auf|Am|An|Im|In|Vorne?|Hinten|Der|Die|Das|Den|Dem|Ein|Eine|Einen|Kein|Keine|Ohne|Mit|Und|Link|Recht|Beide|Kragen|Ärmel|Aermel|Shirt|Hintergrund|Darunter|Darüber|Daneben|Dazu|Alles|Alle|Bitte|Nur|Oben|Unten|Vorder|Rück)[\wäöü]*(?![\wäöü]))/;
  for (const satz of text.split(new RegExp(`\\n+|(?<=[!?;])\\s+|(?<=[^\\d\\s]\\.)\\s+|${neuerSatz.source}`))) {
    const s = satz.replace(/^\s*(?:Änderung:\s*|[-•*]\s+)/i, '').replace(/[.;]\s*$/, '').trim();
    if (!s) continue;
    // Atome mit ihrem Trennwort davor
    const teile = s.split(/(,\s+(?:und\s+|sowie\s+)?|\s+(?:und|sowie|plus)\s+)/i);
    let akt = null;
    const satzListe = [];
    for (let i = 0; i < teile.length; i += 2) {
      const t = teile[i].trim();
      const trenner = i ? teile[i - 1] : '';
      if (!t) continue;
      const o = orteVon(t);
      const neu = { text: t, orte: o, fuehrt: ORT_VORNE_IM_SATZ.test(t), nurOrt: NUR_ORT.test(t) };
      if (!akt) { satzListe.push((akt = neu)); continue; }
      const dazu = () => { akt.text += trenner + t; akt.orte = [...new Set([...akt.orte, ...o])]; akt.nurOrt = akt.nurOrt && neu.nurOrt; akt.fuehrt = akt.fuehrt || neu.fuehrt; };
      const und = /und|sowie|plus/i.test(trenner);
      // "links eine Dartscheibe, rechts nichts": die zweite Angabe meint den anderen Ärmel
      if (!o.length && akt.orte.includes('sleeve') && seite(t) && seite(akt.text) && seite(t) !== seite(akt.text) && !/daneben|davon/i.test(t)) { neu.orte = ['sleeve']; satzListe.push((akt = neu)); continue; }
      if (akt.nurOrt) dazu(); // "vorne und hinten ein Löwe"
      else if (!o.length && (akt.fuehrt || !akt.orte.length)) dazu(); // "vorne ein Löwe und ein Berg"
      else if (o.length && neu.nurOrt) dazu(); // "ein Löwe vorne und hinten"
      else if (o.length && akt.orte.length && o.every((x) => akt.orte.includes(x)) && !(seite(t) && seite(akt.text) && seite(t) !== seite(akt.text))) dazu();
      else if (o.length && !akt.orte.length && und && !neu.fuehrt && !GANZES_SHIRT.test(akt.text)) dazu(); // "Flagge und Kreuz auf dem Ärmel"
      else satzListe.push((akt = neu));
    }
    // "Darunter der Name Max" gehört zum Auftrag davor
    if (out.length && satzListe.length && !satzListe[0].orte.length && BEZUG.test(satzListe[0].text)) satzListe[0].orte = out[out.length - 1].orte;
    if (out.length && satzListe.length && !satzListe[0].orte.length && out[out.length - 1].orte.includes('sleeve') && seite(satzListe[0].text) && satzListe[0].text.split(/\s+/).length <= 5) satzListe[0].orte = ['sleeve'];
    out.push(...satzListe);
  }
  return out.map((a) => ({ text: zurueck(a.text), orte: a.orte }));
}

// Texte, die gedruckt werden sollen: Buchstabe für Buchstabe vorgeben, damit die KI nichts verschreibt
export function druckTexte(wunsch) {
  const t = String(wunsch || '');
  const out = [];
  for (const m of t.matchAll(/["„“”«»]([^"„“”«»\n]{1,60})["„“”«»]/g)) out.push(m[1].trim());
  for (const m of t.matchAll(/(?:schriftzug|aufschrift|beschriftung|text|slogan|spruch|\bname(?:n)?)\s*:\s*((?:[^\n,.;"„“«»]|(?<=\d)\.(?=\s*\S)){1,60})/gi)) out.push(m[1].trim());
  for (const m of t.matchAll(/(?:nummer|\bnr\.?|r(?:ü|ue)ckennummer)\s*:?\s*(\d{1,4})\b/gi)) out.push(m[1]);
  return [...new Set(out.filter(Boolean))];
}

// Links/rechts am Körper in Bildpositionen übersetzen (die linke Brust des Trägers ist im Vorderteil-Bild rechts)
const TEIL = '(brust\\w*|schulter\\w*)';
export function koerperSeiten(text) {
  return String(text || '')
    .replace(new RegExp(`\\b(link\\w*)\\s+${TEIL}|${TEIL}\\s+links\\b`, 'gi'), (m) => `${m} (Seite des Trägers = auf dem Vorderteil im Bild RECHTS)`)
    .replace(new RegExp(`\\b(recht\\w*)\\s+${TEIL}|${TEIL}\\s+rechts\\b`, 'gi'), (m) => `${m} (Seite des Trägers = auf dem Vorderteil im Bild LINKS)`);
}

// Kontrollliste für Vorder- und Rückenteil (Ärmel und Kragen werden getrennt umgesetzt)
export function kontrollliste(wunsch) {
  const zeilen = [];
  for (const a of auftraege(wunsch)) {
    const v = a.orte.includes('front');
    const h = a.orte.includes('back');
    const ganz = GANZES_SHIRT.test(a.text); // "Rotes Shirt mit Löwe vorne": Rot gilt überall, nicht nur vorne
    if (a.orte.length && !v && !h && !ganz) continue;
    const ort = ganz ? 'WUNSCH – Shirtfarbe/Hintergrund überall, Motive nur am genannten Ort' : v && h ? 'VORNE UND HINTEN' : v ? 'NUR VORNE (linkes Teil)' : h ? 'NUR HINTEN (rechtes Teil)' : 'WUNSCH';
    zeilen.push(`${zeilen.length + 1}. [${ort}] ${koerperSeiten(a.text)}`);
  }
  const texte = druckTexte(zeilen.join('\n'));
  let s = zeilen.join('\n');
  if (texte.length) s += `\nSCHRIFT – exakt diese Zeichen, gleiche Gross-/Kleinschreibung, kein Buchstabe mehr oder weniger:\n${texte.map((t) => `„${t}“ = ${[...t].map((c) => (c === ' ' ? '(Abstand)' : c)).join('·')}`).join('\n')}`;
  return s;
}

// Wunsch für Vorder- und Rückenteil: ohne die reinen Ärmel-Aufträge. Sonst malt die KI z. B. ein Stück Dartscheibe ans Armloch.
export function ohneAermel(wunsch) {
  return String(wunsch || '').split('\n').map((zeile) => {
    const alle = auftraege(zeile);
    if (!alle.some((a) => a.orte.includes('sleeve'))) return zeile;
    return alle.filter((a) => !(a.orte.length === 1 && a.orte[0] === 'sleeve')).map((a) => a.text).join('. ');
  }).filter((z) => z.trim()).join('\n');
}

// Aufträge für die Ärmel (nur diese gehen an die Ärmel-KI)
export const aermelWunsch = (wunsch) => auftraege(wunsch).filter((a) => a.orte.includes('sleeve')).map((a) => a.text).join('\n');

// Welche Ärmel sollen überhaupt etwas bekommen? ("der rechte Ärmel bleibt leer" zählt nicht)
export function aermelSeiten(wunsch) {
  const s = { l: false, r: false };
  for (const a of auftraege(wunsch).filter((x) => x.orte.includes('sleeve'))) {
    const nichts = /\b(leer|nichts?|unbedruckt|frei|neutral|kein(?:e|en|em|er)?|ohne|weglassen|entfernen)\b/i.test(a.text);
    for (const k of seite(a.text) ? [seite(a.text)] : ['l', 'r']) s[k] = !nichts;
    if (/\bnur\b/i.test(a.text) && seite(a.text) && !nichts) s[seite(a.text) === 'l' ? 'r' : 'l'] = false;
  }
  return s;
}

// ---------- Farben, die mit der leeren Vorlage verwechselt werden könnten ----------
export const willWeiss = (w) => /wei(ss|ß)|white|schnee|wolke|creme|cr(è|e)me|elfenbein/i.test(w || '');
const GRAU = '(?:hell|dunkel|mittel|silber)?grau\\w*|silber\\w*|\\w*melier\\w*|gr[ae]y';
const GRUND = '(?:t-?|polo-?|zip-?)?shirts?|polo|hintergrund\\w*|grundfarbe|stoff|untergrund';
// Ist das SHIRT grau gewünscht (nicht nur ein graues Motiv)? Die letzte Nennung zählt.
export function willGrauesShirt(w) {
  const t = String(w || '');
  return new RegExp(`(?:^|[^\\wäöü])(?:${GRAU})\\s+(?:\\S+\\s+)?(?:${GRUND})(?![\\wäöü])|(?:${GRUND})\\s*:?\\s+(?:(?:in|ist|soll|sein|ganz|komplett|bitte|auf|zu)\\s+)*(?:${GRAU})(?=\\s*(?:$|[,.;!]|und\\b|mit\\b|melier))|^\\s*(?:${GRAU})(?:\\s*,|\\s+mit\\b|\\s*$)`, 'im').test(t);
}

// ---------- Änderungen: was darf sich ändern, was bleibt Pixel für Pixel gleich? ----------
const GLOBAL = /hintergrund|grundfarbe|muster|streif|verlauf|farbe|shirt|polo|(ü|ue)berall|alles|ganze|gesamt|komplett|stil\b/i;
const FARBWORT = /rot|blau|gr(ü|ue)n|gelb|gold|orange|lila|violett|pink|rosa|schwarz|wei(ss|ß)|grau|silber|t(ü|ue)rkis|braun|beige|marine|navy|heller|dunkler|mint|creme|neon|bunt/i;
export function aenderung(text) {
  const orte = new Set(auftraege(text).flatMap((a) => (a.orte.length ? a.orte : ['offen'])));
  const ueberall = GANZES_SHIRT.test(text) || !!rundum(text); // "vorne grösser und Hintergrund grün" betrifft alle Teile
  const nur = (o) => !ueberall && orte.has(o) && [...orte].every((x) => x === o || x === 'trim' || x === 'sleeve');
  return {
    rueckenFest: nur('front'), // nur vorne gewünscht → Rückenteil bleibt exakt
    vorneFest: nur('back'),
    aermelFest: !GANZES_SHIRT.test(text) && !orte.has('sleeve') && (!orte.has('offen') || !!rundum(text) || (!GLOBAL.test(text) && !FARBWORT.test(text))),
  };
}
