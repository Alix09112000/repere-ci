/* RepèreMaps — ce que seul le téléphone sait faire.

   veille(true) garde l'écran allumé pendant le guidage ; vibrer(genre) donne un
   petit coup aux virages. Dans l'appli iPhone, le module natif « Telephone »
   (ios/App/App/Telephone.swift) s'en charge, et il transmet aussi les raccourcis
   de l'icône (appui long). Ailleurs, on prend ce que le navigateur offre. */
const Appareil = (() => {
  'use strict';
  const cap = window.Capacitor;
  const natif = !!(cap && cap.isNativePlatform && cap.isNativePlatform() && (cap.PluginHeaders || []).some((h) => h.name === 'Telephone'));
  const appeler = (methode, o) => cap.nativePromise('Telephone', methode, o || {}).catch(() => null);
  let voulu = false, verrou = null;

  async function reprendre() {
    if (natif || !voulu || verrou || document.hidden || !('wakeLock' in navigator)) return;
    try {
      const v = await navigator.wakeLock.request('screen');
      if (!voulu) { v.release().catch(() => {}); return; }
      verrou = v;
      // Le navigateur le retire quand on quitte la page : on le redemande au retour.
      v.addEventListener('release', () => { if (verrou === v) verrou = null; });
    } catch (e) { /* batterie faible ou refus : l'écran suit ses réglages */ }
  }
  function veille(actif) {
    voulu = !!actif;
    if (natif) { appeler('veille', { actif: voulu }); return; }
    if (voulu) { reprendre(); return; }
    const v = verrou;
    verrou = null;
    if (v) v.release().catch(() => {});
  }
  document.addEventListener('visibilitychange', reprendre);

  const MOTIFS = { virage: [60], arrivee: [80, 80, 80], succes: [40] };
  function vibrer(genre) {
    if (natif) appeler('vibrer', { genre });
    else if (navigator.vibrate) try { navigator.vibrate(MOTIFS[genre] || [40]); } catch (e) { /* facultatif */ }
  }

  /* faire(nom) : « repere », « signaler » ou « rechercher ». */
  function raccourcis(faire) {
    if (!natif) return;
    const prendre = () => appeler('raccourci').then((d) => { if (d && d.nom) faire(d.nom); });
    cap.addListener('Telephone', 'raccourci', prendre);
    prendre();
  }
  /* Note sur l'App Store : la fenêtre d'Apple, demandée après deux moments réussis
     (arrivé à destination, repère envoyé), au plus tous les 120 jours. Jamais pendant
     un guidage ni par-dessus WhatsApp : on attend le retour. Aucune question avant :
     Apple interdit de n'envoyer vers le magasin que les gens contents. */
  const AVIS = 'rc_avis', REPOS = 120 * 86400000;
  const note = natif && (cap.PluginHeaders || []).some((h) => h.name === 'Telephone' && (h.methods || []).some((m) => m.name === 'avis'));
  let attend = false, minuteur = 0;
  const lireAvis = () => { try { return JSON.parse(localStorage.getItem(AVIS)) || {}; } catch (e) { return {}; } };
  const ecrireAvis = (v) => { try { localStorage.setItem(AVIS, JSON.stringify(v)); return true; } catch (e) { return false; } };
  function demanderAvis() {
    clearTimeout(minuteur);
    minuteur = setTimeout(() => {
      if (!attend || document.hidden || (typeof Nav !== 'undefined' && Nav.actif)) return;
      attend = false;
      // Sans mémoire, la question reviendrait à chaque fois : on ne la pose pas.
      if (ecrireAvis({ n: 0, le: Date.now() })) appeler('avis');
    }, 2500);
  }
  function reussite() {
    if (!note) return;
    const a = lireAvis(), n = (a.n || 0) + 1;
    if (!ecrireAvis({ n, le: a.le || 0 }) || n < 2 || Date.now() - (a.le || 0) < REPOS) return;
    attend = true;
    demanderAvis();
  }
  document.addEventListener('visibilitychange', () => { if (attend && !document.hidden) demanderAvis(); });

  return Object.freeze({ veille, vibrer, raccourcis, reussite, natif });
})();
