/* RepèreMaps — volet « Transports en commun ».

   Toucher une proposition ouvre son détail ; « Démarrer » garde la liste
   verticale des étapes à l'écran. La carte et le guidage ne s'ouvrent que si
   on le demande : bouton carte d'une étape, ou « Navigation » pour la marche.
   Le volet se tire en trois hauteurs : plein, moitié, réduit. */
const TrajetTC = (() => {
  const HAUTEURS = ['mini', 'moitie', 'plein'];
  const ALERTE_DESCENTE_M = 400;   // « préparez-vous à descendre »
  const ECART_MAX_M = 150;         // plus loin : on ne prétend pas savoir où l'on est
  const E = {
    route: null, dest: null, nom: '', phase: 'ferme',   // ferme | apercu | encours | navigation
    departChoisi: false, hauteur: 'moitie', veille: null, minuteur: null,
    bornes: [], courant: -1, alertes: {}
  };
  const v = () => $('volet');
  const estLarge = () => window.matchMedia('(min-width:720px)').matches;
  const marche = (sg) => sg && sg.type === 'marche';

  /* ─── Hauteur du volet ─── */
  function pixels(h) {
    const ecran = window.innerHeight;
    if (h === 'plein') return Math.round(ecran - 56);
    if (h === 'moitie') return Math.round(ecran * 0.54);
    const fixe = ['voletPoignee', 'voletTete', 'voletActions', 'voletBande']
      .reduce((s, id) => s + ($(id).hidden ? 0 : $(id).offsetHeight), 0);
    return Math.min(fixe, Math.round(ecran * 0.45));
  }
  function regler(h) {
    E.hauteur = HAUTEURS.includes(h) ? h : 'moitie';
    v().dataset.hauteur = E.hauteur;
    v().classList.remove('tire');
    v().style.height = estLarge() ? '' : pixels(E.hauteur) + 'px';
    $('voletPoignee').setAttribute('aria-expanded', String(E.hauteur === 'plein'));
    placerCommandes();
  }
  // Les boutons de la carte restent au-dessus du volet (sauf plein écran).
  function placerCommandes() {
    const h = estLarge() ? 0 : pixels(E.hauteur === 'plein' ? 'moitie' : E.hauteur);
    document.documentElement.style.setProperty('--volet-h', h + 'px');
  }
  /* Hauteur choisie en relâchant : un geste vif passe au cran suivant, un
     geste lent s'arrête au cran le plus proche. vitesse en px/ms, + = vers le bas. */
  function cranSuivant(hauteurPx, vitesse, crans) {
    if (Math.abs(vitesse) > 0.5) {
      const liste = vitesse < 0 ? crans.filter((c) => c.px > hauteurPx - 1) : crans.filter((c) => c.px < hauteurPx + 1).reverse();
      if (liste.length) return liste[0].nom;
    }
    return crans.reduce((a, b) => (Math.abs(b.px - hauteurPx) < Math.abs(a.px - hauteurPx) ? b : a)).nom;
  }
  function brancherGestes() {
    const el = v(), corps = $('tTransport');
    let g = null;
    el.addEventListener('touchstart', (ev) => {
      if (estLarge() || ev.touches.length !== 1) { g = null; return; }
      const t = ev.touches[0];
      g = { y0: t.clientY, x0: t.clientX, h0: el.offsetHeight, y: t.clientY, t: ev.timeStamp, vit: 0, mode: null,
        dansCorps: corps.contains(ev.target) };
    }, { passive: true });
    el.addEventListener('touchmove', (ev) => {
      if (!g) return;
      const t = ev.touches[0], dy = t.clientY - g.y0, dx = t.clientX - g.x0;
      if (!g.mode) {
        if (Math.hypot(dx, dy) < 6) return;
        // Plein écran : la liste défile ; on ne tire le volet que depuis son sommet.
        const defile = g.dansCorps && E.hauteur === 'plein' && !(corps.scrollTop <= 0 && dy > 0);
        g.mode = Math.abs(dx) > Math.abs(dy) || defile ? 'laisser' : 'tirer';
        if (g.mode === 'tirer') el.classList.add('tire');
      }
      if (g.mode !== 'tirer') return;
      if (ev.cancelable) ev.preventDefault();
      const dt = Math.max(1, ev.timeStamp - g.t);
      g.vit = 0.6 * g.vit + 0.4 * ((t.clientY - g.y) / dt);
      g.y = t.clientY; g.t = ev.timeStamp;
      el.style.height = Math.max(120, Math.min(pixels('plein'), g.h0 - dy)) + 'px';
    }, { passive: false });
    const lacher = () => {
      if (g && g.mode === 'tirer') {
        regler(cranSuivant(el.offsetHeight, g.vit, HAUTEURS.map((nom) => ({ nom, px: pixels(nom) }))));
      }
      g = null;
    };
    el.addEventListener('touchend', lacher);
    el.addEventListener('touchcancel', lacher);
    // Souris, clavier, lecteur d'écran : la poignée suffit.
    $('voletPoignee').addEventListener('click', () => regler(E.hauteur === 'plein' ? 'mini' : (E.hauteur === 'moitie' ? 'plein' : 'moitie')));
    window.addEventListener('resize', () => { if (E.phase === 'apercu' || E.phase === 'encours') regler(E.hauteur); });
  }

  /* ─── Affichage ─── */
  function montrer(oui) {
    v().hidden = !oui;
    document.documentElement.classList.toggle('repere-volet-ouvert', oui);
  }
  function minutesRestantes() {
    const h = /^(\d{2}):(\d{2})$/.exec((E.route && E.route.heureArrivee) || '');
    if (!h) return null;
    const m = new Date();   // Abidjan est à UTC+0
    const reste = ((+h[1] * 60 + +h[2]) - (m.getUTCHours() * 60 + m.getUTCMinutes()) + 1440) % 1440;
    // Au-delà de la durée prévue (+ 30 min), l'heure est passée ou choisie pour plus tard.
    return reste * 60 > (E.route.duration || 0) + 1800 ? null : reste;
  }
  function majTete() {
    const reste = E.phase === 'encours' ? minutesRestantes() : null;
    $('voletDuree').textContent = fmt.duree(reste === null ? E.route.duration : reste * 60);
    $('voletArrivee').textContent = 'Arrivée à ' + (E.route.heureArrivee || '—');
  }
  function bande(texte) {
    $('voletBande').textContent = texte || '';
    $('voletBande').hidden = !texte;
  }
  function phase(p) {
    E.phase = p;
    v().dataset.phase = p;
    const encours = p === 'encours';
    $('voletDemarrer').hidden = encours || E.departChoisi;
    $('voletFin').hidden = !encours;
    $('voletFermer').hidden = encours;
    bande(encours ? 'Le trajet a débuté · Arrivée à ' + (E.route.heureArrivee || '—') : '');
  }
  function ouvrir(route, dest, nom, options) {
    arreterSuivi();
    Object.assign(E, { route, dest, nom, departChoisi: !!(options && options.departChoisi), courant: -1, alertes: {} });
    $('voletChaine').replaceChildren(chaineTransport(route));
    afficherChaineTransport(route);
    $('trajet').classList.remove('on');
    montrer(true);
    phase('apercu');
    majTete();
    $('tTransport').scrollTop = 0;
    regler('moitie');
    cadrer(route.geometry.coordinates);
  }
  // Retour à la liste des propositions.
  function revenir() {
    montrer(false);
    E.phase = 'ferme';
    $('trajet').classList.add('on');
  }
  function fermer() {
    arreterSuivi();
    if (v()) montrer(false);
    E.phase = 'ferme';
    E.route = null;
  }

  /* ─── Carte à la demande ─── */
  function cadrer(coords) {
    const pts = (coords || []).map((c) => [c[1], c[0]]);
    if (!pts.length) return;
    const large = estLarge();
    map.fitBounds(L.latLngBounds(pts), {
      paddingTopLeft: large ? [450, 70] : [36, 70],
      paddingBottomRight: large ? [60, 60] : [70, pixels(E.hauteur === 'plein' ? 'moitie' : E.hauteur) + 24],
      maxZoom: 17
    });
  }
  function voirEtape(i) {
    const sg = E.route && E.route.segments[i];
    if (!sg) return;
    regler('mini');
    cadrer(sg.coords);
  }

  /* ─── Navigation à pied, pour une seule étape ─── */
  function arretVise(i) {
    const suivant = E.route.segments[i + 1];
    if (suivant && !marche(suivant)) {
      return { nom: (suivant.arretDepart && suivant.arretDepart.nom) || 'Arrêt de bus', ligne: suivant.ligne };
    }
    return { nom: E.nom, ligne: '' };
  }
  function naviguer(i) {
    const sg = E.route && E.route.segments[i];
    if (!marche(sg) || !(sg.coords || []).length) return;
    const fin = sg.coords[sg.coords.length - 1];
    const vise = arretVise(i);
    const suivi = E.phase === 'encours';
    arreterSuivi();
    E.reprise = suivi ? 'encours' : 'apercu';
    E.vise = vise;
    E.phase = 'navigation';          // lireOptionsTrajet répond « pied » à partir d'ici
    montrer(false);
    afficherRoute({
      geometry: { type: 'LineString', coordinates: sg.coords },
      duration: sg.minutes * 60, distance: sg.metres,
      legs: [{ steps: (sg.etapes || []).concat([{ distance: 0, duration: 0, name: '',
        instructionTexte: vise.ligne ? 'Arrêt ' + vise.nom + '\u00a0: attendez le ' + vise.ligne + '.' : 'Vous êtes arrivé.',
        maneuver: { type: 'arrive', modifier: 'straight', location: fin } }]) }]
    }, { lat: fin[1], lng: fin[0] }, vise.nom, true);
    $('navNote').textContent = vise.ligne ? 'Vers l’arrêt du ' + vise.ligne : 'Dernière marche';
    $('btnDemarrer').disabled = false;
    Nav.demarrer();
  }
  /* « Quitter » ou arrivée à l'arrêt : on retrouve la liste, le trajet continue.
     Rend vrai quand la fin du guidage a été prise en charge ici. */
  function apresNavigation() {
    if (E.phase !== 'navigation') return false;
    Nav.arreter();
    const reprise = E.reprise;
    E.phase = 'apercu';
    afficherRoute(E.route, E.dest, E.nom, true);
    montrer(true);
    if (reprise === 'encours') demarrer(true);
    else { phase('apercu'); majTete(); regler('moitie'); }
    return true;
  }

  /* ─── Suivi du trajet, liste à l'écran ─── */
  function demarrer(reprise) {
    if (!E.route) return;
    phase('encours');
    majTete();
    regler('plein');
    if (!reprise) $('tTransport').scrollTop = 0;
    calculerBornes();
    E.minuteur = setInterval(majTete, 20000);
    if (!('geolocation' in navigator)) return;
    Position.pause();
    E.veille = navigator.geolocation.watchPosition(
      (p) => suivre({ lat: p.coords.latitude, lng: p.coords.longitude, precision: p.coords.accuracy }),
      (err) => { if (err.code === 1) toast('Sans GPS, la liste reste utilisable, mais sans alerte de descente.'); },
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 15000 });
  }
  // « Fin » arrête le suivi, pas la destination : retour au détail du trajet.
  function arreter() {
    arreterSuivi();
    terminerPartage();
    marquer(-1);
    phase('apercu');
    majTete();
    regler('moitie');
    cadrer(E.route.geometry.coordinates);
  }
  function arreterSuivi() {
    if (E.veille !== null) { navigator.geolocation.clearWatch(E.veille); E.veille = null; Position.reprendre(); }
    clearInterval(E.minuteur);
    E.minuteur = null;
  }
  // Fin de chaque étape, en mètres depuis le départ, sur le tracé complet.
  function calculerBornes() {
    let total = 0;
    E.bornes = E.route.segments.map((sg) => {
      for (let i = 1; i < (sg.coords || []).length; i++) {
        total += Nav.metres({ lat: sg.coords[i - 1][1], lng: sg.coords[i - 1][0] }, { lat: sg.coords[i][1], lng: sg.coords[i][0] });
      }
      return total;
    });
  }
  function suivre(pos) {
    if (E.phase !== 'encours' || !Nav.route) return;
    if (!dansZoneCouverte(pos.lat, pos.lng) || (Number.isFinite(pos.precision) && pos.precision > 120)) return;
    Geo.derniere = pos;
    if (marqueurMoi) marqueurMoi.setLatLng([pos.lat, pos.lng]);
    if (Nav.suiviCode && Date.now() - Nav.suiviDernierEnvoi > 12000) {
      Nav.suiviDernierEnvoi = Date.now();
      Api.suiviMettreAJour(Nav.suiviCode, pos.lat, pos.lng).catch(() => {});
    }
    const pr = Nav.progres(pos);
    if (pr.ecart > ECART_MAX_M) { marquer(-1); bande('Hors du trajet prévu · Arrivée prévue à ' + E.route.heureArrivee); return; }
    let i = E.bornes.findIndex((b) => pr.avance < b - 15);
    if (i < 0) i = E.bornes.length - 1;
    marquer(i);
    const sg = E.route.segments[i];
    const reste = Math.max(0, E.bornes[i] - pr.avance);
    if (marche(sg)) {
      const vise = arretVise(i), bus = E.route.segments[i + 1];
      bande('Marchez ' + fmt.distance(reste) + ' vers ' + vise.nom +
        (vise.ligne ? ' · ' + vise.ligne + ((bus.arretDepart && bus.arretDepart.heure) ? ' à ' + bus.arretDepart.heure : '') : ''));
      if (i === E.bornes.length - 1 && reste < 35) { Nav.dire('Vous êtes arrivé.'); toast('Arrivé à destination.'); finirTrajet(); }
      return;
    }
    const arret = (sg.arretArrivee && sg.arretArrivee.nom) || 'votre arrêt';
    bande(sg.ligne + ' · Descendez à ' + arret + ' dans ' + fmt.distance(reste));
    if (reste < ALERTE_DESCENTE_M && !E.alertes[i]) {
      E.alertes[i] = true;
      if (navigator.vibrate) navigator.vibrate([250, 120, 250]);
      Nav.dire('Préparez-vous à descendre : ' + arret + '.');
      toast('Préparez-vous à descendre : ' + arret);
    }
  }
  function marquer(i) {
    if (i === E.courant) return;
    E.courant = i;
    document.querySelectorAll('#tTransport .repere-frise > [data-etape]').forEach((li) => {
      const n = Number(li.dataset.etape);
      li.classList.toggle('fait', i >= 0 && n < i);
      li.classList.toggle('courant', n === i);
      if (n === i) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
    });
  }

  function brancher() {
    brancherGestes();
    $('voletFermer').addEventListener('click', revenir);
    $('voletDemarrer').addEventListener('click', () => demarrer(false));
    $('voletFin').addEventListener('click', arreter);
    $('voletPartager').addEventListener('click', () => $('btnPartagerTrajet').click());
    $('tTransport').addEventListener('click', (ev) => {
      const b = ev.target.closest('button[data-action]');
      if (!b) return;
      const i = Number(b.closest('[data-etape]').dataset.etape);
      if (b.dataset.action === 'carte') voirEtape(i); else naviguer(i);
    });
  }

  return {
    brancher, ouvrir, revenir, fermer, demarrer, naviguer, voirEtape, apresNavigation, regler, cranSuivant,
    enNavigation: () => E.phase === 'navigation',
    phase: () => E.phase,
    // Allure plausible pour le mode simulation : à pied, ou en bus.
    allureSimulee: () => (E.phase !== 'encours' ? 0 : (E.courant >= 0 && !marche(E.route.segments[E.courant]) ? 7 : 1.4))
  };
})();
if (typeof document !== 'undefined' && document.getElementById('volet')) TrajetTC.brancher();
if (typeof module !== 'undefined') module.exports = TrajetTC;
