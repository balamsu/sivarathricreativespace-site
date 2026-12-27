/**
 * /api/delete_instance
 *
 * Deletes a specific instance (credentials + session files).
 * Requires valid instanceId + token for that instance.
 */

const { validateCredentials, resetWhatsAppClient, deleteInstanceConfig } = require('../../lib/whatsapp');

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  try {
    const instanceId = String(req.query.instance_id || req.body?.instance_id || req.query.instanceId || req.body?.instanceId || '');
    const token = String(req.query.access_token || req.body?.access_token || req.query.token || req.body?.token || '');

    if (!instanceId || !token) {
      return res.status(400).json({ ok: false, error: 'instanceId and token are required' });
    }

    const ok = await validateCredentials({ instanceId, token });
    if (!ok) {
      return res.status(401).json({ ok: false, error: 'Invalid instanceId/token' });
    }

    await resetWhatsAppClient({ instanceId, deleteSession: true });
    await deleteInstanceConfig(instanceId);

    return res.status(200).json({ ok: true, deleted: true, instanceId });
  } catch (err) {
    console.error('[delete_instance] Error:', err);
    return res.status(500).json({ ok: false, error: err?.message || 'Delete instance failed' });
  }
}
