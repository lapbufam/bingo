import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  LETTER_CONFIG,
  LETTERS,
  WOOD_INK,
  VALID_WIN_MODES,
  VALID_BALL_WEIGHTS,
  VALID_BAFFLE_SHAPES,
  VALID_PRESENTATION_MODES,
  VALID_TIEBREAK_MODES,
  VALID_SOUND_MODES,
  VALID_THEMES,
  DEFAULT_SPIN_TURNS,
  MIN_SPIN_TURNS,
  MAX_SPIN_TURNS,
  getLetterForNumber,
  escapeHtml,
  generateUniqueCardNumbers,
  checkCardWin,
} from './bingo-rules.js';
import { createBingoAudio } from './audio.js';
import { loadSavedState, saveState, loadTutorialDismissed, saveTutorialDismissed } from './storage.js';
import { createGloboStage } from './globo.js';
import { createProjectorPublisher } from './sync.js';
import { createTiebreakController } from './tiebreak.js';
import { createTutorialController } from './tutorial.js';
import { createRoomsController } from './rooms-controller.js';

// =========================================================================
// 1. ESTADO GLOBAL DO JOGO E REFERÊNCIAS DE UI
// =========================================================================
const state = {
  drawn: [],
  drawnSet: new Set(),
  isAnimating: false,
  isFreeSpinning: false,
  soundEnabled: true,
  cards: [],
  winMode: 'linha',
  spinSpeed: 1.0,
  spinTurns: DEFAULT_SPIN_TURNS,
  spinDir: 1,
  ballWeight: 'normal',
  baffleShape: 'escalonada',
  presentationMode: 'direta',
  tiebreakMode: 'overlay',
  soundMode: 'so-giro',
  theme: 'escuro',
  nextCardSeq: 1,
  revealTimeout: null,
  hatchTimeout: null,
};

const ui = {
  boardGrid: document.getElementById('board-grid'),
  boardGridMobile: document.getElementById('board-grid-mobile'),
  hudLastBall: document.getElementById('hud-last-ball'),
  hudLastLetter: document.getElementById('hud-last-letter'),
  hudLastNumber: document.getElementById('hud-last-number'),
  hudLastFive: document.getElementById('hud-last-five'),
  hudCounter: document.getElementById('hud-counter'),
  statusBadge: document.getElementById('status-badge'),
  mobileStatusPill: document.getElementById('mobile-status-pill'),
  btnDraw: document.getElementById('btn-draw'),
  btnDrawText: document.getElementById('btn-draw-text'),
  btnSpinOnly: document.getElementById('btn-spin-only'),
  btnSpinOnlyText: document.getElementById('btn-spin-only-text'),
  iconSpinOnly: document.getElementById('icon-spin-only'),
  btnUndo: document.getElementById('btn-undo'),
  btnReset: document.getElementById('btn-reset'),
  btnCards: document.getElementById('btn-cards'),
  btnTutorial: document.getElementById('btn-tutorial'),
  btnOpenSettings: document.getElementById('btn-open-settings'),
  settingsModal: document.getElementById('settings-modal'),
  btnCloseSettings: document.getElementById('btn-close-settings'),
  btnSoundMaster: document.getElementById('btn-sound-master'),
  btnSound: document.getElementById('btn-sound'),
  iconSoundOn: document.getElementById('icon-sound-on'),
  iconSoundOff: document.getElementById('icon-sound-off'),
  btnFullscreen: document.getElementById('btn-fullscreen'),
  btnResetCam: document.getElementById('btn-reset-cam'),
  btnOpenProjector: document.getElementById('btn-open-projector'),
  revealOverlay: document.getElementById('reveal-overlay'),
  revealCard: document.getElementById('reveal-card'),
  revealBall: document.getElementById('reveal-ball'),
  revealLetter: document.getElementById('reveal-letter'),
  revealNumber: document.getElementById('reveal-number'),
  btnCloseReveal: document.getElementById('btn-close-reveal'),
  revealOperatorHint: document.getElementById('reveal-operator-hint'),
  btnTiebreak: document.getElementById('btn-tiebreak'),
  tiebreakEntryHint: document.getElementById('tiebreak-entry-hint'),
  tiebreakOverlay: document.getElementById('tiebreak-overlay'),
  tiebreakModeBadge: document.getElementById('tiebreak-mode-badge'),
  tiebreakSetup: document.getElementById('tiebreak-setup'),
  tiebreakCountValue: document.getElementById('tiebreak-count-value'),
  tiebreakRemainingText: document.getElementById('tiebreak-remaining-text'),
  btnTiebreakDec: document.getElementById('btn-tiebreak-dec'),
  btnTiebreakInc: document.getElementById('btn-tiebreak-inc'),
  btnTiebreakCancelSetup: document.getElementById('btn-tiebreak-cancel-setup'),
  btnTiebreakStart: document.getElementById('btn-tiebreak-start'),
  tiebreakRound: document.getElementById('tiebreak-round'),
  tiebreakSlots: document.getElementById('tiebreak-slots'),
  btnTiebreakDraw: document.getElementById('btn-tiebreak-draw'),
  btnTiebreakUndoStone: document.getElementById('btn-tiebreak-undo-stone'),
  btnTiebreakCancelRound: document.getElementById('btn-tiebreak-cancel-round'),
  btnTiebreakShowSequence: document.getElementById('btn-tiebreak-show-sequence'),
  tiebreakReveal: document.getElementById('tiebreak-reveal'),
  tiebreakRevealSlots: document.getElementById('tiebreak-reveal-slots'),
  tiebreakWinner: document.getElementById('tiebreak-winner'),
  btnTiebreakRevealNext: document.getElementById('btn-tiebreak-reveal-next'),
  btnTiebreakCloseReveal: document.getElementById('btn-tiebreak-close-reveal'),
  boardDrawer: document.getElementById('board-drawer'),
  boardDrawerBackdrop: document.getElementById('board-drawer-backdrop'),
  btnOpenBoardDrawer: document.getElementById('btn-open-board-drawer'),
  btnCloseBoardDrawer: document.getElementById('btn-close-board-drawer'),
  cardsModal: document.getElementById('cards-modal'),
  btnCloseCards: document.getElementById('btn-close-cards'),
  btnGenerateCards: document.getElementById('btn-generate-cards'),
};

const rooms = createRoomsController({
  getWinMode: () => state.winMode,
  getDrawn: () => state.drawn,
  getDrawnSet: () => state.drawnSet,
  showToast,
});

function syncMobileStatus(text, colorClass = 'text-emerald-300') {
  if (ui.mobileStatusPill) {
    ui.mobileStatusPill.textContent = text;
    ui.mobileStatusPill.className = `sm:hidden inline-block text-[11px] font-bold leading-tight mt-0.5 ${colorClass}`;
  }
}

function showToast(msg, type = 'info') {
  const container = document.getElementById('toast-container');
  while (container.children.length >= 3) container.firstElementChild.remove();
  const el = document.createElement('div');
  const bg = type === 'success' ? 'bg-emerald-600' : type === 'error' ? 'bg-rose-600' : 'bg-slate-800';
  el.className = `${bg} text-white text-xs font-bold px-4 py-2.5 rounded-xl shadow-xl border border-white/15`;
  el.textContent = msg;
  container.appendChild(el);
  setTimeout(() => el.remove(), 3000);
}

// =========================================================================
// 2. MÓDULOS: ÁUDIO, GLOBO 3D, SYNC E PEDRA MAIOR
// =========================================================================
const audio = createBingoAudio();
audio.bindAutoUnlock();

let projectorWindow = null;
let revealStage = null;
let revealCurrentNumber = null;
let suppressSpaceClickUntil = 0;
let tiebreakController = null;

function getOpenRevealNumber() {
  if (ui.revealOverlay.classList.contains('hidden')) return null;
  return Number.isInteger(revealCurrentNumber) ? revealCurrentNumber : null;
}

