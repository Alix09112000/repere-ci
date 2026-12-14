/* Historique des destinations et raccourcis Domicile / Travail (écran Trajets). */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../repere-trajets.js'), 'utf8');
function charger() {
  const memoire = {};
  const localStorage = {
    getItem: (k) => (k in memoire ? memoire[k] : null),
    setItem: (k, v) => { memoire[k] = String(v); },
    removeItem: (k) => { delete memoire[k]; }
  };
  const Store = {
    lire(c, d) { const v = localStorage.getItem('rc_' + c); return v === null ? d : JSON.parse(v); },
    ecrire(c, v) { localStorage.setItem('rc_' + c, JSON.stringify(v)); }
  };
  const document = { getElementById: () => null };
  const ctx = { Store, localStorage, document, Date, JSON, Number, Math, String, Array, Object };
  vm.runInNewContext(source + '\nthis.R=TrajetsRecents;this.C=RaccourcisTrajet;', ctx);
  return { R: ctx.R, C: ctx.C, memoire };
}

test('les récents gardent le plus récent en tête, sans doublon', () => {
  const { R } = charger();
  R.ajouter({ nom: 'Plateau', lat: 5.32, lng: -4.02 });
  R.ajouter({ nom: 'Cocody', lat: 5.35, lng: -3.99 });
  R.ajouter({ nom: 'Plateau (bis)', lat: 5.32005, lng: -4.02003 });
  const l = R.liste();
  assert.equal(l.length, 2);
  assert.equal(l[0].nom, 'Plateau (bis)');
  assert.equal(l[1].nom, 'Cocody');
});
test('les récents sont limités et refusent les coordonnées invalides', () => {
  const { R } = charger();
  for (let i = 0; i < 20; i++) R.ajouter({ nom: 'L' + i, lat: 5 + i * 0.01, lng: -4 });
  assert.equal(R.liste().length, R.MAX);
  R.ajouter({ nom: 'Mauvais', lat: null, lng: -4 });
  R.ajouter({ nom: 'Mauvais', lat: 95, lng: -4 });
  assert.ok(!R.liste().some((x) => x.nom === 'Mauvais'));
  R.retirer(0);
  assert.equal(R.liste().length, R.MAX - 1);
});
test('Domicile et Travail sont enregistrés puis effacés sur l’appareil', () => {
  const { C, memoire } = charger();
  assert.equal(C.lire('domicile'), null);
  C.ecrire('domicile', { nom: 'Maison', lat: 6.13, lng: 1.22 });
  assert.equal(C.lire('domicile').nom, 'Maison');
  assert.equal(C.lire('travail'), null);
  assert.ok('rc_raccourci_domicile' in memoire);
  C.effacer('domicile');
  assert.equal(C.lire('domicile'), null);
});
