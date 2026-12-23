-- Receipt and sticker designs are raw HTML/JSON: only the developer (super_admin) may change them.
-- The owner (admin) still reads them to print receipts and stickers.
drop policy inv_tpl_write on app.invoice_templates;
create policy inv_tpl_write on app.invoice_templates for all using (app.is_super()) with check (app.is_super());
drop policy stk_tpl_write on app.sticker_templates;
create policy stk_tpl_write on app.sticker_templates for all using (app.is_super()) with check (app.is_super());
