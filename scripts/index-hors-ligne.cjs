/* Fabrique data/abidjan-lieux.txt : les noms de lieux, quartiers et rues
   d'Abidjan pour la recherche sans réseau (repere-recherche-locale.js).

   Source : nos tuiles Protomaps, donc OpenStreetMap (ODbL). Rien n'est ajouté.
   Usage : node scripts/index-hors-ligne.cjs chemin/vers/carte.pmtiles
   (paquet « pmtiles » : variable REPERE_PMTILES_MODULE ou node_modules). */
'use strict';
const fs = require('node:fs'), path = require('node:path');
const { VectorTile } = require('@mapbox/vector-tile');
const pbf = require('pbf');
const Pbf = pbf.default || pbf;
const { PMTiles } = require(process.env.REPERE_PMTILES_MODULE || 'pmtiles');

const ZONE = [-4.20, 5.22, -3.82, 5.52], Z = 15;   // même emprise que repere-horsligne.js
// Genre OSM → [libellé, catégorie de l'appli].
const G = {};
const mettre = (cat, table) => Object.entries(table).forEach(([k, l]) => { G[k] = [l, cat]; });
mettre('pharmacie', { pharmacy: 'Pharmacie' });
mettre('marche', { marketplace: 'Marché' });
mettre('ecole', { school: 'École', college: 'Collège', university: 'Université', kindergarten: 'Maternelle', driving_school: 'Auto-école', library: 'Bibliothèque' });
mettre('sante', { hospital: 'Hôpital', clinic: 'Clinique', doctors: 'Centre de santé', dentist: 'Dentiste', optician: 'Opticien' });
mettre('restaurant', { restaurant: 'Restaurant', fast_food: 'Restauration rapide', cafe: 'Café', food_court: 'Restaurants', bar: 'Bar', pub: 'Maquis / bar', biergarten: 'Maquis / bar', ice_cream: 'Glacier' });
mettre('station', { fuel: 'Station-service' });
mettre('banque', { bank: 'Banque', atm: 'Distributeur', bureau_de_change: 'Bureau de change' });
mettre('', { bus_stop: 'Arrêt de bus', bus_station: 'Gare routière', ferry_terminal: 'Gare lagunaire', place_of_worship: 'Lieu de culte', police: 'Police', post_office: 'Poste', townhall: 'Mairie',
  hotel: 'Hôtel', guest_house: 'Maison d’hôtes', hostel: 'Auberge', motorway_junction: 'Échangeur', park: 'Parc', stadium: 'Stade', sports_centre: 'Centre sportif', pitch: 'Terrain de sport',
  cinema: 'Cinéma', theatre: 'Théâtre', museum: 'Musée', nightclub: 'Boîte de nuit', community_centre: 'Centre communautaire', social_facility: 'Centre social', embassy: 'Ambassade', courthouse: 'Tribunal',
  fire_station: 'Pompiers', cemetery: 'Cimetière', airport: 'Aéroport', aerodrome: 'Aéroport', parking: 'Parking', toilets: 'Toilettes', attraction: 'Site à visiter', car_wash: 'Lavage auto' });
mettre('commerce', { supermarket: 'Supermarché', mall: 'Centre commercial', bakery: 'Boulangerie', convenience: 'Boutique', kiosk: 'Kiosque', money_transfer: 'Transfert d’argent', hairdresser: 'Coiffeur', beauty: 'Salon de beauté',
  tailor: 'Couture', dressmaker: 'Couture', clothes: 'Vêtements', hardware: 'Quincaillerie', car_repair: 'Garage', motorcycle_repair: 'Garage moto', tyres: 'Pneus', mobile_phone: 'Téléphonie', dry_cleaning: 'Pressing', laundry: 'Laverie',
  butcher: 'Boucherie', seafood: 'Poissonnerie', pastry: 'Pâtisserie', books: 'Librairie', stationery: 'Papeterie', copyshop: 'Imprimerie', internet_cafe: 'Cyber café', furniture: 'Meubles', electronics: 'Électronique',
  cosmetics: 'Cosmétiques', alcohol: 'Boissons', beverages: 'Boissons', gas: 'Gaz', car: 'Vente de voitures', car_rental: 'Location de voitures', travel_agency: 'Agence de voyage' });
const IGNORER = new Set(['yes', 'residential', 'industrial', 'commercial', 'administrative', 'artwork', 'hunting_stand', 'level_crossing', 'construction', 'forest', 'farm', 'apartment', 'shelter', 'vending_machine', 'bench', 'waste_basket']);
const DEFAUT = ['Commerce', 'commerce'];

