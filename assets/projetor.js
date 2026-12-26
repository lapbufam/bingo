import * as THREE from 'three';
import { createSyncBus } from './sync.js';

// =========================================================================
// 1. CONFIGURAÇÃO DO BINGO (75 BOLAS)
// =========================================================================
const LETTERS = ['B', 'I', 'N', 'G', 'O'];
const WOOD_INK = '#3b2310'; // impressão queimada sobre a madeira natural

let currentTheme = 'escuro';
function applyTheme(theme) {
  currentTheme = theme === 'claro' ? 'claro' : 'escuro';
  document.documentElement.dataset.theme = currentTheme;
  if (!scene) return;
  const light = currentTheme === 'claro';
  const sceneColor = light ? 0xdfe8f2 : 0x070a14;
  if (scene.background && typeof scene.background.set === 'function') scene.background.set(sceneColor);
  if (scene.fog) {
    scene.fog.color.set(sceneColor);
    scene.fog.density = light ? 0.016 : 0.028;
  }
  scene.traverse(obj => {
    if (obj.isHemisphereLight) obj.groundColor.set(light ? 0xb8c7dd : 0x0f172a);
  });
}

function getLetterForNumber(n) {
  if (n <= 15) return 'B';
  if (n <= 30) return 'I';
  if (n <= 45) return 'N';
  if (n <= 60) return 'G';
  return 'O';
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
  bingoOverlay: document.getElementById('bingo-overlay'),
  bingoCard: document.getElementById('bingo-card'),
  bingoCardId: document.getElementById('bingo-card-id'),
  bingoWinMode: document.getElementById('bingo-win-mode'),
  tiebreakOverlay: document.getElementById('tiebreak-overlay'),
  tiebreakSlots: document.getElementById('tiebreak-slots'),
  tiebreakProgress: document.getElementById('tiebreak-progress'),
  tiebreakWinner: document.getElementById('tiebreak-winner'),
  controls: document.getElementById('projector-controls'),
  btnFullscreen: document.getElementById('btn-projector-fullscreen'),
};

const gameState = {
  drawn: [],
  drawnSet: new Set(),
  revealNumber: null,
  revealStage: null,
};

const REVEAL_LETTER_CLS = 'font-black leading-none text-4xl sm:text-5xl xl:text-6xl';
const REVEAL_LETTER_SOLO_CLS = 'font-black leading-none text-8xl sm:text-9xl xl:text-[11rem]';
const REVEAL_NUMBER_CLS = 'font-black leading-none tracking-tight tabular-nums text-slate-900 text-8xl sm:text-9xl xl:text-[10rem]';

function renderBoard() {
  const target = ui.boardGrid;
  if (!target) return;
  target.innerHTML = '';

  LETTERS.forEach(letter => {
    const header = document.createElement('div');
    header.className = 'wood-header-bg flex items-center justify-center font-black tabular-nums rounded-lg shadow-sm';
    header.style.color = '#201206';
    header.style.fontSize = 'clamp(13px, min(1.25vw, 2.2vh), 20px)';
    header.style.lineHeight = '1';
    header.textContent = letter;
    target.appendChild(header);
  });

  const lastNum = gameState.drawn.length > 0 ? gameState.drawn[gameState.drawn.length - 1] : null;
  for (let row = 0; row < 15; row++) {
    for (let col = 0; col < 5; col++) {
      const num = col * 15 + row + 1;
      const isDrawn = gameState.drawnSet.has(num);
      const isLast = num === lastNum;
      const cell = document.createElement('div');
      cell.textContent = num;
      cell.className = isDrawn
        ? `wood-cell-bg flex items-center justify-center font-extrabold tabular-nums rounded-md shadow-md transition-all ${isLast ? 'ring-2 ring-white shadow-lg scale-[1.06] z-10 relative' : 'scale-[1.02]'}`
        : 'flex items-center justify-center font-bold tabular-nums rounded-md bg-slate-800/75 text-slate-400 border border-white/5 transition-all';
      cell.style.fontSize = 'clamp(13px, min(1.55vw, 2.5vh), 26px)';
      cell.style.lineHeight = '1';
      if (isDrawn) {
        cell.style.color = WOOD_INK;
      }
      if (isLast) {
        cell.setAttribute('aria-current', 'true');
        cell.title = 'Última bola sorteada';
      }
      target.appendChild(cell);
    }
  }
}

