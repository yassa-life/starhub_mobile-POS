-- Self-check for 0013. Needs one active developer and cashier. Rolls back, but invoice and refund numbers it used are skipped:
--   docker exec -i supabase_db_star_hub_pos psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/selling_rate.sql
begin;
update app.settings set value = 'true' where key like 'feature:%';
create function pg_temp.login(r app.user_role) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', (select id from app.profiles where active and role = r limit 1))::text, true)
$$;
create function pg_temp.sell(pid uuid, qty int) returns uuid language sql as $$
  select public.create_sale(jsonb_build_array(jsonb_build_object('product_id', pid, 'qty', qty)), 0, 'cash', null)
$$;
do $$
declare old uuid; fresh uuid; slow uuid; sid uuid; ok boolean; n int;
begin
  perform pg_temp.login('super_admin');
  n := (public.overview(14)->>'low_count')::int;
  old := public.save_product('{"name":"check old","selling_price":10,"stock":100}');
  fresh := public.save_product('{"name":"check new","selling_price":10,"stock":100}');
  slow := public.save_product('{"name":"check unsold","selling_price":10,"stock":1}');
  update inventory.products set created_at = now() - interval '1 year' where id = old;

  perform pg_temp.login('cashier');
  sid := pg_temp.sell(old, 63);
  perform pg_temp.sell(fresh, 14);
  assert (public.selling_rates()->>old::text)::numeric = 2.1, 'an old product is averaged over 30 days';
  assert (public.selling_rates()->>fresh::text)::numeric = 2, 'a new product is averaged over a week';
  assert not public.selling_rates() ? slow::text, 'no sales, no rate';

  perform pg_temp.login('super_admin');
  assert (public.overview(14)->>'low_count')::int = n, '37 left at 2.1 a day lasts over a week';
  perform public.refund_sale(sid, jsonb_build_array(jsonb_build_object('sale_item_id', (select id from orders.sale_items where sale_id = sid), 'qty', 3)), 'x');
  assert (public.selling_rates()->>old::text)::numeric = 2, 'refunds do not count as sold';
  update inventory.products set stock = 13 where id = old;
  assert (public.overview(14)->>'low_count')::int = n + 1, '13 left at 2 a day is under a week';
  update inventory.products set stock = 14 where id = old;
  assert (public.overview(14)->>'low_count')::int = n, 'exactly a week is enough';
  perform public.void_sale(sid, 'x');
  assert not public.selling_rates() ? old::text, 'a voided sale does not count';

  update orders.sales set created_at = now() - interval '31 days' where id in (select sale_id from orders.sale_items where product_id = fresh);
  assert not public.selling_rates() ? fresh::text, 'older sales do not count';

  perform set_config('request.jwt.claims', '', true);
  begin perform public.selling_rates(); ok := false; exception when raise_exception then ok := true; end;
  assert ok, 'a visitor sees nothing';
end $$;
rollback;
\echo selling_rate: pass
