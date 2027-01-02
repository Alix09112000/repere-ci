/* Repère CI — noyau applicatif.
   Tout ce qui parle à l'API GeoDeliver, plus le magasin local. Aucune
   dépendance : chargé par un simple <script src>. */

const API = 'https://api-production-0a0674ae.up.railway.app';

/* Clé publique de l'application. Trois routes de l'API — enregistrer un
   repère, nommer un quartier, soumettre une correction — demandent une clé.
   Celle-ci est forcément visible dans le code du navigateur : c'est assumé.
   Ce qui la rend acceptable, c'est qu'elle n'ouvre que ces trois routes, ne
   consomme aucun quota client, et se révoque en changeant CLE_PUBLIQUE sur le
   serveur.

   Doit être IDENTIQUE à la variable CLE_PUBLIQUE sur Render (service API).
   Générée une fois pour cette migration — à ne pas regénérer sans mettre les
   deux côtés à jour en même temps. */
const CLE_PUBLIQUE = 'rc_pub_SY5jcNHPayDaZhaPEIsVUpJJBfG098Qd';

/* Bornes de la Côte d'Ivoire (pharmacies de garde, et pays par défaut). */
const CI = { latMin: 4.30, latMax: 10.80, lngMin: -8.70, lngMax: -2.40 };

/* Les lieux OpenStreetMap sont importés dans les 16 pays (osm_lieux.py) : tout en
   Côte d'Ivoire et dans une vingtaine de villes ; ailleurs, les villes, les lieux
   connus, les hôtels, les marchés, les pharmacies et la santé. */
function lieuxDisponibles(lat, lng) { return dansZoneCouverte(lat, lng); }

/* Les 16 pays où l'API délivre des GeoCodes (v3) : cadres figés de
   geocode.CADRES_PAYS côté serveur [latMin, latMax, lngMin, lngMax].
   Contrôle grossier par rectangle ; le serveur tranche ensuite avec les
   frontières réelles. */
const PAYS_COUVERTS = {
  BF: [9.34, 15.13, -5.58, 2.45], BJ: [6.16, 12.45, 0.70, 3.89],
  CI: [4.29, 10.78, -8.67, -2.45], CV: [14.75, 17.25, -25.42, -22.61],
  GH: [4.68, 11.22, -3.32, 1.24], GM: [13.01, 13.87, -16.88, -13.76],
  GN: [7.14, 12.73, -15.14, -7.61], GW: [10.87, 12.73, -16.78, -13.61],
  LR: [4.29, 8.62, -11.53, -7.33], ML: [10.09, 25.05, -12.32, 4.29],
  MR: [14.68, 27.34, -17.14, -4.77], NE: [11.64, 23.57, 0.10, 16.03],
  NG: [4.22, 13.94, 2.62, 14.72], SL: [6.86, 10.05, -13.36, -10.23],
  SN: [12.25, 16.75, -17.59, -11.32], TG: [6.05, 11.19, -0.22, 1.84]
};
function dansZoneCouverte(lat, lng) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  return Object.keys(PAYS_COUVERTS).some((k) => {
    const b = PAYS_COUVERTS[k];
    return lat >= b[0] && lat <= b[1] && lng >= b[2] && lng <= b[3];
  });
}

/* GeoCode saisi : v3 « TG-LOM-K7P2RH » (ville) ou « TG-K7P2RHXM » (hors
   ville), ancien format ivoirien « ABI-YOPO-K7P2RH », suffixe « -B » éventuel.
   Le préfixe v3 doit être l'un des 16 pays, pour ne pas prendre un mot pour
   un code. */
const RE_GEOCODE = new RegExp(
  '^(?:(?:' + Object.keys(PAYS_COUVERTS).join('|') + ')[- ]?(?:[A-Z]{3}[- ]?[0-9A-Z]{6}|[0-9A-Z]{8})' +
  '|[A-Z]{3}[- ]?[A-Z]{4}[- ]?[0-9A-Z]{4,6})(?:[- ][A-Z])?$', 'i');
/* Ville du code → pays (chaque ville n'existe que dans un pays ; geocode.CADRES_VILLES). */
const PAYS_DE_VILLE = { ABI: 'CI', BOU: 'CI', YAM: 'CI', ABU: 'NG', KAN: 'NG', LAG: 'NG', ACC: 'GH', KUM: 'GH', BAM: 'ML', BAN: 'GM', BIS: 'GW',
  BOB: 'BF', OUA: 'BF', CON: 'GN', COT: 'BJ', PNO: 'BJ', DAK: 'SN', SLO: 'SN', FRE: 'SL', LOM: 'TG', MON: 'LR', NIA: 'NE', NOU: 'MR', PRA: 'CV' };
/* Code tapé sans le pays (« ABI-93923P ») ou lien collé en entier : rend le code complet.
   Un mot de neuf lettres sans chiffre ni tiret reste un nom de lieu. */
