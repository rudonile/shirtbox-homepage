// ShirtBOX Test (nicht für die Homepage): Test-Designs mit bekannter Soll-Vorlage.
// Läuft im Browser (von run.js in designhilfe.html eingefügt). Erzeugt für ein Modell flache "Soll"-Druckteile
// (front, back, sleeveL, sleeveR, bg, placket) und rendert daraus mit dem 3D-Modell + derselben Kamera/Beleuchtung
// wie die Vorlagen (oversize-3d.js snapshot) ein realistisches "KI-Vorschaubild" (1536 x 1024, vorne links / hinten rechts).
// So lässt sich jedes erzeugte Schnittteil Pixel für Pixel mit dem Soll vergleichen.
window.SBTest = (() => {
  'use strict';
  const PX = 24;   // px/cm der Soll-Teile
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(h); return c; };
  const toBlob = c => new Promise(r => c.toBlob(r, 'image/png'));
  const img = src => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
  let rnd = 1; const rand = () => (rnd = (rnd * 16807) % 2147483647) / 2147483647;

  // Hintergründe (über alle Teile durchgehend im gleichen Massstab, 1 Einheit = 1 cm)
  const BG = {
    // gelb mit blauen Wolken (wie Elefanten-Beispiel)
    wolken: (x, w, h, off) => { x.fillStyle = '#f2cf3a'; x.fillRect(0, 0, w, h); rnd = 7 + off; for (let i = 0; i < w * h / (PX * PX * 18); i++) { const cx = rand() * w, cy = rand() * h, r = (1.2 + rand() * 2.2) * PX; x.fillStyle = ['#3d8fd6', '#6db3ea', '#2a6fb5'][i % 3]; for (let k = 0; k < 5; k++) { x.beginPath(); x.arc(cx + (rand() - 0.5) * r * 1.6, cy + (rand() - 0.5) * r, r * (0.5 + rand() * 0.4), 0, 7); x.fill(); } } },
    // Sternenhimmel (Kachel aus dem Projekt, 30 cm)
    sterne: async (x, w, h) => { const t = await img('sternenhimmel-kachel.png'); const s = 30 * PX; for (let yy = 0; yy < h; yy += s) for (let xx = 0; xx < w; xx += s) x.drawImage(t, xx, yy, s, s); },
    // weiss
    weiss: (x, w, h) => { x.fillStyle = '#ffffff'; x.fillRect(0, 0, w, h); },
    // Messraster: 5-cm-Karos mit Kreisen (Verzerrung sofort sichtbar)
    raster: (x, w, h) => { const s = 5 * PX; for (let yy = 0; yy < h; yy += s) for (let xx = 0; xx < w; xx += s) { x.fillStyle = ((xx + yy) / s) % 2 ? '#1f5fa8' : '#e8eef7'; x.fillRect(xx, yy, s, s); x.strokeStyle = ((xx + yy) / s) % 2 ? '#ffd23f' : '#d6336c'; x.lineWidth = PX * 0.35; x.beginPath(); x.arc(xx + s / 2, yy + s / 2, s * 0.32, 0, 7); x.stroke(); } }
  };
  function swissCross(x, cx, cy, size) { x.fillStyle = '#da291c'; x.fillRect(cx - size / 2, cy - size / 2, size, size); x.fillStyle = '#fff'; const a = size * 0.2, b = size * 0.6; x.fillRect(cx - a / 2, cy - b / 2, a, b); x.fillRect(cx - b / 2, cy - a / 2, b, a); }
  function text(x, t, cx, cy, size, fill, stroke) { x.font = `900 ${size}px Arial Black, Arial, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; if (stroke) { x.lineWidth = size * 0.08; x.strokeStyle = stroke; x.strokeText(t, cx, cy); } x.fillStyle = fill; x.fillText(t, cx, cy); }
  function wappen(x, cx, cy, w) {   // Zürcher Wappen (weiss/blau schräg geteilt) mit goldenem Rand
    const h = w * 1.2; x.save(); x.beginPath(); x.moveTo(cx - w / 2, cy - h / 2); x.lineTo(cx + w / 2, cy - h / 2); x.lineTo(cx + w / 2, cy + h * 0.1); x.quadraticCurveTo(cx + w / 2, cy + h / 2, cx, cy + h / 2); x.quadraticCurveTo(cx - w / 2, cy + h / 2, cx - w / 2, cy + h * 0.1); x.closePath();
    x.fillStyle = '#fff'; x.fill(); x.clip(); x.fillStyle = '#0f6cbd'; x.beginPath(); x.moveTo(cx + w / 2, cy - h / 2); x.lineTo(cx + w / 2, cy + h / 2); x.lineTo(cx - w / 2, cy + h / 2); x.closePath(); x.fill(); x.restore();
    x.beginPath(); x.moveTo(cx - w / 2, cy - h / 2); x.lineTo(cx + w / 2, cy - h / 2); x.lineTo(cx + w / 2, cy + h * 0.1); x.quadraticCurveTo(cx + w / 2, cy + h / 2, cx, cy + h / 2); x.quadraticCurveTo(cx - w / 2, cy + h / 2, cx - w / 2, cy + h * 0.1); x.closePath(); x.lineWidth = w * 0.06; x.strokeStyle = '#e0b43a'; x.stroke();
  }
  async function draw(src, x, cx, top, w) { const i = await img(src); const h = i.height * w / i.width; x.drawImage(i, cx - w / 2, top, w, h); }

  // Designs: je Teil zeichnen (wc, hc in cm). Die Motive liegen dort, wo die KI sie malt (vorne unter der Knopfleiste).
  const DESIGNS = {
    elefant: {grund: 'wolken', placket: '#f2cf3a', prompt: 'Roter Elefant vorne, Elefant von hinten auf dem Rücken, gelber Hintergrund mit blauen Wolken',
      front: async (x, W, H) => draw('motiv-vorne.png', x, W / 2, H * 0.30, W * 0.62),
      back: async (x, W, H) => draw('motiv-hinten.png', x, W / 2, H * 0.16, W * 0.6),
      sleeveL: (x, W, H) => swissCross(x, W * 0.32, H * 0.52, 7 * PX), sleeveR: (x, W, H) => swissCross(x, W * 0.68, H * 0.52, 7 * PX)},
    zuerich: {grund: 'sterne', placket: '#0b1a3c', prompt: 'Dunkelblaues Polo mit Sternen, Zürcher Wappen vorne, ZÜRICH hinten, Schweizerkreuz auf den Ärmeln',
      front: (x, W, H) => { wappen(x, W / 2, H * 0.55, W * 0.38); text(x, 'ZÜRI', W / 2, H * 0.83, W * 0.13, '#e0b43a', '#000'); },
      back: (x, W, H) => { text(x, 'ZÜRICH', W / 2, H * 0.3, W * 0.17, '#e0b43a', '#000'); wappen(x, W / 2, H * 0.6, W * 0.34); },
      sleeveL: (x, W, H) => swissCross(x, W * 0.3, H * 0.5, 8 * PX), sleeveR: (x, W, H) => swissCross(x, W * 0.7, H * 0.5, 8 * PX)},
    weiss: {grund: 'weiss', placket: '#ffffff', prompt: 'Weisses Polo, kleines Logo vorne links, grosser Schriftzug hinten',
      front: (x, W, H) => { text(x, 'SHIRTBOX', W * 0.68, H * 0.36, W * 0.07, '#111'); swissCross(x, W * 0.68, H * 0.44, 4 * PX); },
      back: (x, W, H) => { text(x, 'TEAM', W / 2, H * 0.3, W * 0.2, '#111'); text(x, '2026', W / 2, H * 0.48, W * 0.2, '#da291c'); },
      sleeveL: () => {}, sleeveR: () => {}},
    raster: {grund: 'raster', placket: '#1f5fa8', prompt: 'Messraster',
      front: (x, W, H) => text(x, 'VORNE', W / 2, H * 0.6, W * 0.16, '#000', '#fff'), back: (x, W, H) => text(x, 'HINTEN', W / 2, H * 0.45, W * 0.16, '#000', '#fff'),
      sleeveL: (x, W, H) => text(x, 'L', W * 0.32, H * 0.55, H * 0.4, '#000', '#fff'), sleeveR: (x, W, H) => text(x, 'R', W * 0.68, H * 0.55, H * 0.4, '#000', '#fff')}
  };
  async function teil(design, key, [wc, hc], off) {
    const c = canvas(wc * PX, hc * PX), x = c.getContext('2d'), D = DESIGNS[design];
    await BG[D.grund](x, c.width, c.height, off);
    if (typeof D[key] === 'function') await D[key](x, c.width, c.height);
    return c;
  }
  async function make(design, modell) {
    const prof = window.OversizeFlat.profile[modell], T = prof.teile, D = DESIGNS[design];
    const parts = {}, png = {};
    for (const [key, dims, off] of [['front', T.front, 1], ['back', T.back, 2], ['sleeveL', T.sleeve, 3], ['sleeveR', T.sleeve, 4], ['bg', T.collar, 5]]) {
      const c = await teil(design, key, dims, off); parts[key] = await toBlob(c); png[key] = c.toDataURL('image/png');
    }
    parts.placket = D.placket;
    if (modell !== 'polo' && !window.ShirtModell) await new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'shirt-3d-modell.js?v=r17'; s.onload = res; s.onerror = rej; document.head.append(s); });
    const prev = await window.Oversize3D.snapshot(parts, modell);
    const r = new FileReader(); const b64 = await new Promise(res => { r.onload = () => res(r.result); r.readAsDataURL(prev); });
    return {soll: png, vorschau: b64, prompt: D.prompt};
  }
  // "Wie die echte KI": Die KI malt die Motive direkt ins Vorschaubild (nicht auf flache Teile). Typisch (Elefanten-Polo
  // 12.12.2026, echte KI): Motiv vorne + hinten, ein Kopf auf JEDEM Ärmel in JEDER Ansicht (also 4 Köpfe), Streifen-
  // hintergrund, Kragen etwas anders gezeichnet als im 3D-Modell, Ärmelmotive ragen über den Ärmel hinaus.
  // Soll = nur der Hintergrund (Motivlage ist bewusst nicht vorgegeben); bewertet wird visuell.
  async function makeKi(modell) {
    const prof = window.OversizeFlat.profile[modell], T = prof.teile, parts = {}, png = {};
    const streifen = (x, w, h) => { x.fillStyle = '#f7d21e'; x.fillRect(0, 0, w, h); x.fillStyle = '#e4322b'; const s = 3 * PX; for (let y = s * 0.6; y < h; y += s) x.fillRect(0, y, w, PX * 0.35); };
    for (const [key, [wc, hc]] of [['front', T.front], ['back', T.back], ['sleeveL', T.sleeve], ['sleeveR', T.sleeve], ['bg', T.collar]]) {
      const c = canvas(wc * PX, hc * PX); streifen(c.getContext('2d'), c.width, c.height); parts[key] = await toBlob(c); png[key] = c.toDataURL('image/png');
    }
    parts.placket = '#f7d21e';
    if (modell !== 'polo' && !window.ShirtModell) await new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'shirt-3d-modell.js?v=r17'; s.onload = res; s.onerror = rej; document.head.append(s); });
    const prev = await window.Oversize3D.snapshot(parts, modell), pb = await createImageBitmap(prev);
    const c = canvas(1536, 1024), x = c.getContext('2d'); x.drawImage(pb, 0, 0, 1536, 1024);
    const P = await window.OversizeFlat._r18.projektion(modell), IW = 1536, IH = 1024;
    const box = (names, half) => { const ids = names.map(n => P.names.indexOf(n) + 1).filter(Boolean); let x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1, sx = 0, sy = 0, n = 0;
      for (let y = 0; y < IH; y += 2) for (let xx = half * 768; xx < half * 768 + 768; xx += 2) if (ids.includes(P.teilId[y * IW + xx])) { x0 = Math.min(x0, xx); x1 = Math.max(x1, xx); y0 = Math.min(y0, y); y1 = Math.max(y1, y); sx += xx; sy += y; n++; }
      return n ? {x0, x1, y0, y1, cx: sx / n, cy: sy / n} : null; };
    const gruen = async src => { const i = await img(src), g = canvas(i.width, i.height), gx = g.getContext('2d'); gx.filter = 'hue-rotate(115deg) saturate(1.15)'; gx.drawImage(i, 0, 0); return g; };
    const vorne = await gruen('motiv-vorne.png'), hinten = await gruen('motiv-hinten.png');
    const kopf = canvas(vorne.width, vorne.height * 0.5); kopf.getContext('2d').drawImage(vorne, 0, 0);
    // Kragen zuerst "falsch" zeichnen (verschoben + grösser), dann die Motive darüber
    const roh = canvas(1536, 1024); roh.getContext('2d').drawImage(c, 0, 0);
    for (const half of [0, 1]) { const b = box(['bg', 'placket'], half); if (!b) continue; const m = 14, w = b.x1 - b.x0 + 2 * m, h = b.y1 - b.y0 + 2 * m;
      x.drawImage(roh, b.x0 - m, b.y0 - m, w, h, b.x0 - m - w * 0.03, b.y0 - m + 10, w * 1.06, h * 1.06); }
    const f = box(['front'], 0), bk = box(['back'], 1);
    const put = (src, cx, top, w, flip, rot = 0) => { const h = src.height * w / src.width; x.save(); x.translate(cx, top + h / 2); x.rotate(rot); if (flip) x.scale(-1, 1); x.drawImage(src, -w / 2, -h / 2, w, h); x.restore(); };
    put(vorne, f.cx, f.y0 + (f.y1 - f.y0) * 0.3, (f.x1 - f.x0) * 0.5);
    put(hinten, bk.cx, bk.y0 + (bk.y1 - bk.y0) * 0.2, (bk.x1 - bk.x0) * 0.5);
    // Die echte KI malt Ärmelmotive entlang des Ärmels (er hängt ca. 50° schräg), nicht bildschirm-senkrecht
    for (const half of [0, 1]) for (const s of ['sleeveL', 'sleeveR']) { const b = box([s], half), mid = half ? bk.cx : f.cx; if (!b) continue; const w = (b.x1 - b.x0) * 0.62;
      put(kopf, b.cx, b.cy - w * kopf.height / kopf.width * 0.5, w, (s === 'sleeveL') !== !!half, (b.cx > mid ? -1 : 1) * 50 * Math.PI / 180); }
    pb.close?.();
    return {soll: png, vorschau: c.toDataURL('image/png'), prompt: 'Gelb-rot gestreiftes Polo, grüner Elefant vorne und hinten, Elefantenkopf auf den Ärmeln'};
  }
  return {make, makeKi, DESIGNS: Object.keys(DESIGNS), PX};
})();
