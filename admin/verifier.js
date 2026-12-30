/* Script à part, pas dans la page : la règle CSP de la page n'autorise que les
   fichiers du site, donc un code glissé dans un nom de lieu ne peut pas s'exécuter. */
'use strict';
// Jamais dans le cadre d'un autre site (clic piégé).
if (window.top !== window.self) { document.documentElement.hidden = true; throw new Error('Page ouverte dans un cadre'); }
const API = 'https://api-production-0a0674ae.up.railway.app';
const CLE_PUBLIQUE = 'rc_pub_SY5jcNHPayDaZhaPEIsVUpJJBfG098Qd';
const $ = (id) => document.getElementById(id);
const CATEGORIES = { pharmacie: 'Pharmacie', sante: 'Santé', marche: 'Marché', commerce: 'Commerce',
  restaurant: 'Restaurant / maquis', ecole: 'École', banque: 'Banque', station: 'Station-service',
  culte: 'Lieu de culte', administration: 'Administration', autre: 'Autre lieu public' };
let statut = 'en_attente', carte = null, couche = null, marqueurs = {};

function cle() { try { return sessionStorage.getItem('repere_admin') || ''; } catch (e) { return ''; } }
function toast(t) {
  const e = $('toast'); e.textContent = t; e.classList.add('on');
  clearTimeout(toast.m); toast.m = setTimeout(() => e.classList.remove('on'), 2600);
}
async function appel(chemin, options) {
  const o = Object.assign({}, options);
  o.headers = Object.assign({ 'X-API-Key': CLE_PUBLIQUE, 'X-Admin-Key': cle() }, o.headers || {});
  const r = await fetch(API + chemin, o);
  let d = null;
  try { d = await r.json(); } catch (e) {}
  if (!r.ok) { const err = new Error((d && d.detail) || ('Erreur ' + r.status)); err.statut = r.status; throw err; }
  return d;
}
/* Texte venu des utilisateurs : toujours par textContent. Leaflet lit une chaîne
   donnée à une étiquette comme du HTML : on lui passe un élément. */
function el(tag, classe, texte) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (texte != null) e.textContent = texte;
  return e;
}
function date(iso) {
  const t = Date.parse(iso || ''); if (!Number.isFinite(t)) return '';
  return new Date(t).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });
}

function initCarte() {
  if (carte) return;
  carte = L.map('carte', { zoomControl: true }).setView([6.5, -3], 5);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    { maxZoom: 19, attribution: '© les contributeurs OpenStreetMap' }).addTo(carte);
  couche = L.layerGroup().addTo(carte);
}

async function chargerErreurs() {
  const liste = $('liste');
  $('carte').hidden = true;
  liste.replaceChildren(el('p', 'vide', 'Chargement…'));
  try {
    const d = await appel('/erreurs?limite=200');
    const errs = d.erreurs || [];
    liste.replaceChildren();
    if (!errs.length) { liste.appendChild(el('p', 'vide', 'Aucune erreur signalée.')); return; }
    errs.forEach((e) => {
      const c = el('article', 'carte prop');
      c.appendChild(el('span', 'genre', e.nombre + ' fois · ' + (e.navigateur || 'navigateur inconnu') + ' · v' + (e.version || '?')));
      c.appendChild(el('h2', '', e.message));
      const meta = el('p', 'meta');
      meta.style.whiteSpace = 'pre-line';
      meta.textContent = [e.source ? 'Fichier : ' + e.source + (e.ligne ? ' (ligne ' + e.ligne + ')' : '') : null,
        'Moteur : ' + (e.moteur || '?') + (e.ecran ? ' · écran ' + e.ecran : ''),
        'Première fois : ' + date(e.premiere), 'Dernière fois : ' + date(e.derniere)].filter(Boolean).join('\n');
      c.appendChild(meta);
      if (e.pile) { const pile = el('p', 'desc', e.pile.slice(0, 1200)); pile.style.fontSize = '12px'; c.appendChild(pile); }
      const actions = el('div', 'actions');
      const ok = el('button', 'bouton second', 'Marquer comme corrigée'); ok.type = 'button';
      ok.addEventListener('click', async () => {
        ok.disabled = true;
        try { await appel('/erreurs/' + e.id + '/resolue', { method: 'POST' }); c.remove(); toast('Marquée comme corrigée.'); }
        catch (x) { ok.disabled = false; toast('Échec : ' + x.message); }
      });
      actions.appendChild(ok);
      c.appendChild(actions);
      liste.appendChild(c);
    });
  } catch (e) {
    if (e.statut === 403 || e.statut === 503) { deconnecter(e.statut === 403 ? 'Clé refusée ou session terminée.' : e.message); return; }
    liste.replaceChildren(el('p', 'erreur', 'Chargement impossible : ' + e.message));
  }
}

