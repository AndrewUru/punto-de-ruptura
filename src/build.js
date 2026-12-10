// ---------- Constructor de piezas: todo vehículo es una lista de fragmentos unidos por enlaces ----------
const TAU = Math.PI * 2;
let seed = 7;
export const setSeed = s => { seed = s; };
export const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(a[0], a[1], a[2]);
const norm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const hex = h => [h >> 16 & 255, h >> 8 & 255, h & 255].map(v => Math.pow(v / 255, 2.2));

// Recorta un polígono {x,y,e} por el semiplano a·x+b·y<=c. e = vecino al otro lado de la arista que empieza ahí
function clip(poly, a, b, c, tag) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    const dp = a * p.x + b * p.y - c, dq = a * q.x + b * q.y - c;
    if (dp <= 0) out.push(p);
    if ((dp <= 0) !== (dq <= 0)) {
      const t = dp / (dp - dq);
      out.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, e: dp <= 0 ? tag : p.e });
    }
  }
  return out;
}

export class Builder {
  constructor(den) {
    this.den = den; this.P = []; this.N = []; this.C = []; this.A = []; this.UV = []; this.I = [];
    this.sh = []; this.bonds = []; this.parts = [];
  }
  part(name, o = {}) { this.parts.push({ name, vol: 0, ...o }); return this.parts.length - 1; }
  v(p, n, c, id, mat, face, u = 0, v = 0) {
    this.P.push(p[0], p[1], p[2]); this.N.push(n[0], n[1], n[2]); this.C.push(c[0], c[1], c[2]);
    this.A.push(id, mat, face); this.UV.push(u, v); return this.P.length / 3 - 1;
  }
  tri(a, b, c, n) {
    const P = this.P, g = i => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], A = g(a);
    const k = cross(sub(g(b), A), sub(g(c), A));
    dot(k, n) >= 0 ? this.I.push(a, b, c) : this.I.push(a, c, b);
    return len(k) / 2;
  }
  shard(o) { this.sh.push(o); }

  // Superficie curva S(u,v) rota en celdas de Voronoi con grosor
  patch(part, S, Lu, Lv, o) {
    const { per = false, size = .42, th = .03, col = 0xffffff, inner = 0x8a9150, mat = 1, sign = 1, segU = 0, segV = 0, str = 1, dens = 1, ext = 1 } = o;
    const cell = size / Math.sqrt(this.den);
    const nu = Math.max(per ? 5 : 1, Math.round(Lu / cell)), nv = Math.max(1, Math.round(Lv / cell));
    const cu = Lu / nu, cv = Lv / nv, pts = [], base = this.sh.length;
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++)
      pts.push([(i + .5 + (rnd() - .5) * .85) * cu, (j + .5 + (rnd() - .5) * .85) * cv]);
    const co = hex(col), ci = hex(inner), ce = [.42, .43, .45];
    const at = (x, y) => S(x / Lu, Math.min(1, Math.max(0, y / Lv)));
    const nrm = (x, y) => {
      const u = x / Lu, v = Math.min(.996, Math.max(.004, y / Lv)), e = .003;
      return mul(norm(cross(sub(S(u + e, v), S(u - e, v)), sub(S(u, v + e), S(u, v - e)))), sign);
    };
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const me = j * nu + i, id = base + me, [px, py] = pts[me];
      let poly = [{ x: px - cu * 3, y: 0, e: -1 }, { x: px + cu * 3, y: 0, e: -1 }, { x: px + cu * 3, y: Lv, e: -1 }, { x: px - cu * 3, y: Lv, e: -1 }];
      if (!per) { poly = clip(poly, -1, 0, 0, -1); poly = clip(poly, 1, 0, Lu, -1); }
      for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) {
        if (!di && !dj) continue;
        const jj = j + dj; let ii = i + di, off = 0;
        if (jj < 0 || jj >= nv) continue;
        if (ii < 0 || ii >= nu) { if (!per) continue; off = ii < 0 ? -Lu : Lu; ii = (ii + nu) % nu; }
        const k = jj * nu + ii; if (k === me) continue;
        const qx = pts[k][0] + off, qy = pts[k][1], a = qx - px, b = qy - py;
        poly = clip(poly, a, b, (qx * qx + qy * qy - px * px - py * py) / 2, k);
        if (poly.length < 3) break;
      }
      if (poly.length < 3) poly = [{ x: px, y: py, e: -1 }, { x: px + 1e-3, y: py, e: -1 }, { x: px, y: py + 1e-3, e: -1 }];
      const ring = []; let mx = 0, my = 0;
      poly.forEach((p, q) => {
        const n = poly[(q + 1) % poly.length];
        if (p.e > me) this.bonds.push([id, base + p.e, str * (.7 + .6 * rnd())]);
        const s = Math.max(1, Math.ceil(Math.abs(n.x - p.x) / Lu * segU - .01), Math.ceil(Math.abs(n.y - p.y) / Lv * segV - .01));
        for (let t = 0; t < s; t++) ring.push([p.x + (n.x - p.x) * t / s, p.y + (n.y - p.y) * t / s]);
      });
      ring.forEach(r => { mx += r[0]; my += r[1]; }); mx /= ring.length; my /= ring.length;
      const c0 = at(mx, my), n0 = nrm(mx, my), K = ring.length;
      const out = ring.map(r => at(r[0], r[1])), ns = ring.map(r => nrm(r[0], r[1]));
      const inn = out.map((p, q) => sub(p, mul(ns[q], th)));
      const o0 = this.v(c0, n0, co, id, mat, 0, mx, my), oi = out.map((p, q) => this.v(p, ns[q], co, id, mat, 0, ring[q][0], ring[q][1]));
      const m0 = this.v(sub(c0, mul(n0, th)), mul(n0, -1), ci, id, mat, 1, mx, my), mi = inn.map((p, q) => this.v(p, mul(ns[q], -1), ci, id, mat, 1, ring[q][0], ring[q][1]));
      let area = 0;
      for (let q = 0; q < K; q++) {
        const r = (q + 1) % K;
        area += this.tri(o0, oi[q], oi[r], n0); this.tri(m0, mi[q], mi[r], mul(n0, -1));
        const mid = lerp3(out[q], out[r], .5); let en = norm(cross(sub(out[r], out[q]), ns[q])); if (dot(en, sub(mid, c0)) < 0) en = mul(en, -1);
        const a = this.v(out[q], en, ce, id, mat, 2), b = this.v(out[r], en, ce, id, mat, 2), c = this.v(inn[r], en, ce, id, mat, 2), d = this.v(inn[q], en, ce, id, mat, 2);
        this.tri(a, b, c, en); this.tri(a, c, d, en);
      }
      const c = sub(c0, mul(n0, th / 2));
      this.shard({ part, c, n: n0, r: Math.max(.03, ...out.map(p => len(sub(p, c)))), m: Math.max(.0004, area * th * 10 * dens), ext, str, flat: 1, s: [c, ...out] });
    }
  }
  // Sólido convexo entre dos secciones
  prism(part, a, b, o = {}) {
    const { col = 0x9aa0a8, mat = 0, str = 1, dens = 1, ext = 0 } = o, id = this.sh.length, c = hex(col), k = a.length;
    const all = a.concat(b), ctr = mul(all.reduce(add), 1 / all.length);
    const face = pts => {
      const m = mul(pts.reduce(add), 1 / pts.length); let n = [0, 0, 0];
      for (let i = 1; i < pts.length - 1; i++) n = add(n, cross(sub(pts[i], pts[0]), sub(pts[i + 1], pts[0])));
      n = norm(n); if (dot(n, sub(m, ctr)) < 0) n = mul(n, -1);
      const v = pts.map(p => this.v(p, n, c, id, mat, 0)); for (let i = 1; i < v.length - 1; i++) this.tri(v[0], v[i], v[i + 1], n);
    };
    face(a); face(b); for (let i = 0; i < k; i++) face([a[i], a[(i + 1) % k], b[(i + 1) % k], b[i]]);
    const ca = mul(a.reduce(add), 1 / k), cb = mul(b.reduce(add), 1 / k), ra = len(sub(a[0], ca)), L = len(sub(ca, cb));
    this.shard({ part, c: ctr, n: norm(sub(cb, ca)), r: Math.max(...all.map(p => len(sub(p, ctr)))), m: Math.max(.0006, ra * ra * 2 * L * 4 * dens), ext, str, flat: 0, s: [ctr, ...all] });
    return id;
  }
  chain(ids, str) { for (let i = 1; i < ids.length; i++) this.bonds.push([ids[i - 1], ids[i], str]); }
  rod(part, a, b, r, o = {}) {
    const d = norm(sub(b, a)), x = norm(cross(d, Math.abs(d[1]) > .9 ? [1, 0, 0] : [0, 1, 0])), y = cross(d, x), k = o.k || 6, L = len(sub(b, a));
    const n = Math.max(1, Math.round(L / ((o.seg || .55) / Math.sqrt(this.den)))), ids = [];
    const sec = t => { const c = lerp3(a, b, t), rr = r + ((o.r2 ?? r) - r) * t; return [...Array(k)].map((_, i) => add(c, add(mul(x, Math.cos((i + .5) / k * TAU) * rr), mul(y, Math.sin((i + .5) / k * TAU) * rr)))); };
    const cut = [0]; for (let i = 1; i < n; i++) cut.push((i + (rnd() - .5) * .5) / n); cut.push(1);
    for (let i = 0; i < n; i++) ids.push(this.prism(part, sec(cut[i]), sec(cut[i + 1]), o));
    this.chain(ids, o.str || 1); return ids;
  }
  // Cuaderna: anillo elíptico en el plano XY
  frame(part, z, rx, ry, w, h, n, o = {}, cy = 0, cx = 0) {
    n = Math.max(6, Math.round(n * Math.sqrt(this.den))); const ids = [];
    const sec = a => { const c = Math.cos(a), s = Math.sin(a); return [[cx + c * rx, cy + s * ry, z - w / 2], [cx + c * rx, cy + s * ry, z + w / 2], [cx + c * (rx - h), cy + s * (ry - h), z + w / 2], [cx + c * (rx - h), cy + s * (ry - h), z - w / 2]]; };
    for (let i = 0; i < n; i++) ids.push(this.prism(part, sec(i / n * TAU), sec((i + 1) / n * TAU), { col: 0x8f9a4c, ...o }));
    this.chain([...ids, ids[0]], o.str || 1.2);
  }
  box(part, c, s, o = {}, div = [1, 1, 1]) {
    const R = o.rot || (p => p), f = Math.sqrt(this.den), n = div.map(d => d > 1 ? Math.max(1, Math.round(d * f)) : 1), id = [];
    for (let i = 0; i < n[0]; i++) for (let j = 0; j < n[1]; j++) for (let k = 0; k < n[2]; k++) {
      const e = [s[0] / n[0], s[1] / n[1], s[2] / n[2]], o0 = [-s[0] / 2 + i * e[0], -s[1] / 2 + j * e[1], -s[2] / 2 + k * e[2]];
      const q = (x, y, z) => add(c, R([o0[0] + x * e[0], o0[1] + y * e[1], o0[2] + z * e[2]]));
      id.push(this.prism(part, [q(0, 0, 0), q(1, 0, 0), q(1, 1, 0), q(0, 1, 0)], [q(0, 0, 1), q(1, 0, 1), q(1, 1, 1), q(0, 1, 1)], o));
      const me = id.length - 1;
      if (k) this.bonds.push([id[me], id[me - 1], 1]); if (j) this.bonds.push([id[me], id[me - n[2]], 1]); if (i) this.bonds.push([id[me], id[me - n[2] * n[1]], 1]);
    }
  }
  // Fuselaje: perfil [[z, rx, ry, cy], ...]; A aplica posición/orientación
  loft(part, pr, o = {}) {
    pr = pr.map(p => [p[0], p[1], p[2] ?? p[1], p[3] || 0]);
    const n = pr.length - 1, A = o.at || (p => p), L = [0]; let R = 0;
    for (let i = 1; i <= n; i++) L.push(L[i - 1] + Math.hypot(pr[i][0] - pr[i - 1][0], Math.max(pr[i][1] - pr[i - 1][1], pr[i][2] - pr[i - 1][2], pr[i - 1][1] - pr[i][1])));
    pr.forEach(p => R = Math.max(R, (p[1] + p[2]) / 2));
    const get = v => {
      const d = v * L[n]; let i = 0; while (i < n - 1 && d > L[i + 1]) i++;
      const t = (d - L[i]) / (L[i + 1] - L[i] || 1), p = pr[i], q = pr[i + 1];
      if (o.hard) return p.map((x, k) => x + (q[k] - x) * t);
      const a = pr[Math.max(0, i - 1)], b = pr[Math.min(n, i + 2)], t2 = t * t, t3 = t2 * t;
      return p.map((x, k) => { const m1 = i ? (q[k] - a[k]) / 2 : q[k] - x, m2 = i < n - 1 ? (b[k] - x) / 2 : q[k] - x; return (2 * t3 - 3 * t2 + 1) * x + (t3 - 2 * t2 + t) * m1 + (3 * t2 - 2 * t3) * q[k] + (t3 - t2) * m2; });
    };
    const a0 = o.a0 || 0, a1 = o.a1 || TAU;
    const S = (u, v) => { const g = get(v), a = a0 + (a1 - a0) * u; return A([Math.cos(a) * Math.max(.001, g[1]), Math.sin(a) * Math.max(.001, g[2]) + g[3], g[0]]); };
    const g = get(.5), e = .003, u0 = .13, p = S(u0, .5), k = cross(sub(S(u0 + e, .5), S(u0 - e, .5)), sub(S(u0, .5 + e), S(u0, .5 - e)));
    const sign = dot(k, sub(p, A([0, g[3], g[0]]))) > 0 ? 1 : -1;
    this.patch(part, S, (a1 - a0) * R, L[n], { per: !o.a1, sign, segU: 30 * (a1 - a0) / TAU, segV: o.hard ? n : n * 2.5, ...o });
  }
  ball(part, c, r, o = {}) { const n = 8; this.loft(part, [...Array(n + 1)].map((_, i) => { const a = i / n * Math.PI; return [-Math.cos(a) * r, Math.sin(a) * r]; }), { at: p => add(p, c), ...o }); }
  // Depósito con cúpulas
  tank(part, z0, z1, r, o = {}) {
    const d = r * .6, pr = []; for (let i = 0; i <= 4; i++) { const a = i / 4 * Math.PI / 2; pr.push([z0 + d - Math.cos(a) * d, Math.sin(a) * r]); }
    for (let i = 0; i <= 4; i++) { const a = i / 4 * Math.PI / 2; pr.push([z1 - d + Math.sin(a) * d, Math.cos(a) * r]); }
    this.loft(part, pr, { hard: 1, ext: 0, ...o });
  }
  // Ala: piel superior e inferior, largueros y costillas. le/ch: borde de ataque y cuerda en raíz y punta; up = normal
  wing(part, le0, ch0, le1, ch1, t, up, o = {}) {
    const span = len(sub(le1, le0)), ch = (ch0 + ch1) / 2, foil = u => Math.sqrt(Math.max(0, Math.sin(Math.PI * Math.pow(Math.min(1, Math.max(0, u)), .62))));
    const at = (u, v, s) => { const p = lerp3(le0, le1, v); p[2] -= u * (ch0 + (ch1 - ch0) * v); return add(p, mul(up, s * foil(u) * t * (1 - .65 * v) / 2 + s * .004)); };
    for (const s of [1, -1]) {
      const S = (u, v) => at(u, v, s), k = cross(sub(S(.51, .5), S(.5, .5)), sub(S(.5, .51), S(.5, .5)));
      this.patch(part, S, ch, span, { segU: 10, th: .02, sign: dot(k, up) * s > 0 ? 1 : -1, ...o });
    }
    const n = Math.max(2, Math.round(span / .45));
    if (t > .08) for (const u of [.25, .6]) for (let i = 0; i < n; i++) {
      const q = v => [at(u - .012, v, .8), at(u + .012, v, .8), at(u + .012, v, -.8), at(u - .012, v, -.8)];
      this.prism(part, q(i / n), q((i + 1) / n), { col: 0x8f9a4c, str: 1.6 });
    }
    if (t > .08) for (let i = 1; i < n; i++) for (const [a, b] of [[.08, .24], [.27, .59], [.62, .9]]) {
      const v = i / n, q = u => [at(u, v - .008, .8), at(u, v + .008, .8), at(u, v + .008, -.8), at(u, v - .008, -.8)];
      this.prism(part, q(a), q(b), { col: 0x9aa65a });
    }
  }
  fan(part, z, r0, r1, n, tw, o = {}, cx = 0, cy = 0) {
    this.rod(part, [cx, cy, z - .05], [cx, cy, z + .05], r0, { k: 10, seg: 9, col: 0x6d7178 });
    for (let i = 0; i < n; i++) {
      const a = i / n * TAU, sec = (r, w, t) => { const c = Math.cos(a), s = Math.sin(a), q = (x, dz) => [cx + c * r - s * x, cy + s * r + c * x, z + dz]; const X = Math.cos(t) * w, Z = Math.sin(t) * w; return [q(-X, -Z), q(X, Z), q(X + .006, Z - .012), q(-X + .006, -Z - .012)]; };
      this.prism(part, sec(r0 * .95, .022, tw), sec(r1, .04, tw * .5), { col: 0xb9bec6, ...o });
    }
  }
  finish() {
    const S = this.sh, n = S.length, G = .7, grid = new Map(), key = (x, y, z) => (x + 99) * 40000 + (y + 99) * 200 + z + 99, cnt = new Uint8Array(n);
    S.forEach((s, i) => { const k = key(...s.c.map(v => Math.floor(v / G))); grid.has(k) ? grid.get(k).push(i) : grid.set(k, [i]); });
    const touch = (a, b) => { for (const p of a.s) { const d = sub(p, b.c), L = len(d); if (b.flat ? (L < b.r * .95 + .03 && Math.abs(dot(d, b.n)) < .11) : L < b.r * .8 + .06) return true; } return false; };
    for (let i = 0; i < n; i++) {
      const s = S[i], g = s.c.map(v => Math.floor(v / G));
      for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) for (const j of grid.get(key(g[0] + x, g[1] + y, g[2] + z)) || []) {
        if (j <= i || cnt[i] > 5 || cnt[j] > 5) continue;
        const t = S[j]; if (s.part === t.part && s.flat && t.flat) continue;
        if (len(sub(s.c, t.c)) > s.r + t.r + .08) continue;
        if (touch(s, t) || touch(t, s)) { this.bonds.push([i, j, Math.min(s.str, t.str) * .7]); cnt[i]++; cnt[j]++; }
      }
    }
    // Nada flota: cualquier grupo suelto se ancla a la pieza más cercana
    let loose = 0;
    for (;;) {
      const lab = new Int32Array(n).fill(-1), adj = [...Array(n)].map(() => []); this.bonds.forEach(b => { adj[b[0]].push(b[1]); adj[b[1]].push(b[0]); });
      const comps = []; for (let i = 0; i < n; i++) if (lab[i] < 0) { const q = [i]; lab[i] = comps.length; for (let h = 0; h < q.length; h++) for (const j of adj[q[h]]) if (lab[j] < 0) { lab[j] = comps.length; q.push(j); } comps.push(q); }
      if (comps.length === 1) break; loose += comps.length - 1;
      comps.sort((a, b) => b.length - a.length);
      for (const c of comps.slice(1)) { let best = 1e9, A = 0, B = 0; const L = lab[c[0]]; for (const i of c.slice(0, 40)) for (let j = 0; j < n; j++) if (lab[j] !== L) { const d = len(sub(S[i].c, S[j].c)) - S[j].r; if (d < best) { best = d; A = i; B = j; } } this.bonds.push([A, B, 1]); }
    }
    this.loose = loose; return this;
  }
}
export { add, mul, TAU };
