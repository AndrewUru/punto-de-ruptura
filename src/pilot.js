// ---------- Pilotaje: empuje, sustentación y mandos que dependen de las piezas que siguen unidas ----------
import { qrot, qinv } from './sim.js';
const RNG = (n, r, z, a0 = 0) => [...Array(n)].map((_, i) => [Math.cos(a0 + i / n * Math.PI * 2) * r, Math.sin(a0 + i / n * Math.PI * 2) * r, z]);
export const SPEC = {
  caza: {
    seat: ['Cabina', [0, .18, 2]], model: 'aero', A: 15, rate: [1.25, .4, 2.3], stick: 'roll', cam: 'chase', dist: 15,
    eng: [['Motor izquierdo', 1], ['Motor derecho', 1]], wings: ['Ala izquierda', 'Ala derecha'],
    ctl: ['Ala izquierda', 'Ala derecha', 'Deriva izq.', 'Deriva der.', 'Canard izq.', 'Canard der.'],
    noz: [['Motor izquierdo', [-.36, -.02, -5.05], .42], ['Motor derecho', [.36, -.02, -5.05], .42]],
  },
  nave: {
    seat: ['Puente de mando', [0, -.15, 5]], model: 'hover', A: 9, rate: [.75, .6, .9], stick: 'roll', cam: 'chase', dist: 17,
    eng: [['Toberas', 1]], ctl: ['Toberas', 'Reactor'],
    noz: RNG(4, .55, -5.7, Math.PI / 4).map(p => ['Toberas', p, .5]),
  },
  // Los cohetes se describen en vehicles.js, que genera su entrada (rocketPilot)
};
export class Pilot {
  constructor(sim, spec) {
    this.sim = sim; this.spec = spec; const names = sim.parts.map(p => p.name), P = n => names.indexOf(n);
    const near = (p, q) => { let best = 1e9, id = 0; for (let i = 0; i < sim.n; i++) { if (sim.part[i] !== p) continue; const d = Math.hypot(sim.c[i * 3] - q[0], sim.c[i * 3 + 1] - q[1], sim.c[i * 3 + 2] - q[2]); if (d < best) { best = d; id = i; } } return id; };
    this.P = P; this.seat = near(P(spec.seat[0]), spec.seat[1]);
    this.tot = new Int32Array(names.length); for (let i = 0; i < sim.n; i++) this.tot[sim.part[i]]++; this.cnt = new Int32Array(names.length);
    this.eng = spec.eng.map(([n, w]) => [P(n), w]); this.ctl = spec.ctl.map(P); this.wings = (spec.wings || []).map(P);
    this.noz = spec.noz.map(([n, p, s]) => ({ i: near(P(n), p), p, s, pt: P(n) }));
    const b = sim.bodies[sim.body[this.seat]]; this.Fs = this.eng.reduce((a, e) => a + e[1], 0); this.F0 = spec.A * b.m / this.Fs; this.n0 = b.sh.length;
    this.thr = 0; this.stage = 0; this.b = b; this.F = 1; this.alive = true; this.speed = 0;
  }
  step(dt, inp) {
    const s = this.sim, sp = this.spec, b = s.bodies[s.body[this.seat]]; if (!b) return;
    if (b !== this.b) { this.b.pilot = false; this.b = b; } b.pilot = true;
    const c = this.cnt; c.fill(0); for (const i of b.sh) c[s.part[i]]++;
    const fr = p => this.fr(p);
    this.alive = b.sh.length >= Math.min(60, this.n0 * .03);
    let F = 0; if (this.alive) for (const [p, w] of this.eng) { const f = fr(p); if (f > .3) F += w * f; }
    let au = 0; for (const p of this.ctl) au += fr(p); au = .25 + .75 * au / this.ctl.length; this.F = F / this.Fs;
    // En el ascenso a órbita el modelo de vuelo mueve el cohete; aquí solo se gira
    if (this.ascent?.on) { if (this.ascent.step(dt, b)) this.turn(dt, this.ascent.input(inp), b, au, 0, 0); return; }
    const G = s.env.ground ? 7 : 0, a = this.thr * F * this.F0 / b.m;
    if (b.held) { if (a > G * 1.03) b.held = false; else { b.wx = b.wy = b.wz = 0; this.speed = 0; return; } }
    if (this.alive && (this.thr > 0 || inp.p || inp.r || inp.y || sp.model === 'hover')) b.sleep = 0;
    const v = qinv(b, b.vx, b.vy, b.vz); v[2] += a * dt;
    if (!G) { const d = Math.exp(-dt * .45); v[0] *= d; v[1] *= d; if (this.thr < .02) v[2] *= Math.exp(-dt * .3); }
    else if (sp.model === 'aero') { // sustentación proporcional al cuadrado de la velocidad; por debajo de ~25 m/s entra en pérdida
      const vf = Math.max(0, v[2]), wf = this.wings.reduce((x, p) => x + fr(p), 0) / this.wings.length, k = Math.min(1, vf / 22) * wf;
      v[0] *= Math.exp(-dt * 2.2 * k); v[1] *= Math.exp(-dt * 3 * k); v[1] += Math.min(G * 1.3, vf * vf * .0115) * wf * dt; v[2] -= .0036 * v[2] * Math.abs(v[2]) * dt;
    } else if (sp.model === 'hover') { v[0] *= Math.exp(-dt * 1.1); v[1] *= Math.exp(-dt * .5); v[2] -= v[2] * .22 * dt; }
    else { const k = Math.min(1, Math.hypot(...v) / 30) * .12; v[0] *= Math.exp(-dt * k); v[1] *= Math.exp(-dt * k); v[2] -= .0004 * v[2] * Math.abs(v[2]) * dt; }
    const W = qrot(b, ...v); b.vx = W[0]; b.vy = W[1]; b.vz = W[2];
    if (sp.model === 'hover' && G && this.alive) { const h = Math.min(1, this.F / .7); b.vy += G * h * dt; b.vy *= Math.exp(-dt * .9); }
    this.turn(dt, inp, b, au, v[2], G); this.speed = Math.hypot(b.vx, b.vy, b.vz);
  }
  // Mandos de giro: la autoridad (au) baja con las superficies de control perdidas
  turn(dt, inp, b, au, vf, G) {
    const w = qinv(b, b.wx, b.wy, b.wz), fr = p => this.fr(p);
    if (this.alive) {
      const R = this.spec.rate, t = [-inp.p * R[0], -inp.y * R[1], inp.r * R[2]], k = Math.min(1, dt * 3.5 * au);
      for (let i = 0; i < 3; i++) w[i] += (t[i] - w[i]) * k;
      if (this.wings.length === 2 && G) w[2] += (fr(this.wings[0]) - fr(this.wings[1])) * Math.max(0, vf) * .05 * dt; // un ala perdida hace alabear
    }
    const Wv = qrot(b, ...w); b.wx = Wv[0]; b.wy = Wv[1]; b.wz = Wv[2]; this.sim.cap(b);
  }
  fr(p) { return this.cnt[p] / Math.max(1, this.tot[p]); } // parte de cada pieza que sigue unida a la cabina
  // Empuje disponible (0..1) de un grupo de motores: los que han perdido más del 70 % de sus fragmentos no empujan
  power(ids) { if (!this.alive || !ids.length) return 0; let f = 0; for (const p of ids) { const x = this.fr(p); if (x > .3) f += x; } return f / ids.length; }
  // Separación de etapas del cohete: corta los enlaces entre las piezas del paso y el resto, y empuja lo que se suelta.
  // Cada paso: { label, parts, shell (solo la piel), out (empuje hacia fuera), back (a lo largo del eje), spin, at (z de las chispas) }
  separate() {
    const s = this.sim, sp = this.spec; if (!sp.stages || this.stage >= sp.stages.length || !this.alive) return null;
    const st = sp.stages[this.stage++], ids = new Set(st.parts.map(this.P)), sel = i => ids.has(s.part[i]) && (!st.shell || s.S[i].flat);
    const b = this.b; for (let q = 0; q < s.nb; q++) if (s.bh[q] > 0 && sel(s.ba[q]) !== sel(s.bb[q])) s.snap(q);
    s.split(); const me = s.bodies[s.body[this.seat]], at = qrot(b, 0, 0, st.at);
    for (const B of s.bodies) {
      if (B === me || B.sh.length < 3 || !sel(B.sh[0])) continue;
      const o = Math.hypot(B.cx, B.cy) || 1, W = qrot(b, B.cx / o * st.out, B.cy / o * st.out, st.back);
      B.vx += W[0]; B.vy += W[1]; B.vz += W[2]; const Q = qrot(b, -B.cy / o * st.spin, B.cx / o * st.spin, 0); B.wx += Q[0]; B.wy += Q[1]; B.wz += Q[2]; B.sleep = 0;
    }
    return [b.px + at[0], b.py + at[1], b.pz + at[2]];
  }
}
