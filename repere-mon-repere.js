/* RepèreMaps — « Créer mon repère » en trois gestes : placer sa porte sur la
   carte, la montrer (photo, détail), envoyer le lien. Sans compte : le
   téléphone qui a créé le repère peut le modifier ou l'effacer.

   La position envoyée est celle que la personne a validée sur la carte. La
   précision GPS n'est jointe que si elle n'a pas déplacé le point : on ne
   prétend pas à une mesure qui n'a pas eu lieu. */
const MonRepere = (() => {
  'use strict';
  const NOMS = ['Chez moi', 'Ma boutique', 'Mon bureau'];
  const DETAILS = ['Portail noir', 'Portail bleu', 'Immeuble à étage', 'Au fond de la cour', 'Appelez en arrivant'];
  let courant = null, etape = 'intro', photo;           // photo : undefined inchangée, '' retirée, data-URL nouvelle
  const lieu = (code) => Lieux.liste().find((x) => x.geocode === code) || null;

  function montrer(e) {
    etape = e;
    ['intro', 'habiller', 'pret'].forEach((x) => { $('mr-' + x).hidden = x !== e; });
    $('mrPas').textContent = e === 'habiller' ? 'Étape 2 sur 3' : e === 'pret' ? 'Étape 3 sur 3' : '';
    $('scrPartager').querySelector('.repere-mr').scrollTop = 0;
  }
  /* Appelé à l'ouverture de l'écran. */
  function ouvrir() {
    if (etape !== 'intro') return;
    if (!courant && S.code) {
      const l = lieu(S.code);
      if (l) { courant = l; afficherPret(); return; }
    }
    montrer('intro');
  }

  /* ─── 1. La porte ─── */
  /* La carte s'ouvre tout de suite ; la position arrive ensuite. On ne peut pas
     valider avant elle, sauf si la personne a déjà déplacé la carte elle-même. */
  function placer(retour) {
    let gps = null, bouge = false, ouvert = true;
    const valider = $('ctPointageValider');
    const deplace = () => { bouge = true; valider.disabled = false; };
    const fermer = () => { ouvert = false; valider.disabled = false; map.off('dragstart', deplace); };
    const consigne = (t) => { $('ctPointageConsigne').textContent = t; };
    Contribuer.placerPoint(null, 'Recherche de votre position…',
      (p) => { fermer(); creer(p, gps); },
      { annuler: () => { fermer(); allerA(retour); }, valider: 'C’est ma porte', satellite: true, zoomMin: 16 });
    valider.disabled = true;
    map.on('dragstart', deplace);
    Mesure.compterDuJour('debut');
    Geo.obtenir((p) => {
      if (!ouvert) return;
      valider.disabled = false;
      if (!bouge) { gps = p; map.setView([p.lat, p.lng], Math.max(map.getZoom(), 18), { animate: false }); }
      consigne(p.precision > PRECISION_MAX
        ? 'GPS à ' + Math.round(p.precision) + ' m près. Glissez jusqu’à la porte.'
        : 'Glissez la carte jusqu’à votre porte.');
    }, (m) => {
      // GPS refusé, ou personne à l'étranger qui prépare l'adresse d'un proche.
      if (!ouvert) return;
      valider.disabled = false;
      toast(m);
      consigne('Glissez la carte jusqu’à votre porte.');
    });
  }

  async function creer(p, gps) {
    const mesure = gps && gps.precision <= PRECISION_MAX && Nav.distanceM(gps, p) <= 5;
    const compte = Compte.connecte() && S.user && S.user.tel;
    if (!dansZoneCouverte(p.lat, p.lng)) {
      allerA('scrPartager');
      return toast('Cette porte est hors des 16 pays couverts.');
    }
    toast('Création de votre repère…');
    try {
      const [a, d] = await Promise.all([
        Api.geocoder(Object.assign({ telephone: compte || Store.telephoneAnonyme(), lat: p.lat, lng: p.lng },
          mesure ? { precision_m: gps.precision } : {})),
        Description.pour(p)
      ]);
      const avant = lieu(a.geocode);
      courant = Object.assign({ nom: NOMS[0], note: '' }, avant, { geocode: a.geocode, phrase: d.phrase, lat: p.lat, lng: p.lng, anonyme: !compte });
      S.code = a.geocode; S.phrase = d.phrase;
      Store.ecrire('code', S.code); Store.ecrire('phrase', S.phrase);
      Lieux.ajouter(courant);
      // Gardé à part : l'effacement doit le retrouver même retiré d'Enregistrés.
      if (!compte) Store.ecrire('mesCodes', [...new Set([a.geocode, ...Store.lire('mesCodes', [])])]);
      $('toast').classList.remove('on');
      if (a.nouveau !== false && !avant) { Points.crediter('repere'); Mesure.compter('repere'); }
      allerA('scrPartager');
      habiller();
    } catch (e) {
      allerA('scrPartager');
      montrer('intro');
      toast(navigator.onLine === false ? 'Pas de connexion. Réessayez avec du réseau.' : (e.message || 'Création impossible.'));
    }
  }

  /* ─── 2. La montrer ─── */
  function puces(zone, liste, action) {
    zone.replaceChildren(...liste.map((t) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = t;
      b.addEventListener('click', () => action(t));
      return b;
    }));
  }
  function majNom() {
    $('mrNoms').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.textContent === $('mrNom').value.trim())));
  }
  function apercuPhoto(src) {
    $('mrPhotoVue').hidden = !src;
    $('mrPhotoVide').hidden = !!src;
    $('mrPhotoRetirer').hidden = !src;
    $('mrContinuer').textContent = src ? 'Continuer' : 'Continuer sans photo';
    if (src) $('mrPhotoVue').src = src; else $('mrPhotoVue').removeAttribute('src');
  }
  function habiller() {
    photo = undefined;
    $('mrNom').value = courant.nom || '';
    $('mrDetail').value = courant.note || '';
    apercuPhoto(courant.photo ? Api.photoGeocode(courant.geocode) + '?t=' + Date.now() : '');
    majNom();
    montrer('habiller');
  }
  async function continuer() {
    const b = $('mrContinuer');
    courant.nom = $('mrNom').value.trim().slice(0, 60) || NOMS[0];
    const note = $('mrDetail').value.trim();
    const corps = {};
    if (note !== (courant.note || '')) corps.indication = note;
    if (photo !== undefined) corps.photo = photo;
    if (Object.keys(corps).length) {
      b.disabled = true;
      b.textContent = 'Enregistrement…';
      try {
        const r = await Api.ecrireDetails(courant.geocode, corps);
        if (photo && !courant.photo) Points.crediter('photo');
        if (photo !== undefined) courant.photo = !!(r && r.photo);
        courant.note = note;
      } catch (e) {
        toast(navigator.onLine === false ? 'Pas de connexion. Réessayez avec du réseau.' : (e.message || 'Enregistrement impossible.'));
        return;
      } finally { b.disabled = false; b.textContent = $('mrPhotoVue').hidden ? 'Continuer sans photo' : 'Continuer'; }
    }
    Lieux.ajouter(courant);
    afficherPret();
  }

  /* ─── 3. L'envoyer ─── */
  function afficherPret() {
    $('mrCarteNom').textContent = courant.nom || NOMS[0];
    $('mrCarteDetail').textContent = courant.note || courant.phrase || '';
    $('monCode').textContent = courant.geocode;
    $('mrCartePhoto').hidden = !courant.photo;
    if (courant.photo) $('mrCartePhoto').src = Api.photoGeocode(courant.geocode) + '?t=' + Date.now();
    $('mrVoir').href = Partage.lien(courant.geocode, courant.nom);
    $('mrSupprimer').hidden = !courant.anonyme;
    montrer('pret');
  }
  const texte = () => Partage.texte(courant.geocode, courant.phrase, courant.note, S.user && S.user.nom, courant.nom);
  const noter = (canal) => Mesure.compter('partage') && Lieux.noterPartage({ geocode: courant.geocode, phrase: courant.note || courant.phrase, nom: courant.nom, canal });

  function brancher() {
    $('btnCapturer').addEventListener('click', () => placer('scrPartager'));
    $('mrRetour').addEventListener('click', () => {
      if (etape === 'habiller') { afficherPret(); return; }
      etape = 'intro';
      allerA('scrCarte');
    });
    puces($('mrNoms'), NOMS, (t) => { $('mrNom').value = t; majNom(); });
    $('mrNom').addEventListener('input', majNom);
    puces($('mrDetails'), DETAILS, (t) => {
      const c = $('mrDetail'), v = c.value.trim();
      if (!v.toLowerCase().includes(t.toLowerCase())) c.value = v ? v.replace(/[,.\s]+$/, '') + ', ' + t.charAt(0).toLowerCase() + t.slice(1) : t;
    });
    $('mrPhoto').addEventListener('change', async () => {
      const f = $('mrPhoto').files && $('mrPhoto').files[0];
      if (!f) return;
      try { photo = await reduirePhoto(f); apercuPhoto(photo); } catch (e) { toast(e.message); }
      $('mrPhoto').value = '';
    });
    $('mrPhotoRetirer').addEventListener('click', () => { photo = ''; apercuPhoto(''); });
    $('mrContinuer').addEventListener('click', continuer);
    $('btnWhatsApp').addEventListener('click', () => { noter('WhatsApp'); window.open(Partage.whatsapp(texte()), '_blank'); });
    $('btnSms').addEventListener('click', () => { noter('SMS'); location.href = Partage.sms(texte()); });
    $('btnCopier').addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(Partage.lien(courant.geocode, courant.nom)); toast('Lien copié.'); }
      catch (e) { toast('Copie impossible sur ce téléphone.'); }
    });
    $('mrModifier').addEventListener('click', habiller);
    $('btnRecommencer').addEventListener('click', () => { courant = null; montrer('intro'); });
    $('mrSupprimer').addEventListener('click', async () => {
      if (!confirm('Supprimer ce repère et sa photo ? Le lien déjà envoyé ne montrera plus que la position.')) return;
      try { await Api.supprimerRepere(courant.geocode); }
      catch (e) { toast(navigator.onLine === false ? 'Pas de connexion. Réessayez avec du réseau.' : (e.message || 'Suppression impossible.')); return; }
      Lieux.retirer(courant.geocode);
      Store.ecrire('mesCodes', Store.lire('mesCodes', []).filter((x) => x !== courant.geocode));
      if (S.code === courant.geocode) { S.code = null; Store.ecrire('code', null); }
      courant = null;
      toast('Repère supprimé.');
      montrer('intro');
    });
    // Lien « Créer mon repère » d'une page reçue par WhatsApp.
    if (new URLSearchParams(location.search).get('creer') === 'repere') {
      history.replaceState(null, '', location.pathname);
      allerA('scrPartager');
    }
  }
  /* Sur l'accueil : créer, ou renvoyer le repère déjà créé sur ce téléphone. */
  function majAccueil() {
    const l = S.code && lieu(S.code);
    $('creerTitre').textContent = l ? 'Envoyer mon repère' : 'Créer mon repère';
    $('creerSous').textContent = l ? (l.nom || 'Chez moi') : 'Un lien qui mène à votre porte';
  }
  // Premier repère : droit à la carte, sans page d'explication.
  $('btnCreerAccueil').addEventListener('click', () => {
    if (S.code && lieu(S.code)) { allerA('scrPartager'); return; }
    courant = null; etape = 'intro';
    placer('scrCarte');
  });
  brancher();
  majAccueil();
  return Object.freeze({ majAccueil, ouvrir, voir(l) { courant = l; afficherPret(); allerA('scrPartager'); } });
})();
