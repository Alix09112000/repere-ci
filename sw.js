/* Repère CI — cache PWA V6.
   Objectif : afficher les mises à jour dès qu'une connexion est disponible,
   et conserver un secours hors ligne pour les seuls fichiers statiques.
   Ni les appels API ni les données personnelles ne sont stockés ici. */
const CACHE = 'repere-ci-coque-v140';
const PREFIXE_CACHE = 'repere-ci-coque-';
const FICHIERS_COQUE = [
  './',
  './index.html',
  './lieu.html',
  './confidentialite.html',
  './regles.html',
  './effacer.html',
  './livreur.html',
  './repere-livreur.js',
  './repere-livreur.css',
  './suivi.html',
  './repere.css',
  './repere-maps.css',
  './repere-v8.css',
  './repere-v8-2.css',
  './repere-sombre.css',
  './repere-pays.css',
  './repere-pays.js',
  './repere-villes.js',
  './repere-nouveaux.js',
  './cartes/pays.json',
  './version.js',
  './repere-icones.js',
  './repere-api.js',
  './repere-horsligne.js',
  './repere-recherche-locale.js',
  './repere-demander.js',
  './repere-dicter.js',
  './repere-telephone.js',
  './repere-signal-vocal.js',
  './repere-vigilance.js',
  './repere-google.js',
  './repere-meteo.js',
  './cartes/reperemaps-style.json',
  './cartes/reperemaps-nuit.json',
  './repere-carte.js',
  './repere-simulation.js',
  './repere-routing.js',
  './repere-voies.js',
  './repere-transit.js',
  './repere-fiche.js',
  // Bibliothèques servies par le site (plus de CDN) : l'appli démarre hors ligne.
  './vendor/leaflet@1.9.4/dist/leaflet.css',
  './vendor/leaflet@1.9.4/dist/leaflet.js',
  './vendor/leaflet.markercluster@1.5.3/dist/MarkerCluster.css',
  './vendor/leaflet.markercluster@1.5.3/dist/leaflet.markercluster.js',
  './vendor/polices/plus-jakarta-sans-latin-wght-normal.woff2',
  './vendor/polices/jetbrains-mono-latin-wght-normal.woff2',
  './vendor/maplibre-gl@5.6.0/dist/maplibre-gl.css',
  './vendor/maplibre-gl@5.6.0/dist/maplibre-gl.js',
  './vendor/@maplibre/maplibre-gl-leaflet@0.1.4/leaflet-maplibre-gl.js',
  './repere-trajets.js',
  './repere-erreurs.js',
  './repere-lieux-gl.js',
  './repere-contribuer.js',
  './repere-mesure.js',
  './repere-mon-repere.js',
  './repere-poi.js',
  './repere-bienvenue.js',
  './repere-3d.js',
  './repere-app.js',
  './repere-maps.js',
  './repere-refonte.css',
  './repere-west-africa.css',
  './repere-design.css',
  './repere-west-africa.js',
  './repere-satellite-config.js',
  './repere-satellite.js',
  './manifest.json',
  './logo-icon.svg',
  './logo-icon-maskable.svg',
  './icone-180.png',
  './icone-192.png',
  './icone-512.png',
];
const CHEMINS_COQUE = new Set(
  FICHIERS_COQUE.map((fichier) => new URL(fichier, self.registration.scope).pathname)
);
self.addEventListener('install', (evt) => {
  evt.waitUntil(
    /* « no-cache » : le navigateur redemande si le fichier a changé (réponse 304, presque
       vide, sinon). Sans cela, il pouvait ranger dans le nouveau cache un fichier de
       l'ancienne version, encore en mémoire pendant dix minutes. */
    caches.open(CACHE).then((cache) => cache.addAll(FICHIERS_COQUE.map((f) => new Request(f, { cache: 'no-cache' }))))
  );
  self.skipWaiting();
});
self.addEventListener('activate', (evt) => {
  evt.waitUntil((async () => {
    const noms = await caches.keys();
    // Les caches d'autres projets GitHub Pages partagent ce domaine.
    await Promise.all(noms
      .filter((nom) => nom.startsWith(PREFIXE_CACHE) && nom !== CACHE)
      .map((nom) => caches.delete(nom)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', (evt) => {
  const url = new URL(evt.request.url);
  if (evt.request.method !== 'GET' ||
      url.origin !== self.location.origin ||
      !CHEMINS_COQUE.has(url.pathname)) {
    return; // API, tuiles cartographiques et autres URLs : réseau normal.
  }

  evt.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // L'URL canonique ignore les paramètres de suivi (ex. ?utm_source).
    const cleCache = new Request(url.origin + url.pathname);
    /* Fichier numéroté (« ?v=129 ») déjà reçu : servi tout de suite, relu en arrière-plan.
       Son contenu ne change pas sans changer de numéro ; sur un réseau faible, l'appli
       n'attend plus des dizaines de réponses avant de s'ouvrir. */
    if (url.searchParams.get('v') === CACHE.slice(PREFIXE_CACHE.length + 1)) {
      const cleNumero = new Request(url.origin + url.pathname + '?v=' + url.searchParams.get('v'));
      const recu = await cache.match(cleNumero);
      const relire = fetch(evt.request, { cache: 'no-cache' }).then(async (r) => {
        if (r.ok) {
          await Promise.all([cache.put(cleNumero, r.clone()), cache.put(cleCache, r.clone())]).catch(() => {});
        }
        return r;
      });
      if (recu) { evt.waitUntil(relire.catch(() => {})); return recu; }
      try {
        const r = await relire;
        return r.ok ? r : (await cache.match(cleCache)) || r;
      } catch (_) { return (await cache.match(cleCache)) || Response.error(); }
    }
    try {
      // Network-first : n'affiche plus une ancienne page si le réseau répond.
      const reponse = await fetch(evt.request, { cache: 'no-cache' });
      if (reponse.ok) {
        await cache.put(cleCache, reponse.clone()).catch(() => {});
        return reponse;
      }
      // Serveur en panne passagère : la copie gardée vaut mieux qu'une page cassée.
      return (await cache.match(cleCache)) || reponse;
    } catch (_) {
      // Mode hors ligne : la coque existante reste accessible.
      const ancienne = await cache.match(cleCache);
      if (ancienne) return ancienne;
      if (evt.request.mode === 'navigate') {
        const accueil = await cache.match('./index.html');
        if (accueil) return accueil;
      }
      return Response.error();
    }
  })());
});
