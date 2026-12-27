const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const A = path.join(__dirname, '..', 'admin');

test('administration : aucun texte injecté en HTML, règle CSP stricte, aucun script dans la page', () => {
  for (const n of ['verifier', 'tableau']) {
    const html = fs.readFileSync(path.join(A, n + '.html'), 'utf8'), js = fs.readFileSync(path.join(A, n + '.js'), 'utf8');
    const csp = (html.match(/Content-Security-Policy" content="([^"]+)"/) || [])[1] || '';
    assert.match(csp, /default-src 'none'/);
    assert.match(csp, /script-src 'self';/);
    assert.match(csp, /connect-src https:\/\/api-production-0a0674ae\.up\.railway\.app;/);
    assert.ok(html.indexOf('Content-Security-Policy') < html.indexOf('<link'), 'la règle est lue avant tout le reste');
    assert.doesNotMatch(html, /<script(?![^>]*src=)/);
    assert.doesNotMatch(html, /\son[a-z]+\s*=/i);
    assert.doesNotMatch(js, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|bindPopup|setContent|\beval\(|new Function/);
    for (const m of js.matchAll(/bindTooltip\((.{0,4})/g)) assert.equal(m[1], "el('", 'bindTooltip reçoit un élément, jamais une chaîne');
    assert.doesNotMatch(js, /localStorage/);
    assert.ok(html.indexOf('session.js') < html.indexOf(n + '.js'), 'la session est chargée avant la page');
  }
});

test('administration : la session partagée ne garde rien et n’écrit pas de HTML', () => {
  const js = fs.readFileSync(path.join(A, 'session.js'), 'utf8');
  assert.doesNotMatch(js, /innerHTML|localStorage|sessionStorage|console\./);
});
