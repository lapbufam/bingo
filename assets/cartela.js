import {
  LETTERS,
  hashSeed,
  createRng,
  generateCardFromSeed,
  normalizeSeed,
  getRoomCardSeed,
} from './bingo-rules.js';
import {
  isRoomsConfigured,
  getRoomPublic,
  registerCard,
} from './rooms-api.js';

export { hashSeed, createRng, generateCardFromSeed };

const MARKS_KEY_PREFIX = 'bingo75_cartela_marks_v1:';
const THEME_KEY = 'bingo75_cartela_theme_v1';
const RANDOM_SEED_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const RANDOM_SEED_LENGTH = 6;
const ROOM_CODE_PATTERN = /^[A-Z0-9]{6}$/;

const ROOM_ERROR_MESSAGES = {
  NAO_CONFIGURADO: 'Salas online não configuradas neste servidor.',
  ERRO_REDE: 'Sem conexão com a internet. Tente novamente.',
  SALA_NAO_ENCONTRADA: 'Sala não encontrada. Confira o código.',
  SALA_FECHADA: 'Esta sala já iniciou o sorteio e não aceita novas cartelas.',
  SEED_DUPLICADO: 'Este nome/seed já está em uso nesta sala. Tente outro.',
  SEED_INVALIDO: 'Informe um nome/seed entre 1 e 40 caracteres.',
};

const ui = {
  seedView: document.getElementById('seed-view'),
  cardView: document.getElementById('card-view'),
  seedForm: document.getElementById('seed-form'),
  inputRoom: document.getElementById('input-room'),
  roomStatus: document.getElementById('room-status'),
  inputSeed: document.getElementById('input-seed'),
  seedError: document.getElementById('seed-error'),
  btnSubmitSeed: document.getElementById('btn-submit-seed'),
  btnRandomSeed: document.getElementById('btn-random-seed'),
  roomBadge: document.getElementById('room-badge'),
  seedDisplay: document.getElementById('seed-display'),
  markedCount: document.getElementById('marked-count'),
  cardGrid: document.getElementById('card-grid'),
  btnClearMarks: document.getElementById('btn-clear-marks'),
  clearMarksLabel: document.getElementById('clear-marks-label'),
  btnChangeSeed: document.getElementById('btn-change-seed'),
  btnTheme: document.getElementById('btn-theme'),
  themeIconSun: document.getElementById('theme-icon-sun'),
  themeIconMoon: document.getElementById('theme-icon-moon'),
  themeLabel: document.getElementById('theme-label'),
};

let currentRoom = null;
let currentSeed = null;
let currentMarksKey = null;
let currentMarks = new Set();
let clearConfirmTimer = null;
let isSubmitting = false;

// =========================================================================
// Seed aleatória (geração determinística vem de bingo-rules.js)
// =========================================================================
function generateRandomSeed() {
  const buf = new Uint32Array(RANDOM_SEED_LENGTH);
  if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
    window.crypto.getRandomValues(buf);
  } else {
    for (let i = 0; i < RANDOM_SEED_LENGTH; i++) {
      buf[i] = Math.floor(Math.random() * 0xffffffff);
    }
  }
  let seed = '';
  for (let i = 0; i < RANDOM_SEED_LENGTH; i++) {
    seed += RANDOM_SEED_CHARS[buf[i] % RANDOM_SEED_CHARS.length];
  }
  return seed;
}

// =========================================================================
// Persistência (localStorage)
// =========================================================================
function loadMarks(seed) {
  try {
    const raw = localStorage.getItem(MARKS_KEY_PREFIX + seed);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter(n => Number.isInteger(n) && n >= 1 && n <= 75));
  } catch {
    return new Set();
  }
}

function saveMarks(seed, marksSet) {
  try {
    localStorage.setItem(MARKS_KEY_PREFIX + seed, JSON.stringify([...marksSet]));
  } catch {
    // Ignora erro de quota ou modo privado restrito.
  }
}

function loadTheme() {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    return saved === 'claro' ? 'claro' : 'escuro';
  } catch {
    return 'escuro';
  }
}

