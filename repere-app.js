/* Repère CI — logique d'écran.
   Charge après repere-api.js, qui porte l'API, le magasin et les barèmes. */

/* Échappement HTML : toute valeur venue de l'API ou saisie par un utilisateur
   (libellés, commentaires, noms, GeoCodes, phrases) passe par ici avant d'être
   assemblée dans une chaîne HTML. Correctif d'audit du 25/11/2026 (XSS stockée). */
function echapper(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}


const S = {
  code: Store.lire('code', null),
  phrase: Store.lire('phrase', null),
  note: Store.lire('note', ''),
  reperes: [],
  alertes: [],
  nbLieux: null,
  echecLieux: false,     // vrai seulement après un échec : pendant le premier chargement, on charge
  filtre: '',
  user: Store.lire('user', null),
  signalChoisi: null
};

/* ═══ INCRUSTATIONS ═══ */
function toast(t) {
  const el = $('toast');
  el.textContent = t;
  el.classList.add('on');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('on'), 2800);
}

const feuille = $('feuille');
$('fFermer').addEventListener('click', () => feuille.classList.remove('on'));
feuille.addEventListener('click', (e) => { if (e.target === feuille) feuille.classList.remove('on'); });

function ouvrirFeuille(titre) {
  feuille.classList.remove('lieu');
  $('fTitre').textContent = titre;
  $('fCorps').innerHTML = '';
  feuille.classList.add('on');
  return $('fCorps');
}

/* Un champ étiqueté, monté dans un conteneur. Évite de répéter la même
   structure sept fois dans les formulaires. */
function champ(parent, etiquette, placeholder, multi) {
  const w = document.createElement('div');
  w.className = 'grp';
  const l = document.createElement('span');
  l.className = 'lab';
  l.textContent = etiquette;
  const f = document.createElement(multi ? 'textarea' : 'input');
  f.className = 'fld';
  f.placeholder = placeholder || '';
  w.append(l, f);
  parent.appendChild(w);
  return f;
}

/* ═══ NAVIGATION ENTRE ÉCRANS ═══ */
document.querySelectorAll('#tabs button').forEach((b) => {
  b.addEventListener('click', () => allerA(b.dataset.scr));
});

function allerA(id) {
  // L'onglet « Trajets » n'a pas d'écran propre : il ouvre la recherche d'itinéraire.
  if (!$(id)) return;
  // Sur ordinateur, le menu reste visible à côté de l'écran Trajets.
  if (id !== 'trajets' && window.RepereTrajets) RepereTrajets.fermer();
  document.querySelectorAll('.scr').forEach((x) => x.classList.remove('on'));
  $(id).classList.add('on');
  document.querySelectorAll('#tabs button').forEach((x) => {
    x.classList.toggle('on', x.dataset.scr === id);
  });
  if (id === 'scrCarte') setTimeout(() => map.invalidateSize(), 60);
  if (id === 'scrPartager' && typeof MonRepere !== 'undefined') MonRepere.ouvrir();
  if (id === 'scrCarte' && typeof MonRepere !== 'undefined') MonRepere.majAccueil();
  if (id === 'scrSignaler') noterPointSignal();
  if (id === 'scrLieux') majLieux();
  if (id === 'scrRoute') { majAlertes(); chargerStatsRoute(); }
  if (id === 'scrProfil') majProfil();
  if (id === 'scrContribution' && typeof Contribuer !== 'undefined') Contribuer.ouvrir();
}

// Liens « Ajouter un lieu » ailleurs dans l'appli.
document.addEventListener('click', (e) => {
  const a = e.target.closest && e.target.closest('[data-contribuer]');
  if (!a || typeof Contribuer === 'undefined') return;
  e.preventDefault();
  feuille.classList.remove('on');
  Contribuer.ajouterLieu();
});

$('btnAllerPartager').addEventListener('click', () => allerA('scrPartager'));
$('btnAllerLieux').addEventListener('click', () => allerA('scrLieux'));

/* ═══ CARTE ═══ */
const carre = (taille, couleur, plein) => L.divIcon({
  className: '', iconSize: [taille + 6, taille + 6], iconAnchor: [(taille + 6) / 2, (taille + 6) / 2],
  html: '<div style="width:' + (taille + 6) + 'px;height:' + (taille + 6) + 'px;border-radius:50%;' +
        'background:' + (plein ? couleur : '#fff') + ';border:3px solid ' + (plein ? '#fff' : couleur) + ';' +
        'box-shadow:0 2px 8px rgba(10,40,50,.25)' + (plein && taille >= 15 ? ',0 0 0 10px rgba(15,118,110,.16)' : '') + '"></div>'
});

/* Pastille orange avec le pictogramme du signalement. L'opacité dit la fiabilité. */
const iconeAlerte = (a) => L.divIcon({
  className: 'repere-alerte-carte', iconSize: [34, 34], iconAnchor: [17, 17],
  html: '<span style="opacity:' + Math.max(0.45, (a.fiabilite || 60) / 100).toFixed(2) + '">' +
    Icones.svg((SIGNAUX.find((x) => x.id === a.type) || { icone: 'triangle-alert' }).icone, 18) + '</span>'
});

// maxZoom explicite : le regroupement des marqueurs l'exige, et le fond
// vectoriel ne le fournit pas (contrairement aux tuiles images).
const map = L.map('map', { zoomControl: false, attributionControl: true, maxZoom: 20, minZoom: 3 })
  .setView([ABIDJAN.lat, ABIDJAN.lng], 14);
/* Les deux vues utilisent des données OSM réelles : la vue Repères
   privilégie les écoles, points de soin et autres lieux utiles.
   Elle ne prétend pas être une imagerie satellite. */
/* Fond « Plan » : vectoriel (FOND_VECTORIEL) quand le téléphone le permet.
   Les serveurs de tuiles d'OpenStreetMap interdisent l'usage intensif par
   une application : ils ne servent plus qu'en repli. */
function webglDisponible() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch (e) { return false; }
}
function creerFondPlan(options) {
  if (L.maplibreGL && window.maplibregl && webglDisponible()) {
    const o = Object.assign({ attribution: FOND_VECTORIEL.attribution }, options || {});
    const couche = L.maplibreGL({ style: FOND_VECTORIEL.style });
    let mention = o.attribution;
    // La licence ODbL impose la mention : le greffon ne la transmet pas au
    // contrôle d'attribution de Leaflet, on la fournit nous-mêmes.
    couche.getAttribution = () => mention;
    // Nos tuiles injoignables : une seule bascule vers le style de secours.
    let bascule = false;
    function basculer() {
      const m = couche.getMaplibreMap && couche.getMaplibreMap();
      if (bascule || !m) return;
      bascule = true;
      m.setStyle(FOND_VECTORIEL.secours);
      if (couche._map) couche._map._styleFond = FOND_VECTORIEL.secours;
      if (o.attribution) {
        const ctl = couche._map && couche._map.attributionControl;
        if (ctl) ctl.removeAttribution(mention);
        mention = FOND_VECTORIEL.attributionSecours;
        if (ctl) ctl.addAttribution(mention);
      }
    }
    couche.on('add', () => {
      const m = couche.getMaplibreMap && couche.getMaplibreMap();
      if (!m) return;
      // Le style lui-même ne se charge pas.
      m.on('error', (e) => {
        if (e && !e.tile && /reperemaps-(style|nuit)/.test(String(e.error && e.error.url || ''))) basculer();
      });
      // Notre serveur de tuiles répond-il ? Une tuile isolée en erreur ne
      // compte pas : seule la description des tuiles (TileJSON) est testée.
      fetch(FOND_VECTORIEL.tilejson, { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
        .then((j) => { if (!j || !Array.isArray(j.tiles)) throw new Error('TileJSON illisible'); })
        // Sans réseau, le secours ne répondrait pas non plus : garder notre
        // carte, que la réserve du téléphone peut encore afficher.
        .catch(() => fetch(FOND_VECTORIEL.secours).then((r) => { if (r.ok) basculer(); }).catch(() => {}));
    });
    return couche;
  }
  return L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '© <a href="https://www.openstreetmap.org/copyright">les contributeurs OpenStreetMap</a>',
    maxZoom: 20, maxNativeZoom: 19
  });
}
const fondPlan = creerFondPlan();

/* Carte de nuit, comme une appli de navigation : de 19 h à 6 h (heure du
   téléphone), la carte passe en bleu nuit pour ne pas éblouir.
   ?nuit=1 ou ?nuit=0 force le choix (mémorisé) ; ?nuit=auto revient à l'heure. */
let choixNuit = 'auto';
try {
  const q = new URLSearchParams(location.search).get('nuit');
  if (q === '1' || q === '0' || q === 'auto') localStorage.setItem('repere-nuit', q);
  choixNuit = localStorage.getItem('repere-nuit') || 'auto';
} catch (e) { /* réglage par défaut */ }
function estNuit(d) {
  if (choixNuit === '1') return true;
  if (choixNuit === '0') return false;
  const h = (d || new Date()).getHours();
  return h >= 19 || h < 6;
}
function appliquerJourNuit() {
  const nuit = estNuit();
  document.documentElement.classList.toggle('repere-nuit', nuit);
  document.querySelector('meta[name="theme-color"]').content = nuit ? '#121B24' : '#F5F8F9';
  if (!map.estMapLibre || !FOND_VECTORIEL.styleNuit) return;
  const voulu = nuit ? FOND_VECTORIEL.styleNuit : FOND_VECTORIEL.style;
  const g = map.getMaplibreMap();
  // Pas de bascule si l'on est passé sur la carte de secours (nos tuiles en panne).
  if (map._styleFond !== FOND_VECTORIEL.style && map._styleFond !== FOND_VECTORIEL.styleNuit) return;
  if (map._styleFond === voulu) return;
  fondPlan.options.style = voulu;
  map._styleFond = voulu;
  g.setStyle(voulu);
}
if (map.estMapLibre) Pays.suivreCarte(map.getMaplibreMap());
// Dès le départ, la carte se charge directement dans les bonnes couleurs.
if (map.estMapLibre && fondPlan.options && FOND_VECTORIEL.styleNuit && estNuit()) {
  fondPlan.options.style = FOND_VECTORIEL.styleNuit;
}
/* « Détaillé » : avec MapLibre, c'est notre propre carte, mêmes couleurs,
   avec plus de lieux, les noms des petites rues plus tôt, les numéros de
   rue et des bâtiments plus marqués. Sans WebGL (Leaflet), repli sur les
   images du style HOT. */
function creerDetailVectoriel() {
  const g = map.getMaplibreMap();
  const couche = L.layerGroup();
  let actif = false, orig = null;
  function appliquer() {
    try {
      if (actif && !orig && g.getLayer('pois')) {
        orig = {
          filtre: g.getFilter('pois'),
          adresses: g.getLayer('address_label') ? g.getLayer('address_label').minzoom || 0 : null,
          rues: g.getLayer('roads_labels_minor') ? g.getLayer('roads_labels_minor').minzoom || 0 : null,
          opacite: g.getPaintProperty('buildings', 'fill-opacity'),
          couleur: g.getPaintProperty('buildings', 'fill-color')
        };
        if (orig.filtre) g.setFilter('pois', JSON.parse(JSON.stringify(orig.filtre)
          .replace('["+",["get","min_zoom"],0]', '["-",["get","min_zoom"],2]')));
        if (orig.adresses !== null) g.setLayerZoomRange('address_label', 16, 24);
        if (orig.rues !== null) g.setLayerZoomRange('roads_labels_minor', 13.5, 24);
        if (g.getLayer('buildings')) {
          g.setPaintProperty('buildings', 'fill-opacity', 0.9);
          g.setPaintProperty('buildings', 'fill-color', '#D2DAD7');
        }
      } else if (!actif && orig) {
        if (orig.filtre) g.setFilter('pois', orig.filtre);
        if (orig.adresses !== null) g.setLayerZoomRange('address_label', orig.adresses, 24);
        if (orig.rues !== null) g.setLayerZoomRange('roads_labels_minor', orig.rues, 24);
        if (g.getLayer('buildings')) {
          g.setPaintProperty('buildings', 'fill-opacity', orig.opacite);
          g.setPaintProperty('buildings', 'fill-color', orig.couleur);
        }
        orig = null;
      }
    } catch (e) { /* style pas encore prêt : « style.load » réappliquera */ }
  }
  couche.on('add', () => { actif = true; appliquer(); });
  couche.on('remove', () => { actif = false; appliquer(); });
  g.on('style.load', () => { orig = null; if (actif) appliquer(); });
  couche.detailActif = () => actif && !!orig;
  // Même carte que « Par défaut » : même mention obligatoire (licence ODbL).
  couche.getAttribution = () => FOND_VECTORIEL.attribution;
  return couche;
}
const fondDetails = map.estMapLibre ? creerDetailVectoriel() : L.tileLayer('https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png', {
  attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · style <a href="https://www.hotosm.org/">HOT</a> · hébergement OSM France',
  maxZoom: 19, subdomains: 'abc'
});
const fondsCarte = { plan: fondPlan, details: fondDetails };
let fondActif = Store.lire('fondCarte', 'plan') === 'details' ? 'details' : 'plan';
// MapLibre : notre carte est le style même de la carte. Elle reste chargée
// dessous quand on choisit « Détails » ou « Satellite » : si ces images ne
// s'affichent pas, on voit au moins nos rues, jamais un écran vide.
if (map.estMapLibre && fondActif !== 'plan') { fondPlan.addTo(map); map.removeLayer(fondPlan); }
fondsCarte[fondActif].addTo(map);
map.attributionControl.setPrefix('');
appliquerJourNuit();
setInterval(appliquerJourNuit, 5 * 60 * 1000);

/* Un seul aiguillage pour les trois types de carte (Par défaut, Détaillé,
   Satellite). Avant, Satellite avait le sien : revenir à « Par défaut »
   après Satellite ne faisait rien, et « Détaillé » s'empilait dessous. */
function choisirFondCarte(type) {
  if (!(type in fondsCarte)) return;
  if (type === 'satellite' && window.Repere3D && window.Repere3D.isActive && window.Repere3D.isActive()) {
    window.Repere3D.leave();
  }
  // Retirer tous les autres fonds affichés, quel que soit l'état mémorisé.
  for (const [nom, couche] of Object.entries(fondsCarte)) {
    if (nom !== type && map.hasLayer(couche)) map.removeLayer(couche);
  }
  // MapLibre : la carte de base reste toujours chargée (voir plus haut).
  if (map.estMapLibre && type === 'plan' && !map.hasLayer(fondPlan)) fondPlan.addTo(map);
  if (!map.hasLayer(fondsCarte[type])) {
    fondsCarte[type].addTo(map);
    if (fondsCarte[type].bringToBack) fondsCarte[type].bringToBack();
  }
  fondActif = type;
  Store.ecrire('fondCarte', type);
  $('repereMapPlan').setAttribute('aria-pressed', String(type === 'plan'));
  $('repereMapDetail').setAttribute('aria-pressed', String(type === 'details'));
  const sat = document.querySelector('[data-fond="satellite"]');
  if (sat) sat.setAttribute('aria-pressed', String(type === 'satellite'));
}
$('repereMapPlan').addEventListener('click', () => choisirFondCarte('plan'));
$('repereMapDetail').addEventListener('click', () => choisirFondCarte('details'));
choisirFondCarte(fondActif);

/* Regroupement natif via Leaflet.markercluster, avec repli sans plugin.
   Les lieux se séparent progressivement au zoom : 200 repères ne cachent
   plus les rues lorsque l'utilisateur explore un quartier. */
// MapLibre : repères dessinés par la carte (fluide, voir repere-lieux-gl.js).
const lieuxGL = !!(map.estMapLibre && window.CoucheLieuxGL);
const coucheLieux = lieuxGL
  ? new CoucheLieuxGL({ surClic: (l) => { if (!Nav.actif && !document.documentElement.classList.contains('repere-pointage')) ouvrirFicheLieu(l, true); } }).addTo(map)
  : typeof L.markerClusterGroup === 'function'
  ? L.markerClusterGroup({
      maxClusterRadius: zoom => zoom < 13 ? 72 : zoom < 16 ? 58 : 42,
      disableClusteringAtZoom: 18,
      spiderfyOnMaxZoom: true,
      showCoverageOnHover: false,
      zoomToBoundsOnClick: true,
      chunkedLoading: true,
      iconCreateFunction(cluster) {
        return L.divIcon({
          html: '<span>' + cluster.getChildCount() + '</span>',
          className: 'repere-cluster',
          iconSize: L.point(42, 42)
        });
      }
    }).addTo(map)
  : L.layerGroup().addTo(map);
const coucheAlertes = L.layerGroup().addTo(map);
const coucheAlternatives = L.layerGroup().addTo(map);
const coucheTrajet = L.layerGroup().addTo(map);
let coucheParcourue = null; // Portion réellement suivie grâce aux relevés GPS.
let lignesRestantes = [];   // Tracé encore à parcourir (se raccourcit en guidage).
const coucheSignaux = L.layerGroup().addTo(map);
/* Flèche de manœuvre dessinée sur la route, comme dans une appli de
   navigation : un trait blanc de 35 m avant le carrefour à 30 m après,
   terminé par une pointe, et une bulle avec le nom de la route prise.
   Affichée à moins de 700 m du virage. */
const coucheManoeuvre = L.layerGroup().addTo(map);
let flecheManoeuvreIndice = null;
function effacerFlecheManoeuvre() {
  coucheManoeuvre.clearLayers();
  flecheManoeuvreIndice = null;
}
function manoeuvreVisible(etape) {
  const m = (etape && etape.maneuver) || {};
  if (!etape || m.type === 'arrive' || m.type === 'depart' || m.type === 'new name') return false;
  return !((m.type === 'continuez' || m.type === 'notification') && (!m.modifier || m.modifier === 'straight'));
}
function majFlecheManoeuvre(indice, restant) {
  const etape = Nav.route && Nav.route.etapes ? Nav.route.etapes[indice] : null;
  if (!manoeuvreVisible(etape) || !(restant < 700) || !Nav.offsets) {
    if (flecheManoeuvreIndice !== null) effacerFlecheManoeuvre();
    return;
  }
  if (flecheManoeuvreIndice === indice) return;
  effacerFlecheManoeuvre();
  flecheManoeuvreIndice = indice;
  const a = Nav.offsets[indice];
  const pts = tronconTrace(Math.max(0, a - 35), Math.min(Nav.longueur, a + 30));
  if (pts.length < 2) return;
  const largeur = map.getContainer().clientWidth || 390;
  const epais = epaisseurGuidage(largeur);
  L.polyline(pts, { color: '#0B3B33', weight: epais, opacity: .35, interactive: false,
    lineCap: 'round', lineJoin: 'round' }).addTo(coucheManoeuvre);
  L.polyline(pts, { color: '#FFFFFF', weight: Math.max(5, epais - 4), opacity: 1, interactive: false,
    lineCap: 'round', lineJoin: 'round' }).addTo(coucheManoeuvre);
  const n = pts.length;
  const cap = Nav.capEntre({ lat: pts[n - 2][0], lng: pts[n - 2][1] }, { lat: pts[n - 1][0], lng: pts[n - 1][1] });
  const t = epais + 12;
  const pointe = '<svg viewBox="0 0 24 24" width="' + t + '" height="' + t + '" aria-hidden="true">' +
    '<path d="M12 3 21 20 12 15 3 20z" fill="#fff" stroke="#0B3B33" stroke-width="1.5" stroke-linejoin="round"/></svg>';
  // MapLibre tourne la pointe avec la carte ; Leaflet (nord en haut) la tourne ici.
  L.marker(pts[n - 1], {
    icon: L.divIcon({ className: 'repere-manoeuvre-pointe', iconSize: [t, t], iconAnchor: [t / 2, t / 2],
      html: map.estMapLibre ? pointe : '<span style="display:block;transform:rotate(' + cap + 'deg)">' + pointe + '</span>' }),
    interactive: false, keyboard: false, rotationCarte: map.estMapLibre ? cap : undefined
  }).addTo(coucheManoeuvre);
  const nom = String(etape.name || '').trim();
  if (nom) {
    const ici = tronconTrace(a, Math.min(Nav.longueur, a + 1))[0] || pts[Math.floor(n / 2)];
    const bulle = document.createElement('span');
    bulle.textContent = nom;
    // Sous le carrefour, du côté opposé au virage : elle ne cache ni la route
    // prise, ni la route d'arrivée, ni le bandeau du haut.
    const versGauche = String((etape.maneuver || {}).modifier || '').indexOf('left') !== -1;
    L.marker(ici, {
      icon: L.divIcon({ className: 'repere-bulle-manoeuvre ' + (versGauche ? 'repere-bulle-droite' : 'repere-bulle-gauche'),
        iconSize: [0, 0], iconAnchor: [0, 0], html: bulle }),
      interactive: false, keyboard: false
    }).addTo(coucheManoeuvre);
  }
}
let jetonSignaux = 0;
/* Pictogrammes de signalisation dessinés ici (pas d'icône de feu chez Lucide). */
const PICTOS_SIGNAUX = {
  feu: '<svg viewBox="0 0 14 26" width="12" height="22" aria-hidden="true"><rect x="1" y="1" width="12" height="24" rx="4" fill="#1F2933" stroke="#fff" stroke-width="1.5"/><circle cx="7" cy="7" r="2.6" fill="#EF4444"/><circle cx="7" cy="13" r="2.6" fill="#F59E0B"/><circle cx="7" cy="19" r="2.6" fill="#22C55E"/></svg>',
  stop: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M8 1h8l7 7v8l-7 7H8l-7-7V8z" fill="#DC2626" stroke="#fff" stroke-width="1.5"/><text x="12" y="14.6" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-size="7.2" font-weight="700" fill="#fff">STOP</text></svg>',
  cedez: '<svg viewBox="0 0 24 22" width="20" height="18" aria-hidden="true"><path d="M2 2h20L12 20z" fill="#fff" stroke="#DC2626" stroke-width="3" stroke-linejoin="round"/></svg>'
};
function iconeSignal(type) {
  return L.divIcon({ className: 'repere-signal repere-signal-' + type, iconSize: [22, 24], iconAnchor: [11, 12],
    html: PICTOS_SIGNAUX[type] || PICTOS_SIGNAUX.feu });
}
/* « 3 feux · 1 stop » — ce que contient OpenStreetMap, pas un relevé de terrain. */
function texteSignaux(c) {
  const parts = [];
  if (c.feu) parts.push(c.feu + (c.feu > 1 ? ' feux' : ' feu'));
  if (c.stop) parts.push(c.stop + (c.stop > 1 ? ' stops' : ' stop'));
  if (c.cedez) parts.push(c.cedez + ' cédez-le-passage');
  return parts.join(' · ');
}
/* Feux et stops : visibles de près seulement (zoom 15 et plus), sinon ils
   s'entassent le long du tracé en vue d'ensemble. */
const ZOOM_SIGNAUX = 15;
function majVisibiliteSignaux() {
  const c = map.getContainer && map.getContainer();
  if (c) c.classList.toggle('repere-signaux-loin', map.getZoom() < ZOOM_SIGNAUX);
}
map.on('zoomend', majVisibiliteSignaux);
async function chargerSignaux(ligne) {
  majVisibiliteSignaux();
  const jeton = ++jetonSignaux;
  coucheSignaux.clearLayers();
  const zone = $('tSignaux');
  if (zone) { zone.hidden = true; zone.textContent = ''; }
  if (!ligne || ligne.length < 2 || typeof Api === 'undefined' || !Api.signauxTrajet) return;
  // Un point sur n suffit : le serveur tolère 20 m autour du tracé.
  const pas = Math.max(1, Math.ceil(ligne.length / 1500));
  const pts = ligne.filter((_, i) => i % pas === 0);
  if (pts[pts.length - 1] !== ligne[ligne.length - 1]) pts.push(ligne[ligne.length - 1]);
  let r;
  try { r = await Api.signauxTrajet(pts.map((q) => [+q[0].toFixed(6), +q[1].toFixed(6)])); }
  catch (e) { return; }
  if (jeton !== jetonSignaux || !r || !Array.isArray(r.signaux)) return;
  r.signaux.forEach((sg) => {
    L.marker([sg.lat, sg.lng], { icon: iconeSignal(sg.type), interactive: false, keyboard: false,
      title: sg.libelle || '' }).addTo(coucheSignaux);
  });
  if (Nav.route) Nav.route.signaux = r.signaux;
  const texte = texteSignaux(r.comptes || {});
  if (zone && texte) {
    zone.textContent = texte;
    zone.title = 'D’après OpenStreetMap, peut être incomplet';
    zone.hidden = false;
  }
}
let marqueurMoi = null;
/* Barre du bas pendant le guidage : temps et distance restants, heure
   d'arrivée (sans trafic en temps réel), Recentrer et Quitter. */
