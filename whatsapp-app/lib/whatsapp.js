/**
 * WhatsApp client bootstrap + helper functions (Baileys).
 *
 * Design goals:
 * - Persistent login using Baileys multi-file auth stored in ./sessions
 * - One socket per instanceId (multi-instance)
 * - Simple security: validate instanceId + token stored in ./data/app.db
 * - Helpful logs for production debugging (qr, ready, disconnects)
 *
 * Important:
 * - This must run in a long-lived Node.js process (not serverless).
 */

const path = require('path');
const fsp = require('fs/promises');
const crypto = require('crypto');
let baileys = null;
let wsPatchPromise = null;

// Global process guards to prevent unhandled WebSocket/network errors from crashing the Node.js process
if (typeof process !== 'undefined') {
  if (!process.__waUncaughtHandlerInstalled) {
    process.on('uncaughtException', (err, origin) => {
      console.error('[process] Caught uncaughtException in WhatsApp module:', origin || 'unknown', err?.message || err, err?.stack);
    });
    process.__waUncaughtHandlerInstalled = true;
  }
  if (!process.__waUnhandledRejectionInstalled) {
    process.on('unhandledRejection', (reason) => {
      console.warn('[process] Caught unhandled rejection in WhatsApp module:', reason?.message || String(reason));
    });
    process.__waUnhandledRejectionInstalled = true;
  }
}

// Intercept WebSocketClient.prototype.emit to prevent crash when Baileys strips error listeners in socket.end()
async function patchBaileysWebSocketClient() {
  if (wsPatchPromise) return wsPatchPromise;
  wsPatchPromise = import('baileys/lib/Socket/Client/websocket.js')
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
      }
    })
    .catch(() => {});
  return wsPatchPromise;
}
patchBaileysWebSocketClient();

/**
 * Dynamically import Baileys (ESM) from CommonJS context.
 */
async function getBaileys() {
  await patchBaileysWebSocketClient();
  if (baileys) return baileys;
  baileys = await import('baileys');
  return baileys;
}

const PROJECT_ROOT = process.cwd();
const SESSIONS_DIR = path.join(PROJECT_ROOT, 'sessions');
const BAILEYS_AUTH_DIR = path.join(SESSIONS_DIR, 'baileys');
const db = require('./db');
const { saveMessage, getMessageByKey, cleanupOldMessages } = db;

// Reconnect guard/backoff (prevents reconnect storms & concurrent sockets).
const RECONNECT_BASE_DELAY_MS = 1500;
const RECONNECT_MAX_DELAY_MS = 30000;
// Max reconnect attempts when no session exists (QR never scanned).
// After this many failures the reconnect loop stops until the instance is
// explicitly restarted or a QR scan completes. Prevents runaway reconnect
// storms on VPS when many unauthenticated instances exist.
const MAX_UNAUTHENTICATED_RECONNECTS = parseInt(process.env.WA_MAX_UNAUTH_RECONNECTS || '5', 10);

function clearReconnectTimer(state) {
  if (state.reconnectTimer) {
    clearTimeout(state.reconnectTimer);
    state.reconnectTimer = null;
  }
}

function getReconnectDelayMs(attempt) {
  const exp = Math.min(6, Math.max(0, attempt)); // cap growth
  const base = RECONNECT_BASE_DELAY_MS * Math.pow(2, exp);
  const jitter = Math.floor(Math.random() * 500);
  return Math.min(RECONNECT_MAX_DELAY_MS, base + jitter);
}

// Basic send throttling to reduce ban risk.
// minimum interval between consecutive sends (ms). increase if WhatsApp queues/delays messages.
// Can be overridden via environment variable for tuning.
// default minimum interval between sends. increase if you hit server-side delay/throttling.
// override by setting MIN_SEND_INTERVAL_MS in your environment (.env.local).
const MIN_SEND_INTERVAL_MS = parseInt(process.env.MIN_SEND_INTERVAL_MS || '1000', 10);

const PREFER_FALLBACK_TEXT = String(process.env.PREFER_FALLBACK_TEXT || '0') === '1';
const WA_PRESENCE_HEARTBEAT_ENABLED = String(process.env.WA_PRESENCE_HEARTBEAT_ENABLED || '1') === '1';
const WA_PRESENCE_HEARTBEAT_INTERVAL_MS =
  Math.max(15, parseInt(process.env.WA_PRESENCE_HEARTBEAT_INTERVAL_SECONDS || '45', 10)) * 1000;
const WA_ALWAYS_ON_ENABLED = String(process.env.WA_ALWAYS_ON_ENABLED || '1') === '1';
const WA_WATCHDOG_INTERVAL_MS =
  Math.max(10, parseInt(process.env.WA_WATCHDOG_INTERVAL_SECONDS || '30', 10)) * 1000;
const WA_STALE_RECONNECT_MS =
  Math.max(45, parseInt(process.env.WA_STALE_RECONNECT_SECONDS || '180', 10)) * 1000;
const WA_WAKE_PRESENCE_INTERVAL_MS =
  Math.max(15, parseInt(process.env.WA_WAKE_PRESENCE_INTERVAL_SECONDS || '30', 10)) * 1000;
const WA_AUTO_START_INSTANCES_ENABLED = String(process.env.WA_AUTO_START_INSTANCES_ENABLED || '1') === '1';
const WA_AUTO_START_DELAY_MS = Math.max(0, parseInt(process.env.WA_AUTO_START_DELAY_MS || '4000', 10));

// Log-level guard. Set LOG_LEVEL=debug in .env.local for verbose per-message output.
const LOG_LEVEL = String(process.env.LOG_LEVEL || 'info').toLowerCase();
const isDev = LOG_LEVEL === 'debug';

// In-memory cache for recent messages to improve retry/decryption.
const MESSAGE_CACHE_TTL_MS = Math.max(1, parseInt(process.env.MESSAGE_CACHE_TTL_MINUTES || '120', 10)) * 60 * 1000;
const MESSAGE_CACHE_MAX = Math.max(100, parseInt(process.env.MESSAGE_CACHE_MAX || '5000', 10));
const WA_CONNECT_TIMEOUT_MS = Math.max(15000, parseInt(process.env.WA_CONNECT_TIMEOUT_MS || '60000', 10));
const WA_DEFAULT_QUERY_TIMEOUT_MS = Math.max(10000, parseInt(process.env.WA_DEFAULT_QUERY_TIMEOUT_MS || '60000', 10));
const WA_KEEPALIVE_INTERVAL_MS = Math.max(10000, parseInt(process.env.WA_KEEPALIVE_INTERVAL_MS || '30000', 10));
const WA_RETRY_REQUEST_DELAY_MS = Math.max(100, parseInt(process.env.WA_RETRY_REQUEST_DELAY_MS || '500', 10));
const WA_MAX_MSG_RETRY_COUNT = Math.max(1, parseInt(process.env.WA_MAX_MSG_RETRY_COUNT || '5', 10));

function getMessageCache() {
  const g = getGlobal();
  if (!g.__waMessageCache) {
    g.__waMessageCache = new Map();
  }
  return g.__waMessageCache;
}

function makeMessageCacheKey(instanceId, remoteJid, messageId) {
  return `${instanceId}::${remoteJid}::${messageId}`;
}

function cacheMessage({ instanceId, remoteJid, messageId, message }) {
  if (!instanceId || !messageId || !message) return;
  const cache = getMessageCache();
  if (remoteJid) {
    const key = makeMessageCacheKey(instanceId, remoteJid, messageId);
    cache.set(key, { message, at: Date.now() });
  }
  // Also index by instanceId + messageId for resilient lookup across LID / companion JIDs
  cache.set(`${instanceId}::${messageId}`, { message, at: Date.now() });

  // Evict only when significantly over the limit so the O(n) walk is amortised
  // across many writes rather than running on every single insertion.
  if (cache.size > MESSAGE_CACHE_MAX * 1.2) {
    const target = Math.floor(MESSAGE_CACHE_MAX * 0.8); // keep 20 % headroom
    const cutoff = Date.now() - MESSAGE_CACHE_TTL_MS;
    for (const [k, v] of cache) {
      if (cache.size <= target) break;
      if (v.at < cutoff || cache.size > MESSAGE_CACHE_MAX) cache.delete(k);
    }
  }
}

