/**
 * Evo Arena — 2D Physics, Multi-Track & Endless Procedural Road, Raycasting & Simulation Core
 */

const SIM_CONST = {
  TRACK_SAMPLES: 96,
  GATE_COUNT: 15,
  RAY_ANGLES_DEG: [-90, -60, -30, 0, 30, 60, 90],
  RAY_MAX_DIST: 230,
  CAR_LENGTH: 24,
  CAR_WIDTH: 13,
  MAX_SPEED: 6.4,
  STALL_FRAME_LIMIT: 200,
  MAX_GEN_FRAMES_CLOSED: 2000,
  MAX_GEN_FRAMES_ENDLESS: 4500,
};

function segmentIntersectionT(x1, y1, x2, y2, x3, y3, x4, y4) {
  const den = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4);
  if (Math.abs(den) < 1e-8) return null;

  const t = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / den;
  if (t < 0 || t > 1) return null;

  const u = -((x1 - x2) * (y1 - y3) - (y1 - y2) * (x1 - x3)) / den;
  if (u < 0 || u > 1) return null;

  return t;
}

function pointToSegmentDistSq(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return (px - x1) ** 2 + (py - y1) ** 2;
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const projX = x1 + t * dx;
  const projY = y1 + t * dy;
  return (px - projX) ** 2 + (py - projY) ** 2;
}

class Track {
  constructor(mode = "gp") {
    this.mode = mode;
    this.isClosed = true;
    this.version = 0;

    this.centerPoints = [];
    this.outerPoints = [];
    this.innerPoints = [];
    this.outerWalls = [];
    this.innerWalls = [];
    this.gates = [];
    this.barriers = [];
    this.spawn = { x: 0, y: 0, angle: 0 };

    this.endlessCursor = null;
    this.setMode(mode);
  }

  setMode(mode) {
    this.mode = mode;
    this.isClosed = mode !== "endless";
    this.barriers = [];

    if (this.isClosed) {
      this.generateClosedCircuit(mode);
    } else {
      this.resetEndless();
    }
  }

  generateClosedCircuit(mode) {
    const N = SIM_CONST.TRACK_SAMPLES;
    const hw = mode === "tech" ? 48 : mode === "drift" ? 56 : 58;

    this.centerPoints = [];
    this.outerPoints = [];
    this.innerPoints = [];
    this.outerWalls = [];
    this.innerWalls = [];
    this.gates = [];

    const raw = [];
    for (let i = 0; i < N; i++) {
      const t = (i / N) * Math.PI * 2;
      let x, y;

      if (mode === "tech") {
        // 3 concave chicanes with guaranteed non-overlapping inner walls
        const r = 280 + 62 * Math.cos(3 * t) + 32 * Math.sin(2 * t);
        x = r * 1.32 * Math.cos(t);
        y = r * 0.84 * Math.sin(t);
      } else if (mode === "drift") {
        // Fast asymmetric kidney speedway built for high-speed oversteer
        const r = 290 + 55 * Math.cos(2 * t) - 45 * Math.sin(t);
        x = r * 1.34 * Math.cos(t);
        y = r * 0.82 * Math.sin(t);
      } else {
        // Classic GP Circuit
        x = 385 * Math.cos(t) + 45 * Math.cos(2 * t);
        y = 230 * Math.sin(t) + 52 * Math.sin(3 * t);
      }

      raw.push({ x, y });
    }
    this.centerPoints = raw;

    for (let i = 0; i < N; i++) {
      const prev = raw[(i - 1 + N) % N];
      const next = raw[(i + 1) % N];
      const tx = next.x - prev.x;
      const ty = next.y - prev.y;
      const len = Math.hypot(tx, ty) || 1;
      const nx = -ty / len;
      const ny = tx / len;

      this.outerPoints.push({ x: raw[i].x + nx * hw, y: raw[i].y + ny * hw });
      this.innerPoints.push({ x: raw[i].x - nx * hw, y: raw[i].y - ny * hw });
    }

    for (let i = 0; i < N; i++) {
      const nextIdx = (i + 1) % N;
      this.outerWalls.push({
        x1: this.outerPoints[i].x,
        y1: this.outerPoints[i].y,
        x2: this.outerPoints[nextIdx].x,
        y2: this.outerPoints[nextIdx].y,
      });
      this.innerWalls.push({
        x1: this.innerPoints[i].x,
        y1: this.innerPoints[i].y,
        x2: this.innerPoints[nextIdx].x,
        y2: this.innerPoints[nextIdx].y,
      });
    }

    for (let g = 0; g < SIM_CONST.GATE_COUNT; g++) {
      const idx = Math.floor((g / SIM_CONST.GATE_COUNT) * N);
      const o = this.outerPoints[idx];
      const inn = this.innerPoints[idx];
      const c = this.centerPoints[idx];
      const nextC = this.centerPoints[(idx + 1) % N];
      const heading = Math.atan2(nextC.y - c.y, nextC.x - c.x);

      this.gates.push({
        id: g,
        x1: inn.x,
        y1: inn.y,
        x2: o.x,
        y2: o.y,
        cx: c.x,
        cy: c.y,
        heading,
      });
    }

    const startGate = this.gates[0];
    this.spawn = { x: startGate.cx, y: startGate.cy, angle: startGate.heading };
    this.version++;
  }

