// Übergabe an die Bestellseite von shirtbox.ch (bestellen.html), genau wie beim Shirt-Designer:
// Das Design kommt über ShirtboxDesignTransfer (design-uebernahme.js) in die Bestellung.
// Die Produktionsdateien werden hier vorbereitet, aber erst beim Absenden der Bestellung
// von der Bestellseite an shirtbox geschickt (Mail "Zum Weiterleiten").

import { buildPattern } from './pd-pattern.js?v=33';
import { renderPiece } from './pd-render.js?v=33';
import { MODEL, txt } from './pd-model.js?v=33';

// Bestellbare Grössen wie auf der Bestellseite ("gewohnte Grösse"). Gedruckt wird – wie bei allen
// Modellen im Shop – genau in dieser Grösse (keine Umrechnung).
export const ORDER_SIZES = ['S', 'M', 'L', 'XL', 'XXL', '3XL', '4XL', '5XL'];
const LADDER = ['2XS', 'XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', '4XL', '5XL', '6XL', '7XL', '8XL'];
export function printSizeOf(orderSize) {
  const s = orderSize === 'XXL' ? '2XL' : orderSize;
  const i = LADDER.indexOf(s);
  if (i < 0) throw new Error(`Unbekannte Grösse: ${orderSize}`);
  return LADDER[i]; // gedruckt wird genau die bestellte Grösse
}

// Vorschaubild für Bestellseite und Bestellmail: Vorder- und Rückenteil nebeneinander, Ärmel darunter.
export async function previewImage(design, printSize) {
  const pattern = buildPattern(printSize);
  const get = (id) => pattern.pieces.find((p) => p.id === id);
  const k = 1.1; // px pro mm
  const gap = 40;
  const f = get('front');
  const b = get('back');
  const sl = get('sleeve_l');
  const sr = get('sleeve_r');
  const w = Math.ceil((f.bounds.w + b.bounds.w + 3 * gap) * k);
  const h = Math.ceil((Math.max(f.bounds.h, b.bounds.h) + Math.max(sl.bounds.h, sr.bounds.h) + 3 * gap) * k);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  const put = (p, x, y) => renderPiece(ctx, p, design, { pxPerMm: k, mode: 'texture', offsetX: x * k, offsetY: y * k });
  put(f, gap, gap);
  put(b, 2 * gap + f.bounds.w, gap);
  const y2 = 2 * gap + Math.max(f.bounds.h, b.bounds.h);
  put(sl, gap + (f.bounds.w - sl.bounds.w) / 2, y2);
  put(sr, 2 * gap + f.bounds.w + (b.bounds.w - sr.bounds.w) / 2, y2);
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9));
  return blob;
}

// Design in die Bestellung legen (bestehende Shirts in der Bestellung bleiben erhalten).
export async function addToOrder({ design, orderSize, prompt, snapshot = null, onProgress = () => {} }) {
  const transfer = window.ShirtboxDesignTransfer;
  if (!transfer) throw new Error('Die Bestellung ist auf dieser Seite nicht verfügbar (nur auf shirtbox.ch).');
  const printSize = printSizeOf(orderSize);
  const existing = (await transfer.load().catch(() => null))?.blobs || [];
  const number = existing.reduce((m, it, i) => Math.max(m, Number(it.number) || i + 1), 0) + 1;
  onProgress('Vorschau wird erstellt …');
  // Bild wie in der 3D-Ansicht (mit Kragen); ohne 3D: flache Schnittteile
  const preview = (snapshot && (await snapshot().catch(() => null))) || (await previewImage(design, printSize));
  const { exportForOrder } = await import('./pd-export.js?v=33');
  const { files, info } = await exportForOrder({
    design,
    printSize,
    customerSize: orderSize,
    number,
    prompt,
    onProgress: ({ done, total, text }) => onProgress(`Produktionsdateien werden vorbereitet (${done + 1}/${total}: ${text}) …`),
  });
  const item = {
    blob: new File([preview], `shirtbox-design-${number}.jpg`, { type: 'image/jpeg' }),
    model: MODEL.id,
    prompt: `Modell: ${MODEL.full} (KI-Designer)\n${prompt}`,
    number,
    fixedSize: orderSize,
    produktion: files,
    produktionInfo: info,
    designer: MODEL.id === 'polo' ? 'polo-designer.html' : `polo-designer.html?modell=${MODEL.id}`,
  };
  onProgress(txt('Polo wird in die Bestellung gelegt …'));
  await transfer.save([...existing, item]);
  return { number, count: existing.length + 1 };
}

export async function ordersInCart() {
  try {
    const saved = await window.ShirtboxDesignTransfer?.load();
    return (saved?.blobs || []).filter((it) => String(it.designer || '').startsWith('polo-designer.html') && (it.model || 'polo') === MODEL.id).length;
  } catch {
    return 0;
  }
}
