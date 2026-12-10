import fs from 'fs';const r=f=>fs.readFileSync(f,'utf8');
const st=s=>s.replace(/^import .*'\.\/.*;$/gm,'').replace(/^export \{.*\};?$/gm,'').replace(/^export /gm,'');
const m=r('main.js');const imp=m.match(/^import .*;$/gm).filter(l=>!l.includes("'./")).join('\n');
// cada módulo en su propio bloque para que no choquen los nombres
let js=imp+'\nconst { buildVehicle, VEH } = (() => {\n'+st(r('build.js'))+st(r('vehicles.js'))+'return { buildVehicle, VEH };\n})();\nconst { Sim, qrot, qinv, Pilot, SPEC } = (() => {\n'+st(r('sim.js'))+st(r('pilot.js'))+'return { Sim, qrot, qinv, Pilot, SPEC };\n})();\n'+m.replace(/^import .*;$/gm,'');
const test=js; const prod=js.replace(/^\/\*TEST\*\/.*$/m,'');
fs.mkdirSync('../docs',{recursive:true});if(process.env.TEST)fs.writeFileSync('/home/claude/d/out/test.html',r('page.html').replace('/*JS*/',()=>test));fs.writeFileSync('../docs/index.html',r('page.html').replace('/*JS*/',()=>prod));