function getCachedMessage({ instanceId, remoteJid, messageId }) {
  const cache = getMessageCache();
  if (remoteJid) {
    const key = makeMessageCacheKey(instanceId, remoteJid, messageId);
    const entry = cache.get(key);
    if (entry) {
      if (Date.now() - entry.at > MESSAGE_CACHE_TTL_MS) {
        cache.delete(key);
      } else {
        return entry.message || null;
      }
    }
  }
  if (messageId) {
    const fallbackKey = `${instanceId}::${messageId}`;
    const fbEntry = cache.get(fallbackKey);
    if (fbEntry) {
      if (Date.now() - fbEntry.at > MESSAGE_CACHE_TTL_MS) {
        cache.delete(fallbackKey);
      } else {
        return fbEntry.message || null;
      }
    }
  }
  return null;
}

/**
 * Fire-and-forget wrapper for saveMessage — keeps disk writes off the hot send path.
 * The in-memory cache already covers immediate decryption retries.
 */
function saveMessageBg(args) {
  saveMessage(args).catch((err) => {
    if (isDev) console.error('[whatsapp] saveMessage bg error:', err?.message || String(err));
  });
}


/**
 * Singleton holder for instance state.
 */
function getGlobal() {
  // eslint-disable-next-line no-undef
  return globalThis;
}

function getRegistry() {
  const g = getGlobal();
  if (!g.__waRegistry) g.__waRegistry = new Map();
  return g.__waRegistry;
}

function getAutoStartState() {
  const g = getGlobal();
  if (!g.__waAutoStartState) {
    g.__waAutoStartState = {
      scheduled: false,
      running: false,
      promise: null,
    };
  }
  return g.__waAutoStartState;
}

function createInstanceState() {
  return {
    lastQr: null,
    lastQrAt: null,
    isReady: false,
    isAuthenticated: false,
    lastAuthFailure: null,
    lastDisconnect: null,
    lastInitError: null,
    lastInitAt: null,
    initInProgress: false,
    reconnectTimer: null,
    reconnectAttempts: 0,
    lastSendAt: 0,
    cleanupInterval: null,
    presenceHeartbeatInterval: null,
    lastPresenceHeartbeatAt: null,
    watchdogInterval: null,
    lastActivityAt: Date.now(),
    lastWakeAt: 0,
    watchdogRecovering: false,
  };
}

function markSocketActivity(state) {
  if (!state) return;
  state.lastActivityAt = Date.now();
}

function getInstanceEntry(instanceId) {
  const registry = getRegistry();
  if (!registry.has(instanceId)) {
    registry.set(instanceId, {
      client: null,
      clientPromise: null,
      state: createInstanceState(),
    });
  }
  return registry.get(instanceId);
}

function assertInstanceId(instanceId) {
  const value = String(instanceId || '').trim();
  if (!value) throw new Error('instanceId is required');
  if (value.includes('/') || value.includes('\\')) {
    throw new Error('Invalid instanceId');
  }
  return value;
}

function getAuthDir(instanceId) {
  return path.join(BAILEYS_AUTH_DIR, instanceId);
}

/**
 * Ensure a directory exists.
 * @param {string} dirPath
 */
async function ensureDir(dirPath) {
  await fsp.mkdir(dirPath, { recursive: true });
}

/**
 * Read webhook config (if any).
 * @returns {Promise<{enabled: boolean, url: string} | null>}
 */
function readWebhookConfig() {
  return db.getWebhook();
}

/**
 * Save webhook config.
 * @param {{enabled: boolean, url: string}} cfg
 */
function writeWebhookConfig(cfg) {
  return db.saveWebhook(cfg);
}

/**
 * Send an event to webhook if enabled.
 * @param {string} event
 * @param {any} payload
 */
async function emitWebhook(event, payload) {
  try {
    const cfg = await readWebhookConfig();
    if (!cfg || !cfg.enabled || !cfg.url) return;
    await fetch(cfg.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event, payload, at: new Date().toISOString() }),
    });
  } catch {
    // Ignore webhook errors to avoid breaking core flows.
  }
}

/**
 * Generate a random string.
 * @param {number} bytes
 */
function randomToken(bytes = 24) {
  return crypto.randomBytes(bytes).toString('hex');
}

function newInstance() {
  return {
    instanceId: `inst_${randomToken(3)}`,
    token: `tok_${randomToken(6)}`,
    createdAt: new Date().toISOString(),
  };
}

/**
 * Get the default (first) instance, creating it on first run.
 * @returns {Promise<{instanceId: string, token: string, createdAt: string}>}
 */
function ensureInstanceConfig() {
  return db.getOrCreateFirstInstance(() => {
    const created = newInstance();
    console.log('[init] Generated new instance credentials in ./data/app.db');
    console.log('[init] instanceId:', created.instanceId);
    console.log('[init] token: (hidden)');
    return created;
  });
}

/**
 * Create a new instanceId + token (multi-instance).
 * @returns {Promise<{instanceId: string, token: string, createdAt: string}>}
 */
function createInstanceConfig() {
  return db.addInstance(newInstance());
}

function listInstanceConfigs() {
  return db.listInstances();
}

/**
 * Delete an instance from storage and memory.
 * @param {string} instanceId
 */
async function deleteInstanceConfig(instanceId) {
  const normalizedId = assertInstanceId(instanceId);
  await db.deleteInstance(normalizedId);
  getRegistry().delete(normalizedId);
}

/**
 * Constant-time comparison for secrets.
 * @param {string} a
 * @param {string} b
 */
function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const aBuf = Buffer.from(a);
  const bBuf = Buffer.from(b);
  if (aBuf.length !== bBuf.length) return false;
  return crypto.timingSafeEqual(aBuf, bBuf);
}

/**
 * Validate instanceId + token.
 * @param {{instanceId?: string, token?: string}} param0
 * @returns {Promise<boolean>}
 */
async function validateCredentials({ instanceId, token }) {
  const creds = await db.getInstance(instanceId);
  if (!creds) return false;
  return safeEqual(instanceId || '', creds.instanceId) && safeEqual(token || '', creds.token);
}

/**
 * Normalize a phone number to WhatsApp chat id.
 *
 * Accepts inputs like:
 * - "15551234567"
 * - "+15551234567"
 * - "1 (555) 123-4567"
 *
 * @param {string} number
 * @returns {string} chatId like "15551234567@s.whatsapp.net"
 */
const WA_DEFAULT_COUNTRY_CODE = String(process.env.WA_DEFAULT_COUNTRY_CODE || '').replace(/\D/g, '');

function normalizeToChatId(number) {
  // Some chats only have WhatsApp's private ID, not a phone number.
  if (/^\d+@lid$/.test(String(number))) return String(number);
  let digits = String(number || '').replace(/\D/g, '');
  if (!digits) throw new Error('Invalid number (no digits found)');
  if (WA_DEFAULT_COUNTRY_CODE && digits.length === 10 && !digits.startsWith(WA_DEFAULT_COUNTRY_CODE)) {
    digits = `${WA_DEFAULT_COUNTRY_CODE}${digits}`;
  }
  return `${digits}@s.whatsapp.net`;
}

/**
 * Wait a small amount between sends (simple anti-spam safeguard).
 */
async function enforceSendThrottle(state) {
  const now = Date.now();
  const waitMs = Math.max(0, MIN_SEND_INTERVAL_MS - (now - state.lastSendAt));
  if (waitMs > 0) {
    await new Promise((r) => setTimeout(r, waitMs));
  }
  state.lastSendAt = Date.now();
}

/**
 * Sync in-memory state with the live Baileys socket (if available).
 * @param {any} socket
 */
function syncStateFromSocket(state, socket) {
  if (!socket) return;
  if (socket.user) {
    state.isReady = true;
    state.isAuthenticated = true;
  }
}

/**
 * Decide whether to send media as a document.
 * - PDFs and unknown types default to document.
 * - Images/videos/audio default to inline.
 * @param {string | undefined} mimetype
 * @param {string | undefined} filename
 */
function shouldSendAsDocument(mimetype, filename) {
  const name = (filename || '').toLowerCase();
  if (name.endsWith('.pdf')) return true;
  if (!mimetype) return true;
  if (mimetype.startsWith('image/')) return false;
  if (mimetype.startsWith('video/')) return false;
  if (mimetype.startsWith('audio/')) return false;
  return true;
}

