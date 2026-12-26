"use client";
import { useOptimistic, useState, useTransition } from "react";
import { setFeature } from "@/app/admin/features/actions";
import { FEATURES, type Feature } from "@/lib/features";

export default function FeatureSwitch({ feature, on }: { feature: Feature; on: boolean }) {
  const [shown, show] = useOptimistic(on);
  const [busy, start] = useTransition();
  const [note, setNote] = useState({ error: false, text: "" });
  const change = (next: boolean) => start(async () => {
    show(next);
    const error = await setFeature(feature, next).catch(() => "No answer from the server. Try again");
    setNote({ error: !!error, text: error ?? "Saved" });
  });
  return (
    <li>
      <label className="flex gap-4 items-start py-4 cursor-pointer">
        <input type="checkbox" role="switch" className="size-5 mt-0.5 accent-accent shrink-0" checked={shown} disabled={busy} onChange={e => change(e.target.checked)} />
        <span className="flex-1 min-w-0"><span className="block font-medium">{FEATURES[feature].label}</span><span className="block text-sm text-muted">{FEATURES[feature].hint}</span></span>
        <span role="status" className={`text-sm ${note.error ? "text-red-700" : "text-green-800"}`}>{note.text}</span>
      </label>
    </li>
  );
}
