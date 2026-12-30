'use strict';
/* Trouver une ville des 16 pays par son nom, et un genre de lieu quel que soit son nom. */
const test = require('node:test'), assert = require('node:assert/strict'), appli = require('./outils-appli.cjs');
const P = require('../repere-pays.js'), F = P.deplier(require('../cartes/pays.json')), REF = require('./reference/pays.json').pays;
const rep = (d) => ({ ok: true, status: 200, json: async () => d });
const vide = appli(async () => rep({ lieux: [] }));

test('villes : toutes dans leur pays, au moins une ville secondaire par pays, pas de doublon', () => {
  const vus = new Set();
  for (const v of vide.villes) {
    assert.equal(P.trouver(v.lat, v.lng, F), v.country, v.name);
    assert.ok(!vus.has(v.country + v.name), v.name); vus.add(v.country + v.name);
  }
  assert.deepEqual([...new Set(vide.villes.map((v) => v.country))].sort(), Object.keys(P.PAYS).sort());
  assert.ok(vide.villes.length > 250);
});
for (const c of Object.keys(REF)) test(c + ' : « ' + REF[c].ville.nom + ' » trouvée, avec ou sans accents', async () => {
  const sans = REF[c].ville.nom.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
  for (const q of [REF[c].ville.nom, sans]) {
    const l = (await vide.Api.lieux(q, 10, null)).lieux;
    assert.ok(l.length && Math.hypot(l[0].lat - REF[c].ville.lat, l[0].lng - REF[c].ville.lng) < 0.3, q);
    assert.equal(l[0].centreIndicatif, true);   // jamais présentée comme une adresse exacte
  }
});
test('un quartier voisin du même nom garde sa place ; un nom très court ne traverse pas les frontières', async () => {
  const quartier = { nom: 'Thiès', categorie: 'localite', lat: 5.35, lng: -4.01, distance_m: 900 };
  const a = appli(async () => rep({ lieux: [quartier] }));
  assert.equal((await a.Api.lieux('Thiès', 10, { lat: 5.35, lng: -4.0 })).lieux[0].lat, 5.35);
  assert.equal((await vide.Api.lieux('Bo', 10, { lat: 5.35, lng: -4.0 })).lieux.length, 0);
  assert.equal((await vide.Api.lieux('Bo', 10, { lat: 8.0, lng: -11.7 })).lieux[0].nom, 'Bo');
});
test('« pharmacie » à Bissau : les « Farmácia » proches s’ajoutent, sans doublon, la plus proche devant', async () => {
  const f = (nom, d) => ({ nom, categorie: 'pharmacie', lat: 11.86 + d / 1e5, lng: -15.6, distance_m: d });
  const loin = { nom: 'Pharmacie de Dakar', categorie: 'pharmacie', lat: 14.7, lng: -17.4, distance_m: 370000 }, vus = [];
  const a = appli(async (u) => { vus.push(String(u)); return rep({ lieux: String(u).includes('/lieux/proches') ? [f('Farmácia Central', 300), f('Farmácia Salah-Din', 900)] : [loin, f('Farmácia Salah-Din', 900)] }); });
  const pos = { lat: 11.86, lng: -15.6 };
  assert.deepEqual([...(await a.Api.lieux('Pharmacie', 10, pos)).lieux.map((x) => x.nom)], ['Farmácia Central', 'Farmácia Salah-Din', 'Pharmacie de Dakar']);
  assert.ok(vus.some((u) => u.includes('categorie=pharmacie')));
  // Rien à 5 km : on regarde jusqu'à 30 km.
  const b = appli(async (u) => rep({ lieux: String(u).includes('rayon=30000') ? [f('Banjul Pharmacy', 9000)] : String(u).includes('/lieux/proches') ? [] : [loin] }));
  assert.equal((await b.Api.lieux('pharmacie', 10, pos)).lieux[0].nom, 'Banjul Pharmacy');
  vus.length = 0; await a.Api.lieux('Pharmacie Koro', 10, pos);
  assert.equal(vus.length, 1);   // un nom précis reste un nom
});
