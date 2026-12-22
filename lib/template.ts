const esc = (v: unknown) =>
  String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

/** Tiny mustache: {{var}} and {{#items}}…{{/items}} loops. Values are HTML-escaped. */
export function renderTemplate(html: string, data: Record<string, unknown>): string {
  const loops = html.replace(/\{\{#(\w+)\}\}([\s\S]*?)\{\{\/\1\}\}/g, (_, key: string, body: string) => {
    const list = data[key];
    return Array.isArray(list) ? list.map(row => fill(body, row as Record<string, unknown>)).join("") : "";
  });
  return fill(loops, data);
}
const fill = (s: string, d: Record<string, unknown>) =>
  s.replace(/\{\{(\w+)\}\}/g, (_, k: string) => esc(d[k]));

export const REFUND_SLIP = `<div style="font-family:monospace;font-size:12px">
<h2 style="text-align:center;margin:0">{{shop_name}}</h2>
<p style="text-align:center;margin:0">{{shop_address}}<br>{{shop_phone}}</p><hr>
<h3 style="text-align:center;margin:0">REFUND</h3>
<div>Refund: {{refund_no}}</div><div>For invoice: {{invoice_no}}</div><div>Date: {{date}}</div><hr>
<table style="width:100%">{{#items}}<tr><td>{{name}}</td><td style="text-align:right">x {{qty}}</td></tr>{{/items}}</table><hr>
<h3>Refunded: LKR {{amount}}</h3><div>Reason: {{reason}}</div>
<p>Customer signature: ____________</p></div>`;

export const INVOICE_VARIABLES = [
  "shop_name", "shop_address", "shop_phone", "invoice_no", "date", "cashier", "customer_name",
  "subtotal", "discount", "total", "payment_method",
  "{{#items}} name qty unit_price line_total {{/items}}",
];

export const SAMPLE_INVOICE = {
  shop_name: "Star Hub", shop_address: "123 Main St", shop_phone: "011 000 0000",
  invoice_no: "INV-000123", date: "2026-12-21 10:30", cashier: "Nimal", customer_name: "Walk-in",
  subtotal: "800.00", discount: "0.00", total: "800.00", payment_method: "cash",
  items: [{ name: "Sample item", qty: 2, unit_price: "400.00", line_total: "800.00" }],
};
