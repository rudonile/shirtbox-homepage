// Zurück aus dem Bestellformular: Der ganze Designer-Stand (Design, Ebenen, Aufschriften, frühere Stände, Liste, Mengen)
// liegt je Shirt in einer eigenen kleinen Datenbank im Browser des Kunden. Bilder als reine Bytes, weil Safari
// gespeicherte Blobs nach einem Seitenwechsel manchmal leer zurückgibt.
const NAME = 'shirtbox-designer-stand';
const MERKER = 'shirtbox-designer-zurueck'; // Nummer des zuletzt bestellten Shirts in diesem Tab

function datenbank() {
  return new Promise((ja, nein) => {
    const r = indexedDB.open(NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('stand');
    r.onsuccess = () => ja(r.result);
    r.onerror = () => nein(r.error);
  });
}
async function mit(modus, tun) {
  const db = await datenbank();
  try {
    return await new Promise((ja, nein) => {
      const tx = db.transaction('stand', modus);
      const r = tun(tx.objectStore('stand'));
      tx.oncomplete = () => ja(r?.result);
      tx.onerror = tx.onabort = () => nein(tx.error || new Error('Speicher nicht verfügbar'));
    });
  } finally { db.close(); }
}

const schlicht = (v) => v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype;
const alsPng = (b) => new Promise((ja, nein) => {
  let c = b;
  if (!(b instanceof HTMLCanvasElement)) { c = document.createElement('canvas'); c.width = b.naturalWidth || b.width; c.height = b.naturalHeight || b.height; c.getContext('2d').drawImage(b, 0, 0); }
  c.toBlob((x) => (x ? ja(x) : nein(new Error('Bild konnte nicht gesichert werden.'))), 'image/png');
});
// Gleiches Bild in mehreren Ständen nur einmal ablegen
async function packe(wert) {
  const nummern = new Map();
  const bilder = [];
  const lauf = async (v) => {
    const bild = v instanceof HTMLCanvasElement || v instanceof HTMLImageElement || (typeof ImageBitmap === 'function' && v instanceof ImageBitmap);
    if (v instanceof Blob || bild) {
      if (!nummern.has(v)) {
        nummern.set(v, bilder.length);
        const platz = bilder.push(null) - 1;
        const b = bild ? await alsPng(v) : v;
        bilder[platz] = { daten: await b.arrayBuffer(), typ: b.type, bild };
      }
      return { __bild: nummern.get(v) };
    }
    if (Array.isArray(v)) { const a = []; for (const x of v) a.push(await lauf(x)); return a; }
    if (schlicht(v)) { const o = {}; for (const k of Object.keys(v)) o[k] = await lauf(v[k]); return o; }
    return typeof v === 'function' ? undefined : v;
  };
  return { wert: await lauf(wert), bilder };
}
async function entpacke({ wert, bilder }) {
  const fertig = await Promise.all(bilder.map(async (b) => {
    const blob = new Blob([b.daten], { type: b.typ || 'image/png' });
    if (!b.bild) return blob;
    const url = URL.createObjectURL(blob);
    try {
      const i = new Image();
      i.src = url;
      await i.decode();
      const c = document.createElement('canvas');
      c.width = i.naturalWidth;
      c.height = i.naturalHeight;
      c.getContext('2d').drawImage(i, 0, 0);
      return c;
    } finally { URL.revokeObjectURL(url); }
  }));
  const lauf = (v) => (Array.isArray(v) ? v.map(lauf) : schlicht(v) ? ('__bild' in v ? fertig[v.__bild] : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, lauf(x)]))) : v);
  return lauf(wert);
}

// stand = alles, notstand = nur das jetzige Design (falls der Speicher im Browser knapp ist). behalte = Nummern in der Bestellung
export async function sichere(nummer, stand, notstand, behalte = []) {
  const alte = (await mit('readonly', (s) => s.getAllKeys())) || [];
  for (const k of alte) if (!behalte.includes(k)) await mit('readwrite', (s) => s.delete(k));
  try { const p = await packe(stand); await mit('readwrite', (s) => s.put(p, nummer)); } catch (e) { console.warn(e); const p = await packe(notstand); await mit('readwrite', (s) => s.put(p, nummer)); }
  merke(nummer);
}
export async function hole(nummer) {
  const p = await mit('readonly', (s) => s.get(nummer));
  return p ? entpacke(p) : null;
}
export function merke(nummer) { try { if (nummer) sessionStorage.setItem(MERKER, String(nummer)); else sessionStorage.removeItem(MERKER); } catch { /* ohne Speicher keine Rückkehr */ } }

// Welches Shirt soll wieder geöffnet werden? 0 = frisch beginnen
//   ?design=2 (Knopf im Bestellformular), Zurück-Taste, Neuladen oder „Shirt erstellen“ vom Formular aus. ?neu=1 = weiteres Shirt
export function gewuenscht() {
  const p = new URLSearchParams(location.search);
  if (p.has('neu')) {
    merke(0);
    p.delete('neu');
    history.replaceState(history.state, '', location.pathname + (String(p) ? `?${p}` : ''));
    return 0;
  }
  const n = Number(p.get('design'));
  if (n > 0) return n;
  let m = 0;
  try { m = Number(sessionStorage.getItem(MERKER)) || 0; } catch { /* kein Speicher */ }
  const art = performance.getEntriesByType('navigation')[0]?.type;
  return m && (art === 'back_forward' || art === 'reload' || /\/bestellen(?:\.html)?(?:[?#]|$)/.test(document.referrer)) ? m : 0;
}
