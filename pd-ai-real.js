// Echte KI (Bild-KI von shirtbox.ch): Die KI malt das Design direkt in die
// Original-Schnittteile. Ablauf:
//   1. Vorlage A: Vorderteil (links) und Rückenteil (rechts) als weisse Flächen
//      auf grauem Grund, exakt in Schnittform (Grösse M). Optional das Kundenbild
//      klein dazwischen. → KI gestaltet beide Teile nach dem Kundenwunsch.
//   2. Vorlage B: links das fertige Ergebnis von 1 als Referenz, rechts beide
//      Ärmel als weisse Flächen. → KI gestaltet die Ärmel passend dazu.
//   3. Aus den Ergebnissen wird jedes Teil genau an seiner Position ausgeschnitten
//      und auf alle Grössen übertragen. Kragen & Knopfleiste: Grundfarbe, ausser
//      der Kunde wünscht es anders.
// Änderungen: die bisherigen Ergebnisse werden mit "nur das ändern" überarbeitet.

import { CONFIG } from './pd-config.js?v=38';
import { buildPattern } from './pd-pattern.js?v=38';
import { parseIdea } from './pd-ai.js?v=38';
import { MODEL, txt } from './pd-model.js?v=38';
import { KI_SCHUTZREGEL } from './pd-schutz.js?v=38';
import { auftraege, kontrollliste, koerperSeiten, aermelWunsch, aermelSeiten, willWeiss, willGrauesShirt, aenderung } from './pd-wunsch.js?v=38';

const W = 1536;
const H = 1024;
const GREY = '#c8c8c8';

// Polo: Die Knopfleiste liegt vorne in der Mitte unter dem Halsausschnitt (oberes Drittel). Dort darf kein Hauptmotiv sein,
// sonst läuft z. B. ein Gesicht in die Knopfleiste und den Kragen hinein.
const KNOPFLEISTE_REGEL = 'KNOPFLEISTE: Vorne in der Mitte, direkt unter dem Halsausschnitt, sitzt die Knopfleiste (ein senkrechter Streifen in der Mitte des Vorderteils, vom Halsausschnitt bis etwa 35 % der Höhe des Vorderteils). Das HAUPTMOTIV vorne (Foto, Gesicht, Person, Tier, grosses Logo, Schriftzug, Nummer) liegt IMMER VOLLSTÄNDIG UNTERHALB der Knopfleiste: es beginnt frühestens bei 38 % der Höhe des Vorderteils (von oben gemessen) und ragt nicht in den Halsausschnitt oder die Knopfleiste. Oben in der Mitte (Halsausschnitt und Knopfleiste) nur Hintergrund/Muster. Erlaubt ist dort nur ein kleines Brustlogo seitlich NEBEN der Knopfleiste, wenn der Kunde es wünscht. Wünscht der Kunde das Motiv ausdrücklich über das GANZE Shirt oder bis zum Hals, dann mach es so gross wie gewünscht; Gesicht, Augen und Schrift liegen trotzdem unterhalb dieses Streifens.';

// Zip-Shirt: gleiche Regel wie die Knopfleiste, nur mit dem Reissverschluss vorne in der Mitte.
const REISSVERSCHLUSS_REGEL = 'REISSVERSCHLUSS: Vorne in der Mitte, direkt unter dem Halsausschnitt, sitzt ein Reissverschluss (ein schmaler senkrechter Streifen in der Mitte des Vorderteils, vom Halsausschnitt bis etwa 35 % der Höhe des Vorderteils). Den Reissverschluss NICHT zeichnen. Das HAUPTMOTIV vorne (Foto, Gesicht, Person, Tier, grosses Logo, Schriftzug, Nummer) liegt IMMER VOLLSTÄNDIG UNTERHALB des Reissverschlusses: es beginnt frühestens bei 38 % der Höhe des Vorderteils (von oben gemessen) und ragt nicht in den Halsausschnitt oder den Reissverschluss. Oben in der Mitte (Halsausschnitt und Reissverschluss) nur Hintergrund/Muster. Erlaubt ist dort nur ein kleines Brustlogo seitlich NEBEN dem Reissverschluss, wenn der Kunde es wünscht. Wünscht der Kunde das Motiv ausdrücklich über das GANZE Shirt oder bis zum Hals, dann mach es so gross wie gewünscht; Gesicht, Augen und Schrift liegen trotzdem unterhalb dieses Streifens.';

const BODY_RULES = txt(`WICHTIG – dies sind KEINE fertigen Shirts, sondern zwei flache Schnittteile eines Polo-Shirts für Allover-Sublimationsdruck:
Links das VORDERTEIL (von aussen gesehen, oben der Halsausschnitt; die linke Brust des Trägers ist im Bild rechts, die rechte Brust links).
Rechts das RÜCKENTEIL (von aussen gesehen, oben der Nacken; links im Bild ist die linke Seite des Trägers).
Jedes Teil steht in einem RECHTECK (weiss = das Schnittteil, leicht grau getönt = Ecken, die beim Zuschnitt weggeschnitten werden). Fülle JEDES RECHTECK VOLLSTÄNDIG bis in alle vier Ecken und Kanten – auch die getönten Ecken mit dem Hintergrund/Muster. Kein Rahmen, kein Rand, keine Kontur, keine Umrisslinie. Lage und Grösse der Rechtecke exakt beibehalten. Alles ausserhalb der Rechtecke bleibt mittelgrau.
Motive, Figuren, Texte und Nummern NUR auf die weisse Fläche und mit etwas Abstand zu deren Umriss (Halsausschnitt, Armlöcher, Schultern, Seiten, Saum), damit beim Zuschnitt nichts angeschnitten wird. In den getönten Ecken nur Hintergrund/Muster.
Die beiden Teile werden an den Seiten zusammengenäht und stehen im Bild genau auf gleicher Höhe (Saum unten auf derselben Linie). Alles, was um das Shirt herumläuft (Streifen, Bänder, Wellen, Farbverläufe, Flächen), muss auf Vorder- und Rückenteil auf EXAKT derselben Bildhöhe liegen, gleich breit sein und an den Aussenkanten nahtlos ineinander übergehen – ohne Versatz zwischen vorne und hinten. Wünscht der Kunde schräge, diagonale oder senkrechte Linien, dann genau so umsetzen.
Das Bild ist eine flache Druckvorlage, KEIN Foto eines Shirts: keine Stofffalten, Nähte, Knöpfe, Kragen, Stoffstruktur und kein Model, das ein Shirt trägt. Motive selbst dürfen Menschen, Schatten, Tiefe oder Fotorealismus haben, wenn der Kunde das wünscht.
${MODEL.id === 'tshirt' ? 'Das Halsbündchen wird separat genäht – nicht zeichnen.' : 'Kragen und Knopfleiste werden separat genäht – nicht zeichnen.'}
${MODEL.id === 'tshirt' ? '' : MODEL.id === 'zip' ? REISSVERSCHLUSS_REGEL : KNOPFLEISTE_REGEL}
SAUM: Das Design läuft bis ganz unten an die Unterkante jedes Rechtecks. Unten KEIN einfarbig grauer Boden, keine graue Strasse, kein grauer Streifen und kein leerer Rand – Skylines, Landschaften und Muster gehen bis zur Unterkante.
Die ÄRMEL sind NICHT in diesem Bild, sie werden separat gestaltet: Alles, was der Kunde für die Ärmel wünscht (z. B. Flagge, Logo oder Text am Ärmel), hier NICHT zeichnen – auch nicht am Rand von Vorder- oder Rückenteil.
Diese technischen Regeln betreffen nur Form und Lage der Teile. WAS gezeichnet wird, bestimmt allein der Kundenwunsch.`) + KI_SCHUTZREGEL;

// Gilt für jeden Aufruf: das Grau ist nur der Bildhintergrund, nie Teil des Designs.
const NO_GREY = `
GANZ WICHTIG: Das mittelgraue Feld ist NUR die leere Fläche um die Rechtecke – es gehört NICHT zum Shirt. Lass keine Stelle eines Rechtecks unbemalt (leeres Vorlagen-Weiss oder Vorlagen-Grau). Weiss und Grau sind nur dort erlaubt, wo der Kunde es wünscht oder das Motiv es braucht. Jedes Rechteck ist vollständig randlos gestaltet.
Wenn der Kunde „Hintergrund“, „nur Hintergrund“, „leer“, „weglassen“ oder „entfernen“ sagt, heisst das: dort nur die Grundfarbe bzw. das Grundmuster des Shirts (z. B. das Blätter- oder Streifenmuster bzw. die Grundfarbe), so als wäre das Motiv nie da gewesen – NICHT grau, NICHT weiss, NICHT leer.`;

