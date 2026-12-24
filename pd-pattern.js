// Polo-Schnittmuster auf Basis der Original-Schnittteile des Herstellers
// (POLO.pdf, Grösse M, Schnittlinien inkl. Nahtzugabe, eingesetzte Ärmel).
//
// Grösse M wird 1:1 übernommen. Alle anderen Grössen werden aus M abgestuft,
// so dass die Unterschiede exakt der Grössentabelle entsprechen:
//   B (halbe Brust)  -> Breite Vorder-/Rückenteil ändert sich um ΔB
//   A (Länge)        -> Länge Vorder-/Rückenteil ändert sich um ΔA
//   C (Ärmellänge ab Halsnaht über die Schulter) -> Schulter + Ärmelmitte ändern sich um ΔC
//   D (Ärmelöffnung) -> Saumweite Ärmel ändert sich um 2 × ΔD
// Nahtzugaben bleiben unverändert. Der Ärmel wird so abgestuft, dass das
// Verhältnis Armkugel / Armloch (Mehrweite) wie beim Original bleibt, und der
// Kragen so, dass er genau so viel länger wird wie der Halsausschnitt.

import { BASE as POLO_BASE, BASE_SIZE } from './pd-base-m.js?v=37';
import { BASE as TSHIRT_BASE } from './pd-base-tshirt-m.js?v=37';
import { MODEL_ID } from './pd-model.js?v=37';
import { ALL_SIZES } from './pd-sizes.js?v=37';
import { bbox, offsetPolygon } from './pd-geometry.js?v=37';

export const BLEED = 5; // Druck-Überstand über die Schnittlinie hinaus (mm)
export const SEAM = 10; // Nahtzugabe im Herstellerschnitt (mm)
// Zip-Shirt: Stehkragen aussen + innen, je 60 mm hoch inkl. 10 mm Naht oben und unten (40 mm sichtbar).
// Länge = Halsnaht des Polokragens (POLO.pdf) → passt genau an den Halsausschnitt; vorne offen für den Reissverschluss.
export const STAND_HEIGHT = 60;
export const ZIP_LENGTH = 140; // Reissverschluss im Vorderteil ab Halsnaht (mm), dazu durch den Stehkragen

export const GRADING = {
  armholeDepthShare: 0.22, // Armlochtiefe ändert sich um 0.22 × ΔB
  capHeightShare: 0.5, // Armkugelhöhe ändert sich um 0.5 × Änderung Armlochtiefe
};

const M = ALL_SIZES[BASE_SIZE];

function interp(v, table) {
  if (v <= table[0][0]) return table[0][1];
  for (let i = 1; i < table.length; i++) {
    const [x1, y1] = table[i];
    if (v <= x1) {
      const [x0, y0] = table[i - 1];
      return y0 + ((v - x0) / (x1 - x0)) * (y1 - y0);
    }
  }
  return table[table.length - 1][1];
}

const segLen = (pts, from, to) => {
  // Länge entlang des Umrisses von Index from bis to (vorwärts, mit Umlauf)
  let l = 0;
  const n = pts.length;
  for (let i = from; i !== to; i = (i + 1) % n) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    l += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  return l;
};
const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);

// ---------- Körper ----------
// Anteil der Breitenänderung (pro Hälfte, bezogen auf ΔB) an Halspunkt und Schulterpunkt.
// Bei starkem Verkleinern (Kindergrössen) geht die Abstufung in proportionales Verkleinern über,
// damit die Schultern nicht breiter als die Brust werden.
function shares(dB) {
  const t = Math.max(0, Math.min(1, (-dB - 100) / 150));
  return { neck: 0.04 + 0.12 * t, shoulder: 0.2 + 0.25 * t };
}

const inRange = (i, from, to, n) => (from <= to ? i >= from && i <= to : i >= from || i <= to);

