/**
 * /api/reset_instance
 *
 * Logout Whatsapp, change instance ID, delete old data.
 */

const {
  createInstanceConfig,
  deleteInstanceConfig,
  resetWhatsAppClient,
  validateCredentials,
} = require('../../lib/whatsapp');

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
    const instance = await createInstanceConfig();

    return res.status(200).json({
      ok: true,
      instance_id: instance.instanceId,
      access_token: instance.token,
      createdAt: instance.createdAt,
    });
  } catch (err) {
    console.error('[reset_instance] Error:', err);
    return res.status(500).json({ ok: false, error: err?.message || 'Reset instance failed' });
  }
}
