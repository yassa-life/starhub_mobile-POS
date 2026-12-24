-- 0009: indexes for the busy lists, and stock returns in a few statements instead of a few per sale line

-- Online orders list, pending-orders count and dashboard all filter sales by channel/status, newest first
create index if not exists sales_channel_status_created_idx on orders.sales (channel, status, created_at desc);
-- Reports read refunds by date
create index if not exists refunds_created_idx on orders.refunds (created_at);
-- Foreign keys without an index: deleting a product scans these tables
create index if not exists sale_items_product_idx on orders.sale_items (product_id);
create index if not exists stock_movements_product_idx on inventory.stock_movements (product_id);

-- Sale lines with the quantity the customer still has (not refunded), one query instead of one per line
create or replace function orders._kept_items(sale uuid) returns table(product_id uuid, name text, q int)
language sql stable security definer set search_path = '' as $$
  select i.product_id, i.name, (i.qty - coalesce(sum(r.qty), 0))::int
  from orders.sale_items i left join orders.refund_items r on r.sale_item_id = i.id
  where i.sale_id = sale and i.product_id is not null
  group by i.id
  having i.qty - coalesce(sum(r.qty), 0) > 0
$$;

-- Puts a sale's kept items back on the shelf (dir = 1) or takes them off again (dir = -1)
create or replace function orders._move_sale_stock(sale uuid, dir int, why text, ref text) returns void
language plpgsql security definer set search_path = '' as $$
declare short text;
begin
  -- lock in product order, as the old loop did, so two of these cannot deadlock
  perform 1 from inventory.products where id in (select k.product_id from orders._kept_items(sale) k) order by id for update;
  select k.name into short
  from (select k.product_id, min(k.name) as name, sum(k.q) as q from orders._kept_items(sale) k group by k.product_id) k
  join inventory.products p on p.id = k.product_id
  where p.stock + dir * k.q < 0 limit 1;
  if short is not null then raise exception 'Cannot reopen: insufficient stock for %', short; end if;
  update inventory.products p set stock = p.stock + dir * k.q
  from (select k.product_id, sum(k.q)::int as q from orders._kept_items(sale) k group by k.product_id) k
  where p.id = k.product_id;
  insert into inventory.stock_movements(product_id, delta, reason, ref)
    select k.product_id, dir * k.q, why, ref from orders._kept_items(sale) k;
end $$;
revoke all on function orders._kept_items, orders._move_sale_stock from public, anon, authenticated;

create or replace function public.void_sale(sale uuid, reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare s orders.sales%rowtype;
begin
  if not app.is_admin() then raise exception 'forbidden'; end if;
  if coalesce(trim(reason), '') = '' then raise exception 'A reason is required'; end if;
  select * into s from orders.sales where id = sale for update;
  if not found then raise exception 'Sale not found'; end if;
  if s.channel <> 'store' then raise exception 'Cancel online orders from Online orders'; end if;
  if s.status = 'cancelled' then raise exception 'This sale is already voided'; end if;
  perform orders._move_sale_stock(sale, 1, 'sale voided', s.invoice_no);
  update orders.sales set status = 'cancelled', void_reason = left(trim(reason), 300) where id = sale;
end $$;

create or replace function public.set_order_status(sale uuid, new_status orders.sale_status)
returns void language plpgsql security definer set search_path = '' as $$
declare cur orders.sale_status; ch orders.channel;
begin
  if not app.is_admin() then raise exception 'forbidden'; end if;
  select status, channel into cur, ch from orders.sales where id = sale for update;
  if cur is null then raise exception 'not found'; end if;
  if ch <> 'online' or new_status = 'completed' then raise exception 'Use void for in-store sales'; end if;
  if new_status = 'cancelled' and cur <> 'cancelled' then
    perform orders._move_sale_stock(sale, 1, 'order cancelled', sale::text);
  elsif cur = 'cancelled' and new_status <> 'cancelled' then
    perform orders._move_sale_stock(sale, -1, 'order reopened', sale::text);
  end if;
  update orders.sales set status = new_status where id = sale;
end $$;
