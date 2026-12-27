/**
 * /api/list_instances
 *
 * Returns all known instances from ./data/app.db.
 */

const { listInstanceConfigs } = require('../../lib/whatsapp');

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  try {
    const instances = await listInstanceConfigs();
    return res.status(200).json({ ok: true, instances });
  } catch (err) {
    console.error('[list_instances] Error:', err);
    return res.status(500).json({ ok: false, error: err?.message || 'List instances failed' });
  }
}
