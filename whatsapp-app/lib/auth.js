/**
 * Admin login. The username, a salted password hash and the session signing key
 * are stored in the database; the password itself is never stored.
 *
 * Session cookie: "<expiry>.<signature>". Changing the password replaces the
 * signing key, which signs out every other device.
 */

const crypto = require('crypto');
const { promisify } = require('util');
const { getAdmin, createAdmin, updateAdminPassword } = require('./db');

const scrypt = promisify(crypto.scrypt);

const COOKIE_NAME = 'wa_admin';
const SESSION_SECONDS = 7 * 24 * 60 * 60;
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 200;
const MAX_FAILURES = 10;
const WINDOW_MS = 15 * 60 * 1000;

const failures = (globalThis.__loginFailures = globalThis.__loginFailures || []);

function hashPassword(password, salt) {
  return scrypt(password, Buffer.from(salt, 'hex'), 64);
}

async function newSecrets(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  return {
    salt,
    passwordHash: (await hashPassword(password, salt)).toString('hex'),
    sessionKey: crypto.randomBytes(32).toString('hex'),
  };
}

/** Returns an error message, or null if the password is acceptable. */
function passwordProblem(password) {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    return `Use at least ${MIN_PASSWORD_LENGTH} characters for the password.`;
  }
  if (password.length > MAX_PASSWORD_LENGTH) return 'That password is too long.';
  return null;
}

function isLockedOut() {
  while (failures.length && Date.now() - failures[0] >= WINDOW_MS) failures.shift();
  return failures.length >= MAX_FAILURES;
}

function isConfigured() {
  return Boolean(getAdmin());
}

/** Create the admin login. Returns false if one already exists. */
async function setUpAdmin(username, password) {
  return createAdmin({ username, ...(await newSecrets(password)) });
}

async function checkPassword(password) {
  const admin = getAdmin();
  if (!admin || typeof password !== 'string' || password.length > MAX_PASSWORD_LENGTH) {
    failures.push(Date.now());
    return false;
  }
  const actual = await hashPassword(password, admin.salt);
  const ok = crypto.timingSafeEqual(actual, Buffer.from(admin.passwordHash, 'hex'));
  if (!ok) failures.push(Date.now());
  return ok;
}

async function checkLogin(username, password) {
  const passwordOk = await checkPassword(password);
  const usernameOk = String(username ?? '').trim() === getAdmin()?.username;
  if (passwordOk && !usernameOk) failures.push(Date.now());
  return passwordOk && usernameOk;
}

async function changePassword(password) {
  updateAdminPassword(await newSecrets(password));
}

function sign(expires, sessionKey) {
  return crypto.createHmac('sha256', Buffer.from(sessionKey, 'hex')).update(expires).digest();
}

function setSessionCookie(req, res) {
  const expires = String(Date.now() + SESSION_SECONDS * 1000);
  const value = `${expires}.${sign(expires, getAdmin().sessionKey).toString('hex')}`;
  const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `${COOKIE_NAME}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_SECONDS}${secure}`
  );
}

function isValidSession(value) {
  const [expires, signature] = String(value || '').split('.');
  if (!expires || !/^[0-9a-f]{64}$/.test(signature || '') || !(Number(expires) > Date.now())) return false;
  const admin = getAdmin();
  if (!admin) return false;
  return crypto.timingSafeEqual(Buffer.from(signature, 'hex'), sign(expires, admin.sessionKey));
}

module.exports = {
  COOKIE_NAME,
  passwordProblem,
  isLockedOut,
  isConfigured,
  setUpAdmin,
  checkPassword,
  checkLogin,
  changePassword,
  setSessionCookie,
  isValidSession,
};
