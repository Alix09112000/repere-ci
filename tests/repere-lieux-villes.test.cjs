// Les lieux sont chargés dans les 16 pays (ADR-11).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const api=fs.readFileSync(path.join(__dirname,'..','repere-api.js'),'utf8');

function charger(){
  const d=api.indexOf('function lieuxDisponibles'),f=api.indexOf('/* GeoCode saisi');
  return new Function(api.slice(d,f)+'; return lieuxDisponibles;')();
}

test('lieux chargés dans les grandes villes comme en brousse, pas hors des 16 pays',()=>{
  const ok=charger();
  assert.ok(ok(5.3235,-4.0195));
  assert.ok(ok(6.1319,1.2228));
  assert.ok(ok(12.6392,-8.0029));
  assert.ok(ok(17.0,-3.0));      // nord du Mali : villes, marchés, pharmacies
  assert.ok(!ok(48.85,2.35));
  assert.ok(!ok(46.81,-71.21));
});