// Oberste Regel für jeden Aufruf: der Kundenwunsch gilt wörtlich.
export const EXAKT = `OBERSTE REGEL – DER KUNDENWUNSCH IST EIN VERBINDLICHER AUFTRAG:
- Setze jeden einzelnen Punkt wörtlich um. Nichts weglassen, nichts abschwächen, nichts umdeuten, nichts durch eigene Ideen ersetzen.
- Nichts hinzufügen, was nicht verlangt ist: keine zusätzlichen Motive, Texte, Logos, Verzierungen oder Farben.
- Anzahl exakt (drei = genau 3), Farben exakt wie genannt, Position und Grösse exakt wie genannt, Schrift buchstabengenau.
- Was für vorne verlangt ist, kommt nur nach vorne; was für hinten verlangt ist, nur nach hinten.
- „kein“, „ohne“ und „nur“ streng befolgen.
- Nur was der Kunde offen lässt, gestaltest du passend und zurückhaltend selbst.
- Einzige Ausnahme sind geschützte Inhalte (Abschnitt RECHTE).`;
// Auftrag für Vorder- und Rückenteil: Wunsch zuerst, Technik in der Mitte, Kontrolle am Schluss
export function bodyAuftrag(wish, note = '', change = '') {
  const kopf = change
    ? `AUFTRAG: Im Bild ist ein fertiges Design. ÄNDERE NUR DAS FOLGENDE, alles andere bleibt exakt gleich (Motive, Farben, Position, Grösse, Schrift):\n${koerperSeiten(change)}\n\nZUM VERSTÄNDNIS, der bisherige Wunsch (ist bereits umgesetzt):\n${wish}`
    : `KUNDENWUNSCH (wörtlich):\n${koerperSeiten(wish)}`;
  const liste = kontrollliste(change || wish);
  return `${EXAKT}\n\n${kopf}${note}\n\nTECHNIK DER VORLAGE:\n${BODY_RULES}${NO_GREY}` +
    (liste ? `\n\nKONTROLLE VOR DEM ABGEBEN – jeder Punkt muss im Bild erfüllt sein${change ? ', und sonst darf sich nichts geändert haben' : ' (bei Widerspruch gilt der spätere Punkt)'}:\n${liste}` : '');
}

const sleeveRules = (rf) => txt(`WICHTIG – links im Bild sind Vorderteil und Rückenteil eines Polo-Shirts als fertig gestaltete, flache Schnittteile: nur REFERENZ, nicht verändern.
Rechts sind die zwei ÄRMEL als flache Schnittteile (oben die Ärmelkugel/Schulter, unten der Ärmelsaum): das OBERE Teil ist der ${rf ? 'RECHTE' : 'LINKE'} Ärmel, das UNTERE Teil ist der ${rf ? 'LINKE' : 'RECHTE'} Ärmel des Trägers (steht auch als Beschriftung im grauen Feld darüber), beide von aussen gesehen. Links und rechts NIE verwechseln: „${rf ? 'rechter' : 'linker'} Ärmel“ = OBERES Teil, „${rf ? 'linker' : 'rechter'} Ärmel“ = UNTERES Teil. Die Beschriftungen unverändert stehen lassen.
Jeder Ärmel ist ein weisses RECHTECK – der Ärmel wird später exakt daraus zugeschnitten (die Ecken oben links und oben rechts fallen weg). Fülle JEDES RECHTECK VOLLSTÄNDIG und randlos bis in alle vier Ecken und Kanten mit dem Hintergrund/Muster: keine weisse, graue oder leere Stelle, keine Ärmelform zeichnen, kein Rahmen, keine Kontur. Lage und Grösse exakt beibehalten. Alles ausserhalb der Rechtecke bleibt wie es ist.
Ärmel-Motive (nur wenn ausdrücklich gewünscht) GENAU ZENTRIERT ins Rechteck (waagrecht und senkrecht exakt in der Mitte) und mit grossem Abstand zu allen Rändern, damit beim Zuschnitt nichts angeschnitten wird.
Hintergrund der Ärmel: dieselbe Grundfarbe und – falls vorhanden – dasselbe flächige Muster (z. B. Streifen, Farbverlauf) wie die Referenz, damit das Polo zusammenpasst.
Einzelne Motive, Figuren, Logos, Texte oder Nummern der Referenz (z. B. ein Tier vorne oder hinten) NICHT auf die Ärmel kopieren. Keine eigenen Verzierungen erfinden.
Auf die Ärmel kommt NUR, was der Kunde ausdrücklich für die Ärmel wünscht – genau EINMAL pro gewünschtem Ärmel (oberes Teil = ${rf ? 'RECHTER' : 'LINKER'} Ärmel, unteres Teil = ${rf ? 'LINKER' : 'RECHTER'} Ärmel), exakt zentriert auf der Aussenseite, nicht wiederholt, nicht gekachelt. Sagt der Kunde nichts zu den Ärmeln: KEIN Aufdruck, nur Grundfarbe/Hintergrund des Shirts.
Flache Druckvorlage: keine Stofffalten oder Nähte.`) + KI_SCHUTZREGEL;

// ---------- Vorlagen ----------
function pathMm(ctx, poly, place) {
  ctx.beginPath();
  poly.forEach(([x, y], i) => {
    const [px, py] = place(x, y);
    if (i) ctx.lineTo(px, py);
    else ctx.moveTo(px, py);
  });
  ctx.closePath();
}

// Platzierung eines Teils im Vorlagenbild: Pixel = ox + (x - minX) * k
function placement(piece, x0, y0, wBox, hBox, k) {
  const b = piece.bounds;
  const ox = x0 + (wBox - b.w * k) / 2;
  const oy = y0 + (hBox - b.h * k) / 2;
  return { id: piece.id, k, ox, oy, w: b.w * k, h: b.h * k, place: (x, y) => [ox + (x - b.minX) * k, oy + (y - b.minY) * k] };
}

function canvas() {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  return c;
}

// Druckfläche für die KI: ein Rechteck etwas grösser als das Schnittteil. Die KI muss nur das
// Rechteck randlos füllen – den exakten Zuschnitt macht danach das Programm nach dem Herstellerschnitt.
// Was weggeschnitten wird, ist im Rechteck leicht getönt (dort nur Hintergrund, keine Motive).
export const MARGIN = 18;
function drawWhite(ctx, piece, pl) {
  ctx.fillStyle = '#e6e6e6';
  ctx.fillRect(pl.ox - MARGIN, pl.oy - MARGIN, pl.w + 2 * MARGIN, pl.h + 2 * MARGIN);
  ctx.fillStyle = '#ffffff';
  pathMm(ctx, piece.bleed, pl.place);
  ctx.fill();
}

export function bodyLayout(pattern) {
  const get = (id) => pattern.pieces.find((p) => p.id === id);
  const front = get('front');
  const back = get('back');
  const hMax = Math.max(front.bounds.h, back.bounds.h);
  const wMax = Math.max(front.bounds.w, back.bounds.w);
  const k = Math.min((H - 40 - 2 * MARGIN) / hMax, (W / 2 - 110 - 2 * MARGIN) / wMax);
  // Beide Teile mit dem Saum auf exakt derselben Bildzeile: Seitennähte sind gleich lang,
  // damit liegt alles Waagrechte (Streifen, Bänder) vorne und hinten auf gleicher Höhe.
  const bottom = H - 20 - MARGIN;
  const at = (piece, x0) => {
    const pl = placement(piece, x0, 0, W / 2 - 80, 0, k);
    const oy = bottom - piece.bounds.h * k;
    const b = piece.bounds;
    return { ...pl, oy, place: (x, y) => [pl.ox + (x - b.minX) * k, oy + (y - b.minY) * k] };
  };
  return {
    front: at(front, 20),
    back: at(back, W / 2 + 60),
    logo: { x: W / 2 - 50, y: 30, s: 100 },
  };
}

// rf = rechter Ärmel oben (wenn der Kunde nur den rechten Ärmel erwähnt – die KI malt Ärmel-Motive bevorzugt oben)
export function sleeveLayout(pattern, rf = false) {
  const sl = pattern.pieces.find((p) => p.id === 'sleeve_l');
  const sr = pattern.pieces.find((p) => p.id === 'sleeve_r');
  const x0 = W / 2 + 20;
  const wBox = W / 2 - 40;
  const hBox = (H - 60) / 2;
  const k = Math.min((wBox - 2 * MARGIN) / sl.bounds.w, (hBox - 2 * MARGIN) / sl.bounds.h);
  const yl = rf ? 40 + hBox : 20;
  const yr = rf ? 20 : 40 + hBox;
  return { sleeve_l: placement(sl, x0, yl, wBox, hBox, k), sleeve_r: placement(sr, x0, yr, wBox, hBox, k) };
}