function normalizeButtons(buttons) {
  if (!Array.isArray(buttons)) return [];
  return buttons
    .map((btn, idx) => {
      if (!btn) return null;
      if (typeof btn === 'string') {
        return {
          buttonId: `btn_${idx + 1}`,
          buttonText: { displayText: btn },
          type: 1,
        };
      }
      const id = btn.buttonId || btn.id || `btn_${idx + 1}`;
      const text = btn?.buttonText?.displayText || btn.text || btn.label;
      if (!text) return null;
      return {
        buttonId: String(id),
        buttonText: { displayText: String(text) },
        type: 1,
      };
    })
    .filter(Boolean)
    .slice(0, 3);
}

function normalizeButtonsForFallback(buttons) {
  if (!Array.isArray(buttons)) return [];
  return buttons
    .map((btn) => {
      if (!btn) return null;
      if (typeof btn === 'string') {
        return { text: btn, url: null };
      }
      const text = btn?.buttonText?.displayText || btn.text || btn.label;
      if (!text) return null;
      const url = btn.url || btn.link || btn.href || null;
      return { text: String(text), url: url ? String(url) : null };
    })
    .filter(Boolean)
    .slice(0, 3);
}

function buildButtonsFallbackText(message, buttons) {
  const base = message || '';
  const lines = buttons.map((btn, idx) => {
    if (btn.url) return `${idx + 1}) ${btn.text} - ${btn.url}`;
    return `${idx + 1}) ${btn.text}`;
  });
  return [base, '', 'Options:', ...lines].join('\n').trim();
}

function buildInteractiveFallbackText(message, interactiveButtons) {
  if (!interactiveButtons || !Array.isArray(interactiveButtons.interactiveButtons)) return '';
  const base = message || '';
  const lines = interactiveButtons.interactiveButtons.map((btn, idx) => {
    let params = btn?.buttonParamsJson;
    if (typeof params === 'string') {
      try {
        params = JSON.parse(params);
      } catch {
        params = {};
      }
    }
    const text = params?.display_text || params?.text || params?.label || `Option ${idx + 1}`;
    const url = params?.url || params?.link || null;
    return url ? `${idx + 1}) ${text} - ${url}` : `${idx + 1}) ${text}`;
  });
  return [base, '', 'Options:', ...lines].join('\n').trim();
}

function resolveStoredMessage(stored) {
  if (!stored || typeof stored !== 'object') return stored || null;
  if (stored.__full) {
    // If fallback text is available and preferred, return as a valid protobuf conversation message
    if (stored.__fallbackText && PREFER_FALLBACK_TEXT) {
      return { conversation: String(stored.__fallbackText) };
    }
    return stored.__full;
  }
  return stored;
}

function isUnavailablePlaceholderText(value) {
  if (typeof value !== 'string') return false;
  return /message\s+not\s+available/i.test(value.trim());
}

function toRetrySafeMessage(payload) {
  const resolved = resolveStoredMessage(payload);
  if (!resolved) return null;
  if (typeof resolved !== 'object') return resolved;

  const content = unwrapMessageContent(resolved) || resolved;
  if (!content || typeof content !== 'object') return null;

  const plainText =
    (typeof content.conversation === 'string' && content.conversation) ||
    (typeof content.text === 'string' && content.text) ||
    '';

  // Never replay placeholder text as a real message.
  if (isUnavailablePlaceholderText(plainText)) {
    return null;
  }

  // If already a valid proto.IMessage with standard protobuf fields, return it directly.
  // These encode cleanly in proto.Message.encode without being dropped.
  if (
    content.conversation ||
    content.extendedTextMessage ||
    content.documentMessage ||
    content.documentWithCaptionMessage ||
    content.imageMessage ||
    content.videoMessage ||
    content.audioMessage ||
    content.stickerMessage ||
    content.contactMessage ||
    content.contactsArrayMessage ||
    content.locationMessage ||
    content.liveLocationMessage ||
    content.interactiveMessage ||
    content.templateMessage ||
    content.viewOnceMessage ||
    content.viewOnceMessageV2
  ) {
    return content;
  }

  if (Array.isArray(content.buttons) && content.buttons.length > 0) {
    const fallbackText = buildButtonsFallbackText(
      plainText,
      normalizeButtonsForFallback(content.buttons)
    );
    return fallbackText ? { conversation: fallbackText } : null;
  }

  if (Array.isArray(content.interactiveButtons) && content.interactiveButtons.length > 0) {
    const fallbackText = buildInteractiveFallbackText(plainText, {
      interactiveButtons: content.interactiveButtons,
    });
    return fallbackText ? { conversation: fallbackText } : null;
  }

  // Legacy fallback: convert plain { text: "..." } to valid proto { conversation: "..." }
  // proto.Message.encode requires 'conversation' or 'extendedTextMessage' - 'text' encodes to 0 bytes!
  if (typeof content.text === 'string' && content.text.trim()) {
    return { conversation: content.text.trim() };
  }

  // Legacy fallback: convert input { document: ... } to valid conversation text
  if (content.document) {
    const text = content.caption || (content.fileName ? `Document: ${content.fileName}` : 'Document attached');
    return { conversation: text };
  }

  // Legacy fallback: convert input { image: ... } to valid conversation text
  if (content.image) {
    return { conversation: content.caption || 'Image attached' };
  }

  return content;
}

function unwrapMessageContent(message) {
  let current = message || null;
  if (!current) return null;
  if (current.ephemeralMessage?.message) current = current.ephemeralMessage.message;
  if (current.viewOnceMessage?.message) current = current.viewOnceMessage.message;
  if (current.viewOnceMessageV2?.message) current = current.viewOnceMessageV2.message;
  if (current.documentWithCaptionMessage?.message) current = current.documentWithCaptionMessage.message;
  return current || null;
}

async function sendPresenceHeartbeat({ instanceId, socket, state }) {
  if (!socket?.sendPresenceUpdate) return;
  try {
    await socket.sendPresenceUpdate('available');
    markSocketActivity(state);
    state.lastPresenceHeartbeatAt = new Date().toISOString();
  } catch (err) {
    console.warn('[whatsapp] Presence heartbeat failed for', instanceId, ':', err.message);
  }
}

function startPresenceHeartbeat({ instanceId, socket, state }) {
  if (!WA_PRESENCE_HEARTBEAT_ENABLED) return;
  if (state.presenceHeartbeatInterval) return;

  state.presenceHeartbeatInterval = setInterval(() => {
    sendPresenceHeartbeat({ instanceId, socket, state }).catch(() => {
      // handled inside
    });
  }, WA_PRESENCE_HEARTBEAT_INTERVAL_MS);

  sendPresenceHeartbeat({ instanceId, socket, state }).catch(() => {
    // handled inside
  });
}

function startAlwaysOnWatchdog({ instanceId, socket, state }) {
  if (!WA_ALWAYS_ON_ENABLED) return;
  if (state.watchdogInterval) return;

  state.watchdogInterval = setInterval(() => {
    (async () => {
      if (!state.isReady) return;
      if (state.reconnectTimer || state.initInProgress || state.watchdogRecovering) return;

      const now = Date.now();
      if (!state.lastWakeAt || now - state.lastWakeAt >= WA_WAKE_PRESENCE_INTERVAL_MS) {
        await sendPresenceHeartbeat({ instanceId, socket, state });
        state.lastWakeAt = now;
      }

      const isWsOpen = Boolean(socket?.ws?.isOpen || (socket?.ws?.socket && socket.ws.socket.readyState === 1));
      const staleForMs = now - Number(state.lastActivityAt || 0);
      const isStale = staleForMs >= WA_STALE_RECONNECT_MS;
      if (isWsOpen && !isStale) return;

      state.watchdogRecovering = true;
      console.warn(
        '[whatsapp] Watchdog reconnect for',
        instanceId,
        '| wsOpen=',
        isWsOpen,
        '| staleMs=',
        staleForMs
      );

      try {
        await resetWhatsAppClient({ instanceId, deleteSession: false });
        await getWhatsAppClient(instanceId);
      } finally {
        state.watchdogRecovering = false;
      }
    })().catch((err) => {
      console.warn('[whatsapp] Watchdog tick failed for', instanceId, ':', err?.message || String(err));
    });
  }, WA_WATCHDOG_INTERVAL_MS);
}

