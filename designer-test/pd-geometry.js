// Kleine Geometrie-Helfer. Alle Masse in Millimetern, y zeigt nach unten.

export const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);

export function polylineLength(pts) {
  let l = 0;
  for (let i = 1; i < pts.length; i++) l += dist(pts[i - 1], pts[i]);
  return l;
}

// Kubische Bézierkurve, n Segmente, inkl. Start- und Endpunkt.
export function bezier(p0, p1, p2, p3, n = 32) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    out.push([
      u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
      u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
    ]);
  }
  return out;
}

export const line = (a, b) => [a, b];

export const mirrorX = (pts) => pts.map(([x, y]) => [-x, y]);

export function signedArea(poly) {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i];
    const [x2, y2] = poly[(i + 1) % poly.length];
    a += x1 * y2 - x2 * y1;
  }
  return a / 2;
}

export function bbox(poly) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of poly) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
}

export function pointInPolygon([px, py], poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// Geschlossenes Polygon um d nach aussen verschieben (für den Druck-Überstand).
// Kleine Kerben (Passzeichen) werden dabei einfach überdeckt.
export function offsetPolygon(poly, d) {
  const n = poly.length;
  const sign = signedArea(poly) > 0 ? 1 : -1;
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = poly[(i - 1 + n) % n];
    const b = poly[i];
    const c = poly[(i + 1) % n];
    const n1 = norm([b[1] - a[1], a[0] - b[0]]);
    const n2 = norm([c[1] - b[1], b[0] - c[0]]);
    let m = norm([n1[0] + n2[0], n1[1] + n2[1]]);
    if (!m[0] && !m[1]) m = n1;
    const cos = Math.max(0.5, m[0] * n1[0] + m[1] * n1[1]);
    const k = (sign * d) / cos;
    out.push([b[0] + m[0] * k, b[1] + m[1] * k]);
  }
  return out;
}
function norm([x, y]) {
  const l = Math.hypot(x, y);
  return l ? [x / l, y / l] : [0, 0];
}

function lineIntersect(p1, p2, p3, p4) {
  const d = (p1[0] - p2[0]) * (p3[1] - p4[1]) - (p1[1] - p2[1]) * (p3[0] - p4[0]);
  if (Math.abs(d) < 1e-9) return null;
  const t = ((p1[0] - p3[0]) * (p3[1] - p4[1]) - (p1[1] - p3[1]) * (p3[0] - p4[0])) / d;
  return [p1[0] + t * (p2[0] - p1[0]), p1[1] + t * (p2[1] - p1[1])];
}

// Verschiebt eine offene Polylinie um d nach "aussen".
// sign = +1/-1 je nach Umlaufrichtung des Teils.
function offsetPolyline(pts, d, sign) {
  const n = pts.length;
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(n - 1, i + 1)];
    let tx = b[0] - a[0];
    let ty = b[1] - a[1];
    const l = Math.hypot(tx, ty) || 1;
    tx /= l;
    ty /= l;
    // Normale (für y nach unten): (ty, -tx) * sign
    out.push([pts[i][0] + ty * d * sign, pts[i][1] - tx * d * sign]);
  }
  return out;
}

// Teil = Liste von Kanten { pts, allowance }. Die Kanten bilden zusammen
// einen geschlossenen Umriss (Endpunkt Kante i = Startpunkt Kante i+1).
// Liefert die Nahtlinie (Fertigmass) und die Schnittlinie (mit Zugaben).
export function buildOutlines(edges, extra = 0) {
  const seam = [];
  for (const e of edges) seam.push(...e.pts.slice(0, -1));
  // Richtung bestimmen: ein nach aussen verschobener Punkt liegt ausserhalb.
  const e0 = edges.find((e) => e.pts.length > 1);
  const mid = Math.floor(e0.pts.length / 2);
  const probe = offsetPolyline(e0.pts, 1, 1)[Math.min(mid, e0.pts.length - 1)];
  const sign = pointInPolygon(probe, seam) ? -1 : 1;
  const offs = edges.map((e) => offsetPolyline(e.pts, e.allowance + extra, sign));
  const cut = [];
  for (let i = 0; i < offs.length; i++) {
    const cur = offs[i];
    const prev = offs[(i - 1 + offs.length) % offs.length];
    // Ecke = Schnittpunkt der angrenzenden verschobenen Kanten (Gehrung)
    const corner = lineIntersect(prev[prev.length - 2], prev[prev.length - 1], cur[0], cur[1]);
    const limit = 3 * Math.max(edges[i].allowance, edges[(i - 1 + edges.length) % edges.length].allowance) + extra;
    const seamCorner = edges[i].pts[0];
    if (corner && dist(corner, seamCorner) <= limit) cut.push(corner);
    else cut.push(prev[prev.length - 1], cur[0]); // Spitze Ecke abschrägen
    cut.push(...cur.slice(1, -1));
  }
  return { seam, cut };
}
