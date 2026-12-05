'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { feature } = require('../scripts/export-arcgis-geojson.cjs');

const codes = ['BF','BJ','CI','CV','GH','GM','GN','GW','LR','ML','MR','NE','NG','SL','SN','TG'];
function fixture(country_code) {
  return { country_code, country_name: 'Country', city_name: 'City',
    latitude: '5.3', longitude: '-4.0', zoom: '6',
    coordinate_status: 'approximate_center', source: 'repere-west-africa.js' };
}
for (const kind of ['country', 'city']) {
  for (const code of codes) {
    test(kind + ' accepts ' + code, () => {
      const result = feature(fixture(code), kind);
      assert.equal(result.properties.country_code, code);
      assert.deepEqual(result.geometry.coordinates, [-4, 5.3]);
    });
  }
  for (const code of ['ZZ', 'US', 'bf', 42, null]) {
    test(kind + ' rejects ' + JSON.stringify(code), () => {
      assert.throws(() => feature(fixture(code), kind), /Code pays invalide/);
    });
  }
}
