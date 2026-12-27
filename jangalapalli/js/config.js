/* The shop's database. stage says what the site does.
   Both values are in Supabase under Project Settings, API Keys. Use the PUBLISHABLE key (sb_publishable_...), which is made to be public.
   Never put a secret or service_role key here: everyone who opens the site can read this file. */
window.VILLAGE_DB = {
  /* what the site does:
     'practice' = samples, saved only in this browser. For trying things out, never for the public address
     'browse'   = look around only
     'team'     = the same for visitors, plus Village desk and My stall for people who sign in. Customers cannot order, sign up or book
     'open'     = customers order, through the bot check. Without the turnstile key below it stays 'team' */
  stage: 'team',
  url: 'https://yildgxcxmebvrclfkzlr.supabase.co',                       // https://<project>.supabase.co
  key: 'sb_publishable_39B7u2-ifUxtIHyVr3PDDQ_qSj8NrxN',                       // sb_publishable_...
  turnstile: '',                 // the bot check's SITE key (public). Empty only for the team's own trial: then forms go straight to the database
  desk: '/jangalapalli/desk/',                      // address of the village desk, '/jangalapalli/desk/'. Empty: the Village desk link is hidden. My stall stays here either way
  listing: false,                // false: nothing can be listed. My stall's publishing, item saves and photos stay off until it is true
  checkFunction: 'public-form',  // the checked function in the same project
  schema: 'village',
  photos: 'village-photos',      // storage bucket
  historyDays: 120,              // how far back the desk looks
  refreshSeconds: 60,            // how often an open page looks for new stock
  /* THE DAY'S TIMES, 24-hour India time, for every page here. The vehicle leaves at collectTo. Change them on this one line.
     A signed-in shop page and My stall take call, cutoff, collect and sale times from the database instead, so change them in the desk's Settings too */
  times: { call: '17:00', ordersOpen: '19:00', cutoff: '21:00', collectFrom: '03:00', collectTo: '06:00', setUp: '07:30', saleFrom: '08:00', saleTo: '10:00' }
};
