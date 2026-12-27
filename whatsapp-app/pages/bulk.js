import { useEffect, useMemo, useRef, useState } from 'react';
import { MESSAGE_FOOTER } from '../lib/brand';
import * as XLSX from 'xlsx';

export default function BulkPage() {
  const [instanceId, setInstanceId] = useState('');
  const [token, setToken] = useState('');
  const [message, setMessage] = useState('');
  const [contacts, setContacts] = useState([]);
  const [pasteText, setPasteText] = useState('');
  const [minDelay, setMinDelay] = useState(1);
  const [maxDelay, setMaxDelay] = useState(3);
  const [isSending, setIsSending] = useState(false);
  const [sentCount, setSentCount] = useState(0);
  const [failedCount, setFailedCount] = useState(0);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [progressRows, setProgressRows] = useState([]);
  const [instances, setInstances] = useState([]);
  const [instanceMeta, setInstanceMeta] = useState({});
  const [prefixSelect, setPrefixSelect] = useState('91');
  const [prefixCustom, setPrefixCustom] = useState('');
  const [forcePrefix, setForcePrefix] = useState(false);
  const [stripNamePrefix, setStripNamePrefix] = useState(false);
  const [attachment, setAttachment] = useState(null);
  const [attachmentName, setAttachmentName] = useState('');
  const [runStartedAt, setRunStartedAt] = useState(0);
  const [lastSendAt, setLastSendAt] = useState(0);
  const [recentSendTimes, setRecentSendTimes] = useState([]);
  const [showPreview, setShowPreview] = useState(true);
  const [buttonType, setButtonType] = useState('none');
  const [buttonTitle, setButtonTitle] = useState('');
  const [buttonSubtitle, setButtonSubtitle] = useState('');
  const [buttonFooter, setButtonFooter] = useState(MESSAGE_FOOTER);
  const [listOptions, setListOptions] = useState([]);
  const [callNumber, setCallNumber] = useState('');
  const [callText, setCallText] = useState('Call Now');
  const [urlLink, setUrlLink] = useState('');
  const [urlText, setUrlText] = useState('Visit Link');
  const [quickReplyText, setQuickReplyText] = useState('Click Me');
  const [copyText, setCopyText] = useState('Copy Link');
  const [copyCode, setCopyCode] = useState('');
  const [comboUseCall, setComboUseCall] = useState(true);
  const [comboUseUrl, setComboUseUrl] = useState(true);
  const [comboUseQuickReply, setComboUseQuickReply] = useState(false);
  const [comboUseCopy, setComboUseCopy] = useState(false);
  const [buttonTemplate, setButtonTemplate] = useState('custom');

  const stopRef = useRef(false);
  const fileInputRef = useRef(null);
  const attachmentInputRef = useRef(null);

  const activeInstanceKey = useMemo(() => 'wa_active_instance', []);
  const instanceMetaKey = useMemo(() => 'wa_instance_meta', []);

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

  async function syncFromServer() {
    const list = await fetchServerInstances();
    setInstances(list);
    const activeId = localStorage.getItem(activeInstanceKey) || '';
    const active = list.find((i) => i.instanceId === activeId) || list[0];
    if (active?.instanceId && active?.token) {
      setInstanceId(active.instanceId);
      setToken(active.token);
    } else {
      setInstanceId('');
      setToken('');
    }
  }

  useEffect(() => {
    if (typeof window === 'undefined') return;

    function syncMetaFromStorage() {
      try {
        const metaRaw = localStorage.getItem(instanceMetaKey);
        const meta = metaRaw ? JSON.parse(metaRaw) : {};
        setInstanceMeta(meta && typeof meta === 'object' ? meta : {});
      } catch {
        // ignore
      }
    }

    syncMetaFromStorage();
    syncFromServer();

    const onStorage = (e) => {
      if (e.key === activeInstanceKey) {
        syncFromServer();
      }
      if (e.key === instanceMetaKey) {
        syncMetaFromStorage();
      }
    };

    const poll = setInterval(() => {
      syncFromServer();
    }, 15000);

    window.addEventListener('storage', onStorage);
    return () => {
      clearInterval(poll);
      window.removeEventListener('storage', onStorage);
    };
  }, [activeInstanceKey, instanceMetaKey]);

  useEffect(() => {
    if (isSending) return;
    setProgressRows(
      contacts.map((c) => ({
        number: c.number,
        name: c.name || '',
        preview: renderTemplate(message, c),
        status: 'pending',
        error: '',
      }))
    );
  }, [contacts, isSending, message, stripNamePrefix]);

  function selectInstance(targetId) {
    const selected = instances.find((i) => i.instanceId === targetId);
    if (!selected) return;
    setInstanceId(selected.instanceId);
    setToken(selected.token);
    if (typeof window !== 'undefined') {
      localStorage.setItem(activeInstanceKey, selected.instanceId);
    }
  }

  const countryOptions = [
    { code: '91', label: 'India (+91)' },
    { code: '1', label: 'USA/Canada (+1)' },
    { code: '44', label: 'UK (+44)' },
    { code: '61', label: 'Australia (+61)' },
    { code: '65', label: 'Singapore (+65)' },
    { code: '971', label: 'UAE (+971)' },
    { code: '966', label: 'Saudi Arabia (+966)' },
  ];

  const effectivePrefix = prefixSelect === 'custom' ? prefixCustom : prefixSelect;

  function normalizeNumber(value) {
    const digits = String(value || '').replace(/\D/g, '');
    if (!digits) return '';
    const prefix = String(effectivePrefix || '').replace(/\D/g, '');
    if (!prefix) return digits;
    if (forcePrefix) {
      return digits.startsWith(prefix) ? digits : `${prefix}${digits}`;
    }
    if (digits.length <= 10 && !digits.startsWith(prefix)) {
      return `${prefix}${digits}`;
    }
    return digits;
  }

  function addContacts(list) {
    const next = [...contacts];
    for (const item of list) {
      const number = normalizeNumber(item.number);
      if (!number) continue;
      const name = item.name ? String(item.name) : '';
      next.push({ number, name });
    }
    setContacts(next);
    if (!isSending) {
      setProgressRows(
        next.map((c) => ({
          number: c.number,
          name: c.name || '',
          preview: renderTemplate(message, c),
          status: 'pending',
          error: '',
        }))
      );
    }
  }

  function parseLinesToContacts(text) {
    const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const parsed = [];
    for (const line of lines) {
      let parts = line.split(',');
      if (parts.length === 1) parts = line.split('\t');
      if (parts.length === 1) parts = line.split('|');
      const number = parts[0] ? parts[0].trim() : '';
      const name = parts[1] ? parts[1].trim() : '';
      parsed.push({ number, name });
    }
    return parsed;
  }

  function parseRowsWithHeader(rows) {
    if (!rows || !rows.length) return [];
    const header = rows[0].map((h) => String(h || '').toLowerCase().trim());
    const numberIdx = header.findIndex((h) => h.includes('phone') || h.includes('number') || h.includes('mobile'));
    const nameIdx = header.findIndex((h) => h.includes('name'));

    const parsed = [];
    for (let i = 1; i < rows.length; i += 1) {
      const row = rows[i];
      if (!row || !row.length) continue;
      const number = numberIdx >= 0 ? row[numberIdx] : row[0];
      const name = nameIdx >= 0 ? row[nameIdx] : row[1];
      parsed.push({ number, name });
    }
    return parsed;
  }

  async function handlePasteImport() {
    setError('');
    const parsed = parseLinesToContacts(pasteText);
    if (!parsed.length) {
      setError('No contacts found in pasted text');
      return;
    }
    addContacts(parsed);
    setPasteText('');
  }

  async function handleFileUpload(file) {
    setError('');
    if (!file) return;

    const ext = file.name.toLowerCase().split('.').pop();
    if (ext !== 'xlsx' && ext !== 'csv') {
      setError('Only .xlsx or .csv files are supported');
      return;
    }

    const data = await file.arrayBuffer();
    if (ext === 'csv') {
      const text = new TextDecoder().decode(data);
      const rows = text
        .split(/\r?\n/)
        .map((line) => line.split(','))
        .filter((row) => row.some((cell) => String(cell || '').trim()));
      const parsed = rows.length > 1 ? parseRowsWithHeader(rows) : parseLinesToContacts(text);
      addContacts(parsed);
      return;
    }

    const wb = XLSX.read(data, { type: 'array' });
    const sheet = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1 });
    const parsed = rows.length > 1 ? parseRowsWithHeader(rows) : [];
    addContacts(parsed);
  }

  function clearContacts() {
    setContacts([]);
    setProgressRows([]);
    setSentCount(0);
    setFailedCount(0);
    setStatus('');
  }

  function clearAttachment() {
    setAttachment(null);
    setAttachmentName('');
    if (attachmentInputRef.current) attachmentInputRef.current.value = '';
  }

  function renderTemplate(template, contact) {
    const rawName = contact.name || '';
    const cleanedName = stripNamePrefix
      ? rawName.replace(/^\s*(mr|mrs|ms|miss|dr)\.?\s+/i, '')
      : rawName;
    return String(template || '')
      .replace(/\{name\}/gi, cleanedName)
      .replace(/\{number\}/gi, contact.number || '');
  }

  function getDelayMs() {
    const min = Math.max(0, Number(minDelay) || 0);
    const max = Math.max(min, Number(maxDelay) || 0);
    const rand = min + Math.random() * (max - min);
    return Math.round(rand * 1000);
  }

  async function sendBulk() {
    setError('');
    setStatus('');
    if (!instanceId || !token) {
      setError('Missing instanceId/token');
      return;
    }
    if (!message) {
      setError('Message is required');
      return;
    }
    if (!contacts.length) {
      setError('No contacts to send');
      return;
    }

    // Validate button configuration
    if (buttonType !== 'none') {
      if (!buttonTitle && !buttonSubtitle) {
        setError('Button: Title or Subtitle is required');
        return;
      }
      if (buttonType === 'call' && !callNumber) {
        setError('Button: Phone number is required for Call Button');
        return;
      }
      if (buttonType === 'url' && !urlLink) {
        setError('Button: URL is required for URL Button');
        return;
      }
      if (buttonType === 'copy' && !copyCode) {
        setError('Button: Text to copy is required for Copy Button');
        return;
      }
      if (buttonType === 'combination') {
        const enabledCount = [comboUseCall, comboUseUrl, comboUseQuickReply, comboUseCopy].filter(Boolean).length;
        if (enabledCount === 0) {
          setError('Button: Enable at least one button in Multiple Buttons mode');
          return;
        }
        if (comboUseCall && !callNumber) {
          setError('Button: Phone number is required when Call button is enabled');
          return;
        }
        if (comboUseUrl && !urlLink) {
          setError('Button: URL is required when URL button is enabled');
          return;
        }
        if (comboUseCopy && !copyCode) {
          setError('Button: Text to copy is required when Copy button is enabled');
          return;
        }
      }
    }

    stopRef.current = false;
    setIsSending(true);
    setSentCount(0);
    setFailedCount(0);
    setRunStartedAt(Date.now());
    setLastSendAt(Date.now());
    setRecentSendTimes([]);
    setProgressRows(
      contacts.map((contact) => ({
        number: contact.number,
        name: contact.name || '',
        preview: renderTemplate(message, contact),
        status: 'pending',
        error: '',
      }))
    );

    const buttonPayload = buildButtonPayload();
    if (buttonType !== 'none' && buttonPayload) {
      const buttonsInfo = buttonPayload.interactiveButtons?.length || 0;
      console.log(`[bulk-send] Sending ${contacts.length} messages with ${buttonsInfo} interactive button(s)`);
    }

    for (let i = 0; i < contacts.length; i += 1) {
      if (stopRef.current) break;
      const contact = contacts[i];
      const body = renderTemplate(message, contact);

      try {
        let res = null;
        if (attachment) {
          const form = new FormData();
          form.append('instanceId', instanceId);
          form.append('token', token);
          form.append('number', contact.number);
          form.append('message', body || '');
          form.append('type', 'media');
          form.append('file', attachment);
          form.append('filename', attachment.name || attachmentName || 'file');
          const buttonPayload = buildButtonPayload();
          if (buttonPayload && buttonPayload.interactiveButtons?.length > 0) {
            form.append('buttons', JSON.stringify(buttonPayload));
            console.log(`[bulk-send] Appending buttons to request for ${contact.number}`);
          }
          res = await fetch('/api/send', { method: 'POST', body: form });
        } else {
          const payload = {
            instanceId,
            token,
            number: contact.number,
            message: body,
          };
          const buttonPayload = buildButtonPayload();
          if (buttonPayload && buttonPayload.interactiveButtons?.length > 0) {
            payload.buttons = buttonPayload;
            console.log(`[sendBulk] Contact ${i + 1}/${contacts.length} (${contact.number}): Adding buttons to payload`, {
              buttonType,
              buttonCount: buttonPayload.interactiveButtons.length,
            });
          } else {
            console.log(`[sendBulk] Contact ${i + 1}/${contacts.length} (${contact.number}): NO BUTTONS (buttonPayload=${buttonPayload ? 'exists' : 'null'}, count=${buttonPayload?.interactiveButtons?.length || 0})`);
          }
          console.log('[sendBulk] JSON payload to /api/send:', JSON.stringify(payload));
          res = await fetch('/api/send', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });
        }
        if (!res.ok) {
          const errText = await res.text();
          throw new Error(`HTTP ${res.status}: ${errText}`);
        }
        setSentCount((v) => v + 1);
        setLastSendAt(Date.now());
        setRecentSendTimes((times) => {
          const next = [...times, Date.now()];
          return next.slice(-10);
        });
        setProgressRows((rows) => {
          const next = [...rows];
          if (next[i]) next[i] = { ...next[i], status: 'sent', error: '' };
          return next;
        });
      } catch (err) {
        setFailedCount((v) => v + 1);
        console.error('[bulk-send] Send error:', err);
        setProgressRows((rows) => {
          const next = [...rows];
          if (next[i]) next[i] = { ...next[i], status: 'failed', error: err?.message || 'Failed' };
          return next;
        });
      }

      // small pause between sends to avoid WhatsApp throttling
      await new Promise((r) => setTimeout(r, 1000));

      const delayMs = getDelayMs();
      setStatus(`Sent ${i + 1}/${contacts.length}. Waiting ${Math.round(delayMs / 100) / 10}s before next send...`);
      await new Promise((r) => setTimeout(r, delayMs));
    }

    setIsSending(false);
    setStatus(stopRef.current ? 'Stopped.' : 'Done.');
  }

  const progressPercent = contacts.length
    ? Math.min(100, Math.round(((sentCount + failedCount) / contacts.length) * 100))
    : 0;
  const completedCount = sentCount + failedCount;
  const remaining = Math.max(0, contacts.length - completedCount);
  const elapsedMs = runStartedAt ? Math.max(0, Date.now() - runStartedAt) : 0;
  const successAvgMs = sentCount > 0 ? elapsedMs / sentCount : 0;
  const smoothedMs = recentSendTimes.length > 1
    ? (recentSendTimes[recentSendTimes.length - 1] - recentSendTimes[0]) / (recentSendTimes.length - 1)
    : 0;
  const avgPerContactMs = smoothedMs || successAvgMs || 0;
  const etaMs = remaining * avgPerContactMs;
  const etaSec = Math.round(etaMs / 1000);
  const etaMin = Math.floor(etaSec / 60);
  const etaRemSec = etaSec % 60;

  function stopBulk() {
    stopRef.current = true;
  }

  function buildButtonPayload() {
    if (buttonType === 'none') return null;

    const basePayload = {
      title: buttonTitle || 'Message',
      subtitle: buttonSubtitle || '',
      footer: buttonFooter || MESSAGE_FOOTER,
      interactiveButtons: [],
    };

    if (buttonType === 'list') {
      basePayload.interactiveButtons = [
        {
          name: 'single_select',
          buttonParamsJson: JSON.stringify({
            title: buttonTitle || 'Select Option',
            sections: [
              {
                title: 'Main Options',
                highlight_label: 'Recommended',
                rows: listOptions.length
                  ? listOptions.map((opt) => ({
                      header: opt.header || '',
                      title: opt.title || '',
                      description: opt.description || '',
                      id: opt.id || '',
                    }))
                  : [
                      { header: 'Header 1', title: 'Option 1', description: 'Description 1', id: 'id1' },
                      { header: 'Header 2', title: 'Option 2', description: 'Description 2', id: 'id2' },
                    ],
              },
            ],
          }),
        },
      ];
    } else if (buttonType === 'call') {
      basePayload.interactiveButtons = [
        {
          name: 'cta_call',
          buttonParamsJson: JSON.stringify({
            display_text: callText || 'Call Now',
            phone_number: callNumber || '',
          }),
        },
      ];
    } else if (buttonType === 'url') {
      basePayload.interactiveButtons = [
        {
          name: 'cta_url',
          buttonParamsJson: JSON.stringify({
            display_text: urlText || 'Visit Link',
            url: urlLink || '',
            merchant_url: urlLink || '',
          }),
        },
      ];
    } else if (buttonType === 'quickreply') {
      basePayload.interactiveButtons = [
        {
          name: 'quick_reply',
          buttonParamsJson: JSON.stringify({
            display_text: quickReplyText || 'Click Me',
            id: 'quick_id',
          }),
        },
      ];
    } else if (buttonType === 'copy') {
      basePayload.interactiveButtons = [
        {
          name: 'cta_copy',
          buttonParamsJson: JSON.stringify({
            display_text: copyText || 'Copy Link',
            copy_code: copyCode,
          }),
        },
      ];
    } else if (buttonType === 'combination') {
      const comboButtons = [];
      if (comboUseUrl) {
        comboButtons.push({
          name: 'cta_url',
          buttonParamsJson: JSON.stringify({
            display_text: urlText || 'Visit Link',
            url: urlLink || '',
            merchant_url: urlLink || '',
          }),
        });
      }
      if (comboUseCall) {
        comboButtons.push({
          name: 'cta_call',
          buttonParamsJson: JSON.stringify({
            display_text: callText || 'Call Us',
            phone_number: callNumber || '',
          }),
        });
      }
      if (comboUseQuickReply) {
        comboButtons.push({
          name: 'quick_reply',
          buttonParamsJson: JSON.stringify({
            display_text: quickReplyText || 'Click Me',
            id: 'quick_id',
          }),
        });
      }
      if (comboUseCopy) {
        comboButtons.push({
          name: 'cta_copy',
          buttonParamsJson: JSON.stringify({
            display_text: copyText || 'Copy Link',
            copy_code: copyCode || '',
          }),
        });
      }
      basePayload.interactiveButtons = comboButtons;
    }

    if (!basePayload.interactiveButtons.length) return null;
    return basePayload;
  }

  function applyButtonTemplate() {
    if (buttonTemplate === 'custom') return;

    setButtonType('combination');

    if (buttonTemplate === 'visit_call') {
      setButtonTitle('Need Help?');
      setButtonSubtitle('Choose an option');
      setButtonFooter(MESSAGE_FOOTER);
      setComboUseUrl(true);
      setComboUseCall(true);
      setComboUseQuickReply(false);
      setComboUseCopy(false);
      setUrlText('Visit Link');
      setCallText('Call Us');
    }

    if (buttonTemplate === 'quick_visit') {
      setButtonTitle('Quick Actions');
      setButtonSubtitle('Tap any option');
      setButtonFooter(MESSAGE_FOOTER);
      setComboUseUrl(true);
      setComboUseCall(false);
      setComboUseQuickReply(true);
      setComboUseCopy(false);
      setUrlText('Visit Link');
      setQuickReplyText('Connect Agent');
    }

    if (buttonTemplate === 'all_actions') {
      setButtonTitle('All Actions');
      setButtonSubtitle('Choose any option');
      setButtonFooter(MESSAGE_FOOTER);
      setComboUseUrl(true);
      setComboUseCall(true);
      setComboUseQuickReply(true);
      setComboUseCopy(true);
      setUrlText('Visit Link');
      setCallText('Call Us');
      setQuickReplyText('Click Me');
      setCopyText('Copy Code');
    }
  }

  function stopBulk() {
    stopRef.current = true;
  }

  const styles = {
    page: {
      fontFamily: '"Space Grotesk", "Segoe UI", Tahoma, sans-serif',
      padding: 24,
      background:
        'radial-gradient(1200px 600px at 10% 5%, #fff1e6 0%, #f7f7fb 45%, #eef5ff 100%)',
      minHeight: '100vh',
    },
    container: { maxWidth: 980, margin: '0 auto' },
    card: {
      background: '#fff',
      borderRadius: 12,
      border: '1px solid #e6e6ef',
      padding: 16,
      boxShadow: '0 10px 24px rgba(18, 21, 34, 0.06)',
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
      padding: '10px 12px',
      borderRadius: 10,
      border: '1px solid #ddd',
      background: '#fbfbfd',
      minHeight: 110,
      resize: 'vertical',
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
  };

  return (
    <main style={styles.page}>
      <div style={styles.container}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16 }}>
          <div>
            <h1 style={{ marginBottom: 8 }}>Bulk Send</h1>
            <p style={{ color: '#666', marginTop: 0 }}>
              Upload contacts and send messages with a random delay.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            <a href="/login" className="nav-button" style={{ textDecoration: 'none', ...styles.secondaryButton }}>
              Back to Login
            </a>
          </div>
        </div>

        <section style={{ ...styles.card, marginTop: 16 }}>
          <h2 style={{ marginTop: 0 }}>Credentials</h2>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <div style={styles.label}>Send from (login)</div>
              <select
                value={instanceId}
                onChange={(e) => selectInstance(e.target.value)}
                style={{ ...styles.input, height: 44 }}
              >
                <option value="">Select a login</option>
                {instances.map((item) => {
                  const meta = instanceMeta[item.instanceId] || {};
                  const labelParts = [];
                  if (meta.number) labelParts.push(meta.number);
                  if (meta.pushname) labelParts.push(meta.pushname);
                  const label = labelParts.length ? labelParts.join(' · ') : item.instanceId;
                  return (
                    <option key={item.instanceId} value={item.instanceId}>
                      {label}
                    </option>
                  );
                })}
              </select>
            </div>
            <div>
              <div style={styles.label}>Instance ID</div>
              <input value={instanceId} onChange={(e) => setInstanceId(e.target.value)} style={styles.input} />
            </div>
            <div>
              <div style={styles.label}>Token</div>
              <input value={token} onChange={(e) => setToken(e.target.value)} style={styles.input} />
            </div>
          </div>
        </section>

        <section style={{ ...styles.card, marginTop: 16 }}>
          <h2 style={{ marginTop: 0 }}>Message</h2>
          <div style={styles.label}>Template (use {`{name}`} or {`{number}`})</div>
          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            style={styles.textarea}
            placeholder="Hi {name}, your order is ready. Track here: https://example.com/{number}"
          />
          <label style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: '#334155' }}>
            <input
              type="checkbox"
              checked={stripNamePrefix}
              onChange={(e) => setStripNamePrefix(e.target.checked)}
            />
            Remove common name prefixes (Mr/Mrs/Ms/Dr)
          </label>
          <div style={{ marginTop: 10, display: 'grid', gap: 8 }}>
            <div style={styles.label}>Attachment (optional, sent to all)</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
              <input
                ref={attachmentInputRef}
                type="file"
                onChange={(e) => {
                  const file = e.target.files && e.target.files[0] ? e.target.files[0] : null;
                  setAttachment(file);
                  setAttachmentName(file?.name || '');
                }}
              />
              {attachmentName ? (
                <span style={{ fontSize: 12, color: '#334155' }}>{attachmentName}</span>
              ) : (
                <span style={{ fontSize: 12, color: '#94a3b8' }}>No attachment selected</span>
              )}
              {attachment ? (
                <button className="btn-secondary" style={styles.secondaryButton} onClick={clearAttachment}>
                  Remove file
                </button>
              ) : null}
            </div>
          </div>
        </section>

        <section style={{ ...styles.card, marginTop: 16 }}>
          <h2 style={{ marginTop: 0 }}>Interactive Buttons (Optional)</h2>
          <div>
            <div style={styles.label}>Button Type</div>
            <select
              value={buttonType}
              onChange={(e) => setButtonType(e.target.value)}
              style={{ ...styles.input, height: 44, marginBottom: 12 }}
            >
              <option value="none">No Buttons</option>
              <option value="list">List Button (Single Select Menu)</option>
              <option value="call">Call Button</option>
              <option value="url">URL Button</option>
              <option value="quickreply">Quick Reply Button</option>
              <option value="copy">Copy Button</option>
              <option value="combination">Multiple Buttons (Custom)</option>
            </select>

            {buttonType !== 'none' && (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
                  <div>
                    <div style={styles.label}>Title</div>
                    <input
                      value={buttonTitle}
                      onChange={(e) => setButtonTitle(e.target.value)}
                      style={styles.input}
                      placeholder="e.g., Hello!"
                    />
                  </div>
                  <div>
                    <div style={styles.label}>Subtitle</div>
                    <input
                      value={buttonSubtitle}
                      onChange={(e) => setButtonSubtitle(e.target.value)}
                      style={styles.input}
                      placeholder="e.g., Choose an option"
                    />
                  </div>
                </div>

                <div style={{ marginBottom: 12 }}>
                  <div style={styles.label}>Footer</div>
                  <input
                    value={buttonFooter}
                    onChange={(e) => setButtonFooter(e.target.value)}
                    style={styles.input}
                    placeholder={MESSAGE_FOOTER}
                  />
                </div>

                {buttonType === 'list' && (
                  <div style={{ marginBottom: 12, padding: 12, background: '#f8fafc', borderRadius: 8, border: '1px solid #ddd' }}>
                    <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 8, color: '#334155' }}>
                      List Options (Add options or use defaults)
                    </div>
                    {listOptions.length === 0 ? (
                      <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 8 }}>
                        No options added. Defaults: Option 1, Option 2
                      </div>
                    ) : (
                      <div>
                        {listOptions.map((opt, idx) => (
                          <div key={idx} style={{ marginBottom: 8, padding: 8, background: '#fff', borderRadius: 6, border: '1px solid #e6e6ef', fontSize: 12 }}>
                            <div>
                              <strong>{opt.title}</strong> ({opt.id})
                            </div>
                            <div style={{ color: '#64748b' }}>{opt.description}</div>
                            <button
                              style={{ ...styles.secondaryButton, marginTop: 6, padding: '4px 8px', fontSize: 11 }}
                              onClick={() => setListOptions(listOptions.filter((_, i) => i !== idx))}
                            >
                              Remove
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {(buttonType === 'call' || (buttonType === 'combination' && comboUseCall)) && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
                    <div>
                      <div style={styles.label}>Phone Number (with country code)</div>
                      <input
                        value={callNumber}
                        onChange={(e) => setCallNumber(e.target.value)}
                        style={styles.input}
                        placeholder="+6281234567890"
                      />
                    </div>
                    <div>
                      <div style={styles.label}>Button Text</div>
                      <input
                        value={callText}
                        onChange={(e) => setCallText(e.target.value)}
                        style={styles.input}
                        placeholder="Call Now"
                      />
                    </div>
                  </div>
                )}

                {(buttonType === 'url' || (buttonType === 'combination' && comboUseUrl)) && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
                    <div>
                      <div style={styles.label}>URL</div>
                      <input
                        value={urlLink}
                        onChange={(e) => setUrlLink(e.target.value)}
                        style={styles.input}
                        placeholder="https://example.com"
                      />
                    </div>
                    <div>
                      <div style={styles.label}>Button Text</div>
                      <input
                        value={urlText}
                        onChange={(e) => setUrlText(e.target.value)}
                        style={styles.input}
                        placeholder="Visit Link"
                      />
                    </div>
                  </div>
                )}

                {(buttonType === 'quickreply' || (buttonType === 'combination' && comboUseQuickReply)) && (
                  <div style={{ marginBottom: 12 }}>
                    <div style={styles.label}>Button Text</div>
                    <input
                      value={quickReplyText}
                      onChange={(e) => setQuickReplyText(e.target.value)}
                      style={styles.input}
                      placeholder="Click Me"
                    />
                  </div>
                )}

                {(buttonType === 'copy' || (buttonType === 'combination' && comboUseCopy)) && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
                    <div>
                      <div style={styles.label}>Text to Copy</div>
                      <input
                        value={copyCode}
                        onChange={(e) => setCopyCode(e.target.value)}
                        style={styles.input}
                        placeholder="https://example.com"
                      />
                    </div>
                    <div>
                      <div style={styles.label}>Button Text</div>
                      <input
                        value={copyText}
                        onChange={(e) => setCopyText(e.target.value)}
                        style={styles.input}
                        placeholder="Copy Link"
                      />
                    </div>
                  </div>
                )}

                {buttonType === 'combination' && (
                  <div style={{ marginBottom: 12, padding: 12, background: '#f0fdf4', borderRadius: 8, border: '1px solid #86efac' }}>
                    <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 8, color: '#166534' }}>
                      Multiple Buttons Builder
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 8, alignItems: 'end', marginBottom: 10 }}>
                      <div>
                        <div style={styles.label}>Template</div>
                        <select
                          value={buttonTemplate}
                          onChange={(e) => setButtonTemplate(e.target.value)}
                          style={{ ...styles.input, height: 44 }}
                        >
                          <option value="custom">Custom</option>
                          <option value="visit_call">Template: Visit + Call</option>
                          <option value="quick_visit">Template: Quick Reply + Visit</option>
                          <option value="all_actions">Template: All Actions</option>
                        </select>
                      </div>
                      <button
                        className="btn-secondary"
                        style={{ ...styles.secondaryButton, height: 44 }}
                        onClick={applyButtonTemplate}
                        type="button"
                      >
                        Apply Template
                      </button>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8, marginBottom: 10, fontSize: 12, color: '#14532d' }}>
                      <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <input type="checkbox" checked={comboUseUrl} onChange={(e) => setComboUseUrl(e.target.checked)} />
                        Enable URL Button
                      </label>
                      <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <input type="checkbox" checked={comboUseCall} onChange={(e) => setComboUseCall(e.target.checked)} />
                        Enable Call Button
                      </label>
                      <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <input type="checkbox" checked={comboUseQuickReply} onChange={(e) => setComboUseQuickReply(e.target.checked)} />
                        Enable Quick Reply
                      </label>
                      <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <input type="checkbox" checked={comboUseCopy} onChange={(e) => setComboUseCopy(e.target.checked)} />
                        Enable Copy Button
                      </label>
                    </div>

                    <div style={{ fontSize: 12, color: '#166534', lineHeight: 1.6 }}>
                      Configure fields below; selected buttons will be included in bulk send.
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </section>

        <section style={{ ...styles.card, marginTop: 16 }}>
          <h2 style={{ marginTop: 0 }}>Contacts</h2>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
            <div>
              <div style={styles.label}>Default prefix (country code)</div>
              <select
                value={prefixSelect}
                onChange={(e) => setPrefixSelect(e.target.value)}
                style={{ ...styles.input, height: 44 }}
              >
                {countryOptions.map((opt) => (
                  <option key={opt.code} value={opt.code}>
                    {opt.label}
                  </option>
                ))}
                <option value="custom">Other...</option>
              </select>
              {prefixSelect === 'custom' ? (
                <input
                  value={prefixCustom}
                  onChange={(e) => setPrefixCustom(e.target.value)}
                  style={{ ...styles.input, marginTop: 8 }}
                  placeholder="Enter country code"
                />
              ) : null}
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: '#334155' }}>
              <input
                type="checkbox"
                checked={forcePrefix}
                onChange={(e) => setForcePrefix(e.target.checked)}
              />
              Always add prefix if missing
            </label>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <div style={styles.label}>Upload Excel/CSV</div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.csv"
                onChange={(e) => handleFileUpload(e.target.files ? e.target.files[0] : null)}
              />
            </div>
            <div>
              <div style={styles.label}>Paste contacts (number,name)</div>
              <textarea
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                style={{ ...styles.textarea, minHeight: 90 }}
                placeholder="919512345678,John\n919598765432,Jane"
              />
              <div style={{ marginTop: 8 }}>
                <button className="btn-secondary" style={styles.secondaryButton} onClick={handlePasteImport}>
                  Add pasted contacts
                </button>
              </div>
            </div>
          </div>

          <div style={{ marginTop: 12, display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <div style={{ fontSize: 12, color: '#334155' }}>Total contacts: {contacts.length}</div>
            <button className="btn-secondary" style={styles.secondaryButton} onClick={clearContacts}>
              Clear list
            </button>
          </div>
        </section>

        <section style={{ ...styles.card, marginTop: 16 }}>
          <h2 style={{ marginTop: 0 }}>Delay Settings</h2>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <div style={styles.label}>Min delay (sec)</div>
              <input
                type="number"
                min="0"
                step="0.1"
                value={minDelay}
                onChange={(e) => setMinDelay(e.target.value)}
                style={styles.input}
              />
            </div>
            <div>
              <div style={styles.label}>Max delay (sec)</div>
              <input
                type="number"
                min="0"
                step="0.1"
                value={maxDelay}
                onChange={(e) => setMaxDelay(e.target.value)}
                style={styles.input}
              />
            </div>
          </div>
        </section>

        <section style={{ ...styles.card, marginTop: 16 }}>
          <h2 style={{ marginTop: 0 }}>Run</h2>
          {error ? <div style={{ color: 'crimson', marginBottom: 8 }}>{error}</div> : null}
          {buttonType !== 'none' && (
            <div style={{ marginBottom: 12, padding: 10, background: '#ecf0ff', borderRadius: 8, border: '1px solid #b6d5ff', fontSize: 12, color: '#1e40af' }}>
              ✓ <strong>Buttons Enabled:</strong> Sending {(buildButtonPayload()?.interactiveButtons?.length || 0)} button(s) with each message
            </div>
          )}
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
            <button onClick={sendBulk} style={styles.button} disabled={isSending}>
              {isSending ? 'Sending...' : 'Start sending'}
            </button>
            {buttonType !== 'none' && (
              <pre style={{ marginTop: 8, fontSize: 11, background: '#f3f4f6', padding: 8, borderRadius: 6, overflowX: 'auto' }}>
                {JSON.stringify(buildButtonPayload(), null, 2)}
              </pre>
            )}
            <button className="btn-secondary" style={styles.secondaryButton} onClick={stopBulk} disabled={!isSending}>
              Stop
            </button>
            <div style={{ fontSize: 12, color: '#334155' }}>
              Sent: {sentCount} | Failed: {failedCount}
            </div>
          </div>
          <div style={{ marginTop: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#64748b' }}>
              <span>Progress</span>
              <span>{progressPercent}%</span>
            </div>
            <div style={{ height: 8, borderRadius: 999, background: '#eef2ff', overflow: 'hidden', marginTop: 6 }}>
              <div
                style={{
                  height: '100%',
                  width: `${progressPercent}%`,
                  background: 'linear-gradient(90deg, #2a7bff 0%, #60a5fa 100%)',
                  transition: 'width 0.2s ease',
                }}
              />
            </div>
            <div style={{ marginTop: 6, fontSize: 12, color: '#64748b' }}>
              ETA: {etaMin}m {etaRemSec}s
            </div>
          </div>
          {status ? <div style={{ marginTop: 8, fontSize: 12, color: '#64748b' }}>{status}</div> : null}
        </section>

        <section style={{ ...styles.card, marginTop: 16 }}>
          <h2 style={{ marginTop: 0 }}>Progress</h2>
          <div style={{ marginBottom: 8, display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: '#334155' }}>
            <input
              type="checkbox"
              checked={showPreview}
              onChange={(e) => setShowPreview(e.target.checked)}
            />
            Show message preview
          </div>
          {progressRows.length === 0 ? (
            <div style={{ fontSize: 12, color: '#64748b' }}>No progress yet.</div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead>
                  <tr style={{ textAlign: 'left', color: '#64748b' }}>
                    <th style={{ padding: '8px 6px', borderBottom: '1px solid #e6e6ef' }}>#</th>
                    <th style={{ padding: '8px 6px', borderBottom: '1px solid #e6e6ef' }}>Name</th>
                    <th style={{ padding: '8px 6px', borderBottom: '1px solid #e6e6ef' }}>Number</th>
                    {showPreview ? (
                      <th style={{ padding: '8px 6px', borderBottom: '1px solid #e6e6ef' }}>Preview</th>
                    ) : null}
                    <th style={{ padding: '8px 6px', borderBottom: '1px solid #e6e6ef' }}>Status</th>
                    <th style={{ padding: '8px 6px', borderBottom: '1px solid #e6e6ef' }}>Error</th>
                  </tr>
                </thead>
                <tbody>
                  {progressRows.map((row, idx) => (
                    <tr key={`${row.number}-${idx}`}>
                      <td style={{ padding: '8px 6px', borderBottom: '1px solid #f0f1f5' }}>{idx + 1}</td>
                      <td style={{ padding: '8px 6px', borderBottom: '1px solid #f0f1f5' }}>{row.name || '-'}</td>
                      <td style={{ padding: '8px 6px', borderBottom: '1px solid #f0f1f5' }}>{row.number}</td>
                      {showPreview ? (
                        <td style={{ padding: '8px 6px', borderBottom: '1px solid #f0f1f5', color: '#475569' }}>
                          {row.preview || '-'}
                        </td>
                      ) : null}
                      <td style={{ padding: '8px 6px', borderBottom: '1px solid #f0f1f5' }}>
                        {row.status}
                      </td>
                      <td style={{ padding: '8px 6px', borderBottom: '1px solid #f0f1f5', color: '#b91c1c' }}>
                        {row.error || '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
      <style jsx>{`
        @import url('https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;600;700&display=swap');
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
        .nav-button {
          transition: transform 0.15s ease, box-shadow 0.15s ease;
        }
        .nav-button:hover {
          transform: translateY(-1px);
          box-shadow: 0 8px 18px rgba(15, 23, 42, 0.12);
        }
      `}</style>
    </main>
  );
}