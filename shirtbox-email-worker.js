// ShirtBOX dedicated order-mail Worker. Deploy ONLY to shirtbox-email.
// Required secrets: RESEND_API_KEY, TURNSTILE_SECRET_KEY.
// Required KV binding: ORDER_KV (for duplicate protection).
// Required D1 binding: DB -> shirtbox-kunden.
// Public site must configure Turnstile site key in bestellen.html.
const ALLOWED_SITES = new Set(['https://shirtbox.ch','https://www.shirtbox.ch']);
function headers(origin) {
  const h={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Vary':'Origin','X-Content-Type-Options':'nosniff'};
  if(ALLOWED_SITES.has(origin)) h['Access-Control-Allow-Origin']=origin;
  return h;
}
function reply(origin,status,error){return new Response(JSON.stringify({error}),{status,headers:headers(origin)});}
async function readBody(request,limit){
  const reader=request.body?.getReader(); if(!reader)throw Error('BODY');
  const chunks=[];let total=0;while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>limit){await reader.cancel();throw Error('SIZE');}chunks.push(value);}
  const body=new Uint8Array(total);let pos=0;for(const chunk of chunks){body.set(chunk,pos);pos+=chunk.byteLength;}return body;
}
async function verifyTurnstile(token,request,env){
  // Leerzeichen und Anführungszeichen aus dem Dashboard-Eintrag entfernen.
  const secret = String(env.TURNSTILE_SECRET_KEY || '').trim().replace(/^["']|["']$/g, '');
  if (!secret) {
    console.error('Turnstile Diagnose: Secret fehlt');
    return {ok:false, reason:'secret-fehlt'};
  }
  if (typeof token !== 'string' || !token.trim()) {
    console.warn('Turnstile Diagnose: Token fehlt im Formular (cf-turnstile-response)');
    return {ok:false, reason:'token-fehlt'};
  }
  try {
    const form = new FormData();
    form.set('secret', secret);
    form.set('response', token);
    const ip = request.headers.get('CF-Connecting-IP');
    if (ip) form.set('remoteip', ip);
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {method:'POST',body:form});
    if (!res.ok) {
      const errorText = await res.text();
      console.error('Turnstile Diagnose: HTTP', res.status, errorText);
      let codes = '';
      try { codes = (JSON.parse(errorText)['error-codes'] || []).join(','); } catch {}
      return {ok:false, reason:`siteverify-http ${res.status} ${codes}`.trim()};
    }
    const data = await res.json();
    // Keine Tokens, IP-Adressen oder Secrets protokollieren.
    console.log('Turnstile Diagnose:', JSON.stringify({success:data.success,hostname:data.hostname,errors:data['error-codes']}));
    if (data.success !== true) return {ok:false, reason:(data['error-codes'] || []).join(',') || 'siteverify-abgelehnt'};
    if (data.hostname && !['shirtbox.ch','www.shirtbox.ch'].includes(data.hostname)) {
      console.warn('Turnstile Diagnose: unerwarteter Hostname',data.hostname);
      return {ok:false, reason:'hostname'};
    }
    return {ok:true};
  } catch (error) {
    console.error('Turnstile Diagnose: Anfrage fehlgeschlagen', String(error?.message || error));
    return {ok:false, reason:'netzwerkfehler'};
  }
}
export default {async fetch(request,env,ctx){
  const origin=request.headers.get('Origin')||'';const path=new URL(request.url).pathname;
  if(request.method==='OPTIONS' && ALLOWED_SITES.has(origin))return new Response(null,{status:204,headers:{...headers(origin),'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type','Access-Control-Max-Age':'600'}});
  if(!ALLOWED_SITES.has(origin))return reply(origin,403,'Nicht freigegeben.');
  if(path!=='/bestaetigung')return reply(origin,404,'Nicht gefunden.');
  if(request.method!=='POST')return reply(origin,405,'Nur POST erlaubt.');
  if(!env.RESEND_API_KEY||!env.TURNSTILE_SECRET_KEY||!env.ORDER_KV||!env.DB)return reply(origin,503,'Mail-Dienst noch nicht vollständig eingerichtet.');
  return orderConfirmation(request,env,origin,ctx);
}};

// ---------------------------------------------------------------------------
// Bestellbestätigung für Kundinnen und Kunden: gestaltete HTML-Mail mit Shirt-Bildern über Resend.
// Preise werden hier neu berechnet; der Browser liefert nur Grössen, Stückzahlen und Adressdaten.
const MAX_ORDER_BODY = 40 * 1024 * 1024;
const MAX_MAIL_IMAGE = 1.5 * 1024 * 1024, MAX_PRINT_FILE = 12 * 1024 * 1024;
const PRICE_FIRST = 8900, PRICE_MORE = 8010;
// R10: Druckvorlage immer zwei Grössen grösser als die Bestellgrösse (alle Modelle, nur Erwachsene, 2XS bis 8XL).
const SIZE_LADDER = ['2XS','XS','S','M','L','XL','XXL','3XL','4XL','5XL','6XL','7XL','8XL','9XL','10XL'];
const ORDER_SIZE = Object.fromEntries(SIZE_LADDER.slice(0, 13).map((s, i) => [s, SIZE_LADDER[i + 2]]));
const MODEL_LABELS = {oversize: 'Oversize T-Shirt',tshirt: 'T-Shirt', polo: 'Polo-Shirt', zip: 'Zip-Shirt', hoodie: 'Hoodie'};
const TWINT = '079 915 48 24', WHATSAPP = '076 469 01 00', WHATSAPP_LINK = 'https://wa.me/41764690100';
const chf = cents => `CHF ${(cents / 100).toFixed(2)}`;
const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clean = (value, max) => typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max) : '';

function orderNumber() {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('de-CH', {timeZone: 'Europe/Zurich', year: '2-digit', month: '2-digit', day: '2-digit'}).formatToParts(new Date()).map(p => [p.type, p.value]));
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const code = [...crypto.getRandomValues(new Uint8Array(4))].map(n => alphabet[n % alphabet.length]).join('');
  return `SB-${parts.year}${parts.month}${parts.day}-${code}`;
}

