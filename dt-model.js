// Welches Modell gestaltet wird: Polo (Standard), T-Shirt (?modell=tshirt) oder Zip-Shirt (?modell=zip).
// Alle Modelle nutzen denselben Ablauf; nur Schnitt, Hals (Kragen / Bündchen / Stehkragen) und Texte unterscheiden sich.
// Zip-Shirt = Polo-Schnitt (POLO.pdf: Vorderteil, Rückenteil, Ärmel). Statt Polokragen ein Stehkragen
// (aussen + innen, je 6 cm hoch inkl. 1 cm Naht oben und unten = 4 cm sichtbar), statt Knopfleiste
// ein Reissverschluss vorne in der Mitte (14 cm, in der Stofffarbe, nicht bedruckt).
export const MODELS = {
  polo: {
    id: 'polo',
    name: 'Polo',
    plural: 'Polos',
    full: 'Polo-Shirt',
    file: 'Polo',
    english: 'Polo',
    pdf: 'POLO.pdf',
    trimLabel: 'Kragen und Knopfleiste',
    trimHint: 'Kragen und Knopfleiste sind automatisch in der Grundfarbe. Anders gewünscht? Einfach dazuschreiben, z. B. „roter Kragen“.',
    describe: 'eingesetzte Ärmel, Kragen mit Knopfleiste',
  },
  tshirt: {
    id: 'tshirt',
    name: 'T-Shirt',
    plural: 'T-Shirts',
    full: 'T-Shirt',
    file: 'T-Shirt',
    english: 'T-Shirt',
    pdf: 'T-SHIRT.pdf',
    trimLabel: 'Halsbündchen',
    trimHint: 'Das Halsbündchen ist automatisch in der Grundfarbe. Anders gewünscht? Einfach dazuschreiben, z. B. „schwarzes Bündchen“.',
    describe: 'eingesetzte Ärmel, Rundhals mit Bündchen',
  },
  zip: {
    id: 'zip',
    name: 'Zip-Shirt',
    plural: 'Zip-Shirts',
    full: 'Zip-Shirt',
    file: 'Zip-Shirt',
    english: 'Zip-T-Shirt', // Name auf dem PDF für die Druckerei
    pdf: 'POLO.pdf',
    trimLabel: 'Stehkragen und Reissverschluss',
    trimHint: 'Stehkragen und Reissverschluss sind automatisch in der Grundfarbe. Anders gewünscht? Einfach dazuschreiben, z. B. „roter Stehkragen“.',
    describe: 'eingesetzte Ärmel, Stehkragen mit Reissverschluss vorne in der Mitte',
  },
};

export function modelFromUrl() {
  try {
    const m = new URLSearchParams(globalThis.location?.search || '').get('modell');
    return m === 'tshirt' || m === 'zip' ? m : 'polo';
  } catch {
    return 'polo';
  }
}

export const MODEL_ID = modelFromUrl();
export const MODEL = MODELS[MODEL_ID];

// Texte an das Modell anpassen ("Polo" → "T-Shirt")
export function txt(s, m = MODEL) {
  if (m.id === 'polo' || typeof s !== 'string') return s;
  if (m.id === 'zip') {
    s = s
      .replace(/Kragen und Knopfleiste sind automatisch in der Grundfarbe\.[^<]*?„roter Kragen“\./, m.trimHint)
      .replace(/Kragen (und|&) Knopfleiste/g, m.trimLabel)
      .replace(/Knopfleiste/g, 'Reissverschluss')
      .replace(/(^|[^A-Za-zÄÖÜäöüß])Kragen/g, '$1Stehkragen');
  }
  return s
    .replace(/Polo-Shirts?/g, m.full)
    .replace(/Polos\b/g, m.plural)
    .replace(/Polo/g, m.name)
    .replace(/Kragen und Knopfleiste sind automatisch in der Grundfarbe\.[^<]*?„roter Kragen“\./, m.trimHint)
    .replace(/Kragen (und|&) Knopfleiste/g, m.trimLabel);
}
