/* RepèreMaps — écran « Trajets », sur le modèle de Google Maps :
   départ (« Votre position » par défaut) et destination, bouton d'inversion,
   modes, raccourcis Domicile / Travail / Mes lieux, et recherches récentes.
   Tout reste sur l'appareil (localStorage, préfixe rc_). Aucune donnée
   n'est envoyée au serveur en dehors des recherches de lieux habituelles. */

/* Historique des destinations, utilisable sans l'écran (tracerTrajet l'alimente). */
const TrajetsRecents = (() => {
  'use strict';
  const MAX = 12;
  // Number(null) vaut 0 : une coordonnée absente ne doit pas devenir (0, 0).
  const nombre = (v, borne) => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '')) &&
    Number.isFinite(Number(v)) && Math.abs(Number(v)) <= borne;
  const valide = (l) => !!l && nombre(l.lat, 90) && nombre(l.lng, 180);
  // Deux entrées à moins de ~40 m désignent le même endroit.
  const meme = (a, b) => Math.abs(a.lat - b.lat) < 0.0004 && Math.abs(a.lng - b.lng) < 0.0004;
  function liste() {
    const l = Store.lire('trajets_recents', []);
    return Array.isArray(l) ? l.filter(valide) : [];
  }
  function ajouter(lieu) {
    if (!valide(lieu)) return;
    const e = { nom: String(lieu.nom || 'Lieu').slice(0, 120), sous: lieu.sous ? String(lieu.sous).slice(0, 160) : '',
      lat: Number(lieu.lat), lng: Number(lieu.lng), t: Date.now() };
    Store.ecrire('trajets_recents', [e].concat(liste().filter((x) => !meme(x, e))).slice(0, MAX));
  }
  function retirer(index) {
    const l = liste(); l.splice(index, 1); Store.ecrire('trajets_recents', l);
  }
  return Object.freeze({ liste, ajouter, retirer, MAX });
})();

const RaccourcisTrajet = (() => {
  'use strict';
  const CLES = { domicile: 'raccourci_domicile', travail: 'raccourci_travail' };
  function lire(type) {
    const v = Store.lire(CLES[type], null);
    return v && typeof v.lat === 'number' && typeof v.lng === 'number' &&
      Number.isFinite(v.lat) && Number.isFinite(v.lng) ? v : null;
  }
  function ecrire(type, lieu) {
    Store.ecrire(CLES[type], { nom: String(lieu.nom || '').slice(0, 120),
      sous: lieu.sous ? String(lieu.sous).slice(0, 160) : '', lat: Number(lieu.lat), lng: Number(lieu.lng) });
  }
  function effacer(type) { try { localStorage.removeItem('rc_' + CLES[type]); } catch (e) {} }
  return Object.freeze({ lire, ecrire, effacer });
})();