function completerGeocode(q) {
  const t = String(q || '').trim();
  const lien = t.match(/lieu\.html\?(?:[^#\s]*&)?c=([A-Za-z0-9-]{6,24})/);
  if (lien) return lien[1].toUpperCase();
  const m = t.toUpperCase().match(/^([A-Z]{3})([- ]?)([0-9A-Z]{6})([- ][A-Z])?$/);
  if (!m || !PAYS_DE_VILLE[m[1]] || !(m[2] === '-' || /\d/.test(m[3]))) return t;
  return PAYS_DE_VILLE[m[1]] + '-' + m[1] + '-' + m[3] + (m[4] ? '-' + m[4].slice(1) : '');
}
const ABIDJAN = { lat: 5.348, lng: -4.020 };

/* Fond de carte principal : style RepèreMaps (cartes/reperemaps-style.json),
   servi par notre propre serveur de tuiles (service Railway « tuiles »).
   Si nos tuiles ne répondent pas, repli sur OpenFreeMap ; si le téléphone
   ne sait pas afficher du vectoriel (WebGL absent), repli sur des images. */
const FOND_VECTORIEL = {
  style: 'cartes/reperemaps-style.json',
  // Même carte, couleurs de nuit (de 19 h à 6 h, heure du téléphone).
  styleNuit: 'cartes/reperemaps-nuit.json',
  // Même adresse que la source du style : sert à vérifier que nos tuiles répondent.
  tilejson: 'https://tuiles-production.up.railway.app/afrique-ouest.json',
  attribution: '<a href="https://protomaps.com">Protomaps</a> · © <a href="https://www.openstreetmap.org/copyright">les contributeurs OpenStreetMap</a>',
  secours: 'https://tiles.openfreemap.org/styles/liberty',
  attributionSecours: '<a href="https://openfreemap.org">OpenFreeMap</a> · © <a href="https://www.openmaptiles.org/">OpenMapTiles</a> · © <a href="https://www.openstreetmap.org/copyright">les contributeurs OpenStreetMap</a>'
};

/* Au-delà de 20 m d'incertitude, le code désigne la porte du voisin : c'est le
   seuil que l'API applique, répété ici pour prévenir avant l'envoi. */
const PRECISION_MAX = 20;

/* ═══ RECHERCHE : COORDONNÉES ET FAUTES DE FRAPPE ═══ */

/* Coordonnées saisies → {lat, lng}, ou null. Formes acceptées :
     5.36, -4.01      5.36 -4.01      5,36 ; -4,01      5,36 -4,01
     5.36N 4.01W      N 5.36 W 4.01   5°21'36"N 4°0'36"W
   L'ordre est toujours latitude puis longitude, sauf si les lettres N/S/E/W
   (ou O pour ouest) disent le contraire. */
function lireCoordonnees(texte) {
  let t = String(texte || '').trim().toUpperCase()
    .replace(/[’′]/g, "'").replace(/[″”]/g, '"').replace(/\s+/g, ' ');
  if (!t || t.length > 60 || !/\d/.test(t)) return null;
  // Deux entiers seuls (« 12 15 ») ne sont pas pris pour une position.
  if (!/[.,°NSEWO]/.test(t.replace(/^[-+]?\d+,\d+ [-+]?\d+,\d+$/, '.'))) return null;
  // Virgule décimale : « 5,36 ; -4,01 » ou « 5,36 -4,01 ».
  if (/;/.test(t) || /^[-+]?\d+,\d+ [-+]?\d+,\d+$/.test(t)) t = t.replace(/(\d),(\d)/g, '$1.$2');
  t = t.replace(/[;,]/g, ' ');
  // Les lettres d'hémisphère sont soit toutes devant (« N 5.36 W 4.01 »),
  // soit toutes derrière (« 5.36N 4.01W ») : on choisit d'après le début.
  const nombre = "([-+]?\\d+(?:\\.\\d+)?)(?:\\s*°(?:\\s*(\\d+(?:\\.\\d+)?)\\s*')?(?:\\s*(\\d+(?:\\.\\d+)?)\\s*\")?)?";
  const comp = /^[NSEWO]/.test(t)
    ? new RegExp('\\s*([NSEWO])?\\s*' + nombre + '()', 'y')
    : new RegExp('\\s*()' + nombre + '\\s*([NSEWO](?![A-Z]))?', 'y');
  const vals = [];
  comp.lastIndex = 0;
  while (comp.lastIndex < t.length) {
    const debut = comp.lastIndex;
    const m = comp.exec(t);
    if (!m || comp.lastIndex === debut) return null;
    if (m[1] && m[5]) return null;
    let v = Math.abs(parseFloat(m[2])) + (m[3] ? parseFloat(m[3]) / 60 : 0) + (m[4] ? parseFloat(m[4]) / 3600 : 0);
    if (m[2][0] === '-') v = -v;
    const h = m[1] || m[5] || null;
    if (h && /[SWO]/.test(h)) v = -Math.abs(v);
    vals.push({ v, h });
    if (/^\s*$/.test(t.slice(comp.lastIndex))) break;
  }
  if (vals.length !== 2) return null;
  let [a, b] = vals;
  const estLng = (x) => !!x.h && /[EWO]/.test(x.h);
  const estLat = (x) => !!x.h && /[NS]/.test(x.h);
  if (estLng(a) || estLat(b)) [a, b] = [b, a];
  if (estLng(a) || estLat(b)) return null;
  const lat = Math.round(a.v * 1e6) / 1e6, lng = Math.round(b.v * 1e6) / 1e6;
  if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) return null;
  return { lat, lng };
}

function normaliserRecherche(v) {
  return String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/* Distance d'édition (Damerau-Levenshtein restreinte : insertion,
   suppression, substitution, inversion de deux lettres voisines), arrêtée
   dès qu'elle dépasse `max`. */
function distanceEdition(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const n = b.length;
  let avant = null, prec = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cour = [i];
    let mini = i;
    for (let j = 1; j <= n; j++) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prec[j] + 1, cour[j - 1] + 1, prec[j - 1] + c);
      if (avant && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        v = Math.min(v, avant[j - 2] + 1);
      cour.push(v);
      if (v < mini) mini = v;
    }
    if (mini > max) return max + 1;
    avant = prec; prec = cour;
  }
  return prec[n];
}

/* Score de correspondance d'un nom pour une saisie : 0 = contient la saisie,
   1 ou 2 = à une ou deux fautes près, null = pas de correspondance.
   Fautes tolérées : aucune sous 4 lettres, une jusqu'à 6, deux au-delà. */
function scoreNom(saisie, nom) {
  const q = normaliserRecherche(saisie), n = normaliserRecherche(nom);
  if (q.length < 2 || !n) return null;
  if (n.includes(q)) return 0;
  const tol = q.length < 4 ? 0 : q.length <= 6 ? 1 : 2;
  if (!tol) return null;
  let best = tol + 1;
  const mots = n.split(' ');
  // La saisie contre chaque mot, contre le début du nom, et contre le nom entier.
  const cibles = mots.concat([n.slice(0, q.length), n]);
  for (const c of cibles) best = Math.min(best, distanceEdition(q, c, tol));
  // Début d'un mot plus long (« yamousou » pour Yamoussoukro).
  for (const m of mots) if (m.length > q.length) best = Math.min(best, distanceEdition(q, m.slice(0, q.length), tol));
  return best <= tol ? best : null;
}

const $ = (id) => document.getElementById(id);

/* ═══ MAGASIN LOCAL ═══
   Tout est préfixé rc_ pour ne jamais toucher aux clés des autres
   applications GeoDeliver servies depuis le même domaine. */
const Store = {
  lire(cle, defaut) {
    try { const v = localStorage.getItem('rc_' + cle); return v === null ? defaut : JSON.parse(v); }
    catch (e) { return defaut; }
  },
  ecrire(cle, val) {
    try { localStorage.setItem('rc_' + cle, JSON.stringify(val)); } catch (e) {}
  },
  appareil() {
    let a = Store.lire('appareil', null);
    if (!a) { a = Math.random().toString(36).slice(2, 10); Store.ecrire('appareil', a); }
    return a;
  },
  /* Sans compte, le serveur distingue deux foyers à la même porte par leur
     numéro : il faut donc un numéro différent par appareil, jamais le même
     pour tout le monde. Quinze chiffres générés une fois et gardés : assez
     pour qu'aucun appareil n'en tire deux fois le même par hasard, et
     préfixé de zéros pour ne jamais ressembler à un vrai numéro ivoirien. */
  telephoneAnonyme() {
    let t = Store.lire('telAnonyme', null);
    if (!t) {
      const n = new Uint32Array(2);
      crypto.getRandomValues(n);
      t = '000' + String(n[0]).padStart(10, '0') + String(n[1] % 100).padStart(2, '0');
      Store.ecrire('telAnonyme', t);
    }
    return t;
  }
};

/* ═══ FORMATS ═══ */
const fmt = {
  distance(m) { return m >= 1000 ? (m / 1000).toFixed(1).replace('.', ',') + ' km' : Math.round(m) + ' m'; },
  duree(s) {
    const min = Math.round(s / 60);
    return min >= 60 ? Math.floor(min / 60) + ' h ' + String(min % 60).padStart(2, '0') : min + ' min';
  },
  heure(d) {
    return String(d.getHours()).padStart(2, '0') + ' h ' + String(d.getMinutes()).padStart(2, '0');
  }
};

/* ═══ POSITION ═══ */
const Geo = {
  derniere: null,
  refusee: false,        // la personne a dit non : on ne propose plus « Votre position »
  /* Un seul chemin pour obtenir la position : il valide les bornes du pays et
     conserve l'incertitude, que les écrans doivent pouvoir montrer. */
  obtenir(onOk, onErr, delai) {
    if (!('geolocation' in navigator)) return onErr && onErr('Ce téléphone ne donne pas la position.');
    /* Un suivi déjà en cours, téléphone immobile, laisse cette demande sans
       réponse : on le suspend le temps de l'obtenir. */
    const suivi = typeof Position !== 'undefined' && Position.active ? Position : null;
    if (suivi) suivi.pause();
    const fin = () => { if (suivi) suivi.suivre(); };
    navigator.geolocation.getCurrentPosition(
      (p) => {
        fin();
        const { latitude: lat, longitude: lng, accuracy: precision } = p.coords;
        if (typeof Pays !== 'undefined') Pays.situer(lat, lng);
        if (!dansZoneCouverte(lat, lng))
          return onErr && onErr('Vous êtes hors des 16 pays couverts.');
        Geo.refusee = false;
        Geo.derniere = { lat, lng, precision };
        onOk(Geo.derniere);
      },
      (e) => {
        fin();
        Geo.refusee = !!e && e.code === 1;
        if (onErr) onErr(Geo.refusee ? 'Position refusée. Cherchez un lieu.' : 'Position introuvable. Cherchez un lieu.');
      },
      { enableHighAccuracy: true, timeout: delai || 9000, maximumAge: 0 }
    );
  }
};

/* Refus déjà donné lors d'une visite précédente : on le sait sans redemander. */
if (typeof navigator !== 'undefined' && navigator.permissions && navigator.permissions.query) {
  navigator.permissions.query({ name: 'geolocation' }).then((p) => {
    const lire = () => { Geo.refusee = p.state === 'denied'; };
    lire();
    p.onchange = lire;
  }).catch(() => { /* Safari ancien : on l'apprendra à la première demande */ });
}

/* Où chercher d'abord : autour de la personne, sinon là où elle regarde. */
function positionRecherche() {
  if (Geo.derniere) return Geo.derniere;
  if (typeof map === 'undefined' || !map || !map.getCenter) return null;
  const c = map.getCenter();
  return { lat: c.lat, lng: c.lng };
}

/* L'aéroport d'Abidjan manque à la base des lieux. Position de l'aérogare
   internationale dans OpenStreetMap (ODbL), pas le centre des pistes. */
const AEROPORT = { nom: 'Aéroport Félix-Houphouët-Boigny', libelle: 'Aéroport', categorie: 'autre', commune: 'Port-Bouët', lat: 5.25453, lng: -3.93286 };
function avecAeroport(d, q, pos) {
  if (!/^(?:l )?aeroport(?: (?:d )?abidjan| fhb| international| felix.*)?$/.test(normaliserRecherche(q))) return d;
  const m = pos ? Math.round(Math.hypot((pos.lat - AEROPORT.lat) * 110574, (pos.lng - AEROPORT.lng) * 110850)) : null;
  if (m !== null && m > 80000 && dansZoneCouverte(pos.lat, pos.lng)) return d;   // Lomé, Dakar… ont le leur
  // Le même aéroport, vu depuis le milieu des pistes : une seule ligne suffit.
  const autres = ((d && d.lieux) || []).filter((l) => !(/^aeroport/.test(normaliserRecherche(l.nom)) && l.categorie === 'connu' &&
    Math.hypot((l.lat - AEROPORT.lat) * 110574, (l.lng - AEROPORT.lng) * 110850) < 4000));
  return Object.assign({}, d, { lieux: [Object.assign({}, AEROPORT, m !== null && m <= 80000 ? { distance_m: m } : {})].concat(autres) });
}

/* « Abidjan » est aussi un hameau près de Niamey : la grande ville passe devant,
   où que l'on regarde sur la carte. */
function avecVille(d, q, pos) {
  const n = normaliserRecherche(q), meme = (x) => normaliserRecherche(x.name) === n;
  const grande = ((window.RepereWestAfrica || {}).cities || []).find(meme);
  const v = grande || (window.RepereVilles || []).find(meme);
  if (!v) return d;
  /* Ville secondaire : un quartier du même nom, près de la personne, garde sa place.
     Un nom de deux ou trois lettres (« Bo », « Wa », « Man ») est peut-être le début
     d'un autre mot : la ville ne passe devant que pour quelqu'un du même pays. */
  if (!grande && pos) {
    const km = (l) => Math.hypot((l.lat - pos.lat) * 110.574, (l.lng - pos.lng) * 110.85);
    if (n.length < 4 && km(v) > 300) return d;
    if (((d && d.lieux) || []).some((l) => l.categorie === 'localite' && normaliserRecherche(l.nom) === n && km(l) < 80)) return d;
  }
  const loin = (l) => Math.hypot((l.lat - v.lat) * 110574, (l.lng - v.lng) * 110850) > 40000;
  return Object.assign({}, d, { lieux: [{ nom: v.name, libelle: 'Ville', categorie: 'localite', lat: v.lat, lng: v.lng, centreIndicatif: true }]
    .concat(((d && d.lieux) || []).filter((l) => normaliserRecherche(l.nom) !== n || loin(l))) });
}

/* « pharmacie » ne se lit pas dans « Farmácia Central » ni dans « Santa Isabel ».
   Pour un genre de lieu écrit seul, si la recherche par nom en rend peu dans les
   environs, on ajoute les plus proches de ce genre. */
async function avecGenre(d, q, limite, pos) {
  const cat = pos && typeof Demander !== 'undefined' ? Demander.genre(q) : null;
  if (!cat) return d;
  const l = (d && d.lieux) || [], pres = l.filter((x) => x.categorie === cat && x.distance_m != null && x.distance_m <= 5000);
  if (pres.length >= 5) return d;
  const autour = (rayon) => Api.lieuxPlusProches(pos.lat, pos.lng, rayon, cat, 12).then((r) => r.lieux || []).catch(() => []);
  let plus = await autour(5000);
  if (!plus.length && !pres.length) plus = await autour(30000);   // Banjul : la première pharmacie est à 9 km
  const cle = (x) => normaliserRecherche(x.nom) + Number(x.lat).toFixed(4) + Number(x.lng).toFixed(4), vus = new Set(pres.map(cle));
  const proches = pres.concat(plus.filter((x) => !vus.has(cle(x)))).sort((a, b) => (a.distance_m || 0) - (b.distance_m || 0));
  const deja = new Set(proches.map(cle));
  return Object.assign({}, d, { lieux: proches.concat(l.filter((x) => !deja.has(cle(x)))).slice(0, limite || 12) });
}

/* « d'Orange Money », « du Plateau », « de Tina Goodluck ». */
function deLieu(nom) {
  const n = String(nom || '').trim();
  if (/^le /i.test(n)) return 'du ' + n.slice(3);
  if (/^les /i.test(n)) return 'des ' + n.slice(4);
  return (/^[aeiouyhàâäéèêëîïôöùûü]/i.test(n) && !/^y[aeiou]/i.test(n) ? 'd’' : 'de ') + n;
}

/* ═══ API ═══ */
const Api = {
  entetes(extra) {
    const h = { 'X-API-Key': CLE_PUBLIQUE };
    const j = Store.lire('jeton', null);
    if (j) h.Authorization = 'Bearer ' + j;
    return Object.assign(h, extra || {});
  },
  async json(chemin, options) {
    const o = Object.assign({}, options);
    o.headers = Api.entetes(o.headers);
    const r = await fetch(API + chemin, o);
    let d = null;
    try { d = await r.json(); } catch (e) {}
    if (!r.ok) throw Object.assign(new Error((d && d.detail) || ('Erreur ' + r.status)), { statut: r.status });
    return d;
  },
  poster(chemin, corps) {
    return Api.json(chemin, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(corps)
    });
  },


  quartier(lat, lng) { return Api.json('/reverse?lat=' + lat + '&lng=' + lng); },
  decoder(code) { return Api.json('/geocode/decoder/' + encodeURIComponent(code)); },
  /* La position part avec la recherche : sans elle, le serveur classe par nom
     et propose un lieu à soixante kilomètres avant celui du coin de la rue. */
  lieux(q, limite, pos) {
    let u = '/lieux?q=' + encodeURIComponent(q) + '&limite=' + (limite || 12);
    if (pos) u += '&lat=' + pos.lat.toFixed(5) + '&lng=' + pos.lng.toFixed(5);
    return Api.json(u).catch((e) => RechercheLocale.lieux(e, q, limite, pos)).then((d) => avecVille(avecAeroport(d, q, pos), q, pos)).then((d) => avecGenre(d, q, limite, pos));
  },
  lieuxProches(lat, lng, rayon, categorie) {
    return Api.json('/lieux/proches?lat=' + lat.toFixed(5) + '&lng=' + lng.toFixed(5) +
      '&rayon=' + rayon + '&limite=200' + (rayon > 600 ? '&repartis=true' : '') + (categorie ? '&categorie=' + categorie : ''))
      .catch((e) => RechercheLocale.proches(e, lat, lng, rayon, categorie));
  },
  /* Vue large (un pays, une région) : les lieux que tout le monde connaît. */
  lieuxConnus(b) {
    const f = (v, m) => Math.max(-m, Math.min(m, v)).toFixed(3);
    return Api.json('/lieux/connus?sud=' + f(b.getSouth(), 90) + '&ouest=' + f(b.getWest(), 180) +
      '&nord=' + f(b.getNorth(), 90) + '&est=' + f(b.getEast(), 180) + '&limite=40');
  },
  /* Les plus proches d'abord, sans les étaler sur la carte : « près de moi ». */
  lieuxPlusProches(lat, lng, rayon, categorie, limite) {
    return Api.json('/lieux/proches?lat=' + lat.toFixed(5) + '&lng=' + lng.toFixed(5) + '&rayon=' + rayon + '&limite=' + limite + '&categorie=' + categorie)
      .catch((e) => RechercheLocale.proches(e, lat, lng, rayon, categorie))
      .then((d) => ({ lieux: (d.lieux || []).slice(0, limite) }));
  },
  alertes(lat, lng, rayon) {
    return Api.json('/signalements/proches?lat=' + lat.toFixed(5) + '&lng=' + lng.toFixed(5) + '&rayon=' + rayon)
      .then((d) => Object.assign({}, d, { signalements: ((d && d.signalements) || []).filter((a) => signalVisible(a.type)) }));
  },
  meteo(lat, lng) { return Api.json('/meteo?lat=' + lat.toFixed(1) + '&lng=' + lng.toFixed(1)); },
  signaler(corps) { return Api.poster('/signalements', corps); },
  // Feux, stops et cédez-le-passage cartographiés dans OSM le long d'un tracé.
  signauxTrajet(points) { return Api.poster('/lieux/sur-trajet', { points: points }); },
  reperesManoeuvres(points) { return Api.poster('/lieux/reperes-manoeuvres', { points: points }); },

  // Suivi de trajet en direct
  // Le lien partagé permet de regarder. Déplacer ou arrêter le trajet demande la
  // clé rendue ici, gardée par ce téléphone et jamais mise dans le lien.
  _suiviCles: {},
  async suiviCreer(corps) {
    const d = await Api.poster('/suivi', Object.assign({ protege: true }, corps));
    if (d && d.cle) Api._suiviCles[d.code] = d.cle;
    return d;
  },
  _enteteSuivi(code, h) { const c = Api._suiviCles[code]; return c ? Object.assign({ 'X-Suivi-Cle': c }, h) : (h || {}); },
  suiviMettreAJour(code, lat, lng) {
    return Api.json('/suivi/' + encodeURIComponent(code), {
      method: 'PUT', headers: Api._enteteSuivi(code, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ lat: lat, lng: lng })
    });
  },
  suiviConsulter(code) { return Api.json('/suivi/' + encodeURIComponent(code)); },
  suiviTerminer(code) { return Api.json('/suivi/' + encodeURIComponent(code), { method: 'DELETE', headers: Api._enteteSuivi(code) }); },
  confirmer(id) { return Api.poster('/signalements/' + id + '/confirmer', { appareil: Store.appareil() }); },
  infirmer(id) { return Api.poster('/signalements/' + id + '/infirmer', { appareil: Store.appareil() }); },
  statsRoute() { return Api.json('/signalements/stats'); },
  geocoder(corps) { return Api.poster('/geocode', corps); },
  apprendre(corps) { return Api.poster('/apprendre', corps); },

  // Comptes citoyens
  inscription(corps) { return Api.poster('/citoyens/inscription', corps); },
  verifier(email, code) { return Api.poster('/citoyens/verifier', { email: email, code: code }); },
  renvoyer(email) { return Api.poster('/citoyens/renvoyer', { email: email }); },
  connexion(email, mdp) { return Api.poster('/citoyens/connexion', { email: email, mot_de_passe: mdp }); },
  connexionGoogle(jeton) { return Api.poster('/citoyens/google', { jeton: jeton }); },
  moi() { return Api.json('/citoyens/moi'); },
  apport(genre) { return Api.poster('/citoyens/moi/apport', { genre: genre }); },
  fusion(points) { return Api.poster('/citoyens/moi/fusion?points_locaux=' + (points | 0), {}); },
  syncLieux(lieux, commune) {
    return Api.json('/citoyens/moi/lieux', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lieux: lieux, commune: commune || null })
    });
  },
  classement(commune) {
    return Api.json('/citoyens/classement' + (commune ? '?commune=' + encodeURIComponent(commune) : ''));
  },
  effacerCompte() { return Api.json('/citoyens/moi', { method: 'DELETE' }); },
  /* Indication et photo du portail d'un GeoCode : lues par qui a le code,
     écrites par son propriétaire (compte connecté, même numéro). */
  detailsGeocode(code) { return Api.json('/geocode/' + encodeURIComponent(code) + '/details'); },
  photoGeocode(code) { return API + '/geocode/' + encodeURIComponent(code) + '/photo'; },
  /* Compte connecté : par le compte. Sinon par le numéro secret du téléphone
     qui a créé le repère (voir Store.telephoneAnonyme). */
  ecrireDetails(code, corps) {
    const envoyer = (chemin, c) => Api.json(chemin, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c) });
    const sansCompte = () => envoyer('/geocode/' + encodeURIComponent(code) + '/details', Object.assign({ telephone: Store.telephoneAnonyme() }, corps));
    if (!Compte.connecte()) return sansCompte();
    // Repère créé avant d'ouvrir le compte : il appartient encore au téléphone.
    return envoyer('/citoyens/moi/geocodes/' + encodeURIComponent(code) + '/details', corps).catch((e) => sansCompte().catch(() => { throw e; }));
  },
  supprimerRepere(code, compte) {
    if (compte) return Api.json('/citoyens/moi/geocodes/' + encodeURIComponent(code), { method: 'DELETE' });
    return Api.poster('/geocode/' + encodeURIComponent(code) + '/supprimer', { telephone: Store.telephoneAnonyme() });
  }
};

