/**
 * /api/status
 *
 * Purpose:
 * - Return connection health without exposing the QR code.
 *
 * Requires valid instanceId + token.
 */

const { validateCredentials, getLoginInfo, getClientInfo } = require('../../lib/whatsapp');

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
    const me = await getClientInfo(instanceId);

    const wid = me?.id || null;
    const number = typeof wid === 'string' ? wid.split('@')[0] : null;

    return res.status(200).json({
      ok: true,
      status: info.ready ? 'READY' : info.qrRequired ? 'QR_REQUIRED' : 'STARTING',
      ready: info.ready,
      authenticated: info.authenticated,
      qrRequired: info.qrRequired,
      initInProgress: info.initInProgress,
      initStartedAt: info.initStartedAt,
      lastInitError: info.lastInitError,
      lastAuthFailure: info.lastAuthFailure,
      lastDisconnect: info.lastDisconnect,
      me: me
        ? {
            number,
            wid,
            pushname: me.name || null,
          }
        : null,
    });
  } catch (err) {
    console.error('[status] Error:', err);
    return res.status(500).json({ ok: false, error: err?.message || 'Status failed' });
  }
}
