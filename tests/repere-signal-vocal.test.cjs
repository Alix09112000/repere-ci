const { test } = require('node:test');
const assert = require('node:assert/strict');
const { SignalVocal } = require('../repere-signal-vocal.js');
const L = SignalVocal.lire;

test('signalement dit à voix haute : le type est reconnu', () => {
  const cas = {
    'Gros embouteillage ici': 'embouteillage', 'Y a bouchon': 'embouteillage', 'ça n’avance pas du tout': 'embouteillage',
    'on est bloqués': 'embouteillage', 'La route est inondée': 'inondation', 'l’eau est montée sur la route': 'inondation',
    'il y a de l’eau partout': 'inondation', 'Un accident au carrefour': 'accident', 'un camion s’est renversé': 'accident',
    'La route est barrée': 'route_coupee', 'on ne passe plus': 'route_coupee', 'le feu ne marche pas': 'feu_en_panne',
    'feu rouge en panne': 'feu_en_panne', 'Contrôle de police': 'controle', 'il y a un gros trou': 'nid_de_poule',
    'nid-de-poule': 'nid_de_poule', 'travaux sur la voie': 'travaux', 'un barrage devant': 'barrage',
    'Attention, danger': 'danger', 'une voiture en panne': 'danger', 'beaucoup de boue': 'route_impraticable',
    'embouteillage à cause d’un accident': 'accident'
  };
  for (const [phrase, type] of Object.entries(cas)) assert.deepEqual(L(phrase), { type, sur: true }, phrase);
});
test('un autre lieu ou une question : on demande confirmation', () => {
  for (const p of ['embouteillage à Adjamé', 'gros bouchon vers Yopougon', 'accident sur le pont Houphouët', 'est-ce qu’il y a un embouteillage'])
    assert.equal(L(p).sur, false, p);
});
test('passé, fini, ou rien à signaler : aucun envoi', () => {
  for (const p of ['hier il y avait un embouteillage', 'demain il y a des travaux']) assert.deepEqual(L(p), { non: 'passe' }, p);
  for (const p of ['il n’y a plus d’embouteillage', 'y a pas bouchon', 'l’accident est dégagé', 'aucun accident']) assert.deepEqual(L(p), { non: 'libre' }, p);
  assert.deepEqual(L('il pleut fort'), { pluie: true });
  for (const p of ['', 'bonjour maman', 'mets de la musique', 'je suis à la maison']) assert.equal(L(p), null, p);
});
