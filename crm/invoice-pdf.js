// Makes a one or more page A4 invoice as a PDF, from what the CRM holds. No library and no font files.
// The same file runs in the CRM page (to look at an invoice) and in the crm-whatsapp function (to send it),
// so what Bala sees is what the client gets. Every figure comes in ready from the database.

const W = { // letter widths of the PDF's built-in Helvetica, characters 32 to 126
  r: '278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584'.split(' ').map(Number),
  b: '278 333 474 556 556 889 722 238 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 333 333 584 584 584 611 975 722 722 722 722 667 611 778 722 278 556 722 611 833 722 778 667 778 722 667 611 722 667 944 667 667 611 333 278 333 584 556 333 556 611 556 611 556 333 611 611 278 278 556 278 889 611 611 611 611 389 556 333 611 556 778 556 556 500 389 280 389 584'.split(' ').map(Number),
};
const plain = v => String(v ?? '').replace(/₹\s*/g, 'Rs. ').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2010-\u2015]/g, '-').replace(/\u2026/g, '...').replace(/[\u00a0\s]+/g, ' ')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
export function needEnglish(data) {
  const c = data.client || {}, all = [c.business, c.contact, c.address, c.area, c.city, ...(data.items || []).map(i => i.text), ...Object.values(data.seller || {})];
  return all.map(plain).filter(t => /[^\x20-\x7e]/.test(t));
}
const width = (t, size, f) => [...t].reduce((n, ch) => n + (W[f][ch.charCodeAt(0) - 32] || 556), 0) * size / 1000;
const wrap = (t, size, f, max) => {
  const out = []; let line = '';
  for (let word of plain(t).split(' ')) {
    while (width(word, size, f) > max) { let n = word.length; while (width(word.slice(0, n), size, f) > max) n--; if (line) { out.push(line); line = ''; } out.push(word.slice(0, n)); word = word.slice(n); }
    const next = line ? line + ' ' + word : word;
    if (width(next, size, f) > max) { out.push(line); line = word; } else line = next;
  }
  if (line) out.push(line);
  return out;
};
const money = p => { const r = String(Math.floor(p / 100)), h = r.length > 3 ? r.slice(0, -3).replace(/(\d)(?=(\d\d)+$)/g, '$1,') + ',' + r.slice(-3) : r; return 'Rs. ' + h + (p % 100 ? '.' + String(p % 100).padStart(2, '0') : ''); };
export const formatMoney = money;