const X = (l) => Math.floor((l + 180) / 360 * 2 ** Z);
const Y = (a) => { const r = a * Math.PI / 180; return Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * 2 ** Z); };
const norme = (v) => String(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const metres = (a, b) => Math.hypot((a.lat - b.lat) * 110574, (a.lng - b.lng) * 110850);

(async () => {
  const fd = fs.openSync(process.argv[2], 'r');
  const carte = new PMTiles({ getKey: () => 'carte', getBytes: async (o, l) => {
    const b = Buffer.alloc(l), n = fs.readSync(fd, b, 0, l, o);
    return { data: b.buffer.slice(b.byteOffset, b.byteOffset + n) };
  } });
  const lieux = [], quartiers = [], rues = new Map();
  const dedans = (p) => p.lng >= ZONE[0] && p.lng <= ZONE[2] && p.lat >= ZONE[1] && p.lat <= ZONE[3];
  for (let x = X(ZONE[0]); x <= X(ZONE[2]); x++) for (let y = Y(ZONE[3]); y <= Y(ZONE[1]); y++) {
    const t = await carte.getZxy(Z, x, y);
    if (!t) continue;
    const v = new VectorTile(new Pbf(new Uint8Array(t.data)));
    for (const couche of ['places', 'pois', 'roads']) {
      const l = v.layers[couche];
      for (let i = 0; l && i < l.length; i++) {
        const f = l.feature(i), q = f.properties;
        const nom = String(q['name:fr'] || q.name || '').replace(/[\t\r\n]+/g, ' ').trim().slice(0, 80);
        if (nom.length < 2) continue;
        const g = f.toGeoJSON(x, y, Z).geometry;
        let c = g.coordinates;
        if (couche === 'roads') { while (Array.isArray(c[0][0])) c = c[0]; c = c[Math.floor(c.length / 2)]; }
        else while (Array.isArray(c[0])) c = c[0];
        const p = { nom, lng: c[0], lat: c[1], n: norme(nom) };
        if (!p.n || !dedans(p)) continue;
        if (couche === 'places') {
          if (/farm|isolated_dwelling/.test(q.kind_detail)) continue;
          p.genre = ['village', 'hamlet', 'town'].includes(q.kind_detail) ? 'Localité' : q.kind_detail === 'city' ? 'Ville' : 'Quartier';
          p.grand = ['suburb', 'quarter', 'city', 'town'].includes(q.kind_detail);
          p.cat = 'localite'; quartiers.push(p);
        } else if (couche === 'pois') {
          if (IGNORER.has(q.kind)) continue;
          [p.genre, p.cat] = G[q.kind] || DEFAUT; lieux.push(p);
        } else {
          p.genre = 'Rue'; p.cat = 'rue';
          // Une rue est coupée en dizaines de tronçons : un seul point par rue et par secteur (2 km).
          const deja = rues.get(p.n) || [];
          if (!deja.some((d) => metres(d, p) < 2000)) { deja.push(p); rues.set(p.n, deja); }
        }
      }
    }
  }
  // Le même objet revient dans les tuiles voisines.
  const uniques = (l, rayon) => { const vus = new Map(); return l.filter((p) => { const k = p.n + '|' + p.genre, d = vus.get(k) || []; if (d.some((o) => metres(o, p) < rayon)) return false; d.push(p); vus.set(k, d); return true; }); };
  const Q = uniques(quartiers, 1500), tout = Q.concat(uniques(lieux, 25), Array.from(rues.values()).flat());
  // Quartier le plus proche, comme repère de lecture (« vers Angré »).
  const noms = [''], rangs = new Map([['', 0]]);
  const vers = (p) => {
    let mieux = null, d = 1800;
    Q.forEach((q) => { if (q === p) return; const m = metres(p, q) * (q.grand ? 0.8 : 1); if (m < d) { d = m; mieux = q.nom; } });
    if (!mieux || norme(mieux) === p.n) return 0;
    if (!rangs.has(mieux)) { rangs.set(mieux, noms.length); noms.push(mieux); }
    return rangs.get(mieux);
  };
  const genres = [], rg = new Map();
  const genre = (p) => { const k = p.genre + '|' + p.cat; if (!rg.has(k)) { rg.set(k, genres.length); genres.push(k); } return rg.get(k); };
  const lignes = tout.map((p) => [p.nom, genre(p), vers(p), Math.round((p.lat - ZONE[1]) * 1e5), Math.round((p.lng - ZONE[0]) * 1e5)].join('\t'));
  const sortie = path.join(__dirname, '..', 'data', 'abidjan-lieux.txt');
  fs.writeFileSync(sortie, ['1\t© les contributeurs OpenStreetMap, licence ODbL\t' + ZONE[1] + '\t' + ZONE[0], genres.join('\t'), noms.join('\t')].concat(lignes).join('\n') + '\n');
  console.log(tout.length + ' noms : ' + Q.length + ' quartiers, ' + Array.from(rues.values()).flat().length + ' rues ; ' + (fs.statSync(sortie).size / 1e6).toFixed(2) + ' Mo, compressé ' +
    (require('node:zlib').gzipSync(fs.readFileSync(sortie)).length / 1e6).toFixed(2) + ' Mo');
})();
