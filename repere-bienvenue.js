/* RepèreMaps — première ouverture : une seule question, « Où est votre porte ? ».

   Montrée une fois, à quelqu'un qui arrive sur la carte sans but précis. Jamais à
   celui qui ouvre un lien (repère, trajet, lieu), un raccourci ou une simulation,
   ni à celui qui a déjà un repère. Elle ne bloque rien : « Voir la carte » suffit. */
(() => {
  'use strict';
  const CLE = 'rc_bienvenue';
  const lire = () => { try { return localStorage.getItem(CLE); } catch (e) { return '1'; } };   // sans mémoire, elle reviendrait toujours
  const q = new URLSearchParams(location.search);
  ['de', 'moteur', 'nuit'].forEach((k) => q.delete(k));   // d'où l'on vient, réglages d'affichage : pas un but
  if (lire() || [...q.keys()].some((k) => !/^(utm_|fbclid|gclid|v$)/.test(k)) || location.hash.length > 1) return;
  if ((S.code && Lieux.liste().some((x) => x.geocode === S.code)) || Store.lire('attente', []).length) return;

  const d = document.createElement('dialog');
  d.className = 'repere-bienvenue';
  d.setAttribute('aria-labelledby', 'bienvenueTitre');
  // Texte fixe, aucune donnée : pas de risque à l'écrire en HTML.
  // L'exemple d'abord : sur 100 visites, 6 personnes commençaient, sans avoir vu à quoi sert un repère.
  d.innerHTML = '<div class="exemple" role="img" aria-label="Exemple de repère reçu : Chez Awa, portail bleu, bouton Y aller">' +
    '<svg viewBox="0 0 96 84" width="96" height="84" aria-hidden="true"><rect width="96" height="84" fill="#F6E3CF"/><path d="M0 66h96v18H0z" fill="#D9C3A5"/>' +
    '<path d="M0 30h96v36H0z" fill="#EFC9A0"/><path d="M0 26h96v6H0z" fill="#C98F5B"/><rect x="26" y="22" width="44" height="44" rx="2" fill="#2F6FB3"/>' +
    '<path d="M48 22v44M32 29h10v30H32zM54 29h10v30H54z" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="2"/><circle cx="45" cy="45" r="1.8" fill="#fff"/><circle cx="51" cy="45" r="1.8" fill="#fff"/>' +
    '<path d="M84 30c-6-14 4-20 8-18s8 6 4 18z" fill="#4E8B57"/></svg>' +
    '<span><small>Exemple</small><b>Chez Awa</b><i>Portail bleu</i><em>Y aller</em></span></div>' +
    '<h2 id="bienvenueTitre">Et votre porte à vous ?</h2>' +
    '<p>Placez-la sur la carte et envoyez le lien. On arrive sans vous appeler.</p>' +
    '<button type="button" class="principal" data-b="porte">Placer ma porte</button>' +
    '<button type="button" data-b="lieu">Ajouter un commerce du quartier</button>' +
    '<button type="button" class="discret" data-b="carte">Voir la carte</button>';
  const fermer = () => { try { localStorage.setItem(CLE, '1'); } catch (e) { /* tant pis */ } if (d.open) d.close(); d.remove(); };
  d.addEventListener('cancel', fermer);
  d.addEventListener('click', (e) => {
    const b = e.target.closest('[data-b]');
    if (!b) return;
    fermer();
    if (b.dataset.b === 'porte') $('btnCreerAccueil').click();
    if (b.dataset.b === 'lieu') document.querySelector('.repere-ajout-lieu').click();
  });
  // Après la carte, pour que la personne voie d'abord où elle est ; pas si elle a déjà touché.
  let touche = false;
  addEventListener('pointerdown', () => { touche = true; }, { once: true, capture: true });
  setTimeout(() => {
    if (touche || document.getElementById('repereSecours') || !$('scrCarte').classList.contains('on') || document.querySelector('dialog[open]')) return;
    document.body.appendChild(d);
    Pays.teindreLogos();
    d.tabIndex = -1;
    d.showModal();
    d.focus();   // pas d'anneau sur le bouton dès l'ouverture
  }, 1200);
})();
