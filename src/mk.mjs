import fs from 'fs';const r=f=>fs.readFileSync(f,'utf8');
const st=s=>s.replace(/^import .*['"]\.\/.*;$/gm,'').replace(/^export \{.*\};?$/gm,'').replace(/^export default /gm,'').replace(/^export /gm,'');
// un módulo en su propio bloque: devuelve lo que exporta
const mod=(f,names)=>`const { ${names} } = (() => {\n${st(r(f))}return { ${names} };\n})();\n`;
const m=r('main.js');const imp=m.match(/^import .*;$/gm).filter(l=>!l.includes("'./")).join('\n');
// cada módulo en su propio bloque para que no choquen los nombres
let js=imp+'\nconst { buildVehicle, VEH } = (() => {\n'+st(r('build.js'))+st(r('vehicles.js'))+'return { buildVehicle, VEH };\n})();\nconst { Sim, qrot, qinv, Pilot, SPEC } = (() => {\n'+st(r('sim.js'))+st(r('pilot.js'))+'return { Sim, qrot, qinv, Pilot, SPEC };\n})();\n'
  // el modelo de vuelo de Last Loop y el ascenso que lo une a la simulación
  +mod('flight/Staging.js','buildStages')+mod('flight/FlightPhaseController.js','FLIGHT_PHASES, getPhaseLabel, FlightPhaseController')
  +mod('flight/FlightModel.js','FLIGHT_WORLD, FLIGHT_TARGETS, FlightModel')+mod('flight/FlightSimulator.js','FlightSimulator')+mod('ascent.js','Ascent, KM')
  +m.replace(/^import .*;$/gm,'');
const test=js; const prod=js.replace(/^\/\*TEST\*\/.*$/m,'');
// TEST=<ruta> escribe además una versión con ganchos para pruebas automáticas (window.__t)
fs.mkdirSync('../docs',{recursive:true});if(process.env.TEST)fs.writeFileSync(process.env.TEST,r('page.html').replace('/*JS*/',()=>test));fs.writeFileSync('../docs/index.html',r('page.html').replace('/*JS*/',()=>prod));
