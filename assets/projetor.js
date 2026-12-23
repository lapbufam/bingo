import * as THREE from 'three';
import { createSyncBus } from './sync.js';

// =========================================================================
// 1. CONFIGURAÇÃO DO BINGO (75 BOLAS)
// =========================================================================
const LETTER_CONFIG = {
  B: { min: 1,  max: 15, color: '#2563eb', name: 'Azul' },
  I: { min: 16, max: 30, color: '#dc2626', name: 'Vermelho' },
  N: { min: 31, max: 45, color: '#f97316', name: 'Laranja' },
  G: { min: 46, max: 60, color: '#16a34a', name: 'Verde' },
  O: { min: 61, max: 75, color: '#eab308', name: 'Dourado' },
};
const LETTERS = ['B', 'I', 'N', 'G', 'O'];

function getLetterForNumber(n) {
  if (n <= 15) return 'B';
  if (n <= 30) return 'I';
  if (n <= 45) return 'N';
  if (n <= 60) return 'G';
  return 'O';
}

function getColorForNumber(n) {
  return LETTER_CONFIG[getLetterForNumber(n)].color;
}

// =========================================================================
// 2. REFERÊNCIAS DE UI
// =========================================================================
const container = document.getElementById('canvas-wrapper');
const ui = {
  boardGrid: document.getElementById('board-grid'),
  hudLastBall: document.getElementById('hud-last-ball'),
  hudLastLetter: document.getElementById('hud-last-letter'),
  hudLastNumber: document.getElementById('hud-last-number'),
  hudCounter: document.getElementById('hud-counter'),
  revealOverlay: document.getElementById('reveal-overlay'),
  revealBall: document.getElementById('reveal-ball'),
  revealLetter: document.getElementById('reveal-letter'),
  revealNumber: document.getElementById('reveal-number'),
  waiting: document.getElementById('projector-waiting'),
  controls: document.getElementById('projector-controls'),
  btnFullscreen: document.getElementById('btn-projector-fullscreen'),
};

const gameState = {
  drawn: [],
  drawnSet: new Set(),
  revealNumber: null,
};

function renderBoard() {
  const target = ui.boardGrid;
  if (!target) return;
  target.innerHTML = '';

  LETTERS.forEach(letter => {
    const header = document.createElement('div');
    header.className = 'flex items-center justify-center font-black text-xs xl:text-sm rounded-lg text-white shadow-sm';
    header.style.background = LETTER_CONFIG[letter].color;
    header.textContent = letter;
    target.appendChild(header);
  });

  for (let row = 0; row < 15; row++) {
    for (let col = 0; col < 5; col++) {
      const num = col * 15 + row + 1;
      const isDrawn = gameState.drawnSet.has(num);
      const cell = document.createElement('div');
      cell.textContent = num;
      cell.className = isDrawn
        ? 'flex items-center justify-center font-extrabold text-xs xl:text-sm rounded-md text-white shadow-md transition-all scale-[1.03]'
        : 'flex items-center justify-center font-semibold text-xs xl:text-sm rounded-md bg-slate-800/75 text-slate-400 border border-white/5 transition-all';
      if (isDrawn) cell.style.background = getColorForNumber(num);
      target.appendChild(cell);
    }
  }
}

function updateHUD() {
  if (ui.hudCounter) ui.hudCounter.textContent = `${gameState.drawn.length} / 75`;

  if (gameState.drawn.length === 0) {
    if (ui.hudLastBall) ui.hudLastBall.style.background = '#334155';
    if (ui.hudLastLetter) {
      ui.hudLastLetter.textContent = '-';
      ui.hudLastLetter.style.color = '#64748b';
    }
    if (ui.hudLastNumber) ui.hudLastNumber.textContent = '--';
  } else {
    const last = gameState.drawn[gameState.drawn.length - 1];
    const letter = getLetterForNumber(last);
    const color = getColorForNumber(last);
    if (ui.hudLastBall) ui.hudLastBall.style.background = color;
    if (ui.hudLastLetter) {
      ui.hudLastLetter.textContent = letter;
      ui.hudLastLetter.style.color = color;
    }
    if (ui.hudLastNumber) ui.hudLastNumber.textContent = last;
  }

  renderBoard();
}

function showReveal(num) {
  if (!Number.isInteger(num) || num < 1 || num > 75) return;
  if (gameState.revealNumber === num && !ui.revealOverlay.classList.contains('hidden')) return;

  gameState.revealNumber = num;
  const letter = getLetterForNumber(num);
  const color = getColorForNumber(num);

  if (ui.revealBall) ui.revealBall.style.background = color;
  if (ui.revealLetter) {
    ui.revealLetter.style.color = color;
    ui.revealLetter.textContent = letter;
  }
  if (ui.revealNumber) ui.revealNumber.textContent = num;

  ui.revealOverlay.classList.remove('hidden');
  ui.revealOverlay.classList.add('flex');

  if (ui.revealBall) {
    ui.revealBall.classList.remove('animate-ball-pop');
    void ui.revealBall.offsetWidth;
    ui.revealBall.classList.add('animate-ball-pop');
  }
}

function hideReveal() {
  gameState.revealNumber = null;
  if (!ui.revealOverlay || ui.revealOverlay.classList.contains('hidden')) return;
  ui.revealOverlay.classList.add('hidden');
  ui.revealOverlay.classList.remove('flex');
  if (ui.revealBall) ui.revealBall.classList.remove('animate-ball-pop');
}

