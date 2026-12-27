/**
 * /api/auth/change_password
 *
 * Needs an admin session (see middleware.js) and the current password.
 */

const {
  changePassword,
  checkPassword,
  isLockedOut,
  passwordProblem,
  setSessionCookie,
} = require('../../../lib/auth');

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  try {
    if (isLockedOut()) {
      return res.status(429).json({ ok: false, error: 'Too many wrong passwords. Try again in 15 minutes.' });
    }

    const { currentPassword, newPassword } = req.body || {};
    const problem = passwordProblem(newPassword);
    if (problem) return res.status(400).json({ ok: false, error: problem });
    if (!(await checkPassword(currentPassword))) {
      return res.status(403).json({ ok: false, error: 'The current password is wrong.' });
    }

    await changePassword(newPassword);
    setSessionCookie(req, res);
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('[auth/change_password] Error:', err);
    return res.status(500).json({ ok: false, error: 'Password change failed' });
  }
}
