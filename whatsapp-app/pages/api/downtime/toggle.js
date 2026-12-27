/**
 * /api/downtime/toggle
 */

const { setDowntimeScheduleEnabled } = require('../../../lib/db');
const { startDowntimeScheduler } = require('../../../lib/downtime');

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  try {
    const body = req.body || {};
    const id = Number(body.id || 0);
    const enabled = String(body.enabled ?? '1') !== '0';
    if (!id) return res.status(400).json({ ok: false, error: 'id is required' });

    await setDowntimeScheduleEnabled({ id, enabled });
    startDowntimeScheduler();
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('[downtime/toggle] Error:', err);
    return res.status(500).json({ ok: false, error: err?.message || 'Toggle failed' });
  }
}
