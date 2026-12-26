import * as THREE from 'three';
import {
  WOOD_INK,
  VALID_BALL_WEIGHTS,
  VALID_BAFFLE_SHAPES,
  WEIGHT_PRESETS,
  BASE_IDLE_SPEED,
  BASE_SPIN_SPEED,
  BASE_DRAW_SPEED,
  BASE_HATCH_SPEED,
  getLetterForNumber,
  getWeightPreset,
  getTargetSpinVel,
} from './bingo-rules.js';

// =========================================================================
// CONSTANTES DO GLOBO, PÁS E BANDEJA
// =========================================================================
export const GLOBE_CENTER = new THREE.Vector3(0, 2.45, 0);
export const GLOBE_RADIUS = 2.65;
export const BALL_RADIUS = 0.26;
export const TRAY_CAPACITY = 4;
export const TRAY_SLOT_SPACING = 0.56;

const NUM_BAFFLES = 4;
const BAFFLE_WIDTH = 3.0;
const BAFFLE_DEPTH = 0.44;
const BAFFLE_THICKNESS = 0.04;
const BAFFLE_OUTER_R = GLOBE_RADIUS - 0.08;
const BAFFLE_RADIAL_POS = BAFFLE_OUTER_R - BAFFLE_DEPTH * 0.5;
const HATCH_LOCAL_POS = new THREE.Vector3(0, -GLOBE_RADIUS + 0.05, 0.42);
const HATCH_OPEN_RADIUS = 0.58;

const FIXED_DT = 1 / 60;
const SUB_STEPS = 3;
const MAX_PHYSICS_TICKS_PER_FRAME = 2;

const PHYS_INNER_R = GLOBE_RADIUS - BALL_RADIUS - 0.07;
const PHYS_INV_BALL_R = 1 / BALL_RADIUS;
const PHYS_HALF_BAFFLE_W = BAFFLE_WIDTH * 0.5;
const PHYS_HALF_BAFFLE_T = BAFFLE_THICKNESS * 0.5 + BALL_RADIUS;
const PHYS_MIN_DIST = BALL_RADIUS * 2;
const PHYS_MIN_DIST_SQ = PHYS_MIN_DIST * PHYS_MIN_DIST;

const PHYS_CELL_SIZE = PHYS_MIN_DIST;
const PHYS_GRID_EXTENT = GLOBE_RADIUS + 0.1;
const PHYS_GRID_DIM = Math.ceil((PHYS_GRID_EXTENT * 2) / PHYS_CELL_SIZE);
const PHYS_GRID_CELL_COUNT = PHYS_GRID_DIM * PHYS_GRID_DIM * PHYS_GRID_DIM;

const TRI_DEPTH_Z = 0.90;
const TRI_HALF_DEPTH_Z = TRI_DEPTH_Z * 0.5;
const TRI_OUTER_R = Math.sqrt(Math.max(0.1, (GLOBE_RADIUS - 0.12) ** 2 - TRI_HALF_DEPTH_Z ** 2));
const TRI_V_HALF_ANGLE = (28 * Math.PI) / 180;
const TRI_V_TIP_R = 1.48;
const TRI_SIDE_ANGLES_DEG = [30, -30, 150, -150];
const TRI_SIDE_FIN_LEN = 0.48;

function makeOrientedPlate({ cx = 0, radialAngle, depth = BAFFLE_DEPTH, width = BAFFLE_WIDTH, yawDeg = 0, radialPos = null }) {
  const yaw = (yawDeg * Math.PI) / 180;
  const sinA = Math.sin(radialAngle);
  const cosA = Math.cos(radialAngle);
  const rPos = radialPos != null ? radialPos : (BAFFLE_OUTER_R - depth * 0.5);
  const cy = sinA * rPos;
  const cz = cosA * rPos;
  // Base ortonormal (u = largura axial inclinada, v = radial, n = normal da face)
  const vx = 0;
  const vy = sinA;
  const vz = cosA;
  const n0y = cosA;
  const n0z = -sinA;
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const ux = cosY;
  const uy = sinY * n0y;
  const uz = sinY * n0z;
  const nx = -sinY;
  const ny = cosY * n0y;
  const nz = cosY * n0z;
  return {
    plane: '3d',
    cx, cy, cz,
    halfW: width * 0.5,
    halfD: depth * 0.5,
    ux, uy, uz,
    vx, vy, vz,
    nx, ny, nz,
  };
}

function buildBaffleSegments(shape) {
  const segs = [];
  if (shape === 'obliqua') {
    // Proposta 1: 4 pás oblíquas alternadas (±28°) -> transporte axial em "∞"
    for (let i = 0; i < NUM_BAFFLES; i++) {
      const radialAngle = (i / NUM_BAFFLES) * Math.PI * 2;
      const yawDeg = i % 2 === 0 ? 28 : -28;
      segs.push(makeOrientedPlate({
        cx: 0,
        radialAngle,
        width: 2.55,
        depth: 0.48,
        yawDeg,
      }));
    }
    return segs;
  }

  if (shape === 'escalonada') {
    // 16 aletas laterais (8 + 8 espelhadas na lateral oposta com inclinação inversa)
    // + 4 aletas centrais em x=0 (±34°) para empurrar as bolas do meio para os lados
    // e evitar viés de saída na portinhola central.
    const baseSideFlights = [
      { cx: -1.05, deg: 0, width: 1.00, depth: 0.54, yawDeg: 18 },
      { cx: -0.95, deg: 45, width: 0.95, depth: 0.48, yawDeg: -20 },
      { cx: 1.05, deg: 90, width: 1.00, depth: 0.56, yawDeg: -18 },
      { cx: -0.95, deg: 135, width: 0.95, depth: 0.48, yawDeg: 22 },
      { cx: -1.05, deg: 180, width: 1.00, depth: 0.52, yawDeg: -18 },
      { cx: 0.95, deg: 225, width: 0.95, depth: 0.50, yawDeg: 20 },
      { cx: 1.05, deg: 270, width: 1.00, depth: 0.58, yawDeg: 18 },
      { cx: -0.95, deg: 315, width: 0.95, depth: 0.46, yawDeg: -22 },
    ];
    const centerFlights = [
      { cx: 0, deg: 22.5, width: 1.15, depth: 0.56, yawDeg: 34 },
      { cx: 0, deg: 112.5, width: 1.15, depth: 0.56, yawDeg: -34 },
      { cx: 0, deg: 202.5, width: 1.15, depth: 0.56, yawDeg: 34 },
      { cx: 0, deg: 292.5, width: 1.15, depth: 0.56, yawDeg: -34 },
    ];
    const flights = [
      ...baseSideFlights,
      ...baseSideFlights.map((f) => ({ ...f, cx: -f.cx, yawDeg: -f.yawDeg })),
      ...centerFlights,
    ];
    for (const f of flights) {
      const radialAngle = (f.deg * Math.PI) / 180;
      const maxOuterR = Math.sqrt(Math.max(0.25, (GLOBE_RADIUS - 0.14) ** 2 - f.cx * f.cx));
      const safeDepth = Math.min(f.depth, maxOuterR * 0.42);
      const radialPos = maxOuterR - safeDepth * 0.5;
      segs.push(makeOrientedPlate({
        cx: f.cx,
        radialAngle,
        width: f.width,
        depth: safeDepth,
        yawDeg: f.yawDeg,
        radialPos,
      }));
    }
    return segs;
  }

  if (shape === 'triangular') {
    // Orientação frontal (plano XY, profundidade ao longo de Z):
    // 2 pás em V largas nos polos (+Y / -Y) apontando para o centro
    // + 4 aletas radiais curtas nas laterais (±30° da horizontal).
    for (const pole of [1, -1]) {
      const tipX = 0;
      const tipY = pole * TRI_V_TIP_R;
      for (const side of [-1, 1]) {
        const baseX = side * Math.sin(TRI_V_HALF_ANGLE) * TRI_OUTER_R;
        const baseY = pole * Math.cos(TRI_V_HALF_ANGLE) * TRI_OUTER_R;
        const vecX = baseX - tipX;
        const vecY = baseY - tipY;
        const len = Math.hypot(vecX, vecY);
        segs.push({
          plane: 'xy',
          midX: (tipX + baseX) * 0.5,
          midY: (tipY + baseY) * 0.5,
          dirX: vecX / len,
          dirY: vecY / len,
          halfLen: len * 0.5,
          halfDepthZ: TRI_HALF_DEPTH_Z,
        });
      }
    }
    for (const deg of TRI_SIDE_ANGLES_DEG) {
      const rad = (deg * Math.PI) / 180;
      const dx = Math.cos(rad);
      const dy = Math.sin(rad);
      const midR = TRI_OUTER_R - TRI_SIDE_FIN_LEN * 0.5;
      segs.push({
        plane: 'xy',
        midX: dx * midR,
        midY: dy * midR,
        dirX: dx,
        dirY: dy,
        halfLen: TRI_SIDE_FIN_LEN * 0.5,
        halfDepthZ: TRI_HALF_DEPTH_Z,
      });
    }
    return segs;
  }

  for (let i = 0; i < NUM_BAFFLES; i++) {
    const angle = (i / NUM_BAFFLES) * Math.PI * 2;
    const dy = Math.sin(angle);
    const dz = Math.cos(angle);
    segs.push({
      plane: 'yz',
      midY: dy * BAFFLE_RADIAL_POS,
      midZ: dz * BAFFLE_RADIAL_POS,
      dirY: dy,
      dirZ: dz,
      halfLen: BAFFLE_DEPTH * 0.5,
    });
  }
  return segs;
}

const BAFFLE_SEGMENTS = {
  reta: buildBaffleSegments('reta'),
  obliqua: buildBaffleSegments('obliqua'),
  escalonada: buildBaffleSegments('escalonada'),
  triangular: buildBaffleSegments('triangular'),
};

// Proposta 3: pinos misturadores assimétricos inclinados em X, Y e Z para quebrar
// camadas lineares/circulares e gerar mistura axial (X) real dentro do globo.
const MIXING_PIN_RADIUS = 0.038;
const MIXING_PIN_CONTACT_DIST = BALL_RADIUS + MIXING_PIN_RADIUS;
const MIXING_PIN_CONTACT_DIST_SQ = MIXING_PIN_CONTACT_DIST * MIXING_PIN_CONTACT_DIST;
const MIXING_PINS = [
  { ax: -1.05, ay: 0.82, az: 0.78, bx: -0.24, by: 1.08, bz: -0.68 },
  { ax: 1.05, ay: -0.82, az: -0.78, bx: 0.24, by: -1.08, bz: 0.68 },
  { ax: -1.18, ay: -0.58, az: -0.62, bx: -0.45, by: 0.12, bz: 0.95 },
  { ax: 1.18, ay: 0.58, az: 0.62, bx: 0.45, by: -0.12, bz: -0.95 },
].map((p) => {
  const dx = p.bx - p.ax;
  const dy = p.by - p.ay;
  const dz = p.bz - p.az;
  const lenSq = dx * dx + dy * dy + dz * dz;
  return { ...p, dx, dy, dz, lenSq, len: Math.sqrt(lenSq) };
});

