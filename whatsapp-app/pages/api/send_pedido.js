/**
 * /api/send_pedido
 *
 * Alias for /api/send (text). Expects same params as the external spec.
 */

const { validateCredentials, sendMessage } = require('../../lib/whatsapp');

export default async function handler(req, res) {
  if (req.method !== 'POST' && req.method !== 'GET') {
    res.setHeader('Allow', 'POST, GET');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  try {
    const instanceId = String(req.query.instance_id || req.body?.instance_id || req.query.instanceId || req.body?.instanceId || '');
    const token = String(req.query.access_token || req.body?.access_token || req.query.token || req.body?.token || '');
    const number = String(req.query.number || req.body?.number || '');
    const message = String(req.query.message || req.body?.message || '');

    const ok = await validateCredentials({ instanceId, token });
    if (!ok) {
      return res.status(401).json({ ok: false, error: 'Invalid instanceId/token' });
    }

    if (!number || !message) {
      return res.status(400).json({ ok: false, error: 'number and message are required' });
    }

    const result = await sendMessage({ instanceId, number, message });

    return res.status(200).json({
      ok: true,
      chatId: result.chatId,
      messageId: result.messageId,
      sentAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error('[send_pedido] Error:', err);
    return res.status(500).json({ ok: false, error: err?.message || 'Send pedido failed' });
  }
}
