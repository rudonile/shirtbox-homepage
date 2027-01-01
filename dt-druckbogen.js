// Druckbogen-PDF (wie der „Löwen-Bogen“ von shirtbox.ch):
//   EINE Seite in Originalgrösse (1:1, Höhe 100 cm wie das Hersteller-PDF), alle Schnittteile nebeneinander,
//   über jedem Teil eine kleine Beschriftung, oben eine Kopfzeile mit allen Angaben,
//   Schnittlinie als Sonderfarbe „CutContour“ (Magenta, 0.5 pt) für den Schneideplotter,
//   Druckbild bis BLEED mm über die Schnittlinie (Beschnitt).
// Alle Masse in mm. Der PDF-Schreiber ist bewusst klein und ohne Bibliothek (Sonderfarbe kann jsPDF nicht).

import { zlibSync } from 'fflate';

// Beschriftung der Schnittteile auf dem Druckbogen: Englisch (für die Druckerei)
export const TEIL_EN = {
  'Vorderteil': 'Front', 'Vorderteil (Referenz)': 'Front (reference)', 'Vorderteil links (Reissverschluss)': 'Front left (zipper)', 'Vorderteil rechts (Reissverschluss)': 'Front right (zipper)',
  'Rückenteil': 'Back', 'Rueckenteil': 'Back', 'Ärmel links': 'Left sleeve', 'Ärmel rechts': 'Right sleeve', 'Aermel links': 'Left sleeve', 'Aermel rechts': 'Right sleeve',
  'Halsbündchen': 'Neckband', 'Kragen': 'Collar', 'Kragen aussen': 'Collar outside', 'Kragen innen': 'Collar inside', 'Kragen Oberseite': 'Collar top', 'Kragen Unterseite': 'Collar underside',
  'Stehkragen': 'Stand collar', 'Stehkragen aussen': 'Stand collar outside', 'Stehkragen innen': 'Stand collar inside',
  'Kapuze links': 'Hood left', 'Kapuze rechts': 'Hood right', 'Kängurutasche': 'Kangaroo pocket', 'Hüftbund': 'Waistband', 'Bündchen links': 'Left cuff', 'Bündchen rechts': 'Right cuff'
};

export const SHEET = { hoehe: 1000, rand: 30, abstand: 25, label: 16, schnittlinie: 0.5 };
const PT = 72 / 25.4;
const f2 = (v) => (Math.round(v * 100) / 100).toFixed(2);

// PDF-Text (WinAnsi ≈ Latin-1), Klammern und Backslash maskiert
export function latin(s) {
  return String(s)
    .replace(/[–—]/g, '-')
    .replace(/[„“”]/g, '"')
    .replace(/[^\x20-\xff]/g, '?')
    .replace(/([\\()])/g, '\\$1');
}

// Teile spaltenweise auf den Bogen legen (grösste zuerst), Höhe 100 cm, Breite nach Bedarf.
// items: [{ w, h }] in mm (h ohne Beschriftung) → [{ x, y }] linke obere Ecke des Bildes
export function lege(items, s = SHEET) {
  const list = items.map((it, i) => ({ i, w: it.w, h: it.h + s.label })).sort((a, b) => b.h - a.h);
  const hoehe = Math.max(s.hoehe - 2 * s.rand, ...list.map((it) => it.h));
  const cols = [];
  for (const it of list) {
    let best = null;
    let cost = it.w;
    for (const c of cols) {
      if (c.y + it.h > hoehe + 1e-6) continue;
      const k = Math.max(0, it.w - c.w);
      if (k < cost) [cost, best] = [k, c];
    }
    if (!best) cols.push((best = { y: 0, w: 0, items: [] }));
    best.w = Math.max(best.w, it.w);
    it.y = s.rand + best.y;
    best.y += it.h + s.abstand;
    best.items.push(it);
  }
  let cx = s.rand;
  for (const c of cols) {
    for (const it of c.items) it.x = cx + (c.w - it.w) / 2;
    cx += c.w + s.abstand;
  }
  const pos = [];
  for (const it of list) pos[it.i] = { x: it.x, y: it.y + s.label, labelX: it.x, labelY: it.y + s.label * 0.7 };
  return {
    breite: Math.ceil(cols.length ? cx - s.abstand + s.rand : 2 * s.rand),
    hoehe: Math.max(s.hoehe, Math.ceil(hoehe + 2 * s.rand)),
    pos,
  };
}

