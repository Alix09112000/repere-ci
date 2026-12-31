/* RepèreMaps — « Créer mon repère » en trois gestes : placer sa porte sur la
   carte, la montrer (photo, détail), créer le lien. Rien ne part avant le
   bouton « Créer mon lien » : revenir en arrière ne laisse aucune trace. Sans compte : le
   téléphone qui a créé le repère peut le modifier ou l'effacer.

   La position envoyée est celle que la personne a validée sur la carte. La
   précision GPS n'est jointe que si elle n'a pas déplacé le point : on ne
   prétend pas à une mesure qui n'a pas eu lieu.

   Sans réseau, tout est gardé sur le téléphone (Store « attente ») et part au
   retour de la connexion. Renvoyer deux fois ne crée pas de doublon : le
   serveur rend le même code au même téléphone, à la même porte. */
const MonRepere = (() => {
  'use strict';
  const NOMS = ['Chez moi', 'Ma boutique', 'Mon bureau'];
  const DETAILS = ['Portail noir', 'Portail bleu', 'Immeuble à étage', 'Au fond de la cour', 'Appelez en arrivant'];
  /* À qui l'on envoie : la première ligne du message change, rien d'autre. */
  const DESTINATAIRES = [
    ['Un livreur', 'Bonjour, voici l’adresse pour la livraison.'],
    ['La famille', 'Voici le lien pour venir jusqu’à la porte.'],
    ['Des invités', 'Voici le lien pour venir. Suivez-le, il mène à la porte.'],
    ['Un client', 'Bonjour, voici comment venir jusqu’à nous.']
  ];
  let destinataire = 0;
  let courant = null, etape = 'intro', photo;           // photo : undefined inchangée, '' retirée, data-URL nouvelle
  const MAX_ATTENTE = 5, DELAI = 20000;
  const attente = () => Store.lire('attente', []);
  const enAttente = (id) => attente().find((x) => x.id === id) || null;
  /* Rend faux si le téléphone n'a plus de place : on ne promet pas à tort. */
  function garder(item) {
    const l = attente().filter((x) => x.id !== item.id);
    if (l.length >= MAX_ATTENTE) return false;
    const avant = attente();
    Store.ecrire('attente', l.concat(item));
    if (JSON.stringify(enAttente(item.id)) === JSON.stringify(item)) return true;
    Store.ecrire('attente', avant);
    return false;
  }
  const oublier = (id) => Store.ecrire('attente', attente().filter((x) => x.id !== id));
  // Une réponse du serveur porte un statut ; une coupure ou un délai dépassé, non.
  const sansReseau = (e) => !e || !e.statut;
  const borner = (promesse) => Promise.race([promesse, new Promise((_, non) => setTimeout(() => non(new Error('Connexion trop lente.')), DELAI))]);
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
    if (!courant && attente().length) { voirAttente(attente()[0]); return; }
    if (!courant && S.code) {
      const l = lieu(S.code);
      if (l) { courant = l; afficherPret(); return; }
    }
    montrer('intro');
  }

  /* ─── 1. La porte ─── */
  /* La carte s'ouvre tout de suite ; la position arrive ensuite. On ne peut pas
     valider avant elle, sauf si la personne a déjà déplacé la carte elle-même. */
  function placer(retour, reprise) {
    let gps = null, bouge = !!reprise, ouvert = true;
    const valider = $('ctPointageValider');
    const deplace = () => { bouge = true; valider.disabled = false; };
    const fermer = () => { ouvert = false; valider.disabled = false; map.off('dragstart', deplace); };
    const consigne = (t) => { $('ctPointageConsigne').textContent = t; };
    Contribuer.placerPoint(reprise || null, reprise ? 'Glissez la carte jusqu’à votre porte.' : 'Recherche de votre position…',
      (p) => { fermer(); preparer(p, gps); },
      { annuler: () => { fermer(); allerA(retour); }, valider: 'C’est ma porte', satellite: navigator.onLine !== false, vueDuCiel: true, zoomMin: 16 });
    if (reprise) return;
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
      consigne('Glissez la carte jusqu’à votre porte.');
      if (bouge || map.getZoom() >= 14) return;
      // Vue trop large, peut-être en mer : on part du centre de la ville la plus proche.
      const v = villeProche(map.getCenter());
      if (!v) return;
      map.setView([v.lat, v.lng], 15, { animate: false });
      consigne('Vous êtes à ' + v.name + '. Glissez jusqu’à votre porte.');
    });
  }
  function villeProche(c) {
    const grandes = (window.RepereWestAfrica && RepereWestAfrica.cities) || [];
    return grandes.concat(window.RepereVilles || []).reduce((m, v) => {
      const d = Math.hypot(v.lat - c.lat, (v.lng - c.lng) * Math.cos(c.lat * Math.PI / 180));
      return !m || d < m.d ? { name: v.name, lat: v.lat, lng: v.lng, d } : m;
    }, null);
  }

  /* La porte est choisie, rien n'est encore enregistré : ni ici, ni chez nous. */
  function preparer(p, gps) {
    allerA('scrPartager');
    if (!dansZoneCouverte(p.lat, p.lng)) {
      montrer('intro');
      return toast('Cette porte est hors des 16 pays couverts.');
    }
    const garde = courant && courant.brouillon ? courant : { nom: NOMS[0], note: '' };
    const mesure = gps && gps.precision <= PRECISION_MAX && Nav.distanceM(gps, p) <= 5;
    courant = { brouillon: true, nom: garde.nom, note: garde.note, photo: garde.photo, lat: p.lat, lng: p.lng };
    if (mesure) courant.precision_m = gps.precision;
    habiller();
  }

  /* « Créer mon lien » : le code, puis le détail et la photo. */
  async function creer() {
    const b = $('mrContinuer'), p = courant;
    const garderIci = (e) => {
      const item = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), lat: p.lat, lng: p.lng, nom: p.nom, note: p.note };
      if (p.precision_m) item.precision_m = p.precision_m;
      if (p.photo) item.photo = p.photo;
      if (sansReseau(e) && garder(item)) { toast('Pas de réseau. Gardé sur ce téléphone.'); voirAttente(item); return; }
      toast(!sansReseau(e) ? (e.message || 'Création impossible.')
        : attente().length >= MAX_ATTENTE ? 'Cinq repères attendent déjà le réseau.' : 'Pas de réseau, et plus de place sur ce téléphone.');
    };
    b.disabled = true;
    b.textContent = 'Création de votre lien…';
    try {
      const [a, d] = await Promise.all([
        borner(Api.geocoder(Object.assign({ telephone: Store.telephoneAnonyme(), lat: p.lat, lng: p.lng },
          p.precision_m ? { precision_m: p.precision_m } : {}))),
        borner(Description.pour(p)).catch(() => ({ phrase: '' }))
      ]);
      // Connecté, c'est le serveur qui range le repère dans le compte, et le dit.
      const avant = lieu(a.geocode), compte = a.compte === true, voulu = { nom: p.nom, note: p.note, photo: p.photo };
      courant = Object.assign({ note: '' }, avant, { geocode: a.geocode, phrase: d.phrase, nom: p.nom, lat: p.lat, lng: p.lng, anonyme: !compte });
      S.code = a.geocode; S.phrase = d.phrase;
      Store.ecrire('code', S.code); Store.ecrire('phrase', S.phrase);
      Lieux.ajouter(courant);
      // Gardé à part : l'effacement doit le retrouver même retiré d'Enregistrés.
      if (!compte) Store.ecrire('mesCodes', [...new Set([a.geocode, ...Store.lire('mesCodes', [])])]);
      Appareil.vibrer('succes');
      if (a.nouveau !== false && !avant) { Points.crediter('repere'); Mesure.compter('repere'); }
      photo = voulu.photo || undefined;
      await enregistrerDetails(voulu.note || courant.note || '');
    } catch (e) { garderIci(e); }
    finally { b.disabled = false; libelleSuite(); }
  }

  /* ─── Sans réseau ─── */
  const deAttente = (x) => Object.assign({}, x.geocode ? lieu(x.geocode) : null, { attente: x.id, geocode: x.geocode, nom: x.nom, note: x.note, lat: x.lat, lng: x.lng, erreur: x.erreur });
  function voirAttente(x) { courant = deAttente(x); afficherPret(); }

  let envoi = false;
  /* Envoie ce qui attend. Appelé au démarrage, au retour du réseau, quand
     l'application revient à l'écran, puis chaque minute. */
  async function envoyerAttente(force) {
    if (envoi || navigator.onLine === false) return;
    envoi = true;
    try {
      for (const { id } of attente()) {
        // On ne l'envoie pas pendant que la personne écrit encore son détail.
        if (etape === 'habiller' && courant && courant.attente === id) continue;
        let x = enAttente(id);
        if (!x || (x.erreur && !force)) continue;
        try {
          if (!x.geocode) {
            const a = await borner(Api.geocoder(Object.assign({ telephone: Store.telephoneAnonyme(), lat: x.lat, lng: x.lng },
              x.precision_m ? { precision_m: x.precision_m } : {})));
            const compte = a.compte === true;
            const d = await borner(Description.pour(x)).catch(() => ({ phrase: '' }));
            if (!compte) Store.ecrire('mesCodes', [...new Set([a.geocode, ...Store.lire('mesCodes', [])])]);
            x = enAttente(id);
            // Supprimé pendant l'envoi : on efface aussi ce qui vient d'être créé.
            if (!x) { Api.supprimerRepere(a.geocode).catch(() => {}); continue; }
            const neuf = a.nouveau !== false && !lieu(a.geocode);
            const l = Object.assign({}, lieu(a.geocode), { geocode: a.geocode, phrase: d.phrase, nom: x.nom, note: '', lat: x.lat, lng: x.lng, anonyme: !compte });
            Lieux.ajouter(l);
            S.code = a.geocode; S.phrase = d.phrase;
            Store.ecrire('code', S.code); Store.ecrire('phrase', S.phrase);
            x = Object.assign(x, { geocode: a.geocode });
            garder(x);
            if (neuf) { Points.crediter('repere'); Mesure.compter('repere'); }
          }
          const l = lieu(x.geocode) || { geocode: x.geocode, lat: x.lat, lng: x.lng, anonyme: !Compte.connecte() };
          const corps = {};
          if ((x.note || '') !== (l.note || '')) corps.indication = x.note || '';
          if (x.photo !== undefined) corps.photo = x.photo;
          let refus = '';
          if (Object.keys(corps).length) {
            try {
              const r = await borner(Api.ecrireDetails(x.geocode, corps));
              if (x.photo && !l.photo) Points.crediter('photo');
              if (x.photo !== undefined) l.photo = !!(r && r.photo);
              l.note = x.note || '';
            } catch (e) {
              if (sansReseau(e) || e.statut >= 500 || e.statut === 429) throw e;
              refus = e.message;       // le repère existe : on le garde, sans ce détail
            }
          }
          l.nom = x.nom;
          Lieux.ajouter(l);
          oublier(id);
          if (courant && courant.attente === id) { courant = l; if (etape === 'pret') afficherPret(); }
          majAccueil();
          toast(refus ? 'Repère créé, mais sans la photo ni le détail : ' + refus : 'Réseau revenu : votre repère est prêt à envoyer.');
        } catch (e) {
          if (sansReseau(e) || e.statut >= 500 || e.statut === 429) break;      // plus tard
          x = enAttente(id);
          if (x) { x.erreur = e.message || 'Création impossible.'; garder(x); if (courant && courant.attente === id && etape === 'pret') voirAttente(x); }
        }
      }
    } finally { envoi = false; }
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
    if (src) $('mrPhotoVue').src = src; else $('mrPhotoVue').removeAttribute('src');
  }
  const libelleSuite = () => { $('mrContinuer').textContent = courant && !courant.brouillon ? 'Enregistrer' : 'Créer mon lien'; };
  function habiller() {
    photo = undefined;
    libelleSuite();
    $('mrNom').value = courant.nom || '';
    $('mrDetail').value = courant.note || '';
    const x = courant.attente && enAttente(courant.attente);
    apercuPhoto(courant.brouillon ? courant.photo || '' : x && x.photo !== undefined ? x.photo : courant.photo ? Api.photoGeocode(courant.geocode) + '?t=' + Date.now() : '');
    majNom();
    montrer('habiller');
  }
  async function continuer() {
    courant.nom = $('mrNom').value.trim().slice(0, 60) || NOMS[0];
    const note = $('mrDetail').value.trim();
    if (courant.brouillon) {
      courant.note = note;
      if (photo !== undefined) courant.photo = photo;
      return creer();
    }
    if (courant.attente && !enAttente(courant.attente)) courant = lieu(courant.geocode || S.code) || courant;
    if (courant.attente) {
      const x = Object.assign(enAttente(courant.attente), { nom: courant.nom, note });
      if (photo !== undefined) x.photo = photo;
      if (!garder(x)) { toast('Plus de place sur ce téléphone pour la photo.'); return; }
      voirAttente(x);
      envoyerAttente();
      return;
    }
    return enregistrerDetails(note);
  }
  async function enregistrerDetails(note) {
    const b = $('mrContinuer'), corps = {};
    if (note !== (courant.note || '')) corps.indication = note;
    if (photo !== undefined) corps.photo = photo;
    if (Object.keys(corps).length) {
      b.disabled = true;
      b.textContent = 'Enregistrement…';
      try {
        const r = await borner(Api.ecrireDetails(courant.geocode, corps));
        if (photo && !courant.photo) Points.crediter('photo');
        if (photo !== undefined) courant.photo = !!(r && r.photo);
        courant.note = note;
      } catch (e) {
        const x = { id: 'd' + Date.now().toString(36), geocode: courant.geocode, lat: courant.lat, lng: courant.lng, nom: courant.nom, note };
        if (photo !== undefined) x.photo = photo;
        if (sansReseau(e) && garder(x)) { toast('Pas de réseau. Gardé sur ce téléphone.'); voirAttente(x); return; }
        toast(sansReseau(e) ? 'Pas de réseau, et plus de place sur ce téléphone.' : (e.message || 'Enregistrement impossible.'));
        return;
      } finally { b.disabled = false; libelleSuite(); }
    }
    Lieux.ajouter(courant);
    afficherPret();
  }

  /* ─── 3. L'envoyer ─── */
  function afficherPret() {
    $('mrCarteNom').textContent = courant.nom || NOMS[0];
    $('mrCarteDetail').textContent = courant.note || courant.phrase || '';
    const x = courant.attente && enAttente(courant.attente), code = courant.geocode;
    const photoVue = x && x.photo !== undefined ? x.photo : courant.photo ? Api.photoGeocode(code) + '?t=' + Date.now() : '';
    $('monCode').textContent = code || 'En attente du réseau';
    $('mrCartePhoto').hidden = !photoVue;
    if (photoVue) $('mrCartePhoto').src = photoVue;
    // Pas de code, pas de lien : on n'en montre pas un qui ne marcherait pas.
    $('mrEnvoyer').hidden = $('mrVoir').hidden = !code;
    choisirDestinataire(/boutique|bureau|salon|magasin/i.test(courant.nom || '') ? 3 : 0);
    $('mrAttente').hidden = !x;
    if (x) $('mrAttenteTexte').textContent = x.erreur ? 'Non envoyé : ' + x.erreur
      : code ? 'Le détail ou la photo partira avec le réseau.' : 'Gardé sur ce téléphone. Rouvrez l’appli avec du réseau : le lien sera prêt.';
    $('mrSupprimer').hidden = !!courant.public;
    $('mrModifierTexte').textContent = photoVue ? 'Modifier la photo ou le détail' : 'Ajouter une photo du portail';
    if (code) $('mrVoir').href = Partage.lien(code, courant.nom);
    montrer('pret');
  }
  const texte = () => Partage.texte(courant.geocode, courant.phrase, courant.note, S.user && S.user.nom, courant.nom, DESTINATAIRES[destinataire][1]);
  function choisirDestinataire(i) {
    destinataire = i;
    $('mrDestinataires').querySelectorAll('button').forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)));
    $('mrMessage').textContent = courant && courant.geocode ? DESTINATAIRES[i][1] + '\n' + (courant.note || courant.phrase || '') : '';
  }
  const noter = (canal) => Mesure.compter('partage') && Lieux.noterPartage({ geocode: courant.geocode, phrase: courant.note || courant.phrase, nom: courant.nom, canal });

  function brancher() {
    $('btnCapturer').addEventListener('click', () => placer('scrPartager'));
    $('mrRetour').addEventListener('click', () => {
      if (etape === 'habiller' && courant && courant.brouillon) {
        // Retour à la carte, sur la même porte ; ce qui est déjà écrit est gardé.
        Object.assign(courant, { nom: $('mrNom').value.trim().slice(0, 60) || NOMS[0], note: $('mrDetail').value.trim() }, photo !== undefined ? { photo } : {});
        placer('scrPartager', courant);
        return;
      }
      if (etape === 'habiller') { afficherPret(); return; }
      etape = 'intro';
      allerA('scrCarte');
    });
    puces($('mrDestinataires'), DESTINATAIRES.map((x) => x[0]), (t) => choisirDestinataire(DESTINATAIRES.findIndex((x) => x[0] === t)));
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
      try { await navigator.clipboard.writeText(Partage.lien(courant.geocode, courant.nom)); noter('Lien copié'); toast('Lien copié.'); }
      catch (e) { toast('Copie impossible sur ce téléphone.'); }
    });
    $('mrModifier').addEventListener('click', habiller);
    $('btnRecommencer').addEventListener('click', () => { courant = null; montrer('intro'); });
    $('mrReessayer').addEventListener('click', async () => {
      if (navigator.onLine === false) return toast('Toujours pas de réseau.');
      const id = courant.attente;
      $('mrReessayer').disabled = true;
      await envoyerAttente(true);
      $('mrReessayer').disabled = false;
      if (enAttente(id) && !enAttente(id).erreur) toast('Le réseau est trop faible. Nouvel essai bientôt.');
    });
    $('mrSupprimer').addEventListener('click', async () => {
      if (courant.attente && !courant.geocode) {
        if (!confirm('Supprimer ce repère gardé sur votre téléphone ?')) return;
        oublier(courant.attente);
        courant = null;
        montrer('intro');
        return;
      }
      if (!confirm('Supprimer ce repère et sa photo ? Le lien déjà envoyé ne marchera plus.')) return;
      try { await Api.supprimerRepere(courant.geocode, !courant.anonyme && Compte.connecte()); }
      catch (e) { toast(navigator.onLine === false ? 'Pas de connexion. Réessayez avec du réseau.' : (e.message || 'Suppression impossible.')); return; }
      Lieux.retirer(courant.geocode);
      if (courant.attente) oublier(courant.attente);
      Store.ecrire('mesCodes', Store.lire('mesCodes', []).filter((x) => x !== courant.geocode));
      if (S.code === courant.geocode) { S.code = null; Store.ecrire('code', null); }
      courant = null;
      toast('Repère supprimé.');
      montrer('intro');
    });
    // Lien « Créer mon repère » d'une page reçue par WhatsApp.
    if (new URLSearchParams(location.search).get('creer') === 'repere') {
      history.replaceState(null, '', location.pathname);
      // Après ce fichier : allerA a besoin de MonRepere, qui n'existe pas encore ici.
      setTimeout(() => allerA('scrPartager'));
    }
  }
  /* Sur l'accueil : créer, ou renvoyer le repère déjà créé sur ce téléphone. */
  function majAccueil() {
    const x = attente()[0];
    if (x) {
      $('creerTitre').textContent = 'Repère en attente';
      $('creerSous').textContent = x.erreur ? 'À vérifier' : 'Part avec le réseau';
      return;
    }
    const l = S.code && lieu(S.code);
    $('creerTitre').textContent = l ? 'Envoyer mon repère' : 'Créer mon repère';
    $('creerSous').textContent = l ? (l.nom || 'Chez moi') : 'Un lien qui mène à votre porte';
  }
  // Premier repère : droit à la carte, sans page d'explication.
  $('btnCreerAccueil').addEventListener('click', () => {
    if (attente().length) { voirAttente(attente()[0]); allerA('scrPartager'); return; }
    if (S.code && lieu(S.code)) { allerA('scrPartager'); return; }
    courant = null; etape = 'intro';
    placer('scrCarte');
  });
  brancher();
  majAccueil();
  window.addEventListener('online', () => envoyerAttente());
  document.addEventListener('visibilitychange', () => { if (!document.hidden) envoyerAttente(); });
  setInterval(() => { if (!document.hidden && attente().length) envoyerAttente(); }, 60000);
  setTimeout(envoyerAttente, 2500);
  return Object.freeze({ majAccueil, ouvrir, voir(l) { courant = l; afficherPret(); allerA('scrPartager'); } });
})();
