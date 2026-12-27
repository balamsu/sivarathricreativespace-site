/**
 * /api/auth/login
 */

const { checkLogin, isConfigured, isLockedOut, setSessionCookie } = require('../../../lib/auth');

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  try {
    if (!isConfigured()) {
      return res.status(409).json({ ok: false, error: 'Create the admin password first.' });
    }
    if (isLockedOut()) {
      return res.status(429).json({ ok: false, error: 'Too many failed logins. Try again in 15 minutes.' });
    }

    const { username, password } = req.body || {};
    if (!(await checkLogin(username, password))) {
      return res.status(401).json({ ok: false, error: 'Wrong username or password.' });
    }

    setSessionCookie(req, res);
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('[auth/login] Error:', err);
    return res.status(500).json({ ok: false, error: 'Login failed' });
  }
}
