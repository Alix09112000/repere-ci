/* Fabrique repere-sombre.css, l'apparence de nuit des menus, à partir des
   feuilles de style de jour : chaque couleur est convertie, dans le même ordre
   et avec la même priorité. À relancer après toute modification de couleurs :
   node scripts/sombre.cjs   (tests/repere-sombre.test.cjs le vérifie). */
'use strict';
const fs = require('fs'), path = require('path');
const R = path.join(__dirname, '..');
const FEUILLES = ['repere.css', 'repere-maps.css', 'repere-v8.css', 'repere-v8-2.css', 'repere-refonte.css',
  'index.html', 'repere-west-africa.css', 'repere-design.css'];
const NUIT = 'html.repere-nuit';
/* Gardés tels quels : aperçus de cartes, épingles et marqueurs posés sur la carte. */
const INTACTS = /layer-preview|layers-thumb|marker|epingle|repere-(signal|arret|limite|nav-fleche|bulle-manoeuvre|manoeuvre-pointe|cluster|route-(main|flow|marche|ligne|alternative|contour))|leaflet-(?!popup|control)|maplibregl-(?!popup|ctrl)/i;

// ── couleurs (OKLCH) ──
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const gam = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
function versLch([r, g, b]) {
  [r, g, b] = [r, g, b].map((x) => lin(x / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [L, Math.hypot(A, B), Math.atan2(B, A)];
}
function versHex([L, C, h], alpha) {
  const A = C * Math.cos(h), B = C * Math.sin(h);
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3, m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3,
    s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  const v = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map((x) => Math.round(255 * gam(Math.min(1, Math.max(0, x)))));
  return alpha < 1 ? 'rgba(' + v.join(',') + ',' + alpha + ')' : '#' + v.map((x) => x.toString(16).padStart(2, '0')).join('').toUpperCase();
}
function lire(t) {
  t = t.toLowerCase();
  if (t === 'white') return [[255, 255, 255], 1];
  if (t[0] === '#') {
    let h = t.slice(1);
    if (h.length < 6) h = h.replace(/./g, '$&$&');
    return [[0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)), h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1];
  }
  const n = t.match(/[\d.]+/g).map(Number);
  return [n.slice(0, 3), n.length > 3 ? n[3] : 1];
}
const COULEUR = /#[0-9a-f]{3,8}\b|rgba?\([^)]*\)|\bwhite\b/gi;
const BLEU = 4.35;                       // teinte des gris de nuit
function convertir(t, genre) {
  const [rgb, a] = lire(t), [L, C, h] = versLch(rgb);
  if (genre === 'fond') {
    if (L > 0.8) {
      if (a < 0.4) return t;                              // reflet léger
      if (C > 0.13) return t;                             // jaune vif : voulu
      if (L > 0.995) return versHex([0.268, 0.021, BLEU], a);   // cartes et panneaux
      if (C < 0.012 && L > 0.955) return versHex([0.222, 0.018, BLEU], a); // fond de page, creux
      if (C < 0.02) return versHex([L > 0.955 ? 0.235 : 0.34, 0.022, BLEU], a);
      return versHex([0.34, Math.min(0.055, C * 1.4 + 0.012), h], a); // aplats teintés
    }
    if (L < 0.35 && C < 0.045 && a > 0.75) return versHex([0.39, 0.03, BLEU], a);  // bulles sombres
    return t;
  }
  if (genre === 'texte') {
    if (L > 0.8) return t;                                // déjà clair
    if (C < 0.045) return versHex([L < 0.42 ? 0.945 : L < 0.62 ? 0.8 : 0.72, 0.012, BLEU], a);
    return versHex([Math.max(L, 0.79), Math.min(C, 0.13), h], a);
  }
  if (L > 0.72 && C < 0.06) return a < 0.6 ? t : versHex([0.385, 0.022, BLEU], a);  // filets
  return C < 0.045 ? versHex([0.72, 0.015, BLEU], a) : versHex([Math.max(L, 0.62), C, h], a);
}

// ── lecture du CSS ──
function blocs(css) {
  const out = [];
  let i = 0;
  while (i < css.length) {
    const o = css.indexOf('{', i);
    if (o < 0) break;
    const semi = css.indexOf(';', i);
    if (semi >= 0 && semi < o) { i = semi + 1; continue; }      // @import…
    let n = 1, j = o + 1;
    while (n && j < css.length) { if (css[j] === '{') n++; else if (css[j] === '}') n--; j++; }
    out.push({ tete: css.slice(i, o).trim(), corps: css.slice(o + 1, j - 1) });
    i = j;
  }
  return out;
}
const couper = (t, sep) => { const r = []; let n = 0, d = 0; for (let i = 0; i < t.length; i++) { if (t[i] === '(') n++; else if (t[i] === ')') n--; else if (t[i] === sep && !n) { r.push(t.slice(d, i)); d = i + 1; } } r.push(t.slice(d)); return r.map((x) => x.trim()).filter(Boolean); };
const sources = FEUILLES.map((f) => {
  const s = fs.readFileSync(path.join(R, f), 'utf8');
  return (f.endsWith('.html') ? (s.match(/<style>([\s\S]*?)<\/style>/) || ['', ''])[1] : s).replace(/\/\*[\s\S]*?\*\//g, '');
});

const VARS = new Map();
sources.forEach((s) => blocs(s).filter((b) => b.tete === ':root').forEach((b) => couper(b.corps, ';').forEach((d) => {
  const m = d.match(/^(--[\w-]+)\s*:\s*(#[0-9a-f]{3,8}|rgba?\([^)]*\))$/i);
  if (m) VARS.set(m[1], m[2]);
})));
const parDefaut = (nom, v) => {
  if (/line|border/.test(nom)) return convertir(v, 'filet');
  if (/ink|text|muted/.test(nom)) return convertir(v, 'texte');
  return convertir(v, 'fond');
};
const VALEURS = (valeur, genre) => {
  // Dégradé qui sert d'illustration (couleurs vives) : laissé tel quel.
  if (/gradient/.test(valeur) && (valeur.match(COULEUR) || []).some((c) => { const [x] = lire(c), l = versLch(x); return l[0] < 0.8 && l[1] > 0.05; })) return valeur;
  return valeur.replace(/var\((--[\w-]+)(?:,[^()]*(?:\([^)]*\))?[^()]*)?\)/g, (t, n) => (VARS.has(n) ? 'var(' + n + (genre === 'fond' ? '-f' : genre === 'texte' ? '-t' : '-l') + ')' : t))
    .replace(COULEUR, (c) => convertir(c, genre));
};
function genreDe(p, valeur) {
  if (/^background/.test(p)) return 'fond';
  if (p === 'color' || p === 'fill' || p === 'stroke' || p === 'caret-color') return 'texte';
  if (/^border(?!-(radius|collapse|spacing|.*radius))/.test(p)) return /[3-9]px solid (#fff|white)/i.test(valeur) ? 'garder' : 'filet';
  return null;
}
function prefixer(sel) {
  if (/^:root/.test(sel)) return NUIT + sel.slice(5);
  if (/^html/.test(sel)) return NUIT + sel.slice(4);
  return NUIT + ' ' + sel;
}
function rendre(css) {
  let out = '';
  for (const b of blocs(css)) {
    if (/^@(media|supports)/.test(b.tete)) { const x = rendre(b.corps); if (x) out += b.tete + '{\n' + x + '}\n'; continue; }
    if (b.tete[0] === '@' || b.tete === ':root') continue;
    const sels = couper(b.tete, ',').filter((s) => !INTACTS.test(s) && !/repere-nuit/.test(s));
    if (!sels.length) continue;
    const decl = [];
    couper(b.corps, ';').forEach((d) => {
      const k = d.indexOf(':'), p = d.slice(0, k).trim(), v = d.slice(k + 1).trim(), g = genreDe(p, v);
      if (g) decl.push(p + ':' + (g === 'garder' ? v : VALEURS(v, g)));
    });
    if (decl.length) out += sels.map(prefixer).join(',') + '{' + decl.join(';') + '}\n';
  }
  return out;
}
function fabriquer() {
  let v = '';
  VARS.forEach((val, n) => { v += `  ${n}:${parDefaut(n, val)};${n}-f:${convertir(val, 'fond')};${n}-t:${convertir(val, 'texte')};${n}-l:${convertir(val, 'filet')};\n`; });
  const main = path.join(R, 'scripts/sombre-retouches.css');
  return '/* Fichier fabriqué par scripts/sombre.cjs : ne pas modifier à la main. */\n' + NUIT + '{\n  color-scheme:dark;\n' + v + '}\n' +
    sources.map(rendre).join('') + (fs.existsSync(main) ? fs.readFileSync(main, 'utf8') : '');
}
module.exports = { fabriquer, convertir, lire, versLch, versHex, VARS, parDefaut };
if (require.main === module) {
  fs.writeFileSync(path.join(R, 'repere-sombre.css'), fabriquer());
  console.log('repere-sombre.css', fs.statSync(path.join(R, 'repere-sombre.css')).size + ' octets');
}
