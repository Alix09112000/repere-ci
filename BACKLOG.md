# Backlog — RepèreMaps Afrique de l'Ouest

Mis à jour le 30 décembre 2026 (v140, `e0ebd84`). L'avancement se mesure en tâches et critères d'acceptation, pas en pourcentages.

**Statuts** : À faire · En cours · Bloqué · Implémenté mais non testé · Testé · Déployé · Validé en conditions réelles.
**Priorités** : P0 critique · P1 important · P2 après stabilisation · P3 commercialisation.

## Ce qui est prouvé, et ce qui ne l'est pas (30/12/2026)

**Validé sur les services réels** : une demande a été faite au vrai serveur et la réponse contrôlée. **Testé** : essai automatique, avec réponses simulées ou base jetable. **Documenté seulement** : le code ou le fichier existe, personne ne l'a vu fonctionner en vrai.

| Domaine | Niveau | Preuve | Ce qui manque |
| --- | --- | --- | --- |
| Recherche d'une ville, 16 pays | Validé sur les services réels | `validation/pays-en-ligne.cjs`, exécution 52773178059 : 152 essais, 0 échec. Premier passage le même jour : 22 échecs | Une seconde ville par pays, pas toutes |
| Pharmacies, lieux et adresse autour de la grande ville, 16 pays | Validé sur les services réels | Même exécution | Hors de la Côte d'Ivoire, seule la grande ville a ses lieux (17 villes importées) |
| Itinéraires voiture, moto, vélo, pied, 16 pays | Validé sur les services réels, notre serveur seulement | Même exécution : extrémités, longueur, vitesse, consignes | Personne n'a suivi ces trajets sur place. Durées sans trafic |
| Pays et GeoCodes, 16 pays | Testé | `repere-reference-pays.test.cjs`, `test_reference_pays.py` contre Natural Earth | — |
| Administration : refus sans accès | Validé sur les services réels | Même exécution : 8 demandes refusées (403) | — |
| Administration : code, sessions, journal, blocage | Testé ; ouverture réelle le 29/12 | `test_administration.py`, journal | — |
| Compteur d'installations | Testé | `parcours.e2e.cjs`, `test_mesure.py` | Ordre de grandeur, voir MES-01 |
| Cache hors ligne | Testé sur Chromium, vrai service worker | `horsligne.e2e.cjs` | Vrai téléphone en mode avion ; Safari |
| API professionnelle `/v1` | Testé | `test_cles.py`, `test_confidentialite_reperes.py` | Aucun code créé par un client à ce jour |
| Contributions et modération | Testé ; peu d'usage réel (1 lieu proposé, 1 signalement) | `test_propositions.py`, `test_moderation.py` | Usage par de vrais habitants |
| Effacement d'un compte | Testé | `test_effacement_compte.py` | — |
| IA (lecture d'adresse) | Documenté seulement : **coupée en production**, aucune clé | `test_ia.py`, réponse simulée : ne dit rien de la qualité | Clé, budget, et un jeu d'adresses réelles pour juger |
| ArcGIS Pro | Documenté seulement | Fichiers contrôlés contre la référence | Import réel dans ArcGIS Pro (DON-03) |
| Compilation iPhone | Compilé (V139, exécution 52605684770) | `ios.yml` | Ce n'est pas un essai de guidage |
| Compilation Android | Compilé et ouvert sur téléphone virtuel (V139, exécution 52768137932, `78864c0`) | `android.yml` | Vrai téléphone ; pas publié sur Google Play |

## Infrastructure en place (vérifiée le 29/12/2026, sauf mention contraire)

| Élément | Adresse ou emplacement | État |
| --- | --- | --- |
| Application (GitHub Pages) | https://reperemaps.com | Déployée depuis `main` ; appelle l'API Railway |
| API GeoDeliver (FastAPI) | https://api-production-0a0674ae.up.railway.app — dépôt privé `geodeliver-ci` | Déploiement réussi de `9cebf02` (#61), puis `54ef83f` (#62), le 30/12 ; aussi sur https://api.reperemaps.com |
| Site + copie de Repère | https://site-production-ec479983.up.railway.app/repere/ | Déployé sur Railway depuis `main` |
| Base | Neon `geodeliver-ci` (Francfort), PostgreSQL 18.7 | 258 789 lieux, 22 repères (comptés le 29/12). Copie quotidienne gardée 7 jours ; restauration réelle jamais essayée |
| Ancienne API Render | https://geodeliver-ci.onrender.com | Suspendue (facturation) depuis le 01/12/2026 |
| Tests | `npm test`, `npm run test:e2e`, `pytest` (geodeliver-ci) | Au 30/12 : unitaires 320/320 ; navigateur 107/107 avec MapLibre, 107/107 avec Leaflet, WebKit 105 réussis et 2 non joués ; serveur 290/290 |
| CI | `routing-tests.yml`, `e2e-tests.yml`, `ios.yml`, `android.yml` | Routage, Chromium et WebKit verts sur la PR #147. Android vert sur la v136 (compilation et ouverture sur téléphone virtuel). iOS vert sur V134 (`68d1949`), V135 (relancée), V137 (`503f6ba`) et V138 (`30958e4`), qui contiennent tout le code de V136. V136 seule (`2084b85`) : aucun Mac attribué, jamais compilée |

## Tâches

### Chantier 1 — Fiabilité

| ID | Tâche | Prio | Statut | Critères d'acceptation | Tests | `npm test`, `npm run test:e2e`, `pytest` (geodeliver-ci) | Au 30/12 : unitaires 320/320 ; navigateur 107/107 avec MapLibre, 107/107 avec Leaflet, WebKit 105 réussis et 2 non joués ; serveur 290/290 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| FIA-01 | Réparer le test `arcgis-name-types` cassé par 74c7dc7 (codes fictifs) | P0 | Déployé | CI verte sur `main` | Suite complète | — | 3f43d3d |
| FIA-02 | `validateCatalog()` : chaque pays doit avoir au moins une ville | P0 | Déployé | Un pays sans ville est refusé et nommé ; données réelles acceptées | `arcgis-country-city-coverage.test.cjs` (4 tests, 2 échouent sans le correctif) | — | 73fcceb (PR #26) |
| FIA-03 | Tests navigateur Playwright des parcours (recherche, capture, signalement, itinéraire) | P0 | Testé : 107 parcours, API simulée | Parcours joués en CI avec API simulée | `tests-e2e/` (Chromium, WebKit, Leaflet) | — | — |
| FIA-04 | Environnement de développement distinct de la production | P1 | À faire | Branche + service Railway « staging » + base Neon de branche | Déploiement de test | INF-02 | — |
| FIA-05 | Journalisation des erreurs côté client | P1 | Implémenté (`repere-erreurs.js`, onglet « erreurs » de `admin/verifier.html`) | Erreurs JS remontées sans données personnelles | Test unitaire | FIA-04 | — |
| FIA-06 | Fermer la PR #24 (cache v21) devenue sans objet | P2 | Fait : fermée sans fusion | PR fermée sans fusion | Comparaison du 29/12 | — | — |
| FIA-07 | Mode hors ligne essayé avec le vrai service worker | P0 | Testé sur Chromium ; pas sur un vrai téléphone | L'appli redémarre sans réseau ; aucune réponse de l'API dans le cache | `horsligne.e2e.cjs` | — | PR #147 |
| FIA-08 | Une mise à jour rangeait un fichier de l'ancienne version dans le nouveau cache | P1 | Déployé (v138) | L'essai de mise à jour échoue sans le correctif | `horsligne.e2e.cjs` | — | PR #147 |
| FIA-09 | Compilation iPhone : GitHub n'attribue pas toujours de Mac | P1 | Surveillé. Échecs V131, V132, V133, V135, V136 : 0 étape exécutée, « The job was not acquired by Runner ». V135 réussit une fois relancée, sans changer le code | Chaque version publiée a une compilation réussie | `ios.yml` | — | PR #139 fermée |
| FIA-10 | Validation hebdomadaire des services réels, 16 pays | P0 | Déployé (lundi, et à chaque changement du routage) | 0 échec | `validation-pays.yml` | — | PR #151 |

### Chantier 12 — Sécurité

| ID | Tâche | Prio | Statut | Critères d'acceptation | Tests | `npm test`, `npm run test:e2e`, `pytest` (geodeliver-ci) | Au 30/12 : unitaires 320/320 ; navigateur 107/107 avec MapLibre, 107/107 avec Leaflet, WebKit 105 réussis et 2 non joués ; serveur 290/290 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| SEC-01 | Échapper les données API et utilisateur injectées en HTML (XSS stockée via commentaires) | P0 | Déployé | Commentaire piégé affiché comme texte | 3 tests + vérification Chrome (code exécuté sur `main`, plus après) | — | a98e206 |
| SEC-02 | Contrôle d'intégrité (SRI) des bibliothèques CDN | P0 | Testé | Empreinte faussée = chargement bloqué | Vérification Chrome | — | PR #25 |
| SEC-03 | Quota par appareil et par IP sur la clé publique, côté API | P0 | Déployé (par IP ; geodeliver-ci #3) | Au-delà du seuil : 429 | Test API | — | — |
| SEC-04 | Vérifier la restriction de domaine de la clé MapTiler | P1 | Bloqué (accès compte MapTiler) | Clé refusée hors domaines autorisés | Manuel | — | — |
| SEC-05 | Route d'effacement réel des données (obligation ARTCI) | P1 | Testé : compte, points, GeoCodes et détails effacés, les autres comptes intacts. Les repères créés sans compte, les propositions et les signalements sont liés au téléphone et restent | `DELETE /citoyens/moi` efface positions et contributions | `test_effacement_compte.py` | — | — |
| SEC-06 | Politique de confidentialité publiée | P1 | Déployé (`confidentialite.html`, `effacer.html`) | Page accessible depuis l'application | — | SEC-05 | — |
| SEC-07 | Pages d'administration : XSS par nom de lieu piégé, règle CSP | P0 | Déployé (v128) | Un nom piégé reste du texte | `admin-surete.test.cjs`, `verifier.e2e.cjs` | — | ef38a05 |
| SEC-08 | Administration : sessions de 8 h, code à 6 chiffres, essais limités, journal | P1 | Déployé (serveur `21d1b29`). Code à 6 chiffres actif depuis le 29/12, 23 h 08 UTC : 1 code consommé en base, ouverture réussie au journal à 23 h 10 UTC | `ADMIN_TOTP` défini et une ouverture avec code au journal | `test_administration.py` | Fondateur | repere-ci #136, geodeliver-ci #58 |
| SEC-09 | Pages d'administration : ne plus jamais garder la clé | P1 | Déployé (v137) | Sans session du serveur, on n'entre pas | `verifier.e2e.cjs` (2 essais, en échec avec l'ancien code) | SEC-08 | PR #138, 503f6ba |
| SEC-10 | Le serveur accepte encore la clé seule dans `X-Admin-Key` tant que `ADMIN_TOTP` est absent | P1 | Fait par configuration : `ADMIN_TOTP` défini en production. Refus de la clé seule prouvé par l'essai automatique, pas par une demande en production | La clé seule reçoit 403 | `test_administration.py` | SEC-08 | — |
| SEC-11 | Ancienne page `admin.html` de geodeliver-ci : garde la clé dans localStorage | P1 | Déployé : la page efface la clé gardée et renvoie vers /admin | Aucune clé dans le navigateur | — | SEC-10 | geodeliver-ci #60, 1e9d51e |
| SEC-12 | Compteurs : le jeton du compte partait avec la demande pour les personnes connectées | P0 | Déployé (v138). Le serveur ne l'enregistrait pas ; la table n'a que jour, origine, genre, nombre | Aucun en-tête Authorization vers `/mesure` | `parcours.e2e.cjs`, en échec avec l'ancien code | — | PR #147 |

### Mesure de fréquentation

| ID | Tâche | Prio | Statut | Limites connues |
| --- | --- | --- | --- | --- |
| MES-01 | Compteur d'installations (site installé) | P2 | Testé : une fois par appareil, essai par jour en cas d'échec | Ordre de grandeur, pas un nombre exact. Recompte si la personne efface ses données ou change de navigateur, ou si la réponse du serveur se perd. Le serveur ne déduplique pas : une demande fabriquée compte aussi. L'appli de l'App Store n'est pas comptée. La date est celle de la première ouverture depuis le 28/12 |

### Chantier 7 — Infrastructure

| ID | Tâche | Prio | Statut | Critères d'acceptation | Tests | `npm test`, `npm run test:e2e`, `pytest` (geodeliver-ci) | Au 30/12 : unitaires 320/320 ; navigateur 107/107 avec MapLibre, 107/107 avec Leaflet, WebKit 105 réussis et 2 non joués ; serveur 290/290 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| INF-01 | Migrer l'API de Render vers Railway + Neon | P0 | Déployé | `/docs` et `/lieux/stats` répondent | Vérifié le 13/12 | — | geodeliver-ci PR #2 |
| INF-02 | Faire pointer l'application GitHub Pages vers l'API Railway | P0 | Déployé | Appels CORS acceptés depuis GitHub Pages | Test navigateur | INF-01 | PR #25 |
| INF-03 | Basculer les services Railway de `migration-railway` vers `main` | P0 | Déployé | Déploiements depuis `main` | Healthcheck | INF-01 | — |
| INF-04 | Décider du sort des services Render suspendus | P2 | À faire (décision fondateur) | — | — | INF-03 | — |
| INF-05 | Remplacer les serveurs publics de démonstration (Valhalla FOSSGIS, OSRM démo, tuiles OSM) par des services sous contrat ou auto-hébergés | P1 | En cours : cartes et itinéraires sur nos serveurs. OSRM et FOSSGIS (démonstration, sans garantie) ne servent plus que de secours. `docs/SERVICES-EXTERNES.md` décrit l'état du 13/12, à réécrire | Aucun service de démonstration en production | Charge | — | — |
| INF-06 | Domaine personnalisé | P2 | Déployé (reperemaps.com, api.reperemaps.com) | HTTPS valide sur le domaine | — | — | — |

### Chantier 4 et 8 — Recherche et adressage

| ID | Tâche | Prio | Statut | Critères d'acceptation | Tests | `npm test`, `npm run test:e2e`, `pytest` (geodeliver-ci) | Au 30/12 : unitaires 320/320 ; navigateur 107/107 avec MapLibre, 107/107 avec Leaflet, WebKit 105 réussis et 2 non joués ; serveur 290/290 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| ADR-01 | Lever la restriction Côte d'Ivoire (client `repere-api.js` + serveur `geocode.BORNES_CI`) au profit des frontières des 16 pays | P0 | Déployé le 13/12 (geodeliver-ci #5, repere-ci #27) | Capture acceptée à Lomé et Dakar, refusée hors des 16 pays | Tests client + API | ADR-02 | — |
| ADR-02 | Format de GeoCode multi-pays (préfixe pays), compatible avec les codes existants | P0 | Déployé le 13/12 — option C (`PAYS-VILLE-cellule`), voir geodeliver-ci `GEOCODE-v3.md` | Décodage des anciens et nouveaux codes | Tests de décodage | — | — |
| ADR-03 | Étudier Open Location Code comme base du code d'adresse | P1 | À faire | Note de décision dans `docs/` | — | — | — |
| ADR-04 | Recherche par coordonnées GPS saisies | P1 | Fait le 13/12 | « 5.36, -4.01 » centre la carte | Test unitaire | — | — |
| ADR-05 | Tolérance aux fautes de frappe dans la recherche locale | P1 | Fait le 13/12 (villes du catalogue côté client ; lieux côté API via pg_trgm, geodeliver-ci #7) | « yamousoukro » trouve Yamoussoukro | Test unitaire | — | — |
| ADR-06 | Géocodage régional : comparer Nominatim, Photon, Pelias (licences, auto-hébergement, coût) | P1 | À faire | Note de décision | — | — | — |
| ADR-07 | Import OSM des lieux pour Lomé et Dakar | P1 | Fait le 13/12 (geodeliver-ci #6) | `/lieux/stats` par ville pilote | Test API | ADR-01 | — |
| ADR-08 | Villes secondaires introuvables dans 12 pays | P1 | Validé sur les services réels (v140) | La seconde ville de référence est trouvée | `repere-villes.test.cjs` | — | PR #151 |
| ADR-09 | « Pharmacie » ne trouvait pas les « Farmácia », ni rien au-delà de 5 km (Banjul : 9 km) | P1 | Validé sur les services réels (v140) | Une pharmacie à moins de 30 km dans les 16 grandes villes | `repere-villes.test.cjs`, `test_recherche_lieux.py` | — | PR #151, geodeliver-ci #62 |
| ADR-10 | Abuja sans aucun lieu | P1 | Validé sur les services réels | Au moins 5 lieux dans 5 km | `test_reference_pays.py` | — | geodeliver-ci #61 |
| ADR-11 | Repères dans les 16 pays entiers, lieux connus, et 4 villes de plus (Kumasi, Bobo-Dioulasso, Kano, Saint-Louis) | P1 | En ligne (v143) ; lieux connus validés dans les 16 pays, dernières catégories en cours de chargement | 5 lieux connus par pays | `validation/pays-en-ligne.cjs`, `test_osm_villes.py` | — | PR #155, geodeliver-ci #63 à #65 |
| ADR-14 | Certains lieux connus n'ont pas d'accès à vélo ou à pied sur notre serveur (port de Conakry, réserve de Banjul) | P2 | À faire | Message clair, ou point d'arrivée à l'entrée | — | — | — |
| ADR-12 | `POST /v1/geocodes` avec « repere », `/apprendre` et `/intelligence/stats` rendaient 500 : table absente en production | P0 | Testé, déployé. Pas rejoué en production, pour ne pas y créer de code | 200, 503 clair, zéro | `test_apprentissage.py`, `test_confidentialite_reperes.py` | — | geodeliver-ci #61 |
| ADR-13 | Distances des lieux proches calculées à la latitude d'Abidjan : jusqu'à 5 % d'écart est-ouest à Nouakchott | P2 | À faire | Moins de 1 % | — | — | — |

### Chantier 5 — Navigation

| ID | Tâche | Prio | Statut | Critères d'acceptation | Tests | `npm test`, `npm run test:e2e`, `pytest` (geodeliver-ci) | Au 30/12 : unitaires 320/320 ; navigateur 107/107 avec MapLibre, 107/107 avec Leaflet, WebKit 105 réussis et 2 non joués ; serveur 290/290 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| NAV-01 | Mode moto (Valhalla `motorcycle`) | P1 | Testé (v75, données d’exemple ; essai réel à faire) | Itinéraire moto calculé et affiché | Tests de requête | — | — |
| NAV-02 | Guidage vocal et recalcul testés sur appareils réels | P1 | À faire | Essai terrain documenté | Manuel | — | — |
| NAV-03 | Mention explicite « durée sans trafic » | P1 | À faire | Libellé affiché sous chaque durée | Test UI | — | — |

### Chantier 6 — Cartographie

| ID | Tâche | Prio | Statut | Critères d'acceptation | Tests | `npm test`, `npm run test:e2e`, `pytest` (geodeliver-ci) | Au 30/12 : unitaires 320/320 ; navigateur 107/107 avec MapLibre, 107/107 avec Leaflet, WebKit 105 réussis et 2 non joués ; serveur 290/290 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| CAR-01 | Remplacer le fond CARTO (« API KEY REQUIRED ») | P0 | Déployé | Plus aucune tuile CARTO | Vérifié visuellement par le fondateur | — | PR #25 |
| CAR-02 | Tuiles vectorielles auto-hébergées (PMTiles, style RepèreMaps), Côte d'Ivoire d'abord | P1 | Déployé le 13/12 (16 pays ; polices et icônes servies par le site) | Fond servi depuis notre stockage | Test navigateur | INF-05 | — |
| CAR-03 | Satellite : aligner code, test et README (code MapTiler actif, README le dit désactivé, test trompeur) | P1 | À faire (décision : activer ou non) | Test qui vérifie réellement l'état voulu | Test | SEC-04 | — |
| CAR-04 | Limites administratives (geoBoundaries / Natural Earth, licences vérifiées) | P1 | À faire | Couche affichable, source documentée | Test données | — | — |

### Chantier 2 et 3 — Données et géomatique

| ID | Tâche | Prio | Statut | Critères d'acceptation | Tests | `npm test`, `npm run test:e2e`, `pytest` (geodeliver-ci) | Au 30/12 : unitaires 320/320 ; navigateur 107/107 avec MapLibre, 107/107 avec Leaflet, WebKit 105 réussis et 2 non joués ; serveur 290/290 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| DON-01 | Documenter les sources et licences (`docs/DATA_SOURCES.md`) | P1 | À faire | Chaque couche a source, licence, date | — | — | — |
| DON-02 | Renommer « Cap-Vert » en « Cabo Verde » (catalogue + CSV + GeoJSON régénéré) | P2 | À faire | Export resynchronisé | `--check` | — | — |
| DON-03 | Import réel dans ArcGIS Pro des exports CSV/GeoJSON | P1 | Documenté, non testé : ArcGIS Pro absent de l'environnement | Import réussi documenté | Manuel | — | — |
| DON-04 | Reconstituer les GeoCodes perdus (~840, base Render supprimée) | P2 | À faire | Sources identifiées | — | ADR-02 | — |
| DON-05 | Centre de Conakry à 18 km du centre réel | P1 | Testé (v140) | Moins de 15 km de la référence | `repere-reference-pays.test.cjs` | — | PR #151 |

### Chantier 9 — Contributions

| ID | Tâche | Prio | Statut | Critères d'acceptation | Tests | `npm test`, `npm run test:e2e`, `pytest` (geodeliver-ci) | Au 30/12 : unitaires 320/320 ; navigateur 107/107 avec MapLibre, 107/107 avec Leaflet, WebKit 105 réussis et 2 non joués ; serveur 290/290 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| CON-01 | Comptes réels (points conservés en changeant de téléphone) | P1 | Testé : comptes par email et Google en ligne | Connexion multi-appareils | `test_connexion_google.py` | SEC-05 | — |
| CON-02 | Modération des contributions | P1 | Testé : file de relecture en ligne, 1 lieu réel accepté | File de validation côté serveur | `test_propositions.py`, `test_moderation.py` | CON-01 | — |
| CON-03 | Endpoint de classement réel (`/citoyens/classement` existe côté API : à brancher et vérifier) | P2 | À faire | Rang affiché = rang serveur | Test API | CON-01 | — |

## Documentation et maintenance

| ID | Tâche | Prio | Statut |
| --- | --- | --- | --- |
| DOC-01 | Réécrire le README pour RepèreMaps (il décrit encore « Repère CI, six écrans ») | P2 | Fait en partie : le README présente RepèreMaps |
| DOC-02 | Consolider les six feuilles de style superposées et la copie `preview/repere-refonte.css` | P2 | À faire |
| DOC-03 | Découper `repere-app.js` (3 818 lignes) en modules | P2 | À faire |
