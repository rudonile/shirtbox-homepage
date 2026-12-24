// Virtuelles Nähen: Die echten Schnittteile werden vernetzt, an den Nähten
// zusammengezogen und fallen über eine unsichtbare Puppe
// (Position-Based-Dynamics). Danach wird der Kragen an den Halsausschnitt
// genäht, umgelegt und fällt auf die Schultern. Ohne three.js – läuft im
// Browser und in Node.
//
// Koordinaten: mm, Y nach oben (Saum Rückenteil ≈ 0), Z nach vorne, X = links des Trägers.

import Delaunator from 'delaunator';
import { pointInPolygon } from './pd-geometry.js?v=39';

const SPACING = 16; // Netzabstand Rumpf/Ärmel in mm
const COLLAR_SPACING = 8; // feiner beim Kragen (Umbruch)
export const SIM_STEPS = 340;
const COLLAR_START = 190; // ab diesem Schritt wird der Kragen angenäht

// ---------- Kanten der Teile (über die Eckpunkte des Herstellerschnitts) ----------
function bodyEdges(lm) {
  return [
    ['hem', lm.hemR, lm.hemL],
    ['sideL', lm.hemL, lm.underL],
    ['armholeL', lm.underL, lm.shoulderL],
    ['shoulderL', lm.shoulderL, lm.hpsL],
    ['neck', lm.hpsL, lm.hpsR],
    ['shoulderR', lm.hpsR, lm.shoulderR],
    ['armholeR', lm.shoulderR, lm.underR],
    ['sideR', lm.underR, lm.hemR],
  ];
}
function sleeveEdges(lm) {
  return [
    ['underL', lm.hemL, lm.underL],
    ['capL', lm.underL, lm.top],
    ['capR', lm.top, lm.underR],
    ['underR', lm.underR, lm.hemR],
    ['hem', lm.hemR, lm.hemL],
  ];
}
function collarEdges(lm) {
  return [
    ['neck', lm.botR, lm.botL],
    ['endL', lm.botL, lm.topL],
    ['outer', lm.topL, lm.topR],
    ['endR', lm.topR, lm.botR],
  ];
}

// [Teil, Kante, umdrehen] – beide Seiten in gleicher Laufrichtung
const SEAMS = [
  [['front', 'sideL', true], ['back', 'sideR', false]],
  [['front', 'sideR', false], ['back', 'sideL', true]],
  [['front', 'shoulderL', true], ['back', 'shoulderR', false]],
  [['front', 'shoulderR', false], ['back', 'shoulderL', true]],
  // rechter Arm (Träger) = Ärmel rechts
  [['front', 'armholeL', false], ['sleeve_r', 'capL', false]],
  [['back', 'armholeR', false], ['sleeve_r', 'capR', false]],
  [['sleeve_r', 'underL', true], ['sleeve_r', 'underR', false]],
  // linker Arm = Ärmel links
  [['front', 'armholeR', true], ['sleeve_l', 'capL', false]],
  [['back', 'armholeL', true], ['sleeve_l', 'capR', false]],
  [['sleeve_l', 'underL', true], ['sleeve_l', 'underR', false]],
];

function outlineRange(pts, from, to) {
  const out = [];
  for (let i = from; ; i = (i + 1) % pts.length) {
    out.push(pts[i]);
    if (i === to) break;
  }
  return out;
}
function resample(poly, n) {
  const cum = [0];
  for (let i = 1; i < poly.length; i++) cum.push(cum[i - 1] + Math.hypot(poly[i][0] - poly[i - 1][0], poly[i][1] - poly[i - 1][1]));
  const L = cum[cum.length - 1];
  const out = [];
  let j = 1;
  for (let k = 0; k <= n; k++) {
    const t = (k / n) * L;
    while (j < cum.length - 1 && cum[j] < t) j++;
    const s = cum[j] === cum[j - 1] ? 0 : (t - cum[j - 1]) / (cum[j] - cum[j - 1]);
    out.push([poly[j - 1][0] + s * (poly[j][0] - poly[j - 1][0]), poly[j - 1][1] + s * (poly[j][1] - poly[j - 1][1])]);
  }
  return { pts: out, length: L };
}
const plen = (poly) => resample(poly, 1).length;

// ---------- Netz eines Teils ----------
function meshPiece(piece, edgeDefs, counts, spacing) {
  const boundary = [];
  const edgeIdx = {};
  for (const [name, from, to] of edgeDefs) {
    const poly = outlineRange(piece.cut, from, to);
    const n = counts[name] || Math.max(1, Math.ceil(plen(poly) / spacing));
    const { pts } = resample(poly, n);
    edgeIdx[name] = [];
    for (let k = 0; k < pts.length; k++) {
      if (k === pts.length - 1) edgeIdx[name].push(null); // = Startpunkt der nächsten Kante
      else {
        edgeIdx[name].push(boundary.length);
        boundary.push(pts[k]);
      }
    }
  }
  const names = edgeDefs.map((e) => e[0]);
  names.forEach((nm, i) => {
    const next = names[(i + 1) % names.length];
    edgeIdx[nm][edgeIdx[nm].length - 1] = edgeIdx[next][0];
  });
  const b = piece.bounds;
  const pts2 = boundary.slice();
  const hexH = spacing * 0.866;
  for (let y = b.minY, row = 0; y <= b.maxY; y += hexH, row++) {
    for (let x = b.minX + (row % 2) * spacing * 0.5; x <= b.maxX; x += spacing) {
      if (!pointInPolygon([x, y], piece.cut)) continue;
      let ok = true;
      for (const q of boundary) {
        if ((q[0] - x) ** 2 + (q[1] - y) ** 2 < (spacing * 0.6) ** 2) {
          ok = false;
          break;
        }
      }
      if (ok) pts2.push([x, y]);
    }
  }
  const d = Delaunator.from(pts2);
  const tris = [];
  for (let i = 0; i < d.triangles.length; i += 3) {
    const [a, c, e] = [d.triangles[i], d.triangles[i + 1], d.triangles[i + 2]];
    const cx = (pts2[a][0] + pts2[c][0] + pts2[e][0]) / 3;
    const cy = (pts2[a][1] + pts2[c][1] + pts2[e][1]) / 3;
    if (pointInPolygon([cx, cy], piece.cut)) tris.push(a, c, e);
  }
  return { uv2d: pts2, tris, edgeIdx, boundaryCount: boundary.length };
}

