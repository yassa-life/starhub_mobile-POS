-- 0010: accounts start switched off, a sale is saved once at the price shown, cash-up, product photos

-- Anyone who can sign up got an active cashier account, which reads customers' phones and addresses.
-- Only the first account starts active; the developer switches the others on in Admin > Users.
create or replace function app.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare is_first boolean := not exists (select 1 from app.profiles);
begin
  insert into app.profiles (id, full_name, role, active)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', ''),
    case when is_first then 'super_admin'::app.user_role else 'cashier'::app.user_role end, is_first);
  return new;
end $$;

alter table orders.sales add column request_id uuid unique; -- set by the till or shop, so a retry is not a second sale
alter table orders.sales add column voided_at timestamptz;

-- The sale already saved for this request, or null. Retries wait for the first attempt to finish.
create or replace function orders._saved_sale(request uuid, expected numeric) returns uuid
language plpgsql security definer set search_path = '' as $$
declare s orders.sales%rowtype;
begin
  if request is null then return null; end if;
  perform pg_advisory_xact_lock(hashtextextended(request::text, 0));
  select * into s from orders.sales where request_id = request;
  if s.id is not null and s.total is distinct from coalesce(expected, s.total) then
    raise exception 'The first attempt was already saved as %. Clear this one and enter only what is extra', s.invoice_no;
  end if;
  return s.id;
end $$;

-- Tags a new sale with its request and refuses it when the total is not the one shown on screen
create or replace function orders._confirm_sale(sale uuid, request uuid, expected numeric) returns void
language plpgsql security definer set search_path = '' as $$
declare t numeric;
begin
  update orders.sales set request_id = request where id = sale returning total into t;
  if t <> expected then raise exception 'A price has changed. The total is now %. Check it and try again', t; end if;
end $$;

