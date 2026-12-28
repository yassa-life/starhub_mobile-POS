"use client";
import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import Notice, { type Msg } from "@/components/Notice";
import { printHtml } from "@/lib/print";
import { printReceipt } from "@/lib/receipt";
import { getShop } from "@/lib/shop";
import { REFUND_SLIP, renderTemplate } from "@/lib/template";
import { cents, dateTime, money, PAYMENT } from "@/lib/format";

type Item = { id: string; name: string; qty: number; unit_price: number; refund_items: { qty: number }[] };
type Refund = { refund_no: string; amount: number; reason: string; paid_out: boolean; created_at: string; refund_items: { qty: number; sale_items: { name: string } }[] };
type Sale = {
  id: string; invoice_no: string; channel: string; status: string; subtotal: number; discount: number; total: number;
  payment_method: string; customer_name: string | null; created_at: string; void_reason: string | null;
  sale_items: Item[]; refunds: Refund[];
};

const refunded = (i: Item) => i.refund_items.reduce((s, r) => s + r.qty, 0);

/** What was typed as the invoice numbers it can mean: "12" is INV-000012 or WEB-00012. */
function invoiceNumbers(typed: string) {
  const n = typed.match(/\d+/)?.[0].replace(/^0+(?=\d)/, "") ?? "";
  return [typed.toUpperCase(), `INV-${n.padStart(6, "0")}`, `WEB-${n.padStart(5, "0")}`];
}

export default function SalesManager({ canRefund }: { canRefund: boolean }) {
  const sb = createClient();
  const [sales, setSales] = useState<Sale[] | null>(null);
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState("");
  // one refund id per sale, kept until the server answers, even if the form is closed: items are refunded once
  const [requests, setRequests] = useState<Record<string, string>>({});
  const newRequest = (id: string) => setRequests(cur => ({ ...cur, [id]: crypto.randomUUID() }));
  const [msg, setMsg] = useState<Msg>(null);

  const load = useCallback(async () => {
    let query = sb.schema("orders").from("sales")
      .select("id,invoice_no,channel,status,subtotal,discount,total,payment_method,customer_name,created_at,void_reason,sale_items(id,name,qty,unit_price,refund_items(qty)),refunds(refund_no,amount,reason,paid_out,created_at,refund_items(qty,sale_items(name)))")
      .order("created_at", { ascending: false }).limit(50);
    if (search) query = query.in("invoice_no", invoiceNumbers(search)); // exact, so it stays instant with any number of sales
    const { data, error } = await query;
    if (error) setMsg({ kind: "error", text: `Could not load sales: ${error.message}` });
    setSales(cur => error ? cur ?? [] : data as unknown as Sale[]); // an open refund form must survive a failed reload
  }, [sb, search]);
  useEffect(() => { load(); }, [load]);

  async function printSlip(s: Sale, r: Refund) {
    const [shop, { data: tpl }] = await Promise.all([getShop(sb).catch(() => null),
      sb.schema("app").from("invoice_templates").select("width_mm").eq("is_default", true).limit(1).maybeSingle()]);
    if (!shop) { setMsg({ kind: "error", text: "Could not load the shop details for the slip. Try again" }); return; }
    printHtml(renderTemplate(REFUND_SLIP, {
      shop_name: shop.name, shop_address: shop.address, shop_phone: shop.phone,
      refund_no: r.refund_no, invoice_no: s.invoice_no, date: dateTime(r.created_at), amount: money(r.amount), reason: r.reason,
      items: r.refund_items.map(i => ({ name: i.sale_items.name, qty: i.qty })),
    }), tpl?.width_mm ?? 80);
  }

  return (
    <div className="space-y-4">
      <h1>Sales</h1>
      <form className="flex gap-2" onSubmit={e => { e.preventDefault(); setSearch(q.trim()); }}>
        <input className="input" type="search" aria-label="Invoice number" placeholder="Invoice number, for example 12 or INV-000012" value={q} onChange={e => setQ(e.target.value)} />
        <button className="btn-ghost">Search</button>
      </form>
      <Notice msg={msg} />
      {!sales && <p role="status" className="text-muted">Loading…</p>}
      {sales && !sales.length && <p className="text-muted">{search ? `No sale matches “${search}”` : "No sales yet"}</p>}
      {sales?.length === 50 && <p className="text-sm text-muted">Showing the latest 50. Search for an older invoice</p>}
      {sales?.map(s => {
        const back = s.refunds.reduce((a, r) => a + Number(r.amount), 0);
        const voided = s.status === "cancelled";
        return (
          <section key={s.id} className="card text-sm space-y-2" aria-label={s.invoice_no}>
            <div className="flex items-center flex-wrap gap-x-4 gap-y-2">
              <h2>{s.invoice_no}</h2>
              <span className="text-muted">{dateTime(s.created_at)}</span>
              <span className="badge">{s.channel === "store" ? "In-store" : "Online"}</span>
              {voided && <span className="badge !bg-red-50 !text-red-800">{s.channel === "store" ? "Voided" : "Cancelled"}</span>}
              {back > 0 && <span className="badge !bg-amber-50 !text-amber-900">Refunded {money(back)}</span>}
              <span className="flex-1 text-right tabular-nums font-semibold">LKR {money(s.total)}</span>
              {!voided && <button className="btn-ghost" aria-label={`Print receipt ${s.invoice_no}`} onClick={async () => {
                if (!await printReceipt(sb, s.id)) setMsg({ kind: "error", text: "Could not load the receipt. Try again" }); }}>Print receipt</button>}
              {canRefund && !voided && <button className="btn-ghost" aria-expanded={open === s.id} onClick={() => { setOpen(open === s.id ? "" : s.id); setMsg(null); if (!requests[s.id]) newRequest(s.id); }}>
                {open === s.id ? "Close" : "Refund or void"}</button>}
            </div>
            <p className="text-muted">{PAYMENT[s.payment_method] ?? s.payment_method}{s.customer_name ? ` · ${s.customer_name}` : ""}
              {s.void_reason ? ` · Void reason: ${s.void_reason}` : ""}</p>
            {s.refunds.length > 0 && <ul className="space-y-2">{s.refunds.map(r =>
              <li key={r.refund_no} className="flex flex-wrap items-center gap-x-4 gap-y-1 text-muted">
                <span className="flex-1 min-w-48">{r.refund_no} · {dateTime(r.created_at)} · {money(r.amount)}{!r.paid_out && " (not paid yet)"} · {r.reason}</span>
                {r.paid_out && <button className="btn-ghost" aria-label={`Print refund slip ${r.refund_no}`} onClick={() => printSlip(s, r)}>Print slip</button>}</li>)}</ul>}
            {open === s.id && <RefundForm sale={s} request={requests[s.id]} answered={() => newRequest(s.id)} reload={load} onDone={text => { setOpen(""); setMsg({ kind: "ok", text }); load(); }} />}
          </section>
        );
      })}
    </div>
  );
}

