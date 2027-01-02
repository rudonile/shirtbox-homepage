// Schrift genau an die verlangte Stelle ("schreib Treff Nix mittig auf die rechte Brust", "quer über die Schulter Treeck").
// Malt die Bild-KI den Text direkt ins Schnittteil, landet er gern am Armloch und wird beim Zuschnitt abgeschnitten. Deshalb
// malt sie hier NUR den Schriftzug auf ein leeres Blatt, und das Programm setzt ihn zentriert, ganz und lesbar in die Zone.
// Nur Textauswertung und Masse (ohne Browser testbar).
import { auftraege } from './pd-wunsch.js?v=73';

const ENDE = '(?![\\wäöüßÄÖÜ])';
const VOR = '(?<![\\wäöüßÄÖÜ])';
const re = (s, f = 'gi') => new RegExp(`${VOR}(?:${s})${ENDE}`, f);
const ANF = '["„“”«»]';
const ZITAT = new RegExp(`${ANF}([^"„“”«»\\n]{1,60})${ANF}`, 'g');

// ---------- Orte ----------
const DAVOR = '(?:(?:ganz|genau|direkt|schön|weiter|bitte)\\s+)*(?:(?:quer|mittig|zentriert|mitten|in\\s+(?:die|der)\\s+mitte|oben|unten|vorne?|hinten)\\s+)*(?:(?:auf|in|an|über|ueber|am|im|aufs|übers|bei|zur?m?|von|vom)\\s+)?(?:(?:die|der|den|dem|das|beiden?|ganzen?|meinen?|meiner|seiner?|ihrer?)\\s+)*';
const SCHULTER = 'schultern?(?:partie|bereich|höhe|hoehe|blätter[n]?)?';
const BAUCH = 'bauch(?:\\s*-?\\s*(?:mitte|bereich|höhe|hoehe|nabel))?|bau(?:ch)?\\s*-?\\s*h(?:ö|oe)he';
const BRUST = 'brust(?:\\s*-?\\s*(?:mitte|bereich|höhe|hoehe|seite|korb|tasche))?';
const SEITE = '(rechte[nrms]?|linke[nrms]?|rechts|links)';
const ORTE = [
  [`${DAVOR}${SEITE}\\s+(?:auf\\s+(?:der|die)\\s+)?(?:${BRUST})`, 'brust'],
  [`${DAVOR}(?:${BRUST})\\s+(?:ganz\\s+)?${SEITE}`, 'brust'],
  [`${DAVOR}${SEITE}\\s+(?:auf\\s+(?:der|die)\\s+)?(?:${SCHULTER})`, 'schulter'],
  [`${DAVOR}(?:${SCHULTER})\\s+${SEITE}`, 'schulter'],
  [`${DAVOR}(?:${SCHULTER})`, 'schulter'],
  [`${DAVOR}(?:${BAUCH})`, 'bauch'],
  [`${DAVOR}(?:${BRUST})`, 'brust'],
];
const HINTEN = `${DAVOR}(?:hinten|rücken(?:teil|mitte)?|ruecken(?:teil)?|rückseite|rueckseite|hinterseite)`;
const VORNE = `${DAVOR}(?:vorne?|vorderseite|vorderteil)`;
const QUER = 'quer|von\\s+links\\s+nach\\s+rechts|von\\s+(?:einer\\s+)?schulter\\s+zu(?:r)?\\s+(?:anderen\\s+)?schulter|über\\s+die\\s+ganze\\s+breite';
const NICHT_WIR = /diagonal|schräg|schraeg|senkrecht|hochkant|rundherum|rund\s*um|darunter|darüber|daneben|dahinter|dazwischen|(?:neben|unterhalb|oberhalb|unter|über)\s+(?:dem|der|den|das|einem|einer)\s+(?!schulter|ganze)|(?:ä|ae)rmel|kragen|nacken|b(?:ü|ue)ndchen|saum/i;
const UMBAU = /(?:^|\s)(?:statt|anstatt|anstelle|ersetz\w*|lösch\w*|entfern\w*|weglassen|weg|ohne|kein\w*|ander\w*|änder\w*|wechsel\w*)(?=\s|$|[.,!])/i;