function updateProjectorStatusUI(isConnected) {
  const btn = ui.btnOpenProjector;
  const dot = document.getElementById('projector-status-dot');
  const label = document.getElementById('projector-btn-label');
  if (dot) {
    dot.className = isConnected
      ? 'w-2 h-2 rounded-full bg-emerald-400 shrink-0 transition-colors'
      : 'w-2 h-2 rounded-full bg-slate-400/70 shrink-0 transition-colors';
  }
  if (label) label.textContent = isConnected ? 'Projetor ativo' : 'Projetor';
  if (btn) {
    btn.classList.toggle('border-emerald-400/60', isConnected);
    btn.classList.toggle('border-blue-400/40', !isConnected);
    const msg = isConnected
      ? 'Projetor conectado — clique para focar (Tecla P)'
      : 'Abrir janela dedicada do projetor (Tecla P)';
    btn.title = msg;
    btn.setAttribute('aria-label', msg);
  }
}

const globo = createGloboStage({
  container: document.getElementById('canvas-wrapper'),
  mode: 'interactive',
  OrbitControlsClass: OrbitControls,
  hooks: {
    onBallClack: (intensity) => audio.playBallClack(intensity),
    onGlobeSpin: (angularVel, count) => audio.updateGlobeSpin(angularVel, count),
    onTrayLand: () => audio.playTrayLand(),
    onHatchOpenChange(open) {
      audio.playHatchClick(open);
      projector.send({ type: 'hatch', open });
      if (open) {
        ui.btnDrawText.textContent = 'Portinhola Aberta...';
        ui.statusBadge.textContent = 'Portinhola aberta — aguardando bolinha...';
        ui.statusBadge.className = 'text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-400/40';
        syncMobileStatus('Portinhola aberta...', 'text-amber-300');
      }
    },
    onChuteExit(ballNum, speed) {
      ui.btnDrawText.textContent = 'Caindo na calha...';
      ui.statusBadge.textContent = 'Bolinha caindo na calha!';
      syncMobileStatus('Caindo na calha...', 'text-amber-300');
      audio.playChuteRoll();
      if (tiebreakController && tiebreakController.isCapturingGlobo()) {
        projector.send({ type: 'tiebreakBallExit', speed });
      } else {
        projector.send({ type: 'ballExit', number: ballNum, speed });
      }
    },
    onBallArrived(num, isTieCapture) {
      if (isTieCapture) tiebreakController.onGloboBallArrived(num);
      else onBallArrivedInTray(num);
    },
    onFreeSpinComplete() {
      if (!state.isFreeSpinning) return;
      state.isFreeSpinning = false;
      projector.send({ type: 'spinEnd' });
      ui.iconSpinOnly.classList.remove('animate-spin');
      ui.btnSpinOnlyText.textContent = 'Girar';
      if (!state.isAnimating) {
        ui.statusBadge.textContent = 'Pronto';
        ui.statusBadge.className = 'text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30';
        syncMobileStatus('Pronto', 'text-emerald-300');
      }
    },
    isTieGloboCapturing: () => !!(tiebreakController && tiebreakController.isCapturingGlobo()),
  },
});

const projector = createProjectorPublisher({
  onConnectionChange: updateProjectorStatusUI,
  getState() {
    const chute = globo.getActiveChuteInfo();
    const isTieGlobo = tiebreakController && tiebreakController.isGloboMode();
    const isTieCapturing = tiebreakController && tiebreakController.isCapturingGlobo();
    return {
      drawn: state.drawn.slice(),
      winMode: state.winMode,
      revealNumber: getOpenRevealNumber(),
      revealStage: ui.revealOverlay.classList.contains('hidden') ? null : revealStage,
      presentationMode: state.presentationMode,
      tiebreakMode: state.tiebreakMode,
      tiebreak: tiebreakController ? tiebreakController.getProjectorSnapshot() : null,
      isAnimating: state.isAnimating,
      hatchOpen: isTieCapturing ? false : globo.isHatchOpen(),
      activeChuteNumber: isTieGlobo ? null : chute.number,
      activeChuteSpeed: chute.speed,
      activeChuteT: chute.t,
      freeSpinning: state.isFreeSpinning,
      spinSpeed: state.spinSpeed,
      spinTurns: state.spinTurns,
      spinDir: state.spinDir,
      ballWeight: state.ballWeight,
      baffleShape: state.baffleShape,
      soundEnabled: state.soundEnabled,
      soundMode: state.soundMode,
      theme: state.theme,
    };
  },
});

function openProjectorWindow() {
  if (projectorWindow && !projectorWindow.closed) {
    try { projectorWindow.focus(); } catch { /* ignore */ }
    projector.notifyReady();
    return;
  }
  const availW = (window.screen && window.screen.availWidth) || 1280;
  const availH = (window.screen && window.screen.availHeight) || 720;
  const screenLeft = (window.screen && window.screen.availLeft) || 0;
  const screenTop = (window.screen && window.screen.availTop) || 0;
  const width = Math.max(800, Math.round(availW * 0.92));
  const height = Math.max(500, Math.round(Math.min(availH * 0.92, width * 9 / 16)));
  const left = Math.max(0, Math.round(screenLeft + (availW - width) / 2));
  const top = Math.max(0, Math.round(screenTop + (availH - height) / 2));
  let win = null;
  try {
    win = window.open('./projetor.html', 'bingo75_projetor', `popup=yes,width=${width},height=${height},left=${left},top=${top}`);
  } catch {
    win = null;
  }
  if (!win) {
    showToast('Não foi possível abrir a janela do projetor. Permita pop-ups para este site e tente novamente.', 'error');
    return;
  }
  projectorWindow = win;
  try { projectorWindow.focus(); } catch { /* ignore */ }
  projector.notifyReady();
  showToast('Janela do projetor aberta. Arraste-a para o segundo monitor.', 'success');
}

// Modal de confirmação customizado
let confirmCallback = null;
let confirmReturnFocus = null;
function closeConfirmModal({ invoke = false } = {}) {
  const m = document.getElementById('confirm-modal');
  const wasOpen = !m.classList.contains('hidden');
  m.classList.add('hidden');
  m.classList.remove('flex');
  const cb = confirmCallback;
  confirmCallback = null;
  if (wasOpen) {
    const target = confirmReturnFocus;
    confirmReturnFocus = null;
    if (target && document.contains(target) && typeof target.focus === 'function') {
      target.focus({ preventScroll: true });
    }
  }
  if (invoke && cb) cb();
}
function askConfirm(title, message, onOk) {
  const m = document.getElementById('confirm-modal');
  if (m.classList.contains('hidden')) {
    const active = document.activeElement;
    confirmReturnFocus = active && active !== document.body ? active : null;
  }
  document.getElementById('confirm-title').textContent = title;
  document.getElementById('confirm-message').textContent = message;
  confirmCallback = onOk;
  m.classList.remove('hidden');
  m.classList.add('flex');
  const safeBtn = document.getElementById('btn-confirm-cancel');
  if (safeBtn) safeBtn.focus({ preventScroll: true });
}
document.getElementById('btn-confirm-cancel').addEventListener('click', () => closeConfirmModal());
document.getElementById('btn-confirm-ok').addEventListener('click', () => closeConfirmModal({ invoke: true }));
document.getElementById('confirm-modal').addEventListener('click', (e) => {
  if (e.target === e.currentTarget) closeConfirmModal();
});

function stopFreeSpin() {
  state.isFreeSpinning = false;
  ui.iconSpinOnly.classList.remove('animate-spin');
  ui.btnSpinOnlyText.textContent = 'Girar';
}

function shouldSuppressSpaceClick() {
  if (Date.now() <= suppressSpaceClickUntil) {
    suppressSpaceClickUntil = 0;
    return true;
  }
  return false;
}

tiebreakController = createTiebreakController({
  ui,
  state,
  globo,
  audio,
  callbacks: {
    showToast,
    syncMobileStatus,
    updateHUD,
    askConfirm,
    closeRevealOverlay,
    stopFreeSpin,
    shouldSuppressSpaceClick,
    sendDrawStart: () => projector.send({ type: 'drawStart' }),
    sendTiebreakToProjector: (snapshot) => projector.send({ type: 'tiebreak', tiebreak: snapshot }),
    broadcastState: () => projector.broadcastState(),
  },
});
tiebreakController.bindEvents();