const ORIGINES = { direct: 'Lien normal', linkedin: 'LinkedIn', whatsapp: 'WhatsApp', facebook: 'Facebook', tiktok: 'TikTok' };
function tableau(titre, tetes, lignes, vide) {
  const c = el('div', 'carte');
  c.appendChild(el('h2', '', titre));
  if (!lignes.length) { c.appendChild(el('p', 'note', vide)); return c; }
  const t = el('table', 'rangs'), h = el('tr');
  tetes.forEach((x) => h.appendChild(el('th', '', x)));
  t.appendChild(h);
  lignes.forEach((l) => { const tr = el('tr'); l.forEach((x) => tr.appendChild(el('td', '', String(x)))); t.appendChild(tr); });
  c.appendChild(t);
  return c;
}

/* Visites du jour et derniers repères. Des repères, on montre le quartier et la
   zone (environ 1 km) : ni lien, ni photo, ni porte, qui restent à leur auteur. */
async function chargerChiffres() {
  const liste = $('liste');
  liste.replaceChildren(el('p', 'vide', 'Chargement…'));
  try {
    const [m, g, d] = await Promise.all([appel('/mesure?jours=1'), appel('/geocodes?limite=100'), appel('/mesure/reperes')]);
    if (statut !== 'chiffres') return;
    const o = m.origines || {}, reperes = g.geocodes || [];
    const somme = (k) => Object.values(o).reduce((s, x) => s + (x[k] || 0), 0);
    const nombres = el('div', 'nombres');
    [['visite', 'visites'], ['nouveau', 'nouveaux'], ['repere', 'repères']].forEach(([k, nom]) => {
      const c = el('div', 'carte'); c.append(el('b', '', String(somme(k))), el('span', '', nom)); nombres.appendChild(c);
    });
    couche.clearLayers();
    const points = [];
    reperes.forEach((x) => {
      if (Number.isFinite(x.lat) && Number.isFinite(x.lng)) {
        L.circle([x.lat, x.lng], { radius: 700, color: '#0B7A70', weight: 1, fillOpacity: .25 }).addTo(couche).bindTooltip(el('span', '', x.quartier || ''));
        points.push([x.lat, x.lng]);
      }
    });
    if (points.length) carte.fitBounds(points, { padding: [30, 30], maxZoom: 13 });
    liste.replaceChildren(nombres,
      tableau('Visites aujourd’hui', ['Lien', 'Visites', 'Repères'],
        Object.entries(o).sort((a, b) => (b[1].visite || 0) - (a[1].visite || 0))
          .map(([k, v]) => [ORIGINES[k] || k, v.visite || 0, v.repere || 0]), 'Aucune visite pour le moment.'),
      tableau('Derniers repères créés (' + (d.total || 0) + ' au total)', ['Quartier', 'Créé', 'Indices'],
        (d.reperes || []).map((x) => [x.quartier || 'Quartier inconnu',
          x.cree_le ? new Date(x.cree_le).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '',
          [x.photo && 'photo', x.indication && 'indication', x.compte && 'compte', x.meme_appareil > 1 && x.meme_appareil + ' du même téléphone'].filter(Boolean).join(', ') || 'position seule']),
        'Aucun repère pour le moment.'),
      el('p', 'note', 'Une photo, une indication ou un compte : presque sûrement une vraie porte. « Position seule » : on ne peut pas savoir. Plusieurs repères du même téléphone : souvent des essais. Heures de votre appareil.'),
      el('p', 'note', 'Une journée commence à minuit, heure d’Abidjan. Les repères sont placés à environ 1 km près, pour ne pas montrer la porte des gens.'));
  } catch (e) {
    if (e.statut === 403 || e.statut === 503) { deconnecter(e.statut === 403 ? 'Clé refusée ou session terminée.' : e.message); return; }
    liste.replaceChildren(el('p', 'erreur', 'Chargement impossible : ' + e.message));
  }
}

