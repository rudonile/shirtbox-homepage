// Polo-Designer – Ablauf für Kunden:
//   1. Grösse wählen (Pflicht, danach fest)
//   2. Design beschreiben (schreiben oder sprechen) → „Design erstellen“;
//      danach ist dasselbe Feld das Änderungsfeld → „Änderung übernehmen“ (Feld wird immer geleert)
//   3. Polo bestellen → Bestellseite von shirtbox.ch (Produktionsdateien gehen erst mit der Bestellung an shirtbox)

import { buildPattern } from './pd-pattern.js?v=74';
import { renderPiece, layoutPieces } from './pd-render.js?v=74';
import { generateDesign, changeDesign } from './pd-ai.js?v=74';
import { ORDER_SIZES, printSizeOf, addToOrder, ordersInCart } from './pd-order.js?v=74';
import { MODEL, txt } from './pd-model.js?v=74';
import { schutzFilter } from './pd-schutz.js?v=74';
import { textImWunsch } from './pd-schrift.js?v=74';
import { baueAnschrift, FELDER } from './pd-anschrift.js?v=74';
import { sichere, hole, merke, gewuenscht } from './pd-stand.js?v=74';
import { startStage } from './pd-buehne.js?v=74';
import { sperren, entsperren } from './pd-sperre.js?v=74';
import { einpacken, auspacken } from './pd-versionen.js?v=74';

const $ = (id) => document.getElementById(id);
const state = { size: '', printSize: '', design: null, prompt: '', viewer: null, busy: false, history: [], mengen: {}, versionen: [], version: -1, mitFoto: false };
window.__polo = { state, ready: false };

// ---------- Hilfen ----------
function setStatus(el, text, kind = '') {
  el.textContent = txt(text);
  el.classList.toggle('error', kind === 'error');
  el.classList.toggle('busy', kind === 'busy');
}
const status = (t, k) => setStatus($('status'), t, k);
// Handy: dieselbe Meldung kurz direkt unter dem Shirt
const mobilStatus = (t, k) => setStatus($('mobilStatus'), t, k);

function setStep(id, mode) {
  const s = $(id);
  s.classList.remove('active', 'locked', 'done');
  if (mode) s.classList.add(mode);
  s.setAttribute('aria-disabled', String(mode === 'locked'));
}

function refreshButtons() {
  $('generate').disabled = state.busy || !state.size;
  $('order').disabled = state.busy || !state.design;
  $('mic').disabled = state.busy;
  $('mic2').disabled = state.busy;
  $('restart').disabled = state.busy;
  $('restart2').disabled = state.busy;
  for (const id of ['mobilAendern', 'mobilBestellen', 'mobilMengen', 'restart3']) $(id).disabled = state.busy;
  if (hatSchrift()) state.mitSchrift = true;
  const schiebbar = state.design?.source === 'ai' && (state.mitFoto || hatSchrift() || schriftImBild());
  const mitText = hatSchrift() || schriftImBild();
  for (const id of ['schieben', 'mobilSchieben']) { $(id).hidden = !schiebbar; $(id).disabled = state.busy; $(id).textContent = mitText ? (state.mitFoto ? '✏️ Bild und Schrift verschieben' : '✏️ Schrift verschieben, drehen, Grösse') : '✋ Motive verschieben'; }
  zeigeWeg();
  zeigeVersionen();
  zeigeMengen();
  $('anschrift').hidden = state.design?.source !== 'ai';
  anschrift?.sperre(state.busy);
}

