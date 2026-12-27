{
const $ = id => document.getElementById(id), el = (t, o = {}, ...k) => { const n = Object.assign(document.createElement(t), o); n.append(...k); return n; };
const SAMPLE = 'sample', DAY = 864e5;
// The address guests open. On claude.ai the page can't see its own address, so it is written here.
const CLAUDE_LINK = 'https://claude.ai/artifact/2pyhGiYLxzZ661hnbJoE4T';
const inClaude = !!window.claude?.use;
const isoDay = d => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
const nice = (iso, l = 'en') => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString(l === 'te' ? 'te-IN' : 'en-IN', { day: 'numeric', month: 'long', year: 'numeric' }); };
const rnd = n => { const a = crypto.getRandomValues(new Uint8Array(n)), s = 'abcdefghjkmnpqrstuvwxyz23456789'; return [...a].map(x => s[x % s.length]).join(''); };
const paint = () => new Promise(r => setTimeout(() => requestAnimationFrame(() => setTimeout(r)), 0));
const urls = new Map();
const src = (p, big) => { const v = big ? p.full : p.thumb; if (typeof v === 'string') return v; const k = p.id + big; if (!urls.has(k)) urls.set(k, URL.createObjectURL(v)); return urls.get(k); };
const forget = p => { for (const b of [true, false]) { const k = p.id + b; if (urls.has(k)) { URL.revokeObjectURL(urls.get(k)); urls.delete(k); } } };

/* ---------- sample wedding ---------- */
let sampleInfo = null;
async function seedSample(force) {
  sampleInfo ??= await (await fetch('sample/index.json')).json();
  const old = await Store.get('events', SAMPLE);
  if (old && !old.closed && old.close >= isoDay(Date.now()) && !force) return;
  if (old) await Store.dropEvent(SAMPLE);
  const now = Date.now();
  await Store.put('events', { id: SAMPLE, name: 'Sample wedding', date: isoDay(now - 2 * DAY), studio: 'Marigold Lane Studio (made up)', contact: 'photos@marigoldlane.example', close: isoDay(now + 30 * DAY), level: 'balanced', live: false, codes: [], reqs: [], stops: 0, made: now });
  for (const [i, p] of sampleInfo.photos.entries()) await Store.put('photos', { id: `sample-${i}`, event: SAMPLE, n: i, name: p.name, thumb: `sample/${p.name.replace('photo', 'thumb')}`, full: `sample/${p.name}`, faces: p.faces.map(f => ({ box: f.box, d: Engine.dec(f.d) })), scanned: true });
}
// Face data past its closing date is erased whenever the page opens.
async function sweep() { const t = isoDay(Date.now()); for (const e of await Store.events()) if (!e.closed && e.close < t) await Store.eraseFaces(e); }

