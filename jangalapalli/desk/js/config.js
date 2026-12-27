/* The desk uses the CRM page's own address and publishable key, read from ../../crm/config.js, so there is one place to change them.
   A secret key is refused: this file is public. Everything the desk may do is decided by the sign-in and the rules in the database. */
(() => {
  const c = window.SCS_CRM_CONFIG || {}, url = String(c.url || '').replace(/\/$/, ''), key = String(c.anonKey || '');
  const claims = () => { try { return JSON.parse(atob(key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role; } catch (e) { return ''; } };
  const ok = /^https:\/\/[a-z0-9-]+\.supabase\.(co|in)$/.test(url) || c.allowCustomUrl === true, open = /^sb_publishable_[A-Za-z0-9_-]+$/.test(key) || claims() === 'anon';
  window.VILLAGE_DB = { url: ok && open ? url : '', key: ok && open ? key : '', desk: true };
})();
