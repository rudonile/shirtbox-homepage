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
// Änderungen (pd-erhalt.js): Neue Motive entstehen als eigene Ebene, die vorhandenen bleiben unberührt.
//   Bei allen anderen Änderungen wird nur die geänderte Stelle aus dem KI-Bild übernommen.
//   state.ebenen = [{ text, worte, bild (Canvas mit Durchsicht), hinten, original, voll }] von hinten nach vorne,
//   Jedes Motiv ist schon ab dem ersten Bild eine eigene Ebene (pd-motive.js). Bei Mustern und Szenen trennt die KI einmal
//   Hintergrund und Motive, sobald das erste Mal etwas geändert wird. Verschieben, Grösse und Löschen rechnet das Programm.
//   Eine Ebene merkt sich ihr Original (quelle) und die Lage (m): auch nach vielen Änderungen wird nichts unscharf.
//   state.grund = Shirtfarbe darunter, state.zuletzt = Nummer der zuletzt geänderten Ebene, state.body = alles zusammen.

import { CONFIG } from './pd-config.js?v=74';
import { buildPattern } from './pd-pattern.js?v=74';
import { parseIdea } from './pd-ai.js?v=74';
import { MODEL, txt } from './pd-model.js?v=74';
import { KI_SCHUTZREGEL, FIGUREN_REGEL, mitFiguren } from './pd-schutz.js?v=74';
import { auftraege, kontrollliste, koerperSeiten, aermelWunsch, ohneAermel, aermelSeiten, willWeiss, willGrauesShirt, aenderung, rundum, druckTexte } from './pd-wunsch.js?v=74';
import { shirtFarbe, farbAenderung, leereSeite } from './pd-farbe.js?v=74';
import { nomen, gemeinsam, schritte, hinzu, ebenenWorte, nurWeg, nurBezug, freistellen, innenDeckend, nurNeues, zurueckziehen, aenderungsMaske, mischen, betrifftAlles } from './pd-erhalt.js?v=74';
import { massAuftraege, zielZone, istAlles, istSchrift, flaechen, dicker } from './pd-masse.js?v=74';
import { setzeText } from './pd-schriftart.js?v=74';
import { RING, halsNaht, halsRing, halsTeile, ringMessen, ringAufTeile } from './pd-hals.js?v=74';
import { bogen, nurStil, ersterText, schriftTeile, schriftZiel, schriftPlatz, gleicherText, brustSeite } from './pd-schrift.js?v=74';
import { kopfWorte, seitenWorte, einzelneMotive, ohneHaare, gemeint } from './pd-motive.js?v=74';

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
AUSNAHME: Alles, was der Kunde am Bund, am Saum, rundherum oder als Streifen/Band wünscht, läuft ohne jeden Abstand von der linken bis zur rechten Kante BEIDER Rechtecke durch, am Bund bis ganz an die Unterkante.
Die beiden Teile werden an den Seiten zusammengenäht und stehen im Bild genau auf gleicher Höhe (Saum unten auf derselben Linie). Alles, was um das Shirt herumläuft (Streifen, Bänder, Wellen, Farbverläufe, Flächen), muss auf Vorder- und Rückenteil auf EXAKT derselben Bildhöhe liegen, gleich breit sein und an den Aussenkanten nahtlos ineinander übergehen – ohne Versatz zwischen vorne und hinten. Wünscht der Kunde schräge, diagonale oder senkrechte Linien, dann genau so umsetzen.
Das Bild ist eine flache Druckvorlage, KEIN Foto eines Shirts: keine Stofffalten, Nähte, Knöpfe, Kragen, Stoffstruktur und kein Model, das ein Shirt trägt. Motive selbst dürfen Menschen, Schatten, Tiefe oder Fotorealismus haben, wenn der Kunde das wünscht.
${MODEL.id === 'tshirt' ? 'Das Halsbündchen wird separat genäht – nicht zeichnen.' : 'Kragen und Knopfleiste werden separat genäht – nicht zeichnen.'}
${MODEL.id === 'tshirt' ? '' : MODEL.id === 'zip' ? REISSVERSCHLUSS_REGEL : KNOPFLEISTE_REGEL}
SAUM: Das Design läuft bis ganz unten an die Unterkante jedes Rechtecks. Unten KEIN einfarbig grauer Boden, keine graue Strasse, kein grauer Streifen und kein leerer Rand – Skylines, Landschaften und Muster gehen bis zur Unterkante.
Die ÄRMEL sind NICHT in diesem Bild, sie werden separat gestaltet: Alles, was der Kunde für die Ärmel wünscht (z. B. Flagge, Logo oder Text am Ärmel), hier NICHT zeichnen – auch nicht am Rand von Vorder- oder Rückenteil.
Diese technischen Regeln betreffen nur Form und Lage der Teile. WAS gezeichnet wird, bestimmt allein der Kundenwunsch.`) + KI_SCHUTZREGEL;

// Bei einer Änderung nur die Form der Vorlage erklären. Die Gestaltungsregeln von oben (Motiv unter der Knopfleiste, bis zum Saum …)
// würden die KI dazu bringen, schon vorhandene Motive zu verschieben.
const BODY_RULES_AENDERUNG = txt(`Das Bild zeigt zwei fertig gestaltete, flache Schnittteile eines Polo-Shirts (RECHTECKE auf mittelgrauem Grund), KEIN Foto eines Shirts: links das VORDERTEIL (die linke Brust des Trägers ist im Bild rechts), rechts das RÜCKENTEIL.
Gib dasselbe Bild zurück: gleicher Ausschnitt, Lage und Grösse der Rechtecke exakt gleich, Grau ausserhalb gleich. Jedes vorhandene Motiv bleibt an derselben Stelle, in derselben Grösse, mit denselben Linien, Gesichtern, Konturen, Farben und Schriften. Nichts neu zeichnen, nichts verschieben, nichts verschönern, nichts weglassen.
Keine Stofffalten, Nähte, Knöpfe oder Kragen zeichnen. Ärmelwünsche hier NICHT umsetzen (Ärmel werden separat gestaltet).`) + KI_SCHUTZREGEL;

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
export function bodyAuftrag(ganzerWunsch, note = '', ganzeAenderung = '', technik = '', bezug = '') {
  const wish = ohneAermel(ganzerWunsch) || 'Shirt ohne Motive auf Vorder- und Rückseite.';
  const change = ganzeAenderung && (ohneAermel(ganzeAenderung) || ganzeAenderung);
  const kopf = change
    ? `AUFTRAG: Im Bild ist ein fertiges Design. ÄNDERE NUR DAS FOLGENDE, alles andere bleibt exakt gleich (Motive, Farben, Position, Grösse, Schrift):\n${koerperSeiten(change)}\n\n${bezug ? `BEZUG: „ihn/sie/es“ bzw. die Änderung ohne Namen meint das zuletzt Geänderte: ${bezug}\n\n` : ''}NUR ZUR INFORMATION – was im Bild schon fertig ist (NICHT nochmals umsetzen, NICHT neu zeichnen):\n${wish.slice(-6000)}`
    : `KUNDENWUNSCH (wörtlich):\n${koerperSeiten(wish)}`;
  const liste = kontrollliste(change || wish);
  return `${EXAKT}\n\n${kopf}${note}\n\nTECHNIK DER VORLAGE:\n${change ? BODY_RULES_AENDERUNG : BODY_RULES}${NO_GREY}${technik}` +
    (liste ? `\n\nKONTROLLE VOR DEM ABGEBEN – jeder Punkt muss im Bild erfüllt sein${change ? ', und sonst darf sich nichts geändert haben' : ' (bei Widerspruch gilt der spätere Punkt)'}:\n${liste}` : '') +
    (mitFiguren(change || wish) ? `\n${FIGUREN_REGEL}${change ? ' Schon vorhandene Figuren im Bild bleiben unverändert.' : ''}` : '');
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
function drawWhite(ctx, piece, pl, farbe = null) {
  if (farbe) {
    ctx.fillStyle = `rgb(${farbe.join(',')})`;
    ctx.fillRect(pl.ox - MARGIN, pl.oy - MARGIN, pl.w + 2 * MARGIN, pl.h + 2 * MARGIN);
    return;
  }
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

async function bodyTemplate(pattern, logoImg, wish = '', farbe = null) {
  const L = bodyLayout(pattern);
  const c = canvas();
  const ctx = c.getContext('2d');
  ctx.fillStyle = GREY;
  ctx.fillRect(0, 0, W, H);
  drawWhite(ctx, pattern.pieces.find((p) => p.id === 'front'), L.front, farbe);
  drawWhite(ctx, pattern.pieces.find((p) => p.id === 'back'), L.back, farbe);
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
    for (let y = Math.ceil(pl.oy + pl.h * 0.35); y < pl.oy + pl.h * 0.76; y += 3)
      for (let x = Math.ceil(pl.ox + 4); x < pl.ox + pl.w - 4; x += 3)
        if (x < pl.ox + pl.w * 0.09 || x > pl.ox + pl.w * 0.91) pts.push((Math.round(y) * W + x) * 4);
  const med = [0, 1, 2].map((k) => pts.map((i) => d[i + k]).sort((m, n) => m - n)[pts.length >> 1]);
  const nah = pts.filter((i) => Math.abs(d[i] - med[0]) + Math.abs(d[i + 1] - med[1]) + Math.abs(d[i + 2] - med[2]) <= 42).length;
  return nah / pts.length >= 0.97 ? med : null;
}

// Shirtfarbe, auch wenn Motive bis an den Rand reichen (dort findet einfarbig() nichts). Dann muss der Kunde die Farbe
// verlangt haben, sie muss noch gut zu sehen sein, und am Rand darf keine zweite Grundfarbe liegen.
function grundVon(pattern, img, wish) {
  const e = einfarbig(pattern, img);
  if (e) return e;
  const teile = String(wish || '').split('\nÄnderung: ');
  if (willGrauesShirt(wish) || teile.some((t) => hinzu(t)?.grund)) return null;
  const f = shirtFarbe(wish);
  if (!f) return null;
  const d = pixel(img).data;
  const rects = bodyRects(pattern);
  const g = gemalterGrund(d, formMaske(Object.values(bodyLayout(pattern)).filter((p) => p.id)), f.rgb);
  if (g.anteil < 0.3) return null;
  const z = new Map();
  let all = 0;
  for (const R of rects) for (let y = R.y + 6; y < R.y + R.h - 6; y += 3) for (const x of [R.x + 5, R.x + 14, R.x + R.w - 15, R.x + R.w - 6]) {
    const i = (y * W + x) * 4;
    all++;
    if (abst(d, i, g.farbe) < 66) continue;
    const k = ((d[i] >> 5) << 6) | ((d[i + 1] >> 5) << 3) | (d[i + 2] >> 5);
    z.set(k, (z.get(k) || 0) + 1);
  }
  return Math.max(0, ...z.values()) < all * 0.4 ? g.farbe : null;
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

// ---------- Masse und Bund ----------
const rechteck = (pl) => ({ x: Math.round(pl.ox - MARGIN), y: Math.round(pl.oy - MARGIN), w: Math.round(pl.w + 2 * MARGIN), h: Math.round(pl.h + 2 * MARGIN) });
// Bildpixel pro mm auf dem Shirt des Kunden (die Vorlage ist immer Grösse M)
function pxProMm(pattern, size) {
  const hoehe = (p) => p.pieces.find((x) => x.id === 'front').bounds.h;
  const L = bodyLayout(pattern);
  let f = 1;
  try { if (size) f = hoehe(pattern) / hoehe(buildPattern(size)); } catch { /* unbekannte Grösse: M */ }
  return L.front.k * f;
}
// Technische Angaben zum Auftrag: Zentimeter in Pixeln, Band rundherum mit genauen Koordinaten
function technikText(pattern, size, wish) {
  const px = pxProMm(pattern, size) * 10;
  let t = '';
  if (/\d\s*(cm|zentimeter|centimeter|mm)/i.test(wish)) t += `\n\nMASSSTAB: 1 cm auf dem Shirt = ${px.toFixed(1)} Pixel in diesem Bild (Bild 1536 × 1024). Rechne alle cm-Angaben des Kunden damit um und halte sie genau ein.`;
  const ziel = zielZone(wish);
  if (ziel) {
    const v = bodyLayout(pattern).front;
    t += `\n\nZIELPUNKT: „${ziel.name === 'bauch' ? 'Bauch' : 'Brust'}“ liegt im LINKEN Rechteck. Die Mitte des genannten Motivs kommt genau auf x=${Math.round(v.ox + v.w / 2)}, y=${Math.round(v.oy + v.h * ziel.hoehe)}.`;
  }
  // Kleines Logo/Motiv auf einer Brustseite: genauer Kasten, sonst ragt es ins Armloch
  const brust = brustSeite(wish);
  if (brust) {
    const k = schriftKasten(pattern, 'front', { zone: 'brust', lr: brust.lr }, 1.4);
    t += `\n\nPLATZ: „${brust.lr === 'r' ? 'rechte' : 'linke'} Brust“ ist im LINKEN Rechteck der Kasten x=${Math.round(k.x - k.w / 2)} bis ${Math.round(k.x + k.w / 2)}, y=${Math.round(k.y - k.h / 2)} bis ${Math.round(k.y + k.h / 2)}. Was der Kunde dort wünscht, liegt VOLLSTÄNDIG in diesem Kasten, genau in seiner Mitte. Nichts davon ragt hinaus.`;
  }
  const rd = rundum(wish);
  if (rd) {
    const [a, b] = Object.values(bodyLayout(pattern)).filter((p) => p.id).map(rechteck);
    const hoch = Math.round(a.h * 0.14);
    t += `\n\nRUNDHERUM – PFLICHT: „${rd.text}“ läuft einmal komplett um das ganze Shirt. Das heisst: ein LÜCKENLOSES Band über die VOLLE Breite von BEIDEN Teilen, im linken Teil von x=${a.x} bis x=${a.x + a.w} UND im rechten Teil von x=${b.x} bis x=${b.x + b.w}. ` +
      (rd.unten ? `Es steht direkt auf der Unterkante (y=${a.y + a.h}) und ist etwa ${hoch} Pixel hoch, ausser der Kunde nennt eine andere Höhe. ` : '') +
      'Dicht aneinandergereiht, viele Wiederholungen bzw. Varianten nebeneinander, vorne und hinten gleich hoch, gleiche Farbe, gleicher Stil. NICHT nur in der Mitte, NICHT nur vorne, NICHT nur an einer Seite, keine Lücke an den Seitenkanten.';
  }
  return t;
}

// Bund prüfen: 24 Felder pro Teil – in jedem muss unten etwas gezeichnet sein. Nur bei einfarbigem Grund messbar.
export function bundFelder(d, w, R, farbe, felder = 24) {
  const out = [];
  const y0 = Math.round(R.y + R.h * 0.86);
  const y1 = Math.round(R.y + R.h * 0.975);
  for (let f = 0; f < felder; f++) {
    const x0 = Math.round(R.x + (R.w * f) / felder);
    const x1 = Math.round(R.x + (R.w * (f + 1)) / felder);
    let n = 0;
    let all = 0;
    for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) { all++; const i = (y * w + x) * 4; if (Math.abs(d[i] - farbe[0]) + Math.abs(d[i + 1] - farbe[1]) + Math.abs(d[i + 2] - farbe[2]) > 75) n++; }
    out.push(n / all > 0.04);
  }
  return out;
}
function bundPruefen(img, pattern) {
  const farbe = einfarbig(pattern, img);
  if (!farbe) return null;
  const d = imgCanvas(img).getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
  const rs = Object.values(bodyLayout(pattern)).filter((p) => p.id).map(rechteck);
  const felder = rs.map((R) => bundFelder(d, W, R, farbe));
  const alle = felder.flat();
  return { farbe, d, rs, felder, anteil: alle.filter(Boolean).length / alle.length };
}
// Letzte Sicherung: Das schönste lückenlose Stück rundherum wiederholen (gespiegelt angesetzt, damit die Übergänge passen –
// auch an beiden Seitennähten). Schrift wird nie gespiegelt.
function bundSchliessen(img, pattern, wish) {
  const p = bundPruefen(img, pattern);
  if (!p || p.anteil >= 0.95) return img;
  let best = { n: 0 };
  p.felder.forEach((f, t) => { let a = 0; for (let i = 0; i <= f.length; i++) if (!f[i]) { if (i - a > best.n) best = { t, a, n: i - a }; a = i + 1; } });
  if (best.n < 4) return img;
  const R = p.rs[best.t];
  const fw = R.w / 24;
  const sx = Math.round(R.x + best.a * fw);
  const sw = Math.round(best.n * fw);
  // Höhe des Bandes: von unten hoch, bis eine Zeile leer ist
  const leer = (y, x0, x1) => { let n = 0; for (let x = x0; x < x1; x++) { const i = (y * W + x) * 4; if (Math.abs(p.d[i] - p.farbe[0]) + Math.abs(p.d[i + 1] - p.farbe[1]) + Math.abs(p.d[i + 2] - p.farbe[2]) > 75) n++; } return n < (x1 - x0) * 0.004; };
  const unten = R.y + R.h;
  let top = Math.round(unten - R.h * 0.05);
  while (top > unten - R.h * 0.4 && !leer(top, sx, sx + sw)) top--;
  if (top <= unten - R.h * 0.4) return img; // Band hängt am Hauptmotiv – nicht anfassen
  const bh = unten - top;
  const src = imgCanvas(img);
  const c = imgCanvas(img);
  const ctx = c.getContext('2d');
  const breite = p.rs[0].w + p.rs[1].w;
  const spiegeln = !druckTexte(wish).length && !istSchrift(rundum(wish)?.text);
  let m = Math.max(1, Math.round(breite / sw));
  if (spiegeln && m % 2) m++;
  const tw = breite / m;
  let start = 0;
  for (const Z of p.rs) {
    const y = Z.y + Z.h - bh;
    ctx.save();
    ctx.beginPath();
    ctx.rect(Z.x, y, Z.w, bh);
    ctx.clip();
    ctx.fillStyle = `rgb(${p.farbe.join(',')})`;
    ctx.fillRect(Z.x, y, Z.w, bh);
    for (let i = 0; i < m; i++) {
      const x = Z.x + i * tw - start;
      if (x > Z.x + Z.w || x + tw < Z.x) continue;
      ctx.save();
      if (spiegeln && i % 2) { ctx.translate(x + tw, 0); ctx.scale(-1, 1); } else ctx.translate(x, 0);
      ctx.drawImage(src, sx, top, sw, bh, 0, y, tw + 0.6, bh);
      ctx.restore();
    }
    ctx.restore();
    start += Z.w;
  }
  return c;
}
// Band rundherum gewünscht: kontrollieren, einmal neu versuchen, sonst selbst schliessen
async function mitBund(img, pattern, wish, nochmals) {
  if (!rundum(wish)?.unten) return img;
  let p = bundPruefen(img, pattern);
  if (!p || p.anteil >= 0.95) return img;
  const neu = await nochmals();
  const q = bundPruefen(neu, pattern);
  if (!q || q.anteil > p.anteil) img = neu;
  return bundSchliessen(img, pattern, wish);
}

// Hat die KI bei einer Änderung überhaupt etwas geändert? (Anteil deutlich anderer Pixel in den Schnittteilen)
function geaendert(a, b, pattern, pls) {
  const da = imgCanvas(a).getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
  const db = imgCanvas(b).getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
  const md = pieceMask(pattern, pls);
  let n = 0;
  let all = 0;
  for (let i = 0; i < da.length; i += 8) {
    if (md[i] < 128) continue;
    all++;
    if (Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2]) > 110) n++;
  }
  return n / all;
}

// ---------- Shirtfarbe festlegen ----------
const farbText = (f) => `\n\nSHIRTFARBE – STEHT FEST: Beide Rechtecke sind bereits fertig in ${f.name} rgb(${f.rgb.join(', ')}) eingefärbt (nicht weiss). Das ist die endgültige Shirtfarbe. Lass diesen Grund überall glatt und genau in dieser EINEN Farbe. Kein Verlauf, kein Muster, keine zweite Hintergrundfarbe, keine Farbflächen, keine Schmuckelemente. Male NUR die verlangten Motive und Texte darauf.`;

// Grundfarbe "von" → "nach" in den Rechtecken. Kanten der Motive bleiben weich, Motive selbst unverändert.
export function umfaerben(d, w, rects, von, nach) {
  for (const R of rects) {
    const m = new Uint8Array(R.w * R.h);
    const at = (p) => ((R.y + ((p / R.w) | 0)) * w + R.x + (p % R.w)) * 4;
    const ab = new Float32Array(R.w * R.h);
    for (let p = 0; p < m.length; p++) { ab[p] = abst(d, at(p), von); if (ab[p] < 60) m[p] = 1; }
    const { lab, boxen } = flaechen(m, R.w, R.h);
    // Vom Rand erreichbare Fläche = Shirt. Eingeschlossene Flächen nur, wenn sie in einem einfarbigen Zeichen
    // liegen (Loch im „O“) – nicht z. B. weisse Zähne in einem Tier.
    const shirt = new Uint8Array(boxen.length);
    boxen.forEach((b, i) => { if (b && (b.x0 === 0 || b.y0 === 0 || b.x1 === R.w - 1 || b.y1 === R.h - 1)) shirt[i] = 1; });
    const ring = boxen.map(() => ({ n: 0, s: [0, 0, 0], q: 0 }));
    for (let y = 5; y < R.h - 5; y++) for (let x = 5; x < R.w - 5; x++) {
      const l = lab[y * R.w + x];
      if (!l || shirt[l]) continue;
      for (const q of [y * R.w + x - 5, y * R.w + x + 5, (y - 5) * R.w + x, (y + 5) * R.w + x]) if (!lab[q]) { const g = ring[l]; const i = at(q); g.n++; for (let k = 0; k < 3; k++) { g.s[k] += d[i + k]; g.q += d[i + k] * d[i + k]; } }
    }
    // Ein echtes Loch hat genau die Shirtfarbe; die rote Mitte einer Dartscheibe auf rotem Shirt hat ein eigenes Rot
    const mittel = boxen.map(() => [0, 0, 0]);
    for (let p = 0; p < m.length; p++) if (lab[p] && !shirt[lab[p]]) for (let k = 0; k < 3; k++) mittel[lab[p]][k] += d[at(p) + k];
    ring.forEach((g, i) => { if (i && !shirt[i] && g.n > 3 && abst(mittel[i].map((x) => x / boxen[i].n), 0, von) < 9) { const v = g.q / g.n - g.s.reduce((a, c) => a + (c / g.n) ** 2, 0); if (v < 1800) shirt[i] = 1; } });
    // Kantenpixel (Mischfarben) direkt neben Shirtfläche
    const kern = new Uint8Array(m.length);
    for (let p = 0; p < m.length; p++) if (lab[p] && shirt[lab[p]]) kern[p] = 1;
    const nah = dicker(kern, R.w, R.h, 2);
    for (let p = 0; p < m.length; p++) {
      if (!nah[p]) continue;
      const i = at(p);
      const a = Math.max(0, Math.min(1, (ab[p] - 40) / 130));
      for (let k = 0; k < 3; k++) d[i + k] = a === 0 ? nach[k] : Math.max(0, Math.min(255, d[i + k] + (1 - a) * (nach[k] - von[k])));
    }
  }
}
function faerbe(img, rects, von, nach) {
  const c = imgCanvas(img);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  const id = ctx.getImageData(0, 0, W, H);
  umfaerben(id.data, W, rects, von, nach);
  ctx.putImageData(id, 0, 0);
  return c;
}
const bodyRects = (pattern) => Object.values(bodyLayout(pattern)).filter((p) => p.id).map(rechteck);

// Das Shirt MUSS einfarbig in der gewünschten Farbe sein. Hat die KI einen zweiten Grund gemalt: noch ein Versuch,
// danach ersetzt das Programm die falschen Flächen selbst.
async function farbeSichern(img, pattern, f, nochmals) {
  const rects = bodyRects(pattern);
  const suche = (b) => einfarbig(pattern, b) || grundVon(pattern, b, `${f.name}es Shirt`);
  let von = suche(img);
  if (!von && nochmals) {
    const neu = await nochmals();
    const v2 = suche(neu);
    if (v2) { img = neu; von = v2; }
  }
  if (von) return faerbe(img, rects, von, f.rgb);
  // Farbflächen am Rand sammeln (höchstens 5) und vom Rand her durch die Shirtfarbe ersetzen
  let out = img;
  for (let n = 0; n < 5; n++) {
    const d = pixel(out).data;
    const z = new Map();
    let all = 0;
    for (const R of rects) for (let y = R.y + 6; y < R.y + R.h - 6; y += 3) for (const x of [R.x + 5, R.x + 14, R.x + R.w - 15, R.x + R.w - 6]) {
      const i = (y * W + x) * 4;
      all++;
      if (abst(d, i, f.rgb) < 12) continue;
      const k = ((d[i] >> 5) << 6) | ((d[i + 1] >> 5) << 3) | (d[i + 2] >> 5);
      const e = z.get(k) || [0, 0, 0, 0];
      e[0]++; e[1] += d[i]; e[2] += d[i + 1]; e[3] += d[i + 2];
      z.set(k, e);
    }
    const b = [...z.values()].sort((p, q) => q[0] - p[0])[0];
    if (!b || b[0] < all * 0.03) break;
    out = faerbe(out, rects, [b[1] / b[0], b[2] / b[0], b[3] / b[0]], f.rgb);
  }
  return out;
}

// ---------- Ärmel: genau dort, wo sie verlangt sind ----------
const kopiere = (ziel, quelle, Q, Z = Q) => ziel.getContext('2d').drawImage(imgCanvas(quelle), Q.x, Q.y, Q.w, Q.h, Z.x, Z.y, Z.w, Z.h);
// Anteil der Fläche, der anders ist als der leere Ärmel
function inhalt(img, leer, R) {
  const a = pixel(img).data;
  const b = pixel(leer).data;
  let n = 0;
  let all = 0;
  for (let y = R.y + 30; y < R.y + R.h - 30; y += 2) for (let x = R.x + 30; x < R.x + R.w - 30; x += 2) { const i = (y * W + x) * 4; all++; if (abst(a, i, [b[i], b[i + 1], b[i + 2]]) > 90) n++; }
  return n / all;
}
// Flecken im Grund und Striche am Rand entfernen, die die KI neben das Motiv gemalt hat
export function putzen(d, w, R, farbe) {
  const at = (p) => ((R.y + ((p / R.w) | 0)) * w + R.x + (p % R.w)) * 4;
  const N = R.w * R.h;
  let stark = new Uint8Array(N);
  for (let p = 0; p < N; p++) if (abst(d, at(p), farbe) > 125) stark[p] = 1;
  const { lab, boxen } = flaechen(dicker(stark, R.w, R.h, 2), R.w, R.h);
  const weg = boxen.map((b) => !!b && (b.n < N * 0.0006 || ((b.x0 < 3 || b.y0 < 3 || b.x1 > R.w - 4 || b.y1 > R.h - 4) && b.n < N * 0.02) || ((b.x1 < R.w * 0.1 || b.x0 > R.w * 0.9) && b.n < N * 0.01)));
  const motiv = new Uint8Array(N);
  let n = 0;
  for (let p = 0; p < N; p++) if (lab[p] && !weg[lab[p]]) { motiv[p] = 1; n++; }
  if (n < N * 0.004) return; // kein klares Motiv – nichts anfassen
  const nah = dicker(motiv, R.w, R.h, 3);
  for (let p = 0; p < N; p++) if (!nah[p]) for (let k = 0; k < 3; k++) d[at(p) + k] = farbe[k];
}

async function macheAermel({ body, pattern, wish, rf, change = null, vorher = null, grund = null, onStep }) {
  const L = sleeveLayout(pattern, rf);
  const slPls = Object.values(L);
  const R = { l: rechteck(L.sleeve_l), r: rechteck(L.sleeve_r) };
  const seiten = aermelSeiten(wish);
  const farbe = grund || einfarbig(pattern, body);
  if (farbe && !seiten.l && !seiten.r) return leereAermel(null, pattern, rf, farbe, seiten);
  onStep(change ? 'Die KI passt die Ärmel an … (ca. 1 Min.)' : 'Die KI gestaltet die Ärmel passend dazu … (ca. 1 Min.)');
  // Leere Ärmel als Grundlage: einfarbig vom Programm, sonst von der KI nur mit Hintergrund
  const einseitig = seiten.l !== seiten.r;
  let leer = null;
  if (farbe) leer = leereAermel(null, pattern, rf, farbe, { l: false, r: false });
  else if (einseitig || (!seiten.l && !seiten.r)) {
    const pp = `${sleeveRules(rf)}${NO_GREY}\n\n${PLAIN_SLEEVES}`;
    const pb = () => sleeveTemplate(pattern, body, null, rf, '');
    leer = await callChecked(pp, await pb(), pattern, slPls, { prompt: pp, blob: pb }, wish);
    if (!einseitig) return leer;
  }
  const obenIst = rf ? 'r' : 'l';
  const nurEiner = einseitig ? `\n\nNUR EIN ÄRMEL: Das Motiv kommt AUSSCHLIESSLICH auf den ${seiten.l ? 'LINKEN' : 'RECHTEN'} Ärmel = das ${(seiten.l ? 'l' : 'r') === obenIst ? 'OBERE' : 'UNTERE'} Rechteck. Das andere Rechteck bleibt genau wie es ist: KEIN Motiv.` : '';
  const auftrag = sleevePrompt(rf, wish, change) + glatterGrund(farbe) + nurEiner;
  const start = () => sleeveTemplate(pattern, body, vorher || leer, rf, wish);
  const male = async (p) => {
    let img = await callChecked(p, await start(), pattern, slPls, { prompt: p, blob: start }, wish);
    if (!farbe) return img;
    // Grund jedes Ärmels exakt auf die Shirtfarbe bringen (ein bewusst andersfarbiger Ärmel bleibt)
    for (const Q of [R.l, R.r]) {
      const d = pixel(img).data;
      const pts = [];
      for (let x = Q.x + 6; x < Q.x + Q.w - 6; x += 4) for (const y of [Q.y + 6, Q.y + Q.h - 7]) pts.push((y * W + x) * 4);
      const med = [0, 1, 2].map((k) => pts.map((i) => d[i + k]).sort((a, b) => a - b)[pts.length >> 1]);
      if (abst(med, 0, farbe) >= 90) continue;
      img = imgCanvas(faerbe(img, [Q], med, farbe));
      const id = pixel(img);
      putzen(id.data, W, Q, farbe);
      img.getContext('2d').putImageData(id, 0, 0);
    }
    return img;
  };
  let img = await male(auftrag);
  if (leer) {
    const da = (k) => inhalt(img, leer, R[k]) > 0.008;
    if ((seiten.l && !da('l') && !da('r')) || (seiten.r && !da('r') && !da('l'))) img = await male(`ACHTUNG: Beim letzten Versuch fehlte das verlangte Ärmel-Motiv. Es MUSS deutlich sichtbar sein.\n\n${auftrag}`);
    // Motiv auf dem falschen Ärmel gelandet: auf den richtigen setzen
    const c = imgCanvas(img);
    for (const [k, o] of [['l', 'r'], ['r', 'l']]) if (seiten[k] && !da(k) && da(o)) kopiere(c, img, R[o], R[k]);
    // Nicht verlangt = leer
    for (const k of ['l', 'r']) if (!seiten[k]) kopiere(c, leer, R[k]);
    img = c;
  }
  // Änderung nur an einem Ärmel: der andere bleibt Pixel für Pixel
  if (vorher && change) {
    const x = auftraege(change).filter((a) => a.orte.includes('sleeve'));
    const nurL = x.length && x.every((a) => /\blink/i.test(a.text) && !/\brecht/i.test(a.text));
    const nurR = x.length && x.every((a) => /\brecht/i.test(a.text) && !/\blink/i.test(a.text));
    const k = nurL ? 'r' : nurR ? 'l' : '';
    if (k && seiten[k]) { const c = imgCanvas(img); kopiere(c, vorher, R[k]); img = c; }
  }
  return img;
}

// ---------- Verschieben / Grösse nach Mass ----------
const pixel = (img) => imgCanvas(img).getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H);
const abst = (d, i, f) => Math.abs(d[i] - f[0]) + Math.abs(d[i + 1] - f[1]) + Math.abs(d[i + 2] - f[2]);
const seitenPls = (pattern, op) => Object.values(bodyLayout(pattern)).filter((p) => p.id && (!op.seiten.length || op.seiten.includes(p.id)));

// Wo ist das genannte Motiv? Die KI deckt es mit einer Signalfarbe ab, das Programm liest die Fläche aus.
async function findeMotiv(body, pattern, op) {
  const pls = Object.values(bodyLayout(pattern)).filter((p) => p.id);
  const md = pieceMask(pattern, seitenPls(pattern, op));
  const maske = new Uint8Array(W * H);
  if (istAlles(op.was)) { for (let p = 0; p < W * H; p++) maske[p] = md[p * 4] >= 128 ? 1 : 0; return maske; }
  const d0 = pixel(body).data;
  const magenta = (d, i) => d[i] > 185 && d[i + 1] < 110 && d[i + 2] > 185;
  const gruen = (d, i) => d[i] < 110 && d[i + 1] > 185 && d[i + 2] < 110;
  let vorhanden = 0;
  for (let i = 0; i < d0.length; i += 4) if (magenta(d0, i)) vorhanden++;
  const [test, name] = vorhanden > 800 ? [gruen, 'reines Grün rgb(0,255,0)'] : [magenta, 'reines Magenta rgb(255,0,255)'];
  const wo = op.seiten.length === 1 ? (op.seiten[0] === 'front' ? ' (NUR im LINKEN Teil = vorne)' : ' (NUR im RECHTEN Teil = hinten)') : '';
  const auftrag = `MARKIERUNGS-AUFTRAG, kein Design-Auftrag. Das Bild zeigt zwei fertige flache Schnittteile auf grauem Grund.