// Wo kommt das Kundenfoto hin? Ohne Angabe gross mitten auf die Brust (es ist das Hauptmotiv).
export function photoSpot(wish = '') {
  // Nur der Auftrag, in dem das Foto vorkommt, bestimmt Ort und Grösse ("Foto hinten, vorne Schriftzug", "kleine Sterne")
  const foto = auftraege(wish).filter((a) => /foto|bild|logo|wappen|emblem|motiv/i.test(a.text));
  const t = (foto.length ? foto.map((a) => a.text).join(' ') : String(wish)).toLowerCase();
  const back = /(rück|rueck|hinten)/.test(t) && !/(vorne|vorder|brust)/.test(t);
  const small = /(klein|logo|brust ?links|linke brust|wappen|emblem)/.test(t) && !/(gross|groß|ganze|riesig)/.test(t);
  return { piece: back ? 'back' : 'front', small };
}

function drawPhoto(ctx, pattern, L, img, wish) {
  const spot = photoSpot(wish);
  const piece = pattern.pieces.find((p) => p.id === spot.piece);
  const pl = L[spot.piece];
  const b = piece.bounds;
  // Masse in mm des Schnittteils
  const size = spot.small ? b.w * 0.24 : b.w * 0.62;
  const cx = spot.small && spot.piece === 'front' ? b.minX + b.w * 0.7 : b.minX + b.w * 0.5;
  const cy = spot.small ? b.minY + b.h * 0.3 : b.minY + b.h * 0.45;
  const s = Math.min(size / img.width, size / img.height);
  let y0 = cy - (img.height * s) / 2;
  const x0 = cx - (img.width * s) / 2;
  // Polo vorne: ein Foto, das die Mitte überdeckt, beginnt erst unter der Knopfleiste (nie im Halsausschnitt/Knopfleiste)
  if (spot.piece === 'front' && pattern.model !== 'tshirt' && x0 < 22 && x0 + img.width * s > -22) {
    const below = (pattern.params.frontNeckDepth || 100) + 148 + 18; // Ende Knopfleiste + Abstand (mm)
    y0 = Math.max(y0, below);
  }
  const [x, y] = pl.place(x0, y0);
  ctx.save();
  pathMm(ctx, piece.cut, pl.place);
  ctx.clip();
  ctx.drawImage(img, x, y, img.width * s * pl.k, img.height * s * pl.k);
  ctx.restore();
}

async function bodyTemplate(pattern, logoImg, wish = '') {
  const L = bodyLayout(pattern);
  const c = canvas();
  const ctx = c.getContext('2d');
  ctx.fillStyle = GREY;
  ctx.fillRect(0, 0, W, H);
  drawWhite(ctx, pattern.pieces.find((p) => p.id === 'front'), L.front);
  drawWhite(ctx, pattern.pieces.find((p) => p.id === 'back'), L.back);
  // Das Kundenfoto steht direkt im Schnittteil, damit die KI daraus gestaltet (und es nicht übersieht).
  if (logoImg) drawPhoto(ctx, pattern, L, logoImg, wish);
  return toBlob(c);
}

export function photoNote(wish) {
  const spot = photoSpot(wish);
  const where = spot.piece === 'back' ? 'im RECHTEN Teil (Rückenteil)' : 'im LINKEN Teil (Vorderteil)';
  const under = spot.piece === 'front' && !spot.small && MODEL.id !== 'tshirt' ? txt('Lass das Foto-Motiv genau dort, wo es eingesetzt ist: vollständig UNTERHALB der Knopfleiste, nicht nach oben in Knopfleiste oder Halsausschnitt verschieben oder vergrössern. ') : '';
  return `\nFOTO DES KUNDEN: Das eingesetzte Foto ${where} ist das HAUPTMOTIV. Das Design MUSS aus diesem Foto entstehen: ` +
    'Übernimm genau dieses Motiv (gleiches Tier, gleiche Person, gleicher Gegenstand, gleiche Form und Farben) gut erkennbar. ' +
    'Du darfst es freistellen (ohne rechteckigen Fotohintergrund), sauber als Druckgrafik umsetzen und das restliche Polo farblich passend zum Foto gestalten. ' +
    under + 'Erfinde KEIN anderes Hauptmotiv und ersetze das Foto nicht durch etwas anderes. Wünscht der Kunde einen Stil oder eine andere Stelle, setze das Foto-Motiv so bzw. dort um. ' +
    'AUSNAHME: Zeigt das Foto eine bekannte Marke oder ein Firmenlogo einer bekannten Marke, ein Vereins- oder Ligawappen, eine Figur aus Film/Comic/Spiel oder eine berühmte Person, übernimm genau diese Teile NICHT (siehe RECHTE) und gestalte dort ein eigenes, neutrales Motiv.';
}

// Einfarbiges Shirt? Dann die genaue Farbe (rgb), sonst null. Entscheidend sind die Ränder der Teile:
// Dort liegt der Hintergrund. Streifen, Verläufe und Muster fallen damit durch.
export function einfarbig(pattern, bodyImg) {
  const c = imgCanvas(bodyImg);
  const d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
  const pls = Object.values(bodyLayout(pattern)).filter((p) => p.id);
  const pts = [];
  for (const pl of pls)
    for (let y = Math.ceil(pl.oy + pl.h * 0.4); y < pl.oy + pl.h - 4; y += 3)
      for (let x = Math.ceil(pl.ox + 4); x < pl.ox + pl.w - 4; x += 3)
        if (x < pl.ox + pl.w * 0.09 || x > pl.ox + pl.w * 0.91 || y > pl.oy + pl.h * 0.94) pts.push((Math.round(y) * W + x) * 4);
  const med = [0, 1, 2].map((k) => pts.map((i) => d[i + k]).sort((m, n) => m - n)[pts.length >> 1]);
  const nah = pts.filter((i) => Math.abs(d[i] - med[0]) + Math.abs(d[i + 1] - med[1]) + Math.abs(d[i + 2] - med[2]) <= 42).length;
  return nah / pts.length >= 0.97 ? med : null;
}

// Referenz für die Ärmel: beim einfarbigen Shirt nur die Farbe zeigen, ohne Motive. Soll der Ärmel etwas von
// vorne/hinten übernehmen ("gleicher Löwe wie vorne"), bleibt die ganze Referenz.
function sleeveReference(pattern, bodyImg, wish) {
  const w = aermelWunsch(wish);
  if (/\b(wie|gleiche?[mnrs]?|(?:der|die|das|den|dem)?selben?|auch|ebenfalls|passend)\b/i.test(w) || auftraege(wish).some((a) => a.orte.includes('sleeve') && a.orte.some((o) => o === 'front' || o === 'back'))) return bodyImg;
  const farbe = einfarbig(pattern, bodyImg);
  if (!farbe) return bodyImg;
  const c = imgCanvas(bodyImg);
  const ctx = c.getContext('2d');
  ctx.fillStyle = `rgb(${farbe.join(',')})`;
  for (const pl of Object.values(bodyLayout(pattern)).filter((p) => p.id)) ctx.fillRect(pl.ox - MARGIN, pl.oy - MARGIN, pl.w + 2 * MARGIN, pl.h + 2 * MARGIN);
  return c;
}

// Einfarbiges Shirt: Ärmel ohne Wunsch exakt in der Shirtfarbe füllen (ohne KI – da kann nichts dazuerfunden werden)
function leereAermel(img, pattern, rf, farbe, seiten) {
  const c = img ? imgCanvas(img) : canvas();
  const ctx = c.getContext('2d');
  if (!img) { ctx.fillStyle = GREY; ctx.fillRect(0, 0, W, H); }
  const L = sleeveLayout(pattern, rf);
  ctx.fillStyle = `rgb(${farbe.join(',')})`;
  for (const k of ['l', 'r']) {
    if (seiten[k]) continue;
    const pl = L[`sleeve_${k}`];
    ctx.fillRect(pl.ox - MARGIN, pl.oy - MARGIN, pl.w + 2 * MARGIN, pl.h + 2 * MARGIN);
  }
  return c;
}
const glatterGrund = (farbe) => (farbe ? `\n\nDER HINTERGRUND IST EINFARBIG: Fülle beide Ärmel-Rechtecke glatt und gleichmässig nur mit rgb(${farbe.join(', ')}). KEINE Pinselstriche, Farbspritzer, Streifen, Muster, Verläufe oder Schmuckränder. Darauf ausschliesslich das ausdrücklich gewünschte Ärmel-Motiv.` : '');

