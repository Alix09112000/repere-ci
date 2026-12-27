const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const src = fs.readFileSync(path.join(__dirname, '..', 'repere-horsligne.js'), 'utf8');
/* Fausse Cache API et faux réseau. */
function monde() {
  const magasins = new Map(), reseau = { ok: true, appels: [] }, store = new Map();
  const cache = (n) => {
    if (!magasins.has(n)) magasins.set(n, new Map());
    const m = magasins.get(n), u = (r) => (typeof r === 'string' ? r : r.url);
    return { put: async (k, r) => void m.set(u(k), { b: await r.arrayBuffer(), h: Object.fromEntries(r.headers) }),
      match: async (k) => { const v = m.get(u(k)); return v ? new Response(v.b.slice(0), { headers: v.h }) : undefined; },
      keys: async () => Array.from(m.keys()).map((url) => ({ url })), delete: async (k) => m.delete(u(k)) };
  };
  const caches = { open: async (n) => cache(n), delete: async (n) => magasins.delete(n) };
  const ctx = { caches, Response, URL, AbortController, setTimeout: (f, t) => setTimeout(f, Math.min(t, 5)), clearTimeout, TextDecoder, navigator: {}, console,
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
    fetch: async (url) => {
      reseau.appels.push(url);
      if (!reseau.ok || (reseau.couper && reseau.appels.length > reseau.couper)) throw new TypeError('Failed to fetch');
      if (url.endsWith('afrique-ouest.json')) return new Response(JSON.stringify({ tiles: ['https://tuiles-production.up.railway.app/afrique-ouest/{z}/{x}/{y}.mvt'] }));
      return new Response('tuile ' + url);
    } };
  ctx.self = ctx;
  return { C: vm.runInNewContext(src + '\nCarteHorsLigne', ctx), reseau, magasins, ctx };
}
const T = 'https://tuiles-production.up.railway.app/afrique-ouest/14/8009/7948.mvt';
const lu = (b) => new TextDecoder().decode(b);

test('seules nos tuiles, polices et icônes passent par la réserve', () => {
  const { C } = monde();
  assert.equal(C.versProtocole(T).url, T.replace('https', 'repere-carte'));
  assert.equal(C.versProtocole('https://api.reperemaps.com/lieux'), undefined);
  assert.equal(C.versProtocole('https://tiles.openfreemap.org/styles/liberty'), undefined);
});
test('une tuile déjà vue revient sans réseau et sans nouvel appel', async () => {
  const { C, reseau } = monde();
  await C.lire(T); await new Promise((r) => setTimeout(r, 5));
  assert.equal(reseau.appels.length, 1);
  await C.lire(T);
  assert.equal(reseau.appels.length, 1);
  reseau.ok = false;
  assert.match(lu(await C.lire(T)), /tuile/);
  await assert.rejects(C.lire(T.replace('8009', '1')));
});
test('la zone couvre Abidjan jusqu’au niveau 15, pour un poids raisonnable', () => {
  const { C } = monde();
  const t = C.tuiles(C.ZONE, C.ZOOM_MAX);
  assert.ok(t.some(([z, x, y]) => z === 14 && x === 8009 && y === 7948), 'Plateau absent');
  assert.ok(t.length > 1000 && t.length < 2000, String(t.length));
});
test('télécharger puis couper le réseau : tout Abidjan reste lisible', async () => {
  const { C, reseau } = monde();
  let dernier;
  assert.equal(await C.telecharger((f, n) => { dernier = [f, n]; }), true);
  assert.equal(dernier[0], dernier[1]);
  assert.equal(C.etat().complet, true);
  reseau.ok = false;
  for (const [z, x, y] of C.tuiles(C.ZONE, 12)) assert.match(lu(await C.lire('https://tuiles-production.up.railway.app/afrique-ouest/' + z + '/' + x + '/' + y + '.mvt')), /tuile/);
  assert.match(lu(await C.lire('https://tuiles-production.up.railway.app/afrique-ouest.json')), /tiles/);
  await C.supprimer();
  assert.equal(C.etat(), null);
});
test('téléchargement coupé : dit incomplet, puis reprend sans tout recommencer', async () => {
  const { C, reseau } = monde();
  reseau.couper = 400;
  await assert.rejects(C.telecharger(), /reprendre/);
  assert.equal(C.etat().complet, false);
  reseau.couper = 0; reseau.appels.length = 0;
  assert.equal(await C.telecharger(), true);
  assert.ok(reseau.appels.length < 1200, 'recommencé : ' + reseau.appels.length);
});
test('module chargé avant la carte et gardé hors ligne avec ses styles', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8'), sw = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
  assert.ok(html.indexOf('repere-horsligne.js') < html.indexOf('repere-carte.js?'));
  for (const f of ['repere-horsligne.js', 'reperemaps-style.json', 'reperemaps-nuit.json']) assert.ok(sw.includes(f), f);
});
test('« Tout effacer » vide aussi les zones de carte vues', async () => {
  const { C, magasins } = monde();
  await C.lire(T); await new Promise((r) => setTimeout(r, 5));
  assert.equal(magasins.get('repere-carte-vues').size, 1);
  await C.toutEffacer();
  assert.equal(magasins.has('repere-carte-vues'), false);
});
test('chaque ville a sa réserve : Lomé se télécharge et se supprime sans toucher Abidjan', async () => {
  const { C, reseau, magasins } = monde();
  const v = C.ville('lome'), n = C.tuiles(v.zone, C.ZOOM_MAX).length;
  assert.ok(n > 300 && n < 1000, String(n));
  assert.equal(await C.telecharger(null, 'lome'), true);
  assert.ok(reseau.appels.some((u) => u.endsWith('/lieux/hors-ligne/lome')), 'noms de Lomé');
  assert.equal(C.etat('lome').complet, true);
  assert.equal(C.etat(), null);
  assert.deepEqual(Array.from(C.telechargees(), (x) => x.nom), ['Lomé']);
  assert.equal((await C.noms()).length, 1);
  reseau.ok = false;
  const [z, x, y] = C.tuiles(v.zone, 15).at(-1);
  assert.match(lu(await C.lire('https://tuiles-production.up.railway.app/afrique-ouest/' + z + '/' + x + '/' + y + '.mvt')), /tuile/);
  await C.supprimer('lome');
  assert.equal(magasins.has('repere-carte-lome'), false);
});
test('au moins une ville par pays couvert, et la plus proche est la bonne', () => {
  const { C } = monde();
  assert.equal(C.VILLES.length, 19);
  assert.equal(C.plusProche({ lat: 6.36, lng: 2.40 }).nom, 'Cotonou');
  assert.equal(C.plusProche({ lat: 5.35, lng: -4.0 }).nom, 'Abidjan');
});

test('une tuile ratée est redemandée ; une tuile absente (404) ne l’est pas', async () => {
  const { C, ctx } = monde();
  let gere; C.installer({ addProtocol: (n, f) => { gere = f; } });
  const demander = (u) => gere({ url: 'repere-carte://' + u.slice(8), type: 'arrayBuffer' }, new AbortController());
  let n = 0;
  ctx.fetch = async () => { if (++n === 1) throw new TypeError('réseau'); return new Response('tuile revenue'); };
  assert.match(lu((await demander(T)).data), /revenue/);
  assert.equal(n, 2);
  n = 0; ctx.fetch = async () => { n++; return new Response('', { status: 404 }); };
  await assert.rejects(demander(T.replace('7948', '7949')));
  assert.equal(n, 1);
});
