'use strict';
/* Les vrais fichiers de l'application, chargés hors navigateur : la recherche jugée
   est celle que la personne reçoit, pas une copie. */
const vm = require('vm'), fs = require('fs'), path = require('path');
const muet = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : muet()), set: () => true, apply: () => muet(), construct: () => muet() });
module.exports = function appli(fetch) {
  const c = { document: muet(), localStorage: muet(), navigator: { onLine: true }, location: { search: '', hash: '', pathname: '/', href: 'https://reperemaps.com/' },
    fetch, setTimeout, clearTimeout, AbortController, URLSearchParams, URL, addEventListener() {}, matchMedia: muet(), history: muet() };
  c.window = c;
  vm.createContext(c);
  for (const f of ['repere-west-africa.js', 'repere-villes.js', 'repere-api.js', 'repere-demander.js'])
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), c, { filename: f });
  return vm.runInContext('({ Api, Demander, villes: window.RepereWestAfrica.cities.concat(window.RepereVilles) })', c);
};
