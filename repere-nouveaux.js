/* RepèreMaps — ce qui vient d'être ajouté, marqué d'une couleur sur la carte.

   - Mes repères : une petite épingle aux couleurs du pays, lue sur ce téléphone.
     Les repères des autres ne sont jamais montrés : ce sont souvent des maisons.
   - Lieux publics ajoutés par les habitants et vérifiés : un anneau de couleur
     pendant 30 jours (« nouveau » dans la réponse du serveur). */
const Nouveaux = (() => {
  'use strict';
  const JOURS = 30;
  const recent = (t) => Number.isFinite(t) && Date.now() - t < JOURS * 864e5;
  const anneaux = L.layerGroup().addTo(map), miens = L.layerGroup().addTo(map);
  let publics = [];

  function dessinerPublics() {
    anneaux.clearLayers();
    publics.forEach((l) => L.marker([Number(l.lat), Number(l.lng)], {
      interactive: false, keyboard: false,
      icon: L.divIcon({ className: 'repere-neuf', iconSize: [38, 38], iconAnchor: [19, 19], html: '<i style="border-color:' + Pays.logo() + '"></i>' })
    }).addTo(anneaux));
  }
  function dessinerMiens() {
    miens.clearLayers();
    Lieux.liste().forEach((l) => {
      if (l.public || !Number.isFinite(l.lat) || !Number.isFinite(l.lng)) return;
      const bulle = document.createElement('div'), nom = document.createElement('b'), note = document.createElement('div');
      nom.textContent = l.nom || 'Mon repère';
      note.textContent = 'Visible par vous seul';
      bulle.append(nom, note);
      L.marker([l.lat, l.lng], {
        title: l.nom || 'Mon repère', keyboard: true,
        icon: L.divIcon({
          className: 'repere-mien' + (recent(l.ajoute) ? ' neuf' : ''), iconSize: [26, 32], iconAnchor: [13, 30],
          html: '<svg viewBox="30 5 140 185" width="24" height="31" aria-hidden="true"><path d="M100 10C65 10 37 38 37 73c0 45 63 112 63 112s63-67 63-112c0-35-28-63-63-63Z" fill="' + Pays.logo() + '" stroke="#fff" stroke-width="10"/><circle cx="100" cy="73" r="24" fill="#fff"/></svg>'
        })
      }).bindPopup(bulle).addTo(miens);
    });
  }
  addEventListener('repere-pays', () => { dessinerPublics(); dessinerMiens(); });
  addEventListener('repere-lieux', dessinerMiens);
  dessinerMiens();
  return { publics(l) { publics = (l || []).filter((x) => x.nouveau === true); dessinerPublics(); } };
})();