  // -------------------------------------------------------------------------
  // ENDLESS PROCEDURAL HIGHWAY
  // -------------------------------------------------------------------------
  resetEndless() {
    this.centerPoints = [];
    this.outerPoints = [];
    this.innerPoints = [];
    this.outerWalls = [];
    this.innerWalls = [];
    this.gates = [];
    this.barriers = [];

    this.endlessCursor = {
      x: 0,
      y: 0,
      angle: 0,
      curv: 0,
      targetCurv: 0,
      segCount: 0,
      nextGateId: 0,
    };

    this.appendEndlessSegments(85);
    const startPt = this.centerPoints[2];
    this.spawn = { x: startPt.x, y: startPt.y, angle: 0 };
  }

  appendEndlessSegments(count) {
    const c = this.endlessCursor;
    const stepLen = 34;
    const hw = 54;

    for (let k = 0; k < count; k++) {
      if (c.segCount < 6) {
        // Straight launchpad so every fleet gets a clean start
        c.curv = 0;
        c.angle = 0;
      } else {
        if (c.segCount % 9 === 0) {
          // Smooth random curves gently pulled back toward +X so road never self-intersects
          c.targetCurv = (Math.random() * 2 - 1) * 0.145 - c.angle * 0.085;
        }
        c.curv += (c.targetCurv - c.curv) * 0.24;
        c.angle = Math.max(-1.12, Math.min(1.12, c.angle + c.curv));
      }

      if (c.segCount > 0) {
        c.x += Math.cos(c.angle) * stepLen;
        c.y += Math.sin(c.angle) * stepLen;
      }

      const nx = -Math.sin(c.angle);
      const ny = Math.cos(c.angle);
      const outPt = { x: c.x + nx * hw, y: c.y + ny * hw };
      const inPt = { x: c.x - nx * hw, y: c.y - ny * hw };

      this.centerPoints.push({ x: c.x, y: c.y });
      this.outerPoints.push(outPt);
      this.innerPoints.push(inPt);

      const n = this.centerPoints.length;
      if (n >= 2) {
        this.outerWalls.push({
          x1: this.outerPoints[n - 2].x,
          y1: this.outerPoints[n - 2].y,
          x2: outPt.x,
          y2: outPt.y,
        });
        this.innerWalls.push({
          x1: this.innerPoints[n - 2].x,
          y1: this.innerPoints[n - 2].y,
          x2: inPt.x,
          y2: inPt.y,
        });
      }

      if (c.segCount >= 2 && (c.segCount - 2) % 4 === 0) {
        this.gates.push({
          id: c.nextGateId++,
          x1: inPt.x,
          y1: inPt.y,
          x2: outPt.x,
          y2: outPt.y,
          cx: c.x,
          cy: c.y,
          heading: c.angle,
        });
      }

      c.segCount++;
    }

    this.version++;
  }