function base64(buffer) {
  const bytes = new Uint8Array(buffer); let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

// Prüft die Angaben aus dem Browser und berechnet Stückzahlen und Beträge.
function readOrder(raw) {
  const data = JSON.parse(raw);
  const k = data?.kunde || {};
  const customer = {vorname: clean(k.vorname, 80), nachname: clean(k.nachname, 80), email: clean(k.email, 254), telefon: clean(k.telefon, 40), strasse: clean(k.strasse, 120), plz: clean(k.plz, 20), ort: clean(k.ort, 100), land: clean(k.land, 80)};
  if (!/^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]{2,}$/.test(customer.email)) throw Error('E-Mail-Adresse ungültig.');
  if (['vorname', 'nachname', 'strasse', 'plz', 'ort', 'land'].some(key => !customer[key])) throw Error('Adresse unvollständig.');
  if (!Array.isArray(data.designs) || data.designs.length < 1 || data.designs.length > 20) throw Error('Keine Designs.');
  let firstUsed = false, quantity = 0;
  const designs = data.designs.map((design, index) => {
    const seen = new Set();

    const hoodie = design.modell === 'hoodie';
    const sizeMap = ORDER_SIZE;
    const rows = (Array.isArray(design.groessen) ? design.groessen : []).slice(0, 13).map(row => {
      const size = String(row.groesse), count = Number(row.anzahl);
      if (!sizeMap[size] || seen.has(size) || !Number.isInteger(count) || count < 1 || count > 100) throw Error('Grössen ungültig.');
      seen.add(size); return {size, ordered: design.modell === "oversize" ? size : sizeMap[size], count};
    });
    if (!rows.length) throw Error('Grösse fehlt.');
    const count = rows.reduce((sum, row) => sum + row.count, 0);
    const first = firstUsed ? 0 : 1; firstUsed = true; quantity += count;
    return {model: hoodie ? 'Hoodie' : 'Shirt', modell: MODEL_LABELS[design.modell] || 'unbekannt', number: Number.isInteger(design.nummer) && design.nummer > 0 && design.nummer < 1000 ? design.nummer : index + 1, rows, count, subtotal: first * PRICE_FIRST + (count - first) * PRICE_MORE,
      rights: design.rechte === true, placement: typeof design.platzierung === 'string' ? design.platzierung.replace(/\r/g, '').slice(0, 4000).trim() : ''};
  });
  if (quantity > 200) throw Error('Zu viele Shirts.');
  return {customer, designs, quantity, total: PRICE_FIRST + (quantity - 1) * PRICE_MORE, agb: clean(data.agb, 80)};
}