// =========================================================================
// 3. CENA 3D PRÓPRIA DO PROJETOR (ANIMAÇÃO GUIADA POR EVENTOS)
// =========================================================================
const GLOBE_CENTER = new THREE.Vector3(0, 2.35, 0);
const GLOBE_RADIUS = 2.65;
const BALL_RADIUS = 0.26;
const NUM_BAFFLES = 4;
const BAFFLE_WIDTH = 3.2;
const BAFFLE_DEPTH = 0.62;
const BAFFLE_THICKNESS = 0.06;
const BAFFLE_RADIAL_POS = GLOBE_RADIUS - BAFFLE_DEPTH * 0.5 - 0.06;
const HATCH_LOCAL_POS = new THREE.Vector3(0, -GLOBE_RADIUS + 0.05, 0.42);

let threeReady = false;
let renderer = null;
let scene = null;
let camera = null;
let cameraTarget = new THREE.Vector3(0, 1.35, 0);
let globeGroup = null;
let crankGroup = null;
let hatchPivot = null;
let chuteCurve = null;
let bokehGroup = null;
let partyLights = [];
const balls = [];
const activeBallsBuffer = [];
let activeChuteBall = null;
let hatchOpen = false;
let hatchAngle = 0;
let hatchOpenTime = 0;
let globeAngularVel = 0.22;
let targetAngularVel = 0.22;
let elapsedTime = 0;
let lastFrameTime = null;
let ballFontRefreshScheduled = false;

// Física copiada da janela principal: mesmos parâmetros, solver e grade espacial.
let physicsAccumulator = 0;
const FIXED_DT = 1 / 60;
const SUB_STEPS = 5;

const PHYS_GRAVITY = -18.6;
const PHYS_INNER_R = GLOBE_RADIUS - BALL_RADIUS - 0.07;
const PHYS_RESTITUTION_WALL = 0.30;
const PHYS_RESTITUTION_BALL = 0.34;
const PHYS_FRICTION_WALL = 0.46;
const PHYS_FRICTION_BALL = 0.30;
const PHYS_ROLLING_DRAG = 0.992;
const PHYS_AIR_DRAG = 0.9990;
const PHYS_INV_BALL_R = 1 / BALL_RADIUS;
const PHYS_HALF_BAFFLE_W = BAFFLE_WIDTH * 0.5;
const PHYS_HALF_BAFFLE_T = BAFFLE_THICKNESS * 0.5 + BALL_RADIUS;
const PHYS_BAFFLE_INNER_R = GLOBE_RADIUS - BAFFLE_DEPTH - 0.06 - BALL_RADIUS;
const PHYS_BAFFLE_OUTER_R = GLOBE_RADIUS - 0.04;
const PHYS_MIN_DIST = BALL_RADIUS * 2;
const PHYS_MIN_DIST_SQ = PHYS_MIN_DIST * PHYS_MIN_DIST;

const PHYS_CELL_SIZE = PHYS_MIN_DIST;
const PHYS_GRID_EXTENT = GLOBE_RADIUS + 0.1;
const PHYS_GRID_DIM = Math.ceil((PHYS_GRID_EXTENT * 2) / PHYS_CELL_SIZE);
const PHYS_GRID_CELL_COUNT = PHYS_GRID_DIM * PHYS_GRID_DIM * PHYS_GRID_DIM;
const _physGridHead = new Int32Array(PHYS_GRID_CELL_COUNT);
const _physGridNext = new Int32Array(128);

const _vNormal = new THREE.Vector3();
const _vTangent = new THREE.Vector3();
const _vRelVel = new THREE.Vector3();
const _vAxis = new THREE.Vector3();
const _qStep = new THREE.Quaternion();
const _vBaffleNormal = new THREE.Vector3();
const _vBaffleDir = new THREE.Vector3();
const _vWallVel = new THREE.Vector3();
const _vCross = new THREE.Vector3();

let reduceMotion = false;
if (window.matchMedia) {
  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  reduceMotion = motionQuery.matches;
  const handleMotionChange = (event) => { reduceMotion = event.matches; };
  if (typeof motionQuery.addEventListener === 'function') motionQuery.addEventListener('change', handleMotionChange);
  else if (typeof motionQuery.addListener === 'function') motionQuery.addListener(handleMotionChange);
}

function showWebGLFallback() {
  if (!container) return;
  const panel = document.createElement('div');
  panel.setAttribute('role', 'alert');
  panel.style.cssText = 'position:absolute;inset:0;z-index:30;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:24px;box-sizing:border-box;text-align:center;color:#f8fafc;font-family:Inter,Arial,sans-serif;background:radial-gradient(circle at 50% 30%,#172554 0%,#070a14 70%);';
  const title = document.createElement('div');
  title.textContent = 'WebGL indisponível neste navegador';
  title.style.cssText = 'font-size:20px;font-weight:800;letter-spacing:-0.01em;max-width:560px;';
  const msg = document.createElement('div');
  msg.textContent = 'O palco 3D do projetor não pôde ser iniciado porque o WebGL não está disponível neste dispositivo. O painel de sorteio continua sendo atualizado.';
  msg.style.cssText = 'max-width:540px;font-size:14px;line-height:1.55;color:#cbd5e1;';
  panel.appendChild(title);
  panel.appendChild(msg);
  container.appendChild(panel);
}

