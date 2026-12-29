"use client";

/** Switches between light and dark, and remembers it for a year. Until then the page follows the device. */
export default function ThemeToggle({ className = "btn-ghost btn-icon", children }: { className?: string; children?: React.ReactNode }) {
  return (
    <button type="button" className={className} aria-label="Switch between light and dark theme" title="Light or dark theme" onClick={() => {
      const root = document.documentElement;
      const now = root.dataset.theme ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
      root.dataset.theme = now === "dark" ? "light" : "dark";
      document.cookie = `theme=${root.dataset.theme}; path=/; max-age=31536000; samesite=lax`;
    }}>
      <svg aria-hidden width={18} height={18} viewBox="0 0 24 24" className="shrink-0"><circle cx="12" cy="12" r="8.25" fill="none" stroke="currentColor" strokeWidth={1.5} /><path d="M12 3.75a8.25 8.25 0 0 1 0 16.5z" fill="currentColor" /></svg>{children}
    </button>
  );
}
