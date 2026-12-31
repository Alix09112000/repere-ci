/* Repère CI — présentation des points d'intérêt (sans API secondaire).
   Les noms proviennent des lieux déjà renvoyés par notre serveur. */
const ReperePoi = (() => {
  'use strict';
  // icone : nom d'un pictogramme de repere-icones.js (Icones.svg).
  const TYPES = Object.freeze({
    pharmacie: Object.freeze({ icone: 'cross', couleur: '#D82F51', nom: 'Pharmacie' }),
    sante: Object.freeze({ icone: 'stethoscope', couleur: '#C43C5E', nom: 'Santé' }),
    ecole: Object.freeze({ icone: 'graduation-cap', couleur: '#486FD3', nom: 'École' }),
    marche: Object.freeze({ icone: 'store', couleur: '#A7612C', nom: 'Marché' }),
    restaurant: Object.freeze({ icone: 'utensils', couleur: '#CF6B21', nom: 'Restaurant' }),
    station: Object.freeze({ icone: 'fuel', couleur: '#156AA1', nom: 'Station-service' }),
    banque: Object.freeze({ icone: 'landmark', couleur: '#6254BD', nom: 'Banque' }),
    transport: Object.freeze({ icone: 'bus', couleur: '#2F6FB2', nom: 'Transport' }),
    administration: Object.freeze({ icone: 'landmark', couleur: '#596B78', nom: 'Administration' }),
    hotel: Object.freeze({ icone: 'lit', couleur: '#8A4B9E', nom: 'Hôtel' }),
    connu: Object.freeze({ icone: 'etoile', couleur: '#B07A00', nom: 'Lieu connu' }),
    commerce: Object.freeze({ icone: 'shopping-bag', couleur: '#0F8B73', nom: 'Commerce' }),
    autre: Object.freeze({ icone: 'map-pin', couleur: '#087F68', nom: 'Repère local' })
  });
  function sansAccent(texte) {
    return String(texte || '').normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '').toLowerCase();
  }
  function categorie(lieu) {
    const t = sansAccent([lieu?.categorie, lieu?.type, lieu?.libelle].filter(Boolean).join(' '));
    if (/\blieu connu\b/.test(t) || lieu?.categorie === 'connu') return 'connu';
    if (/\bhotel\b/.test(t)) return 'hotel';
    if (/arret de bus|gare routiere|bus_stop|\btransport\b/.test(t)) return 'transport';
    if (/pharma|officine/.test(t)) return 'pharmacie';
    if (/sante|hopital|clinique|dispensaire|medical/.test(t)) return 'sante';
    if (/ecole|universite|lycee|college|enseignement/.test(t)) return 'ecole';
    if (/marche|market/.test(t)) return 'marche';
    if (/restaurant|maquis|cafe|bar|snack/.test(t)) return 'restaurant';
    if (/station|carburant|essence|petrole/.test(t)) return 'station';
    if (/banque|bank|atm|guichet/.test(t)) return 'banque';
    if (/\badministration\b/.test(t)) return 'administration';
    if (/commerce|boutique|shop|magasin/.test(t)) return 'commerce';
    return 'autre';
  }
  /* Ce qu'on montre en premier quand la place manque : là où les gens vont et
     ce qui sert de repère. Un nom long ou un simple arrêt attend. */
  const UTILITE = { connu: 0, hotel: 3, marche: 0, sante: 1, pharmacie: 1, ecole: 2, station: 2, administration: 2, banque: 3, restaurant: 4, commerce: 5, autre: 6, transport: 7 };
  /* Un nom qui ne dit que le métier (« Kiosque », « Grossiste alimentaire »,
     « Coiffure dame ») ne permet pas de se repérer : il passe après les autres. */
  const METIER = 'boutique|kiosque|maquis|restaurant|bistrot?|bar|buvette|cave|garba|garbadrome|magasin|entrepot|superette|alimentation|coiffure|couture|tailleur|mercerie|quincaill?erie|pressing|blanchisserie|boulangerie|poissonnerie|bijouterie|librairie|imprimerie|photocopie|garage|vulcanisateur|cafe|cosmetique|multiservices|boisson|infirmerie|papeterie|salon|ecole|eglise|mosquee|marche|pharmacie';
  const SUITE = 'dame|femme|homme|mixte|auto|moto|general|generale|moderne|traditionnelle|africain|express|primaire|coranique|cafe|a|de|et|beaute|coiffure|restaurant|bar|papeterie|islamique|lonase';
  const GENERIQUE = new RegExp('^(?:(?:demi[ -])?gross?istes?\\b.*|(?:vente|magasin|depot|location|articles?|accessoires?|produits?|atelier) .*|(?:' + METIER + ')(?: (?:' + SUITE + '))*)$');
  function generique(lieu) { return GENERIQUE.test(sansAccent(lieu?.nom).replace(/\s+/g, ' ').trim()); }
  function utilite(lieu) {
    const t = sansAccent(String(lieu?.nom || '') + ' ' + String(lieu?.libelle || ''));
    const grand = /\b(hopital|chu|universite|grand marche|gare|mairie|stade|centre commercial|supermarche|aeroport|cathedrale|mosquee)\b/.test(t) ? -2 : 0;
    return UTILITE[categorie(lieu)] + grand + (String(lieu?.nom || '').length > 32 ? 2 : 0) + (generique(lieu) ? 8 : 0);
  }
  function profil(lieu) { return TYPES[categorie(lieu)]; }
  function valide(lieu) {
    if (!lieu || lieu.lat == null || lieu.lng == null ||
        lieu.lat === '' || lieu.lng === '') return false;
    return Number.isFinite(Number(lieu.lat)) &&
      Number.isFinite(Number(lieu.lng)) &&
      Math.abs(Number(lieu.lat)) <= 90 && Math.abs(Number(lieu.lng)) <= 180;
  }
  function selectionner(lieux, distance, maximum = 5) {
    return (Array.isArray(lieux) ? lieux : [])
      .filter(valide)
      .map(lieu => ({ lieu, distance: Number(distance(lieu)) }))
      .filter(item => Number.isFinite(item.distance) && item.distance >= 0)
      .sort((a, b) => a.distance - b.distance)
      .slice(0, Math.max(0, maximum));
  }
  function etiquettes(lieuxProches, projeter, zoom, maximum = 9) {
    if (zoom < 17) return new Set();
    const positions = [];
    const choisis = new Set();
    for (const item of lieuxProches) {
      const nom = String(item.lieu.nom || '').trim();
      if (!nom || nom.length > 65) continue;
      const p = projeter(item.lieu);
      if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
      if (positions.some(q => Math.abs(p.x - q.x) < 100 && Math.abs(p.y - q.y) < 48)) continue;
      positions.push(p);
      choisis.add(item.lieu);
      if (choisis.size >= maximum) break;
    }
    return choisis;
  }
  return Object.freeze({ categorie, profil, utilite, generique, valide, selectionner, etiquettes });
})();
