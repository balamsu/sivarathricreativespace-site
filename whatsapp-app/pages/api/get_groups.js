/**
 * /api/get_groups
 *
 * Returns groups from the current instance.
 */

const { validateCredentials, getGroups } = require('../../lib/whatsapp');

export default async function handler(req, res) {
  if (req.method !== 'POST' && req.method !== 'GET') {
    res.setHeader('Allow', 'POST, GET');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  try {
    const instanceId = String(req.query.instance_id || req.body?.instance_id || req.query.instanceId || req.body?.instanceId || '');
    const token = String(req.query.access_token || req.body?.access_token || req.query.token || req.body?.token || '');

    const ok = await validateCredentials({ instanceId, token });
    if (!ok) {
      return res.status(401).json({ ok: false, error: 'Invalid instanceId/token' });
    }

    const groups = await getGroups(instanceId);
    return res.status(200).json({ ok: true, groups });
  } catch (err) {
    console.error('[get_groups] Error:', err);
    return res.status(500).json({ ok: false, error: err?.message || 'Get groups failed' });
  }
}
