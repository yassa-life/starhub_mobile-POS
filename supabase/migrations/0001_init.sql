-- Star Hub POS: schema, RLS, RPCs.
-- Run in Supabase SQL editor, then add `inventory` and `orders` to
-- Settings > API > "Exposed schemas".

create schema if not exists app;
create schema if not exists inventory;
create schema if not exists orders;

-- ───────────────────────── profiles & roles ─────────────────────────
create type app.user_role as enum ('super_admin', 'admin', 'cashier');

create table app.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  role app.user_role not null default 'cashier',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create or replace function app.current_role() returns app.user_role
language sql stable security definer set search_path = '' as $$
  select role from app.profiles where id = auth.uid() and active
$$;

create or replace function app.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from app.profiles where id = auth.uid() and active)
$$;

create or replace function app.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from app.profiles
    where id = auth.uid() and active and role in ('admin','super_admin'))
$$;

create or replace function app.is_super() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from app.profiles
    where id = auth.uid() and active and role = 'super_admin')
$$;

-- every new auth user becomes a cashier; the very first user becomes super_admin
create or replace function app.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into app.profiles (id, full_name, role)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', ''),
    case when not exists (select 1 from app.profiles) then 'super_admin'::app.user_role
         else 'cashier'::app.user_role end);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function app.handle_new_user();

alter table app.profiles enable row level security;
create policy profiles_read_self on app.profiles for select using (id = auth.uid());
create policy profiles_read_admin on app.profiles for select using (app.is_admin());
create policy profiles_super_write on app.profiles for update using (app.is_super());
create policy profiles_super_delete on app.profiles for delete using (app.is_super());

-- ───────────────────────── templates & settings ─────────────────────────
create table app.invoice_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  html text not null,
  width_mm int not null default 80,
  is_default boolean not null default false,
  updated_at timestamptz not null default now()
);
create table app.sticker_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  width_mm numeric not null default 50,
  height_mm numeric not null default 30,
  layout jsonb not null default '[]',
  is_default boolean not null default false,
  updated_at timestamptz not null default now()
);
create table app.settings (key text primary key, value jsonb not null);

alter table app.invoice_templates enable row level security;
alter table app.sticker_templates enable row level security;
alter table app.settings enable row level security;
create policy inv_tpl_read on app.invoice_templates for select using (app.is_staff());
create policy inv_tpl_write on app.invoice_templates for all using (app.is_admin()) with check (app.is_admin());
create policy stk_tpl_read on app.sticker_templates for select using (app.is_staff());
create policy stk_tpl_write on app.sticker_templates for all using (app.is_admin()) with check (app.is_admin());
create policy settings_read on app.settings for select using (app.is_staff());
create policy settings_write on app.settings for all using (app.is_super()) with check (app.is_super());

-- ───────────────────────── inventory ─────────────────────────
create sequence inventory.barcode_seq start 1000;

