'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '..', 'repere-demander.js'), 'utf8');
const D = vm.runInNewContext(source + '\nDemander', {});
const lu = (p, ...cles) => { const r = D.lire(p); return r && JSON.parse(JSON.stringify(Object.fromEntries(cles.map((k) => [k, r[k]])))); };

test('un nom de lieu ordinaire reste une recherche ordinaire', () => {
  ['Pharmacie', 'Pharmacie Saint Jean', 'Marché de Cocody', 'Rue des Jardins', 'Riviera 2', 'Cap Sud', 'Hôtel du Golf',
    'Boulangerie de la Paix', 'Collège moderne du Plateau', 'CI-ABI-93923P', '5.36, -4.01', 'Yamoussoukro'].forEach((p) => assert.equal(D.lire(p), null, p));
});
test('près de moi, faim, argent, garde', () => {
  assert.deepEqual(lu('Une pharmacie près de moi', 'but', 'categorie', 'proche'), { but: 'proche', categorie: 'pharmacie', proche: true });
  assert.deepEqual(lu("j'ai faim", 'categorie', 'proche'), { categorie: 'restaurant', proche: true });
  assert.equal(lu("je veux retirer de l'argent", 'categorie').categorie, 'banque');
  assert.equal(lu('pharmacie de garde près de moi', 'garde').garde, true);
  assert.deepEqual(lu('un maquis à Marcory', 'categorie', 'zone'), { categorie: 'restaurant', zone: 'marcory' });
});
test('aller, départ, options, et ce qu’on ne sait pas faire est dit', () => {
  assert.deepEqual(lu('Emmène-moi à Cap Sud sans péage', 'but', 'lieu', 'options'), { but: 'aller', lieu: 'cap sud', options: { sansPeage: true } });
  assert.deepEqual(lu('de Yop au Plateau en gbaka', 'depart', 'lieu', 'options'), { depart: 'yopougon', lieu: 'plateau', options: { mode: 'transport' } });
  assert.deepEqual(lu("aller à Bassam en évitant l'autoroute", 'lieu', 'options'), { lieu: 'grand bassam', options: { autoroutes: 'eviter' } });
  assert.deepEqual(lu('Emmène-moi à Cap Sud sans passer par le pont', 'lieu', 'inconnu'), { lieu: 'cap sud', inconnu: ['le pont'] });
  assert.deepEqual(lu('Je suis à Angré derrière la Sodeci, comment aller au Plateau ?', 'but', 'depart', 'lieu'),
    { but: 'aller', depart: 'angre derriere la sodeci', lieu: 'plateau' });
});
test('tournures ivoiriennes', () => {
  assert.deepEqual(lu('y a garba où par ici', 'but', 'categorie', 'proche'), { but: 'proche', categorie: 'restaurant', proche: true });
  assert.deepEqual(lu("on dit quoi, y'a maquis où dans le secteur", 'categorie', 'proche'), { categorie: 'restaurant', proche: true });
  assert.deepEqual(lu('ya pharmacie où à Angré', 'categorie', 'zone'), { categorie: 'pharmacie', zone: 'angre' });
  assert.deepEqual(lu('je quitte Angré pour aller à Adjamé en gbaka', 'but', 'depart', 'lieu', 'options'),
    { but: 'aller', depart: 'angre', lieu: 'adjame', options: { mode: 'transport' } });
  assert.deepEqual(lu('faut descendre à Selmer, après la pharmacie tu tournes à gauche', 'lieu', 'zone', 'categorie'),
    { lieu: 'pharmacie', zone: 'selmer', categorie: 'pharmacie' });
});
test('une adresse décrite, avec abréviations et fautes', () => {
  assert.deepEqual(lu('yop selmer aprè legliz katolik portail ver', 'lieu', 'zone', 'details'),
    { lieu: 'eglise catholique', zone: 'yopougon selmer', details: ['portail ver'] });
});
test('phrases partagées : numéros, codes et emails retirés', () => {
  assert.equal(D.nettoyer('yop selmer 07 84 22 51 00 a@b.ci CI-ABI-93923P portail 12'), 'yop selmer portail 12');
});