// ---------- Was ist Text, was ist Beiwerk? ----------
const FARBE = '(?:hell|dunkel|neon|knall)?(?:rot|blau|gr(?:ü|ue)n|gelb|gold|orange|lila|violett|pink|rosa|schwarz|wei(?:ss|ß)|grau|silber|t(?:ü|ue)rkis|braun|beige|creme|mint|bunt)(?:e[nrsm]?|ne[nrsm]?)?';
const SACHE = '(?:\\S*schrift(?:art)?|buchstaben|lettern|farben?|stil|kontur|umrandung|rand|umriss|outline)';
// Halbrund über die Schultern: Das Programm biegt den Schriftzug selbst, das Wort gehört nie zum Text
const RUND = '(?:(?:schön|leicht|ganz|im|in|einem|als)\\s+)*(?:halb\\s*-?\\s*rund(?:e[nrms]?)?|halb\\s*-?\\s*kreis(?:förmig)?|halb\\s*-?\\s*bogen|bogenförmig|gebogen(?:e[nrms]?)?|gewölbt(?:e[nrms]?)?|(?:im|in\\s+einem|als)\\s+(?:\\S+\\s+)?bogen|rund(?=\\s+(?:über|auf)\\s))(?:\\s+geschrieben)?';
const GROESSE = '(?:(?:ganz|sehr|etwas|schön|eher|recht)\\s+)*(?:klein|gross|groß)\\s*-?\\s*(?:geschrieben(?:e[nrms]?)?|schreiben)';
const HOEHE = '(?:(?:etwa|ca\\.?|ungefähr|so)\\s+)*\\d+(?:[.,]\\d+)?\\s*(?:cm|zentimeter)\\s*(?:weiter\\s+)?(?:nach\\s+)?(?:runter|hinunter|herunter|tiefer|unten)';
const BEIWERK = [
  RUND,
  GROESSE,
  HOEHE,
  '(?:(?:etwa|ca\\.?|ungefähr|so|auf|in)\\s+)*(?:der\\s+)?brustwarzen\\s*-?\\s*h(?:ö|oe)he',
  '(?:so\\s*,?\\s*)?(?:dass|das|damit)\\s+(?:(?:man|ich|jeder|alle)\\s+)?(?:(?:es|das|ihn|sie|auch|gut|noch|alles)\\s+)*(?:lesen|sehen|lesbar|sichtbar|erkennen)(?:\\s+(?:kann|können|ist|sein))?',
  '(?:und\\s+)?nicht\\s+(?:so|zu)?\\s*(?:weit|hoch|tief|nahe?)?\\s*(?:nach\\s+)?(?:oben|unten|hoch|tief|klein|gross|am\\s+rand)',
  `(?:in|mit)\\s+(?:[\\wäöüßÄÖÜ-]+\\s+){0,4}${SACHE}`,
  `(?:in|mit)\\s+(?:der\\s+farbe\\s+)?${FARBE}(?:\\s*(?:\\+|und|/|-)\\s*${FARBE})?`,
  'im\\s+\\S+-?\\s*(?:stil|look)',
  '\\d+(?:[.,]\\d+)?\\s*(?:cm|zentimeter|mm)\\s*(?:breit|hoch|gross|groß|lang)?',
  'gut\\s+(?:lesbar|sichtbar|leserlich)|lesbar|leserlich|sichtbar|zentriert|mittig|mitten|in\\s+(?:die|der)\\s+mitte|horizontal|waagrecht|waagerecht',
];
const TUN = '(?:zwar|(?:be|auf|hin|drauf|rein)?schreib(?:en?|t|st)?|geschrieben|draufschreiben|aufschreiben|schrieb|steht|stehen|drucken?|druck|aufdrucken|setzen?|setz|machen?|mach|platzieren?|platzier|kommt|kommen|haben|hätte|möchte|will|wünsche|soll|sollen|sollte|muss|kann|bitte|noch|auch|dann|jetzt|dazu|drauf|darauf|hin|er|sie|es|ich|du|mir|da|dort|dass|gerne|gern|einfach|nur|zusätzlich|nochmals|sein|werden|und|sowie|aber)';
const DING = '(?:(?:der|die|das|den|dem|ein|einen|eine|mein|meinen|meine|unser|unseren|folgenden?|grossen?|kleinen?)\\s+)*(?:schriftzug|aufschrift|beschriftung|schrift|texte?s?|slogan|spruch|worte?|wörter|(?:vor|nach|team|vereins|firmen)?name(?:ns?)?)';
const AUSLOESER = re(`(?:be|auf|hin|drauf|rein)?schreib(?:en?|t|st)?|geschrieben|aufschreiben|draufschreiben|steht|stehen|${DING}`, 'i');
const norm = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9äöüß]/g, '');

