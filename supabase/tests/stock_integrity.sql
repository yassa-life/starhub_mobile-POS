-- Self-check for 0003. Needs one active admin. Rolls back, but invoice and refund numbers it used are skipped:
--   docker exec -i supabase_db_star_hub_pos psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/stock_integrity.sql
begin;
update app.settings set value = 'true' where key like 'feature:%';
do $$
declare pid uuid; sid uuid; ok boolean;
begin
  perform set_config('request.jwt.claims', json_build_object('sub',
    (select id from app.profiles where active and role in ('admin','super_admin') limit 1))::text, true);
  pid := public.save_product('{"name":"check","selling_price":10,"stock":10}');
  sid := orders._build_sale(jsonb_build_array(jsonb_build_object('product_id', pid, 'qty', 3)),
    'online', 'pending', 0, 'cod', 'c', 'p', '', 'a', '', false);

  perform public.set_order_status(sid, 'cancelled');
  assert (select stock from inventory.products where id = pid) = 10, 'cancel returns stock';
  perform public.set_order_status(sid, 'confirmed');
  assert (select stock from inventory.products where id = pid) = 7, 'reopen takes stock again';

  -- editor opened at 10, 3 sold since, admin adds 5
  perform public.save_product(jsonb_build_object('id', pid, 'name', 'check', 'selling_price', 10, 'stock', 15, 'stock_was', 10));
  assert (select stock from inventory.products where id = pid) = 12, 'edit keeps sales made meanwhile';

  perform public.set_order_status(sid, 'cancelled');
  update inventory.products set stock = 2 where id = pid;
  begin perform public.set_order_status(sid, 'pending'); ok := false; exception when raise_exception then ok := true; end;
  assert ok, 'reopen refused without stock';

  begin perform public.create_sale(jsonb_build_array(jsonb_build_object('product_id', pid, 'qty', 1)), 0, 'bogus', null); ok := false;
  exception when raise_exception then ok := true; end;
  assert ok, 'unknown payment method refused';
end $$;
rollback;
