#!/usr/bin/env node
/* Change la version de l'application partout en une fois :
     node scripts/version.cjs        → version suivante
     node scripts/version.cjs 52     → version 52
   Met à jour version.js, version.json, le nom du cache de sw.js et le
   suffixe ?v= des feuilles de style et scripts locaux des pages HTML (le
   navigateur ne peut plus servir un ancien fichier gardé en cache). */
const fs = require('node:fs');
const path = require('node:path');
const R = path.join(__dirname, '..');
const lire = (f) => fs.readFileSync(path.join(R, f), 'utf8');
const ecrire = (f, t) => fs.writeFileSync(path.join(R, f), t);

const actuelle = Number(JSON.parse(lire('version.json')).version);
const cible = process.argv[2] ? Number(process.argv[2]) : actuelle + 1;
if (!Number.isInteger(cible) || cible <= 0) { console.error('Version invalide'); process.exit(1); }
const v = String(cible);

ecrire('version.json', JSON.stringify({ version: v }) + '\n');
ecrire('version.js', lire('version.js').replace(/window\.REPERE_VERSION = '\d+';/, `window.REPERE_VERSION = '${v}';`));
ecrire('sw.js', lire('sw.js').replace(/const CACHE = 'repere-ci-coque-v\d+';/, `const CACHE = 'repere-ci-coque-v${v}';`));
for (const page of fs.readdirSync(R).filter((f) => f.endsWith('.html'))) {
  const avant = lire(page);
  const apres = avant.replace(/((?:src|href)=")((?:repere[\w-]*|version)\.(?:js|css))(?:\?v=\d+)?(")/g, `$1$2?v=${v}$3`);
  if (apres !== avant) ecrire(page, apres);
}
for (const page of ['admin/verifier.html', 'admin/tableau.html']) {
  ecrire(page, lire(page).replace(/(src="(?:verifier|tableau|session)\.js)(?:\?v=\d+)?"/, `$1?v=${v}"`));
}
console.log('Version ' + actuelle + ' → ' + v);
