# Journal des modifications

## v147 — Se faire connaître

- Appli iPhone : la fenêtre de note d'Apple est demandée après deux moments réussis (arrivée, repère envoyé), au plus tous les 120 jours. « Noter l'application » dans Profil. Actif dès la prochaine version envoyée à Apple.
- Trois pages pour les recherches Google : envoyer son adresse à un livreur, pharmacies et marchés d'Abidjan par quartier (OpenStreetMap). Liées depuis /decouvrir et ajoutées au plan du site.

## v146 — Retours d'un testeur

- Mon repère : rien n'est créé avant « Créer mon lien ». Revenir en arrière ramène à la carte et garde ce qui est écrit.
- Supprimer un repère coupe vraiment son lien : la page répond « Ce lien n'existe plus ». Possible aussi pour un repère de compte.
- GPS refusé : message utile, aucun « Votre position » inventé, « Itinéraire » demande tout de suite d'où partir.
- Placer sa porte sans GPS : la carte part de la ville la plus proche au lieu de rester au large.
- Un quartier s'ouvre de plus haut qu'une boutique ; distances avec une virgule ; l'aéroport n'apparaît qu'une fois.
- Accueil : « Chargement des repères… » pendant le chargement, « Pas de connexion » sans réseau.
- L'invitation à installer est dans le panneau du bas, elle ne recouvre plus rien. /installer montre aussi les étapes de l'autre téléphone.
- Fiche d'un lieu : horaires et téléphone quand OpenStreetMap les donne.
- Points : les mêmes niveaux dans Profil et dans Contribuer. Petits écrans : les onglets ne se touchent plus.
- /decouvrir : plus de passage sans texte, et « Créer mon repère » dès le premier écran.

## v145 — Comprendre, placer, envoyer

- Première ouverture : un exemple de repère montre à quoi il sert, avant de demander de placer sa porte.
- Placer sa porte : la carte s'ouvre en vue satellite, sauf réseau lent ou économie de données. « Plan » reste à un appui.
- Après la création : « À qui l'envoyer ? » (livreur, famille, invités, client) écrit la première phrase du message, visible avant l'envoi.
- Les envois par « Copier le lien » et depuis Enregistrés sont maintenant comptés comme partages.
- Mots plus simples : « code de repère » au lieu de « GeoCode », « à 134 m » au lieu de « 134 m du centre ».

## v144 — Une vue 3D plus claire

- Les noms passent au-dessus des bâtiments : ils étaient coupés par les murs.
- Le jour, bâtiments crème et façades douces au lieu de gris foncé. Ils montent du sol quand on se rapproche.
- La nuit, les bâtiments en relief sont gris-bleu au lieu de blancs : les noms de rues et les numéros se lisent.
- Sur téléphone, les boutons « Réorienter » et « Incliner » passent sous le globe. Ils étaient cachés derrière lui.
- De tout près, la carte annonce les lieux à moins de 600 m au lieu de dire « Pas encore de lieux ici ».

## v143 — Des repères dans les 16 pays

- Vu de loin, un pays montre ses lieux connus : monuments, musées, stades, gares, aéroports, parcs.
- Hors des grandes villes, l'appli affiche maintenant les lieux des 16 pays (villes, marchés, hôtels, pharmacies, santé, stations, banques).
- Deux filtres de plus : « Hôtels » et « Lieux connus ». « Hôtel » se demande aussi à l'Assistant.

## v142 — Voir un pays

- Le bouton globe montre le pays en entier, au-dessus du panneau du bas, avec ses couleurs. Le sud du Bénin était caché.
- Dans le profil, choisir la couleur d'un pays amène la carte sur ce pays quand on est hors des 16 pays.
- Le message « Repères disponibles en Côte d'Ivoire, à Lomé et à Dakar » était périmé : il dit maintenant de se rapprocher d'une ville.

## v141 — Compteur de visites

- Le téléphone virtuel qui vérifie l'appli Android comptait une visite à chaque passage. Il n'est plus compté.
- Tableau de bord : les tuiles « pannes » et « lieux proposés » mènent à leur liste. Le texte ne déborde plus de la tuile de la page animée.

## v140 — Validation pays par pays

