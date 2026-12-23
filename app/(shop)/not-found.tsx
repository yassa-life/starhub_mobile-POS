import Link from "next/link";

export default function NotFound() {
  return (
    <div className="py-16 text-center space-y-4">
      <h1>This product is no longer available</h1>
      <Link href="/shop" className="btn">See all products</Link>
    </div>
  );
}