function updateHUD() {
  const announcer = document.getElementById('ball-announcer');
  if (ui.hudCounter) ui.hudCounter.textContent = `${gameState.drawn.length} / 75`;

  if (gameState.drawn.length === 0) {
    if (ui.hudLastBall) {
      ui.hudLastBall.classList.remove('bingo-ball-wood');
      ui.hudLastBall.style.background = '#334155';
    }
    if (ui.hudLastLetter) {
      ui.hudLastLetter.textContent = '-';
      ui.hudLastLetter.style.color = '#475569';
    }
    if (ui.hudLastNumber) {
      ui.hudLastNumber.textContent = '--';
      ui.hudLastNumber.style.color = '';
    }
    if (announcer) announcer.textContent = '';
  } else {
    const last = gameState.drawn[gameState.drawn.length - 1];
    const letter = getLetterForNumber(last);
    if (ui.hudLastBall) {
      ui.hudLastBall.classList.add('bingo-ball-wood');
      ui.hudLastBall.style.background = '';
    }
    if (ui.hudLastLetter) {
      ui.hudLastLetter.textContent = letter;
      ui.hudLastLetter.style.color = WOOD_INK;
    }
    if (ui.hudLastNumber) {
      ui.hudLastNumber.textContent = last;
      ui.hudLastNumber.style.color = WOOD_INK;
    }
    if (announcer) announcer.textContent = `Bola sorteada: ${letter} ${last}`;
  }

  renderBoard();
}

function showReveal(num, stage) {
  if (!Number.isInteger(num) || num < 1 || num > 75) return;
  const nextStage = stage === 'letter' ? 'letter' : 'number';
  const wasHidden = ui.revealOverlay.classList.contains('hidden');
  if (gameState.revealNumber === num && gameState.revealStage === nextStage && !wasHidden) return;

  gameState.revealNumber = num;
  gameState.revealStage = nextStage;
  const letter = getLetterForNumber(num);
  const letterOnly = nextStage === 'letter';

  if (ui.revealBall) {
    ui.revealBall.classList.add('bingo-ball-wood');
    ui.revealBall.style.background = '';
  }
  if (ui.revealLetter) {
    ui.revealLetter.style.color = WOOD_INK;
    ui.revealLetter.textContent = letter;
    ui.revealLetter.className = letterOnly ? REVEAL_LETTER_SOLO_CLS : REVEAL_LETTER_CLS;
  }
  if (ui.revealNumber) {
    ui.revealNumber.textContent = num;
    ui.revealNumber.style.color = WOOD_INK;
    ui.revealNumber.className = letterOnly ? `${REVEAL_NUMBER_CLS} hidden` : REVEAL_NUMBER_CLS;
    if (letterOnly) ui.revealNumber.setAttribute('aria-hidden', 'true');
    else ui.revealNumber.removeAttribute('aria-hidden');
  }

  ui.revealOverlay.classList.remove('hidden');
  ui.revealOverlay.classList.add('flex');
  ui.revealOverlay.classList.toggle('reveal-backdrop-letter', letterOnly);

  if (wasHidden && ui.revealBall) {
    ui.revealBall.classList.remove('animate-ball-pop');
    void ui.revealBall.offsetWidth;
    ui.revealBall.classList.add('animate-ball-pop');
  } else if (!letterOnly && ui.revealNumber) {
    ui.revealNumber.classList.remove('animate-number-pop');
    void ui.revealNumber.offsetWidth;
    ui.revealNumber.classList.add('animate-number-pop');
  }
}

function hideReveal() {
  gameState.revealNumber = null;
  gameState.revealStage = null;
  if (!ui.revealOverlay || ui.revealOverlay.classList.contains('hidden')) return;
  ui.revealOverlay.classList.add('hidden');
  ui.revealOverlay.classList.remove('flex');
  ui.revealOverlay.classList.remove('reveal-backdrop-letter');
  if (ui.revealBall) ui.revealBall.classList.remove('animate-ball-pop');
}

let bingoTimeout = null;

function showBingo(cardId, winMode) {
  if (!ui.bingoOverlay) return;
  if (ui.bingoCardId) ui.bingoCardId.textContent = 'Cartela ' + (cardId || '#—');
  if (ui.bingoWinMode) ui.bingoWinMode.textContent = winMode === 'cheia' ? 'Cartela Cheia' : 'Linha / Quina';
  ui.bingoOverlay.classList.remove('hidden');
  ui.bingoOverlay.classList.add('flex');
  if (ui.bingoCard) {
    ui.bingoCard.classList.remove('animate-ball-pop');
    void ui.bingoCard.offsetWidth;
    ui.bingoCard.classList.add('animate-ball-pop');
  }
  clearTimeout(bingoTimeout);
  bingoTimeout = setTimeout(hideBingo, 10000);
}

function hideBingo() {
  clearTimeout(bingoTimeout);
  bingoTimeout = null;
  if (!ui.bingoOverlay || ui.bingoOverlay.classList.contains('hidden')) return;
  ui.bingoOverlay.classList.add('hidden');
  ui.bingoOverlay.classList.remove('flex');
  if (ui.bingoCard) ui.bingoCard.classList.remove('animate-ball-pop');
}

function getTieCoveredMaterial() {
  if (!tieCoveredMaterial) {
    tieCoveredMaterial = new THREE.MeshPhysicalMaterial({
      color: 0x8a6a44,
      roughness: 0.85,
      metalness: 0.0,
      clearcoat: 0.05,
      clearcoatRoughness: 0.8,
    });
  }
  return tieCoveredMaterial;
}

