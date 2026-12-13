// Alte Seite „Designen Sie Ihr T-Shirt“ (designhilfe.html):
// Polo und T-Shirt werden jetzt im neuen Designer gestaltet (polo-designer.html, mit Modellauswahl).
// - Ohne Zusatz in der Adresse → neuer Designer.
// - ?modell=tshirt → neuer Designer mit T-Shirt.
// - ?weiterbearbeiten=… (ältere Bestellungen) → hier bleiben wie bisher.
// - Wer hier „Polo-Shirt“ oder „T-Shirt“ wählt, kommt in den neuen Designer.
(() => {
  const q = new URLSearchParams(location.search);
  if (q.get('modell') === 'tshirt') { location.replace('polo-designer.html?modell=tshirt'); return; }
  if (!location.search && !location.hash) { location.replace('polo-designer.html'); return; }
  window.addEventListener('click', e => {
    const button = e.target.closest && e.target.closest('#studio-models [data-model="polo"], #studio-models [data-model="tshirt"]');
    if (!button) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    location.href = button.dataset.model === 'tshirt' ? 'polo-designer.html?modell=tshirt' : 'polo-designer.html';
  }, true);
})();
