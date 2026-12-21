-- 0002: discount-aware profit, online order throttling

-- Profit views: spread the sale-level discount across lines proportionally
drop view if exists orders.report_lines_real;
drop view if exists orders.report_lines;

create view orders.report_lines with (security_invoker = true) as
  select i.id as item_id, s.id as sale_id, s.invoice_no, s.channel, s.status, s.created_at,
         i.name, i.qty, i.unit_price, i.declared_cost,
         (i.qty * i.unit_price - x.d) as revenue,
         i.qty * i.declared_cost as declared_cost_total,
         (i.qty * i.unit_price - x.d) - i.qty * i.declared_cost as declared_profit
  from orders.sales s
  join orders.sale_items i on i.sale_id = s.id
  cross join lateral (
    select case when s.subtotal > 0 then i.qty * i.unit_price * s.discount / s.subtotal else 0 end as d
  ) x
  where s.status <> 'cancelled';

create view orders.report_lines_real with (security_invoker = true) as
  select l.*, c.real_cost, l.qty * c.real_cost as real_cost_total,
         l.revenue - l.qty * c.real_cost as real_profit
  from orders.report_lines l
  join orders.sale_item_costs c on c.sale_item_id = l.item_id;

grant select on orders.report_lines, orders.report_lines_real to authenticated;

-- Online order throttling (anonymous endpoint)
create or replace function public.place_online_order(
  items jsonb, cname text, cphone text, cemail text, caddr text, pay text, note text
) returns text language plpgsql security definer set search_path = '' as $$
declare sid uuid; inv text;
begin
  if coalesce(trim(cname),'') = '' or coalesce(trim(cphone),'') = '' or coalesce(trim(caddr),'') = '' then
    raise exception 'name, phone and address required'; end if;
  if pay not in ('cod','bank_transfer') then raise exception 'bad payment method'; end if;
  if jsonb_typeof(items) <> 'array' or jsonb_array_length(items) > 50 then raise exception 'too many items'; end if;
  if (select count(*) from orders.sales where channel = 'online' and status <> 'cancelled'
        and customer_phone = left(cphone,30) and created_at > now() - interval '1 hour') >= 3 then
    raise exception 'Too many orders from this phone number. Please call the shop.';
  end if;
  if (select count(*) from orders.sales where channel = 'online'
        and created_at > now() - interval '10 minutes') >= 30 then
    raise exception 'The shop is busy. Please try again in a few minutes.';
  end if;
  sid := orders._build_sale(items, 'online', 'pending', 0, pay,
    left(cname,100), left(cphone,30), left(cemail,150), left(caddr,300), left(note,500), true);
  select invoice_no into inv from orders.sales where id = sid;
  return inv;
end $$;
