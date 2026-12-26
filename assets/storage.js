// Adapter de persistência em localStorage com sanitização via bingo-rules.js.

import {
  VALID_WIN_MODES,
  VALID_PRESENTATION_MODES,
  VALID_SOUND_MODES,
  DEFAULT_SPIN_TURNS,
  normalizeSeed,
  sanitizeCard,
  sanitizeDrawn,
  sanitizeGlobeSettings,
} from './bingo-rules.js';

export const STORAGE_KEY = 'bingo75_cards_v1';
export const TUTORIAL_STORAGE_KEY = 'bingo75_tutorial_dismissed_v1';
export const ROOM_STORAGE_KEY = 'bingo75_room_v1';

const VALID_ROOM_STATUSES = ['aberta', 'em_andamento', 'encerrada'];
const ROOM_CODE_PATTERN = /^[A-Z0-9]{6}$/;

function sanitizeRoomState(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const code = normalizeSeed(raw.code);
  const hostToken = typeof raw.hostToken === 'string' ? raw.hostToken.trim() : '';
  if (!ROOM_CODE_PATTERN.test(code) || !hostToken) return null;

  const status = VALID_ROOM_STATUSES.includes(raw.status) ? raw.status : 'aberta';
  const winMode = VALID_WIN_MODES.includes(raw.winMode) ? raw.winMode : 'linha';
  const seen = new Set();
  const seeds = [];
  if (Array.isArray(raw.seeds)) {
    for (const s of raw.seeds) {
      const norm = normalizeSeed(s);
      if (!norm || norm.length > 40 || seen.has(norm)) continue;
      seen.add(norm);
      seeds.push(norm);
    }
  }

  return {
    code,
    hostToken,
    status,
    winMode,
    seeds,
    revealedMode: raw.revealedMode === true,
  };
}

export function loadActiveRoom(storageKey = ROOM_STORAGE_KEY) {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return sanitizeRoomState(parsed);
  } catch (e) {
    console.warn('Erro ao carregar sala ativa:', e);
    return null;
  }
}

export function saveActiveRoom(room, storageKey = ROOM_STORAGE_KEY) {
  try {
    if (!room) {
      localStorage.removeItem(storageKey);
      return;
    }
    const clean = sanitizeRoomState(room);
    if (!clean) {
      localStorage.removeItem(storageKey);
      return;
    }
    localStorage.setItem(storageKey, JSON.stringify(clean));
  } catch (e) {
    console.warn('Erro ao salvar sala ativa:', e);
  }
}

export function clearActiveRoom(storageKey = ROOM_STORAGE_KEY) {
  try {
    localStorage.removeItem(storageKey);
  } catch (e) {
    console.warn('Erro ao limpar sala ativa:', e);
  }
}

export function loadTutorialDismissed(storageKey = TUTORIAL_STORAGE_KEY) {
  try {
    return localStorage.getItem(storageKey) === '1';
  } catch {
    return false;
  }
}

export function saveTutorialDismissed(dismissed, storageKey = TUTORIAL_STORAGE_KEY) {
  try {
    if (dismissed) localStorage.setItem(storageKey, '1');
    else localStorage.removeItem(storageKey);
  } catch (e) {
    console.warn('Erro ao salvar preferência do tutorial:', e);
  }
}

export function loadSavedState(state, storageKey = STORAGE_KEY) {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return;
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (e) {
      console.warn('Erro ao carregar cartelas:', e);
      return;
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      console.warn('Dados salvos de cartelas inválidos; ignorando.');
      return;
    }

    const cards = [];
    const usedIds = new Set();
    if (Array.isArray(parsed.cards)) {
      for (const rawCard of parsed.cards) {
        const card = sanitizeCard(rawCard);
        if (!card || usedIds.has(card.id)) continue;
        usedIds.add(card.id);
        cards.push(card);
      }
    }

    let maxSeq = 0;
    for (const id of usedIds) {
      const n = parseInt(id.slice(1), 10);
      if (Number.isSafeInteger(n) && n > maxSeq) maxSeq = n;
    }
    const parsedNext = parsed.nextCardSeq;
    const safeNext = Number.isSafeInteger(parsedNext) && parsedNext >= 1 && parsedNext <= 1000000000
      ? parsedNext
      : 1;

    const globeSettings = sanitizeGlobeSettings(parsed);
    state.cards = cards;
    state.nextCardSeq = Math.max(safeNext, maxSeq + 1);
    state.drawn = sanitizeDrawn(parsed.drawn);
    state.drawnSet = new Set(state.drawn);
    state.winMode = VALID_WIN_MODES.includes(parsed.winMode) ? parsed.winMode : 'linha';
    state.spinSpeed = globeSettings.spinSpeed ?? 1.0;
    state.spinTurns = globeSettings.spinTurns ?? DEFAULT_SPIN_TURNS;
    state.spinDir = globeSettings.spinDir ?? 1;
    state.ballWeight = globeSettings.ballWeight ?? 'normal';
    state.baffleShape = globeSettings.baffleShape ?? 'escalonada';
    state.presentationMode = VALID_PRESENTATION_MODES.includes(parsed.presentationMode) ? parsed.presentationMode : 'direta';
    state.tiebreakMode = globeSettings.tiebreakMode ?? 'overlay';
    state.soundEnabled = parsed.soundEnabled !== false;
    state.soundMode = VALID_SOUND_MODES.includes(parsed.soundMode) ? parsed.soundMode : 'so-giro';
    state.theme = globeSettings.theme ?? 'escuro';
  } catch (e) {
    console.warn('Erro ao carregar cartelas:', e);
  }
}

export function saveState(state, storageKey = STORAGE_KEY) {
  try {
    localStorage.setItem(storageKey, JSON.stringify({
      cards: state.cards,
      nextCardSeq: state.nextCardSeq,
      drawn: state.drawn,
      winMode: state.winMode,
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
    }));
  } catch (e) {
    console.warn('Erro ao salvar cartelas:', e);
  }
}