/* Vitesse actuelle (GPS), affichée en bas à gauche pendant le guidage. */
function majVitesse() {
  const z = $('navVitesse');
  if (!z) return;
  z.hidden = !Nav.actif;
  const v = Number.isFinite(Nav.vitesse) ? Math.round(Nav.vitesse * 3.6) : null;
  $('navVitesseVal').textContent = v === null ? '--' : String(v);
  // Panneau de limite, seulement là où la route en a une dans OSM.
  const panneau = $('navLimite');
  if (!panneau) return;
  const lim = (Nav.actif && Nav.route && Nav.dernierPoint && typeof RepereVoies !== 'undefined')
    ? RepereVoies.limite(Nav.route.maxspeed, Nav.cum, Nav.progres(Nav.dernierPoint).avance) : null;
  panneau.hidden = lim === null;
  if (lim !== null) panneau.textContent = String(lim);
  z.classList.toggle('depasse', lim !== null && RepereVoies.depasse(v, lim));
}
function majBarreGuidage(avance) {
  if (!Nav.route || !Nav.longueur) return;
  const reste = Math.max(0, Nav.longueur - (Number(avance) || 0));
  const part = Nav.longueur ? reste / Nav.longueur : 1;
  const secondes = (Nav.route.duree || 0) * part;
  $('navTemps').textContent = fmt.duree(secondes);
  $('navDistance').textContent = fmt.distance(reste);
  $('navArrivee').textContent = fmt.heure(new Date(Date.now() + secondes * 1000));
  // Prochain feu ou stop à moins de 300 m : annoncé dans le bandeau.
  const fait = Number(avance) || 0;
  // Entre 15 et 300 m seulement : « dans 0 m » n'apprend rien au conducteur.
  const proch = (Nav.route.signaux || []).find((sg) => sg.a_m - fait >= 15);
  if (proch && proch.a_m - fait <= 300) {
    etatSignalGPS((proch.libelle || 'Feu tricolore') + ' dans ' + fmt.distance(proch.a_m - fait), 'active');
  }
}
/* Marqueur de guidage : flèche orientée dans le sens de marche (la carte,
   elle, reste orientée au nord : Leaflet ne sait pas la faire tourner). */
/* VUE-DYNAMIQUE-DEBUT
   Cadrage de conduite : le bout de trajet jusqu'au prochain vrai virage (et
   un peu au-delà, pour voir de quel côté on part) remplit l'écran entre le
   bandeau du haut et la barre du bas. Virage loin : la carte s'éloigne pour
   le montrer en entier ; virage proche : elle se rapproche. Vue à plat.
   points : [[devant, côté], …] en mètres dans le repère du conducteur.
   ecran : { haut, ancre, largeur } en pixels — haut : bas du bandeau ;
   ancre : hauteur où se trouve la flèche. Rend un zoom en niveaux Leaflet. */
const ZOOM_CADRAGE_MIN = 15;
const ZOOM_CADRAGE_MAX = 18.5;
/* Palier de zoom (pas d'un demi-niveau, arrondi vers le bas pour que le
   tronçon tienne toujours à l'écran). On recule tout de suite si le tronçon
   ne tient plus ; on ne se rapproche que si le gain dépasse 0,75 niveau :
   pas de zoom qui « respire » à chaque relevé. */
function palierZoom(actuel, ideal) {
  if (!Number.isFinite(ideal)) return actuel;
  const cible = Math.floor(ideal * 2) / 2;
  if (!Number.isFinite(actuel)) return cible;
  if (ideal < actuel - 0.1) return cible;
  if (ideal - actuel >= 0.75) return cible;
  return actuel;
}
/* Rotation douce de la carte : au plus 30° par relevé, et on ignore les
   écarts de moins de 4° (tremblement du GPS). Angles en degrés, 0 = nord. */
function capLisse(actuel, cible) {
  if (!Number.isFinite(cible)) return actuel;
  if (!Number.isFinite(actuel)) return (cible + 360) % 360;
  let d = ((cible - actuel + 540) % 360) - 180;
  if (Math.abs(d) < 4) return actuel;
  d = Math.max(-30, Math.min(30, d));
  return (actuel + d + 360) % 360;
}
function zoomCadrage(points, ecran, lat, vitesse) {
  const v = Number.isFinite(vitesse) && vitesse > 0 ? vitesse : 0;
  // Toujours au moins 120 m, et une douzaine de secondes de route devant soi.
  let devant = Math.max(120, v * 12), cote = 0;
  (points || []).forEach((q) => {
    if (q[0] > devant) devant = q[0];
    if (Math.abs(q[1]) > cote) cote = Math.abs(q[1]);
  });
  // Un peu d'air sous le bandeau et sur les côtés : le virage ne colle pas au bord.
  const marge = 40;
  const espaceDevant = Math.max(80, ecran.ancre - ecran.haut - marge);
  const espaceCote = Math.max(60, ecran.largeur / 2 - 24);
  const metresParPixel = Math.max(devant / espaceDevant, cote / espaceCote);
  const z = Math.log2(156543.03392 * Math.cos(lat * Math.PI / 180) / metresParPixel);
  return Math.round(Math.max(ZOOM_CADRAGE_MIN, Math.min(ZOOM_CADRAGE_MAX, z)) * 100) / 100;
}
/* VUE-DYNAMIQUE-FIN */
function capAffiche(cap) {
  if (!Number.isFinite(cap) || !map.estMapLibre) return cap;
  // En suivi, la flèche est dessinée par rapport à l'orientation que prend la carte.
  if (Nav.suiviAuto !== false && Nav.actif && Number.isFinite(Nav.capCarte)) return cap - Nav.capCarte;
  return cap - map.getBearing();
}
function flecheNavigation(cap) {
  const angle = Number.isFinite(cap) ? cap : 0;
  // Bien visible d'un coup d'œil : environ un neuvième de la largeur d'écran.
  const largeur = (map.getContainer && map.getContainer().clientWidth) || 390;
  const t = Math.round(Math.min(56, Math.max(38, largeur * 0.11)));
  // Chevron dans un halo, comme une appli de navigation.
  const forme = Number.isFinite(cap)
    ? '<circle cx="12" cy="12" r="11.5" fill="#0F766E" fill-opacity=".2"/>' +
      '<path d="M12 4.2 18.6 18.4 12 14.8 5.4 18.4z" fill="#0F766E" stroke="#fff" stroke-width="1.7" stroke-linejoin="round"/>'
    : '<circle cx="12" cy="12" r="7" fill="#0F766E" stroke="#fff" stroke-width="3"/>';
  // Nom de la rue où l'on roule, sous la flèche (il ne tourne pas avec elle).
  const rue = Nav.actif && Nav.rueActuelle
    ? '<span class="repere-rue-actuelle">' + echapper(Nav.rueActuelle) + '</span>' : '';
  return L.divIcon({
    className: 'repere-nav-fleche', iconSize: [t, t], iconAnchor: [t / 2, t / 2],
    html: '<span style="position:relative;display:block;width:' + t + 'px;height:' + t + 'px">' +
      '<span style="display:block;width:' + t + 'px;height:' + t + 'px;transform:rotate(' + angle + 'deg)">' +
      '<svg viewBox="0 0 24 24" width="' + t + '" height="' + t + '" aria-hidden="true">' + forme + '</svg></span>' +
      rue + '</span>'
  });
}
let marqueurDest = null;

/* ═══ FILTRES DE CATÉGORIE ═══
   Montés dans une bande qui défile ; l'étiquette reste courte pour qu'aucun
   mot ne soit coupé. */
const bandeFiltres = document.createElement('div');
bandeFiltres.className = 'filtres';
const ICONES_FILTRES = { pharmacie: 'cross', marche: 'store', ecole: 'graduation-cap', sante: 'stethoscope',
  commerce: 'shopping-bag', restaurant: 'utensils', station: 'fuel', banque: 'landmark', hotel: 'lit', connu: 'etoile' };
// En premier, à côté de la recherche : on peut demander comme on parle.
const puceAssistant = document.createElement('button');
puceAssistant.type = 'button';
puceAssistant.id = 'btnAssistant';
puceAssistant.className = 'chip repere-chip-assistant';
puceAssistant.innerHTML = Icones.svg('message', 16) + '<span>Assistant</span>';
bandeFiltres.appendChild(puceAssistant);
CATEGORIES.forEach((c) => {
  const b = document.createElement('button');
  b.className = 'chip' + (c.id === S.filtre ? ' acc' : '');
  b.innerHTML = (ICONES_FILTRES[c.id] ? Icones.svg(ICONES_FILTRES[c.id], 16) : '') + '<span></span>';
  b.querySelector('span').textContent = c.nom;
  b.dataset.cat = c.id;
  b.addEventListener('click', () => {
    S.filtre = c.id;
    bandeFiltres.querySelectorAll('.chip').forEach((x) => x.classList.toggle('acc', x.dataset.cat === S.filtre));
    majPuceGarde();
    // « De garde » apparaît au bord de l'écran : on fait glisser la bande jusqu'à elle.
    if (!puceGarde.hidden) bandeFiltres.scrollTo({ left: b.offsetLeft - 12, behavior: 'smooth' });
    chargerLieux();
  });
  bandeFiltres.appendChild(b);
});
document.querySelector('#scrCarte .mapwrap').appendChild(bandeFiltres);

/* ═══ PHARMACIES DE GARDE ═══
   Le tour de garde appartient à l'UNPPCI : sans son accord écrit, on ouvre sa
   page, on ne recopie rien. Il ne concerne que la Côte d'Ivoire. */
const Garde = {
  ici(p) { return p.lat >= CI.latMin && p.lat <= CI.latMax && p.lng >= CI.lngMin && p.lng <= CI.lngMax; },
  ouvrir() {
    const c = ouvrirFeuille('Pharmacies de garde');
    const t = document.createElement('p');
    t.className = 'repere-place-description';
    t.textContent = 'L’union des pharmaciens (UNPPCI) publie la liste officielle chaque mois. Elle s’ouvre sur son site. Appelez la pharmacie avant de vous déplacer.';
    const a = document.createElement('a');
    a.className = 'cta';
    a.id = 'gardeOfficielle';
    a.href = 'https://www.unppci.org';
    a.target = '_blank';
    a.rel = 'noopener';
    a.textContent = 'Voir la liste officielle';
    c.append(t, a);
  }
};
const puceGarde = document.createElement('button');
puceGarde.type = 'button';
puceGarde.id = 'btnGarde';
puceGarde.className = 'chip';
puceGarde.hidden = true;
puceGarde.innerHTML = Icones.svg('clock', 16) + '<span>De garde</span>';
puceGarde.addEventListener('click', Garde.ouvrir);
bandeFiltres.querySelector('[data-cat="pharmacie"]').after(puceGarde);
function majPuceGarde() { puceGarde.hidden = S.filtre !== 'pharmacie' || !Garde.ici(map.getCenter()); }
map.on('moveend', majPuceGarde);

/* ═══ REPÈRES SUR LA CARTE ═══ */
/* ═══ CONNEXION LENTE ═══
   Prévenir une seule fois par session, seulement si rien n'a répondu après
   quelques secondes : sans message, c'est indiscernable d'une panne. */
let reveilMinuteur = setTimeout(() => {
  reveilMinuteur = null;
  if (navigator.onLine !== false) toast('Connexion lente. Les lieux arrivent…');
}, 4000);
function serveurEstReveille() {
  if (reveilMinuteur) { clearTimeout(reveilMinuteur); reveilMinuteur = null; }
}

let chargeEnCours = null;
/* Les lieux référencés couvrent la Côte d'Ivoire et les villes pilotes
   (Lomé, Dakar). La carte OSM, elle, peut être explorée partout : éviter les
   requêtes hors couverture et expliquer clairement l'absence de repères. */
function carteDansCI() {
  const c = map.getCenter();
  return lieuxDisponibles(c.lat, c.lng);
}
/* Les signalements, eux, sont acceptés par l'API dans les 16 pays couverts. */
function carteDansZoneCouverte() {
  const c = map.getCenter();
  return dansZoneCouverte(c.lat, c.lng);
}
/* Marqueurs nommés, lisibles au zoom rapproché. Aucun nom API n'entre
   dans du HTML : les libellés sont toujours ajoutés par textContent. */
function iconeLieu(lieu) {
  const p = ReperePoi.profil(lieu);
  return L.divIcon({
    className: 'repere-marker-icon', iconSize: [36, 42],
    iconAnchor: [18, 40], popupAnchor: [0, -34], tooltipAnchor: [0, -35],
    html: '<span class="repere-place-marker" style="--poi-color:' + p.couleur + '">' +
          '<span class="repere-place-marker-inner">' + Icones.svg(p.icone, 16) + '</span></span>'
  });
}
function listeRepereAutour(lieux, message, horsZone) {
  const boite = $('repereNearbyItems'), nombre = $('repereNearbyCount');
  boite.replaceChildren();
  if (message || !Array.isArray(lieux) || lieux.length === 0) {
    nombre.textContent = lieux && lieux.length === 0 ? '0 lieu' : '—';
    const info = document.createElement('span');
    info.className = 'repere-nearby-empty';
    info.textContent = message || 'Aucun lieu référencé autour du centre de la carte. Déplacez la carte ou dézoomez.';
    boite.appendChild(info);
    if (horsZone) {
      const villes = document.createElement('div');
      villes.className = 'repere-nearby-villes';
      const ici = map.getCenter();
      // Hors d'Afrique de l'Ouest, « proche » n'a pas de sens : nos trois premières villes.
      const V = CarteHorsLigne.VILLES;
      (!dansZoneCouverte(ici.lat, ici.lng) ? ['abidjan', 'lome', 'dakar'].map(CarteHorsLigne.ville) : V.slice().sort((x, y) => Math.hypot(x.lat - ici.lat, x.lng - ici.lng) - Math.hypot(y.lat - ici.lat, y.lng - ici.lng)).slice(0, 3)).forEach((v) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'repere-nearby-ville';
        b.textContent = 'Explorer ' + v.nom;
        b.addEventListener('click', () => map.setView([v.lat, v.lng], 15, { animate: true }));
        villes.appendChild(b);
      });
      boite.appendChild(villes);
    }
    const sous = $('repereSheetSousTitre');
    if (sous) sous.textContent = horsZone ? 'Villes à explorer' : 'Lieux utiles autour du centre de la carte';
    return;
  }
  const centre = map.getCenter();
  const proches = ReperePoi.selectionner(lieux,
    l => map.distance(centre, L.latLng(Number(l.lat), Number(l.lng))), 8);
  // Le serveur rend au plus 200 lieux, les plus proches : ce n'est pas le total du quartier.
  nombre.textContent = lieux.length >= 200 ? 'les 200 plus proches' : lieux.length + ' lieu' + (lieux.length > 1 ? 'x' : '');
  const sous = $('repereSheetSousTitre');
  if (sous) sous.textContent = lieux.length >= 200 ? 'Les 200 lieux les plus proches du centre de la carte' : lieux.length + (lieux.length > 1 ? ' lieux utiles' : ' lieu utile') + ' autour du centre de la carte';
  for (const entree of proches) {
    const l = entree.lieu, p = ReperePoi.profil(l);
    const bouton = document.createElement('button');
    bouton.type = 'button';
    bouton.className = 'repere-nearby-item';
    bouton.setAttribute('aria-label', 'Afficher le lieu ' + String(l.nom || p.nom));
    const icone = document.createElement('span');
    icone.className = 'repere-nearby-icon';
    icone.style.setProperty('--poi-color', p.couleur);
    icone.innerHTML = Icones.svg(p.icone, 18);
    icone.setAttribute('aria-hidden', 'true');
    const bloc = document.createElement('span');
    bloc.className = 'repere-nearby-text';
    const titre = document.createElement('strong');
    titre.textContent = String(l.nom || p.nom);
    const sous = document.createElement('small');
    // Les distances partent du milieu de l'écran : on ne le dit que s'il n'est pas où est la personne.
    const ici = Geo.derniere && Nav.distanceM(Geo.derniere, map.getCenter()) < 100;
    sous.textContent = p.nom + ' · ' + (ici ? 'à ' + fmt.distance(entree.distance) : fmt.distance(entree.distance) + ' du centre de la carte');
    bloc.append(titre, sous);
    const fleche = document.createElement('span');
    fleche.textContent = '›';
    fleche.className = 'repere-nearby-arrow';
    fleche.setAttribute('aria-hidden', 'true');
    bouton.append(icone, bloc, fleche);
    bouton.addEventListener('click', () => {
      allerA('scrCarte');
      map.setView([Number(l.lat), Number(l.lng)], 17, { animate: true });
      ouvrirFicheLieu(l);
    });
    boite.appendChild(bouton);
  }
}

/* En dessous de ce zoom, on regarde une région ou un pays : les lieux connus. */
const VUE_LARGE = 11;
async function chargerLieux() {
  const c = map.getCenter();
  const loin = map.getZoom() < VUE_LARGE && (!S.filtre || S.filtre === 'connu');
  // Au moins 600 m : de tout près, l'écran n'en couvre que 100 et semblait vide en pleine ville.
  const rayon = loin ? Math.round(map.getZoom() * 10) : Math.min(3000, Math.max(600, Math.round(map.getBounds().getNorthEast().distanceTo(c))));
  const cle = c.lat.toFixed(4) + c.lng.toFixed(4) + rayon + S.filtre;
  chargeEnCours = cle;
  if (!carteDansCI()) {
    coucheLieux.clearLayers();
    if (typeof Repere3D !== 'undefined') Repere3D.updatePlaces([]);
    listeRepereAutour([], 'Pas encore de lieux référencés ici.', true);
    S.nbLieux = 0;
    majEtat();
    return;
  }
  try {
    const d = loin ? await Api.lieuxConnus(map.getBounds()) : await Api.lieuxProches(c.lat, c.lng, rayon, S.filtre);
    serveurEstReveille();
    if (chargeEnCours !== cle) return;   // une requête plus récente a pris la main
    const lieux = (d.lieux || []).filter(ReperePoi.valide);
    if (typeof Nouveaux !== 'undefined') Nouveaux.publics(lieux);
    if (lieuxGL) {
      // Une seule mise à jour de la couche : la carte dessine et fait de la place.
      coucheLieux.setLieux(lieux, { profil: ReperePoi.profil, priorite: (l, i) => (ReperePoi.utilite(l) + 10) * 1000 + i });
      listeRepereAutour(lieux);
      if (typeof Repere3D !== 'undefined') Repere3D.updatePlaces(lieux);
      S.nbLieux = lieux.length;
      majEtat();
      return;
    }
    coucheLieux.clearLayers();
    const centre = map.getCenter();
    const classement = ReperePoi.selectionner(lieux,
      l => map.distance(centre, L.latLng(Number(l.lat), Number(l.lng))), 200);
    const etiquetes = ReperePoi.etiquettes(classement,
      l => map.latLngToContainerPoint([Number(l.lat), Number(l.lng)]),
      map.getZoom(), 9);
    lieux.forEach((l) => {
      const marqueur = L.marker([Number(l.lat), Number(l.lng)], {
        icon: iconeLieu(l), title: String(l.nom || 'Repère local'), keyboard: true
      }).bindPopup(popupLieu(l));
      if (l.nom) {
        const texte = document.createElement('span');
        texte.textContent = String(l.nom);
        marqueur.bindTooltip(texte, {
          permanent: etiquetes.has(l), direction: 'top',
          className: 'repere-place-label', opacity: 1, offset: [0, -4]
        });
      }
      marqueur.addTo(coucheLieux);
    });
    listeRepereAutour(lieux);
    if (typeof Repere3D !== 'undefined') Repere3D.updatePlaces(lieux);
    S.nbLieux = lieux.length;
  } catch (e) {
    if (chargeEnCours !== cle) return;
    S.nbLieux = null;
    S.echecLieux = true;
    if (typeof Repere3D !== 'undefined') Repere3D.updatePlaces([]);
    listeRepereAutour(null, navigator.onLine === false ? 'Pas de connexion. Les lieux reviendront avec le réseau.' : 'Les lieux n’ont pas pu être chargés. Réessayez.');
  }
  majEtat();
}

/* Toucher le bandeau d'état relance le chargement quand il affiche l'échec :
   plus besoin de rebouger la carte pour réessayer. */
$('carteEtat').addEventListener('click', () => {
  if (!carteDansCI() || S.nbLieux !== null || !S.echecLieux) return;
  toast('Nouvelle tentative…');
  chargerLieux();
  chargerAlertes();
});

/* Une fiche unique sert aux résultats de recherche et aux repères sur la carte.
   Aucune donnée provenant de l'API n'est interpolée en HTML. */
function coordonneesLieu(l) {
  const lat = Number(l && l.lat), lng = Number(l && l.lng);
  return Number.isFinite(lat) && Number.isFinite(lng) &&
    Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}

/* La carte reste visible au-dessus de la fiche, avec une épingle sur le lieu. */
let epingleLieu = null;
new MutationObserver(() => {
  if (feuille.classList.contains('on') && feuille.classList.contains('lieu')) return;
  if (epingleLieu) { map.removeLayer(epingleLieu); epingleLieu = null; if (lieuxGL) coucheLieux.cacher(null); }
}).observe(feuille, { attributes: true, attributeFilter: ['class'] });
function montrerLieu(coord, zoomMin, dejaVisible) {
  if (epingleLieu) map.removeLayer(epingleLieu);
  if (lieuxGL) coucheLieux.cacher(coord);
  epingleLieu = L.marker([coord.lat, coord.lng], { interactive: false, keyboard: false, zIndexOffset: 900,
    icon: L.divIcon({ className: 'repere-epingle-lieu', iconSize: [40, 40], iconAnchor: [20, 38], html: Icones.svg('map-pin', 40) }) }).addTo(map);
  const z = Math.max(map.getZoom(), zoomMin);
  // Sur téléphone, le lieu se place dans la moitié haute, au-dessus de la fiche.
  const decalage = window.innerWidth < 900 ? window.innerHeight * 0.2 : 0;
  const metresParPixel = 156543.03 * Math.cos(coord.lat * Math.PI / 180) / Math.pow(2, z);
  if (dejaVisible && z === map.getZoom()) {
    const p = map.latLngToContainerPoint([coord.lat, coord.lng]);
    if (p && p.y > 120 && p.y < window.innerHeight * 0.5 && p.x > 30 && p.x < window.innerWidth - 30) return;
  }
  map.setView([coord.lat - decalage * metresParPixel / 110574, coord.lng], z, { animate: true });
}
map.on('click', () => { if (feuille.classList.contains('lieu')) feuille.classList.remove('on'); });

function ouvrirFicheLieu(l, depuisCarte) {
  const nom = String(l.nom || l.geocode || 'Lieu sans nom');
  const coord = coordonneesLieu(l);
  const centreIndicatif = l.centreIndicatif === true;
  if (coord) allerA('scrCarte');
  const corps = ouvrirFeuille(nom);
  if (coord) {
    feuille.classList.add('lieu');
    // Un quartier se regarde de plus haut qu'une boutique.
    montrerLieu(coord, centreIndicatif ? 12 : l.categorie === 'localite' ? 14 : 17, depuisCarte);
  }
  const details = [l.libelle || l.etiquette || 'Repère local', l.commune, l.quartier, l.ville]
    .filter(Boolean).map(String).filter((v, i, all) => all.indexOf(v) === i);
  // « à 200 m » se lit « de moi » : jamais une distance au centre de la carte.
  if (Geo.derniere && coord) details.push('à ' + fmt.distance(Nav.distanceM(Geo.derniere, coord)));
  const info = document.createElement('p');
  info.className = 'repere-lieu-info';
  const picto = document.createElement('span');
  const p = ReperePoi.profil(l);
  picto.className = 'repere-lieu-picto';
  picto.style.background = p.couleur;
  picto.innerHTML = Icones.svg(p.icone, 15);
  const texte = document.createElement('span');
  texte.textContent = details.join(' · ');
  info.append(picto, texte);
  corps.appendChild(info);
  if (l.horaires) {
    const h = document.createElement('p');
    h.className = 'repere-lieu-pratique';
    h.innerHTML = Icones.svg('clock', 16);
    const t = document.createElement('span');
    t.textContent = String(l.horaires);
    h.appendChild(t);
    corps.appendChild(h);
  }
  if (l.telephone && /^\+[\d ]{8,20}$/.test(l.telephone)) {
    const a = document.createElement('a');
    a.className = 'repere-lieu-pratique';
    a.href = 'tel:' + String(l.telephone).replace(/ /g, '');
    a.innerHTML = Icones.svg('telephone', 16);
    const t = document.createElement('span');
    t.textContent = String(l.telephone);
    a.appendChild(t);
    corps.appendChild(a);
  }
  if (centreIndicatif) {
    const avertissement = document.createElement('p');
    avertissement.className = 'repere-place-description';
    avertissement.textContent = 'Position indicative du centre-ville : aucun itinéraire vers ce point n’est proposé.';
    corps.appendChild(avertissement);
  }

  const boutons = document.createElement('div');
  boutons.className = 'repere-lieu-actions';
  const bouton = (texteBouton, icone, action, primaire) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'repere-lieu-action' + (primaire ? ' primaire' : '');
    b.innerHTML = Icones.svg(icone, 20);
    const t = document.createElement('span');
    t.textContent = texteBouton;
    b.appendChild(t);
    b.addEventListener('click', () => action(b, t));
    boutons.appendChild(b);
    return b;
  };
  if (coord && !centreIndicatif) {
    bouton('Itinéraire', 'route', () => {
      feuille.classList.remove('on');
      window.allerVers(coord.lat, coord.lng, nom);
    }, true);
  }
  if (l.geocode && !centreIndicatif) {
    const garde = () => Lieux.liste().some((x) => x.geocode === l.geocode);
    const b = bouton(garde() ? 'Enregistré' : 'Enregistrer', 'bookmark', (el, t) => {
      if (garde()) Lieux.retirer(l.geocode);
      else Lieux.ajouter({ nom, geocode: String(l.geocode), phrase: details[0], public: true });
      t.textContent = garde() ? 'Enregistré' : 'Enregistrer';
      el.setAttribute('aria-pressed', String(garde()));
      majLieux();
      toast(garde() ? 'Ajouté à Enregistrés.' : 'Retiré d’Enregistrés.');
    });
    b.setAttribute('aria-pressed', String(garde()));
  }
  if (coord && !centreIndicatif) {
    bouton('Partager', 'partager', async () => {
      const url = Partage.base() + '?lieu=' + encodeURIComponent(coord.lat.toFixed(6) + ',' + coord.lng.toFixed(6) + ',' + nom);
      if (navigator.share) {
        try { await navigator.share({ title: nom, text: nom, url }); return; }
        catch (e) { if (e && e.name === 'AbortError') return; }
      }
      window.open(Partage.whatsapp(nom + '\n' + url), '_blank');
    });
  }
  if (coord && !centreIndicatif && l.categorie && l.categorie !== 'localite' && typeof Contribuer !== 'undefined') {
    bouton('Modifier', 'pencil', () => {
      feuille.classList.remove('on');
      Contribuer.modifierLieu({ nom, lat: coord.lat, lng: coord.lng });
    });
  }
  corps.appendChild(boutons);
  if (l.geocode) {
    const code = document.createElement('button');
    code.type = 'button';
    code.className = 'repere-lieu-code';
    code.innerHTML = '<span>Code du lieu</span><b></b>' + Icones.svg('chevron-droite', 16);
    code.querySelector('b').textContent = String(l.geocode);
    code.setAttribute('aria-label', 'Copier le code ' + l.geocode);
    code.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(String(l.geocode)); toast('Code copié.'); }
      catch (_) { toast('Copie impossible sur cet appareil.'); }
    });
    corps.appendChild(code);
  }
}