function setTieCovered(ball) {
  if (!ball || ball.tieCovered) return;
  ball.tieOriginalMaterial = ball.mesh.material;
  ball.mesh.material = getTieCoveredMaterial();
  ball.tieCovered = true;
}

function restoreTieBallMaterial(ball) {
  if (!ball) return;
  if (ball.tieCovered && ball.tieOriginalMaterial) {
    ball.mesh.material = ball.tieOriginalMaterial;
  }
  ball.tieCovered = false;
  ball.tieOriginalMaterial = null;
  const idx = heldTieBalls.indexOf(ball);
  if (idx >= 0) heldTieBalls.splice(idx, 1);
}

function restoreHeldTieBalls() {
  if (activeChuteBall && activeChuteBall.tieCovered) {
    const ball = activeChuteBall;
    activeChuteBall = null;
    restoreTieBallMaterial(ball);
    returnBallToGlobe(ball);
  }
  while (heldTieBalls.length > 0) {
    const ball = heldTieBalls[0];
    restoreTieBallMaterial(ball);
    returnBallToGlobe(ball);
  }
}

function sanitizeTiebreak(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (!Number.isInteger(raw.total) || raw.total < 2 || raw.total > 75) return null;
  if (raw.phase === 'round') {
    if (!Number.isInteger(raw.registered)) return null;
    const registered = Math.max(0, Math.min(raw.total, raw.registered));
    return { phase: 'round', total: raw.total, registered, stones: Array(raw.total).fill(null), revealedCount: 0 };
  }
  if (raw.phase === 'revealing') {
    if (!Array.isArray(raw.stones) || raw.stones.length !== raw.total) return null;
    if (!Number.isInteger(raw.revealedCount)) return null;
    const seen = new Set();
    for (const n of raw.stones) {
      if (!Number.isInteger(n) || n < 1 || n > 75 || seen.has(n)) return null;
      seen.add(n);
    }
    const revealedCount = Math.max(0, Math.min(raw.total, raw.revealedCount));
    return { phase: 'revealing', total: raw.total, registered: raw.total, stones: raw.stones.slice(), revealedCount };
  }
  return null;
}

function renderTiebreak(raw) {
  const tie = sanitizeTiebreak(raw);
  if (!ui.tiebreakOverlay) return;
  if (!tie) {
    ui.tiebreakOverlay.classList.add('hidden');
    ui.tiebreakOverlay.classList.remove('flex');
    if (ui.tiebreakWinner) ui.tiebreakWinner.classList.add('hidden');
    restoreHeldTieBalls();
    return;
  }

  hideReveal();
  hideBingo();
  ui.tiebreakOverlay.classList.remove('hidden');
  ui.tiebreakOverlay.classList.add('flex');

  const crowned = tie.phase === 'revealing' && tie.revealedCount >= tie.total;
  let maxIdx = -1;
  if (crowned) {
    let best = -1;
    tie.stones.forEach((num, idx) => {
      if (num > best) { best = num; maxIdx = idx; }
    });
  }

  if (ui.tiebreakProgress) {
    ui.tiebreakProgress.textContent = tie.phase === 'round'
      ? `${tie.registered} de ${tie.total} pedras registradas`
      : (crowned
        ? `Maior pedra: ${maxIdx + 1}ª — ${getLetterForNumber(tie.stones[maxIdx])}-${tie.stones[maxIdx]}`
        : `Revelando a sequência... ${tie.revealedCount} de ${tie.total}`);
  }
  if (ui.tiebreakWinner) {
    ui.tiebreakWinner.classList.toggle('hidden', !crowned);
    if (crowned && maxIdx >= 0) {
      ui.tiebreakWinner.textContent = `Maior pedra: ${maxIdx + 1}ª — ${getLetterForNumber(tie.stones[maxIdx])}-${tie.stones[maxIdx]}`;
    }
  }

  if (ui.tiebreakSlots) {
    let html = '';
    for (let i = 0; i < tie.total; i++) {
      let badge;
      if (tie.phase === 'round') {
        badge = i < tie.registered
          ? `<div class="bingo-ball-wood w-24 h-24 xl:w-28 xl:h-28 rounded-full flex items-center justify-center shadow-md border border-white/25 text-3xl font-black ${i === tie.registered - 1 ? 'animate-ball-pop' : ''}" style="color: rgba(59,35,16,0.35)">?</div>`
          : `<div class="w-24 h-24 xl:w-28 xl:h-28 rounded-full flex items-center justify-center shadow-md border border-dashed border-violet-300/50 bg-slate-800/80 text-violet-200 text-3xl font-black">—</div>`;
      } else if (i < tie.revealedCount) {
        const num = tie.stones[i];
        const letter = getLetterForNumber(num);
        const crownCls = i === maxIdx ? 'ring-4 ring-emerald-400 scale-105' : '';
        const popCls = i === tie.revealedCount - 1 ? 'animate-ball-pop' : '';
        badge = `<div class="bingo-ball-wood w-24 h-24 xl:w-28 xl:h-28 rounded-full flex flex-col items-center justify-center shadow-md border border-white/25 ${popCls} ${crownCls}" style="color: ${WOOD_INK}"><span class="text-sm xl:text-base font-black leading-none">${letter}</span><span class="text-3xl xl:text-4xl font-black leading-none tabular-nums">${num}</span></div>`;
      } else {
        badge = `<div class="bingo-ball-wood w-24 h-24 xl:w-28 xl:h-28 rounded-full flex items-center justify-center shadow-md border border-white/25 text-3xl font-black ${i === tie.revealedCount ? 'animate-pulse' : 'opacity-50'}" style="color: rgba(59,35,16,0.35)">?</div>`;
      }
      const label = i === maxIdx ? `${i + 1}ª pedra · MAIOR` : `${i + 1}ª pedra`;
      const labelCls = i === maxIdx ? 'text-emerald-300' : 'text-slate-300';
      html += `<div class="flex flex-col items-center gap-1.5">${badge}<span class="text-xs xl:text-sm font-bold ${labelCls}">${label}</span></div>`;
    }
    ui.tiebreakSlots.innerHTML = html;
  }

  if (tie.phase === 'revealing') {
    restoreHeldTieBalls();
  } else {
    // Desfazer no operador: devolve ao globo as bolas cobertas além do registrado.
    while (heldTieBalls.length > tie.registered) {
      const ball = heldTieBalls[heldTieBalls.length - 1];
      restoreTieBallMaterial(ball);
      returnBallToGlobe(ball);
    }
  }
}