/* Réduit une photo avant l'envoi : 1280 px de côté au plus, JPEG, sous
   280 Ko (le serveur refuse au-delà de 300 Ko). Rend une data-URL. */
function reduirePhoto(fichier, maxOctets = 280 * 1024) {
  return new Promise((ok, ko) => {
    const url = URL.createObjectURL(fichier);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      let cote = 1280, qualite = 0.72, sortie = '';
      for (let essai = 0; essai < 8; essai++) {
        const k = Math.min(1, cote / Math.max(img.naturalWidth, img.naturalHeight));
        const c = document.createElement('canvas');
        c.width = Math.round(img.naturalWidth * k);
        c.height = Math.round(img.naturalHeight * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        sortie = c.toDataURL('image/jpeg', qualite);
        if (sortie.length * 0.75 <= maxOctets) return ok(sortie);
        if (qualite > 0.5) qualite -= 0.12; else cote = Math.round(cote * 0.75);
      }
      ko(new Error('Photo trop lourde, même réduite.'));
    };
    img.onerror = () => { URL.revokeObjectURL(url); ko(new Error('Image illisible.')); };
    img.src = url;
  });
}

/* ═══ COMPTE ═══
   Le jeton et le profil sont gardés sur l'appareil ; les points et les lieux
   font foi sur le serveur dès qu'un compte existe. */
