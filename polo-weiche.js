// Alte Seite „Designen Sie Ihr T-Shirt“ (designhilfe.html):
// Polo und T-Shirt werden jetzt im neuen Designer gestaltet (polo-designer.html, mit Modellauswahl).
// - Ohne Zusatz in der Adresse → neuer Designer.
// - ?modell=tshirt → neuer Designer mit T-Shirt, ?modell=zip → neuer Designer mit Zip-Shirt.
// - ?weiterbearbeiten=… (ältere Bestellungen) → hier bleiben wie bisher.
// - Wer hier „Polo-Shirt“, „T-Shirt“ oder „Zip-Shirt“ wählt, kommt in den neuen Designer.
(() => {
  const q = new URLSearchParams(location.search);
  if (q.get('modell') === 'tshirt' || q.get('modell') === 'zip') { location.replace('polo-designer.html?modell=' + q.get('modell')); return; }
  if (!location.search && !location.hash) { location.replace('polo-designer.html'); return; }
  window.addEventListener('click', e => {
    const button = e.target.closest && e.target.closest('#studio-models [data-model="polo"], #studio-models [data-model="tshirt"], #studio-models [data-model="zip"]');
    if (!button) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    location.href = button.dataset.model === 'polo' ? 'polo-designer.html' : 'polo-designer.html?modell=' + button.dataset.model;
  }, true);
})();