// =========================================================================
// 3. PAINEL, HUD E REVELAÇÃO DA BOLA
// =========================================================================
function populateBoardGrid(targetEl) {
  if (!targetEl) return;
  targetEl.innerHTML = '';

  LETTERS.forEach((letter) => {
    const hdr = document.createElement('div');
    hdr.className = 'wood-header-bg flex items-center justify-center font-black text-xs xl:text-sm py-0.5 rounded-md shadow-sm';
    hdr.style.color = '#201206';
    hdr.textContent = letter;
    targetEl.appendChild(hdr);
  });

  const lastNum = state.drawn.length > 0 ? state.drawn[state.drawn.length - 1] : null;
  for (let row = 0; row < 15; row++) {
    for (let col = 0; col < 5; col++) {
      const num = col * 15 + row + 1;
      const isDrawn = state.drawnSet.has(num);
      const isLast = num === lastNum;
      const cell = document.createElement('div');
      cell.textContent = num;
      cell.className = isDrawn
        ? `wood-cell-bg flex items-center justify-center font-extrabold tabular-nums text-xs xl:text-[13px] py-0.5 rounded-md shadow-md transition-all ${isLast ? 'ring-2 ring-white shadow-lg scale-[1.06] z-10 relative' : 'scale-[1.02]'}`
        : 'flex items-center justify-center font-semibold tabular-nums text-xs xl:text-[13px] py-0.5 rounded-md bg-slate-800/75 text-slate-400 border border-white/5 transition-all';
      if (isDrawn) cell.style.color = WOOD_INK;
      if (isLast) {
        cell.setAttribute('aria-current', 'true');
        cell.title = 'Última bola sorteada';
      }
      targetEl.appendChild(cell);
    }
  }
}

function renderBoard() {
  populateBoardGrid(ui.boardGrid);
  populateBoardGrid(ui.boardGridMobile);
}

function updateHUD() {
  const announcer = document.getElementById('ball-announcer');
  ui.hudCounter.textContent = `${state.drawn.length} / 75`;
  ui.btnUndo.disabled = state.drawn.length === 0 || state.isAnimating || tiebreakController.isActive();
  tiebreakController.updateEntryButton();

  if (state.drawn.length === 0) {
    ui.hudLastBall.classList.remove('bingo-ball-wood');
    ui.hudLastBall.style.background = '#334155';
    ui.hudLastLetter.textContent = '-';
    ui.hudLastLetter.style.color = '#475569';
    ui.hudLastNumber.textContent = '--';
    ui.hudLastNumber.style.color = '';
    ui.btnUndo.title = 'Nenhuma bola para desfazer';
    ui.btnUndo.setAttribute('aria-label', 'Desfazer última bola');
    if (announcer) announcer.textContent = '';
    ui.hudLastFive.innerHTML = '<span class="text-xs text-slate-400 italic">Aguardando sorteio...</span>';
  } else {
    const last = state.drawn[state.drawn.length - 1];
    const letter = getLetterForNumber(last);
    ui.hudLastBall.classList.add('bingo-ball-wood');
    ui.hudLastBall.style.background = '';
    ui.hudLastLetter.textContent = letter;
    ui.hudLastLetter.style.color = WOOD_INK;
    ui.hudLastNumber.textContent = last;
    ui.hudLastNumber.style.color = WOOD_INK;
    ui.btnUndo.title = `Desfazer última bola (${letter} ${last})`;
    ui.btnUndo.setAttribute('aria-label', `Desfazer última bola: ${letter} ${last}`);
    if (announcer) announcer.textContent = `Bola sorteada: ${letter} ${last}`;

    const lastFive = state.drawn.slice(-6, -1).reverse();
    ui.hudLastFive.innerHTML = lastFive.length === 0
      ? '<span class="text-xs text-slate-400 italic">Primeira bola sorteada!</span>'
      : lastFive.map((n) => `
          <div class="bingo-ball-wood w-9 h-9 xl:w-10 xl:h-10 rounded-full flex items-center justify-center font-black text-xs xl:text-sm shadow-md border border-white/25 shrink-0" style="color: ${WOOD_INK}">
            ${n}
          </div>
        `).join('');
  }

  renderBoard();
  rooms.updateProximity();
}

const REVEAL_AUTO_CLOSE_MS = 6000;
const REVEAL_LETTER_CLS = 'font-black leading-none text-4xl sm:text-5xl';
const REVEAL_LETTER_SOLO_CLS = 'font-black leading-none text-8xl sm:text-[7.5rem]';
const REVEAL_NUMBER_CLS = 'font-black leading-none tracking-tight tabular-nums text-slate-900 text-7xl sm:text-8xl';
let revealReturnFocus = null;
let revealProgrammaticFocus = false;

function applyRevealStage() {
  const letterOnly = revealStage === 'letter';
  ui.revealOverlay.classList.toggle('reveal-backdrop-letter', letterOnly);
  ui.revealLetter.className = letterOnly ? REVEAL_LETTER_SOLO_CLS : REVEAL_LETTER_CLS;
  ui.revealNumber.className = letterOnly ? `${REVEAL_NUMBER_CLS} hidden` : REVEAL_NUMBER_CLS;
  if (letterOnly) ui.revealNumber.setAttribute('aria-hidden', 'true');
  else ui.revealNumber.removeAttribute('aria-hidden');
  if (ui.revealOperatorHint) ui.revealOperatorHint.classList.toggle('hidden', !letterOnly);
  if (ui.btnCloseReveal) {
    const labelEl = document.getElementById('btn-close-reveal-text') || ui.btnCloseReveal;
    labelEl.textContent = letterOnly ? 'Revelar número' : 'Continuar';
  }
}

function startRevealAutoClose() {
  clearTimeout(state.revealTimeout);
  state.revealTimeout = setTimeout(closeRevealOverlay, REVEAL_AUTO_CLOSE_MS);
}

function advanceRevealOverlay() {
  if (ui.revealOverlay.classList.contains('hidden')) return;
  if (revealStage !== 'letter') {
    closeRevealOverlay();
    return;
  }
  revealStage = 'number';
  applyRevealStage();
  ui.revealNumber.classList.remove('animate-number-pop');
  void ui.revealNumber.offsetWidth;
  ui.revealNumber.classList.add('animate-number-pop');
  audio.playRevealChime();
  globo.burstConfetti(70, new THREE.Vector3(0, 1.0, 3.6));
  startRevealAutoClose();
  projector.send({ type: 'reveal', open: true, number: revealCurrentNumber, stage: 'number' });
}

function openRevealOverlay(num) {
  const letter = getLetterForNumber(num);
  revealStage = state.presentationMode === 'letra-numero' ? 'letter' : 'number';
  revealCurrentNumber = num;
  suppressSpaceClickUntil = 0;
  ui.revealBall.classList.add('bingo-ball-wood');
  ui.revealBall.style.background = '';
  ui.revealLetter.style.color = WOOD_INK;
  ui.revealLetter.textContent = letter;
  ui.revealNumber.textContent = num;
  ui.revealNumber.style.color = WOOD_INK;
  if (ui.revealOperatorHint) ui.revealOperatorHint.textContent = `Operador: ${letter}${num}`;
  applyRevealStage();

  const active = document.activeElement;
  if (!ui.revealOverlay.contains(active)) {
    revealReturnFocus = active && active !== document.body ? active : (ui.btnDraw || null);
  }

  ui.revealOverlay.classList.remove('hidden');
  ui.revealOverlay.classList.add('flex');
  ui.revealCard.classList.remove('animate-ball-pop');
  void ui.revealCard.offsetWidth;
  ui.revealCard.classList.add('animate-ball-pop');

  if (revealStage === 'number') startRevealAutoClose();
  else {
    clearTimeout(state.revealTimeout);
    state.revealTimeout = null;
  }
  projector.send({ type: 'reveal', open: true, number: num, stage: revealStage });

  const confirmModal = document.getElementById('confirm-modal');
  const otherDialogOpen = !ui.cardsModal.classList.contains('hidden') ||
    (confirmModal && !confirmModal.classList.contains('hidden'));
  if (ui.btnCloseReveal && !otherDialogOpen) {
    revealProgrammaticFocus = true;
    try {
      ui.btnCloseReveal.focus({ preventScroll: true });
    } finally {
      revealProgrammaticFocus = false;
    }
  }
}