// Baileys protocol version cache — avoids an HTTP fetch to WA servers on every reconnect.
let _baileysVersionCache = null;
let _baileysVersionCachedAt = 0;
const BAILEYS_VERSION_CACHE_MS = 24 * 60 * 60 * 1000; // 24 hours
const BAILEYS_FALLBACK_CACHE_MS = 5 * 60 * 1000; // 5 minutes when live WA Web fetch fails

function invalidateBaileysVersionCache() {
  _baileysVersionCache = null;
  _baileysVersionCachedAt = 0;
}

async function getOrFetchBaileysVersion({ fetchLatestWaWebVersion, fetchLatestBaileysVersion }) {
  if (_baileysVersionCache && (Date.now() - _baileysVersionCachedAt) < BAILEYS_VERSION_CACHE_MS) {
    return _baileysVersionCache;
  }

  // Prefer live WA Web client_revision from web.whatsapp.com/sw.js because the static
  // Baileys GitHub JSON can lag behind and trigger 405 Connection Failure on registration.
  if (typeof fetchLatestWaWebVersion === 'function') {
    try {
      const waWeb = await fetchLatestWaWebVersion({ timeout: 10000 });
      if (waWeb?.isLatest && Array.isArray(waWeb?.version)) {
        _baileysVersionCache = waWeb.version;
        _baileysVersionCachedAt = Date.now();
        return waWeb.version;
      }
    } catch {
      // Fall back to fetchLatestBaileysVersion below
    }
  }

  const fallback = await fetchLatestBaileysVersion({ timeout: 10000 });
  _baileysVersionCache = fallback.version;
  // Use a shorter cache window for fallback versions so we recover quickly once WA Web is reachable.
  _baileysVersionCachedAt = Date.now() - (BAILEYS_VERSION_CACHE_MS - BAILEYS_FALLBACK_CACHE_MS);
  return fallback.version;
}

/**
 * Get (and initialize) the WhatsApp client for a specific instanceId.
 *
 * @param {string} instanceId
 * @returns {Promise<any>}
 */
async function getWhatsAppClient(instanceId) {
  const normalizedId = assertInstanceId(instanceId);
  const entry = getInstanceEntry(normalizedId);
  if (entry.clientPromise) return entry.clientPromise;

  entry.clientPromise = (async () => {
    await ensureDir(SESSIONS_DIR);
    await ensureDir(BAILEYS_AUTH_DIR);
    await ensureDir(getAuthDir(normalizedId));

    const state = entry.state;
    state.initInProgress = true;
    state.lastInitAt = new Date().toISOString();
    state.lastInitError = null;

    try {
      const {
        makeWASocket,
        useMultiFileAuthState,
        fetchLatestBaileysVersion,
        fetchLatestWaWebVersion,
        DisconnectReason,
        Browsers,
      } = await getBaileys();

      const authDir = getAuthDir(normalizedId);
      const { state: authState, saveCreds } = await useMultiFileAuthState(authDir);
      const version = await getOrFetchBaileysVersion({
        fetchLatestWaWebVersion,
        fetchLatestBaileysVersion,
      });

      const socket = makeWASocket({
        version,
        auth: authState,
        browser: Browsers.ubuntu('Chrome'),
        receivedPendingNotifications: true,
        retryRequestDelayMs: WA_RETRY_REQUEST_DELAY_MS,
        connectTimeoutMs: WA_CONNECT_TIMEOUT_MS,
        defaultQueryTimeoutMs: WA_DEFAULT_QUERY_TIMEOUT_MS,
        keepAliveIntervalMs: WA_KEEPALIVE_INTERVAL_MS,
        maxMsgRetryCount: WA_MAX_MSG_RETRY_COUNT,
        fireInitQueries: false, // Prevents "unexpected error in 'init queries'" (Timed Out on fetchProps)
        // Fix "Waiting for this message" - enable message retry and history sync
        // syncFullHistory disabled — reduces CPU/network spike on every reconnect.
        // The getMessage callback already handles retry-decryption via the saved messages.
        syncFullHistory: false,
        shouldIgnoreJid: jid => jid === 'status@broadcast',
        getMessage: async (key) => {
          const cached = getCachedMessage({
            instanceId: normalizedId,
            remoteJid: key.remoteJid,
            messageId: key.id,
          });
          if (cached) {
            const safeCached = toRetrySafeMessage(cached);
            if (safeCached) return safeCached;
          }

          // Retrieve stored message for retry/decryption from disk
          const message = await getMessageByKey({
            instanceId: normalizedId,
            remoteJid: key.remoteJid,
            messageId: key.id,
          });
          
          const safeMessage = toRetrySafeMessage(message);
          if (safeMessage) {
            if (isDev) console.log('[whatsapp] Retrieved saved message for decryption:', key.id);
            return safeMessage;
          }

          // No fallback payload found.
          // Returning null avoids sending synthetic "Message not available" content.
          if (isDev) console.log('[whatsapp] No saved message for:', key.id);
          return null;
        },
      });

      if (socket.ws) {
        const attachWsErrorHandler = () => {
          try {
            if (socket.ws?.on && socket.ws.listenerCount && socket.ws.listenerCount('error') === 0) {
              socket.ws.on('error', (err) => {
                console.warn('[whatsapp] WebSocketClient error for', normalizedId, ':', err?.message || String(err));
              });
            }
            if (socket.ws?.socket?.on && socket.ws.socket.listenerCount && socket.ws.socket.listenerCount('error') === 0) {
              socket.ws.socket.on('error', (err) => {
                console.warn('[whatsapp] Raw ws socket error for', normalizedId, ':', err?.message || String(err));
              });
            }
          } catch {}
        };
        attachWsErrorHandler();

        // Preserve error listener even if Baileys internally invokes removeAllListeners
        const origRemoveAllListeners = socket.ws.removeAllListeners?.bind(socket.ws);
        if (origRemoveAllListeners) {
          socket.ws.removeAllListeners = function (event) {
            origRemoveAllListeners(event);
            if (!event || event === 'error') {
              attachWsErrorHandler();
            }
            return this;
          };
        }
      }

      socket.ev.on('creds.update', (...args) => {
        markSocketActivity(state);
        saveCreds(...args);
      });

      socket.ev.on('connection.update', (update) => {
        markSocketActivity(state);
        emitWebhook('connection.update', { instanceId: normalizedId, update });
        if (update.qr) {
          state.lastQr = update.qr;
          state.lastQrAt = new Date().toISOString();
          state.isReady = false;
          state.isAuthenticated = false;
          console.log('[whatsapp] QR generated for', normalizedId);
        }

        if (update.connection === 'open') {
          state.isReady = true;
          state.isAuthenticated = true;
          state.lastQr = null;
          state.lastAuthFailure = null;
          clearReconnectTimer(state);
          state.reconnectAttempts = 0;
          console.log('[whatsapp] Client is ready for', normalizedId);
          startPresenceHeartbeat({ instanceId: normalizedId, socket, state });
          startAlwaysOnWatchdog({ instanceId: normalizedId, socket, state });
        }

        if (update.connection === 'close') {
          state.isReady = false;
          state.isAuthenticated = false;
          const statusCode = update?.lastDisconnect?.error?.output?.statusCode;
          const errorMessage = update?.lastDisconnect?.error?.message;
          state.lastDisconnect = {
            at: new Date().toISOString(),
            reason: String(statusCode || 'unknown'),
            message: errorMessage ? String(errorMessage) : undefined,
          };

          if (statusCode === 405) {
            // 405 Connection Failure is commonly caused by an outdated WA Web client version.
            invalidateBaileysVersionCache();
          }

          if (statusCode === DisconnectReason.loggedOut) {
            state.lastAuthFailure = { at: new Date().toISOString(), message: 'Logged out' };
            console.log('[whatsapp] Logged out for', normalizedId, '. Scan QR again.');
          } else {
            if (state.reconnectTimer) {
              console.log('[whatsapp] Disconnected for', normalizedId, '. Reconnect already scheduled.');
              return;
            }

            // Guard: stop reconnecting unauthenticated instances after too many attempts.
            // This prevents a runaway reconnect storm when QR was never scanned.
            // The instance will resume reconnecting once the user triggers a QR scan.
            if (!state.isAuthenticated && state.reconnectAttempts >= MAX_UNAUTHENTICATED_RECONNECTS) {
              console.warn(
                '[whatsapp] Stopping reconnect for', normalizedId,
                '— QR was never scanned after', state.reconnectAttempts, 'attempts.',
                'Call getLoginInfo() or restart the instance to resume.'
              );
              state.lastInitError = {
                at: new Date().toISOString(),
                message: `Reconnect paused: QR not scanned after ${state.reconnectAttempts} attempts. Scan QR to resume.`,
              };
              return;
            }

            const delayMs = getReconnectDelayMs(state.reconnectAttempts++);
            console.log('[whatsapp] Disconnected for', normalizedId, '. Reconnecting in', delayMs, 'ms...');
            state.reconnectTimer = setTimeout(() => {
              state.reconnectTimer = null;
              // Preserve reconnectAttempts across resets so exponential backoff
              // actually grows instead of restarting from 0 every cycle.
              const savedAttempts = state.reconnectAttempts;
              resetWhatsAppClient({ instanceId: normalizedId, deleteSession: false })
                .then(() => {
                  // Restore attempt counter after reset clears it.
                  const entry = getInstanceEntry(normalizedId);
                  entry.state.reconnectAttempts = savedAttempts;
                  return getWhatsAppClient(normalizedId);
                })
                .catch((err) => {
                  const entry = getInstanceEntry(normalizedId);
                  entry.state.reconnectAttempts = savedAttempts;
                  entry.state.lastInitError = {
                    at: new Date().toISOString(),
                    message: err?.message || String(err),
                  };
                });
            }, delayMs);
          }
        }
      });

      socket.ev.on('messages.upsert', async (m) => {
        markSocketActivity(state);
        emitWebhook('messages.upsert', { instanceId: normalizedId, data: m });
        require('./automation')
          .handleIncoming(normalizedId, m)
          .catch((err) => console.error('[automation] Incoming message error:', err.message));
        
        // Save messages to disk for later retrieval (fixes "Waiting for this message")
        if (m.messages && Array.isArray(m.messages)) {
          for (const msg of m.messages) {
            if (msg.key && msg.key.id && msg.key.remoteJid) {
              try {
                const content = unwrapMessageContent(msg.message) || msg.message || null;
                if (!content) continue;
                let fallbackText = '';
                if (content.buttons && Array.isArray(content.buttons)) {
                  fallbackText = buildButtonsFallbackText(content.text || '', normalizeButtonsForFallback(content.buttons));
                }
                if (!fallbackText && content.interactiveButtons) {
                  fallbackText = buildInteractiveFallbackText(content.text || '', {
                    interactiveButtons: content.interactiveButtons,
                  });
                }
                const storedPayload = fallbackText ? { __full: content, __fallbackText: fallbackText } : content;
                saveMessageBg({
                  instanceId: normalizedId,
                  remoteJid: msg.key.remoteJid,
                  messageId: msg.key.id,
                  fromMe: msg.key.fromMe || false,
                  messageJson: JSON.stringify(storedPayload),
                });
                cacheMessage({
                  instanceId: normalizedId,
                  remoteJid: msg.key.remoteJid,
                  messageId: msg.key.id,
                  message: content,
                });
              } catch (err) {
                console.error('[whatsapp] Error saving message:', err.message);
              }
            }
          }
        }
      });

      console.log('[whatsapp] Initializing Baileys socket for', normalizedId);
      entry.client = socket;

      // Start periodic cleanup of old messages (once per day)
      // This prevents the messages folder from growing indefinitely
      if (!state.cleanupInterval) {
        state.cleanupInterval = setInterval(() => {
          cleanupOldMessages(7).catch(err => {
            console.error('[whatsapp] Cleanup error:', err.message);
          });
        }, 24 * 60 * 60 * 1000); // Run once per day
        
        // Run cleanup immediately on first initialization
        cleanupOldMessages(7).catch(err => {
          console.error('[whatsapp] Initial cleanup error:', err.message);
        });
      }

      startAlwaysOnWatchdog({ instanceId: normalizedId, socket, state });

      return socket;
    } catch (err) {
      state.lastInitError = {
        at: new Date().toISOString(),
        message: err?.message || String(err),
      };
      console.log('[whatsapp] Initialization error for', normalizedId, ':', err);
      throw err;
    } finally {
      state.initInProgress = false;
    }
  })();

  return entry.clientPromise;
}

