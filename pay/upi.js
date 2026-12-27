/* Builds the UPI payment link that the QR and the Pay button use. */
(function (g) {
  const PA = "bsivarathri@ybl";
  const PN = "Sivarathri Creative Space";
  function cleanNote(s) {
    return String(s || "").replace(/[^A-Za-z0-9 #\-\/.,]/g, " ").replace(/\s+/g, " ").trim().slice(0, 50);
  }
  function upiLink(amount, note) {
    const p = ["pa=" + PA, "pn=" + encodeURIComponent(PN)];
    const a = Number(amount);
    if (a > 0) p.push("am=" + a.toFixed(2));
    p.push("cu=INR");
    const n = cleanNote(note);
    if (n) p.push("tn=" + encodeURIComponent(n));
    return "upi://pay?" + p.join("&");
  }
  g.SCSUPI = { PA, PN, upiLink, cleanNote };
})(typeof window !== "undefined" ? window : globalThis);
