// Protocolo de sincronização entre a janela principal e a janela do projetor.
// Esconde transporte (BroadcastChannel / localStorage / in-memory), handshake,
// heartbeat, watchdog e sanitização de mensagens atrás de uma interface pequena.

import { sanitizeDrawn, sanitizeGlobeSettings } from './bingo-rules.js';

export const SYNC_CHANNEL_NAME = 'bingo75_projetor_v1';
export const SYNC_STORAGE_KEY = 'bingo75_projetor_v1_msg';
export const SYNC_HEARTBEAT_MS = 1000;
export const SYNC_TIMEOUT_MS = 3500;

export function createSyncBus(channelName = SYNC_CHANNEL_NAME, storageKey = SYNC_STORAGE_KEY) {
  const clientId = Math.random().toString(36).slice(2) + Date.now().toString(36);
  const handlers = new Set();
  let channel = null;
  let storageHandler = null;

  function deliver(message) {
    if (!message || typeof message !== 'object' || message.senderId === clientId) return;
    handlers.forEach((handler) => {
      try {
        handler(message);
      } catch (err) {
        console.warn('Erro ao processar mensagem de sincronização:', err);
      }
    });
  }

  if (typeof BroadcastChannel !== 'undefined') {
    channel = new BroadcastChannel(channelName);
    channel.onmessage = (event) => deliver(event.data);
  } else {
    storageHandler = (event) => {
      if (event.key !== storageKey || !event.newValue) return;
      try {
        deliver(JSON.parse(event.newValue));
      } catch (err) {
        console.warn('Erro ao ler mensagem de sincronização:', err);
      }
    };
    window.addEventListener('storage', storageHandler);
  }

  return {
    clientId,
    send(message) {
      const payload = { ...message, senderId: clientId, sentAt: Date.now() };
      if (channel) {
        try {
          channel.postMessage(payload);
        } catch (err) {
          console.warn('Erro ao enviar mensagem de sincronização:', err);
        }
      } else {
        try {
          localStorage.setItem(storageKey, JSON.stringify(payload));
        } catch (err) {
          console.warn('Erro ao enviar mensagem de sincronização:', err);
        }
      }
    },
    onMessage(handler) {
      handlers.add(handler);
      return () => handlers.delete(handler);
    },
    close() {
      if (channel) {
        try { channel.close(); } catch (err) { /* ignore */ }
        channel = null;
      }
      if (storageHandler) {
        window.removeEventListener('storage', storageHandler);
        storageHandler = null;
      }
      handlers.clear();
    },
  };
}

export function createMemorySyncPair() {
  const listenersA = new Set();
  const listenersB = new Set();
  function makeBus(own, peer) {
    return {
      send(message) {
        const payload = { ...message, sentAt: Date.now() };
        peer.forEach((fn) => fn(payload));
      },
      onMessage(handler) {
        own.add(handler);
        return () => own.delete(handler);
      },
      close() {
        own.clear();
      },
    };
  }
  return [makeBus(listenersA, listenersB), makeBus(listenersB, listenersA)];
}

export function createProjectorPublisher({
  transport = null,
  getState,
  onConnectionChange = null,
  heartbeatMs = SYNC_HEARTBEAT_MS,
  timeoutMs = SYNC_TIMEOUT_MS,
} = {}) {
  const bus = transport || createSyncBus();
  let connected = false;
  let lastAckAt = 0;
  let closed = false;

  function setConnected(next) {
    if (connected === next) return;
    connected = next;
    if (typeof onConnectionChange === 'function') onConnectionChange(connected);
  }

  function send(message) {
    if (closed || !message || typeof message !== 'object') return;
    bus.send(message);
  }

  function broadcastState() {
    if (typeof getState !== 'function') return;
    send({ type: 'state', state: getState() });
  }

  const unsubscribe = bus.onMessage((msg) => {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'hello') {
      lastAckAt = performance.now();
      setConnected(true);
      broadcastState();
    } else if (msg.type === 'projectorAck') {
      lastAckAt = performance.now();
      setConnected(true);
    } else if (msg.type === 'projectorBye') {
      lastAckAt = 0;
      setConnected(false);
    }
  });

  const heartbeatTimer = setInterval(() => {
    send({ type: 'heartbeat', ts: Date.now() });
    if (connected && performance.now() - lastAckAt > timeoutMs) {
      setConnected(false);
    }
  }, heartbeatMs);

  const onPageHide = () => close();
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('pagehide', onPageHide, { once: true });
  }

  send({ type: 'mainReady' });

  function close() {
    if (closed) return;
    closed = true;
    clearInterval(heartbeatTimer);
    unsubscribe();
    if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
      window.removeEventListener('pagehide', onPageHide);
    }
    bus.close();
  }

  return {
    send,
    broadcastState,
    notifyReady: () => send({ type: 'mainReady' }),
    isConnected: () => connected,
    close,
  };
}

