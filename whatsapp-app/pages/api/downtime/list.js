/**
 * /api/downtime/list
 */

const { listDowntimeSchedules } = require('../../../lib/db');
const { startDowntimeScheduler } = require('../../../lib/downtime');

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  try {
    startDowntimeScheduler();
    const rows = await listDowntimeSchedules();
    return res.status(200).json({ ok: true, schedules: rows });
  } catch (err) {
    console.error('[downtime/list] Error:', err);
    return res.status(500).json({ ok: false, error: err?.message || 'List failed' });
  }
}
