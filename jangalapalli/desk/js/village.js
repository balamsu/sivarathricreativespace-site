/* Everything that belongs to ONE village lives in this file.
   For the next village: copy the site, change this file, keep the rest. */
window.VILLAGE = {
  slug: 'jangalapalli',
  name: 'Jangalapalli', nameTe: 'జంగాలపల్లి',
  orderPrefix: 'JP',
  timeZone: 'Asia/Kolkata',

  firstFarm: {
    id: 'sivarathri-farms', name: 'Sivarathri Farms', nameTe: 'శివరాత్రి ఫార్మ్స్',
    crops: ['rice'],
    line: 'The first farm on this site, beside Jangalapalli village. It grows rice.',
    lineTe: 'ఈ సైట్‌లో మొదటి పొలం, జంగాలపల్లి పక్కనే. ఇక్కడ వరి పండిస్తారు.'
  },

  hub: { name: 'Naidupeta', nameTe: 'నాయుడుపేట', driveMinutes: 23 },
  point: {
    name: 'Naidupeta morning stall', nameTe: 'నాయుడుపేట ఉదయం స్టాల్',
    note: 'exact place to be fixed', noteTe: 'స్థలం ఇంకా ఖరారు కాలేదు'
  },

  /* 24-hour India time. The farmer call is the evening before, so farmers pick only what is ordered. */
  times: { call: '17:00', cutoff: '21:00', collectFrom: '03:00', collectTo: '06:00', saleFrom: '08:00', saleTo: '10:00' },

  /* Starting values. The desk can change these in Settings. */
  settings: {
    transportPerKg: 3,        // added to each kg; from the plan's 400 kg example
    platformPercent: 10,      // share on top of the farmer's price; a suggestion
    vehicleCost: 1200,        // per morning; an estimate, not a quote
    minimumLoad: 200,         // kg below which a goods auto is suggested
    crateKg: 20,              // kg in one crate; an estimate
    /* what the stall does with an item: 'on' (the default), 'soon' = spot shown, not sold yet, 'hidden' = no spot */
    state: { milk: 'soon', curd: 'soon', eggs: 'soon', chicken: 'hidden', fish: 'hidden' },
    model: 'buy',             // 'buy': farmers are paid for all accepted kg. 'commission': paid for what sells
    prices: {}                // the coordinator sets the real ones
  },
  sample: { farmers: [], harvests: [], orders: [] }
};
