/**
 * /api/auth/login
 *
 * Checks ADMIN_USERNAME / ADMIN_PASSWORD from .env.local and starts an admin session.
 */

import {
  COOKIE_NAME,
  SESSION_SECONDS,
  checkLogin,
  createSession,
  isPasswordConfigured,
} from '../../../lib/auth';

const MAX_FAILURES = 10;
const WINDOW_MS = 15 * 60 * 1000;
let failures = [];

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  if (!isPasswordConfigured()) {
    return res.status(503).json({ ok: false, error: 'Set ADMIN_PASSWORD in .env.local, then restart the app.' });
  }

  failures = failures.filter((at) => Date.now() - at < WINDOW_MS);
  if (failures.length >= MAX_FAILURES) {
    return res.status(429).json({ ok: false, error: 'Too many failed logins. Try again in 15 minutes.' });
  }

  const { username, password } = req.body || {};
  if (!(await checkLogin(username, password))) {
    failures.push(Date.now());
    return res.status(401).json({ ok: false, error: 'Invalid credentials' });
  }

  const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `${COOKIE_NAME}=${await createSession()}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_SECONDS}${secure}`
  );
  return res.status(200).json({ ok: true });
}
