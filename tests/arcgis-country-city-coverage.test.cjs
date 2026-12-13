'use strict';
// Régression : validateCatalog() doit refuser un catalogue où un pays n'a aucune ville.
// Avant ce correctif, 24 villes toutes situées en Côte d'Ivoire étaient acceptées.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { validateCatalog } = require('../scripts/export-arcgis-geojson.cjs');

const CODES = ['BJ', 'BF', 'CV', 'CI', 'GM', 'GH', 'GN', 'GW', 'LR', 'ML', 'MR', 'NE', 'NG', 'SN', 'SL', 'TG'];
const countries = () => CODES.map((country_code, i) => ({ country_code, country_name: 'Pays ' + i }));
const citiesCovering = () => Array.from({ length: 24 }, (_, i) => ({ country_code: CODES[i % 16], city_name: 'Ville ' + i }));

test('accepte un catalogue où chaque pays a au moins une ville', () => {
  assert.doesNotThrow(() => validateCatalog(countries(), citiesCovering()));
});

test('refuse un catalogue où des pays n’ont aucune ville et les nomme', () => {
  const cities = Array.from({ length: 24 }, (_, i) => ({ country_code: 'CI', city_name: 'Ville ' + i }));
  assert.throws(() => validateCatalog(countries(), cities), (err) => {
    assert.match(err.message, /pays sans ville associée/);
    assert.match(err.message, /\bMR\b/);
    assert.match(err.message, /\bSN\b/);
    assert.doesNotMatch(err.message, /\bCI\b/);
    return true;
  });
});

test('refuse un catalogue où un seul pays n’a plus de ville', () => {
  const cities = citiesCovering().map((c) => (c.country_code === 'CV' ? { ...c, country_code: 'SN' } : c));
  assert.throws(() => validateCatalog(countries(), cities), /pays sans ville associée \(CV\)/);
});

test('les données réelles du dépôt couvrent les 16 pays', () => {
  const lines = fs.readFileSync(path.join(__dirname, '..', 'data', 'arcgis', 'cities.csv'), 'utf8').trim().split(/\r?\n/);
  const header = lines[0].split(',');
  const idx = header.indexOf('country_code');
  const covered = new Set(lines.slice(1).map((l) => l.split(',')[idx]));
  assert.deepEqual([...covered].sort(), [...CODES].sort());
});
