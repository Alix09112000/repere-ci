// Audit du 25/11/2026 : aucune donnée de l'API ou saisie utilisateur ne doit
// être assemblée en HTML sans échappement (risque de XSS stockée via les
// commentaires de signalement, visibles par tous les usagers).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const app=fs.readFileSync(path.join(__dirname,'..','repere-app.js'),'utf8');

function chargerEchapper(){
  const m=app.match(/function echapper\(v\) \{[\s\S]*?\n\}/);
  assert.ok(m,'la fonction echapper() doit exister dans repere-app.js');
  return new Function(m[0]+'; return echapper;')();
}

test('echapper() neutralise les caractères HTML',()=>{
  const echapper=chargerEchapper();
  assert.equal(echapper('<img src=x onerror=alert(1)>'),'&lt;img src=x onerror=alert(1)&gt;');
  assert.equal(echapper('"\'&'),'&quot;&#39;&amp;');
  assert.equal(echapper(null),'');
  assert.equal(echapper(12),'12');
});

test('les champs API et utilisateur ne sont jamais concaténés bruts dans du HTML',()=>{
  const champs=['a.libelle','a.commentaire','x.nom','x.geocode','x.canal','x.phrase'];
  for(const champ of champs){
    const brut=new RegExp("\\+ \\(?"+champ.replace('.','\\.')+"(?![\\w.])(?! \\?)");
    const lignes=app.split('\n').filter(l=>brut.test(l) && !l.includes('textContent'));
    assert.deepEqual(lignes,[],champ+' doit passer par echapper()');
  }
});

test('les identifiants injectés dans un attribut onclick sont convertis en nombre',()=>{
  assert.doesNotMatch(app,/Alerte\(' \+ a\.id \+/);
  assert.match(app,/confirmerAlerte\(' \+ Number\(a\.id\) \+/);
});
