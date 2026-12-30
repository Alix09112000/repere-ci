/* Script à part, pas dans la page : la règle CSP de la page n'autorise que les
   fichiers du site, donc un code glissé dans un nom de lieu ne peut pas s'exécuter. */
'use strict';
// Jamais dans le cadre d'un autre site (clic piégé).
if (window.top !== window.self) { document.documentElement.hidden = true; throw new Error('Page ouverte dans un cadre'); }
{
const API='https://api-production-0a0674ae.up.railway.app',PUB='rc_pub_SY5jcNHPayDaZhaPEIsVUpJJBfG098Qd',CADENCE=20000;
const $=(i)=>document.getElementById(i),N=(n)=>n==null?'?':Number(n).toLocaleString('fr-FR');
const el=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e;};
const ORIGINES={direct:'Lien normal',whatsapp:'WhatsApp',instagram:'Instagram',tiktok:'TikTok',x:'X',linkedin:'LinkedIn',facebook:'Facebook',android:'Appli Android',decouvrir:'Page animée',qr:'Code QR',statut:'Statuts',france:'France',groupes:'Groupes',reseaupodcast:'Le Réseau Podcast',ghotica:'Ghotica',jumia:'Jumia',kal:'KAL',autre:'Autres'};
let jours=7,vu=0,enCours=false;
const lire=()=>{try{return sessionStorage.getItem('repere_admin')||'';}catch(e){return lire.m||'';}};
const garder=(v)=>{lire.m=v;try{v?sessionStorage.setItem('repere_admin',v):sessionStorage.removeItem('repere_admin');}catch(e){}};
const appel=async(c)=>{const r=await fetch(API+c,{cache:'no-store',headers:{'X-API-Key':PUB,'X-Admin-Key':lire()}});if(!r.ok)throw Object.assign(new Error('Erreur '+r.status),{statut:r.status});return r.json();};
const jourLong=(j)=>new Date(j+'T12:00').toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long'}),jourCourt=(j)=>new Date(j+'T12:00').toLocaleDateString('fr-FR',{day:'numeric',month:'short'});
const somme=(s,k)=>s.reduce((a,x)=>a+x[k],0),plur=(n,m)=>N(n)+' '+m+(n>1?'s':'');

function graphe(id,titre,k,mot,s,sous){
  const max=Math.max(1,...s.map((x)=>x[k])),b=$(id),t=el('div','tete');t.append(el('h2','',titre),el('b','',N(somme(s,k))));
  const g=el('div','graphe');g.setAttribute('role','group');g.setAttribute('aria-label',titre+', jour par jour');
  let bulle=null;const cacher=()=>{bulle&&bulle.remove();bulle=null;};
  s.forEach((x,i)=>{const j=el('div','jour'),h=el('i');h.style.height=x[k]?Math.max(3,x[k]/max*100)+'%':'0';j.tabIndex=0;j.setAttribute('aria-label',jourLong(x.jour)+' : '+plur(x[k],mot));j.append(h);
    const montrer=()=>{cacher();bulle=el('div','bulle');bulle.append(el('b','',N(x[k])),document.createTextNode(jourCourt(x.jour)));g.append(bulle);const w=g.clientWidth,c=(i+.5)/s.length*w,m=bulle.offsetWidth/2;bulle.style.left=Math.max(m,Math.min(w-m,c))+'px';};
    j.addEventListener('pointerenter',montrer);j.addEventListener('focus',montrer);j.addEventListener('pointerleave',cacher);j.addEventListener('blur',cacher);g.append(j);});
  const a=el('div','axe');a.append(el('span','',jourCourt(s[0].jour)),el('span','','Plus haut : '+N(max===1&&!somme(s,k)?0:max)),el('span','','aujourd’hui'));
  b.replaceChildren(t,el('p','sous',sous),g,a);
}
function rang(nom,n,max,plus){const r=el('div','rang'),d=el('div'),v=el('span','',N(n));if(plus){v.append(' ',el('em','',plus));}d.append(el('span','',nom),v);const p=el('p'),i=el('i');i.style.width=(max?n/max*100:0)+'%';p.append(i);r.append(d,p);return r;}
function tableau(tetes,lignes,c){const t=el('table',c),h=el('tr');tetes.forEach((x)=>h.append(el('th','',x)));t.append(h);lignes.forEach((l)=>{const r=el('tr');l.forEach((x)=>r.append(el('td','',x)));t.append(r);});return t;}