const Compte = {
  connecte() { return !!Store.lire('jeton', null); },
  ouvrir(jeton, profil) {
    Store.ecrire('jeton', jeton);
    Compte.appliquer(profil);
  },
  /* Le serveur est la référence : ses totaux remplacent les compteurs locaux.
     Les lieux locaux et distants sont fusionnés, puis renvoyés. */
  appliquer(profil) {
    if (!profil) return;
    Store.ecrire('user', { nom: profil.nom, tel: profil.telephone, email: profil.email,
                           commune: profil.commune, pionnier: profil.pionnier });
    Store.ecrire('points', profil.points);
    Store.ecrire('apports', profil.apports);
    const vus = {}, tous = [];
    (Lieux.liste().concat(profil.lieux || [])).forEach((l) => {
      if (l && l.geocode && !vus[l.geocode]) { vus[l.geocode] = 1; tous.push(l); }
    });
    Store.ecrire('lieux', tous.slice(0, 30));
  },
  fermer() {
    ['jeton', 'user'].forEach((k) => localStorage.removeItem('rc_' + k));
  },
  async rafraichir() {
    if (!Compte.connecte()) return null;
    try { const d = await Api.moi(); Compte.appliquer(d.profil); return d.profil; }
    catch (e) {
      // Jeton expiré : on se déconnecte proprement plutôt que d'échouer partout.
      if (/401|Jeton|Connexion requise/.test(String(e.message))) Compte.fermer();
      return null;
    }
  },
  syncLieux() {
    if (!Compte.connecte()) return;
    const u = Store.lire('user', {}) || {};
    Api.syncLieux(Lieux.liste(), u.commune).catch(() => {});
  }
};

