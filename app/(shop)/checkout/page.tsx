import type { Metadata } from "next";
import CheckoutForm from "@/components/shop/CheckoutForm";

export const metadata: Metadata = { title: "Checkout" };

export default function Page() {
  return <div className="space-y-6"><h1 className="!text-2xl">Checkout</h1><CheckoutForm /></div>;
}
