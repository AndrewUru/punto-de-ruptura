// ---------- Simulación: sólidos rígidos formados por fragmentos con enlaces que se rompen ----------
const R = Math.random, RS = () => Math.random() * 2 - 1;
export const qrot = (b, x, y, z) => {
  const tx = 2 * (b.qy * z - b.qz * y), ty = 2 * (b.qz * x - b.qx * z), tz = 2 * (b.qx * y - b.qy * x);
  return [x + b.qw * tx + b.qy * tz - b.qz * ty, y + b.qw * ty + b.qz * tx - b.qx * tz, z + b.qw * tz + b.qx * ty - b.qy * tx];
};
export const qinv = (b, x, y, z) => qrot({ qx: -b.qx, qy: -b.qy, qz: -b.qz, qw: b.qw }, x, y, z);

export class Sim {
  constructor(built, fx) {
    const S = built.sh, n = this.n = S.length; this.S = S; this.fx = fx; this.parts = built.parts; this.TW = 768; this.TH = Math.ceil(n / 256);
    const F = k => new Float32Array(k);
    this.c = F(n * 3); this.m = F(n); this.r = F(n); this.w = F(n * 3); this.heat = F(n); this.soot = F(n); this.scale = F(n).fill(1); this.fade = new Uint8Array(n);
    this.lost = new Uint8Array(n); this.body = new Int32Array(n); this.ext = new Uint8Array(n); this.part = new Int16Array(n);
    S.forEach((s, i) => { this.c.set(s.c, i * 3); this.m[i] = s.m; this.r[i] = s.r; this.ext[i] = s.ext; this.part[i] = s.part; });
    const B = built.bonds, nb = this.nb = B.length; this.ba = new Int32Array(nb); this.bb = new Int32Array(nb); this.bs = F(nb); this.bh = F(nb);
    const deg = new Int32Array(n + 1); B.forEach((b, i) => { this.ba[i] = b[0]; this.bb[i] = b[1]; this.bs[i] = b[2]; deg[b[0] + 1]++; deg[b[1] + 1]++; });
    for (let i = 0; i < n; i++) deg[i + 1] += deg[i]; this.off = deg; const at = deg.slice(); this.adj = new Int32Array(nb * 2);
    for (let i = 0; i < nb; i++) { this.adj[at[this.ba[i]]++] = i; this.adj[at[this.bb[i]]++] = i; }
    this.tex = F(this.TW * this.TH * 4); this.lab = new Int32Array(n);
    this.pTot = new Int32Array(this.parts.length); for (let i = 0; i < nb; i++) { this.pTot[this.part[this.ba[i]]]++; this.pTot[this.part[this.bb[i]]]++; }
    this.pBrk = new Int32Array(this.parts.length); this.fuel = true;
  }
  reset(pose, env) {
    this.env = env; this.t = 0; this.broken = 0; this.heat.fill(0); this.soot.fill(0); this.scale.fill(1); this.fade.fill(0); this.lost.fill(0); this.bh.fill(1); this.pBrk.fill(0);
    this.timers = []; this.boom = this.parts.map(() => false); this.bodies = []; this.dirty = new Set(); this.body.fill(0); this.entryT = 0; this.lastC = -9; this.rocks = []; this.weak = []; this.wave = null; this.entry = 0; this.drop = false;
    const b = { sh: Int32Array.from({ length: this.n }, (_, i) => i), px: 0, py: 0, pz: 0, qx: 0, qy: 0, qz: 0, qw: 1, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, held: env.ground, sleep: 0, id: 0, ...pose };
    this.props(b); const o = qrot(b, b.cx, b.cy, b.cz); b.px += o[0]; b.py += o[1]; b.pz += o[2];
    this.bodies.push(b); this.main = b;
    // Puntos de apoyo en tierra: los fragmentos más bajos
    this.anchor = new Uint8Array(this.n); this.sync();
    if (env.ground) { const y = [...Array(this.n).keys()].sort((a, b) => this.w[a * 3 + 1] - this.w[b * 3 + 1]); y.slice(0, Math.max(14, this.n * .012 | 0)).forEach(i => this.anchor[i] = 1); }
  }
  props(b) {
    let M = 0, x = 0, y = 0, z = 0, r = 0; const { c, m } = this;
    for (const i of b.sh) { M += m[i]; x += c[i * 3] * m[i]; y += c[i * 3 + 1] * m[i]; z += c[i * 3 + 2] * m[i]; }
    x /= M; y /= M; z /= M; let a = 0, e = 0, d = 0;
    for (const i of b.sh) { const X = c[i * 3] - x, Y = c[i * 3 + 1] - y, Z = c[i * 3 + 2] - z, k = this.r[i] ** 2 * .3 + 1e-4; a += m[i] * (Y * Y + Z * Z + k); e += m[i] * (X * X + Z * Z + k); d += m[i] * (X * X + Y * Y + k); r = Math.max(r, Math.hypot(X, Y, Z) + this.r[i]); }
    Object.assign(b, { m: M, cx: x, cy: y, cz: z, ix: a, iy: e, iz: d, rad: r });
  }
  spin(b, x, y, z) { const l = qinv(b, x, y, z), w = qrot(b, l[0] / b.ix, l[1] / b.iy, l[2] / b.iz); b.wx += w[0]; b.wy += w[1]; b.wz += w[2]; }
  hurt(k, d) { // daño a un enlace
    if (this.bh[k] <= 0) return false; const was = this.bh[k]; this.bh[k] -= d / this.bs[k];
    if (this.bh[k] <= 0) { this.snap(k); return true; }
    if (was > .4 && this.bh[k] <= .4) this.weak.push(k); return false;
  }
  snap(k) {
    this.bh[k] = 0; this.broken++; const a = this.ba[k], b = this.bb[k]; this.lost[a] = this.lost[b] = 1; this.pBrk[this.part[a]]++; this.pBrk[this.part[b]]++;
    const B = this.bodies[this.body[a]]; if (B) this.dirty.add(B);
    for (const p of [this.part[a], this.part[b]]) { const P = this.parts[p]; if (P.vol && this.fuel && !this.boom[p] && this.pBrk[p] > this.pTot[p] * .2) { this.boom[p] = true; this.timers.push({ t: this.t + .12 + R() * .7, p }); } }
  }
  each(i, f) { for (let k = this.off[i]; k < this.off[i + 1]; k++) f(this.adj[k]); }
  split() {
    if (!this.dirty.size) return; const { lab, ba, bb, bh } = this;
    for (const b of this.dirty) {
      for (const i of b.sh) lab[i] = -1; const comps = [];
      for (const s of b.sh) if (lab[s] < 0) { const q = [s]; lab[s] = 1; for (let h = 0; h < q.length; h++) { const i = q[h]; for (let a = this.off[i]; a < this.off[i + 1]; a++) { const k = this.adj[a]; if (bh[k] <= 0) continue; const j = ba[k] === i ? bb[k] : ba[k]; if (lab[j] < 0) { lab[j] = 1; q.push(j); } } } comps.push(q); }
      if (comps.length < 2) continue; comps.sort((x, y) => y.length - x.length);
      const o = { ...b };
      comps.forEach((q, ix) => {
        const n = ix ? { ...o } : b; n.sh = Int32Array.from(q); this.props(n);
        const d = qrot(o, n.cx - o.cx, n.cy - o.cy, n.cz - o.cz); n.px = o.px + d[0]; n.py = o.py + d[1]; n.pz = o.pz + d[2];
        n.vx = o.vx + o.wy * d[2] - o.wz * d[1]; n.vy = o.vy + o.wz * d[0] - o.wx * d[2]; n.vz = o.vz + o.wx * d[1] - o.wy * d[0]; n.sleep = 0;
        if (o.held) { let a = 0; for (const i of q) a += this.anchor[i]; n.held = a > 5 && q.length > 12; }
        if (ix) { const k = q.length < 4 ? 1 : .12; n.vx += RS() * .5 * k; n.vy += RS() * .5 * k; n.vz += RS() * .5 * k; n.wx += RS() * 3 * k; n.wy += RS() * 3 * k; n.wz += RS() * 3 * k; n.id = this.bodies.length; this.bodies.push(n); for (const i of q) this.body[i] = n.id; }
      });
    }
    this.dirty.clear(); let g = this.main; for (const b of this.bodies) if (b.sh.length > g.sh.length) g = b; this.main = g;
  }
  // Impulso proporcional a la masa: cada fragmento recibe un cambio de velocidad (dv)
  push(fn) {
    for (const b of this.bodies) {
      let x = 0, y = 0, z = 0, tx = 0, ty = 0, tz = 0, hit = 0;
      for (const i of b.sh) { const d = fn(i, b); if (!d) continue; hit = 1; const m = this.m[i], X = d[0] * m, Y = d[1] * m, Z = d[2] * m; x += X; y += Y; z += Z; const rx = this.w[i * 3] - b.px, ry = this.w[i * 3 + 1] - b.py, rz = this.w[i * 3 + 2] - b.pz; tx += ry * Z - rz * Y; ty += rz * X - rx * Z; tz += rx * Y - ry * X; }
      if (!hit) continue; b.sleep = 0; if (b.held) continue;
      b.vx += x / b.m; b.vy += y / b.m; b.vz += z / b.m; this.spin(b, tx, ty, tz);
      if (b.sh.length < 5) { const s = Math.min(9, Math.hypot(x, y, z) / b.m * 1.2); b.wx += RS() * s; b.wy += RS() * s; b.wz += RS() * s; }
      this.cap(b);
    }
  }
  cap(b) { const w = Math.hypot(b.wx, b.wy, b.wz), M = b.sh.length > 60 ? 2.5 : 14; if (w > M) { const k = M / w; b.wx *= k; b.wy *= k; b.wz *= k; } const v = Math.hypot(b.vx, b.vy, b.vz); const V = b.pilot ? 95 : 34; if (v > V) { const k = V / v; b.vx *= k; b.vy *= k; b.vz *= k; } }
  crack(p, R0, count, prob) { // grietas: planos irregulares que cortan enlaces y dan trozos grandes
    const { w, ba, bb } = this;
    for (let q = 0; q < count; q++) {
      let nx = RS(), ny = RS(), nz = RS(), l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l; const o = RS() * R0 * .55, f = R() * 9, g = 2 + R() * 2;
      const side = i => { const x = w[i * 3] - p[0], y = w[i * 3 + 1] - p[1], z = w[i * 3 + 2] - p[2]; return x * nx + y * ny + z * nz - o + Math.sin(x * g + f) * .1 + Math.sin(y * g + z * 2.3 + f) * .12; };
      for (let k = 0; k < this.nb; k++) { if (this.bh[k] <= 0) continue; const a = ba[k], d = Math.hypot(w[a * 3] - p[0], w[a * 3 + 1] - p[1], w[a * 3 + 2] - p[2]); if (d > R0) continue; if (side(a) * side(bb[k]) < 0 && R() < prob * (1.35 - d / R0)) this.snap(k); }
    }
  }
  blast(p, R0, E, o = {}) {
    const { w } = this, dist = i => Math.hypot(w[i * 3] - p[0], w[i * 3 + 1] - p[1], w[i * 3 + 2] - p[2]);
    for (let i = 0; i < this.n; i++) { const d = dist(i); if (d > R0 * 1.6) continue; const f = Math.pow(1 - d / (R0 * 1.6), 1.6); this.each(i, k => this.hurt(k, f * E * (.7 + R() * 2))); if (d < R0 * 1.2) { this.heat[i] = Math.min(2.4, this.heat[i] + f * (o.heat ?? 1.6) * R()); this.soot[i] = Math.min(1, this.soot[i] + f * (.5 + R())); } }
    this.crack(p, R0 * 2.4, o.cracks ?? Math.round(2 + E * 1.3), .9); this.split();
    const V = (o.v ?? 7) * Math.sqrt(E);
    this.push((i, b) => { const d = dist(i); if (d > R0 * 2.6) return 0; const f = Math.pow(1 - d / (R0 * 2.6), 1.5) * V * (b.sh.length < 6 ? .5 + R() : .55), l = d || 1; return [(w[i * 3] - p[0]) / l * f, (w[i * 3 + 1] - p[1]) / l * f, (w[i * 3 + 2] - p[2]) / l * f]; });
  }
  pierce(p, d, rad, E) { // proyectil cinético: agujero de entrada y cono de salida
    const { w } = this, info = i => { const x = w[i * 3] - p[0], y = w[i * 3 + 1] - p[1], z = w[i * 3 + 2] - p[2], s = x * d[0] + y * d[1] + z * d[2]; return [s, x - d[0] * s, y - d[1] * s, z - d[2] * s]; };
    const hit = new Map();
    for (let i = 0; i < this.n; i++) { const q = info(i), L = Math.hypot(q[1], q[2], q[3]), r = rad * (1 + Math.max(0, q[0]) * .35); if (q[0] < -rad || L > r * 2) continue; const f = 1 - L / (r * 2); hit.set(i, [f, q, L]); this.each(i, k => this.hurt(k, f * f * E * (1 + R()) * 2.4)); if (f > .5) { this.heat[i] = Math.min(2.2, this.heat[i] + f * 1.5); this.soot[i] = Math.min(1, this.soot[i] + f * .5); } }
    this.crack(p, 1.2 + E * .9, Math.round(E * 1.5), .75); this.split();
    this.push((i, b) => { const h = hit.get(i); if (!h) return 0; const v = h[0] * (b.sh.length < 8 ? 9 + R() * 12 : 4) * Math.sqrt(E), l = h[2] || 1, s = v * .35; return [d[0] * v + h[1][1] / l * s, d[1] * v + h[1][2] / l * s, d[2] * v + h[1][3] / l * s]; });
  }
  beam(p, d, dt, E) { // láser: calienta y corta todo lo que encuentra en la línea
    const { w } = this, rad = .13 + E * .03; let n = 0;
    for (let i = 0; i < this.n; i++) { const x = w[i * 3] - p[0], y = w[i * 3 + 1] - p[1], z = w[i * 3 + 2] - p[2], s = x * d[0] + y * d[1] + z * d[2]; if (s < -.2) continue; const L = Math.hypot(x - d[0] * s, y - d[1] * s, z - d[2] * s) - this.r[i] * .5; if (L > rad) continue; const f = s < .4 ? 1 : .55; this.heat[i] = Math.min(3, this.heat[i] + dt * 9 * f * E); this.soot[i] = Math.min(1, this.soot[i] + dt * 2); if (this.heat[i] > 1.1) this.each(i, k => { if (this.hurt(k, dt * 11 * E * f)) n++; }); }
    if (n) { this.split(); this.push((i, b) => b.sh.length < 5 && this.heat[i] > 1.1 && Math.abs(w[i * 3] - p[0]) < .5 && Math.abs(w[i * 3 + 1] - p[1]) < .5 ? [RS() * .5 - d[0] * .6, RS() * .5 - d[1] * .6, RS() * .5 - d[2] * .6] : 0); }
    return n;
  }
  // Obstáculo fijo (roca del desierto o asteroide): rebota a los cuerpos y los daña según la velocidad del choque
  obstacle(a) {
    const w = this.w;
    for (const B of this.bodies) {
      if (B.sh.length < 8 || Math.hypot(B.px - a.p[0], B.py - a.p[1], B.pz - a.p[2]) > B.rad + a.r * 1.4 + .5) continue;
      const rv = Math.hypot(B.vx, B.vy, B.vz), dmg = Math.max(0, rv - 3) * .1; let c = null, n = 0;
      for (const i of B.sh) {
        const d = Math.hypot(w[i * 3] - a.p[0], w[i * 3 + 1] - a.p[1], w[i * 3 + 2] - a.p[2]) - this.r[i] * .4; if (d > a.r) continue;
        c = [w[i * 3], w[i * 3 + 1], w[i * 3 + 2]]; n++; if (dmg) { this.each(i, k => this.hurt(k, Math.min(2.6, dmg * (.5 + R())))); this.soot[i] = Math.min(1, this.soot[i] + .15); this.heat[i] = Math.max(this.heat[i], Math.min(1.2, dmg * .4 * R())); }
      }
      if (!c) continue;
      const x = B.px - a.p[0], y = B.py - a.p[1], z = B.pz - a.p[2], l = Math.hypot(x, y, z) || 1, vn = (B.vx * x + B.vy * y + B.vz * z) / l;
      if (vn < 0) { B.vx -= x / l * vn * 1.35; B.vy -= y / l * vn * 1.35; B.vz -= z / l * vn * 1.35; B.wx += RS() * .4; B.wz += RS() * .4; this.cap(B); }
      B.sleep = 0;
      if (rv > 6 && !a.hit) { a.hit = 1; this.crack(c, Math.min(4, 1 + rv * .06), 3, .8); this.fx('hit', c, Math.min(2, rv * .05)); }
      else if (n && rv > 3) this.fx('grind', c, n);
    }
    if (a.hit && R() < .02) a.hit = 0;
  }
  rock(p, v, r, fixed = false) { const a = { p, v, r, life: 0, ax: RS(), ay: RS(), hit: 0, fixed }; this.rocks.push(a); return a; }
  step(dt) {
    this.t += dt; const { w, env } = this;
    for (let i = this.timers.length - 1; i >= 0; i--) { const T = this.timers[i]; if (this.t < T.t) continue; this.timers.splice(i, 1); this.detonate(T.p); }
    // Fatiga: los enlaces dañados acaban cediendo
    for (let i = this.weak.length - 1; i >= 0; i--) { const k = this.weak[i]; if (this.bh[k] <= 0 || R() < dt * .5) { if (this.bh[k] > 0 && R() < .45) this.snap(k); this.weak[i] = this.weak[this.weak.length - 1]; this.weak.pop(); } }
    for (const a of this.rocks) {
      if (a.fixed) { this.obstacle(a); continue; }
      a.life += dt; a.p[0] += a.v[0] * dt; a.p[1] += a.v[1] * dt; a.p[2] += a.v[2] * dt; let n = 0, c = null; const hit = new Set(), sp = Math.hypot(...a.v);
      for (let i = 0; i < this.n; i++) { const d = Math.hypot(w[i * 3] - a.p[0], w[i * 3 + 1] - a.p[1], w[i * 3 + 2] - a.p[2]) - this.r[i] * .4; if (d > a.r * 1.5) continue; const in_ = d < a.r; if (in_) { hit.add(i); c = [w[i * 3], w[i * 3 + 1], w[i * 3 + 2]]; } this.each(i, k => { if (this.hurt(k, in_ ? 2.5 : sp * dt * .55 * R())) n++; }); if (in_) { this.heat[i] = Math.max(this.heat[i], .5 * R()); this.soot[i] = Math.min(1, this.soot[i] + .1); } }
      if (hit.size) {
        if (!a.hit) { a.hit = 1; this.crack(c, a.r * 3.6, 4, .85); this.fx('hit', c, a.r); } this.split();
        this.push((i, b) => { if (!hit.has(i)) return 0; const x = w[i * 3] - a.p[0], y = w[i * 3 + 1] - a.p[1], z = w[i * 3 + 2] - a.p[2], l = Math.hypot(x, y, z) || 1, k = sp * .45 * (.6 + R() * .7), o = b.sh.length < 8 ? 1 : .8; return [(a.v[0] * .75 + x / l * k - b.vx) * o, (a.v[1] * .75 + y / l * k - b.vy) * o, (a.v[2] * .75 + z / l * k - b.vz) * o]; });
        const s = Math.max(.35, 1 - n * .0005 * 1.1 / a.r ** 2); a.v = a.v.map(v => v * s); if (n) this.fx('grind', c, n);
      }
      if (env.ground && a.p[1] < a.r * .8) { if (a.v[1] < -3) this.fx('dust', [a.p[0], .1, a.p[2]], a.r * 3); a.p[1] = a.r * .8; a.v[1] = Math.abs(a.v[1]) * .2; a.v[0] *= 1 - dt * 2; a.v[2] *= 1 - dt * 2; } else if (env.ground) a.v[1] -= 7 * dt;
    }
    this.rocks = this.rocks.filter(a => a.fixed || a.life < 14);
    if (this.entry > 0) this.reentry(dt);
    if (this.wave) this.dissolve(dt);
    if (this.ctrl) this.ctrl(dt);
    this.split(); const g = env.ground && (this.bodies.length > 0), I = this.entry, fl = env.flow;
    for (const b of this.bodies) {
      const n = b.sh.length;
      if (g) { if (b.held || b.sleep > 30) continue; b.vy -= 7 * dt; const k = 1 - dt * (n < 6 ? .5 : .05); b.vx *= k; b.vy *= k; b.vz *= k; b.wx *= k; b.wy *= k; b.wz *= k; }
      if (I > 0 && b !== this.main) { const a = I * 30 / (1 + Math.sqrt(n) * .35) * dt; b.vx += fl[0] * a; b.vy += fl[1] * a; b.vz += fl[2] * a; if (n < 40) { b.wx += RS() * a * .5; b.wy += RS() * a * .5; b.wz += RS() * a * .5; } this.cap(b); }
      b.px += b.vx * dt; b.py += b.vy * dt; b.pz += b.vz * dt;
      const h = dt / 2, { qx, qy, qz, qw, wx, wy, wz } = b; b.qx += h * (wx * qw + wy * qz - wz * qy); b.qy += h * (wy * qw + wz * qx - wx * qz); b.qz += h * (wz * qw + wx * qy - wy * qx); b.qw -= h * (wx * qx + wy * qy + wz * qz);
      const l = 1 / Math.hypot(b.qx, b.qy, b.qz, b.qw); b.qx *= l; b.qy *= l; b.qz *= l; b.qw *= l;
      if (g && b.py - b.rad < 0) this.ground(b, dt);
    }
    const cool = Math.exp(-dt * (g ? .55 : .33)); for (let i = 0; i < this.n; i++) { this.heat[i] *= cool; if (this.fade[i]) this.scale[i] = Math.max(0, this.scale[i] - dt * .45); }
    this.split(); this.sync();
  }
  ground(b, dt) {
    const n = b.sh.length, one = n < 5; let pen = 0, big = 0, at = null, hits = 0;
    for (const i of b.sh) {
      const o = qrot(b, this.c[i * 3] - b.cx, this.c[i * 3 + 1] - b.cy, this.c[i * 3 + 2] - b.cz), s = this.S[i]; let y = b.py + o[1]; if (y > this.r[i] + .03) continue;
      const nn = qrot(b, ...s.n), k = s.flat ? Math.sqrt(Math.max(0, 1 - nn[1] * nn[1])) : .8, e = this.r[i] * k; y -= e + .02; if (y > 0) continue;
      pen = Math.max(pen, -y); const sg = nn[1] > 0 ? 1 : -1, rx = o[0] + (s.flat ? nn[0] * sg * e : 0), ry = o[1] - e, rz = o[2] + (s.flat ? nn[2] * sg * e : 0);
      const vx = b.vx + b.wy * rz - b.wz * ry, vy = b.vy + b.wz * rx - b.wx * rz, vz = b.vz + b.wx * ry - b.wy * rx; if (vy >= 0) continue;
      const l = qinv(b, -rz, 0, rx), inv = 1 / b.m + l[0] * l[0] / b.ix + l[1] * l[1] / b.iy + l[2] * l[2] / b.iz; let j = -(1 + (vy < -1.5 ? .22 : 0)) * vy / inv;
      if (!one && vy < -2.6) { const D = (-vy - 2.4) * .6; this.each(i, q => { this.hurt(q, D * (.4 + R())); const z = this.ba[q] === i ? this.bb[q] : this.ba[q]; if (R() < .3) this.each(z, q2 => this.hurt(q2, D * .4 * R())); }); this.soot[i] = Math.min(1, this.soot[i] + .2); if (vy < big) { big = vy; at = [b.px + rx, .05, b.pz + rz]; } j = Math.min(j, this.m[i] * 110); hits++; }
      const t = Math.hypot(vx, vz), jf = Math.min(.55 * j, t / inv), fx = t ? -vx / t * jf : 0, fz = t ? -vz / t * jf : 0;
      b.vx += fx / b.m; b.vy += j / b.m; b.vz += fz / b.m; this.spin(b, ry * fz - rz * j, rz * fx - rx * fz, rx * j - ry * fx);
    }
    if (pen > 0) { b.py += pen > .4 ? pen : pen * .6; if (pen > .4 && b.vy < 0) b.vy *= .25; const e = Math.hypot(b.vx, b.vy, b.vz) + Math.hypot(b.wx, b.wy, b.wz) * .3; const k = 1 - Math.min(.5, dt * 5); b.wx *= k; b.wy *= k; b.wz *= k; b.sleep = e < .45 ? b.sleep + 1 : 0; this.cap(b); }
    if (hits && at && big < -11 && n > 30 && this.t - (this.lastB || -9) > .25) { this.lastB = this.t; const k = Math.min(1, (-big - 11) / 25); at[1] = .6; this.blast(at, 1 + 2.2 * k, .8 + 2.6 * k, { heat: .9, v: 2.5, cracks: 3 + 5 * k | 0 }); this.fx('hit', at, 1 + k); }
    if (hits && at) { if (big < -4 && this.t - (this.lastC || -9) > .3) { this.lastC = this.t; this.crack(at, 3.2, 3, .8); this.fx('hit', at, 1.2); } this.fx('dust', at, Math.min(3, hits * .3)); }
  }
  reentry(dt) {
    const f = this.env.flow, b = this.main, I = this.entry, w = this.w; this.entryT = (this.entryT || 0) + dt; let far = 1e9;
    for (const i of b.sh) { const s = w[i * 3] * f[0] + w[i * 3 + 1] * f[1] + w[i * 3 + 2] * f[2]; if (s < far) far = s; }
    for (const B of this.bodies) for (const i of B.sh) {
      if (!this.ext[i] && !this.lost[i]) continue; const s = this.S[i], nn = qrot(B, ...s.n), face = s.flat ? Math.max(.12, (B === b && !this.lost[i] ? -1 : 1) * (nn[0] * f[0] + nn[1] * f[1] + nn[2] * f[2]) * (B === b ? 1 : 0) + (this.lost[i] ? .35 : 0)) : .6;
      const lead = B === b ? 1 / (1 + Math.max(0, w[i * 3] * f[0] + w[i * 3 + 1] * f[1] + w[i * 3 + 2] * f[2] - far) * .3) : .6; const q = face * (.3 + lead) * I; this.heat[i] = Math.min(2.6, this.heat[i] + q * dt * 1.5); this.soot[i] = Math.min(1, this.soot[i] + q * dt * .25);
      if (this.heat[i] > .85 && R() < dt * 5) this.each(i, k => this.hurt(k, (this.heat[i] - .7) * (.16 + R() * .5) * I));
    }
    if (R() < dt * .35 * I * Math.min(1, this.entryT * .4)) { const i = b.sh[R() * b.sh.length | 0]; this.crack([w[i * 3], w[i * 3 + 1], w[i * 3 + 2]], 1.6, 2, .8); this.fx('grind', [w[i * 3], w[i * 3 + 1], w[i * 3 + 2]], 30); }
  }
  dissolve(dt) { // frente que convierte la estructura en fragmentos sueltos
    const W = this.wave, w = this.w; const r0 = W.r; W.r += dt * W.s; let n = 0; const go = new Set();
    for (let i = 0; i < this.n; i++) { if (W.done[i]) continue; const d = Math.hypot(w[i * 3] - W.p[0], w[i * 3 + 1] - W.p[1], w[i * 3 + 2] - W.p[2]) + Math.sin(i * 12.9) * .35; if (d > W.r) continue; W.done[i] = 1; n++; go.add(i); this.heat[i] = Math.max(this.heat[i], 1.5); this.fade[i] = 1; this.each(i, k => { if (this.bh[k] > 0) this.snap(k); }); if (n % 5 === 0) this.fx('ash', [w[i * 3], w[i * 3 + 1], w[i * 3 + 2]], 1); }
    if (n) { this.split(); this.push(i => { if (!go.has(i)) return 0; const x = w[i * 3] - W.p[0], y = w[i * 3 + 1] - W.p[1], z = w[i * 3 + 2] - W.p[2], l = Math.hypot(x, y, z) || 1; return [x / l * .8 + RS() * .9, y / l * .8 + RS() * .9 + (this.env.ground ? 3.5 : .4), z / l * .8 + RS() * .9]; }); }
    if (W.r > 26) this.wave = null; void r0;
  }
  startWave(p, s) { this.wave = { p: [...p], r: 0, s, done: new Uint8Array(this.n) }; const f = this.fuel; this.boom.fill(true); void f; }
  detonate(p) {
    let n = 0, c = [0, 0, 0]; for (let i = 0; i < this.n; i++) if (this.part[i] === p) { n++; for (let k = 0; k < 3; k++) c[k] += this.w[i * 3 + k]; } c = c.map(v => v / n);
    // El depósito estalla donde sigue habiendo más masa
    const near = [...Array(this.n).keys()].filter(i => this.part[i] === p).reduce((a, i) => { const d = Math.hypot(this.w[i * 3] - c[0], this.w[i * 3 + 1] - c[1], this.w[i * 3 + 2] - c[2]); return d < a[0] ? [d, i] : a; }, [1e9, 0])[1]; if (Math.hypot(this.w[near * 3] - c[0], this.w[near * 3 + 1] - c[1], this.w[near * 3 + 2] - c[2]) > 2) c = [this.w[near * 3], this.w[near * 3 + 1], this.w[near * 3 + 2]];
    const V = this.parts[p].vol; this.fx('boom', c, V * 1.25); this.blast(c, .85 * Math.cbrt(V) + .35, 1.5 * V, { v: 5.5 });
  }
  sync() {
    const { tex, c, w } = this; let a = 0;
    for (const b of this.bodies) {
      const { qx, qy, qz, qw } = b, o = qrot(b, b.cx, b.cy, b.cz), T = [b.px - o[0], b.py - o[1], b.pz - o[2]];
      const xx = 1 - 2 * (qy * qy + qz * qz), xy = 2 * (qx * qy - qw * qz), xz = 2 * (qx * qz + qw * qy), yx = 2 * (qx * qy + qw * qz), yy = 1 - 2 * (qx * qx + qz * qz), yz = 2 * (qy * qz - qw * qx), zx = 2 * (qx * qz - qw * qy), zy = 2 * (qy * qz + qw * qx), zz = 1 - 2 * (qx * qx + qy * qy);
      for (const i of b.sh) {
        const x = c[i * 3], y = c[i * 3 + 1], z = c[i * 3 + 2]; w[i * 3] = xx * x + xy * y + xz * z + T[0]; w[i * 3 + 1] = yx * x + yy * y + yz * z + T[1]; w[i * 3 + 2] = zx * x + zy * y + zz * z + T[2];
        a = i * 12; tex[a] = T[0]; tex[a + 1] = T[1]; tex[a + 2] = T[2]; tex[a + 3] = this.scale[i]; tex[a + 4] = qx; tex[a + 5] = qy; tex[a + 6] = qz; tex[a + 7] = qw; tex[a + 8] = x; tex[a + 9] = y; tex[a + 10] = z; tex[a + 11] = Math.floor(this.soot[i] * 63) * 4 + Math.min(3.9, this.heat[i]);
      }
    }
  }
}
