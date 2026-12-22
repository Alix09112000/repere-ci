/* RepèreMaps — fiche d'itinéraire : carte départ / destination, menu « … »,
   arrêts multiples, durées posées sur les tracés, aperçu des étapes, rappel
   de départ, partage de l'itinéraire, et commandes pendant le guidage.
   Aucune donnée inventée : pas de trafic en direct, pas d'affluence. */

/* ═══ Calculs purs (testés sans navigateur) ═══ */
const OutilsTrajet = (() => {
  'use strict';
  const nombre = (v, borne) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= borne;

  /* Où poser la durée d'un tracé : au point le plus éloigné des autres
     tracés, pour qu'on voie à quelle route elle appartient. */
  function pointEtiquette(coords, autres) {
    const n = coords.length;
    if (!autres.length) return coords[Math.floor(n / 2)];
    const pas = Math.max(1, Math.floor(n / 60));
    const reduits = autres.map((c) => c.filter((_, i) => i % Math.max(1, Math.floor(c.length / 150)) === 0));
    let mieux = coords[Math.floor(n / 2)], loin = -1;
    for (let i = Math.floor(n * 0.08); i < n * 0.92; i += pas) {
      const p = coords[i];
      let d = Infinity;
      reduits.forEach((c) => c.forEach((q) => { d = Math.min(d, (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2); }));
      if (d > loin) { loin = d; mieux = p; }
    }
    return mieux;
  }

  /* Écart de durée avec la route suivie, en mots. */
  function ecart(secondes, reference) {
    const m = Math.round((secondes - reference) / 60);
    return m === 0 ? 'Durée égale' : (m > 0 ? '+' : '−') + Math.abs(m) + ' min';
  }

  /* Heure de départ pour arriver à l'heure dite (Abidjan = UTC+0). */
  function rappel(entree) {
    const m = /^(\d{2}):(\d{2})$/.exec(entree.heure || '');
    if (!m || !(entree.duree > 0)) return null;
    const j = new Date(entree.maintenant + entree.jour * 86400000);
    const arrivee = Date.UTC(j.getUTCFullYear(), j.getUTCMonth(), j.getUTCDate(), +m[1], +m[2]);
    const depart = arrivee - Math.ceil(entree.duree / 60) * 60000;
    return { arrivee, depart, alerte: depart - entree.avance * 60000, passe: depart <= entree.maintenant };
  }
  const horodatage = (t) => new Date(t).toISOString().replace(/[-:]|\.\d{3}/g, '');
  const heureUTC = (t) => new Date(t).toISOString().slice(11, 16);
  // Texte libre dans un fichier .ics : caractères réservés échappés.
  const texteICS = (t) => String(t).replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
  function ics(r, nom, avance, lien) {
    return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//RepereMaps//Rappel//FR', 'BEGIN:VEVENT',
      'UID:' + r.depart + '-' + Math.random().toString(36).slice(2, 10) + '@reperemaps.com',
      'DTSTAMP:' + horodatage(Date.now()), 'DTSTART:' + horodatage(r.depart), 'DTEND:' + horodatage(r.arrivee),
      'SUMMARY:' + texteICS('Partir pour ' + nom), 'DESCRIPTION:' + texteICS('Arrivée prévue à ' + heureUTC(r.arrivee) + '.\n' + lien),
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + texteICS('Partir pour ' + nom), 'TRIGGER:-PT' + avance + 'M', 'END:VALARM',
      'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
  }

  /* Lien d'itinéraire. Le départ n'y figure que s'il a été choisi : la
     position GPS de l'expéditeur ne part jamais dans un lien. */
  const MODES = ['voiture', 'moto', 'velo', 'pied', 'transport'];
  const ecrirePoint = (p) => Number(p.lat).toFixed(5) + ',' + Number(p.lng).toFixed(5) + ',' + String(p.nom || '').slice(0, 80);
  function lien(base, t) {
    const q = new URLSearchParams();
    q.set('vers', ecrirePoint(t.arrivee));
    if (t.depart) q.set('de', ecrirePoint(t.depart));
    (t.etapes || []).forEach((e) => q.append('par', ecrirePoint(e)));
    if (t.mode && t.mode !== 'voiture') q.set('mode', t.mode);
    return base + '?' + q.toString();
  }
  function lirePoint(v) {
    const m = /^(-?\d{1,3}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)(?:,([\s\S]*))?$/.exec(v || '');
    if (!m || !nombre(+m[1], 90) || !nombre(+m[2], 180)) return null;
    return { lat: +m[1], lng: +m[2], nom: (m[3] || '').slice(0, 80) || 'Point partagé' };
  }
  function lireLien(recherche) {
    const q = new URLSearchParams(recherche || '');
    const arrivee = lirePoint(q.get('vers'));
    if (!arrivee) return null;
    return { arrivee, depart: lirePoint(q.get('de')), etapes: q.getAll('par').map(lirePoint).filter(Boolean).slice(0, 8),
      mode: MODES.includes(q.get('mode')) ? q.get('mode') : null };
  }
  return Object.freeze({ pointEtiquette, ecart, rappel, ics, lien, lireLien, heureUTC, horodatage });
})();

/* ═══ Durées posées sur la carte ═══ */
const EtiquettesTrajet = (() => {
  'use strict';
  function poser(coords, autres, texte, classe, action) {
    const q = OutilsTrajet.pointEtiquette(coords, autres);
    const s = document.createElement('span');
    s.textContent = texte;
    const m = L.marker([q[1], q[0]], { icon: L.divIcon({ className: 'repere-duree-route ' + classe, iconSize: [1, 1], iconAnchor: [0, 0],
      html: s.outerHTML }), zIndexOffset: classe ? 600 : 500 });
    if (action) m.on('click', action);
    m.addTo(coucheAlternatives);
  }
  function dessiner(routes, choisi) {
    const mode = lireOptionsTrajet().mode;
    routes.forEach((r, i) => poser(r.geometry.coordinates,
      routes.filter((x) => x !== r).map((x) => x.geometry.coordinates), fmt.duree(r.duration),
      i === choisi ? 'choisie mode-' + mode : '', i === choisi ? null : () => {
        const b = $('tAlternatives').children[i];
        if (b) b.click();
      }));
  }
  return Object.freeze({ dessiner, poser });
})();

/* ═══ Fiche ═══ */
const FicheTrajet = typeof document === 'undefined' ? null : (() => {
  'use strict';
  const etat = { depart: null, etapes: [], nom: '', source: '' };
  const fiche = $('trajet');
  const mode = () => lireOptionsTrajet().mode;
  const motorise = () => mode() === 'voiture' || mode() === 'moto';
  const icone = (n, t) => Icones.svg(n, t || 22);
  const options = (e) => Object.assign({}, e.depart ? { depart: e.depart } : {}, e.etapes.length ? { etapes: e.etapes } : {});

  function entete(e) {
    etat.depart = e.depart || null;
    etat.etapes = e.etapes || [];
    etat.nom = e.nom;
    $('tcDepartNom').textContent = etat.depart ? (etat.depart.nom || 'Départ choisi') : 'Votre position';
    $('tcDepart').classList.toggle('position', !etat.depart);
    $('tcArrivee').classList.toggle('position', e.nom === 'Votre position');
    const n = etat.etapes.length;
    $('tcEtapes').hidden = !n;
    $('tcEtapesNom').textContent = n === 1 ? 'Par ' + etat.etapes[0].nom : 'Par ' + n + ' arrêts';
    $('btnApercu').hidden = !etat.depart;
    $('btnAjouterArret').hidden = mode() === 'transport';
    $('btnOptionsTrajet').hidden = !motorise();
  }
  function resultat(d) { etat.source = d.source || ''; }

  function relancer(change) {
    const d = derniereDestination;
    if (!d) return;
    const suite = Object.assign({ depart: etat.depart, etapes: etat.etapes, dest: d.dest, nom: d.nom }, change);
    return tracerTrajet(suite.dest, suite.nom, options(suite));
  }

  function ouvrirRecherche(champ) {
    const d = derniereDestination;
    if (!d) return;
    RepereTrajets.ouvrir({ champ, depart: etat.depart, etapes: etat.etapes,
      arrivee: d.nom === 'Votre position' ? { position: true, nom: d.nom } : { nom: d.nom, lat: d.dest.lat, lng: d.dest.lng } });
  }
  $('tcDepart').addEventListener('click', () => ouvrirRecherche('depart'));
  $('tcArrivee').addEventListener('click', () => ouvrirRecherche('arrivee'));

  /* Inverser : partir de la destination, revenir au départ. */
  $('tcInverser').addEventListener('click', () => {
    const d = derniereDestination;
    if (!d) return;
    const suite = (dest, nom) => relancer({ dest, nom, etapes: etat.etapes.slice().reverse(),
      depart: d.nom === 'Votre position' ? null : { lat: d.dest.lat, lng: d.dest.lng, nom: d.nom } });
    if (etat.depart) return void suite({ lat: etat.depart.lat, lng: etat.depart.lng }, etat.depart.nom || 'Départ');
    Geo.obtenir((p) => suite({ lat: p.lat, lng: p.lng }, 'Votre position'), (m) => toast(m));
  });

  /* ─── Hauteur de la fiche : réduite, moitié, entière ─── */
  const CRANS = ['mini', 'moitie', 'plein'];
  function regler(h) {
    fiche.dataset.hauteur = h;
    if (h !== 'plein') fiche.scrollTop = 0;
  }
  let glisse = null;
  function debut(e) {
    if (e.target.closest('.ico') || window.innerWidth >= 720) return;
    glisse = { y: e.clientY, h: fiche.getBoundingClientRect().height, bouge: false };
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (err) { /* pointeur déjà relâché */ }
  }
  function bouger(e) {
    if (!glisse) return;
    const dy = glisse.y - e.clientY;
    if (Math.abs(dy) > 5) glisse.bouge = true;
    if (!glisse.bouge) return;
    fiche.classList.add('tire');
    fiche.style.height = Math.max(90, Math.min(window.innerHeight * 0.9, glisse.h + dy)) + 'px';
  }
  function fin(e) {
    if (!glisse) return;
    const dy = glisse.y - e.clientY, bouge = glisse.bouge;
    glisse = null;
    fiche.classList.remove('tire');
    fiche.style.height = '';
    if (!bouge) return;
    fiche.dataset.vientDeGlisser = '1';
    setTimeout(() => delete fiche.dataset.vientDeGlisser, 60);
    const i = CRANS.indexOf(fiche.dataset.hauteur);
    if (dy > 40) regler(CRANS[Math.min(2, i + 1)]);
    else if (dy < -40) regler(CRANS[Math.max(0, i - 1)]);
  }
  ['fichePoignee', 'ficheTete'].forEach((id) => {
    const z = $(id);
    z.addEventListener('pointerdown', debut);
    z.addEventListener('pointermove', bouger);
    z.addEventListener('pointerup', fin);
    z.addEventListener('pointercancel', fin);
  });
  $('fichePoignee').addEventListener('click', () => {
    if (!fiche.dataset.vientDeGlisser) regler(fiche.dataset.hauteur === 'moitie' ? 'plein' : 'moitie');
  });
  // Les boutons de la carte restent juste au-dessus de la fiche.
  if (typeof ResizeObserver === 'function') {
    new ResizeObserver(() => document.documentElement.style.setProperty('--repere-route-panel-height',
      Math.round(fiche.getBoundingClientRect().height) + 'px')).observe(fiche);
  }
  $('tFermer').addEventListener('click', () => regler('moitie'));

  /* ─── Options de conduite ─── */
  function voirOptions() {
    const d = $('routeOptionsVoiture');
    d.open = d.hidden || !d.open;
    d.hidden = !d.open;
    if (d.open) regler('plein');
  }
  $('btnOptionsTrajet').addEventListener('click', voirOptions);

  /* ─── Partager l'itinéraire (différent du suivi en direct) ─── */
  function lienActuel() {
    const d = derniereDestination;
    return OutilsTrajet.lien(Partage.base(), { arrivee: { lat: d.dest.lat, lng: d.dest.lng, nom: d.nom === 'Votre position' ? 'Destination' : d.nom },
      depart: etat.depart, etapes: etat.etapes, mode: mode() });
  }
  async function partager() {
    if (!derniereDestination) return;
    const texte = 'Itinéraire vers ' + etat.nom + ' sur RepèreMaps', url = lienActuel();
    if (navigator.share) {
      try { await navigator.share({ title: 'RepèreMaps', text: texte, url }); return; }
      catch (e) { if (e && e.name === 'AbortError') return; }
    }
    window.open(Partage.whatsapp(texte + '\n' + url), '_blank');
  }
  $('btnPartagerItineraire').addEventListener('click', partager);

  /* ─── Menu « … » ─── */
  const fermerDialogue = (d) => { if (d.close) d.close(); else d.removeAttribute('open'); };
  const ouvrirDialogue = (d) => { if (d.showModal) d.showModal(); else d.setAttribute('open', ''); };
  function menu() {
    const d = $('dlgMenuTrajet');
    const transport = mode() === 'transport';
    const lignes = [
      motorise() && ['sliders', 'Options de conduite', () => { $('routeOptionsVoiture').hidden = true; voirOptions(); }],
      !transport && ['plus', 'Modifier les arrêts', () => Etapes.ouvrir()],
      ['rotate-cw', 'Actualiser', () => relancer({})],
      ['clock', 'Définir l’heure de départ ou d’arrivée', () => $('btnQuand').click()],
      ['alarme', 'Programmer un rappel de départ', () => Rappel.ouvrir()],
      ['partager', 'Partager l’itinéraire', partager],
      ['info', 'À propos de ces résultats', apropos],
      ['x', 'Annuler', () => {}]
    ].filter(Boolean);
    d.replaceChildren(...lignes.map(([ic, texte, action]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.innerHTML = icone(ic) + '<span></span>';
      b.querySelector('span').textContent = texte;
      b.addEventListener('click', () => { fermerDialogue(d); action(); });
      return b;
    }));
    ouvrirDialogue(d);
  }
  $('tcMenu').addEventListener('click', menu);
  // Toucher en dehors ferme.
  $('dlgMenuTrajet').addEventListener('click', (e) => { if (e.target === $('dlgMenuTrajet')) fermerDialogue($('dlgMenuTrajet')); });

  function apropos() {
    const lignes = mode() === 'transport' ? [
      'Lignes et arrêts : relevés de 2020 par Jungle Bus et les contributeurs OpenStreetMap.',
      'Les horaires sont estimés. Un bus réel peut passer plus tôt ou plus tard.'
    ] : [
      'Calculateur : ' + (etat.source || 'Valhalla') + ', sur les routes d’OpenStreetMap.',
      'La durée tient compte du type de route et des vitesses autorisées, pas du trafic en direct. À Abidjan, prévoyez plus aux heures de pointe.',
      mode() === 'moto' && 'À moto, le calcul suit les routes ouvertes aux motos. Il ne compte pas le temps gagné entre les files.',
      'Les routes signalées coupées ou inondées par les utilisateurs sont évitées quand c’est possible.'
    ].filter(Boolean);
    $('aproposTexte').replaceChildren(...lignes.map((t) => { const p = document.createElement('p'); p.textContent = t; return p; }));
    ouvrirDialogue($('dlgApropos'));
  }
  $('aproposFermer').addEventListener('click', () => fermerDialogue($('dlgApropos')));

  /* ─── Arrêts : ajouter, retirer, réordonner ─── */
  const Etapes = (() => {
    const ecran = $('ecranEtapes');
    let points = [], jeton = 0, controle = null, minuterie = null;
    const nomDe = (p) => p.position ? 'Votre position' : p.nom;

    function ouvrir() {
      const d = derniereDestination;
      if (!d) return;
      points = [etat.depart || { position: true }].concat(etat.etapes, [{ nom: d.nom, lat: d.dest.lat, lng: d.dest.lng }]);
      ecran.hidden = false;
      dessiner();
    }
    function fermer() { ecran.hidden = true; ++jeton; clearTimeout(minuterie); if (controle) controle.abort(); }
    function deplacer(de, vers) {
      if (vers < 0 || vers >= points.length || vers === de) return;
      points.splice(vers, 0, points.splice(de, 1)[0]);
    }
    function dessiner(focus) {
      $('etListe').replaceChildren(...points.map((p, i) => {
        const li = document.createElement('li');
        li.innerHTML = '<span class="rang"></span><button type="button" class="nom"></button>' +
          '<button type="button" class="poignee">' + icone('poignee', 20) + '</button><button type="button" class="retirer">' + icone('x', 18) + '</button>';
        const dernier = i === points.length - 1;
        li.querySelector('.rang').innerHTML = i === 0 ? '<i></i>' : dernier ? icone('map-pin', 20) : '<b>' + String.fromCharCode(64 + i) + '</b>';
        const nom = li.querySelector('.nom');
        nom.textContent = nomDe(p);
        nom.setAttribute('aria-label', 'Changer : ' + nomDe(p));
        nom.addEventListener('click', () => RepereTrajets.ouvrir({ choisir: (l) => { points[i] = l; dessiner(); } }));
        const po = li.querySelector('.poignee');
        po.setAttribute('aria-label', 'Déplacer ' + nomDe(p) + ' (flèches haut et bas)');
        po.addEventListener('keydown', (e) => {
          const pas = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
          if (!pas) return;
          e.preventDefault();
          const vers = Math.max(0, Math.min(points.length - 1, i + pas));
          deplacer(i, vers); dessiner(vers);
        });
        po.addEventListener('pointerdown', (e) => glisser(e, li, i));
        const x = li.querySelector('.retirer');
        x.setAttribute('aria-label', 'Retirer ' + nomDe(p));
        x.disabled = points.length <= 2;
        x.addEventListener('click', () => { points.splice(i, 1); dessiner(); });
        return li;
      }));
      if (Number.isInteger(focus)) $('etListe').children[focus].querySelector('.poignee').focus();
      $('etAjouter').hidden = points.length >= 10;
      totaliser();
    }
    function glisser(e, li, de) {
      e.preventDefault();
      const h = li.getBoundingClientRect().height, y0 = e.clientY, tous = Array.from($('etListe').children);
      let vers = de;
      li.classList.add('tenu');
      const bouge = (ev) => {
        const dy = ev.clientY - y0;
        vers = Math.max(0, Math.min(points.length - 1, de + Math.round(dy / h)));
        li.style.transform = 'translateY(' + dy + 'px)';
        tous.forEach((x, i) => {
          if (x === li) return;
          x.style.transform = i > de && i <= vers ? 'translateY(' + -h + 'px)' : i < de && i >= vers ? 'translateY(' + h + 'px)' : '';
        });
      };
      const fini = () => {
        window.removeEventListener('pointermove', bouge);
        window.removeEventListener('pointerup', fini);
        window.removeEventListener('pointercancel', fini);
        deplacer(de, vers);
        dessiner();
      };
      window.addEventListener('pointermove', bouge);
      window.addEventListener('pointerup', fini);
      window.addEventListener('pointercancel', fini);
    }
    const reel = (p) => p.position ? Geo.derniere : p;
    /* « Trajet complet : 15 min », recalculé à chaque changement. */
    function totaliser() {
      const n = ++jeton;
      clearTimeout(minuterie);
      if (controle) controle.abort();
      const l = points.map(reel);
      $('etTotal').textContent = 'Calcul du trajet complet…';
      if (l.some((p) => !p)) { $('etTotal').textContent = 'Position inconnue pour l’instant.'; return; }
      minuterie = setTimeout(async () => {
        controle = new AbortController();
        try {
          const r = await RepereRouting.calculer(l[0], l[l.length - 1], Object.assign({}, lireOptionsTrajet(), { etapes: l.slice(1, -1) }), controle.signal);
          if (n === jeton) $('etTotal').textContent = 'Trajet complet : ' + fmt.duree(r.routes[0].duration) + ' · ' + fmt.distance(r.routes[0].distance);
        } catch (err) { if (n === jeton) $('etTotal').textContent = 'Aucun trajet ne relie ces points.'; }
      }, 350);
    }
    $('etAjouter').addEventListener('click', () => RepereTrajets.ouvrir({ choisir: (l) => { points.splice(points.length - 1, 0, l); dessiner(); } }));
    $('etRetour').addEventListener('click', fermer);
    $('etOk').addEventListener('click', () => {
      const l = points.slice(), fin = l.pop(), debut = l.shift();
      fermer();
      const suite = (dest, nom) => relancer({ depart: debut.position ? null : debut, dest, nom,
        // Votre position au milieu du trajet : on fige le point actuel.
        etapes: l.map((p) => p.position ? Object.assign({ nom: 'Votre position' }, { lat: Geo.derniere.lat, lng: Geo.derniere.lng }) : p) });
      const but = reel(fin);
      if (!but || (l.some((p) => p.position) && !Geo.derniere)) return toast('Position inconnue pour l’instant.');
      suite({ lat: but.lat, lng: but.lng }, nomDe(fin));
    });
    return { ouvrir };
  })();
  $('tcEtapes').addEventListener('click', () => Etapes.ouvrir());
  $('btnAjouterArret').addEventListener('click', () => RepereTrajets.ouvrir({ choisir: (l) => relancer({ etapes: etat.etapes.concat(l) }) }));

  /* ─── Rappel de départ : un évènement de calendrier avec alarme ─── */
  const Rappel = (() => {
    const d = $('dlgRappel');
    let calcul = null;
    function maj() {
      const duree = Nav.route ? Nav.route.duree : 0;
      calcul = OutilsTrajet.rappel({ heure: $('rapHeure').value, jour: Number($('rapJour').value), duree,
        avance: Number($('rapAvance').value), maintenant: Date.now() });
      const ok = !!calcul && !calcul.passe;
      $('rapCalcul').textContent = !calcul ? 'Choisissez une heure d’arrivée.'
        : calcul.passe ? 'Trop tard : il aurait fallu partir à ' + OutilsTrajet.heureUTC(calcul.depart) + '.'
          : 'Partez à ' + OutilsTrajet.heureUTC(calcul.depart) + ' (trajet de ' + fmt.duree(duree) + ')';
      $('rapCalendrier').disabled = !ok;
      $('rapGoogle').classList.toggle('inactif', !ok);
      if (ok) {
        $('rapGoogle').href = 'https://calendar.google.com/calendar/render?' + new URLSearchParams({ action: 'TEMPLATE',
          text: 'Partir pour ' + etat.nom, dates: OutilsTrajet.horodatage(calcul.depart) + '/' + OutilsTrajet.horodatage(calcul.arrivee), details: lienActuel() });
      } else $('rapGoogle').removeAttribute('href');
    }
    function ouvrir() {
      if (!Nav.route) return toast('L’itinéraire n’est pas prêt.');
      // Par défaut : arriver dans une heure, plus la durée du trajet, au quart d'heure.
      const t = new Date(Math.ceil((Date.now() + 3600000 + Nav.route.duree * 1000) / 900000) * 900000);
      $('rapJour').value = t.getUTCDate() === new Date().getUTCDate() ? '0' : '1';
      $('rapHeure').value = t.toISOString().slice(11, 16);
      maj();
      ouvrirDialogue(d);
    }
    ['rapJour', 'rapHeure', 'rapAvance'].forEach((id) => { $(id).addEventListener('input', maj); $(id).addEventListener('change', maj); });
    $('rapFermer').addEventListener('click', () => fermerDialogue(d));
    $('rapGoogle').addEventListener('click', () => fermerDialogue(d));
    $('rapCalendrier').addEventListener('click', () => {
      if (!calcul || calcul.passe) return;
      const url = URL.createObjectURL(new Blob([OutilsTrajet.ics(calcul, etat.nom, Number($('rapAvance').value), lienActuel())], { type: 'text/calendar;charset=utf-8' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = 'depart-reperemaps.ics';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      fermerDialogue(d);
      toast('Ouvrez le fichier pour l’ajouter à votre calendrier.');
    });
    return { ouvrir };
  })();

  /* ─── Aperçu : parcourir les manœuvres sans partir ─── */
  const Apercu = (() => {
    const z = $('apercuEtapes');
    let i = 0;
    const liste = () => (Nav.route && Nav.route.etapes) || [];
    function montrer(n) {
      const l = liste();
      if (!l.length) return;
      i = Math.max(0, Math.min(l.length - 1, n));
      const pas = l[i], q = pas.maneuver && pas.maneuver.location;
      $('apFleche').innerHTML = '<path d="' + traceFleche(pas.maneuver) + '"/>';
      $('apTexte').textContent = direManoeuvre(pas);
      $('apDistance').textContent = pas.distance > 0 ? 'puis ' + fmt.distance(pas.distance) : '';
      $('apRang').textContent = (i + 1) + ' sur ' + l.length;
      $('apAvant').disabled = i === 0;
      $('apApres').disabled = i === l.length - 1;
      if (Array.isArray(q)) map.setView([q[1], q[0]], 17);
    }
    function ouvrir(n) {
      if (!liste().length) return toast('L’itinéraire n’est pas prêt.');
      z.hidden = false;
      document.documentElement.classList.add('repere-apercu-ouvert');
      montrer(n || 0);
    }
    function fermer() {
      z.hidden = true;
      document.documentElement.classList.remove('repere-apercu-ouvert');
      if (Nav.route) map.fitBounds(L.latLngBounds(Nav.route.ligne), { paddingTopLeft: [34, 150], paddingBottomRight: [34, Math.round(window.innerHeight * 0.45)], maxZoom: 16 });
    }
    $('apAvant').addEventListener('click', () => montrer(i - 1));
    $('apApres').addEventListener('click', () => montrer(i + 1));
    $('apFermer').addEventListener('click', fermer);
    return { ouvrir };
  })();
  $('btnApercu').addEventListener('click', () => Apercu.ouvrir(0));
  // Toucher une étape de la liste la montre sur la carte.
  $('tEtapes').addEventListener('click', (e) => {
    const item = e.target.closest('.etape:not(.repere-route-warning)');
    if (item) Apercu.ouvrir(Array.from($('tEtapes').querySelectorAll('.etape:not(.repere-route-warning)')).indexOf(item));
  });

  /* ─── Commandes pendant le guidage ─── */
  function suspendreSuivi() { Nav.suiviAuto = false; $('navRecentrer').hidden = false; }
  const aiguille = () => { $('navAiguille').style.transform = 'rotate(' + -(map.estMapLibre ? map.getBearing() : 0) + 'deg)'; };
  if (map.estMapLibre) map.on('rotate', aiguille);
  $('navBoussole').addEventListener('click', () => {
    Nav.nordEnHaut = !Nav.nordEnHaut;
    $('navBoussole').setAttribute('aria-pressed', String(Nav.nordEnHaut));
    Nav.suiviAuto = true;
    $('navRecentrer').hidden = true;
    Nav.capCarte = null;
    Nav.recentrer(Geo.derniere);
    toast(Nav.nordEnHaut ? 'Nord en haut.' : 'Carte dans le sens de la marche.');
  });
  $('btnDemarrer').addEventListener('click', () => { $('navBoussole').setAttribute('aria-pressed', 'false'); aiguille(); });

  $('navChercher').addEventListener('click', () => {
    if (!Nav.actif || !Nav.route) return;
    if (typeof TrajetTC !== 'undefined' && TrajetTC.enNavigation()) return toast('Pas d’arrêt à ajouter sur la marche vers le bus.');
    RepereTrajets.ouvrir({ choisir: (l) => {
      if (!Nav.actif || !Nav.route) return;
      const { dest, nom } = Nav.route;
      toast('Arrêt ajouté : ' + l.nom);
      tracerTrajet(dest, nom, { etapes: [l].concat(Nav.etapesRestantes()) })
        .then(() => { if (Nav.actif) { Nav.annonces = {}; Nav.recentrer(Geo.derniere); } });
    } });
  });

  /* Tout le trajet, et les autres itinéraires depuis ici avec leur écart. */
  let demande = 0;
  $('navRoutes').addEventListener('click', async () => {
    if (!Nav.actif || !Nav.route || !Geo.derniere) return;
    const n = ++demande, r = Nav.route, ici = { lat: Geo.derniere.lat, lng: Geo.derniere.lng };
    suspendreSuivi();
    coucheAlternatives.clearLayers();
    const cadrer = (lignes) => {
      const pts = [[ici.lat, ici.lng]].concat(...lignes);
      if (map.estMapLibre) map.vueEnsemble(pts, { top: 170, bottom: 160, left: 50, right: 80 });
      else map.fitBounds(L.latLngBounds(pts), { paddingTopLeft: [40, 170], paddingBottomRight: [70, 150], maxZoom: 16 });
    };
    cadrer([r.ligne]);
    if (Nav.etapesRestantes().length || (typeof TrajetTC !== 'undefined' && TrajetTC.enNavigation())) return;
    const avance = Nav.progres(ici).avance;
    const reste = Nav.longueur ? r.duree * Math.max(0, Nav.longueur - avance) / Nav.longueur : r.duree;
    try {
      const eviter = await signalementsAEviter(ici, r.dest);
      const d = await RepereRouting.calculer(ici, r.dest, Object.assign({}, lireOptionsTrajet(), { eviter }));
      if (n !== demande || !Nav.actif || Nav.suiviAuto || Nav.route !== r) return;
      // Écarter l'itinéraire déjà suivi : tous ses points collent au tracé actuel.
      const autres = d.routes.filter((x) => x.geometry.coordinates.some((c) => Nav.progres({ lat: c[1], lng: c[0] }).ecart > 80));
      if (!autres.length) return toast('Pas d’autre itinéraire intéressant d’ici.');
      const style = styleModeTrajet();
      const suivi = r.ligne.map((c) => [c[1], c[0]]);
      autres.forEach((x) => {
        L.polyline(x.geometry.coordinates.map((c) => [c[1], c[0]]), { color: style.couleur, weight: 7, opacity: .42, interactive: false,
          className: 'repere-route-alternative' }).addTo(coucheAlternatives).bringToBack();
        EtiquettesTrajet.poser(x.geometry.coordinates, [suivi].concat(autres.filter((y) => y !== x).map((y) => y.geometry.coordinates)),
          OutilsTrajet.ecart(x.duration, reste), '', () => {
            afficherRoute(x, r.dest, r.nom, true);
            Nav.annonces = {};
            $('navRecentrer').click();
            toast('Nouvel itinéraire suivi.');
          });
      });
      cadrer([r.ligne].concat(autres.map((x) => x.geometry.coordinates.map((c) => [c[1], c[0]]))));
    } catch (e) { if (n === demande) toast('Autres itinéraires indisponibles pour l’instant.'); }
  });
  $('navRecentrer').addEventListener('click', () => { ++demande; coucheAlternatives.clearLayers(); });

  /* ─── Lien d'itinéraire reçu ─── */
  function ouvrirLien() {
    const t = OutilsTrajet.lireLien(location.search);
    if (!t) return;
    // Un rechargement ne doit pas relancer le trajet.
    const reste = new URLSearchParams(location.search);
    ['vers', 'de', 'par', 'mode'].forEach((k) => reste.delete(k));
    history.replaceState(null, '', location.pathname + (reste.toString() ? '?' + reste : ''));
    // Sans mode dans le lien, chacun garde son véhicule.
    const radio = t.mode && document.querySelector('input[name="routeMode"][value="' + t.mode + '"]');
    if (radio) { radio.checked = true; ajusterOptionsTrajet(); }
    tracerTrajet({ lat: t.arrivee.lat, lng: t.arrivee.lng }, t.arrivee.nom, options(t));
  }
  if (document.readyState === 'complete') setTimeout(ouvrirLien, 0);
  else window.addEventListener('load', () => setTimeout(ouvrirLien, 0));

  return Object.freeze({ entete, resultat, relancer });
})();
if (typeof module !== 'undefined' && module.exports) module.exports = { OutilsTrajet };
