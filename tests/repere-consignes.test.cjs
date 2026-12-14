// Consignes de guidage : toujours en français, aucune direction OSRM brute.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const app=fs.readFileSync(path.join(__dirname,'..','repere-app.js'),'utf8');
const debut=app.indexOf('const MANOEUVRES');
const fin=app.indexOf('/* Découpe la géométrie uniquement');
const dire=new Function(app.slice(debut,fin)+'; return direManoeuvre;')();

test('« slight left » sur l’autoroute du Nord',()=>{
  assert.equal(dire({maneuver:{type:'continue',modifier:'slight left'},name:'Autoroute du Nord'}),
    'Continue légèrement à gauche sur Autoroute du Nord');
});

test('aucun mot anglais pour toutes les combinaisons',()=>{
  const types=['turn','new name','continue','merge','on ramp','off ramp','fork','end of road','roundabout','rotary','depart','arrive','notification'];
  const mods=['left','right','slight left','slight right','sharp left','sharp right','straight','uturn',undefined];
  for(const type of types) for(const modifier of mods){
    const t=dire({maneuver:{type,modifier,exit:2}});
    assert.doesNotMatch(t,/\b(left|right|slight|sharp|straight|uturn|ramp|fork|merge)\b/,type+' / '+modifier+' → '+t);
  }
});

test('cas courants',()=>{
  assert.equal(dire({maneuver:{type:'turn',modifier:'right'},name:'Rue A34'}),'Tourne à droite sur Rue A34');
  assert.equal(dire({maneuver:{type:'off ramp',modifier:'slight right'}}),'Prends la sortie légèrement à droite');
  assert.equal(dire({maneuver:{type:'continue',modifier:'uturn'}}),'Fais demi-tour');
  assert.equal(dire({maneuver:{type:'roundabout',exit:3}}),'Au rond-point, prends la 3e sortie');
});
