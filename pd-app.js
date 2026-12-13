import { buildPattern } from './pd-pattern.js?v=11';
import { ADULT_SIZES, KID_SIZES, SIZE_ORDER, KID_D_RATIO } from './pd-sizes.js?v=11';
import { renderPiece, layoutPieces } from './pd-render.js?v=11';
import { generateDesign, changeDesign } from './pd-ai.js?v=11';

const $ = (id) => document.getElementById(id);
const state = { design: null, prompt: '', previewSize: 'M', viewer: null, busy: false };
window.__polo = { state, ready: false };

// ---------- Grössen ----------
function buildSizeInputs() {
  const box = $('sizes');
  const sel = $('previewSize');
  const add = (title, sizes) => {
    const g = document.createElement('div');
    g.className = 'group';
    g.textContent = title;
    box.append(g);
    for (const k of Object.keys(sizes)) {
      const l = document.createElement('label');
      l.innerHTML = `<span>${k.replace('Kind ', 'Kind ')}</span>`;
      const inp = document.createElement('input');
      inp.type = 'number';
      inp.min = '0';
      inp.max = '999';
      inp.value = '0';
      inp.dataset.size = k;
      inp.setAttribute('aria-label', `Anzahl Grösse ${k}`);
      l.append(inp);
      box.append(l);
    }
  };
  add('Erwachsene', ADULT_SIZES);
  add('Kinder', KID_SIZES);
  for (const k of SIZE_ORDER) sel.add(new Option(k, k, k === 'M', k === 'M'));
  $('kidNote').textContent = `Kindergrössen: nur Näherung – aus dem Erwachsenenschnitt M abgeleitet, Ärmelöffnung D geschätzt (${KID_D_RATIO} × Ärmellänge). Vor der Produktion Kinderschnitt beim Hersteller anfragen.`;
  box.addEventListener('input', updateButtons);
}

function quantities() {
  const q = {};
  for (const inp of document.querySelectorAll('#sizes input')) {
    const v = Math.max(0, Math.floor(Number(inp.value) || 0));
    if (v > 0) q[inp.dataset.size] = v;
  }
  return q;
}

function updateButtons() {
  $('view3d').disabled = !state.design || state.busy;
  $('export').disabled = !state.design || state.busy || !Object.keys(quantities()).length;
  $('export').title = state.design && !Object.keys(quantities()).length ? 'Bitte zuerst Anzahl je Grösse eintragen' : '';
}

// ---------- Schnittmuster-Vorschau ----------
const PLACEHOLDER = { source: 'empty', background: '#f4f4f4', trim: null, layers: {} };

function drawPattern() {
  const pattern = buildPattern(state.previewSize);
  const lay = layoutPieces(pattern);
  const c = $('patternCanvas');
  const cssW = c.parentElement.clientWidth || 900;
  const pxPerMm = Math.min(2.5, (cssW * (window.devicePixelRatio || 1)) / lay.width);
  const pad = 20 * pxPerMm;
  c.width = Math.ceil(lay.width * pxPerMm + 2 * pad);
  c.height = Math.ceil(lay.height * pxPerMm + 2 * pad);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, c.width, c.height);
  for (const it of lay.items) {
    renderPiece(ctx, it.piece, state.design || PLACEHOLDER, {
      pxPerMm,
      mode: 'preview',
      offsetX: pad + it.x * pxPerMm,
      offsetY: pad + it.y * pxPerMm,
    });
    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.font = `600 ${Math.max(11, 12 * pxPerMm)}px system-ui, sans-serif`;
    ctx.fillText(it.piece.name, pad + it.x * pxPerMm, pad + it.y * pxPerMm - 8 * pxPerMm);
    ctx.restore();
  }
  const t = pattern.table;
  const origin = state.previewSize === pattern.base ? 'Originalschnitt des Herstellers' : `aus Grösse ${pattern.base} des Herstellers abgestuft`;
  $('measureInfo').textContent =
    `Grösse ${state.previewSize} (${origin}): Länge A ${t.A} cm · halbe Brust B ${t.B} cm · Ärmel C ${t.C} cm · Ärmelöffnung D ${t.D} cm${t.estimatedD ? ' (geschätzt)' : ''}` +
    ' · Linie = Schnittlinie inkl. 1 cm Nahtzugabe.';
}

// ---------- Design erstellen ----------
function setStatus(text, error = false) {
  const s = $('status');
  s.textContent = text;
  s.classList.toggle('error', error);
}

async function onGenerate() {
  const prompt = $('prompt').value.trim();
  const file = $('logo').files[0] || null;
  if (!prompt && !file) {
    setStatus('Bitte beschreiben Sie zuerst Ihre Idee.', true);
    return;
  }
  state.busy = true;
  updateButtons();
  $('generate').disabled = true;
  $('change').disabled = true;
  setStatus('Die KI gestaltet Ihr Polo …');
  try {
    state.design = await generateDesign({ prompt, imageFile: file, onStep: (t) => setStatus(t) });
    state.prompt = prompt;
    drawPattern();
    setStatus(
      state.design.source === 'demo'
        ? 'Fertig! (Demo-KI – nur auf shirtbox.ch ist die echte KI aktiv)'
        : 'Fertig! Etwas anders? Schreiben Sie oben nur die Änderung hin und klicken Sie auf „Nur das ändern“.',
    );
  } catch (e) {
    console.error(e);
    setStatus(`Das hat nicht geklappt: ${e.message}`, true);
  } finally {
    state.busy = false;
    $('generate').disabled = false;
    $('change').disabled = false;
    $('change').hidden = !state.design;
    updateButtons();
  }
}