(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const ecran = $('ecranTrajets');
  if (!ecran) return;
  const MA_POSITION = Object.freeze({ position: true, nom: 'Votre position' });
  const NOMS = { domicile: 'Domicile', travail: 'Travail' };
  const etat = { depart: MA_POSITION, arrivee: null, champ: 'arrivee', definir: null, choisir: null, etapes: [] };
  let numero = 0, minuteur = null;

  const champ = (c) => $(c === 'depart' ? 'trDepart' : 'trArrivee');
  const icone = (nom, t) => Icones.svg(nom, t || 18);

  function libelle(l) { return l ? (l.position ? 'Votre position' : String(l.nom || 'Lieu')) : ''; }
  function majChamps() {
    $('trDepart').value = libelle(etat.depart);
    $('trArrivee').value = libelle(etat.arrivee);
    $('trDepart').classList.toggle('repere-tr-position', !!(etat.depart && etat.depart.position));
    $('trArrivee').classList.toggle('repere-tr-position', !!(etat.arrivee && etat.arrivee.position));
    const titre = etat.definir ? 'Définir ' + NOMS[etat.definir] : '';
    $('trDefinir').textContent = titre;
    $('trDefinir').hidden = !titre;
    ecran.classList.toggle('repere-tr-definir', !!etat.definir);
  }

  function majModes() {
    const actuel = document.querySelector('input[name="routeMode"]:checked');
    const v = actuel ? actuel.value : 'voiture';
    ecran.querySelectorAll('.repere-tr-mode').forEach((b) => {
      const on = b.dataset.mode === v;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    });
  }

  function majRaccourcis() {
    ['domicile', 'travail'].forEach((type) => {
      const l = RaccourcisTrajet.lire(type);
      const sous = ecran.querySelector('[data-raccourci="' + type + '"] .repere-tr-sc-sous');
      if (sous) sous.textContent = l ? (l.nom || 'Défini') : 'Ajouter';
    });
  }

  function ligne(options) {
    const b = document.createElement('div');
    b.className = 'repere-tr-ligne';
    const bouton = document.createElement('button');
    bouton.type = 'button';
    bouton.className = 'repere-tr-ligne-btn';
    const pic = document.createElement('span');
    pic.className = 'repere-tr-ligne-icone' + (options.accent ? ' accent' : '');
    pic.setAttribute('aria-hidden', 'true');
    pic.innerHTML = icone(options.icone);
    const corps = document.createElement('span');
    corps.className = 'repere-tr-ligne-corps';
    const t = document.createElement('span');
    t.className = 'repere-tr-ligne-titre';
    t.textContent = options.titre;
    corps.appendChild(t);
    if (options.sous) {
      const s = document.createElement('span');
      s.className = 'repere-tr-ligne-sous';
      s.textContent = options.sous;
      corps.appendChild(s);
    }
    bouton.append(pic, corps);
    bouton.addEventListener('click', options.action);
    b.appendChild(bouton);
    if (options.retirer) {
      const x = document.createElement('button');
      x.type = 'button';
      x.className = 'repere-tr-retirer';
      x.setAttribute('aria-label', 'Retirer ' + options.titre + ' des récents');
      x.innerHTML = icone('x', 16);
      x.addEventListener('click', options.retirer);
      b.appendChild(x);
    }
    return b;
  }

  function titreSection(texte) {
    const h = document.createElement('h3');
    h.className = 'repere-tr-section';
    h.textContent = texte;
    return h;
  }

  /* Liste par défaut : « Votre position » si on choisit un départ ou un
     raccourci, puis les récents. */
  function afficherDefaut() {
    const zone = $('trListe');
    zone.replaceChildren();
    if (etat.champ === 'depart' || etat.definir) {
      zone.appendChild(ligne({ icone: 'circle-dot', accent: true, titre: 'Votre position',
        sous: etat.definir ? 'Utiliser l’endroit où vous êtes maintenant' : 'Partir de votre position GPS',
        action: () => choisir(MA_POSITION) }));
    }
    const recents = TrajetsRecents.liste();
    zone.appendChild(titreSection('Récent'));
    if (!recents.length) {
      const p = document.createElement('p');
      p.className = 'repere-tr-vide';
      p.textContent = 'Vos destinations apparaîtront ici. Elles restent sur ce téléphone.';
      zone.appendChild(p);
      return;
    }
    recents.forEach((r, i) => zone.appendChild(ligne({
      icone: 'clock', titre: r.nom, sous: r.sous || quand(r.t),
      action: () => choisir(r),
      retirer: () => { TrajetsRecents.retirer(i); afficherDefaut(); }
    })));
  }

  function quand(t) {
    if (!t) return '';
    const j = Math.floor((Date.now() - t) / 86400000);
    return j <= 0 ? 'Aujourd’hui' : j === 1 ? 'Hier' : 'Il y a ' + j + ' jours';
  }

  async function resultats(q) {
    const coords = typeof lireCoordonnees === 'function' ? lireCoordonnees(q) : null;
    if (coords) return [{ nom: coords.lat.toFixed(5) + ', ' + coords.lng.toFixed(5), sous: 'Coordonnées', lat: coords.lat, lng: coords.lng }];
    const code = typeof completerGeocode === 'function' ? completerGeocode(q) : q;
    if (typeof RE_GEOCODE !== 'undefined' && RE_GEOCODE.test(code)) {
      try {
        const d = await Api.decoder(code);
        return [{ nom: d.geocode || code, sous: [d.quartier, d.ville].filter(Boolean).join(', '), lat: d.lat, lng: d.lng }];
      } catch (e) { if (/[-\s\d]/.test(q)) return []; }
    }
    let api = [];
    try {
      const d = await Api.lieux(q, 10, positionRecherche());
      api = (d.lieux || []).map((l) => ({ nom: l.nom,
        sous: [l.libelle, Geo.derniere && l.distance_m != null ? fmt.distance(l.distance_m) : null, l.commune].filter(Boolean).join(' · '),
        lat: l.lat, lng: l.lng }));
    } catch (e) {
      if (typeof villesRegionales !== 'function') throw e;
    }
    const villes = typeof villesRegionales === 'function' ? villesRegionales(q) : [];
    return api.concat(villes.filter((v) => !api.some((a) => a.lat === v.lat && a.lng === v.lng)));
  }

  async function chercher() {
    const q = champ(etat.champ).value.trim();
    const n = ++numero;
    const zone = $('trListe');
    if (q.length < 2 || q === 'Votre position') { afficherDefaut(); return; }
    const attente = document.createElement('p');
    attente.className = 'repere-tr-vide';
    attente.textContent = 'Recherche…';
    zone.replaceChildren(attente);
    try {
      const items = await resultats(q);
      if (n !== numero) return;
      zone.replaceChildren();
      if (!items.length) {
        attente.textContent = 'Aucun lieu trouvé. Essayez un quartier, un nom de lieu ou un code de repère.';
        zone.appendChild(attente);
        return;
      }
      items.forEach((it) => zone.appendChild(ligne({ icone: 'map-pin', titre: String(it.nom || 'Lieu'),
        sous: it.sous ? String(it.sous) : '', action: () => choisir(it) })));
    } catch (e) {
      if (n !== numero) return;
      attente.textContent = navigator.onLine === false ? 'Sans réseau, la recherche a besoin de la carte d’Abidjan : Profil, puis Hors ligne.'
      : 'La recherche ne répond pas. Réessayez dans un instant.';
      zone.replaceChildren(attente);
    }
  }

  function choisir(lieu) {
    if (etat.choisir) {
      // Écran ouvert pour rendre un seul lieu (arrêt à ajouter).
      const rendre = (l) => { const f = etat.choisir; fermer(); f(l); };
      if (lieu.position) Geo.obtenir((p) => rendre({ nom: 'Ma position', lat: p.lat, lng: p.lng }), (m) => toast(m));
      else rendre({ nom: String(lieu.nom || 'Lieu'), lat: Number(lieu.lat), lng: Number(lieu.lng) });
      return;
    }
    if (etat.definir) {
      const type = etat.definir;
      const enregistrer = (l) => {
        RaccourcisTrajet.ecrire(type, l);
        etat.definir = null;
        majRaccourcis(); majChamps(); afficherDefaut();
        toast(NOMS[type] + ' enregistré sur ce téléphone.');
      };
      if (lieu.position) {
        Geo.obtenir((p) => enregistrer({ nom: NOMS[type], sous: 'Position enregistrée', lat: p.lat, lng: p.lng }),
          (m) => toast(m));
      } else enregistrer(lieu);
      return;
    }
    etat[etat.champ] = lieu.position ? MA_POSITION
      : { nom: lieu.nom, sous: lieu.sous, lat: Number(lieu.lat), lng: Number(lieu.lng) };
    majChamps();
    if (etat.champ === 'depart' && !etat.arrivee) { activer('arrivee'); return; }
    if (etat.arrivee) lancer();
  }

  function lancer() {
    const a = etat.arrivee, d = etat.depart;
    if (!a) { activer('arrivee'); return; }
    if (!d) { activer('depart'); return; }
    if (a.position && d.position) { toast('Choisissez un départ ou une destination différente.'); return; }
    const suite = (dest, nom, options) => {
      fermer();
      if (typeof allerA === 'function') allerA('scrCarte');
      tracerTrajet(dest, nom, options);
    };
    const depart = d.position ? null : { lat: d.lat, lng: d.lng, nom: d.nom };
    const options = Object.assign({}, depart ? { depart } : {}, etat.etapes.length ? { etapes: etat.etapes } : {});
    if (a.position) {
      // Retour vers soi : la destination est la position GPS actuelle.
      Geo.obtenir((p) => suite({ lat: p.lat, lng: p.lng }, 'Votre position', options), (m) => toast(m));
      return;
    }
    TrajetsRecents.ajouter(a);
    suite({ lat: a.lat, lng: a.lng }, a.nom, Object.keys(options).length ? options : undefined);
  }

  function activer(c) {
    etat.champ = c;
    ecran.querySelectorAll('.repere-tr-champ').forEach((x) => x.classList.toggle('actif', x.dataset.champ === c));
    const f = champ(c);
    // « Votre position » est un libellé : on l'efface pour pouvoir taper.
    if (f.classList.contains('repere-tr-position')) f.value = '';
    f.focus();
    afficherDefaut();
  }

  function ouvrir(options) {
    const o = options || {};
    // GPS refusé : ne pas annoncer un départ que l'on n'a pas.
    etat.depart = o.depart || (Geo.refusee ? null : MA_POSITION);
    etat.arrivee = o.arrivee || null;
    etat.definir = o.definir || null;
    etat.choisir = o.choisir || null;
    etat.etapes = Array.isArray(o.etapes) ? o.etapes : [];
    ecran.classList.toggle('repere-tr-choisir', !!etat.choisir);
    $('trArrivee').placeholder = etat.choisir ? 'Ajouter un arrêt' : 'Choisissez une destination';
    $('trDepart').placeholder = Geo.derniere ? 'Votre position' : 'D’où partez-vous ?';
    $('trCategories').hidden = !etat.choisir;
    ecran.hidden = false;
    document.documentElement.classList.add('repere-trajets-ouvert');
    majChamps(); majModes(); majRaccourcis();
    activer(o.champ === 'depart' ? 'depart' : 'arrivee');
  }
  function fermer() {
    ++numero;
    ecran.hidden = true;
    etat.definir = null;
    etat.choisir = null;
    document.documentElement.classList.remove('repere-trajets-ouvert');
    if (document.activeElement && ecran.contains(document.activeElement)) document.activeElement.blur();
  }

  ['depart', 'arrivee'].forEach((c) => {
    const f = champ(c);
    f.addEventListener('focus', () => { if (etat.champ !== c) activer(c); });
    f.addEventListener('input', () => {
      ++numero;
      clearTimeout(minuteur);
      f.classList.remove('repere-tr-position');
      minuteur = setTimeout(chercher, 300);
    });
    f.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); clearTimeout(minuteur); chercher(); }
      if (e.key === 'Escape') fermer();
    });
    // En quittant le champ sans rien choisir, on remet le lieu choisi.
    f.addEventListener('blur', () => setTimeout(() => {
      // Ne remettre que ce champ : l'autre est peut-être en cours de saisie.
      if (ecran.hidden || document.activeElement === f || f.value.trim() !== '') return;
      const l = etat[c];
      f.value = libelle(l);
      f.classList.toggle('repere-tr-position', !!(l && l.position));
    }, 200));
  });

  $('trInverser').addEventListener('click', () => {
    const d = etat.depart;
    etat.depart = etat.arrivee || (Geo.refusee ? null : MA_POSITION);
    // Position inconnue : la destination reste à choisir, au lieu de « Votre position ».
    etat.arrivee = d && d.position && (!etat.arrivee || Geo.refusee) ? null : d;
    majChamps();
    if (etat.arrivee && etat.depart) lancer(); else activer('arrivee');
  });
  $('trRetour').addEventListener('click', () => {
    if (etat.definir) { etat.definir = null; majChamps(); afficherDefaut(); return; }
    fermer();
  });

  ecran.querySelectorAll('.repere-tr-mode').forEach((b) => b.addEventListener('click', () => {
    const radio = document.querySelector('input[name="routeMode"][value="' + b.dataset.mode + '"]');
    if (radio && !radio.checked) {
      radio.checked = true;
      radio.dispatchEvent(new Event('change', { bubbles: true }));
    }
    majModes();
  }));

  ecran.querySelectorAll('[data-raccourci]').forEach((b) => {
    const type = b.dataset.raccourci;
    let appui = null, long = false;
    const definir = () => { etat.definir = type; majChamps(); activer('arrivee'); };
    b.addEventListener('click', () => {
      if (long) { long = false; return; }
      if (type === 'lieux') { fermer(); allerA('scrLieux'); return; }
      const l = RaccourcisTrajet.lire(type);
      if (!l) { if (etat.choisir) toast(NOMS[type] + ' n’est pas encore enregistré.'); else definir(); return; }
      if (etat.choisir) { choisir({ nom: NOMS[type], lat: l.lat, lng: l.lng }); return; }
      etat.arrivee = { nom: NOMS[type], sous: l.nom, lat: l.lat, lng: l.lng };
      majChamps();
      lancer();
    });
    if (type === 'lieux') return;
    // Appui long ou clic droit : changer l'adresse enregistrée.
    const modifier = (e) => { if (e) e.preventDefault(); long = true; definir(); };
    b.addEventListener('contextmenu', modifier);
    b.addEventListener('touchstart', () => { appui = setTimeout(() => modifier(), 600); }, { passive: true });
    ['touchend', 'touchmove', 'touchcancel'].forEach((ev) => b.addEventListener(ev, () => clearTimeout(appui)));
  });
  $('trEffacerRaccourci').addEventListener('click', () => {
    if (!etat.definir) return;
    RaccourcisTrajet.effacer(etat.definir);
    toast(NOMS[etat.definir] + ' effacé.');
    etat.definir = null;
    majRaccourcis(); majChamps(); afficherDefaut();
  });

  /* Stations, pharmacies… autour de soi, pour ajouter un arrêt en chemin. */
  [['station', 'Stations', 'fuel'], ['pharmacie', 'Pharmacies', 'cross'], ['restaurant', 'Maquis', 'utensils'],
    ['banque', 'Banques', 'landmark'], ['marche', 'Marchés', 'store']].forEach(([id, nom, ic]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.innerHTML = icone(ic, 17) + '<span></span>';
    b.querySelector('span').textContent = nom;
    b.addEventListener('click', async () => {
      const n = ++numero, zone = $('trListe');
      const dire = (t) => { const p = document.createElement('p'); p.className = 'repere-tr-vide'; p.textContent = t; zone.replaceChildren(p); };
      if (!Geo.derniere) { dire('Position inconnue pour l’instant.'); return; }
      const ici = { lat: Geo.derniere.lat, lng: Geo.derniere.lng };
      dire('Recherche…');
      try {
        const d = await Api.lieuxProches(ici.lat, ici.lng, 5000, id);
        if (n !== numero) return;
        const l = (d.lieux || []).filter((x) => Number.isFinite(x.lat) && Number.isFinite(x.lng))
          .map((x) => ({ nom: x.nom || nom, lat: x.lat, lng: x.lng, m: Nav.distanceM(ici, x) }))
          .sort((x, y) => x.m - y.m).slice(0, 15);
        if (!l.length) { dire('Aucun résultat à moins de 5 km.'); return; }
        zone.replaceChildren(titreSection(nom + ' près de vous'), ...l.map((x) => ligne({ icone: ic, titre: x.nom,
          sous: 'à ' + fmt.distance(x.m) + ' à vol d’oiseau', action: () => choisir(x) })));
      } catch (e) { if (n === numero) dire(navigator.onLine === false ? 'Pas de connexion.' : 'La recherche ne répond pas. Réessayez.'); }
    });
    $('trCategories').appendChild(b);
  });

  window.RepereTrajets = Object.freeze({ ouvrir, fermer });
})();