// =========================================================================
// 3. CENA 3D PRÓPRIA DO PROJETOR (ANIMAÇÃO GUIADA POR EVENTOS)
// =========================================================================
const GLOBE_CENTER = new THREE.Vector3(0, 2.45, 0);
const GLOBE_RADIUS = 2.65;
const BALL_RADIUS = 0.26;
const NUM_BAFFLES = 4;
const BAFFLE_WIDTH = 3.0;
const BAFFLE_DEPTH = 0.44;
const BAFFLE_THICKNESS = 0.04;
const BAFFLE_OUTER_R = GLOBE_RADIUS - 0.08;
const BAFFLE_RADIAL_POS = BAFFLE_OUTER_R - BAFFLE_DEPTH * 0.5;
const TRI_BAFFLE_DEPTH = 0.52;
const TRI_BAFFLE_HALF_BASE = 0.34;

function buildBaffleSegments(shape) {
  const segs = [];
  for (let i = 0; i < NUM_BAFFLES; i++) {
    const angle = (i / NUM_BAFFLES) * Math.PI * 2;
    const dy = Math.sin(angle);
    const dz = Math.cos(angle);
    const ny = Math.cos(angle);
    const nz = -Math.sin(angle);

    if (shape === 'triangular') {
      const rTip = BAFFLE_OUTER_R - TRI_BAFFLE_DEPTH;
      const tipY = rTip * dy;
      const tipZ = rTip * dz;
      for (const side of [-1, 1]) {
        const baseY = BAFFLE_OUTER_R * dy + side * TRI_BAFFLE_HALF_BASE * ny;
        const baseZ = BAFFLE_OUTER_R * dz + side * TRI_BAFFLE_HALF_BASE * nz;
        const vecY = baseY - tipY;
        const vecZ = baseZ - tipZ;
        const len = Math.hypot(vecY, vecZ);
        segs.push({
          midY: (tipY + baseY) * 0.5,
          midZ: (tipZ + baseZ) * 0.5,
          dirY: vecY / len,
          dirZ: vecZ / len,
          halfLen: len * 0.5,
        });
      }
    } else {
      segs.push({
        midY: dy * BAFFLE_RADIAL_POS,
        midZ: dz * BAFFLE_RADIAL_POS,
        dirY: dy,
        dirZ: dz,
        halfLen: BAFFLE_DEPTH * 0.5,
      });
    }
  }
  return segs;
}

const BAFFLE_SEGMENTS = {
  reta: buildBaffleSegments('reta'),
  triangular: buildBaffleSegments('triangular'),
};

const baffleGroups = { reta: null, triangular: null };

function syncBaffleShapeVisual() {
  if (!baffleGroups.reta || !baffleGroups.triangular) return;
  baffleGroups.reta.visible = globeSettings.baffleShape !== 'triangular';
  baffleGroups.triangular.visible = globeSettings.baffleShape === 'triangular';
}
const HATCH_LOCAL_POS = new THREE.Vector3(0, -GLOBE_RADIUS + 0.05, 0.42);

