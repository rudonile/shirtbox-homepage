// Schriftarten für „Schrift ändern“: setzt einen Text ohne KI als grosses, scharfes Bild (Schriftart, fett, kursiv, Rand, Farbe).
// Die Schriften liegen im Hauptverzeichnis als schriftart-*.woff2 (freie Lizenzen, siehe schriftart-LIZENZEN.txt).
// wenn „fett“ keine eigene Datei hat, wird die Schrift mit einer Linie in derselben Farbe dicker gemacht.
export const ARTEN = [
  { id: 'montserrat', name: 'Modern', normal: 600, fett: 900 },
  { id: 'oswald', name: 'Schmal', normal: 400, fett: 700 },
  { id: 'graduate', name: 'College', normal: 400 },
  { id: 'permanent-marker', name: 'Marker', normal: 400 },
  { id: 'bangers', name: 'Comic', normal: 400 },
  { id: 'pacifico', name: 'Schreibschrift', normal: 400 },
  { id: 'playfair-display', name: 'Klassisch', normal: 500, fett: 900 },
  { id: 'orbitron', name: 'Zukunft', normal: 500, fett: 900 },
  { id: 'pirata-one', name: 'Altdeutsch', normal: 400 },
];
const geladen = new Map();
const familie = (id, g) => `dts-${id}-${g}`;
// Lädt eine Schrift (nur beim ersten Mal) und gibt ihren Namen für CSS/Canvas zurück
export function ladeArt(id, fett = false) {
  const a = ARTEN.find((x) => x.id === id) || ARTEN[0];
  const g = (fett && a.fett) || a.normal;
  const name = familie(a.id, g);
  if (!geladen.has(name)) {
    const f = new FontFace(name, `url(${new URL(`schriftart-${a.id}-${g}.woff2`, import.meta.url)}) format("woff2")`);
    const p = f.load().then((x) => { document.fonts.add(x); return name; });
    p.catch(() => geladen.delete(name)); // beim nächsten Antippen nochmals versuchen
    geladen.set(name, p);
  }
  return geladen.get(name);
}
const hell = (c) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
const nah = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < 170;
export const rgb = (hex) => [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16));

// stil = { art, fett, kursiv, rand, farbe: '#rrggbb' }, grund = Shirtfarbe [r, g, b]
// → { bild, rand } (rand = Breite der Kontur in Pixeln, sie zählt nicht zur Schriftgrösse)
export async function setzeText(text, stil, grund) {
  const art = ARTEN.find((a) => a.id === stil.art) || ARTEN[0];
  const name = await ladeArt(art.id, stil.fett);
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d', { willReadFrequently: true });
  let fs = 360;
  const font = () => `${fs}px "${name}", "Arial Black", Arial, sans-serif`;
  ctx.font = font();
  fs = Math.floor(Math.min(fs, (fs * 2400) / Math.max(1, ctx.measureText(text).width)));
  ctx.font = font();
  const m = ctx.measureText(text);
  const farbe = rgb(stil.farbe);
  const dick = stil.fett && !art.fett ? fs * 0.045 : 0;
  // Farbe fast wie das Shirt: ohne Kontur wäre die Schrift unsichtbar
  const kontur = stil.rand || nah(farbe, grund) ? Math.round(fs * 0.055) : 0;
  const luft = Math.ceil(dick + kontur + 6);
  const schraeg = stil.kursiv ? 0.2 : 0;
  const auf = m.actualBoundingBoxAscent;
  const ab = m.actualBoundingBoxDescent;
  const li = m.actualBoundingBoxLeft;
  const re = m.actualBoundingBoxRight;
  c.width = Math.ceil(li + re + schraeg * (auf + Math.max(0, ab))) + 2 * luft;
  c.height = Math.ceil(auf + ab) + 2 * luft;
  ctx.font = font();
  ctx.lineJoin = 'round';
  ctx.setTransform(1, 0, -schraeg, 1, luft + li + schraeg * Math.max(0, ab), luft + auf);
  if (kontur) {
    ctx.lineWidth = 2 * (kontur + dick / 2);
    ctx.strokeStyle = hell(farbe) > 128 ? '#101010' : '#ffffff';
    ctx.strokeText(text, 0, 0);
  }
  ctx.fillStyle = stil.farbe;
  if (dick) { ctx.lineWidth = dick; ctx.strokeStyle = stil.farbe; ctx.strokeText(text, 0, 0); }
  ctx.fillText(text, 0, 0);
  return { bild: c, rand: luft - dick / 2 };
}