function pauseRevealAutoClose() {
  clearTimeout(state.revealTimeout);
  state.revealTimeout = null;
}

function closeRevealOverlay() {
  const wasOpen = !ui.revealOverlay.classList.contains('hidden');
  revealStage = null;
  revealCurrentNumber = null;
  clearTimeout(state.revealTimeout);
  state.revealTimeout = null;
  ui.revealOverlay.classList.add('hidden');
  ui.revealOverlay.classList.remove('flex');
  ui.revealOverlay.classList.remove('reveal-backdrop-letter');
  if (wasOpen) {
    projector.send({ type: 'reveal', open: false });
    const target = revealReturnFocus;
    revealReturnFocus = null;
    if (target && document.contains(target) && typeof target.focus === 'function') {
      target.focus({ preventScroll: true });
    }
  }
}

// =========================================================================
// 4. SORTEIO, GIRO LIVRE, DESFAZER E REINICIAR
// =========================================================================
function spinGlobeOnly() {
  audio.unlock();
  if (state.isAnimating || tiebreakController.isActive()) return;

  closeRevealOverlay();
  state.isFreeSpinning = true;

  ui.iconSpinOnly.classList.add('animate-spin');
  ui.btnSpinOnlyText.textContent = 'Girando...';
  ui.statusBadge.textContent = `Girando (${state.spinTurns} ${state.spinTurns === 1 ? 'volta' : 'voltas'})...`;
  ui.statusBadge.className = 'text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-sky-500/20 text-sky-300 border border-sky-400/40';
  syncMobileStatus('Misturando...', 'text-sky-300');

  audio.playCrankEngage(false);
  globo.setSpinPhase('free', { impulse: true, impulseScale: 1.0, turns: state.spinTurns });
  projector.send({ type: 'spinStart', turns: state.spinTurns });
}

function drawNextBall() {
  audio.unlock();
  if (state.isAnimating || tiebreakController.isActive()) return;
  if (state.drawn.length >= 75) {
    showToast('Todas as 75 bolas já foram sorteadas!', 'info');
    return;
  }

  stopFreeSpin();
  closeRevealOverlay();
  clearTimeout(state.hatchTimeout);
  state.isAnimating = true;
  ui.btnDraw.disabled = true;
  ui.btnSpinOnly.disabled = true;
  ui.btnUndo.disabled = true;
  ui.btnDrawText.textContent = 'Girando Globo...';
  ui.statusBadge.textContent = 'Girando globo...';
  ui.statusBadge.className = 'text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-400/40';
  syncMobileStatus('Girando globo...', 'text-amber-300');

  audio.playCrankEngage(true);
  globo.setSpinPhase('draw', { impulse: true, impulseScale: 1.1 });
  projector.send({ type: 'drawStart' });

  const preSpinMs = state.drawn.length === 0 ? 2200 : 1350;
  state.hatchTimeout = setTimeout(() => {
    state.hatchTimeout = null;
    if (!state.isAnimating || globo.getActiveChuteInfo().number != null) return;
    globo.setSpinPhase('hatch');
    globo.setHatchOpen(true);
  }, preSpinMs);
}

function onBallArrivedInTray(num) {
  state.drawn.push(num);
  state.drawnSet.add(num);
  globo.layoutTray(state.drawn, { animate: true, snapNumber: num });
  saveState(state);
  state.isAnimating = false;
  ui.btnDraw.disabled = false;
  ui.btnSpinOnly.disabled = false;
  ui.btnDrawText.textContent = state.drawn.length >= 75 ? 'Fim do Jogo' : 'Sortear Bola';
  ui.statusBadge.textContent = 'Pronto';
  ui.statusBadge.className = 'text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30';
  syncMobileStatus('Pronto', 'text-emerald-300');
  updateHUD();
  openRevealOverlay(num);
  if (revealStage === 'number') {
    audio.playRevealChime();
    globo.burstConfetti(70, new THREE.Vector3(0, 1.0, 3.6));
  }
  projector.broadcastState();
}

function undoLastBall() {
  if (state.drawn.length === 0 || state.isAnimating || tiebreakController.isActive()) return;
  const lastNum = state.drawn.pop();
  state.drawnSet.delete(lastNum);
  saveState(state);
  globo.returnNumberToGlobe(lastNum, { scatter: false });
  globo.layoutTray(state.drawn, { animate: true });
  ui.btnDrawText.textContent = state.drawn.length >= 75 ? 'Fim do Jogo' : 'Sortear Bola';
  updateHUD();
  showToast(`Bola ${getLetterForNumber(lastNum)}-${lastNum} devolvida ao globo.`);
  projector.broadcastState();
}

function resetGameConfirmed() {
  if (tiebreakController.isActive()) tiebreakController.endRound();
  closeRevealOverlay();
  clearTimeout(state.hatchTimeout);
  state.hatchTimeout = null;
  state.drawn = [];
  state.drawnSet.clear();
  state.isAnimating = false;
  state.isFreeSpinning = false;
  globo.setHatchOpen(false, { notify: false });
  globo.setSpinPhase('idle');
  globo.initBalls();
  saveState(state);
  updateHUD();
  ui.btnDraw.disabled = false;
  ui.btnSpinOnly.disabled = false;
  ui.iconSpinOnly.classList.remove('animate-spin');
  ui.btnSpinOnlyText.textContent = 'Girar';
  ui.btnDrawText.textContent = 'Sortear Bola';
  ui.statusBadge.textContent = 'Pronto';
  ui.statusBadge.className = 'text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30';
  syncMobileStatus('Pronto', 'text-emerald-300');
  showToast('Jogo reiniciado com todas as 75 bolas!', 'success');
  projector.broadcastState();
}

// =========================================================================
// 5. GERADOR E CONFERÊNCIA DE CARTELAS
// =========================================================================
function createCards(qty) {
  for (let i = 0; i < qty; i++) {
    const id = '#' + String(state.nextCardSeq++).padStart(3, '0');
    state.cards.push({ id, grid: generateUniqueCardNumbers(), manualMarks: [] });
  }
  saveState(state);
  renderCardsModal();
  showToast(`${qty} cartela(s) gerada(s) com sucesso!`, 'success');
}

function getCardCellClass(autoMarked, manualMarked) {
  const base = 'card-cell aspect-square flex items-center justify-center rounded-md border text-sm transition cursor-pointer';
  if (autoMarked) return `${base} marked-auto bg-emerald-500 text-slate-950 font-black shadow-inner border-emerald-300`;
  if (manualMarked) return `${base} marked-manual bg-amber-400 text-slate-950 font-black border-amber-200`;
  return `${base} bg-slate-800/80 text-slate-200 font-bold border-white/10 hover:bg-slate-700`;
}

function getCardCellTitle(autoMarked, manualMarked) {
  if (autoMarked) return 'Número sorteado';
  if (manualMarked) return 'Anotação manual (não conta para BINGO)';
  return 'Clique para anotar (não conta para BINGO)';
}

