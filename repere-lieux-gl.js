/* RepèreMaps — repères dessinés par la carte elle-même (moteur MapLibre).

   Avant : chaque repère était un élément HTML que le navigateur déplaçait un
   par un à chaque image, et que l'on recréait (jusqu'à 200) après chaque
   déplacement, regroupements compris. Mesuré à l'écran d'un PC : la carte
   tombait d'environ 32 à 18 images par seconde, avec des saccades.

   Ici, comme dans Google Maps, les repères sont une couche de la carte :
   la carte graphique les dessine. Les lieux les plus utiles montrent leur
   pictogramme et leur nom, sans jamais se chevaucher ; les autres restent un
   petit point de couleur, et prennent leur nom quand on se rapproche. Plus de
   cercles numérotés : ils cachaient la carte sans rien dire.

   Le moteur Leaflet (secours) garde ses marqueurs habituels. */
(() => {
  'use strict';
  if (typeof window === 'undefined') return;

  const SOURCE = 'repere-lieux';
  /* Les points ont leur propre source : si une police manque (hors ligne, nom
     dans une autre écriture), les noms se taisent mais les points restent. */
  const SOURCE_POINTS = 'repere-lieux-pts';
  const C_POINTS = 'repere-lieux-points';
  const C_ICONES = 'repere-lieux-icones';
  const COUCHES = [C_ICONES, C_POINTS];
  const RATIO = 2;          // images dessinées en double densité (écrans nets)
  const TAILLE = 30;        // diamètre du rond, en pixels CSS
  const PREFIXE = 'repere-poi-';
  const DE_PRES = 17.5;     // zoom MapLibre à partir duquel tout se montre

  /* Image d'un type de lieu : rond coloré, bord blanc, pictogramme blanc.
     Dessinée une fois par type, gardée en mémoire et remise sur la carte
     après chaque changement de style (jour / nuit). */
  const images = new Map();      // nom -> { data, w, h }
  const enCours = new Map();     // nom -> Promise
  function dessiner(nom, couleur, icone) {
    if (images.has(nom)) return Promise.resolve(images.get(nom));
    if (enCours.has(nom)) return enCours.get(nom);
    const px = TAILLE * RATIO, bord = 3 * RATIO, ombre = 2 * RATIO;
    const promesse = new Promise((ok) => {
      const toile = document.createElement('canvas');
      toile.width = px + ombre * 2;
      toile.height = px + ombre * 2;
      const ctx = toile.getContext('2d');
      const cx = toile.width / 2, cy = px / 2 + ombre;
      ctx.beginPath();
      ctx.arc(cx, cy + ombre / 2, px / 2 - 1, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx, cy, px / 2 - 1, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx, cy, px / 2 - 1 - bord, 0, Math.PI * 2);
      ctx.fillStyle = couleur;
      ctx.fill();
      const fin = () => {
        const r = { data: ctx.getImageData(0, 0, toile.width, toile.height), w: toile.width, h: toile.height };
        images.set(nom, r);
        enCours.delete(nom);
        ok(r);
      };
      const svg = (typeof Icones !== 'undefined' && Icones.svg(icone, 16) || '')
        .replace('stroke="currentColor"', 'stroke="#ffffff"');
      if (!svg) { fin(); return; }
      const img = new Image();
      const t = 16 * RATIO;
      img.onload = () => { try { ctx.drawImage(img, cx - t / 2, cy - t / 2, t, t); } catch (e) {} fin(); };
      img.onerror = fin;
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    });
    enCours.set(nom, promesse);
    return promesse;
  }

  function poser(g, nom, r) {
    try {
      if (g.hasImage(nom)) return;
      g.addImage(nom, { width: r.w, height: r.h, data: r.data.data }, { pixelRatio: RATIO });
    } catch (e) { /* style en cours de remplacement : style.load reposera */ }
  }

  /* Apostrophes et tirets typographiques ramenés aux signes simples : une seule
     plage de police à télécharger au lieu de plusieurs. */
  const simple = (t) => String(t || '').replace(/[\u2018\u2019\u02BC]/g, "'").replace(/[\u2010-\u2015]/g, '-')
    .replace(/[\u201C\u201D]/g, '"').replace(/\u0153/g, 'oe').replace(/\u0152/g, 'Oe').replace(/\u2026/g, '...')
    // Une lettre hors de l'alphabet latin réclame une police absente, et son
    // échec effaçait les pictogrammes de tout le quartier : on la simplifie.
    .replace(/[^\u0000-\u024F]/g, (c) => c.normalize('NFKD').replace(/[^\u0000-\u024F]/g, '')).trim();

  const cleLieu = (lat, lng) => Number(lat).toFixed(5) + ',' + Number(lng).toFixed(5);
  /* Types que nos lieux montrent déjà : le fond de carte ne les répète pas. */
  const DOUBLES = ['university', 'school', 'post_office', 'townhall', 'restaurant', 'fast_food', 'cafe', 'bar',
    'supermarket', 'convenience', 'books', 'beauty', 'electronics', 'clothes'];

  class CoucheLieuxGL {
    constructor(options) {
      this.options = Object.assign({ surClic: null }, options);
      this._lieux = [];
      this._donnees = { type: 'FeatureCollection', features: [] };
      this._cache = null;
      this._carte = null;
      this._monter = this._monter.bind(this);
      this._clicLieu = this._clicLieu.bind(this);
      this._survol = () => { if (this._g) this._g.getCanvas().style.cursor = 'pointer'; };
      this._sortie = () => { if (this._g) this._g.getCanvas().style.cursor = ''; };
      this._manquante = (e) => this._imageManquante(e);
    }

    addTo(c) {
      if (c && typeof c.addLayer === 'function' && !c._gl) { c.addLayer(this); return this; }
      if (this._carte === c) return this;
      if (this._carte) this.remove();
      this._carte = c;
      this._g = c._gl;
      this._g.on('style.load', this._monter);
      this._g.on('styleimagemissing', this._manquante);
      this._g.on('click', this._clicLieu);
      COUCHES.forEach((id) => {
        this._g.on('mouseenter', id, this._survol);
        this._g.on('mouseleave', id, this._sortie);
      });
      this._monter();
      return this;
    }

    remove() {
      const g = this._g;
      if (!g) return this;
      g.off('style.load', this._monter);
      g.off('styleimagemissing', this._manquante);
      g.off('click', this._clicLieu);
      COUCHES.forEach((id) => {
        g.off('mouseenter', id, this._survol);
        g.off('mouseleave', id, this._sortie);
      });
      try {
        COUCHES.forEach((id) => { if (g.getLayer(id)) g.removeLayer(id); });
        [SOURCE, SOURCE_POINTS].forEach((id) => { if (g.getSource(id)) g.removeSource(id); });
      } catch (e) { /* style déjà remplacé */ }
      g.getCanvas().style.cursor = '';
      this._carte = null;
      this._g = null;
      return this;
    }

    clearLayers() { return this.setLieux([]); }
    getLayers() { return this._lieux.slice(); }
    nombre() { return this._lieux.length; }

    /* lieux : objets de l'API ; profil(l) -> { icone, couleur } ; priorite(l)
       -> nombre (plus petit = nom affiché en premier quand la place manque). */
    setLieux(lieux, options) {
      const o = Object.assign({ profil: null, priorite: null }, options);
      this._lieux = Array.isArray(lieux) ? lieux.slice() : [];
      const besoins = new Map();
      this._donnees = {
        type: 'FeatureCollection',
        features: this._lieux.map((l, i) => {
          const p = o.profil ? o.profil(l) : { icone: 'map-pin', couleur: '#087F68' };
          const nomImage = PREFIXE + (p.icone || 'map-pin') + '-' + String(p.couleur || '').replace('#', '');
          besoins.set(nomImage, p);
          return {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [Number(l.lng), Number(l.lat)] },
            properties: {
              i, cle: cleLieu(l.lat, l.lng), image: nomImage, couleur: p.couleur || '#087F68',
              nom: simple(l.nom).slice(0, 60),
              discret: !!(typeof ReperePoi !== 'undefined' && ReperePoi.generique && ReperePoi.generique(l)),
              rang: o.priorite ? Number(o.priorite(l, i)) || i : i
            }
          };
        })
      };
      besoins.forEach((p, nomImage) => {
        dessiner(nomImage, p.couleur || '#087F68', p.icone || 'map-pin').then((r) => {
          if (this._g) { poser(this._g, nomImage, r); this._g.triggerRepaint(); }
        });
      });
      const s = this._g && this._g.getSource(SOURCE);
      const pts = this._g && this._g.getSource(SOURCE_POINTS);
      if (pts) pts.setData(this._donnees);
      if (s) s.setData(this._donnees);
      else if (this._g) this._monter();
      this._sansDoubles();
      return this;
    }

    /* Le lieu ouvert porte l'épingle rouge : son pictogramme s'efface dessous. */
    cacher(coord) {
      this._cache = coord ? cleLieu(coord.lat, coord.lng) : null;
      this._filtrer();
    }
    _filtrer() {
      const g = this._g;
      if (!g) return;
      /* Les noms de métier répétés (« Grossiste », « Kiosque ») n'apparaissent que
         de près : dans un marché, ils couvraient la carte de points. */
      const f = ['all', ['any', ['!', ['get', 'discret']], ['>=', ['zoom'], DE_PRES]]];
      if (this._cache) f.push(['!=', ['get', 'cle'], this._cache]);
      try { COUCHES.forEach((id) => { if (g.getLayer(id)) g.setFilter(id, f); }); } catch (e) { /* style en cours */ }
    }
    _sansDoubles() {
      const g = this._g;
      try {
        if (!g || !g.getLayer('pois')) return;
        const v = this._lieux.length ? ['case', ['in', ['get', 'kind'], ['literal', DOUBLES]], 0, 1] : 1;
        ['icon-opacity', 'text-opacity'].forEach((k) => g.setPaintProperty('pois', k, v));
      } catch (e) { /* style en cours */ }
    }

    _imageManquante(e) {
      const nom = e && e.id;
      if (!nom || nom.indexOf(PREFIXE) !== 0 || !images.has(nom)) return;
      poser(this._g, nom, images.get(nom));
    }

    _monter() {
      const g = this._g;
      if (!g) return;
      try {
        images.forEach((r, nom) => poser(g, nom, r));
        if (!g.getSource(SOURCE)) {
          g.addSource(SOURCE, { type: 'geojson', data: this._donnees });
        }
        if (!g.getSource(SOURCE_POINTS)) {
          g.addSource(SOURCE_POINTS, { type: 'geojson', data: this._donnees });
        }
        if (!g.getLayer(C_POINTS)) {
          g.addLayer({
            id: C_POINTS, type: 'circle', source: SOURCE_POINTS, minzoom: 13.5,
            paint: {
              'circle-color': ['get', 'couleur'],
              'circle-radius': ['interpolate', ['linear'], ['zoom'], 13.5, 1.5, 16, 2.8, 18, 4],
              'circle-stroke-width': 1, 'circle-stroke-color': '#ffffff', 'circle-opacity': 0.75
            }
          });
        }
        if (!g.getLayer(C_ICONES)) {
          g.addLayer({
            id: C_ICONES, type: 'symbol', source: SOURCE,
            layout: {
              'icon-image': ['get', 'image'], 'icon-size': 0.86,
              // Pictogramme et nom ensemble, ou rien : le point reste dessous.
              'icon-allow-overlap': false, 'icon-padding': 5,
              'text-field': ['get', 'nom'], 'text-font': ['Noto Sans Medium'],
              'text-size': 12, 'text-max-width': 8.5, 'text-padding': 6,
              'text-variable-anchor': ['top', 'left', 'right'], 'text-radial-offset': 1.25,
              'text-justify': 'auto', 'text-optional': false,
              'symbol-sort-key': ['get', 'rang']
            },
            // De nuit, texte clair et contour sombre, comme les rues.
            paint: document.documentElement.classList.contains('repere-nuit')
              ? { 'text-color': '#E3EAF2', 'text-halo-color': '#1B2735', 'text-halo-width': 1.4 }
              : { 'text-color': '#26393F', 'text-halo-color': '#ffffff', 'text-halo-width': 1.6 }
          });
        }
        this._filtrer();
        this._sansDoubles();
      } catch (e) { /* style pas encore prêt : style.load rappellera */ }
    }

    /* Un doigt n'est pas précis : on cherche dans un carré de 28 px, d'abord un
       pictogramme, sinon le point le plus proche. */
    _clicLieu(e) {
      const g = this._g;
      if (!g || !e || !e.point || typeof this.options.surClic !== 'function') return;
      const r = 14, boite = [[e.point.x - r, e.point.y - r], [e.point.x + r, e.point.y + r]];
      for (const id of COUCHES) {
        if (!g.getLayer(id)) continue;
        const ecart = (f) => { const p = g.project(f.geometry.coordinates); return Math.hypot(p.x - e.point.x, p.y - e.point.y); };
        const f = g.queryRenderedFeatures(boite, { layers: [id] }).sort((x, y) => ecart(x) - ecart(y))[0];
        const l = f && this._lieux[f.properties.i];
        if (l) { this.options.surClic(l); return; }
      }
    }
  }

  window.CoucheLieuxGL = CoucheLieuxGL;
})();
