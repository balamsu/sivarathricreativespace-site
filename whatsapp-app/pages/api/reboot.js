/**
 * /api/reboot
 *
 * Logout and force a new QR (delete auth session).
 */

const { validateCredentials, resetWhatsAppClient } = require('../../lib/whatsapp');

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

    await resetWhatsAppClient({ instanceId, deleteSession: true });

    return res.status(200).json({ ok: true, rebooted: true });
  } catch (err) {
    console.error('[reboot] Error:', err);
    return res.status(500).json({ ok: false, error: err?.message || 'Reboot failed' });
  }
}
