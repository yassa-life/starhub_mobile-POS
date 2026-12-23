import type { Metadata } from "next";
import Link from "next/link";
import { getStoreInfo } from "@/lib/store";

export const metadata: Metadata = { title: "Order received", robots: { index: false } };

export default async function Page({ searchParams }: PageProps<"/order-received">) {
  const { no } = await searchParams;
  const { phone } = await getStoreInfo();
  const known = typeof no === "string" && /^WEB-\d+$/.test(no); // the address bar can hold anything
  return (
    <div className="max-w-lg mx-auto py-12 text-center space-y-4">
      <h1 className="!text-2xl">Thank you, we have your order</h1>
      {known && <p className="rounded-xl bg-page p-6"><span className="block text-sm text-muted">Order number</span><span className="text-2xl font-semibold tabular-nums">{no}</span></p>}
      <p className="text-muted">We will call you to confirm the order and arrange delivery.{phone ? ` Questions? Call ${phone}.` : ""}</p>
      <Link href="/shop" className="btn">Continue shopping</Link>
    </div>
  );
}
