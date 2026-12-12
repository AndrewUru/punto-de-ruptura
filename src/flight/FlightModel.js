// Copiado sin cambios de Last Loop (src/game/systems/FlightModel.js).
import { FLIGHT_PHASES, getPhaseLabel } from "./FlightPhaseController.js";
import { buildStages } from "./Staging.js";

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function degToRad(degrees) {
  return (degrees * Math.PI) / 180;
}

function angleDifference(target, current) {
  let delta = target - current;

  while (delta > Math.PI) {
    delta -= Math.PI * 2;
  }
  while (delta < -Math.PI) {
    delta += Math.PI * 2;
  }

  return delta;
}

export const FLIGHT_WORLD = {
  planetRadius: 260,
  atmosphereHeight: 110,
  orbitMinAltitude: 170,
  targetOrbitAltitude: 220,
  earthEscapeAltitude: 430,
  // Lateral speed at which the rocket stops falling. Gravity fades out as the
  // rocket approaches it, so "go sideways fast enough" is the whole orbit rule.
  orbitTargetHorizontalSpeed: 6,
  orbitSpeedRatio: 0.96,
  // Flight path must be within this many degrees of level to lock the orbit.
  orbitMaxPathAngle: 15,
  orbitLockDuration: 1.5,
  guidanceStartAltitude: 2,
  guidanceAltitude: 190,
  guidanceGain: 0.3,
  guidanceGravityFloor: 0.05,
  turnProfileAltitude: 150,
  turnProfileEndPitch: 10,
  missionTimeout: 600,
  // Raising the orbit: how close to the target altitude (km) and how still
  // (km/s of climb) the rocket must be to lock it.
  raiseTolerance: 15,
  raiseMaxClimb: 0.4,
  // The pilot only has to push towards the high orbit and let go: the engine
  // can rest once the rocket closes in at raiseCruise (km/s), until it slows
  // below raiseCruiseMin or overshoots raiseCruiseMax. Within raiseCapture
  // (km), with the engine off, the thrusters brake it (km/s2) onto the orbit.
  raiseCruise: 3,
  raiseCruiseMin: 2.3,
  raiseCruiseMax: 5,
  raiseCapture: 45,
  raiseThrusters: 0.3,
  // Seconds the engines run against the hold-down clamps before liftoff.
  // Letting go of the thrust on the pad starts the count again.
  holdDownTime: 0.7,
  gravity: 0.196,
  fuelBurnScale: 1.1,
  fuelMassFactor: 0.16,
  // Degrees per second while a steer key is held. The rocket holds its
  // heading as soon as the key is released.
  baseTurnRate: 34,
  turnResponse: 7,
  dragBase: 0.006,
  dragWidthPenalty: 0.0025,
  safeLandingSpeed: 0.46,
  safeLandingHorizontalSpeed: 0.26,
  safeLandingAngle: 16,
  outOfFuelGraceTime: 1.5,
  // A fall counts as a reentry once the rocket has climbed at least this high.
  reentryMinPeak: 40,
  // Speed (km/s) at which falling through thick air reaches full heating.
  reentryHeatSpeed: 2.2,
};

export const FLIGHT_TARGETS = {
  altitude: FLIGHT_WORLD.targetOrbitAltitude,
  orbitalVelocity: FLIGHT_WORLD.orbitTargetHorizontalSpeed,
};

export default class FlightModel {
  // options.wind: strength of the gusts that push the nose around in the
  // atmosphere (radians per second at sea level); windPhase varies them.
  // options.stages: the rocket's stage list (see Staging.js).
  // options.phases: the mission, in order; the first is always reaching orbit.
  //   { type: "orbit" } | { type: "raise", altitude } | { type: "escape", speed }
  constructor(stats, options = {}) {
    this.stats = stats;
    this.wind = options.wind || 0;
    this.windPhase = options.windPhase || 0;
    const { stages, payloadDry, fuelMassFactor } = buildStages(stats, options.stages);
    this.stages = stages;
    this.payloadDry = payloadDry;
    this.fuelMassFactor = fuelMassFactor;
    this.phases = options.phases && options.phases.length ? options.phases : [{ type: "orbit" }];
    this.turnRate = degToRad(
      FLIGHT_WORLD.baseTurnRate * (1 + (stats.controlAuthority || 0) * 2),
    );
    this.dragCoefficient =
      (FLIGHT_WORLD.dragBase +
        Math.max(0, (stats.width || 1) - 1) * FLIGHT_WORLD.dragWidthPenalty) *
      (1 - clamp(stats.dragReduction || 0, 0, 0.5));
    this.maxPitchUp = degToRad(-170);
    this.maxPitchDown = degToRad(30);
    // In orbit the nose may point down too, to stop a climb.
    this.maxPitchDownInOrbit = degToRad(120);
  }

