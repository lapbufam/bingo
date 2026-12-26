// Regras puras do Bingo 75 bolas (zero DOM, zero Three.js).
// Importado por index/main.js, projetor.js, cartela.js, globo.js, sync.js, tiebreak.js e storage.js.

export const LETTER_CONFIG = {
  B: { min: 1, max: 15, color: '#2563eb', hex: 0x2563eb, ink: '#ffffff', letterInk: '#2563eb', name: 'Azul' },
  I: { min: 16, max: 30, color: '#dc2626', hex: 0xdc2626, ink: '#ffffff', letterInk: '#dc2626', name: 'Vermelho' },
  N: { min: 31, max: 45, color: '#f97316', hex: 0xf97316, ink: '#0f172a', letterInk: '#c2410c', name: 'Laranja' },
  G: { min: 46, max: 60, color: '#15803d', hex: 0x15803d, ink: '#ffffff', letterInk: '#15803d', name: 'Verde' },
  O: { min: 61, max: 75, color: '#eab308', hex: 0xeab308, ink: '#0f172a', letterInk: '#a16207', name: 'Dourado' },
};

export const LETTERS = ['B', 'I', 'N', 'G', 'O'];
export const WOOD_INK = '#3b2310';

export const VALID_WIN_MODES = ['linha', 'cheia'];
export const VALID_BALL_WEIGHTS = ['leves', 'normal', 'pesadas'];
export const VALID_BAFFLE_SHAPES = ['reta', 'obliqua', 'escalonada', 'triangular'];
export const VALID_PRESENTATION_MODES = ['direta', 'letra-numero'];
export const VALID_TIEBREAK_MODES = ['overlay', 'globo'];
export const VALID_SOUND_MODES = ['so-giro', 'completo'];
export const VALID_THEMES = ['escuro', 'claro'];