export function getTraySlotX(slotIndex) {
  return (slotIndex - (TRAY_CAPACITY - 1) / 2) * TRAY_SLOT_SPACING;
}

export function createBallTexture(num) {
  const letter = getLetterForNumber(num);
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  // Grão determinístico por bola: cada bolinha tem sua madeira, estável entre sessões
  let seed = (num * 2654435761) >>> 0;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  ctx.fillStyle = '#d9b47e';
  ctx.fillRect(0, 0, 512, 256);

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, 'rgba(255,244,214,0.20)');
  grad.addColorStop(0.5, 'rgba(255,244,214,0.0)');
  grad.addColorStop(1, 'rgba(110,66,26,0.20)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  for (let i = 0; i < 110; i++) {
    const x0 = rand() * 512;
    const dark = rand() < 0.18;
    ctx.strokeStyle = dark
      ? `rgba(110,66,26,${0.16 + rand() * 0.14})`
      : `rgba(140,92,40,${0.05 + rand() * 0.10})`;
    ctx.lineWidth = dark ? 1.6 + rand() * 1.8 : 0.8 + rand() * 1.4;
    const phase = rand() * Math.PI * 2;
    const amp = 2 + rand() * 5;
    ctx.beginPath();
    for (let y = 0; y <= 256; y += 16) {
      const x = x0 + Math.sin(y / 48 + phase) * amp;
      if (y === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  const knotX = 40 + rand() * 432;
  const knotY = 30 + rand() * 196;
  const clearOfPrint = Math.hypot(knotX - 128, knotY - 128) > 110 && Math.hypot(knotX - 384, knotY - 128) > 110;
  if (num % 7 === 3 && clearOfPrint) {
    ctx.strokeStyle = 'rgba(110,66,26,0.35)';
    ctx.lineWidth = 1.4;
    for (let r = 3; r <= 14; r += 3) {
      ctx.beginPath();
      ctx.arc(knotX, knotY, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(90,52,20,0.55)';
    ctx.beginPath();
    ctx.arc(knotX, knotY, 2, 0, Math.PI * 2);
    ctx.fill();
  }

  [128, 384].forEach((cx) => {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = WOOD_INK;
    ctx.shadowColor = 'rgba(59,35,16,0.35)';
    ctx.shadowBlur = 1;
    ctx.font = '900 40px Inter, Arial, sans-serif';
    ctx.fillText(letter, cx, 96);
    ctx.font = '900 70px Inter, Arial, sans-serif';
    ctx.fillText(String(num), cx, 146);
    ctx.shadowBlur = 0;
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function showWebGLFallback(container, message) {
  if (!container) return;
  const panel = document.createElement('div');
  panel.setAttribute('role', 'alert');
  panel.style.cssText = 'position:absolute;inset:0;z-index:30;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:24px;box-sizing:border-box;text-align:center;color:#f8fafc;font-family:Inter,Arial,sans-serif;background:radial-gradient(circle at 50% 30%,#172554 0%,#070a14 70%);';
  const title = document.createElement('div');
  title.textContent = 'WebGL indisponível neste navegador';
  title.style.cssText = 'font-size:20px;font-weight:800;letter-spacing:-0.01em;max-width:560px;';
  const msg = document.createElement('div');
  msg.textContent = message;
  msg.style.cssText = 'max-width:540px;font-size:14px;line-height:1.55;color:#cbd5e1;';
  panel.appendChild(title);
  panel.appendChild(msg);
  container.appendChild(panel);
}

// =========================================================================
// MÓDULO PROFUNDO DO GLOBO 3D + FÍSICA
// =========================================================================
export function createGloboStage({
  container,
  mode = 'interactive', // 'interactive' | 'projector'
  OrbitControlsClass = null,
  fallbackMessage = 'O globo 3D não pôde ser iniciado porque o WebGL não está disponível neste dispositivo. Ative a aceleração de hardware do navegador ou tente abrir em outro navegador compatível (Chrome, Edge, Firefox ou Safari atualizado).',
  throwOnWebGLFailure = true,
  hooks = {},
  initialSettings = {},
} = {}) {
  const settings = {
    spinSpeed: typeof initialSettings.spinSpeed === 'number' ? initialSettings.spinSpeed : 1.0,
    spinDir: initialSettings.spinDir === -1 ? -1 : 1,
    ballWeight: VALID_BALL_WEIGHTS.includes(initialSettings.ballWeight) ? initialSettings.ballWeight : 'normal',
    baffleShape: VALID_BAFFLE_SHAPES.includes(initialSettings.baffleShape) ? initialSettings.baffleShape : 'escalonada',
    theme: initialSettings.theme === 'claro' ? 'claro' : 'escuro',
  };

  let spinPhase = 'idle'; // 'idle' | 'free' | 'draw' | 'hatch'
  let freeSpinRemaining = null;
  let freeSpinCompletedPending = false;
  let globeAngularVel = BASE_IDLE_SPEED;
  let targetAngularVel = BASE_IDLE_SPEED;
  let hatchOpen = false;
  let hatchAngle = 0;
  let hatchOpenTime = 0;
  let physicsAccumulator = 0;
  let activeChuteBall = null;
  let tieCoveredMaterial = null;
  const heldTieBalls = [];
  const balls = [];
  const activeBallsBuffer = [];
  const hatchCandidatesBuffer = [];
  let ballFontRefreshScheduled = false;
  let threeReady = false;
  let renderer = null;
  let scene = null;
  let camera = null;
  let controls = null;
  let globeGroup = null;
  let crankGroup = null;
  let hatchPivot = null;
  let chuteCurve = null;
  let bokehGroup = null;
  let partyLights = [];
  const baffleGroups = { reta: null, obliqua: null, escalonada: null, triangular: null };
  const confettiParticles = [];
  let confettiGeo = null;
  let confettiMats = [];
  let rafId = null;
  let clock = null;
  let elapsedTime = 0;
  let reduceMotion = false;

  const DEFAULT_CAM_POS = new THREE.Vector3(0.4, 3.6, 13.8);
  const DEFAULT_CAM_TARGET = new THREE.Vector3(0, 1.35, 0);

  // Buffers pré-alocados do solver físico
  const _physGridHead = new Int32Array(PHYS_GRID_CELL_COUNT);
  const _physGridNext = new Int32Array(128);
  const _vNormal = new THREE.Vector3();
  const _vTangent = new THREE.Vector3();
  const _vRelVel = new THREE.Vector3();
  const _vAxis = new THREE.Vector3();
  const _qStep = new THREE.Quaternion();
  const _vBaffleNormal = new THREE.Vector3();
  const _vWallVel = new THREE.Vector3();
  const _vCross = new THREE.Vector3();

  if (mode === 'projector' && window.matchMedia) {
    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    reduceMotion = motionQuery.matches;
    const handleMotionChange = (event) => { reduceMotion = event.matches; };
    if (typeof motionQuery.addEventListener === 'function') motionQuery.addEventListener('change', handleMotionChange);
    else if (typeof motionQuery.addListener === 'function') motionQuery.addListener(handleMotionChange);
  }

  function applyTheme(theme) {
    settings.theme = theme === 'claro' ? 'claro' : 'escuro';
    const light = settings.theme === 'claro';
    document.documentElement.dataset.theme = settings.theme;
    if (!scene) return;
    const sceneColor = light ? 0xdfe8f2 : 0x070a14;
    if (scene.background && typeof scene.background.set === 'function') scene.background.set(sceneColor);
    if (scene.fog) {
      scene.fog.color.set(sceneColor);
      scene.fog.density = light ? 0.016 : 0.028;
    }
    scene.traverse((obj) => {
      if (obj.isHemisphereLight) obj.groundColor.set(light ? 0xb8c7dd : 0x0f172a);
    });
  }

  function syncBaffleShapeVisual() {
    for (const shape of VALID_BAFFLE_SHAPES) {
      if (baffleGroups[shape]) baffleGroups[shape].visible = settings.baffleShape === shape;
    }
  }

  function getCurrentWeightPreset() {
    return getWeightPreset(settings.ballWeight);
  }

  function getSpinVelFor(baseSpeed) {
    return getTargetSpinVel(settings.spinDir, baseSpeed, settings.spinSpeed);
  }

  function applySpinTargetFromPhase() {
    if (spinPhase === 'free') targetAngularVel = getSpinVelFor(BASE_SPIN_SPEED);
    else if (spinPhase === 'hatch') targetAngularVel = settings.spinDir * BASE_HATCH_SPEED * Math.min(1.3, settings.spinSpeed);
    else if (spinPhase === 'draw') targetAngularVel = getSpinVelFor(BASE_DRAW_SPEED);
    else targetAngularVel = getSpinVelFor(BASE_IDLE_SPEED);
  }

  function setSpinPhase(phase, { impulse = false, impulseScale = 1, turns = null } = {}) {
    spinPhase = phase;
    if (phase === 'free' && typeof turns === 'number' && Number.isFinite(turns) && turns > 0) {
      freeSpinRemaining = turns * Math.PI * 2;
      freeSpinCompletedPending = false;
    } else if (phase !== 'free') {
      freeSpinRemaining = null;
      freeSpinCompletedPending = false;
    }
    applySpinTargetFromPhase();
    if (impulse && threeReady) {
      const preset = getCurrentWeightPreset();
      for (let i = 0; i < balls.length; i++) {
        const b = balls[i];
        if (!b.inGlobe) continue;
        b.vel.x += (Math.random() - 0.5) * (preset.spinBoost * impulseScale);
        b.vel.y += Math.random() * (preset.spinBoost * (impulseScale > 1 ? 0.85 : 0.78));
        b.vel.z += (Math.random() - 0.5) * (preset.spinBoost * impulseScale);
      }
    }
  }

  function setSettings(next = {}) {
    if (typeof next.spinSpeed === 'number' && Number.isFinite(next.spinSpeed)) {
      settings.spinSpeed = Math.min(2.0, Math.max(0.5, next.spinSpeed));
    }
    if (next.spinDir === -1 || next.spinDir === 1) {
      settings.spinDir = next.spinDir;
    }
    if (VALID_BALL_WEIGHTS.includes(next.ballWeight)) {
      settings.ballWeight = next.ballWeight;
    }
    if (VALID_BAFFLE_SHAPES.includes(next.baffleShape)) {
      settings.baffleShape = next.baffleShape;
      syncBaffleShapeVisual();
    }
    if (next.theme === 'claro' || next.theme === 'escuro') {
      applyTheme(next.theme);
    }
    if (threeReady) applySpinTargetFromPhase();
  }

  function getSettings() {
    return { ...settings };
  }

  function setHatchOpen(open, { notify = true } = {}) {
    const next = !!open;
    if (hatchOpen === next) return;
    hatchOpen = next;
    if (hatchOpen) hatchOpenTime = 0;
    if (notify && typeof hooks.onHatchOpenChange === 'function') {
      hooks.onHatchOpenChange(hatchOpen);
    }
  }

  function getTieCoveredMaterial() {
    if (tieCoveredMaterial) return tieCoveredMaterial;
    tieCoveredMaterial = new THREE.MeshStandardMaterial({
      color: 0xd9b47e,
      roughness: 0.56,
      metalness: 0.0,
    });
    return tieCoveredMaterial;
  }

  function setTieCovered(ball) {
    if (!ball) return;
    if (!ball.origMaterial) ball.origMaterial = ball.mesh.material;
    ball.mesh.material = getTieCoveredMaterial();
    ball.tieCovered = true;
    if (!heldTieBalls.includes(ball)) heldTieBalls.push(ball);
  }

  function restoreTieBallMaterial(ball) {
    if (!ball) return;
    if (ball.origMaterial) {
      ball.mesh.material = ball.origMaterial;
      ball.origMaterial = null;
    }
    ball.tieCovered = false;
    const idx = heldTieBalls.indexOf(ball);
    if (idx !== -1) heldTieBalls.splice(idx, 1);
  }

  function restoreHeldTieBalls() {
    if (activeChuteBall && activeChuteBall.tieCovered) {
      returnBallToGlobe(activeChuteBall);
    }
    while (heldTieBalls.length > 0) {
      returnBallToGlobe(heldTieBalls[0]);
    }
  }

  function returnBallToGlobe(ball, { scatter = false } = {}) {
    if (!ball) return;
    restoreTieBallMaterial(ball);
    if (activeChuteBall === ball) activeChuteBall = null;
    ball.inGlobe = true;
    ball.onChute = false;
    ball.inTray = false;
    ball.chuteT = 0;
    ball.chuteSpeed = 0;
    ball.trayBounceTime = 0;
    ball.trayShiftT = 1;
    ball.mesh.visible = true;
    if (scatter) {
      ball.localPos.set(
        (Math.random() - 0.5) * 2.2,
        1.0 + Math.random() * 0.6,
        (Math.random() - 0.5) * 1.4
      );
      ball.vel.set((Math.random() - 0.5) * 1.5, -1.0, (Math.random() - 0.5) * 1.5);
    } else {
      ball.vel.set(0, 0, 0);
    }
    ball.angVel.set(0, 0, 0);
    ball.mesh.position.copy(GLOBE_CENTER).add(ball.localPos);
    ball.mesh.quaternion.copy(ball.quat);
  }

  function returnNumberToGlobe(num, opts) {
    const ball = balls.find((b) => b.number === num);
    if (ball) returnBallToGlobe(ball, opts);
  }

  function refreshBallTexturesForFont() {
    for (let i = 0; i < balls.length; i++) {
      const ball = balls[i];
      const targetMat = ball.origMaterial || ball.mesh.material;
      if (!targetMat || !targetMat.map) continue;
      const oldTexture = targetMat.map;
      targetMat.map = createBallTexture(ball.number);
      targetMat.needsUpdate = true;
      oldTexture.dispose();
    }
  }

  function scheduleBallFontRefresh() {
    if (ballFontRefreshScheduled) return;
    ballFontRefreshScheduled = true;
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => refreshBallTexturesForFont()).catch(() => {});
      return;
    }
    if (document.readyState === 'complete') {
      setTimeout(refreshBallTexturesForFont, 0);
    } else {
      window.addEventListener('load', () => refreshBallTexturesForFont(), { once: true });
    }
  }

  function initBalls() {
    if (!threeReady) return;
    if (balls.length === 0) {
      const sharedBallGeo = new THREE.SphereGeometry(BALL_RADIUS, 16, 14);
      for (let num = 1; num <= 75; num++) {
        const tex = createBallTexture(num);
        const mat = new THREE.MeshStandardMaterial({
          map: tex,
          roughness: 0.56,
          metalness: 0.0,
        });
        const mesh = new THREE.Mesh(sharedBallGeo, mat);
        mesh.castShadow = true;
        mesh.receiveShadow = false;
        scene.add(mesh);

        balls.push({
          number: num,
          mesh,
          origMaterial: null,
          tieCovered: false,
          inGlobe: true,
          onChute: false,
          inTray: false,
          chuteT: 0,
          chuteSpeed: 0,
          trayBounceTime: 0,
          trayShiftT: 1,
          trayFromX: 0,
          trayToX: 0,
          localPos: new THREE.Vector3(),
          vel: new THREE.Vector3(),
          angVel: new THREE.Vector3(),
          quat: new THREE.Quaternion(),
        });
      }
      scheduleBallFontRefresh();
    }

    restoreHeldTieBalls();
    activeChuteBall = null;

    const maxR = GLOBE_RADIUS - BALL_RADIUS - 0.32;
    const slotOrder = balls.map((_, i) => i);
    for (let i = slotOrder.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = slotOrder[i];
      slotOrder[i] = slotOrder[j];
      slotOrder[j] = tmp;
    }

    balls.forEach((b, idx) => {
      b.inGlobe = true;
      b.onChute = false;
      b.inTray = false;
      b.chuteT = 0;
      b.chuteSpeed = 0;
      b.trayBounceTime = 0;
      b.trayShiftT = 1;
      b.mesh.visible = true;

      const slot = slotOrder[idx];
      const layer = Math.floor(slot / 15);
      const angle = (slot % 15) * ((Math.PI * 2) / 15) + layer * 0.45;
      const r = 0.45 + (slot % 3) * 0.48;
      const y = -1.6 + layer * 0.48;
      b.localPos.set(
        Math.cos(angle) * Math.min(r, maxR * 0.7),
        Math.max(-maxR * 0.78, Math.min(maxR * 0.4, y)),
        Math.sin(angle) * Math.min(r, maxR * 0.7)
      );
      b.vel.set((Math.random() - 0.5) * 0.25, 0, (Math.random() - 0.5) * 0.25);
      b.angVel.set(0, 0, 0);
      b.quat.setFromEuler(new THREE.Euler(Math.random() * 0.5, Math.random() * Math.PI * 2, 0));
      b.mesh.position.copy(GLOBE_CENTER).add(b.localPos);
      b.mesh.quaternion.copy(b.quat);
    });
  }

  function layoutTray(drawn, { animate = false, snapNumber = null } = {}) {
    if (!threeReady) return;
    const recent = drawn.slice(-TRAY_CAPACITY);
    const recentSet = new Set(recent);
    const drawnSet = new Set(drawn);

    for (let i = 0; i < balls.length; i++) {
      const ball = balls[i];
      if (drawnSet.has(ball.number) && !recentSet.has(ball.number)) {
        if (activeChuteBall === ball) activeChuteBall = null;
        ball.inGlobe = false;
        ball.onChute = false;
        ball.inTray = false;
        ball.mesh.visible = false;
        ball.trayShiftT = 1;
      }
    }

    recent.forEach((num, idx) => {
      const ball = balls.find((b) => b.number === num);
      if (!ball) return;
      const wasVisible = ball.inTray && ball.mesh.visible;
      const wasChute = ball.onChute;
      if (activeChuteBall === ball) activeChuteBall = null;
      const targetX = getTraySlotX(idx);

      ball.inGlobe = false;
      ball.onChute = false;
      ball.inTray = true;
      ball.chuteT = 0;
      ball.chuteSpeed = 0;
      if (wasChute) ball.trayBounceTime = 0.001;
      ball.mesh.visible = true;
      ball.mesh.position.z = 3.85;
      if (ball.trayBounceTime === 0) ball.mesh.position.y = -0.82;

      if (!animate || !wasVisible || snapNumber === ball.number) {
        ball.mesh.position.x = targetX;
        ball.trayShiftT = 1;
      } else if (Math.abs(ball.mesh.position.x - targetX) > 0.0005) {
        ball.trayFromX = ball.mesh.position.x;
        ball.trayToX = targetX;
        ball.trayShiftT = 0;
      } else {
        ball.mesh.position.x = targetX;
        ball.trayShiftT = 1;
      }

      if (mode === 'projector') {
        ball.quat.identity();
        ball.mesh.quaternion.copy(ball.quat);
      }
    });
  }

  function hideDrawnBallsFromTray(drawn) {
    if (!threeReady) return;
    const recent = drawn.slice(-TRAY_CAPACITY);
    recent.forEach((num) => {
      const ball = balls.find((b) => b.number === num);
      if (ball) ball.mesh.visible = false;
    });
  }

  function layoutTieTray(stones, { snapNumber = null, forceVisible = true } = {}) {
    if (!threeReady) return;
    const recent = stones.slice(-TRAY_CAPACITY);
    recent.forEach((num, idx) => {
      const ball = balls.find((b) => b.number === num);
      if (!ball) return;
      const wasVisible = ball.inTray && ball.mesh.visible;
      const targetX = getTraySlotX(idx);
      ball.inGlobe = false;
      ball.onChute = false;
      ball.inTray = true;
      ball.mesh.visible = forceVisible;
      ball.mesh.position.z = 3.85;
      if (ball.trayBounceTime === 0) ball.mesh.position.y = -0.82;

      if (!wasVisible || snapNumber === num) {
        ball.mesh.position.x = targetX;
        ball.trayShiftT = 1;
      } else if (Math.abs(ball.mesh.position.x - targetX) > 0.0005) {
        ball.trayFromX = ball.mesh.position.x;
        ball.trayToX = targetX;
        ball.trayShiftT = 0;
      } else {
        ball.mesh.position.x = targetX;
        ball.trayShiftT = 1;
      }
    });
  }

  function releaseTieBalls(stones) {
    if (!threeReady || !Array.isArray(stones)) return;
    const heldSet = new Set(stones);
    stones.forEach((num) => {
      const ball = balls.find((b) => b.number === num);
      if (!ball) return;
      restoreTieBallMaterial(ball);
      ball.inGlobe = true;
      ball.onChute = false;
      ball.inTray = false;
      ball.chuteT = 0;
      ball.chuteSpeed = 0;
      ball.trayBounceTime = 0;
      ball.trayShiftT = 1;
      ball.mesh.visible = true;
      const maxR = GLOBE_RADIUS - BALL_RADIUS - 0.35;
      let placed = false;
      for (let attempt = 0; attempt < 24; attempt++) {
        const x = (Math.random() - 0.5) * 2.2;
        const y = -0.3 + Math.random() * 1.4;
        const z = (Math.random() - 0.5) * 2.0;
        if (Math.hypot(x, y, z) > maxR) continue;
        const crowded = balls.some((other) => other !== ball && other.inGlobe && !heldSet.has(other.number) && Math.hypot(other.localPos.x - x, other.localPos.y - y, other.localPos.z - z) < BALL_RADIUS * 2.05);
        if (!crowded) {
          ball.localPos.set(x, y, z);
          placed = true;
          break;
        }
      }
      if (!placed) ball.localPos.set((Math.random() - 0.5) * 1.2, 0.9, (Math.random() - 0.5) * 1.2);
      ball.vel.set((Math.random() - 0.5) * 0.4, 0, (Math.random() - 0.5) * 0.4);
      ball.angVel.set(0, 0, 0);
      ball.mesh.position.copy(GLOBE_CENTER).add(ball.localPos);
    });
  }

  function syncCoveredTieBalls(count, drawnSet) {
    if (!threeReady) return;
    while (heldTieBalls.length > count) {
      returnBallToGlobe(heldTieBalls[heldTieBalls.length - 1]);
    }
    const maxVisible = Math.min(count, TRAY_CAPACITY);
    const recent = heldTieBalls.slice(-maxVisible);
    recent.forEach((ball, idx) => {
      ball.inGlobe = false;
      ball.onChute = false;
      ball.inTray = true;
      ball.mesh.visible = true;
      ball.mesh.position.set(getTraySlotX(idx), -0.82, 3.85);
      ball.quat.identity();
      ball.mesh.quaternion.copy(ball.quat);
    });
    if (count === 0) {
      // Nothing else to cover; caller restores drawn tray.
    } else {
      for (let i = 0; i < balls.length; i++) {
        const b = balls[i];
        if (drawnSet.has(b.number) && b.inTray) b.mesh.visible = false;
      }
    }
  }

  function launchBallOnChute(num, speed, drawnSet) {
    if (!threeReady || !Number.isInteger(num)) return;
    setHatchOpen(false, { notify: false });
    setSpinPhase('idle');
    const ball = balls.find((b) => b.number === num);
    if (!ball || (drawnSet && drawnSet.has(ball.number))) return;
    if (activeChuteBall && activeChuteBall !== ball) {
      if (!drawnSet || !drawnSet.has(activeChuteBall.number)) returnBallToGlobe(activeChuteBall);
      else activeChuteBall = null;
    }
    ball.inGlobe = false;
    ball.onChute = true;
    ball.inTray = false;
    ball.chuteT = 0;
    ball.chuteSpeed = typeof speed === 'number' ? speed : 0.32;
    ball.trayBounceTime = 0;
    ball.trayShiftT = 1;
    ball.mesh.visible = true;
    ball.mesh.position.copy(chuteCurve.getPointAt(0));
    activeChuteBall = ball;
  }

  function launchRandomTiebreakBall(speed, drawnSet) {
    if (!threeReady) return;
    setHatchOpen(false, { notify: false });
    setSpinPhase('idle');
    const candidates = balls.filter((b) => b.inGlobe && (!drawnSet || !drawnSet.has(b.number)) && !b.tieCovered);
    if (candidates.length === 0) return;
    if (activeChuteBall && activeChuteBall.tieCovered) restoreHeldTieBalls();
    const ball = candidates[Math.floor(Math.random() * candidates.length)];
    setTieCovered(ball);
    ball.inGlobe = false;
    ball.onChute = true;
    ball.inTray = false;
    ball.chuteT = 0;
    ball.chuteSpeed = typeof speed === 'number' ? speed : 0.32;
    ball.trayBounceTime = 0;
    ball.trayShiftT = 1;
    ball.mesh.visible = true;
    ball.mesh.position.copy(chuteCurve.getPointAt(0));
    activeChuteBall = ball;
  }

  function syncBallsFromState(syncState, drawn, drawnSet) {
    if (!threeReady) return;
    for (let i = 0; i < balls.length; i++) {
      const ball = balls[i];
      if (drawnSet.has(ball.number)) continue;
      if (activeChuteBall === ball) continue;
      if (ball.tieCovered) continue;
      if (!ball.inGlobe) returnBallToGlobe(ball);
    }

    const mainChuteNum = Number.isInteger(syncState.activeChuteNumber) ? syncState.activeChuteNumber : null;
    if (activeChuteBall && (drawnSet.has(activeChuteBall.number) || mainChuteNum !== activeChuteBall.number)) {
      if (!drawnSet.has(activeChuteBall.number) && mainChuteNum !== activeChuteBall.number && !activeChuteBall.tieCovered) {
        returnBallToGlobe(activeChuteBall);
      }
      if (!activeChuteBall.tieCovered) activeChuteBall = null;
    }
    if (mainChuteNum == null) {
      if (activeChuteBall && !activeChuteBall.tieCovered) activeChuteBall = null;
    } else if (!drawnSet.has(mainChuteNum)) {
      const ball = balls.find((b) => b.number === mainChuteNum);
      if (ball) {
        if (activeChuteBall !== ball) {
          ball.inGlobe = false;
          ball.onChute = true;
          ball.inTray = false;
          ball.trayBounceTime = 0;
          ball.mesh.visible = true;
          ball.chuteT = typeof syncState.activeChuteT === 'number'
            ? Math.max(0, Math.min(0.99, syncState.activeChuteT))
            : 0;
          ball.chuteSpeed = typeof syncState.activeChuteSpeed === 'number' ? syncState.activeChuteSpeed : 0.32;
        }
        activeChuteBall = ball;
      }
    }

    layoutTray(drawn, { animate: true });
  }

  function burstConfetti(count = 70, origin = new THREE.Vector3(0, 1.0, 3.6)) {
    if (!threeReady) return;
    for (let i = 0; i < count; i++) {
      const mat = confettiMats[Math.floor(Math.random() * confettiMats.length)];
      const mesh = new THREE.Mesh(confettiGeo, mat);
      mesh.position.copy(origin);
      mesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
      scene.add(mesh);

      confettiParticles.push({
        mesh,
        life: 1.8 + Math.random() * 1.4,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 6.5,
          3.2 + Math.random() * 4.8,
          (Math.random() - 0.5) * 5.0
        ),
        rotVel: new THREE.Vector3(
          (Math.random() - 0.5) * 12,
          (Math.random() - 0.5) * 12,
          (Math.random() - 0.5) * 12
        ),
      });
    }
  }

  function applyResponsiveCamera(resetOrbit = false) {
    if (!container || !camera || !renderer) return;
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    const aspect = w / Math.max(1, h);

    camera.aspect = aspect;

    if (mode === 'projector') {
      if (aspect < 1.1) {
        camera.fov = 44;
        DEFAULT_CAM_POS.set(0.3, 3.6, 15.2);
        DEFAULT_CAM_TARGET.set(0, 1.25, 0.15);
      } else {
        camera.fov = 38;
        DEFAULT_CAM_POS.set(0.35, 3.45, 12.6);
        DEFAULT_CAM_TARGET.set(0, 1.35, 0);
      }
      camera.position.copy(DEFAULT_CAM_POS);
      camera.lookAt(DEFAULT_CAM_TARGET);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      return;
    }

    if (aspect < 0.85) {
      const zoomFactor = Math.max(1.0, 0.95 / aspect);
      camera.fov = 48;
      DEFAULT_CAM_POS.set(0.2, 3.4, Math.min(22.5, 16.5 * zoomFactor));
      DEFAULT_CAM_TARGET.set(0, 1.1, 0.25);
      if (controls) controls.maxDistance = 28;
    } else if (aspect < 1.25) {
      camera.fov = 44;
      DEFAULT_CAM_POS.set(0.3, 3.5, 15.8);
      DEFAULT_CAM_TARGET.set(0, 1.2, 0.15);
      if (controls) controls.maxDistance = 25;
    } else {
      camera.fov = 40;
      DEFAULT_CAM_POS.set(0.4, 3.6, 13.8);
      DEFAULT_CAM_TARGET.set(0, 1.35, 0);
      if (controls) controls.maxDistance = 22;
    }

    if (resetOrbit) {
      camera.position.copy(DEFAULT_CAM_POS);
      if (controls) controls.target.copy(DEFAULT_CAM_TARGET);
    }
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    if (controls) controls.update();
  }

  function stepSinglePhysicsSubstep(subDt, activeBalls) {
    const preset = getCurrentWeightPreset();
    const maxWallSpeed = preset.maxWallTangentialRatio * Math.sqrt(Math.abs(preset.gravity) * PHYS_INNER_R);
    const effectiveWallOmega = Math.max(-maxWallSpeed / PHYS_INNER_R, Math.min(maxWallSpeed / PHYS_INNER_R, globeAngularVel));
    const isSpinningFast = Math.abs(globeAngularVel) > 0.75;

    const inertiaRate = Math.abs(targetAngularVel) > Math.abs(globeAngularVel) ? 2.1 : 0.95;
    globeAngularVel += (targetAngularVel - globeAngularVel) * Math.min(1, subDt * inertiaRate);
    const angleDelta = globeAngularVel * subDt;
    globeGroup.rotation.x += angleDelta;
    crankGroup.rotation.x += angleDelta;
    if (spinPhase === 'free' && freeSpinRemaining !== null) {
      freeSpinRemaining -= Math.abs(angleDelta);
      if (freeSpinRemaining <= 0) {
        freeSpinRemaining = null;
        spinPhase = 'idle';
        applySpinTargetFromPhase();
        freeSpinCompletedPending = true;
      }
    }

    const targetHatchAngle = hatchOpen ? 1.38 : 0;
    hatchAngle += (targetHatchAngle - hatchAngle) * Math.min(1, subDt * 12);
    hatchPivot.rotation.x = hatchAngle;

    if (hatchOpen) hatchOpenTime += subDt;

    const globeRotX = globeGroup.rotation.x;
    const allowLocalHatchExit = mode === 'interactive';
    hatchCandidatesBuffer.length = 0;

    for (let i = 0; i < activeBalls.length; i++) {
      const b = activeBalls[i];
      if (!b.inGlobe) continue;

      b.vel.y += preset.gravity * subDt;

      if (isSpinningFast && b.localPos.y > 0.28) {
        const rYZ = Math.hypot(b.localPos.y, b.localPos.z);
        if (rYZ > PHYS_INNER_R * 0.72) {
          const release = preset.tumbleImpulse * (0.55 + Math.min(1.0, b.localPos.y / PHYS_INNER_R));
          b.vel.y -= release * 1.45 * subDt;
          b.vel.z -= (b.localPos.z / rYZ) * release * 1.15 * subDt;
          b.vel.x += Math.sin(b.number * 2.17 + globeRotX * 3.1) * release * 1.35 * subDt;
        }
      }

      if (hatchOpen && hatchOpenTime > 3.0) {
        const toHatchX = HATCH_LOCAL_POS.x - b.localPos.x;
        const toHatchY = HATCH_LOCAL_POS.y - b.localPos.y;
        const toHatchZ = HATCH_LOCAL_POS.z - b.localPos.z;
        const pull = Math.min(12.5, (hatchOpenTime - 3.0) * 3.8);
        const distToHatch = Math.sqrt(toHatchX * toHatchX + toHatchY * toHatchY + toHatchZ * toHatchZ) + 0.01;
        b.vel.x += (toHatchX / distToHatch) * pull * subDt;
        b.vel.y += (toHatchY / distToHatch) * pull * subDt;
        b.vel.z += (toHatchZ / distToHatch) * pull * subDt;
      }

      b.vel.multiplyScalar(preset.airDrag);
      b.angVel.multiplyScalar(preset.rollingDrag);
      b.localPos.addScaledVector(b.vel, subDt);

      if (allowLocalHatchExit && hatchOpen && !activeChuteBall) {
        const dx = b.localPos.x - HATCH_LOCAL_POS.x;
        const dz = b.localPos.z - HATCH_LOCAL_POS.z;
        const horizDist = Math.sqrt(dx * dx + dz * dz);
        if (horizDist < HATCH_OPEN_RADIUS && b.localPos.y < HATCH_LOCAL_POS.y + 0.42) {
          hatchCandidatesBuffer.push(b);
        }
      }
    }

    if (hatchCandidatesBuffer.length > 0 && allowLocalHatchExit && hatchOpen && !activeChuteBall) {
      const chosen = hatchCandidatesBuffer[Math.floor(Math.random() * hatchCandidatesBuffer.length)];
      setHatchOpen(false);
      chosen.inGlobe = false;
      chosen.onChute = true;
      chosen.chuteT = 0;
      chosen.chuteSpeed = Math.max(0.32, chosen.vel.length() * 0.14);
      activeChuteBall = chosen;
      setSpinPhase('idle');
      if (typeof hooks.onChuteExit === 'function') hooks.onChuteExit(chosen.number, chosen.chuteSpeed);
    }

    const activeBaffleSegs = BAFFLE_SEGMENTS[settings.baffleShape] || BAFFLE_SEGMENTS.reta;
    const rotCos = Math.cos(globeRotX);
    const rotSin = Math.sin(globeRotX);
    const isTriXY = settings.baffleShape === 'triangular';
    const isPlate3D = settings.baffleShape === 'obliqua' || settings.baffleShape === 'escalonada';

    for (let iter = 0; iter < 2; iter++) {
      for (let i = 0; i < activeBalls.length; i++) {
        const b = activeBalls[i];
        if (!b.inGlobe) continue;

        if (isPlate3D) {
          const lx = b.localPos.x;
          const ly = b.localPos.y * rotCos + b.localPos.z * rotSin;
          const lz = -b.localPos.y * rotSin + b.localPos.z * rotCos;

          for (let k = 0; k < activeBaffleSegs.length; k++) {
            const p = activeBaffleSegs[k];
            const dx = lx - p.cx;
            const dy = ly - p.cy;
            const dz = lz - p.cz;
            const pu = dx * p.ux + dy * p.uy + dz * p.uz;
            const pv = dx * p.vx + dy * p.vy + dz * p.vz;
            const cpu = Math.max(-p.halfW, Math.min(p.halfW, pu));
            const cpv = Math.max(-p.halfD, Math.min(p.halfD, pv));
            const diffX = dx - (p.ux * cpu + p.vx * cpv);
            const diffY = dy - (p.uy * cpu + p.vy * cpv);
            const diffZ = dz - (p.uz * cpu + p.vz * cpv);
            const distSq = diffX * diffX + diffY * diffY + diffZ * diffZ;

            if (distSq < PHYS_HALF_BAFFLE_T * PHYS_HALF_BAFFLE_T && distSq > 1e-10) {
              const dist = Math.sqrt(distSq);
              const lnx = diffX / dist;
              const lny = diffY / dist;
              const lnz = diffZ / dist;
              const push = PHYS_HALF_BAFFLE_T - dist;

              const wnx = lnx;
              const wny = lny * rotCos - lnz * rotSin;
              const wnz = lny * rotSin + lnz * rotCos;

              b.localPos.x += wnx * push;
              b.localPos.y += wny * push;
              b.localPos.z += wnz * push;

              _vWallVel.set(0, -effectiveWallOmega * b.localPos.z, effectiveWallOmega * b.localPos.y);
              _vRelVel.copy(b.vel).sub(_vWallVel);

              const vn = _vRelVel.x * wnx + _vRelVel.y * wny + _vRelVel.z * wnz;
              if (vn < 0) {
                const jn = -(1 + preset.restitutionWall) * vn;
                b.vel.x += wnx * jn;
                b.vel.y += wny * jn;
                b.vel.z += wnz * jn;

                _vBaffleNormal.set(wnx, wny, wnz);
                _vTangent.copy(_vRelVel).addScaledVector(_vBaffleNormal, -vn);
                const vtLen = _vTangent.length();
                if (vtLen > 0.001) {
                  _vTangent.divideScalar(vtLen);
                  const jt = Math.min(vtLen * 0.40, jn * preset.frictionWall);
                  b.vel.addScaledVector(_vTangent, -jt);
                  _vCross.crossVectors(_vBaffleNormal, _vTangent).multiplyScalar(jt * PHYS_INV_BALL_R * 0.85);
                  b.angVel.add(_vCross);
                }
                if (iter === 0 && -vn > 1.5 && typeof hooks.onBallClack === 'function') {
                  hooks.onBallClack(Math.min(1, -vn / 6.0));
                }
              }
            }
          }
        } else if (isTriXY) {
          // Posição da bola no referencial local do globo (rotação -globeRotX em torno de X)
          const lx = b.localPos.x;
          const ly = b.localPos.y * rotCos + b.localPos.z * rotSin;
          const lz = -b.localPos.y * rotSin + b.localPos.z * rotCos;

          for (let k = 0; k < activeBaffleSegs.length; k++) {
            const seg = activeBaffleSegs[k];
            if (Math.abs(lz) > seg.halfDepthZ + BALL_RADIUS) continue;

            const proj = (lx - seg.midX) * seg.dirX + (ly - seg.midY) * seg.dirY;
            const clampedProj = Math.max(-seg.halfLen, Math.min(seg.halfLen, proj));
            const diffX = lx - (seg.midX + seg.dirX * clampedProj);
            const diffY = ly - (seg.midY + seg.dirY * clampedProj);
            const distSq = diffX * diffX + diffY * diffY;

            if (distSq < PHYS_HALF_BAFFLE_T * PHYS_HALF_BAFFLE_T && distSq > 1e-10) {
              const dist = Math.sqrt(distSq);
              const lnx = diffX / dist;
              const lny = diffY / dist;
              const push = PHYS_HALF_BAFFLE_T - dist;

              // Normal de volta ao referencial da cena (rotação +globeRotX em torno de X)
              const wnx = lnx;
              const wny = lny * rotCos;
              const wnz = lny * rotSin;

              b.localPos.x += wnx * push;
              b.localPos.y += wny * push;
              b.localPos.z += wnz * push;

              _vWallVel.set(0, -effectiveWallOmega * b.localPos.z, effectiveWallOmega * b.localPos.y);
              _vRelVel.copy(b.vel).sub(_vWallVel);

              const vn = _vRelVel.x * wnx + _vRelVel.y * wny + _vRelVel.z * wnz;
              if (vn < 0) {
                const jn = -(1 + preset.restitutionWall) * vn;
                b.vel.x += wnx * jn;
                b.vel.y += wny * jn;
                b.vel.z += wnz * jn;

                _vBaffleNormal.set(wnx, wny, wnz);
                _vTangent.copy(_vRelVel).addScaledVector(_vBaffleNormal, -vn);
                const vtLen = _vTangent.length();
                if (vtLen > 0.001) {
                  _vTangent.divideScalar(vtLen);
                  const jt = Math.min(vtLen * 0.40, jn * preset.frictionWall);
                  b.vel.addScaledVector(_vTangent, -jt);
                  _vCross.crossVectors(_vBaffleNormal, _vTangent).multiplyScalar(jt * PHYS_INV_BALL_R * 0.85);
                  b.angVel.add(_vCross);
                }
                if (iter === 0 && -vn > 1.5 && typeof hooks.onBallClack === 'function') {
                  hooks.onBallClack(Math.min(1, -vn / 6.0));
                }
              }
            }
          }

          // Colisão bola–cápsula com os 4 pinos misturadores inclinados 3D
          for (let k = 0; k < MIXING_PINS.length; k++) {
            const p = MIXING_PINS[k];
            const t = Math.max(0, Math.min(1, ((lx - p.ax) * p.dx + (ly - p.ay) * p.dy + (lz - p.az) * p.dz) / p.lenSq));
            const diffX = lx - (p.ax + p.dx * t);
            const diffY = ly - (p.ay + p.dy * t);
            const diffZ = lz - (p.az + p.dz * t);
            const distSq = diffX * diffX + diffY * diffY + diffZ * diffZ;

            if (distSq < MIXING_PIN_CONTACT_DIST_SQ && distSq > 1e-10) {
              const dist = Math.sqrt(distSq);
              const lnx = diffX / dist;
              const lny = diffY / dist;
              const lnz = diffZ / dist;
              const push = MIXING_PIN_CONTACT_DIST - dist;

              const wnx = lnx;
              const wny = lny * rotCos - lnz * rotSin;
              const wnz = lny * rotSin + lnz * rotCos;

              b.localPos.x += wnx * push;
              b.localPos.y += wny * push;
              b.localPos.z += wnz * push;

              _vWallVel.set(0, -effectiveWallOmega * b.localPos.z, effectiveWallOmega * b.localPos.y);
              _vRelVel.copy(b.vel).sub(_vWallVel);

              const vn = _vRelVel.x * wnx + _vRelVel.y * wny + _vRelVel.z * wnz;
              if (vn < 0) {
                const jn = -(1 + preset.restitutionWall) * vn;
                b.vel.x += wnx * jn;
                b.vel.y += wny * jn;
                b.vel.z += wnz * jn;

                _vBaffleNormal.set(wnx, wny, wnz);
                _vTangent.copy(_vRelVel).addScaledVector(_vBaffleNormal, -vn);
                const vtLen = _vTangent.length();
                if (vtLen > 0.001) {
                  _vTangent.divideScalar(vtLen);
                  const jt = Math.min(vtLen * 0.35, jn * preset.frictionWall);
                  b.vel.addScaledVector(_vTangent, -jt);
                  _vCross.crossVectors(_vBaffleNormal, _vTangent).multiplyScalar(jt * PHYS_INV_BALL_R * 0.85);
                  b.angVel.add(_vCross);
                }
                if (iter === 0 && -vn > 1.5 && typeof hooks.onBallClack === 'function') {
                  hooks.onBallClack(Math.min(1, -vn / 6.0));
                }
              }
            }
          }
        } else if (Math.abs(b.localPos.x) <= PHYS_HALF_BAFFLE_W) {
          for (let k = 0; k < activeBaffleSegs.length; k++) {
            const seg = activeBaffleSegs[k];
            const my = seg.midY * rotCos - seg.midZ * rotSin;
            const mz = seg.midY * rotSin + seg.midZ * rotCos;
            const dy = seg.dirY * rotCos - seg.dirZ * rotSin;
            const dz = seg.dirY * rotSin + seg.dirZ * rotCos;

            const proj = (b.localPos.y - my) * dy + (b.localPos.z - mz) * dz;
            const clampedProj = Math.max(-seg.halfLen, Math.min(seg.halfLen, proj));
            const diffY = b.localPos.y - (my + dy * clampedProj);
            const diffZ = b.localPos.z - (mz + dz * clampedProj);
            const distSq = diffY * diffY + diffZ * diffZ;

            if (distSq < PHYS_HALF_BAFFLE_T * PHYS_HALF_BAFFLE_T && distSq > 1e-10) {
              const dist = Math.sqrt(distSq);
              const nx = diffY / dist;
              const nz = diffZ / dist;
              const push = PHYS_HALF_BAFFLE_T - dist;
              b.localPos.y += nx * push;
              b.localPos.z += nz * push;

              _vWallVel.set(0, -effectiveWallOmega * b.localPos.z, effectiveWallOmega * b.localPos.y);
              _vRelVel.copy(b.vel).sub(_vWallVel);

              const vn = _vRelVel.y * nx + _vRelVel.z * nz;
              if (vn < 0) {
                const jn = -(1 + preset.restitutionWall) * vn;
                b.vel.y += nx * jn;
                b.vel.z += nz * jn;

                _vBaffleNormal.set(0, nx, nz);
                _vTangent.copy(_vRelVel).addScaledVector(_vBaffleNormal, -vn);
                const vtLen = _vTangent.length();
                if (vtLen > 0.001) {
                  _vTangent.divideScalar(vtLen);
                  const jt = Math.min(vtLen * 0.40, jn * preset.frictionWall);
                  b.vel.addScaledVector(_vTangent, -jt);
                  _vCross.crossVectors(_vBaffleNormal, _vTangent).multiplyScalar(jt * PHYS_INV_BALL_R * 0.85);
                  b.angVel.add(_vCross);
                }
                if (iter === 0 && -vn > 1.5 && typeof hooks.onBallClack === 'function') {
                  hooks.onBallClack(Math.min(1, -vn / 6.0));
                }
              }
            }
          }
        }

        const dist = b.localPos.length();
        if (dist > PHYS_INNER_R) {
          _vNormal.copy(b.localPos).divideScalar(dist);
          b.localPos.copy(_vNormal).multiplyScalar(PHYS_INNER_R);

          _vWallVel.set(0, -effectiveWallOmega * b.localPos.z, effectiveWallOmega * b.localPos.y);
          _vRelVel.copy(b.vel).sub(_vWallVel);

          const vn = _vRelVel.dot(_vNormal);
          if (vn > 0) {
            const jn = -(1 + preset.restitutionWall) * vn;
            b.vel.addScaledVector(_vNormal, jn);

            _vTangent.copy(_vRelVel).addScaledVector(_vNormal, -vn);
            const vtLen = _vTangent.length();
            if (vtLen > 0.001) {
              _vTangent.divideScalar(vtLen);
              const jt = Math.min(vtLen * 0.35, Math.abs(jn) * preset.frictionWall);
              b.vel.addScaledVector(_vTangent, -jt);
              _vCross.crossVectors(_vNormal, _vTangent).multiplyScalar(-jt * PHYS_INV_BALL_R * 0.9);
              b.angVel.add(_vCross);
            }

            if (iter === 0 && vn > 1.5 && typeof hooks.onBallClack === 'function') {
              hooks.onBallClack(Math.min(1, vn / 6.5));
            }
          }
        }
      }

      _physGridHead.fill(-1);
      for (let i = 0; i < activeBalls.length; i++) {
        const b = activeBalls[i];
        if (!b.inGlobe) continue;
        const gx = Math.min(PHYS_GRID_DIM - 1, Math.max(0, Math.floor((b.localPos.x + PHYS_GRID_EXTENT) / PHYS_CELL_SIZE)));
        const gy = Math.min(PHYS_GRID_DIM - 1, Math.max(0, Math.floor((b.localPos.y + PHYS_GRID_EXTENT) / PHYS_CELL_SIZE)));
        const gz = Math.min(PHYS_GRID_DIM - 1, Math.max(0, Math.floor((b.localPos.z + PHYS_GRID_EXTENT) / PHYS_CELL_SIZE)));
        const cell = (gx * PHYS_GRID_DIM + gy) * PHYS_GRID_DIM + gz;
        _physGridNext[i] = _physGridHead[cell];
        _physGridHead[cell] = i;
      }

      for (let i = 0; i < activeBalls.length; i++) {
        const a = activeBalls[i];
        if (!a.inGlobe) continue;
        const cx = Math.min(PHYS_GRID_DIM - 1, Math.max(0, Math.floor((a.localPos.x + PHYS_GRID_EXTENT) / PHYS_CELL_SIZE)));
        const cy = Math.min(PHYS_GRID_DIM - 1, Math.max(0, Math.floor((a.localPos.y + PHYS_GRID_EXTENT) / PHYS_CELL_SIZE)));
        const cz = Math.min(PHYS_GRID_DIM - 1, Math.max(0, Math.floor((a.localPos.z + PHYS_GRID_EXTENT) / PHYS_CELL_SIZE)));
        const x0 = Math.max(0, cx - 1);
        const x1 = Math.min(PHYS_GRID_DIM - 1, cx + 1);
        const y0 = Math.max(0, cy - 1);
        const y1 = Math.min(PHYS_GRID_DIM - 1, cy + 1);
        const z0 = Math.max(0, cz - 1);
        const z1 = Math.min(PHYS_GRID_DIM - 1, cz + 1);

        for (let nx = x0; nx <= x1; nx++) {
          for (let ny = y0; ny <= y1; ny++) {
            for (let nz = z0; nz <= z1; nz++) {
              let j = _physGridHead[(nx * PHYS_GRID_DIM + ny) * PHYS_GRID_DIM + nz];
              while (j !== -1) {
                if (j > i) {
                  const b = activeBalls[j];
                  if (b.inGlobe) {
                    const dx = b.localPos.x - a.localPos.x;
                    const dy = b.localPos.y - a.localPos.y;
                    const dz = b.localPos.z - a.localPos.z;
                    const dSq = dx * dx + dy * dy + dz * dz;

                    if (dSq > 0.00001 && dSq < PHYS_MIN_DIST_SQ) {
                      const d = Math.sqrt(dSq);
                      const nx2 = dx / d;
                      const ny2 = dy / d;
                      const nz2 = dz / d;
                      const overlap = (PHYS_MIN_DIST - d) * 0.5;

                      a.localPos.x -= nx2 * overlap;
                      a.localPos.y -= ny2 * overlap;
                      a.localPos.z -= nz2 * overlap;
                      b.localPos.x += nx2 * overlap;
                      b.localPos.y += ny2 * overlap;
                      b.localPos.z += nz2 * overlap;

                      const rvx = b.vel.x - a.vel.x;
                      const rvy = b.vel.y - a.vel.y;
                      const rvz = b.vel.z - a.vel.z;
                      const relNormal = rvx * nx2 + rvy * ny2 + rvz * nz2;

                      if (relNormal < 0) {
                        const jn = -(1 + preset.restitutionBall) * relNormal * 0.5;
                        a.vel.x -= jn * nx2;
                        a.vel.y -= jn * ny2;
                        a.vel.z -= jn * nz2;
                        b.vel.x += jn * nx2;
                        b.vel.y += jn * ny2;
                        b.vel.z += jn * nz2;

                        _vNormal.set(nx2, ny2, nz2);
                        _vRelVel.set(rvx, rvy, rvz);
                        _vTangent.copy(_vRelVel).addScaledVector(_vNormal, -relNormal);
                        const vtLen = _vTangent.length();
                        if (vtLen > 0.001) {
                          _vTangent.divideScalar(vtLen);
                          const jt = Math.min(vtLen * 0.35, jn * preset.frictionBall);
                          a.vel.addScaledVector(_vTangent, jt * 0.5);
                          b.vel.addScaledVector(_vTangent, -jt * 0.5);

                          _vCross.crossVectors(_vNormal, _vTangent).multiplyScalar(jt * PHYS_INV_BALL_R * 0.6);
                          a.angVel.add(_vCross);
                          b.angVel.sub(_vCross);
                        }

                        if (iter === 0 && -relNormal > 1.7 && typeof hooks.onBallClack === 'function') {
                          hooks.onBallClack(Math.min(1, -relNormal / 6.5));
                        }
                      }
                    }
                  }
                }
                j = _physGridNext[j];
              }
            }
          }
        }
      }
    }
  }

  function stepPhysics(dt) {
    activeBallsBuffer.length = 0;
    for (let i = 0; i < balls.length; i++) {
      if (balls[i].inGlobe) activeBallsBuffer.push(balls[i]);
    }

    physicsAccumulator += Math.min(dt, FIXED_DT * MAX_PHYSICS_TICKS_PER_FRAME);
    let ticks = 0;
    while (physicsAccumulator >= FIXED_DT && ticks < MAX_PHYSICS_TICKS_PER_FRAME) {
      const subDt = FIXED_DT / SUB_STEPS;
      for (let s = 0; s < SUB_STEPS; s++) {
        stepSinglePhysicsSubstep(subDt, activeBallsBuffer);
      }
      physicsAccumulator -= FIXED_DT;
      ticks++;
    }
    if (physicsAccumulator > FIXED_DT) {
      physicsAccumulator = FIXED_DT;
    }

    if (freeSpinCompletedPending) {
      freeSpinCompletedPending = false;
      if (typeof hooks.onFreeSpinComplete === 'function') hooks.onFreeSpinComplete();
    }

    if (typeof hooks.onGlobeSpin === 'function') {
      hooks.onGlobeSpin(globeAngularVel, activeBallsBuffer.length);
    }

    for (let i = 0; i < balls.length; i++) {
      const b = balls[i];
      if (!b.inGlobe) continue;
      b.mesh.position.copy(GLOBE_CENTER).add(b.localPos);

      const omegaLen = b.angVel.length();
      if (omegaLen > 0.001) {
        _vAxis.copy(b.angVel).divideScalar(omegaLen);
        _qStep.setFromAxisAngle(_vAxis, omegaLen * dt);
        b.quat.premultiply(_qStep).normalize();
        b.mesh.quaternion.copy(b.quat);
      }
    }

    if (activeChuteBall && activeChuteBall.onChute) {
      const tangent = chuteCurve.getTangentAt(Math.min(0.999, activeChuteBall.chuteT));
      const slopeAccel = Math.max(0.55, -tangent.y) * 3.1;
      activeChuteBall.chuteSpeed += slopeAccel * dt;
      activeChuteBall.chuteT += activeChuteBall.chuteSpeed * dt;

      if (activeChuteBall.chuteT >= 1) {
        activeChuteBall.chuteT = 1;
        activeChuteBall.onChute = false;
        activeChuteBall.inTray = true;
        activeChuteBall.trayBounceTime = 0.001;

        const arrivedBall = activeChuteBall;
        const isTieCapture = arrivedBall.tieCovered || !!(typeof hooks.isTieGloboCapturing === 'function' && hooks.isTieGloboCapturing());
        if (arrivedBall.tieCovered) {
          const slotIdx = Math.min(heldTieBalls.length - 1, TRAY_CAPACITY - 1);
          arrivedBall.mesh.position.set(getTraySlotX(Math.max(0, slotIdx)), -0.82, 3.85);
        } else {
          arrivedBall.mesh.position.set(getTraySlotX(TRAY_CAPACITY - 1), -0.82, 3.85);
        }
        arrivedBall.quat.identity();
        arrivedBall.mesh.quaternion.copy(arrivedBall.quat);
        activeChuteBall = null;

        if (typeof hooks.onTrayLand === 'function') hooks.onTrayLand();
        if (typeof hooks.onBallArrived === 'function') hooks.onBallArrived(arrivedBall.number, isTieCapture);
      } else {
        const pos = chuteCurve.getPointAt(activeChuteBall.chuteT);
        activeChuteBall.mesh.position.copy(pos);
        _vAxis.set(tangent.z, 0, -tangent.x).normalize();
        _qStep.setFromAxisAngle(_vAxis, (activeChuteBall.chuteSpeed * dt * 6.5) / BALL_RADIUS);
        activeChuteBall.quat.premultiply(_qStep).normalize();
        activeChuteBall.mesh.quaternion.copy(activeChuteBall.quat);
      }
    }

    for (let i = 0; i < balls.length; i++) {
      const b = balls[i];
      if (b.inTray && b.trayBounceTime > 0) {
        b.trayBounceTime += dt;
        if (b.trayBounceTime < 0.55) {
          const amp = Math.exp(-b.trayBounceTime * 9.8) * 0.12;
          b.mesh.position.y = -0.82 + Math.abs(Math.sin(b.trayBounceTime * 19)) * amp;
        } else {
          b.mesh.position.y = -0.82;
          b.trayBounceTime = 0;
        }
      }
      if (b.inTray && b.trayShiftT < 1) {
        b.trayShiftT = Math.min(1, b.trayShiftT + dt / 0.22);
        const eased = 1 - Math.pow(1 - b.trayShiftT, 3);
        b.mesh.position.x = b.trayFromX + (b.trayToX - b.trayFromX) * eased;
        if (b.trayShiftT >= 1) b.mesh.position.x = b.trayToX;
      }
    }

    for (let i = confettiParticles.length - 1; i >= 0; i--) {
      const p = confettiParticles[i];
      p.life -= dt;
      if (p.life <= 0) {
        scene.remove(p.mesh);
        confettiParticles.splice(i, 1);
        continue;
      }
      p.vel.y -= 6.2 * dt;
      p.vel.x *= 0.985;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += p.rotVel.x * dt;
      p.mesh.rotation.y += p.rotVel.y * dt;
      p.mesh.rotation.z += p.rotVel.z * dt;
    }
  }

  function initScene() {
    if (!container) return false;
    try {
      const webglProbeCanvas = document.createElement('canvas');
      const webglSupported = !!(window.WebGLRenderingContext && (
        webglProbeCanvas.getContext('webgl2') ||
        webglProbeCanvas.getContext('webgl') ||
        webglProbeCanvas.getContext('experimental-webgl')
      ));
      if (!webglSupported) throw new Error('Contexto WebGL não suportado neste navegador/dispositivo.');
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    } catch (err) {
      showWebGLFallback(container, fallbackMessage);
      if (throwOnWebGLFailure) {
        const webglError = new Error('WebGL indisponível — inicialização do globo 3D interrompida.');
        webglError.cause = err;
        throw webglError;
      }
      return false;
    }

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x070a14);
    scene.fog = new THREE.FogExp2(0x070a14, 0.028);

    camera = new THREE.PerspectiveCamera(40, container.clientWidth / Math.max(1, container.clientHeight), 0.1, 100);
    camera.position.copy(DEFAULT_CAM_POS);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    container.appendChild(renderer.domElement);

    if (mode === 'interactive' && OrbitControlsClass) {
      controls = new OrbitControlsClass(camera, renderer.domElement);
      controls.enableDamping = true;
      controls.dampingFactor = 0.06;
      controls.target.copy(DEFAULT_CAM_TARGET);
      controls.minDistance = 6.5;
      controls.maxDistance = 26;
      controls.maxPolarAngle = Math.PI * 0.49;
      controls.minPolarAngle = 0.25;
    }

    applyResponsiveCamera(true);

    // Iluminação de estúdio + luzes de festa
    const ambientLight = new THREE.AmbientLight(0xdbeafe, 0.55);
    scene.add(ambientLight);

    const hemiLight = new THREE.HemisphereLight(0xfef3c7, 0x0f172a, 0.65);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfffbeb, 1.85);
    keyLight.position.set(6, 11, 8);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 30;
    keyLight.shadow.camera.left = -8;
    keyLight.shadow.camera.right = 8;
    keyLight.shadow.camera.top = 8;
    keyLight.shadow.camera.bottom = -6;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x60a5fa, 0.95);
    rimLight.position.set(-7, 6, -6);
    scene.add(rimLight);

    const partyLightSpecs = [
      { color: 0xf59e0b, radius: 6.5, y: 4.5, speed: 0.45, angle: 0 },
      { color: 0xec4899, radius: 7.2, y: 3.2, speed: -0.35, angle: 2.1 },
      { color: 0x38bdf8, radius: 6.8, y: 5.0, speed: 0.30, angle: 4.2 },
    ];
    partyLights = partyLightSpecs.map((spec) => {
      const light = new THREE.PointLight(spec.color, 18, 22, 1.8);
      light.position.set(Math.cos(spec.angle) * spec.radius, spec.y, Math.sin(spec.angle) * spec.radius);
      scene.add(light);
      return { ...spec, light };
    });

    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe6edf5, metalness: 0.94, roughness: 0.14 });
    const brushedSteelMat = new THREE.MeshStandardMaterial({ color: 0xa6b2c2, metalness: 0.86, roughness: 0.28 });
    const blackCapMat = new THREE.MeshStandardMaterial({ color: 0x161920, metalness: 0.16, roughness: 0.50 });
    const boardBlueMat = new THREE.MeshStandardMaterial({ color: 0x163d86, metalness: 0.12, roughness: 0.42 });

    // Chão / Palco
    const stageMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(16, 16, 0.4, 64),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.45, roughness: 0.32 })
    );
    stageMesh.position.y = -2.0;
    stageMesh.receiveShadow = true;
    scene.add(stageMesh);

    const stageRing = new THREE.Mesh(
      new THREE.TorusGeometry(6.2, 0.04, 16, 100),
      new THREE.MeshBasicMaterial({ color: 0x60a5fa, transparent: true, opacity: 0.45 })
    );
    stageRing.rotation.x = Math.PI / 2;
    stageRing.position.y = -1.78;
    scene.add(stageRing);

    // Bokeh luminoso festivo ao fundo
    bokehGroup = new THREE.Group();
    const bokehGeo = new THREE.SphereGeometry(0.14, 10, 10);
    const bokehColors = [0xf59e0b, 0x38bdf8, 0xf43f5e, 0x22c55e, 0xa855f7];
    const bokehMats = bokehColors.map((c) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.28 }));
    for (let i = 0; i < 36; i++) {
      const sprite = new THREE.Mesh(bokehGeo, bokehMats[i % bokehMats.length]);
      const angle = (i / 36) * Math.PI * 2 + Math.random() * 0.4;
      const dist = 9 + Math.random() * 7;
      const baseY = -0.5 + Math.random() * 8.5;
      sprite.position.set(Math.cos(angle) * dist, baseY, -4 - Math.random() * 9);
      sprite.scale.setScalar(0.6 + Math.random() * 1.6);
      sprite.userData = { baseY, speed: 0.6 + Math.random() * 0.8, phase: Math.random() * Math.PI * 2 };
      bokehGroup.add(sprite);
    }
    scene.add(bokehGroup);

    // Pedestal
    const baseGroup = new THREE.Group();
    const basePlinth = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.46, 5.2), boardBlueMat);
    basePlinth.position.set(0, -1.49, 0.9);
    basePlinth.castShadow = true;
    basePlinth.receiveShadow = true;
    baseGroup.add(basePlinth);

    const trimFront = new THREE.Mesh(new THREE.BoxGeometry(7.32, 0.06, 0.08), chromeMat);
    trimFront.position.set(0, -1.26, 3.52);
    const trimBack = trimFront.clone();
    trimBack.position.z = -1.72;
    const trimLeft = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 5.32), chromeMat);
    trimLeft.position.set(-3.62, -1.26, 0.9);
    const trimRight = trimLeft.clone();
    trimRight.position.x = 3.62;
    baseGroup.add(trimFront, trimBack, trimLeft, trimRight);

    [-3.12, 3.12].forEach((x) => {
      const legHeight = GLOBE_CENTER.y - (-1.24);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.095, legHeight, 16), chromeMat);
      leg.position.set(x, -1.24 + legHeight * 0.5, 0);
      leg.castShadow = true;
      baseGroup.add(leg);

      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.12, 20), brushedSteelMat);
      foot.position.set(x, -1.20, 0);
      baseGroup.add(foot);

      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.24, 20), chromeMat);
      hub.position.set(x, GLOBE_CENTER.y, 0);
      baseGroup.add(hub);
    });
    scene.add(baseGroup);

    // Globo cromado aramado
    globeGroup = new THREE.Group();
    globeGroup.position.copy(GLOBE_CENTER);
    scene.add(globeGroup);

    const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 7.6, 16), chromeMat);
    axle.rotation.z = Math.PI / 2;
    globeGroup.add(axle);

    for (const shape of VALID_BAFFLE_SHAPES) {
      baffleGroups[shape] = new THREE.Group();
      for (const seg of BAFFLE_SEGMENTS[shape]) {
        if (seg.plane === '3d') {
          const baffle = new THREE.Mesh(
            new THREE.BoxGeometry(seg.halfW * 2, BAFFLE_THICKNESS, seg.halfD * 2),
            brushedSteelMat
          );
          baffle.position.set(seg.cx, seg.cy, seg.cz);
          const basis = new THREE.Matrix4().makeBasis(
            new THREE.Vector3(seg.ux, seg.uy, seg.uz),
            new THREE.Vector3(seg.nx, seg.ny, seg.nz),
            new THREE.Vector3(seg.vx, seg.vy, seg.vz)
          );
          baffle.quaternion.setFromRotationMatrix(basis);
          baffle.castShadow = true;
          baffle.receiveShadow = true;
          baffleGroups[shape].add(baffle);
        } else if (seg.plane === 'xy') {
          const baffle = new THREE.Mesh(
            new THREE.BoxGeometry(seg.halfLen * 2, BAFFLE_THICKNESS, seg.halfDepthZ * 2),
            brushedSteelMat
          );
          baffle.position.set(seg.midX, seg.midY, 0);
          baffle.rotation.z = Math.atan2(seg.dirY, seg.dirX);
          baffle.castShadow = true;
          baffle.receiveShadow = true;
          baffleGroups[shape].add(baffle);
        } else {
          const baffle = new THREE.Mesh(
            new THREE.BoxGeometry(BAFFLE_WIDTH, BAFFLE_THICKNESS, seg.halfLen * 2),
            brushedSteelMat
          );
          baffle.position.set(0, seg.midY, seg.midZ);
          baffle.rotation.x = -Math.atan2(seg.dirY, seg.dirZ);
          baffle.castShadow = true;
          baffle.receiveShadow = true;
          baffleGroups[shape].add(baffle);
        }
      }
      globeGroup.add(baffleGroups[shape]);
    }

    // Pinos misturadores cilíndricos inclinados 3D (somente no modo triangular / Proposta 3)
    const pinUp = new THREE.Vector3(0, 1, 0);
    for (const p of MIXING_PINS) {
      const mesh = new THREE.Mesh(
        new THREE.CylinderGeometry(MIXING_PIN_RADIUS, MIXING_PIN_RADIUS, p.len, 12),
        brushedSteelMat
      );
      mesh.position.set((p.ax + p.bx) * 0.5, (p.ay + p.by) * 0.5, (p.az + p.bz) * 0.5);
      const dir = new THREE.Vector3(p.dx / p.len, p.dy / p.len, p.dz / p.len);
      mesh.quaternion.setFromUnitVectors(pinUp, dir);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      baffleGroups.triangular.add(mesh);
    }
    syncBaffleShapeVisual();

    const POLAR_CAP_RADIUS = 0.68;
    const POLAR_ANGLE = Math.asin(POLAR_CAP_RADIUS / GLOBE_RADIUS);
    const POLAR_Y = Math.cos(POLAR_ANGLE) * GLOBE_RADIUS;
    const meridianGeo = new THREE.TorusGeometry(GLOBE_RADIUS, 0.022, 8, 44, Math.PI - POLAR_ANGLE * 2);
    for (let i = 0; i < 24; i++) {
      const rib = new THREE.Mesh(meridianGeo, chromeMat);
      rib.rotation.y = (i / 24) * Math.PI * 2;
      rib.rotation.z = -Math.PI / 2 + POLAR_ANGLE;
      globeGroup.add(rib);
    }

    const equatorRing = new THREE.Mesh(new THREE.TorusGeometry(GLOBE_RADIUS + 0.02, 0.072, 12, 72), chromeMat);
    equatorRing.rotation.x = Math.PI / 2;
    equatorRing.castShadow = true;
    globeGroup.add(equatorRing);

    const topCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.62, POLAR_CAP_RADIUS + 0.10, 0.09, 32), chromeMat);
    topCollar.position.y = POLAR_Y - 0.01;
    topCollar.castShadow = true;
    globeGroup.add(topCollar);

    const topBlackCap = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.50, 0.18, 32), blackCapMat);
    topBlackCap.position.y = POLAR_Y + 0.11;
    topBlackCap.castShadow = true;
    globeGroup.add(topBlackCap);

    const bottomCollar = new THREE.Mesh(new THREE.CylinderGeometry(POLAR_CAP_RADIUS + 0.06, 0.48, 0.07, 32), chromeMat);
    bottomCollar.position.y = -POLAR_Y + 0.01;
    bottomCollar.castShadow = true;
    globeGroup.add(bottomCollar);

    // Manivela lateral
    crankGroup = new THREE.Group();
    crankGroup.position.set(3.52, GLOBE_CENTER.y, 0);
    const crankArm = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.92, 12), chromeMat);
    crankArm.position.set(0, 0.44, 0);
    crankGroup.add(crankArm);
    const crankHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.56, 14), brushedSteelMat);
    crankHandle.rotation.z = Math.PI / 2;
    crankHandle.position.set(0.28, 0.88, 0);
    crankGroup.add(crankHandle);
    scene.add(crankGroup);

    // Calha curva metálica e portinhola
    chuteCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, GLOBE_CENTER.y - GLOBE_RADIUS - 0.08, 0.46),
      new THREE.Vector3(0, -0.25, 1.85),
      new THREE.Vector3(0, -0.78, 2.95),
      new THREE.Vector3(0, -0.96, 3.65),
    ]);

    const spoutNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.34, 0.44, 28, 1, true), chromeMat);
    spoutNeck.position.set(0, GLOBE_CENTER.y - GLOBE_RADIUS - 0.28, 0.42);
    spoutNeck.castShadow = true;
    scene.add(spoutNeck);

    const hatchRing = new THREE.Mesh(new THREE.TorusGeometry(0.39, 0.045, 12, 32), chromeMat);
    hatchRing.position.set(0, GLOBE_CENTER.y - GLOBE_RADIUS - 0.07, 0.42);
    hatchRing.rotation.x = Math.PI / 2 - 0.12;
    scene.add(hatchRing);

    hatchPivot = new THREE.Group();
    hatchPivot.position.set(0, GLOBE_CENTER.y - GLOBE_RADIUS - 0.48, 0.04);
    const hatchDoor = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.05, 24), brushedSteelMat);
    hatchDoor.position.set(0, 0, 0.38);
    hatchDoor.castShadow = true;
    hatchPivot.add(hatchDoor);
    const latchLever = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.36), chromeMat);
    latchLever.position.set(-0.42, 0.12, 0.26);
    latchLever.rotation.x = -0.35;
    hatchPivot.add(latchLever);
    scene.add(hatchPivot);

    const chuteTube = new THREE.Mesh(
      new THREE.TubeGeometry(chuteCurve, 28, 0.33, 12, false),
      new THREE.MeshStandardMaterial({ color: 0xdbe4ee, metalness: 0.72, roughness: 0.22, transparent: true, opacity: 0.34 })
    );
    chuteTube.castShadow = true;
    scene.add(chuteTube);

    // Bandeja coletora
    const trayGroup = new THREE.Group();
    trayGroup.position.set(0, -1.16, 3.85);
    const trayFrame = new THREE.Mesh(new THREE.BoxGeometry(2.68, 0.20, 1.24), chromeMat);
    trayFrame.castShadow = true;
    trayFrame.receiveShadow = true;
    trayGroup.add(trayFrame);
    const trayBed = new THREE.Mesh(new THREE.BoxGeometry(2.44, 0.10, 1.02), blackCapMat);
    trayBed.position.y = 0.08;
    trayBed.receiveShadow = true;
    trayGroup.add(trayBed);
    scene.add(trayGroup);

    // Confetes 3D
    confettiGeo = new THREE.PlaneGeometry(0.14, 0.08);
    confettiMats = [0xf59e0b, 0x2563eb, 0xdc2626, 0x16a34a, 0xec4899, 0x38bdf8, 0xfef08a]
      .map((c) => new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide }));

    // Resize robusto
    let lastAspectBucket = (container.clientWidth / Math.max(1, container.clientHeight)) < 0.85 ? 'portrait' : 'landscape';
    const handleContainerResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      const bucket = (w / Math.max(1, h)) < 0.85 ? 'portrait' : 'landscape';
      const switchedOrientation = bucket !== lastAspectBucket;
      lastAspectBucket = bucket;
      applyResponsiveCamera(switchedOrientation);
    };
    window.addEventListener('resize', handleContainerResize);
    window.addEventListener('orientationchange', () => setTimeout(() => applyResponsiveCamera(true), 180));
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(handleContainerResize);
      ro.observe(container);
    }

    threeReady = true;
    applyTheme(settings.theme);
    initBalls();
    applySpinTargetFromPhase();
    return true;
  }

  function animate() {
    if (!threeReady) return;
    if (!clock) clock = new THREE.Clock();
    const tick = () => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(clock.getDelta(), 0.05);
      elapsedTime += dt;

      if (mode === 'projector') {
        if (!reduceMotion) {
          camera.position.x = DEFAULT_CAM_POS.x + Math.sin(elapsedTime * 0.12) * 0.16;
          camera.position.y = DEFAULT_CAM_POS.y + Math.sin(elapsedTime * 0.09) * 0.06;
        } else {
          camera.position.copy(DEFAULT_CAM_POS);
        }
        camera.lookAt(DEFAULT_CAM_TARGET);
      }

      if (!reduceMotion) {
        for (let i = 0; i < partyLights.length; i++) {
          const p = partyLights[i];
          p.angle += p.speed * dt;
          p.light.position.set(Math.cos(p.angle) * p.radius, p.y, Math.sin(p.angle) * p.radius);
        }
        if (bokehGroup) {
          bokehGroup.children.forEach((s) => {
            s.position.y = s.userData.baseY + Math.sin(elapsedTime * s.userData.speed + s.userData.phase) * 0.45;
          });
        }
      }

      stepPhysics(dt);
      if (controls) controls.update();
      renderer.render(scene, camera);
    };
    tick();
  }

  function getActiveChuteInfo() {
    if (!activeChuteBall) return { number: null, speed: null, t: null };
    return {
      number: activeChuteBall.number,
      speed: activeChuteBall.chuteSpeed,
      t: activeChuteBall.chuteT,
    };
  }

  function isHatchOpen() {
    return hatchOpen;
  }

  function isReady() {
    return threeReady;
  }

  function resetCamera() {
    applyResponsiveCamera(true);
  }

  function clearChuteIfMatches(num) {
    if (activeChuteBall && activeChuteBall.number === num) activeChuteBall = null;
  }

  return {
    initScene,
    startLoop: animate,
    isReady,
    applyTheme,
    setSettings,
    getSettings,
    setSpinPhase,
    setHatchOpen,
    isHatchOpen,
    initBalls,
    layoutTray,
    hideDrawnBallsFromTray,
    layoutTieTray,
    releaseTieBalls,
    returnBallToGlobe,
    returnNumberToGlobe,
    restoreHeldTieBalls,
    syncCoveredTieBalls,
    syncBallsFromState,
    launchBallOnChute,
    launchRandomTiebreakBall,
    getActiveChuteInfo,
    clearChuteIfMatches,
    burstConfetti,
    resetCamera,
  };
}