// Zone aus einem Stück lesen → { zone, lr, hinten, vorne, quer, ohne (Text ohne Ortsangaben) } oder null
function ort(s) {
  let t = ` ${s} `;
  const o = { zone: '', lr: '', hinten: false, vorne: false, quer: false };
  for (const [muster, zone] of ORTE) {
    const m = t.match(re(muster, 'i'));
    if (!m) continue;
    o.zone = zone;
    o.lr = m[1] ? (/^r/i.test(m[1]) ? 'r' : 'l') : '';
    if (/quer/i.test(m[0])) o.quer = true;
    if (/hinten/i.test(m[0])) o.hinten = true;
    if (/vorn/i.test(m[0])) o.vorne = true;
    t = t.replace(m[0], ' ');
    break;
  }
  if (re(QUER, 'i').test(t)) { o.quer = true; t = t.replace(re(QUER), ' '); }
  if (re(HINTEN, 'i').test(t)) { o.hinten = true; t = t.replace(re(HINTEN), ' '); }
  if (re(VORNE, 'i').test(t)) { o.vorne = true; t = t.replace(re(VORNE), ' '); }
  if (!o.zone && (o.hinten || o.vorne)) o.zone = /(?:^|\s)oben(?:\s|$)/i.test(t) ? 'oben' : 'mitte';
  if (o.quer) o.lr = '';
  return o.zone ? { ...o, ohne: t } : null;
}
// Nach Abzug von Ort, Farbe, Grösse und Füllwörtern bleibt der Text
function kern(s) {
  let t = ` ${s} `;
  for (const b of BEIWERK) t = t.replace(re(b), ' ');
  return t;
}
const sauber = (t) => t.replace(/\s+/g, ' ').replace(/^[\s,.;:–-]+|[\s,.;:–-]+$/g, '').trim();
// Füllwörter nur am Anfang und am Schluss weg, damit "Hopp und Ex" ganz bleibt
function ohneFueller(t) {
  let s = sauber(t);
  const a = new RegExp(`^(?:${TUN}|${DING}|(?:der|die|das|den|dem|oben|unten|gross|groß|klein|fett|dick|schön|auf|in)(?=\\s+.*[A-ZÄÖÜ0-9]))${ENDE}[\\s,:]*`);
  const e = new RegExp(`[\\s,]*${VOR}(?:${TUN}|${DING}|oben|unten|gross|groß|klein|fett|dick|schön|auf|in)$`);
  // Nur Kleingeschriebenes zählt als Füllwort, ausser am Satzanfang
  s = s.replace(/^[A-ZÄÖÜ]\w*/, (w) => (new RegExp(`^(?:${TUN}|der|die|das|den|dem|ein|eine|einen|auf|in|mein|text|schriftzug|aufschrift|schrift|slogan|spruch|name|namen)$`, 'i').test(w) ? w.toLowerCase() : w));
  const ding = (x) => x.replace(new RegExp(`(^|\\s)(Schriftzug|Aufschrift|Beschriftung|Schrift|Texte?|Slogan|Spruch|Worte?|Wörter|(?:Vor|Nach|Team|Vereins|Firmen)?[Nn]ame(?:ns?)?)(?=\\s|:|$)`, 'g'), (m) => m.toLowerCase());
  s = ding(s);
  for (let i = 0; i < 14; i++) { const n = sauber(s.replace(a, '').replace(e, '')); if (n === s) break; s = n; }
  return s;
}
const KEIN_TEXT = /(?:^|\s)(?:eine?[nrms]?|mit|foto|bild|logo|motiv|muster|hintergrund|t-?shirt|shirt|polo|gesicht|kopf|figur|nummer|nr|zahl|wie|wo|aus)(?=\s|$|[.,])/i;

