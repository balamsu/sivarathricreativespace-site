/**
 * /automation
 *
 * AI replies, follow-ups, contacts, reminders and project updates.
 */

import { useCallback, useEffect, useState } from 'react';

const STAGES = { enquiry: 'New enquiry', interested: 'Interested', client: 'Client', closed: 'Closed' };
const STATUS = { waiting: 'Waiting', sending: 'Interrupted', sent: 'Sent', failed: 'Failed', missed: 'Missed', cancelled: 'Cancelled' };

const TEMPLATES = {
  'Appointment reminder': 'Hi {name}, a reminder about our call tomorrow. Reply here if you need to change the time.',
  'Payment reminder': 'Hi {name}, a friendly reminder that your payment is due. Please reply here if you have already paid.',
  'Waiting for details': 'Hi {name}, we are waiting for your logo, photos and content to continue your project. Please send them here when ready.',
  'Work started': 'Hi {name}, we have started work on your project. We will share the first version here.',
  'Ready to review': 'Hi {name}, your project is ready to review. Please check it on your phone and tell us any changes.',
  'Now live': 'Hi {name}, your project is live! Please check it and tell us if anything needs fixing.',
};

const EMPTY_CONTACT = { number: '', name: '', stage: 'enquiry', consent: false };
const EMPTY_MESSAGE = { contactId: '', message: '', sendAt: '', repeat: 'none' };

const font = 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
const styles = {
  page: { fontFamily: font, padding: 16, background: '#f7f7fb', minHeight: '100vh', color: '#1f2937' },
  wrap: { maxWidth: 860, margin: '0 auto', display: 'grid', gap: 16, gridTemplateColumns: 'minmax(0, 1fr)' },
  card: { background: '#fff', padding: 20, borderRadius: 16, border: '1px solid #e6e6ef' },
  h2: { margin: '0 0 12px', fontSize: 19 },
  label: { display: 'block', marginBottom: 14, fontSize: 14, fontWeight: 600 },
  hint: { display: 'block', fontWeight: 400, fontSize: 13, color: '#5b6472', marginTop: 2 },
  input: { width: '100%', padding: 11, marginTop: 6, borderRadius: 10, border: '1px solid #cfd3de', background: '#fff', fontSize: 16, fontFamily: font },
  check: { display: 'flex', gap: 10, alignItems: 'flex-start', marginBottom: 14, fontSize: 15, fontWeight: 600 },
  row: { display: 'flex', gap: 12, flexWrap: 'wrap' },
  cell: { flex: '1 1 200px', minWidth: 0 },
  primary: { padding: '11px 18px', borderRadius: 10, border: '1px solid #1f6feb', background: '#1f6feb', color: '#fff', fontWeight: 700, fontSize: 15, cursor: 'pointer' },
  button: { padding: '8px 12px', borderRadius: 9, border: '1px solid #cfd3de', background: '#fff', color: '#1f2937', fontSize: 14, cursor: 'pointer' },
  item: { borderTop: '1px solid #ececf3', padding: '14px 0' },
};

function badge(background, color) {
  return { display: 'inline-block', background, color, borderRadius: 999, padding: '3px 10px', fontSize: 13, fontWeight: 600 };
}

const contactLabel = (c) => c.name || (c.id.endsWith('@lid') ? 'Hidden number' : `+${c.id}`);
const when = (ms) => new Date(ms).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });

async function request(options) {
  const res = await fetch('/api/automation', options);
  if (res.status === 401) window.location.href = '/prelogin';
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error || 'Something went wrong');
  return data;
}

function post(action, input = {}) {
  return request({
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, ...input }),
  });
}

