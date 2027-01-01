// Erzeugt die Produktionsdateien:
//   je Grösse ein PDF (jedes Schnittteil auf eigener Seite, Massstab 1:1,
//   Schnittlinie als Vektor) und je Schnittteil ein PNG mit 300 dpi.
// Alles zusammen als ZIP inkl. Auftrag (auftrag.json) und LIESMICH.txt.

import { jsPDF } from 'jspdf';
import { zipSync, strToU8 } from 'fflate';
import { buildPattern, BLEED } from './pd-pattern.js?v=42';
import { druckbogenPdf, schaerfen } from './pd-druckbogen.js?v=42';
import { MODEL } from './pd-model.js?v=42';
import { renderPiece, canvasSizeFor, DPI } from './pd-render.js?v=42';
import { setPngDpi } from './pd-png-dpi.js?v=42';

import { pngName, pdfName, safe } from './pd-names.js?v=42';

function makeCanvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

async function toBytes(canvas, type, quality) {
  const blob = canvas.convertToBlob
    ? await canvas.convertToBlob({ type, quality })
    : await new Promise((r) => canvas.toBlob(r, type, quality));
  return new Uint8Array(await blob.arrayBuffer());
}

export async function renderPiecePrint(piece, design, sizeLabel, dpi = DPI) {
  const pxPerMm = dpi / 25.4;
  const { width, height } = canvasSizeFor(piece, pxPerMm);
  const canvas = makeCanvas(width, height);
  const ctx = canvas.getContext('2d', { alpha: true });
  if (!ctx) throw new Error(`Zu gross für diesen Browser: ${width}×${height} px`);
  renderPiece(ctx, piece, design, { pxPerMm, mode: 'print', sizeLabel });
  const png = setPngDpi(await toBytes(canvas, 'image/png'), dpi);
  // Für das PDF: JPEG in höchster Qualität (PNG ist die verlustfreie Datei)
  const flat = makeCanvas(width, height);
  const fctx = flat.getContext('2d');
  fctx.fillStyle = '#ffffff';
  fctx.fillRect(0, 0, width, height);
  fctx.drawImage(canvas, 0, 0);
  const jpg = await toBytes(flat, 'image/jpeg', 1.0);
  canvas.width = canvas.height = flat.width = flat.height = 1; // Speicher freigeben
  return { png, jpg, width, height };
}

function drawVectorOverlay(pdf, piece, ox, oy) {
  const b = piece.bounds;
  const tx = (x) => ox + (x - b.minX);
  const ty = (y) => oy + (y - b.minY);
  const poly = (pts) => {
    const segs = [];
    for (let i = 1; i < pts.length; i++) segs.push([pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]]);
    pdf.lines(segs, tx(pts[0][0]), ty(pts[0][1]), [1, 1], 'S', true);
  };
  pdf.setLineDashPattern([], 0);
  pdf.setDrawColor(255, 255, 255);
  pdf.setLineWidth(0.8);
  poly(piece.cut);
  pdf.setDrawColor(0, 0, 0);
  pdf.setLineWidth(0.3);
  poly(piece.cut);
}

