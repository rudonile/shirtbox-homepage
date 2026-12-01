// ShirtBOX R10 – Automatische Druckvorbereitung (läuft im Browser der Bestellseite).
//
// Ablauf pro Design:
// 1. Flache Druckgrafiken holen (Weg 1): Vorderseite, Rückseite und Hintergrundmuster werden vom
//    Bildgenerator separat als flache Grafiken erzeugt (mode=print). Ärmelmotive nur, wenn der Kunde
//    Ärmel ausdrücklich gewünscht hat. Das Vorschaubild wird NICHT zerschnitten.
//    Start schon beim Laden der Bestellseite im Hintergrund (unsichtbar), Ergebnis im Browser gespeichert.
// 2. Pro Druckvorlagengrösse (Bestellgrösse + 2) werden die Schnittteile gradiert, auf einen Druckbogen
//    gelegt, mit Hintergrund/Motiv gefüllt (inkl. Beschnitt) und als PDF in Originalgrösse ausgegeben:
//    Schnittlinie als Sonderfarbe "CutContour", eine Seite pro Druckgrösse.
// 3. Zusätzlich: PNG-Designvorschau und kleine PNG-Vorschau des Druckbogens.
// Nur für das Hersteller-Mail. Homepage, Designer, Bestellvorgang und die übrigen Mails bleiben unverändert.
(() => {
  'use strict';
  const S = window.ShirtboxSchnitt;
  if (!S) { console.error('schnittmuster-daten.js fehlt'); return; }
  const P = S.PARAMETER;
  const API = 'https://black-snow-2fdf.r-n.workers.dev';
  const PT = 72 / 2.54;              // pt pro cm
  const MAX_PIXELS = 8e6;            // Obergrenze pro Druckbild (Speicher iPhone, Mailgrösse)
  const MAX_UPSCALE = 2;             // höchstens 2x die Pixel der KI-Grafik (mehr bringt keine Schärfe, nur Grösse)
  const LABEL = 1.6;                 // Platz für die Beschriftung über jedem Teil (cm)

  // ---------------------------------------------------------------- Geometrie
  const bbox = pts => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const [x, y] of pts) { if (x < a) a = x; if (y < b) b = y; if (x > c) c = x; if (y > d) d = y; } return [a, b, c, d]; };
  const area = pts => pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;

  // Kontur um d cm nach aussen versetzen (für den Beschnitt).
  function offset(pts, d) {
    const n = pts.length, sign = area(pts) > 0 ? -1 : 1, out = [];
    for (let i = 0; i < n; i++) {
      const a = pts[(i - 1 + n) % n], p = pts[i], b = pts[(i + 1) % n];
      const n1 = norm2(p[1] - a[1], a[0] - p[0]), n2 = norm2(b[1] - p[1], p[0] - b[0]);
      let mx = n1[0] + n2[0], my = n1[1] + n2[1]; const ml = Math.hypot(mx, my) || 1; mx /= ml; my /= ml;
      const cos = Math.max(0.5, mx * n1[0] + my * n1[1]);
      out.push([p[0] + sign * mx * d / cos, p[1] + sign * my * d / cos]);
    }
    return out;
  }
  function norm2(x, y) { const l = Math.hypot(x, y) || 1; return [x / l, y / l]; }

  function faktor(regel, tabelle, groesse) {
    if (regel === 1) return {f: 1, ex: false};
    const [mass, halb] = regel.split('/');
    const a = S.wert(tabelle, mass, groesse), b = S.wert(tabelle, mass, P.grundgroesse);
    let f = a.wert / b.wert; if (halb) f = 1 + (f - 1) / 2;
    return {f, ex: a.extrapoliert};
  }

  // Schnittteile eines Modells auf eine Druckgrösse gradieren. Nahtzugabe bleibt konstant.
  function gradiere(modell, groesse) {
    const m = S.MODELLE[modell]; if (!m) throw Error('Kein Schnitt für Modell ' + modell);
    const sa = P.nahtzugabe; let extrapoliert = false; const masse = {};
    for (const k of ['A', 'B', 'C', 'D']) if (S.TABELLEN[m.tabelle][k]) { const w = S.wert(m.tabelle, k, groesse); masse[k] = w.wert; extrapoliert ||= w.extrapoliert; }
    const teile = S.TEILE[modell].map(t => {
      const regel = S.GRADIERUNG[t.group], fw = faktor(regel.w, m.tabelle, groesse), fh = faktor(regel.h, m.tabelle, groesse);
      const R = t.artBox || bbox(t.pts), rw = R[2] - R[0], rh = R[3] - R[1];
      const sx = ((rw - 2 * sa) * fw.f + 2 * sa) / rw, sy = ((rh - 2 * sa) * fh.f + 2 * sa) / rh;
      const cx = (R[0] + R[2]) / 2, top = R[1];
      const tf = ([x, y]) => [cx + (x - cx) * sx, top + (y - top) * sy];
      const pts = t.pts.map(tf), ab = t.artBox ? [...tf([t.artBox[0], t.artBox[1]]), ...tf([t.artBox[2], t.artBox[3]])] : null;
      return {id: t.id, name: t.name, art: t.art, pts, artBox: ab};
    });
    return {modell, groesse, teile, extrapoliert, masse};
  }

  // Teile spaltenweise auf den Druckbogen legen (Höhe wie Hersteller-PDF, Breite nach Bedarf).
  function lege(teile) {
    const b = P.beschnitt, gap = P.abstand, rand = P.rand;
    const items = teile.map(t => { const bb = bbox(t.pts); return {t, bb, w: bb[2] - bb[0] + 2 * b, h: bb[3] - bb[1] + 2 * b + LABEL}; })
      .sort((x, y) => y.h - x.h);
    const hoehe = Math.max(P.blatthoehe - 2 * rand, ...items.map(i => i.h));
    // Spalten: jedes Teil kommt in die Spalte, die dadurch am wenigsten breiter wird (sonst neue Spalte).
    const cols = [];
    for (const it of items) {
      let best = null, cost = it.w;
      for (const c of cols) if (c.y + it.h <= hoehe + 1e-6) { const k = Math.max(0, it.w - c.w); if (k < cost) { cost = k; best = c; } }
      if (!best) { best = {y: 0, w: 0, items: []}; cols.push(best); }
      best.w = Math.max(best.w, it.w); it.y = rand + best.y; best.y += it.h + gap; best.items.push(it);
    }
    let cx = rand; for (const c of cols) { for (const it of c.items) it.x = cx; cx += c.w + gap; }
    for (const c of cols) for (const it of c.items) it.w = c.w;
    const breite = cols.length ? cx - gap + rand : 2 * rand;
    const placed = items.map(it => {
      const dx = it.x + b - it.bb[0] + (it.w - (it.bb[2] - it.bb[0] + 2 * b)) / 2, dy = it.y + LABEL + b - it.bb[1];
      const mv = ([x, y]) => [x + dx, y + dy];
      const pts = it.t.pts.map(mv);
      return {...it.t, pts, bleed: offset(pts, b), artBox: it.t.artBox ? [...mv(it.t.artBox.slice(0, 2)), ...mv(it.t.artBox.slice(2))] : bbox(pts), label: [it.x, it.y + LABEL * 0.7]};
    });
    return {breite: Math.ceil(breite), hoehe: Math.max(P.blatthoehe, Math.ceil(hoehe + 2 * rand)), teile: placed};
  }

  // ---------------------------------------------------------------- Flache Grafiken
  function idb() { return new Promise((res, rej) => { const r = indexedDB.open('shirtbox-druckgrafik', 1); r.onupgradeneeded = () => r.result.createObjectStore('art'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
  async function cacheGet(key) { try { const db = await idb(); return await new Promise(res => { const q = db.transaction('art').objectStore('art').get(key); q.onsuccess = () => { db.close(); const v = q.result; res(v ? new Blob([v.data], {type: v.type}) : null); }; q.onerror = () => { db.close(); res(null); }; }); } catch { return null; } }
  async function cachePut(key, blob) { try { const db = await idb(), data = await blob.arrayBuffer(); await new Promise(res => { const tx = db.transaction('art', 'readwrite'); tx.objectStore('art').put({data, type: blob.type, at: Date.now()}, key); tx.oncomplete = tx.onerror = () => { db.close(); res(); }; }); } catch {} }
  async function hash(blob) { const d = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()); return [...new Uint8Array(d)].slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join(''); }

  const wantsSleeves = d => /ärmel|aermel|sleeve/i.test(String(d.prompt || '') + ' ' + String(d.placement || ''))
    || (d.originals || []).some(o => /left|right/i.test(String(o.region || '')));

  async function requestArt(design, side) {
    const form = new FormData();
    form.set('mode', 'print'); form.set('side', side); form.set('modell', design.model || 'polo');
    form.set('prompt', String(design.prompt || 'Shirt-Design').slice(0, 1500));
    form.set('image', design.blob, 'vorschau.' + (design.blob.type === 'image/png' ? 'png' : 'jpg'));
    const r = await fetch(`${API}/generate`, {method: 'POST', body: form, signal: AbortSignal.timeout(190000)});
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw Error(data.error || 'HTTP ' + r.status);
    const b64 = data.data?.[0]?.b64_json; if (!b64) throw Error('keine Grafik');
    const bin = atob(b64), bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], {type: 'image/png'});
  }

  const pending = new Map();
  // Grafiken für ein Design holen (KI, sonst Ersatz). Mehrfachaufrufe teilen sich dieselbe Anfrage.
  async function grafiken(design) {
    const h = await hash(design.blob), key = `${h}:${design.model}`;
    if (pending.has(key)) return pending.get(key);
    const job = (async () => {
      const sides = ['front', 'back', 'background', ...(wantsSleeves(design) ? ['sleeveL', 'sleeveR'] : [])];
      const art = {quelle: 'KI (flache Grafiken)', hinweise: []};
      await Promise.all(sides.map(async side => {
        const ck = `${h}:${design.model}:${side}`;
        let blob = await cacheGet(ck);
        if (!blob) { try { blob = await requestArt(design, side); await cachePut(ck, blob); } catch (e) { art.hinweise.push(`${side}: ${e.message}`); } }
        if (blob) art[side === 'background' ? 'bg' : side] = blob;
      }));
      if (!art.front || !art.back || !art.bg) {
        const fb = await ersatz(design.blob);
        for (const k of ['front', 'back', 'bg']) if (!art[k]) art[k] = fb[k];
        art.quelle = 'ERSATZ – KI-Grafik fehlte, aus Vorschaubild abgeleitet. Vor dem Druck prüfen!';
      }
      return art;
    })();
    pending.set(key, job);
    // Ersatz nicht festhalten: beim Absenden wird die KI noch einmal versucht.
    job.then(a => { if (a.quelle.startsWith('ERSATZ')) pending.delete(key); }, () => pending.delete(key));
    return job;
  }

  // Notlösung ohne KI: Grundfarbe aus dem Vorschaubild, Rumpf-Ausschnitt als Motiv (mit Warnung im Mail).
  async function ersatz(blob) {
    const bmp = await createImageBitmap(blob), W = 384, H = Math.round(bmp.height * W / bmp.width);
    const c = canvas(W, H), x = c.getContext('2d', {willReadFrequently: true}); x.drawImage(bmp, 0, 0, W, H);
    const px = x.getImageData(0, 0, W, H).data, bgc = [px[0], px[1], px[2]];
    const out = {};
    for (const [side, x0] of [['front', 0], ['back', W / 2]]) {
      let a = W, b = H, cc = 0, d = 0;
      for (let y = 0; y < H; y++) for (let xx = x0; xx < x0 + W / 2; xx++) { const i = (y * W + xx) * 4; if (Math.abs(px[i] - bgc[0]) + Math.abs(px[i + 1] - bgc[1]) + Math.abs(px[i + 2] - bgc[2]) > 40) { a = Math.min(a, xx); cc = Math.max(cc, xx); b = Math.min(b, y); d = Math.max(d, y); } }
      if (cc <= a) { a = x0; cc = x0 + W / 2; b = 0; d = H; }
      const sw = (cc - a) * bmp.width / W, sh = (d - b) * bmp.height / H;
      const r = [a * bmp.width / W + sw * 0.24, b * bmp.height / H + sh * 0.14, sw * 0.52, sh * 0.84];
      const k = canvas(Math.round(r[2]), Math.round(r[3])); k.getContext('2d').drawImage(bmp, ...r, 0, 0, k.width, k.height);
      out[side] = await toBlob(k, 'image/png');
      if (side === 'front') {
        const s = k.getContext('2d').getImageData(0, Math.round(k.height * 0.9), k.width, Math.max(1, Math.round(k.height * 0.08))).data;
        const ch = [0, 1, 2].map(o => { const v = []; for (let i = o; i < s.length; i += 4) v.push(s[i]); v.sort((m, n) => m - n); return v[v.length >> 1]; });
        const t = canvas(8, 8), tx = t.getContext('2d'); tx.fillStyle = `rgb(${ch.join(',')})`; tx.fillRect(0, 0, 8, 8); out.bg = await toBlob(t, 'image/png');
      }
    }
    bmp.close();
    return out;
  }

  // ---------------------------------------------------------------- Bilder
  function canvas(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
  function toBlob(c, type, q) { return new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(Error('Bild konnte nicht erzeugt werden')), type, q)); }
  // Bild in Zielgrösse (cm bei P.dpi, begrenzt) neu berechnen und als JPEG liefern.
  async function druckbild(blob, wcm, hcm) {
    const bmp = await createImageBitmap(blob);
    let w = wcm / 2.54 * P.dpi, h = hcm / 2.54 * P.dpi;
    const s = Math.min(1, Math.sqrt(MAX_PIXELS / (w * h)), MAX_UPSCALE * Math.sqrt(bmp.width * bmp.height / (w * h))); w *= s; h *= s;
    const c = canvas(w, h), x = c.getContext('2d'); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
    x.drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
    const jpg = new Uint8Array(await (await toBlob(c, 'image/jpeg', P.jpegQualitaet)).arrayBuffer());
    return {jpg, w: c.width, h: c.height, dpi: Math.round(c.width / (wcm / 2.54)), canvas: c};
  }
  async function seitenverhaeltnis(blob) { const b = await createImageBitmap(blob); const r = b.width / b.height; b.close(); return r; }

  // Bildrahmen "cover": Bild füllt den Rahmen (inkl. Beschnitt) vollständig, mittig.
  function cover(box, ar) {
    const b = P.beschnitt, x0 = box[0] - b, y0 = box[1] - b, w = box[2] - box[0] + 2 * b, h = box[3] - box[1] + 2 * b;
    return w / h > ar ? [x0, y0 + (h - w / ar) / 2, w, w / ar] : [x0 + (w - h * ar) / 2, y0, h * ar, h];
  }
  function kacheln(teil, fn) {
    const T = P.kachel, bb = bbox(teil.bleed);
    for (let x = Math.floor(bb[0] / T) * T; x < bb[2]; x += T) for (let y = Math.floor(bb[1] / T) * T; y < bb[3]; y += T) fn(x, y, T);
  }

  // ---------------------------------------------------------------- PDF
  const latin = s => String(s).replace(/[–—]/g, '-').replace(/[^\x20-\x7e\xa0-\xff]/g, '?').replace(/[\\()]/g, m => '\\' + m);
  const f2 = n => (Math.round(n * 100) / 100).toString();
  async function deflate(bytes) {
    if (typeof CompressionStream !== 'function') return null;
    const s = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'));
    return new Uint8Array(await new Response(s).arrayBuffer());
  }
  async function pdf(seiten, bilder, info) {
    const enc = new TextEncoder(), parts = [], offsets = []; let len = 0;
    const push = b => { const u = typeof b === 'string' ? Uint8Array.from(b, c => c.charCodeAt(0) & 255) : b; parts.push(u); len += u.length; };
    const objs = []; const obj = () => objs.push(null) && objs.length;
    const CAT = obj(), PAGES = obj(), FONT = obj(), INFO = obj();
    const imgIds = {}; for (const k of Object.keys(bilder)) imgIds[k] = obj();
    const pageIds = seiten.map(() => [obj(), obj()]);
    const body = {};
    body[CAT] = `<< /Type /Catalog /Pages ${PAGES} 0 R >>`;
    body[PAGES] = `<< /Type /Pages /Kids [${pageIds.map(p => p[0] + ' 0 R').join(' ')}] /Count ${seiten.length} >>`;
    body[FONT] = `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>`;
    body[INFO] = `<< /Title (${latin(info.titel)}) /Subject (${latin(info.thema)}) /Creator (ShirtBOX R10 Druckvorbereitung) /Producer (ShirtBOX) >>`;
    const xobj = Object.entries(imgIds).map(([k, id]) => `/Im${k} ${id} 0 R`).join(' ');
    const res = `<< /Font << /F1 ${FONT} 0 R >> /XObject << ${xobj} >> /ColorSpace << /CS0 [/Separation /CutContour /DeviceCMYK << /FunctionType 2 /Domain [0 1] /C0 [0 0 0 0] /C1 [0 1 0 0] /N 1 >>] >> >>`;
    const streams = {};
    for (const [k, id] of Object.entries(imgIds)) { const b = bilder[k]; body[id] = `<< /Type /XObject /Subtype /Image /Width ${b.w} /Height ${b.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${b.jpg.length} >>`; streams[id] = b.jpg; }
    for (const [i, s] of seiten.entries()) {
      const [pid, cid] = pageIds[i], W = s.lage.breite * PT, H = s.lage.hoehe * PT, raw = enc.encode(s.inhalt(H)), z = await deflate(raw);
      body[pid] = `<< /Type /Page /Parent ${PAGES} 0 R /MediaBox [0 0 ${f2(W)} ${f2(H)}] /TrimBox [0 0 ${f2(W)} ${f2(H)}] /Resources ${res} /Contents ${cid} 0 R /UserUnit 1 >>`;
      body[cid] = `<< /Length ${(z || raw).length}${z ? ' /Filter /FlateDecode' : ''} >>`; streams[cid] = z || raw;
    }
    push('%PDF-1.6\n%\xe2\xe3\xcf\xd3\n');
    for (let id = 1; id <= objs.length; id++) {
      offsets[id] = len; push(`${id} 0 obj\n${body[id]}\n`);
      if (streams[id]) { push('stream\n'); push(streams[id]); push('\nendstream\n'); }
      push('endobj\n');
    }
    const xref = len;
    push(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.slice(1).map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')}`);
    push(`trailer\n<< /Size ${objs.length + 1} /Root ${CAT} 0 R /Info ${INFO} 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    return new Blob(parts, {type: 'application/pdf'});
  }

  // Inhalt einer PDF-Seite (Koordinaten: cm, y nach unten -> pt, y nach oben).
  function seitenInhalt(lage, kopf, ar, vorhanden) {
    return H => {
      const X = x => f2(x * PT), Y = y => f2(H - y * PT), out = [];
      const path = pts => pts.map((p, i) => `${X(p[0])} ${Y(p[1])} ${i ? 'l' : 'm'}`).join('\n') + '\nh';
      const img = (k, x, y, w, h) => out.push(`q ${f2(w * PT)} 0 0 ${f2(h * PT)} ${X(x)} ${f2(H - (y + h) * PT)} cm /Im${k} Do Q`);
      for (const t of lage.teile) {
        out.push('q', path(t.bleed), 'W n');
        kacheln(t, (x, y, T) => img('bg', x, y, T, T));
        if (t.art !== 'bg' && vorhanden[t.art]) { const r = cover(t.artBox, ar[t.art]); img(t.art, ...r); }
        out.push('Q');
        out.push(`q /CS0 CS 1 SCN ${f2(P.schnittlinie)} w 1 j`, path(t.pts), 'S Q');
        out.push(`BT /F1 30 Tf 0 g ${X(t.label[0])} ${Y(t.label[1])} Td (${latin(kopf.kurz + ' · ' + t.name + ' · ' + kopf.groesse)}) Tj ET`);
      }
      out.push(`BT /F1 34 Tf 0 g ${X(P.rand)} ${f2(H - 1.6 * PT)} Td (${latin(kopf.lang)}) Tj ET`);
      return out.join('\n');
    };
  }

  // Kleine PNG-Vorschau eines Druckbogens.
  async function vorschauPng(lage, kopf, quellen, ar) {
    const s = Math.min(6, 2400 / lage.breite), c = canvas(lage.breite * s, lage.hoehe * s), x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.scale(s, s);
    const trace = pts => { x.beginPath(); pts.forEach((p, i) => i ? x.lineTo(...p) : x.moveTo(...p)); x.closePath(); };
    for (const t of lage.teile) {
      x.save(); trace(t.bleed); x.clip();
      kacheln(t, (a, b, T) => x.drawImage(quellen.bg, a, b, T, T));
      if (t.art !== 'bg' && quellen[t.art]) x.drawImage(quellen[t.art], ...cover(t.artBox, ar[t.art]));
      x.restore(); trace(t.pts); x.lineWidth = 0.15; x.strokeStyle = '#e6007e'; x.stroke();
      x.fillStyle = '#000'; x.font = '1.1px Arial'; x.fillText(`${t.name} · ${kopf.groesse}`, t.label[0], t.label[1]);
    }
    x.font = '1.4px Arial'; x.fillText(kopf.lang, P.rand, 2); return toBlob(c, 'image/jpeg', 0.85);
  }

  async function png(blob) { if (blob.type === 'image/png') return blob; const b = await createImageBitmap(blob), c = canvas(b.width, b.height); c.getContext('2d').drawImage(b, 0, 0); b.close(); return toBlob(c, 'image/png'); }

  // ---------------------------------------------------------------- Öffentliche Funktion
  // design: {blob, model, prompt, number, rows:[{size, count}]}  ->  {files:[File], info}
  async function erstelle(design, {timeout = 150000} = {}) {
    const modell = design.model in S.MODELLE ? design.model : null;
    const nr = String(design.number || 1).padStart(2, '0'), base = `ShirtBOX_Design-${nr}`;
    // Die PNG-Designvorschau schickt das Formular schon als Druckdatei mit; der Worker hängt sie ans Hersteller-Mail.
    const files = [];
    if (!modell) return {files, info: {modell: design.model, fehler: 'Für dieses Modell gibt es keinen Schnitt.'}};
    const groessen = [...new Set(design.rows.map(r => S.druckgroesse(r.size)).filter(Boolean))].sort((a, b) => S.LEITER.indexOf(a) - S.LEITER.indexOf(b));
    if (!groessen.length) throw Error(`Design ${nr}: keine gültige Grösse`);
    const art = await Promise.race([grafiken(design), new Promise(r => setTimeout(() => r(null), timeout))]) || await (async () => {
      const fb = await ersatz(design.blob); return {...fb, quelle: 'ERSATZ – KI-Grafik nicht rechtzeitig fertig, aus Vorschaubild abgeleitet. Vor dem Druck prüfen!', hinweise: ['Zeitüberschreitung']};
    })();
    const m = S.MODELLE[modell], seiten = groessen.map(g => ({g, grad: gradiere(modell, g)}));
    for (const s of seiten) s.lage = lege(s.grad.teile);
    // Benötigte Bildgrösse = grösster Rahmen über alle Seiten (ein Bild für alle Grössen).
    const need = {bg: [P.kachel, P.kachel]};
    const arQ = {}; for (const k of ['front', 'back', 'sleeveL', 'sleeveR']) if (art[k]) arQ[k] = await seitenverhaeltnis(art[k]);
    for (const s of seiten) for (const t of s.lage.teile) if (t.art !== 'bg' && art[t.art]) {
      const r = cover(t.artBox, arQ[t.art]), n = need[t.art] || [0, 0];
      need[t.art] = [Math.max(n[0], r[2]), Math.max(n[1], r[3])];
    }
    const bilder = {}, ar = {}, vorhanden = {};
    for (const [k, [w, h]] of Object.entries(need)) { if (!art[k]) continue; const b = await druckbild(art[k], w, h); bilder[k] = b; ar[k] = b.w / b.h; vorhanden[k] = true; }
    const zeilen = design.rows.map(r => ({kunde: S.norm(r.size), druck: S.druckgroesse(r.size), anzahl: Number(r.count ?? r.quantity)}));
    const titel = `${base} ${m.label}`;
    const pdfSeiten = seiten.map(s => {
      const kunden = zeilen.filter(z => z.druck === s.g).map(z => `${z.kunde} x${z.anzahl}`).join(', ');
      const kopf = {groesse: s.g, kurz: `D${nr}`, lang: `ShirtBOX Design ${nr} · ${m.label} · Druckvorlage ${s.g} (Kunde ${kunden}) · ${s.lage.breite} x ${s.lage.hoehe} cm · Schnitt: ${m.quelle}${s.grad.extrapoliert ? ' · MASSE EXTRAPOLIERT' : ''} · Naht ${P.nahtzugabe} cm inkl. · Beschnitt ${P.beschnitt * 10} mm · ${P.farbprofil} · Schnittlinie = CutContour`};
      return {lage: s.lage, kopf, inhalt: seitenInhalt(s.lage, kopf, ar, vorhanden)};
    });
    const thema = `Grafik: ${art.quelle}. Grundschnitt ${P.grundgroesse} (Annahme).`;
    const pdfBlob = await pdf(pdfSeiten, Object.fromEntries(Object.entries(bilder).map(([k, b]) => [k, b])), {titel, thema});
    files.push(new File([pdfBlob], `${base}_Schnittmuster.pdf`, {type: 'application/pdf'}));
    const quellen = Object.fromEntries(Object.entries(bilder).map(([k, b]) => [k, b.canvas]));
    files.push(new File([await vorschauPng(pdfSeiten[0].lage, pdfSeiten[0].kopf, quellen, ar)], `${base}_Schnittmuster-Vorschau.jpg`, {type: 'image/jpeg'}));
    for (const b of Object.values(bilder)) { b.canvas.width = b.canvas.height = 1; }
    return {files, info: {
      modell: m.label, test: !!m.test, schnitt: m.quelle, grafik: art.quelle, hinweise: art.hinweise || [],
      dpi: Object.fromEntries(Object.entries(bilder).map(([k, b]) => [k, b.dpi])),
      groessen: zeilen.map(z => ({...z, extrapoliert: gradiere(modell, z.druck).extrapoliert})),
      boegen: seiten.map(s => ({groesse: s.g, breite: s.lage.breite, hoehe: s.lage.hoehe, masse: s.grad.masse, extrapoliert: s.grad.extrapoliert})),
      parameter: {...P}
    }};
  }

  // Designs aus der Übernahme lesen (Modell und Beschreibung stehen dort).
  async function designs() {
    const saved = await window.ShirtboxDesignTransfer?.load?.().catch(() => null);
    return (saved?.blobs || []).map((item, i) => ({blob: item.blob || item, model: item.model || (/Modell: Hoodie/.test(item.prompt || '') ? 'hoodie' : /Modell: T-Shirt/.test(item.prompt || '') ? 'tshirt' : /Modell: Zip-Shirt/.test(item.prompt || '') ? 'zip' : /Modell: Oversize/.test(item.prompt || '') ? 'oversize' : 'polo'), prompt: item.prompt || '', placement: item.placement || '', originals: item.originals || [], number: item.number || i + 1}));
  }
  // Im Hintergrund vorbereiten, sobald die Bestellseite die Designs kennt (keine sichtbare Änderung).
  async function vorbereiten() {
    try { for (const d of await designs()) if (d.model in S.MODELLE && d.blob instanceof Blob) grafiken(d).catch(() => {}); } catch {}
  }

  window.ShirtboxPrint = {erstelle, designs, vorbereiten, gradiere, lege, grafiken};
  if (document.getElementById('bestellung')) setTimeout(vorbereiten, 1500);
})();
