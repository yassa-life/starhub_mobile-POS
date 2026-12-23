-- The shop can sort by newest, and shows the shop's contact details to visitors.
create or replace view public.store_products as
  select id, name, description, category, selling_price, image_url, (stock > 0) as in_stock, stock, created_at
  from inventory.products where online_visible and active;

create view public.store_info as
  select value->>'name' as name, value->>'address' as address, value->>'phone' as phone
  from app.settings where key = 'shop';
-- new public views get full write access by default (see 0005)
revoke all on public.store_info from anon, authenticated;
grant select on public.store_info to anon, authenticated;
