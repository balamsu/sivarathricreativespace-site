/* My stall: the owner lists things by hand. Each item keeps its spot; tick it, set price and quantity, publish. Last prices are remembered. Farmer calls fill the same spots with their own lots. */
(() => {
  const A = window.APP, ST = window.STORE, { ui, esc, $, tr, num } = A, S = ST.S, CROP = window.CROP, CROPS = window.CROPS;
  const M = { edit: '', sure: '', photo: null, day: '', pick: {}, tried: false }; let assets = null;
  if (window.claude && window.claude.use) window.claude.use('assets').then(a => { assets = a; }).catch(() => {});
  const UNITS = [['', 'kg'], ['L', 'litre'], ['dozen', 'dozen'], ['piece', 'piece'], ['bunch', 'bunch']], KINDS = [['veg', 'Vegetables'], ['leaf', 'Leafy greens'], ['fruit', 'Fruit'], ['flower', 'Flowers'], ['dairy', 'Milk, curd and eggs'], ['meat', 'Chicken and fish']];
  /* one lot per item per day, so each morning starts clean; the newest earlier lot supplies the remembered price and quantity */
  const key = id => 'stall-' + id + '-' + A.saleDay(), lot = id => S.harvests[key(id)], uname = c => (UNITS.find(u => u[0] === (c.unit || '')) || UNITS[0])[1], left = l => l ? A.free(l) : 0;
  const before = id => Object.values(S.harvests).filter(h => h.source === 'stall' && h.crop === id && h.date !== A.saleDay()).sort((a, b) => a.date < b.date ? 1 : -1)[0];
  const n = v => { const x = parseFloat(String(v).replace(/[₹,\s]/g, '')); return Number.isFinite(x) && x >= 0 ? x : null; };
  const live = l => !!l && l.status === 'listed', shut = () => ST.live && ST.listing === false;       // shut: nothing new can be listed yet; what is already listed can still be taken off
  function draft() {                                 // what is ticked but not yet published
    if (M.day !== A.saleDay()) { M.day = A.saleDay(); M.pick = {}; }
    return M.pick;
  }
  const start = id => { const l = lot(id), b = before(id); return l ? { on: live(l), pay: String(l.pay || ''), qty: String(left(l) || '') } : { on: false, pay: String(b?.pay || ''), qty: String(b?.kg || '') }; };
  const row = id => draft()[id] || start(id), changed = id => { const p = draft()[id], s = start(id); return !!p && (p.on !== s.on || (p.on && (p.pay !== s.pay || p.qty !== s.qty))); };
  async function keep(id, { pay, qty, on }) {
    const l = lot(id);
    return l ? ST.patch('harvests', key(id), { ...(on ? { pay, kg: Math.round(((l.sold || 0) + qty) * 100) / 100 } : {}), status: on ? 'listed' : 'off' })
      : ST.set('harvests', key(id), { farmerId: 'stall', crop: id, kg: qty, sold: 0, price: 0, pay, date: A.saleDay(), status: on ? 'listed' : 'off', source: 'stall' });
  }
  const tile = c => { const r = row(c.id), st = A.state(c.id), l = lot(c.id), bad = M.tried && r.on && !(n(r.pay) > 0 && n(r.qty) > 0), farmer = A.lots(A.saleDay()).some(h => h.crop === c.id && h.source !== 'stall');
    return `<li class="tile ${r.on ? 'on' : ''} ${bad ? 'bad' : ''}"><button class="tap" data-act="mpick" ${shut() && !r.on && !live(l) ? 'disabled' : ''} data-id="${c.id}" aria-pressed="${r.on}"><i aria-hidden="true">${r.on ? '✓' : ''}</i>${A.picture(c, true)}<b>${c.en}</b><span lang="te">${c.te}</span></button>${r.on ? `<div class="pq"><label>₹ a ${uname(c)}<input id="mp-${c.id}" data-act="mset" data-k="pay" data-id="${c.id}" value="${esc(r.pay)}" inputmode="decimal"></label><label>${uname(c) === 'kg' ? 'kg' : uname(c) + 's'}<input id="mq-${c.id}" data-act="mset" data-k="qty" data-id="${c.id}" value="${esc(r.qty)}" inputmode="decimal"></label></div>` : ''}<small>${changed(c.id) ? 'Not published yet' : live(l) ? (left(l) > 0 ? 'In the shop' : 'All ordered') : farmer ? 'A farmer has it' : st === 'soon' ? 'Coming soon' : st === 'hidden' ? 'Hidden' : ''}</small><button class="ed" data-act="medit" ${shut() ? 'disabled' : ''} data-id="${c.id}" aria-label="Edit ${c.en}">Edit</button></li>`; };

  function form() {
    const id = M.edit, c = CROP[id] || { en: '', te: '', kind: 'veg' }, isNew = !CROP[id], l = lot(id), st = isNew ? 'on' : A.state(id), pic = M.photo === null ? c.photo : M.photo;
    const I = (i, label, v, at = '') => `<label class="f" for="${i}"><span>${label}</span><input id="${i}" value="${esc(v ?? '')}" ${at}></label>`;
    return `<p><button data-act="mback">Back to my stall</button></p><form data-form="item" class="glass pad" novalidate><h2>${isNew ? 'New item' : c.en}</h2><div class="f2">${I('i-en', 'Name in English', c.en, 'maxlength="40"')}${I('i-te', 'Name in Telugu', c.te, 'maxlength="40" lang="te"')}</div>
      <div class="f2"><label class="f" for="i-kind"><span>Shelf</span><select id="i-kind">${KINDS.map(([v, t]) => `<option value="${v}" ${c.kind === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label><label class="f" for="i-unit"><span>Sold by</span><select id="i-unit">${UNITS.map(([v, t]) => `<option value="${v}" ${(c.unit || '') === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label></div>
      <div class="f2">${I('i-pay', 'Price the customer pays, ₹', l?.pay || '', 'inputmode="decimal"')}${I('i-qty', 'How much you have', l ? left(l) : '', 'inputmode="decimal"')}</div>
      <div class="pho">${pic ? `<img src="${esc(pic)}" alt="The photo for this item">` : `<span>${A.picture({ ...c, photo: '' }, true)}</span>`}<div><label class="f" for="i-photo"><span>Photo</span><input id="i-photo" type="file" accept="image/*" data-act="mphoto"></label>${pic ? '<button type="button" data-act="mnophoto">Use the drawing</button>' : ''}</div></div>
      <label class="f" for="i-state"><span>This spot</span><select id="i-state">${[['on', 'On sale'], ['soon', 'Shown as coming soon'], ['hidden', 'Hidden']].map(([v, t]) => `<option value="${v}" ${st === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      ${['dairy', 'meat'].includes(c.kind) ? '<p class="quiet">Milk, curd, eggs, chicken and fish need a food registration first. See Going live.</p>' : ''}
      <div class="bar"><button class="big">Save</button>${isNew ? '' : c.custom ? (M.sure === id ? `<button type="button" data-act="mdel">Yes, remove it</button>` : `<button type="button" data-act="msure">Remove item</button>`) : l ? `<button type="button" data-act="mempty">Empty this spot</button>` : ''}</div>${A.note('item')}</form>`;
  }

  window.DESKTAB.stall = () => {
    if (M.edit) return form();
    const q = (ui.vals['m-find'] || '').toLowerCase().trim(), list = CROPS.filter(c => !c.advance && (!q || [c.en, c.te, ...c.words].some(w => w.toLowerCase().includes(q)))), samples = Object.values(S.harvests).some(h => h.sample) || Object.values(S.farmers).some(f => f.sample);
    const all = CROPS.filter(c => !c.advance), ch = all.filter(c => changed(c.id)).length, on = all.filter(c => row(c.id).on).length, yest = !Object.keys(draft()).length && !all.some(c => lot(c.id)) && all.some(c => before(c.id));
    return `<h2 style="margin-top:0">What do you have for ${esc(A.dayName(A.saleDay()))}?</h2>${shut() ? '<p class="warn" role="status">Listing opens once the collection point and the stall address are set.</p>' : '<p>Tap each item you have, check the price and quantity, then publish. Prices are remembered for next time.</p>'}${ST.mode === 'db' ? '' : '<p class="warn">Changes stay only in this browser right now.</p>'}
    ${samples ? `<p class="bar"><span class="sample">Sample farmers are filling some spots</span><button data-act="mclear">Clear the samples</button></p>` : ''}
    <div class="bar"><label for="m-find">Find</label><input id="m-find" type="search" data-live autocomplete="off" placeholder="tomato, పాలు">${shut() ? '' : '<button data-act="mnew">Add an item that is not here</button>'}${yest && !shut() ? '<button data-act="msame">Same as last time</button>' : ''}</div>
    ${KINDS.map(([k, t]) => { const cs = list.filter(c => c.kind === k); return cs.length ? `<h2>${t}</h2>${['dairy', 'meat'].includes(k) ? `<p class="quiet">These need a food registration before you sell them.${window.DESKTAB['go-live'] ? ' See Going live.' : ''}</p>` : ''}<ul class="tiles">${cs.map(tile).join('')}</ul>` : ''; }).join('') || '<p class="empty">Nothing matches. Add it as a new item.</p>'}
    <div class="pub glass"><span><b>${on}</b> chosen${ch ? `, ${ch} to publish` : ''}</span><button class="big" data-act="mpub" ${ch && !ui.busy ? '' : 'disabled'}>Publish to the shop</button>${A.note('stall')}</div>`;
  };

  async function shrink(file, side, q) { const url = URL.createObjectURL(file); try { const im = new Image(); await new Promise((r, x) => { im.onload = r; im.onerror = x; im.src = url; }); const k = Math.min(1, side / Math.max(im.width, im.height)), cv = document.createElement('canvas'); cv.width = Math.round(im.width * k); cv.height = Math.round(im.height * k); cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height); return cv.toDataURL('image/jpeg', q); } finally { URL.revokeObjectURL(url); } }
  const toBlob = d => { const b = atob(d.split(',')[1]), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return new Blob([a], { type: 'image/jpeg' }); };
  const clean = () => { Object.keys(ui.vals).filter(k => k.startsWith('i-')).forEach(k => delete ui.vals[k]); M.photo = null; M.sure = ''; ui.msg.item = null; };
  const back = () => { clean(); M.edit = ''; A.paint(); };
  Object.assign(A.acts, {
    mpick: e => { const id = e.dataset.id, r = row(id); draft()[id] = { ...r, on: !r.on }; M.tried = false; ui.msg.stall = null; A.paint(); }, mset: e => { const id = e.dataset.id; draft()[id] = { ...row(id), [e.dataset.k]: e.value.trim() }; delete ui.vals[e.id]; ui.msg.stall = null; A.paint(); },
    msame: () => { CROPS.forEach(c => { const b = before(c.id), d = b && Object.values(S.harvests).filter(h => h.source === 'stall' && h.date !== A.saleDay()).reduce((m, h) => h.date > m ? h.date : m, ''); if (b && b.date === d && b.status === 'listed') draft()[c.id] = { ...start(c.id), on: true }; }); A.paint(); },
    mpub: async () => {
      const ids = CROPS.filter(c => changed(c.id)).map(c => c.id), bad = ids.filter(id => { const r = row(id); return r.on && !(n(r.pay) > 0 && n(r.qty) > 0); });
      if (bad.length) { M.tried = true; return A.say('stall', `Add a price and quantity for ${bad.slice(0, 3).map(id => CROP[id].en).join(', ')}${bad.length > 3 ? ' and ' + (bad.length - 3) + ' more' : ''}.`, 1); }
      ui.busy = true; A.paint(); let ok = true, open = {};
      const one = async id => { const r = row(id), done = await keep(id, { on: r.on, pay: n(r.pay), qty: n(r.qty) }); if (done) { delete draft()[id]; if (r.on && A.state(id) === 'hidden') open[id] = 'soon'; } else ok = false; };
      if (ST.live) await Promise.all(ids.map(one)); else for (const id of ids) await one(id);
      if (Object.keys(open).length) await ST.patch('settings', 'main', { state: { ...A.set().state, ...open } });
      const shut = ids.filter(id => live(lot(id)) && A.state(id) !== 'on'); ui.busy = false; A.say('stall', !ok ? ST.note : shut.length ? `Published. ${shut.map(id => CROP[id].en).join(', ')} stays closed until you set it to On sale in Edit.` : 'Published. It is in the shop now.', !ok);
    },
    medit: e => { clean(); M.edit = e.dataset.id; A.paint(); scrollTo(0, 0); }, mnew: () => { clean(); M.edit = 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5); A.paint(); scrollTo(0, 0); }, mback: back,
    mclear: async () => { await ST.clearSamples(); A.say('stall', 'The samples are gone. The spots are ready to fill.'); }, mnophoto: () => { M.photo = ''; A.paint(); }, msure: () => { M.sure = M.edit; A.paint(); },
    mempty: async () => { await ST.del('harvests', key(M.edit)); back(); }, mdel: async () => { const id = M.edit; if (lot(id)) await ST.del('harvests', key(id)); const gone = await ST.del('items', id); back(); if (ST.live) A.say('stall', gone ? 'Removed. An item that was sold before stays in the records as hidden.' : ST.note, !gone); },
    mphoto: async e => { const f = e.files && e.files[0]; delete ui.vals['i-photo']; if (!f) return; try { M.photo = await shrink(f, assets || ST.live ? 1000 : 320, assets || ST.live ? .82 : .7); A.say('item', ''); } catch (x) { A.say('item', 'That photo could not be opened. Try a JPG or PNG.', 1); } }
  });
  A.forms.item = async () => {
    const id = M.edit, c = CROP[id], en = A.plain(A.val('i-en')), te = A.plain(A.val('i-te')), pay = A.val('i-pay'), qty = A.val('i-qty'), st = $('i-state').value, kind = $('i-kind').value, unit = $('i-unit').value;
    if (en.length < 2 && te.length < 2) return A.say('item', 'Please type a name.', 1); if ((pay && n(pay) === null) || (qty && n(qty) === null)) return A.say('item', 'Price and quantity need to be numbers.', 1);
    if ((pay || qty) && !(n(pay) > 0 && n(qty) !== null)) return A.say('item', 'Please fill in both the price and how much you have.', 1);
    ui.busy = true; let photo = M.photo === null ? (S.items[id]?.photo || '') : M.photo;
    if ((assets || ST.live) && photo.startsWith('data:')) { try { photo = ST.live ? await ST.photo(toBlob(photo), id) : '/_blob/' + (await assets.upload(toBlob(photo))).id; } catch (e) { ui.busy = false; return A.say('item', 'The photo did not upload. Save without it, or try again.', 1); } }
    let ok = await ST.set('items', id, { en: en || te, te: te || en, kind, unit, photo });
    if (ok && st !== (c ? A.state(id) : 'on')) ok = await ST.patch('settings', 'main', { state: { ...A.set().state, [id]: st } });
    if (ok && pay) { delete draft()[id]; ok = await keep(id, { pay: n(pay), qty: n(qty), on: n(qty) > 0 }); }
    ui.busy = false; if (!ok) return A.say('item', ST.note, 1); back(); A.say('stall', `${en || te} is saved.`);
  };
})();
