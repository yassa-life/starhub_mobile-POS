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
