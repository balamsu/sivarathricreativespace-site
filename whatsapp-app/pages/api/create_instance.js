/**
 * /api/create_instance
 *
 * Create a new Instance ID (returns new instanceId + token).
 * Compatible with access_token-style API.
 */

const { createInstanceConfig } = require('../../lib/whatsapp');

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  try {
    const instance = await createInstanceConfig();
    return res.status(200).json({
      ok: true,
      instance_id: instance.instanceId,
      access_token: instance.token,
      createdAt: instance.createdAt,
    });
  } catch (err) {
    console.error('[create_instance] Error:', err);
    return res.status(500).json({ ok: false, error: err?.message || 'Create instance failed' });
  }
}
