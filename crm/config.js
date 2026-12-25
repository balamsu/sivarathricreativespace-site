// Sivarathri Creative Space CRM: connection settings.
// The project URL is filled in. Paste the key from Supabase (Project Settings, then API Keys).
// Until the key is here, the CRM page asks for it once on each device and keeps it in that browser.
//   url:     the Project URL, like https://abcdefghijklmno.supabase.co
//   anonKey: the "anon public" key, or the "publishable" key (starts with sb_publishable_)
// Both are meant to be public: row level security in the database decides what each login can see.
// NEVER put the service_role key or a secret key (sb_secret_...) here. The page refuses to use one.
window.SCS_CRM_CONFIG = {
  url: 'https://yildgxcxmebvrclfkzlr.supabase.co',
  anonKey: 'sb_publishable_39B7u2-ifUxtIHyVr3PDDQ_qSj8NrxN'
};
