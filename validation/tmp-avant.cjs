const fs=require('fs');const src=fs.readFileSync('repere-api.js','utf8');
const base=(src.match(/https:\/\/[a-z0-9.-]*railway[a-z0-9.-]*/)||[])[0];const cle=(src.match(/CLE[A-Z_]*\s*[=:]\s*'([^']+)'/)||[])[1];
(async()=>{const g=async(p)=>{const t=Date.now();const r=await fetch(base+p,{headers:{'X-API-Key':cle,Origin:'https://reperemaps.com'}});return [r.status,await r.json(),Date.now()-t];};
console.log('LL base',!!base,'cle',!!cle);
for(const q of ['marché de Treichville','marché de Treich','aéroport','tribunal de première instance','ecole methodiste','cocody hotel belle cote','mosque','marché d\'Adjamé','plateau','cocody','houphouet']){const [s,j,ms]=await g('/lieux?q='+encodeURIComponent(q)+'&lat=5.33&lng=-4.02&limite=10');console.log('LL',q,s,ms+'ms',JSON.stringify((j.lieux||[]).map(l=>l.nom+' ['+l.categorie+' '+Math.round((l.distance_m||0)/1000)+'km]')));}
})();