Übermale „${op.was}“${wo} vollständig mit einem deckenden, einfarbigen RECHTECK in ${name}. Das Rechteck umschliesst „${op.was}“ knapp und komplett (alle Buchstaben, Ziffern bzw. alle Teile davon) und sonst nichts anderes.
Kein Verlauf, kein Rand, keine Transparenz, keine Beschriftung. ALLES andere im Bild bleibt exakt unverändert an derselben Stelle. Kommt „${op.was}“ mehrfach vor, bekommt jedes ein eigenes Rechteck.`;
  const img = normalize(await callAI(auftrag, await toBlob(imgCanvas(body))), pls, pattern, true);
  const d = pixel(img).data;
  const m = new Uint8Array(W * H);
  for (let p = 0; p < W * H; p++) if (md[p * 4] >= 128 && test(d, p * 4) && !test(d0, p * 4)) m[p] = 1;
  const { boxen } = flaechen(m, W, H);
  let n = 0;
  for (const b of boxen.slice(1)) {
    if (b.n < 220) continue;
    n++;
    for (let y = Math.max(0, b.y0 - 7); y <= Math.min(H - 1, b.y1 + 7); y++) for (let x = Math.max(0, b.x0 - 7); x <= Math.min(W - 1, b.x1 + 7); x++) maske[y * W + x] = 1;
  }
  return n ? maske : null;
}

// Reicht die gefundene Fläche bis an den Rand der Markierung? Ein freistehendes Motiv hat dort rundherum Luft.
export function angeschnitten(roh, maske, w, h) {
  let rand = 0;
  let zu = 0;
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
    const p = y * w + x;
    if (!maske[p] || (maske[p - 1] && maske[p + 1] && maske[p - w] && maske[p + w])) continue;
    rand++;
    let t = 0;
    for (let b = -2; b <= 2 && !t; b++) for (let a = -2; a <= 2; a++) if (roh[p + b * w + a]) { t = 1; break; }
    zu += t;
  }
  return rand > 0 && zu / rand > 0.08;
}

// Motiv ausschneiden: { plate = Shirt ohne Motiv, alpha, farbe[] }
async function trenneMotiv(body, pattern, op, maske) {
  const id = pixel(body);
  const d = id.data;
  const N = W * H;
  const md = pieceMask(pattern, seitenPls(pattern, op));
  const alpha = new Float32Array(N);
  const farbe = einfarbig(pattern, body);
  if (farbe) {
    const m = new Uint8Array(N);
    for (let p = 0; p < N; p++) if (md[p * 4] >= 128 && abst(d, p * 4, farbe) > 48) m[p] = 1;
    const { lab, boxen } = flaechen(m, W, H);
    const drin = new Int32Array(boxen.length);
    for (let p = 0; p < N; p++) if (lab[p] && maske[p]) drin[lab[p]]++;
    // Nur ganze Buchstaben/Figuren nehmen, die mehrheitlich in der Markierung liegen
    let wahl = new Uint8Array(N);
    let n = 0;
    for (let p = 0; p < N; p++) if (lab[p] && boxen[lab[p]].n >= 6 && drin[lab[p]] > boxen[lab[p]].n * 0.5) { wahl[p] = 1; n++; }
    if (n < 60) return null;
    wahl = dicker(wahl, W, H, 5);
    const fill = new Uint8Array(N);
    const sprite = new ImageData(W, H);
    for (let p = 0; p < N; p++) {
      if (!wahl[p]) continue;
      const i = p * 4;
      const a = Math.max(0, Math.min(1, (abst(d, i, farbe) - 24) / 90));
      if (a > 0) {
        alpha[p] = a;
        for (let k = 0; k < 3; k++) sprite.data[i + k] = Math.max(0, Math.min(255, farbe[k] + (d[i + k] - farbe[k]) / a));
        sprite.data[i + 3] = Math.round(a * 255);
      }
      fill[p] = 1;
    }
    const plate = new ImageData(new Uint8ClampedArray(d), W, H);
    // Einfarbiger Grund: genau die Shirtfarbe einsetzen, so bleibt an der alten Stelle kein Schatten
    for (let p = 0; p < N; p++) if (fill[p] === 1) for (let k = 0; k < 3; k++) plate.data[p * 4 + k] = farbe[k];
    return { plate, sprite, alpha };
  }
  // Muster oder Bild als Hintergrund: Die KI malt die Stelle ohne das Motiv, der Unterschied ist das Motiv
  const name = istAlles(op.was) ? 'alle Motive, Figuren, Schriften, Nummern und Logos (nur das Hintergrundmuster bleibt)' : op.was;
  const pls = Object.values(bodyLayout(pattern)).filter((p) => p.id);
  const wo = op.seiten.length === 1 ? (op.seiten[0] === 'front' ? ' im LINKEN Teil' : ' im RECHTEN Teil') : '';
  const img = normalize(await callAI(`RETUSCHE: Entferne im Bild NUR „${name}“${wo} vollständig. Male an dieser Stelle den Hintergrund bzw. das Muster nahtlos weiter, so als wäre es nie da gewesen. Nichts Neues hinzufügen. ALLES andere bleibt exakt gleich: gleiche Farben, gleiche Lage, gleiche Grösse.`, await toBlob(imgCanvas(body))), pls, pattern, true);
  const e = pixel(img).data;
  const plate = new ImageData(new Uint8ClampedArray(d), W, H);
  const sprite = new ImageData(W, H);
  const roh = new Uint8Array(N);
  let n = 0;
  for (let p = 0; p < N; p++) {
    if (!maske[p]) continue;
    const i = p * 4;
    if (abst(d, i, [e[i], e[i + 1], e[i + 2]]) > 80) { roh[p] = 1; n++; }
  }
  if (n < 150) return null;
  const { lab, boxen } = flaechen(roh, W, H);
  for (let p = 0; p < N; p++) if (lab[p] && boxen[lab[p]].n < 25) roh[p] = 0;
  // Hängt das Motiv am Rest des Bildes (Drachenkopf am Körper, Figuren davor)? Dann wäre der Ausschnitt ein Viereck mit
  // harten Kanten. So etwas nie verschieben, sondern von der KI neu malen lassen.
  if (op.nurSchrift) {
    // Was über die Markierung hinausläuft (Pinselstriche, Linien daneben), gehört nicht zur Schrift
    const { lab: l2, boxen: b2 } = flaechen(roh, W, H);
    const randig = new Uint8Array(b2.length);
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const p = y * W + x; if (l2[p] && !(maske[p - 1] && maske[p + 1] && maske[p - W] && maske[p + W])) randig[l2[p]] = 1; }
    let bleibt = 0;
    b2.forEach((b, i) => { if (b && !randig[i]) bleibt += b.n; });
    if (bleibt > 150 && bleibt > n * 0.4) for (let p = 0; p < N; p++) if (randig[l2[p]]) roh[p] = 0;
  } else if (angeschnitten(roh, maske, W, H)) return null;
  // Innere Flächen eines Motivs gehören dazu (bei Schrift nicht: dort scheint der Hintergrund durch)
  if (!istSchrift(op.was)) {
    const frei = new Uint8Array(N);
    const st = [0];
    frei[0] = 1;
    while (st.length) { const p = st.pop(); const x = p % W; for (const q of [x ? p - 1 : -1, x < W - 1 ? p + 1 : -1, p - W, p + W]) if (q >= 0 && q < N && !frei[q] && !roh[q]) { frei[q] = 1; st.push(q); } }
    for (let p = 0; p < N; p++) if (!frei[p]) roh[p] = 1;
  }
  const rand = dicker(roh, W, H, 2);
  const flaeche = dicker(roh, W, H, 5);
  for (let p = 0; p < N; p++) {
    const i = p * 4;
    if (flaeche[p]) for (let k = 0; k < 3; k++) plate.data[i + k] = e[i + k];
    const a = roh[p] ? 1 : rand[p] ? Math.max(0, Math.min(1, (abst(d, i, [e[i], e[i + 1], e[i + 2]]) - 25) / 90)) : 0;
    if (!a) continue;
    alpha[p] = a;
    for (let k = 0; k < 3; k++) sprite.data[i + k] = d[i + k];
    sprite.data[i + 3] = Math.round(a * 255);
  }
  return { plate, sprite, alpha };
}

// Eine Bewegung ausführen. Gibt { body, text } zurück oder null, wenn das Motiv nicht sicher erkannt wurde.
async function nachMass(body, pattern, size, op) {
  const maske = await findeMotiv(body, pattern, op);
  if (!maske) return null;
  const t = await trenneMotiv(body, pattern, op, maske);
  if (!t) return { maske }; // gefunden, aber nicht sauber ausschneidbar
  const out = canvas();
  const ctx = out.getContext('2d');
  ctx.putImageData(t.plate, 0, 0);
  const r = bewege(ctx, t, pattern, size, op);
  return r ? { body: out, text: r.text } : { maske };
}

// Freigestelltes Motiv verschoben/vergrössert auf ctx zeichnen. hinten = Hintergrundmotiv: darf über den Zuschnitt hinauslaufen.
function bewege(ctx, t, pattern, size, op, hinten = false) {
  const px = pxProMm(pattern, size);
  const sp = canvas();
  sp.getContext('2d').putImageData(t.sprite, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  let info = null;
  for (const pl of seitenPls(pattern, op)) {
    const R = rechteck(pl);
    const r = plane(t.alpha, pl, pattern, px, op, hinten);
    if (!r) continue;
    const { x0, y0, w, h, X, Y, F } = r;
    ctx.save();
    ctx.beginPath();
    ctx.rect(R.x, R.y, R.w, R.h); // nie auf das andere Teil oder den grauen Rand
    ctx.clip();
    ctx.drawImage(sp, x0 - 3, y0 - 3, w + 6, h + 6, X - (w / 2 + 3) * F, Y - (h / 2 + 3) * F, (w + 6) * F, (h + 6) * F);
    ctx.restore();
    if (!info || r.q < info.q) info = r;
  }
  return info ? { text: bewegText(info, op.was) } : null;
}

// Neue Lage eines Motivs auf einem Teil ausrechnen (Mitte X/Y, Faktor F). Nichts rutscht über den Zuschnitt hinaus.
function plane(alpha, pl, pattern, px, op, hinten = false) {
  const R = rechteck(pl);
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = R.y; y < R.y + R.h; y++) for (let x = R.x; x < R.x + R.w; x++) if (alpha[y * W + x] > 0.3) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return null;
  x1++; y1++;
  const w = x1 - x0;
  const h = y1 - y0;
  const cx = x0 + w / 2;
  const cy = y0 + h / 2;
  let f = op.faktor || 1;
  if (op.breite) f = (op.breite * px) / w;
  if (op.hoehe) f = (op.hoehe * px) / h;
  if (op.plus) f = Math.max(0.1, (w + op.plus * px) / w);
  let zx = cx + (op.dx || 0) * px;
  let zy = cy + (op.dy || 0) * px;
  const abstand = 15 * px; // 1,5 cm Sicherheit zur Schnittkante
  if (op.mitte) zx = pl.ox + pl.w / 2;
  if (op.ziel) zy = pl.oy + pl.h * op.ziel;
  for (const r of op.rand || []) {
    if (r === 'unten') zy = pl.oy + pl.h - abstand - (h * f) / 2;
    if (r === 'oben') zy = pl.oy + pl.h * 0.16 + (h * f) / 2;
    if (r === 'links') zx = pl.ox + abstand + (w * f) / 2;
    if (r === 'rechts') zx = pl.ox + pl.w - abstand - (w * f) / 2;
  }
  // Nichts darf über den Zuschnitt hinaus: Stützpunkte des Motivs gegen das Schnittteil prüfen
  const form = pieceMask(pattern, [pl]);
  const pts = [];
  const schritt = Math.max(2, Math.round(Math.min(w, h) / 40));
  for (let y = y0; y < y1; y += schritt) for (let x = x0; x < x1; x += schritt) if (alpha[y * W + x] > 0.4) pts.push([x - cx, y - cy]);
  const rand = 4;
  const aussen = (X, Y, F) => { let n = 0; for (const [a, b] of pts) { const x = Math.round(X + a * F); const y = Math.round(Y + b * F); const ok = (qx, qy) => qx >= 0 && qy >= 0 && qx < W && qy < H && form[(qy * W + qx) * 4] >= 128; if (!ok(x - rand, y) || !ok(x + rand, y) || !ok(x, y + rand) || !ok(x, y - rand)) n++; } return n / pts.length; };
  const erlaubt = Math.max(0.004, aussen(cx, cy, 1));
  let q = 1;
  while (!hinten && q > 0 && aussen(cx + (zx - cx) * q, cy + (zy - cy) * q, 1 + (f - 1) * q) > erlaubt) q = Math.max(0, q - 0.02);
  const X = cx + (zx - cx) * q;
  const Y = cy + (zy - cy) * q;
  const F = 1 + (f - 1) * q;
  return { x0, y0, w, h, cx, cy, X, Y, F, q, dx: (X - cx) / px / 10, dy: (Y - cy) / px / 10 };
}
function bewegText(info, name) {
  const cm = (v) => String(Math.round(Math.abs(v) * 10) / 10).replace('.', ',');
  const was = istAlles(name) ? 'Motiv' : name;
  const taten = [];
  if (Math.abs(info.dy) >= 0.1) taten.push(`${cm(info.dy)} cm nach ${info.dy > 0 ? 'unten' : 'oben'}`);
  if (Math.abs(info.dx) >= 0.1) taten.push(`${cm(info.dx)} cm nach ${info.dx > 0 ? 'rechts' : 'links'}`);
  if (Math.abs(info.F - 1) >= 0.02) taten.push(info.F > 1 ? `${Math.round((info.F - 1) * 100)} % grösser` : `${Math.round((1 - info.F) * 100)} % kleiner`);
  const text = !taten.length ? `„${was}“ ist schon am Rand des Shirts und kann nicht weiter.` : `„${was}“: ${taten.join(', ')}.${info.q < 0.985 ? ' Mehr geht nicht, sonst wird es am Rand des Shirts abgeschnitten.' : ''}`;
  return text;
}

// ---------- KI-Aufruf ----------
// Meldet OpenAI „ausgelastet“ (zu viele Bilder in kurzer Zeit), wartet das Programm kurz und versucht es selbst nochmals
async function callAI(prompt, imageBlob) {
  for (const warte of [12, 25]) {
    try { return await frageKI(prompt, imageBlob); } catch (e) { if (!/ausgelastet/i.test(e.message)) throw e; }
    await new Promise((ja) => setTimeout(ja, warte * 1000));
  }
  return frageKI(prompt, imageBlob);
}
async function frageKI(prompt, imageBlob) {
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
// scharf: Schriftzüge zusätzlich direkt aus ihrem grossen Original, damit sie im Druck gestochen scharf sind
function cropLayer(map, scharf = []) {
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
      for (const e of scharf) {
        if (e.seite !== piece.id) continue;
        ctx.save();
        ctx.translate(b.minX, b.minY);
        ctx.scale(b.w / src.pl.w, b.h / src.pl.h);
        ctx.translate(-src.pl.ox, -src.pl.oy);
        ctx.transform(...e.m);
        ctx.drawImage(e.quelle.bild, e.quelle.x, e.quelle.y);
        ctx.restore();
      }
      ctx.restore();
    },
  };
}

// Aufschrift auf einem Ärmel: liegt nie im Ärmelbild der KI, sondern wird immer scharf und genau zentriert darübergelegt
function aermelSchrift({ seite, bild, mm }, pl, pattern) {
  // mm = vom Kunden verschoben oder gedreht: Lage in Millimetern auf dem Ärmel
  if (mm) { const [x, y] = pl.place(mm[4], mm[5]); return { seite, quelle: { bild, x: 0, y: 0 }, m: [...mm.slice(0, 4).map((v) => v * pl.k), x, y] }; }
  const p = pattern.pieces.find((x) => x.id === seite);
  const f = Math.min(200 / bild.width, 60 / bild.height) * pl.k;
  const [x, y] = pl.place(0, (p.cut[p.lm.top][1] + p.cut[p.lm.hemL][1]) / 2);
  return { seite, quelle: { bild, x: 0, y: 0 }, m: [f, 0, 0, f, x - (bild.width * f) / 2, y - (bild.height * f) / 2] };
}
function buildDesign(state, pattern, wish) {
  const bodyL = bodyLayout(pattern);
  const slL = sleeveLayout(pattern, !!state.rf);
  const idea = parseIdea(wish);
  const glatt = state.grund || grundVon(pattern, state.body, state.wish); // einfarbig: Kragen/Bündchen exakt gleiche Farbe wie das Shirt
  const background = glatt ? `#${glatt.map((v) => v.toString(16).padStart(2, '0')).join('')}` : dominantColor(state.body, [bodyL.front, bodyL.back], pattern);
  // Nur Schriftzüge, über denen nichts anderes mehr liegt
  const scharf = [];
  for (let i = (state.ebenen || []).length - 1; i >= 0 && state.ebenen[i].schrift && state.ebenen[i].quelle; i--) scharf.unshift(state.ebenen[i]);
  // Durchsichtige Schrift darf nicht doppelt liegen (einmal im Bild, einmal scharf darüber)
  const bild = state.grund && scharf.some((e) => e.durchsichtig) ? legeZusammen(state.grund, state.ebenen.filter((e) => !scharf.includes(e)), pattern) : state.body;
  return {
    source: 'ai',
    idea,
    background,
    trim: idea.trim, // null = Kragen & Knopfleiste in Grundfarbe
    ai: state,
    layers: {
      front: cropLayer({ front: { img: bild, pl: bodyL.front } }, scharf),
      back: cropLayer({ back: { img: bild, pl: bodyL.back } }, scharf),
      sleeve: cropLayer({ sleeve_l: { img: state.sleeves, pl: slL.sleeve_l }, sleeve_r: { img: state.sleeves, pl: slL.sleeve_r } }, (state.aermelText || []).map((t) => aermelSchrift(t, slL[t.seite], pattern))),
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

const bandAuftrag = (w) => `Das Band am Bund („${rundum(w).text}“) hat Lücken. Vervollständige es: lückenlos über die ganze Breite von Vorder- UND Rückenteil, von Kante zu Kante, gleicher Stil, gleiche Farbe, gleiche Höhe wie das schon vorhandene Stück.`;

// Neues Design
async function neuesDesign({ prompt, logoImg, size = '', platz = '', onStep = () => {} }) {
  const pattern = buildPattern('M');
  const logoNote = logoImg ? photoNote(prompt) : '';
  const bodyPls = Object.values(bodyLayout(pattern)).filter((p) => p.id);
  const sl = aermelSeiten(prompt);
  const rf = sl.r && !sl.l;
  const f = willGrauesShirt(prompt) ? null : shirtFarbe(prompt);
  onStep('Die KI gestaltet Vorder- und Rückenteil … (ca. 1 Min.)');
  const bodyPrompt = bodyAuftrag(prompt, logoNote, '', technikText(pattern, size, prompt) + (f ? farbText(f) : '') + platz);
  const bodyBlob = () => bodyTemplate(pattern, logoImg, prompt, f?.rgb);
  const male = async (p) => callChecked(p, await bodyBlob(), pattern, bodyPls, { prompt: p, blob: bodyBlob }, f ? `${prompt} weiss` : prompt, !!logoImg);
  let body = await male(bodyPrompt);
  if (f) body = await farbeSichern(body, pattern, f, () => male(`ACHTUNG: Beim letzten Versuch war das Shirt NICHT einfarbig. Es muss überall nur ${f.name} sein.\n\n${bodyPrompt}`));
  // Band am Bund lückenhaft: im selben Bild nur das Band vervollständigen lassen
  body = await mitBund(body, pattern, prompt, async () => { const alt = await toBlob(imgCanvas(body)); return callChecked(bodyAuftrag(prompt, '', bandAuftrag(prompt), technikText(pattern, size, prompt)), alt, pattern, bodyPls, null, prompt, !!logoImg); });
  if (f && rundum(prompt)) body = await farbeSichern(body, pattern, f);
  // Alles nur vorne (oder nur hinten) verlangt: die andere Seite bleibt garantiert leer
  const frei = logoImg ? '' : leereSeite(prompt);
  const grund = frei && grundVon(pattern, body, prompt);
  if (grund) {
    const R = rechteck(bodyPls.find((p) => p.id === frei));
    body = imgCanvas(body);
    const ctx = body.getContext('2d');
    ctx.fillStyle = `rgb(${grund.join(',')})`;
    ctx.fillRect(R.x, R.y, R.w, R.h);
  }
  const sleeves = await macheAermel({ body, pattern, wish: prompt, rf, grund: grundVon(pattern, body, prompt), onStep });
  return buildDesign({ body, sleeves, wish: prompt, rf, logo: logoImg || null, letzte: prompt }, pattern, prompt);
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

// ---------- Ebenen: vorhandene Motive gehen nie mehr durch die KI ----------
function formMaske(pls) {
  const m = new Uint8Array(W * H);
  for (const R of pls.map(rechteck)) for (let y = R.y; y < R.y + R.h; y++) m.fill(1, y * W + R.x, y * W + R.x + R.w);
  return m;
}
const alsCanvas = (daten) => { const c = canvas(); c.getContext('2d').putImageData(new ImageData(daten, W, H), 0, 0); return c; };

// Ebenen zu einem Bild zusammenlegen
function legeZusammen(grund, ebenen, pattern) {
  const c = canvas();
  const ctx = c.getContext('2d');
  ctx.fillStyle = GREY;
  ctx.fillRect(0, 0, W, H);
  const rects = bodyRects(pattern);
  ctx.fillStyle = `rgb(${grund.join(',')})`;
  ctx.beginPath();
  for (const R of rects) ctx.rect(R.x, R.y, R.w, R.h);
  ctx.fill();
  ctx.clip();
  for (const e of ebenen) ctx.drawImage(e.bild, 0, 0);
  return c;
}
function ausEbenen(state, pattern) {
  return buildDesign({ ...state, body: legeZusammen(state.grund, state.ebenen, pattern) }, pattern, state.wish);
}

// Fertiges Design mit einfarbigem Grund → erste Ebene "alles, was schon da ist". null = nicht trennbar (Muster, Foto-Hintergrund)
function alsEbenen(state, pattern) {
  if (state.ebenen && state.grund) return { grund: state.grund, ebenen: state.ebenen };
  const grund = grundVon(pattern, state.body, state.wish);
  if (!grund) return null;
  return { grund, ebenen: [{ text: state.wish, worte: ebenenWorte(ohneAermel(state.wish)), bild: alsEbene(state.body, grund, pattern, druckTexte(state.wish).length > 0), original: true }] };
}
function zuschnitt(pattern) {
  const md = pieceMask(pattern, Object.values(bodyLayout(pattern)).filter((p) => p.id));
  const innen = new Uint8Array(W * H);
  for (let p = 0; p < innen.length; p++) if (md[p * 4] >= 128) innen[p] = 1;
  return innen;
}
function alsEbene(img, grund, pattern, mitSchrift) {
  const d = pixel(img).data;
  // Zuerst Rahmen und Reste ausserhalb des Zuschnitts weg, sonst gilt alles innerhalb eines Rahmens als gefülltes Motiv
  const s = ohneHaare(freistellen(d, grund, formMaske(Object.values(bodyLayout(pattern)).filter((p) => p.id))), W, H, zuschnitt(pattern));
  return alsCanvas(innenDeckend(s, d, W, H, mitSchrift));
}
// Shirtfarbe, wie die KI sie zurückgemalt hat (sie trifft sie selten auf den Punkt genau) und wie viel davon noch zu sehen ist
function gemalterGrund(d, form, farbe) {
  const s = [[], [], []];
  let all = 0;
  for (let p = 0; p < form.length; p += 7) { if (!form[p]) continue; all++; if (abst(d, p * 4, farbe) < 66) for (let k = 0; k < 3; k++) s[k].push(d[p * 4 + k]); }
  const n = s[0].length;
  return { anteil: n / all, farbe: n ? s.map((v) => v.sort((a, b) => a - b)[n >> 1]) : farbe };
}

const seitenText = (nur) => (nur === 'front' ? '\nORT: NUR im LINKEN Rechteck (Vorderteil). Das rechte Rechteck bleibt leer in der Shirtfarbe.' : nur === 'back' ? '\nORT: NUR im RECHTEN Rechteck (Rückenteil). Das linke Rechteck bleibt leer in der Shirtfarbe.' : '');

// Wie viel vom Shirt ist von diesen Ebenen bedeckt? (0…1)
function deckung(ebenen, form) {
  const zu = new Uint8Array(form.length);
  for (const e of ebenen) { const a = pixel(e.bild).data; for (let p = 0; p < zu.length; p++) if (a[p * 4 + 3] > 200) zu[p] = 1; }
  let n = 0;
  let all = 0;
  for (let p = 0; p < form.length; p += 3) if (form[p]) { all++; if (zu[p]) n++; }
  return n / all;
}

// Etwas Neues hinzufügen. null = geht mit Ebenen nicht, dann normale Änderung
async function fuegeHinzu({ design, neu, size, onStep }) {
  const pattern = buildPattern('M');
  const prev = design.ai;
  const st = alsEbenen(prev, pattern);
  if (!st) return null;
  const { grund } = st;
  let ebenen = [...st.ebenen];
  const bodyPls = Object.values(bodyLayout(pattern)).filter((p) => p.id);
  const form = formMaske(bodyPls);
  const rects = bodyRects(pattern);
  const orte = new Set(auftraege(neu.text).flatMap((a) => a.orte));
  const nur = orte.has('front') && !orte.has('back') ? 'front' : orte.has('back') && !orte.has('front') ? 'back' : '';
  const wish = `${prev.wish}\nÄnderung: ${neu.text}`;
  const wishTest = `${willGrauesShirt(prev.wish) ? prev.wish : neu.text} weiss`;
  // Vordergrund: Die KI sieht nur die vorderen Motive. Hintergrundmotive dürfen überdeckt werden (Text über dem Drachen).
  const vordere = ebenen.filter((e) => !e.hinten);
  const alt = legeZusammen(grund, vordere, pattern);
  // Die vorderen Motive füllen das Shirt fast ganz: Ein Hintergrund aus eigener Ebene wäre kaum zu sehen. Dann soll die KI
  // ihn passend in die Lücken malen, die Schutzmaske hält die Motive fest.
  if (neu.hinten && deckung(vordere, form) > 0.6) return null;
  const mitSchrift = druckTexte(neu.text).length > 0;
  const farbe = `rgb(${grund.join(', ')})`;
  onStep(neu.hinten ? 'Die KI malt das neue Motiv für den Hintergrund … (ca. 1 Min.)' : 'Die KI malt das neue Motiv dazu … (ca. 1 Min.)');
  let bild = null;
  let voll = false;
  // true = die KI malt nur das Neue auf ein leeres Shirt. Auch dann, wenn die verlangte Seite vorne/hinten noch leer ist:
  // Sieht die KI das Motiv der anderen Seite, kopiert sie es sonst gern mit hinüber ("hinten ein Berg" → Adler auch hinten).
  const seiteLeer = !!nur && !vordere.some((e) => { const f = canvas(); const R = rects[bodyPls.findIndex((x) => x.id === nur)]; f.getContext('2d').drawImage(e.bild, R.x, R.y, R.w, R.h, R.x, R.y, R.w, R.h); return motivLage(f, rects).length; });
  let allein = neu.hinten || seiteLeer;
  for (let versuch = 0; versuch < 3 && !bild; versuch++) {
    if (neu.hinten && versuch > 1) break;
    const nochmals = versuch ? 'ACHTUNG: Beim letzten Versuch fehlte das verlangte Motiv. Es MUSS gross und deutlich sichtbar sein.\n\n' : '';
    if (allein) {
      // Die vorhandenen Motive sieht die KI gar nicht: Sie malt nur das Neue auf ein leeres Shirt
      const lage = ebenen.filter((e) => !e.hinten).flatMap((e) => motivLage(e.bild, rects));
      const p = `${nochmals}${EXAKT}\n\nAUFTRAG: Male auf das leere Shirt NUR dieses neue Motiv, sonst nichts: ${koerperSeiten(neu.text)}${seitenText(nur)}\n` +
        (!neu.hinten ? `Es ist ein einzelnes, sauber freigestelltes Motiv auf der glatten Shirtfarbe ${farbe}. Der Grund darum herum bleibt überall genau diese eine Farbe: kein Verlauf, kein Nebel, kein Muster, keine Umgebung. Zeichne es genau EINMAL, an der verlangten Stelle und in der verlangten Grösse.${nur ? '' : ' Ist keine Seite genannt, kommt es auf das Vorderteil.'}\n` : neu.grund ? 'Es ist der HINTERGRUND des ganzen Shirts: fülle beide Rechtecke vollständig damit.\n' : `Es ist ein einzelnes, sauber freigestelltes Hintergrundmotiv auf der glatten Shirtfarbe ${farbe}. Der Grund darum herum bleibt überall genau diese eine Farbe: kein Verlauf, kein Nebel, kein Muster, keine Umgebung. Ist keine Seite genannt, gehört es auf beide Rechtecke. Gross zeichnen; es darf bis nahe an die Kanten reichen.\n`) +
        (lage.length && !neu.hinten ? `Auf dem Shirt liegen schon fertige Motive in diesen Bereichen: ${lage.join('; ')}. Zeichne sie NICHT. Das neue Motiv liegt später davor: Nennt der Kunde keine Stelle, dann an eine freie Stelle daneben.\n` : lage.length ? `Davor werden später vom Programm die schon fertigen Motive gelegt, in diesen Bereichen: ${lage.join('; ')}. Zeichne diese Motive NICHT. Kopf und wichtigste Teile des neuen Motivs sollen möglichst neben oder über diesen Bereichen liegen.\n` : '') +
        `Im Shirt gibt es schon (nur damit der Zeichenstil passt, NICHT zeichnen): ${ohneAermel(prev.wish).slice(0, 1500)}\n\nTECHNIK DER VORLAGE:\n${BODY_RULES_LEER}${technikText(pattern, size, neu.text)}${mitFiguren(neu.text) ? FIGUREN_REGEL : ''}`;
      const img = await callChecked(p, await bodyTemplate(pattern, null, '', grund), pattern, bodyPls, null, wishTest);
      const d = pixel(img).data;
      const g = gemalterGrund(d, form, grund);
      voll = neu.grund || (neu.hinten && g.anteil < 0.12);
      if (!neu.hinten && g.anteil < 0.15) continue;
      if (voll) { const s = new Uint8ClampedArray(d); for (let p2 = 0; p2 < form.length; p2++) s[p2 * 4 + 3] = form[p2] ? 255 : 0; bild = alsCanvas(s); } else bild = alsCanvas(innenDeckend(freistellen(d, g.farbe, form), d, W, H, mitSchrift));
    } else {
      const p = `${nochmals}${bodyAuftrag(prev.wish, '', neu.text, technikText(pattern, size, neu.text))}\n\nDas neue Motiv kommt an eine FREIE Stelle neben die vorhandenen Motive und überdeckt sie nicht. Der Grund bleibt glatt ${farbe}.${seitenText(nur)}`;
      const img = await callChecked(p, await toBlob(imgCanvas(alt)), pattern, bodyPls, null, wishTest);
      const d = richteAus(alt, img, rects);
      const g = gemalterGrund(d, form, grund);
      const da = new Uint8Array(W * H);
      for (const e of vordere) { const a = pixel(e.bild).data; for (let q = 0; q < da.length; q++) if (a[q * 4 + 3] > 60) da[q] = 1; }
      const s = nurNeues(d, g.farbe, da, form, W, H);
      if (s) {
        // Liegt das Neue teilweise AUF einem alten Motiv? Dann würde es angeschnitten
        const m = aenderungsMaske(pixel(alt).data, d, form, W, H).maske;
        let drauf = 0;
        let gesamt = 0;
        for (let q = 0; q < da.length; q++) { if (s[q * 4 + 3] > 80) gesamt++; if (da[q] && m[q] === 1) drauf++; }
        // Dann malt die KI es allein auf ein leeres Shirt, und das Programm legt es darüber
        if (drauf <= gesamt * 0.08) bild = alsCanvas(s);
      }
      if (!bild) { allein = true; continue; }
    }
    if (bild && nur) { const R = rects[bodyPls.findIndex((x) => x.id !== nur)]; bild.getContext('2d').clearRect(R.x, R.y, R.w, R.h); }
    if (bild && !motivLage(bild, rects).length) bild = null;
  }
  // Kein freier Platz gefunden (z. B. Text mitten auf das Motiv): als normale Änderung versuchen
  if (!bild) { if (neu.hinten) throw new Error('Die KI hat das neue Motiv nicht gezeichnet. Ihr Design ist unverändert.'); return null; }
  const e = { text: neu.text, worte: ebenenWorte(neu.text), bild, hinten: neu.hinten, voll };
  if (voll) { ebenen = [e, ...ebenen.filter((x) => !x.voll)]; e.worte.push('hintergrund'); } else if (neu.hinten) { const vor = ebenen.findIndex((x) => !x.hinten); ebenen.splice(vor < 0 ? ebenen.length : vor, 0, e); } else ebenen.push(e);
  const state = { ...prev, grund, ebenen, zuletzt: ebenen.indexOf(e), letzte: neu.text, wish };
  const fertig = ausEbenen(state, pattern);
  // Neuer Hintergrund über das ganze Shirt: die Ärmel müssen dazu passen. Sonst bleiben sie, wie sie sind.
  if (!voll) return fertig;
  const sleeves = await macheAermel({ body: legeZusammen(grund, [e], pattern), pattern, wish: wish.replace(/im hintergrund/gi, ''), rf: !!prev.rf, onStep });
  return buildDesign({ ...fertig.ai, sleeves }, pattern, wish);
}
const BODY_RULES_LEER = txt(`Das Bild zeigt zwei leere flache Schnittteile (RECHTECKE in der Shirtfarbe auf mittelgrauem Grund): links das VORDERTEIL (die linke Brust des Trägers ist im Bild rechts), rechts das RÜCKENTEIL. Lage und Grösse der Rechtecke exakt beibehalten, alles ausserhalb bleibt mittelgrau. Flache Druckvorlage: kein Foto eines Shirts, keine Falten, Nähte, Knöpfe oder Kragen, kein Rahmen. Ärmel sind nicht im Bild.`) + KI_SCHUTZREGEL;

// Wo liegen die Motive? Text für die KI ("linkes Rechteck x 120–540, y 300–820")
function motivLage(bild, rects) {
  const d = pixel(bild).data;
  const out = [];
  rects.forEach((R, i) => {
    let x0 = W, y0 = H, x1 = -1, y1 = -1, n = 0;
    for (let y = R.y; y < R.y + R.h; y += 2) for (let x = R.x; x < R.x + R.w; x += 2) if (d[(y * W + x) * 4 + 3] > 90) { n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (n > 60) out.push(`${i ? 'rechtes' : 'linkes'} Rechteck x ${x0}–${x1}, y ${y0}–${y1}`);
  });
  return out;
}

// Ausserhalb der Druckfläche alles wieder grau. Übermalte Ränder halten sonst als "Rechteck" her, und das Design würde
// bei jeder Änderung ein Stück gestreckt.
function mitGrauemRand(img, pattern) {
  const src = imgCanvas(img);
  const c = canvas();
  const ctx = c.getContext('2d');
  ctx.fillStyle = GREY;
  ctx.fillRect(0, 0, W, H);
  for (const R of bodyRects(pattern)) ctx.drawImage(src, R.x, R.y, R.w, R.h, R.x, R.y, R.w, R.h);
  return c;
}

// KI-Bild genau auf das bisherige Design schieben (sie malt oft ein paar Pixel daneben) → Pixeldaten
function richteAus(alt, neu, rects) {
  const a = pixel(alt).data;
  const b = pixel(neu).data;
  for (const R of rects) zurueckziehen(a, b, W, R);
  return b;
}

// Bisheriges Design behalten und nur die geänderten Stellen aus dem KI-Bild nehmen
// alteStelle: Hier lag ein verschobenes Motiv – dort gilt immer das neue Bild, sonst bleibt ein Schatten davon stehen.
function bewahre(alt, neu, pattern, pls, fein, alteStelle = null) {
  const a = pixel(alt).data;
  const b = richteAus(alt, neu, pls.map(rechteck));
  const form = formMaske(pls);
  let m = aenderungsMaske(a, b, form, W, H, fein);
  // Nur etwas ganz Feines geändert: genauer hinsehen, damit der Wunsch nicht verloren geht
  if (!fein && m.anteil < 0.002) m = aenderungsMaske(a, b, form, W, H, true);
  if (alteStelle) {
    let ring = alteStelle;
    for (let p = 0; p < W * H; p++) if (ring[p] && form[p]) m.maske[p] = 1;
    for (let n = 1; n <= 12; n++) { const g = dicker(ring, W, H, 1); for (let p = 0; p < W * H; p++) if (g[p] && !ring[p] && form[p]) m.maske[p] = Math.max(m.maske[p], 1 - n / 13); ring = g; }
  }
  return { body: alsCanvas(mischen(a, b, m.maske)), anteil: m.anteil };
}

// ---------- Jedes Motiv einzeln ----------
let gruppenNr = 0;
const neueGruppe = () => `g${Date.now().toString(36)}${gruppenNr++}`;
const NAMEN = ['front', 'back'];
const maskiert = (sprite, maske) => { const s = new Uint8ClampedArray(sprite); for (let p = 0; p < maske.length; p++) if (!maske[p]) s[p * 4 + 3] = 0; return alsCanvas(s); };
const rgbVon = (hex) => [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16));

// Ein zusammengelegtes Motivbild → eine Ebene pro Motiv. wunsch liefert die Namen dazu.
function motivEbenen(sprite, rects, wunsch) {
  ohneHaare(sprite, W, H, zuschnitt(buildPattern('M')));
  const m = einzelneMotive(sprite, W, H, rects, NAMEN);
  return m.map((x) => {
    const w = seitenWorte(wunsch, x.seite, m.filter((y) => y.seite === x.seite).length);
    return { ...w, seite: x.seite, gruppe: neueGruppe(), bild: maskiert(sprite, x.maske) };
  });
}
// Ein neu dazugemaltes Motiv: bleibt ganz, nur vorne und hinten werden getrennt beweglich (Gruppe = gehört zusammen)
function seitenEbenen(e, rects) {
  const gruppe = e.gruppe || neueGruppe();
  const d = ohneHaare(pixel(e.bild).data, W, H);
  return rects.map((R, i) => {
    const m = new Uint8Array(W * H);
    let n = 0;
    for (let y = R.y; y < R.y + R.h; y++) for (let x = R.x; x < R.x + R.w; x++) if (d[(y * W + x) * 4 + 3]) { m[y * W + x] = 1; n++; }
    return n > 60 ? { ...e, gruppe, seite: NAMEN[i], quelle: null, m: null, bild: maskiert(d, m) } : null;
  }).filter(Boolean);
}

// Design in einzelne Motive zerlegen. Einfarbiges Shirt: ohne KI, sofort. Muster/Szene: nur mit ki=true (ein KI-Aufruf,
// danach ist es für alle weiteren Änderungen erledigt). Das Aussehen ändert sich dabei nicht.
async function inEbenen(design, { ki = false, onStep = () => {} } = {}) {
  const st = design.ai;
  if (!st || (st.ebenen && !st.ebenen.some((e) => e.original || e.roh))) return design;
  const pattern = buildPattern('M');
  const rects = bodyRects(pattern);
  const roh = st.ebenen?.find((e) => e.roh);
  const glatt = roh ? null : alsEbenen(st, pattern);
  // Sanfter Verlauf (Himmel, Abendrot) sieht am Rand einfarbig aus, ist es aber nicht: viel Halbdurchsichtiges verrät ihn
  const verlauf = glatt && !st.ebenen && (() => { const d = pixel(glatt.ebenen[0].bild).data; const form = formMaske(Object.values(bodyLayout(pattern)).filter((p) => p.id)); let n = 0; let all = 0; for (let p = 0; p < form.length; p += 3) if (form[p]) { all++; const a = d[p * 4 + 3]; if (a > 12 && a < 170) n++; } return n / all > 0.08; })();
  if (glatt && !verlauf) {
    const ebenen = glatt.ebenen.flatMap((e) => (e.original ? motivEbenen(pixel(e.bild).data, rects, st.wish) : [e]));
    return buildDesign({ ...st, grund: glatt.grund, ebenen, zuletzt: -1 }, pattern, st.wish);
  }
  if (!ki || st.untrennbar) return design;
  const bild = roh ? roh.bild : st.body;
  onStep('Hintergrund und Motive werden einmalig getrennt … (ca. 1 Min.)');
  const t = await trenneSzene(bild, pattern).catch((e) => { console.error(e); return null; });
  if (!t) return { ...design, ai: { ...st, untrennbar: true } };
  const hinter = { text: 'Hintergrund', worte: ['hintergrund'], bild: t.platte, hinten: true, voll: true };
  const motive = motivEbenen(t.sprite, rects, roh ? roh.text : st.wish);
  const grund = st.grund || rgbVon(design.background);
  const ebenen = roh ? st.ebenen.flatMap((e) => (e === roh ? [hinter, ...motive] : [e])) : [hinter, ...motive];
  return buildDesign({ ...st, grund, ebenen, zuletzt: -1 }, pattern, st.wish);
}

// Bild mit Muster oder Szene: Die KI malt es einmal ohne Motive. Der Unterschied sind die Motive, und die werden aus dem
// ORIGINAL ausgeschnitten, nicht neu gemalt. → { platte, sprite } oder null
async function trenneSzene(bild, pattern) {
  const pls = Object.values(bodyLayout(pattern)).filter((p) => p.id);
  const form = formMaske(pls);
  const alt = imgCanvas(bild);
  const d = pixel(alt).data;
  const neu = normalize(await callAI(`RETUSCHE: Entferne aus dem Bild ALLE Motive im Vordergrund vollständig: Tiere, Menschen, Figuren, Gegenstände, Schriften, Nummern, Logos. Übrig bleibt NUR der Hintergrund (Farbe, Muster, Himmel, Landschaft). Male ihn an diesen Stellen nahtlos weiter, so als wären die Motive nie da gewesen.
Nichts Neues hinzufügen. Der Hintergrund bleibt sonst exakt gleich: gleiche Farben, gleiche Lage, gleiche Grösse. Die zwei Rechtecke und das Grau ausserhalb bleiben genau, wie sie sind.`, await toBlob(mitGrauemRand(alt, pattern))), pls, pattern, true);
  const e = richteAus(alt, neu, pls.map(rechteck));
  const N = W * H;
  let m = new Uint8Array(N);
  for (let p = 0; p < N; p++) if (form[p] && abst(d, p * 4, [e[p * 4], e[p * 4 + 1], e[p * 4 + 2]]) > 90) m[p] = 1;
  // Nur kräftige Flächen sind Motive. Leicht anders nachgemalte Wolken oder Linien geben dünne Säume.
  const { lab, boxen } = flaechen(m, W, H);
  // Ausnahme Schrift: schmal, aber mit sehr klarem Kontrast.
  const kern = new Int32Array(boxen.length);
  const fein = new Int32Array(boxen.length);
  const kraft = new Float64Array(boxen.length);
  for (let y = 3; y < H - 3; y++) for (let x = 3; x < W - 3; x++) {
    const p = y * W + x;
    if (!lab[p]) continue;
    kraft[lab[p]] += abst(d, p * 4, [e[p * 4], e[p * 4 + 1], e[p * 4 + 2]]);
    if (m[p - 1] && m[p + 1] && m[p - W] && m[p + W]) fein[lab[p]]++;
    if (m[p - 3] && m[p + 3] && m[p - 3 * W] && m[p + 3 * W]) kern[lab[p]]++;
  }
  const gross = Math.max(0, ...kern);
  const gut = boxen.map((b, i) => !!b && (kern[i] >= Math.max(40, gross * 0.01) || (fein[i] >= 40 && kraft[i] / b.n > 190)));
  if (gross < 300 && !gut.some(Boolean)) return null; // keine Motive gefunden
  for (let p = 0; p < N; p++) if (lab[p] && !gut[lab[p]]) m[p] = 0;
  // Löcher im Motiv gehören dazu
  const aussen = new Uint8Array(N);
  const zu = dicker(m, W, H, 2);
  const st = [0];
  aussen[0] = 1;
  while (st.length) { const p = st.pop(); const x = p % W; for (const q of [x ? p - 1 : -1, x < W - 1 ? p + 1 : -1, p - W, p + W]) if (q >= 0 && q < N && !aussen[q] && !zu[q]) { aussen[q] = 1; st.push(q); } }
  const rand = dicker(aussen, W, H, 3);
  // … ausser dort scheint wirklich der Hintergrund durch (das Loch in „0“ oder „A“)
  const loch = new Uint8Array(N);
  for (let p = 0; p < N; p++) if (!m[p] && !rand[p]) loch[p] = 1;
  const L = flaechen(loch, W, H);
  const diff = new Float64Array(L.boxen.length);
  for (let p = 0; p < N; p++) if (L.lab[p]) diff[L.lab[p]] += abst(d, p * 4, [e[p * 4], e[p * 4 + 1], e[p * 4 + 2]]);
  const offen = L.boxen.map((q, i) => !!q && q.n < 2500 && diff[i] / q.n < 30);
  let n = 0;
  let all = 0;
  for (let p = 0; p < N; p++) { if (loch[p] && !offen[L.lab[p]]) m[p] = 1; if (form[p]) { all++; if (m[p]) n++; } }
  if (n > all * 0.7) return null; // alles wurde neu gemalt: nicht trennbar
  const sprite = new Uint8ClampedArray(d);
  const saum = dicker(m, W, H, 1);
  for (let p = 0; p < N; p++) sprite[p * 4 + 3] = m[p] ? 255 : saum[p] ? 120 : 0;
  // Darunter: überall das Original, nur unter den Motiven der nachgemalte Hintergrund
  const platte = new Uint8ClampedArray(d);
  let ring = dicker(m, W, H, 3);
  const weich = new Float32Array(N);
  for (let p = 0; p < N; p++) if (ring[p]) weich[p] = 1;
  for (let k = 1; k <= 4; k++) { const g = dicker(ring, W, H, 1); for (let p = 0; p < N; p++) if (g[p] && !ring[p]) weich[p] = 1 - k / 5; ring = g; }
  for (let p = 0; p < N; p++) { for (let k = 0; k < 3; k++) platte[p * 4 + k] = d[p * 4 + k] * (1 - weich[p]) + e[p * 4 + k] * weich[p]; platte[p * 4 + 3] = form[p] ? 255 : 0; }
  return { platte: alsCanvas(platte), sprite };
}

// ---------- Lage einer Ebene ----------
// quelle = { bild, x, y }: unverändertes Original (zugeschnitten), m = [a,b,c,d,e,f]: Lage im Vorlagenbild
const GLEICH = [1, 0, 0, 1, 0, 0];
const mal = (p, q) => [p[0] * q[0] + p[2] * q[1], p[1] * q[0] + p[3] * q[1], p[0] * q[2] + p[2] * q[3], p[1] * q[2] + p[3] * q[3], p[0] * q[4] + p[2] * q[5] + p[4], p[1] * q[4] + p[3] * q[5] + p[5]];
function kasten(bild) {
  const d = pixel(bild).data;
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}
function mitQuelle(e) {
  if (e.quelle) return e;
  const k = kasten(e.bild);
  if (!k) return e;
  const c = document.createElement('canvas');
  c.width = k.w + 4;
  c.height = k.h + 4;
  c.getContext('2d').drawImage(imgCanvas(e.bild), 2 - k.x, 2 - k.y);
  return { ...e, quelle: { bild: c, x: k.x - 2, y: k.y - 2 }, m: GLEICH };
}
// Ebene an der Lage m aus dem Original neu zeichnen (nie aus einer schon bewegten Kopie)
function zeichneEbene(e, m, pattern) {
  const c = canvas();
  const ctx = c.getContext('2d');
  const i = NAMEN.indexOf(e.seite);
  if (i >= 0) { const R = bodyRects(pattern)[i]; ctx.beginPath(); ctx.rect(R.x, R.y, R.w, R.h); ctx.clip(); }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.setTransform(...m);
  ctx.drawImage(e.quelle.bild, e.quelle.x, e.quelle.y);
  return { ...e, m, bild: c };
}
const deckkraft = (ebenen) => {
  const a = new Float32Array(W * H);
  for (const e of ebenen) { const d = pixel(e.bild).data; for (let p = 0; p < a.length; p++) a[p] = Math.max(a[p], d[p * 4 + 3] / 255); }
  return a;
};
const nachher = (P) => [P.F, 0, 0, P.F, P.X - P.cx * P.F, P.Y - P.cy * P.F];

// Motive nr gemeinsam verschieben/vergrössern. → { design, text } oder null
function schiebe(st, nr, op, pattern, size, name) {
  const px = pxProMm(pattern, size);
  const ebenen = [...st.ebenen];
  let info = null;
  for (const pl of Object.values(bodyLayout(pattern)).filter((p) => p.id)) {
    const hier = nr.filter((i) => ebenen[i].seite === pl.id);
    if (!hier.length) continue;
    const P = plane(deckkraft(hier.map((i) => ebenen[i])), pl, pattern, px, op, hier.every((i) => ebenen[i].hinten));
    if (!P) continue;
    for (const i of hier) { const e = mitQuelle(ebenen[i]); if (e.quelle) ebenen[i] = zeichneEbene(e, mal(nachher(P), e.m), pattern); }
    if (!info || P.q < info.q) info = P;
  }
  if (!info) return null;
  return { design: ausEbenen({ ...st, ebenen, zuletzt: nr[nr.length - 1] }, pattern), text: bewegText(info, name) };
}

// Mehrere Motive kämen infrage ("Löwe" bei Löwe, Berg und Schrift): Die KI zeigt einmal, welches es ist. Danach ist der Name bekannt.
async function erkenne(design, was, nr, op, pattern) {
  const st = design.ai;
  const maske = await findeMotiv(st.body, pattern, { ...op, was });
  if (!maske) return null;
  const treffer = [];
  let teil = { n: 0, i: -1 };
  for (const i of nr) {
    const d = pixel(st.ebenen[i].bild).data;
    let n = 0;
    let drin = 0;
    for (let p = 0; p < maske.length; p++) if (d[p * 4 + 3] > 90) { n++; if (maske[p]) drin++; }
    if (n && drin > n * 0.6) treffer.push(i);
    else if (drin > teil.n) teil = { n: drin, i };
  }
  if (!treffer.length) return teil.i >= 0 ? { design, nr: [teil.i], ganz: false, maske } : { maske };
  const w = nomen(was);
  const gruppe = neueGruppe();
  const ebenen = st.ebenen.map((e, i) => (treffer.includes(i) ? { ...e, worte: w, kopf: w, text: was, unsicher: false, gruppe } : nr.includes(i) ? { ...e, worte: e.worte.filter((x) => !gemeinsam([x], w).length) } : e));
  // Bleibt für ein einziges Motiv noch ein Name übrig, ist auch das klar
  return { design: { ...design, ai: { ...st, ebenen } }, nr: treffer, ganz: true };
}
// Das Wort aus der Anweisung, das ein Motiv meint ("mach den Löwen blau" → "Löwen")
const motivWort = (text, ebenen) => { const alle = ebenen.flatMap((e) => e.worte); return String(text).split(/[^\wäöüÄÖÜß-]+/).filter((w) => gemeinsam(nomen(w), alle).length).join(' ') || ''; };

async function suche(design, was, op, pattern, opts = {}) {
  const st = design.ai;
  if (!st.ebenen) return null;
  const g = gemeint(was, st.ebenen, { zuletzt: st.zuletzt ?? -1, seiten: op.seiten || [], ...opts });
  if (!g?.unsicher) return g ? { design, ...g } : null;
  return erkenne(design, motivWort(was, st.ebenen) || was, g.unsicher, { seiten: [], ...op }, pattern);
}

// Welcher Text steht nach dieser Änderung da? '' = unklar (dann lässt sich die Schriftart nicht von Hand ändern)
export function neuerText(change, alt) {
  const q = druckTexte(change).find((t) => !gleicherText(t, alt));
  if (q) return q;
  const m = change.match(/(?:schreibe?|mach\w*)\s+(.+?)\s+(?:statt|anstatt|anstelle)(?:\s|$)/i);
  if (m) return m[1].trim();
  return /statt|anstelle|ersetz|buchstab|schreib|heiss|heiß|wort|text/i.test(change) ? '' : alt;
}

// ---------- Ein Motiv ändern ----------
// Die KI sieht nur dieses Motiv auf leerem Shirt, alle anderen bleiben Pixel für Pixel.
async function aendereEbene({ design, nr, change, size, onStep }) {
  const pattern = buildPattern('M');
  const st = design.ai;
  const wish = `${st.wish}\nÄnderung: ${change}`;
  const teile = nr.map((i) => st.ebenen[i]);
  const e = teile[0];
  if (!e.voll && nurWeg(change, teile.flatMap((t) => t.worte))) return ausEbenen({ ...st, ebenen: st.ebenen.filter((_, i) => !nr.includes(i)), zuletzt: -1, letzte: change, wish }, pattern);
  if (e.ring) return ringDazu({ design, text: e.text, aendern: change, ersetzt: nr, size, onStep });
  const allein = buildDesign({ body: legeZusammen(st.grund, teile, pattern), sleeves: st.sleeves, wish: e.text, rf: st.rf, logo: st.logo }, pattern, e.text);
  const neu = await kiAenderung({ design: allein, change, size, bezug: e.text, onStep });
  let ersatz;
  if (e.voll) {
    const s = new Uint8ClampedArray(pixel(neu.ai.body).data);
    const form = formMaske(Object.values(bodyLayout(pattern)).filter((p) => p.id));
    for (let p = 0; p < form.length; p++) s[p * 4 + 3] = form[p] ? 255 : 0;
    ersatz = [{ ...e, bild: alsCanvas(s), text: `${e.text}. ${change}` }];
  } else {
    const bild = alsEbene(neu.ai.body, st.grund, pattern, druckTexte(`${e.text}\n${change}`).length > 0);
    // Die KI hat die Schrift neu gemalt: Schriftart und Original von vorher gelten nicht mehr
    ersatz = seitenEbenen({ ...e, ...(e.schrift ? { schrift: { text: neuerText(change, e.schrift.text), rund: e.schrift.rund }, flach: null, unten: null, haupt: 0, orig: null } : {}), bild, text: `${e.text}. ${change}`, worte: [...new Set([...teile.flatMap((t) => t.worte), ...ebenenWorte(change)])] }, bodyRects(pattern));
  }
  const ebenen = st.ebenen.flatMap((x, i) => (i === nr[0] ? ersatz : nr.includes(i) ? [] : [x]));
  const zuletzt = ersatz.length ? ebenen.indexOf(ersatz[ersatz.length - 1]) : -1;
  return { ...ausEbenen({ ...st, ...(e.voll ? { sleeves: neu.ai.sleeves } : {}), ebenen, zuletzt, letzte: change, wish }, pattern), hinweis: neu.hinweis };
}

// Was ist schon auf dem Shirt?
const motivWorte = (st) => (st.ebenen ? st.ebenen.flatMap((e) => e.worte) : nomen(ohneAermel(st.wish)));

// Eine Anweisung ohne Masse: neue Ebene, einzelne Ebene oder allgemeine Änderung
async function einSchritt({ design, change, size, onStep }) {
  const pattern = buildPattern('M');
  const st = design.ai;
  const neu = hinzu(change, motivWorte(st));
  if (neu && !neu.ganz) {
    const r = await fuegeHinzu({ design, neu, size, onStep });
    if (r) {
      // Vorder- und Rückseite einzeln beweglich
      const e = r.ai.ebenen[r.ai.zuletzt];
      if (!e || e.voll) return r;
      const s = seitenEbenen({ ...e, kopf: kopfWorte(e.text.replace(/^.*?(?=(?:^|\s)(?:ein|eine|einen|zwei|drei|vier|fünf|mehrere|viele)\s)/i, '')) }, bodyRects(pattern));
      const ebenen = r.ai.ebenen.flatMap((x) => (x === e ? s : [x]));
      return { ...r, ai: { ...r.ai, ebenen, zuletzt: ebenen.indexOf(s[s.length - 1]) } };
    }
  }
  const orte = auftraege(change).flatMap((a) => a.orte);
  const voll = st.ebenen ? st.ebenen.findIndex((e) => e.voll) : -1;
  if (st.ebenen && !neu && !orte.includes('sleeve') && !orte.includes('trim') && !farbAenderung(change)) {
    if (/hintergrund/i.test(change)) { if (voll >= 0 && !/im hintergrund/i.test(change)) return aendereEbene({ design, nr: [voll], change, size, onStep }); }
    else if (!betrifftAlles(change)) {
      const g = await suche(design, change, { seiten: orte.filter((o) => NAMEN.includes(o)) }, pattern);
      if (g?.nr?.length) return aendereEbene({ design: g.design, nr: g.nr, change, size, onStep });
    }
  }
  return kiAenderung({ design, change, size, bezug: nurBezug(change) ? st.letzte || '' : '', schuetzen: !!neu?.hinten, onStep });
}

// Liegt das Motiv hinter anderen, ohne eigene Ebene zu sein (Shirt voller Figuren, Drache in den Lücken)?
const inLuecken = (st, was) => !(st.ebenen || []).some((e) => (e.hinten || !e.unsicher) && gemeinsam(nomen(was), e.worte).length) && nomen(was).length > 0 && st.wish.split('\nÄnderung: ').some((t, i) => t.split(/[.!?\n]+/).some((s) => (i ? /hintergrund|hinter\s/i : /^\s*(?:im hintergrund|hinter\s)/i).test(s) && gemeinsam(nomen(was), nomen(s)).length > 0));

// Verschieben/Grösse: rechnet das Programm am gemeinten Motiv. null = nicht sicher erkannt
async function bewegung(design, pattern, size, op) {
  const was = op.was || '';
  const g = await suche(design, was, op, pattern, { alles: !!was && istAlles(was) });
  if (g?.nr?.length) {
    const st = g.design.ai;
    const e = st.ebenen[g.nr[0]];
    const name = nomen(was).length ? was : '';
    if (e.ring) return schiebeRing(st, g.nr[0], op, pattern, name);
    if (g.ganz) return schiebe(st, g.nr, op, pattern, size, name);
    // Nur ein Teil des Motivs ("die Krone"): allein suchen, die anderen Motive stören nicht
    const r = await nachMass(legeZusammen(st.grund, [e], pattern), pattern, size, op);
    if (!r?.body) return r;
    const s = seitenEbenen({ ...e, bild: alsEbene(r.body, st.grund, pattern, druckTexte(e.text).length > 0) }, bodyRects(pattern));
    const ebenen = st.ebenen.flatMap((x) => (x === e ? s : [x]));
    return { design: ausEbenen({ ...st, ebenen, zuletzt: g.nr[0] }, pattern), text: r.text };
  }
  if (g?.maske) return { maske: g.maske };
  const st = design.ai;
  const r = await nachMass(st.body, pattern, size, op);
  if (!r?.body) return r;
  const { ebenen, grund, zuletzt, ...rest } = st; // im ganzen Bild bewegt: die Ebenen stimmen nicht mehr
  return { design: buildDesign({ ...rest, body: r.body }, pattern, st.wish), text: r.text };
}

// ---------- Rund um den Hals ----------
const ringTeile = (pattern) => { const L = bodyLayout(pattern); return NAMEN.map((id) => ({ piece: pattern.pieces.find((p) => p.id === id), pl: L[id] })); };
// Ring aus der KI-Zeichnung auf Vorder- und Rückenteil legen
function legeRing(e, pattern) {
  const d = pixel(e.ring.bild).data;
  const { daten } = ringAufTeile(d, W, H, e.ring.mass, ringTeile(pattern), W, H, { breite: e.ring.breite, abstand: e.ring.abstand });
  return { ...e, bild: alsCanvas(daten) };
}
// Vorlage: nur ein Stoffring in der Shirtfarbe auf Grau. Kein Shirt zu sehen, sonst malt die KI eines hinein.
function ringVorlage(farbe, bild = null) {
  const c = canvas();
  const ctx = c.getContext('2d');
  ctx.fillStyle = GREY;
  ctx.fillRect(0, 0, W, H);
  ctx.beginPath();
  ctx.arc(RING.cx, RING.cy, RING.aussen, 0, 2 * Math.PI);
  ctx.arc(RING.cx, RING.cy, RING.loch, 0, 2 * Math.PI, true);
  ctx.fillStyle = `rgb(${farbe.join(',')})`;
  ctx.fill();
  if (bild) ctx.drawImage(bild, 0, 0);
  return c;
}
async function maleRing({ text, aendern = '', vorher = null, farbe, onStep }) {
  const f = `rgb(${farbe.join(', ')})`;
  const seite = MODEL.id === 'tshirt' ? 'genau unten in der Mitte (6 Uhr)' : 'unten, etwas rechts neben der Mitte (5 Uhr)';
  const was = text.replace(/rund\s*(?:her)?um|rings\s*(?:her)?um/gi, 'um').replace(/(?:um|entlang|am|beim)\s+(?:(?:den|dem|des)\s+)?(?:ganzen\s+)?(?:hals\w*|kragen|nacken|ausschnitt)/gi, ' ').replace(/^\s*(?:bitte\s+)?(?:mach\w*|setz\w*|mal\w*|zeichne\w*|ich\s+(?:will|möchte|hätte\s+gerne?))\s+/i, '').replace(/\s+/g, ' ').trim() || text;
  let best = null;
  for (let v = 0; v < 3; v++) {
    onStep(v ? 'Der Ring um den Hals wird nochmals genauer gemalt … (ca. 1 Min.)' : 'Die KI malt das Motiv als ganzen Ring um den Hals … (ca. 1 Min.)');
    const p = `WICHTIG: Dieses Bild zeigt KEIN Shirt. Alles, was oben über Shirts, Vorderseite, Rückseite, Kragen, Ärmel und Silhouette steht, gilt für dieses Bild NICHT. Zeichne kein Shirt und kein Kleidungsstück.
${v ? 'ACHTUNG: Der letzte Versuch war falsch. Es darf NUR der geschlossene Ring zu sehen sein, ohne Lücke, und sonst gar nichts.\n' : ''}DIE VORLAGE: ein flacher, runder Ring (wie ein Kranz oder ein Donut von oben) in der Farbe ${f} auf hellgrauem Grund. Mittelpunkt x=${RING.cx}, y=${RING.cy}, innerer Radius ${RING.loch}, äusserer Radius ${RING.aussen} Pixel. Form, Grösse und Lage des Rings bleiben genau so. Das Loch in der Mitte und alles ausserhalb bleiben leer und hellgrau.

` +
      (aendern ? `AUFTRAG: Auf dem Ring liegt schon ein fertiges Motiv. Ändere NUR dies: ${aendern}\nAlles andere bleibt gleich (Zeichenstil, Lage, geschlossener Ring).\n`
        : `AUFTRAG: Zeichne auf den Ring als EINEN geschlossenen Ring: ${was}\n`) +
      `- Das Motiv folgt dem Kreis und läuft volle 360 Grad ohne Lücke herum: unten, links, oben UND rechts. Überall etwa gleich dick, rund 110 bis 150 Pixel, auf der Mitte des Ringbands (Radius etwa 340). Abstand zu beiden Ringkanten mindestens 30 Pixel.
- Ein Tier mit langem Körper (Schlange, Drache) ist EIN einziges Tier, dessen Körper sich genau einmal im Kreis herumlegt. Der Kopf liegt ${seite}, die Schwanzspitze schliesst direkt beim Kopf an. Kein halbes Tier, keine zwei Tiere.
- Einzelne Dinge (Blumen, Sterne, Buchstaben) liegen dicht aneinandergereiht wie ein Kranz.
- Der Stoff des Rings bleibt dort, wo kein Motiv ist, glatt und einfarbig ${f}: kein Schatten, kein Schein, kein Muster, keine Linie.
- NUR dieses eine Motiv. Keine anderen Tiere, Figuren, Gegenstände oder Texte.${KI_SCHUTZREGEL}${mitFiguren(text) ? FIGUREN_REGEL : ''}`;
    const img = await callAI(p, await toBlob(ringVorlage(farbe, vorher)));
    const d = pixel(img).data;
    const form = new Uint8Array(W * H);
    let fremd = 0;
    let grau = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const r = Math.hypot(x - RING.cx, y - RING.cy);
      const q = y * W + x;
      if (r > RING.loch + 9 && r < RING.aussen - 9) form[q] = 1;
      else if (r < RING.loch - 25 || r > RING.aussen + 25) { grau++; if (abst(d, q * 4, [200, 200, 200]) > 90) fremd++; }
    }
    const g = gemalterGrund(d, form, farbe);
    const s = ohneHaare(innenDeckend(freistellen(d, g.farbe, form), d, W, H, druckTexte(text).length > 0, [RING.cy * W + RING.cx]), W, H);
    for (let q = 0; q < form.length; q++) if (!form[q]) s[q * 4 + 3] = 0;
    const mass = ringMessen(s, W, H);
    // Gut = geschlossen, nichts daneben gemalt, und der Stoff ist noch zu sehen (sonst wurde das ganze Bild übermalt)
    const ok = fremd / grau < 0.05 && g.anteil > 0.15;
    const note = ok ? mass.gefuellt : 0;
    if (!best || note > best.note) best = { bild: alsCanvas(s), mass, note };
    if (best.note >= 0.95) break;
    if (v === 1 && best.note >= 0.85) break;
  }
  if (best.note < 0.85) throw new Error('Der Ring um den Hals ist der KI nicht gelungen. Ihr Design ist unverändert.');
  return best;
}
// Bisheriges Bild als Ganzes zur untersten Ebene machen
function mitGrundEbene(design, pattern) {
  const st = design.ai;
  const d = new Uint8ClampedArray(pixel(st.body).data);
  const form = formMaske(Object.values(bodyLayout(pattern)).filter((p) => p.id));
  for (let p = 0; p < form.length; p++) d[p * 4 + 3] = form[p] ? 255 : 0;
  return { ...st, grund: rgbVon(design.background), ebenen: [{ text: st.wish, worte: ['hintergrund'], bild: alsCanvas(d), voll: true, hinten: true, roh: true }] };
}
// Motiv rund um den Hals hinzufügen oder (ersetzt) neu malen
async function ringDazu({ design, text, aendern = '', ersetzt = null, size, onStep }) {
  const pattern = buildPattern('M');
  let st = design.ai;
  // Ohne trennbare Ebenen bleibt das bisherige Bild als Ganzes darunter
  if (!st.ebenen) st = mitGrundEbene(design, pattern);
  // "Mach DIE Schlange ganz um den Hals": die bisherige (halbe) Schlange ersetzen
  let weg = ersetzt || [];
  const worte = nomen(text).filter((w) => !/^(hals|nack|krag|ausschnitt|rund|ring)/.test(w));
  if (!ersetzt) {
    const t = st.ebenen.map((e, i) => i).filter((i) => !st.ebenen[i].voll && gemeinsam(worte, st.ebenen[i].worte).length);
    const sicher = t.filter((i) => st.ebenen[i].ring || (!st.ebenen[i].unsicher && gemeinsam(worte, st.ebenen[i].kopf || []).length));
    if (/(?:^|\s)(?:die|den|das|diese\w?|mach(?:e|t)? sie|sie|ihn)\s/i.test(text.replace(/(?:um|an|entlang)\s+(?:den|das|die)\s/gi, ' '))) {
      if (sicher.length) weg = sicher;
      else if (t.length) { const r = await erkenne({ ...design, ai: st }, motivWort(text, st.ebenen), t, { seiten: [] }, pattern); if (r?.ganz) { weg = r.nr; } }
    }
  }
  const alt = ersetzt ? st.ebenen[ersetzt[0]] : null;
  const { bild, mass } = await maleRing({ text, aendern, vorher: alt?.ring.bild, farbe: st.grund, onStep });
  const e = legeRing({ text: aendern ? `${text}. ${aendern}` : text, worte, kopf: worte.slice(0, 1), gruppe: neueGruppe(), ring: { bild, mass, breite: alt?.ring.breite || 1, abstand: alt?.ring.abstand ?? 12 } }, pattern);
  const ebenen = [...st.ebenen.filter((_, i) => !weg.includes(i)), e];
  const wish = `${st.wish}\nÄnderung: ${aendern || text}`;
  const fertig = ausEbenen({ ...st, ebenen, zuletzt: ebenen.length - 1, letzte: aendern || text, wish }, pattern);
  return { ...fertig, hinweis: aendern || MODEL.id === 'tshirt' ? '' : txt('Vorne in der Mitte liegt die Knopfleiste über dem Ring.') };
}
function schiebeRing(st, i, op, pattern, name) {
  const e = st.ebenen[i];
  const f = op.faktor || 1;
  const breite = Math.max(0.5, Math.min(1.8, e.ring.breite * f));
  const abstand = Math.max(4, Math.min(90, e.ring.abstand + (op.dy || 0)));
  const ebenen = [...st.ebenen];
  ebenen[i] = legeRing({ ...e, ring: { ...e.ring, breite, abstand } }, pattern);
  const was = name || 'Der Ring';
  const text = f !== 1 ? `„${was}“ ist jetzt ${f > 1 ? 'breiter' : 'schmaler'}.` : op.dy ? `„${was}“ sitzt jetzt ${String(Math.round(abstand) / 10).replace('.', ',')} cm unter der Halsnaht.` : `„${was}“ läuft rund um den Hals und kann nur höher, tiefer, breiter oder schmaler werden.`;
  return { design: ausEbenen({ ...st, ebenen, zuletzt: i }, pattern), text };
}

// Platz für den Ring lassen: Motive beginnen erst darunter
const unterRing = (pattern) => ringTeile(pattern).map(({ piece, pl }) => { const n = halsNaht(piece); const [x, y] = n.pts[n.pts.length >> 1]; return Math.round(pl.place(x, y + 90)[1]); });
// Ragt trotzdem etwas in den Ring hinein, schiebt das Programm die Motive dieser Seite gemeinsam nach unten (und macht sie kleiner, wenn der Platz fehlt)
function rueckeUnterRing(design, pattern) {
  let st = design.ai;
  if (!st.ebenen) return design;
  unterRing(pattern).forEach((ab, i) => {
    const pl = bodyLayout(pattern)[NAMEN[i]];
    const nr = st.ebenen.map((e, j) => j).filter((j) => st.ebenen[j].seite === NAMEN[i] && !st.ebenen[j].hinten);
    const k = nr.map((j) => kasten(st.ebenen[j].bild)).filter(Boolean);
    if (!k.length) return;
    const oben = Math.min(...k.map((q) => q.y));
    const unten = Math.max(...k.map((q) => q.y + q.h));
    if (oben >= ab) return;
    const platz = pl.oy + pl.h - 15 * pl.k - ab;
    const f = Math.min(1, platz / (unten - oben));
    const x = (Math.min(...k.map((q) => q.x)) + Math.max(...k.map((q) => q.x + q.w))) / 2;
    const ebenen = [...st.ebenen];
    for (const j of nr) { const e = mitQuelle(ebenen[j]); if (e.quelle) ebenen[j] = zeichneEbene(e, mal([f, 0, 0, f, x - x * f, ab - oben * f], e.m), pattern); }
    st = ausEbenen({ ...st, ebenen }, pattern).ai;
  });
  return buildDesign(st, pattern, st.wish);
}
function halsFrei(pattern) {
  const [v, h] = unterRing(pattern);
  return `\n\nPLATZ AM HALS FREI LASSEN – PFLICHT: Rund um den Halsausschnitt kommt später noch etwas hin. Im linken Teil beginnt jedes Motiv erst unterhalb von y=${v}, im rechten Teil erst unterhalb von y=${h}. Darüber nur Shirtfarbe bzw. Hintergrund. Die Motive entsprechend kleiner zeichnen.`;
}

// ---------- Schrift genau an ihrem Platz (pd-schrift.js) ----------
// Kasten im Vorlagenbild (Pixel, x/y = Mitte)
function schriftKasten(pattern, seite, a, aspekt, size = '') {
  const pl = bodyLayout(pattern)[seite];
  const k = schriftPlatz(pattern.pieces.find((p) => p.id === seite), a, aspekt, { leiste: MODEL.id !== 'tshirt', mal: pxProMm(pattern, size) / pl.k });
  const [x, y] = pl.place(k.x, k.y);
  return { x, y, w: k.w * pl.k, h: k.h * pl.k };
}
// Platz für die Schrift freihalten, solange die KI den Rest gestaltet
function schriftFrei(pattern, texte, size) {
  const orte = texte.flatMap((t) => t.seiten.map((s) => { const gerade = Math.max(1.6, t.text.length * 0.62); const bg = bogen(gerade, 1); const k = schriftKasten(pattern, s, t, t.rund ? bg.b / bg.hoehe : gerade, size); return `${s === 'front' ? 'LINKES' : 'RECHTES'} Rechteck x=${Math.round(k.x - k.w / 2 - 8)} bis ${Math.round(k.x + k.w / 2 + 8)}, y=${Math.round(k.y - k.h / 2 - 8)} bis ${Math.round(k.y + k.h / 2 + 8)}`; }));
  return `\n\nSCHRIFT KOMMT SPÄTER – PFLICHT: Das Programm setzt nachher Schriftzüge über dein Bild, und zwar hier: ${orte.join('; ')}. An diesen Stellen kein Gesicht, kein Kopf und kein Hauptmotiv; solche Motive daneben oder darunter zeichnen, notfalls etwas kleiner. Muster und Hintergrund laufen dort aber GANZ NORMAL und gleich dicht weiter, genau wie überall sonst: KEINE leere, glatte oder dunklere Fläche, KEIN Kasten, KEIN Balken, KEIN Feld, KEIN Rahmen, keine Aussparung. Niemand darf sehen, dass dort etwas hinkommt. Zeichne selbst KEINE Schrift dorthin.`;
}
const hell = (c) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
function zugeschnitten(c, rand = 2) {
  const d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data;
  let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4 + 3] > 40) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return null;
  const o = document.createElement('canvas');
  o.width = x1 - x0 + 1 + 2 * rand;
  o.height = y1 - y0 + 1 + 2 * rand;
  o.getContext('2d').drawImage(c, rand - x0, rand - y0);
  return { bild: o, x0, y0, x1, y1 };
}
// Sicherheitsnetz: Gelingt der KI der Schriftzug nicht, setzt ihn das Programm selbst
function schriftSatz(text, grund) {
  const c = canvas();
  const ctx = c.getContext('2d');
  let fs = 260;
  const font = () => `900 ${fs}px "Arial Black", Impact, Arial, sans-serif`;
  ctx.font = font();
  fs = Math.min(fs, (fs * (W - 160)) / ctx.measureText(text).width);
  ctx.font = font();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  const weiss = hell(grund) < 140;
  ctx.lineWidth = fs * 0.12;
  ctx.strokeStyle = weiss ? '#101010' : '#ffffff';
  ctx.strokeText(text, W / 2, H / 2);
  ctx.fillStyle = weiss ? '#ffffff' : '#101010';
  ctx.fillText(text, W / 2, H / 2);
  return zugeschnitten(c).bild;
}
// Die KI malt nur den Schriftzug, gross auf ein einfarbiges Blatt → freigestelltes, zugeschnittenes Bild
async function maleSchrift({ auftrag, wunsch, grund, muster, onStep }) {
  const { text } = auftrag;
  const stil = nurStil(auftrag.stil);
  const f = `rgb(${grund.join(', ')})`;
  const buchstaben = [...text].map((c) => (c === ' ' ? '(Abstand)' : c)).join('·');
  const alle = new Uint8Array(W * H).fill(1);
  for (let v = 0; v < 2; v++) {
    onStep(v ? `Der Schriftzug „${text}“ wird nochmals genauer gemalt … (ca. 1 Min.)` : `Der Schriftzug „${text}“ wird gemalt … (ca. 1 Min.)`);
    const p = `WICHTIG: Dieses Bild zeigt KEIN Shirt. Alles, was oben über Shirts, Vorderseite, Rückseite, Kragen, Ärmel und Silhouette steht, gilt für dieses Bild NICHT. Zeichne kein Shirt und kein Kleidungsstück.
${v ? 'ACHTUNG: Der letzte Versuch war falsch. Es darf NUR der vollständige Schriftzug auf glattem Grund zu sehen sein, mit viel Abstand zum Bildrand.\n' : ''}DIE VORLAGE ist ein leeres Blatt, ganz einfarbig in ${f}.

AUFTRAG: Zeichne auf dieses Blatt nur einen Schriftzug, exakt diese Zeichen, gleiche Gross-/Kleinschreibung, kein Buchstabe mehr oder weniger: „${text}“ = ${buchstaben}
- EINE waagrechte, gerade Zeile von links nach rechts, genau in der Bildmitte. Links und rechts mindestens 120 Pixel Abstand zum Bildrand, alles vollständig sichtbar.
- Sehr gut lesbar, auch klein gedruckt und aus einigen Metern: kräftige, breite, klare Buchstaben mit genug Abstand, starker Helligkeitsunterschied zu ${f}${muster ? ' und eine kräftige Kontur rundherum, denn der Schriftzug liegt auf einem unruhigen Muster' : ''}.
- Farbe und Schriftstil, wie der Kunde sie nennt. Anweisung des Kunden: ${stil}${wunsch ? `\n- Sonst passend zum Shirt (nur für den Stil, NICHT zeichnen): ${wunsch.slice(0, 800)}` : ''}
- Ortsangaben des Kunden (Brust, Schulter, Bauch …) hier NICHT beachten, den Ort setzt das Programm.
- NUR diese Buchstaben: keine Figuren, Symbole, Linien, Spritzer oder weiteren Wörter. Der Grund bleibt überall glatt und einfarbig ${f}: kein Verlauf, kein Schein, kein Schlagschatten, kein Rahmen.${KI_SCHUTZREGEL}`;
    const leer = canvas();
    const lc = leer.getContext('2d');
    lc.fillStyle = f;
    lc.fillRect(0, 0, W, H);
    let d;
    try { d = pixel(await callAI(p, await toBlob(leer))).data; } catch (e) { console.error(e); continue; }
    const g = gemalterGrund(d, alle, grund);
    if (g.anteil < 0.35) continue;
    const s = ohneHaare(innenDeckend(freistellen(d, g.farbe, alle), d, W, H, true), W, H);
    const z = zugeschnitten(alsCanvas(s));
    if (!z) continue;
    const b = z.x1 - z.x0;
    const h = z.y1 - z.y0;
    // Vollständig, und die Form passt zu einer Zeile mit so vielen Zeichen
    if (z.x0 > 6 && z.y0 > 6 && z.x1 < W - 7 && z.y1 < H - 7 && b > 200 && b / h > text.length * 0.22) return z.bild;
  }
  return schriftSatz(text, grund);
}
// Kontur in Gegenfarbe um die Buchstaben, damit die Schrift auch auf Mustern und Motiven lesbar bleibt
function mitKontur(bild, grund) {
  const d = bild.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, bild.width, bild.height).data;
  let n = 0;
  let l = 0;
  for (let i = 0; i < d.length; i += 16) if (d[i + 3] > 200) { n++; l += hell([d[i], d[i + 1], d[i + 2]]); }
  const schrift = n ? l / n : 0;
  const farbe = Math.abs(hell(grund) - schrift) > 90 ? grund : schrift > 128 ? [16, 16, 16] : [255, 255, 255];
  const r = Math.max(5, Math.round(bild.height * 0.06));
  const c = document.createElement('canvas');
  c.width = bild.width + 2 * r + 4;
  c.height = bild.height + 2 * r + 4;
  const ctx = c.getContext('2d');
  for (let k = 0; k < 40; k++) ctx.drawImage(bild, r + 2 + Math.cos((k / 20) * Math.PI) * r * (k % 2 ? 1 : 0.6), r + 2 + Math.sin((k / 20) * Math.PI) * r * (k % 2 ? 1 : 0.6));
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = `rgb(${farbe.join(',')})`;
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.globalCompositeOperation = 'source-over';
  ctx.drawImage(bild, r + 2, r + 2);
  return c;
}
// Schrift umfärben (ohne KI): Die Farbe in der Mitte der Buchstaben wird ersetzt, Kontur und feine Schattierung bleiben.
// farbe/grund = [r, g, b] → { bild, rand (zusätzliche Kontur in Pixeln), innen (bisherige Farbe) }. Ohne farbe: nur nachsehen.
export function schriftFarbe(bild, farbe, grund) {
  const w = bild.width;
  const h = bild.height;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bild, 0, 0);
  const id = ctx.getImageData(0, 0, w, h);
  const d = id.data;
  // Abstand zum Rand der Buchstaben
  const t = new Uint16Array(w * h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const p = y * w + x; if (d[p * 4 + 3] > 200) t[p] = Math.min(t[p - 1], t[p - w], t[p - w - 1], t[p - w + 1]) + 1; }
  let tief = 0;
  for (let y = h - 2; y > 0; y--) for (let x = w - 2; x > 0; x--) { const p = y * w + x; if (t[p]) { t[p] = Math.min(t[p], t[p + 1] + 1, t[p + w] + 1, t[p + w - 1] + 1, t[p + w + 1] + 1); if (t[p] > tief) tief = t[p]; } }
  const mittel = (ok) => { const s = [[], [], []]; for (let p = 0; p < t.length; p++) if (t[p] && ok(t[p])) for (let k = 0; k < 3; k++) s[k].push(d[p * 4 + k]); return s.map((v) => v.sort((a, b) => a - b)[v.length >> 1] ?? 0); };
  const innen = mittel((v) => v >= tief * 0.7);
  if (!farbe) return { bild, rand: 0, innen };
  const rand = mittel((v) => v >= 2 && v <= 3);
  const strecke = innen.map((v, k) => v - rand[k]);
  const l2 = strecke.reduce((s, v) => s + v * v, 0);
  const mitRand = Math.abs(strecke[0]) + Math.abs(strecke[1]) + Math.abs(strecke[2]) > 90;
  const nah = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < 170;
  // Die neue Farbe ist fast wie die Kontur? Dann wechselt auch die Kontur, sonst sieht man die Buchstaben nicht mehr
  const gegen = hell(farbe) > 128 ? [16, 16, 16] : [255, 255, 255];
  const neuRand = mitRand && nah(farbe, rand) ? gegen : rand;
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue;
    let a = 1;
    if (mitRand) { a = 0; for (let k = 0; k < 3; k++) a += (d[i + k] - rand[k]) * strecke[k]; a = Math.max(0, Math.min(1, a / l2)); }
    for (let k = 0; k < 3; k++) d[i + k] = d[i + k] + a * (farbe[k] - innen[k]) + (1 - a) * (neuRand[k] - rand[k]);
  }
  ctx.putImageData(id, 0, 0);
  if (mitRand || !nah(farbe, grund)) return { bild: c, rand: 0, innen };
  const k = mitKontur(c, grund);
  return { bild: k, rand: (k.width - w) / 2, innen };
}
// Neue Shirtfarbe fast gleich wie die Schrift (weisse Schrift, Shirt wird weiss)? Dann bekommt sie eine Kontur
function lesbar(e, grund, pattern) {
  const q = mitQuelle(e);
  if (!q.quelle) return e;
  const b = q.quelle.bild;
  const d = b.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, b.width, b.height).data;
  let n = 0;
  let nah = 0;
  for (let i = 0; i < d.length; i += 16) if (d[i + 3] > 200) { n++; if (abst(d, i, grund) < 120) nah++; }
  if (!n || nah < n * 0.85) return e;
  const bild = mitKontur(b, grund);
  const r = (bild.width - b.width) / 2;
  return zeichneEbene({ ...q, schrift: { ...q.schrift, rand: (q.schrift.rand || 0) + r }, flach: q.flach ? mitKontur(q.flach, grund) : null, quelle: { bild, x: q.quelle.x - r, y: q.quelle.y - r } }, q.m, pattern);
}
// Kleine gerade Zeile zentriert unter die Hauptzeile. Unter einem Bogen rückt sie so weit hinauf, wie sie Platz hat.
function zweizeilig(oben, { bild, mal: s0 }, gerade) {
  const h = gerade ? gerade.height : oben.height;
  let s = Math.min(s0, (oben.width * (gerade ? 0.9 : 1)) / bild.width);
  let y = oben.height + h * 0.12;
  if (gerade) {
    const sperr = gerade.height * 0.14; // wie in biege(): etwas breiter, als der gerade Text war
    const { r } = bogen(gerade.width + sperr * 4, h);
    const innen = r - h / 2;
    for (let t = h * 1.2; t < y; t += h * 0.05) {
      const ab = r + h / 2 - t; // Abstand zur Kreismitte
      if (Math.abs(ab) < innen && 2 * Math.sqrt(innen * innen - ab * ab) * 0.86 > bild.width * s) { y = t; break; }
    }
  }
  const c = document.createElement('canvas');
  c.width = Math.ceil(Math.max(oben.width, bild.width * s));
  c.height = Math.ceil(Math.max(oben.height, y + bild.height * s));
  const x = c.getContext('2d', { willReadFrequently: true });
  x.imageSmoothingQuality = 'high';
  x.drawImage(oben, (c.width - oben.width) / 2, 0);
  x.drawImage(bild, (c.width - bild.width * s) / 2, y, bild.width * s, bild.height * s);
  return c;
}
// Geraden Schriftzug halbrund biegen (wie ein Regenbogen, Mitte oben). Ohne KI: links und rechts exakt gleich.
function biege(gerade) {
  const h = gerade.height;
  // Kurze Namen etwas sperren, damit sie über die Schultern reichen und die Buchstaben unten nicht zusammenstossen
  let q = gerade;
  const gd = gerade.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, gerade.width, h).data;
  const teile = [];
  let von = -1;
  for (let x = 0; x <= gerade.width; x++) {
    let voll = false;
    if (x < gerade.width) for (let y = 0; y < h && !voll; y++) voll = gd[(y * gerade.width + x) * 4 + 3] > 20;
    if (voll && von < 0) von = x;
    if (!voll && von >= 0) { teile.push([von, x]); von = -1; }
  }
  const plus = teile.length > 1 ? Math.round(h * 0.14) : 0;
  if (plus) {
    q = document.createElement('canvas');
    q.width = gerade.width + plus * (teile.length - 1);
    q.height = h;
    const qc = q.getContext('2d', { willReadFrequently: true });
    teile.forEach(([a, b], i) => qc.drawImage(gerade, a, 0, b - a, h, a + i * plus, 0, b - a, h));
  }
  const w = q.width;
  const { winkel, r, b, hoehe } = bogen(w, h);
  const s = q.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
  const c = document.createElement('canvas');
  c.width = Math.ceil(b) + 4;
  c.height = Math.ceil(hoehe) + 4;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  const id = ctx.createImageData(c.width, c.height);
  const d = id.data;
  const mx = c.width / 2;
  const my = 2 + r + h / 2; // Kreismitte
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
    const dx = x + 0.5 - mx;
    const dy = my - y - 0.5;
    const w0 = Math.atan2(dx, dy);
    if (Math.abs(w0) > winkel / 2) continue;
    const X = (w0 / winkel + 0.5) * w - 0.5;
    const Y = r + h / 2 - Math.hypot(dx, dy) - 0.5;
    if (Y < -1 || Y > h) continue;
    const x0 = Math.floor(X);
    const y0 = Math.floor(Y);
    let a = 0, R = 0, G = 0, B = 0;
    for (const [px, py, g] of [[x0, y0, (1 - X + x0) * (1 - Y + y0)], [x0 + 1, y0, (X - x0) * (1 - Y + y0)], [x0, y0 + 1, (1 - X + x0) * (Y - y0)], [x0 + 1, y0 + 1, (X - x0) * (Y - y0)]]) {
      if (px < 0 || py < 0 || px >= w || py >= h) continue;
      const i = (py * w + px) * 4;
      const v = s[i + 3] * g;
      a += v; R += s[i] * v; G += s[i + 1] * v; B += s[i + 2] * v;
    }
    if (a < 1) continue;
    const o = (y * c.width + x) * 4;
    d[o] = R / a; d[o + 1] = G / a; d[o + 2] = B / a; d[o + 3] = a;
  }
  ctx.putImageData(id, 0, 0);
  return zugeschnitten(c).bild;
}
// Schriftbild als Ebene genau in die Zone setzen
function legeSchrift(gerade, seite, auftrag, pattern, size) {
  const { unten = null } = auftrag; // kleine zweite Zeile { bild, mal (Grösse gegenüber der Hauptzeile) }
  const oben = auftrag.rund ? biege(gerade) : gerade;
  const bild = unten ? zweizeilig(oben, unten, auftrag.rund ? gerade : null) : oben;
  if (unten && auftrag.mass) auftrag = { ...auftrag, mass: [auftrag.mass[0], (auftrag.mass[1] * bild.height) / oben.height] };
  const k = schriftKasten(pattern, seite, auftrag, bild.width / bild.height, size);
  const f = k.w / bild.width;
  const worte = [...new Set([...nomen('Schrift'), ...nomen(auftrag.text)])];
  const e = { text: `Schriftzug „${auftrag.text}“`, worte, kopf: worte, seite, schrift: { text: auftrag.text, ...(auftrag.rund ? { rund: true } : {}), ...(auftrag.lr ? { lr: auftrag.lr } : {}), ...(unten ? { text2: unten.text } : {}) }, unten, haupt: oben.height, flach: auftrag.rund || unten ? gerade : null, quelle: { bild, x: 0, y: 0 } };
  return zeichneEbene(e, [f, 0, 0, f, k.x - k.w / 2, k.y - k.h / 2], pattern);
}
// Neue Schriftzüge auf ein Design setzen
async function schriftDazu({ design, texte, size, onStep }) {
  const pattern = buildPattern('M');
  for (const t of texte) {
    const st = design.ai.ebenen ? design.ai : mitGrundEbene(design, pattern);
    // Gleicher Text schon da? Dann soll er an den neuen Platz, nicht doppelt aufs Shirt
    const noch = /(?:^|\s)(?:auch|nochmals?|zusätzlich|ebenfalls|zweites mal)(?=\s|$|[.,])/i.test(t.stil);
    const da = st.ebenen.filter((e) => gleicherText(e.schrift?.text, t.text) && e.quelle);
    const gleicheArt = da.length && (!da[0].schrift.rund || da[0].flach) && !/schrift|farb|(?:in|mit)\s+\S*(?:rot|blau|grün|gelb|gold|weiss|schwarz|orange|silber|pink)/i.test(t.stil);
    const unruhig = st.ebenen.some((e) => e.voll);
    const bild = gleicheArt ? da[0].flach || da[0].quelle.bild : await (async () => {
      const b = await maleSchrift({ auftrag: t, wunsch: ohneAermel(st.wish), grund: st.grund, muster: unruhig, onStep });
      // Auf einem Muster oder über einem Motiv: Kontur
      const a = deckkraft(st.ebenen.filter((e) => !da.includes(e)));
      const drauf = t.seiten.some((s) => { const bg = bogen(b.width, b.height); const k = schriftKasten(pattern, s, t, t.rund ? bg.b / bg.hoehe : b.width / b.height, size); let n = 0; let all = 0; for (let y = Math.round(k.y - k.h / 2); y < k.y + k.h / 2; y += 2) for (let x = Math.round(k.x - k.w / 2); x < k.x + k.w / 2; x += 2) { all++; if (a[y * W + x] > 0.3) n++; } return n > all * 0.08; });
      return unruhig || drauf ? mitKontur(b, st.grund) : b;
    })();
    const gruppe = neueGruppe();
    const neu = t.seiten.map((s) => ({ ...legeSchrift(bild, s, t, pattern, size), gruppe }));
    const ebenen = [...st.ebenen.filter((e) => noch || !da.includes(e)), ...neu];
    design = { ...ausEbenen({ ...st, ebenen, zuletzt: ebenen.length - 1, letzte: t.stil }, pattern), trim: design.trim, idea: design.idea };
  }
  return design;
}
// Schrift, die fest ins Bild gemalt ist, einmal herauslösen: Danach lässt sie sich wie jede andere Schrift ändern.
// null = keine Schrift gefunden
export async function schriftTrennen(design, onStep = () => {}) {
  const pattern = buildPattern('M');
  const rects = bodyRects(pattern);
  const text = ersterText(design.ai.wish);
  const fertig = (d, neu) => { const st = d.ai; const ebenen = [...st.ebenen, ...neu]; return { ...ausEbenen({ ...st, ebenen, zuletzt: ebenen.length - 1 }, pattern), trim: design.trim, idea: design.idea }; };
  const alsSchrift = (e) => { const worte = [...new Set([...nomen('Schrift'), ...nomen(text)])]; return mitQuelle({ ...e, text: text ? `Schriftzug „${text}“` : 'Schrift', worte, kopf: worte, unsicher: false, schrift: { text } }); };
  // Auf einfarbigem Shirt liegt sie oft schon allein auf einer Ebene
  const da = design.ai.ebenen ? gemeint('Schrift', design.ai.ebenen, { zuletzt: -1 }) : null;
  if (da?.ganz && da.nr?.length === 1) {
    const i = da.nr[0];
    return fertig({ ...design, ai: { ...design.ai, ebenen: design.ai.ebenen.filter((_, k) => k !== i) } }, [alsSchrift(design.ai.ebenen[i])]);
  }
  onStep('Die Schrift wird einmalig aus dem Bild gelöst … (ca. 1 Min.)');
  const op = { was: text ? `den Schriftzug „${text}“ (nur die Buchstaben)` : 'die Schrift (alle Buchstaben und Wörter)', seiten: [], nurSchrift: true };
  const maske = await findeMotiv(design.ai.body, pattern, op);
  const t = maske && (await trenneMotiv(design.ai.body, pattern, op, maske));
  if (!t) return null;
  const { ebenen: _, grund: __, ...rest } = design.ai;
  let ohne = buildDesign({ ...rest, body: alsCanvas(t.plate.data), zuletzt: -1 }, pattern, design.ai.wish);
  ohne = await inEbenen(ohne);
  if (!ohne.ai.ebenen) ohne = { ...ohne, ai: mitGrundEbene(ohne, pattern) };
  const neu = seitenEbenen({ text: 'Schrift', worte: [], bild: alsCanvas(t.sprite.data), hinten: false }, rects).map(alsSchrift).filter((e) => e.quelle);
  return neu.length ? fertig(ohne, neu) : null;
}
// Vorhandene Schrift an einen anderen Platz setzen (ohne KI). null = keine passende Schrift gefunden
async function schriftVersetzen(design, schritt, pattern, size, onStep = () => {}) {
  const st = design.ai;
  if (!st.ebenen) return null;
  const eigene = st.ebenen.map((e, i) => i).filter((i) => st.ebenen[i].schrift);
  const z = schriftZiel(schritt, eigene.map((i) => st.ebenen[i].schrift.text));
  if (!z) return null;
  let nr = z.text ? eigene.filter((i) => gleicherText(st.ebenen[i].schrift.text, z.text)) : eigene.length === 1 ? eigene : eigene.filter((i) => i === st.zuletzt);
  if (!z.text && !eigene.length) { const g = gemeint('Schrift', st.ebenen, { zuletzt: -1 }); nr = g?.nr?.length === 1 && g.ganz ? g.nr : []; }
  if (!nr.length) return null;
  const alt = mitQuelle(st.ebenen[nr[0]]);
  if (!alt.quelle) return null;
  const text = alt.schrift?.text || '';
  // Aus einem Bogen wird wieder eine gerade Zeile (und umgekehrt): immer vom geraden Original aus
  const gerade = alt.flach || !alt.schrift?.rund ? alt.flach || alt.quelle.bild : (text ? await maleSchrift({ auftrag: { text, stil: schritt }, wunsch: ohneAermel(st.wish), grund: st.grund, muster: st.ebenen.some((e) => e.voll), onStep }) : null);
  if (!gerade) return null;
  const seiten = z.seiten.length ? z.seiten : [alt.seite];
  const neu = seiten.map((s) => {
    const a = { ...z, text, unten: alt.unten || null, zone: z.zone || (s === 'back' ? 'schulter' : 'brust') };
    const l = legeSchrift(gerade, s, a, pattern, size);
    return { ...alt, seite: s, schrift: l.schrift, orig: null, flach: l.flach, unten: l.unten, haupt: l.haupt, quelle: l.quelle, m: l.m, bild: l.bild };
  });
  const ebenen = [...st.ebenen.filter((_, i) => !nr.includes(i)), ...neu];
  return { ...ausEbenen({ ...st, ebenen, zuletzt: ebenen.length - 1, letzte: schritt }, pattern), trim: design.trim, idea: design.idea };
}