async function sleeveTemplate(pattern, bodyImg, prevSleeves, rf = false, wish = '') {
  const L = sleeveLayout(pattern, rf);
  const c = canvas();
  const ctx = c.getContext('2d');
  ctx.fillStyle = GREY;
  ctx.fillRect(0, 0, W, H);
  // Referenz: das gestaltete Vorder- und Rückenteil, links verkleinert
  // klar abgesetzt von den Ärmeln (sonst vermischt die KI Referenz und Ärmel)
  const rw = W / 2 - 160;
  const rh = (rw * H) / W;
  ctx.drawImage(sleeveReference(pattern, bodyImg, wish), 0, (H - rh) / 2, rw, rh);
  if (prevSleeves) ctx.drawImage(prevSleeves, W / 2, 0, W / 2, H, W / 2, 0, W / 2, H);
  else {
    // Ganzes Rechteck weiss, ohne Ärmelform: Sonst malt die KI nur ungefähr die Form nach und lässt
    // Spitzen leer. Der exakte Zuschnitt passiert danach im Programm.
    ctx.fillStyle = '#ffffff';
    for (const pl of [L.sleeve_l, L.sleeve_r]) ctx.fillRect(pl.ox - MARGIN, pl.oy - MARGIN, pl.w + 2 * MARGIN, pl.h + 2 * MARGIN);
  }
  // Beschriftung im grauen Feld (wird nicht ausgeschnitten): welcher Ärmel ist welcher
  ctx.fillStyle = GREY;
  ctx.fillRect(W / 2, L.sleeve_l.oy - MARGIN - 34, W / 2, 30);
  ctx.fillRect(W / 2, L.sleeve_r.oy - MARGIN - 34, W / 2, 30);
  ctx.fillStyle = '#333';
  ctx.font = 'bold 24px Arial, sans-serif';
  ctx.textBaseline = 'bottom';
  ctx.fillText(`LINKER ÄRMEL (${rf ? 'unten' : 'oben'})`, W / 2 + 30, L.sleeve_l.oy - MARGIN - 8);
  ctx.fillText(`RECHTER ÄRMEL (${rf ? 'oben' : 'unten'})`, W / 2 + 30, L.sleeve_r.oy - MARGIN - 8);
  return toBlob(c);
}

const toBlob = (c) => new Promise((res) => c.toBlob(res, 'image/png'));

// ---------- Prüfen: hat die KI jedes Teil ganz gestaltet? ----------
// Anteil der Pixel in den Schnittteilen, die noch Vorlagen-Grau (oder Vorlagen-Weiss) sind.
function isGrey(d, i) {
  const r = d[i];
  const g = d[i + 1];
  const b = d[i + 2];
  // Vorlagen-Grau (200) inkl. Übergangssaum zum Weiss; reines Weiss (Design) bleibt unangetastet
  return r >= 182 && r <= 244 && g >= 182 && g <= 244 && b >= 182 && b <= 244 && Math.max(r, g, b) - Math.min(r, g, b) <= 12;
}

function pieceMask(pattern, pls) {
  const m = document.createElement('canvas');
  m.width = W;
  m.height = H;
  const ctx = m.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff';
  for (const pl of pls) {
    pathMm(ctx, pattern.pieces.find((p) => p.id === pl.id).bleed, pl.place);
    ctx.fill();
  }
  return ctx.getImageData(0, 0, W, H).data;
}

// schlechtestes Teil zählt (nicht der Durchschnitt)
// Weiss gewünscht: gebrochenes Weiss der KI (z. B. 240) ist Shirt, nur das dunklere Vorlagen-Grau ist "leer"
const restTest = (weissOk) => (weissOk ? isBg : isGrey);
function greyShare(img, pattern, pls, weissOk = false) {
  const leer = restTest(weissOk);
  const c = imgCanvas(img);
  const d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
  let worst = 0;
  for (const pl of pls) {
    const md = pieceMask(pattern, [pl]);
    let n = 0;
    let grey = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (md[i] < 128) continue;
      n++;
      if (leer(d, i) || (!weissOk && d[i] > 245 && d[i + 1] > 245 && d[i + 2] > 245)) grey++;
    }
    if (n) worst = Math.max(worst, grey / n);
  }
  return worst;
}

// Letzte Sicherung: übrig gebliebenes Grau/leeres Weiss in den Teilen weich aus der Umgebung auffüllen
// (Farben fliessen sanft ineinander – keine Streifen wie beim Kopieren der Nachbarpixel).
export function smoothFill(d, fill, w, h) {
  const levels = [];
  let cw = w;
  let ch = h;
  let col = new Float32Array(w * h * 3);
  let wt = new Float32Array(w * h);
  for (let p = 0; p < w * h; p++) {
    if (fill[p]) continue;
    wt[p] = 1;
    col[p * 3] = d[p * 4];
    col[p * 3 + 1] = d[p * 4 + 1];
    col[p * 3 + 2] = d[p * 4 + 2];
  }
  levels.push({ cw, ch, col, wt });
  while (cw > 1 || ch > 1) {
    const nw = Math.ceil(cw / 2);
    const nh = Math.ceil(ch / 2);
    const nc = new Float32Array(nw * nh * 3);
    const nwt = new Float32Array(nw * nh);
    for (let y = 0; y < ch; y++)
      for (let x = 0; x < cw; x++) {
        const p = y * cw + x;
        const q = (y >> 1) * nw + (x >> 1);
        nwt[q] += wt[p];
        nc[q * 3] += col[p * 3];
        nc[q * 3 + 1] += col[p * 3 + 1];
        nc[q * 3 + 2] += col[p * 3 + 2];
      }
    cw = nw;
    ch = nh;
    col = nc;
    wt = nwt;
    levels.push({ cw, ch, col, wt });
  }
  // Farbe je Stufe (normiert); Lücken aus der gröberen Stufe bilinear übernehmen
  let prev = null;
  for (let l = levels.length - 1; l >= 0; l--) {
    const L = levels[l];
    const out = new Float32Array(L.cw * L.ch * 3);
    for (let y = 0; y < L.ch; y++)
      for (let x = 0; x < L.cw; x++) {
        const p = y * L.cw + x;
        let k = 0;
        let c0 = 0;
        let c1 = 0;
        let c2 = 0;
        if (L.wt[p] > 0) {
          k = Math.min(1, L.wt[p]);
          c0 = L.col[p * 3] / L.wt[p];
          c1 = L.col[p * 3 + 1] / L.wt[p];
          c2 = L.col[p * 3 + 2] / L.wt[p];
        }
        if (k < 1 && prev) {
          const gx = Math.min(prev.cw - 1, Math.max(0, (x + 0.5) / 2 - 0.5));
          const gy = Math.min(prev.ch - 1, Math.max(0, (y + 0.5) / 2 - 0.5));
          const x0 = Math.floor(gx);
          const y0 = Math.floor(gy);
          const x1 = Math.min(prev.cw - 1, x0 + 1);
          const y1 = Math.min(prev.ch - 1, y0 + 1);
          const fx = gx - x0;
          const fy = gy - y0;
          for (let c = 0; c < 3; c++) {
            const v =
              (prev.out[(y0 * prev.cw + x0) * 3 + c] * (1 - fx) + prev.out[(y0 * prev.cw + x1) * 3 + c] * fx) * (1 - fy) +
              (prev.out[(y1 * prev.cw + x0) * 3 + c] * (1 - fx) + prev.out[(y1 * prev.cw + x1) * 3 + c] * fx) * fy;
            const own = c === 0 ? c0 : c === 1 ? c1 : c2;
            out[p * 3 + c] = own * k + v * (1 - k);
          }
        } else {
          out[p * 3] = c0;
          out[p * 3 + 1] = c1;
          out[p * 3 + 2] = c2;
        }
      }
    prev = { cw: L.cw, ch: L.ch, out };
  }
  for (let p = 0; p < w * h; p++) {
    if (!fill[p]) continue;
    d[p * 4] = Math.round(prev.out[p * 3]);
    d[p * 4 + 1] = Math.round(prev.out[p * 3 + 1]);
    d[p * 4 + 2] = Math.round(prev.out[p * 3 + 2]);
  }
}

