import { useEffect, useMemo, useState } from 'react';

export default function DowntimePage() {
  const [schedules, setSchedules] = useState([]);
  const [instances, setInstances] = useState([]);
  const [instanceId, setInstanceId] = useState('');
  const [targetType, setTargetType] = useState('number');
  const [targetNumber, setTargetNumber] = useState('');
  const [messageTemplate, setMessageTemplate] = useState('Auto ping {{timestamp_local}}');
  const [intervalMinutes, setIntervalMinutes] = useState(60);
  const [jitterMinutes, setJitterMinutes] = useState(5);
  const [enabled, setEnabled] = useState(true);
  const [editingId, setEditingId] = useState(null);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');

  const refreshKey = useMemo(() => Date.now(), []);

  async function loadInstances() {
    try {
      const res = await fetch('/api/list_instances');
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to load instances');
      const list = Array.isArray(data.instances) ? data.instances : [];
      setInstances(list);
      if (!instanceId && list[0]?.instanceId) {
        setInstanceId(list[0].instanceId);
      }
    } catch (err) {
      setError(err?.message || 'Failed to load instances');
    }
  }

  async function loadSchedules() {
    try {
      const res = await fetch('/api/downtime/list');
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to load schedules');
      setSchedules(Array.isArray(data.schedules) ? data.schedules : []);
    } catch (err) {
      setError(err?.message || 'Failed to load schedules');
    }
  }

  useEffect(() => {
    loadInstances();
    loadSchedules();
  }, [refreshKey]);

  async function createSchedule(e) {
    e.preventDefault();
    setError('');
    setStatus('');
    try {
      const res = await fetch('/api/downtime/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          instanceId,
          targetType,
          targetNumber: targetType === 'number' ? targetNumber : '',
          messageTemplate,
          intervalMinutes: Number(intervalMinutes),
          jitterMinutes: Number(jitterMinutes),
          enabled: enabled ? 1 : 0,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Create failed');
      setStatus('Schedule created');
      await loadSchedules();
      setEditingId(null);
    } catch (err) {
      setError(err?.message || 'Create failed');
    }
  }

  async function updateSchedule(e) {
    e.preventDefault();
    if (!editingId) return;
    setError('');
    setStatus('');
    try {
      const res = await fetch('/api/downtime/update', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: editingId,
          instanceId,
          targetType,
          targetNumber: targetType === 'number' ? targetNumber : '',
          messageTemplate,
          intervalMinutes: Number(intervalMinutes),
          jitterMinutes: Number(jitterMinutes),
          enabled: enabled ? 1 : 0,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Update failed');
      setStatus('Schedule updated');
      await loadSchedules();
      setEditingId(null);
    } catch (err) {
      setError(err?.message || 'Update failed');
    }
  }

  function startEdit(schedule) {
    setEditingId(schedule.id);
    setInstanceId(schedule.instance_id);
    setTargetType(schedule.target_type || 'number');
    setTargetNumber(schedule.target_number || '');
    setMessageTemplate(schedule.message_template || '');
    setIntervalMinutes(schedule.interval_minutes || 60);
    setJitterMinutes(schedule.jitter_minutes || 0);
    setEnabled(Boolean(schedule.enabled));
  }

  function cancelEdit() {
    setEditingId(null);
  }

  async function runNow(id) {
    setError('');
    setStatus('');
    try {
      const res = await fetch('/api/downtime/run_now', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Run now failed');
      setStatus('Run now queued');
    } catch (err) {
      setError(err?.message || 'Run now failed');
    }
  }

  async function pauseAll(nextEnabled) {
    setError('');
    setStatus('');
    try {
      const res = await fetch('/api/downtime/pause_all', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: nextEnabled ? 1 : 0 }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Pause all failed');
      setStatus(nextEnabled ? 'All schedules enabled' : 'All schedules paused');
      await loadSchedules();
    } catch (err) {
      setError(err?.message || 'Pause all failed');
    }
  }

  async function toggleSchedule(id, nextEnabled) {
    setError('');
    setStatus('');
    try {
      const res = await fetch('/api/downtime/toggle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, enabled: nextEnabled ? 1 : 0 }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Toggle failed');
      setStatus('Updated');
      await loadSchedules();
    } catch (err) {
      setError(err?.message || 'Toggle failed');
    }
  }

  async function deleteSchedule(id) {
    setError('');
    setStatus('');
    try {
      const res = await fetch('/api/downtime/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Delete failed');
      setStatus('Deleted');
      await loadSchedules();
    } catch (err) {
      setError(err?.message || 'Delete failed');
    }
  }

  const styles = {
    page: {
      fontFamily: '"Space Grotesk", "Segoe UI", Tahoma, sans-serif',
      padding: 24,
      minHeight: '100vh',
      background: 'radial-gradient(1200px 600px at 10% 5%, #fff1e6 0%, #f7f7fb 45%, #eef5ff 100%)',
    },
    container: { maxWidth: 980, margin: '0 auto' },
    card: {
      background: '#fff',
      borderRadius: 12,
      border: '1px solid #e6e6ef',
      padding: 16,
      boxShadow: '0 10px 24px rgba(18, 21, 34, 0.06)',
    },
    label: { fontSize: 12, color: '#555', marginBottom: 6 },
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
      padding: 12,
      borderRadius: 10,
      border: '1px solid #ddd',
      background: '#fbfbfd',
      minHeight: 90,
    },
    button: {
      padding: '10px 14px',
      borderRadius: 8,
      border: '1px solid #1f6feb',
      background: 'linear-gradient(180deg, #2a7bff 0%, #1f6feb 100%)',
      color: '#fff',
      fontWeight: 600,
      cursor: 'pointer',
    },
    secondaryButton: {
      padding: '8px 12px',
      borderRadius: 8,
      border: '1px solid #d9e2f2',
      background: '#ffffff',
      color: '#1f2937',
      fontWeight: 600,
      cursor: 'pointer',
    },
    grid: { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 },
    pill: (enabled) => ({
      display: 'inline-block',
      padding: '2px 8px',
      borderRadius: 999,
      fontSize: 11,
      border: `1px solid ${enabled ? '#bfe7cf' : '#f4d0d0'}`,
      background: enabled ? '#e6ffed' : '#fff1f1',
      color: enabled ? '#0f5132' : '#7a1b1b',
    }),
  };

  return (
    <main style={styles.page}>
      <div style={styles.container}>
        <h1>Downtime Tracker</h1>
        <p>Create schedules to send a message at a fixed interval with random jitter.</p>

        {error ? <div style={{ color: 'crimson', marginBottom: 10 }}>{error}</div> : null}
        {status ? <div style={{ color: '#0f5132', marginBottom: 10 }}>{status}</div> : null}

        <section style={styles.card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
            <h2 style={{ marginTop: 0 }}>{editingId ? 'Edit Schedule' : 'Create Schedule'}</h2>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button style={styles.secondaryButton} type="button" onClick={() => pauseAll(false)}>Pause all</button>
              <button style={styles.secondaryButton} type="button" onClick={() => pauseAll(true)}>Enable all</button>
            </div>
          </div>
          <form onSubmit={editingId ? updateSchedule : createSchedule} style={{ display: 'grid', gap: 12 }}>
            <div style={styles.grid}>
              <label style={styles.label}>
                Instance
                <select style={styles.input} value={instanceId} onChange={(e) => setInstanceId(e.target.value)}>
                  {instances.map((inst) => (
                    <option key={inst.instanceId} value={inst.instanceId}>
                      {inst.instanceId}
                    </option>
                  ))}
                </select>
              </label>

              <label style={styles.label}>
                Target Type
                <select style={styles.input} value={targetType} onChange={(e) => setTargetType(e.target.value)}>
                  <option value="number">Manual number</option>
                  <option value="self">Self (logged-in)</option>
                </select>
              </label>
            </div>

            {targetType === 'number' ? (
              <label style={styles.label}>
                Target Number
                <input style={styles.input} value={targetNumber} onChange={(e) => setTargetNumber(e.target.value)} placeholder="15551234567" />
              </label>
            ) : null}

            <label style={styles.label}>
              Message Template
              <textarea
                style={styles.textarea}
                value={messageTemplate}
                onChange={(e) => setMessageTemplate(e.target.value)}
              />
              <div style={{ fontSize: 12, color: '#666', marginTop: 6 }}>
                Use: {'{timestamp}'}, {'{timestamp_local}'}, {'{runCount}'}, {'{instanceId}'}, {'{target}'}
              </div>
            </label>

            <div style={styles.grid}>
              <label style={styles.label}>
                Interval (minutes)
                <input style={styles.input} type="number" min="1" value={intervalMinutes} onChange={(e) => setIntervalMinutes(e.target.value)} />
              </label>
              <label style={styles.label}>
                Random Jitter (+/- minutes)
                <input style={styles.input} type="number" min="0" value={jitterMinutes} onChange={(e) => setJitterMinutes(e.target.value)} />
              </label>
            </div>

            <label style={styles.label}>
              Enabled
              <select style={styles.input} value={enabled ? '1' : '0'} onChange={(e) => setEnabled(e.target.value === '1')}>
                <option value="1">Yes</option>
                <option value="0">No</option>
              </select>
            </label>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button style={styles.button} type="submit">{editingId ? 'Save Changes' : 'Create Schedule'}</button>
              {editingId ? (
                <button style={styles.secondaryButton} type="button" onClick={cancelEdit}>Cancel</button>
              ) : null}
            </div>
          </form>
        </section>

        <section style={{ ...styles.card, marginTop: 16 }}>
          <h2 style={{ marginTop: 0 }}>Schedules</h2>
          {schedules.length === 0 ? (
            <div style={{ color: '#666' }}>No schedules yet.</div>
          ) : (
            <div style={{ display: 'grid', gap: 10 }}>
              {schedules.map((s) => (
                <div key={s.id} style={{ border: '1px solid #e6e6ef', borderRadius: 12, padding: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong>{s.instance_id}</strong>
                    <span style={styles.pill(!!s.enabled)}>{s.enabled ? 'Enabled' : 'Disabled'}</span>
                  </div>
                  <div style={{ fontSize: 12, color: '#666' }}>Target: {s.target_type === 'self' ? 'Self' : s.target_number}</div>
                  <div style={{ fontSize: 12, color: '#666' }}>Interval: {s.interval_minutes} min, Jitter: {s.jitter_minutes} min</div>
                  <div style={{ fontSize: 12, color: '#666' }}>Next: {s.next_send_at ? new Date(s.next_send_at).toLocaleString() : 'soon'}</div>
                  <div style={{ fontSize: 12, color: '#666' }}>Runs: {s.run_count || 0}</div>
                  {s.last_error ? <div style={{ fontSize: 12, color: 'crimson' }}>Last error: {s.last_error}</div> : null}
                  <div style={{ marginTop: 8, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button style={styles.secondaryButton} onClick={() => toggleSchedule(s.id, !s.enabled)}>
                      {s.enabled ? 'Disable' : 'Enable'}
                    </button>
                    <button style={styles.secondaryButton} onClick={() => runNow(s.id)}>
                      Run now
                    </button>
                    <button style={styles.secondaryButton} onClick={() => startEdit(s)}>
                      Edit
                    </button>
                    <button style={styles.secondaryButton} onClick={() => deleteSchedule(s.id)}>
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