function renderCardsModal(forceAll = false) {
  const gridEl = document.getElementById('cards-grid');
  const searchInput = document.getElementById('input-search-card');
  const query = forceAll ? '' : searchInput.value.trim().toUpperCase();
  const filtered = state.cards.filter((c) => c.id.toUpperCase().includes(query));

  if (filtered.length === 0) {
    const emptyMsg = state.cards.length === 0
      ? 'Clique em "+ Gerar Cartelas" para criar novas cartelas 5x5.'
      : 'Tente outro ID ou limpe a busca para ver todas as cartelas.';
    gridEl.innerHTML = `
      <div class="col-span-full py-12 text-center text-slate-400">
        <p class="text-sm font-bold">Nenhuma cartela encontrada.</p>
        <p class="text-xs mt-1">${emptyMsg}</p>
      </div>`;
    return;
  }

  gridEl.innerHTML = filtered.map((card) => {
    const isWinner = checkCardWin(card, state.drawnSet, state.winMode);
    const safeId = escapeHtml(card.id);
    const cellsHtml = [];

    LETTERS.forEach((l) => {
      cellsHtml.push(`
        <div class="card-header py-1 text-center font-black text-xs rounded-md" style="background:${LETTER_CONFIG[l].color};color:${LETTER_CONFIG[l].ink}">
          <span class="card-header-letter">${l}</span>
        </div>
      `);
    });

    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 5; c++) {
        const val = card.grid[r][c];
        if (val === 'LIVRE') {
          cellsHtml.push(`
            <div class="card-cell card-free aspect-square flex items-center justify-center rounded-md bg-amber-500/20 border border-amber-400/40 text-[11px] font-black text-amber-300">
              <span class="livre-main">LIVRE</span><span class="livre-ja-vale">(já vale)</span>
            </div>
          `);
        } else {
          const autoMarked = state.drawnSet.has(val);
          const manualMarked = card.manualMarks.includes(val);
          const cls = getCardCellClass(autoMarked, manualMarked);
          const title = escapeHtml(getCardCellTitle(autoMarked, manualMarked));
          cellsHtml.push(`<button type="button" data-card-id="${safeId}" data-num="${val}" title="${title}" class="${cls}">${val}</button>`);
        }
      }
    }

    return `
      <div class="bingo-card-print rounded-2xl p-4 bg-slate-950/75 border ${isWinner ? 'border-emerald-400 shadow-[0_0_25px_rgba(16,185,129,0.35)]' : 'border-white/10'} flex flex-col gap-2.5">
        <div class="flex items-baseline justify-between gap-2">
          <span class="card-print-title font-black text-sm text-sky-300 shrink-0">Cartela ${safeId}</span>
          ${isWinner
            ? `<button type="button" data-celebrate="${safeId}" class="no-print px-2.5 py-0.5 rounded-full bg-emerald-500 text-slate-950 text-[11px] font-black animate-pulse inline-flex items-center gap-1 cursor-pointer shrink-0"><svg class="w-3 h-3 shrink-0" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path stroke-linecap="round" stroke-linejoin="round" d="M12 3l2.2 4.5 5 .7-3.6 3.5.8 5-4.4-2.3-4.4 2.3.8-5-3.6-3.5 5-.7L12 3z"/></svg><span>BINGO! Comemorar</span></button>`
            : `<span class="no-print text-[11px] font-semibold text-slate-400 text-right leading-tight">Amarelo = anotação</span>`
          }
        </div>
        <div class="card-grid-print grid grid-cols-5 gap-1">${cellsHtml.join('')}</div>
      </div>
    `;
  }).join('');
}

function burstDomConfetti() {
  const host = ui.cardsModal;
  if (!host) return;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const colors = ['#2563eb', '#dc2626', '#f97316', '#16a34a', '#eab308', '#38bdf8', '#f59e0b'];
  for (let i = 0; i < 90; i++) {
    const piece = document.createElement('span');
    const size = 6 + Math.random() * 7;
    piece.style.cssText = 'position:absolute;top:-16px;pointer-events:none;z-index:80;border-radius:2px;';
    piece.style.left = (Math.random() * 100) + '%';
    piece.style.width = size + 'px';
    piece.style.height = (size * 1.6) + 'px';
    piece.style.background = colors[i % colors.length];
    host.appendChild(piece);
    const drift = (Math.random() - 0.5) * 220;
    const fall = Math.round(window.innerHeight * 0.75);
    const spin = 360 + Math.random() * 540;
    const anim = piece.animate([
      { transform: 'translate(0, 0) rotate(0deg)', opacity: 1 },
      { transform: `translate(${drift}px, ${fall}px) rotate(${spin}deg)`, opacity: 0.9 },
    ], { duration: 1800 + Math.random() * 1400, delay: Math.random() * 250, easing: 'cubic-bezier(.17,.67,.35,1)' });
    anim.onfinish = () => piece.remove();
    setTimeout(() => piece.remove(), 4000);
  }
}

function handleCardsGridClick(e) {
  const target = e.target instanceof Element ? e.target : null;
  if (!target) return;

  const celebrateBtn = target.closest('button[data-celebrate]');
  if (celebrateBtn) {
    const cardId = celebrateBtn.getAttribute('data-celebrate');
    audio.unlock();
    audio.playBingoFanfare();
    globo.burstConfetti(140, new THREE.Vector3(0, 2.0, 2.0));
    burstDomConfetti();
    projector.send({ type: 'bingo', cardId, winMode: state.winMode });
    showToast(`BINGO CONFIRMADO na Cartela ${cardId}!`, 'success');
    return;
  }

  const cellBtn = target.closest('button[data-card-id][data-num]');
  if (!cellBtn) return;
  const cid = cellBtn.getAttribute('data-card-id');
  const num = parseInt(cellBtn.getAttribute('data-num'), 10);
  if (!Number.isInteger(num)) return;
  const card = state.cards.find((c) => c.id === cid);
  if (!card || state.drawnSet.has(num)) return;

  const idx = card.manualMarks.indexOf(num);
  let isManual;
  if (idx >= 0) {
    card.manualMarks.splice(idx, 1);
    isManual = false;
  } else {
    card.manualMarks.push(num);
    isManual = true;
  }
  saveState(state);
  cellBtn.className = getCardCellClass(false, isManual);
  cellBtn.setAttribute('title', getCardCellTitle(false, isManual));
}

// =========================================================================
// 6. CONFIGURAÇÕES, MODAIS, DRAWER E ATALHOS
// =========================================================================
ui.btnDraw.addEventListener('click', drawNextBall);
ui.btnSpinOnly.addEventListener('click', spinGlobeOnly);
ui.btnUndo.addEventListener('click', undoLastBall);
ui.btnReset.addEventListener('click', () => {
  askConfirm(
    'Reiniciar Jogo',
    'Deseja devolver todas as bolas ao globo e zerar o painel atual? As cartelas salvas serão mantidas.',
    resetGameConfirmed
  );
});
ui.btnCloseReveal.addEventListener('click', (e) => {
  if (e.detail === 0 && shouldSuppressSpaceClick()) return;
  advanceRevealOverlay();
});
ui.revealOverlay.addEventListener('click', (e) => {
  if (e.target === ui.revealOverlay) advanceRevealOverlay();
});
ui.revealOverlay.addEventListener('pointerenter', pauseRevealAutoClose);
ui.revealOverlay.addEventListener('pointerdown', pauseRevealAutoClose);
ui.revealCard.addEventListener('pointerenter', pauseRevealAutoClose);
ui.revealCard.addEventListener('pointerdown', pauseRevealAutoClose);
ui.revealCard.addEventListener('focusin', () => {
  if (!revealProgrammaticFocus) pauseRevealAutoClose();
});

function syncSoundUI() {
  audio.setEnabled(state.soundEnabled);
  audio.setMode(state.soundMode);
  if (ui.iconSoundOn) ui.iconSoundOn.classList.toggle('hidden', !state.soundEnabled);
  if (ui.iconSoundOff) ui.iconSoundOff.classList.toggle('hidden', state.soundEnabled);
  if (ui.btnSoundMaster) {
    const masterText = document.getElementById('btn-sound-master-text');
    const masterOn = document.getElementById('icon-sound-master-on');
    const masterOff = document.getElementById('icon-sound-master-off');
    if (masterText) masterText.textContent = state.soundEnabled ? 'Som: Ligado' : 'Som: Desligado';
    else ui.btnSoundMaster.textContent = state.soundEnabled ? 'Som: Ligado' : 'Som: Desligado';
    if (masterOn) masterOn.classList.toggle('hidden', !state.soundEnabled);
    if (masterOff) masterOff.classList.toggle('hidden', state.soundEnabled);
    ui.btnSoundMaster.setAttribute('aria-pressed', state.soundEnabled ? 'true' : 'false');
  }
}

function toggleSoundMaster() {
  audio.unlock();
  state.soundEnabled = !state.soundEnabled;
  syncSoundUI();
  saveState(state);
}

ui.btnSound.addEventListener('click', toggleSoundMaster);
if (ui.btnSoundMaster) ui.btnSoundMaster.addEventListener('click', toggleSoundMaster);