// ---------- Neues Design ----------
export async function aiNewDesign({ prompt, logoImg, size = '', onStep = () => {} }) {
  const { ringe, rest: ohneRing } = halsTeile(prompt);
  const { texte: schriften, rest } = schriftTeile(ohneRing, { foto: !!logoImg });
  if (!ringe.length && !schriften.length) return inEbenen(await neuesDesign({ prompt, logoImg, size, onStep }));
  const pattern = buildPattern('M');
  const platz = (ringe.length ? halsFrei(pattern) : '') + (schriften.length ? schriftFrei(pattern, schriften, size) : '');
  let design;
  if (logoImg || nomen(rest).length) design = await inEbenen(await neuesDesign({ prompt: rest || 'Motiv aus dem Foto', logoImg, size, platz, onStep }));
  else {
    // Ausser Ring und Schrift nur eine Farbe verlangt: das Shirt darunter macht das Programm
    const rgb = shirtFarbe(rest)?.rgb || [255, 255, 255];
    const sleeves = leereAermel(null, pattern, false, rgb, { l: false, r: false });
    design = ausEbenen({ grund: rgb, ebenen: [], sleeves, wish: rest || 'weisses Shirt', rf: false, logo: null, zuletzt: -1 }, pattern);
  }
  const texte = [];
  for (const text of ringe) {
    // Misslingt nur der Ring, geht das übrige Design nicht verloren
    try { design = await ringDazu({ design, text, size, onStep }); } catch (e) { if (!design.ai.ebenen?.length) throw e; console.error(e); texte.push('Das Motiv um den Hals ist noch nicht gelungen. Bitte als Änderung nochmals schreiben.'); continue; }
    if (design.hinweis) texte.push(design.hinweis);
  }
  if (design.ai.ebenen?.some((e) => e.ring)) design = rueckeUnterRing(design, pattern);
  if (schriften.length) design = await schriftDazu({ design, texte: schriften, size, onStep });
  return { ...buildDesign({ ...design.ai, wish: prompt, letzte: prompt }, pattern, prompt), hinweis: texte.join(' ') };
}

