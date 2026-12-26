// Adapter de persistência em localStorage com sanitização via bingo-rules.js.

import {
  VALID_WIN_MODES,
  VALID_PRESENTATION_MODES,
  VALID_SOUND_MODES,
  sanitizeCard,
  sanitizeDrawn,
  sanitizeGlobeSettings,
} from './bingo-rules.js';

export const STORAGE_KEY = 'bingo75_cards_v1';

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
    state.spinDir = globeSettings.spinDir ?? 1;
    state.ballWeight = globeSettings.ballWeight ?? 'normal';
    state.baffleShape = globeSettings.baffleShape ?? 'triangular';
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