function gradeBody(base, dB, dA) {
  const { pts, lm } = base;
  const n = pts.length;
  const dSide = Math.abs(pts[lm.underR][0]);
  const dNeck = Math.abs(pts[lm.hpsR][0]);
  const dSh = Math.abs(pts[lm.shoulderR][0]);
  const ySh = pts[lm.shoulderR][1];
  const yU = pts[lm.underR][1];
  const yH = pts[lm.hemR][1];
  const dAd = GRADING.armholeDepthShare * dB;
  const k = shares(dB);
  // Hals & Schulter: Halspunkt und Schulterpunkt wandern wenig
  const neckTable = [[0, 0], [dNeck, k.neck * dB], [dSh, k.shoulder * dB]];
  // Seitennaht & Saum: proportional bis zur Seitennaht, Nahtzugabe bleibt konstant
  const bodyTable = [[0, 0], [dSide - SEAM, dB / 2], [dSide + 1, dB / 2]];
  // Länge: bis Armloch-Unterkante ΔAd, bis Saum ΔA, Saumzugabe bleibt konstant
  const yTable = [[0, 0], [yU, dAd], [yH - 45, dA], [yH + 1, dA]];
  const out = pts.map(([x, y], i) => {
    const d = Math.abs(x);
    let sx;
    if (inRange(i, lm.shoulderL, lm.shoulderR, n)) sx = interp(d, neckTable);
    else if (inRange(i, lm.underL, lm.shoulderL, n) || inRange(i, lm.shoulderR, lm.underR, n)) {
      // Armloch: von Schulterpunkt bis Achsel gleitend
      const t = Math.max(0, Math.min(1, (y - ySh) / (yU - ySh)));
      sx = k.shoulder * dB + (dB / 2 - k.shoulder * dB) * t;
    } else sx = interp(d, bodyTable);
    return [Math.sign(x) * (d + sx), y + interp(y, yTable)];
  });
  return { pts: out, lm, dAd };
}

function bodyMeasures(pts, lm) {
  return {
    width: Math.abs(pts[lm.underR][0] - pts[lm.underL][0]),
    length: pts[lm.hemR][1] - Math.min(pts[lm.hpsL][1], pts[lm.hpsR][1]),
    neck: segLen(pts, lm.hpsL, lm.hpsR),
    armhole: segLen(pts, lm.shoulderR, lm.underR) + segLen(pts, lm.underL, lm.shoulderL),
    shoulder: dist(pts[lm.hpsR], pts[lm.shoulderR]),
    side: pts[lm.hemR][1] - pts[lm.underR][1],
    hps: [pts[lm.hpsL], pts[lm.hpsR]],
    shoulderPts: [pts[lm.shoulderL], pts[lm.shoulderR]],
    under: [pts[lm.underL], pts[lm.underR]],
  };
}

// ---------- Ärmel ----------
function gradeSleeve(base, db, dCap, dCenter, dD) {
  const { pts, lm } = base;
  const yCap = pts[lm.underR][1];
  const yFold = pts[lm.foldR][1];
  const yHem = pts[lm.hemR][1];
  const wTable = [[0, 0], [yCap, db], [yFold, dD], [yHem + 1, dD]];
  const yTop = pts[lm.top][1];
  const yTable = [[yTop, 0], [yCap, dCap], [yFold, dCenter], [yHem + 1, dCenter]];
  return pts.map(([x, y]) => {
    const d = Math.abs(x);
    const w = interp(y, wTable) * Math.min(1, d / 10);
    return [Math.sign(x) * (d + w), y + interp(y, yTable)];
  });
}

const capLength = (pts, lm) => segLen(pts, lm.underL, lm.underR);

// ---------- Kragen ----------
const collarNeckEdge = (pts, lm) => segLen(pts, lm.botR, lm.botL);

function gradeCollar(base, s) {
  const { pts, lm } = base;
  const dEnd = Math.abs(pts[lm.botR][0]) - SEAM;
  return pts.map(([x, y]) => {
    const d = Math.abs(x);
    return [Math.sign(x) * (d + s * Math.min(1, d / dEnd)), y];
  });
}

