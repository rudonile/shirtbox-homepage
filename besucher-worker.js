// ShirtBOX Besucherzähler. Beantwortet nur /api/besucher, alles andere bleibt die normale Homepage.
// POST zählt einen Besuch, GET liefert Besucher und Bestellungen für das Widget.
// Datenschutz: keine Cookies, keine IP-Speicherung. Der verschlüsselte Tagesschlüssel wird beim ersten Besuch am nächsten Tag gelöscht.
import { DurableObject } from 'cloudflare:workers';

const HERKUNFT = new Set(['https://shirtbox.ch', 'https://www.shirtbox.ch']);
const ROBOTER = /bot|crawl|spider|slurp|preview|headless|lighthouse|monitor|curl|wget|python/i;
const tagHeute = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Zurich', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const tagVor = (tag, n) => new Date(Date.parse(tag + 'T00:00:00Z') - n * 86400000).toISOString().slice(0, 10);

export class Besucher extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS tage (tag TEXT PRIMARY KEY, anzahl INTEGER NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS gesehen (tag TEXT NOT NULL, wer TEXT NOT NULL, PRIMARY KEY (tag, wer))');
    this.sql.exec('CREATE TABLE IF NOT EXISTS salz (tag TEXT PRIMARY KEY, wert TEXT NOT NULL)');
  }
  async zaehle(wer) {
    const tag = tagHeute();
    this.sql.exec('DELETE FROM gesehen WHERE tag <> ?', tag);
    this.sql.exec('DELETE FROM salz WHERE tag <> ?', tag);
    this.sql.exec('INSERT OR IGNORE INTO salz (tag, wert) VALUES (?, ?)', tag, crypto.randomUUID());
    const salz = this.sql.exec('SELECT wert FROM salz WHERE tag = ?', tag).one().wert;
    const roh = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salz + '|' + wer));
    const schluessel = [...new Uint8Array(roh)].slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join('');
    const neu = this.sql.exec('INSERT OR IGNORE INTO gesehen (tag, wer) VALUES (?, ?) RETURNING wer', tag, schluessel).toArray().length;
    if (neu) this.sql.exec('INSERT INTO tage (tag, anzahl) VALUES (?, 1) ON CONFLICT(tag) DO UPDATE SET anzahl = anzahl + 1', tag);
  }
  summen(z) {
    const seit = von => this.sql.exec('SELECT COALESCE(SUM(anzahl), 0) AS s FROM tage WHERE tag >= ? AND tag <= ?', von, z.heute).one().s;
    return { heute: seit(z.heute), woche: seit(z.woche), monat: seit(z.monat), jahr: seit(z.jahr) };
  }
}

// Beginn von heute, dieser Woche (ab Montag), diesem Monat und diesem Jahr, Kalender von Zürich.
function zeitraeume() {
  const heute = tagHeute();
  return { heute, woche: tagVor(heute, (new Date(heute + 'T00:00:00Z').getUTCDay() + 6) % 7), monat: heute.slice(0, 8) + '01', jahr: heute.slice(0, 5) + '01-01' };
}

// Nur die Anzahl Bestellungen, ohne stornierte. Liest nur, ändert nichts, gibt keine Kundendaten aus.
async function bestellungen(env, z) {
  try {
    const r = await env.DB.prepare(`SELECT COUNT(CASE WHEN datum = ?1 THEN 1 END) AS heute, COUNT(CASE WHEN datum >= ?2 THEN 1 END) AS woche,
      COUNT(CASE WHEN datum >= ?3 THEN 1 END) AS monat, COUNT(CASE WHEN datum >= ?4 THEN 1 END) AS jahr
      FROM bestellungen WHERE status != 'storniert' AND datum <= ?1 AND datum >= MIN(?2, ?4)`).bind(z.heute, z.woche, z.monat, z.jahr).first();
    return { heute: r.heute, woche: r.woche, monat: r.monat, jahr: r.jahr };
  } catch { return null; }
}

export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname !== '/api/besucher') return env.ASSETS.fetch(request);
    const kopf = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
    try {
      const zaehler = env.BESUCHER.get(env.BESUCHER.idFromName('shirtbox'));
      if (request.method === 'GET') {
        const z = zeitraeume();
        const [besucher, bestellt] = await Promise.all([zaehler.summen(z), bestellungen(env, z)]);
        return Response.json({ besucher, bestellungen: bestellt }, { headers: kopf });
      }
      if (request.method !== 'POST') return new Response(null, { status: 405, headers: kopf });
      const browser = request.headers.get('User-Agent') || '';
      if (HERKUNFT.has(request.headers.get('Origin') || '') && browser && !ROBOTER.test(browser)) {
        await zaehler.zaehle((request.headers.get('CF-Connecting-IP') || '') + '|' + browser);
      }
      return new Response(null, { status: 204, headers: kopf });
    } catch {
      return Response.json({ fehler: 'Zähler nicht erreichbar' }, { status: 503, headers: kopf });
    }
  },
};
