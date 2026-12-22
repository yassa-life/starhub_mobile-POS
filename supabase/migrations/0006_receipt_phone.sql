-- The default receipt never printed the shop phone. Only changes templates that still have the original header.
update app.invoice_templates set html = replace(html, '{{shop_address}}</p>', '{{shop_address}}<br>{{shop_phone}}</p>')
where html not like '%{{shop_phone}}%';