/**
 * Wait for the socket to be ready (with timeout).
 * @param {number} timeoutMs
 */
async function waitForReady(instanceId, timeoutMs = 15000) {
  const socket = await getWhatsAppClient(instanceId);
  const state = getInstanceEntry(assertInstanceId(instanceId)).state;
  syncStateFromSocket(state, socket);
  if (state.isReady) return;

  // Event-driven wait — eliminates the 500 ms busy-poll loop that hammers the
  // event loop when multiple sends are queued during a reconnect.
  await new Promise((resolve, reject) => {
    const deadline = setTimeout(() => {
      cleanup();
      reject(new Error('WhatsApp client not ready yet. Try again after QR scan.'));
    }, timeoutMs);

    function onUpdate(update) {
      if (update.connection === 'open') {
        cleanup();
        resolve();
      }
    }

    function cleanup() {
      clearTimeout(deadline);
      try { socket.ev.off('connection.update', onUpdate); } catch { /* ignore */ }
    }

    try {
      socket.ev.on('connection.update', onUpdate);
    } catch {
      cleanup();
      reject(new Error('WhatsApp client not ready yet. Try again after QR scan.'));
    }
  });
}

/**
 * Returns login state for the API.
 *
 * @returns {Promise<{ready: boolean, authenticated: boolean, qrRequired: boolean, qr: string|null, qrAt: string|null, lastAuthFailure: any, lastDisconnect: any}>}
 */
async function getLoginInfo(instanceId) {
  const normalizedId = assertInstanceId(instanceId);
  const entry = getInstanceEntry(normalizedId);
  const state = entry.state;

  // If reconnect was paused due to too many unauthenticated attempts,
  // reset the dead socket/counter so the user can get a fresh QR and try again.
  if (!state.isAuthenticated && !state.reconnectTimer && !state.initInProgress) {
    const wasPaused = state.reconnectAttempts >= MAX_UNAUTHENTICATED_RECONNECTS;
    if (wasPaused) {
      console.log('[whatsapp] Resuming paused reconnect for', normalizedId, '(getLoginInfo called)');
      await resetWhatsAppClient({ instanceId: normalizedId, deleteSession: false });
    }
  }

  // Ensure client starts (generates QR if needed).
  const socket = await getWhatsAppClient(normalizedId);
  syncStateFromSocket(state, socket);

  return {
    ready: state.isReady,
    authenticated: state.isAuthenticated,
    qrRequired: Boolean(state.lastQr) && !state.isReady,
    qr: state.lastQr,
    qrAt: state.lastQrAt,
    initInProgress: state.initInProgress,
    initStartedAt: state.lastInitAt,
    lastInitError: state.lastInitError,
    lastAuthFailure: state.lastAuthFailure,
    lastDisconnect: state.lastDisconnect,
  };
}

/**
 * Get logged-in account info (sender identity).
 *
 * @returns {Promise<{wid?: any, pushname?: string} | null>}
 */
async function getClientInfo(instanceId) {
  const normalizedId = assertInstanceId(instanceId);
  const socket = await getWhatsAppClient(normalizedId);
  const state = getInstanceEntry(normalizedId).state;
  if (!state.isReady) return null;
  return socket.user || null;
}

/**
 * Fetch group list from Baileys.
 * @returns {Promise<any[]>}
 */
async function getGroups(instanceId) {
  const socket = await getWhatsAppClient(instanceId);
  await waitForReady(instanceId, 15000);
  const groups = await socket.groupFetchAllParticipating();
  return Object.values(groups || {});
}

/**
 * Reset the WhatsApp client and (optionally) remove auth files.
 * Useful when QR isn't showing or auth is stuck.
 *
 * @param {{ deleteSession?: boolean }} options
 */