const VALID_BALL_WEIGHTS = ['leves', 'normal', 'pesadas'];
const WEIGHT_PRESETS = {
  leves: {
    gravity: -14.5,
    restitutionWall: 0.44,
    restitutionBall: 0.48,
    frictionWall: 0.20,
    frictionBall: 0.20,
    airDrag: 0.9993,
    rollingDrag: 0.994,
    maxWallTangentialRatio: 0.55,
    tumbleImpulse: 2.3,
    spinBoost: 3.0,
  },
  normal: {
    gravity: -21.0,
    restitutionWall: 0.30,
    restitutionBall: 0.34,
    frictionWall: 0.16,
    frictionBall: 0.24,
    airDrag: 0.9990,
    rollingDrag: 0.990,
    maxWallTangentialRatio: 0.48,
    tumbleImpulse: 1.65,
    spinBoost: 2.3,
  },
  pesadas: {
    gravity: -30.0,
    restitutionWall: 0.18,
    restitutionBall: 0.22,
    frictionWall: 0.14,
    frictionBall: 0.28,
    airDrag: 0.9985,
    rollingDrag: 0.985,
    maxWallTangentialRatio: 0.42,
    tumbleImpulse: 1.0,
    spinBoost: 1.6,
  },
};
const BASE_IDLE_SPEED = 0.18;
const BASE_SPIN_SPEED = 2.4;
const BASE_DRAW_SPEED = 2.6;
const BASE_HATCH_SPEED = 1.15;

const VALID_BAFFLE_SHAPES = ['reta', 'triangular'];
const VALID_TIEBREAK_MODES = ['overlay', 'globo'];
const globeSettings = {
  spinSpeed: 1.0,
  spinDir: 1,
  ballWeight: 'normal',
  baffleShape: 'triangular',
  tiebreakMode: 'overlay',
};
let spinPhase = 'idle'; // 'idle' | 'free' | 'draw' | 'hatch'

function getWeightPreset() {
  return WEIGHT_PRESETS[globeSettings.ballWeight] || WEIGHT_PRESETS.normal;
}

function getTargetSpinVel(baseSpeed) {
  return globeSettings.spinDir * baseSpeed * globeSettings.spinSpeed;
}

function applySpinTargetFromPhase() {
  if (spinPhase === 'free') targetAngularVel = getTargetSpinVel(BASE_SPIN_SPEED);
  else if (spinPhase === 'hatch') targetAngularVel = globeSettings.spinDir * BASE_HATCH_SPEED * Math.min(1.3, globeSettings.spinSpeed);
  else if (spinPhase === 'draw') targetAngularVel = getTargetSpinVel(BASE_DRAW_SPEED);
  else targetAngularVel = getTargetSpinVel(BASE_IDLE_SPEED);
}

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
const heldTieBalls = [];
let tieCoveredMaterial = null;
let hatchOpen = false;
let hatchAngle = 0;
let hatchOpenTime = 0;
let globeAngularVel = 0.18;
let targetAngularVel = 0.18;
let elapsedTime = 0;
let lastFrameTime = null;
let ballFontRefreshScheduled = false;

// Física espelhada da janela principal: mesmos presets de peso, solver e grade espacial.
let physicsAccumulator = 0;
const FIXED_DT = 1 / 60;
const SUB_STEPS = 5;

