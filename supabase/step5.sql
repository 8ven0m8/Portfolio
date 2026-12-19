-- r/PranjalSapkota: privacy-friendly visitor analytics (step 5).
-- Run AFTER supabase/schema.sql, step2.sql, step3.sql and step4.sql: paste this whole file into Supabase > SQL Editor > New query > Run.
-- It is safe to run again, and it never drops or rewrites existing data (it only ADDS two tables and some functions).
-- Deploy the Cloudflare Worker worker/visits too (SUPABASE_SETUP.txt, "Step 5"), otherwise nothing is ever counted. The Worker also supplies the country.
--
-- PRIVACY (the rules this file enforces in the database itself, not only in the code that calls it)
--   * No IP address, no user-agent text, no cookie or browser ID is stored anywhere. The columns simply do not exist, and the CHECK
--     constraints below refuse a row whose path / referrer / hash does not have the expected shape (an IP address cannot be stored in
--     path, referrer_domain or visitor_hash because ':' is not allowed and a referrer made only of digits and dots is refused).
--   * "Unique visitors" are counted with a DAILY-ROTATING HASH, the same method Plausible Analytics uses
--     (https://plausible.io/data-policy#how-we-count-unique-users-without-cookies):
--         visitor_hash = sha256(daily_salt + ip + user_agent + site)
--     computed inside the Worker. The salt is random, is replaced every UTC day, and yesterday's salt is DELETED (see
--     get_daily_salt below). With the salt gone nobody can recompute or reverse an old hash, and a hash from one day cannot be linked
--     to a hash from another day. The IP and the user-agent are only held in memory for that one calculation, then dropped.
--     Consequence: a person who visits on 3 different days is 3 "unique visitors" in a 7 / 30 / 90 day total. The dashboard says so.
--   * Nothing here is readable from a browser: Row Level Security is on, there is no policy, and anon / authenticated have no right on
--     either table. Only the Cloudflare Worker (service role key, kept as a Worker secret) writes; only the admin functions below (is_admin() checked) read.
--
-- What it sets up
--   page_views(id, created_at, day, path, post_id, referrer_domain, device, country, visitor_hash)   one row per page view
--   daily_salts(day, salt)                                                                              today's salt only
--   get_daily_salt()          service role only: returns today's salt (creates it if needed), deletes older salts, and once a day
--                             also runs cleanup_page_views().                                          <- the retention job needs no cron
--   cleanup_page_views(days)  service role only: deletes page views older than `days` (default 395 = about 13 months)
--   a trigger that silently drops a page view when the same visitor_hash already sent 30 rows in the last minute (abuse limit)
--   admin_visitor_stats(days)  admin_top_pages(days, limit)  admin_top_referrers(days, limit)  admin_devices(days)
--   admin_countries(days, limit)     read-only, security definer, each starts by checking public.is_admin() like step 4's functions
--
-- Optional (only if you want the cleanup on a fixed schedule as well): Supabase > Database > Extensions > enable pg_cron, then run
--   select cron.schedule('cleanup-page-views', '17 3 * * *', $$select public.cleanup_page_views(395)$$);
-- (cleanup_page_views is already called by get_daily_salt() the first time a new day is tracked, so this is a belt-and-braces extra.)

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table if not exists public.daily_salts (
  day  date primary key,
  salt text not null check (length(salt) >= 32)
);
comment on table public.daily_salts is 'Private. Today''s random salt for the visitor hash. Older rows are deleted by get_daily_salt(), so old hashes can never be recomputed.';

