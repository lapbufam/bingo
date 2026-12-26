import {
  WOOD_INK,
  BASE_DRAW_SPEED,
  BASE_HATCH_SPEED,
  getLetterForNumber,
  getTiebreakWinnerIndex,
} from './bingo-rules.js';

export function tieStoneBadgeHtml(num, extraCls = '') {
  const letter = getLetterForNumber(num);
  return `<div class="bingo-ball-wood w-16 h-16 sm:w-20 sm:h-20 rounded-full flex flex-col items-center justify-center shadow-md border border-white/25 shrink-0 ${extraCls}" style="color: ${WOOD_INK}"><span class="text-[11px] font-black leading-none">${letter}</span><span class="text-lg sm:text-xl font-black leading-none tabular-nums">${num}</span></div>`;
}

export function tieCoveredHtml(extraCls = '') {
  return `<div class="w-16 h-16 sm:w-20 sm:h-20 rounded-full flex items-center justify-center shadow-md border border-dashed border-violet-300/50 bg-slate-800/80 text-violet-200 text-xl font-black shrink-0 ${extraCls}">?</div>`;
}

export function createTiebreakController({
  ui,
  state,
  globo,
  audio,
  callbacks,
}) {
  let tiebreak = null;
  let tiebreakSetupCount = 2;
  let tiebreakReturnFocus = null;

  function remaining() {
    return 75 - state.drawn.length;
  }

  function isActive() {
    return !!tiebreak;
  }

  function isGloboMode() {
    return !!(tiebreak && tiebreak.mode === 'globo');
  }

  function isCapturingGlobo() {
    return !!(tiebreak && tiebreak.capturing && tiebreak.mode === 'globo');
  }

  function getProjectorSnapshot() {
    if (!tiebreak) return null;
    if (tiebreak.phase === 'round') {
      return {
        phase: 'round',
        mode: tiebreak.mode,
        total: tiebreak.total,
        registered: tiebreak.stones.length,
      };
    }
    return {
      phase: 'revealing',
      mode: tiebreak.mode,
      total: tiebreak.total,
      stones: tiebreak.stones.slice(),
      revealedCount: tiebreak.revealedCount,
    };
  }

  function sendSnapshot() {
    callbacks.sendTiebreakToProjector(getProjectorSnapshot());
  }

  function updateEntryButton() {
    if (!ui.btnTiebreak) return;
    const rem = remaining();
    ui.btnTiebreak.disabled = !!tiebreak || state.isAnimating || rem < 2;
    ui.btnTiebreak.title = rem < 2
      ? 'Pedra Maior indisponível: restam menos de 2 bolas não sorteadas.'
      : 'Pedra Maior: desempate sorteando uma bola não sorteada para cada empatado';
    if (ui.tiebreakEntryHint) {
      ui.tiebreakEntryHint.textContent = tiebreak ? '' : (rem < 2 ? '(faltam bolas)' : `(${rem} bolas)`);
    }
  }

  function showView(view) {
    if (ui.tiebreakSetup) ui.tiebreakSetup.classList.toggle('hidden', view !== 'setup');
    if (ui.tiebreakRound) ui.tiebreakRound.classList.toggle('hidden', view !== 'round');
    if (ui.tiebreakReveal) ui.tiebreakReveal.classList.toggle('hidden', view !== 'reveal');
    if (ui.tiebreakModeBadge) {
      const mode = tiebreak ? tiebreak.mode : state.tiebreakMode;
      ui.tiebreakModeBadge.textContent = mode === 'globo' ? 'Globo 3D' : 'Overlay';
    }
  }

  function focusPrimary() {
    if (!tiebreak || !ui.tiebreakOverlay) return;
    let target = null;
    if (tiebreak.phase === 'revealing') {
      target = tiebreak.revealedCount >= tiebreak.total ? ui.btnTiebreakCloseReveal : ui.btnTiebreakRevealNext;
    } else if (tiebreak.stones.length >= tiebreak.total) {
      target = ui.btnTiebreakShowSequence;
    } else {
      target = ui.btnTiebreakDraw;
    }
    if (target && typeof target.focus === 'function') target.focus({ preventScroll: true });
  }

  function updateSetupUI() {
    const rem = remaining();
    if (rem >= 2) {
      tiebreakSetupCount = Math.min(Math.max(2, tiebreakSetupCount), rem);
    }
    if (ui.tiebreakCountValue) ui.tiebreakCountValue.textContent = String(tiebreakSetupCount);
    if (ui.tiebreakRemainingText) {
      ui.tiebreakRemainingText.textContent = `Restam ${rem} bolas não sorteadas — cada empatado recebe uma pedra distinta.`;
    }
    if (ui.btnTiebreakDec) ui.btnTiebreakDec.disabled = tiebreakSetupCount <= 2;
    if (ui.btnTiebreakInc) ui.btnTiebreakInc.disabled = tiebreakSetupCount >= rem;
    if (ui.btnTiebreakStart) ui.btnTiebreakStart.disabled = rem < 2 || tiebreakSetupCount > rem;
  }

  function openSetup() {
    if (tiebreak || state.isAnimating || !ui.tiebreakOverlay) return;
    if (remaining() < 2) {
      callbacks.showToast('Pedra Maior indisponível: restam menos de 2 bolas não sorteadas.', 'info');
      return;
    }
    const active = document.activeElement;
    tiebreakReturnFocus = active && active !== document.body ? active : (ui.btnTiebreak || null);
    tiebreakSetupCount = 2;
    showView('setup');
    updateSetupUI();
    ui.tiebreakOverlay.classList.remove('hidden');
    ui.tiebreakOverlay.classList.add('flex');
    if (ui.btnTiebreakStart) ui.btnTiebreakStart.focus({ preventScroll: true });
  }

  function closeSetup() {
    if (!ui.tiebreakOverlay) return;
    ui.tiebreakOverlay.classList.add('hidden');
    ui.tiebreakOverlay.classList.remove('flex');
    const target = tiebreakReturnFocus || ui.btnTiebreak;
    tiebreakReturnFocus = null;
    if (target && document.contains(target) && typeof target.focus === 'function') {
      target.focus({ preventScroll: true });
    }
  }

  function lockMainControls() {
    ui.btnDraw.disabled = true;
    ui.btnSpinOnly.disabled = true;
    ui.btnUndo.disabled = true;
    updateEntryButton();
  }

  function renderRound(popIndex = -1) {
    if (!tiebreak || !ui.tiebreakSlots) return;
    let html = '';
    for (let i = 0; i < tiebreak.total; i++) {
      const num = tiebreak.stones[i];
      let badge;
      if (Number.isInteger(num)) badge = tieStoneBadgeHtml(num, i === popIndex ? 'animate-ball-pop' : '');
      else if (i === tiebreak.stones.length) badge = tieCoveredHtml('animate-pulse');
      else badge = tieCoveredHtml('opacity-50');
      html += `<div class="flex flex-col items-center gap-1">${badge}<span class="text-[11px] font-bold text-slate-400">${i + 1}ª pedra</span></div>`;
    }
    ui.tiebreakSlots.innerHTML = html;

    const complete = tiebreak.stones.length >= tiebreak.total;
    if (ui.btnTiebreakDraw) {
      ui.btnTiebreakDraw.classList.toggle('hidden', complete);
      ui.btnTiebreakDraw.disabled = tiebreak.capturing || complete;
      const drawLabel = document.getElementById('btn-tiebreak-draw-text') || ui.btnTiebreakDraw;
      drawLabel.textContent = tiebreak.capturing
        ? 'Sorteando no globo...'
        : `Sortear ${tiebreak.stones.length + 1}ª pedra`;
    }
    if (ui.btnTiebreakShowSequence) ui.btnTiebreakShowSequence.classList.toggle('hidden', !complete);
    if (ui.btnTiebreakUndoStone) ui.btnTiebreakUndoStone.disabled = tiebreak.capturing || tiebreak.stones.length === 0;
    if (ui.btnTiebreakCancelRound) ui.btnTiebreakCancelRound.disabled = tiebreak.capturing;
  }

  function startRound() {
    const rem = remaining();
    if (tiebreak || rem < 2 || tiebreakSetupCount < 2 || tiebreakSetupCount > rem) return;
    tiebreak = {
      total: tiebreakSetupCount,
      stones: [],
      phase: 'round',
      revealedCount: 0,
      capturing: false,
      mode: state.tiebreakMode,
    };
    if (tiebreak.mode === 'globo') globo.hideDrawnBallsFromTray(state.drawn);
    lockMainControls();
    showView('round');
    renderRound();
    sendSnapshot();
    focusPrimary();
  }

  function onGloboBallArrived(num) {
    if (!tiebreak || !tiebreak.capturing) return;
    tiebreak.capturing = false;
    state.isAnimating = false;
    if (!state.drawnSet.has(num) && !tiebreak.stones.includes(num)) tiebreak.stones.push(num);
    globo.layoutTieTray(tiebreak.stones, { snapNumber: num });
    ui.btnDrawText.textContent = 'Pedra Maior';
    ui.statusBadge.textContent = `Pedra Maior: ${tiebreak.stones.length} de ${tiebreak.total}`;
    ui.statusBadge.className = 'text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-violet-500/20 text-violet-200 border border-violet-400/50';
    callbacks.syncMobileStatus(`Pedra Maior ${tiebreak.stones.length}/${tiebreak.total}`, 'text-violet-200');
    renderRound(tiebreak.stones.length - 1);
    sendSnapshot();
    focusPrimary();
  }

  function drawOverlayStone() {
    const pool = [];
    for (let n = 1; n <= 75; n++) {
      if (!state.drawnSet.has(n) && !tiebreak.stones.includes(n)) pool.push(n);
    }
    if (pool.length === 0) return;
    const num = pool[Math.floor(Math.random() * pool.length)];
    tiebreak.stones.push(num);
    audio.playBallClack(0.7);
    renderRound(tiebreak.stones.length - 1);
    sendSnapshot();
    focusPrimary();
  }

  function startGloboCapture() {
    if (!tiebreak || tiebreak.phase !== 'round' || tiebreak.capturing) return;
    if (state.isAnimating || tiebreak.stones.length >= tiebreak.total) return;

    callbacks.closeRevealOverlay();
    callbacks.stopFreeSpin();

    tiebreak.capturing = true;
    state.isAnimating = true;
    lockMainControls();
    ui.btnDrawText.textContent = 'Pedra Maior: girando...';
    ui.statusBadge.textContent = 'Pedra Maior: girando globo...';
    ui.statusBadge.className = 'text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-violet-500/20 text-violet-200 border border-violet-400/50';
    callbacks.syncMobileStatus('Pedra Maior: girando...', 'text-violet-200');

    audio.playCrankEngage(true);
    globo.setSpinPhase('draw', { impulse: true, impulseScale: 1.1 });
    callbacks.sendDrawStart();
    renderRound();

    clearTimeout(state.hatchTimeout);
    const preSpinMs = state.drawn.length === 0 ? 2200 : 1350;
    state.hatchTimeout = setTimeout(() => {
      state.hatchTimeout = null;
      if (!state.isAnimating || globo.getActiveChuteInfo().number != null) return;
      globo.setSpinPhase('hatch');
      globo.setHatchOpen(true);
    }, preSpinMs);
  }

  function onDrawClicked() {
    if (!tiebreak || tiebreak.phase !== 'round') return;
    audio.unlock();
    if (tiebreak.mode === 'globo') startGloboCapture();
    else drawOverlayStone();
  }

  function undoStone() {
    if (!tiebreak || tiebreak.phase !== 'round' || tiebreak.capturing || tiebreak.stones.length === 0) return;
    const num = tiebreak.stones.pop();
    if (tiebreak.mode === 'globo') {
      globo.releaseTieBalls([num]);
      if (tiebreak.stones.length > 0) globo.layoutTieTray(tiebreak.stones);
      else globo.layoutTray(state.drawn, { animate: false });
    }
    renderRound();
    sendSnapshot();
    focusPrimary();
  }

  function endRound() {
    if (!tiebreak) {
      closeSetup();
      return;
    }
    const stones = tiebreak.stones.slice();
    const mode = tiebreak.mode;
    tiebreak = null;

    clearTimeout(state.hatchTimeout);
    state.hatchTimeout = null;
    state.isAnimating = false;

    if (mode === 'globo') {
      globo.releaseTieBalls(stones);
      globo.layoutTray(state.drawn, { animate: false });
    }

    if (ui.tiebreakOverlay) {
      ui.tiebreakOverlay.classList.add('hidden');
      ui.tiebreakOverlay.classList.remove('flex');
    }
    ui.btnDraw.disabled = state.drawn.length >= 75;
    ui.btnSpinOnly.disabled = false;
    ui.btnDrawText.textContent = state.drawn.length >= 75 ? 'Fim do Jogo' : 'Sortear Bola';
    ui.statusBadge.textContent = 'Pronto';
    ui.statusBadge.className = 'text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30';
    callbacks.syncMobileStatus('Pronto', 'text-emerald-300');
    callbacks.updateHUD();
    sendSnapshot();
    callbacks.broadcastState();

    const target = tiebreakReturnFocus || ui.btnTiebreak;
    tiebreakReturnFocus = null;
    if (target && document.contains(target) && typeof target.focus === 'function') {
      target.focus({ preventScroll: true });
    }
  }

  function cancelRound() {
    if (!tiebreak || tiebreak.capturing) return;
    if (tiebreak.stones.length === 0) {
      endRound();
      return;
    }
    callbacks.askConfirm(
      'Cancelar Pedra Maior',
      'Descarta as pedras já sorteadas desta rodada? Elas voltam ao globo e o jogo continua normalmente.',
      () => endRound()
    );
  }

  function showSequence() {
    if (!tiebreak || tiebreak.phase !== 'round' || tiebreak.capturing) return;
    if (tiebreak.stones.length < tiebreak.total) return;
    tiebreak.phase = 'revealing';
    tiebreak.revealedCount = 0;
    showView('reveal');
    renderReveal();
    sendSnapshot();
    focusPrimary();
  }

  function burstConfetti() {
    if (!ui.tiebreakOverlay) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const colors = ['#2563eb', '#dc2626', '#f97316', '#16a34a', '#eab308', '#38bdf8', '#f59e0b'];
    for (let i = 0; i < 70; i++) {
      const piece = document.createElement('span');
      const size = 6 + Math.random() * 7;
      piece.style.cssText = 'position:absolute;top:22%;left:50%;pointer-events:none;z-index:80;border-radius:2px;';
      piece.style.width = size + 'px';
      piece.style.height = (size * 1.6) + 'px';
      piece.style.background = colors[i % colors.length];
      ui.tiebreakOverlay.appendChild(piece);
      const drift = (Math.random() - 0.5) * 420;
      const fall = Math.round(window.innerHeight * 0.45);
      const spin = 360 + Math.random() * 540;
      const anim = piece.animate([
        { transform: 'translate(0, 0) rotate(0deg)', opacity: 1 },
        { transform: `translate(${drift}px, ${fall}px) rotate(${spin}deg)`, opacity: 0.9 },
      ], { duration: 1600 + Math.random() * 1200, easing: 'cubic-bezier(.17,.67,.35,1)' });
      anim.onfinish = () => piece.remove();
      setTimeout(() => piece.remove(), 3200);
    }
  }

  function renderReveal(popIndex = -1) {
    if (!tiebreak || !ui.tiebreakRevealSlots) return;
    const crowned = tiebreak.revealedCount >= tiebreak.total;
    const maxIdx = crowned ? getTiebreakWinnerIndex(tiebreak.stones) : -1;
    let html = '';
    for (let i = 0; i < tiebreak.total; i++) {
      const num = tiebreak.stones[i];
      let badge;
      if (i < tiebreak.revealedCount && Number.isInteger(num)) {
        const crownCls = i === maxIdx ? 'ring-4 ring-emerald-400 scale-105' : '';
        badge = tieStoneBadgeHtml(num, `${i === popIndex ? 'animate-ball-pop' : ''} ${crownCls}`);
      } else if (i === tiebreak.revealedCount) {
        badge = tieCoveredHtml('animate-pulse');
      } else {
        badge = tieCoveredHtml('opacity-50');
      }
      const label = i === maxIdx ? `${i + 1}ª pedra · MAIOR` : `${i + 1}ª pedra`;
      const labelCls = i === maxIdx ? 'text-emerald-300' : 'text-slate-400';
      html += `<div class="flex flex-col items-center gap-1">${badge}<span class="text-[11px] font-bold ${labelCls}">${label}</span></div>`;
    }
    ui.tiebreakRevealSlots.innerHTML = html;

    if (ui.tiebreakWinner) {
      ui.tiebreakWinner.classList.toggle('hidden', !crowned);
      if (crowned && maxIdx >= 0) {
        const num = tiebreak.stones[maxIdx];
        ui.tiebreakWinner.textContent = `Maior pedra: ${maxIdx + 1}ª — ${getLetterForNumber(num)}-${num}. Comemore a cartela correspondente.`;
      }
    }
    if (ui.btnTiebreakRevealNext) {
      ui.btnTiebreakRevealNext.classList.toggle('hidden', crowned);
      ui.btnTiebreakRevealNext.disabled = crowned;
      const nextLabel = document.getElementById('btn-tiebreak-reveal-next-text') || ui.btnTiebreakRevealNext;
      nextLabel.textContent = `Revelar ${tiebreak.revealedCount + 1}ª pedra`;
    }
  }

  function advanceReveal() {
    if (!tiebreak || tiebreak.phase !== 'revealing') return;
    if (tiebreak.revealedCount >= tiebreak.total) return;
    tiebreak.revealedCount++;
    audio.playRevealChime();
    renderReveal(tiebreak.revealedCount - 1);
    sendSnapshot();
    if (tiebreak.revealedCount >= tiebreak.total) burstConfetti();
    focusPrimary();
  }

  function handleEscape() {
    if (tiebreak) {
      if (!tiebreak.capturing) cancelRound();
      return true;
    }
    if (ui.tiebreakSetup && !ui.tiebreakSetup.classList.contains('hidden')) {
      closeSetup();
      return true;
    }
    return false;
  }

  function bindEvents() {
    if (ui.btnTiebreak) ui.btnTiebreak.addEventListener('click', openSetup);
    if (ui.btnTiebreakDec) ui.btnTiebreakDec.addEventListener('click', () => { tiebreakSetupCount--; updateSetupUI(); });
    if (ui.btnTiebreakInc) ui.btnTiebreakInc.addEventListener('click', () => { tiebreakSetupCount++; updateSetupUI(); });
    if (ui.btnTiebreakCancelSetup) ui.btnTiebreakCancelSetup.addEventListener('click', closeSetup);
    if (ui.btnTiebreakStart) ui.btnTiebreakStart.addEventListener('click', startRound);
    if (ui.btnTiebreakDraw) ui.btnTiebreakDraw.addEventListener('click', onDrawClicked);
    if (ui.btnTiebreakUndoStone) ui.btnTiebreakUndoStone.addEventListener('click', undoStone);
    if (ui.btnTiebreakCancelRound) ui.btnTiebreakCancelRound.addEventListener('click', cancelRound);
    if (ui.btnTiebreakShowSequence) ui.btnTiebreakShowSequence.addEventListener('click', showSequence);
    if (ui.btnTiebreakRevealNext) {
      ui.btnTiebreakRevealNext.addEventListener('click', (e) => {
        if (e.detail === 0 && callbacks.shouldSuppressSpaceClick()) return;
        advanceReveal();
      });
    }
    if (ui.btnTiebreakCloseReveal) ui.btnTiebreakCloseReveal.addEventListener('click', () => endRound());
    if (ui.tiebreakOverlay) {
      ui.tiebreakOverlay.addEventListener('click', (e) => {
        if (e.target === ui.tiebreakOverlay && ui.tiebreakSetup && !ui.tiebreakSetup.classList.contains('hidden')) {
          closeSetup();
        }
      });
    }
  }

  function getState() {
    return tiebreak;
  }

  return {
    bindEvents,
    isActive,
    isGloboMode,
    isCapturingGlobo,
    getState,
    getProjectorSnapshot,
    updateEntryButton,
    openSetup,
    closeSetup,
    onGloboBallArrived,
    endRound,
    cancelRound,
    advanceReveal,
    handleEscape,
  };
}
