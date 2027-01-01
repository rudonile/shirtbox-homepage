// Sperre während des Gestaltens: Ab „Design erstellen“ sind alle Links und Schaltflächen ausserhalb des
// Designers gesperrt (Kopfzeile, Sprache, Modellauswahl, Bestell-Link), denn jeder Seitenwechsel löscht das Design.
// Frei wird alles wieder durch „Bestellen“ oder „Ganz neu starten“ (oder wenn gar kein Design entstanden ist).
// Zurück-Taste: Rückfrage im Browser. Neu laden/Tab schliessen: Warnung des Browsers (iPhone zeigt dort keine).

const ZIEL = 'a[href], .masthead button, .models .model';
let zu = false;
let eintrag = false; // zusätzlicher Verlaufseintrag für die Zurück-Taste
let text = () => '';
let hinweisZeit = 0;

function hinweis() {
  let box = document.getElementById('sperrHinweis');
  if (!box) {
    box = document.createElement('div');
    box.id = 'sperrHinweis';
    box.className = 'sperrHinweis';
    box.setAttribute('role', 'alert');
    document.body.append(box);
  }
  box.textContent = text();
  box.classList.add('da');
  clearTimeout(hinweisZeit);
  hinweisZeit = setTimeout(() => box.classList.remove('da'), 4500);
}

function onClick(e) {
  if (!zu || !e.target.closest?.(ZIEL)) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  hinweis();
}
function onUnload(e) {
  if (!zu) return;
  e.preventDefault();
  e.returnValue = '';
}
function onBack() {
  if (!zu) { eintrag = false; return; }
  if (confirm('Designer verlassen? Ihr Design geht dabei verloren.')) {
    entsperren();
    eintrag = false;
    history.back();
  } else history.pushState({ sbSperre: 1 }, '');
}

export function sperren(hinweisText) {
  text = hinweisText;
  if (zu) return;
  zu = true;
  document.documentElement.classList.add('gesperrt');
  document.querySelectorAll(ZIEL).forEach((el) => {
    if (el.hasAttribute('aria-disabled')) return;
    el.setAttribute('aria-disabled', 'true');
    el.dataset.sperre = '1';
  });
  window.addEventListener('beforeunload', onUnload);
  if (!eintrag) { history.pushState({ sbSperre: 1 }, ''); eintrag = true; }
}

export function entsperren() {
  zu = false;
  document.documentElement.classList.remove('gesperrt');
  document.querySelectorAll('[data-sperre]').forEach((el) => { el.removeAttribute('aria-disabled'); delete el.dataset.sperre; });
  document.getElementById('sperrHinweis')?.classList.remove('da');
  window.removeEventListener('beforeunload', onUnload);
}

document.addEventListener('click', onClick, true);
window.addEventListener('popstate', onBack);