/* Robustesse d'un mot de passe : mêmes règles que citoyens.py. */
/* Numéro de téléphone international. [pays, indicatif, chiffres possibles, 0 local à retirer].
   Le serveur refait la même vérification (citoyens.py). */
const Telephone = {
  PAYS: [
    ['Côte d’Ivoire', '225', [10]], ['Bénin', '229', [8, 10]], ['Burkina Faso', '226', [8]], ['Cap-Vert', '238', [7]],
    ['Gambie', '220', [7]], ['Ghana', '233', [9], 1], ['Guinée', '224', [9]], ['Guinée-Bissau', '245', [9]],
    ['Liberia', '231', [7, 8, 9], 1], ['Mali', '223', [8]], ['Mauritanie', '222', [8]], ['Niger', '227', [8]],
    ['Nigeria', '234', [8, 10], 1], ['Sénégal', '221', [9]], ['Sierra Leone', '232', [8], 1], ['Togo', '228', [8]],
    ['Allemagne', '49', [10, 11], 1], ['Belgique', '32', [8, 9], 1], ['Cameroun', '237', [9]], ['Canada, États-Unis', '1', [10]],
    ['Espagne', '34', [9]], ['France', '33', [9], 1], ['Italie', '39', [9, 10]], ['Maroc', '212', [9], 1],
    ['Royaume-Uni', '44', [10], 1], ['Suisse', '41', [9], 1], ['Tunisie', '216', [8]],
  ],
  // Pays proposé au départ : celui du fuseau horaire du téléphone, sinon la Côte d'Ivoire.
  FUSEAUX: { 'Africa/Porto-Novo': '229', 'Africa/Ouagadougou': '226', 'Atlantic/Cape_Verde': '238', 'Africa/Banjul': '220', 'Africa/Accra': '233',
    'Africa/Conakry': '224', 'Africa/Bissau': '245', 'Africa/Monrovia': '231', 'Africa/Bamako': '223', 'Africa/Nouakchott': '222', 'Africa/Niamey': '227',
    'Africa/Lagos': '234', 'Africa/Dakar': '221', 'Africa/Freetown': '232', 'Africa/Lome': '228', 'Africa/Douala': '237', 'Africa/Casablanca': '212',
    'Africa/Tunis': '216', 'Europe/Paris': '33', 'Europe/Brussels': '32', 'Europe/Berlin': '49', 'Europe/Madrid': '34', 'Europe/Rome': '39',
    'Europe/London': '44', 'Europe/Zurich': '41', 'America/Toronto': '1', 'America/Montreal': '1', 'America/New_York': '1' },
  indicatifProbable(fuseau) {
    try { return Telephone.FUSEAUX[fuseau || Intl.DateTimeFormat().resolvedOptions().timeZone] || '225'; } catch (e) { return '225'; }
  },
  // « +228… » ou « 00228… » tapé en entier l'emporte sur le pays choisi. null si le compte n'y est pas.
  normaliser(indicatif, saisie) {
    let t = String(saisie || '').replace(/[^\d+]/g, '').replace(/^00/, '+');
    let p;
    if (t.startsWith('+')) {
      t = t.slice(1);
      p = Telephone.PAYS.find((x) => t.startsWith(x[1]));
      if (!p) return /^[1-9]\d{7,14}$/.test(t) ? '+' + t : null;
      t = t.slice(p[1].length);
    } else p = Telephone.PAYS.find((x) => x[1] === indicatif);
    if (!p) return null;
    if (p[3]) t = t.replace(/^0/, '');
    if (!/^\d+$/.test(t)) return null;
    // Indicatif tapé sans « + » alors que le pays est déjà choisi.
    if (!p[2].includes(t.length) && t.startsWith(p[1])) t = t.slice(p[1].length);
    return p[2].includes(t.length) ? '+' + p[1] + t : null;
  },
};

