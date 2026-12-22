-- Supabase grants full write access on new public views by default. This view runs as its owner,
-- so those grants let anyone with the public key change or delete products, bypassing RLS.
revoke all on public.store_products from anon, authenticated;
grant select on public.store_products to anon, authenticated;
