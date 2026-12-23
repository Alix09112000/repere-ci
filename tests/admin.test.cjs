const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path');
test('administration : pages non référencées, aucune clé privée écrite dedans, clé jamais mise dans localStorage',()=>{
  for(const f of ['verifier.html','tableau.html']){
    const s=fs.readFileSync(path.join(__dirname,'..','admin',f),'utf8');
    assert.match(s,/noindex/,f);assert.doesNotMatch(s,/gd_[0-9a-f]{20}|re_[A-Za-z0-9]{16}|localStorage/,f);
  }
});
