-- Run as a database owner on a migrated, isolated development database.
-- psql -X -v ON_ERROR_STOP=1 -f supabase/tests/authorization.sql
-- Each assertion runs with the active role's own privileges.
begin;

create function pg_temp.expect_rows(expected bigint, statement text)
returns void language plpgsql security invoker as $$
declare
  actual bigint;
begin
  execute statement;
  get diagnostics actual = row_count;
  if actual <> expected then
    raise exception 'Expected % rows, got % as %: %', expected, actual, current_user, statement;
  end if;
end;
$$;

create function pg_temp.expect_error(expected text[], statement text)
returns void language plpgsql security invoker as $$
begin
  begin
    execute statement;
  exception when others then
    if sqlstate = any(expected) then
      return;
    end if;
    raise;
  end;
  raise exception 'Expected SQLSTATE % as %: %', expected, current_user, statement;
end;
$$;

grant execute on function pg_temp.expect_rows(bigint, text), pg_temp.expect_error(text[], text)
  to anon, authenticated;

-- Synthetic fixtures: a standard user A, a standard user B and an operator-promoted admin.
insert into auth.users (id, raw_user_meta_data) values
  ('33a00000-0000-4000-8000-000000000001', '{"role":"admin"}'),
  ('33a00000-0000-4000-8000-000000000002', '{}'),
  ('33a00000-0000-4000-8000-000000000003', '{}');

select pg_temp.expect_rows(3, $q$
  select id from public.profiles
  where id in ('33a00000-0000-4000-8000-000000000001', '33a00000-0000-4000-8000-000000000002',
               '33a00000-0000-4000-8000-000000000003') and role = 'user'
$q$);
update public.profiles set role = 'admin' where id = '33a00000-0000-4000-8000-000000000003';

set local role anon;
select pg_temp.expect_error('{42501}', 'select id from public.profiles');
select pg_temp.expect_error('{42501}', 'select id from public.transcripts');
select pg_temp.expect_error('{42501}', $q$insert into public.transcripts (title,content) values ('anon','test')$q$);
select pg_temp.expect_error('{42501}', $q$update public.profiles set caption_size = 'large'$q$);
select pg_temp.expect_error('{42501}', $q$update public.transcripts set title = 'anon'$q$);
select pg_temp.expect_error('{42501}', 'delete from public.transcripts');

set local role authenticated;
set local request.jwt.claims = '{"sub":"33a00000-0000-4000-8000-000000000002","role":"authenticated"}';
select pg_temp.expect_rows(1, $q$insert into public.transcripts (title,content) values ('Test B','Synthetic B.')$q$);

set local request.jwt.claims = '{"sub":"33a00000-0000-4000-8000-000000000001","role":"authenticated"}';
select pg_temp.expect_rows(1, 'select id from public.profiles');
select pg_temp.expect_rows(1, $q$select id from public.profiles where id = auth.uid() and role = 'user'$q$);
select pg_temp.expect_rows(0, 'select id from public.transcripts');
select pg_temp.expect_rows(0, $q$select id from public.transcripts where owner_id = '33a00000-0000-4000-8000-000000000002'$q$);
select pg_temp.expect_rows(0, $q$update public.transcripts set content = 'Other' where owner_id <> auth.uid()$q$);
select pg_temp.expect_rows(0, 'delete from public.transcripts where owner_id <> auth.uid()');
select pg_temp.expect_rows(0, 'update public.profiles set auto_scroll = false where id <> auth.uid()');
select pg_temp.expect_error('{42501}', $q$update public.profiles set role = 'admin' where id = auth.uid()$q$);
select pg_temp.expect_error('{42501}', $q$insert into public.profiles (id,role) values (gen_random_uuid(),'admin')$q$);
select pg_temp.expect_error('{42501}', 'delete from public.profiles where id = auth.uid()');
select pg_temp.expect_error('{42501}', $q$
  insert into public.transcripts (owner_id,title,content)
  values ('33a00000-0000-4000-8000-000000000002','Other','Synthetic.')
$q$);

