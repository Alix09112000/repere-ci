// ADR-07 : les lieux sont chargés en Côte d'Ivoire et dans les villes pilotes.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const api=fs.readFileSync(path.join(__dirname,'..','repere-api.js'),'utf8');

function charger(){
  const ci=api.match(/const CI = \{[^}]*\};/)[0];
  const d=api.indexOf('const VILLES_AVEC_LIEUX');
  const f=api.indexOf('/* Les 16 pays');
  return new Function(ci+api.slice(d,f)+'; return lieuxDisponibles;')();
}

test('lieux chargés à Abidjan, Lomé, Dakar, Bamako ; pas en brousse malienne ni à Paris',()=>{
  const ok=charger();
  assert.ok(ok(5.3235,-4.0195));
  assert.ok(ok(6.1319,1.2228));
  assert.ok(ok(14.672,-17.433));
  assert.ok(ok(12.6392,-8.0029));
  assert.ok(!ok(17.0,-3.0));
  assert.ok(!ok(48.85,2.35));
});