/* ---------- saving files ---------- */
let saver = null;
if (inClaude) window.claude.use('downloads').then(d => { saver = d; }).catch(() => {});
async function save(name, blob) {
  if (inClaude) { if (!saver) throw { code: 'unavailable' }; await saver.save({ filename: name, data: blob }); return; }
  const a = el('a', { href: URL.createObjectURL(blob), download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
const blobOf = async p => typeof p.full === 'string' ? (await fetch(p.full)).blob() : p.full ?? Drive.blob(p.drive);
// Pictures that live in Google Drive: Google's small copy first, the photo itself if that fails.
let lanes = 0; const waiting = [];
const lane = async fn => { if (lanes >= 4) await new Promise(r => waiting.push(r)); lanes++; try { return await fn(); } finally { lanes--; waiting.shift()?.(); } };
function show1(img, p, big) {
  img.referrerPolicy = 'no-referrer'; if (big ? p.full : p.thumb) { img.src = src(p, big); return; }
  const mine = img.dataset.want = p.id + big; if (big && p.thumb) img.src = src(p, false); else img.removeAttribute('src');
  const set = (url, onbad) => { if (img.dataset.want !== mine) return; img.onerror = onbad; img.src = url; };
  const whole = () => lane(async () => { if (img.dataset.want !== mine) return; const k = p.id + true; if (!urls.has(k)) urls.set(k, URL.createObjectURL(await Drive.blob(p.drive))); set(urls.get(k), null); }).catch(() => img.classList.add('lost'));
  lane(() => Drive.small(p.drive, big ? 1600 : 640)).then(u => set(u, whole), whole);
}
// A plain zip. Photos are already compressed, so they are only packed together.
const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ n >>> 1 : n >>> 1; return n >>> 0; });
async function zip(files) {
  const parts = [], dir = []; let at = 0; const enc = new TextEncoder(), used = new Set();
  for (const [name0, blob] of files) {
    let name = name0; for (let i = 2; used.has(name); i++) name = name0.replace(/(\.\w+)?$/, `-${i}$1`); used.add(name);
    const b = new Uint8Array(await blob.arrayBuffer()), n = enc.encode(name); let c = ~0; for (const x of b) c = CRC[(c ^ x) & 255] ^ c >>> 8; c = ~c >>> 0;
    const h = (sig, extra) => { const v = new DataView(new ArrayBuffer(extra ? 46 : 30)); let o = 0; const w = (x, s) => { s === 4 ? v.setUint32(o, x, true) : v.setUint16(o, x, true); o += s; }; w(sig, 4); if (extra) w(20, 2); w(20, 2); w(0x800, 2); w(0, 2); w(0, 2); w(33, 2); w(c, 4); w(b.length, 4); w(b.length, 4); w(n.length, 2); w(0, 2); if (extra) { w(0, 2); w(0, 2); w(0, 2); w(0, 4); w(at, 4); } return new Uint8Array(v.buffer); };
    const l = h(0x04034b50, false); dir.push(h(0x02014b50, true), n); parts.push(l, n, b); at += l.length + n.length + b.length;
  }
  const size = dir.reduce((s, x) => s + x.length, 0), v = new DataView(new ArrayBuffer(22));
  v.setUint32(0, 0x06054b50, true); v.setUint16(8, files.length, true); v.setUint16(10, files.length, true); v.setUint32(12, size, true); v.setUint32(16, at, true);
  return new Blob([...parts, ...dir, v.buffer], { type: 'application/zip' });
}

/* ---------- small dialog ---------- */
function ask(title, text, yes, no = 'Cancel') {
  return new Promise(r => { const d = $('ask'); $('askT').textContent = title; $('askP').textContent = text; $('askYes').textContent = yes; $('askNo').textContent = no; $('askNo').hidden = !no;
    const end = v => { d.onclose = null; d.close(); r(v); }; $('askYes').onclick = () => end(true); $('askNo').onclick = () => end(false); d.onclose = () => r(false); d.showModal(); });
}

/* ---------- pages ---------- */
let ev = null;
const show = id => { for (const v of document.querySelectorAll('.view')) v.hidden = v.id !== id; };
async function route() {
  stopCamera(); if ($('viewer').open) $('viewer').close();
  const h = location.hash.slice(1) || 'start', [kind, id] = h.split(/-(.*)/);
  const side = kind === 'guest' || kind === 'drive' ? 'guest' : kind === 'guide' ? 'guide' : kind === 'desk' || kind === 'event' ? 'desk' : '';
  for (const a of document.querySelectorAll('nav a')) a.dataset.side === side ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  clearGuest(); scrollTo(0, 0);
  if (kind === 'desk') { show('v-desk'); return desk(); }
  if (kind === 'event') { ev = await Store.get('events', id); if (!ev) { location.hash = 'desk'; return; } show('v-event'); return eventPage(); }
  if (kind === 'guest') { ev = await Store.get('events', id); show('v-guest'); return guestPage(); }
  if (kind === 'drive') return driveGuest(id);
  if (kind === 'guide') { show('v-guide'); return words(); }
  show('v-start');
}

/* ---------- start ---------- */
function hero() {
  const who = 'g05', d = Engine.dec(sampleInfo.selfies.find(s => s.id === who).d), hits = [];
  for (const p of sampleInfo.photos) { let b = null; for (const f of p.faces) { const x = Engine.distance(d, Engine.dec(f.d)); if (x < Engine.LEVELS.balanced && (!b || x < b.x)) b = { x, f }; } if (b) hits.push({ p, ...b }); }
  hits.sort((a, b) => b.f.box[2] - a.f.box[2]);
  $('heroFound').replaceChildren(...hits.filter(h => h.p.faces.length > 1).slice(0, 4).map(h => el('span', {}, el('img', { src: `sample/${h.p.name}`, alt: 'Wedding photo with the same guest circled' }), ring(h.f.box))));
}
function ring([x, y, w, h]) { const i = el('i'), g = .25; i.style.cssText = `left:${(x - w * g) * 100}%;top:${(y - h * g) * 100}%;width:${w * (1 + 2 * g) * 100}%;height:${h * (1 + 2 * g) * 100}%`; return i; }

/* ---------- photographer: events ---------- */
async function desk() {
  $('eventForm').hidden = true; $('newEvent').hidden = false;
  const list = (await Store.events()).sort((a, b) => b.made - a.made);
  $('events').replaceChildren(...await Promise.all(list.map(async e => { const ps = await Store.photos(e.id), top = el('div', { className: 'top' });
    top.append(...ps.slice(2, 5).concat(ps.slice(0, 2)).slice(0, 3).map(p => el('img', { src: src(p, false), alt: '' })));
    return el('a', { className: 'card', href: `#event-${e.id}` }, top, el('div', {}, el('h2', { textContent: e.name }), el('p', { textContent: `${nice(e.date)}, ${ps.length} photo${ps.length === 1 ? '' : 's'}${e.closed ? ', closed' : ''}` }))); })));
}
$('newEvent').onclick = () => { const t = Date.now(); $('eventForm').hidden = false; $('newEvent').hidden = true; if (!$('e-date').value) $('e-date').value = isoDay(t); if (!$('e-close').value) $('e-close').value = isoDay(t + 30 * DAY); $('e-name').focus(); };
$('e-cancel').onclick = () => { $('eventForm').hidden = true; $('newEvent').hidden = false; };
$('eventForm').onsubmit = async x => {
  x.preventDefault(); const v = i => $(i).value.trim(), today = isoDay(Date.now());
  if (v('e-close') < today) return $('e-err').textContent = 'The closing date has already passed. Choose today or later.';
  if (v('e-close') > isoDay(Date.now() + 366 * DAY)) return $('e-err').textContent = 'Keep the closing date within a year.';
  $('e-err').textContent = '';
  const e = { id: rnd(12), name: v('e-name'), date: v('e-date'), studio: v('e-studio'), contact: v('e-contact'), close: v('e-close'), level: v('e-level'), live: $('e-live').checked, rights: Date.now(), codes: [], reqs: [], stops: 0, made: Date.now() };
  await Store.put('events', e); $('eventForm').reset(); location.hash = `event-${e.id}`;
};

/* ---------- photographer: one event ---------- */
let halt = false, busy = false;
const linkFor = e => { const local = location.protocol.startsWith('http') && !inClaude; return local ? `${location.origin}${location.pathname}#guest-${e.id}` : CLAUDE_LINK ? `${CLAUDE_LINK}#guest-${e.id}` : ''; };
async function eventPage() {
  const e = ev; $('ev-name').textContent = e.name; $('ev-meta').textContent = `${nice(e.date)}. ${e.studio}. ${e.live ? 'Camera selfies only.' : 'Camera or uploaded selfies.'}`;
  $('ev-guest').href = `#guest-${e.id}`; $('drop').hidden = $('driveBox').hidden = !!e.closed; $('codeOut').textContent = ''; $('scanDone').textContent = '';
  if ($('driveBox').dataset.ev !== e.id) { $('driveBox').dataset.ev = e.id; $('d-link').value = e.drive ? Drive.folderUrl(e.drive) : ''; $('driveErr').textContent = $('phoneNote').textContent = ''; }
  $('d-go').textContent = e.drive ? 'Load new photos' : 'Load photos';
  $('closeText').textContent = e.closed ? 'Face data has been erased. Guests can no longer search.' : `Face data is erased on ${nice(e.close)}, the next time this page opens. Photos stay until you delete them.${e.stops ? ` ${e.stops} guest${e.stops > 1 ? 's have' : ' has'} stopped face search.` : ''}`;
  $('closeDrive').hidden = !e.share; if (e.share) { $('closeFolder').href = Drive.folderUrl(e.drive); $('closeFile').textContent = e.share.name; }
  $('closeNow').hidden = !!e.closed; $('mkCode').closest('.box').hidden = !!e.closed; $('delEvent').textContent = e.id === SAMPLE ? 'Reset the sample' : 'Delete event';
  await wall();
}
// Which link and QR code to show, and whether guests can use their own phones.
const sigOf = ps => { let h = 5381; for (const c of ps.filter(p => p.drive).map(p => `${p.drive.id}${p.hidden ? 1 : 0}${p.faces.length}`).join()) h = h * 33 ^ c.charCodeAt(0); return `${h >>> 0}`; };
function sharing(e, ps) {
  const mine = ps.filter(p => p.drive).length, phones = !!e.share?.file, link = phones ? linkFor(e).replace(/#.*/, `#drive-${Drive.linkPart(e.share.file, e.share.key)}`) : linkFor(e);
  $('link').textContent = link || 'The link appears once this page is published.'; $('copyLink').hidden = !link;
  $('qr').innerHTML = ''; if (link) { const q = qrcode(0, 'M'); q.addData(link); q.make(); $('qr').innerHTML = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); }
  $('linkNote').textContent = e.id === SAMPLE ? 'The sample wedding opens on any phone that can open this page.' : phones ? `This link opens on guests’ own phones, for the ${e.share.n} photo${e.share.n === 1 ? '' : 's'} in the guest file.`
    : `This link opens only on this device. ${!Drive.on ? 'Guests’ own phones need the Drive folder link, which isn’t switched on yet.' : mine ? 'To let guests use their own phones, make the guest file below.' : 'To let guests use their own phones, load the photos from a Drive folder link.'}`;
  $('phones').hidden = !Drive.on || !mine || !!e.closed || e.id === SAMPLE; if ($('phones').hidden) return;
  $('phoneFolder').href = Drive.folderUrl(e.drive); $('mkFile').textContent = e.share ? 'Make the guest file again' : 'Make the guest file';
  $('phoneSteps').hidden = !e.share; $('phoneName').textContent = e.share?.name ?? '';
  const rest = ps.length - mine; $('phoneOld').textContent = [e.share && e.share.sig !== sigOf(ps) ? 'The photos or faces have changed since you made the guest file. Make it again and put the new one in the folder in place of the old one.' : '', rest ? `${rest} photo${rest === 1 ? ' was' : 's were'} added from this device, not from the folder, so other phones can’t show ${rest === 1 ? 'it' : 'them'}.` : ''].filter(Boolean).join(' ');
}
async function dropPhoto(p) { // a photo deleted here is not loaded from the folder again
  await Store.del('photos', p.id); forget(p); if (!p.drive) return;
  const e = await Store.get('events', p.event); e.gone = [...e.gone ?? [], p.drive.id]; await Store.put('events', e); if (ev?.id === e.id) ev = e;
}
const delWords = p => ['Delete this photo?', `The photo and its face data are deleted from this device. This can’t be undone.${p.drive ? ' The photo in your Google Drive stays there until you delete it there too.' : ''}`, 'Delete'];
async function wall() {
  const e = ev, ps = await Store.photos(e.id), faces = ps.reduce((s, p) => s + p.faces.length, 0); if (ev !== e) return;
  sharing(e, ps);
  $('ev-count').textContent = ps.length ? `${ps.length} photo${ps.length > 1 ? 's' : ''}${e.closed ? '' : `, ${faces} face${faces === 1 ? '' : 's'} ready to match`}` : 'No photos yet';
  $('ev-photos').replaceChildren(...ps.map(p => { const f = el('figure', { className: p.hidden ? 'hid' : '' }, el('img', { src: src(p, false), alt: p.name, loading: 'lazy' }));
    f.append(el('small', { textContent: p.hidden ? 'Hidden from guests' : e.closed ? '' : p.faces.length ? `${p.faces.length} face${p.faces.length > 1 ? 's' : ''}` : 'No face found' }));
    const b = el('button', { className: 'del', title: 'Delete this photo' }); b.setAttribute('aria-label', `Delete ${p.name}`); b.onclick = async () => { if (await ask(...delWords(p))) { await dropPhoto(p); wall(); } }; f.append(b); return f; }));
  const rs = e.reqs.filter(r => ps.some(p => p.id === r.photo)); $('reqBox').hidden = !rs.length;
  $('reqs').replaceChildren(...rs.map(r => { const p = ps.find(x => x.id === r.photo), done = async del => { const now = await Store.get('events', e.id); now.reqs = now.reqs.filter(x => x.photo !== r.photo); await Store.put('events', now); ev = now; if (del) await dropPhoto(p); else { p.hidden = false; await Store.put('photos', p); } wall(); };
    const y = el('button', { className: 'btn sm', textContent: 'Delete photo' }), n = el('button', { className: 'btn line sm', textContent: 'Show it again' }); y.onclick = async () => { if (await ask(...delWords(p))) done(true); }; n.onclick = () => done(false);
    return el('div', { className: 'req' }, el('img', { src: src(p, false), alt: p.name }), el('div', {}, el('p', { textContent: 'A guest in this photo asked for it to be removed. It is hidden from all guests now.' }), el('p', { className: 'go' }, y, n))); }));
}
const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
const LEFT = { video: n => many(n, 'video'), heic: n => `${many(n, 'iPhone HEIC photo')} (save ${n === 1 ? 'it' : 'them'} as JPEG first)`, raw: n => `${many(n, 'camera raw file')} (save as JPEG first)`, big: n => `${many(n, 'photo')} over 60 MB`, shortcut: n => `${many(n, 'Drive shortcut')} (put the photo itself in the folder)`, other: n => `${many(n, 'file')} that ${n === 1 ? 'isn’t a photo' : 'aren’t photos'}` };
const leftWords = l => { const t = Object.entries(l).map(([k, n]) => LEFT[k](n)); return t.length ? ` Not included: ${t.join(', ')}.` : ''; };
const names = l => l.length > 6 ? `${l.slice(0, 6).join(', ')} and ${l.length - 6} more` : l.join(', ');
const DRIVE_SAYS = {
  off: 'Folder links aren’t switched on yet.', empty: 'Paste the folder’s link first.',
  notdrive: 'That isn’t a Google Drive link. In Drive, open the folder’s Share box, press Copy link and paste it here.',
  onefile: 'That link opens a single file, not a folder. Copy the link of the folder that holds the photos.',
  mydrive: 'That link opens your own Drive page, not one folder. Open the event’s folder, press Share, then Copy link.',
  closed: 'Google won’t open this. Either it isn’t shared yet, or the link is incomplete. In Drive, set the folder’s General access to “Anyone with the link”, copy the link again and try once more.',
  nodownload: 'Downloading is switched off for this folder. In Drive, open Share, then its settings, and let viewers download.',
  quota: 'Google has paused downloads of this photo because it was opened too many times. Try again tomorrow.',
  slow: 'Google asked this page to slow down. Wait a few minutes, then press the button again. It carries on from where it stopped.',
  net: 'Google Drive didn’t answer. Check the internet, wait a few minutes, then press the button again. It carries on from where it stopped.',
  key: 'The site’s Google Drive key isn’t working, so folder links are off for now. You can still choose the photos or a zip file below.',
  badfile: 'The guest file couldn’t be read. Make it again and put the new one in the folder.'
};
const says = x => DRIVE_SAYS[x?.code] ?? 'Something went wrong with that folder. Try again in a minute.';
// Work through photos one by one. The next one is fetched while this one is checked.
async function addItems(e, items, { left = {}, from = '', before = '' } = {}) {
  let n = (await Store.photos(e.id)).reduce((m, p) => Math.max(m, p.n), -1) + 1, ok = 0, bad = [], faces = 0, end = '', lock = null;
  try { lock = await navigator.wakeLock?.request('screen'); } catch {}
  try {
    await Engine.load(t => { $('scanText').textContent = t; });
    const get = i => { if (i >= items.length || halt) return null; const q = items[i].get(); q.catch(() => {}); return q; };
    let next = get(0);
    for (const [i, it] of items.entries()) {
      if (halt) break; $('scanText').textContent = `Checking photo ${i + 1} of ${items.length}${from && ` from ${from}`}`; await paint();
      const now = next ?? it.get();
      try {
        const f = await now; next = get(i + 1);
        const c = await Engine.toCanvas(f), found = await Engine.faces(c), k = Math.min(1, 520 / Math.max(c.width, c.height)), t = el('canvas', { width: Math.round(c.width * k), height: Math.round(c.height * k) }); t.getContext('2d').drawImage(c, 0, 0, t.width, t.height);
        await Store.put('photos', { id: rnd(16), event: e.id, n: n++, name: it.name, thumb: await Engine.toBlob(t, .8), ...(it.drive ? { drive: it.drive } : { full: f }), faces: found.map(x => ({ box: x.box, d: x.d })) }); ok++; faces += found.length; c.width = c.height = 0;
      } catch (err) {
        if (err?.name === 'QuotaExceededError') { end = ' This browser’s storage is full, so the rest were not added.'; break; }
        if (err?.code === 'stopped') break; if (['slow', 'net', 'key', 'nodownload'].includes(err?.code)) { end = ` ${says(err)}`; break; }
        bad.push(it.name); next = get(i + 1);
      }
      $('scanBar').value = (i + 1) / items.length;
    }
    $('scanDone').textContent = `${before}${many(ok, 'photo')} added, ${many(faces, 'face')} found.${halt ? ' Stopped before the rest. Do the same again to carry on.' : ''}${end}${leftWords(left)}${bad.length ? ` Couldn’t open: ${names(bad)}.` : ''}`;
  } catch { $('scanDone').textContent = 'The face matcher couldn’t start in this browser. Reload the page, or try Chrome or Safari.'; }
  lock?.release().catch(() => {});
}
const begin = text => { busy = true; halt = false; $('scan').hidden = false; $('scanText').textContent = text; $('scanDone').textContent = ''; $('scanBar').value = 0; for (const i of ['files', 'dFiles', 'd-go', 'd-link', 'mkFile', 'findFile']) $(i).disabled = true; };
const finish = async e => { $('scan').hidden = true; busy = false; for (const i of ['files', 'dFiles', 'd-go', 'd-link', 'mkFile', 'findFile']) $(i).disabled = false; if (ev?.id === e.id && !$('v-event').hidden) { ev = await Store.get('events', e.id) ?? ev; const said = $('scanDone').textContent; await eventPage(); $('scanDone').textContent = said; } };
const keyOf = (name, size) => `${size}/${name}`;
// Photos from this device, from the phone's own Drive list, or from a zip that Drive made.
async function addFiles(files) {
  if (busy || !files.length) return; const e = ev; begin('Opening the files');
  try {
    const left = {}, items = [], leave = k => { left[k] = (left[k] ?? 0) + 1; }; let zips = '';
    const take = f => { const k = /^image\/hei[cf]|\.hei[cf]$/i.test(f.type + f.name) && !/^((?!chrome|android).)*safari/i.test(navigator.userAgent) ? 'heic' : Drive.PHOTO.test(f.type) || /^image\/hei/.test(f.type) || /\.(jpe?g|png|webp)$/i.test(f.name) ? '' : /^video\/|\.(mp4|mov|avi|mts)$/i.test(f.type + f.name) ? 'video' : /\.(cr[23]|nef|arw|dng|raf|orf|rw2)$/i.test(f.name) ? 'raw' : 'other'; k ? leave(k) : f.size > Drive.BIG ? leave('big') : items.push(f); };
    for (const f of files) {
      if (!/\.zip$/i.test(f.name) && !/zip/.test(f.type)) { take({ name: f.name, type: f.type, size: f.size, get: async () => f }); continue; }
      try { (await openZip(f)).forEach(take); } catch { zips += `“${f.name}” couldn’t be opened as a zip file. Download it from Drive again. `; }
    }
    const have = new Set((await Store.photos(e.id)).map(p => keyOf(p.name, p.full?.size ?? p.drive?.size))), fresh = items.filter(f => !have.has(keyOf(f.name, f.size))), old = items.length - fresh.length;
    const before = `${zips}${old ? `${many(old, 'photo was', 'photos were')} already here. ` : ''}`;
    if (fresh.length) await addItems(e, fresh, { left, before }); else $('scanDone').textContent = `${before.trimEnd()}${old ? '' : `${before ? ' ' : ''}No new photos were added.`}${leftWords(left)}`;
  } catch { $('scanDone').textContent = 'Those files couldn’t be read. Try again with fewer photos.'; }
  await finish(e);
}
for (const i of ['files', 'dFiles']) $(i).onchange = x => { addFiles([...x.target.files]); x.target.value = ''; };
// A whole folder, from its link.
$('driveForm').onsubmit = async x => {
  x.preventDefault(); if (busy) return; const e = ev, err = t => { $('driveErr').textContent = t; }; err('');
  let ref; try { ref = Drive.parse($('d-link').value); } catch (z) { return err(says(z)); }
  begin('Opening the folder');
  try {
    const got = await Drive.list(ref, { stopped: () => halt, say: n => { $('scanText').textContent = `Reading the folder: ${many(n, 'photo')} so far`; } });
    const now = await Store.get('events', e.id); now.drive = { id: got.id, rk: got.rk, name: got.name }; await Store.put('events', now);
    const have = await Store.photos(e.id), ids = new Set(have.filter(p => p.drive).map(p => p.drive.id)), gone = new Set(now.gone ?? []), local = new Map(have.filter(p => !p.drive && p.full?.size).map(p => [keyOf(p.name, p.full.size), p]));
    const items = []; let old = 0, skip = 0;
    for (const f of got.photos) {
      const drive = { id: f.id, rk: f.rk, size: f.size, type: f.type, folder: got.id }, twin = local.get(keyOf(f.name, f.size));
      if (ids.has(f.id)) old++; else if (gone.has(f.id)) skip++; else if (twin) { twin.drive = drive; await Store.put('photos', twin); local.delete(keyOf(f.name, f.size)); old++; } else items.push({ name: f.name, drive, get: () => Drive.blob(drive, () => halt) });
    }
    const lost = got.more ? [] : have.filter(p => p.drive?.folder === got.id && !got.ids.has(p.drive.id));
    if (lost.length && await ask('Remove missing photos?', `${many(lost.length, 'photo is', 'photos are')} no longer in the Drive folder. Remove ${lost.length === 1 ? 'it' : 'them'} from this event too?`, 'Remove', 'Keep')) for (const p of lost) { await Store.del('photos', p.id); forget(p); }
    const before = `${old ? `${many(old, 'photo was', 'photos were')} already here. ` : ''}${skip ? `${many(skip, 'photo', 'photos')} you deleted here ${skip === 1 ? 'was' : 'were'} skipped. ` : ''}${got.more ? 'The folder has more than 300 folders inside it, so some were not opened. ' : ''}`;
    if (items.length) await addItems(e, items, { left: got.left, from: `“${got.name}”`, before });
    else $('scanDone').textContent = `${before}${got.photos.length ? 'There are no new photos in this folder.' : `“${got.name}” opened, but it has no JPEG, PNG or WebP photos.`}${leftWords(got.left)}`;
  } catch (z) { if (z?.code === 'stopped') $('scanDone').textContent = 'Stopped. Nothing new was added.'; else { err(says(z)); if (z?.name === 'QuotaExceededError') err('This browser’s storage is full.'); } }
  await finish(e);
};
// The guest file: what other phones need to match a selfie, locked with a key that is only in the event link.
$('mkFile').onclick = async () => {
  if (busy) return; const e = await Store.get('events', ev.id), ps = await Store.photos(e.id), use = ps.filter(p => p.drive && !p.hidden && p.faces.length), say = t => { $('phoneNote').textContent = t; };
  if (!use.length) return say('No faces have been found in the Drive photos yet, so there is nothing to share.');
  if (!await ask('Make the guest file?', `It holds the face number patterns from ${many(use.length, 'photo')}, locked so that only someone with the event link can use it. You put it in your Drive folder. Anyone who gets the event link can search with a selfie, and a person with technical skill could use it to reach the other photos too. Share it only with people who were at the event.`, 'Make the file')) return;
  const share = { key: e.share?.key ?? Drive.newKey(), name: e.share?.name ?? `guest-file-${rnd(6)}.fmp`, sig: sigOf(ps), n: use.length, made: Date.now(), file: null };
  const data = { v: 1, made: share.made, name: e.name, date: e.date, studio: e.studio, contact: e.contact, close: e.close, level: e.level, live: !!e.live, photos: use.map(p => ({ i: p.drive.id, ...(p.drive.rk && { k: p.drive.rk }), n: p.name, s: p.drive.size, f: p.faces.map(f => Drive.packFace(f.d)) })) };
  try { await save(share.name, await Drive.lock(data, share.key)); } catch { return say('The file couldn’t be saved in this view. Open the page in Chrome or Safari.'); }
  const now = await Store.get('events', e.id); now.share = share; await Store.put('events', now); ev = now; await eventPage(); say('The file is saved on this device, usually in Downloads. Now do steps 2 and 3.');
};
$('findFile').onclick = async () => {
  if (busy) return; const e = ev, say = t => { if (ev?.id === e.id) $('phoneNote').textContent = t; }; $('findFile').disabled = true; say('Looking in the folder');
  try {
    const got = await Drive.list(e.drive), stem = e.share.name.replace(/\.fmp$/, ''), files = got.guest.filter(f => f.name.startsWith(stem)); let hit = null, stale = false;
    for (const f of files) { try { const d = await Drive.unlock(await Drive.blob(f), e.share.key); if (d.made === e.share.made) { hit = f; break; } stale = true; } catch (z) { if (z.code !== 'badfile') throw z; } }
    if (!hit) say(stale ? 'Only an older guest file is in the folder. Put the newest one there and delete the old one.' : 'The guest file isn’t in the folder yet. Put it there, wait until Drive has finished uploading, and press this again.');
    else { const now = await Store.get('events', e.id); now.share.file = { id: hit.id, rk: hit.rk }; await Store.put('events', now); if (ev?.id === e.id) { ev = now; await eventPage(); } say(`Ready. The link and QR code above now open on guests’ phones.${files.length > 1 ? ' Delete the older guest files from the folder.' : ''}`); }
  } catch (z) { say(says(z)); }
  $('findFile').disabled = false;
};
$('scanStop').onclick = () => { halt = true; };
for (const t of ['dragover', 'dragleave', 'drop']) $('drop').addEventListener(t, x => { x.preventDefault(); $('drop').classList.toggle('over', t === 'dragover'); if (t === 'drop') addFiles([...x.dataTransfer.files]); });
$('copyLink').onclick = async () => { try { await navigator.clipboard.writeText($('link').textContent); $('copyLink').textContent = 'Copied'; } catch { $('copyLink').textContent = 'Select the link above to copy it'; } setTimeout(() => $('copyLink').textContent = 'Copy link', 2500); };
$('mkCode').onclick = async () => { const c = String(crypto.getRandomValues(new Uint32Array(1))[0] % 900000 + 100000), e = await Store.get('events', ev.id); e.codes = [...e.codes, { c, until: Date.now() + DAY }]; await Store.put('events', e); ev = e; $('codeOut').textContent = c; };
$('closeNow').onclick = async () => { if (await ask('Erase face data now?', 'Guests can no longer find photos by selfie in this event on this device. This can’t be undone. Your photos stay.' + (ev.share ? ' Guests’ own phones can still search until you also delete the guest file from your Drive folder.' : ''), 'Erase face data')) { await Store.eraseFaces(ev); ev = await Store.get('events', ev.id); eventPage(); } };
$('delEvent').onclick = async () => { if (ev.id === SAMPLE) { await seedSample(true); ev = await Store.get('events', SAMPLE); return eventPage(); } if (await ask('Delete this event?', `All its photos and face data are deleted from this device. This can’t be undone.${ev.drive ? ' Nothing in your Google Drive changes: delete the guest file there and set the folder back to Restricted.' : ''}`, 'Delete event')) { for (const p of await Store.photos(ev.id)) forget(p); await Store.dropEvent(ev.id); location.hash = 'desk'; } };

/* ---------- guest ---------- */
let lang = 'en', G = null, stream = null, step = 'g-consent', msg = null, camOpen = false;
try { lang = localStorage.getItem('fmp-lang') === 'te' ? 'te' : 'en'; } catch {}
const T = (k, v = {}) => WORDS[lang][k].replace(/\{(\w+)\}/g, (_, n) => v[n] ?? '');
const clearGuest = () => { G = null; $('g-agree').checked = $('w-me').checked = $('w-kid').checked = false; $('g-onetime').value = ''; $('kidBox').hidden = true; $('r-wall').replaceChildren(); for (const i of ['g-err', 's-err', 'dlNote']) $(i).textContent = ''; msg = null; };
function go(s) { step = s; for (const x of document.querySelectorAll('.step')) x.hidden = x.id !== s; if (s !== 'g-selfie') stopCamera(); }
function words() {
  const v = $('v-guest'); v.lang = lang; for (const n of v.querySelectorAll('[data-t]')) n.textContent = T(n.dataset.t);
  for (const b of document.querySelectorAll('.lang button')) b.setAttribute('aria-pressed', b.dataset.lang === lang);
  $('camBtn').textContent = T(camOpen ? 's_snap' : 's_open');
  if (ev) { $('g-meta').textContent = `${nice(ev.date, lang)}. ${ev.studio}`; $('g-ends').textContent = T(ev.far ? 'endsF' : 'ends', { date: nice(ev.close, lang) }); $('g-agreeText').textContent = T('c_agree', { event: ev.name }); $('g-contact').textContent = T('c_contact', ev); }
  const f = !!ev?.far; $('g-far').hidden = !f; $('kidNum').hidden = f; $('kidHow').textContent = T(f ? 'c_kidfar' : 'c_kidhow'); $('stopNote').textContent = T(f ? 'r_stopfar' : 'r_stopnote'); guide();
  if (msg) { $('m-title').textContent = T(msg.t); $('m-text').textContent = T(msg.p, ev ?? {}); $('m-btn').textContent = T(msg.b); }
  if (G?.hits) results();
}
function tell(t, p, b, act) { msg = { t, p, b }; $('m-btn').onclick = act; go('g-msg'); words(); }
// An event opened from the photographer's Drive folder on a guest's own phone. Kept in memory only.
let far = null;
const photosOf = async e => e.far ? e.photos : Store.photos(e.id);
async function driveGuest(part) {
  ev = null; show('v-guest'); $('g-name').textContent = 'Find my photos'; $('g-meta').textContent = ''; $('workText').textContent = T('w_open'); go('g-work'); words(); const here = location.hash;
  try {
    if (far?.part !== part) { const d = await Drive.open(part); far = { part, e: { id: 'drive', far: true, name: d.name, date: d.date, studio: d.studio, contact: d.contact, close: d.close, level: d.level, live: d.live, photos: d.photos.map((p, n) => ({ id: `far-${n}`, n, name: p.n, drive: { id: p.i, rk: p.k ?? '', size: p.s }, faces: p.f.map(x => ({ d: Drive.unpackFace(x) })) })) } }; }
    if (location.hash !== here) return; ev = far.e; if (ev.close < isoDay(Date.now())) { ev.closed = true; ev.photos = []; }
    guestPage();
  } catch (z) {
    if (location.hash !== here) return; const again = ['net', 'slow'].includes(z?.code);
    again ? tell('m_netT', 'm_netP', 'm_again', () => driveGuest(part)) : tell('m_goneT', z?.code === 'off' || z?.code === 'key' ? 'm_offP' : 'm_goneP', 'm_home', () => { location.hash = 'start'; });
  }
}
function guestPage() {
  $('g-name').textContent = ev?.name ?? 'Find my photos'; if (!ev) $('g-meta').textContent = '';
  if (!ev) return tell('m_noT', 'm_noP', 'm_noB', () => { location.hash = 'guest-sample'; });
  if (ev.closed) return tell('m_closedT', ev.far ? 'm_closedF' : 'm_closedP', 'm_home', () => { location.hash = 'start'; });
  $('borrow').hidden = ev.id !== SAMPLE; $('upBtn').hidden = !!ev.live; go('g-consent'); words();
}
for (const b of document.querySelectorAll('.lang button')) b.onclick = () => { lang = b.dataset.lang; try { localStorage.setItem('fmp-lang', lang); } catch {} for (const i of ['g-err', 's-err', 'dlNote']) $(i).textContent = ''; words(); };
for (const i of ['w-me', 'w-kid']) $(i).onchange = () => { $('kidBox').hidden = !$('w-kid').checked; };
$('g-next').onclick = async () => {
  const kid = $('w-kid').checked, err = k => { $('g-err').textContent = T(k); };
  if (!kid && !$('w-me').checked) return err('e_who'); if (!$('g-agree').checked) return err('e_agree');
  if (kid && ev.far) return err('c_kidfar');
  if (kid) { const e = await Store.get('events', ev.id), c = $('g-onetime').value.trim(), hit = e.codes.find(x => x.c === c && x.until > Date.now()); if (!hit) return err('e_kid'); e.codes = e.codes.filter(x => x !== hit); await Store.put('events', e); ev = e; }
  $('g-err').textContent = ''; G = { kid, agreed: Date.now() }; go('g-selfie'); words(); Engine.load().catch(() => {});
};
function stopCamera() { stream?.getTracks().forEach(t => t.stop()); stream = null; camOpen = false; $('video').hidden = true; $('video').srcObject = null; $('camBtn').textContent = T('s_open'); }
$('camBtn').onclick = async () => {
  $('s-err').textContent = '';
  if (!camOpen) { $('camBtn').disabled = true; try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 1280 } } }); $('video').srcObject = stream; $('video').hidden = false; await $('video').play(); if ($('g-selfie').hidden) { stopCamera(); $('camBtn').disabled = false; return; } camOpen = true; $('camBtn').textContent = T('s_snap'); } catch { stopCamera(); $('s-err').textContent = T(ev.live ? 's_nocamlive' : 's_nocam'); } $('camBtn').disabled = false; return; }
  const v = $('video'), c = el('canvas', { width: v.videoWidth, height: v.videoHeight }); c.getContext('2d', { willReadFrequently: true }).drawImage(v, 0, 0); search(async () => c);
};
$('selfieFile').onchange = x => { const f = x.target.files[0]; x.target.value = ''; if (f && !ev.live) search(() => Engine.toCanvas(f, 1280)); };

