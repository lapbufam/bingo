import {
  LETTERS,
  WOOD_INK,
  getLetterForNumber,
  sanitizeTiebreakSnapshot,
  getTiebreakWinnerIndex,
} from './bingo-rules.js';
import { createGloboStage } from './globo.js';
import { createProjectorSubscriber } from './sync.js';

// =========================================================================
// 1. REFERÊNCIAS DE UI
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
  tiebreakMode: 'overlay',
};

const REVEAL_LETTER_CLS = 'font-black leading-none text-4xl sm:text-5xl xl:text-6xl';
const REVEAL_LETTER_SOLO_CLS = 'font-black leading-none text-8xl sm:text-9xl xl:text-[11rem]';
const REVEAL_NUMBER_CLS = 'font-black leading-none tracking-tight tabular-nums text-slate-900 text-8xl sm:text-9xl xl:text-[10rem]';

// =========================================================================
// 2. PALCO 3D COMPARTILHADO (assets/globo.js)
// =========================================================================
const globo = createGloboStage({
  container,
  mode: 'projector',
  throwOnWebGLFailure: false,
  fallbackMessage: 'O palco 3D do projetor não pôde ser iniciado porque o WebGL não está disponível neste dispositivo. O painel de sorteio continua sendo atualizado.',
});

// =========================================================================
// 3. PAINEL, HUD, OVERLAYS E PEDRA MAIOR
// =========================================================================
function renderBoard() {
  const target = ui.boardGrid;
  if (!target) return;
  target.innerHTML = '';

  LETTERS.forEach((letter) => {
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
      if (isDrawn) cell.style.color = WOOD_INK;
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

function renderTiebreak(raw) {
  const tie = sanitizeTiebreakSnapshot(raw);
  if (!ui.tiebreakOverlay) return;
  if (!tie) {
    ui.tiebreakOverlay.classList.add('hidden');
    ui.tiebreakOverlay.classList.remove('flex');
    if (globo.isReady()) {
      globo.restoreHeldTieBalls();
      globo.layoutTray(gameState.drawn, { animate: false });
    }
    return;
  }

  hideBingo();
  hideReveal();
  ui.tiebreakOverlay.classList.remove('hidden');
  ui.tiebreakOverlay.classList.add('flex');

  const crowned = tie.phase === 'revealing' && tie.revealedCount >= tie.total;
  const maxIdx = crowned ? getTiebreakWinnerIndex(tie.stones) : -1;

  if (ui.tiebreakProgress) {
    ui.tiebreakProgress.textContent = tie.phase === 'round'
      ? `Sorteando: ${tie.registered} de ${tie.total} pedras registradas`
      : (crowned
        ? `Revelação concluída (${tie.total} de ${tie.total})`
        : `Revelando: ${tie.revealedCount} de ${tie.total}`);
  }
  if (ui.tiebreakWinner) {
    ui.tiebreakWinner.classList.toggle('hidden', !crowned);
    if (crowned && maxIdx >= 0) {
      const num = tie.stones[maxIdx];
      ui.tiebreakWinner.textContent = `MAIOR PEDRA: ${maxIdx + 1}ª — ${getLetterForNumber(num)}-${num}`;
    }
  }
  if (ui.tiebreakSlots) {
    let html = '';
    for (let i = 0; i < tie.total; i++) {
      let badge;
      if (tie.phase === 'round') {
        const cls = i < tie.registered
          ? 'bg-violet-600/35 border-violet-300/70 text-violet-100'
          : (i === tie.registered ? 'bg-slate-800/80 border-violet-300/50 text-violet-200 animate-pulse' : 'bg-slate-800/60 border-slate-500/40 text-slate-400 opacity-60');
        badge = `<div class="w-24 h-24 sm:w-28 sm:h-28 rounded-full flex items-center justify-center shadow-lg border-2 border-dashed text-4xl font-black shrink-0 ${cls}">?</div>`;
      } else if (i < tie.revealedCount) {
        const num = tie.stones[i];
        const letter = getLetterForNumber(num);
        const crownCls = i === maxIdx ? 'ring-4 ring-emerald-400 scale-105' : '';
        const popCls = i === tie.revealedCount - 1 ? 'animate-ball-pop' : '';
        badge = `<div class="bingo-ball-wood w-24 h-24 sm:w-28 sm:h-28 rounded-full flex flex-col items-center justify-center shadow-xl border-2 border-white/30 shrink-0 ${crownCls} ${popCls}" style="color: ${WOOD_INK}"><span class="text-lg font-black leading-none">${letter}</span><span class="text-3xl sm:text-4xl font-black leading-none tabular-nums">${num}</span></div>`;
      } else {
        const cls = i === tie.revealedCount ? 'animate-pulse border-violet-300/60' : 'opacity-50 border-slate-500/40';
        badge = `<div class="w-24 h-24 sm:w-28 sm:h-28 rounded-full flex items-center justify-center shadow-lg border-2 border-dashed bg-slate-800/80 text-violet-200 text-4xl font-black shrink-0 ${cls}">?</div>`;
      }
      const label = i === maxIdx ? `${i + 1}ª pedra · MAIOR` : `${i + 1}ª pedra`;
      const labelCls = i === maxIdx ? 'text-emerald-300' : 'text-slate-300';
      html += `<div class="flex flex-col items-center gap-2">${badge}<span class="text-sm font-bold ${labelCls}">${label}</span></div>`;
    }
    ui.tiebreakSlots.innerHTML = html;
  }

  if (globo.isReady() && tie.phase === 'round') {
    const mode = tie.mode || gameState.tiebreakMode;
    if (mode === 'globo') globo.syncCoveredTieBalls(tie.registered, gameState.drawnSet);
  }
}

function applyProjectorState(state) {
  if (!state || typeof state !== 'object') return;
  gameState.drawn = state.drawn;
  gameState.drawnSet = new Set(state.drawn);
  if (state.tiebreakMode === 'globo' || state.tiebreakMode === 'overlay') {
    gameState.tiebreakMode = state.tiebreakMode;
  }
  globo.setSettings(state);

  if (globo.isReady()) {
    globo.syncBallsFromState(state, gameState.drawn, gameState.drawnSet);
    const newHatchOpen = !!state.hatchOpen && !state.freeSpinning;
    globo.setHatchOpen(newHatchOpen, { notify: false });
    if (state.freeSpinning) globo.setSpinPhase('free');
    else if (state.activeChuteNumber != null) globo.setSpinPhase('idle');
    else if (state.hatchOpen) globo.setSpinPhase('hatch');
    else if (state.isAnimating) globo.setSpinPhase('draw');
    else globo.setSpinPhase('idle');
  }

  if ('tiebreak' in state) renderTiebreak(state.tiebreak);
  const revealNum = Number.isInteger(state.revealNumber) ? state.revealNumber : null;
  if (revealNum != null) showReveal(revealNum, state.revealStage);
  else hideReveal();
  updateHUD();
}

// =========================================================================
// 4. SINCRONIZAÇÃO (assets/sync.js)
// =========================================================================
createProjectorSubscriber({
  onConnectionChange(isConnected) {
    if (ui.waiting) ui.waiting.classList.toggle('hidden', isConnected);
  },
  handlers: {
    onState: applyProjectorState,
    onSettings(settings) {
      if (settings.tiebreakMode) gameState.tiebreakMode = settings.tiebreakMode;
      globo.setSettings(settings);
    },
    onBingo: (msg) => showBingo(msg.cardId, msg.winMode),
    onDrawStart() {
      hideBingo();
      globo.setHatchOpen(false, { notify: false });
      globo.setSpinPhase('draw', { impulse: true, impulseScale: 1.1 });
    },
    onSpinStart() {
      hideBingo();
      globo.setHatchOpen(false, { notify: false });
      globo.setSpinPhase('free', { impulse: true, impulseScale: 1.0 });
    },
    onSpinEnd: () => globo.setSpinPhase('idle'),
    onHatch(open) {
      globo.setHatchOpen(open, { notify: false });
      if (open) globo.setSpinPhase('hatch');
    },
    onBallExit: (num, speed) => globo.launchBallOnChute(num, speed, gameState.drawnSet),
    onTiebreak: renderTiebreak,
    onTiebreakBallExit: (speed) => globo.launchRandomTiebreakBall(speed, gameState.drawnSet),
    onReveal(msg) {
      if (msg.open && Number.isInteger(msg.number)) showReveal(msg.number, msg.stage);
      else hideReveal();
    },
  },
});

// =========================================================================
// 5. CONTROLES DA JANELA DO PROJETOR (TELA CHEIA, CURSOR, MOUSE)
// =========================================================================
function updateFullscreenLabel() {
  if (!ui.btnFullscreen) return;
  const isFull = !!document.fullscreenElement;
  const textEl = document.getElementById('btn-projector-fullscreen-text');
  const enterIcon = document.getElementById('icon-proj-fs-enter');
  const exitIcon = document.getElementById('icon-proj-fs-exit');
  if (textEl) textEl.textContent = isFull ? 'Sair da tela cheia' : 'Tela cheia';
  else ui.btnFullscreen.textContent = isFull ? 'Sair da tela cheia' : 'Tela cheia';
  if (enterIcon) enterIcon.classList.toggle('hidden', isFull);
  if (exitIcon) exitIcon.classList.toggle('hidden', !isFull);
}

async function toggleFullscreen() {
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
    else await document.exitFullscreen();
  } catch { /* fullscreen pode ser bloqueado pelo navegador */ }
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
['mousemove', 'pointermove', 'pointerdown', 'touchstart'].forEach((evt) => {
  window.addEventListener(evt, wakeControls, { passive: true });
});
window.addEventListener('focusin', wakeControls);
window.addEventListener('keydown', wakeControls);
wakeControls();

// =========================================================================
// 6. INICIALIZAÇÃO
// =========================================================================
if (globo.initScene()) globo.startLoop();
updateHUD();
updateFullscreenLabel();
