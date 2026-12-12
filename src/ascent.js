// ---------- Ascenso a órbita: el modelo de vuelo de Last Loop y la simulación de piezas, juntos ----------
// El modelo de vuelo (src/flight) decide altitud, velocidad, combustible y si llegas a la órbita.
// La simulación de piezas se ocupa del cohete y de lo que se suelta, en un sistema de referencia que viaja
// con él: el cohete se queda donde está y el suelo, el humo y las etapas sueltas se mueven a su alrededor.
import FlightSimulator from './flight/FlightSimulator.js';
import { FLIGHT_WORLD } from './flight/FlightModel.js';
import { qrot } from './sim.js';

export const KM = 100; // unidades de la escena por kilómetro, para todo lo que se ve pasar
const DEBRIS_DRAG = 8; // lo que frena el aire a una etapa suelta frente al cohete entero, que es aerodinámico
const MAX_CRASH = 90; // velocidad (unidades/s) con la que el cohete llega al suelo al estrellarse

export class Ascent {
  // dr: dirección de avance (horizontal) del lanzamiento, en coordenadas de la escena
  constructor(sim, pilot, flight, dr = [1, 0, 0]) {
    this.sim = sim; this.pilot = pilot; this.flight = flight; this.dr = dr;
    this.fs = new FlightSimulator(flight.stats, { stages: flight.stages, phases: [{ type: 'orbit' }] });
    // La orientación la da el cohete en 3D; las ráfagas de viento, de momento, no
    const m = this.fs.model; m.updateOrientation = st => { st.localOrientation = this.att; st.angularVelocity = 0; }; m.applyWind = () => {};
    const P = n => pilot.P(n); this.burnIds = flight.burn.map(l => l.map(P));
    this.drops = flight.stages.length - 1; // separaciones que sueltan una etapa de vuelo; la última abre la cofia
    this.on = true; this.launched = false; this.att = -Math.PI / 2; this.burn = 0; this.flow = [0, 0, 0]; this.event = null; this.fall = false;
    this.track = []; // ruta recorrida, en las coordenadas del planeta de Last Loop (km, y hacia abajo)
  }
  get st() { return this.fs.state; }
  // Hacia dónde pide la guía que apunte el cohete, en coordenadas de la escena (vector unitario), o null si no pide nada:
  // antes del despegue, tras el resultado, en caída o cuando toca planear hasta la órbita
  guide() {
    const st = this.st, D = this.dr;
    if (!this.on || !st.launched || st.result || this.fall || st.cutEngineCue && !st.engineOn) return null;
    const g = st.guidanceAngle, c = Math.cos(g); return [c * D[0], -Math.sin(g), c * D[2]];
  }
  // Adónde va el cohete si apaga el motor ahora. Vuela una copia del estado con el modelo de vuelo y las reglas de
  // Last Loop (que atrapan la órbita al pasar de 170 km rápido y casi en horizontal), no solo la parábola.
  // Devuelve los puntos (km, coordenadas del planeta) y cómo acaba: caida, orbita, escape o null si no se sabe.
  predict() {
    const st = this.st, m = this.fs.model, pc = this.fs.phaseController, F = FLIGHT_WORLD;
    if (!st.launched || !this.on) return { points: [], end: null };
    if (st.orbitAchieved) return { points: [], end: 'orbita' };
    if (this.fall || st.result) { const r = m.predictPath(st); return { points: r.points, end: r.impact ? 'caida' : null }; }
    const s = structuredClone(st), pts = [{ ...s.position }], H = .25; let end = null;
    for (let i = 0; i < 2400 && !end; i++) {
      m.step(s, H, { engineOn: false }); pc.update(s, H, F);
      if (i % 4 === 3) pts.push({ ...s.position });
      if (s.result === 'success') end = 'orbita';
      else if (s.failure === 'escaped') end = 'escape';
      else if (s.failure === 'crashed' || !s.launched || s.altitude <= 0) end = 'caida';
      else if (s.result) end = s.verticalVelocity < 0 ? 'caida' : null;
      if (s.result) break;
    }
    pts.push({ ...s.position }); return { points: pts, end };
  }
  // Inclinar hacia la dirección de avance con la tecla D (derecha en pantalla)
  input(inp) { return { ...inp, y: -inp.y }; }
  // Motores que empujan ahora (los de la etapa de vuelo que arde)
  burning() { return this.burnIds[Math.min(this.st.stage, this.burnIds.length - 1)]; }
  // Un paso de la simulación de piezas. Devuelve true si el cohete puede girar.
  step(dt, b) {
    const s = this.sim, st = this.st, p = this.pilot, D = this.dr, m = this.fs.model;
    const n = qrot(b, 0, 0, 1), up = n[1], fwd = n[0] * D[0] + n[2] * D[2];
    this.att = -Math.atan2(up, fwd);
    // Empuje: el que dan los motores que siguen enteros, y solo la parte que apunta dentro del plano del lanzamiento
    const k = p.power(this.burning()) * Math.min(1, Math.hypot(up, fwd)), thr = p.alive ? p.thr : 0;
    if (this.fall) this.ballistic(dt);
    else this.fs.update(dt * 1000, { engineOn: thr > .01 && k > .05, throttle: thr * k });
    this.burn = st.engineOn ? thr : 0;
    if (!st.launched) {
      if (this.launched) { this.launched = false; s.env = { ...s.env, ground: true }; } // posado de nuevo
      b.held = true; b.wx = b.wy = b.wz = 0; b.vx = b.vy = b.vz = 0; return false;
    }
    if (!this.launched) { // suelta las abrazaderas: desde aquí el suelo se aleja y no hay gravedad en el marco del cohete
      this.launched = true; this.event = 'despegue'; s.env = { ...s.env, ground: false };
      for (const B of s.bodies) B.held = false;
    }
    if (st.result === 'failure' && !this.fall) { if (st.failure === 'crashed') return this.crash(b); if (!this.failed) { this.failed = true; this.event = 'fallo'; this.fall = st.failure !== 'escaped'; } }
    if (st.result === 'success' && !this.orbit) { this.orbit = true; this.event = 'orbita'; }
    const T = this.track, q = st.position; if (!T.length || st.time - T.t >= .5) { T.push({ x: q.x, y: q.y }); T.t = st.time; }
    b.vx = b.vy = b.vz = 0; b.sleep = 0;
    // Lo que no es el cohete se queda atrás: no le empujan sus motores y el aire lo frena más
    const V = st.speed, h = st.horizontalVelocity, v = st.verticalVelocity, dir = V > 1e-4 ? [h * D[0] / V, v / V, h * D[2] / V] : [0, 0, 0];
    const aT = st.throttle > 0 ? m.getStageThrust(st) * st.throttle / Math.max(m.getCurrentMass(st), 1) : 0, aD = DEBRIS_DRAG * m.dragCoefficient * st.atmosphereDensity * V * V;
    const f = Math.min(150, V * KM); this.flow = dir.map(x => -x * f); this.accel = aT;
    for (const B of s.bodies) {
      if (B === b) continue; const d = aD / (1 + Math.sqrt(B.sh.length) * .05);
      B.vx -= (n[0] * aT + dir[0] * d) * KM * dt; B.vy -= (n[1] * aT + dir[1] * d) * KM * dt; B.vz -= (n[2] * aT + dir[2] * d) * KM * dt; B.sleep = 0; s.cap(B);
    }
    // Al caer deprisa por la atmósfera la piel se calienta y se rompe (la reentrada de la simulación)
    s.entry = st.reentryHeat > .05 ? st.reentryHeat * 1.2 : 0; if (s.entry) s.env.flow = this.flow.map(x => x / (f || 1));
    return p.alive;
  }
  // Tras un fallo que no es choque (sin combustible, por ejemplo) el cohete sigue cayendo hasta el suelo
  ballistic(dt) {
    const st = this.st, m = this.fs.model; st.time += dt;
    const g = m.getEffectiveGravity(st.horizontalVelocity), dr = m.getDrag(st.horizontalVelocity, st.verticalVelocity, st.atmosphereDensity);
    st.engineOn = false; st.throttle = 0; st.horizontalVelocity -= dr.x * dt; st.verticalVelocity -= (g + dr.y) * dt;
    st.downrange += st.horizontalVelocity * dt; st.altitude = Math.max(0, st.altitude + st.verticalVelocity * dt);
    st.atmosphereDensity = Math.min(1, Math.max(0, 1 - st.altitude / 110)); m.updateReentryHeat(st, dt); m.syncDerivedState(st);
    if (st.altitude <= 0) { st.failure = 'crashed'; this.fall = false; }
  }
  // Choque contra el suelo: se vuelve al marco del suelo y la simulación de piezas hace el resto
  crash(b) {
    const s = this.sim, st = this.st, D = this.dr; this.on = false; this.event = 'choque'; s.entry = 0;
    s.env = { ...s.env, ground: true, flow: [0, 0, -1] };
    let low = 1e9; for (const i of b.sh) low = Math.min(low, s.w[i * 3 + 1]); if (low < .2) b.py += .2 - low;
    let v = [st.horizontalVelocity * D[0] * KM, Math.min(st.verticalVelocity, -.2) * KM, st.horizontalVelocity * D[2] * KM]; const l = Math.hypot(...v);
    if (l > MAX_CRASH) v = v.map(x => x * MAX_CRASH / l);
    for (const B of s.bodies) { B.vx += v[0]; B.vy += v[1]; B.vz += v[2]; B.held = false; B.sleep = 0; }
    this.pilot.thr = 0; return false;
  }
  // Separación: suelta las piezas en 3D y, si es una etapa de vuelo, también en el modelo de vuelo
  separate() {
    const st = this.st, m = this.fs.model, p = this.pilot, drop = p.stage < this.drops;
    if (!st.launched || this.fall) return null;
    if (drop && !st.result && !m.canSeparate(st)) return null;
    const at = p.separate(); if (at && drop && !st.result) m.separateStage(st);
    return at;
  }
}