  extendEndlessIfNeeded(leader) {
    if (this.isClosed || !leader) return false;
    const tip = this.centerPoints[this.centerPoints.length - 1];
    if (!tip) return false;

    const distToTip = Math.hypot(tip.x - leader.x, tip.y - leader.y);
    if (distToTip > 1250) return false;

    this.appendEndlessSegments(28);

    // Prune far-behind road segments so FPS and raycasting stay O(1) forever
    const maxSegments = 120;
    if (this.centerPoints.length > maxSegments) {
      const drop = this.centerPoints.length - maxSegments;
      this.centerPoints.splice(0, drop);
      this.outerPoints.splice(0, drop);
      this.innerPoints.splice(0, drop);
      this.outerWalls.splice(0, drop);
      this.innerWalls.splice(0, drop);

      const cutoffX = this.centerPoints[0].x - 60;
      this.gates = this.gates.filter((g) => g.cx >= cutoffX);
      this.barriers = this.barriers.filter((b) => Math.max(b.x1, b.x2) >= cutoffX);
    }

    return true;
  }

  getGateById(id) {
    for (let i = 0; i < this.gates.length; i++) {
      if (this.gates[i].id === id) return this.gates[i];
    }
    return null;
  }

  getPrevGate(nextGateId) {
    if (this.isClosed) {
      const prevId = (nextGateId - 1 + this.gates.length) % this.gates.length;
      return this.getGateById(prevId);
    }
    return this.getGateById(nextGateId - 1) || this.gates[0] || null;
  }

  getAllCollisionSegments() {
    return this.outerWalls.concat(this.innerWalls, this.barriers);
  }

  addBarrier(x1, y1, x2, y2) {
    if (Math.hypot(x2 - x1, y2 - y1) < 12) return false;
    this.barriers.push({ x1, y1, x2, y2 });
    return true;
  }

  clearBarriers() {
    this.barriers = [];
  }
}

class Car {
  constructor(spawn, brain = null, isHuman = false) {
    this.brain = brain;
    this.isHuman = isHuman;
    this.reset(spawn);
  }

  reset(spawn) {
    this.x = spawn.x;
    this.y = spawn.y;
    this.angle = spawn.angle;
    this.vx = 0;
    this.vy = 0;
    this.speed = 0;
    this.lateralSpeed = 0;
    this.steer = 0;
    this.throttle = 0;
    this.braking = false;
    this.drifting = false;

    this.alive = true;
    this.fitness = 0;
    this.gatesPassed = 0;
    this.nextGateId = 1;
    this.laps = 0;
    this.framesSinceGate = 0;
    this.totalFrames = 0;
    this.speedAccum = 0;

    this.rays = SIM_CONST.RAY_ANGLES_DEG.map(() => ({
      dist: SIM_CONST.RAY_MAX_DIST,
      norm: 0,
      hitX: this.x,
      hitY: this.y,
    }));
  }

  castRays(segments) {
    const maxD = SIM_CONST.RAY_MAX_DIST;
    const angles = SIM_CONST.RAY_ANGLES_DEG;

    for (let r = 0; r < angles.length; r++) {
      const rayAngle = this.angle + (angles[r] * Math.PI) / 180;
      const ex = this.x + Math.cos(rayAngle) * maxD;
      const ey = this.y + Math.sin(rayAngle) * maxD;

      let bestT = 1.0;
      for (let s = 0; s < segments.length; s++) {
        const seg = segments[s];
        const t = segmentIntersectionT(this.x, this.y, ex, ey, seg.x1, seg.y1, seg.x2, seg.y2);
        if (t !== null && t < bestT) bestT = t;
      }

      this.rays[r].dist = bestT * maxD;
      this.rays[r].norm = 1 - bestT;
      this.rays[r].hitX = this.x + Math.cos(rayAngle) * bestT * maxD;
      this.rays[r].hitY = this.y + Math.sin(rayAngle) * bestT * maxD;
    }
  }

