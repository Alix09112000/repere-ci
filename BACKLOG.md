# Backlog — RepèreMaps Afrique de l'Ouest

Mis à jour le 28 décembre 2026 (v129). L'avancement se mesure en tâches et critères d'acceptation, pas en pourcentages.

**Statuts** : À faire · En cours · Bloqué · Implémenté mais non testé · Testé · Déployé · Validé en conditions réelles.
**Priorités** : P0 critique · P1 important · P2 après stabilisation · P3 commercialisation.

## Infrastructure en place (vérifiée le 28/12/2026, sauf mention contraire)

| Élément | Adresse ou emplacement | État |
| --- | --- | --- |
| Application (GitHub Pages) | https://reperemaps.com | v129, déployée depuis `main` ; appelle l'API Railway |
| API GeoDeliver (FastAPI) | https://api-production-0a0674ae.up.railway.app — dépôt privé `geodeliver-ci` | Déployé sur Railway depuis `main` (0c1ac6c, 26/12) ; aussi sur https://api.reperemaps.com |
| Site + copie de Repère | https://site-production-ec479983.up.railway.app/repere/ | Déployé sur Railway depuis `main` |
| Base | Neon `geodeliver-ci` (Francfort), PostgreSQL 18, PostGIS 3.6.4 | 136 946 lieux OSM, 4 GeoCodes (chiffres du 13/12) |
| Ancienne API Render | https://geodeliver-ci.onrender.com | Suspendue (facturation) depuis le 01/12/2026 |
| Tests | `node --test tests/*.test.cjs` + `node scripts/export-arcgis-geojson.cjs --check` | 241/241 sur `main` (28/12/2026) |
| CI | `routing-tests.yml`, `e2e-tests.yml`, `ios.yml` | Routage et navigateur verts sur la v129. iOS v129 : échec sans rapport avec le code, GitHub n'a pas attribué de machine macOS ; relancé le 28/12. Dernière compilation iOS réussie : v128 |

## Tâches

### Chantier 1 — Fiabilité

