/**
 * /api/login
 *
 * Purpose:
 * - Returns WhatsApp login state:
 *   - ready/authenticated
 *   - qrRequired + qr string (first login only)
 *
 * Credentials:
 * - Validates instanceId + token on every request.
 * - Provide them as query params:
 *   /api/login?instanceId=...&token=...
 */

const { validateCredentials, getLoginInfo } = require('../../lib/whatsapp');

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  try {
    const instanceId = String(req.query.instanceId || req.query.instance_id || '');
    const token = String(req.query.token || req.query.access_token || '');

    const ok = await validateCredentials({ instanceId, token });
    if (!ok) {
      return res.status(401).json({ ok: false, error: 'Invalid instanceId/token' });
    }

    const info = await getLoginInfo(instanceId);

    return res.status(200).json({
      ok: true,
      status: info.ready ? 'READY' : info.qrRequired ? 'QR_REQUIRED' : 'STARTING',
      ...info,
      // Avoid accidentally logging QR in client logs; caller can render it.
    });
  } catch (err) {
    console.error('[login] Error:', err);
    return res.status(500).json({ ok: false, error: err?.message || 'Login status failed' });
  }
}
