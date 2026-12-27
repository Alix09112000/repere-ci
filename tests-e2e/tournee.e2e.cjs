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

test('tournée : trajet absent ou détour absurde du calcul groupé, refait un par un',async()=>{
  const notes=[],v=valhalla(notes);
  // Le calcul groupé ne trouve pas « Près » depuis le dépôt, et fait un détour de 300 km vers « Nord ».
  const faux=(s,c)=>{const r=v(s,c);
    if(s==='/sources_to_targets'){r.sources_to_targets[0][2]={distance:null,time:null};r.sources_to_targets[2][1]={distance:300,time:36000};}
    else r.trip.summary={length:c.locations.slice(1).reduce((t,b,i)=>t+(Math.abs(b.lat-c.locations[i].lat)+Math.abs(b.lon-c.locations[i].lon))*110.6,0)};
    if(r.trip) r.trip.summary.time=r.trip.summary.length*120;
    return r;};
  const b=await ouvrir({chemin:lien(D),valhalla:faux,pret,viewport:{width:1280,height:760}});
  try{
    const p=b.page;
    await p.click('#calculer');
    await p.waitForSelector('#resultat:not([hidden])');
    assert.match(await p.textContent('#vMieux'),/^27 km/);
    assert.match(await p.textContent('#vListe'),/^38 km/);
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('tournée : vraiment aucune route, l’arrêt est nommé',async()=>{
  const v=valhalla([]);
  const b=await ouvrir({chemin:lien(D),pret,valhalla:(s,c)=>{
    if(s==='/route') return {__statut:400};
    const r=v(s,c);r.sources_to_targets.forEach((l,a)=>{if(a!==2)l[2]={distance:null,time:null};else l.forEach((x,k)=>{if(k!==2)l[k]={distance:null,time:null};});});return r;}});
  try{
    await b.page.click('#calculer');
    await b.page.waitForSelector('#erreur:not([hidden])');
    assert.match(await b.page.textContent('#erreur'),/vers Près/);
  }finally{await b.fermer();}
});

test('livreur : reçoit les arrêts dans l’ordre, se fait guider, coche, envoie le bilan ; l’avancement survit au rechargement',async()=>{
  const b=await ouvrir({chemin:lien(D),valhalla:valhalla([]),pret,viewport:{width:390,height:844}});
  try{
    const p=b.page;
    await p.click('#calculer');
    await p.waitForSelector('#resultat:not([hidden])');
    const ordre=await p.$$eval('#arrets button',(l)=>l.map((x)=>x.textContent));
    const wa=decodeURIComponent(await p.getAttribute('#envoyer','href')),url=wa.match(/https?:\S+livreur\.html#d=\S+/)[0];
    assert.equal(url,await p.getAttribute('#voir','href'));
    await p.goto(url);
    assert.deepEqual(await p.$$eval('#liste a',(l)=>l.map((x)=>x.firstChild.textContent)),ordre);
    assert.equal(await p.textContent('#pNom'),ordre[0]);
    assert.match(await p.textContent('#pRang'),/Arrêt 1 sur 3/);
    const vers=new URL(await p.getAttribute('#pAller','href'),url);
    assert.equal(vers.searchParams.get('mode'),'moto');
    assert.match(vers.searchParams.get('vers'),new RegExp('^5\\.\\d+,-4,'+ordre[0]+'$'));
    await p.click('#pLivre');
    assert.equal(await p.textContent('#pNom'),ordre[1]);
    await p.reload();
    assert.match(await p.textContent('#avance'),/1 sur 3 fait/);
    await p.click('#pAbsent');
    await p.click('#pLivre');
    assert.match(await p.textContent('#finiTexte'),/2 arrêts livrés, 1 client absent/);
    assert.match(decodeURIComponent(await p.getAttribute('#bilan','href')),new RegExp(ordre[1]+' : absent à '));
    await p.click('#liste li:nth-child(2) button');
    assert.equal(await p.textContent('#pNom'),ordre[1]);
    // Le bouton ouvre bien le trajet dans l'appli.
    await p.click('#pAller');
    await p.waitForFunction(()=>typeof derniereDestination!=='undefined'&&derniereDestination);
    await p.goto(url.split('#')[0]+'#d=abc');
    await p.waitForSelector('#vide:not([hidden])');
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});