const PHYS_INNER_R = GLOBE_RADIUS - BALL_RADIUS - 0.07;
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

  // Veios longitudinais (polo a polo), com ondulação leve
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

  // Nó ocasional, sempre longe das áreas impressas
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

  // Impressão queimada direto na madeira, sem círculo branco
  [128, 384].forEach(cx => {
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
  applyTheme(currentTheme);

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

  // Materiais (estilo gaiola cromada clássica de arame)
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe6edf5, metalness: 0.94, roughness: 0.14 });
  const brushedSteelMat = new THREE.MeshStandardMaterial({ color: 0xa6b2c2, metalness: 0.86, roughness: 0.28 });
  const blackCapMat = new THREE.MeshStandardMaterial({ color: 0x161920, metalness: 0.16, roughness: 0.50 });
  const boardBlueMat = new THREE.MeshStandardMaterial({ color: 0x163d86, metalness: 0.12, roughness: 0.42 });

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
    new THREE.MeshBasicMaterial({ color: 0x60a5fa, transparent: true, opacity: 0.45 })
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

  // Base / pedestal azul com borda cromada e duas hastes verticais finas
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

  [-3.12, 3.12].forEach(x => {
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

  baffleGroups.reta = new THREE.Group();
  baffleGroups.triangular = new THREE.Group();
  for (const shape of VALID_BAFFLE_SHAPES) {
    for (const seg of BAFFLE_SEGMENTS[shape]) {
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
    globeGroup.add(baffleGroups[shape]);
  }
  syncBaffleShapeVisual();

  const POLAR_CAP_RADIUS = 0.68;
  const POLAR_ANGLE = Math.asin(POLAR_CAP_RADIUS / GLOBE_RADIUS);
  const POLAR_Y = Math.cos(POLAR_ANGLE) * GLOBE_RADIUS;
  const numMeridians = 24;
  const meridianGeo = new THREE.TorusGeometry(GLOBE_RADIUS, 0.022, 8, 44, Math.PI - POLAR_ANGLE * 2);
  for (let i = 0; i < numMeridians; i++) {
    const rib = new THREE.Mesh(meridianGeo, chromeMat);
    rib.rotation.y = (i / numMeridians) * Math.PI * 2;
    rib.rotation.z = -Math.PI / 2 + POLAR_ANGLE;
    rib.castShadow = true;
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

  // Manivela simples de arame cromado dobrado (lado direito)
  crankGroup = new THREE.Group();
  crankGroup.position.set(3.52, GLOBE_CENTER.y, 0);
  const crankArm = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.92, 12), chromeMat);
  crankArm.position.set(0.0, 0.44, 0);
  crankGroup.add(crankArm);
  const crankHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.56, 14), brushedSteelMat);
  crankHandle.rotation.z = Math.PI / 2;
  crankHandle.position.set(0.28, 0.88, 0);
  crankGroup.add(crankHandle);
  scene.add(crankGroup);

  // Calha curva metálica e bocal cilíndrico cromado inferior com alavanca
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
    new THREE.MeshStandardMaterial({
      color: 0xdbe4ee,
      metalness: 0.72,
      roughness: 0.22,
      transparent: true,
      opacity: 0.34,
    })
  );
  chuteTube.castShadow = true;
  scene.add(chuteTube);

  // Bandeja coletora preta com borda cromada (mantém a fila deslizante de 4 bolas)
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

  // 75 bolinhas com textura
  const sharedBallGeo = new THREE.SphereGeometry(BALL_RADIUS, 24, 24);
  const maxR = GLOBE_RADIUS - BALL_RADIUS - 0.32;
  const slotOrder = Array.from({ length: 75 }, (_, i) => i);
  for (let i = slotOrder.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = slotOrder[i];
    slotOrder[i] = slotOrder[j];
    slotOrder[j] = tmp;
  }
  for (let idx = 0; idx < 75; idx++) {
    const num = idx + 1;
    const slot = slotOrder[idx];
    const tex = createBallTexture(num);
    const mat = new THREE.MeshPhysicalMaterial({
      map: tex,
      roughness: 0.62,
      metalness: 0.0,
      clearcoat: 0.18,
      clearcoatRoughness: 0.5,
    });
    const mesh = new THREE.Mesh(sharedBallGeo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);

    const layer = Math.floor(slot / 15);
    const angle = (slot % 15) * ((Math.PI * 2) / 15) + layer * 0.45;
    const r = 0.45 + (slot % 3) * 0.48;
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
      trayShiftT: 1,
      trayFromX: 0,
      trayToX: 0,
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

const TRAY_CAPACITY = 4;
const TRAY_SLOT_SPACING = 0.56;

function getTraySlotX(slotIndex) {
  return (slotIndex - (TRAY_CAPACITY - 1) / 2) * TRAY_SLOT_SPACING;
}

function returnBallToGlobe(ball) {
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
  ball.vel.set(0, 0, 0);
  ball.angVel.set(0, 0, 0);
  ball.mesh.position.copy(GLOBE_CENTER).add(ball.localPos);
  ball.mesh.quaternion.copy(ball.quat);
}

// Mantém na bandeja apenas as últimas TRAY_CAPACITY bolas sorteadas.
function layoutTrayBalls(drawn, { animate = false, snapNumber = null } = {}) {
  const recent = drawn.slice(-TRAY_CAPACITY);
  const recentSet = new Set(recent);
  const drawnSet = new Set(drawn);

  for (const ball of balls) {
    if (drawnSet.has(ball.number) && !recentSet.has(ball.number)) {
      if (activeChuteBall === ball) activeChuteBall = null;
      if (ball.inTray) {
        ball.mesh.visible = false;
        ball.trayShiftT = 1;
      }
    }
  }

  recent.forEach((num, idx) => {
    const ball = balls.find(b => b.number === num);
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

    ball.quat.identity();
    ball.mesh.quaternion.copy(ball.quat);
  });
}

function syncBallsFromState(state, drawn, drawnSet) {
  // 1. Bolas que saíram da bandeja/calha e voltaram ao globo (desfazer/reiniciar).
  for (const ball of balls) {
    if (drawnSet.has(ball.number)) continue;
    if (activeChuteBall === ball) continue;
    if (!ball.inGlobe) returnBallToGlobe(ball);
  }

  // 2. Reconcilia a bola que está na calha na janela principal.
  const mainChuteNum = Number.isInteger(state.activeChuteNumber) ? state.activeChuteNumber : null;
  if (activeChuteBall && (drawnSet.has(activeChuteBall.number) || mainChuteNum !== activeChuteBall.number)) {
    if (!drawnSet.has(activeChuteBall.number) && mainChuteNum !== activeChuteBall.number) {
      returnBallToGlobe(activeChuteBall);
    }
    activeChuteBall = null;
  }
  if (mainChuteNum == null) {
    activeChuteBall = null;
  } else if (!drawnSet.has(mainChuteNum)) {
    const ball = balls.find(b => b.number === mainChuteNum);
    if (ball) {
      if (activeChuteBall !== ball) {
        ball.inGlobe = false;
        ball.onChute = true;
        ball.inTray = false;
        ball.trayBounceTime = 0;
        ball.mesh.visible = true;
        ball.chuteT = typeof state.activeChuteT === 'number'
          ? Math.max(0, Math.min(0.99, state.activeChuteT))
          : 0;
        ball.chuteSpeed = typeof state.activeChuteSpeed === 'number' ? state.activeChuteSpeed : 0.32;
      }
      activeChuteBall = ball;
    }
  }

  // 3. Mantém na bandeja apenas as últimas 4 bolas sorteadas, com animação de fila.
  layoutTrayBalls(drawn, { animate: true });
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

  if (typeof state.spinSpeed === 'number' && Number.isFinite(state.spinSpeed)) {
    globeSettings.spinSpeed = Math.min(2.0, Math.max(0.5, state.spinSpeed));
  }
  if (state.spinDir === -1 || state.spinDir === 1) {
    globeSettings.spinDir = state.spinDir;
  }
  if (VALID_BALL_WEIGHTS.includes(state.ballWeight)) {
    globeSettings.ballWeight = state.ballWeight;
  }
  if (VALID_BAFFLE_SHAPES.includes(state.baffleShape)) {
    globeSettings.baffleShape = state.baffleShape;
    syncBaffleShapeVisual();
  }
  if (VALID_TIEBREAK_MODES.includes(state.tiebreakMode)) {
    globeSettings.tiebreakMode = state.tiebreakMode;
  }
  if (state.theme === 'claro' || state.theme === 'escuro') {
    applyTheme(state.theme);
  }

  if (threeReady) {
    syncBallsFromState(state, drawn, seen);

    const newHatchOpen = !!state.hatchOpen && !state.freeSpinning;
    if (newHatchOpen && !hatchOpen) hatchOpenTime = 0;
    hatchOpen = newHatchOpen;

    if (state.freeSpinning) spinPhase = 'free';
    else if (state.activeChuteNumber != null) spinPhase = 'idle';
    else if (state.hatchOpen) spinPhase = 'hatch';
    else if (state.isAnimating) spinPhase = 'draw';
    else spinPhase = 'idle';
    applySpinTargetFromPhase();
  }

  if ('tiebreak' in state) renderTiebreak(state.tiebreak);

  const revealNum = Number.isInteger(state.revealNumber) ? state.revealNumber : null;
  if (revealNum != null) showReveal(revealNum, state.revealStage);
  else hideReveal();

  updateHUD();
}

function stepSinglePhysicsSubstep(subDt, activeBalls) {
  const preset = getWeightPreset();
  const maxWallSpeed = preset.maxWallTangentialRatio * Math.sqrt(Math.abs(preset.gravity) * PHYS_INNER_R);
  const effectiveWallOmega = Math.max(-maxWallSpeed / PHYS_INNER_R, Math.min(maxWallSpeed / PHYS_INNER_R, globeAngularVel));
  const isSpinningFast = Math.abs(globeAngularVel) > 0.75;

  // Inércia suave da gaiola cromada carregada de bolinhas
  const inertiaRate = Math.abs(targetAngularVel) > Math.abs(globeAngularVel) ? 2.1 : 0.95;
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

  // 1. Integração de gravidade, arrasto, queda anti-centrífuga e funil da portinhola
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
        b.vel.x += Math.sin(b.number * 2.17 + globeRotX * 3.1) * release * 0.9 * subDt;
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
  }

  // 2. Solver iterativo de colisões (3 iterações para pilha pesada bem estável)
  const activeBaffleSegs = BAFFLE_SEGMENTS[globeSettings.baffleShape] || BAFFLE_SEGMENTS.reta;
  const rotCos = Math.cos(globeRotX);
  const rotSin = Math.sin(globeRotX);
  for (let iter = 0; iter < 3; iter++) {
    // 2a. Colisão com as aletas móveis (reta ou triangular) e a parede interna
    for (let i = 0; i < activeBalls.length; i++) {
      const b = activeBalls[i];
      if (!b.inGlobe) continue;

      if (Math.abs(b.localPos.x) <= PHYS_HALF_BAFFLE_W) {
        for (let k = 0; k < activeBaffleSegs.length; k++) {
          const seg = activeBaffleSegs[k];
          // Pás são filhas de globeGroup (rotação +X): φ -> φ - globeRotX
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
      finished.mesh.position.set(getTraySlotX(TRAY_CAPACITY - 1), -0.82, 3.85);
      finished.quat.identity();
      finished.mesh.quaternion.copy(finished.quat);
      activeChuteBall = null;
      if (finished.tieCovered) {
        // Pedra Maior (Globo): a bola coberta não entra na bandeja do jogo;
        // fica retida e invisível até a rodada voltar ao globo.
        finished.inTray = false;
        finished.mesh.visible = false;
        heldTieBalls.push(finished);
      } else {
        const prospective = gameState.drawnSet.has(finished.number)
          ? gameState.drawn
          : [...gameState.drawn, finished.number];
        layoutTrayBalls(prospective, { animate: true, snapNumber: finished.number });
      }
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

  // Desliza as bolas que continuam visíveis na fila da bandeja
  for (let i = 0; i < balls.length; i++) {
    const b = balls[i];
    if (b.inTray && b.trayShiftT < 1) {
      b.trayShiftT = Math.min(1, b.trayShiftT + dt / 0.22);
      const eased = 1 - Math.pow(1 - b.trayShiftT, 3);
      b.mesh.position.x = b.trayFromX + (b.trayToX - b.trayFromX) * eased;
      if (b.trayShiftT >= 1) b.mesh.position.x = b.trayToX;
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
      syncBus.send({ type: 'projectorAck', ts: Date.now() });
      break;

    case 'state':
      applyProjectorState(message.state);
      break;

    case 'settings':
      if (typeof message.spinSpeed === 'number' && Number.isFinite(message.spinSpeed)) {
        globeSettings.spinSpeed = Math.min(2.0, Math.max(0.5, message.spinSpeed));
      }
      if (message.spinDir === -1 || message.spinDir === 1) {
        globeSettings.spinDir = message.spinDir;
      }
      if (VALID_BALL_WEIGHTS.includes(message.ballWeight)) {
        globeSettings.ballWeight = message.ballWeight;
      }
      if (VALID_BAFFLE_SHAPES.includes(message.baffleShape)) {
        globeSettings.baffleShape = message.baffleShape;
        syncBaffleShapeVisual();
      }
      if (VALID_TIEBREAK_MODES.includes(message.tiebreakMode)) {
        globeSettings.tiebreakMode = message.tiebreakMode;
      }
      if (message.theme === 'claro' || message.theme === 'escuro') {
        applyTheme(message.theme);
      }
      if (threeReady) applySpinTargetFromPhase();
      break;

    case 'bingo':
      showBingo(message.cardId, message.winMode);
      break;

    case 'drawStart':
      hideBingo();
      if (threeReady) {
        const preset = getWeightPreset();
        spinPhase = 'draw';
        applySpinTargetFromPhase();
        hatchOpen = false;
        for (const b of balls) {
          if (b.inGlobe) {
            b.vel.x += (Math.random() - 0.5) * (preset.spinBoost * 1.1);
            b.vel.y += Math.random() * (preset.spinBoost * 0.85);
            b.vel.z += (Math.random() - 0.5) * (preset.spinBoost * 1.1);
          }
        }
      }
      break;

    case 'spinStart':
      hideBingo();
      if (threeReady) {
        const preset = getWeightPreset();
        spinPhase = 'free';
        applySpinTargetFromPhase();
        hatchOpen = false;
        for (const b of balls) {
          if (b.inGlobe) {
            b.vel.x += (Math.random() - 0.5) * preset.spinBoost;
            b.vel.y += Math.random() * (preset.spinBoost * 0.78);
            b.vel.z += (Math.random() - 0.5) * preset.spinBoost;
          }
        }
      }
      break;

    case 'spinEnd':
      if (threeReady) {
        spinPhase = 'idle';
        applySpinTargetFromPhase();
      }
      break;

    case 'hatch':
      if (threeReady) {
        hatchOpen = !!message.open;
        if (hatchOpen) {
          hatchOpenTime = 0;
          spinPhase = 'hatch';
          applySpinTargetFromPhase();
        }
      }
      break;

    case 'ballExit':
      if (threeReady && Number.isInteger(message.number)) {
        hatchOpen = false;
        spinPhase = 'idle';
        applySpinTargetFromPhase();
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
          ball.trayShiftT = 1;
          ball.mesh.visible = true;
          ball.mesh.position.copy(chuteCurve.getPointAt(0));
          activeChuteBall = ball;
        }
      }
      break;

    case 'tiebreak':
      renderTiebreak(message.tiebreak);
      break;

    case 'tiebreakBallExit':
      if (threeReady) {
        hatchOpen = false;
        spinPhase = 'idle';
        applySpinTargetFromPhase();
        const candidates = balls.filter(b => b.inGlobe && !gameState.drawnSet.has(b.number) && !b.tieCovered);
        if (candidates.length > 0) {
          if (activeChuteBall && activeChuteBall.tieCovered) restoreHeldTieBalls();
          const ball = candidates[Math.floor(Math.random() * candidates.length)];
          setTieCovered(ball);
          ball.inGlobe = false;
          ball.onChute = true;
          ball.inTray = false;
          ball.chuteT = 0;
          ball.chuteSpeed = typeof message.speed === 'number' ? message.speed : 0.32;
          ball.trayBounceTime = 0;
          ball.trayShiftT = 1;
          ball.mesh.visible = true;
          ball.mesh.position.copy(chuteCurve.getPointAt(0));
          activeChuteBall = ball;
        }
      }
      break;

    case 'reveal':
      if (message.open && Number.isInteger(message.number)) showReveal(message.number, message.stage);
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
  syncBus.send({ type: 'projectorBye' });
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
window.addEventListener('focusin', wakeControls);
window.addEventListener('keydown', wakeControls);
wakeControls();

// =========================================================================
// 6. INICIALIZAÇÃO
// =========================================================================
initScene();
updateHUD();
updateFullscreenLabel();
if (threeReady) requestAnimationFrame(animate);
