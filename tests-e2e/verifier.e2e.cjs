/* Page de vérification des propositions (admin/verifier.html). */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {ouvrir}=require('./harness.cjs');

const CLE='bonne-cle-admin-0123456789',SESSION='adm_'+'b'.repeat(64);
function api(decisions){
  const file=[
    {id:1,genre:'ajout',libelle:'Lieu à ajouter',nom:'Boutique Awa',categorie:'commerce',lat:6.133,lng:1.224,
     description:'Portail bleu',statut:'en_attente',cree_le:'2026-12-14T10:00:00'},
    {id:2,genre:'ferme',libelle:'Fermé définitivement',nom:'Maquis X',lieu_ref:'lieu:Maquis X@6.13000,1.22000',
     lat:6.13,lng:1.22,statut:'en_attente',cree_le:'2026-12-14T11:00:00'}];
  const refuse=()=>({__statut:403,detail:'Clé d’administration invalide.'});
  return {
    '/propositions':(req)=>req.headers()['x-admin-key']!==SESSION?refuse():{propositions:file.filter(p=>!decisions.some(d=>d.id===p.id))},
    '/propositions/1/decision':(req)=>{decisions.push(Object.assign({id:1},JSON.parse(req.postData())));return {succes:true,publie:true};},
    '/propositions/2/decision':(req)=>{decisions.push(Object.assign({id:2},JSON.parse(req.postData())));return {succes:true,publie:false};}
  };
}