async function resetWhatsAppClient({ instanceId, deleteSession = false } = {}) {
  const normalizedId = assertInstanceId(instanceId);
  const entry = getInstanceEntry(normalizedId);
  const state = entry.state;
  const client = entry.client;

  clearReconnectTimer(state);
  
  // Clear cleanup interval
  if (state.cleanupInterval) {
    clearInterval(state.cleanupInterval);
    state.cleanupInterval = null;
  }

  if (state.presenceHeartbeatInterval) {
    clearInterval(state.presenceHeartbeatInterval);
    state.presenceHeartbeatInterval = null;
  }

  if (state.watchdogInterval) {
    clearInterval(state.watchdogInterval);
    state.watchdogInterval = null;
  }

  entry.client = null;
  entry.clientPromise = null;

  state.lastQr = null;
  state.lastQrAt = null;
  state.isReady = false;
  state.isAuthenticated = false;
  state.lastAuthFailure = null;
  state.lastDisconnect = null;
  state.lastInitError = null;
  state.lastInitAt = null;
  state.initInProgress = false;
  state.reconnectAttempts = 0;
  state.lastSendAt = 0;
  state.lastActivityAt = Date.now();
  state.lastWakeAt = 0;
  state.watchdogRecovering = false;

  if (client) {
    try {
      if (client.ev?.removeAllListeners) client.ev.removeAllListeners();
    } catch {
      // ignore
    }
    try {
      if (client.ws?.on) client.ws.on('error', () => {});
      if (client.ws?.socket?.on) client.ws.socket.on('error', () => {});
    } catch {}
    try {
      if (client.end) client.end(undefined);
      else if (client.ws?.close) client.ws.close();
    } catch {
      // ignore close errors
    }
    try {
      if (client.ws?.on) client.ws.on('error', () => {});
    } catch {}
  }

  if (deleteSession) {
    try {
      await fsp.rm(getAuthDir(normalizedId), { recursive: true, force: true });
      console.log('[whatsapp] Baileys auth folder removed for', normalizedId);
    } catch {
      // ignore delete errors
    }
  }
}

/**
 * Send native-flow interactive buttons via Baileys relayMessage.
 */
async function sendInteractiveButtonsViaRelay(sock, jid, {
  text,
  caption,
  title,
  subtitle,
  footer,
  interactiveButtons,
  mediaPayload,
  isMedia = false,
}) {
  const {
    proto,
    generateWAMessageFromContent,
    generateMessageIDV2,
    prepareWAMessageMedia,
  } = await getBaileys();

  const interactiveMessage = {
    body: { text: isMedia ? (caption || '') : (text || '') },
    nativeFlowMessage: proto.Message.InteractiveMessage.NativeFlowMessage.fromObject({
      buttons: interactiveButtons,
    }),
  };

  if (footer) {
    interactiveMessage.footer = { text: footer };
  }

  let headerMedia = {};
  if (isMedia && mediaPayload) {
    headerMedia = await prepareWAMessageMedia(mediaPayload, { upload: sock.waUploadToServer });
  }

  if (title || subtitle || isMedia) {
    interactiveMessage.header = {
      title: title || '',
      subtitle: subtitle || undefined,
      hasMediaAttachment: Boolean(isMedia),
      ...headerMedia,
    };
  }

  const userJid = sock.user?.id || sock.authState?.creds?.me?.id;
  const fullMsg = generateWAMessageFromContent(
    jid,
    {
      viewOnceMessage: {
        message: {
          interactiveMessage,
        },
      },
    },
    {
      userJid,
      messageId: generateMessageIDV2(userJid),
    }
  );

  await sock.relayMessage(jid, fullMsg.message, {
    messageId: fullMsg.key.id,
    additionalNodes: [
      {
        tag: 'biz',
        attrs: {},
        content: [
          {
            tag: 'interactive',
            attrs: { type: 'native_flow', v: '1' },
            content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }],
          },
        ],
      },
    ],
  });

  return fullMsg;
}

/**
 * Send interactive buttons with automatic text fallback if WhatsApp rejects native_flow.
 */
async function sendInteractiveWithFallback({
  instanceId,
  socket,
  jid,
  text,
  title,
  subtitle,
  footer,
  preparedInteractiveButtons,
  buttonsFallback = true,
}) {
  const fallbackText = buildInteractiveFallbackText(text || '', {
    interactiveButtons: preparedInteractiveButtons.map((btn) => ({
      buttonParamsJson: btn.buttonParamsJson,
    })),
  });

  try {
    const result = await attemptSend(
      (sock) =>
        sendInteractiveButtonsViaRelay(sock || socket, jid, {
          text: text || '',
          title,
          subtitle,
          footer,
          interactiveButtons: preparedInteractiveButtons,
        }),
      instanceId
    );
    return { result, fallbackText, usedFallback: false };
  } catch (err) {
    if (!buttonsFallback || !fallbackText) {
      throw err;
    }
    console.warn('[sendInteractive] Interactive send failed, falling back to text:', err?.message || String(err));
    const result = await attemptSend(
      (sock) => (sock || socket).sendMessage(jid, { text: fallbackText }),
      instanceId
    );
    return { result, fallbackText, usedFallback: true };
  }
}

/**
 * Send a WhatsApp message.
 *
 * @param {{instanceId: string, number: string, message: string, filePath?: string, mimetype?: string, filename?: string, buttons?: any[], interactiveButtons?: any, buttonsText?: string, footer?: string, buttonsFallback?: boolean}} args
 * @returns {Promise<{chatId: string, messageId: string | null, secondaryMessageId?: string | null}>}
 */
