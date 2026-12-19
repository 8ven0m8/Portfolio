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
  SUPABASE_ANON_KEY: "sb_publishable_eK4GC5lkBmvaHuh8EVTq_w_BMmpt-Rv",
  // Address of the visit-counting Cloudflare Worker (worker/visits), e.g. "https://rps-visits.<your-account>.workers.dev/v".
  // Public, like the two values above. Leave it "" until the Worker is deployed (SUPABASE_SETUP.txt, Step 5): then nothing is sent.
  VISIT_URL: "https://rps-visits.sapkotapranjal25.workers.dev/v",
  // Do Not Track / Global Privacy Control visitors are counted too (anonymously) while this is false. Set it to true to stop counting them;
  // do the same with RESPECT_PRIVACY_SIGNALS in worker/visits/wrangler.toml so the server side agrees.
  RESPECT_PRIVACY_SIGNALS: false
};