  createInitialState() {
    const state = {
      downrange: 0,
      altitude: 0,
      horizontalVelocity: 0,
      verticalVelocity: 0,
      position: { x: 0, y: -FLIGHT_WORLD.planetRadius },
      velocity: { x: 0, y: 0 },
      radius: FLIGHT_WORLD.planetRadius,
      speed: 0,
      // Fuel in the burning stage; the others keep theirs in stageFuel.
      fuelRemaining: this.stages[0].fuel,
      stage: 0,
      stageCount: this.stages.length,
      stageFuel: this.stages.map((stage) => stage.fuel),
      stageCapacity: this.stages[0].fuel,
      totalFuel: this.stats.fuel,
      separationCue: false,
      separations: 0,
      lastSeparation: null,
      missionPhase: 0,
      missionPhases: this.phases,
      phaseCoast: false,
      time: 0,
      localOrientation: -Math.PI / 2,
      orientation: -Math.PI / 2,
      angularVelocity: 0,
      throttle: 0,
      steerInput: 0,
      guidanceAngle: -Math.PI / 2,
      guidanceError: 0,
      insertionStarted: false,
      engineOn: false,
      ignitionTime: 0,
      windGust: 0,
      launched: false,
      result: null,
      failure: null,
      reason: "",
      phaseId: FLIGHT_PHASES.PAD,
      phase: getPhaseLabel(FLIGHT_PHASES.PAD),
      atmosphereDensity: 1,
      apoapsis: 0,
      orbitWindow: false,
      cutEngineCue: false,
      pathAngle: 90,
      orbitHoldTime: 0,
      orbitAchieved: false,
      outOfFuelTime: 0,
      currentG: 1,
      peakAltitude: 0,
      reentryHeat: 0,
    };

    this.syncDerivedState(state);
    return state;
  }

  // Payload plus every stage still attached, with the fuel left in each.
  getCurrentMass(state) {
    let mass = this.payloadDry;
    for (let index = state.stage; index < this.stages.length; index += 1) {
      const fuel = index === state.stage ? state.fuelRemaining : state.stageFuel[index];
      mass += this.stages[index].dry + fuel * this.fuelMassFactor;
    }
    return mass;
  }

  getStageThrust(state) {
    return this.stages[state.stage].thrust;
  }

  getCurrentTwr(state) {
    const mass = Math.max(this.getCurrentMass(state), 1);
    return this.getStageThrust(state) / mass / FLIGHT_WORLD.gravity;
  }

  canSeparate(state) {
    return state.stage < this.stages.length - 1;
  }

  // Drops the burning stage (with whatever fuel it still holds) and makes the
  // next one the burning stage. Returns the index of the dropped stage.
  separateStage(state) {
    if (!state.launched || state.result || !this.canSeparate(state)) {
      return -1;
    }
    const dropped = state.stage;
    state.stageFuel[dropped] = 0;
    state.stage += 1;
    state.fuelRemaining = state.stageFuel[state.stage];
    state.stageCapacity = this.stages[state.stage].fuel;
    state.separations += 1;
    state.lastSeparation = { stage: dropped, time: state.time };
    this.syncStageState(state);
    return dropped;
  }

  syncStageState(state) {
    state.stageFuel[state.stage] = state.fuelRemaining;
    let total = 0;
    for (let index = state.stage; index < this.stages.length; index += 1) {
      total += state.stageFuel[index];
    }
    state.totalFuel = total;
    state.separationCue = this.canSeparate(state) && state.fuelRemaining <= 0.01;
  }