function fillGrey(img, pattern, pls, weissOk = false) {
  const leer = restTest(weissOk);
  const c = imgCanvas(img);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  const id = ctx.getImageData(0, 0, W, H);
  const d = id.data;
  const md = pieceMask(pattern, pls);
  const N = W * H;
  const fill = new Uint8Array(N);
  let todo = 0;
  // Nur Vorlagen-Reste auffüllen, die vom Rand des Teils her erreichbar sind. Graue Stellen IM Motiv
  // (grauer Elefant, Schatten in weissem Fell, silberne Schrift) bleiben unverändert.
  const st = [];
  const push = (p) => { if (md[p * 4] >= 128 && !fill[p] && leer(d, p * 4)) { fill[p] = 1; todo++; st.push(p); } };
  for (let y = 1; y < H - 1; y++)
    for (let x = 1; x < W - 1; x++) {
      const p = y * W + x;
      if (md[p * 4] >= 128 && (md[(p - 1) * 4] < 128 || md[(p + 1) * 4] < 128 || md[(p - W) * 4] < 128 || md[(p + W) * 4] < 128)) push(p);
    }
  while (st.length) { const p = st.pop(); push(p - 1); push(p + 1); push(p - W); push(p + W); }
  if (!todo) return img;
  // Nur innerhalb der Teile auffüllen; Farben ausserhalb der Teile (Vorlagen-Grau) nicht als Quelle nehmen
  for (let p = 0; p < N; p++) if (md[p * 4] < 128 && isGrey(d, p * 4)) fill[p] = 2;
  const src = new Uint8Array(N);
  for (let p = 0; p < N; p++) src[p] = fill[p] ? 1 : 0;
  smoothFill(d, src, W, H);
  ctx.putImageData(id, 0, 0);
  return c;
}

// Die KI verkleinert/verschiebt die Rechtecke oft leicht. Hier wird gemessen, wo sie jedes Rechteck
// tatsächlich gemalt hat, und dieses Stück exakt auf das Vorlagen-Rechteck zurückgestreckt.
const isBg = (d, i) => {
  const r = d[i];
  const g = d[i + 1];
  const b = d[i + 2];
  return r >= 178 && r <= 224 && g >= 178 && g <= 224 && b >= 178 && b <= 224 && Math.max(r, g, b) - Math.min(r, g, b) <= 14;
};
export function findRect(d, w, h, R, pad = 90) {
  const x0 = Math.max(0, Math.floor(R.x - pad));
  const x1 = Math.min(w, Math.ceil(R.x + R.w + pad));
  const y0 = Math.max(0, Math.floor(R.y - pad));
  const y1 = Math.min(h, Math.ceil(R.y + R.h + pad));
  // Zeilen/Spalten, die überwiegend gemalt sind (nur im Kernbereich des erwarteten Rechtecks gezählt)
  const cx0 = Math.floor(R.x + R.w * 0.15);
  const cx1 = Math.ceil(R.x + R.w * 0.85);
  const cy0 = Math.floor(R.y + R.h * 0.15);
  const cy1 = Math.ceil(R.y + R.h * 0.85);
  const rowFull = (y) => {
    let n = 0;
    for (let x = cx0; x < cx1; x += 2) if (!isBg(d, (y * w + x) * 4)) n++;
    return n / ((cx1 - cx0) / 2) > 0.35;
  };
  const colFull = (x) => {
    let n = 0;
    for (let y = cy0; y < cy1; y += 2) if (!isBg(d, (y * w + x) * 4)) n++;
    return n / ((cy1 - cy0) / 2) > 0.35;
  };
  let top = y0;
  while (top < y1 && !rowFull(top)) top++;
  let bot = y1 - 1;
  while (bot > top && !rowFull(bot)) bot--;
  let left = x0;
  while (left < x1 && !colFull(left)) left++;
  let right = x1 - 1;
  while (right > left && !colFull(right)) right--;
  const found = { x: left, y: top, w: right - left + 1, h: bot - top + 1 };
  const sx = found.w / R.w;
  const sy = found.h / R.h;
  // Unplausibel (z. B. Rechteck nicht gefunden) → unverändert lassen
  if (sx < 0.8 || sx > 1.15 || sy < 0.8 || sy > 1.15) return null;
  return found;
}

// Die KI malt beim Ärmel oft ihre eigene Ärmelform statt des ganzen Rechtecks. Hier wird die gemalte
// Form exakt auf den echten Schnitt gezogen: zuerst jede Zeile (gemalte Breite → Schnittbreite), dann jede
// Spalte (gemalte Höhe → Schnitthöhe). So hat jeder Punkt des Schnittteils echten Bildinhalt – nichts wird
// verschmiert oder aufgefüllt. inPiece: Uint8Array (1 = gehört zum Schnittteil inkl. Beschnitt).
export function fitShape(d, w, h, inPiece, R) {
  const x0 = Math.max(0, Math.floor(R.x));
  const x1 = Math.min(w, Math.ceil(R.x + R.w));
  const y0 = Math.max(0, Math.floor(R.y));
  const y1 = Math.min(h, Math.ceil(R.y + R.h));
  const painted = (x, y) => !isGrey(d, (y * w + x) * 4);
  // erste/letzte Stelle mit mindestens 3 Punkten am Stück (einzelne Störpixel zählen nicht)
  const span = (get, a, b, minRun = 3) => {
    let s0 = -1;
    let s1 = -1;
    let run = 0;
    for (let i = a; i < b; i++) {
      run = get(i) ? run + 1 : 0;
      if (run === minRun) {
        s0 = i - minRun + 1;
        break;
      }
    }
    run = 0;
    for (let i = b - 1; i >= a; i--) {
      run = get(i) ? run + 1 : 0;
      if (run === minRun) {
        s1 = i + minRun - 1;
        break;
      }
    }
    return s0 >= 0 && s1 > s0 ? [s0, s1] : null;
  };
  const tmp = new Uint8ClampedArray(Math.max(x1 - x0, y1 - y0) * 4);
  // 1) Zeilen
  for (let y = y0; y < y1; y++) {
    const t = span((x) => inPiece[y * w + x], x0, x1, 1);
    const sp = span((x) => painted(x, y), x0, x1);
    if (!t || !sp) continue;
    for (let x = t[0]; x <= t[1]; x++) {
      const sx = t[1] === t[0] ? sp[0] : sp[0] + ((x - t[0]) * (sp[1] - sp[0])) / (t[1] - t[0]);
      const a = Math.floor(sx);
      const f = sx - a;
      const b = Math.min(sp[1], a + 1);
      for (let c = 0; c < 4; c++) tmp[(x - t[0]) * 4 + c] = d[(y * w + a) * 4 + c] * (1 - f) + d[(y * w + b) * 4 + c] * f;
    }
    for (let x = t[0]; x <= t[1]; x++) for (let c = 0; c < 4; c++) d[(y * w + x) * 4 + c] = tmp[(x - t[0]) * 4 + c];
  }
  // 2) Spalten
  for (let x = x0; x < x1; x++) {
    const t = span((y) => inPiece[y * w + x], y0, y1, 1);
    const sp = span((y) => painted(x, y), y0, y1);
    if (!t || !sp) continue;
    for (let y = t[0]; y <= t[1]; y++) {
      const sy = t[1] === t[0] ? sp[0] : sp[0] + ((y - t[0]) * (sp[1] - sp[0])) / (t[1] - t[0]);
      const a = Math.floor(sy);
      const f = sy - a;
      const b = Math.min(sp[1], a + 1);
      for (let c = 0; c < 4; c++) tmp[(y - t[0]) * 4 + c] = d[(a * w + x) * 4 + c] * (1 - f) + d[(b * w + x) * 4 + c] * f;
    }
    for (let y = t[0]; y <= t[1]; y++) for (let c = 0; c < 4; c++) d[(y * w + x) * 4 + c] = tmp[(y - t[0]) * 4 + c];
  }
}

