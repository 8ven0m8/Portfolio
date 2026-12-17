-- r/PranjalSapkota: comments, votes, karma and moderation (step 2 of accounts).
-- Run AFTER supabase/schema.sql: paste this whole file into Supabase > SQL Editor > New query > Run.
-- It is safe to run again, and it never drops or rewrites profile data (it only ADDS two columns to profiles).
--
-- What it sets up
--   * profiles.is_admin / profiles.banned (visitors can NOT change them; see "Privileges" below).
--   * public.comments  - visitor comments and replies. A reply points at a real comment (parent_id) or at one of
--                        the made-up comments in data/posts.json (parent_seed, e.g. "welcome:0.1").
--   * public.votes     - one up/down vote per account per item. Items are real posts ('post' + posts.json id),
--                        real comments ('comment' + comments.id) and the seed comments ('seed' + "<postId>:<path>").
--                        Individual votes are private; the site reads sums through the functions below.
--   * Functions        - feed_stats, thread_stats, comment_scores, user_karma, cast_vote, set_banned (+ helpers).
--   * Row Level Security on both tables, a spam limit (5 comments per user per minute) and soft deletes.
--
-- Displayed score = the number in posts.json (post "votes", seed comment "v") + the sum of real votes.
-- Karma = real votes OTHER people gave to your comments that are still visible (self-votes and votes on
-- removed comments do not count).
--
-- AFTER your first real GitHub login, make yourself admin ONCE (uncomment and run this single line):
--   update public.profiles set is_admin = true where username = '8ven0m8';

-- ---------------------------------------------------------------------------
-- Profiles: admin + banned flags
-- ---------------------------------------------------------------------------
alter table public.profiles add column if not exists is_admin boolean not null default false;
alter table public.profiles add column if not exists banned   boolean not null default false;

-- Privileges. Reset to exactly what step 1 allowed (read everything, edit ONLY the bio) so the new columns are
-- read-only for every browser session. Admin actions go through public.set_banned() below, never a direct UPDATE.
revoke update on public.profiles from anon, authenticated;
grant  update (bio) on public.profiles to authenticated;

