// node --test lib/stock.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { stockOutlook } from "./stock.ts";

test("the colour follows the days left, then the reorder level", () => {
  const cases = [ // stock, reorder level, sold per day, level, text
    [0, 0, 5, "out", "Out of stock"], [-1, 0, 0, "out", "Out of stock"],
    [2, 0, 3, "soon", "2 left, under a day"], [5, 0, 2, "soon", "5 left, about 3 days"],
    [3, 0, 1, "low", "3 left, about 3 days"], [13, 0, 2, "low", "13 left, about 7 days"],
    [14, 0, 2, "ok", "14 left"], [1, 0, 0.033, "ok", "1 left"], [65, 0, 0, "ok", "65 left"],
    [4, 5, 0, "low", "4 left"], [5, 5, 0, "low", "5 left"], [2, 5, 1, "soon", "2 left, about 2 days"],
  ];
  for (const [stock, reorder_level, perDay, level, text] of cases)
    assert.deepEqual(stockOutlook({ stock, reorder_level }, perDay), { level, text }, `${stock} left, ${perDay} a day`);
});