function popupLieu(l) {
  const conteneur = document.createElement('div');
  conteneur.className = 'repere-map-popup';
  const titre = document.createElement('strong');
  titre.textContent = String(l.nom || 'Lieu');
  const description = document.createElement('span');
  description.textContent = String(l.libelle || 'Repère local');
  const action = document.createElement('button');
  action.type = 'button';
  action.className = 'chip acc';
  action.textContent = 'Voir la fiche du lieu';
  action.addEventListener('click', () => {
    map.closePopup();
    ouvrirFicheLieu(l);
  });
  conteneur.append(titre, description, action);
  return conteneur;
}

/* ═══ SIGNALEMENTS SUR LA CARTE ═══ */
let alertesChargeId = 0;
async function chargerAlertes() {
  const numero = ++alertesChargeId;
  if (!carteDansZoneCouverte()) {
    S.alertes = [];
    coucheAlertes.clearLayers();
    majAlertes();
    majEtat();
    majAlerteProche();
    return;
  }
  const c = map.getCenter();
  const rayon = Math.min(6000, Math.round(map.getBounds().getNorthEast().distanceTo(c)));
  try {
    const d = await Api.alertes(c.lat, c.lng, rayon);
    if (numero !== alertesChargeId || !carteDansZoneCouverte()) return;
    serveurEstReveille();
    S.alertes = d.signalements || [];
    coucheAlertes.clearLayers();
    S.alertes.forEach((a) => {
      L.marker([a.lat, a.lng], { icon: iconeAlerte(a) })
        .bindPopup(popupAlerte(a))
        .addTo(coucheAlertes);
    });
  } catch (e) {
    if (numero !== alertesChargeId || !carteDansZoneCouverte()) return;
    S.alertes = [];
    const l = $('listeAlertes');
    l.innerHTML = '';
    const b = document.createElement('button');
    b.className = 'empty';
    b.style.cssText = 'width:100%;border:0;background:none;cursor:pointer;color:inherit;font:inherit';
    b.innerHTML = 'Signalements indisponibles.<br/><span style="text-decoration:underline">Toucher pour réessayer.</span>';
    b.addEventListener('click', () => { chargerAlertes(); chargerStatsRoute(); });
    l.appendChild(b);
    $('rAutour').textContent = '—';
  }
  majAlertes();
  majEtat();
  majAlerteProche();
}

function popupAlerte(a) {
  return '<strong>' + echapper(a.libelle) + '</strong><br/>' +
    'Il y a ' + echapper(a.age_min) + ' min · ' + echapper(a.confirmations) + ' confirmation(s)' +
    '<br/><button class="chip acc" style="margin-top:8px" onclick="confirmerAlerte(' + Number(a.id) + ')">Toujours là</button>' +
    ' <button class="chip dim" style="margin-top:8px" onclick="infirmerAlerte(' + Number(a.id) + ')">C\u2019est fini</button>';
}

window.confirmerAlerte = async (id) => {
  try {
    await Api.confirmer(id);
    map.closePopup();
    toast('Merci, c\u2019est confirmé. +' + Points.crediter('confirmation') + ' point.');
    chargerAlertes();
  } catch (e) { toast('Envoi impossible.'); }
};

window.infirmerAlerte = async (id) => {
  try {
    const d = await Api.infirmer(id);
    map.closePopup();
    Points.crediter('confirmation');
    toast(d.retire ? 'Signalement retiré.' : 'Merci, c\u2019est noté.');
    chargerAlertes();
  } catch (e) { toast('Envoi impossible.'); }
};

/* Une seule ligne pour les deux couches. L'attribution OpenStreetMap reste à
   droite, portée par Leaflet : la licence ODbL l'exige. */
function majEtat() {
  const horsCI = !carteDansCI(), vide = !horsCI && S.nbLieux === 0, large = map.getZoom() < VUE_LARGE;
  const bouts = [horsCI ? 'Disponible dans 16 pays d’Afrique' : vide ? (large ? 'Rapprochez-vous d’une ville' : 'Pas encore de lieux ici')
    : (S.nbLieux === null ? (!S.echecLieux ? 'Chargement des repères…' : navigator.onLine === false ? 'Pas de connexion. Réessayer' : 'Repères indisponibles. Réessayer') : S.nbLieux + (S.nbLieux > 1 ? ' repères' : ' repère'))];
  if (S.alertes.length) bouts.push(S.alertes.length + ' alerte' + (S.alertes.length > 1 ? 's' : ''));
  const el = $('carteEtat');
  el.textContent = bouts.join(' · ');
  // Un simple compteur n'apporte rien sur la carte : on le cache.
  el.classList.toggle('repere-etat-compte', !horsCI && S.nbLieux > 0 && !S.alertes.length);
  el.style.color = S.alertes.length ? 'var(--accent)' : 'var(--ink-70)';
  el.style.cursor = !horsCI && S.nbLieux === null && S.echecLieux ? 'pointer' : '';
  el.style.textDecoration = !horsCI && S.nbLieux === null && S.echecLieux ? 'underline' : 'none';
}

/* L'accueil ne montre qu'une alerte : la plus proche. Le reste est dans
   l'écran Route, atteint en touchant cette ligne. */
function majAlerteProche() {
  const el = $('alertePlusProche');
  if (!S.alertes.length) { el.innerHTML = ''; return; }
  const a = S.alertes[0];
  el.innerHTML = '';
  const b = document.createElement('button');
  b.className = 'alerte';
  b.style.borderBottom = '0';
  b.style.paddingBottom = '0';
  b.innerHTML = '<span class="pip"></span>' +
    '<span style="flex:1;min-width:0;display:flex;flex-direction:column;gap:2px">' +
    '<span style="font-size:14px;font-weight:700;line-height:1.3">' + echapper(a.libelle) + '</span></span>' +
    '<span class="sub" style="flex:none;font-weight:700">' + fmt.distance(a.distance_m) + '</span>';
  b.addEventListener('click', () => allerA('scrRoute'));
  el.appendChild(b);
}

map.on('moveend', () => {
  chargerLieux(); chargerAlertes();
  if (typeof Repere3D !== 'undefined') Repere3D.syncLeaflet();
});

/* ═══ MA POSITION ═══ */
function localiser(onOk, onErr, delai) {
  Geo.obtenir((p) => {
    if (marqueurMoi) { map.removeLayer(marqueurMoi); marqueurMoi = null; }
    Position.montrer(p);
    Position.suivre();
    onOk(p);
  }, onErr, delai);
}

/* Le point suit la personne sans qu'elle touche à rien. Pas de suivi avant une
   première position acceptée, ni appli cachée (batterie), ni pendant un trajet :
   le guidage a le sien. */
const Position = {
  veille: null, active: false, colle: false, recu: 0, halo: 0,
  /* Rayon à l'écran de la précision annoncée par le GPS, en pixels. */
  rayon(p) {
    if (!(p.precision > 12)) return 0;
    const a = map.latLngToContainerPoint([p.lat, p.lng]), b = map.latLngToContainerPoint([p.lat + p.precision / 111320, p.lng]);
    const r = Math.round(Math.hypot(a.x - b.x, a.y - b.y));
    return r > 20 ? Math.min(r, 400) : 0;
  },
  icone(r) {
    const i = carre(15, '#0F766E', true);
    if (r) i.options.html = '<i class="repere-precision" style="width:' + 2 * r + 'px;height:' + 2 * r + 'px"></i>' + i.options.html;
    return i;
  },
  montrer(p) {
    const r = this.rayon(p);
    if (!marqueurMoi) marqueurMoi = L.marker([p.lat, p.lng], { icon: this.icone(r), interactive: false }).addTo(map);
    else {
      marqueurMoi.setLatLng([p.lat, p.lng]);
      if (r !== this.halo) marqueurMoi.setIcon(this.icone(r));
    }
    this.halo = r;
    if (typeof Repere3D !== 'undefined') Repere3D.updatePosition(p, false);
  },
  suivre() {
    this.active = true;
    if (this.veille !== null || document.hidden || Nav.actif) return;
    this.veille = navigator.geolocation.watchPosition((q) => this.recevoir({ lat: q.coords.latitude, lng: q.coords.longitude, precision: q.coords.accuracy }),
      (e) => { if (e.code === 1) { this.pause(); this.active = false; } }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 });
  },
  pause() {
    if (this.veille !== null) navigator.geolocation.clearWatch(this.veille);
    this.veille = null;
  },
  /* Après un trajet : la flèche redevient un point, le suivi reprend. */
  reprendre() {
    if (marqueurMoi && Geo.derniere) { this.halo = -1; this.montrer(Geo.derniere); }
    if (this.active) this.suivre();
  },
  recevoir(p) {
    Pays.situer(p.lat, p.lng);
    if (this.veille === null || Nav.actif || !dansZoneCouverte(p.lat, p.lng)) return;
    // Un point très imprécis juste après un bon ferait sauter la personne de rue en rue.
    const avant = Geo.derniere;
    if (avant && p.precision > 60 && p.precision > 3 * avant.precision && Date.now() - this.recu < 20000) return;
    this.recu = Date.now();
    Geo.derniere = p;
    this.montrer(p);
    if (this.colle) this.garderVisible(p);
  },
  /* On ne bouge la carte que si le point va sortir, et jamais contre la personne. */
  garderVisible(p) {
    if (!$('scrCarte').classList.contains('on') || $('trajet').classList.contains('on') || document.documentElement.classList.contains('repere-pointage')) return;
    const e = map.getContainer(), t = { x: e.clientWidth, y: e.clientHeight }, c = map.latLngToContainerPoint([p.lat, p.lng]);
    if (c.x < t.x * .15 || c.x > t.x * .85 || c.y < t.y * .22 || c.y > t.y * .65) map.panTo([p.lat, p.lng]);
  }
};
map.on('dragstart', () => { Position.colle = false; });
map.on('zoomend', () => { if (marqueurMoi && Geo.derniere && !Nav.actif) Position.montrer(Geo.derniere); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) Position.pause(); else if (Position.active) Position.suivre();
});

$('btnRecentrer').addEventListener('click', () => {
  Pays.visiter('');
  localiser((p) => { Position.colle = true; map.setView([p.lat, p.lng], 17); }, (m) => toast(m));
});

/* Heure de départ ou d'arrivée en transports en commun (heure d'Abidjan,
   UTC+0). Rien n'est gardé d'une visite à l'autre : on repart de « maintenant ». */
const Quand = {
  type: 0, jour: 0, heure: '',
  valeur() {
    if (!this.type || !this.heure) return { type: 0 };
    const d = new Date(Date.now() + this.jour * 86400000).toISOString().slice(0, 10);
    return { type: this.type, value: d + 'T' + this.heure };
  },
  /* Voiture, vélo, marche : la durée ne dépend pas de l'heure (pas de trafic
     en direct), mais l'heure d'arrivée ou de départ, si. */
  horaires(secondes) {
    if (!this.type || !this.heure) return null;
    const m = +this.heure.slice(0, 2) * 60 + +this.heure.slice(3, 5), d = Math.round(secondes / 60);
    const dire = (x) => { const y = ((x % 1440) + 1440) % 1440; return String(Math.floor(y / 60)).padStart(2, '0') + ':' + String(y % 60).padStart(2, '0'); };
    return this.type === 2 ? { depart: dire(m - d), arrivee: this.heure } : { depart: this.heure, arrivee: dire(m + d) };
  },
  libelle() {
    if (!this.type || !this.heure) return 'Départ maintenant';
    return (this.type === 2 ? 'Arrivée à ' : 'Départ à ') + this.heure + (this.jour ? ' demain' : '');
  }
};

/* ═══ TRAJET MULTIMODAL A → B ═══ */
let derniereDestination = null;
let controleTrajet = null;
let minuteurOptions = null;
function lireOptionsTrajet() {
  return RepereRouting.options({
    // Marche vers un arrêt, au milieu d'un trajet en transports : à pied.
    mode: typeof TrajetTC !== 'undefined' && TrajetTC.enNavigation() ? 'pied'
      : document.querySelector('input[name="routeMode"]:checked')?.value,
    critere: 'rapide', // classement automatique, sans sélecteur technique
    autoroutes: $('routeAutoroutes').value,
    sansPeage: $('routeSansPeage').checked
  });
}
function ajusterOptionsTrajet() {
  const o = lireOptionsTrajet();
  $('routeOptionsVoiture').hidden = !['voiture', 'moto'].includes(o.mode) || !$('routeOptionsVoiture').open;
  $('tcFiltres').hidden = o.mode !== 'transport';
  $('btnQuand').hidden = o.mode !== 'transport' && !Quand.type;
  const noms = { voiture:'Voiture', moto:'Moto', velo:'Vélo', pied:'À pied', transport:'Transports en commun' };
  $('tTitre').textContent = noms[o.mode];
  $('trajet').dataset.mode = o.mode;
  // Cinq modes ne tiennent pas sur un petit écran : garder le mode choisi visible.
  const choisi = document.querySelector('input[name="routeMode"]:checked'), bande = choisi && choisi.closest('.repere-mode-options');
  if (bande) bande.scrollLeft = choisi.parentElement.offsetLeft - (bande.clientWidth - choisi.parentElement.offsetWidth) / 2;
  const libelleTraces = {
    voiture: 'Tracé routier continu — voiture',
    moto: 'Tracé routier continu — moto',
    velo: 'Tracé bleu segmenté — vélo',
    pied: 'Tracé orange pointillé — à pied',
    transport: 'Tracé violet — marche et transports en commun'
  };
  $('repereRouteVisualDescription').textContent = libelleTraces[o.mode];
  $('routeModeInfo').textContent = '';
}
try {
  if (localStorage.getItem('repere-vehicule') === 'moto') document.querySelector('input[name="routeMode"][value="moto"]').checked = true;
} catch (err) { /* stockage refusé : voiture par défaut */ }
$('repereRoutingControls').addEventListener('change', (e) => {
  if (e.target.closest && e.target.closest('.repere-tc-filtres')) return; // tri local, sans recalcul
  if (Nav.actif) return; // ne jamais changer de mode pendant le guidage
  if (e.target.name === 'routeMode' && ['voiture', 'moto'].includes(e.target.value)) {
    // Un livreur à moto ne doit pas rechoisir son véhicule à chaque trajet.
    try { localStorage.setItem('repere-vehicule', e.target.value); } catch (err) { /* stockage refusé */ }
  }
  ajusterOptionsTrajet();
  if (!derniereDestination) return;
  // Grouper les changements successifs pour ne pas solliciter le service public.
  clearTimeout(minuteurOptions);
  // Invalider immédiatement la requête en cours : le délai anti-rebond
  // ne doit pas permettre à un ancien résultat d'écraser les nouveaux critères.
  ++sequenceTrajet;
  if (controleTrajet) controleTrajet.abort();
  $('btnDemarrer').disabled = true;
  $('trajet').classList.add('calcul');
  minuteurOptions = setTimeout(() => {
    tracerTrajet(derniereDestination.dest, derniereDestination.nom, derniereDestination.options);
  }, 450);
});
ajusterOptionsTrajet();
$('btnRecalculerTrajet').addEventListener('click', () => {
  if (Nav.actif || !derniereDestination) return;
  tracerTrajet(derniereDestination.dest, derniereDestination.nom, derniereDestination.options);
});

/* ═══ TRAJET A → B ═══

   Le calcul de route revient à OSRM, service public d'OpenStreetMap : il
   connaît le réseau routier ivoirien et rend une géométrie suivant les rues.
   Le /itineraire de l'API GeoDeliver ordonne une tournée de livraisons entre
   plusieurs arrêts et exige une clé — ce n'est pas le même problème. */
const OSRM = 'https://router.project-osrm.org/route/v1/driving/';

const MANOEUVRES = {
  'turn-left': 'Tournez à gauche', 'turn-right': 'Tournez à droite',
  'turn-sharp left': 'Tournez franchement à gauche', 'turn-sharp right': 'Tournez franchement à droite',
  'turn-slight left': 'Serrez à gauche', 'turn-slight right': 'Serrez à droite',
  'turn-straight': 'Continuez tout droit', 'new name-straight': 'Continuez tout droit',
  'depart-straight': 'Démarrez', 'arrive-straight': 'Arrivée à destination',
  'roundabout-straight': 'Au rond-point, continuez', 'rotary-straight': 'Au rond-point, continuez',
  'merge-straight': 'Insérez-vous', 'fork-left': 'À l\u2019embranchement, à gauche',
  'fork-right': 'À l\u2019embranchement, à droite', 'end of road-left': 'Au bout, à gauche',
  'end of road-right': 'Au bout, à droite'
};

/* Toute direction OSRM/Valhalla en français, y compris celles que la table
   ne prévoit pas (« slight left » sortait « Prends à slight gauche »). */
const DIRECTIONS = {
  'left': 'à gauche', 'right': 'à droite',
  'slight left': 'légèrement à gauche', 'slight right': 'légèrement à droite',
  'sharp left': 'franchement à gauche', 'sharp right': 'franchement à droite',
  'straight': 'tout droit', 'uturn': 'demi-tour'
};
function direManoeuvre(pas) {
  // Transports en commun : consigne déjà rédigée par le serveur, en français
  // (« Prenez le 720 en direction de Yopougon… »).
  if (pas.instructionTexte) return pas.instructionTexte;
  const m = pas.maneuver || {};
  const cle = (m.type || '') + '-' + (m.modifier || 'straight');
  // Au rond-point, le numéro de sortie est l'information utile.
  let t = (m.type === 'roundabout' || m.type === 'rotary') && m.exit ? null : MANOEUVRES[cle];
  if (!t) {
    const dir = DIRECTIONS[m.modifier] || '';
    if (m.type === 'roundabout' || m.type === 'rotary')
      t = 'Au rond-point, prenez la ' + (m.exit || 1) + 'e sortie';
    else if (m.modifier === 'uturn') t = 'Faites demi-tour';
    else if (m.type === 'on ramp') t = 'Prenez la bretelle' + (dir && dir !== 'tout droit' ? ' ' + dir : '');
    else if (m.type === 'off ramp') t = 'Prenez la sortie' + (dir && dir !== 'tout droit' ? ' ' + dir : '');
    else if (m.type === 'fork') t = 'À l\u2019embranchement, ' + (dir || 'continuez');
    else if (m.type === 'merge') t = 'Insérez-vous' + (dir && dir !== 'tout droit' ? ' ' + dir : '');
    else if (m.type === 'end of road') t = 'Au bout de la route, ' + (dir || 'continuez');
    else if (dir === 'tout droit') t = 'Continuez tout droit';
    else if (dir) t = (m.type === 'turn' ? 'Tournez ' : 'Continuez ') + dir;
    else t = 'Continuez';
  }
  const rue = (pas.name || '').trim();
  let phrase = rue ? t + ' sur ' + rue : t;
  // Repère du carrefour (« Au niveau de la pharmacie Koro, tourne à droite »).
  const rp = pas.repere;
  if (rp && rp.expression && MANOEUVRES_AVEC_REPERE.includes(m.type)) {
    const debut = rp.type === 'feu' ? 'Au feu' : 'Au niveau de ' + rp.expression;
    phrase = debut + ', ' + minusculeInitiale(phrase);
  }
  return phrase;
}
// Manœuvres où un repère aide (pas le départ, l'arrivée ni « continuez tout droit »).
const MANOEUVRES_AVEC_REPERE = ['turn', 'end of road', 'fork', 'off ramp', 'on ramp'];
function minusculeInitiale(t) {
  return t ? t.charAt(0).toLowerCase() + t.slice(1) : t;
}

/* Demande au serveur le repère de chaque manœuvre, puis met à jour la liste
   des étapes. Sans réseau ou sans repère, les consignes restent telles quelles. */
async function chargerReperes(etapes, elements) {
  if (typeof Api === 'undefined' || !Api.reperesManoeuvres) return;
  const indices = [];
  etapes.forEach((pas, i) => {
    const m = pas.maneuver || {};
    if (MANOEUVRES_AVEC_REPERE.includes(m.type) && Array.isArray(m.location)) indices.push(i);
  });
  if (!indices.length) return;
  let r;
  try {
    r = await Api.reperesManoeuvres(indices.slice(0, 60).map((i) => {
      const l = etapes[i].maneuver.location;
      return [+Number(l[1]).toFixed(6), +Number(l[0]).toFixed(6)];
    }));
  } catch (e) { return; }
  if (!r || !Array.isArray(r.reperes)) return;
  indices.slice(0, 60).forEach((i, k) => {
    if (!r.reperes[k]) return;
    etapes[i].repere = r.reperes[k];
    if (elements && elements[i]) elements[i].textContent = direManoeuvre(etapes[i]);
  });
}


/* Découpe la géométrie uniquement jusqu'au dernier point GPS reçu.
   N'imite jamais un déplacement lorsque le téléphone reste immobile. */
/* Coupe le tracé à « distance » mètres du départ : [partie faite, partie restante]. */
function couperTrace(path, cumul, distance) {
  const faite = [path[0]];
  for (let i = 1; i < path.length; i++) {
    if (cumul[i] <= distance) { faite.push(path[i]); continue; }
    const taille = cumul[i] - cumul[i - 1];
    const t = taille ? Math.max(0, Math.min(1, (distance - cumul[i - 1]) / taille)) : 0;
    const coupe = [path[i - 1][0] + t * (path[i][0] - path[i - 1][0]),
                   path[i - 1][1] + t * (path[i][1] - path[i - 1][1])];
    faite.push(coupe);
    return [faite, [coupe].concat(path.slice(i))];
  }
  return [faite, [path[path.length - 1]]];
}

/* Points du tracé entre deux abscisses (mètres depuis le départ). */
function tronconTrace(debut, fin) {
  const l = Nav.route.ligne, cum = Nav.cum, out = [];
  const point = (i, d) => {
    const t = Math.max(0, Math.min(1, (d - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1)));
    return [l[i - 1][0] + t * (l[i][0] - l[i - 1][0]), l[i - 1][1] + t * (l[i][1] - l[i - 1][1])];
  };
  for (let i = 1; i < l.length; i++) {
    if (cum[i] < debut) continue;
    if (!out.length) out.push(cum[i - 1] >= debut ? l[i - 1] : point(i, debut));
    if (cum[i] >= fin) { out.push(point(i, fin)); break; }
    out.push(l[i]);
  }
  return out;
}
/* Jusqu'où cadrer : la prochaine manœuvre qui demande d'agir — on saute les
   simples changements de nom de rue et les « continuez tout droit » — plus
   60 m pour voir de quel côté on part. */
function finCadrage(avance) {
  const e = Nav.route.etapes || [], off = Nav.offsets || [0];
  let j = Nav.prochaine(avance).indice;
  while (j < e.length - 1) {
    const m = (e[j] && e[j].maneuver) || {};
    const anodin = m.type === 'new name' ||
      ((m.type === 'continuez' || m.type === 'notification') && (!m.modifier || m.modifier === 'straight'));
    if (!anodin) break;
    j += 1;
  }
  return Math.min(Nav.longueur, (off[j] || Nav.longueur) + 60);
}
/* Place libre à l'écran : sous le bandeau de consigne, au-dessus de la barre
   du bas. La flèche se tient un peu au-dessus de cette barre. */
function geometrieEcran() {
  const c = map.getContainer();
  const r = c.getBoundingClientRect();
  const hauteur = r.height || window.innerHeight || 700;
  const largeur = r.width || window.innerWidth || 390;
  const visible = (el) => el && el.offsetParent !== null;
  // Une question à l'écran ne doit pas cacher la flèche du conducteur.
  const ban = $('consigne'), bas = !$('navAlerte').hidden && $('navAlerte').offsetParent ? $('navAlerte') : $('navBas');
  const haut = visible(ban) ? Math.max(0, ban.getBoundingClientRect().bottom - r.top) : hauteur * 0.18;
  const basBarre = visible(bas) ? Math.min(hauteur, bas.getBoundingClientRect().top - r.top) : hauteur * 0.9;
  const ancre = Math.max(haut + 140, basBarre - 70);
  return { largeur, hauteur, haut, basBarre, ancre: Math.min(ancre, hauteur - 40) };
}

