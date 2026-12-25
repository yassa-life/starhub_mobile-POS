-- Self-check for 0004. Needs one active admin. Rolls back, but invoice and refund numbers it used are skipped:
--   docker exec -i supabase_db_star_hub_pos psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/refunds.sql
begin;
update app.settings set value = 'true' where key like 'feature:%';
do $$
declare pid uuid; sid uuid; item uuid; rno text; ok boolean;
begin
  perform set_config('request.jwt.claims', json_build_object('sub',
    (select id from app.profiles where active and role in ('admin','super_admin') limit 1))::text, true);
  pid := public.save_product('{"name":"check","selling_price":100,"stock":10}');
  -- 4 x 100 with a 40 discount: the customer paid 90 per item
  sid := public.create_sale(jsonb_build_array(jsonb_build_object('product_id', pid, 'qty', 4)), 40, 'cash', null);
  select id into item from orders.sale_items where sale_id = sid;

  rno := public.refund_sale(sid, jsonb_build_array(jsonb_build_object('sale_item_id', item, 'qty', 1)), 'damaged');
  assert (select amount from orders.refunds where refund_no = rno) = 90, 'refund pays back the discounted price';
  assert (select stock from inventory.products where id = pid) = 7, 'refund returns stock';
  assert (select qty from orders.report_lines where sale_id = sid) = 3, 'report counts kept items';
  assert (select revenue from orders.report_lines where sale_id = sid) = 270, 'report revenue is what was kept';

  begin perform public.refund_sale(sid, jsonb_build_array(jsonb_build_object('sale_item_id', item, 'qty', 4)), 'x'); ok := false;
  exception when raise_exception then ok := true; end;
  assert ok, 'cannot refund more than is left';
  begin perform public.refund_sale(sid, jsonb_build_array(jsonb_build_object('sale_item_id', item, 'qty', 1)), ' '); ok := false;
  exception when raise_exception then ok := true; end;
  assert ok, 'reason required';
  begin perform public.set_order_status(sid, 'cancelled'); ok := false;
  exception when raise_exception then ok := true; end;
  assert ok, 'in-store sales are voided, not cancelled';

  perform public.void_sale(sid, 'wrong items rung up');
  assert (select stock from inventory.products where id = pid) = 10, 'void returns only what was not refunded';
  assert not exists (select 1 from orders.report_lines where sale_id = sid), 'voided sale leaves reports';
  begin perform public.void_sale(sid, 'again'); ok := false;
  exception when raise_exception then ok := true; end;
  assert ok, 'cannot void twice';
  begin perform public.refund_sale(sid, jsonb_build_array(jsonb_build_object('sale_item_id', item, 'qty', 1)), 'x'); ok := false;
  exception when raise_exception then ok := true; end;
  assert ok, 'cannot refund a voided sale';

  -- online: refund one item, then cancel the order: only the rest comes back
  sid := orders._build_sale(jsonb_build_array(jsonb_build_object('product_id', pid, 'qty', 3)),
    'online', 'pending', 0, 'cod', 'c', 'p', '', 'a', '', false);
  select id into item from orders.sale_items where sale_id = sid;
  perform public.refund_sale(sid, jsonb_build_array(jsonb_build_object('sale_item_id', item, 'qty', 1)), 'partial');
  perform public.set_order_status(sid, 'cancelled');
  assert (select stock from inventory.products where id = pid) = 10, 'cancel after refund does not double count';
  perform public.set_order_status(sid, 'confirmed');
  assert (select stock from inventory.products where id = pid) = 8, 'reopen after refund takes only what was kept';
end $$;
rollback;
