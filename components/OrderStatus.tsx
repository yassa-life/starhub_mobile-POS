"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

const STATES = ["pending", "confirmed", "shipped", "delivered", "cancelled"];

export default function OrderStatus({ id, status }: { id: string; status: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function change(next: string) {
    if (next === "cancelled" && !confirm("Cancel this order and return its items to stock?")) return;
    setBusy(true); setErr("");
    const { error } = await createClient().rpc("set_order_status", { sale: id, new_status: next });
    setBusy(false);
    if (error) setErr(error.message); else router.refresh();
  }
  return (
    <>
      <select className="input !w-40 capitalize" aria-label="Order status" disabled={busy} value={status} onChange={e => change(e.target.value)}>
        {STATES.map(s => <option key={s}>{s}</option>)}</select>
      {err && <p role="alert" className="w-full text-red-700">{err}</p>}
    </>
  );
}
