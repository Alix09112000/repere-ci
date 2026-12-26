/* Version de l'application et mise à jour automatique.

   Le numéro est le même partout : ici, dans version.json (lu en ligne) et
   dans le nom du cache de sw.js. Pour en changer, une seule commande :
   node scripts/version.cjs (voir ce fichier).

   Dès qu'une nouvelle version est en ligne :
   - à l'ouverture de l'appli ou au retour sur l'onglet, elle se recharge
     toute seule, une seule fois (jamais pendant un guidage) ;
   - sinon, un bandeau propose « Mettre à jour ».
   Fini les « recharge deux fois » : on ne teste plus une ancienne version
   sans le savoir. */
(function () {
  'use strict';
  window.REPERE_VERSION = '119';

  /* Page et fichiers de versions différentes : pendant une mise en ligne, le
     serveur peut donner l'ancienne page avec les nouveaux scripts, et l'appli
     planterait. On s'arrête là et on recharge, le temps qu'il se mette d'accord. */
  const MELANGE = 'repere-melange', script = document.currentScript;
  const attendue = script && script.src ? new URL(script.src).searchParams.get('v') : null;
  try {
    const essais = Number(sessionStorage.getItem(MELANGE)) || 0;
    if (attendue && attendue !== window.REPERE_VERSION && essais < 5) {
      sessionStorage.setItem(MELANGE, String(essais + 1));
      const info = document.createElement('div');
      info.className = 'repere-maj';
      info.setAttribute('role', 'status');
      info.textContent = 'Mise à jour en cours…';
      if (document.body) document.body.appendChild(info);
      setTimeout(() => location.reload(), 1500 * (essais + 1));
      window.stop();
      return;
    }
    if (attendue === window.REPERE_VERSION) sessionStorage.removeItem(MELANGE);
  } catch (e) { /* stockage indisponible : on continue sans recharger */ }

  const CLE = 'repere-maj-tentee';
  let bandeau = null;

  function enGuidage() {
    try { return typeof Nav !== 'undefined' && !!Nav && !!Nav.actif; } catch (e) { return false; }
  }

  function proposer(v) {
    if (bandeau || !document.body) return;
    bandeau = document.createElement('div');
    bandeau.className = 'repere-maj';
    bandeau.setAttribute('role', 'status');
    const texte = document.createElement('span');
    texte.textContent = 'Nouvelle version disponible (v' + v + ')';
    const bouton = document.createElement('button');
    bouton.type = 'button';
    bouton.textContent = 'Mettre à jour';
    bouton.addEventListener('click', () => location.reload());
    bandeau.append(texte, bouton);
    document.body.appendChild(bandeau);
  }

  /* `rechargerSiPossible` : vrai à l'ouverture et au retour sur l'onglet,
     quand personne n'est en train de saisir ou de rouler. */
  async function verifier(rechargerSiPossible) {
    let enLigne = '';
    try {
      const r = await fetch('version.json?t=' + Date.now(), { cache: 'no-store' });
      if (!r.ok) return null;
      enLigne = String((await r.json()).version || '');
    } catch (e) { return null; }
    if (!enLigne || enLigne === window.REPERE_VERSION) return enLigne;
    let dejaTente = null;
    try { dejaTente = sessionStorage.getItem(CLE); } catch (e) { /* stockage indisponible */ }
    // Une seule tentative par version : si le rechargement ne suffit pas
    // (serveur pas encore à jour), on propose au lieu de boucler.
    if (rechargerSiPossible && !enGuidage() && dejaTente !== enLigne) {
      try { sessionStorage.setItem(CLE, enLigne); } catch (e) { /* rien */ }
      location.reload();
      return enLigne;
    }
    proposer(enLigne);
    return enLigne;
  }

  window.RepereVersion = { verifier: verifier, version: () => window.REPERE_VERSION };
  window.addEventListener('load', () => setTimeout(() => verifier(true), 1500));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') verifier(true);
  });
  setInterval(() => verifier(false), 120000);
})();
