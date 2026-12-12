import { Builder, setSeed, add, TAU } from './build.js';
const W = 0xe9ebee, K = 0x16181c, OR = 0xff4a14, GR = 0x8d949d, DG = 0x3b4047, GOLD = 0xc98a2b, STEEL = 0xb4bac2;
const bell = (z, rt, re, L) => [[z, rt * 1.5], [z - L * .14, rt], [z - L * .4, rt + (re - rt) * .5], [z - L * .7, rt + (re - rt) * .82], [z - L, re]];

// ---------- Cohetes: cada uno se describe con datos y un único constructor lo arma ----------
// Las cotas z van a lo largo del eje, con la punta hacia +z. Los perfiles son [[z, radio], ...] de abajo arriba.
//   fairing      perfil de la cofia, de la base a la punta; el satélite va dentro
//   stages       etapas de arriba abajo; la primera es la que se queda con la carga
//     name, prof, col   nombre, perfil exterior y color de la piel
//     skin              tramos de piel [[z0, z1, color, material], ...], de arriba abajo (por defecto, uno)
//     frames, frame     cuadernas: [primera z, paso, hasta z] y [ancho, alto]
//     stringers         número de largueros
//     tanks             [[nombre, z0, z1, { r, vol, col, inner, size }], ...]; vol: cuánto explota
//     plumbing          { feed: [z0, z1], race: [z0, z1, radio], he: [z, radio de giro, tamaño] }
//     legs              número de patas de aterrizaje plegadas
//     engines           { name, z, n, rr, center, bell: [garganta, salida, largo], flame, thrust, skirt: [z, radio], plate, vacuum }
//                       n motores en corona de radio rr (más uno central con center); vacuum: una sola tobera de vacío
//     interstage        { z0, z1, fins, finZ, finS, truss } encima de la etapa; se suelta con ella
//   boosters     { n, a0, dist, names, prof, nose, col, noseCol, solid, vol, bell, eng: { n, rr }, flame, thrust, label }
//   accel        aceleración con todos los motores a fondo (17 por defecto)
// Los pasos de separación, las toberas y el empuje de cada motor se deducen de la descripción.
const rAt = (pr, z) => { // radio del perfil a la altura z
  if (z <= pr[0][0]) return pr[0][1];
  for (let i = 1; i < pr.length; i++) { if (z === pr[i][0]) return pr[i][1]; if (z < pr[i][0]) return pr[i - 1][1] + (pr[i][1] - pr[i - 1][1]) * (z - pr[i - 1][0]) / (pr[i][0] - pr[i - 1][0]); }
  return pr[pr.length - 1][1];
};
const span = (pr, z0, z1) => [[z0, rAt(pr, z0)], ...pr.filter(p => p[0] > z0 && p[0] < z1), [z1, rAt(pr, z1)]];
// Posición de cada motor de un grupo: corona de n (o uno solo) y, si se pide, uno central
const ring = (n, rr, center) => [...(n > 1 ? [...Array(n)].map((_, i) => [Math.cos(i / n * TAU) * rr, Math.sin(i / n * TAU) * rr]) : [[0, 0]]), ...(center ? [[0, 0]] : [])];
// Dónde va cada acelerador; se redondea para que los que caen sobre un eje queden justo en él
const spots = B => B.names.map((name, i) => { const a = (B.a0 || 0) + i / B.n * TAU, u = [Math.cos(a), Math.sin(a)].map(v => Math.round(v * 1e12) / 1e12); return { name, u, X: u[0] * B.dist, Y: u[1] * B.dist }; });
const stageParts = S => [S.interstage && (S.interstage.name || 'Interetapa'), S.name, ...(S.tanks || []).map(t => t[0]), S.plumbing && 'Tuberías y helio', S.legs && 'Patas de aterrizaje', S.engines.name].filter(Boolean);

