-- 0012: the developer approves each feature, the online shop can be on hold, records change only through
-- the checked functions, and reports are added up in the database

-- ───────────────────────── features ─────────────────────────
-- One row per switch, so two people changing different switches cannot undo each other. No row = not approved.
-- What owners already used stays on. The shop goes on hold; its orders page stays on only while orders are open.
insert into app.settings (key, value) values
  ('feature:products', 'true'), ('feature:stickers', 'true'), ('feature:refunds', 'true'),
  ('feature:reports', 'true'), ('feature:discounts', 'true'), ('feature:online_shop', 'false'),
  ('feature:online_orders', to_jsonb(exists (select 1 from orders.sales
    where channel = 'online' and status in ('pending', 'confirmed', 'shipped'))))
on conflict (key) do nothing;

-- May the signed-in person use this feature? Developers always; owners once it is approved;
-- cashiers only the three that belong to their work.
create function app.can(f text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from app.profiles p where p.id = auth.uid() and p.active and (p.role = 'super_admin'
    or ((p.role = 'admin' or f in ('reports', 'discounts', 'online_orders'))
      and exists (select 1 from app.settings s where s.key = 'feature:' || f and s.value = 'true'))))
$$;

-- Who is signed in and what they may use, in one call. Null for visitors and switched-off accounts.
create function public.me() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'full_name', p.full_name, 'role', p.role, 'features',
    (select coalesce(jsonb_agg(substr(s.key, 9)), '[]') from app.settings s where s.key like 'feature:%' and app.can(substr(s.key, 9))))
  from app.profiles p where p.id = auth.uid() and p.active
$$;
grant execute on function public.me to anon, authenticated;

-- ───────────────────────── who can read and change what ─────────────────────────
-- Owners could update or delete sales, prices and stock directly through the API, with no refund, void or stock
-- record left behind. The app never did, so only the checked functions may write now.
revoke insert, update, delete on all tables in schema inventory, orders from authenticated;

-- (select ...) makes Postgres check the person once per query instead of once per row
drop policy profiles_read_self on app.profiles;
drop policy profiles_read_admin on app.profiles;
create policy profiles_read on app.profiles for select to authenticated
  using (id = (select auth.uid()) or (select app.is_staff())); -- a reprinted receipt names the cashier

drop policy prod_read on inventory.products;
drop policy prod_write on inventory.products;
create policy prod_read on inventory.products for select to authenticated using ((select app.is_staff()));
drop policy cost_admin on inventory.product_costs;
create policy cost_read on inventory.product_costs for select to authenticated using ((select app.can('products')));
drop policy mov_read on inventory.stock_movements;
create policy mov_read on inventory.stock_movements for select to authenticated using ((select app.can('products')));

-- Everyone keeps their own sales, for the receipt. Other sales need a feature that shows them.
drop policy sales_read on orders.sales;
drop policy sales_admin on orders.sales;
create policy sales_read on orders.sales for select to authenticated using ((select app.is_staff()) and (
  (select app.can('reports')) or (select app.can('refunds')) or cashier_id = (select auth.uid())
  or (channel = 'online' and (select app.can('online_orders')))));
drop policy items_read on orders.sale_items;
drop policy items_admin on orders.sale_items;
create policy items_read on orders.sale_items for select to authenticated using (
  (select app.can('reports')) or (select app.can('refunds')) or exists (select 1 from orders.sales s where s.id = sale_items.sale_id));
drop policy refunds_read on orders.refunds;
create policy refunds_read on orders.refunds for select to authenticated using (
  (select app.can('reports')) or (select app.can('refunds')) or exists (select 1 from orders.sales s where s.id = refunds.sale_id));
drop policy refund_items_read on orders.refund_items;
create policy refund_items_read on orders.refund_items for select to authenticated using (
  (select app.can('reports')) or (select app.can('refunds')) or exists (select 1 from orders.refunds r where r.id = refund_items.refund_id));
drop policy itemcost_admin on orders.sale_item_costs;
create policy itemcost_read on orders.sale_item_costs for select to authenticated
  using ((select app.is_admin()) and (select app.can('reports')));

drop policy product_photos_add on storage.objects;
create policy product_photos_add on storage.objects for insert to authenticated
  with check (bucket_id = 'products' and (select app.can('products')));

-- ───────────────────────── online shop on hold ─────────────────────────
-- Developers still see the shop, to work on it
create or replace view public.store_products as
  select id, name, description, category, selling_price, image_url, (stock > 0) as in_stock, stock, created_at
  from inventory.products where online_visible and active
    and (exists (select 1 from app.settings where key = 'feature:online_shop' and value = 'true') or (select app.is_super()));

create or replace view public.store_info as
  select value->>'name' as name, value->>'address' as address, value->>'phone' as phone,
    exists (select 1 from app.settings f where f.key = 'feature:online_shop' and f.value = 'true') as open
  from app.settings where key = 'shop';

