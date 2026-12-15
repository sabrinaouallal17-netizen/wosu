-- WOSU! - database for accounts, the Workshop, profiles, comments and stats.
-- Run this whole file once in Supabase: SQL Editor > New query > paste > Run.
-- It is safe to run again (it only creates what is missing and replaces the rules).

-- ---------- players ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null check (username ~ '^[A-Za-z0-9_-]{3,20}$'),
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index if not exists profiles_username_lower on public.profiles (lower(username));
alter table public.profiles add column if not exists banned boolean not null default false;

-- names nobody can take (no fake staff accounts)
create or replace function public.reserved_name(name text) returns boolean
language sql immutable as $$
  select lower(coalesce(name, '')) ~ '^(mod|mods|staff|support|help|system|root|owner|wosu|wosu_official|osu|peppy|null|undefined|guest|player|anonymous|everyone|here)$'
      or lower(coalesce(name, '')) ~ '(admin|adm1n|moderat|official)';
$$;

-- a profile is made automatically when someone signs up (the name comes from the sign-up form)
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare name text := new.raw_user_meta_data ->> 'username';
begin
  if name is null or name !~ '^[A-Za-z0-9_-]{3,20}$' then raise exception 'invalid player name'; end if;
  if public.reserved_name(name) then raise exception 'this player name is not available'; end if;
  insert into public.profiles (id, username) values (new.id, name);
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- lets the sign-up form check a name before creating the account
create or replace function public.username_taken(name text) returns boolean
language sql security definer set search_path = public stable as $$
  select public.reserved_name(name) or exists (select 1 from public.profiles where lower(username) = lower(name));
$$;
grant execute on function public.username_taken(text) to anon, authenticated;

create or replace function public.is_admin() returns boolean
language sql security definer set search_path = public stable as $$
  select coalesce((select is_admin from public.profiles where id = auth.uid()), false);
$$;

create or replace function public.is_banned() returns boolean
language sql security definer set search_path = public stable as $$
  select coalesce((select banned from public.profiles where id = auth.uid()), false);
$$;

alter table public.profiles enable row level security;
drop policy if exists "profiles are public" on public.profiles;
create policy "profiles are public" on public.profiles for select using (true);
-- nobody can change a name, the admin flag or a ban from the game (only in the Table Editor)

-- ---------- records (maps, profile pages, comments, stats, reports, moderation) ----------
create table if not exists public.records (
  id uuid primary key default gen_random_uuid(),
  collection text not null,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  username text not null default '',
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists records_collection on public.records (collection, created_at desc);
create index if not exists records_user_time on public.records (user_id, created_at desc);

-- the author and their name always come from the account, never from the page
create or replace function public.records_stamp() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    -- anti-spam: at most 20 new records per minute and 300 per day for each player
    if (select count(*) from public.records where user_id = auth.uid() and created_at > now() - interval '1 minute') >= 20
       or (select count(*) from public.records where user_id = auth.uid() and created_at > now() - interval '1 day') >= 300 then
      raise exception 'slow down: too many changes in a short time';
    end if;
    new.user_id := auth.uid();
    new.created_at := now();
  else
    new.user_id := old.user_id;
    new.collection := old.collection;
    new.created_at := old.created_at;
  end if;
  new.username := coalesce((select username from public.profiles where id = new.user_id), '');
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists records_stamp on public.records;
create trigger records_stamp before insert or update on public.records for each row execute function public.records_stamp();

alter table public.records enable row level security;
drop policy if exists "records are public" on public.records;
drop policy if exists "players add records" on public.records;
drop policy if exists "players change their records" on public.records;
drop policy if exists "players delete their records" on public.records;

create policy "records are public" on public.records for select using (true);

create policy "players add records" on public.records for insert to authenticated with check (
  auth.uid() is not null
  and not public.is_banned()
  and pg_column_size(data) < 64000
  and collection in ('wosu_workshop_v1', 'wosu_report_v1', 'wosu_stats_v1', 'wosu_profile_v1', 'wosu_comment_v1',
                     'wosu_comment_hide_v1', 'wosu_beatmap_v1', 'wosu_moderation_v1')
  -- official maps and moderation decisions: admins only
  and (collection not in ('wosu_moderation_v1', 'wosu_beatmap_v1') or public.is_admin())
);

create policy "players change their records" on public.records for update to authenticated
  using (user_id = auth.uid() and not public.is_banned())
  with check (user_id = auth.uid() and pg_column_size(data) < 64000);

create policy "players delete their records" on public.records for delete to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- ---------- upload log (the "upload" function uses it to limit how much each player sends) ----------
create table if not exists public.upload_log (
  id bigserial primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  bytes bigint not null check (bytes > 0),
  created_at timestamptz not null default now()
);
create index if not exists upload_log_user on public.upload_log (user_id, created_at desc);
alter table public.upload_log enable row level security;
drop policy if exists "players see their uploads" on public.upload_log;
drop policy if exists "players log their uploads" on public.upload_log;
create policy "players see their uploads" on public.upload_log for select to authenticated using (user_id = auth.uid());
create policy "players log their uploads" on public.upload_log for insert to authenticated with check (user_id = auth.uid() and not public.is_banned());

-- ---------- what the game's public key may touch (the row rules above still decide row by row) ----------
grant usage on schema public to anon, authenticated;
grant select on public.profiles to anon, authenticated;
revoke insert, update, delete on public.profiles from anon, authenticated;
grant select on public.records to anon, authenticated;
revoke insert, update, delete on public.records from anon;
grant insert, update, delete on public.records to authenticated;
revoke all on public.upload_log from anon;
grant select, insert on public.upload_log to authenticated;
grant usage on sequence public.upload_log_id_seq to authenticated;

-- ---------- live updates for the game ----------
do $$ begin
  alter publication supabase_realtime add table public.records;
exception when duplicate_object then null; end $$;
