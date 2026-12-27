/**
 * /api/downtime/run_now
 */

const { forceDowntimeRunNow } = require('../../../lib/db');
const { startDowntimeScheduler } = require('../../../lib/downtime');
const { runScheduleNowById } = require('../../../lib/downtime');

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  try {
    const body = req.body || {};
    const id = Number(body.id || 0);
    if (!id) return res.status(400).json({ ok: false, error: 'id is required' });

    await forceDowntimeRunNow(id);
    startDowntimeScheduler();
    const result = await runScheduleNowById(id);
    if (!result.ok) return res.status(404).json({ ok: false, error: result.error || 'Schedule not found' });

    return res.status(200).json({ ok: true, immediate: true });
  } catch (err) {
    console.error('[downtime/run_now] Error:', err);
    return res.status(500).json({ ok: false, error: err?.message || 'Run failed' });
  }
}
