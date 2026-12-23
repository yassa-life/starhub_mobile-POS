"use client";
import { useRouter, useSearchParams } from "next/navigation";

export default function ShopFilters({ categories }: { categories: string[] }) {
  const router = useRouter();
  const params = useSearchParams();
  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value); else next.delete(key);
    router.push(`/shop?${next}`, { scroll: false });
  };
  return (
    <div className="flex flex-wrap items-end gap-3">
      {categories.length > 0 && <label className="field flex-1 sm:flex-none">Category<select className="input sm:!w-52" value={params.get("category") ?? ""} onChange={e => set("category", e.target.value)}>
        <option value="">All categories</option>{categories.map(c => <option key={c}>{c}</option>)}</select></label>}
      <label className="field flex-1 sm:flex-none">Sort by<select className="input sm:!w-52" value={params.get("sort") ?? ""} onChange={e => set("sort", e.target.value)}>
        <option value="">Newest</option><option value="low">Price, low to high</option><option value="high">Price, high to low</option><option value="name">Name, A to Z</option></select></label>
      <label className="flex items-center gap-2 min-h-11 text-sm"><input type="checkbox" className="size-5 accent-accent" checked={params.get("stock") === "1"} onChange={e => set("stock", e.target.checked ? "1" : "")} /> In stock only</label>
    </div>
  );
}
