// Génère le style de nuit RepèreMaps (MapLibre) à partir du style « dark » de
// Protomaps : bleu nuit, routes plus claires, textes lisibles sans éblouir.
// Usage : node generer-style-nuit.cjs [url TileJSON] [fichier de sortie]
const b=require('@protomaps/basemaps');
const TERRE='#1E2A38', EAU='#0F1A28', CONTOUR='#141E2B';
const ROUTE='#33445A', MAJEURE='#4A5D76', AUTOROUTE='#6A7F9C', TEXTE='#C7D2DE', TEXTE2='#93A3B5';
const f=Object.assign({},b.namedFlavor('dark'),{
  background:TERRE, earth:TERRE, water:EAU, ocean_label:'#5C7A99',
  park_a:'#1D3A31', park_b:'#1F4034', wood_a:'#1B332B', wood_b:'#1D372E', scrub_a:'#1F3029', scrub_b:'#21332C',
  hospital:'#33262C', school:'#232F40', industrial:'#232D3A', pedestrian:'#243040', sand:'#2E2E2A', beach:'#33322C',
  aerodrome:'#243041', runway:'#3A4A5E', buildings:'#2B3848',
  highway:AUTOROUTE, highway_casing_early:CONTOUR, highway_casing_late:CONTOUR,
  major:MAJEURE, major_casing_early:CONTOUR, major_casing_late:CONTOUR,
  minor_a:ROUTE, minor_b:ROUTE, minor_casing:CONTOUR, minor_service:'#2C3B4E', minor_service_casing:CONTOUR,
  link:MAJEURE, link_casing:CONTOUR, other:'#2C3B4E', railway:'#55657A', boundaries:'#6B7F96',
  bridges_highway:AUTOROUTE, bridges_highway_casing:CONTOUR, bridges_major:MAJEURE, bridges_major_casing:CONTOUR,
  bridges_minor:ROUTE, bridges_minor_casing:CONTOUR, bridges_link:MAJEURE, bridges_link_casing:CONTOUR,
  tunnel_highway:'#4E5F76', tunnel_highway_casing:CONTOUR,
  roads_label_major:TEXTE, roads_label_minor:TEXTE2, roads_label_major_halo:EAU, roads_label_minor_halo:EAU,
  city_label:'#E3EAF1', city_label_halo:EAU, subplace_label:TEXTE2, subplace_label_halo:EAU,
  state_label:'#8296AD', state_label_halo:EAU, country_label:'#9AACBF', address_label:TEXTE2, address_label_halo:EAU,
  pois:{ blue:'#7FB0E8', green:'#4FD1A5', lapis:'#7FB0E8', pink:'#F08AC0', red:'#F59E83', slategray:'#A7B4C2', tangerine:'#F5B070', turquoise:'#4FD1C5' }
});
const tilejson=process.argv[2]||'https://tuiles-production.up.railway.app/afrique-ouest.json';
const style={
  version:8, name:'RepèreMaps nuit',
  metadata:{'repere:version':'0.1','repere:source':'Protomaps basemap dark, couleurs RepèreMaps nuit'},
  glyphs:'https://protomaps.github.io/basemaps-assets/fonts/{fontstack}/{range}.pbf',
  sprite:'https://protomaps.github.io/basemaps-assets/sprites/v4/dark',
  center:[-4.02,5.34], zoom:12,
  sources:{protomaps:{type:'vector',url:tilejson,
    attribution:'<a href="https://protomaps.com">Protomaps</a> © <a href="https://openstreetmap.org/copyright">les contributeurs OpenStreetMap</a>'}},
  layers:b.layers('protomaps',f,{lang:'fr'})
};
require('./autoroutes.cjs')(style);
require('fs').writeFileSync(process.argv[3]||'reperemaps-nuit.json',JSON.stringify(style,null,1));
console.log('couches :',style.layers.length);
