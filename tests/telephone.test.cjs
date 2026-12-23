const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path');
const s=fs.readFileSync(path.join(__dirname,'..','repere-api.js'),'utf8');
const T=new Function(s.slice(s.indexOf('const Telephone = {'),s.indexOf('const MotDePasse = {'))+';return Telephone;')();
test('téléphone : les 16 pays, la diaspora, et le numéro tapé en entier',()=>{
  for(const [i,x,r] of [['225','07 00 00 00 01','+2250700000001'],['228','90 12 34 56','+22890123456'],['221','77 123 45 67','+221771234567'],
    ['233','024 123 4567','+233241234567'],['33','06 12 34 56 78','+33612345678'],['1','(514) 555-0142','+15145550142'],['225','+228 90 12 34 56','+22890123456'],
    ['225','00221 771234567','+221771234567'],['228','228 90 12 34 56','+22890123456'],['','+81 90 1234 5678','+819012345678']]) assert.equal(T.normaliser(i,x),r,x);
  for(const [i,x] of [['225','07 00'],['228','90 12 34 5'],['','90123456'],['225',''],['225','abc'],['221','+221 77']]) assert.equal(T.normaliser(i,x),null,x);
});
test('téléphone : pays proposé selon le fuseau ; 16 pays couverts présents',()=>{
  assert.equal(T.indicatifProbable('Africa/Lome'),'228');assert.equal(T.indicatifProbable('Africa/Abidjan'),'225');assert.equal(T.indicatifProbable('Asia/Tokyo'),'225');
  for(const c of ['225','229','226','238','220','233','224','245','231','223','222','227','234','221','232','228']) assert.ok(T.PAYS.some((p)=>p[1]===c),c);
});
