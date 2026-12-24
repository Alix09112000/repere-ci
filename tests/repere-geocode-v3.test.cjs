// GeoCode v3 multi-pays (ADR-02, option C) : le client doit reconnaître les
// nouveaux codes, garder l'ancien format ivoirien, et accepter une position
// dans les 16 pays couverts sans s'ouvrir au reste du monde.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const api=fs.readFileSync(path.join(__dirname,'..','repere-api.js'),'utf8');
const app=fs.readFileSync(path.join(__dirname,'..','repere-app.js'),'utf8');

function charger(){
  const debut=api.indexOf('const PAYS_COUVERTS');
  const fin=api.indexOf("'i');",debut)+5;
  assert.ok(debut>0&&fin>debut,'PAYS_COUVERTS et RE_GEOCODE doivent être dans repere-api.js');
  return new Function(api.slice(debut,fin)+'; return {PAYS_COUVERTS,dansZoneCouverte,RE_GEOCODE};')();
}

test('les 16 pays du catalogue sont couverts',()=>{
  const {PAYS_COUVERTS}=charger();
  assert.deepEqual(Object.keys(PAYS_COUVERTS).sort(),
    ['BF','BJ','CI','CV','GH','GM','GN','GW','LR','ML','MR','NE','NG','SL','SN','TG']);
});

test('positions : capitales acceptées, hors zone refusé',()=>{
  const {dansZoneCouverte}=charger();
  for(const [lat,lng] of [[5.3235,-4.0195],[6.1319,1.2228],[14.672,-17.433],[12.6392,-8.0029],[14.9331,-23.5133],[13.5116,2.1254]])
    assert.ok(dansZoneCouverte(lat,lng),lat+','+lng);
  for(const [lat,lng] of [[48.85,2.35],[-1.29,36.82],[30,-10],[NaN,1]])
    assert.ok(!dansZoneCouverte(lat,lng),lat+','+lng);
});

test('codes reconnus : v3 ville, v3 hors ville, ancien format, occupant',()=>{
  const {RE_GEOCODE}=charger();
  for(const c of ['TG-LOM-BXKX83','tg-lom-bxkx83','TG LOM BXKX83','ML-C6EK34HN','CI-ABI-9ZSVFK-B','ABI-PLAT-02HD66','ABI-YOPO-K7P2RH-B'])
    assert.ok(RE_GEOCODE.test(c),c);
  for(const c of ['Marché de Treichville','FR-PAR-K7P2RH','Abobo-Gare','pharmacie'])
    assert.ok(!RE_GEOCODE.test(c),c);
});

test('un nom de lieu ayant la forme d’un code retombe sur la recherche de lieux',()=>{
  // « Yamoussoukro » (12 lettres) a la forme d'un ancien code sans tirets.
  const {RE_GEOCODE}=charger();
  assert.ok(RE_GEOCODE.test('Yamoussoukro'));
  const bloc=app.slice(app.indexOf('if (RE_GEOCODE.test(code))'),app.indexOf('const d = await Api.lieux(q'));
  assert.match(bloc,/if \(\/\[-\\s\\d\]\/\.test\(q\)\)/,'le message d’erreur est réservé aux saisies avec tiret, espace ou chiffre');
});

test('plus aucun contrôle de position limité à la Côte d’Ivoire pour la navigation',()=>{
  assert.ok(!/Tu sembles hors de Côte/.test(api));
  assert.ok(!/GPS hors Côte/.test(app));
  assert.ok(!/const RE_GEOCODE/.test(app),'RE_GEOCODE est défini une seule fois, dans repere-api.js');
});

test('code sans le pays ou lien collé : le code complet est retrouvé ; les noms de lieux restent intacts',()=>{
  const d=api.indexOf('const PAYS_DE_VILLE'),f=api.indexOf('const ABIDJAN =',d);
  const c=new Function(api.slice(d,f)+';return completerGeocode;')();
  for(const [x,r] of [['ABI-93923P','CI-ABI-93923P'],['abi 93923p','CI-ABI-93923P'],['LOM-BXKX83','TG-LOM-BXKX83'],['ABI93923P','CI-ABI-93923P'],['ABI-9ZSVFK-B','CI-ABI-9ZSVFK-B'],
    ['https://reperemaps.com/lieu.html?c=CI-ABI-93923P&n=Chez%20moi','CI-ABI-93923P'],['https://reperemaps.com/lieu.html?n=x&c=TG-LOM-BXKX83','TG-LOM-BXKX83']]) assert.equal(c(x),r,x);
  for(const x of ['CI-ABI-93923P','Bamako Coura','pharmacie','Lomegadji','Boulangerie','ABI-PLAT-02HD66','Monrovians','FOO-93923P']) assert.equal(c(x),x);
});
