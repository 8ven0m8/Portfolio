/* Supabase connection for visitor accounts (GitHub login + profiles).
 *
 * Both values are PUBLIC by design: the anon key is meant to ship to browsers, and what it can
 * do is limited by the Row Level Security rules in supabase/schema.sql. Never put the
 * "service_role" key or the GitHub OAuth client secret in this repo.
 *
 * While these are still the placeholders below, visitor accounts stay switched off and the site
 * behaves as it did before (Sign Up shows "Sign-ups aren't open yet.", Log In opens /admin/).
 * Fill them in from Supabase: Project Settings > API. Full steps: SUPABASE_SETUP.txt.
 */
window.RPS_CONFIG = {
  SUPABASE_URL: "https://uhvwvocnhgsquvhyuryw.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_eK4GC5lkBmvaHuh8EVTq_w_BMmpt-Rv"
};
