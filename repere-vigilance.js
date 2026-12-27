/* RepèreMaps — prévenir et demander pendant qu'on roule.

   1. Un signalement est sur la route, devant : on l'annonce à la voix.
   2. On passe devant : « Toujours là ? », deux gros boutons, une fois.
   3. On n'avance presque plus depuis une minute et demie : « Ça bouchonne ? ».
   Aucune question ne bloque le guidage : sans réponse, elle disparaît.

   La réponse part avec l'identifiant tiré au hasard de ce téléphone, pour ne
   compter qu'une fois. Le serveur n'en garde qu'une empreinte par signalement. */
const Vigilance = (() => {
  'use strict';
  const LARGEUR = 45, RELECTURE = 60000, REPONSE = 14000, LENT = 2.2, LENT_MS = 90000, PAUSE_BOUCHON = 600000;
  const RAPIDES = ['embouteillage', 'accident', 'controle', 'inondation', 'route_coupee', 'danger'].filter(signalVisible);
  const DEVANT = { embouteillage: 'Embouteillage signalé', accident: 'Accident signalé', controle: 'Contrôle de police signalé', inondation: 'Route inondée signalée',
    route_coupee: 'Route coupée signalée', barrage: 'Barrage signalé', travaux: 'Travaux signalés', nid_de_poule: 'Nid-de-poule signalé',
    route_impraticable: 'Route impraticable signalée', feu_en_panne: 'Feu en panne signalé', danger: 'Danger signalé' };
  const type = (id) => SIGNAUX.find((s) => s.id === id) || SIGNAUX[SIGNAUX.length - 1];

  let alertes = new Map(), route = null, lu = 0, lecture = false, minuteur = null, battement = null, carte = null;
  let lentDepuis = null, bouchonDemande = 0, pointPanneau = null, avanceVue = 0;
  const miens = new Set();
  const enVehicule = () => ['voiture', 'moto'].includes(lireOptionsTrajet().mode);

  /* ─── La carte en bas de l'écran ─── */
  function fermer() {
    clearTimeout(minuteur);
    carte = null;
    if ($('navAlerte').hidden) return;
    $('navAlerte').hidden = true;
    if (Nav.actif && Nav.suiviAuto !== false) Nav.recentrer();
  }
  function montrer(o) {
    fermer();
    carte = o;
    $('navAlerteIcone').innerHTML = Icones.svg(o.icone, 26);
    $('navAlerteTitre').textContent = o.titre;
    $('navAlerteSous').textContent = o.sous || '';
    $('navAlerteSous').hidden = !o.sous;
    $('navAlerteBoutons').replaceChildren(...(o.boutons || []).map(([texte, faire]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = texte;
      b.addEventListener('click', () => { fermer(); faire(); });
      return b;
    }));
    $('navAlerteBoutons').hidden = !(o.boutons || []).length;
    $('navAlerte').hidden = false;
    if (Nav.suiviAuto !== false) Nav.recentrer();
    minuteur = setTimeout(fermer, o.duree || REPONSE);
  }
  /* La voix attend la fin de la consigne en cours, trois secondes au plus :
     sur certains iPhone, « speaking » reste vrai pour toujours. */
  let voix = null;
  function annoncer(texte) {
    clearTimeout(voix);
    const limite = Date.now() + 3000;
    (function essayer() {
      if (!Nav.actif) return;
      if ('speechSynthesis' in window && speechSynthesis.speaking && Date.now() < limite) { voix = setTimeout(essayer, 400); return; }
      Nav.dire(texte);
    })();
  }

  /* ─── Ce qui est sur la route, devant ─── */
  async function relire(pos) {
    if (lecture || navigator.onLine === false) return;
    lecture = true;
    lu = Date.now();
    try {
      const l = (await Api.alertes(pos.lat, pos.lng, 5000)).signalements || [];
      const avant = alertes;
      alertes = new Map(l.map((a) => [a.id, Object.assign({ dit: false, demande: false }, avant.get(a.id), { a, m: undefined })]));
    } catch (e) { /* le guidage continue sans alertes */ }
    lecture = false;
  }
  /* Abscisse du signalement sur le tracé, ou null s'il est dans une autre rue. */
  function situer(a, avance) {
    const l = Nav.route.ligne;
    let mieux = null;
    for (let i = 0; i < l.length - 1; i++) {
      if (Nav.cum[i + 1] < avance - 100) continue;
      const r = Nav.projeter(a, l[i], l[i + 1]);
      if (r.d <= LARGEUR && (!mieux || r.d < mieux.d - 5)) mieux = { d: r.d, m: Nav.cum[i] + r.t * (Nav.cum[i + 1] - Nav.cum[i]) };
    }
    return mieux ? mieux.m : null;
  }

  function suivre(pos, avance) {
    if (!Nav.actif || !Nav.route || !enVehicule()) return;
    avanceVue = avance;
    if (Date.now() - lu > RELECTURE) relire(pos);
    if (route !== Nav.route) { route = Nav.route; alertes.forEach((x) => { x.m = undefined; }); }
    const vitesse = Number.isFinite(Nav.vitesse) ? Nav.vitesse : 8;
    const virage = Nav.prochaine(avance).restant;
    const devant = [];
    alertes.forEach((x) => {
      if (x.m === undefined) x.m = situer(x.a, avance);
      if (x.m !== null) devant.push(x);
    });
    devant.sort((x, y) => x.m - y.m);
    for (const x of devant) {
      const reste = x.m - avance;
      // On y est : la question, une seule fois, jamais pour son propre signalement.
      if (reste <= 25 && reste > -150 && !x.demande && !miens.has(x.a.id)) {
        if (carte && carte.boutons) return;
        x.demande = x.dit = true;
        demander(x.a);
        return;
      }
      if (x.dit || miens.has(x.a.id) || reste <= 40 || reste > Math.max(300, Math.min(700, vitesse * 28))) continue;
      // La consigne de virage passe avant ; l'alerte attend, sauf si elle est tout près.
      if (virage < 180 && reste > 150) return;
      if (carte && carte.boutons) return;
      x.dit = true;
      const t = DEVANT[x.a.type] || 'Danger signalé';
      montrer({ icone: type(x.a.type).icone, titre: t, sous: 'Dans ' + fmt.distance(reste), duree: 8000 });
      annoncer(t + ' dans ' + fmt.distance(reste) + '.');
      return;
    }
  }
  function demander(a) {
    const t = type(a.type);
    montrer({ icone: t.icone, titre: t.nom + ' : toujours là ?',
      boutons: [['Non', () => repondre(a.id, false)], ['Oui', () => repondre(a.id, true)]] });
    annoncer('Toujours là ?');
  }
  async function repondre(id, oui) {
    try {
      const r = oui ? await Api.confirmer(id) : await Api.infirmer(id);
      Points.crediter('confirmation');
      if (r && r.retire) alertes.delete(id);
      toast('Merci, c’est noté.');
      chargerAlertes();
    } catch (e) {
      if (e && e.statut === 404) alertes.delete(id);
      else toast('Réponse non envoyée : pas de réseau.');
    }
  }

  /* ─── Signaler d'un appui ─── */
  async function envoyer(genre, pos) {
    if (!pos) { toast('Position inconnue pour le moment.'); return false; }
    try {
      const d = await Api.signaler({ type: genre, lat: pos.lat, lng: pos.lng, appareil: Store.appareil() });
      miens.add(d.id);
      if (!d.fusionne) Points.crediter('signal');
      chargerAlertes();
      return d;
    } catch (e) {
      toast(e && e.statut ? e.message : 'Signalement non envoyé : pas de réseau.');
      return false;
    }
  }
  async function signaler(genre, pos, vocal) {
    const d = await envoyer(genre, pos);
    if (!d) { if (vocal) annoncer('Signalement non envoyé.'); return; }
    const t = type(genre), fait = DEVANT[genre] || 'Danger signalé';
    if (genre === 'embouteillage') bouchonDemande = Date.now();
    if (d.fusionne) { toast('Déjà signalé, c’est confirmé.'); if (vocal) annoncer('Déjà signalé, merci.'); return; }
    if (vocal) annoncer(fait + '. Merci.');
    montrer({ icone: t.icone, titre: fait, duree: 7000,
      boutons: [['Annuler', () => Api.infirmer(d.id).then(() => { toast('Signalement retiré.'); chargerAlertes(); }).catch(() => toast('Annulation impossible : pas de réseau.'))]] });
  }
  function panneau() {
    // Le lieu est celui où l'on a appuyé, pas celui où l'on a fini de choisir.
    pointPanneau = Nav.dernierPoint;
    fermer();
    $('navSignaler').hidden = false;
  }
  const fermerPanneau = () => { $('navSignaler').hidden = true; };

  /* ─── Dire au lieu de toucher ───
     Le micro ne s'ouvre qu'au toucher du bouton. Une phrase claire part tout
     de suite, avec « Annuler » ; un autre lieu cité demande confirmation. */
  const REFUS = { passe: 'Signalez seulement ce que vous voyez maintenant.', libre: 'Tant mieux, rien n’est signalé.' };
  function entendu(texte) {
    const r = SignalVocal.lire(texte), ici = pointPanneau || Nav.dernierPoint;
    const confirmer = (id, titre) => {
      fermerPanneau();
      montrer({ icone: type(id).icone, titre, boutons: [['Non', () => {}], ['Oui', () => signaler(id, ici, true)]] });
      annoncer(titre);
    };
    if (!r) { toast('Pas compris. Réessayez ou touchez un bouton.'); return; }
    if (r.non) { fermerPanneau(); toast(REFUS[r.non]); return; }
    if (r.pluie) { confirmer('inondation', 'L’eau est montée sur la route ?'); return; }
    if (!signalVisible(r.type)) { toast('Ce signalement n’existe pas ici.'); return; }
    if (!r.sur) { confirmer(r.type, type(r.type).nom + ' ici même ?'); return; }
    fermerPanneau();
    signaler(r.type, ici, true);
  }
  Dicter.brancher($('navDire'), {
    texte(t, fini) { $('navDireTexte').textContent = t; if (fini) entendu(t); },
    message: toast,
    etat(actif) {
      if (actif && 'speechSynthesis' in window) speechSynthesis.cancel();
      $('navDireTexte').textContent = actif ? 'Je vous écoute…' : 'Dites ce que vous voyez';
    }
  });

  /* ─── « Ça bouchonne ? » ─── */
  function battre() {
    if (!Nav.actif || !Nav.route || !Nav.dernierPoint || !enVehicule()) { lentDepuis = null; return; }
    const v = Nav.vitesse, m = Date.now();
    // Arrêté, certains téléphones ne donnent plus de position : silence = immobile.
    const immobile = Nav.dernierTemps && m - Nav.dernierTemps > 15000;
    if (!immobile && !(Number.isFinite(v) && v < LENT)) { lentDepuis = null; return; }
    if (lentDepuis === null) { lentDepuis = m; return; }
    if (m - lentDepuis < LENT_MS || m - bouchonDemande < PAUSE_BOUCHON || carte || !$('navSignaler').hidden) return;
    // Au départ et à l'arrivée, on est à l'arrêt pour d'autres raisons.
    if (avanceVue < 150 || Nav.longueur - avanceVue < 250) return;
    if ([...alertes.values()].some((x) => x.a.type === 'embouteillage' && Nav.distanceM(x.a, Nav.dernierPoint) < 500)) return;
    bouchonDemande = m;
    lentDepuis = null;
    const ici = Nav.dernierPoint;
    montrer({ icone: 'car-front', titre: 'Ça bouchonne ?', boutons: [['Non', () => {}], ['Oui', async () => {
      if (!await envoyer('embouteillage', ici)) return;
      montrer({ icone: 'siren', titre: 'À cause d’un accident ?', boutons: [['Non', () => toast('Merci, bouchon signalé.')], ['Oui', () => signaler('accident', Nav.dernierPoint || ici)]] });
    }]] });
    annoncer('Ça bouchonne ?');
  }

  function demarrer() {
    alertes = new Map(); route = null; lu = 0; lentDepuis = null; avanceVue = 0;
    clearInterval(battement);
    battement = setInterval(battre, 5000);
    fermer(); fermerPanneau();
  }
  function arreter() { clearTimeout(voix); clearInterval(battement); battement = null; fermer(); fermerPanneau(); }

  $('navSignalerGrille').replaceChildren(...RAPIDES.map((id) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.type = id;
    b.innerHTML = Icones.svg(type(id).icone, 28) + '<span></span>';
    b.lastChild.textContent = type(id).nom;
    b.addEventListener('click', () => { fermerPanneau(); signaler(id, pointPanneau || Nav.dernierPoint); });
    return b;
  }));
  $('navSignalerFermer').addEventListener('click', fermerPanneau);
  return Object.freeze({ demarrer, arreter, suivre, panneau });
})();
