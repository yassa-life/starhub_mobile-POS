import { requireRole } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";
import UserRow from "@/components/UserRow";

export default async function Page() {
  await requireRole(["super_admin"]);
  const sb = await createClient();
  const { data } = await sb.schema("app").from("profiles").select("*").order("created_at");
  return (
    <div className="card space-y-3">
      <h1 className="font-semibold">Users & roles</h1>
      <p className="text-xs text-slate-500">Create the login in Supabase → Authentication → Users (the profile appears here as cashier), then set the role below.</p>
      {(data ?? []).map(u => <UserRow key={u.id} u={u} />)}
    </div>
  );
}
