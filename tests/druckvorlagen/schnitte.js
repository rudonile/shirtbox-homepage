// Exportiert die Schnittlinien (normiert auf den Bildrahmen) für compare.py
global.window = {}; const S = require('../../schnittmuster-daten.js'); const out = {};
for (const m of ['polo', 'tshirt', 'zip', 'hoodie']) { out[m] = {}; for (const t of S.TEILE[m]) { const xs = t.pts.map(p => p[0]), ys = t.pts.map(p => p[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0; out[m][t.id] = {art: t.art, w, h, pts: t.pts.map(([x, y]) => [(x - x0) / w, (y - y0) / h])}; } }
process.stdout.write(JSON.stringify(out));