  getEffectiveGravity(horizontalVelocity) {
    const ratio = horizontalVelocity / FLIGHT_WORLD.orbitTargetHorizontalSpeed;
    return FLIGHT_WORLD.gravity * Math.max(0, 1 - ratio * ratio);
  }

  estimateCoastApoapsis(state) {
    if (state.verticalVelocity <= 0) {
      return state.altitude;
    }

    const gravity = this.getEffectiveGravity(state.horizontalVelocity);
    if (gravity <= 0.001) {
      return FLIGHT_WORLD.earthEscapeAltitude;
    }

    return Math.min(
      FLIGHT_WORLD.earthEscapeAltitude,
      state.altitude + (state.verticalVelocity * state.verticalVelocity) / (2 * gravity),
    );
  }

  // Heading the HUD arrow asks the pilot to hold, as a local orientation
  // (-90 deg is straight up, 0 deg is level flight towards orbit).
  // Picks the climb rate that would coast up to the guidance altitude and
  // tilts the thrust so only the vertical share needed for it goes up;
  // everything else becomes orbital speed. A pitch cap that drops with
  // altitude keeps the turn gradual instead of "straight up, then sideways".
  getGuidanceTarget(state) {
    const world = FLIGHT_WORLD;

    if (!state.launched || state.altitude < world.guidanceStartAltitude) {
      return degToRad(-90);
    }
    if (state.missionPhase > 0) {
      return this.getPhaseGuidance(state);
    }

    const altitudeError = world.guidanceAltitude - state.altitude;
    const gravity = Math.max(this.getEffectiveGravity(state.horizontalVelocity), 0);
    const desiredClimb =
      altitudeError >= 0
        ? Math.sqrt((gravity + world.guidanceGravityFloor) * altitudeError)
        : Math.max(-0.3, altitudeError / 20);
    const mass = Math.max(this.getCurrentMass(state), 1);
    const stage = state.fuelRemaining <= 0.01 && this.canSeparate(state) ? state.stage + 1 : state.stage;
    const thrustAcceleration = Math.max(this.stages[stage].thrust / mass, 0.01);
    const verticalNeed =
      gravity + (desiredClimb - state.verticalVelocity) * world.guidanceGain;
    const turnProgress = clamp(state.altitude / world.turnProfileAltitude, 0, 1);
    const pitchCap = degToRad(90 - (90 - world.turnProfileEndPitch) * Math.pow(turnProgress, 0.75));
    const pitch = Math.min(
      Math.asin(clamp(verticalNeed / thrustAcceleration, -0.5, 1)),
      pitchCap,
    );
    return -pitch;
  }

  // After orbit: steer the thrust towards the velocity change the phase needs.
  // raise: head for the target altitude, keeping orbital speed; the thrusters
  // do the stopping. escape: speed up prograde. When nothing is needed the
  // pilot is told to coast (phaseCoast). The burn starts and ends at different
  // speeds, so the instruction never flickers.
  getPhaseGuidance(state) {
    const phase = this.phases[state.missionPhase];
    const orbitSpeed = FLIGHT_WORLD.orbitTargetHorizontalSpeed;
    const lateral = Math.abs(state.horizontalVelocity);
    let ex = Math.max(0, orbitSpeed * 1.01 - lateral);
    let ey = 0;
    if (phase.type === "raise") {
      if (state.phaseCoast && lateral >= orbitSpeed * 0.985) ex = 0;
      const distance = phase.altitude - state.altitude;
      if (Math.abs(distance) > FLIGHT_WORLD.raiseCapture) {
        const towards = Math.sign(distance);
        const closing = state.verticalVelocity * towards;
        const { raiseCruise, raiseCruiseMin, raiseCruiseMax } = FLIGHT_WORLD;
        if (closing < (state.phaseCoast ? raiseCruiseMin : raiseCruise) || closing > raiseCruiseMax) {
          ey = (raiseCruise * 1.15 - closing) * towards;
        }
      }
    } else if (phase.type === "escape") {
      ex = Math.max(0, phase.speed * 1.02 - Math.abs(state.horizontalVelocity));
    }
    state.phaseCoast = Math.hypot(ex, ey) < 0.05;
    if (state.phaseCoast) {
      return 0;
    }
    // Rockets always fly towards +x (the guidance turns them right), so 0 is
    // prograde, -90 deg straight up and +90 deg straight down.
    return Math.atan2(-ey, ex);
  }

