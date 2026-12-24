/* RepèreMaps — le temps là où l'on regarde, et la pluie qui arrive.
   Prévisions MET Norway (CC BY 4.0) par notre serveur, qui n'envoie qu'une case
   d'environ dix kilomètres : ni position exacte, ni adresse du téléphone. */
const Meteo = (() => {
  'use strict';
  const FRAIS = 15 * 60000;
  let derniere = null, cle = '', quand = 0, demande = 0, minuteur = null;

  function icone(m) {
    const s = m.symbole;
    if (/thunder/.test(s)) return ['orage', 'Orage'];
    if (/rain|sleet|snow/.test(s)) return ['pluie', /heavy/.test(s) ? 'Forte pluie' : /light/.test(s) ? 'Petite pluie' : 'Pluie'];
    if (s === 'fog') return ['brume', 'Brume'];
    if (s === 'clearsky' || s === 'fair') return m.nuit ? ['lune', 'Ciel dégagé'] : ['soleil', s === 'fair' ? 'Beau temps' : 'Grand soleil'];
    if (s === 'partlycloudy') return m.nuit ? ['nuage', 'Quelques nuages'] : ['eclaircie', 'Éclaircies'];
    return ['nuage', 'Nuageux'];
  }
  function pluie(d) {
    if (!d || !d.pluie) return '';
    const n = d.pluie.forte ? 'Forte pluie' : 'Pluie', m = d.pluie.dans_min;
    return m < 5 ? n + ' en ce moment' : n + ' dans ' + (m < 55 ? Math.round(m / 5) * 5 + ' min' : Math.round(m / 60) + ' h');
  }
  function dessiner() {
    const b = $('meteoPastille');
    b.hidden = !derniere;
    if (!derniere) return;
    const [i, mot] = icone(derniere.maintenant), p = pluie(derniere);
    b.innerHTML = Icones.svg(i, 20) + '<span></span>';
    b.lastChild.textContent = derniere.maintenant.temperature + '°' + (p ? ' · ' + p : '');
    b.classList.toggle('forte', !!(derniere.pluie && derniere.pluie.forte));
    b.setAttribute('aria-label', 'Météo : ' + mot + ', ' + derniere.maintenant.temperature + ' degrés' + (p ? '. ' + p : ''));
  }
  async function charger() {
    const c = map.getCenter();
    if (document.hidden || navigator.onLine === false || Nav.actif) return;
    if (!dansZoneCouverte(c.lat, c.lng)) { derniere = null; cle = ''; dessiner(); return; }
    const k = c.lat.toFixed(1) + ',' + c.lng.toFixed(1);
    if (k === cle && Date.now() - quand < FRAIS) return;
    const n = ++demande;
    cle = k; quand = Date.now();
    try {
      const d = await Api.meteo(c.lat, c.lng);
      if (n !== demande) return;
      derniere = d && d.maintenant ? d : null;
    } catch (e) {
      if (n !== demande) return;
      derniere = null;
      quand = Date.now() - FRAIS + 60000;     // nouvel essai dans une minute
    }
    dessiner();
  }
  function detail() {
    if (!derniere) return;
    const c = ouvrirFeuille('Météo'), m = derniere.maintenant, [i, mot] = icone(m);
    const h = document.createElement('div');
    h.className = 'repere-meteo-haut';
    h.innerHTML = Icones.svg(i, 46) + '<div><strong></strong><span></span></div>';
    h.querySelector('strong').textContent = m.temperature + '°';
    h.querySelector('span').textContent = pluie(derniere) || mot + ', pas de pluie dans les 3 heures';
    const l = document.createElement('div');
    l.className = 'repere-meteo-heures';
    derniere.heures.forEach((x, n) => {
      const e = document.createElement('div'), [ic, nom] = icone(x);
      e.innerHTML = '<small></small>' + Icones.svg(ic, 24) + '<b></b><em></em>';
      e.querySelector('small').textContent = '+' + (n + 1) + ' h';
      e.querySelector('b').textContent = x.temperature + '°';
      e.querySelector('em').textContent = x.pluie_mm >= .1 ? String(x.pluie_mm).replace('.', ',') + ' mm' : '';
      e.setAttribute('aria-label', 'Dans ' + (n + 1) + ' h : ' + nom + ', ' + x.temperature + ' degrés');
      l.appendChild(e);
    });
    const s = document.createElement('a');
    s.className = 'sub';
    s.href = 'https://www.met.no/en';
    s.target = '_blank';
    s.rel = 'noopener';
    s.textContent = derniere.attribution;
    c.append(h, l, s);
  }
  $('meteoPastille').addEventListener('click', detail);
  map.on('moveend', () => { clearTimeout(minuteur); minuteur = setTimeout(charger, 900); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) charger(); });
  setInterval(charger, 5 * 60000);
  minuteur = setTimeout(charger, 1200);
  /* Pour la fiche d'un trajet : seulement une forte pluie, ça change la route. */
  return Object.freeze({ charger, avertir: () => (derniere && derniere.pluie && derniere.pluie.forte ? pluie(derniere) : '') });
})();