/* Comme une appli de guidage : la partie déjà faite disparaît, le trait
   restant part de la position projetée sur le tracé. Rien ne bouge sans
   nouveau relevé GPS. */
function dessinerAvancementGPS(avance) {
  if (!Nav.route || !Nav.cum || !Nav.cum.length) return;
  const path = Nav.route.ligne;
  if (!path.length) return;
  const distance = Math.max(0, Math.min(Number(avance) || 0, Nav.longueur));
  const [faite, reste] = couperTrace(path, Nav.cum, distance);
  lignesRestantes.forEach((l) => l.setLatLngs(reste));
  // En conduite, comme une appli de navigation, on ne montre que la route à faire.
  if (coucheParcourue) coucheParcourue.setLatLngs(!Nav.actif && faite.length > 1 ? faite : []);
}

function etatSignalGPS(message, quality) {
  const status = $('repereGpsStatus');
  if (!status) return;
  if (status.textContent !== message) status.textContent = message;
  status.dataset.quality = quality;
}

/* Profil visuel cohérent avec le mode de déplacement réellement calculé.
   Les couleurs et pointillés ne prétendent pas mesurer le trafic. */
const STYLES_PAR_MODE = Object.freeze({
  voiture: Object.freeze({
    get couleur() { return Pays.trait(); }, epaisseur: 8, cap: 'round', dash: null,
    parcoure: '#58756C', halo: 13, animation: true
  }),
  // La moto roule sur les mêmes routes que la voiture : même tracé continu.
  moto: Object.freeze({
    get couleur() { return Pays.trait(); }, epaisseur: 8, cap: 'round', dash: null,
    parcoure: '#58756C', halo: 13, animation: true
  }),
  velo: Object.freeze({
    couleur: '#1877D2', epaisseur: 7, cap: 'round', dash: '15 9',
    parcoure: '#12518A', halo: 12, animation: false
  }),
  pied: Object.freeze({
    couleur: '#F07A28', epaisseur: 7, cap: 'round', dash: '2 11',
    parcoure: '#B45318', halo: 12, animation: false
  }),
  transport: Object.freeze({
    couleur: '#5B3FB3', epaisseur: 7, cap: 'round', dash: null,
    parcoure: '#3E2C7A', halo: 12, animation: false
  })
});
/* Épaisseur du trait en guidage. Assez large pour se lire en roulant, assez
   fin pour ne pas cacher la route voisine (bretelle, voie parallèle) : la
   largeur d'une rue à zoom 17, comme Google Maps. 16 px + halo 23 px
   recouvraient deux voies côte à côte. */
function epaisseurGuidage(largeurEcran) {
  return Math.round(Math.min(10, Math.max(7, largeurEcran * 0.022)));
}

function styleModeTrajet() {
  return STYLES_PAR_MODE[lireOptionsTrajet().mode] || STYLES_PAR_MODE.voiture;
}

/* Dessine le tracé réel renvoyé par le moteur multimodal et met à jour tout ce qui en
   dépend : couche de la carte, résumé, étapes, et l'état de navigation. */
function afficherRoute(route, dest, nom, enGuidage) {
  const ligne = route.geometry.coordinates.map((c) => [c[1], c[0]]);
  // Les grappes de repères recouvrent la polyligne : les retirer pendant
  // l'itinéraire, puis les rétablir une fois le trajet terminé.
  if (map.hasLayer(coucheLieux)) map.removeLayer(coucheLieux);

  coucheTrajet.clearLayers();
  coucheAlternatives.clearLayers();
  effacerFlecheManoeuvre();
  chargerSignaux(ligne);
  const style = styleModeTrajet();
  const mode = lireOptionsTrajet().mode;
  // Ces lignes ne montrent que la partie restante pendant le guidage
  // (dessinerAvancementGPS) : le trait se raccourcit quand on avance.
  lignesRestantes = [];
  lignesRestantes.push(L.polyline(ligne, {
    color: '#FFFFFF', weight: style.halo, opacity: .96, interactive: false,
    lineCap: style.cap, lineJoin: 'round'
  }).addTo(coucheTrajet));
  lignesRestantes.push(L.polyline(ligne, {
    color: style.couleur, weight: style.epaisseur, opacity: 1,
    dashArray: style.dash || undefined, interactive: false,
    lineCap: style.cap, lineJoin: 'round', className: 'repere-route-main repere-route-' + mode
  }).addTo(coucheTrajet));
  if (style.animation) {
    // Uniquement une animation illustrative en voiture, jamais un faux GPS.
    lignesRestantes.push(L.polyline(ligne, {
      color: '#FFFFFF', weight: 2, opacity: .68, dashArray: '5 18',
      interactive: false, className: 'repere-route-flow'
    }).addTo(coucheTrajet));
  }
  // Transports en commun, comme Google Maps : la marche en pointillés, chaque
  // ligne dans sa couleur, un rond blanc aux arrêts de montée et de descente.
  if (mode === 'transport' && Array.isArray(route.segments) && route.segments.some((sg) => sg.coords)) {
    lignesRestantes.forEach((l) => l.setStyle({ opacity: 0 }));
    route.segments.forEach((sg) => {
      const pts = (sg.coords || []).map((c) => [c[1], c[0]]);
      if (pts.length < 2) return;
      if (sg.type === 'marche') {
        L.polyline(pts, { color: '#3E5560', weight: 5, opacity: .9, dashArray: '1 10', lineCap: 'round',
          interactive: false, className: 'repere-route-marche' }).addTo(coucheTrajet);
        return;
      }
      const couleur = sg.couleur || '#5B3FB3';
      L.polyline(pts, { color: '#fff', weight: 12, opacity: 1, lineCap: 'round', lineJoin: 'round', interactive: false }).addTo(coucheTrajet);
      L.polyline(pts, { color: couleur, weight: 8, opacity: 1, lineCap: 'round', lineJoin: 'round', interactive: false,
        className: 'repere-route-ligne' }).addTo(coucheTrajet);
      (sg.listeArrets || []).filter((x) => Number.isFinite(x.lat) && Number.isFinite(x.lng)).forEach((x) => {
        L.marker([x.lat, x.lng], { icon: L.divIcon({ className: 'repere-arret petit', iconSize: [9, 9], iconAnchor: [4.5, 4.5], html: '<i></i>' }),
          interactive: false, keyboard: false }).addTo(coucheTrajet);
      });
      [[pts[0], sg.arretDepart], [pts[pts.length - 1], sg.arretArrivee]].forEach(([q, arret]) => {
        const m = L.marker(q, { icon: L.divIcon({ className: 'repere-arret', iconSize: [16, 16], iconAnchor: [8, 8], html: '<i></i>' }),
          interactive: false, keyboard: false }).addTo(coucheTrajet);
        if (arret && arret.nom && m.bindTooltip) m.bindTooltip(arret.nom, { permanent: true, direction: 'right', offset: [8, 0], className: 'repere-arret-nom' });
      });
    });
  }
  // Aucune progression sans nouveau relevé GPS.
  coucheParcourue = L.polyline([], {
    color: style.parcoure, weight: Math.max(3, style.epaisseur - 3), opacity: .35,
    lineCap: style.cap, interactive: false
  }).addTo(coucheTrajet);
  if (marqueurDest) map.removeLayer(marqueurDest);
  (route.etapes || []).forEach((p, i) => {
    L.marker([p.lat, p.lng], { icon: L.divIcon({ className: 'repere-arret-lettre', iconSize: [26, 26], iconAnchor: [13, 13],
      html: '<b>' + String.fromCharCode(65 + i) + '</b>' }), interactive: false, keyboard: false }).addTo(coucheTrajet);
  });
  marqueurDest = L.marker([dest.lat, dest.lng], { icon: carre(19, '#13232A', true) }).addTo(map);
  if (!enGuidage) {
    const desktop = window.matchMedia('(min-width:720px)').matches;
    map.fitBounds(L.latLngBounds(route.cadre || ligne), {
      paddingTopLeft: desktop ? [450, 85] : [52, 150],
      paddingBottomRight: desktop ? [65, 65] : [52, Math.round(Math.min(window.innerHeight * 0.52,
        Math.max($('trajet').getBoundingClientRect().height, window.innerHeight * 0.46) + 30))],
      maxZoom: 16
    });
  }

  /* Des alertes à proximité du tracé restent visibles, mais elles ne sont
     pas assimilées à une mesure du trafic en temps réel. */
  const surLaRoute = S.alertes.filter((a) =>
    ligne.some((q) => Math.abs(q[0] - a.lat) < 0.0025 && Math.abs(q[1] - a.lng) < 0.0025));

  $('tDest').textContent = nom;
  $('tDuree').textContent = fmt.duree(route.duration);
  $('tDistance').textContent = fmt.distance(route.distance);
  const prevu = !route.heureArrivee && Quand.horaires(route.duration);
  $('tArriveeMot').textContent = prevu && Quand.type === 2 ? 'Partez à' : 'Arrivée à';
  if (prevu) $('tArrivee').textContent = Quand.type === 2 ? prevu.depart : prevu.arrivee;
  else $('tArrivee').textContent = route.heureArrivee
    ? fmt.heure(new Date(new Date().setHours(+route.heureArrivee.slice(0, 2), +route.heureArrivee.slice(3, 5), 0, 0)))
    : fmt.heure(new Date(Date.now() + route.duration * 1000));
  const res = $('tResume');
  // Une seule ligne, et seulement quand il y a quelque chose à savoir.
  res.textContent = [surLaRoute.length ? surLaRoute.length + (surLaRoute.length > 1 ? ' signalements' : ' signalement') + ' sur le trajet' : '',
    typeof Meteo !== 'undefined' ? Meteo.avertir() : ''].filter(Boolean).join(' · ');
  res.hidden = !res.textContent;

  const e = $('tEtapes');
  e.replaceChildren();
  surLaRoute.forEach((a) => {
    const item = document.createElement('div');
    item.className = 'etape repere-route-warning';
    const picto = document.createElement('span');
    picto.className = 'n';
    picto.textContent = '!';
    const corps = document.createElement('span');
    corps.className = 'repere-step-text';
    const titre = document.createElement('strong');
    titre.textContent = String(a.libelle || 'Signalement');
    corps.appendChild(titre);
    item.append(picto, corps);
    e.appendChild(item);
  });
  const etapes = route.legs[0].steps || [];
  const textesEtapes = [];
  etapes.forEach((pas, index) => {
    const item = document.createElement('div');
    item.className = 'etape';
    const numero = document.createElement('span');
    numero.className = 'n';
    numero.textContent = String(index + 1);
    const texte = document.createElement('span');
    texte.className = 'repere-step-text';
    const manoeuvre = document.createElement('strong');
    manoeuvre.textContent = direManoeuvre(pas);
    textesEtapes[index] = manoeuvre;
    const distance = document.createElement('span');
    distance.textContent = fmt.distance(pas.distance);
    texte.append(manoeuvre, distance);
    item.append(numero, texte);
    e.appendChild(item);
  });
  $('btnEtapes').disabled = e.children.length === 0;
  chargerReperes(etapes, textesEtapes);

  const annotation = (route.legs[0] && route.legs[0].annotation) || {};
  Nav.route = { source: route, ligne: ligne, etapes: etapes, dest: dest, nom: nom, mode: lireOptionsTrajet().mode,
                duree: Number(route.duration) || 0, distance: Number(route.distance) || 0,
                arrets: route.etapes || [],
                maxspeed: Array.isArray(annotation.maxspeed) ? annotation.maxspeed : null };
  Nav.avanceConnue = Nav.actif ? 0 : null;
  if (Nav.actif) Nav.etape = 0;
  Nav.preparer();
  if (typeof Repere3D !== 'undefined') Repere3D.updateRoute(Nav.route);
}

/* Résumé d'un trajet en transports en commun, comme Google Maps :
   « marche 4 › bus 720 › bus 726 › marche 4 », puis une ligne par véhicule. */
/* Pastilles « marche › 720 › 726 › marche » d'un trajet en commun. */
function chaineTransport(route) {
  const chaine = document.createElement('div');
  chaine.className = 'chaine';
  route.segments.forEach((s, i) => {
    if (i) { const sep = document.createElement('span'); sep.className = 'sep'; sep.textContent = '›'; chaine.appendChild(sep); }
    const el = document.createElement('span');
    if (s.type === 'marche') {
      el.className = 'marche';
      el.innerHTML = Icones.svg('footprints', 14) + '<b>' + s.minutes + '</b>';
    } else {
      el.className = 'ligne';
      el.innerHTML = Icones.svg(s.type === 'bateau' ? 'ship' : 'bus', 14);
      const nom = document.createElement('b');
      nom.textContent = s.ligne || '?';
      if (s.couleur) { nom.style.background = s.couleur; nom.style.color = s.texte || '#fff'; }
      el.appendChild(nom);
    }
    chaine.appendChild(el);
  });
  return chaine;
}

/* Plusieurs propositions en transports en commun, comme Google Maps :
   durée, plage horaire, pastilles, et d'où l'on part. Toucher une
   proposition ouvre son détail (repere-transit.js). */
const NOMS_VARIANTES = { meilleur: 'Recommandé', rapide: 'Plus rapide', correspondances: 'Moins de correspondances', marche: 'Moins de marche' };
const minutesMarche = (r) => r.segments.reduce((t, s) => t + (s.type === 'marche' ? s.minutes : 0), 0);
const nbVehicules = (r) => r.segments.filter((s) => s.type !== 'marche').length;
const exploitantsDe = (r) => r.segments.filter((s) => s.type !== 'marche').map((s) => exploitantLisible(s.exploitant) || 'Autre');
/* Tri et choix du véhicule, sur les propositions déjà reçues. */
function trierTransports(routes, tri, exploitant) {
  const l = routes.filter((r) => !exploitant || exploitantsDe(r).every((x) => x === exploitant));
  if (tri === 'marche') l.sort((a, b) => minutesMarche(a) - minutesMarche(b) || a.duration - b.duration);
  if (tri === 'correspondances') l.sort((a, b) => nbVehicules(a) - nbVehicules(b) || a.duration - b.duration);
  return l;
}
function afficherOptionsTransport(toutes, dest, nom, departChoisi) {
  const z = $('tAlternatives');
  const noms = Array.from(new Set(toutes.flatMap(exploitantsDe))).sort();
  const choix = $('tcModes'), avant = choix.value;
  choix.replaceChildren(new Option('Tous les véhicules', ''), ...noms.map((n) => new Option(n + ' seulement', n)));
  choix.value = noms.includes(avant) ? avant : '';
  $('tcFiltres').hidden = false;
  const redessiner = () => afficherOptionsTransport(toutes, dest, nom, departChoisi);
  $('tcTri').onchange = redessiner;
  choix.onchange = redessiner;
  const routes = trierTransports(toutes, $('tcTri').value, choix.value);
  z.replaceChildren();
  z.hidden = false;
  if (!routes.length) {
    const p = document.createElement('p');
    p.className = 'repere-tc-vide';
    p.textContent = 'Aucune proposition avec ' + choix.value + ' seulement. Choisissez « Tous les véhicules ».';
    z.appendChild(p);
  }
  routes.forEach((route) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'repere-option-tc';
    const l1 = document.createElement('div');
    l1.className = 'l1';
    const duree = document.createElement('strong');
    duree.textContent = fmt.duree(route.duration);
    const plage = document.createElement('span');
    plage.className = 'plage';
    plage.textContent = (route.heureDepart || '') + (route.heureArrivee ? ' – ' + route.heureArrivee : '');
    l1.append(duree, plage);
    const sous = document.createElement('div');
    sous.className = 'sous';
    const premier = route.segments.find((sg) => sg.type !== 'marche');
    const nbChangements = Math.max(0, route.segments.filter((sg) => sg.type !== 'marche').length - 1);
    sous.textContent = [NOMS_VARIANTES[route.variante] || null,
      nbChangements ? nbChangements + (nbChangements > 1 ? ' correspondances' : ' correspondance') : 'Direct',
      premier && premier.arretDepart && premier.arretDepart.nom ? 'depuis ' + premier.arretDepart.nom : null].filter(Boolean).join(' · ');
    b.append(l1, chaineTransport(route), sous);
    b.addEventListener('click', () => {
      afficherRoute(route, dest, nom, true);
      TrajetTC.ouvrir(route, dest, nom, { departChoisi });
    });
    z.appendChild(b);
  });  const act = document.createElement('button');
  act.type = 'button';
  act.className = 'repere-tc-actualiser';
  act.innerHTML = Icones.svg('rotate-cw', 16) + '<span>Actualiser</span>';
  act.addEventListener('click', () => $('btnRecalculerTrajet').click());
  z.appendChild(act);
}

/* Frise du trajet, comme Google Maps : point de départ, marche, montée
   (ligne, direction, nombre d'arrêts), descente, … arrivée, avec les heures. */
const exploitantLisible = (x) => String(x || '').replace(/^monbus.*/i, 'SOTRA').replace(/^monbato.*/i, 'SOTRA bateau-bus');
function friseTransport(route) {
  const ol = document.createElement('ol');
  ol.className = 'repere-frise';
  const point = (classe, titre, heure, icone) => {
    const li = document.createElement('li');
    li.className = 'pt ' + classe;
    li.innerHTML = '<span class="rail"><i class="nd">' + (icone || '') + '</i></span><div class="c"><b></b></div><time></time>';
    li.querySelector('b').textContent = titre;
    li.querySelector('time').textContent = heure || '';
    ol.appendChild(li);
    return li;
  };
  point('depart', 'Votre position', route.heureDepart);
  route.segments.forEach((sg, n) => {
    if (sg.type === 'marche') {
      const li = document.createElement('li');
      li.className = 'marche';
      li.dataset.etape = String(n);
      li.innerHTML = '<span class="rail">' + Icones.svg('footprints', 18) + '</span><div class="c"><span></span>' +
        '<button type="button" class="nav" data-action="naviguer">' + Icones.svg('navigation', 15) + 'Navigation</button></div>' +
        '<button type="button" class="voir" data-action="carte" aria-label="Voir cette marche sur la carte">' + Icones.svg('map', 19) + '</button>';
      const suivant = route.segments[n + 1];
      li.querySelector('.c span').textContent = 'Marchez ' + sg.minutes + ' min' + (sg.metres ? ' (' + fmt.distance(sg.metres) + ')' : '') +
        (suivant && suivant.attente ? ', puis attendez ' + fmt.duree(suivant.attente * 60) : '');
      ol.appendChild(li);
      return;
    }
    const couleur = sg.couleur || '#5B3FB3';
    const li = document.createElement('li');
    li.className = 'vehicule';
    li.dataset.etape = String(n);
    li.style.setProperty('--ligne', couleur);
    const ad = sg.arretDepart || {}, aa = sg.arretArrivee || {};
    li.innerHTML =
      '<div class="pt monte"><span class="rail"><i class="nd">' + Icones.svg(sg.type === 'bateau' ? 'ship' : 'bus', 16) + '</i></span>' +
        '<div class="c"><b class="arret"></b><div class="ligne"><span class="badge"></span><span class="vers"></span></div>' +
        '<details class="arrets"><summary class="sous"></summary><ol></ol></details></div>' +
        '<div class="droite"><time class="fort"></time><button type="button" class="voir" data-action="carte" aria-label="Voir cette ligne sur la carte">' + Icones.svg('map', 19) + '</button></div></div>' +
      '<div class="pt descend"><span class="rail"><i class="nd"></i></span><div class="c"><b class="arret"></b></div><time></time></div>';
    li.querySelector('.monte .arret').textContent = ad.nom || 'Arrêt de montée';
    const badge = li.querySelector('.badge');
    badge.textContent = sg.ligne || '?';
    badge.style.background = couleur; badge.style.color = sg.texte || '#fff';
    li.querySelector('.vers').textContent = sg.vers || '';
    li.querySelector('.sous').textContent = [sg.arrets + (sg.arrets > 1 ? ' arrêts' : ' arrêt'), sg.minutes + ' min',
      exploitantLisible(sg.exploitant)].filter(Boolean).join(' · ');
    // Arrêts traversés, à déplier — seulement si les données les nomment.
    const inter = sg.listeArrets || [], det = li.querySelector('.arrets');
    if (inter.length) det.querySelector('ol').append(...inter.map((x) => {
      const it = document.createElement('li');
      const nomArret = document.createElement('span'), h = document.createElement('time');
      nomArret.textContent = x.nom; h.textContent = x.heure || '';
      it.append(nomArret, h);
      return it;
    }));
    else { det.classList.add('vide'); det.querySelector('summary').addEventListener('click', (ev) => ev.preventDefault()); }
    // Correspondance sans marche : l'attente se dit ici.
    const avant = route.segments[n - 1];
    if (sg.attente && avant && avant.type !== 'marche') {
      const att = document.createElement('div');
      att.className = 'attente';
      att.textContent = 'Attendez ' + fmt.duree(sg.attente * 60);
      li.querySelector('.monte .arret').after(att);
    }
    li.querySelector('.monte .droite time').textContent = ad.heure || '';
    li.querySelector('.descend .arret').textContent = aa.nom || 'Arrêt de descente';
    li.querySelector('.descend time').textContent = aa.heure || '';
    ol.appendChild(li);
  });
  point('arrivee', ($('tDest') && $('tDest').textContent) || 'Arrivée', route.heureArrivee, Icones.svg('map-pin', 16));
  return ol;
}

function afficherChaineTransport(route) {
  const z = $('tTransport');
  if (!z) return;
  z.replaceChildren();
  if (!route || !Array.isArray(route.segments)) { z.hidden = true; return; }
  z.appendChild(friseTransport(route));
  const src = document.createElement('p');
  src.className = 'source';
  src.textContent = 'Horaires estimés · lignes 2020, Jungle Bus / © OpenStreetMap';
  z.appendChild(src);
  z.hidden = false;
}

/* Routes signalées coupées, inondées ou impraticables entre le départ et
   l'arrivée (cercle qui couvre les deux, + 2 km). Rien en simulation, sans
   réseau, ou si le serveur tarde : le calcul ne doit jamais attendre ça. */
async function signalementsAEviter(a, b) {
  if (typeof Api === 'undefined' || !Api.alertes || typeof SIGNAUX_A_EVITER === 'undefined') return [];
  if (!a || !b) return [];
  const c = { lat: (a.lat + b.lat) / 2, lng: (a.lng + b.lng) / 2 };
  const rayon = Math.min(20000, Math.round(Nav.distanceM(a, b) / 2 + 2000));
  try {
    const r = await Promise.race([
      Api.alertes(c.lat, c.lng, rayon),
      new Promise((_, rej) => setTimeout(() => rej(new Error('délai')), 2500))
    ]);
    const liste = (r && (r.signalements || r.alertes)) || [];
    return liste.filter((s) => SIGNAUX_A_EVITER.includes(s.type) &&
      Number.isFinite(s.lat) && Number.isFinite(s.lng)).map((s) => ({ lat: s.lat, lng: s.lng }));
  } catch (e) { return []; }
}

/* Comparaison accessible : sélection d'une route sans appel réseau supplémentaire. */
function afficherAlternatives(routes, dest, nom) {
  const z = $('tAlternatives');
  z.replaceChildren();
  const etiqueter = (choisi) => { if (typeof EtiquettesTrajet !== 'undefined') EtiquettesTrajet.dessiner(routes, choisi); };
  if (routes.length < 2) { z.hidden = true; etiqueter(0); return; }
  z.hidden = false;
  const minimum = Math.min(...routes.map((r) => r.duration));
  const lePlusCourt = Math.min(...routes.map((r) => r.distance));
  const lePlusLong = Math.max(...routes.map((r) => r.distance));
  const baseMode = lireOptionsTrajet().mode;
  const style = STYLES_PAR_MODE[baseMode] || STYLES_PAR_MODE.voiture;
  routes.forEach((route, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'repere-route-option' + (i === 0 ? ' is-selected' : '');
    b.setAttribute('aria-pressed', String(i === 0));
    const nomOption = document.createElement('span');
    nomOption.className = 'repere-route-option-name';
    const pointsForts = [];
    if (route.duration === minimum) pointsForts.push('le plus rapide');
    if (route.distance === lePlusCourt) pointsForts.push('le plus court');
    if (routes.length > 1 && route.distance === lePlusLong && lePlusLong > lePlusCourt) {
      pointsForts.push('le plus long');
    }
    nomOption.textContent = (i === 0 ? 'Recommandé' : 'Alternative ' + i) +
      (pointsForts.length ? ' · ' + pointsForts.join(' et ') : '');
    const duree = document.createElement('strong');
    duree.textContent = fmt.duree(route.duration);
    const distance = document.createElement('span');
    distance.className = 'repere-route-option-distance';
    distance.textContent = fmt.distance(route.distance);
    b.append(nomOption, duree, distance);
    b.addEventListener('click', () => {
      z.querySelectorAll('.repere-route-option').forEach((x) => {
        const selected = x === b;
        x.classList.toggle('is-selected', selected);
        x.setAttribute('aria-pressed', String(selected));
      });
      afficherRoute(route, dest, nom, false);
      // Les trajets non sélectionnés restent consultables sur la carte.
      routes.filter((x) => x !== route).forEach((autre) => {
        const coords = autre.geometry.coordinates.map((point) => [point[1], point[0]]);
        if (coords.length < 2) return;
        L.polyline(coords, {
          color: style.couleur, weight: 7, opacity: .42,
          dashArray: style.dash || undefined, interactive: false,
          className: 'repere-route-alternative'
        }).addTo(coucheAlternatives).bringToBack();
      });
      etiqueter(i);
    });
    z.appendChild(b);
  });
  // Dessiner les autres propositions discrètement : couleur selon le mode,
  // toujours derrière l'itinéraire sélectionné.
  routes.slice(1).forEach((alternative) => {
    const coords = alternative.geometry.coordinates.map((point) => [point[1], point[0]]);
    if (coords.length < 2) return;
    L.polyline(coords, {
      color: style.couleur, weight: 7, opacity: .42,
      dashArray: style.dash || undefined, interactive: false,
      className: 'repere-route-alternative'
    }).addTo(coucheAlternatives).bringToBack();
  });
  etiqueter(0);
}

