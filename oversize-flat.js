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
  const VERSION = 'r17c';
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
  const GRAU = '#808080';
  const FILL = ' Das Bild zeigt bereits das FLACH ausgelegte Stoffteil (kein Shirt-Foto, kein Umriss). Die neutral grauen Flächen sind noch leer: dort den Hintergrund bzw. das Stoffmuster nahtlos im genau gleichen Stil, gleichen Farben und gleicher Grösse fortsetzen – ohne neue Motive, ohne neue Schrift. Alle vorhandenen Motive, Schriftzeichen und Muster genau an derselben Stelle, gleich gross, gleich gedreht und gleich gefärbt lassen. Keine grauen Reste, keine Ränder, keine Schatten; das Ergebnis füllt das ganze Bild.';
  // Ärmel-Karte: Dreiecke des Gitters affin aus dem Shirt-Bild ins flache Teil übertragen
  function warpGrid(ctx, img, grid, N, ox, oy, W, H) {
    const P = (i, j) => { const k = (j * (N + 1) + i) * 2; return grid[k] < 0 ? null : [grid[k], grid[k + 1]]; };
    const D = (i, j) => [ox + i / N * W, oy + (1 - j / N) * H];
    const tri = (s0, s1, s2, d0, d1, d2) => {
      const [x0, y0] = s0, [x1, y1] = s1, [x2, y2] = s2, [u0, v0] = d0, [u1, v1] = d1, [u2, v2] = d2;
      const den = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0); if (Math.abs(den) < 1e-6) return;
      const a = ((u1 - u0) * (y2 - y0) - (u2 - u0) * (y1 - y0)) / den, b = ((u2 - u0) * (x1 - x0) - (u1 - u0) * (x2 - x0)) / den;
      const c = ((v1 - v0) * (y2 - y0) - (v2 - v0) * (y1 - y0)) / den, d = ((v2 - v0) * (x1 - x0) - (v1 - v0) * (x2 - x0)) / den;
      const cx = (u0 + u1 + u2) / 3, cy = (v0 + v1 + v2) / 3, g = q => [q[0] + (q[0] - cx) * 0.03, q[1] + (q[1] - cy) * 0.03];
      ctx.save(); ctx.beginPath(); ctx.moveTo(...g(d0)); ctx.lineTo(...g(d1)); ctx.lineTo(...g(d2)); ctx.closePath(); ctx.clip();
      ctx.setTransform(a, c, b, d, u0 - a * x0 - b * y0, v0 - c * x0 - d * y0); ctx.drawImage(img, 0, 0); ctx.restore();
    };
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const p = P(i, j), q = P(i + 1, j), r = P(i + 1, j + 1), t = P(i, j + 1);
      if (p && q && r) tri(p, q, r, D(i, j), D(i + 1, j), D(i + 1, j + 1));
      if (p && r && t) tri(p, r, t, D(i, j), D(i + 1, j + 1), D(i, j + 1));
    }
  }
  // Teil-Rahmen (cm) in eine KI-Bildfläche (bw x bh px) einpassen
  const fitBox = ([wc, hc], bw, bh) => { const k = Math.min(bw / wc, bh / hc), w = wc * k, hh = hc * k; return {ox: (bw - w) / 2, oy: (bh - hh) / 2, w, h: hh}; };
  async function printFlat(api, input, side, hint) {
    const fd = new FormData(); fd.set('mode', 'print'); fd.set('side', side); fd.set('prompt', (PANEL_HINT + FILL + hint).slice(0, 1500)); fd.set('image', input, 'stoffteil.png');
    const r = await genFetch(api, fd);
    const j = await r.json().catch(() => ({})), b64 = j.data?.[0]?.b64_json;
    if (!r.ok || !b64) throw Error(j.error || 'Druckteil konnte nicht erstellt werden.');
    const bin = atob(b64), bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return createImageBitmap(new Blob([bytes], {type: 'image/png'}));
  }
  // KI-Ergebnis (oder Ersatz) -> Druckteil in voller Auflösung (32 px/cm)
  async function toPiece(src, box, [wc, hc], white) {
    const c = canvas(wc * PX_CM, hc * PX_CM), x = c.getContext('2d', {willReadFrequently: true});
    x.imageSmoothingQuality = 'high'; x.drawImage(src, box.ox * src.width / box.bw, box.oy * src.height / box.bh, box.w * src.width / box.bw, box.h * src.height / box.bh, 0, 0, c.width, c.height);
    if (white) whiten(x, c.width, c.height);
    return c;
  }
  // Sichtbaren Bereich (lay) mit weichem Rand über das KI-Ergebnis legen: die KI füllt nur das Graue, die Motive
  // bleiben genau so gross und an der Stelle wie im Kundenbild (Test 08.12.2026: KI hatte den Löwen ~1.7x vergrössert).
  function pasteBack(src, lay) {
    const w = lay.width, h = lay.height, F = Math.round(Math.max(w, h) * 0.008);
    const c = canvas(w, h), cx = c.getContext('2d'); cx.imageSmoothingQuality = 'high'; cx.drawImage(src, 0, 0, w, h); src.close?.();
    const m = canvas(w, h), mx = m.getContext('2d', {willReadFrequently: true});
    mx.filter = `blur(${F}px)`; mx.drawImage(lay, 0, 0); mx.filter = 'none';
    const d = mx.getImageData(0, 0, w, h), a = d.data;
    for (let i = 3; i < a.length; i += 4) { const v = a[i] >= 250 ? 255 : 0; a[i - 3] = a[i - 2] = a[i - 1] = 0; a[i] = v; }
    mx.putImageData(d, 0, 0);
    const f = canvas(w, h), fx = f.getContext('2d'); fx.filter = `blur(${F}px)`; fx.drawImage(m, 0, 0); fx.filter = 'none';
    fx.globalCompositeOperation = 'source-in'; fx.drawImage(lay, 0, 0);
    cx.drawImage(f, 0, 0); m.width = m.height = f.width = f.height = 1;
    return c;
  }
  async function buildParts(api, h) {
    const prof = h.prof, G = prof.geo, shirt = h.shirt, karten = window.ShirtboxAermelKarten;
    const W = 1536, H = 1024;
    const bmp = await createImageBitmap(shirt);
    const full = canvas(W, H), fx = full.getContext('2d', {willReadFrequently: true}); fx.drawImage(bmp, 0, 0, W, H); bmp.close();
    const px = fx.getImageData(0, 0, W, H).data, g0 = [px[0], px[1], px[2]];
    const tplBlob = await (await fetch(prof.vorlage, {cache: 'force-cache'})).blob();
    const tb = await createImageBitmap(tplBlob), tc = canvas(W, H), tx = tc.getContext('2d', {willReadFrequently: true}); tx.drawImage(tb, 0, 0, W, H); tb.close();
    const tp = tx.getImageData(0, 0, W, H).data; tc.width = tc.height = 1;
    const rectFor = view => {
      const [x0, y0, x1, y1] = geoRect(view, G), a = edges(tp, W, H, view, [tp[0], tp[1], tp[2]], G), b = edges(px, W, H, view, g0, G);
      const sx = (b.r - b.l) / Math.max(1, a.r - a.l), ok = sx > 0.85 && sx < 1.15 && Math.abs(b.bot - a.bot) < 60;
      if (!ok) return [x0, y0, x1, y1];
      const mx = v => b.l + (v - a.l) * sx, cyT = y0, sy = (b.bot - cyT) / Math.max(1, a.bot - cyT);
      return [mx(x0), y0, mx(x1), cyT + (y1 - cyT) * sy];
    };
    const rF = rectFor('front');
    const sw = Math.round((rF[2] - rF[0]) * 0.1), sy = Math.round(rF[1] + (rF[3] - rF[1]) * 0.25), sh = Math.round((rF[3] - rF[1]) * 0.65);
    const base = mainColor([...fx.getImageData(Math.round(rF[0]), sy, sw, sh).data, ...fx.getImageData(Math.round(rF[2] - sw), sy, sw, sh).data]);
    const white = base === '#ffffff', hint = prof.hint || '';
    // Eingabebilder bauen: sichtbare Teile auf transparenter Ebene (für den Ersatz), dazu Grau dahinter (für die KI)
    const jobs = [];
    for (const view of ['front', 'back']) {
      const bw = 1024, bh = 1536, box = {...fitBox(prof.teile[view], bw, bh), bw, bh};
      const lay = canvas(bw, bh), lx = lay.getContext('2d'); lx.imageSmoothingQuality = 'high';
      const rk = karten?.rumpf?.modelle?.[prof.modell]?.[view];
      if (rk) warpGrid(lx, full, rk, karten.rumpf.N, box.ox, box.oy, box.w, box.h);   // R17c: vermessene Karte (ganzes Teil)
      else { const [x0, y0, x1, y1] = view === 'front' ? rF : rectFor('back'), v0 = G[view].v0;
        lx.drawImage(full, x0, y0, x1 - x0, y1 - y0, box.ox + G.u0 * box.w, box.oy + v0 * box.h, (G.u1 - G.u0) * box.w, (G.v1 - v0) * box.h); }
      jobs.push({key: view, side: view, lay, box, teil: prof.teile[view]});
    }
    for (const key of ['sleeveL', 'sleeveR']) {
      const bw = 1536, bh = 1024, box = {...fitBox(prof.teile.sleeve, bw, bh), bw, bh};
      const lay = canvas(bw, bh), lx = lay.getContext('2d'); lx.imageSmoothingQuality = 'high';
      const k = karten?.modelle?.[prof.modell]?.[key];
      if (k) for (const view of ['front', 'back']) warpGrid(lx, full, k[view], karten.N, box.ox, box.oy, box.w, box.h);
      jobs.push({key, side: key, lay, box, teil: prof.teile.sleeve, leer: !k});
    }
    const parts = {}, fallback = [];
    await Promise.all(jobs.map(async jb => {
      const inp = canvas(jb.box.bw, jb.box.bh), ix = inp.getContext('2d'); ix.fillStyle = GRAU; ix.fillRect(0, 0, inp.width, inp.height); ix.drawImage(jb.lay, 0, 0);
      let src = null;
      try { src = await printFlat(api, await toBlob(inp), jb.side, hint); } catch (e) { console.warn('Druckteil ' + jb.key + ': KI nicht möglich, Ersatz:', e); }
      if (!src) {   // Ersatz: sichtbarer Bereich unverändert, Rest in der Grundfarbe des Shirts
        fallback.push(jb.key); const c = canvas(jb.box.bw, jb.box.bh), cx = c.getContext('2d'); cx.fillStyle = base; cx.fillRect(0, 0, c.width, c.height); cx.drawImage(jb.lay, 0, 0); src = c;
      } else if (jb.key === 'front' || jb.key === 'back') src = pasteBack(src, jb.lay);   // R17c: sichtbarer Bereich exakt aus dem Kundenbild (KI darf nichts verschieben/vergrössern)
      // Ärmel: KI-Ergebnis direkt (Vorder- und Rückansicht stossen in der Ärmelmitte zusammen; die KI gleicht diese Naht aus)
      jb.piece = await toPiece(src, jb.box, jb.teil, white); src.close?.(); inp.width = inp.height = 1; jb.lay.width = jb.lay.height = 1;
    }));
    for (const jb of jobs) { parts[jb.key] = await toBlob(jb.piece); }
    // Stoff für Kragen/Kapuze/Bündchen/Hüftbund: wie im Kundenbild. An den vermessenen Stellen dieser Teile die Farbe
    // messen: einfarbig (z. B. weisse Kapuze) -> genau diese Farbe; gemustert -> Muster aus der Ärmelmitte (dort nur Stoff).
    const probe = pts => { if (!pts?.length) return null; const cs = [];
      for (let i = 0; i < pts.length; i += 2) { const d = fx.getImageData(Math.max(0, pts[i] - 2), Math.max(0, pts[i + 1] - 2), 5, 5).data; let r = 0, g = 0, b = 0; for (let k = 0; k < d.length; k += 4) { r += d[k]; g += d[k + 1]; b += d[k + 2]; } cs.push([r / 25, g / 25, b / 25]); }
      // Median-Farbe; einfarbig, wenn mind. 60 % der Messpunkte nahe daran liegen (Rest = Schatten/Falten/Randpunkte)
      const med = [0, 1, 2].map(c => cs.map(v => v[c]).sort((x, y) => x - y)[cs.length >> 1]);
      const near = cs.filter(v => Math.hypot(v[0] - med[0], v[1] - med[1], v[2] - med[2]) < 45);
      const m = [0, 1, 2].map(c => near.reduce((a, v) => a + v[c], 0) / Math.max(1, near.length));
      const weiss = Math.min(...m) >= 212 && Math.max(...m) - Math.min(...m) < 14;
      return {hex: weiss ? '#ffffff' : '#' + m.map(v => Math.round(v).toString(16).padStart(2, '0')).join(''), plain: near.length >= cs.length * 0.6}; };
    const rib = probe(karten?.rippe?.[prof.modell]), lei = probe(karten?.leiste?.[prof.modell]);
    { let t2;
      if (rib?.plain) { t2 = canvas(64, 64); const x2 = t2.getContext('2d'); x2.fillStyle = rib.hex; x2.fillRect(0, 0, 64, 64); t2.tileCm = 4; }
      else { const sl = jobs.find(jb => jb.key === 'sleeveL').piece, [swc, shc] = prof.teile.sleeve;
        const tw = Math.round(swc * 0.3 * PX_CM), th = Math.round(shc * 0.3 * PX_CM), sx0 = Math.round(swc * 0.35 * PX_CM), sy0 = Math.round(shc * 0.3 * PX_CM);
        t2 = canvas(tw * 2, th * 2); const x2 = t2.getContext('2d');   // Ausschnitt + 3 gespiegelte Kopien (nahtlos)
        for (const [fxs, fys] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { x2.save(); x2.translate(fxs < 0 ? tw * 2 : 0, fys < 0 ? th * 2 : 0); x2.scale(fxs, fys); x2.drawImage(sl, sx0, sy0, tw, th, 0, 0, tw, th); x2.restore(); }
        t2.tileCm = 2 * tw / PX_CM; }
      parts.bg = await piece3('collar', t2, null, prof);
      if (prof.bgCm) parts.bgCm = prof.teile.collar.slice();
      if (prof.leiste || prof.rv) { if (lei?.plain) parts.placket = lei.hex; else { const n = 96, c = canvas(n, n), x = c.getContext('2d', {willReadFrequently: true}); x.drawImage(t2, 0, 0, n, n); parts.placket = mainColor(x.getImageData(0, 0, n, n).data); c.width = c.height = 1; } }
      cache.set(parts, {plan: null, tile: t2, shirt}); }
    for (const jb of jobs) { jb.piece.width = jb.piece.height = 1; }
    full.width = full.height = 1;
    h.plan = null; h.ersatz = fallback;
    return parts;
  }
  // Alte Schnittstelle (R15.1): Entwurf + Druckteile in einem Schritt (Oversize)
  async function generate(api, wish, photo, old) {
    const {preview, entwurf: h} = await entwurf(api, wish, photo, old, 'oversize');
    const parts = await druckteile(api, h);
    return {parts, preview, plan: h.plan || {}, painted: true, ersatz: h.ersatz};
  }
  return {generate, entwurf, druckteile, ausBild, profile: PROFILE, modelle: MODELLE, version: VERSION, _test: {readWish, localPlan, localSplit, piece}};
})();
