const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const html=fs.readFileSync(path.join(__dirname,'..','installer.html'),'utf8');
const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
function jouer(ua,recherche='',points=0){
  const e={};const el=(n)=>e[n]=e[n]||{hidden:!/^(store|play|etapes)$/.test(n),href:'',textContent:''};
  const site=[{href:''}];
  vm.runInNewContext(script,{navigator:{userAgent:ua,maxTouchPoints:points},location:{search:recherche,hostname:'localhost'},URLSearchParams,localStorage:{getItem(){},setItem(){}},
    document:{getElementById:el,querySelector:(s)=>el(s),querySelectorAll:()=>[...site,el('play')]}});
  return {vu:['iphone','android','autre'].filter((k)=>e[k]&&!e[k].hidden),site:site[0].href};
}
test('page des codes QR : la bonne réponse pour chaque appareil, et l’origine suit',()=>{
  assert.deepEqual(jouer('Mozilla (iPhone; CPU iPhone OS 18)').vu,['iphone']);
  assert.deepEqual(jouer('Mozilla (Macintosh)','',5).vu,['iphone'],'iPad récent');
  assert.deepEqual(jouer('Mozilla (Linux; Android 14) Chrome').vu,['android']);
  assert.deepEqual(jouer('Mozilla (Windows NT 10.0)').vu,['autre']);
  assert.equal(jouer('Windows').site,'./?de=qr');
  assert.equal(jouer('Windows','?de=<b>Maquis').site,'./?de=bmaquis');
});
