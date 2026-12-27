/* The real database (Supabase, schema "village"). Used only when js/config.js has an address; otherwise store.js keeps its practice copy.
   The screens keep their own words and work in rupees. Every table, column and function name of the database is in PART 1 below,
   so a change in the data model is an edit there and nowhere else. */
window.LIVE = (S, tell) => {
  const C = window.VILLAGE_DB, V = window.VILLAGE, BASE = Object.fromEntries(window.CROPS.map(c => [c.id, { ...c }]));
  let sb = null, staff = null, note = '', skew = 0, raw = {}, who = {}, lastSeen = '';
  const pend = {};                                    // a weight or a grade typed alone, waiting for the other half

  /* ============ PART 1. NAMES: the database's words on one side, the screens' words on the other ============ */
  const rs = p => p == null ? 0 : p / 100, paise = r => r > 0 ? Math.round(r * 100) : null, paise0 = r => Math.round((+r || 0) * 100);
  const hm = t => (t || '').slice(0, 5), ten = p => (p || '').replace(/^\+91/, ''), full = p => p ? '+91' + p : null, one = x => Array.isArray(x) ? x[0] : x;
  const local = ts => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: V.timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ts)).map(x => [x.type, x.value])); return { day: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` }; };
  const since = () => new Date(Date.now() + skew - C.historyDays * 864e5).toISOString().slice(0, 10);
  const TRIP = ['not booked', 'booked', 'collecting', 'loaded', 'on the road', 'at the stall', 'finished'], HARVEST = { listed: 'listed', rejected: 'rejected', removed: 'off', 'not brought': 'off' };
  const WEIGHT = { kg: 1, L: 1, dozen: .7, piece: .6, bunch: .25 };          // kg in one unit, when the owner changes how an item is sold

  /* read: [request, more than 1000 rows possible] */
  const PUBLIC = {                                   // what a visitor may read. The two rates are empty unless the village shows how a price is made up
    village: () => sb.from('villages_public').select('*').eq('id', V.slug).order('id'),
    hub: () => sb.from('hubs').select('id,sale_from,sale_to').order('id'),
    crops: () => sb.from('crops').select('id,name_en,name_te,kind,unit,kg_per_unit,words,photo_url,advance_only').order('sort').order('id'),
    farmers: () => sb.from('farmers_public').select('id,name,name_te,crops,first_farm').eq('village_id', V.slug).order('id'),
    clock: () => sb.rpc('village_now')
  };
  const STOCK = {
    board: () => sb.from('price_board_public').select('crop_id,farmer_price_paise,state').eq('village_id', V.slug).order('crop_id'),
    shop: () => sb.from('shop').select('id,sale_date,crop_id,farmer,farmer_te,farmer_id,own_stock,grade,kg_left,farmer_price_paise,transport_paise,customer_price_paise').eq('village_id', V.slug).order('id')
  };
  const DESK = {
    office: () => sb.from('villages').select('vehicle_cost_paise,minimum_load_kg,crate_kg,grade_b_percent,transport_per_kg_paise,platform_percent').eq('id', V.slug).order('id'),      // owner and coordinator; everyone else gets an empty list
    prices: () => sb.from('price_board').select('crop_id,farmer_price_paise,state').eq('village_id', V.slug).order('crop_id'),                                                    // the same
    people: () => sb.from('farmers').select('id,name,name_te,crops,status,call_time,first_farm,farmer_private(phone,notes),consents(id,kind,given,how,at)').eq('village_id', V.slug).order('id'),
    harvests: () => sb.from('harvests').select('id,farmer_id,crop_id,sale_date,kg,sold_kg,farmer_price_paise,asked_price_paise,fixed_price_paise,source,status').eq('village_id', V.slug).gte('sale_date', since()).order('id'),
    receipts: () => sb.from('receipts').select('id,farmer_id,sale_date,receipt_lines(harvest_id,weighed_kg,grade)').eq('village_id', V.slug).gte('sale_date', since()).order('id'),
    receiptMoney: () => sb.from('receipt_money').select('id,state').eq('village_id', V.slug).gte('sale_date', since()).order('id'),
    orders: () => sb.from('orders').select('id,order_no,customer_name,phone,buyer,drop_type,drop_address,sale_date,status,total_paise,created_at,order_lines(harvest_id,crop_id,kg,farmer_price_paise,transport_paise,platform_paise,customer_price_paise)').eq('village_id', V.slug).gte('sale_date', since()).order('id'),
    orderMoney: () => sb.from('order_money').select('id,state').eq('village_id', V.slug).gte('sale_date', since()).order('id'),
    payments: () => sb.from('payments').select('id,order_id,receipt_id,rice_booking_id,amount_paise').eq('village_id', V.slug).is('voided_at', null).gte('paid_on', since()).order('id'),
    calls: () => sb.from('calls').select('id,farmer_id,kind,outcome,read_back,language,closed_at,at').eq('village_id', V.slug).gte('at', since()).order('id'),
    trips: () => sb.from('trips').select('id,sale_date,status,cost_paise').eq('hub_id', one(raw.village).hub_id).eq('run', 1).gte('sale_date', since()).order('id'),
    steps: () => sb.from('day_steps').select('sale_date,step').eq('village_id', V.slug).gte('sale_date', since()).order('sale_date').order('step'),
    rice: () => sb.from('rice_bookings').select('id,customer_name,phone,kg,total_paise,status,created_at').eq('village_id', V.slug).order('id')
  };

  /* rows to the records the screens use */
  const lotKey = (own, h) => own ? `stall-${h.crop_id}-${h.sale_date}` : h.id;
  function shape(r) {
    const out = { items: {}, farmers: {}, contacts: {}, harvests: {}, orders: {}, calls: {}, trips: {}, settings: {} }, v = one(r.village), hub = (r.hub || []).find(h => h.id === v.hub_id) || {}, rate = (r.office && one(r.office)) || v, prices = {}, state = {}, key = {}; who = {};
    r.crops.forEach(c => { state[c.id] = 'on'; const b = BASE[c.id], unit = c.unit === 'pack' ? 'piece' : c.unit, wt = +c.kg_per_unit; if (c.advance_only) return;
      if (b && !c.photo_url && c.name_en === b.en && c.name_te === b.te && c.kind === b.kind && unit === (b.unit || 'kg') && wt === (b.wt || 1)) return;      // same as crops.js
      out.items[c.id] = { en: c.name_en, te: c.name_te, kind: c.kind, photo: c.photo_url || '', words: c.words || [], ...(!b || unit !== (b.unit || 'kg') || wt !== (b.wt || 1) ? { unit: unit === 'kg' ? '' : unit, wt } : {}) }; });
    (r.prices && r.prices.length ? r.prices : r.board).forEach(b => { state[b.crop_id] = b.state; if (b.farmer_price_paise) prices[b.crop_id] = rs(b.farmer_price_paise); });
    out.settings.main = { showSplit: v.show_price_split === true, drops: v.shop_delivery === true, transportPerKg: rs(rate.transport_per_kg_paise), platformPercent: +rate.platform_percent || 0, gradeBCustomer: +v.grade_b_customer_percent, model: v.pay_model, call: hm(v.call_time), cutoff: hm(v.order_cutoff), collectFrom: hm(v.collect_from), collectTo: hm(v.collect_to), saleFrom: hm(hub.sale_from), saleTo: hm(hub.sale_to), ordersOpen: hm(v.orders_open), ordersPerPhone: v.orders_per_phone, prices, state };
    r.farmers.forEach(f => { out.farmers[f.id] = { name: f.name, nameTe: f.name_te || '', crops: f.crops || [], status: 'active', first: f.first_farm }; });

    r.shop.forEach(h => { const own = h.own_stock, id = lotKey(own, h), pay = rs(h.customer_price_paise), closed = h.farmer_price_paise == null || h.transport_paise == null, farmer = rs(h.farmer_price_paise), ride = rs(h.transport_paise); key[h.id] = id;
      const whole = own || closed || (!h.transport_paise && v.transport_per_kg_paise > 0), plain = whole || pay < farmer + ride;            // plain = only the price is shown: the parts are empty, or typed by hand
      let f = own ? 'stall' : h.farmer_id; if (!f) { f = 'who:' + h.farmer; who[f] = { name: h.farmer, nameTe: h.farmer_te || '' }; }
      out.harvests[id] = { _id: h.id, farmerId: f, crop: h.crop_id, kg: +h.kg_left, sold: 0, price: farmer, ...(whole ? { pay } : {}), date: h.sale_date, status: 'listed', source: own ? 'stall' : 'farmer', sum: { farmer, transport: ride, platform: Math.round((pay - farmer - ride) * 100) / 100, pay, ...(plain ? { own: true } : {}) } }; });
    if (!r.orders) return out;

    /* the desk: signed-in people only. The database sends each role only what it may see */
    const w = one(r.office); if (w) Object.assign(out.settings.main, { vehicleCost: rs(w.vehicle_cost_paise), minimumLoad: +w.minimum_load_kg, crateKg: +w.crate_kg, gradeB: +w.grade_b_percent });
    if (r.harvests.length) out.harvests = {};
    r.people.forEach(f => { const p = one(f.farmer_private) || {}, last = k => (f.consents || []).filter(c => c.kind === k).sort((a, b) => a.at < b.at ? 1 : a.at > b.at ? -1 : b.id - a.id)[0], c = last('calls'), w = last('whatsapp'), s = last('website'), yes = [c, w, s].find(x => x && x.given);
      out.farmers[f.id] = { name: f.name, nameTe: f.name_te || '', crops: f.crops || [], status: f.status, first: f.first_farm, callTime: hm(f.call_time) || hm(v.call_time), consent: { calls: !!c?.given, whatsapp: !!w?.given, website: !!s?.given, ...(yes ? { on: local(yes.at).day, how: yes.how } : {}), ...(c && !c.given ? { withdrawn: local(c.at).day } : {}) } };
      if (p.phone || p.notes) out.contacts[f.id] = { phone: ten(p.phone), notes: p.notes || '' }; });
    const slip = {}, slipState = Object.fromEntries(r.receiptMoney.map(m => [m.id, m.state])), orderState = Object.fromEntries(r.orderMoney.map(m => [m.id, m.state]));
    r.receipts.forEach(x => (x.receipt_lines || []).forEach(l => { slip[l.harvest_id] = { ...l, state: slipState[x.id] }; }));
    r.harvests.forEach(h => { const own = !h.farmer_id, id = lotKey(own, h), l = slip[h.id]; key[h.id] = id;
      out.harvests[id] = { _id: h.id, farmerId: h.farmer_id || 'stall', crop: h.crop_id, kg: +h.kg, sold: +h.sold_kg, price: rs(h.farmer_price_paise), ...(h.asked_price_paise ? { asked: rs(h.asked_price_paise) } : {}), ...(h.fixed_price_paise ? { pay: rs(h.fixed_price_paise) } : {}), date: h.sale_date, status: HARVEST[h.status], source: own ? 'stall' : h.source === 'listing' ? 'desk' : h.source, ...(l ? { weighed: +l.weighed_kg, grade: l.grade === 'R' ? '' : l.grade, paid: l.state === 'paid' } : {}) }; });
    r.orders.forEach(o => { const at = local(o.created_at); out.orders[o.id] = { no: o.order_no, name: o.customer_name, phone: ten(o.phone), type: o.buyer, drop: o.drop_type, where: o.drop_address || '', date: o.sale_date, status: o.status, at: at.day + ' ' + at.time, total: rs(o.total_paise), paid: ['paid', 'refund due'].includes(orderState[o.id]),
      items: (o.order_lines || []).map(l => { const lot = key[l.harvest_id] || ''; return { lot, crop: l.crop_id, farmerId: out.harvests[lot]?.farmerId || '', kg: +l.kg, farmer: rs(l.farmer_price_paise), transport: rs(l.transport_paise), platform: rs(l.platform_paise), pay: rs(l.customer_price_paise) }; }) }; });
    r.rice.forEach(b => { const at = local(b.created_at), got = r.payments.filter(p => p.rice_booking_id === b.id).reduce((a, p) => a + p.amount_paise, 0);
      out.orders['rice-' + b.id] = { _id: b.id, no: 'RICE-' + b.id.slice(0, 4).toUpperCase(), name: b.customer_name, phone: ten(b.phone), type: 'rice', drop: 'later', date: 'advance', status: b.status, at: at.day + ' ' + at.time, total: rs(b.total_paise), paid: b.total_paise > 0 && got >= b.total_paise, items: [{ lot: '', crop: 'rice', farmerId: '', kg: +b.kg, farmer: 0, transport: 0, platform: 0, pay: 0 }] }; });
    r.calls.forEach(c => { const at = local(c.at); out.calls[String(c.id).padStart(12, '0')] = { farmerId: c.farmer_id || '', kind: c.kind, date: dayAfter(at.day, at.time < hm(v.order_cutoff) ? 1 : 2), time: at.time, lang: c.language || '', outcome: c.outcome, summary: c.read_back || '', closed: !!c.closed_at }; });
    r.trips.forEach(t => { out.trips[t.sale_date] = { _id: t.id, status: Math.max(0, TRIP.indexOf(t.status)), ...(t.cost_paise == null ? {} : { cost: rs(t.cost_paise) }) }; });
    r.steps.forEach(s => { const t = out.trips[s.sale_date] ||= {}; (t.steps ||= {})[s.step] = true; });
    Object.entries(pend).forEach(([id, p]) => { if (out.harvests[id]) Object.assign(out.harvests[id], p.show); });
    return out;
  }

  /* the screens' changes to the database. Each returns when the database has said yes, and throws when it said no */
  const yes = async q => { const { data, error, status } = await q; if (error) throw Object.assign({}, { code: error.code || '', message: error.message || '', details: error.details || '', status }); return data; };
  const hit = async q => { const d = await yes(q.select('id')); if (!d || !d.length) throw { code: '42501', message: 'not allowed' }; return d; };        // a change that touched nothing was not allowed
  const closed = () => { if (C.listing === false) throw { say: 'Listing is not open yet.' }; };
  const call = (fn, args) => yes(sb.rpc(fn, args)), clean = o => Object.fromEntries(Object.entries(o).filter(([, x]) => x !== undefined));
  const VILLAGE_FIELD = { transportPerKg: ['transport_per_kg_paise', paise0], platformPercent: ['platform_percent'], vehicleCost: ['vehicle_cost_paise', paise0], minimumLoad: ['minimum_load_kg'], crateKg: ['crate_kg'], model: ['pay_model'], call: ['call_time'], cutoff: ['order_cutoff'], collectFrom: ['collect_from'], collectTo: ['collect_to'] }, HUB_FIELD = { saleFrom: ['sale_from'], saleTo: ['sale_to'] };
  const fields = (part, map) => Object.fromEntries(Object.entries(map).filter(([k]) => k in part).map(([k, [c, f]]) => [c, f ? f(part[k]) : part[k]]));
  const setSpot = rows => yes(sb.from('price_board').upsert(rows.map(r => ({ village_id: V.slug, ...r })), { onConflict: 'village_id,crop_id' }));

  const SAVE = {
    harvests: {
      set: (id, d) => d.status === 'off' ? null : closed() || d.farmerId === 'stall'
        ? call('list_item', { p_village: V.slug, p_crop: d.crop, p_kg: d.kg, p_customer_price_paise: paise(d.pay), p_sale_date: d.date })
        : call('list_item', { p_village: V.slug, p_crop: d.crop, p_kg: d.kg, p_farmer_price_paise: paise(d.price), p_farmer: d.farmerId, p_sale_date: d.date, p_source: d.source === 'form' ? 'form' : 'desk' }),
      patch: (id, p, was) => {
        if ('weighed' in p || 'grade' in p) return weigh(id, p, was);
        if (was.source === 'stall') return p.status === 'off' ? SAVE.harvests.del(id, was) : 'pay' in p ? SAVE.harvests.set(id, { ...was, ...p }) : null;
        closed(); return hit(sb.from('harvests').update(clean({ kg: p.kg, farmer_price_paise: 'price' in p ? paise(p.price) : undefined, asked_price_paise: 'asked' in p ? paise(p.asked) : undefined })).eq('id', was._id));
      },
      del: (id, was) => was && was._id ? call('hide_item', { p_harvest: was._id, p_hidden: true }) : null
    },
    items: {
      async set(id, d, was) {
        closed(); const old = raw.crops.find(c => c.id === id), unit = d.unit || 'kg', row = { name_en: d.en, name_te: d.te, kind: d.kind, unit, photo_url: d.photo || null, ...(!old || old.unit !== unit ? { kg_per_unit: WEIGHT[unit] || 1 } : {}) };
        if (old) return hit(sb.from('crops').update(row).eq('id', id));
        return yes(sb.from('crops').insert({ id, ...row, sort: 2000 }));
      },
      async del(id) {                                  // an item that was ever listed has records, so it is hidden instead of erased
        const used = await yes(sb.from('harvests').select('id').eq('crop_id', id).limit(1)); if (used.length) return setSpot([{ crop_id: id, state: 'hidden' }]);
        await yes(sb.from('price_board').delete().eq('crop_id', id)); return hit(sb.from('crops').delete().eq('id', id));
      }
    },
    settings: {
      async patch(id, p, was = {}) {
        const village = fields(p, VILLAGE_FIELD), hub = fields(p, HUB_FIELD), diff = (a = {}, b = {}) => Object.keys(a).filter(k => a[k] !== b[k]);
        if (Object.keys(village).length) await hit(sb.from('villages').update(village).eq('id', V.slug)); if (Object.keys(hub).length) await hit(sb.from('hubs').update(hub).eq('id', one(raw.village).hub_id));
        const states = diff(p.state, was.state), prices = diff(p.prices, was.prices);
        if (states.length) await setSpot(states.map(k => ({ crop_id: k, state: p.state[k] }))); if (prices.length) await setSpot(prices.map(k => ({ crop_id: k, farmer_price_paise: paise(p.prices[k]) })));
      }
    },
    farmers: {
      async set(id, d, was) {
        const row = clean({ name: d.name, name_te: d.nameTe === undefined ? undefined : d.nameTe || null, crops: d.crops, status: d.status, call_time: d.callTime || undefined });
        if (was) await hit(sb.from('farmers').update(row).eq('id', id)); else await yes(sb.from('farmers').insert({ id, village_id: V.slug, ...row }));
        const c = d.consent || {}, b = was?.consent || {}, rows = ['calls', 'whatsapp', 'website'].filter(k => k in c && !!c[k] !== !!b[k]).map(k => ({ farmer_id: id, kind: k, given: !!c[k], how: c[k] ? 'in person' : 'stopped at the desk' }));
        if (rows.length) await yes(sb.from('consents').insert(rows));
      },
      patch: (id, p, was) => SAVE.farmers.set(id, p, was)
    },
    contacts: { set: (id, d) => yes(sb.from('farmer_private').upsert({ farmer_id: id, phone: full(d.phone), notes: d.notes || null }, { onConflict: 'farmer_id' })), patch: (id, p, was) => SAVE.contacts.set(id, { ...was, ...p }) },
    orders: { patch: (id, p, was) => !('status' in p) ? null : was.type === 'rice' ? hit(sb.from('rice_bookings').update({ status: p.status }).eq('id', was._id)) : call('set_order_status', { p_order: id, p_status: p.status }) },
    calls: { patch: (id, p) => hit(sb.from('calls').update({ closed_at: p.closed ? new Date(Date.now() + skew).toISOString() : null }).eq('id', +id)) },
    trips: {
      async patch(day, p, was = {}) {
        if (p.steps) { const now = p.steps, old = was.steps || {}; for (const k of Object.keys({ ...now, ...old })) if (!!now[k] !== !!old[k]) await (now[k] ? yes(sb.from('day_steps').upsert({ village_id: V.slug, sale_date: day, step: k }, { onConflict: 'village_id,sale_date,step' })) : yes(sb.from('day_steps').delete().eq('village_id', V.slug).eq('sale_date', day).eq('step', k))); }
        if (!('status' in p || 'cost' in p)) return;
        const id = (was.status || 0) <= 1 ? await call('plan_trip', { p_hub: one(raw.village).hub_id, p_sale_date: day }) : was._id;       // the stops follow the orders until the vehicle sets off
        if ('cost' in p) await call('edit_trip', { p_trip: id, p_cost_paise: paise0(p.cost) }); if ('status' in p) await call('set_trip_status', { p_trip: id, p_status: TRIP[p.status] });
      }
    }
  };

  /* the scale: the database wants the weight and the grade together, the desk types them one at a time */
  async function weigh(id, p, was) {
    const g = 'grade' in p ? (p.status === 'rejected' ? 'R' : p.grade) : undefined, t = pend[id] || { show: {} }; Object.assign(t.show, p); if ('weighed' in p) t.kg = p.weighed; if (g !== undefined) t.grade = g; pend[id] = t;
    const had = was._id && raw.receipts.flatMap(r => r.receipt_lines || []).find(l => l.harvest_id === was._id), grade = t.grade ?? had?.grade ?? '', kg = t.kg ?? (had ? +had.weighed_kg : grade === 'R' ? 0 : undefined);
    if (g === '' && had) { delete pend[id]; throw { say: 'A saved grade can be changed but not cleared.' }; }
    if (!grade || kg === undefined) { note = !grade ? 'Now choose the grade. The weight is saved with it.' : 'Now type the weight. The grade is saved with it.'; return 'half'; }
    try { await call('save_receipt', { p_farmer: was.farmerId, p_date: was.date, p_lines: [{ harvest_id: was._id, kg, grade }] }); } finally { delete pend[id]; }
  }

  /* paid ticks. how = 'cash', or the UPI number a person typed. what: order (a record's key) or farmer + day */
  async function pay(what, on, how) {
    const o = what.order && S.orders[what.order], slip = what.farmer && raw.receipts.find(r => r.farmer_id === what.farmer && r.sale_date === what.day);
    if (what.farmer && !slip) throw { say: 'Weigh and grade this farmer’s harvest first. Then it can be marked as paid.' };
    const [kind, id, col] = slip ? ['to farmer', slip.id, 'receipt_id'] : o.type === 'rice' ? ['rice', o._id, 'rice_booking_id'] : ['from customer', what.order, 'order_id'];
    if (on) return call('record_payment', { p_request: uuid(), p_kind: kind, p_for: id, p_method: how === 'cash' ? 'cash' : 'upi', p_reference: how === 'cash' ? null : how });
    for (const p of raw.payments.filter(p => p[col] === id)) await call('void_payment', { p_payment: p.id, p_reason: how });
  }

  /* the three forms a visitor can send. In the ordering stage they all go to one checked function, never to the database. Otherwise (the team's own trial) straight to the database, which lets only the team do that */
  const checked = () => C.stage === 'open';
  async function send(body, signal) {
    let x, d; try { x = await fetch(C.url + '/functions/v1/' + C.checkFunction, { method: 'POST', headers: { apikey: C.key, 'content-type': 'application/json' }, body: JSON.stringify(body), signal }); d = await x.json(); } catch (e) { return { data: null, error: { message: String(e), code: '' }, status: x ? x.status : 0 }; }
    return x.ok ? { data: d, error: null, status: x.status } : { data: null, error: { code: d.code || '', message: d.message || '', details: d.details || '' }, status: x.status };
  }
  const ORDER = (o, request, pass, signal) => { const a = { p_request: request, p_village: V.slug, p_name: o.name, p_phone: full(o.phone), p_buyer: o.type, p_drop: o.drop, p_address: o.where || '', p_lines: o.lines.map(l => ({ harvest_id: l.id, kg: l.kg })), p_whatsapp_ok: o.whatsapp === true, p_language: o.lang, p_expected_paise: Math.round(o.lines.reduce((s, l) => s + Math.round(Math.round(l.pay * 100) * l.kg), 0)) };
    return checked() ? send({ form: 'order', pass, trap: trap('order'), args: a }, signal) : sb.rpc('place_order', a).abortSignal(signal); };
  const ORDERED = r => ({ no: r.order_no, total: rs(r.total_paise), day: r.sale_date, ...(r.state ? { state: r.state } : {}), ...(r.confirm_by ? { by: r.confirm_by } : {}) });
  const signUp = async f => { const a = { p_village: V.slug, p_name: f.name, p_phone: full(f.phone), p_crops: f.crops, p_calls_ok: f.calls, p_whatsapp_ok: f.whatsapp === true, p_language: f.lang }; return checked() ? door('farmer', a) : call('farmer_join', a); };
  const bookRice = async b => { const a = { village_id: V.slug, customer_name: b.name, phone: full(b.phone), kg: b.kg }; return checked() ? door('rice', a) : yes(sb.from('rice_bookings').insert(a)); };
  const orderState = async (no, phone) => { const r = one(await call('order_status', { p_order_no: no, p_phone: full(phone) })); return r ? { state: r.status, ...(r.confirm_by ? { by: r.confirm_by } : {}) } : null; };
  const myRole = async id => one(await yes(sb.from('staff').select('role,name,village_id,active').eq('user_id', id)));

  /* what the database's refusals mean, for the person at the desk */
  const SAY = [[/^already handed over/, 'That order was already handed over, so its status is final.'], [/^not accepted at weighing/, 'That lot was not accepted at weighing, so it cannot go back in the shop today.'], [/^not brought/, 'That lot was marked as not brought.'], [/^no longer enough left/, 'There is not enough left to open that order again.'], [/^not collected yet/, 'Weights are saved on the sale morning, not before.'], [/^set the price first/, 'Set the farmer price first, then weigh it.'],
    [/^already paid/, 'That farmer was already paid for this day. The owner has to take the payment back before the weight can change.'], [/^write down what was sold first/, 'The farmers are paid for what sells, so write down what was sold first.'], [/^nothing is due/, 'Nothing is due here. For rice, agree the total first.'], [/one_reference_once/, 'That UPI number is already on another payment.'],
    [/farmer_private_phone_key/, 'That phone number belongs to another farmer.'], [/^at least|sold_kg/, 'More than that is already ordered or weighed.'], [/^the trip has started/, 'The trip has started, so its plan is fixed.'], [/^bad kg/, 'Please check the quantity.']];
  const VISIT = { CHECK: 'checkAgain', TOKEN: 'checkAgain', BUSY: 'busy', 'not sent': 'notSent', 'bad phone': 'badPhone', 'not open': 'formShut' };           // these a visitor sees too, so they are in words.js in both languages
  const why = e => VISIT[e.code] || VISIT[e.message] ? window.WORDS[VISIT[e.code] || VISIT[e.message]][document.documentElement.lang === 'te' ? 1 : 0] : e.say || (SAY.find(([r]) => r.test(e.message || '')) || [])[1] || (e.code === '42501' ? 'Your login may not make that change.' : /JWT|^PGRST30/.test(e.code + e.message) ? 'Please sign in again.' : !e.code ? 'No connection, so that change was not saved. Please try again.' : 'That change was not saved. Please try again.');

  /* ============ PART 2. HOW: loading, saving, signing in and ordering. No database names below ============ */
  const dayAfter = (d, n) => { const [y, m, x] = d.split('-').map(Number); return new Date(Date.UTC(y, m - 1, x + n)).toISOString().slice(0, 10); };
  const uuid = () => { if (window.crypto.randomUUID) return window.crypto.randomUUID(); const b = window.crypto.getRandomValues(new Uint8Array(16)); b[6] = b[6] & 15 | 64; b[8] = b[8] & 63 | 128; const h = [...b].map(x => x.toString(16).padStart(2, '0')).join(''); return [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20)].join('-'); };
  const keep = { get(k) { try { return JSON.parse(localStorage.getItem(k + '-' + V.slug)); } catch (e) { return null; } }, set(k, v) { try { v === null ? localStorage.removeItem(k + '-' + V.slug) : localStorage.setItem(k + '-' + V.slug, JSON.stringify(v)); } catch (e) { /* not kept */ } } };
  const copy = x => JSON.parse(JSON.stringify(x)), pause = ms => new Promise(r => setTimeout(r, ms));
  let mode = 'wait', settle, changes = 0, busy = 0, turn = 0, whole = false, soon = 0, last = 0, lib = null; const chain = {}, ready = new Promise(r => settle = r);

  async function rows(q) { const out = []; for (let i = 0; ; i += 1000) { const d = await yes(q().range(i, i + 999)); out.push(...d); if (d.length < 1000) return out; } }
  const fetchAll = async set => Object.fromEntries(await Promise.all(Object.entries(set).map(async ([k, q]) => [k, k === 'clock' ? await yes(q()) : await rows(q)])));

  function show(r) {
    raw = r; const next = shape(r), seen = JSON.stringify(next); if (seen === lastSeen) return false;      // nothing new, so nothing on the screen moves
    lastSeen = seen; Object.assign(S, next); return true;
  }
  /* everything on opening and after signing in; only stock (and the desk, when signed in) on the timer */
  let unsure = false;
  async function load(everything) {
    everything = whole = whole || !!everything; const me = ++turn, at = changes, first = mode === 'wait';
    try {
      if (unsure) { await whoAmI(); unsure = false; }
      if (C.stage === 'team' && !staff) { if (me !== turn) return; mode = 'db'; settle(); return tell(); }       // the team stage reads nothing for somebody who is not signed in
      const got = { ...(everything || !raw.village ? await fetchAll({ ...PUBLIC, ...STOCK }) : { ...raw, ...await fetchAll(STOCK) }) };
      if (!one(got.village)) throw { code: 'x', message: 'no such village' };
      if (everything && got.clock) skew = Date.parse(got.clock.slice(0, 19) + '+05:30') - Date.now();
      Object.keys(DESK).forEach(k => delete got[k]); if (staff) { raw.village = got.village; Object.assign(got, await fetchAll(DESK)); }
      if (me !== turn) return; if (busy || at !== changes) return later();                                  // something was saved meanwhile: look again
      whole = false; last = Date.now(); if (note.startsWith('The shop could not')) note = '';
      mode = 'db'; const moved = show(got); keep.set('shop', Object.fromEntries([...Object.keys(PUBLIC), ...Object.keys(STOCK)].map(k => [k, got[k]])));
      settle(); if (moved || first) tell();
    } catch (e) {
      if (me !== turn) return; if (staff && (e.status === 401 || /^PGRST30/.test(e.code || ''))) { staff = null; note = 'Please sign in again.'; return load(true); }
      const say = 'The shop could not be reached. Check your internet; it keeps trying.'; if (note !== say) { note = say; tell(); }
      setTimeout(() => load(true), 8000);
    }
  }
  const later = () => { clearTimeout(soon); soon = setTimeout(() => load(false), 350); };

  function write(col, id, next, fn) {
    const k = col + '/' + id;
    const p = (chain[k] || Promise.resolve()).then(async () => {
      await ready; const was = S[col][id] ? copy(S[col][id]) : undefined, now = next(was); changes++; busy++; note = '';
      if (now) { delete now.sum; S[col][id] = now; } else delete S[col][id]; lastSeen = ''; tell();
      try { await fn(was); return true; } catch (e) { if (was) S[col][id] = was; else delete S[col][id]; note = why(e); return false; } finally { busy--; if (['settings', 'items', 'farmers'].includes(col)) whole = true; tell(); later(); }
    });
    chain[k] = p.catch(() => {}); return p;
  }
  const no = () => { throw { say: 'This cannot be changed here.' }; }, can = (c, f) => (SAVE[c] || {})[f] || no;
  const set = (c, id, d) => write(c, id, () => copy(d), was => can(c, 'set')(id, d, was));
  const patch = (c, id, p) => write(c, id, was => ({ ...was, ...copy(p) }), was => was || !SAVE[c]?.set ? can(c, 'patch')(id, p, was) : SAVE[c].set(id, p));
  const del = (c, id) => write(c, id, () => null, was => can(c, 'del')(id, was));
  async function markPaid(what, on, how) { note = ''; busy++; changes++; try { await pay(what, on, how); return true; } catch (e) { note = why(e); return false; } finally { busy--; lastSeen = ''; tell(); await load(false); } }

  /* The shop's own check, with no outside service. When a form opens, the page fetches a signed pass that works once. A form sent within a few seconds of its pass is refused,
     so a very quick tap waits here for the rest of them. The trap is a field people never see */
  const passes = {}, tick = () => performance.now();
  const trap = form => document.querySelector(`[data-trap=${form}]`)?.value ?? '', untrap = form => { const e = document.querySelector(`[data-trap=${form}]`); if (e) e.value = ''; };
  function fetchPass(form) {
    const p = passes[form]; if (p && (!p.at || tick() - p.at < p.good)) return p.job;
    const mine = passes[form] = {}; return mine.job = (async () => { const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 12000), r = await send({ form, ask: 'pass' }, ctl.signal); clearTimeout(t);
      if (r.error || !r.data.pass) { delete passes[form]; throw { code: '', message: 'not sent', say: '' }; } return Object.assign(mine, { pass: r.data.pass, at: tick(), least: r.data.least * 1000 + 200, good: r.data.most * 750 }); })();
  }
  const checkReady = form => { if (checked()) fetchPass(form).catch(() => {}); };
  async function takePass(form) { const p = await fetchPass(form), left = p.least - (tick() - p.at); if (left > 0) await pause(left); if (passes[form] === p) delete passes[form]; return p.pass; }
  /* a sign-up or a rice booking. The same pass with the same form may be sent again, so a lost answer cannot save it twice */
  async function door(form, args) {
    let pass = await takePass(form), fresh = false, r;
    for (const wait of [0, 900, 2500]) {
      if (wait) await pause(wait); const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 15000); r = await send({ form, pass, trap: trap(form), args }, ctl.signal); clearTimeout(t);
      if (!r.error) return r.data; if (r.error.code === 'TOKEN' && !fresh) { fresh = true; pass = await takePass(form); continue; } if (r.error.code) break;
    }
    untrap(form); throw r.error.code ? { ...r.error, status: r.status } : { code: '', message: 'not sent' };
  }

  /* One number per basket, kept in this browser until the database has answered. If the answer is lost, the same number goes again, so one basket can never become two orders */
  async function placeOrder(o) {
    const again = keep.get('order'), tries = [0, 900, 2500]; let request = again || uuid(), anew = false; keep.set('order', request); const lines = o.lines.map(l => ({ id: S.harvests[l.lot]?._id, kg: l.kg, pay: l.pay }));
    const gone = lines.findIndex(l => !l.id); if (gone >= 0) return { ok: false, why: 'gone', lot: o.lines[gone].lot };
    let pass = '', fresh = false; if (checked()) try { pass = await takePass('order'); } catch (e) { return { ok: false, why: 'noReply' }; }
    for (const wait of tries) {
      if (wait) await pause(wait); const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 15000); let r;
      try { r = await ORDER({ ...o, lines }, request, pass, ctl.signal); } catch (e) { r = { error: { message: String(e), code: '' } }; } clearTimeout(t);
      const e = r.error; if (!e) { const d = ORDERED(one(r.data)); keep.set('order', null); later();
        if (again && !anew && ['cancelled', 'not accepted', 'not confirmed in time'].includes(d.state)) { anew = true; request = uuid(); keep.set('order', request); try { pass = await takePass('order'); } catch (x) { return { ok: false, why: 'noReply' }; } tries.push(0, 900, 2500); continue; }      // that number belongs to an order that is over, so this basket gets a new one
        return { ok: true, ...d, earlier: !!again && Math.abs(d.total - o.total) > .005 }; }
      if (!e.code || r.status >= 502 || /^(PGRST0|08|40|53|57)/.test(e.code)) continue;                    // no clear answer: ask again with the same number
      if (e.code === 'TOKEN' && !fresh) { fresh = true; try { pass = await takePass('order'); } catch (x) { return { ok: false, why: 'noReply' }; } continue; }                  // too old, for example: one new pass, then again
      if (['CHECK', 'TOKEN'].includes(e.code)) { untrap('order'); return { ok: false, why: 'check' }; }     // nothing was placed; the number is kept, because an earlier tap may have been
      if (e.code === 'BUSY') return { ok: false, why: 'busy' };
      keep.set('order', null); let d = {}; try { d = JSON.parse(e.details || '{}') || {}; } catch (x) { /* no details */ }
      const lot = (o.lines.find(l => S.harvests[l.lot]?._id === d.harvest_id) || {}).lot; await load(/^(stall only|orders closed|not open)/.test(e.message));
      if (/^only .* left/.test(e.message)) return { ok: false, why: 'left', lot, left: +d.left || 0 }; if (/^not available/.test(e.message)) return { ok: false, why: 'gone', lot };
      if (/^price changed/.test(e.message)) return { ok: false, why: 'price' };
      return { ok: false, most: +d.limit || 0, why: /^not open$/.test(e.message) ? 'shut' : /^stall only/.test(e.message) ? 'pick' : /^too many kg/.test(e.message) && d.limit ? 'kg' : /^orders closed|^that day/.test(e.message) ? 'closed' : /^too many/.test(e.message) ? 'many' : 'refused' };
    }
    return { ok: false, why: 'noReply' };
  }

  async function whoAmI() {
    const { data, error } = await sb.auth.getSession(); if (error && !(error.status >= 400 && error.status < 500)) throw error; if (!data.session) { staff = null; return false; }
    const m = await myRole(data.session.user.id); if (m && m.active && (!m.village_id || m.village_id === V.slug)) staff = { role: m.role, name: m.name }; else staff = null; return !!staff;
  }
  async function signIn(email, password) {
    await ready; const { error } = await sb.auth.signInWithPassword({ email, password }); if (error) return error.status === 400 ? 'That email or password is not right.' : 'Could not sign in. Check your internet and try again.';
    try { if (!await whoAmI()) { await sb.auth.signOut({ scope: 'local' }); return 'This login is not on the village team yet. The owner can add it.'; } } catch (e) { return 'Could not sign in. Check your internet and try again.'; }
    note = ''; lastSeen = ''; await load(true); tell(); return '';
  }
  async function signOut() { staff = null; note = ''; if (sb) await sb.auth.signOut({ scope: 'local' }); lastSeen = ''; turn++; const r = { ...raw }; Object.keys(DESK).forEach(k => delete r[k]); show(r); tell(); await load(true); }

  async function photo(blob, item) { closed(); const path = `${V.slug}/${item}-${Date.now().toString(36)}.jpg`, b = sb.storage.from(C.photos); const { error } = await b.upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000' }); if (error) throw error; return b.getPublicUrl(path).data.publicUrl; }

  const secret = /^sb_secret_/.test(C.key) || (() => { try { return JSON.parse(atob(C.key.split('.')[1])).role === 'service_role'; } catch (e) { return false; } })();
  if (!secret && !window.supabase) lib = new Promise((r, x) => { const s = document.createElement('script'); s.src = (window.AT || '') + 'js/vendor/supabase.js' + (window.BUILD || ''); s.onload = r; s.onerror = x; document.head.append(s); });      // starts early, beside the other files
  if (lib) lib.catch(() => {});
  /* the shop as this browser last saw it, so a returning customer sees the stall at once. Every order is still checked against the live stock */
  const warm = () => { const r = keep.get('shop'); if (!r || !one(r.village) || !r.shop) return false; try { show(r); lastSeen = ''; return true; } catch (e) { return false; } };

  async function start() {
    if (secret) { note = 'A secret key is in js/config.js. Take it out and use the publishable key.'; mode = 'db'; return tell(); }
    if (C.stage !== 'team' && warm()) tell();
    try { await lib; } catch (e) { note = 'The shop could not be reached. Check your internet and open the page again.'; return tell(); }
    sb = window.supabase.createClient(C.url, C.key, { db: { schema: C.schema }, auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, flowType: 'implicit' } });       // no storageKey: the library's own name for it is shared with the CRM, the separate desk, stall sales and receipts on this address, so one sign-in serves all
    try { await whoAmI(); } catch (e) { unsure = true; }                      // no line just now: load() asks again before it shows anything
    await load(true);
    setInterval(() => { if (document.visibilityState === 'visible' && !busy) load(false); }, C.refreshSeconds * 1000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - last > 15000) { unsure = true; load(true); } });       // somebody may have signed in or out on another of the team's pages meanwhile
  }

  return { live: true, start, ready, checkReady, orderState, set, patch, del, placeOrder, signUp, bookRice, markPaid, signIn, signOut, photo, uuid, look: () => load(true),
    photoBase: C.url + '/storage/v1/object/public/' + C.photos + '/', who: id => who[id], tryNow: async f => { try { await f(); note = ''; return true; } catch (e) { note = why(e); return false; } },
    get staff() { return staff; }, get listing() { return C.listing !== false; }, get skew() { return skew; }, get mode() { return mode; }, get note() { return note; } };
};
