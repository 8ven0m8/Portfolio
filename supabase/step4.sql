-- r/PranjalSapkota: moderation dashboard (step 4 of accounts).
-- Run AFTER supabase/schema.sql, step2.sql and step3.sql: paste this whole file into Supabase > SQL Editor > New query > Run.
-- It is safe to run again, and it never drops, rewrites or deletes existing data (it only ADDS one table and some functions,
-- and replaces one trigger function; see "Restoring a comment" below). If you ever re-run step2.sql, run this file again after it.
--
-- What it sets up (all for the page /admin/mod.html; nothing changes for ordinary visitors)
--   * Admin-only functions. Every one of them starts by checking public.is_admin() for the caller (auth.uid()) and raises
--     "Only an admin can do that." (42501) otherwise. Nobody but logged-in users can even execute them (anon has no execute right).
--       admin_stats()                                  numbers for the overview + comments per day for 30 days
--       admin_comments(filter, search, post, limit, offset)   every comment, newest first, INCLUDING removed ones
--       admin_users(search, limit, offset)             accounts with their comment counts and karma
--       admin_remove_comments(ids)                     soft-delete several comments at once (the bulk "Remove")
--       admin_restore_comment(id)                      bring a removed comment back
--       admin_banned_activity(limit)                   the admin's step-3 "banned account tried to ..." rows
--     Ban and unban reuse step 2's set_banned(user, true | false): it already lifts a ban when given false.
--   * public.comment_removals (one row per removed comment: who removed it, when, and the original text). It is ONLY reachable
--     through the functions here: Row Level Security is on, and no browser role has any right on it.
--   * No new write path for visitors. No existing policy, grant or table is changed.
--
-- Restoring a comment
--   Step 2 blanks a comment's text when it is removed ("[deleted]") and refuses any later change, so a mistaken removal could not
--   be undone. From now on a removal made by SOMEONE ELSE (the admin) keeps the original text in comment_removals; removing your
--   own comment (the author deleting it) keeps nothing, so a visitor's own delete stays a real delete. Restore puts the text back.
--   To allow that, comments_before_update() is replaced by a copy that differs in exactly two ways: it records the removal, and it
--   lets admin_restore_comment() un-delete (a one-transaction flag that only the function sets, and only while the caller is an admin).
--   Comments removed BEFORE you ran this file have no saved text, so they cannot be restored (the dashboard says so).

-- ---------------------------------------------------------------------------
-- Table: what was removed, by whom, and (for a moderator's removal) the original text
-- ---------------------------------------------------------------------------
create table if not exists public.comment_removals (
  comment_id uuid primary key references public.comments (id) on delete cascade,
  body       text,                                                      -- original text; null when the author removed it or it predates step 4
  removed_by uuid references public.profiles (id) on delete set null,   -- null: removed from the SQL editor, or the account is gone
  removed_at timestamptz not null default now()
);
comment on table public.comment_removals is 'Private moderation record. Only the step-4 functions read or write it (no browser right, no policy).';

alter table public.comment_removals enable row level security;
revoke all on public.comment_removals from anon, authenticated;
-- no policies on purpose: with Row Level Security on and no policy, no browser role can see or change a row.

-- ---------------------------------------------------------------------------
-- comments_before_update(): step 2's guard + "remember the removal" + "allow an admin restore"
-- ---------------------------------------------------------------------------
create or replace function public.comments_before_update()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare uid uuid := (select auth.uid());
begin
  if old.deleted then
    -- Only admin_restore_comment() sets this flag (transaction-local), and only an admin gets that far.
    if not new.deleted and coalesce(current_setting('app.restoring_comment', true), '') = 'on' and public.is_admin() then
      new.edited_at := old.edited_at;
      return new;
    end if;
    raise exception 'This comment was deleted and can''t be changed.' using errcode = 'P0001';
  end if;
  if new.deleted then
    -- keep the words only when somebody else (a moderator) removed it; the author deleting their own comment keeps nothing
    insert into public.comment_removals (comment_id, body, removed_by)
    values (old.id, case when uid is distinct from old.author_id then old.body end, uid)
    on conflict (comment_id) do update set body = excluded.body, removed_by = excluded.removed_by, removed_at = now();
    new.body := '[deleted]';
    new.edited_at := old.edited_at;
  elsif new.body is distinct from old.body then
    if uid is distinct from old.author_id then
      raise exception 'Only the author can edit a comment.' using errcode = '42501';
    end if;
    new.edited_at := now();
  end if;
  return new;
end;
$$;
revoke all on function public.comments_before_update() from public, anon, authenticated;
-- the trigger itself already exists from step 2; recreate it so this file also works if that was ever dropped
drop trigger if exists comments_before_update on public.comments;
create trigger comments_before_update before update on public.comments
  for each row execute function public.comments_before_update();

-- ---------------------------------------------------------------------------
-- Admin functions (security definer; each checks is_admin() first)
-- ---------------------------------------------------------------------------
drop function if exists public.admin_stats();
drop function if exists public.admin_comments(text, text, text, int, int);
drop function if exists public.admin_users(text, int, int);
drop function if exists public.admin_remove_comments(uuid[]);
drop function if exists public.admin_restore_comment(uuid);
drop function if exists public.admin_banned_activity(int);

-- Overview numbers. "comments_total" counts comments that are still visible; removed ones are counted separately.
-- "daily" is how many comments were POSTED on each of the last 30 days (today included), removed ones too.
create function public.admin_stats()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'Only an admin can do that.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'users_total',      (select count(*) from public.profiles),
    'users_7d',         (select count(*) from public.profiles p where p.created_at > now() - interval '7 days'),
    'users_banned',     (select count(*) from public.profiles p where p.banned),
    'comments_total',   (select count(*) from public.comments c where not c.deleted),
    'comments_7d',      (select count(*) from public.comments c where not c.deleted and c.created_at > now() - interval '7 days'),
    'comments_removed', (select count(*) from public.comments c where c.deleted),
    'votes_7d',         (select count(*) from public.votes v where v.created_at > now() - interval '7 days'),
    'daily', (select coalesce(jsonb_agg(jsonb_build_object('day', to_char(d.day, 'YYYY-MM-DD'), 'n', coalesce(x.n, 0)) order by d.day), '[]'::jsonb)
                from generate_series((current_date - 29)::timestamp, current_date::timestamp, interval '1 day') as d (day)
                left join (select c.created_at::date as day, count(*)::int as n
                             from public.comments c where c.created_at >= current_date - 29 group by 1) x on x.day = d.day::date)
  );
