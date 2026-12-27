/**
 * /api/auth/setup
 *
 * GET:  tells the login page whether an admin password exists yet.
 * POST: creates the admin login. Works only once.
 */

const { isConfigured, passwordProblem, setSessionCookie, setUpAdmin } = require('../../../lib/auth');

export default async function handler(req, res) {
  try {
    if (req.method === 'GET') {
      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).json({ ok: true, configured: isConfigured() });
    }
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'GET, POST');
      return res.status(405).json({ ok: false, error: 'Method not allowed' });
    }

    const alreadySet = { ok: false, error: 'An admin password already exists. Reload the page and log in.' };
    if (isConfigured()) return res.status(409).json(alreadySet);

    const username = String(req.body?.username || '').trim();
    if (!username || username.length > 100) {
      return res.status(400).json({ ok: false, error: 'Enter a username.' });
    }
    const problem = passwordProblem(req.body?.password);
    if (problem) return res.status(400).json({ ok: false, error: problem });

    if (!(await setUpAdmin(username, req.body.password))) return res.status(409).json(alreadySet);

    setSessionCookie(req, res);
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('[auth/setup] Error:', err);
    return res.status(500).json({ ok: false, error: 'Setup failed' });
  }
}
