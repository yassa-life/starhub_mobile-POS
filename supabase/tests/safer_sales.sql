-- Self-check for 0010. Needs one active admin. Rolls back, but invoice numbers it used are skipped:
--   docker exec -i supabase_db_star_hub_pos psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/safer_sales.sql
begin;
update app.settings set value = 'true' where key like 'feature:%';
do $$
declare pid uuid; sid uuid; req uuid := gen_random_uuid(); items jsonb; ok boolean; uid uuid := gen_random_uuid(); c record; web text;
begin
  perform set_config('request.jwt.claims', json_build_object('sub',
    (select id from app.profiles where active and role in ('admin','super_admin') limit 1))::text, true);
  pid := public.save_product('{"name":"check","selling_price":100,"stock":10,"online_visible":true}');
  items := jsonb_build_array(jsonb_build_object('product_id', pid, 'qty', 2));

  sid := public.create_sale(items, 0, 'cash', null, req, 200);
  assert public.create_sale(items, 0, 'cash', null, req, 200) = sid, 'a retry returns the same sale';
  assert (select stock from inventory.products where id = pid) = 8, 'a retry does not take stock again';
  begin perform public.create_sale(items, 50, 'cash', null, req, 150); ok := false;
  exception when raise_exception then ok := true; end;
  assert ok, 'a retry with another total is refused';
  begin perform public.create_sale(items, 0, 'cash', null, gen_random_uuid(), 180); ok := false;
  exception when raise_exception then ok := true; end;
  assert ok and (select stock from inventory.products where id = pid) = 8, 'a total that was not shown is refused';

  req := gen_random_uuid();
  web := public.place_online_order(items, 'c', '0770000000', '', 'a', 'cod', '', req, 200);
  assert public.place_online_order(items, 'c', '0770000000', '', 'a', 'cod', '', req, 200) = web, 'an online retry returns the same order';

  -- a period no real sale is in: sold on day 1, voided on day 2
  update orders.sales set created_at = '2001-01-01 10:00+00' where id = sid;
  perform public.void_sale(sid, 'check');
  update orders.sales set voided_at = '2001-01-02 10:00+00' where id = sid;
  select * into c from public.cash_up('2001-01-01', '2001-01-02');
  assert c.payment_method = 'cash' and c.sales = 1 and c.taken = 200 and c.paid_back = 0, 'cash-up counts the sale on its day';
  select * into c from public.cash_up('2001-01-02', '2001-01-03');
  assert c.sales = 0 and c.taken = 0 and c.paid_back = 200, 'cash-up counts the void on the day it was paid out';

  insert into auth.users (id, email) values (uid, 'check@example.test');
  assert (select not active and role = 'cashier' from app.profiles where id = uid), 'new accounts start switched off';
  perform set_config('request.jwt.claims', json_build_object('sub', uid)::text, true);
  begin perform public.create_sale(items, 0, 'cash', null); ok := false;
  exception when raise_exception then ok := true; end;
  assert ok, 'a switched-off account cannot sell';
  set local role authenticated;
  assert (select count(*) from orders.sales) = 0, 'a switched-off account reads no sales';
  begin insert into storage.objects (bucket_id, name) values ('products', 'x.webp'); ok := false;
  exception when insufficient_privilege then ok := true; end;
  assert ok, 'only owners add photos';
  reset role;
end $$;
rollback;
\echo safer_sales: pass
