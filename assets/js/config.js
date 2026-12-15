// WOSU! - online settings. Fill these two values from Supabase (Project Settings > API) to turn on accounts and
// shared maps. Both are public by design: the database rules in supabase/schema.sql are what keep data safe.
// Never put the "service_role" key or any Backblaze key here.
// Left empty, the game runs offline: everything stays in this browser.
window.WOSU.CONFIG = {
  supabaseUrl: '',      // e.g. 'https://abcdefghijkl.supabase.co'
  supabaseAnonKey: '',  // the "anon" / "publishable" key
  maxUploadMB: 300,     // keep the same as MAX_UPLOAD_MB on the server
  captchaSiteKey: ''    // optional: Cloudflare Turnstile "site key" (anti-robot check on sign-up, sign-in, reset)
};