// ---------- Puppe (unsichtbar, "Ghost-Mannequin") ----------
export function mannequin(pattern) {
  const get = (id) => pattern.pieces.find((p) => p.id === id);
  const back = get('back');
  const sl = get('sleeve_l');
  const p = back.cut;
  const lm = back.lm;
  const yHem = p[lm.hemR][1];
  const H_hps = yHem - p[lm.hpsR][1];
  const H_sp = yHem - p[lm.shoulderR][1];
  const H_u = yHem - p[lm.underR][1];
  const spx = Math.abs(p[lm.shoulderR][0]) - 4; // breite Schultern
  const Wf = back.measures.width - 20; // fertige halbe Brust
  const chest = 2 * Wf - 35; // Puppe füllt das Shirt gut aus → kaum Stoffüberschuss
  const k = 0.72;
  const rx = chest / (Math.PI * (3 * (1 + k) - Math.sqrt((3 + k) * (1 + 3 * k))));
  const rz = k * rx;
  const hemW = sl.measures.hemWidth - 20;
  const armR = Math.max(30, (hemW - 12) / (2 * Math.PI)); // Arm füllt den Ärmel → kein Bauschen
  const neckR = Math.max(35, Math.abs(p[lm.hpsR][0]) - 22);
  const alpha = (50 * Math.PI) / 180; // Arme abgespreizt wie auf einem Produktfoto
  return { yHem, H_hps, H_sp, H_u, spx, rx, rz, armR, neckR, alpha };
}

function collide(P, i, m, margin = 0) {
  let x = P[i];
  let y = P[i + 1];
  let z = P[i + 2];
  const ax = Math.abs(x);
  const yTop =
    margin +
    (ax <= m.neckR ? m.H_hps : ax <= m.spx ? m.H_hps - ((ax - m.neckR) / (m.spx - m.neckR)) * (m.H_hps - m.H_sp) : m.H_sp - ((ax - m.spx) ** 2) / 40);
  const t = Math.max(0, Math.min(1, (y - m.H_u) / (m.H_sp - m.H_u)));
  const rz = m.rz * (1 - 0.3 * t * t) + margin;
  const rx = m.rx * (1 - 0.02 * t) + margin;
  const e = Math.sqrt((x / rx) ** 2 + (z / rz) ** 2);
  if (y < yTop && e < 1) {
    const depthH = (1 - e) * Math.min(rx, rz);
    const depthV = yTop - y;
    if (depthV < depthH && depthV < 40) y = yTop + 0.5;
    else {
      const s = 1 / Math.max(e, 1e-3);
      x *= s;
      z *= s;
    }
  }
  if (y > m.H_sp && y < m.H_hps + 120) {
    const r = Math.hypot(x, z * 1.1);
    const nr = m.neckR + margin;
    if (r < nr) {
      const s = nr / Math.max(r, 1e-3);
      x *= s;
      z *= s;
    }
  }
  for (const side of [1, -1]) {
    const jx = side * (m.spx - 45);
    const jy = m.H_sp - 50;
    const dx = side * Math.sin(m.alpha);
    const dy = -Math.cos(m.alpha);
    let tt = (x - jx) * dx + (y - jy) * dy;
    tt = Math.max(0, Math.min(480, tt));
    const cx = jx + dx * tt;
    const cy = jy + dy * tt;
    const r = m.armR + 14 * (1 - tt / 480) + margin;
    const ddx = x - cx;
    const ddy = y - cy;
    const dd = Math.hypot(ddx, ddy, z);
    if (dd < r) {
      const s = r / Math.max(dd, 1e-3);
      x = cx + ddx * s;
      y = cy + ddy * s;
      z *= s;
    }
  }
  P[i] = x;
  P[i + 1] = y;
  P[i + 2] = z;
}

// Sichtbarer Teil eines Schnittteils: Saumzugaben sind beim fertigen Shirt nach innen
// umgeschlagen und werden für die 3D-Form weggelassen (Textur bleibt das Originalteil).
function visiblePiece(pc) {
  if (pc.zone === 'sleeve') {
    const lm = pc.lm;
    const vis = outlineRange(pc.cut, lm.foldL, lm.foldR);
    const o = lm.foldL;
    return { ...pc, cut: vis, lm: { hemL: 0, underL: lm.underL - o, top: lm.top - o, underR: lm.underR - o, hemR: lm.foldR - o } };
  }
  if (pc.id === 'band') {
    // Halsbündchen (T-Shirt): doppelt gelegt – sichtbar ist die äussere Hälfte, Bruchkante oben
    const [w, h] = [Math.abs(pc.cut[0][0]), pc.cut[0][1]];
    return { ...pc, cut: [[w, h], [-w, h], [-w, h / 2], [w, h / 2]] };
  }
  if (pc.id === 'stand_out') {
    // Stehkragen (Zip-Shirt): oben 10 mm Naht zum Innenteil – sichtbar ist der Rest bis zur Halsnaht
    const [w, h] = [Math.abs(pc.cut[0][0]), pc.cut[0][1]];
    return { ...pc, cut: [[w, h], [-w, h], [-w, 10], [w, 10]] };
  }
  if (pc.zone === 'front' || pc.zone === 'back') {
    const yCut = pc.cut[pc.lm.hemR][1] - 30;
    return { ...pc, cut: pc.cut.map(([x, y]) => [x, Math.min(y, yCut)]) };
  }
  return pc;
}