function createBallTexture(num) {
  const letter = getLetterForNumber(num);
  const color = getColorForNumber(num);
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 512, 256);

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, 'rgba(255,255,255,0.22)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.0)');
  grad.addColorStop(1, 'rgba(0,0,0,0.28)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  [128, 384].forEach(cx => {
    ctx.beginPath();
    ctx.arc(cx, 128, 72, 0, Math.PI * 2);
    ctx.fillStyle = '#f8fafc';
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = 'rgba(0,0,0,0.18)';
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.font = '900 38px Inter, Arial, sans-serif';
    ctx.fillText(letter, cx, 98);

    ctx.fillStyle = '#0f172a';
    ctx.font = '900 66px Inter, Arial, sans-serif';
    ctx.fillText(String(num), cx, 144);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function refreshBallTexturesForFont() {
  for (const ball of balls) {
    if (!ball.mesh || !ball.mesh.material) continue;
    const oldTexture = ball.mesh.material.map;
    const freshTexture = createBallTexture(ball.number);
    ball.mesh.material.map = freshTexture;
    ball.mesh.material.needsUpdate = true;
    if (oldTexture) oldTexture.dispose();
  }
}

function scheduleBallFontRefresh() {
  if (ballFontRefreshScheduled) return;
  ballFontRefreshScheduled = true;
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(refreshBallTexturesForFont).catch(() => {});
    return;
  }
  if (document.readyState === 'complete') {
    setTimeout(refreshBallTexturesForFont, 0);
  } else {
    window.addEventListener('load', refreshBallTexturesForFont, { once: true });
  }
}

function applyCamera() {
  if (!renderer || !camera || !container) return;
  const w = container.clientWidth || window.innerWidth || 1280;
  const h = container.clientHeight || window.innerHeight || 720;
  const aspect = w / Math.max(1, h);

  camera.aspect = aspect;
  if (aspect < 0.85) {
    camera.fov = 48;
    camera.position.set(0.2, 3.4, Math.min(22.5, 16.5 * Math.max(1, 0.95 / aspect)));
    cameraTarget.set(0, 1.1, 0.25);
  } else if (aspect < 1.25) {
    camera.fov = 44;
    camera.position.set(0.3, 3.5, 15.8);
    cameraTarget.set(0, 1.2, 0.15);
  } else {
    camera.fov = 40;
    camera.position.set(0.4, 3.6, 13.8);
    cameraTarget.set(0, 1.35, 0);
  }
  camera.lookAt(cameraTarget);
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}