// Wo hat die KI den Ärmel wirklich gemalt? Grösste zusammenhängende bemalte Fläche im Bereich
// (Raster 6 px; kleine Stücke wie Beschriftungen fallen weg). Liefert das umschliessende Rechteck.
export function findBlob(d, w, h, area, cell = 6, leer = isGrey) {
  const gx0 = Math.floor(area.x / cell);
  const gy0 = Math.floor(area.y / cell);
  const gw = Math.floor(area.w / cell);
  const gh = Math.floor(area.h / cell);
  const on = new Uint8Array(gw * gh);
  for (let j = 0; j < gh; j++)
    for (let i = 0; i < gw; i++) {
      let n = 0;
      let k = 0;
      for (let y = (gy0 + j) * cell; y < (gy0 + j + 1) * cell && y < h; y += 2)
        for (let x = (gx0 + i) * cell; x < (gx0 + i + 1) * cell && x < w; x += 2) {
          k++;
          if (!leer(d, (y * w + x) * 4)) n++;
        }
      on[j * gw + i] = k && n / k > 0.6 ? 1 : 0;
    }
  const seen = new Uint8Array(gw * gh);
  let best = null;
  const stack = [];
  for (let s0 = 0; s0 < gw * gh; s0++) {
    if (!on[s0] || seen[s0]) continue;
    let cnt = 0;
    let minI = gw;
    let maxI = -1;
    let minJ = gh;
    let maxJ = -1;
    stack.push(s0);
    seen[s0] = 1;
    while (stack.length) {
      const q = stack.pop();
      const i = q % gw;
      const j = (q - i) / gw;
      cnt++;
      if (i < minI) minI = i;
      if (i > maxI) maxI = i;
      if (j < minJ) minJ = j;
      if (j > maxJ) maxJ = j;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ni = i + di;
        const nj = j + dj;
        if (ni < 0 || nj < 0 || ni >= gw || nj >= gh) continue;
        const nq = nj * gw + ni;
        if (on[nq] && !seen[nq]) {
          seen[nq] = 1;
          stack.push(nq);
        }
      }
    }
    if (!best || cnt > best.cnt) best = { cnt, minI, maxI, minJ, maxJ };
  }
  if (!best || best.cnt < 50) return null;
  return {
    x: (gx0 + best.minI) * cell,
    y: (gy0 + best.minJ) * cell,
    w: (best.maxI - best.minI + 1) * cell,
    h: (best.maxJ - best.minJ + 1) * cell,
  };
}

// Fransen und leere Ecken der KI-Ärmelform (Vorlagen-Grau/-Weiss), die vom Rand der gemalten Fläche her
// erreichbar sind, weich aus der Umgebung auffüllen. Weisse/graue Stellen IM Motiv (z. B. weisse Schrift)
// berühren den Rand nicht und bleiben unverändert. Es wird nichts gestreckt oder kopiert – keine Streifen.
const unpainted = (d, i) => isGrey(d, i) || (d[i] > 249 && d[i + 1] > 249 && d[i + 2] > 249);
export function fillFromEdge(ctx, f, test = unpainted) {
  const x0 = Math.max(0, Math.floor(f.x)), y0 = Math.max(0, Math.floor(f.y));
  const w = Math.min(W - x0, Math.ceil(f.w)), h = Math.min(H - y0, Math.ceil(f.h));
  if (w < 4 || h < 4) return 0;
  const id = ctx.getImageData(x0, y0, w, h);
  const d = id.data;
  const fill = new Uint8Array(w * h);
  const st = [];
  const push = (x, y) => { const q = y * w + x; if (!fill[q] && test(d, q * 4)) { fill[q] = 1; st.push(q); } };
  for (let x = 0; x < w; x++) { push(x, 0); push(x, h - 1); }
  for (let y = 0; y < h; y++) { push(0, y); push(w - 1, y); }
  let n = 0;
  while (st.length) {
    const q = st.pop(); n++;
    const x = q % w, y = (q - x) / w;
    if (x > 0) push(x - 1, y); if (x < w - 1) push(x + 1, y); if (y > 0) push(x, y - 1); if (y < h - 1) push(x, y + 1);
  }
  // einzelne graue Fransen-Punkte, die knapp nicht verbunden sind, ebenfalls mitnehmen (2 px Umgebung)
  const grow = fill.slice();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (fill[y * w + x]) continue;
    if (!(test === unpainted ? isGrey : test)(d, (y * w + x) * 4)) continue;
    for (let dy = -2; dy <= 2 && !grow[y * w + x]; dy++) for (let dx = -2; dx <= 2; dx++) {
      const xx = x + dx, yy = y + dy;
      if (xx >= 0 && yy >= 0 && xx < w && yy < h && fill[yy * w + xx]) { grow[y * w + x] = 1; n++; break; }
    }
  }
  if (!n) return 0;
  // Fläche fast ganz weiss (weisses Shirt): Weiss ist gewollt – dann nur die grauen Vorlagen-Reste auffüllen
  if (n >= w * h * 0.9) return test === unpainted ? fillFromEdge(ctx, f, isGrey) : 0;
  smoothFill(d, grow, w, h);
  ctx.putImageData(id, x0, y0);
  return n / (w * h);
}
// Ausschnitt auf das Seitenverhältnis des Ziels bringen, MITTIG (das Motiv bleibt in der Mitte, nichts wird verzerrt)
export function centerCrop(r, aspect) {
  if (r.w / r.h > aspect) { const nw = r.h * aspect; return { x: r.x + (r.w - nw) / 2, y: r.y, w: nw, h: r.h }; }
  const nh = r.w / aspect;
  return { x: r.x, y: r.y + (r.h - nh) / 2, w: r.w, h: nh };
}

function normalize(img, pls, pattern = null, weissOk = false) {
  const c = imgCanvas(img);
  const d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
  const src = imgCanvas(img);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  const sleeves = pattern ? pls.filter((pl) => String(pl.id).startsWith('sleeve')) : [];
  for (const pl of pls) {
    const R = { x: pl.ox - MARGIN, y: pl.oy - MARGIN, w: pl.w + 2 * MARGIN, h: pl.h + 2 * MARGIN };
    if (sleeves.includes(pl)) {
      // Die KI malt Ärmel oft deutlich kleiner/verschoben: in seiner Bildhälfte (rechts, oben bzw. unten) suchen
      const top = pl.oy + pl.h / 2 < H / 2;
      const area = { x: W / 2 - 40, y: top ? 0 : H / 2, w: W / 2 + 40, h: H / 2 };
      const f = findBlob(d, W, H, area, 6, restTest(weissOk));
      // Viel kleiner als der Ärmel? Dann ist es nur das Motiv, nicht der Ärmel: NIE auf den ganzen Ärmel vergrössern.
      if (!f || f.w < R.w * 0.55 || f.h < R.h * 0.55) continue;
      // Leere Ecken/Fransen der KI-Form weich auffüllen, dann die GANZE gemalte Fläche mittig auf das
      // Seitenverhältnis des Ärmel-Rechtecks (inkl. Beschnitt) bringen und das ganze Rechteck damit füllen:
      // bis über alle Kanten, ohne Lücken, ohne Streifen, die Mitte der KI liegt genau auf der Mitte des Ärmels.
      fillFromEdge(src.getContext('2d', { willReadFrequently: true }), f, weissOk ? isBg : unpainted);
      const crop = centerCrop(f, R.w / R.h);
      ctx.fillStyle = GREY;
      ctx.fillRect(R.x, R.y, R.w, R.h);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(src, crop.x, crop.y, crop.w, crop.h, R.x, R.y, R.w, R.h);
      continue;
    }
    const f = findRect(d, W, H, R);
    if (!f) continue;
    ctx.drawImage(src, f.x, f.y, f.w, f.h, R.x, R.y, R.w, R.h);
  }
  // (Früher wurde hier jede Zeile/Spalte einzeln auf den Schnitt gestreckt – das gab Streifen und verschob das Motiv.)
  fixBottomBand(c, pls.filter((pl) => pl.id === 'front' || pl.id === 'back'));
  return c;
}

// Grauer Streifen unten (Rückmeldung 21.12.2026, Druckbogen „Treff Nix Rudi“): Die KI malt manchmal
// unten im Rechteck einen einfarbig grauen Boden, das Design reicht dann nicht bis zum Saum.
// Erkennen: unterste Zeilen fast ganz in EINER grauen Farbe, die im übrigen Teil kaum vorkommt.
// Dann wird das Design darüber auf die ganze Höhe gezogen (Vorder- und Rückenteil gleich, damit alles
// Waagrechte vorne und hinten auf derselben Höhe bleibt).
export function bottomBand(d, w, h) {
  const at = (x, y) => (y * w + x) * 4;
  const xs = [];
  for (let x = Math.floor(w * 0.08); x < w * 0.92; x += 2) xs.push(x);
  const rows = [];
  for (let y = h - 3; y > h - 3 - Math.max(6, h * 0.012); y -= 2) rows.push(y);
  const ch = [0, 1, 2].map((c) => rows.flatMap((y) => xs.map((x) => d[at(x, y) + c])).sort((a, b) => a - b)[(rows.length * xs.length) >> 1]);
  const sat = Math.max(...ch) - Math.min(...ch);
  const lum = (ch[0] + ch[1] + ch[2]) / 3;
  if (sat > 22 || lum < 35 || lum > 235) return 0;
  const near = (i) => Math.abs(d[i] - ch[0]) + Math.abs(d[i + 1] - ch[1]) + Math.abs(d[i + 2] - ch[2]) < 42;
  let band = 0;
  for (let y = h - 1; y > h * 0.75; y--) {
    let n = 0;
    for (const x of xs) if (near(at(x, y))) n++;
    if (n / xs.length < 0.7) break;
    band = h - y;
  }
  if (band < h * 0.015 || band > h * 0.2) return 0;
  // Kommt die Farbe auch sonst im Teil vor (z. B. graues Shirt)? Dann ist sie gewollt.
  let n = 0;
  let all = 0;
  for (let y = Math.floor(h * 0.05); y < h * 0.7; y += 3)
    for (const x of xs) {
      all++;
      if (near(at(x, y))) n++;
    }
  if (n / all > 0.12) return 0;
  return band + Math.ceil(h * 0.004); // etwas Reserve für den weichen Übergang
}

