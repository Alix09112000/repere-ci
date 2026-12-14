// Une seule version partout : sinon l'appli se croit à jour alors qu'elle ne l'est pas.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const R=path.join(__dirname,'..');
const lire=(f)=>fs.readFileSync(path.join(R,f),'utf8');
const V=JSON.parse(lire('version.json')).version;

test('version.js, version.json et le cache du service worker concordent',()=>{
  assert.match(V,/^\d+$/);
  assert.match(lire('version.js'),new RegExp("window\\.REPERE_VERSION = '"+V+"';"));
  assert.match(lire('sw.js'),new RegExp("const CACHE = 'repere-ci-coque-v"+V+"';"));
});
test('chaque script et feuille de style locaux portent ?v= de la version',()=>{
  for(const page of fs.readdirSync(R).filter((f)=>f.endsWith('.html'))){
    const refs=[...lire(page).matchAll(/(?:src|href)="((?:repere[\w-]*|version)\.(?:js|css)[^"]*)"/g)].map((m)=>m[1]);
    for(const r of refs) assert.equal(r.split('?v=')[1],V,page+' : '+r);
  }
});
test('version.js est chargé avant tout le reste dans index.html et gardé hors ligne',()=>{
  const html=lire('index.html');
  assert.ok(html.indexOf('src="version.js')<html.indexOf('src="repere-icones.js'));
  assert.match(lire('sw.js'),/'\.\/version\.js'/);
  assert.doesNotMatch(lire('sw.js'),/'\.\/version\.json'/);
});
