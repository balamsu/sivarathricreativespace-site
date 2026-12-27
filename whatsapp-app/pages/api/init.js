/**
 * /api/init
 *
 * Purpose:
 * - Generate (on first run) and return the persistent instanceId + token
 *   stored in ./data/app.db.
 * - Also starts the WhatsApp client so QR can be generated promptly.
 *
 * Security note:
 * - This endpoint returns the token. Treat it like a password.
 * - In production you should restrict access to this endpoint (e.g. allow only localhost,
 *   require an admin secret, IP allowlist, etc.).
 */

const { ensureInstanceConfig, getLoginInfo } = require('../../lib/whatsapp');
const { startDowntimeScheduler } = require('../../lib/downtime');

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  try {
    const instance = await ensureInstanceConfig();
    startDowntimeScheduler();

    // Kick off the client initialization so QR/ready events happen.
    // We don't require readiness here; login flow uses /api/login.
    await getLoginInfo(instance.instanceId);

    return res.status(200).json({
      ok: true,
      instanceId: instance.instanceId,
      token: instance.token,
      createdAt: instance.createdAt,
      note: 'Keep token secret. Use /api/login to check QR/ready status.',
    });
  } catch (err) {
    console.error('[init] Error:', err);
    return res.status(500).json({ ok: false, error: err?.message || 'Init failed' });
  }
}