end;
$$;

-- Comments across every post, newest first. p_filter: 'all' | 'active' | 'removed'. p_search matches the text (the saved original
-- for a removed comment) or the author's username, case-insensitively and literally (no wildcards). p_post is a posts.json id.
-- total_count is the number of rows matching the filters (for the pager). original_body is only set for a moderator's removal.
create function public.admin_comments(p_filter text default 'all', p_search text default null, p_post text default null,
                                      p_limit int default 25, p_offset int default 0)
returns table (id uuid, post_id text, parent_id uuid, author_id uuid, author_username text, author_avatar text, author_banned boolean,
               body text, original_body text, created_at timestamptz, edited_at timestamptz, deleted boolean,
               removed_by uuid, removed_by_username text, removed_at timestamptz, restorable boolean, score int, total_count bigint)
language plpgsql stable security definer set search_path = ''
as $$
declare q text := lower(btrim(coalesce(p_search, '')));
begin
  if not public.is_admin() then raise exception 'Only an admin can do that.' using errcode = '42501'; end if;
  if p_filter is null or p_filter not in ('all', 'active', 'removed') then
    raise exception 'filter must be all, active or removed' using errcode = '22023';
  end if;
  return query
    select c.id, c.post_id, c.parent_id, c.author_id, a.username, a.avatar_url, coalesce(a.banned, false),
           c.body, r.body, c.created_at, c.edited_at, c.deleted,
           r.removed_by, rb.username, r.removed_at, (c.deleted and r.body is not null),
           coalesce((select sum(v.value) from public.votes v where v.target_type = 'comment' and v.target_id = c.id::text), 0)::int,
           count(*) over ()
      from public.comments c
      left join public.profiles a  on a.id = c.author_id
      left join public.comment_removals r on r.comment_id = c.id
      left join public.profiles rb on rb.id = r.removed_by
     where (p_filter = 'all' or (p_filter = 'active' and not c.deleted) or (p_filter = 'removed' and c.deleted))
       and (coalesce(p_post, '') = '' or c.post_id = p_post)
       and (q = '' or position(q in lower(case when c.deleted then coalesce(r.body, '') else c.body end)) > 0
                   or position(q in lower(coalesce(a.username, ''))) > 0)
     order by c.created_at desc, c.id desc
     limit least(greatest(coalesce(p_limit, 25), 1), 100) offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

-- Accounts, newest first. karma = votes other people gave to the user's visible comments (same rule as user_karma()).
create function public.admin_users(p_search text default null, p_limit int default 25, p_offset int default 0)
returns table (id uuid, username text, display_name text, avatar_url text, is_admin boolean, banned boolean, created_at timestamptz,
               comments_live int, comments_removed int, karma int, total_count bigint)