  updateGuidance(state, dt) {
    const target = this.getGuidanceTarget(state);
    state.guidanceAngle +=
      angleDifference(target, state.guidanceAngle) * Math.min(1, dt * 2.5);
    state.guidanceError = angleDifference(state.guidanceAngle, state.localOrientation);
  }

  updateOrientation(state, dt) {
    const targetRate = state.steerInput * this.turnRate;
    state.angularVelocity +=
      (targetRate - state.angularVelocity) *
      Math.min(1, dt * FLIGHT_WORLD.turnResponse);
    const maxPitchDown = state.missionPhase > 0 ? this.maxPitchDownInOrbit : this.maxPitchDown;
    state.localOrientation = clamp(
      state.localOrientation + state.angularVelocity * dt,
      this.maxPitchUp,
      maxPitchDown,
    );

    if (
      (state.localOrientation === this.maxPitchUp && state.angularVelocity < 0) ||
      (state.localOrientation === maxPitchDown && state.angularVelocity > 0)
    ) {
      state.angularVelocity = 0;
    }
  }

  // Gusts turn the rocket while the air is thick; the pilot steers against them.
  applyWind(state, dt) {
    if (this.wind <= 0) {
      return;
    }
    const time = state.time + this.windPhase;
    state.windGust =
      this.wind * state.atmosphereDensity * (Math.sin(time * 0.9) + 0.6 * Math.sin(time * 2.3 + 1.3));
    state.localOrientation = clamp(
      state.localOrientation + state.windGust * dt,
      this.maxPitchUp,
      this.maxPitchDown,
    );
  }

  buildWorldPose(altitude, downrange, localOrientation, horizontalVelocity, verticalVelocity) {
    const radius = FLIGHT_WORLD.planetRadius + Math.max(altitude, 0);
    const arcAngle = downrange / Math.max(radius, FLIGHT_WORLD.planetRadius);
    const radialUnit = {
      x: Math.sin(arcAngle),
      y: -Math.cos(arcAngle),
    };
    const tangentUnit = {
      x: Math.cos(arcAngle),
      y: Math.sin(arcAngle),
    };

    return {
      radius,
      arcAngle,
      position: {
        x: radialUnit.x * radius,
        y: radialUnit.y * radius,
      },
      velocity: {
        x: tangentUnit.x * horizontalVelocity + radialUnit.x * verticalVelocity,
        y: tangentUnit.y * horizontalVelocity + radialUnit.y * verticalVelocity,
      },
      orientation: localOrientation + arcAngle,
    };
  }

  syncDerivedState(state) {
    this.syncStageState(state);
    const pose = this.buildWorldPose(
      state.altitude,
      state.downrange,
      state.localOrientation,
      state.horizontalVelocity,
      state.verticalVelocity,
    );

    state.position = pose.position;
    state.velocity = pose.velocity;
    state.orientation = pose.orientation;
    state.arcAngle = pose.arcAngle;
    state.radius = pose.radius;
    state.speed = Math.hypot(state.horizontalVelocity, state.verticalVelocity);
    state.apoapsis = this.estimateCoastApoapsis(state);
    return state;
  }