async function sendMessage({ instanceId, number, message, filePath, mimetype, filename, buttons, interactiveButtons, buttonsText, footer, buttonsFallback = true }) {
  const socket = await getWhatsAppClient(instanceId);
  await waitForReady(instanceId, 15000);
  const state = getInstanceEntry(assertInstanceId(instanceId)).state;

  await enforceSendThrottle(state);

  const chatId = normalizeToChatId(number);

  const hasInteractiveButtons = !!(
    interactiveButtons &&
    Array.isArray(interactiveButtons.interactiveButtons) &&
    interactiveButtons.interactiveButtons.length > 0
  );

  const preparedInteractiveButtons = hasInteractiveButtons
    ? interactiveButtons.interactiveButtons.map((btn) => {
        let buttonParamsJson = btn?.buttonParamsJson;
        if (buttonParamsJson && typeof buttonParamsJson !== 'string') {
          buttonParamsJson = JSON.stringify(buttonParamsJson);
        }
        return {
          name: btn?.name,
          buttonParamsJson: buttonParamsJson || '{}',
        };
      })
    : [];

  if (filePath) {
    const sendAsDocument = shouldSendAsDocument(mimetype, filename);
    const isImage = !!(!sendAsDocument && mimetype?.startsWith('image/'));
    const isVideo = !!(!sendAsDocument && mimetype?.startsWith('video/'));

    let effectiveFileName = filename || 'file';
    const isPdf = !!(mimetype?.includes('pdf') || effectiveFileName.toLowerCase().endsWith('.pdf'));
    if (isPdf && !effectiveFileName.toLowerCase().endsWith('.pdf')) {
      effectiveFileName = `${effectiveFileName}.pdf`;
    }

    let content = null;
    if (isImage) {
      content = { image: { url: filePath }, caption: message || undefined };
    } else if (isVideo) {
      content = { video: { url: filePath }, caption: message || undefined };
    } else if (!sendAsDocument && mimetype?.startsWith('audio/')) {
      content = { audio: { url: filePath }, mimetype };
    } else {
      content = {
        document: { url: filePath },
        mimetype: isPdf ? 'application/pdf' : (mimetype || 'application/octet-stream'),
        fileName: effectiveFileName,
        caption: message || undefined,
      };
    }

    if (hasInteractiveButtons) {
      try {
        let mediaPayload = {};
        if (isImage) {
          mediaPayload = { image: { url: filePath } };
        } else if (isVideo) {
          mediaPayload = { video: { url: filePath } };
        } else {
          mediaPayload = {
            document: { url: filePath },
            mimetype: isPdf ? 'application/pdf' : (mimetype || 'application/octet-stream'),
            fileName: effectiveFileName,
          };
        }

        const result = await attemptSend(
          (sock) =>
            sendInteractiveButtonsViaRelay(sock || socket, chatId, {
              caption: message || buttonsText || '',
              title: interactiveButtons.title || undefined,
              subtitle: interactiveButtons.subtitle || undefined,
              footer: interactiveButtons.footer || footer || undefined,
              interactiveButtons: preparedInteractiveButtons,
              mediaPayload,
              isMedia: true,
            }),
          instanceId
        );
        console.log('[sendMessage] ✓ SUCCESS (interactive with media):', chatId, '| msgId:', result?.key?.id);
        const fallbackText = buildInteractiveFallbackText(message || buttonsText || '', {
          interactiveButtons: preparedInteractiveButtons.map((btn) => ({
            buttonParamsJson: btn.buttonParamsJson,
          })),
        });
        const protoMsg = result?.message || { conversation: message || buttonsText || '' };
        const storedPayload = fallbackText
          ? { __full: protoMsg, __fallbackText: fallbackText }
          : protoMsg;
        cacheMessage({
          instanceId,
          remoteJid: chatId,
          messageId: result?.key?.id || '',
          message: protoMsg,
        });
        saveMessageBg({
          instanceId,
          remoteJid: chatId,
          messageId: result?.key?.id || '',
          fromMe: true,
          messageJson: JSON.stringify(storedPayload),
        });
        emitWebhook('message.sent', { instanceId, chatId, message, messageId: result?.key?.id || null });
        return { chatId, messageId: result?.key?.id || null, secondaryMessageId: null };
      } catch (err) {
        console.warn('[sendMessage] interactive-with-media failed, falling back to separate sends:', err.message);
      }
    }

    const mediaResult = await attemptSend((sock) => (sock || socket).sendMessage(chatId, content), instanceId);
    console.log('[send] Media message sent to', chatId, 'asDocument=', sendAsDocument);
    const mediaProtoMsg = mediaResult?.message || (content.caption ? { conversation: content.caption } : content);
    cacheMessage({
      instanceId,
      remoteJid: chatId,
      messageId: mediaResult?.key?.id || '',
      message: mediaProtoMsg,
    });
    saveMessageBg({
      instanceId,
      remoteJid: chatId,
      messageId: mediaResult?.key?.id || '',
      fromMe: true,
      messageJson: JSON.stringify(mediaProtoMsg),
    });

    if (hasInteractiveButtons) {
      console.log('[sendMessage] ========== SENDING INTERACTIVE BUTTONS (AFTER MEDIA) =========');
      console.log('[sendMessage] TO:', chatId);
      console.log('[sendMessage] BUTTON COUNT:', interactiveButtons.interactiveButtons.length);

      const { result: interactiveResult, fallbackText } = await sendInteractiveWithFallback({
        instanceId,
        socket,
        jid: chatId,
        text: buttonsText || ' ',
        title: interactiveButtons.title || undefined,
        subtitle: interactiveButtons.subtitle || undefined,
        footer: interactiveButtons.footer || footer || undefined,
        preparedInteractiveButtons,
        buttonsFallback,
      });

      console.log('[sendMessage] ✓ SUCCESS (interactive after media):', chatId, '| msgId:', interactiveResult?.key?.id);
      const interactiveProtoMsg = interactiveResult?.message || { conversation: fallbackText || buttonsText || '' };
      const storedPayload = fallbackText ? { __full: interactiveProtoMsg, __fallbackText: fallbackText } : interactiveProtoMsg;
      cacheMessage({
        instanceId,
        remoteJid: chatId,
        messageId: interactiveResult?.key?.id || '',
        message: interactiveProtoMsg,
      });
      saveMessageBg({
        instanceId,
        remoteJid: chatId,
        messageId: interactiveResult?.key?.id || '',
        fromMe: true,
        messageJson: JSON.stringify(storedPayload),
      });
      emitWebhook('message.sent', {
        instanceId,
        chatId,
        message,
        messageId: mediaResult?.key?.id || null,
        secondaryMessageId: interactiveResult?.key?.id || null,
      });
      return {
        chatId,
        messageId: mediaResult?.key?.id || null,
        secondaryMessageId: interactiveResult?.key?.id || null,
      };
    }

    return { chatId, messageId: mediaResult?.key?.id || null };
  }

  // Handle interactive buttons via Baileys relayMessage (with automatic text fallback)
  if (hasInteractiveButtons) {
    console.log('[sendMessage] ========== SENDING INTERACTIVE BUTTONS =========');
    console.log('[sendMessage] TO:', chatId);
    console.log('[sendMessage] BUTTON COUNT:', interactiveButtons.interactiveButtons.length);

    try {
      const { result, fallbackText } = await sendInteractiveWithFallback({
        instanceId,
        socket,
        jid: chatId,
        text: message || '',
        title: interactiveButtons.title || undefined,
        subtitle: interactiveButtons.subtitle || undefined,
        footer: interactiveButtons.footer || footer || undefined,
        preparedInteractiveButtons,
        buttonsFallback,
      });

      console.log('[sendMessage] ✓ SUCCESS (interactive):', chatId, '| msgId:', result?.key?.id);
      const protoMsg = result?.message || { conversation: fallbackText || message || '' };
      const storedPayload = fallbackText ? { __full: protoMsg, __fallbackText: fallbackText } : protoMsg;
      cacheMessage({
        instanceId,
        remoteJid: chatId,
        messageId: result?.key?.id || '',
        message: protoMsg,
      });
      saveMessageBg({
        instanceId,
        remoteJid: chatId,
        messageId: result?.key?.id || '',
        fromMe: true,
        messageJson: JSON.stringify(storedPayload),
      });
      emitWebhook('message.sent', { instanceId, chatId, message, messageId: result?.key?.id || null });
      return { chatId, messageId: result?.key?.id || null };
    } catch (err) {
      console.error('[sendMessage] ✗ FAILED (interactive):', err.message, err.stack);
      throw err;
    }
  }

  const normalizedButtons = normalizeButtons(buttons);
  if (normalizedButtons.length > 0) {
    const fallbackButtons = normalizeButtonsForFallback(buttons);
    const fallbackText = buildButtonsFallbackText(message, fallbackButtons) || message || '';
    const result = await attemptSend((sock) => (sock || socket).sendMessage(chatId, { text: fallbackText }), instanceId);
    console.log('[send] Buttons fallback text sent to', chatId);
    const protoMsg = result?.message || { conversation: fallbackText };
    cacheMessage({
      instanceId,
      remoteJid: chatId,
      messageId: result?.key?.id || '',
      message: protoMsg,
    });
    saveMessageBg({
      instanceId,
      remoteJid: chatId,
      messageId: result?.key?.id || '',
      fromMe: true,
      messageJson: JSON.stringify(protoMsg),
    });

    return { chatId, messageId: result?.key?.id || null };
  }

  const result = await attemptSend(async (sock) => (sock || socket).sendMessage(chatId, { text: message }), instanceId);
  if (isDev) console.log('[sendMessage] TEXT-ONLY message sent to', chatId);
  const protoMsg = result?.message || { conversation: message };
  cacheMessage({
    instanceId,
    remoteJid: chatId,
    messageId: result?.key?.id || '',
    message: protoMsg,
  });
  saveMessageBg({
    instanceId,
    remoteJid: chatId,
    messageId: result?.key?.id || '',
    fromMe: true,
    messageJson: JSON.stringify(protoMsg),
  });
  emitWebhook('message.sent', { instanceId, chatId, message, messageId: result?.key?.id || null });
  return { chatId, messageId: result?.key?.id || null };
}

/**
 * Helper wrapper that attempts a send function and on failure tries to reconnect once.
 * On retry, it provides the freshly connected socket instance to fn.
 * @param {(sock?: any) => Promise<any>} fn
 * @param {string} instanceId
 */
async function attemptSend(fn, instanceId) {
  const execute = async () => {
    const sock = await getWhatsAppClient(instanceId);
    return await fn(sock);
  };
  try {
    return await execute();
  } catch (err) {
    const msg = String(err?.message || err || '');
    // Only do a full reconnect for genuine socket/transport errors.
    // Rate-limits, bad JIDs, or malformed payloads should propagate immediately.
    const isConnectionError = /socket|connection|stream|ECONNRESET|ETIMEDOUT|not.connected|websocket|lost/i.test(msg);
    if (!isConnectionError) {
      console.warn('[attemptSend] Non-connection error — not reconnecting:', msg);
      throw err;
    }
    console.warn('[attemptSend] Connection error, reconnecting once:', msg);
    try {
      await resetWhatsAppClient({ instanceId, deleteSession: false });
      await waitForReady(instanceId, 15000);
      return await execute();
    } catch (e2) {
      console.error('[attemptSend] retry failed:', e2.message);
      throw e2;
    }
  }
}

