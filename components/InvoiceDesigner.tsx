"use client";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { INVOICE_VARIABLES, SAMPLE_INVOICE, renderTemplate } from "@/lib/template";
import { printHtml } from "@/lib/print";

export default function InvoiceDesigner() {
  const sb = createClient();
  const [id, setId] = useState("");
  const [html, setHtml] = useState("");
  const [width, setWidth] = useState(80);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    sb.schema("app").from("invoice_templates").select("*").eq("is_default", true).limit(1).single()
      .then(({ data }) => { if (data) { setId(data.id); setHtml(data.html); setWidth(data.width_mm); } });
  }, [sb]);

  async function save() {
    const { error } = await sb.schema("app").from("invoice_templates")
      .update({ html, width_mm: width, updated_at: new Date().toISOString() }).eq("id", id);
    setMsg(error ? error.message : "Saved — used for the next sale");
  }
  const preview = renderTemplate(html, SAMPLE_INVOICE);

  return (
    <div className="grid md:grid-cols-2 gap-4">
      <div className="card space-y-2">
        <h2 className="font-semibold">Invoice template (HTML)</h2>
        <p className="text-xs text-slate-500">Variables: {INVOICE_VARIABLES.map(v => v.startsWith("{") ? v : `{{${v}}}`).join("  ")}</p>
        <label className="text-xs block">Paper width (mm) — 80 receipt, 210 A4
          <input className="input" type="number" value={width} onChange={e => setWidth(Number(e.target.value))} /></label>
        <textarea className="input font-mono text-xs h-96" value={html} onChange={e => setHtml(e.target.value)} />
        <div className="flex gap-2">
          <button className="btn" onClick={save}>Save</button>
          <button className="btn-ghost" onClick={() => printHtml(preview, width)}>Test print</button>
        </div>
        {msg && <p className="text-sm text-green-700">{msg}</p>}
      </div>
      <div className="card">
        <h2 className="font-semibold mb-2">Live preview (sample data)</h2>
        <div className="bg-white border mx-auto p-1" style={{ width: `${width}mm`, maxWidth: "100%" }} dangerouslySetInnerHTML={{ __html: preview }} />
      </div>
    </div>
  );
}
