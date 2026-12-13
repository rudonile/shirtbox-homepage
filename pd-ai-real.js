// Echte KI (Bild-KI von shirtbox.ch): Die KI malt das Design direkt in die
// Original-Schnittteile. Ablauf:
//   1. Vorlage A: Vorderteil (links) und Rückenteil (rechts) als weisse Flächen
//      auf grauem Grund, exakt in Schnittform (Grösse M). Optional das Kundenbild
//      klein dazwischen. → KI gestaltet beide Teile nach dem Kundenwunsch.
//   2. Vorlage B: links das fertige Ergebnis von 1 als Referenz, rechts beide
//      Ärmel als weisse Flächen. → KI gestaltet die Ärmel passend dazu.
//   3. Aus den Ergebnissen wird jedes Teil genau an seiner Position ausgeschnitten
//      und auf alle Grössen übertragen. Kragen & Knopfleiste: Grundfarbe, ausser
//      der Kunde wünscht es anders.
// Änderungen: die bisherigen Ergebnisse werden mit "nur das ändern" überarbeitet.

import { CONFIG } from './pd-config.js?v=5';
import { buildPattern } from './pd-pattern.js?v=5';
import { parseIdea } from './pd-ai.js?v=5';

const W = 1536;
const H = 1024;
const GREY = '#c8c8c8';

const BODY_RULES = `WICHTIG – dies sind KEINE fertigen Shirts, sondern zwei flache Schnittteile eines Polo-Shirts für Allover-Sublimationsdruck:
Links das VORDERTEIL (von aussen gesehen, oben der Halsausschnitt; die linke Brust des Trägers ist im Bild rechts, die rechte Brust links).
Rechts das RÜCKENTEIL (von aussen gesehen, oben der Nacken; links im Bild ist die linke Seite des Trägers).
Gestalte NUR die beiden weissen Flächen, vollständig und randlos bis an die Kante. Umriss, Grösse und Lage der Flächen exakt beibehalten. Alles ausserhalb bleibt grau.
Die beiden Teile werden an den Seiten zusammengenäht und stehen im Bild genau auf gleicher Höhe (Saum unten auf derselben Linie). Alles, was um das Shirt herumläuft (Streifen, Bänder, Wellen, Farbverläufe, Flächen), muss auf Vorder- und Rückenteil auf EXAKT derselben Bildhöhe liegen, gleich breit sein und an den Aussenkanten nahtlos ineinander übergehen – also waagrecht von Kante zu Kante, keine schrägen oder versetzten Linien zwischen vorne und hinten.
Flache Druckgrafik: keine Schatten, Falten, Nähte, Knöpfe, Kragen, Stoffstruktur oder Fotoeffekte, keine Menschen.
Kragen und Knopfleiste werden separat genäht – nicht zeichnen.
Die ÄRMEL sind NICHT in diesem Bild, sie werden separat gestaltet: Alles, was der Kunde für die Ärmel wünscht (z. B. Flagge, Logo oder Text am Ärmel), hier NICHT zeichnen – auch nicht am Rand von Vorder- oder Rückenteil.
Setze JEDES Detail des Kundenwunsches für Vorder- und Rückseite genau um (Farben, Motive, Texte mit exakter Schreibweise, Nummern, Position, Grösse, Stil). Füge nichts hinzu, was nicht gewünscht ist.`;

const SLEEVE_RULES = `WICHTIG – links im Bild sind Vorderteil und Rückenteil eines Polo-Shirts als fertig gestaltete, flache Schnittteile: nur REFERENZ, nicht verändern.
Rechts sind die zwei ÄRMEL als flache Schnittteile (oben die Ärmelkugel/Schulter, unten der Ärmelsaum): oben der LINKE Ärmel, unten der RECHTE Ärmel des Trägers, beide von aussen gesehen.
Gestalte NUR die beiden weissen Ärmel-Flächen, vollständig und randlos bis an die Kante. Umriss, Grösse und Lage exakt beibehalten. Alles ausserhalb bleibt wie es ist.
Hintergrund der Ärmel: dieselbe Grundfarbe und – falls vorhanden – dasselbe flächige Muster (z. B. Streifen, Farbverlauf) wie die Referenz, damit das Polo zusammenpasst.
Einzelne Motive, Figuren, Logos, Texte oder Nummern der Referenz (z. B. ein Tier vorne oder hinten) NICHT auf die Ärmel kopieren. Keine eigenen Verzierungen erfinden.
Auf die Ärmel kommt NUR, was der Kunde ausdrücklich für die Ärmel wünscht – genau auf den gewünschten Ärmel (oberes Teil = LINKER Ärmel, unteres Teil = RECHTER Ärmel), mittig auf der Aussenseite. Sagt der Kunde nichts zu den Ärmeln: nur Grundfarbe/Muster.
Flache Druckgrafik: keine Schatten, Falten, Nähte oder Fotoeffekte.`;

// ---------- Vorlagen ----------
function pathMm(ctx, poly, place) {
  ctx.beginPath();
  poly.forEach(([x, y], i) => {
    const [px, py] = place(x, y);
    if (i) ctx.lineTo(px, py);
    else ctx.moveTo(px, py);
  });
  ctx.closePath();
}

