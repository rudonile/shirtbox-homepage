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
  return {make, DESIGNS: Object.keys(DESIGNS), PX};
})();
