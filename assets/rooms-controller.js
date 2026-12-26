// Controlador do fluxo de Salas online no host (lobby com polling, trava, proximidade agregada e encerramento).
import {
  escapeHtml,
  generateCardFromSeed,
  getRoomCardSeed,
  getCardDistance,
  getProximityCounts,
} from './bingo-rules.js';
import {
  isRoomsConfigured,
  createRoom,
  getRoomCards,
  lockRoom,
  finishRoom,
} from './rooms-api.js';
import {
  loadActiveRoom,
  saveActiveRoom,
  clearActiveRoom,
} from './storage.js';

const POLL_INTERVAL_MS = 4000;
const CONFIRM_RESET_MS = 4000;

const ERROR_MESSAGES = {
  NAO_CONFIGURADO: 'Configure URL e anon key em assets/supabase-config.js.',
  ERRO_REDE: 'Sem conexão com a internet. Tente novamente.',
  NAO_AUTORIZADO: 'Token de host inválido para esta sala.',
  NAO_AUTORIZADO_OU_INVALIDO: 'Não foi possível atualizar o status da sala.',
};

function formatError(code) {
  return ERROR_MESSAGES[code] || `Erro na sala: ${code || 'desconhecido'}`;
}

export function createRoomsController({
  getWinMode,
  getDrawn,
  getDrawnSet,
  showToast,
}) {
  const ui = {
    btnOpen: document.getElementById('btn-open-rooms'),
    statusDot: document.getElementById('rooms-status-dot'),
    modal: document.getElementById('rooms-modal'),
    btnClose: document.getElementById('btn-close-rooms'),
    unconfiguredAlert: document.getElementById('rooms-unconfigured-alert'),

    viewEmpty: document.getElementById('rooms-view-empty'),
    emptyWinMode: document.getElementById('rooms-empty-win-mode'),
    btnCreate: document.getElementById('btn-create-room'),

    viewLobby: document.getElementById('rooms-view-lobby'),
    codeDisplay: document.getElementById('room-code-display'),
    linkPreview: document.getElementById('room-link-preview'),
    btnCopyLink: document.getElementById('btn-room-copy-link'),
    lobbyCount: document.getElementById('room-lobby-count'),
    lobbyPollStatus: document.getElementById('room-lobby-poll-status'),
    btnRefresh: document.getElementById('btn-room-refresh'),
    btnLock: document.getElementById('btn-room-lock'),
    btnDiscard: document.getElementById('btn-room-discard'),

    viewActive: document.getElementById('rooms-view-active'),
    activeCode: document.getElementById('room-active-code'),
    activeCardCount: document.getElementById('room-active-card-count'),
    activeByTwo: document.getElementById('room-active-by-two'),
    activeByOne: document.getElementById('room-active-by-one'),
    activeWinners: document.getElementById('room-active-winners'),
    btnFinish: document.getElementById('btn-room-finish'),
    btnReveal: document.getElementById('btn-room-reveal'),
    revealPanel: document.getElementById('room-reveal-panel'),
    revealList: document.getElementById('room-reveal-list'),

    viewFinished: document.getElementById('rooms-view-finished'),
    finishedSummary: document.getElementById('room-finished-summary'),
    btnNewRoom: document.getElementById('btn-room-new'),

    hud: document.getElementById('room-proximity-hud'),
    hudCode: document.getElementById('room-hud-code'),
    hudMode: document.getElementById('room-hud-mode'),
    hudByTwo: document.getElementById('room-hud-by-two'),
    hudByOne: document.getElementById('room-hud-by-one'),
    hudWinners: document.getElementById('room-hud-winners'),
    btnHudManage: document.getElementById('btn-room-hud-manage'),
  };

  let activeRoom = null;
  let roomCards = [];
  let pollTimer = null;
  let returnFocus = null;
  let revealConfirmStep = 0;
  let revealConfirmTimer = null;
  let revealVisible = false;
  let discardArmed = false;
  let discardTimer = null;
  let finishArmed = false;
  let finishTimer = null;
  let busy = false;

  function buildJoinUrl(code) {
    const url = new URL('./cartela.html', window.location.href);
    url.searchParams.set('sala', code);
    return url.toString();
  }

  function rebuildRoomCards() {
    if (!activeRoom || !Array.isArray(activeRoom.seeds)) {
      roomCards = [];
      return;
    }
    roomCards = activeRoom.seeds.map((seed) => ({
      id: seed,
      seed,
      grid: generateCardFromSeed(getRoomCardSeed(activeRoom.code, seed)),
    }));
  }

  function stopPolling() {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  function startPolling() {
    stopPolling();
    if (!activeRoom || activeRoom.status !== 'aberta') return;
    pollTimer = setInterval(() => {
      if (!activeRoom || activeRoom.status !== 'aberta') {
        stopPolling();
        return;
      }
      refreshLobbyCards({ silent: true });
    }, POLL_INTERVAL_MS);
  }

  function resetRevealConfirm() {
    if (revealConfirmTimer) {
      clearTimeout(revealConfirmTimer);
      revealConfirmTimer = null;
    }
    revealConfirmStep = 0;
    if (ui.btnReveal) {
      ui.btnReveal.textContent = revealVisible ? 'Ocultar cartelas' : 'Revelar cartelas (spoiler)';
    }
  }

  function resetDiscardConfirm() {
    if (discardTimer) {
      clearTimeout(discardTimer);
      discardTimer = null;
    }
    discardArmed = false;
    if (ui.btnDiscard) ui.btnDiscard.textContent = 'Descartar';
  }

  function resetFinishConfirm() {
    if (finishTimer) {
      clearTimeout(finishTimer);
      finishTimer = null;
    }
    finishArmed = false;
    if (ui.btnFinish) ui.btnFinish.textContent = 'Encerrar partida';
  }

  function updateStatusDot() {
    if (!ui.statusDot) return;
    ui.statusDot.className = 'w-2 h-2 rounded-full shrink-0 transition-colors';
    if (!activeRoom || activeRoom.status === 'encerrada') {
      ui.statusDot.classList.add('bg-slate-400/70');
    } else if (activeRoom.status === 'aberta') {
      ui.statusDot.classList.add('bg-emerald-400');
    } else {
      ui.statusDot.classList.add('bg-amber-400');
    }
  }

  function renderRevealList() {
    if (!ui.revealPanel || !ui.revealList) return;
    if (!revealVisible || !activeRoom || activeRoom.status !== 'em_andamento') {
      ui.revealPanel.classList.add('hidden');
      ui.revealList.innerHTML = '';
      return;
    }

    const drawnSet = getDrawnSet();
    const mode = getWinMode();
    const rows = roomCards
      .map((card) => ({
        seed: card.seed,
        dist: getCardDistance(card, drawnSet, mode),
      }))
      .sort((a, b) => a.dist - b.dist || a.seed.localeCompare(b.seed));

    ui.revealList.innerHTML = rows.length === 0
      ? '<p class="text-xs text-slate-400 italic">Nenhuma cartela nesta sala.</p>'
      : rows.map((row) => {
          const badgeClass = row.dist === 0
            ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40'
            : row.dist === 1
              ? 'bg-amber-500/20 text-amber-300 border-amber-400/40'
              : row.dist === 2
                ? 'bg-sky-500/20 text-sky-300 border-sky-400/40'
                : 'bg-slate-800 text-slate-300 border-white/10';
          const label = row.dist === 0 ? 'BATEU' : `falta ${row.dist}`;
          return `
            <div class="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-950/60 border border-white/10 text-xs">
              <span class="font-bold text-slate-100 truncate">${escapeHtml(row.seed)}</span>
              <span class="px-2 py-0.5 rounded-full border text-[11px] font-extrabold tabular-nums shrink-0 ${badgeClass}">${label}</span>
            </div>
          `;
        }).join('');

    ui.revealPanel.classList.remove('hidden');
  }

  function updateProximity() {
    const isPlaying = Boolean(activeRoom && activeRoom.status === 'em_andamento');
    if (ui.hud) ui.hud.classList.toggle('hidden', !isPlaying);
    updateStatusDot();

    if (!isPlaying) return;

    const mode = getWinMode();
    const { byOne, byTwo, winners } = getProximityCounts(roomCards, getDrawnSet(), mode);
    const modeLabel = mode === 'cheia' ? 'Cheia' : 'Linha';

    if (ui.hudCode) ui.hudCode.textContent = activeRoom.code;
    if (ui.hudMode) ui.hudMode.textContent = modeLabel;
    if (ui.hudByTwo) ui.hudByTwo.textContent = String(byTwo);
    if (ui.hudByOne) ui.hudByOne.textContent = String(byOne);
    if (ui.hudWinners) ui.hudWinners.textContent = String(winners);

    if (ui.activeByTwo) ui.activeByTwo.textContent = String(byTwo);
    if (ui.activeByOne) ui.activeByOne.textContent = String(byOne);
    if (ui.activeWinners) ui.activeWinners.textContent = String(winners);

    if (revealVisible) renderRevealList();
  }

  function renderModalViews() {
    const configured = isRoomsConfigured();
    if (ui.unconfiguredAlert) ui.unconfiguredAlert.classList.toggle('hidden', configured);

    const status = activeRoom?.status || null;
    if (ui.viewEmpty) ui.viewEmpty.classList.toggle('hidden', Boolean(activeRoom));
    if (ui.viewLobby) ui.viewLobby.classList.toggle('hidden', status !== 'aberta');
    if (ui.viewActive) ui.viewActive.classList.toggle('hidden', status !== 'em_andamento');
    if (ui.viewFinished) ui.viewFinished.classList.toggle('hidden', status !== 'encerrada');

    if (!activeRoom) {
      if (ui.emptyWinMode) {
        ui.emptyWinMode.textContent = getWinMode() === 'cheia' ? 'Cartela cheia' : 'Linha / Coluna / Diagonal';
      }
      if (ui.btnCreate) ui.btnCreate.disabled = !configured || busy;
      return;
    }

    if (status === 'aberta') {
      const joinUrl = buildJoinUrl(activeRoom.code);
      if (ui.codeDisplay) ui.codeDisplay.textContent = activeRoom.code;
      if (ui.linkPreview) ui.linkPreview.textContent = joinUrl;
      if (ui.lobbyCount) ui.lobbyCount.textContent = String(activeRoom.seeds.length);
      if (ui.btnLock) ui.btnLock.disabled = busy || activeRoom.seeds.length === 0;
      if (ui.btnRefresh) ui.btnRefresh.disabled = busy;
      return;
    }

    if (status === 'em_andamento') {
      if (ui.activeCode) ui.activeCode.textContent = activeRoom.code;
      if (ui.activeCardCount) ui.activeCardCount.textContent = String(roomCards.length);
      resetRevealConfirm();
      renderRevealList();
      updateProximity();
      return;
    }

    if (status === 'encerrada') {
      if (ui.finishedSummary) {
        const balls = getDrawn().length;
        ui.finishedSummary.textContent = `Sala ${activeRoom.code} encerrada (${roomCards.length} cartelas, ${balls} bolas).`;
      }
    }
  }

  function isOpen() {
    return Boolean(ui.modal && !ui.modal.classList.contains('hidden'));
  }

  function openModal() {
    if (!ui.modal) return;
    const active = document.activeElement;
    if (!ui.modal.contains(active)) {
      returnFocus = active && active !== document.body ? active : ui.btnOpen;
    }
    ui.modal.classList.remove('hidden');
    ui.modal.classList.add('flex');
    renderModalViews();
    if (activeRoom && activeRoom.status === 'aberta') {
      refreshLobbyCards({ silent: true });
    }
    if (ui.btnClose) ui.btnClose.focus({ preventScroll: true });
  }

  function closeModal() {
    if (!ui.modal) return;
    const wasOpen = isOpen();
    ui.modal.classList.add('hidden');
    ui.modal.classList.remove('flex');
    resetRevealConfirm();
    resetDiscardConfirm();
    resetFinishConfirm();
    if (wasOpen && returnFocus && document.contains(returnFocus) && typeof returnFocus.focus === 'function') {
      const target = returnFocus;
      returnFocus = null;
      target.focus({ preventScroll: true });
    }
  }

  async function handleCreateRoom() {
    if (busy || !isRoomsConfigured()) return;
    busy = true;
    renderModalViews();
    const res = await createRoom(getWinMode());
    busy = false;

    if (!res.ok) {
      showToast(formatError(res.error), 'error');
      renderModalViews();
      return;
    }

    activeRoom = {
      code: res.code,
      hostToken: res.host_token,
      status: 'aberta',
      winMode: res.win_mode || getWinMode(),
      seeds: [],
      revealedMode: false,
    };
    revealVisible = false;
    saveActiveRoom(activeRoom);
    rebuildRoomCards();
    startPolling();
    renderModalViews();
    updateProximity();
    showToast(`Sala ${activeRoom.code} criada! Compartilhe o código.`, 'success');
  }

  async function refreshLobbyCards({ silent = false } = {}) {
    if (!activeRoom || activeRoom.status !== 'aberta') return false;
    if (busy && silent) return false;
    if (!silent) {
      busy = true;
      renderModalViews();
    }
    const res = await getRoomCards(activeRoom.code, activeRoom.hostToken);
    if (!silent) busy = false;

    if (!res.ok) {
      if (ui.lobbyPollStatus) ui.lobbyPollStatus.textContent = formatError(res.error);
      if (!silent) {
        showToast(formatError(res.error), 'error');
        renderModalViews();
      }
      return false;
    }

    const nextSeeds = Array.isArray(res.seeds) ? res.seeds : [];
    const prevCount = activeRoom.seeds.length;
    activeRoom.seeds = nextSeeds;
    if (res.status && res.status !== 'aberta') {
      activeRoom.status = res.status;
      stopPolling();
    }
    saveActiveRoom(activeRoom);
    rebuildRoomCards();
    if (ui.lobbyPollStatus) {
      const now = new Date();
      const hh = String(now.getHours()).padStart(2, '0');
      const mm = String(now.getMinutes()).padStart(2, '0');
      const ss = String(now.getSeconds()).padStart(2, '0');
      ui.lobbyPollStatus.textContent = `Atualizado às ${hh}:${mm}:${ss}`;
    }
    renderModalViews();
    if (!silent && nextSeeds.length !== prevCount) {
      showToast(`${nextSeeds.length} cartela(s) na sala.`, 'info');
    }
    return true;
  }

  async function handleLockRoom() {
    if (busy || !activeRoom || activeRoom.status !== 'aberta') return;
    busy = true;
    renderModalViews();

    // Fetch final antes de travar sala
    const fetched = await getRoomCards(activeRoom.code, activeRoom.hostToken);
    if (!fetched.ok) {
      busy = false;
      showToast(formatError(fetched.error), 'error');
      renderModalViews();
      return;
    }
    activeRoom.seeds = Array.isArray(fetched.seeds) ? fetched.seeds : [];
    if (activeRoom.seeds.length === 0) {
      busy = false;
      saveActiveRoom(activeRoom);
      renderModalViews();
      showToast('Aguarde pelo menos 1 cartela para iniciar.', 'error');
      return;
    }

    const locked = await lockRoom(activeRoom.code, activeRoom.hostToken);
    busy = false;
    if (!locked.ok) {
      showToast(formatError(locked.error), 'error');
      renderModalViews();
      return;
    }

    stopPolling();
    activeRoom.status = 'em_andamento';
    activeRoom.winMode = getWinMode();
    revealVisible = false;
    saveActiveRoom(activeRoom);
    rebuildRoomCards();
    renderModalViews();
    updateProximity();
    showToast(`Sala ${activeRoom.code} travada com ${roomCards.length} cartela(s). Bom jogo!`, 'success');
    closeModal();
  }

  async function handleFinishRoom() {
    if (busy || !activeRoom || activeRoom.status !== 'em_andamento') return;
    if (!finishArmed) {
      finishArmed = true;
      if (ui.btnFinish) ui.btnFinish.textContent = 'Confirmar encerramento?';
      finishTimer = setTimeout(resetFinishConfirm, CONFIRM_RESET_MS);
      return;
    }

    resetFinishConfirm();
    busy = true;
    const res = await finishRoom(
      activeRoom.code,
      activeRoom.hostToken,
      getDrawn(),
      getWinMode(),
    );
    busy = false;

    if (!res.ok) {
      showToast(formatError(res.error), 'error');
      return;
    }

    stopPolling();
    activeRoom.status = 'encerrada';
    revealVisible = false;
    saveActiveRoom(activeRoom);
    renderModalViews();
    updateProximity();
    showToast(`Partida da sala ${activeRoom.code} salva na nuvem!`, 'success');
  }

  function handleDiscardRoom() {
    if (!discardArmed) {
      discardArmed = true;
      if (ui.btnDiscard) ui.btnDiscard.textContent = 'Confirmar descarte?';
      discardTimer = setTimeout(resetDiscardConfirm, CONFIRM_RESET_MS);
      return;
    }
    resetDiscardConfirm();
    stopPolling();
    activeRoom = null;
    roomCards = [];
    revealVisible = false;
    clearActiveRoom();
    renderModalViews();
    updateProximity();
    showToast('Sala removida deste navegador.', 'info');
  }

  function handleRevealClick() {
    if (!activeRoom || activeRoom.status !== 'em_andamento') return;
    if (revealVisible) {
      revealVisible = false;
      resetRevealConfirm();
      renderRevealList();
      return;
    }

    if (revealConfirmStep === 0) {
      revealConfirmStep = 1;
      if (ui.btnReveal) ui.btnReveal.textContent = 'Confirmar (1/2) — ver cartelas?';
      revealConfirmTimer = setTimeout(resetRevealConfirm, CONFIRM_RESET_MS);
      return;
    }

    if (revealConfirmStep === 1) {
      clearTimeout(revealConfirmTimer);
      revealConfirmStep = 2;
      if (ui.btnReveal) ui.btnReveal.textContent = 'Tenho certeza (2/2) — mostrar';
      revealConfirmTimer = setTimeout(resetRevealConfirm, CONFIRM_RESET_MS);
      return;
    }

    revealVisible = true;
    resetRevealConfirm();
    renderRevealList();
  }

  async function handleCopyLink() {
    if (!activeRoom) return;
    const joinUrl = buildJoinUrl(activeRoom.code);
    try {
      await navigator.clipboard.writeText(joinUrl);
      showToast('Link da sala copiado!', 'success');
    } catch {
      showToast(`Código: ${activeRoom.code}`, 'info');
    }
  }

  function handleNewRoom() {
    stopPolling();
    activeRoom = null;
    roomCards = [];
    revealVisible = false;
    clearActiveRoom();
    renderModalViews();
    updateProximity();
  }

  function bindEvents() {
    if (ui.btnOpen) ui.btnOpen.addEventListener('click', openModal);
    if (ui.btnHudManage) ui.btnHudManage.addEventListener('click', openModal);
    if (ui.btnClose) ui.btnClose.addEventListener('click', closeModal);
    if (ui.modal) {
      ui.modal.addEventListener('click', (e) => {
        if (e.target === ui.modal) closeModal();
      });
    }
    if (ui.btnCreate) ui.btnCreate.addEventListener('click', handleCreateRoom);
    if (ui.btnCopyLink) ui.btnCopyLink.addEventListener('click', handleCopyLink);
    if (ui.btnRefresh) ui.btnRefresh.addEventListener('click', () => refreshLobbyCards({ silent: false }));
    if (ui.btnLock) ui.btnLock.addEventListener('click', handleLockRoom);
    if (ui.btnDiscard) ui.btnDiscard.addEventListener('click', handleDiscardRoom);
    if (ui.btnFinish) ui.btnFinish.addEventListener('click', handleFinishRoom);
    if (ui.btnReveal) ui.btnReveal.addEventListener('click', handleRevealClick);
    if (ui.btnNewRoom) ui.btnNewRoom.addEventListener('click', handleNewRoom);
    window.addEventListener('beforeunload', stopPolling);
  }

  function init() {
    bindEvents();
    activeRoom = loadActiveRoom();
    rebuildRoomCards();
    if (activeRoom && activeRoom.status === 'aberta') {
      startPolling();
      refreshLobbyCards({ silent: true });
    }
    updateProximity();
  }

  return {
    init,
    openModal,
    closeModal,
    isOpen,
    updateProximity,
    getModalEl: () => ui.modal,
  };
}
