// WhatsApp tab of the CRM. Loaded before the page's own script, which calls SCS_WA(host) after sign-in.
// It only talks to the database's wa_ functions (owner and manager only) and to the crm-whatsapp function's AI test.
// Nothing here holds a key, a phone number or a message: all of that stays in the database.
window.SCS_WA = h => {
  const { sb, esc, toast, run, fdt, fd, rs, kpi, badge } = h, $ = s => document.querySelector(s);
  let P = null, tab = 'chats', chat = null, thread = [], lang = 'en', code = '', part = '', ready = null, tryLog = [], busyTry = false, timer = 0, pdf = null;
  const rpc = async (fn, args) => { const r = await sb.rpc(fn, args); if (r.error) throw r.error; return r.data };
  const load = async () => { try { P = await rpc('wa_panel') } catch (e) { if (!/PGRST202|Could not find|does not exist/i.test((e.code || '') + (e.message || ''))) console.warn(e); P = null } return !!P };
  const ph = p => String(p || '').replace(/^\+91(\d{5})(\d{5})$/, '+91 $1 $2');
  const LN = { en: 'English', te: 'Telugu', hi: 'Hindi' };
  const MODE = { off: ['Off', 'Messages from people in the CRM are saved. Nothing is answered or sent.'], practice: ['Practice', 'The AI writes its answers here, and nothing is sent.'], on: ['On', 'The AI answers, and the messages you switched on go out.'] };
  const ST = { ready: ['WhatsApp linked', 'b ok'], offline: ['Computer is off', 'b hot'], qr: ['Waiting for the QR scan', 'b wait'], starting: ['Connecting', 'b wait'], restricted: ['Stopped by WhatsApp', 'b hot'], 'not linked': ['WhatsApp not linked yet', 'b wait'] };
  const MS = { received: ['', ''], queued: ['Waiting to go', 'b wait'], sending: ['Going now', 'b blue'], sent: ['Sent', 'b ok'], failed: ['Not sent', 'b hot'], cancelled: ['Cancelled', 'b'], practice: ['Practice, not sent', 'b vio'] };
  const KIND = { ai: 'AI', person: 'You, from the CRM', phone: 'You, on your phone', rule: 'Automatic', in: '' };
  const chip = (on, act, id, t) => '<button class="chip" aria-pressed="' + on + '" data-act="' + act + '" data-id="' + esc(id) + '">' + esc(t) + '</button>';
  const btn = (act, id, t, cls = '') => '<button type="button" class="btn sm ' + cls + '" data-act="' + act + '" data-id="' + esc(id) + '">' + esc(t) + '</button>';
  const rule = c => P.rules.find(r => r.code === c);

  // ---------- parts of the tab ----------
  function top() {
    const s = P.settings, d = P.device, need = P.rules.filter(r => r.always && !r.texts?.en?.approved);
    const steps = [['Approve the messages marked "needed first"', !need.length, 'texts'], ['Connect your computer with a code', !!d, 'setup'], ['Link WhatsApp on the computer', d?.state === 'ready', 'setup'], ['Try the AI, then use Practice for a day', s.mode === 'on', 'ai']];
    return '<div class="head"><div><h1>WhatsApp</h1><p>' + esc(MODE[s.mode][1]) + '</p></div><div class="acts" role="group" aria-label="Switch">' + ['off', 'practice', 'on'].map(m => chip(s.mode === m, 'wa-mode', m, MODE[m][0])).join('') + '</div></div>'
      + (s.pause_reason ? '<p class="warn" role="alert">Sending has stopped. ' + esc(s.pause_reason) + ' ' + btn('wa-resume', '', 'Start sending again', 'o') + '</p>' : '')
      + (s.mode !== 'on' && steps.some(x => !x[1]) ? '<div class="pan" style="margin-bottom:14px"><h2>Before you switch it on</h2><ul class="mini">' + steps.map(([t, ok, to]) => '<li><span>' + esc(t) + '</span>' + (ok ? badge('b ok', 'Done') : btn('wa-tab', to, 'Open', 'o')) + '</li>').join('') + '</ul></div>' : '')
      + '<div class="kpis">' + kpi(P.chats.filter(c => c.waiting).length, 'Waiting for you', P.chats.some(c => c.waiting) ? 'r' : '') + kpi(P.today.in, 'Messages in today') + kpi(P.today.ai, 'AI answers today') + kpi(P.today.auto, 'Automatic today')
      + '<div class="kpi"><b style="font-size:17px;line-height:1.5">' + esc(d ? (ST[d.state] || [d.state])[0] : 'No computer connected') + '</b><span>' + esc(d ? (d.number ? ph(d.number) + ' · ' : '') + 'seen ' + (d.seen ? fdt(d.seen) : 'never') : 'Set it up under Computer') + '</span></div></div>'
      + '<div class="tools" role="group" aria-label="Parts">' + [['chats', 'Chats'], ['invoices', 'Invoices'], ['texts', 'Messages'], ['ai', 'AI'], ['log', 'Sent log'], ['setup', 'Computer']].map(([k, t]) => chip(tab === k, 'wa-tab', k, t)).join('') + '</div>';
  }
  function chats() {
    const list = P.chats.filter(c => c.mode !== 'private').sort((a, b) => b.waiting - a.waiting), c = list.find(x => x.phone === chat);
    return '<div class="cols" style="grid-template-columns:' + (innerWidth > 960 ? 'minmax(0,.8fr) minmax(0,1.2fr)' : 'minmax(0,1fr)') + '"><div class="pan"><h2>Chats</h2><ul class="mini scr" style="max-height:520px">'
      + (list.map(x => '<li><span style="min-width:0;flex:1"><button class="lnk" data-act="wa-open" data-id="' + esc(x.phone) + '">' + esc(x.title) + '</button><br><small>' + esc((x.last_kind && x.last_kind !== 'in' ? KIND[x.last_kind] + ': ' : '') + (x.last || 'No messages yet')) + '</small></span>'
        + (x.stopped ? badge('b hot', 'STOP') : x.waiting ? badge('b hot', 'Waiting for you') : x.mode === 'person' ? badge('b wait', 'You answer') : badge('b ok', 'AI answers')) + '</li>').join('') || '<li class="empty">No chats yet. They show here when someone in the CRM writes, or when a new person names the business.</li>') + '</ul></div>'
      + '<div class="pan">' + (!c ? '<h2>Pick a chat</h2><p class="empty">Family, friends and village customers are not here. Their messages stay on your phone.</p>' : one(c)) + '</div></div>';
  }
  function one(c) {
    return '<h2>' + esc(c.title) + '</h2><p class="note" style="margin-top:0">' + esc(ph(c.phone)) + (c.why ? ' · ' + esc(c.why) : '') + (c.stopped ? ' · asked for no more messages' : c.opted_in ? ' · said yes to messages' : ' · has not said yes to reminders') + '</p>'
      + '<div class="acts">' + (c.stopped ? '' : c.mode === 'ai' ? btn('wa-person', c.phone, 'I will answer', 'o') : btn('wa-ai', c.phone, 'Let the AI answer')) + (c.stopped || c.opted_in ? '' : btn('wa-optin', c.phone, 'They said yes to messages', 'o'))
      + (c.client_id ? btn('open-cli', c.client_id, 'Open client', 'o') : c.lead_id ? btn('open-lead', c.lead_id, 'Open lead', 'o') : '') + btn('wa-private', c.phone, 'Private chat, forget it', 'x') + '</div>'
      + '<ul class="mini scr" id="wa-thread" tabindex="0" aria-label="Messages" style="max-height:420px;margin:12px 0">' + (thread.map(m => '<li style="display:block;text-align:' + (m.dir === 'in' ? 'start' : 'end') + '"><span style="display:inline-block;max-width:88%;text-align:start;white-space:pre-wrap;overflow-wrap:anywhere;background:' + (m.dir === 'in' ? 'var(--zone)' : 'rgba(20,184,166,.18)') + ';border-radius:12px;padding:8px 12px">' + esc(m.body) + (m.pdf ? '\n[Invoice PDF]' : '') + '</span><br><small>'
        + esc([KIND[m.kind], m.later && m.status === 'queued' ? 'goes ' + fdt(m.later) : fdt(m.at), MS[m.status]?.[0], m.error].filter(Boolean).join(' · ')) + '</small>' + (m.status === 'queued' ? ' ' + btn('wa-cancel', m.id, 'Cancel', 'x') : '') + '</li>').join('') || '<li class="empty">No messages.</li>') + '</ul>'
      + (c.stopped ? '' : P.settings.mode !== 'on' ? '<p class="note">Sending is off. Answer from WhatsApp on your phone.</p>' : picker(c) + '<form id="f-wa-reply" style="display:grid;gap:8px"><textarea id="wa-body" aria-label="Your message" placeholder="Your message" required>' + esc(ready?.text ? fill() : '') + '</textarea><div class="acts"><button class="btn sm" type="submit"' + (ready?.missing.length ? ' disabled' : '') + '>Send</button><label style="display:' + (ready ? 'none' : 'flex') + ';align-items:center;gap:8px">or later, India time<input type="datetime-local" id="wa-at"></label></div></form>');
  }
  // a ready message: pick it, check the blanks, change any word, send
  function picker(c) {
    const r = ready, can = P.rules.filter(x => x.tap && x.texts?.en?.approved && (c.client_id || !['project', 'request', 'invoice', 'payment'].includes(x.item)));
    return '<div class="fg" style="margin-bottom:8px"><label>Ready message<select id="wa-pick"><option value="">Write my own</option>' + parts().map(g => { const o = can.filter(x => x.part === g); return o.length ? '<optgroup label="' + esc(g) + '">' + o.map(x => '<option value="' + x.code + '"' + (r?.rule === x.code ? ' selected' : '') + '>' + esc(x.label) + '</option>').join('') + '</optgroup>' : '' }).join('') + '</select></label>'
      + (r ? '<label>Language<select id="wa-pick-lang">' + Object.keys(LN).map(l => '<option value="' + l + '"' + (l === r.lang ? ' selected' : '') + (rule(r.rule).texts?.[l]?.approved ? '' : ' disabled') + '>' + LN[l] + '</option>').join('') + '</select></label>' : '')
      + (r?.items?.length > 1 ? '<label>About<select id="wa-pick-item">' + r.items.map(i => '<option value="' + esc(i.id) + '"' + (i.id === r.item ? ' selected' : '') + '>' + esc(i.label) + '</option>').join('') + '</select></label>' : '')
      + (r ? r.asks.map((x, i) => '<label>' + esc(ASK[x.key] || x.key) + '<input data-wa-ask="' + i + '" value="' + esc(x.value) + '" autocomplete="off"></label>').join('') : '') + '</div>'
      + (r?.missing.length ? '<p class="warn">The CRM does not hold this yet: ' + esc(r.missing.map(m => MISS[m] || m).join(', ')) + '. Add it first, or write your own message.</p>' : '')
      + (can.length ? '' : '<p class="note">Approve wording under Messages to pick ready messages here.</p>');
  }
  const ASK = { day: 'Day, for example Friday 9 Jan', time: 'Time, for example 11 am', finish: 'Finish date', link: 'Web address', note: 'What you want to say', from: 'Closed from', back: 'Open again on' };
  const MISS = { valid: 'the date the quote is valid until', review: 'your Google review link (under Messages, Thanks and other)', price: 'the quote price', monthly: 'the monthly price' };
  const fill = () => ready.asks.reduce((t, x) => x.value.trim() ? t.replaceAll('{' + x.key + '}', x.value.trim()) : t, ready.text);
  async function draft(code, lg, item) {
    if (!code) { ready = null; return render() }
    try { ready = { rule: code, ...await rpc('wa_draft', { p_phone: chat, p_rule: code, p_lang: lg || null, p_item: item || null }) } } catch (e) { ready = null; toast(h.errText(e), true) }
    render(); const b = $('#wa-body'); if (b) b.style.height = Math.min(b.scrollHeight + 4, 260) + 'px';
  }
  function invoices() {
    const s = P.settings, r = rule('invoice_new'), ready = s.mode === 'on' && r.is_on;
    return '<div class="grid2"><div class="pan"><h2>How invoices go out</h2><p>The client gets the invoice as a PDF. Figures come from the CRM, never from the AI.</p><div class="acts">' + chip(s.invoice_send === 'tap', 'wa-set', 'invoice_send:tap', 'I tap Send each time') + chip(s.invoice_send === 'auto', 'wa-set', 'invoice_send:auto', 'Send by itself') + '</div>'
      + '<p class="note">Reminders go 2 days before, on the day, and 3, 7 and 14 days after, and stop when you record the payment. A client who writes "I paid" is passed to you. The AI never marks an invoice paid.</p>'
      + '<label class="ck" style="margin-top:8px"><span class="ck"><label><input type="checkbox" data-wa-check="monthly_invoices"' + (s.monthly_invoices ? ' checked' : '') + '> Make the monthly care invoices by itself, in the first 5 days</label></span></label></div>' + seller() + '</div>'
      + '<h2 style="margin-top:18px">Unpaid invoices</h2>' + (ready ? '' : '<p class="note">To send, the switch must be On and "New invoice" must be on under Messages.</p>')
      + '<div class="tw"><table class="stack"><thead><tr><th>Invoice</th><th>Client</th><th>Due</th><th class="n">Left to pay</th><th>WhatsApp</th><th></th></tr></thead><tbody>'
      + (P.invoices.map(i => '<tr><td data-l="Invoice"><b>' + i.no + '</b></td><td data-l="Client">' + esc(i.client) + '</td><td data-l="Due">' + esc(fd(i.due)) + '</td><td class="n" data-l="Left to pay">' + rs(i.left) + '</td><td data-l="WhatsApp">' + (i.waiting ? badge('b blue', 'On its way') : i.sent ? badge('b ok', 'Sent ' + fdt(i.sent)) : i.problem ? '<small>' + esc(i.problem) + '</small>' : badge('b wait', 'Not sent')) + (i.done ? '<br><small>Reminders are over. Call them.</small>' : '') + '</td><td><div class="acts">'
        + btn('wa-pdf', i.id, 'See PDF', 'o') + (i.waiting ? '' : '<button class="btn sm" data-act="wa-invoice" data-id="' + i.id + '"' + (ready && !i.problem ? '' : ' disabled') + '>' + (i.sent ? 'Send again' : 'Send') + '</button>') + '</div></td></tr>').join('') || '<tr><td colspan="6" class="empty">No unpaid invoices.</td></tr>') + '</tbody></table></div>';
  }
  function seller() {
    const s = P.settings.seller || {}, f = (k, t) => '<label>' + t + '<input name="' + k + '" value="' + esc(s[k] || '') + '" autocomplete="off"></label>';
    return '<form class="pan" id="f-wa-seller"><h2>Your details on the invoice ' + (s.approved ? badge('b ok', 'Approved') : badge('b hot', 'Check these')) + '</h2><div class="fg">' + f('name', 'Business name') + f('owner', 'Owner') + f('address', 'Address') + f('phone', 'Phone') + f('email', 'Email') + f('udyam', 'Udyam number') + f('gstin', 'GST number, only if you have one') + f('upi', 'UPI ID') + f('note', 'Extra line at the bottom') + '</div><button class="btn sm" type="submit" style="margin-top:10px">These are right</button></form>';
  }
  const parts = () => [...new Set(P.rules.map(r => r.part))];
  function texts() {
    part ||= parts()[0]; const list = P.rules.filter(r => r.part === part), left = list.filter(r => !r.texts?.[lang]?.approved).length;
    return '<p class="note" style="margin-top:0">Nothing goes out in wording you have not approved. If Telugu or Hindi is not approved, the English goes instead. Names, amounts and dates come from the CRM, and a message with a blank left in it never goes.</p>'
      + '<div class="tools" role="group" aria-label="Language">' + Object.keys(LN).map(l => chip(lang === l, 'wa-lang', l, LN[l])).join('') + '</div><div class="tools" role="group" aria-label="Customer step">' + parts().map(x => { const n = P.rules.filter(r => r.part === x && !r.texts?.[lang]?.approved).length; return chip(part === x, 'wa-part', x, x + (n ? ' (' + n + ' to approve)' : '')) }).join('') + '</div>'
      + (lang === 'en' ? '' : '<p class="warn">The ' + LN[lang] + ' here was written by AI. Have someone who speaks ' + LN[lang] + ' well read it before you approve it.</p>')
      + (left > 1 ? '<div class="acts" style="margin-bottom:12px">' + btn('wa-approve-part', left, 'Approve these ' + left + ' as they are', 'o') + '</div>' : '')
      + '<div class="grid2">' + list.map(r => { const t = r.texts?.[lang] || { body: '' }; return '<form class="pan" data-wa-text="' + r.code + '"><h3 style="display:flex;justify-content:space-between;gap:8px;align-items:center">' + esc(r.label) + (t.approved ? badge('b ok', 'Approved') : badge(r.always ? 'b hot' : 'b wait', r.always && lang === 'en' ? 'Needed first' : 'Not approved')) + '</h3><p class="note" style="margin-top:0">' + esc(r.about) + (r.blanks.length ? '<br>Blanks it can fill: ' + esc(r.blanks.map(b => '{' + b + '}').join(' ')) : '') + '</p><textarea name="body" rows="5" aria-label="' + esc(r.label) + ' in ' + LN[lang] + '" lang="' + lang + '">' + esc(t.body) + '</textarea><div class="acts" style="margin-top:8px"><button class="btn sm" type="submit">' + (t.approved ? 'Save and approve' : 'Approve') + '</button>'
        + (r.auto ? chip(r.is_on, 'wa-rule', r.code + ':' + (r.is_on ? 0 : 1), r.is_on ? 'By itself: on' : 'By itself: off') : '<small class="note" style="margin:0">' + (r.always ? 'Part of answering' : 'You pick it in a chat') + '</small>') + '</div></form>' }).join('') + '</div>'
      + (list.some(r => r.blanks.includes('review')) ? '<form class="pan" id="f-wa-review" style="margin-top:14px"><h3>Your Google review link</h3><label>From your Google Business Profile, under "Ask for reviews"<input id="wa-review" type="url" placeholder="https://" value="' + esc(P.settings.review_link || '') + '"></label><button class="btn sm" type="submit" style="margin-top:10px">Save</button></form>' : '');
  }
  function ai() {
    const s = P.settings;
    return '<div class="grid2"><div class="pan"><h2>Try the AI</h2><p class="note" style="margin-top:0">Write like a customer would. Nothing is saved or sent.</p><ul class="mini scr" style="max-height:360px">' + (tryLog.map(m => '<li style="display:block"><b>' + (m.who === 'customer' ? 'Customer' : 'AI') + '</b><br><span style="white-space:pre-wrap">' + esc(m.text) + '</span>' + (m.note ? '<br><small>' + esc(m.note) + '</small>' : '') + '</li>').join('') || '<li class="empty">Try "How much for a website?" or the same in Telugu.</li>') + '</ul><form id="f-wa-try" style="display:grid;gap:8px;margin-top:10px"><textarea id="wa-try" aria-label="Customer message" required></textarea><div class="acts"><button class="btn sm" type="submit"' + (busyTry ? ' disabled' : '') + '>' + (busyTry ? 'Thinking…' : 'Ask') + '</button>' + (tryLog.length ? btn('wa-try-clear', '', 'Start over', 'o') : '') + '</div></form></div>'
      + '<div class="pan"><h2>Which AI writes</h2><div class="acts">' + chip(s.ai_service === 'sarvam', 'wa-set', 'ai_service:sarvam', 'Sarvam') + chip(s.ai_service === 'claude', 'wa-set', 'ai_service:claude', 'Claude') + '</div><p class="note">Sarvam uses the credit of your voice line. Claude needs its own API key with credit.</p><div class="acts">' + chip(s.ai_on, 'wa-set', 'ai_on:' + !s.ai_on, s.ai_on ? 'AI answers are on' : 'AI answers are off') + '</div>'
      + '<form id="f-wa-facts" style="margin-top:14px;display:grid;gap:8px"><h2>What the AI knows</h2><p class="note" style="margin:0">It uses only this, and the person\'s own records in the CRM. Prices here are the only prices it may say. Change them here when they change on the website.</p><textarea id="wa-facts" rows="18" aria-label="What the AI knows">' + esc(s.facts) + '</textarea><button class="btn sm" type="submit">Save</button></form></div></div>';
  }
  const log = () => '<div class="tw"><table class="stack"><thead><tr><th>When</th><th>To</th><th>Message</th><th>Kind</th><th>State</th></tr></thead><tbody>' + (P.log.map(m => '<tr><td data-l="When">' + esc(fdt(m.at)) + '</td><td data-l="To"><button class="lnk" data-act="wa-open" data-id="' + esc(m.phone) + '">' + esc(m.title) + '</button></td><td data-l="Message" style="white-space:pre-wrap;overflow-wrap:anywhere">' + esc(m.body) + '</td><td data-l="Kind">' + esc(m.rule ? rule(m.rule)?.label || m.rule : KIND[m.kind]) + '</td><td data-l="State">' + badge(MS[m.status][1] || 'b', MS[m.status][0]) + (m.error ? '<br><small>' + esc(m.error) + '</small>' : '') + '</td></tr>').join('') || '<tr><td colspan="5" class="empty">Nothing has been sent.</td></tr>') + '</tbody></table></div>';
  function setup() {
    const d = P.device;
    return '<div class="grid2"><div class="pan"><h2>Your computer</h2>' + (d ? '<ul class="mini"><li><span>State</span>' + badge((ST[d.state] || ['', 'b'])[1], (ST[d.state] || [d.state])[0]) + '</li><li><span>Number</span><span>' + esc(ph(d.number) || 'Not linked yet') + '</span></li><li><span>Last seen</span><span>' + esc(d.seen ? fdt(d.seen) : 'Never') + '</span></li></ul><div class="acts" style="margin-top:10px">' + btn('wa-unpair', '', 'Disconnect this computer', 'x') + '</div>' : '<p>Start the WhatsApp app on your Windows computer, then make a code and type it there.</p>')
      + '<div class="acts" style="margin-top:10px">' + btn('wa-code', '', d ? 'Make a code for another computer' : 'Make a code') + '</div>' + (code ? '<p style="font:800 34px/1.4 var(--fx,monospace);letter-spacing:.08em;margin:10px 0 0">' + esc(code) + '</p><p class="note">Works once, for 15 minutes. Do not share it.</p>' : '') + '</div>'
      + '<div class="pan"><h2>Limits</h2><ul class="mini"><li><span>Automatic messages a day, everyone together</span><b>' + P.settings.daily_limit + '</b></li><li><span>To one person</span><b>1 a day</b></li><li><span>Hours, India time</span><b>' + P.settings.hour_from + ':00 to ' + P.settings.hour_to + ':00</b></li><li><span>AI answers in one chat</span><b>12 an hour</b></li></ul><p class="note">There is no way to send one message to many people here. Sending stops if WhatsApp restricts or disconnects the number.</p></div></div>';
  }

  function render() {
    const el = $('#v-whatsapp'); if (!P) { el.innerHTML = '<p class="empty">WhatsApp is not set up in the database yet.</p>'; return }
    const sc = $('#wa-thread')?.scrollTop;
    el.innerHTML = top() + ({ chats, invoices, texts, ai, log, setup })[tab]();
    const t = $('#wa-thread'); if (t) t.scrollTop = sc ?? t.scrollHeight;
    clearTimeout(timer); timer = setTimeout(tick, 15000);
  }
  // fresh every 15 seconds while the tab is open, but never under someone's typing
  async function tick() {
    const el = $('#v-whatsapp'), a = document.activeElement;
    if (el.hidden || document.hidden || document.querySelector('dialog[open]') || (el.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) || ready || ['texts', 'ai', 'invoices'].includes(tab) || [...el.querySelectorAll('textarea')].some(x => x.value !== x.defaultValue)) { clearTimeout(timer); timer = setTimeout(tick, 15000); return }
    await load(); if (chat) await open(chat, true); if (!el.hidden) render();
  }
  async function open(phone, quiet) { try { thread = await rpc('wa_thread', { p_phone: phone }); chat = phone } catch (e) { if (!quiet) toast(h.errText(e), true) } }
  const change = (fn, args, done) => run(async () => { await rpc(fn, args); if (chat) await open(chat, true) }, done);

  async function act(a, id) {
    if (a === 'wa-tab') { tab = id; return render() }
    if (a === 'wa-lang') { lang = id; return render() }
    if (a === 'wa-part') { part = id; return render() }
    if (a === 'wa-approve-part') {
      if ([...document.querySelectorAll('[data-wa-text] textarea')].some(x => x.value !== x.defaultValue)) return toast('You changed some wording. Approve those one by one first.', true);
      if (!confirm('Have you read these ' + id + ' messages in ' + LN[lang] + '? They can then be used as they are.')) return;
      return change('wa_approve_part', { p_part: part, p_lang: lang }, 'Approved.');
    }
    if (a === 'wa-start') { try { await rpc('wa_start', { p_phone: id }); await load() } catch (e) { return toast(h.errText(e), true) } a = 'wa-open' }
    if (a === 'wa-open') {
      ready = null; tab = 'chats'; await open(id); document.querySelectorAll('dialog[open]').forEach(d => d.close()); if (location.hash !== '#whatsapp') location.hash = 'whatsapp'; else render(); return }
    if (a === 'wa-mode') {
      if (id === P.settings.mode) return;
      if (id === 'on' && !confirm('Switch on? The AI will answer people who write, and the messages you switched on will go out by themselves. Nothing goes to anyone for things that happened before now, except payments due today or later.')) return;
      return change('wa_save_settings', { p: { mode: id } }, 'WhatsApp is now ' + MODE[id][0].toLowerCase() + '.');
    }
    if (a === 'wa-set') { const [k, v] = id.split(':'); if (k === 'invoice_send' && v === 'auto' && !confirm('Send each new invoice by itself, without your tap?')) return; return change('wa_save_settings', { p: { [k]: v } }, 'Saved.') }
    if (a === 'wa-rule') { const [c, on] = id.split(':'); return change('wa_rule', { p_code: c, p_on: on === '1' }, rule(c).label + (on === '1' ? ' is on.' : ' is off.')) }
    if (a === 'wa-person') return change('wa_chat_mode', { p_phone: id, p_mode: 'person' }, 'The AI stays out of this chat.');
    if (a === 'wa-ai') return change('wa_chat_mode', { p_phone: id, p_mode: 'ai' }, 'The AI answers their next message.');
    if (a === 'wa-private') { if (!confirm('Delete this chat\'s messages from the CRM and never read it again? The chat on your phone stays.')) return; chat = null; return change('wa_chat_mode', { p_phone: id, p_mode: 'private' }, 'Forgotten. It stays on your phone only.') }
    if (a === 'wa-optin') return change('wa_opt_in', { p_phone: id }, 'Saved that they said yes.');
    if (a === 'wa-cancel') return change('wa_cancel', { p_id: +id }, 'Cancelled.');
    if (a === 'wa-resume') { if (!confirm('Is WhatsApp on your phone working normally again?')) return; return change('wa_resume', {}, 'Sending can start again.') }
    if (a === 'wa-unpair') { if (!confirm('Disconnect the computer? WhatsApp is then switched off here.')) return; code = ''; return change('wa_unpair', {}, 'Disconnected.') }
    if (a === 'wa-code') { return run(async () => { code = await rpc('wa_new_code') }, 'Type the code on your computer.') }
    if (a === 'wa-try-clear') { tryLog = []; return render() }
    if (a === 'wa-invoice') { const i = P.invoices.find(x => x.id === id); if (!i || !confirm((i.sent ? 'Send invoice ' + i.no + ' again' : 'Send invoice ' + i.no) + ' for ' + rs(i.left) + ' to ' + i.client + ' on WhatsApp, ' + ph(i.phone) + '?')) return; return change('wa_send_invoice', { p_invoice: id }, 'Invoice ' + i.no + ' is on its way.') }
    if (a === 'wa-pdf') return see(id);
  }
  async function see(id) {
    const w = window.open('', '_blank');           // opened first, or a tablet blocks it
    try { pdf ||= await import('./invoice-pdf.js'); const d = await rpc('wa_invoice_view', { p_invoice: id }), url = URL.createObjectURL(new Blob([pdf.makeInvoice(d)], { type: 'application/pdf' })); if (w) w.location = url; else location.href = url; setTimeout(() => URL.revokeObjectURL(url), 600000) }
    catch (e) { w?.close(); toast(h.errText(e), true) }
  }
  document.addEventListener('submit', async e => {
    const f = e.target;
    if (f.dataset.waText) { e.preventDefault(); const c = f.dataset.waText; return change('wa_save_text', { p_rule: c, p_lang: lang, p_body: f.elements.body.value, p_ok: true }, rule(c).label + ' approved in ' + LN[lang] + '.') }
    if (f.id === 'f-wa-reply' && ready) {
      e.preventDefault(); const b = $('#wa-body').value, r = ready; if (/\{[^}]*\}/.test(b)) return toast('Fill every blank in the message first.', true);
      return run(async () => { await rpc('wa_send_ready', { p_phone: chat, p_rule: r.rule, p_body: b, p_lang: r.lang, p_item: r.item }); ready = null; await open(chat, true) }, 'On its way.');
    }
    if (f.id === 'f-wa-review') { e.preventDefault(); return change('wa_save_settings', { p: { review_link: $('#wa-review').value.trim() } }, 'Saved.') }
    if (f.id === 'f-wa-reply') { e.preventDefault(); const at = $('#wa-at').value; return change('wa_reply', { p_phone: chat, p_body: $('#wa-body').value, p_at: at ? at + ':00+05:30' : null }, at ? 'Saved. It goes at that time if the computer is on.' : 'On its way.') }
    if (f.id === 'f-wa-facts') { e.preventDefault(); return change('wa_save_settings', { p: { facts: $('#wa-facts').value } }, 'The AI uses this from now on.') }
    if (f.id === 'f-wa-seller') { e.preventDefault(); return change('wa_save_settings', { p: { seller: { ...Object.fromEntries(new FormData(f)), approved: true } } }, 'Invoice details approved.') }
    if (f.id === 'f-wa-try') {
      e.preventDefault(); const t = $('#wa-try').value.trim(); if (!t || busyTry) return; tryLog.push({ who: 'customer', text: t }); busyTry = true; render();
      try {
        const { data } = await sb.auth.getSession(), r = await fetch(h.url.replace(/\/$/, '') + '/functions/v1/crm-whatsapp', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + data.session.access_token }, body: JSON.stringify({ action: 'try', messages: tryLog.map(m => ({ who: m.who === 'customer' ? 'customer' : 'assistant', text: m.text })) }) });
        const j = await r.json(); if (!j.ok) throw new Error(j.error);
        tryLog.push({ who: 'ai', text: j.opt_out ? '(They would be taken off WhatsApp messages.)' : j.reply, note: j.handoff ? 'Passed to you: ' + j.reason : '' });
      } catch (x) { tryLog.pop(); toast(h.errText(x), true) }
      busyTry = false; render();
    }
  });
  document.addEventListener('input', e => { const k = e.target.dataset?.waAsk; if (k !== undefined && ready) { ready.asks[k].value = e.target.value; $('#wa-body').value = fill() } });
  document.addEventListener('change', e => {
    const t = e.target; if (t.id === 'wa-pick') return draft(t.value); if (t.id === 'wa-pick-lang') return draft(ready.rule, t.value, ready.item); if (t.id === 'wa-pick-item') return draft(ready.rule, ready.lang, t.value);
    const k = t.dataset?.waCheck; if (k) change('wa_save_settings', { p: { [k]: e.target.checked } }, 'Saved.') });

  // small parts for the lead and client windows
  const card = phone => {
    if (!P) return ''; const c = P.chats.find(x => x.phone === phone && x.mode !== 'private');
    return '<div class="pan"><h3>WhatsApp</h3>' + (c ? '<p class="note" style="margin-top:0">' + esc((c.last_kind && c.last_kind !== 'in' ? KIND[c.last_kind] + ': ' : '') + (c.last || 'No messages yet')) + '</p><div class="acts">' + btn('wa-open', phone, 'Open the chat', 'o') + '</div>' : '<p class="empty">No WhatsApp chat yet.</p><div class="acts">' + btn('wa-start', phone, 'Send a ready message', 'o') + '</div>') + (c?.stopped ? '<p class="warn">Asked for no more messages.</p>' : c?.opted_in ? '' : '<div class="acts" style="margin-top:8px">' + btn('wa-optin', phone, 'They said yes to WhatsApp messages', 'o') + '</div>') + '</div>';
  };
  return { load, render, act, card, get ok() { return !!P } };
};
