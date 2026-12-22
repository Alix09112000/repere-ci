/* RepèreMaps — carte hors ligne.

   Deux réserves sur le téléphone (Cache API), séparées du cache de l'appli
   pour survivre aux mises à jour :
   - « vues » : ce que la carte a déjà affiché. Se remplit tout seul, limité,
     et évite de retélécharger les mêmes rues à chaque ouverture ;
   - « abidjan » : toute la zone d'Abidjan, téléchargée à la demande depuis
     le Profil, gardée jusqu'à ce que la personne la supprime.

   La carte demande ses tuiles par un protocole à nous (repere-carte://) :
   cette page répond, depuis la réserve d'abord. Cela marche aussi là où un
   service worker ne voit pas les requêtes de la carte (appli iPhone).
   Rien ici ne touche à la position ni aux données personnelles. */
const CarteHorsLigne = (() => {
  'use strict';
  const PROTOCOLE = 'repere-carte';
  const PACK = 'repere-carte-abidjan', VUES = 'repere-carte-vues', CLE = 'repere-pack-abidjan';
  const TUILES = 'https://tuiles-production.up.railway.app/';
  const DECOR = 'https://protomaps.github.io/basemaps-assets/';
  const MAX_VUES = 1500, AGE_MAX = 30 * 86400000;
  // Abidjan, Bingerville, Anyama, Songon, Port-Bouët (ouest, sud, est, nord).
  const ZONE = Object.freeze([-4.20, 5.22, -3.82, 5.52]);
  const ZOOM_MAX = 15, MO_ESTIMES = 18;
  // Noms de lieux d'Abidjan pour la recherche sans réseau (sur notre site).
  const NOMS = typeof location === 'undefined' ? null : new URL('data/abidjan-lieux.txt', location.href.split(/[?#]/)[0]).href;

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
  function adresses(modele) {
    const polices = ['Noto Sans Regular', 'Noto Sans Medium', 'Noto Sans Italic'];
    return ['0-255', '256-511', '8192-8447'].flatMap((p) => polices.map((f) => DECOR + 'fonts/' + encodeURIComponent(f) + '/' + p + '.pbf'))
      .concat(['light', 'dark'].flatMap((t) => ['', '@2x'].flatMap((e) => ['.json', '.png'].map((x) => DECOR + 'sprites/v4/' + t + e + x))))
      .concat(NOMS || [])
      .concat(tuiles(ZONE, ZOOM_MAX).map(([z, x, y]) => modele.replace('{z}', z).replace('{x}', x).replace('{y}', y)));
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
    for (const nom of [PACK, VUES]) {
      const c = await reserve(nom);
      const r = c && await c.match(cle(url)).catch(() => null);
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
    const r = await fetch(url, { signal });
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
  function installer(gl) {
    if (!gl || !gl.addProtocol) return;
    gl.addProtocol(PROTOCOLE, async (params, controle) => {
      const tampon = await lire('https://' + params.url.slice(PROTOCOLE.length + 3), controle && controle.signal);
      return { data: params.type === 'json' ? JSON.parse(new TextDecoder().decode(tampon)) : tampon };
    });
  }

  /* ─── Télécharger Abidjan ─── */
  function etat() {
    try { return JSON.parse(localStorage.getItem(CLE)) || null; } catch (e) { return null; }
  }
  function noter(v) {
    try { if (v) localStorage.setItem(CLE, JSON.stringify(v)); else localStorage.removeItem(CLE); } catch (e) { /* stockage refusé */ }
  }
  let controle = null;
  /* suivi(fait, total). Un téléchargement interrompu reprend où il en était. */
  async function telecharger(suivi) {
    if (controle) return;
    const c = await reserve(PACK);
    if (!c) throw new Error('Ce navigateur ne permet pas de garder la carte (navigation privée ?).');
    const a = controle = new AbortController();
    try {
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
      const avant = etat(), reprise = avant && !avant.complet;
      const urlTilejson = TUILES + 'afrique-ouest.json';
      const desc = await reseau(urlTilejson, a.signal);
      const modele = JSON.parse(new TextDecoder().decode(desc.tampon)).tiles[0];
      await garder(PACK, urlTilejson, desc.tampon, 'application/json');
      const liste = adresses(modele), deja = new Set(reprise ? (await c.keys()).map((r) => r.url) : []);
      let fait = 0, octets = reprise ? avant.octets || 0 : 0, panne = null;
      const file = liste.slice();
      noter({ complet: false, octets, fait });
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
          if (fait % 25 === 0) noter({ complet: false, octets, fait });
          if (suivi) suivi(fait, liste.length);
        }
      };
      await Promise.all(Array.from({ length: 6 }, ouvrier));
      if (a.signal.aborted) { noter({ complet: false, octets, fait }); return false; }
      if (panne) {
        noter({ complet: false, octets, fait });
        throw panne.fatal ? panne : new Error('Connexion interrompue. Appuyez pour reprendre.');
      }
      noter({ complet: true, octets, fait, date: Date.now() });
      return true;
    } finally { controle = null; }
  }
  /* Le fichier des noms : la copie du téléphone, sinon le site. */
  async function noms() {
    const g = await trouver(NOMS);
    return new TextDecoder().decode(g ? await g.reponse.arrayBuffer() : (await reseau(NOMS)).tampon);
  }
  /* Carte téléchargée avant l'arrivée de la recherche hors ligne : ajouter les
     noms (0,5 Mo) sans rien demander, la personne a déjà choisi le hors ligne. */
  async function completer() {
    const e = etat();
    if (!e || !e.complet || controle || navigator.onLine === false || await trouver(NOMS)) return false;
    const d = await reseau(NOMS);
    return garder(PACK, NOMS, d.tampon, d.type);
  }

  const arreter = () => { if (controle) controle.abort(); };
  async function supprimer() {
    arreter();
    delete ouverts[PACK];
    noter(null);
    if ('caches' in self) await caches.delete(PACK);
  }

  async function toutEffacer() {
    await supprimer();
    delete ouverts[VUES];
    if ('caches' in self) await caches.delete(VUES);
  }

  return Object.freeze({ toutEffacer, noms, completer, versProtocole, installer, telecharger, arreter, supprimer, etat, enCours: () => !!controle,
    tuiles, adresses, lire, ZONE, ZOOM_MAX, MO_ESTIMES });
})();
if (typeof maplibregl !== 'undefined') CarteHorsLigne.installer(maplibregl);
