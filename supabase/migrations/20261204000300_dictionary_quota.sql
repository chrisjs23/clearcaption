create table clearcaption_private.dictionary_daily_totals (
  usage_day date primary key,
  attempts smallint not null default 0 check (attempts between 0 and 100)
);

create table clearcaption_private.dictionary_user_totals (
  usage_day date not null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  attempts smallint not null check (attempts between 1 and 10),
  primary key (usage_day, user_id)
);

alter table clearcaption_private.dictionary_daily_totals enable row level security;
alter table clearcaption_private.dictionary_user_totals enable row level security;
revoke all on clearcaption_private.dictionary_daily_totals, clearcaption_private.dictionary_user_totals
  from public, anon, authenticated;

create function public.reserve_dictionary_lookup() returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  today_utc date := (statement_timestamp() at time zone 'UTC')::date;
  daily_attempts smallint;
begin
  if actor is null then
    raise insufficient_privilege using message = 'Sign in to use the dictionary.';
  end if;

  -- Serialize reservations for this day before touching individual user counts.
  insert into clearcaption_private.dictionary_daily_totals (usage_day) values (today_utc)
    on conflict (usage_day) do nothing;
  select attempts into strict daily_attempts from clearcaption_private.dictionary_daily_totals
    where usage_day = today_utc for update;
  if daily_attempts >= 100 then
    return 'global_limit';
  end if;

  insert into clearcaption_private.dictionary_user_totals as existing (usage_day, user_id, attempts)
    values (today_utc, actor, 1)
    on conflict (usage_day, user_id) do update set attempts = existing.attempts + 1
    where existing.attempts < 10;
  if not found then
    return 'user_limit';
  end if;

  update clearcaption_private.dictionary_daily_totals set attempts = attempts + 1
    where usage_day = today_utc;
  return 'allowed';
end;
$$;
revoke all on function public.reserve_dictionary_lookup() from public, anon, authenticated;
grant execute on function public.reserve_dictionary_lookup() to authenticated;
