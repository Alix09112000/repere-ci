// Le vrai service worker, dans un vrai navigateur : installation, coupure du réseau,
// redémarrage de l'appli, puis mise à jour. Les autres essais le bloquent (harness.cjs).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const playwright=require('playwright');
const RACINE=path.join(__dirname,'..');
const TYPES={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png'};
const sauter=process.env.NAVIGATEUR==='webkit'?'service worker essayé sur Chromium seulement':false;

async function ouvrir(remplace={}){
  const srv=http.createServer((req,res)=>{
    const p=decodeURIComponent(new URL(req.url,'http://x').pathname),nom=p==='/'?'/index.html':p,f=path.join(RACINE,nom);
    if(!f.startsWith(RACINE)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){res.writeHead(404);return res.end();}
    let corps=fs.readFileSync(f);
    if(remplace[nom]) corps=Buffer.from(remplace[nom](corps.toString()));
    const marque='"'+require('node:crypto').createHash('md5').update(corps).digest('hex')+'"';
    // Comme GitHub Pages : dix minutes de cache dans le navigateur, avec une empreinte.
    const e={'Content-Type':TYPES[path.extname(f)]||'application/octet-stream','Cache-Control':'max-age=600',ETag:marque};
    if(req.headers['if-none-match']===marque){res.writeHead(304,e);return res.end();}
    res.writeHead(200,e);res.end(corps);
  });
  await new Promise((ok)=>srv.listen(0,'127.0.0.1',ok));
  const n=await playwright.chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined,
    args:['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});      // rien ne sort : ni API, ni tuiles
  const c=await n.newContext({locale:'fr-FR',viewport:{width:390,height:844}}),page=await c.newPage(),erreurs=[];
  page.on('pageerror',(e)=>erreurs.push(String(e)));
  const base='http://127.0.0.1:'+srv.address().port;
  await page.goto(base+'/');
  await page.evaluate(async()=>{await navigator.serviceWorker.ready;});
  return {page,contexte:c,erreurs,base,remplace,async couper(){await c.setOffline(true);await new Promise((ok)=>{srv.closeAllConnections();srv.close(ok);});},
    async fermer(){await n.close();srv.closeAllConnections();srv.close();}};
}
const liste=()=>[...fs.readFileSync(path.join(RACINE,'sw.js'),'utf8').matchAll(/^ {2}'\.\/([^']*)',/gm)].map((m)=>m[1]);

test('hors ligne : l’appli redémarre sans réseau, tous ses fichiers sont gardés, rien de l’API',{skip:sauter},async()=>{
  const b=await ouvrir();
  try{
    const p=b.page,version=JSON.parse(fs.readFileSync(path.join(RACINE,'version.json'))).version;
    const gardes=await p.evaluate(async()=>{const o={};for(const k of await caches.keys())o[k]=(await (await caches.open(k)).keys()).map((r)=>r.url);return o;});
    const coque=gardes['repere-ci-coque-v'+version];
    assert.ok(coque,'cache de cette version');
    for(const f of liste()) assert.ok(coque.includes(b.base+'/'+f),'manque : '+f);
    assert.ok(coque.every((u)=>u.startsWith(b.base+'/')),'aucune réponse de l’API ni d’un autre site');
    await b.couper();
    await p.goto(b.base+'/');
    await p.waitForFunction(()=>typeof MonRepere!=='undefined'&&typeof Pays!=='undefined'&&typeof Nouveaux!=='undefined');
    assert.equal(await p.evaluate(()=>window.REPERE_VERSION),version);
    // Les couleurs du pays marchent aussi sans réseau.
    await p.evaluate(()=>Pays.situer(6.1319,1.2228));
    await p.waitForFunction(()=>document.documentElement.dataset.pays==='TG');
    // Une page partagée s'ouvre ; une adresse inconnue ramène à l'appli ou échoue sans casser.
    await p.goto(b.base+'/confidentialite.html');
    assert.match(await p.textContent('h1'),/onfidentialit/);
    assert.deepEqual(b.erreurs,[]);
  }finally{await b.fermer();}
});

test('mise à jour : la nouvelle version ne garde pas les fichiers de l’ancienne',{skip:sauter},async()=>{
  const b=await ouvrir();
  try{
    const p=b.page,v=JSON.parse(fs.readFileSync(path.join(RACINE,'version.json'))).version;
    // Mise en ligne juste après une visite : le navigateur a encore l'ancien fichier en mémoire (dix minutes).
    await p.evaluate(()=>fetch('repere-pays.js').then((r)=>r.text()));
    b.remplace['/repere-pays.js']=(s)=>s+'\n/* NOUVEAU */\n';
    b.remplace['/sw.js']=(s)=>s.replace('coque-v'+v,'coque-v9999');
    await p.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistration();await r.update();});
    // L'activation efface l'ancien cache : quand il n'en reste qu'un, le nouveau est complet.
    let noms=[];
    for(let i=0;i<100&&noms.join()!=='repere-ci-coque-v9999';i++){await p.waitForTimeout(200);noms=(await p.evaluate(()=>caches.keys())).filter((n)=>n.startsWith('repere-ci-coque-'));}
    assert.deepEqual(noms,['repere-ci-coque-v9999']);
    const t=await p.evaluate(async(u)=>(await (await caches.open('repere-ci-coque-v9999')).match(u)).text(),b.base+'/repere-pays.js');
    assert.ok(t.includes('NOUVEAU'),'l’ancien fichier est resté dans le nouveau cache');
  }finally{await b.fermer();}
});