// Kragenform: Abstand von der Halsnaht (im Schnitt, mm) -> [Höhe, nach aussen]
// Steg ca. 30 mm hoch, Umbruch, Fall legt sich über Steg und Naht.
// Aussenkante ist im Schnitt nur ~46 mm länger als die Halsnaht → der Fall
// liegt eng an (≈ 8–12 mm ausserhalb), sonst würde der Stoff gestaucht.
const COLLAR_PROFILE = [
  [0, 0, 0],
  [10, 8, 0.5],
  [34, 30, 2],
  [40, 33, 6],
  [46, 31, 10],
  [62, 16, 11],
  [84, -6, 12],
  [100, -18, 12],
];
// Halsbündchen: steht vom Ausschnitt leicht nach innen geneigt hoch (ca. 26 mm sichtbar)
const BAND_PROFILE = [
  [0, 0, 0],
  [8, 7, -1.5],
  [28, 25, -5],
];
// Stehkragen (Zip-Shirt): steht gerade hoch, oben leicht an den Hals geneigt (ca. 40 mm sichtbar)
// Nur Ansicht: unten 1 cm Naht nach innen, darüber steht der Kragen leicht zum Hals geneigt (eng anliegend).
const STAND_PROFILE = [
  [0, 0, 0],
  [10, 3, -1],
  [30, 19, -4.5],
  [50, 33, -10],
];
function profile(d, P = COLLAR_PROFILE) {
  if (d <= P[0][0]) return [P[0][1], P[0][2]];
  for (let i = 1; i < P.length; i++) {
    if (d <= P[i][0]) {
      const t = (d - P[i - 1][0]) / (P[i][0] - P[i - 1][0]);
      return [P[i - 1][1] + t * (P[i][1] - P[i - 1][1]), P[i - 1][2] + t * (P[i][2] - P[i - 1][2])];
    }
  }
  return [P[P.length - 1][1], P[P.length - 1][2]];
}

// ---------- Aufbau ----------
export function buildGarment(pattern) {
  const vis = new Map(pattern.pieces.map((p) => [p.id, visiblePiece(p)]));
  const get = (id) => vis.get(id);
  const bodyIds = ['front', 'back', 'sleeve_l', 'sleeve_r'];
  const collarId = vis.has('band') ? 'band' : vis.has('stand_out') ? 'stand_out' : 'collar_out';
  const ids = [...bodyIds, collarId];
  const defs = {
    front: bodyEdges(get('front').lm),
    back: bodyEdges(get('back').lm),
    sleeve_l: sleeveEdges(get('sleeve_l').lm),
    sleeve_r: sleeveEdges(get('sleeve_r').lm),
    [collarId]: collarEdges(get(collarId).lm),
  };
  const counts = Object.fromEntries(ids.map((id) => [id, {}]));
  const edgeLen = (id, name) => {
    const [, from, to] = defs[id].find((e) => e[0] === name);
    return plen(outlineRange(get(id).cut, from, to));
  };
  for (const [[pa, ea], [pb, eb]] of SEAMS) {
    const n = Math.max(2, Math.ceil(Math.max(edgeLen(pa, ea), edgeLen(pb, eb)) / SPACING));
    counts[pa][ea] = n;
    counts[pb][eb] = n;
  }
  // Halsausschnitt fein und mit gerader Anzahl (Punkt genau in der vorderen Mitte)
  const nF = 2 * Math.ceil(edgeLen('front', 'neck') / 16);
  const nB = collarId === 'band' ? 2 * Math.ceil(edgeLen('back', 'neck') / 16) : Math.ceil(edgeLen('back', 'neck') / 8);
  counts.front.neck = nF;
  counts.back.neck = nB;
  const loopCount = nF / 2 + 1 + (nB + 1) + (nF / 2 + 1);
  counts[collarId].neck = loopCount - 1;

  const meshes = {};
  let offset = 0;
  for (const id of ids) {
    meshes[id] = meshPiece(get(id), defs[id], counts[id], id === collarId ? COLLAR_SPACING : SPACING);
    meshes[id].offset = offset;
    meshes[id].piece = get(id);
    offset += meshes[id].uv2d.length;
  }
  const N = offset;
  const P = new Float32Array(N * 3);
  const m = mannequin(pattern);
  const collarOffset = meshes[collarId].offset;

  // Startlage: Vorder-/Rückenteil auf weiter Ellipse, Ärmel als Röhre um den Arm
  const W = get('back').measures.width;
  const yHemF = get('front').cut[get('front').lm.hemR][1];
  const place = (id, fn) => {
    const ms = meshes[id];
    ms.uv2d.forEach(([u, v], k) => {
      const [x, y, z] = fn(u, v);
      const i = (ms.offset + k) * 3;
      P[i] = x;
      P[i + 1] = y;
      P[i + 2] = z;
    });
  };
  const R0x = m.rx + 45;
  const R0z = m.rz + 45;
  place('front', (u, v) => {
    const th = (u / (W / 2)) * (Math.PI / 2) * 0.98;
    return [R0x * Math.sin(th), yHemF - v + 15, R0z * Math.cos(th)];
  });
  place('back', (u, v) => {
    const th = (u / (W / 2)) * (Math.PI / 2) * 0.98;
    return [-R0x * Math.sin(th), m.yHem - v + 15, -R0z * Math.cos(th)];
  });
  for (const [id, side] of [['sleeve_l', 1], ['sleeve_r', -1]]) {
    const pc = get(id);
    const top = pc.cut[pc.lm.top];
    const hw = (v) => {
      let best = 5;
      const pts = pc.cut;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const b2 = pts[(i + 1) % pts.length];
        if ((a[1] - v) * (b2[1] - v) <= 0 && a[1] !== b2[1]) {
          const x = a[0] + ((v - a[1]) / (b2[1] - a[1])) * (b2[0] - a[0]);
          best = Math.max(best, Math.abs(x));
        }
      }
      return best;
    };
    const frontSign = pc.mirrored ? 1 : -1;
    const dx = side * Math.sin(m.alpha);
    const dy = -Math.cos(m.alpha);
    const jx = side * (m.spx + 10);
    const jy = m.H_sp + 25;
    place(id, (u, v) => {
      const t = v - top[1];
      const h = hw(v);
      const r = Math.max(h / Math.PI, 12) + 20;
      const ph = Math.max(-1, Math.min(1, (u * frontSign) / h)) * Math.PI;
      const ux = -dy * side;
      const uy = dx * side;
      return [jx + dx * t + r * Math.cos(ph) * ux, jy + dy * t + r * Math.cos(ph) * uy, r * Math.sin(ph)];
    });
  }

  // Bedingungen: [i, j, Ruhelänge, Steifigkeit, Kragen?]
  const cons = [];
  const bendCollar = []; // Index in cons: Ruhelänge wird beim Annähen aus der 3D-Form gesetzt
  for (const id of ids) {
    const ms = meshes[id];
    const isCollar = id === collarId;
    const seen = new Map();
    const T = ms.tris;
    const add = (a, b, opp) => {
      const key = a < b ? `${a}_${b}` : `${b}_${a}`;
      const prev = seen.get(key);
      if (prev === undefined) {
        seen.set(key, opp);
        const pa = ms.uv2d[a];
        const pb = ms.uv2d[b];
        cons.push([ms.offset + a, ms.offset + b, Math.hypot(pa[0] - pb[0], pa[1] - pb[1]), 1, isCollar]);
      } else {
        const pa = ms.uv2d[prev];
        const pb = ms.uv2d[opp];
        if (isCollar) bendCollar.push(cons.length);
        cons.push([ms.offset + prev, ms.offset + opp, Math.hypot(pa[0] - pb[0], pa[1] - pb[1]), isCollar ? 1 : 0.12, isCollar]);
      }
    };
    for (let t = 0; t < T.length; t += 3) {
      add(T[t], T[t + 1], T[t + 2]);
      add(T[t + 1], T[t + 2], T[t]);
      add(T[t + 2], T[t], T[t + 1]);
    }
  }
  const seams = [];
  for (const [[pa, ea, ra], [pb, eb, rb]] of SEAMS) {
    const A = meshes[pa].edgeIdx[ea].map((k) => meshes[pa].offset + k);
    const B = meshes[pb].edgeIdx[eb].map((k) => meshes[pb].offset + k);
    if (ra) A.reverse();
    if (rb) B.reverse();
    for (let k = 0; k < A.length; k++) seams.push([A[k], B[k]]);
  }
  // Halsausschnitt als Schlaufe ab vorderer Mitte: vorne -> Schulter -> hinten -> Schulter -> vorne
  const fN = meshes.front.edgeIdx.neck.map((k) => meshes.front.offset + k);
  const bN = meshes.back.edgeIdx.neck.map((k) => meshes.back.offset + k);
  const mid = nF / 2;
  let loop = [...fN.slice(mid), ...bN, ...fN.slice(0, mid + 1)];
  if (collarId === 'band') {
    // Bündchen: Naht hinten in der Mitte statt vorne
    const ring = loop.slice(0, -1);
    const r = ring.indexOf(bN[nB / 2]);
    loop = [...ring.slice(r), ...ring.slice(0, r), ring[r]];
  }
  const cN = meshes[collarId].edgeIdx.neck.map((k) => meshes[collarId].offset + k);
  const collarSeams = cN.map((c, k) => [c, loop[k]]);

  return { meshes, P, N, cons, seams, collarSeams, bendCollar, loop, collarOffset, m, ids, collarId };
}

