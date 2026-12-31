/* RepèreMaps — écran « Contribuer », sur le modèle de Google Maps.
   Ajouter un lieu (le point se place en déplaçant la carte), suggérer une
   modification (nom, catégorie, position, fermé, n'existe pas), signaler sur
   la route, créer son repère. Les propositions partent à l'API
   (/propositions) et restent « en attente » jusqu'à leur relecture : rien
   n'est publié automatiquement. */

const Contribuer = (() => {
  'use strict';
  const $ = (id) => document.getElementById(id);

  const CATEGORIES = Object.freeze([
    ['pharmacie', 'Pharmacie'], ['sante', 'Santé'], ['marche', 'Marché'], ['commerce', 'Commerce'],
    ['restaurant', 'Restaurant / maquis'], ['ecole', 'École'], ['banque', 'Banque'],
    ['station', 'Station-service'], ['culte', 'Lieu de culte'], ['administration', 'Administration'],
    ['autre', 'Autre lieu public']
  ]);
  const STATUTS = Object.freeze({
    en_attente: ['En attente de vérification', 'attente'],
    acceptee: ['Acceptée', 'ok'],
    refusee: ['Non retenue', 'non']
  });
  // Niveaux de contributeur : seuils en points.
  const NIVEAUX = Object.freeze([0, 15, 75, 250, 500, 1500, 5000]);

  /* Identifiant d'appareil propre aux contributions : aléatoire, long, sans
     lien avec la personne. Il sert seulement à retrouver ses propositions. */
  function appareil() {
    let a = Store.lire('appareil_contrib', null);
    if (typeof a !== 'string' || a.length < 16) {
      const octets = new Uint8Array(16);
      (window.crypto || {}).getRandomValues ? crypto.getRandomValues(octets)
        : octets.forEach((_, i) => { octets[i] = Math.floor(Math.random() * 256); });
      a = 'c-' + Array.from(octets, (o) => o.toString(16).padStart(2, '0')).join('');
      Store.ecrire('appareil_contrib', a);
    }
    return a;
  }

  function niveau(points) {
    let n = 0;
    while (n + 1 < NIVEAUX.length && points >= NIVEAUX[n + 1]) n++;
    const suivant = NIVEAUX[n + 1];
    return {
      numero: n + 1,
      prochain: suivant === undefined ? null : suivant - points,
      progression: suivant === undefined ? 1 : (points - NIVEAUX[n]) / (suivant - NIVEAUX[n])
    };
  }

  /* ─── En-tête : profil et progression ─── */
  function majEntete() {
    const pts = Points.total();
    const nv = niveau(pts);
    const profil = Store.lire('profil', null);
    $('ctNom').textContent = profil && profil.nom ? String(profil.nom) : 'Contributeur RepèreMaps';
    $('ctNiveau').textContent = 'Contributeur niv. ' + nv.numero + ' · ' + pts + ' point' + (pts > 1 ? 's' : '');
    $('ctBarre').style.width = Math.round(Math.max(0.04, Math.min(1, nv.progression)) * 100) + '%';
    $('ctProchain').textContent = nv.prochain === null ? 'Niveau maximal atteint. Merci !'
      : 'À ' + nv.prochain + ' point' + (nv.prochain > 1 ? 's' : '') + ' du niveau ' + (nv.numero + 1);
    const initiale = $('ctAvatar');
    initiale.textContent = ($('ctNom').textContent.trim()[0] || 'R').toUpperCase();
  }

  /* ─── Mes propositions ─── */
  let chargement = 0;
  async function majPropositions() {
    const zone = $('ctListe');
    const n = ++chargement;
    try {
      const d = await Api.json('/propositions/moi?appareil=' + encodeURIComponent(appareil()));
      if (n !== chargement) return;
      afficherPropositions(d.propositions || []);
    } catch (e) {
      if (n !== chargement) return;
      zone.replaceChildren(texte('p', 'repere-ct-vide', 'Impossible de charger vos propositions pour le moment.'));
    }
  }

  function texte(tag, classe, contenu) {
    const e = document.createElement(tag);
    if (classe) e.className = classe;
    e.textContent = contenu;
    return e;
  }

  function afficherPropositions(liste) {
    const zone = $('ctListe');
    zone.replaceChildren();
    if (!liste.length) {
      zone.appendChild(texte('p', 'repere-ct-vide',
        'Vos propositions apparaîtront ici avec leur état : en attente, acceptée ou non retenue.'));
      return;
    }
    liste.forEach((p) => {
      const li = document.createElement('div');
      li.className = 'repere-ct-prop';
      const corps = document.createElement('div');
      corps.className = 'repere-ct-prop-corps';
      corps.appendChild(texte('strong', '', p.nom || p.libelle || 'Lieu'));
      const sous = [p.libelle, quand(p.cree_le)].filter(Boolean).join(' · ');
      corps.appendChild(texte('span', 'repere-ct-prop-sous', sous));
      if (p.statut === 'refusee' && p.motif) corps.appendChild(texte('span', 'repere-ct-prop-sous', 'Motif : ' + p.motif));
      const s = STATUTS[p.statut] || [p.statut, 'attente'];
      li.append(corps, texte('span', 'repere-ct-badge ' + s[1], s[0]));
      zone.appendChild(li);
    });
  }

  function quand(iso) {
    const t = Date.parse(iso || '');
    if (!Number.isFinite(t)) return '';
    const j = Math.floor((Date.now() - t) / 86400000);
    return j <= 0 ? 'aujourd’hui' : j === 1 ? 'hier' : 'il y a ' + j + ' jours';
  }

  /* ─── Placer un point en déplaçant la carte ─── */
  let pointage = null, options = {}, fondAvant = null;
  function majSatellite() {
    const b = $('ctPointageSatellite'), on = fondActif === 'satellite';
    b.setAttribute('aria-pressed', String(on));
    b.lastElementChild.textContent = on ? 'Plan' : 'Satellite';
  }
  /* o.annuler, o.valider (texte du bouton), o.satellite : voir les toits aide à
     trouver sa porte. */
  function placerPoint(depart, consigne, suite, o) {
    options = o || {};
    fondAvant = fondActif;
    $('ctPointageValider').textContent = options.valider || 'Continuer';
    $('ctPointageSatellite').hidden = !options.satellite || !fondsCarte.satellite;
    majSatellite();
    allerA('scrCarte');
    if (depart) map.setView([depart.lat, depart.lng], Math.max(map.getZoom(), 18), { animate: false });
    else if (Geo.derniere) map.setView([Geo.derniere.lat, Geo.derniere.lng], Math.max(map.getZoom(), 18), { animate: false });
    $('ctPointageConsigne').textContent = consigne;
    document.documentElement.classList.add('repere-pointage');
    $('ctPointage').hidden = false;
    pointage = suite;
    // On reconnaît son toit mieux qu'une rue sans nom. Pas en 2G ni en économie de données : les photos pèsent.
    const reseau = navigator.connection || {};
    if (options.vueDuCiel && options.satellite && fondsCarte.satellite && fondActif !== 'satellite' && !reseau.saveData && !/2g/.test(reseau.effectiveType || '')) {
      choisirFondCarte('satellite');
      majSatellite();
    }
  }
  function finirPointage(valider) {
    // De trop loin, on ne vise pas une porte : la carte s'approche d'abord.
    if (valider && options.zoomMin && map.getZoom() < options.zoomMin) {
      map.setView(map.getCenter(), 18);
      $('ctPointageConsigne').textContent = 'Encore un peu : glissez jusqu’à la porte.';
      return;
    }
    const suite = pointage;
    pointage = null;
    $('ctPointage').hidden = true;
    document.documentElement.classList.remove('repere-pointage');
    if (fondAvant && fondAvant !== fondActif) choisirFondCarte(fondAvant);
    if (valider && suite) {
      const c = map.getCenter();
      suite({ lat: Number(c.lat.toFixed(6)), lng: Number(c.lng.toFixed(6)) });
    } else if (options.annuler) options.annuler();
    else {
      allerA('scrContribution');
    }
  }

  /* ─── Formulaires (feuille du bas existante) ─── */
  function choixCategorie(parent, actuelle) {
    const grp = document.createElement('div');
    grp.className = 'grp';
    grp.appendChild(texte('span', 'lab', 'Catégorie'));
    const puces = document.createElement('div');
    puces.className = 'repere-ct-puces';
    puces.setAttribute('role', 'radiogroup');
    puces.setAttribute('aria-label', 'Catégorie');
    let valeur = actuelle || '';
    CATEGORIES.forEach(([v, nom]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip' + (v === valeur ? ' on' : '');
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(v === valeur));
      b.dataset.cat = v;
      b.textContent = nom;
      b.addEventListener('click', () => {
        valeur = v;
        puces.querySelectorAll('.chip').forEach((x) => {
          const on = x.dataset.cat === v;
          x.classList.toggle('on', on);
          x.setAttribute('aria-checked', String(on));
        });
      });
      puces.appendChild(b);
    });
    grp.appendChild(puces);
    parent.appendChild(grp);
    return () => valeur;
  }

  function consentement(parent) {
    const l = document.createElement('label');
    l.className = 'repere-ct-consent';
    const c = document.createElement('input');
    c.type = 'checkbox';
    c.id = 'ctConsent';
    l.append(c, texte('span', '', 'C’est un lieu public (pas un domicile privé). J’accepte que cette proposition soit vérifiée puis publiée dans RepèreMaps et GeoDeliver.'));
    parent.appendChild(l);
    return c;
  }

  function boutonEnvoyer(parent, action) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'cta repere-ct-envoyer';
    b.id = 'ctEnvoyer';
    b.textContent = 'Envoyer pour vérification';
    b.addEventListener('click', async () => {
      if (b.disabled) return;
      b.disabled = true;
      try { await action(); } finally { b.disabled = false; }
    });
    parent.appendChild(b);
    return b;
  }

  async function envoyer(corps, genrePoints) {
    const d = await Api.poster('/propositions', Object.assign({ appareil: appareil(), consentement: true }, corps));
    feuille.classList.remove('on');
    let msg = d.message || 'Merci ! Proposition envoyée.';
    if (!d.doublon && genrePoints) msg += ' +' + Points.crediter(genrePoints) + ' points.';
    toast(msg);
    allerA('scrContribution');
  }

  function ajouterLieu() {
    placerPoint(null, 'Déplacez la carte pour mettre le repère sur l’entrée du lieu', (pt) => {
      const corps = ouvrirFeuille('Ajouter un lieu');
      corps.appendChild(texte('p', 'repere-ct-aide', 'Position choisie : ' + pt.lat.toFixed(5) + ', ' + pt.lng.toFixed(5)));
      const nom = champ(corps, 'Nom du lieu', 'Ex. Pharmacie Sainte-Anne');
      nom.maxLength = 120;
      nom.id = 'ctNomLieu';
      const cat = choixCategorie(corps);
      const desc = champ(corps, 'Repère visible (facultatif)', 'Ex. En face de la station, portail bleu', true);
      desc.maxLength = 500;
      const ok = consentement(corps);
      boutonEnvoyer(corps, async () => {
        if (nom.value.trim().length < 2) return toast('Indiquez le nom du lieu.');
        if (!cat()) return toast('Choisissez une catégorie.');
        if (!ok.checked) return toast('Cochez la case de confirmation.');
        try {
          await envoyer({ genre: 'ajout', nom: nom.value.trim(), categorie: cat(), lat: pt.lat, lng: pt.lng,
            description: desc.value.trim() || null }, 'commerce');
        } catch (e) { toast(e.message || 'Envoi impossible. Vérifiez votre connexion.'); }
      });
    });
  }

  /* Modifier ce lieu : depuis la fiche d'un lieu, ou après l'avoir
     cherché. */
  function modifierLieu(lieu) {
    if (lieu) return formulaireModification(lieu);
    const corps = ouvrirFeuille('Modifier un lieu');
    corps.appendChild(texte('p', 'repere-ct-aide', 'Cherchez le lieu à corriger.'));
    const q = champ(corps, 'Lieu', 'Ex. Pharmacie, marché, école…');
    q.type = 'search';
    q.id = 'ctRecherche';
    const res = document.createElement('div');
    res.className = 'repere-ct-resultats';
    corps.appendChild(res);
    let minuteur = null, n = 0;
    q.addEventListener('input', () => {
      clearTimeout(minuteur);
      minuteur = setTimeout(async () => {
        const v = q.value.trim();
        const k = ++n;
        if (v.length < 2) { res.replaceChildren(); return; }
        try {
          const d = await Api.lieux(v, 8, positionRecherche());
          if (k !== n) return;
          res.replaceChildren();
          (d.lieux || []).forEach((l) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'repere-ct-resultat';
            b.append(texte('strong', '', l.nom), texte('span', '', [l.libelle, l.commune].filter(Boolean).join(' · ')));
            b.addEventListener('click', () => formulaireModification(l));
            res.appendChild(b);
          });
          if (!res.children.length) res.appendChild(texte('p', 'repere-ct-vide', 'Aucun lieu trouvé.'));
        } catch (e) {
          if (k === n) res.replaceChildren(texte('p', 'repere-ct-vide', 'Recherche indisponible.'));
        }
      }, 300);
    });
    setTimeout(() => q.focus(), 50);
  }

  function formulaireModification(lieu) {
    const lat = Number(lieu.lat), lng = Number(lieu.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return toast('Coordonnées de ce lieu indisponibles.');
    const nomActuel = String(lieu.nom || 'Lieu');
    const ref = 'lieu:' + nomActuel.slice(0, 100) + '@' + lat.toFixed(5) + ',' + lng.toFixed(5);
    const corps = ouvrirFeuille('Modifier « ' + nomActuel + ' »');
    corps.appendChild(texte('p', 'repere-ct-aide', 'Qu’est-ce qui ne va pas ?'));
    const options = [
      ['nom', 'Le nom est faux'], ['categorie', 'Mauvaise catégorie'], ['position', 'Mal placé sur la carte'],
      ['ferme', 'Fermé définitivement'], ['inexistant', 'N’existe pas']
    ];
    let genre = 'nom';
    const zone = document.createElement('div');
    const liste = document.createElement('div');
    liste.className = 'repere-ct-options';
    liste.setAttribute('role', 'radiogroup');
    options.forEach(([v, t]) => {
      const l = document.createElement('label');
      l.className = 'repere-ct-option';
      const r = document.createElement('input');
      r.type = 'radio';
      r.name = 'ctGenre';
      r.value = v;
      r.checked = v === genre;
      r.addEventListener('change', () => { genre = v; details(); });
      l.append(r, texte('span', '', t));
      liste.appendChild(l);
    });
    corps.append(liste, zone);
    let lireNom = null, lireCat = null;
    function details() {
      zone.replaceChildren();
      lireNom = lireCat = null;
      if (genre === 'nom') {
        const f = champ(zone, 'Nom correct', nomActuel);
        f.maxLength = 120;
        f.id = 'ctNouveauNom';
        lireNom = () => f.value.trim();
      } else if (genre === 'categorie') {
        lireCat = choixCategorie(zone);
      } else if (genre === 'position') {
        zone.appendChild(texte('p', 'repere-ct-aide', 'Après « Continuer », déplacez la carte pour mettre le repère au bon endroit.'));
      }
    }
    details();
    const desc = champ(corps, 'Précision (facultatif)', 'Ce qui aidera à vérifier', true);
    desc.maxLength = 500;
    const ok = consentement(corps);
    boutonEnvoyer(corps, async () => {
      if (!ok.checked) return toast('Cochez la case de confirmation.');
      const base = { genre, lieu_ref: ref, nom: nomActuel, lat, lng, description: desc.value.trim() || null };
      if (genre === 'nom') {
        const n = lireNom();
        if (n.length < 2 || n === nomActuel) return toast('Indiquez le nom correct.');
        base.nom = n;
      }
      if (genre === 'categorie') {
        if (!lireCat()) return toast('Choisissez la bonne catégorie.');
        base.categorie = lireCat();
      }
      if (genre === 'position') {
        feuille.classList.remove('on');
        placerPoint({ lat, lng }, 'Déplacez la carte pour mettre « ' + nomActuel + ' » au bon endroit', async (pt) => {
          try { await envoyer(Object.assign(base, { lat: pt.lat, lng: pt.lng }), 'repere'); }
          catch (e) { toast(e.message || 'Envoi impossible.'); allerA('scrContribution'); }
        });
        return;
      }
      try { await envoyer(base, 'repere'); }
      catch (e) { toast(e.message || 'Envoi impossible. Vérifiez votre connexion.'); }
    });
  }

  function ouvrir() { majEntete(); majPropositions(); }

  function brancher() {
    if (!$('scrContribution') || !$('ctActions')) return;
    $('ctActions').addEventListener('click', (e) => {
      const b = e.target.closest('[data-action]');
      if (!b) return;
      ({
        ajouter: ajouterLieu,
        modifier: () => modifierLieu(null),
        signaler: () => allerA('scrSignaler'),
        repere: () => allerA('scrPartager')
      })[b.dataset.action]();
    });
    $('ctPointageSatellite').addEventListener('click', () => {
      choisirFondCarte(fondActif === 'satellite' ? 'plan' : 'satellite');
      majSatellite();
    });
    $('ctPointageAnnuler').addEventListener('click', () => finirPointage(false));
    $('ctPointageValider').addEventListener('click', () => finirPointage(true));
  }
  brancher();

  return Object.freeze({ ouvrir, placerPoint, ajouterLieu, modifierLieu, niveau, appareil });
})();
