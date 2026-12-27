/* Google Drive for this page.
   Reads only folders and files shared as "Anyone with the link", with the key in drive-key.js. It never signs in,
   never writes to Drive and never sends a selfie or face data to Google. Also here: opening zip files that Drive
   makes, and the locked "guest file" that lets an event work on guests' own phones. */
const Drive = (() => {
  const KEY = typeof DRIVE_KEY === 'string' ? DRIVE_KEY.trim() : '';
  const on = !!KEY && !window.claude?.use;
  const API = 'https://www.googleapis.com/drive/v3/files', FOLDER = 'application/vnd.google-apps.folder';
  const PHOTO = /^image\/(jpeg|png|webp)$/, BIG = 60e6, DEEP = 300;
  const fail = (code, more) => Object.assign(Error(code), { code, more });
  const nap = ms => new Promise(r => setTimeout(r, ms));

  // What people paste -> { id, rk } or an error that says what is wrong with it.
  function parse(text) {
    let t = String(text ?? '').trim(); if (!t) throw fail('empty');
    if (/^[\w-]{25,}$/.test(t)) return { id: t, rk: '' };
    const m = t.match(/https?:\/\/\S+/); t = m ? m[0] : /^(drive|docs)\.google\.com\//.test(t) ? `https://${t}` : t;
    let u; try { u = new URL(t); } catch { throw fail('notdrive'); }
    if (!/^(drive|docs)\.google\.com$/.test(u.hostname)) throw fail('notdrive');
    const rk = u.searchParams.get('resourcekey') || '', path = u.pathname;
    if (/\/folders\//.test(path)) { const id = path.split('/folders/')[1].split('/').filter(x => /^[\w-]{10,}$/.test(x)).pop(); if (id) return { id, rk }; }
    const q = u.searchParams.get('id'); if (q && /^[\w-]{10,}$/.test(q)) return { id: q, rk };
    if (/\/file\/d\//.test(path)) throw fail('onefile');
    if (/\/(my-drive|home|shared-with-me|recent|starred|search|computers)\b/.test(path) || path === '/') throw fail('mydrive');
    throw fail(u.hostname === 'docs.google.com' ? 'onefile' : 'notdrive');
  }

  // One question to Google. Slow-down answers are tried again, a little later each time.
  async function ask(id, params, rk = '', stopped = () => false, read = r => r.json()) {
    if (!on) throw fail('off');
    const u = new URL(id ? `${API}/${encodeURIComponent(id)}` : API);
    for (const [k, v] of Object.entries({ ...params, supportsAllDrives: 'true', key: KEY })) u.searchParams.set(k, v);
    const headers = rk ? { 'X-Goog-Drive-Resource-Keys': rk } : {};
    for (let go = 0; ; go++) {
      if (stopped()) throw fail('stopped');
      let r = null, code = 'net';
      try { r = await fetch(u, { headers, referrerPolicy: 'strict-origin-when-cross-origin' }); if (r.ok) return await read(r); } catch { r = null; }
      if (r) {
        let e = null; try { e = (await r.json()).error; } catch {}
        const why = [e?.status, ...(e?.errors ?? []).map(x => x.reason), ...(e?.details ?? []).map(x => x.reason)].join(' ');
        if (/API_KEY|keyInvalid|keyExpired|SERVICE_DISABLED|accessNotConfigured|ipRefererBlocked/i.test(why)) throw fail('key', why);
        if (/downloadQuotaExceeded/i.test(why)) throw fail('quota');
        if (/cannotDownload/i.test(why)) throw fail('nodownload');
        code = r.status === 429 || r.status >= 500 || !e || /limit|quota/i.test(why) ? 'slow' : 'closed';
        if (code === 'closed') throw fail('closed', r.status);
      } else if (navigator.onLine === false) throw fail('net');
      if (go >= 4) throw fail(code);
      for (let ms = Math.min(16000, 1000 * 2 ** go) + Math.random() * 500; ms > 0; ms -= 250) { if (stopped()) throw fail('stopped'); await nap(Math.min(250, ms)); }
    }
  }

  const kindOf = f => PHOTO.test(f.mimeType) ? 'photo' : /^image\/hei[cf]/.test(f.mimeType) || /\.hei[cf]$/i.test(f.name) ? 'heic' : /^video\//.test(f.mimeType) ? 'video'
    : /^image\/x-|raw/.test(f.mimeType) || /\.(cr[23]|nef|arw|dng|raf|orf|rw2)$/i.test(f.name) ? 'raw' : /shortcut$/.test(f.mimeType) ? 'shortcut' : 'other';

  // Every photo in the folder and the folders inside it.
  async function list({ id, rk }, { say = () => {}, stopped } = {}) {
    const top = await ask(id, { fields: 'id,name,mimeType,resourceKey' }, rk ? `${id}/${rk}` : '', stopped);
    if (top.mimeType !== FOLDER) throw fail('onefile');
    const out = { id, rk, name: top.name, photos: [], ids: new Set(), guest: [], left: {}, more: false }, todo = [{ id, rk }], seen = new Set([id]);
    const leave = k => { out.left[k] = (out.left[k] ?? 0) + 1; };
    while (todo.length) {
      const d = todo.shift(); let page = '';
      do {
        const r = await ask('', { q: `'${d.id}' in parents and trashed = false`, pageSize: 1000, includeItemsFromAllDrives: 'true', fields: 'nextPageToken,files(id,name,mimeType,size,resourceKey,modifiedTime)', ...(page && { pageToken: page }) }, d.rk ? `${d.id}/${d.rk}` : '', stopped);
        for (const f of r.files ?? []) {
          const one = { id: f.id, rk: f.resourceKey ?? '', name: f.name, size: Number(f.size) || 0, type: f.mimeType, when: f.modifiedTime ?? '' };
          if (f.mimeType === FOLDER) { if (seen.has(f.id)) continue; if (seen.size >= DEEP) { out.more = true; continue; } seen.add(f.id); todo.push(one); continue; }
          if (/^guest-file-.*\.fmp/i.test(f.name)) { out.guest.push(one); continue; }
          const k = kindOf(f); out.ids.add(f.id);
          if (k !== 'photo') leave(k); else if (one.size > BIG) leave('big'); else out.photos.push(one);
        }
        say(out.photos.length); page = r.nextPageToken;
      } while (page);
    }
    out.photos.sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
    out.guest.sort((a, b) => b.when.localeCompare(a.when));
    return out;
  }

  const rkOf = f => f.rk ? `${f.id}/${f.rk}` : '';
  const blob = (f, stopped) => ask(f.id, { alt: 'media' }, rkOf(f), stopped, r => r.blob());
  // Google's own small copy of a photo, to save a guest's mobile data. The address lasts a few hours, so it is asked for each time.
  async function small(f, px) { const r = await ask(f.id, { fields: 'thumbnailLink' }, rkOf(f)); if (!/^https:\/\/[\w.-]+\.(googleusercontent|google)\.com\//.test(r.thumbnailLink ?? '')) throw fail('nothumb'); return r.thumbnailLink.replace(/=s\d+[^/]*$/, `=s${px}`); }
  const folderUrl = f => `https://drive.google.com/drive/folders/${f.id}${f.rk ? `?resourcekey=${f.rk}` : ''}`;

  /* ---------- the guest file ---------- */
  // Locked with AES-GCM. The key travels only in the part of the event link after "#", which browsers don't send to any server.
  const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const newKey = () => b64(crypto.getRandomValues(new Uint8Array(16)));
  const aes = (k, use) => crypto.subtle.importKey('raw', unb64(k), 'AES-GCM', false, [use]);
  const packFace = d => b64(Int16Array.from(d, x => Math.round(Math.max(-1, Math.min(1, x)) * 32767)).buffer);
  const unpackFace = s => Float32Array.from(new Int16Array(unb64(s).buffer), x => x / 32767);
  async function lock(data, k) {
    const iv = crypto.getRandomValues(new Uint8Array(12)), body = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aes(k, 'encrypt'), new TextEncoder().encode(JSON.stringify(data)));
    return new Blob(['FMP1', iv, body], { type: 'application/octet-stream' });
  }
  async function unlock(b, k) {
    const all = new Uint8Array(await b.arrayBuffer()); if (new TextDecoder().decode(all.slice(0, 4)) !== 'FMP1') throw fail('badfile');
    try { return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.slice(4, 16) }, await aes(k, 'decrypt'), all.slice(16)))); } catch { throw fail('badfile'); }
  }
  const linkPart = (f, k) => [f.id, k, f.rk].filter(Boolean).join('.');
  async function open(part) {
    const [id, k, rk = ''] = part.split('.'); if (!/^[\w-]{10,}$/.test(id ?? '') || !/^[\w-]{22}$/.test(k ?? '')) throw fail('closed');
    const f = { id, rk }, info = await ask(id, { fields: 'id,trashed' }, rkOf(f)); if (info.trashed) throw fail('closed');
    return unlock(await blob(f), k);
  }
  return { on, parse, list, blob, small, folderUrl, newKey, packFace, unpackFace, lock, unlock, linkPart, open, PHOTO, BIG };
})();

