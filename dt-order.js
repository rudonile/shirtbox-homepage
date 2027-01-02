// Übergabe an die Bestellseite von shirtbox.ch (bestellen.html), genau wie beim Shirt-Designer:
// Das Design kommt über ShirtboxDesignTransfer (design-uebernahme.js) in die Bestellung.
// Die Produktionsdateien werden hier vorbereitet, aber erst beim Absenden der Bestellung
// von der Bestellseite an shirtbox geschickt (Mail "Zum Weiterleiten").

import { buildPattern } from './dt-pattern.js?v=73';
import { renderPiece } from './dt-render.js?v=73';
import { MODEL, txt } from './dt-model.js?v=73';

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
export async function addToOrder({ design, sizes, prompt, snapshot = null, ersetzt = 0, sichern = null, onProgress = () => {} }) {
  const transfer = window.ShirtboxDesignTransfer;
  if (!transfer) throw new Error('Die Bestellung ist auf dieser Seite nicht verfügbar (nur auf shirtbox.ch).');
  if (!sizes?.length) throw new Error('Bitte mindestens eine Grösse wählen.');
  const printSize = printSizeOf(sizes[0].size);
  const existing = (await transfer.load().catch(() => null))?.blobs || [];
  // Aus dem Formular zurückgekehrt und geändert: dasselbe Shirt ersetzen, kein zweites in die Bestellung legen
  const platz = ersetzt ? existing.findIndex((it) => it.number === ersetzt) : -1;
  const number = platz >= 0 ? ersetzt : existing.reduce((m, it, i) => Math.max(m, Number(it.number) || i + 1), 0) + 1;
  onProgress('Vorschau wird erstellt …');
  // Bild wie in der 3D-Ansicht (mit Kragen); ohne 3D: flache Schnittteile
  const preview = (snapshot && (await snapshot().catch(() => null))) || (await previewImage(design, printSize));
  const { exportForOrder } = await import('./dt-export.js?v=73');
  // Mailgrenze: alle Druckbogen einer Bestellung müssen zusammen hineinpassen. Mit 1–2 Grössen bleibt es bei
  // höchstens 11 MB je Bogen; erst wenn es eng wird, wird stärker komprimiert.
  const belegt = existing.filter((_, i) => i !== platz).reduce((n, it) => n + 2 * MB + (it.produktion || []).reduce((m, f) => m + (f.size || 0), 0), 0);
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
    if (platz >= 0 && alt[number]) delete alt[number].rows; // Bemerkungen usw. bleiben
    else delete alt[number];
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
  const alle = platz >= 0 ? existing.map((it, i) => (i === platz ? item : it)) : [...existing, item];
  // Designer-Stand sichern, damit man vom Formular auf genau diesen Bildschirm zurückkommt. Klappt das nicht, geht die Bestellung trotzdem weiter.
  if (sichern) await sichern(number, alle.map((it) => it.number)).then(() => { item.stand = true; }, (e) => console.error(e));
  await transfer.save(alle);
  return { number, count: alle.length };
}

export async function ordersInCart() {
  try {
    const saved = await window.ShirtboxDesignTransfer?.load();
    return (saved?.blobs || []).filter((it) => String(it.designer || '').startsWith('polo-designer.html') && (it.model || 'polo') === MODEL.id).length;
  } catch {
    return 0;
  }
}