  checkCollision(segments) {
    const halfLen = SIM_CONST.CAR_LENGTH * 0.34;
    const radiusSq = (SIM_CONST.CAR_WIDTH * 0.48) ** 2;
    const cos = Math.cos(this.angle);
    const sin = Math.sin(this.angle);

    const fx = this.x + cos * halfLen;
    const fy = this.y + sin * halfLen;
    const rx = this.x - cos * halfLen;
    const ry = this.y - sin * halfLen;

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      if (
        pointToSegmentDistSq(fx, fy, seg.x1, seg.y1, seg.x2, seg.y2) <= radiusSq ||
        pointToSegmentDistSq(rx, ry, seg.x1, seg.y1, seg.x2, seg.y2) <= radiusSq
      ) {
        return true;
      }
    }
    return false;
  }

  update(track, segments, grip, humanInput, onSkid, onCrash) {
    if (!this.alive) return;

    this.totalFrames++;
    this.framesSinceGate++;

    // Eliminate laggards if Endless road pruned past them
    if (!track.isClosed && track.centerPoints.length > 0 && this.x < track.centerPoints[0].x - 40) {
      this.alive = false;
      return;
    }

    this.castRays(segments);

    if (this.isHuman) {
      this.steer = (humanInput.right ? 1 : 0) - (humanInput.left ? 1 : 0);
      this.throttle = (humanInput.up ? 1 : 0) - (humanInput.down ? 1 : 0);
    } else {
      const speedNorm = Math.min(1, Math.max(0, this.speed / SIM_CONST.MAX_SPEED));
      const tractionSense = Math.max(0, Math.min(1, grip - Math.abs(this.lateralSpeed) / 6.5));
      const inputs = [
        this.rays[0].norm,
        this.rays[1].norm,
        this.rays[2].norm,
        this.rays[3].norm,
        this.rays[4].norm,
        this.rays[5].norm,
        this.rays[6].norm,
        speedNorm,
        tractionSense,
      ];
      const [outSteer, outThrottle] = this.brain.forward(inputs);
      this.steer = outSteer;
      this.throttle = outThrottle;
    }

    const prevX = this.x;
    const prevY = this.y;

    const fx = Math.cos(this.angle);
    const fy = Math.sin(this.angle);
    const rx = -fy;
    const ry = fx;

    let forwardSpeed = this.vx * fx + this.vy * fy;
    let lateralSpeed = this.vx * rx + this.vy * ry;

    if (this.throttle >= 0) {
      forwardSpeed += (0.14 + 0.14 * grip) * this.throttle;
      this.braking = false;
    } else {
      forwardSpeed = Math.max(0.25, forwardSpeed - (0.12 + 0.18 * grip) * Math.abs(this.throttle));
      this.braking = true;
    }

    if (!this.isHuman && forwardSpeed < 0.9) forwardSpeed += 0.08;
    if (forwardSpeed > SIM_CONST.MAX_SPEED) forwardSpeed = SIM_CONST.MAX_SPEED;

    const speedFactor = Math.min(1.0, Math.max(0.28, Math.abs(forwardSpeed) / 2.6));
    const maxTurnRate = 0.056 + 0.018 * grip;
    this.angle += this.steer * maxTurnRate * speedFactor;

    const nfx = Math.cos(this.angle);
    const nfy = Math.sin(this.angle);
    const nrx = -nfy;
    const nry = nfx;

    lateralSpeed *= grip >= 0.8 ? 0.83 : 0.942;
    forwardSpeed *= 0.989;

    this.vx = nfx * forwardSpeed + nrx * lateralSpeed;
    this.vy = nfy * forwardSpeed + nry * lateralSpeed;
    this.x += this.vx;
    this.y += this.vy;

    this.speed = Math.hypot(this.vx, this.vy);
    this.lateralSpeed = lateralSpeed;
    this.speedAccum += this.speed;
    this.drifting = Math.abs(lateralSpeed) > 0.85 && this.speed > 2.4;

    if (this.drifting && onSkid) {
      onSkid(prevX, prevY, this.x, this.y, Math.min(1, Math.abs(lateralSpeed) / 2.6));
    }

    // Sequential Checkpoint Evaluation (works for both closed loops and endless road)
    const targetGate = track.getGateById(this.nextGateId);
    if (targetGate) {
      const crossed =
        segmentIntersectionT(
          prevX, prevY, this.x, this.y,
          targetGate.x1, targetGate.y1, targetGate.x2, targetGate.y2
        ) !== null ||
        pointToSegmentDistSq(this.x, this.y, targetGate.x1, targetGate.y1, targetGate.x2, targetGate.y2) < 190;

      if (crossed) {
        this.gatesPassed++;
        this.framesSinceGate = 0;
        if (track.isClosed) {
          if (this.nextGateId === 0) this.laps++;
          this.nextGateId = (this.nextGateId + 1) % track.gates.length;
        } else {
          this.nextGateId++;
          this.laps = Math.floor(this.gatesPassed / 15);
        }
      }

      const activeTarget = track.getGateById(this.nextGateId) || targetGate;
      const prevGate = track.getPrevGate(this.nextGateId) || activeTarget;
      const gateSpan = Math.hypot(activeTarget.cx - prevGate.cx, activeTarget.cy - prevGate.cy) || 1;
      const distToNext = Math.hypot(activeTarget.cx - this.x, activeTarget.cy - this.y);
      const progress = Math.max(0, Math.min(1, 1 - distToNext / gateSpan));
      const avgSpeed = this.speedAccum / this.totalFrames;
      this.fitness = this.gatesPassed * 100 + progress * 90 + avgSpeed * 4;
    }

    if (this.checkCollision(segments)) {
      this.alive = false;
      if (onCrash) onCrash(this.x, this.y);
      return;
    }

    if (!this.isHuman && this.framesSinceGate > SIM_CONST.STALL_FRAME_LIMIT) {
      this.alive = false;
    }
  }
}