function initScene() {
  if (!container) return;
  try {
    const probe = document.createElement('canvas');
    const supported = !!(window.WebGLRenderingContext && (
      probe.getContext('webgl2') || probe.getContext('webgl') || probe.getContext('experimental-webgl')
    ));
    if (!supported) throw new Error('Contexto WebGL não suportado.');
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  } catch (err) {
    showWebGLFallback();
    return;
  }

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x070a14);
  scene.fog = new THREE.FogExp2(0x070a14, 0.028);

  camera = new THREE.PerspectiveCamera(40, (container.clientWidth || 1280) / Math.max(1, container.clientHeight || 720), 0.1, 100);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  container.appendChild(renderer.domElement);

  // Iluminação
  scene.add(new THREE.AmbientLight(0xdbeafe, 0.55));
  scene.add(new THREE.HemisphereLight(0xfef3c7, 0x0f172a, 0.65));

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
  partyLights = partyLightSpecs.map(spec => {
    const light = new THREE.PointLight(spec.color, 18, 22, 1.8);
    light.position.set(Math.cos(spec.angle) * spec.radius, spec.y, Math.sin(spec.angle) * spec.radius);
    scene.add(light);
    return { ...spec, light };
  });

  // Materiais
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xd4a44a, metalness: 0.88, roughness: 0.24 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xdbe4ee, metalness: 0.92, roughness: 0.18 });
  const darkWoodMat = new THREE.MeshStandardMaterial({ color: 0x3b2314, metalness: 0.12, roughness: 0.48 });
  const velvetRedMat = new THREE.MeshStandardMaterial({ color: 0x7f1d1d, metalness: 0.04, roughness: 0.88 });

  // Palco
  const stageMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(16, 16, 0.4, 64),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.45, roughness: 0.32 })
  );
  stageMesh.position.y = -2.0;
  stageMesh.receiveShadow = true;
  scene.add(stageMesh);

  const stageRing = new THREE.Mesh(
    new THREE.TorusGeometry(6.2, 0.04, 16, 100),
    new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.35 })
  );
  stageRing.rotation.x = Math.PI / 2;
  stageRing.position.y = -1.78;
  scene.add(stageRing);

  // Bokeh festivo ao fundo
  bokehGroup = new THREE.Group();
  const bokehGeo = new THREE.SphereGeometry(0.14, 8, 8);
  const bokehColors = [0xf59e0b, 0x38bdf8, 0xf43f5e, 0x22c55e, 0xa855f7];
  const bokehMats = bokehColors.map(c => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.28 }));
  for (let i = 0; i < 36; i++) {
    const mat = bokehMats[i % bokehMats.length];
    const sprite = new THREE.Mesh(bokehGeo, mat);
    const angle = (i / 36) * Math.PI * 2 + Math.random() * 0.4;
    const dist = 9 + Math.random() * 7;
    const baseY = -0.5 + Math.random() * 8.5;
    sprite.position.set(Math.cos(angle) * dist, baseY, -4 - Math.random() * 9);
    sprite.scale.setScalar(0.6 + Math.random() * 1.6);
    sprite.userData = { baseY, speed: 0.6 + Math.random() * 0.8, phase: Math.random() * Math.PI * 2 };
    bokehGroup.add(sprite);
  }
  scene.add(bokehGroup);

  // Base / pedestal
  const baseGroup = new THREE.Group();
  const basePlinth = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.55, 4.4), darkWoodMat);
  basePlinth.position.set(0, -1.52, 0.4);
  basePlinth.castShadow = true;
  basePlinth.receiveShadow = true;
  baseGroup.add(basePlinth);

  const baseTrim = new THREE.Mesh(new THREE.BoxGeometry(7.35, 0.1, 4.55), brassMat);
  baseTrim.position.set(0, -1.24, 0.4);
  baseGroup.add(baseTrim);

  [-3.1, 3.1].forEach(x => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 3.9, 16), brassMat);
    leg.position.set(x, 0.55, 0);
    leg.castShadow = true;
    baseGroup.add(leg);

    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.45, 0.22, 20), brassMat);
    foot.position.set(x, -1.12, 0);
    baseGroup.add(foot);

    const hub = new THREE.Mesh(new THREE.SphereGeometry(0.28, 20, 20), brassMat);
    hub.position.set(x, GLOBE_CENTER.y, 0);
    baseGroup.add(hub);
  });
  scene.add(baseGroup);

  // Globo e estrutura
  globeGroup = new THREE.Group();
  globeGroup.position.copy(GLOBE_CENTER);
  scene.add(globeGroup);

  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 6.6, 16), chromeMat);
  axle.rotation.z = Math.PI / 2;
  globeGroup.add(axle);

  for (let i = 0; i < NUM_BAFFLES; i++) {
    const angle = (i / NUM_BAFFLES) * Math.PI * 2;
    const baffle = new THREE.Mesh(
      new THREE.BoxGeometry(BAFFLE_WIDTH, BAFFLE_THICKNESS, BAFFLE_DEPTH),
      brassMat
    );
    baffle.position.set(0, Math.sin(angle) * BAFFLE_RADIAL_POS, Math.cos(angle) * BAFFLE_RADIAL_POS);
    baffle.rotation.x = -angle;
    baffle.castShadow = true;
    baffle.receiveShadow = true;
    globeGroup.add(baffle);
  }

  const numMeridians = 10;
  for (let i = 0; i < numMeridians; i++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(GLOBE_RADIUS, 0.036, 10, 64), brassMat);
    ring.rotation.y = (i / numMeridians) * Math.PI;
    ring.castShadow = true;
    globeGroup.add(ring);
  }
  [-0.55, 0, 0.55].forEach(f => {
    const r = Math.sqrt(Math.max(0.01, 1 - f * f)) * GLOBE_RADIUS;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.038, 10, 64), brassMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = f * GLOBE_RADIUS;
    ring.castShadow = true;
    globeGroup.add(ring);
  });

  const glassShell = new THREE.Mesh(
    new THREE.SphereGeometry(GLOBE_RADIUS - 0.03, 36, 36),
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.06,
      roughness: 0.08,
      metalness: 0.05,
      clearcoat: 1.0,
      depthWrite: false,
    })
  );
  globeGroup.add(glassShell);

  crankGroup = new THREE.Group();
  crankGroup.position.set(3.3, GLOBE_CENTER.y, 0);
  const crankArm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.35, 0.14), brassMat);
  crankArm.position.set(0.08, 0.65, 0);
  crankGroup.add(crankArm);
  const crankHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.72, 16), darkWoodMat);
  crankHandle.rotation.z = Math.PI / 2;
  crankHandle.position.set(0.42, 1.25, 0);
  crankGroup.add(crankHandle);
  scene.add(crankGroup);

  // Calha
  chuteCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, GLOBE_CENTER.y - GLOBE_RADIUS + 0.15, 0.55),
    new THREE.Vector3(0, -0.15, 1.85),
    new THREE.Vector3(0, -0.78, 2.95),
    new THREE.Vector3(0, -0.96, 3.65),
  ]);

  const hatchRing = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.055, 12, 32), chromeMat);
  hatchRing.position.copy(GLOBE_CENTER).add(HATCH_LOCAL_POS);
  hatchRing.rotation.x = Math.PI / 2 - 0.15;
  scene.add(hatchRing);

  hatchPivot = new THREE.Group();
  hatchPivot.position.set(
    GLOBE_CENTER.x,
    GLOBE_CENTER.y + HATCH_LOCAL_POS.y,
    GLOBE_CENTER.z + HATCH_LOCAL_POS.z - 0.42
  );
  const hatchDoor = new THREE.Mesh(new THREE.CylinderGeometry(0.40, 0.40, 0.05, 24), brassMat);
  hatchDoor.position.set(0, 0, 0.42);
  hatchDoor.castShadow = true;
  hatchPivot.add(hatchDoor);
  scene.add(hatchPivot);

  const chuteTube = new THREE.Mesh(
    new THREE.TubeGeometry(chuteCurve, 28, 0.34, 12, false),
    new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      metalness: 0.85,
      roughness: 0.25,
      transparent: true,
      opacity: 0.58,
    })
  );
  chuteTube.castShadow = true;
  scene.add(chuteTube);

  // Bandeja
  const trayGroup = new THREE.Group();
  trayGroup.position.set(0, -1.16, 3.85);
  const trayFrame = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.22, 1.25), brassMat);
  trayFrame.castShadow = true;
  trayFrame.receiveShadow = true;
  trayGroup.add(trayFrame);
  const trayVelvet = new THREE.Mesh(new THREE.BoxGeometry(2.36, 0.08, 1.02), velvetRedMat);
  trayVelvet.position.y = 0.09;
  trayVelvet.receiveShadow = true;
  trayGroup.add(trayVelvet);
  scene.add(trayGroup);

  // 75 bolinhas com textura
  const sharedBallGeo = new THREE.SphereGeometry(BALL_RADIUS, 24, 24);
  const maxR = GLOBE_RADIUS - BALL_RADIUS - 0.32;
  for (let idx = 0; idx < 75; idx++) {
    const num = idx + 1;
    const tex = createBallTexture(num);
    const mat = new THREE.MeshPhysicalMaterial({
      map: tex,
      roughness: 0.16,
      metalness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
    });
    const mesh = new THREE.Mesh(sharedBallGeo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);

    const layer = Math.floor(idx / 15);
    const angle = (idx % 15) * ((Math.PI * 2) / 15) + layer * 0.45;
    const r = 0.45 + (idx % 3) * 0.48;
    const y = -1.6 + layer * 0.48;
    const localPos = new THREE.Vector3(
      Math.cos(angle) * Math.min(r, maxR * 0.7),
      Math.max(-maxR * 0.78, Math.min(maxR * 0.4, y)),
      Math.sin(angle) * Math.min(r, maxR * 0.7)
    );
    const vel = new THREE.Vector3((Math.random() - 0.5) * 0.25, 0, (Math.random() - 0.5) * 0.25);
    const angVel = new THREE.Vector3(0, 0, 0);
    const quat = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.random() * 0.5, Math.random() * Math.PI * 2, 0));
    mesh.position.copy(GLOBE_CENTER).add(localPos);
    mesh.quaternion.copy(quat);

    balls.push({
      number: num,
      mesh,
      inGlobe: true,
      onChute: false,
      inTray: false,
      chuteT: 0,
      chuteSpeed: 0,
      trayBounceTime: 0,
      localPos,
      vel,
      angVel,
      quat,
    });
  }
  scheduleBallFontRefresh();

  applyCamera();
  window.addEventListener('resize', applyCamera);
  window.addEventListener('orientationchange', () => setTimeout(applyCamera, 180));
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(applyCamera);
    ro.observe(container);
  }

  threeReady = true;
}

