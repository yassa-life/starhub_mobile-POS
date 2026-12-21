-- 0003: stock stays correct when orders are reopened or products are edited during a sale; payment method checked

create or replace function public.save_product(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare pid uuid; old_stock int; new_stock int;
begin
  if not app.is_admin() then raise exception 'forbidden'; end if;
  new_stock := coalesce((p->>'stock')::int, 0);
  if new_stock < 0 then raise exception 'Stock cannot be negative'; end if;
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
    -- stock_was = stock when the editor opened: apply the change, so sales made meanwhile are kept
    if p ? 'stock_was' then
      new_stock := old_stock + new_stock - (p->>'stock_was')::int;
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
      insert into inventory.stock_movements(product_id, delta, reason)
      values (pid, new_stock - old_stock, 'manual adjustment');
    end if;
  end if;
  insert into inventory.product_costs(product_id, real_cost)
  values (pid, coalesce((p->>'real_cost')::numeric,0))
  on conflict (product_id) do update set real_cost = excluded.real_cost;
  return pid;
end $$;

create or replace function public.create_sale(items jsonb, discount numeric, pay text, cname text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare sid uuid;
begin
  if not app.is_staff() then raise exception 'forbidden'; end if;
  if pay is null or pay not in ('cash','card') then raise exception 'bad payment method'; end if;
  sid := orders._build_sale(items, 'store', 'completed', discount, pay, cname, null, null, null, null, false);
  update orders.sales set cashier_id = auth.uid() where id = sid;
  return sid;
end $$;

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
  elsif cur = 'cancelled' and new_status <> 'cancelled' then
    -- reopening takes the stock again
    for r in select product_id, qty, name from orders.sale_items where sale_id = sale and product_id is not null order by product_id loop
      update inventory.products set stock = stock - r.qty where id = r.product_id and stock >= r.qty;
      if not found then raise exception 'Cannot reopen: insufficient stock for %', r.name; end if;
      insert into inventory.stock_movements(product_id, delta, reason, ref)
        values (r.product_id, -r.qty, 'order reopened', sale::text);
    end loop;
  end if;
  update orders.sales set status = new_status where id = sale;
end $$;
