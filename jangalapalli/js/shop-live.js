/* Shared by stall-sales.html and farmer-receipt.html. Does nothing until db-config.js holds a key.
   Signs in with the CRM's logins (same project, so a sign-in on the same site address is shared with the desk),
   reads the day from schema village and passes each save to the database, which decides who may do what. */
(() => {
  const C = window.VILLAGE_DB; if (!C || !C.url || !C.key) return;
  const V = 'jangalapalli', $ = i => document.getElementById(i), one = x => Array.isArray(x) ? x[0] : x;
  let db, me = null, ahead = 0;       // ahead = how far the database's clock is from this phone's
  const day = () => new Date(Date.now() + ahead + 330 * 60000).toISOString().slice(0, 10);
  const lib = () => window.supabase ? Promise.resolve() : new Promise((ok, no) => { const s = document.createElement('script'); s.src = C.lib || 'vendor/supabase.js'; s.onload = ok; s.onerror = () => no(Error('unreachable')); document.head.append(s); });
  /* an error with a code is the database's own answer: nothing was saved. No code = the connection broke and nobody knows */
  const ask = async q => { const { data, error, status } = await q; if (error) { const e = Error(error.message || ''); e.known = !!error.code && status > 0 && status < 500; e.code = error.code; throw e; } return data; };
  const get = (t, q = '*') => db.from(t).select(q);
  const rpc = (f, a) => ask(db.rpc(f, a)), clock = async () => { ahead = Date.parse((await rpc('village_now')).slice(0, 19) + '+05:30') - Date.now(); };

  /* today's date by the shop's clock, and its hours from Settings. From update 2.2 on, orders nobody confirmed in time are first put away; before it the call does not exist */
  const hour = (t, half) => { const h = +t.slice(0, 2), m = t.slice(3, 5); return (h % 12 || 12) + (m === '00' ? '' : ':' + m) + (half ? h < 12 ? ' AM' : ' PM' : ''); };
  const span = (a, b) => a && b ? hour(a, (+a.slice(0, 2) < 12) !== (+b.slice(0, 2) < 12)) + ' to ' + hour(b, true) : '';
  async function morning() {
    const [vil] = await Promise.all([ask(get('villages_public', 'hub_id,collect_from,collect_to').eq('id', V).single()), clock(), rpc('settle_orders', { p_village: V }).catch(e => { if (e.code !== 'PGRST202') throw e; })]);
    const hub = await ask(get('hubs', 'sale_from,sale_to').eq('id', vil.hub_id).single());
    return { sale: span(hub.sale_from, hub.sale_to), sale_ends: hour(hub.sale_to, true), collect: span(vil.collect_from, vil.collect_to) };
  }

  async function who() {
    const s = (await db.auth.getSession()).data.session; if (!s) return me = null;
    const st = (await ask(get('staff', 'role,name,active').eq('user_id', s.user.id)))[0];
    return me = { email: s.user.email, role: st?.active ? st.role : '', name: st?.name || '' };
  }
  function gate(roles, text) {
    return new Promise(done => {
      const box = document.createElement('section'); box.className = 'glass'; box.id = 'gate';
      const form = msg => { box.innerHTML = '<h2>Sign in</h2><p class="quiet">Use the same login as the CRM.</p><form><label for="gm">Email<input id="gm" type="email" autocomplete="username" required></label><label for="gp">Password<input id="gp" type="password" autocomplete="current-password" required></label><button class="main" style="margin-top:12px;width:100%">Sign in</button></form><p class="msg" id="gmsg" role="status"></p>'; $('gmsg').textContent = msg || '';
        box.querySelector('form').onsubmit = async e => { e.preventDefault(); const b = box.querySelector('button'); b.disabled = true; $('gmsg').textContent = '';
          try { const { error } = await db.auth.signInWithPassword({ email: $('gm').value.trim(), password: $('gp').value }); if (error) { $('gmsg').textContent = /fetch|network/i.test(error.message) ? 'The shop could not be reached. Try again.' : 'That email and password do not match.'; return; } await look(); } catch { $('gmsg').textContent = 'The shop could not be reached. Try again.'; } finally { b.disabled = false; } }; };
      const stop = (t, label, fn) => { box.innerHTML = '<p></p><button class="main"></button>'; box.firstChild.textContent = t; box.lastChild.textContent = label; box.lastChild.onclick = fn; };
      const out = async () => { await db.auth.signOut({ scope: 'local' }); form(); };
      const look = async () => { const m = await who(); if (!m) return form(); if (!roles.includes(m.role)) return stop(text, 'Use another login', out); box.remove(); done(m); };
      const start = () => { box.innerHTML = '<p>Opening the shop…</p>'; lib().then(() => { db ||= window.supabase.createClient(C.url, C.key, { db: { schema: 'village' }, auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, flowType: 'implicit' } }); return look(); }).catch(() => stop('The shop could not be reached. Check the connection.', 'Try again', start)); };
      document.querySelector('header').after(box); start();
    });
  }

  /* the stall: what is on sale today, what was sold, what was left */
  async function stall(known = []) {
    const times = await morning();
    const d = day(), v = q => q.eq('village_id', V).eq('sale_date', d), boss = me.role !== 'seller';
    const [shop, crops, os, money, left, hs] = await Promise.all([ask(v(get('shop'))), ask(get('crops', 'id,name_en,name_te,unit,sort').order('sort')), ask(v(get('orders', '*, order_lines(*)')).eq('source', 'desk').in('status', ['handed over', 'cancelled']).order('created_at', { ascending: false })), ask(v(get('order_money'))), ask(v(get('leftovers')).is('voided_at', null)),
      boss ? ask(v(get('harvests', '*, farmers(name), receipt_lines(weighed_kg,grade)')).eq('status', 'removed')) : []]);
    const pays = os.length ? await ask(get('payments').in('order_id', os.map(o => o.id)).is('voided_at', null)) : [], mon = Object.fromEntries(money.map(m => [m.id, m]));
    const lots = shop.map(h => ({ id: h.id, crop_id: h.crop_id, farmer: h.farmer || '', customer_price_paise: h.customer_price_paise, kg_left: +h.kg_left, status: 'listed' }));
    hs.forEach(h => { const w = one(h.receipt_lines); lots.push({ id: h.id, crop_id: h.crop_id, farmer: h.farmers?.name || '', customer_price_paise: null, kg_left: +(((w ? +w.weighed_kg : +h.kg) - h.sold_kg).toFixed(2)), status: 'removed' }); });
    if (!boss) known.filter(k => k.status === 'removed' && !lots.some(l => l.id === k.id)).forEach(k => lots.push(k));      // a seller cannot read hidden lots, so the page remembers the ones it hid
    const at = Object.fromEntries(crops.map((c, i) => [c.id, i])); lots.sort((a, b) => at[a.crop_id] - at[b.crop_id]);
    return { day: d, times, crops, lots, leftovers: left.map(l => ({ request_id: l.request_id, crop_id: l.crop_id, kg: +l.kg, went_to: l.went_to, amount_paise: +l.amount_paise, method: l.method })),
      sales: os.map(o => { const p = pays.filter(p => p.order_id === o.id), inn = p.find(p => p.kind === 'from customer'), m = mon[o.id] || {}; return { request_id: o.request_id, order_id: o.id, order_no: o.order_no, total_paise: +o.total_paise, status: o.status, method: inn?.method || 'cash', paid: !!inn, due_back: m.state === 'refund due' ? -m.left_paise : 0, refunded: p.some(p => p.kind === 'refund'), back_paise: p.filter(p => p.kind === 'refund').reduce((a, p) => a + +p.amount_paise, 0),
        lines: o.order_lines.map(l => ({ harvest_id: l.harvest_id, kg: +l.kg, crop_id: l.crop_id })) }; }) };
  }

  /* the receipts: this morning's farmers, their lots, what customers ordered, what was paid */
  async function receipts() {
    const times = await morning();
    const d = day(), v = q => q.eq('village_id', V).eq('sale_date', d);
    const [vil, crops, hs, folk, rc, os] = await Promise.all([ask(get('villages').eq('id', V).single()), ask(get('crops', 'id,name_en,name_te,unit,sort').order('sort')), ask(v(get('harvests', '*, receipt_lines(*)')).not('farmer_id', 'is', null)), ask(get('farmers', 'id,name,name_te').eq('village_id', V).order('name')), ask(v(get('receipt_money'))), ask(v(get('orders', 'status, order_lines(harvest_id,kg)')).not('status', 'in', '(waiting,cancelled)'))]);
    const pays = rc.length ? await ask(get('payments').in('receipt_id', rc.map(r => r.id)).order('recorded_at')) : [], at = Object.fromEntries(crops.map((c, i) => [c.id, i])), sum = (id, f) => +os.filter(f).flatMap(o => o.order_lines).filter(l => l.harvest_id === id).reduce((a, l) => a + +l.kg, 0).toFixed(2);
    const list = folk.map(f => { const r = rc.find(r => r.farmer_id === f.id), lots = hs.filter(h => h.farmer_id === f.id && (h.status !== 'removed' || sum(h.id, () => true) > 0 || one(h.receipt_lines))).sort((a, b) => at[a.crop_id] - at[b.crop_id]); if (!lots.length) return null;
      const lines = lots.map(h => { const w = one(h.receipt_lines); return { harvest_id: h.id, crop_id: h.crop_id, farmer_price_paise: w ? w.board_price_paise : h.farmer_price_paise, saved_price_paise: w ? w.paid_price_paise : null, saved_grade: w?.grade, expected_kg: +(w ? w.expected_kg : h.kg), ordered_kg: sum(h.id, () => true), handed_kg: sum(h.id, o => o.status === 'handed over'), status: h.status === 'not brought' ? h.status : 'listed', on_receipt: !!w, weighed_kg: w ? String(+w.weighed_kg) : '', grade: w ? w.grade : '', sold_kg: w?.sold_kg == null ? '' : String(+w.sold_kg) }; });
      const came = lines.filter(x => x.status !== 'not brought');
      return { id: r?.id || 'new-' + f.id, farmer_id: f.id, farmer: f.name, farmer_te: f.name_te || f.name, receipt_no: r?.receipt_no || '', sale_date: d, pay_model: r?.pay_model || vil.pay_model, todo: came.every(x => x.on_receipt) && came.length ? '' : 'weights', lines, money: r ? { due_paise: r.due_paise, paid_paise: r.paid_paise, left_paise: r.left_paise, state: r.state } : null,
        payments: r ? pays.filter(p => p.receipt_id === r.id).map(p => ({ id: p.id, request_id: p.request_id, kind: p.kind, amount_paise: +p.amount_paise, method: p.method, reference: p.reference, paid_on: p.paid_on, voided_at: p.voided_at, void_reason: p.void_reason })) : [] }; }).filter(Boolean);
    return { day: d, times, crops, village: { order_prefix: vil.order_prefix, grade_b_percent: +vil.grade_b_percent, pay_model: vil.pay_model }, receipts: list };
  }
  window.SHOP_LIVE = { V, gate, rpc, stall, receipts, day, get me() { return me; }, signOut: async () => { await db.auth.signOut({ scope: 'local' }); location.reload(); } };
})();
