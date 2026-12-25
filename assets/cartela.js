const LETTERS = ['B', 'I', 'N', 'G', 'O'];
const LETTER_RANGES = {
  B: { min: 1, max: 15 },
  I: { min: 16, max: 30 },
  N: { min: 31, max: 45 },
  G: { min: 46, max: 60 },
  O: { min: 61, max: 75 },
};

const MARKS_KEY_PREFIX = 'bingo75_cartela_marks_v1:';
const THEME_KEY = 'bingo75_cartela_theme_v1';
const RANDOM_SEED_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const RANDOM_SEED_LENGTH = 6;

const ui = {
  seedView: document.getElementById('seed-view'),
  cardView: document.getElementById('card-view'),
  seedForm: document.getElementById('seed-form'),
  inputSeed: document.getElementById('input-seed'),
  seedError: document.getElementById('seed-error'),
  btnRandomSeed: document.getElementById('btn-random-seed'),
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

let currentSeed = null;
let currentMarks = new Set();
let clearConfirmTimer = null;

// =========================================================================
// PRNG determinístico (FNV-1a 32-bit -> Mulberry32)
// =========================================================================
export function hashSeed(seedStr) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function createRng(seedStr) {
  let state = hashSeed(seedStr);
  return function nextRandom() {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateCardFromSeed(seedStr) {
  const rng = createRng(seedStr);
  const grid = Array.from({ length: 5 }, () => Array(5).fill(0));

  LETTERS.forEach((letter, col) => {
    const { min, max } = LETTER_RANGES[letter];
    const pool = [];
    for (let n = min; n <= max; n++) pool.push(n);

    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }

    for (let row = 0; row < 5; row++) {
      if (col === 2 && row === 2) {
        grid[row][col] = 'LIVRE';
      } else {
        grid[row][col] = pool[row];
      }
    }
  });

  return grid;
}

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
function getSeedFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const raw = params.get('seed');
  if (!raw) return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function setSeedInUrl(seed, { replace = false } = {}) {
  const url = new URL(window.location.href);
  if (seed) {
    url.searchParams.set('seed', seed);
  } else {
    url.searchParams.delete('seed');
  }
  const method = replace ? 'replaceState' : 'pushState';
  window.history[method]({}, '', url);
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

function renderSeedView() {
  currentSeed = null;
  currentMarks = new Set();
  resetClearButton();
  ui.cardView.classList.add('hidden');
  ui.seedView.classList.remove('hidden');
  ui.seedError.classList.add('hidden');
  ui.inputSeed.value = '';
  document.title = 'Bingo 75 — Cartela';
}

function renderCardView(seed) {
  currentSeed = seed;
  currentMarks = loadMarks(seed);
  resetClearButton();

  const grid = generateCardFromSeed(seed);
  ui.seedDisplay.textContent = seed;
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
  document.title = `Bingo 75 — Cartela ${seed}`;
}

function syncViewFromUrl() {
  const seed = getSeedFromUrl();
  if (seed) {
    renderCardView(seed);
  } else {
    renderSeedView();
  }
}

// =========================================================================
// Eventos
// =========================================================================
ui.cardGrid.addEventListener('click', (event) => {
  const btn = event.target.closest('button[data-number]');
  if (!btn || !currentSeed) return;

  const num = Number(btn.dataset.number);
  if (currentMarks.has(num)) {
    currentMarks.delete(num);
    btn.setAttribute('aria-pressed', 'false');
  } else {
    currentMarks.add(num);
    btn.setAttribute('aria-pressed', 'true');
  }

  saveMarks(currentSeed, currentMarks);
  resetClearButton();
  updateCounter();
});

ui.seedForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const seed = ui.inputSeed.value.trim();
  if (!seed) {
    ui.seedError.classList.remove('hidden');
    ui.inputSeed.focus();
    return;
  }
  ui.seedError.classList.add('hidden');
  setSeedInUrl(seed);
  renderCardView(seed);
});

ui.inputSeed.addEventListener('input', () => {
  if (ui.inputSeed.value.trim().length > 0) {
    ui.seedError.classList.add('hidden');
  }
});

ui.btnRandomSeed.addEventListener('click', () => {
  const seed = generateRandomSeed();
  setSeedInUrl(seed);
  renderCardView(seed);
});

ui.btnChangeSeed.addEventListener('click', () => {
  setSeedInUrl(null);
  renderSeedView();
});

ui.btnClearMarks.addEventListener('click', () => {
  if (!currentSeed || currentMarks.size === 0) return;

  if (!clearConfirmTimer) {
    ui.clearMarksLabel.textContent = 'Confirmar limpeza?';
    ui.btnClearMarks.classList.add('btn-danger-confirm');
    clearConfirmTimer = setTimeout(resetClearButton, 3500);
    return;
  }

  currentMarks.clear();
  saveMarks(currentSeed, currentMarks);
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
