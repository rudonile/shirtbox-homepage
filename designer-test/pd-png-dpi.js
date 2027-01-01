// Schreibt die Auflösung (dpi) in eine PNG-Datei (pHYs-Chunk), damit
// Druck- und Grafikprogramme das Bild automatisch in Originalgrösse (1:1) öffnen.

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const SIG = [137, 80, 78, 71, 13, 10, 26, 10];

export function readChunks(png) {
  const dv = new DataView(png.buffer, png.byteOffset, png.byteLength);
  for (let i = 0; i < 8; i++) if (png[i] !== SIG[i]) throw new Error('Keine PNG-Datei');
  const chunks = [];
  let off = 8;
  while (off < png.length) {
    const len = dv.getUint32(off);
    const type = String.fromCharCode(...png.subarray(off + 4, off + 8));
    chunks.push({ type, off, len, data: png.subarray(off + 8, off + 8 + len) });
    off += 12 + len;
  }
  return chunks;
}

export function setPngDpi(png, dpi) {
  const ppm = Math.round(dpi / 0.0254);
  const chunks = readChunks(png).filter((c) => c.type !== 'pHYs');
  const ihdr = chunks[0];
  const phys = new Uint8Array(21);
  const dv = new DataView(phys.buffer);
  dv.setUint32(0, 9);
  phys.set([112, 72, 89, 115], 4); // "pHYs"
  dv.setUint32(8, ppm);
  dv.setUint32(12, ppm);
  phys[16] = 1; // Einheit: Meter
  dv.setUint32(17, crc32(phys.subarray(4, 17)));
  const parts = [png.subarray(0, 8), png.subarray(ihdr.off, ihdr.off + 12 + ihdr.len), phys];
  for (const c of chunks.slice(1)) parts.push(png.subarray(c.off, c.off + 12 + c.len));
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

export function getPngInfo(png) {
  const chunks = readChunks(png);
  const dv = new DataView(chunks[0].data.buffer, chunks[0].data.byteOffset, 8);
  const info = { width: dv.getUint32(0), height: dv.getUint32(4), dpi: null };
  const p = chunks.find((c) => c.type === 'pHYs');
  if (p) {
    const pd = new DataView(p.data.buffer, p.data.byteOffset, 9);
    if (pd.getUint8(8) === 1) info.dpi = Math.round(pd.getUint32(0) * 0.0254);
  }
  return info;
}