function fixBottomBand(c, pls) {
  if (!pls.length) return;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  const rects = pls.map((pl) => ({ x: Math.round(pl.ox - MARGIN), y: Math.round(pl.oy - MARGIN), w: Math.round(pl.w + 2 * MARGIN), h: Math.round(pl.h + 2 * MARGIN) }));
  const bands = rects.map((R) => bottomBand(ctx.getImageData(R.x, R.y, R.w, R.h).data, R.w, R.h));
  const band = Math.max(...bands);
  if (!band) return;
  const src = document.createElement('canvas');
  src.width = c.width;
  src.height = c.height;
  src.getContext('2d').drawImage(c, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  rects.forEach((R, i) => {
    const b = bands[i] ? band : 0;
    if (!b) return;
    ctx.drawImage(src, R.x, R.y, R.w, R.h - b, R.x, R.y, R.w, R.h);
  });
}

// KI-Aufruf mit Prüfung: bleibt Vorlage in einem Teil stehen, neu versuchen, dann Rest füllen.
// Weiss zählt nur als "leer", wenn der Kunde kein Weiss wünscht (sonst würde ein weisses Shirt als Fehler gelten).
// basis = Anteil, der im bisherigen Design schon so war (bei Änderungen).
async function callChecked(prompt, blob, pattern, pls, retry, wish = '', photo = false, basis = 0) {
  const weissOk = willWeiss(wish);
  const grau = willGrauesShirt(wish);
  const lauf = async (p, b) => normalize(await callAI(p, b), pls, pattern, weissOk || grau);
  const anteil = (img) => greyShare(img, pattern, pls, weissOk);
  let img = await lauf(prompt, blob);
  // Graues Shirt gewünscht: Grau ist gewollt – nichts prüfen oder füllen.
  if (grau) return img;
  let share = anteil(img);
  // Mit Kundenfoto: Graue/weisse Stellen können zum Foto-Motiv gehören – nur bei grossen leeren Flächen einmal neu.
  const grenze = basis + (photo ? 0.2 : 0.04);
  for (let n = 0; n < (photo ? 1 : 2) && share > grenze && retry; n++) {
    const again = await lauf(retry.prompt, await retry.blob());
    const s2 = anteil(again);
    if (s2 < share) {
      img = again;
      share = s2;
    }
  }
  return photo ? img : fillGrey(img, pattern, pls, weissOk);
}

// ---------- KI-Aufruf ----------
async function callAI(prompt, imageBlob) {
  const fd = new FormData();
  fd.set('mode', 'edit');
  fd.set('prompt', prompt);
  fd.set('image', imageBlob, 'schnittteile.png');
  const r = await fetch(`${CONFIG.aiEndpoint}/generate`, { method: 'POST', body: fd, signal: AbortSignal.timeout(200000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Die KI ist momentan nicht erreichbar.');
  const b64 = j.data?.[0]?.b64_json;
  if (!b64) throw new Error('Die KI hat kein Bild geliefert.');
  const img = new Image();
  img.src = `data:image/png;base64,${b64}`;
  await img.decode();
  return img;
}

// ---------- Grundfarbe aus dem Ergebnis (für Kragen & Knopfleiste) ----------
function dominantColor(img, pls, pattern) {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, W, H);
  const data = ctx.getImageData(0, 0, W, H).data;
  const mask = document.createElement('canvas');
  mask.width = W;
  mask.height = H;
  const m = mask.getContext('2d', { willReadFrequently: true });
  m.fillStyle = '#fff';
  for (const pl of pls) {
    pathMm(m, pattern.pieces.find((p) => p.id === pl.id).cut, pl.place);
    m.fill();
  }
  const md = m.getImageData(0, 0, W, H).data;
  const counts = new Map();
  for (let i = 0; i < data.length; i += 4 * 3) {
    if (md[i] < 128) continue;
    const key = ((data[i] >> 4) << 8) | ((data[i + 1] >> 4) << 4) | (data[i + 2] >> 4);
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  let best = 0;
  let bestN = -1;
  for (const [k, n] of counts) if (n > bestN) [best, bestN] = [k, n];
  const ch = (v) => ((v << 4) | 8).toString(16).padStart(2, '0');
  return `#${ch((best >> 8) & 15)}${ch((best >> 4) & 15)}${ch(best & 15)}`;
}

// ---------- Ebenen: Ausschnitt je Teil, auf jede Grösse skaliert ----------
function cropLayer(map) {
  return {
    draw(ctx, box, piece) {
      const src = map[piece.id];
      if (!src) return;
      ctx.save();
      let b = box;
      if (piece.mirrored) {
        // render.js spiegelt gespiegelte Teile – hier zurück, das KI-Bild ist schon seitenrichtig
        ctx.scale(-1, 1);
        b = piece.bounds;
      }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(src.img, src.pl.ox, src.pl.oy, src.pl.w, src.pl.h, b.minX, b.minY, b.w, b.h);
      ctx.restore();
    },
  };
}

function buildDesign(state, pattern, wish) {
  const bodyL = bodyLayout(pattern);
  const slL = sleeveLayout(pattern, !!state.rf);
  const idea = parseIdea(wish);
  const background = dominantColor(state.body, [bodyL.front, bodyL.back], pattern);
  return {
    source: 'ai',
    idea,
    background,
    trim: idea.trim, // null = Kragen & Knopfleiste in Grundfarbe
    ai: state,
    layers: {
      front: cropLayer({ front: { img: state.body, pl: bodyL.front } }),
      back: cropLayer({ back: { img: state.body, pl: bodyL.back } }),
      sleeve: cropLayer({ sleeve_l: { img: state.sleeves, pl: slL.sleeve_l }, sleeve_r: { img: state.sleeves, pl: slL.sleeve_r } }),
      collar: null,
      placket: null,
    },
  };
}

// Welcher Ärmel ist gemeint? 'r', 'l' oder '' (beide/keiner)
export function sleeveFocus(text) {
  const t = (text || '').toLowerCase();
  const r = /recht\w*\s+(ä|ae)rmel|(ä|ae)rmel\w*\s+(rechts|recht)/.test(t);
  const l = /link\w*\s+(ä|ae)rmel|(ä|ae)rmel\w*\s+(links|link)/.test(t);
  return r && !l ? 'r' : l && !r ? 'l' : '';
}
// Seitenangaben des Kunden in Bildpositionen übersetzen (die KI verwechselt sonst links/rechts)
export function markSides(text, rf) {
  const pos = (side) => ((side === 'r') === rf ? 'OBERE' : 'UNTERE');
  return (text || '')
    .replace(/(recht\w*)(\s+)((ä|ae)rmel\w*)/gi, (m) => `${m} (= das ${pos('r')} Ärmelteil im Bild)`)
    .replace(/(link\w*)(\s+)((ä|ae)rmel\w*)/gi, (m) => `${m} (= das ${pos('l')} Ärmelteil im Bild)`);
}

// ---------- Ärmel: nur bedrucken, wenn der Kunde es ausdrücklich wünscht ----------
// Nur die Aufträge des Kundenwunsches, die die Ärmel betreffen, gehen an die Ärmel-KI. Ohne solchen Satz bekommt
// die KI gar keinen Kundenwunsch, sondern die feste Anweisung "nur Grundfarbe/Hintergrund".
export const sleeveWish = (text) => aermelWunsch(text);
const PLAIN_SLEEVES = `ÄRMELWUNSCH DES KUNDEN: KEINER.
Die Ärmel bekommen deshalb AUSSCHLIESSLICH die Grundfarbe bzw. den flächigen Hintergrund (z. B. Muster, Streifen, Farbverlauf) der Referenz – so als gäbe es auf dem Shirt gar keine Motive.
KEINE Motive, Logos, Texte, Namen, Nummern, Flaggen, Wappen, Figuren, Verzierungen oder Akzentstreifen auf die Ärmel.`;
const CENTER_SLEEVES = `Jedes gewünschte Ärmel-Motiv bzw. jeder gewünschte Ärmel-Text genau EINMAL pro gewünschtem Ärmel, exakt ZENTRIERT (waagrecht und senkrecht in der Mitte der Ärmel-Aussenseite). Was nicht ausdrücklich für die Ärmel gewünscht ist, kommt NICHT auf die Ärmel. Das Motiv selbst genau so schlicht wie beschrieben: keine Nummer, kein Text und kein Symbol darin oder daneben, wenn der Kunde es nicht verlangt. Rest des Ärmels: Grundfarbe/Hintergrund der Referenz.`;
export function sleevePrompt(rf, wish, change = null) {
  const all = sleeveWish(wish);
  if (!all) return `${sleeveRules(rf)}${NO_GREY}\n\n${PLAIN_SLEEVES}`;
  const base = `${EXAKT}\n\n${sleeveRules(rf)}${NO_GREY}\n\n${CENTER_SLEEVES}\n\nÄRMELWUNSCH DES KUNDEN:\n${markSides(all, rf)}`;
  const now = change != null ? sleeveWish(change) : '';
  return now ? `${base}\n\nNEUE ÄNDERUNG AN DEN ÄRMELN (hat Vorrang, sonst alles beibehalten):\n${markSides(now, rf)}` : base;
}

// Neues Design
export async function aiNewDesign({ prompt, logoImg, onStep = () => {} }) {
  const pattern = buildPattern('M');
  const logoNote = logoImg ? photoNote(prompt) : '';
  const bodyPls = Object.values(bodyLayout(pattern)).filter((p) => p.id);
  const rf = sleeveFocus(prompt) === 'r';
  const slPls = Object.values(sleeveLayout(pattern, rf));
  onStep('Die KI gestaltet Vorder- und Rückenteil … (ca. 1 Min.)');
  const bodyPrompt = bodyAuftrag(prompt, logoNote);
  const bodyBlob = () => bodyTemplate(pattern, logoImg, prompt);
  const body = await callChecked(bodyPrompt, await bodyBlob(), pattern, bodyPls, { prompt: bodyPrompt, blob: bodyBlob }, prompt, !!logoImg);
  const farbe = einfarbig(pattern, body);
  const seiten = aermelSeiten(prompt);
  if (farbe && !seiten.l && !seiten.r) return buildDesign({ body, sleeves: leereAermel(null, pattern, rf, farbe, seiten), wish: prompt, rf, logo: logoImg || null }, pattern, prompt);
  onStep('Die KI gestaltet die Ärmel passend dazu … (ca. 1 Min.)');
  const slPrompt = sleevePrompt(rf, prompt) + glatterGrund(farbe);
  const slBlob = () => sleeveTemplate(pattern, body, null, rf, prompt);
  let sleeves = await callChecked(slPrompt, await slBlob(), pattern, slPls, { prompt: slPrompt, blob: slBlob }, prompt);
  if (farbe) sleeves = leereAermel(sleeves, pattern, rf, farbe, seiten);
  return buildDesign({ body, sleeves, wish: prompt, rf, logo: logoImg || null }, pattern, prompt);
}

// Welche Teile betrifft eine Änderung?
const STOP = /^(und|oder|mit|ohne|der|die|das|den|dem|des|ein|eine|einen|einem|bitte|soll|sollen|sein|ist|mach|mache|machen|auch|nur|in|im|ich|will|möchte|moechte|hätte|haette|gerne|gern|farbe|farbig|farben|statt|anstatt|neu|neuen|neue|neuer|jetzt|lieber|doch|beim|am|an|auf|zu|wie|so)$/;
export function changeTargets(change) {
  const t = (change || '').toLowerCase();
  const words = t.split(/[^a-zäöüß]+/).filter(Boolean);
  const collar = /kragen|knopfleiste|reissverschluss|reißverschluss|bündchen|buendchen/.test(t);
  // Nur Kragen/Knopfleiste + Farbe → ohne KI sofort umsetzen
  const rest = words.filter((w) => !/^(kragen|stehkragen|knopfleiste|reissverschluss|reißverschluss|halsbündchen|bündchen|buendchen)/.test(w) && !STOP.test(w) && !parseIdea(w).colors.length && !/^grundfarbe/.test(w));
  const collarOnly = collar && rest.length === 0;
  const sleeve = /ärmel|aermel/.test(t);
  const bodyWord = /vorder|vorne|hinten|rück|rueck|brust|bauch|rumpf|ganze|gesamt|überall|ueberall|shirt|polo|seite/.test(t);
  return { collarOnly, sleevesOnly: sleeve && !bodyWord && !collarOnly };
}

// Änderung an einem bestehenden KI-Design: nur das Gewünschte ändern
export async function aiChangeDesign({ design, change, onStep = () => {} }) {
  const pattern = buildPattern('M');
  const prev = design.ai;
  const wish = `${prev.wish}\nÄnderung: ${change}`;
  const { collarOnly, sleevesOnly } = changeTargets(change);
  if (collarOnly) {
    // Kragen & Knopfleiste werden nicht von der KI gemalt – Farbe direkt übernehmen.
    const trim = parseIdea(wish).trim;
    return { ...design, idea: { ...design.idea, trim }, trim, ai: { ...prev, wish } };
  }
  const bodyPls = Object.values(bodyLayout(pattern)).filter((p) => p.id);
  const rf = !!prev.rf; // Lage wie im bisherigen Ärmelbild
  const slPls = Object.values(sleeveLayout(pattern, rf));
  const nur = aenderung(change);
  let body = prev.body;
  if (!sleevesOnly) {
    onStep('Die KI ändert Vorder- und Rückenteil … (ca. 1 Min.)');
    const p = bodyAuftrag(prev.wish, '', change);
    const alt = await toBlob(imgCanvas(prev.body));
    // Bei einer Änderung nie auf die leere Vorlage zurück – sonst wäre plötzlich das ganze Design anders.
    body = await callChecked(p, alt, pattern, bodyPls, { prompt: p, blob: () => alt }, wish, !!prev.logo, greyShare(prev.body, pattern, bodyPls, willWeiss(wish)));
    // Nur vorne bzw. nur hinten gewünscht: das andere Teil Pixel für Pixel aus dem bisherigen Design übernehmen
    const fest = nur.rueckenFest ? 'back' : nur.vorneFest ? 'front' : '';
    if (fest) {
      const pl = bodyPls.find((x) => x.id === fest);
      const R = [Math.floor(pl.ox - MARGIN), Math.floor(pl.oy - MARGIN), Math.ceil(pl.w + 2 * MARGIN) + 1, Math.ceil(pl.h + 2 * MARGIN) + 1];
      body = imgCanvas(body);
      body.getContext('2d').drawImage(imgCanvas(prev.body), ...R, ...R);
    }
  }
  // Betrifft die Änderung die Ärmel nicht, bleiben sie exakt wie sie sind (spart auch einen KI-Aufruf)
  if (nur.aermelFest) return buildDesign({ body, sleeves: prev.sleeves, wish, rf, logo: prev.logo || null }, pattern, wish);
  const farbe = einfarbig(pattern, body);
  const seiten = aermelSeiten(wish);
  if (farbe && !seiten.l && !seiten.r) return buildDesign({ body, sleeves: leereAermel(null, pattern, rf, farbe, seiten), wish, rf, logo: prev.logo || null }, pattern, wish);
  onStep('Die KI passt die Ärmel an … (ca. 1 Min.)');
  const sp = sleevePrompt(rf, wish, change) + glatterGrund(farbe);
  let sleeves = await callChecked(sp, await sleeveTemplate(pattern, body, prev.sleeves, rf, wish), pattern, slPls, {
    prompt: sleevePrompt(rf, wish) + glatterGrund(farbe),
    blob: () => sleeveTemplate(pattern, body, null, rf, wish),
  }, wish);
  if (farbe) sleeves = leereAermel(sleeves, pattern, rf, farbe, seiten);
  return buildDesign({ body, sleeves, wish, rf, logo: prev.logo || null }, pattern, wish);
}

function imgCanvas(img) {
  const c = canvas();
  c.getContext('2d').drawImage(img, 0, 0, W, H);
  return c;
}

// Für Tests: KI-Bild so aufbereiten wie im Designer
export const normalizeForTest = (img, pls, pattern) => normalize(img, pls, pattern);
