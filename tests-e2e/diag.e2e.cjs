const {test}=require('node:test');const {ouvrir}=require('./harness.cjs');
test('diag',async()=>{
  const b=await ouvrir();const p=b.page;
  await p.addInitScript(()=>{const h=JSON.parse(sessionStorage.getItem('d')||'[]');
    addEventListener('error',(e)=>{const t=e.target;h.push([Math.round(performance.now()),e.constructor.name,t&&t.tagName||'window',t&&(t.src||t.href)||e.message,document.readyState]);sessionStorage.setItem('d',JSON.stringify(h));},true);});
  p.on('requestfailed',(r)=>console.log('ECHEC',r.url(),r.failure()&&r.failure().errorText));
  for(let i=0;i<4;i++){await p.reload();await p.waitForTimeout(3500);console.log('TOUR',i,p.url(),await p.evaluate(()=>[window.REPERE_INCOMPLET,sessionStorage.getItem('repere-recharges'),sessionStorage.getItem('d')].join(' | ')));}
  await b.fermer();
});