-- As in 0001, but locks products in one order first, so two sales of the same items cannot deadlock
create or replace function orders._build_sale(
  items jsonb, ch orders.channel, st orders.sale_status, disc numeric, pay text,
  cname text, cphone text, cemail text, caddr text, note text, online_only boolean
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare sid uuid; it jsonb; prod inventory.products%rowtype; rc numeric; iid uuid;
        sub numeric := 0; q int; inv text;
begin
  if jsonb_typeof(items) <> 'array' or jsonb_array_length(items) = 0 then
    raise exception 'empty order'; end if;
  perform 1 from inventory.products
    where id in (select (e->>'product_id')::uuid from jsonb_array_elements(items) e) order by id for update;
  inv := case when ch = 'store' then 'INV-' || lpad(nextval('orders.invoice_seq')::text, 6, '0')
              else 'WEB-' || lpad(nextval('orders.online_seq')::text, 5, '0') end;
  insert into orders.sales(invoice_no, channel, status, customer_name, customer_phone, customer_email,
    customer_address, notes, payment_method, subtotal, discount, total)
  values (inv, ch, st, cname, cphone, cemail, caddr, note, pay, 0, 0, 0) returning id into sid;
  for it in select * from jsonb_array_elements(items) loop
    q := (it->>'qty')::int;
    if q is null or q <= 0 or q > 1000 then raise exception 'bad quantity'; end if;
    select * into prod from inventory.products where id = (it->>'product_id')::uuid for update;
    if not found or not prod.active then raise exception 'product unavailable'; end if;
    if online_only and not prod.online_visible then raise exception 'product unavailable'; end if;
    if prod.stock < q then raise exception 'insufficient stock for %', prod.name; end if;
    update inventory.products set stock = stock - q where id = prod.id;
    insert into inventory.stock_movements(product_id, delta, reason, ref)
      values (prod.id, -q, case when ch='store' then 'sale' else 'online order' end, inv);
    select real_cost into rc from inventory.product_costs where product_id = prod.id;
    insert into orders.sale_items(sale_id, product_id, name, qty, unit_price, declared_cost)
      values (sid, prod.id, prod.name, q, prod.selling_price, prod.declared_cost) returning id into iid;
    insert into orders.sale_item_costs(sale_item_id, real_cost) values (iid, coalesce(rc, prod.declared_cost));
    sub := sub + q * prod.selling_price;
  end loop;
  disc := least(greatest(coalesce(disc,0),0), sub);
  update orders.sales set subtotal = sub, discount = disc, total = sub - disc where id = sid;
  return sid;
end $$;
revoke all on function orders._build_sale, orders._saved_sale, orders._confirm_sale from public, anon, authenticated;

-- The new parameters are optional, so a page opened before this update still works
drop function public.create_sale(jsonb, numeric, text, text);
create function public.create_sale(items jsonb, discount numeric, pay text, cname text, request uuid default null, expected numeric default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare sid uuid;
begin
  if not app.is_staff() then raise exception 'forbidden'; end if;
  if pay is null or pay not in ('cash','card') then raise exception 'bad payment method'; end if;
  sid := orders._saved_sale(request, expected);
  if sid is not null then return sid; end if;
  sid := orders._build_sale(items, 'store', 'completed', discount, pay, cname, null, null, null, null, false);
  update orders.sales set cashier_id = auth.uid() where id = sid;
  perform orders._confirm_sale(sid, request, expected);
  return sid;
end $$;
revoke all on function public.create_sale from public, anon;
grant execute on function public.create_sale to authenticated;

drop function public.place_online_order(jsonb, text, text, text, text, text, text);
create function public.place_online_order(
  items jsonb, cname text, cphone text, cemail text, caddr text, pay text, note text, request uuid default null, expected numeric default null
) returns text language plpgsql security definer set search_path = '' as $$
declare sid uuid; inv text;
begin
  sid := orders._saved_sale(request, expected);
  if sid is null then
    if coalesce(trim(cname),'') = '' or coalesce(trim(cphone),'') = '' or coalesce(trim(caddr),'') = '' then
      raise exception 'name, phone and address required'; end if;
    if pay is null or pay not in ('cod','bank_transfer') then raise exception 'bad payment method'; end if;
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
    perform orders._confirm_sale(sid, request, expected);
  end if;
  select invoice_no into inv from orders.sales where id = sid;
  return inv;
end $$;
revoke all on function public.place_online_order from public;
grant execute on function public.place_online_order to anon, authenticated;

-- As in 0009, but remembers when, because that is the day the money leaves the drawer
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
  update orders.sales set status = 'cancelled', void_reason = left(trim(reason), 300), voided_at = now() where id = sale;
end $$;

-- In-store money in and out between two moments. A refund or void counts when it was paid out.
-- Voids from before this update have no time, so they count on the day of the sale.
create function public.cash_up(a timestamptz, b timestamptz)
returns table(payment_method text, sales bigint, taken numeric, paid_back numeric)
language sql stable security invoker set search_path = '' as $$
  select m.payment_method, count(*) filter (where m.kind = 'sale'),
    coalesce(sum(m.amount) filter (where m.kind = 'sale'), 0), coalesce(sum(m.amount) filter (where m.kind = 'back'), 0)
  from (
    select s.payment_method, 'sale' as kind, s.total as amount from orders.sales s
      where s.channel = 'store' and s.created_at >= a and s.created_at < b
    union all
    select s.payment_method, 'back', r.amount from orders.refunds r join orders.sales s on s.id = r.sale_id
      where s.channel = 'store' and r.created_at >= a and r.created_at < b
    union all
    select s.payment_method, 'back', s.total - coalesce((select sum(r.amount) from orders.refunds r where r.sale_id = s.id), 0)
      from orders.sales s where s.channel = 'store' and s.status = 'cancelled'
        and coalesce(s.voided_at, s.created_at) >= a and coalesce(s.voided_at, s.created_at) < b
  ) m group by m.payment_method order by m.payment_method
$$;
revoke all on function public.cash_up from public, anon;
grant execute on function public.cash_up to authenticated;

-- Product photos: anyone can view them, only owners and developers can add them
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('products', 'products', true, 2097152, array['image/webp', 'image/jpeg', 'image/png']) on conflict (id) do nothing;
create policy product_photos_add on storage.objects for insert to authenticated
  with check (bucket_id = 'products' and app.is_admin());
