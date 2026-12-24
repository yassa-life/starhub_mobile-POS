"use client";
import { useEffect, useId, useRef } from "react";

/** Native dialog: keeps focus inside, closes on Esc. */
export default function Modal({ title, wide, onClose, children }: { title: string; wide?: boolean; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close(); }, []);
  return (
    <dialog ref={ref} aria-labelledby={id} onCancel={e => { e.preventDefault(); onClose(); }}
      className={`card fixed m-auto w-[calc(100%-2rem)] ${wide ? "max-w-7xl" : "max-w-lg"} max-h-[90dvh] overflow-auto backdrop:bg-black/50`}>
      <div className="flex items-center justify-between mb-3">
        <h2 id={id}>{title}</h2>
        <button type="button" className="btn-ghost btn-icon" aria-label="Close" onClick={onClose}>×</button>
      </div>
      {children}
    </dialog>
  );
}
