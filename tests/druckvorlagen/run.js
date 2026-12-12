// ShirtBOX – Browser-Test der Schnittmuster-/Druckvorlagen-Erzeugung (Playwright, nicht für die Homepage).
//
//   node tests/druckvorlagen/run.js                 alle Fälle
//   node tests/druckvorlagen/run.js polo-elefant    nur Fälle, deren Name den Text enthält
//
// Ablauf je Fall (echter Designer, echte Bestellseite, echte druckvorbereitung.js):
//  1. designhilfe.html öffnen, Modell wählen, Beschreibung eingeben, Rechte bestätigen, "T-Shirt designen".
//     Die KI (Bild-Worker) wird NICHT aufgerufen: Der Test fängt die Anfrage ab und liefert ein Vorschaubild, das aus
//     bekannten Soll-Druckteilen mit dem 3D-Modell gerendert ist (testdesigns.js) – optional leicht verschoben/skaliert/
//     unscharf/JPG wie ein echtes KI-Bild.
//  2. PNG-Vorschau prüfen (Screenshot), "T-Shirt zur Bestellung" -> Druckteile werden erstellt -> bestellen.html.
//  3. Auf bestellen.html ShirtboxPrint.erstelle() aufrufen (wie formular.js beim Absenden) – OHNE die Bestellung zu senden.
//     Alle Netzanfragen ausser localhost werden blockiert (keine Bestellung, keine Mail, keine Zahlung).
//  4. Druckteile, ZIP (entpackt), Druckbogen-PDF und Übersicht speichern -> ergebnisse/<fall>/; compare.py bewertet.
// Modus "vorher": oversize-flat-r18.js wird wie auf dem Stand vom 12.12.2026 als fehlend (404) behandelt.
'use strict';
const {chromium} = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..', '..'), OUT = path.join(__dirname, 'ergebnisse');
const AI = 'https://black-snow-2fdf.r-n.workers.dev';
// druckvorbereitung.js im Stand vom 12.12.2026 (vor R18) für die Vorher-Fälle
const VORHER_DRUCK = require('child_process').execSync('git show ff6bf0c:druckvorbereitung.js', {cwd: ROOT}).toString();

const FAELLE = [
  {name: 'polo-ki-elefant-streifen', modell: 'polo', ki: true},
  {name: 'polo-ki-elefant-streifen-jpg', modell: 'polo', ki: true, abweichung: true},
  {name: 'tshirt-ki-elefant-streifen', modell: 'tshirt', ki: true},
  {name: 'polo-elefant', modell: 'polo', design: 'elefant'},
  {name: 'polo-elefant-ki-abweichung', modell: 'polo', design: 'elefant', abweichung: true},
  {name: 'polo-zuerich', modell: 'polo', design: 'zuerich'},
  {name: 'polo-zuerich-ki-abweichung', modell: 'polo', design: 'zuerich', abweichung: true},
  {name: 'polo-weiss', modell: 'polo', design: 'weiss'},
  {name: 'polo-raster', modell: 'polo', design: 'raster'},
  {name: 'tshirt-elefant', modell: 'tshirt', design: 'elefant'},
  {name: 'tshirt-raster', modell: 'tshirt', design: 'raster'},
  {name: 'zip-zuerich', modell: 'zip', design: 'zuerich'},
  {name: 'zip-raster-ki-abweichung', modell: 'zip', design: 'raster', abweichung: true},
  // Design wurde mit dem kaputten Stand erstellt (Modul fehlte im Designer), Bestellung mit der Reparatur:
  {name: 'reparatur-polo-elefant-altes-design', modell: 'polo', design: 'elefant', nurDesignerOhneModul: true},
  {name: 'vorher-polo-elefant', modell: 'polo', design: 'elefant', vorher: true},
  {name: 'vorher-polo-zuerich', modell: 'polo', design: 'zuerich', vorher: true}
];
const MIME = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json'};
function server() {
  return new Promise(res => {
    const s = http.createServer((req, rsp) => {
      const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
      if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { rsp.writeHead(404); return rsp.end(); }
      rsp.writeHead(200, {'content-type': MIME[path.extname(p)] || 'application/octet-stream'}); fs.createReadStream(p).pipe(rsp);
    }).listen(0, '127.0.0.1', () => res(s));
  });
}
const save = (dir, name, dataUrl) => fs.writeFileSync(path.join(dir, name), Buffer.from(dataUrl.split(',')[1], 'base64'));

