-- r/PranjalSapkota: visitor profiles (step 1 of accounts).
-- Paste this whole file into Supabase > SQL Editor > New query > Run. It is safe to run again.
--
-- What it sets up
--   * public.profiles: one public row per visitor who has logged in with GitHub.
--   * A trigger on auth.users that creates / refreshes that row from the GitHub identity.
--   * Row Level Security: everyone can read profiles; a logged-in visitor can change ONLY the bio of their
--     own row; nobody can insert or delete rows from the browser.
-- Email addresses are NOT copied here. They stay in Supabase's private auth.users table.

-- ---------------------------------------------------------------------------
-- Table
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  username     text not null unique,                      -- the GitHub login
  display_name text,
  avatar_url   text,
  bio          text,                                      -- optional, edited by the owner
  created_at   timestamptz not null default now(),
  constraint profiles_username_format check (username ~ '^[A-Za-z0-9-]{1,39}$'),
  constraint profiles_bio_length      check (bio is null or char_length(bio) <= 280)
);

comment on table public.profiles is 'Public visitor profiles, created from the GitHub login by a trigger. Not writable from the browser except bio.';

-- ---------------------------------------------------------------------------
-- Trigger: create / refresh the profile from the GitHub identity
-- ---------------------------------------------------------------------------
-- Runs as the table owner (security definer) so it can write despite the RLS rules below.
-- Only GitHub logins get a profile. The values are read from auth.identities, which GitHub fills in and the
-- visitor cannot edit; raw_user_meta_data (which a visitor CAN edit) is used only for the very first insert
-- of a GitHub signup. Bio is never touched here.
create or replace function public.handle_github_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  meta  jsonb;
  login text;
  uname text;
  dname text;
  pic   text;
begin
  select i.identity_data into meta
    from auth.identities i
   where i.user_id = new.id and i.provider = 'github'
   limit 1;

  if meta is null then
    if tg_op = 'INSERT' and coalesce(new.raw_app_meta_data ->> 'provider', '') = 'github' then
      meta := coalesce(new.raw_user_meta_data, '{}'::jsonb);   -- identity row is not written yet on first insert
    else
      return new;                                               -- not a GitHub account: no profile
    end if;
  end if;

  login := coalesce(meta ->> 'user_name', meta ->> 'preferred_username', meta ->> 'login');
  if login is null or login = '' then
    return new;
  end if;

  uname := left(regexp_replace(login, '[^A-Za-z0-9-]', '-', 'g'), 39);
  dname := coalesce(nullif(meta ->> 'full_name', ''), nullif(meta ->> 'name', ''), uname);
  pic   := meta ->> 'avatar_url';

  begin
    insert into public.profiles (id, username, display_name, avatar_url)
    values (new.id, uname, dname, pic)
    on conflict (id) do update
      set username = excluded.username, display_name = excluded.display_name, avatar_url = excluded.avatar_url;
  exception when unique_violation then
    -- Another account already holds this username (a GitHub login that was renamed and then reused).
    -- Keep both accounts working by making this one unique.
    uname := left(uname, 32) || '-' || left(replace(new.id::text, '-', ''), 6);
    insert into public.profiles (id, username, display_name, avatar_url)
    values (new.id, uname, dname, pic)
    on conflict (id) do update
      set username = excluded.username, display_name = excluded.display_name, avatar_url = excluded.avatar_url;
  end;

  return new;
exception when others then
  -- Never block a login because the profile could not be written; the problem shows up in the Postgres logs.
  raise warning 'handle_github_profile failed for %: %', new.id, sqlerrm;
  return new;
end;
$$;

revoke all on function public.handle_github_profile() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_github_profile();

-- Fires on every login (last_sign_in_at changes), so a new GitHub avatar or display name is picked up.
drop trigger if exists on_auth_user_updated on auth.users;
create trigger on_auth_user_updated
  after update of raw_user_meta_data, last_sign_in_at on auth.users
  for each row execute function public.handle_github_profile();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;

-- Start from nothing, then grant back only what the site needs.
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to anon, authenticated;
grant update (bio) on public.profiles to authenticated;   -- column-level: bio is the only editable column

drop policy if exists "Profiles are public"    on public.profiles;
drop policy if exists "Owner can edit own bio" on public.profiles;

-- Everyone, logged in or not, can read every profile.
create policy "Profiles are public"
  on public.profiles for select
  to anon, authenticated
  using (true);

-- A logged-in visitor can update their own row only (and, because of the grant above, only its bio).
create policy "Owner can edit own bio"
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- No insert or delete policies and no insert/delete grants: nobody can add or remove rows from the browser.
-- Rows are created by the trigger above and removed automatically if the auth user is deleted
-- (Authentication > Users > "..." > Delete user).