/**
 * Send a WhatsApp message to a group.
 * @param {{instanceId: string, groupId: string, message: string, filePath?: string, mimetype?: string, filename?: string, buttons?: any[], interactiveButtons?: any, footer?: string, buttonsFallback?: boolean}} args
 */
async function sendGroupMessage({ instanceId, groupId, message, filePath, mimetype, filename, buttons, interactiveButtons, footer, buttonsFallback = true }) {
  const socket = await getWhatsAppClient(instanceId);
  await waitForReady(instanceId, 15000);

  if (!groupId) throw new Error('group_id is required');

  // Handle interactive buttons via Baileys relayMessage (with automatic text fallback)
  if (interactiveButtons && interactiveButtons.interactiveButtons?.length > 0) {
    console.log('[sendGroupMessage] ========== SENDING INTERACTIVE BUTTONS TO GROUP =========');
    console.log('[sendGroupMessage] TO GROUP:', groupId);
    console.log('[sendGroupMessage] BUTTON COUNT:', interactiveButtons.interactiveButtons.length);

    try {
      const preparedButtons = interactiveButtons.interactiveButtons.map((btn) => {
        let buttonParamsJson = btn?.buttonParamsJson;
        if (buttonParamsJson && typeof buttonParamsJson !== 'string') {
          buttonParamsJson = JSON.stringify(buttonParamsJson);
        }
        return {
          name: btn?.name,
          buttonParamsJson: buttonParamsJson || '{}',
        };
      });

      const { result, fallbackText } = await sendInteractiveWithFallback({
        instanceId,
        socket,
        jid: groupId,
        text: message || '',
        title: interactiveButtons.title || undefined,
        subtitle: interactiveButtons.subtitle || undefined,
        footer: interactiveButtons.footer || footer || undefined,
        preparedInteractiveButtons: preparedButtons,
        buttonsFallback,
      });

      console.log('[sendGroupMessage] ✓ SUCCESS (interactive):', groupId, '| msgId:', result?.key?.id);
      const protoMsg = result?.message || { conversation: fallbackText || message || '' };
      const storedPayload = fallbackText
        ? { __full: protoMsg, __fallbackText: fallbackText }
        : protoMsg;
      cacheMessage({
        instanceId,
        remoteJid: groupId,
        messageId: result?.key?.id || '',
        message: protoMsg,
      });
      saveMessageBg({
        instanceId,
        remoteJid: groupId,
        messageId: result?.key?.id || '',
        fromMe: true,
        messageJson: JSON.stringify(storedPayload),
      });
      emitWebhook('group.message.sent', { instanceId, groupId, messageId: result?.key?.id || null });
      return { groupId, messageId: result?.key?.id || null };
    } catch (err) {
      console.error('[sendGroupMessage] ✗ FAILED (interactive):', err.message, err.stack);
      throw err;
    }
  }

  const normalizedButtons = normalizeButtons(buttons);
  if (normalizedButtons.length > 0) {
    const fallbackButtons = normalizeButtonsForFallback(buttons);
    const fallbackText = buildButtonsFallbackText(message, fallbackButtons) || message || '';
    const result = await attemptSend(async (sock) => (sock || socket).sendMessage(groupId, { text: fallbackText }), instanceId);
    emitWebhook('group.message.sent', { instanceId, groupId, messageId: result?.key?.id || null });
    const protoMsg = result?.message || { conversation: fallbackText };
    cacheMessage({
      instanceId,
      remoteJid: groupId,
      messageId: result?.key?.id || '',
      message: protoMsg,
    });
    saveMessageBg({
      instanceId,
      remoteJid: groupId,
      messageId: result?.key?.id || '',
      fromMe: true,
      messageJson: JSON.stringify(protoMsg),
    });

    return { groupId, messageId: result?.key?.id || null };
  }

  if (filePath) {
    const sendAsDocument = shouldSendAsDocument(mimetype, filename);
    let effectiveFileName = filename || 'file';
    const isPdf = !!(mimetype?.includes('pdf') || effectiveFileName.toLowerCase().endsWith('.pdf'));
    if (isPdf && !effectiveFileName.toLowerCase().endsWith('.pdf')) {
      effectiveFileName = `${effectiveFileName}.pdf`;
    }

    let content = null;
    if (!sendAsDocument && mimetype?.startsWith('image/')) {
      content = { image: { url: filePath }, caption: message || undefined };
    } else if (!sendAsDocument && mimetype?.startsWith('video/')) {
      content = { video: { url: filePath }, caption: message || undefined };
    } else if (!sendAsDocument && mimetype?.startsWith('audio/')) {
      content = { audio: { url: filePath }, mimetype };
    } else {
      content = {
        document: { url: filePath },
        mimetype: isPdf ? 'application/pdf' : (mimetype || 'application/octet-stream'),
        fileName: effectiveFileName,
        caption: message || undefined,
      };
    }

    const result = await attemptSend(async (sock) => (sock || socket).sendMessage(groupId, content), instanceId);
    emitWebhook('group.message.sent', { instanceId, groupId, messageId: result?.key?.id || null });
    const mediaProtoMsg = result?.message || (content.caption ? { conversation: content.caption } : content);
    cacheMessage({
      instanceId,
      remoteJid: groupId,
      messageId: result?.key?.id || '',
      message: mediaProtoMsg,
    });
    saveMessageBg({
      instanceId,
      remoteJid: groupId,
      messageId: result?.key?.id || '',
      fromMe: true,
      messageJson: JSON.stringify(mediaProtoMsg),
    });
    return { groupId, messageId: result?.key?.id || null };
  }

  const result = await attemptSend(async (sock) => (sock || socket).sendMessage(groupId, { text: message }), instanceId);
  emitWebhook('group.message.sent', { instanceId, groupId, messageId: result?.key?.id || null });
  const protoMsg = result?.message || { conversation: message };
  cacheMessage({
    instanceId,
    remoteJid: groupId,
    messageId: result?.key?.id || '',
    message: protoMsg,
  });
  saveMessageBg({
    instanceId,
    remoteJid: groupId,
    messageId: result?.key?.id || '',
    fromMe: true,
    messageJson: JSON.stringify(protoMsg),
  });
  return { groupId, messageId: result?.key?.id || null };
}

async function bootstrapAlwaysOnInstances() {
  if (!WA_AUTO_START_INSTANCES_ENABLED) return;

  const autoStartState = getAutoStartState();
  if (autoStartState.promise) return autoStartState.promise;

  autoStartState.running = true;
  autoStartState.promise = (async () => {
    try {
      await ensureInstanceConfig();
    } catch (err) {
      console.warn('[whatsapp] Auto-start could not ensure default instance:', err?.message || String(err));
    }

    const all = await listInstanceConfigs();
    const instanceIds = [...new Set(all.map((item) => item?.instanceId).filter(Boolean))];

    if (instanceIds.length === 0) {
      console.log('[whatsapp] Auto-start found no instances to initialize.');
      return;
    }

    for (const id of instanceIds) {
      try {
        await getWhatsAppClient(id);
        console.log('[whatsapp] Auto-start initialized instance:', id);
      } catch (err) {
        console.warn('[whatsapp] Auto-start failed for', id, ':', err?.message || String(err));
      }
    }
  })()
    .finally(() => {
      autoStartState.running = false;
    });

  return autoStartState.promise;
}

function startAlwaysOnBootstrap() {
  if (!WA_AUTO_START_INSTANCES_ENABLED) return;
  const autoStartState = getAutoStartState();
  if (autoStartState.scheduled) return;

  autoStartState.scheduled = true;
  setTimeout(() => {
    bootstrapAlwaysOnInstances().catch((err) => {
      console.warn('[whatsapp] Auto-start bootstrap failed:', err?.message || String(err));
    });
  }, WA_AUTO_START_DELAY_MS);
}

startAlwaysOnBootstrap();

module.exports = {
  ensureInstanceConfig,
  createInstanceConfig,
  deleteInstanceConfig,
  listInstanceConfigs,
  validateCredentials,
  readWebhookConfig,
  writeWebhookConfig,
  getWhatsAppClient,
  getLoginInfo,
  getClientInfo,
  getGroups,
  sendMessage,
  sendGroupMessage,
  resetWhatsAppClient,
  startAlwaysOnBootstrap,
};
