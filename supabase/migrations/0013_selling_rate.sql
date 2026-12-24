-- 0013: how fast each product sells, to warn before it runs out

-- Units sold per day over the last 30 days, in-store and online, after refunds. A newer product is averaged over its
-- own age, but at least a week, so one busy first day does not look like a month of them. No sales = no row.
create function inventory._per_day() returns table(product_id uuid, per_day numeric)
language sql stable security definer set search_path = '' as $$
  select p.id, round(sum(l.qty) / least(30, greatest(7, extract(epoch from now() - p.created_at) / 86400)), 3)
  from orders.report_lines l
  join orders.sale_items i on i.id = l.item_id
  join inventory.products p on p.id = i.product_id
  where l.created_at >= now() - interval '30 days'
  group by p.id
$$;

-- {product id: units per day}, in one value because Supabase returns at most 1000 rows. All staff see stock, so all see this
create function public.selling_rates() returns jsonb
language plpgsql stable security definer set search_path = '' set jit = off as $$
begin
  if not app.is_staff() then raise exception 'forbidden'; end if;
  return (select coalesce(jsonb_object_agg(product_id, per_day), '{}') from inventory._per_day());
end $$;
revoke all on function inventory._per_day, public.selling_rates from public, anon, authenticated;
grant execute on function public.selling_rates to authenticated;

-- The overview also lists products that run out within a week, the same week as YELLOW_DAYS in lib/stock.ts.
-- The rest of the body is unchanged, so only that part is swapped. Stops if the body is not the expected one.
do $$
declare src text := pg_get_functiondef('public.overview(int)'::regprocedure); new_src text;
begin
  new_src := replace(src, 'low as (select id, name, stock from inventory.products where active and stock <= reorder_level)',
    'low as (select p.id, p.name, p.stock, p.reorder_level, r.per_day from inventory.products p
    left join inventory._per_day() r on r.product_id = p.id
    where p.active and (p.stock <= p.reorder_level or p.stock < 7 * r.per_day))');
  if new_src = src then raise exception 'overview is not the version from migration 0012'; end if;
  execute new_src;
end $$;