function placeBallInTray(ball, index, startBounce = false) {
  if (activeChuteBall === ball) activeChuteBall = null;
  ball.inGlobe = false;
  ball.onChute = false;
  ball.inTray = true;
  ball.chuteT = 0;
  ball.chuteSpeed = 0;
  if (startBounce) ball.trayBounceTime = 0.001;
  const slot = (Math.max(0, index) % 4) - 1.5;
  ball.mesh.position.set(slot * 0.56, -0.82, 3.85);
  ball.quat.identity();
  ball.mesh.quaternion.copy(ball.quat);
}

function returnBallToGlobe(ball) {
  if (activeChuteBall === ball) activeChuteBall = null;
  ball.inGlobe = true;
  ball.onChute = false;
  ball.inTray = false;
  ball.chuteT = 0;
  ball.chuteSpeed = 0;
  ball.trayBounceTime = 0;
  ball.vel.set(0, 0, 0);
  ball.angVel.set(0, 0, 0);
  ball.mesh.position.copy(GLOBE_CENTER).add(ball.localPos);
  ball.mesh.quaternion.copy(ball.quat);
}

function syncBallsFromState(state, drawn, drawnSet) {
  const indexByNum = new Map();
  drawn.forEach((num, idx) => indexByNum.set(num, idx));

  // 1. Bolas sorteadas ficam na bandeja; as demais ficam no globo.
  for (const ball of balls) {
    if (drawnSet.has(ball.number)) {
      const idx = indexByNum.get(ball.number);
      if (!ball.inTray) {
        placeBallInTray(ball, idx, true);
      } else {
        if (activeChuteBall === ball) activeChuteBall = null;
        ball.inGlobe = false;
        ball.onChute = false;
        ball.inTray = true;
        const slot = (Math.max(0, idx) % 4) - 1.5;
        ball.mesh.position.x = slot * 0.56;
        ball.mesh.position.z = 3.85;
        if (ball.trayBounceTime === 0) ball.mesh.position.y = -0.82;
        ball.quat.identity();
        ball.mesh.quaternion.copy(ball.quat);
      }
    } else if (activeChuteBall === ball) {
      // Mantém a animação local da calha; a reconciliação vem abaixo.
    } else if (!ball.inGlobe) {
      returnBallToGlobe(ball);
    }
  }

  // 2. Reconcilia a bola que está na calha na janela principal.
  const mainChuteNum = Number.isInteger(state.activeChuteNumber) ? state.activeChuteNumber : null;
  if (mainChuteNum == null) {
    if (activeChuteBall && !drawnSet.has(activeChuteBall.number)) {
      returnBallToGlobe(activeChuteBall);
    }
    activeChuteBall = null;
  } else if (!drawnSet.has(mainChuteNum)) {
    const ball = balls.find(b => b.number === mainChuteNum);
    if (ball) {
      if (activeChuteBall !== ball) {
        if (activeChuteBall && activeChuteBall !== ball && !drawnSet.has(activeChuteBall.number)) {
          returnBallToGlobe(activeChuteBall);
        }
        ball.inGlobe = false;
        ball.onChute = true;
        ball.inTray = false;
        ball.trayBounceTime = 0;
        ball.chuteT = typeof state.activeChuteT === 'number'
          ? Math.max(0, Math.min(0.99, state.activeChuteT))
          : 0;
        ball.chuteSpeed = typeof state.activeChuteSpeed === 'number' ? state.activeChuteSpeed : 0.32;
      }
      activeChuteBall = ball;
    }
  }
}

