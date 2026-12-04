-- Run as an operator against a migrated development database. All changes roll back.
begin;

insert into auth.users (id) values
  ('35a00000-0000-4000-8000-000000000001'),
  ('35a00000-0000-4000-8000-000000000002');

-- Lock this day's total until rollback, isolating the boundary values in this test.
insert into clearcaption_private.dictionary_daily_totals (usage_day, attempts)
  values ((statement_timestamp() at time zone 'UTC')::date, 0)
  on conflict (usage_day) do update set attempts = 0;

set local role anon;
do $$
begin
  if has_function_privilege(current_user, 'public.reserve_dictionary_lookup()', 'EXECUTE') then
    raise exception 'Anonymous caller can reserve quota';
  end if;
end;
$$;

set local role authenticated;
set local request.jwt.claims = '{}';
do $$
begin
  begin
    perform public.reserve_dictionary_lookup();
    raise exception 'Reservation accepted without an identity';
  exception when insufficient_privilege then null;
  end;
  if has_table_privilege(current_user, 'clearcaption_private.dictionary_daily_totals', 'SELECT, INSERT, UPDATE, DELETE')
    or has_table_privilege(current_user, 'clearcaption_private.dictionary_user_totals', 'SELECT, INSERT, UPDATE, DELETE') then
    raise exception 'Authenticated caller has direct counter access';
  end if;
end;
$$;

set local request.jwt.claims = '{"sub":"35a00000-0000-4000-8000-000000000001","role":"authenticated"}';
set local time zone 'Pacific/Kiritimati';
do $$
begin
  for i in 1..10 loop
    if public.reserve_dictionary_lookup() <> 'allowed' then
      raise exception 'Expected ten successful reservations';
    end if;
  end loop;
  if public.reserve_dictionary_lookup() <> 'user_limit' then
    raise exception 'Expected eleventh lookup to reach user limit';
  end if;
end;
$$;

reset role;
do $$
begin
  if (select attempts from clearcaption_private.dictionary_daily_totals
      where usage_day = (statement_timestamp() at time zone 'UTC')::date) is distinct from 10 then
    raise exception 'User-limit denial changed the global count or used the wrong day';
  end if;
end;
$$;

update clearcaption_private.dictionary_daily_totals set attempts = 99
  where usage_day = (statement_timestamp() at time zone 'UTC')::date;
set local role authenticated;
set local request.jwt.claims = '{"sub":"35a00000-0000-4000-8000-000000000002","role":"authenticated"}';
set local time zone 'Pacific/Honolulu';
do $$
begin
  if public.reserve_dictionary_lookup() <> 'allowed' then
    raise exception 'Expected the last global slot to be available';
  end if;
  if public.reserve_dictionary_lookup() <> 'global_limit' then
    raise exception 'Expected the global limit';
  end if;
end;
$$;

reset role;
do $$
begin
  if (select attempts from clearcaption_private.dictionary_user_totals
      where usage_day = (statement_timestamp() at time zone 'UTC')::date
        and user_id = '35a00000-0000-4000-8000-000000000002') is distinct from 1 then
    raise exception 'Global-limit denial changed the user count';
  end if;
end;
$$;
rollback;
