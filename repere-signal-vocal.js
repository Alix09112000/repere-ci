/* RepèreMaps — comprendre un signalement dit à voix haute.

   Entrée : le texte rendu par le téléphone (« y a gros bouchon ici »).
   Sortie : {type, sur} ou {pluie}, {non: 'passe' | 'libre'}, ou null.
   sur = false : un autre lieu est cité, ou la phrase est une question. On
   demande alors confirmation, car le signalement se pose là où l'on est.
   Aucun réseau, aucun modèle : des mots, vérifiables dans les essais. */
const SignalVocal = (() => {
  'use strict';
  // Du plus précis au plus vague : « camion en panne » passe après « feu en panne ».
  const REGLES = [
    ['controle', /\b(police|policiers?|gendarmes?|gendarmerie|controle (routier|de police))\b/],
    ['accident', /\b(accidents?|accidente|collision|carambolage|tamponne\w*|percute\w*|renverse\w*|tonneau)\b/],
    ['inondation', /\b(inond\w*|submerge\w*|sous l eau|pleine? d eau|eau (est )?(montee?|monte|partout)|eau sur la (route|voie|chaussee)|de l eau partout)\b/],
    ['route_coupee', /\b((route|voie|rue|pont|passage) (est |a ete )?(coupee?|fermee?|barree?|effondree?)|(on|ca) (ne )?passe (pas|plus))\b/],
    ['barrage', /\b(barrages?|barricades?)\b/],
    ['feu_en_panne', /\bfeux? (tricolores? |rouges? )?(est |sont )?(en panne|eteints?|gates?|(ne )?(marche(nt)?|fonctionne(nt)?) (pas|plus))\b/],
    ['travaux', /\b(travaux|chantier)\b/],
    ['nid_de_poule', /\b(nids? de poules?|trous?|crevasses?)\b/],
    ['route_impraticable', /\b(impraticable|boue|embourbe\w*|route (est )?(gatee|degradee|tres mauvaise))\b/],
    ['embouteillage', /\b(embouteill\w*|bouchons?|bouche|bouchee|bouchonne|bloques?|bloquee?s?|coinces?|coincee?s?|ralentissements?|ca (n )?avance (pas|plus)|ca (ne )?roule (pas|plus)|(gros|beaucoup de|trop de) trafic|circulation (est )?(dense|difficile|lente))\b/],
    ['danger', /\b(danger\w*|obstacles?|arbre (est )?tombe|animal|animaux|boeufs?|troupeau|en panne|huile sur la (route|voie))\b/]
  ];
  const PLUIE = /\b(pluie|pleut|il pleuvait|averse|orage)\b/;
  const PASSE = /\b(hier|avant hier|ce matin|la semaine (derniere|passee)|l annee (derniere|passee)|tout a l heure il y avait|demain)\b/;
  const LIBRE = /\b(((il )?(n )?y a|c est) (pas|plus|aucun)|plus (d|de|du)|aucun|pas (d|de|du)|fini|terminee?|degagee?|libre|ca roule bien|ca avance bien)\b/;
  // « au carrefour », « à cause », « à droite » parlent d'ici ; « à Adjamé », « vers Yopougon » non.
  const LIEU = /\b(xxa|au|aux|vers|devant|derriere|entre|cote de|pres de|niveau de|du cote de|sur le pont|sur l autoroute|sur le boulevard) (?!(cause|droite|gauche|moins|peu|l arret|milieu|feu|feux|carrefour|rond|virage|bord|moi|nous|tout|cet|cette|ce|la hauteur|l instant|moment)\b)[a-z]{3,}/;
  const QUESTION = /^(est ce|c est quoi|ou |quand|pourquoi|y a t il)/;

  function nettoyer(t) {
    return String(t || '').toLowerCase().replace(/œ/g, 'oe').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 200);
  }
  function lire(texte) {
    const s = nettoyer(texte);
    if (!s) return null;
    const r = REGLES.find(([, m]) => m.test(s));
    if (!r) return PLUIE.test(s) && !LIBRE.test(s) ? { pluie: true } : null;
    if (PASSE.test(s)) return { non: 'passe' };
    // « ça n'avance pas », « le feu ne marche pas » : le refus fait partie du signalement.
    // « à » (lieu) ne se confond plus avec « a » (« y a bouchon »).
    const l = nettoyer(String(texte).replace(/(^|\s)[àÀ](?=\s)/g, '$1xxa'));
    if (LIBRE.test(s.replace(r[1], ' x '))) return { non: 'libre' };
    return { type: r[0], sur: !LIEU.test(l) && !QUESTION.test(s) };
  }
  return Object.freeze({ lire, nettoyer });
})();
if (typeof module !== 'undefined' && module.exports) module.exports = { SignalVocal };
