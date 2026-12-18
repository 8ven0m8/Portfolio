-- r/PranjalSapkota: notifications (step 3 of accounts).
-- Run AFTER supabase/schema.sql and supabase/step2.sql: paste this whole file into Supabase > SQL Editor > New query > Run.
-- It is safe to run again, and it never drops, rewrites or deletes existing data (it only ADDS one table, triggers and functions).
--
-- What it sets up
--   * public.notifications   one row per notification, addressed to ONE recipient (user_id).
--       type 'reply'            someone replied to a real comment of yours             -> the parent comment's author
--       type 'post_comment'     a new real comment on any post                         -> every admin (a moderation feed)
--       type 'signup'           a new account was created                              -> every admin
--       type 'banned_activity'  a banned account tried to comment or vote              -> every admin
--     "New post" notifications are NOT stored here: the site compares data/posts.json with what this browser has seen.
--   * Triggers on comments and profiles fill the table. Nobody is ever notified about their own action. A comment's
--     author who is also the admin gets the 'reply' row only (never a second 'post_comment' for the same comment).
--   * Row Level Security: you can read your own rows and update ONLY read_at on them. Nobody can insert from the
--     browser (only the triggers and report_banned_attempt() below, which run as the table owner) and nobody can delete.
--     The admin sees admin-only types simply because those rows are addressed to him; no other account has them.
--   * Functions  my_notifications (the list the bell shows), unread_count, mark_all_read, report_banned_attempt.
--   * Realtime: the table is added to the supabase_realtime publication so the badge can update without a reload.
--
-- Reply to a deleted comment: step2 already refuses it ("That comment is gone"), so no notification is created.
-- A notification disappears from the list (and from the unread count) when its comment is deleted, and a 'reply'
-- disappears when the comment that was replied to is deleted afterwards.
--
-- Banned users: their insert is refused by Row Level Security and that rolls the whole statement back, so a database
-- trigger cannot record it. Instead the site calls report_banned_attempt() when a banned account clicks Reply, the vote
-- arrows, or submits a comment, and the function (which only does anything for a banned caller) notifies the admin(s).
-- It is deduplicated (one row per banned account, kind and admin per hour). A banned person talking to the API directly
-- without the site's page is not recorded. (Making the database swallow the insert silently instead would hide the ban
-- from the person; step 2 shows them a clear "you've been banned" message, so that was not done.)
--
-- Earlier comments and sign-ups do not get notifications (they happened before this script). Only new ones do.

-- ---------------------------------------------------------------------------
-- Table
-- ---------------------------------------------------------------------------
create table if not exists public.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,       -- the recipient
  type       text not null check (type in ('reply', 'post_comment', 'signup', 'banned_activity')),
  actor_id   uuid references public.profiles (id) on delete cascade,                -- who did it
  post_id    text,                                                                  -- posts.json "id", where it happened
  comment_id uuid references public.comments (id) on delete cascade,                -- the new comment (reply, post_comment)
  detail     text check (detail is null or detail in ('comment', 'vote')),          -- banned_activity: what they tried
  created_at timestamptz not null default now(),
  read_at    timestamptz
);
comment on table public.notifications is 'Per-recipient notifications, filled by triggers. Readable by the recipient only; the recipient can set read_at.';

create index if not exists notifications_user_idx   on public.notifications (user_id, created_at desc);
create index if not exists notifications_unread_idx on public.notifications (user_id) where read_at is null;

-- ---------------------------------------------------------------------------
-- Triggers (security definer: the browser has no insert right, these run as the table owner)
-- A failure here must never block a comment or a sign-up, so every body ends in an exception handler.
-- ---------------------------------------------------------------------------
create or replace function public.comments_after_insert_notify()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare parent_author uuid;
begin
  if new.deleted then return new; end if;

  if new.parent_id is not null then
    select c.author_id into parent_author from public.comments c where c.id = new.parent_id and not c.deleted;
    if parent_author is not null and parent_author <> new.author_id then
      insert into public.notifications (user_id, type, actor_id, post_id, comment_id)
      values (parent_author, 'reply', new.author_id, new.post_id, new.id);
    end if;
  end if;

  -- moderation feed: every new real comment goes to each admin (except the admin's own, and except the admin who was
  -- just told about it as the parent author)
  insert into public.notifications (user_id, type, actor_id, post_id, comment_id)
  select p.id, 'post_comment', new.author_id, new.post_id, new.id
    from public.profiles p
   where p.is_admin and p.id <> new.author_id and p.id is distinct from parent_author;

  return new;
exception when others then
  raise warning 'comments_after_insert_notify failed for %: %', new.id, sqlerrm;
  return new;
end;
$$;

create or replace function public.profiles_after_insert_notify()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.notifications (user_id, type, actor_id)
  select p.id, 'signup', new.id from public.profiles p where p.is_admin and p.id <> new.id;
  return new;