export function makeInvoice(d) {
  const bad = needEnglish(d);
  if (bad.length) throw new Error('Write this in English letters first, because the invoice cannot print it: ' + bad[0]);
  const L = 48, R = 547, pages = []; let ops, y, links;
  const page = () => { ops = []; links = []; pages.push({ ops, links }); y = 794; };
  const color = c => (parseInt(c.slice(0, 2), 16) / 255).toFixed(3) + ' ' + (parseInt(c.slice(2, 4), 16) / 255).toFixed(3) + ' ' + (parseInt(c.slice(4, 6), 16) / 255).toFixed(3);
  const text = (t, x, yy, size = 10, f = 'r', c = '1E1B4B', right = false) => { t = plain(t); if (!t) return; if (right) x -= width(t, size, f);
    ops.push('BT /' + (f === 'b' ? 'F2' : 'F1') + ' ' + size + ' Tf ' + color(c) + ' rg ' + x.toFixed(2) + ' ' + yy.toFixed(2) + ' Td (' + t.replace(/([\\()])/g, '\\$1') + ') Tj ET'); };
  const box = (x, yy, w, h, c) => ops.push(color(c) + ' rg ' + [x, yy, w, h].map(n => n.toFixed(2)).join(' ') + ' re f');
  const line = (yy, c = 'D9D6EE') => ops.push(color(c) + ' RG 0.8 w ' + L + ' ' + yy.toFixed(2) + ' m ' + R + ' ' + yy.toFixed(2) + ' l S');
  const need = h => { if (y - h < 70) { page(); return true; } return false; };
  const s = d.seller || {}, c = d.client || {}, soft = '5B5780';

  page();
  // the logo: four shapes, as on the website
  box(L, 762, 32, 32, 'EEF0FF'); box(L + 5, 779, 10, 10, '1E1B4B'); box(L + 17, 779, 10, 10, 'F59E0B'); box(L + 5, 767, 22, 9, '14B8A6');
  text(s.name, L + 42, 780, 15, 'b'); text(s.owner ? 'Run by ' + s.owner : '', L + 42, 766, 9, 'r', soft);
  text('INVOICE', R, 776, 22, 'b', '4338CA', true);
  y = 742; line(y); y -= 20;
  const top = y; let left = y, right = y;
  text('From', L, left, 9, 'b', soft); left -= 14;
  for (const t of [...wrap(s.address, 9.5, 'r', 220), s.phone && 'WhatsApp ' + s.phone, s.email, s.udyam && 'Udyam ' + s.udyam, s.gstin && 'GSTIN ' + s.gstin].filter(Boolean)) { text(t, L, left, 9.5); left -= 13; }
  text('Bill to', 300, right, 9, 'b', soft); right -= 14;
  for (const [t, f] of [...wrap(c.business, 11, 'b', 245).map(t => [t, 'b']), ...(c.contact && c.contact !== c.business ? wrap(c.contact, 9.5, 'r', 245).map(t => [t, 'r']) : []),
    ...wrap([c.address, c.area, c.city].filter((v, i, a) => v && a.indexOf(v) === i).join(', '), 9.5, 'r', 245).map(t => [t, 'r']), [c.phone, 'r'], c.gstin ? ['GSTIN ' + c.gstin, 'r'] : null].filter(x => x && x[0])) { text(t, 300, right, f === 'b' ? 11 : 9.5, f); right -= 13; }
  y = Math.min(left, right, top - 60) - 10;
  box(L, y - 26, R - L, 34, 'F4F3FF');
  [['Invoice number', d.no], ['Invoice date', d.issued], ['Due date', d.due], ['For', d.period]].filter(x => x[1]).forEach(([k, v], i) => { const x = L + 10 + [0, 110, 215, 320][i]; text(k, x, y - 5, 8, 'r', soft); text(String(v), x, y - 18, i === 3 ? 9 : 10.5, 'b'); });
  y -= 50;
  const head = () => { box(L, y - 7, R - L, 21, '1E1B4B'); text('Description', L + 10, y, 9.5, 'b', 'FFFFFF'); text('Qty', 368, y, 9.5, 'b', 'FFFFFF', true); text('Price', 452, y, 9.5, 'b', 'FFFFFF', true); text('Amount', R - 10, y, 9.5, 'b', 'FFFFFF', true); y -= 24; };
  head();
  for (const it of d.items || []) {
    const rows = wrap(it.text, 10, 'r', 270); if (need(rows.length * 13 + 12)) head();
    text(String(Number(it.qty)), 368, y, 10, 'r', undefined, true); text(money(it.price), 452, y, 10, 'r', undefined, true); text(money(it.total), R - 10, y, 10, 'r', undefined, true);
    rows.forEach((t, i) => text(t, L + 10, y - i * 13, 10)); y -= (rows.length - 1) * 13 + 9; line(y); y -= 16;
  }
  need(150); y -= 4;
  const sum = (k, v, bold) => { text(k, 380, y, bold ? 11.5 : 10, bold ? 'b' : 'r'); text(v, R - 10, y, bold ? 11.5 : 10, bold ? 'b' : 'r', undefined, true); y -= bold ? 20 : 16; };
  if (d.discount || d.tax) sum('Subtotal', money(d.subtotal));
  if (d.discount) sum('Discount', '- ' + money(d.discount));
  if (d.tax_bp) sum('GST ' + d.tax_bp / 100 + '%', money(d.tax));
  sum('Total', money(d.total), !d.paid);
  if (d.paid) { sum('Paid', '- ' + money(d.paid)); sum('Left to pay', money(d.left), true); }
  y -= 8; need(110);
  if (d.left > 0) {
    box(L, y - 58, R - L, 70, 'F4F3FF'); text('How to pay', L + 12, y - 6, 11, 'b');
    text('By UPI, with any app' + (s.upi ? ', to ' + s.upi : '') + '. Write the invoice number in the note.', L + 12, y - 22, 9.5);
    const url = 'https://sivarathricreativespace.in/pay/'; text(url, L + 12, y - 36, 9.5, 'b', '4338CA'); links.push([L + 12, y - 39, L + 12 + width(url, 9.5, 'b'), y - 26, url]);
    text('Check the payee name before you enter your PIN. We never ask for your PIN, OTP or card details.', L + 12, y - 50, 8.5, 'r', soft); y -= 78;
  } else { text('Paid in full. Thank you.', L, y - 6, 11, 'b', '0D6B3C'); y -= 28; }
  if (!d.tax_bp) { text('We are not registered for GST at present, so no GST is added.', L, y, 8.5, 'r', soft); y -= 13; }
  for (const t of wrap(s.note, 8.5, 'r', R - L)) { text(t, L, y, 8.5, 'r', soft); y -= 12; }
  text('Terms: https://sivarathricreativespace.in/terms/', L, y, 8.5, 'r', soft);
  pages.forEach((p, i) => { ops = p.ops; text(plain(s.name) + ', invoice ' + d.no, L, 36, 8, 'r', soft); text('Page ' + (i + 1) + ' of ' + pages.length, R, 36, 8, 'r', soft, true); });

  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
    '<< /Title (Invoice ' + Number(d.no) + ') /Producer (Sivarathri Creative Space CRM) >>'], kids = [];
  for (const p of pages) {
    const body = p.ops.join('\n'), n = objs.length + 1; objs.push('<< /Length ' + body.length + ' >>\nstream\n' + body + '\nendstream');
    const an = p.links.map(([a, b, x, yy, u]) => '<< /Type /Annot /Subtype /Link /Border [0 0 0] /Rect [' + [a, b, x, yy].map(v => v.toFixed(1)).join(' ') + '] /A << /S /URI /URI (' + u + ') >> >>').join(' ');
    objs.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ' + n + ' 0 R /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >>' + (an ? ' /Annots [' + an + ']' : '') + ' >>'); kids.push(objs.length + ' 0 R');
  }
  objs[1] = '<< /Type /Pages /Count ' + pages.length + ' /Kids [' + kids.join(' ') + '] >>';
  let out = '%PDF-1.4\n'; const at = [];
  objs.forEach((o, i) => { at.push(out.length); out += (i + 1) + ' 0 obj\n' + o + '\nendobj\n'; });
  const x = out.length; out += 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n' + at.map(n => String(n).padStart(10, '0') + ' 00000 n \n').join('') + 'trailer\n<< /Size ' + (objs.length + 1) + ' /Root 1 0 R /Info 5 0 R >>\nstartxref\n' + x + '\n%%EOF\n';
  return Uint8Array.from(out, ch => ch.charCodeAt(0));
}