function applyTheme(theme) {
  const next = theme === 'claro' ? 'claro' : 'escuro';
  document.documentElement.setAttribute('data-theme', next);
  if (next === 'claro') {
    ui.themeIconSun.classList.add('hidden');
    ui.themeIconMoon.classList.remove('hidden');
    ui.themeLabel.textContent = 'Escuro';
  } else {
    ui.themeIconSun.classList.remove('hidden');
    ui.themeIconMoon.classList.add('hidden');
    ui.themeLabel.textContent = 'Claro';
  }
  try {
    localStorage.setItem(THEME_KEY, next);
  } catch {
    // Ignora erro de armazenamento.
  }
}

// =========================================================================
// URL e navegação
// =========================================================================
function getUrlParams() {
  const params = new URLSearchParams(window.location.search);
  const rawSeed = params.get('seed');
  const rawRoom = params.get('sala');
  const seed = rawSeed && rawSeed.trim().length > 0 ? rawSeed.trim() : null;
  const room = rawRoom && rawRoom.trim().length > 0 ? normalizeSeed(rawRoom) : null;
  return { seed, room };
}

function setUrlParams({ seed = null, room = null } = {}, { replace = false } = {}) {
  const url = new URL(window.location.href);
  if (room) url.searchParams.set('sala', room);
  else url.searchParams.delete('sala');

  if (seed) url.searchParams.set('seed', seed);
  else url.searchParams.delete('seed');

  const method = replace ? 'replaceState' : 'pushState';
  window.history[method]({}, '', url);
}

function showSeedError(message) {
  ui.seedError.textContent = message;
  ui.seedError.classList.remove('hidden');
}

function setRoomStatus(message, tone = 'neutral') {
  if (!message) {
    ui.roomStatus.textContent = '';
    ui.roomStatus.classList.add('hidden');
    return;
  }
  ui.roomStatus.textContent = message;
  ui.roomStatus.classList.remove('hidden', 'text-emerald-400', 'text-red-400', 'text-theme-secondary');
  if (tone === 'ok') ui.roomStatus.classList.add('text-emerald-400');
  else if (tone === 'error') ui.roomStatus.classList.add('text-red-400');
  else ui.roomStatus.classList.add('text-theme-secondary');
}

function setSubmitting(busy) {
  isSubmitting = busy;
  if (ui.btnSubmitSeed) ui.btnSubmitSeed.disabled = busy;
  ui.btnRandomSeed.disabled = busy;
  if (ui.btnSubmitSeed) ui.btnSubmitSeed.style.opacity = busy ? '0.65' : '1';
  ui.btnRandomSeed.style.opacity = busy ? '0.65' : '1';
}

function formatRoomError(code) {
  return ROOM_ERROR_MESSAGES[code] || 'Não foi possível conectar à sala.';
}

async function checkRoomBanner(roomCode) {
  if (!roomCode) {
    setRoomStatus('');
    return;
  }
  if (!ROOM_CODE_PATTERN.test(roomCode)) {
    setRoomStatus('Código da sala deve ter 6 letras ou números.', 'error');
    return;
  }
  if (!isRoomsConfigured()) {
    setRoomStatus('Salas online não configuradas neste servidor.', 'error');
    return;
  }
  setRoomStatus(`Verificando sala ${roomCode}...`, 'neutral');
  const res = await getRoomPublic(roomCode);
  if (ui.inputRoom && normalizeSeed(ui.inputRoom.value) !== roomCode) return;

  if (!res.ok) {
    setRoomStatus(formatRoomError(res.error), 'error');
    return;
  }
  if (res.status === 'aberta') {
    const modo = res.win_mode === 'cheia' ? 'Cartela cheia' : 'Linha/Coluna/Diagonal';
    setRoomStatus(`Sala ${res.code} aberta (${modo}).`, 'ok');
  } else {
    setRoomStatus(`Sala ${res.code} não aceita novas cartelas (${res.status}).`, 'error');
  }
}

