"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

/** How many online orders wait for a call. Checks every minute, so staff notice new ones without reloading. */
export default function PendingOrders() {
  const path = usePathname();
  const [n, setN] = useState(0);
  useEffect(() => {
    const check = async () => {
      const { count } = await createClient().schema("orders").from("sales").select("id", { count: "exact", head: true }).eq("channel", "online").eq("status", "pending");
      if (count !== null) setN(count);
    };
    check();
    const t = setInterval(check, 60_000);
    return () => clearInterval(t);
  }, [path]);
  return <span role="status">{n > 0 && <span className="rounded-full bg-amber-200 text-amber-950 text-xs font-medium min-w-5 px-1.5 leading-5 inline-block text-center tabular-nums">{n}<span className="sr-only"> waiting</span></span>}</span>;
}
