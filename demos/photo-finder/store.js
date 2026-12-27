/* Everything is kept in this browser (IndexedDB). If the browser blocks that, it is kept in memory until the page closes. */
const Store = (() => {
  const mem = { events: new Map(), photos: new Map() };
  let db = null;
  const ready = new Promise(done => {
    let r; try { r = indexedDB.open('find-my-photos', 1); } catch { return done(false); }
    r.onupgradeneeded = () => { r.result.createObjectStore('events', { keyPath: 'id' }); r.result.createObjectStore('photos', { keyPath: 'id' }).createIndex('event', 'event'); };
    r.onsuccess = () => { db = r.result; done(true); };
    r.onerror = r.onblocked = () => done(false);
  });
  const run = async (store, mode, fn) => { await ready; return new Promise((ok, no) => { const t = db.transaction(store, mode), q = fn(t.objectStore(store)); t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error); }); };
  const put = async (s, v) => { await ready; if (!db) return void mem[s].set(v.id, v); await run(s, 'readwrite', o => o.put(v)); };
  const get = async (s, id) => { await ready; return db ? run(s, 'readonly', o => o.get(id)) : mem[s].get(id); };
  const del = async (s, id) => { await ready; if (!db) return void mem[s].delete(id); await run(s, 'readwrite', o => o.delete(id)); };
  const events = async () => { await ready; return db ? run('events', 'readonly', o => o.getAll()) : [...mem.events.values()]; };
  const photos = async e => { await ready; const l = db ? await run('photos', 'readonly', o => o.index('event').getAll(e)) : [...mem.photos.values()].filter(p => p.event === e); return l.sort((a, b) => a.n - b.n); };
  const dropEvent = async id => { for (const p of await photos(id)) await del('photos', p.id); await del('events', id); };
  // Face data goes, photos stay.
  const eraseFaces = async e => { e.closed = true; e.codes = []; await put('events', e); for (const p of await photos(e.id)) { p.faces = []; await put('photos', p); } };
  const wipe = async () => { for (const e of await events()) await dropEvent(e.id); };
  return { put, get, del, events, photos, dropEvent, eraseFaces, wipe };
})();
