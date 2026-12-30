/* RepèreMaps — les couleurs du pays où l'on se trouve.

   Le pays est trouvé SUR LE TÉLÉPHONE, à partir de la position et de frontières
   simplifiées (cartes/pays.json, Natural Earth, domaine public). Rien n'est envoyé.
   Changent : le logo dans l'application, les boutons, le tracé du trajet et une
   légère teinte du fond de carte. Ne changent pas : l'eau, les parcs, les alertes
   ni l'icône de l'application, orange partout.
   Les nuances de l'interface sont dans repere-pays.css (scripts/pays.cjs). */
const Pays = (() => {
  'use strict';
  /* logo : la teinte du drapeau ; bouton : la même, assez foncée pour un texte blanc.
     trait : couleur du trajet. Là où la teinte est rouge, le trajet reste vert :
     rouge, il ressemblerait à un embouteillage. */
  const VERT = '#087F68';
  const PAYS = {
    BJ: { nom: 'Bénin', logo: '#008751', bouton: '#007044' },
    BF: { nom: 'Burkina Faso', logo: '#D4202F', bouton: '#B01A27', trait: VERT },
    CV: { nom: 'Cap-Vert', logo: '#1F4FA8', bouton: '#1B4696' },
    CI: { nom: 'Côte d’Ivoire', logo: '#E85D04', bouton: '#B84600' },
    GM: { nom: 'Gambie', logo: '#2B45A8', bouton: '#263D96' },
    GH: { nom: 'Ghana', logo: '#C8102E', bouton: '#A80D26', trait: VERT },
    GN: { nom: 'Guinée', logo: '#CE1126', bouton: '#AB0E20', trait: VERT },
    GW: { nom: 'Guinée-Bissau', logo: '#CE1126', bouton: '#AB0E20', trait: VERT },
    LR: { nom: 'Liberia', logo: '#23407F', bouton: '#23407F' },
    ML: { nom: 'Mali', logo: '#D99A00', bouton: '#7A5600', trait: '#9A6B00' },
    MR: { nom: 'Mauritanie', logo: '#00863D', bouton: '#007034' },
    NE: { nom: 'Niger', logo: '#E05206', bouton: '#B04004' },
    NG: { nom: 'Nigeria', logo: '#008753', bouton: '#007046' },
    SN: { nom: 'Sénégal', logo: '#00853F', bouton: '#007236' },
    SL: { nom: 'Sierra Leone', logo: '#0072C6', bouton: '#0062AA' },
    TG: { nom: 'Togo', logo: '#00765A', bouton: '#006A4E' }
  };
  /* Fond de carte de jour : très pâle, pour que les rues blanches se détachent. */
  const FONDS = { orange: '#F7F0E9', rouge: '#F8EFED', vert: '#ECF3EB', bleu: '#EDF1F7', or: '#F6F1E3' };
  const FOND = { CI: 'orange', NE: 'orange', BF: 'rouge', GH: 'rouge', GN: 'rouge', GW: 'rouge', CV: 'bleu', GM: 'bleu', LR: 'bleu', SL: 'bleu', ML: 'or' };
  const TERRE = '#EEF1EC';                 // couleur de la terre dans cartes/reperemaps-style.json
  const COTE_KM = 6;                       // une plage ou un port peut tomber juste hors du tracé simplifié

  /* Frontières : anneaux [lng, lat, dlng, dlat, …] en millièmes de degré. */
  function deplier(d) {
    const out = {};
    Object.keys(d).forEach((k) => {
      out[k] = d[k].map((a) => { const r = []; let x = 0, y = 0; for (let i = 0; i < a.length; i += 2) { x += a[i]; y += a[i + 1]; r.push([x / 1000, y / 1000]); } return r; });
    });
    return out;
  }
  function dedans(lat, lng, r) {
    let d = false;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      if ((r[i][1] > lat) !== (r[j][1] > lat) && lng < (r[j][0] - r[i][0]) * (lat - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) d = !d;
    }
    return d;
  }
  function ecartKm(lat, lng, r) {
    const kx = 111.32 * Math.cos(lat * Math.PI / 180), ky = 110.57;
    let m = Infinity;
    for (let i = 1; i < r.length; i++) {
      const ax = (r[i - 1][0] - lng) * kx, ay = (r[i - 1][1] - lat) * ky, dx = (r[i][0] - r[i - 1][0]) * kx, dy = (r[i][1] - r[i - 1][1]) * ky;
      const l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l)) : 0;
      m = Math.min(m, Math.hypot(ax + t * dx, ay + t * dy));
    }
    return m;
  }
  function trouver(lat, lng, f) {
    const codes = Object.keys(f), c = codes.find((k) => f[k].some((r) => dedans(lat, lng, r)));
    if (c) return c;
    let mieux = '', m = COTE_KM;
    codes.forEach((k) => f[k].forEach((r) => {
      if (Math.abs(r[0][1] - lat) > 16 || Math.abs(r[0][0] - lng) > 16) return;
      const e = ecartKm(lat, lng, r);
      if (e < m) { m = e; mieux = k; }
    }));
    return mieux;
  }
  if (typeof document === 'undefined') return { PAYS, FONDS, FOND, TERRE, deplier, trouver };

  const lire = (k) => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } };
  const ecrire = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* stockage refusé */ } };
  const reglage = () => { const c = lire('repere-pays-choix'); return PAYS[c] || c === 'origine' ? c : 'auto'; };
  let visite = '';                         // pays regardé avec le bouton globe, le temps de la visite
  const actuel = () => { const c = reglage(); return PAYS[c] ? c : c === 'auto' && visite ? visite : c === 'auto' && PAYS[lire('repere-pays-vu')] ? lire('repere-pays-vu') : ''; };
  const logo = () => (PAYS[actuel()] || { logo: '#E85D04' }).logo;
  const trait = () => { const p = PAYS[actuel()]; return p ? p.trait || p.logo : VERT; };

  const dessin = (c) => 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><path d="M100 10C65 10 37 38 37 73c0 45 63 112 63 112s63-67 63-112c0-35-28-63-63-63Z" fill="' + c + '"/><circle cx="100" cy="73" r="30" fill="#F7F4EF"/></svg>');
  function teindreLogos() {
    const c = actuel();
    document.querySelectorAll('img[src*="logo-icon.svg"],img[data-logo]').forEach((i) => {
      if (!c && !i.dataset.logo) return;
      i.dataset.logo = '1';
      i.src = c ? dessin(logo()) : 'logo-icon.svg';
    });
    const t = document.querySelector('.repere-brand-copy small');
    if (t) t.textContent = c ? PAYS[c].nom.toUpperCase() : 'AFRIQUE DE L’OUEST';
  }

  /* Fond de carte : seule la couleur de la terre est remplacée, de jour.
     On lit la couleur en place plutôt que de s'en souvenir : la carte commence par
     un style vide, puis reçoit le vrai, et peut encore en changer (jour, nuit). */
  let carte = null;
  function teindreCarte() {
    if (!carte || document.documentElement.classList.contains('repere-nuit')) return;
    const c = actuel(), voulu = c ? FONDS[FOND[c] || 'vert'] : TERRE;
    try {
      if (!carte.getLayer('earth')) return;             // pas encore notre carte : « idle » repassera
      const pose = carte.getPaintProperty('earth', 'fill-color');
      if (typeof pose !== 'string' || pose === voulu || ![TERRE].concat(Object.values(FONDS)).includes(pose)) return;
      carte.getStyle().layers.forEach((l) => ['background-color', 'fill-color'].forEach((p) => {
        const t = JSON.stringify(l.paint && l.paint[p] || null);
        if (t.toUpperCase().includes(pose)) carte.setPaintProperty(l.id, p, JSON.parse(t.replace(new RegExp(pose, 'gi'), voulu)));
      }));
    } catch (e) { /* style en cours de remplacement : « idle » repassera */ }
  }
  function suivreCarte(g) {
    carte = g;
    g.on('style.load', teindreCarte);
    g.on('idle', teindreCarte);
  }

  function appliquer() {
    const c = actuel(), h = document.documentElement;
    if (c) h.dataset.pays = c; else delete h.dataset.pays;
    teindreLogos();
    teindreCarte();
    dispatchEvent(new Event('repere-pays'));
  }

  let frontieres = null, dernier = null;
  const tracer = () => (frontieres = frontieres || fetch('cartes/pays.json').then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then(deplier)
    .catch((e) => { frontieres = null; throw e; }));
  /* Le rectangle du pays, pour le montrer en entier : [[sud, ouest], [nord, est]]. */
  async function cadre(code) {
    const p = (await tracer())[code].flat(), la = p.map((x) => x[1]), lo = p.map((x) => x[0]);
    return [[Math.min(...la), Math.min(...lo)], [Math.max(...la), Math.max(...lo)]];
  }
  /* Couleurs du pays regardé ; '' : retour à celles du pays où l'on est. */
  function visiter(code) { const v = PAYS[code] ? code : ''; if (v !== visite) { visite = v; appliquer(); } }
  async function situer(lat, lng) {
    if (reglage() !== 'auto' || !Number.isFinite(lat) || !Number.isFinite(lng)) return;
    if (dernier && Math.abs(dernier[0] - lat) + Math.abs(dernier[1] - lng) < 0.004) return;
    dernier = [lat, lng];
    try {
      const c = trouver(lat, lng, await tracer());
      if (c === lire('repere-pays-vu')) return;
      ecrire('repere-pays-vu', c);
      appliquer();
    } catch (e) { frontieres = null; dernier = null; }        // sans réseau : on réessaiera
  }
  function choisir(v) { visite = ''; ecrire('repere-pays-choix', v); dernier = null; appliquer(); }

  function brancher() {
    appliquer();
    const s = document.getElementById('pPays');
    if (!s) return;
    Object.keys(PAYS).sort((a, b) => PAYS[a].nom.localeCompare(PAYS[b].nom, 'fr')).forEach((k) => s.add(new Option(PAYS[k].nom, k)));
    s.value = reglage();
    s.addEventListener('change', () => {
      choisir(s.value);
      // Hors des 16 pays, la carte ne montrerait rien du pays choisi : on l'y amène.
      if (PAYS[s.value] && !lire('repere-pays-vu') && window.RepereWestAfrica) { allerA('scrCarte'); setTimeout(() => window.RepereWestAfrica.montrer(s.value), 120); }   // le temps que la carte retrouve sa taille
      if (s.value === 'auto' && typeof Geo !== 'undefined' && Geo.derniere) situer(Geo.derniere.lat, Geo.derniere.lng);
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', brancher); else brancher();
  return { PAYS, situer, choisir, cadre, visiter, actuel, logo, trait, suivreCarte, teindreLogos };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Pays;
