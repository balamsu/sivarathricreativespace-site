/* The public pages: shop, basket, farmers, first farm, how it works, sell, contact. desk.js and call.js add the other two. */
window.APP = (() => {
  const V = window.VILLAGE, ST = window.STORE, W = window.WORDS, CROP = window.CROP, ART = window.ART, S = ST.S;
  const $ = i => document.getElementById(i), esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const mem = { get(k, d) { try { return JSON.parse(localStorage.getItem('ui-' + V.slug + '-' + k)) ?? d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('ui-' + V.slug + '-' + k, JSON.stringify(v)); } catch (e) { /* not kept */ } } };
  const ui = { said: {}, phone: '', lang: mem.get('lang', 'en'), buyer: mem.get('buyer', 'home'), kind: 'all', bright: mem.get('bright', false), basket: mem.get('basket', {}), mine: mem.get('mine', []), msg: {}, open: null, drop: 'stall', vals: {}, busy: false };
  const views = { village: () => VILLAGE_PAGE.html(ui.lang) }, acts = {}, after = {};

  const tr = (k, x = {}) => (W[k] ? W[k][ui.lang === 'te' ? 1 : 0] : k).replace(/\{(\w+)\}/g, (_, n) => x[n] ?? '');
  const te = () => ui.lang === 'te', nm = o => (te() && o.nameTe) || o.name, cn = id => te() ? CROP[id].te : CROP[id].en;
  const set = () => ({ ...V.settings, ...V.times, ...(S.settings.main || {}) }), times = () => { const s = set(); return Object.fromEntries(Object.keys(V.times).map(k => [k, s[k]])); };
  const hidden = () => ST.live && !set().showSplit;                // the village does not show how a price is made up
  const clock = t => { const h = +t.slice(0, 2), m = t.slice(3); return (h % 12 || 12) + (m === '00' ? '' : ':' + m) + (h < 12 ? ' AM' : ' PM'); };
  const rs = n => '₹' + (Math.round(n * 100) / 100).toLocaleString('en-IN'), num = n => (Math.round(n * 100) / 100).toLocaleString('en-IN');
  const unit = id => CROP[id].unit || 'kgs', per = id => tr({ L: 'perL', dozen: 'perDozen', piece: 'perPiece', bunch: 'perBunch' }[CROP[id].unit] || 'perKg'), weigh = (id, q) => q * (CROP[id]?.wt || 1);

  /* days run on village time, whatever clock the visitor has */
  const now = () => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: V.timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(Date.now() + (ST.skew || 0))).map(x => [x.type, x.value])); return { day: `${p.year}-${p.month}-${p.day}`, time: `${p.hour === '24' ? '00' : p.hour}:${p.minute}` }; };
  const plus = (d, n) => { const [y, m, x] = d.split('-').map(Number), t = new Date(Date.UTC(y, m - 1, x + n)); return t.toISOString().slice(0, 10); };
  const saleDay = () => { const n = now(); return plus(n.day, n.time < times().cutoff ? 1 : 2); };
  const dayName = d => { const [y, m, x] = d.split('-').map(Number); return new Intl.DateTimeFormat(te() ? 'te-IN' : 'en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, x))); };
  const rows = (c, day) => Object.entries(S[c]).map(([id, r]) => ({ id, ...r })).filter(r => !day || r.date === day || r.date === 'sample');
  const state = id => ({ ...V.settings.state, ...set().state })[id] || 'on';
  const lots = day => rows('harvests', day).filter(h => CROP[h.crop] && !['rejected', 'off'].includes(h.status) && !CROP[h.crop].advance && (h.price > 0 || h.pay > 0) && state(h.crop) === 'on');
  const free = h => Math.max(0, Math.round((h.kg - (h.sold || 0)) * 100) / 100), farmer = id => S.farmers[id] || (ST.live && ST.who(id)) || (id === 'stall' && { name: V.name + ' stall', nameTe: V.nameTe + ' స్టాల్' }) || { name: 'Farmer', nameTe: 'రైతు' };

  const say = (where, text, bad) => { ui.msg[where] = text ? { text, bad } : null; paint(); };
  const note = w => ui.msg[w] ? `<p class="msg ${ui.msg[w].bad ? 'bad' : ''}" role="status">${esc(ui.msg[w].text)}</p>` : '';
  const field = (id, label, attr = '', hint = '') => `<label class="f" for="${id}"><span>${label}</span><input id="${id}" ${attr}>${hint ? `<small>${hint}</small>` : ''}</label>`;
  const trap = form => `<div class="nn" aria-hidden="true"><label>Leave this empty<input data-trap="${form}" name="more" tabindex="-1" autocomplete="off"></label></div>`;       // people never see it; a script that fills in every field gives itself away
  const val = i => ($(i)?.value ?? ui.vals[i] ?? '').trim();
  const wipe = (...ids) => ids.forEach(i => { delete ui.vals[i]; const e = $(i); if (e) e.value = ''; });

  const untick = i => { delete ui.vals[i]; const e = $(i); if (e) e.checked = false; };

  const TINT = { brinjal: '#f6cfe6', beetroot: '#f6cfe6', onion: '#ffe39a', milk: '#8fb3ff', curd: '#ffd3b8', jasmine: '#a79bff', chrysanthemum: '#cfe8a8', coconut: '#cfe8a8', eggs: '#cfe8a8', rice: '#cfe8a8', radish: '#ff9db0', fish: '#ffe39a', chicken: '#ffe39a' }; CROPS.forEach(c => { TINT[c.id] ||= { veg: '#ffe39a', leaf: '#ffd3b8', fruit: '#cbe3f3', flower: '#d9c8ee' }[c.kind] || '#ffe39a'; });
  const splitBar = (p) => { const parts = [['toFarmer', p.farmer, 'a'], ['toRide', p.transport, 'b'], ['toVillage', p.platform, 'c']]; return `<div class="split">${parts.map(([k, v, c]) => `<div class="${c}" style="flex:${Math.max(v, .01)} 1 0"></div>`).join('')}</div><dl class="keys">${parts.map(([k, v, c]) => `<div><dt><i class="${c}"></i>${tr(k)}</dt><dd>${rs(v)}</dd></div>`).join('')}</dl>`; };
  const step = id => { const c = CROP[S.harvests[id]?.crop], whole = c && ['dozen', 'piece', 'bunch'].includes(c.unit); return ui.buyer === 'shop' ? (whole ? 10 : 5) : whole ? 1 : .5; };
  const stepper = h => { const q = ui.basket[h.id] || 0, f = free(h), x = cn(h.crop); return q ? `<div class="step"><button data-act="less" data-id="${esc(h.id)}" aria-label="${esc(tr('less', { x }))}">−</button><output>${num(q)} ${tr(unit(h.crop))}</output><button data-act="more" data-id="${esc(h.id)}" aria-label="${esc(tr('more', { x }))}" ${q >= f ? 'disabled' : ''}>+</button></div>` : f > 0 ? `<button class="add" data-act="more" data-id="${esc(h.id)}" aria-label="${esc(tr('add') + ' ' + x)}">${tr('add')}</button>` : `<span class="gone">${tr('gone')}</span>`; };
  /* what the owner adds or changes in My stall is laid over the starting list. Names are stripped of markup here, so every screen can print them. */
  const BASE = CROPS.map(c => ({ ...c })), plain = s => String(s || '').replace(/[<>&"'`]/g, '').trim().slice(0, 40);
  function syncItems() {
    const all = BASE.map(c => ({ ...c }));
    Object.entries(S.items).forEach(([id, x]) => { if (!/^[a-z0-9]+$/i.test(id)) return; const old = all.find(c => c.id === id), en = plain(x.en) || old?.en || 'Item', teName = plain(x.te) || old?.te || en;
      const it = { ...(old || { id, custom: true, words: [] }), en, te: teName, kind: AISLES.includes(x.kind) && x.kind !== 'rice' ? x.kind : old?.kind || 'veg', photo: /^(\/_blob\/[\w.-]+|data:image\/jpeg;base64,[A-Za-z0-9+/=]+)$/.test(x.photo || '') || (ST.live && String(x.photo).startsWith(ST.photoBase) && /^https?:[\w./:%-]+$/.test(x.photo)) ? x.photo : '' };
      if ('unit' in x) { delete it.unit; delete it.wt; if (['L', 'dozen', 'piece', 'bunch'].includes(x.unit)) { it.unit = x.unit; it.wt = x.wt || { L: 1, dozen: .7, piece: .6, bunch: .25 }[x.unit]; } }
      it.words = [...new Set([...it.words, ...(x.words || []), en.toLowerCase(), teName])]; if (old) all[all.indexOf(old)] = it; else all.push(it); });
    CROPS.splice(0, CROPS.length, ...all); Object.keys(CROP).forEach(k => delete CROP[k]); all.forEach(c => { CROP[c.id] = c; TINT[c.id] ||= '#ffe39a'; });
  }
  const picture = (c, full) => c.photo ? `<img class="crate photo ${full ? '' : 'dim'}" src="${c.photo}" alt="" loading="lazy">` : ART.spot(c.id, full);
  /* a fixed spot: filled when a farmer has the item, and still there, empty, when nobody does */
  const spot = (c, all) => {
    const here = all.filter(h => h.crop === c.id).sort((a, b) => (free(b) > 0) - (free(a) > 0) || a.price - b.price || (a.pay || 0) - (b.pay || 0)), h = here.find(x => ui.basket[x.id]) || here[0], st = state(c.id), full = !!h && free(h) > 0;
    const head = `<h3>${cn(c.id)}<span lang="${te() ? 'en' : 'te'}">${te() ? c.en : c.te}</span></h3>`, art = picture(c, full || c.advance);
    if (c.advance) return `<article class="spot"><a class="shelf" href="#first-farm" aria-label="${esc(cn(c.id))}">${art}</a>${head}<p class="who">${esc(nm(V.firstFarm))}</p><a class="add link" href="#first-farm">${tr('book')}</a></article>`;
    if (!h) return `<article class="spot none"><div class="shelf">${art}</div>${head}<p class="who">${tr(st === 'soon' ? 'soon' : 'notToday')}</p></article>`;
    return `<article class="spot"><button class="shelf" data-act="look" data-id="${esc(h.id)}" aria-label="${esc(cn(c.id) + ', ' + nm(farmer(h.farmerId)))}">${art}</button>${head}<p class="price"><b>${rs(ST.split(h, set()).pay)}</b> ${per(c.id)}</p><p class="who">${here.length > 1 ? tr('many', { n: here.length }) : esc(nm(farmer(h.farmerId)))}</p><p class="left">${tr('left', { k: num(here.reduce((a, x) => a + free(x), 0)), u: tr(unit(c.id)) })}</p>${stepper(h)}</article>`; };
  const match = (c, q) => { const n = q.toLowerCase().trim(); return !n || [c.en, c.te, ...c.words].some(w => w.toLowerCase().includes(n)); };
  const cart = () => Object.entries(ui.basket).map(([id, kg]) => S.harvests[id] && CROP[S.harvests[id].crop] ? { lot: id, h: { id, ...S.harvests[id] }, kg, p: ST.split(S.harvests[id], set()) } : null).filter(Boolean);
  const sum = c => Math.round(c.reduce((a, l) => a + l.kg * l.p.pay, 0) * 100) / 100;
  const T = () => { const t = times(); return { v: te() ? V.nameTe : V.name, h: te() ? V.hub.nameTe : V.hub.name, c: clock(t.cutoff), t: clock(t.saleFrom), a: clock(t.saleFrom), b: clock(t.saleTo), p: te() ? V.point.nameTe : V.point.name, k: V.hub.km }; };
  const hasSample = d => lots(d).some(h => h.sample);

  /* the owner opens and closes online orders on the desk. Closed = the opening time is not before the closing time, and then no hours are printed */
  const noOrders = () => ST.live && !((S.settings.main || {}).ordersOpen < set().cutoff);       // also while the shop's own hours have not arrived yet: nobody is invited too early
  const drops = () => set().drops === true, dropTo = () => drops() ? ui.drop : 'stall';                     // a drop at a shop is offered only while the owner has it switched on (shop_delivery in the database). Otherwise everybody collects at the stall

  views.home = () => {
    const d = saleDay(), all = lots(d), t = T(), q = (ui.vals['h-find'] || '').trim(), shown = CROPS.filter(c => state(c.id) !== 'hidden'), filled = c => c.advance || all.some(h => h.crop === c.id && free(h) > 0);
    const aisles = AISLES.map(k => [k, shown.filter(c => c.kind === k)]).filter(a => a[1].length), list = aisles.filter(([k]) => q || ui.kind === 'all' || ui.kind === k).map(([k, cs]) => [k, cs.filter(c => match(c, q) && (!ui.only || filled(c)))]).filter(a => a[1].length);
    return `<section class="hero"><div class="say"><h1>${esc(tr('title', t))}</h1><p class="lead">${esc(tr('sub', t))}</p><p>${esc(noOrders() ? tr('closedHome') : tr('lead', t))}</p><p class="go"><button class="big" data-act="toStock">${tr('see')}</button><a class="big two" href="#sell">${tr('iFarm')}</a></p></div>${ART.stall(esc(V.name))}</section>
    <section class="band market" id="stock"><div class="head"><div><h2>${esc(tr('forDay', { d: dayName(d) }))}</h2><p>${tr('spots', { a: shown.filter(filled).length, b: shown.length })}</p></div>
    <div class="pick" role="group">${['home', 'shop'].map(b => `<button data-act="buyer" data-v="${b}" aria-pressed="${ui.buyer === b}">${tr(b === 'home' ? 'home' : 'store')}</button>`).join('')}</div></div>
    ${hasSample(d) ? `<p class="sample">${tr('sampleNote')}</p>` : ''}
    <div class="finder glass"><label for="h-find">${tr('find')}</label><input id="h-find" type="search" data-live placeholder="${tr('findHint')}" autocomplete="off"><div class="scroll chips">${['all', ...aisles.map(a => a[0])].map(k => `<button data-act="kind" data-v="${k}" aria-pressed="${!q && ui.kind === k}">${tr(k)}</button>`).join('')}<button data-act="only" aria-pressed="${!!ui.only}">${tr('onlyIn')}</button></div></div>
    ${list.length ? list.map(([k, cs]) => `<section class="aisle glass" aria-label="${tr(k)}"><h2>${tr(k)}</h2><div class="spots">${cs.map(c => spot(c, all)).join('')}</div></section>`).join('') : `<p class="empty">${esc(q ? tr('notFound', { x: q }) : tr('empty', { c: clock(times().call) }))}</p>`}</section>`;
  };

  /* where an order stands, in the shop's words. Nothing is promised until the shop has confirmed it, so a state this page does not know reads as received */
  const ST_WORD = { confirmed: 'stYes', packed: 'stPacked', 'handed over': 'stDone', 'not accepted': 'stNo', 'not confirmed in time': 'stLate', cancelled: 'stOff' }, toldYet = o => !!ST_WORD[o.state];
  const byTime = x => { const d = /(Z|[+-]\d\d(:?\d\d)?)$/.test(x) ? new Date(x) : null, s = d && !isNaN(d) ? new Intl.DateTimeFormat('en-GB', { timeZone: V.timeZone, hour: '2-digit', minute: '2-digit', hour12: false }).format(d) : (String(x).match(/\b\d\d:\d\d/) || [''])[0]; return s ? clock(s) : ''; };
  const stateSay = (o, t) => { const by = o.by ? byTime(o.by) : ''; return tr(ST_WORD[o.state] || (by ? 'stWaitBy' : 'stWait'), { t: by, d: dayName(o.day), a: t.a, b: t.b }); };
  async function askState(phone) { const got = await Promise.all(ui.mine.slice(-6).map(async m => [m.no, await ST.orderState(m.no, phone)])); got.forEach(([no, s]) => { if (s) ui.said[no] = s; }); if (ui.done && ui.said[ui.done.no]) ui.done = { ...ui.done, by: undefined, ...ui.said[ui.done.no] }; return got.some(([, s]) => s); }
  setInterval(() => { if (ST.live && ui.phone && ui.done && !['stDone', 'stNo', 'stLate', 'stOff'].includes(ST_WORD[ui.done.state]) && document.visibilityState === 'visible') askState(ui.phone).then(ok => { if (ok) paint(); }).catch(() => {}); }, 45000);       // the page that placed it keeps looking while it is open

  views.basket = () => {
    const c = cart(), t = T(), done = ui.done;
    return `<section class="band"><h1>${tr('pageBasket')}</h1>${note('done')}${done ? `<div class="ticket"><h2>${esc(tr('placed', { n: done.no }))}</h2><p>${esc(stateSay(done, t))}</p>${toldYet(done) ? '' : `<p>${esc(tr('placedMore'))}</p>`}<p><b>${rs(done.total)}</b></p></div>` : ''}
    ${c.length ? `<div class="two top"><div><ul class="lines">${c.map(l => `<li><span class="mini" style="--t:${TINT[l.h.crop]}">${ART.produce(l.h.crop)}</span><span><b>${cn(l.h.crop)}</b><br>${esc(nm(farmer(l.h.farmerId)))}<br>${rs(l.p.pay)} ${per(l.h.crop)}</span>${stepper(l.h)}<b class="r">${rs(l.kg * l.p.pay)}</b></li>`).join('')}</ul><p class="sum">${tr('total')} <b>${rs(sum(c))}</b></p></div>
    ${noOrders() ? `<p class="glass pad">${tr('closedAll')}</p></div>` : `<form data-form="order" class="glass pad" novalidate>${trap('order')}${field('o-name', tr('name'), 'autocomplete="name" maxlength="60"')}${field('o-phone', tr('phone'), 'type="tel" inputmode="numeric" autocomplete="tel-national" maxlength="14"', tr('phoneHint'))}
    ${!drops() ? `<p>${esc(tr('dropStall', t))}</p>` : `<fieldset><legend>${tr('contact') && ''}</legend>${[['stall', tr('dropStall', t)], ['shop', tr('dropShop', t)]].map(([v, l]) => `<label class="radio"><input type="radio" name="drop" value="${v}" id="o-${v}" data-act="drop" ${ui.drop === v ? 'checked' : ''}><span>${esc(l)}</span></label>`).join('')}</fieldset>`}
    ${dropTo() === 'shop' ? field('o-where', tr('shopWhere'), 'maxlength="120"') : ''}<label class="radio"><input type="checkbox" id="o-wa"><span>${tr('waBuyer')}</span></label><p class="quiet">${tr('pay')}</p><button class="big" ${ui.busy ? 'disabled' : ''}>${tr('place')} · ${rs(sum(c))}</button>${note('order')}</form></div>`}` : done ? '' : `<p class="empty">${tr(noOrders() ? 'closedHome' : 'basketEmpty')}</p><p><a class="big" href="#home">${tr('see')}</a></p>`}
    ${ui.mine.length ? `<h2>${tr('mine')}</h2><ul class="plain">${ui.mine.slice(-6).reverse().map(m => `<li><b>${esc(m.no)}</b> · ${esc(dayName(m.day))} · ${rs(m.total)}${ui.said[m.no] ? `<br>${esc(stateSay({ ...m, ...ui.said[m.no] }, t))}` : ''}</li>`).join('')}</ul>${ST.live ? `<form data-form="state" class="bar" novalidate>${field('s-phone', tr('statePhone'), 'type="tel" inputmode="numeric" maxlength="14"')}<button ${ui.busy ? 'disabled' : ''}>${tr('stateGo')}</button>${note('state')}</form>` : ''}` : ''}</section>`;
  };

  views.farmers = () => { const d = saleDay(), fs = rows('farmers').filter(f => f.status !== 'left').sort((a, b) => (b.first ? 1 : 0) - (a.first ? 1 : 0) || String(a.id).localeCompare(b.id));
    return `<section class="band"><h1>${tr('farmersT')}</h1><p class="lead">${tr('farmersL')}</p>${fs.some(f => f.sample) ? `<p class="sample">${tr('sampleNote')}</p>` : ''}<div class="folk">${fs.map(f => { const l = lots(d).filter(h => h.farmerId === f.id); return `<article class="glass"><div class="field">${(f.crops || []).slice(0, 3).map(c => CROP[c] ? ART.produce(c) : '').join('')}</div><h2>${f.first ? `<a href="#first-farm">${esc(nm(f))}</a>` : esc(nm(f))}</h2>${f.first ? `<p class="tag">${tr('first')}</p>` : ''}<p><b>${tr('grows')}</b> ${(f.crops || []).filter(c => CROP[c]).map(cn).join(', ')}</p><p><b>${tr('listed')}</b> ${l.length ? l.map(h => `${cn(h.crop)} ${num(h.kg)} ${tr(unit(h.crop))}`).join(', ') : tr('none')}</p></article>`; }).join('')}</div></section>`; };

  views['first-farm'] = () => { const f = V.firstFarm; return `<section class="farm"><div class="band"><h1>${esc(nm(f))}</h1><p class="lead">${esc(te() ? f.lineTe : f.line)}</p></div><svg viewBox="0 0 1200 220" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><path d="M0 90C200 40 420 60 620 80C820 100 1000 50 1200 80V220H0Z" fill="#8dbb3f"/><path d="M0 130C260 90 520 110 760 130C940 144 1080 110 1200 124V220H0Z" fill="#4f9a38"/>${Array.from({ length: 34 }, (_, i) => { const x = 14 + i * 36, y = 206 - (i * 31) % 26; return `<path d="M${x} ${y}c-4 -30 -2 -60 8 -84M${x} ${y}c2 -28 10 -50 24 -66" stroke="#2f6d27" stroke-width="4" fill="none"/><path d="M${x + 8} ${y - 84}c8 2 12 10 10 24M${x + 24} ${y - 66}c8 2 12 10 9 22" stroke="#f0bd1e" stroke-width="7" stroke-linecap="round" stroke-dasharray="1 8" fill="none"/>`; }).join('')}</svg></section>
    <section class="band"><div class="two top"><div><h2>${esc(tr('riceT', { f: nm(f) }))}</h2><p>${tr('riceL')}</p>${ST.live ? '' : `<p class="quiet">${tr('toFill')}</p>`}</div><form data-form="rice" class="glass pad" novalidate>${trap('rice')}${field('r-name', tr('name'), 'autocomplete="name" maxlength="60"')}${field('r-phone', tr('phone'), 'type="tel" inputmode="numeric" maxlength="14"', tr('digits'))}${field('r-kg', tr('riceKg'), 'inputmode="decimal" maxlength="6"')}<p class="quiet">${tr('riceUse')}</p><button class="big" ${ui.busy ? 'disabled' : ''}>${tr('riceGo')}</button>${note('rice')}</form></div></section>`; };

  views['how-it-works'] = () => { const t = times(), x = T(), ex = lots(saleDay()).find(h => !h.pay) || { crop: 'tomato', price: set().prices.tomato || V.settings.prices.tomato, sample: true };
    const st = [[clock(t.call), 'h1', 'h1b'], [clock(t.cutoff), 'h2', 'h2b'], [`${clock(t.collectFrom)} – ${clock(t.collectTo)}`, 'h3', 'h3b'], [clock(t.collectTo), 'h4', 'h4b'], [`${clock(t.saleFrom)} – ${clock(t.saleTo)}`, 'h5', 'h5b'], [te() ? 'అదే రోజు' : 'Same day', 'h6', 'h6b']];
    return `<section class="band"><h1>${tr('howT')}</h1>${noOrders() ? `<p class="lead">${tr('howClosed')}</p>` : ''}${ART.dawn(esc(V.name))}<ol class="day">${st.map(([a, b, c]) => `<li><b>${a}</b><div><h2>${tr(b)}</h2><p>${esc(tr(c, x))}</p></div></li>`).join('')}</ol></section>
    ${hidden() || ST.live && ex.sample ? '' : `<section class="band sun glass"><div class="two top"><div><h2>${tr('priceT')}</h2><p>${esc(tr('priceL', { x: cn(ex.crop) }))}</p><p>${tr(set().model === 'commission' ? 'modelCommission' : 'modelBuy')}</p></div><div><p class="price xl"><b>${rs(ST.split(ex, set()).pay)}</b> ${per(ex.crop)}</p>${splitBar(ST.split(ex, set()))}${ST.live && !ex.sample ? '' : `<p class="quiet">${tr('sampleNote')}</p>`}</div></div></section>`}
    <section class="band"><h2>${tr('gradeT')}</h2>${hidden() || ST.live && ex.sample ? `<p>${tr(set().model === 'commission' ? 'modelCommission' : 'modelBuy')}</p>` : ''}<ul class="plain grades"><li>${tr('gradeA')}</li><li>${tr('gradeB')}</li><li>${tr('gradeR')}</li></ul></section>`; };

  views.sell = () => { const fs = rows('farmers').filter(f => f.status === 'active'), on = CROPS.filter(c => !c.advance && state(c.id) === 'on');
    return `<section class="band sun glass"><div class="two"><div><h1>${tr('sellT')}</h1><p class="lead">${tr('sellL')}</p></div><div class="callcard glass"><h2>${tr('callT')}</h2>${views.call ? `<p>${tr('callL')}</p><a class="big" href="#call">${tr('callGo')}</a>` : `<p>${tr('callLive')}</p>`}</div></div></section>
    <section class="band"><div class="two top">${ST.live && !ST.staff ? '' : `<form data-form="list" class="glass pad" novalidate><h2>${tr('listT')}</h2><label class="f" for="l-who"><span>${tr('who')}</span><select id="l-who">${fs.map(f => `<option value="${esc(f.id)}">${esc(nm(f))}</option>`).join('')}</select></label><label class="f" for="l-crop"><span>${tr('crop')}</span><select id="l-crop">${on.map(c => `<option value="${c.id}">${cn(c.id)}</option>`).join('')}</select></label>${field('l-kg', tr('kg') + ' (' + tr('kgs') + ')', 'inputmode="decimal" maxlength="6"')}<button class="big">${tr('listGo')}</button>${note('list')}</form>`}
    <form data-form="join" class="glass pad" novalidate>${trap('farmer')}<h2>${tr('joinT')}</h2>${field('j-name', tr('name'), 'maxlength="60"')}${field('j-phone', tr('phone'), 'type="tel" inputmode="numeric" maxlength="14"', tr('digits'))}<p class="quiet">${tr('joinUse')}</p><fieldset><legend>${tr('crops')}</legend><div class="ticks">${CROPS.filter(c => state(c.id) === 'on').map(c => `<label><input type="checkbox" id="j-c-${c.id}" name="j-crop" value="${c.id}"><span>${cn(c.id)}</span></label>`).join('')}</div></fieldset><label class="radio"><input type="checkbox" id="j-ok"><span>${tr('agree')}</span></label><label class="radio"><input type="checkbox" id="j-wa"><span>${tr('waFarmer')}</span></label><button class="big" ${ui.busy ? 'disabled' : ''}>${tr('joinGo')}</button>${note('join')}</form></div></section>`; };

  views.contact = () => `<section class="band"><h1>${tr('contactT')}</h1><dl class="facts"><div><dt>${tr('cPhone')}</dt><dd>${tr('tba')}</dd></div><div><dt>${tr('cPlace')}</dt><dd>${esc(te() ? V.collect.nameTe : V.collect.name)}</dd></div><div><dt>${tr('cStall')}</dt><dd>${esc(T().p)} (${esc(te() ? V.point.noteTe : V.point.note)})</dd></div></dl></section>${ST.live ? '' : `<section class="band plum glass"><h2>${tr('polT')}</h2><ul class="plain">${['pol1', 'pol2', 'pol3'].map(k => `<li>${tr(k)}</li>`).join('')}</ul></section>`}`;       // the promises are a draft: shown on the live site once the owner has agreed the words

  const others = x => { const l = lots(saleDay()).filter(h => h.crop === x.crop && h.id !== x.id && free(h) > 0); return l.length ? `<h3>${tr('choose')}</h3><ul class="plain">${l.map(h => `<li><button data-act="look" data-id="${esc(h.id)}">${esc(nm(farmer(h.farmerId)))} · ${rs(ST.split(h, set()).pay)} ${per(h.crop)}</button></li>`).join('')}</ul>` : ''; };
  function look() { const h = S.harvests[ui.open], dlg = $('sheet'); if (!h) { if (dlg.open) dlg.close(); return; } const x = { id: ui.open, ...h }, p = ST.split(h, set()), t = times();
    dlg.innerHTML = `<button class="x" data-act="shut" aria-label="${tr('close')}">×</button><div class="pic" style="--t:${TINT[h.crop]}">${CROP[h.crop].photo ? `<img src="${CROP[h.crop].photo}" alt="">` : ART.produce(h.crop)}</div><div class="in"><h2>${cn(h.crop)}</h2><p>${esc(tr('from', { f: nm(farmer(h.farmerId)) }))} · ${tr('left', { k: num(free(h)), u: tr(unit(h.crop)) })}</p><p class="quiet">${esc(tr('picked', { a: clock(t.collectFrom), b: clock(t.collectTo) }))}</p><p class="price xl"><b>${rs(p.pay)}</b> ${per(h.crop)}</p>${p.own || hidden() ? '' : `<h3>${esc(tr('where', { p: rs(p.pay) }))}</h3>${splitBar(p)}`}${stepper(x)}${others(x)}${h.sample ? `<p class="sample">${tr('sampleNote')}</p>` : ''}</div>`;
    if (!dlg.open) dlg.showModal(); }

  const phoneOk = p => { const d = p.replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, ''); return /^[6-9]\d{9}$/.test(d) ? d : ''; };
  const code = () => V.orderPrefix + '-' + now().day.slice(5).replace('-', '') + '-' + Math.random().toString(36).slice(2, 6).toUpperCase().replace(/[O0I1]/g, 'X');
  const newId = p => ST.live ? ST.uuid() : p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  Object.assign(acts, {
    toStock: () => $('stock')?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }),
    kind: e => { ui.kind = e.dataset.v; delete ui.vals['h-find']; paint(); }, only: () => { ui.only = !ui.only; paint(); }, buyer: e => { ui.buyer = e.dataset.v; ui.drop = ui.buyer === 'shop' ? 'shop' : 'stall'; mem.set('buyer', ui.buyer); paint(); },
    more: e => { const h = { id: e.dataset.id, ...S.harvests[e.dataset.id] }, q = ui.basket[h.id] || 0; ui.basket[h.id] = Math.min(free(h), Math.round((q + step(h.id)) * 100) / 100); ui.done = null; mem.set('basket', ui.basket); paint(); },
    less: e => { const q = (ui.basket[e.dataset.id] || 0) - step(e.dataset.id); if (q > 0) ui.basket[e.dataset.id] = Math.round(q * 100) / 100; else delete ui.basket[e.dataset.id]; mem.set('basket', ui.basket); paint(); },
    look: e => { ui.open = e.dataset.id; look(); }, shut: () => { ui.open = null; $('sheet').close(); }, drop: e => { ui.drop = e.value; paint(); },
    lang: () => { ui.lang = te() ? 'en' : 'te'; mem.set('lang', ui.lang); paint(); }, bright: () => { ui.bright = !ui.bright; mem.set('bright', ui.bright); paint(); }
  });

  const forms = {
    async order() {
      const name = val('o-name'), phone = phoneOk(val('o-phone')), where = val('o-where'), c = cart(), day = saleDay();
      if (name.length < 2) return say('order', tr('badName'), 1); if (!phone) return say('order', tr('badPhone'), 1); if (dropTo() === 'shop' && where.length < 3) return say('order', tr('badShop'), 1);
      ui.busy = true; say('order', ST.live ? tr('sending') : '');
      if (ST.live) return liveOrder(c, { name, phone, type: ui.buyer, drop: dropTo(), where: dropTo() === 'shop' ? where : '', whatsapp: !!$('o-wa')?.checked, lang: ui.lang, total: sum(c), lines: c.map(l => ({ lot: l.lot, kg: l.kg, pay: l.p.pay })) });
      const r = await ST.reserve(c.map(l => ({ lot: l.lot, kg: l.kg })));
      if (!r.ok) { ui.busy = false; const h = S.harvests[r.lot]; if (r.left > 0) ui.basket[r.lot] = r.left; else delete ui.basket[r.lot]; mem.set('basket', ui.basket); return say('order', tr('short', { k: num(r.left || 0), u: h ? tr(unit(h.crop)) : '', x: h ? cn(h.crop) : '' }), 1); }
      const o = { no: code(), name, phone, type: ui.buyer, drop: dropTo(), where: dropTo() === 'shop' ? where : '', date: day, status: 'new', at: now().day + ' ' + now().time, whatsapp: !!$('o-wa')?.checked, total: sum(c), items: c.map(l => ({ lot: l.lot, crop: l.h.crop, farmerId: l.h.farmerId, kg: l.kg, ...l.p })) };
      if (!await ST.set('orders', newId('o'), o)) { for (const l of c) await ST.reserve([{ lot: l.lot, kg: -l.kg }]); ui.busy = false; return say('order', ST.note, 1); }
      ui.busy = false; ui.basket = {}; ui.done = { no: o.no, day, total: o.total }; ui.mine.push(ui.done); mem.set('basket', {}); mem.set('mine', ui.mine.slice(-20)); wipe('o-name', 'o-phone', 'o-where'); untick('o-wa'); paint(); scrollTo(0, 0);
    },
    async state() {
      const phone = phoneOk(val('s-phone')); if (!phone) return say('state', tr('badPhone'), 1); ui.busy = true; paint(); let ok = null; try { ok = await askState(phone); } catch (e) { /* said below */ }
      ui.busy = false; if (ok) { ui.phone = phone; ui.msg.state = null; return paint(); } say('state', tr(ok === null ? 'notSent' : 'stateNone'), 1);
    },
    async rice() {
      const name = val('r-name'), phone = phoneOk(val('r-phone')), kg = +val('r-kg');
      if (name.length < 2) return say('rice', tr('badName'), 1); if (!phone) return say('rice', tr('badPhone'), 1); if (!(kg > 0)) return say('rice', tr('badKg'), 1);
      ui.busy = true; if (ST.live) say('rice', tr('sending')); const ok = ST.live ? await ST.tryNow(() => ST.bookRice({ name, phone, kg })) : await ST.set('orders', newId('r'), { no: 'RICE-' + code().slice(-4), name, phone, type: 'rice', drop: 'later', date: 'advance', status: 'new', at: now().day + ' ' + now().time, total: 0, items: [{ lot: '', crop: 'rice', farmerId: V.firstFarm.id, kg, farmer: 0, transport: 0, platform: 0, pay: 0 }] });
      ui.busy = false; if (ok) wipe('r-name', 'r-phone', 'r-kg'); say('rice', ok ? tr('riceOk') : ST.note, !ok);
    },
    async list() {
      const kg = +val('l-kg'), crop = $('l-crop').value, f = $('l-who').value; if (!(kg > 0) || kg > 20000) return say('list', tr('badKg'), 1); if (ST.live && !ST.staff) return say('list', tr('teamOnly'), 1);
      const r = await addLot(f, crop, kg, 'form'); if (r) wipe('l-kg'); say('list', r ? tr(r.price > 0 ? 'listOk' : 'listWait', { x: cn(crop), k: num(kg), u: tr(unit(crop)) }) : ST.note, !r);
    },
    async join() {
      const name = val('j-name'), phone = phoneOk(val('j-phone')), crops = [...document.querySelectorAll('[name=j-crop]:checked')].map(x => x.value);
      if (name.length < 2) return say('join', tr('badName'), 1); if (!phone) return say('join', tr('badPhone'), 1); if (!crops.length) return say('join', tr('badCrop'), 1);
      const calls = $('j-ok').checked, wa = $('j-wa').checked; ui.busy = true; if (ST.live) say('join', tr('sending'));
      const id = newId('f'), ok = ST.live ? await ST.tryNow(() => ST.signUp({ name, phone, crops, calls, whatsapp: wa, lang: ui.lang })) : await addFarmer(id, name, crops, calls, 'website form', wa) && await ST.set('contacts', id, { phone });
      ui.busy = false; if (ok) { document.querySelectorAll('[name=j-crop],#j-ok,#j-wa').forEach(x => x.checked = false); wipe('j-name', 'j-phone'); Object.keys(ui.vals).filter(k => k.startsWith('j-')).forEach(k => delete ui.vals[k]); }
      say('join', ok ? tr('joined') : ST.note, !ok);
    }
  };

  /* the live shop: the database holds the kg and writes the order in one step, and its number, total and day are the ones shown */
  async function liveOrder(c, o) {
    const r = await ST.placeOrder(o), h = S.harvests[r.lot] || (c.find(l => l.lot === r.lot) || {}).h, x = h ? cn(h.crop) : ''; ui.busy = false;
    if (r.ok) { ui.basket = {}; ui.mine.push({ no: r.no, day: r.day, total: r.total }); ui.done = { no: r.no, day: r.day, total: r.total, state: r.state, by: r.by }; ui.phone = o.phone; mem.set('basket', {}); mem.set('mine', ui.mine.slice(-20)); wipe('o-name', 'o-phone', 'o-where'); untick('o-wa'); ui.msg.done = r.earlier ? { text: tr('earlier') } : null; paint(); return scrollTo(0, 0); }
    if (r.why === 'pick') ui.drop = 'stall'; if (r.lot && ['left', 'gone'].includes(r.why)) { if (r.why === 'left' && r.left > 0) ui.basket[r.lot] = r.left; else delete ui.basket[r.lot]; mem.set('basket', ui.basket); }
    const t = set(), msg = { left: () => tr('short', { k: num(r.left), u: h ? tr(unit(h.crop)) : '', x }), gone: () => tr(x ? 'goneNow' : 'goneSome', { x }), price: () => tr('priceNew', { t: rs(sum(cart())) }), shut: () => tr('closedAll'), pick: () => tr('pickOnly'), kg: () => tr('kgMost', { k: num(r.most) }), closed: () => noOrders() ? tr('closedAll') : tr('closed', { a: clock(t.ordersOpen || '00:00'), b: clock(t.cutoff) }), many: () => tr('tooMany', { n: t.ordersPerPhone }), noReply: () => tr('noReply'), check: () => tr('checkAgain'), busy: () => tr('busy'), refused: () => tr('refused') }[r.why]();
    if (!Object.keys(ui.basket).length) ui.msg.done = { text: msg, bad: 1 }; say('order', msg, 1);
  }

  /* shared by the form, the farmer call and the desk: one lot per farmer, crop and day, so a second call corrects the first */
  async function addLot(farmerId, crop, kg, source, asked) {
    const day = saleDay(), old = rows('harvests', day).find(h => h.farmerId === farmerId && h.crop === crop && h.status === 'listed'), price = set().prices[crop] || 0;
    const part = { kg: Math.max(kg, old?.sold || 0), source, ...(asked > 0 ? { asked } : {}) };
    if (old) { return await ST.patch('harvests', old.id, part) ? { ...old, ...part } : null; }
    const h = { farmerId, crop, sold: 0, price, date: day, status: 'listed', ...part };
    return await ST.set('harvests', newId('h'), h) ? h : null;
  }
  const addFarmer = (id, name, crops, calls, how, whatsapp) => ST.set('farmers', id, { name, crops, status: how === 'website form' ? 'new' : 'active', consent: { calls, how, on: now().day, ...(whatsapp ? { whatsapp: true } : {}) }, callTime: times().call });

  const route = () => { const h = location.hash.slice(1) || 'home', d = h.startsWith('desk'); return d ? ['desk', h.slice(5) || 'today'] : [views[h] ? h : 'home', '']; };
  /* the team stage: visitors keep the look-around pages, which are other files. Whoever is not signed in gets those everywhere but at the desk's door */
  const teamOnly = () => ST.live && window.VILLAGE_DB.stage === 'team', shut = () => teamOnly() && !ST.staff;
  const ONLY = ST.live && !!window.VILLAGE_DB.apart, EXT = (ONLY && window.VILLAGE_DB.desk) || '';       // ONLY: of the desk, this page has My stall alone. EXT: the desk's own address, empty when its link is hidden
  /* the CRM on this address uses the same sign-in, so a login that is not on the village team is left signed in: this tab only remembers to show it the look-around pages */
  const lookAround = () => { const me = window.VILLAGE_DB.who(); try { if (me) sessionStorage.setItem('look', me); else sessionStorage.removeItem('look'); } catch (e) { /* not kept */ } location.reload(); };
  const role = (...r) => ST.live && !!ST.staff && r.includes(ST.staff.role);
  let last = '', leaving = false;
  function paint() {
    const [v, sub] = route(); if (ONLY && v === 'desk' && sub !== 'stall') { if (!EXT) return void location.replace('#desk-stall'); if (!leaving) { leaving = true; location.replace(window.VILLAGE_DB.toDesk(location.hash)); } return; } if (leaving || (shut() && v !== 'desk')) { if (!leaving && ST.mode === 'db') { leaving = true; lookAround(); } return; }
    syncItems();
    const main = $('view'), a = document.activeElement, keep = a && a.id && main.contains(a) ? { id: a.id, s: a.selectionStart, e: a.selectionEnd } : null, sx = [...main.querySelectorAll('.scroll')].map(x => x.scrollLeft);
    document.documentElement.lang = ui.lang; const count = ST.live ? cart().length : Object.keys(ui.basket).length;
    $('nav').innerHTML = [['home', 'shop'], ['farmers', 'farmers'], ['village', 'village'], ['how-it-works', 'how'], ['sell', 'sell'], ['call', 'call'], ['contact', 'contact'], ...(role('owner', 'coordinator') && ONLY ? [['desk-stall', 'myStall']] : []), ...(role('owner', 'coordinator', 'seller') ? [['stall-sales.html', 'stallSales']] : []), ...(role('owner', 'coordinator') ? [['farmer-receipt.html', 'receipts']] : []), ...(ONLY && !EXT ? [] : [['desk', 'desk']])].filter(([h]) => h !== 'call' || (views.call && !shut())).map(([h, k]) => `<a href="${h === 'desk' && EXT ? esc(EXT) : h.endsWith('.html') ? (window.AT || '') + h : '#' + h}" ${v === h && !(ONLY && h === 'desk') || h === 'desk-stall' && v === 'desk' ? 'aria-current="page"' : ''} ${h === 'desk' ? 'class="deskgo"' : ''}>${tr(k)}</a>`).join('').replace(/(<a [^>]*class="deskgo".*)?$/, '<span class="tools">$1') + `<button data-act="bright" aria-pressed="${ui.bright}">${tr('bright')}</button></span>`; $('nav').classList.toggle('team', role('owner', 'coordinator', 'seller')); document.documentElement.toggleAttribute('data-bright', ui.bright);
    $('sign').innerHTML = `${esc(te() ? V.nameTe : V.name)}<small>${esc(te() ? V.name : V.nameTe)}</small>`;
    $('bag').innerHTML = `${tr('basket')}<b>${count}</b>`; $('bag').hidden = shut(); $('foot').innerHTML = `<p>${tr('notGov')}</p><p>${esc(ST.note)}</p>`;
    const lb = $('lang'); lb.textContent = te() ? 'English' : 'తెలుగు'; lb.lang = te() ? 'en' : 'te';
    const traps = [...main.querySelectorAll('[data-trap]')].map(e => [e.dataset.trap, e.value]);              // what was put in the field people never see stays there when the page is drawn again
    main.innerHTML = (teamOnly() && v !== 'desk' ? '<div class="soonbar"><p class="sample">Only the signed-in team sees this page. Visitors see “Orders open soon”.</p></div>' : '') + views[v](sub); main.className = v;
    traps.forEach(([k, x]) => { const e = main.querySelector(`[data-trap=${k}]`); if (e) e.value = x; });
    main.querySelectorAll('input[id],textarea[id],select[id]').forEach(e => { if (!(e.id in ui.vals) || e.type === 'radio') return; if (e.type === 'checkbox') e.checked = ui.vals[e.id]; else { const was = e.value; e.value = ui.vals[e.id]; if (e.tagName === 'SELECT' && e.selectedIndex < 0) e.value = was; } });
    if (keep && $(keep.id)) { $(keep.id).focus({ preventScroll: true }); try { $(keep.id).setSelectionRange(keep.s, keep.e); } catch (e) { /* not a text field */ } }
    const key = v + sub; if (key !== last) { if (last) scrollTo(0, 0); last = key; /* a phone's menu is one line to swipe: bring the open page's tab into view */ { const n = $('nav'), on = n.querySelector('[aria-current]'); if (on) { const a = n.getBoundingClientRect(), b = on.getBoundingClientRect(); n.scrollLeft += b.left - a.left - (a.width - b.width) / 2; } } } else main.querySelectorAll('.scroll').forEach((x, i) => x.scrollLeft = sx[i] || 0);
    if (ui.open) look(); if (after[v]) after[v](sub); const form = { basket: 'order', sell: 'farmer', 'first-farm': 'rice' }[v]; if (ST.live && form && document.querySelector(`[data-trap=${form}]`)) ST.checkReady(form);       // the pass is fetched only where there is a form
  }

  function start() {
    addEventListener('hashchange', () => { ui.msg = {}; if (route()[0] !== 'basket') ui.done = null; paint(); });
    document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b && b.tagName !== 'INPUT' && b.tagName !== 'SELECT' && acts[b.dataset.act]) acts[b.dataset.act](b); });
    document.addEventListener('change', e => { const b = e.target; if (b.id) ui.vals[b.id] = b.type === 'checkbox' ? b.checked : b.value; if (b.dataset?.act && acts[b.dataset.act]) acts[b.dataset.act](b); });
    document.addEventListener('input', e => { if (e.target.id) ui.vals[e.target.id] = e.target.type === 'checkbox' ? e.target.checked : e.target.value; if ('live' in e.target.dataset && !e.isComposing) paint(); });
    document.addEventListener('compositionend', e => { if ('live' in e.target.dataset) paint(); });
    document.addEventListener('submit', e => { e.preventDefault(); const f = forms[e.target.dataset.form]; if (f && !ui.busy) f(e.target); });
    $('sheet').addEventListener('close', () => { ui.open = null; }); $('sheet').addEventListener('click', e => { if (e.target === $('sheet')) $('sheet').close(); });
    const hot = window.claude && window.claude.hot; if (hot && hot.snapshot) hot.snapshot(() => ({ vals: ui.vals, drop: ui.drop }));
    const go = d => { if (d && d.vals) { ui.vals = d.vals; ui.drop = d.drop || 'stall'; } document.body.insertAdjacentHTML('beforeend', ART.sprite()); ST.on(paint); if (!ST.live) paint(); ST.start(); };
    if (hot && hot.ready) hot.ready(go); else go(hot && hot.data);
  }
  return { ONLY, EXT, state, weigh, picture, plain, syncItems, views, acts, forms, after, ui, $, esc, tr, cn, nm, set, times, clock, rs, num, now, plus, saleDay, dayName, rows, lots, free, farmer, unit, note, say, field, val, wipe, addLot, addFarmer, newId, paint, start, splitBar, phoneOk, TINT };
})();
