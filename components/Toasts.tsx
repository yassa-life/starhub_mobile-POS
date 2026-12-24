"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import Notice, { type Msg } from "@/components/Notice";

type InstallEvent = Event & { prompt: () => Promise<unknown> };
type Toast = { id: number; msg: NonNullable<Msg> };
const SHOWN_MS = 10_000, RETRY_MS = 5_000;
const STAFF = /^\/(pos|admin|login)(\/|$)/; // the app opens the POS, so shop customers are not asked to install it
const NO_INSTALL = "install-dismissed";

/** The popups in the corner: lost connection, unexpected errors, messages sent with toast(), and the offer to install the app. */
export default function Toasts() {
  const staff = STAFF.test(usePathname());
  const [list, setList] = useState<Toast[]>([]);
  const [offline, setOffline] = useState(false);
  const [install, setInstall] = useState<InstallEvent | "ios" | null>(null);

  useEffect(() => {
    let id = 0, down = false;
    const show = (msg: NonNullable<Msg>) => {
      const t = { id: ++id, msg };
      setList(cur => [...cur.filter(x => x.msg.text !== msg.text), t].slice(-3)); // the same text again replaces the old one
      setTimeout(() => setList(cur => cur.filter(x => x !== t)), SHOWN_MS);
    };
    const connection = (up: boolean) => {
      if (up && down) show({ kind: "ok", text: "Connected again" });
      down = !up; setOffline(!up);
    };
    const failed = () => { if (!down) show({ kind: "error", text: "Something went wrong. Try again, and reload the page if it keeps happening" }); };
    const stop = new AbortController(), on = { signal: stop.signal };
    addEventListener("toast", e => show((e as CustomEvent).detail), on);
    addEventListener("connection", e => connection((e as CustomEvent).detail), on);
    addEventListener("offline", () => connection(false), on);
    addEventListener("error", e => { if (e.error) failed(); }, on); // without `error` it is a browser notice or another site's script
    addEventListener("unhandledrejection", failed, on);
    addEventListener("beforeinstallprompt", e => { e.preventDefault(); setInstall(e as InstallEvent); }, on);
    addEventListener("appinstalled", () => setInstall(null), on);
    if (!navigator.onLine) connection(false);
    // iPhones and iPads have no install question, only the Share menu. An iPad says it is a Mac with a touch screen
    const ios = /iPhone|iPad/.test(navigator.userAgent) || (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);
    if (ios && !matchMedia("(display-mode: standalone)").matches) setInstall("ios");
    try { if (localStorage.getItem(NO_INSTALL)) setInstall(null); } catch {}
    return () => stop.abort();
  }, []);

  // asks the database until it answers; the answer itself clears `offline`, see lib/supabase/client.ts
  useEffect(() => {
    if (!offline) return;
    const t = setInterval(() => { createClient().rpc("me").then(() => {}); }, RETRY_MS);
    return () => clearInterval(t);
  }, [offline]);

  const close = (label: string, onClick: () => void) => <button type="button" className="btn-icon min-h-11 -my-1 -mr-2 cursor-pointer" aria-label={label} onClick={onClick}>×</button>;
  function noInstall() {
    setInstall(null);
    try { localStorage.setItem(NO_INSTALL, "1"); } catch {}
  }

  return (
    <div className="no-print fixed inset-x-4 bottom-4 sm:right-auto sm:w-96 z-10 space-y-2 *:shadow-lg">
      {install && staff && (
        <div role="status" className="rounded-lg border border-line bg-surface px-3 py-2 text-sm flex items-center gap-3">
          <span className="flex-1">{install === "ios" ? "Install Star Hub as an app: tap Share, then Add to Home Screen" : "Install Star Hub as an app on this device"}</span>
          {install !== "ios" && <button type="button" className="btn" onClick={() => { install.prompt(); setInstall(null); }}>Install</button>}
          {close("Do not install", noInstall)}
        </div>)}
      {list.map(t => <Notice key={t.id} msg={t.msg}>{close("Close message", () => setList(cur => cur.filter(x => x !== t)))}</Notice>)}
      {offline && <Notice msg={{ kind: "error", text: "No connection. Nothing can be saved until it is back" }} />}
    </div>
  );
}
