/* Moteur de carte MapLibre (moteur par défaut depuis la v48).

   L'application a été écrite pour Leaflet. Ce fichier imite la petite partie
   de Leaflet qu'elle utilise (carte, marqueurs, traits, groupes, regroupement,
   bulles) en la faisant dessiner par MapLibre : la carte peut ainsi tourner
   pendant le guidage, comme une appli de navigation.

   ?moteur=leaflet revient à l'ancien moteur (mémorisé ; ?moteur=maplibre le
   rétablit). Sans WebGL, Leaflet reste le moteur. */
(function () {
  'use strict';

  let choix = null;
  try {
    choix = new URLSearchParams(location.search).get('moteur');
    if (choix === 'maplibre' || choix === 'leaflet') localStorage.setItem('repere-moteur', choix);
    else choix = localStorage.getItem('repere-moteur');
  } catch (e) { /* stockage indisponible : réglage par défaut */ }

  function webgl() {
    try {
      const c = document.createElement('canvas');
      return !!(c.getContext('webgl2') || c.getContext('webgl'));
    } catch (e) { return false; }
  }

  window.MOTEUR_CARTE = 'leaflet';
  // Moteur par défaut depuis la v48 ; ?moteur=leaflet garde l'ancien (mémorisé).
  if (choix === 'leaflet' || !window.maplibregl || !webgl()) return;
  window.MOTEUR_CARTE = 'maplibre';
  document.documentElement.classList.add('moteur-maplibre');

  // MapLibre dessine en tuiles de 512 px, Leaflet en 256 : même échelle à un
  // niveau de zoom d'écart. L'application garde ses niveaux Leaflet.
  const mz = (z) => z - 1;
  const lz = (z) => z + 1;
  const STYLE_VIDE = { version: 8, sources: {}, layers: [] };

  /* ─── Positions ─────────────────────────────────────────────── */
  class LatLng {
    constructor(lat, lng) { this.lat = +lat; this.lng = +lng; }
    distanceTo(o) { return distance(this, ll(o)); }
    equals(o) { const q = ll(o); return !!q && Math.abs(q.lat - this.lat) < 1e-9 && Math.abs(q.lng - this.lng) < 1e-9; }
  }
  function ll(a, b) {
    if (typeof a === 'number' && b !== undefined) return new LatLng(a, b);
    if (a instanceof LatLng) return a;
    if (Array.isArray(a)) return new LatLng(a[0], a[1]);
    if (a && typeof a === 'object') return new LatLng(a.lat, a.lng !== undefined ? a.lng : a.lon);
    return null;
  }
  function distance(a, b) {
    const R = 6371000, r = Math.PI / 180;
    const dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  const pt = (v) => (Array.isArray(v) ? { x: v[0], y: v[1] } : v && typeof v === 'object' ? { x: v.x, y: v.y } : null);

  class Bounds {
    constructor(pts) {
      this._sw = null; this._ne = null;
      if (pts instanceof Bounds) this.extend(pts);
      else (pts || []).forEach((p) => this.extend(p));
    }
    extend(p) {
      if (p instanceof Bounds) { if (p._sw) { this.extend(p._sw); this.extend(p._ne); } return this; }
      const q = ll(p);
      if (!q || !isFinite(q.lat) || !isFinite(q.lng)) return this;
      if (!this._sw) { this._sw = new LatLng(q.lat, q.lng); this._ne = new LatLng(q.lat, q.lng); }
      else {
        this._sw.lat = Math.min(this._sw.lat, q.lat); this._sw.lng = Math.min(this._sw.lng, q.lng);
        this._ne.lat = Math.max(this._ne.lat, q.lat); this._ne.lng = Math.max(this._ne.lng, q.lng);
      }
      return this;
    }
    isValid() { return !!this._sw; }
    getSouthWest() { return this._sw; }
    getNorthEast() { return this._ne; }
    getNorthWest() { return new LatLng(this._ne.lat, this._sw.lng); }
    getSouthEast() { return new LatLng(this._sw.lat, this._ne.lng); }
    getSouth() { return this._sw.lat; } getNorth() { return this._ne.lat; }
    getWest() { return this._sw.lng; } getEast() { return this._ne.lng; }
    getCenter() { return new LatLng((this._sw.lat + this._ne.lat) / 2, (this._sw.lng + this._ne.lng) / 2); }
    contains(p) {
      const q = ll(p);
      return !!q && this.isValid() && q.lat >= this._sw.lat && q.lat <= this._ne.lat &&
        q.lng >= this._sw.lng && q.lng <= this._ne.lng;
    }
    pad(r) {
      const dl = (this._ne.lat - this._sw.lat) * r, dg = (this._ne.lng - this._sw.lng) * r;
      return new Bounds([[this._sw.lat - dl, this._sw.lng - dg], [this._ne.lat + dl, this._ne.lng + dg]]);
    }
  }

  /* ─── Événements ────────────────────────────────────────────── */
  class Evented {
    on(types, fn) {
      if (!this._ev) this._ev = {};
      String(types).split(/\s+/).filter(Boolean).forEach((t) => { (this._ev[t] = this._ev[t] || []).push(fn); });
      return this;
    }
    off(types, fn) {
      if (!this._ev) return this;
      String(types).split(/\s+/).filter(Boolean).forEach((t) => {
        if (!fn) delete this._ev[t];
        else if (this._ev[t]) this._ev[t] = this._ev[t].filter((f) => f !== fn);
      });
      return this;
    }
    fire(t, data) {
      const liste = this._ev && this._ev[t];
      if (!liste) return this;
      const e = Object.assign({ type: t, target: this }, data || {});
      liste.slice().forEach((f) => f.call(this, e));
      return this;
    }
    listens(t) { return !!(this._ev && this._ev[t] && this._ev[t].length); }
  }

  /* ─── Mention des sources (ODbL) ────────────────────────────── */
  class Attribution {
    constructor(carte, visible) {
      this._t = new Map();
      this._el = document.createElement('div');
      this._el.className = 'leaflet-control-attribution repere-attribution';
      if (!visible) this._el.hidden = true;
      carte._conteneur.appendChild(this._el);
    }
    setPrefix() { return this; }
    addAttribution(t) { if (t) { this._t.set(t, (this._t.get(t) || 0) + 1); this._maj(); } return this; }
    removeAttribution(t) {
      const n = (this._t.get(t) || 0) - 1;
      if (n > 0) this._t.set(t, n); else this._t.delete(t);
      this._maj();
      return this;
    }
    // Les mentions sont des constantes de l'application, jamais un texte saisi.
    _maj() { this._el.innerHTML = Array.from(this._t.keys()).join(' · '); }
  }

  /* ─── Carte ─────────────────────────────────────────────────── */
  const RELAIS = ['click', 'dblclick', 'contextmenu', 'mousedown', 'mouseup', 'touchstart', 'touchend',
    'dragstart', 'drag', 'dragend', 'movestart', 'move', 'moveend', 'zoomstart', 'zoom', 'zoomend',
    'rotate', 'rotateend', 'pitchend'];

  class Carte extends Evented {
    constructor(id, o) {
      super();
      o = o || {};
      this.options = o;
      this._conteneur = typeof id === 'string' ? document.getElementById(id) : id;
      this._conteneur.classList.add('repere-maplibre');
      const fixe = o.dragging === false;
      this._gl = new maplibregl.Map({
        container: this._conteneur, style: STYLE_VIDE,
        center: [-4.0083, 5.3364], zoom: 13,
        maxZoom: mz(o.maxZoom || 20), minZoom: Math.max(0, mz(o.minZoom || 1)),
        attributionControl: false, interactive: !fixe, fadeDuration: 0,
        dragRotate: true, touchPitch: true, pitchWithRotate: true, maxPitch: 65,
        // Sur un téléphone lent, une tuile annulée en plein chargement laisse un
        // trou : on la laisse finir, même si le zoom a changé entre-temps.
        cancelPendingTileRequestsWhileZooming: false,
        // Tuiles, polices et icônes passent par la réserve du téléphone.
        transformRequest: (url) => (typeof CarteHorsLigne === 'undefined' ? undefined : CarteHorsLigne.versProtocole(url))
      });
      this._couchesGL = [];
      this._popupOuvert = null;
      this.attributionControl = new Attribution(this, o.attributionControl !== false);
      // Un changement de style efface tout ce qu'on y a posé : on le remonte.
      this._gl.on('style.load', () => {
        const rasters = this._couchesGL.filter((c) => c instanceof TuileImage);
        rasters.concat(this._couchesGL.filter((c) => !(c instanceof TuileImage))).forEach((c) => c._monter());
        if (this._relief) this._monterRelief();
      });
      /* Le téléphone peut reprendre la mémoire graphique (autre appli lourde, retour
         d'arrière-plan). MapLibre repart, mais les tuiles déjà chargées sont
         perdues : sans recharger le style, le fond reste vide. */
      this._gl.on('webglcontextlost', () => this._surveillerPerte());
      this._gl.on('webglcontextrestored', () => {
        clearTimeout(this._perte); this._perte = null;
        const b = document.getElementById('repereCarteFigee'); if (b) b.remove();
        this._gl.setStyle(this._styleFond || STYLE_VIDE, { diff: false });
      });
      RELAIS.forEach((t) => this._gl.on(t, (e) => {
        if (!this.listens(t)) return;
        const d = { originalEvent: e && e.originalEvent };
        if (e && e.lngLat) d.latlng = new LatLng(e.lngLat.lat, e.lngLat.lng);
        if (e && e.point) d.containerPoint = { x: e.point.x, y: e.point.y };
        this.fire(t, d);
      }));
    }
    get estMapLibre() { return true; }

    /* Mémoire graphique pas rendue après 4 s à l'écran : relancer la page si la
       personne ne fait rien d'autre, sinon le lui proposer (trajet, formulaire). */
    _surveillerPerte() {
      clearTimeout(this._perte);
      this._perte = setTimeout(() => {
        if (document.hidden) { this._surveillerPerte(); return; }
        const occupe = !document.querySelector('#scrCarte.on') || !!document.querySelector('dialog[open]')
          || (typeof Nav !== 'undefined' && (Nav.actif || !!Nav.route));
        let recent = true;
        try {
          recent = Date.now() - (Number(sessionStorage.getItem('repere-carte-figee')) || 0) < 120000;
          if (!occupe && !recent) sessionStorage.setItem('repere-carte-figee', String(Date.now()));
        } catch (e) { /* stockage indisponible : on propose seulement */ }
        if (!occupe && !recent) { location.reload(); return; }
        if (document.getElementById('repereCarteFigee')) return;
        const b = document.createElement('div');
        b.id = 'repereCarteFigee'; b.className = 'repere-maj'; b.setAttribute('role', 'alert');
        const s = document.createElement('span'); s.textContent = 'La carte s’est figée';
        const r = document.createElement('button'); r.type = 'button'; r.textContent = 'Relancer';
        r.addEventListener('click', () => location.reload());
        b.append(s, r); document.body.appendChild(b);
      }, 4000);
    }
    getMaplibreMap() { return this._gl; }
    getContainer() { return this._conteneur; }

    setView(c, z, o) {
      const p = ll(c);
      const opts = { center: [p.lng, p.lat] };
      if (z !== undefined && z !== null) opts.zoom = mz(z);
      if (o && o.animate) this._gl.easeTo(Object.assign(opts, { duration: 350 }));
      else this._gl.jumpTo(opts);
      return this;
    }
    flyTo(c, z) { const p = ll(c); this._gl.flyTo({ center: [p.lng, p.lat], zoom: z === undefined ? undefined : mz(z) }); return this; }
    panTo(c, o) {
      const p = ll(c);
      this._gl.easeTo({ center: [p.lng, p.lat], duration: o && o.duration ? o.duration * 1000 : 300 });
      return this;
    }
    getCenter() { const c = this._gl.getCenter(); return new LatLng(c.lat, c.lng); }
    getZoom() { return lz(this._gl.getZoom()); }
    getMaxZoom() { return lz(this._gl.getMaxZoom()); }
    setZoom(z) { this._gl.easeTo({ zoom: mz(z) }); return this; }
    zoomIn(d) { return this.setZoom(this.getZoom() + (d || 1)); }
    zoomOut(d) { return this.setZoom(this.getZoom() - (d || 1)); }
    getBounds() {
      const b = this._gl.getBounds();
      return new Bounds([[b.getSouth(), b.getWest()], [b.getNorth(), b.getEast()]]);
    }
    fitBounds(b, o) {
      b = b instanceof Bounds ? b : new Bounds(b);
      if (!b.isValid()) return this;
      o = o || {};
      const p0 = o.padding ? pt(o.padding) : { x: 0, y: 0 };
      const tl = o.paddingTopLeft ? pt(o.paddingTopLeft) : p0;
      const br = o.paddingBottomRight ? pt(o.paddingBottomRight) : p0;
      const w = this._conteneur.clientWidth, h = this._conteneur.clientHeight;
      // Des marges plus grandes que l'écran bloqueraient MapLibre : on les réduit.
      const kx = tl.x + br.x > w - 40 ? (w - 40) / (tl.x + br.x) : 1;
      const ky = tl.y + br.y > h - 40 ? (h - 40) / (tl.y + br.y) : 1;
      const sw = b.getSouthWest(), ne = b.getNorthEast();
      this._gl.fitBounds([[sw.lng, sw.lat], [ne.lng, ne.lat]], {
        padding: { left: tl.x * kx, top: tl.y * ky, right: br.x * kx, bottom: br.y * ky },
        maxZoom: o.maxZoom !== undefined ? mz(o.maxZoom) : 21,        // « undefined » donnerait NaN
        duration: o.animate === false ? 0 : 450, bearing: 0, pitch: 0
      });
      return this;
    }
    distance(a, b) { return distance(ll(a), ll(b)); }
    latLngToContainerPoint(p) { const q = ll(p); const r = this._gl.project([q.lng, q.lat]); return { x: r.x, y: r.y }; }
    containerPointToLatLng(p) { const q = pt(p); const r = this._gl.unproject([q.x, q.y]); return new LatLng(r.lat, r.lng); }
    hasLayer(l) { return !!l && l._carte === this; }
    addLayer(l) { l.addTo(this); return this; }
    removeLayer(l) { if (l && l._carte === this) l.remove(); return this; }
    closePopup() {
      if (this._popupOuvert) { const p = this._popupOuvert; this._popupOuvert = null; p.remove(); }
      return this;
    }
    invalidateSize() { this._gl.resize(); return this; }

    /* Propres à MapLibre : vue de guidage tournée et inclinée. */
    getBearing() { return this._gl.getBearing(); }
    /* Vue de guidage : centrée sur la position, tournée dans le sens de
       marche. `vue.ancre` : hauteur (en pixels) où doit se tenir la flèche,
       en général juste au-dessus de la barre du bas. */
    vueGuidage(p, cap, vue) {
      const h = this._conteneur.clientHeight || 600;
      const zoom = vue && Number.isFinite(vue.zoom) ? vue.zoom : 17;
      const pitch = vue && Number.isFinite(vue.pitch) ? vue.pitch : 0;
      const ancre = vue && Number.isFinite(vue.ancre) ? vue.ancre : h * 0.78;
      // MapLibre place le centre au milieu de la zone non masquée : une marge
      // haute de 2 × ancre − hauteur met la position à la hauteur voulue.
      const haut = Math.max(0, Math.min(h - 40, Math.round(2 * ancre - h)));
      const o = { center: [p.lng, p.lat], zoom: mz(zoom), pitch: pitch, duration: 900,
        easing: (t) => t, padding: { top: haut, bottom: 0, left: 0, right: 0 } };
      if (Number.isFinite(cap)) o.bearing = cap;
      this._gl.easeTo(o);
      return this;
    }
    /* Vue 3D : nos propres bâtiments en relief (même style que la carte),
       carte inclinée. Remise en place après chaque changement de style. */
    vue3D(oui) {
      this._relief = !!oui;
      this._monterRelief();
      this._gl.easeTo(oui ? { pitch: 55, zoom: Math.max(this._gl.getZoom(), 15.5), duration: 700 }
        : { pitch: 0, bearing: 0, duration: 600 });
      return this;
    }
    _monterRelief() {
      const g = this._gl, id = 'repere-batiments-3d';
      try {
        if (!this._relief) { if (g.getLayer(id)) g.removeLayer(id); return; }
        if (g.getLayer(id)) return;
        const src = g.getSource('protomaps') ? ['protomaps', 'buildings', ['coalesce', ['get', 'height'], 6]]
          : g.getSource('openmaptiles') ? ['openmaptiles', 'building', ['coalesce', ['get', 'render_height'], 6]] : null;
        if (!src) return;
        // Sous tous les noms : posés plus haut, les murs coupaient « Pharmacie… » en deux.
        const premierNom = g.getStyle().layers.find((l) => l.type === 'symbol');
        const nuit = document.documentElement.classList.contains('repere-nuit');
        // Lumière douce : celle d'origine rendait les façades presque noires.
        g.setLight({ anchor: 'map', position: [1.3, 215, 35], color: '#ffffff', intensity: nuit ? 0.22 : 0.24 });
        g.addLayer({ id, type: 'fill-extrusion', source: src[0], 'source-layer': src[1], minzoom: 15,
          paint: {
            'fill-extrusion-color': ['interpolate', ['linear'], src[2]].concat(nuit ? [0, '#45525F', 30, '#526170', 100, '#637384'] : [0, '#F3EEE1', 30, '#EAE3D2', 100, '#DDD5C1']),
            // Ils montent du sol en se rapprochant : de loin, des milliers de petits blocs brouillaient la carte.
            'fill-extrusion-opacity': ['interpolate', ['linear'], ['zoom'], 15, 0, 15.6, 0.9],
            'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 15, 0, 16.2, src[2]], 'fill-extrusion-base': 0,
            'fill-extrusion-vertical-gradient': false
          } }, premierNom ? premierNom.id : undefined);
      } catch (e) { /* style pas prêt : « style.load » le remontera */ }
    }
    /* Tout le trajet d'un coup, nord en haut. La marge laissée par la vue de
       guidage est retirée d'abord : elle s'ajouterait à celle du cadrage. */
    vueEnsemble(points, marges) {
      const b = new maplibregl.LngLatBounds();
      points.forEach((p) => b.extend([p[1], p[0]]));
      this._gl.stop();
      this._gl.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
      this._gl.fitBounds(b, { padding: marges, bearing: 0, pitch: 0, maxZoom: 16, duration: 600 });
      return this;
    }
    vueNormale() {
      this._gl.easeTo({ bearing: 0, pitch: 0, padding: { top: 0, bottom: 0, left: 0, right: 0 }, duration: 500 });
      return this;
    }
  }

  /* ─── Couches ───────────────────────────────────────────────── */
  class Couche extends Evented {
    addTo(cible) {
      if (cible instanceof Groupe) { cible.addLayer(this); return this; }
      if (this._carte === cible) return this;
      if (this._carte) this.remove();
      this._carte = cible;
      this._ajouter(cible);
      const a = this.getAttribution && this.getAttribution();
      if (a) { this._mention = a; cible.attributionControl.addAttribution(a); }
      this.fire('add');
      return this;
    }
    remove() {
      const c = this._carte;
      if (!c) return this;
      this._retirer(c);
      if (this._mention) { c.attributionControl.removeAttribution(this._mention); this._mention = null; }
      this._carte = null;
      this.fire('remove');
      return this;
    }
    _ajouter() {} _retirer() {}
  }

  class Groupe extends Couche {
    constructor(couches) { super(); this._couches = new Set(); (couches || []).forEach((l) => this.addLayer(l)); }
    addLayer(l) { this._couches.add(l); l._groupe = this; if (this._carte) l.addTo(this._carte); return this; }
    removeLayer(l) { this._couches.delete(l); if (l._carte) l.remove(); l._groupe = null; return this; }
    clearLayers() { Array.from(this._couches).forEach((l) => this.removeLayer(l)); return this; }
    hasLayer(l) { return this._couches.has(l); }
    eachLayer(fn, ctx) { this._couches.forEach((l) => fn.call(ctx, l)); return this; }
    getLayers() { return Array.from(this._couches); }
    getBounds() {
      const b = new Bounds();
      this._couches.forEach((l) => { if (l.getLatLng) b.extend(l.getLatLng()); else if (l.getBounds) b.extend(l.getBounds()); });
      return b;
    }
    _ajouter(c) { this._couches.forEach((l) => l.addTo(c)); }
    _retirer() { this._couches.forEach((l) => l.remove()); }
  }

  /* Pictogramme HTML (équivalent L.divIcon). */
  class DivIcon { constructor(o) { this.options = Object.assign({}, o); } }
  const ICONE_DEFAUT = new DivIcon({
    className: 'repere-ml-defaut', iconSize: [18, 18],
    html: '<span style="display:block;width:18px;height:18px;border-radius:50%;background:#0F766E;border:3px solid #fff;box-sizing:border-box"></span>'
  });

  class Marqueur extends Couche {
    constructor(p, o) {
      super();
      this._ll = ll(p);
      this.options = Object.assign({}, o);
      this._icone = this.options.icon || ICONE_DEFAUT;
    }
    _ancre() {
      const o = this._icone.options || {};
      const t = pt(o.iconSize);
      const a = pt(o.iconAnchor) || (t ? { x: t.x / 2, y: t.y / 2 } : { x: 0, y: 0 });
      return { taille: t, ancre: a };
    }
    _remplir() {
      const o = this._icone.options || {};
      const { taille, ancre } = this._ancre();
      const el = document.createElement('div');
      el.className = 'repere-ml-icone ' + (o.className || '');
      el.style.position = 'relative';
      if (taille) { el.style.width = taille.x + 'px'; el.style.height = taille.y + 'px'; }
      if (o.html instanceof Node) el.appendChild(o.html); else el.innerHTML = o.html || '';
      if (this.options.title) el.title = this.options.title;
      this._enveloppe.replaceChildren(el);
      this._icEl = el;
      if (this._bulle) el.appendChild(this._bulle);
      if (this._m && !this._tourne) this._m.setOffset([-ancre.x, -ancre.y]);
      return ancre;
    }
    _ajouter(c) {
      if (!this._m) {
        this._enveloppe = document.createElement('div');
        this._enveloppe.className = 'repere-ml-marqueur';
        if (this.options.interactive === false) this._enveloppe.style.pointerEvents = 'none';
        if (this.options.zIndexOffset) this._enveloppe.style.zIndex = String(10 + this.options.zIndexOffset);
        const ancre = this._remplir();
        this._enveloppe.addEventListener('click', (e) => {
          e.stopPropagation();
          this.fire('click', { latlng: this._ll, originalEvent: e });
          if (this._popupContenu !== undefined) this.openPopup();
        });
        // rotationCarte : angle (degrés) qui suit la rotation de la carte,
        // pour une pointe de flèche posée sur la route.
        this._tourne = Number.isFinite(this.options.rotationCarte);
        this._m = this._tourne
          ? new maplibregl.Marker({ element: this._enveloppe, anchor: 'center',
            rotation: this.options.rotationCarte, rotationAlignment: 'map', pitchAlignment: 'map' })
          : new maplibregl.Marker({ element: this._enveloppe, anchor: 'top-left', offset: [-ancre.x, -ancre.y] });
      }
      this._m.setLngLat([this._ll.lng, this._ll.lat]).addTo(c._gl);
    }
    _retirer(c) {
      if (this._m) this._m.remove();
      if (this._popup && c._popupOuvert === this._popup) c.closePopup();
    }
    getLatLng() { return this._ll; }
    setLatLng(p) { this._ll = ll(p); if (this._m) this._m.setLngLat([this._ll.lng, this._ll.lat]); return this; }
    setIcon(i) { this._icone = i; if (this._enveloppe) this._remplir(); return this; }
    setZIndexOffset(n) { this.options.zIndexOffset = n; if (this._enveloppe) this._enveloppe.style.zIndex = String(10 + n); return this; }
    getElement() { return this._icEl; }
    bindPopup(contenu) { this._popupContenu = contenu; return this; }
    openPopup() {
      const c = this._carte;
      if (!c || this._popupContenu === undefined) return this;
      c.closePopup();
      const { ancre } = this._ancre();
      const p = new maplibregl.Popup({ closeButton: true, maxWidth: '280px', className: 'repere-ml-bulle',
        offset: { bottom: [0, -ancre.y], 'bottom-left': [0, -ancre.y], 'bottom-right': [0, -ancre.y] } })
        .setLngLat([this._ll.lng, this._ll.lat]);
      const contenu = typeof this._popupContenu === 'function' ? this._popupContenu(this) : this._popupContenu;
      if (contenu instanceof Node) p.setDOMContent(contenu); else p.setHTML(String(contenu));
      p.on('close', () => { if (c._popupOuvert === p) c._popupOuvert = null; });
      p.addTo(c._gl);
      c._popupOuvert = p;
      this._popup = p;
      return this;
    }
    closePopup() { if (this._carte && this._popup) { this._popup.remove(); } return this; }
    bindTooltip(contenu, o) {
      o = o || {};
      const b = document.createElement('span');
      b.className = 'repere-ml-etiquette ' + (o.className || '');
      if (contenu instanceof Node) b.appendChild(contenu); else b.textContent = String(contenu);
      if (!o.permanent) {
        b.hidden = true;
        // Survol à la souris seulement ; sur téléphone la bulle s'ouvre au toucher.
        this.on('add', () => {
          if (!this._enveloppe || this._survol) return;
          this._survol = true;
          this._enveloppe.addEventListener('mouseenter', () => { b.hidden = false; });
          this._enveloppe.addEventListener('mouseleave', () => { b.hidden = true; });
        });
      }
      this._bulle = b;
      if (this._icEl) this._icEl.appendChild(b);
      return this;
    }
  }

  /* Trait (équivalent L.polyline), dessiné par MapLibre sous les marqueurs. */
  let compteur = 0;
  class Trait extends Couche {
    constructor(pts, o) {
      super();
      this._pts = (pts || []).map((p) => ll(p));
      this.options = Object.assign({ color: '#3388ff', weight: 3, opacity: 1, lineCap: 'round', lineJoin: 'round' }, o);
      this._id = 'repere-trait-' + (++compteur);
    }
    _donnees() {
      return { type: 'Feature', properties: {},
        geometry: { type: 'LineString', coordinates: this._pts.map((p) => [p.lng, p.lat]) } };
    }
    _peinture() {
      const o = this.options;
      const p = { 'line-color': o.color, 'line-width': o.weight, 'line-opacity': o.opacity };
      if (o.dashArray) {
        const d = String(o.dashArray).split(/[ ,]+/).map(Number).filter((n) => n > 0);
        if (d.length >= 2) p['line-dasharray'] = d.map((n) => n / Math.max(1, o.weight));
      }
      return p;
    }
    _monter() {
      const g = this._carte && this._carte._gl;
      if (!g) return;
      try {
        const s = g.getSource(this._id);
        if (s) s.setData(this._donnees());
        else g.addSource(this._id, { type: 'geojson', data: this._donnees() });
        if (!g.getLayer(this._id)) {
          g.addLayer({ id: this._id, type: 'line', source: this._id,
            layout: { 'line-cap': this.options.lineCap === 'butt' ? 'butt' : this.options.lineCap === 'square' ? 'square' : 'round',
              'line-join': this.options.lineJoin === 'miter' ? 'miter' : 'round' },
            paint: this._peinture() });
        }
      } catch (e) { /* style pas encore chargé : « style.load » le remontera */ }
    }
    _demonter() {
      const g = this._carte && this._carte._gl;
      if (!g) return;
      try {
        if (g.getLayer(this._id)) g.removeLayer(this._id);
        if (g.getSource(this._id)) g.removeSource(this._id);
      } catch (e) { /* style remplacé entre-temps */ }
    }
    _ajouter(c) { c._couchesGL.push(this); this._monter(); }
    _retirer(c) { this._demonter(); c._couchesGL = c._couchesGL.filter((x) => x !== this); }
    setLatLngs(pts) {
      this._pts = (pts || []).map((p) => ll(p));
      const g = this._carte && this._carte._gl;
      const s = g && g.getSource(this._id);
      if (s) s.setData(this._donnees());
      return this;
    }
    getLatLngs() { return this._pts.slice(); }
    addLatLng(p) { this._pts.push(ll(p)); return this.setLatLngs(this._pts); }
    getBounds() { return new Bounds(this._pts); }
    setStyle(o) {
      Object.assign(this.options, o);
      if (this._carte) { this._demonter(); this._monter(); }
      return this;
    }
    bringToFront() { if (this._carte) { this._demonter(); this._monter(); } return this; }
    bringToBack() {
      const c = this._carte, g = c && c._gl;
      if (!g) return this;
      // L'ordre de la liste est aussi l'ordre de remontage après un changement de style.
      const autres = c._couchesGL.filter((x) => x !== this);
      const rang = autres.findIndex((x) => !(x instanceof TuileImage));
      autres.splice(rang < 0 ? autres.length : rang, 0, this);
      c._couchesGL = autres;
      try {
        const suivant = autres.slice(autres.indexOf(this) + 1).find((x) => g.getLayer(x._id));
        if (suivant && g.getLayer(this._id)) g.moveLayer(this._id, suivant._id);
      } catch (e) { /* style en cours de chargement */ }
      return this;
    }
  }

  /* Tuiles images (vue « Détails », satellite). */
  class TuileImage extends Couche {
    constructor(url, o) {
      super();
      this.options = Object.assign({ subdomains: 'abc', maxZoom: 19 }, o);
      this._url = url;
      this._id = 'repere-tuiles-' + (++compteur);
    }
    getAttribution() { return this.options.attribution; }
    _tuiles() {
      if (!/\{s\}/.test(this._url)) return [this._url];
      return String(this.options.subdomains).split('').map((s) => this._url.replace('{s}', s));
    }
    _monter() {
      const c = this._carte;
      const g = c && c._gl;
      if (!g) return;
      try {
        if (!g.getSource(this._id)) {
          g.addSource(this._id, { type: 'raster', tiles: this._tuiles(), tileSize: 256,
            maxzoom: this.options.maxNativeZoom || this.options.maxZoom });
        }
        if (!g.getLayer(this._id)) {
          // Sous les traits de l'application, au-dessus du fond. Avec
          // sousEtiquettes (vue satellite « hybride ») : sous les noms de rues,
          // de quartiers et les lieux de notre carte, comme dans une appli de navigation.
          let avant = null;
          if (this.options.sousEtiquettes) {
            const s = (g.getStyle().layers || []).find((l) => l.type === 'symbol' && !/^repere-/.test(l.source || ''));
            if (s) avant = s.id;
          }
          if (!avant) {
            const dessus = c._couchesGL.find((x) => !(x instanceof TuileImage) && g.getLayer(x._id));
            avant = dessus ? dessus._id : undefined;
          }
          g.addLayer({ id: this._id, type: 'raster', source: this._id }, avant);
        }
      } catch (e) { /* style pas prêt */ }
    }
    _ajouter(c) {
      c._couchesGL.unshift(this);
      this._erreur = (e) => { if (e && e.sourceId === this._id) this.fire('tileerror', { error: e.error }); };
      c._gl.on('error', this._erreur);
      this._monter();
    }
    _retirer(c) {
      const g = c._gl;
      try {
        if (g.getLayer(this._id)) g.removeLayer(this._id);
        if (g.getSource(this._id)) g.removeSource(this._id);
      } catch (e) { /* rien */ }
      g.off('error', this._erreur);
      c._couchesGL = c._couchesGL.filter((x) => x !== this);
    }
    bringToBack() { return this; }
    bringToFront() { return this; }
    setUrl(u) { this._url = u; if (this._carte) { const c = this._carte; this._retirer(c); this._ajouter(c); } return this; }
  }

  /* Le fond vectoriel est le style même de la carte. */
  class FondVectoriel extends Couche {
    constructor(o) { super(); this.options = Object.assign({}, o); }
    getMaplibreMap() { return this._carte ? this._carte._gl : null; }
    _ajouter(c) {
      this._map = c;
      if (c._styleFond !== this.options.style) {
        c._styleFond = this.options.style;
        c._gl.setStyle(this.options.style);
      }
    }
  }

  /* Regroupement des repères (équivalent L.markerClusterGroup), par grille
     d'écran recalculée à chaque fin de déplacement. */
  class Grappe extends Groupe {
    constructor(o) {
      super();
      this.options = Object.assign({ maxClusterRadius: 80 }, o);
      this._grappes = [];
      this._recalcul = () => this._regrouper();
    }
    addLayer(l) { this._couches.add(l); l._groupe = this; this._planifier(); return this; }
    removeLayer(l) { this._couches.delete(l); if (l._carte) l.remove(); l._groupe = null; this._planifier(); return this; }
    clearLayers() {
      this._couches.forEach((l) => { if (l._carte) l.remove(); l._groupe = null; });
      this._couches.clear();
      this._vider();
      return this;
    }
    _ajouter(c) { c._gl.on('moveend', this._recalcul); this._regrouper(); }
    _retirer(c) {
      c._gl.off('moveend', this._recalcul);
      this._couches.forEach((l) => { if (l._carte) l.remove(); });
      this._vider();
    }
    _planifier() {
      if (!this._carte || this._prevu) return;
      this._prevu = true;
      requestAnimationFrame(() => { this._prevu = false; this._regrouper(); });
    }
    _vider() { this._grappes.forEach((m) => m.remove()); this._grappes = []; }
    _regrouper() {
      const c = this._carte;
      if (!c) return;
      this._vider();
      const o = this.options;
      const z = c.getZoom();
      const r = typeof o.maxClusterRadius === 'function' ? o.maxClusterRadius(Math.round(z)) : o.maxClusterRadius;
      const libre = o.disableClusteringAtZoom && z >= o.disableClusteringAtZoom;
      const cases = new Map();
      let i = 0;
      this._couches.forEach((l) => {
        if (!l.getLatLng) { l.addTo(c); return; }
        const p = c.latLngToContainerPoint(l.getLatLng());
        const k = libre ? 'n' + (i++) : Math.floor(p.x / r) + ':' + Math.floor(p.y / r);
        if (!cases.has(k)) cases.set(k, []);
        cases.get(k).push(l);
      });
      cases.forEach((liste) => {
        if (liste.length === 1) { if (!liste[0]._carte) liste[0].addTo(c); return; }
        liste.forEach((l) => { if (l._carte) l.remove(); });
        const b = new Bounds(liste.map((l) => l.getLatLng()));
        const icone = o.iconCreateFunction
          ? o.iconCreateFunction({ getChildCount: () => liste.length, getAllChildMarkers: () => liste.slice() })
          : new DivIcon({ html: '<span>' + liste.length + '</span>', className: 'repere-cluster', iconSize: [42, 42] });
        const m = new Marqueur(b.getCenter(), { icon: icone, title: liste.length + ' repères' });
        m.on('click', () => {
          const sw = b.getSouthWest(), ne = b.getNorthEast();
          c._gl.fitBounds([[sw.lng, sw.lat], [ne.lng, ne.lat]], { padding: 70, maxZoom: mz(19), duration: 450 });
        });
        m.addTo(c);
        this._grappes.push(m);
      });
    }
  }

  const LM = {
    version: 'repere-maplibre',
    LatLng, LatLngBounds: Bounds,
    map: (id, o) => new Carte(id, o),
    latLng: (a, b) => ll(a, b),
    latLngBounds: (a, b) => new Bounds(b !== undefined ? [a, b] : a),
    point: (x, y) => ({ x, y }),
    divIcon: (o) => new DivIcon(o),
    marker: (p, o) => new Marqueur(p, o),
    polyline: (pts, o) => new Trait(pts, o),
    layerGroup: (c) => new Groupe(c),
    featureGroup: (c) => new Groupe(c),
    tileLayer: (u, o) => new TuileImage(u, o),
    maplibreGL: (o) => new FondVectoriel(o),
    markerClusterGroup: (o) => new Grappe(o)
  };
  window.LeafletOrigine = window.L;
  window.L = LM;
})();
