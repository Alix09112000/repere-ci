/* Fabrique repere-pays.css : les couleurs de l'application dans chacun des 16 pays,
   inspirées des drapeaux. Seule la teinte change ; la clarté de chaque nuance est
   gardée, donc les textes restent aussi lisibles.
   À relancer après toute modification de couleurs, APRÈS scripts/sombre.cjs :
   node scripts/pays.cjs   (tests/repere-pays.test.cjs le vérifie). */
'use strict';
const fs = require('fs'), path = require('path');
const R = path.join(__dirname, '..');
const { convertir, lire, versLch, versHex, VARS, parDefaut } = require('./sombre.cjs');
const { PAYS } = require('../repere-pays.js');

const REF = versLch(lire('#087F68')[0]);          // la couleur d'origine des boutons
/* Une nuance de la marque : vert franc, ou fond vert très pâle. Les gris du texte
   et les verts qui veulent dire « bon » ne changent pas. */
function deMarque(nom, valeur) {
  if (/^--m-|^--(v8-green|repere-ui-green|rm-accent|accent)/.test(nom)) return true;
  return false;
}
function teindre(valeur, code) {
  const [rgb, a] = lire(valeur), [L, C] = versLch(rgb), m = versLch(lire(PAYS[code].bouton)[0]);
  if (L > 0.8) return versHex([L, C, m[2]], a);
  return versHex([m[0] + (L - REF[0]) * 0.9, m[1] * Math.min(1.1, C / REF[1]), m[2]], a);
}
function fabriquer() {
  const nuit = fs.readFileSync(path.join(R, 'repere-sombre.css'), 'utf8');
  let out = '/* Fichier fabriqué par scripts/pays.cjs : ne pas modifier à la main. */\n';
  for (const code of Object.keys(PAYS)) {
    let j = '', n = '';
    VARS.forEach((v, nom) => {
      if (!deMarque(nom, v)) return;
      const t = teindre(v, code);
      j += nom + ':' + t + ';';
      n += nom + ':' + parDefaut(nom, t) + ';';
      [['-f', 'fond'], ['-t', 'texte'], ['-l', 'filet']].forEach(([s, g]) => { if (nuit.includes('var(' + nom + s + ')')) n += nom + s + ':' + convertir(t, g) + ';'; });
    });
    out += `html[data-pays="${code}"]{${j}}\nhtml.repere-nuit[data-pays="${code}"]{${n}}\n`;
  }
  return out;
}
module.exports = { fabriquer, teindre };
if (require.main === module) {
  fs.writeFileSync(path.join(R, 'repere-pays.css'), fabriquer());
  console.log('repere-pays.css', fs.statSync(path.join(R, 'repere-pays.css')).size + ' octets');
}
