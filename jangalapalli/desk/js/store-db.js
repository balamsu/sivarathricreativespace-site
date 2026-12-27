/* The real database behind the shop and the desk. Same calls as store.js, so the screens do not change.
   It takes over only when js/db-config.js holds a project address and key; without them the practice store stays.
   Rupees on the screens, whole paise in the database. The database decides who may do what; this file only asks. */
(() => {
  const C = window.VILLAGE_DB; if (!C || !C.url || !C.key || !window.supabase) return;
  const V = window.VILLAGE, split = window.STORE.split, COLS = ['items', 'farmers', 'contacts', 'harvests', 'orders', 'calls', 'trips', 'settings', 'receipts', 'payments', 'ring'];
  const S = Object.fromEntries(COLS.map(c => [c, {}])), subs = [], BASE = new Map(window.CROPS.map(c => [c.id, { ...c }]));
  const db = window.supabase.createClient(C.url, C.key, { db: { schema: 'village' }, auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, flowType: 'implicit' } });        // the same sign-in, kept in the same place, as the CRM page on this address
  let mode = 'wait', note = '', settle, me = null, busy = 0, seq = 0, timer = 0, last = null; const ready = new Promise(r => settle = r), drafts = {}, joining = {};
  const tell = () => subs.forEach(f => f()), copy = x => JSON.parse(JSON.stringify(x)), paise = r => Math.round(+r * 100), rupee = p => p == null ? undefined : p / 100, nr = x => x == null ? undefined : +x, hm = t => t ? t.slice(0, 5) : t, p10 = p => (p || '').replace(/^\+91/, '');
  const villageNow = () => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: V.timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map(x => [x.type, x.value])); return { day: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` }; };
  const plus = (d, n) => { const t = new Date(d + 'T00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
  const saleDayAt = iso => { const p = new Date(new Date(iso).getTime() + 330 * 60000).toISOString(); return plus(p.slice(0, 10), p.slice(11, 16) < (S.settings.main?.cutoff || V.times.cutoff) ? 1 : 2); };

  /* Is update 2.2 in? It is run last, once the website's checked order form is live, and only 2.2 has shop_version. Until it says 2.2 or later, the real desk lists nothing and opens no online orders.
     No answer counts as no. The question is asked again with later loads, so the lock goes by itself. */
  /* from 2.2 an online order waits for a tap. Why a sale's amounts are not final yet, the same rule as the database's: 'open', 'waiting' or '' */
  const notFinal = d => { const s = { ...V.times, ...(S.settings.main || {}) }; if (s.confirmUntil === undefined) return ''; const n = villageNow(), eve = plus(d, -1), last = s.confirmUntil > s.cutoff ? s.confirmUntil : s.cutoff;
    return n.day < eve || n.day === eve && n.time < s.cutoff ? 'open' : n.day === eve && n.time < last && Object.values(S.orders).some(o => o.status === 'waiting' && o.date === d) ? 'waiting' : ''; };
  let form = false, asked = 0, trouble = ''; const HIDDEN = 'In Supabase open Integrations, Data API, Settings. Under Exposed schemas add village, keep every name already there, and save. Then come back and try again.';
  const guard = async () => { if (form || !C.desk || Date.now() - asked < 30000) return; asked = Date.now(); try { const { data } = await db.rpc('shop_version'), v = /version (\d+)\.(\d+)/.exec(data || ''); form = !!v && (+v[1] > 2 || +v[1] === 2 && +v[2] >= 2); } catch (e) { form = false; } };
  const closed = () => { const s = S.settings.main || {}; return !!s.ordersOpen && s.ordersOpen >= s.cutoff; }, locked = () => !!C.desk && !form;
  const LOCK = 'The desk is still checking the shop, so this was not saved. Wait a minute and try again. If it stays like this, tell the shop’s owner.';

  /* what went wrong, in words a person can act on */
  const clock = t => { const h = +t.slice(0, 2), m = t.slice(3, 5); return (h % 12 || 12) + (m === '00' ? '' : ':' + m) + (h < 12 ? ' AM' : ' PM'); };
  function words(e) {
    const m = e.message || '', s = { ...V.times, ...(S.settings.main || {}) };
    if (/orders closed/.test(m) && closed()) return 'Online orders are closed.'; if (e.code === 'PGRST106') return HIDDEN;
    if (/orders closed|that day is closed/.test(m)) return `Orders are open from ${clock(s.ordersOpen || '19:00')} to ${clock(s.cutoff)}.`;
    if (/^only .* left/.test(m) || /not available|no longer enough/.test(m)) return `Part of this is no longer available${/^only/.test(m) ? ': ' + m : ''}. Please check the basket.`;
    if (/orders still open/.test(m)) return `Orders are open until ${clock(s.cutoff)}, so the stops cannot be made yet.`; if (/orders still waiting/.test(m)) return 'Some online orders still wait to be confirmed or turned down. Do that first, then make the stops.';
    if (/not confirmed yet/.test(m)) return 'This order is not confirmed yet.'; if (/lapsed/.test(m)) return 'The time to confirm this order is over, so it stays out.'; if (/already confirmed/.test(m)) return 'Someone has already confirmed this order.'; if (/turned down/.test(m)) return 'Someone has already turned this order down.';
    if (/van price not known/.test(m)) return 'Type in the van’s price first.'; if (/vehicle_cost_paise/.test(m) && e.code === '23502') return 'The van’s price cannot be left empty. Type a price, or ask the shop’s owner.'; if (/stall only/.test(m)) return 'Orders are picked up at the stall only. The owner can switch on store delivery under Settings.'; if (/too many bookings/.test(m)) return 'This phone already has an open rice booking.'; if (/too many kg/.test(m)) return 'That is more kg than one phone may order online for one day.';
    if (/too many orders/.test(m)) return 'This phone already has the most orders allowed for that day.'; if (/not collected yet/.test(m)) return 'Weights can be entered from the sale morning on.';
    if (/already paid, void/.test(m)) return 'This slip is already paid. The owner has to take the payment back before it can change.'; if (/set the price first/.test(m)) return 'Set the farmer price first.';
    if (/what was sold first/.test(m)) return 'Write down what was sold first.'; if (/one_reference_once/.test(m)) return 'That transaction number is already written on another payment.'; if (/only .* is due/.test(m)) return 'That is more than what is due.'; if (/nothing is due/.test(m)) return 'Nothing is due here.';
    if (/payments_check|payments_.*check/.test(m)) return 'A UPI or bank payment needs its transaction number, 6 characters or more.'; if (/farmer_private_phone_key/.test(m)) return 'That phone number already belongs to another farmer.'; if (/already weighed/.test(m)) return 'This is already weighed. Change the weight or grade instead.'; if (/already handed over/.test(m)) return 'That order is already handed over, so it stays that way. The owner can give money back on it.'; if (/only .* was paid/.test(m)) return 'That is more than the customer paid.'; if (/at least .* already ordered or weighed/.test(m)) return 'That is less than what is already ordered or weighed.'; if (/not accepted at weighing/.test(m)) return 'This was not accepted at weighing, so it cannot go on sale.'; if (/less than the/.test(m)) return 'That is less than what was handed over on orders.'; if (/trip has started/.test(m)) return 'The trip has started, so its stops stay as they are.';
    if (e.code === '42501' || /not allowed|row-level security|permission denied/.test(m)) return me ? 'Your sign-in is not allowed to do that. Ask the shop’s owner.' : 'Please sign in at the desk first.';
    if (/fetch|network/i.test(m)) return 'The shop could not be reached. Check the connection and try again.';
    return 'That change was not saved. Please try again. If it happens again, tell the shop’s owner.'; }
  const ask = async q => { const { data, error } = await q; if (error) { last = error; throw error; } return data; };
  const rpc = (f, a) => ask(db.rpc(f, a));
  async function write(fn, undo) { await ready; busy++; try { const r = await fn(); note = ''; last = null; later(); return r === undefined ? true : r; } catch (e) { last = e; note = words(e); if (undo) undo(); later(); tell(); return false; } finally { busy--; } }
  const later = () => { clearTimeout(timer); timer = setTimeout(load, 120); };

  async function load() {
    const my = ++seq, from = plus(villageNow().day, -45), sess = (await db.auth.getSession()).data.session;
    if (C.desk && !sess) { me = null; trouble = note = ''; COLS.forEach(c => S[c] = {}); if (mode === 'wait') { mode = 'db'; settle(); } return tell(); }        // the desk's own page reads nothing for somebody who is not signed in
    try {
      const get = (t, q = '*') => db.from(t).select(q), pub = [ask(get('villages_public', '*, hubs(*)').eq('id', V.slug).single()), ask(get('price_board_public').eq('village_id', V.slug)), ask(get('crops').order('sort')), ask(get('shop').eq('village_id', V.slug)), ask(get('farmers_public').eq('village_id', V.slug))];
      let [vil, board, crops, shop, folk] = await Promise.all(pub), n = Object.fromEntries(COLS.map(c => [c, {}])); let who = null;
      if (sess) { const st = (await ask(get('staff').eq('user_id', sess.user.id)))[0]; who = { email: sess.user.email, role: st?.active ? st.role : '', name: st?.name || '' }; }
      if (vil.confirm_until && who?.role) try { await rpc('settle_orders', { p_village: V.slug }); } catch (e) { /* what has lapsed is still counted right, only not written down yet */ }
      Object.assign(V.hub, { name: vil.hubs.name, nameTe: vil.hubs.name_te || vil.hubs.name, drive: V.drives?.[vil.hubs.name]?.[0] || '', driveTe: V.drives?.[vil.hubs.name]?.[1] || '' }); if (vil.hubs.selling_point) Object.assign(V.point, { name: vil.hubs.selling_point, nameTe: vil.hubs.selling_point_te || vil.hubs.selling_point });      // the town is the database's word, so page and database never name two towns
      if (['owner', 'coordinator'].includes(who?.role)) { const [own, all] = await Promise.all([ask(get('villages').eq('id', V.slug).single()), ask(get('price_board').eq('village_id', V.slug))]); vil = { ...vil, ...own }; board = all; }      // the money settings; nobody else gets them
      n.settings.main = { transportPerKg: rupee(vil.transport_per_kg_paise), platformPercent: nr(vil.platform_percent), vehicleCost: vil.vehicle_cost_paise === null ? null : rupee(vil.vehicle_cost_paise), confirmUntil: hm(vil.confirm_until), onlineKg: vil.online_kg_limit === null ? null : nr(vil.online_kg_limit), leaveAt: hm(vil.leave_at), shopDelivery: vil.shop_delivery, dropsFrom: hm(vil.hubs.drops_from), stallReady: hm(vil.hubs.stall_ready), minimumLoad: nr(vil.minimum_load_kg), crateKg: nr(vil.crate_kg), gradeB: nr(vil.grade_b_percent), gradeBsell: nr(vil.grade_b_customer_percent), splitShown: vil.show_price_split, perPhone: vil.orders_per_phone, sellersHide: vil.sellers_can_hide, model: vil.pay_model,
        call: hm(vil.call_time), ordersOpen: hm(vil.orders_open), cutoff: hm(vil.order_cutoff), collectFrom: hm(vil.collect_from), collectTo: hm(vil.collect_to), saleFrom: hm(vil.hubs.sale_from), saleTo: hm(vil.hubs.sale_to), hub: vil.hub_id, collectAt: vil.collection_point || '', stallAt: vil.hubs.selling_address || '',
        state: Object.fromEntries(board.map(b => [b.crop_id, b.state])), prices: Object.fromEntries(board.filter(b => b.farmer_price_paise).map(b => [b.crop_id, b.farmer_price_paise / 100])) };
      const m = n.settings.main; Object.keys(m).forEach(k => { if (m[k] === undefined) delete m[k]; }); if (!Object.keys(m.prices).length && !who?.role) delete m.prices;      // hidden from visitors, so the page keeps its own starting words
      crops.forEach(c => { const b = BASE.get(c.id), unit = c.unit === 'kg' ? '' : c.unit; if (!b || c.photo_url || c.name_en !== b.en || c.name_te !== b.te) n.items[c.id] = { en: c.name_en, te: c.name_te, kind: c.kind, ...(!b || unit !== (b.unit || '') ? { unit } : {}), photo: c.photo_url || '' }; });
      folk.forEach(f => { n.farmers[f.id] = { name: f.name, nameTe: f.name_te, crops: f.crops, status: 'active', first: f.first_farm, consent: {} }; });
      shop.forEach(h => { const id = h.own_stock ? `stall-${h.crop_id}-${h.sale_date}` : h.id, far = h.own_stock ? 'stall' : h.farmer_id || 'unnamed'; if (far === 'unnamed') n.farmers.unnamed = { name: h.farmer, nameTe: h.farmer_te, crops: [], status: 'left' };
        n.harvests[id] = { dbId: h.id, farmerId: far, crop: h.crop_id, kg: +h.kg_left, sold: 0, price: rupee(h.farmer_price_paise) || 0, ...((h.farmer_price_paise == null || h.transport_paise === 0) && h.customer_price_paise ? { pay: h.customer_price_paise / 100 } : {}), date: h.sale_date, status: 'listed', source: h.own_stock ? 'stall' : 'shop' }; });
      if (who?.role) await Promise.all([desk(n, get, from, who), guard()]);
      if (my !== seq || busy) { if (!busy && my !== seq) return; later(); return; }
      me = who; trouble = ''; if (note === HIDDEN) note = ''; COLS.forEach(c => S[c] = n[c]); if (mode === 'wait') { mode = 'db'; settle(); } if (note.startsWith('The shop could not')) note = ''; tell();
    } catch (e) { if (my !== seq) return; last = e; note = e.code === 'PGRST106' ? HIDDEN : 'The shop could not be reached. Check the connection and try again.'; if (!me?.role) { trouble = note; me = sess ? { email: sess.user.email, role: '', name: '' } : null; } if (mode === 'wait') { mode = 'db'; settle(); } tell(); }
  }

  async function desk(n, get, from, who) {
    const day = q => q.gte('sale_date', from), v = q => q.eq('village_id', V.slug);
    const [farmers, priv, cons, hs, os, om, rc, pays, calls, trips, steps, rice] = await Promise.all([ask(v(get('farmers'))), ask(get('farmer_private')), ask(get('consents').order('id')), ask(day(v(get('harvests', '*, receipt_lines(*)')))), ask(day(v(get('orders', '*, order_lines(*)'))).order('created_at')), ask(day(v(get('order_money')))),
      ask(day(v(get('receipt_money')))), ask(v(get('payments')).gte('paid_on', from).order('recorded_at')), ask(v(get('calls')).gte('at', from).order('id')), ask(day(get('trip_list', '*, trip_stops(*)').eq('hub_id', n.settings.main.hub)).eq('run', 1)), ask(day(v(get('day_steps')))), ask(v(get('rice_bookings')))]);
    const [ring, went] = await Promise.all([ask(day(v(get('phone_list'))).not('template', 'in', '(jp_reply,jp_which)')), ask(day(v(get('message_log', 'id, phone, template, sale_date'))).eq('role', 'farmer').in('status', ['sent', 'delivered', 'read']))]);
    ring.forEach(r => { n.ring[r.id] = { date: r.sale_date, phone: p10(r.phone), role: r.role, name: r.name || '', template: r.template, why: r.reason || '', done: !!r.closed_at }; }); went.forEach(r => { n.ring[r.id] = { date: r.sale_date, phone: p10(r.phone), role: 'farmer', template: r.template, sent: true }; });
    if (['owner', 'coordinator'].includes(who.role)) { const [folk, said] = await Promise.all([ask(v(get('contacts')).in('role', ['driver', 'customer', 'store']).order('created_at', { ascending: false })), ask(get('contact_consents').eq('kind', 'whatsapp').order('id', { ascending: false }))]);      // newest first, so the first one met is the one that counts
      folk.forEach(c => { n.contacts[`${c.role}-${p10(c.phone)}`] = { role: c.role, name: c.name || '', phone: p10(c.phone), language: c.language }; }); said.forEach(c => { const p = n.contacts[`${c.role}-${p10(c.phone)}`]; if (p && p.ok === undefined) Object.assign(p, { ok: c.given, how: c.how, on: new Date(new Date(c.at).getTime() + 330 * 60000).toISOString().slice(0, 10) }); }); }
    const boss = ['owner', 'coordinator'].includes(who.role), one = x => Array.isArray(x) ? x[0] : x;
    if (boss) n.farmers = {}; farmers.forEach(f => { n.farmers[f.id] = { name: f.name, nameTe: f.name_te || '', crops: f.crops, status: f.status, first: f.first_farm, language: f.language, callTime: hm(f.call_time) || n.settings.main.call, consent: {} }; });
    cons.forEach(c => { const f = n.farmers[c.farmer_id]; if (!f) return; f.consent[c.kind] = c.given; const d = saleDayAt(c.at), on = new Date(new Date(c.at).getTime() + 330 * 60000).toISOString().slice(0, 10); if (c.given) Object.assign(f.consent, { on, how: c.how }); else if (c.kind === 'calls') f.consent.withdrawn = on; if (c.given && c.kind === 'calls') delete f.consent.withdrawn; });
    priv.forEach(p => { n.contacts[p.farmer_id] = { phone: p10(p.phone), notes: p.notes || '', upiName: p.upi_name || '' }; });
    rc.forEach(r => { n.receipts[r.id] = { no: r.receipt_no, farmerId: r.farmer_id, date: r.sale_date, model: r.pay_model, due: rupee(r.due_paise), paid: r.paid_paise / 100, left: rupee(r.left_paise), state: r.state }; });
    if (boss) n.harvests = {}; const key = {};
    hs.forEach(h => { const own = !h.farmer_id, id = own ? `stall-${h.crop_id}-${h.sale_date}` : h.id, l = one(h.receipt_lines), r = l && n.receipts[l.receipt_id]; key[h.id] = id;
      n.harvests[id] = { dbId: h.id, farmerId: h.farmer_id || 'stall', crop: h.crop_id, kg: +h.kg, sold: +h.sold_kg, price: rupee(h.farmer_price_paise) || 0, ...(h.fixed_price_paise ? { pay: h.fixed_price_paise / 100 } : {}), ...(h.asked_price_paise ? { asked: h.asked_price_paise / 100 } : {}), date: h.sale_date, status: h.status === 'removed' ? 'off' : h.status, source: own ? 'stall' : h.source,
        ...(l ? { weighed: +l.weighed_kg, grade: l.grade === 'R' ? '' : l.grade, paidPrice: l.paid_price_paise / 100, soldFinal: l.sold_kg == null ? undefined : +l.sold_kg, receipt: l.receipt_id, payModel: r?.model, paid: r?.state === 'paid' } : drafts[id] || {}) }; });
    const mon = Object.fromEntries(om.map(m => [m.id, m]));
    os.forEach(o => { const m = mon[o.id] || {}; n.orders[o.id] = { no: o.order_no, name: o.customer_name, phone: p10(o.phone), type: o.buyer, drop: o.drop_type, where: o.drop_address || '', date: o.sale_date, status: o.status, online: !!o.online, refused: o.status === 'cancelled' && o.refused_why || '', at: o.created_at, total: o.total_paise / 100, paid: m.state === 'paid', source: o.source, back: (m.given_back_paise || 0) / 100, got: (m.paid_paise || 0) / 100, left: (m.left_paise || 0) / 100, state: m.state || 'not paid',
      items: o.order_lines.sort((a, b) => a.id - b.id).map(l => ({ line: l.id, lot: key[l.harvest_id] || l.harvest_id, crop: l.crop_id, farmerId: n.harvests[key[l.harvest_id]]?.farmerId || '', kg: +l.kg, farmer: l.farmer_price_paise / 100, transport: l.transport_paise / 100, platform: l.platform_paise / 100, pay: l.customer_price_paise / 100 })) }; });
    os.filter(o => o.status === 'waiting').forEach(o => o.order_lines.forEach(l => { const h = n.harvests[key[l.harvest_id]]; if (h) h.wait = Math.round(((h.wait || 0) + +l.kg) * 100) / 100; }));      // held, but not yet to pick
    const got = {}; pays.forEach(p => { n.payments[p.id] = { kind: p.kind, forId: p.receipt_id || p.order_id || p.trip_id || p.rice_booking_id, amount: p.amount_paise / 100, method: p.method, ref: p.reference || '', on: p.paid_on, voided: p.voided_at ? p.void_reason : '', why: p.reason || '' }; if (p.rice_booking_id && !p.voided_at) got[p.rice_booking_id] = (got[p.rice_booking_id] || 0) + p.amount_paise / 100; });
    rice.forEach(r => { const t = (r.total_paise || 0) / 100, g = got[r.id] || 0; n.orders['rice-' + r.id] = { rice: r.id, no: 'RICE-' + r.id.slice(0, 4).toUpperCase(), name: r.customer_name, phone: p10(r.phone), type: 'rice', drop: 'later', date: 'advance', status: r.status, at: r.created_at, total: t, got: g, left: t - g, paid: t > 0 && g >= t, state: !t ? 'to agree' : g >= t ? 'paid' : g ? 'part paid' : 'not paid', items: [{ lot: '', crop: 'rice', farmerId: '', kg: +r.kg, pay: 0 }] }; });
    calls.forEach(c => { const p = new Date(new Date(c.at).getTime() + 330 * 60000).toISOString(); n.calls[c.id] = { farmerId: c.farmer_id || '', kind: c.kind, date: saleDayAt(c.at), time: p.slice(11, 16), lang: c.language, outcome: c.outcome, summary: c.read_back || '', closed: !!c.closed_at }; });
    trips.forEach(t => { n.trips[t.sale_date] = { id: t.id, status: TRIP.indexOf(t.status), cost: t.cost_paise == null ? null : t.cost_paise / 100, driver: t.driver_phone ? { name: t.driver_name || '', phone: p10(t.driver_phone) } : null, loaded: t.loaded_kg, stops: t.trip_stops.sort((a, b) => a.seq - b.seq), changed: !!t.orders_changed_since_plan, steps: {} }; });
    steps.forEach(s => { (n.trips[s.sale_date] ||= { steps: {} }).steps[s.step] = true; });
  }
  const TRIP = ['not booked', 'booked', 'collecting', 'loaded', 'on the road', 'at the stall', 'finished'];

  const PRACTICE = 'This is the practice phone, so nothing was saved in the live shop.';
  const no = text => { note = text; tell(); return false; };
  async function photoUrl(id, data) { const b = await (await fetch(data)).blob(), path = `${V.slug}/${id}-${Date.now().toString(36)}.jpg`, { error } = await db.storage.from('village-photos').upload(path, b, { contentType: 'image/jpeg' }); if (error) throw error; return db.storage.from('village-photos').getPublicUrl(path).data.publicUrl; }
  let req = null; const reqFor = sig => { if (!req || req.sig !== sig) req = { sig, id: crypto.randomUUID() }; return req.id; };       // a retry after a lost connection is the same order

  async function saveSettings(part, was = S.settings.main || {}) {
    const vm = { transportPerKg: ['transport_per_kg_paise', paise], platformPercent: ['platform_percent'], vehicleCost: ['vehicle_cost_paise', x => x === null ? null : paise(x)], confirmUntil: ['confirm_until'], onlineKg: ['online_kg_limit'], leaveAt: ['leave_at'], shopDelivery: ['shop_delivery'], minimumLoad: ['minimum_load_kg'], crateKg: ['crate_kg'], gradeB: ['grade_b_percent'], gradeBsell: ['grade_b_customer_percent'], perPhone: ['orders_per_phone'], sellersHide: ['sellers_can_hide'], splitShown: ['show_price_split'], model: ['pay_model'], call: ['call_time'], ordersOpen: ['orders_open'], cutoff: ['order_cutoff'], collectFrom: ['collect_from'], collectTo: ['collect_to'], collectAt: ['collection_point'] }, hmap = { saleFrom: 'sale_from', saleTo: 'sale_to', dropsFrom: 'drops_from', stallReady: 'stall_ready', stallAt: 'selling_address' }, vil = {}, hub = {};
    Object.entries(part).forEach(([k, x]) => { if (vm[k]) vil[vm[k][0]] = vm[k][1] ? vm[k][1](x) : x; if (hmap[k]) hub[hmap[k]] = x; });
    const some = async (t, x, id) => { if (Object.keys(x).length && !(await ask(db.from(t).update(x).eq('id', id).select('id'))).length) throw { code: '42501', message: 'not allowed' }; };       // a refused update changes no row and says nothing
    await some('villages', vil, V.slug); await some('hubs', hub, was.hub);
    const rows = {}; Object.entries(part.state || {}).forEach(([c, x]) => { if (x !== (was.state || {})[c]) (rows[c] ||= {}).state = x; }); Object.entries(part.prices || {}).forEach(([c, x]) => { if (+x !== +(was.prices || {})[c]) (rows[c] ||= {}).farmer_price_paise = +x > 0 ? paise(x) : null; });
    for (const [c, x] of Object.entries(rows)) if (!(await ask(db.from('price_board').upsert({ village_id: V.slug, crop_id: c, ...x }).select('crop_id'))).length) throw { code: '42501', message: 'not allowed' };
  }
  async function saveFarmer(id, x, isNew) {
    const row = {}, map = { name: 'name', nameTe: 'name_te', crops: 'crops', status: 'status', callTime: 'call_time', language: 'language' }; Object.entries(map).forEach(([k, c]) => { if (x[k] !== undefined) row[c] = x[k] === '' ? null : x[k]; });
    if (isNew) await ask(db.from('farmers').insert({ id, village_id: V.slug, ...row })); else if (Object.keys(row).length) await ask(db.from('farmers').update(row).eq('id', id));
    const was = isNew ? {} : S.farmers[id]?.consentWas || {}, add = ['calls', 'whatsapp', 'website'].filter(k => x.consent && x.consent[k] !== undefined && !!x.consent[k] !== !!was[k]).map(k => ({ farmer_id: id, kind: k, given: !!x.consent[k], how: 'in person' }));
    if (add.length) await ask(db.from('consents').insert(add));
  }
  async function weigh(id, h, part) {
    const grade = part.status === 'rejected' ? 'R' : part.grade || (part.weighed != null ? h.grade || (h.status === 'rejected' ? 'R' : 'A') : ''), kg = part.weighed ?? h.weighed ?? (grade === 'R' ? 0 : null);
    if (!grade) return kg == null ? undefined : Promise.reject({ message: 'set grade' }); if (kg == null) { drafts[id] = { grade }; return; }
    await rpc('save_receipt', { p_farmer: h.farmerId, p_date: h.date, p_lines: [{ harvest_id: h.dbId, kg, grade }] }); delete drafts[id]; }

  async function set(col, id, data) {
    await ready; const was = S[col][id], keep = { ...data, ...(col === 'farmers' && data.consent ? { consentWas: was?.consent } : {}) }; if (col === 'harvests' && data.source === 'call' || col === 'calls') return no(PRACTICE);
    const undo = () => { if (was) S[col][id] = was; else delete S[col][id]; };
    if (col === 'orders') return write(async () => {
      if (data.type === 'rice') { await ask(db.from('rice_bookings').insert({ village_id: V.slug, customer_name: data.name, phone: '+91' + data.phone, kg: data.items[0].kg })); return; }
      const lines = data.items.map(i => ({ harvest_id: S.harvests[i.lot]?.dbId || i.lot, kg: i.kg })), id2 = reqFor(JSON.stringify([data.phone, data.drop, lines])); let r;
      try { r = (await rpc('place_order', { p_request: id2, p_village: V.slug, p_name: data.name, p_phone: '+91' + data.phone, p_buyer: data.type, p_drop: data.drop, p_address: data.where || '', p_lines: lines, p_whatsapp_ok: !!data.whatsappOk, p_language: window.APP?.ui.lang || 'te' }))[0]; } catch (e) { if (e.code) req = null; throw e; }
      req = null; Object.assign(data, { no: r.order_no, total: r.total_paise / 100, date: r.sale_date }); });                          // the page shows the shop's own order number and total
    if (col === 'farmers' && !me?.role) { if (data.consent?.how === 'on a call') return no(PRACTICE); joining[id] = data; return true; }        // the phone comes next, then both are sent together
    if (col === 'farmers' && data.consent?.how === 'on a call') return no(PRACTICE);
    if (col === 'farmers' && data.consent?.how === 'website form') { joining[id] = data; return true; }
    if (col === 'contacts') return patch(col, id, data);
    if (locked() && (col === 'harvests' && data.status !== 'off' || col === 'items')) return no(LOCK);
    S[col][id] = copy(keep); tell();
    if (col === 'harvests') return write(async () => { if (data.status === 'off') return; const own = data.source === 'stall';
      S.harvests[id].dbId = await rpc('list_item', { p_village: V.slug, p_crop: data.crop, p_kg: data.kg, p_customer_price_paise: data.pay > 0 ? paise(data.pay) : null, p_farmer: own ? null : data.farmerId, p_sale_date: data.date, p_source: own ? 'listing' : data.source }); }, undo);
    if (col === 'farmers') return write(() => saveFarmer(id, data, !was), undo);
    if (col === 'items') return write(async () => { let photo = data.photo || null; if (photo?.startsWith('data:')) photo = await photoUrl(id, photo); const unit = data.unit || 'kg';
      await ask(db.from('crops').upsert({ id, name_en: data.en, name_te: data.te, kind: data.kind, unit, photo_url: photo, ...(BASE.has(id) ? {} : { kg_per_unit: { L: 1, dozen: .7, piece: .6, bunch: .25 }[unit] || 1, words: [data.en.toLowerCase(), data.te] }) }));
      if (!BASE.has(id)) await ask(db.from('price_board').upsert({ village_id: V.slug, crop_id: id }, { ignoreDuplicates: true })); }, undo);
    if (col === 'settings') return write(() => saveSettings(data, was || {}), undo);
    if (col === 'trips') return patch(col, id, data, true);
    return no('That cannot be saved here.');
  }
  async function patch(col, id, part) {
    await ready; const was = S[col][id];
    if (col === 'contacts' && part.role) return write(() => rpc('set_contact', { p_village: V.slug, p_phone: '+91' + part.phone, p_role: part.role, p_name: part.name, p_language: part.language, p_whatsapp_ok: 'ok' in part ? part.ok : null }).then(() => true));
    if (col === 'contacts') {
      if (joining[id]) { const j = joining[id]; delete joining[id]; return write(() => rpc('farmer_join', { p_village: V.slug, p_name: j.name, p_phone: '+91' + part.phone, p_crops: j.crops, p_calls_ok: !!j.consent?.calls, p_language: window.APP?.ui.lang || 'te' }).then(() => true)); }
      return write(() => ask(db.from('farmer_private').upsert({ farmer_id: id, ...(part.phone !== undefined ? { phone: part.phone ? '+91' + part.phone : null } : {}), ...(part.notes !== undefined ? { notes: part.notes } : {}) })).then(() => true)); }
    if (col === 'farmers' && !part.name) return no(PRACTICE);                                                        // only the practice phone changes a farmer without the form
    if (!was && !['trips', 'settings'].includes(col)) return set(col, id, part);
    if (col === 'harvests' && part.source === 'call') return no(PRACTICE);
    if (locked() && col === 'harvests' && part.status !== 'off') return no(LOCK);                                     // no new kg, no weighing, no putting back
    if (locked() && col === 'settings' && part.ordersOpen && part.ordersOpen < (part.cutoff || was?.cutoff || V.times.cutoff)) return no('Online orders cannot be opened while the desk is still checking the shop. Wait a minute and try again.');
    const prev = copy(was || {}); S[col][id] = { ...prev, ...copy(part), ...(col === 'farmers' ? { consentWas: prev.consent } : {}) }; tell(); const undo = () => { if (was) S[col][id] = was; else delete S[col][id]; };
    if (col === 'harvests') return write(async () => { const h = prev, x = {}, own = h.source === 'stall';
      if ('kg' in part) x.kg = part.kg; if ('price' in part && !own) x.farmer_price_paise = part.price > 0 ? paise(part.price) : null; if ('pay' in part) x.fixed_price_paise = part.pay > 0 ? paise(part.pay) : null; if (own && 'status' in part && part.status !== h.status) await rpc('hide_item', { p_harvest: h.dbId, p_hidden: part.status === 'off' });
      if (Object.keys(x).length && !(await ask(db.from('harvests').update(x).eq('id', h.dbId).select('id'))).length) throw { code: '42501', message: 'not allowed' };
      if (own) return; if (part.status === 'not brought' || (part.status === 'listed' && h.status === 'not brought' && !('grade' in part))) return void await rpc('mark_not_brought', { p_harvest: h.dbId, p_undo: part.status === 'listed' }); if ('weighed' in part || 'grade' in part) await weigh(id, h, part); else if ('price' in part && h.weighed != null) await weigh(id, h, { weighed: h.weighed, ...(h.status === 'rejected' ? { status: 'rejected' } : { grade: h.grade }) }); }, undo);
    if (col === 'orders') return write(async () => { if (was.rice) { const x = {}; if (part.status) x.status = part.status; if (part.total !== undefined) x.total_paise = part.total > 0 ? paise(part.total) : null; await ask(db.from('rice_bookings').update(x).eq('id', was.rice)); } else if (part.status) await rpc('set_order_status', { p_order: id, p_status: part.status }); }, undo);
    if (col === 'calls') return write(() => ask(db.from('calls').update({ closed_at: part.closed ? new Date().toISOString() : null }).eq('id', id)).then(() => true), undo);
    if (col === 'farmers') return write(() => saveFarmer(id, part), undo);
    if (col === 'settings') return write(() => saveSettings(part, prev), undo);
    if (col === 'trips') return write(async () => {
      if (part.steps) { const old = prev.steps || {}; for (const [k, on] of Object.entries(part.steps)) { if (on && !old[k]) await ask(db.from('day_steps').upsert({ village_id: V.slug, sale_date: id, step: k })); if (!on && old[k]) await ask(db.from('day_steps').delete().match({ village_id: V.slug, sale_date: id, step: k })); } }
      if (part.cost === undefined && part.status === undefined && !part.driver) return; let t = prev.id; const at = part.status, old = prev.status || 0, early = notFinal(id), hub = S.settings.main.hub;
      if (old <= 1 && (at === undefined ? !t && !early : at > 1 ? !(prev.stops || []).length : !early || at === old)) t = await rpc('plan_trip', { p_hub: hub, p_sale_date: id });       // the stops follow the orders until the vehicle moves
      if (!t) try { t = (await ask(db.from('trips').insert({ hub_id: hub, sale_date: id, cost_paise: S.settings.main.vehicleCost == null ? null : paise(S.settings.main.vehicleCost) }).select('id')))[0].id; }       // orders are not final: a van and a driver can be booked, the stops come later
        catch (e) { if (e.code !== '23505') throw e; t = (await ask(db.from('trips').select('id').match({ hub_id: hub, sale_date: id, run: 1 })))[0].id; }
      if (part.cost !== undefined) await ask(db.from('trips').update({ cost_paise: part.cost === null ? null : paise(part.cost) }).eq('id', t)); if (part.driver) await rpc('edit_trip', { p_trip: t, p_driver_name: part.driver.name, p_driver_phone: '+91' + part.driver.phone }); if (part.status !== undefined) await rpc('set_trip_status', { p_trip: t, p_status: TRIP[part.status] }); }, undo);
    return no('That cannot be saved here.');
  }
  async function del(col, id) { await ready; const was = S[col][id]; if (!was) return true; delete S[col][id]; tell(); const undo = () => { S[col][id] = was; };
    if (col === 'harvests') return write(() => rpc('hide_item', { p_harvest: was.dbId, p_hidden: true }).then(() => true), undo);
    if (col === 'items') return write(async () => { await saveSettings({ state: { [id]: 'hidden' } }); }, undo);                      // an item that was ever sold stays in the books, so it is only hidden
    return no('That cannot be removed here.'); }

  const signedIn = { get trouble() { return trouble; }, get email() { return me?.email || ''; }, get role() { return me?.role || ''; }, get name() { return me?.name || ''; },
    async signIn(email, password) { const { error } = await db.auth.signInWithPassword({ email, password }); if (error) return /confirm/i.test(error.message) ? 'Open the confirmation mail first, then sign in.' : /fetch|network/i.test(error.message) ? 'The shop could not be reached. Try again.' : 'That email and password do not match. Try again, or ask the shop’s owner.'; await load(); return ''; },                                // no role and a database that cannot be reached have their own words on the page
    async signOut() { await db.auth.signOut({ scope: 'local' }); me = null; await load(); } };        // this device only, never the person's other phones
  Object.defineProperty(window, 'STORE', { value: { S, ready, set, patch, del, split, live: true, auth: signedIn, reload: load,
    get locked() { return locked(); }, get closed() { return closed(); },
    async start() { await load(); db.auth.onAuthStateChange((ev, s) => { if (ev === 'SIGNED_OUT' && me || ev === 'SIGNED_IN' && s?.user?.email !== me?.email) later(); });      // signing in or out on the CRM page in another tab counts here too
      let tick = 0; setInterval(() => { if (!document.hidden && !busy && (tick = 1 - tick || Object.values(S.orders).some(o => o.status === 'waiting') || S.settings.main?.confirmUntil && !closed() && villageNow().time >= S.settings.main.ordersOpen && villageNow().time < S.settings.main.confirmUntil)) load(); }, 30000);      // every minute, and twice as often while online orders come in or wait
      addEventListener('focus', () => { if (!busy) later(); }); },
    async reserve() { return { ok: true }; },                                       // the database holds and gives back kg itself, inside the order
    pay: (kind, id, { amount, method, ref }) => write(() => rpc('record_payment', { p_request: reqFor(JSON.stringify([kind, id, amount, method, ref])), p_kind: kind, p_for: id.replace(/^rice-/, ''), p_method: method, p_reference: ref || null, p_amount_paise: paise(amount) }).then(() => { req = null; return true; })),
    giveBack: (id, { amount, method, ref, why }) => write(() => rpc('refund_order', { p_request: reqFor(JSON.stringify(['back', id, amount, method, ref, why])), p_order: id, p_amount_paise: paise(amount), p_method: method, p_reason: why, p_reference: ref || null }).then(() => { req = null; return true; })),
    rung: (ids, done) => write(async () => { for (const id of ids) await rpc('close_phone_item', { p_id: id, p_done: done }); }),
    addStaff: async (email, who, name) => { let said = ''; const ok = await write(async () => { said = await rpc('add_staff', { p_email: email, p_role: who, p_name: name, p_village: V.slug }); }); return ok ? said : note; },
    takeBack: (id, why) => write(() => rpc('void_payment', { p_payment: id, p_reason: why }).then(() => true)),
    sold: (receipt, lines) => write(() => rpc('save_sold', { p_receipt: receipt, p_lines: lines.map(([lot, kg]) => ({ harvest_id: S.harvests[lot].dbId, sold_kg: kg })) }).then(() => true)),
    notFinal, confirm: id => write(() => rpc('confirm_order', { p_order: id }).then(() => true)), turnDown: id => write(() => rpc('turn_down_order', { p_order: id }).then(() => true)),
    cut: (line, kg) => write(() => rpc('cut_order_line', { p_line: line, p_kg: kg }).then(() => true)),
    clearSamples: async () => {}, loadSamples: async () => {}, sampleRecords: () => ({}), on: f => subs.push(f), get mode() { return mode; }, get note() { return note; }, get error() { return last; } }, configurable: true, writable: true });
})();
