'use strict';
/* Vue 3D : les bâtiments passent sous les noms, avec des façades claires le jour et sombres la nuit. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const S = fs.readFileSync(path.join(__dirname, '..', 'repere-carte.js'), 'utf8');
const a = S.indexOf('    _monterRelief() {'), corps = S.slice(a, S.indexOf('    /* Tout le trajet', a));
function monter(nuit) {
  const vus = {};
  const g = { getLayer: () => null, getSource: (s) => (s === 'protomaps' ? {} : null), setLight: (l) => { vus.lumiere = l; },
    getStyle: () => ({ layers: [{ id: 'fond', type: 'fill' }, { id: 'rues', type: 'line' }, { id: 'numeros', type: 'symbol' }, { id: 'pharmacies', type: 'symbol' }] }),
    addLayer: (c, avant) => { vus.couche = c; vus.avant = avant; } };
  const C = new Function('document', 'return class {' + corps + '}')({ documentElement: { classList: { contains: () => nuit } } });
  const o = new C(); o._gl = g; o._relief = true; o._monterRelief();
  return vus;
}
test('les bâtiments sont posés sous le premier nom de la carte', () => assert.equal(monter(false).avant, 'numeros'));
test('façades claires le jour, sombres la nuit, sans ombre noire', () => {
  const j = monter(false), n = monter(true);
  assert.ok(j.couche.paint['fill-extrusion-color'].includes('#F3EEE1') && n.couche.paint['fill-extrusion-color'].includes('#45525F'));
  assert.ok(j.lumiere.intensity <= 0.3 && n.lumiere.intensity <= 0.3);
});