// E-Mail-taugliches HTML: Tabellen-Layout, Inline-Styles, Bilder als cid-Anhänge.
function buildOrderMail(order, number, imageIds) {
  const {customer: c, designs, quantity, total} = order;
  const font = "font-family:Arial,Helvetica,sans-serif;";
  const designBlocks = designs.map((d, i) => `
<tr><td style="padding:0 0 22px">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #e6e1d6;border-radius:16px;background:#fbfaf7">
    ${imageIds[i] ? `<tr><td style="padding:12px 12px 0"><img src="cid:${imageIds[i]}" width="512" alt="Design ${d.number} (${d.model}): Vorder- und Rückseite" style="display:block;width:100%;max-width:512px;height:auto;border:0;border-radius:12px;background:#747474"></td></tr>` : ''}
    <tr><td style="padding:14px 18px 16px">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr>
        <td style="${font}font-size:17px;font-weight:bold;color:#090c13">Design ${d.number} – ${d.model}</td>
        <td align="right" style="${font}font-size:16px;font-weight:bold;color:#090c13">${chf(d.subtotal)}</td>
      </tr>
      ${d.rows.map(r => `<tr><td colspan="2" style="${font}font-size:14px;color:#3d4554;padding-top:6px">Grösse <b>${r.size}</b> · ${r.count} Stück <span style="color:#8a909c;font-size:12.5px">(${d.model === 'Hoodie' ? 'Bestellgrösse' : 'asiatische Grösse'} ${r.ordered})</span></td></tr>`).join('')}
      </table>
    </td></tr>
  </table>
</td></tr>`).join('');
  const more = quantity - 1;
  const html = `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><title>Ihre ShirtBOX-Bestellung ${number}</title></head>
<body style="margin:0;padding:0;background:#ece8e0">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">Danke für Ihre Bestellung ${number} – jetzt ${chf(total)} per TWINT an ${TWINT} bezahlen.</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#ece8e0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="600" cellspacing="0" cellpadding="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:22px;overflow:hidden">
  <tr><td style="background:#090c13;padding:26px 32px 22px">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr>
      <td style="${font}font-size:26px;font-weight:900;letter-spacing:-1px;color:#f4f1ea">shirt<span style="color:#ff6a2b">box</span><span style="font-size:15px;font-weight:bold;color:#7d8796">.ch</span></td>
      <td align="right" style="${font}font-size:11px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;color:#ffb48f">Bestellbestätigung</td>
    </tr></table>
  </td></tr>
  <tr><td style="height:5px;line-height:5px;font-size:0;background:#ff5b2e;background-image:linear-gradient(90deg,#ff3d2e,#ff7a2b,#ffb43a)">&nbsp;</td></tr>
  <tr><td style="padding:34px 32px 8px">
    <h1 style="${font}margin:0 0 10px;font-size:28px;line-height:1.15;color:#090c13">Vielen Dank, ${esc(c.vorname)}! 🎉</h1>
    <p style="${font}margin:0;font-size:16px;line-height:1.55;color:#3d4554">Ihre Bestellung ist bei uns eingegangen. Wir freuen uns darauf, Ihre Shirts für Sie anzufertigen.</p>
    <p style="${font}margin:14px 0 0;font-size:14px;color:#3d4554">Bestellnummer: <b style="color:#090c13">${number}</b></p>
  </td></tr>
  <tr><td style="padding:24px 32px 8px">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#090c13;border-radius:18px">
      <tr><td style="padding:22px 24px">
        <p style="${font}margin:0 0 4px;font-size:12px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;color:#ffb48f">Jetzt bezahlen</p>
        <p style="${font}margin:0 0 10px;font-size:34px;font-weight:900;letter-spacing:-1px;color:#ffffff">${chf(total)}</p>
        <p style="${font}margin:0;font-size:15px;line-height:1.55;color:#d9dde4">per <b style="color:#ffffff">TWINT</b> an <b style="color:#ffffff">${TWINT}</b> (ShirtBOX)<br>Bitte als Mitteilung angeben: <b style="color:#ff9a6e">${number}</b></p>
      </td></tr>
    </table>
    <p style="${font}margin:10px 4px 0;font-size:12.5px;color:#8a909c">Die Anfertigung startet nach Zahlungseingang.</p>
  </td></tr>
  <tr><td style="padding:26px 32px 4px"><h2 style="${font}margin:0 0 14px;font-size:19px;color:#090c13">Ihre Shirts</h2></td></tr>
  <tr><td style="padding:0 32px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0">${designBlocks}</table></td></tr>
  <tr><td style="padding:0 32px 8px">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="${font}font-size:14.5px;color:#3d4554">
      <tr><td style="padding:6px 0">1 Shirt à CHF 89.00</td><td align="right" style="padding:6px 0">CHF 89.00</td></tr>
      ${more ? `<tr><td style="padding:6px 0">${more} weitere${more === 1 ? 's' : ''} Shirt${more === 1 ? '' : 's'} à CHF 80.10 <span style="color:#1f9d61">(−10 %)</span></td><td align="right" style="padding:6px 0">${chf(more * PRICE_MORE)}</td></tr>` : ''}
      <tr><td style="padding:6px 0">Versand</td><td align="right" style="padding:6px 0;color:#1f9d61">inklusive</td></tr>
      <tr><td style="padding:12px 0 0;border-top:2px solid #090c13;font-size:17px;font-weight:bold;color:#090c13">Total (${quantity} Shirt${quantity === 1 ? '' : 's'})</td><td align="right" style="padding:12px 0 0;border-top:2px solid #090c13;font-size:17px;font-weight:bold;color:#090c13">${chf(total)}</td></tr>
      <tr><td colspan="2" style="padding:4px 0 0;font-size:12px;color:#8a909c">inkl. Mehrwertsteuer und Versand</td></tr>
    </table>
  </td></tr>
  <tr><td style="padding:26px 32px 4px">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr>
      <td valign="top" width="50%" style="${font}font-size:14px;line-height:1.55;color:#3d4554;padding-right:12px">
        <p style="margin:0 0 6px;font-size:12px;font-weight:bold;letter-spacing:1.5px;text-transform:uppercase;color:#8a909c">Lieferadresse</p>
        ${esc(c.vorname)} ${esc(c.nachname)}<br>${esc(c.strasse)}<br>${esc(c.plz)} ${esc(c.ort)}<br>${esc(c.land)}
      </td>
      <td valign="top" width="50%" style="${font}font-size:14px;line-height:1.55;color:#3d4554">
        <p style="margin:0 0 6px;font-size:12px;font-weight:bold;letter-spacing:1.5px;text-transform:uppercase;color:#8a909c">Kontakt</p>
        ${esc(c.email)}${c.telefon ? `<br>${esc(c.telefon)}` : ''}
      </td>
    </tr></table>
  </td></tr>
  <tr><td style="padding:26px 32px 6px">
    <h2 style="${font}margin:0 0 12px;font-size:19px;color:#090c13">So geht es weiter</h2>
    ${[['1', 'Mit TWINT bezahlen', `${chf(total)} an ${TWINT}, Mitteilung ${number}`], ['2', 'Wir fertigen Ihre Shirts', 'Jedes Shirt wird einzeln für Sie bedruckt.'], ['3', 'Lieferung zu Ihnen', 'In ca. 14 Tagen (± einige Tage) nach Zahlungseingang.']].map(([n, t, s]) => `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 10px"><tr>
      <td width="40" valign="top"><div style="${font}width:30px;height:30px;line-height:30px;border-radius:15px;background:#ff5b2e;color:#090c13;font-size:14px;font-weight:bold;text-align:center">${n}</div></td>
      <td style="${font}font-size:14.5px;line-height:1.45;color:#3d4554"><b style="color:#090c13">${t}</b><br>${s}</td>
    </tr></table>`).join('')}
  </td></tr>
  <tr><td style="padding:18px 32px 30px">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f4f1ea;border-radius:16px"><tr><td style="${font}padding:18px 20px;font-size:14px;line-height:1.55;color:#3d4554">
      <b style="color:#090c13">Fragen zu Ihrer Bestellung?</b><br>
      Schreiben Sie uns per <a href="${WHATSAPP_LINK}" style="color:#e2481f;font-weight:bold;text-decoration:none">WhatsApp ${WHATSAPP}</a> oder antworten Sie einfach auf diese E-Mail.
    </td></tr></table>
  </td></tr>
  <tr><td style="background:#090c13;padding:20px 32px;${font}font-size:12px;line-height:1.6;color:#7d8796">
    Diese E-Mail bestätigt den Eingang Ihrer Bestellung, nicht den Zahlungseingang.<br>© ${new Date().getFullYear()} ShirtBOX.ch · <a href="https://shirtbox.ch" style="color:#ff9a6e;text-decoration:none">shirtbox.ch</a>
  </td></tr>
</table>
</td></tr></table>
</body></html>`;
  const text = [`Vielen Dank, ${c.vorname}!`, '', `Ihre Bestellung ${number} ist bei uns eingegangen.`, '',
    `JETZT BEZAHLEN: ${chf(total)} per TWINT an ${TWINT} (ShirtBOX), Mitteilung: ${number}`, 'Die Anfertigung startet nach Zahlungseingang.', '',
    'IHRE SHIRTS', ...designs.map(d => `Design ${d.number} (${d.model}): ${d.rows.map(r => `Grösse ${r.size} × ${r.count} (${d.model === 'Hoodie' ? 'Bestellgrösse' : 'asiatische Grösse'} ${r.ordered})`).join(', ')} – ${chf(d.subtotal)}`), '',
    `Total (${quantity} Shirt${quantity === 1 ? '' : 's'}): ${chf(total)} inkl. MwSt. und Versand`, '',
    'LIEFERADRESSE', `${c.vorname} ${c.nachname}`, c.strasse, `${c.plz} ${c.ort}`, c.land, '',
    'Lieferung in ca. 14 Tagen (± einige Tage) nach Zahlungseingang.', `Fragen? WhatsApp ${WHATSAPP} oder Antwort auf diese E-Mail.`, '',
    'Diese E-Mail bestätigt den Eingang Ihrer Bestellung, nicht den Zahlungseingang.', 'ShirtBOX.ch'].join('\n');
  return {html, text};
}

