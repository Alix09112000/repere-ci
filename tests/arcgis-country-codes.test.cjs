'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { validateCatalog } = require('../scripts/export-arcgis-geojson.cjs');

function fixture() {
  const codes = ['BF','BJ','CI','CV','GH','GM','GN','GW','LR','ML','MR','NE','NG','SL','SN','TG'];
  return {
    countries: codes.map((country_code, i) => ({ country_code, country_name: 'Country ' + i })),
    cities: Array.from({ length: 24 }, (_, i) => ({
      country_code: codes[i % codes.length], city_name: 'City ' + i
    }))
  };
}

test('accepts the exact regional country codes', () => {
  const { countries, cities } = fixture();
  assert.doesNotThrow(() => validateCatalog(countries, cities));
});

for (const invalid of ['ZZ', 'US', 'bf', 42, null]) {
  test('rejects replacement country code ' + JSON.stringify(invalid), () => {
    const { countries, cities } = fixture();
    countries[0].country_code = invalid;
    for (const city of cities) {
      if (city.country_code === 'BF') city.country_code = invalid;
    }
    assert.throws(() => validateCatalog(countries, cities), /Catalogue de pays ou villes incohérent/);
  });
}
