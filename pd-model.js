// Welches Modell gestaltet wird: Polo (Standard) oder T-Shirt (?modell=tshirt in der Adresse).
// Beide Modelle nutzen denselben Ablauf; nur Schnitt, Hals (Kragen / Bündchen) und Texte unterscheiden sich.
export const MODELS = {
  polo: {
    id: 'polo',
    name: 'Polo',
    plural: 'Polos',
    full: 'Polo-Shirt',
    file: 'Polo',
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
    pdf: 'T-SHIRT.pdf',
    trimLabel: 'Halsbündchen',
    trimHint: 'Das Halsbündchen ist automatisch in der Grundfarbe. Anders gewünscht? Einfach dazuschreiben, z. B. „schwarzes Bündchen“.',
    describe: 'eingesetzte Ärmel, Rundhals mit Bündchen',
  },
};

export function modelFromUrl() {
  try {
    return new URLSearchParams(globalThis.location?.search || '').get('modell') === 'tshirt' ? 'tshirt' : 'polo';
  } catch {
    return 'polo';
  }
}

export const MODEL_ID = modelFromUrl();
export const MODEL = MODELS[MODEL_ID];

// Texte an das Modell anpassen ("Polo" → "T-Shirt")
export function txt(s, m = MODEL) {
  if (m.id === 'polo' || typeof s !== 'string') return s;
  return s
    .replace(/Polo-Shirts?/g, m.full)
    .replace(/Polos\b/g, m.plural)
    .replace(/Polo/g, m.name)
    .replace(/Kragen und Knopfleiste sind automatisch in der Grundfarbe\.[^<]*?„roter Kragen“\./, m.trimHint)
    .replace(/Kragen (und|&) Knopfleiste/g, m.trimLabel);
}
