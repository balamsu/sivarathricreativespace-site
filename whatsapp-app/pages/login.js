/**
 * /login
 *
 * Simple UI to display WhatsApp login status and QR code.
 *
 * This page:
 * - Calls /api/init once to ensure instanceId + token exist
 * - Uses the server's instance list (./data/app.db)
 * - Polls /api/login every few seconds
 * - Renders QR if required
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { MESSAGE_FOOTER } from '../lib/brand';
import QRCode from 'qrcode';

function formatDisconnectReason(lastDisconnect) {
  const reason = String(lastDisconnect?.reason || '').trim();
  const message = String(lastDisconnect?.message || '').trim();
  const labels = {
    '401': 'logged out - scan QR again',
    '403': 'forbidden - check account/session',
    '405': 'connection rejected - retrying with latest protocol version',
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

export default function LoginPage() {
  const [instanceId, setInstanceId] = useState('');
  const [token, setToken] = useState('');
  const [status, setStatus] = useState('INIT');
  const [ready, setReady] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [qrRequired, setQrRequired] = useState(false);
  const [qr, setQr] = useState('');
  const [qrAt, setQrAt] = useState('');
  const [qrLastRenderAt, setQrLastRenderAt] = useState(0);
  const [initInProgress, setInitInProgress] = useState(false);
  const [initStartedAt, setInitStartedAt] = useState('');
  const [lastInitError, setLastInitError] = useState(null);
  const [lastAuthFailure, setLastAuthFailure] = useState(null);
  const [lastDisconnect, setLastDisconnect] = useState(null);
  const [me, setMe] = useState(null);
  const [startingSince, setStartingSince] = useState(0);
  const [autoHealAttempted, setAutoHealAttempted] = useState(false);
  const [error, setError] = useState('');
  const [sendNumber, setSendNumber] = useState('');
  const [sendMessage, setSendMessage] = useState('');
  const [sendStatus, setSendStatus] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [sendStatusVisible, setSendStatusVisible] = useState(false);
  const [sendFile, setSendFile] = useState(null);
  const [sendFileName, setSendFileName] = useState('');
  const [includeButtons, setIncludeButtons] = useState(false);
  const [btnUrlLabel, setBtnUrlLabel] = useState('Visit Website');
  const [btnUrlValue, setBtnUrlValue] = useState('');
  const [btnCallLabel, setBtnCallLabel] = useState('Call Us');
  const [btnCallNumber, setBtnCallNumber] = useState('');
  const [btnReplyLabel, setBtnReplyLabel] = useState('');
  const [btnFooter, setBtnFooter] = useState(MESSAGE_FOOTER);
  const [instances, setInstances] = useState([]);
  const [instanceMeta, setInstanceMeta] = useState({});

  const canvasRef = useRef(null);
  const fileInputRef = useRef(null);

  const activeInstanceKey = useMemo(() => 'wa_active_instance', []);
  const instanceMetaKey = useMemo(() => 'wa_instance_meta', []);

  function readInstanceMeta() {
    try {
      const raw = localStorage.getItem(instanceMetaKey);
      const map = raw ? JSON.parse(raw) : {};
      return map && typeof map === 'object' ? map : {};
    } catch {
      return {};
    }
  }

  function writeInstanceMeta(map) {
    localStorage.setItem(instanceMetaKey, JSON.stringify(map));
  }

  function syncInstances(list) {
    setInstances(list);
  }

  function syncInstanceMeta(map) {
    setInstanceMeta(map);
    writeInstanceMeta(map);
  }

  function addOrUpdateInstance(list, item) {
    const next = [...list];
    const idx = next.findIndex((i) => i.instanceId === item.instanceId);
    if (idx >= 0) {
      next[idx] = { ...next[idx], ...item };
    } else {
      next.push(item);
    }
    return next;
  }

  function setActiveInstance(id, tok) {
    setInstanceId(id);
    setToken(tok);
    localStorage.setItem(activeInstanceKey, id);
  }

  async function fetchServerInstances() {
    try {
      const res = await fetch('/api/list_instances');
      const contentType = res.headers.get('content-type') || '';
      const data = contentType.includes('application/json') ? await res.json() : null;
      if (!res.ok) return [];
      const list = Array.isArray(data?.instances) ? data.instances : [];
      return list
        .filter((item) => item?.instanceId && item?.token)
        .map((item) => ({
          instanceId: String(item.instanceId),
          token: String(item.token),
          createdAt: item.createdAt || null,
        }));
    } catch {
      return [];
    }
  }

  async function initCreds() {
    setError('');
    try {
      const serverList = await fetchServerInstances();
      if (serverList.length > 0) {
        syncInstances(serverList);
        const storedMeta = readInstanceMeta();
        setInstanceMeta(storedMeta);
        const activeId = localStorage.getItem(activeInstanceKey) || '';
        const active = serverList.find((i) => i.instanceId === activeId) || serverList[0];
        if (active?.instanceId && active?.token) {
          setActiveInstance(active.instanceId, active.token);
          return;
        }
      }

      const res = await fetch('/api/init');
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Init failed');

      const next = addOrUpdateInstance(serverList, {
        instanceId: data.instanceId,
        token: data.token,
        createdAt: data.createdAt || null,
      });
      syncInstances(next);
      setActiveInstance(data.instanceId, data.token);
    } catch (err) {
      setError(err?.message || 'Init error');
    }
  }

  async function loadLoginStatus(id, tok) {
    setError('');
    if (!id || !tok) return;

    try {
      const res = await fetch(`/api/login?instanceId=${encodeURIComponent(id)}&token=${encodeURIComponent(tok)}`);
      const contentType = res.headers.get('content-type') || '';
      const data = contentType.includes('application/json') ? await res.json() : null;
      if (!res.ok) {
        const fallback = data?.error || `HTTP ${res.status}`;
        throw new Error(fallback);
      }

      setStatus(data.status || 'UNKNOWN');
      const isReadyNow = Boolean(data.ready);
      const isAuthedNow = Boolean(data.authenticated);
      setReady(isReadyNow);
      setAuthenticated(isAuthedNow);
      setQrRequired(Boolean(data.qrRequired));
      // Keep last known QR to avoid flicker; throttle updates.
      if (data.qr) {
        const now = Date.now();
        const shouldUpdate = !qr || now - qrLastRenderAt > 7000;
        if (shouldUpdate) {
          setQr(data.qr);
          setQrAt(data.qrAt || '');
          setQrLastRenderAt(now);
        }
      } else if (data.ready || data.authenticated) {
        setQr('');
        setQrAt('');
        setQrLastRenderAt(0);
      }
      setInitInProgress(Boolean(data.initInProgress));
      setInitStartedAt(data.initStartedAt || '');
      setLastInitError(data.lastInitError || null);
      setLastAuthFailure(data.lastAuthFailure || null);
      setLastDisconnect(data.lastDisconnect || null);

      if (isReadyNow || isAuthedNow) {
        await loadMe(id, tok);
      } else {
        setMe(null);
      }

      if (data.status === 'STARTING') {
        setStartingSince((prev) => (prev ? prev : Date.now()));
      } else {
        setStartingSince(0);
        setAutoHealAttempted(false);
      }
    } catch (err) {
      setError(err?.message || 'Login error');
    }
  }

  async function loadMe(id, tok) {
    try {
      const res = await fetch(`/api/me?instanceId=${encodeURIComponent(id)}&token=${encodeURIComponent(tok)}`);
      const contentType = res.headers.get('content-type') || '';
      const data = contentType.includes('application/json') ? await res.json() : null;
      if (!res.ok) return;
      setMe(data?.me || null);
      if (data?.me) {
        const next = { ...readInstanceMeta(), [id]: data.me };
        syncInstanceMeta(next);
      }
    } catch {
      // Ignore to avoid noisy UI; login status is still primary.
    }
  }

  async function reconnectNow() {
    setError('');
    if (!instanceId || !token) return;
    try {
      await fetch(
        `/api/reconnect?instance_id=${encodeURIComponent(instanceId)}&access_token=${encodeURIComponent(token)}`,
        { method: 'POST' }
      );
      await loadLoginStatus(instanceId, token);
    } catch (err) {
      setError(err?.message || 'Reconnect error');
    }
  }

  async function resetSession() {
    setError('');
    if (!instanceId || !token) return;

    try {
      await fetch(
        `/api/reset?instanceId=${encodeURIComponent(instanceId)}&token=${encodeURIComponent(token)}&deleteSession=1`,
        { method: 'POST' }
      );
      // Re-init client after reset
      await loadLoginStatus(instanceId, token);
    } catch (err) {
      setError(err?.message || 'Reset error');
    }
  }

  async function resetInstance() {
    setError('');
    try {
      const res = await fetch('/api/reset_instance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          instanceId,
          token,
          instance_id: instanceId,
          access_token: token,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Reset instance failed');

      const newInstanceId = data.instance_id || data.instanceId || '';
      const newToken = data.access_token || data.token || '';

      const current = instances.filter((i) => i.instanceId !== instanceId);
      const next = addOrUpdateInstance(current, {
        instanceId: newInstanceId,
        token: newToken,
        createdAt: data.createdAt || null,
      });
      syncInstances(next);
      const metaMap = readInstanceMeta();
      delete metaMap[instanceId];
      delete metaMap[newInstanceId];
      syncInstanceMeta(metaMap);
      setActiveInstance(newInstanceId, newToken);
      // Force new QR after instance reset
      await fetch(
        `/api/reboot?instance_id=${encodeURIComponent(newInstanceId)}&access_token=${encodeURIComponent(newToken)}`,
        { method: 'POST' }
      );
      setSendStatus('Instance reset. New credentials loaded.');
    } catch (err) {
      setError(err?.message || 'Reset instance error');
    }
  }

  async function createNewLogin() {
    setError('');
    setSendStatus('');
    try {
      const res = await fetch('/api/create_instance', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Create instance failed');

      const newInstanceId = data.instance_id || data.instanceId || '';
      const newToken = data.access_token || data.token || '';

      const next = addOrUpdateInstance(instances, {
        instanceId: newInstanceId,
        token: newToken,
        createdAt: data.createdAt || null,
      });
      syncInstances(next);
      setActiveInstance(newInstanceId, newToken);

      await loadLoginStatus(newInstanceId, newToken);
      setSendStatus('New instance created. Scan the QR for this device.');
    } catch (err) {
      setError(err?.message || 'Create instance error');
    }
  }

  async function refreshAllIdentities() {
    setError('');
    setSendStatus('');
    const serverList = await fetchServerInstances();
    if (serverList.length > 0) {
      syncInstances(serverList);
    }
    const list = serverList.length ? serverList : instances;
    if (!list.length) return;

    const nextMeta = { ...readInstanceMeta() };
    for (const item of list) {
      if (!item?.instanceId || !item?.token) continue;
      try {
        const res = await fetch(
          `/api/me?instanceId=${encodeURIComponent(item.instanceId)}&token=${encodeURIComponent(item.token)}`
        );
        const contentType = res.headers.get('content-type') || '';
        const data = contentType.includes('application/json') ? await res.json() : null;
        if (res.ok && data?.me) {
          nextMeta[item.instanceId] = data.me;
        }
      } catch {
        // Keep existing cached identity if refresh fails.
      }
    }

    syncInstanceMeta(nextMeta);
    setSendStatus('Identities refreshed.');
  }

  function switchInstance(target) {
    if (!target?.instanceId || !target?.token) return;
    setSendStatus('');
    setError('');
    setActiveInstance(target.instanceId, target.token);
  }

  async function removeInstance(target) {
    if (!target?.instanceId || !target?.token) return;
    setError('');
    setSendStatus('');
    try {
      const res = await fetch('/api/delete_instance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          instanceId: target.instanceId,
          token: target.token,
          instance_id: target.instanceId,
          access_token: target.token,
        }),
      });
      const data = await res.json();
      if (!res.ok && res.status !== 401) throw new Error(data?.error || 'Delete instance failed');

      const next = instances.filter((i) => i.instanceId !== target.instanceId);
      syncInstances(next);
      const metaMap = readInstanceMeta();
      delete metaMap[target.instanceId];
      syncInstanceMeta(metaMap);
      if (target.instanceId === instanceId) {
        const nextActive = next[0];
        if (nextActive?.instanceId && nextActive?.token) {
          setActiveInstance(nextActive.instanceId, nextActive.token);
        } else {
          setInstanceId('');
          setToken('');
          localStorage.removeItem(activeInstanceKey);
        }
      }
      setSendStatus(res.status === 401 ? 'Stale instance removed from list.' : 'Instance deleted.');
    } catch (err) {
      setError(err?.message || 'Delete instance error');
    }
  }

  function buildTestButtonsPayload() {
    if (!includeButtons) return null;
    const interactiveButtons = [];
    if (btnUrlLabel.trim() && btnUrlValue.trim()) {
      interactiveButtons.push({
        name: 'cta_url',
        buttonParamsJson: JSON.stringify({
          display_text: btnUrlLabel.trim(),
          url: btnUrlValue.trim(),
          merchant_url: btnUrlValue.trim(),
        }),
      });
    }
    if (btnCallLabel.trim() && btnCallNumber.trim()) {
      interactiveButtons.push({
        name: 'cta_call',
        buttonParamsJson: JSON.stringify({
          display_text: btnCallLabel.trim(),
          phone_number: btnCallNumber.trim(),
        }),
      });
    }
    if (btnReplyLabel.trim()) {
      interactiveButtons.push({
        name: 'quick_reply',
        buttonParamsJson: JSON.stringify({
          display_text: btnReplyLabel.trim(),
          id: 'quick_test_1',
        }),
      });
    }
    if (!interactiveButtons.length) return null;
    return {
      footer: btnFooter.trim() || undefined,
      interactiveButtons,
    };
  }

  async function sendTextMessage() {
    setError('');
    setSendStatus('');
    if (!instanceId || !token) {
      setError('Missing instanceId/token');
      return;
    }
    if (!sendNumber) {
      setError('Customer number is required');
      return;
    }
    const buttonsPayload = buildTestButtonsPayload();
    if (includeButtons && !buttonsPayload) {
      setError('Fill at least one button field or uncheck Include buttons');
      return;
    }
    if (buttonsPayload && !sendFile && !sendMessage.trim()) {
      setError('Message text is required when sending buttons');
      return;
    }
    if (!sendMessage && !sendFile) {
      setError('Message or attachment is required');
      return;
    }

    try {
      setIsSending(true);
      let res = null;

      if (sendFile) {
        const form = new FormData();
        form.append('instanceId', instanceId);
        form.append('token', token);
        form.append('number', sendNumber);
        form.append('message', sendMessage || '');
        form.append('type', 'media');
        form.append('file', sendFile);
        form.append('filename', sendFile.name || sendFileName || 'file');
        if (buttonsPayload) {
          form.append('buttons', JSON.stringify(buttonsPayload));
        }

        res = await fetch('/api/send', {
          method: 'POST',
          body: form,
        });
      } else {
        const payload = {
          instanceId,
          token,
          number: sendNumber,
          message: sendMessage,
        };
        if (buttonsPayload) {
          payload.type = 'buttons';
          payload.buttons = buttonsPayload;
        }
        res = await fetch('/api/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
      }

      const contentType = res.headers.get('content-type') || '';
      const data = contentType.includes('application/json') ? await res.json() : null;
      if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);

      setSendStatus('Message sent successfully');
      setSendStatusVisible(true);
      setSendMessage('');
      setSendFile(null);
      setSendFileName('');
      if (fileInputRef.current) fileInputRef.current.value = '';
    } catch (err) {
      setError(err?.message || 'Send error');
    } finally {
      setIsSending(false);
    }
  }

  // Initialize credentials on first load.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    initCreds();
  }, []);

  // Poll login status.
  useEffect(() => {
    if (!instanceId || !token) return;

    loadLoginStatus(instanceId, token);
    const t = setInterval(() => loadLoginStatus(instanceId, token), 3500);
    return () => clearInterval(t);
  }, [instanceId, token]);

  // Auto-heal if stuck in STARTING for too long
  useEffect(() => {
    if (!startingSince || autoHealAttempted) return;
    if (Date.now() - startingSince > 15000) {
      setAutoHealAttempted(true);
      reconnectNow();
    }
  }, [startingSince, autoHealAttempted]);

  // Auto-clear send status after a short delay.
  useEffect(() => {
    if (!sendStatus) return;
    setSendStatusVisible(true);
    const fade = setTimeout(() => setSendStatusVisible(false), 2400);
    const clear = setTimeout(() => setSendStatus(''), 3000);
    return () => {
      clearTimeout(fade);
      clearTimeout(clear);
    };
  }, [sendStatus]);

  // Render QR to canvas.
  useEffect(() => {
    if (!canvasRef.current) return;
    if (!qrRequired || !qr) return;

    QRCode.toCanvas(canvasRef.current, qr, { width: 256, margin: 1 }, (err) => {
      if (err) setError(err?.message || 'Failed to render QR');
    });
  }, [qrRequired, qr]);

  const styles = {
    page: {
      fontFamily: '"Space Grotesk", "Segoe UI", Tahoma, sans-serif',
      padding: 24,
      background:
        'radial-gradient(1200px 600px at 10% 5%, #fff1e6 0%, #f7f7fb 45%, #eef5ff 100%)',
      minHeight: '100vh',
    },
    container: {
      maxWidth: 980,
      margin: '0 auto',
    },
    grid: {
      display: 'grid',
      gridTemplateColumns: '1.1fr 0.9fr',
      gap: 16,
    },
    card: {
      background: '#fff',
      borderRadius: 12,
      border: '1px solid #e6e6ef',
      padding: 16,
      boxShadow: '0 10px 24px rgba(18, 21, 34, 0.06)',
    },
    instanceCard: {
      border: '1px solid #e6e6ef',
      borderRadius: 12,
      padding: 12,
      background: '#fff',
      display: 'grid',
      gap: 8,
      boxShadow: '0 6px 16px rgba(18, 21, 34, 0.04)',
    },
    instanceCardActive: {
      borderColor: '#b6d5ff',
      background: 'linear-gradient(180deg, #f7fbff 0%, #eef6ff 100%)',
    },
    instanceHeader: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    instancePill: {
      fontSize: 11,
      fontWeight: 700,
      textTransform: 'uppercase',
      letterSpacing: 0.6,
      padding: '4px 8px',
      borderRadius: 999,
      border: '1px solid #dbe9ff',
      background: '#e9f2ff',
      color: '#1a5fd6',
    },
    instanceKey: {
      fontSize: 12,
      color: '#666',
      textTransform: 'uppercase',
      letterSpacing: 0.4,
    },
    instanceValue: {
      fontWeight: 600,
      wordBreak: 'break-all',
    },
    badge: (tone) => ({
      display: 'inline-block',
      padding: '4px 10px',
      borderRadius: 999,
      fontSize: 12,
      fontWeight: 600,
      background: tone === 'green' ? '#e6ffed' : tone === 'orange' ? '#fff4db' : '#f4f6fb',
      color: tone === 'green' ? '#0f5132' : tone === 'orange' ? '#7a4a00' : '#334155',
      border: tone === 'green' ? '1px solid #bfe7cf' : tone === 'orange' ? '1px solid #ffd38d' : '1px solid #e2e8f0',
    }),
    statRow: {
      display: 'grid',
      gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
      gap: 8,
      marginTop: 12,
    },
    statCard: {
      borderRadius: 10,
      border: '1px solid #e6e6ef',
      background: '#fafbff',
      padding: 10,
      display: 'grid',
      gap: 4,
    },
    infoRow: {
      display: 'grid',
      gridTemplateColumns: '1fr 1fr',
      gap: 8,
    },
    qrCard: {
      border: '1px dashed #cbd5f5',
      borderRadius: 16,
      padding: 16,
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      minWidth: 256,
      minHeight: 256,
      background: 'linear-gradient(180deg, #ffffff 0%, #f6f7ff 100%)',
      color: '#64748b',
    },
    label: { fontSize: 12, color: '#666', marginBottom: 4 },
    input: {
      boxSizing: 'border-box',
      width: '100%',
      padding: '10px 12px',
      borderRadius: 10,
      border: '1px solid #ddd',
      background: '#fbfbfd',
      height: 44,
    },
    textarea: {
      boxSizing: 'border-box',
      width: '100%',
      padding: '10px 44px 10px 12px',
      borderRadius: 10,
      border: '1px solid #ddd',
      background: '#fbfbfd',
      height: 84,
      resize: 'none',
      maxWidth: '100%',
    },
    messageWrap: {
      position: 'relative',
    },
    attachButton: {
      position: 'absolute',
      right: 8,
      bottom: 8,
      height: 28,
      padding: '0 10px',
      borderRadius: 999,
      border: '1px solid #d9e2f2',
      background: '#fff',
      color: '#1f2937',
      fontSize: 12,
      fontWeight: 600,
      cursor: 'pointer',
      boxShadow: '0 4px 10px rgba(15, 23, 42, 0.08)',
    },
    button: {
      padding: '10px 14px',
      borderRadius: 8,
      border: '1px solid #1f6feb',
      background: 'linear-gradient(180deg, #2a7bff 0%, #1f6feb 100%)',
      color: '#fff',
      fontWeight: 600,
      cursor: 'pointer',
      boxShadow: '0 6px 16px rgba(31, 111, 235, 0.2)',
    },
    secondaryButton: {
      padding: '8px 12px',
      borderRadius: 8,
      border: '1px solid #d9e2f2',
      background: '#ffffff',
      color: '#1f2937',
      fontWeight: 600,
      cursor: 'pointer',
      boxShadow: '0 4px 10px rgba(15, 23, 42, 0.06)',
    },
    navButton: {
      padding: '8px 12px',
      borderRadius: 999,
      border: '1px solid #d9e2f2',
      background: '#fff',
      color: '#1f2937',
      fontWeight: 600,
      cursor: 'pointer',
      boxShadow: '0 4px 10px rgba(15, 23, 42, 0.06)',
    },
  };

  return (
    <main style={styles.page}>
      <style jsx global>{`
        @keyframes wa-spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
        @media (prefers-reduced-motion: reduce) {
          .wa-spinner { animation: none !important; }
        }
      `}</style>
      <div style={styles.container}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16 }}>
          <div>
            <h1 style={{ marginBottom: 8 }}>WhatsApp Login</h1>
            <p style={{ color: '#666', marginTop: 0 }}>
              Manage your WhatsApp session and send messages via API.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            <a href="/status" className="nav-button" style={{ ...styles.navButton, textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}>
              Status
            </a>
            <a href="/bulk" className="nav-button" style={{ ...styles.navButton, textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}>
              Bulk
            </a>
            <a href="/docs" className="nav-button" style={{ ...styles.navButton, textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}>
              Docs
            </a>
            <a href="/downtime" className="nav-button" style={{ ...styles.navButton, textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}>
              Downtime
            </a>
            <button
              onClick={async () => {
                await fetch('/api/auth/logout', { method: 'POST' });
                window.location.href = '/prelogin';
              }}
              className="nav-button"
              style={styles.navButton}
            >
              Logout
            </button>
          </div>
        </div>

        <div style={styles.grid}>
          <div style={{ display: 'grid', gap: 16 }}>
            <section style={styles.card}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                <h2 style={{ margin: 0, fontSize: 18 }}>Instances</h2>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    onClick={refreshAllIdentities}
                    className="btn-secondary"
                    style={styles.secondaryButton}
                    title="Refresh logged-in identities for all instances"
                  >
                    Refresh identities
                  </button>
                  <button
                    onClick={createNewLogin}
                    className="btn-secondary"
                    style={styles.secondaryButton}
                    title="Create a new instance for another device login"
                  >
                    New login / device
                  </button>
                </div>
              </div>
              {instances.length === 0 ? (
                <div style={{ color: '#666', fontSize: 13 }}>No instances yet.</div>
              ) : (
                <div style={{ display: 'grid', gap: 10 }}>
                  {instances.map((item) => {
                    const isActive = item.instanceId === instanceId;
                    return (
                      <div
                        key={item.instanceId}
                        style={{
                          ...styles.instanceCard,
                          ...(isActive ? styles.instanceCardActive : null),
                        }}
                      >
                        <div style={styles.instanceHeader}>
                          <div style={styles.instanceKey}>Instance</div>
                          {isActive ? <span style={styles.instancePill}>Active</span> : null}
                        </div>
                        <div style={styles.instanceValue}>{item.instanceId}</div>
                        <div style={styles.instanceKey}>Token</div>
                        <div style={{ fontSize: 12, wordBreak: 'break-all' }}>{item.token}</div>
                        <div style={{ fontSize: 12, color: '#666' }}>Logged in as</div>
                        {isActive && me ? (
                          <div style={{ fontSize: 12, wordBreak: 'break-all' }}>
                            {me.pushname || '-'} ({me.number || 'unknown'})
                          </div>
                        ) : instanceMeta[item.instanceId] ? (
                          <div style={{ fontSize: 12, wordBreak: 'break-all' }}>
                            {instanceMeta[item.instanceId]?.pushname || '-'} ({instanceMeta[item.instanceId]?.number || 'unknown'})
                          </div>
                        ) : (
                          <div style={{ fontSize: 12, color: '#999' }}>Unknown</div>
                        )}

                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
                          <button
                            onClick={() => switchInstance(item)}
                            className="btn-secondary"
                            style={styles.secondaryButton}
                            disabled={isActive}
                            title="Switch to this instance"
                          >
                            {isActive ? 'Selected' : 'Select'}
                          </button>
                          <button
                            onClick={() => removeInstance(item)}
                            className="btn-secondary"
                            style={styles.secondaryButton}
                            title="Remove from list (does not delete server session)"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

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
              <div style={{ color: '#666', fontSize: 12 }}>
                Status: {status}
              </div>
            </div>

            <div style={styles.statRow}>
              <div style={styles.statCard}>
                <div style={styles.label}>Ready</div>
                <div style={{ fontWeight: 600 }}>{ready ? 'Yes' : 'No'}</div>
              </div>
              <div style={styles.statCard}>
                <div style={styles.label}>Authenticated</div>
                <div style={{ fontWeight: 600 }}>{authenticated ? 'Yes' : 'No'}</div>
              </div>
              <div style={styles.statCard}>
                <div style={styles.label}>Init In Progress</div>
                <div style={{ fontWeight: 600 }}>{initInProgress ? 'Yes' : 'No'}</div>
              </div>
              <div style={styles.statCard}>
                <div style={styles.label}>QR Generated At</div>
                <div style={{ fontWeight: 600 }}>{qrAt || '-'}</div>
              </div>
            </div>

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
              <div style={styles.infoRow}>
                <div>
                  <div style={styles.label}>Instance ID</div>
                  <div style={{ fontWeight: 600 }}>{instanceId || 'loading...'}</div>
                </div>
                <div>
                  <div style={styles.label}>Token</div>
                  <div style={{ fontWeight: 600, wordBreak: 'break-all' }}>{token || 'loading...'}</div>
                </div>
              </div>
              {authenticated && me ? (
                <div style={{ marginTop: 10, ...styles.infoRow }}>
                  <div>
                    <div style={styles.label}>Logged in as</div>
                    <div style={{ fontWeight: 600 }}>{me.pushname || '-'}</div>
                  </div>
                  <div>
                    <div style={styles.label}>Number</div>
                    <div style={{ fontWeight: 600 }}>{me.number || '-'}</div>
                  </div>
                  <div>
                    <div style={styles.label}>WID</div>
                    <div style={{ fontWeight: 600, wordBreak: 'break-all' }}>{me.wid || '-'}</div>
                  </div>
                </div>
              ) : null}
            </div>

            <div style={{ marginTop: 12 }}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  onClick={resetSession}
                  className="btn-secondary"
                  style={styles.secondaryButton}
                  title="Deletes the WhatsApp session and forces a new QR scan"
                >
                  Reset session (new QR)
                </button>
                <button
                  onClick={reconnectNow}
                  className="btn-secondary"
                  style={styles.secondaryButton}
                  title="Reconnects the socket without deleting session files"
                >
                  Reconnect socket
                </button>
                <button
                  onClick={resetInstance}
                  className="btn-secondary"
                  style={styles.secondaryButton}
                  title="Generates a new API instance ID/token and forces a new QR"
                >
                  Reset API credentials
                </button>
              </div>
            </div>
            </section>
          </div>

          <section style={styles.card}>
            {qrRequired ? (
              <>
                <h2 style={{ marginTop: 0 }}>Scan this QR code</h2>
                <p style={{ color: '#666' }}>WhatsApp → Linked devices → Link a device.</p>
                <div style={styles.qrCard}>
                  {qr ? (
                    <canvas ref={canvasRef} />
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
                      <div
                        style={{
                          width: 32,
                          height: 32,
                          border: '3px solid #ddd',
                          borderTopColor: '#1f6feb',
                          borderRadius: '50%',
                          animation: 'wa-spin 1s linear infinite',
                          willChange: 'transform',
                        }}
                        className="wa-spinner"
                      />
                      <div>Generating QR...</div>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <>
                <h2 style={{ marginTop: 0 }}>
                  {ready || authenticated ? 'QR not required' : 'Waiting for QR code...'}
                </h2>
                <p style={{ color: '#666' }}>
                  {ready || authenticated
                    ? 'WhatsApp is connected. Keep this page open; it auto-refreshes.'
                    : lastDisconnect?.reason === '405'
                      ? 'WhatsApp rejected the connection (405). Retrying with updated session or click Force QR below.'
                      : 'Connecting to WhatsApp. Keep this page open; it auto-refreshes.'}
                </p>
                <button
                  onClick={async () => {
                    if (!instanceId || !token) return;
                    await fetch(
                      `/api/reboot?instance_id=${encodeURIComponent(instanceId)}&access_token=${encodeURIComponent(token)}`,
                      { method: 'POST' }
                    );
                    await loadLoginStatus(instanceId, token);
                  }}
                  className="btn-secondary"
                  style={styles.secondaryButton}
                >
                  Force QR (reboot session)
                </button>
              </>
            )}
          </section>
        </div>

        <section style={{ ...styles.card, marginTop: 16 }}>
          <h2 style={{ marginTop: 0 }}>Send Message</h2>
          <div className="send-grid">
            <div style={{ display: 'grid', gap: 6 }}>
              <div style={styles.label}>Customer Number</div>
                <input
                  type="text"
                  placeholder="e.g. 919876543210 (include country code)"
                  value={sendNumber}
                  onChange={(e) => setSendNumber(e.target.value)}
                  style={styles.input}
                />
            </div>
            <div style={{ display: 'grid', gap: 6 }}>
              <div style={styles.label}>Message</div>
              <div style={styles.messageWrap}>
                <textarea
                  placeholder="Type your message"
                  value={sendMessage}
                  onChange={(e) => setSendMessage(e.target.value)}
                  rows={3}
                  style={styles.textarea}
                />
                <button
                  type="button"
                  style={styles.attachButton}
                  onClick={() => fileInputRef.current && fileInputRef.current.click()}
                  title="Attach a file"
                >
                  Attach
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const file = e.target.files && e.target.files[0] ? e.target.files[0] : null;
                    setSendFile(file);
                    setSendFileName(file?.name || '');
                  }}
                />
              </div>
            </div>
          </div>
          <div style={{ marginTop: 10, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
            {sendFileName ? (
              <span style={{ fontSize: 12, color: '#334155' }}>Attachment: {sendFileName}</span>
            ) : (
              <span style={{ fontSize: 12, color: '#94a3b8' }}>No attachment selected</span>
            )}
            {sendFile ? (
              <button
                type="button"
                className="btn-secondary"
                style={styles.secondaryButton}
                onClick={() => {
                  setSendFile(null);
                  setSendFileName('');
                  if (fileInputRef.current) fileInputRef.current.value = '';
                }}
              >
                Remove file
              </button>
            ) : null}
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#334155', cursor: 'pointer', marginLeft: 'auto' }}>
              <input
                type="checkbox"
                checked={includeButtons}
                onChange={(e) => setIncludeButtons(e.target.checked)}
              />
              Include buttons (test)
            </label>
          </div>
          {includeButtons ? (
            <div style={{ marginTop: 12, padding: 12, borderRadius: 10, border: '1px solid #dbe9ff', background: '#f8fbff', display: 'grid', gap: 10 }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: '#1e3a8a' }}>
                Interactive Buttons Test (optional per button — leave blank to omit)
              </div>
              <div className="send-grid">
                <div style={{ display: 'grid', gap: 6 }}>
                  <div style={styles.label}>URL Button Text</div>
                  <input type="text" value={btnUrlLabel} onChange={(e) => setBtnUrlLabel(e.target.value)} placeholder="Visit Website" style={styles.input} />
                </div>
                <div style={{ display: 'grid', gap: 6 }}>
                  <div style={styles.label}>URL Link</div>
                  <input type="text" value={btnUrlValue} onChange={(e) => setBtnUrlValue(e.target.value)} placeholder="https://example.com" style={styles.input} />
                </div>
              </div>
              <div className="send-grid">
                <div style={{ display: 'grid', gap: 6 }}>
                  <div style={styles.label}>Call Button Text</div>
                  <input type="text" value={btnCallLabel} onChange={(e) => setBtnCallLabel(e.target.value)} placeholder="Call Us" style={styles.input} />
                </div>
                <div style={{ display: 'grid', gap: 6 }}>
                  <div style={styles.label}>Call Phone Number</div>
                  <input type="text" value={btnCallNumber} onChange={(e) => setBtnCallNumber(e.target.value)} placeholder="+919999999999" style={styles.input} />
                </div>
              </div>
              <div className="send-grid">
                <div style={{ display: 'grid', gap: 6 }}>
                  <div style={styles.label}>Quick Reply Button Text</div>
                  <input type="text" value={btnReplyLabel} onChange={(e) => setBtnReplyLabel(e.target.value)} placeholder="Optional quick reply label" style={styles.input} />
                </div>
                <div style={{ display: 'grid', gap: 6 }}>
                  <div style={styles.label}>Footer</div>
                  <input type="text" value={btnFooter} onChange={(e) => setBtnFooter(e.target.value)} placeholder="Footer text" style={styles.input} />
                </div>
              </div>
            </div>
          ) : null}
          <div style={{ marginTop: 12, display: 'flex', alignItems: 'center', gap: 12 }}>
            <button
              onClick={sendTextMessage}
              className="btn-primary"
              style={styles.button}
              disabled={isSending}
            >
              {isSending ? (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <span className="btn-spinner" />
                  Sending...
                </span>
              ) : (
                'Send'
              )}
            </button>
            {sendStatus ? (
              <div
                className={`send-success ${sendStatusVisible ? 'show' : 'hide'}`}
                style={{ color: '#0f5132', display: 'inline-flex', alignItems: 'center', gap: 8 }}
              >
                <span className="success-check" aria-hidden="true" />
                {sendStatus}
              </div>
            ) : null}
          </div>
        </section>
      </div>
      <style jsx>{`
        @import url('https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;600;700&display=swap');
        @keyframes spin {
          to {
            transform: rotate(360deg);
          }
        }
        .send-grid {
          display: grid;
          grid-template-columns: 1fr 2fr;
          gap: 12px;
          align-items: start;
        }
        .send-grid > div {
          min-width: 0;
        }
        @media (max-width: 840px) {
          .send-grid {
            grid-template-columns: 1fr;
          }
        }
        .nav-button {
          transition: transform 0.15s ease, box-shadow 0.15s ease;
        }
        .nav-button:hover {
          transform: translateY(-1px);
          box-shadow: 0 8px 18px rgba(15, 23, 42, 0.12);
        }
        .btn-secondary {
          transition: transform 0.15s ease, box-shadow 0.15s ease, border-color 0.15s ease;
        }
        .btn-secondary:hover {
          transform: translateY(-1px);
          box-shadow: 0 8px 16px rgba(15, 23, 42, 0.12);
          border-color: #b6d5ff;
        }
        .btn-secondary:disabled {
          opacity: 0.7;
          cursor: not-allowed;
          transform: none;
          box-shadow: none;
        }
        .btn-primary {
          transition: transform 0.15s ease, box-shadow 0.15s ease;
        }
        .btn-primary:hover {
          transform: translateY(-1px);
          box-shadow: 0 10px 22px rgba(31, 111, 235, 0.25);
        }
        .btn-primary:disabled {
          opacity: 0.7;
          cursor: not-allowed;
          transform: none;
          box-shadow: none;
        }
        .btn-spinner {
          width: 14px;
          height: 14px;
          border-radius: 999px;
          border: 2px solid rgba(255, 255, 255, 0.4);
          border-top-color: #ffffff;
          animation: spin 0.8s linear infinite;
          display: inline-block;
        }
        .send-success {
          animation: success-pop 0.4s ease-out;
          transition: opacity 0.4s ease, transform 0.4s ease;
        }
        .send-success.hide {
          opacity: 0;
          transform: translateY(-2px);
        }
        .send-success.show {
          opacity: 1;
          transform: translateY(0);
        }
        .success-check {
          width: 18px;
          height: 18px;
          border-radius: 999px;
          background: #16a34a;
          box-shadow: 0 0 0 4px rgba(22, 163, 74, 0.15);
          display: inline-flex;
          align-items: center;
          justify-content: center;
          position: relative;
        }
        .success-check::after {
          content: '';
          width: 7px;
          height: 4px;
          border-left: 2px solid #fff;
          border-bottom: 2px solid #fff;
          transform: rotate(-45deg);
          margin-top: -1px;
          animation: check-draw 0.3s ease-out 0.05s both;
        }
        @keyframes check-draw {
          0% { opacity: 0; transform: rotate(-45deg) scale(0.7); }
          100% { opacity: 1; transform: rotate(-45deg) scale(1); }
        }
        @keyframes success-pop {
          0% { transform: scale(0.96); opacity: 0.6; }
          100% { transform: scale(1); opacity: 1; }
        }
      `}</style>
    </main>
  );
}
