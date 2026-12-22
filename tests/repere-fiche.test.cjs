const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const lire = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const src = lire('repere-fiche.js');
const O = vm.runInNewContext(src.slice(src.indexOf('const OutilsTrajet'), src.indexOf('/* ═══ Durées posées')) + '\nOutilsTrajet', { URLSearchParams, Date, Math, Number, String, Infinity });
const Routing = vm.runInNewContext(lire('repere-routing.js') + '\nRepereRouting', { URLSearchParams, AbortController, setTimeout, clearTimeout });

test('rappel : heure de départ, changement de jour et départ déjà passé', () => {
  const maintenant = Date.UTC(2026, 11, 22, 9, 0);
  const r = O.rappel({ heure: '10:00', jour: 0, duree: 1230, avance: 10, maintenant });
  assert.equal(O.heureUTC(r.depart), '09:39');   // 20 min 30 s arrondies à 21 min
  assert.equal(O.heureUTC(r.alerte), '09:29');
  assert.equal(r.passe, false);
  assert.equal(O.rappel({ heure: '09:10', jour: 0, duree: 1230, avance: 10, maintenant }).passe, true);
  assert.equal(new Date(O.rappel({ heure: '00:05', jour: 1, duree: 900, avance: 5, maintenant }).depart).toISOString(), '2026-12-22T23:50:00.000Z');
  assert.equal(O.rappel({ heure: '', jour: 0, duree: 900, avance: 5, maintenant }), null);
});
test('calendrier : texte libre échappé, pas de ligne injectée', () => {
  const r = O.rappel({ heure: '10:00', jour: 0, duree: 600, avance: 10, maintenant: Date.UTC(2026, 11, 22, 9, 0) });
  const f = O.ics(r, 'Chez Awa, Cocody\nATTENDEE:x', 10, 'https://reperemaps.com/');
  assert.match(f, /SUMMARY:Partir pour Chez Awa\\, Cocody\\nATTENDEE:x/);
  assert.doesNotMatch(f, /^ATTENDEE/m);
});
test('lien : aller-retour fidèle, sans position GPS, entrées fausses refusées', () => {
  const t = { arrivee: { lat: 5.356, lng: -3.989, nom: 'Chez Awa & fils' }, depart: null, etapes: [{ lat: 5.33, lng: -4.01, nom: 'Station' }], mode: 'pied' };
  const u = O.lien('https://reperemaps.com/', t);
  assert.doesNotMatch(u, /[?&]de=/);
  const l = O.lireLien(u.split('?')[1]);
  assert.equal(l.arrivee.nom, 'Chez Awa & fils'); assert.equal(l.etapes[0].lat, 5.33); assert.equal(l.mode, 'pied');
  assert.equal(O.lireLien('vers=95,2'), null);
  assert.equal(O.lireLien('vers=abc'), null);
  assert.equal(O.lireLien('simulation=1'), null);
  assert.equal(O.lireLien('vers=5.3,-4&mode=avion').mode, 'voiture');
});
test('écarts de durée en mots', () => {
  assert.equal(O.ecart(960, 970), 'Durée égale'); assert.equal(O.ecart(1080, 960), '+2 min'); assert.equal(O.ecart(840, 960), '−2 min');
});
test('la durée se pose là où les routes se séparent', () => {
  const a = Array.from({ length: 100 }, (_, i) => [i, 0]);
  const b = a.map(([x]) => [x, x > 60 && x < 80 ? 5 : 0]);
  const q = O.pointEtiquette(b, [a]);
  assert.ok(q[0] > 60 && q[0] < 80);
});
test('arrêts : tronçons mis bout à bout, distances conservées, arrêt annoncé', () => {
  const pas = (type, distance) => ({ distance, duration: distance / 10, name: 'R', maneuver: { type } });
  const route = { duration: 90, distance: 900, legs: [
    { duration: 40, distance: 400, annotation: { maxspeed: [1, 2] }, steps: [pas('depart', 400), pas('arrive', 0)] },
    { duration: 50, distance: 500, annotation: { maxspeed: [3] }, steps: [pas('depart', 300), pas('turn', 200), pas('arrive', 0)] }] };
  const f = Routing.fusionnerTroncons(route, [{ lat: 5.3, lng: -4, nom: 'Pharmacie' }]);
  assert.equal(f.legs.length, 1);
  assert.equal(f.legs[0].steps.map((s) => s.maneuver.type).join(), 'depart,arrive,turn,arrive');
  assert.equal(f.legs[0].steps.reduce((t, s) => t + s.distance, 0), 900);
  assert.equal(f.legs[0].steps[1].instructionTexte, 'Arrêt 1 : Pharmacie');
  assert.equal(f.legs[0].annotation.maxspeed.join(), '1,2,3');
});
test('arrêts : refusés clairement en transports en commun', async () => {
  await assert.rejects(Routing.calculer({ lat: 5.3, lng: -4 }, { lat: 5.4, lng: -4 }, { mode: 'transport', etapes: [{ lat: 5.35, lng: -4 }] }), /arrêts/);
});
test('le nouveau script est chargé et gardé hors ligne', () => {
  assert.match(lire('index.html'), /repere-fiche\.js\?v=/); assert.match(lire('sw.js'), /repere-fiche\.js/);
});
