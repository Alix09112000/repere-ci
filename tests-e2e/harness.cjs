// Banc d'essai navigateur (FIA-03) : sert le site en local, ouvre Chromium
// avec Playwright, et remplace tout le réseau extérieur :
//   - unpkg.com          → fichiers identiques du paquet npm (les empreintes SRI passent) ;
//   - API Railway        → réponses simulées, déclarées par chaque test ;
//   - tuiles et le reste → réponse vide.
// Aucun test ne dépend donc d'Internet ni de l'état de la production.
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const playwright=require('playwright');
// NAVIGATEUR=webkit : moteur de Safari (iPhone). Défaut : Chromium.
const MOTEUR_NAV=process.env.NAVIGATEUR==='webkit'?'webkit':'chromium';

const RACINE=path.join(__dirname,'..');
const MODULES=process.env.REPERE_NODE_MODULES||path.join(RACINE,'node_modules');
const TYPES={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css',
  '.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.geojson':'application/json'};

function serveur(){
  return new Promise((ok)=>{
    const s=http.createServer((req,res)=>{
      const p=decodeURIComponent(new URL(req.url,'http://x').pathname);
      const f=path.join(RACINE,p==='/'?'index.html':p);
      if(!f.startsWith(RACINE)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){res.writeHead(404);return res.end();}
      res.writeHead(200,{'Content-Type':TYPES[path.extname(f)]||'application/octet-stream'});
      fs.createReadStream(f).pipe(res);
    });
    s.listen(0,'127.0.0.1',()=>ok(s));
  });
}

/* Vraie carte (facultatif) : REPERE_PMTILES=chemin/vers/ci.pmtiles. Les tuiles sont lues
   dans le fichier local, comme le ferait notre serveur : on voit exactement
   ce que voit l'utilisateur, sans dépendre d'Internet. */
let carteLocale=null;
function vraieCarte(){
  if(!process.env.REPERE_PMTILES) return null;
  if(!carteLocale){
    const {PMTiles}=require(process.env.REPERE_PMTILES_MODULE||'pmtiles');
    const fd=fs.openSync(process.env.REPERE_PMTILES,'r');
    carteLocale=new PMTiles({getKey:()=>process.env.REPERE_PMTILES,
      getBytes:async(o,l)=>{const b=Buffer.alloc(l);const n=fs.readSync(fd,b,0,l,o);return {data:b.buffer.slice(b.byteOffset,b.byteOffset+n)};}});
  }
  return carteLocale;
}

const API_PAR_DEFAUT={
  '/admin/session':(req)=>req.method()==='DELETE'?{succes:true}:JSON.parse(req.postData()).cle==='mauvaise'
    ?{__statut:403,detail:'x'}:{succes:true,session:'adm_'+'b'.repeat(64),duree_s:28800},
  '/signalements/stats':{},
  '/signalements/proches':{signalements:[]},
  '/lieux/proches':{lieux:[]},
  '/lieux':{lieux:[]},
  '/reverse':{quartier:'Bè',ville:'Lomé'},
};