function applyProjectorState(state) {
  if (!state || typeof state !== 'object') return;

  const rawDrawn = Array.isArray(state.drawn) ? state.drawn : [];
  const drawn = [];
  const seen = new Set();
  for (const n of rawDrawn) {
    if (Number.isInteger(n) && n >= 1 && n <= 75 && !seen.has(n)) {
      seen.add(n);
      drawn.push(n);
    }
  }
  gameState.drawn = drawn;
  gameState.drawnSet = seen;

  if (threeReady) {
    syncBallsFromState(state, drawn, seen);

    const newHatchOpen = !!state.hatchOpen && !state.freeSpinning;
    if (newHatchOpen && !hatchOpen) hatchOpenTime = 0;
    hatchOpen = newHatchOpen;

    if (state.freeSpinning) targetAngularVel = 5.6;
    else if (state.activeChuteNumber != null) targetAngularVel = 0.22;
    else if (state.hatchOpen) targetAngularVel = 1.45;
    else if (state.isAnimating) targetAngularVel = 6.0;
    else targetAngularVel = 0.22;
  }

  const revealNum = Number.isInteger(state.revealNumber) ? state.revealNumber : null;
  if (revealNum != null) showReveal(revealNum);
  else hideReveal();

  updateHUD();
}

function stepSinglePhysicsSubstep(subDt, activeBalls) {
  // Inércia pesada do tambor de latão carregado de bolinhas
  const inertiaRate = Math.abs(targetAngularVel) > Math.abs(globeAngularVel) ? 1.85 : 0.85;
  globeAngularVel += (targetAngularVel - globeAngularVel) * Math.min(1, subDt * inertiaRate);
  globeGroup.rotation.x += globeAngularVel * subDt;
  crankGroup.rotation.x += globeAngularVel * subDt;

  const targetHatchAngle = hatchOpen ? 1.38 : 0;
  hatchAngle += (targetHatchAngle - hatchAngle) * Math.min(1, subDt * 12);
  hatchPivot.rotation.x = hatchAngle;

  if (hatchOpen) {
    hatchOpenTime += subDt;
  }

  const globeRotX = globeGroup.rotation.x;

  // 1. Integração de gravidade, arrasto e funil da portinhola
  for (let i = 0; i < activeBalls.length; i++) {
    const b = activeBalls[i];
    if (!b.inGlobe) continue;

    b.vel.y += PHYS_GRAVITY * subDt;

    // Funil suave após 3s aberta, igual à janela principal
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

    b.vel.multiplyScalar(PHYS_AIR_DRAG);
    b.angVel.multiplyScalar(PHYS_ROLLING_DRAG);
    b.localPos.addScaledVector(b.vel, subDt);
  }

  // 2. Solver iterativo de colisões (3 iterações para pilha pesada bem estável)
  for (let iter = 0; iter < 3; iter++) {
    // 2a. Colisão com as 4 aletas móveis e a parede interna
    for (let i = 0; i < activeBalls.length; i++) {
      const b = activeBalls[i];
      if (!b.inGlobe) continue;

      for (let k = 0; k < NUM_BAFFLES; k++) {
        // Pás são filhas de globeGroup (rotação +X): no mundo local do globo, angle = φ - globeRotX
        const angle = (k / NUM_BAFFLES) * Math.PI * 2 - globeRotX;
        const sinA = Math.sin(angle);
        const cosA = Math.cos(angle);

        _vBaffleDir.set(0, sinA, cosA);
        _vBaffleNormal.set(0, cosA, -sinA);

        const radialProj = b.localPos.y * _vBaffleDir.y + b.localPos.z * _vBaffleDir.z;
        if (Math.abs(b.localPos.x) <= PHYS_HALF_BAFFLE_W && radialProj >= PHYS_BAFFLE_INNER_R && radialProj <= PHYS_BAFFLE_OUTER_R) {
          const perpDist = b.localPos.y * _vBaffleNormal.y + b.localPos.z * _vBaffleNormal.z;
          if (Math.abs(perpDist) < PHYS_HALF_BAFFLE_T) {
            const sign = perpDist >= 0 ? 1 : -1;
            const push = PHYS_HALF_BAFFLE_T - Math.abs(perpDist);

            b.localPos.y += _vBaffleNormal.y * sign * push;
            b.localPos.z += _vBaffleNormal.z * sign * push;

            _vWallVel.set(0, -globeAngularVel * b.localPos.z, globeAngularVel * b.localPos.y);
            _vRelVel.copy(b.vel).sub(_vWallVel);

            const vn = _vRelVel.y * (_vBaffleNormal.y * sign) + _vRelVel.z * (_vBaffleNormal.z * sign);
            if (vn < 0) {
              const jn = -(1 + PHYS_RESTITUTION_WALL) * vn;
              b.vel.y += _vBaffleNormal.y * sign * jn;
              b.vel.z += _vBaffleNormal.z * sign * jn;

              _vTangent.copy(_vRelVel).addScaledVector(_vBaffleNormal, -sign * vn);
              const vtLen = _vTangent.length();
              if (vtLen > 0.001) {
                _vTangent.divideScalar(vtLen);
                const jt = Math.min(vtLen * 0.55, jn * PHYS_FRICTION_WALL);
                b.vel.addScaledVector(_vTangent, -jt);
                _vCross.crossVectors(_vBaffleNormal, _vTangent).multiplyScalar(sign * jt * PHYS_INV_BALL_R * 0.85);
                b.angVel.add(_vCross);
              }
            }
          }
        }
      }

      const dist = b.localPos.length();
      if (dist > PHYS_INNER_R) {
        _vNormal.copy(b.localPos).divideScalar(dist);
        b.localPos.copy(_vNormal).multiplyScalar(PHYS_INNER_R);

        _vWallVel.set(0, -globeAngularVel * b.localPos.z, globeAngularVel * b.localPos.y);
        _vRelVel.copy(b.vel).sub(_vWallVel);

        const vn = _vRelVel.dot(_vNormal);
        if (vn > 0) {
          const jn = -(1 + PHYS_RESTITUTION_WALL) * vn;
          b.vel.addScaledVector(_vNormal, jn);

          _vTangent.copy(_vRelVel).addScaledVector(_vNormal, -vn);
          const vtLen = _vTangent.length();
          if (vtLen > 0.001) {
            _vTangent.divideScalar(vtLen);
            const jt = Math.min(vtLen * 0.55, Math.abs(jn) * PHYS_FRICTION_WALL);
            b.vel.addScaledVector(_vTangent, -jt);
            _vCross.crossVectors(_vNormal, _vTangent).multiplyScalar(-jt * PHYS_INV_BALL_R * 0.9);
            b.angVel.add(_vCross);
          }
        }
      }
    }

    // 2b. Colisão bola-bola com broad-phase (grade espacial uniforme reutilizada)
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
      const x0 = Math.max(0, cx - 1), x1 = Math.min(PHYS_GRID_DIM - 1, cx + 1);
      const y0 = Math.max(0, cy - 1), y1 = Math.min(PHYS_GRID_DIM - 1, cy + 1);
      const z0 = Math.max(0, cz - 1), z1 = Math.min(PHYS_GRID_DIM - 1, cz + 1);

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
                      const jn = -(1 + PHYS_RESTITUTION_BALL) * relNormal * 0.5;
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
                        const jt = Math.min(vtLen * 0.4, jn * PHYS_FRICTION_BALL);
                        a.vel.addScaledVector(_vTangent, jt * 0.5);
                        b.vel.addScaledVector(_vTangent, -jt * 0.5);

                        _vCross.crossVectors(_vNormal, _vTangent).multiplyScalar(jt * PHYS_INV_BALL_R * 0.6);
                        a.angVel.add(_vCross);
                        b.angVel.sub(_vCross);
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

  physicsAccumulator += Math.min(dt, 0.05);
  while (physicsAccumulator >= FIXED_DT) {
    const subDt = FIXED_DT / SUB_STEPS;
    for (let s = 0; s < SUB_STEPS; s++) {
      stepSinglePhysicsSubstep(subDt, activeBallsBuffer);
    }
    physicsAccumulator -= FIXED_DT;
  }

  // Atualizar posição e orientação Quaternion 3D das bolinhas no globo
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

  // Animar bolinha pesada descendo pela calha
  if (activeChuteBall && activeChuteBall.onChute) {
    const tangent = chuteCurve.getTangentAt(Math.min(0.999, activeChuteBall.chuteT));
    const slopeAccel = Math.max(0.55, -tangent.y) * 3.1;
    activeChuteBall.chuteSpeed += slopeAccel * dt;
    activeChuteBall.chuteT += activeChuteBall.chuteSpeed * dt;

    if (activeChuteBall.chuteT >= 1) {
      const finished = activeChuteBall;
      finished.chuteT = 1;
      finished.onChute = false;
      finished.inTray = true;
      finished.trayBounceTime = 0.001;

      const idx = gameState.drawnSet.has(finished.number)
        ? gameState.drawn.indexOf(finished.number)
        : gameState.drawn.length;
      const slot = (Math.max(0, idx) % 4) - 1.5;
      finished.mesh.position.set(slot * 0.56, -0.82, 3.85);
      finished.quat.identity();
      finished.mesh.quaternion.copy(finished.quat);
      activeChuteBall = null;
    } else {
      const pos = chuteCurve.getPointAt(activeChuteBall.chuteT);
      activeChuteBall.mesh.position.copy(pos);
      _vAxis.set(tangent.z, 0, -tangent.x).normalize();
      _qStep.setFromAxisAngle(_vAxis, (activeChuteBall.chuteSpeed * dt * 6.5) / BALL_RADIUS);
      activeChuteBall.quat.premultiply(_qStep).normalize();
      activeChuteBall.mesh.quaternion.copy(activeChuteBall.quat);
    }
  }

  // Quique curto e pesado na bandeja de veludo
  for (let i = 0; i < balls.length; i++) {
    const b = balls[i];
    if (b.inTray && b.trayBounceTime > 0) {
      b.trayBounceTime += dt;
      if (b.trayBounceTime < 0.55) {
        const amp = Math.exp(-b.trayBounceTime * 9.8) * 0.12;
        const bounceY = Math.abs(Math.sin(b.trayBounceTime * 19)) * amp;
        b.mesh.position.y = -0.82 + bounceY;
      } else {
        b.mesh.position.y = -0.82;
        b.trayBounceTime = 0;
      }
    }
  }
}

function updateScene(dt) {
  if (!threeReady) return;
  elapsedTime += dt;

  if (!reduceMotion) {
    partyLights.forEach(p => {
      p.angle += p.speed * dt;
      p.light.position.set(Math.cos(p.angle) * p.radius, p.y, Math.sin(p.angle) * p.radius);
    });
    bokehGroup.children.forEach(s => {
      s.position.y = s.userData.baseY + Math.sin(elapsedTime * s.userData.speed + s.userData.phase) * 0.45;
    });
  }

  stepPhysics(dt);
  renderer.render(scene, camera);
}

function animate(now) {
  requestAnimationFrame(animate);
  if (!threeReady) return;
  if (lastFrameTime == null) lastFrameTime = now;
  const dt = Math.min(Math.max(0, (now - lastFrameTime) / 1000), 0.05);
  lastFrameTime = now;
  updateScene(dt);
}

// =========================================================================
// 4. SINCRONIZAÇÃO COM A JANELA PRINCIPAL
// =========================================================================
const syncBus = createSyncBus();
let lastMainMessageAt = 0;
let connected = false;
let helloWatchdog = null;

function markConnected() {
  lastMainMessageAt = performance.now();
  if (!connected) {
    connected = true;
    if (ui.waiting) ui.waiting.classList.add('hidden');
  }
}

function markWaiting() {
  connected = false;
  if (ui.waiting) ui.waiting.classList.remove('hidden');
}

syncBus.onMessage((message) => {
  if (!message || typeof message !== 'object') return;

  if (message.type === 'mainReady') {
    markConnected();
    syncBus.send({ type: 'hello' });
    return;
  }

  markConnected();

  switch (message.type) {
    case 'heartbeat':
      break;

    case 'state':
      applyProjectorState(message.state);
      break;

    case 'drawStart':
      if (threeReady) {
        targetAngularVel = 6.0;
        hatchOpen = false;
        for (const b of balls) {
          if (b.inGlobe) {
            b.vel.x += (Math.random() - 0.5) * 2.6;
            b.vel.y += Math.random() * 2.0;
            b.vel.z += (Math.random() - 0.5) * 2.6;
          }
        }
      }
      break;

    case 'spinStart':
      if (threeReady) {
        targetAngularVel = 5.6;
        hatchOpen = false;
        for (const b of balls) {
          if (b.inGlobe) {
            b.vel.x += (Math.random() - 0.5) * 2.4;
            b.vel.y += Math.random() * 1.8;
            b.vel.z += (Math.random() - 0.5) * 2.4;
          }
        }
      }
      break;

    case 'spinEnd':
      if (threeReady) targetAngularVel = 0.22;
      break;

    case 'hatch':
      if (threeReady) {
        hatchOpen = !!message.open;
        if (hatchOpen) {
          hatchOpenTime = 0;
          targetAngularVel = 1.45;
        }
      }
      break;

    case 'ballExit':
      if (threeReady && Number.isInteger(message.number)) {
        hatchOpen = false;
        targetAngularVel = 0.22;
        const ball = balls.find(b => b.number === message.number);
        if (ball && !gameState.drawnSet.has(ball.number)) {
          if (activeChuteBall && activeChuteBall !== ball) {
            if (!gameState.drawnSet.has(activeChuteBall.number)) returnBallToGlobe(activeChuteBall);
            else activeChuteBall = null;
          }
          ball.inGlobe = false;
          ball.onChute = true;
          ball.inTray = false;
          ball.chuteT = 0;
          ball.chuteSpeed = typeof message.speed === 'number' ? message.speed : 0.32;
          ball.trayBounceTime = 0;
          ball.mesh.position.copy(chuteCurve.getPointAt(0));
          activeChuteBall = ball;
        }
      }
      break;

    case 'reveal':
      if (message.open && Number.isInteger(message.number)) showReveal(message.number);
      else hideReveal();
      break;

    default:
      break;
  }
});

// Pede o estado atual assim que abre; se a principal não responder, tenta de novo.
syncBus.send({ type: 'hello' });
helloWatchdog = setInterval(() => {
  if (performance.now() - lastMainMessageAt > 3500) {
    markWaiting();
    syncBus.send({ type: 'hello' });
  }
}, 1000);

window.addEventListener('pagehide', () => {
  if (helloWatchdog) clearInterval(helloWatchdog);
  syncBus.close();
}, { once: true });

// =========================================================================
// 5. CONTROLES DA JANELA DO PROJETOR (TELA CHEIA, CURSOR, MOUSE)
// =========================================================================
function updateFullscreenLabel() {
  if (!ui.btnFullscreen) return;
  ui.btnFullscreen.textContent = document.fullscreenElement ? 'Sair da tela cheia' : 'Tela cheia';
}

async function toggleFullscreen() {
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
    else await document.exitFullscreen();
  } catch (err) {
    /* fullscreen pode ser bloqueado pelo navegador */
  }
  updateFullscreenLabel();
}

if (ui.btnFullscreen) ui.btnFullscreen.addEventListener('click', toggleFullscreen);
document.addEventListener('fullscreenchange', updateFullscreenLabel);

window.addEventListener('keydown', (event) => {
  if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.key.toLowerCase() === 'f') {
    event.preventDefault();
    toggleFullscreen();
  }
});

let cursorTimer = null;
function wakeControls() {
  document.body.classList.remove('cursor-hidden');
  if (ui.controls) ui.controls.classList.add('visible');
  clearTimeout(cursorTimer);
  cursorTimer = setTimeout(() => {
    document.body.classList.add('cursor-hidden');
    if (ui.controls) ui.controls.classList.remove('visible');
  }, 2500);
}
['mousemove', 'pointermove', 'pointerdown', 'touchstart'].forEach(evt => {
  window.addEventListener(evt, wakeControls, { passive: true });
});
wakeControls();

// =========================================================================
// 6. INICIALIZAÇÃO
// =========================================================================
initScene();
updateHUD();
updateFullscreenLabel();
if (threeReady) requestAnimationFrame(animate);
