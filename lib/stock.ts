const RED_DAYS = 3, YELLOW_DAYS = 7; // the overview uses the same week, see migration 0013

/** ok = green, low = yellow, soon and out = red. In order, so a higher index is worse. */
export const LEVELS = ["ok", "low", "soon", "out"] as const;
export type StockLevel = (typeof LEVELS)[number];

/** How long the stock lasts if it keeps selling at `perDay`. The owner's reorder level also turns it yellow. */
export function stockOutlook({ stock, reorder_level }: { stock: number; reorder_level: number }, perDay: number): { level: StockLevel; text: string } {
  if (stock < 1) return { level: "out", text: "Out of stock" };
  const days = perDay > 0 ? stock / perDay : Infinity;
  const level = days < RED_DAYS ? "soon" : days < YELLOW_DAYS || stock <= reorder_level ? "low" : "ok";
  const n = Math.round(days);
  return { level, text: `${stock} left${days >= YELLOW_DAYS ? "" : days < 1 ? ", under a day" : `, about ${n} ${n === 1 ? "day" : "days"}`}` };
}
