/** Rounds to cents, so float noise never decides a comparison. */
export const cents = (n: number) => Math.round(n * 100) / 100;

const nf = new Intl.NumberFormat("en-LK", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const money = (n: number | string) => nf.format(Number(n));

/** Shop-local time, so pages rendered on a UTC server show the right hour. */
export const dateTime = (d: string) =>
  new Date(d).toLocaleString("en-GB", { timeZone: "Asia/Colombo", dateStyle: "medium", timeStyle: "short" });

export const PAYMENT: Record<string, string> = { cash: "Cash", card: "Card", cod: "Cash on delivery", bank_transfer: "Bank transfer" };
