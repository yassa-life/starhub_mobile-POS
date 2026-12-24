"use client";
import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { codeSvg } from "@/lib/codes";
import { uploadPhoto } from "@/lib/photo";
import { printHtml } from "@/lib/print";
import { getShop } from "@/lib/shop";
import { designHtml, FIELDS, part, partHtml, readLayout, SAMPLE, STANDARD, type El, type Kind } from "@/lib/template";
import Notice, { type Msg } from "@/components/Notice";

export type Tpl = { id: string; width_mm: number; height_mm: number; layout: El[] };

const TABLE = { receipt: "invoice_templates", sticker: "sticker_templates" } as const;
const NAME: Record<El["type"], string> = { text: "Text", image: "Picture", link: "Link (QR code)", barcode: "Barcode", line: "Line", items: "Items sold" };
const EMPTY: Partial<Record<El["type"], string>> = { text: "Empty text", image: "Choose a picture", link: "Type a link", barcode: "Empty barcode" };
/** What a new part starts as. Sizes in mm. */
const NEW: Record<El["type"], Partial<El>> = {
  text: { text: "Your text", w: 30, h: 5 }, image: { w: 20, h: 15, align: "center" }, link: { w: 20, h: 20, align: "center" },
  barcode: { w: 40, h: 12, align: "center" }, line: { w: 40, h: 1 }, items: {},
};
const PX = 96 / 25.4; // screen pixels in a mm

