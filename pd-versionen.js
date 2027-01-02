// Frühere Stände eines Designs platzsparend merken: Die Bilder werden als PNG (verlustfrei) abgelegt statt als offene
// Zeichenflächen. Sonst wäre auf dem iPhone nach ein paar Änderungen der Speicher voll.
const pakete = new WeakMap(); // gleiches Bild in mehreren Ständen nur einmal ablegen

function alsBlob(bild) {
  if (!pakete.has(bild)) {
    pakete.set(bild, new Promise((ja, nein) => {
      let c = bild;
      if (!(bild instanceof HTMLCanvasElement)) {
        c = document.createElement('canvas');
        c.width = bild.naturalWidth || bild.width;
        c.height = bild.naturalHeight || bild.height;
        c.getContext('2d').drawImage(bild, 0, 0);
      }
      c.toBlob((b) => (b ? ja(b) : nein(new Error('Bild konnte nicht gesichert werden.'))), 'image/png');
    }));
  }
  return pakete.get(bild);
}
async function alsBild(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    c.getContext('2d').drawImage(img, 0, 0);
    pakete.set(c, Promise.resolve(blob));
    return c;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function einpacken(design) {
  if (design.source !== 'ai') return { design }; // Demo-Design besteht nur aus Vektoren
  const { body, sleeves, ebenen, aermelText, ...rest } = design.ai;
  return {
    ai: rest,
    trim: design.trim,
    idea: design.idea,
    body: await alsBlob(body),
    sleeves: await alsBlob(sleeves),
    aermelText: aermelText ? await Promise.all(aermelText.map(async ({ bild, ...t }) => ({ ...t, blob: await alsBlob(bild) }))) : null,
    ebenen: ebenen ? await Promise.all(ebenen.map(async ({ bild, quelle, ring, orig, flach, unten, ...e }) => ({ ...e, blob: await alsBlob(bild), flach: flach && await alsBlob(flach), unten: unten && { ...unten, bild: await alsBlob(unten.bild) }, orig: orig && { ...orig, bild: await alsBlob(orig.bild) }, quelle: quelle && { ...quelle, bild: await alsBlob(quelle.bild) }, ring: ring && { ...ring, bild: await alsBlob(ring.bild) } }))) : null,
  };
}
export async function auspacken(p) {
  if (p.design) return p.design;
  const { baueAus } = await import('./pd-ai-real.js?v=74');
  const ai = { ...p.ai, body: await alsBild(p.body), sleeves: await alsBild(p.sleeves) };
  if (p.aermelText) ai.aermelText = await Promise.all(p.aermelText.map(async ({ blob, ...t }) => ({ ...t, bild: await alsBild(blob) })));
  if (p.ebenen) ai.ebenen = await Promise.all(p.ebenen.map(async ({ blob, quelle, ring, orig, flach, unten, ...e }) => ({ ...e, bild: await alsBild(blob), flach: flach && await alsBild(flach), unten: unten && { ...unten, bild: await alsBild(unten.bild) }, orig: orig && { ...orig, bild: await alsBild(orig.bild) }, quelle: quelle && { ...quelle, bild: await alsBild(quelle.bild) }, ring: ring && { ...ring, bild: await alsBild(ring.bild) } })));
  return { ...baueAus(ai), trim: p.trim, idea: p.idea };
}