// Fragmentos [i0, i1) de la fila más alta (dir 1) o más baja (dir -1), según su centro
const edge = (b, i0, i1, dir) => { let e = -Infinity; for (let i = i0; i < i1; i++) e = Math.max(e, b.sh[i].c[2] * dir); const out = []; for (let i = i0; i < i1; i++) if (b.sh[i].c[2] * dir > e - .1) out.push(i); return out; };
// Devuelve los fragmentos del soporte, de abajo arriba, para unirlo luego al adaptador
function payload(b, z0) {
  const p = b.part('Satélite'), z = z0 + .75, body = b.sh.length;
  b.box(p, [0, 0, z], [.6, .6, .8], { col: GOLD, mat: 6 }, [2, 2, 2]); const bodyEnd = b.sh.length;
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) b.box(p, [s * (.36 + i * .05), 0, z], [.025, .62, .85], { col: 0x1a2c66, mat: 4 }, [1, 3, 3]);
  b.loft(p, [[z + .45, .04], [z + .53, .18], [z + .63, .28]], { col: W, th: .015, size: .22, ext: 0, inner: W });
  const mount = b.rod(p, [0, 0, z0], [0, 0, z0 + .4], .2, { col: STEEL, k: 8 });
  // El soporte sostiene la cara inferior del cuerpo del satélite
  edge(b, body, bodyEnd, -1).forEach(i => b.bonds.push([mount[mount.length - 1], i, 1.5]));
  return mount;
}
function interstage(b, I, r0, r1) {
  const p = b.part(I.name || 'Interetapa'), { z0, z1 } = I;
  if (I.truss) { // celosía abierta: se ve el motor de la etapa de arriba
    for (let i = 0; i < 8; i++) for (const d of [-.5, .5]) { const a = i / 8 * TAU, e = (i + d) / 8 * TAU; b.rod(p, [Math.cos(a) * (r0 - .04), Math.sin(a) * (r0 - .04), z0 + .05], [Math.cos(e) * (r1 - .04), Math.sin(e) * (r1 - .04), z1 - .05], .03, { col: STEEL, ext: 1 }); }
  } else b.loft(p, [[z0, r0], [z1, r1]], { hard: 1, col: K, inner: DG, str: .7 });
  b.frame(p, z0 + .05, r0 - .03, r0 - .03, .08, .06, 16); b.frame(p, z1 - .05, r1 - .03, r1 - .03, .08, .06, 16);
  if (I.fins) { // aletas de rejilla
    const s = I.finS || 1, fz = I.finZ ?? (z0 + z1) / 2;
    for (let i = 0; i < I.fins; i++) {
      const a = i * (TAU / I.fins) + Math.PI / I.fins, c = Math.cos(a), sn = Math.sin(a), R = q => [c * q[0] - sn * q[1], sn * q[0] + c * q[1], q[2]];
      for (let j = 0; j < 5; j++) b.box(p, add(R([r1 + .25 * s, (-.2 + j * .1) * s, 0]), [0, 0, fz]), [.46 * s, .014, .1], { col: GR, rot: R, ext: 1 }, [3, 1, 1]);
      for (let j = 0; j < 5; j++) b.box(p, add(R([r1 + (.05 + j * .1) * s, 0, 0]), [0, 0, fz]), [.014, .42 * s, .1], { col: GR, rot: R, ext: 1 }, [1, 3, 1]);
    }
  }
}
function engines(b, E, zb, r) {
  const p = b.part(E.name), [rt, re, L] = E.bell;
  if (E.vacuum) {
    b.loft(p, bell(E.z, rt, re, L), { col: DG, inner: 0x6b4a3a, mat: 0, size: .26, th: .02, ext: 0 });
    b.box(p, [.2, 0, E.z], [.2, .2, .22], { col: GR }, [2, 2, 1]);
    const k = Math.min(.5, r - .05); for (let i = 0; i < 4; i++) b.rod(p, [Math.cos(i * 1.57) * .1, Math.sin(i * 1.57) * .1, E.z - .05], [Math.cos(i * 1.57) * k, Math.sin(i * 1.57) * k, E.z + .15], .025, { col: STEEL });
    return;
  }
  if (E.skirt) b.loft(p, [E.skirt, [zb, r]], { hard: 1, col: K, inner: DG });
  const ps = E.plateSize || E.rr * 2; b.box(p, [0, 0, E.plate], [ps, ps, .05], { col: GR, str: 1.5 }, [5, 5, 1]);
  const k = re / .185; // bombas y tuberías a escala de la tobera
  for (const [x, y] of ring(E.n, E.rr, E.center)) {
    b.loft(p, bell(E.z, rt, re, L), { at: q => add(q, [x, y, 0]), col: 0x5d5f66, inner: 0x7a4c34, mat: 0, size: .2, th: .015 });
    b.box(p, [x * .86, y * .86, E.z - .03], [.13 * k, .13 * k, .16 * k], { col: GOLD }); b.rod(p, [x, y, E.plate], [x * .5, y * .5, zb - .1], .025 * k, { col: STEEL });
  }
}
function stage(b, S, up) {
  const pr = S.prof, z0 = pr[0][0], z1 = pr[pr.length - 1][0], r = pr[0][1];
  if (S.interstage) { const r0 = rAt(pr, S.interstage.z0); interstage(b, S.interstage, r0, up ? up.prof[0][1] : r0); }
  let p = b.part(S.name);
  for (const [a, c, col = S.col ?? W, mat] of S.skin || [[z0, z1]]) b.loft(p, span(pr, a, c), { hard: 1, col, mat });
  const [f0, df, f1] = S.frames || [z0 + .2, .45, z1 - .1], [fw, fh] = S.frame || [.05, .05];
  for (let z = f0; z < f1; z += df) { const q = rAt(pr, z) - .035; b.frame(p, z, q, q, fw, fh, 16); }
  for (let i = 0; i < (S.stringers || 0); i++) { const a = i / S.stringers * TAU, q = r - .06; b.rod(p, [Math.cos(a) * q, Math.sin(a) * q, z0], [Math.cos(a) * q, Math.sin(a) * q, z1 - .05], .02, { col: 0x8f9a4c, k: 4 }); }
  for (const [name, a, c, o = {}] of S.tanks || []) { p = b.part(name, { vol: o.vol ?? 1 }); b.tank(p, a, c, o.r ?? rAt(pr, a) - .14, { col: o.col ?? STEEL, inner: o.inner ?? STEEL, mat: 0, size: o.size ?? .4 }); }
  if (S.plumbing) {
    const { feed, race, he } = S.plumbing; p = b.part('Tuberías y helio');
    for (const s of [-1, 1]) { b.rod(p, [s * .12, 0, feed[0]], [s * .12, 0, feed[1]], .05, { col: STEEL }); b.rod(p, [0, s * race[2], race[0]], [0, s * race[2], race[1]], .035, { col: GR, ext: 1 }); }
    for (let i = 0; i < 4; i++) { const a = i * 1.57 + .78; b.ball(p, [Math.cos(a) * he[1], Math.sin(a) * he[1], he[0]], he[2], { col: K, size: he[2], th: .02, ext: 0, mat: 0 }); }
  }
  if (S.legs) {
    p = b.part('Patas de aterrizaje'); const L = (z1 - z0) * .22;
    for (let i = 0; i < S.legs; i++) { const a = (i + .5) / S.legs * TAU, c = Math.cos(a), s = Math.sin(a), R = q => [c * q[0] - s * q[1], s * q[0] + c * q[1], q[2]]; b.box(p, add(R([r + .03, 0, 0]), [0, 0, z0 + L / 2 + .05]), [.05, .16, L], { col: K, rot: R, ext: 1 }, [1, 2, 4]); }
  }
  engines(b, S.engines, z0, r);
}
function boosters(b, B, core) {
  const pr = B.prof, z0 = pr[0][0], z1 = pr[pr.length - 1][0], [rt, re, L] = B.bell;
  for (const { name, u, X, Y } of spots(B)) {
    const at = q => add(q, [X, Y, 0]), p = b.part(name, { vol: B.vol ?? 1.2 });
    let v = [-u[1], u[0]]; if (v[1] < 0) v = [u[1], -u[0]]; // perpendicular hacia +y
    if (B.nose) b.loft(p, B.nose, { at, col: B.noseCol ?? OR });
    b.loft(p, pr, { at, hard: 1, col: B.col ?? W });
    if (B.solid) b.loft(p, [[z0 + .2, rAt(pr, z0 + .2) * .675], [z1 - .1, rAt(pr, z1 - .1) * .675]], { at, hard: 1, col: 0x6b625a, inner: 0x9a5a3a, mat: 0, ext: 0, th: .08, size: .42 });
    for (let z = z0 + .3; z < z1; z += .6) { const q = rAt(pr, z) - .03; b.frame(p, z, q, q, .05, .1, 10, {}, Y, X); }
    if (B.eng) { const s = rAt(pr, z0 + .1) * 1.42; b.box(p, [X, Y, z0 + .1], [s, s, .05], { col: GR, str: 1.5 }, [3, 3, 1]); } // placa que sujeta las toberas y llega a la piel
    for (const [x, y] of ring(B.eng?.n, B.eng?.rr)) b.loft(p, bell(z0 + .05, rt, re, L), { at: q => add(q, [X + x, Y + y, 0]), col: DG, inner: 0x7a4c34, mat: 0, size: .24, th: .02 });
    for (const z of [z0 + .6, z1 - .4]) { // puntales hasta la etapa central
      const a = rAt(core, z) - .01, o = B.dist - rAt(pr, z) + .02;
      for (const y of [-.1, .1]) b.rod(p, [u[0] * a + v[0] * y, u[1] * a + v[1] * y, z], [u[0] * o + v[0] * y, u[1] * o + v[1] * y, z], .03, { col: STEEL, str: .6, ext: 1 });
    }
  }
}
function rocket(d, R) {
  const b = new Builder(d), F = R.fairing, z = F[0][0];
  const p = b.part('Cofia');
  for (const s of [0, 1]) b.loft(p, F, { col: R.fairingCol ?? W, a0: s * Math.PI, a1: (s + 1) * Math.PI, th: .035, size: .4 });
  b.frame(p, z + .05, F[0][1] - .04, F[0][1] - .04, .08, .06, 16);
  const mount = payload(b, z);
  R.stages.forEach((S, i) => stage(b, S, R.stages[i - 1]));
  if (R.boosters) boosters(b, R.boosters, R.stages[R.stages.length - 1].prof);
  // Adaptador de carga: une el satélite a la etapa superior, para que al abrir la cofia sigan juntos.
  // Nace dentro de la etapa, pegado a su piel y lejos de la cofia, y sube hasta el soporte del satélite.
  const top = R.stages[0].prof, a0 = b.sh.length;
  b.loft(b.part('Adaptador de carga'), [[z - .55, rAt(top, z - .55) - .03], [z + .02, .22]], { hard: 1, col: DG, inner: GR, str: 1.2 });
  edge(b, a0, b.sh.length, 1).forEach(i => b.bonds.push([mount[0], i, 1.5])); // su borde superior agarra el soporte
  return b;
}
function bounds(R) {
  let bottom = 0; const low = z => { bottom = Math.min(bottom, z); };
  for (const S of R.stages) { const E = S.engines; low(S.prof[0][0]); low(E.z - E.bell[2]); if (E.skirt) low(E.skirt[0]); }
  if (R.boosters) low(R.boosters.prof[0][0] + .05 - R.boosters.bell[2]);
  return { bottom, top: R.fairing[R.fairing.length - 1][0] };
}
// Lo que necesita el modo pilotar: toberas, empuje de cada motor y pasos de separación
function rocketPilot(R) {
  const z = R.fairing[0][0], B = R.boosters, eng = [], noz = [], stages = [];
  for (const S of R.stages) { const E = S.engines; eng.push([E.name, E.thrust ?? 1]); for (const [x, y] of ring(E.n, E.rr, E.center)) noz.push([E.name, [x, y, E.z - E.bell[2] + .05], E.flame]); }
  if (B) {
    for (const { name, X, Y } of spots(B)) { eng.push([name, B.thrust ?? .7]); for (const [x, y] of ring(B.eng?.n, B.eng?.rr)) noz.push([name, [X + x, Y + y, B.prof[0][0] + .05 - B.bell[2] + .05], B.flame]); }
    stages.push({ label: B.label || 'Separar aceleradores', parts: B.names, out: 2.4, back: -.5, spin: .6, at: B.prof[B.prof.length - 1][0] - .1 });
  }
  for (let i = R.stages.length - 1; i > 0; i--) { const S = R.stages[i]; stages.push({ label: 'Separar ' + S.name.toLowerCase(), parts: stageParts(S), out: 0, back: -2.2, spin: .15, at: S.interstage ? S.interstage.z1 : S.prof[S.prof.length - 1][0] }); }
  stages.push({ label: 'Abrir cofia', parts: ['Cofia'], shell: true, out: 2.4, back: .6, spin: .6, at: z + .2 });
  const { bottom, top } = bounds(R);
  return { seat: ['Satélite', [0, 0, z + .75]], model: 'rocket', A: R.accel || 17, rate: [.5, .5, .8], stick: 'yaw', cam: 'orbit', dist: 30 * (top - bottom) / 12.27, eng, ctl: eng.map(e => e[0]), noz, stages, flight: rocketFlight(R) };
}
// Lo que necesita el ascenso (ascent.js): los datos de vuelo y, para cada etapa de vuelo, de abajo arriba,
// los motores que la empujan. Al despegar arden los aceleradores y los motores de la etapa más baja.
function rocketFlight(R) {
  if (!R.flight) return null;
  const B = R.boosters, low = [...R.stages].reverse(), burn = [];
  if (B) burn.push([...B.names, low[0].engines.name]);
  for (const S of low) burn.push([S.engines.name]);
  return { ...R.flight, burn };
}

