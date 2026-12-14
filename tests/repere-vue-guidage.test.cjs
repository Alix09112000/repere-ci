// Cadrage de conduite : le tronçon jusqu'au prochain virage remplit l'écran.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const app=fs.readFileSync(path.join(__dirname,'..','repere-app.js'),'utf8');
const code=app.slice(app.indexOf('/* VUE-DYNAMIQUE-DEBUT'),app.indexOf('/* VUE-DYNAMIQUE-FIN'));
const zoom=new Function(code+'; return zoomCadrage;')();

// Téléphone : bandeau jusqu'à 150 px, flèche à 600 px, 390 px de large.
const TEL={haut:150,ancre:600,largeur:390};
const LAT=5.32;
const droit=(m)=>[[0,0],[m/2,0],[m,0]];
// Distance devant soi réellement montrée entre la flèche et le bandeau.
const montre=(z,e)=>(e.ancre-e.haut-40)*156543.03392*Math.cos(LAT*Math.PI/180)/2**z;

test('virage à 300 m : le tronçon remplit la place libre, ni plus ni moins',()=>{
  const z=zoom(droit(360),TEL,LAT,5);
  assert.ok(Math.abs(montre(z,TEL)-360)<2,'montré '+montre(z,TEL));
});
test('virage loin (1,5 km) : la carte s’éloigne pour le montrer',()=>{
  assert.ok(zoom(droit(1560),TEL,LAT,5)<zoom(droit(360),TEL,LAT,5)-1.5);
});
test('virage tout proche : on se rapproche, sans dépasser le zoom maximal',()=>{
  assert.equal(zoom(droit(40),TEL,LAT,3),18.5);
});
test('très longue ligne droite : jamais plus loin que le zoom minimal',()=>{
  assert.equal(zoom(droit(40000),TEL,LAT,30),15);
});
test('un tracé qui part sur le côté est cadré en largeur aussi',()=>{
  const virage=[[0,0],[80,0],[80,300]];
  assert.ok(zoom(virage,TEL,LAT,5)<zoom(droit(80),TEL,LAT,5));
});
test('plus d’écran (tablette) : même tronçon, vue plus rapprochée',()=>{
  const TAB={haut:150,ancre:1000,largeur:800};
  assert.ok(zoom(droit(1000),TAB,LAT,5)>zoom(droit(1000),TEL,LAT,5));
});
test('en roulant vite, on voit au moins une douzaine de secondes devant',()=>{
  assert.ok(montre(zoom(droit(50),TEL,LAT,25),TEL)>=299);
});
