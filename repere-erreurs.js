/* RepèreMaps — journal des erreurs.
   Chargé en premier : quand l'appli plante chez quelqu'un, l'erreur (message,
   fichier, ligne, version, type de navigateur) part à l'API (/erreurs) pour
   qu'on puisse la corriger. Jamais de position, de recherche ni d'identifiant.
   Au plus 8 envois par visite, et chaque erreur une seule fois. */
(() => {
  'use strict';
  const MAX_ENVOIS = 8;
  const API_DEFAUT = 'https://api-production-0a0674ae.up.railway.app';
  const CLE_DEFAUT = 'rc_pub_SY5jcNHPayDaZhaPEIsVUpJJBfG098Qd';
  const vus = new Set();
  let envois = 0;

  function moteur() {
    try {
      if (window.map && window.map._maplibre) return 'maplibre';
      return new URLSearchParams(location.search).get('moteur') || (window.maplibregl ? 'maplibre' : 'leaflet');
    } catch (e) { return null; }
  }

  function envoyer(info) {
    try {
      // Pas d'envoi depuis le banc d'essai local ni en simulation.
      if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && !window.REPERE_ERREURS_TEST) return;
      const cle = [info.message, info.source, info.ligne, info.colonne].join('|');
      if (vus.has(cle) || envois >= MAX_ENVOIS) return;
      vus.add(cle);
      envois++;
      const api = (typeof API !== 'undefined' && API) || API_DEFAUT;
      const pub = (typeof CLE_PUBLIQUE !== 'undefined' && CLE_PUBLIQUE) || CLE_DEFAUT;
      const corps = JSON.stringify({
        message: String(info.message || 'Erreur inconnue').slice(0, 2000),
        source: info.source ? String(info.source).slice(0, 1000) : null,
        ligne: Number.isFinite(info.ligne) ? info.ligne : null,
        colonne: Number.isFinite(info.colonne) ? info.colonne : null,
        pile: info.pile ? String(info.pile).slice(0, 20000) : null,
        version: window.REPERE_VERSION ? String(window.REPERE_VERSION) : null,
        navigateur: navigator.userAgent,
        moteur: moteur(),
        ecran: window.innerWidth + 'x' + window.innerHeight
      });
      fetch(api + '/erreurs', {
        method: 'POST', keepalive: true,
        headers: { 'Content-Type': 'application/json', 'X-API-Key': pub },
        body: corps
      }).catch(() => {});
    } catch (e) { /* le journal ne doit jamais faire planter l'appli */ }
  }

  window.addEventListener('error', (e) => {
    // Erreur de chargement d'une ressource (image, script) : pas un plantage.
    if (!(e instanceof ErrorEvent)) return;
    // Fichier manquant : tout le reste échoue en cascade. Une seule ligne suffit (plus bas).
    if (window.REPERE_INCOMPLET) return;
    const err = e.error;
    envoyer({ message: e.message || (err && err.message), source: e.filename, ligne: e.lineno,
      colonne: e.colno, pile: err && err.stack });
  });

  document.addEventListener('DOMContentLoaded', () => {
    const f = window.REPERE_INCOMPLET;
    if (f) envoyer({ message: 'Fichier non chargé : ' + String(f).split('?')[0].split('/').pop(), source: f });
  });

  window.addEventListener('unhandledrejection', (e) => {
    const r = e.reason;
    // Les annulations volontaires (AbortController) ne sont pas des erreurs.
    if (r && (r.name === 'AbortError' || /abort/i.test(r.message || ''))) return;
    envoyer({ message: 'Promesse rejetée : ' + (r && (r.message || r) || 'inconnue'), pile: r && r.stack });
  });

  // Perte du contexte graphique (carte figée ou noire) : événement non
  // remontant, écouté en phase de capture.
  window.addEventListener('webglcontextlost', () => {
    envoyer({ message: 'Contexte WebGL perdu (carte figée)', source: 'webgl' });
  }, true);

  window.RepereErreurs = Object.freeze({ signaler: envoyer });
})();