select pg_temp.expect_rows(1, $q$
  update public.profiles set caption_size = 'large', high_contrast = true, auto_scroll = false
  where id = auth.uid()
$q$);
select pg_temp.expect_rows(1, $q$
  select id from public.profiles where caption_size = 'large' and high_contrast and not auto_scroll
$q$);
select pg_temp.expect_error('{23514,22P02}', $q$update public.profiles set caption_size = 'invalid'$q$);

select pg_temp.expect_rows(1, $q$
  insert into public.transcripts (title,content,duration_seconds) values (repeat('T',160),repeat('C',100000),0)
$q$);
select pg_temp.expect_rows(1, $q$
  select id from public.transcripts where owner_id = auth.uid() and created_at is not null and updated_at is not null
$q$);
select pg_temp.expect_rows(1, $q$update public.transcripts set title = 'Test A', content = 'Synthetic A.'$q$);
select pg_temp.expect_error('{42501}', $q$
  update public.transcripts set owner_id = '33a00000-0000-4000-8000-000000000002' where owner_id = auth.uid()
$q$);
select pg_temp.expect_error('{23514,22001}', $q$update public.transcripts set title = repeat('T',161)$q$);
select pg_temp.expect_error('{23514,22001}', $q$update public.transcripts set content = repeat('C',100001)$q$);
select pg_temp.expect_error('{23514}', $q$update public.transcripts set title = '   '$q$);
select pg_temp.expect_error('{23514}', $q$update public.transcripts set content = '   '$q$);
select pg_temp.expect_error('{23514}', 'update public.transcripts set duration_seconds = -1');

set local request.jwt.claims = '{"sub":"33a00000-0000-4000-8000-000000000003","role":"authenticated"}';
select pg_temp.expect_rows(3, $q$
  select id from public.profiles
  where id in ('33a00000-0000-4000-8000-000000000001', '33a00000-0000-4000-8000-000000000002',
               '33a00000-0000-4000-8000-000000000003')
$q$);
select pg_temp.expect_rows(2, $q$
  select id from public.transcripts
  where (owner_id = '33a00000-0000-4000-8000-000000000001' and content = 'Synthetic A.')
     or (owner_id = '33a00000-0000-4000-8000-000000000002' and content = 'Synthetic B.')
$q$);
select pg_temp.expect_rows(0, 'update public.profiles set high_contrast = true where id <> auth.uid()');
select pg_temp.expect_rows(0, $q$update public.transcripts set title = 'Other' where owner_id <> auth.uid()$q$);
select pg_temp.expect_rows(0, 'delete from public.transcripts where owner_id <> auth.uid()');
select pg_temp.expect_error('{42501}', $q$update public.profiles set role = 'user' where id = auth.uid()$q$);
select pg_temp.expect_rows(1, $q$insert into public.transcripts (title,content) values ('Admin','Synthetic admin.')$q$);
select pg_temp.expect_rows(1, $q$update public.transcripts set title = 'Edited admin' where owner_id = auth.uid()$q$);
select pg_temp.expect_rows(1, 'delete from public.transcripts where owner_id = auth.uid()');

set local request.jwt.claims = '{"sub":"33a00000-0000-4000-8000-000000000001","role":"authenticated"}';
select pg_temp.expect_rows(1, 'delete from public.transcripts where owner_id = auth.uid()');
select pg_temp.expect_rows(0, 'select id from public.transcripts');

reset role;
delete from auth.users where id = '33a00000-0000-4000-8000-000000000002';
select pg_temp.expect_rows(0, $q$select id from public.profiles where id = '33a00000-0000-4000-8000-000000000002'$q$);
select pg_temp.expect_rows(0, $q$select id from public.transcripts where owner_id = '33a00000-0000-4000-8000-000000000002'$q$);

rollback;
