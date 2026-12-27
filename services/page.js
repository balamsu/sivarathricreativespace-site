/* Fills prices from prices.js and runs the order form. The form saves to the same place as the home page form. */
/* small-screen menu: closes on a link, a tap outside or Escape */
(function () {
  const menu = document.querySelector('header .menu');
  if (menu) {
    document.addEventListener('click', e => { if (menu.open && (!menu.contains(e.target) || e.target.closest('a'))) menu.open = false; });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && menu.open) { menu.open = false; menu.querySelector('summary').focus(); } });
  }
})();

window.SCSPage = (function () {
  const LEAD_URL = 'https://yildgxcxmebvrclfkzlr.supabase.co/functions/v1/smooth-action';
  const WA = 'https://wa.me/919494891430?text=';
  const MAIL = 'balasubramanyamsivarathri@gmail.com';
  const NAMES = { starter: 'Starter', growth: 'Growth', full: 'Full suite' };
  const KEY = { 'Starter': 'starter', 'Growth': 'growth', 'Full suite': 'full' };
  const rs = n => '\u20B9' + Number(n).toLocaleString('en-IN');
  const live = () => /(^|\.)sivarathricreativespace\.in$/.test(location.hostname);
  const $ = id => document.getElementById(id);
  const val = id => $(id).value.trim();

  function price(code) { // "growth.setup", "growth.month" or "growth.half"
    const [k, f] = code.split('.'), p = (window.SCS_PRICES || {})[k];
    if (!p) return '';
    return rs(f === 'half' ? p.setup / 2 : p[f]);
  }
  function phoneOk(s) {
    let d = s.replace(/[^0-9+]/g, '');
    if (d.startsWith('+')) { if (!d.startsWith('+91')) return false; d = d.slice(3); }
    if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
    else if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
    return /^[6-9][0-9]{9}$/.test(d);
  }
  function waText(service, pack) {
    const k = KEY[pack];
    return 'Hi Sivarathri Creative Space, ' + (k ? 'I want to order: ' : 'I am interested in: ') + service + '.' +
      (k ? '\nPackage: ' + pack + ', ' + price(k + '.setup') + ' setup and ' + price(k + '.month') + ' a month' : '\nPlease send me a quote.');
  }

  function init(cfg) {
    const opened = Date.now();
    let sending = false, alone = '';
    document.querySelectorAll('[data-p]').forEach(e => { const t = price(e.dataset.p); if (t) e.textContent = t; });
    const form = $('orderform'), ok = $('ok'), pack = $('o-pack'), quick = $('wa-quick');
    const service = () => alone ? alone + ' on its own' : cfg.name;

    function show() {
      const k = KEY[pack.value];
      $('sum-name').textContent = k ? pack.value + ' package' : (alone ? alone + ' on its own' : cfg.ask ? cfg.name : 'Not sure yet');
      $('sum-price').textContent = k ? price(k + '.setup') : 'Ask for a quote';
      $('sum-more').textContent = k ? 'one-time, then ' + price(k + '.month') + ' a month. First payment ' + price(k + '.half') + ', after you accept the quote.' : 'We tell you the price before you decide anything.';
      quick.href = WA + encodeURIComponent(waText(service(), pack.value));
    }
    document.querySelectorAll('[data-pack]').forEach(a => a.addEventListener('click', () => {
      alone = a.dataset.alone || ''; pack.value = a.dataset.pack; show();
    }));
    pack.addEventListener('change', () => { if (KEY[pack.value]) alone = ''; show(); });
    show();

    const say = (bad, ...parts) => { ok.className = bad ? 'bad' : ''; ok.replaceChildren(...parts); };
    const link = (href, text) => Object.assign(document.createElement('a'), { href, textContent: text, target: '_blank', rel: 'noopener' });
    function message() {
      return waText(service(), pack.value) + '\nName: ' + val('o-name') + '\nBusiness: ' + val('o-biz') + '\nPhone: ' + val('o-phone') +
        (val('o-city') ? '\nTown: ' + val('o-city') : '') + (val('o-msg') ? '\nNotes: ' + val('o-msg') : '');
    }
    async function save(data) {
      const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 10000);
      try {
        const r = await fetch(LEAD_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data), signal: ctl.signal });
        const j = await r.json().catch(() => ({}));
        return r.ok && j.ok ? { ok: true } : { ok: false, error: r.status === 400 && j.error ? j.error : '' };
      } catch (e) { return { ok: false, error: '' }; } finally { clearTimeout(timer); }
    }
    form.addEventListener('submit', async e => {
      e.preventDefault();
      if (sending) return;
      const miss = ['o-name', 'o-biz', 'o-phone'].find(id => !val(id));
      if (miss) { say(true, 'Please add your name, business name and phone.'); $(miss).focus(); return; }
      if (!phoneOk(val('o-phone'))) { say(true, 'Please give a 10-digit Indian mobile number.'); $('o-phone').focus(); return; }
      const msg = message(), name = val('o-name'), btn = $('o-send');
      const byHand = [link(WA + encodeURIComponent(msg), 'Send it on WhatsApp'), ' or ', link('mailto:' + MAIL + '?subject=' + encodeURIComponent('Order: ' + service()) + '&body=' + encodeURIComponent(msg), 'send it by email'), '.'];
      if (!live()) { say(false, 'This is a preview, so nothing was sent. On the website, this request is saved in your CRM as a new lead.'); return; }
      sending = true; btn.disabled = true; say(false, 'Sending\u2026');
      const res = await save({
        name, business: val('o-biz'), phone: val('o-phone'), email: '', city: val('o-city'), type: $('o-type').value, package: pack.value,
        needs: cfg.needs, message: 'Order from the page: ' + service() + (val('o-msg') ? '\n' + val('o-msg') : ''),
        whatsapp_ok: $('o-wa').checked, website: val('o-site'), t: Date.now() - opened
      });
      sending = false; btn.disabled = false;
      if (res.ok) {
        say(false, 'Thanks, ' + name + '. We have your request and nothing has been charged. We send your quote within two working days. For a faster reply: ', ...byHand);
        ['o-name', 'o-biz', 'o-phone', 'o-city', 'o-msg'].forEach(id => { $(id).value = ''; }); $('o-wa').checked = false;
      } else if (res.error) say(true, res.error);
      else say(true, 'We could not save your request just now, so nothing has been sent yet. ', ...byHand);
    });

    // phone bar: hide it while the order form is on screen
    const bar = $('bar');
    if (bar) {
      document.body.classList.add('hasbar');
      if ('IntersectionObserver' in window) new IntersectionObserver(es => bar.classList.toggle('off', es[0].isIntersecting)).observe($('order'));
    } else document.body.classList.remove('hasbar');
  }
  return { init, price, phoneOk, waText };
})();
