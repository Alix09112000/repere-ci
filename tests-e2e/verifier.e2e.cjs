/* Page de vérification des propositions (admin/verifier.html). */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {ouvrir}=require('./harness.cjs');

const CLE='bonne-cle-admin-0123456789';
function api(decisions){
  const file=[
    {id:1,genre:'ajout',libelle:'Lieu à ajouter',nom:'Boutique Awa',categorie:'commerce',lat:6.133,lng:1.224,
     description:'Portail bleu',statut:'en_attente',cree_le:'2026-12-14T10:00:00'},
    {id:2,genre:'ferme',libelle:'Fermé définitivement',nom:'Maquis X',lieu_ref:'lieu:Maquis X@6.13000,1.22000',
     lat:6.13,lng:1.22,statut:'en_attente',cree_le:'2026-12-14T11:00:00'}];
  const refuse=()=>({__statut:403,detail:'Clé d’administration invalide.'});
  return {
    '/propositions':(req)=>req.headers()['x-admin-key']!==CLE?refuse():{propositions:file.filter(p=>!decisions.some(d=>d.id===p.id))},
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
    assert.match(await p.textContent('#erreurConnexion'),/Clé refusée/);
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
