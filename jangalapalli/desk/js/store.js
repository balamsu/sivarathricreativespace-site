/* The one price rule, used by every screen. The practice store is not here: this desk works only on the real database. */
window.STORE = (() => {
  function split(h, set) { if (h.pay > 0) return { farmer: +h.price || 0, transport: 0, platform: Math.round((h.pay - (+h.price || 0)) * 100) / 100, pay: +h.pay, own: true }; const f = +h.price || 0, t = Math.round((+set.transportPerKg || 0) * (window.CROP[h.crop]?.wt || 1) * 100) / 100, pay = f ? Math.ceil(f + t + f * (+set.platformPercent || 0) / 100) : 0; return { farmer: f, transport: f ? t : 0, platform: Math.round((pay - f - (f ? t : 0)) * 100) / 100, pay }; }
  return { split };
})();