ui.btnFullscreen.addEventListener('click', () => {
  if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
  else document.exitFullscreen().catch(() => {});
});
ui.btnResetCam.addEventListener('click', () => globo.resetCamera());
if (ui.btnOpenProjector) ui.btnOpenProjector.addEventListener('click', openProjectorWindow);

const rangeSpinSpeed = document.getElementById('range-spin-speed');
const labelSpinSpeed = document.getElementById('label-spin-speed');
const rangeSpinTurns = document.getElementById('range-spin-turns');
const labelSpinTurns = document.getElementById('label-spin-turns');
const spinDirButtons = Array.from(document.querySelectorAll('button[data-spin-dir]'));
const ballWeightButtons = Array.from(document.querySelectorAll('button[data-ball-weight]'));
const baffleShapeButtons = Array.from(document.querySelectorAll('button[data-baffle-shape]'));
const presentationButtons = Array.from(document.querySelectorAll('button[data-presentation-mode]'));
const tiebreakModeButtons = Array.from(document.querySelectorAll('button[data-tiebreak-mode]'));
const soundModeButtons = Array.from(document.querySelectorAll('button[data-sound-mode]'));
const themeButtons = Array.from(document.querySelectorAll('button[data-theme-mode]'));
const SEG_ACTIVE_CLS = 'flex-1 min-w-0 py-1.5 px-1.5 sm:px-2 rounded-lg text-xs font-bold border transition cursor-pointer inline-flex items-center justify-center gap-1 bg-blue-600/30 border-blue-400/70 text-blue-100';
const SEG_IDLE_CLS = 'flex-1 min-w-0 py-1.5 px-1.5 sm:px-2 rounded-lg text-xs font-bold border transition cursor-pointer inline-flex items-center justify-center gap-1 bg-slate-800/70 border-white/10 text-slate-300 hover:bg-slate-700/70';

function syncGlobeControlsUI() {
  if (rangeSpinSpeed) rangeSpinSpeed.value = String(state.spinSpeed);
  if (labelSpinSpeed) labelSpinSpeed.textContent = `${state.spinSpeed.toFixed(1)}×`;
  if (rangeSpinTurns) rangeSpinTurns.value = String(state.spinTurns);
  if (labelSpinTurns) labelSpinTurns.textContent = `${state.spinTurns} ${state.spinTurns === 1 ? 'volta' : 'voltas'}`;
  const toggleBtn = (btn, active) => {
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    btn.className = active ? SEG_ACTIVE_CLS : SEG_IDLE_CLS;
  };
  spinDirButtons.forEach((btn) => toggleBtn(btn, parseInt(btn.getAttribute('data-spin-dir'), 10) === state.spinDir));
  ballWeightButtons.forEach((btn) => toggleBtn(btn, btn.getAttribute('data-ball-weight') === state.ballWeight));
  baffleShapeButtons.forEach((btn) => toggleBtn(btn, btn.getAttribute('data-baffle-shape') === state.baffleShape));
  presentationButtons.forEach((btn) => toggleBtn(btn, btn.getAttribute('data-presentation-mode') === state.presentationMode));
  tiebreakModeButtons.forEach((btn) => toggleBtn(btn, btn.getAttribute('data-tiebreak-mode') === state.tiebreakMode));
  soundModeButtons.forEach((btn) => toggleBtn(btn, btn.getAttribute('data-sound-mode') === state.soundMode));
  themeButtons.forEach((btn) => toggleBtn(btn, btn.getAttribute('data-theme-mode') === state.theme));
}

function broadcastGlobeSettings() {
  projector.send({
    type: 'settings',
    spinSpeed: state.spinSpeed,
    spinTurns: state.spinTurns,
    spinDir: state.spinDir,
    ballWeight: state.ballWeight,
    baffleShape: state.baffleShape,
    presentationMode: state.presentationMode,
    tiebreakMode: state.tiebreakMode,
    soundEnabled: state.soundEnabled,
    soundMode: state.soundMode,
    theme: state.theme,
  });
}

function applyGlobeSettingChange() {
  globo.setSettings(state);
  syncGlobeControlsUI();
  saveState(state);
  broadcastGlobeSettings();
}

if (rangeSpinSpeed) {
  rangeSpinSpeed.addEventListener('input', (e) => {
    const v = parseFloat(e.target.value);
    if (!Number.isFinite(v)) return;
    state.spinSpeed = Math.min(2.0, Math.max(0.5, Math.round(v * 10) / 10));
    applyGlobeSettingChange();
  });
}
if (rangeSpinTurns) {
  rangeSpinTurns.addEventListener('input', (e) => {
    const v = parseInt(e.target.value, 10);
    if (!Number.isInteger(v)) return;
    state.spinTurns = Math.min(MAX_SPIN_TURNS, Math.max(MIN_SPIN_TURNS, v));
    applyGlobeSettingChange();
  });
}
spinDirButtons.forEach((btn) => btn.addEventListener('click', () => {
  state.spinDir = parseInt(btn.getAttribute('data-spin-dir'), 10) === -1 ? -1 : 1;
  applyGlobeSettingChange();
}));
ballWeightButtons.forEach((btn) => btn.addEventListener('click', () => {
  const w = btn.getAttribute('data-ball-weight');
  if (!VALID_BALL_WEIGHTS.includes(w)) return;
  state.ballWeight = w;
  applyGlobeSettingChange();
}));
baffleShapeButtons.forEach((btn) => btn.addEventListener('click', () => {
  const shape = btn.getAttribute('data-baffle-shape');
  if (!VALID_BAFFLE_SHAPES.includes(shape)) return;
  state.baffleShape = shape;
  applyGlobeSettingChange();
}));
presentationButtons.forEach((btn) => btn.addEventListener('click', () => {
  const mode = btn.getAttribute('data-presentation-mode');
  if (!VALID_PRESENTATION_MODES.includes(mode)) return;
  state.presentationMode = mode;
  applyGlobeSettingChange();
}));
tiebreakModeButtons.forEach((btn) => btn.addEventListener('click', () => {
  const mode = btn.getAttribute('data-tiebreak-mode');
  if (!VALID_TIEBREAK_MODES.includes(mode)) return;
  state.tiebreakMode = mode;
  applyGlobeSettingChange();
  showToast(`Pedra Maior: ${mode === 'globo' ? 'Globo 3D' : 'Overlay'} (vale da próxima rodada).`);
}));
soundModeButtons.forEach((btn) => btn.addEventListener('click', () => {
  const mode = btn.getAttribute('data-sound-mode');
  if (!VALID_SOUND_MODES.includes(mode)) return;
  state.soundMode = mode;
  audio.setMode(mode);
  syncGlobeControlsUI();
  saveState(state);
  broadcastGlobeSettings();
}));
themeButtons.forEach((btn) => btn.addEventListener('click', () => {
  const theme = btn.getAttribute('data-theme-mode');
  if (!VALID_THEMES.includes(theme)) return;
  state.theme = theme;
  applyGlobeSettingChange();
}));

let settingsReturnFocus = null;
function openSettingsModal() {
  if (!ui.settingsModal) return;
  const active = document.activeElement;
  if (!ui.settingsModal.contains(active)) {
    settingsReturnFocus = active && active !== document.body ? active : ui.btnOpenSettings;
  }
  ui.settingsModal.classList.remove('hidden');
  ui.settingsModal.classList.add('flex');
  syncGlobeControlsUI();
  syncSoundUI();
  if (ui.btnCloseSettings) ui.btnCloseSettings.focus({ preventScroll: true });
}
function closeSettingsModal() {
  if (!ui.settingsModal) return;
  const wasOpen = !ui.settingsModal.classList.contains('hidden');
  ui.settingsModal.classList.add('hidden');
  ui.settingsModal.classList.remove('flex');
  if (wasOpen) {
    const target = settingsReturnFocus || ui.btnOpenSettings;
    settingsReturnFocus = null;
    if (target && document.contains(target) && typeof target.focus === 'function') target.focus({ preventScroll: true });
  }
}
if (ui.btnOpenSettings) ui.btnOpenSettings.addEventListener('click', openSettingsModal);
if (ui.btnCloseSettings) ui.btnCloseSettings.addEventListener('click', closeSettingsModal);
if (ui.settingsModal) ui.settingsModal.addEventListener('click', (e) => { if (e.target === ui.settingsModal) closeSettingsModal(); });
const btnResetSettings = document.getElementById('btn-reset-settings');
if (btnResetSettings) {
  btnResetSettings.addEventListener('click', () => {
    state.spinSpeed = 1.0;
    state.spinTurns = 2;
    state.spinDir = 1;
    state.ballWeight = 'normal';
    state.baffleShape = 'escalonada';
    state.presentationMode = 'direta';
    state.tiebreakMode = 'overlay';
    state.soundEnabled = true;
    state.soundMode = 'so-giro';
    state.theme = 'escuro';
    state.winMode = 'linha';
    const winModeSelect = document.getElementById('select-win-mode');
    if (winModeSelect) winModeSelect.value = 'linha';
    syncSoundUI();
    applyGlobeSettingChange();
    renderCardsModal();
    showToast('Configurações restauradas para o padrão.', 'success');
  });
}

