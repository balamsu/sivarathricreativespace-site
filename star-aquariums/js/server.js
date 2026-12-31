/* Used only when SHOP.mode is 'server'. Talks to the shop's own Supabase project and replaces STORE's saving functions.
   Every price, total, stock count and permission is decided in the database (backend/1-tables-and-rules.sql), not here. */
if (window.SHOP.mode === 'server') {
  const ST = window.STORE, { url, key } = window.SHOP.server, db = ST.db, me = ST.me;
  const staffPage = !!window.ADMIN_ONLY, SK = staffPage ? 'star-staff' : 'star-account';
  const box = staffPage ? () => sessionStorage : () => localStorage; // staff are signed out when the tab closes
  let ses = null; try { ses = JSON.parse(box().getItem(SK)); } catch { /* signed out */ }
  const hold = s => { ses = s && { access: s.access_token, refresh: s.refresh_token, until: Date.now() + (s.expires_in - 60) * 1000, email: s.user?.email || ses?.email || '' }; try { if (ses) box().setItem(SK, JSON.stringify(ses)); else box().removeItem(SK); } catch { /* this visit only */ } who(); };
  const who = () => { const u = ses ? { email: ses.email } : null; if (staffPage) ST.staff = u; else ST.account = u; };
  const raw = async (path, o = {}) => { let r; try { r = await fetch(url + path, { method: o.method || (o.body ? 'POST' : 'GET'), headers: { apikey: key, ...(o.anon || !ses ? {} : { Authorization: `Bearer ${ses.access}` }), ...(o.file ? { 'Content-Type': o.file.type } : { 'Content-Type': 'application/json' }), ...o.headers }, body: o.file || (o.body ? JSON.stringify(o.body) : undefined) }); } catch { throw new Error('No connection to the shop. Check your internet and try again.'); }
    const t = await r.text(); let j = null; try { j = t ? JSON.parse(t) : null; } catch { /* not json */ }
    if (!r.ok) { const e = new Error(j?.message || j?.msg || j?.error_description || 'The shop could not do that just now. Try again.'); e.status = r.status; throw e; } return j; };
  const call = async (path, o) => { if (ses && Date.now() > ses.until) { try { hold(await raw('/auth/v1/token?grant_type=refresh_token', { body: { refresh_token: ses.refresh }, anon: true })); } catch (e) { if (e.status) { hold(null); if (staffPage) throw new Error('Your sign-in ended. Sign in again.'); } else throw e; } } return raw(path, o); };
  const rpc = (f, a = {}) => call('/rest/v1/rpc/' + f, { body: a }), row = (p, o) => call('/rest/v1/' + p, o), up = { Prefer: 'resolution=merge-duplicates,return=minimal' };
  const ms = t => new Date(t).getTime(), seen = o => { for (const id of o?.reviewed || []) if (!db.reviews.some(r => r.ref === o.ref && r.id === id)) db.reviews.push({ ref: o.ref, id, shown: false }); return o; };
  const NOPE = 'No order matches that number and mobile number.';

  Object.assign(ST, {
    async load() {
      const [cats, prods, areas, set, rev, sp] = await Promise.all([row('categories?select=id,name&order=sort,name'), row('products?select=id,cat:category_id,name,size,unit,price,was,stock,about,box,specs,photos,hidden,species:species_id,variant,pack,pickup:pickup_only&order=sort,id'), row('delivery_areas?select=prefix,name,charge&order=prefix'), row('settings?select=data&id=eq.1'), row(`reviews?select=id,pid:product_id,stars,body,name,at,shown&order=id.desc${staffPage ? '' : '&shown=is.true'}`), row('species?select=id,kind,name,other,latin,size:size_cm,water,lo:temp_lo,hi:temp_hi,tank:tank_l,mates,note,caution,locked,checked,source,art,forms,photos,custom&order=sort,id')]);
      const n = v => v === null ? null : Number(v); db.species = sp.map(s => ({ ...s, size: n(s.size), lo: n(s.lo), hi: n(s.hi) }));
      db.products = prods.map(p => ({ ...p, size: Number(p.size) })); db.areas = areas; db.settings = { ...db.settings, ...(set[0]?.data || {}), cats };
      db.reviews = rev.map(r => ({ key: r.id, id: r.pid, stars: r.stars, text: r.body, name: r.name, at: ms(r.at), shown: r.shown }));
      who(); if (ses && !staffPage) await ST.pullAddresses().catch(() => {});
    },
    async place(o) { try { const r = await rpc('place_order', { p: o }); me.mine.unshift({ ref: r.ref, phone: r.phone }); ST.keep('mine'); return r; } catch (e) { if (e.status === 400) await ST.load().catch(() => {}); throw e; } },
    async mine() { const own = ses ? await rpc('my_orders') : [], rest = await Promise.all(me.mine.filter(m => !own.some(o => o.ref === m.ref)).slice(0, 15).map(m => rpc('track_order', { p_ref: m.ref, p_phone: m.phone }))); return [...own, ...rest.filter(Boolean)].map(seen).sort((a, b) => b.at - a.at); },
    async find(ref, phone) { const o = await rpc('track_order', { p_ref: ref, p_phone: phone }); if (!o) throw new Error(NOPE); if (!me.mine.some(m => m.ref === o.ref)) { me.mine.unshift({ ref: o.ref, phone }); ST.keep('mine'); } return seen(o); },
    phoneOf: ref => me.mine.find(m => m.ref === ref)?.phone || '',
    async cancel(ref) { const o = await rpc('cancel_order', { p_ref: ref, p_phone: ST.phoneOf(ref) }); if (!o) throw new Error(NOPE); await ST.load().catch(() => {}); return o; },
    async review(ref, id, stars, text) { if (!await rpc('add_review', { p_ref: ref, p_phone: ST.phoneOf(ref), p_product: id, p_stars: stars, p_text: text })) throw new Error(NOPE); },
    async enquire(q) { await rpc('send_enquiry', { p: q }); },
    /* customer account: a code by email, no password */
    async sendCode(email) { await raw('/auth/v1/otp', { body: { email, create_user: true }, anon: true }); },
    async verify(email, code) { hold(await raw('/auth/v1/verify', { body: { type: 'email', email, token: code }, anon: true })); await ST.pullAddresses(); },
    async signOut() { if (ses) await raw('/auth/v1/logout', { method: 'POST' }).catch(() => {}); hold(null); if (!staffPage) { me.addresses = []; me.mine = []; ST.keep('addresses'); ST.keep('mine'); } },
    async pullAddresses() { const far = (await row('addresses?select=id,data')).map(r => ({ ...r.data, id: r.id })); for (const a of me.addresses) if (!far.some(x => x.id === a.id)) { await ST.pushAddress(a); far.push(a); } me.addresses = far; ST.keep('addresses'); },
    async pushAddress({ id, ...data }) { if (ses) await row('addresses?on_conflict=user_id,id', { body: { id, data }, headers: up }); },
    async dropAddress(id) { if (ses) await row('addresses?id=eq.' + encodeURIComponent(id), { method: 'DELETE' }); },
    /* staff */
    async staffIn(email, password) { hold(await raw('/auth/v1/token?grant_type=password', { body: { email, password }, anon: true })); if (!await rpc('is_staff')) { await ST.signOut(); throw new Error('That account is not shop staff.'); } },
    async adminLoad() { const [o, c, q] = await Promise.all([rpc('admin_orders'), rpc('admin_customers'), row('enquiries?select=*&order=id.desc&limit=300')]); await ST.load(); db.orders = o; db.customers = c; db.enquiries = q.map(e => ({ ...e, at: ms(e.at) })); },
    async sales(days) { return rpc('admin_sales', { p_days: days }); },
    async saveProduct(p, was) { await rpc('admin_save_product', { p, p_stock_was: was }); await ST.adminLoad(); },
    async saveFish(id, rows, checked) { await rpc('admin_save_fish', { p_species: id, p_rows: rows, p_checked: !!checked }); await ST.adminLoad(); },
    async bulkFish(ids, p) { const r = await rpc('admin_bulk_fish', { p_ids: ids, p }); await ST.adminLoad(); return r; },
    async saveSpecies(p) { const id = await rpc('admin_save_species', { p }); await ST.adminLoad(); return id; },
    async saveCat(c) { await row('categories?on_conflict=id', { body: c, headers: up }); db.settings.cats = [...db.settings.cats.filter(x => x.id !== c.id), c]; },
    async saveOrder(ref, ch) { const o = await rpc('admin_set_order', { p_ref: ref, p: ch }), i = db.orders.findIndex(x => x.ref === ref); db.orders[i] = o; if (ch.stage === 'cancelled') await ST.load(); },
    async saveArea(a) { await row('delivery_areas?on_conflict=prefix', { body: a, headers: up }); await ST.load(); }, async dropArea(prefix) { await row('delivery_areas?prefix=eq.' + encodeURIComponent(prefix), { method: 'DELETE' }); await ST.load(); },
    async showReview(k, shown) { await row('reviews?id=eq.' + k, { method: 'PATCH', body: { shown } }); await ST.load(); },
    async answer(id, answered) { await row('enquiries?id=eq.' + id, { method: 'PATCH', body: { answered } }); db.enquiries.find(e => e.id === id).answered = answered; },
    async saveSettings(s) { const { cats, ...data } = { ...db.settings, ...s }; await row('settings?id=eq.1', { method: 'PATCH', body: { data } }); Object.assign(db.settings, s); },
    async photo(file) { const b = await ST.shrink(file, 'blob'), n = `${Date.now().toString(36)}-${crypto.getRandomValues(new Uint32Array(1))[0].toString(36)}.jpg`; await call('/storage/v1/object/photos/' + n, { file: b }); return `${url}/storage/v1/object/public/photos/${n}`; }
  });
  who();
}
