// Shirt-Gestalter: Wer „Polo-Shirt“ wählt, kommt in den eigenen Polo-Designer
// (Grösse wählen → Design → Bestellen, mit exaktem Herstellerschnitt).
// Läuft vor allen anderen Klick-Behandlungen der Modellauswahl; T-Shirt, Zip und Hoodie bleiben unverändert.
(() => {
  window.addEventListener('click', e => {
    const button = e.target.closest && e.target.closest('#studio-models [data-model="polo"]');
    if (!button) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    location.href = 'polo-designer.html';
  }, true);
})();
