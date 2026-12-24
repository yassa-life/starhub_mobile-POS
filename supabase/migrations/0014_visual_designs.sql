-- 0014: receipts and stickers are designed in a visual editor, which the developer can open to owners

-- Null = the HTML design in `html` still prints. Saving in the editor fills this, and `html` is no longer used
alter table app.invoice_templates add column layout jsonb;
insert into app.settings (key, value) values ('feature:designs', 'false') on conflict (key) do nothing;

-- 0007 kept designs for developers because they were raw HTML. A layout is only printed as checked parts, so owners may
-- be allowed to change it. Nobody can write `html`, switch the default, or add and delete designs through the API
drop policy inv_tpl_write on app.invoice_templates;
create policy inv_tpl_write on app.invoice_templates for update to authenticated
  using ((select app.can('designs'))) with check ((select app.can('designs')));
drop policy stk_tpl_write on app.sticker_templates;
create policy stk_tpl_write on app.sticker_templates for update to authenticated
  using ((select app.can('designs'))) with check ((select app.can('designs')));
revoke insert, update, delete on app.invoice_templates, app.sticker_templates from authenticated;
grant update (layout, width_mm, updated_at) on app.invoice_templates to authenticated;
grant update (layout, width_mm, height_mm, updated_at) on app.sticker_templates to authenticated;

-- Pictures in designs go to the same place as product photos
drop policy product_photos_add on storage.objects;
create policy product_photos_add on storage.objects for insert to authenticated
  with check (bucket_id = 'products' and ((select app.can('products')) or (select app.can('designs'))));
