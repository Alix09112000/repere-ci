// Copie les bibliothèques tierces dans vendor/ (servies par reperemaps.com et
// embarquées dans l'appli iPhone), depuis node_modules aux versions exactes
// du site. Les empreintes SRI des pages servent de contrôle : un fichier
// différent de celui d'unpkg fait échouer le script.
// Usage : npm install && node scripts/vendor.cjs
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const racine = path.join(__dirname, '..');
const FICHIERS = [
  'leaflet@1.9.4/dist/leaflet.css', 'leaflet@1.9.4/dist/leaflet.js',
  'leaflet@1.9.4/dist/images/layers.png', 'leaflet@1.9.4/dist/images/layers-2x.png',
  'leaflet@1.9.4/dist/images/marker-icon.png', 'leaflet@1.9.4/dist/images/marker-icon-2x.png',
  'leaflet@1.9.4/dist/images/marker-shadow.png',
  'leaflet.markercluster@1.5.3/dist/MarkerCluster.css',
  'leaflet.markercluster@1.5.3/dist/leaflet.markercluster.js',
  'maplibre-gl@5.6.0/dist/maplibre-gl.css', 'maplibre-gl@5.6.0/dist/maplibre-gl.js',
  '@maplibre/maplibre-gl-leaflet@0.1.4/leaflet-maplibre-gl.js',
];
const page = fs.readFileSync(path.join(racine, 'index.html'), 'utf8');
let erreurs = 0;
for (const f of FICHIERS) {
  const m = f.match(/^((?:@[^/]+\/)?[^@/]+)@([^/]+)\/(.+)$/);
  const [, paquet, version, chemin] = m;
  const pj = require(path.join(racine, 'node_modules', paquet, 'package.json'));
  if (pj.version !== version) { console.error(`${paquet} : ${pj.version} installé, ${version} attendu`); erreurs++; continue; }
  const source = path.join(racine, 'node_modules', paquet, chemin);
  const dest = path.join(racine, 'vendor', f);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(source, dest);
  const sri = 'sha384-' + crypto.createHash('sha384').update(fs.readFileSync(dest)).digest('base64');
  const attendu = page.match(new RegExp(f.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&') + '"\\s+integrity="([^"]+)"'));
  if (attendu && attendu[1] !== sri) { console.error(`${f} : empreinte différente de la page`); erreurs++; }
  console.log((attendu ? 'SRI ok   ' : 'copié    ') + f);
}
process.exit(erreurs ? 1 : 0);
