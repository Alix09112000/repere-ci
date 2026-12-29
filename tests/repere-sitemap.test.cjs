const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const R = path.join(__dirname, '..'), lire = (f) => fs.readFileSync(path.join(R, f), 'utf8');
test('plan du site : chaque adresse a sa page, publique, avec la même adresse officielle et une date', () => {
  const urls = [...lire('sitemap.xml').matchAll(/<url><loc>https:\/\/reperemaps\.com\/([^<]*)<\/loc><lastmod>(\d{4}-\d{2}-\d{2})<\/lastmod><\/url>/g)];
  assert.equal(urls.length, (lire('sitemap.xml').match(/<loc>/g) || []).length);
  assert.ok(urls.some((u) => u[1] === ''), 'la page racine');
  for (const [, u] of urls) {
    const page = lire(!u ? 'index.html' : u.endsWith('.html') ? u : u + '.html');   // GitHub Pages sert /installer depuis installer.html
    assert.ok(!/name="robots"[^>]*noindex/i.test(page), u);
    assert.ok(page.includes('rel="canonical" href="https://reperemaps.com/' + u + '"'), 'adresse officielle : /' + u);
  }
});
test('robots.txt : exploration permise, plan du site déclaré', () => {
  assert.ok(!/^Disallow:[ \t]*\S/m.test(lire('robots.txt')));
  assert.match(lire('robots.txt'), /^Sitemap: https:\/\/reperemaps\.com\/sitemap\.xml$/m);
});
