// Génère le style RepèreMaps (MapLibre) à partir du style « light » de Protomaps.
const b=require('@protomaps/basemaps');
const NUIT='#0B1F3A', EMERAUDE='#087F68', BLANC='#FFFFFF';
const f=Object.assign({},b.namedFlavor('light'),{
  background:'#F3F8F6', earth:'#F3F8F6',
  water:'#9CC9E0', ocean_label:'#2F5D7C',
  park_a:'#BFE5D3', park_b:'#A8DCC4', wood_a:'#D6EBDF', wood_b:'#C9E4D5', scrub_a:'#DDEEE4', scrub_b:'#D3E9DC',
  hospital:'#F6E3E3', school:'#E9EEF6', industrial:'#E8ECEC', pedestrian:'#EEF3F1', sand:'#F1EEDF', beach:'#F3EFD8',
  aerodrome:'#E6ECEF', runway:'#D3DCE0', buildings:'#DCE3E1',
  highway:'#2C4A72', highway_casing_early:NUIT, highway_casing_late:NUIT,
  major:'#FFF7E0', major_casing_early:'#8A9BB0', major_casing_late:'#8A9BB0',
  minor_a:BLANC, minor_b:BLANC, minor_casing:'#C2CDD6', minor_service:BLANC, minor_service_casing:'#D8E0E4',
  link:BLANC, link_casing:'#8A9BB0',
  bridges_highway:'#2C4A72', bridges_highway_casing:NUIT, bridges_major:'#FFF7E0', bridges_major_casing:'#8A9BB0',
  bridges_minor:BLANC, bridges_minor_casing:'#C2CDD6', bridges_link:BLANC, bridges_link_casing:'#8A9BB0',
  tunnel_highway:'#2C4A72', tunnel_highway_casing:NUIT, other:'#EEF2F2', railway:'#9AA8B4', boundaries:'#7E8FA3',
  roads_label_major:NUIT, roads_label_minor:'#3E5672', roads_label_major_halo:BLANC, roads_label_minor_halo:BLANC,
  city_label:NUIT, city_label_halo:BLANC, subplace_label:'#3E5672', subplace_label_halo:BLANC,
  state_label:'#6A7E95', state_label_halo:BLANC, country_label:'#4A5E78', address_label:'#5B6F86', address_label_halo:BLANC,
  pois:{ blue:'#2C4A72', green:EMERAUDE, lapis:'#2C4A72', pink:'#B8336A', red:'#C2410C', slategray:'#4A5E78', tangerine:'#B45309', turquoise:EMERAUDE }
});
const pmtiles=process.argv[2]||'https://build.protomaps.com/20261213.pmtiles';
const style={
  version:8, name:'RepèreMaps',
  metadata:{'repere:version':'0.1','repere:source':'Protomaps basemap light, couleurs RepèreMaps'},
  glyphs:'https://protomaps.github.io/basemaps-assets/fonts/{fontstack}/{range}.pbf',
  sprite:'https://protomaps.github.io/basemaps-assets/sprites/v4/light',
  center:[-4.02,5.34], zoom:12,
  sources:{protomaps:{type:'vector',url:'pmtiles://'+pmtiles,
    attribution:'<a href="https://protomaps.com">Protomaps</a> © <a href="https://openstreetmap.org/copyright">les contributeurs OpenStreetMap</a>'}},
  layers:b.layers('protomaps',f,{lang:'fr'})
};
require('./palette-jour.cjs')(style);
require('./autoroutes.cjs')(style, require('./autoroutes.cjs').JOUR);
require('fs').writeFileSync(process.argv[3]||'repere-style.json',JSON.stringify(style,null,1));
console.log('couches:',style.layers.length);
