/* Browse-only page: what a visitor may know about this village. No prices, shares, costs, farmers' records or settings go in this file. */
window.VILLAGE = {
  slug: 'jangalapalli', name: 'Jangalapalli', nameTe: 'జంగాలపల్లి',
  hub: { name: 'Nellore', nameTe: 'నెల్లూరు', km: 82 },
  point: { name: 'Nellore morning stall', nameTe: 'నెల్లూరు ఉదయం స్టాల్', note: 'Gandhi Nagar, Nellore', noteTe: 'గాంధీ నగర్, నెల్లూరు' },
  collect: { name: 'The school in Jangalapalli', nameTe: 'జంగాలపల్లిలోని పాఠశాల' },       // where farmers bring their harvest
  times: window.VILLAGE_DB.times,   // set in config.js
  firstFarm: { name: 'Sivarathri Farms', nameTe: 'శివరాత్రి ఫార్మ్స్', crops: ['rice'], line: 'The first farm on this site, beside Jangalapalli village. It grows rice.', lineTe: 'ఈ సైట్‌లో మొదటి పొలం, జంగాలపల్లి పక్కనే. ఇక్కడ వరి పండిస్తారు.' },
  off: ['milk', 'curd', 'eggs', 'chicken', 'fish']       // not shown yet
};
