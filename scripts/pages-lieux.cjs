#!/usr/bin/env node
/* Fabrique les pages trouvées par Google : pharmacies et marchés
   d'Abidjan, rangés par quartier. Pas d'hôpitaux : des emplacements de CHU sont
   douteux dans la source, et l'erreur serait grave. Les noms viennent de
   data/abidjan-lieux.txt (OpenStreetMap, ODbL) : rien n'est ajouté ni corrigé,
   seuls les noms vides de sens (« Pharmacie » tout court) sont écartés.
   Usage : node scripts/pages-lieux.cjs */
const fs = require('node:fs'), path = require('node:path');
const R = path.join(__dirname, '..');
const norme = (v) => String(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const html = (v) => String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const VERSION = JSON.parse(fs.readFileSync(path.join(R, 'version.json'), 'utf8')).version;

const PAGES = [
  { fichier: 'pharmacies-abidjan', de: 'pharmacies', genres: ['Pharmacie'],
    garder: (n) => /^(.* )?(pharmacie|depot pharmaceutique) .+|.+ pharmacie$/.test(n) && !/pharmacie degarde/.test(n),
    titre: 'Pharmacies à Abidjan, par quartier', nom: 'pharmacies',
    description: 'Trouvez une pharmacie à Abidjan, quartier par quartier, et ouvrez le chemin sur la carte. Gratuit, sans compte.',
    intro: 'Cherchez votre quartier ou le nom de la pharmacie. Touchez un nom pour voir l’endroit sur la carte et vous y faire guider.',
    note: '<b>Vous cherchez une pharmacie de garde&nbsp;?</b> Cette page ne dit pas qui est de garde. La liste officielle est publiée par l’union des pharmaciens, sur <a href="https://www.unppci.org" rel="noopener">unppci.org</a>. Appelez avant de vous déplacer.' },
  { fichier: 'marches-abidjan', de: 'marches', genres: ['Marché'],
    garder: (n) => /\b(marche|market)\b/.test(n) && !/^(petit |grand |nouveau |mii )?(marche|market)( public)?$/.test(n),
    titre: 'Marchés à Abidjan, par quartier', nom: 'marchés',
    description: 'Les marchés d’Abidjan, quartier par quartier, avec le chemin sur la carte. Gratuit, sans compte.',
    intro: 'Cherchez votre quartier ou le nom du marché. Touchez un nom pour voir l’endroit sur la carte et vous y faire guider.',
    note: '<b>Les jours et les heures</b> ne sont pas indiqués ici : ils changent d’un marché à l’autre. Demandez sur place ou à un habitué.' },
];
const LIENS = [['envoyer-son-adresse', 'Envoyer son adresse à un livreur'], ['pharmacies-abidjan', 'Pharmacies à Abidjan'], ['marches-abidjan', 'Marchés à Abidjan']];

function lieux(genres, garder) {
  const l = fs.readFileSync(path.join(R, 'data', 'abidjan-lieux.txt'), 'utf8').trimEnd().split('\n');
  const [, , la, ln] = l[0].split('\t'), g = l[1].split('\t').map((x) => x.split('|')[0]), q = l[2].split('\t');
  const vus = new Set(), par = new Map();
  for (const x of l.slice(3)) {
    const [nom, genre, quartier, a, b] = x.split('\t');
    if (!genres.includes(g[genre]) || !garder(norme(nom)) || !q[quartier]) continue;
    // Le point « Abidjan » de la carte est au Plateau : le nom de la ville ne dit rien du quartier.
    const ou = q[quartier] === 'Abidjan' ? 'Centre d’Abidjan' : q[quartier], cle = norme(nom) + '|' + norme(ou);
    if (vus.has(cle)) continue;
    vus.add(cle);
    if (!par.has(ou)) par.set(ou, []);
    par.get(ou).push({ nom, lat: (Number(la) + a / 1e5).toFixed(5), lng: (Number(ln) + b / 1e5).toFixed(5) });
  }
  const tri = (a, b) => a.localeCompare(b, 'fr', { numeric: true });
  return [...par].sort((a, b) => tri(a[0], b[0])).map(([ou, x]) => [ou, x.sort((a, b) => tri(a.nom, b.nom))]);
}

function page(p) {
  const groupes = lieux(p.genres, p.garder), total = groupes.reduce((s, [, l]) => s + l.length, 0);
  const url = 'https://reperemaps.com/' + p.fichier;
  return `<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8">
<!-- Page fabriquée par scripts/pages-lieux.cjs : modifier le script, pas ce fichier. -->
<title>${p.titre} | RepèreMaps</title>
<meta name="description" content="${p.description}">
<link rel="canonical" href="${url}">
<link rel="icon" href="logo-icon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="icone-180.png">
<meta name="theme-color" content="#0b5e56">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta property="og:type" content="website"><meta property="og:url" content="${url}"><meta property="og:title" content="${p.titre}"><meta property="og:description" content="${p.description}"><meta property="og:image" content="https://reperemaps.com/partage-appli.png">
<link rel="stylesheet" href="repere-pages.css?v=${VERSION}">
</head><body>
<header><a href="./?de=${p.de}"><img src="logo-icon.svg" alt="" width="26" height="26">RepèreMaps</a><a class="ouvrir" href="./?de=${p.de}">Ouvrir la carte</a></header>
<main>
<h1>${p.titre}</h1>
<p class="intro">${p.intro}</p>
<label class="champ" hidden><span>Quartier ou nom</span><input type="search" id="filtre" autocomplete="off" enterkeyhint="search" placeholder="ex. ${html(p.de === 'marches' ? 'Siporex' : 'Koumassi')}"></label>
<p class="note">${p.note}</p>
<p class="compte" id="compte" role="status">${total} ${p.nom} dans ${groupes.length} quartiers</p>
<div id="liste">
${groupes.map(([ou, l]) => `<section><h2>${html(ou)}</h2><ul>${l.map((x) => `<li><a rel="nofollow" href="./?lieu=${x.lat},${x.lng},${html(encodeURIComponent(x.nom))}&amp;de=${p.de}">${html(x.nom)}</a></li>`).join('')}</ul></section>`).join('\n')}
</div>
<p class="vide" id="vide" hidden>Rien ici avec ces mots. <a href="./?de=${p.de}">Cherchez sur la carte</a>, elle connaît plus de lieux.</p>
<p class="source">Chaque lieu est rangé sous le quartier le plus proche sur la carte. Il peut manquer des adresses, et certaines ont pu changer. Une erreur ? Écrivez à <a href="mailto:contact@reperemaps.com">contact@reperemaps.com</a>.</p>
</main>
<footer><nav>${LIENS.filter((x) => x[0] !== p.fichier).map(([f, t]) => `<a href="${f}">${t}</a>`).join('')}<a href="confidentialite.html">Confidentialité</a></nav><p>Lieux : © les contributeurs <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>, licence ODbL</p></footer>
<script>
(function(){
  var champ=document.getElementById('filtre'),s=[].slice.call(document.querySelectorAll('#liste section')),depart=document.getElementById('compte').textContent;
  var n=function(v){return v.normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();};
  document.querySelector('.champ').hidden=false;
  champ.addEventListener('input',function(){
    var q=n(champ.value),vus=0;
    s.forEach(function(x){
      var tout=!q||n(x.querySelector('h2').textContent).indexOf(q)>=0,la=0;
      [].forEach.call(x.querySelectorAll('li'),function(li){var ok=tout||n(li.textContent).indexOf(q)>=0;li.hidden=!ok;if(ok)la++;});
      x.hidden=!la;vus+=la;
    });
    document.getElementById('compte').textContent=q?vus+(vus>1?' résultats':' résultat'):depart;
    document.getElementById('vide').hidden=vus>0;
  });
})();
</script>
</body></html>
`;
}
if (require.main === module) for (const p of PAGES) { fs.writeFileSync(path.join(R, p.fichier + '.html'), page(p)); console.log(p.fichier, (page(p).match(/<li>/g) || []).length); }
module.exports = { PAGES, page, lieux };
