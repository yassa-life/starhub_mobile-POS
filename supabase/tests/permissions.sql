-- Self-check for 0005: shoppers can read the store view but never write through it. Rolls back:
--   docker exec -i supabase_db_star_hub_pos psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/permissions.sql
begin;
do $$
declare r text; q text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    execute format('set local role %I', r);
    perform 1 from public.store_products;
    foreach q in array array['update public.store_products set selling_price = 1', 'delete from public.store_products'] loop
      begin
        execute q;
        raise exception 'FAIL: % could run: %', r, q;
      exception when insufficient_privilege then null;
      end;
    end loop;
    reset role;
  end loop;
end $$;
rollback;
\echo permissions: pass