function replierEtapes() {
  $('tEtapes').hidden = true;
  $('btnEtapes').setAttribute('aria-expanded', 'false');
  $('btnEtapes').querySelector('span').textContent = 'Voir les étapes de l’itinéraire';
}
$('btnEtapes').addEventListener('click', () => {
  const etapes = $('tEtapes');
  etapes.hidden = !etapes.hidden;
  $('btnEtapes').setAttribute('aria-expanded', String(!etapes.hidden));
  $('btnEtapes').querySelector('span').textContent = etapes.hidden
    ? 'Voir les étapes de l’itinéraire' : 'Masquer les étapes';
});

function majQuand() {
  const transport = lireOptionsTrajet().mode === 'transport';
  $('btnQuand').hidden = !transport && !Quand.type;
  $('quandLibelle').textContent = Quand.libelle();
}
$('btnQuand').addEventListener('click', () => {
  const dlg = $('dlgQuand');
  dlg.querySelector('input[name="quandType"][value="' + Quand.type + '"]').checked = true;
  $('quandJour').value = String(Quand.jour);
  const maintenant = new Date();
  $('quandHeure').value = Quand.heure ||
    String(maintenant.getUTCHours()).padStart(2, '0') + ':' + String(maintenant.getUTCMinutes()).padStart(2, '0');
  $('quandChoix').hidden = Quand.type === 0;
  if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
});
$('dlgQuand').addEventListener('change', (e) => {
  if (e.target.name === 'quandType') $('quandChoix').hidden = e.target.value === '0';
});
$('dlgQuand').addEventListener('close', () => {
  if ($('dlgQuand').returnValue !== 'ok') return;
  Quand.type = Number($('dlgQuand').querySelector('input[name="quandType"]:checked').value);
  Quand.jour = Number($('quandJour').value);
  Quand.heure = Quand.type ? ($('quandHeure').value || '') : '';
  majQuand();
  if (derniereDestination) tracerTrajet(derniereDestination.dest, derniereDestination.nom, derniereDestination.options);
});

/* Durée sous chaque mode, comme Google Maps (« Voiture 14 min »). Calculée
   après coup, sans bloquer l'affichage ; une erreur laisse la case vide. */
let controleEstimations = null;
function estimerAutresModes(depart, dest, modeActuel, routeActuelle, etapes) {
  if (controleEstimations) controleEstimations.abort();
  controleEstimations = new AbortController();
  const signal = controleEstimations.signal;
  document.querySelectorAll('.repere-mode-duree').forEach((el) => { el.textContent = ''; });
  const poser = (mode, sec) => {
    const el = document.querySelector('.repere-mode-duree[data-mode="' + mode + '"]');
    if (el) el.textContent = sec ? fmt.duree(sec) : '';
  };
  if (routeActuelle) poser(modeActuel, routeActuelle.duration);
  setTimeout(() => {
    if (signal.aborted) return;
    ['voiture', 'moto', 'velo', 'pied', 'transport'].filter((m) => m !== modeActuel).forEach((mode) => {
      RepereRouting.calculer(depart, dest, { mode, estimation: true, etapes }, signal)
        .then((r) => { if (!signal.aborted) poser(mode, r.routes[0] && r.routes[0].duration); })
        .catch(() => {});
    });
  }, 1200);
}

let sequenceTrajet = 0;
/* options.depart : point de départ choisi dans l'écran Trajets. Sans lui,
   on part de la position GPS. Un départ choisi donne un aperçu seulement :
   le guidage, lui, suit toujours la vraie position. */
async function tracerTrajet(dest, nom, options) {
  clearTimeout(minuteurOptions);
  if (controleTrajet) controleTrajet.abort();
  const departChoisi = options && options.depart && !Nav.actif ? options.depart : null;
  if (!Geo.derniere && !departChoisi) {
    // Déjà refusée : inutile de redemander, on demande tout de suite d'où partir.
    const demander = () => RepereTrajets.ouvrir({ champ: 'depart', arrivee: { nom, lat: dest.lat, lng: dest.lng },
      etapes: (options && options.etapes) || [] });
    if (Geo.refusee) return demander();
    toast('Recherche de votre position…');
    return localiser(() => tracerTrajet(dest, nom, options), (m) => {
      toast(m);
      // Sans position (étranger, GPS refusé), on garde la destination et on demande d'où partir.
      demander();
    }, 5000);
  }
  /* Pendant le guidage, un recalcul ne doit pas rouvrir le panneau ni
     recadrer la carte sur tout le trajet : on reste derrière le conducteur.
     On ne propose pas non plus de choix de tracé à ce moment-là — ce n'est
     pas le moment de comparer des options au volant. */
  const enGuidage = Nav.actif;
  if (!enGuidage && typeof TrajetTC !== 'undefined') TrajetTC.fermer();
  /* Tracer une destination différente abandonne le partage en cours : il
     décrivait l'ancien trajet, pas le nouveau, et ne doit pas rester actif
     sans que personne n'y pense. Un recalcul en cours de guidage (même
     destination, juste écarté de la route) ne touche pas à ça. */
  if (!enGuidage && Nav.suiviCode) {
    Api.suiviTerminer(Nav.suiviCode).catch(() => {});
    Nav.suiviCode = null;
    majBoutonSuivi();
  }
  const p = departChoisi || Geo.derniere;
  const etapes = (options && Array.isArray(options.etapes) ? options.etapes : []);
  const demande = ++sequenceTrajet;
  controleTrajet = new AbortController();
  const choix = Object.assign({}, lireOptionsTrajet(), { quand: Quand.valeur(), etapes });
  const bouton = $('btnDemarrer');
  if (!enGuidage) {
    bouton.disabled = true;
    $('routeModeInfo').textContent = '';
    // Ne garder qu'une destination courante pour le recalcul après changement d'option.
    derniereDestination = { dest: { lat: dest.lat, lng: dest.lng }, nom,
      options: departChoisi || etapes.length
        ? Object.assign({}, departChoisi ? { depart: departChoisi } : {}, etapes.length ? { etapes } : {}) : undefined };
    // La fiche s'ouvre tout de suite, avec des lignes grises, pendant le calcul.
    $('tDest').textContent = nom;
    $('btnRecalculerTrajet').hidden = true;
    $('trajet').classList.add('on', 'calcul');
    document.getElementById('scrCarte').classList.add('repere-route-preview');
    $('feuilleBas').style.display = 'none';
    if (typeof FicheTrajet !== 'undefined') FicheTrajet.entete({ depart: departChoisi, etapes, nom });
  }
  try {
    const eviter = choix.mode === 'transport' ? [] : await signalementsAEviter(p, dest);
    if (demande !== sequenceTrajet) return;
    const d = await RepereRouting.calculer(p, dest, Object.assign({}, choix, { eviter }), controleTrajet.signal);
    if (demande !== sequenceTrajet) return;
    if (enGuidage) {
      afficherRoute(d.routes[0], dest, nom, true);
      return;  // pas de nouvelle feuille ni d'autres choix en roulant
    }
    $('trajet').classList.remove('calcul');
    if (typeof FicheTrajet !== 'undefined') FicheTrajet.resultat(d);
    // Cadrer toutes les propositions : aucune ne doit sortir de l'écran.
    if (!d.transport) {
      const tout = d.routes.flatMap((r) => r.geometry.coordinates.map((c) => [c[1], c[0]]));
      d.routes.forEach((r) => { r.cadre = tout; });
    }
    afficherRoute(d.routes[0], dest, nom, false);
    replierEtapes();
    if (d.transport) afficherOptionsTransport(d.routes, dest, nom, !!departChoisi); else afficherAlternatives(d.routes, dest, nom);
    estimerAutresModes(p, dest, choix.mode, d.routes[0], etapes);
    if (typeof TrajetsRecents !== 'undefined' && nom !== 'Point sur la carte') {
      TrajetsRecents.ajouter({ nom, lat: dest.lat, lng: dest.lng });
    }
    // Seulement ce qui change la décision : départ choisi, routes évitées.
    $('routeModeInfo').textContent = [
      d.contourne ? 'Évite ' + d.contourne + (d.contourne > 1 ? ' routes signalées' : ' route signalée') : null
    ].filter(Boolean).join(' · ');
    $('btnRecalculerTrajet').hidden = true;
    // Le guidage part toujours de la position réelle.
    // depuis un autre départ, on parcourt les étapes (« Aperçu »).
    $('btnDemarrer').style.display = departChoisi ? 'none' : 'flex';
    $('btnApercu').hidden = !departChoisi;
    bouton.disabled = false;
    $('trajet').classList.add('on');
    document.getElementById('scrCarte').classList.add('repere-route-preview');
    $('suggest').classList.remove('on');
    $('feuilleBas').style.display = 'none';
  } catch (err) {
    if (demande !== sequenceTrajet || controleTrajet.signal.aborted) return;
    const message = navigator.onLine === false ? 'pas de connexion Internet.'
      : err && err.message ? err.message : 'Calcul indisponible.';
    if (!enGuidage) {
      $('trajet').classList.remove('calcul');
      bouton.disabled = true;
      $('routeModeInfo').textContent = 'Itinéraire indisponible : ' + message;
      $('btnRecalculerTrajet').hidden = false;
      $('tDest').textContent = nom;
      $('tDuree').textContent = '—';
      $('tDistance').textContent = '—';
      $('tArrivee').textContent = '—';
      $('tAlternatives').hidden = true;
      $('tAlternatives').replaceChildren();
      $('tEtapes').replaceChildren();
      replierEtapes();
      coucheTrajet.clearLayers(); coucheSignaux.clearLayers(); jetonSignaux++; effacerFlecheManoeuvre();
      coucheAlternatives.clearLayers();
      coucheParcourue = null;
      if (marqueurDest) { map.removeLayer(marqueurDest); marqueurDest = null; }
      if (window.RepereLayers?.placesVisible !== false && !map.hasLayer(coucheLieux)) coucheLieux.addTo(map);
      Nav.route = null;
      if (typeof Repere3D !== 'undefined') Repere3D.updateRoute(null);
      $('trajet').classList.add('on');
      document.getElementById('scrCarte').classList.add('repere-route-preview');
      $('feuilleBas').style.display = 'none';
    }
    toast(message);
  }
}

window.allerVers = (lat, lng, nom) => { map.closePopup(); allerA('scrCarte'); tracerTrajet({ lat, lng }, nom); };

/* Un seul point de sortie du trajet, qu'il soit fermé depuis l'aperçu
   (avant guidage), interrompu en cours de route, ou terminé à l'arrivée :
   la carte doit toujours revenir à son état de départ. */
function finirTrajet() {
  // Fin d'une marche vers l'arrêt : le trajet en transports, lui, continue.
  if (typeof TrajetTC !== 'undefined' && TrajetTC.apresNavigation()) return;
  if (typeof TrajetTC !== 'undefined') TrajetTC.fermer();
  ++sequenceTrajet;
  clearTimeout(minuteurOptions);
  if (controleTrajet) controleTrajet.abort();
  derniereDestination = null;
  $('btnDemarrer').disabled = false;
  Nav.arreter();
  $('trajet').classList.remove('on', 'calcul');
  document.getElementById('scrCarte').classList.remove('repere-route-preview');
  $('feuilleBas').style.display = 'flex';
  replierEtapes();
  coucheTrajet.clearLayers(); coucheSignaux.clearLayers(); jetonSignaux++; effacerFlecheManoeuvre();
  coucheAlternatives.clearLayers();
  coucheParcourue = null;
  if (typeof Repere3D !== 'undefined') Repere3D.updateRoute(null);
  if (window.RepereLayers?.placesVisible !== false && !map.hasLayer(coucheLieux)) coucheLieux.addTo(map);
  if (marqueurDest) { map.removeLayer(marqueurDest); marqueurDest = null; }
  terminerPartage();
}

$('tFermer').addEventListener('click', finirTrajet);
$('btnFinGuidage').addEventListener('click', quitterGuidage);

function terminerPartage() {
  if (!Nav.suiviCode) return;
  Api.suiviTerminer(Nav.suiviCode).catch(() => {});
  Nav.suiviCode = null;
  majBoutonSuivi();
}

/* « Quitter » le guidage n'abandonne pas la destination : on retrouve la
   fiche du trajet, prête à repartir. Seule la croix de la fiche ferme tout. */
function quitterGuidage() {
  if (typeof TrajetTC !== 'undefined' && TrajetTC.apresNavigation()) return;
  const r = Nav.route;
  if (!Nav.actif || !r || !r.source) return finirTrajet();
  const { dest, nom, source } = r;
  const etapes = Nav.etapesRestantes();
  Nav.arreter();
  terminerPartage();
  derniereDestination = { dest: { lat: dest.lat, lng: dest.lng }, nom, options: etapes.length ? { etapes } : undefined };
  afficherRoute(source, dest, nom, false);
  $('btnDemarrer').disabled = false;
  $('trajet').classList.add('on');
  document.getElementById('scrCarte').classList.add('repere-route-preview');
  $('feuilleBas').style.display = 'none';
  // On a roulé depuis le calcul : l'aperçu repart de la position actuelle.
  // Sans réseau, l'ancien tracé reste affiché plutôt qu'une erreur.
  const debut = Nav.route.ligne[0];
  if (Geo.derniere && navigator.onLine !== false &&
      Nav.distanceM(Geo.derniere, { lat: debut[0], lng: debut[1] }) > 100) tracerTrajet(dest, nom, etapes.length ? { etapes } : undefined);
  else if (typeof FicheTrajet !== 'undefined') FicheTrajet.entete({ depart: null, etapes, nom });
}

/* ═══ GUIDAGE EN TEMPS RÉEL ═══

   Ce qui sépare une carte d'une application de navigation : le téléphone suit
   la position, annonce la manœuvre à voix haute avant le carrefour, et
   recalcule quand on s'écarte. Sans cela, il faut regarder l'écran — ce qui au
   volant n'est ni utile ni prudent.

   La voix passe par la synthèse vocale du téléphone : rien à télécharger,
   aucun serveur, et le français est disponible partout. Elle demande un geste
   de l'utilisateur pour démarrer sur iOS — c'est le bouton « Démarrer » qui
   le fournit. */
/* Pictogramme d'une manœuvre (bandeau, « Puis », aperçu des étapes). */
function traceFleche(m) {
  const mod = (m && m.modifier) || '';
  if (m && m.type === 'arrive') return 'M12 21s7-6.5 7-12a7 7 0 10-14 0c0 5.5 7 12 7 12z';
  if (mod === 'uturn') return 'M17 20V9a5 5 0 00-10 0v7M3.5 12.5L7 16l3.5-3.5';
  if (mod.indexOf('left') !== -1) return 'M12 20V10a3 3 0 00-3-3H5M9 4L5 7l4 3';
  if (mod.indexOf('right') !== -1) return 'M12 20V10a3 3 0 013-3h4M15 4l4 3-4 3';
  return 'M12 20V7M6 13l6-6 6 6';
}