export const WEIGHT_PRESETS = {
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

export const BASE_IDLE_SPEED = 0.18;
export const BASE_SPIN_SPEED = 2.4;
export const BASE_DRAW_SPEED = 2.6;
export const BASE_HATCH_SPEED = 1.15;

export const CARD_ID_PATTERN = /^#\d{1,10}$/;

export function getLetterForNumber(n) {
  if (n <= 15) return 'B';
  if (n <= 30) return 'I';
  if (n <= 45) return 'N';
  if (n <= 60) return 'G';
  return 'O';
}

export function getWeightPreset(ballWeight) {
  return WEIGHT_PRESETS[ballWeight] || WEIGHT_PRESETS.normal;
}

export function getTargetSpinVel(spinDir, baseSpeed, spinSpeed) {
  return spinDir * baseSpeed * spinSpeed;
}

export function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeCard(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (typeof raw.id !== 'string' || !CARD_ID_PATTERN.test(raw.id)) return null;
  if (!Array.isArray(raw.grid) || raw.grid.length !== 5) return null;

  const grid = [];
  const columnSeen = Array.from({ length: 5 }, () => new Set());
  for (let r = 0; r < 5; r++) {
    const row = raw.grid[r];
    if (!Array.isArray(row) || row.length !== 5) return null;
    const cleanRow = [];
    for (let c = 0; c < 5; c++) {
      const { min, max } = LETTER_CONFIG[LETTERS[c]];
      const val = row[c];
      if (r === 2 && c === 2) {
        if (val !== 'LIVRE') return null;
        cleanRow.push('LIVRE');
      } else {
        if (!Number.isInteger(val) || val < min || val > max) return null;
        if (columnSeen[c].has(val)) return null;
        columnSeen[c].add(val);
        cleanRow.push(val);
      }
    }
    grid.push(cleanRow);
  }

  let manualMarks = [];
  if (raw.manualMarks !== undefined) {
    if (!Array.isArray(raw.manualMarks)) return null;
    const seenMarks = new Set();
    for (const mark of raw.manualMarks) {
      if (!Number.isInteger(mark) || mark < 1 || mark > 75 || seenMarks.has(mark)) continue;
      seenMarks.add(mark);
      manualMarks.push(mark);
    }
  }

  return { id: raw.id, grid, manualMarks };
}

export function sanitizeDrawn(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const drawn = [];
  for (const num of raw) {
    if (!Number.isInteger(num) || num < 1 || num > 75 || seen.has(num)) continue;
    seen.add(num);
    drawn.push(num);
  }
  return drawn;
}

export const DEFAULT_SPIN_TURNS = 2;
export const MIN_SPIN_TURNS = 1;
export const MAX_SPIN_TURNS = 10;

export function sanitizeGlobeSettings(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  if (typeof raw.spinSpeed === 'number' && Number.isFinite(raw.spinSpeed)) {
    out.spinSpeed = Math.min(2.0, Math.max(0.5, Math.round(raw.spinSpeed * 10) / 10));
  }
  if (Number.isInteger(raw.spinTurns)) {
    out.spinTurns = Math.min(MAX_SPIN_TURNS, Math.max(MIN_SPIN_TURNS, raw.spinTurns));
  }
  if (raw.spinDir === -1 || raw.spinDir === 1) {
    out.spinDir = raw.spinDir;
  }
  if (VALID_BALL_WEIGHTS.includes(raw.ballWeight)) {
    out.ballWeight = raw.ballWeight;
  }
  if (VALID_BAFFLE_SHAPES.includes(raw.baffleShape)) {
    out.baffleShape = raw.baffleShape;
  }
  if (VALID_TIEBREAK_MODES.includes(raw.tiebreakMode)) {
    out.tiebreakMode = raw.tiebreakMode;
  }
  if (VALID_THEMES.includes(raw.theme)) {
    out.theme = raw.theme;
  }
  return out;
}

export function sanitizeTiebreakSnapshot(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (raw.phase !== 'round' && raw.phase !== 'revealing') return null;
  if (!Number.isInteger(raw.total) || raw.total < 2) return null;
  if (raw.phase === 'round') {
    if (!Number.isInteger(raw.registered)) return null;
    const registered = Math.max(0, Math.min(raw.total, raw.registered));
    return {
      phase: 'round',
      mode: raw.mode === 'globo' ? 'globo' : 'overlay',
      total: raw.total,
      registered,
    };
  }
  if (!Array.isArray(raw.stones) || raw.stones.length !== raw.total) return null;
  const seen = new Set();
  for (const n of raw.stones) {
    if (!Number.isInteger(n) || n < 1 || n > 75 || seen.has(n)) return null;
    seen.add(n);
  }
  if (!Number.isInteger(raw.revealedCount)) return null;
  const revealedCount = Math.max(0, Math.min(raw.total, raw.revealedCount));
  return {
    phase: 'revealing',
    mode: raw.mode === 'globo' ? 'globo' : 'overlay',
    total: raw.total,
    stones: raw.stones.slice(),
    revealedCount,
  };
}

// =========================================================================
// PRNG determinístico (FNV-1a 32-bit -> Mulberry32) e geração de cartelas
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

export function generateUniqueCardNumbers(rngFn = Math.random) {
  const grid = Array.from({ length: 5 }, () => Array(5).fill(0));

  LETTERS.forEach((letter, col) => {
    const { min, max } = LETTER_CONFIG[letter];
    const pool = [];
    for (let n = min; n <= max; n++) pool.push(n);

    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rngFn() * (i + 1));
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

export function generateCardFromSeed(seedStr) {
  return generateUniqueCardNumbers(createRng(seedStr));
}

export function normalizeSeed(raw) {
  return String(raw ?? '').trim().replace(/\s+/g, ' ').toUpperCase();
}

export function getRoomCardSeed(roomCode, seedRaw) {
  return `${normalizeSeed(roomCode)}:${normalizeSeed(seedRaw)}`;
}

export function getCardDistance(card, drawnSet, mode = 'linha') {
  const isMarked = (r, c) => {
    const val = card.grid[r][c];
    if (val === 'LIVRE') return true;
    return drawnSet.has(val);
  };

  if (mode === 'cheia') {
    let missing = 0;
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 5; c++) {
        if (!isMarked(r, c)) missing++;
      }
    }
    return missing;
  }

  let best = 5;
  for (let r = 0; r < 5; r++) {
    let missing = 0;
    for (let c = 0; c < 5; c++) {
      if (!isMarked(r, c)) missing++;
    }
    if (missing < best) best = missing;
  }
  for (let c = 0; c < 5; c++) {
    let missing = 0;
    for (let r = 0; r < 5; r++) {
      if (!isMarked(r, c)) missing++;
    }
    if (missing < best) best = missing;
  }
  let diagMain = 0;
  let diagAnti = 0;
  for (let i = 0; i < 5; i++) {
    if (!isMarked(i, i)) diagMain++;
    if (!isMarked(i, 4 - i)) diagAnti++;
  }
  if (diagMain < best) best = diagMain;
  if (diagAnti < best) best = diagAnti;
  return best;
}

export function getProximityCounts(cards, drawnSet, mode = 'linha') {
  let byOne = 0;
  let byTwo = 0;
  let winners = 0;
  if (!Array.isArray(cards)) return { byOne, byTwo, winners };

  for (const card of cards) {
    const dist = getCardDistance(card, drawnSet, mode);
    if (dist === 0) winners++;
    else if (dist === 1) byOne++;
    else if (dist === 2) byTwo++;
  }
  return { byOne, byTwo, winners };
}

export function checkCardWin(card, drawnSet, mode = 'linha') {
  const marked = (r, c) => {
    const val = card.grid[r][c];
    if (val === 'LIVRE') return true;
    return drawnSet.has(val);
  };

  if (mode === 'cheia') {
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 5; c++) {
        if (!marked(r, c)) return false;
      }
    }
    return true;
  }

  for (let r = 0; r < 5; r++) {
    if ([0, 1, 2, 3, 4].every((c) => marked(r, c))) return true;
  }
  for (let c = 0; c < 5; c++) {
    if ([0, 1, 2, 3, 4].every((r) => marked(r, c))) return true;
  }
  if ([0, 1, 2, 3, 4].every((i) => marked(i, i))) return true;
  if ([0, 1, 2, 3, 4].every((i) => marked(i, 4 - i))) return true;
  return false;
}

export function getTiebreakWinnerIndex(stones) {
  if (!Array.isArray(stones) || stones.length === 0) return -1;
  let maxIdx = 0;
  for (let i = 1; i < stones.length; i++) {
    if (stones[i] > stones[maxIdx]) maxIdx = i;
  }
  return maxIdx;
}