async function charger() {
  if (statut === 'erreurs') return chargerErreurs();
  $('carte').hidden = false;
  if (carte) setTimeout(() => carte.invalidateSize(), 30);
  if (statut === 'chiffres') return chargerChiffres();
  const liste = $('liste');
  liste.replaceChildren(el('p', 'vide', 'Chargement…'));
  try {
    const d = await appel('/propositions?statut=' + statut + '&limite=200');
    afficher(d.propositions || []);
    if (statut === 'en_attente') $('nbAttente').textContent = '(' + (d.propositions || []).length + ')';
  } catch (e) {
    if (e.statut === 403 || e.statut === 503) { deconnecter(e.statut === 403 ? 'Clé refusée ou session terminée.' : e.message); return; }
    liste.replaceChildren(el('p', 'erreur', 'Chargement impossible : ' + e.message));
  }
}

function afficher(props) {
  const liste = $('liste');
  liste.replaceChildren();
  couche.clearLayers(); marqueurs = {};
  if (!props.length) {
    liste.appendChild(el('p', 'vide', statut === 'en_attente' ? 'Rien à vérifier pour le moment.' : 'Aucune proposition.'));
    return;
  }
  const points = [];
  props.forEach((p) => {
    const m = L.marker([p.lat, p.lng]).addTo(couche).bindTooltip(el('span', '', p.nom || p.libelle));
    marqueurs[p.id] = m; points.push([p.lat, p.lng]);
    const c = el('article', 'carte prop');
    c.id = 'p' + p.id;
    c.appendChild(el('span', 'genre', p.libelle));
    c.appendChild(el('h2', '', p.nom || (p.genre === 'abus' ? p.description : '(sans nom)')));
    const infos = [];
    if (p.categorie) infos.push('Catégorie : ' + (CATEGORIES[p.categorie] || p.categorie));
    if (p.lieu_ref) infos.push('Lieu concerné : ' + p.lieu_ref.replace(/^lieu:/, ''));
    infos.push('Position : ' + p.lat.toFixed(5) + ', ' + p.lng.toFixed(5));
    infos.push('Reçue le ' + date(p.cree_le));
    if (p.decide_le) infos.push('Décidée le ' + date(p.decide_le) + (p.motif ? ' — motif : ' + p.motif : ''));
    const meta = el('p', 'meta'); meta.textContent = infos.join('\n'); meta.style.whiteSpace = 'pre-line';
    c.appendChild(meta);
    if (p.description && p.genre !== 'abus') c.appendChild(el('p', 'desc', p.description));
    const actions = el('div', 'actions');
    if (p.genre === 'abus' && p.lieu_ref) {
      const lien = el('a', '', 'Voir la page signalée');
      lien.href = '../lieu.html?c=' + encodeURIComponent(p.lieu_ref);
      lien.target = '_blank'; lien.rel = 'noopener noreferrer'; lien.style.marginRight = '12px';
      actions.append(lien);
    }
    const voir = el('a', '', 'Voir sur la carte');
    voir.href = '#';
    voir.addEventListener('click', (e) => { e.preventDefault(); carte.setView([p.lat, p.lng], 18); m.openTooltip();
      window.scrollTo({ top: 0, behavior: 'smooth' }); });
    const sat = el('a', '', 'Satellite ↗');
    sat.href = 'https://www.google.com/maps/@' + p.lat + ',' + p.lng + ',120m/data=!3m1!1e3';
    sat.target = '_blank'; sat.rel = 'noopener noreferrer';
    sat.style.marginRight = 'auto';
    voir.style.marginRight = '12px';
    actions.append(voir, sat);
    if (p.statut === 'en_attente') {
      const ok = el('button', 'bouton principal', p.genre === 'ajout' ? 'Accepter et publier' : p.genre === 'abus' ? 'Masquer photo et texte' : 'Accepter');
      ok.type = 'button';
      const non = el('button', 'bouton refuser', 'Refuser');
      non.type = 'button';
      actions.append(non, ok);
      c.appendChild(actions);
      const motif = el('div', 'motif');
      const champ = el('input'); champ.type = 'text'; champ.maxLength = 200;
      champ.placeholder = 'Motif visible par le contributeur (facultatif)';
      const conf = el('div', 'actions');
      const annuler = el('button', 'bouton second', 'Annuler'); annuler.type = 'button';
      const confirmer = el('button', 'bouton refuser', 'Confirmer le refus'); confirmer.type = 'button';
      conf.append(annuler, confirmer);
      motif.append(champ, conf);
      c.appendChild(motif);
      non.addEventListener('click', () => { motif.classList.add('on'); champ.focus(); });
      annuler.addEventListener('click', () => motif.classList.remove('on'));
      ok.addEventListener('click', () => decider(p, 'acceptee', null, [ok, non]));
      const bloc = el('button', 'bouton refuser', p.genre === 'abus' ? 'Masquer et bloquer l’auteur' : 'Refuser et bloquer l’auteur');
      bloc.type = 'button';
      actions.insertBefore(bloc, ok);
      bloc.addEventListener('click', () => {
        if (!confirm(p.genre === 'abus' ? 'Bloquer cette personne ? Toutes ses pages seront masquées et elle ne pourra plus publier.'
          : 'Refuser, et bloquer cette personne ? Elle ne pourra plus proposer de lieux.')) return;
        decider(p, p.genre === 'abus' ? 'acceptee' : 'refusee', null, [ok, non, bloc], true);
      });
      confirmer.addEventListener('click', () => decider(p, 'refusee', champ.value.trim() || null, [ok, non, confirmer]));
    } else {
      c.appendChild(actions);
    }
    liste.appendChild(c);
  });
  if (points.length === 1) carte.setView(points[0], 17);
  else carte.fitBounds(points, { padding: [30, 30], maxZoom: 17 });
}