const Nav = {
  route: null,          // { ligne, etapes, dest, nom }
  actif: false,
  muet: Store.lire('muet', false),
  veille: null,         // identifiant watchPosition
  alerteHorsZone: false, // ne répète pas l'avertissement à chaque mesure GPS
  etape: 0,
  annonces: {},         // manœuvres déjà dites, pour ne pas se répéter
  horsRoute: 0,
  suiviCode: null,      // code du partage de trajet en direct, s'il est actif
  suiviDernierEnvoi: 0, // horodatage du dernier point poussé au serveur
  cap: null,            // direction de marche en degrés (0 = nord)
  nordEnHaut: false,    // boussole : carte tournée vers la route, ou nord en haut
  avanceConnue: null,   // dernier avancement sûr, pour un trajet qui repasse au même endroit
  suiviAuto: true,      // la carte suit la position ; faux dès que l'on déplace la carte
  recentrer(pos) {
    const p = pos || Nav.dernierPoint;
    if (!p) return;
    const c = Nav.cadrer(p);
    if (map.estMapLibre) {
      // Zoom par paliers d'un demi-niveau, changé seulement quand le cadrage
      // idéal s'en écarte nettement : la carte ne « respire » pas à chaque
      // relevé GPS, et les tuiles du niveau affiché ont le temps de charger
      // (sur un téléphone lent, un zoom qui bouge sans cesse laisse la carte vide).
      Nav.zoomPalier = palierZoom(Nav.zoomPalier, c.zoom);
      // La carte s'oriente sur la route qui arrive (quelques secondes devant),
      // et tourne en douceur : pas de demi-tour brutal à chaque coin de rue.
      // Boussole touchée : nord en haut, la flèche tourne à la place de la carte.
      Nav.capCarte = Nav.nordEnHaut ? 0 : capLisse(Nav.capCarte, Nav.capRoute(p));
      map.vueGuidage(p, Nav.capCarte, { zoom: Nav.zoomPalier, pitch: 0, ancre: c.ecran.ancre });
      return;
    }
    // Leaflet ne tourne pas : on cadre la position et le tronçon à venir,
    // nord en haut, entre le bandeau et la barre du bas.
    const e = c.ecran;
    const haut = Math.min(e.haut + 16, e.hauteur * 0.4);
    const bas = Math.min(Math.max(16, e.hauteur - e.basBarre + 16), e.hauteur * 0.4);
    map.fitBounds(L.latLngBounds([[p.lat, p.lng]].concat(c.points)), {
      paddingTopLeft: [24, haut], paddingBottomRight: [24, bas], maxZoom: 18, animate: true
    });
  },

  /* Direction de la route juste devant soi (3 s de trajet, entre 25 et 80 m) :
     c'est elle qui donne l'orientation de la carte, comme une appli de
     navigation. Hors du tracé, on garde le cap du GPS. */
  capRoute(p) {
    if (!Nav.route || !Nav.cum || !Nav.cum.length) return Nav.cap;
    const pr = Nav.progres(p);
    if (pr.ecart > 30) return Nav.cap;
    const v = Number.isFinite(Nav.vitesse) ? Nav.vitesse : 8;
    const devant = Math.max(25, Math.min(80, v * 3));
    const pts = tronconTrace(pr.avance, Math.min(Nav.longueur, pr.avance + devant));
    if (pts.length < 2) return Nav.cap;
    const a = pts[0], b = pts[pts.length - 1];
    if (Nav.distanceM({ lat: a[0], lng: a[1] }, { lat: b[0], lng: b[1] }) < 5) return Nav.cap;
    return Nav.capEntre({ lat: a[0], lng: a[1] }, { lat: b[0], lng: b[1] });
  },

  /* Ce qu'il faut montrer : de la position jusqu'au prochain vrai virage,
     plus 60 m. Rend le zoom de cadrage et la géométrie de l'écran. */
  cadrer(p) {
    const ecran = geometrieEcran();
    if (!Nav.route || !Nav.cum || !Nav.cum.length) return { zoom: 17, ecran, points: [] };
    const avance = Nav.progres(p).avance;
    const points = tronconTrace(avance, finCadrage(avance));
    let cap = Nav.cap;
    if (!Number.isFinite(cap) && points.length >= 2) {
      const a = points[0], b = points[Math.min(points.length - 1, 3)];
      cap = Nav.capEntre({ lat: a[0], lng: a[1] }, { lat: b[0], lng: b[1] });
    }
    const h = (Number.isFinite(cap) ? cap : 0) * Math.PI / 180;
    const kx = 111320 * Math.cos(p.lat * Math.PI / 180);
    const relatifs = points.map((q) => {
      const dx = (q[1] - p.lng) * kx, dy = (q[0] - p.lat) * 111320;
      return [dx * Math.sin(h) + dy * Math.cos(h), dx * Math.cos(h) - dy * Math.sin(h)];
    });
    return { zoom: zoomCadrage(relatifs, ecran, p.lat, Nav.vitesse), ecran, points };
  },
  dernierPoint: null,

  distanceM(a, b) {
    const k = Math.cos((a.lat + b.lat) / 2 * Math.PI / 180);
    return Math.hypot((b.lat - a.lat) * 111320, (b.lng - a.lng) * 111320 * k);
  },
  capEntre(a, b) {
    const k = Math.cos((a.lat + b.lat) / 2 * Math.PI / 180);
    const ang = Math.atan2((b.lng - a.lng) * k, b.lat - a.lat) * 180 / Math.PI;
    return (ang + 360) % 360;
  },

  /* Projection d'un point sur un segment. Rend l'écart en mètres et la
     fraction parcourue du segment. À l'échelle d'une ville, la projection
     équirectangulaire suffit et coûte trois multiplications. */
  projeter(p, a, b) {
    const k = 111000, kx = k * 0.9963;
    const px = (p.lng - a[1]) * kx, py = (p.lat - a[0]) * k;
    const bx = (b[1] - a[1]) * kx, by = (b[0] - a[0]) * k;
    const long2 = bx * bx + by * by;
    if (long2 === 0) return { d: Math.sqrt(px * px + py * py), t: 0 };
    let t = (px * bx + py * by) / long2;
    t = Math.max(0, Math.min(1, t));
    const dx = px - t * bx, dy = py - t * by;
    return { d: Math.sqrt(dx * dx + dy * dy), t: t };
  },

  /* Tables d'abscisses calculées une fois par tracé : distance cumulée le long
     de la polyligne, et point de départ de chaque étape. C'est ce qui permet
     de raisonner en avancement plutôt qu'en proximité d'un carrefour. */
  preparer() {
    const l = Nav.route.ligne;
    const cum = [0];
    for (let i = 1; i < l.length; i++) {
      cum.push(cum[i - 1] + Nav.metres(
        { lat: l[i - 1][0], lng: l[i - 1][1] }, { lat: l[i][0], lng: l[i][1] }));
    }
    Nav.cum = cum;
    Nav.longueur = cum[cum.length - 1] || 0;

    // offsets[i] = abscisse de la manœuvre qui ouvre l'étape i.
    const e = Nav.route.etapes;
    const off = [0];
    for (let i = 0; i < e.length; i++) off.push(off[i] + (e[i].distance || 0));
    Nav.offsets = off;
  },

  /* Où en est-on ? Rend l'écart au tracé et l'abscisse parcourue.
     Raisonner en abscisse est indispensable : un relevé GPS arrive toutes les
     une à trois secondes, soit vingt à soixante mètres en ville. Une étape
     validée par la seule proximité du carrefour — moins de vingt-cinq mètres —
     serait sautée la plupart du temps, et l'application continuerait
     d'annoncer un virage déjà passé. */
  progres(pos) {
    const l = Nav.route.ligne;
    let mini = Infinity, avance = 0;
    // Avec des arrêts, un aller-retour emprunte deux fois la même rue : on
    // cherche d'abord près de l'avancement connu, sinon le retour serait
    // confondu avec l'aller. Trop loin du tracé, on reprend tout.
    const ici = Nav.avanceConnue;
    if (Nav.route.arrets && Nav.route.arrets.length && Number.isFinite(ici)) {
      for (let i = 0; i < l.length - 1; i++) {
        if (Nav.cum[i + 1] < ici - 60 || Nav.cum[i] > ici + 400) continue;
        const r = Nav.projeter(pos, l[i], l[i + 1]);
        if (r.d < mini) { mini = r.d; avance = Nav.cum[i] + r.t * (Nav.cum[i + 1] - Nav.cum[i]); }
      }
      if (mini <= 40) return { ecart: mini, avance: avance };
      mini = Infinity;
    }
    for (let i = 0; i < l.length - 1; i++) {
      const r = Nav.projeter(pos, l[i], l[i + 1]);
      if (r.d < mini) {
        mini = r.d;
        avance = Nav.cum[i] + r.t * (Nav.cum[i + 1] - Nav.cum[i]);
      }
    }
    return { ecart: mini, avance: avance };
  },

  /* Arrêts ajoutés pas encore atteints. */
  etapesRestantes() {
    if (!Nav.route) return [];
    return Nav.route.etapes.slice(Math.max(0, Nav.actif ? Nav.etape : 0)).filter((e) => e.etape).map((e) => e.etape);
  },

  /* L'étape dont la manœuvre est encore devant, et ce qui reste pour
     l'atteindre. */
  prochaine(avance) {
    const e = Nav.route.etapes, off = Nav.offsets;
    let j = 1;
    while (j < e.length && off[j] <= avance + 5) j += 1;
    j = Math.min(j, e.length - 1);
    return { indice: j, etape: e[j], restant: Math.max(0, off[j] - avance) };
  },

  metres(a, b) {
    const dx = (b.lng - a.lng) * 111000 * 0.9963, dy = (b.lat - a.lat) * 111000;
    return Math.sqrt(dx * dx + dy * dy);
  },

  dire(texte) {
    if (Nav.muet || !('speechSynthesis' in window)) return;
    const v = new SpeechSynthesisUtterance(texte);
    v.lang = 'fr-FR';
    v.rate = 1.0;
    speechSynthesis.cancel();   // une consigne périmée ne doit pas retarder la suivante
    speechSynthesis.speak(v);
  },

  demarrer() {
    if ($('btnDemarrer').disabled) return toast('L’itinéraire n’est pas prêt.');
    if (!Nav.route) return toast('Choisissez d’abord une destination.');
    if (!('geolocation' in navigator)) return toast('Ce téléphone ne donne pas la position.');

    Nav.actif = true;
    Appareil.veille(true);
    if (typeof Vigilance !== 'undefined') Vigilance.demarrer();
    // Le guidage a sa propre vue (à plat, tournée) : on quitte la 3D.
    if (typeof Repere3D !== 'undefined' && Repere3D.isActive()) Repere3D.leave();
    etatSignalGPS('Recherche du signal GPS…', 'waiting');
    Nav.etape = 0;
    Nav.annonces = {};
    Nav.horsRoute = 0;
    Nav.alerteHorsZone = false;
    Nav.suiviAuto = true;
    Nav.cap = null;
    Nav.dernierPoint = null;
    Nav.vitesse = null;
    Nav.dernierTemps = null;
    Nav.zoomLisse = null;
    Nav.nordEnHaut = false;
    Nav.avanceConnue = 0;
    $('navRecentrer').hidden = true;
    majBarreGuidage(0);
    majVitesse();
    // Les autres itinéraires proposés n'ont plus rien à faire à l'écran.
    coucheAlternatives.clearLayers();
    Nav.zoomPalier = null;
    Nav.capCarte = null;
    // Trait plus épais en conduite, proportionnel à la largeur de l'écran.
    const epais = epaisseurGuidage(map.getContainer().clientWidth || 390);
    if (lignesRestantes[0]) lignesRestantes[0].setStyle({ weight: epais + 4 });
    if (lignesRestantes[1]) lignesRestantes[1].setStyle({ weight: epais });
    $('consigne').classList.add('on');
    // Recherche et filtres n'ont rien à faire là pendant le guidage, et la
    // bande de filtres dépassait sous le bandeau rouge.
    document.querySelector('#scrCarte .mapwrap').classList.add('guidage');
    $('trajet').classList.remove('on');
    document.getElementById('scrCarte').classList.remove('repere-route-preview');
    $('carteEtat').classList.add('guidage');
    majBoutonVoix();
    allerA('scrCarte');

    /* Le bandeau et la voix partent de la même étape : la première manœuvre
       réellement devant nous, pas l'instruction de départ déjà accomplie. */
    const depart = Geo.derniere
      ? Nav.prochaine(Nav.progres(Geo.derniere).avance)
      : { indice: 1, etape: Nav.route.etapes[Math.min(1, Nav.route.etapes.length - 1)], restant: null };
    Nav.etape = depart.indice;
    Nav.afficher(depart.etape, depart.restant);
    Nav.dire('Guidage démarré. ' + Nav.consigneTexte(depart.etape));

    /* watchPosition plutôt qu'une boucle de getCurrentPosition : le téléphone
       ne rend un point que lorsqu'il a bougé, ce qui ménage la batterie. */
    Position.pause();
    Nav.veille = navigator.geolocation.watchPosition(
      (p) => Nav.avancer({ lat: p.coords.latitude, lng: p.coords.longitude, precision: p.coords.accuracy,
        vitesse: Number.isFinite(p.coords.speed) && p.coords.speed >= 0 ? p.coords.speed : undefined,
        cap: (p.coords.heading !== null && Number.isFinite(p.coords.heading) && (p.coords.speed || 0) > 0.5) ? p.coords.heading : undefined }),
      (error) => {
        if (!Nav.actif) return;
        if (error.code === 1) {
          if (typeof TrajetTC !== 'undefined' && TrajetTC.apresNavigation()) return toast('Localisation refusée : autorisez le GPS pour être guidé.');
          Nav.arreter();
          $('trajet').classList.add('on');
          document.getElementById('scrCarte').classList.add('repere-route-preview');
          toast('Localisation refusée : autorisez le GPS pour être guidé.');
        } else {
          etatSignalGPS('Signal GPS indisponible · position non actualisée', 'error');
          toast('Signal GPS indisponible. Le suivi attend une nouvelle position.');
        }
      },
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 12000 }
    );
  },

  arreter() {
    if (Nav.veille !== null) { navigator.geolocation.clearWatch(Nav.veille); Nav.veille = null; }
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    Nav.actif = false;
    Appareil.veille(false);
    Position.reprendre();
    if (typeof Vigilance !== 'undefined') Vigilance.arreter();
    if (map.estMapLibre) map.vueNormale();
    effacerFlecheManoeuvre();
    Nav.rueActuelle = '';
    const st = styleModeTrajet();
    if (lignesRestantes[0]) lignesRestantes[0].setStyle({ weight: st.halo });
    if (lignesRestantes[1]) lignesRestantes[1].setStyle({ weight: st.epaisseur });
    if ($('consignePuis')) $('consignePuis').hidden = true;
    if ($('navVitesse')) $('navVitesse').hidden = true;
    if ($('navLimite')) $('navLimite').hidden = true;
    if ($('consigneVoies')) { $('consigneVoies').hidden = true; $('consigneVoies').replaceChildren(); delete $('consigneVoies').dataset.cle; }
    etatSignalGPS('Guidage terminé', 'waiting');
    $('consigne').classList.remove('on');
    document.querySelector('#scrCarte .mapwrap').classList.remove('guidage');
    $('carteEtat').classList.remove('guidage');
    majEtat();
  },

  consigneTexte(etape) {
    return etape ? direManoeuvre(etape) : 'Continuez';
  },

  afficher(etape, distance) {
    $('consigneTexte').textContent = Nav.consigneTexte(etape);
    $('consigneDistance').textContent = distance === null ? '—' : fmt.distance(distance);

    /* La flèche dit la manœuvre d'un coup d'œil : c'est ce qu'on lit en
       roulant, le texte ne vient qu'en second. */
    const m = (etape && etape.maneuver) || {};
    const d = traceFleche(m);
    // Montée dans un bus ou un bateau : le pictogramme du véhicule, pas une flèche.
    const vehicule = m.type === 'transit' && typeof Icones !== 'undefined'
      ? Icones.svg(etape.transport && etape.transport.type === 'bateau' ? 'ship' : 'bus', 24).replace(/^<svg[^>]*>|<\/svg>$/g, '') : '';
    $('consigneFleche').innerHTML = vehicule || '<path d="' + d + '"/>';
    Nav.afficherVoies(etape, distance);
  },

  /* Voies à prendre au prochain carrefour, comme Google Maps : une flèche par
     voie, les bonnes en blanc. Montrées à moins de 1 km de la manœuvre. */
  afficherVoies(etape, distance) {
    const zone = $('consigneVoies');
    if (!zone) return;
    const liste = typeof RepereVoies !== 'undefined' ? RepereVoies.voies(etape) : null;
    if (!liste || distance === null || !(distance < 1000)) { zone.hidden = true; zone.replaceChildren(); return; }
    const cle = JSON.stringify(liste);
    if (zone.dataset.cle !== cle) {
      zone.dataset.cle = cle;
      zone.replaceChildren(...liste.map((v) => {
        const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        s.setAttribute('viewBox', '0 0 24 24');
        s.setAttribute('class', 'voie' + (v.bonne ? ' bonne' : ''));
        const chemin = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        chemin.setAttribute('d', RepereVoies.trace(v.fleche));
        s.appendChild(chemin);
        return s;
      }));
      zone.setAttribute('aria-label', 'Voies : ' + liste.map((v, i) => (i + 1) + (v.bonne ? ' conseillée' : '')).join(', '));
    }
    zone.hidden = false;
  },

  /* « Puis » : la manœuvre suivante quand elle arrive vite après celle-ci
     (moins de 400 m), comme dans une appli de navigation. */
  afficherPuis(indice) {
    const zone = $('consignePuis');
    if (!zone || !Nav.route) return;
    const etapes = Nav.route.etapes || [];
    const ici = etapes[indice], ensuite = etapes[indice + 1];
    if (!ici || !ensuite || !(Number(ici.distance) < 400)) { zone.hidden = true; return; }
    const d = traceFleche(ensuite.maneuver || {});
    $('puisFleche').innerHTML = '<path d="' + d + '"/>';
    zone.hidden = false;
  },

  avancer(pos) {
    if (!Nav.actif || !Nav.route) return;
    Pays.situer(pos.lat, pos.lng);
    // Même contrôle géographique que Geo.obtenir : watchPosition renvoie
    // directement les coordonnées, y compris une simulation Chrome hors CI.
    // Ne jamais déplacer la carte ou publier le suivi vers l'océan.
    if (!dansZoneCouverte(pos.lat, pos.lng)) {
      etatSignalGPS('GPS hors des 16 pays couverts · corrigez les coordonnées dans Capteurs', 'error');
      if (!Nav.alerteHorsZone) {
        toast('GPS hors des 16 pays couverts : vérifiez la latitude et la longitude.');
        Nav.alerteHorsZone = true;
      }
      return;
    }
    Nav.alerteHorsZone = false;
    // Ignorer un point trop incertain pour ne pas créer de faux virages.
    if (Number.isFinite(pos.precision) && pos.precision > 80) {
      etatSignalGPS('Précision GPS faible · attente d’un meilleur signal', 'weak');
      return;
    }
    Geo.derniere = pos;
    if (typeof Repere3D !== 'undefined') Repere3D.updatePosition(pos);
    // Cap : celui du téléphone s'il le donne, sinon celui du déplacement.
    const prec = Nav.dernierPoint;
    const maintenant = Date.now();
    if (Number.isFinite(pos.vitesse)) Nav.vitesse = pos.vitesse;
    else if (prec && Nav.dernierTemps && maintenant - Nav.dernierTemps > 500) {
      Nav.vitesse = Nav.distanceM(prec, pos) / ((maintenant - Nav.dernierTemps) / 1000);
    }
    Nav.dernierTemps = maintenant;
    let cap = Number.isFinite(pos.cap) ? pos.cap : null;
    if (cap === null && prec && Nav.distanceM(prec, pos) > 3) cap = Nav.capEntre(prec, pos);
    if (cap === null) cap = Number.isFinite(Nav.cap) ? Nav.cap : null;
    Nav.cap = cap;
    Nav.dernierPoint = { lat: pos.lat, lng: pos.lng };
    // Carte tournée (MapLibre) : la flèche s'oriente par rapport à la carte.
    // Carte qui suit de près, comme une appli de guidage (elle choisit aussi
    // son orientation : la flèche se dessine ensuite par rapport à elle).
    if (Nav.suiviAuto !== false) Nav.recentrer(pos);
    const iconeNav = flecheNavigation(capAffiche(cap));
    if (marqueurMoi) { marqueurMoi.setLatLng([pos.lat, pos.lng]); marqueurMoi.setIcon(iconeNav); }
    else marqueurMoi = L.marker([pos.lat, pos.lng], { icon: iconeNav, zIndexOffset: 1000 }).addTo(map);

    // Tout va bien : rien à lire pour le conducteur (la ligne disparaît).
    etatSignalGPS('', 'active');

    /* Un point toutes les douze secondes suffit à suivre quelqu'un en direct,
       et ménage la base comme la batterie — un point à chaque relevé GPS (une
       à trois secondes) ne rendrait pas le suivi plus utile pour un proche. */
    if (Nav.suiviCode && Date.now() - Nav.suiviDernierEnvoi > 12000) {
      Nav.suiviDernierEnvoi = Date.now();
      Api.suiviMettreAJour(Nav.suiviCode, pos.lat, pos.lng).catch(() => {});
    }

    const pr = Nav.progres(pos);
    if (pr.ecart <= 60) Nav.avanceConnue = pr.avance;
    dessinerAvancementGPS(pr.avance);
    majBarreGuidage(pr.avance);

    /* Écart au tracé. Un seul point aberrant ne doit pas déclencher un
       recalcul : il faut trois relevés d'affilée au-delà de soixante mètres. */
    if (pr.ecart > 60) {
      Nav.horsRoute += 1;
      if (Nav.horsRoute >= 3) {
        Nav.horsRoute = 0;
        Nav.dire('Vous vous êtes écarté. Je recalcule.');
        const d = Nav.route.dest, nom = Nav.route.nom;
        tracerTrajet(d, nom, { etapes: Nav.etapesRestantes() }).then(() => { if (Nav.actif) { Nav.etape = 0; Nav.annonces = {}; } });
        return;
      }
    } else {
      Nav.horsRoute = 0;
    }

    const suite = Nav.prochaine(pr.avance);
    Nav.etape = suite.indice;
    const etape = suite.etape, restant = suite.restant;
    Nav.afficher(etape, restant);
    Nav.afficherPuis(suite.indice);
    const rueIci = Nav.route.etapes[Math.max(0, suite.indice - 1)];
    Nav.rueActuelle = rueIci && rueIci.name ? String(rueIci.name).trim() : '';
    majFlecheManoeuvre(suite.indice, restant);
    majVitesse();

    /* Trois annonces par manœuvre, aux distances où elles servent : le temps
       de changer de file, puis juste avant le carrefour. */
    const cle = suite.indice;
    const dites = Nav.annonces[cle] || {};
    const texte = Nav.consigneTexte(etape);
    if (restant < 400 && restant > 200 && !dites.loin) {
      dites.loin = 1; Nav.dire('Dans ' + fmt.distance(restant) + ', ' + minusculeInitiale(texte));
    } else if (restant < 150 && restant > 60 && !dites.proche) {
      dites.proche = 1; Nav.dire(texte);
    } else if (restant < 45 && !dites.maintenant) {
      dites.maintenant = 1; Appareil.vibrer('virage'); Nav.dire('Maintenant, ' + minusculeInitiale(texte));
    }
    Nav.annonces[cle] = dites;
    if (typeof Vigilance !== 'undefined') Vigilance.suivre(pos, pr.avance);

    // Ce qui reste jusqu'au bout : la longueur du tracé moins l'avancement.
    const total = Math.max(0, Nav.longueur - pr.avance);
    $('carteEtat').textContent = fmt.distance(total) + ' restants';

    // Retour au point de départ : ne pas « arriver » avant d'avoir fait les arrêts.
    if (total < 30 || (!Nav.etapesRestantes().length && Nav.metres(pos, Nav.route.dest) < 35)) {
      const aLArret = typeof TrajetTC !== 'undefined' && TrajetTC.enNavigation();
      Appareil.vibrer('arrivee');
      Nav.dire(aLArret ? Nav.route.nom + ' : vous y êtes.' : 'Vous êtes arrivé.');
      toast(aLArret ? 'Vous êtes à : ' + Nav.route.nom : 'Arrivé à destination.');
      finirTrajet();
      if (!aLArret && !window.RepereSimulation?.actif) Appareil.reussite();
    }
  }
};

function majBoutonVoix() {
  const b = $('btnVoix');
  b.classList.toggle('muet', Nav.muet);
  $('voixIcone').innerHTML = Nav.muet
    ? '<path d="M11 5L6 9H3v6h3l5 4z"/><path d="M16 9l5 6M21 9l-5 6"/>'
    : '<path d="M11 5L6 9H3v6h3l5 4z"/><path d="M16 9a4 4 0 010 6"/>';
}

$('btnDemarrer').addEventListener('click', () => {
  $('navNote').textContent = 'Estimation sans trafic en temps réel';
  Nav.demarrer();
});

/* ═══ PARTAGE DE TRAJET EN DIRECT ═══
   Un lien que n'importe qui ouvre sans installer l'application, et qui montre
   la position bouger en temps réel pendant qu'on roule — ce que ne permettait
   jusque-là que le point figé de l'écran Partager. */
function majBoutonSuivi() {
  const b = $('btnPartagerTrajet');
  b.querySelector('span:last-child').textContent = Nav.suiviCode ? 'Partage actif' : 'En direct';
  b.setAttribute('aria-label', Nav.suiviCode ? 'Partage actif : renvoyer le lien' : 'Partager ce trajet en direct');
}

function suiviLien(code) {
  return Partage.base() + 'suivi.html?c=' + encodeURIComponent(code);
}

$('btnPartagerTrajet').addEventListener('click', async () => {
  if (Nav.suiviCode) {
    window.open(Partage.whatsapp('Je partage ma position en direct.\n' + suiviLien(Nav.suiviCode)), '_blank');
    return;
  }
  if (!Nav.route || !Geo.derniere) return toast('Trace d’abord un trajet.');
  const b = $('btnPartagerTrajet');
  b.disabled = true;
  try {
    const d = await Api.suiviCreer({
      lat: Geo.derniere.lat, lng: Geo.derniere.lng,
      dest_lat: Nav.route.dest.lat, dest_lng: Nav.route.dest.lng, dest_nom: Nav.route.nom
    });
    Nav.suiviCode = d.code;
    Nav.suiviDernierEnvoi = Date.now();
    majBoutonSuivi();
    window.open(Partage.whatsapp('Je partage ma position en direct.\n' + suiviLien(d.code)), '_blank');
  } catch (e) { toast('Partage impossible. Réessayez.'); }
  b.disabled = false;
});
$('btnVoix').addEventListener('click', () => {
  Nav.muet = !Nav.muet;
  Store.ecrire('muet', Nav.muet);
  majBoutonVoix();
  if (Nav.muet && 'speechSynthesis' in window) speechSynthesis.cancel();
  toast(Nav.muet ? 'Voix coupée.' : 'Voix rétablie.');
});
majBoutonVoix();

/* ═══ RECHERCHE DE DESTINATION ═══ */
/* Les réponses tardives ne doivent jamais remplacer la nouvelle recherche. */
let numeroRecherche = 0;
let minuteur;
function afficherSuggestions() {
  $('suggest').classList.add('on');
  $('qDest').setAttribute('aria-expanded', 'true');
}
function fermerSuggestions() {
  $('suggest').classList.remove('on');
  $('qDest').setAttribute('aria-expanded', 'false');
}
function annulerRecherche() {
  ++numeroRecherche;
  clearTimeout(minuteur);
  fermerSuggestions();
}
function etatRecherche(message) {
  const s = $('suggest');
  const note = document.createElement('p');
  note.className = 'repere-search-state';
  note.textContent = message;
  s.replaceChildren(note);
  afficherSuggestions();
}
/* o : titre, remarques et action propres à une demande écrite comme on parle. */
function proposer(items, o) {
  o = o || {};
  const s = $('suggest');
  s.replaceChildren();
  if (!items.length) {
    etatRecherche('Aucun lieu trouvé. Essayez un nom de quartier ou un code de repère.');
    return;
  }
  const entete = document.createElement('div');
  entete.className = 'repere-results-heading';
  entete.textContent = o.titre || items.length + ' résultat' + (items.length > 1 ? 's' : '');
  s.appendChild(entete);
  (o.notes || []).forEach((t) => {
    const p = document.createElement('p');
    p.className = 'repere-demande-note';
    p.textContent = t;
    s.appendChild(p);
  });
  items.forEach((it) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'repere-result-item';
    const picto = document.createElement('span');
    picto.className = 'repere-result-icon';
    picto.setAttribute('aria-hidden', 'true');
    const pr = ReperePoi.profil(it);
    picto.innerHTML = Icones.svg(pr.icone, 18);
    picto.style.color = pr.couleur;
    const corps = document.createElement('span');
    corps.className = 'grow';
    const titre = document.createElement('span');
    titre.className = 'nm';
    titre.textContent = String(it.nom || 'Lieu');
    const sous = document.createElement('span');
    sous.className = 'sub';
    sous.textContent = String(it.sous || it.etiquette || 'Repère local');
    corps.append(titre, sous);
    const fleche = document.createElement('span');
    fleche.className = 'repere-result-arrow';
    fleche.setAttribute('aria-hidden', 'true');
    fleche.textContent = '›';
    b.append(picto, corps, fleche);
    b.addEventListener('click', () => {
      $('qDest').value = String(it.nom || '');
      annulerRecherche();
      $('qDest').blur();
      if (o.choisir) o.choisir(it); else ouvrirFicheLieu(it);
    });
    s.appendChild(b);
  });
  afficherSuggestions();
}

/* Villes régionales : complément local, sans dépendance au géocodeur ivoirien. */
function villesRegionales(query) {
  const catalogue = window.RepereWestAfrica;
  if (!catalogue || !Array.isArray(catalogue.cities)) return [];
  if (normaliserRecherche(query).length < 2) return [];
  const paysDe = (ville) => (catalogue.countries || []).find((p) => p.code === ville.country);
  /* Tolérance aux fautes (ADR-05) : « yamousoukro » trouve Yamoussoukro.
     Les correspondances exactes passent devant les approchées. */
  return catalogue.cities.concat(window.RepereVilles || []).map((ville) => {
    const pays = paysDe(ville);
    const scores = [scoreNom(query, ville.name),
      scoreNom(query, ville.name + ' ' + (pays ? pays.name : ville.country))].filter((x) => x !== null);
    return { ville, pays, score: scores.length ? Math.min.apply(null, scores) : null };
  }).filter((x) => x.score !== null)
    .sort((a, b) => a.score - b.score)
    .slice(0, 8).map(({ ville, pays }) => ({
      nom: ville.name, ville: ville.name, lat: ville.lat, lng: ville.lng,
      centreIndicatif: true, etiquette: 'Centre-ville indicatif',
      sous: (pays ? pays.name : ville.country) + ' · Centre-ville indicatif' }));
}

function vueResultat(l) {
  return {
    nom: l.nom, etiquette: l.libelle, libelle: l.libelle,
    sous: [l.approche ? 'Nom proche' : null, l.libelle,
      Geo.derniere && l.distance_m != null ? fmt.distance(l.distance_m) : null, l.commune]
      .filter(Boolean).join(' · '),
    categorie: l.categorie, commune: l.commune, quartier: l.quartier, ville: l.ville,
    geocode: l.geocode, distance_m: l.distance_m, lat: l.lat, lng: l.lng, centreIndicatif: l.centreIndicatif === true
  };
}

/* ═══ DEMANDER COMME ON PARLE ═══ */
function appliquerOptionsDemande(o) {
  const mode = o.mode && document.querySelector('input[name="routeMode"][value="' + o.mode + '"]');
  if (mode) mode.checked = true;
  if (o.autoroutes) $('routeAutoroutes').value = o.autoroutes;
  if (o.sansPeage) $('routeSansPeage').checked = true;
  ajusterOptionsTrajet();
}
function ligneDemande(titre, sous, icone, fait) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'repere-result-item repere-demande';
  b.innerHTML = '<span class="repere-result-icon" aria-hidden="true">' + Icones.svg(icone, 18) + '</span><span class="grow"><span class="nm"></span><span class="sub"></span></span>';
  b.querySelector('.nm').textContent = titre;
  b.querySelector('.sub').textContent = sous;
  b.addEventListener('click', fait);
  return b;
}
/* Demandé une seule fois, après une vraie phrase, jamais avant le résultat. */
function demanderAccordPhrases(q, but, nombre) {
  if (Demander.accord() !== null) { Demander.envoyer(q, but, nombre); return; }
  const d = document.createElement('div');
  d.className = 'repere-demande-accord';
  const p = document.createElement('p');
  p.textContent = 'Partager vos phrases de recherche pour que RepèreMaps comprenne mieux ? Sans votre nom, votre numéro ni votre position.';
  const oui = document.createElement('button'), non = document.createElement('button');
  oui.type = non.type = 'button';
  oui.textContent = 'Oui, partager';
  non.textContent = 'Non';
  const repondre = (v) => { Demander.choisir(v); d.remove(); majPhrases(); if (v) { Demander.envoyer(q, but, nombre); toast('Merci. Modifiable dans Profil.'); } };
  oui.addEventListener('click', () => repondre(true));
  non.addEventListener('click', () => repondre(false));
  d.append(p, non, oui);
  $('suggest').appendChild(d);
}
/* Rend vrai si la demande a été comprise et a reçu une réponse. */
async function repondreDemande(c, q, demande) {
  const perimee = () => demande !== numeroRecherche || $('qDest').value.trim() !== q;
  let r;
  try {
    r = await Demander.repondre(c, () => (Geo.derniere ? Promise.resolve(Geo.derniere)
      : new Promise((ok, non) => localiser(ok, (m) => non(Object.assign(new Error(m), { gps: true }))))));
  } catch (e) {
    if (perimee()) return true;
    if (!e.gps) return false;
    etatRecherche(e.message);
    return true;
  }
  if (perimee()) return true;
  if (!r) return false;
  const notes = r.notes.slice();
  if (r.depart) notes.push('Départ : ' + r.depart.nom + '.');
  if (r.lieux.length) {
    proposer(r.lieux.map(vueResultat), { titre: r.titre, notes, choisir: r.but === 'aller' ? (l) => {
      appliquerOptionsDemande(r.options);
      allerA('scrCarte');
      tracerTrajet({ lat: Number(l.lat), lng: Number(l.lng) }, l.nom, r.depart ? { depart: r.depart } : undefined);
    } : null });
  } else etatRecherche(notes.join(' '));
  const mots = ligneDemande('Chercher ces mots exacts', q, 'search', () => chercherDestination(true, true));
  $('suggest').appendChild(mots);
  if (c.garde && Garde.ici(r.lieux[0] || map.getCenter())) {
    const g = ligneDemande('Pharmacies de garde', 'Liste officielle de l’UNPPCI', 'clock', Garde.ouvrir);
    g.id = 'demandeGarde';
    const avant = $('suggest').querySelector('.repere-result-item');
    $('suggest').insertBefore(g, avant);
  }
  demanderAccordPhrases(q, c.but, r.lieux.length);
  return true;
}
/* Barre vide : montrer qu'on peut écrire comme on parle. */
function montrerExemples() {
  if ($('qDest').value.trim()) return;
  const s = $('suggest'), t = document.createElement('div');
  t.className = 'repere-results-heading';
  t.textContent = 'Assistant · demandez comme vous parlez';
  s.replaceChildren(t);
  [['Une pharmacie près de moi', 'cross'], ['Aller au Plateau sans péage', 'route'], ['Un maquis à Marcory', 'utensils']].forEach(([x, i]) =>
    s.appendChild(ligneDemande(x, 'Exemple', i, () => { $('qDest').value = x; $('qDest').blur(); chercherDestination(true); })));
  afficherSuggestions();
}
$('qDest').addEventListener('focus', montrerExemples);
$('btnAssistant').addEventListener('click', () => {
  $('qDest').value = '';
  $('qDest').dispatchEvent(new Event('input', { bubbles: true }));
  $('qDest').focus();
  montrerExemples();
});
Dicter.brancher($('btnDicter'), {
  texte(t, fini) {
    $('qDest').value = t;
    $('qDest').dispatchEvent(new Event('input', { bubbles: true }));
    if (fini) { $('qDest').blur(); chercherDestination(true); }
  },
  message: toast,
  etat(actif) {
    $('qDest').placeholder = actif ? 'Parlez…' : 'Où voulez-vous aller ?';
    if (actif) { $('qDest').value = ''; $('qDest').blur(); annulerRecherche(); if ('speechSynthesis' in window) speechSynthesis.cancel(); }
  }
});
function majPhrases() { $('pPhrases').value = Demander.accord() === true ? 'oui' : 'non'; }
$('pPhrases').addEventListener('change', () => { Demander.choisir($('pPhrases').value === 'oui'); toast('Enregistré.'); });
majPhrases();

