'use strict';
/* Validation des VRAIS services, pays par pays : recherche, lieux proches, adresse,
   itinéraires. Ne crée ni n'efface rien. Se lance dans GitHub Actions
   (.github/workflows/validation-pays.yml) ou : node validation/pays-en-ligne.cjs
   Le moteur est celui de l'application (repere-routing.js) ; tout service public de
   démonstration est refusé, pour que seul NOTRE serveur soit jugé. */
const fs = require('fs'), path = require('path'), vm = require('vm');
const R = path.join(__dirname, '..'), lire = (f) => fs.readFileSync(path.join(R, f), 'utf8');
const REF = JSON.parse(lire('tests/reference/pays.json')).pays;
const P = require('../repere-pays.js'), F = P.deplier(JSON.parse(lire('cartes/pays.json')));
const API = lire('repere-api.js').match(/https:\/\/api-production[^'"]+/)[0].replace(/\/$/, '');
const CLE = lire('repere-api.js').match(/const CLE_PUBLIQUE = '([^']+)'/)[1];
const km = (a, b) => { const r = Math.PI / 180, h = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lng - a.lng) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); };
const nu = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]/g, '');
let reponse = '';                 // dernier refus de notre serveur d'itinéraires, pour comprendre un échec
/* La recherche passe par les vrais fichiers de l'application (repere-api.js). */
const A = require('../tests/outils-appli.cjs')((u, o) => fetch(u, Object.assign({ signal: AbortSignal.timeout(25000) }, o))).Api;
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
const moteur = vm.runInNewContext(lire('repere-routing.js') + '\nRepereRouting', {
  encodeURIComponent, setTimeout, clearTimeout, AbortController, URLSearchParams,
  fetch: (u, o) => new URL(u).host.startsWith('valhalla-2-') ? fetch(u, o).then(async (x) => { if (!x.ok) reponse = 'HTTP ' + x.status + ' ' + (await x.clone().text()).slice(0, 140); return x; }) : Promise.reject(Error('service public refusé : ' + new URL(u).host))
});
async function api(chemin) {
  const r = await fetch(API + chemin, { headers: { 'X-API-Key': CLE }, signal: AbortSignal.timeout(25000) });
  if (!r.ok) throw Error('HTTP ' + r.status);
  return r.json();
}
function jugerTrajet(route, a, b, vmin, vmax) {
  const c = route.geometry.coordinates, d = { lat: c[0][1], lng: c[0][0] }, f = { lat: c[c.length - 1][1], lng: c[c.length - 1][0] };
  const vol = km(a, b), reel = route.distance / 1000, v = reel / (route.duration / 3600);
  const txt = reel.toFixed(1) + ' km, ' + Math.round(route.duration / 60) + ' min';
  if (km(a, d) > 5 || km(b, f) > 5) throw Error(txt + ' ; extrémités à ' + km(a, d).toFixed(1) + ' et ' + km(b, f).toFixed(1) + ' km');
  if (reel < km(d, f) * 0.99) throw Error(txt + ' ; plus court que la ligne droite');
  if (vol > 1 && reel > vol * 4 + 3) throw Error(txt + ' ; détour anormal (' + vol.toFixed(1) + ' km à vol d’oiseau)');
  if (v < vmin || v > vmax) throw Error(txt + ' ; vitesse ' + v.toFixed(0) + ' km/h');
  if (!route.legs[0].steps.length) throw Error('aucune consigne');
  return txt;
}
(async () => {
  const lignes = []; let echecs = 0;
  const essai = async (pays, nom, f) => {
    let ok = true, detail;
    reponse = '';
    try { detail = await f(); } catch (e) { ok = false; echecs++; detail = e.message + (reponse ? ' ; notre serveur : ' + reponse : ''); }
    lignes.push([pays, nom, ok ? 'OK' : 'ÉCHEC', detail]);
    console.log((ok ? 'OK    ' : 'ECHEC ') + pays + ' | ' + nom + ' | ' + detail);
    await pause(250);
  };
  for (const c of Object.keys(REF)) {
    const { capitale: a, ville: b, route } = REF[c];
    let but = null;
    await essai(c, 'recherche « ' + b.nom + ' »', async () => {
      const l = (await A.lieux(b.nom, 10, a)).lieux || [];
      const x = l.find((y) => nu(y.nom).includes(nu(b.nom)) && km(b, y) < 40);
      if (!x) throw Error(l.length + ' résultats, aucun à moins de 40 km' + (l[0] ? ' (premier : ' + l[0].nom + ', ' + Math.round(km(b, l[0])) + ' km)' : ''));
      return x.nom + ', à ' + km(b, x).toFixed(1) + ' km de la référence' + (x.centreIndicatif ? ' (centre indicatif de l’appli)' : ' (base des lieux)');
    });
    await essai(c, 'pharmacie près de ' + a.nom, async () => {
      const l = ((await A.lieux('pharmacie', 10, a)).lieux || []).filter((y) => y.categorie === 'pharmacie');
      const x = l.filter((y) => km(a, y) < 30);
      if (!x.length) throw Error(l.length + ' résultats, aucun à moins de 30 km');
      if (P.trouver(x[0].lat, x[0].lng, F) !== c) throw Error(x[0].nom + ' est dans un autre pays');
      return x.length + ' à moins de 30 km, la première à ' + km(a, x[0]).toFixed(1) + ' km';
    });
    await essai(c, 'lieux autour de ' + a.nom, async () => {
      const l = (await api('/lieux/proches?lat=' + a.lat + '&lng=' + a.lng + '&rayon=5000&limite=200&repartis=true')).lieux || [];
      if (l.length < 5) throw Error(l.length + ' lieux dans 5 km');
      // Un « lieu connu » peut être le milieu d'une réserve ou un port fermé, sans accès à pied.
      but = l.filter((x) => x.categorie !== 'connu' && km(a, x) > 1.5 && km(a, x) < 5 && P.trouver(x.lat, x.lng, F) === c).pop() || null;
      return l.length + ' lieux dans 5 km';
    });
    await essai(c, 'lieux connus du pays', async () => {
      const p = F[c].flat(), la = p.map((x) => x[1]), lo = p.map((x) => x[0]);
      const cadre = { getSouth: () => Math.min(...la), getNorth: () => Math.max(...la), getWest: () => Math.min(...lo), getEast: () => Math.max(...lo) };
      const l = ((await A.lieuxConnus(cadre)).lieux || []).filter((x) => P.trouver(x.lat, x.lng, F) === c);
      if (l.length < 5) throw Error(l.length + ' lieux connus dans le pays');
      return l.length + ' lieux connus, dont ' + l.slice(0, 3).map((x) => x.nom).join(', ');
    });
    await essai(c, 'marchés et pharmacies près de ' + b.nom, async () => {
      const n = async (cat) => ((await A.lieuxPlusProches(b.lat, b.lng, 30000, cat, 50)).lieux || []).length;
      const m = await n('marche'), ph = await n('pharmacie'), h = await n('hotel');
      if (!(m + ph + h)) throw Error('aucun marché, pharmacie ni hôtel à moins de 30 km');
      return m + ' marchés, ' + ph + ' pharmacies, ' + h + ' hôtels à moins de 30 km (50 au plus)';
    });
    await essai(c, 'adresse de ' + a.nom, async () => {
      const d = await api('/reverse?lat=' + a.lat + '&lng=' + a.lng);
      if (d.succes !== true) throw Error('réponse inattendue');
      return [d.quartier, d.ville, d.pays].filter(Boolean).join(', ') || 'réponse sans nom';
    });
    for (const [mode, vmin, vmax] of [['voiture', 5, 110], ['moto', 5, 110], ['velo', 5, 35], ['pied', 2, 8]]) {
      await essai(c, mode + ' dans ' + a.nom, async () => {
        if (!but) throw Error('pas de destination connue entre 1,5 et 5 km');
        const r = await moteur.calculer(a, but, { mode }).catch((e) => { throw Error('vers ' + but.nom + ' (' + but.lat + ', ' + but.lng + ') : ' + e.message); });
        return 'vers ' + but.nom + ' : ' + jugerTrajet(r.routes[0], a, but, vmin, vmax);
      });
    }
    await essai(c, 'voiture ' + a.nom + ' › ' + b.nom, async () => {
      if (!route) {
        const r = await moteur.calculer(a, b, { mode: 'voiture' }).catch((e) => e);
        return r && r.routes ? 'deux îles : trajet proposé, ' + (r.routes[0].distance / 1000).toFixed(0) + ' km (liaison maritime)' : 'deux îles : aucun trajet, comme attendu';
      }
      return jugerTrajet((await moteur.calculer(a, b, { mode: 'voiture' })).routes[0], a, b, 15, 115);
    });
  }
  // Grands lieux d'Abidjan : en premier, sans marché d'un autre pays ni liste d'adresses (retours du 31/12/2026).
  const plateau = { lat: 5.33, lng: -4.02 };
  for (const [q, attendu] of [['marché de Treichville', /^Grand Marché de Treichville$/], ['marché de Treich', /^Grand Marché de Treichville$/],
    ['aéroport', /^Aéroport/], ['stade Félix Houphouët-Boigny', /^Stade Félix Houphouët-Boigny$/], ['université Félix Houphouët-Boigny', /^Université Félix/],
    ['plateau', /^(Le )?Plateau$/], ['cocody', /^Cocody$/], ['marché d’Adjamé', /March/]]) {
    await essai('Abidjan', 'recherche « ' + q + ' »', async () => {
      const l = (await A.lieux(q, 10, plateau)).lieux || [];
      if (!l.length || !attendu.test(l[0].nom)) throw Error('premier : ' + (l[0] && l[0].nom));
      if (l.filter((x) => x.categorie === 'adresse').length > 2) throw Error('trop de lignes « Adresse »');
      if (l.filter((x) => /^Aéroport.*Houphou/.test(x.nom)).length > 1) throw Error('aéroport en double');
      const fautes = l.filter((x) => /Trechville|Restaurent|Premièr |^[a-z]|\b(Ecole|Eglise|Methodiste)\b/.test(x.nom));
      if (fautes.length) throw Error('noms à relire : ' + fautes.map((x) => x.nom).join(', '));
      return l.slice(0, 3).map((x) => x.nom).join(', ');
    });
  }
  // Administration fermée sans accès : aucune vraie clé ici, seulement des demandes refusées.
  for (const [nom, entete] of [['sans clé', {}], ['avec une fausse clé', { 'X-Admin-Key': 'essai-de-refus' }]]) {
    for (const ch of ['/admin/journal', '/admin/clients', '/mesure', '/propositions']) {
      await essai('admin', ch + ' ' + nom, async () => {
        const r = await fetch(API + ch, { headers: Object.assign({ 'X-API-Key': CLE }, entete), signal: AbortSignal.timeout(15000) });
        if (r.status !== 403 && r.status !== 401) throw Error('HTTP ' + r.status);
        return 'refusé, HTTP ' + r.status;
      });
    }
  }
  console.log('\nTOTAL ' + lignes.length + ' essais, ' + echecs + ' échecs');
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, '| Pays | Essai | Résultat | Détail |\n| --- | --- | --- | --- |\n' + lignes.map((l) => '| ' + l.join(' | ') + ' |').join('\n') + '\n');
  process.exit(echecs ? 1 : 0);
})();
