// Zeichnet Schnittteile mit Design auf ein Canvas.
// Koordinaten in mm; pxPerMm bestimmt die Auflösung (300 dpi = 11.811 px/mm).

export const DPI = 300;
export const PX_PER_MM_300DPI = DPI / 25.4;

export function pathFrom(ctx, poly) {
  ctx.beginPath();
  poly.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
}

export function pieceColor(piece, design) {
  if (piece.zone === 'collar' || piece.zone === 'placket') return design.trim || design.background;
  return design.background;
}

export function canvasSizeFor(piece, pxPerMm) {
  const b = piece.bounds;
  return { width: Math.ceil(b.w * pxPerMm), height: Math.ceil(b.h * pxPerMm) };
}

// mode: 'print'   = Produktionsdatei: Druckbild bis 5 mm über die Schnittlinie,
//                   feine Schnittlinie, Etikett (Grösse · Teil) in der Saum-/Nahtzugabe
//       'preview' = Ansicht mit Schnittlinie
//       'texture' = nur Druckbild (3D-Ansicht)
export function renderPiece(ctx, piece, design, opts = {}) {
  const { pxPerMm = 2, mode = 'preview', sizeLabel = '', offsetX = 0, offsetY = 0 } = opts;
  const b = piece.bounds;
  ctx.save();
  ctx.setTransform(pxPerMm, 0, 0, pxPerMm, offsetX - b.minX * pxPerMm, offsetY - b.minY * pxPerMm);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // 1) Druckfläche = Schnittteil + Überstand
  ctx.save();
  pathFrom(ctx, piece.bleed);
  ctx.clip();
  ctx.fillStyle = pieceColor(piece, design);
  ctx.fillRect(b.minX, b.minY, b.w, b.h);
  const art = design.layers?.[piece.zone];
  if (art) {
    ctx.save();
    if (piece.mirrored) ctx.scale(-1, 1);
    const box = piece.mirrored ? { ...b, minX: -b.maxX, maxX: -b.minX } : b;
    art.draw(ctx, box, piece);
    ctx.restore();
  }
  ctx.restore();

  // 2) Linien
  const lw = (mm) => Math.max(mm, 1 / pxPerMm);
  if (mode === 'print') {
    pathFrom(ctx, piece.cut);
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = lw(0.8);
    ctx.stroke();
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = lw(0.3);
    ctx.stroke();
    if (piece.labelAt) {
      const fs = piece.zone === 'collar' ? 3 : 4;
      ctx.font = `600 ${fs}px Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const label = `${sizeLabel} · ${piece.name}`;
      const [lx, ly] = piece.labelAt;
      ctx.lineWidth = lw(0.6);
      ctx.strokeStyle = '#ffffff';
      ctx.strokeText(label, lx, ly);
      ctx.fillStyle = '#000000';
      ctx.fillText(label, lx, ly);
    }
  } else if (mode === 'preview') {
    pathFrom(ctx, piece.cut);
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.lineWidth = lw(1.6);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(0,0,0,0.9)';
    ctx.lineWidth = lw(0.7);
    ctx.stroke();
  }
  ctx.restore();
}

// Anordnung aller Teile auf einer Fläche (Vorschau)
export function layoutPieces(pattern, gap = 40) {
  const get = (id) => pattern.pieces.find((p) => p.id === id);
  const rows = [
    [get('front'), get('back')],
    [get('sleeve_l'), get('sleeve_r')],
    [get('collar_out'), get('collar_in')],
  ];
  const items = [];
  let y = 0;
  let width = 0;
  for (const row of rows) {
    let x = 0;
    let h = 0;
    for (const p of row) {
      items.push({ piece: p, x, y: y + 30 });
      x += p.bounds.w + gap;
      h = Math.max(h, p.bounds.h);
    }
    width = Math.max(width, x - gap);
    y += h + gap + 30;
  }
  return { items, width, height: y - gap };
}
