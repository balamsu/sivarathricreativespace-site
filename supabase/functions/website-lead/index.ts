// Sivarathri Creative Space: website enquiry form -> CRM lead.
// Supabase Edge Function "website-lead". Paste this whole file into the dashboard editor.
//
// What it does with each enquiry from sivarathricreativespace.in:
//   - checks the fields, turns the phone into +91XXXXXXXXXX
//   - new phone: adds a lead (source website, stage new, follow-up today) and a note with the details
//   - phone already a lead: adds a note to that lead, changes nothing else
//     (if the WhatsApp box is ticked and the lead had no answer yet, marks consent granted)
//   - phone already a client: adds a note to that client
//   - quietly drops obvious bots (hidden field filled, sent too fast) and limits how often one
//     visitor or the whole site can send
//
// Settings: none to add. It uses the project's own URL and secret key, which Supabase gives every
// function automatically. Turn OFF "Verify JWT" for this function, because website visitors
// are not logged in. Nothing secret is in this file.

const ALLOWED_ORIGINS = [
  'https://sivarathricreativespace.in',
  'https://www.sivarathricreativespace.in',
];

const TYPES: Record<string, string> = {
  'Dairy or milk delivery': 'dairy',
  'Restaurant or cloud kitchen': 'restaurant',
  'Kirana or grocery': 'grocery',
  'Bakery or sweet shop': 'bakery',
  'Other retail': 'retail',
  'Something else': 'other',
};
const PACKAGES = ['Not sure yet', 'Starter', 'Growth', 'Full suite'];
const NEEDS: Record<string, string> = {
  'Website': 'website',
  'CRM': 'crm',
  'WhatsApp automation': 'whatsapp',
  'Order collection': 'orders',
  'AI call answering': 'call_agent',
  'Delivery app': 'delivery_app',
};

const PER_VISITOR = { max: 5, windowMs: 10 * 60 * 1000 }; // 5 sends per 10 minutes from one address
const SITE_PER_HOUR = 30;                                   // new website leads per hour, whole site
const REPEAT_QUIET_MS = 10 * 60 * 1000;                     // same phone again within 10 min: no new note
const MIN_FILL_MS = 1500;                                   // faster than this is a bot

type Env = { url: string; key: string; now?: () => number };
type Json = Record<string, unknown>;

// ---------- input checks ----------

export function normalisePhone(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let d = raw.replace(/[^0-9+]/g, '');
  if (d.startsWith('+')) { if (!d.startsWith('+91')) return null; d = d.slice(3); }
  d = d.replace(/\+/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  else if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  if (!/^[6-9][0-9]{9}$/.test(d)) return null;
  return '+91' + d;
}

function text(v: unknown, max: number): string {
  if (typeof v !== 'string') return '';
  // drop control characters except new lines, squeeze spaces, cut to length
  return v.replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, ' ').replace(/[ \t]+/g, ' ').trim().slice(0, max);
}

export type Enquiry = {
  name: string; business: string; phone: string; email: string; type: string; typeCode: string;
  pack: string; needs: string[]; services: string[]; city: string; message: string; whatsappOk: boolean;
};

export function checkEnquiry(b: Json): { ok: true; e: Enquiry } | { ok: false; error: string } {
  const name = text(b.name, 80), business = text(b.business, 120);
  if (!name || !business) return { ok: false, error: 'Please add your name and business name.' };
  const phone = normalisePhone(b.phone);
  if (!phone) return { ok: false, error: 'Please give a 10-digit Indian mobile number.' };
  const email = text(b.email, 120);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: 'Please check your email address.' };
  const type = typeof b.type === 'string' && TYPES[b.type] ? b.type : 'Something else';
  const pack = typeof b.package === 'string' && PACKAGES.includes(b.package) ? b.package : 'Not sure yet';
  const needs = Array.isArray(b.needs) ? [...new Set(b.needs.filter((x): x is string => typeof x === 'string' && x in NEEDS))] : [];
  return { ok: true, e: {
    name, business, phone, email, type, typeCode: TYPES[type], pack, needs,
    services: needs.map(n => NEEDS[n]), city: text(b.city, 60), message: text(b.message, 2000),
    whatsappOk: b.whatsapp_ok === true,
  } };
}