// Kragen an die aktuelle Halslinie legen (Steg + Umbruch + Fall)
function placeCollar(g) {
  const { P, loop, meshes } = g;
  const ms = meshes[g.collarId];
  const isBand = g.collarId === 'band';
  const isStand = g.collarId === 'stand_out';
  const neck2d = ms.edgeIdx.neck.map((k) => ms.uv2d[k]);
  let cx = 0;
  let cz = 0;
  for (const k of loop) {
    cx += P[k * 3];
    cz += P[k * 3 + 2];
  }
  cx /= loop.length;
  cz /= loop.length;
  // Stehkragen: Oberkante folgt dem Halsausschnitt geglättet (vorne etwas tiefer, wie ein echter
  // Stehkragen), springt aber nicht in den tiefen Polo-Ausschnitt – sonst staucht sich der Stoff vorne.
  let standTopY = null;
  let standW = 0;
  let standSide = 1;
  if (isStand) {
    standW = Math.max(...ms.uv2d.map(([u]) => Math.abs(u)));
    // Welche Seite des Kragens (u > 0) liegt links/rechts? Aus dem ersten Punkt der Halsnaht.
    const j0 = ms.edgeIdx.neck[0];
    standSide = Math.sign(ms.uv2d[j0][0]) * Math.sign(P[loop[1] * 3] - cx) || 1;
    const ys = loop.map((k) => P[k * 3 + 1]);
    const L = ys.length - 1; // letzter Punkt = erster (Schlaufe)
    const win = Math.max(2, Math.round(L * 0.1));
    standTopY = ys.map((_, j) => {
      let s = 0;
      for (let o = -win; o <= win; o++) s += ys[(((j + o) % L) + L) % L];
      return s / (2 * win + 1);
    });
  }
  ms.uv2d.forEach(([u, v], k) => {
    // nächster Punkt auf der Halsnaht des Kragens
    let best = 0;
    let bd = Infinity;
    neck2d.forEach(([x, y], j) => {
      const d = (x - u) ** 2 + (y - v) ** 2;
      if (d < bd) {
        bd = d;
        best = j;
      }
    });
    const d = Math.sqrt(bd);
    const L = loop[best] * 3;
    let nx = P[L] - cx;
    let nz = P[L + 2] - cz;
    const l = Math.hypot(nx, nz) || 1;
    nx /= l;
    nz /= l;
    let [h, out] = profile(d, isBand ? BAND_PROFILE : isStand ? STAND_PROFILE : COLLAR_PROFILE);
    if (isStand) {
      const top = STAND_PROFILE[STAND_PROFILE.length - 1][1];
      const yN = P[loop[best] * 3 + 1];
      const need = Math.min(top + 30, Math.max(top, standTopY[best] + top - yN));
      h *= need / top;
    }
    // Kragenspitzen vorne: der Fall spreizt sich zur Knopfleiste hin ab
    const n = neck2d.length - 1;
    const endF = isBand || isStand ? 0 : Math.max(0, 1 - Math.min(best, n - best) / (n * 0.14)) ** 1.5;
    const f = endF * Math.max(0, d - 38);
    out += f * 0.55;
    h -= f * 0.35;
    const side = (best < n / 2 ? 1 : -1) * f * 0.45;
    const i = (ms.offset + k) * 3;
    P[i] = P[L] + nx * out + side;
    P[i + 1] = P[L + 1] + h;
    P[i + 2] = P[L + 2] + nz * out;
    if (isStand) {
      // Enden des Stehkragens treffen sich vorne in der Mitte als gerade, senkrechte Kante (Reissverschluss)
      const eu = standW - Math.abs(u);
      if (eu < 30) {
        const t = (1 - eu / 30) ** 2;
        const s = Math.sign(u) * standSide;
        P[i] += (cx + s * eu * 0.45 - P[i]) * t;
      }
    }
  });
}

export function simulate(g, steps = SIM_STEPS) {
  const sim = createSim(g);
  sim.step(steps);
  return g;
}