// =========================================================================
// Renderização
// =========================================================================
function resetClearButton() {
  if (clearConfirmTimer) {
    clearTimeout(clearConfirmTimer);
    clearConfirmTimer = null;
  }
  ui.clearMarksLabel.textContent = 'Limpar marcações';
  ui.btnClearMarks.classList.remove('btn-danger-confirm');
}

function updateCounter() {
  ui.markedCount.textContent = `${currentMarks.size} / 24`;
  ui.btnClearMarks.disabled = currentMarks.size === 0;
  ui.btnClearMarks.style.opacity = currentMarks.size === 0 ? '0.45' : '1';
  if (currentMarks.size === 0) resetClearButton();
}

function renderSeedView(roomCode = null) {
  currentRoom = roomCode && ROOM_CODE_PATTERN.test(roomCode) ? roomCode : null;
  currentSeed = null;
  currentMarksKey = null;
  currentMarks = new Set();
  resetClearButton();
  ui.cardView.classList.add('hidden');
  ui.seedView.classList.remove('hidden');
  ui.seedError.classList.add('hidden');
  ui.inputSeed.value = '';
  if (ui.inputRoom) ui.inputRoom.value = roomCode || '';
  document.title = roomCode ? `Bingo 75 — Sala ${roomCode}` : 'Bingo 75 — Cartela';
  checkRoomBanner(roomCode);
}

function renderCardView(seed, roomCode = null) {
  const validRoom = roomCode && ROOM_CODE_PATTERN.test(roomCode) ? roomCode : null;
  const displaySeed = validRoom ? normalizeSeed(seed) : seed;
  const effectiveSeed = validRoom ? getRoomCardSeed(validRoom, displaySeed) : seed;

  currentRoom = validRoom;
  currentSeed = displaySeed;
  currentMarksKey = validRoom ? effectiveSeed : displaySeed;
  currentMarks = loadMarks(currentMarksKey);
  resetClearButton();

  const grid = generateCardFromSeed(effectiveSeed);
  ui.seedDisplay.textContent = displaySeed;
  if (ui.roomBadge) {
    if (validRoom) {
      ui.roomBadge.textContent = `SALA ${validRoom}`;
      ui.roomBadge.classList.remove('hidden');
    } else {
      ui.roomBadge.classList.add('hidden');
    }
  }
  ui.cardGrid.innerHTML = '';

  const fragment = document.createDocumentFragment();
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 5; col++) {
      const value = grid[row][col];
      const letter = LETTERS[col];

      if (value === 'LIVRE') {
        const freeCell = document.createElement('div');
        freeCell.className = 'bingo-cell bingo-cell-free';
        freeCell.setAttribute('aria-label', 'Casa livre (já marcada)');
        freeCell.textContent = 'LIVRE';
        fragment.appendChild(freeCell);
        continue;
      }

      const isMarked = currentMarks.has(value);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'bingo-cell';
      btn.dataset.number = String(value);
      btn.setAttribute('aria-pressed', isMarked ? 'true' : 'false');
      btn.setAttribute('aria-label', `${letter}-${value}`);
      btn.textContent = String(value);
      fragment.appendChild(btn);
    }
  }

  ui.cardGrid.appendChild(fragment);
  updateCounter();

  ui.seedView.classList.add('hidden');
  ui.cardView.classList.remove('hidden');
  document.title = validRoom
    ? `Bingo 75 — Sala ${validRoom} · ${displaySeed}`
    : `Bingo 75 — Cartela ${displaySeed}`;
}

function syncViewFromUrl() {
  const { seed, room } = getUrlParams();
  if (seed) {
    renderCardView(seed, room);
  } else {
    renderSeedView(room);
  }
}