- Recherche : les villes secondaires des 16 pays se trouvent par leur nom (Parakou, Thiès, Ségou, Nouadhibou…). Une validation sur les services réels montrait qu'elles manquaient dans 12 pays. Source : Natural Earth, domaine public. Ce sont des centres indicatifs, sans itinéraire proposé.
- « Pharmacie » écrit seul trouve aussi les lieux dont le nom ne contient pas le mot, comme les « Farmácia » de Bissau et de Praia. S'il n'y en a pas à 5 km, la recherche va jusqu'à 30 km.
- Abuja : les lieux OpenStreetMap de la ville sont maintenant dans la base (elle était vide).
- Conakry : le centre indicatif était à 18 km du centre réel. Corrigé dans l'appli et dans les exports ArcGIS.
- Essais ajoutés : données de référence indépendantes pour les 16 pays, et validation hebdomadaire des services réels, en lecture seule.

## v139 — Transports et plan du site

- Transports : quand aucune ligne ne relie deux points, l'appli le dit clairement, au lieu de « HTTP 400 ».
- Plan du site : date de la dernière vraie modification de chaque page. Adresse officielle ajoutée à trois pages.

## v138 — Stabilisation

- Compteurs de fréquentation : le jeton de connexion n'est plus joint à la demande. Le serveur ne l'enregistrait pas, mais il le recevait pour les personnes connectées.
- Hors ligne : une nouvelle version ne range plus dans son cache un fichier de la version précédente, resté dix minutes dans le navigateur.
- Le vrai service worker est maintenant essayé : installation, coupure du réseau, redémarrage, mise à jour.

## v137 — Administration : une session, toujours

- Les pages d'administration n'envoient la clé qu'à l'ouverture de la session. Si le serveur ne donne pas de session, elles restent fermées ; avant, elles gardaient la clé dans l'onglet.
- Côté serveur, la clé seule est encore acceptée tant que le code à 6 chiffres (`ADMIN_TOTP`) n'est pas mis en place.

## v136 — Les couleurs du pays

- Dans l'application, le logo, les boutons, le tracé du trajet et une légère teinte de la carte prennent la couleur du pays où l'on se trouve, pour les 16 pays. Le pays est trouvé sur le téléphone, rien n'est envoyé. Réglage dans Profil, « Couleurs ».
- Là où la couleur est rouge (Burkina Faso, Ghana, Guinée, Guinée-Bissau), le trajet reste vert. L'eau, les parcs et les alertes ne changent pas.
- Mes repères apparaissent sur la carte, visibles par moi seul. Les lieux publics ajoutés et vérifiés depuis moins de 30 jours sont entourés d'un anneau de couleur.

## v134 — Comptes Apple d'un autre pays

- Quand l'App Store répond « non disponible dans votre pays », la page d'installation et le bandeau expliquent comment installer depuis Safari.

## v133 — Sur l'App Store

- Sur iPhone, « Installer » ouvre l'App Store, dans l'appli web comme sur la page des codes QR.

## v132 — Codes QR

- `reperemaps.com/installer` : une seule adresse pour les codes QR imprimés, qui propose la bonne installation selon l'appareil.

## v131 — Compteur d'installations

- Les installations sont comptées une fois par appareil (Android, iPhone, ordinateur) et visibles dans le tableau de bord. Aucun identifiant n'est envoyé.

## v130 — Le premier pas

- Réseau faible : un fichier qui manque est redemandé sur place au lieu de recharger toute la page ; les fichiers déjà reçus s'ouvrent sans attendre le réseau.
- Première ouverture : une seule question, « Où est votre porte ? », avec « Ajouter un commerce du quartier » en deuxième choix.
- Écran final d'un repère : « Ajouter une photo du portail » quand il n'y en a pas, et un accès pour ajouter un commerce du quartier.

## v129 — Sessions d'administration

- L'onglet garde un jeton de 8 heures à la place de la clé, avec un code à 6 chiffres si le propriétaire l'a mis en place sur le serveur. « Fermer la session » la ferme aussi sur le serveur.
- Tant que le serveur ne connaît pas les sessions, la clé fonctionne comme avant.

## v128 — Page d'administration protégée

- Un nom de lieu piégé pouvait faire exécuter du code dans la page « À vérifier » et lire la clé d'administration. Les textes reçus y sont maintenant toujours du texte brut.
- Règle CSP sur les deux pages d'administration : seuls les fichiers du site peuvent s'exécuter, et la page ne parle qu'à notre serveur.
- Les pages d'administration refusent de s'ouvrir dans le cadre d'un autre site.

