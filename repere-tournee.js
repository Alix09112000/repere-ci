/* Tournée de livraison : l'ordre de passage se calcule en direct sur la carte.

   Les arrêts viennent de l'adresse, après le « # » (jamais envoyé au serveur,
   jamais écrit dans ce dépôt) : JSON en base64url
     {t: titre, d: [nom, lat, lng], s: [[nom, commune, lat, lng, précis 0|1], …], a: [noms à placer]}
   Temps et distances : notre serveur Valhalla, par la route, sans trafic. */
'use strict';
(function () {
  const VALHALLA = 'https://valhalla-2-production.up.railway.app';
  const MAX = 25, ARRET_MIN = 10, DEPART_H = 8;
  const $ = (i) => document.getElementById(i);
  const calme = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const NB = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });

  // ── Données de l'adresse ───────────────────────────────────────────
  const mot = (v, n) => String(v == null ? '' : v).slice(0, n || 60);
  const dansZone = (la, lo) => Number.isFinite(la) && Number.isFinite(lo) && la > 3 && la < 28 && lo > -26 && lo < 17;
  function lireAdresse() {
    try {
      const b = atob(location.hash.slice(1).replace(/^d=/, '').replace(/-/g, '+').replace(/_/g, '/'));
      const j = JSON.parse(new TextDecoder().decode(Uint8Array.from(b, (c) => c.charCodeAt(0))));
      const d = Array.isArray(j.d) && dansZone(+j.d[1], +j.d[2]) ? { nom: mot(j.d[0]), lat: +j.d[1], lng: +j.d[2] } : null;
      const s = (Array.isArray(j.s) ? j.s : []).filter((x) => Array.isArray(x) && dansZone(+x[2], +x[3])).slice(0, MAX)
        .map((x) => ({ nom: mot(x[0]), commune: mot(x[1]), lat: +x[2], lng: +x[3], precis: !!x[4] }));
      return { titre: mot(j.t, 80), depart: d, arrets: s, manquants: (Array.isArray(j.a) ? j.a : []).slice(0, 10).map((x) => mot(x)) };
    } catch (e) { return { titre: '', depart: null, arrets: [], manquants: [] }; }
  }
  function ecrireAdresse() {
    const r = (v) => Math.round(v * 1e5) / 1e5, D = E.depart;
    const j = { t: E.titre, d: D && [D.nom, r(D.lat), r(D.lng)], s: E.arrets.map((x) => [x.nom, x.commune, r(x.lat), r(x.lng), x.precis ? 1 : 0]), a: E.manquants };
    let b = ''; new TextEncoder().encode(JSON.stringify(j)).forEach((o) => { b += String.fromCharCode(o); });
    history.replaceState(null, '', '#d=' + btoa(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''));
  }

  // La page du livreur : les arrêts déjà dans le bon ordre, avec les heures (livreur.html).
  function lienLivreur(R) {
    const r = (v) => Math.round(v * 1e5) / 1e5, D = E.depart;
    const j = { t: E.titre, m: E.mode === 'auto' ? 'voiture' : 'moto', d: [D.nom, r(D.lat), r(D.lng)],
      s: R.ordre.map((k, i) => { const a = E.arrets[k - 1]; return [a.nom, a.commune, r(a.lat), r(a.lng), Math.round(DEPART_H * 60 + R.arrivee[i]), a.precis ? 1 : 0]; }) };
    let b = ''; new TextEncoder().encode(JSON.stringify(j)).forEach((o) => { b += String.fromCharCode(o); });
    return new URL('livreur.html', location.href).href + '#d=' + btoa(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  // ── Calcul ─────────────────────────────────────────────────────────
  async function demander(service, corps) {
    // Requête simple : pas de pré-vol CORS.
    const r = await fetch(VALHALLA + service + '?json=' + encodeURIComponent(JSON.stringify(corps)), { signal: AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined });
    if (!r.ok) throw Error('HTTP ' + r.status);
    return r.json();
  }
  async function matrice(pts, mode) {
    const l = pts.map((p) => ({ lat: p.lat, lon: p.lng }));
    const j = await demander('/sources_to_targets', { sources: l, targets: l, costing: mode, units: 'kilometers' });
    const m = j.sources_to_targets;
    if (!Array.isArray(m) || m.length !== pts.length) throw Error('Matrice illisible');
    const lire = (cle) => m.map((ligne, a) => ligne.map((c, b) => (a === b ? 0 : c && c.time != null ? Number(c[cle]) : null)));
    const s = lire('time'), km = lire('distance');
    // Le calcul groupé se trompe parfois près d'une rue mal reliée : trajet absent, ou détour de
    // 150 km. On redemande ces trajets un par un, avec le calcul d'itinéraire habituel.
    const vol = (a, b) => Math.hypot((pts[a].lng - pts[b].lng) * Math.cos(pts[a].lat * Math.PI / 180), pts[a].lat - pts[b].lat) * 111.2;
    const douteux = [];
    for (let a = 0; a < pts.length; a++) for (let b = 0; b < pts.length; b++) {
      if (a !== b && (km[a][b] === null || km[a][b] > 3 * vol(a, b) + 6 || (km[b][a] !== null && km[a][b] > 1.6 * km[b][a] + 5))) douteux.push([a, b]);
    }
    const refaire = async () => {
      for (let c = douteux.shift(); c; c = douteux.shift()) {
        const [a, b] = c;
        let r = null;
        try { r = (await demander('/route', { locations: [l[a], l[b]], costing: mode, units: 'kilometers', directions_type: 'none' })).trip.summary; }
        catch (e) { if (km[a][b] === null && !/^HTTP 4/.test(e.message)) throw e; }
        if (r && (km[a][b] === null || r.time < s[a][b])) { s[a][b] = r.time; km[a][b] = r.length; }
        if (km[a][b] === null) throw Object.assign(Error('Aucune route'), { arret: a && km[0][a] === null ? a : b || a });
      }
    };
    await Promise.all(Array.from({ length: 6 }, refaire));
    return { s, km };
  }
  // Aller-retour : départ 0, tous les arrêts, retour 0.
  const cout = (m, o) => { let t = 0, p = 0; for (const k of o) { t += m[p][k]; p = k; } return t + (o.length ? m[p][0] : 0); };
  function meilleurOrdre(m) {
    const n = m.length; let mieux = null, prix = Infinity;
    for (let premier = 1; premier < n; premier++) {                          // plus proche voisin depuis chaque premier arrêt
      const reste = new Set(); for (let k = 1; k < n; k++) if (k !== premier) reste.add(k);
      let o = [premier];
      while (reste.size) { const p = o[o.length - 1]; let c = null; for (const k of reste) if (c === null || m[p][k] < m[p][c]) c = k; o.push(c); reste.delete(c); }
      let c = cout(m, o), avance = true;
      while (avance) {
        avance = false;
        const essayer = (e) => { const q = cout(m, e); if (q < c - 1e-6) { o = e; c = q; avance = true; } };
        for (let i = 0; i < o.length - 1; i++) for (let j = i + 1; j < o.length; j++) essayer(o.slice(0, i).concat(o.slice(i, j + 1).reverse(), o.slice(j + 1)));
        for (let t = 1; t <= 3; t++) for (let i = 0; i + t <= o.length; i++) {   // déplacer un à trois arrêts voisins
          for (let j = 0; j <= o.length - t; j++) { const bloc = o.slice(i, i + t), r = o.slice(0, i).concat(o.slice(i + t)); essayer(r.slice(0, j).concat(bloc, r.slice(j))); }
        }
      }
      if (c < prix) { prix = c; mieux = o; }
    }
    return mieux || [];
  }
  function decoder(t) {
    const p = []; let i = 0, la = 0, lo = 0;
    while (i < t.length) for (const a of [0, 1]) {
      let r = 0, d = 0, b; do { b = t.charCodeAt(i++) - 63; r |= (b & 31) << d; d += 5; } while (b >= 32);
      const v = r & 1 ? ~(r >> 1) : r >> 1; if (a === 0) la += v; else { lo += v; p.push([lo / 1e6, la / 1e6]); }
    }
    return p;
  }
  // Tracé par la route ; finJambe[k] = rang du point d'arrivée au k-ième arrêt.
  async function trace(pts, ordre, mode) {
    const l = [0].concat(ordre, [0]).map((k) => pts[k]), morceaux = [];
    for (let a = 0; a < l.length - 1; a += 8) morceaux.push(l.slice(a, a + 9));
    const reps = await Promise.all(morceaux.map((m) => demander('/route', { locations: m.map((p) => ({ lat: p.lat, lon: p.lng })), costing: mode, units: 'kilometers', directions_type: 'none' })));
    const ligne = [], finJambe = [];
    for (const r of reps) for (const j of r.trip.legs) { ligne.push(...decoder(j.shape)); finJambe.push(ligne.length - 1); }
    return { ligne, finJambe };
  }

  // ── État et carte ──────────────────────────────────────────────────
  const E = Object.assign(lireAdresse(), { mode: 'motorcycle', res: null, pose: null, course: 0, tour: 0 });
  const marques = []; let marqueDepart = null, engin = null;
  const carte = new maplibregl.Map({ container: 'carte', style: 'cartes/reperemaps-nuit.json', center: [-3.99, 5.34], zoom: 10.6, attributionControl: false, dragRotate: false, pitchWithRotate: false,
    // Même réserve que l'appli : une tuile ou une police ratée est redemandée, pas de carré vide.
    transformRequest: (url) => CarteHorsLigne.versProtocole(url) });
  carte.touchZoomRotate.disableRotation();
  carte.addControl(new maplibregl.AttributionControl({ compact: true }), 'top-right');
  window.tourneeCarte = carte;

  const etroit = () => innerWidth <= 760;
  const marges = () => (etroit() ? { top: 60, left: 36, right: 36, bottom: Math.min($('panneau').offsetHeight + 24, innerHeight * .62) } : { top: 70, bottom: 60, left: 450, right: 60 });
  function cadrer(duree) {
    const p = E.arrets.concat(E.depart || []); if (!p.length) return;
    const b = new maplibregl.LngLatBounds(); p.forEach((x) => b.extend([x.lng, x.lat]));
    carte.fitBounds(b, { padding: marges(), duration: calme ? 0 : duree, maxZoom: 15 });
  }
  const svg = (d) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); d.forEach((x) => { const p = document.createElementNS(s.namespaceURI, 'path'); p.setAttribute('d', x); s.append(p); }); return s; };
  const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
  const USINE = ['M3 21V10l6 4v-4l6 4V4h6v17z', 'M8 21v-3', 'M13 21v-3', 'M18 21v-3'];
  const MOTO = ['M5.5 13a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z', 'M18.5 13a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z', 'M5.5 16.5h7l3.5-7h-3', 'M16 9.500l2.500 7', 'M6 10h5l2 3'];
  const AUTO = ['M4 16v-4l2-5h12l2 5v4z', 'M4 12h16', 'M7 16v2', 'M17 16v2'];

  function poserMarques(tomber) {
    marques.splice(0).forEach((m) => m.remove());
    if (marqueDepart) marqueDepart.remove();
    if (E.depart) { const d = el('div', 'depart'); d.title = E.depart.nom; d.append(svg(USINE)); marqueDepart = new maplibregl.Marker({ element: d }).setLngLat([E.depart.lng, E.depart.lat]).addTo(carte); }
    E.arrets.forEach((a, i) => {
      const e = el('button', 'arret' + (tomber && !calme ? ' tombe' : '')), s = el('span'); e.type = 'button';
      s.append(el('em', '', E.res ? E.res.ordre.indexOf(i + 1) + 1 : '')); if (tomber) s.style.animationDelay = i * 70 + 'ms';
      e.append(s); e.classList.toggle('calcule', !!E.res);
      e.setAttribute('aria-label', a.nom + ', arrêt à déplacer si besoin');
      const m = new maplibregl.Marker({ element: e, anchor: 'bottom', draggable: true }).setLngLat([a.lng, a.lat])
        .setPopup(new maplibregl.Popup({ offset: 40, closeButton: false }).setText(a.nom)).addTo(carte);
      m.on('dragend', () => { const p = m.getLngLat(); a.lat = p.lat; a.lng = p.lng; a.precis = true; ecrireAdresse(); if (E.res) calculer(); else dessinerListe(); });
      marques.push(m);
    });
  }
  const source = (n, l) => { const s = carte.getSource(n); if (s) s.setData({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: l.length > 1 ? l : [] } }); };
  function dessinerTrace(nom, ligne, duree, tour) {
    if (calme || !duree) { source(nom, ligne); return Promise.resolve(); }
    return new Promise((fin) => {
      const t0 = performance.now();
      (function pas(t) {
        if (tour !== E.tour) return fin();
        const u = Math.min(1, Math.max(0, (t - t0) / duree)), v = u < .5 ? 2 * u * u : 1 - 2 * (1 - u) * (1 - u);
        source(nom, ligne.slice(0, Math.max(2, Math.round(ligne.length * v))));
        if (u < 1) requestAnimationFrame(pas); else fin();
      })(t0);
    });
  }

  // ── Panneau ────────────────────────────────────────────────────────
  const duree = (min) => { min = Math.round(min); return min < 60 ? min + ' min' : Math.floor(min / 60) + ' h ' + String(min % 60).padStart(2, '0'); };
  const heure = (min) => { const m = Math.round(DEPART_H * 60 + min); return Math.floor(m / 60) % 24 + ' h ' + String(m % 60).padStart(2, '0'); };
  function dessinerListe() {
    const n = E.arrets.length, R = E.res;
    $('titre').textContent = E.titre || 'Votre tournée';
    $('resume').textContent = n ? n + (n > 1 ? ' arrêts' : ' arrêt') + (E.depart ? ', départ et retour : ' + E.depart.nom : '') : 'Touchez la carte pour poser le départ, puis vos arrêts.';
    $('calculer').disabled = n < 2 || !E.depart;
    $('calculer').hidden = !!R;
    const ol = $('arrets'); ol.replaceChildren();
    (R ? R.ordre.map((k) => k - 1) : E.arrets.map((_, i) => i)).forEach((i, rang) => {
      const a = E.arrets[i], li = el('li'), b = el('button', '', a.nom); li.dataset.i = i; b.type = 'button';
      b.onclick = () => { carte.easeTo({ center: [a.lng, a.lat], zoom: 14.5, padding: marges(), duration: calme ? 0 : 700 }); };
      li.append(el('b', '', rang + 1), b, el('time', '', R ? heure(R.arrivee[rang]) : ''), el('small', '', a.commune + (a.precis ? '' : (a.commune ? ' · ' : '') + 'position à préciser')));
      ol.append(li);
    });
    $('titreArrets').hidden = !n;
    $('titreArrets').textContent = R ? 'Ordre de passage' : 'Arrêts';
    const flous = E.arrets.filter((a) => !a.precis).length;
    $('note').textContent = (R ? 'Départ à ' + DEPART_H + ' h, ' + ARRET_MIN + ' min par arrêt. Temps par la route, sans les embouteillages. ' : '') + (flous ? 'Les positions « à préciser » sont placées dans le bon quartier : glissez le repère jusqu’à la porte, la tournée se recalcule.' : '');
    $('manquants').hidden = !E.manquants.length;
    $('listeManquants').replaceChildren(...E.manquants.map((nom) => { const b = el('button', '', 'Placer ' + nom); b.type = 'button'; b.setAttribute('aria-pressed', E.pose === nom); b.onclick = () => armer(E.pose === nom ? null : nom); return b; }));
  }
  function armer(nom) {
    E.pose = nom; document.body.classList.toggle('place', !!nom);
    $('consigne').hidden = !nom; $('consigne').textContent = nom ? 'Touchez la carte pour placer ' + nom : '';
    if (nom && etroit()) reduire(true);
    dessinerListe();
  }
  function reduire(oui) { $('panneau').classList.toggle('bas', oui); $('poignee').setAttribute('aria-expanded', String(!oui)); }
  $('poignee').onclick = () => reduire(!$('panneau').classList.contains('bas'));

  function compter(cible) {
    if (calme) { $('gainKm').textContent = NB.format(cible); return; }
    const t0 = performance.now();
    (function pas(t) { const u = Math.min(1, Math.max(0, (t - t0) / 1200)); $('gainKm').textContent = NB.format(cible * (1 - (1 - u) ** 3)); if (u < 1) requestAnimationFrame(pas); })(t0);
  }

  async function calculer() {
    const tour = ++E.tour, premiere = !E.res; arreter();
    $('erreur').hidden = true; $('calculer').disabled = true; $('calculer').textContent = 'Calcul par la route…';
    try {
      const pts = [E.depart].concat(E.arrets), M = await matrice(pts, E.mode);
      if (tour !== E.tour) return;
      const ordre = meilleurOrdre(M.s), liste = E.arrets.map((_, i) => i + 1);
      const [avant, apres] = await Promise.all([premiere ? trace(pts, liste, E.mode) : null, trace(pts, ordre, E.mode)]);
      if (tour !== E.tour) return;
      const arrivee = []; let t = 0, p = 0; ordre.forEach((k, i) => { t += M.s[p][k] / 60 + (i ? ARRET_MIN : 0); arrivee.push(t); p = k; });
      const R = { ordre, arrivee, trace: apres, km: cout(M.km, ordre), min: cout(M.s, ordre) / 60, kmListe: cout(M.km, liste), minListe: cout(M.s, liste) / 60 };
      if (premiere) { cadrer(900); await dessinerTrace('avant', avant.ligne, 2300, tour); if (tour !== E.tour) return; }
      E.res = R; poserMarques(false);
      if (carte.getLayer('avant')) carte.setPaintProperty('avant', 'line-opacity', .22);
      source('apres', []); dessinerTrace('apres', apres.ligne, premiere ? 2600 : 900, tour);
      montrer(R); dessinerListe();
      if (premiere) $('contenu').scrollTo({ top: 0 });
    } catch (e) {
      if (tour !== E.tour) return;
      const a = e && e.arret && E.arrets[e.arret - 1];
      $('erreur').textContent = a ? 'Aucune route trouvée vers ' + a.nom + '. Rapprochez son repère d’une rue.' : 'Le calcul n’a pas répondu. Vérifiez votre connexion, puis réessayez.';
      $('erreur').hidden = false; if (E.res) { E.res = null; $('resultat').hidden = true; source('apres', []); source('avant', []); poserMarques(false); } dessinerListe();
    } finally { if (tour === E.tour) { $('calculer').textContent = 'Calculer la tournée'; $('calculer').disabled = E.arrets.length < 2 || !E.depart; } }
  }
  function montrer(R) {
    const g = R.kmListe - R.km, gm = R.minListe - R.min;
    $('resultat').hidden = false;
    $('gain').hidden = g < 1;
    compter(Math.max(0, Math.round(R.kmListe) - Math.round(R.km)));
    $('gainTexte').textContent = 'km de moins' + (gm >= 1 ? ' et ' + duree(gm) + ' gagnées sur la route' : '');
    $('gainTexte').textContent = $('gainTexte').textContent.replace(/( et )(\d+ min) gagnées/, '$1$2 gagnées');
    $('vListe').textContent = NB.format(R.kmListe) + ' km, ' + duree(R.minListe);
    $('vMieux').textContent = NB.format(R.km) + ' km, ' + duree(R.min);
    const h = Math.max(R.kmListe, R.km) || 1;
    requestAnimationFrame(() => { $('bListe').style.width = R.kmListe / h * 100 + '%'; $('bMieux').style.width = R.km / h * 100 + '%'; });
    const texte = (E.titre || 'Tournée') + '\n' + R.ordre.map((k, i) => (i + 1) + '. ' + E.arrets[k - 1].nom + ' (' + heure(R.arrivee[i]) + ')').join('\n') + '\n\nOuvrir la tournée et se faire guider :\n' + lienLivreur(R);
    $('voir').href = lienLivreur(R);
    $('envoyer').href = 'https://wa.me/?text=' + encodeURIComponent(texte);
  }

  // ── Suivre la tournée ──────────────────────────────────────────────
  function arreter() {
    if (E.course) cancelAnimationFrame(E.course); E.course = 0;
    if (engin) { engin.remove(); engin = null; }
    $('passage').hidden = true; $('suivre').textContent = 'Suivre la tournée';
    marques.forEach((m) => m.getElement().classList.remove('fait'));
    document.querySelectorAll('#arrets li').forEach((l) => { l.className = ''; });
  }
  function suivre() {
    if (E.course) { arreter(); cadrer(700); return; }
    const R = E.res; if (!R) return;
    const l = R.trace.ligne, cum = [0];
    for (let i = 1; i < l.length; i++) cum.push(cum[i - 1] + Math.hypot((l[i][0] - l[i - 1][0]) * .9957, l[i][1] - l[i - 1][1]));
    const total = cum[cum.length - 1], T = Math.max(12000, Math.min(45000, R.ordre.length * 2300));
    $('suivre').textContent = 'Arrêter'; if (etroit()) { reduire(true); $('contenu').scrollTop = $('suivre').offsetTop - $('contenu').offsetTop - 8; }
    const e = el('div', 'engin'); e.append(svg(E.mode === 'auto' ? AUTO : MOTO)); engin = new maplibregl.Marker({ element: e }).setLngLat(l[0]).addTo(carte);
    let i = 1, etape = 0, t0 = null, vue = null;
    const lignes = [...document.querySelectorAll('#arrets li')];
    const annoncer = () => {
      const fin = etape >= R.ordre.length, a = !fin && E.arrets[R.ordre[etape] - 1];
      $('passage').replaceChildren(document.createTextNode(fin ? 'Retour : ' + E.depart.nom : 'Prochain arrêt : ' + a.nom), el('small', '', fin ? 'Tous les arrêts sont faits' : heure(R.arrivee[etape]) + ', arrêt ' + (etape + 1) + ' sur ' + R.ordre.length)); $('passage').hidden = false;
      if (!fin) { lignes[etape].className = 'ici'; if (!etroit()) { const c = $('contenu'); c.scrollTo({ top: lignes[etape].offsetTop - c.clientHeight / 2, behavior: calme ? 'auto' : 'smooth' }); } }
    };
    annoncer();
    carte.easeTo({ center: l[0], zoom: 12.6, padding: marges(), duration: calme ? 0 : 900 });
    E.course = requestAnimationFrame(function pas(t) {
      if (t0 === null) t0 = t + (calme ? 0 : 950);
      const u = Math.min(1, Math.max(0, (t - t0) / T)), d = u * total;
      while (i < l.length - 1 && cum[i] < d) i++;
      const r = cum[i] > cum[i - 1] ? Math.min(1, Math.max(0, (d - cum[i - 1]) / (cum[i] - cum[i - 1]))) : 0;
      const p = [l[i - 1][0] + (l[i][0] - l[i - 1][0]) * r, l[i - 1][1] + (l[i][1] - l[i - 1][1]) * r];
      engin.setLngLat(p);
      if (u > 0) { vue = vue || [l[0][0], l[0][1]]; vue[0] += (p[0] - vue[0]) * .09; vue[1] += (p[1] - vue[1]) * .09; carte.jumpTo({ center: vue }); }
      while (etape < R.ordre.length && i > R.trace.finJambe[etape]) { marques[R.ordre[etape] - 1].getElement().classList.add('fait'); lignes[etape].className = 'fait'; etape++; annoncer(); }
      if (u < 1) { E.course = requestAnimationFrame(pas); return; }
      while (etape < R.ordre.length) { marques[R.ordre[etape] - 1].getElement().classList.add('fait'); lignes[etape].className = 'fait'; etape++; }
      annoncer(); E.course = 0; $('suivre').textContent = 'Revoir la tournée'; if (engin) { engin.remove(); engin = null; } cadrer(1400);
    });
  }

  // ── Gestes ─────────────────────────────────────────────────────────
  $('calculer').onclick = calculer;
  $('suivre').onclick = suivre;
  $('modes').onclick = (ev) => {
    const b = ev.target.closest('button'); if (!b || b.dataset.mode === E.mode) return;
    E.mode = b.dataset.mode; $('modes').querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    if (E.res) { source('avant', []); calculer(); }
  };
  carte.on('click', (ev) => {
    const p = { lat: ev.lngLat.lat, lng: ev.lngLat.lng };
    if (!dansZone(p.lat, p.lng)) return;
    if (E.pose) {
      if (E.arrets.length >= MAX) return;
      E.arrets.push(Object.assign({ nom: E.pose, commune: '', precis: true }, p)); E.manquants = E.manquants.filter((x) => x !== E.pose); armer(null);
    } else if (!E.depart) E.depart = Object.assign({ nom: 'Départ' }, p);
    else if (E.libre && E.arrets.length < MAX) E.arrets.push(Object.assign({ nom: 'Arrêt ' + (E.arrets.length + 1), commune: '', precis: true }, p));
    else return;
    ecrireAdresse(); poserMarques(false); dessinerListe(); if (E.res) { source('avant', []); calculer(); }
  });
  addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && E.pose) armer(null); });
  addEventListener('hashchange', () => location.reload());

  E.libre = !E.arrets.length;                                                // page ouverte sans données : on compose sa tournée
  dessinerListe(); cadrer(0);
  carte.on('load', () => {
    [['avant', '#C9D6D1', 3, [1.5, 1.6]], ['apres-bord', '#04211D', 9, null], ['apres', '#FF7A1F', 5, null]].forEach(([n, c, w, t]) => {
      const s = n === 'apres-bord' ? 'apres' : n;
      if (!carte.getSource(s)) carte.addSource(s, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      carte.addLayer({ id: n, type: 'line', source: s, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: Object.assign({ 'line-color': c, 'line-width': w }, t ? { 'line-dasharray': t } : {}) });
    });
    poserMarques(true); document.body.dataset.pret = '1';
  });
})();
