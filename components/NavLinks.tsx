"use client";
import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

export default function NavLinks({ links }: { links: string[][] }) {
  const path = usePathname();
  const nav = useRef<HTMLElement>(null);
  // on a phone the row scrolls, so bring the current page's link into view
  useEffect(() => { nav.current?.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest", inline: "center" }); }, [path]);
  return (
    <nav ref={nav} aria-label="Main" className="order-last lg:order-none w-full lg:w-auto lg:flex-1 flex gap-1 overflow-x-auto text-sm">
      {links.map(([href, label]) => {
        const on = path.startsWith(href);
        return <Link key={href} href={href} aria-current={on ? "page" : undefined}
          className={`rounded-lg px-3 py-3 whitespace-nowrap -outline-offset-2 ${on ? "bg-teal-50 text-accent-dark font-medium" : "text-muted hover:bg-page hover:text-ink"}`}>{label}</Link>;
      })}
    </nav>
  );
}
