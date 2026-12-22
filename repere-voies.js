/* RepèreMaps — voies à prendre et limite de vitesse pendant le guidage.

   Données : réponse Valhalla au format OSRM.
   - Voies : steps[].intersections[].lanes = [{ indications: ['left','straight'],
     valid: bool, active?: bool, valid_indication?: 'left' }]. Valhalla ne les
     écrit que là où OpenStreetMap porte des balises turn:lanes ; ailleurs,
     rien ne s'affiche (on n'invente pas de voies).
   - Limite : legs[0].annotation.maxspeed[i] pour le segment i du tracé
     (entre les points i et i+1) : { speed, unit } | { none: true } | { unknown: true }.
     Valhalla ne la renvoie que si la requête demande l'attribut
     shape_attributes.speed_limit ; elle n'existe que là où OSM a maxspeed=*. */
const RepereVoies = (() => {
  'use strict';

  // Pictogrammes (viewBox 24×24, trait) par indication OSRM.
  const TRACES = Object.freeze({
    straight: 'M12 21V4M6 10l6-6 6 6',
    'slight left': 'M14 21v-7l-6-7M8 13V7h6',
    left: 'M15 21V12a3 3 0 00-3-3H5M9 5L5 9l4 4',
    'sharp left': 'M15 21V8L6 17M6 11v6h6',
    'slight right': 'M10 21v-7l6-7M16 13V7h-6',
    right: 'M9 21V12a3 3 0 013-3h7M15 5l4 4-4 4',
    'sharp right': 'M9 21V8l9 9M18 11v6h-6',
    uturn: 'M9 21V9a4 4 0 018 0v4M13 11l4 4 4-4',
    none: 'M12 21V4'
  });

  function trace(indication) {
    return TRACES[indication] || TRACES.straight;
  }

  /* Voies du carrefour où se fait la manœuvre de cette étape. OSRM les place
     sur la première intersection de l'étape (le point de manœuvre). */
  function voies(etape) {
    const inter = etape && Array.isArray(etape.intersections) ? etape.intersections[0] : null;
    const brut = inter && Array.isArray(inter.lanes) ? inter.lanes : null;
    if (!brut || brut.length < 2 || brut.length > 8) return null;
    const liste = brut.map((v) => {
      const ind = Array.isArray(v && v.indications) ? v.indications.filter((x) => typeof x === 'string') : [];
      const bonne = !!(v && (v.active || v.valid));
      // Sur une bonne voie, on montre la direction à suivre ; sinon la première marquée.
      const fleche = (bonne && v.valid_indication) || ind[0] || 'straight';
      return { fleche, bonne };
    });
    // Sans aucune voie recommandée, l'information n'aide pas : on ne montre rien.
    return liste.some((v) => v.bonne) ? liste : null;
  }

  /* Valeur en km/h d'une entrée maxspeed, ou null si inconnue / sans limite. */
  function kmh(entree) {
    if (!entree || typeof entree !== 'object' || entree.none || entree.unknown) return null;
    const v = Number(entree.speed);
    if (!Number.isFinite(v) || v <= 0 || v > 200) return null;
    return entree.unit === 'mph' ? Math.round(v * 1.609) : Math.round(v);
  }

  /* Limite au point d'avancement donné (mètres depuis le départ).
     cum[i] = distance cumulée jusqu'au point i du tracé. */
  function limite(maxspeed, cum, avance) {
    if (!Array.isArray(maxspeed) || !maxspeed.length || !Array.isArray(cum) || cum.length < 2) return null;
    const a = Number(avance) || 0;
    let bas = 0, haut = cum.length - 2;
    while (bas < haut) {                      // dernier segment dont le début ≤ avance
      const m = (bas + haut + 1) >> 1;
      if (cum[m] <= a) bas = m; else haut = m - 1;
    }
    return kmh(maxspeed[Math.min(bas, maxspeed.length - 1)]);
  }

  /* Au-delà de la limite, avec une marge (GPS imprécis) : 5 km/h. */
  function depasse(vitesseKmh, limiteKmh) {
    return Number.isFinite(vitesseKmh) && Number.isFinite(limiteKmh) && vitesseKmh > limiteKmh + 5;
  }

  return Object.freeze({ voies, kmh, limite, depasse, trace });
})();
if (typeof module !== 'undefined') module.exports = RepereVoies;
