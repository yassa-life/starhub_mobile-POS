import { stockOutlook } from "@/lib/stock";

const LOOK = {
  ok: ["bg-green-600", "text-green-800"],
  low: ["bg-amber-400", "text-amber-800"],
  soon: ["bg-red-600", "text-red-700"],
  out: ["bg-red-600", "text-red-700"],
};

/** Stock with a green, yellow or red dot. `perDay` is units sold per day; null while it is not known, which shows no colour. */
export default function StockLeft({ product, perDay }: { product: { stock: number; reorder_level: number }; perDay: number | null }) {
  const { level, text } = stockOutlook(product, perDay ?? 0);
  if (perDay === null && level !== "out") return <span className="text-muted">{product.stock} left</span>;
  const [dot, color] = LOOK[level];
  return <span className={color}><span aria-hidden className={`inline-block size-2.5 rounded-full mr-1.5 ${dot}`} />{text}</span>;
}
