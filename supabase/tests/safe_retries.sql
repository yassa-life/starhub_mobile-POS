-- Self-check for 0011. Needs one active admin. Rolls back, but invoice and refund numbers it used are skipped:
--   docker exec -i supabase_db_star_hub_pos psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/safe_retries.sql
begin;
update app.settings set value = 'true' where key like 'feature:%';
create function pg_temp.fails(cmd text, expect text) returns void language plpgsql as $$
begin
  execute cmd;
  raise exception using errcode = 'ZZ001', message = 'should have failed: ' || cmd;
exception when raise_exception then
  if sqlerrm not like expect then raise exception using errcode = 'ZZ002', message = 'wrong error: ' || sqlerrm; end if;
end $$;
do $$
declare pid uuid; sid uuid; item uuid; req uuid; items jsonb; rno text; web text; uid uuid; cashier uuid := gen_random_uuid(); i int;
begin
  select id into uid from app.profiles where active and role in ('admin','super_admin') limit 1;
  perform set_config('request.jwt.claims', json_build_object('sub', uid)::text, true);
  pid := public.save_product('{"name":"check","selling_price":100,"stock":100,"online_visible":true}');
  items := jsonb_build_array(jsonb_build_object('product_id', pid, 'qty', 1));

  -- a retry with the same total but other content is not the same sale
  req := gen_random_uuid();
  sid := public.create_sale(items, 0, 'cash', null, req, 100);
  assert public.create_sale(items, 0, 'cash', null, req, 100) = sid, 'an unchanged retry returns the sale';
  perform pg_temp.fails(format('select public.create_sale(%L, 0, ''card'', null, %L, 100)', items, req), '%already saved as INV%');
  perform public.void_sale(sid, 'check');
  perform pg_temp.fails(format('select public.create_sale(%L, 0, ''cash'', null, %L, 100)', items, req), '%was cancelled%');
  perform pg_temp.fails('select public.create_sale(null, 0, ''cash'', null)', 'empty order');

  -- three single refunds of a discounted sale add up to what was paid
  sid := public.create_sale(jsonb_build_array(jsonb_build_object('product_id', pid, 'qty', 3)), 100, 'cash', null);
  select id into item from orders.sale_items where sale_id = sid;
  items := jsonb_build_array(jsonb_build_object('sale_item_id', item, 'qty', 1));
  req := gen_random_uuid();
  rno := public.refund_sale(sid, items, 'check', req);
  assert public.refund_sale(sid, items, 'check', req) = rno, 'a repeated refund is the same refund';
  assert (select count(*) from orders.refunds where sale_id = sid) = 1, 'a repeated refund pays back once';
  perform pg_temp.fails(format('select public.refund_sale(%L, %L, ''check'', %L)', sid,
    jsonb_build_array(jsonb_build_object('sale_item_id', item, 'qty', 2)), req), '%already saved as RF%');
  perform public.refund_sale(sid, items, 'check'); perform public.refund_sale(sid, items, 'check');
  assert (select sum(amount) from orders.refunds where sale_id = sid) = 200, 'refunds add up to the total paid';
  assert (select bool_and(paid_out) from orders.refunds where sale_id = sid), 'till refunds are paid out';
  perform pg_temp.fails(format('select public.refund_sale(%L, null, ''check'')', sid), 'Choose at least%');

  -- a repeated stock edit is applied once, and changing it before the retry applies only the difference
  update inventory.products set stock = 10 where id = pid;
  req := gen_random_uuid();
  for i in 1..2 loop
    perform public.save_product(jsonb_build_object('id', pid, 'name', 'check', 'selling_price', 100, 'online_visible', true, 'stock', 15, 'stock_was', 10, 'request', req));
  end loop;
  assert (select stock from inventory.products where id = pid) = 15, 'a repeated edit adds stock once';
  perform public.save_product(jsonb_build_object('id', pid, 'name', 'check', 'selling_price', 100, 'online_visible', true, 'stock', 16, 'stock_was', 10, 'request', req));
  assert (select stock from inventory.products where id = pid) = 16, 'a changed retry adds only the difference';
  req := gen_random_uuid();
  for i in 1..2 loop perform public.save_product(jsonb_build_object('name', 'new' || i, 'selling_price', 1, 'stock', 4, 'request', req)); end loop;
  assert (select stock = 4 and name = 'new2' from inventory.products where id = req), 'a repeated new product is one product';

  -- unconfirmed online orders hold at most 20 of a product together; confirming frees the share
  update inventory.products set stock = 100 where id = pid;
  items := jsonb_build_array(jsonb_build_object('product_id', pid, 'qty', 6), jsonb_build_object('product_id', pid, 'qty', 6));
  req := gen_random_uuid();
  web := public.place_online_order(items, 'c', '0770000001', '', 'a', 'cod', '', req, 1200);
  perform pg_temp.fails(format('select public.place_online_order(%L, ''c'', ''0770000001'', '''', ''new address'', ''cod'', '''', %L, 1200)', items, req), '%already received your order as WEB%');
  perform pg_temp.fails(format('select public.place_online_order(%L, ''c'', ''0770000002'', '''', ''a'', ''cod'', '''')', items), '%call the shop');
  assert (select stock from inventory.products where id = pid) = 88, 'a refused order takes no stock';
  perform pg_temp.fails('select public.place_online_order(null, ''c'', ''0770000003'', '''', ''a'', ''cod'', '''')', 'too many items');
  select id into sid from orders.sales where invoice_no = web;
  perform public.set_order_status(sid, 'confirmed', 'pending');
  perform public.place_online_order(items, 'c', '0770000002', '', 'a', 'cod', '');

  -- an old page cannot reopen a cancelled order, and a repeated change is not an error
  perform public.set_order_status(sid, 'cancelled', 'confirmed');
  perform public.set_order_status(sid, 'cancelled', 'confirmed');
  assert (select stock from inventory.products where id = pid) = 88, 'a repeated cancel returns stock once';
  perform pg_temp.fails(format('select public.set_order_status(%L, ''shipped'', ''confirmed'')', sid), 'Someone changed%cancelled%');
  perform public.set_order_status(sid, 'confirmed', 'cancelled');

  -- cash on delivery: nothing was paid before delivery
  select id into item from orders.sale_items where sale_id = sid limit 1;
  items := jsonb_build_array(jsonb_build_object('sale_item_id', item, 'qty', 1));
  rno := public.refund_sale(sid, items, 'check');
  assert (select not paid_out and amount = 100 from orders.refunds where refund_no = rno), 'nothing is paid out before delivery';
  perform public.set_order_status(sid, 'delivered', 'confirmed');
  rno := public.refund_sale(sid, items, 'check');
  assert (select paid_out from orders.refunds where refund_no = rno), 'after delivery the money goes back';

  -- a cashier sells, but cannot refund, void, edit products or read real cost
  insert into auth.users (id, email) values (cashier, 'cashier@example.test');
  update app.profiles set active = true where id = cashier;
  perform set_config('request.jwt.claims', json_build_object('sub', cashier)::text, true);
  sid := public.create_sale(jsonb_build_array(jsonb_build_object('product_id', pid, 'qty', 1)), 0, 'cash', null);
  perform pg_temp.fails(format('select public.refund_sale(%L, %L, ''check'')', sid, items), 'forbidden');
  perform pg_temp.fails(format('select public.void_sale(%L, ''check'')', sid), 'forbidden');
  perform pg_temp.fails('select public.save_product(''{}'')', 'forbidden');
  perform pg_temp.fails(format('select public.set_order_status(%L, ''cancelled'')', sid), 'forbidden');
  set local role authenticated;
  assert (select count(*) from inventory.product_costs) = 0, 'a cashier reads no real cost';
  reset role;

  assert not has_function_privilege('anon', 'public.refund_sale(uuid,jsonb,text,uuid)', 'execute')
    and not has_function_privilege('anon', 'public.set_order_status(uuid,orders.sale_status,orders.sale_status)', 'execute')
    and not has_function_privilege('authenticated', 'orders._saved_sale(uuid,text)', 'execute'), 'visitors cannot call staff functions';
end $$;
rollback;
\echo safe_retries: pass