// Schrittweise Simulation (für die Näh-Animation im Browser)
export function createSim(g) {
  const { P, N, cons, seams, collarSeams, m, collarOffset } = g;
  const prev = new Float32Array(P);
  const C = cons.length;
  const ci = new Int32Array(C * 2);
  const cr = new Float32Array(C);
  const cs = new Float32Array(C);
  const cc = new Uint8Array(C);
  cons.forEach(([a, b, r, s, col], k) => {
    ci[2 * k] = a * 3;
    ci[2 * k + 1] = b * 3;
    cr[k] = r;
    cs[k] = s;
    cc[k] = col ? 1 : 0;
  });
  const solve = (a, b, rest, stiff) => {
    const dx = P[b] - P[a];
    const dy = P[b + 1] - P[a + 1];
    const dz = P[b + 2] - P[a + 2];
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
    const f = ((d - rest) / d) * 0.5 * stiff;
    P[a] += dx * f;
    P[a + 1] += dy * f;
    P[a + 2] += dz * f;
    P[b] -= dx * f;
    P[b + 1] -= dy * f;
    P[b + 2] -= dz * f;
  };
  // Kragenpunkt an Halspunkt: nur der Kragen bewegt sich (Rumpf ist schon fertig)
  const pin = (c, n) => {
    P[c] = P[n];
    P[c + 1] = P[n + 1];
    P[c + 2] = P[n + 2];
  };
  let s = 0;
  let collarOn = false;
  let smoothed = false;
  const one = () => {
    if (!collarOn && s >= COLLAR_START) {
      placeCollar(g);
      // Kragen übernimmt die Form am Hals (Halslinie ist im Modell leicht gedehnt)
      for (let k = 0; k < C; k++) {
        if (!cc[k]) continue;
        const a = ci[2 * k];
        const b = ci[2 * k + 1];
        cr[k] = Math.hypot(P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]);
      }
      for (let i = collarOffset * 3; i < N * 3; i++) prev[i] = P[i];
      collarOn = true;
    }
    const lim = (collarOn ? N : collarOffset) * 3;
    const sewing = Math.min(1, (s + 1) / 60);
    const grav = s < 60 ? 0.05 : 0.25;
    for (let i = 0; i < lim; i += 3) {
      const isCol = i >= collarOffset * 3;
      const damp = isCol ? 0.6 : 0.9;
      const vx = (P[i] - prev[i]) * damp;
      const vy = (P[i + 1] - prev[i + 1]) * damp;
      const vz = (P[i + 2] - prev[i + 2]) * damp;
      prev[i] = P[i];
      prev[i + 1] = P[i + 1];
      prev[i + 2] = P[i + 2];
      P[i] += vx;
      P[i + 1] += vy - (isCol ? grav * 0.25 : grav);
      P[i + 2] += vz;
    }
    for (let it = 0; it < 6; it++) {
      for (let k = 0; k < C; k++) if (collarOn || !cc[k]) solve(ci[2 * k], ci[2 * k + 1], cr[k], cs[k]);
      for (const [a, b] of seams) solve(a * 3, b * 3, 0, sewing);
      for (let i = 0; i < collarOffset * 3; i += 3) collide(P, i, m);
      if (collarOn) {
        for (let i = collarOffset * 3; i < N * 3; i += 3) collide(P, i, m, 7);
        for (const [c, n] of collarSeams) pin(c * 3, n * 3);
      }
    }
    s++;
  };
  return {
    step(n) {
      for (let k = 0; k < n && s < SIM_STEPS; k++) one();
      if (s >= SIM_STEPS && !smoothed) {
        smooth(g);
        smoothed = true;
      }
      return smoothed;
    },
    get progress() {
      return s / SIM_STEPS;
    },
    get collarOn() {
      return collarOn;
    },
  };
}

// Glätten (Taubin λ/μ, schrumpft nicht): entfernt alle Falten, die Körperform bleibt.
// Nähte bleiben geschlossen, der Stoff bleibt ausserhalb der Puppe.
export function smooth(g, iters = 60) {
  const { P, cons, seams, collarSeams, collarOffset, m } = g;
  const nb = Array.from({ length: collarOffset }, () => []);
  for (const [a, b, , s] of cons) {
    if (s !== 1 || a >= collarOffset || b >= collarOffset) continue;
    nb[a].push(b);
    nb[b].push(a);
  }
  const tmp = new Float32Array(collarOffset * 3);
  const pass = (lam) => {
    for (let i = 0; i < collarOffset; i++) {
      const L = nb[i];
      if (!L.length) continue;
      let sx = 0, sy = 0, sz = 0;
      for (const j of L) {
        sx += P[j * 3];
        sy += P[j * 3 + 1];
        sz += P[j * 3 + 2];
      }
      const n = L.length;
      tmp[i * 3] = P[i * 3] + lam * (sx / n - P[i * 3]);
      tmp[i * 3 + 1] = P[i * 3 + 1] + lam * (sy / n - P[i * 3 + 1]);
      tmp[i * 3 + 2] = P[i * 3 + 2] + lam * (sz / n - P[i * 3 + 2]);
    }
    P.set(tmp.subarray(0, collarOffset * 3), 0);
    for (const [a, b] of seams) {
      for (let k = 0; k < 3; k++) {
        const v = (P[a * 3 + k] + P[b * 3 + k]) / 2;
        P[a * 3 + k] = v;
        P[b * 3 + k] = v;
      }
    }
  };
  for (let it = 0; it < iters; it++) {
    pass(0.5);
    pass(-0.53);
    for (let i = 0; i < collarOffset * 3; i += 3) collide(P, i, m);
  }
  roundSleeves(g);
  relaxUnderarms(g, nb);
  if (g.collarId === 'band') tightenNeck(g);
  // zweiter, enger Durchgang direkt an der Achsel: keine umgeklappten Mini-Dreiecke (innen weiss sichtbar)
  closeArmpits(g);
  unflip(g, nb);
  // Kragen folgt dem geglätteten Halsausschnitt
  const shift = new Map();
  for (const [c, n] of collarSeams) shift.set(c, [P[n * 3] - P[c * 3], P[n * 3 + 1] - P[c * 3 + 1], P[n * 3 + 2] - P[c * 3 + 2]]);
  let ax = 0, ay = 0, az = 0;
  for (const d of shift.values()) {
    ax += d[0];
    ay += d[1];
    az += d[2];
  }
  const k = shift.size || 1;
  for (let i = collarOffset; i < g.N; i++) {
    const d = shift.get(i) || [ax / k, ay / k, az / k];
    P[i * 3] += d[0];
    P[i * 3 + 1] += d[1];
    P[i * 3 + 2] += d[2];
  }
  // Stehkragen (Zip-Shirt): steht gerade – zum Schluss genau nach seiner Form an den fertigen
  // Halsausschnitt legen (ohne Knitter vorne am Reissverschluss)
  if (g.collarId === 'stand_out' || g.collarId === 'band') placeCollar(g);
  return g;
}

