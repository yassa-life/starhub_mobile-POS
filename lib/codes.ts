import JsBarcode from "jsbarcode";
// only the QR writer: the whole library is large, and the till loads this file
import ErrorCorrectionLevel from "@zxing/library/esm/core/qrcode/decoder/ErrorCorrectionLevel";
import Encoder from "@zxing/library/esm/core/qrcode/encoder/Encoder";

/** A barcode, or a link as a QR code, as SVG that fills its box. Throws when the text cannot be drawn. */
export function codeSvg(type: "link" | "barcode", text: string): string {
  if (type === "barcode") {
    const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    JsBarcode(s, text, { format: "CODE128", displayValue: true, fontSize: 12, margin: 0, height: 40 });
    s.setAttribute("style", "width:100%;height:100%");
    s.setAttribute("preserveAspectRatio", "none");
    return s.outerHTML;
  }
  // people type "myshop.lk"; without https:// phones show it as plain text
  const m = Encoder.encode(new URL(/^[a-z]+:/i.test(text) ? text : `https://${text}`).href, ErrorCorrectionLevel.M).getMatrix();
  const n = m.getWidth();
  let d = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (m.get(x, y) === 1) d += `M${x} ${y}h1v1h-1z`;
  // the 4 empty squares around the code are part of it: phones need them to find it
  return `<svg viewBox="-4 -4 ${n + 8} ${n + 8}" shape-rendering="crispEdges" style="display:block;width:100%;height:100%"><path d="${d}"/></svg>`;
}
