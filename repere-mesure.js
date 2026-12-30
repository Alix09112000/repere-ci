/* RepèreMaps — combien de personnes viennent, et grâce à qui.

   Un partenaire reçoit un lien « reperemaps.com/?de=son-nom ». L'appli compte
   alors : une visite par jour et par téléphone, les nouveaux, les repères
   commencés, créés et les liens envoyés. Seuls le genre et le nom du partenaire partent :
   ni identifiant, ni position. Le nom est gardé 30 jours sur le téléphone. */
const Mesure = (() => {
  'use strict';
  const CLE = 'rc_mesure', DUREE = 30 * 86400000;
  const lire = () => { try { return JSON.parse(localStorage.getItem(CLE)) || {}; } catch (e) { return {}; } };
  const ecrire = (v) => { try { localStorage.setItem(CLE, JSON.stringify(v)); return true; } catch (e) { return false; } };
  const propre = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 30);
  // Ni banc d'essai, ni simulation : on ne compte que de vraies visites.
  // « ?simulation=1 » se lit aussi dans l'adresse : ce fichier est lu avant celui de la simulation.
  const permis = () => {
    try { return window.REPERE_MESURE_TEST || (!/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && !/[?&]simulation=1(&|$)/.test(location.search) && localStorage.getItem('repere-simulation') !== '1'); }
    catch (e) { return false; }
  };
  function compter(genre) {
    if (!permis() || navigator.onLine === false) return Promise.resolve(false);
    const m = lire();
    const origine = m.de && Date.now() - m.depuis < DUREE ? m.de : null;
    /* La clé publique de l'appli seulement : jamais Api.entetes(), qui joindrait le
       jeton de connexion et dirait au serveur QUI est compté. */
    return fetch(API + '/mesure', { method: 'POST', keepalive: true, credentials: 'omit',
      headers: { 'Content-Type': 'application/json', 'X-API-Key': CLE_PUBLIQUE },
      body: JSON.stringify({ genre, origine }) }).then((r) => r.ok).catch(() => false);
  }
  /* Une seule fois par jour et par téléphone : des personnes, pas des appuis. */
  function compterDuJour(genre) {
    const jour = new Date().toISOString().slice(0, 10), m = lire();
    if (m[genre] === jour || !permis() || !ecrire(Object.assign(m, { [genre]: jour }))) return;
    compter(genre);
  }
  /* Ouverte depuis l'icône de l'écran d'accueil : l'appli est installée. Compté une
     seule fois par appareil ; en cas d'échec, un nouvel essai par jour au plus. */
  async function installee() {
    if (window.Capacitor || !(matchMedia('(display-mode: standalone)').matches || navigator.standalone === true)) return;
    const jour = new Date().toISOString().slice(0, 10), m = lire();
    if (m.inst === 'oui' || m.inst === jour || !permis() || !ecrire(Object.assign(m, { inst: jour }))) return;
    const ua = navigator.userAgent;
    // Un iPad récent se présente comme un Mac : l'écran tactile le trahit.
    const ou = /android/i.test(ua) ? 'android' : /iphone|ipad|ipod/i.test(ua) || (/mac/i.test(ua) && navigator.maxTouchPoints > 1) ? 'ios' : 'ordi';
    if (await compter('inst-' + ou)) ecrire(Object.assign(lire(), { inst: 'oui' }));
  }
  async function ouvrir() {
    const q = new URLSearchParams(location.search), de = propre(q.get('de'));
    const m = lire();
    if (de) {
      m.de = de; m.depuis = Date.now();
      ecrire(m);
      // L'adresse redevient propre : partagée plus loin, elle ne compte plus pour lui.
      q.delete('de');
      history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash);
    }
    const jour = new Date().toISOString().slice(0, 10);
    if (m.jour === jour) return;
    const nouveau = !m.jour;
    if (!permis() || !ecrire(Object.assign(m, { jour }))) return;   // sans mémoire, on compterait chaque ouverture
    if (!await compter('visite')) { ecrire(Object.assign(lire(), { jour: nouveau ? undefined : '-' })); return; }
    if (nouveau) compter('nouveau');
  }
  ouvrir().then(installee);
  return Object.freeze({ compter, compterDuJour, permis });
})();
