/**
 * Admin session cookie: "<expiry>.<signature>", signed with a key derived from
 * ADMIN_PASSWORD. Changing the password signs everyone out.
 * Uses Web Crypto so it works in both middleware and API routes.
 */

export const COOKIE_NAME = 'wa_admin';
export const SESSION_SECONDS = 7 * 24 * 60 * 60;

const encoder = new TextEncoder();

function adminPassword() {
  return String(process.env.ADMIN_PASSWORD || '');
}

async function hmac(text) {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(`wa-admin-session:${adminPassword()}`),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const bytes = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(text)));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function sameText(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function isPasswordConfigured() {
  return adminPassword().length > 0;
}

export async function checkLogin(username, password) {
  if (!isPasswordConfigured()) return false;
  const expectedUser = process.env.ADMIN_USERNAME || 'admin';
  // Compare signatures, not raw values, so timing reveals nothing.
  const [u1, u2, p1, p2] = await Promise.all(
    [String(username ?? ''), expectedUser, String(password ?? ''), adminPassword()].map(hmac)
  );
  return sameText(u1, u2) && sameText(p1, p2);
}

export async function createSession() {
  const expires = String(Date.now() + SESSION_SECONDS * 1000);
  return `${expires}.${await hmac(expires)}`;
}

export async function isValidSession(value) {
  if (!isPasswordConfigured()) return false;
  const [expires, signature] = String(value || '').split('.');
  if (!expires || !signature || !(Number(expires) > Date.now())) return false;
  return sameText(signature, await hmac(expires));
}
