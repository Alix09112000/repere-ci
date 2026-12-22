// Liens partagés : site web → même dossier ; appli native → https://reperemaps.com/.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const vm = require('vm');

function charger(loc, capacitor) {
  const code = fs.readFileSync(__dirname + '/../repere-api.js', 'utf8');
  const debut = code.indexOf('const Partage = {');
  const fin = code.indexOf('\n};', debut) + 3;
  const ctx = { location: loc, window: { Capacitor: capacitor }, encodeURIComponent };
  vm.createContext(ctx);
  vm.runInContext(code.slice(debut, fin) + '\nthis.Partage = Partage;', ctx);
  return ctx.Partage;
}

test('site web : lien dans le même dossier, sans paramètres', () => {
  const P = charger({ protocol: 'https:', href: 'https://reperemaps.com/index.html?moteur=leaflet#x' });
  assert.equal(P.lien('CI-ABI-B6Q637'), 'https://reperemaps.com/lieu.html?c=CI-ABI-B6Q637');
});

test('appli native : lien vers le site public', () => {
  const P = charger({ protocol: 'capacitor:', href: 'capacitor://localhost/index.html' });
  assert.equal(P.lien('CI-ABI-B6Q637'), 'https://reperemaps.com/lieu.html?c=CI-ABI-B6Q637');
  const P2 = charger({ protocol: 'https:', href: 'https://localhost/index.html' }, { isNativePlatform: () => true });
  assert.equal(P2.base(), 'https://reperemaps.com/');
});

test('message partagé : nom, détail, lien, sans tutoiement', () => {
  const P = charger({ protocol: 'https:', href: 'https://reperemaps.com/' });
  const t = P.texte('CI-ABI-B6Q637', 'Près du marché', 'Portail noir', 'Awa', 'Chez moi');
  assert.match(t, /^Awa, chez moi : /);
  assert.match(t, /Portail noir/);
  assert.match(t, /lieu\.html\?c=CI-ABI-B6Q637&n=Chez%20moi/);
  assert.doesNotMatch(t, /t’envoie/);
});