async function onChange() {
  const change = $('prompt').value.trim();
  if (!state.design) return onGenerate();
  if (!change || change === state.prompt) {
    setStatus('Bitte oben nur die gewünschte Änderung hinschreiben, z. B. „Löwe grösser, Schrift in Gold“.', true);
    return;
  }
  state.busy = true;
  updateButtons();
  $('generate').disabled = true;
  $('change').disabled = true;
  setStatus('Die KI ändert Ihr Polo …');
  try {
    const fullPrompt = `${state.prompt}\n${change}`;
    state.design = await changeDesign({ design: state.design, change, fullPrompt, imageFile: $('logo').files[0] || null, onStep: (t) => setStatus(t) });
    state.prompt = fullPrompt;
    drawPattern();
    setStatus('Geändert! Weitere Änderung? Einfach wieder hinschreiben und „Nur das ändern“ klicken.');
  } catch (e) {
    console.error(e);
    setStatus(`Das hat nicht geklappt: ${e.message}`, true);
  } finally {
    state.busy = false;
    $('generate').disabled = false;
    $('change').disabled = false;
    updateButtons();
  }
}

// ---------- Sprache ----------
function setupMic() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const btn = $('mic');
  if (!SR) {
    btn.disabled = true;
    btn.title = 'Spracheingabe wird von diesem Browser nicht unterstützt (Chrome/Edge verwenden).';
    return;
  }
  let rec = null;
  btn.addEventListener('click', () => {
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
      $('prompt').value = base + t;
    };
    rec.onend = () => {
      rec = null;
      btn.classList.remove('mic-on');
      btn.textContent = '🎤 Sprechen';
    };
    rec.onerror = (e) => setStatus(`Spracheingabe: ${e.error}`, true);
    rec.start();
    btn.classList.add('mic-on');
    btn.textContent = '⏹ Stopp';
  });
}

// ---------- 3D ----------
async function open3d() {
  $('modal3d').hidden = false;
  const { openViewer } = await import('./pd-viewer3d.js?v=11');
  state.viewer?.dispose();
  state.viewer = openViewer($('viewer'), buildPattern(state.previewSize), state.design);
  window.__polo.viewerOpen = true;
}
function close3d() {
  state.viewer?.dispose();
  state.viewer = null;
  $('modal3d').hidden = true;
  window.__polo.viewerOpen = false;
}

// ---------- Export ----------
async function onExport() {
  const q = quantities();
  state.busy = true;
  updateButtons();
  const prog = $('progress');
  prog.hidden = false;
  try {
    const { exportOrder } = await import('./pd-export.js?v=11');
    const blob = await exportOrder({
      design: state.design,
      quantities: q,
      prompt: state.prompt,
      onProgress: ({ done, total, text }) => {
        prog.value = done / total;
        setStatus(`Dateien werden erstellt (300 dpi): ${text}`);
      },
    });
    window.__polo.lastExport = blob;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `shirtbox_polo_${new Date().toISOString().slice(0, 10)}.zip`;
    document.body.append(a);
    a.click();
    setTimeout(() => {
      a.remove();
      URL.revokeObjectURL(a.href);
    }, 120000);
    setStatus('Produktionsdateien erstellt ✔');
  } catch (e) {
    console.error(e);
    setStatus(`Export fehlgeschlagen: ${e.message}`, true);
  } finally {
    prog.hidden = true;
    state.busy = false;
    updateButtons();
  }
}

// ---------- Start ----------
buildSizeInputs();
setupMic();
$('generate').addEventListener('click', onGenerate);
$('change').addEventListener('click', onChange);
$('logo').addEventListener('change', () => ($('logoName').textContent = $('logo').files[0]?.name || ''));
$('previewSize').addEventListener('change', (e) => {
  state.previewSize = e.target.value;
  drawPattern();
});
$('view3d').addEventListener('click', open3d);
$('close3d').addEventListener('click', close3d);
$('modal3d').addEventListener('click', (e) => e.target.id === 'modal3d' && close3d());
document.addEventListener('keydown', (e) => e.key === 'Escape' && !$('modal3d').hidden && close3d());
for (const b of document.querySelectorAll('[data-view]')) b.addEventListener('click', () => state.viewer?.setView(b.dataset.view));
$('rotate').addEventListener('click', () => state.viewer?.toggleRotate());
$('export').addEventListener('click', onExport);
window.addEventListener('resize', () => drawPattern());
drawPattern();
updateButtons();
window.__polo.ready = true;