/* ---------- zip files ---------- */
// Drive packs a downloaded folder as a zip. Files are read out one at a time, so a big zip doesn't fill the memory.
async function openZip(z) {
  const view = async (a, b) => new DataView(await z.slice(a, b).arrayBuffer()), bad = () => Object.assign(Error('zip'), { code: 'zip' });
  const from = Math.max(0, z.size - 65557), end = await view(from, z.size); let i = end.byteLength - 22;
  while (i >= 0 && end.getUint32(i, true) !== 0x06054b50) i--; if (i < 0) throw bad();
  let count = end.getUint16(i + 10, true), size = end.getUint32(i + 12, true), at = end.getUint32(i + 16, true);
  if (i >= 20 && end.getUint32(i - 20, true) === 0x07064b50) { // zips over 4 GB
    const p = Number(end.getBigUint64(i - 12, true)), v = await view(p, p + 56); if (v.getUint32(0, true) !== 0x06064b50) throw bad();
    count = Number(v.getBigUint64(32, true)); size = Number(v.getBigUint64(40, true)); at = Number(v.getBigUint64(48, true));
  }
  const d = await view(at, at + size), text = new TextDecoder(), out = [];
  for (let o = 0, k = 0; k < count; k++) {
    if (o + 46 > d.byteLength || d.getUint32(o, true) !== 0x02014b50) throw bad();
    const flags = d.getUint16(o + 8, true), how = d.getUint16(o + 10, true), n = d.getUint16(o + 28, true), x = d.getUint16(o + 30, true), c = d.getUint16(o + 32, true);
    let packed = d.getUint32(o + 20, true), full = d.getUint32(o + 24, true), start = d.getUint32(o + 42, true); const path = text.decode(new Uint8Array(d.buffer, o + 46, n));
    for (let e = o + 46 + n, stop = e + x; e + 4 <= stop;) { const tag = d.getUint16(e, true), len = d.getUint16(e + 2, true); let q = e + 4; if (tag === 1) { const big = () => { const v = Number(d.getBigUint64(q, true)); q += 8; return v; }; if (full === 0xffffffff) full = big(); if (packed === 0xffffffff) packed = big(); if (start === 0xffffffff) start = big(); } e += 4 + len; }
    o += 46 + n + x + c; const name = path.split('/').pop(); if (!name || /(^|\/)(__MACOSX\/|\._)/.test(path)) continue;
    const type = /\.jpe?g$/i.test(name) ? 'image/jpeg' : /\.png$/i.test(name) ? 'image/png' : /\.webp$/i.test(name) ? 'image/webp' : /\.hei[cf]$/i.test(name) ? 'image/heic' : '';
    out.push({ name, type, size: full, get: async () => {
      if (flags & 1 || (how !== 0 && how !== 8)) throw bad();
      const h = await view(start, start + 30); if (h.getUint32(0, true) !== 0x04034b50) throw bad();
      const a = start + 30 + h.getUint16(26, true) + h.getUint16(28, true), part = z.slice(a, a + packed);
      const b = how ? await new Response(part.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob() : part;
      if (b.size !== full) throw bad(); return new File([b], name, { type });
    } });
  }
  return out;
}
