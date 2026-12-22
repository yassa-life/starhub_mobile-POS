-- 0004: refunds (return some items of a sale) and voids (cancel a whole in-store sale).
-- Both are admin-only, need a reason and put the stock back. Reports count only what was kept.

alter table orders.sales add column void_reason text;

create sequence orders.refund_seq start 1;

create table orders.refunds (
  id uuid primary key default gen_random_uuid(),
  refund_no text unique not null,
  sale_id uuid not null references orders.sales(id) on delete cascade,
  amount numeric(12,2) not null,
  reason text not null,
  by_user uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create table orders.refund_items (
  refund_id uuid not null references orders.refunds(id) on delete cascade,
  sale_item_id uuid not null references orders.sale_items(id) on delete cascade,
  qty int not null check (qty > 0),
  primary key (refund_id, sale_item_id)
);
create index on orders.refunds (sale_id);
create index on orders.refund_items (sale_item_id);

alter table orders.refunds enable row level security;
alter table orders.refund_items enable row level security;
-- staff may read; writes only through refund_sale
create policy refunds_read on orders.refunds for select using (app.is_staff());
create policy refund_items_read on orders.refund_items for select using (app.is_staff());
grant select on orders.refunds, orders.refund_items to authenticated;

-- quantity of a sale line already refunded
create or replace function orders.refunded_qty(item uuid) returns int
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(qty), 0)::int from orders.refund_items where sale_item_id = item
$$;

-- Return items of a sale. items = [{sale_item_id, qty}]. Returns the refund number.
create or replace function public.refund_sale(sale uuid, items jsonb, reason text) returns text
language plpgsql security definer set search_path = '' as $$
declare s orders.sales%rowtype; si orders.sale_items%rowtype; it jsonb; q int; left_qty int;
        rid uuid; rno text; amt numeric := 0;
begin
  if not app.is_admin() then raise exception 'forbidden'; end if;
  if coalesce(trim(reason), '') = '' then raise exception 'A reason is required'; end if;
  if jsonb_typeof(items) <> 'array' or jsonb_array_length(items) = 0 then
    raise exception 'Choose at least one item to refund'; end if;
  -- locking the sale serialises refunds, so two at once cannot return the same item twice
  select * into s from orders.sales where id = sale for update;
  if not found then raise exception 'Sale not found'; end if;
  if s.status = 'cancelled' then raise exception 'This sale is already voided or cancelled'; end if;

  rno := 'RF-' || lpad(nextval('orders.refund_seq')::text, 6, '0');
  insert into orders.refunds(refund_no, sale_id, amount, reason) values (rno, sale, 0, left(trim(reason), 300))
    returning id into rid;
  for it in select * from jsonb_array_elements(items) loop
    q := (it->>'qty')::int;
    if q is null or q <= 0 then raise exception 'bad quantity'; end if;
    select * into si from orders.sale_items where id = (it->>'sale_item_id')::uuid and sale_id = sale;
    if not found then raise exception 'Item is not part of this sale'; end if;
    left_qty := si.qty - orders.refunded_qty(si.id);
    if q > left_qty then raise exception 'Only % of % can still be refunded', left_qty, si.name; end if;
    insert into orders.refund_items(refund_id, sale_item_id, qty) values (rid, si.id, q);
    -- the customer paid the price less their share of the sale discount
    amt := amt + q * si.unit_price * case when s.subtotal > 0 then 1 - s.discount / s.subtotal else 1 end;
    if si.product_id is not null then
      update inventory.products set stock = stock + q where id = si.product_id;
      insert into inventory.stock_movements(product_id, delta, reason, ref) values (si.product_id, q, 'refund', rno);
    end if;
  end loop;
  update orders.refunds set amount = round(amt, 2) where id = rid;
  return rno;
end $$;

