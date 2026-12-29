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
  d.innerHTML = '<img src="logo-icon.svg" alt="" width="56" height="56"/>' +
    '<h2 id="bienvenueTitre">Où est votre porte ?</h2>' +
    '<p>Placez-la une fois sur la carte, puis envoyez le lien. On arrive chez vous sans vous appeler.</p>' +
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