// ---------- Motive mit dem Finger verschieben (pd-schieben.js) ----------
export const fingerDesign = (design, onStep) => inEbenen(design, { ki: true, onStep });
export const fingerBild = { W, H, mal, mitQuelle };
export function fingerFlaeche(seite, rf = false) {
  const pattern = buildPattern('M');
  const i = NAMEN.indexOf(seite);
  if (i < 0) { const pl = sleeveLayout(pattern, rf)[seite]; return { aermel: true, R: { x: pl.ox, y: pl.oy, w: pl.w, h: pl.h }, umriss: pattern.pieces.find((p) => p.id === seite).cut.map(([x, y]) => pl.place(x, y)), lm: null, pxProMm: pl.k, leiste: null }; }
  const pl = bodyLayout(pattern)[seite];
  const piece = pattern.pieces.find((p) => p.id === seite);
  // Knopfleiste (32 × 148 mm) bzw. Reissverschluss (14 × 140 mm) vorne: liegt über dem Druck
  let leiste = null;
  if (seite === 'front' && MODEL.id !== 'tshirt') {
    const halb = MODEL.id === 'zip' ? 7 : 16;
    const oben = pattern.params.frontNeckDepth;
    const [x0, y0] = pl.place(-halb, oben);
    const [x1, y1] = pl.place(halb, oben + (MODEL.id === 'zip' ? 140 : 148));
    leiste = { x0, y0, x1, y1, zip: MODEL.id === 'zip' };
  }
  return { R: bodyRects(pattern)[i], umriss: piece.cut.map(([x, y]) => pl.place(x, y)), lm: piece.lm, pxProMm: pl.k, leiste };
}
// ---------- Aufschrift-Felder (pd-anschrift.js) ----------
// Aufschriften auf den Ärmeln als bewegliche Ebenen für das Verschiebe-Fenster
export function aermelEbenen(design) {
  const pattern = buildPattern('M');
  const L = sleeveLayout(pattern, !!design.ai.rf);
  return (design.ai.aermelText || []).map((t) => ({ ...aermelSchrift(t, L[t.seite], pattern), aermel: t, pl: L[t.seite], schrift: { text: t.text } }));
}
// Neues Schriftbild genau dorthin, wo das alte liegt: gleiche Mitte, gleiche Buchstabenhöhe, gleich gedreht
function gleicheLage(alt, bild, neu = {}) {
  const { quelle: q, m } = alt;
  const { haupt } = neu;
  const mi = [q.x + q.bild.width / 2, q.y + q.bild.height / 2];
  const X = m[0] * mi[0] + m[2] * mi[1] + m[4];
  const Y = m[1] * mi[0] + m[3] * mi[1] + m[5];
  const f = (alt.haupt || q.bild.height) / (haupt || bild.height); // Höhe der Hauptzeile zählt
  const n = m.slice(0, 4).map((v) => v * f);
  return [...n, X - n[0] * (bild.width / 2) - n[2] * (bild.height / 2), Y - n[1] * (bild.width / 2) - n[3] * (bild.height / 2)];
}
// So weit um die eigene Mitte verkleinern, bis alles auf dem Teil liegt
function einpassen(e, m) {
  const { bild, x, y } = e.quelle;
  const c = [x + bild.width / 2, y + bild.height / 2];
  const klein = (f) => { const n = m.slice(0, 4).map((v) => v * f); return [...n, m[0] * c[0] + m[2] * c[1] + m[4] - n[0] * c[0] - n[2] * c[1], m[1] * c[0] + m[3] * c[1] + m[5] - n[1] * c[0] - n[3] * c[1]]; };
  const ragt = randPruefer(e);
  let f = 1;
  while (f > 0.3 && ragt(klein(f)) > 0.004) f -= 0.03;
  return klein(f);
}
// Schrift, die zu einem Feld gehört: die selbst gesetzte, sonst die erste auf dieser Seite (aus dem Wunsch)
const feldEbene = (ebenen, seite) => { const s = (ebenen || []).filter((e) => e.schrift && e.seite === seite); return s.find((e) => e.feld) || s[0] || null; };
export function anschriftVon(design) {
  const a = design.ai.anschrift;
  const felder = {};
  for (const s of NAMEN) { const e = feldEbene(design.ai.ebenen, s); if (e) felder[s] = { text: e.schrift.text, text2: e.schrift.text2 || '', form: e.schrift.rund ? 'rund' : 'gerade' }; }
  for (const t of design.ai.aermelText || []) felder[t.seite] = { text: t.text, form: t.form };
  return { art: a?.art, farbe: a?.farbe, effekt: a?.effekt, deck: a?.deck, felder };
}
// Lage im Ärmelbild → Millimeter auf dem Ärmel
function aermelMm(m, pl) { const [x0, y0] = pl.place(0, 0); return [...m.slice(0, 4).map((v) => v / pl.k), (m[4] - x0) / pl.k, (m[5] - y0) / pl.k]; }
// Alle vier Felder aufs Shirt setzen, sofort und ohne KI. Leeres Feld = dort keine Aufschrift
export async function setzeAnschrift(design, daten, size = '') {
  const pattern = buildPattern('M');
  const st = design.ai.ebenen ? design.ai : mitGrundEbene(design, pattern);
  const grund = st.grund;
  const unruhig = st.ebenen.some((e) => e.voll);
  const farbe = daten.farbe || (hell(grund) < 140 ? '#ffffff' : '#101010');
  const { effekt = '', deck = 1 } = daten;
  const male = (text, rand) => setzeText(text, { art: daten.art, fett: true, kursiv: false, rand, farbe, effekt, deck }, grund);
  let ebenen = st.ebenen;
  for (const seite of NAMEN) {
    const { text2 = '', form } = daten.felder[seite];
    const text = daten.felder[seite].text || text2;
    const zwei = text2 && text !== text2 ? text2 : '';
    const alt = feldEbene(ebenen, seite);
    ebenen = ebenen.filter((e) => e !== alt);
    if (!text) continue;
    const rund = form === 'rund';
    const vorne = seite === 'front';
    const auftrag = { text, stil: '', zone: vorne ? 'brust' : 'schulter', lr: '', rund, mass: vorne ? (rund ? [280, 190] : [280, 75]) : zwei ? (rund ? [380, 250] : [360, 110]) : null };
    const setze = async (rand) => {
      const b = await male(text, rand);
      const u = zwei ? await male(zwei, rand) : null;
      return legeSchrift(b.bild, seite, { ...auftrag, unten: u && { bild: u.bild, mal: (0.42 * b.fs) / u.fs, text: zwei } }, pattern, size);
    };
    let e = await setze(unruhig);
    if (!unruhig) {
      // Über einem Motiv: Kontur, damit man sie lesen kann
      const a = deckkraft(ebenen.filter((x) => !x.schrift));
      const k = kasten(e.bild);
      let n = 0;
      let alle = 0;
      for (let y = k.y; y < k.y + k.h; y += 2) for (let x = k.x; x < k.x + k.w; x += 2) { alle++; if (a[y * W + x] > 0.3) n++; }
      if (n > alle * 0.08) e = await setze(true);
    }
    // Von Hand verschoben, gedreht oder im Wunsch an einen bestimmten Ort bestellt: Die Schrift bleibt dort
    const bleibt = !!alt?.quelle && !!alt.schrift.rund === rund && (alt.vonHand || !!alt.schrift.lr || !alt.feld);
    if (bleibt) e = zeichneEbene(e, einpassen(e, gleicheLage(alt, e.quelle.bild, e)), pattern);
    ebenen = [...ebenen, { ...e, feld: true, schrift: { ...e.schrift, ...(bleibt && alt.schrift.lr ? { lr: alt.schrift.lr } : {}) }, vonHand: bleibt && !!alt.vonHand, durchsichtig: deck < 1 }];
  }
  const aermelText = [];
  for (const seite of ['sleeve_l', 'sleeve_r']) {
    const { text, form } = daten.felder[seite];
    if (!text) continue;
    const { bild } = await male(text, unruhig);
    const t = { seite, text, form, bild };
    const alt = aermelEbenen(design).find((x) => x.seite === seite && x.aermel.mm);
    if (alt) { const e = { ...alt, quelle: { bild, x: 0, y: 0 } }; t.mm = aermelMm(einpassen(e, gleicheLage(alt, bild)), alt.pl); }
    aermelText.push(t);
  }
  return { ...ausEbenen({ ...st, ebenen, zuletzt: -1, anschrift: { art: daten.art, farbe: daten.farbe, effekt, deck }, aermelText }, pattern), trim: design.trim, idea: design.idea };
}
// Hat der Kunde in der 3D-Ansicht auf eine Schrift getippt? u/v = Stelle auf dem Schnittteil (0…1) → Nummer der Ebene oder -1
export function schriftBei(design, seite, u, v) {
  const ebenen = design.ai?.ebenen || [];
  const pattern = buildPattern('M');
  if (/^sleeve_/.test(seite)) {
    const arm = aermelEbenen(design);
    const i = arm.findIndex((e) => e.seite === seite);
    if (i < 0) return -1;
    const { m, pl, quelle: { bild } } = arm[i];
    const sb = pattern.pieces.find((p) => p.id === seite).bounds;
    const [px, py] = pl.place(sb.minX + u * sb.w, sb.minY + v * sb.h);
    const det = m[0] * m[3] - m[1] * m[2];
    const qx = (m[3] * (px - m[4]) - m[2] * (py - m[5])) / det;
    const qy = (m[0] * (py - m[5]) - m[1] * (px - m[4])) / det;
    const l = 16 / Math.hypot(m[0], m[1]);
    return qx > -l && qy > -l && qx < bild.width + l && qy < bild.height + l ? ebenen.length + i : -1;
  }
  if (!NAMEN.includes(seite)) return -1;
  const b = pattern.pieces.find((p) => p.id === seite).bounds;
  const [x, y] = bodyLayout(pattern)[seite].place(b.minX + u * b.w, b.minY + v * b.h);
  for (let i = ebenen.length - 1; i >= 0; i--) {
    const e = ebenen[i];
    const k = e.schrift && e.seite === seite ? kasten(e.bild) : null;
    if (k && x > k.x - 16 && x < k.x + k.w + 16 && y > k.y - 16 && y < k.y + k.h + 16) return i;
  }
  return -1;
}
// Nach dem Loslassen: Ragt das Motiv über den Zuschnitt hinaus, rückt es so weit zurück, wie nötig. alt/neu = Lage vorher/nachher
export function fingerGrenze(e, alt, neu) {
  const aussen = randPruefer(e);
  const erlaubt = e.hinten ? 1 : Math.max(0.004, aussen(alt));
  if (aussen(neu) <= erlaubt) return neu;
  // Gedreht: nie zwischen zwei Winkeln mischen (das verzerrt), sondern etwas kleiner machen
  if (Math.abs(Math.atan2(alt[1], alt[0]) - Math.atan2(neu[1], neu[0])) > 1e-4) return einpassen(e, neu);
  const misch = (q) => alt.map((v, i) => v + (neu[i] - v) * q);
  let q = 1;
  while (q > 0 && aussen(misch(q)) > erlaubt) q -= 0.02;
  let m = misch(Math.max(0, q));
  // der Kante entlang weitergleiten, so nah wie möglich ans Ziel
  const nurLage = [0, 1, 2, 3].every((i) => Math.abs(alt[i] - neu[i]) < 1e-6);
  if (nurLage) for (const k of [4, 5]) for (let n = 0; n < 50; n++) { const v = [...m]; v[k] += (neu[k] - m[k]) * 0.1; if (Math.abs(v[k] - m[k]) < 0.3 || aussen(v) > erlaubt) break; m = v; }
  return m;
}
// → Funktion: Anteil der Buchstaben/Motivpunkte, die bei Lage m ausserhalb des Zuschnitts liegen
function randPruefer(e) {
  const pattern = buildPattern('M');
  const pl = e.pl || bodyLayout(pattern)[e.seite];
  const form = pieceMask(pattern, [pl]);
  const { bild, x: qx, y: qy } = e.quelle;
  const d = bild.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, bild.width, bild.height).data;
  const k = e.schrift ? 18 : 4; // Schrift bleibt auch von der Naht weg, damit kein Buchstabe eingenäht wird
  const pts = [];
  const s = Math.max(2, Math.round(Math.min(bild.width, bild.height) / 40));
  for (let y = 0; y < bild.height; y += s) for (let x = 0; x < bild.width; x += s) if (d[(y * bild.width + x) * 4 + 3] > (e.schrift ? 30 : 100)) pts.push([x + qx, y + qy]);
  return (m) => { let n = 0; for (const [x, y] of pts) { const X = Math.round(m[0] * x + m[2] * y + m[4]); const Y = Math.round(m[1] * x + m[3] * y + m[5]); if (X < k || Y < k || X >= W - k || Y >= H - k || form[(Y * W + X - k) * 4] < 128 || form[(Y * W + X + k) * 4] < 128 || form[((Y - k) * W + X) * 4] < 128 || form[((Y + k) * W + X) * 4] < 128) n++; } return n / (pts.length || 1); };
}
// Fertig: aus den bewegten Motiven das Design bauen
export function fingerFertig(design, ebenen) {
  const pattern = buildPattern('M');
  const st = design.ai;
  const bewegt = (e) => e.neu && e.neu.some((v, i) => Math.abs(v - e.m[i]) > 1e-6);
  const aermelText = ebenen.filter((e) => e.aermel).map((e) => (bewegt(e) ? { ...e.aermel, mm: aermelMm(e.neu, e.pl) } : e.aermel));
  const neu = ebenen.filter((e) => !e.aermel).map((e) => { const { neu: m, ...r } = e; return bewegt(e) ? { ...zeichneEbene(r, m, pattern), ...(r.schrift ? { vonHand: true } : {}) } : r; });
  return { ...ausEbenen({ ...st, ebenen: neu, aermelText, zuletzt: -1 }, pattern), trim: design.trim, idea: design.idea };
}