async function fall(browser, base, F) {
  const dir = path.join(OUT, F.name); fs.rmSync(dir, {recursive: true, force: true}); fs.mkdirSync(dir, {recursive: true});
  const ctx = await browser.newContext({viewport: {width: 1400, height: 1000}, deviceScaleFactor: 1});
  const log = []; let preview = null, aiCalls = 0;
  await ctx.route('**/*', async route => {
    const u = route.request().url();
    if (u.startsWith(base)) {
      if (F.vorher && /oversize-flat-r18\.js/.test(u)) return route.fulfill({status: 404, body: ''});   // Stand 12.12.2026: Datei fehlt
      if (F.vorher && /druckvorbereitung\.js/.test(u)) return route.fulfill({status: 200, contentType: 'text/javascript', body: VORHER_DRUCK});   // Stand 12.12.2026
      if (F.nurDesignerOhneModul && /oversize-flat-r18\.js/.test(u) && /designhilfe/.test(route.request().frame()?.url() || '')) return route.fulfill({status: 404, body: ''});
      return route.continue();
    }
    if (u.startsWith(AI)) {   // KI-Stub
      aiCalls++;
      if (!preview) return route.fulfill({status: 503, body: '{"error":"kein Testbild"}'});
      return route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify({data: [{b64_json: preview.split(',')[1]}]})});
    }
    log.push('blockiert: ' + u.slice(0, 120)); return route.abort();
  });
  const page = await ctx.newPage();
  page.on('console', m => { if (['error', 'warning'].includes(m.type())) log.push(m.type() + ': ' + m.text().slice(0, 300)); });
  page.on('pageerror', e => log.push('pageerror: ' + e.message));
  await page.goto(base + '/designhilfe.html', {waitUntil: 'load'});
  await page.addScriptTag({path: path.join(__dirname, 'testdesigns.js')});
  // Soll-Teile und Vorschau (Rendering immer mit dem R18-Modul, damit Profil/Masse bekannt sind)
  const gen = await page.evaluate(async ({d, m}) => {
    if (!window.OversizeFlat) { await new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'oversize-flat.js?v=r17c'; s.onload = res; s.onerror = rej; document.head.append(s); }); }
    return d ? window.SBTest.make(d, m) : window.SBTest.makeKi(m);
  }, {d: F.ki ? null : F.design, m: F.modell});
  for (const [k, v] of Object.entries(gen.soll)) save(dir, `soll_${k}.png`, v);
  preview = gen.vorschau;
  if (F.abweichung) {   // wie ein echtes KI-Bild: leicht verschoben, skaliert, unscharf, JPG
    preview = await page.evaluate(async src => {
      const i = new Image(); await new Promise(r => { i.onload = r; i.src = src; });
      const c = document.createElement('canvas'); c.width = 1536; c.height = 1024; const x = c.getContext('2d');
      x.fillStyle = '#6c6c6c'; x.fillRect(0, 0, 1536, 1024); x.filter = 'blur(0.7px) saturate(1.08)';
      x.drawImage(i, 0, 0, 768, 1024, 9, -7, 768 * 1.03, 1024 * 1.03);          // vorne: +3 %, verschoben
      x.drawImage(i, 768, 0, 768, 1024, 768 - 10, 6, 768 * 0.975, 1024 * 0.975); // hinten: -2.5 %
      return c.toDataURL('image/jpeg', 0.86);
    }, preview);
  }
  save(dir, 'ki_vorschau' + (preview.startsWith('data:image/jpeg') ? '.jpg' : '.png'), preview);
  // Seite neu laden: der Test-Code darf den Ablauf nicht beeinflussen
  await page.goto(base + '/designhilfe.html', {waitUntil: 'load'});
  const flatVersion = await page.evaluate(() => window.OversizeFlat?.version || null);
  // 1. Designer: Modell, Idee, Rechte, Design erstellen
  await page.click(`#studio-models > button[data-model="${F.modell}"]`);
  await page.fill('#studio-keyword', gen.prompt);
  await page.check('#studio-rights');
  await page.click('#studio-surprise');
  await page.waitForFunction(() => document.querySelectorAll('#studio-designs .studio-card').length > 0 && !document.body.classList.contains('is-generating'), null, {timeout: 120000});
  await page.waitForTimeout(800);
  await page.screenshot({path: path.join(dir, '1_designer_vorschau.png')});
  // 2. Zur Bestellung (Druckteile entstehen hier)
  const t0 = Date.now();
  await Promise.all([page.waitForURL(/bestellen\.html/, {timeout: 180000}), page.click('#studio-order-button')]);
  const prepMs = Date.now() - t0;
  await page.waitForFunction(() => !!window.ShirtboxPrint && !!window.ShirtboxDesignTransfer, null, {timeout: 30000});
  await page.waitForTimeout(1200);
  await page.screenshot({path: path.join(dir, '2_bestellseite.png'), fullPage: false});
  // 3. Druckdateien wie beim Absenden erzeugen (ohne Senden)
  const res = await page.evaluate(async () => {
    const toUrl = b => new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); });
    const d = (await window.ShirtboxPrint.designs())[0];
    const side = {};
    if (d.sidePrints) for (const [k, v] of Object.entries(d.sidePrints)) side[k] = v instanceof Blob ? await toUrl(v) : v;
    const t = performance.now();
    let out, fehler = null;
    try { out = await window.ShirtboxPrint.erstelle({...d, rows: [{size: 'M', count: 2}, {size: 'XL', count: 1}]}); } catch (e) { fehler = String(e?.message || e); }
    const files = out ? await Promise.all(out.files.map(async f => ({name: f.name, url: await toUrl(f)}))) : [];
    return {model: d.model, side, files, info: out?.info || null, fehler, ms: Math.round(performance.now() - t)};
  });
  for (const [k, v] of Object.entries(res.side)) if (typeof v === 'string' && v.startsWith('data:')) save(dir, `druckteil_${k}.png`, v);
  for (const f of res.files) save(dir, f.name, f.url);
  const bericht = {fall: F, flatVersion, aiAufrufe: aiCalls, vorbereitungMs: prepMs, erstelleMs: res.ms, modell: res.model, fehler: res.fehler, info: res.info,
    teileInfo: res.side.info || null, placket: typeof res.side.placket === 'string' ? res.side.placket : null, dateien: res.files.map(f => f.name), log};
  fs.writeFileSync(path.join(dir, 'bericht.json'), JSON.stringify(bericht, null, 2));
  await ctx.close();
  return bericht;
}

(async () => {
  const filter = process.argv[2] || '';
  const srv = await server(), base = `http://127.0.0.1:${srv.address().port}`;
  const browser = await chromium.launch({args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']});
  fs.mkdirSync(OUT, {recursive: true});
  let ok = true;
  for (const F of FAELLE.filter(f => f.name.includes(filter))) {
    try {
      const b = await fall(browser, base, F);
      console.log(`${F.name}: modul=${b.flatVersion} KI-Aufrufe=${b.aiAufrufe} Druckteile=${(b.vorbereitungMs / 1000).toFixed(1)}s erstelle=${(b.erstelleMs / 1000).toFixed(1)}s dateien=${b.dateien.join(', ')}${b.fehler ? ' FEHLER=' + b.fehler : ''}`);
      if (b.teileInfo) console.log('   ', JSON.stringify(b.teileInfo));
      const errs = b.log.filter(l => /error/.test(l)); if (errs.length) console.log('    Konsole:', errs.slice(0, 5).join(' | '));
    } catch (e) { ok = false; console.log(`${F.name}: ABBRUCH ${e.message.split('\n')[0]}`); }
  }
  await browser.close(); srv.close();
  process.exit(ok ? 0 : 1);
})();
