/* RepèreMaps — repères dessinés par la carte elle-même (moteur MapLibre).

   Avant : chaque repère était un élément HTML que le navigateur déplaçait un
   par un à chaque image, et que l'on recréait (jusqu'à 200) après chaque
   déplacement, regroupements compris. Mesuré à l'écran d'un PC : la carte
   tombait d'environ 32 à 18 images par seconde, avec des saccades.

   Ici, comme dans Google Maps, les repères sont une couche de la carte :
   la carte de la carte graphique les dessine, les regroupe en cercles
   numérotés et fait de la place entre les noms. Un toucher sur un repère
   ouvre sa fiche ; sur un cercle, la carte se rapproche.

   Le moteur Leaflet (secours) garde ses marqueurs habituels. */
(() => {
  'use strict';
  if (typeof window === 'undefined') return;

  const SOURCE = 'repere-lieux';
  const C_GRAPPES = 'repere-lieux-grappes';
  const C_NOMBRES = 'repere-lieux-nombres';
  const C_ICONES = 'repere-lieux-icones';
  const C_NOMS = 'repere-lieux-noms';
  const RATIO = 2;          // images dessinées en double densité (écrans nets)
  const TAILLE = 30;        // diamètre du rond, en pixels CSS
  const PREFIXE = 'repere-poi-';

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

  class CoucheLieuxGL {
    constructor(options) {
      this.options = Object.assign({ surClic: null }, options);
      this._lieux = [];
      this._donnees = { type: 'FeatureCollection', features: [] };
      this._carte = null;
      this._monter = this._monter.bind(this);
      this._clicLieu = this._clicLieu.bind(this);
      this._clicGrappe = this._clicGrappe.bind(this);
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
      [C_ICONES, C_NOMS].forEach((id) => {
        this._g.on('click', id, this._clicLieu);
        this._g.on('mouseenter', id, this._survol);
        this._g.on('mouseleave', id, this._sortie);
      });
      [C_GRAPPES, C_NOMBRES].forEach((id) => {
        this._g.on('click', id, this._clicGrappe);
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
      [C_ICONES, C_NOMS].forEach((id) => {
        g.off('click', id, this._clicLieu);
        g.off('mouseenter', id, this._survol);
        g.off('mouseleave', id, this._sortie);
      });
      [C_GRAPPES, C_NOMBRES].forEach((id) => {
        g.off('click', id, this._clicGrappe);
        g.off('mouseenter', id, this._survol);
        g.off('mouseleave', id, this._sortie);
      });
      try {
        [C_NOMS, C_ICONES, C_NOMBRES, C_GRAPPES].forEach((id) => { if (g.getLayer(id)) g.removeLayer(id); });
        if (g.getSource(SOURCE)) g.removeSource(SOURCE);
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
              i, image: nomImage,
              nom: String(l.nom || '').slice(0, 60),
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
      if (s) s.setData(this._donnees);
      else if (this._g) this._monter();
      return this;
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
          g.addSource(SOURCE, {
            type: 'geojson', data: this._donnees,
            cluster: true, clusterMaxZoom: 17, clusterRadius: 48
          });
        }
        if (!g.getLayer(C_GRAPPES)) {
          g.addLayer({
            id: C_GRAPPES, type: 'circle', source: SOURCE, filter: ['has', 'point_count'],
            paint: {
              'circle-color': '#0F766E',
              'circle-radius': ['step', ['get', 'point_count'], 17, 10, 20, 50, 24],
              'circle-stroke-width': 3, 'circle-stroke-color': '#ffffff', 'circle-opacity': 0.95
            }
          });
        }
        if (!g.getLayer(C_NOMBRES)) {
          g.addLayer({
            id: C_NOMBRES, type: 'symbol', source: SOURCE, filter: ['has', 'point_count'],
            layout: {
              'text-field': ['get', 'point_count_abbreviated'],
              'text-font': ['Noto Sans Medium'], 'text-size': 13,
              'text-allow-overlap': true, 'text-ignore-placement': true
            },
            paint: { 'text-color': '#ffffff' }
          });
        }
        if (!g.getLayer(C_ICONES)) {
          g.addLayer({
            id: C_ICONES, type: 'symbol', source: SOURCE, filter: ['!', ['has', 'point_count']],
            layout: {
              'icon-image': ['get', 'image'], 'icon-size': 1,
              'icon-allow-overlap': true, 'icon-ignore-placement': false,
              'symbol-sort-key': ['get', 'rang']
            }
          });
        }
        if (!g.getLayer(C_NOMS)) {
          g.addLayer({
            id: C_NOMS, type: 'symbol', source: SOURCE, minzoom: 16,
            filter: ['all', ['!', ['has', 'point_count']], ['!=', ['get', 'nom'], '']],
            layout: {
              'text-field': ['get', 'nom'], 'text-font': ['Noto Sans Medium'],
              'text-size': 12, 'text-max-width': 9, 'text-anchor': 'top',
              'text-offset': [0, 1.25], 'text-optional': true,
              'symbol-sort-key': ['get', 'rang']
            },
            paint: { 'text-color': '#16352e', 'text-halo-color': '#ffffff', 'text-halo-width': 1.6 }
          });
        }
      } catch (e) { /* style pas encore prêt : style.load rappellera */ }
    }

    _clicLieu(e) {
      const f = e && e.features && e.features[0];
      if (!f) return;
      const l = this._lieux[f.properties.i];
      if (l && typeof this.options.surClic === 'function') this.options.surClic(l);
    }

    _clicGrappe(e) {
      const f = e && e.features && e.features[0];
      const g = this._g;
      if (!f || !g) return;
      const s = g.getSource(SOURCE);
      const centre = f.geometry.coordinates;
      const p = s.getClusterExpansionZoom(f.properties.cluster_id);
      const aller = (z) => g.easeTo({ center: centre, zoom: Math.min(19, z + 0.3), duration: 450 });
      // MapLibre 3+ : promesse ; versions plus anciennes : rappel.
      if (p && typeof p.then === 'function') p.then(aller).catch(() => {});
    }
  }

  window.CoucheLieuxGL = CoucheLieuxGL;
})();