create table inventory.products (
  id uuid primary key default gen_random_uuid(),
  sku text unique,
  barcode text unique not null default ('SB-' || lpad(nextval('inventory.barcode_seq')::text, 6, '0')),
  name text not null,
  description text not null default '',
  category text not null default '',
  selling_price numeric(12,2) not null check (selling_price >= 0),
  declared_cost numeric(12,2) not null default 0 check (declared_cost >= 0),  -- the "shown" cost
  stock int not null default 0,
  reorder_level int not null default 0,
  image_url text,
  online_visible boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- REAL cost: never readable by cashiers
create table inventory.product_costs (
  product_id uuid primary key references inventory.products(id) on delete cascade,
  real_cost numeric(12,2) not null default 0 check (real_cost >= 0)
);

create table inventory.stock_movements (
  id bigserial primary key,
  product_id uuid not null references inventory.products(id) on delete cascade,
  delta int not null,
  reason text not null,
  ref text,
  by_user uuid default auth.uid(),
  created_at timestamptz not null default now()
);

alter table inventory.products enable row level security;
alter table inventory.product_costs enable row level security;
alter table inventory.stock_movements enable row level security;
create policy prod_read on inventory.products for select using (app.is_staff());
create policy prod_write on inventory.products for all using (app.is_admin()) with check (app.is_admin());
create policy cost_admin on inventory.product_costs for all using (app.is_admin()) with check (app.is_admin());
create policy mov_read on inventory.stock_movements for select using (app.is_admin());

-- Public storefront view: no costs, owner-privileged view so anon needs no table access
create view public.store_products as
  select id, name, description, category, selling_price, image_url, (stock > 0) as in_stock, stock
  from inventory.products where online_visible and active;

-- ───────────────────────── orders ─────────────────────────
create sequence orders.invoice_seq start 1;
create sequence orders.online_seq start 1;
create type orders.channel as enum ('store', 'online');
create type orders.sale_status as enum ('completed', 'pending', 'confirmed', 'shipped', 'delivered', 'cancelled');

create table orders.sales (
  id uuid primary key default gen_random_uuid(),
  invoice_no text unique not null,
  channel orders.channel not null,
  status orders.sale_status not null default 'completed',
  cashier_id uuid default auth.uid(),
  customer_name text,
  customer_phone text,
  customer_email text,
  customer_address text,
  notes text,
  payment_method text not null default 'cash',  -- cash | card | cod | bank_transfer
  subtotal numeric(12,2) not null,
  discount numeric(12,2) not null default 0,
  total numeric(12,2) not null,
  created_at timestamptz not null default now()
);
create table orders.sale_items (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references orders.sales(id) on delete cascade,
  product_id uuid references inventory.products(id) on delete set null,
  name text not null,
  qty int not null check (qty > 0),
  unit_price numeric(12,2) not null,
  declared_cost numeric(12,2) not null default 0
);
create table orders.sale_item_costs (
  sale_item_id uuid primary key references orders.sale_items(id) on delete cascade,
  real_cost numeric(12,2) not null
);
create index on orders.sales (created_at);
create index on orders.sale_items (sale_id);

alter table orders.sales enable row level security;
alter table orders.sale_items enable row level security;
alter table orders.sale_item_costs enable row level security;
-- staff read everything (declared only); writes go through RPCs, admins may also edit
create policy sales_read on orders.sales for select using (app.is_staff());
create policy sales_admin on orders.sales for all using (app.is_admin()) with check (app.is_admin());
create policy items_read on orders.sale_items for select using (app.is_staff());
create policy items_admin on orders.sale_items for all using (app.is_admin()) with check (app.is_admin());
create policy itemcost_admin on orders.sale_item_costs for all using (app.is_admin()) with check (app.is_admin());

-- Report views run with the caller's rights, so RLS applies.
create view orders.report_lines with (security_invoker = true) as
  select i.id as item_id, s.id as sale_id, s.invoice_no, s.channel, s.status, s.created_at,
         i.name, i.qty, i.unit_price, i.declared_cost,
         i.qty * i.unit_price as revenue,
         i.qty * i.declared_cost as declared_cost_total,
         i.qty * (i.unit_price - i.declared_cost) as declared_profit
  from orders.sales s join orders.sale_items i on i.sale_id = s.id
  where s.status <> 'cancelled';

create view orders.report_lines_real with (security_invoker = true) as
  select l.*, c.real_cost, l.qty * c.real_cost as real_cost_total,
         l.qty * (l.unit_price - c.real_cost) as real_profit
  from orders.report_lines l
  join orders.sale_item_costs c on c.sale_item_id = l.item_id;

-- ───────────────────────── RPCs ─────────────────────────
-- Create / update a product together with its costs (admin only)
create or replace function public.save_product(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare pid uuid; old_stock int; new_stock int;
begin
  if not app.is_admin() then raise exception 'forbidden'; end if;
  new_stock := coalesce((p->>'stock')::int, 0);
  if p->>'id' is null or p->>'id' = '' then
    insert into inventory.products (sku, name, description, category, selling_price, declared_cost,
      stock, reorder_level, image_url, online_visible, active)
    values (nullif(p->>'sku',''), p->>'name', coalesce(p->>'description',''), coalesce(p->>'category',''),
      (p->>'selling_price')::numeric, coalesce((p->>'declared_cost')::numeric,0), new_stock,
      coalesce((p->>'reorder_level')::int,0), nullif(p->>'image_url',''),
      coalesce((p->>'online_visible')::boolean,false), coalesce((p->>'active')::boolean,true))
    returning id into pid;
    if new_stock <> 0 then
      insert into inventory.stock_movements(product_id, delta, reason) values (pid, new_stock, 'initial');
    end if;
  else
    pid := (p->>'id')::uuid;
    select stock into old_stock from inventory.products where id = pid for update;
    update inventory.products set sku = nullif(p->>'sku',''), name = p->>'name',
      description = coalesce(p->>'description',''), category = coalesce(p->>'category',''),
      selling_price = (p->>'selling_price')::numeric,
      declared_cost = coalesce((p->>'declared_cost')::numeric,0), stock = new_stock,
      reorder_level = coalesce((p->>'reorder_level')::int,0), image_url = nullif(p->>'image_url',''),
      online_visible = coalesce((p->>'online_visible')::boolean,false),
      active = coalesce((p->>'active')::boolean,true)
    where id = pid;
    if old_stock is distinct from new_stock then
      insert into inventory.stock_movements(product_id, delta, reason)
      values (pid, new_stock - old_stock, 'manual adjustment');
    end if;
  end if;
  insert into inventory.product_costs(product_id, real_cost)
  values (pid, coalesce((p->>'real_cost')::numeric,0))
  on conflict (product_id) do update set real_cost = excluded.real_cost;
  return pid;
end $$;

-- internal: build a sale from [{product_id, qty}] using SERVER prices, decrement stock, snapshot costs
create or replace function orders._build_sale(
  items jsonb, ch orders.channel, st orders.sale_status, discount numeric, pay text,
  cname text, cphone text, cemail text, caddr text, note text, online_only boolean
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare sid uuid; it jsonb; prod inventory.products%rowtype; rc numeric; iid uuid;
        sub numeric := 0; q int; inv text;
begin
  if jsonb_typeof(items) <> 'array' or jsonb_array_length(items) = 0 then
    raise exception 'empty order'; end if;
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
  discount := least(greatest(coalesce(discount,0),0), sub);
  update orders.sales set subtotal = sub, discount = discount, total = sub - discount where id = sid;
  return sid;
end $$;
revoke all on function orders._build_sale from public, anon, authenticated;

-- POS checkout (cashier, admin, super_admin)
create or replace function public.create_sale(items jsonb, discount numeric, pay text, cname text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare sid uuid;
begin
  if not app.is_staff() then raise exception 'forbidden'; end if;
  sid := orders._build_sale(items, 'store', 'completed', discount, pay, cname, null, null, null, null, false);
  update orders.sales set cashier_id = auth.uid() where id = sid;
  return sid;
end $$;

-- Public online checkout (anonymous allowed)
create or replace function public.place_online_order(
  items jsonb, cname text, cphone text, cemail text, caddr text, pay text, note text
) returns text language plpgsql security definer set search_path = '' as $$
declare sid uuid; inv text;
begin
  if coalesce(trim(cname),'') = '' or coalesce(trim(cphone),'') = '' or coalesce(trim(caddr),'') = '' then
    raise exception 'name, phone and address required'; end if;
  if pay not in ('cod','bank_transfer') then raise exception 'bad payment method'; end if;
  if jsonb_array_length(items) > 50 then raise exception 'too many items'; end if;
  sid := orders._build_sale(items, 'online', 'pending', 0, pay,
    left(cname,100), left(cphone,30), left(cemail,150), left(caddr,300), left(note,500), true);
  select invoice_no into inv from orders.sales where id = sid;
  return inv;
end $$;

-- Admin: move an online order through its states; cancelling restores stock
create or replace function public.set_order_status(sale uuid, new_status orders.sale_status)
returns void language plpgsql security definer set search_path = '' as $$
declare cur orders.sale_status; r record;
begin
  if not app.is_admin() then raise exception 'forbidden'; end if;
  select status into cur from orders.sales where id = sale for update;
  if cur is null then raise exception 'not found'; end if;
  if new_status = 'cancelled' and cur <> 'cancelled' then
    for r in select product_id, qty from orders.sale_items where sale_id = sale and product_id is not null loop
      update inventory.products set stock = stock + r.qty where id = r.product_id;
      insert into inventory.stock_movements(product_id, delta, reason, ref)
        values (r.product_id, r.qty, 'order cancelled', sale::text);
    end loop;
  end if;
  update orders.sales set status = new_status where id = sale;
end $$;

-- ───────────────────────── grants ─────────────────────────
grant usage on schema app, inventory, orders to authenticated;
grant select, insert, update, delete on all tables in schema app, inventory, orders to authenticated;
grant usage, select on all sequences in schema app, inventory, orders to authenticated;
grant select on public.store_products to anon, authenticated;
revoke all on function public.save_product, public.create_sale, public.set_order_status from public, anon;
grant execute on function public.save_product, public.create_sale, public.set_order_status to authenticated;
grant execute on function public.place_online_order to anon, authenticated;

-- ───────────────────────── defaults ─────────────────────────
insert into app.invoice_templates (name, html, width_mm, is_default) values ('Default receipt',
'<div style="font-family:monospace;font-size:12px">
<h2 style="text-align:center;margin:0">{{shop_name}}</h2>
<p style="text-align:center;margin:0">{{shop_address}}</p><hr>
<div>Invoice: {{invoice_no}}</div><div>Date: {{date}}</div><div>Cashier: {{cashier}}</div><hr>
<table style="width:100%">{{#items}}<tr><td>{{name}}<br>{{qty}} x {{unit_price}}</td><td style="text-align:right">{{line_total}}</td></tr>{{/items}}</table><hr>
<div>Subtotal: {{subtotal}}</div><div>Discount: {{discount}}</div>
<h3>Total: {{total}}</h3><div>Paid by: {{payment_method}}</div>
<p style="text-align:center">Thank you!</p></div>', 80, true);
insert into app.sticker_templates (name, width_mm, height_mm, layout, is_default) values ('Default sticker', 50, 30,
'[{"type":"text","field":"name","x":2,"y":2,"w":46,"h":6,"size":9,"bold":true},
  {"type":"barcode","field":"barcode","x":2,"y":9,"w":46,"h":14},
  {"type":"text","field":"price","x":2,"y":24,"w":46,"h":5,"size":9,"bold":true}]', true);
insert into app.settings values ('shop', '{"name":"Star Hub","address":"","phone":"","currency":"LKR"}');
