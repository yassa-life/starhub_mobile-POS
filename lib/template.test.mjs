// node --test lib/template.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { designHtml, part, partHtml, readLayout, SAMPLE, STANDARD } from "./template.ts";

const draw = (type, text) => `<svg data-code="${type}:${text}"></svg>`;
const receipt = (e, data = SAMPLE.receipt) => partHtml("receipt", part(e), data, draw);
const sticker = e => partHtml("sticker", part(e), SAMPLE.sticker, draw);

test("details are filled in, other braces stay", () => {
  assert.match(receipt({ text: "No {Invoice number} {nothing} {toString}" }), />No INV-000123 {nothing} {toString}</);
  assert.match(receipt({ text: "Total", right: "{Total}" }), /<span>Total<\/span>.*800\.00/);
  assert.match(receipt({ type: "items" }), /Sample item<br>2 x 400\.00/);
});
test("nothing in a design or a product name becomes markup", () => {
  const bad = `"><script>x</script>`;
  const html = designHtml("sticker", { width_mm: 50, height_mm: 30, layout: [
    { type: "text", text: bad, size: bad, x: bad, align: bad }, { type: "image", text: `https://a.b/${bad}`, w: bad }, { type: bad, text: bad }] }, {}, draw)
    + receipt({ text: "{Customer name}" }, { customer_name: bad }) + receipt({ type: "items" }, { items: [{ name: bad }] });
  assert.doesNotMatch(html, /<script|"">/);
  assert.equal(receipt({ type: "image", text: "javascript:alert(1)" }), "");
});
test("sticker designs from before the editor still print the same details", () => {
  const old = readLayout([{ type: "text", field: "name", x: 2, y: 2, w: 46, h: 6, bold: true }, { type: "barcode", x: 2 }, { type: "text", field: "price" }, null, 3]);
  assert.deepEqual(old.map(e => e.text), ["{Product name}", "{Barcode number}", "{Price}"]);
  assert.match(partHtml("sticker", old[1], SAMPLE.sticker, draw), /barcode:SB-000123/);
});
test("a code that cannot be drawn prints as text, so the receipt still prints", () => {
  assert.match(partHtml("receipt", part({ type: "link", text: "a b" }), {}, () => { throw new Error("bad"); }), />a b</);
  assert.equal(sticker({ type: "link", text: " " }), "");
});
test("a saved design reads back the same", () => {
  for (const kind of ["receipt", "sticker"]) assert.deepEqual(readLayout(JSON.parse(JSON.stringify(STANDARD[kind]))), STANDARD[kind]);
});