async function search(getCanvas) {
  if (!G || G.running) return; const mine = G; G.running = true; $('s-err').textContent = ''; $('dlNote').textContent = '';
  const back = k => { if (G !== mine) return; G.running = false; go('g-selfie'); $('s-err').textContent = T(k); };
  $('workText').textContent = T('w_load'); go('g-work'); await paint();
  try { await Engine.load(); } catch { return back('s_bad'); }
  let c = null, face = null;
  try { c = await getCanvas(); } catch { return back('s_bad'); }
  $('workText').textContent = T('w_look'); await paint();
  const all = (await Engine.faces(c, { deep: false, minSize: 24 })).sort((a, b) => b.size - a.size); c.width = c.height = 0; c = null; // selfie gone
  if (!all.length) return back('s_none'); if (all[1] && all[1].size > all[0].size * .45) return back('s_many'); if (all[0].size < 80) return back('s_small');
  face = all[0].d; $('workText').textContent = T('w_find'); await paint();
  const max = Engine.LEVELS[ev.level] ?? Engine.LEVELS.balanced, hits = [];
  for (const p of await photosOf(ev)) { if (p.hidden) continue; let b = null; p.faces.forEach((f, i) => { const x = Engine.distance(face, f.d); if (x < max && (!b || x < b.x)) b = { x, i }; }); if (b) hits.push({ p, i: b.i, x: b.x, on: false }); }
  face.fill(0); for (const f of all) f.d.fill(0); face = null; // pattern gone
  if (G !== mine) return; G.running = false; G.hits = hits.sort((a, b) => a.p.n - b.p.n); go('g-results'); results();
}
function results() {
  const n = G.hits.length, k = G.kid ? 'k' : ''; $('r-title').textContent = !n ? T('r_none') : n === 1 ? T(`r_${k}one`) : T(`r_${k}many`, { n }); $('r-sub').textContent = T(n ? 'r_sub' : 'r_nonetext');
  for (const i of ['r-bar', 'stopMe', 'stopNote']) $(i).hidden = !n;
  $('r-wall').replaceChildren(...G.hits.map((h, i) => { const im = el('img', { alt: h.p.name, loading: 'lazy' }), o = el('button', { className: 'open' }, im); show1(im, h.p, false); o.onclick = () => view(i);
    const t = el('input', { type: 'checkbox', checked: h.on }); t.setAttribute('aria-label', T('v_pick')); t.onchange = () => { h.on = t.checked; picks(); }; return el('figure', {}, o, el('label', {}, t)); })); picks();
}
const picks = () => { const n = G.hits.filter(h => h.on).length; $('dlSel').disabled = !n; $('dlSel').textContent = n ? T('r_sel', { n }) : T('r_sel0'); };
const ZIP_MAX = 250e6; // a phone can't build a much bigger zip, so many large photos are saved as two or more
async function give(hs, note) {
  const mine = G, say = t => { if (G === mine) note.textContent = t; };
  try {
    if (hs.length === 1) { if (hs[0].p.drive && !hs[0].p.full) say(T('n_get', { i: 1, n: 1 })); await save(hs[0].p.name, await blobOf(hs[0].p)); }
    else {
      let part = [], size = 0, k = 0; const out = async () => { say(T('n_zip', { n: part.length })); await save(k ? `my-photos-${k + 1}.zip` : 'my-photos.zip', await zip(part)); k++; part = []; size = 0; };
      for (const [i, h] of hs.entries()) { if (h.p.drive && !h.p.full) say(T('n_get', { i: i + 1, n: hs.length })); const b = await blobOf(h.p); if (G !== mine) return; if (part.length && size + b.size > ZIP_MAX) await out(); part.push([h.p.name, b]); size += b.size; }
      await out();
    }
    say(T('n_saved'));
  } catch (e) { say(T(e?.code === 'declined' ? 'n_declined' : e?.code === 'closed' ? 'n_gone' : ['net', 'slow', 'quota', 'nodownload', 'key'].includes(e?.code) ? 'n_net' : 'n_nosave')); }
}
$('dlAll').onclick = () => give(G.hits, $('dlNote')); $('dlSel').onclick = () => give(G.hits.filter(h => h.on), $('dlNote'));
$('again').onclick = () => { G = { kid: G.kid, agreed: G.agreed }; if (G.kid) { clearGuest(); go('g-consent'); } else go('g-selfie'); words(); };
$('finish').onclick = () => { clearGuest(); tell('m_doneT', 'm_doneP', 'm_back', guestPage); };
$('stopMe').onclick = async () => { const hs = G.hits; if (ev.far) return void ask(T('a_stop'), T('a_stopfar', ev), T('a_ok'), ''); if (!await ask(T('a_stop'), T('a_stopp', { n: hs.length }), T('a_stopy'), T('a_no'))) return; for (const h of hs) { const p = await Store.get('photos', h.p.id); if (p) { p.faces.splice(h.i, 1); await Store.put('photos', p); } } const e = await Store.get('events', ev.id); e.stops++; await Store.put('events', e); ev = e; clearGuest(); tell('m_stopT', 'm_stopP', 'm_home', () => { location.hash = 'start'; }); };

