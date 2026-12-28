-- r/PranjalSapkota: bot filtering for the visitor analytics (step 6).
-- Run AFTER supabase/schema.sql and step2.sql .. step5.sql: paste this whole file into Supabase > SQL Editor > New query > Run.
-- RUN IT BEFORE redeploying the Worker: the new Worker writes the two new columns, and without them every insert is refused.
-- Safe to run again. It deletes no data. If you ever run step5.sql again, run this file again after it.
--
-- What it does
--   page_views.kind        'human' | 'bot' (default 'human')
--   page_views.bot_reason  null for people; 'datacenter' | 'ua' | 'headers' | 'verified_bot' (set by the Worker, worker/visits/src/classify.js)
--                          or 'backfill_heuristic' (set once, below)
--   Only these labels are kept: never the network number, its name, or any request header.
--   admin_visitor_stats / admin_top_pages / admin_top_referrers / admin_devices / admin_countries take p_kind: 'human' (default) | 'bot' | 'all'.
--
-- THE ONE-TIME BACKFILL IS APPROXIMATE. Old rows carry no network or header information, so it can only guess. A visitor on one day is
-- marked as a bot when ALL of that day's rows are the home feed "/", with no referrer ("direct"), from a country whose traffic here was
-- dominated by data centres (US, CN, DE, NL, SG, HK, SE, GB). Some real people who only glanced at the home page from those countries
-- will be marked as bots, and some bots will stay "human". It runs only on the run that adds the columns, so running this file again
-- never relabels anything. To undo it:
--   update public.page_views set kind = 'human', bot_reason = null where bot_reason = 'backfill_heuristic';

do $$
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'page_views' and column_name = 'kind') then
    alter table public.page_views
      add column kind text not null default 'human' check (kind in ('human', 'bot')),
      add column bot_reason text,
      add constraint page_views_bot_reason_check check (
        (kind = 'human' and bot_reason is null) or
        (kind = 'bot' and bot_reason is not null and bot_reason in ('datacenter', 'ua', 'headers', 'verified_bot', 'backfill_heuristic')));

    update public.page_views v set kind = 'bot', bot_reason = 'backfill_heuristic'
      from (select p.day, p.visitor_hash from public.page_views p
             group by p.day, p.visitor_hash
            having bool_and(p.path = '/' and p.referrer_domain = 'direct'
                            and coalesce(p.country in ('US', 'CN', 'DE', 'NL', 'SG', 'HK', 'SE', 'GB'), false))) s
     where v.day = s.day and v.visitor_hash = s.visitor_hash;
  end if;
end
$$;

create index if not exists page_views_kind_day_idx on public.page_views (kind, day);

-- ---------------------------------------------------------------------------
-- Admin functions, now with a kind filter (same rules as step 5: security definer, is_admin() first)
-- ---------------------------------------------------------------------------
drop function if exists public.admin_visitor_stats(int);
drop function if exists public.admin_top_pages(int, int);
drop function if exists public.admin_top_referrers(int, int);
drop function if exists public.admin_devices(int);
drop function if exists public.admin_countries(int, int);
drop function if exists public.admin_visitor_stats(int, text);
drop function if exists public.admin_top_pages(int, int, text);
drop function if exists public.admin_top_referrers(int, int, text);
drop function if exists public.admin_devices(int, text);
drop function if exists public.admin_countries(int, int, text);

-- Totals for the chosen kind + one row per UTC day, plus the people / bot split of the same period and why bots were flagged.
-- A "visitor" is one (day, visitor_hash). Someone with both kinds of row on one day counts once in each, and once in 'all'.
create function public.admin_visitor_stats(p_days int default 30, p_kind text default 'human')
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  n int := least(greatest(coalesce(p_days, 30), 1), 400);
  k text := coalesce(p_kind, 'human');
  today date := (now() at time zone 'utc')::date;
  v_total int; v_views int; v_today int; v_series jsonb; v_split jsonb; v_reasons jsonb;
begin
  if not public.is_admin() then raise exception 'Only an admin can do that.' using errcode = '42501'; end if;
  if k not in ('human', 'bot', 'all') then raise exception 'p_kind must be human, bot or all.' using errcode = '22023'; end if;
  with per_day as (
    select pv.day, count(distinct pv.visitor_hash)::int as visitors, count(*)::int as views
      from public.page_views pv where pv.day > today - n and pv.day <= today and (k = 'all' or pv.kind = k) group by pv.day
  )
  select coalesce(sum(visitors), 0), coalesce(sum(views), 0), coalesce(max(visitors) filter (where day = today), 0),
         (select coalesce(jsonb_agg(jsonb_build_object('day', to_char(g.day, 'YYYY-MM-DD'), 'visitors', coalesce(p.visitors, 0), 'views', coalesce(p.views, 0)) order by g.day), '[]'::jsonb)
            from (select today - (n - 1) + i as day from generate_series(0, n - 1) as i) g
            left join per_day p on p.day = g.day)
    into v_total, v_views, v_today, v_series
    from per_day;

  select jsonb_build_object(
           'human_visitors', count(distinct (pv.day, pv.visitor_hash)) filter (where pv.kind = 'human'),
           'bot_visitors',   count(distinct (pv.day, pv.visitor_hash)) filter (where pv.kind = 'bot'),
           'human_views',    count(*) filter (where pv.kind = 'human'),
           'bot_views',      count(*) filter (where pv.kind = 'bot'))
    into v_split
    from public.page_views pv where pv.day > today - n and pv.day <= today;

  select coalesce(jsonb_agg(jsonb_build_object('reason', r.bot_reason, 'views', r.views, 'visitors', r.visitors) order by r.views desc, r.bot_reason), '[]'::jsonb)
    into v_reasons
    from (select pv.bot_reason, count(*) as views, count(distinct (pv.day, pv.visitor_hash)) as visitors
            from public.page_views pv where pv.kind = 'bot' and pv.day > today - n and pv.day <= today group by pv.bot_reason) r;

  return jsonb_build_object(
    'days', n,
    'kind', k,
    'unique_visitors', v_total,
    'page_views', v_views,
    'views_per_visitor', case when v_total > 0 then round(v_views::numeric / v_total, 2) else 0 end,
    'today_visitors', v_today,
    'any_data', exists (select 1 from public.page_views),
    'daily', v_series,
    'reasons', v_reasons
  ) || v_split;
