/* RepèreMaps — carte hors ligne.

   Deux réserves sur le téléphone (Cache API), séparées du cache de l'appli
   pour survivre aux mises à jour :
   - « vues » : ce que la carte a déjà affiché. Se remplit tout seul, limité,
     et évite de retélécharger les mêmes rues à chaque ouverture ;
   - une par ville téléchargée depuis le Profil, gardée jusqu'à ce que la
     personne la supprime.

   La carte demande ses tuiles par un protocole à nous (repere-carte://) :
   cette page répond, depuis la réserve d'abord. Cela marche aussi là où un
   service worker ne voit pas les requêtes de la carte (appli iPhone).
   Rien ici ne touche à la position ni aux données personnelles. */
const CarteHorsLigne = (() => {
  'use strict';
  const PROTOCOLE = 'repere-carte';
  const VUES = 'repere-carte-vues';
  const pack = (v) => 'repere-carte-' + v, cleEtat = (v) => 'repere-pack-' + v;
  const TUILES = 'https://tuiles-production.up.railway.app/';
  // Polices et icônes : copiées dans vendor/carte/, servies par le site ou par l'appli installée.
  const DECOR = 'https://reperemaps.com/vendor/carte/';
  const DECOR_ICI = typeof location === 'undefined' ? DECOR : new URL('vendor/carte/', location.href.split(/[?#]/)[0]).href;
  // Avant la v91 elles venaient d'ailleurs : une ville déjà téléchargée reste complète.
  const DECOR_AVANT = 'https://protomaps.github.io/basemaps-assets/';
  const MAX_VUES = 1500, AGE_MAX = 30 * 86400000;
  // Abidjan, Bingerville, Anyama, Songon, Port-Bouët (ouest, sud, est, nord).
  const ZONE = Object.freeze([-4.20, 5.22, -3.82, 5.52]);
  const ZOOM_MAX = 15, MO_ESTIMES = 18;
  /* Une ville par pays couvert au moins. Hors d'Abidjan : 22 km sur 18 autour
     du centre ; les noms viennent de notre serveur (/lieux/hors-ligne). */
  const autour = (cle, nom, lat, lng) => ({ cle, nom, lat, lng, zone: [lng - 0.10, lat - 0.08, lng + 0.10, lat + 0.08] });
  const VILLES = Object.freeze([{ cle: 'abidjan', nom: 'Abidjan', lat: 5.3200, lng: -4.0170, zone: ZONE },
    autour('accra', 'Accra', 5.5900, -0.1950), autour('bamako', 'Bamako', 12.6300, -7.9900), autour('banjul', 'Banjul', 13.4550, -16.6500),
    autour('bissau', 'Bissau', 11.8650, -15.6100), autour('bouake', 'Bouaké', 7.6900, -5.0300), autour('conakry', 'Conakry', 9.5900, -13.6300),
    autour('cotonou', 'Cotonou', 6.3850, 2.3900), autour('dakar', 'Dakar', 14.7300, -17.4400), autour('freetown', 'Freetown', 8.4600, -13.2200),
    autour('lagos', 'Lagos', 6.5000, 3.3700), autour('lome', 'Lomé', 6.1750, 1.2200), autour('monrovia', 'Monrovia', 6.3000, -10.7500),
    autour('niamey', 'Niamey', 13.5200, 2.1150), autour('nouakchott', 'Nouakchott', 18.0900, -15.9700), autour('ouagadougou', 'Ouagadougou', 12.3700, -1.5200),
    autour('porto-novo', 'Porto-Novo', 6.4900, 2.6200), autour('praia', 'Praia', 14.9250, -23.5100), autour('yamoussoukro', 'Yamoussoukro', 6.8200, -5.2800)].map(Object.freeze));
  const ville = (cle) => VILLES.find((v) => v.cle === cle) || VILLES[0];
  const plusProche = (p) => VILLES.reduce((m, v) => { const d = Math.hypot(v.lat - p.lat, v.lng - p.lng); return d < m.d ? { v, d } : m; }, { v: VILLES[0], d: Infinity }).v;
  const NOMS_ABIDJAN = typeof location === 'undefined' ? null : new URL('data/abidjan-lieux.txt', location.href.split(/[?#]/)[0]).href;
  const NOMS_API = 'https://api-production-0a0674ae.up.railway.app/lieux/hors-ligne/';
  const urlNoms = (v) => (v === 'abidjan' ? NOMS_ABIDJAN : NOMS_API + v);

  const gere = (url) => typeof url === 'string' && (url.startsWith(TUILES) || url.startsWith(DECOR));
  const versProtocole = (url) => (gere(url) ? { url: PROTOCOLE + '://' + url.slice(8) } : undefined);

  const colonne = (lng, z) => Math.floor((lng + 180) / 360 * 2 ** z);
  const rangee = (lat, z) => {
    const r = lat * Math.PI / 180;
    return Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * 2 ** z);
  };
  function tuiles(zone, zoomMax) {
    const l = [];
    for (let z = 0; z <= zoomMax; z++) {
      for (let x = colonne(zone[0], z); x <= colonne(zone[2], z); x++) {
        for (let y = rangee(zone[3], z); y <= rangee(zone[1], z); y++) l.push([z, x, y]);
      }
    }
    return l;
  }
  function adresses(modele, v = 'abidjan') {
    const polices = ['Noto Sans Regular', 'Noto Sans Medium', 'Noto Sans Italic'];
    return ['0-255', '256-511', '8192-8447'].flatMap((p) => polices.map((f) => DECOR + 'fonts/' + encodeURIComponent(f) + '/' + p + '.pbf'))
      .concat(['light', 'dark'].flatMap((t) => ['', '@2x'].flatMap((e) => ['.json', '.png'].map((x) => DECOR + 'sprites/v4/' + t + e + x))))
      .concat(v === 'abidjan' ? NOMS_ABIDJAN || [] : [])
      .concat(tuiles(ville(v).zone, ZOOM_MAX).map(([z, x, y]) => modele.replace('{z}', z).replace('{x}', x).replace('{y}', y)));
  }

  /* ─── Réserves ─── */
  const ouverts = {};
  async function reserve(nom) {
    if (!('caches' in self)) return null;
    try { return await (ouverts[nom] = ouverts[nom] || caches.open(nom)); }
    catch (e) { delete ouverts[nom]; return null; }   // navigation privée : pas de réserve
  }
  // Les espaces des noms de police s'écrivent de deux façons : une seule clé.
  const cle = (url) => new URL(url).href;
  async function garder(nom, url, tampon, type) {
    const c = await reserve(nom);
    if (!c) return false;
    try {
      await c.put(cle(url), new Response(tampon, { headers: { 'Content-Type': type || 'application/octet-stream', 'x-repere-date': String(Date.now()) } }));
      return true;
    } catch (e) { return false; }                      // mémoire pleine
  }
  async function trouver(url) {
    for (const nom of telechargees().map((v) => pack(v.cle)).concat(VUES)) {
      const c = await reserve(nom);
      const r = c && (await c.match(cle(url)).catch(() => null)
        || (url.startsWith(DECOR) && await c.match(cle(DECOR_AVANT + url.slice(DECOR.length))).catch(() => null)));
      if (r) return { reponse: r, vieux: nom === VUES && Date.now() - Number(r.headers.get('x-repere-date')) > AGE_MAX };
    }
    return null;
  }
  let ajouts = 0;
  async function limiter() {
    if (++ajouts % 100) return;
    const c = await reserve(VUES);
    const k = c ? await c.keys() : [];
    if (k.length > MAX_VUES) await Promise.all(k.slice(0, k.length - MAX_VUES + 300).map((x) => c.delete(x)));
  }

  async function reseau(url, signal) {
    const r = await fetch(url.startsWith(DECOR) ? DECOR_ICI + url.slice(DECOR.length) : url, { signal });
    if (!r.ok) { const e = new Error('Carte : HTTP ' + r.status); e.status = r.status; throw e; }
    return { tampon: await r.arrayBuffer(), type: r.headers.get('Content-Type') };
  }
  /* Réserve d'abord : plus rapide, et rien à payer en données. Seule la
     description des tuiles (TileJSON) passe par le réseau quand il répond,
     car elle dit où sont les tuiles. */
  async function lire(url, signal) {
    const description = url.endsWith('.json') && url.startsWith(TUILES);
    const garde = await trouver(url);
    if (garde && !garde.vieux && !description) return garde.reponse.arrayBuffer();
    try {
      let s = signal;
      let minuterie;
      if (garde) {
        // Une copie existe : ne pas faire attendre sur un réseau qui ne répond plus.
        const a = new AbortController();
        minuterie = setTimeout(() => a.abort(), 4000);
        if (signal) signal.addEventListener('abort', () => a.abort());
        s = a.signal;
      }
      const d = await reseau(url, s).finally(() => clearTimeout(minuterie));
      garder(VUES, url, d.tampon.slice(0), d.type).then(limiter).catch(() => {});
      return d.tampon;
    } catch (e) {
      if (garde && !(signal && signal.aborted)) return garde.reponse.arrayBuffer();
      throw e;
    }
  }
  /* Une police qui manque fait échouer toute la tuile dans MapLibre : routes,
     bâtiments, tout reste blanc. On réessaie une fois, puis on rend une police
     vide : quelques noms manquent, la carte reste là. Rien de vide n'est gardé. */
  const POLICE = /\/fonts\/.+\.pbf$/;
  async function lirePolice(url, signal) {
    for (let essai = 0; ; essai++) {
      try { return await lire(url, signal); }
      catch (e) {
        if (signal && signal.aborted) throw e;
        if (e.status === 404 || essai) return new ArrayBuffer(0);
        await new Promise((ok) => setTimeout(ok, 1200));
      }
    }
  }
  /* MapLibre ne redemande jamais une tuile en erreur : un raté du réseau
     laissait un carré vide sur la carte. Trois essais, 20 s chacun au plus. */
  const ATTENTES = [1000, 2500];
  async function lireTuile(url, signal) {
    for (let essai = 0; ; essai++) {
      const a = new AbortController(), arret = () => a.abort();
      const minuterie = setTimeout(arret, 20000);
      if (signal) signal.addEventListener('abort', arret);
      try { return await lire(url, a.signal); }
      catch (e) {
        if ((signal && signal.aborted) || e.status === 404 || essai >= ATTENTES.length
          || (typeof navigator !== 'undefined' && navigator.onLine === false)) throw e;
      } finally { clearTimeout(minuterie); if (signal) signal.removeEventListener('abort', arret); }
      await new Promise((ok) => setTimeout(ok, ATTENTES[essai]));
      if (signal && signal.aborted) throw new DOMException('Annulé', 'AbortError');
    }
  }
  function installer(gl) {
    if (!gl || !gl.addProtocol) return;
    gl.addProtocol(PROTOCOLE, async (params, controle) => {
      const url = 'https://' + params.url.slice(PROTOCOLE.length + 3), signal = controle && controle.signal;
      const tampon = await (POLICE.test(url) ? lirePolice : /\.mvt$/.test(url) ? lireTuile : lire)(url, signal);
      return { data: params.type === 'json' ? JSON.parse(new TextDecoder().decode(tampon)) : tampon };
    });
  }

  /* ─── Télécharger une ville ─── */
  function etat(v = 'abidjan') {
    try { return JSON.parse(localStorage.getItem(cleEtat(v))) || null; } catch (e) { return null; }
  }
  function noter(v, e) {
    try { if (e) localStorage.setItem(cleEtat(v), JSON.stringify(e)); else localStorage.removeItem(cleEtat(v)); } catch (x) { /* stockage refusé */ }
  }
  const telechargees = () => VILLES.filter((v) => etat(v.cle));
  let controle = null, enCoursDe = null;
  /* Les noms d'une ville. Facultatif : une ville dont les lieux ne sont pas
     encore importés garde quand même sa carte. */
  async function garderNoms(v, signal) {
    const r = await fetch(urlNoms(v), { signal, headers: v === 'abidjan' || typeof Api === 'undefined' ? {} : Api.entetes() });
    if (!r.ok) return 0;
    const t = await r.arrayBuffer();
    return await garder(pack(v), urlNoms(v), t, 'text/plain') ? t.byteLength : 0;
  }
  /* suivi(fait, total). Un téléchargement interrompu reprend où il en était. */
  async function telecharger(suivi, v = 'abidjan') {
    if (controle) return;
    const PACK = pack(v);
    const c = await reserve(PACK);
    if (!c) throw new Error('Ce navigateur ne permet pas de garder la carte (navigation privée ?).');
    const a = controle = new AbortController();
    enCoursDe = v;
    try {
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
      const avant = etat(v), reprise = avant && !avant.complet;
      const urlTilejson = TUILES + 'afrique-ouest.json';
      const desc = await reseau(urlTilejson, a.signal);
      const modele = JSON.parse(new TextDecoder().decode(desc.tampon)).tiles[0];
      await garder(PACK, urlTilejson, desc.tampon, 'application/json');
      const liste = adresses(modele, v), deja = new Set(reprise ? (await c.keys()).map((r) => r.url) : []);
      let fait = 0, octets = reprise ? avant.octets || 0 : 0, panne = null;
      const file = liste.slice();
      noter(v, { complet: false, octets, fait });
      const ouvrier = async () => {
        while (file.length && !panne && !a.signal.aborted) {
          const url = file.shift();
          if (!deja.has(cle(url))) {
            for (let essai = 0; ; essai++) {
              try {
                const d = await reseau(url, a.signal);
                if (!await garder(PACK, url, d.tampon, d.type)) throw Object.assign(new Error('Plus assez de place sur le téléphone.'), { fatal: true });
                octets += d.tampon.byteLength;
                break;
              } catch (e) {
                if (e.status === 404) break;             // tuile vide (mer)
                if (e.fatal || a.signal.aborted || essai >= 2) { panne = panne || e; break; }
                await new Promise((ok) => setTimeout(ok, 800 * (essai + 1)));
              }
            }
          }
          if (panne) return;
          fait++;
          if (fait % 25 === 0) noter(v, { complet: false, octets, fait });
          if (suivi) suivi(fait, liste.length);
        }
      };
      await Promise.all(Array.from({ length: 6 }, ouvrier));
      if (a.signal.aborted) { noter(v, { complet: false, octets, fait }); return false; }
      if (panne) {
        noter(v, { complet: false, octets, fait });
        throw panne.fatal ? panne : new Error('Connexion interrompue. Appuyez pour reprendre.');
      }
      if (v !== 'abidjan') octets += await garderNoms(v, a.signal).catch(() => 0);
      noter(v, { complet: true, octets, fait, date: Date.now() });
      return true;
    } finally { controle = null; enCoursDe = null; }
  }
  /* Les noms des villes gardées sur le téléphone ; sans aucune, Abidjan depuis le site. */
  async function noms() {
    const l = [];
    for (const v of telechargees()) {
      const g = await trouver(urlNoms(v.cle));
      if (g) l.push(new TextDecoder().decode(await g.reponse.arrayBuffer()));
    }
    return l.length ? l : [new TextDecoder().decode((await reseau(NOMS_ABIDJAN)).tampon)];
  }
  /* Ville téléchargée avant l'arrivée de ses noms : les ajouter sans rien
     demander, la personne a déjà choisi le hors ligne. */
  async function completer() {
    let n = 0;
    if (controle || navigator.onLine === false) return false;
    for (const v of telechargees()) {
      if (etat(v.cle).complet && !await trouver(urlNoms(v.cle)) && await garderNoms(v.cle).catch(() => 0)) n++;
    }
    return n > 0;
  }

  const arreter = () => { if (controle) controle.abort(); };
  async function supprimer(v = 'abidjan') {
    if (enCoursDe === v) arreter();
    delete ouverts[pack(v)];
    noter(v, null);
    if ('caches' in self) await caches.delete(pack(v));
  }

  async function toutEffacer() {
    arreter();
    for (const v of VILLES) await supprimer(v.cle);
    delete ouverts[VUES];
    if ('caches' in self) await caches.delete(VUES);
  }

  return Object.freeze({ toutEffacer, noms, completer, versProtocole, installer, telecharger, arreter, supprimer, etat, enCours: () => enCoursDe, VILLES, ville, plusProche, telechargees,
    tuiles, adresses, lire, ZONE, ZOOM_MAX, MO_ESTIMES });
})();
if (typeof maplibregl !== 'undefined') CarteHorsLigne.installer(maplibregl);