// ---------- Datei für die Bestellung (geht per Mail an shirtbox, erst nach der Bestellung) ----------
// EIN Druckbogen-PDF wie bei shirtbox.ch üblich (siehe druckbogen.js): alle Teile 1:1 auf einem Bogen,
// Schnittlinie als Sonderfarbe CutContour. Das KI-Bild wird hochgerechnet (150 dpi) und nachgeschärft.
// Ziel: höchstens ca. 11 MB (Mailgrenze); sonst automatisch etwas kleiner.
const MAX_PX = 14e6; // grösstes Druckbild (Speichergrenze iPhone ca. 16.7 Mio. Pixel)
async function pieceJpeg(piece, design, dpi, q) {
  const b = piece.bounds;
  const pxPerMm = Math.min(dpi / 25.4, Math.sqrt(MAX_PX / (b.w * b.h)));
  const { width, height } = canvasSizeFor(piece, pxPerMm);
  const canvas = makeCanvas(width, height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  renderPiece(ctx, piece, design, { pxPerMm, mode: 'texture' });
  try {
    const img = ctx.getImageData(0, 0, width, height);
    ctx.putImageData(schaerfen(img, width, height, pxPerMm * 0.5, 0.6), 0, 0);
  } catch (e) {
    console.warn('Nachschärfen nicht möglich:', e);
  }
  const jpg = await toBytes(canvas, 'image/jpeg', q);
  canvas.width = canvas.height = 1;
  return { jpg, px: [width, height], dpi: Math.round(pxPerMm * 25.4) };
}

export async function exportForOrder({ design, printSize, customerSize, number = 1, prompt = '', maxFile = 11 * 1024 * 1024, onProgress = () => {} }) {
  const pattern = buildPattern(printSize);
  const nr = String(number).padStart(2, '0');
  const base = `ShirtBOX_Design-${nr}_${MODEL.file}_${safe(printSize)}`;
  const steps = [[150, 0.9], [130, 0.86], [110, 0.84], [90, 0.82]];
  for (const [dpi, q] of steps) {
    const teile = [];
    let i = 0;
    let echteDpi = dpi;
    for (const piece of pattern.pieces) {
      onProgress({ done: i++, total: pattern.pieces.length, text: piece.name });
      const r = await pieceJpeg(piece, design, dpi, q);
      echteDpi = Math.min(echteDpi, r.dpi);
      const { minX, minY, w, h } = piece.bounds;
      const rel = (pts) => pts.map(([x, y]) => [x - minX, y - minY]);
      teile.push({ name: piece.name, w, h, cut: rel(piece.cut), bleed: rel(piece.bleed), jpg: r.jpg, px: r.px });
    }
    const kopf = `${MODEL.english} ${customerSize} · ShirtBOX Design ${nr} · Druckvorlage ${printSize} (Kunde ${customerSize}) · {BREITE} x {HOEHE} cm · Schnitt: Hersteller-PDF ${MODEL.pdf} · Naht 1 cm inkl. · Beschnitt ${BLEED} mm · ${echteDpi} dpi · sRGB IEC61966-2.1 · Schnittlinie = CutContour`;
    const bogen = druckbogenPdf({ teile, kopf, kurz: `D${nr}`, groesse: printSize, titel: `${MODEL.english} ${customerSize}`, thema: `KI-Design auf Schnitt Hersteller-PDF ${MODEL.pdf}` });
    if (bogen.bytes.length > maxFile && dpi !== steps[steps.length - 1][0]) continue; // zu gross fürs Mail → kleiner
    const file = new File([bogen.bytes], `${base}_Druckbogen.pdf`, { type: 'application/pdf' });
    const info = {
      modell: `${MODEL.full} (KI-Designer, Herstellerschnitt ${MODEL.pdf})`,
      test: false,
      schnitt: `${MODEL.pdf} (Hersteller), Grösse M original, übrige Grössen nach Grössentabelle abgestuft`,
      grafik: 'KI-Design direkt in den Schnittteilen; Zuschnitt exakt nach Herstellerschnitt',
      druckgroesse: printSize,
      kundengroesse: customerSize,
      hinweise: [
        `Grösse ${printSize} (Schnittmuster in der bestellten Grösse).`,
        `${MODEL.trimLabel}: ${design.trim ? `Farbe ${design.trim} (Kundenwunsch)` : `Grundfarbe ${design.background}`}.`,
        ...(MODEL.id === 'zip'
          ? [
              `Zip-Shirt: Vorderteil, Rückenteil und Ärmel = Polo-Schnitt POLO.pdf. Statt Polokragen Stehkragen aussen + innen (je ${Math.round((pattern.pieces.find((p) => p.id === 'stand_out')?.measures.neckEdge || 0) / 10)} x 6 cm inkl. 1 cm Naht oben und unten = 4 cm sichtbar, vorne offen), Länge = Halsausschnitt.`,
              `Reissverschluss vorne in der Mitte: ${(pattern.params.zipLength || 140) / 10} cm ab Halsnaht im Vorderteil (Schlitz wie die Polo-Knopfleiste) plus durch den Stehkragen bis oben; Farbe ${design.trim || design.background} (${design.trim ? 'Kundenwunsch' : 'Grundfarbe'}), nicht bedruckt.`,
            ]
          : []),
        `Druckbogen-PDF: alle Teile 1:1 auf einem Bogen (${Math.round(bogen.breite / 10)} x ${Math.round(bogen.hoehe / 10)} cm), ${echteDpi} dpi, Schnittlinie als Sonderfarbe CutContour, Beschnitt ${BLEED} mm.`,
        `Kundenwunsch: ${String(prompt).slice(0, 600)}`,
      ],
      dpi: { bild: echteDpi },
    };
    return { files: [file], info };
  }
  throw new Error('Druckbogen konnte nicht erstellt werden.');
}

export async function exportOrder({ design, quantities, prompt = '', dpi = DPI, onProgress = () => {} }) {
  const files = {};
  const sizes = Object.entries(quantities).filter(([, q]) => q > 0);
  if (!sizes.length) throw new Error('Bitte mindestens eine Grösse mit Anzahl wählen.');
  const total = sizes.reduce((s, [k]) => s + buildPattern(k).pieces.length, 0);
  let done = 0;
  const margin = 15;

  for (const [size, qty] of sizes) {
    const pattern = buildPattern(size);
    let pdf = null;
    for (const piece of pattern.pieces) {
      onProgress({ done, total, text: `${size}: ${piece.name}` });
      const r = await renderPiecePrint(piece, design, size, dpi);
      files[pngName(size, qty, piece, dpi)] = [r.png, { level: 0 }];

      const pw = piece.bounds.w + 2 * margin;
      const ph = piece.bounds.h + 2 * margin;
      const orient = pw > ph ? 'l' : 'p';
      if (!pdf) pdf = new jsPDF({ unit: 'mm', format: [pw, ph], orientation: orient, compress: true });
      else pdf.addPage([pw, ph], orient);
      pdf.addImage(r.jpg, 'JPEG', margin, margin, piece.bounds.w, piece.bounds.h, undefined, 'NONE');
      drawVectorOverlay(pdf, piece, margin, margin);
      // Keine Schrift in der PDF: Grösse, Teil und Anzahl stehen im Dateinamen und in LIESMICH.txt.
      done++;
    }
    files[pdfName(size, qty)] =[new Uint8Array(pdf.output('arraybuffer')), { level: 6 }];
  }

  const order = {
    modell: 'Polo-Shirt (eingesetzte Ärmel, Kragen mit Knopfleiste)',
    schnitt: 'Herstellerschnitt POLO.pdf, Grösse M original, übrige Grössen abgestuft',
    erstellt: new Date().toISOString(),
    idee: prompt,
    grundfarbe: design.background,
    kragenUndKnopfleiste: design.trim || design.background,
    groessen: Object.fromEntries(sizes),
    aufloesungDpi: dpi,
    quelle: design.source,
  };
  files['auftrag.json'] = strToU8(JSON.stringify(order, null, 2));
  files['LIESMICH.txt'] = strToU8(
    [
      'shirtbox.ch – Produktionsdateien Polo-Shirt',
      '',
      `Auflösung: ${dpi} dpi, alle Dateien im Massstab 1:1.`,
      'PNG: verlustfreies Druckbild je Schnittteil (Druckfläche = Schnittlinie + 5 mm Überstand).',
      'PDF: alle Schnittteile einer Grösse, je Teil eine Seite, Schnittlinie als Vektor.',
      'Schwarze Linie mit weissem Rand = Schnittlinie (Originalschnitt des Herstellers, inkl. Nahtzugabe).',
      'Grösse M = Originalschnitt; alle anderen Grössen aus M gemäss Grössentabelle abgestuft.',
      'Kragen und Knopfleiste in der Grundfarbe, ausser anders gewünscht (siehe auftrag.json).',
      'Im Druckbild steht keine Schrift – Grösse und Teil stehen im Dateinamen.',
    ].join('\r\n'),
  );
  onProgress({ done: total, total, text: 'ZIP wird erstellt …' });
  return new Blob([zipSync(files)], { type: 'application/zip' });
}
