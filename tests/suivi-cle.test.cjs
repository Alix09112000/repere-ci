const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path');
test('trajet en direct : la clé reste sur le téléphone et accompagne chaque modification',async()=>{
  const s=fs.readFileSync(path.join(__dirname,'..','repere-api.js'),'utf8');
  const bloc=s.slice(s.indexOf('  _suiviCles: {}'),s.indexOf('  confirmer(id)'));
  const vus=[];
  const Api=new Function('return (Api={'+bloc+'});var Api;')();
  Api.poster=async(c,corps)=>{vus.push([c,corps]);return {code:'ABCD2345',cle:'secret'};};
  Api.json=async(c,o)=>{vus.push([c,o]);return {};};
  await Api.suiviCreer({lat:1,lng:2});
  assert.equal(vus[0][1].protege,true);
  await Api.suiviMettreAJour('ABCD2345',1,2);await Api.suiviTerminer('ABCD2345');
  assert.equal(vus[1][1].headers['X-Suivi-Cle'],'secret');
  assert.equal(vus[1][1].headers['Content-Type'],'application/json');
  assert.equal(vus[2][1].headers['X-Suivi-Cle'],'secret');
  await Api.suiviTerminer('AUTRE234');
  assert.equal(vus[3][1].headers['X-Suivi-Cle'],undefined);
});
