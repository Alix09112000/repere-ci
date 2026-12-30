'use strict';
/* Les 16 pays, contrôlés avec une source INDÉPENDANTE de l'application :
   tests/reference/pays.json (Natural Earth, domaine public). Sans réseau. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path'), vm = require('vm');
const R = path.join(__dirname, '..'), lire = (f) => fs.readFileSync(path.join(R, f), 'utf8');
const REF = JSON.parse(lire('tests/reference/pays.json')), CODES = Object.keys(REF.pays);
const P = require('../repere-pays.js'), F = P.deplier(JSON.parse(lire('cartes/pays.json')));
const CENTRES = JSON.parse(lire('data/arcgis/centers.geojson')).features;
const km = (a, b) => { const r = Math.PI / 180, h = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lng - a.lng) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); };
const nu = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]/g, '');
const zone = lire('repere-api.js').match(/const PAYS_COUVERTS = \{[\s\S]*?\n\};\nfunction dansZoneCouverte[\s\S]*?\n\}\n/)[0];
const dansZone = vm.runInNewContext(zone + 'dansZoneCouverte');
const moteur = (fetch) => vm.runInNewContext(lire('repere-routing.js') + '\nRepereRouting', { fetch, encodeURIComponent, setTimeout, clearTimeout, AbortController, URLSearchParams });

test('référence : 16 pays, deux villes chacun, source et licence notées', () => {
  assert.deepEqual(CODES.slice().sort(), Object.keys(P.PAYS).sort());
  assert.equal(REF.licence, 'Domaine public');
  assert.match(REF.sha256, /^[0-9a-f]{64}$/);
  for (const c of CODES) assert.notEqual(REF.pays[c].capitale.nom, REF.pays[c].ville.nom, c);
});
for (const c of CODES) {
  const { capitale, ville } = REF.pays[c];
  test(c + ' : ' + capitale.nom + ' et ' + ville.nom + ' reconnues dans le bon pays et acceptées par l’application', () => {
    for (const v of [capitale, ville]) {
      assert.equal(P.trouver(v.lat, v.lng, F), c, v.nom);
      assert.equal(dansZone(v.lat, v.lng), true, v.nom);
    }
  });
  test(c + ' : itinéraire demandé à notre serveur, dans le bon ordre de coordonnées', async () => {
    const vus = [];
    const m = moteur(async (u) => { vus.push(String(u)); return { ok: true, json: async () => ({ routes: [{ distance: 1000, duration: 100, geometry: { type: 'LineString', coordinates: [[capitale.lng, capitale.lat], [ville.lng, ville.lat]] }, legs: [{ steps: [] }] }] }) }; });
    await m.calculer(capitale, ville, { mode: 'voiture' });
    assert.equal(vus.length, 1);
    assert.equal(new URL(vus[0]).host, 'valhalla-2-production.up.railway.app');
    const d = JSON.parse(new URL(vus[0]).searchParams.get('json'));
    assert.deepEqual(d.locations, [{ lat: capitale.lat, lon: capitale.lng }, { lat: ville.lat, lon: ville.lng }]);
  });
  test(c + ' : exports ArcGIS cohérents avec la référence', () => {
    const f = CENTRES.filter((x) => x.properties.country_code === c);
    assert.ok(f.some((x) => x.properties.kind === 'country_center') && f.some((x) => x.properties.kind === 'city_center'));
    for (const x of f) {
      // Cap-Vert : le centre d'un archipel tombe en mer, entre les îles.
      if (c === 'CV' && x.properties.kind === 'country_center') continue;
      const [lng, lat] = x.geometry.coordinates;
      assert.equal(P.trouver(lat, lng, F), c, x.properties.name + ' hors du pays');
    }
    // Quand la ville est dans les deux sources, elles ne s'écartent pas de plus de 15 km.
    let communes = 0;
    for (const v of [capitale, ville]) for (const x of f) if (x.properties.kind === 'city_center' && nu(x.properties.name) === nu(v.nom)) {
      communes++;
      const e = km(v, { lat: x.geometry.coordinates[1], lng: x.geometry.coordinates[0] });
      assert.ok(e < 15, v.nom + ' : ' + e.toFixed(1) + ' km');
    }
    assert.ok(communes >= 1, 'aucune ville commune');
  });
}
test('hors des 16 pays : Québec, Paris, Douala et Alger ne sont dans aucun', () => {
  for (const [la, lo] of [[46.81, -71.21], [48.85, 2.35], [4.05, 9.7], [36.75, 3.06]]) assert.equal(P.trouver(la, lo, F), '');
});
