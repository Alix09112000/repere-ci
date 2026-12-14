// Vue de conduite : zoom et inclinaison selon la vitesse et le prochain virage.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const app=fs.readFileSync(path.join(__dirname,'..','repere-app.js'),'utf8');
const code=app.slice(app.indexOf('/* VUE-DYNAMIQUE-DEBUT'),app.indexOf('/* VUE-DYNAMIQUE-FIN'));
const vue=new Function(code+'; return vueDynamique;')();

test('en ville, loin du virage : vue rapprochée standard',()=>{
  assert.deepEqual(vue(6,800),{zoom:17.5,pitch:45});
});
test('sur l’autoroute, longue ligne droite : on dézoome et on incline',()=>{
  const v=vue(30,3000);
  assert.equal(v.zoom,15.5); assert.equal(v.pitch,60);
});
test('à l’approche d’un virage, on se rapproche même en roulant vite',()=>{
  assert.ok(vue(25,100).zoom>vue(25,600).zoom);
  assert.equal(vue(10,0).zoom,18.5);
  assert.ok(vue(25,100).pitch<=45);
});
test('vitesse inconnue : vue de ville',()=>{
  assert.deepEqual(vue(undefined,null),{zoom:17.5,pitch:45});
});
