"use client";
import { useEffect, useState } from "react";
import { refreshStoreInfo } from "@/app/admin/features/actions";
import { createClient } from "@/lib/supabase/client";
import Notice, { type Msg } from "@/components/Notice";

type Shop = Record<string, string>;

export default function ShopDetails() {
  const sb = createClient();
  const [shop, setShop] = useState<Shop | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    sb.schema("app").from("settings").select("value").eq("key", "shop").maybeSingle().then(({ data, error }) => {
      if (error) setMsg({ kind: "error", text: `Could not load the shop details: ${error.message}` });
      else setShop((data?.value ?? {}) as Shop);
    });
  }, [sb]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { error } = await sb.schema("app").from("settings").upsert({ key: "shop", value: shop });
    if (!error) await refreshStoreInfo().catch(() => {}); // saved either way; visitors then see it within 5 minutes
    setBusy(false);
    setMsg(error ? { kind: "error", text: error.message } : { kind: "ok", text: "Shop details saved. The next receipt uses them" });
  }
  const field = (k: string, label: string, max: number, required = false) => (
    <label className="field">{label}<input className="input" maxLength={max} required={required} disabled={!shop} value={shop?.[k] ?? ""}
      onChange={e => setShop({ ...shop, [k]: e.target.value })} /></label>);

  return (
    <form className="card space-y-3" onSubmit={save}>
      <h2>Shop details on receipts</h2>
      <div className="grid sm:grid-cols-3 gap-3">
        {field("name", "Shop name", 80, true)}
        {field("address", "Address", 200)}
        {field("phone", "Phone", 30)}
      </div>
      <Notice msg={msg} />
      <button className="btn" disabled={!shop || busy}>{busy ? "Saving…" : "Save shop details"}</button>
    </form>
  );
}