export default function AutomationPage() {
  const [data, setData] = useState(null);
  const [settings, setSettings] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState('');
  const [testMessage, setTestMessage] = useState('What is the price for a website?');
  const [testReply, setTestReply] = useState(null);
  const [contact, setContact] = useState(EMPTY_CONTACT);
  const [message, setMessage] = useState(EMPTY_MESSAGE);

  const load = useCallback(async () => {
    try {
      const next = await request();
      setData(next);
      setSettings((current) => current || next.settings); // keep unsaved edits
    } catch (err) {
      setNotice({ ok: false, text: err.message, section: 'page' });
    }
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, 15000);
    return () => clearInterval(timer);
  }, [load]);

  /** Runs an action, shows the outcome beside its section, and refreshes the page data. */
  async function run(section, action, input, success) {
    setBusy(section);
    setNotice(null);
    try {
      const { result } = await post(action, input);
      await load();
      if (success) setNotice({ ok: true, text: success, section });
      return result || true;
    } catch (err) {
      setNotice({ ok: false, text: err.message, section });
      return null;
    } finally {
      setBusy('');
    }
  }

  function noticeFor(section) {
    if (notice?.section !== section) return null;
    return <p role="status" style={{ color: notice.ok ? '#0f5132' : '#b42318', fontSize: 14, margin: '12px 0 0' }}>{notice.text}</p>;
  }

  if (!data || !settings) {
    return <main style={styles.page}><div style={styles.wrap}>{noticeFor('page') || <p>Loading…</p>}</div></main>;
  }

  const set = (key) => (e) =>
    setSettings({ ...settings, [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const activeContacts = data.contacts.filter((c) => !c.opted_out);

  async function saveSettings(e) {
    e.preventDefault();
    const input = {
      ...settings,
      followupHours: Number(settings.followupHours),
      startHour: Number(settings.startHour),
      endHour: Number(settings.endHour),
    };
    if (await run('settings', 'save_settings', { settings: input }, 'Settings saved.')) {
      setSettings({ ...settings, apiKey: '' });
    }
  }

  async function tryReply(e) {
    e.preventDefault();
    setTestReply(null);
    const result = await run('test', 'try_reply', { message: testMessage });
    if (result) setTestReply(result);
  }

  async function addContact(e) {
    e.preventDefault();
    if (await run('contact', 'add_contact', contact, 'Contact added.')) setContact(EMPTY_CONTACT);
  }

  async function schedule(e) {
    e.preventDefault();
    const sendAt = message.sendAt ? new Date(message.sendAt).toISOString() : '';
    const done = sendAt ? 'Message scheduled.' : 'Sending now. Check the list below for the result.';
    if (await run('message', 'schedule', { ...message, sendAt }, done)) {
      setMessage(EMPTY_MESSAGE);
      if (!sendAt) setTimeout(load, 4000);
    }
  }

  return (
    <main style={styles.page}>
      <div style={styles.wrap}>
        <div style={{ ...styles.row, alignItems: 'center', justifyContent: 'space-between' }}>
          <h1 style={{ margin: 0, fontSize: 26 }}>Automation</h1>
          <a href="/login" style={{ color: '#1f6feb' }}>Back to dashboard</a>
        </div>

        <div style={styles.row}>
          <span style={data.connected ? badge('#d9f2e3', '#0f5132') : badge('#fde7c8', '#7a4100')}>
            {data.connected ? 'WhatsApp connected' : 'WhatsApp not connected'}
          </span>
          <span style={data.settings.repliesEnabled ? badge('#d9f2e3', '#0f5132') : badge('#e8eaf0', '#3b4453')}>
            AI replies {data.settings.repliesEnabled ? 'on' : 'off'}
          </span>
          <span style={data.settings.followupsEnabled ? badge('#d9f2e3', '#0f5132') : badge('#e8eaf0', '#3b4453')}>
            Follow-ups {data.settings.followupsEnabled ? 'on' : 'off'}
          </span>
        </div>
        {data.lastError ? (
          <p style={{ margin: 0, fontSize: 14, color: '#b42318' }}>Last problem ({when(data.lastError.at)}): {data.lastError.message}</p>
        ) : null}
        {noticeFor('page')}

        <form onSubmit={saveSettings} style={styles.card}>
          <h2 style={styles.h2}>1. AI replies and follow-ups</h2>
          <label style={styles.check}>
            <input type="checkbox" checked={settings.repliesEnabled} onChange={set('repliesEnabled')} />
            <span>
              Reply to messages with AI
              <span style={styles.hint}>Replies to everyone who messages this WhatsApp, so use a business number. It stays quiet for 12 hours in a chat after you reply yourself.</span>
            </span>
          </label>
          <label style={styles.check}>
            <input type="checkbox" checked={settings.followupsEnabled} onChange={set('followupsEnabled')} />
            <span>
              Follow up with leads who go quiet
              <span style={styles.hint}>At most two messages each, never to clients, closed leads or people who reply STOP.</span>
            </span>
          </label>

          <label style={styles.label}>
            Claude API key
            <span style={styles.hint}>
              {data.hasApiKey ? 'Saved. Leave empty to keep it.' : 'Create one at platform.claude.com and paste it here. It stays on this computer.'}
            </span>
            <input type="password" autoComplete="off" value={settings.apiKey} onChange={set('apiKey')} placeholder={data.hasApiKey ? '••••••••' : 'sk-ant-…'} style={styles.input} />
          </label>
          <div style={styles.row}>
            <label style={{ ...styles.label, ...styles.cell }}>
              WhatsApp login to use
              <select value={settings.instanceId} onChange={set('instanceId')} style={styles.input}>
                {data.instances.map((id) => <option key={id} value={id}>{id}</option>)}
              </select>
            </label>
            <label style={{ ...styles.label, ...styles.cell }}>
              Your number for alerts (optional)
              <input inputMode="tel" value={settings.ownerNumber} onChange={set('ownerNumber')} placeholder="919876543210" style={styles.input} />
              <span style={styles.hint}>Messages you when a customer needs a person. Use a different number from the one above.</span>
            </label>
          </div>
          <label style={styles.label}>
            Business details the AI may use
            <span style={styles.hint}>The AI answers only from this text. Keep prices up to date.</span>
            <textarea rows={12} value={settings.businessInfo} onChange={set('businessInfo')} style={{ ...styles.input, fontSize: 15, lineHeight: 1.45 }} />
          </label>
          <div style={styles.row}>
            <label style={{ ...styles.label, ...styles.cell }}>
              Hours before the first follow-up
              <input type="number" min="1" max="720" value={settings.followupHours} onChange={set('followupHours')} style={styles.input} />
            </label>
            <label style={{ ...styles.label, ...styles.cell }}>
              Follow up from (hour, India time)
              <input type="number" min="0" max="23" value={settings.startHour} onChange={set('startHour')} style={styles.input} />
            </label>
            <label style={{ ...styles.label, ...styles.cell }}>
              Until (hour, India time)
              <input type="number" min="1" max="24" value={settings.endHour} onChange={set('endHour')} style={styles.input} />
            </label>
          </div>
          <label style={styles.label}>
            First follow-up
            <textarea rows={3} value={settings.followup1} onChange={set('followup1')} style={styles.input} />
          </label>
          <label style={styles.label}>
            Second follow-up (at least 3 days later)
            <textarea rows={3} value={settings.followup2} onChange={set('followup2')} style={styles.input} />
          </label>
          <button type="submit" style={styles.primary} disabled={busy === 'settings'}>{busy === 'settings' ? 'Saving…' : 'Save settings'}</button>
          {noticeFor('settings')}
        </form>

        <form onSubmit={tryReply} style={styles.card}>
          <h2 style={styles.h2}>2. Try the AI</h2>
          <label style={styles.label}>
            Write as if you were a customer
            <span style={styles.hint}>Nothing is sent on WhatsApp. Uses your saved settings.</span>
            <input value={testMessage} onChange={(e) => setTestMessage(e.target.value)} style={styles.input} />
          </label>
          <button type="submit" style={styles.button} disabled={busy === 'test'}>{busy === 'test' ? 'Thinking…' : 'See the reply'}</button>
          {testReply ? (
            <div style={{ marginTop: 14, padding: 14, borderRadius: 12, background: '#e7f6ec', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
              {testReply.reply}
              {testReply.needsHuman ? <p style={{ margin: '10px 0 0', fontSize: 13, color: '#7a4100' }}>This one would be passed to you.</p> : null}
            </div>
          ) : null}
          {noticeFor('test')}
        </form>

        <form onSubmit={schedule} style={styles.card}>
          <h2 style={styles.h2}>3. Reminders and project updates</h2>
          <label style={styles.label}>
            Send to
            <select value={message.contactId} onChange={(e) => setMessage({ ...message, contactId: e.target.value })} style={styles.input} required>
              <option value="">{activeContacts.length ? 'Choose a contact' : 'Add a contact below first'}</option>
              {activeContacts.map((c) => <option key={c.id} value={c.id}>{contactLabel(c)}</option>)}
            </select>
          </label>
          <div style={{ ...styles.row, gap: 8, marginBottom: 14 }}>
            {Object.entries(TEMPLATES).map(([name, text]) => (
              <button key={name} type="button" style={styles.button} onClick={() => setMessage({ ...message, message: text })}>{name}</button>
            ))}
          </div>
          <label style={styles.label}>
            Message
            <textarea rows={3} value={message.message} onChange={(e) => setMessage({ ...message, message: e.target.value })} style={styles.input} required />
          </label>
          <div style={styles.row}>
            <label style={{ ...styles.label, ...styles.cell }}>
              When (leave empty to send now)
              <input type="datetime-local" value={message.sendAt} onChange={(e) => setMessage({ ...message, sendAt: e.target.value })} style={styles.input} />
              <span style={styles.hint}>This computer’s time.</span>
            </label>
            <label style={{ ...styles.label, ...styles.cell }}>
              Repeat
              <select value={message.repeat} onChange={(e) => setMessage({ ...message, repeat: e.target.value })} style={styles.input}>
                <option value="none">Once</option>
                <option value="weekly">Every week</option>
                <option value="monthly">Every month</option>
              </select>
            </label>
          </div>
          <button type="submit" style={styles.primary} disabled={busy === 'message'}>{message.sendAt ? 'Schedule message' : 'Send now'}</button>
          {noticeFor('message')}

          {data.scheduled.map((item) => (
            <div key={item.id} style={{ ...styles.item, marginTop: 14, marginBottom: -14 }}>
              <div style={{ ...styles.row, justifyContent: 'space-between' }}>
                <strong>{contactLabel({ id: item.contact_id, name: item.name })}</strong>
                <span style={item.status === 'waiting' ? badge('#e3ecff', '#1c4aa0') : item.status === 'sent' ? badge('#d9f2e3', '#0f5132') : badge('#fbe3e0', '#8f1d14')}>
                  {STATUS[item.status]}
                </span>
              </div>
              <p style={{ margin: '6px 0', fontSize: 15, overflowWrap: 'anywhere' }}>{item.text}</p>
              <span style={{ fontSize: 13, color: '#5b6472' }}>
                {when(item.send_at)}{item.repeat !== 'none' ? `, ${item.repeat}` : ''}{item.error ? `. ${item.error}` : ''}
              </span>{' '}
              <button type="button" style={styles.button} onClick={() => run('message', 'delete_scheduled', { id: item.id })}>
                {item.status === 'waiting' ? 'Cancel' : 'Remove'}
              </button>
            </div>
          ))}
        </form>

        <section style={styles.card}>
          <h2 style={styles.h2}>4. Leads and clients</h2>
          <form onSubmit={addContact}>
            <div style={styles.row}>
              <label style={{ ...styles.label, ...styles.cell }}>
                Phone number
                <input inputMode="tel" value={contact.number} onChange={(e) => setContact({ ...contact, number: e.target.value })} placeholder="919876543210" style={styles.input} required />
              </label>
              <label style={{ ...styles.label, ...styles.cell }}>
                Name
                <input value={contact.name} onChange={(e) => setContact({ ...contact, name: e.target.value })} style={styles.input} />
              </label>
              <label style={{ ...styles.label, ...styles.cell }}>
                Type
                <select value={contact.stage} onChange={(e) => setContact({ ...contact, stage: e.target.value })} style={styles.input}>
                  <option value="enquiry">Lead (gets follow-ups)</option>
                  <option value="client">Client (no follow-ups)</option>
                </select>
              </label>
            </div>
            <label style={{ ...styles.check, fontWeight: 400 }}>
              <input type="checkbox" checked={contact.consent} onChange={(e) => setContact({ ...contact, consent: e.target.checked })} />
              This person agreed to get WhatsApp messages from my business
            </label>
            <button type="submit" style={styles.button} disabled={busy === 'contact'}>Add contact</button>
            {noticeFor('contact')}
          </form>

          {data.contacts.length === 0 ? <p style={{ color: '#5b6472', marginBottom: 0 }}>People who message you will appear here.</p> : null}
          {data.contacts.map((c) => (
            <div key={c.id} style={{ ...styles.item, marginTop: 14, marginBottom: -14 }}>
              <div style={{ ...styles.row, gap: 8, alignItems: 'center' }}>
                <strong>{contactLabel(c)}</strong>
                {c.name && !c.id.endsWith('@lid') ? <span style={{ fontSize: 14, color: '#5b6472' }}>+{c.id}</span> : null}
                {c.needs_human ? <span style={badge('#fde7c8', '#7a4100')}>Needs you</span> : null}
                {c.opted_out ? <span style={badge('#fbe3e0', '#8f1d14')}>Said STOP</span> : null}
                {c.paused_until > Date.now() ? <span style={badge('#e8eaf0', '#3b4453')}>AI paused</span> : null}
              </div>
              {c.summary ? <p style={{ margin: '6px 0', fontSize: 15 }}>{c.summary}</p> : null}
              <div style={{ ...styles.row, gap: 8, marginTop: 8, alignItems: 'center' }}>
                <select aria-label={`Type for ${contactLabel(c)}`} value={c.stage} style={styles.button} onChange={(e) => run('contact', 'update_contact', { id: c.id, changes: { stage: e.target.value } })}>
                  {Object.entries(STAGES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
                <button type="button" style={styles.button} onClick={() => run('contact', 'update_contact', { id: c.id, changes: { aiOff: !c.ai_off } })}>
                  {c.ai_off ? 'Turn AI on' : 'Turn AI off'}
                </button>
                {c.needs_human ? (
                  <button type="button" style={styles.button} onClick={() => run('contact', 'update_contact', { id: c.id, changes: { handled: true } })}>Done</button>
                ) : null}
                <button
                  type="button"
                  style={styles.button}
                  onClick={() => {
                    if (window.confirm(`Delete ${contactLabel(c)}, their saved chat and scheduled messages?`)) run('contact', 'delete_contact', { id: c.id });
                  }}
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </section>
      </div>
    </main>
  );
}
