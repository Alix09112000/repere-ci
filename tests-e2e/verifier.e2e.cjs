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
