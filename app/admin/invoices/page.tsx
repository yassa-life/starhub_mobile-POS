import { requireFeature } from "@/lib/auth/roles";
import DesignEditor from "@/components/DesignEditor";
import ShopDetails from "@/components/ShopDetails";

export default async function Page() {
  const p = await requireFeature("designs");
  return (
    <div className="space-y-4">
      <h1>Receipt design</h1>
      {p.role === "super_admin" && <ShopDetails />} {/* the database lets only developers change shop settings */}
      <DesignEditor kind="receipt" />
    </div>
  );
}
