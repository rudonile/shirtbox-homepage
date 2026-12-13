// Erzeugt die Produktionsdateien:
//   je Grösse ein PDF (jedes Schnittteil auf eigener Seite, Massstab 1:1,
//   Schnittlinie als Vektor) und je Schnittteil ein PNG mit 300 dpi.
// Alles zusammen als ZIP inkl. Auftrag (auftrag.json) und LIESMICH.txt.

import { jsPDF } from 'jspdf';
import { zipSync, strToU8 } from 'fflate';
import { buildPattern } from './pd-pattern.js?v=4';
import { renderPiece, canvasSizeFor, DPI } from './pd-render.js?v=4';
import { setPngDpi } from './pd-png-dpi.js?v=4';

import { pngName, pdfName } from './pd-names.js?v=4';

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
      pdf.setFontSize(10);
      pdf.setTextColor(0, 0, 0);
      pdf.text(`shirtbox.ch · Polo · Grösse ${size} · ${piece.name} · Massstab 1:1 · ${qty}×`, margin, margin * 0.6);
      // Kontrollquadrat 50 × 50 mm zum Nachmessen nach dem Druck
      pdf.setLineWidth(0.3);
      pdf.line(pw - margin - 50, ph - margin * 0.85, pw - margin, ph - margin * 0.85);
      pdf.setFontSize(7);
      pdf.text('Kontrollmass 50 mm', pw - margin - 50, ph - margin * 0.85 - 1.5);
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
      'Etikett (Grösse · Teil) steht in der Saum-/Nahtzugabe.',
      'Kontrollmass auf jeder PDF-Seite: Linie 50 mm – nach dem Druck nachmessen.',
    ].join('\r\n'),
  );
  onProgress({ done: total, total, text: 'ZIP wird erstellt …' });
  return new Blob([zipSync(files)], { type: 'application/zip' });
}
