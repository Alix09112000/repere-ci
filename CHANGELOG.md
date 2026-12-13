# Journal des modifications

## 2026-12-13

### Corrigé
- **Catalogue ArcGIS** : `validateCatalog()` refuse désormais un catalogue où un pays n'a aucune ville, et nomme les pays concernés (FIA-02). Quatre tests de régression ; deux échouaient avant le correctif.
- **CI** : le test `arcgis-name-types` utilisait des codes pays fictifs refusés depuis 74c7dc7 ; `main` était en échec depuis le 25/11/2026 (FIA-01).
- **Sécurité** : échappement HTML des données API et utilisateur dans les popups et listes de signalements (XSS stockée) ; identifiants convertis en nombre dans les `onclick` (SEC-01). Trois tests.
- **CI** : déclenchement sur tout fichier JS, HTML ou CSS et vérification syntaxique de `repere-api.js`, `repere-maps.js`, des modules satellite et de `sw.js`.

### Ajouté
- `BACKLOG.md` : tâches priorisées avec statuts, critères d'acceptation et blocages.
