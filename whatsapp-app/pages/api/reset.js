/**
 * /api/reset
 *
 * Purpose:
 * - Reset the WhatsApp client and optionally delete session files to force a new QR.
 *
 * Security:
 * - Requires valid instanceId + token.
 *
 * Usage:
 * - POST /api/reset?instanceId=...&token=...&deleteSession=1
 */

const { validateCredentials, resetWhatsAppClient } = require('../../lib/whatsapp');

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  try {
    const instanceId = String(req.query.instanceId || req.query.instance_id || '');
    const token = String(req.query.token || req.query.access_token || '');
    const deleteSession = String(req.query.deleteSession || '') === '1';

    const ok = await validateCredentials({ instanceId, token });
    if (!ok) {
      return res.status(401).json({ ok: false, error: 'Invalid instanceId/token' });
    }

    await resetWhatsAppClient({ instanceId, deleteSession });

    return res.status(200).json({
      ok: true,
      reset: true,
      deleteSession,
      note: 'Client reset. Re-open /login to generate a new QR if needed.',
    });
  } catch (err) {
    console.error('[reset] Error:', err);
    return res.status(500).json({ ok: false, error: err?.message || 'Reset failed' });
  }
}
