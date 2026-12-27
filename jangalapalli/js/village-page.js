/* The village page: drawn map, newest satellite picture, today's sky, facts and history.
   Needs village-info.js first. The host page calls VILLAGE_PAGE.html('en' | 'te') when it paints; clicks are handled here.
   Nothing is fetched until the visitor opens the page, and pictures only when a button is pressed. */
window.VILLAGE_PAGE = (() => {
  const I = window.VILLAGE_INFO, M = I.map, KX = 111320 * Math.cos(I.lat * Math.PI / 180), KY = 110600, SAT = (window.AT || '') + 'sat/';
  const W = {
    nav: ['The village', 'మా గ్రామం'],
    map: ['Map', 'మ్యాప్'], pic: ['From space', 'అంతరిక్షం నుంచి'], sky: ['Sky now', 'ఇప్పటి ఆకాశం'], sharp: ['Zoom in close', 'దగ్గరగా చూడండి'],
    near: ['Around the village', 'గ్రామం చుట్టూ'], far: ['The way to {h}', '{h}కు దారి'], move: ['Open the zoomable map', 'జూమ్ మ్యాప్ తెరవండి'], drawn: ['Back to the drawn map', 'గీసిన మ్యాప్‌కు తిరిగి'],
    capNear: ['{v}, its tanks and the Swarnamukhi. North is up.', '{v}, చెరువులు, స్వర్ణముఖి నది. పైభాగం ఉత్తరం.'], capFar: ['The yellow line is the shortest way by road on this map. Drivers may choose another.', 'పసుపు గీత ఈ మ్యాప్‌లో అతి దగ్గరి రోడ్డు మార్గం. డ్రైవర్లు వేరే దారి ఎంచుకోవచ్చు.'], capMove: ['If this stays empty, open it on its own site or go back to the drawn map.', 'ఇది ఖాళీగా ఉంటే, దాని సొంత సైట్‌లో తెరవండి లేదా గీసిన మ్యాప్‌కు తిరిగి వెళ్లండి.'], osmGo: ['Open on OpenStreetMap', 'OpenStreetMapలో తెరవండి'],
    osm: ['Map data © OpenStreetMap contributors', 'మ్యాప్ సమాచారం © OpenStreetMap contributors'],
    wait: ['Getting the picture', 'చిత్రం వస్తోంది'], fail: ['The picture did not arrive. Check the connection and try again.', 'చిత్రం రాలేదు. నెట్ కనెక్షన్ చూసి మళ్లీ ప్రయత్నించండి.'], again: ['Try again', 'మళ్లీ ప్రయత్నించండి'], toMap: ['See the drawn map', 'గీసిన మ్యాప్ చూడండి'],
    taken: ['Taken from space on {d}', '{d}న అంతరిక్షం నుంచి తీసినది'], newest: ['Newest clear picture', 'తాజా స్పష్టమైన చిత్రం'], picNote: ['No public satellite films a village live. One passes every few days, and cloudy pictures are skipped. The frame is 4 km across.', 'ఏ ఉపగ్రహమూ గ్రామాన్ని ప్రజలకు ప్రత్యక్షంగా చూపించదు. కొన్ని రోజులకోసారి ఒకటి పైనుంచి వెళ్తుంది, మబ్బు చిత్రాలను వదిలేస్తాము. చిత్రం వెడల్పు 4 కి.మీ.'],
    older: ['See how the fields change', 'పొలాలు ఎలా మారాయో చూడండి'], copernicus: ['Contains modified Copernicus Sentinel data {y}', 'Contains modified Copernicus Sentinel data {y}'],
    skyCap: ['Clouds at {t} India time, {d}', 'భారత సమయం {t}కు మబ్బులు, {d}'], skyNote: ['A weather satellite sends this about every 15 minutes. It shows clouds over the south, not houses. {c}', 'వాతావరణ ఉపగ్రహం సుమారు 15 నిమిషాలకోసారి దీన్ని పంపుతుంది. దక్షిణాదిపై మబ్బులు కనిపిస్తాయి, ఇళ్లు కాదు. {c}'], skyDay: ['High icy clouds look blue-green.', 'ఎత్తైన మంచు మబ్బులు నీలి ఆకుపచ్చగా కనిపిస్తాయి.'], skyNight: ['At night the picture is made from heat, and cold clouds look white.', 'రాత్రి చిత్రం వేడి ఆధారంగా తయారవుతుంది, చల్లని మబ్బులు తెల్లగా కనిపిస్తాయి.'], eum: ['Contains modified EUMETSAT Meteosat data {y}, CC BY 4.0', 'Contains modified EUMETSAT Meteosat data {y}, CC BY 4.0'], fresh: ['Get the latest', 'తాజాది తెండి'],
    sharpT: ['See roofs, trees and field lines', 'ఇళ్ల కప్పులు, చెట్లు, పొలం గట్లు చూడండి'], sharpL: ['Google Maps has a much sharper picture that you can zoom. It is older, and Google does not say here which day it was taken.', 'గూగుల్ మ్యాప్స్‌లో చాలా స్పష్టమైన చిత్రం ఉంది, జూమ్ చేయవచ్చు. అది పాతది, ఏ రోజు తీశారో గూగుల్ ఇక్కడ చెప్పదు.'], sharpGo: ['Open in Google Maps', 'గూగుల్ మ్యాప్స్‌లో తెరవండి'],
    factsT: ['About the village', 'గ్రామం గురించి'], histT: ['History of the Naidupeta area', 'నాయుడుపేట ప్రాంత చరిత్ర'], histL: ['We have not found a written history of {v} itself, so this is the story of the area around it.', '{v} గ్రామానికి ప్రత్యేకంగా రాసిన చరిత్ర మాకు దొరకలేదు. కాబట్టి ఇది చుట్టుపక్కల ప్రాంత చరిత్ర.'], bookT: ['The river that fills the tanks', 'చెరువులను నింపే నది'],
    eldT: ['The village’s own story', 'గ్రామం సొంత కథ'], eldL: ['How {v} got its name, its temple and its festivals are best told by its elders. Their words will go here.', '{v}కి ఆ పేరు ఎలా వచ్చింది, గుడి, పండుగల గురించి పెద్దలే బాగా చెప్పగలరు. వారి మాటలు ఇక్కడ ఉంచుతాము.'],
    srcT: ['Where these facts come from', 'ఈ వివరాలు ఎక్కడి నుంచి'], srcL: ['Read on {d}.', '{d}న చదివినవి.'], official: ['Official source', 'ప్రభుత్వ ఆధారం'], census: ['Census figure, read on another site', 'జనాభా లెక్క, వేరే సైట్‌లో చదివినది'], other: ['Other source', 'ఇతర ఆధారం'], page: ['page {p}', 'పేజీ {p}'],
    tank: ['Tank', 'చెరువు'], river: ['Swarnamukhi', 'స్వర్ణముఖి']
  };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  let L = 0, tab = 'map', zone = 'near', pics = null, pick = 0, sky = null, turn = 0;
  const box = {}, town = I.places.find(p => p.town), nm = o => (L && o.nameTe) || o.name;
  const tr = (k, x) => esc(W[k][L].replace(/\{(\w+)\}/g, (_, n) => ({ v: nm(I), h: town ? nm(town) : '', ...x })[n] ?? ''));
  const date = d => new Intl.DateTimeFormat(L ? 'te-IN' : 'en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(d));
  const near = (lat, lon) => [(lon - I.lon) * KX, (lat - I.lat) * KY];

  /* ---- the drawn map: metres become picture units, north up ---- */
  const line = a => { let s = 'M'; for (let i = 0; i < a.length; i += 2) s += (i ? 'L' : '') + a[i] + ' ' + -a[i + 1]; return s; };
  const area = a => { let s = 0; for (let i = 0, n = a.length; i < n; i += 2) s += a[i] * a[(i + 3) % n] - a[(i + 2) % n] * a[i + 1]; return Math.abs(s / 2); };
  const mid = a => { let x = 0, y = 0, n = a.length / 2; for (let i = 0; i < a.length; i += 2) { x += a[i]; y += a[i + 1]; } return [x / n, y / n]; };
  function map() {
    const n = zone === 'near', v = n ? [-2400, -1800, 4800, 3600] : [-3000, -6800, 15200, 11400], u = v[2] / 1000, txt = (x, y, s, c, z, at = 'middle') => `<text class="${c}" x="${x}" y="${y}" font-size="${z * u}" stroke-width="${z * u * .22}" text-anchor="${at}">${esc(s)}</text>`;
    const l = (k, w) => `<path class="l ${k}" stroke-width="${w * u}" d="${(k === 'way' ? [M.way] : M[k]).map(line).join('')}"/>`;
    const inside = ([x, y]) => x > v[0] + 60 * u && x < v[0] + 940 * u && -y > v[1] + 50 * u && -y < v[1] + 700 * u;
    const dots = I.places.filter(p => p[zone] && inside(p.at)).map(p => { const [x, y] = p.at, r = (p.town ? 15 : 8) * u; return `<circle cx="${x}" cy="${-y}" r="${r}" fill="${p.town ? '#fff' : '#ffe9b0'}" stroke="#0b2530" stroke-width="${3 * u}"/>` + txt(x + (p.town ? 60 * u : 0), -y - r - 10 * u, nm(p), '', p.town ? 42 : 30, p.town ? 'end' : 'middle'); }).join('');
    const tanks = n ? M.water.filter(w => !w.river && area(w.p) > 1e5).map(w => mid(w.p)).filter(inside).map(([x, y]) => txt(x, -y + 9 * u, W.tank[L], 'wt', 27)).join('') : '';
    const at = I.riverLabel[zone], rv = txt(at[0], -at[1], W.river[L], 'wt', n ? 30 : 34);
    return `<svg class="vp-map" viewBox="${v.join(' ')}" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${tr(n ? 'capNear' : 'capFar')}"><rect class="land" x="${v[0] - 9000}" y="${v[1] - 9000}" width="${v[2] + 18000}" height="${v[3] + 18000}"/>${M.water.map(w => `<path class="${w.river ? 'river' : 'water'}" d="${line(w.p)}Z"/>`).join('')}${n ? l('lane', 3) : ''}${l('road', n ? 7 : 3.5)}${l('main', n ? 10 : 6)}${n ? '' : l('rail', 5) + l('way', 9)}${tanks}${rv}${dots}
      <circle r="${34 * u}" fill="#fbbf24" opacity=".32"/><circle r="${16 * u}" fill="#fbbf24" stroke="#0b2530" stroke-width="${4 * u}"/>${txt(0, -46 * u, nm(I), 'me', 46)}</svg>`;
  }

  /* ---- picture marks: same metres, laid over a square picture ---- */
  const over = (half, marks) => `<svg viewBox="${-half} ${-half} ${2 * half} ${2 * half}" aria-hidden="true">${marks}</svg>`;
  const ring = (z, s) => `<circle r="${z * 45}" fill="none" stroke="#0b2530" stroke-width="${z * 9}"/><circle r="${z * 45}" fill="none" stroke="#fbbf24" stroke-width="${z * 5}"/><text class="me" y="${-z * 60}" font-size="${z * 44}" stroke-width="${z * 9}" text-anchor="middle">${esc(s)}</text>`;
  const waiting = () => `<div class="vp-wait" role="status"><p>${tr('wait')}</p></div>`;
  const failed = () => `<div class="vp-wait" role="alert"><p>${tr('fail')}</p><button data-vp="${tab}">${tr('again')}</button><button data-vp="map">${tr('toMap')}</button></div>`;

  function stage() {
    if (tab === 'map') {
      if (box.move) { const d = .02; return `<div class="vp-stage"><iframe title="OpenStreetMap" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" src="https://www.openstreetmap.org/export/embed.html?bbox=${[I.lon - d, I.lat - d * .75, I.lon + d, I.lat + d * .75].map(n => n.toFixed(4)).join('%2C')}&amp;layer=mapnik&amp;marker=${I.lat}%2C${I.lon}"></iframe></div><p class="vp-cap">${tr('capMove')}<small>${tr('osm')}</small></p><div class="vp-row"><button data-vp="drawn">${tr('drawn')}</button><a href="https://www.openstreetmap.org/?mlat=${I.lat}&amp;mlon=${I.lon}#map=15/${I.lat}/${I.lon}" target="_blank" rel="noopener">${tr('osmGo')}</a></div>`; }
      return `<div class="vp-stage">${map()}</div><p class="vp-cap">${tr(zone === 'near' ? 'capNear' : 'capFar')}<small><a href="https://www.openstreetmap.org/copyright">${tr('osm')}</a></small></p><div class="vp-row"><button data-vp="near" aria-pressed="${zone === 'near'}">${tr('near')}</button>${town ? `<button data-vp="far" aria-pressed="${zone === 'far'}">${tr('far')}</button>` : ''}<button data-vp="move">${tr('move')}</button></div>`;
    }
    if (tab === 'pic') {
      if (box.pic === 'bad') return `<div class="vp-stage">${failed()}</div>`;
      if (!pics) return `<div class="vp-stage square">${waiting()}</div>`;
      const p = pics[pick], half = I.satellite.halfMetres;
      return `<div class="vp-stage square"><img data-vp-img="pic" src="${SAT}${esc(p.file)}" alt="${tr('taken', { d: date(p.date) })}">${over(half, ring(2.6 * half / 1000, nm(I)))}</div><p class="vp-cap"><b>${tr('taken', { d: date(p.date) })}</b><small>${tr('picNote')}</small><small>${tr('copernicus', { y: p.date.slice(0, 4) })}</small></p>${pics.length > 1 ? `<p class="vp-cap">${tr('older')}</p><div class="vp-row">${pics.map((q, i) => `<button data-vp="pick" data-i="${i}" aria-pressed="${i === pick}">${i ? esc(new Intl.DateTimeFormat(L ? 'te-IN' : 'en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(q.date))) : tr('newest')}</button>`).join('')}</div>` : ''}`;
    }
    if (tab === 'sky') {
      if (box.sky === 'bad') return `<div class="vp-stage">${failed()}</div>`;
      if (!sky) return `<div class="vp-stage square">${waiting()}</div>`;
      const s = I.sky, w = 1000 / (s.east - s.west), at = (lat, lon) => [(lon - s.west) * w, (s.north - lat) * w], [x, y] = at(I.lat, I.lon), o = { timeZone: I.timeZone }, loc = L ? 'te-IN' : 'en-IN';
      return `<div class="vp-stage square"><img src="${esc(sky.url)}" alt="${tr('sky')}"><svg viewBox="0 0 1000 1000" aria-hidden="true">${s.towns.map(t => { const [a, b] = at(t.lat, t.lon); return `<circle cx="${a}" cy="${b}" r="7" fill="#fff" stroke="#0b2530" stroke-width="3"/><text x="${a}" y="${b + 40}" font-size="30" stroke-width="7" text-anchor="middle">${esc(nm(t))}</text>`; }).join('')}<g transform="translate(${x} ${y}) scale(.62)">${ring(1.4, nm(I))}</g></svg></div><p class="vp-cap"><b>${tr('skyCap', { t: new Intl.DateTimeFormat(loc, { ...o, hour: 'numeric', minute: '2-digit' }).format(sky.at), d: new Intl.DateTimeFormat(loc, { ...o, day: 'numeric', month: 'long' }).format(sky.at) })}</b><small>${tr('skyNote', { c: W[sky.day ? 'skyDay' : 'skyNight'][L] })}</small><small>${tr('eum', { y: sky.at.getUTCFullYear() })}</small></p><div class="vp-row"><button data-vp="sky" data-new="1">${tr('fresh')}</button></div>`;
    }
    return `<div class="vp-stage"><div class="vp-wait"><p><b>${tr('sharpT')}</b></p><p>${tr('sharpL')}</p><a class="big" href="https://www.google.com/maps/@?api=1&amp;map_action=map&amp;center=${I.lat}%2C${I.lon}&amp;zoom=17&amp;basemap=satellite" target="_blank" rel="noopener">${tr('sharpGo')}</a></div></div>`;
  }

  const look = () => `<div class="vp-tabs">${['map', 'pic', 'sky', 'sharp'].map(k => `<button data-vp="${k}" aria-pressed="${tab === k}">${tr(k)}</button>`).join('')}</div><div aria-live="polite">${stage()}</div>`;
  const draw = () => { const e = document.getElementById('vp-look'); if (e) e.innerHTML = look(); };
  const src = id => I.sources.find(s => s.id === id), tag = (ids, y) => { const k = ids.map(i => src(i).kind), t = k.includes('census') ? 'census' : k.every(x => x === 'official') ? 'official' : 'other'; return `<span class="vp-tag ${t === 'other' ? '' : 'ok'}">${tr(t)}${y ? ', ' + esc(y) : ''}</span>`; };

  function html(lang) {
    L = lang === 'te' ? 1 : 0; const t = a => esc(a[L]), pg = h => h.page ? ', ' + tr('page', { p: h.page }) : '';
    return `<div class="vp"><section class="band"><h1>${t(I.title)}</h1><p class="lead">${t(I.lead)}</p><div class="vp-look glass" id="vp-look">${look()}</div></section>
    <section class="band"><h2>${tr('factsT')}</h2><dl class="vp-facts">${I.facts.map(f => `<div><dt>${t(f.label)}</dt><dd>${t(f.text)}</dd>${tag(f.from, f.year)}</div>`).join('')}</dl></section>
    <section class="band"><h2>${tr('histT')}</h2><p>${tr('histL')}</p><ol class="vp-time">${I.history.map(h => `<li><b>${t(h.when)}</b><div><p>${t(h.text)}</p>${tag([h.from])}<span class="vp-tag">${pg(h)}</span></div></li>`).join('')}</ol></section>
    <section class="band"><div class="two"><div><h2>${tr('bookT')}</h2><p>${t(I.oldBook.text)}</p>${tag([I.oldBook.from])}<span class="vp-tag">${pg(I.oldBook)}</span></div><div class="callcard glass"><h2>${tr('eldT')}</h2><p>${tr('eldL')}</p></div></div>
    <details><summary>${tr('srcT')}</summary><p>${tr('srcL', { d: date(I.checkedOn) })}</p><ul class="vp-src">${I.sources.map(s => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener">${t(s.text)}</a> <span class="vp-tag ${s.kind === 'other' ? '' : 'ok'}">${tr(s.kind)}</span></li>`).join('')}</ul></details></section></div>`;
  }

  /* ---- fetching: the newest picture's list, and the sky ---- */
  const load = (url, ms) => new Promise((ok, no) => { const i = new Image(), t = setTimeout(() => { i.src = ''; no(); }, ms); i.onload = () => { clearTimeout(t); ok(url); }; i.onerror = () => { clearTimeout(t); no(); }; i.src = url; });
  async function getPics() {
    const me = ++turn; box.pic = ''; draw();
    try { if (!pics) { const c = new AbortController(), t = setTimeout(() => c.abort(), 15000), r = await fetch(SAT + 'pictures.json', { signal: c.signal, cache: 'no-cache' }); clearTimeout(t); if (!r.ok) throw 0; const l = (await r.json()).filter(p => /^\d{8}\.jpg$/.test(p.file) && /^\d{4}-\d\d-\d\d$/.test(p.date)); if (!l.length) throw 0; await load(SAT + l[0].file, 25000); pics = l; pick = 0; } }
    catch (e) { box.pic = 'bad'; }
    if (me === turn) draw();
  }
  async function getSky(again) {
    const me = ++turn; box.sky = ''; if (again) sky = null; draw(); if (sky) return;
    if (window.VILLAGE_PREVIEW) { sky = window.VILLAGE_PREVIEW.sky; return draw(); }         // the private preview may not load from other sites
    const s = I.sky, q = 9e5, start = Math.floor((Date.now() - 24e5) / q) * q;      // 40 minutes back: newer pictures may still be arriving
    for (let n = 0; n < 4; n++) {
      const at = new Date(start - n * q), h = +new Intl.DateTimeFormat('en-GB', { timeZone: I.timeZone, hour: 'numeric', hourCycle: 'h23' }).format(at), day = h >= 8 && h < 17;
      const url = `https://view.eumetsat.int/geoserver/wms?service=WMS&version=1.3.0&request=GetMap&layers=msg_iodc:${day ? 'rgb_natural' : 'ir108'}&styles=&crs=EPSG:4326&bbox=${s.south},${s.west},${s.north},${s.east}&width=640&height=640&format=image/jpeg&time=${at.toISOString()}`;
      try { await load(url, 12000); sky = { url, at, day }; break; } catch (e) { if (me !== turn) return; }
    }
    if (!sky) box.sky = 'bad'; if (me === turn) draw();
  }

  document.addEventListener('click', e => {
    const b = e.target.closest('[data-vp]'); if (!b) return; const k = b.dataset.vp;
    if (k === 'near' || k === 'far') zone = k; else if (k === 'move' || k === 'drawn') box.move = k === 'move'; else if (k === 'pick') pick = +b.dataset.i; else tab = k;
    if (k === 'pic') getPics(); else if (k === 'sky') getSky(b.dataset.new); else { turn++; draw(); }
    const f = document.querySelector(`#vp-look [data-vp="${k}"]${k === 'pick' ? `[data-i="${pick}"]` : ''}`); if (f) f.focus({ preventScroll: true });
  });
  document.addEventListener('error', e => { if (e.target.dataset && e.target.dataset.vpImg && tab === 'pic') { box.pic = 'bad'; pics = null; draw(); } }, true);
  if (window.WORDS) window.WORDS.village = W.nav;
  return { html, word: W.nav };
})();
