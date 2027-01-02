// „Aufschrift“ unter dem fertigen Shirt: zuerst Schriftart und Farbe (gelten für alles), dann vier Felder:
// Rücken, Brust vorne, linker und rechter Ärmel. Ganz ohne KI: Das Programm setzt den Text selbst, immer zentriert.
import { ARTEN, ladeArt } from './dt-schriftart.js?v=74';

export const FELDER = [
  { id: 'back', name: 'Rücken', formen: ['rund', 'gerade'], zwei: true },
  { id: 'front', name: 'Brust vorne', formen: ['gerade', 'rund'], zwei: true },
  { id: 'sleeve_l', name: 'Linker Ärmel', formen: ['gerade'] },
  { id: 'sleeve_r', name: 'Rechter Ärmel', formen: ['gerade'] },
];
const FORM = { rund: 'Halbrund', gerade: 'Waagrecht' };
const EFFEKTE = [['', 'Normal'], ['rand', 'Mit Rand'], ['schatten', 'Schatten'], ['umriss', 'Nur Umriss']];
const DECK = [['1', 'Deckend'], ['0.7', 'Leicht durchsichtig'], ['0.45', 'Halb durchsichtig']];
const el = (tag, klasse, text, eltern) => { const x = document.createElement(tag); if (klasse) x.className = klasse; if (text) x.textContent = text; eltern?.append(x); return x; };

const RADIUS = 138;
const hex = (c) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
function zuRgb(h, s, v) { const f = (n) => { const k = (n + h * 6) % 6; return 255 * v * (1 - s * Math.max(0, Math.min(k, 4 - k, 1))); }; return [f(5), f(3), f(1)]; }
function zuHsv(f) {
  const [r, g, b] = [1, 3, 5].map((k) => parseInt(f.slice(k, k + 2), 16) / 255);
  const v = Math.max(r, g, b);
  const d = v - Math.min(r, g, b);
  const h = !d ? 0 : v === r ? ((g - b) / d + 6) % 6 : v === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, v ? d / v : 0, v];
}

