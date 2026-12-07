// ShirtBOX R16 – 3D-Modell des Polo-Shirts (ohne Bibliothek, ohne Lizenzkosten).
//
// Grundlage: Hersteller-Schnitt POLO.pdf (schnittmuster-daten.js, TEILE.polo, gezeichnet in Grösse M):
//   Vorderteil 55.1 x 78.47 cm, Rückenteil 55.11 x 79.32 cm, Ärmel 55.74 x 28.05 cm (eingesetzt, mit Armkugel),
//   Kragen 54.77 x 11.14 cm (Ober- und Unterkragen). Die Knopfleiste ist einfarbig (nicht bedruckt).
// Die Druckteile enthalten 1 cm Nahtzugabe (schnittmuster-daten.js) und unten 2 cm Saumumschlag.
//
// UV-Mapping: Jede Fläche bekommt UV-Koordinaten in Zentimetern ihres flachen Druckteils (Bildrahmen = Umriss
// des Schnittteils, u = 0..1 über die Breite, v = 0 unten .. 1 oben). Sichtbarer Stoff beginnt also nach Naht-
// zugabe bzw. Saumumschlag – die 3D-Ansicht zeigt genau die Stelle des Druckteils, die am fertigen Shirt sichtbar ist.
// Die Abwicklung wird über Bogenlängen auf der Oberfläche gerechnet (Stoff wird nicht gestaucht).
//
// Koordinaten wie oversize-3d-modell.js: y nach oben (Saum y = 0), x nach rechts aus Sicht des Betrachters,
// z zum Betrachter (Vorderseite). Ärmel "links"/"rechts" = aus Sicht des Trägers.
(function (root) {
  'use strict';

  const DEFAULTS = {
    teil: {vorne: [55.1, 78.47], hinten: [55.11, 79.32], aermel: [55.74, 28.05], kragen: [54.77, 11.14]},
    naht: 1.0,            // Nahtzugabe im Schnitt (schnittmuster-daten.js PARAMETER.nahtzugabe)
    saum: 2.0,            // Saumumschlag Rumpf (Annahme, wie am Ärmel des Schnitts: 2 cm)
    aermelSaum: 2.0,      // Saumumschlag Ärmel (im Schnitt eingezeichnet)
    halbeBreite: 22.6,    // halbe sichtbare Rumpfbreite von vorne
    kasten: 2.25,         // Querschnitt (2 = Ellipse, gross = kastig)
    saumBogen: 0.5,
    halsSeite: 70.6,      // Höhe Halsansatz an der Schulternaht
    schulter: 65.6,       // Höhe Schulterpunkt (Armkugel oben)
    achsel: 45.6,         // Höhe unter dem Arm
    halsBreite: 6.6,      // halbe Halsweite
    halsVorne: 7.4,       // Polo-Ausschnitt vorne (bis Oberkante Knopfleiste)
    halsHinten: 1.6,
    halsTiefeV: 4.4,      // Halsöffnung von oben: vorne
    halsTiefeH: 5.6,      //                       hinten
    armTiefe: 6.0,        // halbe Dicke des Ärmelansatzes
    armEinzug: 3.6,       // eingesetzter Ärmel: Schulterpunkt liegt so viel weiter innen als die Achsel
    aermelWinkel: 28,     // Ärmel unter der Waagrechten (Polo auf Büste)
    aermelLaenge: 17.6,   // Ärmelmitte: Ansatz bis Saum
    bundHoehe: 7.0,       // Ärmelsaum: halbe Höhe
    bundTiefe: 4.4,       //            halbe Dicke
    leiste: {breite: 3.2, laenge: 13.5, knoepfe: 2},   // Knopfleiste (einfarbig)
    falten: 0.7,
    aufloesung: 1
  };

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

  function build(options) {
    const P = Object.assign({}, DEFAULTS, options || {});
    P.teil = Object.assign({}, DEFAULTS.teil, (options || {}).teil);
    P.leiste = Object.assign({}, DEFAULTS.leiste, (options || {}).leiste);
    const [AW, AH] = P.teil.aermel, [KW, KH] = P.teil.kragen;
    const a = P.halbeBreite, tiefe = solveDepth(a, P.kasten, P.teil.vorne[0] / 2 - P.naht);
    const rn = P.halsBreite, ySh = P.schulter, yNS = P.halsSeite, yUL = P.achsel;
    const yc = (ySh + yUL) / 2, rs = (ySh - yUL) / 2;
    const Q = P.aufloesung, LB = P.leiste.breite / 2;

    const scoopV = (x, depth) => yNS - depth * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(x) / rn, 2.2)), 1 / 2.2);
    const yTopB = (x, back) => Math.abs(x) <= rn ? scoopV(x, back ? P.halsHinten : P.halsVorne)
      : yNS - (yNS - ySh) * Math.pow(Math.min(1, (Math.abs(x) - rn) / (a - P.armEinzug - rn)), 1.1);
    // Oberkante des Rumpfteils: Ausschnitt, Schulter, ab dem Schulterpunkt das Armloch
    const yTop = (x, back) => Math.abs(x) <= a - P.armEinzug ? yTopB(x, back) : yArmAt(Math.abs(x));
    const zNeck = (x, back) => Math.abs(x) >= rn ? 0 : (back ? P.halsTiefeH : P.halsTiefeV) * Math.sqrt(1 - (x / rn) ** 2);
    const zArm = y => (y <= yUL || y >= ySh) ? 0 : P.armTiefe * Math.sqrt(Math.max(0, 1 - ((y - yc) / rs) ** 2));
    // Armloch (eingesetzter Ärmel): unten an der Seitennaht (x = a), oben am Schulterpunkt (x = a - Einzug)
    const xArm = y => a - P.armEinzug * Math.pow(clamp((y - yUL) / (ySh - yUL), 0, 1), 1.6);
    const yArmAt = ax => yUL + (ySh - yUL) * Math.pow(clamp((a - ax) / P.armEinzug, 0, 1), 1 / 1.6);   // Umkehrung
    // Rumpf ohne Falten: Abstand von der Mittelebene an Stelle x, y (für Armloch, Kragen, Knopfleiste)
    // glatte Rumpfoberfläche (wie im Rumpf, ohne Falten)
    function zSmooth(x, y, back) {
      const top = yTop(x, back), arm = Math.abs(x) > a - P.armEinzug, zt = arm ? zArm(top) : zNeck(x, back);
      const zBody = tiefe * (1 + 0.04 * smooth(44, 30, y) * smooth(10, 26, y)) * superE(x / a, P.kasten);
      const d = Math.max(0, top - y), s = Math.min(1, d / (arm ? 4 : 5.5)), T = Math.sqrt(Math.max(0, 1 - (1 - s) * (1 - s)));
      return zt + (zBody - zt) * T;
    }
    function arcX(x, y, back) {   // waagrechte Bogenlänge von der Mitte bis x (mit Vorzeichen); über dem Ausschnitt nur waagrecht
      const N = Math.max(4, Math.ceil(Math.abs(x) / 0.5)); let s = 0, px = 0, pz = zSmooth(0, y, back), pin = y <= yTop(0, back) + 0.01;
      for (let k = 1; k <= N; k++) { const xx = x * k / N, zz = zSmooth(xx, y, back), inn = y <= yTop(xx, back) + 0.01; s += inn && pin ? Math.hypot(xx - px, zz - pz) : Math.abs(xx - px); px = xx; pz = zz; pin = inn; }
      return x < 0 ? -s : s;
    }
    const zPanel = zSmooth;

    const RR = 0.2, ROLL = [[RR * (1 - Math.cos(Math.PI / 4)), -RR * Math.sin(Math.PI / 4)], [RR, -RR], [RR * (1 + Math.sin(Math.PI / 4)), -RR * Math.cos(Math.PI / 4)], [2 * RR, 0.05], [2 * RR + 0.03, 0.9], [2 * RR + 0.03, 1.8], [2 * RR, 2.0]];

    // Falten: Polo sitzt näher am Körper als das Oversize-Shirt -> ruhiger Fall, leichte Zugfalten von der Achsel.
    function fold(x, y, back) {
      const F = P.falten; if (!F) return 0;
      const ph = back ? 1.9 : 0.3;
      let f = 0;
      f += 0.45 * Math.sin(x / 6.8 + ph + 0.5 * Math.sin(y / 9 + x / 13)) * smooth(26, 0, y);
      for (const s of [-1, 1]) {
        const x0 = s * (a - 1), y0 = yUL, x1 = s * (a - 12), y1 = yUL - 10;
        const dx = x1 - x0, dy = y1 - y0, L2 = dx * dx + dy * dy, t = clamp(((x - x0) * dx + (y - y0) * dy) / L2, 0, 1);
        const d = Math.hypot(x - (x0 + t * dx), y - (y0 + t * dy));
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
      xs.add(rn); xs.add(-rn); xs.add(+(a - P.armEinzug).toFixed(5)); xs.add(-(a - P.armEinzug).toFixed(5)); if (!back) { xs.add(LB); xs.add(-LB); }
      const X = [...xs].sort((p, q) => p - q);
      const cols = X.length, R0 = ROLL.length, rows = ny + 1 + R0;
      const pos = new Float32Array(cols * rows * 3), shade = new Float32Array(cols * rows);
      const zSign = back ? -1 : 1;
      for (let i = 0; i < cols; i++) {
        const x = X[i], top = yTop(x, back);
        for (let jj = 0; jj <= ny; jj++) {
          const j = jj + R0;
          const hem = P.saumBogen * Math.pow(x / a, 2);
          const t = 1 - Math.pow(1 - jj / ny, 1.25), y = hem + t * (top - hem);
          let z = zSmooth(x, y, back);
          const d = Math.max(0, top - y);
          const free = clamp(z / 4, 0, 1) * smooth(0, 3, d) * smooth(a, a - 3.5, Math.abs(x));
          z += fold(x, y, back) * free;
          const k = (j * cols + i) * 3; pos[k] = x; pos[k + 1] = y; pos[k + 2] = zSign * z;
          let ao = 1;
          ao -= 0.15 * smooth(a - 8, a, Math.abs(x)) * smooth(yUL + 6, yUL - 6, y) * smooth(yUL - 26, yUL - 6, y);
          ao -= 0.05 * smooth(2.2, 0, y);
          ao -= 0.07 * smooth(1.5, 0, d) * (Math.abs(x) < rn ? 1.4 : 0.6);
          shade[j * cols + i] = ao;
        }
        const e = R0 * cols + i, ex = pos[e * 3], ey = pos[e * 3 + 1], ez = pos[e * 3 + 2];
        let nxx = -ex, nz = -ez; const nl = Math.hypot(nxx, nz) || 1; nxx /= nl; nz /= nl;
        ROLL.forEach(([inw, dy], r) => { const q = (R0 - 1 - r) * cols + i; pos[q * 3] = ex + nxx * inw; pos[q * 3 + 1] = ey + dy; pos[q * 3 + 2] = ez + nz * inw; shade[q] = dy > 0.05 ? 0.72 : 0.9; });
      }
      // UV: u = Bogenlänge entlang der Gitterzeile ab Mitte (folgt oben der Schulterlinie wie der flache Schnitt);
      // im Armloch-Bereich entlang des Körperquerschnitts (das Armloch selbst läuft im Schnitt fast senkrecht).
      // v = Bogenlänge die Spalte hinauf ab Saumkante + Saumumschlag.
      const uv = new Float32Array(cols * rows * 2), mid = X.indexOf(X.reduce((p, q) => Math.abs(q) < Math.abs(p) ? q : p));
      const xe = +(a - P.armEinzug).toFixed(5), iR = X.indexOf(xe), iL = X.indexOf(-xe), sE = superE(xe / a, P.kasten);
      let zb = [0, 0];
      const zU = q => { const x = pos[q * 3]; return Math.abs(x) > xe + 1e-6 ? zb[x < 0 ? 0 : 1] + tiefe * (superE(x / a, P.kasten) - sE) : Math.abs(pos[q * 3 + 2]); };
      for (let j = 0; j < rows; j++) {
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
        for (let j = 0; j < rows; j++) uv[(j * cols + i) * 2 + 1] = (v[j] - v[R0] + P.saum) / RH;
      }
      const idx = [];
      for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) {
        const p = j * cols + i, q = p + 1, r = p + cols, s2 = r + 1;
        if (back) idx.push(p, r, q, q, r, s2); else idx.push(p, q, r, q, s2, r);
      }
      return {position: pos, uv, shade, index: idx, cols, rows, R0};
    }

    // ---------------------------------------------------------------- Ärmel (eingesetzt, kurz)
    const al = P.aermelWinkel * Math.PI / 180;
    function sleeve(side) {
      const nk = 2 * Math.round(56 * Q), nj = Math.round(44 * Q);
      const sgnZ = side > 0 ? -1 : 1;
      const up = [side * Math.sin(al), Math.cos(al)], dir = [side * Math.cos(al), -Math.sin(al)];
      const C = [side * a + dir[0] * P.aermelLaenge, yc + dir[1] * P.aermelLaenge];
      const cols = nk + 1, R0 = ROLL.length, rows = nj + 1 + R0;
      const pos = new Float32Array(cols * rows * 3), shade = new Float32Array(cols * rows);
      for (let j = 0; j <= nj; j++) {
        const t = j / nj, e = t * t * (3 - 2 * t) * 0.3 + t * 0.7;
        for (let k = 0; k < cols; k++) {
          const psi = -Math.PI + 2 * Math.PI * k / nk, c = Math.cos(psi), sn = Math.sin(psi);
          const yr = yc + rs * c, r0 = [side * xArm(yr), yr, sgnZ * P.armTiefe * sn];
          const r1 = [C[0] + up[0] * P.bundHoehe * c, C[1] + up[1] * P.bundHoehe * c, sgnZ * P.bundTiefe * sn];
          let x = r0[0] + (r1[0] - r0[0]) * e, y = r0[1] + (r1[1] - r0[1]) * e, z = r0[2] + (r1[2] - r0[2]) * e;
          // Armkugel: oben leicht gewölbt (eingesetzter Ärmel), unten glatt
          const bul = Math.sin(Math.PI * t) * (0.45 + 0.25 * Math.max(0, -c)) + 0.9 * Math.max(0, c) * Math.sin(Math.PI * Math.min(1, t * 2.2)) * (1 - t);
          let fo = 0;
          if (P.falten) {
            fo += 0.3 * Math.sin(t * 13 + psi * 1.3) * (1 - t) * Math.max(0, -c);
            fo += 0.16 * noise2(t * 5 + side * 3, psi * 1.6) + 0.12 * Math.sin(psi * 3 + t * 4 + side);
            fo *= P.falten * smooth(0, 0.12, t) * smooth(1, 0.88, t);
          }
          const nrx = up[0] * c, nry = up[1] * c, nrz = sgnZ * sn, m = bul + fo;
          x += nrx * m; y += nry * m; z += nrz * m * 1.1;
          const q = (j * cols + k) * 3; pos[q] = x; pos[q + 1] = y; pos[q + 2] = z;
          shade[j * cols + k] = 1 - 0.18 * Math.max(0, -c) * smooth(0.45, 0, t) - 0.05 * smooth(0.93, 1, t);
        }
      }
      for (let k = 0; k < cols; k++) {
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
      const idx = [];
      for (let j = 0; j < rows - 1; j++) for (let k = 0; k < nk; k++) {
        const p = j * cols + k, q = p + 1, r = p + cols, s2 = r + 1;
        if ((side > 0) === (sgnZ < 0)) idx.push(p, r, q, q, r, s2); else idx.push(p, q, r, q, s2, r);
      }
      return {position: pos, uv, shade, index: idx, cols, rows};
    }

    // Körperoberfläche vorne (für Knopfleiste und Kragen): z an Stelle x, y
    const zFront = (x, y) => zPanel(x, y, false);
    const yLeiste = yNS - P.halsVorne;   // Oberkante der Knopfleiste = tiefster Punkt des Ausschnitts

    // ---------------------------------------------------------------- Polo-Kragen (Steg + umgelegter Kragen)
    function collar() {
      const nk = 2 * Math.round(90 * Q);
      const th0 = Math.asin(clamp(LB * 0.9 / rn, 0, 1));    // Kragen endet an den Kanten der Knopfleiste
      // Steg (Kragensteg) [nach aussen, nach oben] und umgelegter Kragen: liegt hinten/seitlich auf den Schultern,
      // vorne als Kragenspitzen schräg nach unten aussen auf der Brust (über dem Ausschnitt).
      const NS = 5, NF = 9, rows = NS + NF, cols = nk + 1;
      const pos = new Float32Array(cols * rows * 3), uv = new Float32Array(cols * rows * 2), shade = new Float32Array(cols * rows);
      const ring = [];
      for (let k = 0; k <= nk; k++) {
        const th = th0 + (2 * Math.PI - 2 * th0) * k / nk;
        const sx = Math.sin(th), cz = Math.cos(th), backSide = cz < 0;
        const x = rn * sx, rz = backSide ? P.halsTiefeH : P.halsTiefeV;
        const y = yTop(x, backSide), z = backSide ? rz * cz : Math.max(rz * cz, zFront(x, y));
        let nx = sx / rn, nz = cz / rz; const L = Math.hypot(nx, nz); nx /= L; nz /= L;
        ring.push({x, y, z, nx, nz, sx, w: smooth(0.05, 0.9, cz)});
      }
      const arc = [0]; for (let k = 1; k <= nk; k++) arc.push(arc[k - 1] + Math.hypot(ring[k].x - ring[k - 1].x, ring[k].y - ring[k - 1].y, ring[k].z - ring[k - 1].z));
      const total = arc[nk];
      for (let k = 0; k <= nk; k++) {
        const r = ring[k], w = r.w;
        // Steghöhe: hinten 3 cm, vorne 1.6 cm; Fallrichtung: hinten nach aussen-unten, vorne seitlich-unten der Brust entlang
        const hS = 3.0 * (1 - w) + 1.6 * w;
        const top = [r.x - r.nx * 0.15, r.y + hS, r.z - r.nz * 0.15];
        const bend = [r.x + r.nx * 0.45, r.y + hS + 0.35, r.z + r.nz * 0.45];
        let dB = [r.nx * 0.78, -0.62, r.nz * 0.78], dF = [Math.sign(r.sx || 1) * 0.7, -0.66, 0.2];
        let D = [dB[0] * (1 - w) + dF[0] * w, dB[1] * (1 - w) + dF[1] * w, dB[2] * (1 - w) + dF[2] * w]; const dl = Math.hypot(...D); D = D.map(v => v / dl);
        const LF = 4.8 * (1 - w) + 7.6 * w;   // Kragenspitzen vorne länger
        const ptsK = [];
        for (let i = 0; i < NS; i++) { const t = i / (NS - 1); ptsK.push([r.x + (top[0] - r.x) * t, r.y + (top[1] - r.y) * t, r.z + (top[2] - r.z) * t]); }
        for (let i = 1; i <= NF; i++) {
          const t = i / NF, ease = Math.sin(t * Math.PI / 2);
          let px = bend[0] + D[0] * LF * t, py = bend[1] + D[1] * LF * t - 0.6 * (1 - w) * ease, pz = bend[2] + D[2] * LF * t;
          if (i === 1) { px = (top[0] + px) / 2 + r.nx * 0.25; py = Math.max(top[1], py) + 0.15; pz = (top[2] + pz) / 2 + r.nz * 0.25; }
          if (w > 0.05 && !(pz < 0)) { const zs = zFront(px, Math.min(py, yTop(px, false))) + 0.35; pz = Math.max(pz, zs * w + pz * (1 - w)); }
          ptsK.push([px, py, pz]);
        }
        const len = [0]; for (let i = 1; i < rows; i++) len.push(len[i - 1] + Math.hypot(ptsK[i][0] - ptsK[i - 1][0], ptsK[i][1] - ptsK[i - 1][1], ptsK[i][2] - ptsK[i - 1][2]));
        for (let i = 0; i < rows; i++) {
          const q = (i * cols + k) * 3; pos[q] = ptsK[i][0]; pos[q + 1] = ptsK[i][1]; pos[q + 2] = ptsK[i][2];
          // Druckteil Kragen: Mitte hinten = Bildmitte, v = 0 Halsnaht (unten) .. 1 Aussenkante (oben)
          uv[(i * cols + k) * 2] = 0.5 + (arc[k] - total / 2) / KW;
          uv[(i * cols + k) * 2 + 1] = (P.naht + len[i] / len[rows - 1] * (KH - P.naht - 0.3)) / KH;
          shade[i * cols + k] = i === 0 ? 0.78 : i < NS ? 0.86 : i === NS ? 0.95 : i === rows - 1 ? 0.9 : 1;
        }
      }
      const idx = [];
      for (let i = 0; i < rows - 1; i++) for (let k = 0; k < nk; k++) { const p = i * cols + k, q = p + 1, r = p + cols, s2 = r + 1; idx.push(p, q, r, q, s2, r); }
      return {position: pos, uv, shade, index: idx, doppelseitig: true, beidseitig: true};   // Ober- und Unterkragen bedruckt
    }

    // ---------------------------------------------------------------- Knopfleiste (einfarbig) mit Knöpfen
    function placket() {
      const P2 = [], UV = [], SH = [], I = [];
      const add = (x, y, z, s) => { P2.push(x, y, z); UV.push(0.5, 0.5); SH.push(s); return P2.length / 3 - 1; };
      const nx = 6, ny = 24, y0 = yLeiste - P.leiste.laenge, y1 = yLeiste + 0.2, lift = 0.28;
      const grid = [];
      for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
        const x = -LB + 2 * LB * i / nx, y = y0 + (y1 - y0) * j / ny;
        grid.push(add(x, y, zFront(x, Math.min(y, yLeiste - 0.05)) + lift, 1 - 0.08 * (i === 0 || i === nx)));
      }
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const p = grid[j * (nx + 1) + i], q = p + 1, r = p + nx + 1, s = r + 1; I.push(p, q, r, q, s, r); }
      // seitliche Kanten (Stoffdicke) und Unterkante
      const edge = (ia, ib) => { for (let j = 0; j < ny; j++) { const a0 = grid[j * (nx + 1) + ia], a1 = grid[(j + 1) * (nx + 1) + ia]; const b0 = add(P2[a0 * 3] + ib, P2[a0 * 3 + 1], P2[a0 * 3 + 2] - lift, 0.6), b1 = add(P2[a1 * 3] + ib, P2[a1 * 3 + 1], P2[a1 * 3 + 2] - lift, 0.6); I.push(a0, b0, a1, a1, b0, b1); } };
      edge(0, -0.05); edge(nx, 0.05);
      for (let i = 0; i < nx; i++) { const a0 = grid[i], a1 = grid[i + 1], b0 = add(P2[a0 * 3], P2[a0 * 3 + 1] - 0.05, P2[a0 * 3 + 2] - lift, 0.6), b1 = add(P2[a1 * 3], P2[a1 * 3 + 1] - 0.05, P2[a1 * 3 + 2] - lift, 0.6); I.push(a0, a1, b0, a1, b1, b0); }
      // Ziernaht (Steppnaht) als leichte Abdunklung am Rand ist über die Schattierung angedeutet; Knöpfe:
      const n = P.leiste.knoepfe, R = 0.55, H = 0.22;
      for (let b = 0; b < n; b++) {
        const cy = yLeiste - 2.8 - b * ((P.leiste.laenge - 4.5) / Math.max(1, n - 1 || 1)), cz = zFront(0, cy) + lift;
        const c0 = add(0, cy, cz + H, 0.78), ring = [], ring0 = [], N = 20;
        for (let k = 0; k <= N; k++) { const t = 2 * Math.PI * k / N; ring.push(add(R * Math.cos(t), cy + R * Math.sin(t), cz + H, 0.84)); ring0.push(add(R * Math.cos(t), cy + R * Math.sin(t), cz + 0.02, 0.6)); }
        for (let k = 0; k < N; k++) { I.push(c0, ring[k], ring[k + 1]); I.push(ring[k], ring0[k], ring[k + 1], ring[k + 1], ring0[k], ring0[k + 1]); }
        for (const [dx, dy] of [[-0.17, 0.17], [0.17, 0.17], [-0.17, -0.17], [0.17, -0.17]]) {   // vier Knopflöcher
          const h = add(dx, cy + dy, cz + H + 0.005, 0.35), hr = [];
          for (let k = 0; k <= 8; k++) { const t = 2 * Math.PI * k / 8; hr.push(add(dx + 0.07 * Math.cos(t), cy + dy + 0.07 * Math.sin(t), cz + H + 0.006, 0.35)); }
          for (let k = 0; k < 8; k++) I.push(h, hr[k], hr[k + 1]);
        }
      }
      return {position: new Float32Array(P2), uv: new Float32Array(UV), shade: new Float32Array(SH), index: I, einfarbig: true};
    }

    const parts = {front: bodyPanel(false), back: bodyPanel(true), sleeveL: sleeve(1), sleeveR: sleeve(-1), bg: collar(), placket: placket()};
    const sx = a + P.aermelLaenge * Math.cos(al) + P.bundHoehe * Math.sin(al) + 1;
    const box = {x: [-sx, sx], y: [Math.min(0, yc - P.aermelLaenge * Math.sin(al) - P.bundHoehe), yNS + 3.4], z: [-tiefe - 1, tiefe + 1]};
    // für die Struktur-Grösse in der 3D-Ansicht (wie Oversize: rumpf/aermel/kragen)
    const masse = {...P, tiefe, teil: {...P.teil, rumpf: P.teil.vorne}};
    return {parts, masse, box, modell: 'polo'};
  }

  const api = {build, DEFAULTS, version: 'r16'};
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PoloModell = api;
})(typeof window !== 'undefined' ? window : globalThis);