function solve(f, target, lo, hi) {
  // f monoton steigend
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (f(mid) < target) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

function piece(id, name, zone, pts, extra = {}) {
  const b = bbox(pts);
  return {
    id,
    name,
    zone,
    cut: pts,
    bleed: offsetPolygon(pts, BLEED),
    bounds: { minX: b.minX - BLEED, minY: b.minY - BLEED, maxX: b.maxX + BLEED, maxY: b.maxY + BLEED, w: b.w + 2 * BLEED, h: b.h + 2 * BLEED },
    ...extra,
  };
}

const cache = new Map();

// Halsbündchen (T-Shirt): Rechteck, wird um so viel länger wie der Halsausschnitt (vorne + hinten)
function gradeBand(base, dLen) {
  const s = (base.width + dLen) / base.width;
  return base.pts.map(([x, y]) => [x * s, y]);
}

export function buildPattern(sizeKey, model = MODEL_ID) {
  const key = `${model}:${sizeKey}`;
  if (cache.has(key)) return cache.get(key);
  const BASE = model === 'tshirt' ? TSHIRT_BASE : POLO_BASE;
  const s = ALL_SIZES[sizeKey];
  if (!s) throw new Error(`Unbekannte Grösse: ${sizeKey}`);
  const dB = (s.B - M.B) * 10;
  const dA = (s.A - M.A) * 10;
  const dC = (s.C - M.C) * 10;
  const dD = (s.D - M.D) * 10;

  const front = gradeBody(BASE.front, dB, dA);
  const back = gradeBody(BASE.back, dB, dA);
  const fm = bodyMeasures(front.pts, BASE.front.lm);
  const bm = bodyMeasures(back.pts, BASE.back.lm);
  const fm0 = bodyMeasures(BASE.front.pts, BASE.front.lm);
  const bm0 = bodyMeasures(BASE.back.pts, BASE.back.lm);

  // Ärmel: Mehrweite wie Original, Länge gemäss C, Saum gemäss D
  const sl = BASE.sleeveA;
  const ease = capLength(sl.pts, sl.lm) / (fm0.armhole + bm0.armhole);
  const capTarget = ease * (fm.armhole + bm.armhole);
  const dShoulder = bm.shoulder - bm0.shoulder;
  const dCap = GRADING.capHeightShare * front.dAd;
  const dCenter = dC - dShoulder;
  const db = solve((v) => capLength(gradeSleeve(sl, v, dCap, dCenter, dD), sl.lm), capTarget, -400, 400);
  const sleeveA = gradeSleeve(BASE.sleeveA, db, dCap, dCenter, dD);
  const sleeveB = gradeSleeve(BASE.sleeveB, db, dCap, dCenter, dD);

  const sleeveMeasures = (pts, lm) => ({
    center: pts[lm.foldR][1] - pts[lm.top][1],
    centerCut: pts[lm.hemR][1] - Math.min(...pts.map((p) => p[1])),
    hemWidth: Math.abs(pts[lm.foldR][0] - pts[lm.foldL][0]),
    bicep: Math.abs(pts[lm.underR][0] - pts[lm.underL][0]),
    capHeight: pts[lm.underR][1] - pts[lm.top][1],
    cap: capLength(pts, lm),
    under: [pts[lm.underL], pts[lm.underR]],
  });
  const bodyPieces = [
    piece('front', 'Vorderteil', 'front', front.pts, { lm: BASE.front.lm, measures: fm, labelAt: [0, front.pts[BASE.front.lm.hemR][1] - 12] }),
    piece('back', 'Rückenteil', 'back', back.pts, { lm: BASE.back.lm, measures: bm, labelAt: [0, back.pts[BASE.back.lm.hemR][1] - 12] }),
    piece('sleeve_l', 'Ärmel links', 'sleeve', sleeveA, { lm: sl.lm, measures: sleeveMeasures(sleeveA, sl.lm), labelAt: [0, sleeveA[sl.lm.hemR][1] - 8] }),
    piece('sleeve_r', 'Ärmel rechts', 'sleeve', sleeveB, { lm: BASE.sleeveB.lm, mirrored: true, measures: sleeveMeasures(sleeveB, BASE.sleeveB.lm), labelAt: [0, sleeveB[BASE.sleeveB.lm.hemR][1] - 8] }),
  ];
  const params = {
    frontNeckDepth: Math.max(...front.pts.filter((p) => Math.abs(p[0]) < 1 && p[1] < fm.under[1][1]).map((p) => p[1])),
    ease,
  };

  if (model === 'tshirt') {
    const dNeck = fm.neck - fm0.neck + (bm.neck - bm0.neck);
    const band = gradeBand(BASE.band, dNeck);
    const result = {
      model,
      size: sizeKey,
      table: s,
      base: BASE_SIZE,
      deltas: { dB, dA, dC, dD, dShoulder, dCap, db, band: dNeck },
      params,
      pieces: [...bodyPieces, piece('band', 'Halsbündchen', 'collar', band, { lm: BASE.band.lm, measures: { neckEdge: Math.abs(band[0][0] - band[1][0]) }, labelAt: [0, 6] })],
    };
    cache.set(key, result);
    return result;
  }

  // Kragen: wird um so viel länger wie der Halsausschnitt (vorne + hinten)
  const cA = BASE.collarA;
  const neckTarget = collarNeckEdge(cA.pts, cA.lm) + (fm.neck - fm0.neck) + (bm.neck - bm0.neck);
  const cs = solve((v) => collarNeckEdge(gradeCollar(cA, v), cA.lm), neckTarget, -300, 300);
  const collarA = gradeCollar(BASE.collarA, cs);
  const collarB = gradeCollar(BASE.collarB, cs);

  const pieces = [
    ...bodyPieces,
    piece('collar_out', 'Kragen aussen', 'collar', collarA, { lm: cA.lm, measures: { neckEdge: collarNeckEdge(collarA, cA.lm) }, labelAt: [0, 6] }),
    piece('collar_in', 'Kragen innen', 'collar', collarB, { lm: BASE.collarB.lm, measures: { neckEdge: collarNeckEdge(collarB, BASE.collarB.lm) }, labelAt: [0, 6] }),
  ];

  if (model === 'zip') {
    // Stehkragen statt Polokragen: Rechteck, so lang wie die Halsnaht des (abgestuften) Polokragens
    const w = collarNeckEdge(collarA, cA.lm) / 2;
    const h = STAND_HEIGHT;
    const stand = [[w, h], [-w, h], [-w, 0], [w, 0]];
    const lm = { botR: 0, botL: 1, topL: 2, topR: 3 };
    const zipPieces = [
      ...bodyPieces,
      piece('stand_out', 'Stehkragen aussen', 'collar', stand, { lm, measures: { neckEdge: 2 * w, height: h }, labelAt: [0, 6] }),
      piece('stand_in', 'Stehkragen innen', 'collar', stand.map(([x, y]) => [x, y]), { lm, measures: { neckEdge: 2 * w, height: h }, labelAt: [0, 6] }),
    ];
    const result = {
      model,
      size: sizeKey,
      table: s,
      base: BASE_SIZE,
      deltas: { dB, dA, dC, dD, dShoulder, dCap, db, collar: cs },
      params: { ...params, zipLength: ZIP_LENGTH },
      pieces: zipPieces,
    };
    cache.set(key, result);
    return result;
  }

  const result = {
    model,
    size: sizeKey,
    table: s,
    base: BASE_SIZE,
    deltas: { dB, dA, dC, dD, dShoulder, dCap, db, collar: cs },
    params,
    pieces,
  };
  cache.set(key, result);
  return result;
}
