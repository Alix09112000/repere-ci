const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const { fabriquer, convertir, lire, versLch } = require('../scripts/sombre.cjs');
const R = path.join(__dirname, '..');

test('apparence sombre : repere-sombre.css est à jour (sinon : node scripts/sombre.cjs)', () => {
  assert.equal(fs.readFileSync(path.join(R, 'repere-sombre.css'), 'utf8'), fabriquer());
});
test('apparence sombre : fonds blancs assombris, textes sombres éclaircis, blanc sur couleur gardé', () => {
  const l = (c) => versLch(lire(c)[0])[0];
  assert.ok(l(convertir('#fff', 'fond')) < 0.35);
  assert.ok(l(convertir('#13232A', 'texte')) > 0.9);
  assert.equal(convertir('#fff', 'texte'), '#fff');
  assert.equal(convertir('#0F766E', 'fond'), '#0F766E');
});
test('apparence sombre : chargée en dernier et gardée hors ligne', () => {
  const h = fs.readFileSync(path.join(R, 'index.html'), 'utf8');
  assert.ok(h.indexOf('repere-sombre.css') > h.indexOf('repere-design.css'));
  assert.match(fs.readFileSync(path.join(R, 'sw.js'), 'utf8'), /repere-sombre\.css/);
});
