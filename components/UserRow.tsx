"use client";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function UserRow({ u }: { u: { id: string; full_name: string; role: string; active: boolean } }) {
  const router = useRouter();
  const upd = async (patch: object) => {
    const { error } = await createClient().schema("app").from("profiles").update(patch).eq("id", u.id);
    if (error) alert(error.message); else router.refresh();
  };
  return (
    <div className="flex gap-2 items-center text-sm flex-wrap">
      <input className="input !w-48" defaultValue={u.full_name} placeholder="Name" onBlur={e => e.target.value !== u.full_name && upd({ full_name: e.target.value })} />
      <select className="input !w-36" value={u.role} onChange={e => upd({ role: e.target.value })}>
        <option value="cashier">cashier</option><option value="admin">admin</option><option value="super_admin">super_admin</option></select>
      <label className="flex gap-1"><input type="checkbox" checked={u.active} onChange={e => upd({ active: e.target.checked })} /> active</label>
      <span className="text-xs text-slate-400">{u.id.slice(0, 8)}</span>
    </div>
  );
}
