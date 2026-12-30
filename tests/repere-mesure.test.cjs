'use strict';
/* Le compteur ne compte pas nos propres essais : le téléphone virtuel d'Android ouvre
   le vrai site avec « ?simulation=1 », et comptait une visite à chaque compilation. */
const test = require('node:test'), assert = require('node:assert/strict'), vm = require('vm'), fs = require('fs'), path = require('path');
const CODE = fs.readFileSync(path.join(__dirname, '..', 'repere-mesure.js'), 'utf8');
async function ouvrir(hostname, search) {
  const m = new Map(), envois = [];
  const c = { location: { hostname, search, pathname: '/', hash: '' }, navigator: { onLine: true, userAgent: 'x' }, history: { replaceState() {} }, URLSearchParams,
    localStorage: { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }, matchMedia: () => ({ matches: false }),
    API: 'https://api', CLE_PUBLIQUE: 'x', fetch: async (u, o) => { envois.push(JSON.parse(o.body).genre); return { ok: true }; } };
  c.window = c; vm.createContext(c); vm.runInContext(CODE, c);
  await new Promise((r) => setTimeout(r, 20));
  return envois;
}
test('une vraie première visite est comptée', async () => assert.deepEqual(await ouvrir('reperemaps.com', ''), ['visite', 'nouveau']));
test('une simulation n’est pas comptée, même à la première ouverture', async () => {
  assert.deepEqual(await ouvrir('reperemaps.com', '?simulation=1'), []);
  assert.deepEqual(await ouvrir('reperemaps.com', '?a=1&simulation=1'), []);
});
test('le banc d’essai local n’est pas compté', async () => assert.deepEqual(await ouvrir('127.0.0.1', ''), []));