-- Cancel a whole in-store sale. Stock comes back for every item not already refunded.
create or replace function public.void_sale(sale uuid, reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare s orders.sales%rowtype; r record;
begin
  if not app.is_admin() then raise exception 'forbidden'; end if;
  if coalesce(trim(reason), '') = '' then raise exception 'A reason is required'; end if;
  select * into s from orders.sales where id = sale for update;
  if not found then raise exception 'Sale not found'; end if;
  if s.channel <> 'store' then raise exception 'Cancel online orders from Online orders'; end if;
  if s.status = 'cancelled' then raise exception 'This sale is already voided'; end if;
  for r in select product_id, qty - orders.refunded_qty(id) as q from orders.sale_items
           where sale_id = sale and product_id is not null loop
    if r.q > 0 then
      update inventory.products set stock = stock + r.q where id = r.product_id;
      insert into inventory.stock_movements(product_id, delta, reason, ref) values (r.product_id, r.q, 'sale voided', s.invoice_no);
    end if;
  end loop;
  update orders.sales set status = 'cancelled', void_reason = left(trim(reason), 300) where id = sale;
end $$;

-- Online orders only now (in-store sales use void_sale), and refunded items are not counted twice.
create or replace function public.set_order_status(sale uuid, new_status orders.sale_status)
returns void language plpgsql security definer set search_path = '' as $$
declare cur orders.sale_status; ch orders.channel; r record;
begin
  if not app.is_admin() then raise exception 'forbidden'; end if;
  select status, channel into cur, ch from orders.sales where id = sale for update;
  if cur is null then raise exception 'not found'; end if;
  if ch <> 'online' or new_status = 'completed' then raise exception 'Use void for in-store sales'; end if;
  if new_status = 'cancelled' and cur <> 'cancelled' then
    for r in select product_id, qty - orders.refunded_qty(id) as q from orders.sale_items
             where sale_id = sale and product_id is not null loop
      if r.q > 0 then
        update inventory.products set stock = stock + r.q where id = r.product_id;
        insert into inventory.stock_movements(product_id, delta, reason, ref)
          values (r.product_id, r.q, 'order cancelled', sale::text);
      end if;
    end loop;
  elsif cur = 'cancelled' and new_status <> 'cancelled' then
    -- reopening takes the stock again
    for r in select product_id, qty - orders.refunded_qty(id) as q, name from orders.sale_items
             where sale_id = sale and product_id is not null order by product_id loop
      if r.q > 0 then
        update inventory.products set stock = stock - r.q where id = r.product_id and stock >= r.q;
        if not found then raise exception 'Cannot reopen: insufficient stock for %', r.name; end if;
        insert into inventory.stock_movements(product_id, delta, reason, ref)
          values (r.product_id, -r.q, 'order reopened', sale::text);
      end if;
    end loop;
  end if;
  update orders.sales set status = new_status where id = sale;
end $$;

revoke all on function public.refund_sale, public.void_sale from public, anon;
grant execute on function public.refund_sale, public.void_sale to authenticated;
revoke all on function orders.refunded_qty from public, anon;
grant execute on function orders.refunded_qty to authenticated;

-- Reports: qty is what the customer kept. A refund lowers the original sale's day.
-- shortcut: refunds are not shown on the day they happen; add a refunds report if daily cash-up needs it.
drop view orders.report_lines_real;
drop view orders.report_lines;

create view orders.report_lines with (security_invoker = true) as
  select i.id as item_id, s.id as sale_id, s.invoice_no, s.channel, s.status, s.created_at,
         i.name, x.q as qty, i.unit_price, i.declared_cost,
         x.q * i.unit_price - x.d as revenue,
         x.q * i.declared_cost as declared_cost_total,
         x.q * i.unit_price - x.d - x.q * i.declared_cost as declared_profit
  from orders.sales s
  join orders.sale_items i on i.sale_id = s.id
  cross join lateral (select i.qty - coalesce((select sum(r.qty) from orders.refund_items r where r.sale_item_id = i.id), 0) as q) k
  cross join lateral (
    select k.q, case when s.subtotal > 0 then k.q * i.unit_price * s.discount / s.subtotal else 0 end as d
  ) x
  where s.status <> 'cancelled' and x.q > 0;

create view orders.report_lines_real with (security_invoker = true) as
  select l.*, c.real_cost, l.qty * c.real_cost as real_cost_total,
         l.revenue - l.qty * c.real_cost as real_profit
  from orders.report_lines l
  join orders.sale_item_costs c on c.sale_item_id = l.item_id;

grant select on orders.report_lines, orders.report_lines_real to authenticated;
