/**
 * WhatsApp automation: AI replies, lead follow-ups, reminders and project updates.
 * Settings, contacts and scheduled messages are in the database.
 */

const db = require('./db');
const { writeReply } = require('./ai');
const DEFAULT_BUSINESS_INFO = require('./business-info');

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const REPLY_DELAY_MS = 4000; // wait for the customer to finish typing several messages
const MAX_MESSAGE_AGE = 12 * HOUR; // answer messages that arrived while the PC was off, up to this age
const OWNER_PAUSE = 12 * HOUR; // AI stays quiet after you reply yourself
const LATE_LIMIT = 12 * HOUR; // reminders later than this are marked missed, not sent
const MAX_REPLIES_PER_CONTACT = 30; // per 24 hours; also stops two bots talking forever
const MAX_REPLIES_TOTAL = 500; // per 24 hours; limits the AI bill
const MAX_FOLLOWUPS_PER_DAY = 20;

const STOP_WORDS = /^\s*(stop|unsubscribe|stop messages?|remove me)\s*[.!]*\s*$/i;
const START_WORDS = /^\s*start\s*[.!]*\s*$/i;

const DEFAULT_SETTINGS = {
  repliesEnabled: false,
  repliesEnabledAt: 0,
  followupsEnabled: false,
  instanceId: '',
  apiKey: '',
  ownerNumber: '',
  businessInfo: DEFAULT_BUSINESS_INFO,
  followupHours: 24,
  followup1:
    'Hi {name}, this is Sivarathri Creative Space. Would you like help choosing a package, or a free 20-minute call? Reply STOP if you prefer no more messages.',
  followup2:
    'Hi {name}, just checking once more about your website or CRM. Reply any time if you would like a quote, or STOP for no more messages.',
  startHour: 10,
  endHour: 19,
  timeZone: 'Asia/Kolkata',
};

// Next.js can load this module once per route, so shared state lives on globalThis.
const state = (globalThis.__automation = globalThis.__automation || {
  timers: new Map(),
  busy: new Set(),
  sentIds: new Set(),
  started: false,
  ticking: false,
  lastError: null,
});

const wa = () => require('./whatsapp'); // loaded late: whatsapp.js also loads this file

function getSettings() {
  return { ...DEFAULT_SETTINGS, ...db.getSetting('automation') };
}

function saveSettings(changes) {
  const current = getSettings();
  const next = { ...current, ...changes };
  if (next.repliesEnabled && !current.repliesEnabled) next.repliesEnabledAt = Date.now();
  db.setSetting('automation', next);
  return next;
}

function noteError(where, err) {
  state.lastError = { at: new Date().toISOString(), message: `${where}: ${err?.message || err}` };
  console.error('[automation]', state.lastError.message);
}

function fillName(template, name) {
  const first = String(name || '').trim().split(/\s+/)[0];
  return first
    ? template.replace(/\{name\}/g, first)
    : template.replace(/\s*\{name\}/g, '');
}

function isWorkingTime(settings, date = new Date()) {
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: settings.timeZone }).format(date)
  );
  return hour >= settings.startHour && hour < settings.endHour;
}

async function send(settings, contactId, text) {
  const result = await wa().sendMessage({ instanceId: settings.instanceId, number: contactId, message: text });
  if (result?.messageId) {
    state.sentIds.add(result.messageId);
    if (state.sentIds.size > 2000) state.sentIds.delete(state.sentIds.values().next().value);
  }
  return result;
}

// ------------------------------------------------------- incoming messages

/** Phone number if WhatsApp gives it, otherwise the private "@lid" ID. Null for groups and channels. */
function contactIdOf(key) {
  for (const jid of [key.remoteJid, key.remoteJidAlt]) {
    if (String(jid || '').endsWith('@s.whatsapp.net')) return jid.split('@')[0].split(':')[0];
  }
  return String(key.remoteJid || '').endsWith('@lid') ? key.remoteJid : null;
}

function textOf(message) {
  const m =
    message?.ephemeralMessage?.message ||
    message?.viewOnceMessage?.message ||
    message?.documentWithCaptionMessage?.message ||
    message ||
    {};
  const text =
    m.conversation ||
    m.extendedTextMessage?.text ||
    m.imageMessage?.caption ||
    m.videoMessage?.caption ||
    m.documentMessage?.caption ||
    m.buttonsResponseMessage?.selectedDisplayText ||
    m.listResponseMessage?.title ||
    m.templateButtonReplyMessage?.selectedDisplayText;
  if (text) return text.slice(0, 4000);
  if (m.audioMessage) return '[The customer sent a voice message, which you cannot hear]';
  if (m.imageMessage || m.videoMessage || m.documentMessage) return '[The customer sent a file, which you cannot open]';
  return ''; // reactions, receipts and other system messages
}

