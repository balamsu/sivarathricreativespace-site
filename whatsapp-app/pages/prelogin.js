/**
 * /prelogin
 *
 * Simple admin gate before accessing /login UI.
 * On first use it creates the admin username and password instead.
 */

import { useEffect, useState } from 'react';

export default function Prelogin() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  // null while checking whether an admin password exists yet
  const [configured, setConfigured] = useState(null);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    fetch('/api/auth/setup')
      .then((res) => res.json())
      .then((data) => {
        if (!data.ok) throw new Error(data.error);
        setConfigured(data.configured);
      })
      .catch(() => setError('Could not reach the server. Reload the page.'));
  }, []);

  const isSetup = configured === false;

  async function handleSubmit(e) {
    e.preventDefault();
    if (isSubmitting) return;

    setError('');
    if (!username.trim() || !password) {
      setError('Username and password are required.');
      return;
    }

    if (isSetup && password !== confirm) {
      setError('The passwords do not match.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch(isSetup ? '/api/auth/setup' : '/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Something went wrong');
      window.location.href = '/login';
    } catch (err) {
      setError(err?.message || 'Login error');
    } finally {
      setIsSubmitting(false);
    }
  }

  const styles = {
    page: {
      fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
      minHeight: '100vh',
      display: 'grid',
      placeItems: 'center',
      background:
        'radial-gradient(1200px 600px at 10% 10%, #eef2ff 0%, #f7f7fb 50%, #f7f7fb 100%)',
      padding: 24,
    },
    wrap: {
      width: '100%',
      maxWidth: 420,
    },
    card: {
      background: '#fff',
      padding: 28,
      borderRadius: 16,
      border: '1px solid #e6e6ef',
      width: '100%',
      boxShadow: '0 12px 40px rgba(0,0,0,0.08)',
    },
    title: { marginTop: 0, marginBottom: 8, fontSize: 24, letterSpacing: -0.2 },
    subtitle: { color: '#666', marginTop: 0, marginBottom: 20, lineHeight: 1.4 },
    label: { display: 'block', marginBottom: 14, fontSize: 13, color: '#444' },
    input: {
      boxSizing: 'border-box',
      width: '100%',
      height: 44,
      padding: 12,
      marginTop: 6,
      borderRadius: 10,
      border: '1px solid #dcdce6',
      background: '#fafafe',
      outline: 'none',
    },
    inputRow: {
      display: 'flex',
      alignItems: 'center',
      gap: 8,
      marginTop: 6,
    },
    inputWithToggle: {
      boxSizing: 'border-box',
      flex: 1,
      height: 44,
      padding: 12,
      borderRadius: 10,
      border: '1px solid #dcdce6',
      background: '#fafafe',
      outline: 'none',
    },
    toggle: {
      boxSizing: 'border-box',
      height: 44,
      padding: '0 12px',
      borderRadius: 10,
      border: '1px solid #dcdce6',
      background: '#fff',
      cursor: 'pointer',
      fontSize: 12,
      color: '#444',
    },
    error: {
      color: 'crimson',
      marginBottom: 12,
      background: '#fff5f5',
      border: '1px solid #ffd6d6',
      padding: '10px 12px',
      borderRadius: 12,
      fontSize: 13,
    },
    button: {
      boxSizing: 'border-box',
      width: '100%',
      padding: 12,
      borderRadius: 10,
      border: '1px solid #1f6feb',
      background: 'linear-gradient(180deg, #2f7bff 0%, #1f6feb 100%)',
      color: '#fff',
      fontWeight: 700,
      letterSpacing: 0.2,
      cursor: 'pointer',
    },
    buttonDisabled: {
      opacity: 0.7,
      cursor: 'not-allowed',
    },
    hint: {
      marginTop: 16,
      color: '#666',
      fontSize: 12,
      lineHeight: 1.4,
    },
    srOnly: {
      position: 'absolute',
      width: 1,
      height: 1,
      padding: 0,
      margin: -1,
      overflow: 'hidden',
      clip: 'rect(0,0,0,0)',
      whiteSpace: 'nowrap',
      borderWidth: 0,
    },
  };

  const submitButtonStyle = isSubmitting
    ? { ...styles.button, ...styles.buttonDisabled }
    : styles.button;

  return (
    <main style={styles.page}>
      <div style={styles.wrap}>
        <form onSubmit={handleSubmit} style={styles.card} aria-busy={isSubmitting}>
          <h1 style={styles.title}>{isSetup ? 'Create your admin password' : 'Admin Login'}</h1>
          <p style={styles.subtitle}>
            {isSetup
              ? 'First time here: choose a username and a password of at least 8 characters.'
              : 'Enter credentials to access the WhatsApp dashboard.'}
          </p>

          <label style={styles.label} htmlFor="prelogin-username">
            Username
            <input
              id="prelogin-username"
              name="username"
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              style={styles.input}
              placeholder="Username"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              required
              disabled={isSubmitting}
            />
          </label>

          <label style={styles.label} htmlFor="prelogin-password">
            Password
            <div style={styles.inputRow}>
              <input
                id="prelogin-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                style={styles.inputWithToggle}
                placeholder="Password"
                autoComplete={isSetup ? 'new-password' : 'current-password'}
                required
                disabled={isSubmitting}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                style={styles.toggle}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                disabled={isSubmitting}
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
          </label>

          {isSetup ? (
            <label style={styles.label} htmlFor="prelogin-confirm">
              Type the password again
              <input
                id="prelogin-confirm"
                name="confirm"
                type={showPassword ? 'text' : 'password'}
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                style={styles.input}
                placeholder="Password"
                autoComplete="new-password"
                required
                disabled={isSubmitting}
              />
            </label>
          ) : null}

          <div style={styles.srOnly} aria-live="polite">
            {isSubmitting ? 'Signing in…' : ''}
          </div>

          {error ? (
            <div style={styles.error} role="alert" aria-live="assertive">
              {error}
            </div>
          ) : null}

          <button type="submit" style={submitButtonStyle} disabled={isSubmitting || configured === null}>
            {isSubmitting ? 'Signing in…' : isSetup ? 'Create password' : 'Login'}
          </button>
        </form>
      </div>
    </main>
  );
}