const MotDePasse = {
  regles(m) {
    return [
      { ok: m.length >= 10, txt: '10 caractères' },
      { ok: /[a-z]/.test(m) && /[A-Z]/.test(m), txt: 'minuscules et majuscules' },
      { ok: /\d/.test(m), txt: 'un chiffre' },
      { ok: /[^A-Za-z0-9]/.test(m), txt: 'un symbole' }
    ];
  },
  valide(m) { return MotDePasse.regles(m).every((r) => r.ok); },
  /* Généré par le générateur cryptographique du navigateur, jamais par
     Math.random. Sans caractères ambigus (0/O, 1/l/I) : il doit pouvoir se
     recopier à la main. */
  generer() {
    const jeux = ['ABCDEFGHJKLMNPQRSTUVWXYZ', 'abcdefghijkmnopqrstuvwxyz', '23456789', '!@#$%&*?-+'];
    const tous = jeux.join('');
    const n = new Uint32Array(14);
    crypto.getRandomValues(n);
    const c = jeux.map((j, i) => j[n[i] % j.length]);
    for (let i = 4; i < 14; i++) c.push(tous[n[i] % tous.length]);
    for (let i = c.length - 1; i > 0; i--) {
      const r = new Uint32Array(1); crypto.getRandomValues(r);
      const k = r[0] % (i + 1); const t = c[i]; c[i] = c[k]; c[k] = t;
    }
    return c.join('');
  }
};

