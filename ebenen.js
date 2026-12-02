// ShirtBOX R11 – Design in EBENEN statt als Foto.
//
// Ein Design besteht aus: Stofffarbe, optionalem Allover-Muster (Vektorformen) und einzelnen Motiven
// (Vektorform, Schriftzug, KI-Motiv mit transparentem Hintergrund, Kundenfoto). Jedes Motiv hat eine feste
// Position in Zentimetern auf dem Schnittteil (Grösse M). Daraus entsteht BEIDES:
//   - die Shirt-Vorschau im Designer: die flachen Schnittteile werden auf die leere Shirt-Vorlage gelegt
//     (gleiche Messpunkte wie in der Druckvorbereitung) und mit den Falten/Schatten der Vorlage schattiert;
//   - das Schnittmuster-PDF (druckvorbereitung.js): dieselben Schnittteile flach, in Originalgrösse.
// Vorschau und Druck kommen also aus denselben Daten – was der Kunde sieht, wird gedruckt.
(() => {
  'use strict';
  const S = window.ShirtboxSchnitt;
  if (!S) { console.error('ebenen.js: schnittmuster-daten.js fehlt'); return; }
  const PR = () => { const p = window.ShirtboxPrint; if (!p) throw Error('druckvorbereitung.js fehlt'); return p; };
  const NAHT = S.PARAMETER.nahtzugabe;

  // ---------------------------------------------------------------- Hilfen
  const bbox = pts => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const [x, y] of pts) { if (x < a) a = x; if (y < b) b = y; if (x > c) c = x; if (y > d) d = y; } return [a, b, c, d]; };
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const zahl = (v, d) => Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : d;
  const hex = (v, d) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v.trim()) ? v.trim().toLowerCase() : d;
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  function canvas(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
  const toBlob = (c, type = 'image/png', q) => new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(Error('Bild konnte nicht erzeugt werden')), type, q));
  // Senkrechte Schnitte einer Kontur bei Höhe y (für Breiten und die Kapuzen-Mittelnaht).
  function xBei(pts, y) { const xs = []; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; if ((a[1] - y) * (b[1] - y) <= 0 && a[1] !== b[1]) xs.push(a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1])); } return xs.length ? [Math.min(...xs), Math.max(...xs)] : null; }
  function yOben(pts, x) { const ys = []; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; if ((a[0] - x) * (b[0] - x) <= 0 && a[0] !== b[0]) ys.push(a[1] + (x - a[0]) * (b[1] - a[1]) / (b[0] - a[0])); } return ys.length ? Math.min(...ys) : bbox(pts)[1]; }

  // ---------------------------------------------------------------- Formen (Vektor)
  // Jede Form ist auf ihren Rahmen [-0.5, 0.5]² normiert; "seite" = natürliches Verhältnis Höhe/Breite.
  const FORMEN = ['stern', 'stern6', 'kreis', 'ring', 'herz', 'raute', 'dreieck', 'quadrat', 'balken'];
  const EINHEIT = {};
  function stern(n, innen) { const p = []; for (let i = 0; i < 2 * n; i++) { const a = -Math.PI / 2 + i * Math.PI / n, r = i % 2 ? innen : 1; p.push([Math.cos(a) * r, Math.sin(a) * r]); } return p; }
  const kreis = (r, n = 72) => Array.from({length: n}, (_, i) => [Math.cos(i / n * 2 * Math.PI) * r, Math.sin(i / n * 2 * Math.PI) * r]);
  function einheit(form) {
    if (EINHEIT[form]) return EINHEIT[form];
    let polys;
    switch (form) {
      case 'stern6': polys = [stern(6, 0.57735)]; break;
      case 'kreis': polys = [kreis(1)]; break;
      case 'ring': polys = [kreis(1), kreis(0.62)]; break;
      case 'herz': polys = [Array.from({length: 120}, (_, i) => { const t = i / 120 * 2 * Math.PI; return [16 * Math.sin(t) ** 3, -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))]; })]; break;
      case 'raute': polys = [[[0, -1], [0.66, 0], [0, 1], [-0.66, 0]]]; break;
      case 'dreieck': polys = [[[0, -1], [0.866, 0.5], [-0.866, 0.5]]]; break;
      case 'quadrat': case 'balken': polys = [[[-1, -1], [1, -1], [1, 1], [-1, 1]]]; break;
      default: polys = [stern(5, 0.381966)];
    }
    const b = bbox(polys.flat()), w = b[2] - b[0], h = b[3] - b[1], cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
    return (EINHEIT[form] = {polys: polys.map(p => p.map(([x, y]) => [(x - cx) / w, (y - cy) / h])), seite: h / w});
  }
  // Form in Breite w / Höhe h, gedreht um rot (Grad, im Uhrzeigersinn), Mitte (cx, cy).
  function formPolys(form, cx, cy, w, h, rot) {
    const e = einheit(FORMEN.includes(form) ? form : 'stern'), a = (rot || 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    return e.polys.map(p => p.map(([x, y]) => { const X = x * w, Y = y * h; return [cx + X * c - Y * s, cy + X * s + Y * c]; }));
  }

  // ---------------------------------------------------------------- Zonen und Schnittteile
  // vorne: Vorderteil (auch Tasche, Reissverschluss-Hälften) · hinten · aermelL/aermelR (Träger) · kapuze (beide Hälften)
  const ZONE_VON = {front: 'vorne', frontRef: 'vorne', frontL: 'vorne', frontR: 'vorne', pocket: 'vorne', back: 'hinten',
    sleeveL: 'aermelL', sleeveR: 'aermelR', hoodL: 'kapuze', hoodR: 'kapuze', neck: 'kragen', collar: 'kragen', collar2: 'kragen', cuffL: 'bund', cuffR: 'bund', band: 'bund'};
  const zoneVon = id => ZONE_VON[id] || 'kragen';
  // R12: Kragen mit Motiven (nur Polo-Kragen Oberseite und Zip-Stehkragen). sichtbar = Höhe, die man am Shirt sieht (cm).
  // Polo: der Umschlag (oberer Teil der Kragen-Oberseite). Zip: Stehkragen gefaltet, sichtbar = untere Hälfte (Annahme: an der Aussenseite angenäht).
  const KRAGEN = {polo: {sichtbar: 5, start: 'oben'}, zip: {sichtbar: 3.5, start: 'mitte'}};

  // Rahmen eines (gradierten) Teils: Bezugsmitte cx, Oberkante top, Skalierung gegenüber Grösse M.
  function rahmenVon(t) { return t.rahmen || (() => { const b = t.artBox || bbox(t.pts); return {cx: (b[0] + b[2]) / 2, top: b[1], sx: 1, sy: 1}; })(); }

  // Abbildung Zonen-Koordinaten (cm in Grösse M; x ab Mittellinie, + = rechts im Bild; y ab Oberkante) -> Teil-Koordinaten.
  function zonenAbbildung(teil, alle) {
    const zone = zoneVon(teil.id), by = id => alle.find(t => t.id === id);
    if (zone === 'kapuze') {
      const r = rahmenVon(teil), links = teil.id === 'hoodL', s = Math.sqrt(r.sx * r.sy);
      // Mittelnaht: bei der linken Hälfte die rechte Kante, bei der rechten die linke Kante; Nählinie 1 cm innen.
      return {zone, s, map: (zx, zy) => { const y = r.top + zy * r.sy, k = xBei(teil.pts, y) || [r.cx, r.cx];
        return links ? [k[1] - NAHT - zx * r.sx, y] : [k[0] + NAHT + zx * r.sx, y]; }};
    }
    if (zone === 'kragen' && teil.id === 'collar') {
      // R12: Kragenmotive. x = entlang des Kragens ab hinterer Mitte (Kragenenden = vorne), y ab Oberkante des sichtbaren Teils.
      const r = rahmenVon(teil), b = bbox(teil.pts), s = Math.sqrt(r.sx * r.sy), k = KRAGEN[alle.some(t => t.id === 'collar2') ? 'polo' : 'zip'];
      const y0 = k?.start === 'mitte' ? (b[1] + b[3]) / 2 : b[1] + NAHT;
      return {zone, s, kragen: true, map: (zx, zy) => [(b[0] + b[2]) / 2 + zx * r.sx, y0 + zy * r.sy]};
    }
    const ref = zone === 'vorne' ? (by('frontRef') || by('front')) : teil;
    const r = rahmenVon(ref), shift = zone === 'vorne' ? (teil.artShift || 0) : 0, s = Math.sqrt(r.sx * r.sy);
    return {zone, s, map: (zx, zy) => [r.cx + zx * r.sx - shift, r.top + zy * r.sy]};
  }

  // Masse der Zonen in Grösse M (für die Planungs-KI und zum Begrenzen der Positionen).
  function zonen(modell) {
    const teile = S.TEILE[modell]; if (!teile) throw Error('Kein Schnitt für ' + modell);
    const by = id => teile.find(t => t.id === id), out = {};
    const rumpf = (t, name) => { const b = bbox(t.pts), cx = (b[0] + b[2]) / 2, breiten = {};
      for (const y of [10, 20, 30, 45, 60]) { const k = xBei(t.pts, b[1] + y); if (k) breiten[y] = +(k[1] - k[0] - 2 * NAHT).toFixed(0); }
      return {name, breite: +(b[2] - b[0] - 2 * NAHT).toFixed(0), hoehe: +(b[3] - b[1] - NAHT).toFixed(0), hals: +(yOben(t.pts, cx) - b[1]).toFixed(0), breiten}; };
    out.vorne = rumpf(by('frontRef') || by('front'), 'Vorderseite');
    out.hinten = rumpf(by('back'), 'Rückseite');
    const sl = by('sleeveL'), bs = bbox(sl.pts);
    out.aermel = {name: 'Ärmel', breite: +(bs[2] - bs[0] - 2 * NAHT).toFixed(0), hoehe: +(bs[3] - bs[1] - NAHT).toFixed(0)};
    if (by('band') || by('cuffL')) out.bund = {name: 'Bündchen/Hüftbund'};
    const kr = by('collar'); if (kr && KRAGEN[modell]) { const bk = bbox(kr.pts); out.kragen = {name: modell === 'zip' ? 'Stehkragen' : 'Kragen', breite: +(bk[2] - bk[0] - 2 * NAHT).toFixed(0), hoehe: KRAGEN[modell].sichtbar}; }
    const h = by('hoodL'); if (h) { const bh = bbox(h.pts); out.kapuze = {name: 'Kapuze', breite: +(bh[2] - bh[0] - NAHT).toFixed(0), hoehe: +(bh[3] - bh[1]).toFixed(0)}; }
    return out;
  }
  function zonenText(modell) {
    const z = zonen(modell), L = [];
    for (const k of ['vorne', 'hinten']) { const v = z[k];
      L.push(`${k}: ${v.name}, ${v.breite} cm breit, ${v.hoehe} cm hoch. Halsausschnitt in der Mitte bis y≈${v.hals} cm. Nutzbare Breite bei y=10/20/30/45/60: ${Object.values(v.breiten).join('/')} cm. Brustmotiv typischerweise y=${v.hals + 8}–${v.hals + 25}.`); }
    L.push(`aermel (=beide Ärmel gespiegelt) bzw. aermelL/aermelR (linker/rechter Ärmel des Trägers): Ärmelteil ${z.aermel.breite} cm breit, ${z.aermel.hoehe} cm hoch, y=0 an der Schulter (Ärmelkugel oben), y=${z.aermel.hoehe} am Ärmelsaum. x=0 ist die Oberarm-Aussenseite (Falzlinie oben am Arm), x<0 = vordere Ärmelhälfte (in der Vorderansicht sichtbar), x>0 = hintere Hälfte (Rückansicht). Ein Ärmelmotiv, das man von vorne voll sieht, liegt bei x≈-${Math.round(z.aermel.breite / 5)}; bei x=0 sitzt es mittig aussen am Arm (vorne und hinten je halb sichtbar). Ärmelmotive y≈6–${Math.min(z.aermel.hoehe - 4, 22)}.`);
    if (z.kragen) L.push(`kragen: ${z.kragen.name} als Streifen, ${z.kragen.breite} cm lang, sichtbare Höhe ${z.kragen.hoehe} cm. x = Abstand entlang des Kragens ab hinterer Mitte (x=0: hinten mittig im Nacken; x=±${Math.round(z.kragen.breite / 2 - 3)}: vorne an den Kragenenden${modell === 'polo' ? ' bzw. Kragenspitzen' : ' neben dem Reissverschluss'}; + = rechts in der Vorderansicht), y ab Oberkante des sichtbaren Kragens (Mitte y≈${z.kragen.hoehe / 2}). Kragenmotive klein (2–${Math.round(z.kragen.hoehe * 0.8)} cm).`);
    if (z.kapuze) L.push(`kapuze: zwei Hälften, x = Abstand von der hinteren Mittelnaht (x=0: Motiv sitzt mittig hinten auf der Kapuze über der Naht), y ab Kapuzenoberkante, Kapuze ${z.kapuze.hoehe} cm hoch.`);
    return L.join('\n');
  }

  // ---------------------------------------------------------------- Zeichenliste eines Schnittteils
  // Liste in Teil-Koordinaten (cm, y nach unten): {t:'flaeche', farbe} · {t:'form', polys, farbe, alpha} · {t:'bild', key, cx, cy, w, h, rot, alpha}
  function zeichenliste(eb, teil, alle, box) {
    const za = zonenAbbildung(teil, alle), zone = za.zone, liste = [];
    const grund = zone === 'kragen' ? (eb.kragenfarbe || eb.grund) : zone === 'bund' ? (eb.buendchenfarbe || eb.grund) : eb.grund;
    liste.push({t: 'flaeche', farbe: grund});
    // R12: Stoff als Bild-Kachel (z. B. Tarn-/Ornamentstoff) – nahtlos über alle Teile, im echten Massstab (cm),
    // an der Mittellinie ausgerichtet. Bündchen/Hüftbund mit eigener Borte statt Stoff, falls vorhanden.
    const st = eb.stoff, bo = eb.borte;
    if (zone === 'bund' && bo?.bild) {
      const b = bbox(teil.pts), H = b[3] - b[1] - 2 * NAHT, h = H / 2, w = h * bo.verh, cx = (b[0] + b[2]) / 2;
      const n = Math.ceil((b[2] - b[0]) / w / 2) + 1;
      for (let i = -n; i <= n; i++) for (const unten of [false, true]) {
        const yc = unten ? b[1] + NAHT + h * 1.5 : b[1] + NAHT + h / 2;
        liste.push({t: 'bild', key: bo.bild, cx: cx + i * w, cy: yc, w: w + 0.03, h: h + (unten ? 0.03 : 0.03) + (i === 0 ? 0 : 0), rot: unten ? 180 : 0, alpha: 1});
      }
      // Beschnitt oben/unten mit Stoff auffüllen, falls die Borte nicht ganz reicht.
    } else if (st?.bild) {
      const g = st.groesse * za.s, gh = g * st.verh, [ax, ay] = za.map(0, 0);
      const i0 = Math.floor((box[0] - ax) / g) - 1, i1 = Math.ceil((box[2] - ax) / g) + 1, j0 = Math.floor((box[1] - ay) / gh) - 1, j1 = Math.ceil((box[3] - ay) / gh) + 1;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) liste.push({t: 'bild', key: st.bild, cx: ax + i * g, cy: ay + gh / 2 + j * gh, w: g + 0.03, h: gh + 0.03, rot: 0, alpha: 1});
    }
    const m = eb.muster;
    if (m && !(m.nurRumpf && (zone === 'kragen' || zone === 'bund'))) {
      // Raster am Teil ausgerichtet: eine Musterform liegt auf der Mittellinie, Reihen ab Oberkante.
      const s = za.s, a = Math.max(1, m.abstand * s), g = m.groesse * s, e = einheit(m.form), gw = g, gh = g * e.seite;
      const [ax, ay] = zone === 'kapuze' ? za.map(0, 0) : za.map(0, 0), polys = [];
      const j0 = Math.floor((box[1] - ay) / a) - 1, j1 = Math.ceil((box[3] - ay) / a) + 1;
      for (let j = j0; j <= j1; j++) {
        const y = ay + a / 2 + j * a, off = m.versatz && (j & 1) ? a / 2 : 0;
        const i0 = Math.floor((box[0] - ax - off) / a) - 1, i1 = Math.ceil((box[2] - ax - off) / a) + 1;
        for (let i = i0; i <= i1; i++) polys.push(...formPolys(m.form, ax + off + i * a, y, gw, gh, m.drehung));
      }
      liste.push({t: 'form', polys, farbe: m.farbe, alpha: m.deckkraft});
    }
    if (zone === 'bund' || (zone === 'kragen' && !za.kragen)) return liste;
    for (const mo of eb.motive) {
      if (mo.zone !== zone) continue;
      const [cx, cy] = za.map(mo.x, mo.y), w = mo.b * za.s, h = mo.h * za.s;
      if (mo.art === 'form') liste.push({t: 'form', polys: formPolys(mo.form, cx, cy, w, h, mo.drehung), farbe: mo.farbe, alpha: 1, motiv: true});
      else liste.push({t: 'bild', key: mo.bild, cx, cy, w, h, rot: mo.drehung || 0, alpha: 1, motiv: true});
    }
    return liste;
  }

  // Zeichenliste auf ein Canvas (Massstab D Pixel pro cm, Ausschnitt box), geclippt auf die Kontur clip.
  function zeichne(ctx, liste, bilder, box, D, clip, matrix) {
    ctx.save(); ctx.setTransform(matrix || new DOMMatrix([D, 0, 0, D, -box[0] * D, -box[1] * D]));
    if (clip) { ctx.beginPath(); clip.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath(); ctx.clip(); }
    for (const p of liste) {
      ctx.globalAlpha = p.alpha ?? 1;
      if (p.t === 'flaeche') { ctx.fillStyle = p.farbe; ctx.fillRect(box[0] - 1, box[1] - 1, box[2] - box[0] + 2, box[3] - box[1] + 2); }
      else if (p.t === 'form') { ctx.fillStyle = p.farbe; ctx.beginPath(); for (const poly of p.polys) { poly.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); ctx.closePath(); } ctx.fill('evenodd'); }
      else if (p.t === 'bild') { const img = bilder.get(p.key); if (!img) continue; ctx.save(); ctx.translate(p.cx, p.cy); ctx.rotate(p.rot * Math.PI / 180); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(img, -p.w / 2, -p.h / 2, p.w, p.h); ctx.restore(); }
    }
    ctx.restore();
  }

  // Bilder eines Designs dekodieren (Cache je Blob).
  const CACHE = new WeakMap();
  async function bilderVon(eb) {
    const map = new Map();
    for (const [k, blob] of Object.entries(eb.bilder || {})) {
      if (!(blob instanceof Blob)) continue;
      let bmp = CACHE.get(blob); if (!bmp) { bmp = await createImageBitmap(blob); CACHE.set(blob, bmp); }
      map.set(k, bmp);
    }
    return map;
  }

  // ---------------------------------------------------------------- Shirt-Vorschau aus den Schnittteilen
  // Die Vorschau wird aus den echten Schnittteilen (Grösse M) zusammengesetzt – wie ein flach gelegtes Shirt:
  // Vorderteil, Ärmel (vordere Hälfte, an Schulter und Achsel angesetzt), Kragen/Bündchen, Kapuze.
  // Dadurch stimmen Grösse und Lage jedes Motivs relativ zum Shirt exakt mit dem Schnittmuster überein.
  const VERSATZ = (pts, d) => PR().versatz(pts, d);
  const median = a => { const b = a.slice().sort((x, y) => x - y); return b[b.length >> 1]; };
  function koerper(t) {
    const pts = t.pts, b = bbox(pts), cx = (b[0] + b[2]) / 2, h = b[3] - b[1];
    const L = pts.filter(p => p[0] < cx), R = pts.filter(p => p[0] > cx);
    const hoch = arr => arr.reduce((a, p) => p[1] < a[1] ? p : a);
    const hps = [hoch(L), hoch(R)];
    const sh = hps.map((q, i) => (i ? R : L).filter(p => p[1] < q[1] + 9).reduce((a, p) => Math.abs(p[0] - cx) > Math.abs(a[0] - cx) ? p : a));
    const zeilen = []; for (let f = 0.6; f <= 0.9; f += 0.02) { const k = xBei(pts, b[1] + f * h); if (k) zeilen.push(k); }
    const seite = [median(zeilen.map(k => k[0])), median(zeilen.map(k => k[1]))];
    const ax = [null, null];
    for (let y = Math.max(sh[0][1], sh[1][1]) + 1; y < b[1] + 0.8 * h; y += 0.1) { const k = xBei(pts, y); if (!k) continue;
      if (!ax[0] && k[0] <= seite[0] + 0.3) ax[0] = [k[0], y]; if (!ax[1] && k[1] >= seite[1] - 0.3) ax[1] = [k[1], y]; if (ax[0] && ax[1]) break; }
    const hals = yOben(pts, cx);
    // Halsausschnitt als Linienzug: Konturstück zwischen den beiden Halspunkten, das durch die Halsmitte läuft.
    const iL = pts.indexOf(hps[0]), iR = pts.indexOf(hps[1]), n = pts.length, weg = (i, j, s) => { const o = [pts[i]]; let k = i; while (k !== j) { k = (k + s + n) % n; o.push(pts[k]); } return o; };
    const w1 = weg(iL, iR, 1), w2 = weg(iL, iR, -1), ausschnitt = Math.max(...w1.map(p => p[1])) < Math.max(...w2.map(p => p[1])) ? w1 : w2;
    return {pts, b, cx, hps, sh, ax: ax.map((v, i) => v || [seite[i], b[1] + 0.3 * h]), hals, ausschnitt, hpsY: (hps[0][1] + hps[1][1]) / 2};
  }
  function aermelGeo(t) {
    const pts = t.pts, b = bbox(pts), C0 = pts.reduce((a, p) => p[1] < a[1] ? p : a);
    const low = pts.filter(p => p[1] > b[3] - 0.6);
    return {pts, b, C0, UL: pts.reduce((a, p) => p[0] < a[0] ? p : a), UR: pts.reduce((a, p) => p[0] > a[0] ? p : a),
      HL: low.reduce((a, p) => p[0] < a[0] ? p : a), HR: low.reduce((a, p) => p[0] > a[0] ? p : a)};
  }
  // Ärmel an Schulterspitze S ansetzen; Winkel so, dass die Ärmel-Unterkante durch den Achselpunkt A läuft.
  // rechts = Ärmel rechts im Bild. Zeigt die Ärmelhälfte links (x < Mitte) bzw. rechts der Ärmelmitte.
  function aermelLage(g, S, A, rechts, haelfteLinks) {
    const mat = th => { const c = Math.cos(th), s = Math.sin(th), col2 = rechts ? [c, s] : [-c, s], col1 = rechts ? [s, -c] : [s, c];
      return [col1[0], col1[1], col2[0], col2[1], S[0] - g.C0[0] * col1[0] - g.C0[1] * col2[0], S[1] - g.C0[0] * col1[1] - g.C0[1] * col2[1]]; };
    const ap = (m, p) => [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5]];
    const kante = haelfteLinks ? [g.UL, g.HL] : [g.UR, g.HR];
    const abst = th => { const m = mat(th), P1 = ap(m, kante[0]), P2 = ap(m, kante[1]); return (P2[0] - P1[0]) * (A[1] - P1[1]) - (P2[1] - P1[1]) * (A[0] - P1[0]); };
    let best = null, prev = null;
    for (let d = 2; d <= 88; d += 1) { const th = d * Math.PI / 180, v = abst(th);
      if (prev && Math.sign(v) !== Math.sign(prev.v)) { let lo = prev.th, hi = th; for (let k = 0; k < 30; k++) { const mid = (lo + hi) / 2; if (Math.sign(abst(mid)) === Math.sign(abst(lo))) lo = mid; else hi = mid; } best = (lo + hi) / 2; break; }
      prev = {th, v}; }
    if (best == null) best = 20 * Math.PI / 180;
    return mat(best);
  }

  // Polygon an der senkrechten Linie x = cx abschneiden (Sutherland-Hodgman), links oder rechts behalten.
  function halbClip(pts, cx, links) {
    const innen = p => links ? p[0] <= cx : p[0] >= cx, out = [];
    for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length], ia = innen(a), ib = innen(b);
      if (ia) out.push(a); if (ia !== ib) { const t = (cx - a[0]) / (b[0] - a[0]); out.push([cx, a[1] + t * (b[1] - a[1])]); } }
    return out;
  }
  const dunkler = (h, f) => '#' + rgb(h).map(v => Math.round(v * f).toString(16).padStart(2, '0')).join('');
  const DM = m => new DOMMatrix(m);

  // R12: Punkt auf dem Halsausschnitt im Abstand d (cm, entlang der Linie) von der Mitte, Seite +1 = rechts im Bild.
  // Liefert [x, y, Winkel in Grad] oder null, wenn die Linie kürzer ist.
  function kragenLinie(linie, cx) {
    let im = 0; linie.forEach((p, i) => { if (Math.abs(p[0] - cx) < Math.abs(linie[im][0] - cx)) im = i; });
    return (d, seite) => {
      const rechtsGross = linie[linie.length - 1][0] > linie[0][0], schritt = (seite > 0) === rechtsGross ? 1 : -1;
      let rest = Math.max(0, d), i = im;
      let p = [cx, linie[im][1]];
      while (true) { const j = i + schritt; if (j < 0 || j >= linie.length) return null; const q = linie[j], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
        if (l >= rest && l > 0) { const t = rest / l, w = Math.atan2(q[1] - p[1], q[0] - p[0]) * 180 / Math.PI; return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, w > 90 ? w - 180 : w < -90 ? w + 180 : w]; }
        rest -= l; p = q; i = j; }
    };
  }
  // Aufbau beider Ansichten in cm (Vorderansicht: Koordinaten des Vorderteils, Rückansicht: des Rückenteils).
  function aufbau(eb, alle) {
    const by = id => alle.find(t => t.id === id), modell = eb.modell;
    const F = koerper(by('frontRef') || by('front')), B = koerper(by('back'));
    const sL = aermelGeo(by('sleeveL')), sR = aermelGeo(by('sleeveR'));
    const ansichten = {vorne: [], hinten: []};
    const T = (dx, dy) => [1, 0, 0, 1, dx, dy];
    // Rückenteil hinter dem Vorderteil (sichtbar im Halsausschnitt): Halspunkte übereinander.
    const rueckInVorne = T(F.cx - B.cx, F.hpsY - B.hpsY);
    // Kapuze (Hoodie): beide Hälften, Mittelnaht senkrecht in der Mitte, Nahtende unten auf dem hinteren Halsausschnitt.
    const kapuze = by('hoodL') ? ['hoodL', 'hoodR'].map(id => ({t: by(id), links: id === 'hoodL'})) : [];
    // Vorderansicht
    const V = ansichten.vorne;
    for (const k of kapuze) V.push({art: 'kapuze', ...k, innen: true});
    V.push({art: 'innen', t: by('back'), m: DM(rueckInVorne), clipHals: F});
    V.push({art: 'teil', t: by('sleeveR'), m: DM(aermelLage(sR, F.sh[0], F.ax[0], false, false)), halb: 'rechts', geo: sR, buendchen: by('cuffR'), koerper: F, seite: 0});
    V.push({art: 'teil', t: by('sleeveL'), m: DM(aermelLage(sL, F.sh[1], F.ax[1], true, true)), halb: 'links', geo: sL, buendchen: by('cuffL'), koerper: F, seite: 1});
    // Zip-Shirt: in der Vorschau das ganze Vorderteil (gleicher Inhalt wie die beiden Hälften), Reissverschluss darüber.
    V.push({art: 'teil', t: by('frontRef') || by('front'), m: DM(T(0, 0))});
    if (by('pocket')) V.push({art: 'teil', t: by('pocket'), m: DM(T(0, 0)), tasche: true});
    // Rückansicht
    const H = ansichten.hinten;
    H.push({art: 'teil', t: by('sleeveL'), m: DM(aermelLage(sL, B.sh[0], B.ax[0], false, false)), halb: 'rechts', geo: sL, buendchen: by('cuffL'), koerper: B, seite: 0});
    H.push({art: 'teil', t: by('sleeveR'), m: DM(aermelLage(sR, B.sh[1], B.ax[1], true, true)), halb: 'links', geo: sR, buendchen: by('cuffR'), koerper: B, seite: 1});
    H.push({art: 'teil', t: by('back'), m: DM(T(0, 0))});
    for (const k of kapuze) H.push({art: 'kapuze', ...k, innen: false});
    return {F, B, ansichten, kragen: by('collar') || by('neck'), bund: by('band'), modell};
  }

  // opt.weiss: weisser Hintergrund ohne Schatten (Designvorschau fürs Hersteller-Mail).
  async function vorschauFlach(eb, opt = {}) {
    const P = PR(), grad = P.gradiere(eb.modell, S.PARAMETER.grundgroesse), alle = grad.teile, A = aufbau(eb, alle), bilder = await bilderVon(eb);
    const W = 1536, H = 1024, out = canvas(W, H), o = out.getContext('2d');
    // Hintergrund wie die bisherigen Vorschauen: neutrales Grau mit leichter Vignette.
    const bg = o.createRadialGradient(W / 2, H / 2, 100, W / 2, H / 2, W * 0.75); bg.addColorStop(0, '#8a8a8a'); bg.addColorStop(1, '#6c6c6c');
    o.fillStyle = opt.weiss ? '#ffffff' : bg; o.fillRect(0, 0, W, H);
    // Massstab: beide Ansichten gleich gross, nebeneinander.
    const innenFarbe = '#' + rgb(eb.grund).map(v => Math.round(v * 0.15 + 238 * 0.85).toString(16).padStart(2, '0')).join('');
    // Kapuze: Hälfte flach zeichnen und zeilenweise so verschieben, dass die Mittelnaht senkrecht in der Mitte liegt.
    const kapuzeGeo = e => {
      const t = e.t, pts = t.pts, b = bbox(pts), naht = pts.filter(p => e.links ? p[0] > b[2] - 3 : p[0] < b[0] + 3).reduce((a, p) => p[1] > a[1] ? p : a);
      const yBot = naht[1], seam = y => { const yy = clamp(y, b[1] + 6, yBot - 0.3), k = xBei(pts, yy); return k ? (e.links ? k[1] - NAHT : k[0] + NAHT) : naht[0]; };
      const dx = e.innen ? A.F.cx - A.B.cx : 0, dy = e.innen ? A.F.hpsY - A.B.hpsY : 0;
      return {t, b, yBot, seam, x0: A.B.cx + dx, y0: A.B.hals - (yBot - NAHT) + dy, w: b[2] - b[0]};
    };
    const kapuzeBild = e => {
      const g = kapuzeGeo(e), D = 14, b = g.b, sw = Math.ceil(g.w * D), sh = Math.ceil((b[3] - b[1]) * D), src = canvas(sw, sh);
      const box = [b[0] - 6, b[1] - 6, b[2] + 6, b[3] + 6];
      const liste = e.innen ? [{t: 'flaeche', farbe: innenFarbe}] : zeichenliste(eb, g.t, alle, box);
      zeichne(src.getContext('2d'), liste, bilder, box, D, VERSATZ(g.t.pts, -NAHT), new DOMMatrix([D, 0, 0, D, -b[0] * D, -b[1] * D]));
      const ww = sw * 2, out = canvas(ww, sh), ox = out.getContext('2d');
      for (let j = 0; j < sh; j++) { const y = b[1] + (j + 0.5) / D, sx = g.seam(y); ox.drawImage(src, 0, j, sw, 1, (b[0] - sx) * D + ww / 2, j, sw, 1); }
      if (e.innen) { const m = canvas(ww, sh), mx = m.getContext('2d'); mx.translate(ww, 0); mx.scale(-1, 1); mx.drawImage(out, 0, 0); return {c: m, g, D, ww}; }
      return {c: out, g, D, ww};
    };
    const huelle = liste => { const pts = [];
      for (const e of liste) {
        if (e.art === 'kapuze') { const g = kapuzeGeo(e); pts.push([g.x0 - g.w, g.y0 + g.b[1]], [g.x0 + g.w, g.y0 + g.b[3]]); continue; }
        if (e.art === 'innen') continue;
        for (const p of e.t.pts) { const q = e.m.transformPoint(new DOMPoint(p[0], p[1])); pts.push([q.x, q.y]); } }
      return bbox(pts); };
    const hv = huelle(A.ansichten.vorne), hh = huelle(A.ansichten.hinten);
    const k = Math.min((W / 2 - 70) / Math.max(hv[2] - hv[0], hh[2] - hh[0]), (H - 90) / (Math.max(hv[3], hh[3]) - Math.min(hv[1], hh[1]) + 8));
    const oben = Math.min(hv[1], hh[1]);
    const ansicht = (liste, hu, mitteX, F) => {
      const L = canvas(W, H), x = L.getContext('2d');
      const G = new DOMMatrix([k, 0, 0, k, mitteX - (hu[0] + hu[2]) / 2 * k, (H - (Math.max(hv[3], hh[3]) - oben + 8) * k) / 2 - (oben - 4) * k]);
      const naehte = [];
      const flach = (t, mat, clip, farbe) => {
        const b = bbox(t.pts), box = [b[0] - 6, b[1] - 6, b[2] + 6, b[3] + 6];
        const liste = farbe ? [{t: 'flaeche', farbe}] : zeichenliste(eb, t, alle, box);
        zeichne(x, liste, bilder, box, 1, clip, G.multiply(mat));
      };
      for (const e of liste) {
        if (e.art === 'kapuze') {
          const r = kapuzeBild(e), g = r.g;
          x.save(); x.setTransform(G.multiply(new DOMMatrix([1 / r.D, 0, 0, 1 / r.D, g.x0 - r.ww / 2 / r.D, g.y0 + g.b[1]]))); x.drawImage(r.c, 0, 0); x.restore();
          if (!e.innen && e.links) { x.save(); x.setTransform(G); x.beginPath(); x.moveTo(g.x0, g.y0 + g.b[1] + 3); x.lineTo(g.x0, g.y0 + g.yBot - NAHT); x.strokeStyle = 'rgba(0,0,0,.22)'; x.lineWidth = 0.12; x.stroke(); x.restore(); }
          continue;
        }
        const sicht = VERSATZ(e.t.pts, -NAHT);
        if (e.art === 'innen') {
          // Nur im Halsausschnitt sichtbar: Innenseite des Rückenteils (unbedruckte Stoffseite).
          const K = e.clipHals, hals = K.ausschnitt, top = Math.min(...hals.map(p => p[1])) - 30;
          const clip = [...hals, [hals[hals.length - 1][0], top], [hals[0][0], top]];
          x.save(); x.setTransform(G); x.beginPath(); clip.forEach((p, i) => i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])); x.closePath(); x.clip();
          flach(e.t, e.m, sicht, innenFarbe); x.restore(); continue;
        }
        let clip = sicht;
        if (e.halb) {
          clip = halbClip(sicht, e.geo.C0[0], e.halb === 'links');
          // Armloch füllen: Fläche zwischen Armlochnaht des Rumpfs und Ärmelansatz gehört zum Ärmel.
          const K = e.koerper, Ki = VERSATZ(K.pts, -NAHT), near = q => Ki.reduce((bi, p, i) => Math.hypot(p[0] - q[0], p[1] - q[1]) < Math.hypot(Ki[bi][0] - q[0], Ki[bi][1] - q[1]) ? i : bi, 0);
          const iS = near(K.sh[e.seite]), iA = near(K.ax[e.seite]), n = Ki.length, weg = st => { const o = [Ki[iS]]; let j = iS; while (j !== iA) { j = (j + st + n) % n; o.push(Ki[j]); } return o; };
          const laenge = w => w.reduce((s2, p, i) => i ? s2 + Math.hypot(p[0] - w[i - 1][0], p[1] - w[i - 1][1]) : 0, 0);
          const w1 = weg(1), w2 = weg(-1), arm = laenge(w1) < laenge(w2) ? w1 : w2;
          const dv = [e.m.c, e.m.d], Sx = K.sh[e.seite], Ax = K.ax[e.seite];
          const fill = [...arm, [Ax[0] + dv[0] * 6, Ax[1] + dv[1] * 6], [Sx[0] + dv[0] * 6, Sx[1] + dv[1] * 6]];
          const inv = e.m.inverse(), fillLokal = fill.map(p => { const q = inv.transformPoint(new DOMPoint(p[0], p[1])); return [q.x, q.y]; });
          flach(e.t, e.m, fillLokal, null);
        }
        flach(e.t, e.m, clip, null);
        naehte.push({m: G.multiply(e.m), pts: clip});
        // Bündchen am Ärmelsaum (Hoodie): sichtbare Hälfte des Bündchenteils unter dem Saum.
        if (e.buendchen && e.halb) {
          const g = e.geo, hy = g.b[3] - NAHT, cb = bbox(e.buendchen.pts), bh = (cb[3] - cb[1] - 2 * NAHT) / 2, cxs = g.C0[0];
          const k2 = xBei(g.pts, hy - 0.1) || [g.b[0], g.b[2]], x0 = e.halb === 'links' ? k2[0] + NAHT : cxs, x1 = e.halb === 'links' ? cxs : k2[1] - NAHT;
          const quelle = [cb[0] + NAHT, cb[1] + NAHT, cb[0] + NAHT + (cb[2] - cb[0] - 2 * NAHT) / 2, cb[1] + NAHT + bh];
          const map = new DOMMatrix([(x1 - x0) / (quelle[2] - quelle[0]), 0, 0, 1, x0 - quelle[0] * (x1 - x0) / (quelle[2] - quelle[0]), hy - quelle[1]]);
          const rect = [[quelle[0], quelle[1]], [quelle[2], quelle[1]], [quelle[2], quelle[3]], [quelle[0], quelle[3]]];
          flach(e.buendchen, e.m.multiply(map), rect, false);
          naehte.push({m: G.multiply(e.m).multiply(map), pts: rect});
        }
      }
      return {L, x, G, naehte};
    };
    const tasche = A.ansichten.vorne.find(e => e.tasche);
    for (const [name, liste, hu, mitteX, Kp] of [['vorne', A.ansichten.vorne, hv, W * 0.25, A.F], ['hinten', A.ansichten.hinten, hh, W * 0.75, A.B]]) {
      const {L, x, G, naehte} = ansicht(liste, hu, mitteX, Kp);
      const koerperTeil = name === 'vorne' ? A.ansichten.vorne.filter(e => e.art === 'teil' && /^front/.test(e.t.id)) : [A.ansichten.hinten.find(e => e.t.id === 'back')];
      // Hüftbund (Hoodie) unter dem Saum.
      if (A.bund) {
        const t = A.bund, cb = bbox(t.pts), bh = (cb[3] - cb[1] - 2 * NAHT) / 2, hy = Kp.b[3] - NAHT, k2 = xBei(Kp.pts, hy - 0.1) || [Kp.b[0], Kp.b[2]];
        const halbe = (cb[2] - cb[0] - 2 * NAHT) / 2, q0 = cb[0] + NAHT + (name === 'vorne' ? 0 : halbe), quelle = [q0, cb[1] + NAHT, q0 + halbe, cb[1] + NAHT + bh];
        const x0 = k2[0] + NAHT, x1 = k2[1] - NAHT, map = new DOMMatrix([(x1 - x0) / halbe, 0, 0, 1, x0 - quelle[0] * (x1 - x0) / halbe, hy - quelle[1]]);
        const rect = [[quelle[0], quelle[1]], [quelle[2], quelle[1]], [quelle[2], quelle[3]], [quelle[0], quelle[3]]];
        const b2 = bbox(t.pts); zeichne(x, zeichenliste(eb, t, alle, [b2[0] - 1, b2[1] - 1, b2[2] + 1, b2[3] + 1]), bilder, [b2[0] - 1, b2[1] - 1, b2[2] + 1, b2[3] + 1], 1, rect, G.multiply(map));
        naehte.push({m: G.multiply(map), pts: rect});
      }
      // Kragen / Halsbündchen / Stehkragen entlang des Halsausschnitts.
      const kt = A.kragen;
      if (kt) {
        const b2 = bbox(kt.pts), box = [b2[0] - 1, b2[1] - 1, b2[2] + 1, b2[3] + 1], tile = canvas((box[2] - box[0]) * 12, (box[3] - box[1]) * 12);
        zeichne(tile.getContext('2d'), zeichenliste(eb, kt, alle, box).filter(p => !p.motiv), bilder, box, 12, null);
        const pat = x.createPattern(tile, 'repeat'); pat.setTransform(new DOMMatrix([k / 12, 0, 0, k / 12, 0, 0]));
        const aus = VERSATZ(Kp.pts, -NAHT), hals = Kp.ausschnitt.map(p => [p[0], p[1] + NAHT * 0.6]);
        x.save(); x.setTransform(G);
        const linie = () => { x.beginPath(); hals.forEach((p, i) => i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])); };
        if (A.modell === 'zip') {
          // Stehkragen: steht über dem Halsausschnitt.
          const hoehe = (b2[3] - b2[1] - 2 * NAHT) / 2;
          x.beginPath(); hals.forEach((p, i) => i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])); for (const p of hals.slice().reverse()) x.lineTo(p[0], p[1] - hoehe); x.closePath();
          x.fillStyle = pat; x.fill(); x.strokeStyle = 'rgba(0,0,0,.28)'; x.lineWidth = 0.12; x.stroke();
        } else if (A.modell !== 'hoodie') {
          const breite = A.modell === 'polo' ? 5 : (b2[3] - b2[1] - 2 * NAHT) / 2;
          x.beginPath(); aus.forEach((p, i) => i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])); x.closePath(); x.clip();
          linie(); x.lineWidth = breite * 2; x.lineJoin = 'round'; x.strokeStyle = pat; x.stroke();
          linie(); x.lineWidth = 0.1; x.strokeStyle = 'rgba(0,0,0,.35)'; x.stroke();
          x.save(); x.translate(0, breite); linie(); x.restore(); x.lineWidth = 0.12; x.strokeStyle = 'rgba(0,0,0,.25)'; x.stroke();
        }
        x.restore();
        if (A.modell === 'polo' && name === 'vorne') {
          // Kragenspitzen und Knopfleiste.
          x.save(); x.setTransform(G); const cx = Kp.cx, y0 = Kp.hals + NAHT;
          for (const s of [-1, 1]) { x.beginPath(); x.moveTo(cx + s * 0.4, y0 - 0.5); x.lineTo(cx + s * 8.5, y0 - 3.5); x.lineTo(cx + s * 6.5, y0 + 6); x.closePath(); x.fillStyle = pat; x.fill(); x.strokeStyle = 'rgba(0,0,0,.35)'; x.lineWidth = 0.12; x.stroke(); }
          x.strokeStyle = 'rgba(0,0,0,.3)'; x.lineWidth = 0.1; x.strokeRect(cx - 1.6, y0, 3.2, 14);
          for (const by2 of [y0 + 4, y0 + 10]) { x.beginPath(); x.arc(cx, by2, 0.55, 0, 7); x.fillStyle = dunkler(eb.grund, 0.8); x.fill(); x.stroke(); }
          x.restore();
        }
        // R12: Kragenmotive entlang des Halsausschnitts (vorne: Kragenenden, hinten: Nackenmitte).
        const km = eb.motive.filter(mo => mo.zone === 'kragen');
        if (km.length && KRAGEN[A.modell]) {
          const kl = kragenLinie(Kp.ausschnitt.map(p => [p[0], p[1] + NAHT * 0.6]), Kp.cx), L2 = (b2[2] - b2[0] - 2 * NAHT) / 2, sicht = KRAGEN[A.modell].sichtbar;
          x.save(); x.setTransform(G);
          if (A.modell === 'zip') { const hh = (b2[3] - b2[1] - 2 * NAHT) / 2, hals = Kp.ausschnitt.map(p => [p[0], p[1] + NAHT * 0.6]); x.beginPath(); hals.forEach((p, i) => i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])); for (const p of hals.slice().reverse()) x.lineTo(p[0], p[1] - hh); x.closePath(); x.clip(); }
          for (const mo of km) {
            // Vorderansicht: Abstand vom vorderen Ende; Rückansicht: Abstand von der Nackenmitte (Seiten gespiegelt).
            const d = name === 'vorne' ? L2 - Math.abs(mo.x) : Math.abs(mo.x), seite = name === 'vorne' ? Math.sign(mo.x || 1) : -Math.sign(mo.x || 1);
            const pt = kl(d, seite); if (!pt) continue;
            const py = A.modell === 'zip' ? pt[1] - sicht + mo.y : pt[1] + mo.y * (sicht / KRAGEN[A.modell].sichtbar);
            const rot = (mo.drehung || 0) + pt[2];
            if (mo.art === 'form') { x.fillStyle = mo.farbe; x.beginPath(); for (const poly of formPolys(mo.form, pt[0], py, mo.b, mo.h, rot)) { poly.forEach((q, i) => i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1])); x.closePath(); } x.fill('evenodd'); }
            else { const img = bilder.get(mo.bild); if (img) { x.save(); x.translate(pt[0], py); x.rotate(rot * Math.PI / 180); x.drawImage(img, -mo.b / 2, -mo.h / 2, mo.b, mo.h); x.restore(); } }
          }
          x.restore();
        }
      }
      if (A.modell === 'zip' && name === 'vorne') {
        x.save(); x.setTransform(G); const cx = A.F.cx, y0 = A.F.hals + NAHT * 0.6 - 3.8, y1 = A.F.hals + 22;
        x.beginPath(); x.moveTo(cx, y1); x.lineTo(cx, A.F.b[3] - NAHT); x.strokeStyle = 'rgba(0,0,0,.25)'; x.lineWidth = 0.12; x.stroke();
        x.fillStyle = '#d8d8d8'; x.fillRect(cx - 0.45, y0, 0.9, y1 - y0); x.strokeStyle = 'rgba(0,0,0,.35)'; x.lineWidth = 0.08; x.strokeRect(cx - 0.45, y0, 0.9, y1 - y0);
        x.fillStyle = '#bdbdbd'; x.fillRect(cx - 0.7, y0 + 0.6, 1.4, 3); x.strokeRect(cx - 0.7, y0 + 0.6, 1.4, 3); x.restore();
      }
      if (tasche && name === 'vorne') { x.save(); x.setTransform(G); const sp = VERSATZ(tasche.t.pts, -NAHT); x.beginPath(); sp.forEach((p, i) => i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])); x.closePath(); x.strokeStyle = 'rgba(0,0,0,.3)'; x.lineWidth = 0.14; x.stroke(); x.restore(); }
      // Nähte, Licht und Schatten.
      for (const nm of naehte) { x.save(); x.setTransform(nm.m); x.beginPath(); nm.pts.forEach((p, i) => i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])); x.closePath(); x.strokeStyle = 'rgba(0,0,0,.22)'; x.lineWidth = 0.12; x.stroke(); x.restore(); }
      x.save(); x.globalCompositeOperation = 'source-atop';
      const lg = x.createLinearGradient(0, 0, 0, H); lg.addColorStop(0, 'rgba(255,255,255,0.07)'); lg.addColorStop(0.6, 'rgba(0,0,0,0)'); lg.addColorStop(1, 'rgba(0,0,0,0.09)'); x.fillStyle = lg; x.fillRect(0, 0, W, H); x.restore();
      o.save(); if (!opt.weiss) { o.shadowColor = 'rgba(0,0,0,0.35)'; o.shadowBlur = 22; o.shadowOffsetY = 8; } o.drawImage(L, 0, 0); o.restore();
    }
    return toBlob(out, 'image/png');
  }

  // ---------------------------------------------------------------- R12: FOTO-Vorschau aus dem Schnittmuster
  // Umgekehrter Weg als früher: Nicht das Schnittmuster wird aus einem Foto geschätzt, sondern die Foto-Vorschau
  // wird AUS den fertigen Schnittteilen berechnet. Jedes flache Teil (genau wie im PDF) wird über die Messpunkte
  // der leeren Shirt-Vorlage auf das Foto gelegt und mit deren Falten/Licht schattiert.
  // -> Der Kunde sieht ein Foto wie bisher, und was er sieht, ist 1:1 das, was gedruckt wird.
  const FOTO_VORLAGE = {polo: 'anleitung/polo-vorlage-3x2.jpg', zip: 'anleitung/zip-vorlage-3x2.jpg', tshirt: 'anleitung/tshirt-vorlage-3x2.jpg', hoodie: 'hoodie-vorlage-r8.jpg'};
  const VORLAGE_CACHE = {};
  async function vorlageLaden(modell) {
    if (VORLAGE_CACHE[modell]) return VORLAGE_CACHE[modell];
    const url = (window.SHIRTBOX_VORLAGEN_BASIS || '') + FOTO_VORLAGE[modell];
    const r = await fetch(url); if (!r.ok) throw Error('Vorlage fehlt: ' + url);
    const blob = await r.blob(), bmp = await createImageBitmap(blob), W = bmp.width, H = bmp.height, c = canvas(W, H), x = c.getContext('2d', {willReadFrequently: true});
    x.drawImage(bmp, 0, 0); bmp.close();
    const orig = x.getImageData(0, 0, W, H), maske = PR()._stoffmaske({d: orig.data, W, H}), q = await PR().quelle(blob);
    return (VORLAGE_CACHE[modell] = {W, H, orig, maske, q});
  }
  // Dreieck (Quelle s0..s2 im Bild img) affin nach (d0..d2) zeichnen.
  function dreieck(ctx, img, s0, s1, s2, d0, d1, d2) {
    const den = (s1[0] - s0[0]) * (s2[1] - s0[1]) - (s2[0] - s0[0]) * (s1[1] - s0[1]); if (Math.abs(den) < 1e-9) return;
    const a = ((d1[0] - d0[0]) * (s2[1] - s0[1]) - (d2[0] - d0[0]) * (s1[1] - s0[1])) / den, b = ((d1[1] - d0[1]) * (s2[1] - s0[1]) - (d2[1] - d0[1]) * (s1[1] - s0[1])) / den;
    const c2 = ((d2[0] - d0[0]) * (s1[0] - s0[0]) - (d1[0] - d0[0]) * (s2[0] - s0[0])) / den, d = ((d2[1] - d0[1]) * (s1[0] - s0[0]) - (d1[1] - d0[1]) * (s2[0] - s0[0])) / den;
    const e = d0[0] - a * s0[0] - c2 * s0[1], f = d0[1] - b * s0[0] - d * s0[1];
    // Dreieck minimal vergrössern (keine Haarlinien zwischen den Dreiecken).
    const cx = (d0[0] + d1[0] + d2[0]) / 3, cy = (d0[1] + d1[1] + d2[1]) / 3, g = p => { const dx = p[0] - cx, dy = p[1] - cy, l = Math.hypot(dx, dy) || 1; return [p[0] + dx / l * 0.6, p[1] + dy / l * 0.6]; };
    const [p0, p1, p2] = [g(d0), g(d1), g(d2)];
    ctx.save(); ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); ctx.lineTo(p2[0], p2[1]); ctx.closePath(); ctx.clip();
    ctx.setTransform(a, b, c2, d, e, f); ctx.drawImage(img, 0, 0); ctx.restore();
  }
  async function vorschauFoto(eb, opt = {}) {
    const P = PR(), V = await vorlageLaden(eb.modell), {W, H, orig, maske, q} = V;
    const grad = P.gradiere(eb.modell, S.PARAMETER.grundgroesse), alle = grad.teile, bilder = await bilderVon(eb);
    const farbe = canvas(W, H), fx = farbe.getContext('2d');
    // Grund: Stofffarbe (+ Stoffkachel ungefähr im Massstab) – sichtbar nur an Stellen ohne Schnittteil (z. B. Kapuze vorne).
    fx.fillStyle = eb.grund; fx.fillRect(0, 0, W, H);
    const VV = S.VORLAGEN[eb.modell], pxCm = Math.hypot(VV.F.sh[1][0] - VV.F.sh[0][0], VV.F.sh[1][1] - VV.F.sh[0][1]) / 50;
    if (eb.stoff?.bild && bilder.get(eb.stoff.bild)) { const img = bilder.get(eb.stoff.bild), g = eb.stoff.groesse * pxCm; for (let y = 0; y < H; y += g * eb.stoff.verh) for (let x = 0; x < W; x += g) fx.drawImage(img, x, y, g + 1, g * eb.stoff.verh + 1); }
    const reihenfolge = ['back', 'front', 'frontRef', 'frontL', 'frontR', 'pocket', 'sleeveL', 'sleeveR', 'hoodL', 'hoodR', 'collar', 'neck', 'cuffL', 'cuffR', 'band'];
    const teile = alle.filter(t => t.id !== 'collar2' && !(eb.modell === 'zip' && /^front[LR]$/.test(t.id)) && !(t.hidden && t.id !== 'frontRef')).sort((a, b) => reihenfolge.indexOf(a.id) - reihenfolge.indexOf(b.id));
    const D = opt.dichte || 10;
    for (const t of teile) {
      let f; try { f = P.abbildung(eb.modell, t, alle, q); } catch (e) { continue; }
      const b = bbox(t.pts), box = [b[0] - 1, b[1] - 1, b[2] + 1, b[3] + 1], tc = canvas((box[2] - box[0]) * D, (box[3] - box[1]) * D);
      zeichne(tc.getContext('2d'), zeichenliste(eb, t, alle, box), bilder, box, D, t.pts);
      const schritt = 1.2, nx = Math.ceil((box[2] - box[0]) / schritt), ny = Math.ceil((box[3] - box[1]) / schritt), M = [];
      for (let j = 0; j <= ny; j++) { const row = []; for (let i = 0; i <= nx; i++) { const x = box[0] + i * schritt, y = box[1] + j * schritt, r = f(x, y); row.push({s: [(x - box[0]) * D, (y - box[1]) * D], d: [r[0], r[1]], cm: [x, y]}); } M.push(row); }
      const innen = (x, y) => { let c = false; const pts = t.pts; for (let i = 0, k = pts.length - 1; i < pts.length; k = i++) { const a = pts[i], bb = pts[k]; if ((a[1] > y) !== (bb[1] > y) && x < (bb[0] - a[0]) * (y - a[1]) / (bb[1] - a[1]) + a[0]) c = !c; } return c; };
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const A = M[j][i], B = M[j][i + 1], C = M[j + 1][i + 1], Dd = M[j + 1][i];
        const mx = (A.cm[0] + C.cm[0]) / 2, my = (A.cm[1] + C.cm[1]) / 2;
        if (!innen(mx, my) && !innen(A.cm[0], A.cm[1]) && !innen(C.cm[0], C.cm[1]) && !innen(B.cm[0], B.cm[1]) && !innen(Dd.cm[0], Dd.cm[1])) continue;
        // Ärmel: Vorder- und Rückansicht liegen weit auseinander – Dreiecke über die Grenze weglassen.
        const weit = (...p) => Math.max(...p.map(q2 => q2.d[0])) - Math.min(...p.map(q2 => q2.d[0])) > 120 || Math.max(...p.map(q2 => q2.d[1])) - Math.min(...p.map(q2 => q2.d[1])) > 120;
        if (!weit(A, B, C)) dreieck(fx, tc, A.s, B.s, C.s, A.d, B.d, C.d);
        if (!weit(A, C, Dd)) dreieck(fx, tc, A.s, C.s, Dd.s, A.d, C.d, Dd.d);
      }
      tc.width = tc.height = 1;
    }
    // Schattierung aus der leeren Vorlage (Falten, Licht) – multiplizieren, Lichter leicht aufhellen.
    const col = fx.getImageData(0, 0, W, H), c = col.data, o = orig.data, n = W * H;
    const lum = i => 0.299 * o[i] + 0.587 * o[i + 1] + 0.114 * o[i + 2];
    const werte = []; for (let p = 0; p < n; p += 7) if (maske[p]) werte.push(lum(p * 4)); werte.sort((a, b2) => a - b2);
    const ref = werte[Math.floor(werte.length * 0.9)] || 235;
    // Maskenkante weich (1 px)
    const out = new ImageData(W, H), d = out.data, bg = opt.weiss ? [255, 255, 255] : null;
    for (let p = 0; p < n; p++) {
      const i = p * 4;
      if (!maske[p]) { if (bg) { d[i] = d[i + 1] = d[i + 2] = 255; } else { d[i] = o[i]; d[i + 1] = o[i + 1]; d[i + 2] = o[i + 2]; } d[i + 3] = 255; continue; }
      const s2 = lum(i) / ref, k = Math.min(1.06, Math.pow(s2, 1.7)), hell = Math.max(0, s2 - 1) * 90;
      for (let ch = 0; ch < 3; ch++) d[i + ch] = Math.min(255, c[i + ch] * k + hell);
      d[i + 3] = 255;
      // Kante: Mischpixel mit dem Hintergrund
      const x = p % W; if (x > 0 && x < W - 1 && p > W && p < n - W && (!maske[p - 1] || !maske[p + 1] || !maske[p - W] || !maske[p + W])) for (let ch = 0; ch < 3; ch++) d[i + ch] = (d[i + ch] + (bg ? 255 : o[i + ch])) / 2;
    }
    const outC = canvas(W, H); outC.getContext('2d').putImageData(out, 0, 0);
    return toBlob(outC);
  }
  // Vorschau: Standard = FLACH (Entscheid 02.12.2026: der Kunde sieht sein Shirt flach, genau wie die Schnittteile –
  // nichts wird umgerechnet). Die Foto-Ansicht aus dem Schnittmuster bleibt nur auf ausdrücklichen Wunsch (opt.foto).
  async function vorschau(eb, opt = {}) {
    if (opt.foto && FOTO_VORLAGE[eb.modell] && S.VORLAGEN?.[eb.modell]) { try { return await vorschauFoto(eb, opt); } catch (e) { console.warn('Foto-Vorschau nicht möglich, flache Vorschau:', e); } }
    return vorschauFlach(eb, opt);
  }

  // ---------------------------------------------------------------- Motivbilder vorbereiten
  async function pixel(blob) { const bmp = await createImageBitmap(blob), c = canvas(bmp.width, bmp.height), x = c.getContext('2d', {willReadFrequently: true}); x.drawImage(bmp, 0, 0); bmp.close(); return {c, x, img: x.getImageData(0, 0, c.width, c.height)}; }
  // Transparenten Rand abschneiden. Hat das Bild keinen transparenten Hintergrund, wird die Randfarbe
  // (bzw. die gemeldete Schlüsselfarbe) vom Rand aus entfernt.
  async function freistellen(blob, schluessel) {
    const {c, x, img} = await pixel(blob), d = img.data, W = c.width, H = c.height, n = W * H;
    let durchsichtig = 0; for (let p = 0; p < n; p += 3) if (d[p * 4 + 3] < 200) durchsichtig++;
    if (durchsichtig < n / 3 * 0.02) {
      const ecken = [[1, 1], [W - 2, 1], [1, H - 2], [W - 2, H - 2]].map(([a, b]) => (b * W + a) * 4);
      const bg = schluessel ? rgb(schluessel) : [0, 1, 2].map(k => ecken.map(i => d[i + k]).sort((a, b) => a - b)[1]);
      const dist = p => Math.abs(d[p * 4] - bg[0]) + Math.abs(d[p * 4 + 1] - bg[1]) + Math.abs(d[p * 4 + 2] - bg[2]);
      const weg = new Uint8Array(n), st = [];
      for (let xx = 0; xx < W; xx++) st.push(xx, (H - 1) * W + xx); for (let y = 0; y < H; y++) st.push(y * W, y * W + W - 1);
      while (st.length) { const p = st.pop(); if (weg[p] || dist(p) > 70) continue; weg[p] = 1; const xx = p % W; if (xx > 0) st.push(p - 1); if (xx < W - 1) st.push(p + 1); if (p >= W) st.push(p - W); if (p < n - W) st.push(p + W); }
      for (let p = 0; p < n; p++) {
        if (weg[p]) { d[p * 4 + 3] = 0; continue; }
        // Kante: Mischpixel mit der Hintergrundfarbe weich auslaufen lassen.
        const xx = p % W; if ((xx > 0 && weg[p - 1]) || (xx < W - 1 && weg[p + 1]) || (p >= W && weg[p - W]) || (p < n - W && weg[p + W])) d[p * 4 + 3] = Math.round(255 * clamp((dist(p) - 40) / 120, 0.25, 1));
      }
      if (schluessel) for (let p = 0; p < n; p++) { const i = p * 4; if (d[i + 3] && d[i] > 200 && d[i + 2] > 200 && d[i + 1] < 90) d[i + 3] = 0; } // Magenta-Reste
    }
    let a = W, b = H, cc = -1, dd = -1;
    for (let y = 0; y < H; y++) for (let xx = 0; xx < W; xx++) if (d[(y * W + xx) * 4 + 3] > 12) { if (xx < a) a = xx; if (xx > cc) cc = xx; if (y < b) b = y; if (y > dd) dd = y; }
    if (cc < 0) throw Error('Das Motiv ist leer.');
    x.putImageData(img, 0, 0);
    const out = canvas(cc - a + 1, dd - b + 1); out.getContext('2d').drawImage(c, a, b, out.width, out.height, 0, 0, out.width, out.height);
    return {blob: await toBlob(out), w: out.width, h: out.height};
  }

  const SCHRIFTEN = {kraeftig: '800 {s}px Unbounded, "Arial Black", Arial, sans-serif', klassisch: 'bold {s}px Georgia, "Times New Roman", serif', schlicht: 'bold {s}px Arial, Helvetica, sans-serif'};
  // Schriftzug einmal als hochaufgelöstes Bild (beim Gestalten) – Vorschau und Druck nutzen genau dieses Bild.
  async function textBild(text, schrift, farbe) {
    const font = (SCHRIFTEN[schrift] || SCHRIFTEN.kraeftig).replace('{s}', 600);
    try { await document.fonts?.load(font, text); } catch {}
    const zeilen = String(text).split(/\n/).map(s => s.trim()).filter(Boolean).slice(0, 4);
    const m = canvas(10, 10).getContext('2d'); m.font = font;
    const breite = Math.max(...zeilen.map(z => m.measureText(z).width)), zh = 600 * 1.18;
    const c = canvas(breite + 80, zh * zeilen.length + 80), x = c.getContext('2d');
    x.font = font; x.fillStyle = farbe; x.textAlign = 'center'; x.textBaseline = 'middle';
    zeilen.forEach((z, i) => x.fillText(z, c.width / 2, 40 + zh * (i + 0.5)));
    return freistellen(await toBlob(c), null);
  }
  // Form mit "Used"-Look (abgenutzter Druck): Vektorform mit fest berechneten Abriebstellen als Bild.
  async function usedBild(form, farbe, seed) {
    const e = einheit(form), W = 4000, H = Math.round(4000 * e.seite), c = canvas(W, H), x = c.getContext('2d');
    x.fillStyle = farbe; x.beginPath(); for (const p of formPolys(form, W / 2, H / 2, W, H, 0)) { p.forEach((q, i) => i ? x.lineTo(...q) : x.moveTo(...q)); x.closePath(); } x.fill('evenodd');
    let s = 0; for (const ch of String(seed)) s = (s * 31 + ch.charCodeAt(0)) >>> 0; s = s || 7;
    const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    x.globalCompositeOperation = 'destination-out';
    const f = W / 1600; for (let i = 0; i < 900; i++) { x.beginPath(); x.arc(rnd() * W, rnd() * H, (1 + rnd() * rnd() * 9) * f, 0, 7); x.fill(); }
    x.lineCap = 'round';
    for (let i = 0; i < 28; i++) { let px = rnd() * W, py = rnd() * H; x.lineWidth = (1 + rnd() * 3) * f; x.beginPath(); x.moveTo(px, py); for (let k = 0; k < 6; k++) { px += (rnd() - 0.5) * 160 * f; py += (rnd() - 0.5) * 160 * f; x.lineTo(px, py); } x.stroke(); }
    return {blob: await toBlob(c), w: W, h: H};
  }

  // R12: Bild nahtlos kachelbar machen (Versatz-Überblendung): Ränder passen danach exakt aneinander.
  // art 'xy' = in beide Richtungen, 'x' = nur waagrecht (Borte).
  async function nahtlos(blob, art = 'xy') {
    const bmp0 = await createImageBitmap(blob);
    // Leere/weisse Ränder (KI liefert manchmal einen Rand) oben/unten bzw. rundum abschneiden.
    const t = canvas(bmp0.width, bmp0.height), tx = t.getContext('2d', {willReadFrequently: true}); tx.drawImage(bmp0, 0, 0); bmp0.close();
    const td = tx.getImageData(0, 0, t.width, t.height).data, leer = (i) => td[i + 3] < 20 || (td[i] > 235 && td[i + 1] > 235 && td[i + 2] > 235);
    const zeileLeer = y => { let n = 0; for (let xx = 0; xx < t.width; xx += 2) if (leer((y * t.width + xx) * 4)) n++; return n > t.width / 2 * 0.6; };
    const spalteLeer = xx => { let n = 0; for (let y = 0; y < t.height; y += 2) if (leer((y * t.width + xx) * 4)) n++; return n > t.height / 2 * 0.6; };
    let y0 = 0, y1 = t.height - 1, x0 = 0, x1 = t.width - 1;
    while (y0 < y1 - 8 && zeileLeer(y0)) y0++; while (y1 > y0 + 8 && zeileLeer(y1)) y1--;
    while (x0 < x1 - 8 && spalteLeer(x0)) x0++; while (x1 > x0 + 8 && spalteLeer(x1)) x1--;
    const W = x1 - x0 + 1, H = y1 - y0 + 1, a = canvas(W, H), x = a.getContext('2d', {willReadFrequently: true});
    x.drawImage(t, x0, y0, W, H, 0, 0, W, H);
    const A = x.getImageData(0, 0, W, H), dx = W >> 1, dy = art === 'xy' ? H >> 1 : 0, out = x.createImageData(W, H), d = out.data, s = A.data;
    for (let y = 0; y < H; y++) for (let xx = 0; xx < W; xx++) {
      // Gewicht des Originals: 1 in der Mitte, 0 am Rand (wo die verschobene Kopie nahtlos ist).
      const wx = Math.min(1, Math.min(xx, W - 1 - xx) / (W * 0.25)), wy = art === 'xy' ? Math.min(1, Math.min(y, H - 1 - y) / (H * 0.25)) : 1, w = Math.min(wx, wy);
      const i = (y * W + xx) * 4, j = (((y + dy) % H) * W + (xx + dx) % W) * 4;
      for (let c = 0; c < 4; c++) d[i + c] = s[i + c] * w + s[j + c] * (1 - w);
    }
    x.putImageData(out, 0, 0);
    return {blob: await toBlob(a), w: W, h: H};
  }

  // ---------------------------------------------------------------- Bauplan -> Ebenen
  // plan: Antwort der Planungs-KI (siehe Worker /plan). hilfe: {modell, bisher (alte Ebenen), foto (Blob), motivBild(spec) -> {blob, schluessel}}
  async function ausPlan(plan, hilfe) {
    const modell = hilfe.modell, z = zonen(modell), bisher = hilfe.bisher;
    const eb = {v: 1, modell, grund: hex(plan.grund, '#ffffff'), kragenfarbe: hex(plan.kragenfarbe, null), buendchenfarbe: hex(plan.buendchenfarbe, null),
      stil: String(plan.stil || '').slice(0, 300), muster: null, motive: [], bilder: {}, plan: JSON.parse(JSON.stringify(plan))};
    const mu = plan.muster;
    if (mu && typeof mu === 'object') eb.muster = {form: FORMEN.includes(mu.form) ? mu.form : 'stern', farbe: hex(mu.farbe, '#000000'), deckkraft: clamp(zahl(mu.deckkraft, 1), 0.05, 1),
      groesse: clamp(zahl(mu.groesse, 3), 0.5, 20), abstand: clamp(zahl(mu.abstand, 6), 1.5, 40), drehung: zahl(mu.drehung, 0), versatz: mu.versatz !== false};
    const hash = t => [...t].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7).toString(36);
    if (plan.stoff && typeof plan.stoff === 'object' && String(plan.stoff.beschreibung || '').trim()) {
      const be = String(plan.stoff.beschreibung).slice(0, 900);
      eb.stoff = {beschreibung: be, groesse: clamp(zahl(plan.stoff.groesse, 20), 4, 60), bild: 'stoff-' + hash(be + '|' + eb.stil)};
    }
    if (plan.borte && typeof plan.borte === 'object' && String(plan.borte.beschreibung || '').trim() && (z.bund || zonen(modell).bund)) {
      const be = String(plan.borte.beschreibung).slice(0, 900);
      eb.borte = {beschreibung: be, bild: 'borte-' + hash(be + '|' + eb.stil)};
    }
    // Ärmel "beide" in links/rechts aufteilen (gespiegelt).
    const roh = [];
    for (const [i, m] of (Array.isArray(plan.motive) ? plan.motive : []).slice(0, 24).entries()) {
      const id = String(m.id || 'm' + (i + 1)).replace(/[^\w-]/g, '').slice(0, 20) || 'm' + (i + 1);
      // Ärmel: x < 0 = vordere Ärmelhälfte. Der rechte Ärmel ist das Spiegelbild des linken -> x und Drehung spiegeln.
      if (m.zone === 'aermel') { roh.push({...m, id: id + '-L', zone: 'aermelL'}); roh.push({...m, id: id + '-R', zone: 'aermelR', x: -zahl(m.x, 0), drehung: -zahl(m.drehung, 0), spiegel: id + '-L'}); }
      else if (m.zone === 'aermelR') roh.push({...m, id, x: -zahl(m.x, 0), drehung: -zahl(m.drehung, 0)});
      else roh.push({...m, id});
    }
    const aufgaben = new Map(); // gleiche Bildbeschreibung nur einmal erzeugen
    const altBild = key => bisher?.bilder?.[key] instanceof Blob ? bisher.bilder[key] : null;
    // R12: Ärmelmotive nur auf ausdrücklichen Kundenwunsch (hilfe.aermel === false -> Ärmel ohne Motive).
    if (hilfe.aermel === false) for (let i = roh.length - 1; i >= 0; i--) if (/^aermel/.test(roh[i].zone)) roh.splice(i, 1);
    for (const m of roh) {
      const zone = ['vorne', 'hinten', 'aermelL', 'aermelR', 'kapuze', 'kragen'].includes(m.zone) ? m.zone : 'vorne';
      if ((zone === 'kapuze' && !z.kapuze) || (zone === 'kragen' && !z.kragen)) continue;
      const zd = zone === 'aermelL' || zone === 'aermelR' ? z.aermel : z[zone], art = ['form', 'text', 'bild', 'foto', 'flaeche'].includes(m.art) ? m.art : 'form';
      const fotoNr = art === 'foto' && Number.isInteger(m.quelle) && hilfe.fotos?.[m.quelle - 1] instanceof Blob ? m.quelle : null;
      if (art === 'foto' && !fotoNr && !hilfe.foto && !altBild('foto')) continue;
      const breite = clamp(zahl(m.breite, 10), 0.8, zd.breite + 4), hoehe = m.hoehe == null ? null : clamp(zahl(m.hoehe, breite), 0.5, zd.hoehe + 4);
      const mo = {id: m.id, zone, art, x: clamp(zahl(m.x, 0), -zd.breite / 2 - 2, zd.breite / 2 + 2), y: clamp(zahl(m.y, zd.hoehe / 3), -2, zd.hoehe + 2), b: breite, h: hoehe, drehung: clamp(zahl(m.drehung, 0), -180, 180)};
      if (art === 'form') {
        mo.form = FORMEN.includes(m.form) ? m.form : 'stern'; mo.farbe = hex(m.farbe, '#000000');
        if (mo.h == null) mo.h = mo.b * einheit(mo.form).seite;
        if (m.struktur === 'used') { mo.art = 'used'; mo.bild = `used-${mo.form}-${mo.farbe.slice(1)}-${m.spiegel || mo.id}`; }
      } else if (art === 'text') {
        mo.text = String(m.text || '').slice(0, 120); if (!mo.text.trim()) continue;
        mo.schrift = SCHRIFTEN[m.schrift] ? m.schrift : 'kraeftig'; mo.farbe = hex(m.farbe, '#000000');
        mo.bild = 'text-' + [...(mo.text + mo.schrift + mo.farbe)].reduce((s, c) => (s * 31 + c.charCodeAt(0)) >>> 0, 7).toString(36);
      } else if (art === 'foto') { mo.bild = fotoNr ? 'foto' + fotoNr : 'foto'; mo.fotoNr = fotoNr; }
      else {
        mo.beschreibung = String(m.beschreibung || '').slice(0, 900) || 'Motiv';
        const verh = (mo.h || mo.b) / mo.b;
        mo.format = art === 'flaeche' ? (zone.startsWith('aermel') ? 'quer' : 'hoch') : verh > 1.25 ? 'hoch' : verh < 0.8 ? 'quer' : 'quadrat';
        mo.bild = 'ki-' + [...(mo.beschreibung + '|' + eb.stil + '|' + mo.format + '|' + art)].reduce((s, c) => (s * 31 + c.charCodeAt(0)) >>> 0, 7).toString(36);
      }
      eb.motive.push(mo);
    }
    // R12: Symmetrie – Einzelmotive nahe der Mitte genau auf die Mittellinie, Paare exakt spiegeln (gleiche Höhe, gleiche Grösse).
    for (const mo of eb.motive) if (['vorne', 'hinten', 'kapuze', 'kragen'].includes(mo.zone) && Math.abs(mo.x) < 2.5) mo.x = 0;
    for (const [i, a] of eb.motive.entries()) for (const b of eb.motive.slice(i + 1)) {
      if (a.zone !== b.zone || a.art !== b.art || (a.form || a.bild) !== (b.form || b.bild) || !a.x || !b.x || Math.sign(a.x) === Math.sign(b.x)) continue;
      if (Math.abs(Math.abs(a.x) - Math.abs(b.x)) < 2.5 && Math.abs(a.y - b.y) < 2.5 && Math.abs(a.b - b.b) < 2) {
        const x = (Math.abs(a.x) + Math.abs(b.x)) / 2, y = (a.y + b.y) / 2, w = (a.b + b.b) / 2;
        a.x = Math.sign(a.x) * x; b.x = Math.sign(b.x) * x; a.y = b.y = y; a.b = b.b = w; if (a.h != null && b.h != null) a.h = b.h = (a.h + b.h) / 2;
        b.drehung = -a.drehung;
      }
    }
    // Bilder beschaffen: wiederverwenden (Änderung), sonst erzeugen. KI-Bilder parallel.
    const masse = {};
    const fertig = async (key, quelle) => { if (aufgaben.has(key)) return aufgaben.get(key); const p = quelle(); aufgaben.set(key, p); return p; };
    await Promise.all(eb.motive.filter(mo => mo.bild).map(async mo => {
      const alt = altBild(mo.bild);
      const r = await fertig(mo.bild, async () => {
        if (alt) { const bmp = await createImageBitmap(alt), w = bmp.width, h = bmp.height; bmp.close(); return {blob: alt, w, h}; }
        if (mo.art === 'used') return usedBild(mo.form, mo.farbe, mo.bild);
        if (mo.art === 'text') return textBild(mo.text, mo.schrift, mo.farbe);
        if (mo.art === 'foto') { const f = mo.fotoNr ? hilfe.fotos[mo.fotoNr - 1] : hilfe.foto, bmp = await createImageBitmap(f), w = bmp.width, h = bmp.height; bmp.close(); return {blob: f, w, h}; }
        const k = await hilfe.motivBild({beschreibung: mo.beschreibung, stil: eb.stil, format: mo.format, flaeche: mo.art === 'flaeche'});
        if (mo.art === 'flaeche') { const bmp = await createImageBitmap(k.blob), w = bmp.width, h = bmp.height; bmp.close(); return {blob: k.blob, w, h}; }
        return freistellen(k.blob, k.schluessel);
      });
      eb.bilder[mo.bild] = r.blob; masse[mo.bild] = r;
    }));
    // R12: Stoff- und Borten-Kachel erzeugen (nahtlos gemacht).
    for (const [k, art] of [['stoff', 'xy'], ['borte', 'x']]) {
      const e = eb[k]; if (!e) continue;
      try {
        let r;
        const alt = altBild(e.bild);
        if (alt) { const bmp = await createImageBitmap(alt); r = {blob: alt, w: bmp.width, h: bmp.height}; bmp.close(); }
        else { const g = await hilfe.motivBild({beschreibung: e.beschreibung, stil: eb.stil, format: art === 'x' ? 'quer' : 'quadrat', flaeche: true, kachel: art === 'xy', borte: art === 'x'}); r = await nahtlos(g.blob, art); }
        eb.bilder[e.bild] = r.blob; e.verh = art === 'x' ? r.w / r.h : r.h / r.w;
      } catch (err) { console.warn(k + ' konnte nicht erzeugt werden', err); delete eb[k]; }
    }
    // Endgültige Grösse: Bild proportional in den geplanten Rahmen (Fläche: Zone ganz bedecken).
    for (const mo of eb.motive) {
      const r = mo.bild && masse[mo.bild]; if (!r) continue;
      const verh = r.h / r.w;
      if (mo.art === 'flaeche') {
        const zd = mo.zone.startsWith('aermel') ? z.aermel : z[mo.zone] || z.vorne, W = zd.breite + 6, H = zd.hoehe + 6, sc = Math.max(W / r.w, H / r.h);
        mo.x = 0; mo.y = zd.hoehe / 2; mo.b = r.w * sc; mo.h = r.h * sc; mo.drehung = 0;
      } else if (mo.art !== 'used') {
        if (mo.h == null) mo.h = mo.b * verh;
        else { const sc = Math.min(mo.b / r.w, mo.h / r.h); mo.b = r.w * sc; mo.h = r.h * sc; }
      }
    }
    // R12: Motive vollständig auf dem Teil halten (nicht über Saum/Naht hinaus abgeschnitten), wenn sie hineinpassen.
    for (const mo of eb.motive) {
      if (mo.art === 'flaeche' || mo.zone === 'kapuze' || mo.zone === 'kragen') continue;
      const zd = mo.zone.startsWith('aermel') ? z.aermel : z[mo.zone]; if (!zd) continue;
      const hh = (mo.h || mo.b) / 2, hb = mo.b / 2;
      if (2 * hh <= zd.hoehe - 2) mo.y = clamp(mo.y, hh + 1, zd.hoehe - 1.5 - hh);
      if (!mo.zone.startsWith('aermel') && 2 * hb <= zd.breite - 2) mo.x = clamp(mo.x, -zd.breite / 2 + 1 + hb, zd.breite / 2 - 1 - hb);
    }
    return eb;
  }

  // ---------------------------------------------------------------- R12: Rekonstruktion für Designs OHNE Ebenen
  // (Designs vor R11 und Seite „Eigenes Bild“): Die KI liest aus dem fertigen Shirt-Bild den Bauplan ab
  // (Stofffarbe, Muster, jedes Motiv mit Position/Grösse in cm). Formen werden Vektor, Illustrationen werden
  // aus dem Shirt-Bild flach nachgezeichnet, Kundenbilder werden unverändert übernommen.
  const API = () => window.SHIRTBOX_API || 'https://black-snow-2fdf.r-n.workers.dev';
  async function jpegFuerKi(blob, max = 1536) {
    const bmp = await createImageBitmap(blob), f = Math.min(1, max / Math.max(bmp.width, bmp.height)), c = canvas(bmp.width * f, bmp.height * f), x = c.getContext('2d');
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
    return toBlob(c, 'image/jpeg', 0.9);
  }
  const alsDataUrl = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });
  const BEREICH = {front: 'Vorderseite', back: 'Rückseite', sleeveL: 'linker Ärmel', sleeveR: 'rechter Ärmel', left: 'linker Ärmel', right: 'rechter Ärmel'};
  async function rekonstruiere({blob, modell, originale = [], signal} = {}) {
    if (!(blob instanceof Blob)) throw Error('Kein Shirt-Bild');
    const z = zonen(modell), ref = await jpegFuerKi(blob);
    const fotos = originale.map(o => o?.file || o).filter(f => f instanceof Blob);
    const kundenbilder = originale.filter(o => (o?.file || o) instanceof Blob).map(o => `Kundenbild auf ${BEREICH[o.region] || o.region || 'dem Shirt'}${o.file?.name ? ' (' + o.file.name + ')' : ''}`);
    const r = await fetch(`${API()}/plan`, {method: 'POST', headers: {'Content-Type': 'application/json'}, signal: signal || AbortSignal.timeout(170000),
      body: JSON.stringify({modell, zonen: zonenText(modell), bild: await alsDataUrl(ref), kundenbilder, brustbreite: z.vorne.breite})});
    const res = await r.json().catch(() => ({}));
    if (!r.ok || !res.plan) throw Error(res.error || `Rekonstruktion: HTTP ${r.status}`);
    const motivBild = async spec => {
      const body = new FormData(); body.set('mode', 'motiv'); body.set('prompt', spec.beschreibung); body.set('stil', spec.stil || ''); body.set('format', spec.format || 'quadrat');
      if (spec.flaeche) body.set('flaeche', '1'); if (spec.kachel) body.set('kachel', '1'); if (spec.borte) body.set('borte', '1'); body.set('referenz', ref, 'shirt.jpg');
      const a = await fetch(`${API()}/generate`, {method: 'POST', body, signal: signal || AbortSignal.timeout(195000)}), d = await a.json().catch(() => ({}));
      if (!a.ok) throw Error(d.error || 'Motiv konnte nicht nachgezeichnet werden');
      const b64 = d.data?.[0]?.b64_json; if (!b64) throw Error('Kein Motiv zurückgegeben');
      const bin = atob(b64), bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return {blob: new Blob([bytes], {type: 'image/png'}), schluessel: a.headers.get('X-Shirtbox-Schluessel') || null};
    };
    const eb = await ausPlan(res.plan, {modell, fotos, motivBild});
    eb.rekonstruiert = true;
    return eb;
  }

  // Bauplan für die KI (ohne Bilder), um Änderungen auf dem bisherigen Design aufzubauen.
  const planOhneBilder = eb => eb?.plan || null;

  window.ShirtboxEbenen = {vorschauFlach, vorschauFoto, nahtlos, rekonstruiere, FORMEN, zonen, zonenText, zeichenliste, zeichne, bilderVon, vorschau, ausPlan, freistellen, textBild, formPolys, einheit, zonenAbbildung, planOhneBilder, bbox};
})();