// Ein Stück → { text, stil, seiten, zone, lr, quer, … } oder null
function lies(s) {
  if (NICHT_WIR.test(s)) return null;
  const zitate = [...s.matchAll(ZITAT)].map((m) => m[1].trim());
  const offen = s.replace(ZITAT, ' ');
  const o = ort(offen);
  if (!o) return null;
  let text;
  const rest = ohneFueller(kern(o.ohne));
  if (zitate.length) {
    if (rest) return null; // da ist noch ein Motiv ("Löwe mit „King“ auf der Brust"): das gestaltet die KI zusammen
    text = zitate.join(' ');
  } else {
    if (!AUSLOESER.test(offen)) return null;
    text = rest;
    // "Löwe mit Schriftzug King": vor dem Wort Schriftzug steht ein Motiv
    const vorher = o.ohne.match(/^(.*?)(?:\s(?:mit|und)\s+(?:\S+\s+){0,2})?(?<![\wäöüß])(?:schriftzug|aufschrift|beschriftung|slogan|spruch|text|(?:vor|nach|team|vereins|firmen)?namen?)(?![\wäöüß])/i);
    if (vorher && ohneFueller(kern(vorher[1])).replace(/^(?:der|die|das|den|dem|ein|eine|einen|mein\w*|unser\w*|folgende\w*|\s)+$/i, '')) return null;
    if (KEIN_TEXT.test(text)) return null;
    if (/steht|stehen/i.test(offen) && /^(?:der|die|das|den)\s/.test(text)) return null;
    if (text.length > 40 || text.split(/\s+/).length > 6) return null;
  }
  if (!text) return null;
  return { text, ...angaben(s, o) };
}
function angaben(s, o) {
  const rund = re(RUND, 'i').test(s);
  const tiefer = s.match(re(HOEHE, 'i'));
  const cm = s.replace(re(HOEHE), ' ').match(/(\d+(?:[.,]\d+)?)\s*(cm|zentimeter|mm)\s*(hoch)?/i);
  const mass = cm ? Number(cm[1].replace(',', '.')) * (/^mm/i.test(cm[2]) ? 1 : 10) : 0;
  const seiten = o.hinten && o.vorne ? ['front', 'back'] : o.hinten ? ['back'] : o.vorne ? ['front'] : o.zone === 'schulter' && !o.lr ? ['back'] : ['front'];
  // Halbrund ohne genauen Ort: hinten über die Schulterblätter, vorne über die Brust
  const zone = rund && !o.lr && ['', 'mitte', 'oben'].includes(o.zone) ? (seiten[0] === 'back' ? 'schulter' : 'brust') : o.zone;
  return { stil: s, rund, runter: tiefer ? Number(tiefer[0].match(/\d+(?:[.,]\d+)?/)[0].replace(',', '.')) * 10 : 0, seiten, zone, lr: o.lr, quer: o.quer, breite: cm && !cm[3] ? mass : 0, hoehe: cm?.[3] ? mass : 0, klein: /(?:^|\s)(?:klein|kleine[nrs]?|klein-?geschrieben\w*)(?=\s|$|[.,])/i.test(s), gross: /(?:^|\s)(?:riesig\w*|so gross wie möglich|ganz gross|sehr gross)(?=\s|$|[.,])/i.test(s) };
}

