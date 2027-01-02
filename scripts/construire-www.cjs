// Construit www/ : le site tel qu'il est embarqué dans l'appli iPhone
// (Capacitor). Seuls les fichiers servis aux utilisateurs y vont : pas les
// tests, l'administration, les prototypes ni les scripts.
// Usage : node scripts/construire-www.cjs   (puis npx cap sync ios)
const fs = require('fs');
const path = require('path');
const racine = path.join(__dirname, '..');
const www = path.join(racine, 'www');

fs.rmSync(www, { recursive: true, force: true });
fs.mkdirSync(www);

const aLaRacine = fs.readdirSync(racine).filter((f) =>
  /\.(html|js|css|json|svg|png|webmanifest)$/.test(f) &&
  !/^(package(-lock)?\.json|capacitor\.config\.json|decouvrir\.html|installer\.html|parler\.html|envoyer-son-adresse\.html|pharmacies-abidjan\.html|marches-abidjan\.html|partage-decouvrir\.png)$/.test(f) &&
  fs.statSync(path.join(racine, f)).isFile());
for (const f of aLaRacine) fs.copyFileSync(path.join(racine, f), path.join(www, f));

const dossiers = { cartes: /\.json$/, data: /abidjan-lieux\.txt$/, vendor: /./ };
for (const [dossier, garder] of Object.entries(dossiers)) {
  fs.cpSync(path.join(racine, dossier), path.join(www, dossier), {
    recursive: true,
    filter: (src) => fs.statSync(src).isDirectory() || garder.test(src),
  });
}
console.log(`www/ : ${aLaRacine.length} fichiers à la racine + ${Object.keys(dossiers).join(', ')}`);
