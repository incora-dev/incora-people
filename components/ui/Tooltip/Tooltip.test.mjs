import assert from "node:assert/strict";
import test from "node:test";
import { bubbleLeft, bubbleTop } from "./Tooltip.tsx";

test("the tooltip bubble stays inside the window", () => {
  assert.equal(bubbleLeft(100, 200, 1000), 100);
  // Near the right edge it moves left.
  assert.equal(bubbleLeft(900, 200, 1000), 792);
  // Wider than the window: it keeps the left gap.
  assert.equal(bubbleLeft(50, 2000, 1000), 8);
});

test("the tooltip bubble opens above only when there is no room below", () => {
  // Trigger 100–120 in an 800px window, bubble 40px high: below.
  assert.equal(bubbleTop(100, 120, 40, 800), 124);
  // Near the bottom: above.
  assert.equal(bubbleTop(760, 780, 40, 800), 716);
  // No room above either: below.
  assert.equal(bubbleTop(20, 790, 40, 800), 794);
});