// Platzierung eines Teils im Vorlagenbild: Pixel = ox + (x - minX) * k
function placement(piece, x0, y0, wBox, hBox, k) {
  const b = piece.bounds;
  const ox = x0 + (wBox - b.w * k) / 2;
  const oy = y0 + (hBox - b.h * k) / 2;
  return { id: piece.id, k, ox, oy, w: b.w * k, h: b.h * k, place: (x, y) => [ox + (x - b.minX) * k, oy + (y - b.minY) * k] };
}

function canvas() {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  return c;
}

function drawWhite(ctx, piece, pl) {
  ctx.fillStyle = '#ffffff';
  pathMm(ctx, piece.bleed, pl.place);
  ctx.fill();
}

export function bodyLayout(pattern) {
  const get = (id) => pattern.pieces.find((p) => p.id === id);
  const front = get('front');
  const back = get('back');
  const hMax = Math.max(front.bounds.h, back.bounds.h);
  const wMax = Math.max(front.bounds.w, back.bounds.w);
  const k = Math.min((H - 40) / hMax, (W / 2 - 110) / wMax);
  // Beide Teile mit dem Saum auf exakt derselben Bildzeile: Seitennähte sind gleich lang,
  // damit liegt alles Waagrechte (Streifen, Bänder) vorne und hinten auf gleicher Höhe.
  const bottom = H - 20;
  const at = (piece, x0) => {
    const pl = placement(piece, x0, 0, W / 2 - 80, 0, k);
    const oy = bottom - piece.bounds.h * k;
    const b = piece.bounds;
    return { ...pl, oy, place: (x, y) => [pl.ox + (x - b.minX) * k, oy + (y - b.minY) * k] };
  };
  return {
    front: at(front, 20),
    back: at(back, W / 2 + 60),
    logo: { x: W / 2 - 50, y: 30, s: 100 },
  };
}

export function sleeveLayout(pattern) {
  const sl = pattern.pieces.find((p) => p.id === 'sleeve_l');
  const sr = pattern.pieces.find((p) => p.id === 'sleeve_r');
  const x0 = W / 2 + 20;
  const wBox = W / 2 - 40;
  const hBox = (H - 60) / 2;
  const k = Math.min(wBox / sl.bounds.w, hBox / sl.bounds.h);
  return { sleeve_l: placement(sl, x0, 20, wBox, hBox, k), sleeve_r: placement(sr, x0, 40 + hBox, wBox, hBox, k) };
}

async function bodyTemplate(pattern, logoImg) {
  const L = bodyLayout(pattern);
  const c = canvas();
  const ctx = c.getContext('2d');
  ctx.fillStyle = GREY;
  ctx.fillRect(0, 0, W, H);
  drawWhite(ctx, pattern.pieces.find((p) => p.id === 'front'), L.front);
  drawWhite(ctx, pattern.pieces.find((p) => p.id === 'back'), L.back);
  if (logoImg) {
    const s = Math.min(L.logo.s / logoImg.width, L.logo.s / logoImg.height);
    ctx.drawImage(logoImg, L.logo.x + (L.logo.s - logoImg.width * s) / 2, L.logo.y, logoImg.width * s, logoImg.height * s);
  }
  return toBlob(c);
}

async function sleeveTemplate(pattern, bodyImg, prevSleeves) {
  const L = sleeveLayout(pattern);
  const c = canvas();
  const ctx = c.getContext('2d');
  ctx.fillStyle = GREY;
  ctx.fillRect(0, 0, W, H);
  // Referenz: das gestaltete Vorder- und Rückenteil, links verkleinert
  ctx.drawImage(bodyImg, 0, (H - H / 2) / 2 - 80, W / 2, H / 2);
  if (prevSleeves) ctx.drawImage(prevSleeves, W / 2, 0, W / 2, H, W / 2, 0, W / 2, H);
  else {
    drawWhite(ctx, pattern.pieces.find((p) => p.id === 'sleeve_l'), L.sleeve_l);
    drawWhite(ctx, pattern.pieces.find((p) => p.id === 'sleeve_r'), L.sleeve_r);
  }
  return toBlob(c);
}

const toBlob = (c) => new Promise((res) => c.toBlob(res, 'image/png'));

