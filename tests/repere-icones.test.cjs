// Pictogrammes : plus d'émojis dans l'interface, un seul jeu SVG (Lucide).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const Icones=require('../repere-icones.js');
const racine=path.join(__dirname,'..');
const EMOJI=/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

test('aucun émoji dans les écrans et les scripts de l’interface',()=>{
  for(const f of ['index.html','repere-app.js','repere-poi.js','repere-west-africa.js','repere-satellite.js']){
    const lignes=fs.readFileSync(path.join(racine,f),'utf8').split('\n')
      .map((l,i)=>[i+1,l]).filter(([,l])=>EMOJI.test(l)&&!/^\s*(\/\/|\/\*|\*)/.test(l));
    assert.deepEqual(lignes,[],f);
  }
});

test('chaque catégorie de lieu a un pictogramme existant',()=>{
  const src=fs.readFileSync(path.join(racine,'repere-poi.js'),'utf8');
  const noms=[...src.matchAll(/icone: '([a-z0-9-]+)'/g)].map(m=>m[1]);
  assert.ok(noms.length>=9);
  for(const n of noms) assert.ok(Icones.svg(n).startsWith('<svg'),n);
});

test('chaque data-icone de la page existe',()=>{
  const html=fs.readFileSync(path.join(racine,'index.html'),'utf8');
  for(const m of html.matchAll(/data-icone="([a-z0-9-]+)"/g)) assert.ok(Icones.svg(m[1]),m[1]);
  assert.equal(Icones.svg('inconnu'),'');
});
