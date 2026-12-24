-- Self-check for 0007 and 0014: an owner (admin) changes designs only while the developer allows it, and never the raw
-- HTML or which design is used. Needs one active admin. Rolls back:
--   docker exec -i supabase_db_star_hub_pos psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/dev_only.sql
begin;
do $$
declare n int; cmd text;
begin
  perform set_config('request.jwt.claims', json_build_object('sub',
    (select id from app.profiles where active and role = 'admin' limit 1))::text, true);
  insert into app.settings values ('feature:designs', 'false') on conflict (key) do update set value = 'false';
  set local role authenticated;
  assert app.is_admin() and not app.is_super(), 'test needs an active admin who is not super admin';
  assert (select count(*) from app.invoice_templates) > 0, 'owner can read receipt designs';
  update app.invoice_templates set layout = '[]'; get diagnostics n = row_count;
  assert n = 0, 'owner changed a receipt design';
  update app.sticker_templates set layout = '[]'; get diagnostics n = row_count;
  assert n = 0, 'owner changed a sticker design';

  reset role;
  update app.settings set value = 'true' where key = 'feature:designs';
  set local role authenticated;
  update app.invoice_templates set layout = '[]', width_mm = 58; get diagnostics n = row_count;
  assert n > 0, 'owner may change a receipt design once allowed';
  update app.sticker_templates set layout = '[]', width_mm = 40, height_mm = 20; get diagnostics n = row_count;
  assert n > 0, 'owner may change a sticker design once allowed';
  foreach cmd in array array['update app.invoice_templates set html = ''x''', 'update app.invoice_templates set is_default = false',
    'update app.sticker_templates set is_default = false', 'delete from app.invoice_templates', 'delete from app.sticker_templates',
    'insert into app.invoice_templates (name, html) values (''x'', ''x'')', 'insert into app.sticker_templates (name) values (''x'')'] loop
    begin execute cmd; n := -1; exception when insufficient_privilege then n := 0; end;
    assert n = 0, 'should be refused: ' || cmd;
  end loop;
  reset role;
end $$;
rollback;
\echo dev_only: pass