// → { fuelle(daten), sperre(ja), lies() }. setzen(daten) wird beim Antippen des Knopfs gerufen
export function baueAnschrift(box, setzen) {
  let art = ARTEN[0].id;
  let farbe = '';
  let effekt = '';
  let deck = '1';
  let ton = 0;
  let satt = 0;
  let hell = 1;
  const form = {};
  const felder = {};
  const zweite = {}; // kleine Zeile darunter: erst sichtbar, wenn man sie will
  const plus = {};
  const wahl = (knoepfe, wert) => knoepfe.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.wert === wert)));
  const knopf = (eltern, text, wert, tun) => { const b = el('button', '', text, eltern); b.type = 'button'; b.dataset.wert = wert; b.addEventListener('click', tun); return b; };
  const schreibe = () => { for (const i of [...Object.values(felder), ...Object.values(zweite)]) i.style.fontFamily = `"${familie}", system-ui, sans-serif`; zeigeMuster(); };
  let familie = '';
  const nimmArt = async (id) => { art = id; wahl(arten, id); try { const n = await ladeArt(id, false); if (art === id) { familie = n; schreibe(); } } catch (e) { console.error(e); } };
  const nimmFarbe = (f) => {
    farbe = f;
    [ton, satt, hell] = f ? zuHsv(f) : [0, 0, 1];
    male();
  };
  const nimmEffekt = (e) => { effekt = e; wahl(effekte, e); };
  const nimmDeck = (d) => { deck = d; wahl(decks, d); };
  const nimmForm = (id, f) => { form[id] = f; wahl(formen[id], f); };

  const kopf = el('h3', '', '', box);
  el('span', 'num', '3', kopf);
  el('span', '', 'Aufschrift', kopf);
  el('p', 'titel', '1. Schrift wählen', box);
  const az = el('div', 'arten', '', box);
  const arten = ARTEN.map((a) => knopf(az, a.name, a.id, () => nimmArt(a.id)));
  // Farbrad: rundherum die Farbe, zur Mitte hin heller, darunter hell/dunkel
  const fz = el('div', 'farbe', '', box);
  const rad = el('canvas', '', '', fz);
  rad.width = rad.height = 320;
  rad.tabIndex = 0;
  rad.setAttribute('role', 'img');
  rad.setAttribute('aria-label', 'Farbrad: Finger auf die gewünschte Farbe ziehen');
  const rechts = el('div', 'rechts', '', fz);
  const muster = el('div', 'muster', '', rechts);
  const hl = el('label', '', '', rechts);
  el('span', '', 'Dunkel – Hell', hl);
  const regler = el('input', '', '', hl);
  Object.assign(regler, { type: 'range', min: 0, max: 100, value: 100 });
  const rx = rad.getContext('2d');
  const grundrad = document.createElement('canvas');
  grundrad.width = grundrad.height = 320;
  {
    const gx = grundrad.getContext('2d');
    const id = gx.createImageData(320, 320);
    for (let y = 0; y < 320; y++) for (let x = 0; x < 320; x++) {
      const a = Math.hypot(x - 159.5, y - 159.5) / RADIUS;
      if (a > 1.01) continue;
      const c = zuRgb((Math.atan2(y - 159.5, x - 159.5) / (2 * Math.PI) + 1) % 1, Math.min(1, a), 1);
      id.data.set([...c, a > 1 ? 120 : 255], (y * 320 + x) * 4);
    }
    gx.putImageData(id, 0, 0);
  }
  function male() {
    rx.clearRect(0, 0, 320, 320);
    rx.drawImage(grundrad, 0, 0);
    const x = 160 + Math.cos(ton * 2 * Math.PI) * satt * RADIUS;
    const y = 160 + Math.sin(ton * 2 * Math.PI) * satt * RADIUS;
    rx.beginPath();
    rx.arc(x, y, 20, 0, 2 * Math.PI);
    rx.fillStyle = farbe || '#ffffff';
    rx.fill();
    rx.lineWidth = 6;
    rx.strokeStyle = '#fff';
    rx.stroke();
    rx.lineWidth = 2;
    rx.strokeStyle = '#000';
    rx.stroke();
    regler.value = Math.round(hell * 100);
    regler.style.background = `linear-gradient(90deg, #000, ${hex(zuRgb(ton, satt, 1))})`;
    zeigeMuster();
  }
  // Kleine Vorschau in der gewählten Schrift und Farbe
  function zeigeMuster() {
    muster.textContent = FELDER.map((f) => felder[f.id]?.value.trim()).find(Boolean) || 'Ihr Text';
    muster.style.fontFamily = `"${familie}", system-ui, sans-serif`;
    muster.style.color = farbe || '#ffffff';
    muster.style.background = farbe && hell < 0.45 ? '#e9ebf0' : '#10121a';
  }
  const ausRad = (ev) => {
    const q = rad.getBoundingClientRect();
    const x = ((ev.clientX - q.left) / q.width) * 320 - 160;
    const y = ((ev.clientY - q.top) / q.height) * 320 - 160;
    if (hell < 0.2) hell = 1; // war schwarz: sonst sähe man die neue Farbe nicht
    ton = (Math.atan2(y, x) / (2 * Math.PI) + 1) % 1;
    satt = Math.min(1, Math.hypot(x, y) / RADIUS);
    if (satt < 0.07) satt = 0; // Mitte = genau weiss
    farbe = hex(zuRgb(ton, satt, hell));
    male();
  };
  let zieht = false;
  rad.addEventListener('pointerdown', (ev) => { if (regler.disabled) return; ev.preventDefault(); zieht = true; rad.setPointerCapture?.(ev.pointerId); ausRad(ev); });
  rad.addEventListener('pointermove', (ev) => { if (zieht) ausRad(ev); });
  for (const e of ['pointerup', 'pointercancel']) rad.addEventListener(e, () => { zieht = false; });
  regler.addEventListener('input', () => { hell = regler.value / 100; farbe = hex(zuRgb(ton, satt, hell)); male(); });
  const mehr = el('details', 'mehr', '', box);
  el('summary', '', 'Mehr: Rand, Schatten, durchsichtig', mehr);
  const ez = el('div', 'formen', '', mehr);
  const effekte = EFFEKTE.map(([w, n]) => knopf(ez, n, w, () => nimmEffekt(w)));
  const dz = el('div', 'formen', '', mehr);
  const decks = DECK.map(([w, n]) => knopf(dz, n, w, () => nimmDeck(w)));
  el('p', 'titel', '2. Text eintippen', box);
  const formen = {};
  for (const f of FELDER) {
    const z = el('div', 'feld', '', box);
    const l = el('label', '', '', z);
    el('span', '', f.name, l);
    const i = (felder[f.id] = el('input', '', '', l));
    Object.assign(i, { type: 'text', maxLength: 40, autocomplete: 'off', placeholder: 'leer = nichts', enterKeyHint: 'done' });
    i.addEventListener('input', zeigeMuster);
    i.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') i.blur(); });
    if (f.zwei) {
      const k = (plus[f.id] = el('button', 'plus', '+ Kleine Zeile darunter', z));
      k.type = 'button';
      const i2 = (zweite[f.id] = el('input', 'klein', '', z));
      Object.assign(i2, { type: 'text', maxLength: 40, autocomplete: 'off', placeholder: 'Kleine Zeile darunter', enterKeyHint: 'done', hidden: true });
      i2.setAttribute('aria-label', `${f.name}: kleine Zeile darunter`);
      i2.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') i2.blur(); });
      k.addEventListener('click', () => { k.hidden = true; i2.hidden = false; i2.focus(); });
    }
    const fo = el('div', 'formen', '', z);
    fo.hidden = f.formen.length < 2;
    formen[f.id] = f.formen.map((x) => knopf(fo, FORM[x], x, () => nimmForm(f.id, x)));
  }
  const ok = el('button', 'primary big', '✓ Aufschrift aufs Shirt setzen', box);
  ok.type = 'button';
  el('p', 'tipp', 'Danach die Schrift auf dem Shirt antippen: Mit Finger oder Maus verschieben, drehen, grösser oder kleiner machen.', box);
  const melde = el('p', 'melde', '', box);
  melde.setAttribute('role', 'status');
  const lies = () => ({ art, farbe, effekt, deck: Number(deck), felder: Object.fromEntries(FELDER.map((f) => [f.id, { text: felder[f.id].value.replace(/\s+/g, ' ').trim(), text2: (zweite[f.id]?.value || '').replace(/\s+/g, ' ').trim(), form: form[f.id] }])) });
  ok.addEventListener('click', () => setzen(lies()));
  let geladen = false;
  return {
    lies,
    melde: (t) => { melde.textContent = t; },
    sperre: (ja) => { for (const x of box.querySelectorAll('button, input')) x.disabled = ja; },
    fuelle(d) {
      if (!geladen) { geladen = true; ARTEN.forEach((a, i) => ladeArt(a.id, false).then((n) => { arten[i].style.fontFamily = `"${n}"`; }, () => {})); }
      for (const f of FELDER) { felder[f.id].value = d.felder[f.id]?.text || ''; if (f.zwei) { const t2 = d.felder[f.id]?.text2 || ''; zweite[f.id].value = t2; zweite[f.id].hidden = !t2; plus[f.id].hidden = !!t2; } nimmForm(f.id, f.formen.includes(d.felder[f.id]?.form) ? d.felder[f.id].form : f.formen[0]); }
      nimmFarbe(d.farbe || '');
      nimmEffekt(EFFEKTE.some((e) => e[0] === d.effekt) ? d.effekt : '');
      if (d.effekt || (d.deck && Number(d.deck) < 1)) mehr.open = true;
      nimmDeck(DECK.some((x) => x[0] === String(d.deck)) ? String(d.deck) : '1');
      nimmArt(ARTEN.some((a) => a.id === d.art) ? d.art : ARTEN[0].id);
    },
  };
}