/* ouvrir({api:{'/geocode/decoder/TG-LOM-BXKX83':{...}}, position:{latitude,longitude,accuracy}}) */
async function ouvrir(options={}){
  const srv=await serveur();
  const base='http://127.0.0.1:'+srv.address().port;
  const lancement={headless:true};
  if(process.env.CHROME_PATH&&MOTEUR_NAV==='chromium') lancement.executablePath=process.env.CHROME_PATH;
  const navigateur=await playwright[MOTEUR_NAV].launch(lancement);
  const contexte=await navigateur.newContext({
    serviceWorkers:'block', locale:'fr-FR',
    geolocation:options.position||{latitude:6.1319,longitude:1.2228,accuracy:8},
    permissions:options.gpsRefuse?[]:['geolocation'], userAgent:options.ua, viewport:options.viewport||{width:390,height:844},
    deviceScaleFactor:options.echelle||1});
  // iphone:true fait croire à l'appli installée depuis l'App Store.
  if(options.iphone) await contexte.addInitScript(()=>{window.Capacitor={getPlatform:()=>'ios',isNativePlatform:()=>true};});
  // Écran de bienvenue déjà vu, sauf pour les essais qui le demandent.
  if(!options.bienvenue) await contexte.addInitScript(()=>{try{if(!location.pathname.startsWith('/admin/'))localStorage.setItem('rc_bienvenue','1');}catch(e){}});
  const appels=[];
  const erreurs=[];
  const exterieurs=[];
  await contexte.route('**/*',async(route)=>{
    const u=new URL(route.request().url());
    // fichiers:{'/version.json':'…'} remplace un fichier du site (ex. version en ligne plus récente).
    if(u.origin===base&&options.fichiers&&options.fichiers[u.pathname]!==undefined){
      const v=options.fichiers[u.pathname];
      return route.fulfill({status:200,headers:{'Content-Type':TYPES[path.extname(u.pathname)]||'text/plain'},
        body:typeof v==='function'?v():v});
    }
    if(u.origin===base) return route.continue();
    if(u.hostname==='unpkg.com'){
      const m=u.pathname.match(/^\/((?:@[^/]+\/)?[^@/]+)@[^/]+\/(.+)$/);
      const f=m&&path.join(MODULES,m[1],m[2]);
      if(f&&fs.existsSync(f)) return route.fulfill({status:200,body:fs.readFileSync(f),
        headers:{'Content-Type':TYPES[path.extname(f)]||'text/plain','Access-Control-Allow-Origin':'*'}});
      return route.fulfill({status:404,body:''});
    }
    if(/railway\.app$/.test(u.hostname)&&!u.hostname.startsWith('tuiles-')&&!u.hostname.startsWith('valhalla-')){
      const req=route.request();
      const entete={'Content-Type':'application/json','Access-Control-Allow-Origin':'*',
        'Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'};
      if(req.method()==='OPTIONS') return route.fulfill({status:204,headers:entete});
      appels.push({methode:req.method(),chemin:u.pathname,requete:u.search,corps:req.postData(),entetes:req.headers()});
      const table=Object.assign({},API_PAR_DEFAUT,options.api||{});
      let rep=table[u.pathname];
      if(typeof rep==='function') rep=rep(req,u);
      if(rep===undefined) rep={};
      // __attente : réponse lente, en millisecondes.
      if(rep&&rep.__attente) await new Promise((ok)=>setTimeout(ok,rep.__attente));
      if(rep&&rep.__coupe) return route.abort('internetdisconnected');
      const statut=rep&&rep.__statut||200;
      return route.fulfill({status:statut,headers:entete,body:JSON.stringify(rep)});
    }
    // options.valhalla(service, corps) : réponse calculée (matrice, trajets successifs) ; {__statut} pour une erreur.
    if(u.hostname==='valhalla-2-production.up.railway.app'&&options.valhalla){
      const rep=options.valhalla(u.pathname,JSON.parse(u.searchParams.get('json')));
      return route.fulfill({status:rep.__statut||200,headers:{'Content-Type':'application/json','Access-Control-Allow-Origin':'*'},body:JSON.stringify(rep)});
    }
    if((u.hostname==='valhalla1.openstreetmap.de'||u.hostname==='valhalla-2-production.up.railway.app')&&options.route){
      return route.fulfill({status:200,headers:{'Content-Type':'application/json','Access-Control-Allow-Origin':'*'},
        body:JSON.stringify(options.route)});
    }
    if(u.hostname==='tiles.openfreemap.org'&&u.pathname.startsWith('/styles/')){
      // Style minimal : un fond uni, sans source ni tuile à télécharger.
      return route.fulfill({status:200,headers:{'Content-Type':'application/json','Access-Control-Allow-Origin':'*'},
        body:JSON.stringify({version:8,name:'test',sources:{},
          layers:[{id:'fond',type:'background',paint:{'background-color':'#e8f0ec'}}]})});
    }
    if(u.hostname==='tuiles-production.up.railway.app'&&options.tuiles!==false&&u.pathname==='/afrique-ouest.json'){
      const vc=vraieCarte();
      const couches=vc?((await vc.getMetadata()).vector_layers||[]):[];
      return route.fulfill({status:200,headers:{'Content-Type':'application/json','Access-Control-Allow-Origin':'*'},
        body:JSON.stringify({tilejson:'3.0.0',minzoom:0,maxzoom:15,bounds:[-25.42,4.22,16.03,27.34],
          tiles:['https://tuiles-production.up.railway.app/afrique-ouest/{z}/{x}/{y}.mvt'],vector_layers:couches})});
    }
    if(u.hostname==='tuiles-production.up.railway.app'&&options.tuiles!==false&&vraieCarte()&&u.pathname.endsWith('.mvt')){
      const m=u.pathname.match(/\/(\d+)\/(\d+)\/(\d+)\.mvt$/);
      // latenceTuiles : simule un réseau mobile lent (millisecondes par tuile).
      if(options.latenceTuiles) await new Promise((ok)=>setTimeout(ok,options.latenceTuiles));
      const t=m&&await vraieCarte().getZxy(+m[1],+m[2],+m[3]);
      return route.fulfill({status:200,headers:{'Content-Type':'application/x-protobuf','Access-Control-Allow-Origin':'*'},
        body:t?Buffer.from(t.data):Buffer.alloc(0)});
    }
    exterieurs.push(u.hostname+u.pathname);
    if(u.hostname==='tuiles-production.up.railway.app'&&options.tuiles!==false&&u.pathname.endsWith('.mvt')){
      // Tuile vide mais valide (format MVT) : la carte reste sur notre fond.
      return route.fulfill({status:200,headers:{'Content-Type':'application/x-protobuf','Access-Control-Allow-Origin':'*'},body:Buffer.alloc(0)});
    }
    return route.fulfill({status:204,body:''});
  });
  const page=await contexte.newPage();
  /* Safari signale comme erreur chaque requête coupée par un changement de page.
     On n'écarte ces messages précis que pendant un changement de page (reload, goto, lien touché). */
  let navigations=0;
  for(const nom of ['reload','goto']){
    const origine=page[nom].bind(page);
    page[nom]=async(...x)=>{navigations++;try{return await origine(...x);}finally{setTimeout(()=>navigations--,300);}};
  }
  page.on('request',(r)=>{
    if(!r.isNavigationRequest()||r.frame()!==page.mainFrame()) return;
    navigations++;setTimeout(()=>navigations--,1500);
  });
  page.on('pageerror',(e)=>{
    // Rechargement pendant qu'un fichier ou un ouvrier de la carte (blob) arrive : Safari l'annonce ainsi.
    if(navigations&&/^(\w*Error: )?(Fetch API cannot load .*|Cannot load blob: ?\S+) due to access control checks\.$/.test(String(e))) return;
    if(navigations&&/^(\w*Error: )?Cache API operation failed: Context is stopped$/.test(String(e))) return;
    erreurs.push(String(e));
  });
  // MOTEUR=maplibre : toute la suite rejoue avec le moteur MapLibre.
  const chemin=options.chemin||'index.html';
  const moteur=options.moteur||process.env.MOTEUR;
  // Le réglage se place avant le « # » : après, il ferait partie des données de la page.
  const [avantDiese,...apresDiese]=chemin.split('#');
  await page.goto(base+'/'+avantDiese+(moteur?(avantDiese.includes('?')?'&':'?')+'moteur='+moteur:'')+(apresDiese.length?'#'+apresDiese.join('#'):''));
  // options.pret : autre page que l'appli (ex. admin), avec sa propre condition.
  // En cas d'échec ici, le navigateur est fermé : sinon toute la suite resterait bloquée.
  try{
    if(options.pret) await page.waitForFunction(options.pret);
    else await page.waitForFunction(()=>typeof L!=='undefined'&&document.querySelector('#map .leaflet-pane, #map canvas.maplibregl-canvas'));
  }catch(e){await navigateur.close();srv.close();throw e;}
  return {page,appels,erreurs,exterieurs,async fermer(){await navigateur.close();srv.close();}};
}

module.exports={ouvrir};
