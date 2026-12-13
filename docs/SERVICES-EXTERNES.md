# Services externes de RepèreMaps — état et plan de remplacement (INF-05)

Rédigé le 13/12/2026. Rien n'a été souscrit ni dépensé : ce document prépare
une décision.

## Ce que l'application appelle aujourd'hui

| Usage | Service | Statut | Risque |
|---|---|---|---|
| Fond de carte 2D | `tile.openstreetmap.org` (OSMF) | Serveurs bénévoles, sans garantie | **Élevé** : usage intensif interdit sans accord ; blocage possible sans préavis |
| Itinéraire voiture | `router.project-osrm.org` (démo OSRM, FOSSGIS) | Serveur de démonstration | **Élevé** : usage intensif interdit, coupures fréquentes |
| Itinéraire (Valhalla) | `valhalla1.openstreetmap.de` (FOSSGIS) | Un seul serveur, aucune garantie | **Élevé** : 1 requête/s au maximum pour toute l'application |
| Géocodage inverse (API) | `nominatim.openstreetmap.org` (OSMF) | Serveur public | Moyen : 1 requête/s au total. **Cache et limite ajoutés le 13/12** (geodeliver-ci #9) |
| Carte 3D | `tiles.openfreemap.org` | Gratuit, usage commercial autorisé, sans garantie | Faible à moyen |
| Satellite | MapTiler (clé) | Commercial, quota du compte | À vérifier (SEC-04) |
| Bibliothèques | `unpkg.com` | CDN public, empreintes SRI | Faible |

Sources : politique des tuiles OSMF (operations.osmfoundation.org/policies/tiles),
politique Nominatim (operations.osmfoundation.org/policies/nominatim),
conditions FOSSGIS (fossgis.de/arbeitsgruppen/osm-server/nutzungsbedingungen),
OpenFreeMap (openfreemap.org).

## Recommandation, par étapes

### Étape 1 — Fond de carte : passer à OpenFreeMap (coût 0)

OpenFreeMap sert déjà la vue 3D. Il est gratuit, sans clé, sans limite
annoncée, et autorise l'usage commercial ; il n'offre aucune garantie.
Il fournit des tuiles **vectorielles** : la carte 2D (Leaflet, tuiles
images) doit passer par MapLibre ou par un greffon Leaflet vectoriel.
C'est un changement de code, testable avec les tests navigateur.

### Étape 2 — Itinéraire : héberger Valhalla nous-mêmes (coût à mesurer)

Données : extraits Geofabrik des 16 pays, environ **1,7 Go** au total
(Nigeria 687 Mo, Mali 166 Mo, Côte d'Ivoire 81,7 Mo, Togo 59,8 Mo…).
Railway propose un modèle Valhalla prêt à déployer (tuiles conservées sur
un volume). Prix Railway : 10 $ par Go de mémoire et par mois, 20 $ par
vCPU et par mois, 0,15 $ par Go de volume.

**Coût non chiffré ici** : la mémoire nécessaire pour ces 16 pays n'est
pas connue sans essai. Proposition : un essai limité à la Côte d'Ivoire
(81,7 Mo) pour mesurer mémoire et temps de construction, puis
extrapolation. **Demande ton accord avant tout essai** (dépense Railway).

### Étape 3 — Fond de carte maison (CAR-02, plus tard)

Extrait Protomaps (PMTiles) de l'Afrique de l'Ouest, servi comme un
simple fichier statique (stockage objet). Style RepèreMaps, aucune
dépendance à un service tiers. Taille et coût à mesurer sur un extrait.

### Géocodage inverse

Le cache et la limite suffisent tant que le trafic est faible. Si le
nombre de captures dépasse environ une par seconde en continu, il faudra
une instance Nominatim ou Photon à nous.

## Ce qui reste à décider

1. Accord pour passer la carte 2D sur OpenFreeMap (étape 1, sans coût).
2. Accord pour un essai Valhalla sur la Côte d'Ivoire (étape 2, coût Railway limité).
