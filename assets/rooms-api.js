// Cliente REST fino para as RPCs de Salas no Supabase (zero SDK, zero bundler).
import { SUPABASE_CONFIG } from './supabase-config.js';

let activeConfig = {
  url: String(SUPABASE_CONFIG?.url || '').trim().replace(/\/+$/, ''),
  anonKey: String(SUPABASE_CONFIG?.anonKey || '').trim(),
};

export function configureRoomsApi({ url = '', anonKey = '' } = {}) {
  activeConfig = {
    url: String(url || '').trim().replace(/\/+$/, ''),
    anonKey: String(anonKey || '').trim(),
  };
}

export function isRoomsConfigured() {
  return Boolean(activeConfig.url && activeConfig.anonKey);
}

async function callRpc(fnName, params = {}) {
  if (!isRoomsConfigured()) {
    return { ok: false, error: 'NAO_CONFIGURADO' };
  }

  let response;
  try {
    response = await fetch(`${activeConfig.url}/rest/v1/rpc/${fnName}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: activeConfig.anonKey,
        Authorization: `Bearer ${activeConfig.anonKey}`,
      },
      body: JSON.stringify(params),
    });
  } catch {
    return { ok: false, error: 'ERRO_REDE' };
  }

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    return {
      ok: false,
      error: payload?.message || payload?.error || `HTTP_${response.status}`,
      status: response.status,
    };
  }

  if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
    return 'ok' in payload ? payload : { ok: true, ...payload };
  }

  return { ok: false, error: 'RESPOSTA_INVALIDA' };
}

export function createRoom(winMode = 'linha') {
  return callRpc('create_room', { p_win_mode: winMode });
}

export function getRoomPublic(code) {
  return callRpc('get_room_public', { p_code: code });
}

export function registerCard(code, seedRaw) {
  return callRpc('register_card', { p_code: code, p_seed_raw: seedRaw });
}

export function getRoomCards(code, hostToken) {
  return callRpc('get_room_cards', { p_code: code, p_host_token: hostToken });
}

export function lockRoom(code, hostToken) {
  return callRpc('lock_room', { p_code: code, p_host_token: hostToken });
}

export function finishRoom(code, hostToken, drawnBalls, winMode = null) {
  return callRpc('finish_room', {
    p_code: code,
    p_host_token: hostToken,
    p_drawn_balls: Array.isArray(drawnBalls) ? drawnBalls : [],
    p_win_mode: winMode,
  });
}