/* ---------- guide ---------- */
const bold = t => t.split('*').map((x, i) => i % 2 ? el('b', { textContent: x }) : x);
function guide() {
  const g = GUIDE[lang], v = $('v-guide'); v.lang = lang; $('gd-title').textContent = g.title; $('gd-intro').textContent = g.intro;
  const part = p => { const o = el('ol', { className: 'steps' }, ...p.steps.map(s => el('li', {}, ...[].concat(s).map(l => el('p', {}, ...bold(l)))))); return [el('h2', { textContent: p.title }), ...(p.note ? [el('p', {}, ...bold(p.note))] : []), o]; };
  const two = el('section', {}, ...part(g.two)); if (!Drive.on) two.querySelector('h2').after(el('p', { className: 'agree', textContent: g.soon }));
  $('gd-body').replaceChildren(el('section', {}, ...part(g.one)), two, el('section', {}, ...part(g.stop)), el('section', {}, el('h2', { textContent: g.know.title }), el('ul', { className: 'plain' }, ...g.know.lines.map(l => el('li', {}, ...bold(l))))));
}
for (const n of document.querySelectorAll('.d-on')) n.hidden = !Drive.on; for (const n of document.querySelectorAll('.d-off')) n.hidden = Drive.on;

/* ---------- large photo ---------- */
let at = 0;
function view(i) { at = i; const h = G.hits[i]; show1($('vimg'), h.p, true); $('vimg').alt = h.p.name; $('vdl').textContent = T('v_dl'); $('vnot').textContent = T('v_not'); $('vrem').textContent = T('v_rem'); $('vnote').textContent = ''; $('vprev').disabled = !i; $('vnext').disabled = i === G.hits.length - 1; if (!$('viewer').open) $('viewer').showModal(); }
const dropHit = k => { G.hits.splice(at, 1); $('viewer').close(); results(); $('dlNote').textContent = T(k); };
$('vx').onclick = () => $('viewer').close(); $('vprev').onclick = () => view(at - 1); $('vnext').onclick = () => view(at + 1); $('vdl').onclick = () => give([G.hits[at]], $('vnote')); $('vnot').onclick = () => dropHit('n_not');
$('viewer').onkeydown = x => { if (x.key === 'ArrowLeft' && at) view(at - 1); if (x.key === 'ArrowRight' && at < G.hits.length - 1) view(at + 1); };
$('vrem').onclick = async () => { if (ev.far) { $('vnote').textContent = T('n_remfar', { contact: ev.contact, name: G.hits[at].p.name }); return; } if (!await ask(T('a_rem'), T('a_remp'), T('a_remy'), T('a_no'))) return; const p = await Store.get('photos', G.hits[at].p.id), e = await Store.get('events', ev.id); p.hidden = true; e.reqs.push({ photo: p.id, when: Date.now() }); await Store.put('photos', p); await Store.put('events', e); ev = e; dropHit('n_rem'); };

