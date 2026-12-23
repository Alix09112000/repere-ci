# Fonds de carte RepèreMaps (CAR-02)

- `reperemaps-style.json` : style MapLibre v0.2 validé par le fondateur le 13/12/2026
  (bleu nuit, émeraude, blanc ; noms en français). Basé sur le style « light » de
  Protomaps (licence BSD), données © les contributeurs OpenStreetMap (ODbL).
- `palette-jour.cjs` et `autoroutes.cjs` : couleurs de jour (v90, validées le 23/12/2026) et
  bordures des voies rapides, appliquées par-dessus le style de base.
- `generer-style.cjs` : régénère le style (`npm i @protomaps/basemaps`, puis
  `node generer-style.cjs <url-pmtiles> sortie.json`).

## Données

Fichier `afrique-ouest.pmtiles`, découpé de la planète Protomaps du 13/12/2026 :
```
pmtiles extract https://build.protomaps.com/20261213.pmtiles afrique-ouest.pmtiles --bbox=-25.42,4.22,16.03,27.34
```
Côte d'Ivoire seule (`--bbox=-8.67,4.29,-2.45,10.78`) : 223 Mo.

## À faire avant la mise en production

1. ~~Héberger `afrique-ouest.pmtiles`~~ : fait le 13/12, service Railway `tuiles`
   (`https://tuiles-production.up.railway.app/afrique-ouest.json`, geodeliver-ci `tuiles/`).
2. Héberger aussi les polices (`glyphs`) et les icônes (`sprite`), aujourd'hui servies
   par protomaps.github.io.
3. Brancher `FOND_VECTORIEL.style` (repere-api.js) sur ce style.

## Prévisualiser en local

```
pmtiles serve . --cors=* --public-url=http://localhost:8080
```
puis, dans Maputnik, remplacer l'URL de la source par `http://localhost:8080/ci.json`.