-- ───────────────────────── functions: same as before, plus the feature checks ─────────────────────────
-- The bodies are long and unchanged, so the check is swapped in place. Stops if a body is not the expected one.
do $$
declare r record; src text; new_src text;
begin
  for r in select * from (values
    ('public.save_product(jsonb)', 'if not app.is_admin() then', 'if not app.can(''products'') then'),
    ('public.refund_sale(uuid,jsonb,text,uuid)', 'if not app.is_admin() then', 'if not app.can(''refunds'') then'),
    ('public.void_sale(uuid,text)', 'if not app.is_admin() then', 'if not app.can(''refunds'') then'),
    ('public.set_order_status(uuid,orders.sale_status,orders.sale_status)', 'if not app.is_admin() then',
      'if not (app.is_admin() and app.can(''online_orders'')) then'),
    -- after the retry check: a sale saved before the switch changed must still be found
    ('public.create_sale(jsonb,numeric,text,text,uuid,numeric)', 'if sid is not null then return sid; end if;',
      'if sid is not null then return sid; end if;
  if discount > 0 and not app.can(''discounts'') then raise exception ''Discounts are switched off. Remove the discount and try again''; end if;'),
    ('public.create_sale(jsonb,numeric,text,text,uuid,numeric)', 'discount, pay, cname, null, null', 'discount, pay, left(cname,100), null, null'),
    ('public.place_online_order(jsonb,text,text,text,text,text,text,uuid,numeric)', 'if sid is null then',
      'if sid is null then
    if not app.is_super() and not exists (select 1 from app.settings where key = ''feature:online_shop'' and value = ''true'') then
      raise exception ''The online shop is closed right now. Please call the shop''; end if;')
  ) v(fn, old_text, new_text) loop
    src := pg_get_functiondef(r.fn::regprocedure);
    new_src := replace(src, r.old_text, r.new_text);
    if new_src = src then raise exception '% is not the version from migration 0011', r.fn; end if;
    execute new_src;
  end loop;
end $$;

-- ───────────────────────── reports ─────────────────────────
-- Same columns and numbers as in 0004. The refunded quantity is now worked out once per line, not once per column.
-- A discount is never above the subtotal, so checking it also avoids dividing by zero.
create or replace view orders.report_lines with (security_invoker = true) as
  select i.id as item_id, s.id as sale_id, s.invoice_no, s.channel, s.status, s.created_at,
         i.name, x.q as qty, i.unit_price, i.declared_cost,
         x.q * i.unit_price - x.d as revenue,
         x.q * i.declared_cost as declared_cost_total,
         x.q * i.unit_price - x.d - x.q * i.declared_cost as declared_profit
  from orders.sales s
  join orders.sale_items i on i.sale_id = s.id
  left join lateral (select sum(r.qty) as qty from orders.refund_items r where r.sale_item_id = i.id) back on true
  cross join lateral (
    select i.qty - coalesce(back.qty, 0) as q,
      case when s.discount > 0 then (i.qty - coalesce(back.qty, 0)) * i.unit_price * s.discount / s.subtotal else 0 end as d
  ) x
  where s.status <> 'cancelled' and x.q > 0;

-- The report page downloaded every sale line to add them up: a year was hundreds of requests, and the last ones timed out.
-- Both functions check the person once and then read freely: row checks made Postgres look up each line on its own.
-- jit = off because compiling took longer than running; custom plan because a day and a year need different plans.

-- Totals and best sellers of a period. Real profit is for owners and developers only.
create function public.sales_report(a timestamptz, b timestamptz, ch orders.channel default null) returns jsonb
language plpgsql stable security definer set search_path = '' set jit = off set plan_cache_mode = force_custom_plan as $$
begin
  if not app.can('reports') then raise exception 'forbidden'; end if;
  return (with l as materialized (
    select r.name, r.qty, r.revenue, r.declared_profit, r.revenue - r.qty * c.real_cost as real_profit
    from orders.report_lines r left join orders.sale_item_costs c on c.sale_item_id = r.item_id
    where r.created_at >= a and r.created_at < b and (ch is null or r.channel = ch)
  )
  select jsonb_build_object('lines', count(*), 'revenue', coalesce(sum(revenue), 0),
    'declared_profit', coalesce(sum(declared_profit), 0),
    'real_profit', case when app.is_admin() then coalesce(sum(real_profit), 0) end,
    'paid_back', (select coalesce(sum(f.amount), 0) from orders.refunds f join orders.sales s on s.id = f.sale_id
      where f.paid_out and f.created_at >= a and f.created_at < b and (ch is null or s.channel = ch)),
    'top', (select coalesce(jsonb_agg(t), '[]') from (select name, sum(qty) as qty, sum(revenue) as revenue
      from l group by name order by sum(revenue) desc, name limit 10) t))
  from l);
end $$;

-- Sales per day in shop time, and what is running low
create function public.overview(days int) returns jsonb
language plpgsql stable security definer set search_path = '' set jit = off set plan_cache_mode = force_custom_plan as $$
declare today date := (now() at time zone 'Asia/Colombo')::date;
  first_day timestamptz := (today - (days - 1))::timestamp at time zone 'Asia/Colombo';
begin
  if not (app.is_admin() and app.can('reports')) then raise exception 'forbidden'; end if;
  return (with l as materialized (
    select (r.created_at at time zone 'Asia/Colombo')::date as day, r.sale_id, r.revenue from orders.report_lines r where r.created_at >= first_day
  ),
  low as (select id, name, stock from inventory.products where active and stock <= reorder_level)
  select jsonb_build_object(
    'days', (select jsonb_agg(jsonb_build_object('day', d.day, 'total', coalesce(x.total, 0)) order by d.day)
      from (select today - n as day from generate_series(0, days - 1) n) d
      left join (select l.day, sum(l.revenue) as total from l group by l.day) x on x.day = d.day),
    'invoices_today', (select count(distinct sale_id) from l where l.day = today),
    'low_count', (select count(*) from low),
    'low', (select coalesce(jsonb_agg(x), '[]') from (select * from low order by stock, id limit 6) x)));
end $$;
revoke all on function public.sales_report, public.overview from public, anon;
grant execute on function public.sales_report, public.overview to authenticated;

-- cash_up looks for voids by the moment they were made
create index sales_voided_idx on orders.sales ((coalesce(voided_at, created_at))) where status = 'cancelled';
