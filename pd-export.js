// Erzeugt die Produktionsdateien:
//   je Grösse ein PDF (jedes Schnittteil auf eigener Seite, Massstab 1:1,
//   Schnittlinie als Vektor) und je Schnittteil ein PNG mit 300 dpi.
// Alles zusammen als ZIP inkl. Auftrag (auftrag.json) und LIESMICH.txt.

import { jsPDF } from 'jspdf';
import { zipSync, strToU8 } from 'fflate';
import { buildPattern } from './pd-pattern.js?v=23';
import { MODEL } from './pd-model.js?v=23';
import { renderPiece, canvasSizeFor, DPI } from './pd-render.js?v=23';
import { setPngDpi } from './pd-png-dpi.js?v=23';

import { pngName, pdfName, safe } from './pd-names.js?v=23';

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

// ---------- Dateien für die Bestellung (gehen per Mail an shirtbox, erst nach der Bestellung) ----------
// Mail-Grenze: alle Produktionsdateien zusammen höchstens ca. 30 MB, eine Datei höchstens 12 MB.
// Darum: PDF 1:1 mit 150 dpi (JPEG), PNG je Teil verlustfrei mit 75 dpi (mehr Schärfe enthält das
// KI-Bild ohnehin nicht – es hat rund 25–30 dpi echte Bildschärfe).
async function pieceCanvas(piece, design, dpi) {
  const pxPerMm = dpi / 25.4;
  const { width, height } = canvasSizeFor(piece, pxPerMm);
  const canvas = makeCanvas(width, height);
  renderPiece(canvas.getContext('2d', { alpha: true }), piece, design, { pxPerMm, mode: 'print' });
  return canvas;
}
async function asJpeg(canvas, q) {
  const flat = makeCanvas(canvas.width, canvas.height);
  const ctx = flat.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, flat.width, flat.height);
  ctx.drawImage(canvas, 0, 0);
  const b = await toBytes(flat, 'image/jpeg', q);
  flat.width = flat.height = 1;
  return b;
}

export async function exportForOrder({ design, printSize, customerSize, number = 1, prompt = '', onProgress = () => {} }) {
  const pattern = buildPattern(printSize);
  const nr = String(number).padStart(2, '0');
  const base = `ShirtBOX_Design-${nr}_${MODEL.file}_${safe(printSize)}`;
  const margin = 15;
  const MAX_TOTAL = 18 * 1024 * 1024;
  const MAX_FILE = 11.5 * 1024 * 1024;
  let pdfDpi = 150;
  let jpegQ = 0.9;
  let pngDpi = 75;
  for (let attempt = 0; attempt < 4; attempt++) {
    const files = [];
    let pdf = null;
    let i = 0;
    for (const piece of pattern.pieces) {
      onProgress({ done: i++, total: pattern.pieces.length, text: piece.name });
      const big = await pieceCanvas(piece, design, pdfDpi);
      const jpg = await asJpeg(big, jpegQ);
      big.width = big.height = 1;
      const pw = piece.bounds.w + 2 * margin;
      const ph = piece.bounds.h + 2 * margin;
      const orient = pw > ph ? 'l' : 'p';
      if (!pdf) pdf = new jsPDF({ unit: 'mm', format: [pw, ph], orientation: orient, compress: true });
      else pdf.addPage([pw, ph], orient);
      pdf.addImage(jpg, 'JPEG', margin, margin, piece.bounds.w, piece.bounds.h, undefined, 'NONE');
      drawVectorOverlay(pdf, piece, margin, margin);
      const small = await pieceCanvas(piece, design, pngDpi);
      const png = setPngDpi(await toBytes(small, 'image/png'), pngDpi);
      small.width = small.height = 1;
      files.push(new File([png], `${base}_${safe(piece.name)}_${pngDpi}dpi.png`, { type: 'image/png' }));
    }
    files.unshift(new File([pdf.output('arraybuffer')], `${base}_Schnittmuster_1zu1.pdf`, { type: 'application/pdf' }));
    const total = files.reduce((n, f) => n + f.size, 0);
    const biggest = Math.max(...files.map((f) => f.size));
    if ((total <= MAX_TOTAL && biggest <= MAX_FILE) || attempt === 3) {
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
          'PDF: alle Schnittteile 1:1, eine Seite je Teil, Schnittlinie als Vektor, Druckbild bis 5 mm über die Schnittlinie.',
          `PNG: je Schnittteil verlustfrei, ${pngDpi} dpi im Massstab 1:1.`,
          `Kundenwunsch: ${String(prompt).slice(0, 600)}`,
        ],
        dpi: { bild: pdfDpi, png: pngDpi },
      };
      return { files, info };
    }
    // zu gross für den Mailversand → kleiner rechnen
    jpegQ = 0.82;
    if (attempt >= 1) pdfDpi = Math.round(pdfDpi * 0.8);
    pngDpi = Math.round(pngDpi * 0.8);
  }
  throw new Error('Produktionsdateien konnten nicht erstellt werden.');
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