/** Changes the look of the receipt or sticker by clicking its parts. Loads and saves the design itself. */
export default function DesignEditor({ kind, onSaved }: { kind: Kind; onSaved?: (t: Tpl) => void }) {
  const sb = createClient();
  const sticker = kind === "sticker";
  const [tpl, setTpl] = useState<Tpl | null>(null);
  const [old, setOld] = useState(false); // receipts still print the HTML design from before this editor
  const [sample, setSample] = useState(SAMPLE[kind]);
  const [sel, setSel] = useState(-1);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const [room, setRoom] = useState(300); // px across for the sticker
  const area = useRef<HTMLDivElement>(null);
  const paper = useRef<HTMLDivElement>(null);

  useEffect(() => {
    sb.schema("app").from(TABLE[kind]).select("*").eq("is_default", true).limit(1).single().then(({ data, error }) => {
      if (error) { setMsg({ kind: "error", text: `Could not load the design: ${error.message}` }); return; }
      setTpl({ ...data, layout: data.layout ? readLayout(data.layout) : STANDARD[kind] });
      setOld(!data.layout);
    });
    // the real shop details, if they load, so nobody types them into the design
    if (kind === "receipt") getShop(sb).then(s => setSample({ ...SAMPLE.receipt, shop_name: s.name, shop_address: s.address, shop_phone: s.phone }), () => {});
    setRoom(area.current!.clientWidth);
  }, [sb, kind]);

  const layout = tpl?.layout ?? [];
  const el: El | undefined = layout[sel];
  const change = (to: (list: El[]) => El[]) => setTpl(cur => cur && { ...cur, layout: to(cur.layout) });
  const put = (i: number, to: Partial<El>) => change(list => list.map((e, j) => j === i ? { ...e, ...to } : e));

  function add(type: El["type"]) {
    const at = sel < 0 ? layout.length : sel + 1; // below the chosen part
    const e = part({ type, x: 1, y: 1, ...NEW[type], ...(type === "barcode" && { text: sticker ? "{Barcode number}" : "{Invoice number}" }) });
    if (sticker) { e.w = Math.min(e.w, tpl!.width_mm - 2); e.h = Math.min(e.h, tpl!.height_mm - 2); }
    change(list => list.toSpliced(at, 0, e)); setSel(at);
  }
  function move(by: number) {
    change(list => list.toSpliced(sel, 1).toSpliced(sel + by, 0, list[sel])); setSel(sel + by);
  }

  /** Moves a sticker part, or its corner to resize it. Snaps to half a millimetre and stays on the sticker. */
  function drag(ev: React.PointerEvent<HTMLElement>, i: number, resize: boolean) {
    ev.stopPropagation(); // the corner sits inside the part
    const { clientX, clientY, currentTarget: t } = ev, e = layout[i], { width_mm, height_mm } = tpl!;
    const mm = width_mm / paper.current!.getBoundingClientRect().width;
    const snap = (v: number, min: number, max: number) => Math.max(min, Math.min(max, Math.round(v * 2) / 2));
    const move = (m: PointerEvent) => {
      const dx = (m.clientX - clientX) * mm, dy = (m.clientY - clientY) * mm;
      put(i, resize ? { w: snap(e.w + dx, 1, width_mm - e.x), h: snap(e.h + dy, 1, height_mm - e.y) }
        : { x: snap(e.x + dx, 0, width_mm - e.w), y: snap(e.y + dy, 0, height_mm - e.h) });
    };
    t.setPointerCapture(ev.pointerId);
    t.addEventListener("pointermove", move);
    t.addEventListener("lostpointercapture", () => t.removeEventListener("pointermove", move), { once: true });
  }

  async function choosePicture(ev: React.ChangeEvent<HTMLInputElement>) {
    const file = ev.target.files?.[0];
    ev.target.value = ""; // lets the same file be picked again after an error
    if (!file) return;
    setBusy(true); setMsg(null);
    try { put(sel, { text: await uploadPhoto(sb, file) }); } catch (e) { setMsg({ kind: "error", text: (e as Error).message }); }
    setBusy(false);
  }

  async function save() {
    if (!tpl) return;
    setBusy(true);
    const { data, error } = await sb.schema("app").from(TABLE[kind]).update({
      layout: tpl.layout, width_mm: tpl.width_mm, ...(sticker && { height_mm: tpl.height_mm }), updated_at: new Date().toISOString(),
    }).eq("id", tpl.id).select("id");
    setBusy(false);
    // the database changes nothing, without an error, once the developer has switched this off
    if (error || !data.length) { setMsg({ kind: "error", text: `Not saved: ${error?.message ?? "you can no longer change designs"}` }); return; }
    setOld(false); setMsg({ kind: "ok", text: `Saved. The next ${kind} uses this design` }); onSaved?.(tpl);
  }

  const number = (k: "size" | "x" | "y" | "w" | "h", label: string) => (
    <label className="field">{label}<input className="input" type="number" inputMode="decimal" min={0} step={0.5} value={el![k]}
      onFocus={e => e.target.select()} onChange={e => put(sel, { [k]: Number(e.target.value) })} /></label>);
  const paperSize = (k: "width_mm" | "height_mm", label: string) => (
    <label className="field">{label}<input className="input" type="number" min={1} disabled={!tpl} value={tpl?.[k] ?? ""}
      onFocus={e => e.target.select()} onChange={e => setTpl({ ...tpl!, [k]: Number(e.target.value) })} /></label>);
  const words = (k: "text" | "right", label: string) =>
    <Words key={`${sel}${k}`} label={label} names={Object.keys(FIELDS[kind])} value={el![k]} onChange={v => put(sel, { [k]: v })} />;

  const zoom = tpl ? Math.max(1, Math.min(4, room / (tpl.width_mm * PX))) : 1;
  const parts = layout.map((e, i) => {
    const html = partHtml(kind, e, sample, codeSvg);
    return (
      <div key={i} role="button" tabIndex={0} aria-pressed={i === sel} aria-label={`${NAME[e.type]} ${e.type === "image" ? "" : e.text}`}
        onFocus={() => setSel(i)} onPointerDown={sticker ? ev => drag(ev, i, false) : undefined}
        style={sticker ? { left: `${e.x}mm`, top: `${e.y}mm`, width: `${e.w}mm`, height: `${e.h}mm` } : undefined}
        className={`select-none ${sticker ? "absolute touch-none cursor-move" : "relative cursor-pointer"} ${i === sel ? "outline-2 outline-teal-700 z-1" : "outline-dashed outline-1 outline-transparent hover:outline-teal-700"}`}>
        {html ? <div className="size-full overflow-hidden pointer-events-none" dangerouslySetInnerHTML={{ __html: html }} />
          : <div className="size-full overflow-hidden bg-slate-200 text-slate-700 text-[7pt] text-center">{EMPTY[e.type]}</div>}
        {sticker && i === sel && <span className="absolute right-0 bottom-0 size-3 bg-teal-700 cursor-nwse-resize touch-none" onPointerDown={ev => drag(ev, i, true)} />}
      </div>);
  });

  return (
    <div className="card space-y-4 @container" inert={busy}>
      <h2>{sticker ? "Sticker design" : "Design"}</h2>
      {old && <Notice msg={{ kind: "warn", text: "Receipts still print with the old design. Change this one as you like, then press Save to use it instead" }} />}
      <div className="grid @min-[40rem]:grid-cols-2 gap-4 items-start">
        <div className="space-y-3 min-w-0">
          <p className="text-sm text-muted">{sticker ? "Click a part to change it. Drag it to move it, or drag its corner to resize it." : "Click a part to change it."} Shown with sample details</p>
          <div className="border border-line rounded-lg p-3 bg-page overflow-auto">
            <div ref={area}>
              {!tpl ? !msg && <p role="status" className="text-sm text-muted">Loading…</p>
                : sticker ? <div className="mx-auto" style={{ width: tpl.width_mm * PX * zoom, height: tpl.height_mm * PX * zoom }}>
                  <div ref={paper} className="relative bg-white text-black scheme-light origin-top-left" style={{ width: `${tpl.width_mm}mm`, height: `${tpl.height_mm}mm`, transform: `scale(${zoom})` }}>{parts}</div></div>
                : <div className="mx-auto max-w-full bg-white text-black scheme-light p-[2mm]" style={{ width: `${tpl.width_mm}mm` }}>{parts}</div>}
            </div>
          </div>
          <div role="group" aria-label="Paper size" className="grid grid-cols-2 gap-3">
            {paperSize("width_mm", sticker ? "Sticker width (mm)" : "Paper width (mm)")}
            {sticker ? paperSize("height_mm", "Sticker height (mm)") : <p className="text-sm text-muted self-end">Receipt printers use 80 or 58. A4 paper is 210</p>}
          </div>
        </div>

        <div className="space-y-4 min-w-0">
          <div role="group" aria-label="Add a part" className="space-y-2">
            <h3 className="font-medium text-sm">Add</h3>
            <div className="flex flex-wrap gap-2">{(Object.keys(NAME) as El["type"][]).filter(t => !sticker || t !== "items").map(t =>
              <button key={t} type="button" className="btn-ghost" disabled={!tpl} onClick={() => add(t)}>{NAME[t]}</button>)}</div>
          </div>
          {!el ? <p className="text-sm text-muted">Click a part of the {kind} to change it here</p> : (
            <section aria-label="Chosen part" className="space-y-3 border-t border-line pt-4">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-medium mr-auto">{NAME[el.type]}</h3>
                {!sticker && <><button type="button" className="btn-ghost" disabled={sel === 0} onClick={() => move(-1)}>Move up</button>
                  <button type="button" className="btn-ghost" disabled={sel === layout.length - 1} onClick={() => move(1)}>Move down</button></>}
                <button type="button" className="btn-ghost" onClick={() => { change(list => list.toSpliced(sel, 1)); setSel(-1); }}>Remove</button>
              </div>
              {el.type === "text" && words("text", "Text")}
              {el.type === "text" && !sticker && words("right", "On the right side (optional)")}
              {el.type === "link" && <>{words("text", "Link")}
                <p className="text-sm text-muted">Prints as a QR code that customers scan with their phone. Works for a website, Facebook or WhatsApp link</p></>}
              {el.type === "barcode" && words("text", "Number in the barcode")}
              {el.type === "image" && <>
                <label className="field">Picture from this device<input className="input" type="file" accept="image/*" onChange={choosePicture} /></label>
                <label className="field">Or a picture link<input className="input" type="url" placeholder="https://" value={el.text} onChange={e => put(sel, { text: e.target.value })} /></label>
                <p className="text-sm text-muted">Dark pictures on a white background print best</p></>}
              <div className="grid grid-cols-2 gap-3 items-end">
                {(el.type === "text" || el.type === "items") && number("size", "Text size")}
                {(sticker ? el.type === "text" : el.type !== "line" && el.type !== "items") && !(el.type === "text" && el.right) &&
                  <label className="field">Position<select className="input" value={el.align} onChange={e => put(sel, { align: e.target.value as El["align"] })}>
                    <option value="left">Left</option><option value="center">Centre</option><option value="right">Right</option></select></label>}
                {sticker && number("x", "From left (mm)")}
                {sticker && number("y", "From top (mm)")}
                {(sticker || ["image", "link", "barcode"].includes(el.type)) && number("w", "Width (mm)")}
                {(sticker || el.type === "barcode") && number("h", "Height (mm)")}
              </div>
              {(el.type === "text" || el.type === "items") && <label className="flex gap-2 items-center min-h-11 text-sm"><input type="checkbox" className="size-5 accent-accent" checked={el.bold} onChange={e => put(sel, { bold: e.target.checked })} /> Bold</label>}
              {el.type === "text" && sticker && <label className="flex gap-2 items-center min-h-11 text-sm"><input type="checkbox" className="size-5 accent-accent" checked={el.wrap} onChange={e => put(sel, { wrap: e.target.checked })} /> Continue long text on the next line</label>}
            </section>)}
        </div>
      </div>
      <Notice msg={msg} />
      <div className="flex flex-wrap gap-2 border-t border-line pt-4">
        <button type="button" className="btn" disabled={!tpl || !layout.length || !(tpl.width_mm > 0) || (sticker && !(tpl.height_mm > 0))} onClick={save}>{busy ? "Saving…" : "Save"}</button>
        <button type="button" className="btn-ghost" disabled={!tpl} onClick={() => printHtml(designHtml(kind, tpl!, sample, codeSvg), tpl!.width_mm, sticker ? tpl!.height_mm : undefined)}>Test print</button>
        <button type="button" className="btn-ghost" disabled={!tpl} onClick={() => { if (confirm("Replace this design with the standard one?")) { change(() => STANDARD[kind]); setSel(-1); } }}>Use the standard design</button>
      </div>
    </div>
  );
}

/** A text box with a list of details, such as the total, that are filled in when printing. */
function Words({ label, names, value, onChange }: { label: string; names: string[]; value: string; onChange: (v: string) => void }) {
  const cursor = useRef(value.length); // a box that was never clicked reports 0
  function insert(name: string) {
    const at = cursor.current;
    cursor.current += name.length + 2;
    onChange(`${value.slice(0, at)}{${name}}${value.slice(at)}`);
  }
  return (
    <div className="space-y-2">
      <label className="field">{label}<textarea className="input" rows={2} maxLength={500} value={value}
        onSelect={e => { cursor.current = e.currentTarget.selectionStart; }} onChange={e => { cursor.current = e.target.selectionStart; onChange(e.target.value); }} /></label>
      <select className="input" aria-label={`Add a detail to: ${label}`} value="" onChange={e => insert(e.target.value)}>
        <option value="" disabled>Add a detail that fills itself in…</option>
        {names.map(n => <option key={n}>{n}</option>)}</select>
    </div>
  );
}
