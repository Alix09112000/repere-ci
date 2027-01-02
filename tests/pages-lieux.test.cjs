const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const R = path.join(__dirname, '..'), { PAGES, page, lieux } = require('../scripts/pages-lieux.cjs');
test('pages de lieux : à jour avec les données, sources et prudence affichées', () => {
  for (const p of PAGES) {
    const t = fs.readFileSync(path.join(R, p.fichier + '.html'), 'utf8');
    assert.equal(t, page(p), 'relancer node scripts/pages-lieux.cjs');
    assert.match(t, /contributeurs <a[^>]*>OpenStreetMap/);
    assert.ok(t.includes(p.note) && !/hopitaux/.test(t));
  }
  assert.match(page(PAGES[0]), /ne dit pas qui est de garde/);
});
test('pages de lieux : chaque lien ouvre un lieu d’Abidjan, aucun nom vide ni doublon dans un quartier', () => {
  for (const p of PAGES) for (const [ou, l] of lieux(p.genres, p.garder)) {
    assert.equal(new Set(l.map((x) => x.nom.toLowerCase())).size, l.length, ou);
    for (const x of l) {
      assert.ok(x.lat > 5.2 && x.lat < 5.53 && x.lng > -4.21 && x.lng < -3.81, x.nom);
      assert.ok(!/^(pharmacie|marché|petit marché)$/i.test(x.nom));
    }
  }
});
