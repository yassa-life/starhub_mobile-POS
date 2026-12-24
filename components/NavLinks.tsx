"use client";
import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import Icon, { type IconName } from "@/components/Icon";
import PendingOrders from "@/components/PendingOrders";

export type NavGroup = { label: string; links: { href: string; label: string; icon: IconName }[] };

/** Sidebar on large screens, one scrolling row on small ones. */
export default function NavLinks({ groups }: { groups: NavGroup[] }) {
  const path = usePathname();
  const nav = useRef<HTMLElement>(null);
  // on a phone the row scrolls, so bring the current page's link into view
  useEffect(() => { nav.current?.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest", inline: "center" }); }, [path]);
  return (
    <nav ref={nav} aria-label="Main" className="flex lg:flex-col gap-1 lg:gap-6 overflow-x-auto lg:overflow-visible text-sm">
      {groups.map(g => (
        <div key={g.label} className="flex lg:flex-col gap-1">
          <p className="hidden lg:block px-3 pb-1 text-muted">{g.label}</p>
          {g.links.map(l => {
            const on = l.href === "/admin" ? path === l.href : path.startsWith(l.href);
            return <Link key={l.href} href={l.href} aria-current={on ? "page" : undefined}
              className={`flex items-center gap-2.5 rounded-lg px-3 min-h-11 lg:min-h-10 whitespace-nowrap -outline-offset-2 ${on ? "bg-teal-50 text-accent-dark font-medium" : "text-ink hover:bg-page"}`}><Icon name={l.icon} />{l.label}{l.href === "/admin/orders" && <PendingOrders />}</Link>;
          })}
        </div>))}
    </nav>
  );
}
