// KI-Anbindung.
//
// 1) Echte KI: Ist in config.js ein aiEndpoint gesetzt, wird die Idee dorthin
//    geschickt (POST, multipart: prompt, model="polo", optional image).
//    Erwartete Antwort (JSON):
//    {
//      "background": "#1d3557",            // Grundfarbe aller Teile
//      "trim": "#1d3557" | null,           // Kragen & Knopfleiste (null = Grundfarbe)
//      "layers": {                         // Bild-URLs je Zone, beliebige Auflösung
//        "front": "https://…", "back": "https://…", "sleeve": "https://…",
//        "collar": null, "placket": null   // nur wenn der Kunde es ausdrücklich will
//      }
//    }
//    Die Bilder werden auf die jeweilige Druckfläche skaliert (füllend).
//
// 2) Demo-KI (ohne Server): erzeugt aus dem Text ein Vektor-Design
//    (Farben, Muster, Teamname, Nummer, hochgeladenes Logo). Vektoren sind in
//    jeder Auflösung gestochen scharf.

import { CONFIG } from './pd-config.js?v=39';
import { txt } from './pd-model.js?v=39';

export const COLORS = {
  rot: '#d0141e', dunkelrot: '#7f0000', bordeaux: '#6d1a36', weinrot: '#6d1a36',
  blau: '#1565c0', dunkelblau: '#0d2c6b', marine: '#0b1f4b', navy: '#0b1f4b', hellblau: '#64b5f6', himmelblau: '#64b5f6',
  grün: '#2e7d32', gruen: '#2e7d32', dunkelgrün: '#1b5e20', hellgrün: '#8bc34a', neongrün: '#39ff14', oliv: '#556b2f',
  gelb: '#fdd835', gold: '#c9a227', orange: '#f57c00', lila: '#6a1b9a', violett: '#6a1b9a', pink: '#e91e63', rosa: '#f48fb1',
  schwarz: '#111111', weiss: '#ffffff', weiß: '#ffffff', grau: '#757575', silber: '#b0b7bf', anthrazit: '#2f3337',
  hellgrau: '#c9ced4', dunkelgrau: '#4a4f55', hellrosa: '#f8c8dc', dunkelbraun: '#4e342e', hellbraun: '#a1887f', neongelb: '#e6ff00', neonpink: '#ff2fa0', neonorange: '#ff6a00',
  mint: '#98e2c6', creme: '#f3ead7', petrol: '#005f6b', königsblau: '#1f3fbf', koenigsblau: '#1f3fbf', smaragd: '#047857', olive: '#556b2f', khaki: '#8a7f55', magenta: '#d5006d', cyan: '#00bcd4', dunkelorange: '#d35400', dunkellila: '#3f0f63', flieder: '#c8a2c8', kupfer: '#b5713a', bronze: '#8c6239',
  türkis: '#00acc1', tuerkis: '#00acc1', braun: '#6d4c41', beige: '#e8d9b5',
};

const MOTIFS = [
  ['stripes', /streif|stripe|linie/],
  ['waves', /well|wave|wasser|meer/],
  ['flames', /flamm|feuer|fire|hitze/],
  ['camo', /tarn|camo|military|militär/],
  ['dots', /punkt|dots|tupf/],
  ['checks', /karo|kariert|schach|check/],
  ['bolts', /blitz|bolt|energie|strom/],
  ['mountains', /berg|alpen|gipfel|mountain|schweiz/],
  ['darts', /dart|zielscheibe|bullseye/],
];

function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return h >>> 0;
}
function rng(seed) {
  let s = seed || 1;
  return () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) ^ Math.imul(s ^ (s >>> 13), 3266489909)) >>> 0) / 4294967296;
}

function luminance(hex) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrastOn = (hex) => (luminance(hex) > 0.4 ? '#111111' : '#ffffff');