/* ═══ DESCRIPTION EN LANGAGE LOCAL ═══

   Le cœur du produit : transformer une position en une phrase qu'un Ivoirien
   peut suivre. Trois briques, dans l'ordre où on les dirait à l'oral —
   le quartier, le repère le plus proche, puis deux repères pour trianguler.

   Le calcul est fait ici, côté client, parce que l'API n'a pas encore
   d'endpoint pour cela. Le jour où il existera, cette fonction n'aura plus
   qu'à l'appeler : la forme de la phrase ne changera pas. */
const Description = {
  /* Un repère à plus de 600 m n'aide plus personne à trouver une porte. */
  RAYON: 600,

  async pour(pos) {
    const sortie = { quartier: null, ville: null, reperes: [], phrase: '' };

    const [zone, autour] = await Promise.all([
      Api.quartier(pos.lat, pos.lng).catch(() => null),
      Api.lieuxProches(pos.lat, pos.lng, Description.RAYON).catch(() => null)
    ]);

    if (zone) {
      sortie.quartier = zone.quartier || (zone.zone && zone.zone.nom) || null;
      sortie.ville = zone.ville || null;
    }

    /* Les repères nommés font de meilleurs points d'orientation que les
       boutiques anonymes : on garde ceux qui portent un nom propre, du plus
       proche au plus loin, sans jamais dépasser trois. */
    if (autour && autour.lieux) {
      sortie.reperes = autour.lieux
        .filter((l) => l.nom && l.nom.length > 2)
        .slice(0, 3);
    }

    sortie.phrase = Description.phrase(sortie);
    return sortie;
  },

  phrase(d) {
    const bouts = [];
    const lieu = [d.quartier, d.ville && d.ville !== d.quartier ? d.ville : null]
      .filter(Boolean).join(', ');
    if (lieu) bouts.push(lieu);

    if (d.reperes.length) {
      const p = d.reperes[0];
      bouts.push('à ' + fmt.distance(p.distance_m) + ' ' + deLieu(p.nom));
    }
    if (!bouts.length) return 'Position enregistrée, sans repère connu autour.';
    return bouts.join(', ') + '.';
  }
};

/* ═══ CONTRIBUTIONS ═══
   Le barème récompense l'effort : un signalement en roulant vaut peu, aller
   relever la porte d'un voisin vaut beaucoup. */
const BAREME = {
  signal: 2, confirmation: 1, repere: 3, photo: 4, commerce: 6, rue: 8, voisin: 10
};

const Points = {
  // Une seule échelle, dans Profil comme dans Contribuer : seuils en points.
  NIVEAUX: Object.freeze([0, 15, 75, 250, 500, 1500, 5000]),
  niveau(points) {
    const N = Points.NIVEAUX;
    let n = 0;
    while (n + 1 < N.length && points >= N[n + 1]) n++;
    const suivant = N[n + 1];
    return { numero: n + 1, prochain: suivant === undefined ? null : suivant - points,
      progression: suivant === undefined ? 1 : (points - N[n]) / (suivant - N[n]) };
  },
  total() { return Store.lire('points', 0); },
  apports() { return Store.lire('apports', 0); },
  crediter(genre) {
    const p = BAREME[genre] || 0;
    Store.ecrire('points', Points.total() + p);
    Store.ecrire('apports', Points.apports() + 1);
    /* Avec un compte, le serveur applique le barème et ses plafonds ; ses
       totaux remplacent ensuite le compteur local. */
    if (Compte.connecte()) {
      Api.apport(genre).then((d) => {
        Store.ecrire('points', d.points);
        Store.ecrire('apports', d.apports);
      }).catch(() => {});
    }
    return p;
  }
};