// Weg oben auf der Seite: 1 Grösse, 2 Design, 3 Aufschrift, 4 Bestellen
function zeigeWeg() {
  const jetzt = !state.size ? 0 : !state.design ? 1 : 2;
  [...$('weg').children].forEach((li, i) => { li.classList.toggle('fertig', i < jetzt); li.classList.toggle('jetzt', i === jetzt); if (i === jetzt) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current'); });
}

// Schriftzüge, die das Programm gesetzt hat: Der Kunde kann sie wie ein Foto von Hand verschieben und vergrössern
function hatSchrift() { return !!(state.design?.ai?.ebenen?.some((e) => e.schrift) || state.design?.ai?.aermelText?.length); }
// Im Wunsch steht ein Text, aber die KI hat ihn fest ins Bild gemalt: Beim ersten Antippen wird er herausgelöst
const textCache = { wish: null, ja: false };
function schriftImBild() {
  const ai = state.design?.ai;
  if (state.design?.source !== 'ai' || !ai || hatSchrift() || state.mitSchrift) return false;
  if (textCache.wish !== ai.wish) Object.assign(textCache, { wish: ai.wish, ja: textImWunsch(ai.wish) });
  return textCache.ja;
}

// ---------- Aufschrift: vier Felder unter dem Shirt ----------
let anschrift = null;
async function onAnschrift(daten) {
  if (state.busy || state.design?.source !== 'ai') return;
  for (const f of FELDER) {
    if ([daten.felder[f.id].text, daten.felder[f.id].text2].some((t) => t && schutzFilter(t).entfernt.length)) { anschrift.melde(`${f.name}: Diesen geschützten Namen dürfen wir leider nicht drucken.`); return; }
  }
  for (const d of Object.values(daten.felder)) if (!d.text && d.text2) { d.text = d.text2; d.text2 = ''; } // nur die kleine Zeile ausgefüllt
  state.busy = true;
  refreshButtons();
  anschrift.melde('Wird aufs Shirt gesetzt …');
  try {
    const { setzeAnschrift, anschriftVon } = await import('./pd-ai-real.js?v=74');
    const vorher = anschriftVon(state.design).felder;
    state.design = await setzeAnschrift(state.design, daten, state.printSize);
    state.mitSchrift = true;
    const neu = FELDER.filter((f) => (vorher[f.id]?.text || '') !== daten.felder[f.id].text || (vorher[f.id]?.text2 || '') !== (daten.felder[f.id].text2 || '') || (daten.felder[f.id].text && vorher[f.id]?.form !== daten.felder[f.id].form));
    state.schau = (neu.find((f) => daten.felder[f.id].text) || FELDER.find((f) => daten.felder[f.id].text))?.id || '';
    const text = FELDER.filter((f) => daten.felder[f.id].text).map((f) => `${f.name}: ${daten.felder[f.id].text}${daten.felder[f.id].text2 ? ` / ${daten.felder[f.id].text2}` : ''}`).join(', ');
    await merkeVersion(addHistory('Aufschrift', text || 'entfernt')).catch((e) => console.error(e));
    anschrift.melde('');
    await showResult();
    if (wide()) $('result').scrollIntoView({ behavior: 'smooth', block: 'start' }); // am Computer zurück zum Shirt
  } catch (e) {
    console.error(e);
    anschrift.melde(`Das hat leider nicht geklappt: ${e.message}`);
  } finally {
    state.busy = false;
    refreshButtons();
  }
}

// ---------- Motive mit dem Finger verschieben ----------
async function onSchieben(nummer = -1) {
  if (state.busy || state.design?.source !== 'ai') return;
  state.busy = true;
  refreshButtons();
  try {
    const { fingerDesign, fingerFertig } = await import('./pd-ai-real.js?v=74');
    const { schiebeFenster } = await import('./pd-schieben.js?v=74');
    const vorher = state.design;
    const nurSchrift = !state.mitFoto || (Number.isInteger(nummer) && nummer >= 0); // ohne eigenes Foto ist nur die Schrift beweglich, sofort und ohne KI
    const melde = (t) => { status(t, 'busy'); mobilStatus(t, 'busy'); magic(true, true); };
    let basis = vorher;
    if (schriftImBild()) {
      const { schriftTrennen } = await import('./pd-ai-real.js?v=74');
      const r = await schriftTrennen(vorher, melde);
      if (r) basis = r;
      else if (nurSchrift) {
        magic(false);
        status('');
        const t = 'Die Schrift lässt sich in diesem Bild nicht herauslösen. Tippen Sie auf „Änderungen“ und schreiben Sie z. B. „Schrift löschen“ und danach „Schreibe TreffNix hinten auf die Schulter“. Dann ist sie frei beweglich.';
        status(t, 'error');
        mobilStatus(t, 'error');
        return;
      }
    }
    const offen = nurSchrift ? basis : await fingerDesign(basis, melde);
    magic(false);
    status('');
    mobilStatus('');
    // Einmal getrennt, immer getrennt: nicht bei jedem Öffnen nochmals eine Minute warten
    state.design = { ...offen, trim: vorher.trim, idea: vorher.idea };
    const geht = offen.ai.ebenen?.some((e) => !e.voll && !e.ring && e.seite);
    if (!geht) {
      const t = 'Bei diesem Design lassen sich die Motive nicht einzeln verschieben. Bitte die Änderung unter „Design ändern“ schreiben.';
      status(t, 'error');
      mobilStatus(t, 'error');
      return;
    }
    const ebenen = await schiebeFenster(state.design, { nurSchrift, nummer: Number.isInteger(nummer) ? nummer : -1 });
    if (!ebenen) return;
    state.design = fingerFertig(state.design, ebenen);
    state.schau = ebenen.find((e) => e.neu && (e.schrift || e.aermel) && e.neu.some((v, i) => Math.abs(v - e.m[i]) > 1e-6))?.seite || '';
    await merkeVersion(addHistory('Änderung', nurSchrift ? 'Schrift von Hand bearbeitet' : 'Motive von Hand verschoben')).catch((e) => console.error(e));
    status(nurSchrift ? 'Geändert! Die Schrift sieht jetzt genau so aus, wie Sie sie eingestellt haben.' : 'Geändert! Die Motive sitzen jetzt genau dort, wo Sie sie hingeschoben haben.');
    await showResult();
  } catch (e) {
    console.error(e);
    status(`Das hat leider nicht geklappt: ${e.message}`, 'error');
    mobilStatus(`Das hat leider nicht geklappt: ${e.message}`, 'error');
  } finally {
    magic(false);
    state.busy = false;
    refreshButtons();
  }
}

const sperrText = () => txt(state.busy
  ? 'Gesperrt: Ihr Polo ist gerade in Arbeit. Bitte kurz warten, sonst geht das Design verloren.'
  : 'Gesperrt, damit Ihr Design nicht verloren geht. Bitte zuerst bestellen oder „Ganz neu starten“ antippen.');

// ---------- Gleiches Design in mehreren Grössen ----------
// state.mengen: { M: 1, L: 2 } – die zuerst gewählte Grösse ist mit 1 Stück vorbelegt.
const gewaehlt = () => ORDER_SIZES.filter((s) => state.mengen[s] > 0).map((s) => ({ size: s, quantity: state.mengen[s] }));

function zeigeMengen() {
  const liste = gewaehlt();
  $('mengen').hidden = !state.design;
  const knopf = (zeichen, label, aus, tun) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = zeichen;
    b.setAttribute('aria-label', label);
    b.disabled = state.busy || aus;
    b.addEventListener('click', () => { tun(); zeigeMengen(); });
    return b;
  };
  $('mengenListe').replaceChildren(...liste.map(({ size, quantity }) => {
    const li = document.createElement('li');
    const name = document.createElement('b');
    name.textContent = `Grösse ${size}`;
    const zahl = document.createElement('output');
    zahl.textContent = quantity;
    li.append(
      name,
      // Die letzte verbliebene Grösse lässt sich nicht auf 0 setzen
      knopf('−', `Grösse ${size}: eines weniger`, quantity === 1 && liste.length === 1, () => (state.mengen[size] = quantity - 1)),
      zahl,
      knopf('+', `Grösse ${size}: eines mehr`, quantity >= 100, () => (state.mengen[size] = quantity + 1)),
    );
    return li;
  }));
  const plus = $('mengenPlus');
  const frei = ORDER_SIZES.filter((s) => !(state.mengen[s] > 0));
  plus.replaceChildren(new Option('➕ Weitere Grösse dazuwählen …', ''), ...frei.map((s) => new Option(`Grösse ${s}`, s)));
  plus.hidden = !frei.length;
  plus.disabled = state.busy;
  const n = liste.reduce((sum, r) => sum + r.quantity, 0);
  $('mobilMengen').textContent = `Grösse: ${liste.map((r) => `${r.quantity} × ${r.size}`).join(', ')} ${document.body.classList.contains('mengenOffen') ? '▴' : '▾'}`;
  $('mengenTotal').textContent = `${n === 1 ? '1 Shirt' : `${n} Shirts`}: ${liste.map((r) => `${r.quantity} × ${r.size}`).join(', ')}`;
}

// ---------- 1. Grösse ----------
function nimmGroesse(size) {
  state.size = size;
  state.printSize = printSizeOf(size);
  state.mengen = { [size]: 1 };
  $('size').value = size;
  $('size').disabled = true;
  $('sizeOk').hidden = true;
  $('sizeFixed').hidden = false;
  $('sizeFixed').textContent = `✔ Ihre Grösse: ${size}`;
  $('restart').hidden = false;
  setStep('stepSize', 'done');
  setStep('stepDesign', 'active');
  refreshButtons();
}
function setupSize() {
  const sel = $('size');
  for (const s of ORDER_SIZES) sel.add(new Option(s, s));
  sel.addEventListener('change', () => ($('sizeOk').disabled = !sel.value));
  $('sizeOk').addEventListener('click', () => {
    if (!sel.value || state.size) return;
    nimmGroesse(sel.value);
    if (!wide()) $('stepDesign').scrollIntoView({ behavior: 'smooth', block: 'start' });
    setTimeout(() => $('prompt').focus({ preventScroll: true }), 400);
  });
}

// ---------- 2. Design / Änderung ----------
function addHistory(kind, text) {
  state.history.push({ kind, text });
  const ul = $('history');
  ul.hidden = false;
  const li = document.createElement('li');
  li.innerHTML = `<b>${kind}:</b> `;
  li.append(document.createTextNode(text));
  ul.append(li);
  return li;
}

// ---------- Versionen: jeder fertige Stand lässt sich zurückholen ----------
const MAX_VERSIONEN = 20;
async function merkeVersion(li) {
  // Nach „Rückgängig“ neu geändert: die verworfenen Stände fallen weg (wie in jedem Programm)
  for (const v of state.versionen.splice(state.version + 1)) v.li?.classList.add('verworfen');
  state.versionen.push({ paket: await einpacken(state.design), prompt: state.prompt, li });
  // Ganz alte Stände freigeben, der erste Entwurf bleibt immer
  if (state.versionen.length > MAX_VERSIONEN) state.versionen.splice(1, 1)[0].li?.classList.add('verworfen');
  state.version = state.versionen.length - 1;
}
function zeigeVersionen() {
  const n = state.versionen.length;
  // „Motive verschieben“, „Rückgängig“ und „Wiederholen“ gibt es nur, wenn der Kunde ein eigenes Foto oder Logo oder eine Schrift verwendet.
  // Sonst holt man frühere Stände in der Liste mit „Zeigen“ zurück.
  const aus = !(state.mitFoto || state.mitSchrift) || n < 2;
  for (const id of ['zurueck', 'mobilZurueck']) { $(id).hidden = aus; $(id).disabled = state.busy || state.version <= 0; }
  for (const id of ['vor', 'mobilVor']) { $(id).hidden = aus; $(id).disabled = state.busy || state.version >= n - 1; }
  $('versionen').hidden = aus;
  state.versionen.forEach((v, i) => {
    if (!v.li) return;
    v.li.classList.toggle('jetzt', n > 1 && i === state.version);
    if (!v.knopf) {
      v.knopf = document.createElement('button');
      v.knopf.type = 'button';
      v.knopf.className = 'ghost holen';
      v.knopf.textContent = 'Zeigen';
      v.knopf.addEventListener('click', () => holeVersion(state.versionen.indexOf(v)));
      v.li.append(v.knopf);
    }
    v.knopf.hidden = n < 2 || i === state.version;
    v.knopf.disabled = state.busy;
  });
}
async function holeVersion(i) {
  const v = state.versionen[i];
  if (!v || state.busy || i === state.version) return;
  state.busy = true;
  refreshButtons();
  try {
    state.design = await auspacken(v.paket);
    state.prompt = v.prompt;
    state.version = i;
    const text = i ? `Stand ${i + 1} von ${state.versionen.length} wird gezeigt.` : 'Der erste Entwurf wird gezeigt.';
    status(text);
    mobilStatus(text);
    await showResult();
  } catch (e) {
    console.error(e);
    status('Dieser Stand konnte nicht geladen werden.', 'error');
  } finally {
    state.busy = false;
    refreshButtons();
  }
}

function switchToChangeMode() {
  $('generate').textContent = '✏️ Änderung übernehmen';
  $('designTitle').textContent = 'Design ändern';
  $('designHint').textContent = txt('Etwas anders? Schreiben oder sprechen Sie nur die Änderung – z. B. „Löwe grösser“, „Hintergrund blau“ oder „roter Kragen“ – und tippen Sie auf „Änderung übernehmen“.');
  $('logoLabel').hidden = true;
  $('logoName').textContent = '';
  $('trimHint').hidden = true;
  $('textTipp').innerHTML = '<b>✏️ Namen und Texte</b> setzen Sie im Feld „Aufschrift“ unter dem Shirt.';
}

// ---------- Handy: fertiges Shirt gross, darunter „Änderungen“ und „Bestellung“ ----------
// Die Klassen am <body> wirken nur im Handy-Teil von pd-styles.css; am Computer bleibt alles wie bisher.
function mobilBereich(name) {
  const b = document.body.classList;
  b.toggle('aendernOffen', name === 'aendern');
  b.toggle('mengenOffen', name === 'mengen');
  $('mobilAendern').setAttribute('aria-expanded', String(name === 'aendern'));
  $('mobilMengen').setAttribute('aria-expanded', String(name === 'mengen'));
  zeigeMengen();
}
function setupMobil() {
  $('mobilAendern').addEventListener('click', () => {
    if (document.body.classList.contains('aendernOffen')) return mobilBereich('');
    mobilBereich('aendern');
    mobilStatus('');
    if (!$('status').classList.contains('error')) status(''); // alte „Fertig!“-Meldung nicht nochmals zeigen
    $('prompt').focus({ preventScroll: true }); // direkt im Tipp, sonst öffnet das iPhone die Tastatur nicht
    $('stepDesign').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  $('mobilMengen').addEventListener('click', () => {
    const auf = !document.body.classList.contains('mengenOffen');
    mobilBereich(auf ? 'mengen' : '');
    if (auf) $('stepOrder').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });
  // Kleines „+“: zeigt sofort alle Schnittteile, nochmals tippen schliesst sie
  $('mobilMuster').addEventListener('click', () => {
    const auf = document.body.classList.toggle('musterOffen');
    $('mobilMuster').setAttribute('aria-expanded', String(auf));
    $('patternDetails').open = auf;
    if (!auf) return;
    drawPattern();
    $('patternDetails').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  $('mobilBestellen').addEventListener('click', () => { mobilBereich(''); onOrder(); });
  if (!wide()) $('turnHint').textContent = '↻ Mit dem Finger drehen';
}

// Animation über dem Polo, solange die KI arbeitet – damit man sieht: jetzt entsteht das Design.
let magicTimer = 0;
function magic(on, isChange) {
  const box = $("magic");
  clearInterval(magicTimer);
  box.hidden = !on;
  $("turnHint").classList.toggle("busyHide", on);
  if (!on) return;
  const texts = isChange
    ? ["✨ Ihre Änderung wird umgesetzt …", "🎨 Farben und Motive werden angepasst …", "✂️ Alles wird aufs Schnittmuster gelegt …", "🧵 Gleich fertig …"]
    : ["✨ Ihr Polo wird gestaltet …", "🎨 Farben werden gemischt …", "🖌️ Motive werden gezeichnet …", "✂️ Alles wird aufs Schnittmuster gelegt …", "🧵 Gleich fertig …"];
  if (!wide()) texts.forEach((t, k) => (texts[k] = t.replace('aufs Schnittmuster', 'aufs Shirt')));
  let i = 0;
  $("magicText").textContent = txt(texts[0]);
  magicTimer = setInterval(() => { i = Math.min(i + 1, texts.length - 1); $("magicText").textContent = txt(texts[i]); }, 9000);
}

// Das Feld ist nach dem Absenden IMMER leer. Handy-Tastaturen und das Diktat schreiben manchmal kurz danach
// noch einmal hinein – deshalb wird gleich mehrmals geleert, solange der Kunde nichts Neues tippt.
let feldNeu = false;
function feldLeeren(alt) {
  const f = $('prompt');
  const weg = () => { if (!feldNeu && f.value) { f.value = ''; f.dispatchEvent(new Event('input', { bubbles: true })); } };
  feldNeu = false;
  f.value = '';
  f.blur();
  f.dispatchEvent(new Event('input', { bubbles: true }));
  for (const ms of [0, 60, 250, 700, 1500]) setTimeout(() => { if (!feldNeu || f.value.trim() === alt) { feldNeu = false; weg(); } }, ms);
}

async function onGenerate(nochmals) {
  if (state.busy || !state.size) return;
  const roh = typeof nochmals === 'string' ? nochmals : $('prompt').value.trim();
  const file = !state.design ? $('logo').files[0] || null : null;
  // Geschützte Namen (Marken, Vereine, Figuren, Promis) raus, BEVOR die KI startet
  const schutz = schutzFilter(roh);
  const text = schutz.text;
  const ohne = schutz.entfernt.length ? ` Hinweis: Geschützte Namen dürfen wir nicht drucken und wurden weggelassen (${schutz.entfernt.join(', ')}).` : '';
  if (schutz.entfernt.length && !/[a-zäöü0-9]{2}/i.test(text) && !file) {
    status(`Ihr Wunsch enthält nur geschützte Namen (${schutz.entfernt.join(', ')}). Marken, Vereinslogos, bekannte Figuren und berühmte Personen dürfen wir nicht drucken. Bitte beschreiben Sie ein eigenes Motiv.`, 'error');
    $('prompt').focus();
    return;
  }
  if (!text && !file) {
    status(state.design ? 'Bitte schreiben oder sprechen Sie zuerst, was geändert werden soll.' : 'Bitte beschreiben Sie zuerst Ihr Wunsch-Polo.', 'error');
    $('prompt').focus();
    return;
  }
  stopDictation();
  // Das Eingabefeld ist nach dem Klick immer leer (der Text steht in der Liste darunter).
  feldLeeren(roh);
  state.busy = true;
  sperren(sperrText);
  refreshButtons();
  const isChange = !!state.design;
  const eintrag = addHistory(isChange ? 'Änderung' : 'Ihr Wunsch', text || '(Foto/Logo)');
  mobilBereich('');
  mobilStatus(isChange ? 'Ihre Änderung wird umgesetzt …' : '', 'busy');
  magic(true, isChange);
  // Handy: das drehende Shirt mit den Sternchen mitten auf dem Bildschirm zeigen, solange die KI arbeitet
  if (!wide()) {
    if (!state.design && !state.viewer) showPreview().catch(() => {});
    requestAnimationFrame(() => $('viewer').scrollIntoView({ behavior: 'smooth', block: 'center' }));
  }
  status((isChange ? 'Die KI ändert Ihr Polo … (ca. 1–2 Min.)' : 'Die KI gestaltet Ihr Polo … (ca. 2 Min.)') + ohne, 'busy');
  try {
    if (!isChange) {
      state.design = await generateDesign({ prompt: text, imageFile: file, size: state.printSize, onStep: (t) => status(t, 'busy') });
      state.prompt = text;
      state.mitFoto = !!file;
      state.mitSchrift = false;
      switchToChangeMode();
    } else {
      const fullPrompt = `${state.prompt}\n${text}`;
      state.design = await changeDesign({ design: state.design, change: text, fullPrompt, imageFile: null, size: state.printSize, onStep: (t) => status(t, 'busy') });
      state.prompt = fullPrompt;
    }
    const demo = state.design.source === 'demo' ? ' (Demo – die echte KI läuft nur auf shirtbox.ch.)' : '';
    status(
      isChange
        ? `Geändert!${demo}${state.design.hinweis ? ` ${state.design.hinweis}` : ''} Noch etwas anders? Einfach wieder oben hinschreiben oder sprechen.`
        : `Fertig!${demo}${state.design.hinweis ? ` ${state.design.hinweis}` : ''} Drehen Sie Ihr Polo unten mit Maus oder Finger. Etwas anders? Einfach oben hinschreiben oder sprechen.`,
    );
    if (ohne) status(`${$('status').textContent}${ohne}`);
    mobilStatus(`${state.design.hinweis || ''}${ohne}`.trim());
    $('mobilBar').hidden = false;
    document.body.classList.add('fertig');
    await merkeVersion(eintrag).catch((e) => console.error(e)); // ohne Version geht alles andere trotzdem weiter
    showResult();
    setStep('stepOrder', 'active');
    $('restart2').hidden = false;
  } catch (e) {
    console.error(e);
    // Fehler: Das Feld bleibt leer. Der Text steht in der Liste und lässt sich mit einem Tipp nochmals senden.
    state.history.pop();
    const li = $('history').lastElementChild;
    if (li) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'ghost';
      b.textContent = '↻ Nochmals senden';
      b.style.cssText = 'display:block;margin-top:6px';
      b.addEventListener('click', () => { if (state.busy) return; li.remove(); onGenerate(roh); });
      li.append(b);
    }
    mobilStatus('');
    if (isChange) mobilBereich('aendern'); // dort stehen Meldung und „Nochmals senden“
    status(`Das hat leider nicht geklappt: ${e.message} Mit „Nochmals senden“ versuchen Sie es erneut.`, 'error');
  } finally {
    magic(false);
    state.busy = false;
    if (!state.design) entsperren(); // nichts entstanden, also auch nichts zu verlieren
    refreshButtons();
  }
}

// ---------- Sprechen ----------
let rec = null;
function stopDictation() {
  if (!rec) return;
  // abort statt stop: stop() liefert den Text danach noch einmal und füllt das geleerte Feld wieder
  rec.onresult = null;
  try { rec.abort(); } catch { /* schon beendet */ }
}
function setupInput() {
  const box = $('keywordBox');
  $('prompt').addEventListener('keydown', () => (feldNeu = true));
  $('prompt').addEventListener('pointerdown', () => (feldNeu = true));
  // Knöpfe der Leiste: beim Antippen das Feld NICHT verlassen (sonst springt die Ansicht und der Tipp geht verloren)
  for (const b of box.querySelectorAll('.barBtn')) b.addEventListener('pointerdown', (e) => e.preventDefault());
  for (const b of box.querySelectorAll('[data-act="type"]')) b.addEventListener('click', () => { stopDictation(); $('prompt').focus(); });
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const btn = $('mic');
  const btn2 = $('mic2');
  if (!SR) {
    btn.hidden = true;
    btn2.hidden = true;
    return;
  }
  const onMic = () => {
    if (rec) {
      rec.stop();
      return;
    }
    rec = new SR();
    rec.lang = 'de-CH';
    rec.interimResults = true;
    rec.continuous = true;
    const base = $('prompt').value ? `${$('prompt').value.trim()} ` : '';
    rec.onresult = (ev) => {
      let t = '';
      for (const r of ev.results) t += r[0].transcript;
      feldNeu = true;
      $('prompt').value = base + t;
    };
    rec.onend = () => {
      rec = null;
      box.classList.remove('listening');
      btn.querySelector('span').textContent = 'Antippen & sprechen';
      btn2.textContent = '🎤 Sprechen';
    };
    rec.onerror = (e) => {
      if (e.error !== 'aborted' && e.error !== 'no-speech') status('Spracheingabe nicht möglich – bitte Mikrofon erlauben oder schreiben.', 'error');
    };
    rec.start();
    box.classList.add('listening');
    btn.querySelector('span').textContent = 'Ich höre zu … zum Beenden antippen';
    btn2.textContent = '⏹ Stopp – ich höre zu';
  };
  btn.addEventListener('click', onMic);
  btn2.addEventListener('click', onMic);
  $('logo').addEventListener('change', () => ($('logoName').textContent = $('logo').files[0]?.name || ''));
}

// ---------- Ergebnis: 3D + Schnittmuster ----------
// Am Computer (breiter Bildschirm) steht die 3D-Ansicht rechts daneben und ist von Anfang an sichtbar.
const wide = () => window.matchMedia('(min-width: 1000px)').matches;
const BLANK = { background: '#ffffff', layers: {}, outline: true };

async function showPreview() {
  $('result').hidden = false;
  $('previewNote').hidden = false;
  $('patternDetails').hidden = true;
  const { openViewer } = await import('./pd-viewer3d.js?v=74');
  if (state.design) return; // Design kam schneller
  state.viewer = openViewer($('viewer'), buildPattern('M'), BLANK);
}

async function showResult(scroll = null) {
  $('result').hidden = false;
  $('previewNote').hidden = true;
  $('patternDetails').hidden = false;
  if ($('patternDetails').open) drawPattern(); // vor der 3D-Ansicht, damit das Muster auch ohne sie stimmt
  const { openViewer } = await import('./pd-viewer3d.js?v=74');
  state.viewer?.dispose();
  state.viewer = openViewer($('viewer'), buildPattern(state.printSize), state.design);
  // Schrift direkt auf dem Shirt antippen: gleich verschieben, vergrössern oder verkleinern
  const { schriftBei } = state.design.source === 'ai' ? await import('./pd-ai-real.js?v=74') : {};
  if (schriftBei && state.viewer) state.viewer.onTap = (teil, u, v) => { if (state.busy || !hatSchrift()) return; const i = schriftBei(state.design, teil, u, v); if (i >= 0) onSchieben(i); };
  // Gerade an einer Schrift gearbeitet? Dann gleich diese Seite zeigen
  const ai = state.design.ai;
  const seite = state.schau || (ai?.ebenen?.[ai.zuletzt]?.schrift ? ai.ebenen[ai.zuletzt].seite : '');
  state.schau = '';
  if (seite && state.viewer) state.viewer.setView({ back: 'hinten', sleeve_l: 'links', sleeve_r: 'rechts' }[seite] || 'vorne');
  if (state.design.source === 'ai') anschrift?.fuelle((await import('./pd-ai-real.js?v=74')).anschriftVon(state.design));
  const hint = $('turnHint');
  hint.textContent = txt(hatSchrift() ? '↻ Shirt drehen · Schrift antippen und verschieben' : '↻ Mit Maus oder Finger drehen – so weit Sie wollen');
  hint.classList.remove('gone');
  $('viewer').addEventListener('pointerdown', () => setTimeout(() => hint.classList.add('gone'), 2500), { once: true });
  if (scroll !== null) scrollTo(0, scroll);
  else if (!wide()) $('result').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function drawPattern() {
  if (!state.design || !state.printSize) return;
  const pattern = buildPattern(state.printSize);
  const lay = layoutPieces(pattern);
  const c = $('patternCanvas');
  const cssW = c.parentElement.clientWidth || 700;
  const pxPerMm = Math.min(2.5, (cssW * (window.devicePixelRatio || 1)) / lay.width);
  const pad = 20 * pxPerMm;
  c.width = Math.ceil(lay.width * pxPerMm + 2 * pad);
  c.height = Math.ceil(lay.height * pxPerMm + 2 * pad);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, c.width, c.height);
  for (const it of lay.items) {
    renderPiece(ctx, it.piece, state.design, { pxPerMm, mode: 'preview', offsetX: pad + it.x * pxPerMm, offsetY: pad + it.y * pxPerMm });
    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.font = `600 ${Math.max(11, 12 * pxPerMm)}px system-ui, sans-serif`;
    ctx.fillText(it.piece.name, pad + it.x * pxPerMm, pad + it.y * pxPerMm - 8 * pxPerMm);
    ctx.restore();
  }
  const t = pattern.table;
  $('measureInfo').textContent = `Schnitt des Herstellers für Ihre Grösse ${state.size}: Länge ${t.A} cm · halbe Brust ${t.B} cm · Ärmel ${t.C} cm.`;
}

// ---------- 3. Bestellen ----------
async function onOrder() {
  if (state.busy || !state.design) return;
  state.busy = true;
  refreshButtons();
  const prog = $('progress');
  prog.hidden = false;
  prog.removeAttribute('value');
  const os = $('orderStatus');
  try {
    await addToOrder({ design: state.design, sizes: gewaehlt(), prompt: state.prompt, ersetzt: state.bestellt || 0, sichern: sichereStand, snapshot: state.viewer ? () => state.viewer.snapshot() : null, onProgress: (t) => { setStatus(os, t, 'busy'); mobilStatus('Ihre Bestellung wird vorbereitet …', 'busy'); } });
    setStatus(os, 'Ihr Polo ist in der Bestellung – Sie werden weitergeleitet …', 'busy');
    mobilStatus('Sie werden zur Bestellung weitergeleitet …', 'busy');
    entsperren();
    location.href = 'bestellen.html';
  } catch (e) {
    console.error(e);
    setStatus(os, `Das hat leider nicht geklappt: ${e.message}`, 'error');
    mobilStatus(`Das hat leider nicht geklappt: ${e.message}`, 'error');
    state.busy = false;
    refreshButtons();
    prog.hidden = true;
  }
}

// ---------- Vom Bestellformular zurück auf genau den gleichen Bildschirm ----------
async function sichereStand(nummer, behalte) {
  if (state.design?.source !== 'ai') return Promise.reject(new Error('Demo-Design wird nicht gesichert.'));
  const jetzt = { paket: await einpacken(state.design), prompt: state.prompt };
  const liste = [...$('history').children];
  const kopf = { modell: MODEL.id, size: state.size, prompt: state.prompt, mitFoto: state.mitFoto, mitSchrift: !!state.mitSchrift, mengen: state.mengen, felder: anschrift?.lies() || null, scroll: Math.round(scrollY) };
  const history = state.history.map((h, i) => ({ ...h, verworfen: !!liste[i]?.classList.contains('verworfen') }));
  const versionen = state.versionen.map((v) => ({ paket: v.paket, prompt: v.prompt, zeile: liste.indexOf(v.li) }));
  return sichere(nummer, { ...kopf, jetzt, history, versionen, version: state.version }, { ...kopf, jetzt, history: [], versionen: [], version: -1 }, behalte);
}
// → true, wenn ein Shirt aus der Bestellung wieder geöffnet wurde
async function oeffneStand() {
  const nummer = gewuenscht();
  if (!nummer) return false;
  // Nur, solange das Shirt noch in der Bestellung liegt (nicht abgeschickt, nicht entfernt)
  const drin = ((await window.ShirtboxDesignTransfer?.load().catch(() => null))?.blobs || []).some((it) => it.number === nummer && it.stand);
  const s = drin ? await hole(nummer) : null;
  if (!s) { merke(0); return false; }
  if (s.modell !== MODEL.id) { location.replace(`${location.pathname}?${s.modell === 'polo' ? '' : `modell=${s.modell}&`}design=${nummer}`); return true; }
  state.design = await auspacken(s.jetzt.paket);
  nimmGroesse(s.size);
  Object.assign(state, { prompt: s.prompt, mitFoto: s.mitFoto, mitSchrift: s.mitSchrift, mengen: s.mengen, bestellt: nummer });
  // Im Formular geänderte Stückzahlen übernehmen
  try {
    const zeilen = JSON.parse(sessionStorage.getItem('shirtbox-design-order-details') || '{}')[nummer]?.rows || [];
    for (const z of zeilen) { const n = Number(z.quantity); if (z.size in state.mengen && n > 0) state.mengen[z.size] = n; }
  } catch { /* dann gelten die Mengen von hier */ }
  for (const h of s.history) addHistory(h.kind, h.text).classList.toggle('verworfen', h.verworfen);
  const liste = [...$('history').children];
  state.versionen = s.versionen.map((v) => ({ paket: v.paket, prompt: v.prompt, li: liste[v.zeile] }));
  state.version = s.version;
  if (!state.versionen.length) { state.versionen.push({ paket: s.jetzt.paket, prompt: s.prompt, li: null }); state.version = 0; }
  merke(nummer);
  switchToChangeMode();
  sperren(sperrText);
  $('mobilBar').hidden = false;
  document.body.classList.add('fertig');
  setStep('stepOrder', 'active');
  $('restart2').hidden = false;
  await showResult(s.scroll);
  if (s.felder) anschrift.fuelle(s.felder); // auch noch nicht aufs Shirt gesetzte Eingaben
  refreshButtons();
  return true;
}

// ---------- Ganz neu starten ----------
// Alles zurück auf Anfang: Grösse wieder wählen, leeres Feld. Polos, die schon in der Bestellung sind, bleiben dort.
function restart() {
  if (state.busy) return;
  if (state.design && !confirm(txt('Ganz neu starten? Ihr jetziges Design geht verloren (Polos in der Bestellung bleiben).'))) return;
  stopDictation();
  entsperren();
  merke(0);
  location.href = location.pathname + (MODEL.id === 'polo' ? '' : `?modell=${MODEL.id}`);
}

// ---------- Start ----------
// Seite an das Modell anpassen (Texte, Titel, Modellauswahl)
function applyModel() {
  document.querySelectorAll('.models [data-model]').forEach((el) => {
    const on = el.dataset.model === MODEL.id;
    el.classList.toggle('on', on);
    if (on) el.setAttribute('aria-current', 'page');
    else el.removeAttribute('aria-current');
  });
  if (MODEL.id === 'polo') return;
  document.title = txt(document.title);
  const walker = document.createTreeWalker(document.querySelector('main'), NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) if (/Polo|Kragen/.test(n.textContent) && !n.parentElement.closest('.models')) n.textContent = txt(n.textContent);
  for (const el of document.querySelectorAll('main [aria-label], main [placeholder]')) {
    for (const a of ['aria-label', 'placeholder']) if (el.hasAttribute(a)) el.setAttribute(a, txt(el.getAttribute(a)));
  }
}

async function start() {
  applyModel();
  startStage(document.querySelector('.viewerWrap'));
  setupSize();
  setupInput();
  setupMobil();
  $('generate').addEventListener('click', onGenerate);
  $('order').addEventListener('click', onOrder);
  $('mengenPlus').addEventListener('change', (e) => { if (e.target.value) { state.mengen[e.target.value] = 1; zeigeMengen(); } });
  // Mit „Zurück“ von der Bestellseite: neu laden, dann öffnet oeffneStand() das gleiche Design wieder
  window.addEventListener('pageshow', (e) => { if (e.persisted && state.busy) location.reload(); });
  anschrift = baueAnschrift($('anschrift'), onAnschrift);
  for (const id of ['schieben', 'mobilSchieben']) $(id).addEventListener('click', onSchieben);
  for (const id of ['zurueck', 'mobilZurueck']) $(id).addEventListener('click', () => holeVersion(state.version - 1));
  for (const id of ['vor', 'mobilVor']) $(id).addEventListener('click', () => holeVersion(state.version + 1));
  for (const id of ['restart', 'restart2', 'restart3']) $(id).addEventListener('click', restart);
  document.querySelector('.patternDetails').addEventListener('toggle', (e) => e.target.open && drawPattern());
  window.addEventListener('resize', () => document.querySelector('.patternDetails').open && drawPattern());
  refreshButtons();
  const zurueck = await oeffneStand().catch((e) => { console.error(e); return false; });
  if (!zurueck && wide()) showPreview().catch(() => {});
  window.__polo.ready = true;
  // Schon Polos in der Bestellung? Dann klar zeigen: hier entsteht ein weiteres.
  await new Promise((r) => setTimeout(r, 0));
  const n = zurueck ? 0 : await ordersInCart();
  if (n) {
    $('again').hidden = false;
    $('againText').textContent = txt(n === 1 ? 'Ihr Polo ist in der Bestellung.' : `${n} Polos sind in der Bestellung.`);
    $('cartLink').hidden = false;
  }
}
start();
