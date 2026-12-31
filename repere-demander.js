/* RepèreMaps — comprendre une demande écrite comme on parle.

   « une pharmacie près de moi », « emmène-moi à Cap Sud sans péage », « yop
   selmer après l'église ». Des règles, pas d'IA : rien n'est inventé, on
   cherche seulement dans les lieux réels et avec le vrai calcul de trajet.

   lire(phrase) rend null quand ce n'est pas une phrase : la recherche
   ordinaire s'en occupe. */
const Demander = (() => {
  'use strict';

  const CATS = {
    pharmacie: 'pharmacie pharmacies pharma',
    marche: 'marche marches',
    ecole: 'ecole ecoles lycee lycees college colleges universite',
    sante: 'hopital hopitaux clinique cliniques chu dispensaire medecin docteur centre de sante|centre medical|soins',
    commerce: 'boutique boutiques supermarche supermarches superette magasin magasins centre commercial',
    restaurant: 'restaurant restaurants resto restos maquis garba garbadrome kiosque fast food',
    station: 'station stations station service|station essence|essence|carburant|gasoil|pompe',
    banque: 'banque banques distributeur distributeurs dab guichet|guichet automatique',
    culte: 'eglise eglises mosquee mosquees temple',
    hotel: 'hotel hotels auberge auberges',
    administration: 'mairie commissariat gendarmerie prefecture'
  };
  const PLURIEL = { pharmacie: 'Pharmacies', marche: 'Marchés', ecole: 'Écoles', sante: 'Hôpitaux et cliniques', commerce: 'Boutiques',
    restaurant: 'Maquis et restaurants', station: 'Stations-service', banque: 'Banques', culte: 'Lieux de culte', hotel: 'Hôtels', administration: 'Administrations' };
  // Les expressions de plusieurs mots, puis les mots seuls.
  const PHRASES_CAT = [['centre de sante', 'sante'], ['centre medical', 'sante'], ['centre commercial', 'commerce'], ['fast food', 'restaurant'],
    ['station service', 'station'], ['station essence', 'station'], ['station d essence', 'station'], ['guichet automatique', 'banque'],
    ['distributeur de billets', 'banque'], ['distributeur d argent', 'banque']];
  const MOT_CAT = {};
  Object.keys(CATS).forEach((c) => CATS[c].split(/[ |]/).forEach((m) => { if (!/^(de|centre|medical|commercial|service|fast|food|automatique)$/.test(m)) MOT_CAT[m] = c; }));
  PHRASES_CAT.forEach(([p, c]) => { MOT_CAT[p] = c; });

  // Seulement les raccourcis sans ambiguïté.
  const COURTS = { yop: 'yopougon', yopcity: 'yopougon', treich: 'treichville', bassam: 'grand bassam', yakro: 'yamoussoukro', babi: 'abidjan',
    legliz: 'eglise', leglise: 'eglise', katolik: 'catholique', catho: 'catholique', pharma: 'pharmacie', hopito: 'hopital' };

  const simple = (v) => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[,;.!?:]+(?=\s|$)/g, ' , ').replace(/[^a-z0-9,]+/g, ' ').replace(/\s+/g, ' ').trim();
  const rogner = (s) => s.replace(/^[\s,]+|[\s,]+$/g, '').replace(/\s+/g, ' ');
  const ARTICLE = /^(?:(?:l|la|le|les|un|une|des|du|d|de|mon|ma|a|au|aux|chez|vers) )+/;
  const nu = (s) => rogner(rogner(s).replace(ARTICLE, ''));
  const developper = (s) => s.split(' ').map((m, i, t) => (m === 'bassam' && t[i - 1] === 'grand' ? m : COURTS[m] || m)).join(' ');
  function categorie(s) { const n = nu(s); return Object.prototype.hasOwnProperty.call(MOT_CAT, n) ? MOT_CAT[n] : null; }

  const PROCHE = /\b(?:(?:tout )?(?:pres|proche|a cote|autour) (?:de|d) (?:moi|nous|ici|chez moi)|dans (?:le coin|les environs|le secteur|le quartier)|aux alentours|a proximite|proches?$|(?:l[ae] |les )?plus proches?|par ici|vers ici)\b/;
  const RELATION = /\b(?:derriere|apres?|devant|en face (?:de|du|d|des)|a cote (?:de|du|d|des)|(?:tout )?pres (?:de|du|d|des)|non loin (?:de|du|d|des)|au niveau (?:de|du|d|des)|avant|vers)\b/;
  const POLI = /\b(?:s il (?:te|vous) plait|stp|svp|bonjour|bonsoir|salut|merci|est ce que|(?:tu peux|peux tu|vous pouvez|pouvez vous)|on dit quoi|frere|mon vieux|vieux pere|gars)\b/g;
  // « tu descends à Selmer… tu tournes à gauche » : le lieu compte, pas la manœuvre.
  const MANOEUVRE = /(?: ,)? (?:(?:et |puis |apres )?tu (?:vas )?(?:tourne[sr]?|prends?|prendre|continue[sr]?|avance[sr]?|vois|voir|entre[sr]?)|c est (?:juste |la |le |au )).*$/;
  const DESCENDRE = /^(?:(?:il )?faut|tu(?: vas)?|vous) (?:descend(?:s|re|ez)|viens|venir|arrives?|arriver) (?:a |au |aux |vers )?/;
  const ALLER = /\b(?:(?:je (?:veux|voudrais|dois|vais|cherche a)|on (?:va|veut)|comment(?: faire)?|pour|faut|il faut)(?: y)? ?(?:aller|partir|me rendre|rentrer|arriver)?|aller|(?:emmene|amene|conduis|guide|depose)(?:s)? (?:moi|nous)|(?:le |un |l )?(?:trajet|itineraire|route|chemin)(?: pour| vers| jusqu)?) (?=(?:a|au|aux|chez|vers|de|du|d|depuis|la|le|l|jusqu a)\b)/;
  const CHERCHE = /\b(?:je (?:cherche|veux|voudrais)|(?:trouve|montre|donne|cherche)(?: (?:moi|nous))?|(?:c est )?ou (?:je peux (?:trouver|avoir|acheter)|on (?:peut trouver|trouve)|est|se trouve|se situe|sont|ya|y a|il y a)|(?:c est|ya|y a|il y a) ou|il me faut|(?:j ai )?besoin (?:de|d))\b/;

  const COULEUR = '(?:noir|bleu|vert?|rouge|blanc|gris|marron|jaune|orange|rose)e?';
  const DETAIL = new RegExp('\\b(?:au |a |avec )?(?:portail|portes?|immeuble|maison|cloture|barriere) (?:en fer |de couleur )?' + COULEUR + '\\b|\\b(?:au )?\\d+(?:er|e|eme|ieme) etage\\b|\\brez de chaussee\\b|\\bimmeuble a etages?\\b', 'g');

  function options(s) {
    const o = {}, inconnu = [];
    const prendre = (re, fait) => { s = s.replace(re, (...a) => { fait(a); return ' , '; }); };
    prendre(/\b(?:sans (?:passer par |prendre )?|en evitant |evite[rsz]? )(?:l |les |la |le )?(?:autoroutes?|voies? (?:rapides?|express))\b/g, () => { o.autoroutes = 'eviter'; });
    prendre(/\b(?:sans (?:payer )?|en evitant |evite[rsz]? )(?:de |du |l |le |les )?peages?\b/g, () => { o.sansPeage = true; });
    prendre(/\b(?:sans (?:passer|prendre)(?: par| sur)?|en evitant|evite[rsz]?) ((?:(?!,|\bet\b|\bdepuis\b).)+)/g, (a) => { inconnu.push(rogner(a[1])); });
    prendre(/\b(?:a pieds?|en marchant)\b/g, () => { o.mode = 'pied'; });
    prendre(/\b(?:en|a) moto\b/g, () => { o.mode = 'moto'; });
    prendre(/\b(?:en|a) velo\b/g, () => { o.mode = 'velo'; });
    prendre(/\b(?:en|avec le|avec un|par le|par) (?:bus|gbakas?|wo?r?o ?wo?r?o|sotra|transports?(?: en commun)?|bateau(?: bus)?)\b/g, () => { o.mode = 'transport'; });
    prendre(/\b(?:en|avec un) (?:voiture|taxi|vtc|yango)\b/g, () => { o.mode = 'voiture'; });
    return { s: rogner(s.replace(/(?: ?, ?)+/g, ' , ')), o, inconnu };
  }

  function lire(phrase) {
    let s = simple(phrase);
    if (s.length < 6 || !s.includes(' ')) return null;
    s = rogner(s.replace(POLI, ' '));
    const garde = /\bde garde\b/.test(s);
    s = rogner(s.replace(/\b(?:de garde|ouvert(?:e?s?)(?: maintenant)?)\b/g, ' '));
    const opt = options(s);
    s = opt.s;
    const details = [];
    let parole = false, ici = false;
    s = rogner(s.replace(DETAIL, (m) => { details.push(rogner(m).replace(/^(?:au|a|avec) /, '')); return ' '; }));

    if (DESCENDRE.test(s)) { s = rogner(s.replace(DESCENDRE, '')); s = rogner(s.replace(MANOEUVRE, '')); parole = true; }
    // « y a garba où », « ya pharmacie où ici ».
    let m = s.match(/^(?:il )?y ?a (.+?) ou\b(?: (ici|la))?/);
    if (m) { s = rogner(m[1] + ' ' + s.slice(m[0].length)); parole = true; ici = !/ (?:a|au|vers) /.test(s); }
    // D'où l'on part, quand c'est dit.
    let depart = null, signal = Object.keys(opt.o).length > 0 || opt.inconnu.length > 0 || details.length > 0 || parole, but = 'cherche';
    m = s.match(/^(?:je |on )?quitt(?:e|er|ons) (.+?) (?:pour|je vais|on va|et je vais)(?: aller)? (?:a |au |aux |vers )?(.+)$/);
    if (m) { depart = m[1]; s = m[2]; but = 'aller'; signal = true; }
    else m = s.match(/^(?:je suis|on est|nous sommes) (?:a |au |aux |vers |chez |dans )?(.+?)(?: ,| et| mais)?(?= (?:comment|je (?:veux|voudrais|dois|vais|cherche)|on (?:va|veut)|pour|emmene|amene|ou )\b)/);
    if (m && !depart) { depart = m[1]; s = rogner(s.slice(m[0].length)); signal = true; }
    if ((m = s.match(/\b(?:j ai faim|je veux manger|ou manger|manger)\b/))) { s = rogner(s.replace(m[0], 'restaurant')); signal = true; }
    if ((m = s.match(/\b(?:retirer|prendre) (?:de l |mon )?argent\b/))) { s = rogner(s.replace(m[0], ' banque')); signal = true; but = 'cherche'; }

    const proche = PROCHE.test(s) || ici;
    if (proche) { s = rogner(s.replace(PROCHE, ' ')); signal = true; }

    if ((m = s.match(ALLER))) {
      but = 'aller'; signal = true;
      s = rogner(s.slice(m.index + m[0].length));
    } else if ((m = s.match(/^(?:de|depuis) (.+?) (?:a|au|aux|jusqu a|vers) (.+)$/))) {
      but = 'aller'; signal = true;
    }
    if (but === 'aller') {
      const dv = s.match(/^(?:de|du|depuis|d) (.+?) (?:a|au|aux|jusqu a|vers|pour) (.+)$/) || null;
      if (dv) { depart = depart || dv[1]; s = dv[2]; }
      else if ((m = s.match(/^(.+?) (?:depuis|en partant (?:de|du|d)) (.+)$/))) { s = m[1]; depart = depart || m[2]; }
      s = s.replace(/^jusqu /, '');
    }
    if ((m = s.match(CHERCHE))) { signal = true; s = rogner(s.slice(m.index + m[0].length)); }

    // « pharmacie près de Cap Sud », « Selmer après l'église ».
    let zone = null;
    m = s.match(RELATION);
    if (m) {
      const avant = nu(s.slice(0, m.index)), apres = nu(s.slice(m.index + m[0].length));
      if (apres) {
        signal = true;
        if (categorie(avant)) { s = avant; zone = apres; }        // un genre de lieu, autour d'un repère
        else { s = apres; zone = avant || null; }                 // un repère, dans un quartier
      }
    }
    s = nu(s);
    // « l'église à Angré », « marché de Cocody » : le quartier vient en second.
    if (!zone && (m = s.match(/^(.+?)(?: ,| a| au| aux| dans| de| du| d) (.+)$/)) && categorie(m[1])) {
      zone = nu(m[2]);
      if (/\b(?:a|au|aux|dans|,)$/.test(m[0].slice(0, m[0].length - m[2].length).trim())) signal = true;
      else if (!signal) return null;                              // « Marché de Cocody » est aussi un nom
      else { s = nu(s); return fin(s, null, m[1], zone); }
      s = nu(m[1]);
    }
    return fin(s, zone);

    function fin(lieu, z, genre, zGenre) {
      if (!signal || !lieu && !proche) return null;
      const r = { but: proche && but !== 'aller' ? 'proche' : but, categorie: categorie(lieu), lieu: developper(lieu),
        zone: z ? developper(rogner(z.replace(/ ,/g, ' '))) : null, depart: depart ? developper(nu(depart)) : null, proche, garde, details,
        options: opt.o, inconnu: opt.inconnu };
      // Nom possible d'abord, genre et quartier si ce nom n'existe pas.
      if (genre) r.sinon = { categorie: categorie(genre), zone: developper(zGenre) };
      if (r.categorie && !r.zone) r.proche = true;
      if (!r.lieu) return null;
      return r;
    }
  }

  /* ─── Chercher vraiment ─────────────────────────────────────────── */
  const pt = (l) => ({ lat: Number(l.lat), lng: Number(l.lng) });
  const metres = (a, b) => Math.hypot((a.lat - b.lat) * 110574, (a.lng - b.lng) * 110850);
  const AUTOUR_M = 6000;

  async function noms(q, pos) {
    const l = ((await Api.lieux(q, 12, pos)).lieux || []);
    return { exacts: l.filter((x) => !x.approche), proches: l.filter((x) => x.approche) };
  }
  /* Un quartier, une ville ou un lieu connu, pour chercher autour. */
  async function situer(z, pos) {
    const essais = [z];
    const mots = z.split(' ').filter((m) => m.length > 2);
    if (mots.length > 1) essais.push(mots.slice(1).join(' '), mots[0]);
    for (const e of essais) {
      const { exacts, proches } = await noms(e, pos);
      const n = simple(e);
      const l = exacts.find((x) => x.categorie === 'localite' && nu(simple(x.nom)) === nu(n)) || exacts.find((x) => nu(simple(x.nom)) === nu(n)) ||
        exacts.find((x) => x.categorie === 'localite') || villesRegionales(e)[0] || exacts[0] || (e === z ? null : proches[0]);
      if (l) return Object.assign(pt(l), { nom: l.nom });
    }
    return null;
  }
  async function autour(cat, p) {
    for (const rayon of [1500, 5000]) {
      const l = (await Api.lieuxPlusProches(p.lat, p.lng, rayon, cat, 12)).lieux || [];
      if (l.length >= 3 || rayon === 5000) return l;
    }
  }

  /* Rend { titre, lieux, notes, depart, but } ou null : la recherche ordinaire
     prend alors le relais. « position() » demande le GPS seulement si besoin. */
  async function repondre(c, position) {
    const notes = [];
    let depart = null, pos = positionRecherche();
    if (c.depart) {
      // « à Angré derrière la Sodeci » : la Sodeci, dans Angré.
      const m = c.depart.match(RELATION), ou = m && nu(c.depart.slice(0, m.index)), quoi = m && nu(c.depart.slice(m.index + m[0].length));
      if (quoi) {
        const z = ou ? await situer(ou, pos) : null, r = await noms(quoi, z || pos);
        const l = r.exacts.concat(r.proches).find((x) => !z || metres(pt(x), z) < AUTOUR_M);
        depart = l ? Object.assign(pt(l), { nom: l.nom }) : z;
      } else depart = await situer(c.depart, pos);
      if (depart) pos = depart; else notes.push('Je ne trouve pas « ' + c.depart + ' » : départ de votre position.');
    }
    let lieux = [], titre;
    const parGenre = async (cat, zone) => {
      let centre = null, ou;
      if (zone) {
        centre = await situer(zone, pos);
        if (!centre) return false;
        ou = 'vers ' + centre.nom;
      } else if (depart) { centre = depart; ou = 'vers ' + depart.nom; }
      else { centre = await position(); ou = 'près de vous'; }
      lieux = await autour(cat, centre);
      titre = PLURIEL[cat] + ' ' + ou;
      if (!lieux.length) notes.push('Aucun lieu de ce genre connu à moins de 5 km.');
      return true;
    };
    if (c.categorie) {
      if (!await parGenre(c.categorie, c.zone)) return null;
      if (c.garde) notes.unshift('Je ne sais pas lesquelles sont de garde. Appelez avant de vous déplacer.');
    } else {
      const zone = c.zone ? await situer(c.zone, pos) : null;
      const cherche = async (q, p) => {
        const r = await noms(q, p);
        const pres = (l) => (zone ? l.filter((x) => metres(pt(x), zone) < AUTOUR_M) : l);
        return pres(r.exacts).length ? pres(r.exacts) : pres(r.proches);
      };
      lieux = await cherche(c.lieu, zone || pos);
      if (!lieux.length && zone) { lieux = [Object.assign({ libelle: 'Quartier cité', categorie: 'localite' }, zone)]; notes.push('Je ne trouve pas « ' + c.lieu + ' » dans ce secteur.'); }
      titre = c.but === 'aller' ? 'Où aller ?' : zone ? 'Vers ' + zone.nom : 'Lieux trouvés';
      if (!lieux.length && c.sinon) { if (!await parGenre(c.sinon.categorie, c.sinon.zone)) return null; }
      // « Sodeci à Angré » : le nom d'abord en entier, puis coupé en deux.
      if (!lieux.length) {
        const m = c.lieu.match(/^(.+) (?:a|au|aux|dans|vers|,) (.+)$/);
        const z = m && await situer(m[2], pos);
        if (z) {
          const r = await noms(m[1], z), l = (r.exacts.length ? r.exacts : r.proches).filter((x) => metres(pt(x), z) < AUTOUR_M);
          lieux = l; titre = 'Vers ' + z.nom;
        }
      }
      if (!lieux.length) return null;
      if (zone && c.but !== 'aller' && !notes.length) notes.push('Voici le repère cité, pas la porte exacte.');
    }
    if (c.but === 'aller' && lieux.length && c.categorie) titre = 'Où aller ? ' + titre;
    c.inconnu.forEach((x) => notes.push('Je ne sais pas encore éviter « ' + x + ' ».'));
    return { titre, lieux, notes, depart, but: c.but, options: c.options };
  }

  /* ─── Phrases partagées, seulement après un oui ─────────────────── */
  const accord = () => Store.lire('phrases', null);
  const nettoyer = (t) => String(t).replace(/\S+@\S+/g, ' ').replace(/https?:\/\/\S+/g, ' ')
    .replace(/\b(?:[A-Z]{2}-)?[A-Z]{2,4}-(?:[A-Z]{3,5}-)?[A-Z0-9]{5,10}\b/gi, ' ')
    .replace(/\+?\d(?:[\s.-]*\d){5,}/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
  let derniere = '';
  function envoyer(texte, but, resultats) {
    const t = nettoyer(texte);
    if (accord() !== true || t.length < 3 || t === derniere || !Mesure.permis() || navigator.onLine === false) return;
    derniere = t;
    Api.poster('/phrases', { texte: t, but, resultats }).catch(() => {});
  }
  function choisir(oui) { Store.ecrire('phrases', !!oui); }

  return Object.freeze({ lire, repondre, genre: (q) => categorie(simple(q)), accord, choisir, envoyer, nettoyer });
})();
