/**
 * /api/me
 *
 * Purpose:
 * - Return the logged-in WhatsApp account (sender) info.
 *
 * Requires valid instanceId + token.
 */

const { validateCredentials, getClientInfo } = require('../../lib/whatsapp');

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

    const info = await getClientInfo(instanceId);
    if (!info) {
      return res.status(200).json({
        ok: true,
        ready: false,
        authenticated: false,
        me: null,
      });
    }

    const wid = info.id || null;
    const number = typeof wid === 'string' ? wid.split('@')[0] : null;

    return res.status(200).json({
      ok: true,
      ready: true,
      authenticated: true,
      me: {
        number,
        wid,
        pushname: info.name || null,
        platform: null,
      },
    });
  } catch (err) {
    console.error('[me] Error:', err);
    return res.status(500).json({ ok: false, error: err?.message || 'Failed to get account info' });
  }
}