/* ouvrir : la touche Rechercher ou la loupe mènent droit au repère quand on a tapé son code. */
async function chercherDestination(ouvrir, exact) {
  clearTimeout(minuteur);
  const q = $('qDest').value.trim();
  const demande = ++numeroRecherche;
  if (q.length < 2) { fermerSuggestions(); return; }
  const phrase = exact === true ? null : Demander.lire(q);
  if (phrase && ouvrir !== true) {
    // Tant qu'on écrit, rien n'est lancé : la phrase n'est pas finie.
    $('suggest').replaceChildren(ligneDemande(q, 'Touchez pour chercher', 'search', () => { $('qDest').blur(); chercherDestination(true); }));
    afficherSuggestions();
    return;
  }
  etatRecherche('Recherche des lieux…');

  /* Coordonnées saisies (ADR-04) : « 5.36, -4.01 », « 5°21'N 4°0'W »… */
  const coords = lireCoordonnees(q);
  if (coords) {
    return proposer([{
      nom: coords.lat.toFixed(5) + ', ' + coords.lng.toFixed(5), etiquette: 'Coordonnées',
      sous: dansZoneCouverte(coords.lat, coords.lng)
        ? 'Position saisie'
        : 'Position saisie · hors des 16 pays couverts',
      lat: coords.lat, lng: coords.lng
    }]);
  }

  const code = completerGeocode(q);
  if (RE_GEOCODE.test(code)) {
    try {
      const d = await Api.decoder(code);
      if (demande !== numeroRecherche || $('qDest').value.trim() !== q) return;
      proposer([{
        nom: d.geocode || code, geocode: d.geocode || code, etiquette: 'Repère',
        sous: [d.quartier, d.ville].filter(Boolean).join(', '),
        quartier: d.quartier, ville: d.ville, lat: d.lat, lng: d.lng
      }]);
      if (ouvrir === true) $('suggest').querySelector('.repere-result-item')?.click();
      return;
    } catch (e) {
      if (demande !== numeroRecherche) return;
      // Un nom de lieu d'une douzaine de lettres (« Yamoussoukro ») a la forme
      // d'un code sans tirets : dans ce cas, on cherche le lieu. Un texte avec
      // tiret, espace ou chiffre est bien un code mal saisi.
      if (/[-\s\d]/.test(q)) {
        etatRecherche('Code non reconnu. Vérifiez-le et réessayez.');
        return;
      }
    }
  }
  if (phrase && await repondreDemande(phrase, q, demande)) return;
  try {
    const d = await Api.lieux(q, 12, positionRecherche());
    if (demande !== numeroRecherche || $('qDest').value.trim() !== q) return;
    const resultatsApi = (d.lieux || []).map(vueResultat);
    proposer(resultatsApi.concat(villesRegionales(q).filter((ville) =>
      !resultatsApi.some((lieu) => lieu.lat === ville.lat && lieu.lng === ville.lng))));
    // Une phrase non comprise, sans résultat : c'est celle qui nous apprend le plus.
    if (ouvrir === true && exact !== true && !resultatsApi.length && q.split(/\s+/).length > 2) demanderAccordPhrases(q, 'aucun', 0);
  } catch (e) {
    if (demande !== numeroRecherche) return;
    const villes = villesRegionales(q);
    if (villes.length) proposer(villes);
    else etatRecherche(navigator.onLine === false ? 'Sans réseau, téléchargez d’abord votre ville : Profil, puis Hors ligne.'
      : 'La recherche ne répond pas. Réessayez dans un instant.');
  }
}

$('qDest').addEventListener('input', () => {
  ++numeroRecherche;
  clearTimeout(minuteur);
  const q = $('qDest').value.trim();
  if (!q) { montrerExemples(); return; }
  if (q.length < 2) { fermerSuggestions(); return; }
  minuteur = setTimeout(() => chercherDestination(), 320);
});
$('btnChercher').addEventListener('click', () => chercherDestination(true));
$('qDest').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { e.preventDefault(); $('qDest').blur(); chercherDestination(true); }
  if (e.key === 'ArrowDown') {
    const premier = $('suggest').querySelector('button.repere-result-item');
    if (premier) { e.preventDefault(); premier.focus(); }
  }
});
$('suggest').addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { annulerRecherche(); $('qDest').focus(); return; }
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  const boutons = Array.from($('suggest').querySelectorAll('button.repere-result-item'));
  const indice = boutons.indexOf(document.activeElement);
  if (indice < 0) return;
  e.preventDefault();
  if (e.key === 'ArrowUp' && indice === 0) $('qDest').focus();
  else boutons[(indice + (e.key === 'ArrowDown' ? 1 : -1) + boutons.length) % boutons.length].focus();
});

/* Appui long sur la carte : y aller sans rien taper. */
let presse;
map.on('mousedown touchstart', (e) => {
  clearTimeout(presse);
  // Pendant le guidage, toucher la carte (pour la tourner, zoomer, regarder
  // plus loin) ne doit jamais changer la destination.
  if (Nav.actif || !e.latlng) return;
  // Deux doigts : c'est un zoom ou une rotation, pas un appui long.
  const t = e.originalEvent && e.originalEvent.touches;
  if (t && t.length > 1) return;
  presse = setTimeout(() => { if (!Nav.actif) tracerTrajet(e.latlng, 'Point sur la carte'); }, 650);
});
['mouseup', 'touchend', 'dragstart', 'movestart', 'move', 'zoomstart', 'rotate'].forEach((ev) => map.on(ev, () => clearTimeout(presse)));

/* ═══ SIGNALER ═══ */
/* Le lieu est celui où l'on a ouvert l'écran, pas celui où l'on a fini de
   choisir : en roulant, la marque glissait de cent mètres ou plus. Passé trois
   minutes, ce point ne veut plus rien dire : on reprend la position. */
const POINT_SIGNAL_MS = 180000;
let pointSignal = null;
function noterPointSignal() {
  const debut = Date.now();
  pointSignal = { debut, attente: new Promise((ok) => Geo.obtenir((p) => ok({ lat: p.lat, lng: p.lng }), () => ok(null))) };
}
async function lieuDuSignal(onOk, onErr) {
  const x = pointSignal;
  const p = x && Date.now() - x.debut < POINT_SIGNAL_MS ? await x.attente : null;
  if (p) onOk(p); else Geo.obtenir(onOk, onErr);
}
SIGNAUX.forEach((s) => {
  const b = document.createElement('button');
  b.className = 'typ';
  b.dataset.type = s.id;
  b.innerHTML = Icones.svg(s.icone, 24) + '<b>' + s.nom + '</b><em>' + s.duree + '</em>';
  b.addEventListener('click', () => {
    S.signalChoisi = s.id;
    $('grilleTypes').querySelectorAll('.typ').forEach((x) => x.classList.toggle('on', x.dataset.type === s.id));
    $('btnEnvoyerSignal').disabled = false;
  });
  $('grilleTypes').appendChild(b);
});

/* Hors guidage, la voix choisit le type ; on relit, puis on touche « Envoyer ». */
Dicter.brancher($('btnDireSignal'), {
  texte(t, fini) {
    $('direSignalTexte').textContent = t;
    if (!fini) return;
    const r = SignalVocal.lire(t), id = r && (r.pluie ? 'inondation' : r.type);
    const b = id && $('grilleTypes').querySelector('.typ[data-type="' + id + '"]');
    if (!b) { toast(r && r.non === 'passe' ? 'Signalez seulement ce que vous voyez maintenant.' : r && r.non ? 'Tant mieux, rien n’est signalé.' : 'Pas compris. Réessayez ou touchez un bouton.'); return; }
    b.click();
    b.scrollIntoView({ block: 'nearest' });
    toast(b.querySelector('b').textContent + ' choisi. Touchez Envoyer si c’est ici.');
  },
  message: toast,
  etat(actif) { $('direSignalTexte').textContent = actif ? 'Je vous écoute…' : 'Dites ce que vous voyez'; }
});

$('btnSignaler').addEventListener('click', () => { if (Nav.actif) Vigilance.panneau(); else allerA('scrSignaler'); });

$('segSignal').querySelectorAll('button').forEach((b) => {
  b.addEventListener('click', () => {
    $('segSignal').querySelectorAll('button').forEach((x) => x.classList.remove('on'));
    b.classList.add('on');
    const route = b.dataset.volet === 'route';
    $('voletRoute').style.display = route ? 'flex' : 'none';
    $('voletAdresse').style.display = route ? 'none' : 'flex';
  });
});

$('btnEnvoyerSignal').addEventListener('click', () => {
  if (!S.signalChoisi) return;
  const b = $('btnEnvoyerSignal');
  b.disabled = true;
  lieuDuSignal(async (p) => {
    try {
      const d = await Api.signaler({
        type: S.signalChoisi, lat: p.lat, lng: p.lng,
        appareil: Store.appareil()
      });
      const pts = Points.crediter('signal');
      toast(d.fusionne ? 'Déjà signalé — confirmé. +' + pts + ' points.' : 'Signalé. Merci. +' + pts + ' points.');
      S.signalChoisi = null;
      $('grilleTypes').querySelectorAll('.typ').forEach((x) => x.classList.remove('on'));
      chargerAlertes();
      allerA('scrCarte');
    } catch (e) { toast(e.message || 'Envoi impossible.'); }
    b.disabled = true;
  }, (m) => { toast(/16 pays/.test(m) ? 'On signale sur place, dans l’un des 16 pays couverts.' : m); b.disabled = false; });
});

/* ═══ APPORTS D'ADRESSE ═══ */
APPORTS.forEach((a) => {
  const b = document.createElement('button');
  b.className = 'item';
  b.innerHTML = '<span class="chip">+' + BAREME[a.id] + '</span>' +
    '<span class="grow"><span class="nm">' + a.titre + '</span>' +
    '<span class="sub">' + a.sous + '</span></span><span class="lab">&rarr;</span>';
  b.addEventListener('click', () => ouvrirApport(a));
  $('listeApports').appendChild(b);
});

function ouvrirApport(a) {
  const c = ouvrirFeuille(a.titre);
  let f1 = null, f2 = null;
  if (a.id === 'voisin') {
    f1 = champ(c, 'Nom ou surnom', 'ex. Tantie Awa');
    f2 = champ(c, 'Repère', 'ex. deuxième portail après le kiosque', true);
  } else if (a.id === 'repere') {
    f1 = champ(c, 'Ce qu\u2019on voit ici', 'ex. église catholique, mur ocre', true);
  } else if (a.id === 'commerce') {
    f1 = champ(c, 'Nom du commerce', 'ex. Alimentation Bénédiction');
    f2 = champ(c, 'Ce qu\u2019on y trouve', 'ex. alimentation, crédit téléphonique');
  } else if (a.id === 'photo') {
    f1 = champ(c, 'Ce que le livreur doit chercher', 'ex. portail bleu, numéro 14 peint', true);
  } else {
    f1 = champ(c, 'Nom employé par les gens', 'ex. rue du marché, voie du château d\u2019eau');
  }

  const note = document.createElement('span');
  note.className = 'sub';
  note.textContent = 'La position de votre téléphone est jointe. Ne renseignez l\u2019adresse de quelqu\u2019un qu\u2019avec son accord.';
  c.appendChild(note);

  const env = document.createElement('button');
  env.className = 'cta';
  env.innerHTML = 'Envoyer<i>&rarr;</i>';
  env.addEventListener('click', () => {
    if (!f1.value.trim()) return toast('Remplissez au moins le premier champ.');
    env.disabled = true;
    Geo.obtenir(async (p) => {
      const texte = [f1.value.trim(), f2 && f2.value.trim()].filter(Boolean).join(' — ');
      try {
        await Api.apprendre({
          adresse_originale: '[' + a.id + '] ' + texte,
          lat: p.lat, lng: p.lng, quartier: '', source: 'contributeur'
        });
        feuille.classList.remove('on');
        toast('Merci. +' + Points.crediter(a.id) + ' points.');
      } catch (e) { toast(e.message || 'Envoi impossible.'); }
      env.disabled = false;
    }, (m) => { env.disabled = false; toast(m); });
  });
  c.appendChild(env);
}

/* ═══ SUR LA ROUTE ═══ */
function majAlertes() {
  const l = $('listeAlertes');
  $('rAutour').textContent = S.alertes.length;
  if (!S.alertes.length) {
    l.innerHTML = '<div class="empty">Rien à signaler autour de vous.<br/>Bonne route.</div>';
    return;
  }
  l.innerHTML = '';
  S.alertes.slice(0, 40).forEach((a) => {
    const b = document.createElement('button');
    b.className = 'alerte';
    b.innerHTML = '<span class="pip' + (a.fiabilite < 45 ? ' vieux' : '') + '"></span>' +
      '<span style="flex:1;min-width:0;display:flex;flex-direction:column;gap:3px">' +
      '<span class="nm">' + echapper(a.libelle) + '</span>' +
      '<span class="sub">à ' + fmt.distance(a.distance_m) + ' · il y a ' + echapper(a.age_min) + ' min</span></span>' +
      '<span class="chip dim">' + echapper(a.confirmations) + '</span>';
    b.addEventListener('click', () => {
      allerA('scrCarte');
      setTimeout(() => map.setView([a.lat, a.lng], 17), 80);
    });
    l.appendChild(b);
  });
}

async function chargerStatsRoute() {
  try {
    const d = await Api.statsRoute();
    serveurEstReveille();
    $('rVille').textContent = d.actifs != null ? d.actifs : '—';
    $('rJour').textContent = d.signales_24h != null ? d.signales_24h : '—';
  } catch (e) { /* sans importance : l'écran reste lisible */ }
}

$('btnRafraichir').addEventListener('click', () => {
  chargerAlertes();
  chargerStatsRoute();
  toast('Actualisé.');
});

/* ═══ MES LIEUX ═══ */
/* Domicile et Travail (écran Trajets) : visibles aussi dans Enregistrés. */
function majRaccourcis() {
  const zone = $('mesRaccourcis');
  if (!zone || typeof RaccourcisTrajet === 'undefined') return;
  zone.replaceChildren();
  [['domicile', 'Domicile', 'house'], ['travail', 'Travail', 'briefcase']].forEach(([type, nom, ic]) => {
    const l = RaccourcisTrajet.lire(type);
    const d = document.createElement('div');
    d.className = 'item';
    const pic = document.createElement('span');
    pic.className = 'repere-raccourci-icone';
    pic.setAttribute('aria-hidden', 'true');
    pic.innerHTML = Icones.svg(ic, 18);
    const corps = document.createElement('span');
    corps.className = 'grow';
    const t = document.createElement('span');
    t.className = 'nm';
    t.textContent = nom;
    const sous = document.createElement('span');
    sous.className = 'sub';
    sous.style.fontSize = '12px';
    sous.textContent = l ? (l.nom || 'Défini') : 'Pas encore défini';
    corps.append(t, sous);
    const b = document.createElement('button');
    b.className = 'chip acc';
    b.textContent = l ? 'Y aller' : 'Définir';
    b.addEventListener('click', () => {
      if (l) { allerA('scrCarte'); tracerTrajet({ lat: l.lat, lng: l.lng }, nom); }
      else if (window.RepereTrajets) RepereTrajets.ouvrir({ definir: type });
    });
    d.append(pic, corps, b);
    zone.appendChild(d);
  });
}

/* Indication et photo du portail, pour qu'un livreur trouve la porte du
   premier coup. Visibles par toute personne qui a le code. */
async function ouvrirDetailsLivraison(lieu) {
  const dlg = document.createElement('dialog');
  dlg.className = 'repere-details-livraison';
  dlg.innerHTML =
    '<form method="dialog">' +
    '<h3>Pour le livreur</h3>' +
    '<p class="sub">' + echapper(lieu.nom) + ' · <span class="mn">' + echapper(lieu.geocode) + '</span></p>' +
    '<label for="dlIndication">Indication</label>' +
    '<textarea id="dlIndication" maxlength="280" rows="3" placeholder="Ex. maison bleue derrière la mosquée, portail noir"></textarea>' +
    '<label>Photo du portail</label>' +
    '<img id="dlApercu" alt="Photo du portail" hidden/>' +
    '<label class="repere-dl-photo"><input type="file" id="dlPhoto" accept="image/*" capture="environment"/><span>Ajouter une photo</span></label>' +
    '<button type="button" class="chip dim" id="dlRetirer" hidden>Retirer la photo</button>' +
    '<p class="sub">Visible par toute personne qui a ce code. N\u2019y mettez pas votre numéro.</p>' +
    '<div class="row"><button type="button" class="chip dim" id="dlAnnuler">Annuler</button>' +
    '<button type="button" class="chip acc" id="dlEnregistrer">Enregistrer</button></div>' +
    '</form>';
  document.body.appendChild(dlg);
  const fermer = () => { dlg.close(); dlg.remove(); };
  let photo;                       // undefined : inchangée ; '' : retirée ; data-URL : nouvelle
  const apercu = dlg.querySelector('#dlApercu');
  try {
    const d = await Api.detailsGeocode(lieu.geocode);
    dlg.querySelector('#dlIndication').value = d.indication || '';
    if (d.photo) { apercu.src = Api.photoGeocode(lieu.geocode) + '?t=' + Date.now(); apercu.hidden = false; dlg.querySelector('#dlRetirer').hidden = false; }
  } catch (e) { /* rien d'enregistré encore */ }
  dlg.querySelector('#dlPhoto').addEventListener('change', async (ev) => {
    const f = ev.target.files && ev.target.files[0];
    if (!f) return;
    try {
      photo = await reduirePhoto(f);
      apercu.src = photo; apercu.hidden = false;
      dlg.querySelector('#dlRetirer').hidden = false;
    } catch (e) { toast(e.message); }
  });
  dlg.querySelector('#dlRetirer').addEventListener('click', () => {
    photo = ''; apercu.hidden = true; apercu.removeAttribute('src');
    dlg.querySelector('#dlRetirer').hidden = true;
  });
  dlg.querySelector('#dlAnnuler').addEventListener('click', fermer);
  dlg.querySelector('#dlEnregistrer').addEventListener('click', async () => {
    const corps = { indication: dlg.querySelector('#dlIndication').value };
    if (photo !== undefined) corps.photo = photo;
    try {
      await Api.ecrireDetails(lieu.geocode, corps);
      toast('Enregistré : le livreur le verra en ouvrant votre code.');
      fermer();
    } catch (e) { toast(e.message || 'Enregistrement impossible.'); }
  });
  dlg.showModal();
}

function majLieux() {
  majRaccourcis();
  const l = $('mesLieux');
  const mes = Lieux.liste();
  l.innerHTML = '';
  if (!mes.length) {
    l.innerHTML = '<div class="repere-en-vide">' + Icones.svg('bookmark', 26) + '<strong>Aucun lieu enregistré</strong><span>Enregistrez votre maison ou votre boutique pour la partager en un geste.</span></div>';
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'repere-tc-actualiser'; b.textContent = 'Créer mon repère';
    b.addEventListener('click', () => allerA('scrPartager'));
    l.firstChild.appendChild(b);
  }
  mes.forEach((x) => {
    const d = document.createElement('div');
    d.className = 'item';
    d.innerHTML = '<span class="grow"><span class="nm">' + echapper(x.nom) + '</span>' +
      '<span class="sub mn" style="font-size:12px">' + echapper(x.geocode) + '</span></span>';

    const y = document.createElement('button');
    y.className = 'chip acc';
    y.textContent = 'Y aller';
    y.addEventListener('click', async () => {
      try {
        const p = await Api.decoder(x.geocode);
        allerA('scrCarte');
        tracerTrajet({ lat: p.lat, lng: p.lng }, x.nom);
      } catch (e) { toast('Code illisible.'); }
    });

    const s = document.createElement('button');
    s.className = 'chip dim';
    s.textContent = 'Partager';
    s.addEventListener('click', () => {
      const t = Partage.texte(x.geocode, x.phrase, x.note, S.user && S.user.nom, x.nom);
      Mesure.compter('partage');
      Lieux.noterPartage({ geocode: x.geocode, phrase: x.phrase, canal: 'WhatsApp' });
      window.open(Partage.whatsapp(t), '_blank');
    });

    const g = document.createElement('button');
    g.className = 'chip dim';
    g.textContent = 'Pour le livreur';
    g.addEventListener('click', () => ouvrirDetailsLivraison(x));

    d.append(y, s);
    // Un lieu public n'est pas à soi : pas de photo de portail à lui ajouter.
    if (x.public) {
      const o = document.createElement('button');
      o.className = 'chip dim';
      o.textContent = 'Retirer';
      o.addEventListener('click', () => { Lieux.retirer(x.geocode); majLieux(); });
      d.append(o);
    } else d.append(g);
    l.appendChild(d);
  });

  const p = $('mesPartages');
  const envois = Lieux.partages();
  p.innerHTML = '';
  if (!envois.length) {
    p.innerHTML = '<div class="repere-en-vide petit"><span>Les lieux que vous envoyez apparaîtront ici.</span></div>';
    return;
  }
  envois.forEach((x) => {
    const jours = Math.floor((Date.now() - x.quand) / 86400000);
    const quand = jours === 0 ? 'aujourd\u2019hui' : jours === 1 ? 'hier' : 'il y a ' + jours + ' jours';
    const d = document.createElement('div');
    d.className = 'item';
    d.innerHTML = '<span class="grow"><span class="nm" style="font-weight:700">par ' + echapper(x.canal) + '</span>' +
      '<span class="sub">' + echapper(x.phrase || x.geocode) + ' · ' + quand + '</span></span>';
    const r = document.createElement('button');
    r.className = 'chip dim';
    r.textContent = 'Renvoyer';
    r.addEventListener('click', () => {
      window.open(Partage.whatsapp(Partage.texte(x.geocode, x.phrase, '', S.user && S.user.nom, x.nom)), '_blank');
    });
    d.appendChild(r);
    p.appendChild(d);
  });
}

$('btnAjouterLieu').addEventListener('click', () => allerA('scrPartager'));

/* ═══ PROFIL ═══ */
function majProfil() {
  S.user = Store.lire('user', null);
  const pts = Points.total();
  $('pPoints').textContent = pts;
  $('pApports').textContent = Points.apports();
  $('pRang').textContent = '—';

  // Les mêmes niveaux que dans Contribuer : deux échelles pour les mêmes points, on s'y perdait.
  const nv = Points.niveau(pts);
  $('pBadge').textContent = 'Niveau ' + nv.numero;
  $('pBadgeNote').textContent = pts ? 'Merci pour votre aide.' : 'Ajoutez un lieu ou signalez un problème pour gagner vos premiers points.';
  const vehicule = document.querySelector('input[name="routeMode"]:checked');
  $('pVehicule').value = vehicule && vehicule.value === 'moto' ? 'moto' : 'voiture';
  $('pTheme').value = choixNuit;
  if (!CarteHorsLigne.enCours()) majHorsLigne();
  $('pVersion').textContent = typeof REPERE_VERSION === 'string' ? REPERE_VERSION : '';
  $('pProgres').style.width = Math.round(Math.max(0.04, Math.min(1, nv.progression)) * 100) + '%';
  $('pProgresTexte').textContent = nv.prochain === null ? 'Niveau maximal' : nv.prochain + (nv.prochain > 1 ? ' points' : ' point') + ' avant le niveau ' + (nv.numero + 1);

  const bc = $('btnCompte');
  if (S.user && Compte.connecte()) {
    $('pNom').textContent = S.user.nom;
    $('pTel').textContent = [S.user.tel, S.user.email].filter(Boolean).join(' · ');
    $('pInitiales').textContent = S.user.nom.trim().split(/\s+/).map((m) => m[0]).join('').slice(0, 2).toUpperCase();
    bc.querySelector('.nm').textContent = 'Se déconnecter';
    $('pCompteAide').textContent = 'Vos points et vos lieux restent sur votre compte';
    // Le rang vient du serveur : il n'existe que pour un compte confirmé.
    Api.classement().then((d) => {
      $('pRang').textContent = d.moi ? '#' + d.moi.rang : '—';
    }).catch(() => {});
  } else {
    $('pNom').textContent = 'Contributeur anonyme';
    $('pTel').textContent = 'Aucun compte sur cet appareil';
    $('pInitiales').innerHTML = Icones.svg('personne', 26);
    bc.querySelector('.nm').textContent = 'Se connecter ou créer un compte';
    $('pCompteAide').textContent = 'Pour garder vos lieux et entrer au classement';
  }
}

