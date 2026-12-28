const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const O='https://reperemaps.com';
function monter(fetchFaux){
  const boite=new Map(),ecoute={};
  const cle=(r)=>new URL(typeof r==='string'?r:r.url,O+'/').href;
  const cache={match:async(r)=>{const v=boite.get(cle(r));return v&&v.clone();},put:async(r,v)=>{boite.set(cle(r),v);},addAll:async()=>{}};
  const self={addEventListener:(n,f)=>{ecoute[n]=f;},skipWaiting(){},clients:{claim(){}},registration:{scope:O+'/'},location:{origin:O}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'..','sw.js'),'utf8'),{self,caches:{open:async()=>cache,keys:async()=>[],delete:async()=>{}},fetch:fetchFaux,Request,Response,URL,Set,Promise});
  return {demander:async(u)=>{let rep;const attend=[];ecoute.fetch({request:new Request(O+u),respondWith:(p)=>{rep=p;},waitUntil:(p)=>attend.push(p)});const r=rep&&await rep;await Promise.all(attend);return r;}};
}
const V=JSON.parse(fs.readFileSync(path.join(__dirname,'..','version.json'),'utf8')).version;
test('cache : un fichier numéroté déjà reçu s’ouvre sans réseau et se relit derrière',async()=>{
  let n=0,panne=false;
  const s=monter(async()=>{n++;if(panne)throw new TypeError('réseau');return new Response('copie '+n);});
  const u='/repere-app.js?v='+V;
  assert.equal(await (await s.demander(u)).text(),'copie 1');
  assert.equal(await (await s.demander(u)).text(),'copie 1','servi tout de suite');
  assert.equal(n,2,'relu en arrière-plan');
  assert.equal(await (await s.demander(u)).text(),'copie 2');
  panne=true;
  assert.equal(await (await s.demander(u)).text(),'copie 3');
  // Une demande de secours du même fichier profite de la même copie.
  assert.equal(await (await s.demander(u+'&essai=1')).text(),'copie 3');
});
test('cache : autre numéro ou page, le réseau passe d’abord',async()=>{
  let n=0;const s=monter(async()=>new Response('r'+(++n)));
  await s.demander('/repere-app.js?v='+V);
  assert.equal(await (await s.demander('/repere-app.js?v=999')).text(),'r2');
  assert.equal(await (await s.demander('/index.html')).text(),'r3');
  assert.equal(await (await s.demander('/index.html')).text(),'r4');
});
