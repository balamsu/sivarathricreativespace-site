/* All shop data goes through STORE. In 'practice' and 'whatsapp' mode it is kept in this browser;
   in 'server' mode js/server.js replaces the functions marked (server). Pages never touch storage directly. */
window.STORE = (() => {
  const S = window.SHOP, clone = x => JSON.parse(JSON.stringify(x));
  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const mem = {}, write = (k, v) => { mem[k] = v; try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
  const fail = m => { throw new Error(m); };

  /* what this customer keeps on this device, in every mode */
  const me = { cart: read('star-cart', {}), wish: read('star-wish', []), seen: read('star-seen', []), pin: read('star-pin', ''), addresses: read('star-addresses', []), mine: read('star-mine', []), looked: read('star-looked', []) };
  if (!me.cart || typeof me.cart !== 'object' || Array.isArray(me.cart)) me.cart = {};
  for (const k of ['wish', 'seen', 'addresses', 'mine', 'looked']) if (!Array.isArray(me[k])) me[k] = [];
  if (typeof me.pin !== 'string') me.pin = '';
  const keep = k => write('star-' + k, me[k]);

  /* the shop's data */
  const db = { products: clone(window.PRODUCTS), settings: clone(S.settings), areas: clone(S.areas), orders: [], reviews: [], enquiries: [], customers: [], species: [] };
  const STAGES = [['placed', 'Order placed'], ['confirmed', 'Confirmed'], ['packed', 'Packed'], ['sent', 'On the way'], ['done', 'Delivered']];
  const samples = () => {
    const day = 864e5, t = Date.now(), mk = (ref, ago, stage, lines, town, pin, how = 'deliver') => { const L = lines.map(([id, n]) => { const p = window.PRODUCTS.find(x => x.id === id); return { id, name: p.name, price: p.price, n }; }), at = t - ago * day, ix = STAGES.findIndex(s => s[0] === stage);
      return { ref, at, lines: L, items: L.reduce((a, l) => a + l.price * l.n, 0), delivery: null, how, name: 'Sample customer', phone: '9000000001', line: how === 'deliver' ? '1-1 Sample Street' : '', town, pin, note: '', pay: 'shop', paid: stage === 'done', stage, events: STAGES.slice(0, ix + 1).map((s, i) => ({ stage: s[0], at: at + i * 3e7 })), shopnote: '', sample: true }; };
    return [mk('SAMPLE-3', .1, 'placed', [['c20', 1]], 'Kavali', '524201'), mk('SAMPLE-2', 1.2, 'confirmed', [['i30', 1], ['c12', 1]], 'Ongole', '523001'), mk('SAMPLE-1', 6, 'done', [['c15', 2]], '', '', 'collect')];
  };
  const asks = () => [{ id: 1, at: Date.now() - 2e7, topic: 'Outdoor ponds', name: 'Sample customer', phone: '9000000001', place: 'Gudur', size: '10 x 6 x 3 feet', note: '', answered: false, sample: true }];
  const KEY = 'star-shop-2', practice = S.mode === 'practice';
  const persist = () => { if (practice) { if (!write(KEY, db)) fail('This browser has no room left to save that. Use fewer or smaller photos.'); } else write('star-orders', db.orders); };
  const newRef = () => { const d = new Date(), a = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; return `SA${String(d.getDate()).padStart(2, '0')}${String(d.getMonth() + 1).padStart(2, '0')}-${Array.from(crypto.getRandomValues(new Uint8Array(6)), b => a[b % a.length]).join('')}`; };
  const area = pin => db.areas.filter(a => String(pin || '').startsWith(a.prefix)).sort((a, b) => b.prefix.length - a.prefix.length)[0];
  const deliveryFor = (items, how, pin) => { if (how === 'collect') return 0; const c = area(pin)?.charge ?? null; return c === null ? null : db.settings.freeOver > 0 && items >= db.settings.freeOver ? 0 : c; };
  const kindOf = id => db.species.find(s => s.id === id);
  const refuse = (p, l) => { if (l.price !== p.price) fail(`The price of ${p.name} is now ₹${p.price}. Check your cart again.`); };
  const get = id => db.products.find(p => p.id === id);
  const order = ref => db.orders.find(o => o.ref === ref) || fail('That order was not found.');
  const restock = o => { for (const l of o.lines) { const p = get(l.id); if (p && p.stock !== null) p.stock += l.n; } };

  /* fish */
  const fishName = (s, v, n) => s.name + (v ? ', ' + v : '') + (n === 1 ? '' : n === 2 ? ' (pair)' : ` (group of ${n})`);
  const guard = p => { const s = kindOf(p.species); p.name = fishName(s, p.variant, p.pack); if (p.hidden) return; if (s.locked) fail(`${s.name} is locked, so it cannot be sold here.`); if (s.caution && !s.checked) fail(`Open ${s.name} and tick that you have checked it first.`); if (p.stock === null) fail(`Enter how many you have of ${p.name}, then switch it on.`); };
  const newFish = (s, pack = 1) => { const p = { id: 'f' + s.id.slice(0, 18) + (Date.now() + db.products.length).toString(36), cat: 'fish', species: s.id, variant: '', pack, size: 0, unit: '', price: 0, was: null, stock: null, box: [], about: '', specs: [], photos: [], pickup: true, hidden: true }; db.products.push(p); return p; };

  const api = {
    me, keep, db, STAGES, get, kindOf, area, deliveryFor, mode: S.mode, account: read('star-practice-account', null), staff: null,
    live: () => db.products.filter(p => !p.hidden),
    async load() { // (server)
      if (practice) { const d = read(KEY, null); if (d && Array.isArray(d.products) && Array.isArray(d.orders)) Object.assign(db, d, { settings: { ...clone(S.settings), ...d.settings } }); else { db.orders = samples(); db.enquiries = asks(); write(KEY, db); }
        if (!db.species?.length) { db.species = clone(window.FISH || []); if (!db.settings.cats.some(c => c.id === 'fish')) db.settings.cats.push({ id: 'fish', name: 'Fish' }); write(KEY, db); } }
      else db.orders = read('star-orders', []);
    },
    async place({ lines, how, name, phone, line, town, pin, note, pay, paid }) { // (server)
      const L = lines.map(({ id, n, price }) => { const p = get(id); if (!p || p.hidden) fail('One of the products is no longer sold. Check your cart.'); refuse(p, { price }); if (p.stock !== null && p.stock < n) fail(p.stock ? `Only ${p.stock} left of ${p.name}. Change the quantity in your cart.` : `${p.name} is out of stock.`); return { id, name: p.name, price: p.price, n }; });
      const items = L.reduce((a, l) => a + l.price * l.n, 0), at = Date.now();
      if (how === 'deliver' && !area(pin)) fail('The shop does not deliver to that PIN code.');
      for (const l of L) if (how === 'deliver' && get(l.id).pickup) fail(`${l.name} is pick-up only. Choose to collect the order from the shop, or take it out of your cart.`);
      for (const l of L) { const p = get(l.id); if (p.stock !== null) p.stock -= l.n; }
      const o = { ref: newRef(), at, lines: L, items, delivery: deliveryFor(items, how, pin), how, name, phone, line, town, pin, note, pay, paid: !!paid, stage: 'placed', events: [{ stage: 'placed', at }], shopnote: '' };
      db.orders.unshift(o); persist(); me.mine.unshift({ ref: o.ref, phone }); keep('mine'); return o;
    },
    async mine() { return me.mine.map(m => db.orders.find(o => o.ref === m.ref)).filter(Boolean); }, // (server)
    async find(ref, phone) { // (server)
      const o = db.orders.find(x => x.ref === ref.trim().toUpperCase() && x.phone === phone); if (!o) fail('No order matches that number and mobile number.');
      if (!me.mine.some(m => m.ref === o.ref)) { me.mine.unshift({ ref: o.ref, phone }); keep('mine'); } return o; },
    async cancel(ref) { const o = order(ref); if (o.stage !== 'placed') fail('The shop has already confirmed this order. Message the shop to change it.'); o.stage = 'cancelled'; o.events.push({ stage: 'cancelled', at: Date.now() }); restock(o); persist(); return o; }, // (server)
    async review(ref, id, stars, text) { // (server)
      const o = order(ref); if (o.stage !== 'done' || !o.lines.some(l => l.id === id)) fail('You can review a product once it has been delivered.'); if (db.reviews.some(r => r.ref === ref && r.id === id)) fail('You have already reviewed this.');
      db.reviews.unshift({ key: ref + '/' + id, ref, id, stars, text, name: o.name.split(' ')[0], at: Date.now(), shown: false }); persist(); },
    async enquire(q) { if (!practice) return; db.enquiries.unshift({ id: Date.now(), at: Date.now(), place: '', size: '', note: '', answered: false, ...q }); persist(); }, // (server)
    /* fish: the same rules as backend/4-fish.sql */
    async saveFish(id, rows, checked) { // (server)
      const s = kindOf(id) || fail('That fish was not found.'), keepAll = clone(db.products), was = s.checked; if (s.caution && !s.locked) s.checked = !!checked;
      try { for (const r of rows) { const p = r.id ? get(r.id) : newFish(s); Object.assign(p, { variant: r.variant.trim(), pack: r.pack, price: r.price, stock: r.stock, pickup: r.pickup, hidden: !r.show }); guard(p); } const own = db.products.filter(p => p.species === id).map(p => p.variant.toLowerCase() + '/' + p.pack); if (new Set(own).size < own.length) fail('Two lines are the same. Give each one its own size or colour.'); }
      catch (e) { db.products = keepAll; s.checked = was; throw e; } persist(); },
    async bulkFish(ids, ch) { // (server)
      let done = 0; const skipped = [];
      for (const s of db.species.filter(x => ids.includes(x.id))) { const own = db.products.filter(p => p.species === s.id), priced = ch.price != null || ch.stock != null, before = clone(own); let made = null;
        try { if (s.locked) fail(`${s.name} is locked, so it cannot be sold here.`); let to = own; if (priced) { let p = own.find(x => !x.variant && x.pack === ch.pack); if (!p && ch.price == null) fail(`${s.name} has no price yet.`); if (!p) made = p = newFish(s, ch.pack); if (ch.price != null) p.price = ch.price; if (ch.stock != null) p.stock = ch.stock; to = [p]; } else if (!own.length) fail(`${s.name} has no price yet.`);
          for (const p of to) { if (ch.pickup != null) p.pickup = ch.pickup; if (ch.show != null) p.hidden = !ch.show; guard(p); } done++; }
        catch (e) { if (made) db.products = db.products.filter(p => p !== made); own.forEach((p, i) => Object.assign(p, before[i])); skipped.push(e.message); } }
      persist(); return { done, skipped }; },
    async saveSpecies(x) { // (server)
      const same = (a, b) => a && a.toLowerCase() === b.toLowerCase(), { id, ...facts } = x; let s = id && kindOf(id);
      if (!id) { if (db.species.some(y => y.locked && (same(y.latin, x.latin) || same(y.name, x.name)))) fail('That fish is on the list already, and it is locked.'); if (db.species.some(y => same(y.name, x.name))) fail('That fish is on the list already. Search for it.'); s = { id: 'x' + Date.now().toString(36), caution: '', locked: false, checked: false, source: 'Added by the shop', forms: [], custom: true }; db.species.push(s); }
      Object.assign(s, facts); for (const p of db.products) if (p.species === s.id) guard(p); persist(); return s.id; },
    /* customer account. In practice any email works and the code is 123456 */
    async sendCode() {}, async verify(email, code) { if (code !== '123456') fail('That code is not right.'); api.account = { email }; write('star-practice-account', api.account); }, async signOut() { api.account = null; write('star-practice-account', null); }, async pushAddress() {}, async dropAddress() {}, // (server)
    /* staff */
    async staffIn() { api.staff = { email: 'Practice staff' }; }, async staffOut() { api.staff = null; }, // (server)
    async adminLoad() { const by = new Map(); for (const o of db.orders) { const c = by.get(o.phone) || { name: o.name, phone: o.phone, orders: 0, spent: 0, last: 0, sample: o.sample }; c.orders++; if (o.stage !== 'cancelled') c.spent += o.items; c.last = Math.max(c.last, o.at); by.set(o.phone, c); } db.customers = [...by.values()].sort((a, b) => b.last - a.last); }, // (server)
    async sales(days) { // (server)
      const key = t => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(t)), list = Array.from({ length: days }, (_, i) => key(Date.now() - (days - 1 - i) * 864e5)), o = db.orders.filter(x => x.stage !== 'cancelled' && list.includes(key(x.at))), top = {};
      for (const l of o.flatMap(x => x.lines)) { const t = top[l.name] ||= { name: l.name, n: 0, sales: 0 }; t.n += l.n; t.sales += l.n * l.price; }
      return { orders: o.length, sales: o.reduce((a, x) => a + x.items, 0), days: list.map(d => ({ day: d, sales: o.filter(x => key(x.at) === d).reduce((a, x) => a + x.items, 0) })), top: Object.values(top).sort((a, b) => b.sales - a.sales).slice(0, 5) }; },
    async saveCat(c) { const i = db.settings.cats.findIndex(x => x.id === c.id); if (i < 0) db.settings.cats.push(c); else db.settings.cats[i] = c; persist(); }, // (server)
    async saveArea(a) { db.areas = [...db.areas.filter(x => x.prefix !== a.prefix), a].sort((x, y) => x.prefix < y.prefix ? -1 : 1); persist(); }, async dropArea(p) { db.areas = db.areas.filter(x => x.prefix !== p); persist(); }, // (server)
    async answer(id, answered) { db.enquiries.find(e => e.id === id).answered = answered; persist(); }, // (server)
    async saveProduct(p) { const i = db.products.findIndex(x => x.id === p.id), old = clone(db.products); if (i < 0) db.products.push(p); else db.products[i] = p; try { persist(); } catch (e) { db.products = old; throw e; } }, // (server)
    async saveOrder(ref, ch) { // (server)
      const o = order(ref); if (ch.stage && ch.stage !== o.stage) { if (o.stage === 'cancelled') fail('This order was cancelled.'); if (ch.stage === 'cancelled') { if (o.stage === 'done') fail('A delivered order cannot be cancelled.'); restock(o); } o.events.push({ stage: ch.stage, at: Date.now() }); } Object.assign(o, ch); persist(); },
    async showReview(key, shown) { db.reviews.find(r => r.key === key).shown = shown; persist(); }, // (server)
    async saveSettings(s) { Object.assign(db.settings, s); persist(); }, // (server)
    async photo(file) { return shrink(file, 'dataurl'); }, // (server)
    reset() { try { localStorage.removeItem(KEY); } catch { /* nothing saved */ } db.products = clone(window.PRODUCTS); db.settings = clone(S.settings); db.areas = clone(S.areas); db.orders = samples(); db.enquiries = asks(); db.reviews = []; persist(); },
    shrink
  };
  /* photos are made smaller before saving, which also drops the location a phone writes into them */
  async function shrink(file, as) {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) fail('Choose a JPG, PNG or WebP photo.');
    const url = URL.createObjectURL(file);
    try { const img = await new Promise((r, j) => { const x = new Image(); x.onload = () => r(x); x.onerror = () => j(new Error('That photo could not be opened.')); x.src = url; });
      const k = Math.min(1, 900 / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      return as === 'dataurl' ? c.toDataURL('image/jpeg', .72) : await new Promise(r => c.toBlob(r, 'image/jpeg', .8));
    } finally { URL.revokeObjectURL(url); }
  }
  return api;
})();
