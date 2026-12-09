/**
 * Evo Arena — Rendering, Dynamic 3D Track Builder, Infinite Endless Camera & Live HUD
 */

(function () {
  const sim = new Simulation();

  const viewport = document.getElementById("viewport");
  const canvas2d = document.getElementById("canvas-2d");
  const ctx2d = canvas2d.getContext("2d");
  const container3d = document.getElementById("container-3d");

  const brainCanvas = document.getElementById("canvas-brain");
  const brainCtx = brainCanvas.getContext("2d");
  const chartCanvas = document.getElementById("canvas-chart");
  const chartCtx = chartCanvas.getContext("2d");

  const statGen = document.getElementById("stat-gen");
  const statAlive = document.getElementById("stat-alive");
  const statFitness = document.getElementById("stat-fitness");
  const statLaps = document.getElementById("stat-laps");
  const statSpeed = document.getElementById("stat-speed");
  const fpsBadge = document.getElementById("fps-badge");
  const speedBadge = document.getElementById("speed-badge");
  const trackBadge = document.getElementById("track-badge");
  const barrierCountEl = document.getElementById("barrier-count");
  const chipMode = document.getElementById("chip-mode");
  const chipRain = document.getElementById("chip-rain");
  const chipHuman = document.getElementById("chip-human");
  const statusToast = document.getElementById("status-toast");

  const state = {
    viewMode: typeof THREE !== "undefined" ? "3d" : "2d",
    cameraMode: "god",
    simSpeed: 1,
    paused: false,
    showHeatmap: true,
    showRays: true,
    draggingBarrier: false,
    dragStart: null,
    dragCurrent: null,
    viewportTransform: { scale: 1, offsetX: 0, offsetY: 0 },
  };

  const humanInput = { up: false, down: false, left: false, right: false };

  window.addEventListener("keydown", (e) => {
    if (document.activeElement && document.activeElement.tagName === "INPUT") return;
    const k = e.key.toLowerCase();
    if (k === "w" || k === "arrowup") { humanInput.up = true; if (sim.humanEnabled) e.preventDefault(); }
    if (k === "s" || k === "arrowdown") { humanInput.down = true; if (sim.humanEnabled) e.preventDefault(); }
    if (k === "a" || k === "arrowleft") { humanInput.left = true; if (sim.humanEnabled) e.preventDefault(); }
    if (k === "d" || k === "arrowright") { humanInput.right = true; if (sim.humanEnabled) e.preventDefault(); }
  });

  window.addEventListener("keyup", (e) => {
    const k = e.key.toLowerCase();
    if (k === "w" || k === "arrowup") humanInput.up = false;
    if (k === "s" || k === "arrowdown") humanInput.down = false;
    if (k === "a" || k === "arrowleft") humanInput.left = false;
    if (k === "d" || k === "arrowright") humanInput.right = false;
  });

  function setToast(msg, isError = false) {
    statusToast.textContent = msg;
    statusToast.style.color = isError ? "#fca5a5" : "#22d3ee";
  }

  // =========================================================================
  // 2D CANVAS RENDERER
  // =========================================================================
  function resize2D() {
    const rect = viewport.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas2d.width = Math.max(1, Math.floor(rect.width * dpr));
    canvas2d.height = Math.max(1, Math.floor(rect.height * dpr));
    ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function compute2DTransform(rect, leader) {
    if (sim.track.isClosed) {
      const scale = Math.min(rect.width / 1080, rect.height / 740) * 0.94;
      return { scale, offsetX: rect.width / 2, offsetY: rect.height / 2 };
    }
    // In Endless mode, follow the leader with generous forward sightline
    const focus = sim.humanEnabled && sim.humanCar && sim.humanCar.alive ? sim.humanCar : leader;
    const fx = focus ? focus.x : 0;
    const fy = focus ? focus.y : 0;
    const scale = 0.72;
    return {
      scale,
      offsetX: rect.width * 0.28 - fx * scale,
      offsetY: rect.height * 0.5 - fy * scale,
    };
  }

  function screenToWorld2D(clientX, clientY) {
    const rect = viewport.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const { scale, offsetX, offsetY } = state.viewportTransform;
    return {
      x: (sx - offsetX) / scale,
      y: (sy - offsetY) / scale,
    };
  }

  function render2D(leader) {
    const rect = viewport.getBoundingClientRect();
    const w = rect.width;
    const h = rect.height;
    state.viewportTransform = compute2DTransform(rect, leader);
    const { scale, offsetX, offsetY } = state.viewportTransform;

    ctx2d.clearRect(0, 0, w, h);
    ctx2d.fillStyle = sim.isRain ? "#08101a" : "#07090d";
    ctx2d.fillRect(0, 0, w, h);

    ctx2d.strokeStyle = "rgba(36, 44, 59, 0.25)";
    ctx2d.lineWidth = 1;
    const step = 42;
    ctx2d.beginPath();
    for (let x = 0; x < w; x += step) { ctx2d.moveTo(x, 0); ctx2d.lineTo(x, h); }
    for (let y = 0; y < h; y += step) { ctx2d.moveTo(0, y); ctx2d.lineTo(w, y); }
    ctx2d.stroke();

    ctx2d.save();
    ctx2d.translate(offsetX, offsetY);
    ctx2d.scale(scale, scale);

    // Track Asphalt
    ctx2d.beginPath();
    if (sim.track.isClosed) {
      sim.track.outerPoints.forEach((p, i) => (i === 0 ? ctx2d.moveTo(p.x, p.y) : ctx2d.lineTo(p.x, p.y)));
      ctx2d.closePath();
      sim.track.innerPoints.forEach((p, i) => (i === 0 ? ctx2d.moveTo(p.x, p.y) : ctx2d.lineTo(p.x, p.y)));
      ctx2d.closePath();
      ctx2d.fillStyle = sim.isRain ? "#14202e" : "#181d26";
      ctx2d.fill("evenodd");
    } else if (sim.track.outerPoints.length > 1) {
      sim.track.outerPoints.forEach((p, i) => (i === 0 ? ctx2d.moveTo(p.x, p.y) : ctx2d.lineTo(p.x, p.y)));
      for (let i = sim.track.innerPoints.length - 1; i >= 0; i--) {
        ctx2d.lineTo(sim.track.innerPoints[i].x, sim.track.innerPoints[i].y);
      }
      ctx2d.closePath();
      ctx2d.fillStyle = sim.isRain ? "#14202e" : "#181d26";
      ctx2d.fill();
    }

    // Centerline
    ctx2d.beginPath();
    sim.track.centerPoints.forEach((p, i) => (i === 0 ? ctx2d.moveTo(p.x, p.y) : ctx2d.lineTo(p.x, p.y)));
    if (sim.track.isClosed) ctx2d.closePath();
    ctx2d.strokeStyle = "rgba(139, 151, 173, 0.16)";
    ctx2d.setLineDash([10, 12]);
    ctx2d.lineWidth = 2;
    ctx2d.stroke();
    ctx2d.setLineDash([]);

    // Checkpoint Gates
    sim.track.gates.forEach((g) => {
      ctx2d.beginPath();
      ctx2d.moveTo(g.x1, g.y1);
      ctx2d.lineTo(g.x2, g.y2);
      ctx2d.strokeStyle = g.id === 0 ? "#22d3ee" : "rgba(34, 211, 238, 0.15)";
      ctx2d.lineWidth = g.id === 0 ? 4 : 1.5;
      ctx2d.stroke();
    });

    // Skid Marks
    for (let i = 0; i < sim.skidMarks.length; i++) {
      const s = sim.skidMarks[i];
      ctx2d.beginPath();
      ctx2d.moveTo(s.x1, s.y1);
      ctx2d.lineTo(s.x2, s.y2);
      ctx2d.strokeStyle = `rgba(5, 7, 10, ${0.22 + s.intensity * 0.4})`;
      ctx2d.lineWidth = 5;
      ctx2d.stroke();
    }

    // Crash Heatmap
    if (state.showHeatmap) {
      for (let i = 0; i < sim.crashPoints.length; i++) {
        const pt = sim.crashPoints[i];
        ctx2d.beginPath();
        ctx2d.arc(pt.x, pt.y, 6, 0, Math.PI * 2);
        ctx2d.fillStyle = "rgba(239, 68, 68, 0.14)";
        ctx2d.fill();
      }
    }

    // Outer & Inner Walls
    ctx2d.lineWidth = 3.5;
    ctx2d.strokeStyle = "#3b82f6";
    ctx2d.beginPath();
    sim.track.outerPoints.forEach((p, i) => (i === 0 ? ctx2d.moveTo(p.x, p.y) : ctx2d.lineTo(p.x, p.y)));
    if (sim.track.isClosed) ctx2d.closePath();
    ctx2d.stroke();

    ctx2d.strokeStyle = "#60a5fa";
    ctx2d.beginPath();
    sim.track.innerPoints.forEach((p, i) => (i === 0 ? ctx2d.moveTo(p.x, p.y) : ctx2d.lineTo(p.x, p.y)));
    if (sim.track.isClosed) ctx2d.closePath();
    ctx2d.stroke();

    // Judge Barriers
    sim.track.barriers.forEach((b) => {
      ctx2d.beginPath();
      ctx2d.moveTo(b.x1, b.y1);
      ctx2d.lineTo(b.x2, b.y2);
      ctx2d.strokeStyle = "#f97316";
      ctx2d.lineWidth = 6;
      ctx2d.lineCap = "round";
      ctx2d.stroke();
    });

    if (state.draggingBarrier && state.dragStart && state.dragCurrent) {
      ctx2d.beginPath();
      ctx2d.moveTo(state.dragStart.x, state.dragStart.y);
      ctx2d.lineTo(state.dragCurrent.x, state.dragCurrent.y);
      ctx2d.strokeStyle = "rgba(249, 115, 22, 0.85)";
      ctx2d.setLineDash([6, 6]);
      ctx2d.lineWidth = 4;
      ctx2d.stroke();
      ctx2d.setLineDash([]);
    }

    if (leader && leader.alive) {
      drawPredictedTrajectory2D(leader);
      if (state.showRays) drawRays2D(leader);
    }

    for (let i = 0; i < sim.cars.length; i++) {
      if (sim.cars[i] !== leader) drawCar2D(sim.cars[i], false);
    }
    if (leader) drawCar2D(leader, true);
    if (sim.humanCar) drawCar2D(sim.humanCar, false);

    ctx2d.restore();
  }

  function drawPredictedTrajectory2D(car) {
    let px = car.x;
    let py = car.y;
    let pa = car.angle;
    const stepSpeed = Math.max(2.2, car.speed);

    ctx2d.beginPath();
    ctx2d.moveTo(px, py);
    for (let k = 0; k < 18; k++) {
      pa += car.steer * 0.045;
      px += Math.cos(pa) * stepSpeed * 2.1;
      py += Math.sin(pa) * stepSpeed * 2.1;
      ctx2d.lineTo(px, py);
    }
    ctx2d.strokeStyle = "rgba(34, 211, 238, 0.35)";
    ctx2d.lineWidth = 8;
    ctx2d.lineCap = "round";
    ctx2d.stroke();
  }

  function drawRays2D(car) {
    for (let r = 0; r < car.rays.length; r++) {
      const ray = car.rays[r];
      ctx2d.beginPath();
      ctx2d.moveTo(car.x, car.y);
      ctx2d.lineTo(ray.hitX, ray.hitY);
      const danger = ray.norm > 0.65;
      ctx2d.strokeStyle = danger
        ? `rgba(239, 68, 68, ${0.45 + ray.norm * 0.5})`
        : "rgba(34, 211, 238, 0.45)";
      ctx2d.lineWidth = danger ? 1.8 : 1.1;
      ctx2d.stroke();

      ctx2d.beginPath();
      ctx2d.arc(ray.hitX, ray.hitY, 3, 0, Math.PI * 2);
      ctx2d.fillStyle = danger ? "#ef4444" : "#22d3ee";
      ctx2d.fill();
    }
  }

  function drawCar2D(car, isLeader) {
    ctx2d.save();
    ctx2d.translate(car.x, car.y);
    ctx2d.rotate(car.angle);

    const L = SIM_CONST.CAR_LENGTH;
    const W = SIM_CONST.CAR_WIDTH;

    if (!car.alive) {
      ctx2d.globalAlpha = 0.16;
      ctx2d.fillStyle = "#64748b";
    } else if (car.isHuman) {
      ctx2d.fillStyle = "#10b981";
    } else if (isLeader) {
      ctx2d.shadowColor = "#22d3ee";
      ctx2d.shadowBlur = 12;
      ctx2d.fillStyle = "#22d3ee";
    } else {
      ctx2d.globalAlpha = 0.68;
      ctx2d.fillStyle = "#60a5fa";
    }

    ctx2d.fillRect(-L / 2, -W / 2, L, W);
    ctx2d.shadowBlur = 0;

    ctx2d.fillStyle = "#0b111c";
    ctx2d.fillRect(-L * 0.18, -W * 0.34, L * 0.42, W * 0.68);

    if (car.alive) {
      ctx2d.fillStyle = "#fef08a";
      ctx2d.fillRect(L / 2 - 2, -W / 2 + 1.5, 2.5, 3);
      ctx2d.fillRect(L / 2 - 2, W / 2 - 4.5, 2.5, 3);

      if (car.braking) {
        ctx2d.fillStyle = "#ef4444";
        ctx2d.fillRect(-L / 2 - 1, -W / 2 + 1.5, 3, 3.2);
        ctx2d.fillRect(-L / 2 - 1, W / 2 - 4.7, 3, 3.2);
      }
    }

    ctx2d.restore();
  }

  // =========================================================================
  // THREE.JS 3D STADIUM RENDERER
  // =========================================================================
  let threeReady = false;
  let scene, camera, renderer;
  let floorMesh, gridHelper;
  let trackGroup = null;
  let asphaltMat, rainPoints;
  let carMeshes = [];
  let humanMesh = null;
  let rayLineSegments = null;
  let barrierGroup = null;
  let previewBarrierMesh = null;
  let heatmapPoints = null;
  let syncedBarrierCount = -1;
  let syncedTrackVersion = -1;

  const smoothCamPos = new THREE.Vector3(0, 560, 450);
  const smoothCamLook = new THREE.Vector3(0, 0, 20);
  const raycaster = typeof THREE !== "undefined" ? new THREE.Raycaster() : null;
  const groundPlane = typeof THREE !== "undefined" ? new THREE.Plane(new THREE.Vector3(0, 1, 0), 0) : null;

  function buildTrackRibbonGeometry(innerPts, outerPts, yLevel, isClosed) {
    const count = innerPts.length;
    const positions = [];
    const indices = [];

    for (let i = 0; i < count; i++) {
      positions.push(innerPts[i].x, yLevel, innerPts[i].y);
      positions.push(outerPts[i].x, yLevel, outerPts[i].y);
    }

    const limit = isClosed ? count : count - 1;
    for (let i = 0; i < limit; i++) {
      const next = (i + 1) % count;
      const a = i * 2;
      const b = i * 2 + 1;
      const c = next * 2;
      const d = next * 2 + 1;
      indices.push(a, b, d, a, d, c);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  function buildWallStrip(points, height, colorHex, trimHex, isClosed) {
    const group = new THREE.Group();
    const count = points.length;
    const positions = [];
    const indices = [];
    const trimPts = [];

    for (let i = 0; i < count; i++) {
      const p = points[i];
      positions.push(p.x, 0, p.y);
      positions.push(p.x, height, p.y);
      trimPts.push(new THREE.Vector3(p.x, height + 0.3, p.y));
    }

    const limit = isClosed ? count : count - 1;
    for (let i = 0; i < limit; i++) {
      const next = (i + 1) % count;
      const a = i * 2;
      const b = i * 2 + 1;
      const c = next * 2;
      const d = next * 2 + 1;
      indices.push(a, b, d, a, d, c);
    }

    const wallGeo = new THREE.BufferGeometry();
    wallGeo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    wallGeo.setIndex(indices);
    wallGeo.computeVertexNormals();

    const wallMat = new THREE.MeshStandardMaterial({
      color: colorHex,
      roughness: 0.45,
      metalness: 0.35,
      side: THREE.DoubleSide,
    });
    group.add(new THREE.Mesh(wallGeo, wallMat));

    const trimGeo = new THREE.BufferGeometry().setFromPoints(trimPts);
    const trimMat = new THREE.LineBasicMaterial({ color: trimHex });
    group.add(isClosed ? new THREE.LineLoop(trimGeo, trimMat) : new THREE.Line(trimGeo, trimMat));

    return group;
  }

  function disposeGroup(group) {
    while (group.children.length > 0) {
      const obj = group.children.pop();
      obj.traverse((child) => {
        if (child.geometry) child.geometry.dispose();
        if (child.material && child.material !== asphaltMat) {
          if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
          else child.material.dispose();
        }
      });
    }
  }

  function rebuildTrack3D() {
    if (!threeReady) return;
    disposeGroup(trackGroup);

    const closed = sim.track.isClosed;
    const asphaltGeo = buildTrackRibbonGeometry(sim.track.innerPoints, sim.track.outerPoints, 0.25, closed);
    trackGroup.add(new THREE.Mesh(asphaltGeo, asphaltMat));

    trackGroup.add(buildWallStrip(sim.track.outerPoints, 13, 0x16243d, 0x3b82f6, closed));
    trackGroup.add(buildWallStrip(sim.track.innerPoints, 11, 0x1b2a44, 0x22d3ee, closed));

    // Start/Finish Portal Arch on Gate 0
    const g0 = sim.track.getGateById(0);
    if (g0) {
      const archLen = Math.hypot(g0.x2 - g0.x1, g0.y2 - g0.y1);
      const archAngle = Math.atan2(g0.y2 - g0.y1, g0.x2 - g0.x1);
      const archGroup = new THREE.Group();
      archGroup.position.set(g0.cx, 0, g0.cy);
      archGroup.rotation.y = -archAngle;

      const pillarMat = new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x083344 });
      const pLeft = new THREE.Mesh(new THREE.BoxGeometry(4, 34, 4), pillarMat);
      pLeft.position.set(-archLen / 2, 17, 0);
      const pRight = pLeft.clone();
      pRight.position.x = archLen / 2;
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(archLen + 4, 4, 4), pillarMat);
      topBar.position.set(0, 34, 0);
      archGroup.add(pLeft, pRight, topBar);
      trackGroup.add(archGroup);
    }

    syncedTrackVersion = sim.track.version;
    syncedBarrierCount = -1;
  }

  function createProceduralCarMesh(bodyColor) {
    const group = new THREE.Group();

    const bodyMat = new THREE.MeshStandardMaterial({
      color: bodyColor,
      roughness: 0.28,
      metalness: 0.55,
      transparent: true,
      opacity: 1,
    });

    const chassis = new THREE.Mesh(
      new THREE.BoxGeometry(SIM_CONST.CAR_LENGTH, 4.5, SIM_CONST.CAR_WIDTH),
      bodyMat
    );
    chassis.position.y = 3.2;
    group.add(chassis);

    const canopy = new THREE.Mesh(
      new THREE.BoxGeometry(SIM_CONST.CAR_LENGTH * 0.44, 3.2, SIM_CONST.CAR_WIDTH * 0.72),
      new THREE.MeshStandardMaterial({ color: 0x0b111c, roughness: 0.15, metalness: 0.8 })
    );
    canopy.position.set(-1.5, 6.4, 0);
    group.add(canopy);

    const wing = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 1.2, SIM_CONST.CAR_WIDTH * 1.06),
      bodyMat
    );
    wing.position.set(-SIM_CONST.CAR_LENGTH * 0.46, 6.8, 0);
    group.add(wing);

    const headMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    const headL = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.4, 2.8), headMat);
    headL.position.set(SIM_CONST.CAR_LENGTH * 0.5, 3.4, -3.5);
    const headR = headL.clone();
    headR.position.z = 3.5;
    group.add(headL, headR);

    const brakeMat = new THREE.MeshBasicMaterial({ color: 0x450a0a });
    const brakeBar = new THREE.Mesh(
      new THREE.BoxGeometry(1.0, 1.5, SIM_CONST.CAR_WIDTH * 0.8),
      brakeMat
    );
    brakeBar.position.set(-SIM_CONST.CAR_LENGTH * 0.51, 3.6, 0);
    group.add(brakeBar);

    group.userData = { bodyMat, brakeMat };
    return group;
  }

  function init3D() {
    if (typeof THREE === "undefined") {
      document.getElementById("btn-view-3d").disabled = true;
      setViewMode("2d");
      return;
    }

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x070a10);
    scene.fog = new THREE.FogExp2(0x070a10, 0.00055);

    const rect = viewport.getBoundingClientRect();
    camera = new THREE.PerspectiveCamera(50, Math.max(1, rect.width) / Math.max(1, rect.height), 1, 3800);
    camera.position.copy(smoothCamPos);
    camera.lookAt(smoothCamLook);

    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(rect.width, rect.height);
    container3d.innerHTML = "";
    container3d.appendChild(renderer.domElement);

    scene.add(new THREE.AmbientLight(0xb8c7e0, 0.72));
    const keyLight = new THREE.DirectionalLight(0xffffff, 0.95);
    keyLight.position.set(220, 480, 260);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x22d3ee, 0.45);
    rimLight.position.set(-340, 220, -260);
    scene.add(rimLight);

    floorMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(4200, 4200),
      new THREE.MeshStandardMaterial({ color: 0x090d14, roughness: 0.92 })
    );
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.y = -0.4;
    scene.add(floorMesh);

    gridHelper = new THREE.GridHelper(2400, 48, 0x1b2638, 0x111824);
    gridHelper.position.y = -0.2;
    scene.add(gridHelper);

    asphaltMat = new THREE.MeshStandardMaterial({
      color: 0x1b212c,
      roughness: 0.78,
      metalness: 0.12,
      side: THREE.DoubleSide,
    });

    trackGroup = new THREE.Group();
    scene.add(trackGroup);

    carMeshes = sim.cars.map(() => {
      const m = createProceduralCarMesh(0x3b82f6);
      scene.add(m);
      return m;
    });

    humanMesh = createProceduralCarMesh(0x10b981);
    humanMesh.visible = false;
    scene.add(humanMesh);

    const rayPositions = new Float32Array(SIM_CONST.RAY_ANGLES_DEG.length * 2 * 3);
    const rayColors = new Float32Array(SIM_CONST.RAY_ANGLES_DEG.length * 2 * 3);
    const rayGeo = new THREE.BufferGeometry();
    rayGeo.setAttribute("position", new THREE.BufferAttribute(rayPositions, 3));
    rayGeo.setAttribute("color", new THREE.BufferAttribute(rayColors, 3));
    rayLineSegments = new THREE.LineSegments(
      rayGeo,
      new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85 })
    );
    scene.add(rayLineSegments);

    barrierGroup = new THREE.Group();
    scene.add(barrierGroup);

    const heatPositions = new Float32Array(550 * 3);
    const heatGeo = new THREE.BufferGeometry();
    heatGeo.setAttribute("position", new THREE.BufferAttribute(heatPositions, 3));
    heatGeo.setDrawRange(0, 0);
    heatmapPoints = new THREE.Points(
      heatGeo,
      new THREE.PointsMaterial({ color: 0xef4444, size: 11, transparent: true, opacity: 0.45 })
    );
    scene.add(heatmapPoints);

    const rainCount = 700;
    const rainPos = new Float32Array(rainCount * 3);
    for (let i = 0; i < rainCount; i++) {
      rainPos[i * 3] = (Math.random() - 0.5) * 1200;
      rainPos[i * 3 + 1] = Math.random() * 240;
      rainPos[i * 3 + 2] = (Math.random() - 0.5) * 900;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute("position", new THREE.BufferAttribute(rainPos, 3));
    rainPoints = new THREE.Points(
      rainGeo,
      new THREE.PointsMaterial({ color: 0x7dd3fc, size: 3.2, transparent: true, opacity: 0.65 })
    );
    rainPoints.visible = false;
    scene.add(rainPoints);

    threeReady = true;
    rebuildTrack3D();
  }

  function createBarrierMesh3D(x1, y1, x2, y2, isPreview = false) {
    const dx = x2 - x1;
    const dz = y2 - y1;
    const len = Math.max(4, Math.hypot(dx, dz));
    const angle = Math.atan2(dz, dx);

    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(len, 16, 6),
      new THREE.MeshStandardMaterial({
        color: 0xf97316,
        emissive: 0x9a3412,
        emissiveIntensity: 0.65,
        transparent: isPreview,
        opacity: isPreview ? 0.55 : 1.0,
      })
    );
    mesh.position.set((x1 + x2) / 2, 8, (y1 + y2) / 2);
    mesh.rotation.y = -angle;
    return mesh;
  }

  function syncBarriers3D() {
    if (!threeReady) return;
    if (syncedBarrierCount === sim.track.barriers.length) return;

    disposeGroup(barrierGroup);
    sim.track.barriers.forEach((b) => {
      barrierGroup.add(createBarrierMesh3D(b.x1, b.y1, b.x2, b.y2, false));
    });
    syncedBarrierCount = sim.track.barriers.length;
  }

  function screenToWorld3D(clientX, clientY) {
    if (!threeReady) return null;
    const rect = renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    raycaster.setFromCamera(ndc, camera);
    const hit = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(groundPlane, hit)) {
      return { x: hit.x, y: hit.z };
    }
    return null;
  }

  function render3D(leader) {
    if (!threeReady) return;

    if (syncedTrackVersion !== sim.track.version) {
      rebuildTrack3D();
    }
    syncBarriers3D();

    if (previewBarrierMesh) {
      scene.remove(previewBarrierMesh);
      previewBarrierMesh.geometry.dispose();
      previewBarrierMesh.material.dispose();
      previewBarrierMesh = null;
    }
    if (state.draggingBarrier && state.dragStart && state.dragCurrent) {
      previewBarrierMesh = createBarrierMesh3D(
        state.dragStart.x, state.dragStart.y,
        state.dragCurrent.x, state.dragCurrent.y,
        true
      );
      scene.add(previewBarrierMesh);
    }

    const targetCar = sim.humanEnabled && sim.humanCar && sim.humanCar.alive ? sim.humanCar : leader;

    // Keep floor, grid, and rain centered on the active car in Endless mode
    if (!sim.track.isClosed && targetCar) {
      floorMesh.position.set(targetCar.x, -0.4, targetCar.y);
      gridHelper.position.set(Math.floor(targetCar.x / 50) * 50, -0.2, Math.floor(targetCar.y / 50) * 50);
      rainPoints.position.set(targetCar.x, 0, targetCar.y);
    } else {
      floorMesh.position.set(0, -0.4, 0);
      gridHelper.position.set(0, -0.2, 0);
      rainPoints.position.set(0, 0, 0);
    }

    rainPoints.visible = sim.isRain;
    if (sim.isRain) {
      asphaltMat.color.setHex(0x132030);
      asphaltMat.roughness = 0.25;
      const arr = rainPoints.geometry.attributes.position.array;
      for (let i = 1; i < arr.length; i += 3) {
        arr[i] -= 7.5;
        if (arr[i] < 0) arr[i] = 240;
      }
      rainPoints.geometry.attributes.position.needsUpdate = true;
    } else {
      asphaltMat.color.setHex(0x1b212c);
      asphaltMat.roughness = 0.78;
    }

    for (let i = 0; i < sim.cars.length; i++) {
      const car = sim.cars[i];
      const mesh = carMeshes[i];
      if (!mesh) continue;

      mesh.position.set(car.x, 0, car.y);
      mesh.rotation.y = -car.angle;

      const isLeader = car === leader;
      const { bodyMat, brakeMat } = mesh.userData;

      if (!car.alive) {
        bodyMat.color.setHex(0x475569);
        bodyMat.opacity = 0.22;
        brakeMat.color.setHex(0x1e293b);
      } else if (isLeader) {
        bodyMat.color.setHex(0x22d3ee);
        bodyMat.opacity = 1.0;
        brakeMat.color.setHex(car.braking ? 0xff2222 : 0x450a0a);
      } else {
        bodyMat.color.setHex(0x3b82f6);
        bodyMat.opacity = 0.82;
        brakeMat.color.setHex(car.braking ? 0xef4444 : 0x450a0a);
      }
    }

    if (sim.humanCar) {
      humanMesh.visible = true;
      humanMesh.position.set(sim.humanCar.x, 0, sim.humanCar.y);
      humanMesh.rotation.y = -sim.humanCar.angle;
      humanMesh.userData.bodyMat.opacity = sim.humanCar.alive ? 1.0 : 0.25;
      humanMesh.userData.brakeMat.color.setHex(sim.humanCar.braking ? 0xff2222 : 0x450a0a);
    } else {
      humanMesh.visible = false;
    }

    rayLineSegments.visible = Boolean(state.showRays && leader && leader.alive);
    if (rayLineSegments.visible) {
      const posAttr = rayLineSegments.geometry.attributes.position;
      const colAttr = rayLineSegments.geometry.attributes.color;
      for (let r = 0; r < leader.rays.length; r++) {
        const ray = leader.rays[r];
        const i0 = r * 2;
        const i1 = r * 2 + 1;
        posAttr.setXYZ(i0, leader.x, 4.5, leader.y);
        posAttr.setXYZ(i1, ray.hitX, 4.5, ray.hitY);

        const danger = ray.norm > 0.65;
        const cr = danger ? 0.94 : 0.13;
        const cg = danger ? 0.27 : 0.83;
        const cb = danger ? 0.27 : 0.93;
        colAttr.setXYZ(i0, cr, cg, cb);
        colAttr.setXYZ(i1, cr, cg, cb);
      }
      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;
    }

    heatmapPoints.visible = state.showHeatmap;
    if (state.showHeatmap) {
      const attr = heatmapPoints.geometry.attributes.position;
      const count = Math.min(550, sim.crashPoints.length);
      for (let i = 0; i < count; i++) {
        const pt = sim.crashPoints[i];
        attr.setXYZ(i, pt.x, 2.2, pt.y);
      }
      heatmapPoints.geometry.setDrawRange(0, count);
      attr.needsUpdate = true;
    }

    const desiredPos = new THREE.Vector3();
    const desiredLook = new THREE.Vector3();

    if (state.cameraMode === "chase" && targetCar) {
      desiredPos.set(
        targetCar.x - Math.cos(targetCar.angle) * 78,
        36,
        targetCar.y - Math.sin(targetCar.angle) * 78
      );
      desiredLook.set(
        targetCar.x + Math.cos(targetCar.angle) * 65,
        6,
        targetCar.y + Math.sin(targetCar.angle) * 65
      );
      smoothCamPos.lerp(desiredPos, 0.12);
      smoothCamLook.lerp(desiredLook, 0.16);
    } else if (state.cameraMode === "driver" && targetCar) {
      desiredPos.set(
        targetCar.x + Math.cos(targetCar.angle) * 6,
        8.5,
        targetCar.y + Math.sin(targetCar.angle) * 6
      );
      desiredLook.set(
        targetCar.x + Math.cos(targetCar.angle) * 160,
        5,
        targetCar.y + Math.sin(targetCar.angle) * 160
      );
      smoothCamPos.lerp(desiredPos, 0.35);
      smoothCamLook.lerp(desiredLook, 0.35);
    } else if (!sim.track.isClosed && targetCar) {
      // Gliding overhead God View along the endless highway
      desiredPos.set(targetCar.x + 140, 440, targetCar.y + 340);
      desiredLook.set(targetCar.x + 160, 0, targetCar.y);
      smoothCamPos.lerp(desiredPos, 0.1);
      smoothCamLook.lerp(desiredLook, 0.12);
    } else {
      desiredPos.set(0, 560, 450);
      desiredLook.set(0, 0, 20);
      smoothCamPos.lerp(desiredPos, 0.08);
      smoothCamLook.lerp(desiredLook, 0.08);
    }

    camera.position.copy(smoothCamPos);
    camera.lookAt(smoothCamLook);
    renderer.render(scene, camera);
  }

  // =========================================================================
  // GLASS-BOX NEURAL NETWORK & FITNESS CHART
  // =========================================================================
  const INPUT_LABELS = ["-90", "-60", "-30", "0°", "+30", "+60", "+90", "SPD", "GRP"];
  const OUTPUT_LABELS = ["STR", "THR"];

  function drawBrainHUD(leader) {
    const w = brainCanvas.width;
    const h = brainCanvas.height;
    brainCtx.clearRect(0, 0, w, h);
    if (!leader || !leader.brain) return;

    const brain = leader.brain;
    const layers = brain.layers;
    const padX = 36;
    const padY = 14;
    const colGap = (w - padX * 2) / (layers.length - 1);

    const coords = layers.map((count, l) => {
      const x = padX + l * colGap;
      const spanY = h - padY * 2;
      const stepY = count > 1 ? spanY / (count - 1) : 0;
      const arr = [];
      for (let i = 0; i < count; i++) {
        arr.push({ x, y: count > 1 ? padY + i * stepY : h / 2 });
      }
      return arr;
    });

    for (let l = 0; l < layers.length - 1; l++) {
      const fromActs = brain.lastActivations[l];
      for (let i = 0; i < layers[l]; i++) {
        for (let j = 0; j < layers[l + 1]; j++) {
          const weight = brain.getConnectionWeight(l, i, j);
          const signal = Math.abs(weight * (fromActs[i] ?? 0.5));
          const alpha = Math.min(0.85, 0.08 + signal * 0.45);
          brainCtx.strokeStyle =
            weight >= 0
              ? `rgba(34, 211, 238, ${alpha})`
              : `rgba(249, 115, 22, ${alpha})`;
          brainCtx.lineWidth = Math.min(2.0, 0.45 + Math.abs(weight) * 0.45);
          brainCtx.beginPath();
          brainCtx.moveTo(coords[l][i].x, coords[l][i].y);
          brainCtx.lineTo(coords[l + 1][j].x, coords[l + 1][j].y);
          brainCtx.stroke();
        }
      }
    }

    brainCtx.font = "9px ui-monospace, Menlo, monospace";
    brainCtx.textBaseline = "middle";

    for (let l = 0; l < layers.length; l++) {
      const acts = brain.lastActivations[l];
      for (let i = 0; i < layers[l]; i++) {
        const { x, y } = coords[l][i];
        const val = acts[i] || 0;
        const mag = Math.min(1, Math.abs(val));

        brainCtx.beginPath();
        brainCtx.arc(x, y, l === layers.length - 1 ? 6 : 4.5, 0, Math.PI * 2);
        brainCtx.fillStyle =
          val >= 0
            ? `rgba(34, 211, 238, ${0.22 + mag * 0.78})`
            : `rgba(249, 115, 22, ${0.22 + mag * 0.78})`;
        brainCtx.fill();
        brainCtx.strokeStyle = "#e2e8f0";
        brainCtx.lineWidth = 0.8;
        brainCtx.stroke();

        if (l === 0) {
          brainCtx.fillStyle = "#8b97ad";
          brainCtx.textAlign = "right";
          brainCtx.fillText(INPUT_LABELS[i] || "", x - 8, y);
        } else if (l === layers.length - 1) {
          brainCtx.fillStyle = "#e6ecf5";
          brainCtx.textAlign = "left";
          brainCtx.fillText(`${OUTPUT_LABELS[i]} ${val.toFixed(1)}`, x + 9, y);
        }
      }
    }
  }

  function drawFitnessChart() {
    const w = chartCanvas.width;
    const h = chartCanvas.height;
    chartCtx.clearRect(0, 0, w, h);

    const hist = sim.fitnessHistory;
    if (hist.length < 2) {
      chartCtx.fillStyle = "#64748b";
      chartCtx.font = "11px ui-monospace, Menlo, monospace";
      chartCtx.textAlign = "center";
      chartCtx.fillText("Evolving Gen 1 — chart populates at Gen 2", w / 2, h / 2);
      return;
    }

    const pad = 12;
    const maxVal = Math.max(200, ...hist.map((d) => d.best));
    const xStep = (w - pad * 2) / (hist.length - 1);

    const plotLine = (key, color) => {
      chartCtx.beginPath();
      hist.forEach((d, idx) => {
        const x = pad + idx * xStep;
        const y = h - pad - (d[key] / maxVal) * (h - pad * 2);
        if (idx === 0) chartCtx.moveTo(x, y);
        else chartCtx.lineTo(x, y);
      });
      chartCtx.strokeStyle = color;
      chartCtx.lineWidth = 2;
      chartCtx.stroke();
    };

    plotLine("avg", "#64748b");
    plotLine("best", "#22d3ee");

    const last = hist[hist.length - 1];
    chartCtx.fillStyle = "#22d3ee";
    chartCtx.font = "10px ui-monospace, Menlo, monospace";
    chartCtx.textAlign = "left";
    chartCtx.fillText(`Peak: ${last.best}`, pad, 14);
  }

  // =========================================================================
  // BARRIER DRAWING
  // =========================================================================
  function getWorldPoint(e) {
    return state.viewMode === "3d"
      ? screenToWorld3D(e.clientX, e.clientY)
      : screenToWorld2D(e.clientX, e.clientY);
  }

  viewport.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || e.target.closest(".viewport-overlay")) return;
    const pt = getWorldPoint(e);
    if (!pt) return;
    state.draggingBarrier = true;
    state.dragStart = pt;
    state.dragCurrent = pt;
  });

  window.addEventListener("pointermove", (e) => {
    if (!state.draggingBarrier) return;
    const pt = getWorldPoint(e);
    if (pt) state.dragCurrent = pt;
  });

  window.addEventListener("pointerup", () => {
    if (!state.draggingBarrier) return;
    if (state.dragStart && state.dragCurrent) {
      const added = sim.track.addBarrier(
        state.dragStart.x, state.dragStart.y,
        state.dragCurrent.x, state.dragCurrent.y
      );
      if (added) {
        barrierCountEl.textContent = `${sim.track.barriers.length} barrier${sim.track.barriers.length === 1 ? "" : "s"}`;
      }
    }
    state.draggingBarrier = false;
    state.dragStart = null;
    state.dragCurrent = null;
  });

  // =========================================================================
  // CONTROLS & TRACK SWITCHER
  // =========================================================================
  const TRACK_LABELS = {
    gp: "GP Circuit",
    tech: "Tech Chicane",
    drift: "Drift Ring",
    endless: "Endless Highway",
  };

  function setTrackMode(mode) {
    sim.setTrackMode(mode);
    ["gp", "tech", "drift", "endless"].forEach((m) => {
      const btn = document.getElementById(`btn-track-${m}`);
      if (btn) btn.classList.toggle("active", m === mode);
    });
    if (trackBadge) trackBadge.textContent = TRACK_LABELS[mode] || mode;
    barrierCountEl.textContent = "0 barriers";
    updateModeChip();
    setToast(`Switched to ${TRACK_LABELS[mode]} (kept Gen ${sim.generation} brains)`);
  }

  const bindClick = (id, fn) => {
    const el = document.getElementById(id);
    if (el) el.onclick = fn;
  };

  bindClick("btn-track-gp", () => setTrackMode("gp"));
  bindClick("btn-track-tech", () => setTrackMode("tech"));
  bindClick("btn-track-drift", () => setTrackMode("drift"));
  bindClick("btn-track-endless", () => setTrackMode("endless"));

  function setViewMode(mode) {
    if (mode === "3d" && !threeReady) return;
    state.viewMode = mode;
    document.getElementById("btn-view-3d").classList.toggle("active", mode === "3d");
    document.getElementById("btn-view-2d").classList.toggle("active", mode === "2d");
    container3d.classList.toggle("hidden", mode !== "3d");
    canvas2d.classList.toggle("hidden", mode !== "2d");
    document.getElementById("cam-controls").style.opacity = mode === "3d" ? "1" : "0.4";
    updateModeChip();
    handleResize();
  }

  function setCameraMode(cam) {
    state.cameraMode = cam;
    document.getElementById("btn-cam-god").classList.toggle("active", cam === "god");
    document.getElementById("btn-cam-chase").classList.toggle("active", cam === "chase");
    document.getElementById("btn-cam-driver").classList.toggle("active", cam === "driver");
    updateModeChip();
  }

  function updateModeChip() {
    const trackLabel = TRACK_LABELS[sim.track.mode] || "";
    if (state.viewMode === "2d") {
      chipMode.innerHTML = `Mode: <strong>2D Telemetry • ${trackLabel}</strong>`;
    } else {
      const names = { god: "3D God View", chase: "3D Chase Cam", driver: "3D Driver POV" };
      chipMode.innerHTML = `Mode: <strong>${names[state.cameraMode]} • ${trackLabel}</strong>`;
    }
  }

  function setSpeed(mult) {
    state.simSpeed = mult;
    state.paused = false;
    document.getElementById("btn-speed-1").classList.toggle("active", mult === 1);
    document.getElementById("btn-speed-5").classList.toggle("active", mult === 5);
    document.getElementById("btn-speed-20").classList.toggle("active", mult === 20);
    document.getElementById("btn-pause").classList.remove("active-orange");
    speedBadge.textContent = mult === 20 ? "20× Turbo" : `${mult}× Live`;
  }

  bindClick("btn-view-3d", () => setViewMode("3d"));
  bindClick("btn-view-2d", () => setViewMode("2d"));
  bindClick("btn-cam-god", () => setCameraMode("god"));
  bindClick("btn-cam-chase", () => setCameraMode("chase"));
  bindClick("btn-cam-driver", () => setCameraMode("driver"));

  bindClick("btn-speed-1", () => setSpeed(1));
  bindClick("btn-speed-5", () => setSpeed(5));
  bindClick("btn-speed-20", () => setSpeed(20));
  bindClick("btn-pause", (e) => {
    state.paused = !state.paused;
    e.target.classList.toggle("active-orange", state.paused);
    speedBadge.textContent = state.paused ? "Paused" : `${state.simSpeed}× Live`;
  });

  const sliderMutation = document.getElementById("slider-mutation");
  const mutationVal = document.getElementById("mutation-val");
  sliderMutation.addEventListener("input", () => {
    const pct = Number(sliderMutation.value);
    mutationVal.textContent = `${pct}%`;
    sim.setMutationRate(pct / 100);
  });

  bindClick("btn-rain", (e) => {
    sim.setRain(!sim.isRain);
    e.target.classList.toggle("active", sim.isRain);
    chipRain.classList.toggle("hidden", !sim.isRain);
  });

  bindClick("btn-human", (e) => {
    sim.setHumanMode(!sim.humanEnabled);
    e.target.classList.toggle("active-green", sim.humanEnabled);
    chipHuman.classList.toggle("hidden", !sim.humanEnabled);
  });

  bindClick("btn-heatmap", (e) => {
    state.showHeatmap = !state.showHeatmap;
    e.target.classList.toggle("active", state.showHeatmap);
  });

  bindClick("btn-rays", (e) => {
    state.showRays = !state.showRays;
    e.target.classList.toggle("active", state.showRays);
  });

  bindClick("btn-clear-barriers", () => {
    sim.track.clearBarriers();
    barrierCountEl.textContent = "0 barriers";
  });

  bindClick("btn-next-gen", () => sim.evolveNextGeneration());
  bindClick("btn-reset", () => {
    sim.resetSimulation();
    setToast("Reset fleet to Generation 1");
  });

  // FastAPI Save / Load Champions
  const champSelect = document.getElementById("select-champ");
  const champNameInput = document.getElementById("input-champ-name");

  async function refreshChampionList() {
    try {
      const res = await fetch("/champions");
      if (!res.ok) return;
      const data = await res.json();
      champSelect.innerHTML = "";
      if (!data.champions || data.champions.length === 0) {
        champSelect.innerHTML = '<option value="">No saved champions yet</option>';
        return;
      }
      data.champions.forEach((c) => {
        const opt = document.createElement("option");
        opt.value = c.filename;
        opt.textContent = `${c.name} (Gen ${c.generation} • Fit ${c.fitness})`;
        champSelect.appendChild(opt);
      });
    } catch {}
  }

  bindClick("btn-save-champ", async () => {
    const leader = sim.getLeader();
    const brainToSave = sim.bestEverBrain || (leader && leader.brain);
    if (!brainToSave) return;

    const name = champNameInput.value.trim() || `gen${sim.generation}_champ`;
    const serialized = brainToSave.toJSON();

    try {
      const res = await fetch("/save-champion", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          generation: sim.generation,
          fitness: Math.max(sim.bestEverFitness, leader ? leader.fitness : 0),
          laps: Math.max(sim.bestEverLaps, leader ? leader.laps : 0),
          topology: serialized.topology,
          weights: serialized.weights,
        }),
      });
      if (!res.ok) throw new Error("Save failed");
      const out = await res.json();
      setToast(`Saved "${out.filename}.json" (${out.parameters} params)`);
      champNameInput.value = "";
      await refreshChampionList();
    } catch {
      setToast("Save failed — is FastAPI running?", true);
    }
  });

  bindClick("btn-load-champ", async () => {
    const chosen = champSelect.value;
    const url = chosen ? `/load-champion?name=${encodeURIComponent(chosen)}` : "/load-champion";
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error("Not found");
      const data = await res.json();
      sim.loadChampionData(data);
      setToast(`Loaded "${data.name}" (Gen ${data.generation})`);
    } catch {
      setToast("No saved champion available to load", true);
    }
  });

  function handleResize() {
    resize2D();
    if (threeReady) {
      const rect = viewport.getBoundingClientRect();
      camera.aspect = Math.max(1, rect.width) / Math.max(1, rect.height);
      camera.updateProjectionMatrix();
      renderer.setSize(rect.width, rect.height);
    }
  }

  window.addEventListener("resize", handleResize);

  init3D();
  setViewMode(threeReady ? "3d" : "2d");
  refreshChampionList();

  let frameCounter = 0;
  let lastFpsTime = performance.now();

  function animate(now) {
    requestAnimationFrame(animate);

    if (!state.paused) {
      for (let t = 0; t < state.simSpeed; t++) {
        sim.step(humanInput);
      }
    }

    const leader = sim.getLeader();

    if (state.viewMode === "3d") render3D(leader);
    else render2D(leader);

    statGen.textContent = sim.generation;
    statAlive.textContent = `${sim.getAliveCount()} / ${sim.cars.length}`;
    const peakFit = Math.max(sim.bestEverFitness, leader ? leader.fitness : 0);
    statFitness.textContent = peakFit.toFixed(1);
    statLaps.textContent = Math.max(sim.bestEverLaps, leader ? leader.laps : 0);
    statSpeed.textContent = `${Math.round((leader ? leader.speed : 0) * 34)} km/h`;

    drawBrainHUD(leader);
    drawFitnessChart();

    frameCounter++;
    if (now - lastFpsTime >= 500) {
      const fps = Math.round((frameCounter * 1000) / (now - lastFpsTime));
      fpsBadge.textContent = `${fps} FPS`;
      frameCounter = 0;
      lastFpsTime = now;
    }
  }

  requestAnimationFrame(animate);
})();