## v127 — Signaler à la voix

- « Dites ce que vous voyez » : pendant le guidage, on touche le micro et on dit « gros embouteillage ici » ou « la route est inondée ». Le signalement part tout de suite, avec « Annuler ».
- Un autre lieu cité, une question ou la pluie demandent confirmation ; « hier » ou « il n'y a plus » n'envoient rien.

## v126 — La page du livreur

- Le message envoyé au livreur ouvre sa propre page (`livreur.html`) : arrêts dans l'ordre, heures, bouton « Y aller » qui lance le guidage, « C'est livré » ou « Client absent », bilan à renvoyer par WhatsApp.

## v125 — Plus de carré vide sur la carte

- Un morceau de carte qui échoue est redemandé, jusqu'à trois fois (appli et page de tournée).
- La page de tournée utilise la même réserve de carte que l'appli.

## v124 — Tournée : plus d'arrêt « sans route » par erreur

- Page de tournée : un trajet absent ou absurde dans le calcul groupé est redemandé avec le calcul d'itinéraire habituel.

## v123 — Prêt pour Google Play

- Page « Effacer mon compte » (`effacer.html`) : effacer son compte et ses données depuis le site, sans l'appli.
- Appui long sur l'icône aussi sur Android et dans l'appli web installée : rechercher un lieu, envoyer son repère, signaler.
- Compilation Android : paquet signé si la clé d'envoi est dans les secrets du dépôt.

## v122 — Finitions

- Règles et confidentialité : apparence de nuit et bouton Retour en haut.
- L'appli dit « vous » partout. Étiquette d'itinéraire sur une ligne.
- Guidage de nuit : boutons mieux visibles, « Signaler » en orange.

## v121 — Une vraie appli de téléphone

- L'écran reste allumé pendant le guidage, dans l'appli iPhone et dans le navigateur quand il le permet.
- Vibration à chaque virage, à l'arrivée et quand un repère est créé.
- Appli iPhone : appui long sur l'icône pour rechercher un lieu, envoyer son repère ou signaler.
- Message envoyé avec un repère : plus court, un seul lieu connu cité.

## v120 — Signaler au bon endroit

- Écran « Que se passe-t-il ? » : la marque se place là où l'on a ouvert l'écran, et non là où l'on a fini de choisir. « Envoyer » reste visible dès qu'un type est choisi.
- Profil : « Installer l'application » ne s'affiche plus dans l'appli iPhone ; le texte ne passe plus sous l'heure ; plus de lien resté vert.
- Micro pris par un appel : le message le dit.

## v119 — Contenus signalés, et la dictée dans l'appli iPhone

- Règles de publication (`regles.html`), liées depuis le Profil, la création d'un repère et la page partagée.
- Signaler une page masque aussitôt la photo et le texte pour la personne qui signale ; un bouton permet de les revoir.
- Vérification : on peut bloquer l'auteur d'un abus (ses pages sont masquées, il ne peut plus publier). Le serveur refuse les textes injurieux et les liens.
- Corrigé : « Créer mon repère » depuis une page reçue ouvrait un écran dont les boutons ne répondaient pas.
- Appli iPhone : le bouton micro de la recherche marche (module natif `Dicter.swift`, service vocal d'Apple).

## v118 — Page de tournée

- `tournee.html` : une tournée de livraison (25 arrêts au plus) se calcule en direct sur la carte, à moto ou en voiture : ordre de passage, kilomètres et temps comparés à l'ordre de la liste, heure d'arrivée à chaque arrêt, suivi animé, envoi au livreur par WhatsApp. On glisse un arrêt pour le corriger, la tournée se recalcule.
- Les arrêts sont dans l'adresse, après le « # » : rien n'est enregistré ni envoyé à notre serveur en dehors des points à relier.

## v60 — Plantages et fluidité

- Corrigé : après « Satellite », revenir à « Par défaut » ne faisait rien, et « Détaillé » s'empilait sous le satellite. Un seul aiguillage pour les trois types de carte.
- Repères dessinés par la carte elle-même (MapLibre) au lieu d'éléments HTML : regroupement en cercles numérotés, noms qui se font de la place. Mesuré sur un écran de PC : environ 18 → 27 images/s avec 200 repères, saccades 21 → 1 en 3 s.
- Toucher un repère ouvre directement sa fiche (comme Google Maps).
- Journal des erreurs : les plantages partent à l'API (/erreurs), sans position ni identifiant ; onglet « Erreurs de l'appli » dans la page de vérification.

## v59 — Domaine reperemaps.com

- L'appli est servie sur https://reperemaps.com (l'ancien lien github.io y redirige).
- Nouvelle clé satellite Esri autorisée pour reperemaps.com et www.reperemaps.com.

