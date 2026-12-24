-- 0011: a retry must match the first attempt, refunds and product edits can be retried,
-- unconfirmed online orders cannot hold all the stock, refunds add up to exactly what was paid

-- ───────────────────────── sales and online orders ─────────────────────────
alter table orders.sales add column request_hash text; -- what the request asked for, to spot a retry that was changed

drop function orders._saved_sale(uuid, numeric);
drop function orders._confirm_sale(uuid, uuid, numeric);

-- The sale already saved for this request, or null. Retries wait for the first attempt to finish.
create function orders._saved_sale(request uuid, hash text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare s orders.sales%rowtype;
begin
  if request is null then return null; end if;
  perform pg_advisory_xact_lock(hashtextextended(request::text, 0));
  select * into s from orders.sales where request_id = request;
  if s.id is null then return null; end if;
  if s.status = 'cancelled' then
    raise exception 'The first attempt (%) was cancelled. Try again to send this as a new one', s.invoice_no; end if;
  if s.request_hash is distinct from hash and s.channel = 'online' then
    raise exception 'We already received your order as %. Place this one too only if you want both', s.invoice_no; end if;
  if s.request_hash is distinct from hash then
    raise exception 'The first attempt was already saved as %. Clear this one and enter only what is extra', s.invoice_no; end if;
  return s.id;
end $$;

-- Tags a new sale with its request and refuses it when the total is not the one shown on screen
create function orders._confirm_sale(sale uuid, request uuid, hash text, expected numeric) returns void
language plpgsql security definer set search_path = '' as $$
declare t numeric;
begin
  update orders.sales set request_id = request, request_hash = hash where id = sale returning total into t;
  if t <> expected then raise exception 'A price has changed. The total is now %. Check it and try again', t; end if;
end $$;
revoke all on function orders._saved_sale, orders._confirm_sale from public, anon, authenticated;

create or replace function public.create_sale(items jsonb, discount numeric, pay text, cname text, request uuid default null, expected numeric default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare sid uuid; hash text := md5(jsonb_build_array(items, discount, pay, cname, expected)::text);
begin
  if not app.is_staff() then raise exception 'forbidden'; end if;
  if pay is null or pay not in ('cash','card') then raise exception 'bad payment method'; end if;
  if items is null then raise exception 'empty order'; end if;
  sid := orders._saved_sale(request, hash);
  if sid is not null then return sid; end if;
  sid := orders._build_sale(items, 'store', 'completed', discount, pay, cname, null, null, null, null, false);
  update orders.sales set cashier_id = auth.uid() where id = sid;
  perform orders._confirm_sale(sid, request, hash, expected);
  return sid;
end $$;

create or replace function public.place_online_order(
  items jsonb, cname text, cphone text, cemail text, caddr text, pay text, note text, request uuid default null, expected numeric default null
) returns text language plpgsql security definer set search_path = '' as $$
declare sid uuid; inv text; over text; hash text := md5(jsonb_build_array(items, cname, cphone, cemail, caddr, pay, note, expected)::text);
  max_pending constant int := 20; -- most of one product that unconfirmed online orders may hold together
begin
  sid := orders._saved_sale(request, hash);
  if sid is null then
    if coalesce(trim(cname),'') = '' or coalesce(trim(cphone),'') = '' or coalesce(trim(caddr),'') = '' then
      raise exception 'name, phone and address required'; end if;
    if pay is null or pay not in ('cod','bank_transfer') then raise exception 'bad payment method'; end if;
    if jsonb_typeof(items) is distinct from 'array' or jsonb_array_length(items) > 50 then raise exception 'too many items'; end if;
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
    -- _build_sale locked these products, so two orders cannot pass this check together
    select min(i.name) into over from orders.sale_items i join orders.sales s on s.id = i.sale_id
      where s.channel = 'online' and s.status = 'pending'
        and i.product_id in (select n.product_id from orders.sale_items n where n.sale_id = sid)
      group by i.product_id having sum(i.qty) > max_pending limit 1;
    if over is not null then
      raise exception 'We cannot take this many of % online right now. Order fewer, or call the shop', over; end if;
    perform orders._confirm_sale(sid, request, hash, expected);
  end if;
  select invoice_no into inv from orders.sales where id = sid;
  return inv;
end $$;

-- ───────────────────────── refunds ─────────────────────────
alter table orders.refunds add column request_id uuid unique;
alter table orders.refunds add column request_items jsonb;
-- false when a cash-on-delivery order was reduced before delivery: no money had been paid, so none goes back
alter table orders.refunds add column paid_out boolean not null default true;

drop function public.refund_sale(uuid, jsonb, text);
create function public.refund_sale(sale uuid, items jsonb, reason text, request uuid default null) returns text
language plpgsql security definer set search_path = '' as $$
declare s orders.sales%rowtype; si orders.sale_items%rowtype; it jsonb; q int; left_qty int;
        old orders.refunds%rowtype; rid uuid; rno text; gross numeric; before numeric;
begin
  if not app.is_admin() then raise exception 'forbidden'; end if;
  if coalesce(trim(reason), '') = '' then raise exception 'A reason is required'; end if;
  if jsonb_typeof(items) is distinct from 'array' or jsonb_array_length(items) = 0 then
    raise exception 'Choose at least one item to refund'; end if;
  -- locking the sale serialises refunds, so two at once cannot return the same item twice
  select * into s from orders.sales where id = sale for update;
  if not found then raise exception 'Sale not found'; end if;
  if request is not null then
    select * into old from orders.refunds r where r.request_id = request and r.sale_id = sale;
    if old.id is not null and old.request_items = items then return old.refund_no; end if;
    if old.id is not null then
      raise exception 'The first attempt was already saved as %. Close this and check what is left', old.refund_no; end if;
  end if;
  if s.status = 'cancelled' then raise exception 'This sale is already voided or cancelled'; end if;

  select coalesce(sum(r.amount), 0) into before from orders.refunds r where r.sale_id = sale;
  rno := 'RF-' || lpad(nextval('orders.refund_seq')::text, 6, '0');
  insert into orders.refunds(refund_no, sale_id, amount, reason, request_id, request_items, paid_out)
    values (rno, sale, 0, left(trim(reason), 300), request, items, not (s.payment_method = 'cod' and s.status <> 'delivered'))
    returning id into rid;
  -- same lock order as a sale, so the two cannot deadlock
  perform 1 from inventory.products where id in (select i.product_id from orders.sale_items i where i.sale_id = sale) order by id for update;
  for it in select * from jsonb_array_elements(items) loop
    q := (it->>'qty')::int;
    if q is null or q <= 0 then raise exception 'bad quantity'; end if;
    select * into si from orders.sale_items where id = (it->>'sale_item_id')::uuid and sale_id = sale;
    if not found then raise exception 'Item is not part of this sale'; end if;
    left_qty := si.qty - orders.refunded_qty(si.id);
    if q > left_qty then raise exception 'Only % of % can still be refunded', left_qty, si.name; end if;
    insert into orders.refund_items(refund_id, sale_item_id, qty) values (rid, si.id, q);
    if si.product_id is not null then
      update inventory.products set stock = stock + q where id = si.product_id;
      insert into inventory.stock_movements(product_id, delta, reason, ref) values (si.product_id, q, 'refund', rno);
    end if;
  end loop;
  -- Rounds everything refunded so far, then takes off what was already paid back. Rounding each refund alone
  -- made three refunds of a 200.00 sale add up to 200.01.
  select sum(ri.qty * i.unit_price) into gross
    from orders.refund_items ri join orders.sale_items i on i.id = ri.sale_item_id where i.sale_id = sale;
  update orders.refunds set amount = greatest(0, round(
    case when s.subtotal > 0 then gross * (s.subtotal - s.discount) / s.subtotal else gross end, 2) - before) where id = rid;
  return rno;
end $$;
revoke all on function public.refund_sale from public, anon;
grant execute on function public.refund_sale to authenticated;

-- ───────────────────────── order status ─────────────────────────
-- `was` is the status the page showed. An old page must not reopen an order someone else just cancelled.
drop function public.set_order_status(uuid, orders.sale_status);
create function public.set_order_status(sale uuid, new_status orders.sale_status, was orders.sale_status default null)
returns void language plpgsql security definer set search_path = '' as $$
declare cur orders.sale_status; ch orders.channel;
begin
  if not app.is_admin() then raise exception 'forbidden'; end if;
  select status, channel into cur, ch from orders.sales where id = sale for update;
  if cur is null then raise exception 'not found'; end if;
  if ch <> 'online' or new_status = 'completed' then raise exception 'Use void for in-store sales'; end if;
  if cur = new_status then return; end if; -- a retry, or someone else already did it
  if cur <> was then raise exception 'Someone changed this order to %. Check it and try again', cur; end if;
  if new_status = 'cancelled' then
    perform orders._move_sale_stock(sale, 1, 'order cancelled', sale::text);
  elsif cur = 'cancelled' then
    perform orders._move_sale_stock(sale, -1, 'order reopened', sale::text);
  end if;
  update orders.sales set status = new_status where id = sale;
end $$;
revoke all on function public.set_order_status from public, anon;
grant execute on function public.set_order_status to authenticated;

-- ───────────────────────── products ─────────────────────────
-- p.request is one id per opened editor. Its stock change is stored under that id, so saving again
-- applies only what is still missing. A new product takes the id as its own.
create or replace function public.save_product(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare pid uuid := nullif(p->>'id','')::uuid; request uuid := nullif(p->>'request','')::uuid;
        old_stock int; new_stock int := coalesce((p->>'stock')::int, 0); done int;
begin
  if not app.is_admin() then raise exception 'forbidden'; end if;
  if new_stock < 0 then raise exception 'Stock cannot be negative'; end if;
  if request is not null then
    perform pg_advisory_xact_lock(hashtextextended(request::text, 0));
    if pid is null and exists (select 1 from inventory.products where id = request) then
      pid := request; p := p || '{"stock_was":0}'; -- the first attempt was saved: carry on as an edit
    end if;
  end if;
  if pid is null then
    insert into inventory.products (id, sku, name, description, category, selling_price, declared_cost,
      stock, reorder_level, image_url, online_visible, active)
    values (coalesce(request, gen_random_uuid()), nullif(p->>'sku',''), p->>'name', coalesce(p->>'description',''), coalesce(p->>'category',''),
      (p->>'selling_price')::numeric, coalesce((p->>'declared_cost')::numeric,0), new_stock,
      coalesce((p->>'reorder_level')::int,0), nullif(p->>'image_url',''),
      coalesce((p->>'online_visible')::boolean,false), coalesce((p->>'active')::boolean,true))
    returning id into pid;
    if new_stock <> 0 then
      insert into inventory.stock_movements(product_id, delta, reason, ref) values (pid, new_stock, 'initial', request::text);
    end if;
  else
    select stock into old_stock from inventory.products where id = pid for update;
    -- stock_was = stock when the editor opened: apply the change, so sales made meanwhile are kept
    if p ? 'stock_was' then
      select coalesce(sum(delta), 0) into done from inventory.stock_movements where product_id = pid and ref = request::text;
      new_stock := old_stock + new_stock - (p->>'stock_was')::int - done;
      if new_stock < 0 then raise exception 'Stock is now %. Reopen the product and try again', old_stock; end if;
    end if;
    update inventory.products set sku = nullif(p->>'sku',''), name = p->>'name',
      description = coalesce(p->>'description',''), category = coalesce(p->>'category',''),
      selling_price = (p->>'selling_price')::numeric,
      declared_cost = coalesce((p->>'declared_cost')::numeric,0), stock = new_stock,
      reorder_level = coalesce((p->>'reorder_level')::int,0), image_url = nullif(p->>'image_url',''),
      online_visible = coalesce((p->>'online_visible')::boolean,false),
      active = coalesce((p->>'active')::boolean,true)
    where id = pid;
    if old_stock is distinct from new_stock then
      insert into inventory.stock_movements(product_id, delta, reason, ref)
      values (pid, new_stock - old_stock, 'manual adjustment', request::text);
    end if;
  end if;
  insert into inventory.product_costs(product_id, real_cost)
  values (pid, coalesce((p->>'real_cost')::numeric,0))
  on conflict (product_id) do update set real_cost = excluded.real_cost;
  return pid;
end $$;
