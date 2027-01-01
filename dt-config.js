// Einstellungen.
// aiEndpoint: der bestehende KI-Dienst von shirtbox.ch (Cloudflare Worker).
// Er nimmt Anfragen nur von shirtbox.ch an. Lokal (Entwicklung, Tests) läuft
// deshalb automatisch die eingebaute Demo-KI.
const onShirtbox = typeof location !== 'undefined' && /(^|\.)shirtbox\.ch$/.test(location.hostname);

export const CONFIG = {
  aiEndpoint: onShirtbox ? 'https://black-snow-2fdf.r-n.workers.dev' : null,
};