async function openOrRegisterCard(rawSeed) {
  if (isSubmitting) return;
  const rawRoom = ui.inputRoom ? ui.inputRoom.value : '';
  const roomCode = normalizeSeed(rawRoom);

  if (!roomCode) {
    const cleanSeed = String(rawSeed || '').trim();
    if (!cleanSeed) {
      showSeedError('Informe um código para abrir a cartela.');
      ui.inputSeed.focus();
      return;
    }
    ui.seedError.classList.add('hidden');
    setUrlParams({ seed: cleanSeed, room: null });
    renderCardView(cleanSeed, null);
    return;
  }

  if (!ROOM_CODE_PATTERN.test(roomCode)) {
    setRoomStatus('Código da sala deve ter 6 letras ou números.', 'error');
    if (ui.inputRoom) ui.inputRoom.focus();
    return;
  }

  const seedNorm = normalizeSeed(rawSeed);
  if (!seedNorm || seedNorm.length > 40) {
    showSeedError('Informe um nome/seed entre 1 e 40 caracteres.');
    ui.inputSeed.focus();
    return;
  }

  ui.seedError.classList.add('hidden');
  setSubmitting(true);
  setRoomStatus(`Registrando cartela na sala ${roomCode}...`, 'neutral');
  const res = await registerCard(roomCode, seedNorm);
  setSubmitting(false);

  if (!res.ok) {
    showSeedError(formatRoomError(res.error));
    setRoomStatus('', 'neutral');
    return;
  }

  const confirmedSeed = res.seed_norm || seedNorm;
  const confirmedRoom = res.code || roomCode;
  setUrlParams({ seed: confirmedSeed, room: confirmedRoom });
  renderCardView(confirmedSeed, confirmedRoom);
}

// =========================================================================
// Eventos
// =========================================================================
ui.cardGrid.addEventListener('click', (event) => {
  const btn = event.target.closest('button[data-number]');
  if (!btn || !currentMarksKey) return;

  const num = Number(btn.dataset.number);
  if (currentMarks.has(num)) {
    currentMarks.delete(num);
    btn.setAttribute('aria-pressed', 'false');
  } else {
    currentMarks.add(num);
    btn.setAttribute('aria-pressed', 'true');
  }

  saveMarks(currentMarksKey, currentMarks);
  resetClearButton();
  updateCounter();
});

ui.seedForm.addEventListener('submit', (event) => {
  event.preventDefault();
  openOrRegisterCard(ui.inputSeed.value);
});

if (ui.inputRoom) {
  ui.inputRoom.addEventListener('input', () => {
    const val = normalizeSeed(ui.inputRoom.value);
    ui.seedError.classList.add('hidden');
    if (val.length === 6) {
      checkRoomBanner(val);
    } else if (val.length === 0) {
      setRoomStatus('');
    }
  });
}

ui.inputSeed.addEventListener('input', () => {
  if (ui.inputSeed.value.trim().length > 0) {
    ui.seedError.classList.add('hidden');
  }
});

ui.btnRandomSeed.addEventListener('click', () => {
  openOrRegisterCard(generateRandomSeed());
});

ui.btnChangeSeed.addEventListener('click', () => {
  const keepRoom = currentRoom;
  setUrlParams({ seed: null, room: keepRoom });
  renderSeedView(keepRoom);
});

ui.btnClearMarks.addEventListener('click', () => {
  if (!currentMarksKey || currentMarks.size === 0) return;

  if (!clearConfirmTimer) {
    ui.clearMarksLabel.textContent = 'Confirmar limpeza?';
    ui.btnClearMarks.classList.add('btn-danger-confirm');
    clearConfirmTimer = setTimeout(resetClearButton, 3500);
    return;
  }

  currentMarks.clear();
  saveMarks(currentMarksKey, currentMarks);
  ui.cardGrid.querySelectorAll('button[data-number]').forEach((btn) => {
    btn.setAttribute('aria-pressed', 'false');
  });
  resetClearButton();
  updateCounter();
});

ui.btnTheme.addEventListener('click', () => {
  const current = document.documentElement.getAttribute('data-theme');
  applyTheme(current === 'claro' ? 'escuro' : 'claro');
});

window.addEventListener('popstate', syncViewFromUrl);

// Inicialização
applyTheme(loadTheme());
syncViewFromUrl();
