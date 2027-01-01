// ShirtBOX R10 – Automatische Druckvorbereitung (läuft im Browser der Bestellseite).
//
// R10d: Die Schnittteile entstehen 1:1 aus dem Shirt-Bild des Kunden (gleiche Pixel, gleiche Farben).
// Vorder- und Rückenteil kommen aus der Vorder- bzw. Rückansicht, die Ärmel aus beiden Ansichten
// (vordere Ärmelhälfte aus der Vorderansicht, hintere aus der Rückansicht), Kragen/Kapuze/Bündchen aus
// den passenden Bildstellen. Die Bildbereiche werden anhand fester Messpunkte (Halsansatz, Schulter, Achsel,
// Saum) auf die Form des Schnittteils gestreckt – so liegt z. B. der Drachenkopf auf dem Schnittteil an der
// gleichen Stelle unter dem Kragen wie im Bild. Keine KI, keine Farbänderung.
// R10g: Bei Stoffmuster + Motiven werden die Teile FLACH neu aufgebaut (siehe Abschnitt "R10g" weiter unten):
// Muster ohne Falten/Schatten, Motive unverzerrt an gleicher Stelle. Bilder über das ganze Shirt (Szenen) bleiben beim alten Weg.
// Beschnitt geht jetzt sicher nach AUSSEN (vorher lag er bei allen Teilen 3 mm innerhalb der Schnittlinie).
// Pro Druckvorlagengrösse eine PDF-Seite in Originalgrösse, Schnittlinie als Sonderfarbe "CutContour".
(() => {
  'use strict';
  const S = window.ShirtboxSchnitt;
  if (!S) { console.error('schnittmuster-daten.js fehlt'); return; }
  const P = S.PARAMETER;
  const PT = 72 / 2.54;              // pt pro cm
  const MAX_PIXELS = 8e6;            // Obergrenze pro Druckbild (Speicher iPhone, Mailgrösse)
  const PDF_PX = 20, PDF_Q = 0.82;     // R16: Druckbogen-PDF der flachen Teile (klein, fürs Mail)
  const PX_FLACH = 59;               // R19: flache KI-Druckteile auf 59 px/cm (150 dpi) hochgerechnet und nachgeschärft
  const MAX_BOGEN = 14e6;            // R19: grösstes Druckbild im Druckbogen (Speichergrenze iPhone ca. 16.7 Mio. Pixel)
  const BOGEN_MB = 10.5;             // R19: Druckbogen-PDF höchstens ca. 10.5 MB (Mailgrenze 12 MB je Datei)
  // R19: Unscharf maskieren – macht Kanten nach dem Hochrechnen wieder knackig (Box-Weichzeichner x/y).
  function schaerfen(c, radius, menge) {
    try {
      const x = c.getContext('2d', {willReadFrequently: true}), w = c.width, h = c.height, img = x.getImageData(0, 0, w, h), d = img.data, n = w * h;
      const tmp = new Uint16Array(n), blur = new Uint8ClampedArray(n), r = Math.max(1, Math.round(radius)), k = 2 * r + 1;
      for (let ch = 0; ch < 3; ch++) {
        for (let y = 0; y < h; y++) { const row = y * w; let s = 0; for (let i = -r; i <= r; i++) s += d[(row + Math.min(w - 1, Math.max(0, i))) * 4 + ch];
          for (let i = 0; i < w; i++) { tmp[row + i] = s; s += d[(row + Math.min(w - 1, i + r + 1)) * 4 + ch] - d[(row + Math.max(0, i - r)) * 4 + ch]; } }
        for (let i = 0; i < w; i++) { let s = 0; for (let y = -r; y <= r; y++) s += tmp[Math.min(h - 1, Math.max(0, y)) * w + i];
          for (let y = 0; y < h; y++) { blur[y * w + i] = s / (k * k); s += tmp[Math.min(h - 1, y + r + 1) * w + i] - tmp[Math.max(0, y - r) * w + i]; } }
        for (let q = 0; q < n; q++) { const i = q * 4 + ch, v = d[i] + (d[i] - blur[q]) * menge; d[i] = v < 0 ? 0 : v > 255 ? 255 : v; }
      }
      x.putImageData(img, 0, 0);
    } catch (e) { console.warn('Nachschärfen nicht möglich:', e); }
  }
  const farbe = c => { const m = String(c || '').match(/\d+/g); if (!m || m.length < 3) return /#fff/i.test(c) ? 'Weiss (#FFFFFF)' : String(c || 'Weiss'); const h = '#' + m.slice(0, 3).map(v => (+v).toString(16).padStart(2, '0')).join('').toUpperCase(); return `${h} (RGB ${m.slice(0, 3).join(', ')})`; };
  const LABEL = 1.6;                 // Platz für die Beschriftung über jedem Teil (cm)

  // ---------------------------------------------------------------- Geometrie
  const bbox = pts => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const [x, y] of pts) { if (x < a) a = x; if (y < b) b = y; if (x > c) c = x; if (y > d) d = y; } return [a, b, c, d]; };
  const area = pts => pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;

  // Kontur um d cm nach aussen versetzen (für den Beschnitt).
  function offset(pts, d) {
    const n = pts.length, sign = area(pts) > 0 ? -1 : 1, out = [];
    for (let i = 0; i < n; i++) {
      const a = pts[(i - 1 + n) % n], p = pts[i], b = pts[(i + 1) % n];
      const n1 = norm2(p[1] - a[1], a[0] - p[0]), n2 = norm2(b[1] - p[1], p[0] - b[0]);
      let mx = n1[0] + n2[0], my = n1[1] + n2[1]; const ml = Math.hypot(mx, my) || 1; mx /= ml; my /= ml;
      const cos = Math.max(0.5, mx * n1[0] + my * n1[1]);
      out.push([p[0] + sign * mx * d / cos, p[1] + sign * my * d / cos]);
    }
    return out;
  }
  // Sicher nach innen (d<0) bzw. aussen (d>0) versetzen, unabhängig von der Laufrichtung der Kontur.
  function versatz(pts, d) {
    const a = offset(pts, Math.abs(d)), b = offset(pts, -Math.abs(d)), A = Math.abs(area(a)), B = Math.abs(area(b));
    return d >= 0 ? (A >= B ? a : b) : (A <= B ? a : b);
  }
  function norm2(x, y) { const l = Math.hypot(x, y) || 1; return [x / l, y / l]; }

  function faktor(regel, tabelle, groesse) {
    if (regel === 1) return {f: 1, ex: false};
    const [mass, halb] = regel.split('/');
    const a = S.wert(tabelle, mass, groesse), b = S.wert(tabelle, mass, P.grundgroesse);
    let f = a.wert / b.wert; if (halb) f = 1 + (f - 1) / 2;
    return {f, ex: a.extrapoliert};
  }

  // Schnittteile eines Modells auf eine Druckgrösse gradieren. Nahtzugabe bleibt konstant.
  function gradiere(modell, groesse) {
    const m = S.MODELLE[modell]; if (!m) throw Error('Kein Schnitt für Modell ' + modell);
    const sa = P.nahtzugabe; let extrapoliert = false; const masse = {};
    for (const k of ['A', 'B', 'C', 'D']) if (S.TABELLEN[m.tabelle][k]) { const w = S.wert(m.tabelle, k, groesse); masse[k] = w.wert; extrapoliert ||= w.extrapoliert; }
    const teile = S.TEILE[modell].map(t => {
      const regel = S.GRADIERUNG[t.group], fw = faktor(regel.w, m.tabelle, groesse), fh = faktor(regel.h, m.tabelle, groesse);
      const R = t.artBox || bbox(t.pts), rw = R[2] - R[0], rh = R[3] - R[1];
      const sx = ((rw - 2 * sa) * fw.f + 2 * sa) / rw, sy = ((rh - 2 * sa) * fh.f + 2 * sa) / rh;
      const cx = (R[0] + R[2]) / 2, top = R[1];
      const tf = ([x, y]) => [cx + (x - cx) * sx, top + (y - top) * sy];
      const pts = t.pts.map(tf), ab = t.artBox ? [...tf([t.artBox[0], t.artBox[1]]), ...tf([t.artBox[2], t.artBox[3]])] : null;
      return {id: t.id, name: t.name, art: t.art, hidden: !!t.hidden, artShift: t.artShift || 0, pts, artBox: ab};
    });
    return {modell, groesse, teile, extrapoliert, masse};
  }


  // Teile spaltenweise auf den Druckbogen legen (Höhe wie Hersteller-PDF, Breite nach Bedarf).
  function lege(teile) {
    const b = P.beschnitt, gap = P.abstand, rand = P.rand;
    const items = teile.map(t => { const bb = bbox(t.pts); return {t, bb, w: bb[2] - bb[0] + 2 * b, h: bb[3] - bb[1] + 2 * b + LABEL}; })
      .sort((x, y) => y.h - x.h);
    const hoehe = Math.max(P.blatthoehe - 2 * rand, ...items.map(i => i.h));
    const cols = [];
    for (const it of items) {
      let best = null, cost = it.w;
      for (const c of cols) if (c.y + it.h <= hoehe + 1e-6) { const k = Math.max(0, it.w - c.w); if (k < cost) { cost = k; best = c; } }
      if (!best) { best = {y: 0, w: 0, items: []}; cols.push(best); }
      best.w = Math.max(best.w, it.w); it.y = rand + best.y; best.y += it.h + gap; best.items.push(it);
    }
    let cx = rand; for (const c of cols) { for (const it of c.items) it.x = cx; cx += c.w + gap; }
    for (const c of cols) for (const it of c.items) it.w = c.w;
    const breite = cols.length ? cx - gap + rand : 2 * rand;
    const placed = items.map(it => {
      const dx = it.x + b - it.bb[0] + (it.w - (it.bb[2] - it.bb[0] + 2 * b)) / 2, dy = it.y + LABEL + b - it.bb[1];
      const pts = it.t.pts.map(([x, y]) => [x + dx, y + dy]), bleed = it.t.bleed.map(([x, y]) => [x + dx, y + dy]);
      const ib = it.t.bildBox;
      return {...it.t, pts, bleed, bildBox: [ib[0] + dx, ib[1] + dy, ib[2] + dx, ib[3] + dy], label: [it.x, it.y + LABEL * 0.7]};
    });
    return {breite: Math.ceil(breite), hoehe: Math.max(P.blatthoehe, Math.ceil(hoehe + 2 * rand)), teile: placed};
  }

  // ---------------------------------------------------------------- Shirt-Bild -> Schnittteil (1:1)
  function canvas(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
  function toBlob(c, type, q) { return new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(Error('Bild konnte nicht erzeugt werden')), type, q)); }

  // Shirt-Bild laden. Der graue Hintergrund rund um die Shirts wird mit der nächstgelegenen Stofffarbe
  // aufgefüllt, damit Beschnitt und Nahtränder keine grauen Stellen bekommen. Die Stoffpixel bleiben unverändert.
  async function quelle(blob) {
    const bmp = await createImageBitmap(blob), W = bmp.width, H = bmp.height, c = canvas(W, H), x = c.getContext('2d', {willReadFrequently: true});
    x.drawImage(bmp, 0, 0); bmp.close();
    const img = x.getImageData(0, 0, W, H), d = img.data, n = W * H, filled = new Uint8Array(n);
    const corners = [[2, 2], [W - 3, 2], [2, H - 3], [W - 3, H - 3]].map(([a, b]) => (b * W + a) * 4);
    const bg = [0, 1, 2].map(k => corners.map(i => d[i + k]).sort((p, q) => p - q)[1]);
    // R10h: Stoff = alles, was nicht vom Rand aus erreichbarer (auch verlaufender) Hintergrund ist.
    filled.set(stoffmaske({d, W, H}));
    // Unterste Stoffzeile je Bildspalte (für den gerundeten Saum im Bild).
    const unten = new Int16Array(W).fill(-1);
    for (let xx = 0; xx < W; xx++) for (let y = H - 1; y > H * 0.5; y--) if (filled[y * W + xx]) { unten[xx] = y; break; }
    // Linke/rechte Stoffkante je Zeile und Bildhälfte (Seitennaht nie ausserhalb des Stoffs abtasten).
    const kante = [0, 1].map(h2 => { const L = new Int16Array(H).fill(-1), R = new Int16Array(H).fill(-1), a = h2 ? W >> 1 : 0, b = h2 ? W : W >> 1;
      for (let y = 0; y < H; y++) { for (let xx = a; xx < b; xx++) if (filled[y * W + xx]) { L[y] = xx; break; } for (let xx = b - 1; xx >= a; xx--) if (filled[y * W + xx]) { R[y] = xx; break; } }
      return {L, R}; });
    // Kante des Shirts 2 Pixel nach innen ignorieren (Kantenglättung/Schatten mit Grauanteil).
    let edge = filled.slice();
    for (let r = 0; r < 2; r++) { const nx = edge.slice(); for (let y = 1; y < H - 1; y++) for (let xx = 1; xx < W - 1; xx++) { const p = y * W + xx; if (edge[p] && (!edge[p - 1] || !edge[p + 1] || !edge[p - W] || !edge[p + W])) nx[p] = 0; } edge = nx; }
    let cur = edge, rest = 60;
    while (rest--) {
      const nx = cur.slice(); let changed = 0;
      for (let y = 1; y < H - 1; y++) for (let xx = 1; xx < W - 1; xx++) {
        const p = y * W + xx; if (cur[p]) continue;
        let r = 0, g = 0, b = 0, k = 0;
        for (const q of [p - 1, p + 1, p - W, p + W]) if (cur[q]) { r += d[q * 4]; g += d[q * 4 + 1]; b += d[q * 4 + 2]; k++; }
        if (k) { d[p * 4] = r / k; d[p * 4 + 1] = g / k; d[p * 4 + 2] = b / k; nx[p] = 1; changed++; }
      }
      cur = nx; if (!changed) break;
    }
    return {d, W, H, unten, kante, fx: W / 1536, fy: H / 1024};
  }

  // Catmull-Rom (bikubisch) abtasten – scharf, ohne Farbverschiebung.
  function sample(q, x, y, out, o) {
    const {d, W, H} = q;
    x = Math.min(W - 1.001, Math.max(0, x)); y = Math.min(H - 1.001, Math.max(0, y));
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    const w = t => { const t2 = t * t, t3 = t2 * t; return [-0.5 * t3 + t2 - 0.5 * t, 1.5 * t3 - 2.5 * t2 + 1, -1.5 * t3 + 2 * t2 + 0.5 * t, 0.5 * t3 - 0.5 * t2]; };
    const wx = w(fx), wy = w(fy);
    for (let k = 0; k < 3; k++) {
      let s = 0;
      for (let j = 0; j < 4; j++) { const yy = Math.min(H - 1, Math.max(0, iy - 1 + j)); let r = 0; for (let i = 0; i < 4; i++) { const xx = Math.min(W - 1, Math.max(0, ix - 1 + i)); r += wx[i] * d[(yy * W + xx) * 4 + k]; } s += wy[j] * r; }
      out[o + k] = s; out[o + 3] = 255;
    }
  }

  const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  function keymap(t, src, y) { // stückweise linear, an den Enden verlängert
    let i = 0; while (i < t.length - 2 && y > t[i + 1]) i++;
    return src[i] + (y - t[i]) * (src[i + 1] - src[i]) / ((t[i + 1] - t[i]) || 1);
  }
  function xAt(poly, y) {
    let i = 0; while (i < poly.length - 2 && y > poly[i + 1][1]) i++;
    const a = poly[i], b = poly[i + 1]; return a[0] + (y - a[1]) * (b[0] - a[0]) / ((b[1] - a[1]) || 1);
  }
  // Breite des Schnittteils je Zeile (äusserste Schnittpunkte).
  function spannen(pts) {
    const bb = bbox(pts), N = 600, l = new Float64Array(N + 1), r = new Float64Array(N + 1);
    for (let k = 0; k <= N; k++) {
      const y = bb[1] + (bb[3] - bb[1]) * Math.min(0.999, Math.max(0.001, k / N)); let mn = Infinity, mx = -Infinity;
      for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; if ((a[1] - y) * (b[1] - y) <= 0 && a[1] !== b[1]) { const x = a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1]); mn = Math.min(mn, x); mx = Math.max(mx, x); } }
      l[k] = mn; r[k] = mx;
    }
    for (const arr of [l, r]) for (let k = 0; k <= N; k++) if (!isFinite(arr[k])) arr[k] = k ? arr[k - 1] : bb[arr === l ? 0 : 2];
    const at = (arr, y) => { const t = (y - bb[1]) / (bb[3] - bb[1]) * N, k = Math.min(N - 1, Math.max(0, Math.floor(t))); return arr[k] + (arr[k + 1] - arr[k]) * Math.min(1, Math.max(0, t - k)); };
    return {bb, tl: y => at(l, y), tr: y => at(r, y), l, r, N};
  }

  // Rumpf (Vorder- oder Rückenteil): Halsansatz, Schulter, Achsel und Saum des Teils werden auf die
  // gleichen Punkte im Bild gelegt; dazwischen zeilenweise von Seitennaht zu Seitennaht gestreckt.
  function rumpf(pts, v, q, saumAusBild) {
    const sp = spannen(pts), [x0, y0, x1, y1] = sp.bb, h = y1 - y0;
    const top = pts.filter(p => p[1] < y0 + 0.3 * h);
    const shL = top.reduce((a, p) => p[0] < a[0] ? p : a), shR = top.reduce((a, p) => p[0] > a[0] ? p : a), ySh = (shL[1] + shR[1]) / 2;
    const med = arr => { const v2 = []; for (let k = Math.round(sp.N * 0.6); k <= Math.round(sp.N * 0.9); k++) v2.push(arr[k]); v2.sort((a, b) => a - b); return v2[v2.length >> 1]; };
    const sideL = med(sp.l), sideR = med(sp.r); let axL = null, axR = null;
    for (let y = ySh + 1; y < y0 + 0.8 * h && (axL === null || axR === null); y += 0.1) { if (axL === null && sp.tl(y) <= sideL + 0.3) axL = y; if (axR === null && sp.tr(y) >= sideR - 0.3) axR = y; }
    const yAx = ((axL ?? ySh + 0.25 * h) + (axR ?? ySh + 0.25 * h)) / 2;
    const fx = q.fx, fy = q.fy, P2 = p => [p[0] * fx, p[1] * fy];
    // Höhe linear vom Halsansatz bis zum Saum (Proportionen wie im Bild); Schulter/Achsel bestimmen nur die Seitenlinie.
    const tk0 = [y0, ySh, yAx, y1], sk = [(v.neck[0][1] + v.neck[1][1]) / 2 * fy, (v.sh[0][1] + v.sh[1][1]) / 2 * fy, (v.ax[0][1] + v.ax[1][1]) / 2 * fy, v.hemY * fy];
    const side = i => { const n = P2(v.neck[i]), s = P2(v.sh[i]), a = P2(v.ax[i]), m = P2(v.hem[i]); return [[n[0], n[1] - 200], n, s, a, [m[0], v.hemY * fy], [m[0], v.hemY * fy + 200]]; };
    const L = side(0), R = side(1), tk = [y0, y1], skL = [sk[0], sk[3]];
    const halb = v.neck[0][0] * fx < q.W / 2 ? 0 : 1, ke = q.kante[halb];
    const grenzen = sy => { let l = xAt(L, sy), r = xAt(R, sy); const k = Math.round(Math.min(q.H - 1, Math.max(0, sy)));
      if (sy > sk[2] && ke.L[k] >= 0) { l = Math.max(l, ke.L[k] + 3); r = Math.min(r, ke.R[k] - 3); } return [l, r]; };
    // Saum: Das Bild zeigt den Saum gerundet; jede Spalte endet dort, wo der Stoff im Bild endet.
    const bottom = sx => { const k = Math.round(sx), b = q.unten[Math.min(q.W - 1, Math.max(0, k))]; return b > sk[2] + 20 ? b - 2 : sk[3]; };
    return (x, y) => {
      const tl = sp.tl(y), tr = sp.tr(y), u = (x - tl) / ((tr - tl) || 1);
      let sy = keymap(tk, skL, y), [l, r] = grenzen(sy), sx = l + u * (r - l);
      if (saumAusBild) {
        for (let k = 0; k < 2; k++) { sy = sk[0] + (y - y0) / (y1 - y0) * (bottom(sx) - sk[0]); [l, r] = grenzen(sy); sx = l + u * (r - l); }
      }
      return [sx, sy];
    };
  }

  // Ärmel: linke Hälfte des Teils aus der einen Ansicht, rechte Hälfte aus der anderen.
  // Mittellinie des Ärmels = Oberkante im Bild (Schulter -> Ärmelende), Seitenkanten = Unterseite (Achsel -> Ärmelende).
  function aermel(pts, vL, iL, vR, iR, q) {
    const bb = bbox(pts), C0 = pts.reduce((a, p) => p[1] < a[1] ? p : a);
    const low = pts.filter(p => p[1] > bb[3] - 0.6), HL = low.reduce((a, p) => p[0] < a[0] ? p : a), HR = low.reduce((a, p) => p[0] > a[0] ? p : a);
    const C1 = [(HL[0] + HR[0]) / 2, Math.max(HL[1], HR[1])];
    const UL = pts.reduce((a, p) => p[0] < a[0] ? p : a), UR = pts.reduce((a, p) => p[0] > a[0] ? p : a);
    const P2 = p => [p[0] * q.fx, p[1] * q.fy];
    const src = (v, i) => ({s: P2(v.sh[i]), t: P2(v.sleeve[i].top), a: P2(v.ax[i]), b: P2(v.sleeve[i].bot)});
    const SL = src(vL, iL), SR = src(vR, iR);
    function inv(A, B, Cc, D, p) { // (u,v) mit f(u,v)=p, f bilinear über A(0,0) B(1,0) Cc(1,1) D(0,1)
      let u = 0.5, v = 0.5;
      for (let k = 0; k < 12; k++) {
        const fx = (1 - v) * ((1 - u) * A[0] + u * B[0]) + v * ((1 - u) * D[0] + u * Cc[0]) - p[0];
        const fy = (1 - v) * ((1 - u) * A[1] + u * B[1]) + v * ((1 - u) * D[1] + u * Cc[1]) - p[1];
        const du = [(1 - v) * (B[0] - A[0]) + v * (Cc[0] - D[0]), (1 - v) * (B[1] - A[1]) + v * (Cc[1] - D[1])];
        const dv = [((1 - u) * D[0] + u * Cc[0]) - ((1 - u) * A[0] + u * B[0]), ((1 - u) * D[1] + u * Cc[1]) - ((1 - u) * A[1] + u * B[1])];
        const det = du[0] * dv[1] - du[1] * dv[0]; if (Math.abs(det) < 1e-9) break;
        u -= (fx * dv[1] - fy * dv[0]) / det; v -= (du[0] * fy - du[1] * fx) / det;
      }
      return [Math.min(1.3, Math.max(-0.3, u)), Math.min(1.3, Math.max(-0.3, v))];
    }
    const map = (S2, u, v) => lerp(lerp(S2.s, S2.t, v), lerp(S2.a, S2.b, v), u);
    // Höhe je Spalte: Ärmelkugel (oben, an die Armlochnaht genäht) = Naht im Bild, Saum (unten) = Ärmelende im Bild.
    const N = 400, top = new Float64Array(N + 1), bot = new Float64Array(N + 1);
    for (let k = 0; k <= N; k++) {
      const x = bb[0] + (bb[2] - bb[0]) * Math.min(0.999, Math.max(0.001, k / N)); let mn = Infinity, mx = -Infinity;
      for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; if ((a[0] - x) * (b[0] - x) <= 0 && a[0] !== b[0]) { const y = a[1] + (x - a[0]) * (b[1] - a[1]) / (b[0] - a[0]); mn = Math.min(mn, y); mx = Math.max(mx, y); } }
      top[k] = isFinite(mn) ? mn : bb[1]; bot[k] = isFinite(mx) ? mx : bb[3];
    }
    const spalte = x => { const t = (x - bb[0]) / (bb[2] - bb[0]) * N, k = Math.min(N - 1, Math.max(0, Math.floor(t))), f = Math.min(1, Math.max(0, t - k)); return [top[k] + (top[k + 1] - top[k]) * f, bot[k] + (bot[k + 1] - bot[k]) * f]; };
    const BAND = 0.12; // weicher Übergang zwischen Vorder- und Rückansicht entlang der Ärmel-Oberkante
    return (x, y) => {
      const left = (C1[0] - C0[0]) * (y - C0[1]) - (C1[1] - C0[1]) * (x - C0[0]) > 0;
      const [u] = left ? inv(C0, UL, HL, C1, [x, y]) : inv(C0, UR, HR, C1, [x, y]);
      const [ct, cb] = spalte(x), v = Math.min(1.1, Math.max(-0.1, (y - ct) / ((cb - ct) || 1)));
      const a = map(left ? SL : SR, u * 0.9, v);
      if (u >= BAND) return a;
      const b = map(left ? SR : SL, -u * 0.9, v);
      return [a[0], a[1], b[0], b[1], 0.5 + 0.5 * u / BAND];
    };
  }

  // Rechteckiger Bildausschnitt -> Teil (Kragen, Kapuze, Bündchen). Mehrere Ausschnitte nebeneinander möglich.
  function ausschnitt(pts, rects, q) {
    const bb = bbox(pts), n = rects.length;
    return (x, y) => {
      let u = (x - bb[0]) / ((bb[2] - bb[0]) || 1) * n; const i = Math.min(n - 1, Math.max(0, Math.floor(u))); u -= i;
      const v = (y - bb[1]) / ((bb[3] - bb[1]) || 1), r = rects[i];
      return [(r[0] + u * (r[2] - r[0])) * q.fx, (r[1] + v * (r[3] - r[1])) * q.fy];
    };
  }

  function abbildung(modell, teil, alle, q) {
    const V = S.VORLAGEN[modell], id = teil.id;
    const vorne = alle.find(t => t.id === 'frontRef') || alle.find(t => t.id === 'front');
    if (['front', 'pocket', 'frontRef', 'frontL', 'frontR'].includes(id)) {
      const f = rumpf(vorne.pts, V.F, q, V.saumAusBild !== false), dx = teil.artShift || 0;
      return (x, y) => f(x + dx, y);
    }
    if (id === 'back') return rumpf(teil.pts, V.B, q, V.saumAusBild !== false);
    // Ärmel des Trägers links: in der Vorderansicht rechts im Bild (1), in der Rückansicht links (0).
    if (id === 'sleeveL') return aermel(teil.pts, V.F, 1, V.B, 0, q);
    if (id === 'sleeveR') return aermel(teil.pts, V.F, 0, V.B, 1, q);
    if (id === 'hoodL' || id === 'hoodR') { const k = V.kapuze, m = (k[0] + k[2]) / 2; return ausschnitt(teil.pts, [id === 'hoodL' ? [k[0], k[1], m, k[3]] : [m, k[1], k[2], k[3]]], q); }
    if (id === 'cuffL') return ausschnitt(teil.pts, [V.manschette[1]], q);
    if (id === 'cuffR') return ausschnitt(teil.pts, [V.manschette[0]], q);
    if (id === 'band') return ausschnitt(teil.pts, V.bund, q);
    return ausschnitt(teil.pts, [V.kragen], q); // Halsbündchen, Kragen, Stehkragen
  }

  // Druckbild eines Teils (Beschnitt-Rechteck) Pixel für Pixel aus dem Shirt-Bild berechnen.
  function rendere(teil, f, q) {
    const box = bbox(teil.bleed), wcm = box[2] - box[0], hcm = box[3] - box[1];
    let D = P.pxProCm; if (wcm * hcm * D * D > MAX_PIXELS) D = Math.sqrt(MAX_PIXELS / (wcm * hcm));
    const c = canvas(wcm * D, hcm * D), x = c.getContext('2d'), img = x.createImageData(c.width, c.height), o = img.data, tmp = new Float64Array(4);
    for (let j = 0; j < c.height; j++) {
      const y = box[1] + (j + 0.5) / D;
      for (let i = 0; i < c.width; i++) {
        const r = f(box[0] + (i + 0.5) / D, y), k = (j * c.width + i) * 4;
        sample(q, r[0], r[1], o, k);
        if (r.length === 5) { sample(q, r[2], r[3], tmp, 0); for (let c2 = 0; c2 < 3; c2++) o[k + c2] = o[k + c2] * r[4] + tmp[c2] * (1 - r[4]); }
      }
    }
    x.putImageData(img, 0, 0);
    return {canvas: c, box, D};
  }

  // ---------------------------------------------------------------- R10g: FLACHE Schnittteile
  // Das Shirt-Bild ist ein Foto mit Falten, Schatten und Perspektive. Statt es auf die Schnittteile zu
  // verzerren, wird jedes Teil neu und flach aufgebaut:
  //  1. Stoffmuster: Ein sauberes Stück Stoff wird aus dem Bild genommen, Licht/Schatten herausgerechnet und
  //     die Wiederholung (Rapport) des Musters bestimmt. Daraus entsteht ein nahtloses Muster, das jedes Teil
  //     ohne Falten füllt (einfarbiger Stoff -> exakt die Stofffarbe).
  //  2. Motive (z. B. goldene Sterne, Schriftzüge): Alles, was sich klar vom Stoffmuster abhebt, wird einzeln
  //     ausgeschnitten und unverzerrt in Originalproportion an die gleiche Stelle auf das Schnittteil gesetzt.
  // Farben bleiben die Farben des Shirt-Bilds (nur Schatten werden ausgeglichen).

  const srgbLin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const LIN = new Float32Array(256).map((_, i) => srgbLin(i));
  function lab(r, g, b) {
    const R = LIN[r], G = LIN[g], B = LIN[b];
    const X = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047, Y = R * 0.2126 + G * 0.7152 + B * 0.0722, Z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
    const f = t => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
    const fx = f(X), fy = f(Y), fz = f(Z);
    return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
  }

  function rohbild(bmp) {
    const W = bmp.width, H = bmp.height, c = canvas(W, H), x = c.getContext('2d', {willReadFrequently: true});
    x.drawImage(bmp, 0, 0);
    return {d: x.getImageData(0, 0, W, H).data, W, H};
  }

  // Stoffmaske (alles ausser Hintergrund, Löcher geschlossen) + um r Pixel verkleinerte Innenmaske.
  function stoffmaske(img) {
    // Hintergrund = vom Bildrand aus erreichbare, graue (unbunte) Fläche mit weichem Verlauf.
    // So wird auch ein Verlauf-Hintergrund (z. B. Polo-Vorlage: Ecken dunkler, Mitte heller) sicher erkannt.
    const {d, W, H} = img, n = W * H;
    const corners = [[2, 2], [W - 3, 2], [2, H - 3], [W - 3, H - 3]].map(([a, b]) => (b * W + a) * 4);
    const cl = corners.map(i => (d[i] + d[i + 1] + d[i + 2]) / 3), lo = Math.min(...cl) - 30, hi = Math.max(...cl) + 45;
    const kand = new Uint8Array(n);
    for (let p = 0; p < n; p++) { const i = p * 4, r = d[i], g = d[i + 1], b = d[i + 2], l = (r + g + b) / 3; kand[p] = Math.max(r, g, b) - Math.min(r, g, b) <= 14 && l >= lo && l <= hi ? 1 : 0; }
    const aussen = new Uint8Array(n), st = [];
    const schritt = (p, q) => Math.abs(d[p * 4] - d[q * 4]) + Math.abs(d[p * 4 + 1] - d[q * 4 + 1]) + Math.abs(d[p * 4 + 2] - d[q * 4 + 2]) <= 12;
    for (let xx = 0; xx < W; xx++) for (const p of [xx, (H - 1) * W + xx]) if (kand[p] && !aussen[p]) { aussen[p] = 1; st.push(p); }
    for (let y = 0; y < H; y++) for (const p of [y * W, y * W + W - 1]) if (kand[p] && !aussen[p]) { aussen[p] = 1; st.push(p); }
    while (st.length) {
      const p = st.pop(), xx = p % W;
      for (const q of [xx > 0 ? p - 1 : -1, xx < W - 1 ? p + 1 : -1, p - W, p + W]) if (q >= 0 && q < n && !aussen[q] && kand[q] && schritt(p, q)) { aussen[q] = 1; st.push(q); }
    }
    const stoff = new Uint8Array(n); for (let p = 0; p < n; p++) stoff[p] = aussen[p] ? 0 : 1;
    // Kleine Inseln (Krümel im Hintergrund) entfernen: nur grosse zusammenhängende Stoffflächen behalten.
    const lbl = new Int32Array(n), groesse = [0]; let id = 0;
    for (let p0 = 0; p0 < n; p0++) { if (!stoff[p0] || lbl[p0]) continue; id++; let c = 0; const s2 = [p0]; lbl[p0] = id; while (s2.length) { const p = s2.pop(), xx = p % W; c++; for (const q of [xx > 0 ? p - 1 : -1, xx < W - 1 ? p + 1 : -1, p - W, p + W]) if (q >= 0 && q < n && stoff[q] && !lbl[q]) { lbl[q] = id; s2.push(q); } } groesse.push(c); }
    const gross = Math.max(...groesse) * 0.05; for (let p = 0; p < n; p++) if (stoff[p] && groesse[lbl[p]] < gross) stoff[p] = 0;
    return stoff;
  }
  function erodiere(m, W, H, r) {
    let cur = m;
    for (let k = 0; k < r; k++) { const nx = cur.slice(); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = y * W + x; if (cur[p] && (x === 0 || y === 0 || x === W - 1 || y === H - 1 || !cur[p - 1] || !cur[p + 1] || !cur[p - W] || !cur[p + W])) nx[p] = 0; } cur = nx; }
    return cur;
  }
  function dilatiere(m, W, H, r) {
    let cur = m;
    for (let k = 0; k < r; k++) { const nx = cur.slice(); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = y * W + x; if (!cur[p] && ((x > 0 && cur[p - 1]) || (x < W - 1 && cur[p + 1]) || (y > 0 && cur[p - W]) || (y < H - 1 && cur[p + W]))) nx[p] = 1; } cur = nx; }
    return cur;
  }

  // Grösstes sauberes Quadrat in einem Rechteck (dynamische Programmierung), max. Kantenlänge cap.
  function quadrat(ok, W, rect, cap) {
    const [x0, y0, x1, y1] = rect.map(Math.round), w = x1 - x0, h = y1 - y0; if (w < 4 || h < 4) return null;
    const s = new Uint16Array(w * h); let best = null;
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const p = (y0 + j) * W + x0 + i; if (!ok[p]) continue;
      const v = i && j ? Math.min(cap, 1 + Math.min(s[j * w + i - 1], s[(j - 1) * w + i], s[(j - 1) * w + i - 1])) : 1; s[j * w + i] = v;
      const qx = x0 + i - v + 1, qy = y0 + j - v + 1, dist = Math.hypot(qx + v / 2 - cx, qy + v / 2 - cy);
      if (!best || v > best.s || (v === best.s && dist < best.dist)) best = {x: qx, y: qy, s: v, dist};
    }
    return best && best.s >= 12 ? best : null;
  }

  // Stück Stoff herausnehmen, Licht/Schatten herausrechnen (quadratische Helligkeitsfläche).
  function flachesStueck(img, q2) {
    const {d, W} = img, S2 = q2.s, out = new Float32Array(S2 * S2 * 3), L = new Float32Array(S2 * S2);
    for (let j = 0; j < S2; j++) for (let i = 0; i < S2; i++) { const p = ((q2.y + j) * W + q2.x + i) * 4, k = j * S2 + i; out[k * 3] = d[p]; out[k * 3 + 1] = d[p + 1]; out[k * 3 + 2] = d[p + 2]; L[k] = 0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2] + 1; }
    // Least squares: L ~ c0 + c1 x + c2 y + c3 x² + c4 xy + c5 y²
    const A = Array.from({length: 6}, () => new Float64Array(7));
    for (let j = 0; j < S2; j++) for (let i = 0; i < S2; i++) {
      const u = i / S2 - 0.5, v = j / S2 - 0.5, f = [1, u, v, u * u, u * v, v * v], l = L[j * S2 + i];
      for (let a = 0; a < 6; a++) { for (let b = 0; b < 6; b++) A[a][b] += f[a] * f[b]; A[a][6] += f[a] * l; }
    }
    for (let c = 0; c < 6; c++) { let m = c; for (let r = c + 1; r < 6; r++) if (Math.abs(A[r][c]) > Math.abs(A[m][c])) m = r; [A[c], A[m]] = [A[m], A[c]]; const pv = A[c][c] || 1e-9; for (let r = 0; r < 6; r++) if (r !== c) { const f = A[r][c] / pv; for (let k = c; k < 7; k++) A[r][k] -= f * A[c][k]; } }
    const co = A.map((r, i) => r[6] / (r[i] || 1e-9));
    let mean = 0; for (let k = 0; k < S2 * S2; k++) mean += L[k]; mean /= S2 * S2;
    for (let j = 0; j < S2; j++) for (let i = 0; i < S2; i++) {
      const u = i / S2 - 0.5, v = j / S2 - 0.5, fit = co[0] + co[1] * u + co[2] * v + co[3] * u * u + co[4] * u * v + co[5] * v * v, g = mean / Math.max(5, fit), k = (j * S2 + i) * 3;
      for (let c = 0; c < 3; c++) out[k + c] = Math.min(255, out[k + c] * g);
    }
    return {px: out, s: S2};
  }

  // Wiederholung (Rapport) des Musters über die Autokorrelation finden: zwei Gittervektoren a, b.
  function rapport(st) {
    const S2 = st.s, ds = S2 > 140 ? 2 : 1, n = Math.floor(S2 / ds), g = new Float32Array(n * n);
    let m = 0;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let v = 0; for (let b = 0; b < ds; b++) for (let a = 0; a < ds; a++) { const k = ((j * ds + b) * S2 + i * ds + a) * 3; v += 0.299 * st.px[k] + 0.587 * st.px[k + 1] + 0.114 * st.px[k + 2]; } g[j * n + i] = v / ds / ds; m += g[j * n + i]; }
    m /= n * n; let varc = 0; for (let k = 0; k < n * n; k++) { g[k] -= m; varc += g[k] * g[k]; }
    const sd = Math.sqrt(varc / (n * n));
    if (sd < 4) return {art: 'uni'};
    const R = Math.floor(n / 2), C = new Float32Array((R + 1) * (2 * R + 1)).fill(-1), at = (dx, dy) => C[dx * (2 * R + 1) + dy + R];
    for (let dx = 0; dx <= R; dx++) for (let dy = -R; dy <= R; dy++) {
      if (dx === 0 && dy <= 0) continue;
      let s = 0, s1 = 0, s2 = 0;
      for (let j = Math.max(0, -dy); j < Math.min(n, n - dy); j++) for (let i = 0; i < n - dx; i++) { const a = g[j * n + i], b = g[(j + dy) * n + i + dx]; s += a * b; s1 += a * a; s2 += b * b; }
      C[dx * (2 * R + 1) + dy + R] = s / Math.sqrt(s1 * s2 || 1);
    }
    const peaks = [];
    for (let dx = 0; dx <= R; dx++) for (let dy = -R; dy <= R; dy++) {
      const v = at(dx, dy); if (v < 0.3 || Math.hypot(dx, dy) * ds < 5 || Math.hypot(dx, dy) > R * 0.85) continue;
      let max = true; for (let a = -1; a <= 1 && max; a++) for (let b = -1; b <= 1; b++) { if (!a && !b) continue; const x2 = dx + a, y2 = dy + b; if (x2 < 0 || x2 > R || y2 < -R || y2 > R) continue; if (at(x2, y2) > v) { max = false; break; } }
      if (max) peaks.push({x: dx * ds, y: dy * ds, c: v, l: Math.hypot(dx, dy) * ds});
    }
    if (!peaks.length) return {art: 'frei'};
    const top = Math.max(...peaks.map(p => p.c)), gute = peaks.filter(p => p.c >= top * 0.7).sort((p, q) => p.l - q.l);
    const a = gute[0], b = gute.find(p => Math.abs(a.x * p.y - a.y * p.x) / (a.l * p.l) > 0.35);
    if (!b) return {art: 'frei'};
    return {art: 'gitter', a: [a.x, a.y], b: [b.x, b.y], c: Math.min(a.c, b.c)};
  }

  const bilin = (px, s, x, y, out) => {
    x = Math.min(s - 1.001, Math.max(0, x)); y = Math.min(s - 1.001, Math.max(0, y));
    const ix = x | 0, iy = y | 0, fx = x - ix, fy = y - iy, k = (iy * s + ix) * 3;
    for (let c = 0; c < 3; c++) out[c] = (px[k + c] * (1 - fx) + px[k + 3 + c] * fx) * (1 - fy) + (px[k + s * 3 + c] * (1 - fx) + px[k + s * 3 + 3 + c] * fx) * fy;
  };

  // Nahtloses Muster (Kachel in Rapport-Koordinaten). Liefert col(x, y) in Bildpixel-Einheiten.
  function muster(st) {
    const r = rapport(st), S2 = st.s, U = 4;
    let mean = [0, 0, 0]; for (let k = 0; k < S2 * S2; k++) for (let c = 0; c < 3; c++) mean[c] += st.px[k * 3 + c]; mean = mean.map(v => v / S2 / S2);
    if (r.art === 'uni') return {art: 'uni', farbe: mean, col: (x, y, o) => { o[0] = mean[0]; o[1] = mean[1]; o[2] = mean[2]; }};
    if (r.art === 'gitter') {
      const [a, b] = [r.a, r.b], det = a[0] * b[1] - a[1] * b[0], la = Math.hypot(...a), lb = Math.hypot(...b);
      const Na = Math.max(4, Math.ceil(la * U)), Nb = Math.max(4, Math.ceil(lb * U)), T = new Float32Array(Na * Nb * 3), tmp = [0, 0, 0], vals = [[], [], []];
      const c0 = [S2 / 2, S2 / 2];
      for (let jb = 0; jb < Nb; jb++) for (let ia = 0; ia < Na; ia++) {
        const fa = (ia + 0.5) / Na - 0.5, fb = (jb + 0.5) / Nb - 0.5; vals[0].length = vals[1].length = vals[2].length = 0;
        for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
          const x = c0[0] + (fa + i) * a[0] + (fb + j) * b[0], y = c0[1] + (fa + i) * a[1] + (fb + j) * b[1];
          if (x < 1 || y < 1 || x > S2 - 2 || y > S2 - 2) continue;
          bilin(st.px, S2, x, y, tmp); vals[0].push(tmp[0]); vals[1].push(tmp[1]); vals[2].push(tmp[2]);
        }
        const k = (jb * Na + ia) * 3;
        if (!vals[0].length) { bilin(st.px, S2, c0[0] + fa * a[0] + fb * b[0], c0[1] + fa * a[1] + fb * b[1], tmp); T[k] = tmp[0]; T[k + 1] = tmp[1]; T[k + 2] = tmp[2]; continue; }
        for (let c = 0; c < 3; c++) { const v = vals[c].sort((p, q) => p - q); T[k + c] = v[v.length >> 1]; }
      }
      // Farbmittel der Kachel an das Stoffstück angleichen (Median kann minimal verschieben).
      let tm = [0, 0, 0]; for (let k = 0; k < Na * Nb; k++) for (let c = 0; c < 3; c++) tm[c] += T[k * 3 + c]; tm = tm.map(v => v / Na / Nb);
      for (let k = 0; k < Na * Nb; k++) for (let c = 0; c < 3; c++) T[k * 3 + c] = Math.min(255, Math.max(0, T[k * 3 + c] + mean[c] - tm[c]));
      const col = (x, y, o) => {
        let fa = (x * b[1] - y * b[0]) / det, fb = (y * a[0] - x * a[1]) / det;
        fa -= Math.floor(fa); fb -= Math.floor(fb);
        const u = fa * Na - 0.5, v = fb * Nb - 0.5, i0 = Math.floor(u), j0 = Math.floor(v), du = u - i0, dv = v - j0;
        const I0 = (i0 + Na) % Na, I1 = (i0 + 1) % Na, J0 = (j0 + Nb) % Nb, J1 = (j0 + 1) % Nb;
        for (let c = 0; c < 3; c++) o[c] = (T[(J0 * Na + I0) * 3 + c] * (1 - du) + T[(J0 * Na + I1) * 3 + c] * du) * (1 - dv) + (T[(J1 * Na + I0) * 3 + c] * (1 - du) + T[(J1 * Na + I1) * 3 + c] * du) * dv;
      };
      // Anker: Mitte eines Mustermotivs (stärkste Abweichung vom Mittel, geglättet) -> liegt später auf der Mittellinie.
      let bestA = null;
      for (let jb = 0; jb < Nb; jb++) for (let ia = 0; ia < Na; ia++) {
        let sum = 0, cnt = 0;
        for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) { const k = ((((jb + dj * U) % Nb) + Nb) % Nb * Na + ((((ia + di * U) % Na) + Na) % Na)) * 3; sum += Math.abs(T[k] - mean[0]) + Math.abs(T[k + 1] - mean[1]) + Math.abs(T[k + 2] - mean[2]); cnt++; }
        if (!bestA || sum > bestA.v) bestA = {v: sum, fa: (ia + 0.5) / Na, fb: (jb + 0.5) / Nb};
      }
      const anker = [bestA.fa * a[0] + bestA.fb * b[0], bestA.fa * a[1] + bestA.fb * b[1]];
      return {art: 'gitter', farbe: mean, col, a, b, c: r.c, anker};
    }
    // Kein klarer Rapport: Stück nahtlos überblenden (Kachel = Stück, Kanten mit versetzter Kopie gemischt).
    const tmp = [0, 0, 0], tmp2 = [0, 0, 0], h2 = S2 / 2;
    const col = (x, y, o) => {
      x = ((x % S2) + S2) % S2; y = ((y % S2) + S2) % S2;
      const wx = 1 - Math.abs(x - h2) / h2, wy = 1 - Math.abs(y - h2) / h2, w = Math.min(1, Math.min(wx, wy) * 3);
      bilin(st.px, S2, x, y, tmp); bilin(st.px, S2, (x + h2) % S2, (y + h2) % S2, tmp2);
      for (let c = 0; c < 3; c++) o[c] = tmp[c] * w + tmp2[c] * (1 - w);
    };
    return {art: 'frei', farbe: mean, col};
  }

  // Farbpalette eines Stoffstücks (k-means in Lab), für die Motiv-Erkennung.
  function palette(st, k) {
    const n = st.s * st.s, step = Math.max(1, Math.floor(n / 4000)), pts = [];
    for (let p = 0; p < n; p += step) pts.push(lab(st.px[p * 3] | 0, st.px[p * 3 + 1] | 0, st.px[p * 3 + 2] | 0));
    pts.sort((p, q) => p[0] - q[0]);
    let cen = Array.from({length: k}, (_, i) => pts[Math.floor((i + 0.5) / k * pts.length)].slice());
    for (let it = 0; it < 12; it++) {
      const sum = cen.map(() => [0, 0, 0, 0]);
      for (const p of pts) { let bi = 0, bd = Infinity; cen.forEach((c, i) => { const dd = (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2; if (dd < bd) { bd = dd; bi = i; } }); const s = sum[bi]; s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; s[3]++; }
      cen = cen.map((c, i) => sum[i][3] ? [sum[i][0] / sum[i][3], sum[i][1] / sum[i][3], sum[i][2] / sum[i][3], sum[i][3] / pts.length] : c);
    }
    return cen.filter(c => (c[3] ?? 0) >= 0.05);
  }
  const labAbst = (p, c) => Math.sqrt(((p[0] - c[0]) * 0.35) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2);

  // Analyse des Shirt-Bilds: Muster je Bereich (Rumpf, Ärmel, Kapuze) und Motive.
  async function analyse(blob, modell) {
    const bmp = await createImageBitmap(blob), img = rohbild(bmp); bmp.close();
    const {W, H} = img, n = W * H, fx = W / 1536, fy = H / 1024, V = S.VORLAGEN[modell];
    const stoff = stoffmaske(img), innen = erodiere(stoff, W, H, 5);
    const R = r => [r[0] * fx, r[1] * fy, r[2] * fx, r[3] * fy];
    const F = V.F, B = V.B;
    const bereiche = {
      rumpf: [R([F.ax[0][0] + 15, (F.sh[0][1] + F.sh[1][1]) / 2 + 25, F.ax[1][0] - 15, F.hemY - 40]), R([B.ax[0][0] + 15, Math.max(B.sh[0][1], V.kapuze ? V.kapuze[3] : 0) + 25, B.ax[1][0] - 15, B.hemY - 40])],
      aermel: [0, 1].map(i => { const s = F.sh[i], t = F.sleeve[i].top, a = F.ax[i], b = F.sleeve[i].bot; return R([Math.min(s[0], t[0], a[0], b[0]) + 8, a[1], Math.max(s[0], t[0], a[0], b[0]) - 8, Math.max(t[1], b[1]) - 30]); }),
      kapuze: V.kapuze ? [R([V.kapuze[0] + 30, V.kapuze[1] + 15, V.kapuze[2] - 30, V.kapuze[3] - 10])] : []
    };
    const pxLab = p => lab(img.d[p * 4], img.d[p * 4 + 1], img.d[p * 4 + 2]);
    const median = (rects, ok) => { const v = [[], [], []]; for (const r of rects) { const [x0, y0, x1, y1] = r.map(Math.round); for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) { const p = y * W + x; if (x >= 0 && y >= 0 && x < W && y < H && ok[p]) { const l = pxLab(p); v[0].push(l[0]); v[1].push(l[1]); v[2].push(l[2]); } } } return v[0].length ? v.map(a => a.sort((p, q) => p - q)[a.length >> 1]) : null; };
    // Durchgang 1: grobe Palette aus dem Rumpf (noch ohne Motivwissen)
    const grob = quadrat(innen, W, bereiche.rumpf[0], 200) || quadrat(innen, W, bereiche.rumpf[1], 200);
    if (!grob) throw Error('Kein Stoffbereich im Shirt-Bild gefunden');
    const gruppen = {rumpf: {rects: bereiche.rumpf}};
    const medR = median(bereiche.rumpf, innen);
    for (const g of ['aermel', 'kapuze']) { if (!bereiche[g].length) continue; const m = median(bereiche[g], innen); if (m && medR && labAbst(m, medR) > 18) gruppen[g] = {rects: bereiche[g]}; }
    let pal = [];
    for (const [name, g] of Object.entries(gruppen)) {
      let q2 = null; for (const r of g.rects) { const c = quadrat(innen, W, r, 160); if (c && (!q2 || c.s > q2.s)) q2 = c; }
      if (q2) { g.grob = flachesStueck(img, q2); pal = pal.concat(palette(g.grob, 4)); }
    }
    // Motive: Pixel, die zu keiner Stofffarbe passen. Schatten zählen nicht (Helligkeit schwach gewichtet).
    const SCHWELLE = 24, motiv = new Uint8Array(n), abst = new Float32Array(n);
    for (let p = 0; p < n; p++) { if (!stoff[p]) continue; const l = pxLab(p); let m = Infinity; for (const c of pal) m = Math.min(m, labAbst(l, c)); abst[p] = m; if (m > SCHWELLE && innen[p]) motiv[p] = 1; }
    const halszone = [F, B].map(v => { const nx0 = v.neck[0][0], nx1 = v.neck[1][0], ny = (v.neck[0][1] + v.neck[1][1]) / 2, ay = (v.ax[0][1] + v.ax[1][1]) / 2; return R([nx0 - 15, ny - 60, nx1 + 15, ny + (ay - ny) * 0.9]); });
    // Kordeln/Reissverschluss (dünn, unbunt) im Halsbereich vorher wegnehmen, damit sie nicht an Motiven hängen.
    for (const z of halszone) { const [zx0, zy0, zx1, zy1] = z.map(Math.round);
      for (let y = Math.max(1, zy0); y < Math.min(H - 1, zy1); y++) for (let x = Math.max(1, zx0); x < Math.min(W - 1, zx1); x++) { const p = y * W + x, i = p * 4; if (motiv[p] && Math.max(img.d[i], img.d[i + 1], img.d[i + 2]) - Math.min(img.d[i], img.d[i + 1], img.d[i + 2]) < 25) motiv[p] = 2; }
      for (let y = Math.max(3, zy0); y < Math.min(H - 3, zy1); y++) for (let x = Math.max(3, zx0); x < Math.min(W - 3, zx1); x++) { const p = y * W + x; if (motiv[p] !== 2) continue; let breitH = 0, breitV = 0; for (let k = -3; k <= 3; k++) { if (motiv[p + k]) breitH++; if (motiv[p + k * W]) breitV++; } if (breitH < 7 || breitV < 7) motiv[p] = 3; }
      for (let y = Math.max(0, zy0); y < Math.min(H, zy1); y++) for (let x = Math.max(0, zx0); x < Math.min(W, zx1); x++) { const p = y * W + x; if (motiv[p] === 3) motiv[p] = 0; else if (motiv[p] === 2) motiv[p] = 1; }
    }
    // Zusammenhängende Flächen; zu kleine, dünne oder riesige Flächen sind keine Motive.
    const lbl = new Int32Array(n), motive = [], stoffFl = stoff.reduce((s, v) => s + v, 0);
    let id = 0;
    for (let p0 = 0; p0 < n; p0++) {
      if (!motiv[p0] || lbl[p0]) continue; id++; const st2 = [p0]; lbl[p0] = id; let cnt = 0, x0 = W, y0 = H, x1 = 0, y1 = 0, sx = 0, sy = 0;
      while (st2.length) { const p = st2.pop(), x = p % W, y = (p / W) | 0; cnt++; sx += x; sy += y; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        for (const q of [p - 1, p + 1, p - W, p + W, p - W - 1, p - W + 1, p + W - 1, p + W + 1]) if (q >= 0 && q < n && motiv[q] && !lbl[q] && Math.abs((q % W) - x) <= 1) { lbl[q] = id; st2.push(q); } }
      const bw = x1 - x0 + 1, bh = y1 - y0 + 1, fill = cnt / (bw * bh), aspect = Math.max(bw, bh) / Math.min(bw, bh);
      if (cnt < Math.max(40, stoffFl * 0.0004) || cnt > stoffFl * 0.25 || aspect > 4 || fill < 0.15) continue;
      // Unbunte Teile im Halsbereich (Innenkragen, Kordeln, Reissverschluss, Knopfleiste) sind keine Motive.
      let chroma = 0; for (let y = y0; y <= y1; y += 2) for (let x = x0; x <= x1; x += 2) { const p = y * W + x; if (lbl[p] === id) { const i = p * 4; chroma += Math.max(img.d[i], img.d[i + 1], img.d[i + 2]) - Math.min(img.d[i], img.d[i + 1], img.d[i + 2]); } }
      chroma /= Math.max(1, cnt / 4);
      const cxm = sx / cnt, cym = sy / cnt;
      if (chroma < 25 && halszone.some(z => cxm >= z[0] && cxm <= z[2] && cym >= z[1] && cym <= z[3])) continue;
      motive.push({id, cnt, box: [x0, y0, x1, y1], c: [cxm, cym]});
    }
    // Motiv-Ausschnitte mit weicher Kante (Alpha aus dem Farbabstand), Rand 3 px.
    const aus = motive.map(m => {
      const pad = 3, [x0, y0, x1, y1] = [Math.max(0, m.box[0] - pad), Math.max(0, m.box[1] - pad), Math.min(W - 1, m.box[2] + pad), Math.min(H - 1, m.box[3] + pad)];
      const w = x1 - x0 + 1, h = y1 - y0 + 1, rgba = new Float32Array(w * h * 4);
      const eigen = new Uint8Array(w * h); for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (lbl[y * W + x] === m.id) eigen[(y - y0) * w + x - x0] = 1;
      const nah = dilatiere(eigen, w, h, pad);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const p = (y + y0) * W + x + x0, k = (y * w + x) * 4;
        rgba[k] = img.d[p * 4]; rgba[k + 1] = img.d[p * 4 + 1]; rgba[k + 2] = img.d[p * 4 + 2];
        rgba[k + 3] = !nah[y * w + x] || !stoff[p] ? 0 : eigen[y * w + x] ? 1 : Math.min(1, Math.max(0, (abst[p] - SCHWELLE * 0.4) / (SCHWELLE * 0.6)));
      }
      return {...m, x0, y0, w, h, rgba, r: Math.sqrt(m.cnt / Math.PI)};
    });
    // Durchgang 2: sauberes Stoffstück je Gruppe (ohne Motive, mit Abstand), daraus das Muster.
    const sauber = innen.slice(); const mot2 = dilatiere(motiv, W, H, 4); for (let p = 0; p < n; p++) if (mot2[p]) sauber[p] = 0;
    for (const g of Object.values(gruppen)) {
      let q2 = null; for (const r of g.rects) { const c = quadrat(sauber, W, r, 300); if (c && (!q2 || c.s > q2.s)) q2 = c; }
      g.st = q2 ? flachesStueck(img, q2) : g.grob; g.muster = muster(g.st); g.lab = lab(...g.muster.farbe.map(v => Math.round(v)));
    }
    // Nur für Stoffmuster + Einzelmotive geeignet. Ein Bild über das ganze Shirt (Szene, Foto, Illustration)
    // hat keinen Rapport -> dann bleibt es beim bisherigen Weg (Bild auf die Teile übertragen).
    const mr = gruppen.rumpf.muster, motivAnteil = aus.reduce((s2, m) => s2 + m.cnt, 0) / stoffFl;
    if (!(mr.art === 'uni' || (mr.art === 'gitter' && mr.c >= 0.25)) || motivAnteil > 0.3) return null;
    // Massstab: Bildpixel pro cm aus der Brustbreite der Vorderansicht (Bild) und der Grundgrösse.
    const brustPx = (F.ax[1][0] - F.ax[0][0]) * fx;
    return {img, W, H, fx, fy, gruppen, motive: aus, brustPx, stoff, innen, kapuzeRect: V.kapuze ? R(V.kapuze) : null};
  }

  // Muster für ein Teil wählen: Ärmel/Kapuze eigene Gruppe (falls abweichend), Bündchen/Bund nach Farbe.
  function gruppeFuer(an, teil, f) {
    const g = an.gruppen, id = teil.id;
    if (/^sleeve/.test(id)) return g.aermel || g.rumpf;
    if (/^hood/.test(id)) return g.kapuze || g.rumpf;
    if (Object.keys(g).length === 1) return g.rumpf;
    // Farbe des Teils im Bild prüfen und die ähnlichste Gruppe nehmen.
    const bb = bbox(teil.pts), v = [[], [], []];
    for (let i = 1; i < 8; i++) for (let j = 1; j < 8; j++) { const r = f(bb[0] + (bb[2] - bb[0]) * i / 8, bb[1] + (bb[3] - bb[1]) * j / 8), x = Math.round(r[0]), y = Math.round(r[1]); if (x < 0 || y < 0 || x >= an.W || y >= an.H) continue; const p = y * an.W + x; if (!an.stoff[p]) continue; const l = lab(an.img.d[p * 4], an.img.d[p * 4 + 1], an.img.d[p * 4 + 2]); v[0].push(l[0]); v[1].push(l[1]); v[2].push(l[2]); }
    if (!v[0].length) return g.rumpf;
    const m = v.map(a => a.sort((p, q) => p - q)[a.length >> 1]);
    return Object.values(g).reduce((best, gr) => labAbst(m, gr.lab) < labAbst(m, best.lab) ? gr : best, g.rumpf);
  }

  // Wo liegt ein Motiv auf einem Teil? Gitter über das Teil, Abbildung ins Bild, nächster Punkt zum Motiv.
  function inPoly(pts, x, y) { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const a = pts[i], b = pts[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; }
  function motivOrte(teile, fs, motive, pxCm, kapuzeRect) {
    const orte = new Map(teile.map(t => [t, []]));
    const istKapuze = t => /^hood/.test(t.id);
    const istZip = t => t.id === 'frontL' || t.id === 'frontR';
    const geteilt = t => istKapuze(t) || istZip(t); // Teile, die an einer Mittelnaht / am Reissverschluss zusammenkommen
    for (const m of motive) {
      const kand = [], rcm = m.r / pxCm;
      teile.forEach((t, ti) => {
        const inKap = kapuzeRect && m.c[0] >= kapuzeRect[0] && m.c[0] <= kapuzeRect[2] && m.c[1] >= kapuzeRect[1] && m.c[1] <= kapuzeRect[3];
        const bb = bbox(t.pts), f = fs[ti], frei = istKapuze(t) && inKap, ext = frei ? rcm * 1.2 : 0; let best = null;
        const extZ = istZip(t) ? rcm * 1.2 : 0;
        const darf = (x, y) => frei ? (x >= bb[0] - ext && x <= bb[2] + ext && y >= bb[1] - ext && y <= bb[3] + ext)
          : inPoly(t.pts, x, y) || (extZ && y >= bb[1] && y <= bb[3] && (t.id === 'frontL' ? x > bb[2] && x <= bb[2] + extZ : x < bb[0] && x >= bb[0] - extZ));
        const probe = (x, y) => { const r = f(x, y), dd = Math.hypot(r[0] - m.c[0], r[1] - m.c[1]); if (!best || dd < best.d) best = {x, y, d: dd}; };
        const e2 = Math.max(ext, extZ); for (let y = bb[1] - ext; y <= bb[3] + ext; y += 0.5) for (let x = bb[0] - e2; x <= bb[2] + e2; x += 0.5) if (darf(x, y)) probe(x, y);
        if (!best) return;
        for (const st of [0.2, 0.05]) { const b0 = {...best}; for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) { const x = b0.x + i * st, y = b0.y + j * st; if (darf(x, y)) probe(x, y); } }
        kand.push({t, ...best});
      });
      if (!kand.length) continue;
      kand.sort((a, b) => a.d - b.d);
      // Toleranz: Die Messpunkte der Vorlage passen nie exakt zum KI-Bild (z. B. breitere Ärmel).
      if (kand[0].d > Math.max(6, m.r * 1.3)) continue;
      // Ein Motiv gehört zu genau EINEM Teil. Ausnahme Kapuze: Motiv über der Mittelnaht -> auf beide Hälften.
      const gewaehlt = geteilt(kand[0].t) ? kand.filter(k => geteilt(k.t) && k.d <= kand[0].d + 3 && (istZip(k.t) || !istZip(kand[0].t)) && (istKapuze(k.t) || !istKapuze(kand[0].t))) : [kand.find(k => k.d <= kand[0].d + 3 && !/^sleeve/.test(k.t.id)) || kand[0]];
      for (const k of gewaehlt) orte.get(k.t).push({m, x: k.x, y: k.y, d: k.d});
    }
    for (const [t, liste] of orte) {
      // Gleiches Motiv aus Vorder- und Rückansicht (z. B. Ärmel aussen): überlappende zusammenfassen.
      const zus = [];
      for (const o of liste.sort((a, b) => b.m.cnt - a.m.cnt)) {
        const g = zus.find(z => Math.hypot(z.x - o.x, z.y - o.y) < (z.m.r + o.m.r) / pxCm * 0.8);
        if (g) { g.n = (g.n || 1) + 1; g.x += (o.x - g.x) / g.n; g.y += (o.y - g.y) / g.n; } else zus.push({...o});
      }
      // Symmetrisch ausrichten (das KI-Bild ist nie exakt symmetrisch):
      //  - Motiv nahe der Mittellinie -> genau auf die Mittellinie
      //  - Motiv-Paar links/rechts auf gleicher Höhe -> gespiegelt gleich weit von der Mitte, gleiche Höhe
      //  - Kapuze: Motiv über der Mittelnaht -> Mitte genau auf die Naht (Hälfte/Hälfte)
      const pb = bbox(t.pts), mitte = (pb[0] + pb[2]) / 2, rc2 = o => o.m.r / pxCm;
      if (istZip(t)) {
        // Motiv über dem Reissverschluss: Mitte genau auf die Reissverschluss-Kante (Hälfte/Hälfte).
        const anderes = teile.find(t2 => t2.id === (t.id === 'frontL' ? 'frontR' : 'frontL')), dort = new Set((orte.get(anderes) || []).map(o => o.m));
        for (const o of zus) if (dort.has(o.m)) { o.x = t.id === 'frontL' ? pb[2] - P.nahtzugabe : pb[0] + P.nahtzugabe; o.teilung = true; } // Mitte auf die Nählinie (Kante minus Nahtzugabe)
      }
      if (istKapuze(t)) {
        for (const o of zus) {
          // Mittelnaht = runde Kante: bei Kapuze rechts links, bei Kapuze links rechts.
          const xs = []; for (let i = 0; i < t.pts.length; i++) { const a2 = t.pts[i], b2 = t.pts[(i + 1) % t.pts.length]; if ((a2[1] - o.y) * (b2[1] - o.y) <= 0 && a2[1] !== b2[1]) xs.push(a2[0] + (o.y - a2[1]) * (b2[0] - a2[0]) / (b2[1] - a2[1])); }
          if (xs.length) o.x = t.id === 'hoodR' ? Math.min(...xs) + P.nahtzugabe : Math.max(...xs) - P.nahtzugabe; // auf die Nählinie
        }
      } else {
        const frei = zus.filter(o => !o.teilung);
        while (frei.length) {
          const o = frei.shift(), dx = o.x - mitte;
          if (Math.abs(dx) < rc2(o) * 1.2) { o.x = mitte; o.mitte = true; continue; }
          const i2 = frei.findIndex(p2 => Math.sign(p2.x - mitte) === -Math.sign(dx) && Math.abs(p2.y - o.y) < Math.max(rc2(o), rc2(p2)) * 1.5 && Math.abs(Math.abs(p2.x - mitte) - Math.abs(dx)) < Math.max(rc2(o), rc2(p2)) * 2.5 && o.m.r / p2.m.r > 0.7 && o.m.r / p2.m.r < 1.4);
          if (i2 < 0) continue;
          const p2 = frei.splice(i2, 1)[0], ab = (Math.abs(dx) + Math.abs(p2.x - mitte)) / 2, yy = (o.y + p2.y) / 2;
          o.x = mitte + Math.sign(dx) * ab; p2.x = mitte - Math.sign(dx) * ab; o.y = p2.y = yy;
          o.paar = p2; p2.paar = o;
        }
      }
      // Motiv ganz aufs Teil schieben (innerhalb der Nahtzugabe), damit es nicht angeschnitten wird. Nicht bei der Kapuze.
      if (!istKapuze(t)) {
        const innen = versatz(t.pts, -P.nahtzugabe);
        for (const o of zus) {
          if (o.teilung) continue;
          const rc = Math.min(o.m.w, o.m.h) / 2 / pxCm * 0.85;
          const treffer = (x, y) => { if (!inPoly(innen, x, y)) return -1; let k2 = 0; for (let k = 0; k < 24; k++) { const a = k / 24 * Math.PI * 2; if (inPoly(innen, x + Math.cos(a) * rc, y + Math.sin(a) * rc)) k2++; } return k2; };
          if (treffer(o.x, o.y) === 24) continue;
          // Nächste Stelle, an der das Motiv ganz drauf passt; sonst die Stelle, an der am meisten drauf ist.
          let best = null, teil2 = {k: treffer(o.x, o.y), x: o.x, y: o.y};
          const richt = o.mitte ? [Math.PI / 2, -Math.PI / 2] : Array.from({length: 32}, (_, k) => k / 32 * Math.PI * 2);
          for (let rr = 0.25; rr <= rc * 4 && !best; rr += 0.25) for (const a of richt) { const x = o.x + Math.cos(a) * rr, y = o.y + Math.sin(a) * rr, h = treffer(x, y); if (h === 24) { best = [x, y]; break; } if (h > teil2.k && rr <= rc * 1.5) teil2 = {k: h, x, y}; }
          if (!best) best = [teil2.x, teil2.y];
          if (best) { o.x = best[0]; o.y = best[1]; }
        }
        // Nach dem Verschieben Paare wieder spiegeln (kleinerer Abstand zur Mitte, tiefere Lage gewinnt) und Mitte halten.
        for (const o of zus) if (o.paar && zus.indexOf(o) < zus.indexOf(o.paar)) {
          const p2 = o.paar, ab = Math.min(Math.abs(o.x - mitte), Math.abs(p2.x - mitte)), yy = Math.max(o.y, p2.y);
          o.x = mitte + Math.sign(o.x - mitte) * ab; p2.x = mitte + Math.sign(p2.x - mitte) * ab; o.y = p2.y = yy;
        }
      }
      orte.set(t, zus);
    }
    // Gegenstücke spiegeln (linker/rechter Ärmel, Kapuzenhälften, Reissverschluss-Hälften, Bündchen):
    // gleiche Motive liegen auf beiden Seiten exakt gespiegelt und auf gleicher Höhe.
    const paare = [['sleeveL', 'sleeveR'], ['hoodL', 'hoodR'], ['frontL', 'frontR'], ['cuffL', 'cuffR']];
    for (const [a, b] of paare) {
      const A = teile.find(t => t.id === a), B2 = teile.find(t => t.id === b); if (!A || !B2) continue;
      const ba = bbox(A.pts), bb2 = bbox(B2.pts), ca = (ba[0] + ba[2]) / 2, cb = (bb2[0] + bb2[2]) / 2, oa = orte.get(A), ob = orte.get(B2), benutzt = new Set();
      for (const o of oa) {
        const r = o.m.r / pxCm;
        let best = null; for (const o2 of ob) { if (benutzt.has(o2)) continue; const dd = Math.abs((o.x - ca) + (o2.x - cb)) + Math.abs(o.y - o2.y); if (dd < r * 3 && (!best || dd < best.dd)) best = {o2, dd}; }
        if (!best) continue; benutzt.add(best.o2);
        const dx = ((o.x - ca) - (best.o2.x - cb)) / 2, yy = (o.y + best.o2.y) / 2;
        o.x = ca + dx; best.o2.x = cb - dx; o.y = best.o2.y = yy;
      }
    }
    return orte;
  }

  // Teil flach rendern: Muster + Motive. pxCm = Bildpixel pro cm (Massstab des Shirt-Bilds).
  function rendereFlach(teil, gruppe, orte, pxCm) {
    const box = bbox(teil.bleed), wcm = box[2] - box[0], hcm = box[3] - box[1];
    let D = P.pxProCm; if (wcm * hcm * D * D > MAX_PIXELS) D = Math.sqrt(MAX_PIXELS / (wcm * hcm));
    const c = canvas(wcm * D, hcm * D), x = c.getContext('2d'), img = x.createImageData(c.width, c.height), o = img.data, tmp = [0, 0, 0];
    // Muster am Teil ausrichten: Mitte des Teils = Mitte einer Kachel.
    const pb = bbox(teil.pts), mx = (pb[0] + pb[2]) / 2, my = pb[1] + 4, ank = gruppe.muster.anker || [0, 0];
    for (let j = 0; j < c.height; j++) {
      const y = box[1] + (j + 0.5) / D;
      for (let i = 0; i < c.width; i++) {
        const xx = box[0] + (i + 0.5) / D, k = (j * c.width + i) * 4;
        gruppe.muster.col((xx - mx) * pxCm + ank[0], (y - my) * pxCm + ank[1], tmp);
        o[k] = tmp[0]; o[k + 1] = tmp[1]; o[k + 2] = tmp[2]; o[k + 3] = 255;
      }
    }
    for (const {m, x: cx, y: cy} of orte) {
      // Motiv unverzerrt: 1 Bildpixel = 1/pxCm cm. Mittelpunkt des Motivs auf den gefundenen Ort.
      const ox = cx - (m.c[0] - m.x0) / pxCm, oy = cy - (m.c[1] - m.y0) / pxCm;
      const i0 = Math.max(0, Math.floor((ox - box[0]) * D)), i1 = Math.min(c.width, Math.ceil((ox + m.w / pxCm - box[0]) * D));
      const j0 = Math.max(0, Math.floor((oy - box[1]) * D)), j1 = Math.min(c.height, Math.ceil((oy + m.h / pxCm - box[1]) * D));
      for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
        const u = ((box[0] + (i + 0.5) / D) - ox) * pxCm - 0.5, v = ((box[1] + (j + 0.5) / D) - oy) * pxCm - 0.5;
        if (u < 0 || v < 0 || u > m.w - 1 || v > m.h - 1) continue;
        const iu = Math.min(m.w - 2, u | 0), iv = Math.min(m.h - 2, v | 0), du = u - iu, dv = v - iv;
        const w00 = (1 - du) * (1 - dv), w10 = du * (1 - dv), w01 = (1 - du) * dv, w11 = du * dv;
        const k00 = (iv * m.w + iu) * 4, k10 = k00 + 4, k01 = k00 + m.w * 4, k11 = k01 + 4, R2 = m.rgba;
        const a = R2[k00 + 3] * w00 + R2[k10 + 3] * w10 + R2[k01 + 3] * w01 + R2[k11 + 3] * w11; if (a <= 0.001) continue;
        const k = (j * c.width + i) * 4;
        for (let ch = 0; ch < 3; ch++) {
          const col = (R2[k00 + ch] * R2[k00 + 3] * w00 + R2[k10 + ch] * R2[k10 + 3] * w10 + R2[k01 + ch] * R2[k01 + 3] * w01 + R2[k11 + ch] * R2[k11 + 3] * w11) / a;
          o[k + ch] = o[k + ch] * (1 - a) + col * a;
        }
      }
    }
    x.putImageData(img, 0, 0);
    return {canvas: c, box, D};
  }

  // ---------------------------------------------------------------- PDF
  const latin = s => String(s).replace(/[–—]/g, '-').replace(/[^\x20-\x7e\xa0-\xff]/g, '?').replace(/[\\()]/g, m => '\\' + m);
  const f2 = n => (Math.round(n * 100) / 100).toString();
  async function deflate(bytes) {
    if (typeof CompressionStream !== 'function') return null;
    const s = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'));
    return new Uint8Array(await new Response(s).arrayBuffer());
  }
  async function pdf(seiten, bilder, info) {
    const parts = [], offsets = []; let len = 0;
    const push = b => { const u = typeof b === 'string' ? Uint8Array.from(b, c => c.charCodeAt(0) & 255) : b; parts.push(u); len += u.length; };
    const objs = []; const obj = () => objs.push(null) && objs.length;
    const CAT = obj(), PAGES = obj(), FONT = obj(), INFO = obj();
    const imgIds = {}; for (const k of Object.keys(bilder)) imgIds[k] = obj();
    const pageIds = seiten.map(() => [obj(), obj()]);
    const body = {};
    body[CAT] = `<< /Type /Catalog /Pages ${PAGES} 0 R >>`;
    body[PAGES] = `<< /Type /Pages /Kids [${pageIds.map(p => p[0] + ' 0 R').join(' ')}] /Count ${seiten.length} >>`;
    body[FONT] = `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>`;
    body[INFO] = `<< /Title (${latin(info.titel)}) /Subject (${latin(info.thema)}) /Creator (ShirtBOX R10 Druckvorbereitung) /Producer (ShirtBOX) >>`;
    const xobj = Object.entries(imgIds).map(([k, id]) => `/Im${k} ${id} 0 R`).join(' ');
    const res = `<< /Font << /F1 ${FONT} 0 R >> /XObject << ${xobj} >> /ColorSpace << /CS0 [/Separation /CutContour /DeviceCMYK << /FunctionType 2 /Domain [0 1] /C0 [0 0 0 0] /C1 [0 1 0 0] /N 1 >>] >> >>`;
    const streams = {};
    for (const [k, id] of Object.entries(imgIds)) { const b = bilder[k]; body[id] = `<< /Type /XObject /Subtype /Image /Width ${b.w} /Height ${b.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Interpolate true /Filter /DCTDecode /Length ${b.jpg.length} >>`; streams[id] = b.jpg; }
    for (const [i, s] of seiten.entries()) {
      const [pid, cid] = pageIds[i], W = s.lage.breite * PT, H = s.lage.hoehe * PT, raw = Uint8Array.from(s.inhalt(H), c => c.charCodeAt(0) & 255), z = await deflate(raw);
      body[pid] = `<< /Type /Page /Parent ${PAGES} 0 R /MediaBox [0 0 ${f2(W)} ${f2(H)}] /TrimBox [0 0 ${f2(W)} ${f2(H)}] /Resources ${res} /Contents ${cid} 0 R /UserUnit 1 >>`;
      body[cid] = `<< /Length ${(z || raw).length}${z ? ' /Filter /FlateDecode' : ''} >>`; streams[cid] = z || raw;
    }
    push('%PDF-1.6\n%\xe2\xe3\xcf\xd3\n');
    for (let id = 1; id <= objs.length; id++) {
      offsets[id] = len; push(`${id} 0 obj\n${body[id]}\n`);
      if (streams[id]) { push('stream\n'); push(streams[id]); push('\nendstream\n'); }
      push('endobj\n');
    }
    const xref = len;
    push(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.slice(1).map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')}`);
    push(`trailer\n<< /Size ${objs.length + 1} /Root ${CAT} 0 R /Info ${INFO} 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    return new Blob(parts, {type: 'application/pdf'});
  }


  // Inhalt einer PDF-Seite (Koordinaten: cm, y nach unten -> pt, y nach oben). Text in WinAnsi (Latin-1).
  // Beschriftung auf dem Druckbogen: Englisch (für die Druckerei)
  const TEIL_EN = {
    'Vorderteil': 'Front', 'Vorderteil (Referenz)': 'Front (reference)', 'Vorderteil links (Reissverschluss)': 'Front left (zipper)', 'Vorderteil rechts (Reissverschluss)': 'Front right (zipper)',
    'Rückenteil': 'Back', 'Rueckenteil': 'Back', 'Ärmel links': 'Left sleeve', 'Ärmel rechts': 'Right sleeve', 'Aermel links': 'Left sleeve', 'Aermel rechts': 'Right sleeve',
    'Halsbündchen': 'Neckband', 'Kragen': 'Collar', 'Kragen aussen': 'Collar outside', 'Kragen innen': 'Collar inside', 'Kragen Oberseite': 'Collar top', 'Kragen Unterseite': 'Collar underside',
    'Stehkragen': 'Stand collar', 'Stehkragen aussen': 'Stand collar outside', 'Stehkragen innen': 'Stand collar inside',
    'Kapuze links': 'Hood left', 'Kapuze rechts': 'Hood right', 'Kängurutasche': 'Kangaroo pocket', 'Hüftbund': 'Waistband', 'Bündchen links': 'Left cuff', 'Bündchen rechts': 'Right cuff'
  };
  const QUELLE_EN = {tshirt: 'manufacturer PDF t-shirt.pdf', polo: 'manufacturer PDF POLO.pdf', zip: 'manufacturer PDF POLO.pdf + stand collar 2 x 6 cm, zipper 14 cm (ShirtBOX)', hoodie: 'manufacturer PDF hoodies.pdf (without zipper)', oversize: 'TEST - own unverified pattern'};
  function seitenInhalt(lage, kopf, keys) {
    return H => {
      const X = x => f2(x * PT), Y = y => f2(H - y * PT), out = [];
      const path = pts => pts.map((p, i) => `${X(p[0])} ${Y(p[1])} ${i ? 'l' : 'm'}`).join('\n') + '\nh';
      lage.teile.forEach((t, i) => {
        const b = t.bildBox;
        out.push('q', path(t.bleed), 'W n', `q ${f2((b[2] - b[0]) * PT)} 0 0 ${f2((b[3] - b[1]) * PT)} ${X(b[0])} ${Y(b[3])} cm /Im${keys[i]} Do Q`, 'Q');
        out.push(`q /CS0 CS 1 SCN ${f2(P.schnittlinie)} w 1 j`, path(t.pts), 'S Q');
        out.push(`BT /F1 30 Tf 0 g ${X(t.label[0])} ${Y(t.label[1])} Td (${latin(kopf.kurz + ' · ' + (TEIL_EN[t.name] || t.name) + ' · ' + kopf.groesse)}) Tj ET`);
      });
      out.push(`BT /F1 34 Tf 0 g ${X(P.rand)} ${f2(H - 1.6 * PT)} Td (${latin(kopf.lang)}) Tj ET`);
      return out.join('\n');
    };
  }

  // Kleine Vorschau eines Druckbogens (JPG).
  async function vorschau(lage, kopf, bilder) {
    const s = Math.min(6, 2400 / lage.breite), c = canvas(lage.breite * s, lage.hoehe * s), x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.scale(s, s);
    const trace = pts => { x.beginPath(); pts.forEach((p, i) => i ? x.lineTo(...p) : x.moveTo(...p)); x.closePath(); };
    lage.teile.forEach((t, i) => {
      const b = t.bildBox; x.save(); trace(t.bleed); x.clip(); x.drawImage(bilder[i].canvas, b[0], b[1], b[2] - b[0], b[3] - b[1]); x.restore();
      trace(t.pts); x.lineWidth = 0.15; x.strokeStyle = '#e6007e'; x.stroke();
      x.fillStyle = '#000'; x.font = '1.1px Arial'; x.fillText(`${t.name} · ${kopf.groesse}`, t.label[0], t.label[1]);
    });
    x.font = '1.4px Arial'; x.fillText(kopf.lang, P.rand, 2); return toBlob(c, 'image/jpeg', 0.85);
  }

  // Designvorschau fürs Hersteller-Mail: grauer Hintergrund -> weiss, Rand weich freigestellt.
  // Randpixel sind eine Mischung aus Stoff und Grau; der Grauanteil wird durch Weiss ersetzt (keine graue Kante).
  async function weissePng(blob) {
    const bmp = await createImageBitmap(blob), W = bmp.width, H = bmp.height, c = canvas(W, H), x = c.getContext('2d', {willReadFrequently: true});
    x.drawImage(bmp, 0, 0); bmp.close();
    const img = x.getImageData(0, 0, W, H), d = img.data, n = W * H;
    const corners = [[2, 2], [W - 3, 2], [2, H - 3], [W - 3, H - 3]].map(([a, b]) => (b * W + a) * 4);
    const bg = [0, 1, 2].map(k => corners.map(i => d[i + k]).sort((p, q) => p - q)[1]);
    let a = new Float32Array(n);
    for (let p = 0; p < n; p++) { const i = p * 4, dist = Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]); a[p] = Math.min(1, Math.max(0, (dist - 25) / 45)); }
    // Löcher im Stoff schliessen (dunkle/graue Stellen im Motiv) und Krümel im Hintergrund entfernen:
    // nur was vom Bildrand aus über Hintergrund erreichbar ist, gilt als Hintergrund.
    const aussen = new Uint8Array(n), stack = [];
    for (let xx = 0; xx < W; xx++) stack.push(xx, (H - 1) * W + xx); for (let y = 0; y < H; y++) stack.push(y * W, y * W + W - 1);
    while (stack.length) { const p = stack.pop(); if (aussen[p] || a[p] >= 0.5) continue; aussen[p] = 1; const xx = p % W; if (xx > 0) stack.push(p - 1); if (xx < W - 1) stack.push(p + 1); if (p >= W) stack.push(p - W); if (p < n - W) stack.push(p + W); }
    // Innen = Stoff (voll deckend). Aussen nur in einem schmalen Saum (3 px) um den Stoff weich, sonst rein weiss.
    let nah = new Uint8Array(n); for (let p = 0; p < n; p++) nah[p] = aussen[p] ? 0 : 1;
    for (let r = 0; r < 3; r++) { const nx = nah.slice(); for (let p = 0; p < n; p++) if (!nah[p]) { const xx = p % W; if ((xx > 0 && nah[p - 1]) || (xx < W - 1 && nah[p + 1]) || (p >= W && nah[p - W]) || (p < n - W && nah[p + W])) nx[p] = 1; } nah = nx; }
    const stoffNeu = stoffmaske({d, W, H}); // erkennt auch Verlauf-Hintergründe (Polo-Vorlage)
    for (let p = 0; p < n; p++) a[p] = !stoffNeu[p] ? 0 : !aussen[p] ? 1 : nah[p] ? a[p] : 0;
    // Kante glätten (zweimal 3x3 weichzeichnen, nur die Maske).
    for (let r = 0; r < 2; r++) { const b = new Float32Array(n); for (let y = 0; y < H; y++) for (let xx = 0; xx < W; xx++) { let s2 = 0, k = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const yy = y + j, xi = xx + i; if (yy >= 0 && yy < H && xi >= 0 && xi < W) { s2 += a[yy * W + xi]; k++; } } b[y * W + xx] = s2 / k; } a = b; }
    for (let p = 0; p < n; p++) {
      const i = p * 4, al = a[p];
      if (al >= 0.999) continue;
      for (let k = 0; k < 3; k++) d[i + k] = al <= 0.001 ? 255 : Math.min(255, Math.max(0, d[i + k] + (1 - al) * (255 - bg[k])));
    }
    x.putImageData(img, 0, 0);
    return toBlob(c, 'image/png');
  }

  // ---------------------------------------------------------------- R15.1: Druckvorlagen-ZIP (ohne fremde Bibliothek)
  const ZIP_MAX = 18 * 1024 * 1024;   // passt sicher in ein Mail (Mailanbieter 40 MB inkl. Kodierung, ein Mail pro ~20 MB)
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = u => { let c = 0xFFFFFFFF; for (let i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  // Einfache ZIP-Datei (Methode "gespeichert": PNG/JPG sind schon gepackt, Packen bringt nichts).
  function baueZip(eintraege) {
    const enc = new TextEncoder(), teile = [], zentral = []; let pos = 0;
    const d = new Date(), zeit = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), datum = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    for (const {name, data} of eintraege) {
      const n = enc.encode(name), crc = crc32(data), h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
      h.setUint16(10, zeit, true); h.setUint16(12, datum, true); h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true);
      h.setUint16(26, n.length, true); h.setUint16(28, 0, true);
      teile.push(h, n, data);
      const z = new DataView(new ArrayBuffer(46));
      z.setUint32(0, 0x02014b50, true); z.setUint16(4, 20, true); z.setUint16(6, 20, true); z.setUint16(8, 0x0800, true); z.setUint16(10, 0, true);
      z.setUint16(12, zeit, true); z.setUint16(14, datum, true); z.setUint32(16, crc, true); z.setUint32(20, data.length, true); z.setUint32(24, data.length, true);
      z.setUint16(28, n.length, true); z.setUint32(42, pos, true);
      zentral.push(z, n); pos += 30 + n.length + data.length;
    }
    const groesse = zentral.reduce((s, x) => s + x.byteLength, 0), e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, eintraege.length, true); e.setUint16(10, eintraege.length, true); e.setUint32(12, groesse, true); e.setUint32(16, pos, true);
    return new Blob([...teile, ...zentral, e], {type: 'application/zip'});
  }
  async function alsJpg(png, q) {
    const bmp = await createImageBitmap(png), c = canvas(bmp.width, bmp.height), x = c.getContext('2d');
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0); bmp.close();
    const b = await toBlob(c, 'image/jpeg', q); c.width = c.height = 1; return b;
  }
  async function druckZip(base, teile, uebersicht, liesmich, extra = []) {
    const ordner = f => { const g = (f.name.match(/-([^-.]+)\.png$/) || [])[1] || 'Groesse'; return `Groesse-${g}/`; };
    const bytes = async b => new Uint8Array(await b.arrayBuffer());
    const zusatz = async format => [
      {name: 'LIESMICH.txt', data: new TextEncoder().encode([...liesmich, `Format der Schnittteile: ${format}`].join('\r\n'))},
      ...(uebersicht ? [{name: 'Uebersicht.jpg', data: await bytes(uebersicht)}] : []),
      ...await Promise.all(extra.map(async f => ({name: f.name, data: await bytes(f)})))
    ];
    let format = 'PNG (verlustfrei)', eintraege = [];
    const summe = teile.reduce((n, f) => n + f.size, 0) + (uebersicht?.size || 0) + extra.reduce((n, f) => n + f.size, 0);
    if (summe <= ZIP_MAX) for (const f of teile) eintraege.push({name: ordner(f) + f.name, data: await bytes(f)});
    else {
      for (const q of [1, 0.95, 0.9, 0.85, 0.8]) {   // R17: Hoodie hat 10 Teile je Grösse -> notfalls etwas stärker komprimieren
        format = `JPG Qualitaet ${Math.round(q * 100)} % (PNG waere zu gross fuers Mail)`; eintraege = [];
        for (const f of teile) eintraege.push({name: ordner(f) + f.name.replace(/\.png$/, '.jpg'), data: await bytes(await alsJpg(f, q))});
        if (eintraege.reduce((n, e) => n + e.data.length, 0) + (uebersicht?.size || 0) + extra.reduce((n, f) => n + f.size, 0) <= ZIP_MAX) break;
      }
    }
    const blob = baueZip([...await zusatz(format), ...eintraege]);
    return {file: new File([blob], `${base}_Druckvorlagen.zip`, {type: 'application/zip'}), format, png: format.startsWith('PNG')};
  }

  // ---------------------------------------------------------------- Öffentliche Funktion
  // R15: Kennzeichnung der Oversize-Produktionsdateien, solange der Originalschnitt des Herstellers fehlt.
  const VORLAEUFIG = 'VORLAEUFIGE SCHNITTMASSE';
  const VORLAEUFIG_TEXT = 'VORLÄUFIGE SCHNITTMASSE: Der Originalschnitt des Herstellers liegt noch nicht vor. Masse vor der Produktion prüfen.';
  // design: {blob, model, number, rows:[{size, count|quantity}]}  ->  {files:[File], info}
  // R16: auch Polo (Hersteller-Schnitt POLO.pdf) mit flachen KI-Druckteilen aus oversize-flat.js
  const FLACH_KEYS = ["front","back","sleeveL","sleeveR","bg"];
  const flachOk = sp => FLACH_KEYS.every(k => sp?.[k] instanceof Blob);
  const DATEI = {front: 'Vorderteil', back: 'Rueckenteil', sleeveL: 'Aermel-links', sleeveR: 'Aermel-rechts', neck: 'Kragen', collar: 'Kragen-Oberseite', collar2: 'Kragen-Unterseite'};
  // R17: Dateinamen je Modell (T-Shirt, Zip-Shirt, Hoodie)
  const DATEI_MODELL = {
    tshirt: {neck: 'Halsbuendchen'},
    zip: {collar: 'Stehkragen-aussen', collar2: 'Stehkragen-innen'},
    hoodie: {hoodL: 'Kapuze-links', hoodR: 'Kapuze-rechts', pocket: 'Kaengurutasche', band: 'Hueftbund', cuffL: 'Buendchen-links', cuffR: 'Buendchen-rechts'}
  };
  const INHALT = {
    polo: 'Vorderteil, Rueckenteil, Aermel links/rechts, Kragen Ober- und Unterseite',
    tshirt: 'Vorderteil, Rueckenteil, Aermel links/rechts, Halsbuendchen',
    zip: 'Vorderteil, Rueckenteil, Aermel links/rechts, Stehkragen aussen und innen',
    hoodie: 'Vorderteil, Rueckenteil, Aermel links/rechts, Kapuze links/rechts, Kaengurutasche, Hueftbund, Buendchen links/rechts'
  };
  const FLACH_MODELLE = ['polo', 'tshirt', 'zip', 'hoodie'];
  async function erstelleOversize(design) {
    const modell = design.model in S.MODELLE ? design.model : null, test = modell === 'oversize';
    const nr = String(design.number || 1).padStart(2, '0'), base = `ShirtBOX_Design-${nr}`;
    const files = [new File([design.blob], `${base}_Vorschau.png`, {type: "image/png"})];
    if (!modell) return {files, info: {modell: design.model, fehler: 'Für dieses Modell gibt es keinen Schnitt.'}};
    const groessen = [...new Set(design.rows.map(r => (modell === "oversize" ? S.norm(r.size) : S.druckgroesse(r.size))).filter(Boolean))].sort((a, b) => S.LEITER.indexOf(a) - S.LEITER.indexOf(b));
    if (!groessen.length) throw Error(`Design ${nr}: keine gültige Grösse`);
    const flat = true;
    if(!flachOk(design.sidePrints)) throw Error(`${S.MODELLE[modell].label}: Originalmotive (Druckteile) fehlen`);
    const q = flat ? null : await quelle(design.blob), m = S.MODELLE[modell];
    const zeilen = design.rows.map(r => ({kunde: S.norm(r.size), druck: modell === "oversize" ? S.norm(r.size) : S.druckgroesse(r.size), anzahl: Number(r.count ?? r.quantity)}));
    const bilder = {}, seiten = [];
    let erste = null;
    for (const [n, g] of groessen.entries()) {
      const grad = gradiere(modell, g), sichtbar = [];
      for (const t of grad.teile) {
        if (t.hidden) continue;
        t.bleed = versatz(t.pts, P.beschnitt);
        // Druckteil-Bild = Bildrahmen des Schnittteils (ohne Beschnitt): genau auf den Rahmen setzen; der Beschnitt
        // (3 mm rundum) wird mit dem leicht vergrösserten Bild darunter gefüllt.
        const r = await (async()=>{const box=bbox(t.bleed), pb=bbox(t.pts), w=box[2]-box[0],h=box[3]-box[1],D=Math.min(PX_FLACH,Math.sqrt(MAX_BOGEN/(w*h))); const c=canvas(w*D,h*D),x=c.getContext('2d'),im=await createImageBitmap(design.sidePrints[t.art]); x.imageSmoothingQuality='high'; const scale=Math.max(c.width/im.width,c.height/im.height);
          const cm = design.sidePrints.bgCm;
          if (t.artBox) {   // R17 Kängurutasche: Bild des Vorderteils an gleicher Stelle (Motiv läuft über die Tasche)
            const ab = t.artBox; x.drawImage(im,(ab[0]-box[0])*D,(ab[1]-box[1])*D,(ab[2]-ab[0])*D,(ab[3]-ab[1])*D);
          } else if (t.art === 'bg' && Array.isArray(cm) && cm[0] > 0) {   // R17 Hoodie: Stoffmuster in echter Grösse (Kapuze, Bündchen, Hüftbund)
            const k = Math.max(D * cm[0] / im.width, scale); x.drawImage(im,(c.width-im.width*k)/2,(c.height-im.height*k)/2,im.width*k,im.height*k);
          } else { x.drawImage(im,(c.width-im.width*scale)/2,(c.height-im.height*scale)/2,im.width*scale,im.height*scale); x.drawImage(im,(pb[0]-box[0])*D,(pb[1]-box[1])*D,(pb[2]-pb[0])*D,(pb[3]-pb[1])*D); }
          im.close();return {canvas:c,box,D};})();
        t.bildBox = r.box; t.bild = r; sichtbar.push(t);
      }
      const lage = lege(sichtbar), keys = [];
      for (const [i, t] of lage.teile.entries()) {
        // R19: Druckbogen in voller Auflösung (bis 150 dpi), nachgeschärft. Jedes Bild bekommt seinen Anteil am
        // Mail-Budget (nach Fläche); ist es grösser, wird es einmal etwas kleiner gerechnet.
        const k = `${n}x${i}`, src = t.bild.canvas, D = t.bild.D || PX_FLACH;
        const flaeche = lage.teile.reduce((sum, u) => sum + u.bild.canvas.width * u.bild.canvas.height, 0);
        const budget = BOGEN_MB / groessen.length * 1048576 * src.width * src.height / flaeche;   // ganze PDF <= ca. 10.5 MB
        const weiss = canvas(src.width, src.height), wx = weiss.getContext('2d');
        wx.fillStyle = '#fff'; wx.fillRect(0, 0, weiss.width, weiss.height); wx.drawImage(src, 0, 0);
        schaerfen(weiss, D * 0.05, 0.6);
        let jpg = new Uint8Array(await (await toBlob(weiss, 'image/jpeg', 0.9)).arrayBuffer()), c = weiss;
        if (jpg.length > budget) {
          const f = Math.max(0.5, Math.sqrt(budget / jpg.length) * 0.95);
          c = canvas(weiss.width * f, weiss.height * f); const cx = c.getContext('2d'); cx.imageSmoothingQuality = 'high'; cx.drawImage(weiss, 0, 0, c.width, c.height);
          jpg = new Uint8Array(await (await toBlob(c, 'image/jpeg', 0.86)).arrayBuffer());
        }
        bilder[k] = {jpg, w: c.width, h: c.height, dpi: Math.round(D * 2.54 * c.width / src.width)};
        weiss.width = weiss.height = 1; if (c !== weiss) c.width = c.height = 1;
        keys.push(k);
      }
      const kunden = zeilen.filter(z => z.druck === g).map(z => `${z.kunde} x${z.anzahl}`).join(', ');
      // R15: Oversize-Schnitt ist noch nicht vom Hersteller -> auf jeder Seite und in der Vorschau deutlich kennzeichnen.
      const kopf = {groesse: g, kurz: `D${nr}`, lang: `${test ? 'PROVISIONAL MEASUREMENTS · ' : ''}${PDF_NAME[modell]} ${g} · ShirtBOX Design ${nr} · Print size ${g} (ordered ${kunden}) · ${lage.breite} x ${lage.hoehe} cm · Pattern: ${QUELLE_EN[modell]}${grad.extrapoliert ? ' · MEASUREMENTS EXTRAPOLATED' : ''} · Seam ${P.nahtzugabe} cm incl. · Bleed ${P.beschnitt * 10} mm · ${P.farbprofil} · ${Math.min(...keys.map(k => bilder[k].dpi))} dpi · Cut line = CutContour`};
      seiten.push({lage, kopf, grad, inhalt: seitenInhalt(lage, kopf, keys)});
      for (const t of lage.teile) { t.bild.canvas.width = t.bild.canvas.height = 1; }
    }
    // R19: Es geht nur noch EIN Druckbogen-PDF ans Mail (alle Teile in Originalgrösse, bis 150 dpi, nachgeschärft,
    // Schnittlinie als Sonderfarbe CutContour) – keine PNG, keine ZIP mehr.
    const pdfDatei = new File([await pdf(seiten, bilder, {titel: `${PDF_NAME[modell]} ${groessen.join(' ')}`, thema: `Flat print parts on ${QUELLE_EN[modell]}`})], `${base}_Druckbogen.pdf`, {type: 'application/pdf'});
    const dpiMin = Math.min(...Object.values(bilder).map(b => b.dpi));
    const hinweise = [
      ...(test ? [VORLAEUFIG_TEXT] : []),
      `Druckbogen-PDF: alle Teile je Groesse in Originalgroesse auf einem Bogen, ${dpiMin} dpi, Schnittlinie als Sonderfarbe "CutContour", Naht ${P.nahtzugabe} cm inkl., Beschnitt ${P.beschnitt * 10} mm.`,
      ...(modell === 'polo' ? [`Knopfleiste: NICHT bedruckt, einfarbig ${farbe(design.sidePrints.placket)}. Kragen: mit dem Stoffmuster des Shirts bedruckt.`, 'Saum: 2 cm Umschlag angenommen (wie am Aermel des Herstellerschnitts).'] : []),
      ...(modell === 'tshirt' ? ['Halsbuendchen: mit dem Stoffmuster des Shirts bedruckt (doppelt gelegt, 1.8 cm sichtbar).', 'Saum: 2 cm Umschlag (wie am Aermel des Herstellerschnitts).'] : []),
      ...(modell === 'zip' ? [`Reissverschluss: NICHT bedruckt, einfarbig ${farbe(design.sidePrints.placket)}, Laenge 14 cm, vorne mittig (Schlitz im Vorderteil wie bei der Polo-Knopfleiste).`, 'Schnitt: Polo-Masse (POLO.pdf). Stehkragen: 2 Lagen (aussen/innen) je 54.77 x 6 cm inkl. Naht = 4 cm sichtbar, mit dem Stoffmuster bedruckt (Angaben ShirtBOX, bitte mit der Druckerei bestaetigen).', 'Saum: 2 cm Umschlag angenommen.'] : []),
      ...(modell === 'hoodie' ? ['Kapuze (beide Haelften), Hueftbund und Aermelbuendchen: mit dem Stoffmuster des Shirts bedruckt.', 'Kaengurutasche: mit dem Bild des Vorderteils an genau derselben Stelle bedruckt (Motiv laeuft ueber die Tasche).'] : []),
    ];
    const ausgabe = [pdfDatei];
    return {files: ausgabe, info: {
      modell: m.label, test: !!m.test, schnitt: m.quelle, grafik: test ? 'Flache KI-Originale; TEST, nicht produktionsfreigegeben' : 'Flache KI-Druckteile auf dem Herstellerschnitt', hinweise,
      dpi: {bild: dpiMin},
      groessen: zeilen.map(z => ({...z, extrapoliert: gradiere(modell, z.druck).extrapoliert})),
      boegen: seiten.map(s => ({groesse: s.kopf.groesse, breite: s.lage.breite, hoehe: s.lage.hoehe, masse: s.grad.masse, extrapoliert: s.grad.extrapoliert})),
      parameter: {...P}
    }};
  }

  // R18 (12.12.2026): Fehlen die flachen Druckteile (z. B. weil das Druckteil-Modul im Designer nicht geladen war), darf der
  // alte Weg (R10, Messpunkte der alten 3x2-Vorlage) NIE auf ein Bild der neuen 3D-Vorlage angewendet werden – das ergab die
  // zerschnittenen Motive, grauen Kragen/Schultern und Kragen/Knopfleiste im Vorderteil (Elefanten-Polo 12.12.2026).
  // Darum: Passt der Umriss des Bildes zur 3D-Vorlage, werden die Druckteile hier ohne KI aus dem Bild berechnet
  // (oversize-flat-r18.js, wird bei Bedarf nachgeladen). Nur echte alte Designs (alte Vorlage) gehen den alten Weg.
  const R18_SKRIPT = (() => { try { return new URL('oversize-flat-r18.js?v=r18b', document.currentScript?.src || location.href).href; } catch { return 'oversize-flat-r18.js?v=r18b'; } })();
  let r18P = null;
  const r18 = () => window.OversizeFlat?.teileAusBild ? Promise.resolve(window.OversizeFlat) : (r18P || (r18P = new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = R18_SKRIPT; s.async = true;
    s.onload = () => window.OversizeFlat?.teileAusBild ? res(window.OversizeFlat) : rej(Error('Druckteil-Modul R18 unvollständig'));
    s.onerror = () => { r18P = null; rej(Error('Druckteil-Modul R18 konnte nicht geladen werden')); };
    document.head.append(s);
  })));
  async function ergaenzeDruckteile(design) {
    if (!(design.model === 'oversize' || FLACH_MODELLE.includes(design.model)) || flachOk(design.sidePrints)) return design;
    const F = await r18();
    if (!F.profile?.[design.model]) return design;
    const iou = await F.treffer(design.blob, design.model);
    if (iou < 0.85) return design;   // Bild auf einer alten Vorlage -> alter Weg (dafür ist er gemacht)
    const sidePrints = await F.teileAusBild(design.blob, design.model, design.prompt || '');
    return {...design, sidePrints};
  }

  // 01.01.2027: Die PDFs im Mail "Zum Weiterleiten" heissen genau nach Modell und bestellter Grösse, auf Englisch:
  // Polo_M.pdf, T-Shirt_L.pdf, Zip-T-Shirt_XL.pdf … Bei mehreren Designs in einer Bestellung kommt die Design-Nummer
  // aus dem Mail dazu (T-Shirt_M_Design-02.pdf), damit nie zwei Dateien gleich heissen.
  const PDF_NAME = {polo: 'Polo', tshirt: 'T-Shirt', zip: 'Zip-T-Shirt', hoodie: 'Hoodie', oversize: 'Oversize-T-Shirt'};
  const pdfName = (modell, groessen, position, anzahl) => `${PDF_NAME[modell] || 'Shirt'}_${groessen.join('_')}${anzahl > 1 ? `_Design-${String(position).padStart(2, '0')}` : ''}.pdf`;
  async function erstelle(design) {
    const r = await erstelleDateien(design), {dateiGroessen, ...rest} = r;
    const alle = [...new Set((design.rows || []).map(z => String(z.size)))].sort((a, b) => S.LEITER.indexOf(S.norm(a)) - S.LEITER.indexOf(S.norm(b)));
    const files = r.files.map((f, i) => /\.pdf$/i.test(f.name) ? new File([f], pdfName(design.model, dateiGroessen?.[i] ? [dateiGroessen[i]] : alle, design.position || 1, design.anzahlDesigns || 1), {type: f.type}) : f);
    return {...rest, files};
  }

  async function erstelleDateien(design) {
    // Polo-Designer (polo-designer.html): Die Produktionsdateien wurden im Designer exakt aus dem Herstellerschnitt
    // erstellt und liegen fertig bei. Sie werden unverändert mit der Bestellung verschickt.
    if (Array.isArray(design.produktion) && design.produktion.length) {
      // Gleiches Design in mehreren Grössen: je Grösse ein Druckbogen. Nur die Grössen mitschicken, die noch bestellt sind.
      const teile = design.produktionTeile;
      if (Array.isArray(teile) && teile.length === design.produktion.length) {
        const bestellt = new Set((design.rows || []).map(r => String(r.size)));
        const idx = teile.map((t, i) => i).filter(i => bestellt.has(String(teile[i].size)));
        if (bestellt.size !== new Set(idx.map(i => String(teile[i].size))).size) throw Error('Für eine bestellte Grösse fehlt der Druckbogen – bitte manuell erstellen.');
        const infos = idx.map(i => teile[i].info || {});
        const druck = Object.fromEntries(idx.map(i => [String(teile[i].size), teile[i].info?.druckgroesse]));
        return {files: idx.map(i => design.produktion[i]), dateiGroessen: idx.map(i => String(teile[i].size)), info: {...infos[0],
          druckgroesse: infos.map(x => x.druckgroesse).join(', '), kundengroesse: infos.map(x => x.kundengroesse).join(', '),
          hinweise: [...new Set([...(idx.length > 1 ? [`ACHTUNG: gleiches Design in ${idx.length} Grössen – je Grösse ein eigener Druckbogen.`] : []), ...infos.flatMap(x => x.hinweise || [])])],
          groessen: design.rows.map(r => ({kunde: S.norm(r.size), druck: druck[String(r.size)] || S.druckgroesse(r.size), anzahl: Number(r.count ?? r.quantity)}))}};
      }
      const info = {...(design.produktionInfo || {})};
      info.groessen = (design.rows || []).map(r => ({kunde: S.norm(r.size), druck: info.druckgroesse || S.druckgroesse(r.size), anzahl: Number(r.count ?? r.quantity)}));
      return {files: design.produktion, dateiGroessen: info.kundengroesse ? design.produktion.map(() => String(info.kundengroesse)) : null, info};
    }
    if (FLACH_MODELLE.includes(design.model) || design.model === 'oversize') {
      try { design = await ergaenzeDruckteile(design); }
      catch (e) {   // lieber eine klare Meldung im Mail als unbrauchbare Druckvorlagen
        if (!flachOk(design.sidePrints)) throw Error('Druckteile fehlen und konnten nicht berechnet werden (' + (e?.message || e) + ') – bitte Design im Designer neu öffnen oder manuell erstellen.');
      }
    }
    if (design.model === "oversize" || (FLACH_MODELLE.includes(design.model) && flachOk(design.sidePrints))) return erstelleOversize(design);
    const modell = design.model in S.MODELLE ? design.model : null;
    const nr = String(design.number || 1).padStart(2, '0'), base = `ShirtBOX_Design-${nr}`;
    const files = [new File([await weissePng(design.blob)], `${base}_Vorschau.png`, {type: 'image/png'})];
    if (!modell) return {files, info: {modell: design.model, fehler: 'Für dieses Modell gibt es keinen Schnitt.'}};
    const groessen = [...new Set(design.rows.map(r => S.druckgroesse(r.size)).filter(Boolean))].sort((a, b) => S.LEITER.indexOf(a) - S.LEITER.indexOf(b));
    if (!groessen.length) throw Error(`Design ${nr}: keine gültige Grösse`);
    const q = await quelle(design.blob), m = S.MODELLE[modell];
    // R10g: flach aufbauen (Muster + Motive). Nur wenn die Analyse scheitert, alter Weg (Foto verzerren).
    let an = null; try { an = await analyse(design.blob, modell); } catch (e) { console.warn('Flache Druckvorbereitung nicht möglich, Foto-Abbildung:', e); }
    const zeilen = design.rows.map(r => ({kunde: S.norm(r.size), druck: S.druckgroesse(r.size), anzahl: Number(r.count ?? r.quantity)}));
    const bilder = {}, seiten = [];
    let erste = null;
    for (const [n, g] of groessen.entries()) {
      const grad = gradiere(modell, g), sichtbar = [];
      const teile = grad.teile.filter(t => !t.hidden), fs = teile.map(t => abbildung(modell, t, grad.teile, q));
      const pxCm = an ? an.brustPx / (grad.masse.B || 55) : 0, orte = an ? motivOrte(teile, fs, an.motive, pxCm, an.kapuzeRect) : null;
      for (const [ti, t] of teile.entries()) {
        t.bleed = versatz(t.pts, P.beschnitt);
        const r = an ? rendereFlach(t, gruppeFuer(an, t, fs[ti]), orte.get(t), pxCm) : rendere(t, fs[ti], q);
        t.bildBox = r.box; t.bild = r; sichtbar.push(t);
      }
      const lage = lege(sichtbar), keys = [];
      for (const [i, t] of lage.teile.entries()) {
        const k = `${n}x${i}`, c = t.bild.canvas;
        bilder[k] = {jpg: new Uint8Array(await (await toBlob(c, 'image/jpeg', P.jpegQualitaet)).arrayBuffer()), w: c.width, h: c.height};
        keys.push(k);
      }
      const kunden = zeilen.filter(z => z.druck === g).map(z => `${z.kunde} x${z.anzahl}`).join(', ');
      const kopf = {groesse: g, kurz: `D${nr}`, lang: `${PDF_NAME[modell]} ${g} · ShirtBOX Design ${nr} · Print size ${g} (ordered ${kunden}) · ${lage.breite} x ${lage.hoehe} cm · Pattern: ${QUELLE_EN[modell]}${grad.extrapoliert ? ' · MEASUREMENTS EXTRAPOLATED' : ''} · Seam ${P.nahtzugabe} cm incl. · Bleed ${P.beschnitt * 10} mm · ${P.farbprofil} · Cut line = CutContour`};
      seiten.push({lage, kopf, grad, inhalt: seitenInhalt(lage, kopf, keys)});
      if (!erste) erste = await vorschau(lage, kopf, lage.teile.map(t => t.bild));
      for (const t of lage.teile) { t.bild.canvas.width = t.bild.canvas.height = 1; }
    }
    const pdfBlob = await pdf(seiten, bilder, {titel: `${PDF_NAME[modell]} ${groessen.join(' ')}`, thema: `Flat from shirt image. Base size ${P.grundgroesse}.`});
    // R19: nur noch der Druckbogen (keine PNG/Vorschau-Bilder im Mail)
    return {files: [new File([pdfBlob], `${base}_Druckbogen.pdf`, {type: 'application/pdf'})], info: {
      modell: m.label, test: !!m.test, schnitt: m.quelle, grafik: an ? 'flach: Stoffmuster aus dem Shirt-Bild (ohne Falten/Schatten) + Motive unverzerrt an gleicher Stelle' : '1:1 aus dem Shirt-Bild (Foto-Abbildung)', hinweise: [],
      dpi: {bild: Math.round(P.pxProCm * 2.54)},
      groessen: zeilen.map(z => ({...z, extrapoliert: gradiere(modell, z.druck).extrapoliert})),
      boegen: seiten.map(s => ({groesse: s.kopf.groesse, breite: s.lage.breite, hoehe: s.lage.hoehe, masse: s.grad.masse, extrapoliert: s.grad.extrapoliert})),
      parameter: {...P}
    }};
  }

  // Designs aus der Übernahme lesen (Modell und Beschreibung stehen dort).
  async function designs() {
    const saved = await window.ShirtboxDesignTransfer?.load?.().catch(() => null);
    return (saved?.blobs || []).map((item, i) => ({blob: item.blob || item, model: item.model || (/Modell: Hoodie/.test(item.prompt || '') ? 'hoodie' : /Modell: T-Shirt/.test(item.prompt || '') ? 'tshirt' : /Modell: Zip-Shirt/.test(item.prompt || '') ? 'zip' : /Modell: Oversize/.test(item.prompt || '') ? 'oversize' : 'polo'), prompt: item.prompt || '', placement: item.placement || '', originals: item.originals || [], sidePrints: item.sidePrints || null, number: item.number || i + 1, produktion: Array.isArray(item.produktion) ? item.produktion : null, produktionTeile: item.produktionTeile || null, produktionInfo: item.produktionInfo || null}));
  }
  const vorbereiten = async () => {}; // keine KI-Vorbereitung mehr nötig

  window.ShirtboxPrint = {erstelle, weissePng, designs, vorbereiten, gradiere, lege, quelle, abbildung, _analyse: analyse, _motivOrte: motivOrte};
})();
