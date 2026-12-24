const wait = (ms: number) => new Promise(done => setTimeout(done, ms));

/** Print an HTML fragment in a hidden iframe at a given paper width (mm). */
export function printHtml(body: string, widthMm?: number, heightMm?: number) {
  const f = document.createElement("iframe");
  f.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  document.body.appendChild(f);
  const page = widthMm && heightMm ? `@page{size:${widthMm}mm ${heightMm}mm;margin:0}` :
    widthMm ? `@page{size:${widthMm}mm auto;margin:2mm}` : "";
  f.contentDocument!.open();
  f.contentDocument!.write(`<html><head><style>${page}body{margin:0}</style></head><body>${body}</body></html>`);
  f.contentDocument!.close();
  // a slow or missing picture must not hold up a receipt for long
  const pictures = [...f.contentDocument!.images].map(i => i.decode().catch(() => {}));
  Promise.race([Promise.all([wait(300), ...pictures]), wait(3000)]).then(() => {
    const before = document.activeElement as HTMLElement | null;
    f.contentWindow!.focus(); f.contentWindow!.print();
    if (document.activeElement === f) { f.blur(); before?.focus(); } // or the next barcode scan is typed into the hidden frame
    setTimeout(() => f.remove(), 2000);
  });
}
