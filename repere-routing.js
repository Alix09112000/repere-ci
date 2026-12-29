/* Repère Maps V5 — routage multimodal.
   Valhalla : moteur OSM avec profils auto / motorcycle / bicycle / pedestrian.
   1) Notre instance Valhalla (Railway) pour la Côte d'Ivoire, le Togo,
      le Sénégal et la Gambie ;
   2) sinon le service public de démonstration FOSSGIS (capacité limitée,
      sans garantie) ;
   3) sinon OSRM public pour la voiture seulement.
   Aucune API secrète dans le client. */
const RepereRouting = (() => {
  'use strict';
  const VALHALLA_REPERE = 'https://valhalla-2-production.up.railway.app/route';
  const VALHALLA = 'https://valhalla1.openstreetmap.de/route';
  // Emprises (ouest, sud, est, nord) des 16 pays chargés sur notre serveur,
  // les mêmes que PAYS_COUVERTS (repere-api.js).
  const COUVERTURE = Object.freeze([
    [-5.58, 9.34, 2.45, 15.13], [0.7, 6.16, 3.89, 12.45], [-8.67, 4.29, -2.45, 10.78],
    [-25.42, 14.75, -22.61, 17.25], [-3.32, 4.68, 1.24, 11.22], [-16.88, 13.01, -13.76, 13.87],
    [-15.14, 7.14, -7.61, 12.73], [-16.78, 10.87, -13.61, 12.73], [-11.53, 4.29, -7.33, 8.62],
    [-12.32, 10.09, 4.29, 25.05], [-17.14, 14.68, -4.77, 27.34], [0.1, 11.64, 16.03, 23.57],
    [2.62, 4.22, 14.72, 13.94], [-13.36, 6.86, -10.23, 10.05], [-17.59, 12.25, -11.32, 16.75],
    [-0.22, 6.05, 1.84, 11.19]
  ]);
  // Les lignes de bus ne sont connues qu'à Abidjan.
  const BUS = [-4.25, 5.10, -3.70, 5.62];
  const DELAI_REPERE_MS = 8000;
  const OSRM_CAR = 'https://router.project-osrm.org/route/v1/driving/';
  const MODES = Object.freeze({
    voiture: { costing: 'auto', libelle: 'Voiture' },
    // Même profil que l'API pour les livreurs : grands axes et voies rapides permis.
    moto: { costing: 'motorcycle', libelle: 'Moto' },
    velo: { costing: 'bicycle', libelle: 'Vélo' },
    pied: { costing: 'pedestrian', libelle: 'À pied' },
    // Marche + bus SOTRA, bateaux-bus, gbaka, woro-woro (GTFS Abidjan sur notre serveur).
    transport: { costing: 'multimodal', libelle: 'Transports' }
  });
  const PARAMETRES = Object.freeze({
    mode: 'voiture', critere: 'rapide', autoroutes: 'normal', sansPeage: false
  });
  const motorise = (mode) => mode === 'voiture' || mode === 'moto';
  const prend = (objet, liste, defaut) => liste.includes(objet) ? objet : defaut;

  function options(entree) {
    const v = Object.assign({}, PARAMETRES, entree || {});
    const mode = prend(v.mode, Object.keys(MODES), PARAMETRES.mode);
    const critere = prend(v.critere, ['rapide', 'court', 'alternatives'], PARAMETRES.critere);
    const autoroutes = motorise(mode)
      ? prend(v.autoroutes, ['normal', 'eviter', 'favoriser'], 'normal') : 'normal';
    return { mode, critere, autoroutes, sansPeage: motorise(mode) && v.sansPeage === true };
  }

  function validPoint(p) {
    if (!p || typeof p !== 'object') return false;
    // Number(null), Number('') et Number(false) valent 0 : ne jamais
    // transformer une coordonnée absente en destination (0, 0).
    const coordonneeValide = (valeur, borne) =>
      (typeof valeur === 'number' || (typeof valeur === 'string' && valeur.trim() !== '')) &&
      Number.isFinite(Number(valeur)) && Math.abs(Number(valeur)) <= borne;
    return coordonneeValide(p.lat, 90) && coordonneeValide(p.lng, 180);
  }

  const MAX_ETAPES = 8;
  function etapesValides(choix) {
    return (choix && Array.isArray(choix.etapes) ? choix.etapes : []).filter(validPoint).slice(0, MAX_ETAPES);
  }

  /* Trajet avec arrêts : le moteur rend un tronçon par arrêt. On les met bout
     à bout en un seul, car le guidage suit une liste unique de manœuvres.
     L'arrivée à un arrêt devient une manœuvre « Arrêt : <nom> » ; le départ
     qui suit, au même endroit, lui est fusionné pour garder les distances. */
  function fusionnerTroncons(route, etapes) {
    if (!route || !Array.isArray(route.legs) || route.legs.length < 2) return route;
    const steps = [], maxspeed = [];
    let vitessesConnues = true;
    route.legs.forEach((leg, i) => {
      const pas = (leg.steps || []).slice();
      if (i > 0 && steps.length && pas.length) {
        const depart = pas.shift(), arret = steps[steps.length - 1];
        const e = etapes[i - 1] || {};
        steps[steps.length - 1] = Object.assign({}, arret, {
          distance: (Number(arret.distance) || 0) + (Number(depart.distance) || 0),
          duration: (Number(arret.duration) || 0) + (Number(depart.duration) || 0),
          name: depart.name || arret.name || '',
          instructionTexte: 'Arrêt ' + i + ' : ' + (e.nom || 'étape'),
          etape: { lat: Number(e.lat), lng: Number(e.lng), nom: e.nom || 'Étape ' + i }
        });
      }
      steps.push(...pas);
      const v = leg.annotation && leg.annotation.maxspeed;
      if (Array.isArray(v)) maxspeed.push(...v); else vitessesConnues = false;
    });
    return Object.assign({}, route, {
      troncons: route.legs.map((l) => ({ duration: l.duration, distance: l.distance })),
      legs: [Object.assign({ steps }, vitessesConnues ? { annotation: { maxspeed } } : {})]
    });
  }
  function avecEtapes(resultat, etapes) {
    if (etapes.length) {
      resultat.routes = resultat.routes.map((r) => Object.assign(fusionnerTroncons(r, etapes), { etapes }));
    }
    return resultat;
  }

  function requeteValhalla(depart, arrivee, choix) {
    if (!validPoint(depart) || !validPoint(arrivee)) throw Error('Coordonnées du trajet invalides.');
    const o = options(choix), costing = MODES[o.mode].costing;
    const preference = {};
    // Valhalla ignore use_highways et use_tolls avec shortest=true.
    // S'il y a une préférence routière, garder celle-ci et choisir le
    // plus court parmi les alternatives réellement renvoyées.
    const contrainteAuto = motorise(o.mode) &&
      (o.autoroutes !== 'normal' || o.sansPeage);
    if (o.critere === 'court' && !contrainteAuto) preference.shortest = true;
    if (motorise(o.mode)) {
      preference.use_highways = o.autoroutes === 'eviter' ? 0
        : o.autoroutes === 'favoriser' ? 1 : 0.5;
      if (o.sansPeage) preference.use_tolls = 0;
    }
    const etapes = etapesValides(choix);
    return {
      locations: [depart].concat(etapes, [arrivee]).map((p) => ({ lat: Number(p.lat), lon: Number(p.lng) })),
      costing,
      costing_options: { [costing]: preference },
      // Valhalla fournit des instructions OSRM exploitables par Nav.direManoeuvre.
      format: 'osrm',
      shape_format: 'geojson',
      units: 'km',
      language: 'fr-FR',
      // Avec des arrêts, le moteur ne sait proposer qu'un seul itinéraire.
      alternates: etapes.length ? 0 : 3,
      // Routes signalées coupées, inondées ou impraticables : Valhalla évite les
      // tronçons qui passent à ces endroits (comme Waze).
      ...(Array.isArray(choix && choix.eviter) && choix.eviter.length
        ? { exclude_locations: choix.eviter.slice(0, 50).map((p) => ({ lat: Number(p.lat), lon: Number(p.lng) })) }
        : {}),
      // Limites de vitesse le long du tracé (annotation maxspeed, km/h).
      filters: { attributes: ['shape_attributes.speed_limit'], action: 'include' }
    };
  }

  /* Si un serveur refuse l'option des limites (HTTP 400), on la retire et on
     ne la redemande plus pendant la session : l'itinéraire passe avant. */
  let sansLimites = false;
  function sansFiltre(requete) {
    const r = Object.assign({}, requete);
    delete r.filters;
    return r;
  }
  function sansExclusions(requete) {
    const r = Object.assign({}, requete);
    delete r.exclude_locations;
    return r;
  }

  function classer(routes, choix) {
    const o = options(choix);
    const axe = o.critere === 'court' || o.critere === 'alternatives' ? 'distance' : 'duration';
    const order = routes.slice().sort((a, b) => o.critere === 'alternatives'
      ? b.distance - a.distance : a[axe] - b[axe]);
    // Une proposition unique ne devient jamais une « plus longue » garantie.
    return order;
  }

  function validerReponse(payload, choix) {
    if (!payload || !Array.isArray(payload.routes)) throw Error('Réponse du calculateur invalide.');
    const bonnes = payload.routes.filter(route =>
      route && Number.isFinite(route.duration) && route.duration >= 0 &&
      Number.isFinite(route.distance) && route.distance >= 0 &&
      route.geometry && route.geometry.type === 'LineString' &&
      Array.isArray(route.geometry.coordinates) && route.geometry.coordinates.length >= 2 &&
      Array.isArray(route.legs) && route.legs.length > 0 &&
      Array.isArray(route.legs[0].steps)
    );
    if (!bonnes.length) throw Error('Aucun itinéraire disponible pour ce mode.');
    return {
      routes: classer(bonnes, choix),
      options: options(choix),
      alternativesDisponibles: bonnes.length > 1,
      source: payload.source || 'Valhalla'
    };
  }

  function couvert(p) {
    if (!validPoint(p)) return false;
    const x = Number(p.lng), y = Number(p.lat);
    return COUVERTURE.some(b => x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3]);
  }

  function serveurRepereActif() {
    try {
      const q = new URLSearchParams((typeof location !== 'undefined' && location.search) || '');
      return q.get('routage') !== 'public';
    } catch (_) { return true; }
  }

  // Requête simple (sans en-tête personnalisé) pour éviter le pré-vol CORS,
  // avec un délai court pour basculer vite sur le service public.
  async function viaRepere(requete, signal) {
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const relais = () => ctrl && ctrl.abort();
    if (signal) signal.addEventListener('abort', relais, { once: true });
    const minuterie = ctrl ? setTimeout(relais, DELAI_REPERE_MS) : null;
    try {
      const url = VALHALLA_REPERE + '?json=' + encodeURIComponent(JSON.stringify(requete));
      return await recuperer(url, {}, ctrl ? ctrl.signal : signal);
    } finally {
      if (minuterie) clearTimeout(minuterie);
      if (signal) signal.removeEventListener('abort', relais);
    }
  }

  async function recuperer(url, init, signal) {
    const reponse = await fetch(url, Object.assign({ signal }, init || {}));
    if (!reponse.ok) {
      if (reponse.status === 429) throw Error('Service de routage temporairement surchargé. Réessayez plus tard.');
      const erreur = Error('Calcul indisponible pour ce mode (HTTP ' + reponse.status + ').');
      // 442 : la demande est bonne, mais aucun chemin n'existe pour ce mode.
      try { erreur.sansChemin = (await reponse.json()).error_code === 442; } catch (e) { /* corps illisible */ }
      throw erreur;
    }
    return reponse.json();
  }

  function repliOSRMPermis(choix) {
    const c = options(choix);
    // Ne JAMAIS remplacer un itinéraire vélo/piéton ou « sans autoroute »
    // par un itinéraire voiture standard : ce serait trompeur.
    return motorise(c.mode) && c.critere === 'rapide' &&
      c.autoroutes === 'normal' && !c.sansPeage;
  }

  /* ─── Transports en commun ─────────────────────────────────────────
     Notre serveur seulement (le service public n'a pas les lignes d'Abidjan).
     Réponse au format natif de Valhalla, convertie en étapes semblables au
     format OSRM des autres modes, plus un résumé « marche › 720 › 726 ». */
  function decoderPolyline6(texte) {
    const pts = [];
    let i = 0, lat = 0, lng = 0;
    while (i < texte.length) {
      for (const axe of [0, 1]) {
        let r = 0, d = 0, b;
        do { b = texte.charCodeAt(i++) - 63; r |= (b & 0x1f) << d; d += 5; } while (b >= 0x20);
        const v = (r & 1) ? ~(r >> 1) : (r >> 1);
        if (axe === 0) lat += v; else lng += v;
      }
      pts.push([lng / 1e6, lat / 1e6]);
    }
    return pts;
  }
  const TYPES_TRANSPORT = { bus: 'bus', ferry: 'bateau', tram: 'tram', metro: 'metro', rail: 'train', cable_car: 'telepherique', gondola: 'telepherique', funicular: 'funiculaire' };
  function couleurHex(n) {
    if (n === undefined || n === null || n === '') return null;
    const v = typeof n === 'number' ? n : parseInt(String(n).replace('#', ''), 16);
    return Number.isFinite(v) ? '#' + v.toString(16).padStart(6, '0') : null;
  }
  /* Heure « HH:MM » d'un horaire Valhalla (« 2026-12-22T07:35 »). */
  function heureDe(texte) {
    const m = /T(\d{2}):(\d{2})/.exec(String(texte || ''));
    return m ? m[1] + ':' + m[2] : null;
  }
  function plusMinutes(hhmm, min) {
    if (!hhmm) return null;
    const [h, m] = hhmm.split(':').map(Number);
    const t = (h * 60 + m + Math.round(min)) % 1440;
    return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');
  }
  function ecartMinutes(a, b) {
    if (!a || !b) return 0;
    const m = (x) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3, 5));
    const e = (m(b) - m(a) + 1440) % 1440;
    return e > 720 ? 0 : e;   // écart négatif d'arrondi, pas douze heures d'attente
  }
  // Types de manœuvre Valhalla → sens de la flèche.
  const SENS_VALHALLA = { 9: 'slight right', 10: 'right', 11: 'sharp right', 12: 'uturn', 13: 'uturn',
    14: 'sharp left', 15: 'left', 16: 'slight left' };
  function convertirTransport(rep) {
    const leg = rep && rep.trip && rep.trip.legs && rep.trip.legs[0];
    if (!leg || !leg.shape) throw Error('Aucun trajet en transport en commun trouvé.');
    const coords = decoderPolyline6(leg.shape);
    const steps = [], segments = [];
    // Horloge du trajet : l'heure de départ donnée par le serveur, sinon maintenant.
    const loc0 = rep.trip.locations && rep.trip.locations[0];
    const maintenant = new Date();
    let horloge = heureDe(loc0 && loc0.date_time) ||
      String(maintenant.getUTCHours()).padStart(2, '0') + ':' + String(maintenant.getUTCMinutes()).padStart(2, '0');   // Abidjan : UTC+0
    const departHeure = horloge;
    (leg.maneuvers || []).forEach((m, i) => {
      const enCommun = m.travel_mode === 'transit' && m.transit_info;
      const loc = coords[Math.min(m.begin_shape_index || 0, coords.length - 1)];
      const t = m.transit_info || {};
      const trace = coords.slice(m.begin_shape_index || 0, (m.end_shape_index || 0) + 1);
      const pas = {
        distance: Math.round((m.length || 0) * 1000), duration: m.time || 0,
        name: (m.street_names && m.street_names[0]) || '',
        instructionTexte: m.instruction || '',
        maneuver: { type: i === 0 ? 'depart' : (m.type === 4 || m.type === 5 || m.type === 6 ? 'arrive' : (enCommun ? 'transit' : 'turn')), modifier: SENS_VALHALLA[m.type] || 'straight', location: loc },
        geometry: { type: 'LineString', coordinates: trace }
      };
      const debut = horloge;
      if (enCommun) {
        const arrets = (t.transit_stops || []);
        const premier = arrets[0] || {}, dernier = arrets[arrets.length - 1] || {};
        const monte = heureDe(premier.departure_date_time) || debut;
        const descend = heureDe(dernier.arrival_date_time) || plusMinutes(monte, (m.time || 0) / 60);
        pas.transport = {
          type: TYPES_TRANSPORT[m.travel_type] || 'bus',
          ligne: t.short_name || t.long_name || '', nom: t.long_name || '',
          vers: t.headsign || '', exploitant: t.operator_name || '',
          arrets: Math.max(0, arrets.length - 1),
          couleur: couleurHex(t.color), texte: couleurHex(t.text_color),
          listeArrets: arrets.slice(1, -1).filter((x) => x && x.name).map((x) => ({
            nom: x.name, heure: heureDe(x.departure_date_time || x.arrival_date_time), lat: x.lat, lng: x.lon })),
          arretDepart: { nom: premier.name || '', heure: monte, lat: premier.lat, lng: premier.lon },
          arretArrivee: { nom: dernier.name || '', heure: descend, lat: dernier.lat, lng: dernier.lon }
        };
        horloge = descend || plusMinutes(debut, (m.time || 0) / 60);
      } else {
        horloge = plusMinutes(debut, (m.time || 0) / 60);
      }
      steps.push(pas);
      // Résumé : marches consécutives fusionnées, une pastille par véhicule.
      const der = segments[segments.length - 1];
      if (enCommun) segments.push(Object.assign({ minutes: Math.max(1, Math.round((m.time || 0) / 60)), coords: trace }, pas.transport));
      else if ((m.time || 0) > 0) {
        if (der && der.type === 'marche') { der.minutes += (m.time || 0) / 60; der.metres += pas.distance; der.coords = der.coords.concat(trace); der.etapes.push(pas); }
        else segments.push({ type: 'marche', minutes: (m.time || 0) / 60, metres: pas.distance, coords: trace, debut, etapes: [pas] });
      }
    });
    segments.forEach((s, i) => {
      if (s.type === 'marche') s.minutes = Math.max(1, Math.round(s.minutes));
      // Attente à l'arrêt : du moment où l'on y est jusqu'au passage du véhicule.
      const avant = segments[i - 1];
      if (s.type === 'marche' || !avant) return;
      const arriveA = avant.type === 'marche' ? plusMinutes(avant.debut, avant.minutes) : avant.arretArrivee.heure;
      const attente = ecartMinutes(arriveA, s.arretDepart.heure);
      if (attente > 0) s.attente = attente;
    });
    return {
      duration: (leg.summary && leg.summary.time) || 0,
      distance: Math.round(((leg.summary && leg.summary.length) || 0) * 1000),
      geometry: { type: 'LineString', coordinates: coords },
      legs: [{ steps }], segments,
      heureDepart: departHeure, heureArrivee: horloge,
      depart: rep.trip.locations && rep.trip.locations[0] && rep.trip.locations[0].date_time,
      arrivee: rep.trip.locations && rep.trip.locations[1] && rep.trip.locations[1].date_time
    };
  }
  /* Plusieurs propositions, comme Google Maps : le meilleur trajet, celui
     avec le moins de correspondances, celui avec le moins de marche. Les
     doublons (mêmes lignes dans le même ordre) sont retirés.
     quand : { type: 0 maintenant | 1 partir à | 2 arriver à, value: 'AAAA-MM-JJTHH:MM' }. */
  const VARIANTES_TRANSPORT = [
    { cle: 'recommande', costing_options: null },
    { cle: 'correspondances', costing_options: { transit: { use_transfers: 0 } } },
    { cle: 'marche', costing_options: { pedestrian: { transit_start_end_max_distance: 800, transit_transfer_max_distance: 300 } } }
  ];
  function signatureTransport(r) {
    return r.segments.filter((sg) => sg.type !== 'marche').map((sg) => sg.ligne).join('>');
  }
  async function calculerTransport(depart, arrivee, signal, quand) {
    const bus = (p) => p.lng >= BUS[0] && p.lng <= BUS[2] && p.lat >= BUS[1] && p.lat <= BUS[3];
    if (!bus(depart) || !bus(arrivee)) throw Error('Les transports en commun ne sont disponibles qu’à Abidjan.');
    const dt = quand && (quand.type === 1 || quand.type === 2) && quand.value ? { type: quand.type, value: quand.value } : { type: 0 };
    const base = {
      locations: [{ lat: Number(depart.lat), lon: Number(depart.lng) }, { lat: Number(arrivee.lat), lon: Number(arrivee.lng) }],
      costing: 'multimodal',
      // Heure locale du point de départ (Abidjan) : maintenant, partir à, arriver à.
      date_time: dt,
      units: 'km', language: 'fr-FR'
    };
    const essais = await Promise.all(VARIANTES_TRANSPORT.map(async (v) => {
      const requete = v.costing_options ? Object.assign({}, base, { costing_options: v.costing_options }) : base;
      try {
        const route = convertirTransport(await viaRepere(requete, signal));
        if (!route.segments.some((sg) => sg.type !== 'marche')) return null;
        route.variante = v.cle;
        return route;
      } catch (e) {
        if (signal && signal.aborted) throw e;
        if (v.cle === 'recommande' && !e.sansChemin) throw e;
        return null;
      }
    }));
    const vues = new Set(), routes = [];
    essais.forEach((r) => { if (r && !vues.has(signatureTransport(r))) { vues.add(signatureTransport(r)); routes.push(r); } });
    if (!routes.length) throw Error('Aucune ligne de transport connue pour ce trajet. Essayez un autre mode.');
    /* Le calculateur évite les correspondances au point de proposer 1 h 06 en
       direct avant 45 min avec un changement. On classe comme un voyageur : le
       temps, plus 5 min par changement et une demi-minute par minute à pied. */
    const effort = (r) => {
      const marche = r.segments.reduce((t, sg) => t + (sg.type === 'marche' ? sg.minutes * 60 : 0), 0);
      return r.duration + 300 * Math.max(0, r.segments.filter((sg) => sg.type !== 'marche').length - 1) + marche / 2;
    };
    routes.sort((a, b) => effort(a) - effort(b));
    routes.forEach((r, i) => { if (r.variante === 'recommande' || !i) r.variante = i ? null : 'meilleur'; });
    const rapide = routes.reduce((m, r) => (r.duration < m.duration ? r : m), routes[0]);
    if (rapide !== routes[0]) rapide.variante = 'rapide';
    return { routes, options: options({ mode: 'transport' }), alternativesDisponibles: routes.length > 1,
      source: 'Lignes 2020 (Jungle Bus / OpenStreetMap)', transport: true };
  }

  async function calculer(depart, arrivee, choix, signal) {
    const o = options(choix), etapes = etapesValides(choix);
    if (o.mode === 'transport' && etapes.length) {
      throw Error('Les transports en commun ne gèrent pas les arrêts ajoutés. Retirez-les ou changez de mode.');
    }
    if (o.mode === 'transport') return calculerTransport(depart, arrivee, signal,
      Object.assign({}, choix && choix.quand, choix && choix.estimation ? { estimation: true } : {}));
    let valhalla = requeteValhalla(depart, arrivee, Object.assign({}, o, { eviter: choix && choix.eviter, etapes }));
    if (sansLimites) valhalla = sansFiltre(valhalla);
    if (serveurRepereActif() && couvert(depart) && couvert(arrivee)) {
      try {
        let d, contourne = !!valhalla.exclude_locations;
        try {
          d = await viaRepere(valhalla, signal);
        } catch (erreur) {
          if (!/HTTP 400/.test(erreur.message)) throw erreur;
          // Un signalement posé pile sur le seul accès rend le trajet impossible :
          // on garde l'itinéraire, sans contournement, plutôt que rien.
          if (valhalla.exclude_locations) { valhalla = sansExclusions(valhalla); contourne = false; }
          else if (valhalla.filters) { sansLimites = true; valhalla = sansFiltre(valhalla); }
          else throw erreur;
          try { d = await viaRepere(valhalla, signal); }
          catch (e2) {
            if (!/HTTP 400/.test(e2.message) || !valhalla.filters) throw e2;
            sansLimites = true; valhalla = sansFiltre(valhalla);
            d = await viaRepere(valhalla, signal);
          }
        }
        const r = validerReponse(Object.assign({}, d, { source: 'Valhalla RepèreMaps' }), o);
        r.contourne = contourne ? valhalla.exclude_locations.length : 0;
        return avecEtapes(r, etapes);
      } catch (erreur) {
        if (signal && signal.aborted) throw erreur;
        // Serveur indisponible ou trajet hors carte : service public.
      }
    }
    const url = VALHALLA + '?json=' + encodeURIComponent(JSON.stringify(sansExclusions(sansFiltre(valhalla))));
    try {
      // Identifiant demandé par FOSSGIS pour les applications publiques.
      const d = await recuperer(url, { headers: { 'X-Client-Id': 'alix09112000.github.io/repere-ci' } }, signal);
      return avecEtapes(validerReponse(d, o), etapes);
    } catch (erreur) {
      if (signal && signal.aborted) throw erreur;
      if (!repliOSRMPermis(o)) throw erreur;
      const p = [depart].concat(etapes, [arrivee]).map(v => Number(v.lng) + ',' + Number(v.lat)).join(';');
      const u = OSRM_CAR + p + '?overview=full&geometries=geojson&steps=true&alternatives=' + (etapes.length ? 'false' : '3');
      const d = await recuperer(u, {}, signal);
      return avecEtapes(validerReponse(Object.assign({}, d, { source: 'OSRM (secours voiture)' }), o), etapes);
    }
  }

  return Object.freeze({ options, requeteValhalla, couvert, classer, validerReponse, repliOSRMPermis, calculer, fusionnerTroncons, MODES, convertirTransport, decoderPolyline6 });
})();