export function parseIdea(prompt) {
  const text = (prompt || '').toLowerCase();
  const words = text.split(/[^a-zäöüß]+/).filter(Boolean);
  const colorOf = (w) => Object.entries(COLORS).find(([k]) => w === k || w.startsWith(k))?.[1];
  // "Kragen (und Knopfleiste) in weiss" -> eigene Farbe für Kragen & Knopfleiste
  let trim = null;
  const trimIdx = new Set();
  words.forEach((w, i) => {
    if (/^(kragen|stehkragen|knopfleiste|reissverschluss|reißverschluss|halsbündchen|bündchen|buendchen)/.test(w)) {
      // "roter Kragen" / "Kragen und Knopfleiste in Rot" / "Kragen rot"
      let found = false;
      for (const j of [i - 1, i - 2]) {
        if (j < 0) break;
        const c = colorOf(words[j]);
        if (c) {
          trim = c;
          trimIdx.add(j);
          found = true;
          break;
        }
        if (!/^(und|den|die|der|einen|ein|eine)$/.test(words[j])) break;
      }
      if (/^grundfarbe/.test(words[i + 1] || '') || /^grundfarbe/.test(words[i + 2] || '') || /^grundfarbe/.test(words[i + 3] || '')) {
        trim = null;
        return;
      }
      if (found) return;
      for (let j = i + 1; j <= i + 4 && j < words.length; j++) {
        const c = colorOf(words[j]);
        if (c) {
          // "Kragen und schwarze Streifen": gebeugte Farbe vor einem anderen Hauptwort gehört nicht zum Kragen
          if (!(words[j] in COLORS) && words[j + 1] && !/^(kragen|stehkragen|knopfleiste|reissverschluss|reißverschluss|halsbündchen|bündchen|buendchen)/.test(words[j + 1])) break;
          trim = c;
          trimIdx.add(j);
          break;
        }
      }
    }
  });
  const colors = [];
  for (const [i, w] of words.entries()) {
    if (trimIdx.has(i)) continue;
    for (const [k, v] of Object.entries(COLORS)) {
      if ((w === k || w.startsWith(k)) && !colors.includes(v)) colors.push(v);
    }
  }
  const motif = (MOTIFS.find(([, re]) => re.test(text)) || ['swoosh'])[0];
  const quoted = (prompt || '').match(/["„“«»']([^"„“«»']{1,30})["„“«»']/);
  const teamMatch = (prompt || '').match(/\b(?:team|club|verein|mannschaft|name)\s*[:=]?\s*([A-ZÄÖÜ0-9][\wÄÖÜäöüß .&-]{1,24})/i);
  const name = quoted ? quoted[1].trim() : teamMatch ? teamMatch[1].trim() : '';
  const num = (prompt || '').match(/(?:nummer|nr\.?|number|#)\s*(\d{1,3})\b/i);
  return { colors, trim, motif, name, number: num ? num[1] : '' };
}

// ---------- Vektor-Muster ----------
function motifDraw(motif, pal, rand) {
  const [c1, c2, c3] = pal;
  return (ctx, box) => {
    const { minX: x0, minY: y0, w, h } = box;
    ctx.save();
    switch (motif) {
      case 'stripes': {
        ctx.translate(x0 + w / 2, y0 + h / 2);
        ctx.rotate(-Math.PI / 6);
        const d = Math.hypot(w, h);
        for (let i = -d; i < d; i += 70) {
          ctx.fillStyle = c2;
          ctx.fillRect(i, -d, 26, 2 * d);
          ctx.fillStyle = c3;
          ctx.fillRect(i + 34, -d, 8, 2 * d);
        }
        break;
      }
      case 'waves': {
        for (let k = 0; k < 9; k++) {
          ctx.beginPath();
          const yy = y0 + h * 0.25 + k * 45;
          ctx.moveTo(x0 - 10, yy);
          for (let x = x0 - 10; x <= x0 + w + 10; x += 5) ctx.lineTo(x, yy + Math.sin((x + k * 40) / 55) * 18);
          ctx.lineTo(x0 + w + 10, y0 + h + 10);
          ctx.lineTo(x0 - 10, y0 + h + 10);
          ctx.closePath();
          ctx.fillStyle = k % 2 ? c2 : c3;
          ctx.globalAlpha = 0.35;
          ctx.fill();
        }
        break;
      }
      case 'flames': {
        const g = ctx.createLinearGradient(0, y0 + h, 0, y0 + h * 0.3);
        g.addColorStop(0, c2);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        for (let i = 0; i < 18; i++) {
          const cx = x0 + rand() * w;
          const fh = h * (0.25 + rand() * 0.45);
          const fw = 40 + rand() * 90;
          ctx.beginPath();
          ctx.moveTo(cx - fw, y0 + h + 10);
          ctx.bezierCurveTo(cx - fw, y0 + h - fh * 0.5, cx + fw * 0.4, y0 + h - fh * 0.6, cx, y0 + h - fh);
          ctx.bezierCurveTo(cx + fw * 0.2, y0 + h - fh * 0.5, cx + fw, y0 + h - fh * 0.4, cx + fw, y0 + h + 10);
          ctx.closePath();
          ctx.fillStyle = i % 3 ? g : c3;
          ctx.globalAlpha = i % 3 ? 0.8 : 0.5;
          ctx.fill();
        }
        break;
      }
      case 'camo': {
        for (let i = 0; i < (w * h) / 2500; i++) {
          const cx = x0 + rand() * w;
          const cy = y0 + rand() * h;
          const r = 25 + rand() * 45;
          ctx.beginPath();
          for (let a = 0; a < Math.PI * 2; a += Math.PI / 6) {
            const rr = r * (0.6 + rand() * 0.6);
            ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * 0.7);
          }
          ctx.closePath();
          ctx.fillStyle = [c2, c3, '#00000033'][i % 3];
          ctx.fill();
        }
        break;
      }
      case 'dots': {
        ctx.fillStyle = c2;
        for (let y = y0; y < y0 + h + 30; y += 36)
          for (let x = x0 + ((y / 36) % 2) * 18; x < x0 + w + 30; x += 36) {
            ctx.beginPath();
            ctx.arc(x, y, 8, 0, Math.PI * 2);
            ctx.fill();
          }
        break;
      }
      case 'checks': {
        for (let y = y0, r = 0; y < y0 + h; y += 50, r++)
          for (let x = x0, c = 0; x < x0 + w; x += 50, c++) {
            if ((r + c) % 2) {
              ctx.fillStyle = c2;
              ctx.fillRect(x, y, 50, 50);
            }
          }
        break;
      }
      case 'bolts': {
        for (let i = 0; i < 7; i++) {
          let x = x0 + rand() * w;
          let y = y0 - 10;
          ctx.beginPath();
          ctx.moveTo(x, y);
          while (y < y0 + h) {
            x += (rand() - 0.5) * 70;
            y += 30 + rand() * 40;
            ctx.lineTo(x, y);
          }
          ctx.strokeStyle = i % 2 ? c2 : c3;
          ctx.lineWidth = 4 + rand() * 6;
          ctx.lineJoin = 'miter';
          ctx.stroke();
        }
        break;
      }
      case 'mountains': {
        for (let k = 0; k < 3; k++) {
          ctx.beginPath();
          const base = y0 + h * (0.55 + k * 0.15);
          ctx.moveTo(x0 - 10, y0 + h + 10);
          let x = x0 - 10;
          ctx.lineTo(x, base);
          while (x < x0 + w + 10) {
            x += 60 + rand() * 90;
            ctx.lineTo(x, base - 40 - rand() * 160);
            x += 60 + rand() * 90;
            ctx.lineTo(x, base);
          }
          ctx.lineTo(x0 + w + 10, y0 + h + 10);
          ctx.closePath();
          ctx.fillStyle = [c3, c2, '#00000055'][k];
          ctx.fill();
        }
        break;
      }
      case 'darts': {
        const cx = x0 + w / 2;
        const cy = y0 + h * 0.55;
        for (let r = Math.max(w, h); r > 10; r -= 45) {
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.fillStyle = Math.round(r / 45) % 2 ? c2 : c3;
          ctx.globalAlpha = 0.55;
          ctx.fill();
        }
        break;
      }
      default: {
        // Dynamische Schwünge
        for (let i = 0; i < 5; i++) {
          ctx.beginPath();
          const yy = y0 + h * (0.2 + i * 0.17);
          ctx.moveTo(x0 - 20, yy + 80);
          ctx.bezierCurveTo(x0 + w * 0.3, yy - 60, x0 + w * 0.6, yy + 120, x0 + w + 20, yy - 30);
          ctx.lineTo(x0 + w + 20, yy + 10 + i * 6);
          ctx.bezierCurveTo(x0 + w * 0.6, yy + 150, x0 + w * 0.3, yy - 20, x0 - 20, yy + 120);
          ctx.closePath();
          ctx.fillStyle = i % 2 ? c2 : c3;
          ctx.globalAlpha = 0.75;
          ctx.fill();
        }
      }
    }
    ctx.restore();
  };
}

function textDraw(text, color, { relY, maxRelW, heightMm }) {
  return (ctx, box) => {
    if (!text) return;
    ctx.save();
    const cx = box.minX + box.w / 2;
    const cy = box.minY + box.h * relY;
    let fs = heightMm;
    ctx.font = `900 ${fs}px "Arial Black", Arial, sans-serif`;
    const tw = ctx.measureText(text).width;
    if (tw > box.w * maxRelW) fs *= (box.w * maxRelW) / tw;
    ctx.font = `900 ${fs}px "Arial Black", Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = fs * 0.08;
    ctx.strokeStyle = contrastOn(color);
    ctx.strokeText(text, cx, cy);
    ctx.fillStyle = color;
    ctx.fillText(text, cx, cy);
    ctx.restore();
  };
}

function imageDraw(img, mode = 'cover', place = null) {
  return (ctx, box, piece) => {
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    if (place) {
      const p = place(box, piece);
      const s = p.w / iw;
      ctx.drawImage(img, p.x - p.w / 2, p.y - (ih * s) / 2, p.w, ih * s);
    } else {
      const s = mode === 'cover' ? Math.max(box.w / iw, box.h / ih) : Math.min(box.w / iw, box.h / ih);
      ctx.drawImage(img, box.minX + (box.w - iw * s) / 2, box.minY + (box.h - ih * s) / 2, iw * s, ih * s);
    }
    ctx.restore();
  };
}

const combine = (...fns) => ({ draw: (ctx, box, piece) => fns.filter(Boolean).forEach((f) => f(ctx, box, piece)) });

export function demoDesign(prompt, logoImg = null) {
  const idea = parseIdea(prompt);
  const rand = rng(hash(prompt || 'shirtbox'));
  const defaults = ['#0d2c6b', '#f57c00', '#ffffff'];
  const pal = [...idea.colors, ...defaults.filter((c) => !idea.colors.includes(c))].slice(0, 3);
  const [bg] = pal;
  const pattern = motifDraw(idea.motif, pal, rand);
  const accent = pal[1];
  // Logo auf der linken Brust (vom Träger aus) = rechts auf dem Vorderteil
  const chestLogo = logoImg
    ? imageDraw(logoImg, 'contain', (box, piece) => {
        const w = Math.min(95, box.w * 0.18);
        const ad = piece?.measures?.under ? piece.measures.under[1][1] : 300;
        return { x: box.w * 0.22, y: ad * 0.72, w };
      })
    : null;
  return {
    source: 'demo',
    idea,
    background: bg,
    trim: idea.trim, // null = Kragen & Knopfleiste in Grundfarbe
    layers: {
      front: combine(pattern, chestLogo),
      back: combine(
        pattern,
        textDraw(idea.name, accent === bg ? contrastOn(bg) : accent, { relY: 0.3, maxRelW: 0.6, heightMm: 65 }),
        textDraw(idea.number, contrastOn(bg), { relY: 0.58, maxRelW: 0.5, heightMm: 230 }),
      ),
      sleeve: combine(pattern),
      collar: null,
      placket: null,
    },
  };
}

function loadImage(src) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => res(img);
    img.onerror = () => rej(new Error(`Bild konnte nicht geladen werden: ${src}`));
    img.src = src;
  });
}

export function fileToImage(file) {
  return loadImage(URL.createObjectURL(file));
}

// Neues Design: echte KI auf shirtbox.ch, sonst Demo-KI
export async function generateDesign({ prompt, imageFile, size, onStep }) {
  const logo = imageFile ? await fileToImage(imageFile) : null;
  if (!CONFIG.aiEndpoint) return demoDesign(prompt, logo);
  const { aiNewDesign } = await import('./pd-ai-real.js?v=39');
  return aiNewDesign({ prompt: prompt || txt('Gestalte das Polo aus dem mitgeschickten Foto: das Motiv des Fotos gross auf der Vorderseite, Farben passend zum Foto.'), logoImg: logo, size, onStep });
}

// Änderung: nur das Gewünschte ändern (echte KI), Demo-KI erstellt neu
export async function changeDesign({ design, change, fullPrompt, imageFile, size, onStep }) {
  if (design?.source !== 'ai') return generateDesign({ prompt: fullPrompt, imageFile, onStep });
  const { aiChangeDesign } = await import('./pd-ai-real.js?v=39');
  return aiChangeDesign({ design, change, size, onStep });
}
