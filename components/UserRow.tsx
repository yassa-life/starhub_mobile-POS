"use client";
import { useOptimistic, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function UserRow({ u, self }: { u: { id: string; full_name: string; role: string; active: boolean }; self: boolean }) {
  const router = useRouter();
  const [note, setNote] = useState({ error: false, text: "" });
  // role and access show the change at once, and fall back to the saved values if it fails
  const [shown, show] = useOptimistic(u, (cur, patch: Partial<typeof u>) => ({ ...cur, ...patch }));
  const [, start] = useTransition();
  const upd = (patch: Partial<typeof u>) => start(async () => {
    show(patch);
    const { error } = await createClient().schema("app").from("profiles").update(patch).eq("id", u.id);
    setNote({ error: !!error, text: error ? error.message : "Saved" });
    if (!error) router.refresh();
  });
  const who = u.full_name || u.id.slice(0, 8);
  // your own role and access are locked, so the shop cannot lose its last super admin by a misclick
  return (
    <div className="flex gap-3 items-center text-sm flex-wrap border-t border-line pt-3">
      <input className="input !w-56" defaultValue={u.full_name} placeholder="Name" aria-label={`Name of ${who}`} onBlur={e => e.target.value !== u.full_name && upd({ full_name: e.target.value })} />
      <select className="input !w-40" aria-label={`Role of ${who}`} disabled={self} value={shown.role} onChange={e => upd({ role: e.target.value })}>
        <option value="cashier">Cashier</option><option value="admin">Owner</option><option value="super_admin">Developer</option></select>
      <label className="flex gap-2 items-center min-h-11"><input type="checkbox" className="size-5 accent-accent" disabled={self} checked={shown.active} onChange={e => upd({ active: e.target.checked })} /> Active</label>
      <span className="text-muted">{self ? "You" : u.id.slice(0, 8)}</span>
      <span role="status" className={note.error ? "text-red-700" : "text-green-800"}>{note.text}</span>
    </div>
  );
}