/* ═══ LIEUX ENREGISTRÉS ═══ */
const Lieux = {
  liste() { return Store.lire('lieux', []); },
  ajouter(lieu) {
    const l = Lieux.liste().filter((x) => x.geocode !== lieu.geocode);
    l.unshift(Object.assign({ ajoute: Date.now() }, lieu));
    Store.ecrire('lieux', l.slice(0, 30));
    if (typeof dispatchEvent === 'function') dispatchEvent(new Event('repere-lieux'));
    Compte.syncLieux();
  },
  retirer(geocode) {
    Store.ecrire('lieux', Lieux.liste().filter((x) => x.geocode !== geocode));
    if (typeof dispatchEvent === 'function') dispatchEvent(new Event('repere-lieux'));
    Compte.syncLieux();
  },
  partages() { return Store.lire('partages', []); },
  noterPartage(p) {
    const l = Lieux.partages();
    l.unshift(Object.assign({ quand: Date.now() }, p));
    Store.ecrire('partages', l.slice(0, 20));
    if (typeof Appareil !== 'undefined') Appareil.reussite();
  }
};

/* ═══ PARTAGE ═══ */
const Partage = {
  /* Le lien pointe vers lieu.html du même dossier : le destinataire ouvre une
     page web, sans rien installer. */
  /* Dossier public des pages partagées. Dans l'appli native (Capacitor :
     capacitor://… ou file://…) l'adresse locale n'existe pas pour le
     destinataire : on renvoie alors vers le site public. */
  base() {
    const web = /^https?:$/.test(location.protocol) && !(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
    return web ? location.href.split(/[?#]/)[0].replace(/[^/]*$/, '') : 'https://reperemaps.com/';
  },
  lien(geocode, nom) {
    return Partage.base() + 'lieu.html?c=' + encodeURIComponent(geocode) + (nom ? '&n=' + encodeURIComponent(String(nom).slice(0, 60)) : '');
  },
  /* accroche : première ligne choisie selon la personne à qui l'on écrit. */
  texte(geocode, phrase, note, expediteur, nom, accroche) {
    const qui = expediteur ? expediteur + ', ' + (nom || 'mon adresse').replace(/^./, (l) => l.toLowerCase()) : (nom || 'Mon adresse');
    return [accroche || qui + ' : voici le chemin jusqu’à la porte.', note || phrase || null,
      Partage.lien(geocode, nom), 'Rien à installer. Repère : ' + geocode].filter(Boolean).join('\n');
  },
  whatsapp(txte) { return 'https://wa.me/?text=' + encodeURIComponent(txte); },
  sms(txte) { return 'sms:?&body=' + encodeURIComponent(txte); }
};

/* ═══ TYPES DE SIGNALEMENT ═══
   Durées reprises de signalements.py : elles sont affichées à l'utilisateur,
   les deux listes doivent rester d'accord. icone : nom pour Icones.svg. */
/* Appli iPhone : Apple refuse les contrôles routiers signalés par le public
   (règle 1.4.4). Ils n'y sont ni proposés, ni affichés, ni annoncés. */
const SANS_POLICE = !!(window.Capacitor && window.Capacitor.getPlatform && window.Capacitor.getPlatform() === 'ios');
const signalVisible = (type) => !SANS_POLICE || type !== 'controle';
const SIGNAUX = [
  { id: 'embouteillage', nom: 'Embouteillage', duree: '45 min',
    icone: 'car-front' },
  { id: 'accident', nom: 'Accident', duree: '2 h',
    icone: 'siren' },
  { id: 'inondation', nom: 'Inondation', duree: '6 h',
    icone: 'waves' },
  { id: 'route_coupee', nom: 'Route coupée', duree: '12 h',
    icone: 'ban' },
  { id: 'barrage', nom: 'Barrage', duree: '1 h 30',
    icone: 'shield-alert' },
  { id: 'controle', nom: 'Police', duree: '1 h',
    icone: 'shield-police' },
  { id: 'travaux', nom: 'Travaux', duree: '7 jours',
    icone: 'construction' },
  { id: 'nid_de_poule', nom: 'Nid-de-poule', duree: '30 jours',
    icone: 'circle-dot' },
  { id: 'route_impraticable', nom: 'Route impraticable', duree: '2 jours',
    icone: 'mountain' },
  { id: 'feu_en_panne', nom: 'Feu en panne', duree: '6 h',
    icone: 'traffic-light' },
  { id: 'danger', nom: 'Autre danger', duree: '3 h',
    icone: 'triangle-alert' }
].filter((s) => signalVisible(s.id));
/* Signalements que l'itinéraire contourne (signalements.A_EVITER côté serveur). */
const SIGNAUX_A_EVITER = ['route_coupee', 'inondation', 'route_impraticable'];

/* Les cinq façons d'enrichir la base d'adresses. */
const APPORTS = [
  { id: 'voisin', titre: 'Enregistrer l\u2019adresse d\u2019un voisin', sous: 'Sa porte, avec son accord' },
  { id: 'repere', titre: 'Confirmer ou corriger un repère', sous: 'Dix secondes, sur place' },
  { id: 'commerce', titre: 'Ajouter un commerce absent', sous: 'Boutique, maquis, atelier' },
  { id: 'photo', titre: 'Décrire un portail', sous: 'Ce que le livreur cherche des yeux' },
  { id: 'rue', titre: 'Nommer une rue ou une allée', sous: 'Le nom que les gens emploient' }
];

const CATEGORIES = [
  { id: '', nom: 'Tout' }, { id: 'pharmacie', nom: 'Pharmacies' }, { id: 'marche', nom: 'Marchés' },
  { id: 'ecole', nom: 'Écoles' }, { id: 'sante', nom: 'Santé' }, { id: 'commerce', nom: 'Boutiques' },
  { id: 'restaurant', nom: 'Maquis' }, { id: 'station', nom: 'Stations' }, { id: 'banque', nom: 'Banques' },
  { id: 'hotel', nom: 'Hôtels' }, { id: 'connu', nom: 'Lieux connus' }
];

const ATTRIBUTION = '© les contributeurs OpenStreetMap';
