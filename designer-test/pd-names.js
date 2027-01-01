// Dateinamen ohne Umlaute und Sonderzeichen (für jede Software lesbar)
export const safe = (s) =>
  String(s)
    .replace(/ä/g, 'ae').replace(/Ä/g, 'Ae')
    .replace(/ö/g, 'oe').replace(/Ö/g, 'Oe')
    .replace(/ü/g, 'ue').replace(/Ü/g, 'Ue')
    .replace(/[^\w.-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');

export const pngName = (size, qty, piece, dpi) => `Groesse_${safe(size)}_${qty}x/${safe(size)}_${safe(piece.name)}_${dpi}dpi.png`;
export const pdfName = (size, qty) => `Groesse_${safe(size)}_${qty}x/${safe(size)}_Schnittmuster_1zu1.pdf`;