// Änderung an einem bestehenden KI-Design: nur das Gewünschte ändern
export async function aiChangeDesign({ design, change, size = '', onStep = () => {} }) {
  const pattern = buildPattern('M');
  const texte = [];
  let neu = design;
  // Zuerst jedes Motiv einzeln bereitlegen. Nur wenn das ganze Design neu werden soll oder nur Ärmel/Kragen gemeint sind, nicht.
  const { collarOnly, sleevesOnly } = changeTargets(change);
  const neuText = (s) => schriftTeile(s, { neu: /schreib|steht|stehen|hinzu|dazu|füge|ergänz|zusätzlich|noch\s/i.test(s) && !/grösser|größer|kleiner|höher|tiefer|verschieb|schieb|rück/i.test(s) });
  const nurSchrift = schritte(change).every((s) => { const t = neuText(s); return t.texte.length && !t.rest; });
  if (!collarOnly && !sleevesOnly && !nurSchrift) neu = await inEbenen(neu, { ki: !betrifftAlles(change) || /hintergrund|grundfarbe/i.test(change) || !!farbAenderung(change), onStep });
  // Jede Anweisung einzeln: Neues als Ebene, Masse durch das Programm, nur der Rest geht an die Bild-KI
  const teile = [];
  for (let s of schritte(change)) {
    if (halsRing(s)) { teile.push({ plus: true, ring: true, text: s }); continue; }
    if (schriftZiel(s, (design.ai.ebenen || []).map((e) => e.schrift?.text || ''))) { teile.push({ plus: true, versetzen: true, text: s }); continue; }
    const t = neuText(s);
// Nur "vorne"/"hinten" gesagt und dort ist schon etwas: dann nach oben, von Hand lässt es sich danach verschieben
    for (const x of t.texte) if (x.zone === 'mitte' && !/mitt|zentrier/i.test(x.stil) && !(design.ai.ebenen && !design.ai.ebenen.some((e) => e.voll || x.seiten.includes(e.seite) || !e.seite))) x.zone = 'oben';
    if (t.texte.length) { teile.push({ plus: true, schrift: t.texte, text: s }); if (!t.rest) continue; s = t.rest; }
    const plus = !!hinzu(s, motivWorte(design.ai));
    const letzter = teile[teile.length - 1];
    if (!plus && letzter && !letzter.plus) letzter.text += `. ${s}`;
    else teile.push({ plus, text: s });
  }
  for (const teil of teile) {
    if (teil.ring) {
      neu = await ringDazu({ design: neu, text: teil.text, size, onStep });
      if (neu.hinweis) texte.push(neu.hinweis);
      continue;
    }
    if (teil.schrift) { neu = await schriftDazu({ design: neu, texte: teil.schrift, size, onStep }); continue; }
    if (teil.versetzen) { const r = await schriftVersetzen(neu, teil.text, pattern, size, onStep); if (r) { neu = r; continue; } teil.plus = false; }
    const { ops, rest } = teil.plus ? { ops: [], rest: teil.text } : massAuftraege(teil.text);
    if (rest || !ops.length) {
      neu = await einSchritt({ design: neu, change: rest || teil.text, size, onStep });
      if (neu.hinweis) texte.push(neu.hinweis);
    }
    for (const op of ops) {
      onStep(`„${istAlles(op.was) ? 'Motiv' : op.was}“ wird genau eingemessen … (ca. 30 Sek.)`);
      if (nurBezug(op.was) && !neu.ai.ebenen && neu.ai.letzte && neu.ai.letzte !== neu.ai.wish) op.was = nomen(neu.ai.letzte).length ? neu.ai.letzte.split(/[^\wäöüÄÖÜß-]+/).filter((w) => nomen(w).length)[0] : op.was;
      if (op.faktor && op.faktor !== 1 && !op.dx && !op.dy && inLuecken(neu.ai, op.was)) {
        // Nur Stücke davon sind zu sehen, die kann das Programm nicht strecken: Die KI malt den Hintergrund in anderer Grösse neu
        const gr = op.faktor > 1;
        const mal = gr ? Math.max(1.4, op.faktor) : Math.min(0.75, op.faktor);
        neu = await kiAenderung({ design: neu, change: `„${op.was}“ im Hintergrund etwa ${Math.round(mal * 100)} % so gross wie jetzt zeichnen: deutlich ${gr ? 'grösserer Kopf, kräftigerer Körper, grössere Einzelheiten, darf über die Kanten hinauslaufen' : 'kleiner und feiner, darum herum wieder die glatte Shirtfarbe'}. Er bleibt HINTER den vorhandenen Motiven und ist nur in den Lücken dazwischen zu sehen. Die Motive davor bleiben unverändert`, size, schuetzen: true, onStep });
        neu.ai.letzte = op.was;
        if (neu.hinweis) texte.push(neu.hinweis);
        continue;
      }
      const r = await bewegung(neu, pattern, size, op);
      if (!r?.design) {
        // Motiv nicht sicher erkannt: Bild-KI mit genauen Massen
        const px = pxProMm(pattern, size);
        const was = op.was || 'das Motiv';
        if (op.ziel || op.mitte) {
          // Zusammenhängendes Bild: als Ganzes an der neuen Stelle malen, ohne sichtbare Schnittkanten
          neu = await kiAenderung({ design: neu, change: `${teil.text}. VERSCHIEBEN: Zeichne „${was}“ vollständig an der neuen Stelle, gleich gross, genauso gezeichnet wie bisher und gut sichtbar VOR den anderen Motiven. Es gibt „${was}“ danach nur noch EINMAL: An der alten Stelle geht die Umgebung natürlich weiter. Was daran hängt (Hals, Körper, Mähne), führt in einem Schwung zur neuen Stelle. KEIN viereckiger Ausschnitt, keine geraden Schnittkanten. Die übrigen Motive bleiben, wo sie nicht verdeckt werden, unverändert`, size, bezug: neu.ai.letzte, schuetzen: true, alteStelle: r?.maske, onStep });
          if (neu.hinweis) texte.push(neu.hinweis);
          continue;
        }
        const wo = [op.dy ? `${Math.round(Math.abs(op.dy) * px)} Pixel nach ${op.dy > 0 ? 'unten' : 'oben'}` : '', op.dx ? `${Math.round(Math.abs(op.dx) * px)} Pixel nach ${op.dx > 0 ? 'rechts' : 'links'}` : ''].filter(Boolean).join(' und ');
        neu = await kiAenderung({ design: neu, change: wo ? `${teil.text} (verschiebe „${op.was || 'das Motiv'}“ im Bild um genau ${wo}; an der alten Stelle bleibt nur der Hintergrund)` : teil.text, size, bezug: neu.ai.letzte, schuetzen: true, alteStelle: r?.maske, onStep });
        if (neu.hinweis) texte.push(neu.hinweis);
        continue;
      }
      if (r.text) texte.push(r.text);
      neu = r.design;
    }
  }
  const wish = `${design.ai.wish}\nÄnderung: ${change}`;
  const { anschrift, aermelText } = design.ai; // Aufschriften auf den Ärmeln bleiben bei jeder Änderung
  return { ...buildDesign({ ...neu.ai, wish, anschrift, aermelText }, pattern, wish), trim: neu.trim, idea: neu.idea, hinweis: [...new Set(texte)].join(' ') };
}