// Interne Arbeitsmail für ShirtBOX: offene Zahlung, Kunde, Lieferanten-Bestellliste, Bilder, Druckhinweise.
function buildShopMail(order, number, imageIds, printNames, originalNames) {
  const {customer: c, designs, quantity, total} = order;
  const font = "font-family:Arial,Helvetica,sans-serif;";
  const digits = c.telefon.replace(/\D/g, '');
  const label = t => `<p style="${font}margin:0 0 6px;font-size:11px;font-weight:bold;letter-spacing:1.5px;text-transform:uppercase;color:#8a909c">${t}</p>`;
  const link = (href, t) => `<a href="${href}" style="color:#e2481f;font-weight:bold;text-decoration:none">${t}</a>`;
  const supplierRows = designs.flatMap(d => d.rows.map(r => `<tr>
      <td style="${font}padding:9px 10px;border-bottom:1px solid #e6e1d6;font-size:14px">Design ${d.number} – ${d.model}</td>
      <td style="${font}padding:9px 10px;border-bottom:1px solid #e6e1d6;font-size:14px;color:#6b7280">${r.size}</td>
      <td style="${font}padding:9px 10px;border-bottom:1px solid #e6e1d6;font-size:16px;font-weight:bold;color:#090c13">${r.ordered}</td>
      <td align="right" style="${font}padding:9px 10px;border-bottom:1px solid #e6e1d6;font-size:16px;font-weight:bold;color:#090c13">${r.count}×</td></tr>`)).join('');
  const designBlocks = designs.map((d, i) => `
  <tr><td style="padding:0 0 18px">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #e6e1d6;border-radius:14px;background:#fbfaf7">
      ${imageIds[i] ? `<tr><td style="padding:10px 10px 0"><img src="cid:${imageIds[i]}" width="516" alt="Design ${d.number}" style="display:block;width:100%;max-width:516px;height:auto;border:0;border-radius:10px;background:#747474"></td></tr>` : ''}
      <tr><td style="${font}padding:12px 16px 14px;font-size:14px;line-height:1.55;color:#3d4554">
        <b style="font-size:16px;color:#090c13">Design ${d.number}</b> · ${d.count} Shirt${d.count === 1 ? '' : 's'} · ${chf(d.subtotal)}<br>
        ${d.rows.map(r => `Kunde ${r.size} → <b style="color:#090c13">bestellen ${r.ordered}</b> × ${r.count}`).join('<br>')}<br>
        <span style="color:${printNames[i] ? '#1f9d61' : '#c42b1c'}">${printNames[i] ? `📎 Druckdatei: ${esc(printNames[i])}` : '⚠ Druckdatei fehlt'}</span>
        ${originalNames[i]?.length ? `<br><span style="color:#1f9d61">📎 Originalbilder: ${originalNames[i].map(esc).join(', ')}</span>` : ''}
        <br><span style="color:${d.rights ? '#1f9d61' : '#c42b1c'}">${d.rights ? '✓ Bildrechte bestätigt' : '⚠ Bildrechte nicht bestätigt'}</span>
        ${d.placement ? `<div style="margin-top:10px;padding:10px 12px;border-radius:10px;background:#f1eee7;font-size:12.5px;white-space:pre-wrap;color:#3d4554"><b>Platzierung / Einstellungen</b><br>${esc(d.placement)}</div>` : ''}
      </td></tr>
    </table>
  </td></tr>`).join('');
  const html = `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><title>Neue Bestellung ${number}</title></head>
<body style="margin:0;padding:0;background:#ece8e0">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${quantity} Shirt${quantity === 1 ? '' : 's'} · ${chf(total)} · ${esc(c.vorname)} ${esc(c.nachname)}, ${esc(c.ort)}</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#ece8e0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="600" cellspacing="0" cellpadding="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:22px;overflow:hidden">
  <tr><td style="background:#090c13;padding:24px 28px 20px">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr>
      <td style="${font}font-size:24px;font-weight:900;letter-spacing:-1px;color:#f4f1ea">shirt<span style="color:#ff6a2b">box</span><span style="font-size:14px;font-weight:bold;color:#7d8796">.ch</span></td>
      <td align="right" style="${font}font-size:11px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;color:#ffb48f">Neue Bestellung</td>
    </tr></table>
    <p style="${font}margin:16px 0 0;font-size:30px;font-weight:900;letter-spacing:-1px;color:#ffffff">${chf(total)} <span style="font-size:15px;font-weight:bold;color:#aab2c0">· ${quantity} Shirt${quantity === 1 ? '' : 's'} · ${designs.length} Design${designs.length === 1 ? '' : 's'}</span></p>
    <p style="${font}margin:4px 0 0;font-size:14px;color:#ff9a6e;font-weight:bold">${number}</p>
  </td></tr>
  <tr><td style="height:5px;line-height:5px;font-size:0;background:#ff5b2e;background-image:linear-gradient(90deg,#ff3d2e,#ff7a2b,#ffb43a)">&nbsp;</td></tr>
  <tr><td style="padding:22px 28px 6px">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#fff4d6;border:1px solid #f1d58a;border-radius:14px"><tr><td style="${font}padding:14px 18px;font-size:14.5px;line-height:1.5;color:#5c4605">
      <b>⏳ Zahlung offen:</b> ${chf(total)} per TWINT an ${TWINT}<br>Mitteilung des Kunden sollte <b>${number}</b> lauten. Erst nach Zahlungseingang produzieren.
    </td></tr></table>
  </td></tr>
  <tr><td style="padding:18px 28px 4px">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr>
      <td valign="top" width="50%" style="${font}font-size:14.5px;line-height:1.6;color:#3d4554;padding-right:12px">
        ${label('Kunde')}<b style="color:#090c13">${esc(c.vorname)} ${esc(c.nachname)}</b><br>
        ${link(`mailto:${esc(c.email)}?subject=${encodeURIComponent('Ihre ShirtBOX-Bestellung ' + number)}`, esc(c.email))}<br>
        ${digits ? `${link(`tel:+${digits}`, esc(c.telefon))}<br>${link(`https://wa.me/${digits}`, 'WhatsApp schreiben')}` : ''}
      </td>
      <td valign="top" width="50%" style="${font}font-size:14.5px;line-height:1.6;color:#3d4554">
        ${label('Lieferadresse')}${esc(c.vorname)} ${esc(c.nachname)}<br>${esc(c.strasse)}<br>${esc(c.plz)} ${esc(c.ort)}<br>${esc(c.land)}
      </td>
    </tr></table>
  </td></tr>
  <tr><td style="padding:22px 28px 6px">
    <h2 style="${font}margin:0 0 4px;font-size:18px;color:#090c13">Beim Lieferanten bestellen</h2>
    <p style="${font}margin:0 0 10px;font-size:12.5px;color:#8a909c">Asiatische Grössen: automatisch zwei Grössen grösser als vom Kunden gewählt.</p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #e6e1d6;border-radius:12px;border-collapse:separate;overflow:hidden">
      <tr style="background:#090c13">
        <td style="${font}padding:8px 10px;font-size:11px;font-weight:bold;letter-spacing:1px;text-transform:uppercase;color:#aab2c0">Design</td>
        <td style="${font}padding:8px 10px;font-size:11px;font-weight:bold;letter-spacing:1px;text-transform:uppercase;color:#aab2c0">Kunde</td>
        <td style="${font}padding:8px 10px;font-size:11px;font-weight:bold;letter-spacing:1px;text-transform:uppercase;color:#ffb48f">Bestellen</td>
        <td align="right" style="${font}padding:8px 10px;font-size:11px;font-weight:bold;letter-spacing:1px;text-transform:uppercase;color:#aab2c0">Stück</td>
      </tr>${supplierRows}
      <tr><td colspan="3" style="${font}padding:10px;font-size:14px;font-weight:bold;color:#090c13">Total</td><td align="right" style="${font}padding:10px;font-size:16px;font-weight:bold;color:#090c13">${quantity}×</td></tr>
    </table>
  </td></tr>
  <tr><td style="padding:22px 28px 4px"><h2 style="${font}margin:0 0 12px;font-size:18px;color:#090c13">Designs &amp; Druckdateien</h2></td></tr>
  <tr><td style="padding:0 28px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0">${designBlocks}</table></td></tr>
  <tr><td style="${font}padding:4px 28px 24px;font-size:13px;line-height:1.6;color:#3d4554">
    ${order.agb ? `✓ AGB akzeptiert (${esc(order.agb)})<br>` : '⚠ AGB-Zustimmung fehlt<br>'}
    <span style="color:#8a909c">Tipp: „Antworten“ schreibt direkt an ${esc(c.email)}.</span>
  </td></tr>
  <tr><td style="background:#090c13;padding:16px 28px;${font}font-size:12px;color:#7d8796">ShirtBOX.ch · interne Bestellmeldung</td></tr>
</table>
</td></tr></table>
</body></html>`;
  const text = [`NEUE BESTELLUNG ${number}`, `${chf(total)} · ${quantity} Shirts · Zahlung offen (TWINT ${TWINT})`, '',
    `Kunde: ${c.vorname} ${c.nachname}, ${c.email}, ${c.telefon}`, `Lieferadresse: ${c.strasse}, ${c.plz} ${c.ort}, ${c.land}`, '',
    'BEIM LIEFERANTEN BESTELLEN', ...designs.flatMap(d => d.rows.map(r => `Design ${d.number} (${d.model}): Kunde ${r.size} -> bestellen ${r.ordered} × ${r.count}`)), `Total: ${quantity}`, '',
    ...designs.map((d, i) => `Design ${d.number} (${d.model}): Druckdatei ${printNames[i] || 'FEHLT'}${originalNames[i]?.length ? `; Originale: ${originalNames[i].join(', ')}` : ''}${d.placement ? `\n${d.placement}` : ''}`), '',
    `AGB: ${order.agb || 'FEHLT'}`].join('\n');
  return {html, text};
}