-- ---------------------------------------------------------------------------
-- Helpers used by the policies (security definer: they read profiles regardless of the caller's own rights)
-- ---------------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce((select p.is_admin from public.profiles p where p.id = (select auth.uid())), false) $$;

create or replace function public.is_banned()
returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce((select p.banned from public.profiles p where p.id = (select auth.uid())), false) $$;

-- ---------------------------------------------------------------------------
-- Comments
-- ---------------------------------------------------------------------------
create table if not exists public.comments (
  id          uuid primary key default gen_random_uuid(),
  post_id     text not null,                                   -- posts.json "id", e.g. 'welcome'
  parent_id   uuid references public.comments (id) on delete cascade,
  parent_seed text,                                            -- reply to a seed comment: "<postId>:<path>", e.g. 'welcome:0.1'
  author_id   uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  body        text not null,
  created_at  timestamptz not null default now(),
  edited_at   timestamptz,
  deleted     boolean not null default false,
  constraint comments_body_length     check (char_length(body) between 1 and 5000),
  constraint comments_body_not_blank  check (body ~ '\S'),
  constraint comments_post_id_format  check (post_id ~ '^[a-z0-9-]{1,80}$'),
  constraint comments_one_parent      check (parent_id is null or parent_seed is null),
  constraint comments_parent_seed_ok  check (parent_seed is null
                                             or (parent_seed ~ '^[a-z0-9-]{1,80}:[0-9]+(\.[0-9]+)*$'
                                                 and split_part(parent_seed, ':', 1) = post_id))
);
comment on table public.comments is 'Visitor comments. Soft-deleted (deleted = true, body replaced) so replies keep their place.';

create index if not exists comments_post_idx   on public.comments (post_id, created_at);
create index if not exists comments_author_idx on public.comments (author_id, created_at desc);
create index if not exists comments_parent_idx on public.comments (parent_id);

-- Insert guard: reply target must be a live comment on the same post; spam limit of 5 per user per minute.
create or replace function public.comments_before_insert()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare recent int;
begin
  new.deleted := false;
  new.edited_at := null;

  if new.parent_id is not null and not exists (
       select 1 from public.comments c where c.id = new.parent_id and c.post_id = new.post_id and not c.deleted) then
    raise exception 'That comment is gone, so it can''t be replied to.' using errcode = 'P0001';
  end if;

  select count(*) into recent from public.comments c
   where c.author_id = new.author_id and c.created_at > now() - interval '1 minute';
  if recent >= 5 then
    raise exception 'Too many comments: please wait a minute before posting again.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

-- Update guard: a deleted comment is frozen; deleting blanks the text; only the author can edit the text.
create or replace function public.comments_before_update()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if old.deleted then
    raise exception 'This comment was deleted and can''t be changed.' using errcode = 'P0001';
  end if;
  if new.deleted then
    new.body := '[deleted]';
    new.edited_at := old.edited_at;
  elsif new.body is distinct from old.body then
    if (select auth.uid()) is distinct from old.author_id then
      raise exception 'Only the author can edit a comment.' using errcode = '42501';
    end if;
    new.edited_at := now();
  end if;
  return new;
end;
$$;

revoke all on function public.comments_before_insert() from public, anon, authenticated;
revoke all on function public.comments_before_update() from public, anon, authenticated;

drop trigger if exists comments_before_insert on public.comments;
create trigger comments_before_insert before insert on public.comments
  for each row execute function public.comments_before_insert();

drop trigger if exists comments_before_update on public.comments;
create trigger comments_before_update before update on public.comments
  for each row execute function public.comments_before_update();

-- ---------------------------------------------------------------------------
-- Votes
-- ---------------------------------------------------------------------------
create table if not exists public.votes (
  user_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  target_type text not null check (target_type in ('post', 'comment', 'seed')),
  target_id   text not null,
  value       smallint not null check (value in (-1, 1)),
  created_at  timestamptz not null default now(),
  primary key (user_id, target_type, target_id),
  constraint votes_target_id_format check (
       (target_type = 'post'    and target_id ~ '^[a-z0-9-]{1,80}$')
    or (target_type = 'seed'    and target_id ~ '^[a-z0-9-]{1,80}:[0-9]+(\.[0-9]+)*$')
    or (target_type = 'comment' and target_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'))
);
comment on table public.votes is 'One row per account per item. Private: the site only ever reads sums (see the functions below).';
create index if not exists votes_target_idx on public.votes (target_type, target_id);

-- A vote on a real comment needs a live comment behind it.
create or replace function public.votes_before_insert()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.target_type = 'comment' and not exists (
       select 1 from public.comments c where c.id = new.target_id::uuid and not c.deleted) then
    raise exception 'That comment is gone, so it can''t be voted on.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function public.votes_before_insert() from public, anon, authenticated;
drop trigger if exists votes_before_insert on public.votes;
create trigger votes_before_insert before insert on public.votes
  for each row execute function public.votes_before_insert();

-- ---------------------------------------------------------------------------
-- Score and karma functions (security definer: they sum votes the caller is not allowed to list one by one)
-- ---------------------------------------------------------------------------
-- Sum for one target.
create or replace function public.vote_total(p_type text, p_id text)
returns int language sql stable security definer set search_path = ''
as $$ select coalesce(sum(v.value), 0)::int from public.votes v where v.target_type = p_type and v.target_id = p_id $$;

-- Home feed: one row per post that has any real vote or comment (post score, live comment count, the caller's own vote).
create or replace function public.feed_stats()
returns table (post_id text, score int, comments int, my_vote smallint)
language sql stable security definer set search_path = ''
as $$
  with v as (
    select x.target_id as pid, sum(x.value)::int as score,
           max(x.value) filter (where x.user_id = (select auth.uid()))::smallint as mine
      from public.votes x where x.target_type = 'post' group by x.target_id),
  c as (
    select y.post_id as pid, count(*)::int as n from public.comments y where not y.deleted group by y.post_id)
  select coalesce(v.pid, c.pid), coalesce(v.score, 0), coalesce(c.n, 0), v.mine
    from v full join c on v.pid = c.pid
$$;

-- One post page: scores (and the caller's own vote) for the post, its seed comments and its real comments.
create or replace function public.thread_stats(p_post text)
returns table (target_type text, target_id text, score int, my_vote smallint)
language sql stable security definer set search_path = ''
as $$
  select v.target_type, v.target_id, sum(v.value)::int,
         max(v.value) filter (where v.user_id = (select auth.uid()))::smallint
    from public.votes v
   where (v.target_type = 'post'    and v.target_id = p_post)
      or (v.target_type = 'seed'    and left(v.target_id, length(p_post) + 1) = p_post || ':')
      or (v.target_type = 'comment' and v.target_id in (select c.id::text from public.comments c where c.post_id = p_post))
   group by v.target_type, v.target_id
$$;

-- Scores for a list of real comments (profile page).
create or replace function public.comment_scores(p_ids uuid[])
returns table (id uuid, score int)
language sql stable security definer set search_path = ''
as $$
  select v.target_id::uuid, sum(v.value)::int
    from public.votes v
   where v.target_type = 'comment' and v.target_id = any (p_ids::text[])
   group by v.target_id
$$;

-- Karma: votes from other people on a user's visible comments.
create or replace function public.user_karma(p_user uuid)
returns int language sql stable security definer set search_path = ''
as $$
  select coalesce(sum(v.value), 0)::int
    from public.comments c
    join public.votes v on v.target_type = 'comment' and v.target_id = c.id::text
   where c.author_id = p_user and not c.deleted and v.user_id <> c.author_id
$$;

-- Vote, switch or clear (p_value 1, -1 or 0) in one call; returns the new total for that target.
-- security INVOKER on purpose: the Row Level Security rules on public.votes (logged in, not banned, own row) apply.
create or replace function public.cast_vote(p_type text, p_id text, p_value int)
returns int language plpgsql security invoker set search_path = ''
as $$
declare uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'Log in to vote.' using errcode = '28000';
  end if;
  if p_value not in (-1, 0, 1) then
    raise exception 'A vote is up (1), down (-1) or cleared (0).' using errcode = '22023';
  end if;
  if p_value = 0 then
    delete from public.votes v where v.user_id = uid and v.target_type = p_type and v.target_id = p_id;
  else
    insert into public.votes (user_id, target_type, target_id, value)
    values (uid, p_type, p_id, p_value::smallint)
    on conflict (user_id, target_type, target_id) do update set value = excluded.value;
  end if;
  return public.vote_total(p_type, p_id);
end;
$$;

-- Moderation: only an admin, never on another admin (so the owner can't be locked out).
create or replace function public.set_banned(p_user uuid, p_banned boolean)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Only an admin can do that.' using errcode = '42501';
  end if;
  if exists (select 1 from public.profiles p where p.id = p_user and p.is_admin) then
    raise exception 'Admins can''t be banned.' using errcode = 'P0001';
  end if;
  update public.profiles set banned = coalesce(p_banned, false) where id = p_user;
end;
$$;

-- Function privileges: nobody by default, then exactly what the site needs.
revoke all on function public.is_admin(), public.is_banned(), public.vote_total(text, text), public.feed_stats(),
  public.thread_stats(text), public.comment_scores(uuid[]), public.user_karma(uuid),
  public.cast_vote(text, text, int), public.set_banned(uuid, boolean) from public, anon, authenticated;
grant execute on function public.vote_total(text, text), public.feed_stats(), public.thread_stats(text),
  public.comment_scores(uuid[]), public.user_karma(uuid) to anon, authenticated;
grant execute on function public.is_admin(), public.is_banned(), public.cast_vote(text, text, int),
  public.set_banned(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.comments enable row level security;
alter table public.votes    enable row level security;

-- Start from nothing, then grant back only what the site needs (column-level where it matters).
revoke all on public.comments from anon, authenticated;
grant select on public.comments to anon, authenticated;
grant insert (post_id, parent_id, parent_seed, author_id, body) on public.comments to authenticated;  -- not id/created_at/edited_at/deleted
grant update (body, deleted) on public.comments to authenticated;                                      -- nothing else can change
-- no delete grant: removal is always a soft delete

revoke all on public.votes from anon, authenticated;
grant select, delete on public.votes to authenticated;
grant insert (user_id, target_type, target_id, value) on public.votes to authenticated;
grant update (value) on public.votes to authenticated;

drop policy if exists "Comments are public"                   on public.comments;
drop policy if exists "Members can comment"                   on public.comments;
drop policy if exists "Author edits or deletes own comment"   on public.comments;
drop policy if exists "Admin removes any comment"             on public.comments;
drop policy if exists "Members see own votes"                 on public.votes;
drop policy if exists "Members cast votes"                    on public.votes;
drop policy if exists "Members change own votes"              on public.votes;
drop policy if exists "Members remove own votes"              on public.votes;

-- Anyone can read comments.
create policy "Comments are public" on public.comments
  for select to anon, authenticated using (true);

-- Logged in, not banned, and only as yourself (this is what stops impersonation).
create policy "Members can comment" on public.comments
  for insert to authenticated
  with check (author_id = (select auth.uid()) and not public.is_banned());

-- Edit or soft-delete your own live comment (the trigger blanks the text on delete and stamps edited_at).
create policy "Author edits or deletes own comment" on public.comments
  for update to authenticated
  using (author_id = (select auth.uid()) and not public.is_banned() and not deleted)
  with check (author_id = (select auth.uid()));

-- Admin may soft-delete any comment. (The trigger still stops an admin editing someone else's words.)
create policy "Admin removes any comment" on public.comments
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Votes are private to their owner; totals come from the functions above.
create policy "Members see own votes" on public.votes
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Members cast votes" on public.votes
  for insert to authenticated with check (user_id = (select auth.uid()) and not public.is_banned());
create policy "Members change own votes" on public.votes
  for update to authenticated
  using (user_id = (select auth.uid()) and not public.is_banned())
  with check (user_id = (select auth.uid()));
create policy "Members remove own votes" on public.votes
  for delete to authenticated using (user_id = (select auth.uid()) and not public.is_banned());

-- Tell the API to pick up the new tables and functions right away.
notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- ONE-TIME ADMIN BOOTSTRAP: run this by hand, once, after 8ven0m8's first real GitHub login (uncomment it):
-- update public.profiles set is_admin = true where username = '8ven0m8';
-- ---------------------------------------------------------------------------
