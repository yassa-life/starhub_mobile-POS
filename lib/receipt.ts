import type { createClient } from "@/lib/supabase/client";
import { dateTime, money, PAYMENT } from "@/lib/format";
import { printHtml } from "@/lib/print";
import { getShop } from "@/lib/shop";
import { renderTemplate } from "@/lib/template";

type Db = ReturnType<typeof createClient>;

/** The receipt design and shop details. */
export async function loadReceiptSetup(sb: Db) {
  const [{ data: tpl, error }, shop] = await Promise.all([
    sb.schema("app").from("invoice_templates").select("html,width_mm").eq("is_default", true).limit(1).single(), getShop(sb)]);
  if (!tpl) throw error;
  return { tpl, shop };
}

/** Prints a saved sale. Returns the sale, or null if it could not print. Without `cashier`, looks up who made the sale. */
export async function printReceipt(sb: Db, id: string, setup: ReturnType<typeof loadReceiptSetup>, cashier?: string) {
  const [{ data: sale }, ready] = await Promise.all([
    sb.schema("orders").from("sales").select("*, sale_items(*)").eq("id", id).single(), setup.catch(() => null)]);
  if (!sale || !ready) return null;
  if (cashier === undefined && sale.cashier_id)
    cashier = (await sb.schema("app").from("profiles").select("full_name").eq("id", sale.cashier_id).maybeSingle()).data?.full_name;
  const { tpl, shop } = ready;
  const items = sale.sale_items as { name: string; qty: number; unit_price: number }[];
  printHtml(renderTemplate(tpl.html, {
    shop_name: shop.name, shop_address: shop.address, shop_phone: shop.phone,
    invoice_no: sale.invoice_no, date: dateTime(sale.created_at), cashier,
    customer_name: sale.customer_name ?? "", subtotal: money(sale.subtotal), discount: money(sale.discount),
    total: money(sale.total), payment_method: PAYMENT[sale.payment_method] ?? sale.payment_method,
    items: items.map(i => ({ name: i.name, qty: i.qty, unit_price: money(i.unit_price), line_total: money(i.qty * i.unit_price) })),
  }), tpl.width_mm);
  return sale;
}
