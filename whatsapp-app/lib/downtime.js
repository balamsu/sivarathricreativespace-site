const {
  listDowntimeSchedules,
  markDowntimeSent,
  markDowntimeError,
} = require('./db');

const { getLoginInfo, getWhatsAppClient, sendMessage } = require('./whatsapp');

function getGlobal() {
  return globalThis;
}

function getSchedulerState() {
  const g = getGlobal();
  if (!g.__downtimeScheduler) {
    g.__downtimeScheduler = {
      started: false,
      timer: null,
      running: false,
    };
  }
  return g.__downtimeScheduler;
}

function computeNextSendAt(intervalMinutes, jitterMinutes) {
  const jitter = Math.max(0, Number(jitterMinutes || 0));
  const base = Math.max(1, Number(intervalMinutes || 60));
  const offset = jitter > 0 ? (Math.floor(Math.random() * (jitter * 2 + 1)) - jitter) : 0;
  const minutes = Math.max(1, base + offset);
  return new Date(Date.now() + minutes * 60 * 1000);
}

function formatMessage(template, { instanceId, target, runCount }) {
  const now = new Date();
  const iso = now.toISOString();
  const local = now.toLocaleString();
  return String(template || '')
    .replace(/\{\{timestamp\}\}/g, iso)
    .replace(/\{\{timestamp_local\}\}/g, local)
    .replace(/\{\{runCount\}\}/g, String(runCount || 0))
    .replace(/\{\{instanceId\}\}/g, String(instanceId || ''))
    .replace(/\{\{target\}\}/g, String(target || ''));
}

function extractNumberFromJid(jid) {
  if (!jid) return '';
  const cleaned = String(jid).split(':')[0];
  const number = cleaned.split('@')[0];
  return String(number || '').replace(/\D/g, '');
}

async function resolveTargetNumber({ instanceId, targetType, targetNumber }) {
  if (targetType === 'number') return String(targetNumber || '').replace(/\D/g, '');
  const info = await getLoginInfo(instanceId);
  if (!info?.ready) return '';
  const socket = await getWhatsAppClient(instanceId);
  const jid = socket?.user?.id || socket?.user?.jid || '';
  return extractNumberFromJid(jid);
}

async function processSchedule(schedule) {
  const now = new Date();
  const nextSendAt = computeNextSendAt(schedule.interval_minutes, schedule.jitter_minutes);

  try {
    const targetNumber = await resolveTargetNumber({
      instanceId: schedule.instance_id,
      targetType: schedule.target_type,
      targetNumber: schedule.target_number,
    });

    if (!targetNumber) {
      await markDowntimeError({
        id: schedule.id,
        nextSendAt,
        lastError: 'Target number not available (not logged in)',
      });
      return;
    }

    const message = formatMessage(schedule.message_template, {
      instanceId: schedule.instance_id,
      target: targetNumber,
      runCount: schedule.run_count || 0,
    });

    await sendMessage({
      instanceId: schedule.instance_id,
      number: targetNumber,
      message,
    });

    await markDowntimeSent({ id: schedule.id, nextSendAt, lastError: null });
  } catch (err) {
    await markDowntimeError({ id: schedule.id, nextSendAt, lastError: err?.message || String(err) });
  }
}

async function runScheduleNowById(id) {
  const rows = await listDowntimeSchedules();
  const schedule = rows.find((row) => row.id === id);
  if (!schedule) return { ok: false, error: 'Schedule not found' };
  await processSchedule(schedule);
  return { ok: true };
}

async function tick() {
  const state = getSchedulerState();
  if (state.running) return;
  state.running = true;

  try {
    const rows = await listDowntimeSchedules();
    const now = Date.now();
    const due = rows.filter((row) => {
      if (!row.enabled) return false;
      if (!row.next_send_at) return true;
      return new Date(row.next_send_at).getTime() <= now;
    });

    for (const schedule of due) {
      await processSchedule(schedule);
    }
  } finally {
    state.running = false;
  }
}

function startDowntimeScheduler() {
  const state = getSchedulerState();
  if (state.started) return;
  state.started = true;
  state.timer = setInterval(() => {
    tick().catch(() => {
      // ignore
    });
  }, 30 * 1000);

  // Run immediately on start
  tick().catch(() => {
    // ignore
  });
}

module.exports = {
  startDowntimeScheduler,
  computeNextSendAt,
  runScheduleNowById,
};
