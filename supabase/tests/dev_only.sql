-- Self-check for 0007: an owner (admin) cannot change receipt or sticker designs. Needs one active admin. Rolls back:
--   docker exec -i supabase_db_star_hub_pos psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/dev_only.sql
begin;
do $$
declare n int;
begin
  perform set_config('request.jwt.claims', json_build_object('sub',
    (select id from app.profiles where active and role = 'admin' limit 1))::text, true);
  set local role authenticated;
  assert app.is_admin() and not app.is_super(), 'test needs an active admin who is not super admin';
  assert (select count(*) from app.invoice_templates) > 0, 'owner can read receipt designs';
  update app.invoice_templates set html = 'x'; get diagnostics n = row_count;
  assert n = 0, 'owner changed a receipt design';
  update app.sticker_templates set layout = '[]'; get diagnostics n = row_count;
  assert n = 0, 'owner changed a sticker design';
  reset role;
end $$;
rollback;
\echo dev_only: pass
