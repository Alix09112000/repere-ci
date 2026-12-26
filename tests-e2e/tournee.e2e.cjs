/* Page de tournée (tournee.html) : ordre calculé, arrêt placé à la main, panne du serveur. Réseau simulé. */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {ouvrir}=require('./harness.cjs');

const lien=(d)=>'tournee.html#d='+Buffer.from(JSON.stringify(d)).toString('base64url');
const pret=()=>document.body.dataset.pret==='1';
// Routes en angle droit, 30 km/h ; appels notés.
function valhalla(notes){
  const km=(a,b)=>(Math.abs(a.lat-b.lat)+Math.abs(a.lon-b.lon))*110.6;
  const coder=(pts)=>{let la=0,lo=0,t='';const n=(v)=>{v=v<0?~(v<<1):v<<1;let s='';while(v>=32){s+=String.fromCharCode((32|(v&31))+63);v>>=5;}return s+String.fromCharCode(v+63);};
    for(const [x,y] of pts){const a=Math.round(y*1e6),b=Math.round(x*1e6);t+=n(a-la)+n(b-lo);la=a;lo=b;}return t;};
  return (service,c)=>{
    notes.push([service,c.costing]);
    if(service==='/sources_to_targets') return {sources_to_targets:c.sources.map((a)=>c.targets.map((b)=>({distance:km(a,b),time:km(a,b)*120})))};
    return {trip:{legs:c.locations.slice(1).map((b,i)=>{const a=c.locations[i];return {shape:coder([[a.lon,a.lat],[b.lon,a.lat],[b.lon,b.lat]]),summary:{}};})}};
  };
}
const D={t:'La tournée test',d:['Dépôt',5.30,-4.00],s:[['Nord','Abobo',5.42,-4.00,1],['Près','Plateau',5.31,-4.00,0],['Milieu','Adjamé',5.36,-4.00,1]],a:['Est']};

test('tournée : meilleur ordre, puis un arrêt placé sur la carte relance le calcul',async()=>{
  const notes=[];
  const b=await ouvrir({chemin:lien(D),valhalla:valhalla(notes),pret,viewport:{width:1280,height:760}});
  try{
    const p=b.page;
    assert.equal(await p.textContent('#titre'),'La tournée test');
    assert.match(await p.textContent('#arrets'),/Près[\s\S]*position à préciser/);
    await p.click('#calculer');
    await p.waitForSelector('#resultat:not([hidden])');
    const noms=await p.$$eval('#arrets button',(l)=>l.map((x)=>x.textContent));
    // Aller et retour sur une ligne : le tour ne fait jamais plus que deux fois la distance au plus loin.
    assert.deepEqual([...noms].sort(),['Milieu','Nord','Près']);
    assert.match(await p.textContent('#vMieux'),/^27 km/);
    assert.match(await p.textContent('#vListe'),/^38 km/);
    assert.equal(notes[0][1],'motorcycle');
    const wa=decodeURIComponent(await p.getAttribute('#envoyer','href'));
    assert.match(wa,/1\. [\s\S]*3\. [\s\S]*#d=/);
    await p.click('#listeManquants button');
    assert.match(await p.textContent('#consigne'),/placer Est/);
    await p.mouse.click(1100,300);
    await p.waitForFunction(()=>document.querySelectorAll('#arrets li time').length===4&&document.querySelector('#arrets li time').textContent);
    assert.equal(await p.isHidden('#manquants'),true);
    const n=notes.length;
    await p.click('[data-mode=auto]');
    await p.waitForFunction(()=>document.querySelector('[data-mode=auto]').getAttribute('aria-pressed')==='true');
    await p.waitForTimeout(400);
    assert.ok(notes.slice(n).some((x)=>x[1]==='auto'));
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('tournée : serveur en panne, message clair ; texte de l’adresse jamais interprété',async()=>{
  const d=JSON.parse(JSON.stringify(D));d.t='<img src=x onerror=window.pirate=1>';d.s[0][0]='<b>Nord</b>';
  const b=await ouvrir({chemin:lien(d),valhalla:()=>({__statut:500}),pret});
  try{
    const p=b.page;
    assert.equal(await p.textContent('#titre'),d.t);
    await p.click('#calculer');
    await p.waitForSelector('#erreur:not([hidden])');
    assert.match(await p.textContent('#erreur'),/réessayez/);
    assert.equal(await p.isEnabled('#calculer'),true);
    assert.equal(await p.evaluate(()=>window.pirate),undefined);
    assert.equal(await p.$('#arrets li b b'),null);
  }finally{await b.fermer();}
});
