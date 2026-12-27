/**
 * /api/automation (admin only, see middleware.js)
 *
 * GET:  everything the Automation page shows. The API key itself is never returned.
 * POST: { action, ... }
 */

const db = require('../../lib/db');
const { writeReply } = require('../../lib/ai');
const { getLastError, getSettings, saveSettings, tick } = require('../../lib/automation');
const { ensureInstanceConfig, getLoginInfo, listInstanceConfigs } = require('../../lib/whatsapp');

class InputError extends Error {}

function phone(value, label) {
  const digits = String(value || '').replace(/\D/g, '');
  if (digits.length < 11 || digits.length > 15) {
    throw new InputError(`${label}: include the country code, for example 919876543210.`);
  }
  return digits;
}

function text(value, label, max = 4000) {
  const clean = String(value || '').trim();
  if (!clean) throw new InputError(`${label} is empty.`);
  if (clean.length > max) throw new InputError(`${label} is too long.`);
  return clean;
}

function wholeNumber(value, label, min, max) {
  const number = Number(value);
  if (!Number.isInteger(number) || number < min || number > max) {
    throw new InputError(`${label} must be between ${min} and ${max}.`);
  }
  return number;
}

function existingContact(id) {
  const contact = db.getContact(String(id || ''));
  if (!contact) throw new InputError('That contact no longer exists.');
  return contact;
}

const actions = {
  async save_settings({ settings: input = {} }) {
    const current = getSettings();
    const instances = await listInstanceConfigs();
    if (!instances.some((item) => item.instanceId === input.instanceId)) {
      throw new InputError('Choose which WhatsApp login to use.');
    }
    const next = {
      instanceId: input.instanceId,
      repliesEnabled: input.repliesEnabled === true,
      followupsEnabled: input.followupsEnabled === true,
      ownerNumber: input.ownerNumber ? phone(input.ownerNumber, 'Alert number') : '',
      businessInfo: text(input.businessInfo, 'Business details', 20000),
      followupHours: wholeNumber(input.followupHours, 'Hours before the first follow-up', 1, 720),
      followup1: text(input.followup1, 'First follow-up'),
      followup2: text(input.followup2, 'Second follow-up'),
      startHour: wholeNumber(input.startHour, 'Start hour', 0, 23),
      endHour: wholeNumber(input.endHour, 'End hour', 1, 24),
    };
    if (next.endHour <= next.startHour) throw new InputError('The end hour must be after the start hour.');
    const newKey = String(input.apiKey || '').trim();
    if (newKey) next.apiKey = newKey;
    if (next.repliesEnabled && !newKey && !current.apiKey) {
      throw new InputError('Add your Claude API key before turning on AI replies.');
    }
    saveSettings(next);
  },

  async try_reply({ message }) {
    const settings = getSettings();
    const history = [{ role: 'user', text: text(message, 'The test message') }];
    try {
      return await writeReply({ apiKey: settings.apiKey, businessInfo: settings.businessInfo, history });
    } catch (err) {
      throw new InputError(err.name === 'TimeoutError' ? 'The AI took too long. Try again.' : err.message);
    }
  },

  async add_contact({ number, name, stage, consent }) {
    if (consent !== true) throw new InputError('Only add people who agreed to get WhatsApp messages from you.');
    const id = phone(number, 'Phone number');
    const isClient = stage === 'client';
    const added = db.ensureContact({ id, name: String(name || '').trim().slice(0, 100), source: 'added', lastInAt: Date.now() });
    if (!added) throw new InputError('That number is already in your contacts.');
    if (isClient) db.updateContact(id, { stage: 'client' });
  },

  async update_contact({ id, changes = {} }) {
    existingContact(id);
    const next = {};
    if (['enquiry', 'interested', 'client', 'closed'].includes(changes.stage)) next.stage = changes.stage;
    if (typeof changes.aiOff === 'boolean') next.ai_off = changes.aiOff ? 1 : 0;
    if (changes.handled === true) next.needs_human = 0;
    db.updateContact(id, next);
  },

  async delete_contact({ id }) {
    db.deleteContact(existingContact(id).id);
  },

  async schedule({ contactId, message, sendAt, repeat }) {
    const contact = existingContact(contactId);
    if (contact.opted_out) throw new InputError('This person asked for no more messages.');
    if (!getSettings().instanceId) throw new InputError('Save the settings first, so the app knows which WhatsApp to use.');
    const at = sendAt ? new Date(sendAt).getTime() : Date.now();
    if (!Number.isFinite(at)) throw new InputError('Choose a valid date and time.');
    if (sendAt && at < Date.now() - 60_000) throw new InputError('That time has already passed.');
    db.addScheduled({
      contactId: contact.id,
      text: text(message, 'The message'),
      sendAt: at,
      repeat: ['weekly', 'monthly'].includes(repeat) ? repeat : 'none',
    });
    if (!sendAt) tick();
  },

  async delete_scheduled({ id }) {
    db.deleteScheduled(Number(id));
  },
};

async function readState() {
  await ensureInstanceConfig();
  const { apiKey, ...settings } = getSettings();
  const instances = (await listInstanceConfigs()).map((item) => item.instanceId);
  if (!instances.includes(settings.instanceId)) settings.instanceId = instances[0] || '';
  const login = await getLoginInfo(settings.instanceId).catch(() => null);
  return {
    settings: { ...settings, apiKey: '' },
    hasApiKey: Boolean(apiKey),
    connected: Boolean(login?.ready),
    instances,
    contacts: db.listContacts(),
    scheduled: db.listScheduled(),
    lastError: getLastError(),
  };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method === 'GET') return res.status(200).json({ ok: true, ...(await readState()) });
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'GET, POST');
      return res.status(405).json({ ok: false, error: 'Method not allowed' });
    }
    const { action, ...input } = req.body || {};
    if (!Object.hasOwn(actions, action)) return res.status(400).json({ ok: false, error: 'Unknown action' });
    const result = await actions[action](input);
    return res.status(200).json({ ok: true, result: result || null });
  } catch (err) {
    if (err instanceof InputError) return res.status(400).json({ ok: false, error: err.message });
    console.error('[api/automation] Error:', err);
    return res.status(500).json({ ok: false, error: 'Something went wrong. See the black window for details.' });
  }
}