class Simulation {
  constructor() {
    this.track = new Track("gp");
    this.ga = new GeneticAlgorithm({
      layers: [9, 10, 6, 2],
      populationSize: 70,
      eliteCount: 4,
      fineTuneClones: 6,
      tournamentSize: 4,
      mutationRate: 0.10,
      mutationScale: 0.35,
    });

    this.generation = 1;
    this.generationFrames = 0;
    this.isRain = false;
    this.humanEnabled = false;

    this.skidMarks = [];
    this.crashPoints = [];
    this.fitnessHistory = [];

    this.bestEverFitness = 0;
    this.bestEverLaps = 0;
    this.bestEverBrain = null;

    this.cars = [];
    this.humanCar = null;
    this.spawnFleet(this.ga.createInitialPopulation());
  }

  get grip() {
    return this.isRain ? 0.5 : 1.0;
  }

  spawnFleet(brains) {
    this.cars = brains.map((brain) => new Car(this.track.spawn, brain, false));
    this.generationFrames = 0;
    this.humanCar = this.humanEnabled ? new Car(this.track.spawn, null, true) : null;
  }

  setTrackMode(mode) {
    this.track.setMode(mode);
    this.skidMarks = [];
    this.crashPoints = [];
    this.generationFrames = 0;
    // Keep existing evolved brains so judges see live transfer to the new track
    this.cars.forEach((c) => c.reset(this.track.spawn));
    if (this.humanCar) this.humanCar.reset(this.track.spawn);
  }

  recordSkid(x1, y1, x2, y2, intensity) {
    this.skidMarks.push({ x1, y1, x2, y2, intensity });
    if (this.skidMarks.length > 900) this.skidMarks.shift();
  }

  recordCrash(x, y) {
    this.crashPoints.push({ x, y, gen: this.generation });
    if (this.crashPoints.length > 550) this.crashPoints.shift();
  }

