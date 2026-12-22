/* Mode simulation de trajet.

   Pour tester le guidage sans être sur place (depuis le Canada, ou pour une
   démonstration) : une fausse position part d'un point choisi en Côte
   d'Ivoire et avance le long du trajet à la vitesse prévue.

   Activé par ?simulation=1 (mémorisé ; ?simulation=0 pour arrêter).
   - Un bandeau « SIMULATION » reste affiché tant que le mode est actif.
   - Rien de ce qui enregistre une position n'est envoyé à l'API : création
     de repère, signalement, partage de trajet, contributions. Seules les
     lectures (recherche, trajet, feux) partent, comme pour un visiteur.
   Le reste de l'application ne sait pas qu'elle est simulée : elle reçoit
   les positions comme celles d'un GPS, par navigator.geolocation. */
(function () {
  'use strict';

  let actif = false;
  try {
    const q = new URLSearchParams(location.search).get('simulation');
    if (q === '1' || q === '0') localStorage.setItem('repere-simulation', q);
    actif = localStorage.getItem('repere-simulation') === '1';
  } catch (e) { return; }
  if (!actif || typeof Nav === 'undefined' || typeof map === 'undefined') return;

  // Point de départ par défaut : le Plateau, à Abidjan, sur la terre ferme.
  const DEPART_DEFAUT = { lat: 5.3235, lng: -4.0195 };
  const PAS_MS = 1000;
  let depart = DEPART_DEFAUT;
  try {
    const d = JSON.parse(localStorage.getItem('repere-simulation-depart') || 'null');
    if (d && Number.isFinite(d.lat) && Number.isFinite(d.lng)) depart = d;
  } catch (e) { /* départ par défaut */ }
  let position = { lat: depart.lat, lng: depart.lng };
  let facteur = 1;
  const veilles = new Map();
  let numero = 0;

  /* ─── Géométrie locale (mètres) ─── */
  const K = 111320;
  function vers(a, o) { const c = Math.cos(o.lat * Math.PI / 180); return { x: (a.lng - o.lng) * K * c, y: (a.lat - o.lat) * K }; }
  function depuis(p, o) { const c = Math.cos(o.lat * Math.PI / 180); return { lat: o.lat + p.y / K, lng: o.lng + p.x / (K * c) }; }
  function cap(a, b) {
    const o = vers(b, a);
    return (Math.atan2(o.x, o.y) * 180 / Math.PI + 360) % 360;
  }

  /* Avance de `metres` sur la ligne depuis le point du tracé le plus proche
     de la position actuelle. Renvoie la nouvelle position et son cap. */
  function avancerSurLigne(ligne, pos, metres) {
    const pts = ligne.map((q) => ({ lat: q[0], lng: q[1] }));
    const o = pts[0];
    const P = vers(pos, o);
    let meilleur = { d: Infinity, i: 1, t: 0 };
    for (let i = 1; i < pts.length; i++) {
      const A = vers(pts[i - 1], o), B = vers(pts[i], o);
      const dx = B.x - A.x, dy = B.y - A.y, l2 = dx * dx + dy * dy;
      const t = l2 ? Math.max(0, Math.min(1, ((P.x - A.x) * dx + (P.y - A.y) * dy) / l2)) : 0;
      const d = Math.hypot(P.x - (A.x + t * dx), P.y - (A.y + t * dy));
      if (d < meilleur.d) meilleur = { d, i, t };
    }
    let i = meilleur.i;
    let A = vers(pts[i - 1], o), B = vers(pts[i], o);
    let cur = { x: A.x + meilleur.t * (B.x - A.x), y: A.y + meilleur.t * (B.y - A.y) };
    let reste = metres;
    while (reste > 0) {
      const seg = Math.hypot(B.x - cur.x, B.y - cur.y);
      if (seg >= reste) {
        const k = seg ? reste / seg : 0;
        cur = { x: cur.x + (B.x - cur.x) * k, y: cur.y + (B.y - cur.y) * k };
        reste = 0;
      } else {
        reste -= seg;
        cur = B;
        if (i >= pts.length - 1) return { pos: depuis(cur, o), cap: cap(pts[i - 1], pts[i]), fini: true };
        i++;
        A = vers(pts[i - 1], o); B = vers(pts[i], o);
      }
    }
    return { pos: depuis(cur, o), cap: cap(pts[i - 1], pts[i]), fini: false };
  }

  function coordonnees(capDeg, vitesse) {
    return {
      coords: { latitude: position.lat, longitude: position.lng, accuracy: 5, altitude: null,
        altitudeAccuracy: null, heading: Number.isFinite(capDeg) ? capDeg : null, speed: vitesse || 0 },
      timestamp: Date.now()
    };
  }

  function tic(id) {
    const v = veilles.get(id);
    if (!v) return;
    const r = Nav.route;
    let capDeg = null, vitesse = 0;
    // Transports : la liste reste à l'écran, mais on avance quand même.
    const allure = !Nav.actif && typeof TrajetTC !== 'undefined' ? TrajetTC.allureSimulee() : 0;
    if ((Nav.actif || allure) && r && Array.isArray(r.ligne) && r.ligne.length >= 2) {
      vitesse = (allure || (r.duree > 0 && r.distance > 0 ? r.distance / r.duree : 8)) * facteur;
      const s = avancerSurLigne(r.ligne, position, vitesse * PAS_MS / 1000);
      position = s.pos;
      capDeg = s.cap;
    }
    v.succes(coordonnees(capDeg, vitesse));
  }

  const fausseGeo = {
    getCurrentPosition(succes) { setTimeout(() => succes(coordonnees(null, 0)), 50); },
    watchPosition(succes) {
      const id = ++numero;
      veilles.set(id, { succes, minuteur: setInterval(() => tic(id), PAS_MS) });
      setTimeout(() => tic(id), 50);
      return id;
    },
    clearWatch(id) {
      const v = veilles.get(id);
      if (v) clearInterval(v.minuteur);
      veilles.delete(id);
    }
  };
  try {
    Object.defineProperty(navigator, 'geolocation', { value: fausseGeo, configurable: true });
  } catch (e) { return; }

  /* Aucune écriture avec une position inventée. */
  const BLOQUES = ['signaler', 'suiviCreer', 'suiviMettreAJour', 'confirmer', 'infirmer',
    'geocoder', 'apprendre', 'apport', 'syncLieux'];
  if (typeof Api !== 'undefined') {
    BLOQUES.forEach((nom) => {
      if (typeof Api[nom] !== 'function') return;
      Api[nom] = () => Promise.reject(new Error('Mode simulation : rien n’est enregistré avec une position simulée.'));
    });
  }

  /* ─── Bandeau ─── */
  document.documentElement.classList.add('repere-simulation');
  const bandeau = document.createElement('div');
  bandeau.className = 'repere-simu';
  bandeau.setAttribute('role', 'status');
  const titre = document.createElement('strong');
  // Le numéro de version dit d'un coup d'œil quelle version on teste.
  titre.textContent = 'SIMULATION · v' + (window.REPERE_VERSION || '?');
  const ici = document.createElement('button');
  ici.type = 'button';
  ici.id = 'simuDepart';
  ici.textContent = 'Départ ici';
  ici.title = 'Placer le départ au centre de la carte';
  const vit = document.createElement('button');
  vit.type = 'button';
  vit.id = 'simuVitesse';
  vit.textContent = '×1';
  vit.title = 'Vitesse de la simulation';
  const fin = document.createElement('button');
  fin.type = 'button';
  fin.id = 'simuQuitter';
  fin.textContent = 'Quitter';
  bandeau.append(titre, ici, vit, fin);
  document.body.appendChild(bandeau);

  function placerDepart(p) {
    position = { lat: p.lat, lng: p.lng };
    depart = { lat: p.lat, lng: p.lng };
    try { localStorage.setItem('repere-simulation-depart', JSON.stringify(depart)); } catch (e) { /* rien */ }
    if (typeof Geo !== 'undefined') Geo.derniere = { lat: p.lat, lng: p.lng, precision: 5 };
    if (typeof marqueurMoi !== 'undefined' && typeof carre === 'function') {
      if (marqueurMoi) map.removeLayer(marqueurMoi);
      marqueurMoi = L.marker([p.lat, p.lng], { icon: carre(15, '#0F766E', true) }).addTo(map);
    }
  }
  ici.addEventListener('click', () => {
    if (Nav.actif) { if (typeof toast === 'function') toast('Termine le guidage avant de changer le départ.'); return; }
    const c = map.getCenter();
    if (typeof dansZoneCouverte === 'function' && !dansZoneCouverte(c.lat, c.lng)) {
      if (typeof toast === 'function') toast('Placez le centre de la carte dans un des 16 pays couverts.');
      return;
    }
    placerDepart(c);
    if (typeof toast === 'function') toast('Départ de la simulation placé ici.');
  });
  vit.addEventListener('click', () => {
    facteur = facteur === 1 ? 2 : facteur === 2 ? 4 : 1;
    vit.textContent = '×' + facteur;
  });
  fin.addEventListener('click', () => {
    try { localStorage.setItem('repere-simulation', '0'); } catch (e) { /* rien */ }
    const u = new URL(location.href);
    u.searchParams.delete('simulation');
    location.replace(u.toString());
  });

  /* Diagnostic pour les essais : si le fond de carte reste vide (aucune rue
     dessinée) plus de 6 s alors que le style est chargé, le bandeau le dit,
     avec les détails dans la console. Une capture d'écran suffit alors pour
     savoir ce qui se passe sur le téléphone. */
  let videDepuis = 0;
  setInterval(() => {
    if (!map.estMapLibre || !map.getMaplibreMap) return;
    const g = map.getMaplibreMap();
    let n = -1;
    try {
      const ids = g.getStyle().layers.filter((l) => l.source && !/^repere-/.test(l.source)).map((l) => l.id);
      n = ids.length ? g.queryRenderedFeatures({ layers: ids }).length : 0;
    } catch (e) { n = -1; }
    if (n === 0 && g.isStyleLoaded()) videDepuis = videDepuis || Date.now(); else videDepuis = 0;
    const vide = videDepuis && Date.now() - videDepuis > 6000;
    titre.textContent = 'SIMULATION · v' + (window.REPERE_VERSION || '?') + (vide ? ' · carte vide' : '');
    bandeau.classList.toggle('repere-simu-alerte', !!vide);
    if (vide) {
      console.warn('[RepèreMaps] fond vide', JSON.stringify({ zoom: g.getZoom(), tuilesChargees: g.areTilesLoaded(),
        sources: Object.keys(g.getStyle().sources), largeur: g.getCanvas().width, hauteur: g.getCanvas().height }));
    }
  }, 3000);

  window.RepereSimulation = {
    actif: true,
    position: () => ({ lat: position.lat, lng: position.lng }),
    placerDepart,
    vitesse: (f) => { facteur = f; vit.textContent = '×' + f; }
  };
  // Point de départ connu d'emblée : un trajet peut se calculer tout de suite.
  placerDepart(depart);
  map.setView([depart.lat, depart.lng], 15);
})();