// Ganzen Wunsch trennen: { texte: [...], rest: übriger Wunsch }
const ZUSATZ = (t) => !ohneFueller(kern(ort(t)?.ohne ?? t)); // nur Ort, Farbe oder Füllwörter
// foto = der Kunde hat ein Foto mitgeschickt (kommt ohne Ortsangabe nach vorne)
// neu = auch frei formulierte Texte erkennen (bei Änderungen nur, wenn wirklich etwas dazukommen soll)
export function schriftTeile(wunsch, { foto = false, neu = true } = {}) {
  const texte = [];
  const rest = [];
  const SCHREIB = /^\s*(?:bitte\s+)?schreib/i;
  const alle = [];
  for (const a of auftraege(wunsch)) {
    const v = alle[alle.length - 1];
    // "Schreibe vorne" + "hinten Treff Nix" gehört zusammen; "… und auf die linke Brust Treff Nix" übernimmt das Tunwort
    if (v && SCHREIB.test(v.text) && !lies(v.text) && ort(v.text) && ZUSATZ(v.text) && lies(`schreibe ${a.text}`)) { v.text += ` und ${a.text}`; continue; }
    if (v && lies(v.text) && !a.orte.length && ZUSATZ(a.text)) { v.text += `, ${a.text}`; continue; } // "und zwar so, dass man es lesen kann"
    const erbt = v && SCHREIB.test(v.text) && lies(v.text) && !AUSLOESER.test(a.text) && lies(`schreibe ${a.text}`);
    alle.push({ ...a, text: erbt ? `schreibe ${a.text}` : a.text });
  }
  for (const a of alle) {
    const z = [];
    const t = a.text.replace(ZITAT, (m) => `\u0001${z.push(m) - 1}\u0002`);
    const auf = (s) => s.replace(/\u0001(\d+)\u0002/g, (_, i) => z[i]);
    const stuecke = t.split(/(,\s+(?:und\s+|sowie\s+|dann\s+)?|\s+(?:und|sowie)\s+)/i);
    const gruppen = [];
    for (let i = 0; i < stuecke.length; i += 2) {
      const roh = stuecke[i];
      if (!roh?.trim()) continue;
      const s = auf(roh);
      const g = gruppen[gruppen.length - 1];
      const passt = g && (
        (!ort(s) && ZUSATZ(s)) || // ", damit man es lesen kann", "und in weiss"
        (!ort(s) && lies(g.s) === null && ort(g.s) && /^\s*(?:dort|da|er soll|schreib|steht)/i.test(s)) ||
        (ort(s) && !ort(g.s) && /^\s*(?:bitte\s+)?(?:schreib|und\s+schreib)/i.test(g.s)) || // "Schreibe Hopp und Ex auf den Rücken"
        (ort(s) && ort(g.s) && !lies(g.s) && ZUSATZ(g.s)) || // "Auf die Brust und auf den Rücken schreibe X"
        (ort(s) && lies(g.s) && ZUSATZ(s) && !/["„“”«»]/.test(s) && !AUSLOESER.test(s))); // "… auf die Brust, mittig auf die rechte"
      if (passt) g.s += auf(stuecke[i - 1]) + s; else gruppen.push({ s, vor: i ? auf(stuecke[i - 1]) : '' });
    }
    // "Schreibe auf den Rücken Treeck und auf die linke Brust Treff Nix": das Tunwort gilt für beide
    gruppen.forEach((g, i) => { if (i && /^\s*(?:bitte\s+)?schreib/i.test(gruppen[0].s) && lies(gruppen[i - 1].s) && !AUSLOESER.test(g.s) && lies(`schreibe ${g.s}`)) g.s = `schreibe ${g.s.trim()}`; });
    const hier = gruppen.map((g) => ({ ...g, l: UMBAU.test(g.s.replace(ZITAT, ' ')) ? null : lies(g.s) }));
    if (!hier.some((g) => g.l)) { rest.push(a.text); continue; }
    let r = '';
    hier.forEach((g, i) => {
      if (g.l) { texte.push(g.l); return; }
      // "… quer über die Schulter Treeck, darunter ein Adler": die Seite nicht verlieren
      const l = hier[i - 1]?.l;
      const t2 = l ? g.s.replace(/^\s*darunter/i, `${l.seiten[0] === 'back' ? 'hinten' : 'vorne'} unterhalb der Schrift`) : g.s;
      r += (r ? g.vor : '') + t2;
    });
    if (r.trim()) rest.push(r.trim());
  }
  // Nur "vorne"/"hinten" gesagt, und dort ist noch ein Motiv: Wo der Text dazu passt, entscheidet die KI
  const belegt = new Set(auftraege(rest.join('. ')).flatMap((a) => a.orte));
  if (foto && !belegt.has('back')) belegt.add('front');
  for (const t of texte) if (t.zone === 'mitte' && !/mitt|zentrier/i.test(t.stil) && t.seiten.some((x) => belegt.has(x))) t.zone = 'oben';
  if (!neu) return { texte, rest: texte.length ? rest.join('. ') : String(wunsch || '') };
  // Alles, was anders formuliert ist ("… und dem Schriftzug TreffNix", "oben TreffNix"): Jeder Text soll eine eigene Schrift
  // werden, sonst malt ihn die KI fest ins Bild und er lässt sich nicht mehr ändern.
  const f = freieTexte(rest.join('. '));
  return texte.length || f.texte.length ? { texte: [...texte, ...f.texte], rest: f.rest } : { texte: [], rest: String(wunsch || '') };
}

const WORT = '[A-ZÄÖÜ0-9][\\wäöüÄÖÜß&.\'’-]*';
const TEXTE = `${WORT}(?:\\s+(?:&\\s+)?${WORT}){0,4}`;
const KAMEL = '(?<![\\wäöüß-])[A-ZÄÖÜ][a-zäöüß]+[A-ZÄÖÜ][\\wäöüß]*';
const NENNWORT = '(?:[Ss]chriftzug|[Aa]ufschrift|[Bb]eschriftung|[Ss]chrift|[Tt]ext|[Ss]logan|[Ss]pruch|(?:[Vv]or|[Nn]ach|[Tt]eam|[Vv]ereins|[Ff]irmen)?[Nn]amen?)';
const MUSTER = [
  new RegExp(`${ANF}([^"„“”«»\\n]{1,60})${ANF}`),
  new RegExp(`(?<![\\wäöüß])${NENNWORT}\\s*:?\\s+(${TEXTE})`),
  new RegExp(`(?:steht|stehen|[Ss]chreibe?n?)\\s+(?:(?!(?:eine?[nrm]?|der|die|das|den|dem|mein\\w*|auf|in|im|vor|neben|hinter|am|an|bei|unter|über|mit|zwischen|aus)\\s)[a-zäöüß]+\\s+){0,4}(${TEXTE})`),
  new RegExp(`(?<!(?:^|\\s)(?:[Dd](?:er|ie|as|en|em)|[Ee]ine?[nrm]?|[Zz]wei|[Dd]rei|[Mm]ein\\w*)\\s+(?:[a-zäöüß]+\\s+)?)(?<![\\wäöüß])(${TEXTE})\\s+(?:[a-zäöüß]+\\s+){0,5}(?:steht|stehen|schreiben|geschrieben)\\s*[.!]?$`),
  new RegExp(`(${KAMEL})`),
];
const SPERRE = /(?:ä|ae)rmel|kragen|diagonal|schräg|senkrecht|rundherum|rund\s*um/i;
const KEIN_NAME = new RegExp(`^(?:(?:T-?|Polo-?|Zip-?)?Shirts?|Polos?|ShirtBOX\\S*|[\\d.,]+|${FARBE}|Auf|Am|An|Im|In|Hinten|Vorne?|Oben|Unten|Der|Die|Das|Den|Dem|Eine?[nrm]?|Mit|Und|Er|Sie|Es|Ich|Bitte|Gross|Rücken|Rückseite|Vorderseite|Brust|Bauch|Schultern?|Schreibe?n?|Mach\\w*|Quer|Schrift\\w*|Text|Name)$`, 'i');
const findeText = (s) => { for (const m of MUSTER) { const t = s.match(m); if (t && !KEIN_NAME.test(t[1].trim())) return { text: t[1].replace(/[.,;:]+$/, '').trim(), ganz: t[0] }; } return null; };
function freieTexte(wunsch) {
  const texte = [];
  const rest = [];
  let seite = '';
  for (const a of auftraege(wunsch)) {
    const eigene = a.orte.filter((o) => o === 'front' || o === 'back');
    if (eigene.length === 1) seite = eigene[0];
    if (SPERRE.test(a.text) || UMBAU.test(a.text.replace(ZITAT, ' ')) || !(findeText(a.text) || findeText(ort(a.text)?.ohne ?? ''))) { rest.push(a.text); continue; }
    const z = [];
    const stuecke = a.text.replace(ZITAT, (m) => `\u0001${z.push(m) - 1}\u0002`).split(/(,\s+(?:und\s+)?|\s+(?:und|sowie|mit)\s+)/i).map((s) => s.replace(/\u0001(\d+)\u0002/g, (_, i) => z[i]));
    let r = '';
    for (let i = 0; i < stuecke.length; i += 2) {
      const s = stuecke[i];
      const ohneOrt = /["„“”«»]/.test(s) ? s : ort(s)?.ohne ?? s;
      const t = findeText(ohneOrt);
      const vor = i ? stuecke[i - 1] : '';
      if (!t) { if (s.trim()) r += (r ? vor : '') + s; continue; }
      const o = ort(s.replace(t.text, ' ')) || { zone: '', lr: '', quer: false, hinten: false, vorne: false };
      if (!o.hinten && !o.vorne && !o.zone && seite === 'back') o.hinten = true;
      if (!o.hinten && !o.vorne && seite === 'back' && o.zone !== 'brust' && o.zone !== 'bauch') o.hinten = true;
      const unten = /darunter|unten|unterhalb|(?:^|\s)unter\s/i.test(s);
      if (!o.zone || o.zone === 'mitte' || o.zone === 'oben') o.zone = unten ? 'unten' : /mitt|zentrier/i.test(s) && !r ? 'mitte' : 'oben';
      texte.push({ text: t.text, ...angaben(`${s}${/schrift|farbe|stil/i.test(stuecke[i + 2] || '') ? ` mit ${stuecke[i + 2]}` : ''}`, o) });
      // Was ausser dem Text noch im Stück steht ("Löwe … King"), bleibt Auftrag für die KI
      const mehr = sauber(ohneOrt.replace(t.ganz, ' ').replace(t.text, ' ').replace(re(QUER), ' ').replace(re('darunter|darüber|daneben|dazu|oben|unten'), ' '));
      const k = ohneFueller(kern(ort(mehr)?.ohne ?? mehr)).replace(re('der|die|das|den|dem|ein|eine[nmr]?'), ' ').trim();
      if (k) r += (r ? vor : '') + mehr;
    }
    if (r.trim()) rest.push(r.trim());
  }
  return { texte, rest: rest.join('. ') };
}
// Steht im Wunsch überhaupt etwas von einem Text? (Für ältere Designs, bei denen er fest im Bild ist)
export const textImWunsch = (wunsch) => auftraege(wunsch).some((a) => !(a.orte.length === 1 && a.orte[0] === 'sleeve') && ((/steht|stehen/i.test(a.text) && !/(?:^|\s)(?:eine?[nrm]?|der|die|das|den|zwei|drei)\s.*steh/i.test(a.text)) || /schrift|schreib|(?:^|\s)text|(?:^|\s)\S*name|slogan|spruch|["„“”«»]/i.test(a.text) || new RegExp(KAMEL).test(a.text)));
export const ersterText = (wunsch) => schriftTeile(wunsch).texte[0]?.text || '';

// Änderung: Soll ein schon vorhandener Schriftzug an eine andere Stelle? vorhanden = [Text …]
// → { text ('' = "die Schrift"), … Ort } oder null
export function schriftZiel(schritt, vorhanden = []) {
  if (NICHT_WIR.test(schritt) || UMBAU.test(schritt)) return null;
  // "Mach Rudi halbrund" ohne Ort: bleibt auf seiner Seite
  const ohneOrt = re(RUND, 'i').test(schritt) ? { zone: '', lr: '', hinten: false, vorne: false, quer: false, ohne: schritt.replace(new RegExp(ANF, 'g'), ' ') } : null;
  const o = ort(schritt.replace(new RegExp(ANF, 'g'), ' ')) || ohneOrt;
  if (!o) return null;
  const k = ohneFueller(kern(o.ohne).replace(re('verschieb\\w*|schieb\\w*|rück\\w*|versetz\\w*|nach|gehört|bleib\\w*'), ' '));
  const t = vorhanden.find((v) => norm(v) && norm(k) === norm(v));
  if (!t && (k || !(re(DING, 'i').test(schritt) || (vorhanden.some(norm) && /schrieb|schreib|rund/i.test(schritt))))) return null; // auch "ich will es vorne klein geschrieben"
  // "Schrift auf der Brust rot": beschreibt nur, welche Schrift – Farbwörter meinen eine andere Änderung
  if (re(FARBE, 'i').test(schritt) || /grösser|größer|kleiner|dicker|dünner/i.test(schritt)) return null;
  const a = angaben(schritt, o);
  return { text: t || '', ...a, ...(o === ohneOrt ? { seiten: [], zone: '' } : {}) };
}
export const gleicherText = (a, b) => !!norm(a) && norm(a) === norm(b);

// ---------- Masse ----------
// Waagrechte Strecken des Schnittteils auf Höhe y: [[x0, x1], …]
function strecken(cut, y) {
  const x = [];
  for (let i = 0; i < cut.length; i++) {
    const [ax, ay] = cut[i];
    const [bx, by] = cut[(i + 1) % cut.length];
    if (ay > y !== by > y) x.push(ax + ((y - ay) / (by - ay)) * (bx - ax));
  }
  x.sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i + 1 < x.length; i += 2) out.push([x[i], x[i + 1]]);
  return out;
}
const RAND = 32; // mm bis zur Schnittkante (1 cm Nahtzugabe + gut 2 cm Luft), damit nie ein Buchstabe im Armloch landet

// Platz für einen Schriftzug auf einem Teil. aspekt = Breite/Höhe der Schrift. Alle Masse in mm der Vorlage.
// leiste = vorne in der Mitte liegt Knopfleiste oder Reissverschluss. mal = Umrechnung der cm-Angaben auf die Vorlage
// → { x, y (Mitte), w, h }
export function schriftPlatz(piece, a, aspekt, { leiste = false, mal = 1 } = {}) {
  const { cut, lm } = piece;
  const oben = Math.min(cut[lm.hpsL][1], cut[lm.hpsR][1]);
  const achsel = Math.max(cut[lm.underL][1], cut[lm.underR][1]);
  const unten = Math.max(cut[lm.hemL ?? lm.hemR][1], cut[lm.hemR][1]);
  const tief = achsel - oben;
  const lang = unten - oben;
  const vorne = piece.id === 'front';
  const halb = !!a.lr;
  const hals = Math.max(...cut.filter((p) => Math.abs(p[0]) < 4 && p[1] < achsel).map((p) => p[1]));
  // Hinten beginnt Schrift über die Schultern auf Höhe der Schulterblätter: 10 cm unter dem Halsausschnitt, nie weiter oben
  const abHals = !vorne && !halb && (a.zone === 'schulter' || a.zone === 'oben') ? hals + Math.max(100, a.runter || 0) * mal : 0;
  // Seite des Trägers: vorne ist seine rechte Brust im Bild links, hinten ist rechts auch rechts
  const vz = halb ? ((a.lr === 'r') === vorne ? -1 : 1) : 0;
  const hoehen = {
    brust: halb ? oben + tief * 0.9 - 50 * mal : // linke/rechte Brust: 5 cm über der Brustwarzenhöhe
      oben + tief * 0.9, // etwa Höhe der Brustwarzen
    schulter: halb ? oben + tief * 0.5 : vorne ? oben + tief * 0.66 : oben + tief * 0.46,
    bauch: oben + lang * 0.62,
    oben: vorne ? oben + tief * 0.72 : oben + tief * 0.46,
    mitte: vorne ? oben + lang * 0.42 : oben + lang * (/mitt|zentrier/i.test(a.stil || '') ? 0.45 : 0.4),
    unten: oben + lang * 0.82,
  };
  let y = hoehen[a.zone] ?? hoehen.mitte;
  let maxB = halb ? 150 : a.zone === 'bauch' ? 330 : 360;
  let maxH = halb ? 75 : 110;
  if (a.rund) { maxB = halb ? 170 : 380; maxH = halb ? 110 : 250; }
  if (a.senkrecht) { maxB = 85; maxH = vorne ? 330 : 400; }
  if (a.mass) [maxB, maxH] = a.mass;
  if (a.klein) { maxB *= 0.45; maxH *= 0.45; }
  if (a.gross) { maxB = 420; maxH *= 1.8; }
  if (a.breite) { maxB = a.breite * mal; maxH = 400; }
  if (a.hoehe) { maxH = a.hoehe * mal; maxB = 600; }
  let w = Math.min(maxB, maxH * aspekt);
  let x = 0;
  const start = (hoehen[a.zone] ?? hoehen.mitte) + (abHals ? 0 : (a.runter || 0) * mal);
  y = start;
  for (let n = 0; n < 60; n++) {
    const h = w / aspekt;
    // In der Mitte: unter dem Halsausschnitt bzw. unter der Knopfleiste bleiben
    let yy = abHals ? abHals + h / 2 : y;
    if (!halb) yy = Math.max(yy, (leiste && vorne ? oben + lang * 0.38 : hals + 30) + h / 2);
    yy = Math.min(yy, unten - 45 - h / 2);
    let l = -Infinity;
    let r = Infinity;
    for (let k = 0; k <= 12; k++) {
      const st = strecken(cut, yy - h / 2 + (h * k) / 12);
      const s = (halb ? st.filter(([p, q]) => (vz < 0 ? p < 0 : q > 0)) : st).sort((p, q) => q[1] - q[0] - (p[1] - p[0]))[0] || [0, 0];
      let [p, q] = [s[0] + RAND, s[1] - RAND];
      // Halbe Seite: bis knapp an die Mitte. Am Halsausschnitt endet die Strecke schon früher
      if (vz < 0) q = Math.min(s[1] < 0 ? s[1] - 20 : Infinity, leiste && vorne ? -32 : -16);
      if (vz > 0) p = Math.max(s[0] > 0 ? s[0] + 20 : -Infinity, leiste && vorne ? 32 : 16);
      l = Math.max(l, p);
      r = Math.min(r, q);
    }
    const frei = halb ? r - l : 2 * Math.min(-l, r);
    x = halb ? (l + r) / 2 : 0;
    if (w <= frei + 0.01) { y = yy; break; }
    w = frei > 20 && frei < w ? Math.max(frei, w * 0.94) : w * 0.94;
    y = start;
    if (n === 59) y = yy;
  }
  return { x, y, w, h: w / aspekt };
}

// ---------- Halbrund ----------
// Kreisbogen für einen geraden Schriftzug w × h: Winkel, Radius der Mittellinie und Grösse des gebogenen Bildes.
// Kurze Namen biegen sich weniger stark, sonst würden die Buchstaben verzerrt.
export function bogen(w, h) {
  const winkel = Math.min(2.4, w / (1.7 * h));
  const r = w / winkel;
  return { winkel, r, b: 2 * (r + h / 2) * Math.sin(winkel / 2), hoehe: r + h / 2 - (r - h / 2) * Math.cos(winkel / 2) };
}
// Anweisung an die Bild-KI: Bogen, Grösse und Ort macht das Programm, die KI malt immer eine gerade Zeile
export const nurStil = (stil) => sauber([RUND, GROESSE, HOEHE].reduce((t, b) => t.replace(re(b), ' '), stil));

// Kleine Motive/Logos auf einer Brustseite malt weiter die KI. Damit auch sie ganz auf dem Teil liegen: { lr } oder null
export function brustSeite(wunsch) {
  for (const a of auftraege(wunsch)) {
    const o = ort(a.text);
    if (o?.zone === 'brust' && o.lr && !o.hinten) return o;
  }
  return null;
}