// El cohete genérico de siempre: dos etapas, dos aceleradores y aletas de rejilla
// flight: masa, combustible, empuje/peso y etapas de abajo arriba, con el formato de Last Loop (src/flight/Staging.js)
const COHETE = {
  name: 'Cohete',
  // Misma configuración que el Ariane 5 (dos aceleradores y dos etapas), con sus números de Last Loop
  flight: { stats: { mass: 70, fuel: 190, fuelUse: 2, twr: 1.7, controlAuthority: .15, dragReduction: .2, width: 2 },
    stages: [{ name: 'Aceleradores', kind: 'boosters', fuel: .45, dry: .35, time: 30 }, { name: 'Primera etapa', kind: 'core', fuel: .4, dry: .25, time: 35, twr: 1 }, { name: 'Segunda etapa', kind: 'upper', fuel: .15, dry: .1, time: 45, twr: .8 }] },
  fairing: [[4.3, .86], [5.1, .86], [5.75, .7], [6.3, .42], [6.62, .16], [6.72, .02]],
  stages: [
    { name: 'Segunda etapa', prof: [[2.1, .75], [4, .75], [4.3, .86]], skin: [[2.1, 4.3, W, 2]], frames: [2.3, .42, 4.2],
      tanks: [['Depósito superior', 2.25, 4.1, { r: .62, vol: .9, col: 0xc9742e }]],
      engines: { name: 'Motor de vacío', vacuum: true, z: 2.15, bell: [.1, .42, .95], flame: .45, thrust: .55 } },
    { name: 'Primera etapa', prof: [[-4.4, .75], [.95, .75]], skin: [[-.2, .95, W, 2], [-.55, -.2, OR], [-4.4, -.55, W]], frames: [-4.2, .46, .9], frame: [.045, .05], stringers: 12,
      interstage: { z0: .95, z1: 2.1, fins: 4, finZ: 1.55 },
      tanks: [['Depósito de oxígeno', -1.15, .85, { r: .61, vol: 1.1, inner: 0xd5dde4 }], ['Depósito de queroseno', -4.25, -1.3, { r: .61, vol: 1.5, col: 0xa89c82, size: .42 }]],
      plumbing: { feed: [-4.7, -1], race: [-4.5, 2, .78], he: [-4.45, .45, .16] },
      engines: { name: 'Motores', z: -4.8, n: 8, rr: .55, center: true, bell: [.06, .185, .75], flame: .22, skirt: [-5, .84], plate: -4.75 } },
  ],
  boosters: { n: 2, a0: Math.PI, dist: 1.22, names: ['Acelerador izq.', 'Acelerador der.'], prof: [[-4.8, .4], [-.9, .4]], nose: [[-.9, .4], [-.45, .34], [0, .2], [.3, .03]], solid: true, bell: [.13, .34, .65], flame: .38 },
};
// Falcon 9: largo y estrecho, nueve motores, aletas de rejilla y patas para volver a tierra
const FALCON9 = {
  name: 'Falcon 9',
  flight: { stats: { mass: 55, fuel: 190, fuelUse: 1.7, twr: 2, controlAuthority: .3, dragReduction: .3, width: 1 },
    stages: [{ name: 'Primera etapa', kind: 'core', fuel: .72, dry: .5, time: 35 }, { name: 'Segunda etapa', kind: 'upper', fuel: .28, dry: .15, time: 50, twr: .9 }] },
  fairing: [[4.55, .62], [5.25, .62], [5.95, .52], [6.6, .33], [7.05, .13], [7.2, .02]],
  stages: [
    { name: 'Segunda etapa', prof: [[1.9, .45], [4.3, .45], [4.55, .62]],
      tanks: [['Depósito superior', 2.05, 4.2, { r: .38, vol: .9, col: 0xc9742e }]],
      engines: { name: 'Motor de vacío', vacuum: true, z: 1.95, bell: [.06, .34, 1.15], flame: .4, thrust: .55 } },
    { name: 'Primera etapa', prof: [[-6.8, .45], [.6, .45]], stringers: 10, legs: 4,
      interstage: { z0: .6, z1: 1.9, fins: 4, finZ: 1.6, finS: .6 },
      tanks: [['Depósito de oxígeno', -2.4, .45, { r: .37, vol: 1.1, inner: 0xd5dde4 }], ['Depósito de queroseno', -6.65, -2.55, { r: .37, vol: 1.5, col: 0xa89c82 }]],
      plumbing: { feed: [-7.05, -2.4], race: [-6.9, 1.8, .48], he: [-6.85, .27, .1] },
      engines: { name: 'Motores', z: -7.05, n: 8, rr: .3, center: true, bell: [.035, .1, .42], flame: .13, skirt: [-7.16, .5], plate: -7 } },
  ],
};
// Soyuz: etapa central que se estrecha hacia abajo, cuatro bloques laterales cónicos y tercera etapa sobre una celosía
const GREY = 0xc9cec6;
const SOYUZ = {
  name: 'Soyuz',
  flight: { stats: { mass: 50, fuel: 120, fuelUse: 1.65, twr: 1.6, controlAuthority: .1, dragReduction: 0, width: 2 },
    stages: [{ name: 'Bloques laterales', kind: 'boosters', fuel: .38, dry: .3, time: 30 }, { name: 'Etapa central', kind: 'core', fuel: .42, dry: .3, time: 30, twr: 1.1 }, { name: 'Tercera etapa', kind: 'upper', fuel: .2, dry: .15, time: 35, twr: .9 }] },
  fairing: [[4.95, .55], [5.65, .55], [6.25, .46], [6.8, .3], [7.15, .12], [7.28, .02]],
  stages: [
    { name: 'Tercera etapa', prof: [[3.1, .4], [4.7, .4], [4.95, .55]], col: GREY,
      tanks: [['Depósito superior', 3.25, 4.6, { r: .33, vol: .9, col: 0xc9742e }]],
      engines: { name: 'Motor de la tercera etapa', vacuum: true, z: 3.15, bell: [.05, .26, .45], flame: .3, thrust: .55 } },
    { name: 'Etapa central', prof: [[-5.4, .3], [-2, .36], [1.2, .43], [2.3, .43], [2.6, .38]], col: GREY, skin: [[1.9, 2.6, GREY], [1.6, 1.9, DG], [-5.4, 1.6, GREY]],
      interstage: { z0: 2.6, z1: 3.1, truss: true },
      tanks: [['Depósito de oxígeno', -1.2, 2.2, { r: .32, vol: 1.1, inner: 0xd5dde4 }], ['Depósito de queroseno', -5.1, -1.4, { r: .26, vol: 1.5, col: 0xa89c82 }]],
      engines: { name: 'Motores', z: -5.65, n: 4, rr: .14, bell: [.03, .09, .4], flame: .11, skirt: [-5.65, .28], plate: -5.6, plateSize: .42 } },
  ],
  boosters: { n: 4, a0: 0, dist: .73, names: ['Bloque B', 'Bloque V', 'Bloque G', 'Bloque D'], label: 'Separar bloques laterales', col: GREY, noseCol: 0x9aa39a,
    prof: [[-5.4, .4], [-3.5, .36], [-1.5, .27], [0, .17]], nose: [[0, .17], [.4, .1], [.7, .02]], bell: [.03, .09, .35], eng: { n: 4, rr: .17 }, flame: .11 },
};
const rocketVeh = R => { const { bottom, top } = bounds(R); return { name: R.name, make: d => rocket(d, R), den: n => n / 3000, rocket: R, pilot: rocketPilot(R), lift: .2 - bottom, scale: (top - bottom) / 12.27 }; };

