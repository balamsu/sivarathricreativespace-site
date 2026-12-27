/**
 * /api/auth/logout
 */

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  res.setHeader('Set-Cookie', 'wa_admin=; Path=/; HttpOnly; Max-Age=0; SameSite=Lax');
  return res.status(200).json({ ok: true });
}
