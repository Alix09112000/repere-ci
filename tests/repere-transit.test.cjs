const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../repere-transit.js');
const crans = [{ nom: 'mini', px: 200 }, { nom: 'moitie', px: 450 }, { nom: 'plein', px: 780 }];

test('volet : relâché lentement, il va au cran le plus proche', () => {
  assert.equal(T.cranSuivant(260, 0, crans), 'mini');
  assert.equal(T.cranSuivant(500, 0.1, crans), 'moitie');
  assert.equal(T.cranSuivant(700, -0.1, crans), 'plein');
});
test('volet : un geste vif passe au cran suivant dans son sens', () => {
  assert.equal(T.cranSuivant(470, -1, crans), 'plein');
  assert.equal(T.cranSuivant(740, 1, crans), 'moitie');
  assert.equal(T.cranSuivant(430, 1, crans), 'mini');
  assert.equal(T.cranSuivant(780, -1, crans), 'plein');
});