async function handleIncoming(instanceId, upsert) {
  const settings = getSettings();
  if (instanceId !== settings.instanceId) return;
  if (!settings.repliesEnabled && !settings.followupsEnabled) return;

  for (const msg of upsert?.messages || []) {
    if (!msg?.key?.id) continue;
    const id = contactIdOf(msg.key);
    const text = textOf(msg.message);
    const at = Number(msg.messageTimestamp || 0) * 1000 || Date.now();
    if (!id || !text || Date.now() - at > MAX_MESSAGE_AGE) continue;

    if (msg.key.fromMe) {
      // Typed by you on your phone: record it and let you handle this chat.
      if (upsert.type !== 'notify' || state.sentIds.has(msg.key.id) || !db.getContact(id)) continue;
      if (db.addChatMessage({ contactId: id, waId: msg.key.id, role: 'assistant', text, at })) {
        db.updateContact(id, { last_out_at: at, paused_until: Date.now() + OWNER_PAUSE, needs_human: 0 });
      }
      continue;
    }

    if (at < settings.repliesEnabledAt - MINUTE) continue;
    db.ensureContact({ id, name: msg.pushName || '', source: 'whatsapp' });
    if (!db.addChatMessage({ contactId: id, waId: msg.key.id, role: 'user', text, at })) continue; // seen already
    db.updateContact(id, { last_in_at: at, followups_sent: 0 });

    if (STOP_WORDS.test(text)) {
      const already = db.getContact(id).opted_out;
      db.updateContact(id, { opted_out: 1 });
      cancelReply(id);
      if (!already) {
        await send(settings, id, 'Done. You will not get any more automatic messages from us. Reply START to turn them back on.').catch(
          (err) => noteError('Stop confirmation', err)
        );
      }
      continue;
    }
    if (START_WORDS.test(text)) db.updateContact(id, { opted_out: 0 });
    if (settings.repliesEnabled) queueReply(id);
  }
}

function cancelReply(id) {
  clearTimeout(state.timers.get(id));
  state.timers.delete(id);
}

function queueReply(id) {
  cancelReply(id);
  state.timers.set(
    id,
    setTimeout(() => {
      state.timers.delete(id);
      replyTo(id).catch((err) => noteError('AI reply', err));
    }, REPLY_DELAY_MS)
  );
}

function canReply(settings, contact) {
  return (
    settings.repliesEnabled &&
    contact &&
    !contact.opted_out &&
    !contact.ai_off &&
    !(contact.paused_until > Date.now())
  );
}

async function replyTo(id) {
  if (state.busy.has(id)) return queueReply(id);
  const settings = getSettings();
  if (!canReply(settings, db.getContact(id))) return undefined;

  if (
    db.countAiReplies(Date.now() - DAY, id) >= MAX_REPLIES_PER_CONTACT ||
    db.countAiReplies(Date.now() - DAY) >= MAX_REPLIES_TOTAL
  ) {
    db.updateContact(id, { needs_human: 1 });
    return undefined;
  }

  state.busy.add(id);
  try {
    const history = db.listChatMessages(id, 20);
    if (history[history.length - 1]?.role !== 'user') return undefined;
    const result = await writeReply({ apiKey: settings.apiKey, businessInfo: settings.businessInfo, history });

    // Things may have changed while the AI was writing.
    const contact = db.getContact(id);
    if (!canReply(getSettings(), contact)) return undefined;
    const latest = db.listChatMessages(id, 1)[0];
    if (latest?.id !== history[history.length - 1].id) return latest.role === 'user' ? queueReply(id) : undefined;

    const sent = await send(settings, id, result.reply);
    db.addChatMessage({ contactId: id, waId: sent?.messageId, role: 'assistant', text: result.reply, at: Date.now(), byAi: true });
    db.updateContact(id, {
      last_out_at: Date.now(),
      name: result.name || contact.name,
      summary: result.summary || contact.summary,
      stage: contact.stage === 'client' ? 'client' : result.stage,
      needs_human: result.needsHuman || contact.needs_human ? 1 : 0,
    });
    if (result.needsHuman && !contact.needs_human) await alertOwner(settings, id, result);
  } catch (err) {
    db.updateContact(id, { needs_human: 1 });
    throw err;
  } finally {
    state.busy.delete(id);
  }
  return undefined;
}

