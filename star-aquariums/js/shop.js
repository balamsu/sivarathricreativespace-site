/* STAR Aquariums & Pets: the shop's own details and products.
   mode: 'practice'  every page works in this browser only, with sample orders, so the shop can try it
         'whatsapp'  for the public before there is a database: orders go to WhatsApp, no accounts and no admin panel
         'server'    for the public with the back end: orders are saved, tracked and managed in admin.html */
window.SHOP = {
  mode: 'server',
  server: { url: 'https://fwhjqlxgjskfmowvwdnr.supabase.co', key: 'sb_publishable_f3XYNzkVzcHa68Q6PM5kQQ_MaH98NI-' }, // the shop's database and its public key (never the secret key)
  accounts: false,                  // customer sign-in by an emailed code, in 'server' mode. Set to true once the shop's mail sender works. Guests can order without it
  name: 'STAR Aquariums & Pets',
  whatsapp: '919398482188',         // country code + number, digits only
  phone: '9398482188',
  instagram: 'starpetsNellore9398',
  place: 'Nellore District, Andhra Pradesh 524002',
  opens: 9, closes: 21,             // every day, India time
  /* where orders are sent: the start of the PIN code. charge null means the shop tells the customer */
  areas: [{ prefix: '50', name: 'Telangana', charge: null }, { prefix: '51', name: 'Andhra Pradesh', charge: null }, { prefix: '52', name: 'Andhra Pradesh', charge: null }, { prefix: '53', name: 'Andhra Pradesh', charge: null }],
  /* Staff can change these in the admin panel. Anything empty stays hidden from customers. */
  settings: {
    street: '', complaints: '', returns: '', offer: '',
    freeOver: 0,                    // orders of this much or more go free where an area has a charge. 0 = never
    cod: false, pickup: true,
    online: false,                  // online payment: stays off until the shop has its own payment account
    cats: [{ id: 'combo', name: 'Aquarium combos' }, { id: 'imported', name: 'Imported tanks' }, { id: 'fish', name: 'Fish' }]
  }
};
{
  const combo = ['Tank', 'Top filter', 'Light', 'Decorative stones', 'Fish food', 'Fishing net', 'Medicine', '3 to 5 pairs of fish'];
  const imported = ['Tank', 'Filter', 'Light', 'Decorative stones', 'Fish food', 'Fishing net', 'Medicine', '4 pairs of fish', '1 live plant'];
  const p = (id, cat, size, unit, name, price, box, about, specs) => ({ id, cat, size, unit, name, price, was: null, stock: null, box, about, specs, photos: [], hidden: false });
  const c = (n, price) => p('c' + n, 'combo', n, 'inch', `${n} inch aquarium combo`, price, combo, 'A full aquarium set-up in one box. The filter sits on top of the tank, and the fish, food and medicine come with it.', [['Tank size', `${n} inch`], ['Filter', 'Top filter'], ['Fish', '3 to 5 pairs, by tank size']]);
  const i = (n, price) => p('i' + n, 'imported', n, 'litre', `${n} litre imported tank`, price, imported, 'An imported tank with its filter and light, sent with fish and a live plant to start it off.', [['Water capacity', `${n} litres`], ['Fish', '4 pairs'], ['Live plants', '1']]);
  window.PRODUCTS = [c(12, 999), c(15, 1800), c(18, 2100), c(20, 2500), c(25, 3000), i(10, 2000), i(20, 2800), i(30, 3800), i(60, 4800), i(80, 5800)];
}
/* fish: the groups in the list, and what the tank-mates letter means */
window.FISH_KINDS = [['live', 'Livebearers'], ['gold', 'Goldfish and koi'], ['laby', 'Bettas and gouramis'], ['tetra', 'Tetras and pencilfish'], ['barb', 'Barbs'], ['danio', 'Danios and rasboras'], ['shark', 'Sharks and algae eaters'], ['rain', 'Rainbowfish'], ['angel', 'Angelfish and discus'], ['cich', 'American and Asian cichlids'], ['afri', 'African cichlids'], ['cat', 'Catfish and plecos'], ['loach', 'Loaches'], ['kill', 'Killifish and ricefish'], ['odd', 'Monster and unusual fish'], ['puff', 'Puffers'], ['inv', 'Shrimps, snails and crayfish'], ['sea', 'Marine fish']];
window.FISH_MATES = { P: 'Peaceful', G: 'Peaceful, likes a group of its own kind', T: 'Can guard its own space', A: 'Aggressive', E: 'Eats smaller fish', S: 'Best kept alone' };
window.FISH_WATER = { fresh: 'Freshwater', brackish: 'Brackish', marine: 'Marine' };
/* made to order: no fixed price, the customer asks for a quote */
window.BUILDS = [
  { id: 'sump', name: 'Sump tanks and big custom aquariums', short: 'Custom tanks', line: 'Large tanks made to your measurements, with the filter hidden in a sump underneath.', ask: 'Length, width and height you have room for' },
  { id: 'pond', name: 'Outdoor ponds', short: 'Ponds', line: 'Fish and koi ponds built at your place, with sump filtration included.', ask: 'Rough length, width and depth' },
  { id: 'fountain', name: 'Water fountains', short: 'Fountains', line: 'Designed for your home or property and installed there.', ask: 'Height, and where it will stand' }
];
