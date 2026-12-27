/**
 * SQLite database, created automatically at ./data/app.db.
 * Uses the SQLite built into Node.js (22.13 or newer), so there is nothing to install or host.
 */

const path = require('path');
const fs = require('fs');

const DB_FILE = path.join(process.cwd(), 'data', 'app.db');

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS admin (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    username TEXT NOT NULL,
    salt TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    session_key TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS instances (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    instance_id TEXT NOT NULL UNIQUE,
    token TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS webhook (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    url TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS messages (
    instance_id TEXT NOT NULL,
    message_id TEXT NOT NULL,
    remote_jid TEXT NOT NULL,
    from_me INTEGER NOT NULL DEFAULT 0,
    message_json TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (instance_id, remote_jid, message_id)
  );
  CREATE INDEX IF NOT EXISTS idx_messages_id ON messages (message_id);
  CREATE INDEX IF NOT EXISTS idx_messages_created ON messages (created_at);
  CREATE TABLE IF NOT EXISTS downtime_schedules (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    instance_id TEXT NOT NULL,
    target_type TEXT NOT NULL,
    target_number TEXT,
    message_template TEXT NOT NULL,
    interval_minutes INTEGER NOT NULL,
    jitter_minutes INTEGER NOT NULL DEFAULT 0,
    enabled INTEGER NOT NULL DEFAULT 1,
    run_count INTEGER NOT NULL DEFAULT 0,
    last_sent_at TEXT,
    next_send_at TEXT,
    last_error TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS contacts (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL DEFAULT '',
    source TEXT NOT NULL DEFAULT 'whatsapp',
    stage TEXT NOT NULL DEFAULT 'enquiry',
    summary TEXT NOT NULL DEFAULT '',
    needs_human INTEGER NOT NULL DEFAULT 0,
    ai_off INTEGER NOT NULL DEFAULT 0,
    opted_out INTEGER NOT NULL DEFAULT 0,
    paused_until INTEGER NOT NULL DEFAULT 0,
    last_in_at INTEGER NOT NULL DEFAULT 0,
    last_out_at INTEGER NOT NULL DEFAULT 0,
    followups_sent INTEGER NOT NULL DEFAULT 0,
    last_followup_at INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS chat_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    contact_id TEXT NOT NULL,
    wa_id TEXT UNIQUE,
    role TEXT NOT NULL,
    text TEXT NOT NULL,
    by_ai INTEGER NOT NULL DEFAULT 0,
    at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_chat_contact ON chat_messages (contact_id, id);
  CREATE TABLE IF NOT EXISTS scheduled_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    contact_id TEXT NOT NULL,
    text TEXT NOT NULL,
    send_at INTEGER NOT NULL,
    repeat TEXT NOT NULL DEFAULT 'none',
    status TEXT NOT NULL DEFAULT 'waiting',
    error TEXT,
    finished_at INTEGER
  );
`;

/** Open once per process; Next.js can load this module separately for each route. */
function getDb() {
  if (!globalThis.__appDb) {
    const { DatabaseSync } = require('node:sqlite');
    fs.mkdirSync(path.dirname(DB_FILE), { recursive: true, mode: 0o700 });
    const db = new DatabaseSync(DB_FILE);
    fs.chmodSync(DB_FILE, 0o600);
    db.exec('PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;');
    db.exec(SCHEMA);
    globalThis.__appDb = db;
  }
  return globalThis.__appDb;
}

function run(sql, ...params) {
  return getDb().prepare(sql).run(...params);
}

function first(sql, ...params) {
  return getDb().prepare(sql).get(...params) || null;
}

function all(sql, ...params) {
  // node:sqlite rows have no prototype; copy them into plain objects.
  return getDb().prepare(sql).all(...params).map((row) => ({ ...row }));
}

const now = () => new Date().toISOString();
const toIso = (value) => (value ? new Date(value).toISOString() : null);

// -------------------------------------------------------------------- admin

function getAdmin() {
  return first(
    'SELECT username, salt, password_hash AS passwordHash, session_key AS sessionKey FROM admin WHERE id = 1'
  );
}

/** Returns false if an admin already exists. */
function createAdmin({ username, salt, passwordHash, sessionKey }) {
  const result = run(
    'INSERT OR IGNORE INTO admin (id, username, salt, password_hash, session_key) VALUES (1, ?, ?, ?, ?)',
    username,
    salt,
    passwordHash,
    sessionKey
  );
  return Number(result.changes) === 1;
}

function updateAdminPassword({ salt, passwordHash, sessionKey }) {
  run(
    'UPDATE admin SET salt = ?, password_hash = ?, session_key = ? WHERE id = 1',
    salt,
    passwordHash,
    sessionKey
  );
}

function deleteAdmin() {
  run('DELETE FROM admin');
}

// ---------------------------------------------------------------- instances

const INSTANCE_COLUMNS = 'instance_id AS instanceId, token, created_at AS createdAt';

async function listInstances() {
  return all(`SELECT ${INSTANCE_COLUMNS} FROM instances ORDER BY id`);
}

async function getInstance(instanceId) {
  return first(`SELECT ${INSTANCE_COLUMNS} FROM instances WHERE instance_id = ?`, String(instanceId || ''));
}

async function addInstance(instance) {
  run(
    'INSERT INTO instances (instance_id, token, created_at) VALUES (?, ?, ?)',
    instance.instanceId,
    instance.token,
    instance.createdAt
  );
  return instance;
}

/** Return the first instance, creating it if there is none. */
async function getOrCreateFirstInstance(create) {
  const db = getDb();
  db.exec('BEGIN IMMEDIATE');
  try {
    let row = first(`SELECT ${INSTANCE_COLUMNS} FROM instances ORDER BY id LIMIT 1`);
    if (!row) {
      row = create();
      run(
        'INSERT INTO instances (instance_id, token, created_at) VALUES (?, ?, ?)',
        row.instanceId,
        row.token,
        row.createdAt
      );
    }
    db.exec('COMMIT');
    return row;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

async function deleteInstance(instanceId) {
  run('DELETE FROM instances WHERE instance_id = ?', instanceId);
}

// ------------------------------------------------------------------ webhook

async function getWebhook() {
  const row = first('SELECT url, enabled FROM webhook WHERE id = 1');
  return row ? { url: row.url, enabled: Boolean(row.enabled) } : null;
}

async function saveWebhook({ url, enabled }) {
  run(
    `INSERT INTO webhook (id, url, enabled) VALUES (1, ?, ?)
     ON CONFLICT (id) DO UPDATE SET url = excluded.url, enabled = excluded.enabled`,
    url,
    enabled ? 1 : 0
  );
}

// ----------------------------------------------------------------- messages

/** Save a message so WhatsApp can ask for it again (fixes "Waiting for this message"). */
async function saveMessage({ instanceId, remoteJid, messageId, fromMe, messageJson }) {
  if (!instanceId || !messageId || !messageJson) return;
  run(
    `INSERT INTO messages (instance_id, remote_jid, message_id, from_me, message_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (instance_id, remote_jid, message_id)
     DO UPDATE SET message_json = excluded.message_json, created_at = excluded.created_at`,
    instanceId,
    String(remoteJid || ''),
    messageId,
    fromMe ? 1 : 0,
    messageJson,
    Date.now()
  );
}

/**
 * Find a saved message. Prefers an exact match, then the same instance (the chat ID
 * can change form), then any instance (it may have been recreated since).
 */
async function getMessageByKey({ instanceId, remoteJid, messageId }) {
  if (!messageId) return null;
  try {
    const row = first(
      `SELECT message_json FROM messages WHERE message_id = ?
       ORDER BY (instance_id = ?) DESC, (remote_jid = ?) DESC, created_at DESC LIMIT 1`,
      String(messageId),
      String(instanceId || ''),
      String(remoteJid || '')
    );
    return row ? JSON.parse(row.message_json) : null;
  } catch (err) {
    console.error('[db] Error reading message:', err.message);
    return null;
  }
}

/** Delete saved messages older than `daysToKeep` days. */
async function cleanupOldMessages(daysToKeep = 7) {
  const { changes } = run('DELETE FROM messages WHERE created_at < ?', Date.now() - daysToKeep * 86_400_000);
  if (changes > 0) console.log(`[db] Removed ${changes} old messages`);
}

// ------------------------------------------------------- downtime schedules

function scheduleValues(input) {
  return [
    input.instanceId,
    input.targetType,
    input.targetNumber || null,
    input.messageTemplate,
    input.intervalMinutes,
    input.jitterMinutes,
    input.enabled ? 1 : 0,
    toIso(input.nextSendAt),
  ];
}

async function listDowntimeSchedules() {
  return all('SELECT * FROM downtime_schedules ORDER BY id DESC');
}

async function createDowntimeSchedule(input) {
  const createdAt = now();
  const result = run(
    `INSERT INTO downtime_schedules
     (instance_id, target_type, target_number, message_template, interval_minutes,
      jitter_minutes, enabled, next_send_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ...scheduleValues(input),
    createdAt,
    createdAt
  );
  return Number(result.lastInsertRowid);
}

async function updateDowntimeSchedule({ id, ...input }) {
  run(
    `UPDATE downtime_schedules
     SET instance_id = ?, target_type = ?, target_number = ?, message_template = ?,
         interval_minutes = ?, jitter_minutes = ?, enabled = ?, next_send_at = ?, updated_at = ?
     WHERE id = ?`,
    ...scheduleValues(input),
    now(),
    id
  );
}

async function setDowntimeScheduleEnabled({ id, enabled }) {
  run('UPDATE downtime_schedules SET enabled = ?, updated_at = ? WHERE id = ?', enabled ? 1 : 0, now(), id);
}

async function setAllDowntimeEnabled(enabled) {
  run('UPDATE downtime_schedules SET enabled = ?, updated_at = ?', enabled ? 1 : 0, now());
}

async function forceDowntimeRunNow(id) {
  run('UPDATE downtime_schedules SET next_send_at = ?, updated_at = ? WHERE id = ?', now(), now(), id);
}

async function deleteDowntimeSchedule(id) {
  run('DELETE FROM downtime_schedules WHERE id = ?', id);
}

async function markDowntimeSent({ id, nextSendAt, lastError }) {
  run(
    `UPDATE downtime_schedules
     SET last_sent_at = ?, next_send_at = ?, run_count = run_count + 1, last_error = ?, updated_at = ?
     WHERE id = ?`,
    now(),
    toIso(nextSendAt),
    lastError || null,
    now(),
    id
  );
}

async function markDowntimeError({ id, nextSendAt, lastError }) {
  run(
    'UPDATE downtime_schedules SET next_send_at = ?, last_error = ?, updated_at = ? WHERE id = ?',
    toIso(nextSendAt),
    lastError || null,
    now(),
    id
  );
}

// --------------------------------------------------------------- automation

function getSetting(key) {
  const row = first('SELECT value FROM settings WHERE key = ?', key);
  return row ? JSON.parse(row.value) : null;
}

function setSetting(key, value) {
  run(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
    key,
    JSON.stringify(value)
  );
}

function getContact(id) {
  return first('SELECT * FROM contacts WHERE id = ?', id);
}

function listContacts() {
  return all('SELECT * FROM contacts ORDER BY needs_human DESC, max(last_in_at, last_out_at, created_at) DESC LIMIT 300');
}

/** Returns false if the contact already exists. */
function ensureContact({ id, name, source, lastInAt = 0 }) {
  const result = run(
    'INSERT OR IGNORE INTO contacts (id, name, source, last_in_at, created_at) VALUES (?, ?, ?, ?, ?)',
    id,
    name || '',
    source,
    lastInAt,
    Date.now()
  );
  return Number(result.changes) === 1;
}

const CONTACT_FIELDS = new Set([
  'name', 'stage', 'summary', 'needs_human', 'ai_off', 'opted_out', 'paused_until',
  'last_in_at', 'last_out_at', 'followups_sent', 'last_followup_at',
]);

function updateContact(id, changes) {
  const keys = Object.keys(changes).filter((key) => CONTACT_FIELDS.has(key));
  if (!keys.length) return;
  run(
    `UPDATE contacts SET ${keys.map((key) => `${key} = ?`).join(', ')} WHERE id = ?`,
    ...keys.map((key) => changes[key]),
    id
  );
}

function deleteContact(id) {
  run('DELETE FROM scheduled_messages WHERE contact_id = ?', id);
  run('DELETE FROM chat_messages WHERE contact_id = ?', id);
  run('DELETE FROM contacts WHERE id = ?', id);
}

/** Returns false if this WhatsApp message was already recorded. */
function addChatMessage({ contactId, waId, role, text, at, byAi = false }) {
  const result = run(
    'INSERT OR IGNORE INTO chat_messages (contact_id, wa_id, role, text, by_ai, at) VALUES (?, ?, ?, ?, ?, ?)',
    contactId,
    waId || null,
    role,
    text,
    byAi ? 1 : 0,
    at
  );
  return Number(result.changes) === 1;
}

/** The latest messages with a contact, oldest first. */
function listChatMessages(contactId, limit) {
  return all('SELECT id, role, text, at FROM chat_messages WHERE contact_id = ? ORDER BY id DESC LIMIT ?', contactId, limit).reverse();
}

function countAiReplies(since, contactId = null) {
  return first(
    'SELECT count(*) AS n FROM chat_messages WHERE by_ai = 1 AND at > ? AND (? IS NULL OR contact_id = ?)',
    since,
    contactId,
    contactId
  ).n;
}

function countFollowups(since) {
  return first('SELECT count(*) AS n FROM contacts WHERE last_followup_at > ?', since).n;
}

/** A lead who went quiet: up to two follow-ups, never to clients, closed leads or people who said STOP. */
function findFollowup({ firstBefore, secondBefore }) {
  return first(
    `SELECT * FROM contacts
     WHERE stage IN ('enquiry', 'interested') AND opted_out = 0 AND needs_human = 0 AND ai_off = 0
       AND paused_until < ? AND last_in_at > 0
       AND ((followups_sent = 0 AND max(last_in_at, last_out_at) < ?)
         OR (followups_sent = 1 AND max(last_in_at, last_out_at) < ?))
     ORDER BY last_in_at LIMIT 1`,
    Date.now(),
    firstBefore,
    secondBefore
  );
}

function addScheduled({ contactId, text, sendAt, repeat = 'none' }) {
  run('INSERT INTO scheduled_messages (contact_id, text, send_at, repeat) VALUES (?, ?, ?, ?)', contactId, text, sendAt, repeat);
}

function listScheduled() {
  return all(
    `SELECT s.*, c.name FROM scheduled_messages s LEFT JOIN contacts c ON c.id = s.contact_id
     ORDER BY s.status = 'waiting' DESC, CASE WHEN s.status = 'waiting' THEN s.send_at ELSE -s.send_at END LIMIT 100`
  );
}

function listDueScheduled(before) {
  return all("SELECT * FROM scheduled_messages WHERE status = 'waiting' AND send_at <= ? ORDER BY send_at LIMIT 20", before);
}

function finishScheduled(id, status, error) {
  run('UPDATE scheduled_messages SET status = ?, error = ?, finished_at = ? WHERE id = ?', status, error, Date.now(), id);
}

function deleteScheduled(id) {
  run('DELETE FROM scheduled_messages WHERE id = ?', id);
}

module.exports = {
  getSetting,
  setSetting,
  getContact,
  listContacts,
  ensureContact,
  updateContact,
  deleteContact,
  addChatMessage,
  listChatMessages,
  countAiReplies,
  countFollowups,
  findFollowup,
  addScheduled,
  listScheduled,
  listDueScheduled,
  finishScheduled,
  deleteScheduled,
  getAdmin,
  createAdmin,
  updateAdminPassword,
  deleteAdmin,
  listInstances,
  getInstance,
  addInstance,
  getOrCreateFirstInstance,
  deleteInstance,
  getWebhook,
  saveWebhook,
  saveMessage,
  getMessageByKey,
  cleanupOldMessages,
  listDowntimeSchedules,
  createDowntimeSchedule,
  updateDowntimeSchedule,
  setDowntimeScheduleEnabled,
  setAllDowntimeEnabled,
  forceDowntimeRunNow,
  deleteDowntimeSchedule,
  markDowntimeSent,
  markDowntimeError,
};