  step(state, dt, controls = {}) {
    if (state.orbitAchieved) {
      state.time += dt;
      return this.updateStableOrbit(state, dt);
    }

    if (state.result) {
      return state;
    }

    state.time += dt;
    if (controls.separate) {
      this.separateStage(state);
    }
    state.engineOn = Boolean(controls.engineOn) && state.fuelRemaining > 0.01;
    state.throttle = state.engineOn ? clamp(controls.throttle ?? 1, 0, 1) : 0;
    state.steerInput = state.launched ? clamp(controls.steer ?? 0, -1, 1) : 0;

    if (!state.launched) {
      state.ignitionTime = state.throttle > 0 ? state.ignitionTime + dt : 0;
      if (
        state.ignitionTime >= FLIGHT_WORLD.holdDownTime &&
        this.getCurrentTwr(state) * state.throttle > 1
      ) {
        state.launched = true;
      }
    }

    state.atmosphereDensity = clamp(1 - state.altitude / FLIGHT_WORLD.atmosphereHeight, 0, 1);
    this.updateGuidance(state, dt);

    if (!state.launched) {
      state.currentG = 1;
      return this.syncDerivedState(state);
    }

    this.updateOrientation(state, dt);
    this.applyWind(state, dt);

    const throttle = state.throttle;
    if (throttle > 0) {
      state.fuelRemaining = Math.max(0, state.fuelRemaining - this.stages[state.stage].burnRate * throttle * dt);
    }

    const mass = Math.max(this.getCurrentMass(state), 1);
    const thrustAcceleration = throttle > 0 ? (this.getStageThrust(state) * throttle) / mass : 0;
    const thrust = {
      x: Math.cos(state.localOrientation) * thrustAcceleration,
      y: -Math.sin(state.localOrientation) * thrustAcceleration,
    };
    const drag = this.getDrag(state.horizontalVelocity, state.verticalVelocity, state.atmosphereDensity);
    const gravity = this.getEffectiveGravity(state.horizontalVelocity);

    state.horizontalVelocity += (thrust.x - drag.x) * dt;
    state.verticalVelocity += (thrust.y - gravity - drag.y) * dt;
    this.applyRaiseThrusters(state, dt);
    state.downrange += state.horizontalVelocity * dt;
    state.altitude = Math.max(0, state.altitude + state.verticalVelocity * dt);
    state.atmosphereDensity = clamp(1 - state.altitude / FLIGHT_WORLD.atmosphereHeight, 0, 1);
    state.currentG = clamp(
      Math.hypot(thrust.x - drag.x, thrust.y - drag.y) / FLIGHT_WORLD.gravity,
      0,
      9.9,
    );
    state.peakAltitude = Math.max(state.peakAltitude, state.altitude);
    this.updateReentryHeat(state, dt);

    return this.syncDerivedState(state);
  }

  // Near the high orbit, with the engine off and orbital speed, small thrusters
  // settle the rocket on it.
  applyRaiseThrusters(state, dt) {
    const world = FLIGHT_WORLD;
    const phase = this.phases[state.missionPhase];
    if (phase.type !== "raise" || state.throttle > 0) return;
    if (Math.abs(state.horizontalVelocity) < world.orbitTargetHorizontalSpeed * world.orbitSpeedRatio) return;
    const distance = phase.altitude - state.altitude;
    if (Math.abs(distance) > world.raiseCapture) return;
    const wanted =
      Math.sign(distance) * Math.min(world.raiseCruise, Math.sqrt(2 * world.raiseThrusters * Math.abs(distance)));
    const change = world.raiseThrusters * dt;
    state.verticalVelocity += clamp(wanted - state.verticalVelocity, -change, change);
  }

  // 0..1 glow of the air compressed in front of a rocket falling fast through
  // the atmosphere. It builds up and cools down smoothly rather than flicker.
  updateReentryHeat(state, dt) {
    const world = FLIGHT_WORLD;
    const speed = Math.hypot(state.horizontalVelocity, state.verticalVelocity);
    const falling = state.verticalVelocity < -0.1 && state.peakAltitude >= world.reentryMinPeak;
    // Heating peaks in the upper-middle atmosphere: thin air at the top,
    // and by the bottom drag has already slowed the rocket.
    const air = Math.sin(Math.PI * clamp(state.atmosphereDensity, 0, 1) ** 0.7);
    const target = falling
      ? clamp((speed - 0.5) / (world.reentryHeatSpeed - 0.5), 0, 1) * clamp(air * 1.4, 0, 1)
      : 0;
    const rate = target > state.reentryHeat ? 1.6 : 0.9;
    state.reentryHeat += (target - state.reentryHeat) * Math.min(1, dt * rate);
  }

  getDrag(horizontalVelocity, verticalVelocity, atmosphereDensity) {
    const speed = Math.hypot(horizontalVelocity, verticalVelocity);
    if (speed <= 0) {
      return { x: 0, y: 0 };
    }

    const strength = speed * speed * this.dragCoefficient * atmosphereDensity;
    return {
      x: (horizontalVelocity / speed) * strength,
      y: (verticalVelocity / speed) * strength,
    };
  }

