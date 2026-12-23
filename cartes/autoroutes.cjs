/* Voies rapides : bordure fine à tous les zooms.

   Le style de Protomaps élargit leur bordure jusqu'à 15 px de chaque côté : de
   près, la route devenait un ruban bleu nuit deux fois trop large, coupé net à
   ses extrémités. Utilisé par les deux générateurs ; en ligne de commande,
   l'applique aux deux styles déjà générés :  node cartes/autoroutes.cjs */
const FIN = ['interpolate', ['exponential', 1.6], ['zoom'], 7, 0, 7.5, 0.6, 14, 1, 20, 2];
module.exports = function affiner(style, couleurs) {
  for (const l of style.layers) {
    if (!/highway/.test(l.id) || l.type !== 'line') continue;
    const bordure = /casing/.test(l.id);
    if (bordure) l.paint['line-width'] = FIN;
    if (couleurs) l.paint['line-color'] = bordure ? couleurs.bordure : couleurs.route;
    if (!/tunnel/.test(l.id)) l.layout = Object.assign({}, l.layout, bordure ? { 'line-join': 'round' } : { 'line-join': 'round', 'line-cap': 'round' });
  }
  return style;
};
module.exports.JOUR = { route: '#A9BDD6', bordure: '#6F88A8' };
if (require.main === module) {
  const fs = require('node:fs'), path = require('node:path');
  for (const [f, c] of [['reperemaps-style.json', module.exports.JOUR], ['reperemaps-nuit.json', null]]) {
    const p = path.join(__dirname, f), t = fs.readFileSync(p, 'utf8');
    const indent = (t.match(/\n( +)"/) || [, ''])[1].length;
    fs.writeFileSync(p, JSON.stringify(module.exports(JSON.parse(t), c), null, indent || undefined) + (t.endsWith('\n') ? '\n' : ''));
  }
}
