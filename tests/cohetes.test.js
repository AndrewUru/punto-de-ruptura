// Cada cohete descrito en src/vehicles.js se construye, aguanta en la plataforma, despega entero
// y suelta en cada paso de separación exactamente las piezas de ese paso.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildVehicle, VEH } from '../src/vehicles.js';
import { Sim, qrot } from '../src/sim.js';
import { Pilot } from '../src/pilot.js';

const N = 1500, idle = { p: 0, r: 0, y: 0 }, h = Math.SQRT1_2;
const rockets = Object.entries(VEH).filter(([, v]) => v.rocket);

for (const [key, V] of rockets) {
  test(`${V.name}: se construye con las piezas pedidas y nombres únicos`, () => {
    const b = buildVehicle(key, N), names = b.parts.map(p => p.name);
    assert.ok(Math.abs(b.sh.length / N - 1) < .1, `${b.sh.length} fragmentos para ${N}`);
    assert.equal(new Set(names).size, names.length, 'dos piezas con el mismo nombre');
    const spec = V.pilot;
    for (const p of [spec.seat[0], ...spec.ctl, ...spec.stages.flatMap(s => s.parts)]) assert.ok(names.includes(p), `falta la pieza ${p}`);
  });

  test(`${V.name}: aguanta en la plataforma, despega entero y separa sus etapas`, () => {
    let seed = 99; const rnd = Math.random; Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    try {
      const built = buildVehicle(key, N), names = built.parts.map(p => p.name), spec = V.pilot;
      const sim = new Sim(built, () => {}); sim.reset({ qx: -h, qw: h, py: V.lift }, { ground: true, flow: [0, 0, -1] });
      let low = Infinity; for (let i = 0; i < sim.n; i++) low = Math.min(low, sim.w[i * 3 + 1]);
      assert.ok(low >= 0 && low < .4, `el punto más bajo queda a ${low.toFixed(2)} del suelo`);
      const pilot = new Pilot(sim, spec); sim.ctrl = dt => pilot.step(dt, idle);
      for (let i = 0; i < 100; i++) sim.step(1 / 50);
      assert.equal(sim.broken, 0, 'se rompe estando quieto');

      pilot.thr = 1; const y0 = pilot.b.py;
      for (let i = 0; i < 150; i++) sim.step(1 / 50);
      assert.ok(pilot.b.py - y0 > 15, 'no despega');
      assert.ok(qrot(pilot.b, 0, 0, 1)[1] > .99, 'se inclina sin tocar los mandos');
      assert.equal(sim.broken, 0, 'pierde piezas al despegar');

      for (const st of spec.stages) {
        const F = pilot.F; assert.ok(pilot.separate(), `no se ejecuta "${st.label}"`);
        for (let i = 0; i < 10; i++) sim.step(1 / 50);
        const ids = new Set(st.parts.map(p => names.indexOf(p)));
        const left = [...pilot.b.sh].filter(i => ids.has(sim.part[i]) && (!st.shell || sim.S[i].flat)).length;
        assert.equal(left, 0, `tras "${st.label}" siguen unidas ${left} piezas que debían soltarse`);
        assert.ok(pilot.alive, `tras "${st.label}" se pierde el control`);
        assert.ok(pilot.F <= F, `"${st.label}" no puede aumentar el empuje`);
      }
      assert.ok(pilot.F > 0, 'al abrir la cofia la carga se queda sin la etapa superior');
    } finally { Math.random = rnd; }
  });
}
