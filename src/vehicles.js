import { Builder, setSeed, add, TAU } from './build.js';
const W = 0xe9ebee, K = 0x16181c, OR = 0xff4a14, GR = 0x8d949d, DG = 0x3b4047, GOLD = 0xc98a2b, STEEL = 0xb4bac2;
const bell = (z, rt, re, L) => [[z, rt * 1.5], [z - L * .14, rt], [z - L * .4, rt + (re - rt) * .5], [z - L * .7, rt + (re - rt) * .82], [z - L, re]];

function rocket(d) {
  const b = new Builder(d);
  let p = b.part('Cofia');
  for (const s of [0, 1]) b.loft(p, [[4.3, .86], [5.1, .86], [5.75, .7], [6.3, .42], [6.62, .16], [6.72, .02]], { col: W, a0: s * Math.PI, a1: (s + 1) * Math.PI, th: .035, size: .4 });
  b.frame(p, 4.35, .82, .82, .08, .06, 16);
  p = b.part('Satélite');
  b.box(p, [0, 0, 5.05], [.6, .6, .8], { col: GOLD, mat: 6 }, [2, 2, 2]);
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) b.box(p, [s * (.36 + i * .05), 0, 5.05], [.025, .62, .85], { col: 0x1a2c66, mat: 4 }, [1, 3, 3]);
  b.loft(p, [[5.5, .04], [5.58, .18], [5.68, .28]], { col: W, th: .015, size: .22, ext: 0, inner: W });
  b.rod(p, [0, 0, 4.3], [0, 0, 4.7], .2, { col: STEEL, k: 8 });
  p = b.part('Segunda etapa');
  b.loft(p, [[2.1, .75], [4, .75], [4.3, .86]], { hard: 1, col: W, mat: 2 });
  for (let z = 2.3; z < 4.2; z += .42) b.frame(p, z, .715, .715, .05, .05, 16);
  p = b.part('Depósito superior', { vol: .9 });
  b.tank(p, 2.25, 4.1, .62, { col: 0xc9742e, inner: STEEL, mat: 0, size: .4 });
  p = b.part('Motor de vacío');
  b.loft(p, bell(2.15, .1, .42, .95), { col: DG, inner: 0x6b4a3a, mat: 0, size: .26, th: .02, ext: 0 });
  b.box(p, [.2, 0, 2.15], [.2, .2, .22], { col: GR }, [2, 2, 1]); for (let i = 0; i < 4; i++) b.rod(p, [Math.cos(i * 1.57) * .1, Math.sin(i * 1.57) * .1, 2.1], [Math.cos(i * 1.57) * .5, Math.sin(i * 1.57) * .5, 2.3], .025, { col: STEEL });
  p = b.part('Interetapa');
  b.loft(p, [[.95, .75], [2.1, .75]], { hard: 1, col: K, inner: DG, str: .7 }); b.frame(p, 1, .72, .72, .08, .06, 16); b.frame(p, 2.05, .72, .72, .08, .06, 16);
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4, c = Math.cos(a), s = Math.sin(a), R = q => [c * q[0] - s * q[1], s * q[0] + c * q[1], q[2]]; for (let j = 0; j < 5; j++) b.box(p, add(R([1.0, -.2 + j * .1, 0]), [0, 0, 1.55]), [.46, .014, .1], { col: GR, rot: R, ext: 1 }, [3, 1, 1]); for (let j = 0; j < 5; j++) b.box(p, add(R([.8 + j * .1, 0, 0]), [0, 0, 1.55]), [.014, .42, .1], { col: GR, rot: R, ext: 1 }, [1, 3, 1]); }
  p = b.part('Primera etapa');
  b.loft(p, [[-.2, .75], [.95, .75]], { hard: 1, col: W, mat: 2 }); b.loft(p, [[-.55, .75], [-.2, .75]], { hard: 1, col: OR }); b.loft(p, [[-4.4, .75], [-.55, .75]], { hard: 1, col: W });
  for (let z = -4.2; z < .9; z += .46) b.frame(p, z, .715, .715, .045, .05, 16);
  for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; b.rod(p, [Math.cos(a) * .69, Math.sin(a) * .69, -4.4], [Math.cos(a) * .69, Math.sin(a) * .69, .9], .02, { col: 0x8f9a4c, k: 4 }); }
  p = b.part('Depósito de oxígeno', { vol: 1.1 }); b.tank(p, -1.15, .85, .61, { col: STEEL, inner: 0xd5dde4, mat: 0, size: .4 });
  p = b.part('Depósito de queroseno', { vol: 1.5 }); b.tank(p, -4.25, -1.3, .61, { col: 0xa89c82, inner: STEEL, mat: 0, size: .42 });
  p = b.part('Tuberías y helio');
  for (const s of [-1, 1]) { b.rod(p, [s * .12, 0, -4.7], [s * .12, 0, -1], .05, { col: STEEL }); b.rod(p, [0, s * .78, -4.5], [0, s * .78, 2], .035, { col: GR, ext: 1 }); }
  for (let i = 0; i < 4; i++) { const a = i * 1.57 + .78; b.ball(p, [Math.cos(a) * .45, Math.sin(a) * .45, -4.45], .16, { col: K, size: .16, th: .02, ext: 0, mat: 0 }); }
  p = b.part('Motores');
  b.loft(p, [[-5, .84], [-4.4, .75]], { hard: 1, col: K, inner: DG });
  b.box(p, [0, 0, -4.75], [1.1, 1.1, .05], { col: GR, str: 1.5 }, [5, 5, 1]);
  for (let i = 0; i < 9; i++) { const a = i / 8 * TAU, x = i < 8 ? Math.cos(a) * .55 : 0, y = i < 8 ? Math.sin(a) * .55 : 0; b.loft(p, bell(-4.8, .06, .185, .75), { at: q => add(q, [x, y, 0]), col: 0x5d5f66, inner: 0x7a4c34, mat: 0, size: .2, th: .015, inner: 0x7a4c34 }); b.box(p, [x * .86, y * .86, -4.83], [.13, .13, .16], { col: GOLD }); b.rod(p, [x, y, -4.75], [x * .5, y * .5, -4.5], .025, { col: STEEL }); }
  for (const s of [-1, 1]) {
    p = b.part(s < 0 ? 'Acelerador izq.' : 'Acelerador der.', { vol: 1.2 });
    const X = s * 1.22, at = q => add(q, [X, 0, 0]);
    b.loft(p, [[-.9, .4], [-.45, .34], [0, .2], [.3, .03]], { at, col: OR }); b.loft(p, [[-4.8, .4], [-.9, .4]], { at, hard: 1, col: W });
    b.loft(p, [[-4.6, .27], [-1, .27]], { at, hard: 1, col: 0x6b625a, inner: 0x9a5a3a, mat: 0, ext: 0, th: .08, size: .42 });
    for (let z = -4.5; z < -.9; z += .6) b.frame(p, z, .37, .37, .05, .1, 10, {}, 0, X);
    b.loft(p, bell(-4.75, .13, .34, .65), { at, col: DG, inner: 0x7a4c34, mat: 0, size: .24, th: .02 });
    for (const z of [-4.2, -1.3]) for (const y of [-.1, .1]) b.rod(p, [s * .74, y, z], [s * .84, y, z], .03, { col: STEEL, str: .6, ext: 1 });
  }
  return b;
}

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
  cohete: { name: 'Cohete', make: rocket, den: n => n / 3000 },
  caza: { name: 'Caza', make: jet, den: n => n / 3000 },
};
export function buildVehicle(k, target) { // dos pasadas para acercarse al número de piezas pedido
  let d = VEH[k].den(target), b;
  for (let i = 0; i < 3; i++) { setSeed(11); b = VEH[k].make(d); const r = target / b.sh.length; if (Math.abs(r - 1) < .06 || i == 2) break; d *= Math.pow(r, 1.15); if (d < .2) d = .2; }
  return b.finish();
}
