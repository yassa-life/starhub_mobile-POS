-- Self-check for 0012: switches decide what owners and cashiers may do, developers may do everything. Needs one active
-- developer, admin and cashier. Rolls back, but invoice and refund numbers it used are skipped:
--   docker exec -i supabase_db_star_hub_pos psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/features.sql
begin;
create function pg_temp.login(r app.user_role) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', (select id from app.profiles where active and role = r limit 1))::text, true)
$$;
create function pg_temp.switch(f text, to_on boolean) returns void language sql as $$
  insert into app.settings values ('feature:' || f, to_jsonb(to_on)) on conflict (key) do update set value = excluded.value
$$;
create function pg_temp.fails(cmd text, expect text) returns void language plpgsql as $$
begin
  execute cmd;
  raise exception using errcode = 'ZZ001', message = 'should have failed: ' || cmd;
exception when raise_exception then
  if sqlerrm not like expect then raise exception using errcode = 'ZZ002', message = 'wrong error: ' || sqlerrm; end if;
end $$;
do $$
declare all_f text[] := array['products','stickers','refunds','reports','discounts','online_shop','online_orders','designs'];
  f text; pid uuid; sid uuid; other uuid; req uuid := gen_random_uuid(); items jsonb; back jsonb; web text; r jsonb; r2 jsonb;
begin
  perform pg_temp.login('super_admin');
  pid := public.save_product('{"name":"check","selling_price":100,"declared_cost":60,"real_cost":40,"stock":100,"online_visible":true}');
  items := jsonb_build_array(jsonb_build_object('product_id', pid, 'qty', 2));

  -- everything off: the developer keeps it all, the owner and cashier keep only the till
  foreach f in array all_f loop perform pg_temp.switch(f, false); end loop;
  assert (select bool_and(app.can(x)) from unnest(all_f) x) and jsonb_array_length(public.me()->'features') = 8, 'a developer may use everything';
  other := public.create_sale(items, 10, 'cash', null);
  back := jsonb_build_array(jsonb_build_object('sale_item_id', (select id from orders.sale_items where sale_id = other), 'qty', 1));
  assert (public.overview(14)->>'low_count') is not null, 'a developer sees the overview';
  web := public.place_online_order(items, 'c', '0770000009', '', 'a', 'cod', '');
  set local role authenticated;
  assert exists (select 1 from public.store_products where id = pid), 'a developer can look at a shop on hold';
  reset role;

  perform pg_temp.login('admin');
  assert not (select bool_or(app.can(x)) from unnest(all_f) x) and public.me()->'features' = '[]', 'nothing is approved for the owner';
  perform pg_temp.fails('select public.save_product(''{"name":"x","selling_price":1}'')', 'forbidden');
  perform pg_temp.fails(format('select public.refund_sale(%L, %L, ''x'')', other, back), 'forbidden');
  perform pg_temp.fails(format('select public.void_sale(%L, ''x'')', other), 'forbidden');
  perform pg_temp.fails(format('select public.set_order_status(%L, ''confirmed'')', (select id from orders.sales where invoice_no = web)), 'forbidden');
  perform pg_temp.fails('select public.sales_report(''2000-01-01'', ''2100-01-01'')', 'forbidden');
  perform pg_temp.fails('select public.overview(14)', 'forbidden');
  perform pg_temp.fails(format('select public.create_sale(%L, 10, ''cash'', null)', items), 'Discounts are switched off%');
  perform pg_temp.fails(format('select public.create_sale(%L, ''NaN'', ''cash'', null)', items), 'Discounts are switched off%');
  sid := public.create_sale(items, 0, 'cash', repeat('x', 500));
  assert (select length(customer_name) from orders.sales where id = sid) = 100, 'a long name is cut';
  set local role authenticated;
  assert (select array_agg(id) from orders.sales where id in (sid, other)) = array[sid], 'only your own sales without reports or refunds';
  assert (select array_agg(sale_id) from orders.sale_items where sale_id in (sid, other)) = array[sid], 'and only their lines';
  assert not exists (select 1 from orders.sales where invoice_no = web), 'no online orders';
  assert not exists (select 1 from inventory.product_costs) and not exists (select 1 from orders.sale_item_costs), 'no real costs';
  assert not exists (select 1 from public.store_products) and not (select open from public.store_info), 'the shop is on hold';
  reset role;
  perform set_config('request.jwt.claims', '', true);
  perform pg_temp.fails(format('select public.place_online_order(%L, ''c'', ''0770000008'', '''', ''a'', ''cod'', '''')', items), 'The online shop is closed%');
  assert public.me() is null, 'a visitor is nobody';

  -- a sale with a discount that was saved is still found after discounts are switched off
  perform pg_temp.switch('discounts', true); perform pg_temp.login('cashier');
  sid := public.create_sale(items, 10, 'cash', null, req, 190);
  perform pg_temp.switch('discounts', false);
  assert public.create_sale(items, 10, 'cash', null, req, 190) = sid, 'a retry finds the saved sale';

  -- each switch gives exactly its own feature, and a cashier gets only the three for their work
  foreach f in array all_f loop
    perform pg_temp.switch(f, true);
    perform pg_temp.login('admin');
    assert public.me()->'features' = to_jsonb(array[f]), f || ' for the owner';
    perform pg_temp.login('cashier');
    assert (public.me()->'features' = to_jsonb(array[f])) = (f in ('reports', 'discounts', 'online_orders')), f || ' for a cashier';
    perform pg_temp.switch(f, false);
  end loop;
  delete from app.settings where key = 'feature:refunds'; perform pg_temp.login('admin');
  assert not app.can('refunds'), 'a missing switch is off';

  foreach f in array all_f loop perform pg_temp.switch(f, true); end loop;
  assert public.refund_sale(other, back, 'check') like 'RF-%', 'an approved owner can refund';
  -- the report adds up to the same numbers as its lines. A day no real sale is in
  update orders.sales set created_at = '2001-01-01 10:00+00' where id in (sid, other);
  r := public.sales_report('2001-01-01', '2001-01-02');
  select jsonb_build_object('lines', count(*), 'revenue', sum(revenue), 'declared_profit', sum(declared_profit), 'real_profit', sum(real_profit)) into r2
    from orders.report_lines_real where sale_id in (sid, other);
  assert (r->>'lines')::int = 2 and (r->>'revenue')::numeric = 285 and (r->>'declared_profit')::numeric = 105 and (r->>'real_profit')::numeric = 165, 'report totals: ' || r;
  assert (r->>'revenue')::numeric = (r2->>'revenue')::numeric and (r->>'real_profit')::numeric = (r2->>'real_profit')::numeric, 'same as the lines: ' || r2;
  assert (r->'top'->0->>'qty')::int = 3, 'best sellers leave out refunds';
  assert (public.sales_report('2001-01-01', '2001-01-02', 'online')->>'lines')::int = 0, 'the channel filter works';
  assert (public.overview(14)->'days'->13->>'day')::date = (now() at time zone 'Asia/Colombo')::date, 'the last day is today';
  assert (public.overview(14)->'days'->13->>'total')::numeric >= 200, 'today has the sale';
  perform pg_temp.login('cashier');
  assert public.sales_report('2001-01-01', '2001-01-02')->'real_profit' = 'null', 'a cashier gets no real profit';
  perform pg_temp.fails('select public.overview(14)', 'forbidden');
end $$;
rollback;
\echo features: pass
