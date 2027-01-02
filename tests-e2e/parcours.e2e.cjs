// Parcours réels dans Chromium (FIA-03). Lancer : npm run test:e2e
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {ouvrir}=require('./harness.cjs');

/* L'écran de capture s'ouvre depuis le panneau « Explorer » du bas, une fois
   déplié (l'onglet « Trajets » ouvre la recherche d'itinéraire). */
async function ouvrirCapture(page){
  for(let i=0;i<3&&!(await page.isVisible('#btnAllerPartager'));i++){
    await page.click('#repereSheetToggle');
    await page.waitForTimeout(300);
  }
  await page.click('#btnAllerPartager');
  await page.waitForSelector('#btnCapturer',{state:'visible'});
}

async function chercher(page,texte){
  await page.fill('#qDest',texte);
  await page.click('#btnChercher');
}

test('la carte se charge sans erreur JavaScript',async()=>{
  const b=await ouvrir();
  try{
    assert.ok(await b.page.isVisible('#map'));
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('recherche d’un GeoCode v3 : proposé pendant la saisie, ouvert avec la loupe',async()=>{
  const b=await ouvrir({api:{'/geocode/decoder/TG-LOM-BXKX83':
    {geocode:'TG-LOM-BXKX83',lat:6.13188,lng:1.22283,pays:'TG',ville:'Lomé',quartier:'Lomé',version:3}}});
  try{
    await b.page.fill('#qDest','TG-LOM-BXKX83');
    await b.page.waitForSelector('#suggest .repere-result-item:not(.repere-demande)');
    const texte=await b.page.textContent('#suggest');
    assert.match(texte,/TG-LOM-BXKX83/);
    await b.page.click('#btnChercher');
    await b.page.waitForFunction(()=>Math.abs(map.getCenter().lat-6.13188)<.02&&/TG-LOM-BXKX83/.test(document.querySelector('.feuille.on,.on.lieu')?.textContent||''));
    assert.ok(b.appels.some(a=>a.chemin==='/geocode/decoder/TG-LOM-BXKX83'));
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('« Yamoussoukro » cherche le lieu et non un code',async()=>{
  const b=await ouvrir({api:{
    '/geocode/decoder/Yamoussoukro':{__statut:400,detail:'GeoCode mal formé'},
    '/lieux':{lieux:[{nom:'Basilique Notre-Dame de la Paix',libelle:'Lieu de culte',lat:6.8116,lng:-5.2966,commune:'Yamoussoukro'}]}}});
  try{
    await chercher(b.page,'Yamoussoukro');
    await b.page.waitForFunction(()=>/Basilique/.test(document.querySelector('#suggest').textContent));
    assert.ok(b.appels.some(a=>a.chemin==='/lieux'));
  }finally{await b.fermer();}
});

test('un code mal saisi affiche un message clair',async()=>{
  const b=await ouvrir({api:{'/geocode/decoder/TG-LOM-BXKX38':{__statut:400,detail:'Clé de contrôle invalide'}}});
  try{
    await chercher(b.page,'TG-LOM-BXKX38');
    await b.page.waitForFunction(()=>/Code non reconnu/.test(document.querySelector('#suggest').textContent));
    assert.ok(!b.appels.some(a=>a.chemin==='/lieux'));
  }finally{await b.fermer();}
});

test('mon repère à Lomé : porte validée sur la carte, photo, lien, suppression, sans compte',async()=>{
  const C='TG-LOM-BXKX83';
  const b=await ouvrir({position:{latitude:6.1319,longitude:1.2228,accuracy:8},api:{
    '/geocode':{geocode:C,occupant:null,pays:'TG',ville:'Lomé'},
    ['/geocode/'+C+'/details']:(req)=>({succes:true,indication:JSON.parse(req.postData()||'{}').indication||null,photo:true}),
    ['/geocode/'+C+'/supprimer']:{succes:true}}});
  try{
    const p=b.page;
    await ouvrirCapture(p);
    await p.click('#btnCapturer');
    await p.waitForSelector('#ctPointage:not([hidden])');
    assert.ok(!b.appels.some(a=>a.chemin==='/geocode'),'rien n’est envoyé avant validation');
    assert.equal(await p.isVisible('#mr-habiller'),false);
    // On place sa porte vue du ciel ; la carte d'avant revient ensuite.
    const ciel=await p.evaluate(()=>!!fondsCarte.satellite);
    if(ciel) assert.equal(await p.evaluate(()=>fondActif+' '+document.getElementById('ctPointageSatellite').textContent.trim()),'satellite Plan');
    await p.click('#ctPointageValider');
    await p.waitForSelector('#mr-habiller:not([hidden])');
    // Retour à la carte puis de nouveau « C'est ma porte » : toujours rien d'enregistré.
    assert.equal(await p.textContent('#mrContinuer'),'Créer mon lien');
    await p.fill('#mrNom','Chez Awa');
    await p.click('#mrRetour');
    await p.waitForSelector('#ctPointage:not([hidden])');
    await p.click('#ctPointageValider');
    await p.waitForSelector('#mr-habiller:not([hidden])');
    assert.equal(await p.inputValue('#mrNom'),'Chez Awa','ce qui est écrit reste');
    assert.ok(!b.appels.some(a=>a.chemin==='/geocode'),'aucun code avant « Créer mon lien »');
    assert.equal(await p.evaluate(()=>Lieux.liste().length+Store.lire('attente',[]).length),0);
    await p.setInputFiles('#mrPhoto',{name:'p.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64')});
    await p.waitForSelector('#mrPhotoVue:not([hidden])');
    await p.click('#mrDetails >> text=Portail noir');
    await p.click('#mrNoms >> text=Ma boutique');
    await p.click('#mrContinuer');
    await p.waitForSelector('#mr-pret:not([hidden])');
    const corps=JSON.parse(b.appels.find(a=>a.chemin==='/geocode'&&a.methode==='POST').corps);
    assert.ok(Math.abs(corps.lat-6.1319)<1e-4&&Math.abs(corps.lng-1.2228)<1e-4);
    assert.match(corps.telephone,/^000\d{12}$/);
    const put=JSON.parse(b.appels.find(a=>a.methode==='PUT').corps);
    assert.equal(put.indication,'Portail noir');
    assert.equal(put.telephone,corps.telephone,'même preuve que la création');
    assert.match(put.photo,/^data:image\/jpeg/);
    assert.equal(await p.evaluate(()=>fondActif),'plan');
    // À qui ? Une boutique écrit à un client ; le message change et se lit avant l'envoi.
    assert.equal(await p.textContent('#mrDestinataires [aria-pressed="true"]'),'Un client');
    await p.click('#mrDestinataires >> text=Un livreur');
    assert.match(await p.textContent('#mrMessage'),/pour la livraison\.\s*Portail noir/);
    const envoye=await p.evaluate(()=>{let u='';window.open=(x)=>{u=x;return null;};document.getElementById('btnWhatsApp').click();return decodeURIComponent(u);});
    assert.match(envoye,/^https:\/\/wa\.me\/\?text=Bonjour, voici l’adresse pour la livraison\.\nPortail noir\nhttp.*lieu\.html\?c=TG-LOM-BXKX83/);
    assert.equal(await p.textContent('#monCode'),C);
    assert.match(await p.getAttribute('#mrVoir','href'),/lieu\.html\?c=TG-LOM-BXKX83&n=Ma%20boutique/);
    p.once('dialog',(d)=>{assert.match(d.message(),/ne marchera plus/);d.accept();});
    await p.click('#mrSupprimer');
    await p.waitForSelector('#mr-intro:not([hidden])');
    assert.equal(await p.evaluate(()=>Lieux.liste().length),0);
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('mon repère hors des 16 pays : la porte se place à la main, sans fausse précision',async()=>{
  const b=await ouvrir({position:{latitude:48.85,longitude:2.35,accuracy:8},api:{'/geocode':{geocode:'CI-ABI-B6Q637'}}});
  try{
    const p=b.page;
    await ouvrirCapture(p);
    await p.click('#btnCapturer');
    await p.waitForSelector('#ctPointage:not([hidden])');
    await p.evaluate(()=>map.setView([48.85,2.35],16,{animate:false}));
    await p.click('#ctPointageValider');
    await p.waitForFunction(()=>/hors des 16 pays/.test(document.getElementById('toast').textContent));
    assert.ok(!b.appels.some(a=>a.chemin==='/geocode'),'porte hors zone : rien d’envoyé');
    await p.click('#btnCapturer');
    await p.waitForSelector('#ctPointage:not([hidden])');
    await p.evaluate(()=>map.setView([5.3461,-4.0203],18,{animate:false}));
    await p.click('#ctPointageValider');
    await p.waitForSelector('#mr-habiller:not([hidden])');
    await p.click('#mrContinuer');
    await p.waitForSelector('#mr-pret:not([hidden])');
    assert.ok(!('precision_m' in JSON.parse(b.appels.find(a=>a.chemin==='/geocode').corps)));
  }finally{await b.fermer();}
});

test('itinéraire depuis l’étranger : l’appli demande d’où partir au lieu de s’arrêter',async()=>{
  const b=await ouvrir({position:{latitude:46.81,longitude:-71.22,accuracy:8}});
  try{
    const p=b.page;
    await p.evaluate(()=>ouvrirFicheLieu({nom:'Aéroport Félix-Houphouët-Boigny',lat:5.25453,lng:-3.93286,distance_m:208}));
    assert.doesNotMatch(await p.textContent('.repere-lieu-info'),/208/,'distance au centre de la carte, pas à la personne');
    await p.click('.repere-lieu-action.primaire');
    await p.waitForSelector('#ecranTrajets:not([hidden])');
    assert.match(await p.textContent('#toast'),/hors des 16 pays/);
    assert.equal(await p.inputValue('#trArrivee'),'Aéroport Félix-Houphouët-Boigny');
    assert.equal(await p.getAttribute('#trDepart','placeholder'),'D’où partez-vous ?');
    assert.equal(await p.evaluate(()=>document.activeElement.id),'trDepart');
    if(process.env.CAPTURE) await p.screenshot({path:process.env.CAPTURE});
    await p.evaluate(()=>RepereTrajets.ouvrir({depart:{nom:'Plateau',lat:5.3236,lng:-4.0197},arrivee:{nom:'Aéroport',lat:5.25453,lng:-3.93286}}));
    assert.equal(await p.inputValue('#trDepart'),'Plateau');
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('règles d’Apple : ni police sur iPhone, ni texte libre sur la route',async()=>{
  const al=(id,type)=>({id,type,libelle:type,lat:5.3262,lng:-4.0205,confirmations:0,dementis:0,distance_m:300,age_min:5,fiabilite:60,commentaire:'texte interdit'});
  for(const iphone of [true,false]){
    const b=await ouvrir({iphone,position:{latitude:5.3253,longitude:-4.0213,accuracy:8},
      api:{'/signalements/proches':{signalements:[al(1,'controle'),al(2,'accident')]}}});
    try{
      const p=b.page;
      await p.waitForFunction(()=>S.alertes.some((a)=>a.type==='accident'));
      assert.equal(await p.evaluate(()=>S.alertes.some((a)=>a.type==='controle')),!iphone);
      assert.equal(await p.locator('#grilleTypes [data-type="controle"]').count(),iphone?0:1);
      assert.ok(await p.locator('#grilleTypes [data-type="accident"]').count());
      assert.equal(await p.evaluate(()=>{Vigilance.panneau();return document.querySelectorAll('#navSignalerGrille [data-type="controle"]').length;}),iphone?0:1);
      assert.equal(await p.locator('#signalNote').count(),0);
      assert.equal(await p.evaluate(()=>{majAlertes();return document.body.textContent.includes('texte interdit');}),false);
      assert.deepEqual(b.erreurs,[]);
    }finally{await b.fermer();}
  }
});

test('pharmacies de garde : la liste officielle s’ouvre, en Côte d’Ivoire seulement',async()=>{
  const lieu={nom:'Pharmacie du Test',categorie:'pharmacie',libelle:'Pharmacie',lat:5.3262,lng:-4.0205,distance_m:120};
  const b=await ouvrir({position:{latitude:5.3253,longitude:-4.0213,accuracy:8},api:{'/lieux/proches':{lieux:[lieu]}}});
  try{
    const p=b.page;
    await p.evaluate(()=>map.setView([5.3253,-4.0213],16,{animate:false}));
    assert.equal(await p.isVisible('#btnGarde'),false);
    await p.click('.filtres [data-cat="pharmacie"]');
    await p.waitForSelector('#btnGarde:visible');
    await p.waitForFunction(()=>document.getElementById('btnGarde').getBoundingClientRect().right<=innerWidth);
    if(process.env.CAPTURE_GARDE) await p.screenshot({path:process.env.CAPTURE_GARDE});
    await p.click('#btnGarde');
    await p.waitForSelector('#gardeOfficielle:visible');
    assert.equal(await p.getAttribute('#gardeOfficielle','href'),'https://www.unppci.org');
    await p.click('#fFermer');
    await p.evaluate(()=>map.setView([6.13,1.22],15,{animate:false}));   // Lomé
    await p.waitForSelector('#btnGarde',{state:'hidden'});
    await p.evaluate(()=>map.setView([5.3253,-4.0213],16,{animate:false}));
    await p.fill('#qDest','pharmacie de garde près de moi');await p.press('#qDest','Enter');
    await p.click('#demandeGarde');
    await p.waitForSelector('#gardeOfficielle:visible');
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('ma position suit la personne, montre sa précision et se tait quand l’appli est cachée',async()=>{
  const b=await ouvrir({position:{latitude:5.3253,longitude:-4.0213,accuracy:8}});
  try{
    const p=b.page;
    await p.waitForFunction(()=>marqueurMoi&&Position.veille!==null&&Position.recu>0);
    const contexte=p.context(),aller=(latitude,longitude,accuracy)=>contexte.setGeolocation({latitude,longitude,accuracy});
    const ou=()=>p.evaluate(()=>{const l=marqueurMoi.getLatLng();return [l.lat,l.lng];});
    const centre=()=>p.evaluate(()=>{const c=map.getCenter();return [c.lat,c.lng];});
    const depart=await centre();
    await aller(5.3258,-4.0210,8);
    await p.waitForFunction(()=>Math.abs(marqueurMoi.getLatLng().lat-5.3258)<1e-6);
    const c=await centre();assert.ok(Math.abs(c[0]-depart[0])<1e-5,'petit pas : la carte ne bouge pas');
    assert.equal(await p.locator('.repere-precision').count(),0);
    // Point douteux juste après un bon : ignoré.
    await aller(5.3290,-4.0150,400);await p.waitForTimeout(500);
    assert.ok(Math.abs((await ou())[0]-5.3258)<1e-6);
    // GPS moyen : le cercle le dit.
    await p.evaluate(()=>{Position.recu=0;});
    await aller(5.3259,-4.0209,70);
    await p.waitForSelector('.repere-precision',{state:'attached'});
    // Sorti de l'écran : la carte suit, sauf si la personne l'a déplacée.
    await aller(5.3400,-4.0209,9);
    await p.waitForFunction(()=>Math.abs(map.getCenter().lat-5.34)<.001);
    await p.evaluate(()=>{map.fire('dragstart');});
    await aller(5.3600,-4.0209,9);
    await p.waitForFunction(()=>Math.abs(marqueurMoi.getLatLng().lat-5.36)<1e-6);
    await p.waitForTimeout(300);assert.ok(Math.abs((await centre())[0]-5.34)<.001);
    // Appli cachée : plus de GPS ; elle revient : il reprend.
    const cacher=(h)=>p.evaluate((x)=>{Object.defineProperty(document,'hidden',{value:x,configurable:true});document.dispatchEvent(new Event('visibilitychange'));return Position.veille;},h);
    assert.equal(await cacher(true),null);
    assert.notEqual(await cacher(false),null);
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('signalement envoyé avec la position',async()=>{
  const b=await ouvrir({position:{latitude:14.672,longitude:-17.433,accuracy:10},
    api:{'/signalements':{succes:true,id:1}}});
  try{
    await b.page.click('#btnSignaler');
    await b.page.waitForSelector('#grilleTypes .typ',{state:'visible'});
    await b.page.click('#grilleTypes .typ');
    await b.page.click('#btnEnvoyerSignal');
    for(let i=0;i<40&&!b.appels.some(a=>a.chemin==='/signalements'&&a.methode==='POST');i++)
      await b.page.waitForTimeout(100);
    const envoi=b.appels.find(a=>a.chemin==='/signalements'&&a.methode==='POST');
    assert.ok(envoi,'POST /signalements attendu');
    const corps=JSON.parse(envoi.corps);
    assert.equal(corps.lat,14.672); assert.equal(corps.lng,-17.433);
  }finally{await b.fermer();}
});

test('signalement en roulant : la marque reste là où l’écran a été ouvert, sauf après trois minutes',async()=>{
  const b=await ouvrir({position:{latitude:5.3400,longitude:-4.0200,accuracy:10},api:{'/signalements':{succes:true,id:1}}});
  try{
    const p=b.page,posts=()=>b.appels.filter((a)=>a.chemin==='/signalements'&&a.methode==='POST').map((a)=>JSON.parse(a.corps).lat);
    const attendre=async(n)=>{for(let i=0;i<50&&posts().length<n;i++)await p.waitForTimeout(100);};
    await p.click('#btnSignaler');
    await p.waitForSelector('#grilleTypes .typ',{state:'visible'});
    await p.evaluate(()=>pointSignal.attente);
    await p.context().setGeolocation({latitude:5.3500,longitude:-4.0200,accuracy:10});
    await p.click('#grilleTypes .typ');await p.click('#btnEnvoyerSignal');await attendre(1);
    assert.equal(posts()[0],5.34);
    // Écran laissé ouvert : on reprend la position du moment.
    await p.click('#btnSignaler');await p.evaluate(()=>pointSignal.attente.then(()=>{pointSignal.debut-=200000;}));
    await p.context().setGeolocation({latitude:5.3600,longitude:-4.0200,accuracy:10});
    await p.click('#grilleTypes .typ');await p.click('#btnEnvoyerSignal');await attendre(2);
    assert.equal(posts()[1],5.36);
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('coordonnées saisies : la carte se centre dessus',async()=>{
  const b=await ouvrir();
  try{
    await chercher(b.page,'6.1319, 1.2228');
    await b.page.waitForSelector('#suggest .repere-result-item');
    assert.match(await b.page.textContent('#suggest'),/6\.13190, 1\.22280/);
    assert.ok(!b.appels.some(a=>a.chemin.startsWith('/geocode/decoder')),'pas de décodage de GeoCode');
    await b.page.click('#suggest .repere-result-item');
    await b.page.waitForFunction(()=>{const c=map.getCenter();return Math.abs(c.lat-6.1319)<0.01&&Math.abs(c.lng-1.2228)<0.01;});
  }finally{await b.fermer();}
});

test('« yamousoukro » (faute de frappe) propose Yamoussoukro',async()=>{
  const b=await ouvrir({api:{'/geocode/decoder/yamousoukro':{__statut:400,detail:'GeoCode mal formé'}}});
  try{
    await chercher(b.page,'yamousoukro');
    await b.page.waitForFunction(()=>/Yamoussoukro/.test(document.querySelector('#suggest').textContent));
  }finally{await b.fermer();}
});

test('un lieu trouvé malgré une faute est signalé « Nom proche »',async()=>{
  const b=await ouvrir({api:{'/lieux':{lieux:[
    {nom:'Pharmacie Annono',libelle:'Pharmacie',lat:5.34,lng:-4.02,commune:'Cocody',approche:true}]}}});
  try{
    await chercher(b.page,'pharmacie anono');
    await b.page.waitForFunction(()=>/Pharmacie Annono/.test(document.querySelector('#suggest').textContent));
    assert.match(await b.page.textContent('#suggest'),/Nom proche/);
  }finally{await b.fermer();}
});

test('fond RepèreMaps servi par nos tuiles, sans tuiles OpenStreetMap',async()=>{
  const b=await ouvrir();
  try{
    await b.page.waitForSelector('#map canvas.maplibregl-canvas, #map .leaflet-gl-layer',{timeout:15000});
    for(let i=0;i<50&&!b.exterieurs.some(x=>x.startsWith('tuiles-production.up.railway.app/afrique-ouest/'));i++)
      await b.page.waitForTimeout(200);
    const osm=b.exterieurs.filter(x=>x.startsWith('tile.openstreetmap.org'));
    assert.deepEqual(osm,[],'aucune tuile tile.openstreetmap.org avec WebGL');
    assert.ok(b.exterieurs.some(x=>x.startsWith('tuiles-production.up.railway.app/afrique-ouest/')),'tuiles demandées à notre serveur');
    const mention=await b.page.textContent('.leaflet-control-attribution');
    assert.match(mention,/OpenStreetMap/); assert.doesNotMatch(mention,/OpenFreeMap/);
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('nos tuiles en panne : repli sur OpenFreeMap',async()=>{
  const b=await ouvrir({tuiles:false});
  try{
    await b.page.waitForFunction(()=>/OpenFreeMap/.test(document.querySelector('.leaflet-control-attribution').textContent),null,{timeout:15000});
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('sur ordinateur, le panneau du bas s’ouvre et mène à la capture',async()=>{
  const b=await ouvrir();
  try{
    await b.page.setViewportSize({width:1400,height:850});
    await b.page.waitForTimeout(300);
    assert.ok(!(await b.page.isVisible('#btnAllerPartager')),'panneau replié au départ');
    await b.page.click('#repereSheetToggle');
    await b.page.waitForSelector('#btnAllerPartager',{state:'visible'});
    await b.page.click('#btnAllerPartager');
    await b.page.waitForSelector('#btnCapturer',{state:'visible'});
  }finally{await b.fermer();}
});

test('écran de capture : bon titre, aucun onglet trompeur allumé',async()=>{
  const b=await ouvrir();
  try{
    await ouvrirCapture(b.page);
    assert.equal((await b.page.textContent('#scrPartager h1')).trim(),'Créer mon repère');
    const allumes=await b.page.$$eval('#tabs button.on',l=>l.map(x=>x.textContent.trim()));
    assert.ok(!allumes.some(t=>/Trajets/.test(t)),'onglet Trajets allumé : '+allumes.join(','));
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

/* Trajet fictif tout droit vers le nord, 1,1 km, au format OSRM de Valhalla. */
const ROUTE_NORD={routes:[{duration:300,distance:1112,
  geometry:{type:'LineString',coordinates:[[-4.0213,5.3253],[-4.0213,5.3303],[-4.0213,5.3353]]},
  legs:[{steps:[
    {distance:1112,duration:300,name:'Boulevard Test',maneuver:{type:'depart',modifier:'straight',location:[-4.0213,5.3253]},geometry:{type:'LineString',coordinates:[[-4.0213,5.3253],[-4.0213,5.3353]]}},
    {distance:0,duration:0,name:'',maneuver:{type:'arrive',modifier:'straight',location:[-4.0213,5.3353]},geometry:{type:'LineString',coordinates:[[-4.0213,5.3353],[-4.0213,5.3353]]}}]}]}]};

test('guidage : le trait restant se raccourcit et la barre du bas suit',async()=>{
  const SIGNAUX={signaux:[{type:'feu',lat:5.3303,lng:-4.0212,libelle:'Feu tricolore',a_m:556},
    {type:'stop',lat:5.3340,lng:-4.0213,libelle:'Stop',a_m:967}],comptes:{feu:1,stop:1,cedez:0}};
  const b=await ouvrir({position:{latitude:5.3253,longitude:-4.0213,accuracy:8},route:ROUTE_NORD,
    api:{'/lieux/sur-trajet':SIGNAUX}});
  try{
    const p=b.page;
    await p.evaluate(()=>tracerTrajet({lat:5.3353,lng:-4.0213},'Arrivée test'));
    await p.waitForFunction(()=>Nav.route&&!document.getElementById('btnDemarrer').disabled,null,{timeout:10000});
    // Feux et stops : pictogrammes sur la carte et comptage sous le trajet.
    await p.waitForSelector('#tSignaux:not([hidden])',{timeout:10000});
    assert.match(await p.textContent('#tSignaux'),/1 feu · 1 stop/);
    assert.equal(await p.locator('.repere-signal-feu').count(),1);
    assert.equal(await p.locator('.repere-signal-stop').count(),1);
    // Vue d'ensemble (zoom < 15) : pictogrammes masqués ; de près : visibles.
    // Le cadrage du trajet peut encore être en cours : on insiste jusqu'au zoom 13.
    await p.waitForFunction(()=>{if(map.getZoom()<15)return true;map.setView([5.3303,-4.0213],13,{animate:false});map.fire('zoomend');return false;},null,{polling:200,timeout:10000});
    assert.ok(!(await p.locator('.repere-signal-feu').isVisible()));
    await p.evaluate(()=>{map.setView([5.3303,-4.0213],17,{animate:false});map.fire('zoomend');});
    assert.ok(await p.locator('.repere-signal-feu').isVisible());
    const envoi=b.appels.find((x)=>x.chemin==='/lieux/sur-trajet');
    assert.ok(envoi&&JSON.parse(envoi.corps).points.length>=2);
    await p.click('#btnDemarrer');
    await p.waitForSelector('#navBas',{state:'visible'});
    const longueurRestante=()=>p.evaluate(()=>{const l=lignesRestantes[1].getLatLngs();let d=0;
      for(let i=1;i<l.length;i++)d+=map.distance(l[i-1],l[i]);return d;});
    await p.waitForFunction(()=>/km|m/.test(document.getElementById('navDistance').textContent));
    const avant=await longueurRestante();
    await p.context().setGeolocation({latitude:5.3303,longitude:-4.0213,accuracy:8});
    await p.waitForFunction(()=>Nav.dernierPoint&&Nav.dernierPoint.lat>5.33,null,{timeout:10000});
    const apres=await longueurRestante();
    assert.ok(avant>1000&&apres<650&&apres>450,'restant '+Math.round(avant)+' → '+Math.round(apres));
    assert.match(await p.textContent('#navDistance'),/5\d\d m/);
    // Arrêté au feu : pas de « Feu tricolore dans 0 m », et pas de texte technique
    // (« Suivi GPS actif… ») quand tout va bien : la ligne d'état est vide.
    assert.doesNotMatch(await p.textContent('#repereGpsStatus'),/Feu tricolore|Suivi GPS/);
    // Plus loin, le feu passé laisse la place au stop suivant.
    await p.context().setGeolocation({latitude:5.3320,longitude:-4.0213,accuracy:8});
    await p.waitForFunction(()=>/Stop dans/.test(document.getElementById('repereGpsStatus').textContent),null,{timeout:10000});
    assert.match(await p.textContent('#repereGpsStatus'),/Stop dans 2\d\d m/);
    // Cap vers le nord : flèche orientée (0°).
    assert.equal(Math.round(await p.evaluate(()=>Nav.cap)),0);
    // Déplacer la carte suspend le suivi et affiche Recentrer.
    await p.evaluate(()=>map.fire('dragstart'));
    assert.ok(await p.isVisible('#navRecentrer'));
    await p.click('#navRecentrer');
    assert.ok(!(await p.isVisible('#navRecentrer')));
    await p.click('#navQuitter');
    await p.waitForSelector('#navBas',{state:'hidden'});
    // Quitter garde la fiche et son tracé ; la croix efface tout.
    await p.click('#tFermer');
    assert.equal(await p.locator('.repere-signal').count(),0);
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

// L'arrivée (5.3253, -4.0113) est-elle à l'écran, entre le bandeau et la barre du bas ?
const ARRIVEE_VISIBLE=()=>{
  const r=map.getContainer().getBoundingClientRect();
  const q=map.latLngToContainerPoint([5.3253,-4.0113]);
  const haut=document.getElementById('consigne').getBoundingClientRect().bottom-r.top;
  const bas=document.getElementById('navBas').getBoundingClientRect().top-r.top;
  return q.x>0&&q.x<r.width&&q.y>haut&&q.y<bas;
};

const ROUTE_EST={routes:[{duration:300,distance:1110,
  geometry:{type:'LineString',coordinates:[[-4.0213,5.3253],[-4.0163,5.3253],[-4.0113,5.3253]]},
  legs:[{steps:[
    {distance:1110,duration:300,name:'Rue Test',maneuver:{type:'depart',modifier:'straight',location:[-4.0213,5.3253]},geometry:{type:'LineString',coordinates:[[-4.0213,5.3253],[-4.0113,5.3253]]}},
    {distance:0,duration:0,name:'',maneuver:{type:'arrive',modifier:'straight',location:[-4.0113,5.3253]},geometry:{type:'LineString',coordinates:[[-4.0113,5.3253],[-4.0113,5.3253]]}}]}]}]};

test('moteur MapLibre : la carte tourne et s’incline en guidage, puis revient à plat',async()=>{
  const LIEUX={lieux:Array.from({length:12},(_,i)=>({nom:'Pharmacie '+i,categorie:'pharmacie',
    lat:5.3253+(i%4)*0.0004,lng:-4.0213+Math.floor(i/4)*0.0004,geocode:'CI-ABI-0000'+i}))};
  const b=await ouvrir({moteur:'maplibre',position:{latitude:5.3253,longitude:-4.0213,accuracy:8},route:ROUTE_EST,
    api:{'/lieux/proches':LIEUX}});
  try{
    const p=b.page;
    assert.equal(await p.evaluate(()=>window.MOTEUR_CARTE),'maplibre');
    assert.ok(await p.evaluate(()=>map.estMapLibre===true));
    await p.evaluate(()=>tracerTrajet({lat:5.3253,lng:-4.0113},'Arrivée est'));
    await p.waitForFunction(()=>Nav.route&&!document.getElementById('btnDemarrer').disabled,null,{timeout:10000});
    // Le tracé est dessiné par MapLibre (couche « line »).
    assert.ok(await p.evaluate(()=>map.getMaplibreMap().getStyle().layers.some((l)=>l.type==='line'&&/^repere-trait-/.test(l.id))));
    await p.click('#btnDemarrer');
    await p.context().setGeolocation({latitude:5.3253,longitude:-4.0183,accuracy:8});
    await p.waitForFunction(()=>Number.isFinite(Nav.cap),null,{timeout:10000});
    // Carte tournée dans le sens de marche, à plat (pas de vue 3D).
    await p.waitForFunction(()=>{const g=map.getMaplibreMap();return Math.abs(g.getBearing()-90)<3&&g.getPitch()<1&&!g.isMoving();},null,{timeout:10000});
    // Le reste du trajet (~780 m jusqu'à l'arrivée) tient à l'écran.
    assert.ok(await p.evaluate(ARRIVEE_VISIBLE),'arrivée hors de la zone libre');
    await p.screenshot({path:process.env.APERCU_GUIDAGE||'/tmp/apercu-maplibre-guidage.png'});
    await p.click('#navQuitter');
    await p.waitForFunction(()=>{const g=map.getMaplibreMap();return Math.abs(g.getBearing())<1&&g.getPitch()<1;},null,{timeout:10000});
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('simulation : la position avance le long du trajet et rien n’est enregistré',async()=>{
  // Position réelle du navigateur au Canada : la simulation doit l'ignorer.
  const b=await ouvrir({chemin:'index.html?simulation=1',position:{latitude:46.81,longitude:-71.21,accuracy:8},route:ROUTE_EST});
  try{
    const p=b.page;
    await p.waitForSelector('.repere-simu');
    assert.match(await p.textContent('.repere-simu'),/SIMULATION/);
    await p.evaluate(()=>RepereSimulation.placerDepart({lat:5.3253,lng:-4.0213}));
    await p.evaluate(()=>tracerTrajet({lat:5.3253,lng:-4.0113},'Arrivée est'));
    await p.waitForFunction(()=>Nav.route&&!document.getElementById('btnDemarrer').disabled,null,{timeout:10000});
    await p.evaluate(()=>RepereSimulation.vitesse(4));
    await p.click('#btnDemarrer');
    // ~3,7 m/s × 4 : la position avance vers l'est, cap 90°.
    await p.waitForFunction(()=>Nav.dernierPoint&&Nav.dernierPoint.lng>-4.0205,null,{timeout:15000});
    assert.equal(Math.round(await p.evaluate(()=>Nav.cap)),90);
    // Cadrage : le tronçon jusqu'à l'arrivée remplit la zone libre de l'écran.
    await p.waitForFunction(ARRIVEE_VISIBLE,null,{timeout:10000});
    assert.ok(Math.abs(await p.evaluate(()=>Nav.dernierPoint.lat)-5.3253)<0.0001,'reste sur le tracé');
    // Aucune écriture avec une position inventée.
    const refus=await p.evaluate(()=>Api.signaler({lat:5.3253,lng:-4.02,type:'bouchon'}).then(()=>'envoyé',(e)=>e.message));
    assert.match(refus,/simulation/);
    assert.ok(!b.appels.some((x)=>x.methode==='POST'&&/signalements|geocode|suivi/.test(x.chemin)));
    // Toucher longuement la carte en guidage ne change pas la destination.
    const avant=await p.evaluate(()=>[Nav.route.dest.lat,Nav.route.dest.lng]);
    await p.evaluate(()=>map.fire('mousedown',{latlng:L.latLng(5.33,-4.03)}));
    await p.waitForTimeout(900);
    assert.deepEqual(await p.evaluate(()=>[Nav.route.dest.lat,Nav.route.dest.lng]),avant);
    // Vitesse affichée en km/h ; flèche (pas de voiture dessinée).
    await p.waitForFunction(()=>/^\d+$/.test(document.getElementById('navVitesseVal').textContent));
    assert.ok(await p.isVisible('#navVitesse'));
    assert.equal(await p.locator('.repere-nav-fleche').count(),1);
    await p.screenshot({path:'/tmp/apercu-simulation.png'});
    await p.click('#navQuitter');
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('nouvelle version en ligne : rechargement automatique une seule fois, puis proposition',async()=>{
  const b=await ouvrir({fichiers:{'/version.json':JSON.stringify({version:'999'})}});
  try{
    const p=b.page;
    // Marque cette page : elle disparaît si l'appli se recharge.
    await p.evaluate(()=>{window.__avant=1;});
    await p.waitForFunction(()=>!window.__avant&&typeof RepereVersion!=='undefined',null,{timeout:15000});
    // Toujours en retard après rechargement : pas de boucle, un bandeau propose.
    await p.waitForSelector('.repere-maj',{timeout:15000});
    assert.match(await p.textContent('.repere-maj'),/v999/);
    assert.equal(await p.evaluate(()=>sessionStorage.getItem('repere-maj-tentee')),'999');
  }finally{await b.fermer();}
});

test('même version en ligne : rien ne se passe',async()=>{
  const b=await ouvrir({});
  try{
    const p=b.page;
    await p.evaluate(()=>{window.__avant=1;});
    assert.equal(await p.evaluate(()=>RepereVersion.verifier(true)),await p.evaluate(()=>window.REPERE_VERSION));
    await p.waitForTimeout(2500);
    assert.equal(await p.evaluate(()=>window.__avant),1);
    assert.equal(await p.locator('.repere-maj').count(),0);
  }finally{await b.fermer();}
});

// 600 m vers le nord (Avenue A), à droite sur Rue B pendant 400 m, arrivée.
const ROUTE_VIRAGE={routes:[{duration:200,distance:1000,
  geometry:{type:'LineString',coordinates:[[-4.0213,5.3253],[-4.0213,5.3307],[-4.0177,5.3307]]},
  legs:[{steps:[
    {distance:600,duration:120,name:'Avenue A',maneuver:{type:'depart',modifier:'straight',location:[-4.0213,5.3253]}},
    {distance:400,duration:80,name:'Rue B',maneuver:{type:'turn',modifier:'right',location:[-4.0213,5.3307]}},
    {distance:0,duration:0,name:'',maneuver:{type:'arrive',modifier:'straight',location:[-4.0177,5.3307]}}]}]}]};

test('virage : flèche blanche sur la route, bulle « Rue B », rue actuelle sous la flèche',async()=>{
  const b=await ouvrir({chemin:'index.html?simulation=1',route:ROUTE_VIRAGE});
  try{
    const p=b.page;
    // Départ à ~80 m du virage.
    await p.evaluate(()=>RepereSimulation.placerDepart({lat:5.3300,lng:-4.0213}));
    await p.evaluate(()=>tracerTrajet({lat:5.3307,lng:-4.0177},'Arrivée'));
    await p.waitForFunction(()=>Nav.route&&!document.getElementById('btnDemarrer').disabled,null,{timeout:10000});
    await p.click('#btnDemarrer');
    await p.waitForSelector('.repere-manoeuvre-pointe',{timeout:10000});
    assert.equal(await p.locator('.repere-manoeuvre-pointe').count(),1);
    assert.equal((await p.textContent('.repere-bulle-manoeuvre')).trim(),'Rue B');
    await p.waitForFunction(()=>{const e=document.querySelector('.repere-rue-actuelle');return e&&e.textContent==='Avenue A';},null,{timeout:10000});
    // Virage passé : la prochaine étape est l'arrivée, plus de flèche ; on roule sur Rue B.
    await p.evaluate(()=>RepereSimulation.vitesse(4));
    await p.waitForFunction(()=>Nav.dernierPoint&&Nav.dernierPoint.lng>-4.0200,null,{timeout:20000});
    await p.waitForFunction(()=>!document.querySelector('.repere-manoeuvre-pointe'),null,{timeout:10000});
    await p.waitForFunction(()=>{const e=document.querySelector('.repere-rue-actuelle');return e&&e.textContent==='Rue B';},null,{timeout:10000});
    await p.screenshot({path:'/tmp/apercu-virage.png'});
    await p.click('#navQuitter');
    assert.equal(await p.locator('.repere-bulle-manoeuvre').count(),0);
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

// Même trajet, avec les voies du virage (OSM turn:lanes) et une limite de 50 km/h.
const ROUTE_VOIES=JSON.parse(JSON.stringify(ROUTE_VIRAGE));
ROUTE_VOIES.routes[0].legs[0].steps[1].intersections=[{location:[-4.0213,5.3307],lanes:[
  {indications:['left'],valid:false},{indications:['straight'],valid:false},
  {indications:['straight','right'],valid:true,active:true,valid_indication:'right'}]}];
ROUTE_VOIES.routes[0].legs[0].annotation={maxspeed:[{speed:50,unit:'km/h'},{unknown:true}]};

test('voies et limite : flèches de voies avant le virage, panneau 50',async()=>{
  const b=await ouvrir({chemin:'index.html?simulation=1',route:ROUTE_VOIES});
  try{
    const p=b.page;
    await p.evaluate(()=>RepereSimulation.placerDepart({lat:5.3300,lng:-4.0213}));
    await p.evaluate(()=>tracerTrajet({lat:5.3307,lng:-4.0177},'Arrivée'));
    await p.waitForFunction(()=>Nav.route&&!document.getElementById('btnDemarrer').disabled,null,{timeout:10000});
    // La requête demande les limites de vitesse.
    await p.click('#btnDemarrer');
    await p.waitForSelector('#consigneVoies:not([hidden])',{timeout:10000});
    assert.equal(await p.locator('#consigneVoies .voie').count(),3);
    assert.equal(await p.locator('#consigneVoies .voie.bonne').count(),1);
    await p.waitForFunction(()=>{const e=document.getElementById('navLimite');return e&&!e.hidden&&e.textContent==='50';},null,{timeout:10000});
    await p.screenshot({path:'/tmp/apercu-voies.png'});
    // Virage passé : plus de voies ; segment sans limite connue : plus de panneau.
    await p.evaluate(()=>RepereSimulation.vitesse(4));
    await p.waitForFunction(()=>Nav.dernierPoint&&Nav.dernierPoint.lng>-4.0200,null,{timeout:20000});
    await p.waitForFunction(()=>document.getElementById('consigneVoies').hidden&&document.getElementById('navLimite').hidden,null,{timeout:10000});
    await p.click('#navQuitter');
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('repère au virage : « Au niveau de la pharmacie Koro, tournez à droite sur Rue B »',async()=>{
  const b=await ouvrir({chemin:'index.html?simulation=1',route:ROUTE_VIRAGE,
    api:{'/lieux/reperes-manoeuvres':(req)=>{
      const corps=JSON.parse(req.postData());
      return {reperes:corps.points.map(()=>({type:'lieu',expression:'la pharmacie Koro',nom:'Pharmacie Koro',categorie:'pharmacie',distance_m:12}))};
    }}});
  try{
    const p=b.page;
    await p.evaluate(()=>RepereSimulation.placerDepart({lat:5.3300,lng:-4.0213}));
    await p.evaluate(()=>tracerTrajet({lat:5.3307,lng:-4.0177},'Arrivée'));
    await p.waitForFunction(()=>Nav.route&&!document.getElementById('btnDemarrer').disabled,null,{timeout:10000});
    // Un seul point demandé : le virage (ni le départ ni l'arrivée).
    await p.waitForFunction(()=>Nav.route.etapes[1].repere,null,{timeout:10000});
    const appel=b.appels.find((x)=>x.chemin==='/lieux/reperes-manoeuvres');
    assert.equal(JSON.parse(appel.corps).points.length,1);
    await p.click('#btnDemarrer');
    await p.waitForFunction(()=>/Au niveau de la pharmacie Koro, tournez à droite sur Rue B/.test(document.getElementById('consigneTexte').textContent),null,{timeout:10000});
    await p.click('#navQuitter');
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('inondation signalée : le calcul la contourne et le dit',async()=>{
  const b=await ouvrir({chemin:'index.html?simulation=1',route:ROUTE_VIRAGE,
    api:{'/signalements/proches':{signalements:[
      {id:1,type:'inondation',lat:5.3280,lng:-4.0213},
      {id:2,type:'embouteillage',lat:5.3290,lng:-4.0213}]}}});
  try{
    const p=b.page;
    const urls=[];
    p.on('request',(r)=>{if(/valhalla/.test(r.url()))urls.push(decodeURIComponent(r.url()));});
    await p.evaluate(()=>RepereSimulation.placerDepart({lat:5.3253,lng:-4.0213}));
    await p.evaluate(()=>tracerTrajet({lat:5.3307,lng:-4.0177},'Arrivée'));
    await p.waitForFunction(()=>Nav.route&&!document.getElementById('btnDemarrer').disabled,null,{timeout:10000});
    // Seule l'inondation est évitée (un embouteillage ne ferme pas la route).
    const u=urls.find((x)=>x.includes('exclude_locations'));
    assert.ok(u,'exclude_locations envoyé');
    assert.match(u,/"exclude_locations":\[\{"lat":5\.328,"lon":-4\.0213\}\]/);
    assert.match(await p.textContent('#routeModeInfo'),/Évite 1 route signalée/);
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('pour le livreur : indication écrite dans l’appli, lue sur la page partagée',async()=>{
  const CODE='CI-ABI-B6Q637';
  const b=await ouvrir({api:{
    ['/citoyens/moi/geocodes/'+CODE+'/details']:(req)=>({succes:true,geocode:CODE,indication:JSON.parse(req.postData()).indication,photo:false}),
    ['/geocode/'+CODE+'/details']:{succes:true,geocode:CODE,indication:null,photo:null}}});
  try{
    const p=b.page;
    await p.evaluate((c)=>{S.user={nom:'Awa'};Store.ecrire('user',S.user);
      Store.ecrire('lieux',[{nom:'Maison',geocode:c,ajoute:Date.now()}]);majLieux();},CODE);
    await p.evaluate(()=>allerA('scrLieux'));
    await p.click('#mesLieux >> text=Pour le livreur');
    await p.fill('#dlIndication','Maison bleue derrière la mosquée, portail noir');
    await p.click('#dlEnregistrer');
    await p.waitForFunction(()=>!document.querySelector('dialog.repere-details-livraison'));
    const put=b.appels.find((x)=>x.methode==='PUT'&&x.chemin.endsWith('/details'));
    assert.equal(JSON.parse(put.corps).indication,'Maison bleue derrière la mosquée, portail noir');
    assert.ok(!('photo' in JSON.parse(put.corps)),'photo inchangée : non envoyée');
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
  // Page ouverte par le destinataire du lien.
  const c=await ouvrir({chemin:'lieu.html?c='+CODE,pret:'!!document.getElementById("titre")',api:{
    ['/geocode/decoder/'+CODE]:{succes:true,geocode:CODE,lat:5.3461,lng:-4.0203,quartier:'Adjamé',ville:'Abidjan'},
    ['/geocode/'+CODE+'/details']:{succes:true,geocode:CODE,indication:'Maison bleue derrière la mosquée',photo:null}}});
  try{
    await c.page.waitForSelector('#livreur:not([hidden])',{timeout:10000});
    assert.match(await c.page.textContent('#livreurTexte'),/Maison bleue derrière la mosquée/);
    assert.deepEqual(c.erreurs,[]);
  }finally{await c.fermer();}
});

function encoder6(points){let s='',pa=0,pb=0;const un=(v)=>{v=v<0?~(v<<1):(v<<1);let o='';while(v>=0x20){o+=String.fromCharCode((0x20|(v&0x1f))+63);v>>=5;}return o+String.fromCharCode(v+63);};
  for(const [la,ln] of points){const a=Math.round(la*1e6),b=Math.round(ln*1e6);s+=un(a-pa)+un(b-pb);pa=a;pb=b;}return s;}
const ROUTE_TRANSPORT={trip:{locations:[{date_time:'2026-12-22T07:30'},{date_time:'2026-12-22T08:05'}],legs:[{summary:{time:2100,length:9.4},
  shape:encoder6([[5.3253,-4.0213],[5.3263,-4.0223],[5.3300,-4.0500],[5.3320,-4.0700],[5.3300,-4.0800]]),
  maneuvers:[
    {type:1,instruction:'Marchez vers le nord sur Rue A.',time:240,length:0.2,travel_mode:'pedestrian',travel_type:'foot',begin_shape_index:0,end_shape_index:1},
    {type:30,instruction:'Prenez le 720 en direction de Yopougon Lavage Saint André.',time:900,length:4,travel_mode:'transit',travel_type:'bus',begin_shape_index:1,end_shape_index:2,
      transit_info:{short_name:'720',long_name:'Yopougon ↔ Palmeraie',headsign:'Yopougon Lavage Saint André',operator_name:'monbus / Navette',color:1538498,text_color:16777215,transit_stops:[{},{},{},{},{},{}]}},
    {type:33,instruction:'Changez pour le 726.',time:700,length:4.9,travel_mode:'transit',travel_type:'bus',begin_shape_index:2,end_shape_index:3,
      transit_info:{short_name:'726',headsign:'Attié',operator_name:'monbus',transit_stops:[{},{},{},{},{}]}},
    {type:2,instruction:'Marchez vers le nord.',time:200,length:0.2,travel_mode:'pedestrian',travel_type:'foot',begin_shape_index:3,end_shape_index:4},
    {type:4,instruction:'Vous êtes arrivé.',time:0,length:0,travel_mode:'pedestrian',travel_type:'foot',begin_shape_index:4,end_shape_index:4}]}]}};

test('quitter le guidage garde la destination ; la croix ferme complètement',async()=>{
  const b=await ouvrir({position:{latitude:5.3253,longitude:-4.0213,accuracy:8},route:ROUTE_NORD});
  try{
    const p=b.page;
    await p.evaluate(()=>tracerTrajet({lat:5.3353,lng:-4.0213},'Pharmacie du Plateau'));
    await p.waitForFunction(()=>Nav.route&&!document.getElementById('btnDemarrer').disabled);
    await p.click('#btnDemarrer');
    await p.waitForFunction(()=>Nav.actif);
    await p.click('#navQuitter');
    assert.equal(await p.evaluate(()=>Nav.actif),false);
    assert.equal(await p.isVisible('#trajet'),true);
    assert.match(await p.textContent('#tDest'),/Pharmacie du Plateau/);
    // On peut repartir aussitôt.
    await p.click('#btnDemarrer');
    await p.waitForFunction(()=>Nav.actif);
    await p.click('#navQuitter');
    await p.click('#tFermer');
    assert.equal(await p.isVisible('#trajet'),false);
    assert.equal(await p.evaluate(()=>derniereDestination),null);
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

async function ouvrirTransport(options){
  const b=await ouvrir(Object.assign({position:{latitude:5.3253,longitude:-4.0213,accuracy:8},route:ROUTE_TRANSPORT},options));
  const p=b.page;
  await p.evaluate(()=>{const r=document.querySelector('input[name="routeMode"][value="transport"]');r.checked=true;r.dispatchEvent(new Event('change',{bubbles:true}));});
  await p.evaluate(()=>tracerTrajet({lat:5.3300,lng:-4.0800},'Yopougon'));
  await p.waitForSelector('.repere-option-tc',{timeout:10000});
  return b;
}

test('transports en commun : proposition › détail › Démarrer garde la liste, sans ouvrir le guidage',async()=>{
  const b=await ouvrirTransport();
  try{
    const p=b.page;
    // La liste des propositions d'abord : pas de Démarrer tant qu'aucune n'est choisie.
    assert.equal(await p.isVisible('#btnDemarrer'),false);
    await p.click('.repere-option-tc');
    await p.waitForSelector('#volet:not([hidden]) .repere-frise');
    assert.equal((await p.textContent('#voletChaine .chaine')).replace(/\s+/g,''),'4›720›726›3');
    const frise=await p.textContent('#tTransport .repere-frise');
    assert.match(frise,/Votre position/);
    assert.match(frise,/Marchez 4 min/);
    assert.match(frise,/720\s*Yopougon Lavage Saint André/);
    assert.match(frise,/5 arrêts · 15 min · SOTRA/);
    assert.match(await p.textContent('#tTransport'),/Jungle Bus/);
    // L'heure de montée est celle de l'arrêt de montée.
    assert.match(await p.textContent('.repere-frise .monte .droite time'),/^\d{2}:\d{2}$/);
    // Fermer revient aux propositions, pas à la carte vide.
    await p.click('#voletFermer');
    assert.equal(await p.isVisible('.repere-option-tc'),true);
    await p.click('.repere-option-tc');
    await p.click('#voletDemarrer');
    await p.waitForTimeout(700);
    assert.equal(await p.evaluate(()=>Nav.actif),false,'le guidage ne démarre pas tout seul');
    assert.equal(await p.isVisible('#consigne'),false);
    assert.equal(await p.getAttribute('#volet','data-hauteur'),'plein');
    assert.equal(await p.isVisible('#voletFin'),true);
    // Au départ : l'étape de marche est l'étape en cours.
    await p.waitForSelector('.repere-frise > .courant.marche');
    assert.match(await p.textContent('#voletBande'),/Marchez .* · 720/);
    // Bouton carte : le volet se réduit et la carte apparaît, toujours sans guidage.
    await p.click('.repere-frise [data-action="carte"] >> nth=0');
    assert.equal(await p.getAttribute('#volet','data-hauteur'),'mini');
    assert.equal(await p.evaluate(()=>Nav.actif),false);
    await p.click('#voletPoignee');
    assert.equal(await p.getAttribute('#volet','data-hauteur'),'moitie');
    // Fin : la destination reste (détail, puis propositions) ; la croix finale ferme tout.
    await p.click('#voletFin');
    assert.equal(await p.isVisible('#voletDemarrer'),true);
    await p.click('#voletFermer');
    assert.match(await p.textContent('#tDest'),/Yopougon/);
    await p.click('#tFermer');
    assert.equal(await p.isVisible('#volet'),false);
    assert.equal(await p.isVisible('#tabs'),true);
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('transports en commun : « Navigation » guide à pied jusqu’à l’arrêt, Quitter rend la liste',async()=>{
  const b=await ouvrirTransport();
  try{
    const p=b.page;
    await p.click('.repere-option-tc');
    await p.click('#voletDemarrer');
    await p.waitForTimeout(500);
    await p.click('.repere-frise [data-action="naviguer"] >> nth=0');
    await p.waitForFunction(()=>Nav.actif);
    assert.equal(await p.isVisible('#volet'),false);
    assert.equal(await p.evaluate(()=>lireOptionsTrajet().mode),'pied');
    assert.ok(await p.evaluate(()=>Nav.longueur<400),'seulement la marche, pas tout le trajet');
    assert.match(await p.textContent('#navNote'),/720/);
    await p.click('#navQuitter');
    await p.waitForSelector('#volet:not([hidden])');
    assert.equal(await p.evaluate(()=>Nav.actif),false);
    assert.equal(await p.evaluate(()=>TrajetTC.phase()),'encours');
    assert.equal(await p.evaluate(()=>lireOptionsTrajet().mode),'transport');
    assert.ok(await p.evaluate(()=>Nav.longueur>3000),'le trajet complet est revenu');
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('transports en commun : étape suivie dans le bus et alerte avant la descente',async()=>{
  const b=await ouvrirTransport();
  try{
    const p=b.page;
    await p.click('.repere-option-tc');
    await p.click('#voletDemarrer');
    await p.waitForSelector('.repere-frise > .courant.marche');
    // Dans le 720, à environ 200 m de l'arrêt de descente.
    await p.context().setGeolocation({latitude:5.3298,longitude:-4.0482,accuracy:8});
    await p.waitForSelector('.repere-frise > .courant.vehicule');
    assert.match(await p.textContent('#voletBande'),/720 · Descendez à .* dans/);
    await p.waitForFunction(()=>/Préparez-vous à descendre/.test(document.getElementById('toast').textContent));
    assert.equal(await p.locator('.repere-frise > .fait').count(),1);
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('transports en commun : « Arriver à » envoie l’heure choisie au serveur', async () => {
  const b=await ouvrir({position:{latitude:5.3253,longitude:-4.0213,accuracy:8},route:ROUTE_TRANSPORT});
  try{const p=b.page;
    const urls=[];p.on('request',r=>{if(/valhalla/.test(r.url()))urls.push(decodeURIComponent(r.url()));});
    await p.evaluate(()=>{const r=document.querySelector('input[name="routeMode"][value="transport"]');r.checked=true;r.dispatchEvent(new Event('change',{bubbles:true}));});
    await p.evaluate(()=>tracerTrajet({lat:5.3300,lng:-4.0800},'Yopougon'));
    await p.waitForSelector('.repere-option-tc');
    assert.equal(await p.isVisible('#btnQuand'),true);
    await p.click('#btnQuand');
    await p.check('input[name="quandType"][value="2"]');
    await p.fill('#quandHeure','08:00');
    await p.click('#quandOk');
    await p.waitForFunction(()=>document.getElementById('quandLibelle').textContent==='Arrivée à 08:00');
    await p.waitForFunction(()=>true);await p.waitForTimeout(800);
    assert.ok(urls.some(u=>/"date_time":\{"type":2,"value":"\d{4}-\d{2}-\d{2}T08:00"\}/.test(u)),'heure d’arrivée transmise');
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('écran Trajets : Domicile, recherche, récents et départ choisi',async()=>{
  const LIEUX={lieux:[{nom:'Pharmacie du Plateau',libelle:'Pharmacie',commune:'Plateau',lat:5.3353,lng:-4.0213,distance_m:1100}]};
  const b=await ouvrir({position:{latitude:5.3253,longitude:-4.0213,accuracy:8},route:ROUTE_NORD,api:{'/lieux':LIEUX}});
  try{
    const p=b.page;
    await p.click('#tabs button[data-scr="trajets"]');
    await p.waitForSelector('#ecranTrajets',{state:'visible'});
    assert.ok(!(await p.isVisible('#tabs')));
    assert.match(await p.textContent('#trListe'),/Récent/);
    // Domicile non défini : l'écran passe en mode « Définir Domicile ».
    await p.click('[data-raccourci="domicile"]');
    assert.match(await p.textContent('#trDefinir'),/Définir Domicile/);
    await p.fill('#trArrivee','pharmacie');
    await p.waitForSelector('.repere-tr-ligne-btn:has-text("Pharmacie du Plateau")');
    await p.click('.repere-tr-ligne-btn:has-text("Pharmacie du Plateau")');
    assert.match(await p.textContent('[data-raccourci="domicile"]'),/Pharmacie du Plateau/);
    // Domicile défini : un appui lance le trajet.
    await p.click('[data-raccourci="domicile"]');
    await p.waitForSelector('#ecranTrajets',{state:'hidden'});
    await p.waitForFunction(()=>Nav.route&&!document.getElementById('btnDemarrer').disabled,null,{timeout:10000});
    assert.match(await p.textContent('#tDest'),/Domicile/);
    // La destination apparaît dans les récents.
    await p.evaluate(()=>finirTrajet());
    await p.click('#tabs button[data-scr="trajets"]');
    assert.match(await p.textContent('#trListe'),/Domicile/);
    // Mode à pied choisi depuis l'écran.
    await p.click('.repere-tr-mode[data-mode="pied"]');
    assert.equal(await p.evaluate(()=>document.querySelector('input[name="routeMode"]:checked').value),'pied');
    // Départ choisi : aperçu seulement, pas de bouton Démarrer.
    await p.click('#trDepart');
    assert.match(await p.textContent('#trListe'),/Votre position/);
    await p.fill('#trDepart','pharmacie');
    await p.click('.repere-tr-ligne-btn:has-text("Pharmacie du Plateau")');
    await p.fill('#trArrivee','pharmacie');
    await p.click('.repere-tr-ligne-btn:has-text("Pharmacie du Plateau")');
    await p.waitForSelector('#btnApercu:not([hidden])',{timeout:10000});
    assert.ok(!/Votre position/.test(await p.textContent('#tcDepartNom')),'le départ choisi est affiché');
    assert.ok(!(await p.isVisible('#btnDemarrer')));
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('Explorer hors zone propose les villes couvertes ; onglet Enregistrés',async()=>{
  const b=await ouvrir({position:{latitude:46.81,longitude:-71.21,accuracy:8}});
  try{
    const p=b.page;
    await p.evaluate(()=>map.setView([46.81,-71.21],14,{animate:false}));
    await p.waitForSelector('.repere-nearby-ville',{state:'attached',timeout:10000});
    assert.equal(await p.locator('.repere-nearby-ville').count(),3);
    await p.evaluate(()=>document.querySelector('.repere-nearby-ville').click());
    await p.waitForFunction(()=>Math.abs(map.getCenter().lat-5.32)<0.05,null,{timeout:10000});
    await p.click('#tabs button[data-scr="scrLieux"]');
    await p.waitForSelector('#scrLieux.on');
    assert.match(await p.textContent('#mesRaccourcis'),/Domicile[\s\S]*Pas encore défini/);
    await p.click('#mesRaccourcis .chip');
    await p.waitForSelector('#ecranTrajets',{state:'visible'});
    assert.match(await p.textContent('#trDefinir'),/Définir Domicile/);
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('Contribuer : ajouter un lieu en plaçant la carte, puis le voir en attente',async()=>{
  const envois=[];
  const b=await ouvrir({position:{latitude:6.1319,longitude:1.2228,accuracy:8},api:{
    '/propositions/moi':()=>({propositions:envois.map((c,i)=>({id:i+1,genre:c.genre,libelle:'Lieu à ajouter',nom:c.nom,statut:'en_attente',cree_le:new Date().toISOString()})),comptes:{en_attente:envois.length}}),
    '/propositions':(req)=>{envois.push(JSON.parse(req.postData()));return {succes:true,doublon:false,message:'Merci ! Votre proposition sera vérifiée avant publication.'};}
  }});
  try{
    const p=b.page;
    await p.click('#tabs button[data-scr="scrContribution"]');
    await p.waitForSelector('#scrContribution.on');
    assert.match(await p.textContent('#ctNiveau'),/niv\. 1/);
    await p.waitForSelector('#ctListe .repere-ct-vide');
    await p.click('#ctActions [data-action="ajouter"]');
    await p.waitForSelector('#ctPointage',{state:'visible'});
    assert.ok(!(await p.isVisible('#tabs')));
    await p.evaluate(()=>map.setView([6.1330,1.2240],18,{animate:false}));
    await p.click('#ctPointageValider');
    await p.waitForSelector('#ctNomLieu');
    await p.click('#ctEnvoyer');
    await p.fill('#ctNomLieu','Boutique Awa');
    await p.click('#fCorps .chip[data-cat="commerce"]');
    await p.click('#ctEnvoyer');
    assert.equal(envois.length,0,'pas d’envoi sans consentement');
    await p.check('#ctConsent');
    await p.click('#ctEnvoyer');
    await p.waitForSelector('#ctListe .repere-ct-prop');
    assert.equal(envois.length,1);
    assert.equal(envois[0].genre,'ajout');
    assert.equal(envois[0].categorie,'commerce');
    assert.ok(Math.abs(envois[0].lat-6.1330)<1e-4 && Math.abs(envois[0].lng-1.2240)<1e-4);
    assert.match(envois[0].appareil,/^c-[0-9a-f]{32}$/);
    assert.match(await p.textContent('#ctListe'),/Boutique Awa[\s\S]*En attente/);
    assert.match(await p.textContent('#ctNiveau'),/6 points/);
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('changement de vue : Satellite puis Par défaut puis Détaillé, sans empilement',async()=>{
  const b=await ouvrir({position:{latitude:5.348,longitude:-4.02,accuracy:8}});
  try{
    const p=b.page;
    const etat=()=>p.evaluate(()=>Object.entries(fondsCarte).filter(([,c])=>map.hasLayer(c)).map(([n])=>n).sort().join('+'));
    const clic=async(sel)=>{await p.evaluate(s=>document.querySelector(s).click(),sel);await p.waitForTimeout(200);};
    if(!(await p.$('[data-fond="satellite"]'))){assert.ok(true);return;} // pas de clé satellite configurée
    await clic('[data-fond="satellite"]');assert.equal(await etat(),'satellite');
    await clic('#repereMapPlan');assert.equal(await etat(),'plan');
    await clic('[data-fond="satellite"]');await clic('#repereMapDetail');assert.equal(await etat(),'details');
    await clic('#repereMapPlan');assert.equal(await etat(),'plan');
    assert.equal(await p.getAttribute('[data-fond="satellite"]','aria-pressed'),'false');
    assert.equal(await p.getAttribute('#repereMapPlan','aria-pressed'),'true');
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('journal des erreurs : un plantage part à l’API, une seule fois, sans position',async()=>{
  const recus=[];
  const b=await ouvrir({position:{latitude:5.348,longitude:-4.02,accuracy:8},api:{'/erreurs':(req)=>{recus.push(JSON.parse(req.postData()));return {succes:true};}}});
  try{
    const p=b.page;
    await p.evaluate(()=>{window.REPERE_ERREURS_TEST=true;
      for(let i=0;i<3;i++)setTimeout(()=>{throw new Error('Essai de plantage');},0);});
    await p.waitForTimeout(800);
    assert.equal(recus.length,1);
    assert.match(recus[0].message,/Essai de plantage/);
    assert.equal(recus[0].version,await p.evaluate(()=>String(window.REPERE_VERSION)));
    assert.ok(!('lat' in recus[0])&&!('position' in recus[0]));
  }finally{await b.fermer();}
});

// Trois itinéraires possibles entre le Plateau et Cocody (tracés simplifiés).
const pasR=(d,n,type,modifier,location)=>({distance:d,duration:d/8,name:n,mode:'driving',maneuver:{type,modifier,location},geometry:{type:'LineString',coordinates:[location,location]}});
const itineraire=(c,duration,distance)=>({duration,distance,geometry:{type:'LineString',coordinates:c},legs:[{duration,distance,steps:[
  pasR(500,'Avenue A','depart','',c[0]),pasR(distance-500,'Rue B','turn','right',c[1]),pasR(0,'','arrive','',c[c.length-1])]}]});
const P0=[-4.0213,5.3253],P1=[-4.0205,5.3300],PF=[-3.9890,5.3560];
const TROIS={code:'Ok',routes:[itineraire([P0,P1,[-4.0120,5.3440],PF],960,5600),itineraire([P0,P1,[-3.9930,5.3370],PF],1080,6100)]};
const DEPART={latitude:5.3253,longitude:-4.0213,accuracy:8};
const fichePrete=(p)=>p.waitForFunction(()=>Nav.route&&!document.querySelector('#trajet.calcul')&&!document.getElementById('btnDemarrer').disabled,null,{timeout:10000});

test('durées sur les tracés : toucher l’autre route la choisit',async()=>{
  const b=await ouvrir({position:DEPART,route:TROIS});
  try{
    const p=b.page;
    await p.evaluate(()=>tracerTrajet({lat:5.3560,lng:-3.9890},'Cocody'));
    await fichePrete(p);
    // La carte glisse vers le trajet : attendre que l'étiquette soit à l'écran et immobile.
    await p.waitForFunction(()=>{const e=document.querySelector('.repere-duree-route:not(.choisie) span');if(!e)return false;
      const r=e.getBoundingClientRect(),k=Math.round(r.x)+','+Math.round(r.y),pareil=window.__k===k;window.__k=k;
      return pareil&&r.top>0&&r.left>0&&r.bottom<innerHeight&&r.right<innerWidth;},null,{polling:300,timeout:15000});
    assert.match(await p.textContent('.repere-duree-route.choisie'),/16 min/);
    await p.click('.repere-duree-route:not(.choisie) span');
    assert.match(await p.textContent('.repere-duree-route.choisie'),/18 min/);
    assert.match(await p.textContent('#tDuree'),/18 min/);
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('menu du trajet : rappel de départ, inversion, aperçu des étapes et lien partagé',async()=>{
  const b=await ouvrir({position:DEPART,route:TROIS});
  try{
    const p=b.page;
    await p.evaluate(()=>tracerTrajet({lat:5.3560,lng:-3.9890},'Cocody'));
    await fichePrete(p);
    await p.click('#tcMenu');
    await p.click('text=Programmer un rappel de départ');
    await p.selectOption('#rapJour','1'); await p.fill('#rapHeure','08:00');
    assert.match(await p.textContent('#rapCalcul'),/Partez à 07:44/);
    const [f]=await Promise.all([p.waitForEvent('download'),p.click('#rapCalendrier')]);
    const ics=require('node:fs').readFileSync(await f.path(),'utf8');
    assert.match(ics,/DTSTART:\d{8}T074400Z/); assert.match(ics,/TRIGGER:-PT10M/);
    await p.click('#tcInverser');
    await p.waitForSelector('#btnApercu:not([hidden])');
    assert.equal(await p.textContent('#tcDepartNom'),'Cocody');
    assert.equal(await p.isVisible('#btnDemarrer'),false);
    await p.waitForFunction(()=>!document.querySelector('#trajet.calcul'));
    await p.click('#btnApercu'); await p.click('#apApres');
    assert.match(await p.textContent('#apTexte'),/Rue B/); assert.equal(await p.textContent('#apRang'),'2 sur 3');
    await p.click('#apFermer');
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
  const c=await ouvrir({position:DEPART,route:TROIS,chemin:'index.html?vers=5.35600,-3.98900,Chez+Awa&mode=pied'});
  try{
    await c.page.waitForFunction(()=>/Chez Awa/.test(document.getElementById('tDest').textContent)&&Nav.route,null,{timeout:15000});
    assert.equal(await c.page.evaluate(()=>lireOptionsTrajet().mode),'pied');
    assert.doesNotMatch(await c.page.evaluate(()=>location.search),/vers=|mode=/);
    assert.deepEqual(c.erreurs,[]);
  }finally{await c.fermer();}
});

test('arrêts : ajouter, changer l’ordre, retirer ; le serveur reçoit les points dans l’ordre',async()=>{
  const b=await ouvrir({position:DEPART,route:TROIS,api:{'/lieux/proches':{lieux:[{nom:'Station A',lat:5.3290,lng:-4.0180},{nom:'Station B',lat:5.3360,lng:-4.0200}]}}});
  try{
    const p=b.page; let derniere=null;
    p.on('request',(r)=>{if(/valhalla/.test(r.url())){const j=JSON.parse(new URL(r.url()).searchParams.get('json'));if(j.costing==='auto')derniere=j;}});
    await p.evaluate(()=>tracerTrajet({lat:5.3560,lng:-3.9890},'Cocody'));
    await fichePrete(p);
    for(const n of ['Station A','Station B']){
      await p.click('#btnAjouterArret'); await p.click('#trCategories button'); await p.click('#trListe >> text='+n); await fichePrete(p);
    }
    assert.deepEqual(derniere.locations.map((x)=>x.lat),[5.3253,5.3290,5.3360,5.3560]);
    assert.equal(derniere.alternates,0);
    await p.click('#tcEtapes');
    await p.focus('#etListe li:nth-child(2) .poignee'); await p.keyboard.press('ArrowDown');
    await p.waitForFunction(()=>/Trajet complet/.test(document.getElementById('etTotal').textContent));
    await p.click('#etOk'); await fichePrete(p);
    assert.deepEqual(derniere.locations.map((x)=>x.lat),[5.3253,5.3360,5.3290,5.3560]);
    await p.click('#tcEtapes'); await p.click('#etListe li:nth-child(2) .retirer'); await p.click('#etOk'); await fichePrete(p);
    assert.match(await p.textContent('#tcEtapesNom'),/Par Station A/);
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('guidage : boussole, voix, autres itinéraires avec leur écart',async()=>{
  const b=await ouvrir({position:DEPART,route:TROIS});
  try{
    const p=b.page;
    await p.evaluate(()=>tracerTrajet({lat:5.3560,lng:-3.9890},'Cocody'));
    await fichePrete(p); await p.click('#btnDemarrer'); await p.waitForFunction(()=>Nav.actif&&Nav.dernierPoint);
    await p.click('#navBoussole'); assert.equal(await p.getAttribute('#navBoussole','aria-pressed'),'true');
    await p.click('#btnVoix'); assert.equal(await p.evaluate(()=>Nav.muet),true); await p.click('#btnVoix');
    await p.click('#navRoutes');
    await p.waitForSelector('.repere-duree-route'); await p.waitForTimeout(900);
    assert.match(await p.textContent('.repere-duree-route'),/\+2 min/);
    await p.click('.repere-duree-route span');
    assert.equal(await p.evaluate(()=>Math.round(Nav.route.duree)),1080);
    assert.equal(await p.evaluate(()=>Nav.actif),true);
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('mode moto : profil motorcycle demandé, options de conduite, véhicule retenu',async()=>{
  const b=await ouvrir({position:DEPART,route:TROIS});
  try{
    const p=b.page, vus=[];
    p.on('request',(r)=>{if(/valhalla/.test(r.url()))vus.push(JSON.parse(new URL(r.url()).searchParams.get('json')).costing);});
    await p.evaluate(()=>tracerTrajet({lat:5.3560,lng:-3.9890},'Cocody'));
    await fichePrete(p);
    vus.length=0;
    await p.click('.repere-mode-options label:has(input[value="moto"])');
    await p.waitForFunction(()=>document.getElementById('tTitre').textContent==='Moto'&&!document.querySelector('#trajet.calcul'));
    assert.equal(vus[0],'motorcycle');
    assert.ok(await p.isVisible('#btnOptionsTrajet'));
    await p.reload(); await p.waitForFunction(()=>typeof lireOptionsTrajet==='function');
    assert.equal(await p.evaluate(()=>lireOptionsTrajet().mode),'moto');
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('sur ordinateur : la carte reste visible à côté du menu et des panneaux',async()=>{
  const b=await ouvrir();
  try{
    const p=b.page;
    await p.setViewportSize({width:1280,height:800});
    for(const id of ['scrLieux','scrContribution','scrProfil']){
      await p.click('#tabs button[data-scr="'+id+'"]');
      const [panneau,carte]=await p.evaluate((x)=>[x,'map'].map((i)=>{const r=document.getElementById(i).getBoundingClientRect();return {l:r.left,d:r.right,h:r.height};}),id);
      assert.ok(panneau.d<520,id+' ne couvre pas la carte'); assert.ok(carte.d>=1270&&carte.h>700);
    }
    await p.click('#tabs button[data-scr="trajets"]');
    assert.ok(await p.isVisible('#ecranTrajets'));
    await p.click('#tabs button[data-scr="scrCarte"]');
    assert.equal(await p.isVisible('#ecranTrajets'),false);
    assert.equal(await p.isVisible('#scrProfil'),false);
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('profil : véhicule et couleurs de la carte sont retenus',async()=>{
  const b=await ouvrir();
  try{
    const p=b.page;
    await p.click('#tabs button[data-scr="scrProfil"]');
    await p.selectOption('#pVehicule','moto'); await p.selectOption('#pTheme','1');
    assert.equal(await p.evaluate(()=>lireOptionsTrajet().mode),'moto');
    assert.equal(await p.evaluate(()=>document.documentElement.classList.contains('repere-nuit')),true);
    // Laisser la carte charger ses icônes de nuit : WebKit signale comme erreur
    // les requêtes interrompues par un rechargement.
    await p.waitForTimeout(1500);
    await p.reload(); await p.waitForFunction(()=>typeof majProfil==='function');
    await p.click('#tabs button[data-scr="scrProfil"]');
    assert.equal(await p.inputValue('#pVehicule'),'moto'); assert.equal(await p.inputValue('#pTheme'),'1');
    assert.match(await p.textContent('#pVersion'),/^\d+$/);
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('contribuer : chaque action tient sur une seule ligne, même sur un petit écran',async()=>{
  const b=await ouvrir();
  try{
    const p=b.page;
    await p.setViewportSize({width:320,height:640});
    await p.click('#tabs button[data-scr="scrContribution"]');
    const l=await p.$$eval('#ctActions b',(x)=>x.map((e)=>({t:e.textContent,h:e.getBoundingClientRect().height,deborde:e.scrollWidth>e.clientWidth+1})));
    assert.equal(l.length,4);
    l.forEach((x)=>assert.ok(x.h<32&&!x.deborde,x.t+' : '+x.h));
  }finally{await b.fermer();}
});

test('hors ligne : télécharger Abidjan, couper le réseau, la carte répond encore',async()=>{
  const b=await ouvrir();
  try{
    const p=b.page;
    await p.context().route(/tuiles-production.*\.mvt|protomaps\.github\.io/,(r)=>r.fulfill({status:200,headers:{'Access-Control-Allow-Origin':'*'},body:'{}'}));
    await p.click('#tabs button[data-scr="scrProfil"]');
    assert.match(await p.textContent('#hlEtat'),/18 Mo/);
    await p.click('#hlAction');
    await p.waitForFunction(()=>/Enregistrée le/.test(document.getElementById('hlEtat').textContent),null,{timeout:60000});
    await p.context().setOffline(true);
    await p.waitForSelector('#pastilleHorsLigne:not([hidden])',{state:'attached'});
    const n=await p.evaluate(async()=>(await CarteHorsLigne.lire('https://tuiles-production.up.railway.app/afrique-ouest/14/8009/7948.mvt')).byteLength);
    assert.equal(n,2);
    // Recherche sans réseau : un quartier, une faute de frappe, une catégorie.
    await p.click('#tabs button[data-scr="scrCarte"]');
    await p.context().route(/railway\.app\/(?!afrique)|api\.reperemaps\.com/,(r)=>r.abort());
    await p.fill('#qDest','siporeks');
    await p.waitForSelector('.repere-result-item:has-text("Siporex")');
    await p.fill('#qDest','pharmacie angre');
    await p.waitForSelector('.repere-result-item:has-text("Pharmacie")');
    assert.ok((await p.evaluate(()=>Api.lieuxProches(5.3253,-4.0213,1500,'pharmacie'))).lieux.length>0);
    await p.click('#tabs button[data-scr="scrProfil"]');
    await p.context().setOffline(false);
    p.once('dialog',(d)=>d.accept());
    await p.click('#hlSupprimer');
    await p.waitForFunction(()=>/18 Mo/.test(document.getElementById('hlEtat').textContent));
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('« Tout effacer sur cet appareil » retire domicile, trajets récents et réglages',async()=>{
  const b=await ouvrir();
  try{
    const p=b.page;
    await p.evaluate(()=>RaccourcisTrajet.ecrire('domicile',{nom:'Chez moi',lat:5.33,lng:-4.02}));
    await p.click('#tabs button[data-scr="scrProfil"]'); await p.selectOption('#pVehicule','moto');
    assert.ok((await p.evaluate(()=>Object.keys(localStorage))).length>0);
    p.once('dialog',(d)=>d.accept());
    await p.click('#btnEffacer');
    await Promise.all([p.waitForNavigation(),p.click('text=Tout effacer sur cet appareil')]);
    await p.waitForFunction(()=>typeof lireOptionsTrajet==='function');
    assert.equal(await p.evaluate(()=>lireOptionsTrajet().mode),'voiture');
    assert.equal(await p.evaluate(()=>RaccourcisTrajet.lire('domicile')),null);
  }finally{await b.fermer();}
});

test('ancienne page avec nouveaux fichiers : l’appli recharge au lieu de planter',async()=>{
  const fs=require('node:fs'),path=require('node:path');
  const page=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
  let sert=0;
  // Première réponse : la page demande une autre version que celle des fichiers.
  const b=await ouvrir({fichiers:{'/index.html':()=>(++sert===1?page.replace(/version\.js\?v=\d+/,'version.js?v=1'):page)},pret:'typeof map!=="undefined"'});
  try{
    await b.page.waitForFunction(()=>typeof MonRepere!=='undefined');
    assert.equal(sert,2);
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('lien d’un partenaire : une visite par jour, sans identifiant, adresse nettoyée',async()=>{
  const b=await ouvrir();
  try{
    const p=b.page;
    await p.addInitScript(()=>{window.REPERE_MESURE_TEST=true;});
    const lire=()=>b.appels.filter((a)=>a.chemin==='/mesure').map((a)=>JSON.parse(a.corps));
    await p.goto(new URL('/?de=Ghotica',p.url()).href);
    await p.waitForFunction(()=>typeof Mesure!=='undefined'&&!location.search);
    await p.waitForTimeout(600);
    assert.deepEqual(lire(),[{genre:'visite',origine:'ghotica'},{genre:'nouveau',origine:'ghotica'}]);
    await p.reload();
    await p.waitForFunction(()=>typeof Mesure!=='undefined');
    await p.waitForTimeout(400);
    assert.equal(lire().length,2,'une seule visite comptée par jour');
    await p.evaluate(()=>Mesure.compter('repere'));
    assert.deepEqual(lire()[2],{genre:'repere',origine:'ghotica'});
    await p.evaluate(()=>{Mesure.compterDuJour('debut');Mesure.compterDuJour('debut');});
    await p.waitForTimeout(400);
    assert.deepEqual(lire().slice(3),[{genre:'debut',origine:'ghotica'}],'une création commencée par jour et par téléphone');
  }finally{await b.fermer();}
});

test('installation : comptée une seule fois par appareil, depuis l’icône seulement, et retentée si le serveur ne la connaît pas encore',async()=>{
  let refuse=true;
  const b=await ouvrir({api:{'/mesure':(r)=>/inst-/.test(r.postData()||'')&&refuse?{__statut:422,detail:'x'}:{}}});
  try{
    const p=b.page,inst=()=>b.appels.filter((a)=>a.chemin==='/mesure').map((a)=>JSON.parse(a.corps).genre).filter((g)=>/^inst-/.test(g));
    await p.addInitScript(()=>{window.REPERE_MESURE_TEST=true;
      const vrai=window.matchMedia.bind(window);
      window.matchMedia=(q)=>localStorage.getItem('essai-icone')&&/standalone/.test(q)?{matches:true,media:q,addEventListener(){},addListener(){},removeEventListener(){}}:vrai(q);});
    const recharger=async()=>{await p.reload();await p.waitForFunction(()=>typeof Mesure!=='undefined');await p.waitForTimeout(500);};
    await recharger();
    assert.deepEqual(inst(),[],'dans le navigateur, rien n’est compté');
    await p.evaluate(()=>localStorage.setItem('essai-icone','1'));
    await recharger();await recharger();
    assert.equal(inst().length,1,'refusée : un seul essai par jour');
    assert.match(inst()[0],/^inst-(android|ios|ordi)$/);
    refuse=false;
    await p.evaluate(()=>{const m=JSON.parse(localStorage.getItem('rc_mesure'));m.inst='2000-01-01';localStorage.setItem('rc_mesure',JSON.stringify(m));});
    await recharger();
    assert.equal(inst().length,2);
    await p.evaluate(()=>{const m=JSON.parse(localStorage.getItem('rc_mesure'));m.jour='2000-01-01';localStorage.setItem('rc_mesure',JSON.stringify(m));});
    await recharger();
    assert.equal(inst().length,2,'acceptée : plus jamais comptée');
  }finally{await b.fermer();}
});

test('compteurs : même connecté, le jeton du compte ne part jamais avec une visite',async()=>{
  const b=await ouvrir();
  try{
    const p=b.page;
    await p.addInitScript(()=>{window.REPERE_MESURE_TEST=true;localStorage.setItem('rc_jeton',JSON.stringify('jeton-secret-awa'));});
    await p.goto(new URL('/index.html',p.url()).href);
    await p.waitForFunction(()=>typeof Mesure!=='undefined'&&Store.lire('jeton',null)==='jeton-secret-awa');
    await p.evaluate(()=>Mesure.compter('repere'));
    await p.waitForTimeout(500);
    const m=b.appels.filter((a)=>a.chemin==='/mesure');
    assert.ok(m.length>=2);
    for(const a of m){
      assert.equal(a.entetes.authorization,undefined);
      assert.ok(!JSON.stringify([a.entetes,a.corps,a.requete]).includes('jeton-secret-awa'));
      assert.deepEqual(Object.keys(JSON.parse(a.corps)).sort(),['genre','origine']);
    }
  }finally{await b.fermer();}
});

test('créer un repère, GPS lent : carte ouverte tout de suite, validation bloquée, puis la main garde la priorité',async()=>{
  const b=await ouvrir();
  try{
    const p=b.page;
    await p.addInitScript(()=>{window.__gps=[];
      navigator.geolocation.getCurrentPosition=(ok)=>{window.__gps.push(()=>ok({coords:{latitude:5.3253,longitude:-4.0213,accuracy:8},timestamp:Date.now()}));};});
    await p.reload();
    await p.waitForFunction(()=>typeof MonRepere!=='undefined');
    await p.evaluate(()=>map.setView([5.36,-4.0],17,{animate:false}));
    await p.click('#btnCreerAccueil');
    await p.waitForSelector('#ctPointage:not([hidden])');
    assert.equal(await p.isDisabled('#ctPointageValider'),true);
    // À la vitesse d'un doigt : un geste instantané n'en est pas un pour Safari.
    await p.waitForTimeout(400);
    await p.mouse.move(180,300);await p.mouse.down();
    for(let y=306;y<=380;y+=8){await p.mouse.move(180,y);await p.waitForTimeout(35);}
    await p.waitForTimeout(120);await p.mouse.up();
    await p.waitForFunction(()=>!document.getElementById('ctPointageValider').disabled);
    const avant=await p.evaluate(()=>map.getCenter().lat);
    await p.evaluate(()=>window.__gps.forEach((f)=>f()));
    await p.waitForTimeout(900);
    const apres=await p.evaluate(()=>map.getCenter().lat);
    // L'élan du geste (instantané ici) peut porter loin au nord ; le GPS simulé est au sud, à 5.3253.
    assert.ok(apres>=avant-1e-3&&apres-5.3253>.02,'la position tardive ne déplace pas la porte visée : '+avant+' puis '+apres);
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('GPS en retard : la carte ne saute pas si on l’a déjà déplacée',async()=>{
  const b=await ouvrir({position:DEPART,route:TROIS});
  try{
    const p=b.page;
    // Un GPS lent, qui ne répond que lorsqu'on le décide.
    await p.addInitScript(()=>{window.__gps=[];
      navigator.geolocation.getCurrentPosition=(ok)=>{window.__gps.push(()=>ok({coords:{latitude:5.3253,longitude:-4.0213,accuracy:8},timestamp:Date.now()}));};});
    await p.reload();
    await p.waitForFunction(()=>typeof tracerTrajet==='function'&&window.__gps.length>0);
    await p.evaluate(()=>{Geo.derniere={lat:5.3253,lng:-4.0213,precision:8};map.setView([5.34,-4.0],13,{animate:false});});
    const avant=await p.evaluate(()=>map.getCenter());
    await p.evaluate(()=>window.__gps.forEach((f)=>f()));
    await p.waitForTimeout(900);
    const apres=await p.evaluate(()=>map.getCenter());
    assert.ok(Math.abs(avant.lat-apres.lat)<1e-3&&Math.abs(avant.lng-apres.lng)<1e-3,'la carte a sauté');
    // Sans rien d'affiché, le GPS centre toujours la carte.
    await p.reload();
    await p.waitForFunction(()=>typeof tracerTrajet==='function'&&window.__gps.length>0);
    await p.evaluate(()=>window.__gps.forEach((f)=>f()));
    await p.waitForFunction(()=>Math.abs(map.getCenter().lng+4.0213)<1e-3&&Math.abs(map.getCenter().lat-5.3253)<1e-3);
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('fiche d’un lieu : la carte reste visible, on enregistre, on partage un lien qui rouvre le lieu',async()=>{
  const lieu={nom:'Pharmacie du Test',categorie:'pharmacie',libelle:'Pharmacie',lat:5.3262,lng:-4.0205,geocode:'CI-ABI-TEST22',distance_m:120};
  const b=await ouvrir({position:DEPART,route:TROIS,api:{'/lieux':{lieux:[lieu]},'/lieux/proches':{lieux:[lieu]}}});
  try{
    const p=b.page;
    await p.evaluate((l)=>ouvrirFicheLieu(l),lieu);
    await p.waitForSelector('#feuille.on.lieu .repere-lieu-action');
    const vu=await p.evaluate(()=>({fond:getComputedStyle(document.getElementById('feuille')).backgroundColor,
      epingle:document.querySelectorAll('.repere-epingle-lieu').length,
      haut:document.querySelector('.repere-epingle-lieu').getBoundingClientRect().bottom,
      feuille:document.querySelector('#feuille .in').getBoundingClientRect().top}));
    assert.equal(vu.fond,'rgba(0, 0, 0, 0)','la carte n’est pas assombrie');
    assert.equal(vu.epingle,1);
    await p.waitForFunction(()=>document.querySelector('.repere-epingle-lieu').getBoundingClientRect().bottom<document.querySelector('#feuille .in').getBoundingClientRect().top);
    await p.click('.repere-lieu-action:has-text("Enregistrer")');
    assert.equal(await p.evaluate(()=>Lieux.liste().some((x)=>x.geocode==='CI-ABI-TEST22')),true);
    await p.click('.repere-lieu-action:has-text("Enregistré")');
    assert.equal(await p.evaluate(()=>Lieux.liste().some((x)=>x.geocode==='CI-ABI-TEST22')),false);
    // Le lien partagé rouvre la même fiche ; un lien abîmé ne casse rien.
    const partage=await p.evaluate(async()=>{let u=null;Object.defineProperty(navigator,'share',{configurable:true,value:async(d)=>{u=d.url;}});
      [...document.querySelectorAll('.repere-lieu-action')].find((x)=>x.textContent.trim()==='Partager').click();await new Promise((r)=>setTimeout(r,50));return u;});
    assert.match(partage,/\?lieu=5\.326200%2C-4\.020500%2CPharmacie/);
    await p.click('#fFermer');
    await p.waitForFunction(()=>!document.querySelector('.repere-epingle-lieu'));
    const base=p.url().split('?')[0];
    // Safari compte comme erreur une police coupée par le changement de page.
    await p.waitForLoadState('networkidle');await p.waitForFunction(()=>!map._gl||map._gl.loaded());
    await p.goto(base+'?'+partage.split('?')[1]);
    await p.waitForSelector('#feuille.on.lieu');
    assert.equal(await p.textContent('#fTitre'),'Pharmacie du Test');
    // Safari compte comme erreur une police coupée par le changement de page.
    await p.waitForLoadState('networkidle');await p.waitForFunction(()=>!map._gl||map._gl.loaded());
    await p.goto(base+'?lieu=abc');
    await p.waitForFunction(()=>typeof tracerTrajet==='function');
    assert.equal(await p.evaluate(()=>document.getElementById('feuille').classList.contains('on')),false);
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('carte : plus de ronds numérotés, un toucher sur un lieu ouvre sa fiche',async()=>{
  if(process.env.MOTEUR==='leaflet')return;
  const lieux=Array.from({length:40},(_,i)=>({nom:'Lieu '+i,categorie:i%2?'commerce':'pharmacie',libelle:'x',lat:5.3253+(i%8-4)*2e-4,lng:-4.0213+(Math.floor(i/8)-2)*2e-4,geocode:'CI-ABI-T'+i,distance_m:i}));
  const b=await ouvrir({position:DEPART,route:TROIS,api:{'/lieux/proches':{lieux}}});
  try{
    const p=b.page;
    await p.waitForFunction(()=>map._gl.getLayer('repere-lieux-points')&&map._gl.queryRenderedFeatures({layers:['repere-lieux-points']}).length>5,null,{timeout:30000});
    // Un nom en arabe ou à lettres rares ne doit pas réclamer une autre police.
    assert.equal(await p.evaluate(()=>{coucheLieux.setLieux([{nom:'Marché d’Aẹ مسجد',lat:5.3253,lng:-4.0213}]);const n=coucheLieux._donnees.features[0].properties.nom;chargerLieux();return n;}),"Marché d'Ae");
    await p.waitForFunction(()=>coucheLieux.nombre()===40&&map._gl.queryRenderedFeatures({layers:['repere-lieux-points']}).length>5);
    assert.equal(await p.evaluate(()=>map._gl.getStyle().layers.some((l)=>/grappes|nombres/.test(l.id))),false);
    // Le point de ma position recouvre certains lieux : on en prend un dégagé.
    const degage=()=>{const g=map._gl,r=g.getCanvas().getBoundingClientRect();
      const f=g.queryRenderedFeatures({layers:['repere-lieux-points']}).map((x)=>g.project(x.geometry.coordinates)).find((q)=>q.y>200&&q.y<550&&q.x>30&&q.x<300&&
        document.elementFromPoint(q.x+r.left,q.y+r.top)===g.getCanvas());return f&&{x:f.x+r.left,y:f.y+r.top};};
    // Les lieux se redessinent encore après leur rechargement : attendre qu'un point soit là.
    await p.waitForFunction(degage);
    const pos=await p.evaluate(degage);
    await p.mouse.click(pos.x,pos.y);
    await p.waitForSelector('#feuille.on.lieu');
    assert.match(await p.textContent('#fTitre'),/^Lieu \d+$/);
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('installation : consigne adaptée, toujours disponible dans Profil, icônes PNG présentes',async()=>{
  const b=await ouvrir({position:DEPART,route:TROIS});
  try{
    const p=b.page;
    await p.addInitScript(()=>Object.defineProperty(navigator,'userAgent',{get:()=>'Mozilla/5.0 (Linux; Android 14; SM-A155F) AppleWebKit/537.36 SamsungBrowser/27.0 Mobile Safari/537.36'}));
    await p.reload();
    await p.waitForSelector('#installBanniere.on',{timeout:15000});
    assert.match(await p.textContent('#installTexte'),/Écran d’accueil/);
    await p.click('#btnFermerInstall');
    // Bandeau refusé : il ne revient pas tout seul, mais la ligne du Profil mène aux étapes.
    const tailles=await p.evaluate(async()=>{
      const m=await (await fetch('manifest.json')).json();
      return Promise.all(m.icons.filter((i)=>i.type==='image/png').map(async(i)=>{const x=new Image();x.src=i.src;await x.decode();return x.naturalWidth+'x'+x.naturalHeight===i.sizes;}));});
    assert.equal(tailles.length,4);
    assert.ok(tailles.every(Boolean));
    await p.evaluate(()=>allerA('scrProfil'));
    await p.click('#pInstaller');
    await p.waitForURL(/installer\.html/);
    assert.ok(await p.isVisible('text=Ajouter à l’écran d’accueil'));
    await p.click('#autreTel button');
    assert.ok(await p.isVisible('#store'),'les étapes de l’autre téléphone aussi');
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('carte de nuit : noms clairs, et le lieu ouvert n’est pas dessiné sous l’épingle',async()=>{
  if(process.env.MOTEUR==='leaflet')return;
  const lieu={nom:'Pharmacie',categorie:'pharmacie',libelle:'Pharmacie',lat:5.3262,lng:-4.0205,geocode:'CI-ABI-TEST22'};
  const b=await ouvrir({position:DEPART,route:TROIS,api:{'/lieux/proches':{lieux:[lieu]}}});
  try{
    const p=b.page;
    // La carte finit de démarrer avant le rechargement : Safari signale sinon son chargement interrompu.
    await p.waitForFunction(()=>typeof coucheLieux!=='undefined'&&coucheLieux.nombre()===1&&map._gl.getLayer('repere-lieux-icones'));
    await p.evaluate(()=>localStorage.setItem('repere-nuit','1'));
    await p.reload();
    await p.waitForFunction(()=>typeof coucheLieux!=='undefined'&&coucheLieux.nombre()===1&&map._gl.getLayer('repere-lieux-icones'));
    assert.equal(await p.evaluate(()=>map._gl.getPaintProperty('repere-lieux-icones','text-color')),'#E3EAF2');
    await p.evaluate((l)=>ouvrirFicheLieu(l),lieu);
    const cache=()=>JSON.stringify(map._gl.getFilter('repere-lieux-icones')).includes('"cle"');
    assert.equal(await p.evaluate(cache),true);
    // Les quatre actions tiennent à l'écran, sans être coupées.
    assert.ok(await p.evaluate(()=>[...document.querySelectorAll('.repere-lieu-action')].every((x)=>x.getBoundingClientRect().right<=innerWidth&&x.scrollWidth<=x.clientWidth+1)));
    await p.click('#fFermer');
    await p.waitForFunction(()=>!JSON.stringify(map._gl.getFilter('repere-lieux-icones')).includes('"cle"'));
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('accueil : « Créer mon repère » visible d’emblée, puis « Envoyer mon repère », sans rien cacher',async()=>{
  const b=await ouvrir({position:DEPART,route:TROIS});
  try{
    const p=b.page;
    const etat=()=>p.evaluate(()=>{
      const r=(s)=>document.querySelector(s).getBoundingClientRect(),c=r('#btnCreerAccueil'),f=r('#feuilleBas'),o=r('#app .tabs');
      const centre=document.elementFromPoint(c.left+c.width/2,c.top+c.height/2);
      return {touchable:!!centre&&!!centre.closest('#btnCreerAccueil'),dansPanneau:c.bottom<=f.bottom+1&&c.bottom<=o.top+1,
        commandes:r('#btnSignaler').bottom<=f.top+1,titre:document.getElementById('creerTitre').textContent,
        banniere:document.getElementById('installBanniere').classList.contains('on')};});
    await p.waitForFunction(()=>document.getElementById('btnSignaler').getBoundingClientRect().bottom<=document.getElementById('feuilleBas').getBoundingClientRect().top+1);
    assert.deepEqual(await etat(),{touchable:true,dansPanneau:true,commandes:true,titre:'Créer mon repère',banniere:false});
    // L'invitation à installer ne doit pas recouvrir le bouton.
    await p.evaluate(()=>{document.getElementById('installTexte').textContent='Appuyez sur Partager, puis « Sur l’écran d’accueil ».';document.getElementById('installBanniere').classList.add('on');});
    await p.waitForFunction(()=>btnCreerAccueil.getBoundingClientRect().bottom<=document.querySelector('#app .tabs').getBoundingClientRect().top);
    assert.equal((await etat()).touchable,true);
    await p.evaluate(()=>document.getElementById('installBanniere').classList.remove('on'));
    // Un seul appui : la carte s'ouvre sur la porte ; annuler ramène à l'accueil.
    await p.click('#btnCreerAccueil');
    await p.waitForSelector('#ctPointage:not([hidden])');
    await p.waitForFunction((d)=>!document.getElementById('ctPointageValider').disabled&&Math.abs(map.getCenter().lat-d.latitude)<1e-3&&map.getZoom()>=18,DEPART);
    await p.evaluate(()=>map.setZoom(12,{animate:false}));
    await p.click('#ctPointageValider');
    await p.waitForFunction(()=>map.getZoom()>=17.9);
    assert.ok(!b.appels.some(a=>a.chemin==='/geocode'),'de trop loin : la carte s’approche, rien n’est créé');
    await p.click('#ctPointageAnnuler');
    await p.waitForSelector('#scrCarte.on');
    await p.evaluate(()=>{S.code='CI-ABI-TEST22';Lieux.ajouter({nom:'Ma boutique',geocode:'CI-ABI-TEST22',phrase:'x',lat:5.32,lng:-4.02});allerA('scrCarte');});
    assert.equal((await etat()).titre,'Envoyer mon repère');
    assert.equal(await p.textContent('#creerSous'),'Ma boutique');
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('réseau faible : un fichier manquant relance la page, puis propose de réessayer',async()=>{
  const b=await ouvrir();
  try{
    const p=b.page;
    let pannes=1,essais=0;
    await p.route('**/repere-api.js*',(r)=>{essais++;return pannes-->0?r.abort():r.continue();});
    await p.reload({waitUntil:'commit'});
    // Une panne : le fichier est redemandé sur place, sans recharger la page.
    await p.waitForFunction(()=>{try{return !!MonRepere&&!!Api&&!window.REPERE_INCOMPLET;}catch(e){return false;}},null,{timeout:15000});
    assert.equal(essais,2);
    assert.equal(await p.evaluate(()=>performance.getEntriesByType('navigation')[0].type),'reload');
    assert.equal(await p.evaluate(()=>document.querySelectorAll('script[data-essai="1"]').length),1,'redemandé une fois');
    await p.waitForFunction(()=>sessionStorage.getItem('repere-recharges')===null); // remis à zéro une fois la page complète
    // Panne durable : deux relances, pas davantage, puis un message clair.
    pannes=99;essais=0;
    await p.reload({waitUntil:'commit'});
    await p.waitForSelector('#repereSecours',{timeout:15000});
    assert.equal(essais,12,'quatre demandes par page, trois pages');
    assert.match(await p.textContent('#repereSecours'),/Connexion trop faible/);
    pannes=0;
    await p.click('#repereSecours button');
    await p.waitForFunction(()=>{try{return !!MonRepere&&!document.getElementById('repereSecours');}catch(e){return false;}},null,{timeout:15000});
  }finally{await b.fermer();}
});

test('chargement normal : aucune relance ; feuille de style absente : une relance',async()=>{
  const b=await ouvrir();
  try{
    const p=b.page;let pages=0,pannes=0;
    await p.route('**/index.html*',(r)=>{pages++;return r.continue();});
    await p.route('**/repere.css*',(r)=>pannes-->0?r.abort():r.continue());
    await p.reload();await p.waitForTimeout(1500);
    assert.equal(pages,1);
    assert.equal(await p.evaluate(()=>window.REPERE_INCOMPLET||null),null);
    pages=0;pannes=1;
    await p.reload({waitUntil:'commit'});
    await p.waitForFunction(()=>{try{return !!MonRepere&&!window.REPERE_INCOMPLET&&document.readyState==='complete'&&sessionStorage.getItem('repere-recharges')===null;}catch(e){return false;}},null,{timeout:15000});
    assert.equal(pages,2);
  }finally{await b.fermer();}
});

test('page partagée : signaler en deux touches, sans courriel ni compte',async()=>{
  const CODE='CI-ABI-B6Q637',recus=[];
  const b=await ouvrir({chemin:'lieu.html?c='+CODE,pret:'!!document.getElementById("titre")',api:{
    ['/geocode/decoder/'+CODE]:{succes:true,geocode:CODE,lat:5.3461,lng:-4.0203,quartier:'Adjamé',ville:'Abidjan'},
    ['/geocode/'+CODE+'/details']:{succes:true,geocode:CODE,indication:'Texte signalé',photo:null},
    '/propositions':(req)=>{recus.push(JSON.parse(req.postData()));return {succes:true};}}});
  try{
    const p=b.page;
    await p.waitForSelector('#livreur:visible');
    await p.click('#signaler');
    assert.equal(await p.isDisabled('#abusEnvoyer'),true);
    assert.ok(await p.evaluate(()=>[...document.querySelectorAll('#abus label')].every((x)=>x.getBoundingClientRect().height<=52)),'un motif par ligne');
    await p.click('#abus label:has-text("Photo ou texte choquant")');
    await p.click('#abusEnvoyer');
    await p.waitForFunction(()=>/Merci/.test(document.getElementById('abusEtat').textContent));
    assert.equal(recus.length,1);
    assert.equal(recus[0].genre,'abus');assert.equal(recus[0].lieu_ref,CODE);
    assert.equal(recus[0].description,'Photo ou texte choquant');
    await p.click('#abusFermer');
    assert.equal(await p.evaluate(()=>document.getElementById('abus').open),false);
    // Masqué aussitôt pour la personne qui signale, et encore à la visite suivante.
    assert.equal(await p.isVisible('#livreur'),false);
    await p.reload();await p.waitForSelector('#cachee:visible');
    assert.equal(await p.textContent('#livreurTexte'),'');
    await p.click('#revoir');await p.waitForSelector('#livreur:visible');
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('carte figée : elle se redessine seule ; sinon la page se relance, ou le propose pendant un trajet',async()=>{
  if(process.env.MOTEUR==='leaflet')return;
  const lieu={nom:'Pharmacie',categorie:'pharmacie',libelle:'Pharmacie',lat:5.3262,lng:-4.0205,geocode:'CI-ABI-TEST22'};
  const b=await ouvrir({position:DEPART,route:TROIS,api:{'/lieux/proches':{lieux:[lieu]}}});
  try{
    const p=b.page;
    const pret=()=>p.waitForFunction(()=>typeof coucheLieux!=='undefined'&&coucheLieux.nombre()===1&&map._gl.getLayer('repere-lieux-icones'));
    const perdre=()=>p.evaluate(()=>{const c=map._gl.getCanvas();const x=(c.getContext('webgl2')||c.getContext('webgl')).getExtension('WEBGL_lose_context');window.__gl=x;x.loseContext();});
    await pret();
    await p.evaluate(()=>{window.__styles=0;map._gl.on('style.load',()=>window.__styles++);});
    await perdre();await p.waitForTimeout(300);
    await p.evaluate(()=>__gl.restoreContext());
    await p.waitForFunction(()=>window.__styles===1);
    await pret();
    // Mémoire jamais rendue, personne ne fait rien : la page se relance.
    await perdre();
    await p.waitForFunction(()=>typeof window.__styles==='undefined'&&typeof map!=='undefined',null,{timeout:15000});
    await pret();
    // Pendant un trajet : on ne perd rien, on propose.
    await p.evaluate((l)=>tracerTrajet({lat:l.lat,lng:l.lng},l.nom),lieu);
    await fichePrete(p);
    await perdre();
    await p.waitForSelector('#repereCarteFigee',{timeout:10000});
    assert.ok(await p.evaluate(()=>!!Nav.route));
  }finally{await b.fermer();}
});

test('police injoignable : la carte garde ses tuiles, seuls des noms manquent',async()=>{
  if(process.env.MOTEUR==='leaflet')return;
  const b=await ouvrir({position:DEPART});
  try{
    const p=b.page;let demandes=0;
    await p.route('**/vendor/carte/fonts/**',(r)=>{demandes++;return /0-255/.test(r.request().url())?r.fulfill({status:404,headers:{'Access-Control-Allow-Origin':'*'},body:''}):r.abort();});
    const lire=(plage)=>p.evaluate(async(plage)=>{
      return new Promise((ok)=>{const g=map._gl;g.addSource('essai',{type:'geojson',data:{type:'Point',coordinates:[-4.0213,5.3253]}});
        g.addLayer({id:'essai-rond',type:'circle',source:'essai',paint:{'circle-radius':20}});
        g.addLayer({id:'essai-nom',type:'symbol',source:'essai',layout:{'text-field':plage,'text-font':['Noto Sans Regular']}});
        const t0=Date.now();const v=setInterval(()=>{const vu=g.queryRenderedFeatures({layers:['essai-rond']}).length>0;
          if(vu||Date.now()-t0>9000){clearInterval(v);g.removeLayer('essai-nom');g.removeLayer('essai-rond');g.removeSource('essai');ok(vu);}},200);});
    },plage);
    assert.equal(await lire('ĸĸ'),true,'police coupée');
    assert.ok(demandes>0,'la police a bien été demandée');
    // Rien de vide ne doit être gardé dans le téléphone.
    assert.equal(await p.evaluate(async()=>{const c=await caches.open('repere-carte-vues');return (await c.keys()).filter((r)=>/256-511/.test(r.url)).length;}),0);
  }finally{await b.fermer();}
});

test('marché : les noms de métier répétés attendent un zoom proche',async()=>{
  if(process.env.MOTEUR==='leaflet')return;
  const l=(nom,categorie,lat)=>({nom,categorie,libelle:categorie,lat,lng:-4.0213,geocode:'x'});
  const b=await ouvrir({position:DEPART,api:{'/lieux/proches':{lieux:[l('Grossiste Alimentaire','commerce',5.3257),l('Pharmacie Koro','pharmacie',5.3249)]}}});
  try{
    const p=b.page;
    const vus=(z)=>p.evaluate((z)=>new Promise((ok)=>{const g=map._gl;g.jumpTo({center:[-4.0213,5.3253],zoom:z});
      g.once('idle',()=>ok(g.queryRenderedFeatures({layers:['repere-lieux-points']}).map((f)=>f.properties.nom).filter((n,i,t)=>t.indexOf(n)===i).sort()));g.triggerRepaint();}),z);
    await p.waitForFunction(()=>typeof coucheLieux!=='undefined'&&coucheLieux.nombre()===2&&map._gl.getLayer('repere-lieux-points'));
    assert.deepEqual(await vus(16),['Pharmacie Koro']);
    assert.deepEqual(await vus(18),['Grossiste Alimentaire','Pharmacie Koro']);
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('page de présentation : le récit va jusqu’au bout, la carte d’essai se glisse, le partenaire est gardé',async()=>{
  const b=await ouvrir({});
  try{
    const p=b.page;
    await p.goto(new URL('decouvrir.html?de=essai',p.url()).href);
    await p.waitForFunction(()=>typeof __aller==='function'&&document.querySelector('#plan img').naturalWidth>0);
    const visible=(id)=>p.evaluate((i)=>{const e=document.getElementById(i),c=getComputedStyle(e);return c.visibility!=='hidden'&&+c.opacity>.5;},id);
    for(const [x,id] of [[0,'t0'],[1.9,'b2'],[3.9,'pin'],[4.7,'carte'],[7.4,'tel'],[9,'route'],[11.2,'t6']]){
      await p.evaluate((v)=>__aller(v),x);
      await p.waitForFunction((i)=>{const c=getComputedStyle(document.getElementById(i));return c.visibility!=='hidden'&&+c.opacity>.5;},id);
      assert.equal(await visible(id),true,id);
    }
    // La moto reste à l'écran pendant tout le trajet.
    for(const x of [8.5,9,9.5,10]){
      await p.evaluate((v)=>__aller(v),x);await p.waitForTimeout(150);
      const r=await p.evaluate(()=>{const q=document.getElementById('moto').getBoundingClientRect();return [q.left,q.right,q.top,q.bottom,innerWidth,innerHeight];});
      assert.ok(r[1]>0&&r[0]<r[4]&&r[3]>0&&r[2]<r[5],'moto hors écran à '+x+' : '+r);
    }
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await p.evaluate(()=>document.getElementById('cadre').scrollIntoView({block:'center'}));
    await p.focus('#cadre');await p.keyboard.press('ArrowLeft');
    assert.match(await p.textContent('#pos'),/^Cocody, 5\.35877, -3\.99778$/);
    assert.equal(await p.evaluate(()=>document.querySelector('#essai .bouton').href),'https://reperemaps.com/?creer=repere&de=essai');
    // Vue comptée une fois par jour, avec le nom du lien ; jamais depuis un banc d'essai.
    const vues=()=>b.appels.filter((a)=>a.chemin==='/mesure'&&/page/.test(a.corps||''));
    assert.equal(vues().length,0);
    await p.addInitScript(()=>{window.REPERE_MESURE_TEST=true;});
    await p.reload();await p.waitForTimeout(400);await p.reload();await p.waitForTimeout(400);
    assert.deepEqual(vues().map((a)=>JSON.parse(a.corps)),[{genre:'page',origine:'essai'}]);
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('à proximité : 200 lieux reçus sont annoncés comme les plus proches, pas comme un total ; la recherche refuse le remplissage du navigateur',async()=>{
  const lieux=Array.from({length:200},(_,i)=>({nom:'Lieu '+i,categorie:'boutique',libelle:'Boutique',lat:5.3262+(i%20)*.0003,lng:-4.0205+Math.floor(i/20)*.0003,geocode:'x'+i,distance_m:i*5}));
  const b=await ouvrir({position:DEPART,route:TROIS,api:{'/lieux/proches':{lieux}}});
  try{
    const p=b.page;
    await p.waitForFunction(()=>document.body.textContent.includes('les 200 plus proches'));
    assert.equal(await p.evaluate(()=>/(^|\D)200 lieux(?! les)/.test(document.body.innerText)),false);
    assert.deepEqual(await p.evaluate(()=>{const q=document.getElementById('qDest');return [q.type,q.autocomplete];}),['search','off']);
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('inscription : une personne de Lomé choisit le Togo, son numéro part au format international',async()=>{
  const b=await ouvrir({api:{'/citoyens/inscription':{succes:true,en_attente:true,envoye:true,email:'afi@example.com'}}});
  try{
    const p=b.page;
    await p.evaluate(()=>feuilleInscription());
    await p.fill('input[placeholder="Votre nom"]','Afi');
    await p.selectOption('.repere-indicatif','228');
    await p.fill('input[type=tel]','90 12 34');
    await p.fill('input[type=email]','afi@example.com');
    await p.fill('input[autocomplete="new-password"]','Un-bon-mot-2026');
    const envoyer=()=>p.evaluate(()=>[...document.querySelectorAll('.cta')].find((x)=>/Recevoir mon code/.test(x.textContent)).click());
    await envoyer();await p.waitForTimeout(200);
    assert.equal(b.appels.filter((a)=>a.chemin==='/citoyens/inscription').length,0);
    await p.fill('input[type=tel]','90 12 34 56');await envoyer();
    await p.waitForFunction(()=>document.body.textContent.includes('Confirmez votre email'));
    assert.equal(JSON.parse(b.appels.find((a)=>a.chemin==='/citoyens/inscription').corps).telephone,'+22890123456');
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('recherche : un code tapé sans le pays ouvre le repère avec la touche Rechercher ; le bandeau de simulation ne cache pas la saisie',async()=>{
  const C='CI-ABI-93923P';
  const b=await ouvrir({chemin:'index.html?simulation=1',api:{['/geocode/decoder/'+C]:{succes:true,geocode:C,ville:'Abidjan',quartier:'Zone 4',lat:5.31,lng:-3.98}}});
  try{
    const p=b.page;
    await p.waitForSelector('.repere-simu');
    await p.click('#qDest');await p.fill('#qDest','abi-93923p');
    assert.equal(await p.evaluate(()=>getComputedStyle(document.querySelector('.repere-simu')).display),'none');
    await p.waitForFunction((c)=>document.getElementById('suggest').textContent.includes(c),C);
    await p.press('#qDest','Enter');
    await p.waitForFunction(()=>Math.abs(map.getCenter().lng+3.98)<.02&&Math.abs(map.getCenter().lat-5.31)<.02);
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('tout est relié : lien direct vers la 3D ; Profil mène à la page animée et au site des entreprises',async()=>{
  const b=await ouvrir({chemin:'index.html?vue=3d',position:DEPART});
  try{
    const p=b.page;
    if(process.env.MOTEUR!=='leaflet') await p.waitForFunction(()=>Repere3D.isActive()&&map.getMaplibreMap().getPitch()>40,null,{timeout:12000});
    if(process.env.MOTEUR!=='leaflet'){
      // Les deux boutons de la 3D étaient cachés derrière le globe.
      const libres=await p.evaluate(()=>['repere3dReset','repere3dTilt'].map((id)=>{const e=document.getElementById(id),r=e.getBoundingClientRect();
        return [[3,3],[r.width-3,3],[3,r.height-3],[r.width-3,r.height-3],[r.width/2,r.height/2]].every(([x,y])=>{const t=document.elementFromPoint(r.left+x+(x<9?6:x>r.width-9?-6:0),r.top+y+(y<9?6:y>r.height-9?-6:0));return e.contains(t);});}));
      assert.deepEqual(libres,[true,true]);
      const teinte=()=>p.evaluate(()=>JSON.stringify(map.getMaplibreMap().getPaintProperty('repere-batiments-3d','fill-extrusion-color')||''));
      const jour=await p.evaluate(()=>{const m=map.getMaplibreMap();return !!m.getLayer('repere-batiments-3d');});
      if(jour){// L'heure de l'essai décide du thème de départ : on impose les deux.
        await p.evaluate(()=>{document.documentElement.classList.remove('repere-nuit');map.vue3D(false);map.vue3D(true);});assert.match(await teinte(),/F3EEE1/);
        await p.evaluate(()=>{document.documentElement.classList.add('repere-nuit');map.vue3D(false);map.vue3D(true);});assert.match(await teinte(),/45525F/);}
    }
    assert.equal(await p.getAttribute('#pDecouvrir','href'),'https://reperemaps.com/decouvrir?de=appli');
    assert.equal(await p.getAttribute('#pPro','href'),'https://developers.reperemaps.com/?de=appli');
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('demander comme on parle : près de moi, trajet avec départ et sans péage, accord avant tout envoi',async()=>{
  const lieu=(nom,categorie,libelle,lat,lng,d)=>({nom,categorie,libelle,lat,lng,distance_m:d,commune:'Cocody'});
  const envois=[];
  const b=await ouvrir({position:DEPART,route:TROIS,api:{
    '/phrases':(req)=>{envois.push(JSON.parse(req.postData()));return {};},
    '/lieux/proches':(req,u)=>({lieux:u.searchParams.get('categorie')==='pharmacie'?[lieu('Pharmacie du Test','pharmacie','Pharmacie',5.3262,-4.0205,120),lieu('Pharmacie Deux','pharmacie','Pharmacie',5.3282,-4.0205,420),lieu('Pharmacie Trois','pharmacie','Pharmacie',5.3292,-4.0205,520)]:[]}),
    '/lieux':(req,u)=>{const q=u.searchParams.get('q');return {lieux:q==='plateau'?[lieu('Plateau','localite','Quartier',5.3253,-4.0213,900)]:q==='yopougon'?[lieu('Yopougon','localite','Quartier',5.3400,-4.0800,7000)]:[]};}}});
  try{
    const p=b.page;
    await p.evaluate(()=>{window.REPERE_MESURE_TEST=true;});
    await p.click('#qDest');
    await p.waitForSelector('.repere-demande:has-text("Une pharmacie près de moi")');
    // Pendant la frappe d'une phrase, rien ne part.
    await p.fill('#qDest','une pharmacie près de moi');
    await p.waitForSelector('.repere-demande:has-text("Touchez pour chercher")');
    assert.ok(!b.appels.some((a)=>a.chemin==='/lieux'));
    await p.press('#qDest','Enter');
    await p.waitForSelector('#suggest .repere-results-heading:has-text("Pharmacies près de vous")');
    assert.equal(await p.textContent('#suggest .repere-result-item .nm'),'Pharmacie du Test');
    await p.waitForTimeout(300);
    assert.equal(envois.length,0,'rien n’est envoyé avant un oui');
    await p.click('.repere-demande-accord button:has-text("Oui")');
    await p.waitForTimeout(300);
    assert.deepEqual(envois,[{texte:'une pharmacie près de moi',but:'proche',resultats:3}]);
    assert.equal(await p.inputValue('#pPhrases'),'oui');
    // Trajet : départ nommé, sans péage, et ce qu'on ne sait pas faire est dit.
    await p.fill('#qDest','de yop au Plateau sans péage, sans passer par le pont');await p.press('#qDest','Enter');
    await p.waitForSelector('.repere-demande-note:has-text("Départ : Yopougon")');
    assert.match(await p.textContent('#suggest'),/Je ne sais pas encore éviter « le pont »/);
    await p.click('#suggest .repere-result-item:not(.repere-demande)');
    await p.waitForSelector('#trajet.on');
    assert.equal(await p.isChecked('#routeSansPeage'),true);
    assert.equal(await p.textContent('#tDest'),'Plateau');
    await p.evaluate(()=>{document.getElementById('qDest').value="aller à l'aéroport";return chercherDestination(true);});
    assert.equal(await p.textContent('#suggest .repere-result-item .nm'),'Aéroport Félix-Houphouët-Boigny');
    // Introuvable : la recherche ordinaire répond, sans rien inventer.
    await p.evaluate(()=>{Demander.choisir(false);});
    const avant=envois.length;
    await p.evaluate(()=>{document.getElementById('qDest').value='où est le palais des glaces';return chercherDestination(true);});
    assert.match(await p.textContent('#suggest'),/Aucun lieu trouvé/);
    assert.equal(envois.length,avant,'refus respecté');
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('créer un repère sans réseau : gardé avec sa photo, survit à la fermeture, part une seule fois au retour',async()=>{
  const C='CI-ABI-TEST22';let coupe=true;const envois=[],coupure={__coupe:true};
  const b=await ouvrir({position:DEPART,api:{
    '/geocode':()=>coupe?coupure:{geocode:C,nouveau:true},
    ['/geocode/'+C+'/details']:(req)=>{if(coupe)return coupure;envois.push(JSON.parse(req.postData()));return {succes:true,indication:envois.at(-1).indication,photo:!!envois.at(-1).photo};}}});
  try{
    const p=b.page;
    await p.click('#btnCreerAccueil');
    await p.waitForFunction(()=>!document.getElementById('ctPointage').hidden&&!document.getElementById('ctPointageValider').disabled);
    await p.click('#ctPointageValider');
    await p.waitForSelector('#mr-habiller:not([hidden])');
    await p.fill('#mrDetail','Portail bleu');
    await p.setInputFiles('#mrPhoto',{name:'portail.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64')});
    await p.waitForSelector('#mrPhotoVue:not([hidden])');
    await p.click('#mrContinuer');
    await p.waitForSelector('#mrAttente:not([hidden])');
    // Pas encore de code : aucun lien à envoyer n'est proposé.
    assert.equal(await p.isVisible('#btnWhatsApp'),false);
    assert.equal(await p.isVisible('#btnCopier'),false);
    assert.equal(await p.isVisible('#mrVoir'),false);
    // L'application est fermée puis rouverte, toujours sans réseau.
    await p.reload();
    await p.waitForFunction(()=>typeof MonRepere!=='undefined');
    assert.equal(await p.textContent('#creerTitre'),'Repère en attente');
    await p.click('#btnCreerAccueil');
    await p.waitForSelector('#mrAttente:not([hidden])');
    assert.match(await p.getAttribute('#mrCartePhoto','src'),/^data:image/);
    await p.click('#mrReessayer');
    await p.waitForFunction(()=>!document.getElementById('mrReessayer').disabled);
    assert.equal(await p.evaluate(()=>Store.lire('attente',[]).length),1,'un essai raté ne perd rien');
    coupe=false;
    await p.evaluate(()=>{window.dispatchEvent(new Event('online'));window.dispatchEvent(new Event('online'));});
    await p.waitForSelector('#btnWhatsApp:visible');
    assert.equal(await p.textContent('#monCode'),C);
    assert.equal(envois.length,1);
    assert.equal(envois[0].indication,'Portail bleu');
    assert.match(envois[0].photo,/^data:image/);
    assert.equal(await p.evaluate(()=>Store.lire('attente',[]).length),0);
    assert.deepEqual(await p.evaluate(()=>Store.lire('mesCodes',[])),[C],'effaçable depuis Mes données');
    // Modifier le détail pendant une coupure : gardé aussi, le lien reste disponible.
    coupe=true;
    await p.click('#mrModifier');await p.fill('#mrDetail','Portail vert');await p.click('#mrContinuer');
    await p.waitForSelector('#mrAttente:not([hidden])');
    assert.equal(await p.isVisible('#btnWhatsApp'),true);
    coupe=false;await p.click('#mrReessayer');
    await p.waitForSelector('#mrAttente',{state:'hidden'});
    assert.deepEqual([envois.length,envois[1].indication,'photo' in envois[1]],[2,'Portail vert',false]);
  }finally{await b.fermer();}
});

test('repère en attente : refus du serveur affiché, jamais renvoyé en boucle, supprimable',async()=>{
  const b=await ouvrir({api:{'/geocode':{__statut:409,detail:'Position déjà prise'}}});
  try{
    const p=b.page;
    await p.evaluate(()=>Store.ecrire('attente',[{id:'x1',lat:5.32,lng:-4.02,nom:'Chez moi',note:''}]));
    await p.reload();
    await p.waitForFunction(()=>Store.lire('attente',[])[0]?.erreur);
    const n=b.appels.filter((a)=>a.chemin==='/geocode').length;
    await p.evaluate(()=>window.dispatchEvent(new Event('online')));await p.waitForTimeout(400);
    assert.equal(b.appels.filter((a)=>a.chemin==='/geocode').length,n);
    await p.evaluate(()=>allerA('scrPartager'));
    assert.match(await p.textContent('#mrAttenteTexte'),/Position déjà prise/);
    p.on('dialog',(d)=>d.accept());
    await p.click('#mrSupprimer');
    await p.waitForSelector('#mr-intro:not([hidden])');
    assert.equal(await p.evaluate(()=>Store.lire('attente',[]).length),0);
  }finally{await b.fermer();}
});

test('page parler : comprise puis jugée, non comprise envoyée quand même, rien ne se perd sans réseau',async()=>{
  const envois=[];let coupe=true;
  const b=await ouvrir({api:{'/phrases':(req)=>{if(coupe)return {__coupe:true};envois.push(JSON.parse(req.postData()));return {};}}});
  try{
    const p=b.page;
    await p.goto(new URL('parler.html',p.url()).href);
    await p.fill('#texte','yop selmer après l’église, portail vert 07 84 22 51 00');await p.press('#texte','Enter');
    await p.waitForSelector('#avis:visible');
    assert.match(await p.textContent('#luDetail'),/église.*Yopougon selmer.*portail vert/);
    await p.click('#oui');
    await p.waitForSelector('#luTitre:has-text("Pas de réseau")');
    assert.match(await p.inputValue('#texte'),/yop selmer/);
    coupe=false;await p.click('#oui');
    await p.waitForSelector('#pas:has-text("2 sur 3")');
    assert.deepEqual(envois,[{texte:'yop selmer après l’église, portail vert',but:'cherche',source:'page',situation:'expliquer',juste:true}]);
    await p.fill('#texte','djassa le gbêlê là');await p.click('#voir');
    await p.click('#envoyer');
    await p.waitForSelector('#pas:has-text("3 sur 3")');
    assert.deepEqual(envois[1],{texte:'djassa le gbêlê là',but:'aucun',source:'page',situation:'chercher'});
    await p.click('#passer');
    await p.waitForSelector('#fin:not([hidden])');
    assert.match(await p.textContent('#finAide'),/2 phrases envoyées/);
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  }finally{await b.fermer();}
});

test('assistant visible dès l’accueil ; « Abidjan » mène à Abidjan, pas au hameau près de Niamey',async()=>{
  const l=(lat,lng,d)=>({nom:'Abidjan',categorie:'localite',libelle:'Quartier / localité',lat,lng,distance_m:d});
  const b=await ouvrir({position:DEPART,api:{'/lieux':{lieux:[l(13.5215,2.1233,237500),l(5.3203,-4.0161,900000)]}}});
  try{
    const p=b.page;
    await p.click('#btnAssistant');
    await p.waitForSelector('.repere-demande:has-text("Une pharmacie près de moi")');
    assert.equal(await p.evaluate(()=>document.activeElement.id),'qDest');
    await p.fill('#qDest','abidjan');
    await p.waitForSelector('#suggest .repere-result-item:not(.repere-demande)');
    assert.equal(await p.$$eval('#suggest .repere-result-item',(x)=>x.length),2,'la ville une seule fois, puis le hameau');
    await p.click('#suggest .repere-result-item');
    await p.waitForFunction(()=>Math.abs(map.getCenter().lat-5.36)<.2&&Math.abs(map.getCenter().lng+4.0083)<.2);
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('page partagée : « Créer mon repère » ouvre un écran dont les boutons répondent',async()=>{
  const CODE='CI-ABI-B6Q637';
  const b=await ouvrir({position:DEPART,chemin:'lieu.html?c='+CODE,pret:'!!document.getElementById("titre")',api:{
    ['/geocode/decoder/'+CODE]:{succes:true,geocode:CODE,lat:5.3461,lng:-4.0203,quartier:'Adjamé',ville:'Abidjan'}}});
  try{
    const p=b.page;
    await p.click('#btnApp');
    await p.click('#btnCapturer');
    await p.waitForSelector('#mr-intro',{state:'hidden'});
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('appli iPhone : écran allumé pendant le guidage seulement, vibration, raccourcis de l’icône',async()=>{
  const b=await ouvrir({position:DEPART,route:TROIS});
  try{
    const p=b.page;
    await p.addInitScript(()=>{window.__a=[];window.__racc='repere';window.Capacitor={isNativePlatform:()=>true,getPlatform:()=>'ios',PluginHeaders:[{name:'Telephone'},{name:'Dicter'}],
      nativeCallback(){},addListener:(m,e,f)=>{window.__ev=f;},
      nativePromise:async(m,f,o)=>{window.__a.push([f,o]);if(f==='raccourci'){const nom=window.__racc;window.__racc=null;return nom?{nom}:{};}return {};}};});
    await p.reload();
    // Appli ouverte par « Envoyer mon repère ».
    await p.waitForSelector('#btnCapturer:visible');
    await p.evaluate(()=>{window.__racc='signaler';window.__ev();});
    await p.waitForSelector('#grilleTypes .typ',{state:'visible'});
    const veilles=()=>p.evaluate(()=>window.__a.filter((x)=>x[0]==='veille').map((x)=>x[1].actif));
    await p.evaluate(()=>{Nav.route={ligne:[{lat:5.32,lng:-4.02},{lat:5.33,lng:-4.02}],etapes:[{},{}],dest:{lat:5.33,lng:-4.02},nom:'x'};});
    assert.deepEqual(await veilles(),[]);
    await p.evaluate(()=>{Appareil.veille(true);Appareil.vibrer('virage');Nav.arreter();});
    assert.deepEqual(await veilles(),[true,false]);
    assert.ok(await p.evaluate(()=>window.__a.some((x)=>x[0]==='vibrer'&&x[1].genre==='virage')));
    assert.match(await p.evaluate(()=>Nav.demarrer.toString()),/Appareil\.veille\(true\)/);
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('note App Store : au deuxième moment réussi, jamais pendant un guidage ni hors de l’appli, puis plus rien',async()=>{
  const b=await ouvrir();
  try{
    const p=b.page;
    await p.evaluate(()=>{Appareil.reussite();Appareil.reussite();});
    assert.ok(!(await p.isVisible('#pNoter')));
    assert.equal(await p.evaluate(()=>localStorage.getItem('rc_avis')),null);
    await p.addInitScript(()=>{window.__a=[];window.Capacitor={isNativePlatform:()=>true,getPlatform:()=>'ios',
      PluginHeaders:[{name:'Telephone',methods:[{name:'veille'},{name:'avis'}]}],nativeCallback(){},addListener(){},
      nativePromise:async(m,f)=>{window.__a.push(f);return {};}};});
    await p.reload();
    await p.waitForFunction(()=>typeof Nav!=='undefined'&&typeof Lieux!=='undefined');
    const avis=()=>p.evaluate(()=>window.__a.filter((x)=>x==='avis').length);
    assert.equal(await p.evaluate(()=>document.getElementById('pNoter').hidden),false);
    await p.evaluate(()=>Lieux.noterPartage({geocode:'x'}));
    await p.waitForTimeout(3000);
    assert.equal(await avis(),0,'pas au premier');
    await p.evaluate(()=>{Nav.actif=true;Appareil.reussite();});
    await p.waitForTimeout(3000);
    assert.equal(await avis(),0,'pas pendant un guidage');
    await p.evaluate(()=>{Nav.actif=false;document.dispatchEvent(new Event('visibilitychange'));});
    await p.waitForFunction(()=>window.__a.includes('avis'));
    await p.evaluate(()=>{for(let i=0;i<4;i++)Appareil.reussite();});
    await p.waitForTimeout(3000);
    assert.equal(await avis(),1,'une seule fois en 120 jours');
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('règles et confidentialité : nuit respectée, Retour ramène à l’écran quitté',async()=>{
  const b=await ouvrir();
  try{
    const p=b.page;
    await p.evaluate(()=>{localStorage.setItem('repere-nuit','1');allerA('scrProfil');});
    for(const page of ['#pRegles','#pConfid']){
      await p.evaluate(()=>allerA('scrProfil'));
      await p.click(page);await p.waitForSelector('#retour');
      assert.equal(await p.evaluate(()=>getComputedStyle(document.body).backgroundColor),'rgb(30, 39, 48)');
      await p.click('#retour');await p.waitForFunction(()=>document.readyState==='complete'&&typeof MonRepere!=='undefined');
    }
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('message envoyé : un seul lieu cité, bien accordé',async()=>{
  const b=await ouvrir();
  try{
    const t=await b.page.evaluate(()=>[deLieu('Orange Money'),deLieu('Le Wafou'),deLieu('Les Rosiers'),deLieu('Tina'),deLieu('École Sainte-Marie'),deLieu('Yopougon'),
      Description.phrase({quartier:'Saint-Michel',ville:'Abidjan',reperes:[{nom:'Orange Money',distance_m:84},{nom:'A',distance_m:90},{nom:'B',distance_m:95}]})]);
    assert.deepEqual(t.slice(0,6),['d’Orange Money','du Wafou','des Rosiers','de Tina','d’École Sainte-Marie','de Yopougon']);
    assert.match(t[6],/^Saint-Michel, Abidjan, à 84.m d’Orange Money\.$/);
  }finally{await b.fermer();}
});

test('micro de l’appli iPhone : le module natif donne les mots, le refus renvoie aux Réglages',async()=>{
  const b=await ouvrir({position:DEPART,api:{'/lieux/proches':{lieux:[{nom:'Pharmacie du Test',categorie:'pharmacie',libelle:'Pharmacie',lat:5.3262,lng:-4.0205,distance_m:120}]}}});
  try{
    const p=b.page;
    await p.addInitScript(()=>{window.__appels=[];window.Capacitor={isNativePlatform:()=>true,getPlatform:()=>'ios',PluginHeaders:[{name:'Dicter',methods:[]}],
      nativeCallback:(m,f,o,cb)=>{window.__appels.push([m,f,o.langue]);window.__cb=cb;},nativePromise:async(m,f)=>{window.__appels.push([m,f]);}};});
    await p.reload();
    await p.click('#btnDicter');
    assert.deepEqual(await p.evaluate(()=>window.__appels),[['Dicter','demarrer','fr-FR']]);
    await p.evaluate(()=>window.__cb({texte:'une pharmacie près de moi'}));
    assert.equal(await p.inputValue('#qDest'),'une pharmacie près de moi');
    await p.click('#btnDicter');
    assert.deepEqual(await p.evaluate(()=>window.__appels[1]),['Dicter','arreter']);
    await p.evaluate(()=>window.__cb({fin:true}));
    await p.waitForSelector('#suggest .repere-results-heading:has-text("Pharmacies près de vous")');
    assert.equal(await p.getAttribute('#btnDicter','aria-pressed'),'false');
    await p.click('#btnClearSearch');
    await p.click('#btnDicter');
    await p.evaluate(()=>window.__cb({fin:true,erreur:'not-allowed'}));
    assert.match(await p.textContent('#toast'),/Réglages/);
    await p.click('#btnDicter');
    await p.evaluate(()=>window.__cb({fin:true,erreur:'audio-capture'}));
    assert.match(await p.textContent('#toast'),/Micro occupé/);
    // Dans l'appli iPhone, rien ne propose de l'installer.
    await p.click('#tabs button[data-scr="scrProfil"]');
    assert.equal(await p.isVisible('#pInstaller'),false);
    // « Envoyer » se voit sans défiler dès qu'un type est choisi.
    await p.evaluate(()=>allerA('scrSignaler'));await p.click('#grilleTypes .typ');
    assert.ok(await p.evaluate(()=>document.getElementById('btnEnvoyerSignal').getBoundingClientRect().bottom<=document.getElementById('tabs').getBoundingClientRect().top+2));
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('micro : les mots s’écrivent puis la recherche part ; refus et iPhone sans service expliqués',async()=>{
  const b=await ouvrir({position:DEPART,api:{'/lieux/proches':{lieux:[{nom:'Pharmacie du Test',categorie:'pharmacie',libelle:'Pharmacie',lat:5.3262,lng:-4.0205,distance_m:120}]}}});
  try{
    const p=b.page;
    await p.addInitScript(()=>{window.webkitSpeechRecognition=window.SpeechRecognition=class{constructor(){window.__r=this;}start(){window.__lang=this.lang;}stop(){this.onend();}abort(){this.onerror({error:'aborted'});this.onend();}};});
    await p.reload();
    await p.click('#btnDicter');
    assert.equal(await p.getAttribute('#btnDicter','aria-pressed'),'true');
    assert.equal(await p.evaluate(()=>window.__lang),'fr-FR');
    await p.evaluate(()=>window.__r.onresult({results:[[{transcript:'une pharmacie'}]]}));
    assert.equal(await p.inputValue('#qDest'),'une pharmacie');
    await p.evaluate(()=>{window.__r.onresult({results:[[{transcript:'une pharmacie'}],[{transcript:'près de moi'}]]});window.__r.onend();});
    await p.waitForSelector('#suggest .repere-results-heading:has-text("Pharmacies près de vous")');
    assert.equal(await p.getAttribute('#btnDicter','aria-pressed'),'false');
    await p.click('#btnClearSearch');
    await p.click('#btnDicter');
    await p.evaluate(()=>{window.__r.onerror({error:'not-allowed'});window.__r.onend();});
    assert.match(await p.textContent('#toast'),/Micro refusé/);
    await p.click('#btnDicter');
    await p.evaluate(()=>{window.__r.onerror({error:'service-not-allowed'});window.__r.onend();});
    assert.match(await p.textContent('#toast'),/celui du clavier/);
    assert.equal(await p.isVisible('#btnDicter'),false);
    // Page /parler : même micro.
    await p.goto(new URL('parler.html',p.url()).href);
    await p.click('#dicter');
    await p.evaluate(()=>{window.__r.onresult({results:[[{transcript:'y a garba où par ici'}]]});window.__r.onend();});
    await p.waitForSelector('#avis:visible');
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('en roulant : police annoncée devant, « toujours là ? » une fois, signalement d’un appui, bouchon demandé',async()=>{
  const envois=[];let prochainId=50;
  // Un signalement sur le tracé, un autre dans une rue voisine : lui ne doit rien dire.
  const milieu={lat:(P0[1]+P1[1])/2,lng:(P0[0]+P1[0])/2};
  const al=(id,type,lat,lng)=>({id,type,libelle:type,lat,lng,confirmations:0,dementis:0,distance_m:300,age_min:5,fiabilite:60});
  const b=await ouvrir({position:DEPART,route:TROIS,api:{
    '/signalements/proches':{signalements:[al(7,'controle',milieu.lat,milieu.lng),al(8,'accident',milieu.lat+.004,milieu.lng-.004)]},
    '/signalements':(req)=>{const c=JSON.parse(req.postData());envois.push(['signaler',c.type]);return {succes:true,fusionne:false,id:prochainId++};},
    '/signalements/7/confirmer':(req)=>{envois.push(['oui',JSON.parse(req.postData()).appareil.length>5]);return {succes:true,confirmations:1};},
    '/signalements/50/infirmer':()=>{envois.push(['annuler']);return {succes:true,retire:true};}}});
  try{
    const p=b.page;
    await p.evaluate(()=>{window.__dit=[];const d=Nav.dire;Nav.dire=(t)=>{window.__dit.push(t);d(t);};return tracerTrajet({lat:5.3560,lng:-3.9890},'Cocody');});
    await fichePrete(p);
    // Seules nos positions comptent : le GPS du navigateur ferait des sauts de vitesse.
    await p.evaluate(()=>{navigator.geolocation.watchPosition=()=>1;});
    await p.click('#btnDemarrer');
    const aller=(m)=>p.evaluate((m)=>{let i=0;while(i<Nav.cum.length-2&&Nav.cum[i+1]<m)i++;const a=Nav.route.ligne[i],c=Nav.route.ligne[i+1],t=(m-Nav.cum[i])/(Nav.cum[i+1]-Nav.cum[i]);
      Nav.avancer({lat:a[0]+t*(c[0]-a[0]),lng:a[1]+t*(c[1]-a[1]),precision:6,vitesse:9});},m);
    const cible=await p.evaluate((q)=>Nav.progres(q).avance,milieu);
    await aller(cible-900);await p.waitForTimeout(500);
    assert.equal(await p.isVisible('#navAlerte'),false);
    await aller(cible-240);
    await p.waitForSelector('#navAlerteTitre:has-text("Contrôle de police signalé")');
    await p.waitForFunction(()=>window.__dit.some((t)=>/^Contrôle de police signalé dans 2\d\d m/.test(t)),null,{timeout:8000});
    await aller(cible-10);
    await p.waitForSelector('#navAlerteTitre:has-text("Police : toujours là ?")');
    const r=await p.$eval('#navAlerteBoutons button:last-child',(e)=>{const q=e.getBoundingClientRect();return [q.width,q.height,q.bottom<=innerHeight];});
    assert.ok(r[0]>=120&&r[1]>=56&&r[2],'gros bouton, à l’écran');
    await p.click('#navAlerteBoutons >> text=Oui');
    await p.waitForTimeout(300);
    await aller(cible+20);await p.waitForTimeout(200);
    assert.equal(await p.isVisible('#navAlerte'),false,'une seule question');
    assert.deepEqual(envois,[['oui',true]]);
    assert.equal(await p.evaluate(()=>window.__dit.some((t)=>/Accident/.test(t))),false,'rue voisine : silence');
    // Signaler d'un appui, sans quitter le guidage, puis annuler.
    await p.click('#btnSignaler');
    await p.click('#navSignalerGrille [data-type="accident"]');
    await p.waitForSelector('#navAlerteTitre:has-text("Accident signalé")');
    assert.equal(await p.evaluate(()=>Nav.actif),true);
    await p.click('#navAlerteBoutons >> text=Annuler');
    await p.waitForTimeout(300);
    assert.deepEqual(envois.slice(1),[['signaler','accident'],['annuler']]);
    // À l'arrêt depuis longtemps, loin du départ et de l'arrivée.
    await p.evaluate(()=>{const d=Date.now.bind(Date);window.__plus=0;Date.now=()=>d()+window.__plus;Nav.vitesse=0.4;});
    await p.waitForTimeout(5600);
    await p.evaluate(()=>{window.__plus=95000;});
    await p.waitForSelector('#navAlerteTitre:has-text("Ça bouchonne ?")',{timeout:12000});
    await p.click('#navAlerteBoutons >> text=Oui');
    await p.waitForSelector('#navAlerteTitre:has-text("accident ?")');
    await p.click('#navAlerteBoutons >> text=Non');
    assert.deepEqual(envois.slice(3),[['signaler','embouteillage']]);
    await p.click('#navQuitter');
    assert.equal(await p.isVisible('#navAlerte'),false);
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('météo : pastille, pluie annoncée, détail des heures ; rien si le service manque',async()=>{
  const h=(t,s,mm,nuit)=>({heure:'x',temperature:t,symbole:s,nuit:!!nuit,pluie_mm:mm});let panne=false;
  const b=await ouvrir({position:DEPART,api:{'/meteo':()=>panne?{__statut:503,detail:'x'}:{maintenant:h(30,'partlycloudy',0),heures:[h(29,'cloudy',0),h(27,'heavyrainshowers',9.1),h(26,'rain',2),h(26,'cloudy',0),h(26,'cloudy',0,true),h(25,'clearsky',0,true)],pluie:{dans_min:78,forte:true},attribution:'Météo : MET Norway, CC BY 4.0'}}});
  try{
    const p=b.page;
    await p.waitForSelector('#meteoPastille:visible');
    assert.equal((await p.textContent('#meteoPastille')).trim(),'30° · Forte pluie dans 1 h');
    assert.match(b.appels.find((a)=>a.chemin==='/meteo').requete,/^\?lat=5\.3&lng=-4\.0$/,'case de dix kilomètres, pas la position');
    await p.click('#meteoPastille');
    await p.waitForSelector('#feuille.on .repere-meteo-heures');
    assert.match(await p.textContent('#feuille'),/\+2 h27°9,1 mm.*MET Norway/);
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    panne=true;
    await p.evaluate(()=>map.setView([6.82,-5.28],13,{animate:false}));
    await p.waitForSelector('#meteoPastille',{state:'hidden'});
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('continuer avec Google : chargé à l’ouverture seulement, compte ouvert, repère rangé dans le compte ; sans Google, l’email reste',async()=>{
  let refus=true;const C='CI-ABI-TEST33';
  const b=await ouvrir({position:DEPART,api:{
    '/citoyens/google':()=>refus?{__statut:409,detail:'Un compte existe déjà avec cet email. Connecte-toi avec ton mot de passe.'}:{succes:true,nouveau:true,token:'jeton-test',profil:{nom:'Awa Test',telephone:'',email:'awa@gmail.com',lieux:[],points:0,apports:0}},
    '/citoyens/moi':{succes:true,profil:{nom:'Awa Test',telephone:'',email:'awa@gmail.com',lieux:[],points:0,apports:0}},
    '/geocode':{geocode:C,nouveau:true,compte:true}}});
  try{
    const p=b.page;const demandes=[];let bloque=false;
    await p.route('https://accounts.google.com/**',(r)=>{demandes.push(r.request().url());return bloque?r.abort():r.fulfill({contentType:'text/javascript',
      body:"window.google={accounts:{id:{initialize:(o)=>{window.__g=o;},renderButton:(d,o)=>{window.__o=o;const b=document.createElement('button');b.id='faux';b.textContent='Continuer avec Google';b.onclick=()=>window.__g.callback({credential:'x'.repeat(80)});d.replaceChildren(b);}}}};"});});
    await p.waitForTimeout(400);
    assert.equal(demandes.length,0,'une visite ne parle pas à Google');
    await p.evaluate(()=>{majProfil();allerA('scrProfil');});
    await p.click('#btnCompte');
    await p.waitForSelector('#faux:visible');
    assert.match(await p.evaluate(()=>window.__g.client_id),/^684213669879-.*\.apps\.googleusercontent\.com$/);
    await p.click('#faux');
    await p.waitForSelector('#toast.on:has-text("mot de passe")');
    refus=false;await p.click('#faux');
    await p.waitForFunction(()=>document.getElementById('pNom').textContent==='Awa Test');
    assert.equal(await p.textContent('#pTel'),'awa@gmail.com');
    assert.equal(await p.evaluate(()=>feuille.classList.contains('on')),false);
    // Un repère créé connecté : numéro secret du téléphone envoyé, jamais une forme masquée.
    await p.evaluate(()=>allerA('scrCarte'));
    await p.click('#btnCreerAccueil');
    await p.waitForFunction(()=>!document.getElementById('ctPointage').hidden&&!document.getElementById('ctPointageValider').disabled);
    await p.click('#ctPointageValider');
    await p.waitForSelector('#mr-habiller:not([hidden])');
    await p.click('#mrContinuer');
    await p.waitForSelector('#mr-pret:not([hidden])');
    assert.match(JSON.parse(b.appels.find((a)=>a.chemin==='/geocode').corps).telephone,/^000\d{12}$/);
    assert.deepEqual(await p.evaluate(()=>[Store.lire('mesCodes',[]),Lieux.liste()[0].anonyme]),[[],false]);
    // Google injoignable : le formulaire par email reste entier.
    await p.evaluate(()=>Compte.fermer());bloque=true;await p.reload();
    await p.evaluate(()=>feuilleInscription());
    await p.waitForFunction(()=>!document.querySelector('.repere-google'));
    assert.equal(await p.isVisible('#fCorps input[type="email"]'),true);
  }finally{await b.fermer();}
});

test('raccourcis Android et effacement depuis le site : « ?faire= » ouvre le bon écran, une seule fois',async()=>{
  const b=await ouvrir();
  try{
    const p=b.page,base=await p.evaluate(()=>location.origin);
    const m=await p.evaluate(async()=>(await fetch('manifest.json')).json());
    const attendus={'index.html?faire=rechercher':'#qDest','index.html?faire=repere':'#btnCapturer','index.html?faire=signaler':'#grilleTypes .typ'};
    assert.deepEqual(m.shortcuts.map((s)=>s.url).sort(),Object.keys(attendus).sort());
    for(const [url,sel] of Object.entries(attendus)){
      await p.goto(base+'/'+url+'&de=android');
      await p.waitForSelector(sel,{state:'visible'});
      assert.equal(await p.evaluate(()=>new URLSearchParams(location.search).get('faire')),null);
    }
    await p.goto(base+'/effacer.html');
    await p.click('.bouton');
    await p.getByText('Tout effacer sur cet appareil').waitFor();
    // Un nom inconnu ne fait rien.
    await p.goto(base+'/?faire=autre');
    await p.waitForFunction(()=>!location.search);
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('signaler à la voix : phrase claire envoyée, autre lieu confirmé, phrase passée ignorée',async()=>{
  const envois=[];
  const b=await ouvrir({position:DEPART,permissions:['geolocation']});
  try{
    const p=b.page;
    await p.addInitScript(()=>{window.webkitSpeechRecognition=window.SpeechRecognition=class{constructor(){window.__r=this;}start(){}stop(){this.onend();}abort(){this.onerror({error:'aborted'});this.onend();}};});
    await p.reload();
    await p.waitForFunction(()=>typeof Vigilance!=='undefined'&&typeof Nav!=='undefined');
    await p.exposeFunction('__envoi',(x)=>{envois.push(x);});
    await p.evaluate((q)=>{Api.signaler=async(s)=>{window.__envoi(s.type);return {id:'x'+Math.random(),fusionne:false};};Api.infirmer=async()=>{window.__envoi('annule');return {};};
      Nav.actif=true;Nav.dernierPoint=q;Vigilance.panneau();},{lat:DEPART.latitude||DEPART.lat,lng:DEPART.longitude||DEPART.lng});
    const dire=async(t)=>{await p.click('#navDire');assert.equal(await p.textContent('#navDireTexte'),'Je vous écoute…');
      await p.evaluate((x)=>{window.__r.onresult({results:[[{transcript:x}]]});window.__r.onend();},t);};
    assert.ok(await p.$eval('#navDire',(e)=>e.getBoundingClientRect().height>=60&&e.getBoundingClientRect().bottom<=innerHeight));
    await dire('gros embouteillage ici');
    await p.waitForSelector('#navAlerteTitre:has-text("Embouteillage signalé")');
    assert.equal(await p.isVisible('#navSignaler'),false);
    await p.click('#navAlerteBoutons >> text=Annuler');
    await p.evaluate(()=>Vigilance.panneau());
    await dire('accident à Yopougon');
    await p.waitForSelector('#navAlerteTitre:has-text("Accident ici même ?")');
    await p.click('#navAlerteBoutons >> text=Non');
    await p.evaluate(()=>Vigilance.panneau());
    await dire('hier il y avait un bouchon');
    assert.match(await p.textContent('#toast'),/maintenant/);
    await p.evaluate(()=>Vigilance.panneau());
    await dire('il pleut beaucoup');
    await p.waitForSelector('#navAlerteTitre:has-text("L’eau est montée")');
    await p.click('#navAlerteBoutons >> text=Oui');
    await p.waitForSelector('#navAlerteTitre:has-text("Route inondée signalée")');
    assert.deepEqual(envois,['embouteillage','annule','inondation']);
    // Hors guidage : la voix choisit, la personne envoie.
    await p.evaluate(()=>{Nav.actif=false;Vigilance.arreter();allerA('scrSignaler');});
    await p.click('#btnDireSignal');
    await p.evaluate(()=>{window.__r.onresult({results:[[{transcript:'il y a des travaux'}]]});window.__r.onend();});
    assert.equal(await p.getAttribute('#grilleTypes .typ.on','data-type'),'travaux');
    assert.equal(await p.isEnabled('#btnEnvoyerSignal'),true);
    assert.equal(envois.length,3);
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('première ouverture : une seule question, une seule fois, jamais sur un lien reçu',async()=>{
  const b=await ouvrir({bienvenue:true});
  try{
    const p=b.page,sel='.repere-bienvenue[open]';
    await p.waitForSelector(sel);
    assert.ok(await p.evaluate(()=>[...document.querySelectorAll('.repere-bienvenue button,.repere-bienvenue h2')].every((e)=>e.scrollWidth<=e.clientWidth+1&&e.getBoundingClientRect().height<62)),'rien ne passe sur deux lignes');
    // L'exemple se lit d'un coup, et tout tient même sur un petit téléphone.
    assert.match(await p.textContent(sel+' .exemple'),/Chez Awa.*Portail bleu.*Y aller/);
    await p.setViewportSize({width:320,height:568});
    assert.ok(await p.evaluate((q)=>{const d=document.querySelector(q),r=d.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight&&d.scrollHeight<=d.clientHeight+1;},sel),'tout est visible sur 320 × 568');
    await p.setViewportSize({width:390,height:844});
    await p.click('[data-b="porte"]');
    await p.waitForSelector('#ctPointage:not([hidden])');
    assert.equal(await p.locator('.repere-bienvenue').count(),0);
    await p.reload();await p.waitForFunction(()=>typeof MonRepere!=='undefined');await p.waitForTimeout(1800);
    assert.equal(await p.locator('.repere-bienvenue').count(),0,'pas deux fois');
    // Un lien vers un lieu : la personne vient pour autre chose.
    await p.evaluate(()=>localStorage.removeItem('rc_bienvenue'));
    await p.goto(new URL('/index.html?faire=rechercher',p.url()).href);
    await p.waitForFunction(()=>typeof MonRepere!=='undefined');await p.waitForTimeout(1800);
    assert.equal(await p.locator('.repere-bienvenue').count(),0);
    // Un lien de partenaire, lui, la montre. Le lieu public est la deuxième réponse.
    await p.goto(new URL('/index.html?de=statut',p.url()).href);
    await p.waitForSelector(sel);
    await p.click('[data-b="lieu"]');
    await p.waitForFunction(()=>!document.querySelector('.repere-bienvenue')&&!document.getElementById('scrCarte').classList.contains('on')||!document.getElementById('ctPointage').hidden);
    // Quelqu'un qui a déjà placé sa porte ne la revoit pas, et rien ne casse.
    await p.evaluate(()=>{localStorage.removeItem('rc_bienvenue');Store.ecrire('code','CI-ESSAI-1');Store.ecrire('lieux',[{geocode:'CI-ESSAI-1',nom:'Chez moi',lat:5.35,lng:-4.0}]);});
    await p.goto(new URL('/index.html',p.url()).href);
    await p.waitForFunction(()=>typeof MonRepere!=='undefined');await p.waitForTimeout(1800);
    assert.equal(await p.evaluate(()=>S.code&&Lieux.liste().some((x)=>x.geocode===S.code)),true);
    assert.equal(await p.locator('.repere-bienvenue').count(),0);
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('couleurs du pays : trouvées sur le téléphone, gardées au retour, réglables, jamais un trajet rouge',async()=>{
  const lire=(p)=>p.evaluate(()=>({pays:document.documentElement.dataset.pays||'',accent:getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(),
    logo:decodeURIComponent(document.querySelector('.repere-brand-icon img').src),trait:Pays.trait(),
    terre:map.estMapLibre&&map.getMaplibreMap().getLayer&&map.getMaplibreMap().getLayer('earth')?map.getMaplibreMap().getPaintProperty('earth','fill-color'):null}));
  const b=await ouvrir({position:{latitude:12.3714,longitude:-1.5197,accuracy:8}});
  try{
    const p=b.page;
    await p.evaluate(()=>localStorage.setItem('repere-nuit','0'));await p.reload();
    await p.waitForFunction(()=>typeof MonRepere!=='undefined');
    await p.click('#btnRecentrer');
    await p.waitForFunction(()=>document.documentElement.dataset.pays==='BF');
    let e=await lire(p);
    if(await p.evaluate(()=>!!map.estMapLibre)){
      await p.waitForFunction(()=>map.getMaplibreMap().getLayer('earth')&&map.getMaplibreMap().getPaintProperty('earth','fill-color')==='#F8EFED');
      assert.equal(await p.evaluate(()=>map.getMaplibreMap().getPaintProperty('water','fill-color')),'#8FD0EC');
    }
    assert.match(e.logo,/#D4202F/);assert.equal(e.trait,'#087F68');assert.notEqual(e.accent,'#087F68');
    // Au retour, les couleurs sont là avant même la position.
    await p.reload();await p.waitForFunction(()=>typeof MonRepere!=='undefined');
    assert.equal((await lire(p)).pays,'BF');
    // Le choix fait dans le profil l'emporte sur la position.
    await p.evaluate(()=>allerA('scrProfil'));
    await p.selectOption('#pPays','CI');
    e=await lire(p);assert.equal(e.pays,'CI');assert.match(e.logo,/#E85D04/);
    await p.selectOption('#pPays','origine');
    e=await lire(p);assert.equal(e.pays,'');assert.match(e.logo,/logo-icon\.svg$/);assert.equal(e.trait,'#087F68');
    assert.ok(await p.evaluate(()=>[...document.querySelectorAll('#scrProfil .repere-pf-ligne .nm')].every((x)=>x.getBoundingClientRect().height<30)),'rien sur deux lignes');
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('voir un pays : montré en entier au-dessus du panneau, avec ses couleurs, depuis le globe comme depuis le profil',async()=>{
  const demandes=[];
  const b=await ouvrir({api:{'/lieux/connus':(req,u)=>{demandes.push(Object.fromEntries(u.searchParams));
    return {lieux:+u.searchParams.get('est')>0?[{nom:'Palais royaux d’Abomey',categorie:'connu',libelle:'Lieu connu',lat:7.186,lng:1.993,geocode:'BJ-AAAAAAAA'}]:[]};}}});
  try{
    const p=b.page;
    // Le nord et le sud du pays, et sa grande ville du sud, sont dans la partie libre de l'écran.
    const visible=(pts)=>p.evaluate((l)=>{const bas=document.getElementById('feuilleBas').getBoundingClientRect().top;
      return l.every(([a,o])=>{const q=map.latLngToContainerPoint([a,o]);return q.x>0&&q.x<innerWidth&&q.y>100&&q.y<bas;});},pts);
    const attendre=async(pts)=>{for(let i=0;i<40;i++){if(await visible(pts))return true;await p.waitForTimeout(150);}return false;};
    await p.evaluate(()=>allerA('scrCarte'));
    await p.click('#repereCountryButton');await p.selectOption('#repereCountryPanel select','BJ');await p.click('#repereCountryPanel select + button');
    assert.ok(await attendre([[12.3,2.8],[6.37,2.39]]),'Bénin entier');
    assert.equal(await p.evaluate(()=>document.documentElement.dataset.pays),'BJ');
    assert.equal(await p.evaluate(()=>localStorage.getItem('repere-pays-choix')),null,'une visite ne change pas le réglage');
    // Vu de loin, le pays montre ses lieux connus.
    await p.waitForFunction(()=>/Abomey/.test(document.getElementById('scrCarte').textContent)&&/Lieu connu/.test(document.getElementById('scrCarte').textContent));
    const q=demandes.at(-1);assert.ok(+q.sud<6.4&&+q.nord>12.2&&+q.ouest<0.9&&+q.est>3.7,'toute la vue est demandée');
    await p.evaluate(()=>{localStorage.removeItem('repere-pays-vu');allerA('scrProfil');});
    await p.selectOption('#pPays','SL');
    assert.ok(await attendre([[9.9,-11.5],[7.0,-11.6],[8.48,-13.23]]),'Sierra Leone entière');
    assert.equal(await p.evaluate(()=>document.documentElement.dataset.pays),'SL');
    await p.waitForFunction(()=>/Rapprochez-vous d’une ville/.test(document.getElementById('carteEtat').textContent));
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('nouveautés : lieux publics récents entourés, mes repères visibles, jamais ceux des autres',async()=>{
  const b=await ouvrir({api:{'/lieux/proches':{lieux:[
    {nom:'Boutique Awa',categorie:'commerce',lat:6.1322,lng:1.2231,geocode:'TG-LOM-AAAAAA',nouveau:true},
    {nom:'Pharmacie du Port',categorie:'pharmacie',lat:6.1312,lng:1.2220,geocode:'TG-LOM-BBBBBB'}]}}});
  try{
    const p=b.page;
    await p.evaluate(()=>{map.setView([6.1319,1.2228],17);Store.ecrire('lieux',[]);
      Lieux.ajouter({nom:'Ma <b>maison</b>',geocode:'TG-LOM-CCCCCC',lat:6.1317,lng:1.2226});
      Lieux.ajouter({nom:'Lieu public enregistré',geocode:'TG-LOM-DDDDDD',public:true,lat:6.1316,lng:1.2229});});
    await p.waitForSelector('.repere-neuf',{state:'attached'});
    assert.equal(await p.locator('.repere-neuf').count(),1);
    assert.equal(await p.locator('.repere-mien').count(),1);
    assert.equal(await p.locator('.repere-mien.neuf').count(),1);
    await p.evaluate(()=>document.querySelector('.repere-mien').click());
    await p.waitForFunction(()=>document.body.innerText.includes('Visible par vous seul'));
    assert.ok(await p.evaluate(()=>document.body.innerText.includes('Ma <b>maison</b>')),'nom affiché tel quel');
    await p.evaluate(()=>Lieux.retirer('TG-LOM-CCCCCC'));
    assert.equal(await p.locator('.repere-mien').count(),0);
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('GPS refusé : aucun départ inventé, itinéraire demandé tout de suite, porte jamais posée en mer',async()=>{
  const pharmacie={nom:'Pharmacie Sainte-Marie',categorie:'pharmacie',libelle:'Pharmacie',lat:5.3262,lng:-4.0205,geocode:'CI-ABI-TEST22',
    telephone:'+225 07 07 68 50 56',horaires:'Lundi à samedi : 8 h à 20 h'};
  const b=await ouvrir({gpsRefuse:true,route:TROIS,api:{'/lieux/proches':{lieux:[pharmacie],__attente:1500}}});
  try{
    const p=b.page;
    // Pendant le chargement, on charge ; on ne dit pas que c'est en panne.
    assert.doesNotMatch(await p.textContent('#carteEtat'),/indisponible/i);
    await p.click('#btnRecentrer');
    await p.waitForFunction(()=>/Position refusée/.test(document.getElementById('toast').textContent));
    await p.evaluate((l)=>ouvrirFicheLieu(l),pharmacie);
    assert.equal(await p.getAttribute('a.repere-lieu-pratique','href'),'tel:+2250707685056');
    assert.ok(await p.isVisible('text=Lundi à samedi : 8 h à 20 h'));
    await p.click('.repere-lieu-action.primaire');
    await p.waitForSelector('#ecranTrajets:not([hidden])',{timeout:1500});
    assert.deepEqual(await p.evaluate(()=>[trDepart.value,trArrivee.value]),['','Pharmacie Sainte-Marie']);
    await p.click('#trInverser');
    assert.deepEqual(await p.evaluate(()=>[trDepart.value,trArrivee.value]),['Pharmacie Sainte-Marie','']);
    await p.click('#trRetour');
    await p.evaluate(()=>map.setView([5.10,-4.02],11,{animate:false}));
    await p.click('#btnCreerAccueil');
    await p.waitForFunction(()=>/Abidjan/.test(document.getElementById('ctPointageConsigne').textContent));
    assert.ok(await p.evaluate(()=>map.getCenter().lat>5.25&&map.getZoom()>=14));
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('lien supprimé : la page le dit et ne montre aucune position',async()=>{
  const b=await ouvrir({chemin:'lieu.html?c=CI-ABI-B6Q637&n=Chez%20Awa',pret:'document.getElementById("titre").textContent.includes("existe plus")',
    api:{'/geocode/decoder/CI-ABI-B6Q637':{__statut:410,detail:'Ce lien n\'existe plus.'}}});
  try{
    assert.equal(await b.page.isVisible('#actions'),false);
    assert.equal(await b.page.isVisible('#blocCode'),false);
    assert.doesNotMatch(await b.page.textContent('body main, #page'),/5\.3\d/);
  }finally{await b.fermer();}
});

test('un quartier s’ouvre de haut, une boutique de près',async()=>{
  const b=await ouvrir({position:DEPART});
  try{
    const p=b.page,z=async(l)=>{await p.evaluate(()=>map.setView([5.3,-4.0],12,{animate:false}));await p.evaluate((x)=>ouvrirFicheLieu(x),l);await p.waitForTimeout(1200);return p.evaluate(()=>Math.round(map.getZoom()));};
    assert.equal(await z({nom:'Cocody',categorie:'localite',lat:5.36,lng:-3.98}),14);
    assert.equal(await z({nom:'Boutique Awa',categorie:'commerce',lat:5.33,lng:-4.02}),17);
  }finally{await b.fermer();}
});
