// ShirtBOX R15 – wiederverwendbares 3D-Modell des Oversize T-Shirts (ohne Bibliothek, ohne Lizenzkosten).
//
// Das Modell wird aus wenigen Massen berechnet (Zentimeter, Grundgrösse M des vorläufigen Test-Schnitts in
// schnittmuster-daten.js). Es liefert reine Zahlenlisten (Punkte, UV, Dreiecke, Schattierung), die jede
// 3D-Bibliothek darstellen kann – im Shop Three.js (oversize-3d.js).
//
// UV-Mapping: Jede Fläche bekommt UV-Koordinaten in Zentimetern ihres flachen Druckteils
//   Vorderteil / Rückenteil 64 x 76 cm, Ärmel 50 x 38 cm, Kragen 55 x 7 cm
// (gleich wie in oversize-flat.js und schnittmuster-daten.js). Darum zeigt die 3D-Vorschau exakt dieselben
// Druckgrafiken (Stoffmuster + Motive), die auch in die Druckdateien gehen – keine zweite Grafik, keine KI.
// Die Abwicklung wird über Bogenlängen auf der Oberfläche gerechnet (Stoff wird nicht gestaucht).
//
// Koordinaten: y nach oben (Saum y = 0), x nach rechts aus Sicht des Betrachters (= linke Seite des Trägers),
// z zum Betrachter (Vorderseite). Ärmel "links"/"rechts" = aus Sicht des Trägers (wie in den Druckteilen).
//
// HINWEIS: Die Masse sind VORLÄUFIG (Originalschnitte des Herstellers liegen noch nicht vor).
(function (root) {
  'use strict';

  const DEFAULTS = {
    // Flache Druckteile (cm) – identisch mit oversize-flat.js (PIECES) und schnittmuster-daten.js
    teil: {rumpf: [64, 76], aermel: [50, 38], kragen: [55, 7]},
    halbeBreite: 24,    // halbe sichtbare Rumpfbreite von vorne (Foto: ca. 47-49 cm)
    kasten: 2.9,          // Superellipsen-Exponent des Rumpfquerschnitts (gross = kastiger Oversize-Schnitt)
    saumBogen: 1.1,       // Saum an den Seiten leicht höher (wie im Foto)
    halsSeite: 66.7,      // Höhe Halsansatz an der Schulternaht (kalibriert: Stoff bis dort = 76 cm wie Druckteil)
    schulter: 61.2,         // Höhe äusserer Schulterpunkt (überschnittene, abfallende Schulter wie im Foto)
    achsel: 40,         // Höhe unter dem Arm (Armloch tief, typisch Oversize)
    halsBreite: 10,       // halbe Halsweite (Druckteil: Halsausschnitt 20 cm breit)
    halsVorne: 4.1,       // Tiefe Halsausschnitt vorne (Druckteil 10 cm, über den Stoff gemessen)
    halsHinten: 0,      // Tiefe Halsausschnitt hinten
    halsTiefeV: 7.6,      // Halsöffnung von oben: vorne
    halsTiefeH: 7.0,      //                       hinten
    armTiefe: 6.2,        // halbe Dicke des Ärmelansatzes
    aermelWinkel: 66,     // Neigung der Ärmel unter der Waagrechten (Foto: Ärmel hängen schräg nach unten)
    aermelLaenge: 22,     // Ärmelmitte: Ansatz bis Saum
    bundHoehe: 7.8,       // Ärmelsaum: halbe Höhe
    bundTiefe: 5.0,       //            halbe Dicke
    kragenHoehe: 2.2,
    falten: 1,            // Stärke der natürlichen Stofffalten (0 = glatt)
    aufloesung: 1         // 1 = Standard (~40'000 Dreiecke), 0.6 für schwache Geräte
  };

  // ------------------------------------------------------------------ kleine Hilfen
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const superE = (u, n) => Math.pow(Math.max(0, 1 - Math.pow(Math.min(1, Math.abs(u)), n)), 1 / n);
  // weiches, deterministisches Rauschen (für unregelmässige Falten, immer gleich)
  function noise2(x, y) {
    const h = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
    return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
  }

  // Rumpftiefe b so wählen, dass der halbe Querschnitt (Mitte -> Seitennaht) genau die halbe
  // Druckteilbreite (32 cm) lang ist: Der Stoff wird ohne Dehnung um den Körper gelegt.
  function solveDepth(a, n, halfArc) {
    const arc = b => { let s = 0, px = 0, pz = b; const N = 400; for (let i = 1; i <= N; i++) { const x = a * i / N, z = b * superE(x / a, n); s += Math.hypot(x - px, z - pz); px = x; pz = z; } return s; };
    let lo = 1, hi = halfArc;
    for (let k = 0; k < 50; k++) { const m = (lo + hi) / 2; if (arc(m) > halfArc) hi = m; else lo = m; }
    return (lo + hi) / 2;
  }

  function build(options) {
    const P = Object.assign({}, DEFAULTS, options || {});
    const [RW, RH] = P.teil.rumpf, [AW, AH] = P.teil.aermel, [KW, KH] = P.teil.kragen;
    const a = P.halbeBreite, tiefe = solveDepth(a, P.kasten, RW / 2);
    const rn = P.halsBreite, ySh = P.schulter, yNS = P.halsSeite, yUL = P.achsel;
    const yc = (ySh + yUL) / 2, rs = (ySh - yUL) / 2;
    const Q = P.aufloesung;

    // Oberkante des Vorder-/Rückenteils: Halsausschnitt (|x| < rn) bzw. leicht abfallende Schulter.
    const scoop = (x, depth) => yNS - depth * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(x) / rn, 2.4)), 1 / 2.4);
    const yTop = (x, back) => Math.abs(x) <= rn ? scoop(x, back ? P.halsHinten : P.halsVorne)
      : yNS - (yNS - ySh) * Math.pow((Math.abs(x) - rn) / (a - rn), 1.15);
    const zNeck = (x, back) => Math.abs(x) >= rn ? 0 : (back ? P.halsTiefeH : P.halsTiefeV) * Math.sqrt(1 - (x / rn) ** 2);
    const zArm = y => (y <= yUL || y >= ySh) ? 0 : P.armTiefe * Math.sqrt(Math.max(0, 1 - ((y - yc) / rs) ** 2));

    // Umgeschlagene Säume (Rumpf und Ärmel): [nach innen, entlang] in cm, von der Kante weg nach innen/oben
    const RR = 0.2, ROLL = [[RR * (1 - Math.cos(Math.PI / 4)), -RR * Math.sin(Math.PI / 4)], [RR, -RR], [RR * (1 + Math.sin(Math.PI / 4)), -RR * Math.cos(Math.PI / 4)], [2 * RR, 0.05], [2 * RR + 0.03, 0.9], [2 * RR + 0.03, 1.8], [2 * RR, 2.5]];

    // Natürliche Falten (Verschiebung zur Aussenseite, in cm) – lockerer Fall eines weiten Shirts.
    function fold(x, y, back) {
      const F = P.falten; if (!F) return 0;
      const ph = back ? 1.9 : 0.3;
      let f = 0;
      // Fall am Saum: unregelmässige senkrechte Wellen, nach oben auslaufend
      const hemW = smooth(36, 0, y);
      f += 0.75 * Math.sin(x / 6.3 + ph + 0.5 * Math.sin(y / 8 + x / 13)) * hemW;
      f += 0.35 * Math.sin(x / 3.1 + ph * 2.3) * smooth(14, 0, y);
      // Zugfalten von den Achseln schräg Richtung Mitte (typisch bei überschnittener Schulter)
      for (const s of [-1, 1]) {
        for (const [ox, oy, len, amp] of [[-1, 1, 20, 0.9], [-2, -6, 17, 0.6]]) {
          const x0 = s * (a + ox), y0 = yUL + oy, x1 = s * (a + ox - len * 0.8), y1 = y0 - len * 0.75;
          const dx = x1 - x0, dy = y1 - y0, L2 = dx * dx + dy * dy;
          const t = clamp(((x - x0) * dx + (y - y0) * dy) / L2, 0, 1);
          const d = Math.hypot(x - (x0 + t * dx), y - (y0 + t * dy));
          f += amp * Math.exp(-(d * d) / 4.5) * (1 - t) * (back ? 0.7 : 1);
        }
        // Mulde direkt unter dem Ärmelansatz und senkrechter Seitenfall
        const dd = Math.hypot(x - s * (a - 3), y - (yUL - 3));
        f -= 0.7 * Math.exp(-(dd * dd) / 22);
        f += 0.45 * Math.sin((y + ph * 4) / 5.5) * smooth(a - 10, a - 2, Math.abs(x)) * smooth(yUL, yUL - 8, y);
      }
      // weicher senkrechter Fall an den Seiten (überschüssige Weite des Oversize-Schnitts)
      f += 0.55 * Math.sin(x / 2.9 + y / 40 + ph * 3) * smooth(a - 15, a - 5, Math.abs(x)) * smooth(yUL - 2, yUL - 14, y);
      // Schulter: leichte Delle hinter dem Halsansatz
      f -= 0.35 * Math.exp(-((Math.abs(x) - rn - 5) ** 2) / 30) * smooth(yNS - 14, yNS - 3, y);
      // unregelmässige Stoffbewegung
      f += 0.4 * noise2(x / 10 + (back ? 9 : 0), y / 12) + 0.16 * noise2(x / 4.2, y / 5.2 + (back ? 3 : 0));
      return f * F;
    }

    // ---------------------------------------------------------------- Rumpf (Vorder- bzw. Rückenteil)
    function bodyPanel(back) {
      const nx = Math.round(118 * Q), ny = Math.round(128 * Q);
      // x-Stützstellen: an den Seitennähten dichter, Halsansatz exakt getroffen
      const xs = new Set();
      for (let i = 0; i <= nx; i++) xs.add(+(a * Math.sin(Math.PI * (i / nx - 0.5))).toFixed(5));
      xs.add(rn); xs.add(-rn);
      const X = [...xs].sort((p, q) => p - q);
      const cols = X.length, R0 = ROLL.length, rows = ny + 1 + R0;   // R0 Zusatzreihen: umgeschlagener Saum
      const pos = new Float32Array(cols * rows * 3), shade = new Float32Array(cols * rows);
      const zSign = back ? -1 : 1;
      for (let i = 0; i < cols; i++) {
        const x = X[i], top = yTop(x, back), zt = zNeck(x, back);
        for (let jj = 0; jj <= ny; jj++) {
          const j = jj + R0;
          // oben dichter (Schulterrundung)
          const hem = P.saumBogen * Math.pow(x / a, 2) + (P.falten ? 0.35 * Math.sin(x / 6.3 + (back ? 1.9 : 0.3)) * P.falten : 0);
          const t = 1 - Math.pow(1 - jj / ny, 1.25), y = hem + t * (top - hem);
          const zBody = tiefe * (1 + 0.03 * smooth(30, 0, y)) * superE(x / a, P.kasten);
          const d = Math.max(0, top - y), s = Math.min(1, d / 6.5), T = Math.sqrt(Math.max(0, 1 - (1 - s) * (1 - s)));
          let z = zt + (zBody - zt) * T;
          const w = smooth(a - 11, a, Math.abs(x));
          z = Math.sqrt(z * z + (zArm(y) * w) ** 2);
          // Falten nur dort, wo der Stoff "frei" ist (nicht an den Nähten)
          // (an der Seiten-/Ärmelnaht = 0, damit Rumpf und Ärmel lückenlos zusammenpassen)
          const free = clamp(z / 4, 0, 1) * smooth(0, 3, d) * smooth(a, a - 3.5, Math.abs(x));
          z += fold(x, y, back) * free;
          const k = (j * cols + i) * 3; pos[k] = x; pos[k + 1] = y; pos[k + 2] = zSign * z;
          // Schattierung (Umgebungsverdeckung): unter den Achseln, an der Seitennaht, am Saum
          let ao = 1;
          ao -= 0.16 * smooth(a - 9, a, Math.abs(x)) * smooth(yUL + 6, yUL - 6, y) * smooth(yUL - 30, yUL - 8, y);
          ao -= 0.05 * smooth(2.2, 0, y);
          ao -= 0.06 * smooth(1.5, 0, d) * (Math.abs(x) < rn ? 1.4 : 0.6);
          shade[j * cols + i] = ao;
        }
        // Saum: Stoffkante nach innen umgeschlagen (sichtbare Stoffdicke statt Papierkante)
        const e = R0 * cols + i, ex = pos[e * 3], ey = pos[e * 3 + 1], ez = pos[e * 3 + 2];
        let nx = -ex, nz = -ez; const nl = Math.hypot(nx, nz) || 1; nx /= nl; nz /= nl;
        ROLL.forEach(([inw, dy], r) => { const q = (R0 - 1 - r) * cols + i; pos[q * 3] = ex + nx * inw; pos[q * 3 + 1] = ey + dy; pos[q * 3 + 2] = ez + nz * inw; shade[q] = dy > 0.05 ? 0.72 : 0.9; });
      }
      // UV über Bogenlängen: u = waagrecht über den Stoff (x/z), v = senkrecht (y/z) vom Saum aus
      const uv = new Float32Array(cols * rows * 2), mid = X.indexOf(X.reduce((p, q) => Math.abs(q) < Math.abs(p) ? q : p));
      for (let j = 0; j < rows; j++) {
        const s = new Float32Array(cols);
        for (let i = mid + 1; i < cols; i++) { const p = (j * cols + i) * 3, q = (j * cols + i - 1) * 3; s[i] = s[i - 1] + Math.hypot(pos[p] - pos[q], pos[p + 2] - pos[q + 2]); }
        for (let i = mid - 1; i >= 0; i--) { const p = (j * cols + i) * 3, q = (j * cols + i + 1) * 3; s[i] = s[i + 1] - Math.hypot(pos[p] - pos[q], pos[p + 2] - pos[q + 2]); }
        for (let i = 0; i < cols; i++) uv[(j * cols + i) * 2] = (RW / 2 + (back ? -s[i] : s[i])) / RW;
      }
      for (let i = 0; i < cols; i++) {
        let s = 0; const v = new Float32Array(rows);
        for (let j = 0; j < rows; j++) {
          if (j) { const p = (j * cols + i) * 3, q = ((j - 1) * cols + i) * 3; s += Math.hypot(pos[p] - pos[q], pos[p + 1] - pos[q + 1], pos[p + 2] - pos[q + 2]); }
          v[j] = s;
        }
        for (let j = 0; j < rows; j++) uv[(j * cols + i) * 2 + 1] = (v[j] - v[R0]) / RH;   // v = 0 am Saum, 1 am Halsansatz (Bildoberkante)
      }
      const idx = [];
      for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) {
        const p = j * cols + i, q = p + 1, r = p + cols, s2 = r + 1;
        if (back) idx.push(p, r, q, q, r, s2); else idx.push(p, q, r, q, s2, r);
      }
      return {position: pos, uv, shade, index: idx};
    }

    // ---------------------------------------------------------------- Ärmel (Röhre vom Armloch zum Saum)
    const al = P.aermelWinkel * Math.PI / 180;
    function sleeve(side) {   // side = +1 (Betrachter rechts = linker Ärmel des Trägers), -1
      const nk = 2 * Math.round(56 * Q), nj = Math.round(56 * Q);   // nk gerade: Oberkante = Mitte des Druckteils
      const sgnZ = side > 0 ? -1 : 1;           // u wächst von aussen gesehen nach rechts (Motiv nie gespiegelt)
      const up = [side * Math.sin(al), Math.cos(al)], dir = [side * Math.cos(al), -Math.sin(al)];
      const C = [side * a + dir[0] * P.aermelLaenge, yc + dir[1] * P.aermelLaenge];
      const cols = nk + 1, R0 = ROLL.length, rows = nj + 1 + R0;
      const pos = new Float32Array(cols * rows * 3), shade = new Float32Array(cols * rows);
      for (let j = 0; j <= nj; j++) {
        const t = j / nj, e = t * t * (3 - 2 * t) * 0.35 + t * 0.65;
        for (let k = 0; k < cols; k++) {
          const psi = -Math.PI + 2 * Math.PI * k / nk, c = Math.cos(psi), sn = Math.sin(psi);
          // Ansatz: genau auf dem Armloch des Rumpfs (x = ±a)
          const r0 = [side * a, yc + rs * c, sgnZ * P.armTiefe * sn];
          // Saum: senkrecht zur Ärmelachse
          const r1 = [C[0] + up[0] * P.bundHoehe * c, C[1] + up[1] * P.bundHoehe * c, sgnZ * P.bundTiefe * sn];
          let x = r0[0] + (r1[0] - r0[0]) * e, y = r0[1] + (r1[1] - r0[1]) * e, z = r0[2] + (r1[2] - r0[2]) * e;
          // leichte Bauchung + Falten (Stauchung an der Unterseite nahe Achsel, weicher Fall)
          const bul = Math.sin(Math.PI * t) * (0.55 + 0.35 * Math.max(0, -c));
          let fo = 0;
          if (P.falten) {
            fo += 0.38 * Math.sin(t * 15 + psi * 1.3) * (1 - t) * Math.max(0, -c);
            fo += 0.22 * noise2(t * 5 + side * 3, psi * 1.6) + 0.18 * Math.sin(psi * 3 + t * 4 + side);
            fo *= P.falten * smooth(0, 0.12, t) * smooth(1, 0.9, t);
          }
          const nrx = up[0] * c, nry = up[1] * c, nrz = sgnZ * sn;     // grobe Normale am Ring
          const m = bul + fo;
          x += nrx * m; y += nry * m; z += nrz * m * 1.1;
          const q = (j * cols + k) * 3; pos[q] = x; pos[q + 1] = y; pos[q + 2] = z;
          let ao = 1 - 0.2 * Math.max(0, -c) * smooth(0.45, 0, t) - 0.05 * smooth(0.93, 1, t);
          shade[j * cols + k] = ao;
        }
      }
      // Ärmelsaum nach innen umgeschlagen
      for (let k = 0; k < cols; k++) {
        const e = (nj * cols + k) * 3, ex = pos[e], ey = pos[e + 1], ez = pos[e + 2];
        let nx = C[0] - ex, ny2 = C[1] - ey, nz = -ez; const nl = Math.hypot(nx, ny2, nz) || 1; nx /= nl; ny2 /= nl; nz /= nl;
        ROLL.forEach(([inw, along], r) => { const q = (nj + 1 + r) * cols + k; pos[q * 3] = ex + nx * inw - dir[0] * along; pos[q * 3 + 1] = ey + ny2 * inw - dir[1] * along; pos[q * 3 + 2] = ez + nz * inw; shade[q] = along > 0.05 ? 0.72 : 0.9; });
      }
      // UV: u = Bogenlänge um den Ärmel ab Oberkante (Mitte des Druckteils), v = Abstand vom Saum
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
        for (let j = 0; j < rows; j++) uv[(j * cols + k) * 2 + 1] = (v[j] - v[nj]) / AH;   // v = 0 am Saum (Bildunterkante), wächst Richtung Schulter
      }
      const idx = [];
      for (let j = 0; j < rows - 1; j++) for (let k = 0; k < nk; k++) {
        const p = j * cols + k, q = p + 1, r = p + cols, s2 = r + 1;
        if ((side > 0) === (sgnZ < 0)) idx.push(p, r, q, q, r, s2); else idx.push(p, q, r, q, s2, r);
      }
      return {position: pos, uv, shade, index: idx};
    }

    // ---------------------------------------------------------------- Kragen (Rippbündchen, umgelegt)
    function collar() {
      const nk = 2 * Math.round(80 * Q);
      // Profil quer zum Bündchen: [nach aussen, nach oben] in cm – aussen hoch, oben umgeschlagen, innen hinunter
      const H = P.kragenHoehe;
      const prof = [[0, 0], [-0.2, 0.4 * H], [-0.55, 0.75 * H], [-0.85, 0.94 * H], [-1.05, H], [-1.3, 0.97 * H], [-1.42, 0.8 * H], [-1.38, 0.45 * H], [-1.15, 0.05]];
      const pl = [0]; for (let i = 1; i < prof.length; i++) pl.push(pl[i - 1] + Math.hypot(prof[i][0] - prof[i - 1][0], prof[i][1] - prof[i - 1][1]));
      const PL = pl[pl.length - 1];
      const cols = nk + 1, rows = prof.length;
      const pos = new Float32Array(cols * rows * 3), uv = new Float32Array(cols * rows * 2), shade = new Float32Array(cols * rows);
      const ring = [];
      for (let k = 0; k <= nk; k++) {
        const th = 2 * Math.PI * k / nk, sx = Math.sin(th), cz = Math.cos(th), backSide = cz < 0;
        const x = rn * sx, rz = backSide ? P.halsTiefeH : P.halsTiefeV;
        const y = yTop(x, backSide), z = rz * cz;
        let nx = sx / rn, nz = cz / rz; const L = Math.hypot(nx, nz); nx /= L; nz /= L;
        ring.push({x, y, z, nx, nz, h: backSide ? 1.08 : 0.94});
      }
      // Bogenlänge um den Hals (Naht hinten Mitte = Bildrand)
      const arc = [0]; for (let k = 1; k <= nk; k++) arc.push(arc[k - 1] + Math.hypot(ring[k].x - ring[k - 1].x, ring[k].z - ring[k - 1].z));
      const total = arc[nk], half = arc[nk / 2 | 0];
      for (let k = 0; k <= nk; k++) {
        const r = ring[k];
        for (let i = 0; i < rows; i++) {
          const [o, h] = prof[i], q = (i * cols + k) * 3;
          pos[q] = r.x + r.nx * o; pos[q + 1] = r.y + h * r.h; pos[q + 2] = r.z + r.nz * o;
          let u = (arc[k] - half) / total; if (u < 0) u += 1;   // vorne Mitte = Bildmitte
          uv[(i * cols + k) * 2] = (KW * u) / KW;
          uv[(i * cols + k) * 2 + 1] = 1 - pl[i] / PL;
          shade[i * cols + k] = i === 0 ? 0.86 : i >= rows - 2 ? 0.8 : 1;
        }
      }
      const idx = [];
      for (let i = 0; i < rows - 1; i++) for (let k = 0; k < nk; k++) { const p = i * cols + k, q = p + 1, r = p + cols, s2 = r + 1; idx.push(p, q, r, q, s2, r); }
      return {position: pos, uv, shade, index: idx, doppelseitig: true};
    }

    const parts = {
      front: bodyPanel(false),
      back: bodyPanel(true),
      sleeveL: sleeve(1),
      sleeveR: sleeve(-1),
      bg: collar()
    };
    const sx = a + P.aermelLaenge * Math.cos(al) + P.bundHoehe * Math.sin(al);
    const box = {x: [-sx, sx], y: [0, yNS + P.kragenHoehe], z: [-tiefe - 1, tiefe + 1]};
    return {parts, masse: {...P, tiefe}, box, vorlaeufig: true};
  }

  const api = {build, DEFAULTS, version: 'r15'};
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.OversizeModell = api;
})(typeof window !== 'undefined' ? window : globalThis);