$('wipe').onclick = async () => { if (await ask('Erase everything?', 'All events, photos and face data this demo saved in this browser are deleted. The sample wedding comes back fresh. Files in Google Drive stay there.', 'Erase')) { await Store.wipe(); await seedSample(true); location.hash === '#start' ? route() : location.hash = 'start'; } };

// When a new version of this page loads, a half-filled event form is put back. Consent is never put back.
const FORM = ['e-name', 'e-date', 'e-studio', 'e-contact', 'e-close', 'e-level'];
window.claude?.hot?.snapshot?.(() => $('eventForm').hidden ? {} : { form: FORM.map(i => $(i).value) });
const refill = d => { if (Array.isArray(d?.form)) { $('newEvent').click(); FORM.forEach((i, k) => { $(i).value = d.form[k] ?? ''; }); } };

/* ---------- begin ---------- */
(async () => {
  try { await seedSample(); await sweep(); hero(); } catch (e) { console.error(e); }
  $('borrowFaces').replaceChildren(...['g05', 'g04', 'g07', 'g11', 'g03', 'g08'].map((s, i) => { const b = el('button', {}, el('img', { src: `sample/selfie-${s}.jpg`, alt: `Sample guest ${i + 1}`, loading: 'lazy' })); b.onclick = () => search(async () => Engine.toCanvas(await (await fetch(`sample/selfie-${s}.jpg`)).blob(), 1280)); return b; }));
  addEventListener('hashchange', route); await route(); window.claude?.hot?.ready ? window.claude.hot.ready(refill) : refill(window.claude?.hot?.data); document.documentElement.dataset.ready = '1';
})();
}
