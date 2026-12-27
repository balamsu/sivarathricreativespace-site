/**
 * /api/downtime/pause_all
 */

const { setAllDowntimeEnabled } = require('../../../lib/db');

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  try {
    const body = req.body || {};
    const enabled = String(body.enabled ?? '0') === '1';
    await setAllDowntimeEnabled(enabled);
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('[downtime/pause_all] Error:', err);
    return res.status(500).json({ ok: false, error: err?.message || 'Pause all failed' });
  }
}