// Achsel-Ecken zusammenziehen: Ärmel-, Vorder- und Rückenteil-Ecke unter dem Arm lagen ein paar mm
// auseinander – das kleine Loch dazwischen zeigte die Innenseite. Nur Ansicht.
function closeArmpits(g) {
  const { P, meshes } = g;
  const ends = [];
  for (const id of g.ids) {
    const ms = meshes[id];
    if (!['front', 'back', 'sleeve_l', 'sleeve_r'].includes(id)) continue;
    for (const [key, idx] of Object.entries(ms.edgeIdx)) {
      if (!/^(armhole|side|cap|under)/.test(key) || !idx.length) continue;
      ends.push(ms.offset + idx[0], ms.offset + idx[idx.length - 1]);
    }
  }
  for (const id of ['sleeve_l', 'sleeve_r']) {
    const ms = meshes[id];
    if (!ms?.edgeIdx.capL) continue;
    const c = ms.offset + ms.edgeIdx.capL[0];
    const A = [P[c * 3], P[c * 3 + 1], P[c * 3 + 2]];
    const grp = [...new Set(ends)].filter((i) => Math.hypot(P[i * 3] - A[0], P[i * 3 + 1] - A[1], P[i * 3 + 2] - A[2]) < 12);
    if (grp.length < 2) continue;
    const m = [0, 1, 2].map((k) => grp.reduce((s, i) => s + P[i * 3 + k], 0) / grp.length);
    for (const i of grp) for (let k = 0; k < 3; k++) P[i * 3 + k] = m[k];
  }
}

// Umgeklappte Mini-Dreiecke (zeigen sonst die weisse Innenseite) finden und ihre Punkte auf den
// Durchschnitt der Nachbarn ziehen, bis keines mehr umgeklappt ist. Nur Ansicht.
function unflip(g, nb, rounds = 30) {
  const { P, meshes, seams, collarOffset, m } = g;
  // Ärmel: Ausrichtung gegen die Armachse (nahe der Achsel zuverlässiger als die Nachbarn)
  const armOut = (side, x, y, z) => {
    const jx = side * (m.spx - 45);
    const jy = m.H_sp - 50;
    const dx = side * Math.sin(m.alpha);
    const dy = -Math.cos(m.alpha);
    const t = Math.max(0, (x - jx) * dx + (y - jy) * dy);
    return [x - (jx + dx * t), y - (jy + dy * t), z];
  };
  for (let r = 0; r < rounds; r++) {
    const bad = new Set();
    for (const id of g.ids) {
      const ms = meshes[id];
      if (ms.offset >= collarOffset) continue;
      const side = id === 'sleeve_l' ? 1 : id === 'sleeve_r' ? -1 : 0;
      if (side) {
        const T = ms.tris;
        let maj = 0;
        const sg = [];
        for (let t = 0; t < T.length; t += 3) {
          const a = (ms.offset + T[t]) * 3, b = (ms.offset + T[t + 1]) * 3, c = (ms.offset + T[t + 2]) * 3;
          const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
          const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
          const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
          const o = armOut(side, (P[a] + P[b] + P[c]) / 3, (P[a + 1] + P[b + 1] + P[c + 1]) / 3, (P[a + 2] + P[b + 2] + P[c + 2]) / 3);
          const s = Math.sign(nx * o[0] + ny * o[1] + nz * o[2]);
          sg.push(s);
          maj += s;
        }
        const mj = Math.sign(maj) || 1;
        const corner = ms.offset + ms.edgeIdx.capL[0];
        const A = [P[corner * 3], P[corner * 3 + 1], P[corner * 3 + 2]];
        for (let t = 0, q = 0; t < T.length; t += 3, q++) {
          if (sg[q] === mj) continue;
          const a = (ms.offset + T[t]) * 3;
          if (Math.hypot(P[a] - A[0], P[a + 1] - A[1], P[a + 2] - A[2]) > 90) continue;
          for (const k of [T[t], T[t + 1], T[t + 2]]) bad.add(ms.offset + k);
        }
      }
      const T = ms.tris;
      const nV = ms.uv2d.length;
      const VN = new Float32Array(nV * 3);
      const TN = new Float32Array(T.length);
      for (let t = 0; t < T.length; t += 3) {
        const a = (ms.offset + T[t]) * 3, b = (ms.offset + T[t + 1]) * 3, c = (ms.offset + T[t + 2]) * 3;
        const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
        const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        TN[t] = nx; TN[t + 1] = ny; TN[t + 2] = nz;
        for (const k of [T[t], T[t + 1], T[t + 2]]) {
          VN[k * 3] += nx; VN[k * 3 + 1] += ny; VN[k * 3 + 2] += nz;
        }
      }
      for (let t = 0; t < T.length; t += 3) {
        // Vergleich mit der weiteren Umgebung (Nachbarn der Eckpunkte)
        let sx = 0, sy = 0, sz = 0;
        for (const k of [T[t], T[t + 1], T[t + 2]]) {
          sx += VN[k * 3]; sy += VN[k * 3 + 1]; sz += VN[k * 3 + 2];
          for (const j of nb[ms.offset + k] || []) {
            const q = j - ms.offset;
            if (q < 0 || q >= nV) continue;
            sx += VN[q * 3]; sy += VN[q * 3 + 1]; sz += VN[q * 3 + 2];
          }
        }
        if (TN[t] * sx + TN[t + 1] * sy + TN[t + 2] * sz < 0)
          for (const k of [T[t], T[t + 1], T[t + 2]]) bad.add(ms.offset + k);
      }
    }
    if (!bad.size) return;
    // betroffene Punkte samt direkten Nachbarn glätten
    const zone = new Set(bad);
    for (const i of bad) for (const j of nb[i]) zone.add(j);
    for (let it = 0; it < 4; it++)
      for (const i of zone) {
        const L = nb[i];
        if (!L.length) continue;
        let sx = 0, sy = 0, sz = 0;
        for (const j of L) {
          sx += P[j * 3]; sy += P[j * 3 + 1]; sz += P[j * 3 + 2];
        }
        P[i * 3] += 0.6 * (sx / L.length - P[i * 3]);
        P[i * 3 + 1] += 0.6 * (sy / L.length - P[i * 3 + 1]);
        P[i * 3 + 2] += 0.6 * (sz / L.length - P[i * 3 + 2]);
      }
    for (const [a, b] of seams)
      if (zone.has(a) || zone.has(b))
        for (let k = 0; k < 3; k++) {
          const v = (P[a * 3 + k] + P[b * 3 + k]) / 2;
          P[a * 3 + k] = v;
          P[b * 3 + k] = v;
        }
  }
}