// ---------- KI-Aufruf ----------
async function callAI(prompt, imageBlob) {
  const fd = new FormData();
  fd.set('mode', 'edit');
  fd.set('prompt', prompt);
  fd.set('image', imageBlob, 'schnittteile.png');
  const r = await fetch(`${CONFIG.aiEndpoint}/generate`, { method: 'POST', body: fd, signal: AbortSignal.timeout(200000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Die KI ist momentan nicht erreichbar.');
  const b64 = j.data?.[0]?.b64_json;
  if (!b64) throw new Error('Die KI hat kein Bild geliefert.');
  const img = new Image();
  img.src = `data:image/png;base64,${b64}`;
  await img.decode();
  return img;
}

// ---------- Grundfarbe aus dem Ergebnis (für Kragen & Knopfleiste) ----------
function dominantColor(img, pls, pattern) {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, W, H);
  const data = ctx.getImageData(0, 0, W, H).data;
  const mask = document.createElement('canvas');
  mask.width = W;
  mask.height = H;
  const m = mask.getContext('2d', { willReadFrequently: true });
  m.fillStyle = '#fff';
  for (const pl of pls) {
    pathMm(m, pattern.pieces.find((p) => p.id === pl.id).cut, pl.place);
    m.fill();
  }
  const md = m.getImageData(0, 0, W, H).data;
  const counts = new Map();
  for (let i = 0; i < data.length; i += 4 * 3) {
    if (md[i] < 128) continue;
    const key = ((data[i] >> 4) << 8) | ((data[i + 1] >> 4) << 4) | (data[i + 2] >> 4);
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  let best = 0;
  let bestN = -1;
  for (const [k, n] of counts) if (n > bestN) [best, bestN] = [k, n];
  const ch = (v) => ((v << 4) | 8).toString(16).padStart(2, '0');
  return `#${ch((best >> 8) & 15)}${ch((best >> 4) & 15)}${ch(best & 15)}`;
}

// ---------- Ebenen: Ausschnitt je Teil, auf jede Grösse skaliert ----------
function cropLayer(map) {
  return {
    draw(ctx, box, piece) {
      const src = map[piece.id];
      if (!src) return;
      ctx.save();
      let b = box;
      if (piece.mirrored) {
        // render.js spiegelt gespiegelte Teile – hier zurück, das KI-Bild ist schon seitenrichtig
        ctx.scale(-1, 1);
        b = piece.bounds;
      }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(src.img, src.pl.ox, src.pl.oy, src.pl.w, src.pl.h, b.minX, b.minY, b.w, b.h);
      ctx.restore();
    },
  };
}

function buildDesign(state, pattern, wish) {
  const bodyL = bodyLayout(pattern);
  const slL = sleeveLayout(pattern);
  const idea = parseIdea(wish);
  const background = dominantColor(state.body, [bodyL.front, bodyL.back], pattern);
  return {
    source: 'ai',
    idea,
    background,
    trim: idea.trim, // null = Kragen & Knopfleiste in Grundfarbe
    ai: state,
    layers: {
      front: cropLayer({ front: { img: state.body, pl: bodyL.front } }),
      back: cropLayer({ back: { img: state.body, pl: bodyL.back } }),
      sleeve: cropLayer({ sleeve_l: { img: state.sleeves, pl: slL.sleeve_l }, sleeve_r: { img: state.sleeves, pl: slL.sleeve_r } }),
      collar: null,
      placket: null,
    },
  };
}

// Neues Design
export async function aiNewDesign({ prompt, logoImg, onStep = () => {} }) {
  const pattern = buildPattern('M');
  const logoNote = logoImg
    ? '\nDas kleine Bild oben in der Mitte zwischen den Teilen ist das Foto/Logo des Kunden: verwende es so, wie der Kunde es wünscht (ohne Wunsch: klein auf der linken Brust des Trägers).'
    : '';
  onStep('Die KI gestaltet Vorder- und Rückenteil … (ca. 1 Min.)');
  const body = await callAI(`${BODY_RULES}${logoNote}\n\nKUNDENWUNSCH:\n${prompt}`, await bodyTemplate(pattern, logoImg));
  onStep('Die KI gestaltet die Ärmel passend dazu … (ca. 1 Min.)');
  const sleeves = await callAI(`${SLEEVE_RULES}\n\nKUNDENWUNSCH:\n${prompt}`, await sleeveTemplate(pattern, body, null));
  return buildDesign({ body, sleeves, wish: prompt }, pattern, prompt);
}

// Änderung an einem bestehenden KI-Design: nur das Gewünschte ändern
export async function aiChangeDesign({ design, change, onStep = () => {} }) {
  const pattern = buildPattern('M');
  const prev = design.ai;
  const wish = `${prev.wish}\nÄnderung: ${change}`;
  onStep('Die KI ändert Vorder- und Rückenteil … (ca. 1 Min.)');
  const bodyBlob = await toBlob(imgCanvas(prev.body));
  const body = await callAI(
    `${BODY_RULES}\n\nBISHERIGER WUNSCH:\n${prev.wish}\n\nÄNDERE NUR FOLGENDES, alles andere exakt beibehalten (wenn es nur die Ärmel betrifft: nichts ändern):\n${change}`,
    bodyBlob,
  );
  onStep('Die KI passt die Ärmel an … (ca. 1 Min.)');
  const sleeves = await callAI(
    `${SLEEVE_RULES}\n\nBISHERIGER WUNSCH:\n${prev.wish}\n\nÄNDERE an den Ärmeln NUR FOLGENDES, alles andere beibehalten (wenn es die Ärmel nicht betrifft: Ärmel nur an die geänderte Referenz anpassen):\n${change}`,
    await sleeveTemplate(pattern, body, prev.sleeves),
  );
  return buildDesign({ body, sleeves, wish }, pattern, wish);
}

function imgCanvas(img) {
  const c = canvas();
  c.getContext('2d').drawImage(img, 0, 0, W, H);
  return c;
}
