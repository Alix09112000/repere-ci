const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const { fabriquer, teindre } = require('../scripts/pays.cjs');
const { lire, versLch, VARS } = require('../scripts/sombre.cjs');
const P = require('../repere-pays.js');
const R = path.join(__dirname, '..');
const lin = (c) => (c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
const Y = (h) => { const [r, g, b] = lire(h)[0]; return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b); };
const contraste = (a, b) => { const [x, y] = [Y(a), Y(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const CODES = Object.keys(P.PAYS);

test('couleurs du pays : repere-pays.css est à jour (sinon : node scripts/pays.cjs)', () => {
  assert.equal(fs.readFileSync(path.join(R, 'repere-pays.css'), 'utf8'), fabriquer());
});
test('couleurs du pays : les 16 pays, texte blanc lisible sur les boutons, texte coloré lisible sur fond pâle', () => {
  assert.equal(CODES.length, 16);
  for (const c of CODES) {
    for (const n of ['--accent', '--accent-600', '--v8-green', '--m-087f68', '--m-0b6f55']) {
      if (!VARS.has(n)) continue;
      const t = teindre(VARS.get(n), c);
      assert.ok(contraste(t, '#FFFFFF') >= 4.5, c + ' ' + n + ' ' + t + ' ' + contraste(t, '#FFFFFF').toFixed(2));
      assert.ok(contraste(t, teindre('#E6F2F1', c)) >= 4, c + ' ' + n + ' sur fond pâle');
    }
  }
});
test('couleurs du pays : aucun trajet rouge, il ressemblerait à un embouteillage', () => {
  for (const c of CODES) {
    const t = P.PAYS[c].trait || P.PAYS[c].logo, h = versLch(lire(t)[0])[2] * 180 / Math.PI;
    assert.ok(h > 35 || h < -20, c + ' ' + t + ' ' + h.toFixed(0));
    assert.ok(contraste(t, '#FFFFFF') >= 3, c + ' trait visible sur les rues blanches');
  }
});
test('frontières : villes proches d’une limite, côte, et hors des 16 pays', () => {
  const f = P.deplier(JSON.parse(fs.readFileSync(path.join(R, 'cartes/pays.json'), 'utf8')));
  assert.deepEqual(Object.keys(f).sort(), CODES.slice().sort());
  const V = [['TG', 6.1319, 1.2228], ['TG', 6.119, 1.201], ['GH', 6.118, 1.185], ['TG', 6.18, 1.14], ['CI', 5.3599, -4.0083], ['CI', 5.25, -4.0],
    ['GM', 13.4549, -16.579], ['BJ', 6.37, 2.7], ['SN', 14.7167, -17.4677], ['ML', 12.6392, -8.0029], ['NE', 13.5116, 2.1254], ['GN', 9.6412, -13.5784],
    ['GW', 11.8817, -15.617], ['LR', 6.3156, -10.8074], ['SL', 8.4657, -13.2317], ['MR', 18.0735, -15.9582], ['CV', 14.9331, -23.5133], ['NG', 6.5244, 3.3792],
    ['BF', 12.3714, -1.5197], ['', 46.81, -71.21], ['', 48.85, 2.35], ['', 4.05, 9.7]];
  for (const [c, la, lo] of V) assert.equal(P.trouver(la, lo, f), c, c + ' ' + la + ',' + lo);
});