async function kiAenderung({ design, change, size = '', umgefaerbt = false, bezug = '', schuetzen = false, alteStelle = null, onStep = () => {} }) {
  const pattern = buildPattern('M');
  const prev = design.ai;
  const wish = `${prev.wish}\nÄnderung: ${change}`;
  const { collarOnly, sleevesOnly } = changeTargets(change);
  if (collarOnly) {
    // Kragen & Knopfleiste werden nicht von der KI gemalt – Farbe direkt übernehmen.
    const trim = parseIdea(wish).trim;
    return { ...design, idea: { ...design.idea, trim }, trim, ai: { ...prev, wish } };
  }
  // Schriftzüge gehen nie durch die KI: abnehmen, den Rest ändern, unverändert wieder auflegen. So bleiben sie scharf und beweglich.
  const schriften = (prev.ebenen || []).filter((e) => e.schrift);
  if (schriften.length && !istSchrift(change) && !schriften.some((e) => gemeinsam(nomen(change), nomen(e.schrift.text)).length)) {
    const ohne = ausEbenen({ ...prev, ebenen: prev.ebenen.filter((e) => !e.schrift), zuletzt: -1 }, pattern);
    const r = await kiAenderung({ design: { ...ohne, trim: design.trim, idea: design.idea }, change, size, umgefaerbt, bezug, schuetzen, alteStelle, onStep });
    const d = await inEbenen(r);
    const st = d.ai.ebenen ? d.ai : mitGrundEbene(d, pattern);
    return { ...ausEbenen({ ...st, ebenen: [...st.ebenen, ...schriften.map((e) => lesbar(e, st.grund, pattern))], zuletzt: -1 }, pattern), trim: r.trim, idea: r.idea, hinweis: r.hinweis };
  }
  const bodyPls = Object.values(bodyLayout(pattern)).filter((p) => p.id);
  const rf = !!prev.rf; // Lage wie im bisherigen Ärmelbild
  // "T-Shirt rot": Bei einem einfarbigen Shirt färbt das Programm um – exakt, sofort, ohne dass sich sonst etwas ändert
  const f = umgefaerbt ? null : farbAenderung(change);
  const vollbild = !!prev.ebenen?.some((e) => e.voll);
  const bisher = vollbild ? null : prev.grund || grundVon(pattern, prev.body, prev.wish);
  // Mit Ebenen: nur die Farbe darunter tauschen, jedes Motiv bleibt Pixel für Pixel
  if (f && prev.ebenen && prev.grund) {
    onStep('Die Shirtfarbe wird geändert …');
    const L = sleeveLayout(pattern, rf);
    const ebenen = prev.ebenen.filter((e) => !e.voll); // einfarbig verlangt: Muster und Szene fallen weg, die Motive bleiben
    const leer = legeZusammen(f.rgb, [], pattern);
    const sleeves = vollbild ? await macheAermel({ body: leer, pattern, wish, rf, grund: f.rgb, onStep }) : faerbe(prev.sleeves, [L.sleeve_l, L.sleeve_r].map(rechteck), prev.grund, f.rgb);
    const neu = ausEbenen({ ...prev, ebenen, grund: f.rgb, sleeves, wish, zuletzt: -1 }, pattern);
    return f.rest ? kiAenderung({ design: neu, change: f.rest, size, umgefaerbt: true, onStep }) : neu;
  }
  if (f && bisher) {
    onStep('Die Shirtfarbe wird geändert …');
    const L = sleeveLayout(pattern, rf);
    const neu = buildDesign({ ...prev, body: faerbe(prev.body, bodyRects(pattern), bisher, f.rgb), sleeves: faerbe(prev.sleeves, [L.sleeve_l, L.sleeve_r].map(rechteck), bisher, f.rgb), wish }, pattern, wish);
    return f.rest ? kiAenderung({ design: neu, change: f.rest, size, umgefaerbt: true, onStep }) : neu;
  }
  const nur = aenderung(change);
  let body = prev.body;
  let anteil = 1;
  let hinweis = '';
  if (!sleevesOnly) {
    onStep('Die KI ändert Vorder- und Rückenteil … (ca. 1 Min.)');
    const p = bodyAuftrag(prev.wish, '', change, technikText(pattern, size, change), bezug);
    const alt = await toBlob(mitGrauemRand(prev.body, pattern));
    // Bei einer Änderung nie auf die leere Vorlage zurück – sonst wäre plötzlich das ganze Design anders.
    body = await callChecked(p, alt, pattern, bodyPls, { prompt: p, blob: () => alt }, wish, !!prev.logo, greyShare(prev.body, pattern, bodyPls, willWeiss(wish)));
    // Nichts passiert? Dann mit Nachdruck noch einmal.
    if (geaendert(prev.body, body, pattern, bodyPls) < 0.002) {
      onStep('Die KI versucht es nochmals genauer … (ca. 1 Min.)');
      const p2 = `ACHTUNG: Beim letzten Versuch wurde GAR NICHTS geändert. Das Ergebnis MUSS sich deutlich sichtbar unterscheiden, und zwar genau so: ${change}\n\n${p}`;
      body = await callChecked(p2, alt, pattern, bodyPls, null, wish, !!prev.logo);
    }
    // Die KI hat das ganze Bild neu gemalt: nur die geänderte Stelle übernehmen, alles andere bleibt Pixel für Pixel
    const fein = /kontur|umriss|rand|linie|dicker|dünner|schärfer|feiner/i.test(change);
    if (!f && (schuetzen || !betrifftAlles(change))) {
      let r = bewahre(prev.body, body, pattern, bodyPls, fein, alteStelle);
      if (r.anteil > 0.45) {
        onStep('Die KI versucht es nochmals genauer … (ca. 1 Min.)');
        const p3 = `ACHTUNG: Beim letzten Versuch wurde viel zu viel neu gemalt. Kopiere das Bild unverändert und ändere AUSSCHLIESSLICH: ${change}\n\n${p}`;
        const r2 = bewahre(prev.body, await callChecked(p3, alt, pattern, bodyPls, null, wish, !!prev.logo), pattern, bodyPls, fein, alteStelle);
        if (r2.anteil > 0.002 && r2.anteil < r.anteil) r = r2;
      }
      body = r.body;
      anteil = r.anteil;
      if (anteil > 0.6) hinweis = 'Es hat sich mehr verändert als verlangt? Mit „Rückgängig“ kommt das vorherige Design zurück.';
    }
    body = await mitBund(body, pattern, change, async () => { const jetzt = await toBlob(imgCanvas(body)); return bewahre(body, await callChecked(bodyAuftrag(wish, '', bandAuftrag(change), technikText(pattern, size, change)), jetzt, pattern, bodyPls, null, wish, !!prev.logo), pattern, bodyPls, false).body; });
    if (f) body = await farbeSichern(body, pattern, f, () => callChecked(`ACHTUNG: Das ganze Shirt muss EINFARBIG ${f.name} sein, überall dieselbe Farbe rgb(${f.rgb.join(', ')}), ohne Muster, Verlauf oder zweite Farbe.\n\n${p}`, alt, pattern, bodyPls, null, `${wish} weiss`, !!prev.logo));
    // War das Shirt einfarbig und niemand will das ändern: Grund exakt gleich lassen
    else if (bisher && !/hintergrund|muster|streif|verlauf|farbe|shirt|polo/i.test(change)) { const jetzt = einfarbig(pattern, body); if (jetzt) body = faerbe(body, bodyRects(pattern), jetzt, bisher); }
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
  const jetzt = sleevesOnly ? bisher : grundVon(pattern, body, wish);
  const ohneAermelwort = !/ärmel|aermel/i.test(change);
  const gleicherGrund = jetzt && bisher && abst(jetzt, 0, bisher) < 30;
  const fertig = (sleeves) => ({ ...buildDesign({ body, sleeves, wish, rf, logo: prev.logo || null, letzte: change, ...(sleevesOnly && prev.ebenen ? { ebenen: prev.ebenen, grund: prev.grund, zuletzt: prev.zuletzt } : {}) }, pattern, wish), hinweis });
  if (nur.aermelFest || (ohneAermelwort && !betrifftAlles(change) && (gleicherGrund || anteil < 0.45)) || (ohneAermelwort && gleicherGrund && !/überall|alles|ganze/i.test(change))) return fertig(prev.sleeves);
  // Grund geändert? Dann Ärmel neu, sonst auf den bisherigen Ärmeln weiterarbeiten
  const gleich = jetzt && bisher ? abst(jetzt, 0, bisher) < 30 : !jetzt && !bisher && sleevesOnly;
  return fertig(await macheAermel({ body, pattern, wish, rf, change, vorher: gleich ? prev.sleeves : null, grund: sleevesOnly ? bisher : jetzt, onStep }));
}

function imgCanvas(img) {
  const c = canvas();
  c.getContext('2d').drawImage(img, 0, 0, W, H);
  return c;
}

// Für Tests: KI-Bild so aufbereiten wie im Designer
export const normalizeForTest = (img, pls, pattern) => normalize(img, pls, pattern);
// Gespeicherten Stand wieder öffnen (pd-versionen.js)
export const baueAus = (ai) => buildDesign(ai, buildPattern('M'), ai.wish);
