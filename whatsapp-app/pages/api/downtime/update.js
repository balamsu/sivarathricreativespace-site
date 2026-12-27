/**
 * /api/downtime/update
 */

const {
  updateDowntimeSchedule,
} = require('../../../lib/db');
const { startDowntimeScheduler, computeNextSendAt } = require('../../../lib/downtime');

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  try {
    const body = req.body || {};
    const id = Number(body.id || 0);
    const instanceId = String(body.instanceId || body.instance_id || '');
    const targetType = String(body.targetType || body.target_type || 'number');
    const targetNumber = String(body.targetNumber || body.target_number || '');
    const messageTemplate = String(body.messageTemplate || body.message_template || '');
    const intervalMinutes = Number(body.intervalMinutes || body.interval_minutes || 60);
    const jitterMinutes = Number(body.jitterMinutes || body.jitter_minutes || 0);
    const enabled = String(body.enabled ?? '1') !== '0';

    if (!id) return res.status(400).json({ ok: false, error: 'id is required' });
    if (!instanceId) return res.status(400).json({ ok: false, error: 'instanceId is required' });
    if (!messageTemplate) return res.status(400).json({ ok: false, error: 'messageTemplate is required' });
    if (targetType !== 'number' && targetType !== 'self') {
      return res.status(400).json({ ok: false, error: 'targetType must be number or self' });
    }
    if (targetType === 'number' && !targetNumber) {
      return res.status(400).json({ ok: false, error: 'targetNumber is required for number target' });
    }

    const nextSendAt = computeNextSendAt(intervalMinutes, jitterMinutes);

    await updateDowntimeSchedule({
      id,
      instanceId,
      targetType,
      targetNumber,
      messageTemplate,
      intervalMinutes,
      jitterMinutes,
      enabled,
      nextSendAt,
    });

    startDowntimeScheduler();
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('[downtime/update] Error:', err);
    return res.status(500).json({ ok: false, error: err?.message || 'Update failed' });
  }
}
