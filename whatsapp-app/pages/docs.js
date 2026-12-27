/**
 * /docs
 *
 * API documentation page with live instanceId/token and example links.
 */

import { useEffect, useState } from 'react';
import { BRAND_NAME, MESSAGE_FOOTER } from '../lib/brand';

export default function DocsPage() {
  const [baseUrl, setBaseUrl] = useState('');
  const [instanceId, setInstanceId] = useState('');
  const [token, setToken] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    setBaseUrl(window.location.origin);

    fetch('/api/init')
      .then((r) => r.json())
      .then((d) => {
        if (!d.ok) throw new Error(d.error || 'Init failed');
        setInstanceId(d.instanceId);
        setToken(d.token);
      })
      .catch((e) => setError(e?.message || 'Failed to load credentials'));
  }, []);

  const safeInstance = instanceId || 'YOUR_INSTANCE';
  const safeToken = token || 'YOUR_TOKEN';
  const interactiveButtonsExample = {
    title: BRAND_NAME,
    subtitle: 'Choose an option',
    footer: MESSAGE_FOOTER,
    interactiveButtons: [
      {
        name: 'quick_reply',
        buttonParamsJson: JSON.stringify({ display_text: 'Yes', id: 'yes_1' }),
      },
      {
        name: 'cta_url',
        buttonParamsJson: JSON.stringify({ display_text: 'Open Website', url: 'https://example.com' }),
      },
      {
        name: 'cta_call',
        buttonParamsJson: JSON.stringify({ display_text: 'Call Us', id: '+919999999999' }),
      },
    ],
  };

  const groupButtonsExample = [
    { id: 'yes', text: 'Yes' },
    { id: 'no', text: 'No' },
    { id: 'help', text: 'Need help' },
  ];

  const links = {
    createInstance: `${baseUrl}/api/create_instance?access_token=${safeToken}`,
    getQr: `${baseUrl}/api/get_qrcode?instance_id=${safeInstance}&access_token=${safeToken}`,
    status: `${baseUrl}/api/status?instanceId=${safeInstance}&token=${safeToken}`,
    sendText: `${baseUrl}/api/send?number=15551234567&type=text&message=Hello&instance_id=${safeInstance}&access_token=${safeToken}`,
    sendButtons: `${baseUrl}/api/send?number=15551234567&type=buttons&message=Hi&buttons=${encodeURIComponent(JSON.stringify(interactiveButtonsExample))}&instance_id=${safeInstance}&access_token=${safeToken}`,
    sendMedia: `${baseUrl}/api/send?number=15551234567&type=media&message=Hi&media_url=https://example.com/file.jpg&filename=file.jpg&instance_id=${safeInstance}&access_token=${safeToken}`,
    getGroups: `${baseUrl}/api/get_groups?instance_id=${safeInstance}&access_token=${safeToken}`,
    sendGroupText: `${baseUrl}/api/send_group?group_id=12345-67890@g.us&type=text&message=Hello&instance_id=${safeInstance}&access_token=${safeToken}`,
    sendGroupButtons: `${baseUrl}/api/send_group?group_id=12345-67890@g.us&type=buttons&message=Hi&buttons=${encodeURIComponent(JSON.stringify(groupButtonsExample))}&instance_id=${safeInstance}&access_token=${safeToken}`,
    sendGroupMedia: `${baseUrl}/api/send_group?group_id=12345-67890@g.us&type=media&message=Hello&media_url=https://example.com/file.jpg&filename=file.jpg&instance_id=${safeInstance}&access_token=${safeToken}`,
    setWebhook: `${baseUrl}/api/set_webhook?webhook_url=${encodeURIComponent('https://example.com/webhook')}&enable=true&instance_id=${safeInstance}&access_token=${safeToken}`,
    reboot: `${baseUrl}/api/reboot?instance_id=${safeInstance}&access_token=${safeToken}`,
    resetInstance: `${baseUrl}/api/reset_instance`,
    reconnect: `${baseUrl}/api/reconnect?instance_id=${safeInstance}&access_token=${safeToken}`,
  };

  const styles = {
    page: { fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif', padding: 24, background: '#f7f7fb', minHeight: '100vh' },
    container: { maxWidth: 1000, margin: '0 auto' },
    card: { background: '#fff', borderRadius: 12, border: '1px solid #e6e6ef', padding: 16, boxShadow: '0 4px 12px rgba(0,0,0,0.04)' },
    sectionTitle: { marginTop: 0 },
    link: { color: '#1f6feb', wordBreak: 'break-all' },
    code: { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace', background: '#f4f4f8', padding: '2px 6px', borderRadius: 6 },
    pre: {
      background: '#0f172a',
      color: '#e2e8f0',
      padding: 12,
      borderRadius: 8,
      overflowX: 'auto',
      fontSize: 12,
      lineHeight: 1.5,
      margin: '10px 0 0',
    },
  };

  return (
    <main style={styles.page}>
      <div style={styles.container}>
        <h1>API Documentation</h1>
        <p>Use the live instance ID and token below. Links are ready to click.</p>

        <section style={styles.card}>
          <h2 style={styles.sectionTitle}>Credentials</h2>
          {error ? <div style={{ color: 'crimson' }}>{error}</div> : null}
          <div><strong>Instance ID:</strong> <span style={styles.code}>{instanceId || 'loading...'}</span></div>
          <div><strong>Token:</strong> <span style={styles.code}>{token || 'loading...'}</span></div>
        </section>

        <section style={{ ...styles.card, marginTop: 16 }}>
          <h2 style={styles.sectionTitle}>Core Endpoints</h2>
          <ul>
            <li>Create Instance (POST): <a style={styles.link} href={links.createInstance} target="_blank" rel="noreferrer">{links.createInstance}</a></li>
            <li>Get QR (POST/GET): <a style={styles.link} href={links.getQr} target="_blank" rel="noreferrer">{links.getQr}</a></li>
            <li>Status (GET): <a style={styles.link} href={links.status} target="_blank" rel="noreferrer">{links.status}</a></li>
            <li>Send Text (POST/GET): <a style={styles.link} href={links.sendText} target="_blank" rel="noreferrer">{links.sendText}</a></li>
            <li>Send Buttons (POST/GET): <a style={styles.link} href={links.sendButtons} target="_blank" rel="noreferrer">{links.sendButtons}</a></li>
            <li>Send Media (POST/GET): <a style={styles.link} href={links.sendMedia} target="_blank" rel="noreferrer">{links.sendMedia}</a></li>
          </ul>
        </section>

        <section style={{ ...styles.card, marginTop: 16 }}>
          <h2 style={styles.sectionTitle}>Buttons Guide (Clear Format)</h2>
          <p><strong>Important:</strong> <span style={styles.code}>/api/send</span> and <span style={styles.code}>/api/send_group</span> use different button payload formats.</p>

          <h3 style={{ marginBottom: 6 }}>1) Personal chat buttons (<span style={styles.code}>/api/send</span>, <span style={styles.code}>type=buttons</span>)</h3>
          <p>Send <span style={styles.code}>buttons</span> as an object that contains <span style={styles.code}>interactiveButtons</span> array.</p>
          <pre style={styles.pre}>{JSON.stringify(interactiveButtonsExample, null, 2)}</pre>

          <h3 style={{ marginBottom: 6, marginTop: 14 }}>2) Group buttons (<span style={styles.code}>/api/send_group</span>, <span style={styles.code}>type=buttons</span>)</h3>
          <p>Send <span style={styles.code}>buttons</span> as a simple array of objects.</p>
          <pre style={styles.pre}>{JSON.stringify(groupButtonsExample, null, 2)}</pre>

          <h3 style={{ marginBottom: 6, marginTop: 14 }}>3) Interactive + media (personal chat)</h3>
          <p>You can send media with interactive buttons by using <span style={styles.code}>type=media</span> and providing the same interactive button object.</p>

          <h3 style={{ marginBottom: 6, marginTop: 14 }}>Common button names</h3>
          <ul>
            <li><span style={styles.code}>quick_reply</span> - quick choice button</li>
            <li><span style={styles.code}>cta_url</span> - opens a URL</li>
            <li><span style={styles.code}>cta_call</span> - starts a call</li>
            <li><span style={styles.code}>cta_copy</span> - copy text/code button</li>
          </ul>
        </section>

        <section style={{ ...styles.card, marginTop: 16 }}>
          <h2 style={styles.sectionTitle}>Groups</h2>
          <ul>
            <li>Get Groups (POST/GET): <a style={styles.link} href={links.getGroups} target="_blank" rel="noreferrer">{links.getGroups}</a></li>
            <li>Send Group Text (POST/GET): <a style={styles.link} href={links.sendGroupText} target="_blank" rel="noreferrer">{links.sendGroupText}</a></li>
            <li>Send Group Buttons (POST/GET): <a style={styles.link} href={links.sendGroupButtons} target="_blank" rel="noreferrer">{links.sendGroupButtons}</a></li>
            <li>Send Group Media (POST/GET): <a style={styles.link} href={links.sendGroupMedia} target="_blank" rel="noreferrer">{links.sendGroupMedia}</a></li>
          </ul>
        </section>

        <section style={{ ...styles.card, marginTop: 16 }}>
          <h2 style={styles.sectionTitle}>Webhooks & Admin</h2>
          <ul>
            <li>Set Webhook (POST): <a style={styles.link} href={links.setWebhook} target="_blank" rel="noreferrer">{links.setWebhook}</a></li>
            <li>Reboot (POST): <a style={styles.link} href={links.reboot} target="_blank" rel="noreferrer">{links.reboot}</a></li>
            <li>Reset Instance (POST): <a style={styles.link} href={links.resetInstance} target="_blank" rel="noreferrer">{links.resetInstance}</a></li>
            <li>Reconnect (POST): <a style={styles.link} href={links.reconnect} target="_blank" rel="noreferrer">{links.reconnect}</a></li>
          </ul>
          <p>Note: Some endpoints require POST; use an HTTP client or Postman.</p>
        </section>
      </div>
    </main>
  );
}
