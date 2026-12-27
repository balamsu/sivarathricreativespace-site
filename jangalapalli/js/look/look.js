/* The look-around pages: same screens and drawings as the full shop, with nothing to order or fill in. In the team stage the menu also has the desk, which opens the full site's files. */
(() => {
  const V = window.VILLAGE, W = window.WORDS, ART = window.ART, ITEMS = window.CROPS.filter(c => !V.off.includes(c.id)), BY = Object.fromEntries(ITEMS.map(c => [c.id, c]));
  const $ = i => document.getElementById(i), esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const mem = { get(k, d) { try { return JSON.parse(localStorage.getItem('ui-' + V.slug + '-' + k)) ?? d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('ui-' + V.slug + '-' + k, JSON.stringify(v)); } catch (e) { /* not kept */ } } };
  const ui = { lang: mem.get('lang', 'en'), bright: mem.get('bright', false), kind: 'all', find: '' }, AISLES = ['veg', 'leaf', 'fruit', 'flower', 'rice'];
  const team = !!window.VILLAGE_DB && window.VILLAGE_DB.stage === 'team', ext = (window.VILLAGE_DB || {}).desk || '', te = () => ui.lang === 'te', nm = o => te() ? o.nameTe : o.name, cn = c => te() ? c.te : c.en, F = V.firstFarm;
  const clock = t => { const h = +t.slice(0, 2), m = t.slice(3); return (h % 12 || 12) + (m === '00' ? '' : ':' + m) + (h < 12 ? '\u00a0AM' : '\u00a0PM'); }, t = V.times;
  const T = () => ({ v: nm(V), h: nm(V.hub), p: nm(V.point), k: V.hub.km, o: clock(t.ordersOpen), c: clock(t.cutoff), t: clock(t.saleFrom), a: clock(t.saleFrom), b: clock(t.saleTo), f: nm(F), n: ITEMS.length });
  const tr = (k, x) => esc(W[k][te() ? 1 : 0].replace(/\{(\w+)\}/g, (_, n) => (x || T())[n] ?? ''));

  const spot = c => { const rice = c.id === 'rice', art = ART.spot(c.id, true);
    return `<article class="spot">${rice ? `<a class="shelf" href="#first-farm" aria-label="${esc(cn(c))}">${art}</a>` : `<div class="shelf">${art}</div>`}<h3>${esc(cn(c))}<span lang="${te() ? 'en' : 'te'}">${esc(te() ? c.en : c.te)}</span></h3>${rice ? `<p class="who">${esc(nm(F))}</p><a class="add link" href="#first-farm">${tr('seeFarm')}</a>` : ''}</article>`; };
  const match = (c, q) => [c.en, c.te, ...c.words].some(w => w.toLowerCase().includes(q));
  const soon = () => `<div class="ticket soon" role="note"><h2>${tr('soonT')}</h2><p>${tr('soonL')}</p></div>`;

  const views = {
    village: () => VILLAGE_PAGE.html(ui.lang),
    home() { const q = ui.find.toLowerCase().trim(), aisles = AISLES.map(k => [k, ITEMS.filter(c => c.kind === k)]), list = aisles.filter(([k]) => q || ui.kind === 'all' || ui.kind === k).map(([k, cs]) => [k, cs.filter(c => !q || match(c, q))]).filter(a => a[1].length);
      return `<section class="hero"><div class="say"><h1>${tr('title')}</h1><p class="lead">${tr('sub')}</p>${soon()}<p>${tr('lead')}</p><p class="go"><button class="big" data-act="stock">${tr('see')}</button><a class="big two" href="#sell">${tr('iFarm')}</a></p></div>${ART.stall(esc(V.name))}</section>
      <section class="band market" id="stock"><div class="head"><div><h2>${tr('growT')}</h2><p>${tr('growL')}</p></div></div>
      <div class="finder glass"><label for="h-find">${tr('find')}</label><input id="h-find" type="search" placeholder="${tr('findHint')}" autocomplete="off" value="${esc(ui.find)}"><div class="scroll chips">${['all', ...AISLES].map(k => `<button data-act="kind" data-v="${k}" aria-pressed="${!q && ui.kind === k}">${tr(k)}</button>`).join('')}</div></div>
      ${list.length ? list.map(([k, cs]) => `<section class="aisle glass" aria-label="${tr(k)}"><h2>${tr(k)}</h2><div class="spots">${cs.map(spot).join('')}</div></section>`).join('') : `<p class="empty">${tr('notFound', { x: ui.find.trim() })}</p>`}</section>`; },
    farmers: () => `<section class="band"><h1>${tr('farmersT')}</h1><p class="lead">${tr('farmersL')}</p><div class="folk"><article class="glass"><div class="field">${F.crops.map(c => ART.produce(c)).join('')}</div><h2><a href="#first-farm">${esc(nm(F))}</a></h2><p class="tag">${tr('first')}</p><p><b>${tr('grows')}</b> ${F.crops.map(c => esc(cn(BY[c]))).join(', ')}</p></article></div><p class="empty">${tr('farmersM')}</p></section>`,
    'first-farm': () => `<section class="farm"><div class="band"><h1>${esc(nm(F))}</h1><p class="lead">${esc(te() ? F.lineTe : F.line)}</p></div><svg viewBox="0 0 1200 220" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><path d="M0 90C200 40 420 60 620 80C820 100 1000 50 1200 80V220H0Z" fill="#8dbb3f"/><path d="M0 130C260 90 520 110 760 130C940 144 1080 110 1200 124V220H0Z" fill="#4f9a38"/>${Array.from({ length: 34 }, (_, i) => { const x = 14 + i * 36, y = 206 - (i * 31) % 26; return `<path d="M${x} ${y}c-4 -30 -2 -60 8 -84M${x} ${y}c2 -28 10 -50 24 -66" stroke="#2f6d27" stroke-width="4" fill="none"/><path d="M${x + 8} ${y - 84}c8 2 12 10 10 24M${x + 24} ${y - 66}c8 2 12 10 9 22" stroke="#f0bd1e" stroke-width="7" stroke-linecap="round" stroke-dasharray="1 8" fill="none"/>`; }).join('')}</svg></section>
      <section class="band"><h2>${tr('riceT')}</h2><p>${tr('riceL')}</p></section>`,
    'how-it-works': () => { const st = [[clock(t.call), 'h1'], [`${clock(t.ordersOpen)} – ${clock(t.cutoff)}`, 'h2'], [`${clock(t.collectFrom)} – ${clock(t.collectTo)}`, 'h3'], [clock(t.collectTo), 'h4'], [`${clock(t.saleFrom)} – ${clock(t.saleTo)}`, 'h5'], [tr('sameDay'), 'h6']];
      return `<section class="band"><h1>${tr('howT')}</h1><p class="lead">${tr('howL')}</p>${ART.dawn(esc(V.name))}<ol class="day">${st.map(([a, k]) => `<li><b>${a}</b><div><h2>${tr(k)}</h2><p>${tr(k + 'b')}</p></div></li>`).join('')}</ol></section><section class="band"><h2>${tr('gradeT')}</h2><ul class="plain grades"><li>${tr('gradeA')}</li><li>${tr('gradeB')}</li><li>${tr('gradeR')}</li></ul></section>`; },
    sell: () => `<section class="band sun glass"><div class="two"><div><h1>${tr('sellT')}</h1><p class="lead">${tr('sellL')}</p></div><div class="callcard glass"><h2>${tr('joinSoonT')}</h2><p>${tr('joinSoonL')}</p><a class="big" href="#how-it-works">${tr('how')}</a></div></div></section>`,
    contact: () => `<section class="band"><h1>${tr('contactT')}</h1><dl class="facts"><div><dt>${tr('cPhone')}</dt><dd>${tr('tba')}</dd></div><div><dt>${tr('cPlace')}</dt><dd>${esc(nm(V.collect))}</dd></div><div><dt>${tr('cStall')}</dt><dd>${esc(nm(V.point))} (${esc(te() ? V.point.noteTe : V.point.note)})</dd></div></dl><p class="empty">${tr('noData')}</p></section>`
  };

  let last = '';
  function paint() {
    const h = location.hash.slice(1), v = Object.prototype.hasOwnProperty.call(views, h) ? h : 'home', main = $('view'), a = document.activeElement, typing = a && a.id === 'h-find' ? [a.selectionStart, a.selectionEnd] : null, sx = main.querySelector('.scroll')?.scrollLeft || 0;
    document.documentElement.lang = ui.lang; document.documentElement.toggleAttribute('data-bright', ui.bright); document.title = `${nm(V)} · ${W.soonT[te() ? 1 : 0]}`;
    $('sign').innerHTML = `${esc(nm(V))}<small>${esc(te() ? V.name : V.nameTe)}</small>`; if ($('bag')) $('bag').hidden = true; $('lang').textContent = te() ? 'English' : 'తెలుగు'; $('lang').lang = te() ? 'en' : 'te';
    $('nav').innerHTML = [['home', 'shop'], ['farmers', 'farmers'], ['village', 'village'], ['how-it-works', 'how'], ['sell', 'sell'], ['contact', 'contact'], ...(ext ? [['desk', 'desk']] : [])].map(([x, k]) => `<a href="${x === 'desk' ? esc(ext) : '#' + x}" ${v === x ? 'aria-current="page"' : ''} ${x === 'desk' ? 'class="deskgo" data-act="desk"' : ''}>${tr(k)}</a>`).join('').replace(/(<a [^>]*class="deskgo".*)?$/, '<span class="tools">$1') + `<button data-act="bright" aria-pressed="${ui.bright}">${tr('bright')}</button></span>`;
    main.innerHTML = (v === 'home' ? '' : `<div class="soonbar"><p class="sample"><b>${tr('soonT')}.</b> ${tr('soonL')}</p></div>`) + views[v](); main.className = v; $('foot').innerHTML = `<p>${tr('notGov')}</p>`;
    const box = $('h-find'); if (typing && box) { box.focus({ preventScroll: true }); try { box.setSelectionRange(...typing); } catch (x) { /* some browsers refuse on a search box */ } }
    if (v !== last) { if (last) scrollTo(0, 0); last = v; /* a phone's menu is one line to swipe: bring the open page's tab into view */ { const n = $('nav'), on = n.querySelector('[aria-current]'); if (on) { const a = n.getBoundingClientRect(), b = on.getBoundingClientRect(); n.scrollLeft += b.left - a.left - (a.width - b.width) / 2; } } } else { const s = main.querySelector('.scroll'); if (s) s.scrollLeft = sx; }
  }
  const acts = {
    desk: () => { try { sessionStorage.removeItem('look'); } catch (e) { /* none kept */ } },
    lang: () => { ui.lang = te() ? 'en' : 'te'; mem.set('lang', ui.lang); paint(); }, bright: () => { ui.bright = !ui.bright; mem.set('bright', ui.bright); paint(); },
    kind: b => { ui.kind = b.dataset.v; ui.find = ''; paint(); }, stock: () => $('stock').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  };
  document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b) acts[b.dataset.act](b); });
  const typed = e => { if (e.target.id === 'h-find') { ui.find = e.target.value; if (!e.isComposing) paint(); } };
  document.addEventListener('input', typed); document.addEventListener('compositionend', e => { if (e.target.id === 'h-find') { ui.find = e.target.value; paint(); } });
  addEventListener('hashchange', () => { if ((team || ext) && location.hash.startsWith('#desk')) { acts.desk(); return location.reload(); } paint(); });
  document.body.insertAdjacentHTML('beforeend', ART.sprite()); paint();
})();
