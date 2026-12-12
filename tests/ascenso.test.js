// Ascenso a órbita (src/ascent.js): el modelo de vuelo de Last Loop mueve el cohete y la simulación de piezas
// se ocupa de lo que se ve. Un piloto que sigue la guía con los mandos 3D llega a la órbita sin perder piezas;
// uno que apaga el motor demasiado pronto se estrella y el cohete se rompe.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildVehicle, VEH } from '../src/vehicles.js';
import { Sim } from '../src/sim.js';
import { Pilot } from '../src/pilot.js';
import { Ascent } from '../src/ascent.js';
import FlightPredictor from '../src/flight/FlightPredictor.js';

const N = 1500, h = Math.SQRT1_2, DT = 1 / 50;
const rockets = Object.entries(VEH).filter(([, v]) => v.rocket);

// Monta el cohete en la plataforma y lo pilota: steer da los mandos y el empuje en cada paso
function fly(key, steer, maxT = 200) {
  let seed = 99; const rnd = Math.random; Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  try {
    const V = VEH[key], built = buildVehicle(key, N), sim = new Sim(built, () => {});
    sim.reset({ qx: -h, qw: h, py: V.lift }, { ground: true, flow: [0, 0, -1] });
    const pilot = new Pilot(sim, V.pilot), asc = pilot.ascent = new Ascent(sim, pilot, V.pilot.flight); let inp = { p: 0, r: 0, y: 0 };
    sim.ctrl = dt => pilot.step(dt, inp);
    const log = { events: [], separated: 0, brokenBeforeSep: 0 };
    for (let t = 0; t < maxT; t += DT) {
      const st = asc.st; inp = steer(st, t, pilot);
      if (st.separationCue && asc.separate()) log.separated++;
      if (!log.separated) log.brokenBeforeSep = sim.broken;
      sim.step(DT);
      if (asc.event) { log.events.push(asc.event); asc.event = null; }
      if (st.result === 'success' || !asc.on) { if (!log.end) log.end = t; if (t - log.end > 1) break; }
    }
    return { sim, pilot, asc, st: asc.st, log };
  } finally { Math.random = rnd; }
}
// El piloto de Last Loop: sigue la guía, suelta el motor cuando toca
const guided = st => ({ p: 0, r: 0, y: Math.max(-1, Math.min(1, st.guidanceError * 4)), thr: st.cutEngineCue ? 0 : 1 });
const withThrottle = f => (st, t, pilot) => { const c = f(st, t); pilot.thr = c.thr; return c; };

for (const [key, V] of rockets) {
  const fl = V.pilot.flight;

  test(`${V.name}: sus datos de vuelo llegan a la órbita con el piloto perfecto de Last Loop`, () => {
    assert.ok(fl, 'el cohete no tiene datos de vuelo');
    assert.equal(fl.burn.length, fl.stages.length, 'cada etapa de vuelo necesita sus motores');
    const names = buildVehicle(key, N).parts.map(p => p.name);
    for (const n of fl.burn.flat()) assert.ok(names.includes(n), `no existe el motor ${n}`);
    const r = FlightPredictor.predict(fl.stats, { stages: fl.stages, phases: [{ type: 'orbit' }] });
    assert.ok(r.success, r.reason);
  });

  test(`${V.name}: siguiendo la guía con los mandos 3D llega a la órbita sin perder piezas`, () => {
    const { st, pilot, log } = fly(key, withThrottle(guided));
    assert.equal(st.result, 'success', st.reason);
    assert.deepEqual(log.events.slice(0, 2), ['despegue', 'orbita']);
    assert.equal(log.brokenBeforeSep, 0, 'se rompe antes de separar la primera etapa');
    assert.ok(log.separated >= 1, 'no separa ninguna etapa');
    assert.ok(pilot.alive, 'se pierde el control');
    const ref = FlightPredictor.predict(fl.stats, { stages: fl.stages, phases: [{ type: 'orbit' }] });
    assert.ok(Math.abs(st.time - ref.time) / ref.time < .05, `tarda ${st.time.toFixed(1)} s y el piloto perfecto ${ref.time.toFixed(1)} s`);
  });
}

test('Falcon 9: con el motor apagado pronto cae, se estrella y se rompe', () => {
  const { st, sim, asc, log } = fly('falcon9', withThrottle((s, t) => ({ ...guided(s), thr: t < 12 ? 1 : 0 })));
  assert.equal(st.failure, 'crashed', `termina en ${st.failure}`);
  assert.ok(log.events.includes('choque'), 'no hay choque');
  assert.equal(asc.on, false, 'el ascenso sigue activo tras el choque');
  assert.ok(sim.broken > sim.nb * .05, `solo se rompen ${sim.broken} de ${sim.nb} enlaces`);
});

test('Falcon 9: inclinarlo fuera del plano del lanzamiento le quita empuje', () => {
  // W/S lo inclinan de lado: el modelo de vuelo solo recibe la parte del empuje que apunta hacia la órbita
  const { asc } = fly('falcon9', withThrottle((s, t) => ({ p: t > 3 && t < 5 ? -1 : 0, r: 0, y: 0, thr: 1 })), 8);
  assert.ok(asc.st.throttle < .95 && asc.st.throttle > .2, `empuje ${asc.st.throttle.toFixed(2)} con el cohete de lado`);
});