async function alertOwner(settings, id, { name, summary }) {
  if (!settings.ownerNumber || settings.ownerNumber === id) return;
  const who = [name, id.endsWith('@lid') ? '' : `+${id}`].filter(Boolean).join(' ') || 'A customer';
  await send(settings, settings.ownerNumber, `${who} needs your reply on WhatsApp.\n${summary}`).catch((err) =>
    noteError('Owner alert', err)
  );
}

// ------------------------------------------ reminders, updates, follow-ups

function nextRepeat(sendAt, repeat) {
  const next = new Date(sendAt);
  const day = next.getUTCDate();
  do {
    if (repeat === 'weekly') {
      next.setUTCDate(next.getUTCDate() + 7);
    } else {
      next.setUTCDate(1);
      next.setUTCMonth(next.getUTCMonth() + 1);
      const lastDay = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate();
      next.setUTCDate(Math.min(day, lastDay));
    }
  } while (next.getTime() <= Date.now());
  return next.getTime();
}

async function sendScheduled(settings, item) {
  const finish = (status, error = null) => {
    db.finishScheduled(item.id, status, error);
    if (item.repeat !== 'none' && status !== 'cancelled') {
      db.addScheduled({ ...item, contactId: item.contact_id, sendAt: nextRepeat(item.send_at, item.repeat) });
    }
  };

  const contact = db.getContact(item.contact_id);
  if (!contact || contact.opted_out) return finish('cancelled', 'This person asked for no more messages.');
  if (Date.now() - item.send_at > LATE_LIMIT) return finish('missed', 'The app was not running at the time.');

  // Marked first, so a crash can never send the same message twice.
  db.finishScheduled(item.id, 'sending', null);
  try {
    const text = fillName(item.text, contact.name);
    const sent = await send(settings, contact.id, text);
    db.addChatMessage({ contactId: contact.id, waId: sent?.messageId, role: 'assistant', text, at: Date.now() });
    db.updateContact(contact.id, { last_out_at: Date.now() });
    return finish('sent');
  } catch (err) {
    return finish('failed', err?.message || String(err));
  }
}

async function sendOneFollowup(settings) {
  if (!settings.followupsEnabled || !isWorkingTime(settings)) return;
  if (db.countFollowups(Date.now() - DAY) >= MAX_FOLLOWUPS_PER_DAY) return;

  const wait = settings.followupHours * HOUR;
  const contact = db.findFollowup({ firstBefore: Date.now() - wait, secondBefore: Date.now() - Math.max(3 * DAY, wait) });
  if (!contact) return;

  const text = fillName(contact.followups_sent === 0 ? settings.followup1 : settings.followup2, contact.name);
  // Counted first, so a failed send is not repeated every 30 seconds.
  db.updateContact(contact.id, {
    followups_sent: contact.followups_sent + 1,
    last_followup_at: Date.now(),
    last_out_at: Date.now(),
  });
  const sent = await send(settings, contact.id, text);
  db.addChatMessage({ contactId: contact.id, waId: sent?.messageId, role: 'assistant', text, at: Date.now() });
}

async function tick() {
  if (state.ticking) return;
  state.ticking = true;
  try {
    const settings = getSettings();
    if (!settings.instanceId) return;
    const due = db.listDueScheduled(Date.now());
    if (!due.length && !settings.followupsEnabled) return;
    if (!(await wa().getLoginInfo(settings.instanceId))?.ready) return; // try again when WhatsApp is connected
    for (const item of due) await sendScheduled(settings, item);
    await sendOneFollowup(settings);
  } catch (err) {
    noteError('Scheduled messages', err);
  } finally {
    state.ticking = false;
  }
}

function startAutomation() {
  if (state.started) return;
  state.started = true;
  setInterval(tick, 30 * 1000);
}

module.exports = {
  getSettings,
  saveSettings,
  handleIncoming,
  startAutomation,
  tick,
  replyTo,
  isWorkingTime,
  nextRepeat,
  fillName,
  getLastError: () => state.lastError,
};
