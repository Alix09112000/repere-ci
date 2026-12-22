const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const lire = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const api = lire('repere-api.js');
const outils = api.slice(api.indexOf('function normaliserRecherche'), api.indexOf('/* Score de correspondance'));
const texte = lire('data/abidjan-lieux.txt');
const L = vm.runInNewContext(outils + lire('repere-recherche-locale.js') + '\nRechercheLocale', { Set, Math, Number, Promise, CarteHorsLigne: { noms: async () => [texte] } });
const index = L.lire(texte), PLATEAU = { lat: 5.3253, lng: -4.0213 };
const noms = (q, pos) => Array.from(L.chercher(index, q, 12, pos), (x) => x.nom);

test('index : assez de noms, dans la zone, licence citée', () => {
  assert.ok(index.items.length > 30000);
  assert.ok(index.items.every((x) => x.lat >= 5.21 && x.lat <= 5.53 && x.lng >= -4.21 && x.lng <= -3.81));
  assert.match(texte.split('\n')[0], /OpenStreetMap.*ODbL/);
});
test('les quartiers passent devant', () => {
  for (const q of ['Yopougon', 'Treichville', 'Marcory', 'Angré']) {
    const r = L.chercher(index, q, 5, PLATEAU)[0];
    assert.equal(r.categorie, 'localite', q + ' → ' + r.nom);
  }
});
test('le nom attendu en premier', () => {
  assert.equal(noms('plateau', PLATEAU)[0], 'Le Plateau');
  assert.ok(noms('8e tranche').some((n) => /8/.test(n)));
  const p = L.chercher(index, 'pharmacie', 6, PLATEAU);
  assert.ok(p.every((x) => x.categorie === 'pharmacie') && p[0].distance_m < 800);
  const s = noms('siporex', PLATEAU);
  assert.ok(s.filter((n) => n === 'Siporex').length <= 4, s.join());
});
test('accents, casse et fautes de frappe', () => {
  assert.ok(noms('COCODY').some((n) => /Cocody/.test(n)));
  assert.ok(noms('attecoube').some((n) => /Attécoubé/.test(n)));
  assert.ok(noms('siporeks').some((n) => /Siporex/i.test(n)));
  assert.deepEqual(noms('zzqqxxww'), []);
});
test('type de lieu et quartier ensemble', () => {
  const r = L.chercher(index, 'pharmacie angré', 10, PLATEAU);
  assert.ok(r.length >= 3);
  assert.ok(r.every((x) => /pharma/i.test(x.nom + x.libelle)), r.map((x) => x.nom).join());
});
test('autour : bonne catégorie, triée par distance, dans le rayon', () => {
  const r = L.autour(index, PLATEAU.lat, PLATEAU.lng, 1500, 'pharmacie');
  assert.ok(r.length > 3 && r.every((x) => x.categorie === 'pharmacie' && x.distance_m <= 1500));
  assert.ok(r.every((x, i) => !i || r[i - 1].distance_m <= x.distance_m));
});
test('relais : une demande annulée reste annulée, un index absent rend l’erreur d’origine', async () => {
  await assert.rejects(L.lieux(Object.assign(new Error('x'), { name: 'AbortError' }), 'a'), { name: 'AbortError' });
  const vide = vm.runInNewContext(outils + lire('repere-recherche-locale.js') + '\nRechercheLocale', { CarteHorsLigne: { noms: async () => { throw new Error('absent'); } } });
  await assert.rejects(vide.lieux(new Error('réseau'), 'abc'), /réseau/);
});
test('assez rapide pour chercher pendant la frappe', () => {
  const t = Date.now();
  ['yop', 'pharmacie', 'siporeks'].forEach((q) => L.chercher(index, q, 12, PLATEAU));
  assert.ok(Date.now() - t < 1500, (Date.now() - t) + ' ms');
});