end;
$$;

create function public.admin_top_pages(p_days int default 30, p_limit int default 10, p_kind text default 'human')
returns table (path text, post_id text, views bigint, visitors bigint)
language plpgsql stable security definer set search_path = ''
as $$
declare n int := least(greatest(coalesce(p_days, 30), 1), 400); today date := (now() at time zone 'utc')::date; k text := coalesce(p_kind, 'human');
begin
  if not public.is_admin() then raise exception 'Only an admin can do that.' using errcode = '42501'; end if;
  if k not in ('human', 'bot', 'all') then raise exception 'p_kind must be human, bot or all.' using errcode = '22023'; end if;
  return query
    select pv.path, pv.post_id, count(*), count(distinct (pv.day, pv.visitor_hash))
      from public.page_views pv where pv.day > today - n and pv.day <= today and (k = 'all' or pv.kind = k)
     group by pv.path, pv.post_id
     order by count(*) desc, pv.path, pv.post_id nulls first
     limit least(greatest(coalesce(p_limit, 10), 1), 100);
end;
$$;

create function public.admin_top_referrers(p_days int default 30, p_limit int default 10, p_kind text default 'human')
returns table (referrer_domain text, views bigint, visitors bigint)
language plpgsql stable security definer set search_path = ''
as $$
declare n int := least(greatest(coalesce(p_days, 30), 1), 400); today date := (now() at time zone 'utc')::date; k text := coalesce(p_kind, 'human');
begin
  if not public.is_admin() then raise exception 'Only an admin can do that.' using errcode = '42501'; end if;
  if k not in ('human', 'bot', 'all') then raise exception 'p_kind must be human, bot or all.' using errcode = '22023'; end if;
  return query
    select pv.referrer_domain, count(*), count(distinct (pv.day, pv.visitor_hash))
      from public.page_views pv where pv.day > today - n and pv.day <= today and (k = 'all' or pv.kind = k)
     group by pv.referrer_domain
     order by count(*) desc, pv.referrer_domain
     limit least(greatest(coalesce(p_limit, 10), 1), 100);
end;
$$;

create function public.admin_devices(p_days int default 30, p_kind text default 'human')
returns table (device text, views bigint, visitors bigint)
language plpgsql stable security definer set search_path = ''
as $$
declare n int := least(greatest(coalesce(p_days, 30), 1), 400); today date := (now() at time zone 'utc')::date; k text := coalesce(p_kind, 'human');
begin
  if not public.is_admin() then raise exception 'Only an admin can do that.' using errcode = '42501'; end if;
  if k not in ('human', 'bot', 'all') then raise exception 'p_kind must be human, bot or all.' using errcode = '22023'; end if;
  return query
    select pv.device, count(*), count(distinct (pv.day, pv.visitor_hash))
      from public.page_views pv where pv.day > today - n and pv.day <= today and (k = 'all' or pv.kind = k)
     group by pv.device
     order by count(*) desc, pv.device;
end;
$$;

create function public.admin_countries(p_days int default 30, p_limit int default 10, p_kind text default 'human')
returns table (country text, views bigint, visitors bigint)
language plpgsql stable security definer set search_path = ''
as $$
declare n int := least(greatest(coalesce(p_days, 30), 1), 400); today date := (now() at time zone 'utc')::date; k text := coalesce(p_kind, 'human');
begin
  if not public.is_admin() then raise exception 'Only an admin can do that.' using errcode = '42501'; end if;
  if k not in ('human', 'bot', 'all') then raise exception 'p_kind must be human, bot or all.' using errcode = '22023'; end if;
  return query
    select pv.country, count(*), count(distinct (pv.day, pv.visitor_hash))
      from public.page_views pv where pv.country is not null and pv.day > today - n and pv.day <= today and (k = 'all' or pv.kind = k)
     group by pv.country
     order by count(distinct (pv.day, pv.visitor_hash)) desc, count(*) desc, pv.country
     limit least(greatest(coalesce(p_limit, 10), 1), 100);
end;
$$;

revoke all on function public.admin_visitor_stats(int, text), public.admin_top_pages(int, int, text), public.admin_top_referrers(int, int, text),
  public.admin_devices(int, text), public.admin_countries(int, int, text) from public, anon, authenticated;
grant execute on function public.admin_visitor_stats(int, text), public.admin_top_pages(int, int, text), public.admin_top_referrers(int, int, text),
  public.admin_devices(int, text), public.admin_countries(int, int, text) to authenticated;

notify pgrst, 'reload schema';
