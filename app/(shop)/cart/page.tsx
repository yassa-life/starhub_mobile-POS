import type { Metadata } from "next";
import CartView from "@/components/shop/CartView";

export const metadata: Metadata = { title: "Your cart" };

export default function Page() {
  return <div className="space-y-6"><h1 className="!text-2xl">Your cart</h1><CartView /></div>;
}
