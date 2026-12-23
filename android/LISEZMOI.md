# RepèreMaps pour Android

L'appli ouvre https://reperemaps.com en plein écran dans le navigateur du téléphone
(Trusted Web Activity, méthode officielle de Google). La voix, le partage, la position
et la carte hors ligne sont donc ceux du site, et une mise à jour du site arrive dans
l'appli sans repasser par Google Play.

## Compiler
Le workflow « Appli Android (compilation) » produit `app-debug.apk` (essais) et
`app-release.aab` (Google Play, non signé). Localement : `./gradlew assembleDebug`.

## Avant l'envoi à Google Play
1. Créer la clé d'envoi (`keytool -genkeypair -v -keystore envoi.jks -alias envoi -keyalg RSA -keysize 4096 -validity 10000`)
   et `android/signature.properties` (`fichier`, `motDePasse`, `alias`, `motDePasseCle`). Ni l'un ni l'autre ne va dans le dépôt.
   **Garder une copie de la clé et des mots de passe en lieu sûr.**
2. Dans Play Console, Intégrité de l'appli : copier l'empreinte SHA-256 de la clé de signature.
3. Publier `.well-known/assetlinks.json` à la racine du site avec cette empreinte, et `_config.yml`
   contenant `include: [".well-known"]` (GitHub Pages ignore sinon ce dossier).
   Tant que ce fichier manque, une barre d'adresse reste visible en haut de l'appli.
