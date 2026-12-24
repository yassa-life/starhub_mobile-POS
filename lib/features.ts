/** What the developer can approve, in menu order. The database holds the switches and enforces them (migration 0012). */
export const FEATURES = {
  reports: { label: "Overview and reports", hint: "Sales totals, profit, till cash-up and exports. Cashiers see reports without real profit" },
  refunds: { label: "Refunds and voids", hint: "Owners can refund items and void sales. Without it they can still look up and reprint receipts" },
  products: { label: "Products and stock", hint: "Owners can add and edit products, prices, costs and stock" },
  stickers: { label: "Sticker printing", hint: "Owners can print barcode stickers" },
  designs: { label: "Receipt and sticker designs", hint: "Owners can change how receipts look, and stickers when sticker printing is on" },
  discounts: { label: "Discounts at the till", hint: "Owners and cashiers can take money off a sale" },
  online_orders: { label: "Online orders", hint: "Owners handle orders from the shop. Cashiers can view them" },
  online_shop: { label: "Online shop open to customers", hint: "Off means on hold: visitors see a closed page and cannot order. You can still open the shop yourself" },
} as const;
export type Feature = keyof typeof FEATURES;
