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
const blobOf = async p => typeof p.full === 'string' ? (await fetch(p.full)).blob() : p.full;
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
  return new Promise(r => { const d = $('ask'); $('askT').textContent = title; $('askP').textContent = text; $('askYes').textContent = yes; $('askNo').textContent = no;
    const end = v => { d.onclose = null; d.close(); r(v); }; $('askYes').onclick = () => end(true); $('askNo').onclick = () => end(false); d.onclose = () => r(false); d.showModal(); });
}

/* ---------- pages ---------- */
let ev = null;
const show = id => { for (const v of document.querySelectorAll('.view')) v.hidden = v.id !== id; };
async function route() {
  stopCamera(); if ($('viewer').open) $('viewer').close();
  const h = location.hash.slice(1) || 'start', [kind, id] = h.split(/-(.*)/);
  const side = kind === 'guest' ? 'guest' : kind === 'desk' || kind === 'event' ? 'desk' : '';
  for (const a of document.querySelectorAll('nav a')) a.dataset.side === side ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  clearGuest(); scrollTo(0, 0);
  if (kind === 'desk') { show('v-desk'); return desk(); }
  if (kind === 'event') { ev = await Store.get('events', id); if (!ev) { location.hash = 'desk'; return; } show('v-event'); return eventPage(); }
  if (kind === 'guest') { ev = await Store.get('events', id); show('v-guest'); return guestPage(); }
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
  $('ev-guest').href = `#guest-${e.id}`; $('drop').hidden = !!e.closed; $('codeOut').textContent = ''; $('scanDone').textContent = '';
  const link = linkFor(e); $('link').textContent = link || 'The link appears once this page is published.'; $('copyLink').hidden = !link;
  $('qr').innerHTML = ''; if (link) { const q = qrcode(0, 'M'); q.addData(link); q.make(); $('qr').innerHTML = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); }
  $('linkNote').textContent = e.id === SAMPLE ? 'The sample wedding opens on any phone that can open this page.' : 'In this demo, this event opens only on this device. Sharing with guests’ own phones needs the online version.';
  $('closeText').textContent = e.closed ? 'Face data has been erased. Guests can no longer search.' : `Face data is erased on ${nice(e.close)}, the next time this page opens. Photos stay until you delete them.${e.stops ? ` ${e.stops} guest${e.stops > 1 ? 's have' : ' has'} stopped face search.` : ''}`;
  $('closeNow').hidden = !!e.closed; $('mkCode').closest('.box').hidden = !!e.closed; $('delEvent').textContent = e.id === SAMPLE ? 'Reset the sample' : 'Delete event';
  await wall();
}
async function wall() {
  const e = ev, ps = await Store.photos(e.id), faces = ps.reduce((s, p) => s + p.faces.length, 0); if (ev !== e) return;
  $('ev-count').textContent = ps.length ? `${ps.length} photo${ps.length > 1 ? 's' : ''}${e.closed ? '' : `, ${faces} face${faces === 1 ? '' : 's'} ready to match`}` : 'No photos yet';
  $('ev-photos').replaceChildren(...ps.map(p => { const f = el('figure', { className: p.hidden ? 'hid' : '' }, el('img', { src: src(p, false), alt: p.name, loading: 'lazy' }));
    f.append(el('small', { textContent: p.hidden ? 'Hidden from guests' : e.closed ? '' : p.faces.length ? `${p.faces.length} face${p.faces.length > 1 ? 's' : ''}` : 'No face found' }));
    const b = el('button', { className: 'del', title: 'Delete this photo' }); b.setAttribute('aria-label', `Delete ${p.name}`); b.onclick = async () => { if (await ask('Delete this photo?', 'The photo and its face data are deleted from this device. This can’t be undone.', 'Delete')) { await Store.del('photos', p.id); forget(p); wall(); } }; f.append(b); return f; }));
  const rs = e.reqs.filter(r => ps.some(p => p.id === r.photo)); $('reqBox').hidden = !rs.length;
  $('reqs').replaceChildren(...rs.map(r => { const p = ps.find(x => x.id === r.photo), done = async del => { const now = await Store.get('events', e.id); now.reqs = now.reqs.filter(x => x.photo !== r.photo); await Store.put('events', now); if (del) { await Store.del('photos', p.id); forget(p); } else { p.hidden = false; await Store.put('photos', p); } ev = now; wall(); };
    const y = el('button', { className: 'btn sm', textContent: 'Delete photo' }), n = el('button', { className: 'btn line sm', textContent: 'Show it again' }); y.onclick = async () => { if (await ask('Delete this photo?', 'The photo and its face data are deleted from this device. This can’t be undone.', 'Delete')) done(true); }; n.onclick = () => done(false);
    return el('div', { className: 'req' }, el('img', { src: src(p, false), alt: p.name }), el('div', {}, el('p', { textContent: 'A guest in this photo asked for it to be removed. It is hidden from all guests now.' }), el('p', { className: 'go' }, y, n))); }));
}
async function addFiles(files) {
  if (busy || !files.length) return; const e = ev; busy = true; halt = false; $('scan').hidden = false; $('scanDone').textContent = ''; $('scanBar').value = 0;
  let n = (await Store.photos(e.id)).reduce((m, p) => Math.max(m, p.n), -1) + 1, ok = 0, bad = [], faces = 0;
  try {
    await Engine.load(t => { $('scanText').textContent = t; });
    for (const [i, f] of files.entries()) {
      if (halt) break; $('scanText').textContent = `Checking photo ${i + 1} of ${files.length}`; await paint();
      try {
        const c = await Engine.toCanvas(f), found = await Engine.faces(c), k = Math.min(1, 520 / Math.max(c.width, c.height)), t = el('canvas', { width: Math.round(c.width * k), height: Math.round(c.height * k) }); t.getContext('2d').drawImage(c, 0, 0, t.width, t.height);
        await Store.put('photos', { id: rnd(16), event: e.id, n: n++, name: f.name, thumb: await Engine.toBlob(t, .8), full: f, faces: found.map(x => ({ box: x.box, d: x.d })) }); ok++; faces += found.length;
      } catch (err) { if (err?.name === 'QuotaExceededError') { bad.push('This browser’s storage is full, so the rest were not added.'); break; } bad.push(f.name); }
      $('scanBar').value = (i + 1) / files.length;
    }
    $('scanDone').textContent = `${ok} photo${ok === 1 ? '' : 's'} added, ${faces} face${faces === 1 ? '' : 's'} found.${halt ? ' Stopped before the rest.' : ''}${bad.length ? ` Couldn’t add: ${bad.join(', ')}` : ''}`;
  } catch { $('scanDone').textContent = 'The face matcher couldn’t start in this browser. Reload the page, or try Chrome or Safari.'; }
  $('scan').hidden = true; busy = false; if (ev?.id === e.id && !$('v-event').hidden) wall();
}
$('files').onchange = x => { addFiles([...x.target.files]); x.target.value = ''; };
$('scanStop').onclick = () => { halt = true; };
for (const t of ['dragover', 'dragleave', 'drop']) $('drop').addEventListener(t, x => { x.preventDefault(); $('drop').classList.toggle('over', t === 'dragover'); if (t === 'drop') addFiles([...x.dataTransfer.files].filter(f => /^image\//.test(f.type))); });
$('copyLink').onclick = async () => { try { await navigator.clipboard.writeText($('link').textContent); $('copyLink').textContent = 'Copied'; } catch { $('copyLink').textContent = 'Select the link above to copy it'; } setTimeout(() => $('copyLink').textContent = 'Copy link', 2500); };
$('mkCode').onclick = async () => { const c = String(crypto.getRandomValues(new Uint32Array(1))[0] % 900000 + 100000), e = await Store.get('events', ev.id); e.codes = [...e.codes, { c, until: Date.now() + DAY }]; await Store.put('events', e); ev = e; $('codeOut').textContent = c; };
$('closeNow').onclick = async () => { if (await ask('Erase face data now?', 'Guests can no longer find photos by selfie in this event. This can’t be undone. Your photos stay.', 'Erase face data')) { await Store.eraseFaces(ev); ev = await Store.get('events', ev.id); eventPage(); } };
$('delEvent').onclick = async () => { if (ev.id === SAMPLE) { await seedSample(true); ev = await Store.get('events', SAMPLE); return eventPage(); } if (await ask('Delete this event?', 'All its photos and face data are deleted from this device. This can’t be undone.', 'Delete event')) { for (const p of await Store.photos(ev.id)) forget(p); await Store.dropEvent(ev.id); location.hash = 'desk'; } };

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
  if (ev) { $('g-meta').textContent = `${nice(ev.date, lang)}. ${ev.studio}`; $('g-ends').textContent = T('ends', { date: nice(ev.close, lang) }); $('g-agreeText').textContent = T('c_agree', { event: ev.name }); $('g-contact').textContent = T('c_contact', ev); }
  if (msg) { $('m-title').textContent = T(msg.t); $('m-text').textContent = T(msg.p, ev ?? {}); $('m-btn').textContent = T(msg.b); }
  if (G?.hits) results();
}
function tell(t, p, b, act) { msg = { t, p, b }; $('m-btn').onclick = act; go('g-msg'); words(); }
function guestPage() {
  $('g-name').textContent = ev?.name ?? 'Find my photos'; if (!ev) $('g-meta').textContent = '';
  if (!ev) return tell('m_noT', 'm_noP', 'm_noB', () => { location.hash = 'guest-sample'; });
  if (ev.closed) return tell('m_closedT', 'm_closedP', 'm_home', () => { location.hash = 'start'; });
  $('borrow').hidden = ev.id !== SAMPLE; $('upBtn').hidden = !!ev.live; go('g-consent'); words();
}
for (const b of document.querySelectorAll('.lang button')) b.onclick = () => { lang = b.dataset.lang; try { localStorage.setItem('fmp-lang', lang); } catch {} for (const i of ['g-err', 's-err', 'dlNote']) $(i).textContent = ''; words(); };
for (const i of ['w-me', 'w-kid']) $(i).onchange = () => { $('kidBox').hidden = !$('w-kid').checked; };
$('g-next').onclick = async () => {
  const kid = $('w-kid').checked, err = k => { $('g-err').textContent = T(k); };
  if (!kid && !$('w-me').checked) return err('e_who'); if (!$('g-agree').checked) return err('e_agree');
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
  for (const p of await Store.photos(ev.id)) { if (p.hidden) continue; let b = null; p.faces.forEach((f, i) => { const x = Engine.distance(face, f.d); if (x < max && (!b || x < b.x)) b = { x, i }; }); if (b) hits.push({ p, i: b.i, x: b.x, on: false }); }
  face.fill(0); for (const f of all) f.d.fill(0); face = null; // pattern gone
  if (G !== mine) return; G.running = false; G.hits = hits.sort((a, b) => a.p.n - b.p.n); go('g-results'); results();
}
function results() {
  const n = G.hits.length, k = G.kid ? 'k' : ''; $('r-title').textContent = !n ? T('r_none') : n === 1 ? T(`r_${k}one`) : T(`r_${k}many`, { n }); $('r-sub').textContent = T(n ? 'r_sub' : 'r_nonetext');
  for (const i of ['r-bar', 'stopMe', 'stopNote']) $(i).hidden = !n;
  $('r-wall').replaceChildren(...G.hits.map((h, i) => { const o = el('button', { className: 'open' }, el('img', { src: src(h.p, false), alt: h.p.name, loading: 'lazy' })); o.onclick = () => view(i);
    const t = el('input', { type: 'checkbox', checked: h.on }); t.setAttribute('aria-label', T('v_pick')); t.onchange = () => { h.on = t.checked; picks(); }; return el('figure', {}, o, el('label', {}, t)); })); picks();
}
const picks = () => { const n = G.hits.filter(h => h.on).length; $('dlSel').disabled = !n; $('dlSel').textContent = n ? T('r_sel', { n }) : T('r_sel0'); };
async function give(hs, note) {
  const say = k => { note.textContent = typeof k === 'string' ? k : ''; };
  try { if (hs.length === 1) await save(hs[0].p.name, await blobOf(hs[0].p)); else { say(T('n_zip', { n: hs.length })); await save('my-photos.zip', await zip(await Promise.all(hs.map(async h => [h.p.name, await blobOf(h.p)])))); } say(T('n_saved')); }
  catch (e) { say(T(e?.code === 'declined' ? 'n_declined' : 'n_nosave')); }
}
$('dlAll').onclick = () => give(G.hits, $('dlNote')); $('dlSel').onclick = () => give(G.hits.filter(h => h.on), $('dlNote'));
$('again').onclick = () => { G = { kid: G.kid, agreed: G.agreed }; if (G.kid) { clearGuest(); go('g-consent'); } else go('g-selfie'); words(); };
$('finish').onclick = () => { clearGuest(); tell('m_doneT', 'm_doneP', 'm_back', guestPage); };
$('stopMe').onclick = async () => { const hs = G.hits; if (!await ask(T('a_stop'), T('a_stopp', { n: hs.length }), T('a_stopy'), T('a_no'))) return; for (const h of hs) { const p = await Store.get('photos', h.p.id); if (p) { p.faces.splice(h.i, 1); await Store.put('photos', p); } } const e = await Store.get('events', ev.id); e.stops++; await Store.put('events', e); ev = e; clearGuest(); tell('m_stopT', 'm_stopP', 'm_home', () => { location.hash = 'start'; }); };

/* ---------- large photo ---------- */
let at = 0;
function view(i) { at = i; const h = G.hits[i]; $('vimg').src = src(h.p, true); $('vimg').alt = h.p.name; $('vdl').textContent = T('v_dl'); $('vnot').textContent = T('v_not'); $('vrem').textContent = T('v_rem'); $('vnote').textContent = ''; $('vprev').disabled = !i; $('vnext').disabled = i === G.hits.length - 1; if (!$('viewer').open) $('viewer').showModal(); }
const dropHit = k => { G.hits.splice(at, 1); $('viewer').close(); results(); $('dlNote').textContent = T(k); };
$('vx').onclick = () => $('viewer').close(); $('vprev').onclick = () => view(at - 1); $('vnext').onclick = () => view(at + 1); $('vdl').onclick = () => give([G.hits[at]], $('vnote')); $('vnot').onclick = () => dropHit('n_not');
$('viewer').onkeydown = x => { if (x.key === 'ArrowLeft' && at) view(at - 1); if (x.key === 'ArrowRight' && at < G.hits.length - 1) view(at + 1); };
$('vrem').onclick = async () => { if (!await ask(T('a_rem'), T('a_remp'), T('a_remy'), T('a_no'))) return; const p = await Store.get('photos', G.hits[at].p.id), e = await Store.get('events', ev.id); p.hidden = true; e.reqs.push({ photo: p.id, when: Date.now() }); await Store.put('photos', p); await Store.put('events', e); ev = e; dropHit('n_rem'); };

$('wipe').onclick = async () => { if (await ask('Erase everything?', 'All events, photos and face data this demo saved in this browser are deleted. The sample wedding comes back fresh.', 'Erase')) { await Store.wipe(); await seedSample(true); location.hash === '#start' ? route() : location.hash = 'start'; } };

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
