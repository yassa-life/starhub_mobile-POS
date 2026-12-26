const PATHS = {
  search: "M21 21l-4.3-4.3M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z",
  cart: "M3 4h2l2.4 11.2a1.5 1.5 0 0 0 1.5 1.2h8.6a1.5 1.5 0 0 0 1.5-1.2L20.6 8H6M9.5 20.5h.01M17.5 20.5h.01",
  cash: "M3 6h18v12H3zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 9.5v5M18 9.5v5",
  phone: "M5 4h4l1.5 5-2 1.5a12 12 0 0 0 5 5l1.5-2 5 1.5v4a1.5 1.5 0 0 1-1.5 1.5A16 16 0 0 1 3.5 5.5 1.5 1.5 0 0 1 5 4z",
  box: "M21 8l-9-5-9 5v8l9 5 9-5zM3 8l9 5 9-5M12 13v8",
  home: "M4 11l8-7 8 7v9h-5v-6H9v6H4z",
  list: "M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01",
  receipt: "M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2zM9 8h6M9 12h6",
  tag: "M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9zM7.5 7.5h.01",
  chart: "M4 20V4M4 20h16M9 16v-5M13 16V8M17 16v-3",
  file: "M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6",
  users: "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M16 3.5a4 4 0 0 1 0 7.5M18.5 14.5A7 7 0 0 1 22 21",
  till: "M4 10h16v10H4zM7 10V4h10v6M8 14h.01M12 14h.01M16 14h.01M8 17h8",
  store: "M4 10v10h16V10M3 10l2-6h14l2 6a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0zM10 20v-5h4v5",
  arrow: "M5 12h14M13 6l6 6-6 6",
  switches: "M8 7h9a4 4 0 0 1 0 8H7a4 4 0 0 1 0-8zM7 11h.01",
};
export type IconName = keyof typeof PATHS;

export default function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5}
      strokeLinecap="round" strokeLinejoin="round" className="shrink-0"><path d={PATHS[name]} /></svg>
  );
}

const STAR = "m32 13 5.9 12 13.2 1.9-9.6 9.3 2.3 13.2L32 43.2l-11.8 6.2 2.3-13.2-9.6-9.3L26.1 25z"; // same star as app/icon.svg
export const Star = ({ className }: { className?: string }) => (
  <svg aria-hidden viewBox="12 12 40 38" fill="currentColor" className={className}><path d={STAR} /></svg>
);
export const Logo = ({ area }: { area?: string }) => (
  <span className="inline-flex items-center gap-2 font-semibold text-lg whitespace-nowrap">
    <span className="grid place-items-center size-8 rounded-lg bg-accent text-white"><Star className="size-5" /></span>
    Star Hub{area && <span className="font-normal opacity-70 max-[400px]:sr-only">{area}</span>}
  </span>
);
