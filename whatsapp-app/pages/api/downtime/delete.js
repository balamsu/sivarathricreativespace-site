/**
 * /api/downtime/delete
 */

const { deleteDowntimeSchedule } = require('../../../lib/db');

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  try {
    const body = req.body || {};
    const id = Number(body.id || 0);
    if (!id) return res.status(400).json({ ok: false, error: 'id is required' });

    await deleteDowntimeSchedule(id);
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('[downtime/delete] Error:', err);
    return res.status(500).json({ ok: false, error: err?.message || 'Delete failed' });
  }
}
