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
  return Object.freeze({ veille, vibrer, raccourcis });
})();