export function createProjectorSubscriber({
  transport = null,
  handlers = {},
  onConnectionChange = null,
  retryMs = SYNC_HEARTBEAT_MS,
  timeoutMs = SYNC_TIMEOUT_MS,
} = {}) {
  const bus = transport || createSyncBus();
  let connected = false;
  let lastMainMessageAt = 0;
  let closed = false;

  function setConnected(next) {
    lastMainMessageAt = next ? performance.now() : lastMainMessageAt;
    if (connected === next) return;
    connected = next;
    if (typeof onConnectionChange === 'function') onConnectionChange(connected);
  }

  const unsubscribe = bus.onMessage((message) => {
    if (!message || typeof message !== 'object') return;

    if (message.type === 'mainReady') {
      setConnected(true);
      bus.send({ type: 'hello' });
      return;
    }

    setConnected(true);

    switch (message.type) {
      case 'heartbeat':
        bus.send({ type: 'projectorAck', ts: Date.now() });
        break;
      case 'state':
        if (typeof handlers.onState === 'function' && message.state && typeof message.state === 'object') {
          const cleanDrawn = sanitizeDrawn(message.state.drawn);
          const cleanSettings = sanitizeGlobeSettings(message.state);
          handlers.onState({ ...message.state, drawn: cleanDrawn, ...cleanSettings });
        }
        break;
      case 'settings':
        if (typeof handlers.onSettings === 'function') {
          handlers.onSettings(sanitizeGlobeSettings(message));
        }
        break;
      case 'bingo':
        if (typeof handlers.onBingo === 'function') handlers.onBingo(message);
        break;
      case 'drawStart':
        if (typeof handlers.onDrawStart === 'function') handlers.onDrawStart(message);
        break;
      case 'spinStart':
        if (typeof handlers.onSpinStart === 'function') handlers.onSpinStart(message);
        break;
      case 'spinEnd':
        if (typeof handlers.onSpinEnd === 'function') handlers.onSpinEnd(message);
        break;
      case 'hatch':
        if (typeof handlers.onHatch === 'function') handlers.onHatch(!!message.open);
        break;
      case 'ballExit':
        if (typeof handlers.onBallExit === 'function' && Number.isInteger(message.number)) {
          handlers.onBallExit(message.number, typeof message.speed === 'number' ? message.speed : 0.32);
        }
        break;
      case 'tiebreak':
        if (typeof handlers.onTiebreak === 'function') handlers.onTiebreak(message.tiebreak);
        break;
      case 'tiebreakBallExit':
        if (typeof handlers.onTiebreakBallExit === 'function') {
          handlers.onTiebreakBallExit(typeof message.speed === 'number' ? message.speed : 0.32);
        }
        break;
      case 'reveal':
        if (typeof handlers.onReveal === 'function') handlers.onReveal(message);
        break;
      default:
        break;
    }
  });

  bus.send({ type: 'hello' });
  const watchdogTimer = setInterval(() => {
    if (performance.now() - lastMainMessageAt > timeoutMs) {
      setConnected(false);
      bus.send({ type: 'hello' });
    }
  }, retryMs);

  const onPageHide = () => close();
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('pagehide', onPageHide, { once: true });
  }

  function close() {
    if (closed) return;
    closed = true;
    clearInterval(watchdogTimer);
    bus.send({ type: 'projectorBye' });
    unsubscribe();
    if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
      window.removeEventListener('pagehide', onPageHide);
    }
    bus.close();
  }

  return {
    isConnected: () => connected,
    close,
  };
}