function jet(d) {
  const b = new Builder(d), C = 0x8c98a6, C2 = 0x6f7b89, pr = [[-4.6, .62, .5], [-3, .86, .56], [-1, .9, .6], [.8, .74, .58], [2.2, .5, .5], [3.6, .4, .4, -.03]];
  const part = (n, o) => b.part(n, o);
  const cut = (z0, z1) => { const f = z => { let i = 0; while (i < pr.length - 2 && z > pr[i + 1][0]) i++; const t = (z - pr[i][0]) / (pr[i + 1][0] - pr[i][0]); return [z, ...[1, 2, 3].map(k => (pr[i][k] || 0) + ((pr[i + 1][k] || 0) - (pr[i][k] || 0)) * t)]; }; return [f(z0), ...pr.filter(p => p[0] > z0 + .01 && p[0] < z1 - .01), f(z1)]; };
  let p = part('Morro y radar');
  b.loft(p, [[3.6, .4, .4, -.03], [4.5, .3, .3, -.07], [5.3, .16, .16, -.11], [5.8, .02, .02, -.13]], { col: 0x4a525c }); b.rod(p, [0, -.13, 5.75], [0, -.13, 6.5], .022, { col: STEEL, r2: .008, ext: 1 });
  b.loft(p, [[3.75, .05], [3.82, .2], [3.95, .3]], { col: W, inner: GOLD, th: .02, size: .2, ext: 0 }); b.box(p, [0, 0, 3.5], [.4, .4, .3], { col: DG }, [2, 2, 2]);
  p = part('Cabina');
  b.loft(p, [[1.2, .05, .05, .42], [1.6, .3, .36, .42], [2.3, .34, .46, .38], [3, .26, .34, .34], [3.5, .05, .05, .33]], { a0: .02, a1: Math.PI - .02, col: 0x2a1c10, inner: 0x2a1c10, mat: 5, size: .3, th: .02, str: .5 });
  b.box(p, [0, .18, 2], [.3, .06, .3], { col: DG }, [2, 1, 2]); b.box(p, [0, .4, 1.82], [.3, .5, .08], { col: K }, [2, 3, 1]); b.box(p, [0, .3, 2.75], [.42, .22, .12], { col: K }, [3, 2, 1]); b.rod(p, [0, .05, 2.35], [0, .3, 2.4], .02, { col: K });
  p = part('Fuselaje delantero'); b.loft(p, cut(1, 3.6), { col: C }); for (let z = 1.1; z < 3.6; z += .4) { const q = cut(z - .01, z)[0]; b.frame(p, z, q[1] - .035, q[2] - .035, .04, .05, 14, {}, q[3]); }
  b.box(p, [0, -.1, 2.3], [.7, .03, 2.2], { col: 0x8f9a4c }, [3, 1, 6]);
  for (let i = 0; i < 6; i++) b.box(p, [(i % 2 - .5) * .36, -.25, 1.4 + (i >> 1) * .36], [.28, .2, .26], { col: [K, GR, 0x2d4a38][i % 3] });
  p = part('Fuselaje central'); b.loft(p, cut(-2, 1), { col: C }); for (let z = -1.9; z < 1; z += .4) { const q = cut(z - .01, z)[0]; b.frame(p, z, q[1] - .035, q[2] - .035, .05, .06, 16, {}, q[3]); }
  p = part('Depósito central', { vol: 1.4 }); b.tank(p, -1.1, .9, .4, { col: 0x9a8f74, inner: STEEL, mat: 0, size: .34 });
  p = part('Fuselaje trasero'); b.loft(p, cut(-4.6, -2), { col: C2 }); for (let z = -4.4; z < -2; z += .4) { const q = cut(z - .01, z)[0]; b.frame(p, z, q[1] - .035, q[2] - .035, .05, .05, 16, {}, q[3]); }
  for (const s of [-1, 1]) {
    p = part(s < 0 ? 'Toma izquierda' : 'Toma derecha'); b.loft(p, [[-.6, .16, .3, -.1], [.6, .27, .36, -.1], [1.5, .27, .38, -.1]], { at: q => add(q, [s * .78, 0, 0]), hard: 1, col: C2, inner: K, size: .34 });
    p = part(s < 0 ? 'Ala izquierda' : 'Ala derecha', { vol: .8 });
    b.wing(p, [s * .7, 0, .9], 3.7, [s * 4.1, -.04, -2], .95, .26, [0, 1, 0], { col: C, inner: 0x9aa65a, size: .4 });
    b.box(p, [s * 1.55, 0, -1], [.9, .09, 1.1], { col: 0x9a8f74 }, [3, 1, 3]); b.rod(p, [s * 4.12, -.04, -3.1], [s * 4.12, -.04, -1.4], .05, { col: W, ext: 1, r2: .035 });
    p = part(s < 0 ? 'Canard izq.' : 'Canard der.'); b.wing(p, [s * .5, .1, 2.1], 1, [s * 1.65, .12, 1.2], .45, .07, [0, 1, 0], { col: C2, size: .3 });
    p = part(s < 0 ? 'Deriva izq.' : 'Deriva der.'); b.wing(p, [s * .6, .3, -2.5], 1.8, [s * 1.1, 1.95, -3.75], .85, .12, [s * -.95, .3, 0], { col: C2, size: .34 }); b.wing(p, [s * .82, 1.02, -3.13], .02, [s * 1.1, 1.97, -3.76], .84, .13, [s * -.95, .3, 0], { col: OR, size: .34 });
    p = part(s < 0 ? 'Motor izquierdo' : 'Motor derecho', { vol: .7 }); const X = s * .36, at = q => add(q, [X, -.02, 0]);
    b.loft(p, [[-4.5, .3], [-1.6, .33]], { at, hard: 1, col: STEEL, inner: 0x7a4c34, mat: 0, ext: 0, size: .36, th: .02 });
    for (let i = 0; i < 5; i++) b.fan(p, -1.75 - i * .2, .12 + i * .012, .3, 14, .8, { col: i % 2 ? 0x9ba1aa : 0xc3c8cf }, X, -.02); for (let i = 0; i < 2; i++) b.fan(p, -3.3 - i * .2, .15, .28, 16, -.8, { col: 0x8a6a4e }, X, -.02);
    b.rod(p, [X, -.02, -3.6], [X, -.02, -1.6], .05, { col: STEEL }); for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; b.rod(p, [X + Math.cos(a) * .21, -.02 + Math.sin(a) * .21, -3.15], [X + Math.cos(a) * .21, -.02 + Math.sin(a) * .21, -2.75], .05, { col: GOLD }); }
    for (let i = 0; i < 14; i++) { const a0 = i / 14 * TAU, a1 = a0 + TAU / 14 * .94, q = (a, r, z) => [X + Math.cos(a) * r, -.02 + Math.sin(a) * r, z]; b.prism(p, [q(a0, .33, -4.5), q(a1, .33, -4.5), q(a1, .3, -4.5), q(a0, .3, -4.5)], [q(a0, .25, -5.15), q(a1, .25, -5.15), q(a1, .235, -5.15), q(a0, .235, -5.15)], { col: DG, ext: 1 }); }
    p = part(s < 0 ? 'Misiles izq.' : 'Misiles der.', { vol: .8 });
    for (const x of [1.7, 2.6]) { b.box(p, [s * x, -.17, -1.4], [.07, .2, .7], { col: C2, str: .7, ext: 1 }, [1, 1, 2]); const z0 = -2.3, a = q => add(q, [s * x, -.34, 0]); b.loft(p, [[z0, .085], [z0 + 1.6, .085], [z0 + 1.85, .05], [z0 + 1.95, .01]], { at: a, hard: 1, col: W, mat: 0, size: .22, th: .02 }); b.rod(p, a([0, 0, z0 + .5]), a([0, 0, z0 + .8]), .088, { col: OR, k: 10, seg: 9, ext: 1 }); for (let i = 0; i < 4; i++) { const c = Math.cos(i * 1.57 + .78), n = Math.sin(i * 1.57 + .78); for (const [z, h] of [[z0 + .02, .16], [z0 + 1.2, .1]]) b.prism(p, [a([c * .08, n * .08, z]), a([c * .08, n * .08, z + .24]), a([c * .085 + .008, n * .085, z + .24]), a([c * .085 + .008, n * .085, z])], [a([c * (.08 + h), n * (.08 + h), z]), a([c * (.08 + h), n * (.08 + h), z + .1]), a([c * (.08 + h) + .008, n * (.08 + h), z + .1]), a([c * (.08 + h) + .008, n * (.08 + h), z])], { col: GR, ext: 1 }); } }
  }
  return b;
}

