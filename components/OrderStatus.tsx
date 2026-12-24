"use client";
import { useOptimistic, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

const STATES = ["pending", "confirmed", "shipped", "delivered", "cancelled"];

export default function OrderStatus({ id, status }: { id: string; status: string }) {
  const router = useRouter();
  const [shown, show] = useOptimistic(status);
  const [busy, start] = useTransition();
  const [err, setErr] = useState("");
  function change(next: string) {
    if (next === "cancelled" && !confirm("Cancel this order and return its items to stock?")) return;
    setErr("");
    // shows the new status at once; it falls back to the saved one if the change fails
    start(async () => {
      show(next);
      const { error } = await createClient().rpc("set_order_status", { sale: id, new_status: next, was: status });
      if (error) setErr(error.message);
      router.refresh(); // after an error too: the order may have been changed by someone else
    });
  }
  return (
    <>
      <select className="input !w-40 capitalize" aria-label="Order status" disabled={busy} value={shown} onChange={e => change(e.target.value)}>
        {STATES.map(s => <option key={s}>{s}</option>)}</select>
      {err && <p role="alert" className="w-full text-red-700">{err}</p>}
    </>
  );
}
