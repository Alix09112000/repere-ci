/* RepèreMaps — « Continuer avec Google ».
   Le bouton vient de Google et n'est chargé qu'à l'ouverture de l'écran de
   connexion : une simple visite de la carte ne parle jamais à Google. Il rend
   un jeton signé, que notre serveur vérifie. S'il ne charge pas, l'inscription
   par email reste là. Google refuse les fenêtres internes des applications :
   rien n'est montré dans l'application iPhone native. */
const ConnexionGoogle = (() => {
  'use strict';
  const CLIENT = '684213669879-gfms428efke7mf9n9jukoa2t6lvs9f4r.apps.googleusercontent.com';
  const natif = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  let charge = null, pret = false, suite = null;

  function charger() {
    if (charge) return charge;
    charge = new Promise((ok, non) => {
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.async = true;
      s.onload = () => (window.google && google.accounts && google.accounts.id ? ok() : non(new Error('Google')));
      s.onerror = () => non(new Error('Google'));
      document.head.appendChild(s);
    }).catch((e) => { charge = null; throw e; });
    return charge;
  }
  async function recu(r) {
    const finir = suite;
    if (!r || !r.credential || !finir) return;
    suite = null;
    toast('Connexion…');
    try { await finir(await Api.connexionGoogle(r.credential)); }
    catch (e) { toast(e && e.statut ? e.message : 'Connexion impossible : pas de réseau.'); }
    if (!Compte.connecte()) suite = finir;     // on peut réessayer
  }
  /* Place le bouton en haut du formulaire ; fini(d) reçoit { token, profil, nouveau }. */
  function placer(parent, fini) {
    if (natif || navigator.onLine === false) return;
    const zone = document.createElement('div');
    zone.className = 'repere-google';
    zone.hidden = true;
    zone.innerHTML = '<div class="repere-google-bouton"></div><span class="repere-google-ou">ou avec un email</span>';
    parent.appendChild(zone);
    charger().then(() => {
      if (!zone.isConnected) return;
      suite = fini;
      if (!pret) { google.accounts.id.initialize({ client_id: CLIENT, callback: recu, ux_mode: 'popup' }); pret = true; }
      zone.hidden = false;
      google.accounts.id.renderButton(zone.firstChild, { type: 'standard', theme: 'outline', size: 'large', text: 'continue_with', shape: 'pill',
        locale: 'fr', width: Math.min(400, Math.max(220, Math.floor(zone.clientWidth))) });
    }).catch(() => zone.remove());
  }
  return Object.freeze({ placer });
})();
