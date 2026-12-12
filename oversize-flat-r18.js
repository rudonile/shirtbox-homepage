// ShirtBOX R18 (12.12.2026) – Nachfolger von oversize-flat.js (R17c). Wird von designhilfe.html geladen (oversize-flat-r18.js).
// Entwurf (1 KI-Bild auf der 3D-Vorlage) wie bisher. NEU: Die Druckteile (Vorder-/Rückenteil, Ärmel, Kragen) werden ohne KI
// direkt aus dem Kundenbild berechnet – über die 3D-Modelle, aus denen die Vorlagen gerendert sind (Abschnitt "R18" unten).
// Die Datei oversize-flat.js (R17c) bleibt unverändert als Sicherung im Projekt.
//
// ShirtBOX R15.1 – Oversize-Designer (nur Oversize T-Shirt; alle anderen Modelle nutzen diese Datei nicht).
// R15: 3D-Ansicht (oversize-3d.js) aus denselben Druckteilen. R15.1: KI malt daraus das Kundenbild (3D per Knopf).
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
// 4. Kundenvorschau (R15): Die fertigen Druckteile werden per UV-Mapping auf das 3D-Oversize-Modell gelegt
//    (oversize-3d.js). Nur ohne WebGL2 wird wie in R14 auf das leere Oversize-Foto gelegt. Der Kunde sieht nie ein Schnittmuster.
//
// Öffentliche Schnittstelle unverändert: OversizeFlat.generate(api, wunsch, foto, bisherigeTeile) -> {parts, preview}
window.OversizeFlat = (() => {
  'use strict';
  const VERSION = 'r18b';
  const TEMPLATE = 'anleitung/oversize-vorlage-3x2.jpg?v=20261116';
  const TIMEOUT = 195000;

  // Flache Teile in cm (Grundgrösse M des Test-Schnitts in schnittmuster-daten.js) und Auflösung der Teile.
  const PX_CM = 32;
  const PIECES = {body: [64, 76], sleeve: [50, 38], collar: [55, 7]};
  // Motivfläche als Anteil des Teils (Breite, Höhe) – lässt Abstand zu Nähten, Armloch und Kante.
  const MOTIF_BOX = {body: [0.80, 0.86], sleeve: [0.50, 0.60]};   // R15.1: Hauptmotiv gross wie Premium-Shirt-Art
  const TILE_CM = 38;          // Kantenlänge einer Musterkachel auf dem Stoff (R15.1: grösser = grosse Pinselhiebe)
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

  // R15.1: Standard ist jetzt eine hochwertige, kräftig gezeichnete Illustration (wie Premium-Shirt-Art).
  // Fotorealistisch nur, wenn der Kunde es wünscht (Stil-Knopf "realistisch" oder Wörter wie "fotorealistisch", "wie ein Foto").
  const ILLU = 'Premium T-shirt print artwork: highly detailed professional digital illustration, thick bold dark outline around the entire silhouette and clean dark inner contour lines (comic-realism / tattoo-flash look), rich painterly shading with fine hand-drawn texture detail (skin folds, wrinkles, fur), vivid saturated colors, strong contrast, crisp edges, natural correct anatomy and proportions, powerful presence. Not a photograph, not childish, not clip art, not flat vector.';
  const STYLE_TEXT = {
    '': ILLU,
    realistisch: 'Photorealistic and true to life, like a high-end professional photograph (explicitly requested by the customer). NOT a cartoon or drawing.',
    comic: 'Comic / cartoon style with bold black outlines and bright flat colors (explicitly requested by the customer).',
    modern: 'Modern graphic look with clean shapes and strong color gradients. ' + ILLU,
    retro: 'Retro vintage look (70s–90s), warm slightly faded colors. ' + ILLU,
    sportlich: 'Sporty, energetic look with dynamic motion. ' + ILLU,
    minimal: 'Minimal, clean look with few colors; subject stays clear and high quality.',
    graffiti: 'Urban graffiti / street-art look with spray-paint effects (explicitly requested by the customer).',
    elegant: 'Elegant premium look with refined colors. ' + ILLU,
    kunde: 'Use exactly the drawing or illustration style the customer describes in the subject text (explicitly requested), in high quality.'
  };
  // R15.1: Muster wie Premium-Shirt-Art: wenige grosse, schwungvolle Pinselhiebe, viel Grundfarbe dazwischen.
  const BG_STYLE = 'Bold, large-scale, high-quality textile print artwork exactly as described (e.g. real-looking clouds stay clouds, brush strokes stay brush strokes); elements generously sized, NOT tiny, NOT dense, NOT a cheap regular stripe, dash or dot grid.';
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
        const area = areaOf(p) || '', motif = stripArea(p, area);
        if (!motif) continue;
        const keys = area === 'sleeves' ? ['sleeveL', 'sleeveR'] : [area || 'none'];
        keys.forEach(k => { out[k] = out[k] ? out[k] + ', ' + motif : motif; });
      }
    }
    return out;
  }
  function localPlan(info, prev) {
    const plan = prev ? {...prev} : {bg: '', front: '', back: '', sleeveL: '', sleeveR: '', style: ''};
    const apply = (text, first) => {
      const s = localSplit(text);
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
    if (/\b(foto ?realistisch\w*|photo ?realistic|realistisch\w*|realistic|naturgetreu|lebensecht|wie ein foto|echtes foto|fotografie|photograph\w*)\b/i.test([info.base, ...info.changes].join(' '))) return 'realistisch';   // nur Kundentext zählt
    if (CARTOON_WORDS.test(all)) return 'kunde';
    return '';
  }

  async function makePlan(api, info, prev, hasPhoto) {
    const fd = new FormData();
    fd.set('mode', 'oversize-plan');
    fd.set('prompt', JSON.stringify({wunsch: info.base, aenderungen: info.changes, bisheriger_plan: prev || null, eigenes_foto: !!hasPhoto, stil_knopf: info.style || ''}));
    try {
      const r = await genFetch(api, fd, 60000);
      const j = await r.json().catch(() => ({}));
      const p = j.plan;
      if (r.ok && p && typeof p === 'object') {
        const plan = {bg: clean(p.hintergrund), front: clean(p.vorne), back: clean(p.hinten), sleeveL: clean(p.aermel_links), sleeveR: clean(p.aermel_rechts), style: clean(p.stil)};
        if (plan.front || plan.back || plan.sleeveL || plan.sleeveR || plan.bg || hasPhoto) { plan.style = styleKey(info, plan); plan.source = 'ki'; return plan; }
      }
    } catch (e) { /* Ersatz unten */ }
    // Ersatz: einfacher Zerleger. Bei Änderungen nur die neueste Änderung auf den bisherigen Plan anwenden.
    const plan = prev ? localPlan({...info, changes: info.changes.slice(-1)}, prev) : localPlan(info, null);
    plan.source = 'lokal';
    return plan;
  }

  // ------------------------------------------------------------------ 2. Bilder anfordern
  // R15.1: Bei "ausgelastet" (OpenAI-Limit Bilder pro Minute) kurz warten und bis zu 3x neu versuchen,
  // statt dem Kunden einen Fehler zu zeigen. Antwort wird erst nach Prüfung gelesen (Body nur einmal lesbar).
  async function genFetch(api, fd, timeout = TIMEOUT) {
    for (let attempt = 0; ; attempt++) {
      const r = await fetch(api + '/generate', {method: 'POST', body: fd, signal: AbortSignal.timeout(timeout)});
      if (r.ok || attempt >= 3 || ![429, 503].includes(r.status)) return r;
      const t = await r.clone().text().catch(() => '');
      if (!/ausgelastet|überlastet|rate|429/i.test(t)) return r;
      await new Promise(res => setTimeout(res, [15000, 30000, 45000][attempt]));
    }
  }
  async function requestImage(api, mode, prompt, style, image, rawStyle) {
    const fd = new FormData();
    const styleText = rawStyle != null ? rawStyle : mode === 'oversize-bg' ? (style ? STYLE_TEXT[style] || '' : BG_STYLE) : (STYLE_TEXT[style] ?? STYLE_TEXT['']);
    fd.set('mode', mode); fd.set('prompt', prompt.slice(0, 1500)); fd.set('style', styleText);
    if (image) fd.set('image', image, 'referenz.' + (image.type === 'image/png' ? 'png' : 'jpg'));
    const r = await genFetch(api, fd);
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
      // R15.1: Hintergrund auch dann ganz entfernen, wenn die KI einen weichen Verlauf oder Lichtschein ("Glow")
      // um das Motiv malt. Ein Pixel gehört zum Hintergrund, wenn er der Randfarbe ähnlich ist ODER nur ganz sanft
      // vom benachbarten Hintergrund-Pixel abweicht (Verlauf) und dabei nicht zu weit von der Randfarbe entfernt ist.
      // Echte Motivkanten sind deutlich härter und stoppen die Füllung.
      const dRef = i => { const a = d[i * 4] - r, e = d[i * 4 + 1] - g, f = d[i * 4 + 2] - b; return a * a + e * e + f * f; };
      const dNb = (i, j) => { const a = d[i * 4] - d[j * 4], e = d[i * 4 + 1] - d[j * 4 + 1], f = d[i * 4 + 2] - d[j * 4 + 2]; return a * a + e * e + f * f; };
      const seen = new Uint8Array(n), st = [];
      const push = (j, from) => {
        if (seen[j]) return;
        const ref = dRef(j);
        if (ref < 1600 || (from >= 0 && ref < 12100 && dNb(j, from) < 90)) { seen[j] = 1; st.push(j); }
      };
      border.forEach(i => push(i, -1));
      while (st.length) { const i = st.pop(), px = i % w; if (px > 0) push(i - 1, i); if (px < w - 1) push(i + 1, i); if (i >= w) push(i - w, i); if (i < n - w) push(i + w, i); }
      // Sicherung: Würde fast das ganze Bild entfernt (helles Motiv auf hellem Grund), wie bisher nur die Randfarbe nehmen.
      let removed = 0; for (let i = 0; i < n; i++) removed += seen[i];
      if (removed > n * 0.97) { seen.fill(0); st.length = 0; const push0 = j => { if (!seen[j] && dRef(j) < 1600) { seen[j] = 1; st.push(j); } }; border.forEach(push0);
        while (st.length) { const i = st.pop(), px = i % w; if (px > 0) push0(i - 1); if (px < w - 1) push0(i + 1); if (i >= w) push0(i - w); if (i < n - w) push0(i + w); } }
      for (let i = 0; i < n; i++) if (seen[i]) d[i * 4 + 3] = 0;
      // Saubere Kante ohne hellen Saum: Randpixel, die noch nach Hintergrund aussehen, werden entfernt,
      // die übrigen Randpixel bekommen eine leichte Kantenglättung.
      const edge = [];
      for (let y = 1; y < h - 1; y++) for (let px = 1; px < w - 1; px++) {
        const i = y * w + px; if (seen[i]) continue;
        if (seen[i - 1] || seen[i + 1] || seen[i - w] || seen[i + w]) edge.push(i);
      }
      for (const i of edge) { if (dRef(i) < 4900) d[i * 4 + 3] = 0; else d[i * 4 + 3] = Math.min(d[i * 4 + 3], 190); }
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

  const MOTIF_RULES = 'Exactly ONE single subject, shown complete and fully visible (nothing cut off at any image edge), centered with generous empty space on all four sides, upright, not mirrored. Isolated on a fully transparent background (if transparency is not possible: plain pure white background). No ground, no cast shadow, no scenery, no frame, no border, no text, no logo, no watermark, no second subject, no copies, no reflections. Colors exactly as requested, applied to the subject itself (e.g. a red elephant has red skin), with correct natural anatomy.';
  async function makeMotif(api, desc, style, photo) {
    const prompt = `Subject: ${desc}. ${MOTIF_RULES}`;
    let last;
    for (let attempt = 0; attempt < 2; attempt++) {
      const blob = await requestImage(api, 'oversize-motif', attempt ? prompt + ' Leave a wide empty margin around the whole subject.' : prompt, style, photo);
      last = await cutout(blob);
      if (!last.cropped) return last.canvas;
    }
    return last.canvas;
  }

  // Musterkachel: Kanten werden nahtlos gemacht (Versatz-Überblendung), damit beim Wiederholen keine Linien entstehen.
  // R15.1: Der Bild-Worker liefert Kacheln teils DURCHSICHTIG (Grundfarbe fehlt) – daraus wurde bisher Schwarz
  // (Test 06.12.2026: "gelb mit roten Strichen" wurde rot-schwarz gedruckt). Darum: deckende Fläche verlangen,
  // bei Bedarf einmal neu anfordern, und notfalls die Grundfarbe aus dem Wunsch darunterlegen (nie Schwarz).
  const OPAQUE = ' WICHTIG: Die GESAMTE quadratische Fläche ist vollständig deckend bemalt, keine transparenten Stellen. Die Grundfarbe füllt jeden Pixel zwischen den Mustern. Fully opaque image, solid colored background, no transparency.';
  const BASE_COLORS = [[/gelb|yellow/i, '#f7d21e'], [/orange/i, '#f28c1e'], [/rot|red/i, '#d62828'], [/rosa|pink/i, '#f2a0c0'], [/lila|violett|purple/i, '#7b3fa0'],
    [/hellblau|light blue/i, '#8cc8f0'], [/dunkelblau|navy/i, '#1b2a5c'], [/blau|blue/i, '#1f5fbf'], [/türkis|turquoise/i, '#20b2aa'], [/hellgrün/i, '#8fd16a'],
    [/grün|green/i, '#2e8b3e'], [/braun|brown/i, '#7a4a26'], [/beige|sand/i, '#e8d9b5'], [/grau|gray|grey/i, '#8a8a8a'], [/schwarz|black/i, '#111111'], [/weiss|weiß|white/i, '#ffffff']];
  function baseColor(desc) {
    const t = String(desc || ''), m = t.match(/(\S+)\s+(grund|hintergrund|untergrund|basis|shirt)|(grund|hintergrund|grundfarbe)\s*:?\s*(\S+)/i);
    const hit = s => (BASE_COLORS.find(([re]) => re.test(s)) || [])[1];
    return (m && hit(m[0])) || hit(t.split(/\bmit\b|\bwith\b/i)[0]) || '#ffffff';
  }
  const clearShare = (x, N) => { const d = x.getImageData(0, 0, N, N).data; let c = 0, k = 0; for (let i = 3; i < d.length; i += 4 * 17) { k++; if (d[i] < 200) c++; } return c / k; };
  async function makeTile(api, desc, style) {
    const N = 1024, a = canvas(N, N), ax = a.getContext('2d', {willReadFrequently: true});
    let blob = await requestImage(api, 'oversize-bg', desc + OPAQUE, style), bmp = await createImageBitmap(blob);
    ax.clearRect(0, 0, N, N); ax.drawImage(bmp, 0, 0, N, N); bmp.close();
    if (clearShare(ax, N) > 0.03) {
      try { blob = await requestImage(api, 'oversize-bg', desc + OPAQUE + ' Kein Alphakanal.', style); bmp = await createImageBitmap(blob); ax.clearRect(0, 0, N, N); ax.drawImage(bmp, 0, 0, N, N); bmp.close(); } catch (e) { /* unten absichern */ }
    }
    if (clearShare(ax, N) > 0.03) {   // immer noch durchsichtig: Grundfarbe darunterlegen
      const top = canvas(N, N); top.getContext('2d').drawImage(a, 0, 0);
      ax.globalCompositeOperation = 'copy'; ax.fillStyle = baseColor(desc); ax.fillRect(0, 0, N, N);
      ax.globalCompositeOperation = 'source-over'; ax.drawImage(top, 0, 0); top.width = top.height = 1;
    }
    const A = ax.getImageData(0, 0, N, N);
    let diff = 0;
    for (let i = 0; i < N; i++) for (let ch = 0; ch < 3; ch++) diff += Math.abs(A.data[(i * N) * 4 + ch] - A.data[(i * N + N - 1) * 4 + ch]) + Math.abs(A.data[i * 4 + ch] - A.data[((N - 1) * N + i) * 4 + ch]);
    if (diff / (N * 6) < 10) return a;
    const B = canvas(N, N), bx = B.getContext('2d', {willReadFrequently: true}), H = N / 2;
    bx.drawImage(a, -H, -H); bx.drawImage(a, H, -H); bx.drawImage(a, -H, H); bx.drawImage(a, H, H);
    const Bd = bx.getImageData(0, 0, N, N).data, o = ax.createImageData(N, N), band = N * 0.14;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const e = Math.min(x, y, N - 1 - x, N - 1 - y), t = Math.min(1, e / band), wgt = t * t * (3 - 2 * t), i = (y * N + x) * 4;
      for (let ch = 0; ch < 3; ch++) o.data[i + ch] = A.data[i + ch] * wgt + Bd[i + ch] * (1 - wgt);
      o.data[i + 3] = 255;
    }
    ax.putImageData(o, 0, 0);
    return a;
  }

  // ------------------------------------------------------------------ 3. Flache Teile (Druck)
  function fillPattern(x, w, h, tile, pxPerCm, ox = 0, oy = 0) {
    x.fillStyle = FALLBACK_BG; x.fillRect(0, 0, w, h);
    if (!tile) return;
    // R17c: Kachel aus dem Druckteil kennt ihre echte Breite in cm (tileCm); sonst wie bisher TILE_CM
    const size = Math.max(8, Math.round((tile.tileCm || TILE_CM * (tile.tileScale || 1)) * pxPerCm)), hs = Math.max(8, Math.round(size * tile.height / tile.width)), t = canvas(size, hs);
    t.getContext('2d').drawImage(tile, 0, 0, size, hs);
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
  async function piece(kind, tile, motif) {
    const [wc, hc] = PIECES[kind], c = canvas(wc * PX_CM, hc * PX_CM), x = c.getContext('2d');
    fillPattern(x, c.width, c.height, tile, PX_CM, c.width / 2, c.height / 2);
    if (motif) { const [fw, fh] = MOTIF_BOX[kind]; drawMotif(x, motif, c.width / 2, c.height / 2, c.width * fw, c.height * fh); }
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
    templateData = {W, H, src, lum, alpha, ref, blur: blur2, region, geo, scale: {front: scaleFront, back: scaleBack}};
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

  async function mockup(tile, motifs) {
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
      const bodyCx = (left + right) / 2, bodyCy = (NECK_Y + T.geo[body].y1) / 2;
      draw(body, () => {
        fillPattern(lx, W, H, tile, s, bodyCx, bodyCy);
        const m = motifs[view];
        if (m) drawMotif(lx, m, bodyCx, bodyCy, PIECES.body[0] * s * MOTIF_BOX.body[0], PIECES.body[1] * s * MOTIF_BOX.body[1]);
      });
      // Ärmel: Bild-links ist vorne der rechte Ärmel des Trägers, hinten der linke.
      const sleeves = view === 'front' ? [[sl, 'sleeveR'], [sr, 'sleeveL']] : [[sl, 'sleeveL'], [sr, 'sleeveR']];
      for (const [r, key] of sleeves) {
        const gr = T.geo[r];
        draw(r, () => {
          fillPattern(lx, W, H, tile, s, gr.cx, gr.cy);
          // Ärmelmotiv sitzt im Druck mittig auf dem Ärmel (Aussenseite des Arms) und wird in der Vorderansicht gezeigt.
          const m = view === 'front' ? motifs[key] : null;
          if (m) drawMotif(lx, m, gr.cx, gr.cy, PIECES.sleeve[0] * s * MOTIF_BOX.sleeve[0], PIECES.sleeve[1] * s * MOTIF_BOX.sleeve[1], gr.down);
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
      for (let ch = 0; ch < 3; ch++) {
        let dv = sample(fx, fy, ch, r); if (dv < 0) dv = design[j + ch];
        o[j + ch] = s[j + ch] * (1 - a) + (dv * shade + hl) * a;
      }
      o[j + 3] = 255;
    }
    ox.putImageData(res, 0, 0);
    const blob = await toBlob(out); out.width = out.height = 1; return blob;
  }

  // ------------------------------------------------------------------ 5. R15.1: KI malt die Kundenvorschau
  // Die KI bekommt das fertige Vorschaubild (aus GENAU den Druckteilen) und malt daraus ein hochwertiges
  // Produktbild – nur Stoff, Falten, Licht und Kanten werden schöner, das Design selbst bleibt gleich.
  // Läuft über den bestehenden Änderungs-Weg des Bild-Workers (mode "edit"), den alle Modelle nutzen:
  // keine Worker-Änderung nötig. Die Druckdateien kommen weiterhin aus den flachen Teilen, nie aus diesem Bild.
  const PAINT_RULES = [
    'OVERSIZE-PRODUKTBILD VERFEINERN – DAS DESIGN NICHT VERÄNDERN.',
    'Das mitgelieferte Bild zeigt das fertige Oversize-T-Shirt (links Vorderseite, rechts Rückseite) als einfache Computer-Ansicht.',
    'Male daraus ein hochwertiges, professionelles Produktbild wie aus einem Premium-Onlineshop: natürlicher, weicher Stofffall mit realistischen Falten,',
    'feine Baumwollstruktur, weiches Studiolicht mit sanften Schatten, gestochen scharfe saubere Kanten. Der Aufdruck liegt sichtbar IM Stoff und folgt den Falten.',
    'GENAU GLEICH LASSEN: Schnitt (weites Oversize-Rundhals-Shirt mit überschnittenen Schultern, Ärmellänge, Kragen), jedes Motiv (Art, Pose, Blickrichtung,',
    'Farbe, Grösse, Position), die Ärmelmotive, das Hintergrundmuster des Stoffs (Art, Farben, Grösse, Richtung) und alle Farben.',
    'Nichts hinzufügen (keine neuen Motive, Texte, Logos, Details), nichts weglassen, nichts spiegeln, nichts verschieben.',
    'Helle Ränder, Lichthöfe oder Schein um die Motive entfernen. Zeichenstil der Motive beibehalten.',
    'Alle Farben 1:1 aus dem Bild übernehmen, auch wenn sie ungewöhnlich wirken – nichts umfärben.',
    'Neutraler grauer Hintergrund, beide Shirts vollständig sichtbar, gleiche Grösse und Position, sie berühren sich nicht.'
  ].join(' ');
  async function paint(api, image, plan) {
    // Bewusst KEINE Textbeschreibung des Designs: Im Test hat die KI sonst Farben "korrigiert" (Vorschau ≠ Druck).
    const fd = new FormData();
    fd.set('mode', 'edit');
    fd.set('prompt', PAINT_RULES);
    fd.set('image', image, image.type === 'image/png' ? 'shirtbox.png' : 'shirtbox.jpg');
    const r = await genFetch(api, fd);
    const j = await r.json().catch(() => ({}));
    const b64 = j.data?.[0]?.b64_json;
    if (!r.ok || typeof b64 !== 'string' || !b64) throw Error(j.error || 'Kein gemaltes Vorschaubild.');
    const bin = atob(b64), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], {type: bytes[0] === 0x89 ? 'image/png' : 'image/jpeg'});
  }

  // ------------------------------------------------------------------ Hauptfunktion
  async function generateFlat(api, wish, photo, old) {
    const info = readWish(wish);
    const prevState = old ? cache.get(old) : null;
    const plan = await makePlan(api, info, prevState?.plan || null, !!photo);
    // Eigenes Foto ohne Motivangabe vorne: Foto wird zum Vorderseiten-Motiv.
    if (photo && !plan.front) plan.front = 'das Hauptmotiv aus dem mitgelieferten Foto, originalgetreu';

    const same = k => prevState && prevState.plan[k] === plan[k] && prevState.plan.style === plan.style;
    const jobs = {};
    jobs.tile = plan.bg ? (prevState && prevState.plan.bg === plan.bg && prevState.plan.style === plan.style ? Promise.resolve(prevState.tile) : makeTile(api, plan.bg, plan.style)) : Promise.resolve(null);
    const motifJob = (k, ref) => !plan[k] ? Promise.resolve(null) : same(k) ? Promise.resolve(prevState.motifs[k]) : makeMotif(api, plan[k], plan.style, ref);
    jobs.front = motifJob('front', photo || null);
    jobs.back = motifJob('back', null);
    jobs.sleeveL = motifJob('sleeveL', null);
    // Gleiches Ärmelmotiv nur einmal erzeugen und auf beiden Ärmeln verwenden (nie gespiegelt).
    jobs.sleeveR = plan.sleeveR && plan.sleeveR === plan.sleeveL ? jobs.sleeveL : motifJob('sleeveR', null);
    const keys = Object.keys(jobs), done = await Promise.all(keys.map(k => jobs[k]));
    const r = Object.fromEntries(keys.map((k, i) => [k, done[i]]));
    const motifs = {front: r.front, back: r.back, sleeveL: r.sleeveL, sleeveR: r.sleeveR};

    const parts = {
      front: await piece('body', r.tile, motifs.front),
      back: await piece('body', r.tile, motifs.back),
      sleeveL: await piece('sleeve', r.tile, motifs.sleeveL),
      sleeveR: await piece('sleeve', r.tile, motifs.sleeveR),
      bg: await piece('collar', r.tile, null)
    };
    // R15: Kundenvorschau = Standbild der 3D-Ansicht aus GENAU diesen Druckteilen (oversize-3d.js).
    // Geht 3D auf einem Gerät nicht (kein WebGL2), bleibt die bisherige Foto-Vorschau aus R14.
    let preview = null;
    if (window.Oversize3D?.supported()) {
      try { preview = await window.Oversize3D.snapshot(parts); } catch (e) { console.warn('3D-Standbild nicht möglich, Foto-Vorschau:', e); }
    }
    if (!preview) preview = await mockup(r.tile, motifs);
    // R15.1: KI malt daraus das Kundenbild. Klappt das nicht, bleibt das Standbild wie in R15 (nichts geht verloren).
    let painted = false;
    try { preview = await paint(api, preview, plan); painted = true; }
    catch (e) { console.warn('KI-Vorschau nicht möglich, Standbild bleibt:', e); }
    if (painted) window.Oversize3D?.preferPicture?.(parts);
    cache.set(parts, {plan, tile: r.tile, motifs});
    return {parts, preview, plan, painted};
  }

  // ================================================================== R15.1 WEG B (Standard)
  // 1. Die KI malt das GANZE Shirt auf die Oversize-Vorlage (wie bei den anderen Modellen) -> Kundenbild.
  // 2. Die KI holt jedes Motiv einzeln und originalgetreu aus diesem Bild heraus (hohe Auflösung, freigestellt)
  //    und malt den Stoff-Hintergrund als flache, kachelbare Fläche.
  // 3. Das Programm misst im Shirt-Bild, wo und wie gross jedes Motiv ist, und setzt es genau so auf die
  //    flachen Druckteile (Motive horizontal mittig, Ärmelmotive mittig – ShirtBOX-Regeln).
  // Gedruckt wird aus den Druckteilen; der Kunde sieht das KI-Bild. Die 3D-Ansicht zeigt die Druckteile.
  const CUT = 'Weites Oversize-Rundhals-T-Shirt mit überschnittenen Schultern und weitem geradem Schnitt (kein Polo-Kragen, keine Knopfleiste)';
  const SHIRT_NEW = w => `Neuer Entwurf auf der weissen Vorlage (Schnitt: ${CUT}, genau die kastige Form der Vorlage beibehalten). Allover-Druck über das ganze Shirt inkl. Ärmel. Motive vollständig sichtbar, Hauptmotive vorne und hinten mittig. ${w}`;
  const SHIRT_CHANGE = c => `Bisheriges Shirt und Gestaltung beibehalten (Schnitt: ${CUT}). Ändere nur Folgendes: ${c}\nErhalte alle anderen Merkmale.`;
  async function editShirt(api, prompt, image) {
    const fd = new FormData(); fd.set('mode', 'edit'); fd.set('prompt', prompt.slice(0, 2900));
    fd.set('image', image, image.type === 'image/png' ? 'shirtbox.png' : 'shirtbox.jpg');
    const r = await genFetch(api, fd);
    const j = await r.json().catch(() => ({})), b64 = j.data?.[0]?.b64_json;
    if (!r.ok || typeof b64 !== 'string' || !b64) throw Error(j.error || 'Die Bildgestaltung ist momentan nicht verfügbar.');
    const bin = atob(b64), bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], {type: bytes[0] === 0x89 ? 'image/png' : 'image/jpeg'});
  }
  const ISO = 'Take ONLY the following subject from the reference image and redraw it IDENTICALLY (same pose, same viewing angle, same proportions, same colors, same details, same style and rendering) as a flat print motif in high resolution: SUBJECT. Show it complete, centered, upright, isolated on a plain pure white background. Remove the T-shirt, fabric, folds, the printed background pattern and every other subject. No shadow, no text, nothing added.';
  const ISO_STYLE = 'Exactly the same style and rendering as in the reference image.';
  async function isolate(api, ref, subject) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const blob = await requestImage(api, 'oversize-motif', ISO.replace('SUBJECT', subject) + (attempt ? ' Leave a wide empty margin around the whole subject.' : ''), '', ref, ISO_STYLE);
      const c = await cutout(blob); if (!c.cropped || attempt) return c.canvas;
    }
  }
  // Häufigste Stofffarbe in einem Bildausschnitt (Grundfarbe des Shirts, z. B. Rot beim roten Sternen-Shirt).
  function mainColor(data) {
    const count = new Map(); let best = null, bn = 0;
    for (let i = 0; i < data.length; i += 4 * 7) { const k = (data[i] >> 4) << 8 | (data[i + 1] >> 4) << 4 | (data[i + 2] >> 4); const e = count.get(k) || [0, 0, 0, 0]; e[0]++; e[1] += data[i]; e[2] += data[i + 1]; e[3] += data[i + 2]; count.set(k, e); if (e[0] > bn) { bn = e[0]; best = e; } }
    if (!best) return '#ffffff';
    const c = [best[1] / best[0], best[2] / best[0], best[3] / best[0]].map(Math.round);
    return nearWhite(c) ? '#ffffff' : `rgb(${c.join(',')})`;   // weisses Shirt: reines Weiss drucken, nicht das Grau des Fotos
  }
  const nearWhite = c => Math.min(...c) > 195 && Math.max(...c) - Math.min(...c) < 22;
  async function tileFromShirt(api, shirt, wish, base) {
    const fd = new FormData(); fd.set('mode', 'print'); fd.set('side', 'background'); fd.set('prompt', wish.slice(0, 1500)); fd.set('image', shirt, 'entwurf.png');
    const r = await genFetch(api, fd);
    const j = await r.json().catch(() => ({})), b64 = j.data?.[0]?.b64_json;
    if (!r.ok || !b64) throw Error(j.error || 'Stoffmuster konnte nicht erstellt werden.');
    const bin = atob(b64), bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return seamless(await createImageBitmap(new Blob([bytes], {type: 'image/png'})), base);
  }
  // Kachel nahtlos machen OHNE zwei Bilder zu mischen (Mischen gab graue Flecken): fast nahtlos -> unverändert,
  // sonst 2x2 gespiegelt angesetzt (immer nahtlos; Kachel enthält nur Stoffmuster, keinen Text).
  function seamless(bmp, base = '#ffffff') {
    const N = 1024, a = canvas(N, N), ax = a.getContext('2d', {willReadFrequently: true});
    ax.fillStyle = base; ax.fillRect(0, 0, N, N); ax.drawImage(bmp, 0, 0, N, N); bmp.close?.();   // durchsichtige Stellen = Grundfarbe des Shirts
    const A = ax.getImageData(0, 0, N, N).data; let diff = 0;
    // Einfarbiger Stoff (kaum Unterschiede): saubere Vollfarbe statt Schatten/Rauschen der KI
    let sum = [0, 0, 0], sq = 0, k = 0;
    for (let i = 0; i < A.length; i += 4 * 31) { sum[0] += A[i]; sum[1] += A[i + 1]; sum[2] += A[i + 2]; k++; }
    const mean = sum.map(v => v / k); for (let i = 0; i < A.length; i += 4 * 31) sq += (A[i] - mean[0]) ** 2 + (A[i + 1] - mean[1]) ** 2 + (A[i + 2] - mean[2]) ** 2;
    if (Math.sqrt(sq / (k * 3)) < 9) { ax.fillStyle = nearWhite(mean) || base === '#ffffff' && nearWhite(mean.map(v => v + 25)) ? '#ffffff' : `rgb(${mean.map(Math.round).join(',')})`; ax.fillRect(0, 0, N, N); return a; }
    for (let i = 0; i < N; i++) for (let ch = 0; ch < 3; ch++) diff += Math.abs(A[(i * N) * 4 + ch] - A[(i * N + N - 1) * 4 + ch]) + Math.abs(A[i * 4 + ch] - A[((N - 1) * N + i) * 4 + ch]);
    if (diff / (N * 6) < 25) return a;
    const m = canvas(2 * N, 2 * N), mx = m.getContext('2d');
    mx.drawImage(a, 0, 0);
    mx.save(); mx.translate(2 * N, 0); mx.scale(-1, 1); mx.drawImage(a, 0, 0); mx.restore();
    mx.save(); mx.translate(0, 2 * N); mx.scale(1, -1); mx.drawImage(a, 0, 0); mx.restore();
    mx.save(); mx.translate(2 * N, 2 * N); mx.scale(-1, -1); mx.drawImage(a, 0, 0); mx.restore();
    a.width = a.height = 1; m.tileScale = 2; return m;
  }

  // Wo liegt das Motiv im Shirt-Bild? Vergleich des freigestellten Motivs mit dem Bild (verschiedene Grössen
  // und Positionen innerhalb des Körperbereichs). Ergebnis in Bildpixeln oder null.
  function locate(motif, shirtData, T, region) {
    const S = 0.5, W = Math.round(T.W * S), H = Math.round(T.H * S), A = shirtData, g = T.geo[region];
    if (!g || !g.n) return null;
    const x0 = Math.floor(g.x0 * S), x1 = Math.ceil(g.x1 * S), y0 = Math.floor(Math.max(g.y0, NECK_Y - 40) * S), y1 = Math.ceil(g.y1 * S), rw = x1 - x0, rh = y1 - y0;
    const mw0 = 96, mh0 = Math.max(8, Math.round(mw0 * motif.height / motif.width)), mc = canvas(mw0, mh0), mx = mc.getContext('2d', {willReadFrequently: true});
    mx.drawImage(motif, 0, 0, mw0, mh0); const M = mx.getImageData(0, 0, mw0, mh0).data, pts = [];
    for (let v = 1; v < mh0; v += 2) for (let u = 1; u < mw0; u += 2) { const i = (v * mw0 + u) * 4; if (M[i + 3] > 220) pts.push([u / mw0, v / mh0, M[i], M[i + 1], M[i + 2]]); }
    if (pts.length < 30) return null;
    const step = Math.max(1, Math.floor(pts.length / 450)), P = pts.filter((_, i) => i % step === 0);
    let best = null;
    for (let f = 0.28; f <= 1.06; f += 0.03) {
      const w = rw * f, h = w * mh0 / mw0; if (h > rh * 1.08) break;
      for (let y = y0; y + h <= y1 + 2; y += 2) for (let x = x0; x + w <= x1 + 2; x += 2) {
        let cost = 0;
        for (const [u, v, r, gg, b] of P) { const px = Math.min(W - 1, Math.round(x + u * w)), py = Math.min(H - 1, Math.round(y + v * h)), i = (py * W + px) * 4; cost += Math.abs(A[i] - r) + Math.abs(A[i + 1] - gg) + Math.abs(A[i + 2] - b); if (best && cost > best.cost * P.length) break; }
        cost /= P.length;
        if (!best || cost < best.cost) best = {cost, cx: (x + w / 2) / S, cy: (y + h / 2) / S, w: w / S};
      }
    }
    return best && best.cost < 150 ? best : null;   // zu schlechte Übereinstimmung -> Standardgrösse
  }
  // Druckteil Körper: Stoff + Motiv in gemessener Grösse und Höhe (horizontal mittig).
  async function bodyPiece(tile, motif, where, T, view) {
    const [wc, hc] = PIECES.body, c = canvas(wc * PX_CM, hc * PX_CM), x = c.getContext('2d');
    fillPattern(x, c.width, c.height, tile, PX_CM, c.width / 2, c.height / 2);
    if (motif) {
      let w = c.width * MOTIF_BOX.body[0], cy = c.height / 2;
      if (where) {
        const s = T.scale[view], left = lerpSeam(view === 'front' ? SEAMS.frontL : SEAMS.backL, 480), right = lerpSeam(view === 'front' ? SEAMS.frontR : SEAMS.backR, 480);
        const bodyCy = (NECK_Y + T.geo[view === 'front' ? 1 : 4].y1) / 2;
        w = where.w / s * PX_CM; cy = c.height / 2 + (where.cy - bodyCy) / s * PX_CM;
      }
      let h = w * motif.height / motif.width;
      const maxW = c.width * 0.9, maxH = c.height * 0.94, k = Math.min(1, maxW / w, maxH / h); w *= k; h *= k;
      cy = Math.max(c.height * 0.03 + h / 2, Math.min(c.height * 0.97 - h / 2, cy));
      x.imageSmoothingQuality = 'high'; x.drawImage(motif, c.width / 2 - w / 2, cy - h / 2, w, h);
    }
    const blob = await toBlob(c); c.width = c.height = 1; return blob;
  }
  const sub = (txt, where) => `${txt} – ${where}`;
  // R15.1 Weg B, Stufe 2 (Test 06.12.2026): Jede Seite wird als GANZES aus dem KI-Bild flach nachgemalt
  // (Bild-Worker-Modus "print" mit nur dem Ausschnitt dieser Seite) – so bleiben Motiv UND Wolken/Muster an
  // derselben Stelle wie im Kundenbild. Schlägt eine Seite fehl, Ersatz: Motiv herausholen + Stoffmuster.
  const PANEL_HINT = 'Genau dieses Bild flach und identisch nachmalen: gleicher Hintergrund (z. B. gleiche Wolken) an gleichen Stellen, gleiches Motiv gleich gross an gleicher Stelle. Nichts hinzufügen, nichts weglassen.';
  async function printSide(api, img, side, extra = '') {
    const fd = new FormData(); fd.set('mode', 'print'); fd.set('side', side); fd.set('prompt', PANEL_HINT + extra); fd.set('image', img, 'entwurf.png');
    const r = await genFetch(api, fd);
    const j = await r.json().catch(() => ({})), b64 = j.data?.[0]?.b64_json;
    if (!r.ok || !b64) throw Error(j.error || 'Druckseite konnte nicht erstellt werden.');
    const bin = atob(b64), bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return createImageBitmap(new Blob([bytes], {type: 'image/png'}));
  }
  // Flach nachgemaltes Bild vollständig ins Druckteil setzen; fehlender Rand wird gespiegelt ergänzt (Seiten bzw. oben/unten).
  // Weisses Shirt: Die KI malt Weiss oft leicht grau (Stoffschatten). Hellste Stofffarbe auf reines Weiss heben.
  function whiten(ctx, w, h) {
    const img = ctx.getImageData(0, 0, w, h), d = img.data, count = new Map(); let best = null, bn = 0;
    for (let i = 0; i < d.length; i += 4 * 13) { if (d[i + 3] < 200) continue; const key = (d[i] >> 3) << 10 | (d[i + 1] >> 3) << 5 | (d[i + 2] >> 3); const e = count.get(key) || [0, 0, 0, 0]; e[0]++; e[1] += d[i]; e[2] += d[i + 1]; e[3] += d[i + 2]; count.set(key, e); if (e[0] > bn) { bn = e[0]; best = e; } }
    if (!best) return; const ref = [best[1] / best[0], best[2] / best[0], best[3] / best[0]];
    if (!nearWhite(ref.map(v => v + 15))) return;
    const f = ref.map(v => 255 / Math.max(150, v));
    for (let i = 0; i < d.length; i += 4) { d[i] = Math.min(255, d[i] * f[0]); d[i + 1] = Math.min(255, d[i + 1] * f[1]); d[i + 2] = Math.min(255, d[i + 2] * f[2]); }
    ctx.putImageData(img, 0, 0);
  }
  async function panelPiece(kind, bmp, tile, white) {
    const [wc, hc] = PIECES[kind], c = canvas(wc * PX_CM, hc * PX_CM), x = c.getContext('2d'), W = c.width, H = c.height;
    const s = Math.min(W / bmp.width, H / bmp.height), w = Math.round(bmp.width * s), h = Math.round(bmp.height * s), ox = Math.round((W - w) / 2), oy = Math.round((H - h) / 2);
    // Fehlender Rand (das Druckteil ist breiter als das Bild): mit dem Stoffmuster füllen und weich überblenden –
    // nie spiegeln (sonst entstehen z. B. gespiegelte Buchstaben).
    if (tile && (ox > 0 || oy > 0)) {
      fillPattern(x, W, H, tile, PX_CM, W / 2, H / 2);
      const p = canvas(w, h), px = p.getContext('2d', {willReadFrequently: true}); px.imageSmoothingQuality = 'high'; px.drawImage(bmp, 0, 0, w, h);
      if (white) whiten(px, w, h);
      const f = Math.round(Math.min(w, h) * 0.06);
      px.globalCompositeOperation = 'destination-in';
      if (ox > 0) { const g = px.createLinearGradient(0, 0, w, 0); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(f / w, '#000'); g.addColorStop(1 - f / w, '#000'); g.addColorStop(1, 'rgba(0,0,0,0)'); px.fillStyle = g; px.fillRect(0, 0, w, h); }
      if (oy > 0) { const g = px.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(f / h, '#000'); g.addColorStop(1 - f / h, '#000'); g.addColorStop(1, 'rgba(0,0,0,0)'); px.fillStyle = g; px.fillRect(0, 0, w, h); }
      x.drawImage(p, ox, oy); p.width = p.height = 1;
    } else {
      // ohne Stoffmuster: Bild mittig, Rand mit der äussersten Bildspalte/-zeile verlängern
      x.imageSmoothingQuality = 'high'; x.drawImage(bmp, ox, oy, w, h);
      if (ox > 0) { x.drawImage(bmp, 0, 0, 1, bmp.height, 0, oy, ox, h); x.drawImage(bmp, bmp.width - 1, 0, 1, bmp.height, ox + w, oy, W - ox - w, h); }
      if (oy > 0) { x.drawImage(bmp, 0, 0, bmp.width, 1, ox, 0, w, oy); x.drawImage(bmp, 0, bmp.height - 1, bmp.width, 1, ox, oy + h, w, H - oy - h); }
    }
    bmp.close?.();
    const blob = await toBlob(c); c.width = c.height = 1; return blob;
  }

  // R15.1 (Stufe 3): Die KI malt auf eine Vorlage, die aus dem leeren 3D-Shirt gerendert ist – also genau in der Form
  // des Schnitts. Vermessung der Vorlagen (1536 x 1024, vorne links / hinten rechts) mit Farbbändern im 3D-Modell
  // (u = 0..1 über die Breite des Druckteils, v = 0..1 von oben nach unten). Nur der von vorne/hinten flach
  // sichtbare Bereich u0..u1 / v0..v1 wird ausgeschnitten (der Rest läuft um die Seiten bzw. über die Schultern).
  // R16: gleiche Technik für das Polo-Shirt (Hersteller-Schnitt POLO.pdf, polo-3d-modell.js).
  const PROFILE = {
    oversize: {
      modell: 'oversize', vorlage: 'oversize-vorlage-3d.jpg?v=r151',
      cut: 'Weites Oversize-Rundhals-T-Shirt mit überschnittenen Schultern und weitem geradem Schnitt (kein Polo-Kragen, keine Knopfleiste)',
      teile: {front: [64, 76], back: [64, 76], sleeve: [50, 38], collar: [55, 7]},
      geo: {front: {cx: 380, y0: 142, pxV: 709, v0: 0.16}, back: {cx: 1157, y0: 140, pxV: 709, v0: 0.16}, pxU: 600, u0: 0.15, u1: 0.85, v1: 1}
    },
    polo: {
      modell: 'polo', vorlage: 'polo-vorlage-3d.jpg?v=r16', leiste: true,
      cut: 'Polo-Shirt mit umgelegtem Polo-Kragen und kurzer einfarbiger Knopfleiste mit 2 Knöpfen, eingesetzte kurze Ärmel, gerader Saum',
      // Hersteller-Schnitt POLO.pdf (Bildrahmen der Schnittteile in cm, Grösse M, inkl. 1 cm Naht / 2 cm Saum)
      teile: {front: [55.1, 78.47], back: [55.11, 79.32], sleeve: [55.74, 28.05], collar: [54.77, 11.14]},
      // vermessen 07.12.2026 (polo-vorlage-3d.jpg): 1 cm = 8.76 px; vorne erst unter den Kragenspitzen
      geo: {front: {cx: 384.5, y0: 170, pxV: 688, v0: 0.2}, back: {cx: 1152, y0: 169.3, pxV: 687.5, v0: 0.14}, pxU: 482.5, u0: 0.16, u1: 0.84, v1: 0.97},
      hint: ' Kragen, Kragenspitzen, Knopfleiste und Knöpfe NICHT mitmalen – dort Hintergrund bzw. Motiv natürlich fortsetzen.'
    },
    // R17 (08.12.2026): T-Shirt, Zip-Shirt, Hoodie wie Polo. Vorlagen aus shirt-3d-modell.js gerendert, vermessen über die
    // UV-Koordinaten des Modells (Projektion ins Bild, Abweichung < 1.5 px). v0 = erste Zeile unter Kragen/Kapuze.
    tshirt: {
      modell: 'tshirt', vorlage: 'tshirt-vorlage-3d.jpg?v=r17',
      cut: 'Klassisches Rundhals-T-Shirt mit schmalem Rippbündchen am Hals, eingesetzte kurze Ärmel, gerader Saum (kein Polo-Kragen, keine Knopfleiste, kein Reissverschluss)',
      zusatz: ' und Halsbündchen (Halsbündchen nur im Stoffmuster bzw. in der Grundfarbe, ohne Motive)',
      // Hersteller-Schnitt t-shirt.pdf (Grösse M, inkl. 1 cm Naht / 2 cm Saum)
      teile: {front: [55.1, 77.88], back: [55.1, 78.8], sleeve: [55.72, 28.06], collar: [54.95, 5.6]},
      geo: {front: {cx: 384, y0: 168, pxV: 680.9, v0: 0.2}, back: {cx: 1152, y0: 158.9, pxV: 690.5, v0: 0.12}, pxU: 481.8, u0: 0.16, u1: 0.84, v1: 0.97},
      hint: ' Das Halsbündchen NICHT mitmalen – dort Hintergrund bzw. Motiv natürlich fortsetzen.'
    },
    zip: {
      modell: 'zip', vorlage: 'zip-vorlage-3d.jpg?v=r17', rv: true,
      cut: 'Zip-Shirt mit Stehkragen und kurzem Reissverschluss vorne mittig, eingesetzte kurze Ärmel, gerader Saum (kein Polo-Kragen, keine Knöpfe)',
      zusatz: ' und Stehkragen; der Reissverschluss bleibt einfarbig in der Grundfarbe des Shirts (nicht bedruckt, Zähne und Zipper unverändert)',
      // Polo-Masse (POLO.pdf) + Stehkragen je 54.77 x 6 cm (Wunsch 08.12.2026)
      teile: {front: [55.1, 78.47], back: [55.11, 79.32], sleeve: [55.74, 28.05], collar: [54.77, 6]},
      geo: {front: {cx: 384, y0: 174.9, pxV: 686.8, v0: 0.18}, back: {cx: 1152, y0: 167.1, pxV: 694.8, v0: 0.12}, pxU: 482, u0: 0.16, u1: 0.84, v1: 0.97},
      hint: ' Stehkragen, Reissverschluss und Zipper NICHT mitmalen – dort Hintergrund bzw. Motiv natürlich fortsetzen.'
    },
    hoodie: {
      modell: 'hoodie', vorlage: 'hoodie-vorlage-3d.jpg?v=r17b', lang: true,
      cut: 'Hoodie ohne Kordeln mit abgelegter Kapuze, Kängurutasche vorne, langen Ärmeln mit Bündchen und Hüftbund',
      zusatz: '; Kapuze, Ärmelbündchen und Hüftbund nur im Stoffmuster bzw. in der Grundfarbe, ohne Motive; die Kängurutasche wird mitbedruckt, das Vordermotiv läuft durchgehend über die Tasche; die Kapuze bleibt genau wie in der Vorlage hinten flach auf dem Rücken abgelegt (nicht aufgestellt); das Rückenmotiv mittig unterhalb der abgelegten Kapuze',
      // Hersteller-Schnitt hoodies.pdf (Grösse M, inkl. 1 cm Naht). collar = Stoffmuster-Fläche für Kapuze/Bündchen/Hüftbund (90 x 46 cm)
      teile: {front: [61.16, 66.48], back: [61.14, 66.52], sleeve: [56.29, 59.02], collar: [90, 46]}, bgCm: true,
      geo: {front: {cx: 384, y0: 272.5, pxV: 449.2, v0: 0.3}, back: {cx: 1152, y0: 271.7, pxV: 450.4, v0: 0.4}, pxU: 413.3, u0: 0.16, u1: 0.84, v1: 0.98},
      hint: ' Kapuze, Kapuzenrand, Hüftbund und die Kanten/Nähte der Kängurutasche NICHT mitmalen – Hintergrund und Motiv laufen durchgehend über die Taschenfläche.'
    }
  };
  // R17: Modelle mit KI-Vorlage + flachen Druckteilen
  const MODELLE = Object.keys(PROFILE);
  const TEMPLATE_3D = PROFILE.oversize.vorlage;
  const GEO = PROFILE.oversize.geo;
  const geoRect = (view, G = GEO) => { const g = G[view]; return [g.cx + (G.u0 - 0.5) * G.pxU, g.y0 + g.v0 * g.pxV, g.cx + (G.u1 - 0.5) * G.pxU, g.y0 + G.v1 * g.pxV]; };
  // Gemaltes Shirt weicht leicht von der Vorlage ab: Seitenkanten und Saum im Bild messen und den Ausschnitt anpassen.
  function edges(px, W, H, view, g0, G = GEO) {
    const isShirt = (x, y) => { const i = (y * W + x) * 4; return Math.abs(px[i] - g0[0]) + Math.abs(px[i + 1] - g0[1]) + Math.abs(px[i + 2] - g0[2]) > 40; };
    const x0 = view === 'front' ? 0 : W / 2, x1 = view === 'front' ? W / 2 : W, row = Math.round(G[view].y0 + 0.75 * G[view].pxV), cx = Math.round(G[view].cx);
    let l = cx, r = cx; while (l > x0 && isShirt(l - 1, row)) l--; while (r < x1 - 1 && isShirt(r + 1, row)) r++;
    let bot = H - 1; while (bot > 0 && !isShirt(cx, bot)) bot--;
    return {l, r, bot};
  }
  async function panelPiece3(view, bmp, tile, white, prof = PROFILE.oversize) {
    const [wc, hc] = prof.teile[view], G = prof.geo, c = canvas(wc * PX_CM, hc * PX_CM), x = c.getContext('2d'), W = c.width, H = c.height;
    fillPattern(x, W, H, tile, PX_CM, W / 2, H / 2);
    const v0 = G[view].v0, rx = Math.round(G.u0 * W), ry = Math.round(v0 * H), rw = Math.round((G.u1 - G.u0) * W), rh = Math.round((G.v1 - v0) * H);
    const p = canvas(rw, rh), px = p.getContext('2d', {willReadFrequently: true}); px.imageSmoothingQuality = 'high'; px.drawImage(bmp, 0, 0, rw, rh);
    if (white) whiten(px, rw, rh);
    if (tile) {   // weicher Übergang zum Stoffmuster links, rechts und oben (unten endet das Bild am Saum)
      const f = Math.round(rw * 0.05); px.globalCompositeOperation = 'destination-in';
      const gx = px.createLinearGradient(0, 0, rw, 0); gx.addColorStop(0, 'rgba(0,0,0,0)'); gx.addColorStop(f / rw, '#000'); gx.addColorStop(1 - f / rw, '#000'); gx.addColorStop(1, 'rgba(0,0,0,0)'); px.fillStyle = gx; px.fillRect(0, 0, rw, rh);
      const gy = px.createLinearGradient(0, 0, 0, rh); gy.addColorStop(0, 'rgba(0,0,0,0)'); gy.addColorStop(f / rh, '#000'); gy.addColorStop(1, '#000'); px.fillStyle = gy; px.fillRect(0, 0, rw, rh);
    }
    x.drawImage(p, rx, ry); p.width = p.height = 1; bmp.close?.();
    const blob = await toBlob(c); c.width = c.height = 1; return blob;
  }
  // Ärmel/Kragen: Stoff + (optional) ganzes Motiv mittig, in der Grösse des Schnittteils des Modells
  async function piece3(kind, tile, motif, prof) {
    const [wc, hc] = prof.teile[kind], c = canvas(wc * PX_CM, hc * PX_CM), x = c.getContext('2d');
    fillPattern(x, c.width, c.height, tile, PX_CM, c.width / 2, c.height / 2);
    // Polo-Ärmel: Armkugel oben (Bildmitte oben) -> Motiv etwas unterhalb der Mitte, im sichtbaren Bereich
    // Hoodie-Ärmel lang: Motiv im oberen Drittel (Oberarm, sichtbar in der Vorderansicht), nicht über die ganze Länge
    const eingesetzt = prof.modell !== 'oversize';
    if (motif) { const [fw, fh] = MOTIF_BOX[kind === 'collar' ? 'sleeve' : kind]; drawMotif(x, motif, c.width / 2, c.height * (prof.lang ? 0.36 : eingesetzt && kind === 'sleeve' ? 0.58 : 0.5), c.width * fw, c.height * fh * (prof.lang ? 0.45 : eingesetzt ? 0.85 : 1)); }
    const blob = await toBlob(c); c.width = c.height = 1; return blob;
  }
  // Für den Stoff NUR die Hintergrund-Beschreibung mitgeben – mit dem ganzen Wunsch ("… Elefant …") malte die KI
  // im Test kleine Elefanten ins Stoffmuster (06.12.2026).
  const bgOnly = (plan, info) => `${plan?.bg || 'der Hintergrund bzw. das Stoffmuster des Shirts'} – NUR der Hintergrund/Stoff selbst: OHNE Tiere, Figuren, Personen, Motive, Symbole, Schrift oder Teile davon.`;
  // R17c (Regel 08.12.2026): Bei Polo, Zip-Shirt und Hoodie liegt das Hauptmotiv vorne immer UNTER der Öffnung
  // (Knopfleiste, Reissverschluss, Kapuzen-V), nie darin und nie von ihr geteilt.
  const OEFFNUNG = prof => prof.leiste || prof.rv || prof.modell === 'hoodie' ? ` WICHTIG: Vorne beginnt das Hauptmotiv erst UNTERHALB des unteren Endes der ${prof.leiste ? 'Knopfleiste' : prof.rv ? 'Reissverschluss-Öffnung' : 'Kapuzen-Öffnung (V am Hals)'} – nichts vom Motiv liegt in der Öffnung oder wird von ihr geteilt.` : '';
  const SHIRT_NEW3 = (prof, w) => prof.modell === 'oversize' ? SHIRT_NEW(w) : `Neuer Entwurf auf der weissen Vorlage (Schnitt: ${prof.cut}, genau die Form der Vorlage beibehalten). Allover-Druck über das ganze Shirt inkl. Ärmel${prof.leiste ? ' und Kragen; die Knopfleiste bleibt einfarbig in der Grundfarbe des Shirts (nicht bedruckt), Knöpfe bleiben' : prof.zusatz || ''}. Motive vollständig sichtbar, Hauptmotive vorne und hinten mittig${prof.leiste ? ' (vorne unterhalb der Knopfleiste bzw. so, dass die Knopfleiste nichts Wichtiges verdeckt)' : prof.rv ? ' (vorne so, dass der Reissverschluss nichts Wichtiges verdeckt)' : ''}.${OEFFNUNG(prof)} ${w}`;
  const SHIRT_CHANGE3 = (prof, c) => prof.modell === 'oversize' ? SHIRT_CHANGE(c) : `Bisheriges Shirt und Gestaltung beibehalten (Schnitt: ${prof.cut}). Ändere nur Folgendes: ${c}\nErhalte alle anderen Merkmale.${OEFFNUNG(prof)}`;
  // Eigenes Foto (Polo): Foto vorne mittig auf die 3D-Vorlage legen; die KI baut es ins Design ein (1 Bild).
  async function withPhoto3(tplBlob, photo) {
    const base = await createImageBitmap(tplBlob), pic = await createImageBitmap(photo);
    const c = canvas(base.width, base.height), x = c.getContext('2d'); x.drawImage(base, 0, 0);
    const half = c.width / 2, sc = Math.min(half * 0.36 / pic.width, c.height * 0.34 / pic.height), w = pic.width * sc, h = pic.height * sc;
    x.drawImage(pic, (half - w) / 2, c.height * 0.43, w, h); base.close(); pic.close();
    const b = await toBlob(c, 'image/jpeg', 0.92); c.width = c.height = 1; return b;
  }

  // ------------------------------------------------------------------ R16: zwei Stufen (spart KI-Bilder)
  // Stufe A "entwurf": nur das Kundenbild (1 KI-Bild). Stufe B "druckteile": flache Druckteile (Vorder-/Rückseite
  // flach nachgemalt, Ärmelmotive, Stoffmuster) – erst wenn der Kunde die 3D-Ansicht öffnet oder bestellt.
  // Einmal erstellte Druckteile werden für 3D UND Bestellung verwendet (nie doppelt).
  const handles = new WeakMap();   // Teile -> Entwurf (alte Schnittstelle: generate(..., bisherigeTeile))
  async function entwurf(api, wish, photo, old, modell = 'oversize') {
    const prof = PROFILE[modell] || PROFILE.oversize;
    const prev = old ? (old.shirt ? old : handles.get(old) || null) : null;
    if (photo && modell === 'oversize') {   // eigenes Foto beim Oversize: bisheriger Weg (Druckteile entstehen gleich mit)
      const r = await generateFlat(api, wish, photo, prev?.parts || old);
      const h = {modell, prof, shirt: r.preview, wish, plan: r.plan || null, parts: r.parts, ersatz: []};
      h.teileP = Promise.resolve(r.parts); handles.set(r.parts, h); return {preview: r.preview, entwurf: h};
    }
    const info = readWish(wish), change = info.changes[info.changes.length - 1];
    const tplBlob = await (await fetch(prof.vorlage, {cache: 'force-cache'})).blob();
    const neu = [info.base, ...info.changes].filter(Boolean).join(' ') + (info.style ? ` Stil: ${info.style}` : '');
    const shirt = prev?.shirt && change ? await editShirt(api, SHIRT_CHANGE3(prof, change), prev.shirt)
      : photo ? await editShirt(api, SHIRT_NEW3(prof, neu + ' Das eingefügte Foto vorne mittig hochwertig und vollständig ins Design integrieren.'), await withPhoto3(tplBlob, photo))
      : await editShirt(api, SHIRT_NEW3(prof, neu), tplBlob);
    const h = {modell, prof, shirt, wish, info, prevPlan: prev?.plan || null, plan: null, parts: null, teileP: null, ersatz: []};
    return {preview: shirt, entwurf: h};
  }
  // Entwurf aus einem vorhandenen Kundenbild (z. B. aus der Bestellung zurückgeholt)
  const ausBild = (shirt, wish, modell = 'oversize') => ({modell, prof: PROFILE[modell] || PROFILE.oversize, shirt, wish, info: readWish(wish), prevPlan: null, plan: null, parts: null, teileP: null, ersatz: []});
  function druckteile(api, h) {
    if (!h) return Promise.reject(Error('Kein Entwurf'));
    if (!h.teileP) h.teileP = buildParts(api, h).then(p => { h.parts = p; handles.set(p, h); return p; }).catch(e => { h.teileP = null; throw e; });
    return h.teileP;
  }
  // R17c (08.12.2026): Druckteile GANZ aus dem Kundenbild. Bisher wurde nur die Mitte von Vorder-/Rückseite flach
  // nachgemalt und der Rest mit einer separat erzeugten KI-Kachel gefüllt; die Ärmel kamen nur aus Kachel + Motiv.
  // Ergebnis (Test Polo, 08.12.2026): helles Rechteck um die Mitte, anderes Muster, fehlende Ärmelmotive.
  // Neu: Jedes Teil (Vorderteil, Rückenteil, beide Ärmel) wird als flaches Stoffteil aufgebaut: der sichtbare Bereich
  // genau aus dem Kundenbild (Ärmel aus Vorder- UND Rückansicht über die vermessene Ärmel-Karte), unsichtbare Stellen
  // neutral grau. Die KI malt das Teil flach nach und setzt nur das Graue im gleichen Stil fort (4 KI-Bilder).
  // Kragen/Kapuze/Bündchen/Hüftbund bekommen den Stoff aus dem Rückenteil (Schulterbereich) – kein eigenes KI-Muster mehr.
  // ================================================================== R18 (12.12.2026): Druckteile per 3D-Projektion
  // Ursache der unbrauchbaren Druckvorlagen (Elefanten-Polo 12.12.2026): designhilfe.html lud oversize-flat-r18.js, die Datei
  // war aber nie hochgeladen -> window.OversizeFlat fehlte -> Polo/T-Shirt/Zip galten nicht mehr als "flache" Modelle
  // (flat3d = false, keine Druckteile) -> druckvorbereitung.js nahm den ALTEN Weg (R10): Messpunkte der alten 3x2-Vorlage
  // (schnittmuster-daten.js VORLAGEN) auf ein Bild, das auf der NEUEN 3D-Vorlage gemalt ist -> zerschnittene/verschobene
  // Köpfe, Stauchung, doppelte Ärmelmotive, graue Schultern/Ecken/Kragen, Kragen und Knopfleiste im Vorderteil.
  //
  // Neu (gilt für alle Modelle mit 3D-Vorlage): Die Vorlagen *-vorlage-3d.jpg sind aus den 3D-Modellen (polo-3d-modell.js,
  // shirt-3d-modell.js, oversize-3d-modell.js) mit fester Kamera gerendert, deren UV-Koordinaten genau die Bildrahmen der
  // Hersteller-Schnittteile sind. Dieselbe Kamera wird hier ohne WebGL nachgerechnet (Abweichung zur Vorlage < 1-2 px).
  // Damit ist für jeden Punkt jedes flachen Schnittteils bekannt, wo er im Kundenbild liegt (Vorder- oder Rückansicht)
  // und ob er dort sichtbar ist. Jedes Druckteil wird Punkt für Punkt aus dem Kundenbild geholt:
  //  - unverzerrt (die Abwicklung des Modells folgt den Bogenlängen auf dem Stoff), Motive bleiben ganz und an derselben Stelle;
  //  - jede Stelle kommt aus GENAU EINER Ansicht (die, die frontaler daraufschaut; nur an der Ärmel-Oberkante weich
  //    überblendet) -> keine doppelten oder überlagerten Ärmelmotive;
  //  - Kragen, Knopfleiste, Knöpfe, Reissverschluss, Innenseite des Halses usw. werden über einen Tiefenpuffer erkannt
  //    und NIE in Vorder-/Rückenteil oder Ärmel übernommen;
  //  - Licht und Falten der Vorlage werden herausgerechnet (das Kundenbild ist auf die schattierte Vorlage gemalt);
  //  - Stellen, die man im Bild nicht sieht (Seitennaht, unter dem Arm, Saumumschlag, unter der Knopfleiste), werden
  //    aus der direkten Umgebung gespiegelt fortgesetzt bzw. weich aufgefüllt -> keine grauen oder leeren Flächen.
  // Keine KI, kein Zufall: gleiches Bild -> gleiche Druckteile. Die Schnittteile, Masse, Nahtzugaben, Beschnitt,
  // CutContour und Grössen bleiben unverändert in druckvorbereitung.js / schnittmuster-daten.js.
  const R18 = (() => {
    const VW = 768, VH = 1024, IW = 1536, IH = 1024;   // eine Ansicht = halbe Vorlage; Vorlage = 1536 x 1024
    const GRID = 8;                                    // Karte: 8 Punkte pro cm (Kundenbild hat ca. 8.8 px/cm)
    const OUT = 24;                                    // Druckteil-Bild: 24 px/cm (druckvorbereitung skaliert weich auf 32 px/cm)
    const SRC = (() => { try { return document.currentScript?.src || location.href; } catch { return ''; } })();
    const url = p => { try { return new URL(p, SRC).href; } catch { return p; } };
    const scripts = {};
    const loadScript = src => scripts[src] || (scripts[src] = new Promise((res, rej) => {
      const s = document.createElement('script'); s.src = url(src); s.async = true;
      s.onload = res; s.onerror = () => { delete scripts[src]; rej(Error(src + ' konnte nicht geladen werden')); };
      document.head.append(s);
    }));
    const ramp = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
    const MODELL_SKRIPT = {polo: ['PoloModell', 'polo-3d-modell.js?v=r16'], oversize: ['OversizeModell', 'oversize-3d-modell.js?v=r15'],
      tshirt: ['ShirtModell', 'shirt-3d-modell.js?v=r17'], zip: ['ShirtModell', 'shirt-3d-modell.js?v=r17'], hoodie: ['ShirtModell', 'shirt-3d-modell.js?v=r17']};
    async function modell3d(modell) {
      const [glob, src] = MODELL_SKRIPT[modell] || MODELL_SKRIPT.oversize;
      if (!window[glob]) await loadScript(src);
      const lib = window[glob]; if (!lib) throw Error('3D-Modell fehlt: ' + modell);
      return (glob === 'ShirtModell' ? lib.modell(modell) : lib).build({aufloesung: 1});
    }
    // Kamera wie oversize-3d.js snapshot(): PerspectiveCamera 22°, Seitenverhältnis 768/1024, pitch 0.05, zoom 1.1
    function kamera(box, yaw) {
      const tv = Math.tan(22 * Math.PI / 360), asp = VW / VH;
      const w = box.x[1] - box.x[0] + 6, h = box.y[1] - box.y[0] + 8, need = Math.max(h / 2 / tv, w / 2 / (tv * asp));
      const d = need * 1.04 / 1.1 + 14, ty = (box.y[0] + box.y[1]) / 2, C = [0, ty + Math.sin(0.05) * d, Math.cos(0.05) * d];
      const fl = Math.hypot(ty - C[1], C[2]), f = [0, (ty - C[1]) / fl, -C[2] / fl], u = [0, -f[2], f[1]];   // r = (1,0,0), u = r x f
      const c = Math.cos(yaw), s = Math.sin(yaw);
      return {C, rot: (x, y, z) => [x * c + z * s, y, -x * s + z * c],
        proj: (x, y, z) => { const q0 = x - C[0], q1 = y - C[1], q2 = z - C[2], xc = q0, yc = q1 * u[1] + q2 * u[2], zc = q1 * f[1] + q2 * f[2];
          return [(xc / (zc * tv * asp) + 1) / 2 * VW, (1 - yc / (zc * tv)) / 2 * VH, zc]; }};
    }
    // Beide Ansichten rastern (Tiefenpuffer + Teil-Kennung je Bildpunkt)
    function ansichten(M) {
      const names = Object.keys(M.parts);
      return [[0, 0], [Math.PI, VW]].map(([yaw, ox]) => {
        const cam = kamera(M.box, yaw), zb = new Float32Array(VW * VH).fill(Infinity), id = new Uint8Array(VW * VH), scr = {}, wp = {};
        names.forEach((n, pi) => {
          const p = M.parts[n], pos = p.position, nv = pos.length / 3, S = new Float32Array(nv * 3), Wp = new Float32Array(nv * 3);
          for (let i = 0; i < nv; i++) { const w = cam.rot(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); Wp[i * 3] = w[0]; Wp[i * 3 + 1] = w[1]; Wp[i * 3 + 2] = w[2]; const q = cam.proj(w[0], w[1], w[2]); S[i * 3] = q[0]; S[i * 3 + 1] = q[1]; S[i * 3 + 2] = q[2]; }
          scr[n] = S; wp[n] = Wp; const I = p.index;
          for (let t = 0; t < I.length; t += 3) {
            const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, ax = S[a], ay = S[a + 1], bx = S[b], by = S[b + 1], cx = S[c], cy = S[c + 1];
            const den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy); if (Math.abs(den) < 1e-9) continue;
            const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(VW - 1, Math.ceil(Math.max(ax, bx, cx)));
            const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(VH - 1, Math.ceil(Math.max(ay, by, cy)));
            for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
              const px = x + 0.5, py = y + 0.5, l1 = ((by - cy) * (px - cx) + (cx - bx) * (py - cy)) / den, l2 = ((cy - ay) * (px - cx) + (ax - cx) * (py - cy)) / den, l3 = 1 - l1 - l2;
              if (l1 < 0 || l2 < 0 || l3 < 0) continue;
              const z = l1 * S[a + 2] + l2 * S[b + 2] + l3 * S[c + 2], k = y * VW + x; if (z < zb[k]) { zb[k] = z; id[k] = pi + 1; }
            }
          }
        });
        // Abstand (px) jedes Bildpunkts zum Rand seines Teils: Randpunkte mischen Hintergrund/Nachbarteil -> meiden
        const dist = new Uint8Array(VW * VH);
        for (let k = 0; k < VW * VH; k++) dist[k] = id[k] ? 255 : 0;
        for (let y = 0; y < VH; y++) for (let x = 0; x < VW; x++) { const k = y * VW + x; if (!dist[k]) continue; let m = dist[k];
          if (x > 0) m = Math.min(m, id[k - 1] === id[k] ? dist[k - 1] + 1 : 1); else m = 1; if (y > 0) m = Math.min(m, id[k - VW] === id[k] ? dist[k - VW] + 1 : 1); else m = 1; dist[k] = m; }
        for (let y = VH - 1; y >= 0; y--) for (let x = VW - 1; x >= 0; x--) { const k = y * VW + x; if (!dist[k]) continue; let m = dist[k];
          if (x < VW - 1) m = Math.min(m, id[k + 1] === id[k] ? dist[k + 1] + 1 : 1); else m = 1; if (y < VH - 1) m = Math.min(m, id[k + VW] === id[k] ? dist[k + VW] + 1 : 1); else m = 1; dist[k] = m; }
        return {yaw, ox, cam, zb, id, dist, scr, wp, names};
      });
    }
    // Aussenseite eines Teils (zum Ausschliessen der Innenseite, z. B. Ärmel innen, Kragen innen)
    function aussen(M, name) {
      const pos = M.parts[name].position, n = pos.length / 3;
      if (/^sleeve|^cuff/.test(name)) {   // Röhre: Achse über Hauptrichtung der Punkte
        let m = [0, 0, 0]; for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) m[c] += pos[i * 3 + c] / n;
        const C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
        for (let i = 0; i < n; i++) { const d = [pos[i * 3] - m[0], pos[i * 3 + 1] - m[1], pos[i * 3 + 2] - m[2]]; for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) C[a][b] += d[a] * d[b]; }
        let v = [1, -0.5, 0]; for (let k = 0; k < 30; k++) { const w = [0, 1, 2].map(a => C[a][0] * v[0] + C[a][1] * v[1] + C[a][2] * v[2]), l = Math.hypot(...w) || 1; v = w.map(q => q / l); }
        return p => { const d = [p[0] - m[0], p[1] - m[1], p[2] - m[2]], t = d[0] * v[0] + d[1] * v[1] + d[2] * v[2]; return [d[0] - t * v[0], d[1] - t * v[1], d[2] - t * v[2]]; };
      }
      if (name === 'bg' || name === 'band' || name === 'hood' || name === 'hoodRim') return p => [p[0], 0, p[2]];   // Ring um den Hals/Körper
      return null;
    }
    // Karte eines Teils: je Gitterpunkt (GRID/cm) und Ansicht die Bildkoordinate in der Vorlage und wie frontal die Stelle zu sehen ist
    function karte(M, V, name, wc, hc, nur) {
      const p = M.parts[name], uv = p.uv, I = p.index, gw = Math.max(2, Math.round(wc * GRID)), gh = Math.max(2, Math.round(hc * GRID)), n = gw * gh, out = aussen(M, name);
      const res = V.map(() => ({x: new Float32Array(n).fill(-1), y: new Float32Array(n), f: new Float32Array(n)}));
      V.forEach((v, vi) => {
        if (nur != null && nur !== vi) return;
        const S = v.scr[name], Wp = v.wp[name], pos = p.position, pid = v.names.indexOf(name) + 1, R = res[vi];
        for (let t = 0; t < I.length; t += 3) {
          const ia = I[t], ib = I[t + 1], ic = I[t + 2];
          const ua = uv[ia * 2] * gw, va = (1 - uv[ia * 2 + 1]) * gh, ub = uv[ib * 2] * gw, vb = (1 - uv[ib * 2 + 1]) * gh, uc = uv[ic * 2] * gw, vc = (1 - uv[ic * 2 + 1]) * gh;
          // Normale (Modellraum), auf die Aussenseite gedreht; dann in die Ansicht gedreht und mit der Blickrichtung verglichen
          const A = [pos[ia * 3], pos[ia * 3 + 1], pos[ia * 3 + 2]], B = [pos[ib * 3], pos[ib * 3 + 1], pos[ib * 3 + 2]], Cc = [pos[ic * 3], pos[ic * 3 + 1], pos[ic * 3 + 2]];
          const e1 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], e2 = [Cc[0] - A[0], Cc[1] - A[1], Cc[2] - A[2]];
          let nn = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]; const nl = Math.hypot(...nn); if (!(nl > 1e-12)) continue;
          const m = [(A[0] + B[0] + Cc[0]) / 3, (A[1] + B[1] + Cc[1]) / 3, (A[2] + B[2] + Cc[2]) / 3];
          if (out) { const o = out(m); if (nn[0] * o[0] + nn[1] * o[1] + nn[2] * o[2] < 0) nn = nn.map(q => -q); }
          const nw = v.cam.rot(nn[0] / nl, nn[1] / nl, nn[2] / nl), mw = [Wp[ia * 3] + Wp[ib * 3] + Wp[ic * 3], Wp[ia * 3 + 1] + Wp[ib * 3 + 1] + Wp[ic * 3 + 1], Wp[ia * 3 + 2] + Wp[ib * 3 + 2] + Wp[ic * 3 + 2]].map(q => q / 3);
          const dv = [v.cam.C[0] - mw[0], v.cam.C[1] - mw[1], v.cam.C[2] - mw[2]], dl = Math.hypot(...dv);
          let fac = (nw[0] * dv[0] + nw[1] * dv[1] + nw[2] * dv[2]) / dl;
          if (out) { if (fac <= 0) continue; } else fac = Math.abs(fac);   // Innenseite nie übernehmen
          const den = (vb - vc) * (ua - uc) + (uc - ub) * (va - vc); if (Math.abs(den) < 1e-12) continue;
          const x0 = Math.max(0, Math.floor(Math.min(ua, ub, uc))), x1 = Math.min(gw - 1, Math.ceil(Math.max(ua, ub, uc)));
          const y0 = Math.max(0, Math.floor(Math.min(va, vb, vc))), y1 = Math.min(gh - 1, Math.ceil(Math.max(va, vb, vc)));
          for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
            const px = x + 0.5, py = y + 0.5, l1 = ((vb - vc) * (px - uc) + (uc - ub) * (py - vc)) / den, l2 = ((vc - va) * (px - uc) + (ua - uc) * (py - vc)) / den, l3 = 1 - l1 - l2;
            if (l1 < -1e-4 || l2 < -1e-4 || l3 < -1e-4) continue;
            const sx = l1 * S[ia * 3] + l2 * S[ib * 3] + l3 * S[ic * 3], sy = l1 * S[ia * 3 + 1] + l2 * S[ib * 3 + 1] + l3 * S[ic * 3 + 1], sz = l1 * S[ia * 3 + 2] + l2 * S[ib * 3 + 2] + l3 * S[ic * 3 + 2];
            const kx = Math.min(VW - 1, Math.max(0, Math.floor(sx))), ky = Math.min(VH - 1, Math.max(0, Math.floor(sy)));
            // sichtbar: in der Umgebung zeigt der Tiefenpuffer genau dieses Teil in (fast) gleicher Tiefe
            let ok = false;
            for (let dy = -1; dy <= 1 && !ok; dy++) for (let dx = -1; dx <= 1 && !ok; dx++) { const qx = kx + dx, qy = ky + dy; if (qx < 0 || qy < 0 || qx >= VW || qy >= VH) continue; const q = qy * VW + qx; if (v.id[q] === pid && sz <= v.zb[q] + 0.6) ok = true; }
            if (!ok) continue;
            // nahe am Umriss des Teils (Hintergrund, Kragen, Knopfleiste, Körper/Ärmel-Grenze) weniger bzw. gar nicht vertrauen
            const rd = v.id[ky * VW + kx] === pid ? v.dist[ky * VW + kx] : 0, fe = fac * ramp(1.5, 4.5, rd);
            if (fe <= 0) continue;
            const k = y * gw + x; if (fe > R.f[k]) { R.x[k] = sx + v.ox; R.y[k] = sy; R.f[k] = fe; } continue;
            if (fac > R.f[k]) { R.x[k] = sx + v.ox; R.y[k] = sy; R.f[k] = fac; }
          }
        }
      });
      return {gw, gh, wc, hc, v: res};
    }
    const cache = {};
    function projektion(modell) {
      return cache[modell] || (cache[modell] = (async () => {
        const M = await modell3d(modell), V = ansichten(M);
        const mask = new Uint8Array(IW * IH), teilId = new Uint8Array(IW * IH);
        for (const v of V) for (let y = 0; y < VH; y++) for (let x = 0; x < VW; x++) { const k = v.id[y * VW + x]; if (k) { mask[y * IW + x + v.ox] = 1; teilId[y * IW + x + v.ox] = k; } }
        return {M, V, mask, teilId, names: V[0].names, karten: {}};
      })().catch(e => { delete cache[modell]; throw e; }));
    }
    function karteFuer(P, name, wc, hc, nur) { const k = name + ':' + wc + 'x' + hc + ':' + nur; return P.karten[k] || (P.karten[k] = karte(P.M, P.V, name, wc, hc, nur)); }

    // ---------------------------------------------------------------- Bilder
    async function pixel(src) {
      const bmp = src instanceof ImageBitmap ? src : await createImageBitmap(src);
      const c = canvas(IW, IH), x = c.getContext('2d', {willReadFrequently: true}); x.imageSmoothingQuality = 'high'; x.drawImage(bmp, 0, 0, IW, IH);
      if (!(src instanceof ImageBitmap)) bmp.close?.();
      const d = x.getImageData(0, 0, IW, IH).data; c.width = c.height = 1; return d;
    }
    const vorlagen = {};
    const vorlage = prof => vorlagen[prof.vorlage] || (vorlagen[prof.vorlage] = fetch(url(prof.vorlage), {cache: 'force-cache'}).then(r => { if (!r.ok) throw Error('Vorlage fehlt'); return r.blob(); }).then(pixel).catch(e => { delete vorlagen[prof.vorlage]; throw e; }));
    // Hintergrund (vom Rand her erreichbar, ähnlich der Eckfarbe) -> Shirt-Maske des Kundenbilds
    function shirtMaske(d) {
      const n = IW * IH, m = new Uint8Array(n).fill(1), seen = new Uint8Array(n), st = new Int32Array(n);
      const ref = [[3, 3], [IW - 4, 3], [3, IH - 4], [IW - 4, IH - 4]].map(([x, y]) => (y * IW + x) * 4);
      const bg = [0, 1, 2].map(c => ref.map(i => d[i + c]).sort((a, b) => a - b)[1]);
      let sp = 0; const push = k => { if (!seen[k]) { seen[k] = 1; st[sp++] = k; } };
      for (let x = 0; x < IW; x++) { push(x); push((IH - 1) * IW + x); } for (let y = 0; y < IH; y++) { push(y * IW); push(y * IW + IW - 1); }
      while (sp) {
        const k = st[--sp], i = k * 4; const dd = Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]);
        // Verlauf/Vignette erlaubt: Vergleich mit der Grundfarbe UND mit Grau gleicher Helligkeit
        const g = (d[i] + d[i + 1] + d[i + 2]) / 3, grau = Math.abs(d[i] - g) + Math.abs(d[i + 1] - g) + Math.abs(d[i + 2] - g);
        if (dd > 60 && !(grau < 18 && Math.abs(g - (bg[0] + bg[1] + bg[2]) / 3) < 45)) continue;
        m[k] = 0; const x = k % IW;
        if (x > 0) push(k - 1); if (x < IW - 1) push(k + 1); if (k >= IW) push(k - IW); if (k < n - IW) push(k + IW);
      }
      return {m, bg};
    }
    // Umriss-Masse je Ansicht: Kragen oben und Saum unten (Mitte), Körperbreite auf 70 % Höhe
    function masse(m, half) {
      const x0 = half * VW, cx = x0 + VW / 2; let top = -1, bot = -1;
      for (let y = 0; y < IH && top < 0; y++) for (let x = cx - 40; x <= cx + 40; x += 4) if (m[y * IW + x]) { top = y; break; }
      for (let y = IH - 1; y >= 0 && bot < 0; y--) for (let x = cx - 40; x <= cx + 40; x += 4) if (m[y * IW + x]) { bot = y; break; }
      if (top < 0 || bot <= top) return null;
      const row = Math.round(top + (bot - top) * 0.7); let l = cx, r = cx;
      if (!m[row * IW + cx]) return null;
      while (l > x0 && m[row * IW + l - 1]) l--; while (r < x0 + VW - 1 && m[row * IW + r + 1]) r++;
      return {top, bot, l, r};
    }
    // Das gemalte Shirt sitzt leicht anders als die Vorlage: je Ansicht Massstab + Verschiebung (Vorlage -> Kundenbild).
    // Startwert aus Kragen/Saum/Körperbreite, dann Feinsuche auf grösste Übereinstimmung der ganzen Umrissflächen.
    function ausrichtung(P, img) {
      const im = shirtMaske(img).m, res = [], S = 4, w = IW / S, h = IH / S;
      const klein = m => { const o = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) o[y * w + x] = m[(y * S + 2) * IW + x * S + 2]; return o; };
      const tm = klein(P.mask), ib = klein(im);
      const iou = (half, t) => { let a = 0, u = 0; for (let y = 0; y < h; y++) for (let x = half * w / 2; x < (half + 1) * w / 2; x++) {
        const xi = Math.round(((x * S + 2) * t.sx + t.tx - 2) / S), yi = Math.round(((y * S + 2) * t.sy + t.ty - 2) / S), A = tm[y * w + x], B = xi >= 0 && yi >= 0 && xi < w && yi < h ? ib[yi * w + xi] : 0; if (A && B) a++; if (A || B) u++; } return u ? a / u : 0; };
      for (const half of [0, 1]) {
        const a = masse(P.mask, half), b = masse(im, half); let t = {sx: 1, sy: 1, tx: 0, ty: 0};
        if (a && b) {
          const sx = (b.r - b.l) / Math.max(1, a.r - a.l), sy = (b.bot - b.top) / Math.max(1, a.bot - a.top), cxA = (a.l + a.r) / 2, cxB = (b.l + b.r) / 2;
          if (Math.abs(sx - 1) < 0.12 && Math.abs(sy - 1) < 0.12 && Math.abs(cxB - cxA) < 70 && Math.abs(b.top - a.top) < 70) t = {sx, sy, tx: cxB - cxA * sx, ty: b.top - a.top * sy};
        }
        const start = iou(half, {sx: 1, sy: 1, tx: 0, ty: 0});
        let best = iou(half, t); if (start >= best) { t = {sx: 1, sy: 1, tx: 0, ty: 0}; best = start; }
        // Feinsuche (Koordinatenabstieg); Mitte der Ansicht als Drehpunkt für den Massstab
        const cx = half * VW + VW / 2, cy = IH / 2;
        for (const st of [0.02, 0.01, 0.005, 0.0025]) for (let it = 0; it < 12; it++) {
          let moved = false;
          for (const [k, dv] of [['sx', st], ['sx', -st], ['sy', st], ['sy', -st], ['tx', st * 400], ['tx', -st * 400], ['ty', st * 400], ['ty', -st * 400]]) {
            const n = {...t}; if (k === 'sx') { n.sx += dv; n.tx -= dv * cx; } else if (k === 'sy') { n.sy += dv; n.ty -= dv * cy; } else n[k] += dv;
            if (Math.abs(n.sx - 1) > 0.15 || Math.abs(n.sy - 1) > 0.15) continue;
            const v = iou(half, n); if (v > best + 1e-5) { best = v; t = n; moved = true; }
          }
          if (!moved) break;
        }
        res.push({...t, ok: best > 0.85, iou: best});
      }
      // Kundenbild-Maske um 2 px verkleinert: dort ist sicher Stoff (Randpixel mischen Hintergrund)
      const er = new Uint8Array(IW * IH);
      for (let y = 2; y < IH - 2; y++) for (let x = 2; x < IW - 2; x++) { const k = y * IW + x; er[k] = im[k] && im[k - 2] && im[k + 2] && im[k - 2 * IW] && im[k + 2 * IW] ? 1 : 0; }
      return {t: res, iou: (res[0].iou + res[1].iou) / 2, stoff: er};
    }
    // Helligkeit der leeren Vorlage (Licht/Falten) -> Aufhellung für das Kundenbild (nur aufhellen, begrenzt)
    function licht(tpl, mask) {
      const L = new Float32Array(IW * IH), ref = [0, 0];
      for (const half of [0, 1]) {
        const vals = [];
        for (let y = 0; y < IH; y += 3) for (let x = half * VW; x < (half + 1) * VW; x += 3) { const k = y * IW + x; if (mask[k]) vals.push((tpl[k * 4] + tpl[k * 4 + 1] + tpl[k * 4 + 2]) / 3); }
        vals.sort((p, q) => p - q); ref[half] = vals[Math.floor(vals.length * 0.9)] || 230;
      }
      // leicht geglättet (Struktur/Rauschen der Vorlage nicht ins Druckbild übertragen)
      const raw = new Float32Array(IW * IH); for (let k = 0; k < IW * IH; k++) raw[k] = (tpl[k * 4] + tpl[k * 4 + 1] + tpl[k * 4 + 2]) / 3;
      const tmp = new Float32Array(IW * IH), r = 3;
      for (let y = 0; y < IH; y++) { let s = 0; for (let x = -r; x <= r; x++) s += raw[y * IW + Math.min(IW - 1, Math.max(0, x))]; for (let x = 0; x < IW; x++) { tmp[y * IW + x] = s / (2 * r + 1); s += raw[y * IW + Math.min(IW - 1, x + r + 1)] - raw[y * IW + Math.max(0, x - r)]; } }
      for (let x = 0; x < IW; x++) { let s = 0; for (let y = -r; y <= r; y++) s += tmp[Math.min(IH - 1, Math.max(0, y)) * IW + x]; for (let y = 0; y < IH; y++) { L[y * IW + x] = s / (2 * r + 1); s += tmp[Math.min(IH - 1, y + r + 1) * IW + x] - tmp[Math.max(0, y - r) * IW + x]; } }
      return {L, ref};
    }
    const STAERKE = 0.85, MAXGAIN = 1.7;
    // Catmull-Rom-Abtastung (scharf, ohne Farbverschiebung)
    const wcr = t => { const t2 = t * t, t3 = t2 * t; return [-0.5 * t3 + t2 - 0.5 * t, 1.5 * t3 - 2.5 * t2 + 1, -1.5 * t3 + 2 * t2 + 0.5 * t, 0.5 * t3 - 0.5 * t2]; };
    function bikubisch(d, x, y, o) {
      x = Math.min(IW - 1.001, Math.max(0, x - 0.5)); y = Math.min(IH - 1.001, Math.max(0, y - 0.5));
      const ix = Math.floor(x), iy = Math.floor(y), wx = wcr(x - ix), wy = wcr(y - iy);
      for (let c = 0; c < 3; c++) {
        let s = 0;
        for (let j = 0; j < 4; j++) { const yy = Math.min(IH - 1, Math.max(0, iy - 1 + j)) * IW; let r = 0; for (let i = 0; i < 4; i++) r += wx[i] * d[(yy + Math.min(IW - 1, Math.max(0, ix - 1 + i))) * 4 + c]; s += wy[j] * r; }
        o[c] = s < 0 ? 0 : s > 255 ? 255 : s;
      }
    }
    // ---------------------------------------------------------------- Auffüllen unsichtbarer Stellen
    // 1. Nächster sichtbarer Punkt je Stelle (Vektor-Abstandstransformation, 2 Durchläufe)
    function naechste(valid, w, h) {
      const nx = new Int32Array(w * h).fill(-1), ny = new Int32Array(w * h);
      for (let k = 0; k < w * h; k++) if (valid[k]) { nx[k] = k % w; ny[k] = (k / w) | 0; }
      const d2 = (k, x, y) => nx[k] < 0 ? Infinity : (nx[k] - x) ** 2 + (ny[k] - y) ** 2;
      const pass = (y0, y1, sy, x0, x1, sx, nb) => {
        for (let y = y0; y !== y1; y += sy) for (let x = x0; x !== x1; x += sx) {
          const k = y * w + x; let best = d2(k, x, y);
          for (const [dx, dy] of nb) { const qx = x + dx, qy = y + dy; if (qx < 0 || qy < 0 || qx >= w || qy >= h) continue; const q = qy * w + qx; if (nx[q] < 0) continue; const dd = (nx[q] - x) ** 2 + (ny[q] - y) ** 2; if (dd < best) { best = dd; nx[k] = nx[q]; ny[k] = ny[q]; } }
        }
      };
      pass(0, h, 1, 0, w, 1, [[-1, 0], [-1, -1], [0, -1], [1, -1]]); pass(0, h, 1, w - 1, -1, -1, [[1, 0]]);
      pass(h - 1, -1, -1, w - 1, -1, -1, [[1, 0], [1, 1], [0, 1], [-1, 1]]); pass(h - 1, -1, -1, 0, w, 1, [[-1, 0]]);
      return {nx, ny};
    }
    // 2. Weiche Füllung (Pull-Push-Pyramide) für weiter entfernte Stellen
    function weich(col, valid, w, h) {
      const lv = [{c: col, a: Float32Array.from(valid, v => v ? 1 : 0), w, h}];
      while (lv[lv.length - 1].w > 2 || lv[lv.length - 1].h > 2) {
        const p = lv[lv.length - 1], W2 = Math.max(1, Math.ceil(p.w / 2)), H2 = Math.max(1, Math.ceil(p.h / 2)), c = new Float32Array(W2 * H2 * 3), a = new Float32Array(W2 * H2);
        for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) { const k = y * p.w + x, q = (y >> 1) * W2 + (x >> 1), al = p.a[k]; if (!al) continue; a[q] += al; for (let i = 0; i < 3; i++) c[q * 3 + i] += p.c[k * 3 + i] * al; }
        for (let q = 0; q < W2 * H2; q++) if (a[q]) { for (let i = 0; i < 3; i++) c[q * 3 + i] /= a[q]; a[q] = Math.min(1, a[q]); }
        lv.push({c, a, w: W2, h: H2});
        if (lv.length > 14) break;
      }
      for (let l = lv.length - 2; l >= 0; l--) {
        const p = lv[l], q = lv[l + 1];
        for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
          const k = y * p.w + x; if (p.a[k] >= 1) continue;
          // bilinear aus der gröberen Stufe
          const fx = Math.min(q.w - 1, Math.max(0, (x - 0.5) / 2)), fy = Math.min(q.h - 1, Math.max(0, (y - 0.5) / 2)), x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(q.w - 1, x0 + 1), y1 = Math.min(q.h - 1, y0 + 1), ax = fx - x0, ay = fy - y0;
          const al = p.a[k];
          for (let i = 0; i < 3; i++) {
            const v = (q.c[(y0 * q.w + x0) * 3 + i] * (1 - ax) + q.c[(y0 * q.w + x1) * 3 + i] * ax) * (1 - ay) + (q.c[(y1 * q.w + x0) * 3 + i] * (1 - ax) + q.c[(y1 * q.w + x1) * 3 + i] * ax) * ay;
            p.c[k * 3 + i] = p.c[k * 3 + i] * al + v * (1 - al);
          }
          p.a[k] = 1;
        }
      }
      return lv[0].c;
    }
    // ---------------------------------------------------------------- ein Druckteil
    // conf: wie sicher die Stelle aus dem Bild kommt (frontal = 1, streifend/verdeckt = 0)
    function druckteil(K, img, tpl, A, Li, opt = {}) {
      const {gw, gh, wc, hc} = K, n = gw * gh, col = new Float32Array(n * 3), al = new Float32Array(n), o = [0, 0, 0];
      const F0 = opt.f0 ?? 0.16, F1 = opt.f1 ?? 0.42;
      const angleich = [[1, 0], [1, 0], [1, 0]];   // Farbangleich der Rückansicht an die Vorderansicht (je Kanal a*x+b)
      // Farbe an Bildstelle (x, y der Vorlage) inkl. Ausrichtung und Licht-Ausgleich
      const farbe = (x, y, out, roh) => {
        const half = x < VW ? 0 : 1, t = A.t[half]; bikubisch(img, x * t.sx + t.tx, y * t.sy + t.ty, out);
        const kk = Math.min(IH - 1, Math.max(0, Math.round(y - 0.5))) * IW + Math.min(IW - 1, Math.max(0, Math.round(x - 0.5)));
        const g = 1 + (Math.min(MAXGAIN, Math.max(1, Li.ref[half] / Math.max(1, Li.L[kk]))) - 1) * STAERKE;
        for (let c = 0; c < 3; c++) { let v = out[c] * g; if (half && !roh) v = v * angleich[c][0] + angleich[c][1]; out[c] = v < 0 ? 0 : v > 255 ? 255 : v; }
      };
      // Ärmel: Vorder- und Rückansicht sehen die Ärmel-Oberkante beide. Dort die Farben beider Ansichten vergleichen und
      // die Rückansicht angleichen (Licht im KI-Bild ist hinten anders) -> keine Kante in der Ärmelmitte.
      const istStoff = (x, y) => { const t = A.t[x < VW ? 0 : 1], xi = Math.round(x * t.sx + t.tx - 0.5), yi = Math.round(y * t.sy + t.ty - 0.5); return xi >= 0 && yi >= 0 && xi < IW && yi < IH && A.stoff[yi * IW + xi] === 1; };
      const mische = (get, out) => {
        let wsum = 0, best = 0, c0 = 0, c1 = 0, c2 = 0;
        for (let vi = 0; vi < K.v.length; vi++) {
          const s = get(K.v[vi]); if (!s || !istStoff(s[0], s[1])) continue;
          const w = ramp(F0, F1, s[2]); if (w <= 0) continue;
          const ww = w ** 4; farbe(s[0], s[1], o); c0 += o[0] * ww; c1 += o[1] * ww; c2 += o[2] * ww; wsum += ww; if (w > best) best = w;
        }
        if (wsum > 0) { out[0] = c0 / wsum; out[1] = c1 / wsum; out[2] = c2 / wsum; }
        return best;
      };
      if (K.v.length > 1) {
        const pa = [], pb = [], o1 = [0, 0, 0], o2 = [0, 0, 0];
        for (let k = 0; k < n; k += 2) { const a = K.v[0], b = K.v[1]; if (a.x[k] < 0 || b.x[k] < 0 || a.f[k] < 0.12 || b.f[k] < 0.12 || !istStoff(a.x[k], a.y[k]) || !istStoff(b.x[k], b.y[k])) continue; farbe(a.x[k], a.y[k], o1, true); farbe(b.x[k], b.y[k], o2, true); pa.push(o1.slice()); pb.push(o2.slice()); }
        if (pa.length > 60) for (let c = 0; c < 3; c++) {
          const xs = pb.map(v => v[c]), ys = pa.map(v => v[c]), mx = xs.reduce((s, v) => s + v, 0) / xs.length, my = ys.reduce((s, v) => s + v, 0) / ys.length;
          let sxy = 0, sxx = 0; for (let i = 0; i < xs.length; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; }
          const a = Math.min(1.35, Math.max(0.75, sxx > 1 ? sxy / sxx : 1)); angleich[c] = [a, Math.max(-60, Math.min(60, my - a * mx))];
        }
      }
      // Mischung der Ansichten an einem Punkt: Gewicht = Frontalität (weich) hoch 4 -> praktisch immer EINE Ansicht
      // a) Gitter (8 Punkte/cm): Farbe und Sicherheit (1 = frontal sichtbar, 0 = verdeckt)
      const at = k => V => V.x[k] < 0 ? null : [V.x[k], V.y[k], V.f[k]], tmp = [0, 0, 0];
      for (let k = 0; k < n; k++) { const b = mische(at(k), tmp); if (b > 0) { col[k * 3] = tmp[0]; col[k * 3 + 1] = tmp[1]; col[k * 3 + 2] = tmp[2]; al[k] = ramp(0.25, 0.9, b); } }
      // Sicherheit weich machen (2x Kastenfilter 5x5, nie über den Messwert hinaus): ruhige statt ausgefranster Übergänge
      for (let r = 0; r < 2; r++) { const t = new Float32Array(n); for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { let s2 = 0, c2 = 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const yy = y + j, xx = x + i; if (yy < 0 || xx < 0 || yy >= gh || xx >= gw) continue; s2 += al[yy * gw + xx]; c2++; } t[y * gw + x] = Math.min(al[y * gw + x], s2 / c2); } al.set(t); }
      for (let k = 0; k < n; k++) al[k] = Math.min(1, al[k] * 1.08);
      const seed = Uint8Array.from(al, a => a >= 0.999 ? 1 : 0); let ns = 0; for (const v of seed) ns += v;
      if (ns < n * 0.02) return null;
      // b) unsichtbare Stellen: aus der Nachbarschaft gespiegelt fortsetzen (Muster läuft weiter, ohne ganze Motive zu
      //    verdoppeln: höchstens spiegelCm weit), weiter weg weich auffüllen. Nie Grau, nie leer.
      const {nx, ny} = naechste(seed, gw, gh), soft = weich(Float32Array.from(col, (v, i) => seed[(i / 3) | 0] ? v : 0), seed, gw, gh);
      const fill = new Float32Array(n * 3), MIR = (opt.spiegelCm ?? 2.5) * GRID;
      for (let k = 0; k < n; k++) {
        if (seed[k]) { fill[k * 3] = col[k * 3]; fill[k * 3 + 1] = col[k * 3 + 1]; fill[k * 3 + 2] = col[k * 3 + 2]; continue; }
        const x = k % gw, y = (k / gw) | 0, px = nx[k], py = ny[k];
        let r = soft[k * 3], g = soft[k * 3 + 1], b = soft[k * 3 + 2];
        if (opt.stoff) {   // Hintergrund-Stoff des Designs in echter Grösse (nahtlos), statt verwischter Farbe
          const S2 = opt.stoff, tx = Math.floor(((x + 0.5) / GRID * S2.pxCm) % S2.w), ty = Math.floor(((y + 0.5) / GRID * S2.pxCm) % S2.h), q = (ty * S2.w + tx) * 4;
          const wst = opt.stoffAnteil ?? 0.85; r = S2.d[q] * wst + r * (1 - wst); g = S2.d[q + 1] * wst + g * (1 - wst); b = S2.d[q + 2] * wst + b * (1 - wst);
        }
        if (px >= 0) {
          const near = 1 - ramp(MIR * 0.6, MIR, Math.hypot(px - x, py - y)), mx = 2 * px - x, my = 2 * py - y;
          if (near > 0) {
            const q = mx >= 0 && my >= 0 && mx < gw && my < gh && seed[my * gw + mx] ? my * gw + mx : py * gw + px;
            r = col[q * 3] * near + r * (1 - near); g = col[q * 3 + 1] * near + g * (1 - near); b = col[q * 3 + 2] * near + b * (1 - near);
          }
        }
        fill[k * 3] = r; fill[k * 3 + 1] = g; fill[k * 3 + 2] = b;
      }
      // c) Druckbild in voller Auflösung: Karte bilinear, Farbe bikubisch direkt aus dem Kundenbild; Übergang zur Füllung nach Sicherheit
      const c = canvas(Math.round(wc * OUT), Math.round(hc * OUT)), ctx = c.getContext('2d'), W = c.width, H = c.height, im = ctx.createImageData(W, H), od = im.data, d3 = [0, 0, 0];
      const ks = [0, 0, 0, 0], ws = [0, 0, 0, 0];
      const zwischen = V => { let sx = 0, sy = 0, sf = 0, sw = 0; for (let q = 0; q < 4; q++) { const kk = ks[q]; if (V.x[kk] < 0) continue; sx += V.x[kk] * ws[q]; sy += V.y[kk] * ws[q]; sf += V.f[kk] * ws[q]; sw += ws[q]; } return sw > 0.999 ? [sx, sy, sf] : null; };
      for (let j = 0; j < H; j++) {
        const gy = Math.min(gh - 1, Math.max(0, (j + 0.5) / H * gh - 0.5)), y0 = Math.floor(gy), y1 = Math.min(gh - 1, y0 + 1), ay = gy - y0;
        for (let i = 0; i < W; i++) {
          const gx = Math.min(gw - 1, Math.max(0, (i + 0.5) / W * gw - 0.5)), x0 = Math.floor(gx), x1 = Math.min(gw - 1, x0 + 1), ax = gx - x0;
          ks[0] = y0 * gw + x0; ks[1] = y0 * gw + x1; ks[2] = y1 * gw + x0; ks[3] = y1 * gw + x1;
          ws[0] = (1 - ax) * (1 - ay); ws[1] = ax * (1 - ay); ws[2] = (1 - ax) * ay; ws[3] = ax * ay;
          let fr = 0, fg = 0, fb = 0, a = 0;
          for (let q = 0; q < 4; q++) { const kk = ks[q], w = ws[q]; fr += fill[kk * 3] * w; fg += fill[kk * 3 + 1] * w; fb += fill[kk * 3 + 2] * w; a += al[kk] * w; }
          let r = fr, g = fg, b = fb;
          if (a > 0.01 && mische(zwischen, d3) > 0) { r = d3[0] * a + fr * (1 - a); g = d3[1] * a + fg * (1 - a); b = d3[2] * a + fb * (1 - a); }
          const p = (j * W + i) * 4; od[p] = r; od[p + 1] = g; od[p + 2] = b; od[p + 3] = 255;
        }
      }
      ctx.putImageData(im, 0, 0);
      return {canvas: c, sichtbar: ns / n, al, gw, gh};
    }
    // Median-Farbe der Bildpunkte eines 3D-Teils (z. B. Knopfleiste, Reissverschluss, Bündchen)
    function teilFarbe(P, img, A, names) {
      const ids = names.map(nm => P.names.indexOf(nm) + 1).filter(Boolean); if (!ids.length) return null;
      const cs = [];
      for (let y = 0; y < IH; y += 2) for (let x = 0; x < IW; x += 2) {
        if (!ids.includes(P.teilId[y * IW + x])) continue;
        const t = A.t[x < VW ? 0 : 1], xi = Math.round(x * t.sx + t.tx), yi = Math.round(y * t.sy + t.ty); if (xi < 0 || yi < 0 || xi >= IW || yi >= IH) continue;
        const i = (yi * IW + xi) * 4; cs.push([img[i], img[i + 1], img[i + 2]]);
      }
      if (cs.length < 8) return null;
      const med = [0, 1, 2].map(c => cs.map(v => v[c]).sort((p, q) => p - q)[cs.length >> 1]);
      const near = cs.filter(v => Math.hypot(v[0] - med[0], v[1] - med[1], v[2] - med[2]) < 45);
      const m = [0, 1, 2].map(c => near.reduce((a, v) => a + v[c], 0) / Math.max(1, near.length));
      const weiss = Math.min(...m) >= 205 && Math.max(...m) - Math.min(...m) < 16;
      return {hex: weiss ? '#ffffff' : '#' + m.map(v => Math.round(v).toString(16).padStart(2, '0')).join(''), plain: near.length >= cs.length * 0.6};
    }
    // Stoffkachel (nahtlos, 4-fach gespiegelt) aus einem Druckteil-Ausschnitt (für Hoodie-Kapuze/Bündchen/Hüftbund)
    function kachel(src, wcm, hcm, fx, fy, fw, fh) {
      const tw = Math.max(8, Math.round(wcm * fw * OUT)), th = Math.max(8, Math.round(hcm * fh * OUT)), sx = Math.round(wcm * fx * OUT), sy = Math.round(hcm * fy * OUT);
      const t = canvas(tw * 2, th * 2), x = t.getContext('2d');
      for (const [a, b] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { x.save(); x.translate(a < 0 ? tw * 2 : 0, b < 0 ? th * 2 : 0); x.scale(a, b); x.drawImage(src, sx, sy, tw, th, 0, 0, tw, th); x.restore(); }
      t.tileCm = 2 * tw / OUT; return t;
    }
    // Hintergrund-Stoff (nahtlose Kachel, 4-fach gespiegelt) aus dem Rückenteil: Kandidaten an den Seiten (dort liegt der
    // Hintergrund, nicht das Hauptmotiv), nur sicher sichtbare Stellen; gewählt wird die, deren Farben am besten zu den
    // Seitenstreifen passen. Einfarbiger Hintergrund -> einfarbige Kachel.
    function stoffKachel(bc, R, [wcm, hcm]) {
      const bx = bc.getContext('2d', {willReadFrequently: true}), BW = bc.width, BH = bc.height;
      const hist = (x0, y0, w, h) => { const d = bx.getImageData(x0, y0, w, h).data, hs = new Float32Array(64); let n = 0; for (let i = 0; i < d.length; i += 12) { hs[(d[i] >> 6) << 4 | (d[i + 1] >> 6) << 2 | (d[i + 2] >> 6)]++; n++; } return hs.map(v => v / n); };
      const r1 = hist(0, Math.round(BH * 0.3), Math.round(BW * 0.14), Math.round(BH * 0.6)), r2 = hist(Math.round(BW * 0.86), Math.round(BH * 0.3), Math.round(BW * 0.14), Math.round(BH * 0.6)), ref = r1.map((v, i) => (v + r2[i]) / 2);
      const sicher = (fx, fy, fw, fh) => { let m = 1; for (let y = Math.floor(fy * R.gh); y < (fy + fh) * R.gh; y++) for (let x = Math.floor(fx * R.gw); x < (fx + fw) * R.gw; x++) m = Math.min(m, R.al[y * R.gw + x]); return m; };
      let best = null;
      for (const fy of [0.3, 0.42, 0.54, 0.66, 0.78]) for (const fx of [0.05, 0.1, 0.72, 0.77]) {
        const fw = 0.18, fh = 0.12; if (sicher(fx, fy, fw, fh) < 0.99) continue;
        const h = hist(Math.round(fx * BW), Math.round(fy * BH), Math.round(fw * BW), Math.round(fh * BH)); let dd = 0; for (let i = 0; i < 64; i++) dd += Math.abs(h[i] - ref[i]);
        if (!best || dd < best.dd) best = {fx, fy, fw, fh, dd};
      }
      best = best || {fx: 0.06, fy: 0.5, fw: 0.18, fh: 0.12};
      const t = kachel(bc, wcm, hcm, best.fx, best.fy, best.fw, best.fh); t.info = {x: best.fx, y: best.fy}; return t;
    }
    // ================================================================ R18b: Hintergrund und Motive getrennt
    // Erfahrung mit der echten KI (Elefanten-Polo 12.12.2026): Die KI malt die Motive frei ins Vorschaubild – auf jeden
    // Ärmel in JEDER Ansicht einen Kopf, Kragen etwas anders als im 3D-Modell, Ärmelmotive ragen auf den Körper. Eine reine
    // Rückprojektion übernimmt das alles (2 Köpfe je Ärmel, Kragenreste am Hals, Fetzen an der Seitennaht, wellige Streifen).
    // Darum werden Hintergrund und Motive getrennt:
    //  1. Hintergrund-Stoff: Farben (Palette) und Wiederholung (Periode) aus dem Rückenteil -> gerade, durchgehende Kachel,
    //     auf allen Teilen ab Saum gleich angesetzt (Streifen laufen über die Seitennähte weiter).
    //  2. Motive = was sich klar vom Stoff unterscheidet (zusammenhängend, Löcher gefüllt). Kleine Reste am Rand des Teils
    //     (Kragen, Seitennaht, Armloch) werden verworfen.
    //  3. Ärmel: genau EIN Motiv, aus der Ansicht, in der es am vollständigsten zu sehen ist, so wie es im Bild aussieht
    //     (unverzerrt, echte Grösse) und mittig auf dem Ärmel (Linie Ärmelkugel-Scheitel -> Saum).
    const TF = 60;   // Abstand zur Stoff-Palette, ab dem ein Bildpunkt zum Motiv gehört
    const lum = (r, g, b) => 0.3 * r + 0.59 * g + 0.11 * b;
    function palAbstand(pal) {   // Abstand zur nächsten Palettenfarbe, Helligkeit (Licht/Falten) nur teilweise gewertet
      const P = pal.map(p => [p[0], p[1], p[2], lum(p[0], p[1], p[2])]);
      return (r, g, b) => { const lc = Math.max(1, lum(r, g, b)); let best = 1e9;
        for (const p of P) { const s = Math.min(1.5, Math.max(0.65, p[3] / lc)), d = Math.hypot(r * s - p[0], g * s - p[1], b * s - p[2]) + 0.25 * Math.abs(p[3] - lc); if (d < best) best = d; }
        return best; };
    }
    function rasterBild(c, gw, gh) { const t = canvas(gw, gh), x = t.getContext('2d', {willReadFrequently: true}); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, gw, gh); const d = x.getImageData(0, 0, gw, gh).data; t.width = t.height = 1; return d; }
    function palette(px, k = 6) {
      if (px.length < 50) return [];
      const C = [px[(px.length / 2) | 0].slice()];
      while (C.length < k) { let bi = 0, bd = -1; for (let i = 0; i < px.length; i += 3) { let d = 1e9; for (const c of C) d = Math.min(d, Math.hypot(px[i][0] - c[0], px[i][1] - c[1], px[i][2] - c[2])); if (d > bd) { bd = d; bi = i; } } if (bd < 28) break; C.push(px[bi].slice()); }
      let cnt = C.map(() => 0);
      for (let it = 0; it < 12; it++) {
        const s = C.map(() => [0, 0, 0, 0]);
        for (const q of px) { let bi = 0, bd = 1e9; for (let i = 0; i < C.length; i++) { const d = Math.hypot(q[0] - C[i][0], q[1] - C[i][1], q[2] - C[i][2]); if (d < bd) { bd = d; bi = i; } } const e = s[bi]; e[0] += q[0]; e[1] += q[1]; e[2] += q[2]; e[3]++; }
        C.forEach((c, i) => { if (s[i][3]) { c[0] = s[i][0] / s[i][3]; c[1] = s[i][1] / s[i][3]; c[2] = s[i][2] / s[i][3]; } }); cnt = s.map(e => e[3]);
      }
      let K2 = C.map((c, i) => ({c, n: cnt[i]})).filter(e => e.n >= px.length * 0.04);
      // Mischfarben (Übergang zwischen zwei Stofffarben, z. B. orange zwischen gelb und rot) sind keine eigene Farbe
      K2 = K2.filter(e => !K2.some(a => K2.some(b => a !== b && a !== e && b !== e && e.n < a.n + b.n && (() => {
        const ab = [0, 1, 2].map(i => b.c[i] - a.c[i]), l2 = ab.reduce((s2, v) => s2 + v * v, 0); if (l2 < 900) return false;
        const t = Math.max(0, Math.min(1, [0, 1, 2].reduce((s2, i) => s2 + (e.c[i] - a.c[i]) * ab[i], 0) / l2));
        return t > 0.15 && t < 0.85 && Math.hypot(...[0, 1, 2].map(i => e.c[i] - a.c[i] - t * ab[i])) < 22; })())));
      // Kernfarbe: nur eindeutige Bildpunkte mitteln (nicht von Übergängen verfälscht)
      const kern = K2.map(e => { const s2 = [0, 0, 0]; let m = 0; for (const q of px) { if (Math.hypot(q[0] - e.c[0], q[1] - e.c[1], q[2] - e.c[2]) < 30) { s2[0] += q[0]; s2[1] += q[1]; s2[2] += q[2]; m++; } } return {c: m > 20 ? s2.map(v => v / m) : e.c, n: e.n}; });
      // fast gleiche Farben zusammenlegen; fast Weiss (Licht der Vorlage nicht ganz herausgerechnet) = Weiss
      const res = []; for (const e of kern.sort((a, b) => b.n - a.n)) { if (!res.some(r => Math.hypot(r[0] - e.c[0], r[1] - e.c[1], r[2] - e.c[2]) < 26)) res.push(e.c); }
      return res.map(c => Math.min(...c) >= 212 && Math.max(...c) - Math.min(...c) < 18 ? [255, 255, 255] : c);
    }
    // Morphologie auf 0/1-Gittern (Quadrat, Radius r); ausserhalb zählt beim Verkleinern als 1
    function morph(m, w, h, r, gross) {
      if (r <= 0) return m.slice();
      const t = new Uint8Array(w * h), o = new Uint8Array(w * h);
      for (let y = 0; y < h; y++) { let cnt = 0; const row = y * w;
        const val = x => x < 0 || x >= w ? (gross ? 0 : 1) : m[row + x];
        for (let x = -r; x <= r; x++) cnt += val(x);
        for (let x = 0; x < w; x++) { t[row + x] = gross ? (cnt > 0 ? 1 : 0) : (cnt === 2 * r + 1 ? 1 : 0); cnt += val(x + r + 1) - val(x - r); } }
      for (let x = 0; x < w; x++) { let cnt = 0;
        const val = y => y < 0 || y >= h ? (gross ? 0 : 1) : t[y * w + x];
        for (let y = -r; y <= r; y++) cnt += val(y);
        for (let y = 0; y < h; y++) { o[y * w + x] = gross ? (cnt > 0 ? 1 : 0) : (cnt === 2 * r + 1 ? 1 : 0); cnt += val(y + r + 1) - val(y - r); } }
      return o;
    }
    function loecherFuellen(m, w, h) {
      const n = w * h, aussen = new Uint8Array(n), st = new Int32Array(n); let sp = 0;
      const push = k => { if (!m[k] && !aussen[k]) { aussen[k] = 1; st[sp++] = k; } };
      for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); } for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
      while (sp) { const k = st[--sp], x = k % w; if (x > 0) push(k - 1); if (x < w - 1) push(k + 1); if (k >= w) push(k - w); if (k < n - w) push(k + w); }
      const o = new Uint8Array(n); for (let k = 0; k < n; k++) o[k] = aussen[k] ? 0 : 1; return o;
    }
    // Zusammenhängende Gebiete; Nachbarschaft über eine vergrösserte Maske (nahe Teile, z. B. Buchstaben, gehören zusammen)
    function gebiete(m, w, h, nah) {
      const g = morph(m, w, h, nah, true), lab = new Int32Array(w * h).fill(-1), list = [], st = new Int32Array(w * h);
      for (let s = 0; s < w * h; s++) {
        if (!g[s] || lab[s] >= 0) continue;
        const id = list.length, e = {id, n: 0, x0: w, x1: 0, y0: h, y1: 0, sx: 0, sy: 0, pix: []}; let sp = 0; st[sp++] = s; lab[s] = id;
        while (sp) { const k = st[--sp], x = k % w, y = (k / w) | 0;
          if (m[k]) { e.n++; e.sx += x; e.sy += y; e.pix.push(k); if (x < e.x0) e.x0 = x; if (x > e.x1) e.x1 = x; if (y < e.y0) e.y0 = y; if (y > e.y1) e.y1 = y; }
          for (const q of [x > 0 ? k - 1 : -1, x < w - 1 ? k + 1 : -1, k >= w ? k - w : -1, k < w * h - w ? k + w : -1]) if (q >= 0 && g[q] && lab[q] < 0) { lab[q] = id; st[sp++] = q; } }
        if (e.n) list.push(e);
      }
      list.lab = lab; list.nach = new Map(list.map(e => [e.id, e])); return list;
    }
    // Fläche des Schnittteils im Gitter (UV-Dreiecke; 1 = Stoff) und Abstand zum Rand (Gitterpunkte)
    function flaeche(M, name, gw, gh) {
      const p = M.parts[name], uv = p.uv, I = p.index, m = new Uint8Array(gw * gh);
      for (let t = 0; t < I.length; t += 3) {
        const ua = uv[I[t] * 2] * gw, va = (1 - uv[I[t] * 2 + 1]) * gh, ub = uv[I[t + 1] * 2] * gw, vb = (1 - uv[I[t + 1] * 2 + 1]) * gh, uc = uv[I[t + 2] * 2] * gw, vc = (1 - uv[I[t + 2] * 2 + 1]) * gh;
        const den = (vb - vc) * (ua - uc) + (uc - ub) * (va - vc); if (Math.abs(den) < 1e-12) continue;
        const x0 = Math.max(0, Math.floor(Math.min(ua, ub, uc))), x1 = Math.min(gw - 1, Math.ceil(Math.max(ua, ub, uc))), y0 = Math.max(0, Math.floor(Math.min(va, vb, vc))), y1 = Math.min(gh - 1, Math.ceil(Math.max(va, vb, vc)));
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const px = x + 0.5, py = y + 0.5, l1 = ((vb - vc) * (px - uc) + (uc - ub) * (py - vc)) / den, l2 = ((vc - va) * (px - uc) + (ua - uc) * (py - vc)) / den;
          if (l1 >= -1e-3 && l2 >= -1e-3 && 1 - l1 - l2 >= -1e-3) m[y * gw + x] = 1; }
      }
      const d = new Float32Array(gw * gh);
      for (let k = 0; k < gw * gh; k++) d[k] = m[k] ? 1e6 : 0;
      for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { const k = y * gw + x; if (!m[k]) continue; d[k] = Math.min(d[k], x > 0 ? d[k - 1] + 1 : 1, y > 0 ? d[k - gw] + 1 : 1); }
      for (let y = gh - 1; y >= 0; y--) for (let x = gw - 1; x >= 0; x--) { const k = y * gw + x; if (!m[k]) continue; d[k] = Math.min(d[k], x < gw - 1 ? d[k + 1] + 1 : 1, y < gh - 1 ? d[k + gw] + 1 : 1); }
      return {m, d};
    }
    // Hintergrund-Stoff aus dem Rückenteil: Palette + Periode (Autokorrelation) -> gerade Kachel (OUT px/cm)
    function hintergrund(c, R) {
      const {gw, gh, al} = R, gd = rasterBild(c, gw, gh), px = [];
      for (let y = Math.floor(gh * 0.28); y < gh * 0.94; y++) for (const [a, b] of [[0, 0.17], [0.83, 1]]) for (let x = Math.floor(gw * a); x < gw * b; x++) { const k = y * gw + x; if (al[k] >= 0.99) px.push([gd[k * 4], gd[k * 4 + 1], gd[k * 4 + 2]]); }
      const pal = palette(px); if (!pal.length) return null;
      const dist = palAbstand(pal), n = gw * gh, fg = new Uint8Array(n);
      for (let k = 0; k < n; k++) if (al[k] >= 0.5 && dist(gd[k * 4], gd[k * 4 + 1], gd[k * 4 + 2]) > TF) fg[k] = 1;
      const fgW = morph(morph(fg, gw, gh, 1, false), gw, gh, GRID, true), B = new Uint8Array(n); let nb = 0;
      for (let k = 0; k < n; k++) if (al[k] >= 0.99 && !fgW[k]) { B[k] = 1; nb++; }
      if (nb < n * 0.15) return {pal, dist, periodisch: false};
      const L = new Float32Array(n); let mL = 0; for (let k = 0; k < n; k++) if (B[k]) { L[k] = lum(gd[k * 4], gd[k * 4 + 1], gd[k * 4 + 2]); mL += L[k]; } mL /= nb;
      const korr = (dx, dy) => { let sab = 0, saa = 0, sbb = 0, cnt = 0;
        for (let y = 0; y + dy < gh; y += 2) for (let x = 0; x + dx < gw; x += 2) { const k = y * gw + x, q = k + dy * gw + dx; if (!B[k] || !B[q]) continue; const a = L[k] - mL, b = L[q] - mL; sab += a * b; saa += a * a; sbb += b * b; cnt++; }
        return cnt > 200 && saa > 1 && sbb > 1 ? sab / Math.sqrt(saa * sbb) : 0; };
      const achse = ax => {   // {gleich:true} | {lag} | null (keine Wiederholung erkennbar)
        const max = Math.min(15 * GRID, Math.floor((ax ? gh : gw) / 2)), cs = [];
        for (let l = 0; l <= max; l++) cs.push(l < 2 ? 1 : (ax ? korr(0, l) : korr(l, 0)));
        if (cs[2] > 0.88 && [1, 2, 4, 6, 8].every(cm => cm * GRID > max || cs[cm * GRID] > 0.8)) return {gleich: true};
        let mx = 0; for (let l = Math.round(0.4 * GRID); l < max; l++) if (cs[l] > cs[l - 1] && cs[l] >= cs[l + 1]) mx = Math.max(mx, cs[l]);
        if (mx < 0.5) return null;
        for (let l = Math.round(0.4 * GRID); l < max; l++) if (cs[l] > cs[l - 1] && cs[l] >= cs[l + 1] && cs[l] >= 0.85 * mx) {   // fein: Parabel durch die Nachbarn
          const a = cs[l - 1], b = cs[l], cc = cs[l + 1], den = a - 2 * b + cc, off = Math.abs(den) > 1e-6 ? 0.5 * (a - cc) / den : 0; return {lag: l + Math.max(-0.5, Math.min(0.5, off))};
        }
        return null;
      };
      const ex = achse(0), ey = achse(1);
      if (!ex || !ey) return {pal, dist, periodisch: false};
      // Kachel in voller Auflösung: alle sicheren Hintergrund-Bildpunkte nach Lage in der Periode mitteln (y ab Saum)
      const W = c.width, H = c.height, d = c.getContext('2d', {willReadFrequently: true}).getImageData(0, 0, W, H).data;
      const Px = ex.gleich ? 1 : Math.max(2, Math.round(ex.lag / GRID * OUT)), Py = ey.gleich ? 1 : Math.max(2, Math.round(ey.lag / GRID * OUT));
      const pxf = ex.gleich ? 1 : ex.lag / GRID * OUT, pyf = ey.gleich ? 1 : ey.lag / GRID * OUT;
      const sum = new Float64Array(Px * Py * 3), cnt = new Float64Array(Px * Py);
      for (let j = 0; j < H; j += 1) { const gy = Math.min(gh - 1, Math.floor(j / H * gh)), yb = H - 1 - j, ty = Py === 1 ? 0 : Math.floor((yb % pyf) / pyf * Py) % Py;
        for (let i = 0; i < W; i += 1) { if (!B[gy * gw + Math.min(gw - 1, Math.floor(i / W * gw))]) continue; const tx = Px === 1 ? 0 : Math.floor((i % pxf) / pxf * Px) % Px, b = ty * Px + tx, p = (j * W + i) * 4;
          sum[b * 3] += d[p]; sum[b * 3 + 1] += d[p + 1]; sum[b * 3 + 2] += d[p + 2]; cnt[b]++; } }
      const T = new Uint8ClampedArray(Px * Py * 4), NB = Px * Py;
      for (let b = 0; b < NB; b++) { let k = b, r = 0; while (!cnt[k] && r < NB) { r++; k = (b + r) % NB; } const c0 = cnt[k] || 1;
        T[b * 4] = sum[k * 3] / c0; T[b * 4 + 1] = sum[k * 3 + 1] / c0; T[b * 4 + 2] = sum[k * 3 + 2] / c0; T[b * 4 + 3] = 255; }
      if (NB <= 4 || pal.length === 1) { const q = pal[0]; for (let b = 0; b < NB; b++) { T[b * 4] = q[0]; T[b * 4 + 1] = q[1]; T[b * 4 + 2] = q[2]; } }
      // Wenige klare Stofffarben (Streifen, Karos): Falten/Wellen im Bild verwischen das Mittel. Darum jede Lage in der Periode
      // genau einer Stofffarbe zuordnen – so, dass jede Farbe denselben Flächenanteil behält wie im Bild (Streifenbreite stimmt).
      else if (pal.length >= 2 && pal.length <= 4) {
        const H2 = new Float64Array(NB * pal.length), anteil = new Float64Array(pal.length); let tot = 0;
        for (let j = 0; j < H; j++) { const gy = Math.min(gh - 1, Math.floor(j / H * gh)), yb = H - 1 - j, ty = Py === 1 ? 0 : Math.floor((yb % pyf) / pyf * Py) % Py;
          for (let i = 0; i < W; i += 2) { if (!B[gy * gw + Math.min(gw - 1, Math.floor(i / W * gw))]) continue; const p = (j * W + i) * 4; let bi = 0, bd = 1e9;
            for (let q = 0; q < pal.length; q++) { const dd = Math.hypot(d[p] - pal[q][0], d[p + 1] - pal[q][1], d[p + 2] - pal[q][2]); if (dd < bd) { bd = dd; bi = q; } }
            const tx = Px === 1 ? 0 : Math.floor((i % pxf) / pxf * Px) % Px; H2[(ty * Px + tx) * pal.length + bi]++; anteil[bi]++; tot++; } }
        const zu = new Int8Array(NB).fill(-1), ord = [...pal.keys()].sort((a, b) => anteil[a] - anteil[b]);
        for (const q of ord.slice(0, -1)) {
          const soll = Math.round(anteil[q] / tot * NB), cand = [...Array(NB).keys()].filter(b => zu[b] < 0).sort((a, b) => H2[b * pal.length + q] / (cnt[b] || 1) - H2[a * pal.length + q] / (cnt[a] || 1));
          for (let k = 0; k < soll && k < cand.length; k++) zu[cand[k]] = q;
        }
        for (let b = 0; b < NB; b++) { const q = zu[b] < 0 ? ord[ord.length - 1] : zu[b]; T[b * 4] = pal[q][0]; T[b * 4 + 1] = pal[q][1]; T[b * 4 + 2] = pal[q][2]; }
      }
      return {pal, dist, periodisch: true, T, Px, Py, pxf, pyf, info: {palette: pal.map(p => '#' + p.map(v => Math.round(v).toString(16).padStart(2, '0')).join('')), periodeCm: [ex.gleich ? 0 : +(ex.lag / GRID).toFixed(2), ey.gleich ? 0 : +(ey.lag / GRID).toFixed(2)]}};
    }
    // Stoff auf ein Teil legen (y ab Saum, damit Streifen an den Nähten zusammenpassen)
    function stoffBild(HG, W, H) {
      const c = canvas(W, H), x = c.getContext('2d'), im = x.createImageData(W, H), o = im.data, {T, Px, Py, pxf, pyf} = HG;
      for (let j = 0; j < H; j++) { const yb = H - 1 - j, ty = Py === 1 ? 0 : Math.floor((yb % pyf) / pyf * Py) % Py;
        for (let i = 0; i < W; i++) { const tx = Px === 1 ? 0 : Math.floor((i % pxf) / pxf * Px) % Px, s = (ty * Px + tx) * 4, p = (j * W + i) * 4; o[p] = T[s]; o[p + 1] = T[s + 1]; o[p + 2] = T[s + 2]; o[p + 3] = 255; } }
      x.putImageData(im, 0, 0);
      if (Px > 3 || Py > 3) { const c2 = canvas(W, H), x2 = c2.getContext('2d'); x2.filter = 'blur(0.6px)'; x2.drawImage(c, 0, 0); c.width = c.height = 1; return c2; }
      return c;
    }
    // Kachel-Canvas für Kragen (piece3) aus dem Stoff
    function stoffKachelHG(HG) { const w = Math.max(16, HG.Px === 1 ? 16 : Math.round(HG.pxf * Math.ceil(16 / HG.pxf))), h = Math.max(16, HG.Py === 1 ? 16 : Math.round(HG.pyf * Math.ceil(16 / HG.pyf))); const t = stoffBild(HG, w, h); t.tileCm = w / OUT; return t; }
    // Motiv-Maske eines Teils (Gitter): klar vom Stoff verschieden, bereinigt, Löcher gefüllt, Reste am Teilrand verworfen
    function motivMaske(gd, R, F, HG, opt = {}) {
      const {gw, gh, al} = R, n = gw * gh, fg = new Uint8Array(n);
      for (let k = 0; k < n; k++) if (F.m[k] && al[k] >= 0.5 && HG.dist(gd[k * 4], gd[k * 4 + 1], gd[k * 4 + 2]) > TF) fg[k] = 1;
      let m = morph(morph(fg, gw, gh, 1, false), gw, gh, 1, true);
      m = morph(morph(m, gw, gh, 3, true), gw, gh, 3, false);
      m = loecherFuellen(m, gw, gh);
      const list = gebiete(m, gw, gh, Math.round(GRID * 0.75));
      for (const e of list) { let sa = 0, sd = 0; for (const k of e.pix) { sa += al[k]; sd += F.d[k]; } e.al = sa / e.n; e.rand = sd / e.n; }
      const gross = Math.max(0, ...list.map(e => e.n));
      const behalten = list.filter(e => e.n >= 1.2 * GRID * GRID && e.al >= 0.55 && e.n >= 0.03 * gross && !(e.n < 0.12 * gross && (e.rand < 6 * GRID || e.al < 0.9 || opt.nurGross)));
      const out = new Uint8Array(n); for (const e of behalten) for (const k of e.pix) out[k] = 1;
      return {m: out, alle: m, list, behalten};
    }
    // Motiv (Gitter-Maske) über Stoff legen: Kante in voller Auflösung nach Farbe verfeinert
    function zusammensetzen(grund, proj, mg, gw, gh, HG) {
      const W = proj.width, H = proj.height, core = morph(mg, gw, gh, 1, false), band = morph(mg, gw, gh, 2, true);
      const pd = proj.getContext('2d', {willReadFrequently: true}).getImageData(0, 0, W, H).data, gx = grund.getContext('2d', {willReadFrequently: true}), gi = gx.getImageData(0, 0, W, H), o = gi.data, a = new Float32Array(W * H);
      for (let j = 0; j < H; j++) { const gy = Math.min(gh - 1, Math.floor(j / H * gh)); for (let i = 0; i < W; i++) { const k = gy * gw + Math.min(gw - 1, Math.floor(i / W * gw)); if (!band[k]) continue; const p = (j * W + i) * 4; a[j * W + i] = core[k] ? 1 : ramp(TF - 30, TF + 10, HG.dist(pd[p], pd[p + 1], pd[p + 2])); } }
      for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) { const q = j * W + i; let s = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s += a[q + dy * W + dx]; const t = s / 9; if (t <= 0) continue; const p = q * 4; o[p] = o[p] * (1 - t) + pd[p] * t; o[p + 1] = o[p + 1] * (1 - t) + pd[p + 1] * t; o[p + 2] = o[p + 2] * (1 - t) + pd[p + 2] * t; }
      gx.putImageData(gi, 0, 0); return grund;
    }
    // Bildpunkte -> Druckteil-Massstab: px (Kundenbild) pro cm an frontalen Stellen eines Teils
    function pxProCm(K, A, vi) {
      const V = K.v[vi], ds = [], t = A.t[vi];
      for (let y = 0; y < K.gh; y += 3) for (let x = 0; x < K.gw - 1; x += 3) { const k = y * K.gw + x; if (V.x[k] < 0 || V.x[k + 1] < 0 || V.f[k] < 0.85 || V.f[k + 1] < 0.85) continue; ds.push(Math.hypot((V.x[k + 1] - V.x[k]) * t.sx, (V.y[k + 1] - V.y[k]) * t.sy) * GRID); }
      ds.sort((p, q) => p - q); return ds.length ? ds[ds.length >> 1] : 8.8;
    }
    // Ärmel: ein Motiv aus einer Ansicht, wie im Bild (Bildausschnitt), mittig auf den Ärmel
    function aermelMotiv(K, F, img, A, HG, skalaCm, farbe, zone) {
      const {gw, gh} = K, kand = [];
      for (let vi = 0; vi < K.v.length; vi++) {
        const V = K.v[vi], n = gw * gh, gd = new Uint8ClampedArray(n * 4), al = new Float32Array(n), o = [0, 0, 0];
        for (let k = 0; k < n; k++) { if (V.x[k] < 0 || !F.m[k]) continue; const fv = ramp(0.12, 0.38, V.f[k]); if (fv <= 0) continue; farbe(V.x[k], V.y[k], o); gd[k * 4] = o[0]; gd[k * 4 + 1] = o[1]; gd[k * 4 + 2] = o[2]; al[k] = ramp(0.25, 0.9, fv); }
        const mm = motivMaske(gd, {gw, gh, al}, F, HG, {nurGross: true});
        for (const e of mm.behalten) {
          // vollständig? Rand des Motivs (Ring) muss sichtbar und Stoff sein, nicht verdeckt
          const ring = new Uint8Array(n); for (const k of e.pix) ring[k] = 1;
          const gr = morph(ring, gw, gh, 3, true); let rs = 0, rv = 0; for (let k = 0; k < n; k++) if (gr[k] && !ring[k] && F.m[k]) { rs++; if (al[k] > 0.5) rv++; }
          const voll = rs ? rv / rs : 0; kand.push({vi, e, voll, score: e.n * voll * voll * (vi === 0 ? 1.15 : 1)});
        }
      }
      if (!kand.length) return null;
      kand.sort((p, q) => q.score - p.score); const best = kand[0], V = K.v[best.vi], t = A.t[best.vi];
      // Bildausschnitt: Rahmen der Motiv-Punkte im Kundenbild
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; const saat = [];
      for (const k of best.e.pix) { if (V.x[k] < 0) continue; const xi = V.x[k] * t.sx + t.tx, yi = V.y[k] * t.sy + t.ty; saat.push([xi, yi]); x0 = Math.min(x0, xi); x1 = Math.max(x1, xi); y0 = Math.min(y0, yi); y1 = Math.max(y1, yi); }
      if (!saat.length) return null;
      const rnd = 10; x0 = Math.max(0, Math.floor(x0 - rnd)); y0 = Math.max(0, Math.floor(y0 - rnd)); x1 = Math.min(IW - 1, Math.ceil(x1 + rnd)); y1 = Math.min(IH - 1, Math.ceil(y1 + rnd));
      const bw = x1 - x0 + 1, bh = y1 - y0 + 1, half = best.vi, col = new Float32Array(bw * bh * 3), fg = new Uint8Array(bw * bh), o = [0, 0, 0];
      for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
        const xi = x0 + x, yi = y0 + y, k = yi * IW + xi; if (!A.stoff[k]) continue;
        const xt = (xi - t.tx) / t.sx, yt = (yi - t.ty) / t.sy; if (xt < half * VW || xt >= (half + 1) * VW || !zone[Math.min(IH - 1, Math.max(0, Math.round(yt))) * IW + Math.min(IW - 1, Math.max(0, Math.round(xt)))]) continue;
        farbe(xt, yt, o); const q = y * bw + x; col[q * 3] = o[0]; col[q * 3 + 1] = o[1]; col[q * 3 + 2] = o[2];
        if (HG.dist(o[0], o[1], o[2]) > TF) fg[q] = 1;
      }
      let m = morph(morph(fg, bw, bh, 1, false), bw, bh, 1, true); m = morph(morph(m, bw, bh, 2, true), bw, bh, 2, false); m = loecherFuellen(m, bw, bh);
      // nur das Gebiet, das zum gewählten Motiv gehört
      const ls = gebiete(m, bw, bh, 3), treff = new Set();
      for (const [xi, yi] of saat) { const q = Math.round(yi - y0) * bw + Math.round(xi - x0), id = ls.lab[q]; if (id >= 0 && ls.nach.has(id)) treff.add(id); }
      const mk = new Float32Array(bw * bh); for (const e of ls) if (treff.has(e.id)) for (const q of e.pix) mk[q] = 1;
      let mx0 = bw, mx1 = -1, my0 = bh, my1 = -1; for (let q = 0; q < bw * bh; q++) if (mk[q]) { const x = q % bw, y = (q / bw) | 0; mx0 = Math.min(mx0, x); mx1 = Math.max(mx1, x); my0 = Math.min(my0, y); my1 = Math.max(my1, y); }
      if (mx1 < 0) return null;
      // Kante: weich nach Farbe (wie zusammensetzen), dann Ausschnitt als RGBA
      const cw = mx1 - mx0 + 3, ch = my1 - my0 + 3, c = canvas(cw, ch), cx = c.getContext('2d'), im = cx.createImageData(cw, ch);
      for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { const sx = mx0 - 1 + x, sy = my0 - 1 + y; if (sx < 0 || sy < 0 || sx >= bw || sy >= bh) continue; const q = sy * bw + sx;
        let a = 0, nn = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = sx + dx, yy = sy + dy; if (xx < 0 || yy < 0 || xx >= bw || yy >= bh) continue; a += mk[yy * bw + xx]; nn++; }
        a /= nn; if (a < 1 && a > 0) a = Math.max(a, ramp(TF - 30, TF + 10, HG.dist(col[q * 3], col[q * 3 + 1], col[q * 3 + 2])) * a * 1.5);
        const p = (y * cw + x) * 4; im.data[p] = col[q * 3]; im.data[p + 1] = col[q * 3 + 1]; im.data[p + 2] = col[q * 3 + 2]; im.data[p + 3] = Math.min(1, a) * 255; }
      cx.putImageData(im, 0, 0);
      // Lage des Ärmels im Bild (er hängt schräg): Richtung Ärmelkugel->Saum im Bild = senkrecht im Schnitt; Massstab entlang
      // dieser Richtung (nicht verkürzt). Spiegelung der Teil-Koordinaten gegenüber der Ansicht ausgleichen.
      let dux = 0, duy = 0, dvx = 0, dvy = 0, nj = 0;
      for (const k of best.e.pix) { const x = k % gw; if (x >= gw - 1 || k + gw >= gw * gh) continue; if (V.x[k] < 0 || V.x[k + 1] < 0 || V.x[k + gw] < 0) continue;
        dux += (V.x[k + 1] - V.x[k]) * t.sx; duy += (V.y[k + 1] - V.y[k]) * t.sy; dvx += (V.x[k + gw] - V.x[k]) * t.sx; dvy += (V.y[k + gw] - V.y[k]) * t.sy; nj++; }
      let c2 = c, massPx = skalaCm, winkel = 0, gespiegelt = false;
      if (nj > 20) {
        dux /= nj; duy /= nj; dvx /= nj; dvy /= nj; const lv = Math.hypot(dvx, dvy);
        if (lv > 0.2) {
          winkel = Math.atan2(dvx, dvy); massPx = lv * GRID; gespiegelt = dux * Math.cos(winkel) - duy * Math.sin(winkel) < 0;
          const co = Math.abs(Math.cos(winkel)), si = Math.abs(Math.sin(winkel)), rw = Math.ceil(cw * co + ch * si) + 2, rh = Math.ceil(cw * si + ch * co) + 2;
          c2 = canvas(rw, rh); const x2 = c2.getContext('2d'); x2.imageSmoothingQuality = 'high'; x2.translate(rw / 2, rh / 2); if (gespiegelt) x2.scale(-1, 1); x2.rotate(winkel); x2.drawImage(c, -cw / 2, -ch / 2);
          // leere Ränder nach dem Drehen abschneiden
          const dd = x2.getImageData(0, 0, rw, rh).data; let a0 = rw, a1 = -1, b0 = rh, b1 = -1;
          for (let y = 0; y < rh; y++) for (let x = 0; x < rw; x++) if (dd[(y * rw + x) * 4 + 3] > 8) { if (x < a0) a0 = x; if (x > a1) a1 = x; if (y < b0) b0 = y; if (y > b1) b1 = y; }
          if (a1 >= a0) { const c3 = canvas(a1 - a0 + 1, b1 - b0 + 1); c3.getContext('2d').drawImage(c2, -a0, -b0); c2.width = c2.height = 1; c2 = c3; }
          c.width = c.height = 1;
        }
      }
      // Grösse in cm (Bild-Massstab), Höhe auf dem Ärmel wie im Bild, waagrecht mittig (Scheitel der Ärmelkugel)
      let top = gh, sum = 0, cnt = 0; for (let x = 0; x < gw; x++) { let y = 0; while (y < gh && !F.m[y * gw + x]) y++; if (y >= gh) continue; if (y < top) { top = y; sum = x; cnt = 1; } else if (y === top) { sum += x; cnt++; } }
      const mitteX = cnt ? (sum / cnt + 0.5) / GRID : K.wc / 2, mitteY = (best.e.sy / best.e.n + 0.5) / GRID;
      return {canvas: c2, wCm: c2.width / massPx, hCm: c2.height / massPx, mitteX, mitteY, ansicht: best.vi, voll: +best.voll.toFixed(2), winkel: +(winkel * 180 / Math.PI).toFixed(0), gespiegelt};
    }
    // Motiv auf den Ärmel setzen: passt es nicht ganz in den Schnitt (1 cm Rand), wird es verkleinert bzw. verschoben
    function aermelSetzen(grund, F, K, mot) {
      const W = grund.width, H = grund.height, {gw, gh} = K, rand = GRID;
      const passt = (s, cy) => { const w = mot.wCm * s * GRID, h = mot.hCm * s * GRID, x0 = Math.floor(mot.mitteX * GRID - w / 2), y0 = Math.floor(cy * GRID - h / 2);
        for (let y = y0; y <= y0 + h; y += 2) for (let x = x0; x <= x0 + w; x += 2) { if (x < 0 || y < 0 || x >= gw || y >= gh || F.d[y * gw + x] < rand) {
          const u = (x - x0) / w - 0.5, v = (y - y0) / h - 0.5; if (u * u + v * v < 0.2) return false; } } return true; };
      let s = 1, cy = mot.mitteY;
      for (let it = 0; it < 40 && !passt(s, cy); it++) { let ok = false; for (const dy of [-1, 1, -2, 2, -3, 3]) if (passt(s, cy + dy)) { cy += dy; ok = true; break; } if (ok) break; s *= 0.95; }
      const x = grund.getContext('2d'), w = mot.wCm * s * OUT, h = mot.hCm * s * OUT; x.imageSmoothingQuality = 'high';
      x.drawImage(mot.canvas, mot.mitteX * OUT - w / 2, cy * OUT - h / 2, w, h);
      return {massstab: +s.toFixed(2), mitteCm: [+mot.mitteX.toFixed(1), +cy.toFixed(1)], groesseCm: [+(mot.wCm * s).toFixed(1), +(mot.hCm * s).toFixed(1)], ansicht: mot.ansicht ? 'hinten' : 'vorne'};
    }
    const farbeFn = (img, A, Li) => (x, y, out) => {
      const half = x < VW ? 0 : 1, t = A.t[half]; bikubisch(img, x * t.sx + t.tx, y * t.sy + t.ty, out);
      const kk = Math.min(IH - 1, Math.max(0, Math.round(y - 0.5))) * IW + Math.min(IW - 1, Math.max(0, Math.round(x - 0.5)));
      const g = 1 + (Math.min(MAXGAIN, Math.max(1, Li.ref[half] / Math.max(1, Li.L[kk]))) - 1) * STAERKE;
      for (let c = 0; c < 3; c++) { const v = out[c] * g; out[c] = v > 255 ? 255 : v; }
    };
    // Bereich eines 3D-Teils in der Vorlage, um r px erweitert
    function teilZone(P, name, r) { const id = P.names.indexOf(name) + 1, m = new Uint8Array(IW * IH); for (let k = 0; k < IW * IH; k++) if (P.teilId[k] === id) m[k] = 1; return morph(m, IW, IH, r, true); }
    // Flächen (Gitter-Maske) mit Stoff überdecken (für Hintergründe ohne erkennbare Wiederholung)
    function flicken(grund, mg, gw, gh, stoff) {
      const W = grund.width, H = grund.height, mk = canvas(gw, gh), mx = mk.getContext('2d'), im = mx.createImageData(gw, gh), m2 = morph(mg, gw, gh, 2, true);
      for (let k = 0; k < gw * gh; k++) { im.data[k * 4 + 3] = m2[k] ? 255 : 0; } mx.putImageData(im, 0, 0);
      const t = canvas(W, H), tx = t.getContext('2d'), sc = OUT * stoff.tileCm / stoff.width, pat = tx.createPattern(stoff, 'repeat');
      pat.setTransform?.(new DOMMatrix([sc, 0, 0, sc, 0, 0])); tx.fillStyle = pat; tx.fillRect(0, 0, W, H);
      tx.globalCompositeOperation = 'destination-in'; tx.filter = 'blur(2px)'; tx.imageSmoothingQuality = 'high'; tx.drawImage(mk, 0, 0, W, H);
      grund.getContext('2d').drawImage(t, 0, 0); t.width = t.height = mk.width = mk.height = 1; return grund;
    }
    const kopie = c => { const k = canvas(c.width, c.height); k.getContext('2d').drawImage(c, 0, 0); return k; };
    // Passt das Bild zur 3D-Vorlage dieses Modells? (Umriss-Übereinstimmung 0..1; alte 3x2-Vorlage ca. 0.6)
    async function treffer(blob, modell) {
      const P = await projektion(modell), img = await pixel(blob);
      return ausrichtung(P, img).iou;
    }
    // Alle Druckteile eines Kundenbilds
    async function teile(shirt, prof) {
      const t0 = performance.now();
      const P = await projektion(prof.modell), [img, tpl] = await Promise.all([pixel(shirt), vorlage(prof)]);
      const A = ausrichtung(P, img), Li = licht(tpl, P.mask), parts = {}, info = {version: 'r18', iou: +A.iou.toFixed(3), ausrichtung: A.t.map(t => ({sx: +t.sx.toFixed(3), sy: +t.sy.toFixed(3), tx: +t.tx.toFixed(1), ty: +t.ty.toFixed(1), iou: +t.iou.toFixed(3)})), sichtbar: {}};
      const T = prof.teile, keep = {};
      const job = async (key, name, dims, nur, opt) => {   // opt.stoff: Hintergrund-Stoff für verdeckte Stellen
        if (!P.M.parts[name]) return null;
        const r = druckteil(karteFuer(P, name, dims[0], dims[1], nur), img, tpl, A, Li, opt);
        if (!r) return null;
        info.sichtbar[key] = +r.sichtbar.toFixed(2); keep[key] = r.canvas; keep[key + ':al'] = r;
        parts[key] = await toBlob(r.canvas); return r.canvas;
      };
      // Reihenfolge: Rückenteil zuerst (daraus der Hintergrund-Stoff), dann alle Teile mit diesem Stoff für verdeckte Stellen
      await job('back', 'back', T.back, 1);
      if (!(parts.back instanceof Blob)) throw Error('Druckteil back konnte nicht aus dem Bild erstellt werden.');
      const ribIds = prof.modell === 'hoodie' ? ['hood', 'hoodRim', 'band', 'cuffL', 'cuffR'] : ['bg'];
      const rib = teilFarbe(P, img, A, ribIds), stoff = stoffKachel(keep.back, keep['back:al'], T.back);
      const sd = (() => { const x = stoff.getContext('2d', {willReadFrequently: true}); return {d: x.getImageData(0, 0, stoff.width, stoff.height).data, w: stoff.width, h: stoff.height, pxCm: stoff.width / stoff.tileCm}; })();
      info.stoff = stoff.info;
      keep.back.width = keep.back.height = 1;
      await job('back', 'back', T.back, 1, {stoff: sd});
      await job('front', 'front', T.front, 0, {stoff: sd});
      await job('sleeveL', 'sleeveL', T.sleeve, null, {stoff: sd, f0: 0.12, f1: 0.38});
      await job('sleeveR', 'sleeveR', T.sleeve, null, {stoff: sd, f0: 0.12, f1: 0.38});
      for (const k of ['front', 'back', 'sleeveL', 'sleeveR']) if (!(parts[k] instanceof Blob)) throw Error('Druckteil ' + k + ' konnte nicht aus dem Bild erstellt werden.');
      // R18b: Hintergrund-Stoff neu aufbauen, nur echte Motive übernehmen, je Ärmel genau ein Motiv in der Mitte
      info.version = 'r18b';
      let HG = null;
      try { HG = hintergrund(keep.back, keep['back:al']); } catch (e) { info.r18bFehler = String(e?.message || e); }
      if (HG) {
        const fb = farbeFn(img, A, Li); info.hintergrund = HG.periodisch ? HG.info : {periodisch: false, palette: HG.pal.length}; info.motive = {}; info.aermel = {};
        for (const key of ['back', 'front']) {
          const R = keep[key + ':al'], F = flaeche(P.M, key, R.gw, R.gh), gd = rasterBild(keep[key], R.gw, R.gh), mm = motivMaske(gd, R, F, HG);
          let grund;
          if (HG.periodisch) grund = stoffBild(HG, keep[key].width, keep[key].height);
          else { grund = kopie(keep[key]); const weg = new Uint8Array(R.gw * R.gh); for (const e of mm.list) if (!mm.behalten.includes(e) && e.n >= 1.2 * GRID * GRID) for (const k of e.pix) weg[k] = 1; flicken(grund, weg, R.gw, R.gh, stoff); }
          zusammensetzen(grund, keep[key], mm.m, R.gw, R.gh, HG);
          info.motive[key] = mm.behalten.map(e => +(e.n / GRID / GRID).toFixed(0));
          parts[key] = await toBlob(grund); grund.width = grund.height = 1;
        }
        const skala = pxProCm(karteFuer(P, 'front', T.front[0], T.front[1], 0), A, 0);
        for (const key of ['sleeveL', 'sleeveR']) {
          const R = keep[key + ':al'], K = karteFuer(P, key, T.sleeve[0], T.sleeve[1], null), F = flaeche(P.M, key, R.gw, R.gh);
          let grund;
          if (HG.periodisch) grund = stoffBild(HG, keep[key].width, keep[key].height);
          else { grund = kopie(keep[key]); const gd = rasterBild(keep[key], R.gw, R.gh), mm = motivMaske(gd, R, F, HG), weg = new Uint8Array(R.gw * R.gh); for (const e of mm.list) if (e.n >= 1.2 * GRID * GRID) for (const k of e.pix) weg[k] = 1; flicken(grund, weg, R.gw, R.gh, stoff); }
          const mot = aermelMotiv(K, F, img, A, HG, skala, fb, teilZone(P, key, 14));
          info.aermel[key] = mot ? {...aermelSetzen(grund, F, K, mot), vollstaendig: mot.voll, winkel: mot.winkel, gespiegelt: mot.gespiegelt} : 'kein Motiv';
          parts[key] = await toBlob(grund); grund.width = grund.height = 1;
        }
      }
      // Kragen / Halsbündchen / Stehkragen (Polo: Ober- und Unterkragen; Zip: aussen und innen): Im Kundenbild sind diese Teile
      // klein und stark verkürzt (ca. 9 px pro cm, zur Hälfte verdeckt) – eine Projektion ergäbe Streifen. Darum:
      // einfarbig im Bild -> genau diese Farbe; gemustert -> nahtloser Hintergrund-Stoff des Designs in echter Grösse.
      // Hoodie: dasselbe Stoffbild für Kapuze, Bündchen und Hüftbund (bgCm = echte Grösse).
      let t2;
      if (rib?.plain) { t2 = canvas(64, 64); const x2 = t2.getContext('2d'); x2.fillStyle = rib.hex; x2.fillRect(0, 0, 64, 64); t2.tileCm = 4; }
      else t2 = HG?.periodisch ? stoffKachelHG(HG) : stoff;
      parts.bg = await piece3('collar', t2, null, prof);
      if (prof.bgCm) parts.bgCm = prof.teile.collar.slice();
      info.kragen = rib?.plain ? 'einfarbig ' + rib.hex : 'Hintergrund-Stoff des Designs';
      if (prof.leiste || prof.rv) {
        const lei = teilFarbe(P, img, A, ['placket']);
        parts.placket = lei?.hex || rib?.hex || '#ffffff';
      }
      for (const [k, c] of Object.entries(keep)) if (!k.includes(':')) c.width = c.height = 1;
      stoff.width = stoff.height = 1;
      info.ms = Math.round(performance.now() - t0);
      parts.info = info;
      return parts;
    }
    return {teile, treffer, projektion, _intern: {kamera, ansichten, karte, ausrichtung, shirtMaske}};
  })();
  async function buildParts(api, h) {
    const parts = await R18.teile(h.shirt, h.prof);
    cache.set(parts, {plan: null, tile: null, shirt: h.shirt});
    h.plan = null; h.ersatz = [];
    return parts;
  }
  // Alte Schnittstelle (R15.1): Entwurf + Druckteile in einem Schritt (Oversize)
  async function generate(api, wish, photo, old) {
    const {preview, entwurf: h} = await entwurf(api, wish, photo, old, 'oversize');
    const parts = await druckteile(api, h);
    return {parts, preview, plan: h.plan || {}, painted: true, ersatz: h.ersatz};
  }
  return {generate, entwurf, druckteile, ausBild, profile: PROFILE, modelle: MODELLE, version: VERSION, treffer: R18.treffer, teileAusBild: (blob, modell, wish = '') => druckteile(null, ausBild(blob, wish, modell)), _r18: R18, _test: {readWish, localPlan, localSplit, piece}};
})();
