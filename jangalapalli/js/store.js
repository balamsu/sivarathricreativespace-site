/* Where records live. With an address in js/config.js: the real database, through live.js.
   Without one, the practice copy: the page's own saved data (for the owner and editors), or this browser only. Both answer the same calls. */
window.STORE = (() => {
  const V = window.VILLAGE, COLS = ['items', 'farmers', 'contacts', 'harvests', 'orders', 'calls', 'trips', 'settings'];
  const S = Object.fromEntries(COLS.map(c => [c, {}])), KEY = 'village-' + V.slug;
  let mode = 'wait', db = null, note = '', settle; const subs = [], chain = {}, dirty = {};
  const ready = new Promise(r => settle = r), tell = () => subs.forEach(f => f());
  const copy = x => JSON.parse(JSON.stringify(x));

  function sampleRecords() {
    const out = Object.fromEntries(COLS.map(c => [c, {}])), s = V.sample, P = V.settings;
    s.farmers.forEach(({ consent, ...f }) => out.farmers[f.id] = { ...f, consent: { calls: consent, how: f.sample ? 'sample' : 'not asked yet' }, callTime: V.times.call });
    s.harvests.forEach(h => out.harvests[h.id] = { ...h, price: h.price || P.prices[h.crop] || 0, date: 'sample', status: 'listed', sample: true });
    s.orders.forEach(o => out.orders[o.id] = { ...o, items: o.items.map(([lot, kg]) => { const h = out.harvests[lot]; return { lot, crop: h.crop, farmerId: h.farmerId, kg, ...split(h, P) }; }), date: 'sample', sample: true, at: '' });
    [['s1', 'Tomato 80 kg, Green chilli 15 kg'], ['s2', 'Brinjal 60 kg'], ['s3', 'Carrot 50 kg'], ['s4', 'Banana 70 kg, Bottle gourd 40 kg']].forEach(([f, t]) => out.calls['sc' + f] = { farmerId: f, kind: 'daily', date: 'sample', time: '17:0' + f[1], lang: 'te', outcome: 'listed', summary: t, sample: true });
    return out;
  }
  /* one price rule, used everywhere: farmer + transport + platform share, rounded up to a whole rupee */
  function whole(h, set) { if (h.pay > 0) return { farmer: +h.price || 0, transport: 0, platform: Math.round((h.pay - (+h.price || 0)) * 100) / 100, pay: +h.pay, own: true }; const f = +h.price || 0, t = Math.round((+set.transportPerKg || 0) * (window.CROP[h.crop]?.wt || 1) * 100) / 100, pay = f ? Math.ceil(Math.round((f + t + f * (+set.platformPercent || 0) / 100) * 1e4) / 1e4) : 0; return { farmer: f, transport: f ? t : 0, platform: Math.round((pay - f - (f ? t : 0)) * 100) / 100, pay }; }
  /* second grade costs the customer less, when the village says so; the farmer's part follows the grade too */
  function split(h, set) { if (h.sum) return h.sum; const p = whole(h, set), c = +set.gradeBCustomer; if (h.grade !== 'B' || !(c < 100) || !p.pay) return p; const pay = Math.ceil(Math.round(p.pay * c * 100) / 1e4), farmer = Math.round(p.farmer * (set.gradeB ?? 70)) / 100; return { ...p, farmer, pay, platform: Math.round((pay - farmer - p.transport) * 100) / 100 }; }

  const saveLocal = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { note = 'This browser is not keeping changes after you close the page.'; } };
  function goLocal(why) {
    if (mode !== 'wait') return; mode = 'local'; note = why;
    let old = null; try { old = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* first visit */ }
    if (old && old.farmers) COLS.forEach(c => S[c] = old[c] || {});
    settle(); tell();
  }
  function goDb(d) {
    if (mode !== 'wait') return; db = d; let left = COLS.length;
    const timer = setTimeout(() => goLocal('Saved records could not be reached, so changes stay in this browser for now.'), 10000);
    const fresh = {};
    COLS.forEach(c => {
      let first = true;
      db.collection(c).onSnapshot(q => {
        if (mode === 'local') return;
        const m = {}; q.docs.forEach(x => { m[x.id] = copy(x.data()); }); fresh[c] = m;
        if (mode === 'db') { S[c] = m; tell(); return; }
        if (first && !q.metadata.fromCache) { first = false; if (!--left) { clearTimeout(timer); COLS.forEach(k => S[k] = fresh[k]); mode = 'db'; note = ''; settle(); tell(); } }
      }, () => { if (mode === 'wait') { clearTimeout(timer); goLocal('Saved records could not be reached, so changes stay in this browser for now.'); } else { note = 'Saved records stopped answering. Reopen the page before you change more.'; tell(); } });
    });
  }
  async function start() {
    Object.assign(S, sampleRecords()); tell();
    if (!window.claude || !window.claude.use) return goLocal('');
    const slow = setTimeout(() => goLocal('Saved records could not be reached, so changes stay in this browser for now.'), 12000);
    try {
      const [d, u] = await Promise.all([window.claude.use('db'), window.claude.use('user')]);
      const edit = u && u.canEdit ? await u.canEdit() : null;
      clearTimeout(slow);
      if (d && edit !== false) goDb(d); else goLocal('Practice copy: what you change stays in this browser.');
    } catch (e) { clearTimeout(slow); goLocal('Practice copy: what you change stays in this browser.'); }
  }

  async function write(col, id, fn, undo) {          // one write at a time per record
    await ready;
    if (mode === 'local') { saveLocal(); return true; }
    const k = col + '/' + id;
    const p = (chain[k] || Promise.resolve()).then(() => fn(db.doc(k)));
    chain[k] = p.catch(() => {});
    try { await p; return true; } catch (e) { note = 'That change was not saved. Please try again.'; if (undo) undo(); tell(); return false; }
  }
  async function set(col, id, data) { await ready; const was = S[col][id]; S[col][id] = copy(data); tell(); return write(col, id, d => d.set(copy(data)), () => { if (was) S[col][id] = was; else delete S[col][id]; }); }
  async function patch(col, id, part) {             // changes only the named fields, so two people can work on one record
    await ready; const was = S[col][id]; if (!was) return set(col, id, part);
    S[col][id] = { ...was, ...copy(part) }; tell();
    return write(col, id, d => d.update(copy(part)), () => { S[col][id] = was; });
  }
  async function del(col, id) { await ready; const was = S[col][id]; delete S[col][id]; tell(); return write(col, id, d => d.delete(), () => { if (was) S[col][id] = was; }); }

  /* hold kg from each lot; if one lot has run short, give back the others and say which */
  async function reserve(lines) {
    await ready; const held = [];
    const back = async () => { for (const l of held) await move(l.lot, -l.kg); };
    for (const l of lines) { const r = await move(l.lot, l.kg); if (r !== true) { await back(); return { ok: false, lot: l.lot, left: r }; } held.push(l); }
    return { ok: true };
  }
  async function move(lot, kg) {                     // true, or the kg that is left
    const local = S.harvests[lot]; if (!local) return 0;
    if (mode === 'local') { const left = local.kg - (local.sold || 0); if (kg > left + 1e-9) return left; local.sold = Math.max(0, Math.round(((local.sold || 0) + kg) * 100) / 100); saveLocal(); tell(); return true; }
    const k = 'harvests/' + lot; let out = true;
    const p = (chain[k] || Promise.resolve()).then(async () => {
      const d = db.doc(k); let got = false;
      for (let i = 0; i < 5 && !got; i++) { got = (await d.acquire({ holder: Math.random().toString(36).slice(2), ttlMs: 2000 })).acquired; if (!got) await new Promise(r => setTimeout(r, 700)); }
      const s = await d.get(); if (!s.exists) { out = 0; return; }
      const h = s.data(), left = h.kg - (h.sold || 0);
      if (kg > left + 1e-9) { out = left; return; }
      await d.update({ sold: Math.max(0, Math.round(((h.sold || 0) + kg) * 100) / 100) });
    });
    chain[k] = p.catch(() => {});
    try { await p; } catch (e) { out = 0; note = 'That change was not saved. Please try again.'; tell(); }
    return out;
  }
  async function clearSamples() { await ready; for (const c of COLS) for (const [id, r] of Object.entries(S[c])) if (r.sample) await del(c, id); }
  async function loadSamples() { await ready; const m = sampleRecords(); for (const c of COLS) for (const [id, r] of Object.entries(m[c])) if (r.sample || !S[c][id]) await set(c, id, r); }

  if (window.VILLAGE_DB && window.VILLAGE_DB.url) { const live = window.LIVE(S, tell); return Object.defineProperties(live, Object.getOwnPropertyDescriptors({ S, split, sampleRecords, reserve: async () => ({ ok: false }), clearSamples: async () => {}, loadSamples: async () => {}, on: f => subs.push(f) })); }
  return { S, start, ready, set, patch, del, reserve, split, clearSamples, loadSamples, sampleRecords, on: f => subs.push(f), get mode() { return mode; }, get note() { return note; } };
})();
