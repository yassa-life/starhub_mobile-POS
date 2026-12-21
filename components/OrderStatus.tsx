"use client";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

const STATES = ["pending", "confirmed", "shipped", "delivered", "cancelled"];

export default function OrderStatus({ id, status }: { id: string; status: string }) {
  const router = useRouter();
  return (
    <select className="input !w-36" value={status} onChange={async e => {
      const { error } = await createClient().rpc("set_order_status", { sale: id, new_status: e.target.value });
      if (error) alert(error.message); else router.refresh();
    }}>{STATES.map(s => <option key={s}>{s}</option>)}</select>
  );
}
