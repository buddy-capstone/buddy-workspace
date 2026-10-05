-- Run as the local postgres owner: psql -v ON_ERROR_STOP=1 -f bootstrap.sql.
-- Every mutation is rolled back. No production endpoint is involved.
begin;
set local plpgsql.check_asserts = on;
do $$
begin
  assert (select count(*) = 1 from public.demo_organizations), 'Expected one synthetic demo';
  assert exists (
    select 1 from public.demo_organizations
    where id = '00000000-0000-4000-8000-000000000001'
      and name = 'BUDDY 가상 대학 장학금 데모' and is_synthetic
  ), 'Synthetic seed mismatch';
  assert (select relrowsecurity from pg_class
          where oid = 'public.demo_organizations'::regclass), 'RLS must be enabled';
  assert not has_table_privilege('anon', 'public.demo_organizations', 'SELECT'),
    'Anonymous reads must be denied';
  assert not has_table_privilege('authenticated', 'public.demo_organizations', 'SELECT'),
    'Authenticated reads need explicit authorization';
  begin
    insert into public.demo_organizations (id, name, is_synthetic)
    values ('00000000-0000-4000-8000-000000000002', 'Rejected non-synthetic demo', false);
    raise exception 'Non-synthetic row was accepted';
  exception when check_violation then
    null;
  end;
  begin
    set local role anon;
    perform * from public.demo_organizations;
    raise exception 'Anonymous query unexpectedly succeeded';
  exception when insufficient_privilege then
    null;
  end;
  begin
    set local role authenticated;
    perform * from public.demo_organizations;
    raise exception 'Authenticated query unexpectedly succeeded';
  exception when insufficient_privilege then
    null;
  end;
end $$;
rollback;