function dessiner(d,r){
  const s=d.jours,T=d.totaux,auj=s[s.length-1],hier=s[s.length-2]||{};
  const A=$('aujourdhui');A.replaceChildren(el('h2','','Aujourd’hui'));
  [['visites','visites'],['nouveaux','nouveaux'],['reperes','repères']].forEach(([k,m])=>{const c=el('div');c.append(el('b','',N(auj[k])),el('span','',m),el('small','','hier : '+N(hier[k])));A.append(c);});
  graphe('gVisites','Visites','visites','visite',s,'Une par personne et par jour');
  graphe('gReperes','Repères créés','reperes','repère',s,N(T.reperes)+' depuis le début, dont '+N(T.reperes_photo)+' avec photo');
  // Le parcours ne compare que les jours où tout était compté.
  const m=s.filter((x)=>!d.mesure_depuis||x.jour>=d.mesure_depuis),v=somme(m,'visites'),rp=somme(m,'reperes'),pa=somme(m,'partages'),db=Object.values(d.origines).reduce((n,x)=>n+(x.debut||0),0),pc=(n)=>v?'('+(n/v*100).toLocaleString('fr-FR',{maximumFractionDigits:1})+' %)':'';
  $('parcours').replaceChildren(el('h2','','De la visite au lien envoyé'),el('p','sous','Sur 100 visites, combien créent un repère'),rang('Visites',v,v),rang('Créations commencées',db,Math.max(v,db),'(dès le 24 déc.)'),rang('Repères créés',rp,Math.max(v,rp),pc(rp)),rang('Liens envoyés',pa,Math.max(v,pa),pc(pa)));
  const O=Object.entries(d.origines).map(([k,x])=>[ORIGINES[k]||k,x.visite||0,x.repere||0,x.page||0]).sort((a,b)=>b[1]-a[1]||b[3]-a[3]||b[2]-a[2]),mo=Math.max(1,...O.map((x)=>x[1]));
  $('origines').replaceChildren(el('h2','','D’où viennent les gens'),el('p','sous','Visites de l’appli, page animée et repères'),...(O.length?O.slice(0,8).map((x)=>rang(x[0],x[1],mo,[x[3]&&'· page vue '+N(x[3])+' fois',x[2]&&'· '+plur(x[2],'repère')].filter(Boolean).join(' '))):[el('p','note','Aucune visite sur la période.')]));
  $('petits').replaceChildren(...[...(T.inst_android==null?[]:[[T.inst_android,'installées sur Android','depuis l’écran d’accueil'],[T.inst_ios,'installées sur iPhone','hors App Store'],[T.inst_ordi,'installées sur ordinateur','depuis le navigateur']]),[T.pages,'vues de Découvrir','la page animée'],[T.comptes,'comptes confirmés',N(T.comptes_attente)+' en attente'],[T.entreprises,'comptes API',plur(T.appels_api||0,'appel')+' ce mois'],[T.propositions,'lieux proposés','à vérifier ›','verifier.html'],[T.signalements,T.signalements>1?'signalements':'signalement','sur 7 jours'],[T.erreurs,'pannes notées','voir la liste ›','verifier.html#erreurs']].map(([n,a,b,vers])=>{const c=el(vers?'a':'div','c');if(vers)c.href=vers;c.append(el('b','',N(n)),el('span','',a),el('small','',b));return c;}));
  $('nbRep').textContent=N(r.total)+' au total';
  $('derniers').replaceChildren(tableau(['Quartier','Créé','Indices'],r.reperes.slice(0,12).map((x)=>[x.quartier||'Quartier inconnu',x.cree_le?new Date(x.cree_le).toLocaleString('fr-FR',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):'',[x.photo&&'photo',x.indication&&'indication',x.compte&&'compte',x.meme_appareil>1&&x.meme_appareil+' du même téléphone'].filter(Boolean).join(', ')||'position seule'])));
  $('table').replaceChildren(tableau(['Jour','Visites','Nouveaux','Repères','Liens'],[...s].reverse().map((x)=>[jourCourt(x.jour),N(x.visites),N(x.nouveaux),N(x.reperes),N(x.partages)]),'n'));
  $('depuis').textContent='Les visites sont comptées depuis le '+(d.mesure_depuis?jourLong(d.mesure_depuis):'début')+', les repères depuis le premier. Une journée commence à minuit, heure d’Abidjan.';
}
// Le point de départ : chaque page publique (à copier et partager) et chaque outil.
[['La carte','L’application','https://reperemaps.com',1],['La carte en 3D','Bâtiments en relief','https://reperemaps.com/?vue=3d',1],['Découvrir','La page animée, pour le marketing','https://reperemaps.com/decouvrir',1],['Parler','Récolter des phrases d’adresses','https://reperemaps.com/parler',1],['Entreprises','API, tarifs, documentation','https://developers.reperemaps.com',1],
['À vérifier','Lieux proposés, abus et pannes','verifier.html'],['Comptes entreprises','Clés et utilisation de l’API','https://developers.reperemaps.com/compte.html'],['Courriels','contact@reperemaps.com','https://mail.hostinger.com'],['Serveur','Railway','https://railway.com/project/2162bc92-cc78-4086-a458-ce0e85e630ff']].forEach(([n,t,u,c])=>{const d=el('div'),a=el('a','',n);a.href=u;if(u.startsWith('http')){a.target='_blank';a.rel='noopener';}a.append(el('small','',t));d.append(a);
if(c){const b=el('button','','Copier');b.type='button';b.setAttribute('aria-label','Copier le lien : '+n);b.addEventListener('click',()=>navigator.clipboard.writeText(u).then(()=>{b.textContent='Copié';setTimeout(()=>{b.textContent='Copier';},1500);}).catch(()=>{b.textContent=u;}));d.append(b);}$('liens').append(d);});
function fraicheur(){const a=vu?Math.round((Date.now()-vu)/1000):0;$('direct').lastElementChild.textContent=$('direct').classList.contains('panne')?'Connexion perdue':a<5?'En direct':'Il y a '+(a<60?a+' s':Math.round(a/60)+' min');}
const BUTS={proche:'près de moi',aller:'trajet',cherche:'lieu',aucun:'non compris'};
function phrases(ph){
  $('nbPhrases').textContent=ph?ph.total+' au total':'';
  if(!ph||!ph.phrases.length){$('phrases').replaceChildren(el('p','note',ph?'Aucune pour l’instant.':'Indisponible.'));return;}
  $('phrases').replaceChildren(tableau(['Phrase','Compris','Juste'],ph.phrases.map((x)=>[x.texte,BUTS[x.but]||x.but,x.juste===true?'oui':x.juste===false?'non':'?'])));
}
// Un texte qui commence par = + - @ serait lu par Excel comme une formule.
const cellule=(v)=>{v=v===null||v===undefined?'':String(v);if(/^[=+\-@\t]/.test(v))v="'"+v;return '"'+v.replace(/"/g,'""')+'"';};
$('csv').addEventListener('click',async()=>{const b=$('csv');b.disabled=true;
  try{const d=await appel('/phrases?limite=2000'),k=['jour','source','situation','texte','but','juste','resultats'];
    const u=URL.createObjectURL(new Blob(['\ufeff'+[k].concat(d.phrases.map((x)=>k.map((c)=>x[c]))).map((l)=>l.map(cellule).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'})),a=el('a');
    a.href=u;a.download='phrases-reperemaps.csv';a.click();setTimeout(()=>URL.revokeObjectURL(u),5000);
  }catch(e){b.textContent='Échec, réessaie';}b.disabled=false;});
async function charger(){
  if(enCours||!lire())return;enCours=true;const j=jours;
  try{const [d,r,ph]=await Promise.all([appel('/mesure/tableau?jours='+j),appel('/mesure/reperes?limite=12'),appel('/phrases?limite=20').catch(()=>null)]);
    if(j===jours){$('entree').hidden=true;$('bord').hidden=$('direct').hidden=false;const f=document.activeElement&&document.activeElement.closest&&document.activeElement.closest('.graphe');if(!f){dessiner(d,r);phrases(ph);}vu=Date.now();$('direct').classList.remove('panne');$('corps').classList.remove('attente');}
  }catch(e){if(e.statut===403){sortir('Clé refusée ou session terminée.');}else if($('bord').hidden){$('refus').textContent='Le serveur ne répond pas. Réessaie.';$('refus').hidden=false;}else $('direct').classList.add('panne');}
  enCours=false;fraicheur();if(j!==jours)charger();
}
function sortir(m){garder('');$('bord').hidden=$('direct').hidden=true;$('entree').hidden=false;$('refus').hidden=!m;$('refus').textContent=m||'';$('cle').value='';}
$('entree').addEventListener('submit',(e)=>{e.preventDefault();SessionAdmin.entrer({cle:$('cle'),code:$('code'),zoneCode:$('zoneCode'),erreur:$('refus')}).then((v)=>{if(v){garder(v);charger();}});});
$('sortir').addEventListener('click',()=>{SessionAdmin.fermer(lire());sortir();});
document.querySelectorAll('.choix button').forEach((b)=>b.addEventListener('click',()=>{jours=+b.dataset.j;document.querySelectorAll('.choix button').forEach((x)=>x.setAttribute('aria-pressed',x===b));$('corps').classList.add('attente');charger();}));
setInterval(()=>{if(!document.hidden)charger();},CADENCE);setInterval(fraicheur,1000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)charger();});charger();
}
