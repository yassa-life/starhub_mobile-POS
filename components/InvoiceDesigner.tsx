"use client";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { INVOICE_VARIABLES, SAMPLE_INVOICE, renderTemplate } from "@/lib/template";
import { printHtml } from "@/lib/print";
import Notice, { type Msg } from "@/components/Notice";

export default function InvoiceDesigner() {
  const sb = createClient();
  const [id, setId] = useState("");
  const [html, setHtml] = useState("");
  const [width, setWidth] = useState(80);
  const [msg, setMsg] = useState<Msg>(null);

  useEffect(() => {
    sb.schema("app").from("invoice_templates").select("*").eq("is_default", true).limit(1).single()
      .then(({ data }) => {
        if (data) { setId(data.id); setHtml(data.html); setWidth(data.width_mm); }
        else setMsg({ kind: "error", text: "Could not load the invoice template. Reload the page" });
      });
  }, [sb]);

  async function save() {
    const { error } = await sb.schema("app").from("invoice_templates")
      .update({ html, width_mm: width, updated_at: new Date().toISOString() }).eq("id", id);
    setMsg(error ? { kind: "error", text: error.message } : { kind: "ok", text: "Saved. The next sale uses this design" });
  }
  const preview = renderTemplate(html, SAMPLE_INVOICE);

  return (
    <div className="space-y-4">
      <Notice msg={msg} />
      <div className="grid md:grid-cols-2 gap-4 items-start">
      <div className="card space-y-3">
        <h2>Receipt template</h2>
        <p className="text-sm text-muted break-words">Variables: {INVOICE_VARIABLES.map(v => v.startsWith("{") ? v : `{{${v}}}`).join("  ")}</p>
        <label className="field">Paper width in mm (80 for receipts, 210 for A4)
          <input className="input" type="number" min={1} value={width} onChange={e => setWidth(Number(e.target.value))} /></label>
        <label className="field">HTML<textarea className="input font-mono !text-sm h-96" spellCheck={false} value={html} onChange={e => setHtml(e.target.value)} /></label>
        <div className="flex gap-2">
          <button className="btn" disabled={!id || !html.trim() || !(width > 0)} onClick={save}>Save</button>
          <button className="btn-ghost" onClick={() => printHtml(preview, width)}>Test print</button>
        </div>
      </div>
      <div className="card">
        <h2 className="mb-3">Preview with sample data</h2>
        <div className="bg-white text-black scheme-light border border-line mx-auto p-1" style={{ width: `${width}mm`, maxWidth: "100%" }} dangerouslySetInnerHTML={{ __html: preview }} />
      </div>
      </div>
    </div>
  );
}
