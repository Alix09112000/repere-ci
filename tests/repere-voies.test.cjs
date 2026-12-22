const test = require('node:test');
const assert = require('node:assert');
const V = require('../repere-voies.js');

test('voies : la bonne voie est repérée, sa direction affichée', () => {
  const etape = { intersections: [{ lanes: [
    { indications: ['left'], valid: false },
    { indications: ['left', 'straight'], valid: true, active: true, valid_indication: 'straight' },
    { indications: ['right'], valid: false }
  ] }] };
  assert.deepEqual(V.voies(etape), [
    { fleche: 'left', bonne: false },
    { fleche: 'straight', bonne: true },
    { fleche: 'right', bonne: false }
  ]);
});

test('voies : rien sans données, sans bonne voie, ou avec une seule voie', () => {
  assert.equal(V.voies({}), null);
  assert.equal(V.voies({ intersections: [{}] }), null);
  assert.equal(V.voies({ intersections: [{ lanes: [{ indications: ['straight'], valid: true }] }] }), null);
  assert.equal(V.voies({ intersections: [{ lanes: [
    { indications: ['left'], valid: false }, { indications: ['right'], valid: false }] }] }), null);
});

test('limite : valeur du segment où l’on se trouve', () => {
  const cum = [0, 100, 300, 600];
  const ms = [{ speed: 50, unit: 'km/h' }, { unknown: true }, { speed: 80, unit: 'km/h' }];
  assert.equal(V.limite(ms, cum, 0), 50);
  assert.equal(V.limite(ms, cum, 99), 50);
  assert.equal(V.limite(ms, cum, 150), null);   // inconnue : rien d'affiché
  assert.equal(V.limite(ms, cum, 450), 80);
  assert.equal(V.limite(ms, cum, 9999), 80);
  assert.equal(V.limite(null, cum, 10), null);
});

test('kmh et dépassement', () => {
  assert.equal(V.kmh({ speed: 30, unit: 'mph' }), 48);
  assert.equal(V.kmh({ none: true }), null);
  assert.equal(V.kmh({ speed: 0 }), null);
  assert.equal(V.depasse(56, 50), true);
  assert.equal(V.depasse(54, 50), false);
  assert.equal(V.depasse(90, null), false);
});