// T-Shirt-Rundausschnitt (nur Ansicht): Die Simulation zieht den Ausschnitt über die Puppe zu einem
// breiten Ring auf. Wie bei einem echten T-Shirt (Rippbündchen zieht zusammen) wird der Ausschnitt
// rund um die Mitte enger gelegt; der Stoff daneben folgt weich. Schnitt bleibt unverändert.
const NECK_SCALE_X = 0.8;
const NECK_SCALE_Z = 0.86;
const NECK_FALLOFF = 110;
function tightenNeck(g) {
  const { P, loop, collarOffset } = g;
  const ring = loop.slice(0, -1);
  let cx = 0, cz = 0;
  for (const k of ring) {
    cx += P[k * 3];
    cz += P[k * 3 + 2];
  }
  cx /= ring.length;
  cz /= ring.length;
  // Ziel-Ring: enger, dann entlang des Rings geglättet (kein Knick an der Schulternaht)
  let T = ring.map((k) => [cx + (P[k * 3] - cx) * NECK_SCALE_X, P[k * 3 + 1], cz + (P[k * 3 + 2] - cz) * NECK_SCALE_Z]);
  const L = T.length;
  for (let it = 0; it < 12; it++)
    T = T.map((_, j) => {
      const a = T[(j - 1 + L) % L];
      const b = T[(j + 1) % L];
      return [0, 1, 2].map((c) => 0.5 * T[j][c] + 0.25 * (a[c] + b[c]));
    });
  const D = ring.map((k, j) => [T[j][0] - P[k * 3], T[j][1] - P[k * 3 + 1], T[j][2] - P[k * 3 + 2]]);
  const R = ring.map((k) => [P[k * 3], P[k * 3 + 1], P[k * 3 + 2]]);
  const move = new Float32Array(collarOffset * 3);
  for (let i = 0; i < collarOffset; i++) {
    let wx = 0, wy = 0, wz = 0, ws = 0, dmin = Infinity;
    for (let j = 0; j < R.length; j++) {
      const d = Math.hypot(P[i * 3] - R[j][0], P[i * 3 + 1] - R[j][1], P[i * 3 + 2] - R[j][2]);
      dmin = Math.min(dmin, d);
      const w = 1 / (d * d + 25);
      wx += D[j][0] * w;
      wy += D[j][1] * w;
      wz += D[j][2] * w;
      ws += w;
    }
    const f = Math.max(0, 1 - dmin / NECK_FALLOFF);
    const s = f * f * (3 - 2 * f);
    move[i * 3] = (wx / ws) * s;
    move[i * 3 + 1] = (wy / ws) * s;
    move[i * 3 + 2] = (wz / ws) * s;
  }
  for (let i = 0; i < collarOffset * 3; i++) P[i] += move[i];
}