function ship(d) {
  const b = new Builder(d); let p = b.part('Puente de mando');
  b.loft(p, [[4.6, .72], [5.3, .62], [5.9, .4], [6.25, .12], [6.3, .01]], { col: W, mat: 3 });
  b.loft(p, [[5.06, .7, .7, .04], [5.5, .6, .6, .04], [5.85, .46, .46, .04]], { a0: .5, a1: Math.PI - .5, col: 0x10202c, inner: 0x10202c, mat: 5, size: .25, str: .5 });
  b.box(p, [0, -.15, 5], [.9, .04, .8], { col: GR }, [4, 1, 3]); for (const x of [-.25, .25]) { b.box(p, [x, 0, 5], [.2, .05, .22], { col: K }); b.box(p, [x, .16, 4.9], [.2, .34, .05], { col: K }); } b.box(p, [0, .05, 5.45], [.6, .2, .12], { col: DG }, [4, 1, 1]);
  p = b.part('Hábitat'); b.loft(p, [[2.5, .5], [2.75, .95], [4.2, .95], [4.6, .72]], { hard: 1, col: W }); b.loft(p, [[3.3, .965], [3.55, .965]], { hard: 1, col: OR, th: .015 }); for (let z = 2.8; z < 4.3; z += .35) b.frame(p, z, .91, .91, .05, .06, 18);
  b.box(p, [0, -.3, 3.5], [1.5, .04, 1.4], { col: GR }, [5, 1, 5]); for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; b.box(p, [Math.cos(a) * .72, Math.sin(a) * .72, 3.1 + (i % 3) * .4], [.22, .22, .3], { col: [W, DG, GOLD][i % 3] }); }
  p = b.part('Anillo de gravedad');
  const R = 2.35, r = .3, ring = (u, v) => { const a = u * TAU, q = v * TAU, k = R + Math.cos(q) * r; return [Math.cos(a) * k, Math.sin(a) * k, 1.6 + Math.sin(q) * r * 1.35]; };
  for (let i = 0; i < 8; i++) { const S = (u, v) => ring((i + v) / 8, u); b.patch(p, S, TAU * r * 1.15, R * TAU / 8, { per: true, col: i % 4 === 0 ? OR : W, segU: 16, segV: 6, size: .4, sign: -1 }); }
  for (let i = 0; i < 32; i++) { const a = i / 32 * TAU; b.box(p, [Math.cos(a) * R, Math.sin(a) * R, 1.6], [.3, .3, .36], { col: [DG, GR, GOLD, W][i % 4], rot: q => [Math.cos(a) * q[0] - Math.sin(a) * q[1], Math.sin(a) * q[0] + Math.cos(a) * q[1], q[2]] }, [2, 1, 2]); }
  p = b.part('Radios y buje'); b.loft(p, [[1.1, .34], [1.25, .52], [1.95, .52], [2.1, .34]], { hard: 1, col: GR });
  for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + .39, c = Math.cos(a), s = Math.sin(a); b.loft(p, [[.5, .13], [2.08, .13]], { hard: 1, at: q => [c * q[2] - s * q[0], s * q[2] + c * q[0], 1.6 + q[1]], col: W, size: .3 }); for (const z of [-.3, .3]) b.rod(p, [c * .5, s * .5, 1.6 + z], [c * 2.1, s * 2.1, 1.6 + z * .6], .022, { col: STEEL, ext: 1 }); }
  p = b.part('Espina estructural'); const q4 = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(v => [v[0] * .24, v[1] * .24]);
  for (const c of q4) b.rod(p, [c[0], c[1], -3.7], [c[0], c[1], 2.6], .035, { col: STEEL, str: 1.5, ext: 1 });
  for (let i = 0; i < 14; i++) { const z = -3.6 + i * .44; for (let j = 0; j < 4; j++) { const a = q4[j], c = q4[(j + 1) % 4]; b.rod(p, [...a, z], [...c, z], .02, { col: STEEL, ext: 1 }); b.rod(p, [...a, z], [...c, z + .44], .016, { col: GR, ext: 1 }); } }
  b.rod(p, [0, 0, -3.7], [0, 0, 2.5], .06, { col: GOLD }); b.rod(p, [.1, .1, -3.7], [.1, .1, 2.5], .03, { col: OR });
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; p = b.part('Tanque ' + 'ABCD'[i], { vol: 1 }); const c = [Math.cos(a) * .92, Math.sin(a) * .92, -.35 - (i % 2) * 1.35]; b.ball(p, c, .62, { col: i % 2 ? 0xd9dde2 : GOLD, mat: i % 2 ? 1 : 6, inner: STEEL, size: .36 }); b.rod(p, [Math.cos(a) * .24, Math.sin(a) * .24, c[2]], [Math.cos(a) * .36, Math.sin(a) * .36, c[2]], .09, { col: GR, ext: 1 }); }
  for (const s of [-1, 1]) {
    p = b.part(s < 0 ? 'Panel solar izq.' : 'Panel solar der.'); b.rod(p, [s * .24, 0, -2.75], [s * 4.9, 0, -2.75], .04, { col: STEEL, ext: 1 });
    for (let i = 0; i < 4; i++) for (const t of [-1, 1]) b.patch(p, (u, v) => [s * (1.25 + i * .93 + u * .87), .0, -2.75 + t * (.06 + v * 1)], .87, 1, { col: 0x15245c, inner: 0xb8b2a0, mat: 4, size: .3, th: .025, str: .55, sign: s * t > 0 ? -1 : 1 });
    p = b.part(s < 0 ? 'Radiador sup.' : 'Radiador inf.'); b.rod(p, [0, s * .24, -2.75], [0, s * 2.5, -2.75], .035, { col: STEEL, ext: 1 }); for (const t of [-1, 1]) b.patch(p, (u, v) => [0, s * (.75 + u * 1.75), -2.75 + t * (.05 + v * .62)], 1.75, .62, { col: W, inner: W, size: .28, th: .025, str: .55 });
  }
  p = b.part('Reactor', { vol: 1.6 }); b.loft(p, [[-4.5, .95], [-4.1, 1], [-3.7, .4]], { hard: 1, col: DG, mat: 3 }); b.ball(p, [0, 0, -4.05], .34, { col: GOLD, size: .25, ext: 0 }); b.box(p, [0, 0, -4.5], [1.2, 1.2, .06], { col: GR, str: 1.4 }, [5, 5, 1]);
  p = b.part('Toberas'); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4, x = Math.cos(a) * .55, y = Math.sin(a) * .55; b.loft(p, bell(-4.5, .14, .44, 1.25), { at: q => add(q, [x, y, 0]), col: 0x5b5e66, inner: 0x7a4c34, mat: 0, size: .28, th: .025 }); for (let k = 0; k < 3; k++) b.rod(p, [x + Math.cos(k * 2.1) * .3, y + Math.sin(k * 2.1) * .3, -4.5], [x + Math.cos(k * 2.1) * .22, y + Math.sin(k * 2.1) * .22, -5], .02, { col: STEEL, ext: 1 }); }
  p = b.part('Antena'); b.rod(p, [0, .9, 3.9], [0, 1.7, 3.9], .035, { col: STEEL, ext: 1 }); b.loft(p, [[0, .03], [.08, .3], [.28, .58]], { at: q => [q[0], 1.7 + q[2] * .8 + q[1] * .35, 3.9 + q[2] * .5 - q[1] * .9], col: W, inner: W, size: .24, th: .015 }); b.rod(p, [0, 1.7, 3.9], [0, 2.15, 4.15], .015, { col: K, ext: 1 });
  return b;
}
export const VEH = {
  nave: { name: 'Nave', make: ship, den: n => n / 3000 },
  cohete: rocketVeh(COHETE),
  caza: { name: 'Caza', make: jet, den: n => n / 3000 },
  falcon9: rocketVeh(FALCON9),
  soyuz: rocketVeh(SOYUZ),
};
export function buildVehicle(k, target) { // dos pasadas para acercarse al número de piezas pedido
  let d = VEH[k].den(target), b;
  for (let i = 0; i < 3; i++) { setSeed(11); b = VEH[k].make(d); const r = target / b.sh.length; if (Math.abs(r - 1) < .06 || i == 2) break; d *= Math.pow(r, 1.15); if (d < .2) d = .2; }
  return b.finish();
}
