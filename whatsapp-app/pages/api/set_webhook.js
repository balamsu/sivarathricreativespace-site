/**
 * /api/set_webhook
 *
 * Set webhook to receive events.
 */

const { validateCredentials, writeWebhookConfig } = require('../../lib/whatsapp');

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  try {
    const instanceId = String(req.query.instance_id || req.body?.instance_id || req.query.instanceId || req.body?.instanceId || '');
    const token = String(req.query.access_token || req.body?.access_token || req.query.token || req.body?.token || '');
    const webhookUrl = String(req.query.webhook_url || req.body?.webhook_url || '');
    const enable = String(req.query.enable || req.body?.enable || 'false') === 'true';

    const ok = await validateCredentials({ instanceId, token });
    if (!ok) {
      return res.status(401).json({ ok: false, error: 'Invalid instanceId/token' });
    }

    if (!webhookUrl) {
      return res.status(400).json({ ok: false, error: 'webhook_url is required' });
    }

    await writeWebhookConfig({ enabled: enable, url: webhookUrl });

    return res.status(200).json({
      ok: true,
      webhook_url: webhookUrl,
      enabled: enable,
    });
  } catch (err) {
    console.error('[set_webhook] Error:', err);
    return res.status(500).json({ ok: false, error: err?.message || 'Set webhook failed' });
  }
}
