create schema clearcaption_private;
revoke all on schema clearcaption_private from public, anon, authenticated;
grant usage on schema clearcaption_private to authenticated;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role text not null default 'user' check (role in ('user', 'admin')),
  caption_size text not null default 'medium' check (caption_size in ('small', 'medium', 'large')),
  high_contrast boolean not null default false,
  auto_scroll boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.transcripts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title text not null check (char_length(title) <= 160 and title ~ '[^[:space:]]'),
  content text not null check (char_length(content) <= 100000 and content ~ '[^[:space:]]'),
  duration_seconds integer check (duration_seconds >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index transcripts_owner_created_idx on public.transcripts (owner_id, created_at desc);

alter table public.profiles enable row level security;
alter table public.transcripts enable row level security;
revoke all on public.profiles, public.transcripts from public, anon, authenticated;
grant select on public.profiles, public.transcripts to authenticated;
grant update (caption_size, high_contrast, auto_scroll) on public.profiles to authenticated;
grant insert (title, content, duration_seconds), update (title, content, duration_seconds),
  delete on public.transcripts to authenticated;

-- Read only the caller's database role without re-entering the profile SELECT policy.
create function clearcaption_private.is_admin() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles where id = (select auth.uid()) and role = 'admin'
  );
$$;
revoke all on function clearcaption_private.is_admin() from public, anon, authenticated;
grant execute on function clearcaption_private.is_admin() to authenticated;

create policy profiles_read on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select clearcaption_private.is_admin()));
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy transcripts_read on public.transcripts for select to authenticated
  using (owner_id = (select auth.uid()) or (select clearcaption_private.is_admin()));
create policy transcripts_insert_own on public.transcripts for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy transcripts_update_own on public.transcripts for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy transcripts_delete_own on public.transcripts for delete to authenticated
  using (owner_id = (select auth.uid()));

create function clearcaption_private.provision_profile() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id) values (new.id);
  return new;
end;
$$;
revoke all on function clearcaption_private.provision_profile() from public, anon, authenticated;
create trigger clearcaption_provision_profile after insert on auth.users
  for each row execute function clearcaption_private.provision_profile();
insert into public.profiles (id) select id from auth.users on conflict (id) do nothing;

create function clearcaption_private.touch_transcript() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.updated_at = statement_timestamp();
  return new;
end;
$$;
revoke all on function clearcaption_private.touch_transcript() from public, anon, authenticated;
create trigger clearcaption_touch_transcript before update on public.transcripts
  for each row execute function clearcaption_private.touch_transcript();