$('pVehicule').addEventListener('change', () => {
  const v = $('pVehicule').value;
  try { localStorage.setItem('repere-vehicule', v); } catch (e) { /* stockage refusé */ }
  if (Nav.actif) return;
  document.querySelector('input[name="routeMode"][value="' + v + '"]').checked = true;
  ajusterOptionsTrajet();
});
$('pTheme').addEventListener('change', () => {
  choixNuit = $('pTheme').value;
  try { localStorage.setItem('repere-nuit', choixNuit); } catch (e) { /* stockage refusé */ }
  appliquerJourNuit();
});
// « Noter » n'a de sens que dans l'appli venue de l'App Store.
$('pNoter').hidden = !(Appareil.natif && window.Capacitor.getPlatform && window.Capacitor.getPlatform() === 'ios');
$('pInviter').addEventListener('click', async () => {
  const texte = 'RepèreMaps : la carte faite avec ses habitants, avec les itinéraires et les repères.', url = 'https://reperemaps.com';
  if (navigator.share) {
    try { await navigator.share({ title: 'RepèreMaps', text: texte, url }); return; }
    catch (e) { if (e && e.name === 'AbortError') return; }
  }
  window.open(Partage.whatsapp(texte + '\n' + url), '_blank');
});

/* ─── Carte hors ligne ─── */
const enMo = (o) => (o / 1e6).toFixed(o < 1e7 ? 1 : 0).replace('.', ',') + ' Mo';
const deVille = (nom) => (/^[AEIOUÉ]/.test(nom) ? 'd’' : 'de ') + nom;
$('hlVille').replaceChildren(...CarteHorsLigne.VILLES.map((v) => new Option(v.nom, v.cle)));
let villeChoisie = null;
/* Par défaut : une ville déjà téléchargée, sinon la plus proche de la carte. */
function villeHorsLigne() {
  if (!villeChoisie) {
    const deja = CarteHorsLigne.telechargees();
    villeChoisie = CarteHorsLigne.enCours() || (deja[0] || CarteHorsLigne.plusProche(Geo.derniere || map.getCenter())).cle;
  }
  return villeChoisie;
}
function majHorsLigne(fait, total) {
  const v = villeHorsLigne(), e = CarteHorsLigne.etat(v), cours = CarteHorsLigne.enCours();
  $('hlVille').value = v;
  $('hlVille').disabled = !!cours;
  $('hlJauge').hidden = !cours;
  $('hlSupprimer').hidden = !e || !!cours;
  $('hlAction').textContent = cours ? 'Arrêter' : !e ? 'Télécharger' : e.complet ? 'Mettre à jour' : 'Reprendre';
  if (cours) {
    const p = total ? Math.floor(fait / total * 100) : 0;
    $('hlBarre').style.width = p + '%';
    $('hlEtat').textContent = 'Téléchargement : ' + p + ' %';
  } else {
    $('hlEtat').textContent = !e ? (v === 'abidjan' ? 'Environ ' + CarteHorsLigne.MO_ESTIMES + ' Mo' : 'Moins de 20 Mo')
      : e.complet ? 'Enregistrée le ' + new Date(e.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }) + ' · ' + enMo(e.octets)
        : 'Téléchargement incomplet';
  }
}
$('hlVille').addEventListener('change', () => { villeChoisie = $('hlVille').value; majHorsLigne(); });
$('hlAction').addEventListener('click', async () => {
  if (CarteHorsLigne.enCours()) { CarteHorsLigne.arreter(); return; }
  const v = villeHorsLigne();
  const fin = CarteHorsLigne.telecharger(majHorsLigne, v);
  majHorsLigne(0, 1);
  try { if (await fin) toast('La carte ' + deVille(CarteHorsLigne.ville(v).nom) + ' est sur votre téléphone.'); }
  catch (err) { toast(err && err.message || 'Téléchargement impossible.'); }
  RechercheLocale.oublier();
  majHorsLigne();
});
$('hlSupprimer').addEventListener('click', async () => {
  const v = villeHorsLigne();
  if (!confirm('Supprimer la carte ' + deVille(CarteHorsLigne.ville(v).nom) + ' de ce téléphone ? Vous pourrez la télécharger à nouveau.')) return;
  await CarteHorsLigne.supprimer(v);
  RechercheLocale.oublier();
  majHorsLigne();
});
// iPhone : Safari efface les données d'un site après 7 jours sans visite, sauf installé.
if (/iPhone|iPad/.test(navigator.userAgent) && !navigator.standalone && !window.Capacitor) {
  $('hlNote').textContent += ' Sur iPhone, ajoutez RepèreMaps à l’écran d’accueil pour que Safari ne l’efface pas après 7 jours sans visite.';
}
function majReseau() {
  const h = navigator.onLine === false, l = CarteHorsLigne.telechargees().filter((v) => CarteHorsLigne.etat(v.cle).complet);
  $('pastilleHorsLigne').hidden = !h;
  $('pastilleHorsLigne').textContent = l.length ? 'Hors ligne · ' + (l.length === 1 ? l[0].nom + ' enregistré' : l.length + ' villes') : 'Hors ligne';
  document.documentElement.classList.toggle('repere-hors-ligne', h);
}
window.addEventListener('online', majReseau);
window.addEventListener('offline', majReseau);
majReseau();
setTimeout(() => CarteHorsLigne.completer().catch(() => {}), 6000);

/* Indicateur de robustesse : une ligne par règle, cochée au fil de la frappe. */
function jaugeMotDePasse(parent, champMdp) {
  const w = document.createElement('div');
  w.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px';
  parent.appendChild(w);
  const maj = () => {
    w.innerHTML = '';
    MotDePasse.regles(champMdp.value).forEach((r) => {
      const t = document.createElement('span');
      t.className = 'chip' + (r.ok ? ' acc' : ' dim');
      t.textContent = r.txt;
      if (r.ok) t.insertAdjacentHTML('afterbegin', Icones.svg('check', 14) + ' ');
      w.appendChild(t);
    });
  };
  champMdp.addEventListener('input', maj);
  maj();
  return maj;
}

function bouton(parent, texte, classe) {
  const b = document.createElement('button');
  b.className = 'cta' + (classe ? ' ' + classe : '');
  b.innerHTML = texte + '<i>&rarr;</i>';
  parent.appendChild(b);
  return b;
}

function note(parent, texte) {
  const s = document.createElement('span');
  s.className = 'sub';
  s.textContent = texte;
  parent.appendChild(s);
  return s;
}

async function entrerDansLeCompte(d, message) {
  const locaux = Points.total();
  Compte.ouvrir(d.token, d.profil);
  // Les points gagnés avant le compte sont repris une seule fois.
  if (d.nouveau !== false && locaux > 0) {
    try { const f = await Api.fusion(locaux); Compte.appliquer(f.profil); } catch (e) {}
  }
  Compte.syncLieux();
  feuille.classList.remove('on');
  majProfil(); majLieux();
  toast(message + d.profil.nom.split(' ')[0] + '.');
}
const parGoogle = (d) => entrerDansLeCompte(d, d.nouveau ? 'Bienvenue ' : 'Content de vous revoir, ');

function feuilleInscription() {
  const c = ouvrirFeuille('Créer mon compte');
  ConnexionGoogle.placer(c, parGoogle);
  const nom = champ(c, 'Nom', 'Votre nom');
  const tel = champ(c, 'Téléphone', 'Votre numéro');
  tel.type = 'tel'; tel.autocomplete = 'tel'; tel.setAttribute('aria-label', 'Numéro de téléphone');
  const pays = document.createElement('select');
  pays.className = 'fld repere-indicatif'; pays.setAttribute('aria-label', 'Pays du numéro');
  Telephone.PAYS.forEach(([nomPays, ind]) => pays.add(new Option('+' + ind + ' ' + nomPays, ind)));
  pays.add(new Option('Autre pays', ''));
  pays.value = Telephone.indicatifProbable();
  const indice = () => { tel.placeholder = pays.value ? 'Votre numéro' : '+ indicatif et numéro'; };
  pays.addEventListener('change', indice); indice();
  const ligneTel = document.createElement('div');
  ligneTel.className = 'repere-tel';
  tel.before(ligneTel); ligneTel.append(pays, tel);
  const email = champ(c, 'Email', 'vous@exemple.com');
  email.type = 'email'; email.autocomplete = 'email';
  const mdp = champ(c, 'Mot de passe', '10 caractères minimum');
  mdp.type = 'password'; mdp.autocomplete = 'new-password';
  const maj = jaugeMotDePasse(c, mdp);

  const duo = document.createElement('div');
  duo.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:10px';
  const gen = bouton(duo, 'Générer', 'out');
  const voir = bouton(duo, 'Afficher', 'out');
  c.appendChild(duo);
  gen.addEventListener('click', () => {
    mdp.value = MotDePasse.generer();
    mdp.type = 'text'; voir.firstChild.textContent = 'Masquer';
    maj();
    if (navigator.clipboard) navigator.clipboard.writeText(mdp.value).catch(() => {});
    toast('Mot de passe généré et copié. Gardez-le précieusement.');
  });
  voir.addEventListener('click', () => {
    const cache = mdp.type === 'password';
    mdp.type = cache ? 'text' : 'password';
    voir.firstChild.textContent = cache ? 'Masquer' : 'Afficher';
  });

  note(c, 'Votre numéro sert à retrouver vos adresses. Il n\u2019est jamais affiché en entier, et personne ne peut retrouver votre adresse à partir de lui. Un code de confirmation part sur votre email.');

  const env = bouton(c, 'Recevoir mon code');
  env.addEventListener('click', async () => {
    if (!nom.value.trim() || !tel.value.trim() || !email.value.trim()) return toast('Nom, téléphone et email sont requis.');
    const numero = Telephone.normaliser(pays.value, tel.value);
    if (!numero) { tel.focus(); return toast('Vérifiez le pays et le nombre de chiffres du numéro.'); }
    if (!MotDePasse.valide(mdp.value)) return toast('Le mot de passe ne remplit pas toutes les règles.');
    env.disabled = true;
    try {
      const d = await Api.inscription({ nom: nom.value.trim(), telephone: numero,
                                        email: email.value.trim(), mot_de_passe: mdp.value });
      feuilleCode(d.email, d.envoye === false ? d.message : '');
    } catch (e) { toast(String(e.message || e)); }
    env.disabled = false;
  });

  const lien = document.createElement('button');
  lien.className = 'item';
  lien.innerHTML = '<span class="grow"><span class="nm">J\u2019ai déjà un compte</span>' +
    '<span class="sub">Se connecter</span></span><span class="lab">&rarr;</span>';
  lien.addEventListener('click', feuilleConnexion);
  c.appendChild(lien);
}

function feuilleCode(email, probleme) {
  const c = ouvrirFeuille('Confirmez votre email');
  note(c, probleme ? probleme + ' Utilisez « Renvoyer le code » dans un moment.' : 'Un code à 6 chiffres vient de partir à ' + email + '. Il est valable 10 minutes. Regarde aussi dans les indésirables.');
  const code = champ(c, 'Code', '000000');
  code.inputMode = 'numeric'; code.autocomplete = 'one-time-code'; code.maxLength = 6;
  code.style.cssText = 'font-family:var(--mono);font-size:26px;letter-spacing:.3em';
  setTimeout(() => code.focus(), 80);

  const ok = bouton(c, 'Confirmer');
  const valider = async () => {
    const v = code.value.replace(/\D/g, '');
    if (v.length !== 6) return toast('Le code fait 6 chiffres.');
    ok.disabled = true;
    try {
      const d = await Api.verifier(email, v);
      await entrerDansLeCompte(d, 'Compte confirmé. Bienvenue ');
    } catch (e) { toast(String(e.message || e)); }
    ok.disabled = false;
  };
  ok.addEventListener('click', valider);
  code.addEventListener('input', () => { if (code.value.replace(/\D/g, '').length === 6) valider(); });

  const re = bouton(c, 'Renvoyer le code', 'out');
  re.addEventListener('click', async () => {
    re.disabled = true;
    try { const d = await Api.renvoyer(email); toast(d.message || 'Code renvoyé.'); }
    catch (e) { toast(String(e.message || e)); }
    setTimeout(() => { re.disabled = false; }, 60000);   // même délai que le serveur
  });
  if (message && /impossible/i.test(message)) toast(message);
}

function feuilleConnexion() {
  const c = ouvrirFeuille('Se connecter');
  ConnexionGoogle.placer(c, parGoogle);
  const email = champ(c, 'Email', 'vous@exemple.com');
  email.type = 'email'; email.autocomplete = 'email';
  const mdp = champ(c, 'Mot de passe', '');
  mdp.type = 'password'; mdp.autocomplete = 'current-password';
  const b = bouton(c, 'Se connecter');
  b.addEventListener('click', async () => {
    if (!email.value.trim() || !mdp.value) return toast('Email et mot de passe requis.');
    b.disabled = true;
    try {
      const d = await Api.connexion(email.value.trim(), mdp.value);
      Compte.ouvrir(d.token, d.profil);
      feuille.classList.remove('on');
      majProfil(); majLieux();
      toast('Connecté.');
    } catch (e) {
      const m = String(e.message || e);
      // Inscription jamais confirmée : le serveur a renvoyé un code.
      if (/pas encore confirmé/.test(m)) return feuilleCode(email.value.trim().toLowerCase());
      toast(m);
    }
    b.disabled = false;
  });
  const lien = document.createElement('button');
  lien.className = 'item';
  lien.innerHTML = '<span class="grow"><span class="nm">Pas encore de compte</span>' +
    '<span class="sub">Créer un compte</span></span><span class="lab">&rarr;</span>';
  lien.addEventListener('click', feuilleInscription);
  c.appendChild(lien);
}

$('btnCompte').addEventListener('click', () => {
  if (Compte.connecte()) {
    Compte.fermer();
    majProfil();
    return toast('Déconnecté. Vos données restent sur votre compte.');
  }
  feuilleInscription();
});

$('btnEffacer').addEventListener('click', () => {
  const c = ouvrirFeuille('Mes données');
  const connecte = Compte.connecte();
  const t = document.createElement('p');
  t.style.cssText = 'font-size:15px;line-height:1.5';
  t.textContent = connecte
    ? 'Le serveur garde votre nom, votre email, votre numéro si vous l’avez donné, vos points, vos lieux enregistrés et vos repères. Les signalements de la route ne sont pas liés à votre compte.'
    : 'Cet appareil garde votre repère, vos lieux enregistrés, vos trajets récents, votre historique de partages, vos réglages, la carte téléchargée et votre compteur de contributions. Le serveur garde les repères créés sur ce téléphone, avec leur photo.';
  c.appendChild(t);

  const b = bouton(c, connecte ? 'Effacer mon compte et mes adresses' : 'Tout effacer sur cet appareil');
  b.addEventListener('click', async () => {
    if (connecte) {
      if (!confirm('Effacer définitivement votre compte, vos points et vos adresses ? Ce n\u2019est pas réversible.')) return;
      b.disabled = true;
    } else {
      if (!confirm('Tout effacer, y compris vos repères et leurs photos ? Ce n’est pas réversible.')) return;
      b.disabled = true;
    }
    {
      // Les repères créés sans compte, ou avant de l'ouvrir, sont aussi sur le serveur.
      const codes = new Set([...Store.lire('mesCodes', []), ...Lieux.liste().map((x) => x.geocode).filter(Boolean)]);
      const r = await Promise.allSettled([...codes].map((x) => Api.supprimerRepere(x)));
      // 403 et 404 : repère reçu d'un autre, ou déjà effacé.
      if (r.some((x) => x.status === 'rejected' && ![403, 404].includes(x.reason && x.reason.statut))) {
        b.disabled = false;
        return toast('Repères non effacés du serveur. Réessayez avec du réseau.');
      }
    }
    if (connecte) {
      try { const d = await Api.effacerCompte(); toast(d.message); }
      catch (e) { b.disabled = false; return toast(String(e.message || e)); }
    }
    /* Toutes nos clés : « rc_ » (lieux, compte, points) et « repere »
       (domicile, travail, trajets récents, réglages, carte téléchargée). */
    Object.keys(localStorage).filter((k) => /^(rc_|repere)/i.test(k))
      .forEach((k) => localStorage.removeItem(k));
    // Les zones de carte déjà vues disent où l'on est allé.
    await CarteHorsLigne.toutEffacer().catch(() => {});
    feuille.classList.remove('on');
    setTimeout(() => location.reload(), 900);
  });
  note(c, connecte
    ? 'L\u2019effacement est immédiat et complet, conformément à la loi ivoirienne sur les données personnelles.'
    : 'Vos repères et leurs photos sont aussi effacés du serveur.');
  const pol = document.createElement('a');
  pol.href = 'confidentialite.html';
  pol.target = '_blank';
  pol.rel = 'noopener';
  pol.className = 'sub';
  pol.style.textDecoration = 'underline';
  pol.textContent = 'Lire la politique de confidentialité';
  c.appendChild(pol);
});

/* ═══ BANNIÈRE D'INSTALLATION ═══
   Le bandeau natif du navigateur n'apparaît qu'après des règles d'usage que
   l'utilisateur ne voit jamais expliquées. On en montre une à nous, qui dit
   pourquoi installer, et qui propose la bonne marche à suivre même sur
   Safari iOS, qui ne déclenche jamais beforeinstallprompt. */
(function () {
  const deja_installee = window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true;
  if (deja_installee || window.Capacitor) return;

  const ua = navigator.userAgent;
  const iOS = /iphone|ipad|ipod/i.test(ua) && !window.MSStream;
  const android = /android/i.test(ua);
  /* WhatsApp, Facebook, Instagram, TikTok… ouvrent les liens dans leur propre
     fenêtre, qui ne sait pas installer une application web. */
  const dansUneAppli = /FBAN|FBAV|FB_IAB|Instagram|WhatsApp|musical_ly|TikTok|BytedanceWebview|Snapchat|Line\/|; wv\)/i.test(ua);
  const banniere = $('installBanniere');
  const ignoree = () => Store.lire('installIgnoree', false);
  const fermer = () => { banniere.classList.remove('on'); Store.ecrire('installIgnoree', true); };
  $('btnFermerInstall').addEventListener('click', fermer);

  // Publiée le 28 décembre 2026. Le lien marche aussi depuis WhatsApp ou Instagram.
  const APP_STORE = 'https://apps.apple.com/app/id6851786857';
  let invite = null;
  const consigne = () => {
    if (iOS) return 'Gratuite, sur l’App Store.';
    if (dansUneAppli) return 'Ouvrez d’abord cette page dans Chrome.';
    if (/Firefox/i.test(ua)) return 'Menu de Firefox, puis « Installer ».';
    if (/SamsungBrowser/i.test(ua)) return 'Menu, « Ajouter la page à », « Écran d’accueil ».';
    return 'Menu du navigateur, puis « Installer ».';
  };
  const installer = async () => {
    if (invite) {
      const i = invite;
      invite = null;
      i.prompt();
      await i.userChoice;
      banniere.classList.remove('on');
      return;
    }
    if (iOS) {
      // Compte Apple réglé sur un pays où l'appli n'est pas encore : l'App Store refuse, on donne l'autre chemin.
      $('installTexte').textContent = 'Non disponible chez vous ? Partager, puis « Sur l’écran d’accueil ».';
      location.href = APP_STORE;
      return;
    }
    if (dansUneAppli && android) {
      // Rouvre la même page dans Chrome ; sans Chrome, dans le navigateur habituel.
      const url = location.host + location.pathname;
      location.href = 'intent://' + url + '#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=' +
        encodeURIComponent('https://' + url) + ';end';
      return;
    }
    location.href = 'installer.html?de=app';      // les étapes, en grand
  };
  const montrerConsigne = () => {
    $('installTexte').textContent = consigne();
    $('btnInstaller').textContent = iOS ? 'Installer' : 'Ouvrir Chrome';
    $('btnInstaller').style.display = iOS || (dansUneAppli && android) ? '' : 'none';
    banniere.classList.add('on');
  };
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    invite = e;
    $('installTexte').textContent = 'L’icône sur votre écran d’accueil.';
    $('btnInstaller').textContent = 'Installer';
    $('btnInstaller').style.display = '';
    if (!ignoree()) banniere.classList.add('on');
  });
  $('btnInstaller').addEventListener('click', installer);
  // Toujours accessible dans Profil, même après avoir fermé le bandeau.
  $('pInstaller').hidden = false;
  $('pInstaller').addEventListener('click', installer);
  window.addEventListener('appinstalled', () => { fermer(); $('pInstaller').hidden = true; });

  // Sans invitation automatique (iPhone, Firefox, appli de messagerie), on explique.
  if ((iOS || android) && !ignoree()) setTimeout(() => { if (!invite && !ignoree()) montrerConsigne(); }, 4000);
})();

/* ═══ RACCOURCIS DE L'ICÔNE (appui long) ═══
   iPhone : par le module natif. Android et appli web installée : par l'adresse
   « ?faire=repere ». « effacer » vient de la page effacer.html. */
function faireRaccourci(nom) {
  // Pendant un trajet guidé, seul le signalement a un sens : le reste couperait le guidage.
  if (Nav.actif) { if (nom === 'signaler') Vigilance.panneau(); return; }
  if (nom === 'repere') allerA('scrPartager');
  else if (nom === 'signaler') allerA('scrSignaler');
  else if (nom === 'rechercher') { allerA('scrCarte'); $('qDest').focus(); }
  else if (nom === 'effacer') { allerA('scrProfil'); $('btnEffacer').click(); }
}
// Une fois tous les fichiers chargés : ces écrans en dépendent.
window.addEventListener('load', () => {
  Appareil.raccourcis(faireRaccourci);
  const q = new URLSearchParams(location.search), nom = q.get('faire');
  if (!nom) return;
  // Retiré de l'adresse : recharger la page ne rouvre pas l'écran.
  q.delete('faire');
  history.replaceState(null, '', location.pathname + (String(q) ? '?' + q : '') + location.hash);
  faireRaccourci(nom);
});

/* ═══ DÉMARRAGE ═══ */
majLieux();
majProfil();
// Le serveur fait foi : on recharge points et lieux dès l'ouverture.
Compte.rafraichir().then((pr) => { if (pr) { majProfil(); majLieux(); } });
chargerLieux();
chargerAlertes();
chargerStatsRoute();
/* Au démarrage, la carte va sur la position. Le GPS peut répondre plusieurs
   secondes plus tard : si entre-temps la carte a bougé (trajet affiché, porte
   en cours de placement, lieu ouvert), on ne la déplace plus sous le doigt. */
const centreInitial = map.getCenter();
localiser((p) => {
  const c = map.getCenter();
  const bougee = Math.abs(c.lat - centreInitial.lat) > 1e-4 || Math.abs(c.lng - centreInitial.lng) > 1e-4;
  if (bougee || Nav.route || Nav.actif || document.documentElement.classList.contains('repere-pointage')) return;
  Position.colle = true;
  // Sans animation : un zoom en cours écraserait le cadrage d'un trajet ouvert aussitôt.
  map.setView([p.lat, p.lng], 16, { animate: false });
}, () => {});

/* Lien « ?lieu=lat,lng,nom » envoyé depuis la fiche d'un lieu. */
(function () {
  const v = new URLSearchParams(location.search).get('lieu');
  if (!v) return;
  const m = v.match(/^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?),?([\s\S]*)$/);
  history.replaceState(null, '', location.pathname);
  if (!m || !dansZoneCouverte(Number(m[1]), Number(m[2]))) return toast('Ce lien ne contient pas de lieu valide.');
  ouvrirFicheLieu({ nom: m[3].trim().slice(0, 80) || 'Lieu partagé', libelle: 'Lieu partagé', lat: Number(m[1]), lng: Number(m[2]) });
})();

/* Déplacer la carte à la main suspend le suivi, comme dans une appli de
   guidage ; « Recentrer » le rétablit. */
map.on('dragstart', () => {
  if (!Nav.actif) return;
  Nav.suiviAuto = false;
  $('navRecentrer').hidden = false;
});
$('navRecentrer').addEventListener('click', () => {
  Nav.suiviAuto = true;
  $('navRecentrer').hidden = true;
  Nav.recentrer();
});
$('navQuitter').addEventListener('click', () => $('btnFinGuidage').click());

/* Moteur MapLibre : quand on fait tourner la carte à la main, la flèche de
   guidage garde la direction réelle. */
if (map.estMapLibre) {
  map.on('rotate', () => {
    if (marqueurMoi && Nav.actif && Number.isFinite(Nav.cap)) marqueurMoi.setIcon(flecheNavigation(capAffiche(Nav.cap)));
  });
}