| ID | Tâche | Prio | Statut | Critères d'acceptation | Tests | Dépend de | Commit / PR |
| --- | --- | --- | --- | --- | --- | --- | --- |
| FIA-01 | Réparer le test `arcgis-name-types` cassé par 74c7dc7 (codes fictifs) | P0 | Déployé | CI verte sur `main` | Suite complète | — | 3f43d3d |
| FIA-02 | `validateCatalog()` : chaque pays doit avoir au moins une ville | P0 | Déployé | Un pays sans ville est refusé et nommé ; données réelles acceptées | `arcgis-country-city-coverage.test.cjs` (4 tests, 2 échouent sans le correctif) | — | 73fcceb (PR #26) |
| FIA-03 | Tests navigateur Playwright des parcours (recherche, capture, signalement, itinéraire) | P0 | En place le 13/12 (7 parcours ; itinéraire et guidage restent à couvrir) | Parcours joués en CI avec API simulée | Playwright | — | — |
| FIA-04 | Environnement de développement distinct de la production | P1 | À faire | Branche + service Railway « staging » + base Neon de branche | Déploiement de test | INF-02 | — |
| FIA-05 | Journalisation des erreurs côté client | P1 | Implémenté (`repere-erreurs.js`, onglet « erreurs » de `admin/verifier.html`) | Erreurs JS remontées sans données personnelles | Test unitaire | FIA-04 | — |
| FIA-06 | Fermer la PR #24 (cache v21) devenue sans objet | P2 | À faire (décision fondateur) | `main` contient déjà les 4 fichiers qu'elle ajoutait | — | — | — |

### Chantier 12 — Sécurité

| ID | Tâche | Prio | Statut | Critères d'acceptation | Tests | Dépend de | Commit / PR |
| --- | --- | --- | --- | --- | --- | --- | --- |
| SEC-01 | Échapper les données API et utilisateur injectées en HTML (XSS stockée via commentaires) | P0 | Déployé | Commentaire piégé affiché comme texte | 3 tests + vérification Chrome (code exécuté sur `main`, plus après) | — | a98e206 |
| SEC-02 | Contrôle d'intégrité (SRI) des bibliothèques CDN | P0 | Testé | Empreinte faussée = chargement bloqué | Vérification Chrome | — | PR #25 |
| SEC-03 | Quota par appareil et par IP sur la clé publique, côté API | P0 | Déployé (par IP ; geodeliver-ci #3) | Au-delà du seuil : 429 | Test API | — | — |
| SEC-04 | Vérifier la restriction de domaine de la clé MapTiler | P1 | Bloqué (accès compte MapTiler) | Clé refusée hors domaines autorisés | Manuel | — | — |
| SEC-05 | Route d'effacement réel des données (obligation ARTCI) | P1 | Implémenté mais non testé : `DELETE /citoyens/moi` est en ligne et efface compte, points et GeoCodes ; les propositions et signalements, liés à l'appareil, restent | `DELETE /citoyens/moi` efface positions et contributions | Test API à écrire | — | — |
| SEC-06 | Politique de confidentialité publiée | P1 | Déployé (`confidentialite.html`, `effacer.html`) | Page accessible depuis l'application | — | SEC-05 | — |
| SEC-07 | Pages d'administration : XSS par nom de lieu piégé, règle CSP | P0 | Déployé (v128) | Un nom piégé reste du texte | `admin-surete.test.cjs`, `verifier.e2e.cjs` | — | ef38a05 |
| SEC-08 | Administration : sessions de 8 h, code à 6 chiffres, essais limités, journal | P1 | Pages déployées (v129) ; serveur testé (219/219) mais PAS en ligne, en attente de la réponse d'Apple | `/admin/session` répond en production et `ADMIN_TOTP` est défini | `test_administration.py` | — | repere-ci #136, geodeliver-ci #58 |
| SEC-09 | Retirer l'ancienne authentification par clé seule | P1 | Testé, à fusionner après SEC-08 | Sans session du serveur, on n'entre pas | `verifier.e2e.cjs` | SEC-08 | branche `admin-session-stricte` |

### Chantier 7 — Infrastructure

| ID | Tâche | Prio | Statut | Critères d'acceptation | Tests | Dépend de | Commit / PR |
| --- | --- | --- | --- | --- | --- | --- | --- |
| INF-01 | Migrer l'API de Render vers Railway + Neon | P0 | Déployé | `/docs` et `/lieux/stats` répondent | Vérifié le 13/12 | — | geodeliver-ci PR #2 |
| INF-02 | Faire pointer l'application GitHub Pages vers l'API Railway | P0 | Déployé | Appels CORS acceptés depuis GitHub Pages | Test navigateur | INF-01 | PR #25 |
| INF-03 | Basculer les services Railway de `migration-railway` vers `main` | P0 | Déployé | Déploiements depuis `main` | Healthcheck | INF-01 | — |
| INF-04 | Décider du sort des services Render suspendus | P2 | À faire (décision fondateur) | — | — | INF-03 | — |
| INF-05 | Remplacer les serveurs publics de démonstration (Valhalla FOSSGIS, OSRM démo, tuiles OSM) par des services sous contrat ou auto-hébergés | P1 | Étude faite le 13/12 (`docs/SERVICES-EXTERNES.md`) ; Nominatim mis en conformité (geodeliver-ci #9) ; étapes 1 et 2 en attente d'accord | Aucun service de démonstration en production | Charge | — | — |
| INF-06 | Domaine personnalisé | P2 | Déployé (reperemaps.com, api.reperemaps.com) | HTTPS valide sur le domaine | — | — | — |

### Chantier 4 et 8 — Recherche et adressage

| ID | Tâche | Prio | Statut | Critères d'acceptation | Tests | Dépend de | Commit / PR |
| --- | --- | --- | --- | --- | --- | --- | --- |
| ADR-01 | Lever la restriction Côte d'Ivoire (client `repere-api.js` + serveur `geocode.BORNES_CI`) au profit des frontières des 16 pays | P0 | Déployé le 13/12 (geodeliver-ci #5, repere-ci #27) | Capture acceptée à Lomé et Dakar, refusée hors des 16 pays | Tests client + API | ADR-02 | — |
| ADR-02 | Format de GeoCode multi-pays (préfixe pays), compatible avec les codes existants | P0 | Déployé le 13/12 — option C (`PAYS-VILLE-cellule`), voir geodeliver-ci `GEOCODE-v3.md` | Décodage des anciens et nouveaux codes | Tests de décodage | — | — |
| ADR-03 | Étudier Open Location Code comme base du code d'adresse | P1 | À faire | Note de décision dans `docs/` | — | — | — |
| ADR-04 | Recherche par coordonnées GPS saisies | P1 | Fait le 13/12 | « 5.36, -4.01 » centre la carte | Test unitaire | — | — |
| ADR-05 | Tolérance aux fautes de frappe dans la recherche locale | P1 | Fait le 13/12 (villes du catalogue côté client ; lieux côté API via pg_trgm, geodeliver-ci #7) | « yamousoukro » trouve Yamoussoukro | Test unitaire | — | — |
| ADR-06 | Géocodage régional : comparer Nominatim, Photon, Pelias (licences, auto-hébergement, coût) | P1 | À faire | Note de décision | — | — | — |
| ADR-07 | Import OSM des lieux pour Lomé et Dakar | P1 | Fait le 13/12 (geodeliver-ci #6) | `/lieux/stats` par ville pilote | Test API | ADR-01 | — |

### Chantier 5 — Navigation

| ID | Tâche | Prio | Statut | Critères d'acceptation | Tests | Dépend de | Commit / PR |
| --- | --- | --- | --- | --- | --- | --- | --- |
| NAV-01 | Mode moto (Valhalla `motorcycle`) | P1 | Testé (v75, données d’exemple ; essai réel à faire) | Itinéraire moto calculé et affiché | Tests de requête | — | — |
| NAV-02 | Guidage vocal et recalcul testés sur appareils réels | P1 | À faire | Essai terrain documenté | Manuel | — | — |
| NAV-03 | Mention explicite « durée sans trafic » | P1 | À faire | Libellé affiché sous chaque durée | Test UI | — | — |

### Chantier 6 — Cartographie

| ID | Tâche | Prio | Statut | Critères d'acceptation | Tests | Dépend de | Commit / PR |
| --- | --- | --- | --- | --- | --- | --- | --- |
| CAR-01 | Remplacer le fond CARTO (« API KEY REQUIRED ») | P0 | Déployé | Plus aucune tuile CARTO | Vérifié visuellement par le fondateur | — | PR #25 |
| CAR-02 | Tuiles vectorielles auto-hébergées (PMTiles, style RepèreMaps), Côte d'Ivoire d'abord | P1 | Déployé le 13/12 (16 pays ; polices et icônes encore servies par protomaps.github.io) | Fond servi depuis notre stockage | Test navigateur | INF-05 | — |
| CAR-03 | Satellite : aligner code, test et README (code MapTiler actif, README le dit désactivé, test trompeur) | P1 | À faire (décision : activer ou non) | Test qui vérifie réellement l'état voulu | Test | SEC-04 | — |
| CAR-04 | Limites administratives (geoBoundaries / Natural Earth, licences vérifiées) | P1 | À faire | Couche affichable, source documentée | Test données | — | — |

### Chantier 2 et 3 — Données et géomatique

| ID | Tâche | Prio | Statut | Critères d'acceptation | Tests | Dépend de | Commit / PR |
| --- | --- | --- | --- | --- | --- | --- | --- |
| DON-01 | Documenter les sources et licences (`docs/DATA_SOURCES.md`) | P1 | À faire | Chaque couche a source, licence, date | — | — | — |
| DON-02 | Renommer « Cap-Vert » en « Cabo Verde » (catalogue + CSV + GeoJSON régénéré) | P2 | À faire | Export resynchronisé | `--check` | — | — |
| DON-03 | Import réel dans ArcGIS Pro des exports CSV/GeoJSON | P1 | Bloqué (ArcGIS Pro non disponible ici) | Import réussi documenté | Manuel | — | — |
| DON-04 | Reconstituer les GeoCodes perdus (~840, base Render supprimée) | P2 | À faire | Sources identifiées | — | ADR-02 | — |

### Chantier 9 — Contributions

| ID | Tâche | Prio | Statut | Critères d'acceptation | Tests | Dépend de | Commit / PR |
| --- | --- | --- | --- | --- | --- | --- | --- |
| CON-01 | Comptes réels (points conservés en changeant de téléphone) | P1 | À faire | Connexion multi-appareils | Test API | SEC-05 | — |
| CON-02 | Modération des contributions | P1 | À faire | File de validation côté serveur | Test API | CON-01 | — |
| CON-03 | Endpoint de classement réel (`/citoyens/classement` existe côté API : à brancher et vérifier) | P2 | À faire | Rang affiché = rang serveur | Test API | CON-01 | — |

## Documentation et maintenance

| ID | Tâche | Prio | Statut |
| --- | --- | --- | --- |
| DOC-01 | Réécrire le README pour RepèreMaps (il décrit encore « Repère CI, six écrans ») | P2 | À faire |
| DOC-02 | Consolider les six feuilles de style superposées et la copie `preview/repere-refonte.css` | P2 | À faire |
| DOC-03 | Découper `repere-app.js` (2 116 lignes) en modules | P2 | À faire |
