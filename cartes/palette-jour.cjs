/* Couleurs de jour, appliquées par-dessus le style de base.

   Le sol est légèrement plus soutenu que les rues : les rues blanches se
   détachent d'elles-mêmes, et leur contour peut s'effacer. Parcs et eau plus
   francs, bâtiments discrets, grands axes jaune doux.
   En ligne de commande :  node cartes/palette-jour.cjs */
const SOL = '#EEF1EC', RUE = '#FFFFFF', BORD = '#D5DBD8', AXE = '#FFE9A6', BORD_AXE = '#E3C376';
const PARC = '#BDE3C4', BOIS = '#CBE8CE', HERBE = '#D8EDD6', EAU = '#8FD0EC', TEXTE = '#4F6068';
const FIN = ['interpolate', ['exponential', 1.6], ['zoom'], 12, 0, 13, 0.6, 18, 1.2];
module.exports = function peindre(style) {
  const c = new Map(style.layers.map((l) => [l.id, l]));
  const mettre = (id, k, v) => { const l = c.get(id); if (l) l.paint = Object.assign({}, l.paint, { [k]: v }); };
  mettre('background', 'background-color', SOL);
  mettre('earth', 'fill-color', SOL);
  mettre('water', 'fill-color', EAU);
  mettre('landuse_park', 'fill-color', ['match', ['get', 'kind'],
    ['national_park', 'park', 'cemetery', 'protected_area', 'nature_reserve', 'golf_course'], PARC, ['forest', 'wood'], BOIS,
    ['scrub', 'grassland', 'grass'], HERBE, ['sand'], '#F4EBCB', ['military', 'naval_base', 'airfield'], '#E3E8E4', SOL]);
  mettre('landuse_urban_green', 'fill-color', PARC);
  mettre('landuse_hospital', 'fill-color', '#FBE3E4');
  mettre('landuse_school', 'fill-color', '#E6ECF7');
  mettre('landuse_industrial', 'fill-color', '#E8E9EC');
  mettre('landuse_pedestrian', 'fill-color', '#F6F7F4');
  mettre('landuse_beach', 'fill-color', '#F8EFCF');
  mettre('landuse_zoo', 'fill-color', HERBE);
  mettre('buildings', 'fill-color', '#DDE1DC');
  mettre('buildings', 'fill-opacity', ['interpolate', ['linear'], ['zoom'], 14, 0.45, 16, 0.85]);
  mettre('buildings', 'fill-outline-color', '#CDD3CD');
  for (const l of style.layers) {
    if (l.type !== 'line' || !/^roads_/.test(l.id) || /highway|tunnel|rail|runway|taxiway|pier/.test(l.id)) continue;
    const bord = /casing/.test(l.id), axe = /major/.test(l.id);
    if (!bord && !axe && !/other/.test(l.id)) l.paint['line-color'] = RUE;
    if (axe) l.paint['line-color'] = bord ? BORD_AXE : AXE;
    else if (bord) l.paint['line-color'] = BORD;
    if (bord) l.paint['line-width'] = FIN;
    l.layout = Object.assign({}, l.layout, { 'line-join': 'round' }, bord ? {} : { 'line-cap': 'round' });
  }
  for (const id of ['roads_labels_minor', 'address_label', 'places_subplace']) mettre(id, 'text-color', TEXTE);
  mettre('roads_labels_major', 'text-color', '#3A4A50');
  for (const id of ['water_waterway_label', 'water_label_ocean', 'water_label_lakes']) { mettre(id, 'text-color', '#1F6A8C'); mettre(id, 'text-halo-color', EAU); }
  return style;
};
if (require.main === module) {
  const fs = require('node:fs'), p = require('node:path').join(__dirname, 'reperemaps-style.json');
  const t = fs.readFileSync(p, 'utf8');
  fs.writeFileSync(p, JSON.stringify(module.exports(JSON.parse(t)), null, (t.match(/\n( +)"/) || [, ''])[1].length || undefined) + (t.endsWith('\n') ? '\n' : ''));
}