## v58 — Contribuer façon Google Maps

- Nouvel écran Contribuer : profil avec niveau et progression, actions Ajouter un lieu, Modifier un lieu, Signaler sur la route, Créer mon repère.
- Ajouter un lieu : on déplace la carte sous un repère fixe (fini la saisie de latitude/longitude), puis nom, catégorie, repère visible, consentement.
- Modifier un lieu : nom faux, mauvaise catégorie, mal placé, fermé, n'existe pas ; aussi depuis la fiche d'un lieu (« Suggérer une modification »).
- Les propositions partent à l'API (/propositions) et restent en attente jusqu'à relecture ; « Mes propositions » montre leur état.

## v57 — Écran Trajets façon Google Maps

- L'onglet « Trajets » et le bouton « Itinéraire » ouvrent un écran dédié : départ (« Votre position » par défaut) et destination, bouton d'inversion, modes voiture / à pied / vélo.
- Raccourcis Domicile et Travail (un appui : on y va ; appui long : changer l'adresse), et Mes lieux.
- Liste des destinations récentes (12 au plus), avec suppression une à une. Tout reste sur le téléphone.
- Départ choisi autre que sa position : aperçu du trajet seulement, le guidage part toujours de la position réelle.
- Nouvel onglet « Enregistrés » : Domicile, Travail et Mes lieux.
- Explorer hors des villes couvertes : boutons « Explorer Abidjan / Lomé / Dakar ».
- « À proximité » montre des commerces et services, plus les numéros de rue (API).

## v56 — Notre propre serveur d'itinéraires

- Les itinéraires en Côte d'Ivoire, au Togo, au Sénégal et en Gambie sont calculés par notre serveur Valhalla (Railway), construit depuis les données OpenStreetMap (miroir openstreetmap.fr).
- Si notre serveur ne répond pas en 8 s ou ne trouve pas de trajet, l'appli passe au service public FOSSGIS, puis à OSRM pour la voiture.
- `?routage=public` force le service public (diagnostic).

## 14/12/2026 — Carte de nuit (v55)

- Nouveau style `cartes/reperemaps-nuit.json` (généré par `cartes/generer-style-nuit.cjs` depuis le style « dark » de Protomaps) : bleu nuit, routes claires, textes lisibles.
- Automatique de 19 h à 6 h (heure du téléphone), vérifié toutes les 5 min ; `?nuit=1`, `?nuit=0`, `?nuit=auto`. Les traits, la 3D, « Détaillé » et le satellite se remettent en place après la bascule. Version 55.

## 14/12/2026 — Panneau Explorer simplifié (v54)

- La liste « À proximité » (8 lieux, distance au centre) passe en tête ; puis « Créer mon repère » / « Mes lieux » et un lien discret « Un lieu manque ? Ajoutez-le ».
- Retirés : boutons Itinéraire/Satellite en doublon, deux encarts « Enrichir la carte », catégories déjà présentes en haut, bandeau « REPÈRE MAPS · EXPLORER ». Sous-titre : nombre de lieux trouvés. Chevron dans le bon sens. Version 54.

## 14/12/2026 — Satellite hybride (v53)

- Avec MapLibre, l'imagerie satellite se place sous les noms de rues, de quartiers et les lieux de notre carte (vue hybride). Version 53.

## 14/12/2026 — Vue 3D sur notre carte (v52)

- Avec MapLibre, « Vue 3D » incline la carte principale et dessine nos bâtiments en relief (hauteurs OSM, sinon 6 m), aux couleurs de RepèreMaps : plus de seconde carte OpenFreeMap aux autres couleurs, les repères restent à leur place. La 3D se ferme au démarrage d'un guidage. L'ancienne vue reste le repli Leaflet. Version 52.

## 14/12/2026 — Satellite Esri World Imagery (v51)

- Clé publique ArcGIS Location Platform (Fonds de carte uniquement, limitée à alix09112000.github.io, paiement à l'usage désactivé). Satellite = Esri World Imagery ; MapTiler reste le repli. Version 51.

## 14/12/2026 — « Détaillé » aux couleurs de RepèreMaps (v50)

- Avec MapLibre, « Détaillé » n'utilise plus les images du style HOT : c'est notre carte, mêmes couleurs, avec plus de lieux, les noms des petites rues plus tôt, les numéros de rue et des bâtiments plus marqués. Les images HOT restent le repli sans WebGL. Version 50.

## 14/12/2026 — Panneau Couches refait (v49)

- « Type de carte » avec trois vignettes (Par défaut, Détaillé, Satellite), puis « Sur la carte » (Repères locaux, Vue 3D). Le bouton de ville ne recouvre plus le panneau.
- Satellite : Esri World Imagery (ArcGIS Location Platform) si une clé navigateur est renseignée dans repere-satellite-config.js, sinon MapTiler. Version 49.

## 14/12/2026 — Nouvelle carte MapLibre par défaut (v48)

- MapLibre devient le moteur de carte pour tous (carte qui tourne en guidage, cadrage du trajet). Sans WebGL, ou avec ?moteur=leaflet, l'ancien moteur reste disponible.
- La CI rejoue tous les parcours avec les deux moteurs. Version 48.

## 14/12/2026 — Guidage plus stable, carte jamais vide (v47)

- Zoom par paliers d'un demi-niveau (recul immédiat si le tronçon ne tient plus, rapprochement seulement au-delà de 0,75) ; MapLibre n'annule plus les tuiles en cours de chargement ; inclinaison maximale ramenée à 60°.
- La carte s'oriente sur la route qui arrive (3 s devant) et tourne d'au plus 30° par relevé.
- Pendant le guidage : plus d'itinéraires alternatifs ni de partie déjà faite ; plus de « Suivi GPS actif » ; feux annoncés de 15 à 300 m ; bouton Signaler rond.
- MapLibre : notre carte reste chargée sous « Détails » et « Satellite ».
- Simulation : le bandeau signale « carte vide » si aucune rue n'est dessinée pendant 6 s. Banc d'essai : vraie carte possible (REPERE_PMTILES). Version 47.

## 14/12/2026 — Guidage : flèche de manœuvre, bulle et nom de rue (v46)

- Flèche blanche dessinée sur la route au prochain virage (35 m avant, 30 m après), visible à moins de 700 m ; bulle avec le nom de la route prise, sous le carrefour, du côté opposé au virage.
- Nom de la rue où l'on roule sous la flèche de position ; flèche en chevron dans un halo.
- Un peu plus d'espace sous le bandeau dans le cadrage. Version 46.

## 14/12/2026 — Mise à jour automatique et numéro de version visible

- `version.js` / `version.json` : l'appli compare sa version à celle en ligne. À l'ouverture ou au retour sur l'onglet, elle se recharge seule une fois (jamais pendant un guidage) ; sinon un bandeau propose « Mettre à jour ». Plus de « recharge deux fois ».
- Scripts et feuilles de style chargés avec `?v=` : le navigateur ne peut plus garder un ancien fichier en cache.
- Numéro de version affiché dans le bandeau SIMULATION. `node scripts/version.cjs` change la version partout ; un test vérifie qu'elle concorde. Version 45.

## 14/12/2026 — Guidage : le trajet cadré à la taille de l'écran

- Retour à une vue à plat avec la flèche (fin de la vue 3D, des bâtiments en relief et de la voiture dessinée).
- Cadrage automatique : le tronçon jusqu'au prochain vrai virage (plus 60 m) remplit la place libre entre le bandeau et la barre du bas, d'après les dimensions réelles de l'écran. Virage loin : la carte s'éloigne ; virage proche : elle se rapproche (zoom 15 à 18,5). Au moins 12 s de route visibles devant soi.
- Flèche et trait proportionnels à la largeur de l'écran ; bouton Pays masqué pendant le guidage. Cache v44.

## 14/12/2026 — Guidage façon Google Maps

- Vue de conduite rapprochée et inclinée à 60° (zoom 18,3 en ville, 17 à 90 km/h, 18,8 au carrefour), voiture placée en bas de l'écran (~78 %).
- Voiture vue de dessus (dessin original) en mode voiture ; bâtiments en relief pendant le guidage (moteur MapLibre).
- Pastille « Puis » sous le bandeau quand la manœuvre suivante est à moins de 400 m ; vitesse actuelle en km/h en bas à gauche ; trait plus épais en conduite. Cache v43.

## 14/12/2026 — Vue de conduite plus large

- Zoom de conduite abaissé d'environ un niveau (16,3 en ville, 15 à 90 km/h, 17,3 au carrefour), inclinaison 55–65° (maximum 70°), position placée plus bas sur l'écran pour voir plus de route devant. Cache v42.

## 14/12/2026 — Vue de conduite dynamique

- En guidage, le zoom et l'inclinaison suivent la situation : 17,5 en ville, jusqu'à 15,5 et 60° à 90 km/h en ligne droite, rapprochement jusqu'à 18,5 dans les 250 m avant un virage. Changements lissés. Vitesse du GPS, sinon calculée entre deux relevés. Cache v41.

## 14/12/2026 — Appui long désactivé en guidage

- Toucher la carte pendant le guidage (zoom, rotation à deux doigts) ne change plus la destination. Hors guidage, l'appui long ignore les gestes à deux doigts. Cache v40.

## 14/12/2026 — Mode simulation de trajet

- `?simulation=1` : une fausse position part d'un point choisi (« Départ ici », par défaut le Plateau) et avance le long du trajet à la vitesse prévue (×1, ×2, ×4). Bandeau « SIMULATION » permanent ; « Quitter » le désactive.
- Aucune écriture avec une position simulée : création de repère, signalement, partage, contributions sont refusés.
- Fonctionne avec les deux moteurs de carte. Cache v39.

## 14/12/2026 — Moteur de carte MapLibre (essai)

- Nouveau `repere-carte.js` : la partie de Leaflet utilisée par l'appli, redessinée par MapLibre. Activé seulement avec `?moteur=maplibre` (mémorisé ; `?moteur=leaflet` pour revenir). Sans ce réglage, rien ne change.
- En guidage avec MapLibre : la carte tourne dans le sens de marche, s'incline (50°) et place la position dans le bas de l'écran ; retour à plat en quittant.
- Tous les parcours navigateur passent dans les deux moteurs ; la CI les rejoue avec MapLibre. Cache v37.

## 14/12/2026 — Feux et stops sur le trajet

- Pictogrammes de feux tricolores, stops et cédez-le-passage sur le tracé (données OpenStreetMap via POST /lieux/sur-trajet).
- Comptage sous le trajet (« 3 feux · 1 stop sur ce trajet »), signalé comme pouvant être incomplet.
- En guidage, le bandeau annonce le prochain feu ou stop à moins de 300 m.
- Cache v36.

## 14/12/2026 — Guidage façon appli de navigation

- Le trait restant se raccourcit à chaque position GPS (la partie faite devient discrète).
- Carte qui suit au zoom 17 ; flèche orientée dans le sens de marche (cap du téléphone, sinon calculé). La carte reste orientée au nord (Leaflet).
- Barre du bas : temps et distance restants, heure d'arrivée (sans trafic), Quitter ; « Recentrer » quand on déplace la carte.
- Nouveau parcours navigateur « guidage ». Cache v35.

## 13/12/2026 — Pictogrammes cohérents

- Émojis remplacés par un seul jeu de pictogrammes au trait (Lucide, licence ISC) : bouton Pays, catégories, marqueurs des lieux, modes de trajet, couches, flèches. Nouveau `repere-icones.js`. Cache v30.

## 13/12/2026 — Fonds de carte RepèreMaps en service (CAR-02)

- Carte principale : style RepèreMaps (`cartes/reperemaps-style.json`) sur nos propres tuiles, service Railway `tuiles` (fichier PMTiles des 16 pays, 3,25 Go, planète Protomaps du 13/12/2026).
- Repli automatique sur OpenFreeMap si notre serveur de tuiles ne répond pas (vérifié au démarrage via le TileJSON), puis sur des tuiles images sans WebGL.
- Tests navigateur : 12 parcours, dont « nos tuiles » et « nos tuiles en panne ». Cache v28.

## 13/12/2026 — Fond de carte vectoriel (INF-05, étape 1)

- Fond « Plan » en vectoriel (MapLibre dans Leaflet), style OpenFreeMap, au lieu des tuiles de tile.openstreetmap.org dont la politique interdit l'usage intensif par une application. Repli automatique sur les tuiles images si WebGL manque.
- L'adresse du style est une seule constante (`FOND_VECTORIEL`, repere-api.js) : les fonds RepèreMaps (CAR-02) s'y brancheront.
- Correctifs trouvés par les tests : `maxZoom` de la carte (exigé par le regroupement des marqueurs) ; mention ODbL transmise au contrôle d'attribution.
- Cache v27. Tests : 150 unitaires, 11 parcours navigateur.

## 13/12/2026 — Lieux trouvés malgré une faute

- L'API complète la recherche par des noms proches (geodeliver-ci #7) ; l'application les signale « Nom proche ». Cache v26.

## 13/12/2026 — Recherche : coordonnées et fautes de frappe (ADR-04, ADR-05)

- Coordonnées saisies reconnues : « 5.36, -4.01 », « 5,36 ; -4,01 », « 5.36N 4.01W », « N 5.36 W 4.01 », degrés-minutes-secondes. La carte se centre dessus ; une position hors des 16 pays est signalée.
- Villes du catalogue trouvées malgré une ou deux fautes (« yamousoukro », « abdijan », « bamko »), les correspondances exactes en premier.
- Tests : 150 unitaires, 9 parcours navigateur. Cache v25.

## 13/12/2026 — Tests navigateur (FIA-03)

- `tests-e2e/` : 7 parcours dans Chromium (Playwright), réseau entièrement simulé : chargement, recherche de GeoCode v3, nom de lieu, code mal saisi, capture à Lomé, capture refusée hors zone, signalement. Lancer `npm ci && npm run test:e2e`.
- Correctif trouvé par ces tests : le bouton « Envoyer » du signalement passait sous la barre d'onglets (écran de 390 × 844) et ne pouvait pas être touché. Marge basse ajoutée aux écrans.
- Nouveau workflow GitHub « Tests navigateur ».

## 13/12/2026 — Lieux à Lomé et Dakar (ADR-07)

- Les lieux référencés sont chargés en Côte d'Ivoire et dans les carrés de Lomé et Dakar (import serveur geodeliver-ci #6). Cache v23.

## 13/12/2026 — GeoCode v3 côté client (ADR-02)

- Position acceptée dans les 16 pays couverts (cadres de `geocode.CADRES_PAYS`), au lieu de la seule Côte d'Ivoire : localisation, navigation, signalements.
- Les lieux référencés restent limités à la Côte d'Ivoire : seuls des lieux ivoiriens sont importés dans la base.
- Recherche : codes `TG-LOM-BXKX83`, `ML-C6EK34HN` et anciens `ABI-PLAT-02HD66` reconnus.
- Correctif : « Yamoussoukro » avait la forme d'un ancien code et bloquait la recherche du lieu ; il retombe maintenant sur la recherche.
- Cache v22. Tests : 145/145.
- Dépend de geodeliver-ci PR #5 : à fusionner après elle.

## 2026-12-13

### Corrigé
- **Catalogue ArcGIS** : `validateCatalog()` refuse désormais un catalogue où un pays n'a aucune ville, et nomme les pays concernés (FIA-02). Quatre tests de régression ; deux échouaient avant le correctif.
- **CI** : le test `arcgis-name-types` utilisait des codes pays fictifs refusés depuis 74c7dc7 ; `main` était en échec depuis le 25/11/2026 (FIA-01).
- **Sécurité** : échappement HTML des données API et utilisateur dans les popups et listes de signalements (XSS stockée) ; identifiants convertis en nombre dans les `onclick` (SEC-01). Trois tests.
- **CI** : déclenchement sur tout fichier JS, HTML ou CSS et vérification syntaxique de `repere-api.js`, `repere-maps.js`, des modules satellite et de `sw.js`.

### Ajouté
- `BACKLOG.md` : tâches priorisées avec statuts, critères d'acceptation et blocages.
