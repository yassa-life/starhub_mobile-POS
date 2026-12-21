"use client";
import { useEffect, useRef, useState } from "react";
import { BrowserMultiFormatReader } from "@zxing/browser";

/** Camera QR/barcode scanner. Calls onScan(code); the same code counts again once it was out of view for 1.5s. */
export default function Scanner({ onScan }: { onScan: (code: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const last = useRef({ code: "", at: 0 });
  const cb = useRef(onScan);
  useEffect(() => { cb.current = onScan; });
  const [err, setErr] = useState("");

  useEffect(() => {
    const reader = new BrowserMultiFormatReader();
    let stop: (() => void) | undefined;
    let dead = false;
    reader
      .decodeFromConstraints({ video: { facingMode: "environment" } }, video.current!, (res) => {
        if (!res) return;
        const code = res.getText(), now = Date.now();
        const repeat = code === last.current.code && now - last.current.at < 1500;
        last.current = { code, at: now }; // refreshed while in view, so holding an item still adds it once
        if (!repeat) cb.current(code);
      })
      .then(c => { if (dead) c.stop(); else stop = () => c.stop(); })
      .catch(e => setErr(e?.message ?? "Camera unavailable (HTTPS and camera permission required)"));
    return () => { dead = true; stop?.(); };
  }, []);

  return (
    <div>
      <video ref={video} className="w-full rounded-lg bg-black aspect-video object-cover" muted playsInline />
      {err && <p role="alert" className="text-red-700 text-sm mt-2">{err}</p>}
    </div>
  );
}
