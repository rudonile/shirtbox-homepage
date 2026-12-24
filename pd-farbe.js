// Shirtfarbe aus dem Wunsch lesen. "T-Shirt rot" heisst: das ganze Shirt genau in EINER Farbe.
// Diese Farbe legt das Programm fest, nicht die Bild-KI.
import { COLORS } from './pd-ai.js?v=39';
import { auftraege, rundum } from './pd-wunsch.js?v=39';

const SHIRT = /^(t-?shirts?|shirts?|polo(-?shirts?)?|zip(-?shirts?)?|hintergrund|grundfarbe|untergrund|stoff|trikot|oberteil)$/;
const FUELL = /^(ich|will|möchte|moechte|hätte|haette|gerne?|gern|ein|eine|einen|einem|das|den|die|der|dem|mein|mach|mache|machen|bitte|soll|sollte|muss|sein|ist|wird|werden|in|ganz|ganze|ganzes|ganzen|komplett|komplettes|vollständig|einfach|nur|jetzt|doch|noch|farbe|farbig|einfarbig|einfarbiges|zu|alles|überall|ueberall|statt|haben|färbe|faerbe|gefärbt|es|vom|auf|du|mir|kräftig|schön|schönes|schlicht|schlichtes)$/;
const MUSTER = /streif|muster|verlauf|verläuf|karier|karo|gepunkt|punkte|tupf|camou|tarn|batik|marmor|himmel|landschaft|galax|weltall|meer|strand|wald|dschungel|skyline|flammen|feuer|blitz|wellen|bunt|mehrfarbig|zweifarbig|regenbogen|collage|allover|überzogen|halb/i;

const schluessel = Object.keys(COLORS).sort((a, b) => b.length - a.length);
const farbe = (w) => schluessel.find((k) => w === k || (w.startsWith(k) && /^(e|er|es|en|em|farben\w*|farbig\w*|ne\w?|ner|nes|nen)?$/.test(w.slice(k.length))));
const woerter = (t) => String(t).replace(/["„“”«»][^"„“”«»]*["„“”«»]/g, ' Zitat ').toLowerCase().split(/[^a-zäöüß-]+/).filter((w) => w && w !== '-');

// Ein Auftrag → { name, rest } wenn darin die Shirtfarbe steht
function ausAuftrag(text, neu) {
  const w = woerter(text);
  const doppelt = (i) => {
    if (w[i].includes('-') && w[i].split('-').filter(farbe).length > 1) return true;
    return /^(und|oder|bis)$/.test(w[i + 1] || '') && farbe(w[i + 2] || '');
  };
  const treffer = (i) => (doppelt(i) ? { mehr: true } : { name: farbe(w[i]) || farbe(w[i].split('-')[0]), rest: w.filter((x, j) => j !== i && !SHIRT.test(x) && !FUELL.test(x)) });
  const f = (x) => !!x && !SHIRT.test(x) && (!!farbe(x) || (x.includes('-') && x.split('-').some(farbe)));
  for (let i = 0; i < w.length; i++) {
    if (f(w[i])) {
      // "rotes Shirt", "rotes einfarbiges Shirt", "rot und grünes Shirt"
      let j = i + 1;
      while (j < w.length && FUELL.test(w[j]) && j - i < 3) j++;
      if (SHIRT.test(w[j] || '')) return i > 1 && /^(und|oder)$/.test(w[i - 1]) && f(w[i - 2]) ? { mehr: true } : treffer(i);
    }
    if (SHIRT.test(w[i])) {
      let j = i + 1;
      while (j < w.length && FUELL.test(w[j])) j++;
      // "Shirt soll rot sein" – aber nicht "Shirt rote Streifen"
      if (f(w[j]) && (farbe(w[j]) === w[j] || w[j].includes('-') || !w[j + 1] || FUELL.test(w[j + 1]))) return treffer(j);
    }
  }
  let i = 0;
  let alles = false;
  while (i < w.length && FUELL.test(w[i])) { if (/^(alles|überall|ueberall)$/.test(w[i])) alles = true; i++; }
  if ((neu || alles) && f(w[i]) && (farbe(w[i]) === w[i] || w[i].includes('-')) && (!w[i + 1] || /^(mit|und)$/.test(w[i + 1]) || FUELL.test(w[i + 1]))) return treffer(i);
  return null;
}

// Gewünschte Shirtfarbe, wenn das Shirt EINE Farbe haben soll: { name, rgb } sonst null. Die letzte Nennung zählt.
export function shirtFarbe(wunsch, neu = true) {
  let out = null;
  auftraege(wunsch).forEach((a, i) => {
    const nurOrt = a.orte.length > 0;
    const r = a.orte.includes('sleeve') || a.orte.includes('trim') && !/shirt|polo/i.test(a.text) ? null : ausAuftrag(a.text, neu && i === 0);
    if (r?.mehr) out = null;
    else if (r?.name) out = r.name;
    // Muster fürs ganze Shirt: dann ist es nicht einfarbig (ein Band am Bund oder ein Motiv vorne zählt nicht)
    if (MUSTER.test(a.text) && (!nurOrt || /shirt|polo|hintergrund/i.test(a.text)) && !rundum(a.text)?.unten) out = null;
  });
  if (!out) return null;
  const h = COLORS[out];
  return { name: out, rgb: [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16)) };
}

// Steht im Auftrag nichts ausser der Shirtfarbe? ("mach das T-Shirt rot")
const nurFarbe = (text, neu) => { const r = ausAuftrag(text, neu); return !!r?.name && !r.rest.length; };

// Änderung aufteilen: Shirtfarbe (macht das Programm) und Rest (macht die KI)
export function farbAenderung(change) {
  const f = shirtFarbe(change, false);
  if (!f) return null;
  return { ...f, rest: auftraege(change).filter((a) => !nurFarbe(a.text, false)).map((a) => a.text.split(/\s*,\s+|\s+und\s+/i).filter((t) => !nurFarbe(t, false)).join(' und ')).join('. ') };
}

// Seite, für die ausdrücklich nichts gewünscht ist: Alle Motive stehen nur vorne → hinten bleibt leer (und umgekehrt)
export function leereSeite(wunsch) {
  let v = false;
  let h = false;
  for (const [i, a] of auftraege(wunsch).entries()) {
    if (rundum(a.text)) return '';
    const leer = /\b(leer|nichts|unbedruckt|kein\w*|ohne)\b/i.test(a.text);
    if (a.orte.includes('front') && !leer) v = true;
    if (a.orte.includes('back') && !leer) h = true;
    if (!a.orte.length && !nurFarbe(a.text, i === 0)) return ''; // Motiv ohne Ortsangabe: die KI darf entscheiden
  }
  return v && !h ? 'back' : h && !v ? 'front' : '';
}