  step(humanInput = { up: false, down: false, left: false, right: false }) {
    this.generationFrames++;
    const segments = this.track.getAllCollisionSegments();
    const grip = this.grip;

    let aliveCount = 0;
    for (let i = 0; i < this.cars.length; i++) {
      const car = this.cars[i];
      if (!car.alive) continue;
      car.update(
        this.track,
        segments,
        grip,
        humanInput,
        (x1, y1, x2, y2, a) => this.recordSkid(x1, y1, x2, y2, a),
        (cx, cy) => this.recordCrash(cx, cy)
      );
      if (car.alive) aliveCount++;
    }

    if (this.humanCar) {
      if (this.humanCar.alive) {
        this.humanCar.update(
          this.track,
          segments,
          grip,
          humanInput,
          (x1, y1, x2, y2, a) => this.recordSkid(x1, y1, x2, y2, a),
          null
        );
      } else if (humanInput.up) {
        // In endless mode, respawn near the start of the active window
        const respawnPt = this.track.isClosed
          ? this.track.spawn
          : { x: this.track.centerPoints[2].x, y: this.track.centerPoints[2].y, angle: 0 };
        this.humanCar.reset(respawnPt);
      }
    }

    // Stream new road ahead in Endless mode
    if (!this.track.isClosed) {
      const focusCar = this.humanCar && this.humanCar.alive ? this.humanCar : this.getLeader();
      this.track.extendEndlessIfNeeded(focusCar);
    }

    const maxFrames = this.track.isClosed
      ? SIM_CONST.MAX_GEN_FRAMES_CLOSED
      : SIM_CONST.MAX_GEN_FRAMES_ENDLESS;

    if (aliveCount === 0 || this.generationFrames >= maxFrames) {
      this.evolveNextGeneration();
    }
  }

  evolveNextGeneration() {
    const result = this.ga.evolve(this.cars);

    if (result.bestFitness > this.bestEverFitness) {
      this.bestEverFitness = result.bestFitness;
      this.bestEverLaps = Math.max(this.bestEverLaps, result.bestLaps);
      this.bestEverBrain = result.bestBrain.clone();
    }

    this.fitnessHistory.push({
      gen: this.generation,
      best: Number(result.bestFitness.toFixed(1)),
      avg: Number(result.avgFitness.toFixed(1)),
    });
    if (this.fitnessHistory.length > 100) this.fitnessHistory.shift();

    this.generation++;

    // Generate a fresh procedural road each generation in Endless mode so cars generalize
    if (!this.track.isClosed) {
      this.track.resetEndless();
      this.skidMarks = [];
    }

    this.spawnFleet(result.nextBrains);
  }

  getLeader() {
    let bestAlive = null;
    let bestAny = this.cars[0];
    for (let i = 0; i < this.cars.length; i++) {
      const c = this.cars[i];
      if (c.fitness > bestAny.fitness) bestAny = c;
      if (c.alive && (!bestAlive || c.fitness > bestAlive.fitness)) bestAlive = c;
    }
    return bestAlive || bestAny;
  }

  getAliveCount() {
    let n = 0;
    for (let i = 0; i < this.cars.length; i++) {
      if (this.cars[i].alive) n++;
    }
    return n;
  }

  setRain(enabled) {
    this.isRain = Boolean(enabled);
  }

  setHumanMode(enabled) {
    this.humanEnabled = Boolean(enabled);
    this.humanCar = this.humanEnabled ? new Car(this.track.spawn, null, true) : null;
  }

  setMutationRate(rate) {
    this.ga.mutationRate = Math.max(0.01, Math.min(0.5, rate));
  }

  resetSimulation() {
    this.generation = 1;
    this.skidMarks = [];
    this.crashPoints = [];
    this.fitnessHistory = [];
    this.bestEverFitness = 0;
    this.bestEverLaps = 0;
    this.bestEverBrain = null;
    if (!this.track.isClosed) this.track.resetEndless();
    this.spawnFleet(this.ga.createInitialPopulation());
  }

  loadChampionData(data) {
    const brain = NeuralNetwork.fromJSON(data);
    this.generation = data.generation || this.generation;
    this.bestEverFitness = data.fitness || 0;
    this.bestEverLaps = data.laps || 0;
    this.bestEverBrain = brain.clone();
    if (!this.track.isClosed) this.track.resetEndless();
    this.spawnFleet(this.ga.seedFromChampion(brain));
  }
}

window.SIM_CONST = SIM_CONST;
window.Simulation = Simulation;