  // After the orbit locks the vehicle glides onto the target orbit so the
  // camera can pull back for the victory shot.
  updateStableOrbit(state, dt) {
    if (state.escaping) {
      // Bound for the Moon: keep going, out and away from the planet.
      state.engineOn = false;
      state.throttle = 0;
      state.verticalVelocity += (1.2 - state.verticalVelocity) * Math.min(1, dt);
      state.altitude += state.verticalVelocity * dt;
      state.downrange += state.horizontalVelocity * dt;
      state.angularVelocity = 0;
      state.currentG = 0;
      state.atmosphereDensity = 0;
      return this.syncDerivedState(state);
    }
    const targetAltitude = state.finalOrbitAltitude ?? FLIGHT_WORLD.targetOrbitAltitude;
    const targetVelocity = FLIGHT_TARGETS.orbitalVelocity * Math.sign(state.horizontalVelocity || 1);

    state.engineOn = false;
    state.throttle = 0;
    state.altitude += (targetAltitude - state.altitude) * Math.min(1, dt * 0.8);
    state.horizontalVelocity += (targetVelocity - state.horizontalVelocity) * Math.min(1, dt * 0.8);
    state.verticalVelocity *= Math.max(0, 1 - dt * 2.4);
    state.downrange += state.horizontalVelocity * dt;
    const prograde = state.horizontalVelocity >= 0 ? 0 : -Math.PI;
    state.localOrientation += angleDifference(prograde, state.localOrientation) * Math.min(1, dt * 1.4);
    state.angularVelocity = 0;
    state.currentG = 0;
    state.atmosphereDensity = 0;

    return this.syncDerivedState(state);
  }

  predictStableOrbit(state) {
    const radius = FLIGHT_WORLD.planetRadius + (state.finalOrbitAltitude ?? FLIGHT_WORLD.targetOrbitAltitude);
    const points = [];
    const count = 192;

    for (let index = 0; index <= count; index += 1) {
      const angle = (Math.PI * 2 * index) / count;
      points.push({ x: Math.sin(angle) * radius, y: -Math.cos(angle) * radius });
    }

    return { points, completeOrbit: true, impact: false };
  }

  // Where the rocket goes if the engine is cut right now.
  predictPath(state) {
    if (!state.launched) {
      return { points: [], completeOrbit: false, impact: false };
    }

    if (state.orbitAchieved) {
      return this.predictStableOrbit(state);
    }

    const step = 0.5;
    const steps = 720;
    const predicted = {
      altitude: state.altitude,
      downrange: state.downrange,
      horizontalVelocity: state.horizontalVelocity,
      verticalVelocity: state.verticalVelocity,
    };
    const points = [];
    let impact = false;

    for (let index = 0; index < steps; index += 1) {
      const density = clamp(1 - predicted.altitude / FLIGHT_WORLD.atmosphereHeight, 0, 1);
      const drag = this.getDrag(predicted.horizontalVelocity, predicted.verticalVelocity, density);
      const gravity = this.getEffectiveGravity(predicted.horizontalVelocity);

      predicted.horizontalVelocity -= drag.x * step;
      predicted.verticalVelocity -= (gravity + drag.y) * step;
      predicted.downrange += predicted.horizontalVelocity * step;
      predicted.altitude += predicted.verticalVelocity * step;

      if (index % 4 === 0) {
        const radius = FLIGHT_WORLD.planetRadius + Math.max(predicted.altitude, 0);
        const arcAngle = predicted.downrange / radius;
        points.push({ x: Math.sin(arcAngle) * radius, y: -Math.cos(arcAngle) * radius });
      }

      if (predicted.altitude <= 0) {
        impact = true;
        break;
      }
      if (
        predicted.altitude >= FLIGHT_WORLD.earthEscapeAltitude ||
        Math.abs(predicted.downrange - state.downrange) >
          Math.PI * 2 * (FLIGHT_WORLD.planetRadius + predicted.altitude)
      ) {
        break;
      }
    }

    return { points, completeOrbit: false, impact };
  }
}
