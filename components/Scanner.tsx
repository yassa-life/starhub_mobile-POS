"use client";
import { useEffect, useRef, useState } from "react";
import { BrowserMultiFormatReader } from "@zxing/browser";
import Notice, { type Msg } from "@/components/Notice";
import { beep } from "@/lib/beep";

const SCAN_EVERY = 150; // ms between looks at the picture

/** Camera QR/barcode scanner. Calls onScan(code), then beeps and shows its answer; the same code counts again once it was out of view for 1.5s. */
export default function Scanner({ onScan }: { onScan: (code: string) => Promise<Msg> }) {
  const video = useRef<HTMLVideoElement>(null);
  const cb = useRef(onScan);
  useEffect(() => { cb.current = onScan; });
  const [err, setErr] = useState("");
  const [result, setResult] = useState<Msg>(null);

  // The library can also run the camera, but it stops for good on the first empty picture or interruption
  useEffect(() => {
    const v = video.current!;
    const reader = new BrowserMultiFormatReader();
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    const last = { code: "", at: 0 };
    let stream: MediaStream | undefined, timer: ReturnType<typeof setTimeout>, run = 0;
    const release = () => stream?.getTracks().forEach(t => t.stop());

    async function start() {
      const mine = ++run;
      release();
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (mine !== run) { s.getTracks().forEach(t => t.stop()); return; } // closed or started again meanwhile
        stream = s; v.srcObject = s;
        s.getVideoTracks()[0].onended = start; // another app took the camera
        setErr("");
      } catch (e) {
        if (mine === run) setErr((navigator.mediaDevices && (e as Error).message) || "Camera unavailable (HTTPS and camera permission required)");
      }
    }

    function read() {
      if (v.readyState < 2 || !v.videoWidth) return "";
      if (canvas.width !== v.videoWidth || canvas.height !== v.videoHeight) { canvas.width = v.videoWidth; canvas.height = v.videoHeight; } // also when the phone is turned
      ctx.drawImage(v, 0, 0);
      try { return reader.decodeFromCanvas(canvas).getText(); } catch { return ""; } // no code in this picture
    }

    function look() {
      timer = setTimeout(look, SCAN_EVERY);
      if (v.srcObject && v.paused) v.play().catch(() => {});
      const code = read(), now = Date.now();
      if (!code) return;
      const repeat = code === last.code && now - last.at < 1500;
      last.code = code; last.at = now; // refreshed while in view, so holding an item still adds it once
      if (!repeat) cb.current(code).then(msg => { beep(msg?.kind === "ok"); setResult(msg); });
    }

    // phones freeze the camera while the screen is locked or another app is open
    const back = () => { if (!document.hidden) start(); };
    document.addEventListener("visibilitychange", back);
    start(); look();
    return () => { run++; clearTimeout(timer); release(); document.removeEventListener("visibilitychange", back); };
  }, []);

  return (
    <div className="space-y-2">
      <video ref={video} className="w-full rounded-lg bg-black aspect-video object-cover" autoPlay muted playsInline />
      {err && <p role="alert" className="text-red-700 text-sm">{err}</p>}
      <Notice msg={result} />
    </div>
  );
}
