/* Exécuter localement : node --test tests/repere-routing.test.cjs
   Sans dépendance npm. Les appels réseau sont simulés : un test navigateur
   connecté est nécessaire pour valider le service Valhalla public. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../repere-routing.js'), 'utf8');
const origine = { lat: 5.348, lng: -4.020 };
const destination = { lat: 5.354, lng: -4.015 };
function moteur(fetch) {
  return vm.runInNewContext(source + '\nRepereRouting', { fetch, encodeURIComponent });
}
function route(distance, duree) {
  return {
    distance, duration: duree,
    geometry: { type: 'LineString', coordinates: [[-4.020,5.348],[-4.015,5.354]] },
    legs: [{ steps: [{ distance, maneuver: { type: 'depart' } }] }]
  };
}
const fixture = { routes: [route(4200,500),route(3400,650),route(5000,800)] };

test('modes voiture, vélo, pied transmis à Valhalla', () => {
  const moteurTest = moteur(async () => ({ok:true,json:async()=>fixture}));
  for (const [mode,costing] of Object.entries({voiture:'auto',moto:'motorcycle',velo:'bicycle',pied:'pedestrian'})) {
    const payload = moteurTest.requeteValhalla(origine,destination,{mode});
    assert.equal(payload.costing,costing);
    assert.equal(payload.format,'osrm');
    assert.equal(payload.shape_format,'geojson');
  }
});
test('les préférences voiture sont bien transférées', () => {
  const m = moteur(async()=>({ok:true,json:async()=>fixture}));
  const sansAutoroute = m.requeteValhalla(origine,destination,{mode:'voiture',autoroutes:'eviter'});
  assert.equal(sansAutoroute.costing_options.auto.use_highways,0);
  const autoroute = m.requeteValhalla(origine,destination,{mode:'voiture',autoroutes:'favoriser'});
  assert.equal(autoroute.costing_options.auto.use_highways,1);
  const peages = m.requeteValhalla(origine,destination,{mode:'voiture',sansPeage:true});
  assert.equal(peages.costing_options.auto.use_tolls,0);
  const combinaison = m.requeteValhalla(origine,destination,{mode:'voiture',critere:'court',autoroutes:'eviter'});
  assert.equal(combinaison.costing_options.auto.shortest,undefined);
});
test('classement rapide, court, long parmi les options', () => {
  const m = moteur(async()=>({ok:true,json:async()=>fixture}));
  assert.equal(m.classer(fixture.routes,{critere:'rapide'})[0].duration,500);
  assert.equal(m.classer(fixture.routes,{critere:'court'})[0].distance,3400);
  assert.equal(m.classer(fixture.routes,{critere:'alternatives'})[0].distance,5000);
});
test('un service absent ne remplace pas marche ou vélo par voiture', async () => {
  const urls=[];
  const m=moteur(async url=>{urls.push(url);if(url.includes('valhalla'))throw Error('réseau');return {ok:true,json:async()=>fixture};});
  await assert.rejects(m.calculer(origine,destination,{mode:'pied'}));
  await assert.rejects(m.calculer(origine,destination,{mode:'velo'}));
  await assert.rejects(m.calculer(origine,destination,{mode:'voiture',autoroutes:'eviter'}));
  // Chaque fois : notre serveur, puis le service public.
  assert.equal(urls.length,6);
  const result=await m.calculer(origine,destination,{mode:'voiture'});
  assert.match(result.source,/OSRM/);
  assert.equal(urls.length,9);
});
test('les coordonnées absentes ne sont pas converties en (0, 0)', () => {
  const m = moteur(async()=>({ok:true,json:async()=>fixture}));
  for (const valeur of [null, undefined, '', ' ', false, true, NaN, Infinity]) {
    assert.throws(
      () => m.requeteValhalla({lat:valeur,lng:-4.020},destination,{}),
      /Coordonnées du trajet invalides/
    );
    assert.throws(
      () => m.requeteValhalla(origine,{lat:5.354,lng:valeur},{}),
      /Coordonnées du trajet invalides/
    );
  }
  assert.throws(() => m.requeteValhalla({lng:-4.020},destination,{}),
    /Coordonnées du trajet invalides/);
  assert.throws(() => m.requeteValhalla(origine,{lat:91,lng:0},{}),
    /Coordonnées du trajet invalides/);
  assert.throws(() => m.requeteValhalla(origine,{lat:0,lng:181},{}),
    /Coordonnées du trajet invalides/);
  const zero = m.requeteValhalla({lat:0,lng:0},destination,{});
  assert.equal(zero.locations[0].lat,0);
  assert.equal(zero.locations[0].lon,0);
  const chaine = m.requeteValhalla({lat:'5.348',lng:'-4.020'},destination,{});
  assert.equal(chaine.locations[0].lat,5.348);
  assert.equal(chaine.locations[0].lon,-4.020);
});

test('les réponses corrompues sont rejetées', () => {
  const m=moteur(async()=>({ok:true,json:async()=>fixture}));
  assert.throws(()=>m.validerReponse({routes:[{duration:1,distance:3} ]},{}));
});

test('notre serveur Valhalla est essayé en premier dans les pays couverts', async () => {
  const urls=[];
  const m=moteur(async url=>{urls.push(url);return {ok:true,json:async()=>fixture};});
  const r=await m.calculer(origine,destination,{mode:'pied'});
  assert.equal(urls.length,1);
  assert.match(urls[0],/^https:\/\/valhalla-2-production\.up\.railway\.app\/route\?json=/);
  assert.equal(r.source,'Valhalla RepèreMaps');
});
test('notre serveur en panne : bascule sur le service public', async () => {
  const urls=[];
  const m=moteur(async url=>{urls.push(url);
    if(url.includes('railway.app'))return {ok:false,status:503,json:async()=>({})};
    return {ok:true,json:async()=>fixture};});
  const r=await m.calculer(origine,destination,{mode:'velo'});
  assert.equal(urls.length,2);
  assert.match(urls[1],/valhalla1\.openstreetmap\.de/);
  assert.equal(r.source,'Valhalla');
});
test('limites de vitesse demandées ; refusées (400) : redemande sans, puis plus jamais', async () => {
  const urls=[];
  const m=moteur(async url=>{urls.push(decodeURIComponent(url));
    if(url.includes('railway.app')&&decodeURIComponent(url).includes('speed_limit'))return {ok:false,status:400,json:async()=>({})};
    return {ok:true,json:async()=>fixture};});
  const r=await m.calculer(origine,destination,{mode:'voiture'});
  assert.equal(r.source,'Valhalla RepèreMaps');
  assert.equal(urls.length,2);
  assert.match(urls[0],/shape_attributes\.speed_limit/);
  assert.doesNotMatch(urls[1],/speed_limit/);
  await m.calculer(origine,destination,{mode:'voiture'});
  assert.equal(urls.length,3);
  assert.doesNotMatch(urls[2],/speed_limit/);
});
test('routes signalées : exclude_locations envoyé ; refusé (400) : trajet sans contournement', async () => {
  const urls=[];
  const m=moteur(async url=>{const u=decodeURIComponent(url);urls.push(u);
    if(u.includes('exclude_locations'))return {ok:false,status:400,json:async()=>({})};
    return {ok:true,json:async()=>fixture};});
  const r=await m.calculer(origine,destination,{mode:'voiture',eviter:[{lat:5.33,lng:-4.02}]});
  assert.match(urls[0],/"exclude_locations":\[\{"lat":5\.33,"lon":-4\.02\}\]/);
  assert.doesNotMatch(urls[1],/exclude_locations/);
  assert.equal(r.contourne,0);
  assert.equal(r.source,'Valhalla RepèreMaps');
});
test('routes signalées acceptées : le nombre contourné est rendu', async () => {
  const m=moteur(async()=>({ok:true,json:async()=>fixture}));
  const r=await m.calculer(origine,destination,{mode:'voiture',eviter:[{lat:5.33,lng:-4.02},{lat:5.34,lng:-4.01}]});
  assert.equal(r.contourne,2);
});
test('hors des pays couverts : directement le service public', async () => {
  const urls=[];
  const m=moteur(async url=>{urls.push(url);return {ok:true,json:async()=>fixture};});
  const accra={lat:5.6037,lng:-0.1870}, douala={lat:4.05,lng:9.70}, lome={lat:6.1319,lng:1.2228};
  await m.calculer(douala,lome,{mode:'voiture'});
  assert.equal(urls.length,1);
  assert.match(urls[0],/valhalla1/);
  assert.equal(m.couvert(lome),true);
  assert.equal(m.couvert({lat:14.7167,lng:-17.4677}),true); // Dakar
  assert.equal(m.couvert({lat:13.4549,lng:-16.5790}),true); // Banjul
  assert.equal(m.couvert(accra),true);
  assert.equal(m.couvert({lat:48.85,lng:2.35}),false); // Paris
  assert.equal(m.couvert({lat:null,lng:-4}),false);
});

// ─── Transports en commun ───
function encoder6(points) {          // [[lat, lng], …] → polyline6
  let s = '', plat = 0, plng = 0;
  const un = (v) => { v = v < 0 ? ~(v << 1) : (v << 1); let o = ''; while (v >= 0x20) { o += String.fromCharCode((0x20 | (v & 0x1f)) + 63); v >>= 5; } return o + String.fromCharCode(v + 63); };
  for (const [la, ln] of points) { const a = Math.round(la * 1e6), b = Math.round(ln * 1e6); s += un(a - plat) + un(b - plng); plat = a; plng = b; }
  return s;
}
const REP_TRANSPORT = { trip: { locations: [{ date_time: '2026-12-22T07:30' }, { date_time: '2026-12-22T08:05' }],
  legs: [{ summary: { time: 2100, length: 9.4 },
    shape: encoder6([[5.34, -4.02], [5.341, -4.021], [5.342, -4.05], [5.343, -4.07], [5.34, -4.08]]),
    maneuvers: [
      { type: 1, instruction: 'Marchez vers le nord.', time: 240, length: 0.2, travel_mode: 'pedestrian', travel_type: 'foot', begin_shape_index: 0, end_shape_index: 1, street_names: ['Rue A'] },
      { type: 30, instruction: 'Prenez le 720.', time: 900, length: 4, travel_mode: 'transit', travel_type: 'bus', begin_shape_index: 1, end_shape_index: 2,
        transit_info: { short_name: '720', long_name: 'Yopougon ↔ Palmeraie', headsign: 'Yopougon', operator_name: 'monbus / Navette', color: 1538498, text_color: 16777215, transit_stops: [{}, {}, {}, {}, {}, {}] } },
      { type: 33, instruction: 'Changez pour le 726.', time: 700, length: 4.9, travel_mode: 'transit', travel_type: 'bus', begin_shape_index: 2, end_shape_index: 3,
        transit_info: { short_name: '726', headsign: 'Attié', operator_name: 'monbus', transit_stops: [{}, {}, {}, {}, {}] } },
      { type: 2, instruction: 'Marchez.', time: 200, length: 0.2, travel_mode: 'pedestrian', travel_type: 'foot', begin_shape_index: 3, end_shape_index: 4 },
      { type: 4, instruction: 'Vous êtes arrivé.', time: 60, length: 0.1, travel_mode: 'pedestrian', travel_type: 'foot', begin_shape_index: 4, end_shape_index: 4 }
    ] }] } };

test('transports : polyline6 décodée en [lng, lat]', () => {
  const m = moteur(async () => ({}));
  const p = m.decoderPolyline6(encoder6([[5.34, -4.02], [5.35, -4.01]]));
  assert.deepEqual(JSON.parse(JSON.stringify(p)), [[-4.02, 5.34], [-4.01, 5.35]]);
});

test('transports : étapes et résumé « marche › 720 › 726 › marche »', () => {
  const m = moteur(async () => ({}));
  const r = m.convertirTransport(REP_TRANSPORT);
  assert.equal(r.duration, 2100);
  assert.equal(r.distance, 9400);
  assert.equal(r.geometry.coordinates.length, 5);
  assert.deepEqual(JSON.parse(JSON.stringify(r.segments.map((s) => s.type === 'marche' ? 'marche ' + s.minutes : s.ligne + ' ' + s.arrets))),
    ['marche 4', '720 5', '726 4', 'marche 4']);
  assert.equal(r.segments[1].couleur, '#1779c2');
  assert.equal(r.legs[0].steps[1].instructionTexte, 'Prenez le 720.');
  assert.equal(r.legs[0].steps[4].maneuver.type, 'arrive');
});

test('transports : frise — arrêts, heures de montée et de descente, tracé par segment', () => {
  const m = moteur(async () => ({}));
  const rep = JSON.parse(JSON.stringify(REP_TRANSPORT));
  rep.trip.legs[0].maneuvers[1].transit_info.transit_stops = [{ name: 'Gare Sud', departure_date_time: '2026-12-22T07:34' }, {}, {}, {}, {}, { name: 'Adjamé', arrival_date_time: '2026-12-22T07:49' }];
  const r = m.convertirTransport(rep);
  assert.equal(r.heureDepart, '07:30');
  const b = r.segments[1];
  assert.equal(b.arretDepart.nom, 'Gare Sud'); assert.equal(b.arretDepart.heure, '07:34');
  assert.equal(b.arretArrivee.nom, 'Adjamé'); assert.equal(b.arretArrivee.heure, '07:49');
  // Sans horaires (726), l'heure suit la durée : 07:49 + 12 min.
  assert.equal(r.segments[2].arretDepart.heure, '07:49');
  assert.equal(r.segments[2].arretArrivee.heure, '08:01');
  assert.equal(r.segments[0].metres, 200);
  // 4 min de marche dès 07:30, bus à 07:34 : aucune attente à annoncer.
  assert.equal(r.segments[1].attente, undefined);
  assert.equal(r.segments[0].etapes.length, 1);
  rep.trip.legs[0].maneuvers[1].transit_info.transit_stops[0].departure_date_time = '2026-12-22T07:40';
  rep.trip.legs[0].maneuvers[1].transit_info.transit_stops[1] = { name: 'Indénié', departure_date_time: '2026-12-22T07:43' };
  const r2 = m.convertirTransport(rep);
  assert.equal(r2.segments[1].attente, 6);
  assert.equal(JSON.stringify(r2.segments[1].listeArrets.map((x) => [x.nom, x.heure])), JSON.stringify([['Indénié', '07:43']]));
  assert.ok(r.segments.every((s) => Array.isArray(s.coords) && s.coords.length >= 2));
  assert.equal(r.heureArrivee, '08:05');
});

test('transports : seulement notre serveur, requête multimodale à l’heure du départ', async () => {
  const urls = [];
  const m = moteur(async (url) => { urls.push(decodeURIComponent(url)); return { ok: true, json: async () => REP_TRANSPORT }; });
  const r = await m.calculer(origine, destination, { mode: 'transport' });
  // Trois variantes (meilleur, moins de correspondances, moins de marche), toutes vers notre serveur.
  assert.equal(urls.length, 3);
  urls.forEach((u) => assert.match(u, /railway\.app\/route\?json=.*"costing":"multimodal".*"date_time":\{"type":0\}/));
  assert.match(urls[1], /"use_transfers":0/);
  assert.match(urls[2], /"transit_start_end_max_distance":800/);
  assert.equal(r.transport, true);
  // Mêmes lignes dans le même ordre : une seule proposition gardée.
  assert.equal(r.routes.length, 1);
  assert.equal(r.routes[0].segments.length, 4);
});

test('transports : partir à / arriver à une heure choisie', async () => {
  const urls = [];
  const m = moteur(async (url) => { urls.push(decodeURIComponent(url)); return { ok: true, json: async () => REP_TRANSPORT }; });
  await m.calculer(origine, destination, { mode: 'transport', quand: { type: 2, value: '2026-12-23T08:00' } });
  assert.match(urls[0], /"date_time":\{"type":2,"value":"2026-12-23T08:00"\}/);
});

test('transports : propositions différentes gardées, variante en échec ignorée', async () => {
  let n = 0;
  const autre = JSON.parse(JSON.stringify(REP_TRANSPORT));
  autre.trip.legs[0].maneuvers[2].transit_info.short_name = '801';
  const m = moteur(async () => { const k = ++n; if (k === 3) return { ok: false, status: 500, json: async () => ({}) }; return { ok: true, json: async () => (k === 2 ? autre : REP_TRANSPORT) }; });
  const r = await m.calculer(origine, destination, { mode: 'transport' });
  assert.equal(JSON.stringify(r.routes.map((x) => x.variante)), JSON.stringify(['meilleur', 'correspondances']));
});
test('transports : le meilleur trajet passe devant celui que le calculateur préfère', async () => {
  let n = 0;
  const long = JSON.parse(JSON.stringify(REP_TRANSPORT));
  long.trip.legs[0].summary.time += 1500;
  long.trip.legs[0].maneuvers[2].transit_info.short_name = '801';
  const m = moteur(async () => { const k = ++n; return { ok: true, json: async () => (k === 1 ? long : REP_TRANSPORT) }; });
  const r = await m.calculer(origine, destination, { mode: 'transport' });
  assert.equal(r.routes.length, 2);
  assert.ok(r.routes[0].duration < r.routes[1].duration);
  assert.equal(r.routes[0].variante, 'meilleur');
  assert.equal(r.routes[1].variante, null);
});

test('moto : préférences routières transmises, comme en voiture', () => {
  const m = moteur(async()=>({ok:true,json:async()=>fixture}));
  const r = m.requeteValhalla(origine,destination,{mode:'moto',autoroutes:'eviter',sansPeage:true});
  assert.equal(r.costing_options.motorcycle.use_highways,0);
  assert.equal(r.costing_options.motorcycle.use_tolls,0);
  assert.equal(m.requeteValhalla(origine,destination,{mode:'velo',autoroutes:'eviter'}).costing_options.bicycle.use_highways,undefined);
});

test('transports : aucune ligne entre deux points, message clair ; une vraie panne reste une panne', async () => {
  const reponse = (status, code) => async () => ({ ok: false, status, json: async () => ({ error_code: code, error: 'No path could be found for input' }) });
  await assert.rejects(moteur(reponse(400, 442)).calculer(origine, destination, { mode: 'transport' }), /Aucune ligne de transport connue/);
  await assert.rejects(moteur(reponse(400, 130)).calculer(origine, destination, { mode: 'transport' }), /HTTP 400/);
  await assert.rejects(moteur(reponse(502, undefined)).calculer(origine, destination, { mode: 'transport' }), /HTTP 502/);
});
