// „Aufschrift“ unter dem fertigen Shirt: zuerst Schriftart und Farbe (gelten für alles), dann vier Felder:
// Rücken, Brust vorne, linker und rechter Ärmel. Ganz ohne KI: Das Programm setzt den Text selbst, immer zentriert.
import { ARTEN, ladeArt } from './dt-schriftart.js?v=72';

export const FELDER = [
  { id: 'back', name: 'Rücken', formen: ['rund', 'gerade', 'senkrecht'] },
  { id: 'front', name: 'Brust vorne', formen: ['gerade', 'rund', 'senkrecht'] },
  { id: 'sleeve_l', name: 'Linker Ärmel', formen: ['gerade', 'senkrecht'] },
  { id: 'sleeve_r', name: 'Rechter Ärmel', formen: ['gerade', 'senkrecht'] },
];
const FORM = { rund: 'Halbrund', gerade: 'Waagrecht', senkrecht: 'Senkrecht' };
const FARBEN = [['Automatisch', ''], ['Weiss', '#ffffff'], ['Schwarz', '#101010'], ['Rot', '#d81e1e'], ['Orange', '#ff7a1a'], ['Gelb', '#ffd400'], ['Gold', '#c9a227'], ['Grün', '#1f9d3a'], ['Hellblau', '#3ab4f2'], ['Blau', '#1546c0'], ['Violett', '#7a2fc4'], ['Pink', '#f0409a'], ['Silber', '#b9bec6']];
const el = (tag, klasse, text, eltern) => { const x = document.createElement(tag); if (klasse) x.className = klasse; if (text) x.textContent = text; eltern?.append(x); return x; };

// → { fuelle(daten), sperre(ja), lies() }. setzen(daten) wird beim Antippen des Knopfs gerufen
export function baueAnschrift(box, setzen) {
  let art = ARTEN[0].id;
  let farbe = '';
  const form = {};
  const felder = {};
  const wahl = (knoepfe, wert) => knoepfe.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.wert === wert)));
  const knopf = (eltern, text, wert, tun) => { const b = el('button', '', text, eltern); b.type = 'button'; b.dataset.wert = wert; b.addEventListener('click', tun); return b; };
  const schreibe = () => { for (const f of FELDER) felder[f.id].style.fontFamily = `"${familie}", system-ui, sans-serif`; };
  let familie = '';
  const nimmArt = async (id) => { art = id; wahl(arten, id); try { const n = await ladeArt(id, false); if (art === id) { familie = n; schreibe(); } } catch (e) { console.error(e); } };
  const nimmFarbe = (f) => { farbe = f; wahl(farben, f); };
  const nimmForm = (id, f) => { form[id] = f; wahl(formen[id], f); };

  el('h3', '', 'Aufschrift', box);
  el('p', 'titel', '1. Schriftart wählen', box);
  const az = el('div', 'arten', '', box);
  const arten = ARTEN.map((a) => knopf(az, a.name, a.id, () => nimmArt(a.id)));
  const fz = el('div', 'farben', '', box);
  const farben = FARBEN.map(([name, hex]) => { const b = knopf(fz, hex ? '' : 'Auto', hex, () => nimmFarbe(hex)); if (hex) b.style.background = hex; b.title = name; b.setAttribute('aria-label', `Farbe ${name}`); return b; });
  el('p', 'titel', '2. Text eintippen', box);
  const formen = {};
  for (const f of FELDER) {
    const z = el('div', 'feld', '', box);
    const l = el('label', '', '', z);
    el('span', '', f.name, l);
    const i = (felder[f.id] = el('input', '', '', l));
    Object.assign(i, { type: 'text', maxLength: 40, autocomplete: 'off', placeholder: 'leer = nichts', enterKeyHint: 'done' });
    i.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') i.blur(); });
    const fo = el('div', 'formen', '', z);
    formen[f.id] = f.formen.map((x) => knopf(fo, FORM[x], x, () => nimmForm(f.id, x)));
  }
  const ok = el('button', 'primary big', '✓ Aufschrift aufs Shirt setzen', box);
  ok.type = 'button';
  const melde = el('p', 'melde', '', box);
  melde.setAttribute('role', 'status');
  const lies = () => ({ art, farbe, felder: Object.fromEntries(FELDER.map((f) => [f.id, { text: felder[f.id].value.replace(/\s+/g, ' ').trim(), form: form[f.id] }])) });
  ok.addEventListener('click', () => setzen(lies()));
  let geladen = false;
  return {
    lies,
    melde: (t) => { melde.textContent = t; },
    sperre: (ja) => { for (const x of box.querySelectorAll('button, input')) x.disabled = ja; },
    fuelle(d) {
      if (!geladen) { geladen = true; ARTEN.forEach((a, i) => ladeArt(a.id, false).then((n) => { arten[i].style.fontFamily = `"${n}"`; }, () => {})); }
      for (const f of FELDER) { felder[f.id].value = d.felder[f.id]?.text || ''; nimmForm(f.id, f.formen.includes(d.felder[f.id]?.form) ? d.felder[f.id].form : f.formen[0]); }
      nimmFarbe(d.farbe || '');
      nimmArt(ARTEN.some((a) => a.id === d.art) ? d.art : ARTEN[0].id);
    },
  };
}
