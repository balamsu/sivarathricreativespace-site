/**
 * /account
 *
 * Change the admin password.
 */

import { useState } from 'react';

const EMPTY = { currentPassword: '', newPassword: '', confirm: '' };

const FIELDS = [
  { key: 'currentPassword', label: 'Current password', autoComplete: 'current-password' },
  { key: 'newPassword', label: 'New password (at least 8 characters)', autoComplete: 'new-password' },
  { key: 'confirm', label: 'Type the new password again', autoComplete: 'new-password' },
];

const styles = {
  page: { fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif', padding: 24, background: '#f7f7fb', minHeight: '100vh' },
  card: { maxWidth: 420, margin: '0 auto', background: '#fff', padding: 28, borderRadius: 16, border: '1px solid #e6e6ef' },
  label: { display: 'block', marginBottom: 14, fontSize: 13, color: '#444' },
  input: { boxSizing: 'border-box', width: '100%', height: 44, padding: 12, marginTop: 6, borderRadius: 10, border: '1px solid #dcdce6', background: '#fafafe', fontSize: 16 },
  button: { width: '100%', padding: 12, borderRadius: 10, border: '1px solid #1f6feb', background: '#1f6feb', color: '#fff', fontWeight: 700, cursor: 'pointer' },
};

export default function AccountPage() {
  const [form, setForm] = useState(EMPTY);
  const [message, setMessage] = useState(null);
  const [isSaving, setIsSaving] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    if (form.newPassword !== form.confirm) {
      setMessage({ ok: false, text: 'The new passwords do not match.' });
      return;
    }
    setIsSaving(true);
    setMessage(null);
    try {
      const res = await fetch('/api/auth/change_password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword: form.currentPassword, newPassword: form.newPassword }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Password change failed');
      setForm(EMPTY);
      setMessage({ ok: true, text: 'Password changed. Other devices have been signed out.' });
    } catch (err) {
      setMessage({ ok: false, text: err?.message || 'Password change failed' });
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <main style={styles.page}>
      <form onSubmit={handleSubmit} style={styles.card}>
        <h1 style={{ marginTop: 0, fontSize: 24 }}>Change password</h1>
        {FIELDS.map((field) => (
          <label key={field.key} style={styles.label}>
            {field.label}
            <input
              type="password"
              value={form[field.key]}
              onChange={(e) => setForm({ ...form, [field.key]: e.target.value })}
              autoComplete={field.autoComplete}
              style={styles.input}
              required
              disabled={isSaving}
            />
          </label>
        ))}
        {message ? (
          <p role="alert" style={{ color: message.ok ? '#0f5132' : 'crimson', fontSize: 14 }}>{message.text}</p>
        ) : null}
        <button type="submit" style={styles.button} disabled={isSaving}>
          {isSaving ? 'Saving…' : 'Change password'}
        </button>
        <p style={{ marginBottom: 0 }}><a href="/login" style={{ color: '#1f6feb' }}>Back to dashboard</a></p>
      </form>
    </main>
  );
}
