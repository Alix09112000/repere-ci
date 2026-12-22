/* RepèreMaps — recherche et lieux sans réseau, dans les villes téléchargées.

   Abidjan : data/abidjan-lieux.txt (fabriqué par scripts/index-hors-ligne.cjs à
   partir d'OpenStreetMap, ODbL), gardé avec la carte hors ligne. Sert de
   relais quand notre serveur ne répond pas : même forme de réponse que l'API,
   donc les écrans n'ont rien à savoir. La recherche se fait sur le téléphone ;
   ce qui est tapé ne part nulle part. */
const RechercheLocale = (() => {
  'use strict';
  const PETITS = new Set(['de', 'du', 'des', 'la', 'le', 'les', 'l', 'd', 'a', 'au', 'aux', 'et']);

  // « 8ᵉ tranche » se cherche « 8e tranche ».
  const norme = (v) => normaliserRecherche(String(v).replace(/ᵉ/g, 'e'));
  const sansArticle = (n) => n.replace(/^ (?:le|la|les|l) (?=\S)/, ' ');

  function lire(texte) {
    const l = texte.split('\n');
    const [version, , lat0, lng0] = l[0].split('\t');
    if (version !== '1') throw new Error('Index hors ligne illisible.');
    const genres = l[1].split('\t').map((g) => g.split('|')), secteurs = l[2].split('\t');
    const items = [];
    for (let i = 3; i < l.length; i++) {
      const c = l[i].split('\t');
      if (c.length < 5) continue;
      const g = genres[c[1]] || ['Lieu', ''];
      items.push({ nom: c[0], libelle: g[0], categorie: g[1], secteur: secteurs[c[2]] || '',
        lat: Number(lat0) + c[3] / 1e5, lng: Number(lng0) + c[4] / 1e5, n: ' ' + norme(c[0]),
        t: ' ' + norme(g[0] + ' ' + (secteurs[c[2]] || '')), g: norme(g[0]) });
    }
    return { items, mots: null };
  }

  const metres = (a, lat, lng) => Math.hypot((a.lat - lat) * 110574, (a.lng - lng) * 110850);

  /* Mots du nom proches d'un mot mal écrit (« siporeks » → « siporex »).
     Calculé sur les mots différents, pas sur chaque lieu : reste rapide. */
  function motsProches(index, mot) {
    if (!index.mots) {
      index.mots = new Set();
      index.items.forEach((x) => (x.n + x.t).split(' ').forEach((m) => { if (m.length > 2) index.mots.add(m); }));
    }
    const tol = mot.length < 4 ? 0 : mot.length <= 6 ? 1 : 2;
    const l = [];
    if (tol) index.mots.forEach((m) => { if (Math.abs(m.length - mot.length) <= tol && distanceEdition(mot, m, tol) <= tol) l.push(' ' + m); });
    return l.slice(0, 40);
  }

  function chercher(index, saisie, limite, pos) {
    const q = norme(saisie);
    let mots = q.split(' ').filter((m) => m && !PETITS.has(m));
    if (!mots.length) mots = q.split(' ').filter(Boolean);
    if (!mots.length) return [];
    const parcourir = (variantes, approche) => {
      const l = [];
      index.items.forEach((x) => {
        let dansNom = 0;
        for (const v of variantes) {
          if (v.some((m) => x.n.includes(m))) dansNom++;
          else if (!v.some((m) => x.t.includes(m))) return;
        }
        // Un quartier ou un nom exact d'abord, puis ce qui est près.
        const nom = sansArticle(x.n), d = pos ? metres(x, pos.lat, pos.lng) : null;
        let s;
        if (x.g === q) s = d === null ? 0 : d / 1500;      // « pharmacie » : les plus proches
        else {
          s = (variantes.length - dansNom) * 20 + (nom === ' ' + q ? 0 : nom.startsWith(' ' + q) ? 8 : 16);
          if (x.categorie === 'localite') s -= 12; else if (x.categorie === 'rue') s += 2;
          if (x.g === 'arret de bus' || x.g === 'echangeur') s += 9;   // après le lieu lui-même
          if (d !== null) s += Math.min(10, d / 2500);
        }
        l.push({ x, s, d, approche });
      });
      return l;
    };
    // Début de mot : « phar » trouve Pharmacie, mais « ali » ne trouve pas « Kali ».
    let l = parcourir(mots.map((m) => [' ' + m]), false);
    if (!l.length) {
      const v = mots.map((m) => [' ' + m].concat(motsProches(index, m)));
      l = parcourir(v, true);
    }
    l.sort((a, b) => a.s - b.s || a.x.nom.length - b.x.nom.length);
    // Les arrêts d'un même carrefour portent le même nom : un seul suffit.
    const vus = [];
    l = l.filter(({ x }) => {
      if (vus.length >= (limite || 12) || vus.some((v) => v.n === x.n && v.g === x.g && metres(v, x.lat, x.lng) < 600)) return false;
      vus.push(x);
      return true;
    });
    return l.map(({ x, d, approche }) => ({ nom: x.nom, libelle: x.libelle, categorie: x.categorie,
      commune: x.secteur && x.categorie !== 'localite' ? 'vers ' + x.secteur : null, lat: x.lat, lng: x.lng, approche,
      distance_m: d === null ? null : Math.round(d) }));
  }

  function autour(index, lat, lng, rayon, categorie, limite) {
    return index.items.filter((x) => x.categorie !== 'rue' && x.categorie !== 'localite' && (!categorie || x.categorie === categorie))
      .map((x) => ({ x, d: metres(x, lat, lng) })).filter((o) => o.d <= rayon)
      .sort((a, b) => a.d - b.d).slice(0, limite || 200)
      .map(({ x, d }) => ({ nom: x.nom, libelle: x.libelle, categorie: x.categorie || 'autre', lat: x.lat, lng: x.lng, distance_m: Math.round(d) }));
  }

  let promesse = null;
  function charger() {
    promesse = promesse || CarteHorsLigne.noms().then((l) => l.map(lire))
      .then((l) => (l.length === 1 ? l[0] : { items: l.flatMap((x) => x.items), mots: null })).catch((e) => { promesse = null; throw e; });
    return promesse;
  }
  /* Relais de l'API : si l'index manque aussi, c'est l'erreur d'origine qui remonte. */
  async function relais(erreur, faire) {
    if (erreur && erreur.name === 'AbortError') throw erreur;
    let index;
    try { index = await charger(); } catch (e) { throw erreur; }
    return { lieux: faire(index), local: true };
  }
  return Object.freeze({ lire, chercher, autour, oublier() { promesse = null; },
    lieux: (erreur, q, limite, pos) => relais(erreur, (i) => chercher(i, q, limite, pos)),
    proches: (erreur, lat, lng, rayon, cat) => relais(erreur, (i) => autour(i, lat, lng, rayon, cat)) });
})();
