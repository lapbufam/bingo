// Canal de sincronização entre a janela principal e a janela do projetor.
// Usa BroadcastChannel quando disponível e cai para eventos de localStorage.

export const SYNC_CHANNEL_NAME = 'bingo75_projetor_v1';
export const SYNC_STORAGE_KEY = 'bingo75_projetor_v1_msg';

export function createSyncBus(channelName = SYNC_CHANNEL_NAME, storageKey = SYNC_STORAGE_KEY) {
  const clientId = Math.random().toString(36).slice(2) + Date.now().toString(36);
  const handlers = new Set();
  let channel = null;
  let storageHandler = null;

  function deliver(message) {
    if (!message || typeof message !== 'object' || message.senderId === clientId) return;
    handlers.forEach(handler => {
      try {
        handler(message);
      } catch (err) {
        console.warn('Erro ao processar mensagem de sincronização:', err);
      }
    });
  }

  if (typeof BroadcastChannel !== 'undefined') {
    channel = new BroadcastChannel(channelName);
    channel.onmessage = event => deliver(event.data);
  } else {
    storageHandler = event => {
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