let cardsModalReturnFocus = null;
const cardsGridEl = document.getElementById('cards-grid');
cardsGridEl.addEventListener('click', handleCardsGridClick);

let cardsPrintSnapshot = null;
function prepareCardsForPrint() {
  if (cardsPrintSnapshot) return;
  const searchInput = document.getElementById('input-search-card');
  cardsPrintSnapshot = { searchValue: searchInput ? searchInput.value : '', scrollTop: cardsGridEl.scrollTop };
  renderCardsModal(true);
}
function restoreCardsAfterPrint() {
  if (!cardsPrintSnapshot) return;
  const snapshot = cardsPrintSnapshot;
  cardsPrintSnapshot = null;
  const searchInput = document.getElementById('input-search-card');
  if (searchInput) searchInput.value = snapshot.searchValue;
  renderCardsModal();
  cardsGridEl.scrollTop = snapshot.scrollTop;
}

function openCardsModal() {
  if (ui.cardsModal.classList.contains('hidden')) {
    const active = document.activeElement;
    cardsModalReturnFocus = active && active !== document.body ? active : ui.btnCards;
  }
  renderCardsModal();
  ui.cardsModal.classList.remove('hidden');
  ui.cardsModal.classList.add('flex');
  if (ui.btnCloseCards && typeof ui.btnCloseCards.focus === 'function') ui.btnCloseCards.focus({ preventScroll: true });
}
function closeCardsModal() {
  const wasOpen = !ui.cardsModal.classList.contains('hidden');
  ui.cardsModal.classList.add('hidden');
  ui.cardsModal.classList.remove('flex');
  if (wasOpen) {
    const target = cardsModalReturnFocus || ui.btnCards;
    cardsModalReturnFocus = null;
    if (target && document.contains(target) && typeof target.focus === 'function') target.focus({ preventScroll: true });
  }
}
ui.btnCards.addEventListener('click', openCardsModal);
ui.btnCloseCards.addEventListener('click', closeCardsModal);
ui.cardsModal.addEventListener('click', (e) => { if (e.target === ui.cardsModal) closeCardsModal(); });
ui.btnGenerateCards.addEventListener('click', () => {
  const qty = parseInt(document.getElementById('select-card-qty').value, 10) || 4;
  createCards(qty);
});
document.getElementById('btn-print-cards').addEventListener('click', () => {
  prepareCardsForPrint();
  window.print();
});
window.addEventListener('beforeprint', prepareCardsForPrint);
window.addEventListener('afterprint', restoreCardsAfterPrint);
document.getElementById('btn-clear-cards').addEventListener('click', () => {
  askConfirm('Limpar Cartelas', 'Deseja apagar todas as cartelas salvas?', () => {
    state.cards = [];
    state.nextCardSeq = 1;
    saveState(state);
    renderCardsModal();
  });
});
document.getElementById('select-win-mode').addEventListener('change', (e) => {
  state.winMode = VALID_WIN_MODES.includes(e.target.value) ? e.target.value : 'linha';
  saveState(state);
  renderCardsModal();
  rooms.updateProximity();
});
document.getElementById('input-search-card').addEventListener('input', () => renderCardsModal());

let boardDrawerReturnFocus = null;
function openBoardDrawer() {
  if (!ui.boardDrawer.classList.contains('drawer-open')) {
    const active = document.activeElement;
    boardDrawerReturnFocus = active && active !== document.body ? active : ui.btnOpenBoardDrawer;
  }
  ui.boardDrawer.classList.remove('drawer-closed');
  ui.boardDrawer.classList.add('drawer-open');
  ui.boardDrawer.removeAttribute('aria-hidden');
  ui.boardDrawer.removeAttribute('inert');
  ui.boardDrawerBackdrop.classList.remove('hidden');
  if (ui.btnCloseBoardDrawer) ui.btnCloseBoardDrawer.focus({ preventScroll: true });
}
function closeBoardDrawer() {
  const wasOpen = ui.boardDrawer.classList.contains('drawer-open');
  ui.boardDrawer.classList.remove('drawer-open');
  ui.boardDrawer.classList.add('drawer-closed');
  ui.boardDrawer.setAttribute('aria-hidden', 'true');
  ui.boardDrawer.setAttribute('inert', '');
  ui.boardDrawerBackdrop.classList.add('hidden');
  if (wasOpen) {
    const target = boardDrawerReturnFocus || ui.btnOpenBoardDrawer;
    boardDrawerReturnFocus = null;
    if (target && document.contains(target) && typeof target.focus === 'function') target.focus({ preventScroll: true });
  }
}
if (ui.btnOpenBoardDrawer) ui.btnOpenBoardDrawer.addEventListener('click', openBoardDrawer);
if (ui.btnCloseBoardDrawer) ui.btnCloseBoardDrawer.addEventListener('click', closeBoardDrawer);
if (ui.boardDrawerBackdrop) ui.boardDrawerBackdrop.addEventListener('click', closeBoardDrawer);

const tutorial = createTutorialController({
  isDismissed: loadTutorialDismissed,
  setDismissed: saveTutorialDismissed,
  getTriggerEl: () => ui.btnTutorial || ui.btnDraw,
  steps: [
    {
      selector: '#canvas-wrapper',
      placement: 'right',
      padding: 0,
      title: 'Globo 3D interativo',
      body: 'Aqui ficam as 75 bolas de madeira dentro do globo. Arraste para girar a câmera e use o scroll (ou pinça) para aproximar.',
      shortcut: 'C reseta a câmera',
    },
    {
      selector: '#hud-summary-card',
      placement: 'left',
      title: 'Última bola e histórico',
      body: 'Acompanhe a bola sorteada no momento, o contador total (0 / 75) e as últimas 5 bolas chamadas.',
    },
    {
      selector: '#btn-draw',
      placement: 'left',
      title: 'Sortear Bola',
      body: 'Gira o globo, abre a portinhola e libera uma nova bola na calha até a bandeja coletora.',
      shortcut: 'ESPAÇO',
    },
    {
      selector: '#btn-spin-only',
      placement: 'left',
      title: 'Girar sem sortear',
      body: 'Mistura as bolas no globo sem retirar nenhuma pedra. A quantidade de voltas agora pode ser ajustada nas Configurações.',
      shortcut: 'G',
    },
    {
      selector: '#secondary-controls',
      placement: 'left',
      title: 'Desfazer, Cartelas e Reiniciar',
      body: 'Devolva a última bola ao globo, gere ou confira cartelas 5×5 (com impressão A4) ou reinicie a partida.',
    },
    {
      selector: '#extra-controls',
      placement: 'left',
      title: 'Projetor e Pedra Maior',
      body: 'Abra uma janela limpa para segundo monitor/projetor e faça desempates com a Pedra Maior sem alterar o jogo.',
      shortcut: 'P abre o projetor',
    },
    {
      selector: '#board-panel',
      placement: 'left',
      optional: true,
      title: 'Painel Geral (1–75)',
      body: 'Veja todas as bolas sorteadas agrupadas por B-I-N-G-O, com destaque visual na última pedra.',
    },
    {
      selector: '#btn-open-board-drawer',
      placement: 'top',
      optional: true,
      title: 'Grade Completa (1–75)',
      body: 'No celular, toque aqui para abrir o painel geral com todas as bolas sorteadas.',
    },
    {
      selector: '#btn-open-settings',
      placement: 'bottom',
      title: 'Configurações do globo',
      body: '• Velocidade (0.5×–2.0×): rapidez do giro.\n• Giros (1–10): voltas ao clicar em “Girar”.\n• Sentido: horário ou anti-horário.\n• Peso: leves (pulam mais), normal ou pesadas (mais firmes).',
      shortcut: 'O',
    },
    {
      selector: '#btn-open-settings',
      placement: 'bottom',
      title: 'Formatos de palhetas',
      body: '• Reta: 4 pás clássicas.\n• Oblíqua: pás em ±28° que cruzam as bolas.\n• Escalonada: 20 aletas (laterais + centro).\n• Triangular: pás em V + 4 pinos inclinados 3D.',
      shortcut: 'O',
    },
    {
      selector: '#btn-open-settings',
      placement: 'bottom',
      title: 'Apresentação, Desempate e Mais',
      body: '• Apresentação: Direta ou Letra → Número.\n• Pedra Maior: Overlay ou Globo 3D.\n• Som: Só o giro ou Completo (madeira).\n• Tema: Escuro ou Claro (com projetor).\n• Vitória: Quina ou Cartela Cheia.',
      shortcut: 'O',
    },
    {
      selector: '#btn-tutorial',
      placement: 'bottom',
      title: 'Ajuda e Atalhos',
      body: 'Espaço: sortear · G: girar · C: resetar câmera · M: som · F: tela cheia · P: projetor · O: configurações · Esc: fechar modais.\nClique aqui quando quiser rever o tour.',
      shortcut: 'H',
    },
  ],
});

