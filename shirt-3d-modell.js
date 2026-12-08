// ShirtBOX R17 – 3D-Modelle T-Shirt (Rundhals), Zip-Shirt (Stehkragen + kurzer Reissverschluss) und Hoodie
// (Kapuze, Kängurutasche, Bündchen). Ohne Bibliothek, ohne Lizenzkosten. Gleiche Technik wie polo-3d-modell.js (R16).
//
// Wozu: Aus diesen Modellen werden die leeren Vorlagen gerendert (tshirt-/zip-/hoodie-vorlage-3d.jpg), auf die die KI
// das Kundendesign malt. Die Form der Vorlage stimmt dadurch mit dem Herstellerschnitt überein, und die Druckteile
// lassen sich 1:1 aus dem KI-Bild ausschneiden (Vermessung: PROFILE in oversize-flat.js).
// Eine drehbare 3D-Ansicht gibt es ab R17 nicht mehr (Wunsch 08.12.2026).
//
// Grundlage (schnittmuster-daten.js, TEILE, Grösse M, inkl. 1 cm Naht):
//   T-Shirt  (t-shirt.pdf):  Vorderteil 55.1 x 77.88, Rückenteil 55.1 x 78.8, Ärmel 55.72 x 28.06, Halsbündchen 54.95 x 5.6 cm
//   Zip-Shirt (Polo-Masse, POLO.pdf): Vorderteil 55.1 x 78.47, Rückenteil 55.11 x 79.32, Ärmel 55.74 x 28.05,
//            Stehkragen aussen/innen je 54.77 x 6 cm (4 cm sichtbar), Reissverschluss 14 cm (einfarbig, nicht bedruckt)
//   Hoodie   (hoodies.pdf):  Vorderteil 61.16 x 66.48, Rückenteil 61.14 x 66.52, Ärmel 56.29 x 59.02, Kapuze je 32.16 x 43.45,
//            Kängurutasche 45.96 x 26.64, Hüftbund 85.6 x 14.6, Ärmelbündchen 21 x 14.6 cm (Bündchen doppelt gelegt)
//
// UV-Mapping wie Polo: u = 0..1 über die Breite des Bildrahmens des Schnittteils, v = 0 unten .. 1 oben, über Bogenlängen
// auf der Oberfläche (Stoff wird nicht gestaucht). Sichtbarer Stoff beginnt nach Naht bzw. Saum.
// Koordinaten: y nach oben (unterste Kante y = 0), x nach rechts aus Sicht des Betrachters, z zum Betrachter (vorne).
(function (root) {
  'use strict';

  // Grundwerte = Polo (R16, aus POLO.pdf vermessen). Die Modelle überschreiben nur, was ihr Schnitt anders hat.
  const BASIS = {
    teil: {vorne: [55.1, 78.47], hinten: [55.11, 79.32], aermel: [55.74, 28.05], kragen: [54.77, 11.14]},
    naht: 1.0, saum: 2.0, aermelSaum: 2.0, rollsaum: true, aermelRollsaum: true,
    halbeBreite: 22.6, kasten: 2.25, saumBogen: 0.5, verjuengung: 0, unten: 0,
    halsSeite: 70.6, schulter: 65.6, achsel: 45.6,
    halsBreite: 6.6, halsVorne: 7.4, halsHinten: 1.6, halsTiefeV: 4.4, halsTiefeH: 5.6,
    armTiefe: 6.0, armEinzug: 3.6, aermelWinkel: 28, aermelLaenge: 17.6, bundHoehe: 7.0, bundTiefe: 4.4,
    falten: 0.7, aufloesung: 1
  };
  const TYPEN = {
    // T-Shirt: Rumpf und Ärmel wie Polo (t-shirt.pdf ist bis auf den Halsausschnitt fast gleich), Rundhals mit Rippbündchen.
    // Halsausschnitt t-shirt.pdf: vorne 12.3 cm tief, 18.9 cm breit (Polo 9.8 / 15.7) -> weiter und tiefer.
    tshirt: {
      teil: {vorne: [55.1, 77.88], hinten: [55.1, 78.8], aermel: [55.72, 28.06], kragen: [54.95, 5.6]},
      halsSeite: 70.0, halsBreite: 8.3, halsVorne: 9.6, halsHinten: 1.6, halsTiefeV: 5.0, halsTiefeH: 5.9,
      hals: {art: 'rippe', hoehe: 1.8}
    },
    // Zip-Shirt: Polo-Masse 1:1 (Wunsch 08.12.2026), Stehkragen 4 cm, Reissverschluss 14 cm vorne mittig.
    zip: {
      teil: {vorne: [55.1, 78.47], hinten: [55.11, 79.32], aermel: [55.74, 28.05], kragen: [54.77, 6]},
      hals: {art: 'steh', hoehe: 4.0}, rv: {laenge: 14, breite: 2.6}
    },
    // Hoodie: weiter, kürzerer Rumpf + Hüftbund 6.3 cm, lange Ärmel + Bündchen 6.3 cm, Kapuze liegt hinten auf.
    hoodie: {
      teil: {vorne: [61.16, 66.48], hinten: [61.14, 66.52], aermel: [56.29, 59.02], kragen: [32.16, 43.45],
        bund: [85.6, 14.6], manschette: [21, 14.6], tasche: [45.96, 26.64]},
      saum: 1.0, aermelSaum: 1.0, rollsaum: false, aermelRollsaum: false,
      halbeBreite: 25.1, saumBogen: 0.25, verjuengung: 0.07, saumKurve: 1.4, unten: 6.3,
      halsSeite: 66.5, schulter: 60.6, achsel: 40.0,
      halsBreite: 10.1, halsVorne: 7.6, halsHinten: 2.5, halsTiefeV: 6.6, halsTiefeH: 7.4,
      armTiefe: 7.0, armEinzug: 3.0, aermelWinkel: 62, aermelLaenge: 49.5, bundHoehe: 5.7, bundTiefe: 2.3, armTiefeH: 5.6,
      hals: {art: 'kapuze'}, bund: {hoehe: 6.3}, manschette: {hoehe: 6.3}, tasche: true
    }
  };
  // Sichtbare Kängurutasche im Vorderteil (cm im Bildrahmen des Vorderteils, y von oben) – aus TEILE.hoodie.pocket
  // (Rahmen 7.6 / 39.84 im Vorderteil), ohne die kleinen Ecklaschen.
  const TASCHE = [[10.4, 0], [12.8, 0.9], [33.3, 1], [35.6, 0], [35.9, 4], [36.3, 6.4], [36.9, 8.7], [37.4, 9.9], [37.9, 11], [38.9, 12.6], [40.4, 14.6],
    [40.9, 19], [40.9, 26.64], [5.2, 26.64], [5.2, 19], [5.7, 14.5], [7.2, 12.6], [8.2, 11], [8.7, 9.9], [9.1, 8.6], [9.7, 6.4], [10.1, 4]].map(([x, y]) => [x + 7.6, y + 39.84]);

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const superE = (u, n) => Math.pow(Math.max(0, 1 - Math.pow(Math.min(1, Math.abs(u)), n)), 1 / n);
  function noise2(x, y) {
    const h = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
    return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
  }
  function solveDepth(a, n, halfArc) {
    const arc = b => { let s = 0, px = 0, pz = b; const N = 400; for (let i = 1; i <= N; i++) { const x = a * i / N, z = b * superE(x / a, n); s += Math.hypot(x - px, z - pz); px = x; pz = z; } return s; };
    let lo = 1, hi = halfArc;
    for (let k = 0; k < 50; k++) { const m = (lo + hi) / 2; if (arc(m) > halfArc) hi = m; else lo = m; }
    return (lo + hi) / 2;
  }
  function inPoly(pts, x, y) { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const a = pts[i], b = pts[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; }
  // Fläche aus Gitterzeilen (rows x cols, je Zeile ein Punktring) als Dreiecke
  function gridIndex(rows, cols, flip, closed) {
    const idx = [], cc = closed ? cols : cols - 1;
    for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cc; i++) {
      const p = j * cols + i, q = j * cols + (i + 1) % cols, r = p + cols, s = q + cols;
      if (flip) idx.push(p, r, q, q, r, s); else idx.push(p, q, r, q, s, r);
    }
    return idx;
  }

  function build(options) {
    const typ = (options && options.typ) || 'tshirt', T = TYPEN[typ] || TYPEN.tshirt;
    const P = Object.assign({}, BASIS, T, options || {});
    P.teil = Object.assign({}, BASIS.teil, T.teil, (options || {}).teil);
    const [AW, AH] = P.teil.aermel;
    const y0 = P.unten;                                    // Unterkante Rumpfstoff (Hoodie: über dem Hüftbund)
    const a = P.halbeBreite, tiefe = solveDepth(a, P.kasten, P.teil.vorne[0] / 2 - P.naht);
    const rn = P.halsBreite, ySh = P.schulter, yNS = P.halsSeite, yUL = P.achsel;
    const yc = (ySh + yUL) / 2, rs = (ySh - yUL) / 2;
    const Q = P.aufloesung;
    // Verjüngung zum Saum (Hoodie: unten 58 statt 61.2 cm breit) – Querschnitt wird unter der Achsel enger
    const kY = y => 1 - P.verjuengung * clamp((yUL - 4 - y) / (yUL - 4 - y0), 0, 1);

    const scoopV = (x, depth) => yNS - depth * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(x) / rn, 2.2)), 1 / 2.2);
    const yTopB = (x, back) => Math.abs(x) <= rn ? scoopV(x, back ? P.halsHinten : P.halsVorne)
      : yNS - (yNS - ySh) * Math.pow(Math.min(1, (Math.abs(x) - rn) / (a - P.armEinzug - rn)), 1.1);
    const yTop = (x, back) => Math.abs(x) <= a - P.armEinzug ? yTopB(x, back) : yArmAt(Math.abs(x));
    const zNeck = (x, back) => Math.abs(x) >= rn ? 0 : (back ? P.halsTiefeH : P.halsTiefeV) * Math.sqrt(1 - (x / rn) ** 2);
    const zArm = y => (y <= yUL || y >= ySh) ? 0 : P.armTiefe * Math.sqrt(Math.max(0, 1 - ((y - yc) / rs) ** 2));
    const xArm = y => a - P.armEinzug * Math.pow(clamp((y - yUL) / (ySh - yUL), 0, 1), 1.6);
    const yArmAt = ax => yUL + (ySh - yUL) * Math.pow(clamp((a - ax) / P.armEinzug, 0, 1), 1 / 1.6);
    function zSmooth(x, y, back) {
      const top = yTop(x, back), arm = Math.abs(x) > a - P.armEinzug, zt = arm ? zArm(top) : zNeck(x, back);
      const zBody = tiefe * (1 + 0.04 * smooth(44, 30, y) * smooth(10, 26, y)) * superE(x / a, P.kasten);
      const d = Math.max(0, top - y), s = Math.min(1, d / (arm ? 4 : 5.5)), T2 = Math.sqrt(Math.max(0, 1 - (1 - s) * (1 - s)));
      return zt + (zBody - zt) * T2;
    }
    // Oberfläche (mit Verjüngung) an Stelle x (vor Verjüngung), y
    const surf = (x, y, back) => { const k = kY(y); return [x * k, y, (back ? -1 : 1) * zSmooth(x, y, back) * k]; };

    const RR = 0.2, ROLL = [[RR * (1 - Math.cos(Math.PI / 4)), -RR * Math.sin(Math.PI / 4)], [RR, -RR], [RR * (1 + Math.sin(Math.PI / 4)), -RR * Math.cos(Math.PI / 4)], [2 * RR, 0.05], [2 * RR + 0.03, 0.9], [2 * RR + 0.03, 1.8], [2 * RR, 2.0]];

    function fold(x, y, back) {
      const F = P.falten; if (!F) return 0;
      const ph = back ? 1.9 : 0.3;
      let f = 0;
      f += 0.45 * Math.sin(x / 6.8 + ph + 0.5 * Math.sin(y / 9 + x / 13)) * smooth(y0 + 26, y0, y);
      for (const s of [-1, 1]) {
        const x0 = s * (a - 1), yA = yUL, x1 = s * (a - 12), y1 = yUL - 10;
        const dx = x1 - x0, dy = y1 - yA, L2 = dx * dx + dy * dy, t = clamp(((x - x0) * dx + (y - yA) * dy) / L2, 0, 1);
        const d = Math.hypot(x - (x0 + t * dx), y - (yA + t * dy));
        f += 0.55 * Math.exp(-(d * d) / 4) * (1 - t) * (back ? 0.6 : 1);
        const dd = Math.hypot(x - s * (a - 2.5), y - (yUL - 2.5)); f -= 0.5 * Math.exp(-(dd * dd) / 16);
      }
      f += 0.28 * noise2(x / 10 + (back ? 9 : 0), y / 12) + 0.1 * noise2(x / 4.2, y / 5.2 + (back ? 3 : 0));
      return f * F;
    }

    // ---------------------------------------------------------------- Rumpf
    function bodyPanel(back) {
      const [RW, RH] = back ? P.teil.hinten : P.teil.vorne;
      const nx = Math.round(110 * Q), ny = Math.round(128 * Q);
      const xs = new Set();
      for (let i = 0; i <= nx; i++) xs.add(+(a * Math.sin(Math.PI * (i / nx - 0.5))).toFixed(5));
      xs.add(rn); xs.add(-rn); xs.add(+(a - P.armEinzug).toFixed(5)); xs.add(-(a - P.armEinzug).toFixed(5));
      if (P.rv) { xs.add(P.rv.breite / 2); xs.add(-P.rv.breite / 2); }
      const X = [...xs].sort((p, q) => p - q);
      const cols = X.length, R0 = P.rollsaum ? ROLL.length : 0, rows = ny + 1 + R0;
      const pos = new Float32Array(cols * rows * 3), shade = new Float32Array(cols * rows), zSm = new Float32Array(cols * rows);
      const zSign = back ? -1 : 1;
      for (let i = 0; i < cols; i++) {
        const x = X[i], top = yTop(x, back);
        for (let jj = 0; jj <= ny; jj++) {
          const j = jj + R0;
          const hem = y0 + P.saumBogen * Math.pow(x / a, 2);
          const t = 1 - Math.pow(1 - jj / ny, 1.25), y = hem + t * (top - hem);
          let z = zSmooth(x, y, back);
          const d = Math.max(0, top - y);
          const free = clamp(z / 4, 0, 1) * smooth(0, 3, d) * smooth(a, a - 3.5, Math.abs(x));
          z += fold(x, y, back) * free;
          const k = kY(y), q = (j * cols + i) * 3; pos[q] = x * k; pos[q + 1] = y; pos[q + 2] = zSign * z * k; zSm[j * cols + i] = zSmooth(x, y, back) * k;
          let ao = 1;
          ao -= 0.15 * smooth(a - 8, a, Math.abs(x)) * smooth(yUL + 6, yUL - 6, y) * smooth(yUL - 26, yUL - 6, y);
          ao -= 0.05 * smooth(y0 + 2.2, y0, y) * (P.rollsaum ? 1 : 0.4);
          ao -= 0.07 * smooth(1.5, 0, d) * (Math.abs(x) < rn ? 1.4 : 0.6);
          shade[j * cols + i] = ao;
        }
        if (R0) {
          const e = R0 * cols + i, ex = pos[e * 3], ey = pos[e * 3 + 1], ez = pos[e * 3 + 2];
          let nxx = -ex, nz = -ez; const nl = Math.hypot(nxx, nz) || 1; nxx /= nl; nz /= nl;
          ROLL.forEach(([inw, dy], r) => { const q = (R0 - 1 - r) * cols + i; pos[q * 3] = ex + nxx * inw; pos[q * 3 + 1] = ey + dy; pos[q * 3 + 2] = ez + nz * inw; shade[q] = dy > 0.05 ? 0.72 : 0.9; });
        }
      }
      // UV wie Polo: u = Bogenlänge entlang der Gitterzeile ab Mitte, im Armloch entlang des Körperquerschnitts;
      // v = Bogenlänge die Spalte hinauf ab Saumkante + Saumzugabe.
      const uv = new Float32Array(cols * rows * 2), mid = X.indexOf(X.reduce((p, q) => Math.abs(q) < Math.abs(p) ? q : p));
      const xe = +(a - P.armEinzug).toFixed(5), iR = X.indexOf(xe), iL = X.indexOf(-xe), sE = superE(xe / a, P.kasten);
      let zb = [0, 0], kk = 1;
      // R17 (Verjüngung, Hoodie): unter dem Armloch die glatte, verjüngte Oberfläche (ohne Falten) statt der Polo-Formel
      const zU = q => { const x = pos[q * 3] / kk; if (Math.abs(x) <= xe + 1e-6) return Math.abs(pos[q * 3 + 2]);
        return P.verjuengung && pos[q * 3 + 1] <= yUL - 3 ? zSm[q] : zb[x < 0 ? 0 : 1] + tiefe * kk * (superE(x / a, P.kasten) - sE); };
      for (let j = 0; j < rows; j++) {
        kk = kY(pos[(j * cols + mid) * 3 + 1]);
        zb = [Math.abs(pos[(j * cols + iL) * 3 + 2]), Math.abs(pos[(j * cols + iR) * 3 + 2])];
        const s = new Float32Array(cols);
        for (let i = mid + 1; i < cols; i++) { const p = j * cols + i, q = p - 1; s[i] = s[i - 1] + Math.hypot(pos[p * 3] - pos[q * 3], zU(p) - zU(q)); }
        for (let i = mid - 1; i >= 0; i--) { const p = j * cols + i, q = p + 1; s[i] = s[i + 1] - Math.hypot(pos[p * 3] - pos[q * 3], zU(p) - zU(q)); }
        for (let i = 0; i < cols; i++) uv[(j * cols + i) * 2] = (RW / 2 + (back ? -s[i] : s[i])) / RW;
      }
      for (let i = 0; i < cols; i++) {
        let s = 0; const v = new Float32Array(rows);
        for (let j = 0; j < rows; j++) {
          if (j) { const p = (j * cols + i) * 3, q = ((j - 1) * cols + i) * 3; s += Math.hypot(pos[p] - pos[q], pos[p + 1] - pos[q + 1], pos[p + 2] - pos[q + 2]); }
          v[j] = s;
        }
        // Saumkante im Schnitt gebogen (Hoodie vorne: Seiten 1.4 cm höher als die Mitte)
        const sk = back ? 0 : (P.saumKurve || 0) * (2 * uv[(R0 * cols + i) * 2] - 1) ** 2;
        for (let j = 0; j < rows; j++) uv[(j * cols + i) * 2 + 1] = (v[j] - v[R0] + P.saum + sk) / RH;
      }
      return {position: pos, uv, shade, index: gridIndex(rows, cols, back), cols, rows, R0, X};
    }

    // ---------------------------------------------------------------- Ärmel (eingesetzt; Hoodie lang mit Bündchen)
    const al = P.aermelWinkel * Math.PI / 180;
    const sleeveGeo = side => {
      const up = [side * Math.sin(al), Math.cos(al)], dir = [side * Math.cos(al), -Math.sin(al)];
      return {up, dir, C: [side * a + dir[0] * P.aermelLaenge, yc + dir[1] * P.aermelLaenge]};
    };
    function sleeve(side) {
      const lang = P.aermelLaenge > 30;
      const nk = 2 * Math.round(56 * Q), nj = Math.round((lang ? 90 : 44) * Q);
      const sgnZ = side > 0 ? -1 : 1, {up, dir, C} = sleeveGeo(side);
      const cols = nk + 1, R0 = P.aermelRollsaum ? ROLL.length : 0, rows = nj + 1 + R0;
      const pos = new Float32Array(cols * rows * 3), shade = new Float32Array(cols * rows);
      for (let j = 0; j <= nj; j++) {
        const t = j / nj, e = t * t * (3 - 2 * t) * 0.3 + t * 0.7;
        // lange Ärmel: verjüngt, kurz vor dem Bündchen leicht gebauscht
        const bausch = lang ? 1 + 0.05 * Math.exp(-((t - 0.9) ** 2) / 0.004) : 1;
        for (let k = 0; k < cols; k++) {
          const psi = -Math.PI + 2 * Math.PI * k / nk, c = Math.cos(psi), sn = Math.sin(psi);
          const yr = yc + rs * c, r0 = [side * xArm(yr), yr, sgnZ * (P.armTiefeH || P.armTiefe) * sn];
          const r1 = [C[0] + up[0] * P.bundHoehe * c * bausch, C[1] + up[1] * P.bundHoehe * c * bausch, sgnZ * P.bundTiefe * sn * bausch];
          let x = r0[0] + (r1[0] - r0[0]) * e, y = r0[1] + (r1[1] - r0[1]) * e, z = r0[2] + (r1[2] - r0[2]) * e;
          const bul = (lang ? Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.15)), 0.8) * (1.05 + 0.3 * Math.max(0, -c)) * (1 - 0.75 * smooth(0.55, 1, t)) : Math.sin(Math.PI * t) * (0.45 + 0.25 * Math.max(0, -c))) + 0.9 * Math.max(0, c) * Math.sin(Math.PI * Math.min(1, t * (lang ? 6 : 2.2))) * (1 - t);
          let fo = 0;
          if (P.falten) {
            if (lang) {   // Knautschfalten über dem Bündchen und in der Armbeuge
              fo += 0.35 * Math.sin(t * 38 + psi * 1.7 + side) * smooth(0.7, 0.95, t) * smooth(1, 0.96, t);
              fo += 0.25 * Math.sin(t * 22 + psi * 1.2) * Math.max(0, -c) * smooth(0.25, 0.5, t) * smooth(0.75, 0.55, t);
            } else fo += 0.3 * Math.sin(t * 13 + psi * 1.3) * (1 - t) * Math.max(0, -c);
            fo += 0.16 * noise2(t * (lang ? 11 : 5) + side * 3, psi * 1.6) + 0.12 * Math.sin(psi * 3 + t * 4 + side);
            fo *= P.falten * smooth(0, 0.12, t) * smooth(1, lang ? 0.97 : 0.88, t);
          }
          const nrx = up[0] * c, nry = up[1] * c, nrz = sgnZ * sn, m = bul + fo;
          x += nrx * m; y += nry * m; z += nrz * m * 1.1;
          const q = (j * cols + k) * 3; pos[q] = x; pos[q + 1] = y; pos[q + 2] = z;
          shade[j * cols + k] = 1 - 0.18 * Math.max(0, -c) * smooth(0.45, 0, t) - 0.05 * smooth(0.93, 1, t);
        }
      }
      if (R0) for (let k = 0; k < cols; k++) {
        const e = (nj * cols + k) * 3, ex = pos[e], ey = pos[e + 1], ez = pos[e + 2];
        let nx = C[0] - ex, ny2 = C[1] - ey, nz = -ez; const nl = Math.hypot(nx, ny2, nz) || 1; nx /= nl; ny2 /= nl; nz /= nl;
        ROLL.forEach(([inw, along], r) => { const q = (nj + 1 + r) * cols + k; pos[q * 3] = ex + nx * inw - dir[0] * along; pos[q * 3 + 1] = ey + ny2 * inw - dir[1] * along; pos[q * 3 + 2] = ez + nz * inw; shade[q] = along > 0.05 ? 0.72 : 0.9; });
      }
      const uv = new Float32Array(cols * rows * 2), mid = nk / 2;
      for (let j = 0; j < rows; j++) {
        const s = new Float32Array(cols);
        for (let k = mid + 1; k < cols; k++) { const p = (j * cols + k) * 3, q = p - 3; s[k] = s[k - 1] + Math.hypot(pos[p] - pos[q], pos[p + 1] - pos[q + 1], pos[p + 2] - pos[q + 2]); }
        for (let k = mid - 1; k >= 0; k--) { const p = (j * cols + k) * 3, q = p + 3; s[k] = s[k + 1] - Math.hypot(pos[p] - pos[q], pos[p + 1] - pos[q + 1], pos[p + 2] - pos[q + 2]); }
        for (let k = 0; k < cols; k++) uv[(j * cols + k) * 2] = (AW / 2 + s[k]) / AW;
      }
      for (let k = 0; k < cols; k++) {
        let s = 0; const v = new Float32Array(rows);
        for (let j = rows - 1; j >= 0; j--) {
          if (j < rows - 1) { const p = (j * cols + k) * 3, q = ((j + 1) * cols + k) * 3; s += Math.hypot(pos[p] - pos[q], pos[p + 1] - pos[q + 1], pos[p + 2] - pos[q + 2]); }
          v[j] = s;
        }
        for (let j = 0; j < rows; j++) uv[(j * cols + k) * 2 + 1] = (v[j] - v[nj] + P.aermelSaum) / AH;
      }
      const flip = (side > 0) === (sgnZ < 0);
      return {position: pos, uv, shade, index: gridIndex(rows, cols, flip), cols, rows, nj, end: pos.slice(nj * cols * 3, (nj + 1) * cols * 3)};
    }

    // ---------------------------------------------------------------- Rippbündchen (Hüftbund, Ärmelbündchen)
    // ring: Punkte [x,y,z] der oberen Kante (geschlossen), achse: Richtung nach unten/aussen, h: Höhe, eng: Einzug unten
    function rib(ring, center, axis, h, eng, [BW, BH], doppelt = true) {
      const n = ring.length, NR = 10, cols = n, rows = NR + 1;
      const pos = new Float32Array(cols * rows * 3), uv = new Float32Array(cols * rows * 2), shade = new Float32Array(cols * rows);
      let per = 0; const acc = [0];
      for (let k = 1; k < n; k++) { per += Math.hypot(ring[k][0] - ring[k - 1][0], ring[k][1] - ring[k - 1][1], ring[k][2] - ring[k - 1][2]); acc.push(per); }
      for (let j = 0; j <= NR; j++) {
        const t = j / NR, sc = 1 - eng * smooth(0, 1, t) + 0.025 * Math.sin(Math.PI * t), roll = 0.25 * smooth(0.85, 1, t);
        for (let k = 0; k < n; k++) {
          const p = ring[k], q = (j * cols + k) * 3;
          const rx = (p[0] - center[0]) * sc, ry = (p[1] - center[1]) * sc, rz = (p[2] - center[2]) * sc;
          const L = Math.hypot(rx, ry, rz) || 1;
          pos[q] = center[0] + rx - rx / L * roll + axis[0] * h * t; pos[q + 1] = center[1] + ry - ry / L * roll + axis[1] * h * t; pos[q + 2] = center[2] + rz - rz / L * roll + axis[2] * h * t;
          uv[(j * cols + k) * 2] = 0.5 + (acc[k] - per / 2) / BW; uv[(j * cols + k) * 2 + 1] = (doppelt ? (BH - 1) - (BH / 2 - 1) * t : BH - 1 - (BH - 2) * t) / BH;
          shade[j * cols + k] = j === 0 ? 0.8 : j === NR ? 0.86 : 0.97;
        }
      }
      return {position: pos, uv, shade, index: gridIndex(rows, cols, true, false)};
    }

    // ---------------------------------------------------------------- Halsausschnitt-Ring (für Bündchen/Kragen/Kapuze)
    function neckRing(th0, nk) {
      const ring = [];
      for (let k = 0; k <= nk; k++) {
        const th = th0 + (2 * Math.PI - 2 * th0) * k / nk, sx = Math.sin(th), cz = Math.cos(th), backSide = cz < 0;
        const x = rn * sx, rz = backSide ? P.halsTiefeH : P.halsTiefeV;
        const y = yTop(x, backSide), z = backSide ? Math.min(rz * cz, -zSmooth(x, y, true)) : Math.max(rz * cz, zSmooth(x, y, false));
        let nx = sx / rn, nz = cz / rz; const L = Math.hypot(nx, nz); nx /= L; nz /= L;
        ring.push({x, y, z, nx, nz, sx, cz, th});
      }
      const arc = [0]; for (let k = 1; k <= nk; k++) arc.push(arc[k - 1] + Math.hypot(ring[k].x - ring[k - 1].x, ring[k].y - ring[k - 1].y, ring[k].z - ring[k - 1].z));
      return {ring, arc, total: arc[nk]};
    }

    // Rundhals-Rippbündchen (T-Shirt) bzw. Stehkragen (Zip-Shirt): aussen hoch, oben umgelegt, innen wieder hinunter.
    function band(art) {
      const steh = art === 'steh', H = P.hals.hoehe, [KW, KH] = P.teil.kragen;
      const nk = 2 * Math.round(90 * Q), th0 = steh ? Math.asin(clamp(P.rv.breite / 2 * 0.92 / rn, 0, 1)) : 0;
      const {ring, arc, total} = neckRing(th0, nk);
      const NO = 6, NT = 4, NI = 5, rows = NO + NT + NI, cols = nk + 1;
      const pos = new Float32Array(cols * rows * 3), uv = new Float32Array(cols * rows * 2), shade = new Float32Array(cols * rows);
      const dick = steh ? 0.32 : 0.22;
      for (let k = 0; k <= nk; k++) {
        const r = ring[k], front = smooth(0, 0.9, r.cz);
        // Neigung: Rippbündchen liegt vorne flach auf der Brust nach innen-oben, Stehkragen steht fast senkrecht.
        const inn = steh ? 0.55 + 0.4 * front : 0.5 + 1.1 * front, hh = steh ? H * (1 - 0.06 * front) : H * (1 - 0.15 * front);
        const pts = [];
        for (let i = 0; i < NO; i++) { const t = i / (NO - 1), b = Math.sin(Math.PI * t) * 0.12; pts.push([r.x - r.nx * (inn * t - b), r.y + hh * t, r.z - r.nz * (inn * t - b), 0]); }
        const top = pts[NO - 1];
        for (let i = 1; i <= NT; i++) { const ang = Math.PI * i / (NT + 1); pts.push([top[0] - r.nx * dick * (1 - Math.cos(ang)), top[1] + dick * 0.5 * Math.sin(ang), top[2] - r.nz * dick * (1 - Math.cos(ang)), 1]); }
        for (let i = 0; i < NI; i++) { const t = i / (NI - 1); pts.push([top[0] - r.nx * (2 * dick) + r.nx * inn * t * 0.85, top[1] - hh * t * 0.9, top[2] - r.nz * (2 * dick) + r.nz * inn * t * 0.85, 2]); }
        const len = [0]; for (let i = 1; i < rows; i++) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]));
        for (let i = 0; i < rows; i++) {
          const q = (i * cols + k) * 3; pos[q] = pts[i][0]; pos[q + 1] = pts[i][1]; pos[q + 2] = pts[i][2];
          uv[(i * cols + k) * 2] = 0.5 + (arc[k] - total / 2) / KW;
          uv[(i * cols + k) * 2 + 1] = (P.naht + len[i] / len[rows - 1] * (KH - 2 * P.naht)) / KH;
          shade[i * cols + k] = i === 0 ? 0.8 : pts[i][3] === 1 ? 0.95 : pts[i][3] === 2 ? 0.8 : 1;
        }
      }
      return {position: pos, uv, shade, index: gridIndex(rows, cols, false, false), doppelseitig: true, beidseitig: true};
    }

    // ---------------------------------------------------------------- Reissverschluss (einfarbig, nicht bedruckt)
    function zipper() {
      const P2 = [], UV = [], SH = [], I = [];
      const add = (x, y, z, s) => { P2.push(x, y, z); UV.push(0.5, 0.5); SH.push(s); return P2.length / 3 - 1; };
      const yLeiste = yNS - P.halsVorne, B = P.rv.breite / 2, H = P.hals.hoehe;
      const yA = yLeiste - P.rv.laenge, lift = 0.22;
      // Band folgt der Körperoberfläche, oben am Stehkragen hinauf (Kragenhöhe)
      const zAt = (x, y) => y <= yLeiste - 0.05 ? zSmooth(x, y, false) : zSmooth(x, yLeiste - 0.05, false) - (y - yLeiste) * 0.12;
      const strip = (x0, x1, s, l, edge) => {
        const nx = 2, ny = 40, g = [];
        for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const x = x0 + (x1 - x0) * i / nx, y = yA + (yLeiste + H * 0.97 - yA) * j / ny; g.push(add(x, y, zAt(x, y) + l, s * (edge && (i === 0 || i === nx) ? 0.9 : 1))); }
        for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const p = g[j * (nx + 1) + i], q = p + 1, r = p + nx + 1, t = r + 1; I.push(p, q, r, q, t, r); }
      };
      strip(-B, B, 1, lift, true);                       // Stoffband
      strip(-0.38, 0.38, 0.4, lift + 0.12, false);       // Zähne (dunkler)
      // Unterkante des Bandes (Stoffdicke)
      // Schieber oben + Zipper-Lasche
      const yS = yLeiste + H * 0.97 - 1.1, zS = zAt(0, yS) + lift + 0.2;
      const box = (cx, cy, cz, w, h, d, s) => {
        const v = [];
        for (const [dx, dy, dz] of [[-1, -1, 0], [1, -1, 0], [1, 1, 0], [-1, 1, 0], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]]) v.push(add(cx + dx * w / 2, cy + dy * h / 2, cz + dz * d, s * (dz ? 1 : 0.7)));
        for (const f of [[4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]) I.push(v[f[0]], v[f[1]], v[f[2]], v[f[0]], v[f[2]], v[f[3]]);
      };
      box(0, yS, zS - 0.15, 1.3, 1.6, 0.35, 0.48);
      box(0, yS - 1.9, zS + 0.05, 0.9, 2.4, 0.16, 0.55);
      return {position: new Float32Array(P2), uv: new Float32Array(UV), shade: new Float32Array(SH), index: I, einfarbig: true};
    }

    // ---------------------------------------------------------------- Kapuze (abgelegt, R17b)
    // Rand: weicher Wulst um den Hals (hinten ca. 4.5 cm hoch, seitlich auf den Schultern, vorne als V zur Mitte).
    // Kapuze: liegt hinten flach auf dem Rücken, tropfenförmig (oben ca. 27 cm, Mitte ca. 32 cm breit, ca. 33 cm lang,
    // unten abgerundete Spitze), Mittelnaht – wie eine echte abgelegte Kapuze (Schnitt: je Hälfte 32 x 43.5 cm).
    function hoodRim() {
      const nk = 2 * Math.round(100 * Q), {ring} = neckRing(-0.16, nk);
      const NS = 7, NF = 9, rows = NS + NF, cols = nk + 1;
      const pos = new Float32Array(cols * rows * 3), uv = new Float32Array(cols * rows * 2), shade = new Float32Array(cols * rows);
      for (let k = 0; k <= nk; k++) {
        const r0 = ring[k], w = smooth(-0.1, 0.85, r0.cz), ueber = r0.th < 0.12 ? 0.45 * smooth(0.12, -0.05, r0.th) : 0;
        const vF = smooth(0.5, 1, r0.cz), dropY = 4.2 * vF, rx = r0.x * (1 - 0.3 * vF), ry = r0.y - dropY;
        const r = {...r0, x: rx, y: ry, z: dropY > 0.01 ? Math.max(r0.z, zSmooth(rx, Math.min(ry, yTop(rx, false) - 0.01), false) + 0.15) : r0.z};
        const wb = smooth(0.3, -0.9, r.cz);                       // 1 = hinten
        const ws = smooth(0.95, 0.2, Math.abs(r.cz)) * smooth(-0.95, -0.2, r.cz) + smooth(0.2, 0.6, r.cz) * 0;   // seitlich
        const ende = smooth(-0.16, 0.14, r0.th) * smooth(2 * Math.PI + 0.16, 2 * Math.PI - 0.14, r0.th);   // Enden vorne laufen flach aus
        const hS = (2.4 + 0.8 * ws - 0.9 * w - 0.8 * smooth(-0.6, -0.95, r.cz)) * (0.35 + 0.65 * ende), roll = (1.3 + 0.6 * ws) * (0.3 + 0.7 * ende);  // Höhe über dem Hals, Dicke des Wulstes (hinten liegt die Kapuze darüber)
        const top = [r.x + r.nx * (0.5 * wb - 0.2), r.y + hS, r.z + r.nz * (0.5 * wb - 0.2)];
        const dB = [r.nx * 0.45, -0.9, r.nz * 0.45], dF = [-Math.sign(r.sx || 1) * 0.3, -0.9, 0.3];
        let D = dB.map((v, i) => v * (1 - w) + dF[i] * w); const dl = Math.hypot(...D); D = D.map(v => v / dl);
        const LF = 3.0 * (1 - w) + 3.6 * w, pts = [];
        for (let i = 0; i < NS; i++) { const t = i / (NS - 1), bb = Math.sin(Math.PI * t) * 0.4; pts.push([r.x + (top[0] - r.x) * t + r.nx * bb, r.y + (top[1] - r.y) * t, r.z + (top[2] - r.z) * t + r.nz * bb + ueber * t]); }
        // runder Umschlag oben (Halbkreis nach aussen), danach fällt der Stoff auf Schulter/Rücken/Brust
        const NR = 4;
        for (let i = 1; i <= NR; i++) { const ang = Math.PI * i / (NR + 1); pts.push([top[0] + r.nx * roll * (1 - Math.cos(ang)), top[1] + roll * 0.55 * Math.sin(ang), top[2] + r.nz * roll * (1 - Math.cos(ang))]); }
        const bend = [top[0] + r.nx * 2 * roll, top[1], top[2] + r.nz * 2 * roll];
        for (let i = 1; i <= NF - NR; i++) {
          const t = i / (NF - NR); let px = bend[0] + D[0] * LF * t, py = bend[1] + D[1] * LF * t, pz = bend[2] + D[2] * LF * t;
          const back = pz < 0, xs = clamp(px, -a + 0.3, a - 0.3), l = zSmooth(xs, Math.min(py, yTop(xs, back) - 0.01), back) + 0.45 + 0.5 * Math.sin(Math.PI * t);
          pz = back ? Math.min(pz, -l) : Math.max(pz, l * w + pz * (1 - w)) + ueber;
          pts.push([px, py, pz]);
        }
        const len = [0]; for (let i = 1; i < rows; i++) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]));
        for (let i = 0; i < rows; i++) {
          const q = (i * cols + k) * 3; pos[q] = pts[i][0]; pos[q + 1] = pts[i][1]; pos[q + 2] = pts[i][2];
          uv[(i * cols + k) * 2] = k / nk; uv[(i * cols + k) * 2 + 1] = len[i] / len[rows - 1];
          // innen (Futter) dunkler, Umschlag hell, Aussenkante leicht dunkler
          shade[i * cols + k] = i === 0 ? 0.62 : i < NS ? 0.74 + 0.1 * i / NS : i < NS + NR ? 0.97 : i === rows - 1 ? 0.86 : 1;
        }
      }
      return {position: pos, uv, shade, index: gridIndex(rows, cols, false, false), beidseitig: true};
    }
    function hood() {
      const yF = yNS - P.halsHinten + 4.6;           // Umschlag am Nacken (deckt den Kapuzenrand hinten ab)
      const L = 33, wTop = rn + 3.6, wMax = 16.0;
      const halb = d => d < 12 ? wTop + (wMax - wTop) * Math.sin(Math.PI / 2 * d / 12) : wMax * Math.pow(Math.max(0, 1 - Math.pow((d - 12) / (L - 12), 2.2)), 0.62);
      const NU = Math.round(48 * Q), NV = Math.round(70 * Q), cols = NU + 1, rows = NV + 1;
      const pos = new Float32Array(cols * rows * 3), uv = new Float32Array(cols * rows * 2), shade = new Float32Array(cols * rows);
      const D0 = 6;   // oberer Umschlag: die Kapuze rollt über den Nacken nach vorne (verdeckt den Rand hinten)
      for (let j = 0; j <= NV; j++) {
        const dd = -D0 + (L + D0) * j / NV, d = Math.max(0, dd), up = Math.max(0, -dd) / D0, hw = Math.max(0.05, halb(d) * (1 - 0.12 * up));
        for (let i = 0; i <= NU; i++) {
          const s = -1 + 2 * i / NU, x = s * hw, y = yF - d;
          const xs = clamp(x, -a + 0.3, a - 0.3), ys = Math.min(y, yTop(xs, true) - 0.01);
          // gepolstert (2 Lagen + Futter), in der Mitte am dicksten, zum Rand flach; oben unter dem Wulst
          const prof = Math.sin(Math.PI * Math.min(1, (d + 4) / (L + 4)));
          const dick = 0.45 + 2.4 * Math.pow(Math.max(0, 1 - s * s), 0.6) * prof - 0.5 * Math.pow(Math.abs(s), 6);
          const lift = 1.4 * Math.pow(smooth(8, 0, d), 1.5) * Math.sqrt(Math.max(0, 1 - s * s * 0.6));   // runder Umschlag oben
          const z0 = -zSmooth(xs, ys, true) - dick - lift, q = (j * cols + i) * 3;
          pos[q] = x; pos[q + 1] = y + 3.6 * Math.sin(Math.PI / 2 * up); pos[q + 2] = z0 + (1 - Math.cos(Math.PI / 2 * up)) * 3.4 - Math.sin(Math.PI * up) * 1.2;
          uv[(j * cols + i) * 2] = (s + 1) / 2; uv[(j * cols + i) * 2 + 1] = 1 - d / L;
          const naht = Math.exp(-(s * s) / 0.0025), falte = 0.04 * Math.sin(s * 7 + d / 5) * smooth(4, 14, d);
          shade[j * cols + i] = 1 - 0.14 * naht - 0.1 * smooth(0.82, 1, Math.abs(s)) - 0.06 * smooth(0.93, 1, d / L) + falte;
        }
      }
      return {position: pos, uv, shade, index: gridIndex(rows, cols, false, false), beidseitig: true};
    }

    // ---------------------------------------------------------------- Kängurutasche (aufgesetzt, gleiche UV wie Vorderteil)
    // Die Tasche ist im Schnitt ein eigenes Teil, das Motiv läuft aber über sie hinweg (artBox = Rahmen des Vorderteils):
    // darum dieselben UV-Koordinaten wie das Vorderteil. Punkte über die Umkehrung der UV des Vorderteils.
    function pocket(front) {
      const {position: pos, uv, cols, rows} = front, [RW, RH] = P.teil.vorne;
      const at = (A, n, fi, fj) => { const i = clamp(Math.floor(fi), 0, cols - 2), j = clamp(Math.floor(fj), 0, rows - 2), u = fi - i, v = fj - j, o = [];
        for (let c = 0; c < n; c++) { const g = (ii, jj) => A[(jj * cols + ii) * n + c]; o.push(g(i, j) * (1 - u) * (1 - v) + g(i + 1, j) * u * (1 - v) + g(i, j + 1) * (1 - u) * v + g(i + 1, j + 1) * u * v); } return o; };
      // Startschätzung: Spalte mit passendem u in der Mitte, Zeile mit passendem v
      const invert = (U, V) => {
        let fi = cols / 2, fj = rows / 2;
        for (let it = 0; it < 40; it++) {
          const [u0, v0] = at(uv, 2, fi, fj), [u1, v1] = at(uv, 2, fi + 0.5, fj), [u2, v2] = at(uv, 2, fi, fj + 0.5);
          const a11 = (u1 - u0) * 2, a21 = (v1 - v0) * 2, a12 = (u2 - u0) * 2, a22 = (v2 - v0) * 2, det = a11 * a22 - a12 * a21;
          if (Math.abs(det) < 1e-12) break;
          const du = U - u0, dv = V - v0, di = (a22 * du - a12 * dv) / det, dj = (-a21 * du + a11 * dv) / det;
          fi = clamp(fi + clamp(di, -8, 8), 0, cols - 1.001); fj = clamp(fj + clamp(dj, -8, 8), 0, rows - 1.001);
          if (Math.abs(di) + Math.abs(dj) < 1e-4) break;
        }
        return at(pos, 3, fi, fj);
      };
      // Sichtbarer Taschenumriss: oben und seitlich 1 cm Naht nach innen, unten bis Rumpfunterkante
      const poly = TASCHE.map(([x, y]) => [x, Math.min(y, RH - P.saum)]);
      const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length, cy = poly.reduce((s, p) => s + p[1], 0) / poly.length;
      const inset = poly.map(([x, y]) => { const dx = cx - x, dy = cy - y, L = Math.hypot(dx, dy) || 1; return y >= RH - P.saum - 0.01 ? [x + dx / L * 0.9, y] : [x + dx / L * 1.0, y + dy / L * 1.0]; });
      // Umriss fein abtasten
      const B = []; const NB = Math.round(220 * Q);
      let per = 0; const seg = inset.map((p, i) => { const q = inset[(i + 1) % inset.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]); per += l; return l; });
      for (let k = 0; k < NB; k++) { let d = per * k / NB, i = 0; while (d > seg[i]) { d -= seg[i]; i++; } const p = inset[i], q = inset[(i + 1) % inset.length], t = d / seg[i]; B.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
      const NRg = 14, cols2 = NB, rows2 = NRg + 1, P3 = new Float32Array(cols2 * rows2 * 3), UV2 = new Float32Array(cols2 * rows2 * 2), SH = new Float32Array(cols2 * rows2);
      const ccx = (inset[0][0] + inset[3][0]) / 2, ccy = cy + 2;
      for (let j = 0; j <= NRg; j++) for (let k = 0; k < cols2; k++) {
        const s = 1 - j / NRg, px = ccx + (B[k][0] - ccx) * s, py = ccy + (B[k][1] - ccy) * s, U = px / RW, V = 1 - py / RH;
        const p3 = invert(U, V), nl = Math.hypot(p3[0] * 0.15, p3[2]) || 1;
        // Taschenöffnungen (schräge Seiten oben) etwas abstehend
        const open = j === 0 && py < 39.84 + 15.5 && (px < 7.6 + 11 || px > 7.6 + 35) ? 0.35 : 0;
        const lift = 0.28 + open + 0.12 * smooth(0, 3, j);
        const q = (j * cols2 + k) * 3; P3[q] = p3[0] + p3[0] * 0.15 / nl * lift; P3[q + 1] = p3[1]; P3[q + 2] = p3[2] + p3[2] / nl * lift;
        UV2[(j * cols2 + k) * 2] = U; UV2[(j * cols2 + k) * 2 + 1] = V;
        SH[j * cols2 + k] = j === 0 ? 0.8 : j === 1 ? 0.9 : 1;
      }
      return {position: P3, uv: UV2, shade: SH, index: gridIndex(rows2, cols2, true, true)};
    }

    // ---------------------------------------------------------------- zusammenbauen
    const front = bodyPanel(false), back = bodyPanel(true);
    const parts = {front, back, sleeveL: sleeve(1), sleeveR: sleeve(-1)};
    const teile = {front: P.teil.vorne, back: P.teil.hinten, sleeveL: P.teil.aermel, sleeveR: P.teil.aermel, bg: P.teil.kragen};
    if (P.hals.art === 'rippe' || P.hals.art === 'steh') parts.bg = band(P.hals.art);
    if (P.rv) { parts.placket = zipper(); teile.placket = [P.rv.breite + 1, P.rv.laenge + 5]; }
    if (P.hals.art === 'kapuze') { parts.hood = hood(); parts.hoodRim = hoodRim(); teile.hood = [P.teil.kragen[0] * 2, P.teil.kragen[1]]; teile.hoodRim = [P.teil.kragen[0] * 2, 10]; }
    if (P.tasche) { parts.pocket = pocket(front); teile.pocket = P.teil.vorne; }
    if (P.bund) {   // Hüftbund: Ring aus der Unterkante von Vorder- und Rückenteil
      const ring = [], ctr = [0, y0, 0];
      const add = (p, back) => { const c = p.cols, X = p.X; const idx = back ? [...X.keys()].reverse() : [...X.keys()]; for (const i of idx) ring.push([p.position[i * 3], p.position[i * 3 + 1] + 0.05, p.position[i * 3 + 2] * 1.005]); };
      add(front, false); add(back, true);
      parts.band = rib(ring, ctr, [0, -1, 0], P.bund.hoehe, 0.035, P.teil.bund);
      teile.band = P.teil.bund;
    }
    if (P.manschette) {   // Ärmelbündchen: Ring am Ärmelende, verlängert in Ärmelrichtung
      for (const [key, side] of [['cuffL', 1], ['cuffR', -1]]) {
        const s = parts[side > 0 ? 'sleeveL' : 'sleeveR'], {dir, C} = sleeveGeo(side), ring = [];
        for (let k = 0; k < s.cols - 1; k++) ring.push([s.end[k * 3] - dir[0] * 0.05, s.end[k * 3 + 1] - dir[1] * 0.05, s.end[k * 3 + 2] * 0.99]);
        parts[key] = rib(ring, [C[0], C[1], 0], [dir[0], dir[1], 0], P.manschette.hoehe, 0.16, P.teil.manschette);
        teile[key] = P.teil.manschette;
      }
    }
    // Ausdehnung aus allen Punkten (für den Bildausschnitt)
    const box = {x: [Infinity, -Infinity], y: [Infinity, -Infinity], z: [Infinity, -Infinity]};
    for (const p of Object.values(parts)) for (let i = 0; i < p.position.length; i += 3) for (let c = 0; c < 3; c++) { const v = p.position[i + c], k = 'xyz'[c]; if (v < box[k][0]) box[k][0] = v; if (v > box[k][1]) box[k][1] = v; }
    const sx = Math.max(-box.x[0], box.x[1]); box.x = [-sx - 1, sx + 1]; box.y = [box.y[0], box.y[1] + 0.5];
    const masse = {...P, tiefe, teil: {...P.teil, rumpf: P.teil.vorne}, teile};
    return {parts, masse, box, modell: typ};
  }

  const api = {build, BASIS, TYPEN, version: 'r17', modell: typ => ({build: o => build(Object.assign({}, o, {typ}))})};
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ShirtModell = api;
})(typeof window !== 'undefined' ? window : globalThis);