function RefundForm({ sale, request, answered, reload, onDone }: { sale: Sale; request: string; answered: () => void; reload: () => void; onDone: (text: string) => void }) {
  const sb = createClient();
  const [ret, setRet] = useState<Record<string, number>>({});
  const [reason, setReason] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  // same rule as the server: the customer's share of everything returned so far, less what was already paid back
  const share = sale.subtotal > 0 ? 1 - sale.discount / sale.subtotal : 1;
  const back = sale.refunds.reduce((a, r) => a + Number(r.amount), 0);
  const amount = Math.max(0, cents(cents(sale.sale_items.reduce((a, i) => a + (refunded(i) + (ret[i.id] ?? 0)) * i.unit_price * share, 0)) - back));
  const chosen = Object.entries(ret).filter(([, n]) => n > 0);

  async function run(kind: "refund" | "void") {
    if (!reason.trim()) { setErr("Enter a reason"); return; }
    if (kind === "void" && !confirm(`Void ${sale.invoice_no}? Every item not already refunded goes back to stock. This cannot be undone.`)) return;
    setBusy(true); setErr("");
    const { data, error } = kind === "void"
      ? await sb.rpc("void_sale", { sale: sale.id, reason })
      : await sb.rpc("refund_sale", { sale: sale.id, reason, request, items: chosen.map(([sale_item_id, qty]) => ({ sale_item_id, qty })) });
    if (!error || error.code) answered();
    if (error) {
      setBusy(false);
      // no code: the answer was lost, so it may be saved. The reloaded list shows which
      setErr(error.code ? error.message : "No answer from the server. Check the connection and try again. It will not be refunded twice");
      reload(); return;
    }
    if (kind === "void") {
      // read again: another device may have refunded part of it since this list loaded
      const { data: refunds } = await sb.schema("orders").from("refunds").select("amount").eq("sale_id", sale.id);
      onDone(refunds ? `${sale.invoice_no} voided. Give back LKR ${money(sale.total - refunds.reduce((a, r) => a + Number(r.amount), 0))}`
        : `${sale.invoice_no} voided. Could not load the amount: give back the total less any refunds in the list`);
      return;
    }
    const { data: saved } = await sb.schema("orders").from("refunds").select("amount,paid_out").eq("refund_no", data).maybeSingle();
    onDone(!saved ? `${data} saved. The list shows the amount to give back`
      : saved.paid_out ? `${data} saved. Give back LKR ${money(saved.amount)}` : `${data} saved. Nothing to give back: the customer now owes LKR ${money(saved.amount)} less`);
  }

  return (
    <div className="border-t border-line pt-3 space-y-3">
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead><tr><th className="th">Item</th><th className="th num">Sold</th><th className="th num">Refunded</th><th className="th num max-sm:hidden">Price</th><th className="th num">Return</th></tr></thead>
          <tbody>{sale.sale_items.map(i => {
            const left = i.qty - refunded(i);
            return (
              <tr key={i.id}><td className="td">{i.name}</td><td className="td num">{i.qty}</td><td className="td num">{refunded(i)}</td>
                <td className="td num max-sm:hidden">{money(i.unit_price)}</td>
                <td className="td num"><input className="input !w-20 text-center" type="number" inputMode="numeric" min={0} max={left} disabled={!left}
                  aria-label={`Return how many ${i.name}`} value={ret[i.id] ?? 0} onFocus={e => e.target.select()}
                  onChange={e => setRet({ ...ret, [i.id]: Math.max(0, Math.min(left, Math.floor(Number(e.target.value)) || 0)) })} /></td></tr>);
          })}</tbody>
        </table>
      </div>
      <label className="field">Reason<input className="input" maxLength={300} value={reason} onChange={e => setReason(e.target.value)} placeholder="For example: damaged, wrong item rung up" /></label>
      {sale.discount > 0 && <p className="text-muted">This sale had a discount, so each item refunds at its discounted price</p>}
      <Notice msg={err ? { kind: "error", text: err } : null} />
      <div className="flex flex-wrap gap-2 justify-end">
        {sale.channel === "store" && <button className="btn-ghost !text-red-800" disabled={busy} onClick={() => run("void")}>Void whole sale</button>}
        <button className="btn" disabled={busy || !chosen.length} onClick={() => run("refund")}>{busy ? "Saving…" : chosen.length ? `Refund LKR ${money(amount)}` : "Choose items to refund"}</button>
      </div>
    </div>
  );
}
