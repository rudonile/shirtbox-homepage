// Alte Seite „Designen Sie Ihr T-Shirt“ (designhilfe.html):
// - Ohne Zusatz in der Adresse → neue Seite „Shirt gestalten“ (polo-designer.html, mit Modellauswahl).
// - ?modell=tshirt (vom neuen Designer) → hier bleiben und T-Shirt vorwählen.
// - ?weiterbearbeiten=… (aus der Bestellung) → hier bleiben wie bisher.
// - Wer hier „Polo-Shirt“ wählt, kommt in den Polo-Designer.
(() => {
  const q = new URLSearchParams(location.search);
  if (!location.search && !location.hash) { location.replace('polo-designer.html'); return; }
  window.addEventListener('click', e => {
    const button = e.target.closest && e.target.closest('#studio-models [data-model="polo"]');
    if (!button) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    location.href = 'polo-designer.html';
  }, true);
  if (q.get('modell') === 'tshirt') {
    window.addEventListener('load', () => {
      const b = document.querySelector('#studio-models [data-model="tshirt"]');
      if (b && b.getAttribute('aria-pressed') !== 'true') b.click();
    });
  }
})();
