/* RepèreMaps — parler au lieu d'écrire.

   La reconnaissance est celle du téléphone (Safari : Apple, Chrome : Google) :
   nous ne recevons jamais le son, seulement le texte affiché à l'écran. Le
   bouton reste caché là où elle n'existe pas ; le micro du clavier marche
   partout. Dans l'appli iPhone, la page n'y a pas droit : c'est le module
   natif « Dicter » (ios/App/App/Dicter.swift) qui écoute, avec le même
   service d'Apple. RecoNative lui donne la forme de SpeechRecognition. */
const Dicter = (() => {
  'use strict';
  const cap = window.Capacitor;
  const natif = !!(cap && cap.isNativePlatform && cap.isNativePlatform());
  const module = natif && (cap.PluginHeaders || []).some((h) => h.name === 'Dicter');
  class RecoNative {
    start() {
      cap.nativeCallback('Dicter', 'demarrer', { langue: this.lang }, (d, err) => {
        if (err) { this.onerror({ error: 'audio-capture' }); this.onend(); return; }
        if (d && d.texte) this.onresult({ results: [[{ transcript: d.texte }]] });
        if (d && d.fin) { if (d.erreur) this.onerror({ error: d.erreur }); this.onend(); }
      });
    }
    stop() { cap.nativePromise('Dicter', 'arreter', {}).catch(() => {}); }
    abort() { cap.nativePromise('Dicter', 'annuler', {}).catch(() => {}); }
  }
  const Reco = natif ? (module ? RecoNative : null) : window.SpeechRecognition || window.webkitSpeechRecognition;
  const possible = !!Reco;

  /* o.texte(t, fini) reçoit les mots ; o.message(m) dit ce qui ne va pas ;
     o.etat(actif) change l'aspect. */
  function brancher(bouton, o) {
    if (!possible) return;
    bouton.hidden = false;
    let r = null;
    const etat = (actif) => { bouton.setAttribute('aria-pressed', String(actif)); if (o.etat) o.etat(actif); };
    etat(false);
    bouton.addEventListener('click', () => {
      if (r) { r.stop(); return; }
      if (navigator.onLine === false) { o.message('Le micro a besoin du réseau.'); return; }
      let dernier = '', erreur = '';
      const moi = r = new Reco();
      moi.lang = 'fr-FR';
      moi.interimResults = true;
      moi.maxAlternatives = 1;
      moi.onresult = (e) => {
        dernier = Array.from(e.results).map((x) => x[0].transcript).join(' ').replace(/\s+/g, ' ').trim();
        if (dernier) o.texte(dernier, false);
      };
      moi.onerror = (e) => { erreur = e.error || 'inconnue'; };
      moi.onend = () => {
        if (r === moi) r = null;
        etat(false);
        if (dernier && erreur !== 'aborted') { o.texte(dernier, true); return; }
        if (erreur === 'aborted') return;
        if (erreur === 'not-allowed') o.message(natif ? 'Micro refusé. Ouvrez Réglages, puis RepèreMaps.' : 'Micro refusé. Autorisez-le dans les réglages du navigateur.');
        else if (erreur === 'audio-capture') o.message('Micro occupé, par un appel peut-être. Réessayez après.');
        else if (erreur === 'service-not-allowed' || erreur === 'language-not-supported') {
          // Fréquent sur iPhone quand l'appli est sur l'écran d'accueil.
          bouton.hidden = true;
          o.message('Micro indisponible ici. Utilisez celui du clavier.');
        } else if (erreur === 'network') o.message('Réseau trop faible pour le micro.');
        else o.message('Je n’ai rien entendu. Réessayez.');
      };
      try { moi.start(); etat(true); } catch (e) { r = null; o.message('Micro indisponible ici. Utilisez celui du clavier.'); }
    });
    document.addEventListener('visibilitychange', () => { if (document.hidden && r) r.abort(); });
  }
  return Object.freeze({ possible, brancher });
})();
