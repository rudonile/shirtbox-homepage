// ShirtBOX R14 – Oversize-Designer (nur Oversize T-Shirt; alle anderen Modelle nutzen diese Datei nicht).
//
// Ablauf:
// 1. Kundenwunsch strukturiert zerlegen: Hintergrund, Vorderseite, Rückseite, linker Ärmel, rechter Ärmel, Stil.
//    (Bildgenerator-Worker "oversize-plan"; fällt er aus, übernimmt ein einfacher Zerleger hier im Browser.)
// 2. EIN gemeinsames Hintergrundmuster und pro Bereich EIN freigestelltes Motiv erzeugen – jede Bildanfrage
//    bekommt nur ihren eigenen Teil des Wunsches. So entstehen keine doppelten oder falsch verteilten Motive.
//    Gleiche Ärmelmotive werden nur einmal erzeugt und auf beide Ärmel gesetzt (nie gespiegelt).
// 3. Daraus die flachen Druckteile (front, back, sleeveL, sleeveR, bg = Kragen) bauen: Muster durchgehend im
//    gleichen Massstab, Motiv mittig und vollständig auf dem Teil. Diese Teile gehen unverändert an die
//    bestehende Druckvorbereitung (druckvorbereitung.js) – dort ändert sich nichts.
// 4. Kundenvorschau: Dieselben Bausteine werden auf das echte leere Oversize-Shirt-Foto gelegt
//    (Falten, Licht und Stoffstruktur des Fotos bleiben sichtbar). Der Kunde sieht nie ein Schnittmuster.
//
// Öffentliche Schnittstelle unverändert: OversizeFlat.generate(api, wunsch, foto, bisherigeTeile) -> {parts, preview}
window.OversizeFlat = (() => {
  'use strict';
  const VERSION = 'r14';
  const TEMPLATE = 'anleitung/oversize-vorlage-3x2.jpg?v=20261116';
  const TIMEOUT = 195000;

  // Flache Teile in cm (Grundgrösse M des Test-Schnitts in schnittmuster-daten.js) und Auflösung der Teile.
  const PX_CM = 32;
  const PIECES = {body: [64, 76], sleeve: [50, 38], collar: [55, 7]};
  // Motivfläche als Anteil des Teils (Breite, Höhe) – lässt Abstand zu Nähten, Armloch und Kante.
  const MOTIF_BOX = {body: [0.74, 0.62], sleeve: [0.50, 0.60]};
  // Motivgrösse nach Kundenwunsch: Anteil von Breite/Höhe der Fläche und Höhe der Mitte (0 = oben, 1 = unten).
  // Körper: Breite Naht zu Naht, Höhe Schulterlinie bis Saum. "voll" = vom Hals bis zum unteren Bund.
  const SIZES = {
    body: {klein: [0.36, 0.30, 0.42], mittel: [0.60, 0.50, 0.5], '': [0.74, 0.62, 0.5], gross: [0.86, 0.76, 0.52], voll: [0.97, 0.86, 0.555]},
    sleeve: {klein: [0.34, 0.40, 0.5], mittel: [0.44, 0.52, 0.5], '': [0.50, 0.60, 0.5], gross: [0.64, 0.74, 0.5], voll: [0.80, 0.88, 0.5]}
  };
  const SIZE_VOLL = /(ganze[ns]?|gesamte[ns]?|komplette[ns]?)\s+(t-?shirt|shirt|vorderseite|rückseite|rücken|front|fläche|seite)|vom\s+hals\s+bis|bis\s+(zum|an\s+den|zur)\s+(unteren\s+)?(bund|saum|rand|ende)|randvoll|flächendeckend|über\s+die\s+ganze/i;
  const SIZE_GROSS = /\b(sehr\s+gross|sehr\s+groß|riesig\w*|riesen\w*|gross\w*|groß\w*|xxl|maximal|mächtig)\b/i;
  const SIZE_KLEIN = /\b(klein\w*|mini|winzig|dezent|logo-?gross|brustlogo)\b/i;
  const SIZE_STRIP = /(so\s+(gross|groß)\s+wie\s+(das|die|der)?\s*)?((ganze[ns]?|gesamte[ns]?|komplette[ns]?)\s+(t-?shirt|shirt|vorderseite|rückseite|rücken|front|fläche|seite))|vom\s+hals\s+bis\s+(zum|zur|an\s+den)?\s*(unteren\s+)?(bund|saum|rand|ende)|vom\s+hals\s+bis|bis\s+(zum|an\s+den|zur)\s+(unteren\s+)?(bund|saum|rand|ende)|randvoll|flächendeckend/gi;
  // Ist nach Abzug von Grössen- und Füllwörtern noch ein eigentliches Motiv übrig?
  const FILLER = new Set('der die das den dem des ein eine einen einem einer so wie sehr ganz ganze ganzen ganzes gesamte gesamten und auch bitte noch mehr machen mach soll sollen sein ist kopf motiv bild gleiche selbe dasselbe shirt t-shirt hals bund saum rand ende grösse größe seite fläche zum zur bis vom unteren oberen gross groß grosse große grosser großer grosses großes riesig riesige riesiger riesiges riesigen klein kleine kleiner kleines kleinen mittel mittelgross xxl maximal'.split(' '));
  const hasMotif = t => String(t).toLowerCase().split(/[^\wäöüß-]+/).some(w => w && !FILLER.has(w));
  const sizeOf = t => SIZE_VOLL.test(t) ? 'voll' : SIZE_KLEIN.test(t) ? 'klein' : SIZE_GROSS.test(t) ? 'gross' : '';
  const SIZE_KEYS = ['klein', 'mittel', 'gross', 'voll'];
  const normSize = v => { const t = String(v || '').toLowerCase(); return SIZE_KEYS.find(k => t.includes(k)) || ''; };
  const TILE_CM = 30;          // Kantenlänge einer Musterkachel auf dem Stoff
  const PHOTO_TILE_CM = 42;    // fotorealistische Hintergründe: grössere Kachel, weniger Wiederholung
  const FALLBACK_BG = '#ffffff';

  // Leeres Oversize-Foto (1536 x 1024): Nahtlinien der überschnittenen Schultern, gemessen am Foto.
  // [y, x] von oben nach unten. Links/rechts = Bildseite. Vorne = linke Bildhälfte, hinten = rechte.
  const SEAMS = {
    frontL: [[236, 208], [300, 212], [390, 215], [480, 218], [586, 216]],
    frontR: [[236, 583], [300, 579], [390, 576], [480, 573], [586, 575]],
    backL:  [[236, 957], [300, 965], [400, 969], [470, 968], [586, 960]],
    backR:  [[236, 1321], [300, 1313], [420, 1309], [480, 1310], [586, 1318]]
  };
  const SEAM_TOP = 236, SEAM_BOTTOM = 586;
  const NECK_Y = 190;          // Höhe Schulter/Halsansatz im Foto (Oberkante des flachen Körperteils)

  const STYLE_TEXT = {
    '': 'Spectacular photorealistic masterpiece: true-to-life anatomy and proportions, extremely detailed real skin, scales, fur, feathers or surfaces, dramatic cinematic lighting with strong highlights and rim light, powerful dynamic pose, epic and impressive like a blockbuster movie poster or an award-winning wildlife photograph, razor-sharp 8K detail. NOT a cartoon, NOT a comic, NOT a drawing, NOT a children\'s illustration, NOT clip art, NOT cute or generic.',
    realistisch: 'Spectacular photorealistic masterpiece, extremely detailed, dramatic cinematic lighting, like an award-winning photograph. NOT a cartoon or drawing.',
    comic: 'Comic / cartoon style with bold black outlines and bright flat colors (explicitly requested by the customer).',
    modern: 'Modern graphic look with clean shapes and strong color gradients, but the subject itself stays realistic and high quality.',
    retro: 'Retro vintage look (70s–90s), warm slightly faded colors; subject stays realistic and high quality.',
    sportlich: 'Sporty, energetic look with dynamic lighting; subject stays realistic and high quality.',
    minimal: 'Minimal, clean look with few colors; subject stays clear and high quality.',
    graffiti: 'Urban graffiti / street-art look with spray-paint effects (explicitly requested by the customer).',
    elegant: 'Elegant premium look with refined lighting; subject stays realistic and high quality.',
    kunde: 'Use exactly the drawing or illustration style the customer describes in the subject text (explicitly requested), in high quality.'
  };
  const CARTOON_WORDS = /\b(comic|cartoon|gezeichnet|zeichnung|kindlich|kinderzeichnung|manga|anime|illustration|illustriert|aquarell|wasserfarbe|vektor|flat design|strichzeichnung|skizze|pixel ?art|clipart)\b/i;

  const cache = new WeakMap();   // Teile -> {plan, motifs, tile} für spätere Änderungen

  // ------------------------------------------------------------------ Hilfen
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(h); return c; };
  const toBlob = (c, type = 'image/png', q) => new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(Error('Bild konnte nicht erstellt werden.')), type, q));
  const clean = v => String(v || '').replace(/\s+/g, ' ').trim().slice(0, 400);
  const lerpSeam = (pts, y) => {
    if (y <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++) if (y <= pts[i][0]) { const [y0, x0] = pts[i - 1], [y1, x1] = pts[i]; return x0 + (x1 - x0) * (y - y0) / (y1 - y0); }
    return pts[pts.length - 1][1];
  };
  async function loadImage(src) {
    if (src instanceof Blob) return createImageBitmap(src);
    const r = await fetch(src, {cache: 'force-cache'});
    if (!r.ok) throw Error('Die Oversize-Vorlage konnte nicht geladen werden.');
    return createImageBitmap(await r.blob());
  }

  // ------------------------------------------------------------------ 1. Wunsch lesen und zerlegen
  // Aus dem Text des Designers: eigentlicher Wunsch, gewählter Stil-Knopf, bisherige Änderungen.
  function readWish(text) {
    const t = String(text || '');
    const changes = [...t.matchAll(/Änderung:\s*([^\n]+)/g)].flatMap(m => m[1].split(/\s*Änderung:\s*/)).map(c => c.trim()).filter(Boolean);
    let rest = t.replace(/Änderung:[^\n]*/g, '');
    const style = (rest.match(/Stil:\s*([^·\n]+)/) || [])[1]?.trim() || '';
    const design = rest.match(/Design:\s*([^\n]*)/);
    let base = design ? design[1] : rest.replace(/KI-Design\s*–\s*/, '').replace(/Modell:\s*[^·\n]*/, '').replace(/Stil:\s*[^·\n]*/, '');
    base = base.replace(/·?\s*mit eigenem Foto/g, '').replace(/^[\s·]+|[\s·]+$/g, '').trim();
    return {base, style, changes, photo: /mit eigenem Foto/.test(t)};
  }

  const AREAS = [
    ['bg', /\b(hintergrund\w*|grundfarbe|untergrund|stofffarbe|ganze[snm]? (t-)?shirt|gesamte[snm]? (t-)?shirt|rundherum|überall|background)\b/i],
    ['sleeves', /\b(beide[nr]?|jede[nmr]?|alle[nm]?|zwei|both|each)\s+ärmeln?\b|\bärmeln\b|\bsleeves\b/i],
    ['sleeveL', /\blinke[nmr]?\s+ärmel\w*|\bleft sleeve\b/i],
    ['sleeveR', /\brechte[nmr]?\s+ärmel\w*|\bright sleeve\b/i],
    ['sleeves', /\bärmel\w*|\bsleeve\b/i],
    ['back', /\b(rückseite|rücken|rückenteil|hinten|hintere[nr]?|back)\b/i],
    ['front', /\b(vorderseite|vorderteil|vorne|vorn|brust|front)\b/i]
  ];
  const areaOf = s => (AREAS.find(([, re]) => re.test(s)) || [])[0] || '';
  function stripArea(s, area) {
    let t = ' ' + s + ' ';
    t = t.replace(/\b(auf|an|am|für|bei|über)\s+(der|die|das|dem|den|jedem|jeder|beiden|beide|allen|einem|einer)?\s*(linken|rechten|ganzen|gesamten)?\s*(vorderseite|vorderteil|rückseite|rückenteil|rücken|brust|ärmeln?|t-shirt|shirt)\b/gi, ' ');
    t = t.replace(/\b(vorne|vorn|hinten|überall|rundherum)\b/gi, ' ');
    t = t.replace(/\b(statt|anstatt|anstelle)\s+(dem|den|der|des|die|das|einem|einer|eines)?\s*\S+/gi, ' ');
    if (area === 'bg') t = t.replace(/\b(der|die|das)?\s*(hintergrund\w*|grundfarbe|untergrund|stofffarbe)\s*(soll|sollte|ist|wird|bitte|in)?\b/gi, ' ').replace(/\bsein\b\s*$/i, ' ');
    t = t.replace(/^\s*(soll|sollen|sollte|bitte|ich (möchte|will|hätte gern|wünsche)|es soll|da soll)\b/i, ' ').replace(/\b(sein|haben|kommen|stehen|drauf|sehen)\s*$/i, ' ');
    return clean(t.replace(/^[\s,:;-]+|[\s,:;-]+$/g, ''));
  }
  // Einfacher Zerleger (Ersatz, falls der Worker keinen Plan liefert).
  function localSplit(text) {
    const out = {};
    for (const sentence of String(text || '').split(/[.;!?\n]+/)) {
      const parts = sentence.split(/,|\bund\b|\bsowie\b/i);
      const pieces = [];
      for (const p of parts) {
        if (!p.trim()) continue;
        if (areaOf(p) || !pieces.length) pieces.push(p); else pieces[pieces.length - 1] += ' und ' + p;
      }
      for (const p of pieces) {
        const size = sizeOf(p), q = p.replace(SIZE_STRIP, ' ');
        const area = areaOf(q) || '', motif = stripArea(q, area);
        const keys = area === 'sleeves' ? ['sleeveL', 'sleeveR'] : [area || 'none'];
        if (size && area !== 'bg') keys.forEach(k => { out['size_' + k] = size; });
        // Reine Grössen- oder "gleich wie"-Angaben sind keine neuen Motive.
        const sameAs = /^(auch\s+)?(das|die|der|den)?\s*(gleiche|selbe|dasselbe)\b|^(genauso|ebenso)\b/i.test(motif);
        if (!motif || sameAs || (size && !hasMotif(motif))) continue;
        keys.forEach(k => { out[k] = out[k] ? out[k] + ', ' + motif : motif; });
      }
    }
    return out;
  }
  function localPlan(info, prev) {
    const plan = prev ? {...prev, size: {...(prev.size || {})}} : {bg: '', front: '', back: '', sleeveL: '', sleeveR: '', style: '', size: {}};
    const apply = (text, first) => {
      const s = localSplit(text);
      // Grösse ohne Bereich ("Kopf so gross wie das ganze Shirt") gilt vorne; "Rückseite gleich/auch" zusätzlich hinten.
      if (s.size_none) { plan.size.front = s.size_none; if (/rückseite|hinten|rücken|beide/i.test(text) && /gleich|auch|ebenso|genauso|beide/i.test(text)) plan.size.back = s.size_none; }
      for (const k of ['front', 'back', 'sleeveL', 'sleeveR']) if (s['size_' + k]) plan.size[k] = s['size_' + k];
      if (s.none && !s.front && plan.front && s.size_none && s.none.split(' ').length <= 3) delete s.none;
      if (s.none) { if (first && !s.front) s.front = s.none; else if (!first) s.front = [plan.front, s.none].filter(Boolean).join(', '); }
      for (const k of ['bg', 'front', 'back', 'sleeveL', 'sleeveR']) if (s[k]) plan[k] = s[k];
    };
    if (!prev) apply(info.base, true);
    info.changes.forEach(c => apply(c, false));
    plan.style = styleKey(info, plan);
    return plan;
  }
  function styleKey(info, plan) {
    const button = info.style.toLowerCase();
    if (button && STYLE_TEXT[button] !== undefined) return button;
    const all = [info.base, ...info.changes, plan?.style || ''].join(' ');
    if (/\b(comic|cartoon|manga|anime)\b/i.test(all)) return 'comic';
    if (/graffiti/i.test(all)) return 'graffiti';
    if (CARTOON_WORDS.test(all)) return 'kunde';
    return '';
  }

  async function makePlan(api, info, prev, hasPhoto) {
    const fd = new FormData();
    fd.set('mode', 'oversize-plan');
    fd.set('prompt', JSON.stringify({wunsch: info.base, aenderungen: info.changes, bisheriger_plan: prev || null, eigenes_foto: !!hasPhoto, stil_knopf: info.style || ''}));
    try {
      const r = await fetch(api + '/generate', {method: 'POST', body: fd, signal: AbortSignal.timeout(60000)});
      const j = await r.json().catch(() => ({}));
      const p = j.plan;
      if (r.ok && p && typeof p === 'object') {
        const plan = {bg: clean(p.hintergrund), bgKind: /szene/i.test(p.hintergrund_art || '') ? 'szene' : /foto/i.test(p.hintergrund_art || '') ? 'foto' : /muster/i.test(p.hintergrund_art || '') ? 'muster' : '',
          wrap: clean(p.umlaufend),
          size: {front: normSize(p.groesse_vorne), back: normSize(p.groesse_hinten), sleeveL: normSize(p.groesse_aermel_links || p.groesse_aermel), sleeveR: normSize(p.groesse_aermel_rechts || p.groesse_aermel)}, front: clean(p.vorne), back: clean(p.hinten), sleeveL: clean(p.aermel_links), sleeveR: clean(p.aermel_rechts), style: clean(p.stil)};
        if (plan.front || plan.back || plan.sleeveL || plan.sleeveR || plan.bg || plan.wrap || hasPhoto) { plan.style = styleKey(info, plan); plan.source = 'ki'; return plan; }
      }
    } catch (e) { /* Ersatz unten */ }
    // Ersatz: einfacher Zerleger. Bei Änderungen nur die neueste Änderung auf den bisherigen Plan anwenden.
    const plan = prev ? localPlan({...info, changes: info.changes.slice(-1)}, prev) : localPlan(info, null);
    plan.source = 'lokal';
    return plan;
  }

  // ------------------------------------------------------------------ 2. Bilder anfordern
  async function requestImage(api, mode, prompt, style, image, kind = '', size = '') {
    const fd = new FormData();
    if (kind) fd.set('kind', kind);
    if (size) fd.set('size', size);
    const styleText = mode === 'oversize-bg' ? (style ? STYLE_TEXT[style] || '' : kind === 'foto' || kind === 'szene' ? 'Breathtaking, photorealistic, rich in depth and fine natural detail, like an award-winning landscape photograph.' : 'Clean, crisp, high-quality textile print pattern.') : (STYLE_TEXT[style] ?? STYLE_TEXT['']);
    fd.set('mode', mode); fd.set('prompt', prompt.slice(0, 1500)); fd.set('style', styleText);
    if (image) fd.set('image', image, 'referenz.' + (image.type === 'image/png' ? 'png' : 'jpg'));
    const r = await fetch(api + '/generate', {method: 'POST', body: fd, signal: AbortSignal.timeout(TIMEOUT)});
    const j = await r.json().catch(() => ({}));
    const b64 = j.data?.[0]?.b64_json;
    if (!r.ok || typeof b64 !== 'string' || !b64) throw Error(j.error || 'Der Bildgenerator hat kein Oversize-Bild geliefert.');
    const bin = atob(b64), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], {type: bytes[0] === 0x89 ? 'image/png' : 'image/jpeg'});
  }

  // Freistellen: Ist das Bild nicht transparent, wird der einfarbige Rand-Hintergrund entfernt.
  // Danach bleibt nur das grösste zusammenhängende Motiv (+ dicht anliegende Teile) – nie zwei Motive.
  async function cutout(blob) {
    const bmp = await createImageBitmap(blob), w = bmp.width, h = bmp.height;
    const c = canvas(w, h), x = c.getContext('2d', {willReadFrequently: true});
    x.drawImage(bmp, 0, 0); bmp.close();
    const img = x.getImageData(0, 0, w, h), d = img.data, n = w * h;
    let clear = 0; for (let i = 3; i < d.length; i += 4) if (d[i] < 200) clear++;
    if (clear < n * 0.02) {
      let r = 0, g = 0, b = 0, k = 0;
      const border = [];
      for (let i = 0; i < w; i++) border.push(i, (h - 1) * w + i);
      for (let i = 0; i < h; i++) border.push(i * w, i * w + w - 1);
      for (const i of border) { r += d[i * 4]; g += d[i * 4 + 1]; b += d[i * 4 + 2]; k++; }
      r /= k; g /= k; b /= k;
      const near = i => { const a = d[i * 4] - r, e = d[i * 4 + 1] - g, f = d[i * 4 + 2] - b; return a * a + e * e + f * f < 1600; };
      const seen = new Uint8Array(n), st = [];
      const push = i => { if (!seen[i] && near(i)) { seen[i] = 1; st.push(i); } };
      border.forEach(push);
      while (st.length) { const i = st.pop(), px = i % w; if (px > 0) push(i - 1); if (px < w - 1) push(i + 1); if (i >= w) push(i - w); if (i < n - w) push(i + w); }
      for (let i = 0; i < n; i++) if (seen[i]) d[i * 4 + 3] = 0;
      // weiche Kante (1 Pixel)
      for (let y = 1; y < h - 1; y++) for (let px = 1; px < w - 1; px++) {
        const i = y * w + px; if (seen[i]) continue;
        if (seen[i - 1] || seen[i + 1] || seen[i - w] || seen[i + w]) d[i * 4 + 3] = Math.min(d[i * 4 + 3], 150);
      }
    }
    // Nur das Hauptmotiv behalten (verkleinerte Maske, Komponenten zählen).
    const S = 4, mw = Math.ceil(w / S), mh = Math.ceil(h / S), m = new Uint8Array(mw * mh);
    for (let y = 0; y < h; y += S) for (let px = 0; px < w; px += S) if (d[(y * w + px) * 4 + 3] > 40) m[(y / S | 0) * mw + (px / S | 0)] = 1;
    const lab = new Int32Array(mw * mh), comps = [];
    for (let i = 0; i < m.length; i++) if (m[i] && !lab[i]) {
      const id = comps.length + 1, st = [i]; lab[i] = id; let cnt = 0, x0 = mw, y0 = mh, x1 = 0, y1 = 0;
      while (st.length) { const j = st.pop(), jx = j % mw, jy = j / mw | 0; cnt++; x0 = Math.min(x0, jx); x1 = Math.max(x1, jx); y0 = Math.min(y0, jy); y1 = Math.max(y1, jy);
        for (const q of [jx > 0 ? j - 1 : -1, jx < mw - 1 ? j + 1 : -1, j - mw, j + mw]) if (q >= 0 && q < m.length && m[q] && !lab[q]) { lab[q] = id; st.push(q); } }
      comps.push({id, cnt, x0, y0, x1, y1});
    }
    if (!comps.length) throw Error('Das Motiv ist leer.');
    comps.sort((a, b) => b.cnt - a.cnt);
    const main = comps[0], padX = (main.x1 - main.x0) * 0.08, padY = (main.y1 - main.y0) * 0.08;
    const keep = new Set(comps.filter(cp => cp === main || (cp.x0 >= main.x0 - padX && cp.x1 <= main.x1 + padX && cp.y0 >= main.y0 - padY && cp.y1 <= main.y1 + padY)).map(cp => cp.id));
    let bx0 = w, by0 = h, bx1 = 0, by1 = 0;
    for (let y = 0; y < h; y++) for (let px = 0; px < w; px++) {
      const i = y * w + px, a = d[i * 4 + 3]; if (!a) continue;
      const cy = Math.min(mh - 1, y / S | 0), cx = Math.min(mw - 1, px / S | 0);
      let own = false, other = false;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const qy = cy + dy, qx = cx + dx; if (qy < 0 || qx < 0 || qy >= mh || qx >= mw) continue;
        const l = lab[qy * mw + qx]; if (!l) continue; if (keep.has(l)) own = true; else other = true;
      }
      if (other && !own) { d[i * 4 + 3] = 0; continue; }
      if (a > 24) { bx0 = Math.min(bx0, px); bx1 = Math.max(bx1, px); by0 = Math.min(by0, y); by1 = Math.max(by1, y); }
    }
    x.putImageData(img, 0, 0);
    if (bx1 <= bx0 || by1 <= by0) throw Error('Das Motiv ist leer.');
    const touches = (bx0 <= 1) + (by0 <= 1) + (bx1 >= w - 2) + (by1 >= h - 2);
    const out = canvas(bx1 - bx0 + 1, by1 - by0 + 1);
    out.getContext('2d').drawImage(c, bx0, by0, out.width, out.height, 0, 0, out.width, out.height);
    c.width = c.height = 1;
    return {canvas: out, cropped: touches >= 1};
  }

  const MOTIF_RULES = 'Exactly ONE single subject, shown complete and fully visible (nothing cut off at any image edge), centered with generous empty space on all four sides, upright, not mirrored. Isolated on a fully transparent background (if transparency is not possible: plain pure white background). No ground, no cast shadow, no scenery, no frame, no border, no text, no logo, no watermark, no second subject, no copies, no reflections. Colors exactly as requested, applied to the subject itself (e.g. a red elephant has red skin), while keeping realistic anatomy, texture and lighting.';
  async function makeMotif(api, desc, style, photo, tall) {
    const prompt = `Subject: ${desc}. ${MOTIF_RULES}` + (tall ? ' Tall portrait composition: the subject fills the full height of the image from top to bottom margin.' : '');
    // Lehnt der Sicherheitsfilter des Bildgenerators die ausgeschmückte Beschreibung ab (z. B. "bedrohlich",
    // "aufgerissener Rachen"), wird einmal mit einer schlichten, sachlichen Fassung neu angefragt.
    const soft = 'Subject: ' + desc.split(/[;.]/)[0].replace(/\b(bedrohlich\w*|aggressiv\w*|blut\w*|brutal\w*|tödlich\w*|gefährlich\w*|angriff\w*|rachen|reisst|reißt)\b/gi, '').replace(/\s+/g, ' ').trim() + '. ' + MOTIF_RULES + (tall ? ' Tall portrait composition.' : '');
    const ask = async (text) => {
      try { return await requestImage(api, 'oversize-motif', text, style, photo, '', tall ? '1024x1536' : ''); }
      catch (e) { if (!/nicht umgesetzt|moderation|policy/i.test(String(e.message))) throw e; return requestImage(api, 'oversize-motif', soft, 'realistisch', photo, '', tall ? '1024x1536' : ''); }
    };
    let last;
    for (let attempt = 0; attempt < 2; attempt++) {
      const blob = await ask(attempt ? prompt + ' Leave a wide empty margin around the whole subject.' : prompt);
      last = await cutout(blob);
      if (!last.cropped) return last.canvas;
    }
    return last.canvas;
  }

  // Grundfarbe aus dem Hintergrundwunsch (Text vor "mit"), um die gelieferte Kachel zu prüfen.
  const COLORS = [
    ['dunkelblau', [25, 35, 95]], ['hellblau', [140, 190, 235]], ['dunkelgrün', [20, 80, 40]], ['hellgrün', [150, 215, 120]],
    ['dunkelrot', [120, 15, 25]], ['hellrosa', [250, 205, 220]], ['rosarot', [240, 140, 170]], ['rosa', [245, 170, 195]], ['pink', [235, 80, 150]],
    ['pastell', [230, 215, 230]], ['türkis', [40, 185, 185]], ['petrol', [20, 100, 110]], ['orange', [240, 140, 30]], ['gelb', [245, 215, 40]],
    ['gold', [212, 175, 55]], ['beige', [225, 205, 165]], ['braun', [115, 75, 40]], ['lila', [140, 70, 175]], ['violett', [120, 60, 170]],
    ['schwarz', [20, 20, 20]], ['grau', [128, 128, 128]], ['silber', [190, 190, 195]], ['weiss', [250, 250, 250]], ['weiß', [250, 250, 250]],
    ['rot', [205, 30, 35]], ['blau', [40, 85, 200]], ['grün', [45, 150, 65]],
    ['red', [205, 30, 35]], ['blue', [40, 85, 200]], ['green', [45, 150, 65]], ['yellow', [245, 215, 40]], ['black', [20, 20, 20]], ['white', [250, 250, 250]]
  ];
  function baseColor(desc) {
    const head = String(desc || '').toLowerCase().split(/\bmit\b|\bwith\b|,/)[0];
    for (const [w, rgb] of COLORS) if (head.includes(w)) return {word: w, rgb};
    return null;
  }
  const hex = c => '#' + c.map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase();
  // Häufigste Farbe der Kachel (grobe Farbgruppen), Abstand zur gewünschten Grundfarbe.
  function dominant(data) {
    const bins = new Map();
    for (let i = 0; i < data.length; i += 4 * 7) {
      const k = (data[i] >> 4) << 8 | (data[i + 1] >> 4) << 4 | (data[i + 2] >> 4);
      const b = bins.get(k) || [0, 0, 0, 0]; b[0]++; b[1] += data[i]; b[2] += data[i + 1]; b[3] += data[i + 2]; bins.set(k, b);
    }
    let best = [0, 0, 0, 0]; for (const b of bins.values()) if (b[0] > best[0]) best = b;
    return [best[1] / best[0], best[2] / best[0], best[3] / best[0]];
  }
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

  // Hintergrundart: grafisches Muster oder fotorealistischer Hintergrund (Sternenhimmel, Wolken, Wald ...).
  const PATTERN_WORDS = /sternchen|punkte|pünktchen|tupfen|herzchen|herzen|streifen|gestreift|karo|kariert|muster|zickzack|blümchen|logo/i;
  const PHOTO_WORDS = /himmel|galax|weltall|universum|kosmos|nebel|milchstrasse|nordlicht|wolken|wald|bäume|meer|ozean|wasser|wellen|unterwasser|feuer|flammen|lava|rauch|blitz|gewitter|marmor|holz|stein|fels|fell|leder|landschaft|berge|wüste|sonnenuntergang|sonnenaufgang|realistisch|fotorealistisch|foto/i;
  // Eine zusammenhängende Szene (EIN Bild über das ganze Shirt, keine Wiederholung).
  const SCENE_WORDS = /sonnenuntergang|sonnenaufgang|abendrot|landschaft|savanne|afrika|steppe|strand|küste|berge|gebirge|alpen|\bsee\b|stadt|skyline|wüste|dschungel|regenwald|horizont|panorama|insel|wasserfall|vulkan|szene|\bbild\b|foto von|aussicht/i;
  const bgKindOf = (desc, given) => given || (PATTERN_WORDS.test(desc) && !/realistisch/i.test(desc) ? 'muster' : SCENE_WORDS.test(desc) ? 'szene' : PHOTO_WORDS.test(desc) ? 'foto' : 'muster');
  const _unusedKind = (desc, given) => given || (PATTERN_WORDS.test(desc) && !/realistisch/i.test(desc) ? 'muster' : PHOTO_WORDS.test(desc) ? 'foto' : 'muster');

  // Musterkachel: Grundfarbe wird geprüft (1 Wiederholung), Kanten werden nahtlos gemacht (Versatz-Überblendung).
  async function makeTile(api, desc, style, kind) {
    const base = kind === 'foto' ? null : baseColor(desc);
    const build = strict => kind === 'foto' ? `${desc}. Evenly spread over the whole tile with fine, small-scale detail only: no band, no stripe, no diagonal streak, no milky-way band, no large single cloud or structure, nothing that would make the repetition visible when the tile is repeated.` : `${desc}. ` + (base ? `The base color that covers most of the tile is ${base.word} (about ${hex(base.rgb)}). ` : '') +
      'About 5 to 8 clearly visible pattern elements in the tile, each roughly one eighth of the tile width, evenly spread, not tiny dots.' +
      (strict && base ? ` IMPORTANT: the whole background must be ${base.word} (${hex(base.rgb)}), not white.` : '');
    let blob = await requestImage(api, 'oversize-bg', build(false), style, null, kind), tries = 1;
    for (;;) {
      const bmp = await createImageBitmap(blob), N = 1024;
      const a = canvas(N, N), ax = a.getContext('2d', {willReadFrequently: true}); ax.drawImage(bmp, 0, 0, N, N); bmp.close();
      if (!base || tries >= 2 || dist(dominant(ax.getImageData(0, 0, N, N).data), base.rgb) < 120) break;
      blob = await requestImage(api, 'oversize-bg', build(true), style, null, kind); tries++;
    }
    // Rand der gelieferten Kachel immer abschneiden (Bildgeneratoren zeichnen oft feine helle Rahmen/Linien),
    // danach immer nahtlos überblenden – sonst entsteht beim Wiederholen ein Gitter aus Strichen.
    const bmp = await createImageBitmap(blob), N = 1024, cut = Math.round(Math.min(bmp.width, bmp.height) * 0.04);
    const a = canvas(N, N), ax = a.getContext('2d', {willReadFrequently: true});
    ax.drawImage(bmp, cut, cut, bmp.width - 2 * cut, bmp.height - 2 * cut, 0, 0, N, N); bmp.close();
    const A = ax.getImageData(0, 0, N, N);
    const B = canvas(N, N), bx = B.getContext('2d', {willReadFrequently: true}), H = N / 2;
    bx.drawImage(a, -H, -H); bx.drawImage(a, H, -H); bx.drawImage(a, -H, H); bx.drawImage(a, H, H);
    const Bd = bx.getImageData(0, 0, N, N).data, o = ax.createImageData(N, N), band = N * 0.18;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const e = Math.min(x, y, N - 1 - x, N - 1 - y), t = Math.min(1, e / band), wgt = t * t * (3 - 2 * t), i = (y * N + x) * 4;
      for (let ch = 0; ch < 3; ch++) o.data[i + ch] = A.data[i + ch] * wgt + Bd[i + ch] * (1 - wgt);
      o.data[i + 3] = 255;
    }
    ax.putImageData(o, 0, 0);
    a.tileCm = kind === 'foto' ? PHOTO_TILE_CM : TILE_CM;
    return a;
  }

  // Szene: EIN grosses Bild im Hochformat (z. B. afrikanischer Sonnenuntergang) statt wiederholter Kacheln.
  async function makeScene(api, desc, style) {
    const blob = await requestImage(api, 'oversize-bg', `${desc}.`, style, null, 'szene', '1024x1536');
    const bmp = await createImageBitmap(blob), cut = Math.round(Math.min(bmp.width, bmp.height) * 0.02);
    const c = canvas(bmp.width - 2 * cut, bmp.height - 2 * cut);
    c.getContext('2d').drawImage(bmp, cut, cut, c.width, c.height, 0, 0, c.width, c.height); bmp.close();
    c.scene = true;
    return c;
  }
  // Ausschnitte der Szene je Teil (Anteile x, y, Breite, Höhe). Ärmel = Himmel am Bildrand, Kragen = oberer Rand.
  const SCENE_CROP = {body: [0, 0, 1, 1], sleeveL: [0.62, 0.04, 0.38, 0.42], sleeveR: [0, 0.04, 0.38, 0.42], collar: [0, 0, 1, 0.08]};
  function drawScene(x, scene, rx, ry, rw, rh, crop) {
    const [fx, fy, fw, fh] = crop, sw = scene.width * fw, sh = scene.height * fh;
    const k = Math.max(rw / sw, rh / sh), dw = sw * k, dh = sh * k;
    x.imageSmoothingQuality = 'high';
    x.drawImage(scene, scene.width * fx, scene.height * fy, sw, sh, rx + (rw - dw) / 2, ry + (rh - dh) / 2, dw, dh);
  }
  // Hintergrund zeichnen: Szene (ein Bild in den Bereich eingepasst) oder Muster (Kachel im cm-Massstab).
  function fillBg(x, w, h, tile, pxPerCm, ox, oy, rect, crop, part) {
    if (tile && tile.wrap) {
      x.fillStyle = FALLBACK_BG; x.fillRect(0, 0, w, h);
      if (part === 'front' || part === 'back') drawScene(x, tile[part], ...rect, [0, 0, 1, 1]);
      else { const c = WRAP_CROP[part] || WRAP_CROP.collar; if (c[0] === 'rs') drawScene(x, tile.rightSleeve, ...rect, c.slice(1)); else drawScene(x, tile.pano, ...rect, c); }
      return;
    }
    if (tile && tile.scene) { x.fillStyle = FALLBACK_BG; x.fillRect(0, 0, w, h); drawScene(x, tile, ...rect, crop); return; }
    fillPattern(x, w, h, tile, pxPerCm, ox, oy);
  }

  // Umlaufendes Motiv: EIN Rundum-Bild (linke Hälfte = vorne, rechte Hälfte = hinten; Stossstelle an der rechten
  // Seitennaht des Trägers, wo ohnehin eine Naht ist), danach Vorder- und
  // Rückseite einzeln nachschärfen. An den Seitennähten bleibt das Original, damit die Übergänge nahtlos bleiben.
  const WRAP_WORDS = /rund\s*um\b|rundherum|ringsum|um\s+den\s+(ganzen\s+)?(körper|oberkörper|bauch|rumpf)|um\s+das\s+(ganze\s+)?(t-?shirt|shirt)|ums\s+shirt|über\s+die\s+(rechte\s+|linke\s+)?schulter|von\s+vorne?\s+nach\s+hinten|von\s+hinten\s+nach\s+vorne?|umschling|schlingt\s+sich|windet\s+sich\s+um/i;
  async function makeWrap(api, plan) {
    // "Um den Körper" meint den Träger: nie einen Menschen malen lassen (auch beim lokalen Ersatz-Plan).
    const wrapText = plan.wrap.replace(/\b(um\s+den\s+(ganzen\s+)?(körper|oberkörper|bauch|rumpf))\b/gi, 'in grossen Schlingen über die ganze Shirtfläche').replace(/,?\s*die\s+arme\s+ausgelassen\w*/gi, '');
    const desc = wrapText + (plan.bg ? ` Background: ${plan.bg}.` : '') + ' No person, no human body, no skin, no arms.';
    const pano = await bitmapCanvas(await requestImage(api, 'oversize-wrap', desc, plan.style, null, '', '1536x1024'));
    const W = pano.width, H = pano.height, half = W / 2;
    const front = canvas(half, H), back = canvas(half, H);
    front.getContext('2d').drawImage(pano, 0, 0, half, H, 0, 0, half, H);
    back.getContext('2d').drawImage(pano, half, 0, half, H, 0, 0, half, H);
    // Ärmel rechts (Träger) liegt an der Stossstelle: rechter Rand der Rückseite + linker Rand der Vorderseite.
    const rs = canvas(Math.round(W * 0.16), H), rx = rs.getContext('2d'), e = Math.round(W * 0.08);
    rx.drawImage(pano, W - e, 0, e, H, 0, 0, e, H); rx.drawImage(pano, 0, 0, e, H, e, 0, e, H);
    const [f, b] = await Promise.all([refine(api, front, plan.style), refine(api, back, plan.style)]);
    return {wrap: true, pano, rightSleeve: rs, front: f, back: b};
  }
  async function bitmapCanvas(blob) {
    const bmp = await createImageBitmap(blob), c = canvas(bmp.width, bmp.height);
    c.getContext('2d').drawImage(bmp, 0, 0); bmp.close(); return c;
  }
  // Nachschärfen in 1024 x 1536. Misslingt es, bleibt die (vergrösserte) Originalfassung.
  async function refine(api, src, style) {
    const RW = 1024, RH = 1536, up = canvas(RW, RH), ux = up.getContext('2d');
    ux.imageSmoothingQuality = 'high'; ux.drawImage(src, 0, 0, RW, RH);
    try {
      const sharp = await bitmapCanvas(await requestImage(api, 'oversize-refine', 'refine', style, await toBlob(up), '', '1024x1536'));
      // Weiche Überblendung: aussen (Seitennähte) Original, innen nachgeschärft.
      const out = canvas(RW, RH), ox = out.getContext('2d'); ox.drawImage(up, 0, 0);
      const mask = canvas(RW, RH), mx = mask.getContext('2d'), g = mx.createLinearGradient(0, 0, RW, 0);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.07, 'rgba(0,0,0,1)'); g.addColorStop(0.93, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      mx.fillStyle = g; mx.fillRect(0, 0, RW, RH); mx.globalCompositeOperation = 'source-in'; mx.drawImage(sharp, 0, 0, RW, RH);
      ox.drawImage(mask, 0, 0);
      return out;
    } catch (e) { return up; }
  }
  // Ausschnitte aus dem Rundum-Bild für Ärmel (Schulterbereich an den Seitennähten) und Kragen.
  // Anteile am Rundum-Bild; Einträge mit "rs" beziehen sich auf den zusammengesetzten rechten Ärmel (hintere | vordere Hälfte).
  const WRAP_CROP = {sleeveR: ['rs', 0, 0, 1, 0.3], sleeveL: [0.42, 0, 0.16, 0.3], collar: [0, 0, 0.5, 0.05],
    // Vorschau: In der Vorderansicht sieht man die vordere Hälfte des Ärmels, in der Rückansicht die hintere.
    'sleeveR:front': ['rs', 0.5, 0, 0.5, 0.3], 'sleeveR:back': ['rs', 0, 0, 0.5, 0.3], 'sleeveL:front': [0.42, 0, 0.08, 0.3], 'sleeveL:back': [0.5, 0, 0.08, 0.3]};

  // ------------------------------------------------------------------ 3. Flache Teile (Druck)
  function fillPattern(x, w, h, tile, pxPerCm, ox = 0, oy = 0) {
    x.fillStyle = FALLBACK_BG; x.fillRect(0, 0, w, h);
    if (!tile) return;
    const size = Math.max(8, Math.round((tile.tileCm || TILE_CM) * pxPerCm)), t = canvas(size, size);
    t.getContext('2d').drawImage(tile, 0, 0, size, size);
    const pat = x.createPattern(t, 'repeat');
    pat.setTransform(new DOMMatrix().translate(ox, oy));
    x.fillStyle = pat; x.fillRect(0, 0, w, h);
  }
  // Motiv proportional in eine Box (Breite bw, Höhe bh) einpassen, Mittelpunkt (cx, cy).
  function drawMotif(x, motif, cx, cy, bw, bh, angle = 0) {
    if (!motif) return;
    const s = Math.min(bw / motif.width, bh / motif.height), w = motif.width * s, h = motif.height * s;
    x.save(); x.translate(cx, cy); if (angle) x.rotate(angle);
    x.imageSmoothingQuality = 'high'; x.drawImage(motif, -w / 2, -h / 2, w, h); x.restore();
  }
  async function piece(kind, tile, motif, size = '', part = kind) {
    const [wc, hc] = PIECES[kind], c = canvas(wc * PX_CM, hc * PX_CM), x = c.getContext('2d');
    fillBg(x, c.width, c.height, tile, PX_CM, c.width / 2, c.height / 2, [0, 0, c.width, c.height], SCENE_CROP[part] || SCENE_CROP.body, part);
    if (motif) { const [fw, fh, fy] = SIZES[kind][size] || SIZES[kind]['']; drawMotif(x, motif, c.width / 2, c.height * fy, c.width * fw, c.height * fh); }
    const blob = await toBlob(c); c.width = c.height = 1; return blob;
  }

  // ------------------------------------------------------------------ 4. Fotorealistische Kundenvorschau
  let templateData = null;
  async function template() {
    if (templateData) return templateData;
    const bmp = await loadImage(TEMPLATE), W = bmp.width, H = bmp.height;
    const c = canvas(W, H), x = c.getContext('2d', {willReadFrequently: true}); x.drawImage(bmp, 0, 0); bmp.close();
    const src = x.getImageData(0, 0, W, H), d = src.data, n = W * H;
    // Shirt-Maske: vom Bildrand aus erreichbares Grau = Hintergrund.
    const br = d[0], bg = d[1], bb = d[2];
    const isBg = i => { const a = d[i * 4] - br, e = d[i * 4 + 1] - bg, f = d[i * 4 + 2] - bb; return a * a + e * e + f * f < 900; };
    const bgMask = new Uint8Array(n), st = [];
    const push = i => { if (!bgMask[i] && isBg(i)) { bgMask[i] = 1; st.push(i); } };
    for (let i = 0; i < W; i++) { push(i); push((H - 1) * W + i); }
    for (let i = 0; i < H; i++) { push(i * W); push(i * W + W - 1); }
    while (st.length) { const i = st.pop(), px = i % W; if (px > 0) push(i - 1); if (px < W - 1) push(i + 1); if (i >= W) push(i - W); if (i < n - W) push(i + W); }
    // Weiche Kante: Deckkraft aus Helligkeitsabstand zum Grau, nur am Rand.
    const lum = new Float32Array(n), alpha = new Float32Array(n), bgL = (br + bg + bb) / 3;
    for (let i = 0; i < n; i++) lum[i] = (d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114);
    for (let i = 0; i < n; i++) {
      if (!bgMask[i]) { alpha[i] = 1; continue; }
      const px = i % W; const nb = (px > 0 && !bgMask[i - 1]) || (px < W - 1 && !bgMask[i + 1]) || (i >= W && !bgMask[i - W]) || (i < n - W && !bgMask[i + W]);
      alpha[i] = nb ? Math.max(0, Math.min(1, (lum[i] - bgL) / Math.max(20, 235 - bgL))) : 0;
    }
    // Referenzhelligkeit des weissen Stoffs (helle Stellen = volle Druckfarbe).
    const hist = new Uint32Array(256); let cnt = 0;
    for (let i = 0; i < n; i++) if (alpha[i] === 1) { hist[lum[i] | 0]++; cnt++; }
    let acc = 0, ref = 245; for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc > cnt * 0.04) { ref = v; break; } }
    let acc2 = 0, med = 225; for (let v = 255; v >= 0; v--) { acc2 += hist[v]; if (acc2 > cnt * 0.5) { med = v; break; } }
    // Leicht geglättete Helligkeit für Verschiebung (Stoff folgt den Falten).
    const blur = boxBlur(lum, W, H, 3), blur2 = boxBlur(blur, W, H, 3);
    // Bereiche: 1 vorne Körper, 2 vorne Ärmel Bild-links, 3 vorne Ärmel Bild-rechts, 4 hinten Körper, 5/6 hinten Ärmel.
    const region = new Uint8Array(n);
    for (let y = 0; y < H; y++) {
      const inSleeveRows = y > SEAM_TOP && y < SEAM_BOTTOM;
      const fl = lerpSeam(SEAMS.frontL, y), fr = lerpSeam(SEAMS.frontR, y), bl = lerpSeam(SEAMS.backL, y), brr = lerpSeam(SEAMS.backR, y);
      for (let px = 0; px < W; px++) {
        const i = y * W + px; if (!alpha[i]) continue;
        if (px < W / 2) region[i] = inSleeveRows && px < fl ? 2 : inSleeveRows && px > fr ? 3 : 1;
        else region[i] = inSleeveRows && px < bl ? 5 : inSleeveRows && px > brr ? 6 : 4;
      }
    }
    // Geometrie je Bereich: Schwerpunkt und Hauptachse (für die Ärmel).
    const geo = {};
    for (let r = 1; r <= 6; r++) geo[r] = {n: 0, sx: 0, sy: 0, sxx: 0, syy: 0, sxy: 0, x0: W, x1: 0, y0: H, y1: 0};
    for (let i = 0; i < n; i++) { const r = region[i]; if (!r) continue; const g = geo[r], px = i % W, y = i / W | 0; g.n++; g.sx += px; g.sy += y; g.sxx += px * px; g.syy += y * y; g.sxy += px * y; g.x0 = Math.min(g.x0, px); g.x1 = Math.max(g.x1, px); g.y0 = Math.min(g.y0, y); g.y1 = Math.max(g.y1, y); }
    for (const g of Object.values(geo)) {
      g.cx = g.sx / g.n; g.cy = g.sy / g.n;
      const a = g.sxx / g.n - g.cx * g.cx, b = g.sxy / g.n - g.cx * g.cy, e = g.syy / g.n - g.cy * g.cy;
      let ang = 0.5 * Math.atan2(2 * b, a - e);            // Winkel der Hauptachse zur x-Achse
      // Ärmel-"unten" = Hauptachse Richtung Bündchen (nach unten zeigend); Motiv steht senkrecht dazu.
      let dx = Math.cos(ang), dy = Math.sin(ang); if (dy < 0) { dx = -dx; dy = -dy; }
      g.down = Math.atan2(dy, dx) - Math.PI / 2;
    }
    // Massstab Stoff -> Foto: Körperbreite an der Naht entspricht der Breite des flachen Körperteils.
    const scaleFront = (lerpSeam(SEAMS.frontR, 480) - lerpSeam(SEAMS.frontL, 480)) / PIECES.body[0];
    const scaleBack = (lerpSeam(SEAMS.backR, 480) - lerpSeam(SEAMS.backL, 480)) / PIECES.body[0];
    templateData = {W, H, src, lum, alpha, ref, med, blur: blur2, region, geo, scale: {front: scaleFront, back: scaleBack}};
    return templateData;
  }
  function boxBlur(a, W, H, r) {
    const t = new Float32Array(a.length), o = new Float32Array(a.length), k = 2 * r + 1;
    for (let y = 0; y < H; y++) { let s = 0; const row = y * W; for (let x = -r; x <= r; x++) s += a[row + Math.min(W - 1, Math.max(0, x))];
      for (let x = 0; x < W; x++) { t[row + x] = s / k; s += a[row + Math.min(W - 1, x + r + 1)] - a[row + Math.max(0, x - r)]; } }
    for (let x = 0; x < W; x++) { let s = 0; for (let y = -r; y <= r; y++) s += t[Math.min(H - 1, Math.max(0, y)) * W + x];
      for (let y = 0; y < H; y++) { o[y * W + x] = s / k; s += t[Math.min(H - 1, y + r + 1) * W + x] - t[Math.max(0, y - r) * W + x]; } }
    return o;
  }

  async function mockup(tile, motifs, sz = {}) {
    const T = await template(), {W, H} = T;
    // Pro Bereich eine Lage zeichnen: Muster im gleichen Massstab wie im Druck + Motiv in gleicher Lage.
    const layer = canvas(W, H), lx = layer.getContext('2d', {willReadFrequently: true});
    const design = new Uint8ClampedArray(W * H * 4);
    const draw = (r, fn) => {
      lx.setTransform(1, 0, 0, 1, 0, 0); lx.clearRect(0, 0, W, H); fn();
      const d = lx.getImageData(0, 0, W, H).data;
      for (let i = 0; i < W * H; i++) if (T.region[i] === r) { const j = i * 4; design[j] = d[j]; design[j + 1] = d[j + 1]; design[j + 2] = d[j + 2]; design[j + 3] = 255; }
    };
    for (const [view, body, sl, sr] of [['front', 1, 2, 3], ['back', 4, 5, 6]]) {
      const s = T.scale[view];
      const left = view === 'front' ? lerpSeam(SEAMS.frontL, 480) : lerpSeam(SEAMS.backL, 480);
      const right = view === 'front' ? lerpSeam(SEAMS.frontR, 480) : lerpSeam(SEAMS.backR, 480);
      // Körper: Motiv sitzt wie im Druck in der Mitte des Teils – hier in der Mitte der sichtbaren Vorder-/Rückseite
      // (Schulterlinie bis Saum). Massstab über die Breite (Naht zu Naht = Breite des flachen Teils).
      // Motiv in denselben Anteilen wie auf dem flachen Teil: Breite Naht zu Naht, Höhe Schulterlinie bis Saum.
      const bodyCx = (left + right) / 2, bodyH = T.geo[body].y1 - NECK_Y, bodyCy = NECK_Y + bodyH / 2;
      const [fw, fh, fy] = SIZES.body[sz[view] || ''] || SIZES.body[''];
      draw(body, () => {
        const g = T.geo[body];
        fillBg(lx, W, H, tile, s, bodyCx, bodyCy, [g.x0, g.y0, g.x1 - g.x0 + 1, g.y1 - g.y0 + 1], SCENE_CROP.body, view);
        const m = motifs[view];
        if (m) drawMotif(lx, m, bodyCx, NECK_Y + bodyH * fy, (right - left) * fw, bodyH * fh);
      });
      // Ärmel: Bild-links ist vorne der rechte Ärmel des Trägers, hinten der linke.
      const sleeves = view === 'front' ? [[sl, 'sleeveR'], [sr, 'sleeveL']] : [[sl, 'sleeveL'], [sr, 'sleeveR']];
      for (const [r, key] of sleeves) {
        const gr = T.geo[r];
        draw(r, () => {
          fillBg(lx, W, H, tile, s, gr.cx, gr.cy, [gr.x0, gr.y0, gr.x1 - gr.x0 + 1, gr.y1 - gr.y0 + 1], SCENE_CROP[key], key + ':' + view);
          // Ärmelmotiv sitzt im Druck mittig auf dem Ärmel (Aussenseite des Arms) und wird in der Vorderansicht gezeigt.
          const m = view === 'front' ? motifs[key] : null;
          // In der Vorschau ist nur ein schmaler Teil des Ärmels sichtbar: Motiv so einpassen, dass es ganz auf der sichtbaren Fläche bleibt.
          const k = {klein: 0.6, mittel: 0.8, gross: 1.15, voll: 1.35}[sz[key]] || 1;
          if (m) drawMotif(lx, m, gr.cx, gr.cy, Math.min(PIECES.sleeve[0] * s * MOTIF_BOX.sleeve[0] * k, (gr.x1 - gr.x0) * 0.62 * Math.min(k, 1.25)), Math.min(PIECES.sleeve[1] * s * MOTIF_BOX.sleeve[1] * k, (gr.y1 - gr.y0) * 0.45 * Math.min(k, 1.6)), gr.down);
        });
      }
    }
    layer.width = layer.height = 1;
    // Zusammensetzen: Druck folgt den Falten (kleine Verschiebung) und übernimmt Licht/Schatten des Fotos.
    const out = canvas(W, H), ox = out.getContext('2d'), res = ox.createImageData(W, H), o = res.data, s = T.src.data;
    const K = 1.4, bgL = (s[0] + s[1] + s[2]) / 3;
    const sample = (fx, fy, ch, r) => {
      const x0 = Math.max(0, Math.min(W - 2, Math.floor(fx))), y0 = Math.max(0, Math.min(H - 2, Math.floor(fy))), tx = fx - x0, ty = fy - y0;
      let v = 0, wsum = 0;
      for (const [xx, yy, ww] of [[x0, y0, (1 - tx) * (1 - ty)], [x0 + 1, y0, tx * (1 - ty)], [x0, y0 + 1, (1 - tx) * ty], [x0 + 1, y0 + 1, tx * ty]]) {
        const q = yy * W + xx; if (T.region[q] !== r || !ww) continue; v += design[q * 4 + ch] * ww; wsum += ww;
      }
      return wsum ? v / wsum : -1;
    };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x, j = i * 4, a = T.alpha[i], r = T.region[i];
      if (!a) { o[j] = s[j]; o[j + 1] = s[j + 1]; o[j + 2] = s[j + 2]; o[j + 3] = 255; continue; }
      const gx = (T.blur[y * W + Math.min(W - 1, x + 1)] - T.blur[y * W + Math.max(0, x - 1)]) / 2;
      const gy = (T.blur[Math.min(H - 1, y + 1) * W + x] - T.blur[Math.max(0, y - 1) * W + x]) / 2;
      const fx = x + Math.max(-3, Math.min(3, gx * K)), fy = y + Math.max(-3, Math.min(3, gy * K));
      // Helligkeit des Stoffs ohne den grauen Rand-Anteil -> Licht und Falten des Fotos.
      const l = a < 1 ? Math.max(0, (T.lum[i] - (1 - a) * bgL) / a) : T.lum[i];
      const rel = Math.min(1.06, l / T.ref), shade = Math.pow(rel, 1.35), hl = Math.max(0, l - T.ref) * 0.4;
      // Dunkle Drucke: Falten zusätzlich als weiches Licht sichtbar machen (sonst wirkt dunkler Stoff flach).
      const fold = (l / T.med - 1) * 70;
      for (let ch = 0; ch < 3; ch++) {
        let dv = sample(fx, fy, ch, r); if (dv < 0) dv = design[j + ch];
        const v = dv * shade + hl + fold * (1 - dv / 255);
        o[j + ch] = s[j + ch] * (1 - a) + v * a;
      }
      o[j + 3] = 255;
    }
    ox.putImageData(res, 0, 0);
    const blob = await toBlob(out); out.width = out.height = 1; return blob;
  }

  // ------------------------------------------------------------------ Hauptfunktion
  async function generate(api, wish, photo, old) {
    const info = readWish(wish);
    const prevState = old ? cache.get(old) : null;
    const plan = await makePlan(api, info, prevState?.plan || null, !!photo);
    // Eigenes Foto ohne Motivangabe vorne: Foto wird zum Vorderseiten-Motiv.
    if (photo && !plan.front) plan.front = 'das Hauptmotiv aus dem mitgelieferten Foto, originalgetreu';

    plan.size = plan.size || {};
    // Grösse aus dem Wunschtext als Absicherung, falls der Plan keine Grösse liefert.
    const local = localPlan({...info, changes: info.changes}, null).size || {};
    for (const k of ['front', 'back', 'sleeveL', 'sleeveR']) if (!plan.size[k] && local[k]) plan.size[k] = local[k];
    const sz = plan.size, tall = k => (k === 'front' || k === 'back') && sz[k] === 'voll';
    const same = k => prevState && prevState.plan[k] === plan[k] && prevState.plan.style === plan.style && (prevState.plan.size?.[k] === 'voll') === (sz[k] === 'voll');
    const jobs = {};
    plan.bgKind = plan.bg ? bgKindOf(plan.bg, plan.bgKind) : '';
    // Ersatz-Erkennung, falls der Plan kein umlaufendes Motiv liefert, der Wunsch es aber klar verlangt.
    if (!plan.wrap && WRAP_WORDS.test([info.base, ...info.changes].join(' '))) {
      plan.wrap = [info.base, ...info.changes].join('. ');
    }
    if (plan.wrap) { plan.front = ''; plan.back = ''; }
    const sameWrap = prevState && prevState.plan.wrap && prevState.plan.wrap === plan.wrap && prevState.plan.bg === plan.bg && prevState.plan.style === plan.style;
    jobs.tile = plan.wrap ? (sameWrap ? Promise.resolve(prevState.tile) : makeWrap(api, plan)) : plan.bg ? (prevState && prevState.plan.bg === plan.bg && prevState.plan.bgKind === plan.bgKind && prevState.plan.style === plan.style ? Promise.resolve(prevState.tile) : (plan.bgKind === 'szene' ? makeScene(api, plan.bg, plan.style) : makeTile(api, plan.bg, plan.style, plan.bgKind))) : Promise.resolve(null);
    const motifJob = (k, ref) => !plan[k] ? Promise.resolve(null) : same(k) ? Promise.resolve(prevState.motifs[k]) : makeMotif(api, plan[k], plan.style, ref, tall(k));
    jobs.front = motifJob('front', photo || null);
    jobs.back = motifJob('back', null);
    jobs.sleeveL = motifJob('sleeveL', null);
    // Gleiches Ärmelmotiv nur einmal erzeugen und auf beiden Ärmeln verwenden (nie gespiegelt).
    jobs.sleeveR = plan.sleeveR && plan.sleeveR === plan.sleeveL ? jobs.sleeveL : motifJob('sleeveR', null);
    const keys = Object.keys(jobs), done = await Promise.all(keys.map(k => jobs[k]));
    const r = Object.fromEntries(keys.map((k, i) => [k, done[i]]));
    const motifs = {front: r.front, back: r.back, sleeveL: r.sleeveL, sleeveR: r.sleeveR};

    const parts = {
      front: await piece('body', r.tile, motifs.front, sz.front, 'front'),
      back: await piece('body', r.tile, motifs.back, sz.back, 'back'),
      sleeveL: await piece('sleeve', r.tile, motifs.sleeveL, sz.sleeveL, 'sleeveL'),
      sleeveR: await piece('sleeve', r.tile, motifs.sleeveR, sz.sleeveR, 'sleeveR'),
      bg: await piece('collar', r.tile, null, '', 'collar')
    };
    const preview = await mockup(r.tile, motifs, sz);
    cache.set(parts, {plan, tile: r.tile, motifs});
    return {parts, preview, plan};
  }

  return {generate, version: VERSION, _test: {readWish, localPlan, localSplit}};
})();