export function noteBody(e: Enquiry, again: boolean): string {
  return [
    again ? 'Website enquiry again (lead details left as they were).' : 'Website enquiry.',
    'Name: ' + e.name,
    'Business: ' + e.business,
    e.email ? 'Email: ' + e.email : '',
    'Type: ' + e.type,
    'Package: ' + e.pack,
    e.needs.length ? 'Needs: ' + e.needs.join(', ') : '',
    e.city ? 'Town or city: ' + e.city : '',
    'WhatsApp box: ' + (e.whatsappOk ? 'ticked, OK to message on WhatsApp' : 'not ticked'),
    e.message ? 'Message: ' + e.message : '',
  ].filter(Boolean).join('\n');
}

function indiaToday(ms: number): string {
  return new Date(ms + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
}

// ---------- database (Supabase REST, as the server) ----------

function db(env: Env) {
  const h: Record<string, string> = { apikey: env.key, 'Content-Type': 'application/json' };
  if (env.key.startsWith('eyJ')) h.Authorization = 'Bearer ' + env.key; // legacy service_role key
  const call = async (path: string, init: RequestInit = {}, extra: Record<string, string> = {}) => {
    const r = await fetch(env.url + '/rest/v1/' + path, { ...init, headers: { ...h, ...extra } });
    const t = await r.text();
    if (!r.ok) throw new Error('db ' + r.status + ' ' + path.split('?')[0] + ': ' + t.slice(0, 300));
    return { r, data: t ? JSON.parse(t) : null };
  };
  return {
    get: (p: string) => call(p).then(x => x.data as Json[]),
    count: async (p: string) => {
      const { r } = await call(p, { method: 'HEAD' }, { Prefer: 'count=exact', Range: '0-0' });
      return Number((r.headers.get('content-range') || '*/0').split('/')[1]) || 0;
    },
    insert: (table: string, row: Json, prefer = 'return=representation') =>
      call(table, { method: 'POST', body: JSON.stringify(row) }, { Prefer: prefer }).then(x => (x.data || []) as Json[]),
    patch: (p: string, row: Json) => call(p, { method: 'PATCH', body: JSON.stringify(row) }, { Prefer: 'return=minimal' }),
  };
}

export async function saveEnquiry(e: Enquiry, env: Env): Promise<'new' | 'repeat' | 'repeat-quiet' | 'client' | 'busy'> {
  const now = (env.now || Date.now)();
  const d = db(env);
  const ph = encodeURIComponent(e.phone);

  const client = await d.get('clients?select=id&phone=eq.' + ph);
  if (client.length) {
    await d.insert('activities', { client_id: client[0].id, kind: 'note', body: noteBody(e, true), agent: 'website' }, 'return=minimal');
    return 'client';
  }

  const existing = await d.get('leads?select=id,consent_status&phone=eq.' + ph);
  if (!existing.length) {
    const since = new Date(now - 3600 * 1000).toISOString();
    const lastHour = await d.count('leads?select=id&created_by_agent=eq.website&created_at=gte.' + encodeURIComponent(since));
    if (lastHour >= SITE_PER_HOUR) return 'busy';
    const rows = await d.insert('leads?on_conflict=phone', {
      phone: e.phone,
      business_name: e.business,
      owner_name: e.name,
      business_type: e.typeCode,
      area: e.city || 'Not given',
      city: e.city || 'Not given',
      language: 'en',
      source: 'website',
      source_detail: 'Website form' + (e.pack !== 'Not sure yet' ? ', package ' + e.pack : ''),
      stage: 'new',
      consent_status: e.whatsappOk ? 'granted' : 'unknown',
      interested_services: e.services,
      next_follow_up_on: indiaToday(now),
      created_by_agent: 'website',
    }, 'return=representation,resolution=ignore-duplicates');
    if (rows.length) {
      await d.insert('activities', { lead_id: rows[0].id, kind: 'note', body: noteBody(e, false), agent: 'website' }, 'return=minimal');
      return 'new';
    }
    // someone with this phone was added a moment ago: treat as a repeat
    existing.push(...await d.get('leads?select=id,consent_status&phone=eq.' + ph));
  }

  const lead = existing[0];
  const recentSince = new Date(now - REPEAT_QUIET_MS).toISOString();
  const recent = await d.count('activities?select=id&agent=eq.website&lead_id=eq.' + lead.id + '&happened_at=gte.' + encodeURIComponent(recentSince));
  if (recent > 0) return 'repeat-quiet';
  await d.insert('activities', { lead_id: lead.id, kind: 'note', body: noteBody(e, true), agent: 'website' }, 'return=minimal');
  if (e.whatsappOk && (lead.consent_status === 'unknown' || lead.consent_status === 'asked')) {
    await d.patch('leads?id=eq.' + lead.id, { consent_status: 'granted', consent_at: new Date(now).toISOString() });
  }
  return 'repeat';
}

// ---------- request handling ----------

const seen = new Map<string, number[]>();
function tooMany(ip: string, now: number): boolean {
  const list = (seen.get(ip) || []).filter(t => now - t < PER_VISITOR.windowMs);
  list.push(now);
  seen.set(ip, list);
  if (seen.size > 5000) seen.clear();
  return list.length > PER_VISITOR.max;
}

function cors(origin: string): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'content-type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

export async function handle(req: Request, env: Env): Promise<Response> {
  const origin = req.headers.get('origin') || '';
  const okOrigin = ALLOWED_ORIGINS.includes(origin);
  const reply = (status: number, body: Json) => new Response(JSON.stringify(body), {
    status, headers: { 'Content-Type': 'application/json', ...(okOrigin ? cors(origin) : {}) },
  });
  if (!okOrigin) return reply(403, { ok: false, error: 'Not allowed.' });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
  if (req.method !== 'POST') return reply(405, { ok: false, error: 'Use POST.' });

  const raw = await req.text();
  if (raw.length > 10000) return reply(413, { ok: false, error: 'Too long.' });
  let body: Json;
  try { body = JSON.parse(raw); } catch { return reply(400, { ok: false, error: 'Bad request.' }); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return reply(400, { ok: false, error: 'Bad request.' });

  // bots: hidden field filled in, or the form sent faster than a person can type. Pretend it worked.
  if (text(body.website, 200) || typeof body.t !== 'number' || body.t < MIN_FILL_MS) return reply(200, { ok: true });

  const now = (env.now || Date.now)();
  const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown';
  if (tooMany(ip, now)) return reply(429, { ok: false, error: 'Too many requests. Please try again in a few minutes.' });

  const c = checkEnquiry(body);
  if (!c.ok) return reply(400, { ok: false, error: c.error });

  try {
    const result = await saveEnquiry(c.e, env);
    if (result === 'busy') return reply(429, { ok: false, error: 'We are getting many requests right now.' });
    return reply(200, { ok: true });
  } catch (err) {
    console.error('website-lead save failed', err);
    return reply(500, { ok: false, error: 'Could not save right now.' });
  }
}

function secretKey(): string {
  const g = (n: string) => (globalThis as any).Deno?.env.get(n) || '';
  try {
    const keys = JSON.parse(g('SUPABASE_SECRET_KEYS') || '{}');
    if (keys && typeof keys.default === 'string' && keys.default) return keys.default;
  } catch { /* fall back to the legacy key */ }
  return g('SUPABASE_SERVICE_ROLE_KEY');
}

if ((globalThis as any).Deno?.serve) {
  (globalThis as any).Deno.serve((req: Request) =>
    handle(req, { url: (globalThis as any).Deno.env.get('SUPABASE_URL') || '', key: secretKey() }));
}
