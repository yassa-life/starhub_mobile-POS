"use client";
import { useState } from "react";
import { Star } from "@/components/Icon";

/** Square product photo. Products without a working photo get a plain star tile. */
export default function ProductImage({ src, alt = "", className = "" }: { src: string | null; alt?: string; className?: string }) {
  const [broken, setBroken] = useState("");
  return (
    <span className={`grid place-items-center aspect-square overflow-hidden bg-page text-line ${className}`}>
      {src && broken !== src
        /* eslint-disable-next-line @next/next/no-img-element -- admins paste image URLs from any host */
        ? <img src={src} alt={alt} loading="lazy" decoding="async" className="size-full object-cover" onError={() => setBroken(src)} />
        : <Star className="w-1/3" />}
    </span>
  );
}
