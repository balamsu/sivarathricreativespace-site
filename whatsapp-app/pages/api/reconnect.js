/**
 * /api/reconnect
 *
 * Re-initiate connection to WhatsApp.
 */

const { validateCredentials, resetWhatsAppClient, getWhatsAppClient } = require('../../lib/whatsapp');

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  try {
    const instanceId = String(req.query.instance_id || req.body?.instance_id || req.query.instanceId || req.body?.instanceId || '');
    const token = String(req.query.access_token || req.body?.access_token || req.query.token || req.body?.token || '');

    const ok = await validateCredentials({ instanceId, token });
    if (!ok) {
      return res.status(401).json({ ok: false, error: 'Invalid instanceId/token' });
    }

    await resetWhatsAppClient({ instanceId, deleteSession: false });
    await getWhatsAppClient(instanceId);

    return res.status(200).json({ ok: true, reconnecting: true });
  } catch (err) {
    console.error('[reconnect] Error:', err);
    return res.status(500).json({ ok: false, error: err?.message || 'Reconnect failed' });
  }
}
