import { requireRole } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";
import UserRow from "@/components/UserRow";
import Notice from "@/components/Notice";

export default async function Page() {
  const me = await requireRole(["super_admin"]);
  const sb = await createClient();
  const { data, error } = await sb.schema("app").from("profiles").select("*").order("created_at");
  return (
    <div className="card space-y-3">
      <h1>Users and roles</h1>
      <Notice msg={error ? { kind: "error", text: `Could not load users: ${error.message}` } : null} />
      <p className="text-sm text-muted">Create the login in Supabase → Authentication → Users (it appears here as a cashier, switched off), then set the role and tick Active below.</p>
      {(data ?? []).map(u => <UserRow key={u.id} u={u} self={u.id === me.id} />)}
    </div>
  );
}