exception when others then
  raise warning 'profiles_after_insert_notify failed for %: %', new.id, sqlerrm;
  return new;
end;
$$;

revoke all on function public.comments_after_insert_notify() from public, anon, authenticated;
revoke all on function public.profiles_after_insert_notify() from public, anon, authenticated;

drop trigger if exists comments_notify on public.comments;
create trigger comments_notify after insert on public.comments
  for each row execute function public.comments_after_insert_notify();

drop trigger if exists profiles_notify_signup on public.profiles;
create trigger profiles_notify_signup after insert on public.profiles
  for each row execute function public.profiles_after_insert_notify();

-- ---------------------------------------------------------------------------
-- Functions the site calls
-- ---------------------------------------------------------------------------
-- The bell's list: newest first, with the actor's name and picture, hiding notifications whose comment was deleted.
-- security INVOKER: Row Level Security applies, so it can only ever return the caller's own rows.
create or replace function public.my_notifications(p_limit int default 30)
returns table (id uuid, type text, actor_id uuid, actor_username text, actor_avatar text, post_id text,
               comment_id uuid, detail text, created_at timestamptz, read_at timestamptz)
language sql stable security invoker set search_path = ''
as $$
  select n.id, n.type, n.actor_id, a.username, a.avatar_url, n.post_id, n.comment_id, n.detail, n.created_at, n.read_at
    from public.notifications n
    left join public.profiles a  on a.id = n.actor_id
    left join public.comments c  on c.id = n.comment_id
    left join public.comments pc on pc.id = c.parent_id
   where n.user_id = (select auth.uid())
     and not (n.comment_id is not null and coalesce(c.deleted, true))
     and not (n.type = 'reply' and coalesce(pc.deleted, false))
   order by n.created_at desc
   limit least(greatest(coalesce(p_limit, 30), 1), 100)
$$;

create or replace function public.unread_count()
returns int language sql stable security invoker set search_path = ''
as $$
  select count(*)::int
    from public.notifications n
    left join public.comments c  on c.id = n.comment_id
    left join public.comments pc on pc.id = c.parent_id
   where n.user_id = (select auth.uid()) and n.read_at is null
     and not (n.comment_id is not null and coalesce(c.deleted, true))
     and not (n.type = 'reply' and coalesce(pc.deleted, false))
$$;

-- Mark everything of mine as read; returns how many rows changed.
create or replace function public.mark_all_read()
returns int language plpgsql security invoker set search_path = ''
as $$
declare n int;
begin
  update public.notifications set read_at = now() where user_id = (select auth.uid()) and read_at is null;
  get diagnostics n = row_count;
  return n;
end;
$$;

-- Called by the site when a BANNED account clicks Reply / a vote arrow / submit. Does nothing for anyone else.
-- p_kind is 'comment' or 'vote'; p_post (optional) is the posts.json id of the page they were on.
create or replace function public.report_banned_attempt(p_kind text, p_post text default null)
returns void language plpgsql security definer set search_path = ''
as $$
declare uid uuid := (select auth.uid());
begin
  if uid is null or not public.is_banned() or p_kind not in ('comment', 'vote') then return; end if;
  if p_post is not null and p_post !~ '^[a-z0-9-]{1,80}$' then p_post := null; end if;

  insert into public.notifications (user_id, type, actor_id, post_id, detail)
  select p.id, 'banned_activity', uid, p_post, p_kind
    from public.profiles p
   where p.is_admin and p.id <> uid
     and not exists (select 1 from public.notifications x
                      where x.user_id = p.id and x.type = 'banned_activity' and x.actor_id = uid and x.detail = p_kind
                        and x.created_at > now() - interval '1 hour');
exception when others then
  raise warning 'report_banned_attempt failed for %: %', uid, sqlerrm;
end;
$$;

-- Function privileges: nobody by default, then exactly what the site needs.
revoke all on function public.my_notifications(int), public.unread_count(), public.mark_all_read(),
  public.report_banned_attempt(text, text) from public, anon, authenticated;
grant execute on function public.my_notifications(int), public.unread_count(), public.mark_all_read(),
  public.report_banned_attempt(text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.notifications enable row level security;

revoke all on public.notifications from anon, authenticated;
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;   -- column-level: nothing else can change
-- no insert, no delete grant and no insert/delete policy: rows come from the triggers above only

drop policy if exists "Members see own notifications"       on public.notifications;
drop policy if exists "Members mark own notifications read" on public.notifications;

create policy "Members see own notifications" on public.notifications
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Members mark own notifications read" on public.notifications
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Realtime (optional; the site also reloads the list whenever the bell is opened and on every page load)
-- Adds the table to Supabase's realtime publication so a new notification updates the badge at once.
-- Skipped silently where that publication does not exist.
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications') then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;

-- Tell the API to pick up the new table and functions right away.
notify pgrst, 'reload schema';