test('vérification : clé refusée, puis accepter et refuser avec motif',async()=>{
  const decisions=[];
  const b=await ouvrir({chemin:'admin/verifier.html',api:api(decisions),pret:()=>typeof L!=='undefined'&&document.getElementById('cle')});
  try{
    const p=b.page;
    await p.fill('#cle','mauvaise');
    await p.click('#entrer');
    await p.waitForSelector('#erreurConnexion:not([hidden])');
    assert.match(await p.textContent('#erreurConnexion'),/Clé ou code incorrect/);
    assert.equal(await p.evaluate(()=>sessionStorage.getItem('repere_admin')),null);
    await p.fill('#cle',CLE);
    await p.click('#entrer');
    await p.waitForSelector('#p1');
    assert.match(await p.textContent('#nbAttente'),/\(2\)/);
    assert.match(await p.textContent('#p1'),/Boutique Awa[\s\S]*Commerce[\s\S]*Portail bleu/);
    await p.click('#p1 .principal');
    await p.waitForSelector('#p1',{state:'detached'});
    await p.click('#p2 .refuser');
    await p.fill('#p2 .motif input','Toujours ouvert');
    await p.click('#p2 .motif .refuser');
    await p.waitForSelector('#liste .vide');
    assert.deepEqual(decisions,[{id:1,statut:'acceptee',motif:null},{id:2,statut:'refusee',motif:'Toujours ouvert'}]);
    // La clé n'est jamais dans le stockage durable.
    assert.equal(await p.evaluate(()=>localStorage.length),0);
    await p.click('#deconnexion');
    assert.equal(await p.evaluate(()=>sessionStorage.getItem('repere_admin')),null);
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('vérification : refuser et bloquer l’auteur, après confirmation',async()=>{
  const decisions=[];
  const b=await ouvrir({chemin:'admin/verifier.html',api:api(decisions),pret:()=>typeof L!=='undefined'&&document.getElementById('cle')});
  try{
    const p=b.page;
    await p.fill('#cle',CLE);await p.click('#entrer');await p.waitForSelector('#p2');
    p.once('dialog',(d)=>d.dismiss());
    await p.click('#p2 button:has-text("bloquer")');
    assert.equal(decisions.length,0);
    p.once('dialog',(d)=>d.accept());
    await p.click('#p2 button:has-text("bloquer")');
    await p.waitForSelector('#p2',{state:'detached'});
    assert.deepEqual(decisions,[{id:2,statut:'refusee',motif:null,bloquer:true}]);
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('vérification : onglet des erreurs de l’appli',async()=>{
  const resolues=[];
  const b=await ouvrir({chemin:'admin/verifier.html',pret:()=>typeof L!=='undefined'&&document.getElementById('cle'),api:{
    '/propositions':{propositions:[]},
    '/erreurs/7/resolue':()=>{resolues.push(7);return {succes:true};},
    '/erreurs':{erreurs:[{id:7,message:'TypeError: x is null',source:'/repere-app.js?…',ligne:120,colonne:4,version:'60',navigateur:'Windows Chrome',moteur:'maplibre',ecran:'1366x768',nombre:12,premiere:'2026-12-21T10:00:00',derniere:'2026-12-21T11:00:00'}]}}});
  try{
    const p=b.page;
    await p.fill('#cle','x');await p.click('#entrer');
    await p.click('.onglets button[data-statut="erreurs"]');
    await p.waitForSelector('#liste .prop');
    assert.match(await p.textContent('#liste'),/12 fois · Windows Chrome · v60[\s\S]*TypeError: x is null[\s\S]*ligne 120/);
    await p.click('#liste .prop .second');
    await p.waitForSelector('#liste .prop',{state:'detached'});
    assert.deepEqual(resolues,[7]);
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('administration : visites du jour par lien et repères par quartier, sans porte ni code',async()=>{
  const g=(quartier,created_at)=>({geocode:null,telephone:null,quartier,created_at,lat:5.35,lng:-4.02});
  const b=await ouvrir({chemin:'admin/verifier.html',pret:()=>typeof L!=='undefined'&&document.getElementById('cle'),api:{
    '/propositions':{propositions:[]},
    '/mesure':{jours:1,origines:{direct:{visite:66,nouveau:63,repere:2},whatsapp:{repere:1},linkedin:{visite:3,nouveau:3}}},
    '/geocodes':{geocodes:[g('Adjamé','2026-12-23'),g('Adjamé','2026-12-23'),g('Zone 4','2026-12-23')]},
    '/mesure/reperes':{total:8,reperes:[{quartier:'Adjamé',cree_le:'2026-12-23T17:46:00Z',photo:true,indication:true,compte:false,meme_appareil:1},{quartier:'Zone 4',cree_le:'2026-12-23T15:50:00Z',photo:false,indication:false,compte:false,meme_appareil:1},{quartier:'Bè',cree_le:null,photo:false,indication:false,compte:false,meme_appareil:3}]}}});
  try{
    const p=b.page;
    await p.fill('#cle','x');await p.click('#entrer');
    await p.click('.onglets button[data-statut="chiffres"]');
    await p.waitForSelector('.nombres');
    assert.deepEqual(await p.$$eval('.nombres b',(x)=>x.map((e)=>e.textContent)),['69','66','3']);
    assert.match(await p.textContent('#liste'),/Lien normal662LinkedIn30WhatsApp01/);
    assert.match(await p.textContent('#liste'),/8 au total[\s\S]*Adjamé23 déc[^A-Z]*photo, indicationZone 423 déc[^A-Z]*position seuleBè3 du même téléphone/);
    await p.screenshot({path:'/tmp/adm.png'});
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('tableau de bord : chiffres du jour, courbes, mise à jour seule, clé refusée',async()=>{
  const jour=(i)=>new Date(Date.UTC(2026,11,23)-i*864e5).toISOString().slice(0,10);let visites=81,cle=true;
  const b=await ouvrir({viewport:{width:390,height:900},chemin:'admin/tableau.html',pret:()=>!!document.getElementById('cle'),api:{
    '/mesure/tableau':(req,u)=>{if(!cle)return {__statut:403};const n=+u.searchParams.get('jours');return {mesure_depuis:'2026-12-22',jours:Array.from({length:n},(_,k)=>{const i=n-1-k;return {jour:jour(i),visites:i===0?visites:i===1?3:0,nouveaux:i===0?79:0,partages:i===0?1:0,reperes:i===0?3:i===10?1:0};}),
      origines:{direct:{visite:83,repere:2,debut:5},linkedin:{visite:3},'<img src=x onerror=alert(1)>':{visite:1},whatsapp:{repere:1}},quartiers:[],totaux:{reperes:8,reperes_photo:0,visites:91,comptes:1,comptes_attente:1,entreprises:1,appels_api:12,propositions:0,erreurs:36,signalements:null}};},
    '/erreurs':{erreurs:[{id:1,message:'panne de l’essai',nombre:1}]},
    '/phrases':{total:2,phrases:[{texte:'<b>yop</b> selmer',but:'aucun',resultats:0,jour:'2026-12-24',source:'page',situation:'expliquer',juste:null},{texte:'=1+1',but:'proche',resultats:2,jour:'2026-12-24',source:'recherche',situation:null,juste:false}]},
    '/mesure/reperes':{total:8,reperes:[{quartier:'Adjamé',cree_le:'2026-12-23T17:46:00Z',photo:false,indication:false,compte:false,meme_appareil:1}]}}});
  try{
    const p=b.page;
    await p.fill('#cle','x');await p.press('#cle','Enter');
    await p.waitForSelector('#bord:not([hidden])');
    assert.deepEqual(await p.$$eval('#aujourdhui b',(x)=>x.map((e)=>e.textContent)),['81','79','3']);
    assert.equal(await p.$$eval('#gVisites .jour',(x)=>x.length),7);
    // La tuile des pannes mène à leur liste ; aucun texte ne sort de sa tuile.
    assert.match(await p.textContent('#petits a[href="verifier.html#erreurs"]'),/36pannes notées/);
    assert.equal(await p.$$eval('#petits .c',(x)=>x.every((e)=>e.scrollWidth<=e.clientWidth)),true);
    await p.click('.choix [data-j="30"]');await p.waitForFunction(()=>document.querySelectorAll('#gVisites .jour').length===30);
    assert.match(await p.textContent('#parcours'),/Visites84Créations commencées5 \(dès le 24 déc\.\)Repères créés3 \(3,6 %\)Liens envoyés1/);
    assert.deepEqual(await p.$$eval('#liens a',(x)=>x.slice(0,5).map((e)=>e.getAttribute('href'))),['https://reperemaps.com','https://reperemaps.com/?vue=3d','https://reperemaps.com/decouvrir','https://reperemaps.com/parler','https://developers.reperemaps.com']);
    assert.match(await p.textContent('#phrases'),/<b>yop<\/b> selmernon compris\?=1\+1près de moinon/);
    const [fichier]=await Promise.all([p.waitForEvent('download'),p.click('#csv')]);
    const csv=require('node:fs').readFileSync(await fichier.path(),'utf8');
    assert.match(csv,/"page";"expliquer";"<b>yop<\/b> selmer"/);assert.match(csv,/"'=1\+1"/);
    assert.equal(await p.$$eval('#origines img',(x)=>x.length),0);
    await p.click('.choix [data-j="7"]');await p.waitForFunction(()=>document.querySelectorAll('#gVisites .jour').length===7);
    visites=82;await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
    await p.waitForFunction(()=>document.querySelector('#aujourdhui b').textContent==='82');
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await p.focus('#gVisites .jour:last-child');assert.match(await p.textContent('.bulle'),/8223 déc/);
    await p.evaluate(()=>document.activeElement.blur());
    await p.click('#petits a[href="verifier.html#erreurs"]');
    await p.waitForFunction(()=>/panne de l’essai/.test(document.getElementById('liste')?.textContent||''));
    assert.equal(await p.getAttribute('.onglets button.on','data-statut'),'erreurs');
    await p.goBack();await p.waitForSelector('#bord:not([hidden])');
    cle=false;await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
    await p.waitForSelector('#entree:not([hidden])');assert.match(await p.textContent('#refus'),/Clé refusée/);
    assert.deepEqual(b.erreurs.filter((x)=>!/403/.test(x)),[]);
  }finally{await b.fermer();}
});

/* Attaque rejouée : chaque champ rempli par un inconnu porte du code. */
test('administration : un nom piégé reste du texte, la clé ne sort pas',async()=>{
  const piege=(n)=>'<img src=x onerror="window.__vole=(window.__vole||\'\')+\''+n+'\'+sessionStorage.getItem(\'repere_admin\')">';
  const f=(genre,id)=>({id,genre,libelle:piege('lib'),nom:piege('nom'),categorie:piege('cat'),lieu_ref:piege('ref'),description:piege('desc'),motif:piege('mot'),
    lat:5.3+id/100,lng:-4,statut:'en_attente',cree_le:'2026-12-27T00:00:00Z',decide_le:'2026-12-27T00:00:00Z'});
  const b=await ouvrir({chemin:'admin/verifier.html',pret:()=>typeof L!=='undefined'&&document.getElementById('cle'),api:{
    '/propositions':()=>({propositions:[f('ajout',1),f('abus',2)]}),
    '/erreurs':()=>({erreurs:[{id:1,nombre:1,navigateur:piege('nav'),version:piege('v'),message:piege('msg'),source:piege('src'),pile:piege('pile'),moteur:piege('mo'),ecran:piege('ec')}]}),
    '/mesure':()=>({origines:{[piege('or')]:{visite:1}}}),'/mesure/reperes':()=>({total:1,reperes:[{quartier:piege('q')}]}),
    '/geocodes':()=>({geocodes:[{lat:5.3,lng:-4,quartier:piege('quartier')}]})}});
  try{
    const p=b.page;
    await p.fill('#cle',CLE);
    await p.click('#entrer');
    await p.waitForSelector('#p2');
    for(const id of ['#p1','#p2']){await p.click(id+' >> text=Voir sur la carte');await p.waitForTimeout(150);}
    assert.match(await p.textContent('.leaflet-tooltip'),/<img src=x/,'le nom se lit tel quel');
    for(const o of ['chiffres','erreurs']){await p.click('[data-statut="'+o+'"]');await p.waitForTimeout(400);}
    await p.click('[data-statut="chiffres"]');await p.waitForTimeout(400);
    await p.locator('#carte path.leaflet-interactive').first().hover({force:true});
    await p.waitForTimeout(300);
    assert.equal(await p.evaluate(()=>window.__vole),undefined);
    assert.equal(await p.locator('main img[src="x"]').count(),0);
    // Même si un texte passait un jour en HTML, le navigateur refuse de l'exécuter.
    await p.evaluate((h)=>{const d=document.createElement('div');d.innerHTML=h;document.body.append(d);},piege('csp'));
    await p.evaluate(()=>{const s=document.createElement('script');s.textContent='window.__vole="script"';document.body.append(s);});
    await p.waitForTimeout(300);
    assert.equal(await p.evaluate(()=>window.__vole),undefined);
    assert.equal(await p.evaluate(()=>fetch('https://exemple.test/').then(()=>'parti',()=>'bloqué')),'bloqué');
  }finally{await b.fermer();}
});

for(const page of ['verifier','tableau'])test('administration ('+page+') : code à 6 chiffres, session gardée à la place de la clé, fermeture sur le serveur',async()=>{
  const JETON='adm_'+'a'.repeat(64),vus=[],cles=new Set();let fermee=null;
  const garde=(rep)=>(req)=>{const k=req.headers()['x-admin-key'];cles.add(k);return k===JETON?rep:{__statut:403,detail:'x'};};
  const b=await ouvrir({chemin:'admin/'+page+'.html',pret:()=>!!document.getElementById('cle')&&typeof SessionAdmin!=='undefined',api:{
    '/admin/session':(req)=>{
      if(req.method()==='DELETE'){fermee=req.headers()['x-admin-key'];return {succes:true};}
      const d=JSON.parse(req.postData());vus.push(d.code);
      if(d.cle!==CLE)return {__statut:403,detail:'x'};
      if(!d.code)return {succes:false,code_requis:true};
      return d.code==='123456'?{succes:true,session:JETON,duree_s:28800}:{__statut:403,detail:'x'};},
    '/propositions':garde({propositions:[]}),'/erreurs':garde({erreurs:[]}),
    '/mesure/tableau':garde({}),'/mesure/reperes':garde({}),'/phrases':garde({phrases:[]})}});
  try{
    const p=b.page,erreur=page==='verifier'?'#erreurConnexion':'#refus',bouton=page==='verifier'?'#entrer':'#entree button';
    const cle=()=>p.evaluate(()=>sessionStorage.getItem('repere_admin'));
    await p.fill('#cle','mauvaise');await p.click(bouton);await p.waitForSelector(erreur+':not([hidden])');
    assert.equal(await p.isVisible('#code'),false);assert.equal(await cle(),null);
    await p.fill('#cle',CLE);await p.click(bouton);await p.waitForSelector('#code:visible');
    assert.equal(await cle(),null);
    await p.fill('#code','000000');await p.click(bouton);await p.waitForSelector(erreur+':not([hidden])');
    assert.equal(await cle(),null);
    await p.fill('#code','123456');await p.click(bouton);
    await p.waitForFunction(()=>!!sessionStorage.getItem('repere_admin'));
    assert.equal(await cle(),JETON);
    assert.equal(await p.inputValue('#cle'),'');
    await p.waitForTimeout(500);
    assert.deepEqual([...cles],[JETON],'la clé elle-même ne part jamais vers les autres routes');
    await p.evaluate((q)=>document.querySelector(q).click(),page==='verifier'?'#deconnexion':'#sortir');
    await p.waitForTimeout(300);
    assert.equal(fermee,JETON);assert.equal(await cle(),null);
  }finally{await b.fermer();}
});

for(const page of ['verifier','tableau'])test('administration ('+page+') : sans session du serveur, on n’entre pas et la clé ne part nulle part',async()=>{
  let parties=0;const compte=()=>{parties++;return {propositions:[],phrases:[]};};
  const b=await ouvrir({chemin:'admin/'+page+'.html',pret:()=>!!document.getElementById('cle')&&typeof SessionAdmin!=='undefined',api:{
    '/admin/session':{__statut:404,detail:'Not Found'},'/propositions':compte,'/mesure/tableau':compte,'/mesure/reperes':compte,'/phrases':compte}});
  try{
    const p=b.page,erreur=page==='verifier'?'#erreurConnexion':'#refus',bouton=page==='verifier'?'#entrer':'#entree button';
    await p.fill('#cle',CLE);await p.click(bouton);await p.waitForSelector(erreur+':not([hidden])');
    assert.equal(await p.evaluate(()=>sessionStorage.getItem('repere_admin')),null);
    assert.equal(parties,0);
  }finally{await b.fermer();}
});
