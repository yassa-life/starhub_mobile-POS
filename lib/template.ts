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

export type Kind = "receipt" | "sticker";
/** One part of a design. A receipt lists its parts from top to bottom; on a sticker x, y, w and h (mm) place them. */
export type El = {
  type: "text" | "image" | "link" | "barcode" | "line" | "items";
  text: string; // the words, picture address, link or barcode number. May hold details such as {Total}
  right: string; // receipt text only: printed at the right edge of the same line
  align: "left" | "center" | "right"; size: number; bold: boolean; wrap: boolean;
  x: number; y: number; w: number; h: number;
};

/** Details a design can print, by the name people see. Saved designs hold these names, so renaming one breaks them. */
export const FIELDS: Record<Kind, Record<string, string>> = {
  receipt: { "Shop name": "shop_name", "Shop address": "shop_address", "Shop phone": "shop_phone", "Invoice number": "invoice_no", "Date": "date",
    "Cashier": "cashier", "Customer name": "customer_name", "Subtotal": "subtotal", "Discount": "discount", "Total": "total", "Payment method": "payment_method" },
  sticker: { "Product name": "name", "Price": "price", "Barcode number": "barcode", "SKU": "sku", "Category": "category" },
};

const num = (v: unknown, or: number) => Number.isFinite(Number(v ?? or)) ? Number(v ?? or) : or;
/** Sticker designs from before the visual editor name one field instead of a text. */
function oldText(field?: string) {
  const name = Object.keys(FIELDS.sticker).find(k => FIELDS.sticker[k] === field);
  return name ? `{${name}}` : "";
}
/** A complete part. Only known values and real numbers get through, because the result is printed as HTML. */
export const part = (e: Partial<El> & { field?: string }): El => ({
  type: e.type ?? "text",
  text: String(e.text ?? oldText(e.type === "barcode" ? "barcode" : e.field)),
  right: String(e.right ?? ""), align: e.align === "center" || e.align === "right" ? e.align : "left",
  size: num(e.size, 9), bold: !!e.bold, wrap: !!e.wrap, x: num(e.x, 0), y: num(e.y, 0), w: num(e.w, 20), h: num(e.h, 10),
});
/** A design as saved in the database. Skips anything that is not a part. */
export const readLayout = (v: unknown): El[] => (Array.isArray(v) ? v : []).filter(e => e && typeof e === "object").map(part);

type Data = Record<string, unknown>;
/** Draws a QR code or barcode as SVG (lib/codes.ts). Passed in, so this file also runs without a browser. */
type Draw = (type: "link" | "barcode", text: string) => string;

/** One part as HTML. Empty when there is nothing to print. Styles are complete, so the preview and the paper match. */
export function partHtml(kind: Kind, e: El, data: Data, draw: Draw): string {
  const fixed = kind === "sticker"; // fills its box; on a receipt a part takes the height it needs
  const fill = (s: string) => s.replace(/\{([^{}]+)\}/g, (all, name: string) => Object.hasOwn(FIELDS[kind], name) ? String(data[FIELDS[kind][name]] ?? "") : all);
  const font = `font:${e.bold ? "bold " : ""}${e.size}pt ${fixed ? "sans-serif" : "monospace"};text-align:${e.align};`;
  const text = fill(e.text);
  const words = (s: string) => `<div style="${font}white-space:${fixed && !e.wrap ? "pre" : "pre-wrap"};overflow-wrap:anywhere">${esc(s)}</div>`;

  if (e.type === "text") return !e.right ? text && words(text)
    : `<div style="${font}display:flex;justify-content:space-between;gap:2mm;white-space:pre-wrap"><span>${esc(text)}</span><span style="text-align:right">${esc(fill(e.right))}</span></div>`;
  if (e.type === "line") return `<hr style="border:0;border-top:1px solid #000;margin:${fixed ? "0" : "2mm 0"}">`;
  if (e.type === "items") return `<table style="${font}width:100%;border-spacing:0">${(Array.isArray(data.items) ? data.items as Data[] : []).map(i =>
    `<tr><td style="padding:0;text-align:left">${esc(i.name)}<br>${esc(i.qty)} x ${esc(i.unit_price)}</td><td style="padding:0;text-align:right;vertical-align:bottom">${esc(i.line_total)}</td></tr>`).join("")}</table>`;
  if (!text.trim()) return "";

  const height = fixed ? "100%" : e.type === "image" ? "auto" : `${e.type === "link" ? e.w : e.h}mm`;
  const box = `display:inline-block;vertical-align:top;max-width:100%;width:${fixed ? "100%" : `${e.w}mm`};height:${height}`;
  let inner = "";
  if (e.type === "image") inner = /^https?:\/\//i.test(text) ? `<img alt="" src="${esc(text.trim())}" style="${box};object-fit:contain">` : "";
  else if (e.type === "link" || e.type === "barcode")
    try { inner = `<div style="${box}">${draw(e.type, text.trim())}</div>`; } catch { return words(text); } // cannot be drawn, for example too long
  return inner && !fixed ? `<div style="text-align:${e.align}">${inner}</div>` : inner;
}

/** A whole design, ready for printHtml. */
export function designHtml(kind: Kind, tpl: { layout: unknown; width_mm: number; height_mm?: number }, data: Data, draw: Draw): string {
  const parts = readLayout(tpl.layout).map(e => kind === "receipt" ? partHtml(kind, e, data, draw)
    : `<div style="position:absolute;left:${e.x}mm;top:${e.y}mm;width:${e.w}mm;height:${e.h}mm;overflow:hidden">${partHtml(kind, e, data, draw)}</div>`).join("");
  return kind === "receipt" ? parts
    : `<div style="position:relative;width:${tpl.width_mm}mm;height:${tpl.height_mm}mm;page-break-after:always;overflow:hidden">${parts}</div>`;
}

/** What "Use the standard design" brings back. */
export const STANDARD: Record<Kind, El[]> = {
  receipt: ([
    { text: "{Shop name}", align: "center", size: 14, bold: true }, { text: "{Shop address}\n{Shop phone}", align: "center" },
    { type: "line" }, { text: "Invoice: {Invoice number}\nDate: {Date}\nCashier: {Cashier}" },
    { type: "line" }, { type: "items" }, { type: "line" },
    { text: "Subtotal", right: "{Subtotal}" }, { text: "Discount", right: "{Discount}" }, { text: "Total", right: "{Total}", size: 12, bold: true },
    { text: "Paid by: {Payment method}" }, { text: "\nThank you!", align: "center" },
  ] as Partial<El>[]).map(part),
  sticker: ([
    { text: "{Product name}", x: 2, y: 2, w: 46, h: 6, bold: true }, { type: "barcode", text: "{Barcode number}", x: 2, y: 9, w: 46, h: 14 },
    { text: "{Price}", x: 2, y: 24, w: 46, h: 5, bold: true },
  ] as Partial<El>[]).map(part),
};

/** Shown in the editor and printed by "Test print". */
export const SAMPLE: Record<Kind, Data> = {
  receipt: {
    shop_name: "Star Hub", shop_address: "123 Main St", shop_phone: "011 000 0000",
    invoice_no: "INV-000123", date: "21 Dec 2026, 10:30", cashier: "Nimal", customer_name: "Walk-in",
    subtotal: "800.00", discount: "0.00", total: "800.00", payment_method: "Cash",
    items: [{ name: "Sample item", qty: 2, unit_price: "400.00", line_total: "800.00" }],
  },
  sticker: { name: "Sample product", price: "LKR 400.00", barcode: "SB-000123", sku: "SKU-1", category: "Sample category" },
};
