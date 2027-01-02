// Übergabe an die Bestellseite von shirtbox.ch (bestellen.html), genau wie beim Shirt-Designer:
// Das Design kommt über ShirtboxDesignTransfer (design-uebernahme.js) in die Bestellung.
// Die Produktionsdateien werden hier vorbereitet, aber erst beim Absenden der Bestellung
// von der Bestellseite an shirtbox geschickt (Mail "Zum Weiterleiten").

import { buildPattern } from './pd-pattern.js?v=70';
import { renderPiece } from './pd-render.js?v=70';
import { MODEL, txt } from './pd-model.js?v=70';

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
// sizes: [{ size: 'M', quantity: 1 }, …] – je Grösse entsteht ein eigener Druckbogen im richtigen Schnitt.
const MB = 1024 * 1024;
export async function addToOrder({ design, sizes, prompt, snapshot = null, onProgress = () => {} }) {
  const transfer = window.ShirtboxDesignTransfer;
  if (!transfer) throw new Error('Die Bestellung ist auf dieser Seite nicht verfügbar (nur auf shirtbox.ch).');
  if (!sizes?.length) throw new Error('Bitte mindestens eine Grösse wählen.');
  const printSize = printSizeOf(sizes[0].size);
  const existing = (await transfer.load().catch(() => null))?.blobs || [];
  const number = existing.reduce((m, it, i) => Math.max(m, Number(it.number) || i + 1), 0) + 1;
  onProgress('Vorschau wird erstellt …');
  // Bild wie in der 3D-Ansicht (mit Kragen); ohne 3D: flache Schnittteile
  const preview = (snapshot && (await snapshot().catch(() => null))) || (await previewImage(design, printSize));
  const { exportForOrder } = await import('./pd-export.js?v=70');
  // Mailgrenze: alle Druckbogen einer Bestellung müssen zusammen hineinpassen. Mit 1–2 Grössen bleibt es bei
  // höchstens 11 MB je Bogen; erst wenn es eng wird, wird stärker komprimiert.
  const belegt = existing.reduce((n, it) => n + 2 * MB + (it.produktion || []).reduce((m, f) => m + (f.size || 0), 0), 0);
  const maxFile = Math.min(11 * MB, Math.min(24 * MB, Math.max(8 * MB, 33 * MB - belegt)) / sizes.length);
  const files = [];
  const teile = []; // gleiche Reihenfolge wie files: welche Datei gehört zu welcher Grösse
  for (const { size } of sizes) {
    const r = await exportForOrder({
      design,
      printSize: printSizeOf(size),
      customerSize: size,
      number,
      prompt,
      maxFile,
      onProgress: ({ done, total, text }) => onProgress(`Produktionsdateien werden vorbereitet (${sizes.length > 1 ? `Grösse ${size}, ` : ''}${done + 1}/${total}: ${text}) …`),
    });
    files.push(...r.files);
    teile.push(...r.files.map(() => ({ size, info: r.info })));
  }
  // Alte Angaben einer früheren Bestellung mit derselben Nummer nicht übernehmen
  try {
    const key = 'shirtbox-design-order-details';
    const alt = JSON.parse(sessionStorage.getItem(key) || '{}');
    delete alt[number];
    sessionStorage.setItem(key, JSON.stringify(alt));
  } catch { /* ohne Speicher gibt es auch keine alten Angaben */ }
  const item = {
    blob: new File([preview], `shirtbox-design-${number}.jpg`, { type: 'image/jpeg' }),
    model: MODEL.id,
    prompt: `Modell: ${MODEL.full} (KI-Designer)\n${prompt}`,
    number,
    fixedSize: sizes[0].size,
    fixedSizes: sizes,
    produktion: files,
    produktionTeile: teile,
    produktionInfo: teile[0].info,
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
