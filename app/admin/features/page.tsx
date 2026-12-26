import { requireRole } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";
import { FEATURES, type Feature } from "@/lib/features";
import FeatureSwitch from "@/components/FeatureSwitch";
import Notice from "@/components/Notice";

export default async function Page() {
  await requireRole(["super_admin"]);
  const { data, error } = await (await createClient()).schema("app").from("settings").select("key,value").like("key", "feature:%");
  const on = new Set((data ?? []).filter(s => s.value === true).map(s => s.key));
  return (
    <div className="space-y-4 max-w-3xl">
      <h1>Features</h1>
      <p className="text-muted">Choose what owners and cashiers can use. You can always use everything. Receipt and sticker designs, shop details, users and this page stay with developers.</p>
      {error ? <Notice msg={{ kind: "error", text: `Could not load the features: ${error.message}` }} /> : (
        <ul className="card !py-0 divide-y divide-line">
          {(Object.keys(FEATURES) as Feature[]).map(f => <FeatureSwitch key={f} feature={f} on={on.has(`feature:${f}`)} />)}
        </ul>)}
    </div>
  );
}
