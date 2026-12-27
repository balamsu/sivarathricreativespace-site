/**
 * Process bootstrap for always-on WhatsApp sessions.
 * Loaded via NODE_OPTIONS=--require in dev/start scripts.
 */

// Prevent unhandled errors (e.g. WebSocket close errors) from crashing the Node.js process
process.on('uncaughtException', (err, origin) => {
  console.error('[process] Caught uncaughtException:', origin || 'unknown', err?.message || err, err?.stack);
});

process.on('unhandledRejection', (reason) => {
  console.warn('[process] Caught unhandled rejection:', reason?.message || String(reason));
});

// Guard against unhandled 'error' events on Baileys WebSocketClient when listeners are stripped during socket.end()
import('baileys/lib/Socket/Client/websocket.js')
  .then(({ WebSocketClient }) => {
    if (WebSocketClient && WebSocketClient.prototype && !WebSocketClient.prototype.__isErrorPatched) {
      const origEmit = WebSocketClient.prototype.emit;
      WebSocketClient.prototype.emit = function (event, ...args) {
        if (event === 'error' && this.listenerCount('error') === 0) {
          const err = args[0];
          console.warn('[baileys:ws] Suppressed unhandled error on WebSocketClient:', err?.message || String(err));
          return false;
        }
        return origEmit.apply(this, [event, ...args]);
      };
      WebSocketClient.prototype.__isErrorPatched = true;
      console.log('[bootstrap] Baileys WebSocketClient unhandled error guard active');
    }
  })
  .catch((err) => {
    console.warn('[bootstrap] Could not patch WebSocketClient:', err?.message || String(err));
  });

try {
  const { startAlwaysOnBootstrap } = require('./whatsapp');
  startAlwaysOnBootstrap();
  require('./automation').startAutomation();
} catch (err) {
  console.warn('[bootstrap] Unable to start WhatsApp auto-bootstrap:', err?.message || String(err));
}