async function sendMail(env, mail, idempotencyKey) {
  const response = await fetch('https://api.resend.com/emails', {method: 'POST', headers: {Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json', ...(idempotencyKey ? {'Idempotency-Key': idempotencyKey} : {})}, signal: AbortSignal.timeout(25000),
    body: JSON.stringify({from: env.MAIL_FROM || 'ShirtBOX <bestellung@shirtbox.ch>', ...mail})});
  return response.ok;
}

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const extension = type => type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : 'jpg';

// Speichert Kundendaten, Bestellung, Designs und Groessen in D1.
// D1 batch fuehrt die SQL-Anweisungen gemeinsam in einer Transaktion aus.
async function saveOrderToD1(env, order, number, clientId) {
  const c = order.customer;
  const now = new Date().toISOString();
  const address = [c.vorname + ' ' + c.nachname, c.strasse, c.plz + ' ' + c.ort, c.land].join('\n');
  const db = env.DB;
  const statements = [
    db.prepare(`INSERT INTO kunden (email, vorname, nachname, telefon, strasse, plz, ort, land, erste_bestellung, aktualisiert)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(email) DO UPDATE SET vorname=excluded.vorname, nachname=excluded.nachname,
      telefon=excluded.telefon, strasse=excluded.strasse, plz=excluded.plz, ort=excluded.ort,
      land=excluded.land, aktualisiert=excluded.aktualisiert`)
      .bind(c.email, c.vorname, c.nachname, c.telefon, c.strasse, c.plz, c.ort, c.land, now, now),
    db.prepare(`INSERT INTO bestellungen (bestellnummer, client_id, kunde_id, erstellt, datum, anzahl,
      total_rappen, versand_rappen, status, zahlung, lieferadresse, notiz, agb)
      SELECT ?, ?, id, ?, ?, ?, ?, 0, 'neu', 'offen', ?, NULL, ? FROM kunden WHERE email = ?`)
      .bind(number, clientId, now, now.slice(0,10), order.quantity, order.total, address, order.agb, c.email)
  ];
  for (const d of order.designs) {
    statements.push(db.prepare(`INSERT INTO bestell_designs (bestellung_id, design_nr, anzahl, einzelpreis_rappen,
      summe_rappen, farbe, details, rechte)
      SELECT id, ?, ?, ?, ?, ?, ?, ? FROM bestellungen WHERE bestellnummer = ?`)
      .bind(d.number, d.count, d.count === 1 ? d.subtotal : 0, d.subtotal, null, `Modell: ${d.modell}\n` + d.placement, d.rights ? 1 : 0, number));
    for (const r of d.rows) {
      statements.push(db.prepare(`INSERT INTO bestell_groessen (design_id, groesse, bestellgroesse, anzahl)
        SELECT id, ?, ?, ? FROM bestell_designs
        WHERE bestellung_id = (SELECT id FROM bestellungen WHERE bestellnummer = ?)
        ORDER BY id DESC LIMIT 1`).bind(r.size, r.ordered, r.count, number));
    }
  }
  await db.batch(statements);
}

// Ablauf: zuerst die interne Mail (mit Druckdateien), dann die Kundenmail.
// Antwort {bestellnummer, kunde}: Ohne interne Mail -> Fehler, die Website nimmt dann FormSubmit.
async function orderConfirmation(request, env, origin, ctx) {
  if (request.method !== 'POST') return reply(origin, 405, 'Bitte eine Bestellung senden.');
  if (!env.RESEND_API_KEY) return reply(origin, 503, 'Der Mailversand ist noch nicht eingerichtet.');
  if (!request.headers.get('Content-Type')?.startsWith('multipart/form-data')) return reply(origin, 415, 'Ungültige Anfrage.');
  let form, order;
  try {
    const body = await readBody(request, MAX_ORDER_BODY);
    form = await new Request(request.url, {method: 'POST', headers: {'Content-Type': request.headers.get('Content-Type')}, body}).formData();
    const raw = form.get('bestellung');
    if (typeof raw !== 'string' || raw.length > 60000) throw Error('Bestellung fehlt.');
    order = readOrder(raw);
  } catch (e) { return reply(origin, e.message === 'SIZE' ? 413 : 400, 'Die Bestellangaben sind unvollständig oder ungültig.'); }
  const token = form.get('cf-turnstile-response');
  const turnstile = await verifyTurnstile(token,request,env);
  if (!turnstile.ok) return reply(origin,403,`Sicherheitsprüfung fehlgeschlagen (${turnstile.reason}). Bitte Sicherheitsprüfung erneuern.`);
  const clientId=form.get('bestell-id');
  if(typeof clientId!=='string'||!/^[a-f0-9-]{36}$/.test(clientId))return reply(origin,400,'Bestellkennung fehlt.');
  const key='order:'+clientId;
  const existing=await env.ORDER_KV.get(key,'json');
  if(existing?.status==='sent')return new Response(JSON.stringify(existing.result),{headers:headers(origin)});
  if(existing?.status==='pending')return reply(origin,409,'Diese Bestellung wird bereits verarbeitet. Bitte warten.');
  await env.ORDER_KV.put(key,JSON.stringify({status:'pending'}),{expirationTtl:600});
  let number = orderNumber();
  const shop = env.SHOP_EMAIL || 'r-n@gmx.ch';
  try {
    const previous = await env.DB.prepare('SELECT bestellnummer FROM bestellungen WHERE client_id = ?').bind(clientId).first();
    if (previous?.bestellnummer) number = previous.bestellnummer;
    else await saveOrderToD1(env, order, number, clientId);
  } catch (error) {
    console.error('D1 Bestellung speichern fehlgeschlagen:', String(error?.message || error));
    await env.ORDER_KV.delete(key);
    return reply(origin, 503, 'Bestellung konnte nicht gespeichert werden. Bitte erneut versuchen.');
  }
  const inline = [], imageIds = [], prints = [], printNames = [], originals = [], originalNames = [], vectors = [], production = [];
  for (let i = 0; i < order.designs.length; i++) {
    const d = order.designs[i], image = form.get(`bild_${i}`), print = form.get(`druck_${i}`);
    if (image && typeof image !== 'string' && image.size && image.size <= MAX_MAIL_IMAGE && IMAGE_TYPES.includes(image.type)) {
      inline.push({filename: `vorschau-design-${d.number}.${extension(image.type)}`, content: base64(await image.arrayBuffer()), content_id: `design-${i + 1}`});
      imageIds.push(`design-${i + 1}`);
    } else imageIds.push('');
    if (print && typeof print !== 'string' && print.size && print.size <= MAX_PRINT_FILE && IMAGE_TYPES.includes(print.type)) {
      const name = `${number}-design-${d.number}.${extension(print.type)}`;
      prints.push({filename: name, content: base64(await print.arrayBuffer())}); printNames.push(name);
    } else printNames.push('');
    // R10: Produktionsdateien (Designvorschau PNG, Schnittmuster PDF, Bogen-Vorschau PNG) nur fürs Hersteller-Mail.
    let info = {};
    try { const raw = form.get(`produktion_info_${i}`); if (typeof raw === 'string' && raw.length < 20000) info = JSON.parse(raw); } catch {}
    const files = [];
    for (const file of form.getAll(`produktion_${i}`)) {
      if (typeof file === 'string' || !file.size || file.size > MAX_PRINT_FILE) continue;
      const m = String(file.name || '').match(/^ShirtBOX_Design-\d+_(Vorschau\.png|Schnittmuster\.pdf|Schnittmuster-Vorschau\.(?:png|jpg)|Schnittmuster-(?:2XS|XS|S|M|L|XL|[2-9]XL|10XL)\.png)$/);
      if (m) files.push({name: m[1], file});
    }
    production.push({info, files});
    const names = [];
    for (const [j, file] of form.getAll(`original_${i}`).entries()) {
      if (typeof file === 'string' || !file.size || file.size > MAX_PRINT_FILE) continue;
      // Fertige Druckdateien aus dem Browser (Vorder-/Rueckseite als PNG, JPEG, PDF):
      // unveraendert weiterreichen, erst beim Versand umwandeln (spart Speicher und Rechenzeit).
      const print = String(file.name || '').match(/_Design-\d+_(Vorderseite|Rueckseite)\.(png|jpg|pdf)$/);
      if (print) {
        const okType = {png: 'image/png', jpg: 'image/jpeg', pdf: 'application/pdf'}[print[2]];
        if (file.type === okType || file.type === 'application/octet-stream') vectors.push({design: i, side: print[1], name: `${print[1]}.${print[2]}`, file});
        continue;
      }
      if (!IMAGE_TYPES.includes(file.type)) continue;
      const sideMatch = String(file.name||'').match(/_(Vorderseite|Rueckseite)(?:_Druckmotiv)?\.(png|jpg|jpeg)$/i);
      const name = sideMatch ? `${number}-design-${d.number}-${sideMatch[1]}-${j+1}.${extension(file.type)}` : `${number}-design-${d.number}-original-${j + 1}.${extension(file.type)}`;
      originals.push({filename: name, content: base64(await file.arrayBuffer())}); names.push(name);
    }
    originalNames.push(names);
  }
  const customerName = `${order.customer.vorname} ${order.customer.nachname}`;
  try {
    const internal = buildShopMail(order, number, imageIds, printNames, originalNames);
    const sent = await sendMail(env, {to: [shop], reply_to: order.customer.email, subject: `🛒 Neue Bestellung ${number} – ${chf(order.total)} – ${customerName}`, ...internal, attachments: [...inline, ...prints, ...originals]});
    if (!sent) { await env.ORDER_KV.delete(key); return reply(origin, 502, 'Die Bestellung konnte nicht versendet werden.'); }
  } catch { await env.ORDER_KV.delete(key); return reply(origin, 504, 'Die Bestellung konnte nicht versendet werden.'); }
  let kunde = false;
  try {
    const confirmation = buildOrderMail(order, number, imageIds);
    kunde = await sendMail(env, {to: [order.customer.email], reply_to: shop, subject: `Ihre ShirtBOX-Bestellung ${number} – ${chf(order.total)}`, ...confirmation, attachments: inline});
  } catch {}
  const result={bestellnummer:number,kunde,total:order.total/100};
  await env.ORDER_KV.put(key,JSON.stringify({status:'sent',result}),{expirationTtl:86400*14});
  // Erst nach erfolgreicher Originalbestellung zusätzlich senden. Kein erneuter Bestellversuch bei Mailfehlern.
  const forwarding = forwardOrder(env, clientId, order, number, shop, production, prints, printNames);
  if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(forwarding);
  else await forwarding;
  return new Response(JSON.stringify(result),{headers:headers(origin)});
}

// R10: Drittes Mail (Hersteller-Mail) an ShirtBOX zum Weiterleiten an die Druckerei.
// Inhalt: Kunden- und Bestelldaten, je Design PNG-Designvorschau + fertiges Schnittmuster (PDF, eine Seite pro
// Druckvorlagengrösse) + kleine Bogen-Vorschau. Die Dateien entstehen im Browser; hier wird nur verschickt.
// Empfänger: nur ShirtBOX selbst (SHOP_EMAIL). Weitere Empfänger hier eintragen, z. B. ['druckerei@…'].
const FORWARD_EXTRA = [];

function buildForwardMails(order, number, shop, production, prints, printNames) {
  const c = order.customer;
  const address = [`${c.vorname} ${c.nachname}`, c.strasse, `${c.plz} ${c.ort}`, c.land];
  const kunde = [`Name: ${c.vorname} ${c.nachname}`, `E-Mail: ${c.email}`, `Telefon: ${c.telefon || '–'}`];
  const sortKey = n => ['Vorschau.png', 'Schnittmuster.pdf', 'Schnittmuster-Vorschau.jpg', 'Schnittmuster-Vorschau.png'].indexOf(n);
  const parts = order.designs.map((d, i) => {
    const p = production[i] || {info: {}, files: []}, info = p.info || {}, nr = String(d.number).padStart(2, '0');
    // Designvorschau: die PNG-Druckdatei der Bestellung (wird nicht doppelt hochgeladen).
    const pv = !p.files.some(f => f.name === 'Vorschau.png') && prints.find(f => f.filename === printNames[i]);
    const files = [...(pv ? [{filename: `${number}_Design-${nr}_Vorschau.${pv.filename.split('.').pop()}`, content: pv.content, bytes: pv.content.length * 0.75}] : []), ...[...p.files].sort((a, b) => sortKey(a.name) - sortKey(b.name)).map(f => ({filename: `${number}_Design-${nr}_${f.name}`, file: f.file, bytes: f.file.size}))];
    const ex = new Map((info.groessen || []).map(g => [g.kunde, g.extrapoliert]));
    const rows = [
      `Modell: ${info.modell || d.modell}${info.test ? ' – TEST-SCHNITT (selbst gezeichnet, kein Herstellerschnitt)' : ''}`,
      ...d.rows.map(r => `Bestellgrösse ${r.size} → Druckvorlage ${r.ordered}: ${r.count} Stück${ex.get(r.size === 'XXL' ? '2XL' : r.size) ? ' (Masse EXTRAPOLIERT – bitte prüfen)' : ''}`),
      info.schnitt ? `Schnitt: ${info.schnitt}` : '',
      info.grafik ? `Grafik: ${info.grafik}` : '',
      info.parameter ? `Parameter: Grundschnitt ${info.parameter.grundgroesse} (Annahme), Nahtzugabe ${info.parameter.nahtzugabe} cm inkl., Beschnitt ${info.parameter.beschnitt * 10} mm, ${info.parameter.farbprofil}, Bild ca. ${Object.values(info.dpi || {}).join('/')} dpi, Schnittlinie = Sonderfarbe CutContour` : '',
      ...(info.boegen || []).map(b => `Bogen ${b.groesse}: ${b.breite} x ${b.hoehe} cm (A ${b.masse?.A} / B ${b.masse?.B} / C ${b.masse?.C}${b.masse?.D ? ` / D ${b.masse.D}` : ''} cm)`),
      ...(info.hinweise || []).length ? [`Hinweise: ${info.hinweise.join('; ')}`] : [],
      info.fehler ? `⚠ Druckvorbereitung fehlgeschlagen: ${info.fehler}` : '',
      !files.some(f => f.filename.endsWith('Schnittmuster.pdf')) ? '⚠ Schnittmuster fehlt – bitte manuell erstellen.' : '',
      d.placement ? `Platzierung/Einstellungen: ${d.placement}` : ''
    ].filter(Boolean);
    return {label: `Design ${nr}`, rows, files, bytes: files.reduce((n, f) => n + f.bytes, 0)};
  });
  // Mailanbieter-Grenze 40 MB (inkl. Kodierung): pro Mail höchstens ca. 20 MB Dateien.
  const LIMIT = 20 * 1024 * 1024, groups = [];
  for (const part of parts) {
    const last = groups[groups.length - 1];
    if (last && last.bytes + part.bytes <= LIMIT) { last.items.push(part); last.bytes += part.bytes; }
    else groups.push({items: [part], bytes: part.bytes});
  }
  return groups.map((group, g) => {
    const subject = `Zum Weiterleiten an die Druckerei – ${number}${groups.length > 1 ? ` (Teil ${g + 1} von ${groups.length})` : ''}`;
    const text = [subject, '', `Bestellnummer: ${number}`, `Total: ${chf(order.total)} · ${order.quantity} Stück`, '', 'Kunde', ...kunde, '', 'Lieferadresse', ...address, '',
      ...group.items.flatMap(b => [b.label, ...b.rows, '']), 'Anhänge je Design: Vorschau.png (Design), Schnittmuster.pdf (Prüfentwurf, berechnete Grösse, eine Seite pro Druckgrösse), Schnittmuster-PNG je Druckgrösse. Nur Prüfentwürfe, keine Produktionsfreigabe.'].join('\n');
    const html = `<!doctype html><html lang="de"><meta charset="utf-8"><body style="font-family:Arial,sans-serif;color:#090c13"><h1 style="font-size:20px">${esc(subject)}</h1>`
      + `<p><b>Bestellnummer:</b> ${esc(number)}<br><b>Total:</b> ${esc(chf(order.total))} · ${order.quantity} Stück</p>`
      + `<h2 style="font-size:16px">Kunde</h2><p>${kunde.map(esc).join('<br>')}</p><h2 style="font-size:16px">Lieferadresse</h2><p>${address.map(esc).join('<br>')}</p>`
      + group.items.map(b => `<h2 style="font-size:16px">${esc(b.label)}</h2><p>${b.rows.map(r => /⚠|EXTRAPOLIERT|TEST|ERSATZ/.test(r) ? `<b style="color:#c42b1c">${esc(r)}</b>` : esc(r)).join('<br>')}</p>`).join('')
      + `<p style="color:#6b7280;font-size:12px">Anhänge je Design: Vorschau.png (Design), Schnittmuster.pdf (Prüfentwurf in berechneter Grösse, eine Seite pro Druckgrösse, Schnittlinie als Sonderfarbe CutContour), Schnittmuster-PNG je Druckgrösse. Nur Prüfentwürfe, keine Produktionsfreigabe.</p></body></html>`;
    return {to: [shop, ...FORWARD_EXTRA], reply_to: order.customer.email, subject, text, html, files: group.items.flatMap(b => b.files)};
  });
}

async function encodeAttachments(mail) {
  const {files, ...rest} = mail, attachments = [];
  for (const f of files) attachments.push({filename: f.filename, content: f.content || base64(await f.file.arrayBuffer())});
  return {...rest, attachments};
}

async function forwardOrder(env, clientId, order, number, shop, production, prints, printNames) {
  const statusKey = `forward:${clientId}`;
  try {
    const mails = buildForwardMails(order, number, shop, production, prints, printNames);
    let sent = true;
    for (const [g, mail] of mails.entries()) {
      const ok = await sendMail(env, await encodeAttachments(mail), g ? `shirtbox-forward-${clientId}-${g + 1}` : `shirtbox-forward-${clientId}`);
      sent = sent && ok;
    }
    await env.ORDER_KV.put(statusKey, JSON.stringify({status: sent ? 'sent' : 'failed'}), {expirationTtl: 86400 * 14});
    if (!sent) console.error('Hersteller-Mail: Mailanbieter hat die Anfrage nicht angenommen.');
  } catch (e) {
    console.error('Hersteller-Mail nicht versendet. Originalbestellung bleibt erhalten.', String(e?.message || e));
    try { await env.ORDER_KV.put(statusKey, JSON.stringify({status: 'failed'}), {expirationTtl: 86400 * 14}); } catch {}
  }
}
