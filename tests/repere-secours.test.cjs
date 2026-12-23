const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
test('garde-fou de chargement : même texte dans les trois pages, avant tout autre fichier',()=>{
  const blocs=['index.html','lieu.html','suivi.html'].map((f)=>{
    const t=fs.readFileSync(path.join(__dirname,'..',f),'utf8');
    const m=t.match(/<script>\/\* Garde-fou[\s\S]*?<\/script>/);
    assert.ok(m,f);
    assert.ok(!/<(script|link)[^>]+(src|rel="stylesheet")/.test(t.slice(0,m.index)),f+' : un fichier est chargé avant');
    return m[0];
  });
  assert.equal(new Set(blocs).size,1);
});
