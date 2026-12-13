// ADR-04 (coordonnées saisies) et ADR-05 (fautes de frappe).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const api=fs.readFileSync(path.join(__dirname,'..','repere-api.js'),'utf8');
const d=api.indexOf('function lireCoordonnees');
const f=api.indexOf('const $ =');
const {lireCoordonnees,scoreNom,distanceEdition}=new Function(api.slice(d,f)+';return {lireCoordonnees,scoreNom,distanceEdition};')();

test('coordonnées : formes courantes',()=>{
  const attendu={lat:5.36,lng:-4.01};
  for(const t of ['5.36, -4.01','5.36 -4.01','5.36,-4.01','5,36 ; -4,01','5,36 -4,01',
    '5.36N 4.01W','5.36 N 4.01 W','N 5.36 W 4.01','4.01W 5.36N','W 4.01 N 5.36',
    '5°21\'36"N 4°0\'36"W','5.36N 4.01O'])
    assert.deepEqual(lireCoordonnees(t),attendu,t);
  assert.deepEqual(lireCoordonnees('14.672, -17.433'),{lat:14.672,lng:-17.433});
  assert.deepEqual(lireCoordonnees('6.1319 1.2228'),{lat:6.1319,lng:1.2228});
});

test('coordonnées : ce qui n’en est pas',()=>{
  for(const t of ['Lomé','TG-LOM-BXKX83','ABI-PLAT-02HD66','5.36','12 15','Rue 12 5',
    '100, 5','5.36 -4.01 3','91.0, 0','0, 181.0','NORD 5 4','','pharmacie 24h'])
    assert.equal(lireCoordonnees(t),null,t);
});

test('distance d’édition : inversion de voisines comptée une fois',()=>{
  assert.equal(distanceEdition('abidjan','abdijan',2),1);
  assert.equal(distanceEdition('dakar','dakra',2),1);
  assert.equal(distanceEdition('lome','bamako',2),3);
});

test('fautes de frappe tolérées selon la longueur',()=>{
  assert.equal(scoreNom('yamousoukro','Yamoussoukro'),1);
  assert.equal(scoreNom('abdijan','Abidjan'),1);
  assert.equal(scoreNom('bamko','Bamako'),1);
  assert.equal(scoreNom('lome','Lomé'),0);
  assert.equal(scoreNom('ouaga','Ouagadougou'),0);
  assert.equal(scoreNom('bobo dioulaso','Bobo-Dioulasso'),1);
  assert.equal(scoreNom('lomi','Lomé'),1);
  assert.equal(scoreNom('dak','Dakar'),0);
  assert.equal(scoreNom('dax','Dakar'),null);      // moins de 4 lettres : aucune faute
  assert.equal(scoreNom('paris','Dakar'),null);
  assert.equal(scoreNom('accra','Abidjan'),null);
});