// Ärmel: ab der Schulter direkt aus dem Schnittteil als glatte Röhre geformt –
// Länge aus der Schnittlänge, Umfang aus der Schnittbreite (kein Stauchen, keine Falten).
// Zur Schulter hin weich ins Simulierte übergeblendet.
// Ab wo (mm entlang des Arms ab Schulter) der Ärmel als glatte Röhre geformt wird, und über welche Länge übergeblendet
const SLEEVE_BLEND = [25, 60];
const SLEEVE_SLIM = 0.8;
const SLEEVE_FLAT = 0.88;
function roundSleeves(g) {
  const { P, m, meshes } = g;
  for (const [id, side] of [['sleeve_l', 1], ['sleeve_r', -1]]) {
    const ms = meshes[id];
    const pc = ms.piece;
    const n = ms.uv2d.length;
    const [uTop, vTop] = pc.cut[pc.lm.top];
    const cut = pc.cut;
    const hw = (v) => {
      let best = 5;
      for (let i = 0; i < cut.length; i++) {
        const a = cut[i];
        const b2 = cut[(i + 1) % cut.length];
        if ((a[1] - v) * (b2[1] - v) <= 0 && a[1] !== b2[1]) {
          const x = a[0] + ((v - a[1]) / (b2[1] - a[1])) * (b2[0] - a[0]);
          best = Math.max(best, Math.abs(x - uTop));
        }
      }
      return best;
    };
    const frontSign = pc.mirrored ? 1 : -1;
    const jx = side * (m.spx - 45);
    const jy = m.H_sp - 50;
    const dx = side * Math.sin(m.alpha);
    const dy = -Math.cos(m.alpha);
    const ux = -dy * side; // senkrecht zur Armachse, nach oben/aussen
    const uy = dx * side;
    // Lage entlang der Achse: Versatz zwischen Simulation und Schnittlänge
    const offs = [];
    const T = new Float32Array(n);
    for (let k = 0; k < n; k++) {
      const i = (ms.offset + k) * 3;
      T[k] = (P[i] - jx) * dx + (P[i + 1] - jy) * dy;
      const t0 = ms.uv2d[k][1] - vTop;
      if (T[k] > 60 && T[k] < 110) offs.push(T[k] - t0);
    }
    offs.sort((a, b) => a - b);
    const c0 = offs.length ? offs[Math.floor(offs.length / 2)] : 0;
    // Oberkante des Ärmels = gerade Linie ab dem Schulterpunkt (keine Delle an der Schulter)
    const off = (side * m.spx - jx) * ux + (m.H_sp - jy) * uy;
    // Achselpunkt (Ärmel-Unterkante an der Seitennaht): Die Röhre weitet sich zur Achsel hin so weit auf,
    // dass ihre Unterseite genau dort ankommt – sonst bleibt unter dem Arm ein spitzer Stoffzipfel stehen.
    const ai = [ms.edgeIdx.capL?.[0], ms.edgeIdx.underR?.[0]].filter((x) => x != null).map((x) => (ms.offset + x) * 3);
    let flare = null;
    if (ai.length) {
      let ax = 0, ay = 0;
      for (const i of ai) {
        ax += P[i];
        ay += P[i + 1];
      }
      ax /= ai.length;
      ay /= ai.length;
      const tA = (ax - jx) * dx + (ay - jy) * dy;
      const depthA = off - ((ax - jx) * ux + (ay - jy) * uy);
      flare = { tA, rA: depthA / 2 };
    }
    // Saum-Lage entlang der Achse (für die gerade, kegelförmige Unterseite Achsel → Saum)
    let tEnd = 0;
    for (let k = 0; k < n; k++) tEnd = Math.max(tEnd, c0 + (ms.uv2d[k][1] - vTop));
    for (let k = 0; k < n; k++) {
      const [u, v] = ms.uv2d[k];
      const t = c0 + (v - vTop);
      const w = Math.max(0, Math.min(1, (t - SLEEVE_BLEND[0]) / SLEEVE_BLEND[1]));
      if (w === 0) continue;
      const w2 = w * w * (3 - 2 * w);
      const h = hw(v);
      // Nur Ansicht: Röhre etwas schlanker als der volle Stoffumfang (echter Stoff legt sich an den Arm
      // und fällt in weiche Falten) und vorne/hinten leicht flacher – sonst wirkt der Ärmel aufgebläht.
      const r = Math.max((h / Math.PI) * SLEEVE_SLIM, m.armR + 4);
      // Querschnitt: vorne/hinten Radius r (kein Aufblähen), nach unten zur Achsel hin länglich (a),
      // damit die Unterseite ohne Zipfel in die Seitennaht läuft.
      // Unterseite läuft als gerade Linie von der Achsel bis zum Saum (wie ein echter Ärmel, Kegel)
      // statt erst durchzuhängen und dann wieder hochzugehen (Bauch/Ausbuchtung).
      let a = r;
      if (flare && flare.rA > r) {
        const s = Math.max(0, Math.min(1, (t - flare.tA) / Math.max(60, tEnd - flare.tA)));
        a += (flare.rA - r) * (1 - s);
      }
      const ph = Math.max(-1, Math.min(1, ((u - uTop) * frontSign) / h)) * Math.PI;
      const cx = jx + dx * t + ux * (off - a);
      const cy = jy + dy * t + uy * (off - a);
      const tx = cx + a * Math.cos(ph) * ux;
      const ty = cy + a * Math.cos(ph) * uy;
      const tz = r * SLEEVE_FLAT * Math.sin(ph);
      const i = (ms.offset + k) * 3;
      P[i] += (tx - P[i]) * w2;
      P[i + 1] += (ty - P[i + 1]) * w2;
      P[i + 2] += (tz - P[i + 2]) * w2;
    }
  }
  for (const [a, b] of g.seams)
    for (let k = 0; k < 3; k++) {
      const v = (P[a * 3 + k] + P[b * 3 + k]) / 2;
      P[a * 3 + k] = v;
      P[b * 3 + k] = v;
    }
}
// Achseln glätten: Nach dem Runden der Ärmel blieb unter dem Arm zwischen Ärmelröhre und Seitennaht
// ein spitzer Stoffzipfel stehen (Rückmeldung 21.12.2026). Rund um die Achsel (Ärmel und Rumpf)
// werden die Punkte deshalb auf den Durchschnitt ihrer Nachbarn gezogen – die Spitze verschwindet,
// Nähte bleiben geschlossen. Nur die 3D-Ansicht, nicht die Druckdateien.
function relaxUnderarms(g, nb, radius = 55, iters = 40) {
  const { P, meshes, seams, m } = g;
  const near = [];
  const add = (id, lmKeys) => {
    const ms = meshes[id];
    if (!ms) return;
    const pc = ms.piece;
    const pts = lmKeys.map((k) => pc.cut[pc.lm[k]]).filter(Boolean);
    ms.uv2d.forEach(([u, v], k) => {
      let d = Infinity;
      for (const [x, y] of pts) d = Math.min(d, Math.hypot(u - x, v - y));
      if (d < radius) near.push([ms.offset + k, 1 - d / radius]);
    });
  };
  add('sleeve_l', ['underL', 'underR']);
  add('sleeve_r', ['underL', 'underR']);
  add('front', ['underL', 'underR']);
  add('back', ['underL', 'underR']);
  const tmp = new Float32Array(near.length * 3);
  for (let it = 0; it < iters; it++) {
    near.forEach(([i, w], k) => {
      const L = nb[i];
      if (!L || !L.length) {
        tmp.set(P.subarray(i * 3, i * 3 + 3), k * 3);
        return;
      }
      let sx = 0, sy = 0, sz = 0;
      for (const j of L) {
        sx += P[j * 3];
        sy += P[j * 3 + 1];
        sz += P[j * 3 + 2];
      }
      const n = L.length;
      const lam = 0.6 * Math.min(1, w * 1.6);
      tmp[k * 3] = P[i * 3] + lam * (sx / n - P[i * 3]);
      tmp[k * 3 + 1] = P[i * 3 + 1] + lam * (sy / n - P[i * 3 + 1]);
      tmp[k * 3 + 2] = P[i * 3 + 2] + lam * (sz / n - P[i * 3 + 2]);
    });
    near.forEach(([i], k) => P.set(tmp.subarray(k * 3, k * 3 + 3), i * 3));
    for (const [a, b] of seams)
      for (let c = 0; c < 3; c++) {
        const v = (P[a * 3 + c] + P[b * 3 + c]) / 2;
        P[a * 3 + c] = v;
        P[b * 3 + c] = v;
      }
    for (const [i] of near) collide(P, i * 3, m);
  }
}

export function seamGap(g) {
  let max = 0;
  for (const [a, b] of [...g.seams, ...g.collarSeams]) {
    const d = Math.hypot(g.P[a * 3] - g.P[b * 3], g.P[a * 3 + 1] - g.P[b * 3 + 1], g.P[a * 3 + 2] - g.P[b * 3 + 2]);
    if (d > max) max = d;
  }
  return max;
}