create table if not exists public.page_views (
  id              bigint generated always as identity primary key,
  created_at      timestamptz not null default now(),
  day             date not null default ((now() at time zone 'utc')::date),
  path            text not null check (path ~ '^/[A-Za-z0-9._~/-]{0,100}$'),                      -- no query string, no host, no ':' (so no IPv6 either)
  post_id         text check (post_id is null or post_id ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$'),   -- which post.html?id=... (a posts.json id)
  referrer_domain text not null default 'direct'
                    check (length(referrer_domain) <= 100 and referrer_domain ~ '^[a-z0-9.-]+$' and referrer_domain !~ '^[0-9.]+$'),  -- a domain or "direct", never a URL or an IP
  device          text not null check (device in ('mobile', 'tablet', 'desktop')),
  country         text check (country is null or country ~ '^[A-Z]{2}$'),
  visitor_hash    text not null check (visitor_hash ~ '^[0-9a-f]{64}$')                            -- sha256 hex of salt + ip + user-agent + site; nothing else fits
);
comment on table public.page_views is 'Anonymous page views. No IP, no user-agent, no cookie. visitor_hash changes every UTC day. Written only by the visits Worker.';
create index if not exists page_views_day_idx  on public.page_views (day);
create index if not exists page_views_hash_idx on public.page_views (visitor_hash, created_at);

-- No access from the browser at all.
alter table public.page_views  enable row level security;
alter table public.daily_salts enable row level security;
revoke all on public.page_views, public.daily_salts from anon, authenticated;
-- (no policies on purpose: with Row Level Security on and no policy, no browser role can read or change a row.)
grant insert on public.page_views to service_role;                -- the Worker; service_role also bypasses RLS
grant usage on sequence public.page_views_id_seq to service_role;

-- ---------------------------------------------------------------------------
-- Abuse limit: at most 30 rows per visitor_hash per minute (the extra ones are dropped without an error)
-- ---------------------------------------------------------------------------
create or replace function public.page_views_before_insert()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if (select count(*) from public.page_views v where v.visitor_hash = new.visitor_hash and v.created_at > now() - interval '1 minute') >= 30 then
    return null;                                                   -- skip this row quietly; the caller still gets a normal answer
  end if;
  return new;
end;
$$;
revoke all on function public.page_views_before_insert() from public, anon, authenticated;
drop trigger if exists page_views_before_insert on public.page_views;
create trigger page_views_before_insert before insert on public.page_views
  for each row execute function public.page_views_before_insert();

-- ---------------------------------------------------------------------------
-- Retention + salt rotation (service role only)
-- ---------------------------------------------------------------------------
drop function if exists public.cleanup_page_views(int);
create function public.cleanup_page_views(p_days int default 395)
returns int language plpgsql security definer set search_path = ''
as $$
declare n int;
begin
  delete from public.page_views where day < ((now() at time zone 'utc')::date - greatest(coalesce(p_days, 395), 30));
  get diagnostics n = row_count;
  return n;
end;
$$;

-- Today's salt. First call of a new UTC day: creates a fresh random salt, DELETES every older salt, and runs the retention cleanup.
-- (gen_random_uuid() is Postgres' cryptographically secure generator; two of them give 244 random bits.)
drop function if exists public.get_daily_salt();
create function public.get_daily_salt()
returns text language plpgsql security definer set search_path = ''
as $$
declare d date := (now() at time zone 'utc')::date; s text;
begin
  select salt into s from public.daily_salts where day = d;
  if s is not null then return s; end if;
  insert into public.daily_salts (day, salt) values (d, replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')) on conflict (day) do nothing;
  delete from public.daily_salts where day <> d;                 -- old salts are gone for good: yesterday's hashes can no longer be recomputed
  perform public.cleanup_page_views(395);
  select salt into s from public.daily_salts where day = d;
  return s;
end;
$$;

revoke all on function public.cleanup_page_views(int), public.get_daily_salt() from public, anon, authenticated;
grant execute on function public.cleanup_page_views(int), public.get_daily_salt() to service_role;

-- ---------------------------------------------------------------------------
-- Admin functions (security definer; each checks is_admin() first)
-- ---------------------------------------------------------------------------
drop function if exists public.admin_visitor_stats(int);
drop function if exists public.admin_top_pages(int, int);
drop function if exists public.admin_top_referrers(int, int);
drop function if exists public.admin_devices(int);
drop function if exists public.admin_countries(int, int);

-- Totals + one row per UTC day for the last p_days days (today included, empty days = 0).
--   visitors        = sum over the days of that day's distinct visitor_hash. Hashes change every day, so someone who comes on two days
--                     counts twice; that is the price of not tracking people. today_visitors / "visitors" for one day are exact.
--   views_per_visitor = page_views / visitors.   any_data = whether ANY page view exists at all (to tell "not started" from "quiet").
create function public.admin_visitor_stats(p_days int default 30)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  n int := least(greatest(coalesce(p_days, 30), 1), 400);
  today date := (now() at time zone 'utc')::date;
  v_total int; v_views int; v_today int; v_series jsonb;
begin
  if not public.is_admin() then raise exception 'Only an admin can do that.' using errcode = '42501'; end if;
  with per_day as (
    select pv.day, count(distinct pv.visitor_hash)::int as visitors, count(*)::int as views
      from public.page_views pv where pv.day > today - n and pv.day <= today group by pv.day
  )
  select coalesce(sum(visitors), 0), coalesce(sum(views), 0), coalesce(max(visitors) filter (where day = today), 0),
         (select coalesce(jsonb_agg(jsonb_build_object('day', to_char(g.day, 'YYYY-MM-DD'), 'visitors', coalesce(p.visitors, 0), 'views', coalesce(p.views, 0)) order by g.day), '[]'::jsonb)
            from (select today - (n - 1) + i as day from generate_series(0, n - 1) as i) g
            left join per_day p on p.day = g.day)
    into v_total, v_views, v_today, v_series
    from per_day;
  return jsonb_build_object(
    'days', n,
    'unique_visitors', v_total,
    'page_views', v_views,
    'views_per_visitor', case when v_total > 0 then round(v_views::numeric / v_total, 2) else 0 end,
    'today_visitors', v_today,
    'any_data', exists (select 1 from public.page_views),
    'daily', v_series
  );
end;
$$;

-- Most viewed pages. A post page comes back once per post (post_id set); the site resolves the title from data/posts.json.
create function public.admin_top_pages(p_days int default 30, p_limit int default 10)
returns table (path text, post_id text, views bigint, visitors bigint)
language plpgsql stable security definer set search_path = ''
as $$
declare n int := least(greatest(coalesce(p_days, 30), 1), 400); today date := (now() at time zone 'utc')::date;
begin
  if not public.is_admin() then raise exception 'Only an admin can do that.' using errcode = '42501'; end if;
  return query
    select pv.path, pv.post_id, count(*), count(distinct (pv.day, pv.visitor_hash))
      from public.page_views pv where pv.day > today - n and pv.day <= today
     group by pv.path, pv.post_id
     order by count(*) desc, pv.path, pv.post_id nulls first
     limit least(greatest(coalesce(p_limit, 10), 1), 100);
end;
$$;

create function public.admin_top_referrers(p_days int default 30, p_limit int default 10)
returns table (referrer_domain text, views bigint, visitors bigint)
language plpgsql stable security definer set search_path = ''
as $$
declare n int := least(greatest(coalesce(p_days, 30), 1), 400); today date := (now() at time zone 'utc')::date;
begin
  if not public.is_admin() then raise exception 'Only an admin can do that.' using errcode = '42501'; end if;
  return query
    select pv.referrer_domain, count(*), count(distinct (pv.day, pv.visitor_hash))
      from public.page_views pv where pv.day > today - n and pv.day <= today
     group by pv.referrer_domain
     order by count(*) desc, pv.referrer_domain
     limit least(greatest(coalesce(p_limit, 10), 1), 100);
end;
$$;

create function public.admin_devices(p_days int default 30)
returns table (device text, views bigint, visitors bigint)
language plpgsql stable security definer set search_path = ''
as $$
declare n int := least(greatest(coalesce(p_days, 30), 1), 400); today date := (now() at time zone 'utc')::date;
begin
  if not public.is_admin() then raise exception 'Only an admin can do that.' using errcode = '42501'; end if;
  return query
    select pv.device, count(*), count(distinct (pv.day, pv.visitor_hash))
      from public.page_views pv where pv.day > today - n and pv.day <= today
     group by pv.device
     order by count(*) desc, pv.device;
end;
$$;

-- Only rows that have a country. Returns nothing when the hosting network never passed one along.
create function public.admin_countries(p_days int default 30, p_limit int default 10)
returns table (country text, views bigint, visitors bigint)
language plpgsql stable security definer set search_path = ''
as $$
declare n int := least(greatest(coalesce(p_days, 30), 1), 400); today date := (now() at time zone 'utc')::date;
begin
  if not public.is_admin() then raise exception 'Only an admin can do that.' using errcode = '42501'; end if;
  return query
    select pv.country, count(*), count(distinct (pv.day, pv.visitor_hash))
      from public.page_views pv where pv.country is not null and pv.day > today - n and pv.day <= today
     group by pv.country
     order by count(distinct (pv.day, pv.visitor_hash)) desc, count(*) desc, pv.country
     limit least(greatest(coalesce(p_limit, 10), 1), 100);
end;
$$;

-- Function privileges: nobody by default, then logged-in users only (the is_admin() checks above do the real gating).
revoke all on function public.admin_visitor_stats(int), public.admin_top_pages(int, int), public.admin_top_referrers(int, int),
  public.admin_devices(int), public.admin_countries(int, int) from public, anon, authenticated;
grant execute on function public.admin_visitor_stats(int), public.admin_top_pages(int, int), public.admin_top_referrers(int, int),
  public.admin_devices(int), public.admin_countries(int, int) to authenticated;

-- Tell the API to pick up the new functions right away.
notify pgrst, 'reload schema';
