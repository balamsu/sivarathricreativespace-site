// Sivarathri Creative Space CRM: connection settings.
// Fill in the two values from Supabase: Project Settings, then API Keys (or Data API).
//   url:     the Project URL, like https://abcdefghijklmno.supabase.co
//   anonKey: the "anon public" key, or the "publishable" key (starts with sb_publishable_)
// Both are meant to be public: row level security in the database decides what each login can see.
// NEVER put the service_role key or a secret key (sb_secret_...) here. The page refuses to use one.
window.SCS_CRM_CONFIG = {
  url: 'https://YOUR-PROJECT-REF.supabase.co',
  anonKey: 'PASTE-YOUR-ANON-OR-PUBLISHABLE-KEY-HERE'
};