async function decider(p, choix, motif, boutons, bloquer) {
  boutons.forEach((b) => { b.disabled = true; });
  try {
    const d = await appel('/propositions/' + p.id + '/decision', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(bloquer ? { statut: choix, motif, bloquer: true } : { statut: choix, motif })
    });
    toast(d.bloque ? 'Auteur bloqué.' : choix === 'acceptee' ? (d.publie ? 'Acceptée et publiée sur la carte.' : d.masque ? 'Photo et texte masqués.' : 'Acceptée.') : 'Refusée.');
    const c = $('p' + p.id); if (c) c.remove();
    if (marqueurs[p.id]) couche.removeLayer(marqueurs[p.id]);
    const n = $('liste').querySelectorAll('.prop').length;
    $('nbAttente').textContent = '(' + n + ')';
    if (!n) $('liste').replaceChildren(el('p', 'vide', 'Rien à vérifier pour le moment.'));
  } catch (e) {
    toast('Échec : ' + e.message);
    boutons.forEach((b) => { b.disabled = false; });
  }
}

function ouvrirEspace() {
  $('connexion').hidden = true; $('espace').hidden = false; $('deconnexion').hidden = false;
  initCarte(); setTimeout(() => carte.invalidateSize(), 50);
  charger();
}
function deconnecter(message) {
  try { sessionStorage.removeItem('repere_admin'); } catch (e) {}
  $('espace').hidden = true; $('deconnexion').hidden = true; $('connexion').hidden = false;
  $('cle').value = '';
  const e = $('erreurConnexion'); e.hidden = !message; e.textContent = message || '';
}
$('entrer').addEventListener('click', async () => {
  const b = $('entrer'); if (b.disabled) return;
  b.disabled = true;
  const v = await SessionAdmin.entrer({ cle: $('cle'), code: $('code'), zoneCode: $('zoneCode'), erreur: $('erreurConnexion') });
  b.disabled = false;
  if (!v) return;
  try { sessionStorage.setItem('repere_admin', v); } catch (e) {}
  ouvrirEspace();
});
['cle', 'code'].forEach((id) => $(id).addEventListener('keydown', (e) => { if (e.key === 'Enter') $('entrer').click(); }));
$('deconnexion').addEventListener('click', () => { SessionAdmin.fermer(cle()); deconnecter(); });
document.querySelectorAll('.onglets button').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('.onglets button').forEach((x) => x.classList.toggle('on', x === b));
  statut = b.dataset.statut; charger();
}));
// Venu de la tuile « pannes » du tableau de bord : on ouvre directement cette liste.
if (location.hash === '#erreurs') {
  statut = 'erreurs';
  document.querySelectorAll('.onglets button').forEach((x) => x.classList.toggle('on', x.dataset.statut === 'erreurs'));
}
if (cle()) ouvrirEspace();