if (ui.btnTutorial) ui.btnTutorial.addEventListener('click', () => tutorial.open());

const FOCUSABLE_SELECTOR = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
function isElementVisible(el) {
  if (!el) return false;
  const style = window.getComputedStyle(el);
  return style.visibility !== 'hidden' && style.display !== 'none' && el.getClientRects().length > 0;
}
function getVisibleDialog() {
  const candidates = [
    tutorial.getOverlayEl(),
    document.getElementById('confirm-modal'),
    ui.settingsModal,
    rooms.getModalEl(),
    ui.cardsModal,
    ui.tiebreakOverlay,
    ui.boardDrawer,
    ui.revealOverlay,
  ];
  for (const el of candidates) {
    if (!el) continue;
    const isOpen = el === ui.boardDrawer ? el.classList.contains('drawer-open') : !el.classList.contains('hidden');
    if (isOpen && isElementVisible(el)) return el;
  }
  return null;
}

window.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const target = e.target;
  const tagName = target && target.tagName;
  const isEditable = tagName === 'INPUT' || tagName === 'SELECT' || tagName === 'TEXTAREA' || (target && target.isContentEditable);

  const tutorialOpen = tutorial.isOpen();
  const confirmOpen = !document.getElementById('confirm-modal').classList.contains('hidden');
  const settingsOpen = ui.settingsModal && !ui.settingsModal.classList.contains('hidden');
  const roomsOpen = rooms.isOpen();
  const cardsOpen = !ui.cardsModal.classList.contains('hidden');
  const revealOpen = !ui.revealOverlay.classList.contains('hidden');
  const tiebreakOpen = ui.tiebreakOverlay && !ui.tiebreakOverlay.classList.contains('hidden');
  const drawerOpen = ui.boardDrawer.classList.contains('drawer-open');

  if (e.key === 'Tab') {
    const dialog = getVisibleDialog();
    if (dialog) {
      const focusables = Array.from(dialog.querySelectorAll(FOCUSABLE_SELECTOR)).filter(isElementVisible);
      if (focusables.length === 0) e.preventDefault();
      else {
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;
        if (!dialog.contains(active)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus({ preventScroll: true });
        } else if (e.shiftKey && (active === first || !focusables.includes(active))) {
          e.preventDefault();
          last.focus({ preventScroll: true });
        } else if (!e.shiftKey && (active === last || !focusables.includes(active))) {
          e.preventDefault();
          first.focus({ preventScroll: true });
        }
      }
      return;
    }
  }

  if (e.key === 'Escape') {
    if (tutorialOpen) return tutorial.close();
    if (confirmOpen) return closeConfirmModal();
    if (settingsOpen) return closeSettingsModal();
    if (roomsOpen) return rooms.closeModal();
    if (tiebreakOpen) {
      const tb = tiebreakController.getState();
      if (!tb) return tiebreakController.closeSetup();
      if (tb.phase === 'revealing') return tiebreakController.endRound();
      return tiebreakController.cancelRound();
    }
    if (revealOpen) closeRevealOverlay();
    if (drawerOpen) closeBoardDrawer();
    if (cardsOpen) closeCardsModal();
    return;
  }

  if (tutorialOpen) {
    if (isEditable || e.repeat) return;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      tutorial.next();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      tutorial.prev();
    } else if (e.key.toLowerCase() === 'h') {
      tutorial.close();
    }
    return;
  }

  if (isEditable || e.repeat) return;

  if (e.code === 'Space') {
    if (tiebreakOpen) {
      const tb = tiebreakController.getState();
      if (tb && tb.phase === 'revealing' && tb.revealedCount < tb.total) {
        e.preventDefault();
        suppressSpaceClickUntil = Date.now() + 500;
        tiebreakController.advanceReveal();
      }
      return;
    }
    if (revealOpen) {
      e.preventDefault();
      suppressSpaceClickUntil = Date.now() + 500;
      advanceRevealOverlay();
      return;
    }
    if (confirmOpen || cardsOpen || settingsOpen) return;
    e.preventDefault();
    drawNextBall();
  } else if (e.key.toLowerCase() === 'g') {
    if (!confirmOpen && !cardsOpen && !revealOpen && !settingsOpen && !tiebreakOpen) spinGlobeOnly();
  } else if (e.key.toLowerCase() === 'c') {
    if (!confirmOpen && !cardsOpen && !revealOpen && !settingsOpen && !tiebreakOpen) ui.btnResetCam.click();
  } else if (e.key.toLowerCase() === 'm') {
    if (!confirmOpen && !cardsOpen && !revealOpen && !settingsOpen && !tiebreakOpen) ui.btnSound.click();
  } else if (e.key.toLowerCase() === 'f') {
    if (!confirmOpen && !cardsOpen && !revealOpen && !settingsOpen && !tiebreakOpen) ui.btnFullscreen.click();
  } else if (e.key.toLowerCase() === 'p') {
    if (!confirmOpen && !cardsOpen && !revealOpen && !settingsOpen) openProjectorWindow();
  } else if (e.key.toLowerCase() === 'o') {
    if (confirmOpen || cardsOpen || revealOpen || tiebreakOpen) return;
    if (settingsOpen) closeSettingsModal();
    else openSettingsModal();
  } else if (e.key.toLowerCase() === 'h') {
    if (confirmOpen || cardsOpen || revealOpen || tiebreakOpen || settingsOpen) return;
    tutorial.open();
  }
});

// =========================================================================
// 7. INICIALIZAÇÃO
// =========================================================================
function restoreSavedGameState() {
  const winModeSelect = document.getElementById('select-win-mode');
  if (winModeSelect) winModeSelect.value = state.winMode;

  globo.setSettings(state);
  syncGlobeControlsUI();
  syncSoundUI();

  if (state.drawn.length === 0) {
    ui.btnDrawText.textContent = 'Sortear Bola';
    return;
  }

  globo.layoutTray(state.drawn, { animate: false });
  ui.btnDraw.disabled = state.drawn.length >= 75;
  ui.btnDrawText.textContent = state.drawn.length >= 75 ? 'Fim do Jogo' : 'Sortear Bola';
}

loadSavedState(state);
rooms.init();
globo.initScene();
restoreSavedGameState();
updateHUD();
globo.startLoop();

if (!loadTutorialDismissed()) {
  setTimeout(() => {
    if (!getVisibleDialog()) tutorial.open();
  }, 450);
}