language plpgsql stable security definer set search_path = ''
as $$
declare q text := lower(btrim(coalesce(p_search, '')));
begin
  if not public.is_admin() then raise exception 'Only an admin can do that.' using errcode = '42501'; end if;
  return query
    select p.id, p.username, p.display_name, p.avatar_url, p.is_admin, p.banned, p.created_at,
           (select count(*) from public.comments c where c.author_id = p.id and not c.deleted)::int,
           (select count(*) from public.comments c where c.author_id = p.id and c.deleted)::int,
           coalesce((select sum(v.value) from public.comments c
                       join public.votes v on v.target_type = 'comment' and v.target_id = c.id::text
                      where c.author_id = p.id and not c.deleted and v.user_id <> c.author_id), 0)::int,
           count(*) over ()
      from public.profiles p
     where q = '' or position(q in lower(p.username)) > 0 or position(q in lower(coalesce(p.display_name, ''))) > 0
     order by p.created_at desc, p.id
     limit least(greatest(coalesce(p_limit, 25), 1), 100) offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

-- Bulk remove: soft-deletes every live comment in the list (the step-2 trigger blanks the text and records the original); returns how many.
create function public.admin_remove_comments(p_ids uuid[])
returns int language plpgsql security definer set search_path = ''
as $$
declare n int;
begin
  if not public.is_admin() then raise exception 'Only an admin can do that.' using errcode = '42501'; end if;
  if p_ids is null or coalesce(array_length(p_ids, 1), 0) = 0 then return 0; end if;
  if array_length(p_ids, 1) > 200 then raise exception 'Remove at most 200 comments at a time.' using errcode = '22023'; end if;
  update public.comments set deleted = true where id = any (p_ids) and not deleted;
  get diagnostics n = row_count;
  return n;
end;
$$;

-- Restore one removed comment from the text saved when a moderator removed it.
create function public.admin_restore_comment(p_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare saved text; was_deleted boolean;
begin
  if not public.is_admin() then raise exception 'Only an admin can do that.' using errcode = '42501'; end if;
  select c.deleted into was_deleted from public.comments c where c.id = p_id;
  if was_deleted is null then raise exception 'That comment does not exist.' using errcode = 'P0001'; end if;
  if not was_deleted then raise exception 'That comment is not removed.' using errcode = 'P0001'; end if;
  select r.body into saved from public.comment_removals r where r.comment_id = p_id;
  if saved is null then
    raise exception 'That comment can''t be restored: its text was not kept (the author deleted it, or it was removed before step 4).' using errcode = 'P0001';
  end if;
  perform set_config('app.restoring_comment', 'on', true);          -- transaction-local; read by comments_before_update()
  update public.comments set deleted = false, body = saved where id = p_id;
  perform set_config('app.restoring_comment', 'off', true);
  delete from public.comment_removals where comment_id = p_id;
end;
$$;

-- Step 3's "a banned account tried to comment / vote" rows addressed to the calling admin (nothing else, so a busy comment feed
-- cannot push them out of view). Each row carries the account's CURRENT banned flag.
create function public.admin_banned_activity(p_limit int default 30)
returns table (id uuid, actor_id uuid, actor_username text, actor_avatar text, actor_banned boolean, detail text, post_id text, created_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'Only an admin can do that.' using errcode = '42501'; end if;
  return query
    select n.id, n.actor_id, a.username, a.avatar_url, coalesce(a.banned, false), n.detail, n.post_id, n.created_at
      from public.notifications n
      left join public.profiles a on a.id = n.actor_id
     where n.user_id = (select auth.uid()) and n.type = 'banned_activity'
     order by n.created_at desc
     limit least(greatest(coalesce(p_limit, 30), 1), 100);
end;
$$;

-- Function privileges: nobody by default, then logged-in users only (the checks above do the real gating).
revoke all on function public.admin_stats(), public.admin_comments(text, text, text, int, int), public.admin_users(text, int, int),
  public.admin_remove_comments(uuid[]), public.admin_restore_comment(uuid), public.admin_banned_activity(int)
  from public, anon, authenticated;
grant execute on function public.admin_stats(), public.admin_comments(text, text, text, int, int), public.admin_users(text, int, int),
  public.admin_remove_comments(uuid[]), public.admin_restore_comment(uuid), public.admin_banned_activity(int) to authenticated;

-- Tell the API to pick up the new functions right away.
notify pgrst, 'reload schema';
