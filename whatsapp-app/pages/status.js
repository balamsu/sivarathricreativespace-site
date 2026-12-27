/**
 * /status
 *
 * Lightweight UI to show WhatsApp connection health.
 */

import { useEffect, useMemo, useState } from 'react';

function formatDisconnectReason(lastDisconnect) {
  const reason = String(lastDisconnect?.reason || '').trim();
  const message = String(lastDisconnect?.message || '').trim();
  const labels = {
    '401': 'logged out - scan QR again',
    '403': 'forbidden - check account/session',
    '408': 'request timeout - reconnecting',
    '428': 'connection closed - auto reconnect',
    '440': 'connection replaced by another login',
    '500': 'server error - reconnecting',
    '503': 'service unavailable - retrying',
    unknown: 'unknown reason',
  };

  const friendly = labels[reason] || labels.unknown;
  if (!reason) return message ? `${friendly} (${message})` : friendly;
  return message ? `${reason} (${friendly}) - ${message}` : `${reason} (${friendly})`;
}

export default function StatusPage() {
  const [instanceId, setInstanceId] = useState('');
  const [token, setToken] = useState('');
  const [status, setStatus] = useState('INIT');
  const [ready, setReady] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [qrRequired, setQrRequired] = useState(false);
  const [initInProgress, setInitInProgress] = useState(false);
  const [initStartedAt, setInitStartedAt] = useState('');
  const [lastInitError, setLastInitError] = useState(null);
  const [lastAuthFailure, setLastAuthFailure] = useState(null);
  const [lastDisconnect, setLastDisconnect] = useState(null);
  const [me, setMe] = useState(null);
  const [error, setError] = useState('');

  const credsKey = useMemo(() => 'wa_api_creds', []);

  async function initCreds() {
    setError('');
    try {
      const cached = localStorage.getItem(credsKey);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed.instanceId && parsed.token) {
          setInstanceId(parsed.instanceId);
          setToken(parsed.token);
          return;
        }
      }

      const res = await fetch('/api/init');
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Init failed');

      setInstanceId(data.instanceId);
      setToken(data.token);
      localStorage.setItem(
        credsKey,
        JSON.stringify({ instanceId: data.instanceId, token: data.token })
      );
    } catch (err) {
      setError(err?.message || 'Init error');
    }
  }

  async function loadStatus(id, tok) {
    setError('');
    if (!id || !tok) return;

    try {
      const res = await fetch(`/api/status?instanceId=${encodeURIComponent(id)}&token=${encodeURIComponent(tok)}`);
      const contentType = res.headers.get('content-type') || '';
      const data = contentType.includes('application/json') ? await res.json() : null;
      if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);

      setStatus(data.status || 'UNKNOWN');
      setReady(Boolean(data.ready));
      setAuthenticated(Boolean(data.authenticated));
      setQrRequired(Boolean(data.qrRequired));
      setInitInProgress(Boolean(data.initInProgress));
      setInitStartedAt(data.initStartedAt || '');
      setLastInitError(data.lastInitError || null);
      setLastAuthFailure(data.lastAuthFailure || null);
      setLastDisconnect(data.lastDisconnect || null);
      setMe(data.me || null);
    } catch (err) {
      setError(err?.message || 'Status error');
    }
  }

  useEffect(() => {
    if (typeof window === 'undefined') return;
    initCreds();
  }, []);

  useEffect(() => {
    if (!instanceId || !token) return;
    loadStatus(instanceId, token);
    const t = setInterval(() => loadStatus(instanceId, token), 4000);
    return () => clearInterval(t);
  }, [instanceId, token]);

  const styles = {
    page: {
      fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
      padding: 24,
      background: '#f7f7fb',
      minHeight: '100vh',
    },
    container: { maxWidth: 980, margin: '0 auto' },
    card: {
      background: '#fff',
      borderRadius: 12,
      border: '1px solid #e6e6ef',
      padding: 16,
      boxShadow: '0 4px 12px rgba(0,0,0,0.04)',
    },
    badge: (tone) => ({
      display: 'inline-block',
      padding: '4px 10px',
      borderRadius: 999,
      fontSize: 12,
      fontWeight: 600,
      background: tone === 'green' ? '#e6ffed' : tone === 'orange' ? '#fff7e6' : '#f0f0f0',
      color: tone === 'green' ? '#0f5132' : tone === 'orange' ? '#7a4a00' : '#333',
      border: '1px solid #e6e6ef',
    }),
  };

  return (
    <main style={styles.page}>
      <div style={styles.container}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h1 style={{ marginBottom: 8 }}>Connection Status</h1>
            <p style={{ color: '#666', marginTop: 0 }}>
              Live health check for your WhatsApp session (no QR shown).
            </p>
          </div>
          <a href="/login" style={{ textDecoration: 'none', color: '#1f6feb', fontWeight: 600 }}>
            Go to QR Login
          </a>
        </div>

        <section style={styles.card}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
            <div style={styles.badge(authenticated ? 'green' : qrRequired ? 'orange' : 'gray')}>
              {authenticated
                ? 'Connected'
                : qrRequired
                  ? 'QR Required'
                  : initInProgress
                    ? 'Starting...'
                    : 'Not connected'}
            </div>
            <div style={{ color: '#666', fontSize: 12 }}>Status: {status}</div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <div>
              <div style={{ fontSize: 12, color: '#666' }}>Ready</div>
              <div>{ready ? 'Yes' : 'No'}</div>
            </div>
            <div>
              <div style={{ fontSize: 12, color: '#666' }}>Authenticated</div>
              <div>{authenticated ? 'Yes' : 'No'}</div>
            </div>
            <div>
              <div style={{ fontSize: 12, color: '#666' }}>Init In Progress</div>
              <div>{initInProgress ? 'Yes' : 'No'}</div>
            </div>
            <div>
              <div style={{ fontSize: 12, color: '#666' }}>Init Started At</div>
              <div>{initStartedAt || '-'}</div>
            </div>
          </div>

          {me ? (
            <div style={{ marginTop: 12, fontSize: 13, color: '#555' }}>
              <div><strong>Number:</strong> {me.number || '-'}</div>
              <div><strong>Push Name:</strong> {me.pushname || '-'}</div>
              <div><strong>WID:</strong> {me.wid || '-'}</div>
            </div>
          ) : null}

          {lastInitError ? (
            <div style={{ color: 'crimson', marginTop: 8 }}>
              <strong>Init Error:</strong> {lastInitError.message || 'Unknown'}
            </div>
          ) : null}
          {lastAuthFailure ? (
            <div style={{ color: 'crimson', marginTop: 8 }}>
              <strong>Auth Failure:</strong> {lastAuthFailure.message || 'Unknown'}
            </div>
          ) : null}
          {!ready && lastDisconnect ? (
            <div style={{ color: '#b45309', marginTop: 8 }}>
              <strong>Disconnected:</strong> {formatDisconnectReason(lastDisconnect)}
            </div>
          ) : null}
          {error ? <div style={{ color: 'crimson', marginTop: 8 }}>{error}</div> : null}

          <div style={{ marginTop: 12, fontSize: 13, color: '#555' }}>
            <div><strong>Instance ID:</strong> {instanceId || 'loading...'}</div>
            <div><strong>Token:</strong> {token || 'loading...'}</div>
          </div>
        </section>
      </div>
    </main>
  );
}