// teile: [{ name, w, h, cut:[[x,y]..], bleed:[[x,y]..], jpg: Uint8Array, px: [breite, höhe] }]
//        cut/bleed relativ zur linken oberen Ecke des Bildes (mm)
export function druckbogenPdf({ teile, kopf, kurz, groesse, titel, thema }) {
  const lage = lege(teile.map((t) => ({ w: t.w, h: t.h })));
  const W = lage.breite * PT;
  const H = lage.hoehe * PT;
  const X = (x) => f2(x * PT);
  const Y = (y) => f2(H - y * PT);
  const path = (pts, dx, dy) => pts.map(([x, y], i) => `${X(x + dx)} ${Y(y + dy)} ${i ? 'l' : 'm'}`).join('\n') + '\nh';
  const kopfText = kopf.replace('{BREITE}', Math.round(lage.breite / 10)).replace('{HOEHE}', Math.round(lage.hoehe / 10));
  const out = [];
  teile.forEach((t, i) => {
    const p = lage.pos[i];
    out.push('q', path(t.bleed, p.x, p.y), 'W n', `q ${f2(t.w * PT)} 0 0 ${f2(t.h * PT)} ${X(p.x)} ${Y(p.y + t.h)} cm /Im${i} Do Q`, 'Q');
    out.push(`q /CS0 CS 1 SCN ${f2(SHEET.schnittlinie)} w 1 j`, path(t.cut, p.x, p.y), 'S Q');
    out.push(`BT /F1 30 Tf 0 g ${X(p.labelX)} ${Y(p.labelY)} Td (${latin(`${kurz} · ${TEIL_EN[t.name] || t.name} · ${groesse}`)}) Tj ET`);
  });
  out.push(`BT /F1 34 Tf 0 g ${X(SHEET.rand)} ${f2(H - 16 * PT)} Td (${latin(kopfText)}) Tj ET`);
  const content = zlibSync(Uint8Array.from(out.join('\n'), (c) => c.charCodeAt(0) & 255), { level: 6 });

  // Objekte: 1 Katalog, 2 Seiten, 3 Schrift, 4 Info, 5 Seite, 6 Inhalt, 7.. Bilder
  const imgId = (i) => 7 + i;
  const body = {
    1: '<< /Type /Catalog /Pages 2 0 R >>',
    2: '<< /Type /Pages /Kids [5 0 R] /Count 1 >>',
    3: '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    4: `<< /Title (${latin(titel)}) /Subject (${latin(thema)}) /Creator (ShirtBOX Druckbogen) /Producer (ShirtBOX) >>`,
    5: `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${f2(W)} ${f2(H)}] /TrimBox [0 0 ${f2(W)} ${f2(H)}] /Resources << /Font << /F1 3 0 R >> /XObject << ${teile.map((_, i) => `/Im${i} ${imgId(i)} 0 R`).join(' ')} >> /ColorSpace << /CS0 [/Separation /CutContour /DeviceCMYK << /FunctionType 2 /Domain [0 1] /C0 [0 0 0 0] /C1 [0 1 0 0] /N 1 >>] >> >> /Contents 6 0 R >>`,
    6: `<< /Length ${content.length} /Filter /FlateDecode >>`,
  };
  const streams = { 6: content };
  teile.forEach((t, i) => {
    body[imgId(i)] = `<< /Type /XObject /Subtype /Image /Width ${t.px[0]} /Height ${t.px[1]} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Interpolate true /Filter /DCTDecode /Length ${t.jpg.length} >>`;
    streams[imgId(i)] = t.jpg;
  });
  const n = 6 + teile.length;
  const parts = [];
  const offsets = [];
  let len = 0;
  const push = (b) => {
    const u = typeof b === 'string' ? Uint8Array.from(b, (c) => c.charCodeAt(0) & 255) : b;
    parts.push(u);
    len += u.length;
  };
  push('%PDF-1.6\n%\xe2\xe3\xcf\xd3\n');
  for (let id = 1; id <= n; id++) {
    offsets[id] = len;
    push(`${id} 0 obj\n${body[id]}\n`);
    if (streams[id]) {
      push('stream\n');
      push(streams[id]);
      push('\nendstream\n');
    }
    push('endobj\n');
  }
  const xref = len;
  push(`xref\n0 ${n + 1}\n0000000000 65535 f \n${offsets.slice(1).map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('')}`);
  push(`trailer\n<< /Size ${n + 1} /Root 1 0 R /Info 4 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const bytes = new Uint8Array(len);
  let o = 0;
  for (const p of parts) {
    bytes.set(p, o);
    o += p.length;
  }
  return { bytes, breite: lage.breite, hoehe: lage.hoehe };
}

// Unscharf maskieren: macht Kanten nach dem Hochrechnen wieder knackig (Box-Weichzeichner, getrennt nach x/y).
export function schaerfen(img, w, h, radius = 3, menge = 0.7) {
  const d = img.data;
  const n = w * h;
  const tmp = new Uint16Array(n);
  const blur = new Uint8ClampedArray(n);
  const r = Math.max(1, Math.round(radius));
  const k = 2 * r + 1;
  for (let ch = 0; ch < 3; ch++) {
    for (let y = 0; y < h; y++) {
      const row = y * w;
      let s = 0;
      for (let x = -r; x <= r; x++) s += d[(row + Math.min(w - 1, Math.max(0, x))) * 4 + ch];
      for (let x = 0; x < w; x++) {
        tmp[row + x] = s;
        s += d[(row + Math.min(w - 1, x + r + 1)) * 4 + ch] - d[(row + Math.max(0, x - r)) * 4 + ch];
      }
    }
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let y = -r; y <= r; y++) s += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
      for (let y = 0; y < h; y++) {
        blur[y * w + x] = s / (k * k);
        s += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
      }
    }
    for (let p = 0; p < n; p++) {
      const i = p * 4 + ch;
      const v = d[i] + (d[i] - blur[p]) * menge;
      d[i] = v < 0 ? 0 : v > 255 ? 255 : v;
    }
  }
  return img;
}
